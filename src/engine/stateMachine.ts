import type { Act, CaseScenario, Evidence } from '../types/case';
import type {
  BoardLink,
  BoardLinkColor,
  BoardNode,
  BoardNoteColor,
  BoardStickyNote,
  EngineAction,
  InterrogationLogEntry,
  InvestigationBoardState,
  PlayerTag,
  SessionEventLogEntry,
  SessionNotification,
  SessionState
} from '../types/session';
import { generateId } from './crypto';
import { normalizeActBulletin, normalizeCulpritIds } from './validator';

export const NEUTRAL_CONFRONTATION_RESPONSE =
  'Подозреваемый изучает представленный материал, но не дает никаких новых сведений.';

export const BOARD_CANVAS_WIDTH = 2400;
export const BOARD_CANVAS_HEIGHT = 1500;
const BOARD_MAX_X = BOARD_CANVAS_WIDTH - 220;
const BOARD_MAX_Y = BOARD_CANVAS_HEIGHT - 160;
const BOARD_MAX_NOTES = 60;
const BOARD_MAX_LINKS = 200;
const VALID_LINK_COLORS = new Set<BoardLinkColor>(['red', 'green', 'amber', 'blue']);
const VALID_NOTE_COLORS = new Set<BoardNoteColor>(['yellow', 'pink', 'mint', 'blue']);

export const EMPTY_INVESTIGATION_BOARD: InvestigationBoardState = {
  nodes: [],
  links: [],
  notes: []
};

function clampCoord(val: number, max: number): number {
  if (!Number.isFinite(val)) return 100;
  return Math.max(0, Math.min(max, Math.round(val)));
}

function clampRotation(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(-6, Math.min(6, Number(val.toFixed(2))));
}

export function computeBoardTilt(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const normalized = (Math.abs(hash) % 45) / 10 - 2.2;
  return Number(normalized.toFixed(2));
}

export function sanitizeInvestigationBoard(
  raw: InvestigationBoardState | undefined | null
): InvestigationBoardState {
  if (!raw) {
    return { nodes: [], links: [], notes: [] };
  }

  const seenNodeKeys = new Set<string>();
  const nodes: BoardNode[] = [];
  if (Array.isArray(raw.nodes)) {
    for (const item of raw.nodes) {
      if (!item || (item.kind !== 'evidence' && item.kind !== 'suspect') || !item.refId) continue;
      const key = `${item.kind === 'evidence' ? 'ev' : 'sus'}:${item.refId}`;
      if (seenNodeKeys.has(key)) continue;
      seenNodeKeys.add(key);
      nodes.push({
        key,
        kind: item.kind,
        refId: item.refId,
        x: clampCoord(item.x, BOARD_MAX_X),
        y: clampCoord(item.y, BOARD_MAX_Y),
        rotation: clampRotation(item.rotation),
        zIndex: Number.isFinite(item.zIndex) ? Math.max(1, Math.round(item.zIndex)) : nodes.length + 1
      });
    }
  }

  const seenNoteIds = new Set<string>();
  const notes: BoardStickyNote[] = [];
  if (Array.isArray(raw.notes)) {
    for (const item of raw.notes) {
      if (notes.length >= BOARD_MAX_NOTES) break;
      if (!item || !item.id || seenNoteIds.has(item.id)) continue;
      seenNoteIds.add(item.id);
      const color: BoardNoteColor = VALID_NOTE_COLORS.has(item.color) ? item.color : 'yellow';
      const author = item.author ? item.author.trim().slice(0, 24) : undefined;
      notes.push({
        id: item.id,
        x: clampCoord(item.x, BOARD_MAX_X),
        y: clampCoord(item.y, BOARD_MAX_Y),
        text: typeof item.text === 'string' ? item.text.slice(0, 180) : '',
        color,
        ...(author ? { author } : {}),
        rotation: clampRotation(item.rotation),
        zIndex: Number.isFinite(item.zIndex) ? Math.max(1, Math.round(item.zIndex)) : notes.length + 1,
        createdAt: Number.isFinite(item.createdAt) ? item.createdAt : 0
      });
    }
  }

  const validAnchorKeys = new Set<string>(seenNodeKeys);
  for (const id of seenNoteIds) {
    validAnchorKeys.add(`note:${id}`);
  }

  const seenPairs = new Set<string>();
  const links: BoardLink[] = [];
  if (Array.isArray(raw.links)) {
    for (const item of raw.links) {
      if (links.length >= BOARD_MAX_LINKS) break;
      if (!item || !item.id || !item.fromKey || !item.toKey) continue;
      if (item.fromKey === item.toKey) continue;
      if (!validAnchorKeys.has(item.fromKey) || !validAnchorKeys.has(item.toKey)) continue;
      const pairKey =
        item.fromKey < item.toKey
          ? `${item.fromKey}<->${item.toKey}`
          : `${item.toKey}<->${item.fromKey}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      const color: BoardLinkColor = VALID_LINK_COLORS.has(item.color) ? item.color : 'red';
      links.push({
        id: item.id,
        fromKey: item.fromKey,
        toKey: item.toKey,
        color,
        label: typeof item.label === 'string' ? item.label.trim().slice(0, 40) : ''
      });
    }
  }

  return { nodes, links, notes };
}

function getSortedActs(scenario: CaseScenario): Act[] {
  return [...scenario.acts].sort((a, b) => a.order - b.order);
}

function getActByOrder(scenario: CaseScenario, order: number): Act | undefined {
  return scenario.acts.find((act) => act.order === order);
}

function getActOrderMap(scenario: CaseScenario): Map<string, number> {
  return new Map(scenario.acts.map((act) => [act.id, act.order]));
}

export function getInterrogationMinActOrder(scenario: CaseScenario): number {
  const actOrderById = getActOrderMap(scenario);
  const explicit = scenario.passport.mode.interrogation_min_act;
  if (explicit) {
    const explicitOrder = actOrderById.get(explicit);
    if (typeof explicitOrder === 'number') {
      return explicitOrder;
    }
  }

  const unlockingOrders: number[] = [];
  const allOrders: number[] = [];
  for (const suspect of scenario.suspects) {
    for (const rule of suspect.confrontations) {
      const ord = actOrderById.get(rule.min_act);
      if (typeof ord !== 'number') continue;
      allOrders.push(ord);
      if (rule.unlocks_evidence_id) {
        unlockingOrders.push(ord);
      }
    }
  }

  if (unlockingOrders.length > 0) {
    return Math.min(...unlockingOrders);
  }
  if (allOrders.length > 0) {
    return Math.min(...allOrders);
  }
  return 1;
}

function getInitialOpenEvidenceForAct(scenario: CaseScenario, act: Act): string[] {
  const fromAct = new Set(act.open_evidence ?? []);
  for (const ev of scenario.evidence) {
    if (ev.act_id === act.id && ev.initial_status === 'open') {
      fromAct.add(ev.id);
    }
  }
  return Array.from(fromAct);
}

function pushNotification(
  list: SessionNotification[],
  kind: SessionNotification['kind'],
  title: string,
  message: string,
  now: number
): SessionNotification[] {
  const next: SessionNotification = {
    id: generateId('notif'),
    timestamp: now,
    kind,
    title,
    message
  };
  return [next, ...list].slice(0, 12);
}

function pushEvent(
  list: SessionEventLogEntry[],
  actor: SessionEventLogEntry['actor'],
  message: string,
  now: number
): SessionEventLogEntry[] {
  const next: SessionEventLogEntry = {
    id: generateId('evt'),
    timestamp: now,
    actor,
    message
  };
  return [next, ...list].slice(0, 150);
}

export function getEffectiveRemainingMs(
  state: SessionState,
  now: number = Date.now()
): number {
  if (state.timerDurationMs <= 0) return 0;
  if (!state.timerRunning || state.timerAnchorAt === null) {
    return Math.max(0, state.timerRemainingMs);
  }
  const elapsed = Math.max(0, now - state.timerAnchorAt);
  return Math.max(0, state.timerRemainingMs - elapsed);
}

export function getEffectiveActElapsedMs(
  state: SessionState,
  now: number = Date.now()
): number {
  const base = state.actElapsedMs ?? 0;
  if (state.status !== 'active' || state.actAnchorAt === null) {
    return base;
  }
  return base + Math.max(0, now - state.actAnchorAt);
}

export function createInitialSession(params: {
  sessionId: string;
  storageKey: string;
  scenario: CaseScenario;
  soloMode: boolean;
  gmPinHash: string | null;
  now?: number;
}): SessionState {
  const now = params.now ?? Date.now();
  const sortedActs = getSortedActs(params.scenario);
  const firstAct = sortedActs[0];
  const timerDurationMs = Math.max(0, params.scenario.passport.timer_minutes) * 60_000;
  const initialOpen = firstAct
    ? getInitialOpenEvidenceForAct(params.scenario, firstAct)
    : [];

  return {
    sessionId: params.sessionId,
    caseId: params.scenario.passport.case_id,
    storageKey: params.storageKey,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    soloMode: params.soloMode,
    gmPinHash: params.gmPinHash,
    status: 'briefing',
    currentActOrder: firstAct?.order ?? 1,
    actStartedAt: null,
    actElapsedMs: 0,
    actAnchorAt: null,
    timerDurationMs,
    timerRemainingMs: timerDurationMs,
    timerRunning: false,
    timerAnchorAt: null,
    timerExpiredNotified: false,
    openedEvidenceIds: initialOpen,
    seenEvidenceIds: [...initialOpen],
    revealedHintEvidenceIds: [],
    askedBasicQaKeys: [],
    triggeredConfrontationKeys: [],
    gmBonusBasicQuestions: {},
    gmBonusConfrontations: {},
    interrogationLog: [],
    eventLog: [
      {
        id: generateId('evt'),
        timestamp: now,
        actor: 'system',
        message: `Сессия создана для дела "${params.scenario.passport.title}".`
      }
    ],
    notifications: [],
    publishedBulletinActIds: [],
    publishedBulletinTimes: {},
    teamNotes: '',
    evidenceTags: {},
    documentHighlights: {},
    schemaAnnotations: {},
    investigationBoard: { nodes: [], links: [], notes: [] },
    finaleSubmission: null,
    debriefShowAllEvidence: false
  };
}

export interface SuspectQuotaSummary {
  askedBasicCount: number;
  maxBasicQuestions: number | null;
  usedConfrontationEvidenceIds: string[];
  matchedConfrontationEvidenceIds: string[];
  triedThisActEvidenceIds: string[];
  maxConfrontations: number | null;
}

export function getSuspectQuotaSummary(
  scenario: CaseScenario,
  session: SessionState,
  suspectId: string
): SuspectQuotaSummary {
  const baseBasic = scenario.passport.mode.max_basic_questions_per_suspect;
  const maxBasicQuestions =
    typeof baseBasic === 'number'
      ? Math.max(0, baseBasic + (session.gmBonusBasicQuestions?.[suspectId] ?? 0))
      : null;

  const baseConfront = scenario.passport.mode.max_confrontations_per_suspect;
  const maxConfrontations =
    typeof baseConfront === 'number'
      ? Math.max(0, baseConfront + (session.gmBonusConfrontations?.[suspectId] ?? 0))
      : null;

  const askedBasicCount = new Set(
    session.askedBasicQaKeys.filter((k) => k.startsWith(`${suspectId}::`))
  ).size;

  const usedSet = new Set<string>();
  const matchedSet = new Set<string>();
  const triedThisActSet = new Set<string>();

  for (const entry of session.interrogationLog) {
    if (entry.suspectId !== suspectId || entry.type !== 'confrontation') continue;
    usedSet.add(entry.questionOrEvidenceId);
    if (entry.matched) {
      matchedSet.add(entry.questionOrEvidenceId);
    } else if ((entry.actOrder ?? -1) === session.currentActOrder) {
      triedThisActSet.add(entry.questionOrEvidenceId);
    }
  }

  return {
    askedBasicCount,
    maxBasicQuestions,
    usedConfrontationEvidenceIds: Array.from(usedSet),
    matchedConfrontationEvidenceIds: Array.from(matchedSet),
    triedThisActEvidenceIds: Array.from(triedThisActSet).filter((id) => !matchedSet.has(id)),
    maxConfrontations
  };
}

function addOpenedEvidence(list: string[], evidenceId: string): { next: string[]; added: boolean } {
  if (list.includes(evidenceId)) {
    return { next: list, added: false };
  }
  return { next: [...list, evidenceId], added: true };
}

function publishBulletinForAct(
  scenario: CaseScenario,
  state: SessionState,
  act: Act | undefined,
  now: number,
  forceRebroadcast: boolean
): { nextState: SessionState; published: boolean } {
  if (!act) return { nextState: state, published: false };
  const bulletin = normalizeActBulletin(act.authority_bulletin);
  if (!bulletin) return { nextState: state, published: false };

  const existingIds = state.publishedBulletinActIds ?? [];
  const alreadyPublished = existingIds.includes(act.id);
  if (alreadyPublished && !forceRebroadcast) {
    return { nextState: state, published: false };
  }

  const senderName =
    scenario.passport.authority_sender?.name?.trim() || 'Официальная сводка';
  const notifTitle = bulletin.title
    ? `${senderName}: ${bulletin.title}`
    : `${senderName} (${act.id})`;

  const nextIds = alreadyPublished ? existingIds : [...existingIds, act.id];
  const nextTimes = {
    ...(state.publishedBulletinTimes ?? {}),
    [act.id]: state.publishedBulletinTimes?.[act.id] ?? now
  };

  return {
    published: true,
    nextState: {
      ...state,
      publishedBulletinActIds: nextIds,
      publishedBulletinTimes: nextTimes,
      notifications: pushNotification(
        state.notifications,
        'bulletin',
        notifTitle,
        bulletin.message,
        now
      ),
      eventLog: pushEvent(
        state.eventLog,
        state.soloMode ? 'system' : 'gm',
        `Опубликована сводка к акту ${act.order}: «${notifTitle}».`,
        now
      )
    }
  };
}

function transitionToAct(
  scenario: CaseScenario,
  state: SessionState,
  targetOrder: number,
  actor: 'system' | 'team' | 'gm',
  now: number,
  publishBulletin = true
): SessionState {
  const sortedActs = getSortedActs(scenario);
  const maxOrder = sortedActs[sortedActs.length - 1]?.order ?? 1;
  const clampedOrder = Math.max(1, Math.min(targetOrder, maxOrder));
  if (clampedOrder === state.currentActOrder) {
    return state;
  }

  let nextOpened = [...state.openedEvidenceIds];
  let nextSeen = [...state.seenEvidenceIds];
  const unlockedActs: Act[] = [];

  for (const act of sortedActs) {
    if (act.order <= clampedOrder) {
      if (act.order > state.currentActOrder) {
        unlockedActs.push(act);
      }
      for (const evId of getInitialOpenEvidenceForAct(scenario, act)) {
        if (!nextOpened.includes(evId)) {
          nextOpened.push(evId);
        }
        if (act.order < clampedOrder && !nextSeen.includes(evId)) {
          nextSeen.push(evId);
        }
      }
    }
  }

  const targetAct = getActByOrder(scenario, clampedOrder);
  const actTitle = targetAct ? `${targetAct.id}: ${targetAct.title}` : `Акт ${clampedOrder}`;

  let working: SessionState = {
    ...state,
    currentActOrder: clampedOrder,
    actStartedAt: now,
    actElapsedMs: 0,
    actAnchorAt: state.status === 'active' && (state.timerRunning || state.timerDurationMs === 0) ? now : null,
    openedEvidenceIds: nextOpened,
    seenEvidenceIds: nextSeen,
    notifications: pushNotification(
      state.notifications,
      'act',
      `Начался ${actTitle}`,
      targetAct?.goal ?? 'Открыты материалы новой фазы расследования.',
      now
    ),
    eventLog: pushEvent(
      state.eventLog,
      actor,
      `Переход к акту ${clampedOrder} (${unlockedActs.map((a) => a.id).join(', ') || actTitle}).`,
      now
    )
  };

  if (publishBulletin && targetAct) {
    working = publishBulletinForAct(scenario, working, targetAct, now, false).nextState;
  }

  return working;
}

function checkKeyEvidenceActAdvance(
  scenario: CaseScenario,
  state: SessionState,
  now: number
): SessionState {
  if (state.status !== 'active') return state;
  const currentAct = getActByOrder(scenario, state.currentActOrder);
  if (!currentAct || currentAct.trigger !== 'key_evidence') return state;

  const sortedActs = getSortedActs(scenario);
  const maxOrder = sortedActs[sortedActs.length - 1]?.order ?? 1;
  if (state.currentActOrder >= maxOrder) return state;

  const requiredIds = currentAct.trigger_evidence_ids ?? [];
  if (requiredIds.length === 0) return state;

  const allOpened = requiredIds.every((id) => state.openedEvidenceIds.includes(id));
  if (!allOpened) return state;

  return transitionToAct(scenario, state, state.currentActOrder + 1, 'system', now);
}

function evaluateClockAndTriggers(
  scenario: CaseScenario,
  state: SessionState,
  now: number
): { nextState: SessionState; changed: boolean } {
  if (state.status !== 'active') {
    return { nextState: state, changed: false };
  }

  let working = state;
  let changed = false;

  if (working.timerDurationMs > 0 && working.timerRunning) {
    const remaining = getEffectiveRemainingMs(working, now);
    if (remaining === 0 && !working.timerExpiredNotified) {
      working = {
        ...working,
        timerRemainingMs: 0,
        timerRunning: false,
        timerAnchorAt: null,
        actElapsedMs: getEffectiveActElapsedMs(working, now),
        actAnchorAt: null,
        timerExpiredNotified: true,
        notifications: pushNotification(
          working.notifications,
          'warning',
          'Время расследования истекло',
          'Таймер дошел до 00:00. Команда может завершить изучение материалов и сдать финальный рапорт.',
          now
        ),
        eventLog: pushEvent(working.eventLog, 'system', 'Истек глобальный таймер партии.', now)
      };
      changed = true;
    }
  }

  // Check timer-triggered act progression
  const sortedActs = getSortedActs(scenario);
  const maxOrder = sortedActs[sortedActs.length - 1]?.order ?? 1;
  const currentAct = getActByOrder(scenario, working.currentActOrder);
  if (
    currentAct &&
    currentAct.trigger === 'timer' &&
    working.currentActOrder < maxOrder &&
    typeof currentAct.recommended_duration_minutes === 'number' &&
    currentAct.recommended_duration_minutes > 0
  ) {
    const elapsedMs = getEffectiveActElapsedMs(working, now);
    const thresholdMs = currentAct.recommended_duration_minutes * 60_000;
    if (elapsedMs >= thresholdMs) {
      working = transitionToAct(
        scenario,
        working,
        working.currentActOrder + 1,
        'system',
        now
      );
      changed = true;
    }
  }

  return { nextState: working, changed };
}

function commit(state: SessionState, now: number): SessionState {
  return {
    ...state,
    revision: state.revision + 1,
    updatedAt: now
  };
}

export function applyEngineAction(
  scenario: CaseScenario,
  state: SessionState,
  action: EngineAction,
  now: number = Date.now()
): SessionState {
  const actOrderById = getActOrderMap(scenario);
  const evidenceById = new Map<string, Evidence>(scenario.evidence.map((e) => [e.id, e]));
  const sortedActs = getSortedActs(scenario);
  const maxOrder = sortedActs[sortedActs.length - 1]?.order ?? 1;

  switch (action.type) {
    case 'START_GAME': {
      if (state.status !== 'briefing') return state;
      const hasTimer = state.timerDurationMs > 0 && state.timerRemainingMs > 0;
      let working: SessionState = {
        ...state,
        status: 'active',
        actStartedAt: now,
        actElapsedMs: 0,
        actAnchorAt: now,
        timerRunning: hasTimer,
        timerAnchorAt: hasTimer ? now : null,
        eventLog: pushEvent(state.eventLog, 'system', 'Расследование начато.', now)
      };
      if (state.soloMode) {
        const currentAct = getActByOrder(scenario, working.currentActOrder);
        working = publishBulletinForAct(scenario, working, currentAct, now, false).nextState;
      }
      return commit(working, now);
    }

    case 'TICK': {
      const { nextState, changed } = evaluateClockAndTriggers(scenario, state, now);
      return changed ? commit(nextState, now) : state;
    }

    case 'GM_TIMER_TOGGLE': {
      if (state.status === 'submitted' || state.status === 'revealed') return state;
      if (state.status === 'briefing') {
        const hasTimer = state.timerDurationMs > 0 && state.timerRemainingMs > 0;
        return commit(
          {
            ...state,
            status: 'active',
            actStartedAt: now,
            actElapsedMs: 0,
            actAnchorAt: now,
            timerRunning: hasTimer,
            timerAnchorAt: hasTimer ? now : null,
            eventLog: pushEvent(state.eventLog, 'gm', 'Ведущий запустил игру и таймер.', now)
          },
          now
        );
      }

      if (state.timerRunning) {
        const remaining = getEffectiveRemainingMs(state, now);
        const actElapsed = getEffectiveActElapsedMs(state, now);
        return commit(
          {
            ...state,
            timerRemainingMs: remaining,
            timerRunning: false,
            timerAnchorAt: null,
            actElapsedMs: actElapsed,
            actAnchorAt: null,
            eventLog: pushEvent(state.eventLog, 'gm', 'Ведущий поставил таймер на паузу.', now)
          },
          now
        );
      }

      const canRun = state.timerDurationMs > 0 && state.timerRemainingMs > 0;
      return commit(
        {
          ...state,
          timerRunning: canRun,
          timerAnchorAt: canRun ? now : null,
          actAnchorAt: now,
          eventLog: pushEvent(state.eventLog, 'gm', 'Ведущий возобновил таймер.', now)
        },
        now
      );
    }

    case 'GM_TIMER_ADJUST': {
      if (state.status === 'submitted' || state.status === 'revealed') return state;
      const currentRemaining = getEffectiveRemainingMs(state, now);
      const nextRemaining = Math.max(0, currentRemaining + action.deltaMinutes * 60_000);
      const nextDuration = Math.max(state.timerDurationMs, nextRemaining);
      const keepRunning = state.timerRunning && nextRemaining > 0;
      const label = action.deltaMinutes >= 0 ? `+${action.deltaMinutes}` : `${action.deltaMinutes}`;
      return commit(
        {
          ...state,
          timerDurationMs: nextDuration,
          timerRemainingMs: nextRemaining,
          timerRunning: keepRunning,
          timerAnchorAt: keepRunning ? now : null,
          timerExpiredNotified: nextRemaining === 0 ? state.timerExpiredNotified : false,
          eventLog: pushEvent(
            state.eventLog,
            'gm',
            `Ведущий скорректировал таймер на ${label} мин.`,
            now
          )
        },
        now
      );
    }

    case 'GM_SET_ACT': {
      if (state.status === 'submitted' || state.status === 'revealed') return state;
      const next = transitionToAct(
        scenario,
        state,
        action.order,
        'gm',
        now,
        action.publishBulletin !== false
      );
      return next === state ? state : commit(next, now);
    }

    case 'GM_PUBLISH_ACT_BULLETIN': {
      if (state.status === 'submitted' || state.status === 'revealed') return state;
      const targetAct = action.actId
        ? scenario.acts.find((a) => a.id === action.actId)
        : getActByOrder(scenario, state.currentActOrder);
      const { nextState, published } = publishBulletinForAct(
        scenario,
        state,
        targetAct,
        now,
        true
      );
      return published ? commit(nextState, now) : state;
    }

    case 'PLAYER_ADVANCE_ACT': {
      if (state.status !== 'active') return state;
      const currentAct = getActByOrder(scenario, state.currentActOrder);
      if (!currentAct || state.currentActOrder >= maxOrder) return state;
      if (!state.soloMode && currentAct.trigger !== 'manual_player') return state;
      const next = transitionToAct(scenario, state, state.currentActOrder + 1, 'team', now);
      return next === state ? state : commit(next, now);
    }

    case 'GM_FORCE_OPEN_EVIDENCE': {
      const ev = evidenceById.get(action.evidenceId);
      if (!ev) return state;
      const evOrder = actOrderById.get(ev.act_id) ?? state.currentActOrder;
      let working = state;
      if (evOrder > working.currentActOrder) {
        working = transitionToAct(scenario, working, evOrder, 'gm', now);
      }
      const { next: nextOpened, added } = addOpenedEvidence(working.openedEvidenceIds, ev.id);
      if (!added) return working === state ? state : commit(working, now);
      working = {
        ...working,
        openedEvidenceIds: nextOpened,
        notifications: pushNotification(
          working.notifications,
          'unlock',
          `Открыта улика ${ev.id}`,
          ev.title,
          now
        ),
        eventLog: pushEvent(
          working.eventLog,
          'gm',
          `Ведущий принудительно открыл улику ${ev.id} («${ev.title}»).`,
          now
        )
      };
      working = checkKeyEvidenceActAdvance(scenario, working, now);
      return commit(working, now);
    }

    case 'GM_GRANT_INTERROGATION_BONUS': {
      if (state.status === 'submitted' || state.status === 'revealed') return state;
      const suspect = scenario.suspects.find((s) => s.id === action.suspectId);
      if (!suspect) return state;

      if (action.kind === 'basic_qa') {
        if (typeof scenario.passport.mode.max_basic_questions_per_suspect !== 'number') {
          return state;
        }
        const currentBonus = state.gmBonusBasicQuestions?.[suspect.id] ?? 0;
        return commit(
          {
            ...state,
            gmBonusBasicQuestions: {
              ...(state.gmBonusBasicQuestions ?? {}),
              [suspect.id]: currentBonus + 1
            },
            notifications: pushNotification(
              state.notifications,
              'info',
              `+1 вопрос (${suspect.name})`,
              'Ведущий разрешил задать этому фигуранту еще один базовый вопрос.',
              now
            ),
            eventLog: pushEvent(
              state.eventLog,
              'gm',
              `Ведущий увеличил лимит базовых вопросов для ${suspect.name} (${suspect.id}).`,
              now
            )
          },
          now
        );
      }

      if (typeof scenario.passport.mode.max_confrontations_per_suspect !== 'number') {
        return state;
      }
      const currentBonus = state.gmBonusConfrontations?.[suspect.id] ?? 0;
      return commit(
        {
          ...state,
          gmBonusConfrontations: {
            ...(state.gmBonusConfrontations ?? {}),
            [suspect.id]: currentBonus + 1
          },
          notifications: pushNotification(
            state.notifications,
            'info',
            `+1 улика на допросе (${suspect.name})`,
            'Ведущий разрешил предъявить этому фигуранту еще одну улику.',
            now
          ),
          eventLog: pushEvent(
            state.eventLog,
            'gm',
            `Ведущий увеличил лимит предъявлений улик для ${suspect.name} (${suspect.id}).`,
            now
          )
        },
        now
      );
    }

    case 'GM_SEND_HINT': {
      const text = action.message.trim();
      if (!text) return state;
      return commit(
        {
          ...state,
          notifications: pushNotification(
            state.notifications,
            'hint',
            'Сообщение от ведущего',
            text,
            now
          ),
          eventLog: pushEvent(state.eventLog, 'gm', `Подсказка команде: «${text}».`, now)
        },
        now
      );
    }

    case 'GM_REVEAL_SOLUTION': {
      if (state.status === 'revealed') return state;
      const remaining = getEffectiveRemainingMs(state, now);
      return commit(
        {
          ...state,
          status: 'revealed',
          timerRemainingMs: remaining,
          timerRunning: false,
          timerAnchorAt: null,
          actElapsedMs: getEffectiveActElapsedMs(state, now),
          actAnchorAt: null,
          notifications: pushNotification(
            state.notifications,
            'info',
            'Официальная развязка раскрыта',
            'Команда может ознакомиться с разбором дела и эталонными ответами.',
            now
          ),
          eventLog: pushEvent(state.eventLog, 'gm', 'Ведущий раскрыл развязку дела.', now)
        },
        now
      );
    }

    case 'MARK_EVIDENCE_SEEN': {
      if (state.seenEvidenceIds.includes(action.evidenceId)) return state;
      return commit(
        {
          ...state,
          seenEvidenceIds: [...state.seenEvidenceIds, action.evidenceId]
        },
        now
      );
    }

    case 'REVEAL_EVIDENCE_HINT': {
      if (!scenario.passport.mode.hints_enabled) return state;
      if (!state.openedEvidenceIds.includes(action.evidenceId)) return state;
      if (state.revealedHintEvidenceIds.includes(action.evidenceId)) return state;
      return commit(
        {
          ...state,
          revealedHintEvidenceIds: [...state.revealedHintEvidenceIds, action.evidenceId],
          eventLog: pushEvent(
            state.eventLog,
            'team',
            `Команда запросила подсказку по улике ${action.evidenceId}.`,
            now
          )
        },
        now
      );
    }

    case 'SUBMIT_ACCESS_CODE': {
      if (state.status !== 'active') return state;
      const ev = evidenceById.get(action.evidenceId);
      if (!ev || ev.initial_status !== 'locked' || ev.unlock_condition?.type !== 'code') {
        return state;
      }
      const evOrder = actOrderById.get(ev.act_id) ?? 1;
      const minOrder = actOrderById.get(ev.unlock_condition.min_act) ?? evOrder;
      if (state.currentActOrder < evOrder || state.currentActOrder < minOrder) {
        return state;
      }
      const expected = (ev.unlock_condition.access_code ?? '').trim().toLowerCase();
      const attempt = action.code.trim().toLowerCase();
      if (!expected || attempt !== expected) {
        return state;
      }
      const { next: nextOpened, added } = addOpenedEvidence(state.openedEvidenceIds, ev.id);
      if (!added) return state;

      let working: SessionState = {
        ...state,
        openedEvidenceIds: nextOpened,
        notifications: pushNotification(
          state.notifications,
          'unlock',
          `Код принят: ${ev.id}`,
          `Разблокирована улика «${ev.title}».`,
          now
        ),
        eventLog: pushEvent(
          state.eventLog,
          'team',
          `Команда ввела верный код и открыла ${ev.id}.`,
          now
        )
      };
      working = checkKeyEvidenceActAdvance(scenario, working, now);
      return commit(working, now);
    }

    case 'ASK_BASIC_QA': {
      if (state.status !== 'active') return state;
      if (state.currentActOrder < getInterrogationMinActOrder(scenario)) return state;
      const suspect = scenario.suspects.find((s) => s.id === action.suspectId);
      const qa = suspect?.basic_qa[action.qaIndex];
      if (!suspect || !qa) return state;

      const key = `${suspect.id}::${action.qaIndex}`;
      if (state.askedBasicQaKeys.includes(key)) {
        return state;
      }

      const quotas = getSuspectQuotaSummary(scenario, state, suspect.id);
      if (
        quotas.maxBasicQuestions !== null &&
        quotas.askedBasicCount >= quotas.maxBasicQuestions
      ) {
        return state;
      }

      const entry: InterrogationLogEntry = {
        id: generateId('inq'),
        timestamp: now,
        suspectId: suspect.id,
        type: 'basic_qa',
        questionOrEvidenceId: `QA-${action.qaIndex + 1}`,
        questionOrTitle: qa.question,
        response: qa.answer,
        matched: true,
        unlockedEvidenceId: null,
        actOrder: state.currentActOrder
      };

      return commit(
        {
          ...state,
          askedBasicQaKeys: [...state.askedBasicQaKeys, key],
          interrogationLog: [...state.interrogationLog, entry],
          eventLog: pushEvent(
            state.eventLog,
            'team',
            `Базовый вопрос подозреваемому ${suspect.name} (${suspect.id}).`,
            now
          )
        },
        now
      );
    }

    case 'PRESENT_EVIDENCE': {
      if (state.status !== 'active') return state;
      if (state.currentActOrder < getInterrogationMinActOrder(scenario)) return state;
      if (!state.openedEvidenceIds.includes(action.evidenceId)) return state;
      const suspect = scenario.suspects.find((s) => s.id === action.suspectId);
      const ev = evidenceById.get(action.evidenceId);
      if (!suspect || !ev) return state;

      const activeRules = suspect.confrontations
        .filter((rule) => {
          if (rule.evidence_id !== ev.id) return false;
          const minOrder = actOrderById.get(rule.min_act) ?? 1;
          return state.currentActOrder >= minOrder;
        })
        .sort(
          (a, b) =>
            (actOrderById.get(b.min_act) ?? 1) - (actOrderById.get(a.min_act) ?? 1)
        );

      const matchedRule = activeRules[0] ?? null;
      const quotas = getSuspectQuotaSummary(scenario, state, suspect.id);
      const alreadyUsedForSuspect = quotas.usedConfrontationEvidenceIds.includes(ev.id);

      if (!matchedRule) {
        if (
          quotas.triedThisActEvidenceIds.includes(ev.id) ||
          quotas.matchedConfrontationEvidenceIds.includes(ev.id)
        ) {
          return state;
        }
        if (
          !alreadyUsedForSuspect &&
          quotas.maxConfrontations !== null &&
          quotas.usedConfrontationEvidenceIds.length >= quotas.maxConfrontations
        ) {
          return state;
        }
        const missEntry: InterrogationLogEntry = {
          id: generateId('inq'),
          timestamp: now,
          suspectId: suspect.id,
          type: 'confrontation',
          questionOrEvidenceId: ev.id,
          questionOrTitle: `${ev.id}: ${ev.title}`,
          response: NEUTRAL_CONFRONTATION_RESPONSE,
          matched: false,
          unlockedEvidenceId: null,
          actOrder: state.currentActOrder
        };
        return commit(
          {
            ...state,
            interrogationLog: [...state.interrogationLog, missEntry],
            eventLog: pushEvent(
              state.eventLog,
              'team',
              `Предъявлена улика ${ev.id} подозреваемому ${suspect.id} — без результата.`,
              now
            )
          },
          now
        );
      }

      const ruleKey = `${suspect.id}::${matchedRule.evidence_id}::${matchedRule.min_act}`;
      if (state.triggeredConfrontationKeys.includes(ruleKey)) {
        return state;
      }
      if (
        !alreadyUsedForSuspect &&
        quotas.maxConfrontations !== null &&
        quotas.usedConfrontationEvidenceIds.length >= quotas.maxConfrontations
      ) {
        return state;
      }

      const triggeredSet = [...state.triggeredConfrontationKeys, ruleKey];

      let nextOpened = state.openedEvidenceIds;
      let nextNotifications = state.notifications;
      let unlockedNow = false;
      const targetId = matchedRule.unlocks_evidence_id;

      if (targetId && evidenceById.has(targetId)) {
        const res = addOpenedEvidence(nextOpened, targetId);
        nextOpened = res.next;
        unlockedNow = res.added;
        if (unlockedNow) {
          const unlockedEv = evidenceById.get(targetId)!;
          nextNotifications = pushNotification(
            nextNotifications,
            'unlock',
            `Новая улика ${unlockedEv.id}`,
            `Допрос ${suspect.name} открыл: «${unlockedEv.title}».`,
            now
          );
        }
      }

      const hitEntry: InterrogationLogEntry = {
        id: generateId('inq'),
        timestamp: now,
        suspectId: suspect.id,
        type: 'confrontation',
        questionOrEvidenceId: ev.id,
        questionOrTitle: `${ev.id}: ${ev.title}`,
        response: matchedRule.response,
        matched: true,
        unlockedEvidenceId: targetId,
        actOrder: state.currentActOrder
      };

      let working: SessionState = {
        ...state,
        openedEvidenceIds: nextOpened,
        triggeredConfrontationKeys: triggeredSet,
        interrogationLog: [...state.interrogationLog, hitEntry],
        notifications: nextNotifications,
        eventLog: pushEvent(
          state.eventLog,
          'team',
          unlockedNow && targetId
            ? `Конфронтация ${suspect.id} + ${ev.id} открыла улику ${targetId}.`
            : `Конфронтация ${suspect.id} + ${ev.id} зафиксировала показания.`,
          now
        )
      };

      working = checkKeyEvidenceActAdvance(scenario, working, now);
      return commit(working, now);
    }

    case 'SET_TEAM_NOTES': {
      return commit(
        {
          ...state,
          teamNotes: action.notes
        },
        now
      );
    }

    case 'TOGGLE_EVIDENCE_TAG': {
      const current = state.evidenceTags[action.evidenceId] ?? [];
      const exists = current.includes(action.tag);
      const next: PlayerTag[] = exists ? [] : [action.tag];
      return commit(
        {
          ...state,
          evidenceTags: {
            ...state.evidenceTags,
            [action.evidenceId]: next
          }
        },
        now
      );
    }

    case 'ADD_DOC_HIGHLIGHT': {
      const current = state.documentHighlights[action.evidenceId] ?? [];
      return commit(
        {
          ...state,
          documentHighlights: {
            ...state.documentHighlights,
            [action.evidenceId]: [...current, action.highlight]
          }
        },
        now
      );
    }

    case 'REMOVE_DOC_HIGHLIGHT': {
      const current = state.documentHighlights[action.evidenceId] ?? [];
      return commit(
        {
          ...state,
          documentHighlights: {
            ...state.documentHighlights,
            [action.evidenceId]: current.filter((h) => h.id !== action.highlightId)
          }
        },
        now
      );
    }

    case 'UPDATE_SCHEMA_ANNOTATION': {
      return commit(
        {
          ...state,
          schemaAnnotations: {
            ...state.schemaAnnotations,
            [action.evidenceId]: action.annotation
          }
        },
        now
      );
    }

    case 'CLEAR_SCHEMA_ANNOTATION': {
      const next = { ...state.schemaAnnotations };
      delete next[action.evidenceId];
      return commit(
        {
          ...state,
          schemaAnnotations: next
        },
        now
      );
    }

    case 'UPDATE_INVESTIGATION_BOARD': {
      return commit(
        {
          ...state,
          investigationBoard: sanitizeInvestigationBoard(action.board)
        },
        now
      );
    }

    case 'ADD_BOARD_STICKY_NOTE': {
      const currentBoard = sanitizeInvestigationBoard(state.investigationBoard);
      const trimmedText = action.text.trim().slice(0, 180);
      if (!trimmedText || currentBoard.notes.length >= BOARD_MAX_NOTES) {
        return state;
      }
      const color: BoardNoteColor = VALID_NOTE_COLORS.has(action.color) ? action.color : 'yellow';
      const idx = currentBoard.notes.length;
      const defaultX = 160 + (idx % 4) * 224;
      const defaultY = 660 + Math.floor(idx / 4) * 190;
      const noteId = generateId('note');
      const maxZ = Math.max(
        0,
        ...currentBoard.nodes.map((n) => n.zIndex),
        ...currentBoard.notes.map((n) => n.zIndex)
      );
      const author = action.author ? action.author.trim().slice(0, 24) : undefined;
      const newNote: BoardStickyNote = {
        id: noteId,
        x: clampCoord(action.x ?? defaultX, BOARD_MAX_X),
        y: clampCoord(action.y ?? defaultY, BOARD_MAX_Y),
        text: trimmedText,
        color,
        ...(author ? { author } : {}),
        rotation: computeBoardTilt(noteId),
        zIndex: maxZ + 1,
        createdAt: now
      };
      const nextBoard = sanitizeInvestigationBoard({
        ...currentBoard,
        notes: [...currentBoard.notes, newNote]
      });
      const preview = trimmedText.length > 60 ? `${trimmedText.slice(0, 57)}...` : trimmedText;
      return commit(
        {
          ...state,
          investigationBoard: nextBoard,
          notifications: action.notify
            ? pushNotification(
                state.notifications,
                'info',
                'Новый стикер на доске',
                author ? `${author}: «${preview}»` : `«${preview}»`,
                now
              )
            : state.notifications
        },
        now
      );
    }

    case 'CLEAR_INVESTIGATION_BOARD': {
      return commit(
        {
          ...state,
          investigationBoard: { nodes: [], links: [], notes: [] }
        },
        now
      );
    }

    case 'SUBMIT_FINALE': {
      if (state.status === 'submitted' || state.status === 'revealed') return state;
      if (action.selectedCulpritIds.length === 0) return state;
      const allAnswered = scenario.finale.questions.every(
        (q) => (action.answers[q.id] ?? '').trim().length > 0
      );
      if (!allAnswered) return state;

      const remaining = getEffectiveRemainingMs(state, now);
      const revealImmediately = scenario.passport.mode.reveal_solution_at_end;
      const expectedCulprits = normalizeCulpritIds(scenario.finale.culprit_id);
      const culpritHit =
        expectedCulprits.length === action.selectedCulpritIds.length &&
        expectedCulprits.every((id) => action.selectedCulpritIds.includes(id));

      return commit(
        {
          ...state,
          status: revealImmediately ? 'revealed' : 'submitted',
          timerRemainingMs: remaining,
          timerRunning: false,
          timerAnchorAt: null,
          actElapsedMs: getEffectiveActElapsedMs(state, now),
          actAnchorAt: null,
          finaleSubmission: {
            submittedAt: now,
            selectedCulpritIds: [...action.selectedCulpritIds],
            answers: { ...action.answers },
            attachedEvidenceIds: [...action.attachedEvidenceIds]
          },
          notifications: pushNotification(
            state.notifications,
            revealImmediately ? 'info' : 'warning',
            revealImmediately ? 'Расследование завершено' : 'Рапорт принят',
            revealImmediately
              ? 'Итоговый отчет зафиксирован. Ознакомьтесь с развязкой дела.'
              : 'Рапорт передан ведущему на проверку. Ожидайте раскрытия итогов.',
            now
          ),
          eventLog: pushEvent(
            state.eventLog,
            'team',
            `Команда сдала финальный рапорт (обвиняемый: ${action.selectedCulpritIds.join(', ')}; совпадение по ID: ${culpritHit ? 'да' : 'нет'}).`,
            now
          )
        },
        now
      );
    }

    case 'TOGGLE_DEBRIEF_ALL_EVIDENCE': {
      if (state.status !== 'revealed') return state;
      return commit(
        {
          ...state,
          debriefShowAllEvidence: action.show
        },
        now
      );
    }

    case 'DISMISS_NOTIFICATION': {
      return commit(
        {
          ...state,
          notifications: state.notifications.filter((n) => n.id !== action.notificationId)
        },
        now
      );
    }

    default:
      return state;
  }
}
