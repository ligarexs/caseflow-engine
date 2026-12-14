import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FolderPlus,
  History,
  Palette,
  Play,
  Shield,
  Trash2,
  Upload,
  Wifi,
  Wrench,
  XCircle
} from 'lucide-react';
import { generateId, hashPin } from '../engine/crypto';
import { checkLanHealth, createLanRoom, setStoredHostToken } from '../engine/lanClient';
import {
  parseCaseJsonText,
  parseSaveGameText,
  unpackCaseArchive
} from '../engine/packageIO';
import { createInitialSession } from '../engine/stateMachine';
import {
  deleteDraft,
  deleteSession,
  listDrafts,
  listSessions,
  loadPackage,
  savePackageWithAssets,
  saveSession
} from '../engine/storage';
import { THEME_PRESETS, resolveThemePreset, sanitizeThemeTokens } from '../engine/themes';
import { validateScenario, type ValidationResult } from '../engine/validator';
import type { AppRoute } from '../hooks/useHashRoute';
import type { CaseScenario, ThemePresetId } from '../types/case';
import type { DraftRecord, SessionState } from '../types/session';

export interface HomePageProps {
  activeTheme: ThemePresetId;
  onPreviewTheme: (theme: ThemePresetId, tokens?: Record<string, string>) => void;
  onNavigate: (route: AppRoute) => void;
}

interface StagedPackage {
  filename: string;
  rawScenario: unknown;
  assets: Map<string, Blob>;
  assetPaths: Set<string>;
  rejectedPaths: string[];
  validation: ValidationResult;
}

export const HomePage: React.FC<HomePageProps> = ({
  activeTheme,
  onPreviewTheme,
  onNavigate
}) => {
  const [staged, setStaged] = useState<StagedPackage | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [soloMode, setSoloMode] = useState(false);
  const [gmPin, setGmPin] = useState('1234');
  const [sessions, setSessions] = useState<SessionState[]>([]);
  const [drafts, setDrafts] = useState<DraftRecord[]>([]);
  const [saveRestoreError, setSaveRestoreError] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [showWarningDetails, setShowWarningDetails] = useState(false);
  const [lanAvailable, setLanAvailable] = useState(false);
  const [enableLan, setEnableLan] = useState(false);

  const refreshLists = async () => {
    const [sList, dList] = await Promise.all([listSessions(), listDrafts()]);
    setSessions(sList);
    setDrafts(dList);
  };

  useEffect(() => {
    void refreshLists();
    void checkLanHealth().then((h) => setLanAvailable(h.available));
  }, []);

  const processImportedFile = async (file: File) => {
    setImportError(null);
    setShowWarningDetails(false);
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.json')) {
      const text = await file.text();
      const parsed = parseCaseJsonText(text);
      if (!parsed.rawScenario || parsed.parseError) {
        setStaged(null);
        setImportError(parsed.parseError ?? 'Ошибка разбора JSON-файла.');
        return;
      }
      const emptyAssets = new Map<string, Blob>();
      const emptyPaths = new Set<string>();
      const validation = validateScenario(parsed.rawScenario, emptyPaths);
      setStaged({
        filename: file.name,
        rawScenario: parsed.rawScenario,
        assets: emptyAssets,
        assetPaths: emptyPaths,
        rejectedPaths: [],
        validation
      });
      const maybePassport = (parsed.rawScenario as Partial<CaseScenario>).passport;
      if (maybePassport?.visual_theme) {
        onPreviewTheme(
          resolveThemePreset(maybePassport.visual_theme),
          sanitizeThemeTokens(maybePassport.theme_tokens)
        );
      }
      return;
    }

    const buffer = await file.arrayBuffer();
    const unpacked = await unpackCaseArchive(buffer);
    if (!unpacked.rawScenario || unpacked.parseError) {
      setStaged(null);
      setImportError(unpacked.parseError ?? 'Ошибка распаковки архива дела.');
      return;
    }
    const validation = validateScenario(unpacked.rawScenario, unpacked.assetPaths);
    setStaged({
      filename: file.name,
      rawScenario: unpacked.rawScenario,
      assets: unpacked.assets,
      assetPaths: unpacked.assetPaths,
      rejectedPaths: unpacked.rejectedPaths,
      validation
    });
    const maybePassport = (unpacked.rawScenario as Partial<CaseScenario>).passport;
    if (maybePassport?.visual_theme) {
      onPreviewTheme(
        resolveThemePreset(maybePassport.visual_theme),
        sanitizeThemeTokens(maybePassport.theme_tokens)
      );
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processImportedFile(file);
  };

  const handleLaunchGame = async () => {
    if (!staged || !staged.validation.valid) return;
    if (!soloMode && gmPin.trim().length < 4) {
      setImportError('Задайте PIN-код ведущего длиной не менее 4 символов.');
      return;
    }

    setLaunching(true);
    try {
      const scenario = staged.rawScenario as CaseScenario;
      const sessionId = generateId('ses');
      const storageKey = `pkg::${sessionId}`;
      await savePackageWithAssets(storageKey, scenario, staged.assets);
      const gmPinHash = soloMode ? null : await hashPin(gmPin, sessionId);
      const session = createInitialSession({
        sessionId,
        storageKey,
        scenario,
        soloMode,
        gmPinHash
      });
      await saveSession(session);
      if (lanAvailable && enableLan) {
        const created = await createLanRoom({
          scenario,
          session,
          assets: staged.assets
        });
        setStoredHostToken(created.roomId, created.hostToken);
        try {
          window.sessionStorage.setItem(`caseflow:lan-auto-share:${created.roomId}`, '1');
        } catch {
          // Ignore storage errors
        }
        onNavigate({ page: 'lan-host', roomId: created.roomId });
      } else {
        onNavigate({ page: 'play', sessionId });
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Ошибка запуска штаба расследования.');
    } finally {
      setLaunching(false);
    }
  };

  const handleRestoreSave = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaveRestoreError(null);
    const text = await file.text();
    const stagedCaseId =
      staged && staged.validation.valid
        ? (staged.rawScenario as CaseScenario).passport.case_id
        : undefined;
    const parsed = parseSaveGameText(text, stagedCaseId);
    if (!parsed.saveFile || parsed.error) {
      setSaveRestoreError(parsed.error ?? 'Ошибка восстановления сохранения.');
      e.target.value = '';
      return;
    }

    const restored = parsed.saveFile.session;
    const existingPkg = await loadPackage(restored.storageKey);

    if (staged && staged.validation.valid) {
      const scenario = staged.rawScenario as CaseScenario;
      const newStorageKey = existingPkg ? restored.storageKey : `pkg::${restored.sessionId}`;
      await savePackageWithAssets(newStorageKey, scenario, staged.assets);
      await saveSession({
        ...restored,
        storageKey: newStorageKey
      });
      onNavigate({ page: 'play', sessionId: restored.sessionId });
    } else if (existingPkg) {
      await saveSession(restored);
      onNavigate({ page: 'play', sessionId: restored.sessionId });
    } else {
      setSaveRestoreError(
        `Пакет дела "${restored.caseId}" отсутствует в локальном хранилище. Сначала выберите файл сценария (.case / .json) выше, затем загрузите savegame.json.`
      );
    }
    e.target.value = '';
  };

  const stagedScenario =
    staged && typeof staged.rawScenario === 'object' && staged.rawScenario !== null
      ? (staged.rawScenario as Partial<CaseScenario>)
      : null;

  return (
    <div className="container stack" style={{ gap: '1.25rem' }}>
      <header className="card stack">
        <div className="row-between">
          <div className="stack" style={{ gap: '0.3rem' }}>
            <div className="row">
              <span className="badge badge-accent">PLATFORM_CASE_JSON v1.0</span>
              <span className="badge">Offline-First · Zero-Backend</span>
            </div>
            <h1 style={{ fontSize: '1.85rem' }}>
              CaseFlow Engine — Универсальная платформа детективных игр
            </h1>
            <p style={{ color: 'var(--text-secondary)' }}>
              Загрузите пакет сценария (.case / .zip / case.json) для старта партии или откройте
              «Конструктор» для проектирования собственного расследования.
            </p>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate({ page: 'builder' })}
          >
            <FolderPlus size={17} />
            Создать дело в Конструкторе
          </button>
        </div>

        <div className="row" style={{ paddingTop: '0.35rem', borderTop: '1px solid var(--border-subtle)' }}>
          <span className="row" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            <Palette size={15} />
            Предпросмотр темы оформления:
          </span>
          {THEME_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`btn btn-sm ${activeTheme === preset.id ? 'btn-primary' : ''}`}
              onClick={() => onPreviewTheme(preset.id)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </header>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="card stack">
          <h2>1. Импорт пакета сценария</h2>

          <div
            className={`dropzone stack ${dragOver ? 'drag-over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            style={{ alignItems: 'center' }}
          >
            <Upload size={28} />
            <p style={{ fontWeight: 600 }}>
              Перетащите файл <span className="mono">.case</span>,{' '}
              <span className="mono">.zip</span> или <span className="mono">case.json</span> сюда
            </p>
            <label className="btn btn-primary btn-sm">
              Выбрать файл с диска
              <input
                type="file"
                accept=".case,.zip,.json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void processImportedFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {importError && (
            <div
              className="card"
              style={{ background: 'var(--danger-soft)', borderColor: 'var(--danger)' }}
            >
              <strong>Ошибка импорта:</strong> {importError}
            </div>
          )}

          {staged && (
            <div className="card stack" style={{ background: 'var(--bg-elevated)' }}>
              <div className="row-between">
                <span className="badge">{staged.filename}</span>
                <span
                  className={`badge ${
                    staged.validation.valid ? 'badge-success' : 'badge-danger'
                  }`}
                >
                  {staged.validation.valid ? (
                    <>
                      <CheckCircle2 size={13} /> Готово к запуску
                    </>
                  ) : (
                    <>
                      <XCircle size={13} /> Ошибки сценария ({staged.validation.errors.length})
                    </>
                  )}
                </span>
              </div>

              {stagedScenario?.passport && (
                <div className="stack" style={{ gap: '0.25rem' }}>
                  <h3>{stagedScenario.passport.title || 'Без названия'}</h3>
                  <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                    {stagedScenario.passport.setting}
                  </p>
                  <div className="row" style={{ marginTop: '0.25rem' }}>
                    <span className="badge">ID: {stagedScenario.passport.case_id}</span>
                    <span className="badge">
                      Актов: {Array.isArray(stagedScenario.acts) ? stagedScenario.acts.length : 0}
                    </span>
                    <span className="badge">
                      Улик:{' '}
                      {Array.isArray(stagedScenario.evidence)
                        ? stagedScenario.evidence.length
                        : 0}
                    </span>
                    <span className="badge">
                      Фигурантов:{' '}
                      {Array.isArray(stagedScenario.suspects)
                        ? stagedScenario.suspects.length
                        : 0}
                    </span>
                    <span className="badge">Медиа: {staged.assetPaths.size}</span>
                  </div>
                </div>
              )}

              {staged.rejectedPaths.length > 0 && (
                <div
                  className="card"
                  style={{
                    background: 'var(--warning-soft)',
                    borderColor: 'var(--warning)',
                    padding: '0.6rem 0.75rem',
                    fontSize: '0.84rem'
                  }}
                >
                  Отклонены небезопасные пути в архиве: {staged.rejectedPaths.join(', ')}
                </div>
              )}

              {staged.validation.errors.length > 0 && (
                <div className="stack" style={{ gap: '0.35rem' }}>
                  <span className="field-label" style={{ color: 'var(--danger)' }}>
                    Критические ошибки (запуск заблокирован):
                  </span>
                  {staged.validation.errors.map((err) => (
                    <div
                      key={err.id}
                      style={{
                        fontSize: '0.82rem',
                        padding: '0.45rem 0.6rem',
                        background: 'var(--danger-soft)',
                        borderRadius: 'var(--radius-sm)'
                      }}
                    >
                      <strong className="mono">{err.caseId}</strong> [{err.path}]: {err.message}
                    </div>
                  ))}
                </div>
              )}

              {staged.validation.warnings.length > 0 && (() => {
                const mediaWarnings = staged.validation.warnings.filter(
                  (w) => w.errorClass === 'MEDIA_MISSING'
                );
                const logicWarnings = staged.validation.warnings.filter(
                  (w) => w.errorClass !== 'MEDIA_MISSING'
                );
                const summaryText =
                  mediaWarnings.length > 0 && logicWarnings.length === 0
                    ? `Предупреждений медиа: ${mediaWarnings.length} (запуск разрешён, для отсутствующих медиа будут показаны плейсхолдеры)`
                    : mediaWarnings.length === 0
                      ? `Замечаний сценария: ${logicWarnings.length} (запуск разрешён; все медиа-файлы на месте)`
                      : `Предупреждений: ${staged.validation.warnings.length} (отсутствующих медиа: ${mediaWarnings.length}, логика сценария: ${logicWarnings.length}; запуск разрешён)`;

                return (
                  <div className="stack" style={{ gap: '0.45rem' }}>
                    <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span className="badge badge-warning">
                        <AlertTriangle size={12} />
                        {summaryText}
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setShowWarningDetails((v) => !v)}
                      >
                        {showWarningDetails
                          ? 'Скрыть детали'
                          : 'Показать детали (возможны спойлеры)'}
                      </button>
                    </div>

                    {showWarningDetails && (
                      <div className="stack" style={{ gap: '0.35rem' }}>
                        {staged.validation.warnings.map((warn) => (
                          <div
                            key={warn.id}
                            style={{
                              fontSize: '0.82rem',
                              padding: '0.45rem 0.6rem',
                              background: 'var(--warning-soft)',
                              borderRadius: 'var(--radius-sm)'
                            }}
                          >
                            <strong className="mono">{warn.caseId}</strong> [{warn.path}]:{' '}
                            {warn.message}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {staged.validation.valid && (
                <div className="stack" style={{ gap: '0.7rem', paddingTop: '0.35rem', borderTop: '1px solid var(--border-subtle)' }}>
                  <div className="stack" style={{ gap: '0.4rem' }}>
                    <span className="field-label">Режим проведения партии</span>
                    <label className="row" style={{ cursor: 'pointer' }}>
                      <input
                        type="radio"
                        name="launch-mode"
                        checked={!soloMode}
                        onChange={() => setSoloMode(false)}
                      />
                      <span>С ведущим (2 окна + защищённый PIN пульт GM)</span>
                    </label>
                    <label className="row" style={{ cursor: 'pointer' }}>
                      <input
                        type="radio"
                        name="launch-mode"
                        checked={soloMode}
                        onChange={() => setSoloMode(true)}
                      />
                      <span>Автономно (команда играет без ведущего)</span>
                    </label>
                  </div>

                  {!soloMode && (
                    <label className="field" style={{ maxWidth: '240px' }}>
                      <span className="field-label">PIN-код пульта ведущего (мин. 4 символа)</span>
                      <input
                        type="text"
                        className="input mono"
                        value={gmPin}
                        onChange={(e) => setGmPin(e.target.value)}
                      />
                    </label>
                  )}

                  {lanAvailable && (
                    <label className="row" style={{ cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={enableLan}
                        onChange={(e) => setEnableLan(e.target.checked)}
                      />
                      <Wifi size={15} />
                      <span>Открыть доступ по Wi-Fi (телефоны игроков, пульт GM и ТВ)</span>
                    </label>
                  )}

                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={launching}
                    onClick={() => void handleLaunchGame()}
                  >
                    <Play size={16} />
                    {launching ? 'Подготовка штаба...' : 'Запустить «Штаб расследования»'}
                  </button>
                </div>
              )}
            </div>
          )}

          <div
            className="row-between"
            style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--border-subtle)' }}
          >
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Есть файл сохранения партии?
            </span>
            <label className="btn btn-sm">
              <History size={14} />
              Загрузить savegame.json
              <input
                type="file"
                accept=".json"
                style={{ display: 'none' }}
                onChange={(e) => void handleRestoreSave(e)}
              />
            </label>
          </div>
          {saveRestoreError && (
            <div className="badge badge-danger" style={{ whiteSpace: 'normal', padding: '0.5rem' }}>
              {saveRestoreError}
            </div>
          )}
        </section>

        <div className="stack">
          <section className="card stack">
            <h2>2. Активные и сохранённые партии ({sessions.length})</h2>
            {sessions.length === 0 ? (
              <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                Сохранённых партий пока нет. Импортируйте сценарий слева, чтобы начать игру.
              </p>
            ) : (
              <div className="stack" style={{ gap: '0.55rem' }}>
                {sessions.map((ses) => (
                  <div
                    key={ses.sessionId}
                    className="card row-between"
                    style={{ background: 'var(--bg-elevated)', padding: '0.75rem' }}
                  >
                    <div className="stack" style={{ gap: '0.2rem' }}>
                      <div className="row" style={{ gap: '0.35rem' }}>
                        <span className="badge badge-accent">{ses.caseId}</span>
                        <span className="badge">Акт {ses.currentActOrder}</span>
                        <span className="badge">{ses.status}</span>
                      </div>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        Обновлено: {new Date(ses.updatedAt).toLocaleString('ru-RU')}
                      </span>
                    </div>

                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onNavigate({ page: 'play', sessionId: ses.sessionId })}
                      >
                        <Play size={14} />
                        Открыть
                      </button>
                      {!ses.soloMode && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onNavigate({ page: 'gm', sessionId: ses.sessionId })}
                        >
                          <Shield size={14} />
                          GM
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => void deleteSession(ses.sessionId).then(refreshLists)}
                        aria-label={`Удалить сессию ${ses.sessionId}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card stack">
            <h2>3. Черновики «Конструктора» ({drafts.length})</h2>
            {drafts.length === 0 ? (
              <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                Черновиков пока нет. Нажмите «Создать дело в Конструкторе».
              </p>
            ) : (
              <div className="stack" style={{ gap: '0.55rem' }}>
                {drafts.map((draft) => (
                  <div
                    key={draft.draftId}
                    className="card row-between"
                    style={{ background: 'var(--bg-elevated)', padding: '0.75rem' }}
                  >
                    <div className="stack" style={{ gap: '0.2rem' }}>
                      <strong>{draft.title || 'Без названия'}</strong>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        Изменено: {new Date(draft.updatedAt).toLocaleString('ru-RU')}
                      </span>
                    </div>
                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          onNavigate({ page: 'builder', draftId: draft.draftId })
                        }
                      >
                        <Wrench size={14} />
                        Редактировать
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => void deleteDraft(draft.draftId).then(refreshLists)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
