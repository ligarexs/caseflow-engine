import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ExternalLink,
  FileText,
  FolderOpen,
  LayoutGrid,
  Link2,
  Map as MapIcon,
  Maximize,
  Maximize2,
  Minimize2,
  MousePointer,
  Pin,
  PinOff,
  Search,
  StickyNote,
  Trash2,
  Volume2,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { generateId } from '../../engine/crypto';
import {
  BOARD_CANVAS_HEIGHT,
  BOARD_CANVAS_WIDTH,
  computeBoardTilt
} from '../../engine/stateMachine';
import { useAssetUrl } from '../../hooks/useAssetUrl';
import type { MediaType } from '../../types/case';
import type {
  BoardLink,
  BoardLinkColor,
  BoardNode,
  BoardNoteColor,
  BoardStickyNote,
  InvestigationBoardState,
  PlayerEvidence,
  PlayerSuspect,
  PlayerTag,
  PlayerViewState
} from '../../types/session';
import { LoupeLens, useImageLoupe } from '../common/LoupeLens';
import { MediaPlaceholder } from '../common/MediaPlaceholder';

export interface InvestigationBoardProps {
  playerView: PlayerViewState;
  readOnly?: boolean;
  canToggleTags?: boolean;
  canEditBoard?: boolean;
  defaultTrayOpen?: boolean;
  onUpdateBoard: (board: InvestigationBoardState) => void;
  onAddStickyNote: (payload: {
    text: string;
    color: BoardNoteColor;
    x: number;
    y: number;
  }) => void;
  onClearBoard: () => void;
  onToggleTag: (evidenceId: string, tag: PlayerTag) => void;
  onOpenEvidence: (evidenceId: string) => void;
  onOpenSuspectPortrait: (suspectId: string) => void;
  onSpotlightBoard?: () => void;
  onFullscreenHostChange?: (el: HTMLElement | null) => void;
}

const NOTE_WIDTH = 196;

const LINK_COLORS: Array<{ id: BoardLinkColor; hex: string; label: string }> = [
  { id: 'red', hex: '#c82d2d', label: 'Противоречие' },
  { id: 'green', hex: '#1f8450', label: 'Алиби / За' },
  { id: 'amber', hex: '#c98212', label: 'Вопрос' },
  { id: 'blue', hex: '#2463a8', label: 'Связь / Время' }
];

const NOTE_COLORS: Array<{ id: BoardNoteColor; hex: string; label: string }> = [
  { id: 'yellow', hex: '#f9ec9f', label: 'Жёлтый' },
  { id: 'pink', hex: '#f8cfd8', label: 'Розовый' },
  { id: 'mint', hex: '#ccf0d4', label: 'Зелёный' },
  { id: 'blue', hex: '#cce3fa', label: 'Голубой' }
];

const STAMP_META: Record<PlayerTag, { short: string; colorVar: string }> = {
  important: { short: 'ВАЖНО', colorVar: 'var(--warning)' },
  checked: { short: 'ПРОВЕРЕНО', colorVar: 'var(--success)' },
  red_herring: { short: 'ЛОЖНЫЙ СЛЕД', colorVar: 'var(--danger)' }
};

function getLinkColorHex(color: BoardLinkColor): string {
  return LINK_COLORS.find((c) => c.id === color)?.hex ?? '#c82d2d';
}

function canPreviewImage(mediaType: MediaType, mediaSrc: string | null): boolean {
  if (!mediaSrc) return false;
  if (mediaType === 'photo' || mediaType === 'schema') return true;
  if (mediaType === 'document' && !/\.pdf$/i.test(mediaSrc)) return true;
  return false;
}

const MiniEvidenceThumb: React.FC<{
  storageKey: string;
  evidence: PlayerEvidence;
  compact?: boolean;
}> = ({ storageKey, evidence, compact = false }) => {
  const showPreview = canPreviewImage(evidence.media_type, evidence.media_src);
  const { url } = useAssetUrl(
    showPreview ? storageKey : null,
    showPreview ? evidence.media_src : null
  );

  if (compact) {
    return (
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 'var(--radius-sm)',
          overflow: 'hidden',
          border: '1px solid var(--border-subtle)',
          background: 'var(--bg-muted)',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        {url ? (
          <img
            src={url}
            alt={evidence.title}
            draggable={false}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <MediaIconSmall type={evidence.media_type} />
        )}
      </div>
    );
  }

  return (
    <div className="board-sheet-media">
      {url ? (
        <img
          src={url}
          alt={evidence.title}
          draggable={false}
          className={
            evidence.media_type === 'photo'
              ? 'board-sheet-img-photo'
              : 'board-sheet-img-paper'
          }
        />
      ) : (
        <MediaPlaceholder kind={evidence.media_type} compact />
      )}
    </div>
  );
};

const MiniSuspectThumb: React.FC<{
  storageKey: string;
  suspect: PlayerSuspect;
  compact?: boolean;
}> = ({ storageKey, suspect, compact = false }) => {
  const { url } = useAssetUrl(storageKey, suspect.portrait_src);

  if (compact) {
    return (
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 'var(--radius-sm)',
          overflow: 'hidden',
          border: '1px solid var(--border-subtle)',
          background: 'var(--bg-muted)',
          flexShrink: 0
        }}
      >
        {url ? (
          <img
            src={url}
            alt={suspect.name}
            draggable={false}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <MediaPlaceholder kind="portrait" compact />
        )}
      </div>
    );
  }

  return (
    <div className="board-sheet-suspect-photo">
      {url ? (
        <img src={url} alt={suspect.name} draggable={false} />
      ) : (
        <MediaPlaceholder kind="portrait" compact />
      )}
    </div>
  );
};

const MediaIconSmall: React.FC<{ type: MediaType }> = ({ type }) => {
  switch (type) {
    case 'document':
      return <FileText size={16} />;
    case 'photo':
      return <Camera size={16} />;
    case 'schema':
      return <MapIcon size={16} />;
    case 'audio':
      return <Volume2 size={16} />;
  }
};

export const InvestigationBoard: React.FC<InvestigationBoardProps> = ({
  playerView,
  readOnly = false,
  canToggleTags,
  canEditBoard,
  defaultTrayOpen,
  onUpdateBoard,
  onAddStickyNote,
  onClearBoard,
  onToggleTag,
  onOpenEvidence,
  onOpenSuspectPortrait,
  onSpotlightBoard,
  onFullscreenHostChange
}) => {
  const allowBoardEdit = canEditBoard ?? !readOnly;
  const allowTagToggle = canToggleTags ?? allowBoardEdit;
  const board = playerView.investigationBoard;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const onFsHostChangeRef = useRef(onFullscreenHostChange);
  onFsHostChangeRef.current = onFullscreenHostChange;

  const [trayOpen, setTrayOpen] = useState<boolean>(() => {
    if (defaultTrayOpen !== undefined) return defaultTrayOpen;
    if (!allowBoardEdit) return false;
    return typeof window !== 'undefined' ? window.innerWidth > 900 : true;
  });
  const [tool, setTool] = useState<'move' | 'link'>('move');
  const [activeLinkColor, setActiveLinkColor] = useState<BoardLinkColor>('red');
  const [linkFromKey, setLinkFromKey] = useState<string | null>(null);
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const fsFallbackTimerRef = useRef<number | null>(null);
  const isFullscreen = nativeFullscreen || pseudoFullscreen;
  const loupe = useImageLoupe((target) => {
    if (target instanceof HTMLImageElement) return target;
    if (target instanceof HTMLElement) {
      return target.closest('.board-sheet')?.querySelector('img') ?? null;
    }
    return null;
  });

  const [zoom, setZoom] = useState(0.82);
  const [pan, setPan] = useState({ x: 30, y: 24 });
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const pinItemAtRef = useRef<
    (kind: 'evidence' | 'suspect', refId: string, targetX?: number, targetY?: number) => void
  >(() => {});

  const [pointerWorld, setPointerWorld] = useState<{ x: number; y: number } | null>(null);
  const [draftPos, setDraftPos] = useState<Record<string, { x: number; y: number }>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [trayGhost, setTrayGhost] = useState<{
    badge: string;
    title: string;
    clientX: number;
    clientY: number;
    overViewport: boolean;
  } | null>(null);

  const trayDragRef = useRef<{
    kind: 'evidence' | 'suspect';
    refId: string;
    badge: string;
    title: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    dragging: boolean;
  } | null>(null);
  const trayCleanupRef = useRef<(() => void) | null>(null);
  const suppressTrayClickRef = useRef(false);

  const dragItemRef = useRef<{
    active: boolean;
    key: string;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  const panDragRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    origPanX: number;
    origPanY: number;
  }>({ active: false, startClientX: 0, startClientY: 0, origPanX: 0, origPanY: 0 });

  const clampZoom = (next: number) => Math.max(0.4, Math.min(2.0, Number(next.toFixed(2))));

  useEffect(() => {
    const onFs = () => {
      const fsEl = document.fullscreenElement;
      const host = hostRef.current;
      const active = Boolean(host && fsEl && (fsEl === host || host.contains(fsEl)));
      setNativeFullscreen(active);
      if (active) setPseudoFullscreen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLinkFromKey(null);
        setSelectedLinkId(null);
        trayCleanupRef.current?.();
        trayCleanupRef.current = null;
        trayDragRef.current = null;
        setTrayGhost(null);
        setPseudoFullscreen((prev) => {
          if (!prev) return false;
          const hasOpenModal = Boolean(
            hostRef.current?.querySelector('.modal-backdrop, .portrait-modal-shell')
          );
          return hasOpenModal ? prev : false;
        });
      }
    };
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('keydown', onKey);
      trayCleanupRef.current?.();
      trayCleanupRef.current = null;
      if (fsFallbackTimerRef.current !== null) {
        window.clearTimeout(fsFallbackTimerRef.current);
        fsFallbackTimerRef.current = null;
      }
      onFsHostChangeRef.current?.(null);
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    onFsHostChangeRef.current?.(isFullscreen && host ? host : null);
  }, [isFullscreen]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.deltaY === 0) return;
      const rect = vp.getBoundingClientRect();
      const curZoom = zoomRef.current;
      const curPan = panRef.current;
      const factor = e.deltaY < 0 ? 0.12 : -0.12;
      const nextZoom = clampZoom(curZoom + factor);
      if (nextZoom === curZoom) return;
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      const worldX = (cursorX - curPan.x) / curZoom;
      const worldY = (cursorY - curPan.y) / curZoom;
      const nextPan = {
        x: Math.round(cursorX - worldX * nextZoom),
        y: Math.round(cursorY - worldY * nextZoom)
      };
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, []);

  const evidenceById = useMemo(
    () => new Map(playerView.openEvidence.map((ev) => [ev.id, ev])),
    [playerView.openEvidence]
  );
  const suspectById = useMemo(
    () => new Map(playerView.suspects.map((s) => [s.id, s])),
    [playerView.suspects]
  );

  const getItemWidth = (kind: 'evidence' | 'suspect', refId: string): number => {
    if (kind === 'suspect') return 176;
    const mediaType = evidenceById.get(refId)?.media_type;
    switch (mediaType) {
      case 'schema':
        return 264;
      case 'document':
        return 224;
      case 'photo':
        return 216;
      case 'audio':
        return 210;
      default:
        return 220;
    }
  };

  const placedKeys = useMemo(() => new Set(board.nodes.map((n) => n.key)), [board.nodes]);
  const unplacedEvidence = useMemo(
    () => playerView.openEvidence.filter((ev) => !placedKeys.has(`ev:${ev.id}`)),
    [playerView.openEvidence, placedKeys]
  );
  const unplacedSuspects = useMemo(
    () => playerView.suspects.filter((s) => !placedKeys.has(`sus:${s.id}`)),
    [playerView.suspects, placedKeys]
  );
  const unplacedNewCount = useMemo(
    () => unplacedEvidence.filter((ev) => ev.isNew).length,
    [unplacedEvidence]
  );
  const totalUnplacedCount = unplacedEvidence.length + unplacedSuspects.length;

  const clientToWorld = (clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 200, y: 200 };
    return {
      x: Math.max(
        0,
        Math.min(BOARD_CANVAS_WIDTH, (clientX - rect.left - panRef.current.x) / zoomRef.current)
      ),
      y: Math.max(
        0,
        Math.min(BOARD_CANVAS_HEIGHT, (clientY - rect.top - panRef.current.y) / zoomRef.current)
      )
    };
  };

  const getMaxZ = () =>
    Math.max(0, ...board.nodes.map((n) => n.zIndex), ...board.notes.map((n) => n.zIndex));

  const getItemPos = (key: string, fallbackX: number, fallbackY: number) =>
    draftPos[key] ?? { x: fallbackX, y: fallbackY };

  const anchorMap = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    for (const node of board.nodes) {
      const pos = draftPos[node.key] ?? { x: node.x, y: node.y };
      const halfW = getItemWidth(node.kind, node.refId) / 2;
      map.set(node.key, { x: pos.x + halfW, y: pos.y + 6 });
    }
    for (const note of board.notes) {
      const nKey = `note:${note.id}`;
      const pos = draftPos[nKey] ?? { x: note.x, y: note.y };
      map.set(nKey, { x: pos.x + NOTE_WIDTH / 2, y: pos.y + 6 });
    }
    return map;
  }, [board.nodes, board.notes, draftPos, evidenceById]);

  const pinItemAt = (
    kind: 'evidence' | 'suspect',
    refId: string,
    targetX?: number,
    targetY?: number
  ) => {
    if (!allowBoardEdit) return;
    const key = `${kind === 'evidence' ? 'ev' : 'sus'}:${refId}`;
    if (placedKeys.has(key)) return;
    const cardW = getItemWidth(kind, refId);
    let x: number;
    let y: number;
    if (targetX !== undefined && targetY !== undefined) {
      const halfW = cardW / 2;
      x = Math.max(16, Math.min(BOARD_CANVAS_WIDTH - cardW - 16, Math.round(targetX - halfW)));
      y = Math.max(16, Math.min(BOARD_CANVAS_HEIGHT - 180, Math.round(targetY - 24)));
    } else {
      const rect = viewportRef.current?.getBoundingClientRect();
      const curPan = panRef.current;
      const curZoom = zoomRef.current;
      const viewCenterX = rect ? (rect.width * 0.45 - curPan.x) / curZoom : 420;
      const viewCenterY = rect ? (rect.height * 0.35 - curPan.y) / curZoom : 220;
      const stagger = (board.nodes.length % 5) * 28;
      x = Math.max(24, Math.min(BOARD_CANVAS_WIDTH - 240, Math.round(viewCenterX - 90 + stagger)));
      y = Math.max(24, Math.min(BOARD_CANVAS_HEIGHT - 200, Math.round(viewCenterY - 40 + stagger)));
    }
    const newNode: BoardNode = {
      key,
      kind,
      refId,
      x,
      y,
      rotation: computeBoardTilt(key),
      zIndex: getMaxZ() + 1
    };
    onUpdateBoard({
      ...board,
      nodes: [...board.nodes, newNode]
    });
  };
  pinItemAtRef.current = pinItemAt;

  const startTrayPointerDown = (
    item: { kind: 'evidence' | 'suspect'; refId: string; badge: string; title: string },
    e: React.PointerEvent
  ) => {
    if (!allowBoardEdit) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    trayCleanupRef.current?.();
    trayCleanupRef.current = null;

    const drag = {
      ...item,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      dragging: false
    };
    trayDragRef.current = drag;

    const cleanup = () => {
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowCancel);
      if (trayCleanupRef.current === cleanup) {
        trayCleanupRef.current = null;
      }
    };

    const isInsideViewport = (clientX: number, clientY: number) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const inside =
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom;
      return { rect, inside };
    };

    const onWindowMove = (ev: PointerEvent) => {
      if (ev.pointerId !== drag.pointerId) return;
      if (!drag.dragging) {
        if (Math.hypot(ev.clientX - drag.startClientX, ev.clientY - drag.startClientY) <= 6) {
          return;
        }
        drag.dragging = true;
      }
      ev.preventDefault();
      const hit = isInsideViewport(ev.clientX, ev.clientY);
      setTrayGhost({
        badge: drag.badge,
        title: drag.title,
        clientX: ev.clientX,
        clientY: ev.clientY,
        overViewport: Boolean(hit?.inside)
      });
    };

    const onWindowUp = (ev: PointerEvent) => {
      if (ev.pointerId !== drag.pointerId) return;
      cleanup();
      const wasDragging = drag.dragging;
      trayDragRef.current = null;
      setTrayGhost(null);
      if (!wasDragging) return;

      suppressTrayClickRef.current = true;
      window.setTimeout(() => {
        suppressTrayClickRef.current = false;
      }, 0);

      const hit = isInsideViewport(ev.clientX, ev.clientY);
      if (hit?.inside) {
        const worldX = Math.max(
          0,
          Math.min(
            BOARD_CANVAS_WIDTH,
            (ev.clientX - hit.rect.left - panRef.current.x) / zoomRef.current
          )
        );
        const worldY = Math.max(
          0,
          Math.min(
            BOARD_CANVAS_HEIGHT,
            (ev.clientY - hit.rect.top - panRef.current.y) / zoomRef.current
          )
        );
        pinItemAtRef.current(drag.kind, drag.refId, worldX, worldY);
      }
    };

    const onWindowCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== drag.pointerId) return;
      cleanup();
      trayDragRef.current = null;
      setTrayGhost(null);
    };

    trayCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onWindowMove, { passive: false });
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowCancel);
  };

  const handleUnpinNode = (key: string) => {
    if (!allowBoardEdit) return;
    if (linkFromKey === key) setLinkFromKey(null);
    onUpdateBoard({
      ...board,
      nodes: board.nodes.filter((n) => n.key !== key),
      links: board.links.filter((l) => l.fromKey !== key && l.toKey !== key)
    });
  };

  const completeLinkTo = (targetKey: string) => {
    if (!allowBoardEdit || !linkFromKey) return;
    if (linkFromKey === targetKey) {
      setLinkFromKey(null);
      return;
    }
    const existing = board.links.find(
      (l) =>
        (l.fromKey === linkFromKey && l.toKey === targetKey) ||
        (l.fromKey === targetKey && l.toKey === linkFromKey)
    );
    if (existing) {
      setSelectedLinkId(existing.id);
      setLinkFromKey(null);
      return;
    }
    const newLink: BoardLink = {
      id: generateId('lnk'),
      fromKey: linkFromKey,
      toKey: targetKey,
      color: activeLinkColor,
      label: ''
    };
    onUpdateBoard({
      ...board,
      links: [...board.links, newLink]
    });
    setSelectedLinkId(newLink.id);
    setLinkFromKey(null);
  };

  const handlePinOrCardLink = (itemKey: string) => {
    if (!allowBoardEdit) return;
    if (!linkFromKey) {
      setLinkFromKey(itemKey);
      setSelectedLinkId(null);
    } else {
      completeLinkTo(itemKey);
    }
  };

  const handleItemPointerDown = (
    itemKey: string,
    x: number,
    y: number,
    e: React.PointerEvent
  ) => {
    if (!allowBoardEdit) return;
    if (tool === 'link') {
      e.stopPropagation();
      handlePinOrCardLink(itemKey);
      return;
    }
    if (linkFromKey) {
      e.stopPropagation();
      completeLinkTo(itemKey);
      return;
    }
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragItemRef.current = {
      active: true,
      key: itemKey,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: x,
      startY: y,
      moved: false
    };
  };

  const handleItemPointerMove = (e: React.PointerEvent) => {
    const drag = dragItemRef.current;
    if (!drag || !drag.active) return;
    const dxScreen = e.clientX - drag.startClientX;
    const dyScreen = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dxScreen, dyScreen) > 3) {
      drag.moved = true;
    }
    if (!drag.moved) return;
    const itemW = drag.key.startsWith('ev:')
      ? getItemWidth('evidence', drag.key.slice(3))
      : drag.key.startsWith('sus:')
        ? 176
        : NOTE_WIDTH;
    const nextX = Math.max(
      0,
      Math.min(BOARD_CANVAS_WIDTH - itemW - 12, Math.round(drag.startX + dxScreen / zoom))
    );
    const nextY = Math.max(
      0,
      Math.min(BOARD_CANVAS_HEIGHT - 160, Math.round(drag.startY + dyScreen / zoom))
    );
    setDraftPos({ [drag.key]: { x: nextX, y: nextY } });
  };

  const handleItemPointerUp = () => {
    const drag = dragItemRef.current;
    if (!drag || !drag.active) return;
    dragItemRef.current = null;
    if (!drag.moved) {
      setDraftPos({});
      return;
    }
    const finalPos = draftPos[drag.key];
    setDraftPos({});
    if (!finalPos) return;
    const nextZ = getMaxZ() + 1;
    if (drag.key.startsWith('note:')) {
      const noteId = drag.key.slice('note:'.length);
      onUpdateBoard({
        ...board,
        notes: board.notes.map((n) =>
          n.id === noteId ? { ...n, x: finalPos.x, y: finalPos.y, zIndex: nextZ } : n
        )
      });
    } else {
      onUpdateBoard({
        ...board,
        nodes: board.nodes.map((n) =>
          n.key === drag.key ? { ...n, x: finalPos.x, y: finalPos.y, zIndex: nextZ } : n
        )
      });
    }
  };

  const handleViewportPointerDown = (e: React.PointerEvent) => {
    if (dragItemRef.current?.active) return;
    setSelectedLinkId(null);
    if (linkFromKey && e.target === e.currentTarget) {
      setLinkFromKey(null);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    panDragRef.current = {
      active: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origPanX: panRef.current.x,
      origPanY: panRef.current.y
    };
  };

  const handleViewportPointerMove = (e: React.PointerEvent) => {
    if (linkFromKey) {
      setPointerWorld(clientToWorld(e.clientX, e.clientY));
    }
    if (!panDragRef.current.active) return;
    setPan({
      x: panDragRef.current.origPanX + (e.clientX - panDragRef.current.startClientX),
      y: panDragRef.current.origPanY + (e.clientY - panDragRef.current.startClientY)
    });
  };

  const handleViewportPointerUp = () => {
    panDragRef.current.active = false;
  };

  const handleAutoLayoutUnplaced = () => {
    if (!allowBoardEdit || totalUnplacedCount === 0) return;
    let nextZ = getMaxZ();
    const addedNodes: BoardNode[] = [];

    const existingSuspectBottom = board.nodes
      .filter((n) => n.kind === 'suspect')
      .reduce((maxY, n) => Math.max(maxY, n.y + 230), 60);

    unplacedSuspects.forEach((s, idx) => {
      nextZ += 1;
      const key = `sus:${s.id}`;
      addedNodes.push({
        key,
        kind: 'suspect',
        refId: s.id,
        x: 70 + (idx % 6) * 230,
        y: 50 + Math.floor(idx / 6) * 250,
        rotation: computeBoardTilt(key),
        zIndex: nextZ
      });
    });

    const placedBottom = board.nodes
      .filter((n) => n.kind === 'evidence')
      .reduce((maxY, n) => Math.max(maxY, n.y + 270), 0);
    const susBottom =
      addedNodes.length > 0
        ? 50 + (Math.ceil(addedNodes.length / 6) * 250)
        : existingSuspectBottom;
    const startEvY = Math.max(placedBottom, unplacedSuspects.length > 0 ? susBottom + 30 : 320);

    unplacedEvidence.forEach((ev, idx) => {
      nextZ += 1;
      const key = `ev:${ev.id}`;
      addedNodes.push({
        key,
        kind: 'evidence',
        refId: ev.id,
        x: 70 + (idx % 6) * 250,
        y: Math.min(BOARD_CANVAS_HEIGHT - 220, startEvY + Math.floor(idx / 6) * 270),
        rotation: computeBoardTilt(key),
        zIndex: nextZ
      });
    });

    onUpdateBoard({
      ...board,
      nodes: [...board.nodes, ...addedNodes]
    });
  };

  const handleFitView = () => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (board.nodes.length === 0 && board.notes.length === 0) {
      setZoom(0.82);
      setPan({ x: 30, y: 24 });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of board.nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + getItemWidth(n.kind, n.refId));
      maxY = Math.max(maxY, n.y + 260);
    }
    for (const note of board.notes) {
      minX = Math.min(minX, note.x);
      minY = Math.min(minY, note.y);
      maxX = Math.max(maxX, note.x + NOTE_WIDTH);
      maxY = Math.max(maxY, note.y + 165);
    }
    const contentW = Math.max(240, maxX - minX + 120);
    const contentH = Math.max(220, maxY - minY + 120);
    const nextZoom = clampZoom(Math.min(rect.width / contentW, rect.height / contentH));
    setZoom(nextZoom);
    setPan({
      x: Math.round((rect.width - (maxX - minX) * nextZoom) / 2 - minX * nextZoom),
      y: Math.round((rect.height - (maxY - minY) * nextZoom) / 2 - minY * nextZoom)
    });
  };

  const handleCreateSticky = () => {
    if (!allowBoardEdit) return;
    const rect = viewportRef.current?.getBoundingClientRect();
    const cx = rect ? (rect.width * 0.45 - panRef.current.x) / zoomRef.current : 300;
    const cy = rect ? (rect.height * 0.35 - panRef.current.y) / zoomRef.current : 240;
    onAddStickyNote({
      text: 'Новая заметка',
      color: 'yellow',
      x: Math.max(30, Math.round(cx - 90)),
      y: Math.max(30, Math.round(cy - 60))
    });
  };

  const handleCommitNoteText = (note: BoardStickyNote) => {
    if (!allowBoardEdit) return;
    const draft = noteDrafts[note.id];
    if (draft === undefined || draft === note.text) return;
    onUpdateBoard({
      ...board,
      notes: board.notes.map((n) => (n.id === note.id ? { ...n, text: draft.slice(0, 180) } : n))
    });
  };

  const handleChangeNoteColor = (noteId: string, color: BoardNoteColor) => {
    if (!allowBoardEdit) return;
    onUpdateBoard({
      ...board,
      notes: board.notes.map((n) => (n.id === noteId ? { ...n, color } : n))
    });
  };

  const handleDeleteNote = (noteId: string) => {
    if (!allowBoardEdit) return;
    const key = `note:${noteId}`;
    if (linkFromKey === key) setLinkFromKey(null);
    onUpdateBoard({
      ...board,
      notes: board.notes.filter((n) => n.id !== noteId),
      links: board.links.filter((l) => l.fromKey !== key && l.toKey !== key)
    });
  };

  const selectedLink = selectedLinkId
    ? board.links.find((l) => l.id === selectedLinkId) ?? null
    : null;

  const openEvidenceFromBoard = (evidenceId: string) => {
    onOpenEvidence(evidenceId);
  };

  const openSuspectFromBoard = (suspectId: string) => {
    onOpenSuspectPortrait(suspectId);
  };

  const handleFullscreen = () => {
    const el = hostRef.current;
    if (!el) return;
    if (fsFallbackTimerRef.current !== null) {
      window.clearTimeout(fsFallbackTimerRef.current);
      fsFallbackTimerRef.current = null;
    }
    const fsEl = document.fullscreenElement;
    if (fsEl && (fsEl === el || el.contains(fsEl))) {
      setPseudoFullscreen(false);
      document.exitFullscreen?.().catch(() => {});
      return;
    }
    if (pseudoFullscreen) {
      setPseudoFullscreen(false);
      return;
    }
    if (typeof el.requestFullscreen !== 'function' || document.fullscreenEnabled === false) {
      setPseudoFullscreen(true);
      return;
    }
    let settled = false;
    const clearTimer = () => {
      if (fsFallbackTimerRef.current !== null) {
        window.clearTimeout(fsFallbackTimerRef.current);
        fsFallbackTimerRef.current = null;
      }
    };
    fsFallbackTimerRef.current = window.setTimeout(() => {
      fsFallbackTimerRef.current = null;
      if (settled) return;
      settled = true;
      const currentFs = document.fullscreenElement;
      if (!currentFs || (currentFs !== el && !el.contains(currentFs))) {
        setPseudoFullscreen(true);
      }
    }, 150);
    Promise.resolve(el.requestFullscreen())
      .then(() => {
        if (settled) return;
        settled = true;
        clearTimer();
        const currentFs = document.fullscreenElement;
        if (!currentFs || (currentFs !== el && !el.contains(currentFs))) {
          setPseudoFullscreen(true);
        }
      })
      .catch(() => {
        if (settled) return;
        settled = true;
        clearTimer();
        setPseudoFullscreen(true);
      });
  };

  return (
    <div
      ref={hostRef}
      className={`stack fullscreen-host ${pseudoFullscreen ? 'fullscreen-pseudo' : ''}`}
      style={{ gap: '0.65rem' }}
    >
      <div className="card row-between" style={{ padding: '0.65rem 0.85rem', gap: '0.5rem' }}>
        <div className="row" style={{ gap: '0.45rem' }}>
          <button
            type="button"
            className={`btn btn-sm ${trayOpen ? 'btn-primary' : ''}`}
            onClick={() => setTrayOpen((v) => !v)}
          >
            <FolderOpen size={14} />
            Стопка ({totalUnplacedCount})
            {unplacedNewCount > 0 && (
              <span className="badge" style={{ marginLeft: '0.15rem' }}>
                +{unplacedNewCount}
              </span>
            )}
          </button>

          {allowBoardEdit && (
            <>
              <button
                type="button"
                className={`btn btn-sm ${tool === 'move' ? 'btn-primary' : ''}`}
                onClick={() => {
                  setTool('move');
                  setLinkFromKey(null);
                }}
              >
                <MousePointer size={14} />
                Перемещение
              </button>
              <button
                type="button"
                className={`btn btn-sm ${tool === 'link' ? 'btn-primary' : ''}`}
                onClick={() => setTool('link')}
              >
                <Link2 size={14} />
                Нить
              </button>
              <div className="row" style={{ gap: '0.28rem' }} title="Цвет новой нити">
                {LINK_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`Цвет нити: ${c.label}`}
                    title={c.label}
                    className={`board-color-dot ${activeLinkColor === c.id ? 'selected' : ''}`}
                    style={{ background: c.hex }}
                    onClick={() => setActiveLinkColor(c.id)}
                  />
                ))}
              </div>
              <button type="button" className="btn btn-sm" onClick={handleCreateSticky}>
                <StickyNote size={14} />+ Стикер
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={totalUnplacedCount === 0}
                onClick={handleAutoLayoutUnplaced}
              >
                <LayoutGrid size={14} />
                Разложить из стопки
              </button>
            </>
          )}
        </div>

        <div className="row" style={{ gap: '0.35rem' }}>
          <button type="button" className="btn btn-sm" onClick={handleFitView} title="Уместить всё">
            <Maximize size={14} />
            Уместить всё
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setZoom((z) => clampZoom(z - 0.15))}
            aria-label="Уменьшить масштаб доски"
          >
            <ZoomOut size={14} />
          </button>
          <span className="badge">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setZoom((z) => clampZoom(z + 0.15))}
            aria-label="Увеличить масштаб доски"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            className={`btn btn-sm ${loupe.active ? 'btn-primary' : ''}`}
            onClick={loupe.toggle}
            title="Быстрая оптическая лупа при наведении на лист"
          >
            <Search size={14} />
            Лупа
          </button>
          <button type="button" className="btn btn-sm" onClick={handleFullscreen}>
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            {isFullscreen ? 'Свернуть' : 'Во весь экран'}
          </button>
          {onSpotlightBoard && (
            <button type="button" className="btn btn-sm" onClick={onSpotlightBoard}>
              <ExternalLink size={14} />
              На ТВ
            </button>
          )}
          {allowBoardEdit && (board.nodes.length > 0 || board.notes.length > 0) && (
            confirmClear ? (
              <div className="row" style={{ gap: '0.25rem' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => {
                    onClearBoard();
                    setConfirmClear(false);
                    setLinkFromKey(null);
                    setSelectedLinkId(null);
                  }}
                >
                  Точно очистить?
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setConfirmClear(false)}>
                  Отмена
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setConfirmClear(true)}
                title="Снять все карточки и нити с доски"
              >
                <Trash2 size={14} />
                Очистить
              </button>
            )
          )}
        </div>
      </div>

      {linkFromKey && (
        <div className="spotlight-banner" style={{ padding: '0.45rem 0.75rem' }}>
          <span style={{ fontSize: '0.86rem' }}>
            Режим связывания: нажмите на булавку другой карточки или стикера, чтобы протянуть нить (Esc — отмена).
          </span>
          <button type="button" className="btn btn-sm" onClick={() => setLinkFromKey(null)}>
            Отменить
          </button>
        </div>
      )}

      <div className="board-shell">
        {trayOpen && (
          <aside className="board-tray" aria-label="Стопка неразмещённых материалов">
            <div className="row-between">
              <strong style={{ fontSize: '0.9rem' }}>Стопка материалов</strong>
              <span className="badge">{totalUnplacedCount}</span>
            </div>
            {allowBoardEdit && (
              <span className="muted" style={{ fontSize: '0.76rem' }}>
                Перетащите на доску или нажмите
              </span>
            )}

            {unplacedEvidence.length === 0 && unplacedSuspects.length === 0 ? (
              <p className="muted" style={{ fontSize: '0.82rem' }}>
                Все открытые улики и фигуранты уже закреплены на доске.
              </p>
            ) : (
              <>
                {unplacedSuspects.length > 0 && (
                  <div className="stack" style={{ gap: '0.35rem' }}>
                    <span className="field-label">Фигуранты ({unplacedSuspects.length})</span>
                    {unplacedSuspects.map((s) => (
                      <div
                        key={s.id}
                        role="button"
                        tabIndex={0}
                        className={`board-tray-item ${allowBoardEdit ? '' : 'readonly'}`}
                        onPointerDown={(e) =>
                          startTrayPointerDown(
                            { kind: 'suspect', refId: s.id, badge: s.id, title: s.name },
                            e
                          )
                        }
                        onClick={() => {
                          if (suppressTrayClickRef.current) {
                            suppressTrayClickRef.current = false;
                            return;
                          }
                          if (!allowBoardEdit) {
                            onOpenSuspectPortrait(s.id);
                          } else {
                            pinItemAt('suspect', s.id);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (!allowBoardEdit) {
                              onOpenSuspectPortrait(s.id);
                            } else {
                              pinItemAt('suspect', s.id);
                            }
                          }
                        }}
                      >
                        <MiniSuspectThumb storageKey={playerView.storageKey} suspect={s} compact />
                        <div className="stack" style={{ gap: '0.1rem', minWidth: 0, flex: 1 }}>
                          <span className="badge badge-accent" style={{ alignSelf: 'flex-start' }}>
                            {s.id}
                          </span>
                          <strong style={{ fontSize: '0.84rem' }}>{s.name}</strong>
                        </div>
                        {allowBoardEdit && <Pin size={14} />}
                      </div>
                    ))}
                  </div>
                )}

                {unplacedEvidence.length > 0 && (
                  <div className="stack" style={{ gap: '0.35rem' }}>
                    <span className="field-label">Улики ({unplacedEvidence.length})</span>
                    {unplacedEvidence.map((ev) => (
                      <div
                        key={ev.id}
                        role="button"
                        tabIndex={0}
                        className={`board-tray-item ${allowBoardEdit ? '' : 'readonly'}`}
                        onPointerDown={(e) =>
                          startTrayPointerDown(
                            { kind: 'evidence', refId: ev.id, badge: ev.id, title: ev.title },
                            e
                          )
                        }
                        onClick={() => {
                          if (suppressTrayClickRef.current) {
                            suppressTrayClickRef.current = false;
                            return;
                          }
                          if (!allowBoardEdit) {
                            onOpenEvidence(ev.id);
                          } else {
                            pinItemAt('evidence', ev.id);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (!allowBoardEdit) {
                              onOpenEvidence(ev.id);
                            } else {
                              pinItemAt('evidence', ev.id);
                            }
                          }
                        }}
                      >
                        <MiniEvidenceThumb storageKey={playerView.storageKey} evidence={ev} compact />
                        <div className="stack" style={{ gap: '0.12rem', minWidth: 0, flex: 1 }}>
                          <div className="row" style={{ gap: '0.25rem' }}>
                            <span className="badge badge-accent">{ev.id}</span>
                            {ev.isNew && <span className="badge">НОВОЕ</span>}
                          </div>
                          <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{ev.title}</span>
                        </div>
                        {allowBoardEdit && <Pin size={14} />}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </aside>
        )}

        <div
          ref={viewportRef}
          className={`board-viewport ${trayGhost?.overViewport ? 'drop-active' : ''}`}
          onPointerDown={handleViewportPointerDown}
          onPointerMove={(e) => {
            handleViewportPointerMove(e);
            loupe.handlePointerMove(e);
          }}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerUp}
          onPointerLeave={loupe.handlePointerLeave}
        >
          {board.nodes.length === 0 && board.notes.length === 0 && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
                padding: '1.5rem',
                zIndex: 2
              }}
            >
              <div
                className="card stack"
                style={{ maxWidth: 420, textAlign: 'center', pointerEvents: 'auto' }}
              >
                <h4>Доска связей пока пуста</h4>
                <p className="muted" style={{ fontSize: '0.88rem' }}>
                  Нажмите на карточки в «Стопке» слева, перетащите их на доску или используйте «Разложить из стопки», чтобы закрепить улики и протянуть между ними цветные нити.
                </p>
              </div>
            </div>
          )}

          <div
            className="board-canvas"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            <svg
              className="board-svg-layer"
              viewBox={`0 0 ${BOARD_CANVAS_WIDTH} ${BOARD_CANVAS_HEIGHT}`}
            >
              {board.links.map((link) => {
                const p1 = anchorMap.get(link.fromKey);
                const p2 = anchorMap.get(link.toKey);
                if (!p1 || !p2) return null;
                const mx = (p1.x + p2.x) / 2;
                const my = (p1.y + p2.y) / 2;
                const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
                const cy = my + Math.min(68, Math.max(12, dist * 0.14));
                const d = `M ${p1.x} ${p1.y} Q ${mx} ${cy} ${p2.x} ${p2.y}`;
                const strokeColor = getLinkColorHex(link.color);
                const isSelected = selectedLinkId === link.id;
                return (
                  <g key={link.id}>
                    <path
                      d={d}
                      fill="none"
                      stroke="rgba(0,0,0,0.34)"
                      strokeWidth={isSelected ? 6 : 4}
                      transform="translate(0, 3)"
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 4 : 2.6}
                      strokeLinecap="round"
                    />
                    {allowBoardEdit && (
                      <path
                        d={d}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={18}
                        className="board-link-hit"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLinkId(link.id);
                        }}
                      />
                    )}
                  </g>
                );
              })}

              {linkFromKey && pointerWorld && anchorMap.get(linkFromKey) && (() => {
                const start = anchorMap.get(linkFromKey)!;
                const mx = (start.x + pointerWorld.x) / 2;
                const cy = (start.y + pointerWorld.y) / 2 + 28;
                return (
                  <path
                    d={`M ${start.x} ${start.y} Q ${mx} ${cy} ${pointerWorld.x} ${pointerWorld.y}`}
                    fill="none"
                    stroke={getLinkColorHex(activeLinkColor)}
                    strokeWidth={2.5}
                    strokeDasharray="6 5"
                  />
                );
              })()}
            </svg>

            {board.links.map((link) => {
              const p1 = anchorMap.get(link.fromKey);
              const p2 = anchorMap.get(link.toKey);
              if (!p1 || !p2 || !link.label) return null;
              const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
              const cy = (p1.y + p2.y) / 2 + Math.min(68, Math.max(12, dist * 0.14));
              const pillX = (p1.x + p2.x) / 2;
              const pillY = 0.25 * p1.y + 0.5 * cy + 0.25 * p2.y;
              return (
                <button
                  key={`lbl-${link.id}`}
                  type="button"
                  className="board-link-pill"
                  style={{ left: pillX, top: pillY, color: getLinkColorHex(link.color) }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (allowBoardEdit) setSelectedLinkId(link.id);
                  }}
                >
                  {link.label}
                </button>
              );
            })}

            {board.nodes.map((node) => {
              const pos = getItemPos(node.key, node.x, node.y);
              const isLinkSource = linkFromKey === node.key;

              if (node.kind === 'evidence') {
                const ev = evidenceById.get(node.refId);
                if (!ev) return null;
                const hasImageSheet = canPreviewImage(ev.media_type, ev.media_src);
                const sheetVariantClass = hasImageSheet
                  ? `board-sheet-${ev.media_type}`
                  : ev.media_type === 'audio'
                    ? 'board-sheet-audio'
                    : 'board-sheet-paper';

                return (
                  <div
                    key={node.key}
                    className={`board-sheet ${sheetVariantClass} ${isLinkSource ? 'link-source' : ''}`}
                    style={{
                      transform: `translate(${pos.x}px, ${pos.y}px) rotate(${node.rotation}deg)`,
                      zIndex: node.zIndex
                    }}
                    onPointerDown={(e) => handleItemPointerDown(node.key, pos.x, pos.y, e)}
                    onPointerMove={handleItemPointerMove}
                    onPointerUp={handleItemPointerUp}
                    onPointerCancel={handleItemPointerUp}
                    onDoubleClick={() => openEvidenceFromBoard(ev.id)}
                  >
                    <button
                      type="button"
                      className={`board-pin ${isLinkSource ? 'active' : ''}`}
                      title={!allowBoardEdit ? 'Закреплено на доске' : 'Протянуть нить от этой булавки'}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePinOrCardLink(node.key);
                      }}
                    />

                    <span className="board-corner-tag">
                      {ev.id}
                      {ev.isNew ? ' •' : ''}
                    </span>

                    {ev.tags.slice(0, 1).map((t) => (
                      <span
                        key={t}
                        className="board-stamp-overlay"
                        style={{ color: STAMP_META[t].colorVar }}
                      >
                        {STAMP_META[t].short}
                      </span>
                    ))}

                    {hasImageSheet ? (
                      <MiniEvidenceThumb storageKey={playerView.storageKey} evidence={ev} />
                    ) : ev.media_type === 'audio' ? (
                      <div className="stack" style={{ gap: '0.35rem', paddingTop: '0.25rem' }}>
                        <div className="row" style={{ gap: '0.4rem', color: 'var(--accent)' }}>
                          <Volume2 size={16} />
                          <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase' }}>
                            Фонограмма
                          </span>
                        </div>
                        <strong style={{ fontSize: '0.84rem', lineHeight: 1.25 }}>{ev.title}</strong>
                        <p
                          className="muted"
                          style={{
                            fontSize: '0.75rem',
                            lineHeight: 1.35,
                            margin: 0,
                            display: '-webkit-box',
                            WebkitLineClamp: 3,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden'
                          }}
                        >
                          {ev.content}
                        </p>
                      </div>
                    ) : (
                      <div className="stack" style={{ gap: '0.35rem', paddingTop: '0.25rem' }}>
                        <strong style={{ fontSize: '0.84rem', lineHeight: 1.25 }}>{ev.title}</strong>
                        <p
                          className="muted"
                          style={{
                            fontSize: '0.76rem',
                            lineHeight: 1.38,
                            margin: 0,
                            display: '-webkit-box',
                            WebkitLineClamp: 5,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden'
                          }}
                        >
                          {ev.content}
                        </p>
                      </div>
                    )}

                    <div className="board-hover-bar" onPointerDown={(e) => e.stopPropagation()}>
                      <span className="board-hover-title" title={ev.title}>
                        {ev.title}
                      </span>
                      <div className="board-hover-actions">
                        {allowTagToggle &&
                          (['important', 'checked', 'red_herring'] as PlayerTag[]).map((tag) => {
                            const active = ev.tags.includes(tag);
                            return (
                              <button
                                key={tag}
                                type="button"
                                aria-pressed={active}
                                className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                                style={{ padding: '0.12rem 0.34rem', fontSize: '0.68rem' }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleTag(ev.id, tag);
                                }}
                                title={STAMP_META[tag].short}
                              >
                                {tag === 'important' ? '!' : tag === 'checked' ? '✓' : '×'}
                              </button>
                            );
                          })}
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '0.12rem 0.34rem', marginLeft: 'auto' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            openEvidenceFromBoard(ev.id);
                          }}
                          title="Открыть полностью"
                        >
                          <ExternalLink size={12} />
                        </button>
                        {allowBoardEdit && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '0.12rem 0.34rem' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUnpinNode(node.key);
                            }}
                            title="Убрать обратно в стопку"
                          >
                            <PinOff size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              const suspect = suspectById.get(node.refId);
              if (!suspect) return null;
              return (
                <div
                  key={node.key}
                  className={`board-sheet board-sheet-suspect ${isLinkSource ? 'link-source' : ''}`}
                  style={{
                    transform: `translate(${pos.x}px, ${pos.y}px) rotate(${node.rotation}deg)`,
                    zIndex: node.zIndex
                  }}
                  onPointerDown={(e) => handleItemPointerDown(node.key, pos.x, pos.y, e)}
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={handleItemPointerUp}
                  onPointerCancel={handleItemPointerUp}
                  onDoubleClick={() => openSuspectFromBoard(suspect.id)}
                >
                  <button
                    type="button"
                    className={`board-pin ${isLinkSource ? 'active' : ''}`}
                    title={!allowBoardEdit ? 'Закреплено на доске' : 'Протянуть нить от этой булавки'}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePinOrCardLink(node.key);
                    }}
                  />
                  <span className="board-corner-tag">{suspect.id}</span>
                  <MiniSuspectThumb storageKey={playerView.storageKey} suspect={suspect} />
                  <strong className="board-suspect-caption" title={suspect.name}>
                    {suspect.name}
                  </strong>
                  <div className="board-hover-bar" onPointerDown={(e) => e.stopPropagation()}>
                    <span className="board-hover-title" title={suspect.role}>
                      {suspect.role}
                    </span>
                    <div className="board-hover-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '0.12rem 0.34rem', marginLeft: 'auto' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          openSuspectFromBoard(suspect.id);
                        }}
                        title="Портрет и досье"
                      >
                        <Maximize2 size={12} />
                      </button>
                      {allowBoardEdit && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '0.12rem 0.34rem' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUnpinNode(node.key);
                          }}
                          title="Убрать в стопку"
                        >
                          <PinOff size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {board.notes.map((note) => {
              const nKey = `note:${note.id}`;
              const pos = getItemPos(nKey, note.x, note.y);
              const isLinkSource = linkFromKey === nKey;
              const currentText = noteDrafts[note.id] ?? note.text;
              return (
                <div
                  key={note.id}
                  className={`board-note board-note-${note.color} ${isLinkSource ? 'link-source' : ''}`}
                  style={{
                    transform: `translate(${pos.x}px, ${pos.y}px) rotate(${note.rotation}deg)`,
                    zIndex: note.zIndex
                  }}
                  onPointerDown={(e) => handleItemPointerDown(nKey, pos.x, pos.y, e)}
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={handleItemPointerUp}
                  onPointerCancel={handleItemPointerUp}
                >
                  <button
                    type="button"
                    className={`board-pin ${isLinkSource ? 'active' : ''}`}
                    title={!allowBoardEdit ? 'Стикер на доске' : 'Протянуть нить от стикера'}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePinOrCardLink(nKey);
                    }}
                  />

                  <div className="row-between" style={{ gap: '0.25rem' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, opacity: 0.78 }}>
                      {note.author ? `От: ${note.author}` : 'Стикер'}
                    </span>
                    {allowBoardEdit && (
                      <div className="row" style={{ gap: '0.2rem' }} onPointerDown={(e) => e.stopPropagation()}>
                        {NOTE_COLORS.map((nc) => (
                          <button
                            key={nc.id}
                            type="button"
                            aria-label={`Цвет стикера: ${nc.label}`}
                            onClick={() => handleChangeNoteColor(note.id, nc.id)}
                            style={{
                              width: 11,
                              height: 11,
                              borderRadius: '50%',
                              border:
                                note.color === nc.id
                                  ? '1.5px solid #231b12'
                                  : '1px solid rgba(0,0,0,0.28)',
                              background: nc.hex,
                              padding: 0,
                              cursor: 'pointer'
                            }}
                          />
                        ))}
                        <button
                          type="button"
                          aria-label="Удалить стикер"
                          onClick={() => handleDeleteNote(note.id)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#231b12',
                            padding: 0,
                            cursor: 'pointer'
                          }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    )}
                  </div>

                  <textarea
                    value={currentText}
                    disabled={!allowBoardEdit}
                    maxLength={180}
                    placeholder="Заметка..."
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [note.id]: e.target.value }))
                    }
                    onBlur={() => handleCommitNoteText(note)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        e.currentTarget.blur();
                      }
                    }}
                  />
                </div>
              );
            })}
          </div>

          {allowBoardEdit && selectedLink && (
            <div
              className="board-link-editor"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <span className="field-label" style={{ margin: 0 }}>
                Нить:
              </span>
              <input
                type="text"
                className="input"
                style={{ width: 200, padding: '0.28rem 0.55rem' }}
                maxLength={40}
                value={selectedLink.label}
                placeholder="Подпись (напр. «лжёт о 22:18»)"
                onChange={(e) => {
                  const label = e.target.value.slice(0, 40);
                  onUpdateBoard({
                    ...board,
                    links: board.links.map((l) =>
                      l.id === selectedLink.id ? { ...l, label } : l
                    )
                  });
                }}
              />
              {LINK_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`board-color-dot ${selectedLink.color === c.id ? 'selected' : ''}`}
                  style={{ background: c.hex }}
                  title={c.label}
                  onClick={() =>
                    onUpdateBoard({
                      ...board,
                      links: board.links.map((l) =>
                        l.id === selectedLink.id ? { ...l, color: c.id } : l
                      )
                    })
                  }
                />
              ))}
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  onUpdateBoard({
                    ...board,
                    links: board.links.filter((l) => l.id !== selectedLink.id)
                  });
                  setSelectedLinkId(null);
                }}
              >
                <Trash2 size={13} />
                Удалить
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setSelectedLinkId(null)}>
                <X size={13} />
              </button>
            </div>
          )}
        </div>
      </div>

      {trayGhost && (
        <div
          className="board-drag-ghost"
          style={{ left: trayGhost.clientX, top: trayGhost.clientY }}
        >
          <span className="badge badge-accent" style={{ alignSelf: 'flex-start' }}>
            {trayGhost.badge}
          </span>
          <strong style={{ fontSize: '0.84rem', lineHeight: 1.25 }}>{trayGhost.title}</strong>
          <span className="muted" style={{ fontSize: '0.72rem' }}>
            {trayGhost.overViewport ? 'Отпустите, чтобы закрепить' : 'Перетащите на доску'}
          </span>
        </div>
      )}
      <LoupeLens state={loupe.state} />
    </div>
  );
};
