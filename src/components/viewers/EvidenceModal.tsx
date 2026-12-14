import React, { useEffect, useRef } from 'react';
import { ExternalLink, Lightbulb, StickyNote, X } from 'lucide-react';
import type {
  PlayerEvidence,
  PlayerTag,
  SchemaAnnotation,
  TextHighlight
} from '../../types/session';
import { AudioViewer } from './AudioViewer';
import { DocumentViewer } from './DocumentViewer';
import { PhotoViewer } from './PhotoViewer';
import { SchemaViewer } from './SchemaViewer';

export interface EvidenceModalProps {
  storageKey: string;
  evidence: PlayerEvidence;
  highlights: TextHighlight[];
  schemaAnnotation: SchemaAnnotation;
  readOnly?: boolean;
  canToggleTags?: boolean;
  audioMobileHint?: boolean;
  onSpotlight?: () => void;
  onClose: () => void;
  onToggleTag: (tag: PlayerTag) => void;
  onRevealHint: () => void;
  onAddHighlight: (highlight: TextHighlight) => void;
  onRemoveHighlight: (highlightId: string) => void;
  onUpdateSchema: (annotation: SchemaAnnotation) => void;
  onClearSchema: () => void;
  onAppendNote: (text: string) => void;
}

const MEDIA_LABELS: Record<PlayerEvidence['media_type'], string> = {
  document: 'Документ',
  photo: 'Фотоматериал',
  schema: 'Схема / карта',
  audio: 'Аудиозапись'
};

const TAG_DEFS: Array<{ tag: PlayerTag; label: string }> = [
  { tag: 'important', label: 'Важно' },
  { tag: 'checked', label: 'Проверено' },
  { tag: 'red_herring', label: 'Ложный след' }
];

export const EvidenceModal: React.FC<EvidenceModalProps> = ({
  storageKey,
  evidence,
  highlights,
  schemaAnnotation,
  readOnly = false,
  canToggleTags,
  audioMobileHint = false,
  onSpotlight,
  onClose,
  onToggleTag,
  onRevealHint,
  onAddHighlight,
  onRemoveHighlight,
  onUpdateSchema,
  onClearSchema,
  onAppendNote
}) => {
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const allowTagToggle = canToggleTags ?? !readOnly;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const fsEl = document.fullscreenElement;
      const innerFsActive = Boolean(
        fsEl && backdropRef.current?.contains(fsEl) && fsEl !== backdropRef.current
      );
      if (e.key === 'Escape' && !innerFsActive) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      ref={backdropRef}
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={evidence.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div className="stack" style={{ gap: '0.45rem' }}>
            <div className="row" style={{ gap: '0.45rem' }}>
              <span className="badge badge-accent">{evidence.id}</span>
              <span className="badge">{evidence.act_id}</span>
              <span className="badge">{MEDIA_LABELS[evidence.media_type]}</span>
            </div>
            <h3>{evidence.title}</h3>
            {allowTagToggle || !readOnly ? (
              <div className="row" style={{ gap: '0.35rem' }}>
                {allowTagToggle &&
                  TAG_DEFS.map((item) => {
                    const active = evidence.tags.includes(item.tag);
                    return (
                      <button
                        key={item.tag}
                        type="button"
                        aria-pressed={active}
                        className={`btn btn-sm tag-toggle-btn ${active ? `active-${item.tag}` : ''}`}
                        onClick={() => onToggleTag(item.tag)}
                      >
                        {item.label}
                      </button>
                    );
                  })}

                {!readOnly && evidence.hasHint && !evidence.hint && (
                  <button type="button" className="btn btn-sm" onClick={onRevealHint}>
                    <Lightbulb size={14} />
                    Показать подсказку
                  </button>
                )}

                {!readOnly && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onAppendNote(`[${evidence.id} — ${evidence.title}]`)}
                  >
                    <StickyNote size={14} />
                    Ссылку в блокнот
                  </button>
                )}
              </div>
            ) : (
              evidence.tags.length > 0 && (
                <div className="row" style={{ gap: '0.35rem' }}>
                  {TAG_DEFS.filter((item) => evidence.tags.includes(item.tag)).map((item) => (
                    <span key={item.tag} className="badge">
                      {item.label}
                    </span>
                  ))}
                </div>
              )
            )}
          </div>

          <div className="row" style={{ gap: '0.4rem' }}>
            {onSpotlight && (
              <button type="button" className="btn btn-sm" onClick={onSpotlight}>
                <ExternalLink size={15} />
                На ТВ
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Закрыть карточку">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body stack">
          {evidence.hint && (
            <div
              className="card"
              style={{
                background: 'var(--warning-soft)',
                borderColor: 'var(--warning)',
                padding: '0.7rem 0.9rem'
              }}
            >
              <strong>Подсказка:</strong> {evidence.hint}
            </div>
          )}

          {evidence.media_type === 'document' && (
            <DocumentViewer
              storageKey={storageKey}
              evidence={evidence}
              highlights={highlights}
              readOnly={readOnly}
              onAddHighlight={onAddHighlight}
              onRemoveHighlight={onRemoveHighlight}
              onCopyQuoteToNotes={onAppendNote}
            />
          )}

          {evidence.media_type === 'photo' && (
            <PhotoViewer storageKey={storageKey} evidence={evidence} />
          )}

          {evidence.media_type === 'schema' && (
            <SchemaViewer
              storageKey={storageKey}
              evidence={evidence}
              annotation={schemaAnnotation}
              readOnly={readOnly}
              onUpdateAnnotation={onUpdateSchema}
              onClearAnnotation={onClearSchema}
            />
          )}

          {evidence.media_type === 'audio' && (
            <AudioViewer
              storageKey={storageKey}
              evidence={evidence}
              mobileHint={audioMobileHint}
            />
          )}
        </div>
      </div>
    </div>
  );
};
