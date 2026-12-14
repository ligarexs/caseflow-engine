import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  FileText,
  FolderSearch,
  GitBranch,
  Home,
  Layers,
  Package,
  Play,
  Users,
  XCircle
} from 'lucide-react';
import { ActsTab } from '../components/builder/ActsTab';
import { EvidenceTab } from '../components/builder/EvidenceTab';
import { FinaleTab } from '../components/builder/FinaleTab';
import { GraphValidatorTab } from '../components/builder/GraphValidatorTab';
import { ImportExportTab } from '../components/builder/ImportExportTab';
import { PassportTab } from '../components/builder/PassportTab';
import { SuspectsTab } from '../components/builder/SuspectsTab';
import { generateId } from '../engine/crypto';
import { createInitialSession } from '../engine/stateMachine';
import {
  copyAssetsBucket,
  deleteAssetBlob,
  listAssetPaths,
  loadDraft,
  putAssetBlob,
  saveDraft,
  savePackageWithAssets,
  saveSession
} from '../engine/storage';
import { resolveThemePreset, sanitizeThemeTokens } from '../engine/themes';
import { validateScenario, type ValidationTarget } from '../engine/validator';
import type { AppRoute } from '../hooks/useHashRoute';
import { createBlankScenario, type CaseScenario, type ThemePresetId } from '../types/case';

export interface BuilderPageProps {
  draftId?: string;
  onApplyTheme: (theme: ThemePresetId, tokens?: Record<string, string>) => void;
  onNavigate: (route: AppRoute) => void;
}

type BuilderTabId =
  | 'passport'
  | 'acts'
  | 'evidence'
  | 'suspects'
  | 'finale'
  | 'graph'
  | 'import_export';

export const BuilderPage: React.FC<BuilderPageProps> = ({
  draftId: initialDraftId,
  onApplyTheme,
  onNavigate
}) => {
  const [draftId] = useState<string>(() => initialDraftId || generateId('draft'));
  const [scenario, setScenario] = useState<CaseScenario>(() => createBlankScenario());
  const [availableAssets, setAvailableAssets] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [savedNotice, setSavedNotice] = useState('Черновик готов');
  const [activeTab, setActiveTab] = useState<BuilderTabId>('passport');
  const [selectedActId, setSelectedActId] = useState<string | null>(null);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | null>(null);
  const [selectedSuspectId, setSelectedSuspectId] = useState<string | null>(null);

  const storageKey = `draft::${draftId}`;
  const saveTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void (async () => {
      const existing = initialDraftId ? await loadDraft(initialDraftId) : null;
      const assets = await listAssetPaths(storageKey);
      if (!active) return;

      const loadedScenario = existing?.scenario ?? createBlankScenario();
      setScenario(loadedScenario);
      setAvailableAssets(new Set(assets));
      setSelectedActId(loadedScenario.acts[0]?.id ?? null);
      setSelectedEvidenceId(loadedScenario.evidence[0]?.id ?? null);
      setSelectedSuspectId(loadedScenario.suspects[0]?.id ?? null);

      if (!existing) {
        await saveDraft({
          draftId,
          title: loadedScenario.passport.title,
          updatedAt: Date.now(),
          scenario: loadedScenario
        });
      }
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [draftId, initialDraftId, storageKey]);

  // Apply live theme preview from passport.visual_theme
  useEffect(() => {
    onApplyTheme(
      resolveThemePreset(scenario.passport.visual_theme),
      sanitizeThemeTokens(scenario.passport.theme_tokens)
    );
  }, [scenario.passport.visual_theme, scenario.passport.theme_tokens, onApplyTheme]);

  // Debounced autosave (500ms)
  const scheduleAutosave = (nextScenario: CaseScenario) => {
    setSavedNotice('Сохранение...');
    if (saveTimeoutRef.current !== null) {
      window.clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = window.setTimeout(() => {
      void saveDraft({
        draftId,
        title: nextScenario.passport.title,
        updatedAt: Date.now(),
        scenario: nextScenario
      }).then(() => {
        setSavedNotice('Сохранено в IndexedDB');
      });
    }, 500);
  };

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current !== null) {
        window.clearTimeout(saveTimeoutRef.current);
      }
    };
  }, []);

  const handleScenarioChange = (next: CaseScenario) => {
    setScenario(next);
    scheduleAutosave(next);
  };

  const validation = useMemo(
    () => validateScenario(scenario, availableAssets),
    [scenario, availableAssets]
  );

  const handleUploadAsset = async (path: string, file: File) => {
    const stored = await putAssetBlob(storageKey, path, file);
    if (stored) {
      setAvailableAssets((prev) => new Set([...prev, stored]));
    }
  };

  const handleDeleteAsset = async (path: string) => {
    await deleteAssetBlob(storageKey, path);
    setAvailableAssets((prev) => {
      const next = new Set(prev);
      next.delete(path);
      return next;
    });
  };

  const handleReplaceDraft = async (
    nextScenario: CaseScenario,
    newAssets: Map<string, Blob>
  ) => {
    // Clear previous draft assets and store imported ones
    for (const oldPath of availableAssets) {
      await deleteAssetBlob(storageKey, oldPath);
    }
    const nextAssetPaths = new Set<string>();
    for (const [p, blob] of newAssets.entries()) {
      const stored = await putAssetBlob(storageKey, p, blob);
      if (stored) nextAssetPaths.add(stored);
    }
    setAvailableAssets(nextAssetPaths);
    setScenario(nextScenario);
    setSelectedActId(nextScenario.acts?.[0]?.id ?? null);
    setSelectedEvidenceId(nextScenario.evidence?.[0]?.id ?? null);
    setSelectedSuspectId(nextScenario.suspects?.[0]?.id ?? null);
    await saveDraft({
      draftId,
      title: nextScenario.passport?.title ?? 'Импортированное дело',
      updatedAt: Date.now(),
      scenario: nextScenario
    });
    setSavedNotice('Черновик обновлён');
  };

  const handleNavigateTarget = (target: ValidationTarget) => {
    setActiveTab(target.tab);
    if (target.tab === 'acts' && target.entityId) setSelectedActId(target.entityId);
    if (target.tab === 'evidence' && target.entityId) setSelectedEvidenceId(target.entityId);
    if (target.tab === 'suspects' && target.entityId) setSelectedSuspectId(target.entityId);
  };

  const handleTestInHq = async () => {
    if (!validation.valid) {
      setActiveTab('graph');
      return;
    }
    const sessionId = generateId('test');
    const pkgKey = `pkg::${sessionId}`;
    const assetsMap = await copyAssetsBucket(storageKey, pkgKey);
    await savePackageWithAssets(pkgKey, scenario, assetsMap);
    const session = createInitialSession({
      sessionId,
      storageKey: pkgKey,
      scenario,
      soloMode: true,
      gmPinHash: null
    });
    await saveSession(session);
    onNavigate({ page: 'play', sessionId });
  };

  if (loading) {
    return (
      <div className="container" style={{ padding: '3rem', textAlign: 'center' }}>
        <p>Загрузка конструктора сценариев...</p>
      </div>
    );
  }

  return (
    <div className="container stack" style={{ gap: '1rem' }}>
      <header className="card row-between">
        <div className="stack" style={{ gap: '0.25rem' }}>
          <div className="row">
            <span className="badge badge-accent">КОНСТРУКТОР СЦЕНАРИЕВ</span>
            <span className="badge">{savedNotice}</span>
            <span className={`badge ${validation.valid ? 'badge-success' : 'badge-danger'}`}>
              {validation.valid ? (
                <>
                  <CheckCircle2 size={12} /> 0 ошибок
                </>
              ) : (
                <>
                  <XCircle size={12} /> Ошибок: {validation.errors.length}
                </>
              )}
            </span>
          </div>
          <h2>{scenario.passport.title || 'Новое расследование'}</h2>
        </div>

        <div className="row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleTestInHq()}
          >
            <Play size={15} />
            Протестировать в Штабе
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigate({ page: 'home' })}
          >
            <Home size={15} />
            В меню
          </button>
        </div>
      </header>

      <nav className="tabs-bar" aria-label="Разделы Конструктора">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'passport' ? 'active' : ''}`}
          onClick={() => setActiveTab('passport')}
        >
          <FileText size={16} />
          1. Паспорт и Тема
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'acts' ? 'active' : ''}`}
          onClick={() => setActiveTab('acts')}
        >
          <Layers size={16} />
          2. Акты ({scenario.acts.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'evidence' ? 'active' : ''}`}
          onClick={() => setActiveTab('evidence')}
        >
          <FolderSearch size={16} />
          3. Улики ({scenario.evidence.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'suspects' ? 'active' : ''}`}
          onClick={() => setActiveTab('suspects')}
        >
          <Users size={16} />
          4. Подозреваемые ({scenario.suspects.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'finale' ? 'active' : ''}`}
          onClick={() => setActiveTab('finale')}
        >
          <Award size={16} />
          5. Финал
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'graph' ? 'active' : ''}`}
          onClick={() => setActiveTab('graph')}
        >
          <GitBranch size={16} />
          6. Граф и Валидатор ({validation.issues.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'import_export' ? 'active' : ''}`}
          onClick={() => setActiveTab('import_export')}
        >
          <Package size={16} />
          7. Импорт / Экспорт
        </button>
      </nav>

      {activeTab === 'passport' && (
        <PassportTab
          scenario={scenario}
          availableAssets={availableAssets}
          onChange={handleScenarioChange}
          onUploadAsset={handleUploadAsset}
          onDeleteAsset={handleDeleteAsset}
        />
      )}
      {activeTab === 'acts' && (
        <ActsTab
          scenario={scenario}
          selectedActId={selectedActId}
          onSelectAct={setSelectedActId}
          onChange={handleScenarioChange}
        />
      )}
      {activeTab === 'evidence' && (
        <EvidenceTab
          scenario={scenario}
          selectedEvidenceId={selectedEvidenceId}
          availableAssets={availableAssets}
          onSelectEvidence={setSelectedEvidenceId}
          onChange={handleScenarioChange}
          onUploadAsset={handleUploadAsset}
          onDeleteAsset={handleDeleteAsset}
        />
      )}
      {activeTab === 'suspects' && (
        <SuspectsTab
          scenario={scenario}
          selectedSuspectId={selectedSuspectId}
          availableAssets={availableAssets}
          onSelectSuspect={setSelectedSuspectId}
          onChange={handleScenarioChange}
          onUploadAsset={handleUploadAsset}
          onDeleteAsset={handleDeleteAsset}
        />
      )}
      {activeTab === 'finale' && (
        <FinaleTab
          scenario={scenario}
          availableAssets={availableAssets}
          onChange={handleScenarioChange}
          onUploadAsset={handleUploadAsset}
          onDeleteAsset={handleDeleteAsset}
        />
      )}
      {activeTab === 'graph' && (
        <GraphValidatorTab
          scenario={scenario}
          validation={validation}
          onChange={handleScenarioChange}
          onNavigateTarget={handleNavigateTarget}
        />
      )}
      {activeTab === 'import_export' && (
        <ImportExportTab
          draftId={draftId}
          scenario={scenario}
          availableAssets={availableAssets}
          validation={validation}
          onReplaceDraft={handleReplaceDraft}
          onDeleteAsset={handleDeleteAsset}
        />
      )}
    </div>
  );
};
