import React from 'react';
import type { MediaType } from '../../types/case';

export interface MediaPlaceholderProps {
  kind: MediaType | 'portrait';
  label?: string;
  compact?: boolean;
}

const LABELS: Record<MediaType | 'portrait', string> = {
  document: 'Текстовый документ',
  photo: 'Фотофиксация (описание)',
  schema: 'Схема / чертёж',
  audio: 'Аудиозапись (стенограмма)',
  portrait: 'Досье фигуранта'
};

export const MediaPlaceholder: React.FC<MediaPlaceholderProps> = ({
  kind,
  label,
  compact = false
}) => {
  const displayLabel = label ?? LABELS[kind];
  const height = compact ? 120 : 220;

  return (
    <div
      style={{
        width: '100%',
        height: compact ? '100%' : `${height}px`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.5rem',
        padding: '0.75rem',
        background: 'var(--bg-muted)',
        color: 'var(--text-secondary)',
        borderRadius: 'var(--radius-sm)',
        textAlign: 'center'
      }}
    >
      {kind === 'document' && (
        <svg width={compact ? 42 : 64} height={compact ? 42 : 64} viewBox="0 0 64 64" fill="none">
          <rect x="12" y="8" width="40" height="48" rx="3" fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth="2.5" />
          <line x1="20" y1="20" x2="44" y2="20" stroke="var(--accent)" strokeWidth="2.5" />
          <line x1="20" y1="29" x2="44" y2="29" stroke="var(--border-strong)" strokeWidth="2" />
          <line x1="20" y1="37" x2="40" y2="37" stroke="var(--border-strong)" strokeWidth="2" />
          <line x1="20" y1="45" x2="34" y2="45" stroke="var(--border-strong)" strokeWidth="2" />
        </svg>
      )}
      {kind === 'photo' && (
        <svg width={compact ? 42 : 64} height={compact ? 42 : 64} viewBox="0 0 64 64" fill="none">
          <rect x="8" y="14" width="48" height="36" rx="4" fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth="2.5" />
          <circle cx="23" cy="27" r="4.5" fill="var(--accent)" />
          <path d="M12 44 L26 32 L36 41 L43 35 L52 44 Z" fill="var(--border-strong)" opacity="0.55" />
        </svg>
      )}
      {kind === 'schema' && (
        <svg width={compact ? 42 : 64} height={compact ? 42 : 64} viewBox="0 0 64 64" fill="none">
          <rect x="8" y="10" width="48" height="44" rx="3" fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth="2.5" />
          <path d="M16 18 H48 V46 H16 Z" stroke="var(--accent-secondary)" strokeWidth="1.8" strokeDasharray="3 2" />
          <line x1="32" y1="18" x2="32" y2="46" stroke="var(--border-strong)" strokeWidth="1.6" />
          <line x1="16" y1="32" x2="48" y2="32" stroke="var(--border-strong)" strokeWidth="1.6" />
          <circle cx="24" cy="25" r="3" fill="var(--accent)" />
          <circle cx="40" cy="39" r="3" fill="var(--accent)" />
        </svg>
      )}
      {kind === 'audio' && (
        <svg width={compact ? 42 : 64} height={compact ? 42 : 64} viewBox="0 0 64 64" fill="none">
          <rect x="8" y="14" width="48" height="36" rx="6" fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth="2.5" />
          <line x1="18" y1="32" x2="18" y2="32" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
          <path d="M18 26 V38 M24 22 V42 M30 19 V45 M36 24 V40 M42 20 V44 M48 27 V37" stroke="var(--accent)" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      )}
      {kind === 'portrait' && (
        <svg width={compact ? 42 : 64} height={compact ? 42 : 64} viewBox="0 0 64 64" fill="none">
          <rect x="10" y="8" width="44" height="48" rx="4" fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth="2" />
          <circle cx="32" cy="25" r="8" fill="var(--border-strong)" opacity="0.7" />
          <path d="M18 48 C18 38 46 38 46 48" fill="var(--border-strong)" opacity="0.6" />
        </svg>
      )}
      {!compact && (
        <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{displayLabel}</span>
      )}
    </div>
  );
};
