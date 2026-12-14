import React, { useState } from 'react';
import { Palette, Plus, Trash2, Upload } from 'lucide-react';
import { normalizeAssetPath } from '../../engine/packageIO';
import { THEME_PRESETS, resolveThemePreset } from '../../engine/themes';
import type { ActTrigger, CaseScenario, Difficulty } from '../../types/case';

export interface PassportTabProps {
  scenario: CaseScenario;
  availableAssets: Set<string>;
  onChange: (next: CaseScenario) => void;
  onUploadAsset: (path: string, file: File) => Promise<void>;
  onDeleteAsset: (path: string) => Promise<void>;
}

export const PassportTab: React.FC<PassportTabProps> = ({
  scenario,
  availableAssets,
  onChange,
  onUploadAsset,
  onDeleteAsset
}) => {
  const { passport } = scenario;
  const activePreset = resolveThemePreset(passport.visual_theme);
  const [tokenKey, setTokenKey] = useState('--accent');
  const [tokenVal, setTokenVal] = useState('#8b2626');

  const updatePassport = (patch: Partial<CaseScenario['passport']>) => {
    onChange({
      ...scenario,
      passport: {
        ...passport,
        ...patch
      }
    });
  };

  const updateMode = (patch: Partial<CaseScenario['passport']['mode']>) => {
    updatePassport({
      mode: {
        ...passport.mode,
        ...patch
      }
    });
  };

  const tokenEntries = Object.entries(passport.theme_tokens ?? {});

  const handleAddToken = () => {
    const k = tokenKey.trim();
    const v = tokenVal.trim();
    if (!k.startsWith('--') || !v) return;
    updatePassport({
      theme_tokens: {
        ...(passport.theme_tokens ?? {}),
        [k]: v
      }
    });
  };

  const handleRemoveToken = (key: string) => {
    const next = { ...(passport.theme_tokens ?? {}) };
    delete next[key];
    updatePassport({
      theme_tokens: Object.keys(next).length > 0 ? next : undefined
    });
  };

  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <div className="card stack">
        <h3>Основные сведения дела</h3>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">Идентификатор дела (case_id)</span>
            <input
              type="text"
              className="input mono"
              value={passport.case_id}
              onChange={(e) => updatePassport({ case_id: e.target.value })}
              placeholder="CASE-001"
            />
          </label>
          <label className="field">
            <span className="field-label">Архивный номер (опционально)</span>
            <input
              type="text"
              className="input mono"
              value={passport.archive_number ?? ''}
              onChange={(e) =>
                updatePassport({ archive_number: e.target.value || undefined })
              }
              placeholder="ARCH-001"
            />
          </label>
        </div>

        <label className="field">
          <span className="field-label">Название сценария</span>
          <input
            type="text"
            className="input"
            value={passport.title}
            onChange={(e) => updatePassport({ title: e.target.value })}
          />
        </label>

        <label className="field">
          <span className="field-label">Место, время и сеттинг</span>
          <input
            type="text"
            className="input"
            value={passport.setting}
            onChange={(e) => updatePassport({ setting: e.target.value })}
          />
        </label>

        <div className="grid-2">
          <label className="field">
            <span className="field-label">Таймер партии (минут, 0 — без лимита)</span>
            <input
              type="number"
              min={0}
              max={600}
              className="input mono"
              value={passport.timer_minutes}
              onChange={(e) =>
                updatePassport({
                  timer_minutes: Math.max(0, Math.min(600, Math.trunc(Number(e.target.value) || 0)))
                })
              }
            />
          </label>
          <label className="field">
            <span className="field-label">Сложность</span>
            <select
              className="select"
              value={passport.difficulty ?? 'medium'}
              onChange={(e) => updatePassport({ difficulty: e.target.value as Difficulty })}
            >
              <option value="low">Начальная (low)</option>
              <option value="medium">Средняя (medium)</option>
              <option value="high">Высокая (high)</option>
            </select>
          </label>
        </div>

        <label className="field">
          <span className="field-label">Вводный брифинг для команды</span>
          <textarea
            className="textarea"
            style={{ minHeight: '140px' }}
            value={passport.briefing}
            onChange={(e) => updatePassport({ briefing: e.target.value })}
          />
        </label>

        <div className="card stack" style={{ background: 'var(--bg-elevated)', gap: '0.5rem' }}>
          <div className="row-between">
            <span className="field-label">Иллюстрация вступительной истории (опционально)</span>
            {passport.briefing_image_src &&
              availableAssets.has(normalizeAssetPath(passport.briefing_image_src) ?? '') && (
                <span className="badge badge-success">Файл загружен</span>
              )}
          </div>
          <div className="row">
            <input
              type="text"
              className="input mono"
              style={{ flex: '1 1 240px' }}
              value={passport.briefing_image_src ?? ''}
              onChange={(e) =>
                updatePassport({ briefing_image_src: e.target.value.trim() || null })
              }
              placeholder="assets/briefing.webp"
            />
            <label className="btn btn-sm">
              <Upload size={14} />
              Загрузить фото
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
                  const relPath = `assets/briefing-${safeName}`;
                  void onUploadAsset(relPath, file).then(() => {
                    updatePassport({ briefing_image_src: relPath });
                  });
                  e.target.value = '';
                }}
              />
            </label>
            {passport.briefing_image_src && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  void onDeleteAsset(passport.briefing_image_src!);
                  updatePassport({ briefing_image_src: null });
                }}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="card stack">
        <h3>Отправитель официальных сводок (полиция / следствие, опционально)</h3>
        <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          Используется для заготовленных сводок по актам, которые ведущий отправляет команде в 1 клик.
        </p>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">Имя / ведомство</span>
            <input
              type="text"
              className="input"
              value={passport.authority_sender?.name ?? ''}
              onChange={(e) => {
                const name = e.target.value;
                updatePassport({
                  authority_sender:
                    name || passport.authority_sender?.role || passport.authority_sender?.avatar_src
                      ? { ...(passport.authority_sender ?? { name: '' }), name }
                      : null
                });
              }}
              placeholder="Например: Дежурный инспектор / Штаб"
            />
          </label>
          <label className="field">
            <span className="field-label">Должность / отдел</span>
            <input
              type="text"
              className="input"
              value={passport.authority_sender?.role ?? ''}
              onChange={(e) =>
                updatePassport({
                  authority_sender: {
                    name: passport.authority_sender?.name ?? '',
                    role: e.target.value,
                    avatar_src: passport.authority_sender?.avatar_src ?? null
                  }
                })
              }
              placeholder="Следственный отдел"
            />
          </label>
        </div>
      </div>

      <div className="card stack">
        <div className="row">
          <Palette size={18} />
          <h3>Визуальная тема и CSS-токены</h3>
        </div>

        <div className="grid-2">
          {THEME_PRESETS.map((preset) => {
            const selected = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className="card stack"
                onClick={() => updatePassport({ visual_theme: preset.id })}
                style={{
                  textAlign: 'left',
                  gap: '0.45rem',
                  borderColor: selected ? 'var(--accent)' : undefined,
                  borderWidth: selected ? '2px' : undefined,
                  background: selected ? 'var(--accent-soft)' : 'var(--bg-elevated)'
                }}
              >
                <div className="row-between">
                  <strong>{preset.label}</strong>
                  <div className="row" style={{ gap: '0.25rem' }}>
                    {preset.swatches.map((color, i) => (
                      <span
                        key={i}
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: '3px',
                          background: color,
                          border: '1px solid rgba(128,128,128,0.4)'
                        }}
                      />
                    ))}
                  </div>
                </div>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {preset.subtitle}
                </span>
              </button>
            );
          })}
        </div>

        <label className="field">
          <span className="field-label">
            Строка темы (visual_theme — ID пресета или описание)
          </span>
          <input
            type="text"
            className="input"
            value={passport.visual_theme}
            onChange={(e) => updatePassport({ visual_theme: e.target.value })}
          />
        </label>

        <div className="stack" style={{ gap: '0.5rem' }}>
          <span className="field-label">Пользовательские CSS-токены (theme_tokens)</span>
          <div className="row">
            <input
              type="text"
              className="input mono"
              style={{ maxWidth: '220px' }}
              value={tokenKey}
              onChange={(e) => setTokenKey(e.target.value)}
              placeholder="--accent"
            />
            <input
              type="text"
              className="input mono"
              style={{ maxWidth: '220px' }}
              value={tokenVal}
              onChange={(e) => setTokenVal(e.target.value)}
              placeholder="#8b2626"
            />
            <button type="button" className="btn btn-sm" onClick={handleAddToken}>
              <Plus size={14} />
              Добавить токен
            </button>
          </div>
          {tokenEntries.length > 0 && (
            <div className="row">
              {tokenEntries.map(([k, v]) => (
                <span key={k} className="badge">
                  {k}: {v}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '0 0.2rem' }}
                    onClick={() => handleRemoveToken(k)}
                  >
                    <Trash2 size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card stack">
        <h3>Параметры игровой партии (mode)</h3>
        <label className="field">
          <span className="field-label">Стратегия переключения актов по умолчанию</span>
          <select
            className="select"
            value={passport.mode.act_switching}
            onChange={(e) => updateMode({ act_switching: e.target.value as ActTrigger })}
          >
            <option value="manual_gm">Вручную с пульта ведущего (manual_gm)</option>
            <option value="timer">По таймеру акта (timer)</option>
            <option value="key_evidence">По нахождению ключевых улик (key_evidence)</option>
            <option value="manual_player">Кнопкой команды (manual_player)</option>
          </select>
        </label>

        <div className="grid-2">
          <label className="field">
            <span className="field-label">Лимит базовых вопросов на фигуранта</span>
            <input
              className="input"
              type="number"
              min={0}
              placeholder="Без ограничений"
              value={passport.mode.max_basic_questions_per_suspect ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                updateMode({
                  max_basic_questions_per_suspect:
                    raw === '' ? null : Math.max(0, Math.floor(Number(raw)))
                });
              }}
            />
            <span className="muted" style={{ fontSize: '0.78rem' }}>
              Пусто — можно задать все вопросы досье.
            </span>
          </label>
          <label className="field">
            <span className="field-label">Лимит предъявлений улик на фигуранта</span>
            <input
              className="input"
              type="number"
              min={0}
              placeholder="Без ограничений"
              value={passport.mode.max_confrontations_per_suspect ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                updateMode({
                  max_confrontations_per_suspect:
                    raw === '' ? null : Math.max(0, Math.floor(Number(raw)))
                });
              }}
            />
            <span className="muted" style={{ fontSize: '0.78rem' }}>
              Уникальные улики; повтор в новом акте после неудачи — бесплатно.
            </span>
          </label>
        </div>

        <div className="stack" style={{ gap: '0.5rem' }}>
          <label className="row" style={{ cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={passport.mode.hints_enabled}
              onChange={(e) => updateMode({ hints_enabled: e.target.checked })}
            />
            <span>Разрешить команде запрашивать подсказки по уликам (hints_enabled)</span>
          </label>
          <label className="row" style={{ cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={passport.mode.live_validation_enabled}
              onChange={(e) => updateMode({ live_validation_enabled: e.target.checked })}
            />
            <span>Мгновенная проверка ключевых слов после сдачи финала (live_validation_enabled)</span>
          </label>
          <label className="row" style={{ cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={passport.mode.reveal_solution_at_end}
              onChange={(e) => updateMode({ reveal_solution_at_end: e.target.checked })}
            />
            <span>Автоматически раскрывать развязку сразу после сдачи рапорта (reveal_solution_at_end)</span>
          </label>
        </div>
      </div>
    </div>
  );
};
