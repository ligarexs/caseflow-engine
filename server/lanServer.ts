import { randomBytes, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { hashPin } from '../src/engine/crypto';
import { normalizeAssetPath, unpackCaseArchive } from '../src/engine/packageIO';
import { projectPlayerView } from '../src/engine/projection';
import { applyEngineAction } from '../src/engine/stateMachine';
import { validateScenario } from '../src/engine/validator';
import type { CaseScenario } from '../src/types/case';
import type {
  BoardNoteColor,
  EngineAction,
  InvestigationBoardState,
  LanPresence,
  PlayerTag,
  PlayerViewState,
  SessionState,
  SpotlightItem
} from '../src/types/session';

export interface LanAddressOption {
  name: string;
  address: string;
  priority: number;
}

export interface LanServerOptions {
  distDir: string;
  port?: number;
  host?: string;
  tickIntervalMs?: number;
}

export interface LanServerHandle {
  server: Server;
  port: number;
  close: () => Promise<void>;
  getRoomCount: () => number;
}

type SseRole = 'host' | 'tv' | 'player' | 'gm';

interface SseSubscriber {
  subId: string;
  role: SseRole;
  clientId: string;
  res: ServerResponse;
}

interface StoredAsset {
  buffer: Buffer;
  mime: string;
}

interface LanRoom {
  roomId: string;
  hostToken: string;
  gmTokens: Set<string>;
  scenario: CaseScenario;
  session: SessionState;
  assets: Map<string, StoredAsset>;
  spotlight: SpotlightItem | null;
  allowPlayerSpotlight: boolean;
  lastPlayerSpotlightAt: number;
  subscribers: Map<string, SseSubscriber>;
}

const GM_ONLY_ACTIONS = new Set<EngineAction['type']>([
  'GM_TIMER_TOGGLE',
  'GM_TIMER_ADJUST',
  'GM_SET_ACT',
  'GM_PUBLISH_ACT_BULLETIN',
  'GM_FORCE_OPEN_EVIDENCE',
  'GM_GRANT_INTERROGATION_BONUS',
  'GM_SEND_HINT',
  'GM_REVEAL_SOLUTION'
]);

const VALID_NOTE_COLORS = new Set<BoardNoteColor>(['yellow', 'pink', 'mint', 'blue']);
const VALID_PLAYER_TAGS = new Set<PlayerTag>(['important', 'checked', 'red_herring']);

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon'
};

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

function makeToken(bytes = 24): string {
  return randomBytes(bytes).toString('hex');
}

function makeRoomId(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const raw = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    out += alphabet[raw[i] % alphabet.length];
  }
  return out;
}

function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function listLanAddresses(): LanAddressOption[] {
  const ifaces = os.networkInterfaces();
  const seen = new Set<string>();
  const results: LanAddressOption[] = [];

  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (entry.address.startsWith('169.254.')) continue;
      if (seen.has(entry.address)) continue;
      seen.add(entry.address);

      let priority = 50;
      const lowerName = name.toLowerCase();
      if (/vethernet|wsl|docker|vmware|virtualbox|vbox|hyper-v|loopback|tailscale|zerotier|hamachi/.test(lowerName)) {
        priority += 100;
      }
      if (/wi-?fi|wlan|беспровод/.test(lowerName)) {
        priority -= 30;
      }
      if (entry.address.startsWith('192.168.137.')) {
        priority -= 15;
      } else if (entry.address.startsWith('192.168.')) {
        priority -= 10;
      } else if (entry.address.startsWith('10.')) {
        priority += 0;
      } else {
        priority += 5;
      }

      results.push({ name, address: entry.address, priority });
    }
  }

  return results.sort((a, b) => a.priority - b.priority || a.address.localeCompare(b.address));
}

function sendSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  sendSecurityHeaders(res);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readBodyBuffer(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;

  return new Promise((resolve, reject) => {
    let settled = false;
    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

async function readJsonBody<T>(req: IncomingMessage, maxBytes: number): Promise<T> {
  const buf = await readBodyBuffer(req, maxBytes);
  return JSON.parse(buf.toString('utf-8')) as T;
}

function extractBearerToken(req: IncomingMessage, url: URL): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim() || null;
  }
  const qToken = url.searchParams.get('token');
  return qToken ? qToken.trim() || null : null;
}

function projectForLan(room: LanRoom, now: number = Date.now()): PlayerViewState {
  const projected = projectPlayerView(room.scenario, room.session, now);
  if (room.session.status === 'briefing') {
    return {
      ...projected,
      storageKey: `lan:${room.roomId}`,
      openEvidence: [],
      codeLockedSlots: [],
      lockedConfrontationCount: 0,
      suspects: [],
      interrogationLog: [],
      investigationBoard: { nodes: [], links: [], notes: [] }
    };
  }
  return {
    ...projected,
    storageKey: `lan:${room.roomId}`
  };
}

function computePresence(room: LanRoom): LanPresence {
  const byRoleClient = new Set<string>();
  for (const sub of room.subscribers.values()) {
    byRoleClient.add(`${sub.role}:${sub.clientId}`);
  }
  const presence: LanPresence = { host: 0, tv: 0, players: 0, gm: 0 };
  for (const key of byRoleClient) {
    const role = key.split(':', 1)[0] as SseRole;
    if (role === 'host') presence.host += 1;
    else if (role === 'tv') presence.tv += 1;
    else if (role === 'player') presence.players += 1;
    else if (role === 'gm') presence.gm += 1;
  }
  return presence;
}

function writeSseEvent(res: ServerResponse, eventName: string, data: unknown): void {
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // Broken pipe is cleaned up on close
  }
}

function broadcastPresence(room: LanRoom): void {
  const presence = computePresence(room);
  for (const sub of room.subscribers.values()) {
    writeSseEvent(sub.res, 'presence', { presence, serverNow: Date.now() });
  }
}

function broadcastRoomSync(room: LanRoom): void {
  const serverNow = Date.now();
  const playerView = projectForLan(room, serverNow);
  const presence = computePresence(room);

  for (const sub of room.subscribers.values()) {
    if (sub.role === 'host' || sub.role === 'gm') {
      writeSseEvent(sub.res, 'sync', {
        kind: sub.role === 'gm' ? 'gm_sync' : 'host_sync',
        roomId: room.roomId,
        session: room.session,
        playerView,
        spotlight: room.spotlight,
        allowPlayerSpotlight: room.allowPlayerSpotlight,
        presence,
        serverNow
      });
    } else {
      writeSseEvent(sub.res, 'sync', {
        kind: 'player_sync',
        roomId: room.roomId,
        playerView,
        spotlight: room.spotlight,
        allowPlayerSpotlight: room.allowPlayerSpotlight,
        presence,
        serverNow
      });
    }
  }
}

function isAssetAccessibleToPlayers(room: LanRoom, relPath: string): boolean {
  const briefingImg = room.scenario.passport.briefing_image_src
    ? normalizeAssetPath(room.scenario.passport.briefing_image_src)
    : null;
  if (briefingImg && briefingImg === relPath) {
    return true;
  }

  if (room.session.status === 'briefing') return false;
  if (room.session.status === 'revealed') return true;

  const senderAvatar = room.scenario.passport.authority_sender?.avatar_src
    ? normalizeAssetPath(room.scenario.passport.authority_sender.avatar_src)
    : null;
  if (senderAvatar && senderAvatar === relPath) {
    return true;
  }

  for (const suspect of room.scenario.suspects) {
    if (suspect.portrait_src && normalizeAssetPath(suspect.portrait_src) === relPath) {
      return true;
    }
  }

  const actOrderById = new Map(room.scenario.acts.map((a) => [a.id, a.order]));
  const openedSet = new Set(room.session.openedEvidenceIds);
  for (const ev of room.scenario.evidence) {
    if (!ev.media_src) continue;
    if (normalizeAssetPath(ev.media_src) !== relPath) continue;
    const evOrder = actOrderById.get(ev.act_id) ?? 1;
    if (openedSet.has(ev.id) && evOrder <= room.session.currentActOrder) {
      return true;
    }
  }

  return false;
}

export async function createLanServer(options: LanServerOptions): Promise<LanServerHandle> {
  const distRoot = path.resolve(options.distDir);
  const distRootWithSep = distRoot.endsWith(path.sep) ? distRoot : `${distRoot}${path.sep}`;
  const rooms = new Map<string, LanRoom>();

  const serveAsset = (req: IncomingMessage, res: ServerResponse, room: LanRoom, relPath: string, asset: StoredAsset) => {
    const size = asset.buffer.length;
    const baseHeaders: Record<string, string | number> = {
      'Content-Type': asset.mime,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=300'
    };
    if (asset.mime === 'image/svg+xml') {
      baseHeaders['Content-Security-Policy'] = "default-src 'none'; sandbox";
    }
    sendSecurityHeaders(res);

    const rangeHeader = req.headers.range;
    if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match || (match[1] === '' && match[2] === '')) {
        res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${size}` });
        res.end();
        return;
      }

      let start: number;
      let end: number;
      if (match[1] === '') {
        const suffixLen = Number(match[2]);
        start = Math.max(0, size - suffixLen);
        end = size - 1;
      } else {
        start = Number(match[1]);
        end = match[2] === '' ? size - 1 : Math.min(size - 1, Number(match[2]));
      }

      if (!Number.isInteger(start) || !Number.isInteger(end) || start > end || start >= size) {
        res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${size}` });
        res.end();
        return;
      }

      const chunk = asset.buffer.subarray(start, end + 1);
      res.writeHead(206, {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': chunk.length
      });
      res.end(req.method === 'HEAD' ? undefined : chunk);
      return;
    }

    res.writeHead(200, {
      ...baseHeaders,
      'Content-Length': size
    });
    res.end(req.method === 'HEAD' ? undefined : asset.buffer);
    void room;
    void relPath;
  };

  const serveStatic = async (req: IncomingMessage, res: ServerResponse, url: URL) => {
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(url.pathname);
    } catch {
      sendSecurityHeaders(res);
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad URL path');
      return;
    }

    const rel = decodedPath.replace(/^\/+/, '');
    const candidate = rel ? path.resolve(distRoot, rel) : path.join(distRoot, 'index.html');
    if (candidate !== distRoot && !candidate.startsWith(distRootWithSep)) {
      sendSecurityHeaders(res);
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    let filePath = candidate;
    try {
      const stat = await fs.stat(filePath);
      if (!stat.isFile()) {
        filePath = path.join(distRoot, 'index.html');
      }
    } catch {
      filePath = path.join(distRoot, 'index.html');
    }

    try {
      const bytes = await fs.readFile(filePath);
      const mime = getMimeType(filePath);
      const basename = path.basename(filePath).toLowerCase();
      const isNoCache =
        basename === 'index.html' || basename === 'sw.js' || basename === 'registerSW.js'.toLowerCase();
      sendSecurityHeaders(res);
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': bytes.length,
        'Cache-Control': isNoCache ? 'no-store, no-cache, must-revalidate' : 'public, max-age=3600'
      });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch {
      sendSecurityHeaders(res);
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Static bundle not built. Run npm run lan:build first.');
    }
  };

  const server = createServer((req, res) => {
    void (async () => {
      const method = (req.method ?? 'GET').toUpperCase();
      const url = new URL(req.url ?? '/', 'http://localhost');
      const pathname = url.pathname;

      if (!pathname.startsWith('/api/')) {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(res, 405, { error: 'Method not allowed' });
          return;
        }
        await serveStatic(req, res, url);
        return;
      }

      if (pathname === '/api/lan/health' && method === 'GET') {
        const addr = server.address();
        const boundPort = typeof addr === 'object' && addr ? addr.port : (options.port ?? 3000);
        sendJson(res, 200, {
          ok: true,
          port: boundPort,
          addresses: listLanAddresses(),
          activeRooms: rooms.size
        });
        return;
      }

      if (pathname === '/api/lan/rooms' && method === 'POST') {
        try {
          const body = await readJsonBody<{ scenario?: CaseScenario; session?: SessionState }>(
            req,
            10 * 1024 * 1024
          );
          if (!body?.scenario || !body?.session) {
            sendJson(res, 400, { error: 'Требуются scenario и session.' });
            return;
          }
          const validation = validateScenario(body.scenario, new Set());
          if (!validation.valid) {
            sendJson(res, 400, { error: 'Сценарий содержит ошибки валидации.', errors: validation.errors });
            return;
          }
          if (body.session.caseId !== body.scenario.passport.case_id) {
            sendJson(res, 400, { error: 'Идентификаторы дела scenario и session не совпадают.' });
            return;
          }

          let roomId = makeRoomId();
          while (rooms.has(roomId)) {
            roomId = makeRoomId();
          }

          const hostToken = makeToken(24);
          const room: LanRoom = {
            roomId,
            hostToken,
            gmTokens: new Set<string>(),
            scenario: body.scenario,
            session: { ...body.session },
            assets: new Map<string, StoredAsset>(),
            spotlight: null,
            allowPlayerSpotlight: true,
            lastPlayerSpotlightAt: 0,
            subscribers: new Map<string, SseSubscriber>()
          };
          rooms.set(roomId, room);

          sendJson(res, 201, {
            roomId,
            hostToken,
            session: room.session,
            playerView: projectForLan(room),
            allowPlayerSpotlight: room.allowPlayerSpotlight
          });
        } catch (err) {
          if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
            sendJson(res, 413, { error: 'Размер сценария превышает лимит.' });
            return;
          }
          sendJson(res, 400, { error: 'Некорректный JSON-запрос.' });
        }
        return;
      }

      const roomMatch = /^\/api\/lan\/rooms\/([A-Za-z0-9_-]+)(?:\/(.*))?$/.exec(pathname);
      if (!roomMatch) {
        sendJson(res, 404, { error: 'Маршрут не найден.' });
        return;
      }

      const roomId = decodeURIComponent(roomMatch[1]);
      const subpath = roomMatch[2] ?? '';
      const room = rooms.get(roomId);
      if (!room) {
        sendJson(res, 404, { error: 'Комната не найдена или уже закрыта.' });
        return;
      }

      const token = extractBearerToken(req, url);
      const isHost = Boolean(token && safeTokenEquals(token, room.hostToken));
      const isGm = Boolean(token && room.gmTokens.has(token));

      if (subpath === 'archive' && method === 'PUT') {
        if (!isHost) {
          sendJson(res, 401, { error: 'Требуется токен хоста.' });
          return;
        }
        try {
          const zipBytes = await readBodyBuffer(req, 150 * 1024 * 1024);
          const unpacked = await unpackCaseArchive(new Uint8Array(zipBytes));
          if (unpacked.parseError) {
            sendJson(res, 400, { error: unpacked.parseError });
            return;
          }
          const nextAssets = new Map<string, StoredAsset>();
          for (const [relPath, blob] of unpacked.assets.entries()) {
            const norm = normalizeAssetPath(relPath);
            if (!norm) continue;
            const buf = Buffer.from(await blob.arrayBuffer());
            nextAssets.set(norm, {
              buffer: buf,
              mime: blob.type || getMimeType(norm)
            });
          }
          room.assets = nextAssets;
          broadcastRoomSync(room);
          sendJson(res, 200, {
            assetCount: room.assets.size,
            rejectedPaths: unpacked.rejectedPaths
          });
        } catch (err) {
          if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
            sendJson(res, 413, { error: 'Архив превышает 150 МБ.' });
            return;
          }
          sendJson(res, 400, { error: 'Не удалось распаковать архив дела.' });
        }
        return;
      }

      if (subpath === 'host' && method === 'GET') {
        if (!isHost) {
          sendJson(res, 401, { error: 'Требуется токен хоста.' });
          return;
        }
        const serverNow = Date.now();
        sendJson(res, 200, {
          roomId: room.roomId,
          scenario: room.scenario,
          session: room.session,
          playerView: projectForLan(room, serverNow),
          spotlight: room.spotlight,
          allowPlayerSpotlight: room.allowPlayerSpotlight,
          presence: computePresence(room),
          serverNow
        });
        return;
      }

      if (subpath === 'player' && method === 'GET') {
        const serverNow = Date.now();
        sendJson(res, 200, {
          roomId: room.roomId,
          playerView: projectForLan(room, serverNow),
          spotlight: room.spotlight,
          allowPlayerSpotlight: room.allowPlayerSpotlight,
          presence: computePresence(room),
          serverNow
        });
        return;
      }

      if (subpath === 'gm/auth' && method === 'POST') {
        if (room.session.soloMode || !room.session.gmPinHash) {
          sendJson(res, 403, { error: 'В этой партии пульт ведущего отключён.' });
          return;
        }
        try {
          const body = await readJsonBody<{ pin?: string }>(req, 4096);
          const candidateHash = await hashPin(body?.pin ?? '', room.session.sessionId);
          if (!safeTokenEquals(candidateHash, room.session.gmPinHash)) {
            sendJson(res, 401, { error: 'Неверный PIN-код ведущего.' });
            return;
          }
          const gmToken = makeToken(24);
          room.gmTokens.add(gmToken);
          sendJson(res, 200, { token: gmToken });
        } catch {
          sendJson(res, 400, { error: 'Некорректный запрос авторизации GM.' });
        }
        return;
      }

      if (subpath === 'gm' && method === 'GET') {
        if (!isGm) {
          sendJson(res, 401, { error: 'Требуется авторизация ведущего.' });
          return;
        }
        const serverNow = Date.now();
        sendJson(res, 200, {
          roomId: room.roomId,
          scenario: room.scenario,
          session: room.session,
          spotlight: room.spotlight,
          allowPlayerSpotlight: room.allowPlayerSpotlight,
          presence: computePresence(room),
          serverNow
        });
        return;
      }

      if (subpath === 'action' && method === 'POST') {
        if (!isHost && !isGm) {
          sendJson(res, 401, { error: 'Требуется токен доступа.' });
          return;
        }
        try {
          const body = await readJsonBody<{ action?: EngineAction }>(req, 2 * 1024 * 1024);
          const action = body?.action;
          if (!action || typeof action.type !== 'string') {
            sendJson(res, 400, { error: 'Некорректное действие.' });
            return;
          }

          if (GM_ONLY_ACTIONS.has(action.type)) {
            if (!isGm) {
              sendJson(res, 403, { error: 'Действие доступно только пульту ведущего (GM).' });
              return;
            }
          } else if (action.type !== 'START_GAME') {
            if (!isHost) {
              sendJson(res, 403, { error: 'Командное действие доступно только основному экрану.' });
              return;
            }
          }

          const prevOpenedLen = room.session.openedEvidenceIds.length;
          const next = applyEngineAction(room.scenario, room.session, action);
          if (next === room.session) {
            sendJson(res, 200, {
              applied: false,
              openedDelta: 0,
              revision: room.session.revision
            });
            return;
          }

          room.session = next;
          broadcastRoomSync(room);
          sendJson(res, 200, {
            applied: true,
            openedDelta: next.openedEvidenceIds.length - prevOpenedLen,
            revision: next.revision,
            session: next,
            playerView: projectForLan(room)
          });
        } catch (err) {
          if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
            sendJson(res, 413, { error: 'Слишком большой размер действия.' });
            return;
          }
          sendJson(res, 400, { error: 'Ошибка обработки действия.' });
        }
        return;
      }

      if (subpath === 'sticky-note' && method === 'POST') {
        if (room.session.status === 'briefing') {
          sendJson(res, 409, { error: 'Партия ещё не началась.' });
          return;
        }
        try {
          const body = await readJsonBody<{
            text?: string;
            author?: string;
            color?: BoardNoteColor;
            x?: number;
            y?: number;
          }>(req, 4096);
          const text = typeof body?.text === 'string' ? body.text.trim() : '';
          if (!text) {
            sendJson(res, 400, { error: 'Текст заметки не может быть пустым.' });
            return;
          }
          if ((room.session.investigationBoard?.notes.length ?? 0) >= 60) {
            sendJson(res, 429, { error: 'Достигнут предел стикеров на доске (60).' });
            return;
          }
          const color: BoardNoteColor =
            body?.color && VALID_NOTE_COLORS.has(body.color) ? body.color : 'yellow';
          const x = typeof body?.x === 'number' && Number.isFinite(body.x) ? body.x : undefined;
          const y = typeof body?.y === 'number' && Number.isFinite(body.y) ? body.y : undefined;
          const next = applyEngineAction(room.scenario, room.session, {
            type: 'ADD_BOARD_STICKY_NOTE',
            text,
            author: body?.author,
            color,
            x,
            y,
            notify: x === undefined && y === undefined
          });
          if (next !== room.session) {
            room.session = next;
            broadcastRoomSync(room);
          }
          sendJson(res, 201, { ok: true, revision: room.session.revision });
        } catch {
          sendJson(res, 400, { error: 'Не удалось добавить стикер.' });
        }
        return;
      }

      if (subpath === 'evidence-tag' && method === 'POST') {
        if (room.session.status === 'briefing') {
          sendJson(res, 409, { error: 'Партия ещё не началась.' });
          return;
        }
        try {
          const body = await readJsonBody<{ evidenceId?: string; tag?: PlayerTag }>(req, 4096);
          const evidenceId = typeof body?.evidenceId === 'string' ? body.evidenceId.trim() : '';
          const tag = body?.tag;
          if (!evidenceId || !tag || !VALID_PLAYER_TAGS.has(tag)) {
            sendJson(res, 400, { error: 'Некорректная улика или статус.' });
            return;
          }

          const actOrderById = new Map(room.scenario.acts.map((a) => [a.id, a.order]));
          const ev = room.scenario.evidence.find((e) => e.id === evidenceId);
          const evOrder = ev ? (actOrderById.get(ev.act_id) ?? 1) : 999;
          const accessible =
            Boolean(ev) &&
            (room.session.status === 'revealed' ||
              (room.session.openedEvidenceIds.includes(evidenceId) &&
                evOrder <= room.session.currentActOrder));

          if (!ev || !accessible) {
            sendJson(res, 403, { error: 'Нельзя изменять метку закрытой улики.' });
            return;
          }

          const next = applyEngineAction(room.scenario, room.session, {
            type: 'TOGGLE_EVIDENCE_TAG',
            evidenceId: ev.id,
            tag
          });
          if (next !== room.session) {
            room.session = next;
            broadcastRoomSync(room);
          }
          sendJson(res, 200, {
            ok: true,
            revision: room.session.revision,
            tags: room.session.evidenceTags[ev.id] ?? []
          });
        } catch {
          sendJson(res, 400, { error: 'Не удалось обновить метку улики.' });
        }
        return;
      }

      if (subpath === 'board' && method === 'POST') {
        if (room.session.status === 'briefing') {
          sendJson(res, 409, { error: 'Партия ещё не началась.' });
          return;
        }
        try {
          const body = await readJsonBody<{
            clear?: boolean;
            board?: InvestigationBoardState;
          }>(req, 512 * 1024);
          let next: SessionState;
          if (body?.clear === true) {
            next = applyEngineAction(room.scenario, room.session, {
              type: 'CLEAR_INVESTIGATION_BOARD'
            });
          } else {
            if (!body?.board || typeof body.board !== 'object') {
              sendJson(res, 400, { error: 'Некорректное состояние доски.' });
              return;
            }
            const suspectIds = new Set(room.scenario.suspects.map((s) => s.id));
            const actOrderById = new Map(room.scenario.acts.map((a) => [a.id, a.order]));
            const openedSet = new Set(room.session.openedEvidenceIds);
            const allowedEvidenceIds = new Set(
              room.scenario.evidence
                .filter(
                  (ev) =>
                    room.session.status === 'revealed' ||
                    (openedSet.has(ev.id) &&
                      (actOrderById.get(ev.act_id) ?? 1) <= room.session.currentActOrder)
                )
                .map((ev) => ev.id)
            );
            const rawNodes = Array.isArray(body.board.nodes) ? body.board.nodes : [];
            const filteredNodes = rawNodes.filter(
              (n) =>
                n &&
                typeof n === 'object' &&
                ((n.kind === 'suspect' && suspectIds.has(n.refId)) ||
                  (n.kind === 'evidence' && allowedEvidenceIds.has(n.refId)))
            );
            next = applyEngineAction(room.scenario, room.session, {
              type: 'UPDATE_INVESTIGATION_BOARD',
              board: {
                nodes: filteredNodes,
                links: Array.isArray(body.board.links) ? body.board.links : [],
                notes: Array.isArray(body.board.notes) ? body.board.notes : []
              }
            });
          }
          if (next !== room.session) {
            room.session = next;
            broadcastRoomSync(room);
          }
          sendJson(res, 200, { ok: true, revision: room.session.revision });
        } catch (err) {
          if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
            sendJson(res, 413, { error: 'Размер доски превышает допустимый лимит.' });
            return;
          }
          sendJson(res, 400, { error: 'Не удалось обновить доску связей.' });
        }
        return;
      }

      if (subpath === 'settings' && method === 'POST') {
        if (!isHost && !isGm) {
          sendJson(res, 401, { error: 'Требуется токен хоста или ведущего.' });
          return;
        }
        try {
          const body = await readJsonBody<{ allowPlayerSpotlight?: boolean }>(req, 2048);
          if (typeof body?.allowPlayerSpotlight === 'boolean') {
            room.allowPlayerSpotlight = body.allowPlayerSpotlight;
          }
          broadcastRoomSync(room);
          sendJson(res, 200, { allowPlayerSpotlight: room.allowPlayerSpotlight });
        } catch {
          sendJson(res, 400, { error: 'Некорректные настройки комнаты.' });
        }
        return;
      }

      if (subpath === 'spotlight' && method === 'POST') {
        const privileged = isHost || isGm;
        if (!privileged) {
          if (!room.allowPlayerSpotlight) {
            sendJson(res, 403, {
              error: 'Вывод материалов на общий экран с устройств игроков сейчас запрещён ведущим.'
            });
            return;
          }
          if (room.session.status === 'briefing') {
            sendJson(res, 403, { error: 'Дождитесь начала расследования.' });
            return;
          }
        }
        try {
          const body = await readJsonBody<{ spotlight?: SpotlightItem | null }>(req, 4096);
          const item = body?.spotlight ?? null;
          if (!privileged && (!item || (item.kind !== 'evidence' && item.kind !== 'suspect'))) {
            sendJson(res, 400, {
              error: 'Игроки могут выводить на ТВ только открытые улики и досье.'
            });
            return;
          }
          if (!privileged) {
            const now = Date.now();
            if (now - room.lastPlayerSpotlightAt < 1500) {
              sendJson(res, 429, {
                error: 'Подождите пару секунд перед следующим выводом материала на ТВ.'
              });
              return;
            }
          }
          if (item && item.kind === 'evidence') {
            const actOrderById = new Map(room.scenario.acts.map((a) => [a.id, a.order]));
            const ev = room.scenario.evidence.find((e) => e.id === item.id);
            const evOrder = ev ? actOrderById.get(ev.act_id) ?? 1 : 999;
            const accessible =
              room.session.status === 'revealed' ||
              (room.session.openedEvidenceIds.includes(item.id) &&
                evOrder <= room.session.currentActOrder);
            if (!ev || !accessible) {
              sendJson(res, 403, { error: 'Нельзя вывести на экран закрытую улику.' });
              return;
            }
          } else if (item && item.kind === 'suspect') {
            if (!room.scenario.suspects.some((s) => s.id === item.id)) {
              sendJson(res, 404, { error: 'Фигурант не найден.' });
              return;
            }
          }

          const now = Date.now();
          if (!privileged) {
            room.lastPlayerSpotlightAt = now;
          }
          const byLabel =
            !privileged && typeof (item as { byLabel?: unknown })?.byLabel === 'string'
              ? (item as { byLabel: string }).byLabel.trim().slice(0, 28) || undefined
              : undefined;

          room.spotlight = item
            ? item.kind === 'board'
              ? {
                  kind: 'board',
                  setAt: now,
                  by: isGm ? 'gm' : 'host'
                }
              : {
                  kind: item.kind,
                  id: item.id,
                  setAt: now,
                  by: isGm ? 'gm' : isHost ? 'host' : 'player',
                  ...(byLabel ? { byLabel } : {})
                }
            : null;
          broadcastRoomSync(room);
          sendJson(res, 200, { spotlight: room.spotlight });
        } catch {
          sendJson(res, 400, { error: 'Некорректный spotlight-запрос.' });
        }
        return;
      }

      if (subpath === '' && method === 'DELETE') {
        if (!isHost) {
          sendJson(res, 401, { error: 'Закрыть LAN-доступ может только основной экран.' });
          return;
        }
        for (const sub of room.subscribers.values()) {
          writeSseEvent(sub.res, 'room_closed', { reason: 'closed_by_host' });
          sub.res.end();
        }
        room.subscribers.clear();
        rooms.delete(roomId);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (subpath === 'events' && method === 'GET') {
        const rawRole = url.searchParams.get('role');
        const role: SseRole =
          rawRole === 'host' || rawRole === 'tv' || rawRole === 'gm' ? rawRole : 'player';
        if (role === 'host' && !isHost) {
          sendJson(res, 401, { error: 'Требуется токен хоста.' });
          return;
        }
        if (role === 'gm' && !isGm) {
          sendJson(res, 401, { error: 'Требуется токен ведущего.' });
          return;
        }

        const clientId = (url.searchParams.get('clientId') ?? makeToken(6)).slice(0, 48);
        const subId = makeToken(8);
        sendSecurityHeaders(res);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive'
        });

        const sub: SseSubscriber = { subId, role, clientId, res };
        room.subscribers.set(subId, sub);

        const now = Date.now();
        const playerView = projectForLan(room, now);
        const presence = computePresence(room);
        if (role === 'host' || role === 'gm') {
          writeSseEvent(res, 'sync', {
            kind: role === 'gm' ? 'gm_sync' : 'host_sync',
            roomId: room.roomId,
            session: room.session,
            playerView,
            spotlight: room.spotlight,
            allowPlayerSpotlight: room.allowPlayerSpotlight,
            presence,
            serverNow: now
          });
        } else {
          writeSseEvent(res, 'sync', {
            kind: 'player_sync',
            roomId: room.roomId,
            playerView,
            spotlight: room.spotlight,
            allowPlayerSpotlight: room.allowPlayerSpotlight,
            presence,
            serverNow: now
          });
        }
        broadcastPresence(room);

        req.on('close', () => {
          room.subscribers.delete(subId);
          broadcastPresence(room);
        });
        return;
      }

      if (subpath.startsWith('assets/') && (method === 'GET' || method === 'HEAD')) {
        let rawAssetPath: string;
        try {
          rawAssetPath = decodeURIComponent(subpath.slice('assets/'.length));
        } catch {
          sendJson(res, 400, { error: 'Некорректный путь к медиа.' });
          return;
        }

        const normPath = normalizeAssetPath(rawAssetPath);
        if (!normPath) {
          sendJson(res, 400, { error: 'Небезопасный путь к медиа.' });
          return;
        }

        const asset = room.assets.get(normPath);
        if (!asset) {
          sendJson(res, 404, { error: 'Медиафайл не найден.' });
          return;
        }

        if (!isGm && !isAssetAccessibleToPlayers(room, normPath)) {
          sendJson(res, 403, { error: 'Материал ещё не открыт команде.' });
          return;
        }

        serveAsset(req, res, room, normPath, asset);
        return;
      }

      sendJson(res, 404, { error: 'Метод или маршрут не поддерживается.' });
    })();
  });

  const pingTimer = setInterval(() => {
    for (const room of rooms.values()) {
      for (const sub of room.subscribers.values()) {
        try {
          sub.res.write(': ping\n\n');
        } catch {
          // Cleaned up on close
        }
      }
    }
  }, 20_000);
  pingTimer.unref();

  const tickMs = options.tickIntervalMs ?? 500;
  const tickTimer = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.session.status !== 'active') continue;
      const next = applyEngineAction(room.scenario, room.session, { type: 'TICK' }, now);
      if (next !== room.session) {
        room.session = next;
        broadcastRoomSync(room);
      }
    }
  }, tickMs);
  tickTimer.unref();

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 3000, options.host ?? '0.0.0.0', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const boundPort = typeof addr === 'object' && addr ? addr.port : (options.port ?? 3000);

  return {
    server,
    port: boundPort,
    getRoomCount: () => rooms.size,
    close: async () => {
      clearInterval(pingTimer);
      clearInterval(tickTimer);
      for (const room of rooms.values()) {
        for (const sub of room.subscribers.values()) {
          try {
            sub.res.end();
          } catch {
            // Ignore shutdown errors
          }
        }
        room.subscribers.clear();
      }
      rooms.clear();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  };
}
