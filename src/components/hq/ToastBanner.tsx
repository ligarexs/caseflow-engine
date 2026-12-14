import React from 'react';
import { AlertTriangle, Bell, CheckCircle2, Info, Lightbulb, Megaphone, X } from 'lucide-react';
import type { SessionNotification } from '../../types/session';

export interface ToastBannerProps {
  notifications: SessionNotification[];
  onDismiss: (id: string) => void;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({ notifications, onDismiss }) => {
  if (notifications.length === 0) return null;
  const visible = notifications.slice(0, 3);

  return (
    <div className="stack" style={{ gap: '0.45rem', marginBottom: '0.9rem' }}>
      {visible.map((item) => {
        const icon =
          item.kind === 'unlock' ? (
            <CheckCircle2 size={17} />
          ) : item.kind === 'bulletin' ? (
            <Megaphone size={17} />
          ) : item.kind === 'hint' ? (
            <Lightbulb size={17} />
          ) : item.kind === 'warning' ? (
            <AlertTriangle size={17} />
          ) : item.kind === 'act' ? (
            <Bell size={17} />
          ) : (
            <Info size={17} />
          );

        const bg =
          item.kind === 'unlock'
            ? 'var(--success-soft)'
            : item.kind === 'bulletin'
              ? 'var(--bg-elevated)'
              : item.kind === 'hint' || item.kind === 'warning'
                ? 'var(--warning-soft)'
                : 'var(--accent-soft)';

        const border =
          item.kind === 'unlock'
            ? 'var(--success)'
            : item.kind === 'bulletin'
              ? 'var(--accent)'
              : item.kind === 'hint' || item.kind === 'warning'
                ? 'var(--warning)'
                : 'var(--accent)';

        return (
          <div
            key={item.id}
            className="row-between"
            style={{
              padding: '0.65rem 0.9rem',
              borderRadius: 'var(--radius-sm)',
              background: bg,
              border: `1px solid ${border}`
            }}
          >
            <div className="row" style={{ gap: '0.55rem' }}>
              {icon}
              <div>
                <strong>{item.title}:</strong> {item.message}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onDismiss(item.id)}
              aria-label="Скрыть уведомление"
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
};
