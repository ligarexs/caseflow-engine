import React, { useCallback, useEffect, useState } from 'react';

export interface LoupeState {
  active: boolean;
  src: string;
  clientX: number;
  clientY: number;
  relX: number;
  relY: number;
  drawnWidth: number;
  drawnHeight: number;
}

const LENS_SIZE = 216;
const LENS_ZOOM = 2.6;

function resolveDrawnImageBox(img: HTMLImageElement, clientX: number, clientY: number) {
  if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) return null;
  const rect = img.getBoundingClientRect();
  if (rect.width < 12 || rect.height < 12) return null;

  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = rect.width / rect.height;
  let drawnWidth = rect.width;
  let drawnHeight = rect.height;
  let offsetX = 0;
  let offsetY = 0;

  if (Math.abs(imgRatio - boxRatio) > 0.01) {
    if (imgRatio > boxRatio) {
      drawnWidth = rect.width;
      drawnHeight = rect.width / imgRatio;
      offsetY = (rect.height - drawnHeight) / 2;
    } else {
      drawnHeight = rect.height;
      drawnWidth = rect.height * imgRatio;
      offsetX = (rect.width - drawnWidth) / 2;
    }
  }

  const relX = clientX - (rect.left + offsetX);
  const relY = clientY - (rect.top + offsetY);
  if (relX < -8 || relY < -8 || relX > drawnWidth + 8 || relY > drawnHeight + 8) {
    return null;
  }

  return {
    src: img.currentSrc || img.src,
    relX: Math.max(0, Math.min(drawnWidth, relX)),
    relY: Math.max(0, Math.min(drawnHeight, relY)),
    drawnWidth,
    drawnHeight
  };
}

export function useImageLoupe(
  customResolver?: (target: EventTarget | null, clientX: number, clientY: number) => HTMLImageElement | null
) {
  const [active, setActive] = useState(false);
  const [lens, setLens] = useState<Omit<LoupeState, 'active'> | null>(null);

  useEffect(() => {
    if (!active) {
      setLens(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActive(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);

  const toggle = useCallback(() => {
    setActive((prev) => !prev);
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!active) return;
      let img: HTMLImageElement | null = null;
      if (customResolver) {
        img = customResolver(e.target, e.clientX, e.clientY);
      } else if (e.target instanceof HTMLImageElement) {
        img = e.target;
      } else if (e.target instanceof HTMLElement) {
        img = e.target.closest('.media-stage')?.querySelector('img') ?? null;
      }

      if (!img) {
        setLens(null);
        return;
      }
      const box = resolveDrawnImageBox(img, e.clientX, e.clientY);
      if (!box) {
        setLens(null);
        return;
      }
      setLens({
        ...box,
        clientX: e.clientX,
        clientY: e.clientY
      });
    },
    [active, customResolver]
  );

  const handlePointerLeave = useCallback(() => {
    setLens(null);
  }, []);

  return {
    active,
    setActive,
    toggle,
    handlePointerMove,
    handlePointerLeave,
    state: lens ? { active, ...lens } : null
  };
}

export const LoupeLens: React.FC<{ state: LoupeState | null }> = ({ state }) => {
  if (!state || !state.active) return null;

  const half = LENS_SIZE / 2;
  const bgW = state.drawnWidth * LENS_ZOOM;
  const bgH = state.drawnHeight * LENS_ZOOM;
  const bgX = -(state.relX * LENS_ZOOM - half);
  const bgY = -(state.relY * LENS_ZOOM - half);

  return (
    <div
      className="loupe-lens"
      aria-hidden="true"
      style={{
        width: LENS_SIZE,
        height: LENS_SIZE,
        left: state.clientX - half,
        top: state.clientY - half,
        backgroundImage: `url("${state.src}")`,
        backgroundSize: `${bgW.toFixed(1)}px ${bgH.toFixed(1)}px`,
        backgroundPosition: `${bgX.toFixed(1)}px ${bgY.toFixed(1)}px`
      }}
    >
      <span className="loupe-badge">{LENS_ZOOM.toFixed(1)}×</span>
    </div>
  );
};
