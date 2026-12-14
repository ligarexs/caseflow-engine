import React, { useCallback, useEffect, useState } from 'react';
import { useHashRoute } from './hooks/useHashRoute';
import { BuilderPage } from './pages/BuilderPage';
import { GmPage } from './pages/GmPage';
import { HomePage } from './pages/HomePage';
import { LanGmPage } from './pages/LanGmPage';
import { LanHostPage } from './pages/LanHostPage';
import { LanPlayerPage } from './pages/LanPlayerPage';
import { LanTvPage } from './pages/LanTvPage';
import { PlayerPage } from './pages/PlayerPage';
import type { ThemePresetId } from './types/case';

const TEXT_SCALE_KEY = 'caseflow:text-scale';
const VALID_SCALES = [90, 100, 115, 130, 145];

export const App: React.FC = () => {
  const { route, navigate } = useHashRoute();
  const [theme, setTheme] = useState<ThemePresetId>('archive_classic');
  const [themeTokens, setThemeTokens] = useState<Record<string, string>>({});
  const [textScale, setTextScale] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem(TEXT_SCALE_KEY));
      if (VALID_SCALES.includes(saved)) return saved;
    } catch {
      // Ignore storage access errors
    }
    return 100;
  });

  const applyTheme = useCallback(
    (nextTheme: ThemePresetId, nextTokens?: Record<string, string>) => {
      setTheme(nextTheme);
      setThemeTokens(nextTokens ?? {});
    },
    []
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.style.fontSize = `${(16 * textScale) / 100}px`;
    if (textScale >= 120) {
      document.documentElement.setAttribute('data-display-scale', 'tv');
    } else {
      document.documentElement.removeAttribute('data-display-scale');
    }
    try {
      window.localStorage.setItem(TEXT_SCALE_KEY, String(textScale));
    } catch {
      // Ignore storage access errors
    }
  }, [textScale]);

  const handleChangeTextScale = useCallback((nextScale: number) => {
    const clamped = VALID_SCALES.includes(nextScale) ? nextScale : 100;
    setTextScale(clamped);
  }, []);

  return (
    <div
      className="app-shell"
      data-theme={theme}
      style={themeTokens as React.CSSProperties}
    >
      {route.page === 'home' && (
        <HomePage
          activeTheme={theme}
          onPreviewTheme={applyTheme}
          onNavigate={navigate}
        />
      )}
      {route.page === 'play' && (
        <PlayerPage
          sessionId={route.sessionId}
          textScale={textScale}
          onChangeTextScale={handleChangeTextScale}
          onApplyTheme={applyTheme}
          onNavigate={navigate}
        />
      )}
      {route.page === 'gm' && (
        <GmPage
          sessionId={route.sessionId}
          onApplyTheme={applyTheme}
          onNavigate={navigate}
        />
      )}
      {route.page === 'builder' && (
        <BuilderPage
          draftId={route.draftId}
          onApplyTheme={applyTheme}
          onNavigate={navigate}
        />
      )}
      {route.page === 'lan-host' && (
        <LanHostPage
          roomId={route.roomId}
          textScale={textScale}
          onChangeTextScale={handleChangeTextScale}
          onApplyTheme={applyTheme}
          onNavigate={navigate}
        />
      )}
      {route.page === 'lan-tv' && (
        <LanTvPage
          roomId={route.roomId}
          onApplyTheme={applyTheme}
          onNavigate={navigate}
        />
      )}
      {route.page === 'lan-player' && (
        <LanPlayerPage
          roomId={route.roomId}
          onApplyTheme={applyTheme}
          onNavigate={navigate}
        />
      )}
      {route.page === 'lan-gm' && (
        <LanGmPage
          roomId={route.roomId}
          onApplyTheme={applyTheme}
          onNavigate={navigate}
        />
      )}
    </div>
  );
};

export default App;
