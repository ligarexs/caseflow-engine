import { useEffect, useState } from 'react';
import { getAssetBlob } from '../engine/storage';

export interface AssetUrlState {
  url: string | null;
  loading: boolean;
}

export function resolveLanAssetUrl(storageKey: string, relativePath: string): string | null {
  if (!storageKey.startsWith('lan:')) return null;
  const roomId = storageKey.slice(4);
  if (!roomId) return null;
  const encodedPath = relativePath
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `/api/lan/rooms/${encodeURIComponent(roomId)}/assets/${encodedPath}`;
}

export function useAssetUrl(
  storageKey: string | null | undefined,
  relativePath: string | null | undefined
): AssetUrlState {
  const lanUrl =
    storageKey && relativePath ? resolveLanAssetUrl(storageKey, relativePath) : null;

  const [state, setState] = useState<AssetUrlState>(() =>
    lanUrl
      ? { url: lanUrl, loading: false }
      : { url: null, loading: Boolean(storageKey && relativePath) }
  );

  useEffect(() => {
    if (!storageKey || !relativePath) {
      setState({ url: null, loading: false });
      return;
    }

    if (lanUrl) {
      setState({ url: lanUrl, loading: false });
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setState({ url: null, loading: true });

    void getAssetBlob(storageKey, relativePath)
      .then((blob) => {
        if (cancelled) {
          return;
        }
        if (!blob) {
          setState({ url: null, loading: false });
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl, loading: false });
      })
      .catch(() => {
        if (!cancelled) {
          setState({ url: null, loading: false });
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [storageKey, relativePath]);

  return state;
}
