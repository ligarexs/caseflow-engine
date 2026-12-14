import React, { useMemo, useState } from 'react';
import {
  Camera,
  ExternalLink,
  FileText,
  KeyRound,
  LayoutGrid,
  Lock,
  Map as MapIcon,
  Pin,
  Search,
  Volume2
} from 'lucide-react';
import { useAssetUrl } from '../../hooks/useAssetUrl';
import type { MediaType } from '../../types/case';
import type {
  BoardNoteColor,
  InvestigationBoardState,
  PlayerCodeLockedSlot,
  PlayerEvidence,
  PlayerTag,
  PlayerViewState
} from '../../types/session';
import { MediaPlaceholder } from '../common/MediaPlaceholder';
import { InvestigationBoard } from './InvestigationBoard';

export interface EvidenceBoardProps {
  playerView: PlayerViewState;
  readOnly?: boolean;
  canToggleTags?: boolean;
  canEditBoard?: boolean;
  hideBoardMode?: boolean;
  viewMode?: 'archive' | 'board';
  onViewModeChange?: (mode: 'archive' | 'board') => void;
  onOpenEvidence: (evidenceId: string) => void;
  onSubmitCode: (evidenceId: string, code: string) => boolean;
  onUpdateBoard?: (board: InvestigationBoardState) => void;
  onAddStickyNote?: (payload: {
    text: string;
    color: BoardNoteColor;
    x: number;
    y: number;
  }) => void;
  onClearBoard?: () => void;
  onToggleTag?: (evidenceId: string, tag: PlayerTag) => void;
  onOpenSuspectPortrait?: (suspectId: string) => void;
  onSpotlightBoard?: () => void;
  onSpotlightEvidence?: (evidenceId: string) => void;
  onFullscreenHostChange?: (el: HTMLElement | null) => void;
}

const MEDIA_LABELS: Record<MediaType, string> = {
  document: 'Документ',
  photo: 'Фото',
  schema: 'Схема',
  audio: 'Аудио'
};

const TAG_LABELS: Record<PlayerTag, string> = {
  important: 'Важно',
  checked: 'Проверено',
  red_herring: 'Ложный след'
};

const MediaIcon: React.FC<{ type: MediaType }> = ({ type }) => {
  switch (type) {
    case 'document':
      return <FileText size={14} />;
    case 'photo':
      return <Camera size={14} />;
    case 'schema':
      return <MapIcon size={14} />;
    case 'audio':
      return <Volume2 size={14} />;
  }
};

const EvidenceCardThumb: React.FC<{
  storageKey: string;
  evidence: PlayerEvidence;
}> = ({ storageKey, evidence }) => {
  const showImagePreview =
    Boolean(evidence.media_src) &&
    (evidence.media_type === 'photo' ||
      evidence.media_type === 'schema' ||
      (evidence.media_type === 'document' && !/\.pdf$/i.test(evidence.media_src ?? '')));
  const { url } = useAssetUrl(
    showImagePreview ? storageKey : null,
    showImagePreview ? evidence.media_src : null
  );

  return (
    <div className="evidence-thumb">
      {url ? (
        <img src={url} alt={evidence.title} />
      ) : (
        <MediaPlaceholder kind={evidence.media_type} compact />
      )}
    </div>
  );
};

const CodeSlotCard: React.FC<{
  slot: PlayerCodeLockedSlot;
  disabled: boolean;
  onSubmitCode: (evidenceId: string, code: string) => boolean;
}> = ({ slot, disabled, onSubmitCode }) => {
  const [code, setCode] = useState('');
  const [rejected, setRejected] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || disabled) return;
    const ok = onSubmitCode(slot.id, code);
    if (!ok) {
      setRejected(true);
    } else {
      setRejected(false);
      setCode('');
    }
  };

  return (
    <div
      className="card stack"
      style={{
        background: 'var(--bg-elevated)',
        borderStyle: 'dashed',
        gap: '0.6rem'
      }}
    >
      <div className="row-between">
        <div className="row" style={{ gap: '0.35rem' }}>
          <span className="badge">
            <Lock size={12} />
            {slot.id}
          </span>
          <span className="badge">{slot.act_id}</span>
          <span className="badge">
            <MediaIcon type={slot.media_type} />
            {MEDIA_LABELS[slot.media_type]}
          </span>
        </div>
      </div>

      <p style={{ fontWeight: 600 }}>{slot.code_prompt}</p>

      <form onSubmit={handleSubmit} className="row" style={{ flexWrap: 'nowrap' }}>
        <input
          type="text"
          className="input mono"
          value={code}
          disabled={disabled}
          onChange={(e) => {
            setCode(e.target.value);
            if (rejected) setRejected(false);
          }}
          placeholder="Введите код доступа..."
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={disabled || !code.trim()}>
          <KeyRound size={14} />
          Открыть
        </button>
      </form>

      {rejected && (
        <span style={{ fontSize: '0.8rem', color: 'var(--danger)', fontWeight: 600 }}>
          Код не подошёл — проверьте материалы дела.
        </span>
      )}
    </div>
  );
};

export const EvidenceBoard: React.FC<EvidenceBoardProps> = ({
  playerView,
  readOnly = false,
  canToggleTags,
  canEditBoard,
  hideBoardMode = false,
  viewMode,
  onViewModeChange,
  onOpenEvidence,
  onSubmitCode,
  onUpdateBoard,
  onAddStickyNote,
  onClearBoard,
  onToggleTag,
  onOpenSuspectPortrait,
  onSpotlightBoard,
  onSpotlightEvidence,
  onFullscreenHostChange
}) => {
  const [search, setSearch] = useState('');
  const [actFilter, setActFilter] = useState<string>('all');
  const [mediaFilter, setMediaFilter] = useState<'all' | MediaType>('all');
  const [tagFilter, setTagFilter] = useState<'all' | PlayerTag>('all');
  const [internalMode, setInternalMode] = useState<'archive' | 'board'>('archive');

  const allowTagToggle =
    (canToggleTags ?? !readOnly) && Boolean(onToggleTag) && playerView.status !== 'briefing';
  const activeMode = hideBoardMode ? 'archive' : (viewMode ?? internalMode);
  const handleSelectMode = (next: 'archive' | 'board') => {
    setInternalMode(next);
    onViewModeChange?.(next);
  };

  const boardItemsCount =
    playerView.investigationBoard.nodes.length + playerView.investigationBoard.notes.length;

  const filteredEvidence = useMemo(() => {
    const q = search.trim().toLowerCase();
    return playerView.openEvidence.filter((ev) => {
      if (actFilter !== 'all' && ev.act_id !== actFilter) return false;
      if (mediaFilter !== 'all' && ev.media_type !== mediaFilter) return false;
      if (tagFilter !== 'all' && !ev.tags.includes(tagFilter)) return false;
      if (q) {
        const hay = `${ev.id} ${ev.title} ${ev.content}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [playerView.openEvidence, search, actFilter, mediaFilter, tagFilter]);

  const actionsDisabled = playerView.status !== 'active';

  return (
    <div className="stack" style={{ gap: '1.15rem' }}>
      <div className="card row-between" style={{ padding: '0.75rem 0.95rem', gap: '0.65rem' }}>
        {!hideBoardMode ? (
          <div className="view-switch" role="tablist" aria-label="Режим просмотра улик">
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'archive'}
              className={`view-switch-btn ${activeMode === 'archive' ? 'active' : ''}`}
              onClick={() => handleSelectMode('archive')}
            >
              <LayoutGrid size={15} />
              Архив ({playerView.openEvidence.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'board'}
              className={`view-switch-btn ${activeMode === 'board' ? 'active' : ''}`}
              onClick={() => handleSelectMode('board')}
            >
              <Pin size={15} />
              Доска связей{boardItemsCount > 0 ? ` (${boardItemsCount})` : ''}
            </button>
          </div>
        ) : (
          <span className="badge">Архив улик</span>
        )}

        <div className="row" style={{ gap: '0.4rem' }}>
          <span className="badge">
            Открыто материалов: {playerView.openEvidence.length}
          </span>
          {playerView.lockedConfrontationCount > 0 && (
            <span className="badge">
              Скрытых зацепок в ходе допросов: {playerView.lockedConfrontationCount}
            </span>
          )}
        </div>
      </div>

      {activeMode === 'board' ? (
        <InvestigationBoard
          playerView={playerView}
          readOnly={readOnly}
          canToggleTags={allowTagToggle}
          canEditBoard={canEditBoard}
          defaultTrayOpen={!readOnly}
          onUpdateBoard={onUpdateBoard ?? (() => {})}
          onAddStickyNote={onAddStickyNote ?? (() => {})}
          onClearBoard={onClearBoard ?? (() => {})}
          onToggleTag={onToggleTag ?? (() => {})}
          onOpenEvidence={onOpenEvidence}
          onOpenSuspectPortrait={onOpenSuspectPortrait ?? (() => {})}
          onSpotlightBoard={onSpotlightBoard}
          onFullscreenHostChange={onFullscreenHostChange}
        />
      ) : (
        <>
          <div className="card stack" style={{ gap: '0.75rem' }}>
            <div className="row-between">
              <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: '460px' }}>
                <Search
                  size={16}
                  style={{
                    position: 'absolute',
                    left: '0.68rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-secondary)'
                  }}
                />
                <input
                  type="search"
                  className="input"
                  style={{ paddingLeft: '2.1rem' }}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Поиск по открытым материалам..."
                />
              </div>
            </div>

            <div className="row" style={{ gap: '0.5rem' }}>
              <select
                aria-label="Фильтр по акту"
                className="select"
                style={{ width: 'auto', minWidth: '150px' }}
                value={actFilter}
                onChange={(e) => setActFilter(e.target.value)}
              >
                <option value="all">Все акты ({playerView.unlockedActs.length})</option>
                {playerView.unlockedActs.map((act) => (
                  <option key={act.id} value={act.id}>
                    Акт {act.order}: {act.title}
                  </option>
                ))}
              </select>

              <select
                aria-label="Фильтр по типу носителя"
                className="select"
                style={{ width: 'auto', minWidth: '150px' }}
                value={mediaFilter}
                onChange={(e) => setMediaFilter(e.target.value as 'all' | MediaType)}
              >
                <option value="all">Все типы медиа</option>
                <option value="document">Документы</option>
                <option value="photo">Фотографии</option>
                <option value="schema">Схемы и карты</option>
                <option value="audio">Аудиозаписи</option>
              </select>

              <select
                aria-label="Фильтр по меткам команды"
                className="select"
                style={{ width: 'auto', minWidth: '160px' }}
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value as 'all' | PlayerTag)}
              >
                <option value="all">Все теги команды</option>
                <option value="important">Важно</option>
                <option value="checked">Проверено</option>
                <option value="red_herring">Ложный след</option>
              </select>
            </div>
          </div>

          {filteredEvidence.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
              <p style={{ color: 'var(--text-secondary)' }}>
                По выбранным фильтрам открытых улик не найдено.
              </p>
            </div>
          ) : (
            <div className="cards-grid">
              {filteredEvidence.map((ev) => (
                <article
                  key={ev.id}
                  className="card stack"
                  style={{
                    gap: '0.65rem',
                    justifyContent: 'space-between',
                    cursor: 'pointer'
                  }}
                  onClick={() => onOpenEvidence(ev.id)}
                >
                  <div className="stack" style={{ gap: '0.55rem' }}>
                    <EvidenceCardThumb storageKey={playerView.storageKey} evidence={ev} />

                    <div className="row-between" style={{ gap: '0.4rem' }}>
                      <div className="row" style={{ gap: '0.35rem' }}>
                        <span className="badge badge-accent">{ev.id}</span>
                        <span className="badge">{ev.act_id}</span>
                        <span className="badge">
                          <MediaIcon type={ev.media_type} />
                          {MEDIA_LABELS[ev.media_type]}
                        </span>
                      </div>
                      {ev.isNew && <span className="stamp" style={{ color: 'var(--accent)' }}>НОВОЕ</span>}
                    </div>

                    <h3 style={{ fontSize: '1.02rem' }}>{ev.title}</h3>

                    <p
                      style={{
                        fontSize: '0.86rem',
                        color: 'var(--text-secondary)',
                        display: '-webkit-box',
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden'
                      }}
                    >
                      {ev.content}
                    </p>
                  </div>

                  <div className="row-between" style={{ gap: '0.4rem', paddingTop: '0.25rem' }}>
                    {allowTagToggle ? (
                      <div
                        className="row"
                        style={{ gap: '0.28rem' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {(['important', 'checked', 'red_herring'] as PlayerTag[]).map((tag) => {
                          const active = ev.tags.includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              aria-pressed={active}
                              className={`tag-toggle-btn ${active ? `active-${tag}` : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleTag?.(ev.id, tag);
                              }}
                            >
                              {TAG_LABELS[tag]}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="row" style={{ gap: '0.3rem' }}>
                        {ev.tags.map((tag) => (
                          <span
                            key={tag}
                            className={`badge ${
                              tag === 'important'
                                ? 'badge-warning'
                                : tag === 'checked'
                                  ? 'badge-success'
                                  : 'badge-danger'
                            }`}
                          >
                            {TAG_LABELS[tag]}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="row" style={{ gap: '0.3rem', marginLeft: 'auto' }}>
                      {onSpotlightEvidence && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSpotlightEvidence(ev.id);
                          }}
                          title="Вывести эту улику на общий экран / ТВ"
                        >
                          <ExternalLink size={13} />
                          На ТВ
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenEvidence(ev.id);
                        }}
                      >
                        Изучить
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {playerView.codeLockedSlots.length > 0 && (
        <section className="stack" style={{ gap: '0.7rem' }}>
          <div className="row-between">
            <h3>Заблокированные материалы (требуется код)</h3>
            {readOnly && (
              <span className="muted" style={{ fontSize: '0.82rem' }}>
                Код вводится на основном экране штаба
              </span>
            )}
          </div>
          <div className="cards-grid">
            {playerView.codeLockedSlots.map((slot) => (
              <CodeSlotCard
                key={slot.id}
                slot={slot}
                disabled={actionsDisabled || readOnly}
                onSubmitCode={onSubmitCode}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
