import type { ThemePresetId } from '../types/case';

export interface ThemePresetMeta {
  id: ThemePresetId;
  label: string;
  subtitle: string;
  swatches: [string, string, string];
}

export const THEME_PRESETS: ThemePresetMeta[] = [
  {
    id: 'archive_classic',
    label: 'Классический архив',
    subtitle: 'Пергаментные бланки, типографские засечки, сургучные акценты',
    swatches: ['#f4ecdc', '#261e18', '#8b2626']
  },
  {
    id: 'noir_board',
    label: 'Детективная доска',
    subtitle: 'Графитовый стол, картотека на булавках, контрастные маркеры',
    swatches: ['#1d2024', '#ece8df', '#c83e37']
  },
  {
    id: 'cyber_terminal',
    label: 'Кибер-терминал',
    subtitle: 'Моноширинный терминал, матричная сетка, фосфорные акценты',
    swatches: ['#091015', '#d9f4ec', '#19d68e']
  },
  {
    id: 'forensic_lab',
    label: 'Лаборатория',
    subtitle: 'Холодный клинический свет, строгие протоколы, синий кобальт',
    swatches: ['#eef3f8', '#142230', '#1d5fa7']
  }
];

const EXACT_PRESETS = new Set<ThemePresetId>(THEME_PRESETS.map((item) => item.id));

const CYBER_PATTERN =
  /кибер|cyber|терминал|terminal|sci-?fi|неон|neon|матриц|цифр|хак|digital|tech/i;
const NOIR_PATTERN = /нуар|noir|доск|board|пробк|90-?х|90s|криминал|улик/i;
const LAB_PATTERN =
  /лаборатор|lab|forensic|клиник|мед|науч|био|судмед|экспертиз|корпорат/i;
const ARCHIVE_PATTERN = /архив|archive|бумаг|paper|пергамент|истор|ретро|классич/i;

export function resolveThemePreset(visualTheme: string | undefined | null): ThemePresetId {
  if (!visualTheme) return 'archive_classic';
  const normalized = visualTheme.trim();
  if (EXACT_PRESETS.has(normalized as ThemePresetId)) {
    return normalized as ThemePresetId;
  }
  if (CYBER_PATTERN.test(normalized) && !ARCHIVE_PATTERN.test(normalized)) {
    return 'cyber_terminal';
  }
  if (LAB_PATTERN.test(normalized)) {
    return 'forensic_lab';
  }
  if (NOIR_PATTERN.test(normalized)) {
    return 'noir_board';
  }
  if (ARCHIVE_PATTERN.test(normalized)) {
    return 'archive_classic';
  }
  if (CYBER_PATTERN.test(normalized)) {
    return 'cyber_terminal';
  }
  return 'archive_classic';
}

const VALID_CSS_VAR_NAME = /^--[a-z0-9-]+$/i;
const UNSAFE_CSS_VALUE = /(url\s*\(|expression\s*\(|@import|;|javascript:)/i;

export function sanitizeThemeTokens(
  tokens?: Record<string, string>
): Record<string, string> {
  if (!tokens || typeof tokens !== 'object') {
    return {};
  }
  const safe: Record<string, string> = {};
  for (const [key, value] of Object.entries(tokens)) {
    if (
      typeof key === 'string' &&
      typeof value === 'string' &&
      VALID_CSS_VAR_NAME.test(key) &&
      value.trim().length > 0 &&
      value.trim().length <= 120 &&
      !UNSAFE_CSS_VALUE.test(value)
    ) {
      safe[key] = value.trim();
    }
  }
  return safe;
}
