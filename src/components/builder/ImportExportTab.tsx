import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileJson,
  Package,
  Trash2,
  Upload
} from 'lucide-react';
import {
  packCaseArchive,
  parseCaseJsonText,
  triggerBlobDownload,
  unpackCaseArchive
} from '../../engine/packageIO';
import { getAssetMap } from '../../engine/storage';
import type { ValidationResult } from '../../engine/validator';
import type { CaseScenario } from '../../types/case';

export interface ImportExportTabProps {
  draftId: string;
  scenario: CaseScenario;
  availableAssets: Set<string>;
  validation: ValidationResult;
  onReplaceDraft: (scenario: CaseScenario, assets: Map<string, Blob>) => Promise<void>;
  onDeleteAsset: (path: string) => Promise<void>;
}

export const ImportExportTab: React.FC<ImportExportTabProps> = ({
  draftId,
  scenario,
  availableAssets,
  validation,
  onReplaceDraft,
  onDeleteAsset
}) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showJson, setShowJson] = useState(false);

  const formattedJson = useMemo(() => JSON.stringify(scenario, null, 2), [scenario]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);

    const lower = file.name.toLowerCase();
    if (lower.endsWith('.json')) {
      const text = await file.text();
      const parsed = parseCaseJsonText(text);
      if (!parsed.rawScenario || parsed.parseError) {
        setErrorMessage(parsed.parseError ?? 'Ошибка чтения JSON.');
        e.target.value = '';
        return;
      }
      await onReplaceDraft(parsed.rawScenario as CaseScenario, new Map());
      setStatusMessage(`Импортирован манифест "${file.name}".`);
      e.target.value = '';
      return;
    }

    const buf = await file.arrayBuffer();
    const unpacked = await unpackCaseArchive(buf);
    if (!unpacked.rawScenario || unpacked.parseError) {
      setErrorMessage(unpacked.parseError ?? 'Ошибка чтения архива.');
      e.target.value = '';
      return;
    }
    await onReplaceDraft(unpacked.rawScenario as CaseScenario, unpacked.assets);
    setStatusMessage(
      `Импортирован пакет "${file.name}" (медиафайлов: ${unpacked.assets.size}).`
    );
    e.target.value = '';
  };

  const handleExportArchive = async () => {
    const storageKey = `draft::${draftId}`;
    const assetMap = await getAssetMap(storageKey);
    const blob = await packCaseArchive(scenario, assetMap);
    const safeId = (scenario.passport.case_id || 'case').replace(/[^A-Za-z0-9_-]/g, '_');
    triggerBlobDownload(blob, `${safeId}.case`);
    setStatusMessage(`Пакет ${safeId}.case сформирован (ассетов: ${assetMap.size}).`);
  };

  const handleExportJson = () => {
    const blob = new Blob([formattedJson], { type: 'application/json;charset=utf-8' });
    const safeId = (scenario.passport.case_id || 'case').replace(/[^A-Za-z0-9_-]/g, '_');
    triggerBlobDownload(blob, `${safeId}.case.json`);
    setStatusMessage(`Файл ${safeId}.case.json выгружен.`);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setStatusMessage('JSON сценария скопирован в буфер обмена.');
    } catch {
      setErrorMessage('Не удалось скопировать в буфер обмена.');
    }
  };

  const assetList = Array.from(availableAssets).sort();

  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <div className="card stack">
        <h3>Экспорт и импорт пакета сценария</h3>

        {!validation.valid && (
          <div
            className="card"
            style={{ background: 'var(--warning-soft)', borderColor: 'var(--warning)' }}
          >
            Внимание: в сценарии обнаружены ошибки валидации ({validation.errors.length}). Экспорт
            разрешён для сохранения черновика, но запуск в «Штабе» будет заблокирован до
            исправления ошибок класса ERROR.
          </div>
        )}

        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => void handleExportArchive()}>
            <Package size={16} />
            Скачать пакет (.case)
          </button>

          <button type="button" className="btn" onClick={handleExportJson}>
            <Download size={16} />
            Скачать только case.json
          </button>

          <label className="btn">
            <Upload size={16} />
            Загрузить .case / .json в черновик
            <input
              type="file"
              accept=".case,.zip,.json"
              style={{ display: 'none' }}
              onChange={(e) => void handleImportFile(e)}
            />
          </label>
        </div>

        {statusMessage && (
          <div className="badge badge-success" style={{ padding: '0.45rem 0.7rem' }}>
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div className="badge badge-danger" style={{ padding: '0.45rem 0.7rem' }}>
            {errorMessage}
          </div>
        )}
      </div>

      <div className="card stack">
        <h3>Прикреплённые локальные файлы в черновике ({assetList.length})</h3>
        {assetList.length === 0 ? (
          <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            Локальные медиафайлы пока не добавлены. Вы можете прикрепить их во вкладках «Улики» и
            «Подозреваемые».
          </p>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Относительный путь в архиве</th>
                  <th>Удалить</th>
                </tr>
              </thead>
              <tbody>
                {assetList.map((path) => (
                  <tr key={path}>
                    <td className="mono">{path}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => void onDeleteAsset(path)}
                      >
                        <Trash2 size={13} />
                        Удалить
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card stack">
        <div className="row-between">
          <div className="row">
            <FileJson size={18} />
            <h3>Предпросмотр case.json</h3>
          </div>
          <div className="row">
            <button type="button" className="btn btn-sm" onClick={() => void handleCopyJson()}>
              <Copy size={14} />
              Копировать JSON
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowJson((prev) => !prev)}
            >
              {showJson ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              {showJson ? 'Свернуть' : 'Развернуть'}
            </button>
          </div>
        </div>

        {showJson && (
          <pre
            className="mono"
            style={{
              background: 'var(--bg-elevated)',
              padding: '0.9rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-subtle)',
              overflow: 'auto',
              maxHeight: '420px',
              fontSize: '0.8rem',
              margin: 0
            }}
          >
            {formattedJson}
          </pre>
        )}
      </div>
    </div>
  );
};
