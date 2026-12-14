import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PlayerView } from '../components/hq/PlayerView';
import {
  clearLanBoard,
  fetchLanPlayerState,
  sendLanStickyNote,
  subscribeLanEvents,
  toggleLanEvidenceTag,
  updateLanBoard
} from '../engine/lanClient';
import { resolveThemePreset, sanitizeThemeTokens } from '../engine/themes';
import type { AppRoute } from '../hooks/useHashRoute';
import type { ThemePresetId } from '../types/case';
import type { EngineAction, LanPresence, PlayerViewState, SpotlightItem } from '../types/session';

export interface LanTvPageProps {
  roomId: string;
  onApplyTheme: (theme: ThemePresetId, tokens?: Record<string, string>) => void;
  onNavigate: (route: AppRoute) => void;
}

export const LanTvPage: React.FC<LanTvPageProps> = ({ roomId, onApplyTheme, onNavigate }) => {
  const [playerView, setPlayerView] = useState<PlayerViewState | null>(null);
  const [spotlight, setSpotlight] = useState<SpotlightItem | null>(null);
  const [presence, setPresence] = useState<LanPresence | null>(null);
  const [connectionState, setConnectionState] = useState<'connected' | 'reconnecting'>('connected');
  const [boardViewMode, setBoardViewMode] = useState<'archive' | 'board'>('archive');
  const [dismissedSpotlightAt, setDismissedSpotlightAt] = useState<number>(0);
  const [tvTextScale, setTvTextScale] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('caseflow:tv-text-scale'));
      if ([90, 100, 115, 130, 145].includes(saved)) return saved;
    } catch {
      // Ignore storage access errors
    }
    return 130;
  });
  const [error, setError] = useState<string | null>(null);

  const initializedBoardAutoRef = useRef(false);

  useEffect(() => {
    const prevAttr = document.documentElement.getAttribute('data-display-scale');
    const prevFontSize = document.documentElement.style.fontSize;
    document.documentElement.style.fontSize = `${(16 * tvTextScale) / 100}px`;
    if (tvTextScale >= 120) {
      document.documentElement.setAttribute('data-display-scale', 'tv');
    } else {
      document.documentElement.removeAttribute('data-display-scale');
    }
    try {
      window.localStorage.setItem('caseflow:tv-text-scale', String(tvTextScale));
    } catch {
      // Ignore storage access errors
    }
    return () => {
      document.documentElement.style.fontSize = prevFontSize;
      if (prevAttr) {
        document.documentElement.setAttribute('data-display-scale', prevAttr);
      } else {
        document.documentElement.removeAttribute('data-display-scale');
      }
    };
  }, [tvTextScale]);

  const syncOnce = useCallback(async () => {
    try {
      const data = await fetchLanPlayerState(roomId);
      setPlayerView(data.playerView);
      setSpotlight(data.spotlight);
      setPresence(data.presence);
      setError(null);
      onApplyTheme(
        resolveThemePreset(data.playerView.visualTheme),
        sanitizeThemeTokens(data.playerView.themeTokens)
      );
      if (
        !initializedBoardAutoRef.current &&
        (data.playerView.investigationBoard.nodes.length > 0 ||
          data.playerView.investigationBoard.notes.length > 0)
      ) {
        initializedBoardAutoRef.current = true;
        setBoardViewMode('board');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Комната не найдена.');
    }
  }, [roomId, onApplyTheme]);

  useEffect(() => {
    void syncOnce();
  }, [syncOnce]);

  useEffect(() => {
    const unsubscribe = subscribeLanEvents(
      { roomId, role: 'tv' },
      {
        onSync: (payload) => {
          setPlayerView(payload.playerView);
          setSpotlight(payload.spotlight);
          setPresence(payload.presence);
          onApplyTheme(
            resolveThemePreset(payload.playerView.visualTheme),
            sanitizeThemeTokens(payload.playerView.themeTokens)
          );
          if (
            !initializedBoardAutoRef.current &&
            (payload.playerView.investigationBoard.nodes.length > 0 ||
              payload.playerView.investigationBoard.notes.length > 0)
          ) {
            initializedBoardAutoRef.current = true;
            setBoardViewMode('board');
          }
        },
        onPresence: (p) => setPresence(p),
        onConnectionChange: (st) => setConnectionState(st),
        onRoomClosed: () => setError('Ведущий/хост завершил LAN-трансляцию.')
      }
    );

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncOnce();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [roomId, syncOnce, onApplyTheme]);

  const handleDispatch = useCallback(
    (action: EngineAction): boolean => {
      if (action.type === 'TOGGLE_EVIDENCE_TAG') {
        setPlayerView((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            openEvidence: prev.openEvidence.map((ev) => {
              if (ev.id !== action.evidenceId) return ev;
              const exists = ev.tags.includes(action.tag);
              const nextTags: typeof ev.tags = exists ? [] : [action.tag];
              return { ...ev, tags: nextTags };
            })
          };
        });
        void toggleLanEvidenceTag(roomId, action.evidenceId, action.tag).catch(() =>
          void syncOnce()
        );
        return true;
      }

      if (action.type === 'UPDATE_INVESTIGATION_BOARD') {
        setPlayerView((prev) => (prev ? { ...prev, investigationBoard: action.board } : prev));
        void updateLanBoard(roomId, action.board).catch(() => void syncOnce());
        return true;
      }

      if (action.type === 'ADD_BOARD_STICKY_NOTE') {
        void sendLanStickyNote(roomId, {
          text: action.text,
          color: action.color,
          x: action.x,
          y: action.y
        }).catch(() => void syncOnce());
        return true;
      }

      if (action.type === 'CLEAR_INVESTIGATION_BOARD') {
        setPlayerView((prev) =>
          prev ? { ...prev, investigationBoard: { nodes: [], links: [], notes: [] } } : prev
        );
        void clearLanBoard(roomId).catch(() => void syncOnce());
        return true;
      }

      return false;
    },
    [roomId, syncOnce]
  );

  if (error) {
    return (
      <div className="container stack" style={{ padding: '3rem', alignItems: 'center' }}>
        <div className="card stack" style={{ maxWidth: 520, textAlign: 'center' }}>
          <h2>Экран ТВ отключён</h2>
          <p className="muted">{error}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate({ page: 'home' })}
          >
            В меню
          </button>
        </div>
      </div>
    );
  }

  if (!playerView) {
    return (
      <div className="container" style={{ padding: '3rem', textAlign: 'center' }}>
        <p>Подключение экрана ТВ к комнате {roomId}…</p>
      </div>
    );
  }

  const visibleSpotlight =
    spotlight && spotlight.setAt > dismissedSpotlightAt ? spotlight : null;
  const totalDevices = presence ? presence.host + presence.players + presence.gm : 1;

  return (
    <PlayerView
      playerView={playerView}
      textScale={tvTextScale}
      onChangeTextScale={setTvTextScale}
      onDispatch={handleDispatch}
      onExportSave={() => {}}
      onOpenGmTab={() => {}}
      onOpenGmOverlay={() => {}}
      onBackHome={() => onNavigate({ page: 'home' })}
      readOnly
      canToggleTags
      canEditBoard
      lanLabel={`ТВ · ${totalDevices}`}
      lanOnline={connectionState === 'connected'}
      activeSpotlight={visibleSpotlight}
      onDismissSpotlight={
        visibleSpotlight ? () => setDismissedSpotlightAt(visibleSpotlight.setAt) : undefined
      }
      boardViewMode={boardViewMode}
      onBoardViewModeChange={setBoardViewMode}
    />
  );
};
