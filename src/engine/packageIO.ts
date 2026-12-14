import JSZip from 'jszip';
import type { CaseScenario } from '../types/case';
import type { SaveGameFile } from '../types/session';

export interface UnpackedPackage {
  rawScenario: unknown | null;
  assets: Map<string, Blob>;
  assetPaths: Set<string>;
  rejectedPaths: string[];
  parseError?: string;
}

const MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.json': 'application/json'
};

export function inferMimeType(path: string): string {
  const lower = path.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot === -1) return 'application/octet-stream';
  const ext = lower.slice(dot);
  return MIME_MAP[ext] ?? 'application/octet-stream';
}

export function normalizeAssetPath(rawPath: string): string | null {
  if (typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.includes('\0')) return null;

  const slashed = trimmed.replace(/\\/g, '/');
  if (slashed.startsWith('/') || /^[A-Za-z]:/.test(slashed)) {
    return null;
  }

  let cleaned = slashed;
  while (cleaned.startsWith('./')) {
    cleaned = cleaned.slice(2);
  }
  if (!cleaned) return null;

  const segments = cleaned.split('/').filter((s) => s.length > 0);
  if (segments.length === 0) return null;
  for (const seg of segments) {
    if (seg === '..' || seg === '.') {
      return null;
    }
  }
  return segments.join('/');
}

export function parseCaseJsonText(text: string): {
  rawScenario: unknown | null;
  parseError?: string;
} {
  try {
    const clean = text.replace(/^\uFEFF/, '');
    const parsed = JSON.parse(clean) as unknown;
    return { rawScenario: parsed };
  } catch (err) {
    return {
      rawScenario: null,
      parseError: err instanceof Error ? err.message : 'Ошибка разбора JSON.'
    };
  }
}

export function parseSaveGameText(
  text: string,
  expectedCaseId?: string
): { saveFile: SaveGameFile | null; error?: string } {
  try {
    const parsed = JSON.parse(text.replace(/^\uFEFF/, '')) as Partial<SaveGameFile>;
    if (
      !parsed ||
      parsed.format !== 'caseflow_save_v1' ||
      !parsed.session ||
      typeof parsed.session.caseId !== 'string' ||
      typeof parsed.session.sessionId !== 'string'
    ) {
      return { saveFile: null, error: 'Неподдерживаемый формат файла сохранения.' };
    }
    if (expectedCaseId && parsed.session.caseId !== expectedCaseId) {
      return {
        saveFile: null,
        error: `Сохранение относится к другому делу (${parsed.session.caseId}), а не к текущему (${expectedCaseId}).`
      };
    }
    return { saveFile: parsed as SaveGameFile };
  } catch (err) {
    return {
      saveFile: null,
      error: err instanceof Error ? err.message : 'Не удалось прочитать файл сохранения.'
    };
  }
}

export async function unpackCaseArchive(
  data: ArrayBuffer | Uint8Array
): Promise<UnpackedPackage> {
  const assets = new Map<string, Blob>();
  const assetPaths = new Set<string>();
  const rejectedPaths: string[] = [];

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch (err) {
    return {
      rawScenario: null,
      assets,
      assetPaths,
      rejectedPaths,
      parseError: err instanceof Error ? err.message : 'Не удалось открыть ZIP-архив.'
    };
  }

  const safeEntries: Array<{ normPath: string; entry: JSZip.JSZipObject }> = [];
  for (const [entryPath, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const rawEntryPath =
      (entry as unknown as { unsafeOriginalName?: string }).unsafeOriginalName ??
      entryPath;
    const norm = normalizeAssetPath(rawEntryPath);
    if (!norm) {
      rejectedPaths.push(rawEntryPath);
      continue;
    }
    if (norm.startsWith('__MACOSX/')) continue;
    safeEntries.push({ normPath: norm, entry });
  }

  // Strip optional single top-level wrapper folder when case.json sits inside <dir>/case.json
  let wrapperPrefix = '';
  const rootManifest = safeEntries.find((item) => item.normPath === 'case.json');
  if (!rootManifest) {
    const nestedManifest = safeEntries.find((item) => {
      const parts = item.normPath.split('/');
      return parts.length === 2 && parts[1] === 'case.json';
    });
    if (nestedManifest) {
      const candidatePrefix = `${nestedManifest.normPath.split('/')[0]}/`;
      const allSharePrefix = safeEntries.every((item) =>
        item.normPath.startsWith(candidatePrefix)
      );
      if (allSharePrefix) {
        wrapperPrefix = candidatePrefix;
      }
    }
  }

  let manifestEntry: JSZip.JSZipObject | null = null;
  for (const item of safeEntries) {
    const relative = wrapperPrefix ? item.normPath.slice(wrapperPrefix.length) : item.normPath;
    if (relative === 'case.json') {
      manifestEntry = item.entry;
      continue;
    }
    const bytes = await item.entry.async('uint8array');
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: inferMimeType(relative) });
    assets.set(relative, blob);
    assetPaths.add(relative);
  }

  if (!manifestEntry) {
    return {
      rawScenario: null,
      assets,
      assetPaths,
      rejectedPaths,
      parseError: 'В архиве не найден файл case.json.'
    };
  }

  const jsonText = await manifestEntry.async('text');
  const parsed = parseCaseJsonText(jsonText);
  return {
    rawScenario: parsed.rawScenario,
    assets,
    assetPaths,
    rejectedPaths,
    parseError: parsed.parseError
  };
}

export async function packCaseArchive(
  scenario: CaseScenario,
  assets: Map<string, Blob>
): Promise<Blob> {
  const zip = new JSZip();
  zip.file('case.json', JSON.stringify(scenario, null, 2));

  for (const [rawPath, blob] of assets.entries()) {
    const safePath = normalizeAssetPath(rawPath);
    if (!safePath || safePath === 'case.json') continue;
    zip.file(safePath, blob);
  }

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
