import React from 'react';
import { StickyNote, X } from 'lucide-react';

export interface NotesDrawerProps {
  open: boolean;
  notes: string;
  onChange: (notes: string) => void;
  onClose: () => void;
}

export const NotesDrawer: React.FC<NotesDrawerProps> = ({
  open,
  notes,
  onChange,
  onClose
}) => {
  if (!open) return null;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Блокнот команды"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <div className="row-between">
          <div className="row">
            <StickyNote size={18} />
            <h3>Блокнот команды</h3>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Закрыть блокнот">
            <X size={16} />
          </button>
        </div>

        <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          Записывайте гипотезы, хронологию и цитаты из документов. Заметки сохраняются автоматически.
        </p>

        <textarea
          className="textarea"
          value={notes}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Рабочие заметки команды..."
          style={{ flex: 1, minHeight: '260px' }}
        />

        <div className="row-between">
          <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Символов: {notes.length}
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};
