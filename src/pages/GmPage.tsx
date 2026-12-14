import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PinModal } from '../components/common/PinModal';
import { GmDashboard } from '../components/gm/GmDashboard';
import { applyEngineAction } from '../engine/stateMachine';
import { loadPackage, loadSession, saveSession } from '../engine/storage';
import { createSessionChannel, type SessionChannel } from '../engine/sync';
import { resolveThemePreset, sanitizeThemeTokens } from '../engine/themes';
import type { AppRoute } from '../hooks/useHashRoute';
import type { ThemePresetId } from '../types/case';
import type { EngineAction, PackageRecord, SessionState } from '../types/session';

export interface GmPageProps {
  sessionId: string;
  onApplyTheme: (theme: ThemePresetId, tokens?: Record<string, string>) => void;
  onNavigate: (route: AppRoute) => void;
}

export const GmPage: React.FC<GmPageProps> = ({
  sessionId,
  onApplyTheme,
  onNavigate
}) => {
  const [pkg, setPkg] = useState<PackageRecord | null>(null);
  const [session, setSession] = useState<SessionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [pinVerified, setPinVerified] = useState(false);

  const sessionRef = useRef<SessionState | null>(null);
  const pkgRef = useRef<PackageRecord | null>(null);
  const channelRef = useRef<SessionChannel | null>(null);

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
        setLoading(false);
        return;
      }
      const loadedPkg = await loadPackage(loadedSession.storageKey);
      if (!active) return;
      setSession(loadedSession);
      setPkg(loadedPkg);
      if (!loadedSession.gmPinHash) {
        setPinVerified(true);
      }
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
      }
    });
    channelRef.current = channel;
    channel.requestState();
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [sessionId]);

  const handleGmAction = useCallback((action: EngineAction) => {
    const curPkg = pkgRef.current;
    const curSes = sessionRef.current;
    if (!curPkg || !curSes) return;

    const next = applyEngineAction(curPkg.scenario, curSes, action);
    if (next === curSes) return;

    sessionRef.current = next;
    setSession(next);
    void saveSession(next);
    channelRef.current?.broadcastState(next);
  }, []);

  if (loading) {
    return (
      <div className="container" style={{ padding: '3rem', textAlign: 'center' }}>
        <p>Загрузка пульта ведущего...</p>
      </div>
    );
  }

  if (!pkg || !session) {
    return (
      <div className="container stack" style={{ padding: '3rem', alignItems: 'center' }}>
        <div className="card stack" style={{ maxWidth: '520px', textAlign: 'center' }}>
          <h2>Сессия не найдена</h2>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate({ page: 'home' })}
          >
            В главное меню
          </button>
        </div>
      </div>
    );
  }

  if (!pinVerified) {
    return (
      <PinModal
        sessionId={session.sessionId}
        expectedPinHash={session.gmPinHash}
        onSuccess={() => setPinVerified(true)}
        onCancel={() => onNavigate({ page: 'home' })}
      />
    );
  }

  return (
    <GmDashboard
      scenario={pkg.scenario}
      session={session}
      channelMode="broadcast"
      onAction={handleGmAction}
    />
  );
};
