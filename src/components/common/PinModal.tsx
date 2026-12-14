import React, { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { hashPin } from '../../engine/crypto';

export interface PinModalProps {
  sessionId: string;
  expectedPinHash: string | null;
  title?: string;
  subtitle?: string;
  onSuccess: (pin?: string) => void;
  onCancel?: () => void;
}

export const PinModal: React.FC<PinModalProps> = ({
  sessionId,
  expectedPinHash,
  title = 'Доступ к пульту ведущего',
  subtitle = 'Введите PIN-код сессии для открытия закрытых материалов и управления партией.',
  onSuccess,
  onCancel
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expectedPinHash) {
      onSuccess();
      return;
    }
    if (!pin.trim()) {
      setError('Введите PIN-код.');
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const actualHash = await hashPin(pin, sessionId);
      if (actualHash === expectedPinHash) {
        onSuccess(pin);
      } else {
        setError('Неверный PIN-код сессии.');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-panel modal-panel-sm">
        <div className="modal-header">
          <div className="row">
            <Lock size={20} />
            <div>
              <h3>{title}</h3>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                {subtitle}
              </p>
            </div>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="modal-body stack">
          <label className="field">
            <span className="field-label">PIN-код ведущего</span>
            <input
              type="password"
              className="input mono"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
            />
          </label>
          {error && (
            <div className="badge badge-danger" style={{ padding: '0.45rem 0.7rem' }}>
              {error}
            </div>
          )}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            {onCancel && (
              <button type="button" className="btn" onClick={onCancel}>
                Отмена
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={checking}>
              <ShieldCheck size={16} />
              {checking ? 'Проверка...' : 'Открыть пульт'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
