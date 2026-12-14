import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CaseScenario } from '../types/case';
import type { DraftRecord, PackageRecord, SessionState } from '../types/session';
import { normalizeAssetPath } from './packageIO';

interface AssetRow {
  key: string;
  storageKey: string;
  path: string;
  blob: Blob;
}

interface CaseEngineDB extends DBSchema {
  packages: {
    key: string;
    value: PackageRecord;
  };
  assets: {
    key: string;
    value: AssetRow;
    indexes: { 'by-storageKey': string };
  };
  sessions: {
    key: string;
    value: SessionState;
  };
  drafts: {
    key: string;
    value: DraftRecord;
  };
}

const DB_NAME = 'case-engine-db';
const DB_VERSION = 1;
const LS_SESSION_PREFIX = 'case-engine:session:';
const LS_LAST_SESSION_KEY = 'case-engine:last-session-id';

let dbPromise: Promise<IDBPDatabase<CaseEngineDB>> | null = null;

function getDb(): Promise<IDBPDatabase<CaseEngineDB>> {
  if (!dbPromise) {
    dbPromise = openDB<CaseEngineDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('packages')) {
          db.createObjectStore('packages', { keyPath: 'storageKey' });
        }
        if (!db.objectStoreNames.contains('assets')) {
          const assetStore = db.createObjectStore('assets', { keyPath: 'key' });
          assetStore.createIndex('by-storageKey', 'storageKey');
        }
        if (!db.objectStoreNames.contains('sessions')) {
          db.createObjectStore('sessions', { keyPath: 'sessionId' });
        }
        if (!db.objectStoreNames.contains('drafts')) {
          db.createObjectStore('drafts', { keyPath: 'draftId' });
        }
      }
    });
  }
  return dbPromise;
}

function makeAssetKey(storageKey: string, relPath: string): string {
  return `${storageKey}::${relPath}`;
}

export async function savePackageWithAssets(
  storageKey: string,
  scenario: CaseScenario,
  assets: Map<string, Blob>
): Promise<PackageRecord> {
  const db = await getDb();
  const safeAssetPaths: string[] = [];

  await deleteStorageBucket(storageKey);

  const tx = db.transaction(['packages', 'assets'], 'readwrite');
  const assetStore = tx.objectStore('assets');
  for (const [rawPath, blob] of assets.entries()) {
    const norm = normalizeAssetPath(rawPath);
    if (!norm) continue;
    safeAssetPaths.push(norm);
    await assetStore.put({
      key: makeAssetKey(storageKey, norm),
      storageKey,
      path: norm,
      blob
    });
  }

  const record: PackageRecord = {
    storageKey,
    caseId: scenario.passport.case_id,
    title: scenario.passport.title,
    savedAt: Date.now(),
    scenario,
    assetPaths: safeAssetPaths
  };

  await tx.objectStore('packages').put(record);
  await tx.done;
  return record;
}

export async function loadPackage(storageKey: string): Promise<PackageRecord | null> {
  const db = await getDb();
  const record = await db.get('packages', storageKey);
  return record ?? null;
}

export async function listAssetPaths(storageKey: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllFromIndex('assets', 'by-storageKey', storageKey);
  return rows.map((r) => r.path);
}

export async function getAssetMap(storageKey: string): Promise<Map<string, Blob>> {
  const db = await getDb();
  const rows = await db.getAllFromIndex('assets', 'by-storageKey', storageKey);
  const map = new Map<string, Blob>();
  for (const row of rows) {
    map.set(row.path, row.blob);
  }
  return map;
}

export async function getAssetBlob(
  storageKey: string,
  relativePath: string
): Promise<Blob | null> {
  const norm = normalizeAssetPath(relativePath);
  if (!norm) return null;
  const db = await getDb();
  const row = await db.get('assets', makeAssetKey(storageKey, norm));
  return row?.blob ?? null;
}

export async function putAssetBlob(
  storageKey: string,
  relativePath: string,
  blob: Blob
): Promise<string | null> {
  const norm = normalizeAssetPath(relativePath);
  if (!norm) return null;
  const db = await getDb();
  await db.put('assets', {
    key: makeAssetKey(storageKey, norm),
    storageKey,
    path: norm,
    blob
  });
  return norm;
}

export async function deleteAssetBlob(
  storageKey: string,
  relativePath: string
): Promise<void> {
  const norm = normalizeAssetPath(relativePath);
  if (!norm) return;
  const db = await getDb();
  await db.delete('assets', makeAssetKey(storageKey, norm));
}

export async function deleteStorageBucket(storageKey: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['packages', 'assets'], 'readwrite');
  const assetStore = tx.objectStore('assets');
  const keys = await assetStore.index('by-storageKey').getAllKeys(storageKey);
  for (const key of keys) {
    await assetStore.delete(key);
  }
  await tx.objectStore('packages').delete(storageKey);
  await tx.done;
}

export async function copyAssetsBucket(
  fromStorageKey: string,
  toStorageKey: string
): Promise<Map<string, Blob>> {
  const map = await getAssetMap(fromStorageKey);
  const db = await getDb();
  const tx = db.transaction('assets', 'readwrite');
  const store = tx.objectStore('assets');
  const existingKeys = await store.index('by-storageKey').getAllKeys(toStorageKey);
  for (const k of existingKeys) {
    await store.delete(k);
  }
  for (const [path, blob] of map.entries()) {
    await store.put({
      key: makeAssetKey(toStorageKey, path),
      storageKey: toStorageKey,
      path,
      blob
    });
  }
  await tx.done;
  return map;
}

export async function saveSession(session: SessionState): Promise<void> {
  try {
    localStorage.setItem(`${LS_SESSION_PREFIX}${session.sessionId}`, JSON.stringify(session));
    localStorage.setItem(LS_LAST_SESSION_KEY, session.sessionId);
  } catch {
    // Ignore localStorage quota failures; IndexedDB remains authoritative
  }
  const db = await getDb();
  await db.put('sessions', session);
}

export async function loadSession(sessionId: string): Promise<SessionState | null> {
  let lsSession: SessionState | null = null;
  try {
    const raw = localStorage.getItem(`${LS_SESSION_PREFIX}${sessionId}`);
    if (raw) {
      lsSession = JSON.parse(raw) as SessionState;
    }
  } catch {
    lsSession = null;
  }

  const db = await getDb();
  const idbSession = (await db.get('sessions', sessionId)) ?? null;

  if (lsSession && idbSession) {
    return lsSession.revision > idbSession.revision ? lsSession : idbSession;
  }
  return idbSession ?? lsSession;
}

export async function listSessions(): Promise<SessionState[]> {
  const db = await getDb();
  const all = await db.getAll('sessions');
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteSession(sessionId: string): Promise<void> {
  try {
    localStorage.removeItem(`${LS_SESSION_PREFIX}${sessionId}`);
  } catch {
    // ignore
  }
  const db = await getDb();
  const existing = await db.get('sessions', sessionId);
  await db.delete('sessions', sessionId);
  if (existing?.storageKey) {
    await deleteStorageBucket(existing.storageKey);
  }
}

export async function saveDraft(draft: DraftRecord): Promise<void> {
  const db = await getDb();
  await db.put('drafts', draft);
}

export async function loadDraft(draftId: string): Promise<DraftRecord | null> {
  const db = await getDb();
  const record = await db.get('drafts', draftId);
  return record ?? null;
}

export async function listDrafts(): Promise<DraftRecord[]> {
  const db = await getDb();
  const all = await db.getAll('drafts');
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteDraft(draftId: string): Promise<void> {
  const db = await getDb();
  await db.delete('drafts', draftId);
  await deleteStorageBucket(`draft::${draftId}`);
}
