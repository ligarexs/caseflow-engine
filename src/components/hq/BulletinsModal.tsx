import React, { useEffect } from 'react';
import { Megaphone, X } from 'lucide-react';
import { useAssetUrl } from '../../hooks/useAssetUrl';
import type { PublishedBulletin } from '../../types/session';

export interface BulletinsModalProps {
  storageKey: string;
  bulletins: PublishedBulletin[];
  onClose: () => void;
}

const BulletinCard: React.FC<{ storageKey: string; item: PublishedBulletin }> = ({
  storageKey,
  item
}) => {
  const { url: avatarUrl } = useAssetUrl(storageKey, item.senderAvatarSrc);

  return (
    <div
      className="card stack"
      style={{
        background: 'var(--bg-elevated)',
        borderLeft: '4px solid var(--accent)',
        gap: '0.5rem'
      }}
    >
      <div className="row-between" style={{ gap: '0.5rem' }}>
        <div className="row" style={{ gap: '0.55rem' }}>
          {avatarUrl && (
            <img
              src={avatarUrl}
              alt={item.senderName}
              style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                objectFit: 'cover',
                border: '1px solid var(--border-strong)'
              }}
            />
          )}
          <div className="stack" style={{ gap: '0.1rem' }}>
            <strong style={{ fontSize: '0.94rem' }}>{item.senderName}</strong>
            {item.senderRole && (
              <span className="muted" style={{ fontSize: '0.78rem' }}>
                {item.senderRole}
              </span>
            )}
          </div>
        </div>
        <span className="badge badge-accent">Акт {item.actOrder}</span>
      </div>
      <strong style={{ fontSize: '0.96rem' }}>{item.title}</strong>
      <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{item.message}</p>
    </div>
  );
};

export const BulletinsModal: React.FC<BulletinsModalProps> = ({
  storageKey,
  bulletins,
  onClose
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const ordered = [...bulletins].reverse();

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Официальные сводки"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel" style={{ maxWidth: 720 }}>
        <div className="modal-header">
          <div className="row" style={{ gap: '0.5rem' }}>
            <Megaphone size={18} />
            <h3 style={{ margin: 0 }}>Официальные сводки и ориентировки ({ordered.length})</h3>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Закрыть сводки">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body stack" style={{ gap: '0.75rem' }}>
          {ordered.length === 0 ? (
            <p className="muted">Официальные сводки по этапам ещё не поступали.</p>
          ) : (
            ordered.map((item) => (
              <BulletinCard key={`${item.actId}-${item.publishedAt}`} storageKey={storageKey} item={item} />
            ))
          )}
        </div>
      </div>
    </div>
  );
};
