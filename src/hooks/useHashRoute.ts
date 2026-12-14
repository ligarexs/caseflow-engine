import { useCallback, useEffect, useState } from 'react';

export type AppRoute =
  | { page: 'home' }
  | { page: 'play'; sessionId: string }
  | { page: 'gm'; sessionId: string }
  | { page: 'builder'; draftId?: string }
  | { page: 'lan-host'; roomId: string }
  | { page: 'lan-tv'; roomId: string }
  | { page: 'lan-player'; roomId: string }
  | { page: 'lan-gm'; roomId: string };

export function parseHashRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#/, '').replace(/^\/+/, '');
  if (!cleaned) return { page: 'home' };

  const parts = cleaned.split('/').map((part) => decodeURIComponent(part));
  if (parts[0] === 'play' && parts[1]) {
    return { page: 'play', sessionId: parts[1] };
  }
  if (parts[0] === 'gm' && parts[1]) {
    return { page: 'gm', sessionId: parts[1] };
  }
  if (parts[0] === 'lan' && parts[2]) {
    if (parts[1] === 'host') return { page: 'lan-host', roomId: parts[2] };
    if (parts[1] === 'tv') return { page: 'lan-tv', roomId: parts[2] };
    if (parts[1] === 'player') return { page: 'lan-player', roomId: parts[2] };
    if (parts[1] === 'gm') return { page: 'lan-gm', roomId: parts[2] };
  }
  if (parts[0] === 'builder') {
    return parts[1] ? { page: 'builder', draftId: parts[1] } : { page: 'builder' };
  }
  return { page: 'home' };
}

export function buildHashUrl(route: AppRoute): string {
  switch (route.page) {
    case 'home':
      return '#/';
    case 'play':
      return `#/play/${encodeURIComponent(route.sessionId)}`;
    case 'gm':
      return `#/gm/${encodeURIComponent(route.sessionId)}`;
    case 'lan-host':
      return `#/lan/host/${encodeURIComponent(route.roomId)}`;
    case 'lan-tv':
      return `#/lan/tv/${encodeURIComponent(route.roomId)}`;
    case 'lan-player':
      return `#/lan/player/${encodeURIComponent(route.roomId)}`;
    case 'lan-gm':
      return `#/lan/gm/${encodeURIComponent(route.roomId)}`;
    case 'builder':
      return route.draftId
        ? `#/builder/${encodeURIComponent(route.draftId)}`
        : '#/builder';
  }
}

export function useHashRoute() {
  const [route, setRoute] = useState<AppRoute>(() =>
    parseHashRoute(typeof window !== 'undefined' ? window.location.hash : '')
  );

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((nextRoute: AppRoute) => {
    const target = buildHashUrl(nextRoute);
    if (window.location.hash === target) {
      setRoute(nextRoute);
    } else {
      window.location.hash = target;
    }
  }, []);

  return { route, navigate };
}
