import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PinModal } from '../components/common/PinModal';
import { GmDashboard } from '../components/gm/GmDashboard';
import { PlayerView } from '../components/hq/PlayerView';
import { LanShareModal } from '../components/lan/LanShareModal';
import {
  authenticateLanGm,
  clearStoredGmToken,
  clearStoredHostToken,
  closeLanRoom,
  dispatchLanAction,
  fetchLanHostState,
  getStoredGmToken,
  getStoredHostToken,
  setStoredGmToken,
  setLanSpotlight,
  subscribeLanEvents,
  updateLanRoomSettings
} from '../engine/lanClient';
import { triggerBlobDownload } from '../engine/packageIO';
import { projectPlayerView } from '../engine/projection';
import { applyEngineAction } from '../engine/stateMachine';
import { saveSession } from '../engine/storage';
import { resolveThemePreset, sanitizeThemeTokens } from '../engine/themes';
import { buildHashUrl, type AppRoute } from '../hooks/useHashRoute';
import type { CaseScenario, ThemePresetId } from '../types/case';
import type {
  EngineAction,
  LanPresence,
  SaveGameFile,
  SessionState,
  SpotlightItem
} from '../types/session';

export interface LanHostPageProps {
  roomId: string;
  textScale: number;
  onChangeTextScale: (scale: number) => void;
  onApplyTheme: (theme: ThemePresetId, tokens?: Record<string, string>) => void;
  onNavigate: (route: AppRoute) => void;
}

const DEFAULT_PRESENCE: LanPresence = { host: 1, tv: 0, players: 0, gm: 0 };

export const LanHostPage: React.FC<LanHostPageProps> = ({
  roomId,
  textScale,
  onChangeTextScale,
  onApplyTheme,
  onNavigate
}) => {
  const hostToken = getStoredHostToken(roomId);
  const [scenario, setScenario] = useState<CaseScenario | null>(null);
  const [session, setSession] = useState<SessionState | null>(null);
  const [spotlight, setSpotlight] = useState<SpotlightItem | null>(null);
  const [allowPlayerSpotlight, setAllowPlayerSpotlight] = useState<boolean>(true);
  const [presence, setPresence] = useState<LanPresence>(DEFAULT_PRESENCE);
  const [connectionState, setConnectionState] = useState<'connected' | 'reconnecting'>('connected');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState<boolean>(() => {
    try {
      const flag = window.sessionStorage.getItem(`caseflow:lan-auto-share:${roomId}`);
      if (flag) {
        window.sessionStorage.removeItem(`caseflow:lan-auto-share:${roomId}`);
        return true;
      }
    } catch {
      // Ignore storage errors
    }
    return false;
  });
  const [boardViewMode, setBoardViewMode] = useState<'archive' | 'board'>('archive');
  const [gmPinPrompt, setGmPinPrompt] = useState(false);
  const [gmOverlayOpen, setGmOverlayOpen] = useState(false);
  const [localNotesDraft, setLocalNotesDraft] = useState<string | null>(null);

  const notesTimerRef = useRef<number | null>(null);
  const prevStatusRef = useRef<SessionState['status'] | null>(null);

  const loadSnapshot = useCallback(async () => {
    if (!hostToken) {
      setLoadError('Не найден токен хоста для этой комнаты LAN.');
      setLoading(false);
      return;
    }
    try {
      const data = await fetchLanHostState(roomId, hostToken);
      setScenario(data.scenario);
      setSession(data.session);
      setSpotlight(data.spotlight);
      if (typeof data.allowPlayerSpotlight === 'boolean') {
        setAllowPlayerSpotlight(data.allowPlayerSpotlight);
      }
      setPresence(data.presence);
      setLoadError(null);
      onApplyTheme(
        resolveThemePreset(data.scenario.passport.visual_theme),
        sanitizeThemeTokens(data.scenario.passport.theme_tokens)
      );
      void saveSession(data.session);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Не удалось подключиться к LAN-комнате.');
    } finally {
      setLoading(false);
    }
  }, [roomId, hostToken, onApplyTheme]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    if (!hostToken) return;
    const unsubscribe = subscribeLanEvents(
      { roomId, role: 'host', token: hostToken },
      {
        onSync: (payload) => {
          if (payload.session) {
            setSession((prev) => {
              if (prev && payload.session!.revision < prev.revision) return prev;
              void saveSession(payload.session!);
              return payload.session!;
            });
          }
          setSpotlight(payload.spotlight);
          if (typeof payload.allowPlayerSpotlight === 'boolean') {
            setAllowPlayerSpotlight(payload.allowPlayerSpotlight);
          }
          setPresence(payload.presence);
        },
        onPresence: (nextPresence) => setPresence(nextPresence),
        onConnectionChange: (st) => setConnectionState(st),
        onRoomClosed: () => {
          setLoadError('LAN-комната была завершена.');
        }
      }
    );

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadSnapshot();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [roomId, hostToken, loadSnapshot]);

  useEffect(() => {
    return () => {
      if (notesTimerRef.current) {
        window.clearTimeout(notesTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const prevStatus = prevStatusRef.current;
    const nextStatus = session?.status ?? null;
    if (prevStatus === 'briefing' && nextStatus === 'active') {
      setShareOpen(false);
    }
    prevStatusRef.current = nextStatus;
  }, [session?.status]);

  const handleDispatch = useCallback(
    (action: EngineAction): boolean => {
      if (!hostToken || !session) return false;

      if (action.type === 'SET_TEAM_NOTES') {
        setLocalNotesDraft(action.notes);
        if (notesTimerRef.current) {
          window.clearTimeout(notesTimerRef.current);
        }
        notesTimerRef.current = window.setTimeout(() => {
          void dispatchLanAction(roomId, hostToken, action).then((res) => {
            if (res.session) {
              setSession(res.session);
              setLocalNotesDraft(null);
            }
          });
        }, 220);
        return true;
      }

      if (action.type === 'START_GAME' || !action.type.startsWith('GM_')) {
        const accepted =
          action.type === 'SUBMIT_ACCESS_CODE' && scenario
            ? applyEngineAction(scenario, session, action).openedEvidenceIds.length >
              session.openedEvidenceIds.length
            : true;
        void dispatchLanAction(roomId, hostToken, action).then((res) => {
          if (res.session) {
            setSession(res.session);
            void saveSession(res.session);
          }
        });
        return accepted;
      }
      return false;
    },
    [roomId, hostToken, session, scenario]
  );

  const handleGmAction = useCallback(
    (action: EngineAction) => {
      const gmToken = getStoredGmToken(roomId);
      if (!gmToken) return;
      void dispatchLanAction(roomId, gmToken, action).then((res) => {
        if (res.session) {
          setSession(res.session);
          void saveSession(res.session);
        }
      });
    },
    [roomId]
  );

  const playerView = useMemo(() => {
    if (!scenario || !session) return null;
    const projected = projectPlayerView(scenario, session);
    return {
      ...projected,
      storageKey: `lan:${roomId}`,
      teamNotes: localNotesDraft ?? projected.teamNotes
    };
  }, [scenario, session, roomId, localNotesDraft]);

  const handleExportSave = () => {
    if (!session) return;
    const saveFile: SaveGameFile = {
      format: 'caseflow_save_v1',
      exportedAt: Date.now(),
      session
    };
    const blob = new Blob([JSON.stringify(saveFile, null, 2)], {
      type: 'application/json;charset=utf-8'
    });
    triggerBlobDownload(blob, `${session.caseId}-${session.sessionId}.savegame.json`);
  };

  const handleOpenGmTab = () => {
    const url = `${window.location.pathname}${window.location.search}${buildHashUrl({
      page: 'lan-gm',
      roomId
    })}`;
    window.open(url, '_blank', 'noopener');
  };

  const handleOpenGmOverlay = async () => {
    if (!session) return;
    const existingGmToken = getStoredGmToken(roomId);
    if (existingGmToken) {
      setGmOverlayOpen(true);
      return;
    }
    setGmPinPrompt(true);
  };

  const handleStopSharing = async () => {
    const targetSessionId = session?.sessionId;
    if (hostToken) {
      await closeLanRoom(roomId, hostToken).catch(() => {});
      clearStoredHostToken(roomId);
    }
    clearStoredGmToken(roomId);
    setShareOpen(false);
    if (targetSessionId) {
      onNavigate({ page: 'play', sessionId: targetSessionId });
    } else {
      onNavigate({ page: 'home' });
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ padding: '3rem', textAlign: 'center' }}>
        <p>Запуск штаба в локальной сети…</p>
      </div>
    );
  }

  if (loadError || !scenario || !session || !playerView || !hostToken) {
    return (
      <div className="container stack" style={{ padding: '3rem', alignItems: 'center' }}>
        <div className="card stack" style={{ maxWidth: 520, textAlign: 'center' }}>
          <h2>LAN-сессия недоступна</h2>
          <p className="muted">{loadError ?? 'Комната была закрыта или токен хоста отсутствует.'}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate({ page: 'home' })}
          >
            Вернуться в главное меню
          </button>
        </div>
      </div>
    );
  }

  if (gmOverlayOpen) {
    const gmToken = getStoredGmToken(roomId);
    return (
      <GmDashboard
        scenario={scenario}
        session={session}
        channelMode="lan"
        lanPresence={presence}
        activeSpotlight={spotlight}
        allowPlayerSpotlight={allowPlayerSpotlight}
        onTogglePlayerSpotlight={
          gmToken
            ? (allow) => {
                setAllowPlayerSpotlight(allow);
                void updateLanRoomSettings(roomId, gmToken, { allowPlayerSpotlight: allow });
              }
            : undefined
        }
        onSpotlight={
          gmToken
            ? (item) => {
                void setLanSpotlight(roomId, gmToken, item);
              }
            : undefined
        }
        onAction={handleGmAction}
        onCloseOverlay={() => setGmOverlayOpen(false)}
      />
    );
  }

  const totalDevices = presence.tv + presence.players + presence.gm;

  return (
    <>
      <PlayerView
        playerView={playerView}
        textScale={textScale}
        onChangeTextScale={onChangeTextScale}
        onDispatch={handleDispatch}
        onExportSave={handleExportSave}
        onOpenGmTab={handleOpenGmTab}
        onOpenGmOverlay={() => void handleOpenGmOverlay()}
        onBackHome={() => onNavigate({ page: 'home' })}
        lanLabel={`LAN · ${totalDevices}`}
        lanOnline={connectionState === 'connected'}
        onOpenLanModal={() => setShareOpen(true)}
        onSpotlight={(item) => {
          void setLanSpotlight(roomId, hostToken, item);
        }}
        activeSpotlight={
          spotlight && (spotlight.by === 'gm' || spotlight.by === 'player') ? spotlight : null
        }
        onDismissSpotlight={
          spotlight && (spotlight.by === 'gm' || spotlight.by === 'player')
            ? () => void setLanSpotlight(roomId, hostToken, null)
            : undefined
        }
        boardViewMode={boardViewMode}
        onBoardViewModeChange={setBoardViewMode}
      />

      {shareOpen && (
        <LanShareModal
          roomId={roomId}
          soloMode={session.soloMode}
          presence={presence}
          onClose={() => setShareOpen(false)}
          onStopSharing={() => void handleStopSharing()}
        />
      )}

      {gmPinPrompt && (
        <PinModal
          sessionId={session.sessionId}
          expectedPinHash={session.gmPinHash}
          onSuccess={(pin) => {
            void (async () => {
              try {
                const token = await authenticateLanGm(roomId, pin ?? '');
                setStoredGmToken(roomId, token);
                setGmPinPrompt(false);
                setGmOverlayOpen(true);
              } catch {
                setGmPinPrompt(false);
              }
            })();
          }}
          onCancel={() => setGmPinPrompt(false)}
        />
      )}
    </>
  );
};
