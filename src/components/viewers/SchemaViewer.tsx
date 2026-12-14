import React, { useEffect, useRef, useState } from 'react';
import {
  Eraser,
  Hand,
  MapPin,
  Maximize2,
  Minimize2,
  PenTool,
  RotateCcw,
  Search,
  Trash2,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { generateId } from '../../engine/crypto';
import { useAssetUrl } from '../../hooks/useAssetUrl';
import type { PlayerEvidence, SchemaAnnotation, SchemaStroke } from '../../types/session';
import { LoupeLens, useImageLoupe } from '../common/LoupeLens';
import { MediaPlaceholder } from '../common/MediaPlaceholder';

export interface SchemaViewerProps {
  storageKey: string;
  evidence: PlayerEvidence;
  annotation: SchemaAnnotation;
  readOnly?: boolean;
  onUpdateAnnotation: (annotation: SchemaAnnotation) => void;
  onClearAnnotation: () => void;
}

type ToolMode = 'pan' | 'pin' | 'marker';
const MARKER_COLORS = [
  { label: 'Красный', value: '#d93829' },
  { label: 'Синий', value: '#1858a8' },
  { label: 'Зелёный', value: '#15803d' }
];

export const SchemaViewer: React.FC<SchemaViewerProps> = ({
  storageKey,
  evidence,
  annotation,
  readOnly = false,
  onUpdateAnnotation,
  onClearAnnotation
}) => {
  const { url } = useAssetUrl(storageKey, evidence.media_src);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [tool, setTool] = useState<ToolMode>(readOnly ? 'pan' : 'pin');
  const [markerColor, setMarkerColor] = useState<string>(MARKER_COLORS[0].value);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [draftStroke, setDraftStroke] = useState<SchemaStroke | null>(null);
  const loupe = useImageLoupe();

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === hostRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleFullscreen = () => {
    const el = hostRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  const panDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const clampZoom = (next: number) => Math.max(1, Math.min(4, Number(next.toFixed(2))));

  const toNormalizedCoords = (clientX: number, clientY: number) => {
    const rect = innerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { x: 0.5, y: 0.5 };
    }
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handleStagePointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (readOnly || tool === 'pan') {
      panDragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y
      };
      return;
    }

    const pt = toNormalizedCoords(e.clientX, e.clientY);
    if (tool === 'pin') {
      const nextNum =
        annotation.pins.reduce((max, p) => Math.max(max, p.number), 0) + 1;
      onUpdateAnnotation({
        ...annotation,
        pins: [
          ...annotation.pins,
          {
            id: generateId('pin'),
            number: nextNum,
            x: pt.x,
            y: pt.y,
            label: `Метка ${nextNum}`
          }
        ]
      });
      return;
    }

    if (tool === 'marker') {
      setDraftStroke({
        id: generateId('str'),
        color: markerColor,
        points: [pt]
      });
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    if (tool === 'pan' && panDragRef.current.active) {
      setPan({
        x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX),
        y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY)
      });
      return;
    }

    if (tool === 'marker' && draftStroke) {
      const pt = toNormalizedCoords(e.clientX, e.clientY);
      setDraftStroke((prev) =>
        prev ? { ...prev, points: [...prev.points, pt] } : null
      );
    }
  };

  const handleStagePointerUp = () => {
    panDragRef.current.active = false;
    if (tool === 'marker' && draftStroke) {
      if (draftStroke.points.length >= 2) {
        onUpdateAnnotation({
          ...annotation,
          strokes: [...annotation.strokes, draftStroke]
        });
      }
      setDraftStroke(null);
    }
  };

  const allStrokes = draftStroke ? [...annotation.strokes, draftStroke] : annotation.strokes;

  return (
    <div className="viewer-two-col">
      <div ref={hostRef} className="stack fullscreen-host">
        <div className="row-between" style={{ gap: '0.5rem' }}>
          <div className="row" style={{ gap: '0.35rem' }}>
            <button
              type="button"
              className={`btn btn-sm ${readOnly || tool === 'pan' ? 'btn-primary' : ''}`}
              onClick={() => setTool('pan')}
            >
              <Hand size={14} />
              Обзор
            </button>
            {!readOnly && (
              <>
                <button
                  type="button"
                  className={`btn btn-sm ${tool === 'pin' ? 'btn-primary' : ''}`}
                  onClick={() => setTool('pin')}
                >
                  <MapPin size={14} />
                  Пин
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${tool === 'marker' ? 'btn-primary' : ''}`}
                  onClick={() => setTool('marker')}
                >
                  <PenTool size={14} />
                  Маркер
                </button>
                {tool === 'marker' &&
                  MARKER_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Цвет маркера: ${c.label}`}
                      onClick={() => setMarkerColor(c.value)}
                      style={{
                        borderColor: markerColor === c.value ? 'var(--text-primary)' : undefined,
                        padding: '0.25rem 0.45rem'
                      }}
                    >
                      <span
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: '50%',
                          background: c.value,
                          display: 'inline-block'
                        }}
                      />
                    </button>
                  ))}
              </>
            )}
          </div>

          <div className="row" style={{ gap: '0.35rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setZoom((z) => clampZoom(z - 0.35))}
              disabled={zoom <= 1}
            >
              <ZoomOut size={14} />
            </button>
            <span className="badge">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setZoom((z) => clampZoom(z + 0.35))}
              disabled={zoom >= 4}
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              <RotateCcw size={14} />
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
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleFullscreen}
              title={isFullscreen ? 'Свернуть из полноэкранного режима' : 'Во весь экран'}
            >
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              {isFullscreen ? 'Свернуть' : 'Во весь экран'}
            </button>
            {!readOnly && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={onClearAnnotation}
                disabled={annotation.pins.length === 0 && annotation.strokes.length === 0}
              >
                <Eraser size={14} />
                Очистить слой
              </button>
            )}
          </div>
        </div>

        <div
          className="media-stage"
          onWheel={(e) => {
            e.preventDefault();
            setZoom((z) => clampZoom(z + (e.deltaY < 0 ? 0.25 : -0.25)));
          }}
          onPointerDown={handleStagePointerDown}
          onPointerMove={(e) => {
            handleStagePointerMove(e);
            loupe.handlePointerMove(e);
          }}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          onPointerLeave={loupe.handlePointerLeave}
          style={{ cursor: loupe.active && url ? 'none' : tool === 'pan' ? 'grab' : 'crosshair' }}
        >
          <div
            ref={innerRef}
            className="media-stage-inner"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`
            }}
          >
            {url ? (
              <img
                src={url}
                alt={evidence.title}
                draggable={false}
                style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
              />
            ) : (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '1rem'
                }}
              >
                <MediaPlaceholder
                  kind="schema"
                  label="Подложка схемы отсутствует — вы можете расставлять метки на поле"
                />
              </div>
            )}

            <svg
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none'
              }}
            >
              {allStrokes.map((stroke) => (
                <polyline
                  key={stroke.id}
                  fill="none"
                  stroke={stroke.color}
                  strokeWidth={4 / zoom}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={stroke.points
                    .map((p) => `${(p.x * 1000).toFixed(1)},${(p.y * 1000).toFixed(1)}`)
                    .join(' ')}
                />
              ))}
            </svg>

            {annotation.pins.map((pin) => (
              <div
                key={pin.id}
                title={pin.label}
                style={{
                  position: 'absolute',
                  left: `${pin.x * 100}%`,
                  top: `${pin.y * 100}%`,
                  transform: `translate(-50%, -100%) scale(${1 / zoom})`,
                  transformOrigin: 'bottom center',
                  pointerEvents: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center'
                }}
              >
                <span
                  style={{
                    background: 'var(--accent)',
                    color: 'var(--text-inverse)',
                    border: '2px solid var(--bg-surface)',
                    borderRadius: '999px',
                    width: '24px',
                    height: '24px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono)'
                  }}
                >
                  {pin.number}
                </span>
              </div>
            ))}
          </div>
        </div>
        <LoupeLens state={loupe.state} />
      </div>

      <div className="stack" style={{ maxHeight: '58vh', overflowY: 'auto' }}>
        <div className="card" style={{ background: 'var(--bg-elevated)' }}>
          <h4 style={{ marginBottom: '0.45rem' }}>Легенда и описание схемы</h4>
          <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{evidence.content}</p>
        </div>

        <div className="card" style={{ background: 'var(--bg-elevated)' }}>
          <h4 style={{ marginBottom: '0.5rem' }}>
            Метки команды ({annotation.pins.length})
          </h4>
          {annotation.pins.length === 0 ? (
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Выберите инструмент «Пин» и нажмите на схему, чтобы поставить метку.
            </p>
          ) : (
            <div className="stack" style={{ gap: '0.45rem' }}>
              {annotation.pins.map((pin) => (
                <div key={pin.id} className="row" style={{ flexWrap: 'nowrap' }}>
                  <span className="badge badge-accent">#{pin.number}</span>
                  <input
                    type="text"
                    className="input"
                    value={pin.label}
                    disabled={readOnly}
                    onChange={(e) => {
                      if (readOnly) return;
                      const nextLabel = e.target.value;
                      onUpdateAnnotation({
                        ...annotation,
                        pins: annotation.pins.map((item) =>
                          item.id === pin.id ? { ...item, label: nextLabel } : item
                        )
                      });
                    }}
                  />
                  {!readOnly && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      aria-label={`Удалить метку #${pin.number}`}
                      onClick={() =>
                        onUpdateAnnotation({
                          ...annotation,
                          pins: annotation.pins.filter((item) => item.id !== pin.id)
                        })
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
