import React, { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { GmDashboard } from '../components/gm/GmDashboard';
import {
  authenticateLanGm,
  clearStoredGmToken,
  dispatchLanAction,
  fetchLanGmState,
  getStoredGmToken,
  setLanSpotlight,
  setStoredGmToken,
  subscribeLanEvents,
  updateLanRoomSettings
} from '../engine/lanClient';
import { resolveThemePreset, sanitizeThemeTokens } from '../engine/themes';
import type { AppRoute } from '../hooks/useHashRoute';
import type { CaseScenario, ThemePresetId } from '../types/case';
import type { EngineAction, LanPresence, SessionState, SpotlightItem } from '../types/session';

export interface LanGmPageProps {
  roomId: string;
  onApplyTheme: (theme: ThemePresetId, tokens?: Record<string, string>) => void;
  onNavigate: (route: AppRoute) => void;
}

export const LanGmPage: React.FC<LanGmPageProps> = ({ roomId, onApplyTheme, onNavigate }) => {
  const [gmToken, setGmToken] = useState<string | null>(() => getStoredGmToken(roomId));
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authenticating, setAuthenticating] = useState(false);

  const [scenario, setScenario] = useState<CaseScenario | null>(null);
  const [session, setSession] = useState<SessionState | null>(null);
  const [spotlight, setSpotlight] = useState<SpotlightItem | null>(null);
  const [allowPlayerSpotlight, setAllowPlayerSpotlight] = useState<boolean>(true);
  const [presence, setPresence] = useState<LanPresence | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadSnapshot = useCallback(
    async (token: string) => {
      try {
        const data = await fetchLanGmState(roomId, token);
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
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Ошибка загрузки пульта.';
        if (/401|авториз/i.test(msg)) {
          clearStoredGmToken(roomId);
          setGmToken(null);
        } else {
          setLoadError(msg);
        }
      }
    },
    [roomId, onApplyTheme]
  );

  useEffect(() => {
    if (!gmToken) return;
    void loadSnapshot(gmToken);
  }, [gmToken, loadSnapshot]);

  useEffect(() => {
    if (!gmToken) return;
    const unsubscribe = subscribeLanEvents(
      { roomId, role: 'gm', token: gmToken },
      {
        onSync: (payload) => {
          if (payload.session) {
            setSession((prev) =>
              prev && payload.session!.revision < prev.revision ? prev : payload.session!
            );
          }
          setSpotlight(payload.spotlight);
          if (typeof payload.allowPlayerSpotlight === 'boolean') {
            setAllowPlayerSpotlight(payload.allowPlayerSpotlight);
          }
          setPresence(payload.presence);
        },
        onPresence: (p) => setPresence(p),
        onRoomClosed: () => setLoadError('LAN-комната закрыта основным экраном.')
      }
    );

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadSnapshot(gmToken);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [roomId, gmToken, loadSnapshot]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) return;
    setAuthenticating(true);
    setAuthError(null);
    try {
      const token = await authenticateLanGm(roomId, pinInput.trim());
      setStoredGmToken(roomId, token);
      setGmToken(token);
      setPinInput('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Неверный PIN-код.');
    } finally {
      setAuthenticating(false);
    }
  };

  const handleAction = (action: EngineAction) => {
    if (!gmToken) return;
    void dispatchLanAction(roomId, gmToken, action).then((res) => {
      if (res.session) {
        setSession(res.session);
      }
    });
  };

  if (loadError) {
    return (
      <div className="container stack" style={{ padding: '3rem', alignItems: 'center' }}>
        <div className="card stack" style={{ maxWidth: 460, textAlign: 'center' }}>
          <h3>Пульт ведущего недоступен</h3>
          <p className="muted">{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate({ page: 'home' })}>
            В меню
          </button>
        </div>
      </div>
    );
  }

  if (!gmToken) {
    return (
      <div className="lan-mobile-shell" style={{ justifyContent: 'center' }}>
        <form onSubmit={(e) => void handlePinSubmit(e)} className="card stack" style={{ maxWidth: 420, margin: '0 auto', width: '100%' }}>
          <div className="row">
            <Lock size={18} />
            <h3 style={{ margin: 0 }}>Вход в мобильный пульт GM</h3>
          </div>
          <p className="muted" style={{ fontSize: '0.88rem' }}>
            Комната {roomId}. Введите PIN-код, заданный при запуске партии.
          </p>
          <input
            type="password"
            inputMode="numeric"
            className="input mono"
            autoFocus
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="PIN-код…"
          />
          {authError && (
            <span style={{ color: 'var(--danger)', fontSize: '0.86rem', fontWeight: 600 }}>
              {authError}
            </span>
          )}
          <button
            type="submit"
            className="btn btn-primary"
            disabled={authenticating || !pinInput.trim()}
          >
            {authenticating ? 'Проверка…' : 'Открыть пульт ведущего'}
          </button>
        </form>
      </div>
    );
  }

  if (!scenario || !session) {
    return (
      <div className="lan-mobile-shell" style={{ justifyContent: 'center', textAlign: 'center' }}>
        <p>Загрузка пульта ведущего…</p>
      </div>
    );
  }

  return (
    <GmDashboard
      scenario={scenario}
      session={session}
      channelMode="lan"
      lanPresence={presence}
      activeSpotlight={spotlight}
      allowPlayerSpotlight={allowPlayerSpotlight}
      onTogglePlayerSpotlight={(allow) => {
        setAllowPlayerSpotlight(allow);
        void updateLanRoomSettings(roomId, gmToken, { allowPlayerSpotlight: allow });
      }}
      onSpotlight={(item) => {
        void setLanSpotlight(roomId, gmToken, item);
      }}
      onAction={handleAction}
    />
  );
};
