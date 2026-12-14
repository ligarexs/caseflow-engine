import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  FolderSearch,
  Maximize2,
  Megaphone,
  Send,
  StickyNote,
  Users,
  Wifi
} from 'lucide-react';
import { MediaPlaceholder } from '../components/common/MediaPlaceholder';
import { BriefingScreen } from '../components/hq/BriefingScreen';
import { BulletinsModal } from '../components/hq/BulletinsModal';
import { EvidenceBoard } from '../components/hq/EvidenceBoard';
import { FinalePanel } from '../components/hq/FinalePanel';
import { FinaleVerdictModal } from '../components/hq/FinaleVerdictModal';
import { SuspectPortraitModal } from '../components/hq/SuspectPortraitModal';
import { ToastBanner } from '../components/hq/ToastBanner';
import { formatTimerMs } from '../components/hq/TopStatusBar';
import { EvidenceModal } from '../components/viewers/EvidenceModal';
import {
  fetchLanPlayerState,
  sendLanPlayerSpotlight,
  sendLanStickyNote,
  subscribeLanEvents,
  toggleLanEvidenceTag
} from '../engine/lanClient';
import { resolveThemePreset, sanitizeThemeTokens } from '../engine/themes';
import { useAssetUrl } from '../hooks/useAssetUrl';
import type { AppRoute } from '../hooks/useHashRoute';
import type { ThemePresetId } from '../types/case';
import type {
  BoardNoteColor,
  PlayerSuspect,
  PlayerTag,
  PlayerViewState,
  SchemaAnnotation
} from '../types/session';

export interface LanPlayerPageProps {
  roomId: string;
  onApplyTheme: (theme: ThemePresetId, tokens?: Record<string, string>) => void;
  onNavigate: (route: AppRoute) => void;
}

const EMPTY_ANNOTATION: SchemaAnnotation = { pins: [], strokes: [] };

const STICKY_COLORS: Array<{ id: BoardNoteColor; hex: string; label: string }> = [
  { id: 'yellow', hex: '#f9ec9f', label: 'Жёлтый' },
  { id: 'pink', hex: '#f8cfd8', label: 'Розовый' },
  { id: 'mint', hex: '#ccf0d4', label: 'Зелёный' },
  { id: 'blue', hex: '#cce3fa', label: 'Голубой' }
];

const SuspectRowThumb: React.FC<{ storageKey: string; suspect: PlayerSuspect }> = ({
  storageKey,
  suspect
}) => {
  const { url } = useAssetUrl(storageKey, suspect.portrait_src);
  return (
    <div
      style={{
        width: 68,
        height: 68,
        borderRadius: 'var(--radius-sm)',
        overflow: 'hidden',
        border: '1px solid var(--border-strong)',
        background: 'var(--bg-muted)',
        flexShrink: 0
      }}
    >
      {url ? (
        <img
          src={url}
          alt={suspect.name}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <MediaPlaceholder kind="portrait" compact />
      )}
    </div>
  );
};

export const LanPlayerPage: React.FC<LanPlayerPageProps> = ({
  roomId,
  onApplyTheme,
  onNavigate
}) => {
  const [playerView, setPlayerView] = useState<PlayerViewState | null>(null);
  const [connectionState, setConnectionState] = useState<'connected' | 'reconnecting'>('connected');
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'archive' | 'dossier' | 'journal' | 'notes' | 'finale'>('archive');
  const [openEvidenceId, setOpenEvidenceId] = useState<string | null>(null);
  const [openSuspectId, setOpenSuspectId] = useState<string | null>(null);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [bulletinsOpen, setBulletinsOpen] = useState(false);
  const [allowPlayerSpotlight, setAllowPlayerSpotlight] = useState<boolean>(true);
  const [spotlightToast, setSpotlightToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [verdictDismissedSessionId, setVerdictDismissedSessionId] = useState<string | null>(null);
  const [verdictForcedOpen, setVerdictForcedOpen] = useState(false);
  const [journalSuspectFilter, setJournalSuspectFilter] = useState('all');
  const [liveRemainingMs, setLiveRemainingMs] = useState(0);
  const [dismissedNotifIds, setDismissedNotifIds] = useState<Set<string>>(() => new Set());

  const notesKey = `caseflow:lan-personal-notes:${roomId}`;
  const nickKey = 'caseflow:lan-nickname';
  const [personalNotes, setPersonalNotes] = useState<string>(() => {
    try {
      return window.localStorage.getItem(notesKey) ?? '';
    } catch {
      return '';
    }
  });
  const [nickname, setNickname] = useState<string>(() => {
    try {
      return window.localStorage.getItem(nickKey) ?? '';
    } catch {
      return '';
    }
  });
  const [stickyText, setStickyText] = useState('');
  const [stickyColor, setStickyColor] = useState<BoardNoteColor>('yellow');
  const [sendingSticky, setSendingSticky] = useState(false);
  const [stickyNotice, setStickyNotice] = useState<string | null>(null);
  const [stickyError, setStickyError] = useState<string | null>(null);

  const syncOnce = useCallback(async () => {
    try {
      const data = await fetchLanPlayerState(roomId);
      setPlayerView(data.playerView);
      if (typeof data.allowPlayerSpotlight === 'boolean') {
        setAllowPlayerSpotlight(data.allowPlayerSpotlight);
      }
      setError(null);
      onApplyTheme(
        resolveThemePreset(data.playerView.visualTheme),
        sanitizeThemeTokens(data.playerView.themeTokens)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Комната недоступна.');
    }
  }, [roomId, onApplyTheme]);

  useEffect(() => {
    void syncOnce();
  }, [syncOnce]);

  useEffect(() => {
    const unsubscribe = subscribeLanEvents(
      { roomId, role: 'player' },
      {
        onSync: (payload) => {
          setPlayerView(payload.playerView);
          if (typeof payload.allowPlayerSpotlight === 'boolean') {
            setAllowPlayerSpotlight(payload.allowPlayerSpotlight);
          }
          onApplyTheme(
            resolveThemePreset(payload.playerView.visualTheme),
            sanitizeThemeTokens(payload.playerView.themeTokens)
          );
        },
        onConnectionChange: (st) => setConnectionState(st),
        onRoomClosed: () => setError('Ведущий/хост закрыл доступ к комнате.')
      }
    );

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncOnce();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [roomId, syncOnce, onApplyTheme]);

  useEffect(() => {
    if (!playerView) return;
    const compute = () => {
      if (playerView.timerDurationMs <= 0) return 0;
      if (!playerView.timerRunning || playerView.timerAnchorAt === null) {
        return Math.max(0, playerView.timerRemainingMs);
      }
      return Math.max(0, playerView.timerRemainingMs - Math.max(0, Date.now() - playerView.timerAnchorAt));
    };
    setLiveRemainingMs(compute());
    if (!playerView.timerRunning) return;
    const id = window.setInterval(() => setLiveRemainingMs(compute()), 500);
    return () => window.clearInterval(id);
  }, [playerView]);

  const handleSavePersonalNotes = (val: string) => {
    setPersonalNotes(val);
    try {
      window.localStorage.setItem(notesKey, val);
    } catch {
      // Ignore storage quota/access errors
    }
  };

  const handleSaveNickname = (val: string) => {
    setNickname(val);
    try {
      window.localStorage.setItem(nickKey, val);
    } catch {
      // Ignore storage errors
    }
  };

  const handleSendSticky = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = stickyText.trim();
    if (!trimmed) return;
    setSendingSticky(true);
    setStickyError(null);
    setStickyNotice(null);
    try {
      await sendLanStickyNote(roomId, {
        text: trimmed,
        author: nickname.trim() || undefined,
        color: stickyColor
      });
      setStickyText('');
      setStickyNotice('Стикер отправлен на общую доску!');
      window.setTimeout(() => setStickyNotice(null), 2500);
    } catch (err) {
      setStickyError(err instanceof Error ? err.message : 'Ошибка отправки стикера.');
    } finally {
      setSendingSticky(false);
    }
  };

  const handlePlayerSpotlight = useCallback(
    async (item: { kind: 'evidence' | 'suspect'; id: string }) => {
      try {
        await sendLanPlayerSpotlight(roomId, item, nickname);
        setSpotlightToast({ kind: 'ok', text: `Материал ${item.id} выведен на общий экран!` });
      } catch (err) {
        setSpotlightToast({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Не удалось вывести на ТВ.'
        });
      }
      window.setTimeout(() => setSpotlightToast(null), 2600);
    },
    [roomId, nickname]
  );

  const handleToggleTag = useCallback(
    (evidenceId: string, tag: PlayerTag) => {
      setPlayerView((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          openEvidence: prev.openEvidence.map((ev) => {
            if (ev.id !== evidenceId) return ev;
            const exists = ev.tags.includes(tag);
            const nextTags: PlayerTag[] = exists ? [] : [tag];
            return { ...ev, tags: nextTags };
          })
        };
      });
      void toggleLanEvidenceTag(roomId, evidenceId, tag).catch(() => void syncOnce());
    },
    [roomId, syncOnce]
  );

  const suspectNameMap = useMemo(
    () => new Map((playerView?.suspects ?? []).map((s) => [s.id, s.name])),
    [playerView?.suspects]
  );

  if (error) {
    return (
      <div className="lan-mobile-shell" style={{ justifyContent: 'center' }}>
        <div className="card stack" style={{ textAlign: 'center' }}>
          <h3>Комната {roomId} недоступна</h3>
          <p className="muted">{error}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate({ page: 'home' })}
          >
            На главную
          </button>
        </div>
      </div>
    );
  }

  if (!playerView) {
    return (
      <div className="lan-mobile-shell" style={{ justifyContent: 'center', textAlign: 'center' }}>
        <p>Подключение к делу…</p>
      </div>
    );
  }

  if (playerView.status === 'briefing') {
    return (
      <div className="lan-mobile-shell">
        <header className="card row-between" style={{ padding: '0.65rem 0.85rem', gap: '0.4rem' }}>
          <span className="badge badge-accent">Вводная история</span>
          <span className={`badge ${connectionState === 'connected' ? 'badge-success' : 'badge-warning'}`}>
            <Wifi size={12} />
            {connectionState === 'connected' ? 'Онлайн' : 'Переподкл…'}
          </span>
        </header>
        <BriefingScreen playerView={playerView} readOnly compact />
      </div>
    );
  }

  const activeEvidence = openEvidenceId
    ? playerView.openEvidence.find((e) => e.id === openEvidenceId) ?? null
    : null;
  const activeSuspectModal = openSuspectId
    ? playerView.suspects.find((s) => s.id === openSuspectId) ?? null
    : null;

  const visibleNotifications = playerView.notifications.filter(
    (n) => !dismissedNotifIds.has(n.id)
  );
  const journalEntries = [...playerView.interrogationLog]
    .filter((item) => journalSuspectFilter === 'all' || item.suspectId === journalSuspectFilter)
    .reverse();

  return (
    <div className="lan-mobile-shell">
      <header className="card stack" style={{ gap: '0.45rem', padding: '0.75rem' }}>
        <div className="row-between" style={{ gap: '0.4rem' }}>
          <div className="row" style={{ gap: '0.35rem' }}>
            <span className="badge badge-accent">
              Акт {playerView.currentAct.order}/{playerView.totalActs}
            </span>
            <span className={`badge ${connectionState === 'connected' ? 'badge-success' : 'badge-warning'}`}>
              <Wifi size={12} />
              {connectionState === 'connected' ? 'Онлайн' : 'Переподкл…'}
            </span>
          </div>
          <div className="row" style={{ gap: '0.35rem' }}>
            <span className="timer-pill" style={{ padding: '0.2rem 0.55rem', fontSize: '0.88rem' }}>
              <Clock size={13} />
              {playerView.timerDurationMs <= 0 ? '∞' : formatTimerMs(liveRemainingMs)}
            </span>
            <button type="button" className="btn btn-sm" onClick={() => setBriefingOpen(true)}>
              <BookOpen size={14} />
              Брифинг
            </button>
            {playerView.publishedBulletins.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => setBulletinsOpen(true)}>
                <Megaphone size={14} />
                Сводки ({playerView.publishedBulletins.length})
              </button>
            )}
          </div>
        </div>
        <h3 style={{ margin: 0, fontSize: '1.05rem' }}>{playerView.title}</h3>
        {playerView.currentAct.goal && (
          <p className="muted" style={{ fontSize: '0.8rem', margin: 0 }}>
            Цель: {playerView.currentAct.goal}
          </p>
        )}
      </header>

      {spotlightToast && (
        <div
          className="card"
          style={{
            padding: '0.55rem 0.85rem',
            background: spotlightToast.kind === 'ok' ? 'var(--success-soft)' : 'var(--warning-soft)',
            borderColor: spotlightToast.kind === 'ok' ? 'var(--success)' : 'var(--warning)',
            fontSize: '0.86rem',
            fontWeight: 600
          }}
        >
          {spotlightToast.text}
        </div>
      )}

      <ToastBanner
        notifications={visibleNotifications}
        onDismiss={(id) => setDismissedNotifIds((prev) => new Set([...prev, id]))}
      />

      <nav className="tabs-bar" aria-label="Разделы игрока">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'archive' ? 'active' : ''}`}
          onClick={() => setActiveTab('archive')}
        >
          <FolderSearch size={15} />
          Архив ({playerView.openEvidence.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'dossier' ? 'active' : ''}`}
          onClick={() => setActiveTab('dossier')}
        >
          <Users size={15} />
          Досье ({playerView.suspects.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'journal' ? 'active' : ''}`}
          onClick={() => setActiveTab('journal')}
        >
          <ClipboardList size={15} />
          Журнал ({playerView.interrogationLog.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'notes' ? 'active' : ''}`}
          onClick={() => setActiveTab('notes')}
        >
          <StickyNote size={15} />
          Заметки
        </button>
        {playerView.status === 'revealed' && playerView.debrief && (
          <button
            type="button"
            className={`tab-btn ${activeTab === 'finale' ? 'active' : ''}`}
            onClick={() => setActiveTab('finale')}
          >
            <Award size={15} />
            Итоги
          </button>
        )}
      </nav>

      {activeTab === 'archive' && (
        <EvidenceBoard
          playerView={playerView}
          readOnly
          canToggleTags
          hideBoardMode
          onOpenEvidence={(id) => setOpenEvidenceId(id)}
          onSubmitCode={() => false}
          onToggleTag={handleToggleTag}
          onSpotlightEvidence={
            allowPlayerSpotlight
              ? (id) => void handlePlayerSpotlight({ kind: 'evidence', id })
              : undefined
          }
        />
      )}

      {activeTab === 'dossier' && (
        <div className="stack">
          {(() => {
            const suspectsOnly = playerView.suspects.filter((s) => s.characterType !== 'witness');
            const witnessesOnly = playerView.suspects.filter((s) => s.characterType === 'witness');
            const groups =
              witnessesOnly.length > 0
                ? [
                    { label: `Подозреваемые (${suspectsOnly.length})`, items: suspectsOnly },
                    { label: `Свидетели (${witnessesOnly.length})`, items: witnessesOnly }
                  ]
                : [{ label: null as string | null, items: playerView.suspects }];

            return groups.map((group, gIdx) => (
              <div key={gIdx} className="stack" style={{ gap: '0.6rem' }}>
                {group.label && <span className="field-label">{group.label}</span>}
                {group.items.map((suspect) => (
                  <div key={suspect.id} className="card stack" style={{ gap: '0.65rem' }}>
                    <div className="row" style={{ gap: '0.75rem', alignItems: 'flex-start' }}>
                      <button
                        type="button"
                        className="portrait-clickable"
                        onClick={() => setOpenSuspectId(suspect.id)}
                        aria-label={`Портрет ${suspect.name}`}
                      >
                        <SuspectRowThumb storageKey={playerView.storageKey} suspect={suspect} />
                      </button>
                      <div className="stack" style={{ gap: '0.2rem', flex: 1 }}>
                        <div className="row-between" style={{ gap: '0.35rem' }}>
                          <div className="row" style={{ gap: '0.3rem' }}>
                            <span className="badge badge-accent">{suspect.id}</span>
                            {suspect.characterType === 'witness' && (
                              <span className="badge">Свидетель</span>
                            )}
                          </div>
                          <div className="row" style={{ gap: '0.3rem' }}>
                            {allowPlayerSpotlight && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() =>
                                  void handlePlayerSpotlight({ kind: 'suspect', id: suspect.id })
                                }
                              >
                                <ExternalLink size={13} />
                                На ТВ
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setOpenSuspectId(suspect.id)}
                            >
                              <Maximize2 size={13} />
                              Портрет
                            </button>
                          </div>
                        </div>
                        <strong>{suspect.name}</strong>
                        <span className="muted" style={{ fontSize: '0.84rem' }}>
                          {suspect.role}
                          {suspect.age !== null ? ` · ${suspect.age} л.` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="stack" style={{ gap: '0.45rem', fontSize: '0.86rem' }}>
                      <div>
                        <strong>Биография:</strong> {suspect.bio}
                      </div>
                      {suspect.characterType === 'witness' ? (
                        <div>
                          <strong>Показания:</strong> {suspect.testimony || suspect.alibi}
                        </div>
                      ) : (
                        <>
                          <div>
                            <strong>Мотив:</strong> {suspect.motive}
                          </div>
                          <div>
                            <strong>Алиби:</strong> {suspect.alibi}
                          </div>
                        </>
                      )}
                    </div>

                    {(suspect.maxBasicQuestions !== null || suspect.maxConfrontations !== null) && (
                      <div className="row" style={{ gap: '0.4rem' }}>
                        {suspect.maxBasicQuestions !== null && (
                          <span className="badge">
                            Вопросы: {suspect.askedBasicCount}/{suspect.maxBasicQuestions}
                          </span>
                        )}
                        {suspect.maxConfrontations !== null && (
                          <span className="badge">
                            Улики: {suspect.usedConfrontationEvidenceIds.length}/{suspect.maxConfrontations}
                          </span>
                        )}
                      </div>
                    )}

                    {suspect.basic_qa.some((qa) => qa.asked) && (
                      <div className="stack" style={{ gap: '0.35rem', paddingTop: '0.35rem', borderTop: '1px solid var(--border-subtle)' }}>
                        <span className="field-label">Полученные ответы на опрос</span>
                        {suspect.basic_qa
                          .filter((qa) => qa.asked)
                          .map((qa, idx) => (
                            <div key={idx} className="card" style={{ background: 'var(--bg-elevated)', padding: '0.55rem 0.7rem' }}>
                              <div className="row" style={{ gap: '0.3rem', marginBottom: '0.2rem' }}>
                                <CheckCircle2 size={13} />
                                <strong style={{ fontSize: '0.84rem' }}>{qa.question}</strong>
                              </div>
                              <p style={{ fontSize: '0.84rem', margin: 0 }}>«{qa.answer}»</p>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ));
          })()}
        </div>
      )}

      {activeTab === 'journal' && (
        <div className="card stack">
          <div className="row-between" style={{ gap: '0.5rem' }}>
            <h4 style={{ margin: 0 }}>Сводный журнал допросов</h4>
            <select
              aria-label="Фильтр журнала по фигуранту"
              className="select"
              style={{ width: 'auto' }}
              value={journalSuspectFilter}
              onChange={(e) => setJournalSuspectFilter(e.target.value)}
            >
              <option value="all">Все фигуранты</option>
              {playerView.suspects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id} — {s.name}
                </option>
              ))}
            </select>
          </div>

          {journalEntries.length === 0 ? (
            <p className="muted">Записей допросов пока нет.</p>
          ) : (
            <div className="stack" style={{ gap: '0.55rem' }}>
              {journalEntries.map((entry) => (
                <div key={entry.id} className="card" style={{ background: 'var(--bg-elevated)' }}>
                  <div className="row-between" style={{ gap: '0.35rem', marginBottom: '0.25rem' }}>
                    <div className="row" style={{ gap: '0.3rem' }}>
                      <span className="badge badge-accent">
                        {suspectNameMap.get(entry.suspectId) ?? entry.suspectId}
                      </span>
                      <span className="badge">
                        {entry.type === 'basic_qa' ? 'Вопрос' : 'Улика'}
                      </span>
                      {entry.type === 'confrontation' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setOpenEvidenceId(entry.questionOrEvidenceId)}
                        >
                          {entry.questionOrEvidenceId}
                        </button>
                      )}
                    </div>
                    {entry.unlockedEvidenceId && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => setOpenEvidenceId(entry.unlockedEvidenceId)}
                      >
                        Открыта {entry.unlockedEvidenceId}
                      </button>
                    )}
                  </div>
                  <strong style={{ fontSize: '0.86rem' }}>{entry.questionOrTitle}</strong>
                  <p style={{ marginTop: '0.25rem', fontSize: '0.86rem' }}>{entry.response}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'notes' && (
        <div className="stack">
          <form onSubmit={(e) => void handleSendSticky(e)} className="card stack">
            <h4 style={{ margin: 0 }}>Отправить стикер на общую доску</h4>
            <div className="row-between" style={{ gap: '0.5rem' }}>
              <input
                type="text"
                className="input"
                style={{ flex: '1 1 160px' }}
                maxLength={24}
                placeholder="Ваше имя (опционально)"
                value={nickname}
                onChange={(e) => handleSaveNickname(e.target.value)}
              />
              <div className="row" style={{ gap: '0.35rem' }}>
                {STICKY_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`Цвет стикера: ${c.label}`}
                    className={`board-color-dot ${stickyColor === c.id ? 'selected' : ''}`}
                    style={{ background: c.hex }}
                    onClick={() => setStickyColor(c.id)}
                  />
                ))}
              </div>
            </div>
            <textarea
              className="textarea"
              maxLength={180}
              placeholder="Короткая гипотеза или важная дата для команды на общий экран (до 180 символов)…"
              value={stickyText}
              onChange={(e) => setStickyText(e.target.value)}
            />
            {stickyError && (
              <span style={{ color: 'var(--danger)', fontSize: '0.84rem' }}>{stickyError}</span>
            )}
            {stickyNotice && (
              <span style={{ color: 'var(--success)', fontSize: '0.84rem', fontWeight: 600 }}>
                {stickyNotice}
              </span>
            )}
            <button
              type="submit"
              className="btn btn-primary"
              disabled={sendingSticky || !stickyText.trim()}
            >
              <Send size={15} />
              {sendingSticky ? 'Отправка…' : 'Прикрепить на доску связей'}
            </button>
          </form>

          <div className="card stack">
            <h4 style={{ margin: 0 }}>Личный блокнот (только на этом телефоне)</h4>
            <textarea
              className="textarea"
              style={{ minHeight: 200 }}
              placeholder="Ваши личные заметки и подозрения…"
              value={personalNotes}
              onChange={(e) => handleSavePersonalNotes(e.target.value)}
            />
          </div>
        </div>
      )}

      {activeTab === 'finale' && playerView.status === 'revealed' && playerView.debrief && (
        <FinalePanel
          playerView={playerView}
          readOnly
          suppressAutoVerdictModal
          onSubmitFinale={() => {}}
          onToggleDebriefAllEvidence={() => {}}
          onOpenEvidence={(id) => setOpenEvidenceId(id)}
        />
      )}

      {playerView.status === 'revealed' &&
        playerView.debrief &&
        (verdictForcedOpen || verdictDismissedSessionId !== playerView.sessionId) && (
          <FinaleVerdictModal
            storageKey={playerView.storageKey}
            debrief={playerView.debrief}
            suspects={playerView.suspects}
            onProceedToDebrief={() => {
              setVerdictDismissedSessionId(playerView.sessionId);
              setVerdictForcedOpen(false);
              setActiveTab('finale');
            }}
          />
        )}

      {activeEvidence && (
        <EvidenceModal
          storageKey={playerView.storageKey}
          evidence={activeEvidence}
          highlights={playerView.documentHighlights[activeEvidence.id] ?? []}
          schemaAnnotation={playerView.schemaAnnotations[activeEvidence.id] ?? EMPTY_ANNOTATION}
          readOnly
          canToggleTags
          audioMobileHint
          onSpotlight={
            allowPlayerSpotlight
              ? () => void handlePlayerSpotlight({ kind: 'evidence', id: activeEvidence.id })
              : undefined
          }
          onClose={() => setOpenEvidenceId(null)}
          onToggleTag={(tag) => handleToggleTag(activeEvidence.id, tag)}
          onRevealHint={() => {}}
          onAddHighlight={() => {}}
          onRemoveHighlight={() => {}}
          onUpdateSchema={() => {}}
          onClearSchema={() => {}}
          onAppendNote={() => {}}
        />
      )}

      {activeSuspectModal && (
        <SuspectPortraitModal
          storageKey={playerView.storageKey}
          suspect={activeSuspectModal}
          onSpotlight={
            allowPlayerSpotlight
              ? () => void handlePlayerSpotlight({ kind: 'suspect', id: activeSuspectModal.id })
              : undefined
          }
          onClose={() => setOpenSuspectId(null)}
        />
      )}

      {briefingOpen && (
        <BriefingScreen playerView={playerView} isModal onClose={() => setBriefingOpen(false)} />
      )}

      {bulletinsOpen && (
        <BulletinsModal
          storageKey={playerView.storageKey}
          bulletins={playerView.publishedBulletins}
          onClose={() => setBulletinsOpen(false)}
        />
      )}
    </div>
  );
};
