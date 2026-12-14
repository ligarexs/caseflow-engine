import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PinModal } from '../components/common/PinModal';
import { GmDashboard } from '../components/gm/GmDashboard';
import { PlayerView } from '../components/hq/PlayerView';
import { checkLanHealth, createLanRoom, setStoredHostToken } from '../engine/lanClient';
import { triggerBlobDownload } from '../engine/packageIO';
import { projectPlayerView } from '../engine/projection';
import { applyEngineAction } from '../engine/stateMachine';
import { getAssetMap, loadPackage, loadSession, saveSession } from '../engine/storage';
import { createSessionChannel, type SessionChannel } from '../engine/sync';
import { resolveThemePreset, sanitizeThemeTokens } from '../engine/themes';
import { buildHashUrl, type AppRoute } from '../hooks/useHashRoute';
import type { ThemePresetId } from '../types/case';
import type { EngineAction, PackageRecord, SaveGameFile, SessionState } from '../types/session';

export interface PlayerPageProps {
  sessionId: string;
  textScale: number;
  onChangeTextScale: (scale: number) => void;
  onApplyTheme: (theme: ThemePresetId, tokens?: Record<string, string>) => void;
  onNavigate: (route: AppRoute) => void;
}

export const PlayerPage: React.FC<PlayerPageProps> = ({
  sessionId,
  textScale,
  onChangeTextScale,
  onApplyTheme,
  onNavigate
}) => {
  const [pkg, setPkg] = useState<PackageRecord | null>(null);
  const [session, setSession] = useState<SessionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [gmPinPrompt, setGmPinPrompt] = useState(false);
  const [gmOverlayOpen, setGmOverlayOpen] = useState(false);
  const [lanAvailable, setLanAvailable] = useState(false);

  const sessionRef = useRef<SessionState | null>(null);
  const pkgRef = useRef<PackageRecord | null>(null);
  const channelRef = useRef<SessionChannel | null>(null);

  useEffect(() => {
    void checkLanHealth().then((h) => setLanAvailable(h.available));
  }, []);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    pkgRef.current = pkg;
  }, [pkg]);

  useEffect(() => {
    let active = true;
    setLoading(true);

    void loadSession(sessionId).then(async (loadedSession) => {
      if (!active) return;
      if (!loadedSession) {
        setSession(null);
        setPkg(null);
        setLoading(false);
        return;
      }
      const loadedPkg = await loadPackage(loadedSession.storageKey);
      if (!active) return;
      setSession(loadedSession);
      setPkg(loadedPkg);
      if (loadedPkg) {
        onApplyTheme(
          resolveThemePreset(loadedPkg.scenario.passport.visual_theme),
          sanitizeThemeTokens(loadedPkg.scenario.passport.theme_tokens)
        );
      }
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [sessionId, onApplyTheme]);

  const dispatchAction = useCallback((action: EngineAction): boolean => {
    const currentPkg = pkgRef.current;
    const currentSession = sessionRef.current;
    if (!currentPkg || !currentSession) return false;

    const prevOpenedLen = currentSession.openedEvidenceIds.length;
    const next = applyEngineAction(currentPkg.scenario, currentSession, action);
    if (next === currentSession) {
      return false;
    }
    sessionRef.current = next;
    setSession(next);
    void saveSession(next);
    channelRef.current?.broadcastState(next);

    if (action.type === 'SUBMIT_ACCESS_CODE') {
      return next.openedEvidenceIds.length > prevOpenedLen;
    }
    return true;
  }, []);

  useEffect(() => {
    const channel = createSessionChannel(sessionId, {
      onStateUpdate: (incoming) => {
        const cur = sessionRef.current;
        if (!cur || incoming.revision > cur.revision) {
          sessionRef.current = incoming;
          setSession(incoming);
          void saveSession(incoming);
        }
      },
      onStateRequest: () => {
        if (sessionRef.current) {
          channel.broadcastState(sessionRef.current);
        }
      },
      onGmAction: (action) => {
        dispatchAction(action);
      }
    });
    channelRef.current = channel;
    channel.requestState();
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [sessionId, dispatchAction]);

  // Drift-free 250ms tick loop evaluating clock expiry and timer-triggered act progression
  useEffect(() => {
    if (!session || session.status !== 'active') return;
    const id = window.setInterval(() => {
      const curPkg = pkgRef.current;
      const curSes = sessionRef.current;
      if (!curPkg || !curSes || curSes.status !== 'active') return;
      const next = applyEngineAction(curPkg.scenario, curSes, { type: 'TICK' });
      if (next !== curSes) {
        sessionRef.current = next;
        setSession(next);
        void saveSession(next);
        channelRef.current?.broadcastState(next);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [session?.status]);

  // Security isolation: PlayerView receives ONLY sanitized PlayerViewState
  const playerView = useMemo(() => {
    if (!pkg || !session) return null;
    return projectPlayerView(pkg.scenario, session);
  }, [pkg, session]);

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
      page: 'gm',
      sessionId
    })}`;
    window.open(url, '_blank', 'noopener');
  };

  const handlePromoteToLan = async () => {
    if (!pkg || !session) return;
    const assets = await getAssetMap(session.storageKey);
    const created = await createLanRoom({
      scenario: pkg.scenario,
      session,
      assets
    });
    setStoredHostToken(created.roomId, created.hostToken);
    try {
      window.sessionStorage.setItem(`caseflow:lan-auto-share:${created.roomId}`, '1');
    } catch {
      // Ignore storage errors
    }
    onNavigate({ page: 'lan-host', roomId: created.roomId });
  };

  if (loading) {
    return (
      <div className="container" style={{ padding: '3rem', textAlign: 'center' }}>
        <p>Загрузка материалов дела...</p>
      </div>
    );
  }

  if (!pkg || !session || !playerView) {
    return (
      <div className="container stack" style={{ padding: '3rem', alignItems: 'center' }}>
        <div className="card stack" style={{ maxWidth: '520px', textAlign: 'center' }}>
          <h2>Сессия расследования не найдена</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Возможно, данные сессии были удалены из локального хранилища браузера.
          </p>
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
    return (
      <GmDashboard
        scenario={pkg.scenario}
        session={session}
        channelMode="overlay"
        onAction={(action) => {
          dispatchAction(action);
        }}
        onCloseOverlay={() => setGmOverlayOpen(false)}
      />
    );
  }

  return (
    <>
      <PlayerView
        playerView={playerView}
        textScale={textScale}
        onChangeTextScale={onChangeTextScale}
        onDispatch={dispatchAction}
        onExportSave={handleExportSave}
        onOpenGmTab={handleOpenGmTab}
        onOpenGmOverlay={() => {
          if (session.gmPinHash) {
            setGmPinPrompt(true);
          } else {
            setGmOverlayOpen(true);
          }
        }}
        onBackHome={() => onNavigate({ page: 'home' })}
        onOpenLanModal={lanAvailable ? () => void handlePromoteToLan() : undefined}
      />

      {gmPinPrompt && (
        <PinModal
          sessionId={session.sessionId}
          expectedPinHash={session.gmPinHash}
          onSuccess={() => {
            setGmPinPrompt(false);
            setGmOverlayOpen(true);
          }}
          onCancel={() => setGmPinPrompt(false)}
        />
      )}
    </>
  );
};
