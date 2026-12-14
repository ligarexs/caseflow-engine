import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FolderOpen,
  Megaphone,
  Minus,
  Monitor,
  Pause,
  Play,
  Plus,
  Radio,
  Send,
  ShieldAlert,
  Sliders,
  Tv,
  Unlock,
  Users,
  Wifi,
  X
} from 'lucide-react';
import { getEffectiveRemainingMs, getSuspectQuotaSummary } from '../../engine/stateMachine';
import { getCharacterType, normalizeActBulletin, normalizeCulpritIds } from '../../engine/validator';
import type { CaseScenario } from '../../types/case';
import type {
  EngineAction,
  LanPresence,
  SessionState,
  SpotlightItem
} from '../../types/session';
import { formatTimerMs } from '../hq/TopStatusBar';

export interface GmDashboardProps {
  scenario: CaseScenario;
  session: SessionState;
  channelMode: 'broadcast' | 'overlay' | 'lan';
  lanPresence?: LanPresence | null;
  activeSpotlight?: SpotlightItem | null;
  allowPlayerSpotlight?: boolean;
  onTogglePlayerSpotlight?: (allow: boolean) => void;
  onSpotlight?: (item: SpotlightItem | null) => void;
  onAction: (action: EngineAction) => void;
  onCloseOverlay?: () => void;
}

export const GmDashboard: React.FC<GmDashboardProps> = ({
  scenario,
  session,
  channelMode,
  lanPresence = null,
  activeSpotlight = null,
  allowPlayerSpotlight = true,
  onTogglePlayerSpotlight,
  onSpotlight,
  onAction,
  onCloseOverlay
}) => {
  const [activeTab, setActiveTab] = useState<'controls' | 'evidence' | 'suspects' | 'finale'>(
    'controls'
  );
  const [evidenceFilter, setEvidenceFilter] = useState<'current_act' | 'all' | 'locked'>('all');
  const [onlyUnlockingRules, setOnlyUnlockingRules] = useState(true);
  const [autoPublishBulletin, setAutoPublishBulletin] = useState(true);
  const [hintText, setHintText] = useState('');
  const [liveRemainingMs, setLiveRemainingMs] = useState(() =>
    getEffectiveRemainingMs(session)
  );

  useEffect(() => {
    setLiveRemainingMs(getEffectiveRemainingMs(session));
    if (!session.timerRunning) return;
    const id = window.setInterval(() => {
      setLiveRemainingMs(getEffectiveRemainingMs(session));
    }, 250);
    return () => window.clearInterval(id);
  }, [session]);

  const sortedActs = [...scenario.acts].sort((a, b) => a.order - b.order);
  const currentAct =
    sortedActs.find((a) => a.order === session.currentActOrder) ?? sortedActs[0] ?? null;
  const nextAct =
    sortedActs.find((a) => a.order === session.currentActOrder + 1) ?? null;
  const maxActOrder = sortedActs[sortedActs.length - 1]?.order ?? 1;
  const openedSet = new Set(session.openedEvidenceIds);
  const triggeredSet = new Set(session.triggeredConfrontationKeys);
  const publishedSet = new Set(session.publishedBulletinActIds ?? []);
  const expectedCulprits = normalizeCulpritIds(scenario.finale.culprit_id);
  const isFinished = session.status === 'submitted' || session.status === 'revealed';

  const currentBulletin = currentAct ? normalizeActBulletin(currentAct.authority_bulletin) : null;
  const nextBulletin = nextAct ? normalizeActBulletin(nextAct.authority_bulletin) : null;
  const senderLabel =
    scenario.passport.authority_sender?.name?.trim() || 'Официальная сводка';

  const handleSendHint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hintText.trim()) return;
    onAction({ type: 'GM_SEND_HINT', message: hintText });
    setHintText('');
  };

  const filteredEvidence = scenario.evidence.filter((ev) => {
    if (evidenceFilter === 'locked') return !openedSet.has(ev.id);
    if (evidenceFilter === 'current_act' && currentAct) {
      return ev.act_id === currentAct.id;
    }
    return true;
  });

  return (
    <div className="gm-shell container stack">
      <header className="gm-sticky-bar card stack">
        <div className="row-between" style={{ gap: '0.45rem' }}>
          <div className="row" style={{ gap: '0.35rem', minWidth: 0 }}>
            <span className="badge badge-danger">GM</span>
            <span className="badge badge-success">
              {channelMode === 'lan' ? <Wifi size={12} /> : <Radio size={12} />}
              {channelMode === 'lan'
                ? 'Wi-Fi'
                : channelMode === 'broadcast'
                  ? 'Окно'
                  : 'Экран'}
            </span>
            {lanPresence && (
              <span className="badge">
                ТВ {lanPresence.tv} · Игр {lanPresence.players}
              </span>
            )}
            <span className="badge">
              Акт {session.currentActOrder}/{sortedActs.length}
            </span>
          </div>

          <div className="row" style={{ gap: '0.35rem' }}>
            <div className="timer-pill" style={{ padding: '0.22rem 0.55rem', fontSize: '0.92rem' }}>
              <Clock size={14} />
              <span>
                {session.timerDurationMs <= 0
                  ? 'Без лимита'
                  : formatTimerMs(liveRemainingMs)}
              </span>
            </div>
            {onCloseOverlay && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={onCloseOverlay}
                aria-label="Вернуться к экрану команды"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>

        <div className="row-between" style={{ gap: '0.45rem' }}>
          <strong
            style={{
              fontSize: '0.96rem',
              flex: '1 1 180px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {scenario.passport.title}
          </strong>

          <div className="row" style={{ gap: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isFinished}
              onClick={() => onAction({ type: 'GM_TIMER_TOGGLE' })}
            >
              {session.timerRunning ? <Pause size={15} /> : <Play size={15} />}
              {session.status === 'briefing'
                ? 'Старт партии'
                : session.timerRunning
                  ? 'Пауза'
                  : 'Продолжить'}
            </button>

            {session.currentActOrder < maxActOrder && !isFinished && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  onAction({
                    type: 'GM_SET_ACT',
                    order: session.currentActOrder + 1,
                    publishBulletin: autoPublishBulletin
                  })
                }
              >
                Акт {session.currentActOrder + 1}
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      </header>

      <nav className="gm-bottom-nav" aria-label="Разделы пульта ведущего">
        <button
          type="button"
          className={`gm-nav-btn ${activeTab === 'controls' ? 'active' : ''}`}
          onClick={() => setActiveTab('controls')}
        >
          <Sliders size={17} />
          <span>Пульт</span>
        </button>
        <button
          type="button"
          className={`gm-nav-btn ${activeTab === 'evidence' ? 'active' : ''}`}
          onClick={() => setActiveTab('evidence')}
        >
          <FolderOpen size={17} />
          <span>Улики ({scenario.evidence.length})</span>
        </button>
        <button
          type="button"
          className={`gm-nav-btn ${activeTab === 'suspects' ? 'active' : ''}`}
          onClick={() => setActiveTab('suspects')}
        >
          <Users size={17} />
          <span>Допросы ({scenario.suspects.length})</span>
        </button>
        <button
          type="button"
          className={`gm-nav-btn ${activeTab === 'finale' ? 'active' : ''}`}
          onClick={() => setActiveTab('finale')}
        >
          <Award size={17} />
          <span>Финал</span>
        </button>
      </nav>

      {activeTab === 'controls' && (
        <div className="stack">
          <div className="card stack">
            <div className="row-between">
              <span className="field-label">Таймер и переключение актов</span>
              <div className="row" style={{ gap: '0.35rem' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={isFinished}
                  onClick={() => onAction({ type: 'GM_TIMER_ADJUST', deltaMinutes: -5 })}
                >
                  <Minus size={14} />5 мин
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={isFinished}
                  onClick={() => onAction({ type: 'GM_TIMER_ADJUST', deltaMinutes: 5 })}
                >
                  <Plus size={14} />5 мин
                </button>
              </div>
            </div>

            <div className="row" style={{ gap: '0.4rem' }}>
              {sortedActs.map((act) => {
                const isCurrent = act.order === session.currentActOrder;
                return (
                  <button
                    key={act.id}
                    type="button"
                    className={`btn btn-sm ${isCurrent ? 'btn-primary' : ''}`}
                    disabled={isFinished}
                    onClick={() =>
                      onAction({
                        type: 'GM_SET_ACT',
                        order: act.order,
                        publishBulletin: autoPublishBulletin
                      })
                    }
                    title={act.goal}
                  >
                    Акт {act.order}: {act.title}
                  </button>
                );
              })}
            </div>

            <label className="row" style={{ fontSize: '0.86rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoPublishBulletin}
                onChange={(e) => setAutoPublishBulletin(e.target.checked)}
              />
              <span>Автоматически отправлять заготовленную сводку при смене акта</span>
            </label>
          </div>

          {(currentBulletin || nextBulletin) && (
            <div
              className="card stack"
              style={{
                borderLeft: '4px solid var(--accent)',
                background: 'var(--bg-elevated)'
              }}
            >
              <div className="row-between">
                <div className="row" style={{ gap: '0.45rem' }}>
                  <Megaphone size={17} />
                  <strong>{senderLabel} — сводки по этапам</strong>
                </div>
                {currentAct && publishedSet.has(currentAct.id) && (
                  <span className="badge badge-success">Отправлена</span>
                )}
              </div>

              {currentBulletin && currentAct ? (
                <div className="stack" style={{ gap: '0.45rem' }}>
                  <div style={{ fontSize: '0.88rem' }}>
                    <strong>{currentBulletin.title ?? `Сводка Акта ${currentAct.order}`}:</strong>{' '}
                    {currentBulletin.message}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ alignSelf: 'flex-start' }}
                    disabled={isFinished}
                    onClick={() =>
                      onAction({ type: 'GM_PUBLISH_ACT_BULLETIN', actId: currentAct.id })
                    }
                  >
                    <Megaphone size={14} />
                    {publishedSet.has(currentAct.id)
                      ? `Повторить сводку Акта ${currentAct.order}`
                      : `Отправить сводку Акта ${currentAct.order}`}
                  </button>
                </div>
              ) : (
                <p className="muted" style={{ fontSize: '0.84rem' }}>
                  Для текущего Акта {session.currentActOrder} заготовленная сводка не задана.
                </p>
              )}

              {nextBulletin && nextAct && (
                <p className="muted" style={{ fontSize: '0.8rem' }}>
                  В Акте {nextAct.order} подготовлена сводка: «
                  {nextBulletin.title ?? nextAct.title}».
                </p>
              )}
            </div>
          )}

          {(onSpotlight || onTogglePlayerSpotlight) && (
            <div className="card stack">
              <div className="row" style={{ gap: '0.45rem' }}>
                <Tv size={17} />
                <strong>Управление общим экраном и ТВ</strong>
              </div>

              {onTogglePlayerSpotlight && (
                <div className="gm-toggle-card">
                  <div className="stack" style={{ gap: '0.15rem', flex: 1 }}>
                    <strong>Вывод улик на ТВ игроками</strong>
                    <span className="muted" style={{ fontSize: '0.8rem' }}>
                      {allowPlayerSpotlight
                        ? 'Игроки могут нажимать «На ТВ» на своих телефонах'
                        : 'Отключено: выводить материалы может только ведущий и штаб'}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-pressed={allowPlayerSpotlight}
                    className={`btn btn-sm ${allowPlayerSpotlight ? 'btn-primary' : ''}`}
                    onClick={() => onTogglePlayerSpotlight(!allowPlayerSpotlight)}
                  >
                    {allowPlayerSpotlight ? 'Разрешено' : 'Запрещено'}
                  </button>
                </div>
              )}

              {onSpotlight && (
                <div className="row" style={{ gap: '0.45rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onSpotlight({ kind: 'board', setAt: Date.now(), by: 'gm' })}
                  >
                    <Monitor size={14} />
                    Доску связей на ТВ
                  </button>
                  {activeSpotlight && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ borderColor: 'var(--warning)' }}
                      onClick={() => onSpotlight(null)}
                    >
                      Снять материал с ТВ
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSendHint} className="card stack" style={{ gap: '0.55rem' }}>
            <span className="field-label">Срочное сообщение / подсказка команде</span>
            <div className="row" style={{ gap: '0.45rem' }}>
              <input
                type="text"
                className="input"
                style={{ flex: '1 1 200px' }}
                value={hintText}
                onChange={(e) => setHintText(e.target.value)}
                placeholder="Введите текст подсказки..."
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={!hintText.trim()}>
                <Send size={14} />
                Отправить
              </button>
            </div>
          </form>

          <details className="card">
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
              <span className="row" style={{ display: 'inline-flex', gap: '0.4rem' }}>
                <Activity size={16} />
                Журнал событий партии ({session.eventLog.length})
              </span>
            </summary>
            <div className="stack" style={{ gap: '0.4rem', marginTop: '0.75rem' }}>
              {session.eventLog.slice(0, 40).map((evt) => (
                <div
                  key={evt.id}
                  className="row-between"
                  style={{
                    padding: '0.45rem 0.65rem',
                    background: 'var(--bg-elevated)',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '0.84rem'
                  }}
                >
                  <div className="row" style={{ gap: '0.35rem' }}>
                    <span
                      className={`badge ${
                        evt.actor === 'gm'
                          ? 'badge-danger'
                          : evt.actor === 'team'
                            ? 'badge-accent'
                            : ''
                      }`}
                    >
                      {evt.actor.toUpperCase()}
                    </span>
                    <span>{evt.message}</span>
                  </div>
                  <span className="mono muted" style={{ fontSize: '0.75rem' }}>
                    {new Date(evt.timestamp).toLocaleTimeString('ru-RU')}
                  </span>
                </div>
              ))}
            </div>
          </details>
        </div>
      )}

      {activeTab === 'evidence' && (
        <div className="stack">
          <div className="row" style={{ gap: '0.4rem' }}>
            <button
              type="button"
              className={`btn btn-sm ${evidenceFilter === 'all' ? 'btn-primary' : ''}`}
              onClick={() => setEvidenceFilter('all')}
            >
              Все ({scenario.evidence.length})
            </button>
            {currentAct && (
              <button
                type="button"
                className={`btn btn-sm ${evidenceFilter === 'current_act' ? 'btn-primary' : ''}`}
                onClick={() => setEvidenceFilter('current_act')}
              >
                Акт {currentAct.order}
              </button>
            )}
            <button
              type="button"
              className={`btn btn-sm ${evidenceFilter === 'locked' ? 'btn-primary' : ''}`}
              onClick={() => setEvidenceFilter('locked')}
            >
              Закрытые ({scenario.evidence.length - openedSet.size})
            </button>
          </div>

          <div className="cards-grid">
            {filteredEvidence.map((ev) => {
              const isOpen = openedSet.has(ev.id);
              return (
                <div key={ev.id} className="card stack" style={{ gap: '0.5rem' }}>
                  <div className="row-between" style={{ gap: '0.35rem' }}>
                    <div className="row" style={{ gap: '0.3rem' }}>
                      <span className="badge badge-accent">{ev.id}</span>
                      <span className="badge">{ev.act_id}</span>
                    </div>
                    <span
                      className={`badge ${ev.is_true_clue ? 'badge-success' : 'badge-warning'}`}
                    >
                      {ev.is_true_clue ? 'Истина' : 'Ложный след'}
                    </span>
                  </div>

                  <strong>{ev.title}</strong>

                  {ev.gm_note && (
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0 }}>
                      <strong>GM:</strong> {ev.gm_note}
                    </p>
                  )}

                  {ev.unlock_condition && (
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {ev.unlock_condition.type === 'code'
                        ? `Код: "${ev.unlock_condition.access_code}" (${ev.unlock_condition.min_act})`
                        : `Открытие: ${ev.unlock_condition.suspect_id} + [${(ev.unlock_condition.evidence_ids ?? []).join(', ')}] (${ev.unlock_condition.min_act})`}
                    </span>
                  )}

                  <div className="row" style={{ gap: '0.4rem', marginTop: 'auto' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={isOpen}
                      onClick={() =>
                        onAction({ type: 'GM_FORCE_OPEN_EVIDENCE', evidenceId: ev.id })
                      }
                    >
                      <Unlock size={14} />
                      {isOpen ? 'Открыта' : 'Открыть'}
                    </button>
                    {onSpotlight && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={!isOpen && session.status !== 'revealed'}
                        onClick={() =>
                          onSpotlight({
                            kind: 'evidence',
                            id: ev.id,
                            setAt: Date.now(),
                            by: 'gm'
                          })
                        }
                      >
                        <ExternalLink size={14} />
                        На ТВ
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'suspects' && (
        <div className="stack">
          <div className="card row-between">
            <label className="row" style={{ cursor: 'pointer', fontSize: '0.88rem' }}>
              <input
                type="checkbox"
                checked={onlyUnlockingRules}
                onChange={(e) => setOnlyUnlockingRules(e.target.checked)}
              />
              <span>Только раскрывающие улики правила</span>
            </label>
          </div>

          {scenario.suspects.map((s) => {
            const quotas = getSuspectQuotaSummary(scenario, session, s.id);
            const isWitness = getCharacterType(s) === 'witness';
            const visibleRules = onlyUnlockingRules
              ? s.confrontations.filter((r) => Boolean(r.unlocks_evidence_id))
              : s.confrontations;

            return (
              <div key={s.id} className="card stack" style={{ gap: '0.65rem' }}>
                <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                  <div className="row" style={{ gap: '0.4rem' }}>
                    <span className="badge badge-accent">{s.id}</span>
                    {isWitness && <span className="badge">Свидетель</span>}
                    <strong style={{ fontSize: '1.02rem' }}>{s.name}</strong>
                    {s.is_culprit && (
                      <span className="badge badge-danger">
                        <ShieldAlert size={13} />
                        ВИНОВНЫЙ
                      </span>
                    )}
                  </div>

                  {onSpotlight && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        onSpotlight({
                          kind: 'suspect',
                          id: s.id,
                          setAt: Date.now(),
                          by: 'gm'
                        })
                      }
                    >
                      <ExternalLink size={13} />
                      На ТВ
                    </button>
                  )}
                </div>

                <span className="muted" style={{ fontSize: '0.84rem' }}>
                  {s.role}
                </span>

                {(quotas.maxBasicQuestions !== null || quotas.maxConfrontations !== null) && (
                  <div className="row" style={{ gap: '0.4rem' }}>
                    {quotas.maxBasicQuestions !== null && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={isFinished}
                        onClick={() =>
                          onAction({
                            type: 'GM_GRANT_INTERROGATION_BONUS',
                            suspectId: s.id,
                            kind: 'basic_qa'
                          })
                        }
                      >
                        Вопросы {quotas.askedBasicCount}/{quotas.maxBasicQuestions} (+1)
                      </button>
                    )}
                    {quotas.maxConfrontations !== null && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={isFinished}
                        onClick={() =>
                          onAction({
                            type: 'GM_GRANT_INTERROGATION_BONUS',
                            suspectId: s.id,
                            kind: 'confrontation'
                          })
                        }
                      >
                        Улики {quotas.usedConfrontationEvidenceIds.length}/
                        {quotas.maxConfrontations} (+1)
                      </button>
                    )}
                  </div>
                )}

                {visibleRules.length === 0 ? (
                  <p className="muted" style={{ fontSize: '0.84rem' }}>
                    {onlyUnlockingRules
                      ? 'Нет правил, открывающих новые улики.'
                      : 'Нет правил конфронтации.'}
                  </p>
                ) : (
                  <div className="stack" style={{ gap: '0.4rem' }}>
                    {visibleRules.map((rule, idx) => {
                      const key = `${s.id}::${rule.evidence_id}::${rule.min_act}`;
                      const fired = triggeredSet.has(key);
                      return (
                        <div
                          key={idx}
                          className="card stack"
                          style={{
                            background: 'var(--bg-elevated)',
                            padding: '0.55rem 0.75rem',
                            gap: '0.3rem'
                          }}
                        >
                          <div className="row-between" style={{ gap: '0.35rem' }}>
                            <div className="row" style={{ gap: '0.3rem' }}>
                              <span className="badge mono">{rule.evidence_id}</span>
                              <span className="badge mono">{rule.min_act}</span>
                              {rule.unlocks_evidence_id && (
                                <span className="badge badge-accent mono">
                                  → {rule.unlocks_evidence_id}
                                </span>
                              )}
                            </div>
                            <span className={`badge ${fired ? 'badge-success' : ''}`}>
                              {fired ? (
                                <>
                                  <CheckCircle2 size={12} /> Сработало
                                </>
                              ) : (
                                'Ожидает'
                              )}
                            </span>
                          </div>
                          <p style={{ fontSize: '0.84rem', margin: 0 }}>{rule.response}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'finale' && (
        <div className="stack">
          <div className="card stack" style={{ gap: '0.65rem' }}>
            <h3>
              Статус:{' '}
              {session.status === 'revealed'
                ? 'Развязка раскрыта'
                : session.status === 'submitted'
                  ? 'Рапорт команды ожидает раскрытия'
                  : 'Расследование продолжается'}
            </h3>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', margin: 0 }}>
              Истинные виновные: <strong>{expectedCulprits.join(', ')}</strong>
            </p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={session.status === 'revealed'}
              onClick={() => onAction({ type: 'GM_REVEAL_SOLUTION' })}
            >
              <Eye size={16} />
              {session.status === 'revealed'
                ? 'Развязка уже открыта'
                : 'Раскрыть развязку команде'}
            </button>
          </div>

          <div className="card stack">
            <h4>Сверка ответов</h4>
            <div className="stack" style={{ gap: '0.55rem' }}>
              {scenario.finale.questions.map((q) => (
                <div
                  key={q.id}
                  className="card stack"
                  style={{ background: 'var(--bg-elevated)', gap: '0.3rem' }}
                >
                  <strong>
                    {q.id}. {q.question}
                  </strong>
                  <div style={{ fontSize: '0.86rem' }}>
                    <strong>Эталон:</strong> {q.expected_answer}
                  </div>
                  <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                    <strong>Ответ команды:</strong>{' '}
                    {session.finaleSubmission?.answers[q.id] ?? '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card stack">
            <h4>Официальная развязка</h4>
            <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65, margin: 0 }}>
              {scenario.finale.solution_key}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
