import React, { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { useAssetUrl } from '../../hooks/useAssetUrl';
import type { PlayerSuspect } from '../../types/session';
import { MediaPlaceholder } from '../common/MediaPlaceholder';

export interface SuspectPortraitModalProps {
  storageKey: string;
  suspect: PlayerSuspect;
  onClose: () => void;
  onSpotlight?: () => void;
}

export const SuspectPortraitModal: React.FC<SuspectPortraitModalProps> = ({
  storageKey,
  suspect,
  onClose,
  onSpotlight
}) => {
  const { url } = useAssetUrl(storageKey, suspect.portrait_src);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showDrawer, setShowDrawer] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [suspect.id]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === dialogRef.current);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && document.fullscreenElement !== dialogRef.current) {
        onClose();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const clampZoom = (next: number) => Math.max(1, Math.min(4, Number(next.toFixed(2))));

  const handleWheel = (e: React.WheelEvent) => {
    if (!url) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoom((z) => clampZoom(z + delta));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!url) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY)
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleDoubleClick = () => {
    if (!url) return;
    if (zoom > 1) {
      handleReset();
    } else {
      setZoom(2);
    }
  };

  const handleFullscreen = () => {
    const el = dialogRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  return (
    <div
      className="portrait-modal-shell"
      role="dialog"
      aria-modal="true"
      aria-label={`Портрет и досье: ${suspect.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && document.fullscreenElement !== dialogRef.current) {
          onClose();
        }
      }}
    >
      <div ref={dialogRef} className="portrait-modal-dialog">
        <div className="modal-header" style={{ alignItems: 'center' }}>
          <div className="row" style={{ gap: '0.6rem', flexWrap: 'wrap' }}>
            <span className="badge badge-accent">{suspect.id}</span>
            <h3 style={{ margin: 0 }}>{suspect.name}</h3>
            <span className="muted" style={{ fontSize: '0.88rem' }}>
              {suspect.role}
              {suspect.age !== null ? ` • ${suspect.age} л.` : ''}
            </span>
          </div>

          <div className="row" style={{ gap: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setZoom((z) => clampZoom(z - 0.35))}
              disabled={!url || zoom <= 1}
              aria-label="Уменьшить"
            >
              <ZoomOut size={14} />
            </button>
            <span className="badge">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setZoom((z) => clampZoom(z + 0.35))}
              disabled={!url || zoom >= 4}
              aria-label="Увеличить"
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleReset}
              disabled={!url}
              title="Сбросить масштаб"
            >
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowDrawer((v) => !v)}
            >
              {showDrawer ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
              {showDrawer ? 'Скрыть досье' : 'Показать досье'}
            </button>
            <button type="button" className="btn btn-sm" onClick={handleFullscreen}>
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              {isFullscreen ? 'Свернуть' : 'Во весь экран'}
            </button>
            {onSpotlight && (
              <button type="button" className="btn btn-sm" onClick={onSpotlight}>
                <ExternalLink size={14} />
                На ТВ
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                if (document.fullscreenElement === dialogRef.current) {
                  document.exitFullscreen?.().catch(() => {});
                }
                onClose();
              }}
              aria-label="Закрыть портрет"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="portrait-modal-body">
          <div
            className="portrait-modal-stage"
            onWheel={handleWheel}
            onDoubleClick={handleDoubleClick}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ cursor: url ? (zoom > 1 ? 'grab' : 'zoom-in') : 'default' }}
          >
            {url ? (
              <div
                className="media-stage-inner"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '1rem',
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`
                }}
              >
                <img
                  src={url}
                  alt={suspect.name}
                  draggable={false}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '100%',
                    objectFit: 'contain',
                    borderRadius: 'var(--radius-md)'
                  }}
                />
              </div>
            ) : (
              <div style={{ padding: '1.5rem' }}>
                <MediaPlaceholder kind="portrait" label="Портрет фигуранта не приложен" />
              </div>
            )}
          </div>

          {showDrawer && (
            <aside className="portrait-modal-drawer" aria-label="Карточка досье персонажа">
              <div className="row-between" style={{ paddingBottom: '0.35rem', borderBottom: '1px solid var(--border-subtle)' }}>
                <div className="row" style={{ gap: '0.4rem' }}>
                  <h4 style={{ margin: 0 }}>
                    {suspect.characterType === 'witness' ? 'Свидетель' : 'Сведения о фигуранте'}
                  </h4>
                </div>
                <span className="badge">{suspect.id}</span>
              </div>

              <div className="stack" style={{ gap: '0.75rem' }}>
                <div className="dossier-info-card">
                  <span className="field-label">Биография</span>
                  <p style={{ fontSize: '0.9rem', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                    {suspect.bio || 'Нет данных'}
                  </p>
                </div>
                {suspect.characterType === 'witness' ? (
                  <div className="dossier-info-card">
                    <span className="field-label">Показания свидетеля</span>
                    <p style={{ fontSize: '0.9rem', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                      {suspect.testimony || suspect.alibi || 'Нет данных'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="dossier-info-card">
                      <span className="field-label">Возможный мотив</span>
                      <p style={{ fontSize: '0.9rem', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                        {suspect.motive || 'Нет данных'}
                      </p>
                    </div>
                    <div className="dossier-info-card">
                      <span className="field-label">Заявленное алиби</span>
                      <p style={{ fontSize: '0.9rem', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                        {suspect.alibi || 'Нет данных'}
                      </p>
                    </div>
                  </>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};
