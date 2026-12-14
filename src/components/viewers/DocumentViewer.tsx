import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Highlighter,
  Maximize2,
  Minimize2,
  RotateCcw,
  Search,
  Trash2,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { generateId } from '../../engine/crypto';
import { useAssetUrl } from '../../hooks/useAssetUrl';
import type { PlayerEvidence, TextHighlight } from '../../types/session';
import { LoupeLens, useImageLoupe } from '../common/LoupeLens';

export interface DocumentViewerProps {
  storageKey: string;
  evidence: PlayerEvidence;
  highlights: TextHighlight[];
  readOnly?: boolean;
  onAddHighlight: (highlight: TextHighlight) => void;
  onRemoveHighlight: (highlightId: string) => void;
  onCopyQuoteToNotes: (quote: string) => void;
}

interface TextSegment {
  text: string;
  highlight: TextHighlight | null;
}

function splitTextByHighlights(content: string, highlights: TextHighlight[]): TextSegment[] {
  if (!highlights.length) {
    return [{ text: content, highlight: null }];
  }
  const sorted = [...highlights]
    .filter((h) => h.start >= 0 && h.end > h.start && h.end <= content.length)
    .sort((a, b) => a.start - b.start);

  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const h of sorted) {
    const start = Math.max(cursor, h.start);
    if (start >= h.end) continue;
    if (start > cursor) {
      segments.push({ text: content.slice(cursor, start), highlight: null });
    }
    segments.push({ text: content.slice(start, h.end), highlight: h });
    cursor = h.end;
  }

  if (cursor < content.length) {
    segments.push({ text: content.slice(cursor), highlight: null });
  }
  return segments;
}

function getSelectionOffsetsWithin(root: HTMLElement): { start: number; end: number; text: string } | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    return null;
  }
  const preRange = document.createRange();
  preRange.selectNodeContents(root);
  preRange.setEnd(range.startContainer, range.startOffset);
  const start = preRange.toString().length;
  const selectedText = range.toString();
  const end = start + selectedText.length;
  if (end <= start) return null;
  return { start, end, text: selectedText };
}

export const DocumentViewer: React.FC<DocumentViewerProps> = ({
  storageKey,
  evidence,
  highlights,
  readOnly = false,
  onAddHighlight,
  onRemoveHighlight,
  onCopyQuoteToNotes
}) => {
  const { url } = useAssetUrl(storageKey, evidence.media_src);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const textBoxRef = useRef<HTMLDivElement | null>(null);
  const [selectionRange, setSelectionRange] = useState<{
    start: number;
    end: number;
    text: string;
  } | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const loupe = useImageLoupe();
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const isPdf = Boolean(evidence.media_src && /\.pdf$/i.test(evidence.media_src));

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
    if (isPdf) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoom((z) => clampZoom(z + delta));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!url || isPdf) return;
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
    if (!url || isPdf) return;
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

  const segments = useMemo(
    () => splitTextByHighlights(evidence.content, highlights),
    [evidence.content, highlights]
  );

  const captureSelection = () => {
    if (!textBoxRef.current) return;
    setSelectionRange(getSelectionOffsetsWithin(textBoxRef.current));
  };

  const applyHighlight = (color: TextHighlight['color']) => {
    if (!selectionRange) return;
    onAddHighlight({
      id: generateId('hl'),
      start: selectionRange.start,
      end: selectionRange.end,
      color
    });
    window.getSelection()?.removeAllRanges();
    setSelectionRange(null);
  };

  const handleCopyQuote = () => {
    const quote = selectionRange?.text.trim() || evidence.content.trim();
    if (!quote) return;
    onCopyQuoteToNotes(`[${evidence.id}] ${quote}`);
    setCopiedNotice(true);
    setTimeout(() => setCopiedNotice(false), 1800);
  };

  return (
    <div className={url ? 'viewer-two-col' : 'stack'}>
      {url && (
        <div ref={hostRef} className="card stack fullscreen-host" style={{ padding: '0.65rem' }}>
          <div className="row-between" style={{ gap: '0.5rem' }}>
            {isPdf ? (
              <span className="badge">PDF-документ</span>
            ) : (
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
                <button type="button" className="btn btn-sm" onClick={handleReset}>
                  <RotateCcw size={14} />
                  Сбросить
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${loupe.active ? 'btn-primary' : ''}`}
                  onClick={loupe.toggle}
                  title="Оптическая лупа 2.6× при наведении"
                >
                  <Search size={14} />
                  Лупа
                </button>
              </div>
            )}
            <button type="button" className="btn btn-sm" onClick={handleFullscreen}>
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              {isFullscreen ? 'Свернуть' : 'Во весь экран'}
            </button>
          </div>

          {isPdf ? (
            <iframe
              title={evidence.title}
              src={url}
              style={{
                width: '100%',
                height: isFullscreen ? 'calc(100vh - 5.5rem)' : 'min(58vh, 520px)',
                border: 'none',
                borderRadius: 'var(--radius-sm)'
              }}
            />
          ) : (
            <div
              className="media-stage"
              onWheel={handleWheel}
              onDoubleClick={handleDoubleClick}
              onPointerDown={handlePointerDown}
              onPointerMove={(e) => {
                handlePointerMove(e);
                loupe.handlePointerMove(e);
              }}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onPointerLeave={loupe.handlePointerLeave}
              style={{ cursor: loupe.active ? 'none' : zoom > 1 ? 'grab' : 'zoom-in' }}
            >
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
                  style={{
                    maxWidth: '100%',
                    maxHeight: '100%',
                    objectFit: 'contain',
                    display: 'block',
                    borderRadius: 'var(--radius-sm)'
                  }}
                />
              </div>
            </div>
          )}
          {!isPdf && <LoupeLens state={loupe.state} />}
        </div>
      )}

      <div className="stack">
        {!readOnly && (
          <div className="row-between" style={{ gap: '0.5rem' }}>
            <div className="row" style={{ gap: '0.4rem' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Выделите фрагмент текста:
              </span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!selectionRange}
                onClick={() => applyHighlight('yellow')}
                title="Выделить жёлтым маркером"
              >
                <Highlighter size={14} />
                Жёлтый
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!selectionRange}
                onClick={() => applyHighlight('green')}
                title="Выделить зелёным маркером"
              >
                Зелёный
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!selectionRange}
                onClick={() => applyHighlight('pink')}
                title="Выделить розовым маркером"
              >
                Розовый
              </button>
            </div>
            <button type="button" className="btn btn-sm" onClick={handleCopyQuote}>
              <Copy size={14} />
              {copiedNotice
                ? 'Добавлено в блокнот'
                : selectionRange
                  ? 'Цитату в блокнот'
                  : 'Текст в блокнот'}
            </button>
          </div>
        )}

        <div
          ref={textBoxRef}
          onMouseUp={readOnly ? undefined : captureSelection}
          onKeyUp={readOnly ? undefined : captureSelection}
          className="card"
          style={{
            background: 'var(--bg-elevated)',
            whiteSpace: 'pre-wrap',
            lineHeight: 1.65,
            fontSize: '0.97rem',
            userSelect: 'text',
            maxHeight: '52vh',
            overflowY: 'auto'
          }}
        >
          {segments.map((seg, idx) =>
            seg.highlight ? (
              <mark
                key={`${seg.highlight.id}-${idx}`}
                className={`doc-highlight-${seg.highlight.color}`}
              >
                {seg.text}
              </mark>
            ) : (
              <React.Fragment key={idx}>{seg.text}</React.Fragment>
            )
          )}
        </div>

        {highlights.length > 0 && (
          <div className="stack" style={{ gap: '0.35rem' }}>
            <span className="field-label">Сохранённые выделения ({highlights.length})</span>
            <div className="row">
              {highlights.map((hl) =>
                readOnly ? (
                  <span
                    key={hl.id}
                    className={`badge doc-highlight-${hl.color}`}
                    style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis' }}
                  >
                    {evidence.content.slice(hl.start, hl.end)}
                  </span>
                ) : (
                  <button
                    key={hl.id}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onRemoveHighlight(hl.id)}
                    title="Удалить выделение"
                  >
                    <span
                      className={`doc-highlight-${hl.color}`}
                      style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                      {evidence.content.slice(hl.start, hl.end)}
                    </span>
                    <Trash2 size={13} />
                  </button>
                )
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
