import React from 'react';
import { Play, ShieldAlert, Timer, X } from 'lucide-react';
import { useAssetUrl } from '../../hooks/useAssetUrl';
import type { PlayerViewState } from '../../types/session';

export interface BriefingScreenProps {
  playerView: PlayerViewState;
  isModal?: boolean;
  readOnly?: boolean;
  compact?: boolean;
  onStartGame?: () => void;
  onClose?: () => void;
}

const DIFFICULTY_LABELS: Record<PlayerViewState['difficulty'], string> = {
  low: 'Начальная',
  medium: 'Средняя',
  high: 'Высокая'
};

export const BriefingScreen: React.FC<BriefingScreenProps> = ({
  playerView,
  isModal = false,
  readOnly = false,
  compact = false,
  onStartGame,
  onClose
}) => {
  const { url: briefingImageUrl } = useAssetUrl(
    playerView.storageKey,
    playerView.briefingImageSrc
  );

  const card = (
    <div className="card stack" style={{ maxWidth: '880px', width: '100%', padding: '1.6rem' }}>
      <div className="row-between">
        <div className="row" style={{ gap: '0.5rem' }}>
          {playerView.archiveNumber && (
            <span className="badge">{playerView.archiveNumber}</span>
          )}
          <span className="badge badge-accent">Дело {playerView.caseId}</span>
          <span className="badge">Сложность: {DIFFICULTY_LABELS[playerView.difficulty]}</span>
          <span className="badge">
            <Timer size={13} />
            {playerView.timerDurationMs > 0
              ? `${Math.round(playerView.timerDurationMs / 60_000)} мин`
              : 'Без ограничения'}
          </span>
        </div>

        {isModal && onClose && (
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Закрыть брифинг">
            <X size={16} />
          </button>
        )}
      </div>

      <div className="stack" style={{ gap: '0.4rem' }}>
        <h1 style={{ fontSize: '1.75rem' }}>{playerView.title}</h1>
        <p style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{playerView.setting}</p>
      </div>

      {briefingImageUrl && (
        <div className="briefing-image-frame">
          <img src={briefingImageUrl} alt={playerView.title} />
        </div>
      )}

      <div
        className="card"
        style={{
          background: 'var(--bg-elevated)',
          whiteSpace: 'pre-wrap',
          lineHeight: 1.7,
          fontSize: '1rem'
        }}
      >
        {playerView.briefing}
      </div>

      <div className="row-between">
        <div className="row" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          <ShieldAlert size={16} />
          <span>
            Актов: {playerView.totalActs} · Режим:{' '}
            {playerView.soloMode ? 'Автономная игра' : 'Партия с ведущим'}
          </span>
        </div>

        {!isModal && !readOnly && onStartGame && (
          <button type="button" className="btn btn-primary" onClick={onStartGame}>
            <Play size={16} />
            Начать расследование
          </button>
        )}

        {!isModal && readOnly && (
          <span className="badge">
            {playerView.soloMode
              ? 'Ожидание запуска расследования на основном экране…'
              : 'Ожидание старта партии ведущим…'}
          </span>
        )}

        {isModal && onClose && (
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Вернуться к материалам
          </button>
        )}
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div
        className="modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Вводный брифинг дела"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        {card}
      </div>
    );
  }

  if (compact) {
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
          padding: 0
        }}
      >
        {card}
      </div>
    );
  }

  return (
    <div
      className="container"
      style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        paddingTop: '2.5rem',
        paddingBottom: '2.5rem'
      }}
    >
      {card}
    </div>
  );
};
