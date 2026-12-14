import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  ExternalLink,
  GraduationCap,
  Home,
  Lock,
  Megaphone,
  Save,
  StickyNote,
  Wifi
} from 'lucide-react';
import type { PlayerViewState } from '../../types/session';

export const TEXT_SCALE_STEPS = [90, 100, 115, 130, 145] as const;

export interface TopStatusBarProps {
  playerView: PlayerViewState;
  textScale: number;
  onChangeTextScale: (scale: number) => void;
  onAdvanceAct: () => void;
  onOpenBriefing: () => void;
  onOpenBulletins?: () => void;
  onOpenTutorial: () => void;
  onToggleNotes: () => void;
  onExportSave: () => void;
  onOpenGmTab: () => void;
  onOpenGmOverlay: () => void;
  onBackHome: () => void;
  readOnly?: boolean;
  lanLabel?: string | null;
  lanOnline?: boolean;
  onOpenLanModal?: () => void;
}

export function formatTimerMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const TopStatusBar: React.FC<TopStatusBarProps> = ({
  playerView,
  textScale,
  onChangeTextScale,
  onAdvanceAct,
  onOpenBriefing,
  onOpenBulletins,
  onOpenTutorial,
  onToggleNotes,
  onExportSave,
  onOpenGmTab,
  onOpenGmOverlay,
  onBackHome,
  readOnly = false,
  lanLabel = null,
  lanOnline = true,
  onOpenLanModal
}) => {
  const [liveRemainingMs, setLiveRemainingMs] = useState(playerView.timerRemainingMs);
  const scaleIdx = Math.max(0, TEXT_SCALE_STEPS.indexOf(textScale as (typeof TEXT_SCALE_STEPS)[number]));
  const canDecreaseScale = scaleIdx > 0;
  const canIncreaseScale = scaleIdx < TEXT_SCALE_STEPS.length - 1;

  useEffect(() => {
    const compute = () => {
      if (playerView.timerDurationMs <= 0) return 0;
      if (!playerView.timerRunning || playerView.timerAnchorAt === null) {
        return Math.max(0, playerView.timerRemainingMs);
      }
      const elapsed = Math.max(0, Date.now() - playerView.timerAnchorAt);
      return Math.max(0, playerView.timerRemainingMs - elapsed);
    };

    setLiveRemainingMs(compute());
    if (!playerView.timerRunning) return;

    const timer = window.setInterval(() => {
      setLiveRemainingMs(compute());
    }, 250);
    return () => window.clearInterval(timer);
  }, [
    playerView.timerDurationMs,
    playerView.timerRemainingMs,
    playerView.timerRunning,
    playerView.timerAnchorAt
  ]);

  const isExpired = playerView.timerDurationMs > 0 && liveRemainingMs === 0;

  return (
    <header className="hq-topbar">
      <div className="hq-topbar-inner">
        <div className="stack" style={{ gap: '0.22rem', minWidth: 0 }}>
          <div className="row" style={{ gap: '0.45rem' }}>
            {playerView.archiveNumber && (
              <span className="badge">{playerView.archiveNumber}</span>
            )}
            <span className="badge badge-accent">
              Акт {playerView.currentAct.order} / {playerView.totalActs}:{' '}
              {playerView.currentAct.title}
            </span>
          </div>
          <h2 style={{ fontSize: '1.15rem' }}>{playerView.title}</h2>
          {playerView.currentAct.goal && (
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Цель этапа: {playerView.currentAct.goal}
            </p>
          )}
        </div>

        <div className="row" style={{ gap: '0.5rem' }}>
          <div
            className={`timer-pill ${isExpired ? 'expired' : ''}`}
            title={playerView.timerRunning ? 'Таймер активен' : 'Таймер на паузе'}
          >
            <Clock size={16} />
            <span>
              {playerView.timerDurationMs <= 0
                ? 'Без лимита'
                : formatTimerMs(liveRemainingMs)}
            </span>
            {!playerView.timerRunning && playerView.timerDurationMs > 0 && playerView.status === 'active' && (
              <span style={{ fontSize: '0.72rem', opacity: 0.8 }}>(пауза)</span>
            )}
          </div>

          {!readOnly && playerView.canPlayerAdvanceAct && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onAdvanceAct}>
              Следующий акт
              <ArrowRight size={15} />
            </button>
          )}

          <button type="button" className="btn btn-sm" onClick={onOpenBriefing}>
            <BookOpen size={15} />
            Брифинг
          </button>

          {playerView.publishedBulletins.length > 0 && onOpenBulletins && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={onOpenBulletins}
              title="Официальные сводки по этапам дела"
            >
              <Megaphone size={15} />
              Сводки ({playerView.publishedBulletins.length})
            </button>
          )}

          {!readOnly && (
            <button type="button" className="btn btn-sm" onClick={onOpenTutorial}>
              <GraduationCap size={15} />
              Обучение
            </button>
          )}

          {!readOnly && (
            <button type="button" className="btn btn-sm" onClick={onToggleNotes}>
              <StickyNote size={15} />
              Блокнот
            </button>
          )}

          {onOpenLanModal && (
            <button
              type="button"
              className={`btn btn-sm ${lanLabel ? 'btn-primary' : ''}`}
              onClick={onOpenLanModal}
              title="Доступ по локальному Wi-Fi и QR-коды"
            >
              <Wifi size={15} />
              {lanLabel ?? 'Wi-Fi'}
              {lanLabel && (
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: lanOnline ? '#4ade80' : '#facc15',
                    display: 'inline-block'
                  }}
                />
              )}
            </button>
          )}

          <div
            className="text-scale-group"
            role="group"
            aria-label="Масштаб шрифта интерфейса"
            title="Быстрое изменение размера текста для экрана или ТВ"
          >
            <button
              type="button"
              className="btn btn-sm"
              disabled={!canDecreaseScale}
              onClick={() => canDecreaseScale && onChangeTextScale(TEXT_SCALE_STEPS[scaleIdx - 1])}
              aria-label="Уменьшить шрифт"
            >
              A-
            </button>
            <button
              type="button"
              className={`btn btn-sm ${textScale !== 100 ? 'btn-primary' : ''}`}
              onClick={() => onChangeTextScale(100)}
              title="Сбросить масштаб текста к 100%"
              aria-label={`Масштаб текста ${textScale}%`}
            >
              {textScale}%
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!canIncreaseScale}
              onClick={() => canIncreaseScale && onChangeTextScale(TEXT_SCALE_STEPS[scaleIdx + 1])}
              aria-label="Увеличить шрифт"
            >
              A+
            </button>
          </div>

          {!readOnly && (
            <button type="button" className="btn btn-sm" onClick={onExportSave} title="Скачать savegame.json">
              <Save size={15} />
              Сохранить
            </button>
          )}

          {!readOnly && !playerView.soloMode && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onOpenGmTab}
                title="Открыть пульт ведущего в отдельной вкладке"
              >
                <ExternalLink size={15} />
                Пульт GM (окно)
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onOpenGmOverlay}
                title="Переключиться на пульт ведущего на этом экране (по PIN)"
              >
                <Lock size={15} />
                Пульт GM
              </button>
            </>
          )}

          {!readOnly && (
            <button type="button" className="btn btn-sm" onClick={onBackHome}>
              <Home size={15} />
              Меню
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
