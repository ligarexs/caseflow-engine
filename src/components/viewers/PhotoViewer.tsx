import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, RotateCcw, Search, ZoomIn, ZoomOut } from 'lucide-react';
import { useAssetUrl } from '../../hooks/useAssetUrl';
import type { PlayerEvidence } from '../../types/session';
import { LoupeLens, useImageLoupe } from '../common/LoupeLens';
import { MediaPlaceholder } from '../common/MediaPlaceholder';

export interface PhotoViewerProps {
  storageKey: string;
  evidence: PlayerEvidence;
}

export const PhotoViewer: React.FC<PhotoViewerProps> = ({ storageKey, evidence }) => {
  const { url } = useAssetUrl(storageKey, evidence.media_src);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const loupe = useImageLoupe();
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0
  });

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [evidence.id]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === hostRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const clampZoom = (next: number) => Math.max(1, Math.min(4, Number(next.toFixed(2))));

  const handleWheel = (e: React.WheelEvent) => {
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
    const el = hostRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  return (
    <div className="viewer-two-col">
      <div ref={hostRef} className="stack fullscreen-host">
        <div className="row-between">
          <div className="row">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setZoom((z) => clampZoom(z - 0.35))}
              disabled={!url || zoom <= 1}
            >
              <ZoomOut size={15} />
            </button>
            <span className="badge">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setZoom((z) => clampZoom(z + 0.35))}
              disabled={!url || zoom >= 4}
            >
              <ZoomIn size={15} />
            </button>
            <button type="button" className="btn btn-sm" onClick={handleReset} disabled={!url}>
              <RotateCcw size={14} />
              Сбросить
            </button>
            {url && (
              <button
                type="button"
                className={`btn btn-sm ${loupe.active ? 'btn-primary' : ''}`}
                onClick={loupe.toggle}
                title="Оптическая лупа 2.6× при наведении"
              >
                <Search size={14} />
                Лупа
              </button>
            )}
          </div>
          {url && (
            <button type="button" className="btn btn-sm" onClick={handleFullscreen}>
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              {isFullscreen ? 'Свернуть' : 'Во весь экран'}
            </button>
          )}
        </div>

        <div
          className="media-stage"
          onWheel={url ? handleWheel : undefined}
          onDoubleClick={handleDoubleClick}
          onPointerDown={handlePointerDown}
          onPointerMove={(e) => {
            handlePointerMove(e);
            loupe.handlePointerMove(e);
          }}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={loupe.handlePointerLeave}
          style={{ cursor: loupe.active && url ? 'none' : url ? (zoom > 1 ? 'grab' : 'zoom-in') : 'default' }}
        >
          {url ? (
            <div
              className="media-stage-inner"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`
              }}
            >
              <img
                src={url}
                alt={evidence.title}
                draggable={false}
                style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
              />
            </div>
          ) : (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
              <MediaPlaceholder
                kind="photo"
                label="Изображение не приложено — используйте описание справа"
              />
            </div>
          )}
        </div>
        <LoupeLens state={loupe.state} />
      </div>

      <div className="card" style={{ background: 'var(--bg-elevated)', maxHeight: '58vh', overflowY: 'auto' }}>
        <h4 style={{ marginBottom: '0.5rem' }}>Описание фотоматериала</h4>
        <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{evidence.content}</p>
      </div>
    </div>
  );
};
