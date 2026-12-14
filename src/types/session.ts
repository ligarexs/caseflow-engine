import type {
  ActTrigger,
  CaseMode,
  CaseScenario,
  CharacterType,
  Difficulty,
  MediaType
} from './case';

export type PlayerTag = 'important' | 'checked' | 'red_herring';

export type SessionStatus = 'briefing' | 'active' | 'submitted' | 'revealed';

export interface SchemaPin {
  id: string;
  number: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  label: string;
}

export interface SchemaStroke {
  id: string;
  color: string;
  points: Array<{ x: number; y: number }>; // normalized 0..1
}

export interface SchemaAnnotation {
  pins: SchemaPin[];
  strokes: SchemaStroke[];
}

export interface TextHighlight {
  id: string;
  start: number;
  end: number;
  color: 'yellow' | 'green' | 'pink';
}

export type BoardNodeKind = 'evidence' | 'suspect';
export type BoardLinkColor = 'red' | 'green' | 'amber' | 'blue';
export type BoardNoteColor = 'yellow' | 'pink' | 'mint' | 'blue';

export interface BoardNode {
  key: string; // 'ev:<id>' or 'sus:<id>'
  kind: BoardNodeKind;
  refId: string;
  x: number;
  y: number;
  rotation: number;
  zIndex: number;
}

export interface BoardLink {
  id: string;
  fromKey: string; // BoardNode.key or 'note:<noteId>'
  toKey: string;
  color: BoardLinkColor;
  label: string;
}

export interface BoardStickyNote {
  id: string;
  x: number;
  y: number;
  text: string;
  color: BoardNoteColor;
  author?: string;
  rotation: number;
  zIndex: number;
  createdAt: number;
}

export interface InvestigationBoardState {
  nodes: BoardNode[];
  links: BoardLink[];
  notes: BoardStickyNote[];
}

export type SpotlightItem =
  | { kind: 'evidence'; id: string; setAt: number; by: 'host' | 'gm' | 'player'; byLabel?: string }
  | { kind: 'suspect'; id: string; setAt: number; by: 'host' | 'gm' | 'player'; byLabel?: string }
  | { kind: 'board'; setAt: number; by: 'host' | 'gm' };

export interface LanPresence {
  host: number;
  tv: number;
  players: number;
  gm: number;
}

export interface InterrogationLogEntry {
  id: string;
  timestamp: number;
  suspectId: string;
  type: 'basic_qa' | 'confrontation';
  questionOrEvidenceId: string;
  questionOrTitle: string;
  response: string;
  matched: boolean;
  unlockedEvidenceId: string | null;
  actOrder?: number;
}

export interface SessionEventLogEntry {
  id: string;
  timestamp: number;
  actor: 'system' | 'team' | 'gm';
  message: string;
}

export interface FinaleSubmission {
  submittedAt: number;
  selectedCulpritIds: string[];
  answers: Record<string, string>;
  attachedEvidenceIds: string[];
}

export interface SessionNotification {
  id: string;
  timestamp: number;
  kind: 'info' | 'unlock' | 'act' | 'hint' | 'warning' | 'bulletin';
  title: string;
  message: string;
}

export interface PublishedBulletin {
  actId: string;
  actOrder: number;
  senderName: string;
  senderRole?: string;
  senderAvatarSrc: string | null;
  title: string;
  message: string;
  publishedAt: number;
}

export interface SessionState {
  sessionId: string;
  caseId: string;
  storageKey: string;
  revision: number;
  createdAt: number;
  updatedAt: number;
  soloMode: boolean;
  gmPinHash: string | null;
  status: SessionStatus;
  currentActOrder: number;
  actStartedAt: number | null;
  actElapsedMs: number;
  actAnchorAt: number | null;
  timerDurationMs: number;
  timerRemainingMs: number;
  timerRunning: boolean;
  timerAnchorAt: number | null;
  timerExpiredNotified: boolean;
  openedEvidenceIds: string[];
  seenEvidenceIds: string[];
  revealedHintEvidenceIds: string[];
  askedBasicQaKeys: string[];
  triggeredConfrontationKeys: string[];
  gmBonusBasicQuestions?: Record<string, number>;
  gmBonusConfrontations?: Record<string, number>;
  interrogationLog: InterrogationLogEntry[];
  eventLog: SessionEventLogEntry[];
  notifications: SessionNotification[];
  publishedBulletinActIds?: string[];
  publishedBulletinTimes?: Record<string, number>;
  teamNotes: string;
  evidenceTags: Record<string, PlayerTag[]>;
  documentHighlights: Record<string, TextHighlight[]>;
  schemaAnnotations: Record<string, SchemaAnnotation>;
  investigationBoard?: InvestigationBoardState;
  finaleSubmission: FinaleSubmission | null;
  debriefShowAllEvidence: boolean;
}

export type EngineAction =
  | { type: 'START_GAME' }
  | { type: 'TICK' }
  | { type: 'GM_TIMER_TOGGLE' }
  | { type: 'GM_TIMER_ADJUST'; deltaMinutes: number }
  | { type: 'GM_SET_ACT'; order: number; publishBulletin?: boolean }
  | { type: 'GM_PUBLISH_ACT_BULLETIN'; actId?: string }
  | { type: 'PLAYER_ADVANCE_ACT' }
  | { type: 'GM_FORCE_OPEN_EVIDENCE'; evidenceId: string }
  | { type: 'GM_GRANT_INTERROGATION_BONUS'; suspectId: string; kind: 'basic_qa' | 'confrontation' }
  | { type: 'GM_SEND_HINT'; message: string }
  | { type: 'GM_REVEAL_SOLUTION' }
  | { type: 'MARK_EVIDENCE_SEEN'; evidenceId: string }
  | { type: 'REVEAL_EVIDENCE_HINT'; evidenceId: string }
  | { type: 'SUBMIT_ACCESS_CODE'; evidenceId: string; code: string }
  | { type: 'ASK_BASIC_QA'; suspectId: string; qaIndex: number }
  | { type: 'PRESENT_EVIDENCE'; suspectId: string; evidenceId: string }
  | { type: 'SET_TEAM_NOTES'; notes: string }
  | { type: 'TOGGLE_EVIDENCE_TAG'; evidenceId: string; tag: PlayerTag }
  | { type: 'ADD_DOC_HIGHLIGHT'; evidenceId: string; highlight: TextHighlight }
  | { type: 'REMOVE_DOC_HIGHLIGHT'; evidenceId: string; highlightId: string }
  | { type: 'UPDATE_SCHEMA_ANNOTATION'; evidenceId: string; annotation: SchemaAnnotation }
  | { type: 'CLEAR_SCHEMA_ANNOTATION'; evidenceId: string }
  | { type: 'UPDATE_INVESTIGATION_BOARD'; board: InvestigationBoardState }
  | {
      type: 'ADD_BOARD_STICKY_NOTE';
      text: string;
      color: BoardNoteColor;
      author?: string;
      x?: number;
      y?: number;
      notify?: boolean;
    }
  | { type: 'CLEAR_INVESTIGATION_BOARD' }
  | {
      type: 'SUBMIT_FINALE';
      selectedCulpritIds: string[];
      answers: Record<string, string>;
      attachedEvidenceIds: string[];
    }
  | { type: 'TOGGLE_DEBRIEF_ALL_EVIDENCE'; show: boolean }
  | { type: 'DISMISS_NOTIFICATION'; notificationId: string };

export interface SaveGameFile {
  format: 'caseflow_save_v1';
  exportedAt: number;
  session: SessionState;
}

export interface PackageRecord {
  storageKey: string;
  caseId: string;
  title: string;
  savedAt: number;
  scenario: CaseScenario;
  assetPaths: string[];
}

export interface DraftRecord {
  draftId: string;
  title: string;
  updatedAt: number;
  scenario: CaseScenario;
}

// --- Sanitized Player View Projection (Zero Spoilers) ---

export interface PlayerAct {
  id: string;
  order: number;
  title: string;
  recommended_duration_minutes?: number;
  trigger: ActTrigger;
  goal: string;
}

export interface PlayerEvidence {
  id: string;
  title: string;
  media_type: MediaType;
  media_src: string | null;
  act_id: string;
  content: string;
  hasHint: boolean;
  hint: string | null;
  isNew: boolean;
  tags: PlayerTag[];
}

export interface PlayerCodeLockedSlot {
  id: string;
  act_id: string;
  media_type: MediaType;
  code_prompt: string;
}

export interface PlayerSuspect {
  id: string;
  name: string;
  age: number | null;
  role: string;
  characterType: CharacterType;
  portrait_src: string | null;
  bio: string;
  motive: string;
  alibi: string;
  testimony: string;
  basic_qa: Array<{ question: string; answer: string; asked: boolean }>;
  askedBasicCount: number;
  maxBasicQuestions: number | null;
  usedConfrontationEvidenceIds: string[];
  matchedConfrontationEvidenceIds: string[];
  triedThisActEvidenceIds: string[];
  maxConfrontations: number | null;
}

export interface PlayerFinaleQuestion {
  id: string;
  question: string;
}

export interface PlayerDebriefQuestion {
  id: string;
  question: string;
  teamAnswer: string;
  expectedAnswer: string;
  keywordMatch: boolean | null;
}

export interface PlayerDebriefProofChain {
  id: string;
  name: string;
  evidence: Array<{
    id: string;
    title: string;
    discovered: boolean;
  }>;
}

export interface PlayerDebriefEvidence {
  id: string;
  title: string;
  act_id: string;
  media_type: MediaType;
  media_src: string | null;
  is_true_clue: boolean;
  content: string;
  gm_note: string | null;
  discovered: boolean;
}

export interface PlayerDebrief {
  culpritIds: string[];
  selectedCulpritIds: string[];
  culpritMatch: boolean;
  culpritPartialMatch: boolean;
  questions: PlayerDebriefQuestion[];
  proofChains: PlayerDebriefProofChain[];
  solutionKey: string;
  finaleImageSrc: string | null;
  allEvidence: PlayerDebriefEvidence[];
}

export interface PlayerViewState {
  sessionId: string;
  storageKey: string;
  caseId: string;
  title: string;
  archiveNumber: string | null;
  visualTheme: string;
  themeTokens?: Record<string, string>;
  setting: string;
  difficulty: Difficulty;
  briefing: string;
  briefingImageSrc: string | null;
  authoritySender: {
    name: string;
    role?: string;
    avatarSrc: string | null;
  } | null;
  publishedBulletins: PublishedBulletin[];
  mode: CaseMode;
  soloMode: boolean;
  status: SessionStatus;
  totalActs: number;
  currentAct: PlayerAct;
  unlockedActs: PlayerAct[];
  canPlayerAdvanceAct: boolean;
  interrogationMinActOrder: number;
  interrogationMinActTitle: string | null;
  interrogationLocked: boolean;
  timerDurationMs: number;
  timerRemainingMs: number;
  timerRunning: boolean;
  timerAnchorAt: number | null;
  openEvidence: PlayerEvidence[];
  codeLockedSlots: PlayerCodeLockedSlot[];
  lockedConfrontationCount: number;
  suspects: PlayerSuspect[];
  interrogationLog: InterrogationLogEntry[];
  notifications: SessionNotification[];
  teamNotes: string;
  documentHighlights: Record<string, TextHighlight[]>;
  schemaAnnotations: Record<string, SchemaAnnotation>;
  investigationBoard: InvestigationBoardState;
  finaleQuestions: PlayerFinaleQuestion[];
  supportsMultiCulprit: boolean;
  finaleSubmission: FinaleSubmission | null;
  liveValidation: {
    culpritMatch: boolean;
    questionMatches: Record<string, boolean | null>;
  } | null;
  debriefShowAllEvidence: boolean;
  debrief: PlayerDebrief | null;
}
