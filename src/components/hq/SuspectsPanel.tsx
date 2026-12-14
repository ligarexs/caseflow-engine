import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Lock,
  Maximize2,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldQuestion,
  Sparkles,
  User
} from 'lucide-react';
import { useAssetUrl } from '../../hooks/useAssetUrl';
import type { PlayerSuspect, PlayerViewState } from '../../types/session';
import { MediaPlaceholder } from '../common/MediaPlaceholder';
import { SuspectPortraitModal } from './SuspectPortraitModal';

export interface SuspectsPanelProps {
  playerView: PlayerViewState;
  readOnly?: boolean;
  onAskBasicQa: (suspectId: string, qaIndex: number) => void;
  onPresentEvidence: (suspectId: string, evidenceId: string) => void;
  onOpenEvidence: (evidenceId: string) => void;
  onSpotlightSuspect?: (suspectId: string) => void;
}

interface EvidenceEligibility {
  allowed: boolean;
  reason: 'new_slot' | 'free_retry' | 'already_matched' | 'tried_this_act' | 'limit_reached';
  label: string;
}

function getEvidenceEligibility(suspect: PlayerSuspect, evId: string): EvidenceEligibility {
  if (suspect.matchedConfrontationEvidenceIds.includes(evId)) {
    return { allowed: false, reason: 'already_matched', label: 'Уже предъявлена' };
  }
  if (suspect.triedThisActEvidenceIds.includes(evId)) {
    return { allowed: false, reason: 'tried_this_act', label: 'Без реакции в этом акте' };
  }
  if (suspect.usedConfrontationEvidenceIds.includes(evId)) {
    return { allowed: true, reason: 'free_retry', label: 'Повторно — бесплатно' };
  }
  if (
    suspect.maxConfrontations !== null &&
    suspect.usedConfrontationEvidenceIds.length >= suspect.maxConfrontations
  ) {
    return { allowed: false, reason: 'limit_reached', label: 'Лимит исчерпан' };
  }
  return { allowed: true, reason: 'new_slot', label: '' };
}

const SuspectPortrait: React.FC<{
  storageKey: string;
  suspect: PlayerSuspect;
  size?: number;
}> = ({ storageKey, suspect, size = 72 }) => {
  const { url } = useAssetUrl(storageKey, suspect.portrait_src);
  return (
    <div
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: 'var(--radius-sm)',
        overflow: 'hidden',
        border: '1px solid var(--border-strong)',
        background: 'var(--bg-muted)'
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

export const SuspectsPanel: React.FC<SuspectsPanelProps> = ({
  playerView,
  readOnly = false,
  onAskBasicQa,
  onPresentEvidence,
  onOpenEvidence,
  onSpotlightSuspect
}) => {
  const [subTab, setSubTab] = useState<'dossier' | 'journal'>('dossier');
  const [selectedSuspectId, setSelectedSuspectId] = useState<string>(
    playerView.suspects[0]?.id ?? ''
  );
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string>(
    playerView.openEvidence[0]?.id ?? ''
  );
  const [portraitModalSuspectId, setPortraitModalSuspectId] = useState<string | null>(null);
  const [dragOverSuspectId, setDragOverSuspectId] = useState<string | null>(null);
  const [journalFilterId, setJournalFilterId] = useState<string>('all');

  const activeSuspect =
    playerView.suspects.find((s) => s.id === selectedSuspectId) ??
    playerView.suspects[0] ??
    null;

  const portraitModalSuspect = portraitModalSuspectId
    ? playerView.suspects.find((s) => s.id === portraitModalSuspectId) ?? null
    : null;

  useEffect(() => {
    if (!activeSuspect || playerView.openEvidence.length === 0) return;
    const currentExists = playerView.openEvidence.some((ev) => ev.id === selectedEvidenceId);
    const currentElig = currentExists
      ? getEvidenceEligibility(activeSuspect, selectedEvidenceId)
      : null;
    if (currentElig?.allowed) return;
    const firstAllowed = playerView.openEvidence.find(
      (ev) => getEvidenceEligibility(activeSuspect, ev.id).allowed
    );
    const nextId = firstAllowed?.id ?? playerView.openEvidence[0]?.id ?? '';
    if (nextId !== selectedEvidenceId) {
      setSelectedEvidenceId(nextId);
    }
  }, [activeSuspect, playerView.openEvidence, selectedEvidenceId]);

  const suspectLogs = useMemo(() => {
    if (!activeSuspect) return [];
    return [...playerView.interrogationLog]
      .filter((entry) => entry.suspectId === activeSuspect.id)
      .reverse();
  }, [playerView.interrogationLog, activeSuspect]);

  const journalLogs = useMemo(() => {
    return [...playerView.interrogationLog]
      .filter((entry) => journalFilterId === 'all' || entry.suspectId === journalFilterId)
      .reverse();
  }, [playerView.interrogationLog, journalFilterId]);

  const suspectNameMap = useMemo(
    () => new Map(playerView.suspects.map((s) => [s.id, s.name])),
    [playerView.suspects]
  );

  const interrogationLocked = playerView.interrogationLocked;
  const actionsDisabled = readOnly || playerView.status !== 'active';
  const interrogationDisabled = actionsDisabled || interrogationLocked;

  const handleDropEvidence = (suspectId: string, e: React.DragEvent) => {
    e.preventDefault();
    setDragOverSuspectId(null);
    if (interrogationDisabled) return;
    const evId = e.dataTransfer.getData('text/plain').trim();
    if (!evId) return;
    const exists = playerView.openEvidence.some((item) => item.id === evId);
    if (!exists) return;
    setSelectedSuspectId(suspectId);
    const targetSuspect = playerView.suspects.find((s) => s.id === suspectId);
    if (targetSuspect && !getEvidenceEligibility(targetSuspect, evId).allowed) {
      return;
    }
    onPresentEvidence(suspectId, evId);
  };

  const handlePresentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSuspect || !selectedEvidenceId || interrogationDisabled) return;
    if (!getEvidenceEligibility(activeSuspect, selectedEvidenceId).allowed) return;
    onPresentEvidence(activeSuspect.id, selectedEvidenceId);
  };

  return (
    <div className="stack">
      <div className="tabs-bar">
        <button
          type="button"
          className={`tab-btn ${subTab === 'dossier' ? 'active' : ''}`}
          onClick={() => setSubTab('dossier')}
        >
          <User size={16} />
          Досье и допросы ({playerView.suspects.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${subTab === 'journal' ? 'active' : ''}`}
          onClick={() => setSubTab('journal')}
        >
          <ClipboardList size={16} />
          Сводный журнал допросов ({playerView.interrogationLog.length})
        </button>
      </div>

      {subTab === 'dossier' ? (
        <div className="split-layout">
          <div className="stack">
            {(() => {
              const suspectsOnly = playerView.suspects.filter(
                (s) => s.characterType !== 'witness'
              );
              const witnessesOnly = playerView.suspects.filter(
                (s) => s.characterType === 'witness'
              );
              const groups =
                witnessesOnly.length > 0
                  ? [
                      { label: `Подозреваемые (${suspectsOnly.length})`, items: suspectsOnly },
                      { label: `Свидетели (${witnessesOnly.length})`, items: witnessesOnly }
                    ]
                  : [{ label: null as string | null, items: playerView.suspects }];

              return groups.map((group, gIdx) => (
                <div key={gIdx} className="stack" style={{ gap: '0.5rem' }}>
                  {group.label && (
                    <span className="field-label" style={{ paddingLeft: '0.15rem' }}>
                      {group.label}
                    </span>
                  )}
                  {group.items.map((suspect) => {
                    const isSelected = activeSuspect?.id === suspect.id;
                    const isDragOver = dragOverSuspectId === suspect.id;
                    const logCount = playerView.interrogationLog.filter(
                      (item) => item.suspectId === suspect.id
                    ).length;

                    return (
                      <button
                        key={suspect.id}
                        type="button"
                        className={`card suspect-card-drop ${isDragOver ? 'drag-over' : ''}`}
                        onClick={() => setSelectedSuspectId(suspect.id)}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (!interrogationDisabled) setDragOverSuspectId(suspect.id);
                        }}
                        onDragLeave={() => {
                          if (dragOverSuspectId === suspect.id) setDragOverSuspectId(null);
                        }}
                        onDrop={(e) => handleDropEvidence(suspect.id, e)}
                        style={{
                          textAlign: 'left',
                          borderColor: isSelected ? 'var(--accent)' : undefined,
                          borderWidth: isSelected ? '2px' : undefined,
                          background: isSelected ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                          display: 'flex',
                          gap: '0.75rem',
                          alignItems: 'center'
                        }}
                      >
                        <SuspectPortrait
                          storageKey={playerView.storageKey}
                          suspect={suspect}
                          size={58}
                        />
                        <div className="stack" style={{ gap: '0.2rem', flex: 1, minWidth: 0 }}>
                          <div className="row-between">
                            <div className="row" style={{ gap: '0.3rem' }}>
                              <span className="badge badge-accent">{suspect.id}</span>
                              {suspect.characterType === 'witness' && (
                                <span className="badge">Свидетель</span>
                              )}
                            </div>
                            {logCount > 0 && (
                              <span className="badge">Записей: {logCount}</span>
                            )}
                          </div>
                          <strong style={{ fontSize: '0.98rem' }}>{suspect.name}</strong>
                          <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                            {suspect.role}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ));
            })()}
          </div>

          {activeSuspect && (() => {
            const basicLimitReached =
              activeSuspect.maxBasicQuestions !== null &&
              activeSuspect.askedBasicCount >= activeSuspect.maxBasicQuestions;
            const confrontUsedCount = activeSuspect.usedConfrontationEvidenceIds.length;
            const confrontLimitReached =
              activeSuspect.maxConfrontations !== null &&
              confrontUsedCount >= activeSuspect.maxConfrontations;
            const selectedEligibility = selectedEvidenceId
              ? getEvidenceEligibility(activeSuspect, selectedEvidenceId)
              : null;

            return (
              <div className="stack">
                <div className="card stack">
                  <div className="row" style={{ alignItems: 'flex-start', gap: '1rem' }}>
                    <button
                      type="button"
                      className="portrait-clickable"
                      onClick={() => setPortraitModalSuspectId(activeSuspect.id)}
                      aria-label={`Открыть портрет ${activeSuspect.name} во весь экран`}
                      title="Открыть портрет и досье во весь экран"
                    >
                      <SuspectPortrait
                        storageKey={playerView.storageKey}
                        suspect={activeSuspect}
                        size={96}
                      />
                    </button>
                    <div className="stack" style={{ gap: '0.35rem', flex: 1 }}>
                      <div className="row-between" style={{ gap: '0.5rem' }}>
                        <div className="row">
                          <span className="badge badge-accent">{activeSuspect.id}</span>
                          {activeSuspect.characterType === 'witness' && (
                            <span className="badge">Свидетель</span>
                          )}
                          {activeSuspect.age !== null && (
                            <span className="badge">Возраст: {activeSuspect.age}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setPortraitModalSuspectId(activeSuspect.id)}
                        >
                          <Maximize2 size={14} />
                          Портрет во весь экран
                        </button>
                      </div>
                      <h3>{activeSuspect.name}</h3>
                      <p style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                        {activeSuspect.role}
                      </p>
                    </div>
                  </div>

                  {activeSuspect.characterType === 'witness' ? (
                    <div className="grid-2" style={{ gap: '0.75rem' }}>
                      <div className="card" style={{ background: 'var(--bg-elevated)', padding: '0.75rem' }}>
                        <span className="field-label">Биография</span>
                        <p style={{ fontSize: '0.88rem', marginTop: '0.25rem' }}>{activeSuspect.bio}</p>
                      </div>
                      <div className="card" style={{ background: 'var(--bg-elevated)', padding: '0.75rem' }}>
                        <span className="field-label">Показания свидетеля</span>
                        <p style={{ fontSize: '0.88rem', marginTop: '0.25rem' }}>
                          {activeSuspect.testimony || activeSuspect.alibi}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid-3" style={{ gap: '0.75rem' }}>
                      <div className="card" style={{ background: 'var(--bg-elevated)', padding: '0.75rem' }}>
                        <span className="field-label">Биография</span>
                        <p style={{ fontSize: '0.88rem', marginTop: '0.25rem' }}>{activeSuspect.bio}</p>
                      </div>
                      <div className="card" style={{ background: 'var(--bg-elevated)', padding: '0.75rem' }}>
                        <span className="field-label">Возможный мотив</span>
                        <p style={{ fontSize: '0.88rem', marginTop: '0.25rem' }}>
                          {activeSuspect.motive}
                        </p>
                      </div>
                      <div className="card" style={{ background: 'var(--bg-elevated)', padding: '0.75rem' }}>
                        <span className="field-label">Заявленное алиби</span>
                        <p style={{ fontSize: '0.88rem', marginTop: '0.25rem' }}>
                          {activeSuspect.alibi}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {interrogationLocked && (
                  <div
                    className="card row"
                    style={{
                      background: 'var(--warning-soft)',
                      borderColor: 'var(--warning)',
                      gap: '0.6rem',
                      padding: '0.75rem 0.95rem'
                    }}
                  >
                    <Lock size={16} />
                    <span style={{ fontSize: '0.88rem' }}>
                      Допросы и предъявление улик откроются с Акта {playerView.interrogationMinActOrder}
                      {playerView.interrogationMinActTitle
                        ? ` («${playerView.interrogationMinActTitle}»)`
                        : ''}
                      . Сейчас изучите материалы дела и досье фигурантов.
                    </span>
                  </div>
                )}

                <div className="card stack">
                  <div className="row-between">
                    <div className="row">
                      <ShieldQuestion size={18} />
                      <h4>Базовый опрос</h4>
                    </div>
                    {activeSuspect.maxBasicQuestions !== null && (
                      <span className={`badge ${basicLimitReached ? 'badge-warning' : ''}`}>
                        Вопросы: {activeSuspect.askedBasicCount} / {activeSuspect.maxBasicQuestions}
                      </span>
                    )}
                  </div>
                  {basicLimitReached && (
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      Квота базовых вопросов по этому фигуранту исчерпана ({activeSuspect.askedBasicCount} из{' '}
                      {activeSuspect.maxBasicQuestions}). Оставшиеся вопросы автоматически заблокированы.
                    </p>
                  )}
                  {activeSuspect.basic_qa.length === 0 ? (
                    <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                      У данного фигуранта нет базовых вопросов.
                    </p>
                  ) : (
                    <div className="stack" style={{ gap: '0.5rem' }}>
                      {activeSuspect.basic_qa.map((qa, idx) => (
                        <div
                          key={idx}
                          className="card"
                          style={{
                            background: 'var(--bg-elevated)',
                            padding: '0.7rem 0.85rem',
                            opacity: !qa.asked && basicLimitReached ? 0.65 : 1
                          }}
                        >
                          <div className="row-between">
                            <span style={{ fontWeight: 600 }}>{qa.question}</span>
                            {qa.asked ? (
                              <span className="badge badge-success">
                                <CheckCircle2 size={13} />
                                Опрошен
                              </span>
                            ) : (
                              <button
                                type="button"
                                className={`btn btn-sm ${basicLimitReached ? '' : 'btn-primary'}`}
                                disabled={interrogationDisabled || basicLimitReached}
                                onClick={() => onAskBasicQa(activeSuspect.id, idx)}
                              >
                                {basicLimitReached ? (
                                  <>
                                    <Lock size={13} />
                                    Заблокировано
                                  </>
                                ) : (
                                  'Задать вопрос'
                                )}
                              </button>
                            )}
                          </div>
                          {qa.asked && (
                            <p style={{ marginTop: '0.5rem', color: 'var(--text-secondary)' }}>
                              «{qa.answer}»
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  className={`card stack suspect-card-drop ${
                    dragOverSuspectId === `panel::${activeSuspect.id}` ? 'drag-over' : ''
                  }`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!interrogationDisabled) setDragOverSuspectId(`panel::${activeSuspect.id}`);
                  }}
                  onDragLeave={() => {
                    if (dragOverSuspectId === `panel::${activeSuspect.id}`) {
                      setDragOverSuspectId(null);
                    }
                  }}
                  onDrop={(e) => handleDropEvidence(activeSuspect.id, e)}
                >
                  <div className="row-between">
                    <div className="row">
                      <MessageSquare size={18} />
                      <h4>Конфронтация: предъявить улику</h4>
                    </div>
                    {activeSuspect.maxConfrontations !== null && (
                      <span className={`badge ${confrontLimitReached ? 'badge-warning' : ''}`}>
                        Улик предъявлено: {confrontUsedCount} / {activeSuspect.maxConfrontations}
                      </span>
                    )}
                  </div>
                  {activeSuspect.maxConfrontations !== null && (
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      {confrontLimitReached
                        ? 'Лимит предъявления новых улик этому фигуранту исчерпан. Можно повторно показать улику, не давшую реакции в прошлых актах.'
                        : `Доступно новых проверок: ${Math.max(0, activeSuspect.maxConfrontations - confrontUsedCount)}. Повтор в новом акте после неудачи квоту не тратит.`}
                    </p>
                  )}

                  <form onSubmit={handlePresentSubmit} className="row" style={{ flexWrap: 'nowrap' }}>
                    <select
                      aria-label="Выберите открытую улику"
                      className="select"
                      disabled={interrogationDisabled || playerView.openEvidence.length === 0}
                      value={selectedEvidenceId}
                      onChange={(e) => setSelectedEvidenceId(e.target.value)}
                    >
                      {playerView.openEvidence.map((ev) => {
                        const elig = getEvidenceEligibility(activeSuspect, ev.id);
                        return (
                          <option key={ev.id} value={ev.id} disabled={!elig.allowed}>
                            {ev.id} — {ev.title}
                            {elig.label ? ` (${elig.label})` : ''}
                          </option>
                        );
                      })}
                    </select>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={
                        interrogationDisabled ||
                        !selectedEvidenceId ||
                        !selectedEligibility?.allowed
                      }
                    >
                      <Send size={15} />
                      Предъявить
                    </button>
                  </form>

                  {playerView.openEvidence.length > 0 && !interrogationDisabled && (
                    <div className="stack" style={{ gap: '0.35rem' }}>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        Или перетащите чип улики на карточку персонажа / в это окно:
                      </span>
                      <div className="row" style={{ gap: '0.35rem' }}>
                        {playerView.openEvidence.map((ev) => {
                          const elig = getEvidenceEligibility(activeSuspect, ev.id);
                          return (
                            <span
                              key={ev.id}
                              draggable={elig.allowed}
                              onDragStart={(e) => {
                                if (!elig.allowed) {
                                  e.preventDefault();
                                  return;
                                }
                                e.dataTransfer.setData('text/plain', ev.id);
                              }}
                              className={`badge ${elig.reason === 'free_retry' ? 'badge-accent' : ''}`}
                              style={{
                                cursor: elig.allowed ? 'grab' : 'not-allowed',
                                opacity: elig.allowed ? 1 : 0.48
                              }}
                              title={
                                elig.label
                                  ? `${ev.id} — ${elig.label}`
                                  : `Перетащите ${ev.id} на фигуранта`
                              }
                            >
                              {elig.reason === 'free_retry' && <RefreshCw size={11} />}
                              {ev.id}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

              <div className="card stack">
                <h4>Протокол допроса: {activeSuspect.name}</h4>
                {suspectLogs.length === 0 ? (
                  <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                    Пока нет записей допроса. Задайте базовый вопрос или предъявите улику.
                  </p>
                ) : (
                  <div className="stack" style={{ gap: '0.6rem' }}>
                    {suspectLogs.map((entry) => (
                      <div
                        key={entry.id}
                        className="card"
                        style={{
                          background: 'var(--bg-elevated)',
                          borderLeft: `4px solid ${
                            entry.matched ? 'var(--accent)' : 'var(--border-strong)'
                          }`
                        }}
                      >
                        <div className="row-between" style={{ marginBottom: '0.35rem' }}>
                          <div className="row">
                            <span className="badge">
                              {entry.type === 'basic_qa' ? 'Базовый вопрос' : 'Конфронтация'}
                            </span>
                            <strong>{entry.questionOrTitle}</strong>
                          </div>
                          {entry.unlockedEvidenceId && (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => onOpenEvidence(entry.unlockedEvidenceId!)}
                            >
                              <Sparkles size={13} />
                              Открыта {entry.unlockedEvidenceId}
                            </button>
                          )}
                        </div>
                        <p style={{ lineHeight: 1.55 }}>{entry.response}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            );
          })()}
        </div>
      ) : (
        <div className="card stack">
          <div className="row-between">
            <h3>Сводный журнал допросов</h3>
            <select
              aria-label="Фильтр журнала по подозреваемому"
              className="select"
              style={{ width: 'auto', minWidth: '220px' }}
              value={journalFilterId}
              onChange={(e) => setJournalFilterId(e.target.value)}
            >
              <option value="all">Все подозреваемые</option>
              {playerView.suspects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id} — {s.name}
                </option>
              ))}
            </select>
          </div>

          {journalLogs.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)' }}>
              Записи в журнале допросов пока отсутствуют.
            </p>
          ) : (
            <div className="stack" style={{ gap: '0.6rem' }}>
              {journalLogs.map((entry) => (
                <div
                  key={entry.id}
                  className="card"
                  style={{ background: 'var(--bg-elevated)' }}
                >
                  <div className="row-between" style={{ marginBottom: '0.3rem' }}>
                    <div className="row">
                      <span className="badge badge-accent">
                        {suspectNameMap.get(entry.suspectId) ?? entry.suspectId}
                      </span>
                      <span className="badge">
                        {entry.type === 'basic_qa' ? 'Опрос' : 'Конфронтация'}
                      </span>
                      {entry.type === 'confrontation' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onOpenEvidence(entry.questionOrEvidenceId)}
                        >
                          {entry.questionOrEvidenceId}
                        </button>
                      )}
                      <strong>{entry.questionOrTitle}</strong>
                    </div>
                    {entry.unlockedEvidenceId && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => onOpenEvidence(entry.unlockedEvidenceId!)}
                      >
                        Открыть {entry.unlockedEvidenceId}
                      </button>
                    )}
                  </div>
                  <p>{entry.response}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {portraitModalSuspect && (
        <SuspectPortraitModal
          storageKey={playerView.storageKey}
          suspect={portraitModalSuspect}
          onSpotlight={
            onSpotlightSuspect
              ? () => onSpotlightSuspect(portraitModalSuspect.id)
              : undefined
          }
          onClose={() => setPortraitModalSuspectId(null)}
        />
      )}
    </div>
  );
};
