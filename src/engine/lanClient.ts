import { packCaseArchive } from './packageIO';
import type { CaseScenario } from '../types/case';
import type {
  BoardNoteColor,
  EngineAction,
  InvestigationBoardState,
  LanPresence,
  PlayerTag,
  PlayerViewState,
  SessionState,
  SpotlightItem
} from '../types/session';

export interface LanAddressOption {
  name: string;
  address: string;
  priority: number;
}

export interface LanHealth {
  available: boolean;
  port?: number;
  addresses: LanAddressOption[];
  activeRooms?: number;
}

export interface LanSyncPayload {
  kind: 'host_sync' | 'gm_sync' | 'player_sync';
  roomId: string;
  session?: SessionState;
  playerView: PlayerViewState;
  spotlight: SpotlightItem | null;
  allowPlayerSpotlight?: boolean;
  presence: LanPresence;
  serverNow: number;
}

const HOST_TOKEN_PREFIX = 'caseflow:lan-host-token:';
const GM_TOKEN_PREFIX = 'caseflow:lan-gm-token:';
const CLIENT_ID_KEY = 'caseflow:lan-client-id';

export function getStoredHostToken(roomId: string): string | null {
  try {
    return window.sessionStorage.getItem(`${HOST_TOKEN_PREFIX}${roomId}`);
  } catch {
    return null;
  }
}

export function setStoredHostToken(roomId: string, token: string): void {
  try {
    window.sessionStorage.setItem(`${HOST_TOKEN_PREFIX}${roomId}`, token);
  } catch {
    // Ignore restricted storage contexts
  }
}

export function clearStoredHostToken(roomId: string): void {
  try {
    window.sessionStorage.removeItem(`${HOST_TOKEN_PREFIX}${roomId}`);
  } catch {
    // Ignore restricted storage contexts
  }
}

export function getStoredGmToken(roomId: string): string | null {
  try {
    return window.sessionStorage.getItem(`${GM_TOKEN_PREFIX}${roomId}`);
  } catch {
    return null;
  }
}

export function setStoredGmToken(roomId: string, token: string): void {
  try {
    window.sessionStorage.setItem(`${GM_TOKEN_PREFIX}${roomId}`, token);
  } catch {
    // Ignore restricted storage contexts
  }
}

export function clearStoredGmToken(roomId: string): void {
  try {
    window.sessionStorage.removeItem(`${GM_TOKEN_PREFIX}${roomId}`);
  } catch {
    // Ignore restricted storage contexts
  }
}

export function getLanClientId(): string {
  try {
    const existing = window.sessionStorage.getItem(CLIENT_ID_KEY);
    if (existing) return existing;
    const next = `cli-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(CLIENT_ID_KEY, next);
    return next;
  } catch {
    return `cli-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export async function checkLanHealth(): Promise<LanHealth> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1600);
    const res = await fetch('/api/lan/health', {
      cache: 'no-store',
      signal: controller.signal
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      return { available: false, addresses: [] };
    }
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return { available: false, addresses: [] };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      port?: number;
      addresses?: LanAddressOption[];
      activeRooms?: number;
    };
    if (!data.ok) return { available: false, addresses: [] };
    return {
      available: true,
      port: data.port,
      addresses: data.addresses ?? [],
      activeRooms: data.activeRooms ?? 0
    };
  } catch {
    return { available: false, addresses: [] };
  }
}

export async function createLanRoom(params: {
  scenario: CaseScenario;
  session: SessionState;
  assets: Map<string, Blob>;
}): Promise<{ roomId: string; hostToken: string }> {
  const createRes = await fetch('/api/lan/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scenario: params.scenario,
      session: params.session
    })
  });
  if (!createRes.ok) {
    const err = (await createRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Не удалось создать LAN-комнату.');
  }
  const created = (await createRes.json()) as { roomId: string; hostToken: string };

  if (params.assets.size > 0) {
    const zipBlob = await packCaseArchive(params.scenario, params.assets);
    const uploadRes = await fetch(
      `/api/lan/rooms/${encodeURIComponent(created.roomId)}/archive`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${created.hostToken}`,
          'Content-Type': 'application/zip'
        },
        body: zipBlob
      }
    );
    if (!uploadRes.ok) {
      const err = (await uploadRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error ?? 'Не удалось передать медиа-архив на LAN-сервер.');
    }
  }

  return created;
}

export async function fetchLanHostState(
  roomId: string,
  hostToken: string
): Promise<{
  roomId: string;
  scenario: CaseScenario;
  session: SessionState;
  playerView: PlayerViewState;
  spotlight: SpotlightItem | null;
  allowPlayerSpotlight?: boolean;
  presence: LanPresence;
  serverNow: number;
}> {
  const res = await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}/host`, {
    headers: { Authorization: `Bearer ${hostToken}` },
    cache: 'no-store'
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  return res.json();
}

export async function fetchLanPlayerState(roomId: string): Promise<{
  roomId: string;
  playerView: PlayerViewState;
  spotlight: SpotlightItem | null;
  allowPlayerSpotlight?: boolean;
  presence: LanPresence;
  serverNow: number;
}> {
  const res = await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}/player`, {
    cache: 'no-store'
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  return res.json();
}

export async function authenticateLanGm(roomId: string, pin: string): Promise<string> {
  const res = await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}/gm/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin })
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Неверный PIN-код.');
  }
  const data = (await res.json()) as { token: string };
  return data.token;
}

export async function fetchLanGmState(
  roomId: string,
  gmToken: string
): Promise<{
  roomId: string;
  scenario: CaseScenario;
  session: SessionState;
  spotlight: SpotlightItem | null;
  allowPlayerSpotlight?: boolean;
  presence: LanPresence;
  serverNow: number;
}> {
  const res = await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}/gm`, {
    headers: { Authorization: `Bearer ${gmToken}` },
    cache: 'no-store'
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  return res.json();
}

export async function dispatchLanAction(
  roomId: string,
  token: string,
  action: EngineAction
): Promise<{
  applied: boolean;
  openedDelta: number;
  revision: number;
  session?: SessionState;
  playerView?: PlayerViewState;
}> {
  const res = await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}/action`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ action })
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  return res.json();
}

export async function sendLanStickyNote(
  roomId: string,
  payload: { text: string; author?: string; color: BoardNoteColor; x?: number; y?: number }
): Promise<void> {
  const res = await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}/sticky-note`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Не удалось отправить стикер.');
  }
}

export async function toggleLanEvidenceTag(
  roomId: string,
  evidenceId: string,
  tag: PlayerTag
): Promise<{ ok: boolean; revision: number; tags: PlayerTag[] }> {
  const res = await fetch(
    `/api/lan/rooms/${encodeURIComponent(roomId)}/evidence-tag`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evidenceId, tag })
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Не удалось обновить метку улики.');
  }
  return res.json();
}

export async function updateLanBoard(
  roomId: string,
  board: InvestigationBoardState
): Promise<void> {
  const res = await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}/board`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ board })
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Не удалось обновить доску связей.');
  }
}

export async function clearLanBoard(roomId: string): Promise<void> {
  const res = await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}/board`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clear: true })
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Не удалось очистить доску связей.');
  }
}

export async function setLanSpotlight(
  roomId: string,
  token: string,
  spotlight: SpotlightItem | null
): Promise<void> {
  const res = await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}/spotlight`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ spotlight })
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Не удалось обновить экран ТВ.');
  }
}

export async function sendLanPlayerSpotlight(
  roomId: string,
  item: { kind: 'evidence' | 'suspect'; id: string },
  byLabel?: string
): Promise<void> {
  const res = await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}/spotlight`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spotlight: {
        kind: item.kind,
        id: item.id,
        setAt: Date.now(),
        by: 'player',
        ...(byLabel?.trim() ? { byLabel: byLabel.trim().slice(0, 28) } : {})
      }
    })
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Не удалось вывести материал на общий экран.');
  }
}

export async function updateLanRoomSettings(
  roomId: string,
  token: string,
  settings: { allowPlayerSpotlight: boolean }
): Promise<{ allowPlayerSpotlight: boolean }> {
  const res = await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}/settings`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(settings)
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Не удалось обновить настройки комнаты.');
  }
  return res.json();
}

export async function closeLanRoom(roomId: string, hostToken: string): Promise<void> {
  await fetch(`/api/lan/rooms/${encodeURIComponent(roomId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${hostToken}` }
  });
}

export function subscribeLanEvents(
  params: {
    roomId: string;
    role: 'host' | 'tv' | 'player' | 'gm';
    token?: string | null;
  },
  callbacks: {
    onSync: (payload: LanSyncPayload) => void;
    onPresence?: (presence: LanPresence) => void;
    onRoomClosed?: () => void;
    onConnectionChange?: (state: 'connected' | 'reconnecting') => void;
  }
): () => void {
  const search = new URLSearchParams({
    role: params.role,
    clientId: getLanClientId()
  });
  if (params.token) {
    search.set('token', params.token);
  }
  const source = new EventSource(
    `/api/lan/rooms/${encodeURIComponent(params.roomId)}/events?${search.toString()}`
  );

  source.addEventListener('open', () => {
    callbacks.onConnectionChange?.('connected');
  });

  source.addEventListener('sync', (evt) => {
    try {
      const parsed = JSON.parse((evt as MessageEvent).data) as LanSyncPayload;
      callbacks.onConnectionChange?.('connected');
      callbacks.onSync(parsed);
    } catch {
      // Ignore malformed SSE payload
    }
  });

  source.addEventListener('presence', (evt) => {
    try {
      const parsed = JSON.parse((evt as MessageEvent).data) as { presence: LanPresence };
      callbacks.onPresence?.(parsed.presence);
    } catch {
      // Ignore malformed SSE payload
    }
  });

  source.addEventListener('room_closed', () => {
    callbacks.onRoomClosed?.();
  });

  source.onerror = () => {
    callbacks.onConnectionChange?.('reconnecting');
  };

  return () => {
    source.close();
  };
}
