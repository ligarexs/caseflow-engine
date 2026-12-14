import type {
  Act,
  ActBulletin,
  ActTrigger,
  CaseScenario,
  CharacterType,
  Evidence,
  EvidenceStatus,
  MediaType,
  Suspect
} from '../types/case';
import { normalizeAssetPath } from './packageIO';

export type ValidationSeverity = 'ERROR' | 'WARNING';

export type ValidationErrorClass =
  | 'SCHEMA'
  | 'BROKEN_REF'
  | 'CYCLE'
  | 'SOFTLOCK'
  | 'ACT_LEAK'
  | 'MEDIA_MISSING';

export type AutoFixKind =
  | 'sync_act_lists'
  | 'sync_confrontations'
  | 'sync_culprit_flag';

export interface ValidationTarget {
  tab: 'passport' | 'acts' | 'evidence' | 'suspects' | 'finale';
  entityId?: string;
}

export interface ValidationIssue {
  id: string;
  caseId: string;
  severity: ValidationSeverity;
  errorClass: ValidationErrorClass;
  path: string;
  message: string;
  autoFixable?: AutoFixKind;
  target?: ValidationTarget;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  issues: ValidationIssue[];
  reachableEvidenceIds: string[];
  cyclicEvidenceIds: string[];
}

const VALID_TRIGGERS = new Set<ActTrigger>([
  'manual_gm',
  'timer',
  'key_evidence',
  'manual_player'
]);
const VALID_MEDIA_TYPES = new Set<MediaType>(['document', 'photo', 'schema', 'audio']);
const VALID_STATUSES = new Set<EvidenceStatus>(['open', 'locked']);
const CASE_ID_REGEX = /^[A-Za-z0-9_-]+$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function normalizeCulpritIds(culpritId: string | string[] | undefined): string[] {
  if (typeof culpritId === 'string') {
    return culpritId.trim() ? [culpritId.trim()] : [];
  }
  if (Array.isArray(culpritId)) {
    return Array.from(
      new Set(culpritId.filter((id): id is string => isNonEmptyString(id)).map((id) => id.trim()))
    );
  }
  return [];
}

export function getCharacterType(suspect: Partial<Suspect> | undefined | null): CharacterType {
  return suspect?.character_type === 'witness' ? 'witness' : 'suspect';
}

export function normalizeActBulletin(raw: unknown): ActBulletin | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed ? { message: trimmed } : null;
  }
  if (isPlainObject(raw) && typeof raw.message === 'string') {
    const message = raw.message.trim();
    if (!message) return null;
    const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : undefined;
    return title ? { title, message } : { message };
  }
  return null;
}

function findCyclicNodes(adjacency: Map<string, string[]>): Set<string> {
  let index = 0;
  const indices = new Map<string, number>();
  const lowLink = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const cyclic = new Set<string>();

  function strongConnect(node: string): void {
    indices.set(node, index);
    lowLink.set(node, index);
    index += 1;
    stack.push(node);
    onStack.add(node);

    const neighbors = adjacency.get(node) ?? [];
    for (const next of neighbors) {
      if (next === node) {
        cyclic.add(node);
      }
      if (!indices.has(next)) {
        strongConnect(next);
        lowLink.set(node, Math.min(lowLink.get(node)!, lowLink.get(next)!));
      } else if (onStack.has(next)) {
        lowLink.set(node, Math.min(lowLink.get(node)!, indices.get(next)!));
      }
    }

    if (lowLink.get(node) === indices.get(node)) {
      const scc: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        scc.push(w);
      } while (w !== node);

      if (scc.length > 1) {
        for (const member of scc) {
          cyclic.add(member);
        }
      }
    }
  }

  for (const node of adjacency.keys()) {
    if (!indices.has(node)) {
      strongConnect(node);
    }
  }

  return cyclic;
}

export function validateScenario(
  raw: unknown,
  availableAssets?: Set<string>
): ValidationResult {
  const issues: ValidationIssue[] = [];
  let issueCounter = 0;
  const pushIssue = (issue: Omit<ValidationIssue, 'id'>) => {
    issueCounter += 1;
    issues.push({ id: `issue-${issueCounter}`, ...issue });
  };

  if (!isPlainObject(raw)) {
    pushIssue({
      caseId: 'VAL-01',
      severity: 'ERROR',
      errorClass: 'SCHEMA',
      path: '$',
      message: 'Корень сценария должен быть JSON-объектом.'
    });
    return {
      valid: false,
      errors: issues,
      warnings: [],
      issues,
      reachableEvidenceIds: [],
      cyclicEvidenceIds: []
    };
  }

  const requiredSections = ['passport', 'acts', 'evidence', 'suspects', 'finale'] as const;
  for (const key of requiredSections) {
    if (!(key in raw) || raw[key] == null) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: key,
        message: `Отсутствует обязательный корневой раздел "${key}".`
      });
    }
  }

  // Validate Passport schema
  if (!isPlainObject(raw.passport)) {
    pushIssue({
      caseId: 'VAL-01',
      severity: 'ERROR',
      errorClass: 'SCHEMA',
      path: 'passport',
      message: 'Раздел passport должен быть объектом.',
      target: { tab: 'passport' }
    });
  } else {
    const p = raw.passport;
    if (!isNonEmptyString(p.case_id) || !CASE_ID_REGEX.test(p.case_id)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'passport.case_id',
        message: 'Поле passport.case_id должно содержать только латиницу, цифры, "-" и "_".',
        target: { tab: 'passport' }
      });
    }
    if (!isNonEmptyString(p.title)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'passport.title',
        message: 'Поле passport.title обязательно.',
        target: { tab: 'passport' }
      });
    }
    if (!isNonEmptyString(p.visual_theme)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'passport.visual_theme',
        message: 'Поле passport.visual_theme обязательно.',
        target: { tab: 'passport' }
      });
    }
    if (!isNonEmptyString(p.setting)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'passport.setting',
        message: 'Поле passport.setting обязательно.',
        target: { tab: 'passport' }
      });
    }
    if (
      typeof p.timer_minutes !== 'number' ||
      !Number.isInteger(p.timer_minutes) ||
      p.timer_minutes < 0 ||
      p.timer_minutes > 600
    ) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'passport.timer_minutes',
        message: 'Поле passport.timer_minutes должно быть целым числом от 0 до 600.',
        target: { tab: 'passport' }
      });
    }
    if (!isNonEmptyString(p.briefing)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'passport.briefing',
        message: 'Поле passport.briefing обязательно.',
        target: { tab: 'passport' }
      });
    }
    if (!isPlainObject(p.mode)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'passport.mode',
        message: 'Поле passport.mode должно быть объектом настроек партии.',
        target: { tab: 'passport' }
      });
    } else {
      if (!VALID_TRIGGERS.has(p.mode.act_switching as ActTrigger)) {
        pushIssue({
          caseId: 'VAL-01',
          severity: 'ERROR',
          errorClass: 'SCHEMA',
          path: 'passport.mode.act_switching',
          message: 'Некорректное значение passport.mode.act_switching.',
          target: { tab: 'passport' }
        });
      }
      for (const boolKey of [
        'hints_enabled',
        'live_validation_enabled',
        'reveal_solution_at_end'
      ] as const) {
        if (typeof p.mode[boolKey] !== 'boolean') {
          pushIssue({
            caseId: 'VAL-01',
            severity: 'ERROR',
            errorClass: 'SCHEMA',
            path: `passport.mode.${boolKey}`,
            message: `Поле passport.mode.${boolKey} должно иметь логический тип (boolean).`,
            target: { tab: 'passport' }
          });
        }
      }
      for (const limitKey of [
        'max_basic_questions_per_suspect',
        'max_confrontations_per_suspect'
      ] as const) {
        const val = (p.mode as unknown as Record<string, unknown>)[limitKey];
        if (val !== undefined && val !== null) {
          if (typeof val !== 'number' || !Number.isInteger(val) || val < 0) {
            pushIssue({
              caseId: 'VAL-01',
              severity: 'ERROR',
              errorClass: 'SCHEMA',
              path: `passport.mode.${limitKey}`,
              message: `Поле passport.mode.${limitKey} должно быть целым неотрицательным числом или null.`,
              target: { tab: 'passport' }
            });
          }
        }
      }
    }
  }

  // Validate root arrays & entity-level schema (VAL-01)
  const actsList: Act[] = Array.isArray(raw.acts) ? (raw.acts as Act[]) : [];
  const evidenceList: Evidence[] = Array.isArray(raw.evidence)
    ? (raw.evidence as Evidence[])
    : [];
  const suspectsList: Suspect[] = Array.isArray(raw.suspects)
    ? (raw.suspects as Suspect[])
    : [];

  if (!Array.isArray(raw.acts) || actsList.length === 0) {
    pushIssue({
      caseId: 'VAL-01',
      severity: 'ERROR',
      errorClass: 'SCHEMA',
      path: 'acts',
      message: 'Массив acts должен содержать хотя бы 1 акт.',
      target: { tab: 'acts' }
    });
  }
  if (!Array.isArray(raw.evidence) || evidenceList.length === 0) {
    pushIssue({
      caseId: 'VAL-01',
      severity: 'ERROR',
      errorClass: 'SCHEMA',
      path: 'evidence',
      message: 'Массив evidence должен содержать хотя бы 1 улику.',
      target: { tab: 'evidence' }
    });
  }
  if (!Array.isArray(raw.suspects) || suspectsList.length === 0) {
    pushIssue({
      caseId: 'VAL-01',
      severity: 'ERROR',
      errorClass: 'SCHEMA',
      path: 'suspects',
      message: 'Массив suspects должен содержать хотя бы 1 подозреваемого.',
      target: { tab: 'suspects' }
    });
  }

  const actById = new Map<string, Act>();
  const seenActOrders = new Set<number>();
  actsList.forEach((act, idx) => {
    if (!isPlainObject(act)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `acts[${idx}]`,
        message: 'Элемент acts должен быть объектом.',
        target: { tab: 'acts' }
      });
      return;
    }
    if (!isNonEmptyString(act.id)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `acts[${idx}].id`,
        message: 'Идентификатор акта не может быть пустым.',
        target: { tab: 'acts' }
      });
    } else if (actById.has(act.id)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `acts[${idx}].id`,
        message: `Дублирующийся идентификатор акта "${act.id}".`,
        target: { tab: 'acts', entityId: act.id }
      });
    } else {
      actById.set(act.id, act);
    }

    if (typeof act.order !== 'number' || !Number.isInteger(act.order) || act.order < 1) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `acts[${idx}].order`,
        message: 'Поле order акта должно быть целым числом >= 1.',
        target: { tab: 'acts', entityId: act.id }
      });
    } else if (seenActOrders.has(act.order)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `acts[${idx}].order`,
        message: `Дублирующийся порядковый номер акта order=${act.order}.`,
        target: { tab: 'acts', entityId: act.id }
      });
    } else {
      seenActOrders.add(act.order);
    }

    if (!isNonEmptyString(act.title)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `acts[${idx}].title`,
        message: `Укажите название акта (${act.id || idx}).`,
        target: { tab: 'acts', entityId: act.id }
      });
    }
    if (!VALID_TRIGGERS.has(act.trigger)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `acts[${idx}].trigger`,
        message: `Некорректный триггер акта "${String(act.trigger)}".`,
        target: { tab: 'acts', entityId: act.id }
      });
    }
    if (typeof act.goal !== 'string') {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `acts[${idx}].goal`,
        message: `Поле goal акта "${act.id}" должно быть строкой.`,
        target: { tab: 'acts', entityId: act.id }
      });
    }
    if (!Array.isArray(act.open_evidence) || !Array.isArray(act.locked_evidence)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `acts[${idx}]`,
        message: `Списки open_evidence и locked_evidence в акте "${act.id}" должны быть массивами.`,
        target: { tab: 'acts', entityId: act.id }
      });
    }
    if (
      act.authority_bulletin !== undefined &&
      act.authority_bulletin !== null &&
      act.authority_bulletin !== '' &&
      typeof act.authority_bulletin !== 'string' &&
      (!isPlainObject(act.authority_bulletin) || typeof act.authority_bulletin.message !== 'string')
    ) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `acts[${idx}].authority_bulletin`,
        message: `Поле authority_bulletin акта "${act.id}" должно быть строкой или объектом { title?, message }.`,
        target: { tab: 'acts', entityId: act.id }
      });
    }
  });

  if (actsList.length > 0 && seenActOrders.size === actsList.length) {
    for (let expected = 1; expected <= actsList.length; expected += 1) {
      if (!seenActOrders.has(expected)) {
        pushIssue({
          caseId: 'VAL-01',
          severity: 'ERROR',
          errorClass: 'SCHEMA',
          path: 'acts',
          message: `Порядковые номера актов должны идти без пропусков 1..${actsList.length} (отсутствует order=${expected}).`,
          target: { tab: 'acts' }
        });
      }
    }
  }

  const evidenceById = new Map<string, Evidence>();
  evidenceList.forEach((ev, idx) => {
    if (!isPlainObject(ev)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `evidence[${idx}]`,
        message: 'Элемент evidence должен быть объектом.',
        target: { tab: 'evidence' }
      });
      return;
    }
    if (!isNonEmptyString(ev.id)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `evidence[${idx}].id`,
        message: 'Идентификатор улики не может быть пустым.',
        target: { tab: 'evidence' }
      });
    } else if (evidenceById.has(ev.id)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `evidence[${idx}].id`,
        message: `Дублирующийся идентификатор улики "${ev.id}".`,
        target: { tab: 'evidence', entityId: ev.id }
      });
    } else {
      evidenceById.set(ev.id, ev);
    }

    if (!isNonEmptyString(ev.title)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `evidence[${idx}].title`,
        message: `Укажите заголовок улики "${ev.id || idx}".`,
        target: { tab: 'evidence', entityId: ev.id }
      });
    }
    if (!VALID_MEDIA_TYPES.has(ev.media_type)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `evidence[${idx}].media_type`,
        message: `Неизвестный media_type "${String(ev.media_type)}" в улике "${ev.id}".`,
        target: { tab: 'evidence', entityId: ev.id }
      });
    }
    if (!VALID_STATUSES.has(ev.initial_status)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `evidence[${idx}].initial_status`,
        message: `Некорректный initial_status "${String(ev.initial_status)}" в улике "${ev.id}".`,
        target: { tab: 'evidence', entityId: ev.id }
      });
    }
    if (typeof ev.is_true_clue !== 'boolean') {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `evidence[${idx}].is_true_clue`,
        message: `Поле is_true_clue в улике "${ev.id}" должно быть boolean.`,
        target: { tab: 'evidence', entityId: ev.id }
      });
    }
    if (typeof ev.content !== 'string') {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `evidence[${idx}].content`,
        message: `Поле content в улике "${ev.id}" должно быть строкой.`,
        target: { tab: 'evidence', entityId: ev.id }
      });
    }
    if (!isNonEmptyString(ev.act_id)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `evidence[${idx}].act_id`,
        message: `Поле act_id в улике "${ev.id}" обязательно.`,
        target: { tab: 'evidence', entityId: ev.id }
      });
    }
  });

  const suspectById = new Map<string, Suspect>();
  suspectsList.forEach((s, idx) => {
    if (!isPlainObject(s)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `suspects[${idx}]`,
        message: 'Элемент suspects должен быть объектом.',
        target: { tab: 'suspects' }
      });
      return;
    }
    if (!isNonEmptyString(s.id)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `suspects[${idx}].id`,
        message: 'Идентификатор подозреваемого не может быть пустым.',
        target: { tab: 'suspects' }
      });
    } else if (suspectById.has(s.id)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `suspects[${idx}].id`,
        message: `Дублирующийся идентификатор подозреваемого "${s.id}".`,
        target: { tab: 'suspects', entityId: s.id }
      });
    } else {
      suspectById.set(s.id, s);
    }

    if (!isNonEmptyString(s.name)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `suspects[${idx}].name`,
        message: `Укажите имя подозреваемого "${s.id || idx}".`,
        target: { tab: 'suspects', entityId: s.id }
      });
    }
    if (typeof s.is_culprit !== 'boolean') {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `suspects[${idx}].is_culprit`,
        message: `Поле is_culprit у "${s.id}" должно быть boolean.`,
        target: { tab: 'suspects', entityId: s.id }
      });
    }
    if (
      s.character_type !== undefined &&
      s.character_type !== 'suspect' &&
      s.character_type !== 'witness'
    ) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `suspects[${idx}].character_type`,
        message: `Некорректный character_type у "${s.id}" (допустимо "suspect" или "witness").`,
        target: { tab: 'suspects', entityId: s.id }
      });
    }
    if (getCharacterType(s) === 'witness' && s.is_culprit === true) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `suspects[${idx}].is_culprit`,
        message: `Персонаж "${s.id}" отмечен как свидетель (witness) и не может иметь is_culprit: true.`,
        target: { tab: 'suspects', entityId: s.id }
      });
    }
    if (!Array.isArray(s.basic_qa)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `suspects[${idx}].basic_qa`,
        message: `Поле basic_qa у "${s.id}" должно быть массивом.`,
        target: { tab: 'suspects', entityId: s.id }
      });
    }
    if (!Array.isArray(s.confrontations)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: `suspects[${idx}].confrontations`,
        message: `Поле confrontations у "${s.id}" должно быть массивом.`,
        target: { tab: 'suspects', entityId: s.id }
      });
    }
  });

  // Finale schema (VAL-01)
  const finale = isPlainObject(raw.finale)
    ? (raw.finale as unknown as CaseScenario['finale'])
    : null;
  if (!finale) {
    if ('finale' in raw && raw.finale != null) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'finale',
        message: 'Раздел finale должен быть объектом.',
        target: { tab: 'finale' }
      });
    }
  } else {
    const culpritIds = normalizeCulpritIds(finale.culprit_id);
    if (culpritIds.length === 0) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'finale.culprit_id',
        message: 'В finale.culprit_id должен быть указан хотя бы один виновный.',
        target: { tab: 'finale' }
      });
    }
    if (!Array.isArray(finale.questions) || finale.questions.length === 0) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'finale.questions',
        message: 'Список finale.questions должен содержать минимум 1 вопрос.',
        target: { tab: 'finale' }
      });
    } else {
      const qIds = new Set<string>();
      finale.questions.forEach((q, idx) => {
        if (!isPlainObject(q) || !isNonEmptyString(q.id) || !isNonEmptyString(q.question) || !isNonEmptyString(q.expected_answer)) {
          pushIssue({
            caseId: 'VAL-01',
            severity: 'ERROR',
            errorClass: 'SCHEMA',
            path: `finale.questions[${idx}]`,
            message: 'Каждый вопрос финала должен иметь непустые id, question и expected_answer.',
            target: { tab: 'finale' }
          });
          return;
        }
        if (qIds.has(q.id)) {
          pushIssue({
            caseId: 'VAL-01',
            severity: 'ERROR',
            errorClass: 'SCHEMA',
            path: `finale.questions[${idx}].id`,
            message: `Дублирующийся ID вопроса финала "${q.id}".`,
            target: { tab: 'finale' }
          });
        }
        qIds.add(q.id);
      });
    }
    if (!Array.isArray(finale.proof_chains)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'finale.proof_chains',
        message: 'Поле finale.proof_chains должно быть массивом.',
        target: { tab: 'finale' }
      });
    }
    if (!isNonEmptyString(finale.solution_key)) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'finale.solution_key',
        message: 'Поле finale.solution_key не может быть пустым.',
        target: { tab: 'finale' }
      });
    }
  }

  // VAL-02: Broken references across all entities
  actsList.forEach((act, idx) => {
    if (!isPlainObject(act)) return;
    if (Array.isArray(act.open_evidence)) {
      act.open_evidence.forEach((evId, eIdx) => {
        if (!evidenceById.has(evId)) {
          pushIssue({
            caseId: 'VAL-02',
            severity: 'ERROR',
            errorClass: 'BROKEN_REF',
            path: `acts[${idx}].open_evidence[${eIdx}]`,
            message: `Акт "${act.id}" ссылается на несуществующую улику "${evId}" в open_evidence.`,
            target: { tab: 'acts', entityId: act.id }
          });
        }
      });
    }
    if (Array.isArray(act.locked_evidence)) {
      act.locked_evidence.forEach((evId, eIdx) => {
        if (!evidenceById.has(evId)) {
          pushIssue({
            caseId: 'VAL-02',
            severity: 'ERROR',
            errorClass: 'BROKEN_REF',
            path: `acts[${idx}].locked_evidence[${eIdx}]`,
            message: `Акт "${act.id}" ссылается на несуществующую улику "${evId}" в locked_evidence.`,
            target: { tab: 'acts', entityId: act.id }
          });
        }
      });
    }
    if (Array.isArray(act.trigger_evidence_ids)) {
      act.trigger_evidence_ids.forEach((evId, eIdx) => {
        if (!evidenceById.has(evId)) {
          pushIssue({
            caseId: 'VAL-02',
            severity: 'ERROR',
            errorClass: 'BROKEN_REF',
            path: `acts[${idx}].trigger_evidence_ids[${eIdx}]`,
            message: `Триггер акта "${act.id}" ссылается на несуществующую улику "${evId}".`,
            target: { tab: 'acts', entityId: act.id }
          });
        }
      });
    }
  });

  evidenceList.forEach((ev, idx) => {
    if (!isPlainObject(ev)) return;
    if (isNonEmptyString(ev.act_id) && !actById.has(ev.act_id)) {
      pushIssue({
        caseId: 'VAL-02',
        severity: 'ERROR',
        errorClass: 'BROKEN_REF',
        path: `evidence[${idx}].act_id`,
        message: `Улика "${ev.id}" ссылается на несуществующий акт "${ev.act_id}".`,
        target: { tab: 'evidence', entityId: ev.id }
      });
    }
    if (ev.unlock_condition && isPlainObject(ev.unlock_condition)) {
      const uc = ev.unlock_condition;
      if (!isNonEmptyString(uc.min_act) || !actById.has(uc.min_act)) {
        pushIssue({
          caseId: 'VAL-02',
          severity: 'ERROR',
          errorClass: 'BROKEN_REF',
          path: `evidence[${idx}].unlock_condition.min_act`,
          message: `Условие открытия улики "${ev.id}" ссылается на несуществующий акт "${String(uc.min_act)}".`,
          target: { tab: 'evidence', entityId: ev.id }
        });
      }
      if (uc.type === 'confrontation') {
        if (!isNonEmptyString(uc.suspect_id) || !suspectById.has(uc.suspect_id)) {
          pushIssue({
            caseId: 'VAL-02',
            severity: 'ERROR',
            errorClass: 'BROKEN_REF',
            path: `evidence[${idx}].unlock_condition.suspect_id`,
            message: `Условие открытия улики "${ev.id}" ссылается на несуществующего подозреваемого "${String(uc.suspect_id)}".`,
            target: { tab: 'evidence', entityId: ev.id }
          });
        }
        if (Array.isArray(uc.evidence_ids)) {
          uc.evidence_ids.forEach((reqId, rIdx) => {
            if (!evidenceById.has(reqId)) {
              pushIssue({
                caseId: 'VAL-02',
                severity: 'ERROR',
                errorClass: 'BROKEN_REF',
                path: `evidence[${idx}].unlock_condition.evidence_ids[${rIdx}]`,
                message: `Условие открытия улики "${ev.id}" ссылается на несуществующую улику "${reqId}".`,
                target: { tab: 'evidence', entityId: ev.id }
              });
            }
          });
        }
      }
    }
  });

  suspectsList.forEach((s, idx) => {
    if (!isPlainObject(s) || !Array.isArray(s.confrontations)) return;
    s.confrontations.forEach((rule, rIdx) => {
      if (!isPlainObject(rule)) return;
      if (!isNonEmptyString(rule.evidence_id) || !evidenceById.has(rule.evidence_id)) {
        pushIssue({
          caseId: 'VAL-02',
          severity: 'ERROR',
          errorClass: 'BROKEN_REF',
          path: `suspects[${idx}].confrontations[${rIdx}].evidence_id`,
          message: `Конфронтация подозреваемого "${s.id}" ссылается на несуществующую улику "${String(rule.evidence_id)}".`,
          target: { tab: 'suspects', entityId: s.id }
        });
      }
      if (!isNonEmptyString(rule.min_act) || !actById.has(rule.min_act)) {
        pushIssue({
          caseId: 'VAL-02',
          severity: 'ERROR',
          errorClass: 'BROKEN_REF',
          path: `suspects[${idx}].confrontations[${rIdx}].min_act`,
          message: `Конфронтация подозреваемого "${s.id}" ссылается на несуществующий акт "${String(rule.min_act)}".`,
          target: { tab: 'suspects', entityId: s.id }
        });
      }
      if (
        rule.unlocks_evidence_id !== null &&
        rule.unlocks_evidence_id !== undefined &&
        rule.unlocks_evidence_id !== '' &&
        !evidenceById.has(rule.unlocks_evidence_id)
      ) {
        pushIssue({
          caseId: 'VAL-02',
          severity: 'ERROR',
          errorClass: 'BROKEN_REF',
          path: `suspects[${idx}].confrontations[${rIdx}].unlocks_evidence_id`,
          message: `Конфронтация подозреваемого "${s.id}" разблокирует несуществующую улику "${rule.unlocks_evidence_id}".`,
          target: { tab: 'suspects', entityId: s.id }
        });
      }
    });
  });

  if (finale) {
    for (const cId of normalizeCulpritIds(finale.culprit_id)) {
      const culpritSuspect = suspectById.get(cId);
      if (!culpritSuspect) {
        pushIssue({
          caseId: 'VAL-02',
          severity: 'ERROR',
          errorClass: 'BROKEN_REF',
          path: 'finale.culprit_id',
          message: `В finale.culprit_id указан несуществующий подозреваемый "${cId}".`,
          target: { tab: 'finale' }
        });
      } else if (getCharacterType(culpritSuspect) === 'witness') {
        pushIssue({
          caseId: 'VAL-01',
          severity: 'ERROR',
          errorClass: 'SCHEMA',
          path: 'finale.culprit_id',
          message: `Персонаж "${cId}" является свидетелем (witness) и не может быть указан в finale.culprit_id.`,
          target: { tab: 'finale' }
        });
      }
    }
    if (Array.isArray(finale.proof_chains)) {
      finale.proof_chains.forEach((chain, cIdx) => {
        if (!isPlainObject(chain) || !Array.isArray(chain.evidence_ids)) return;
        chain.evidence_ids.forEach((evId, eIdx) => {
          if (!evidenceById.has(evId)) {
            pushIssue({
              caseId: 'VAL-02',
              severity: 'ERROR',
              errorClass: 'BROKEN_REF',
              path: `finale.proof_chains[${cIdx}].evidence_ids[${eIdx}]`,
              message: `Цепочка доказательств "${chain.id}" ссылается на несуществующую улику "${evId}".`,
              target: { tab: 'finale' }
            });
          }
        });
      });
    }
  }

  // VAL-08: finale.culprit_id vs suspects[].is_culprit consistency
  if (finale) {
    const finaleSet = new Set(normalizeCulpritIds(finale.culprit_id));
    const suspectFlagSet = new Set(
      suspectsList.filter((s) => s && s.is_culprit === true && s.id).map((s) => s.id)
    );
    const matches =
      finaleSet.size === suspectFlagSet.size &&
      Array.from(finaleSet).every((id) => suspectFlagSet.has(id));
    if (!matches) {
      pushIssue({
        caseId: 'VAL-08',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: 'finale.culprit_id',
        message: `Рассогласование виновного: finale.culprit_id (${Array.from(finaleSet).join(', ') || 'пусто'}) не совпадает с флагами is_culprit (${Array.from(suspectFlagSet).join(', ') || 'пусто'}).`,
        autoFixable: 'sync_culprit_flag',
        target: { tab: 'finale' }
      });
    }
  }

  // VAL-06: Chronology / act list sync checks
  evidenceList.forEach((ev, idx) => {
    if (!ev || !ev.id) return;
    const evAct = actById.get(ev.act_id);
    if (evAct) {
      const inOpen = Array.isArray(evAct.open_evidence) && evAct.open_evidence.includes(ev.id);
      const inLocked =
        Array.isArray(evAct.locked_evidence) && evAct.locked_evidence.includes(ev.id);

      if (ev.initial_status === 'open' && (!inOpen || inLocked)) {
        pushIssue({
          caseId: 'VAL-06',
          severity: 'ERROR',
          errorClass: 'ACT_LEAK',
          path: `evidence[${idx}]`,
          message: `Улика "${ev.id}" (open, ${ev.act_id}) не синхронизирована со списками open_evidence/locked_evidence своего акта.`,
          autoFixable: 'sync_act_lists',
          target: { tab: 'acts', entityId: ev.act_id }
        });
      }
      if (ev.initial_status === 'locked' && (!inLocked || inOpen)) {
        pushIssue({
          caseId: 'VAL-06',
          severity: 'ERROR',
          errorClass: 'ACT_LEAK',
          path: `evidence[${idx}]`,
          message: `Улика "${ev.id}" (locked, ${ev.act_id}) не синхронизирована со списками open_evidence/locked_evidence своего акта.`,
          autoFixable: 'sync_act_lists',
          target: { tab: 'acts', entityId: ev.act_id }
        });
      }

      for (const otherAct of actsList) {
        if (!otherAct || otherAct.id === ev.act_id) continue;
        if (
          (Array.isArray(otherAct.open_evidence) && otherAct.open_evidence.includes(ev.id)) ||
          (Array.isArray(otherAct.locked_evidence) && otherAct.locked_evidence.includes(ev.id))
        ) {
          pushIssue({
            caseId: 'VAL-06',
            severity: 'ERROR',
            errorClass: 'ACT_LEAK',
            path: `acts`,
            message: `Улика "${ev.id}" принадлежит акту "${ev.act_id}", но также включена в списки акта "${otherAct.id}".`,
            autoFixable: 'sync_act_lists',
            target: { tab: 'acts', entityId: otherAct.id }
          });
        }
      }

      if (ev.unlock_condition && ev.unlock_condition.min_act) {
        const minAct = actById.get(ev.unlock_condition.min_act);
        if (minAct && minAct.order < evAct.order) {
          pushIssue({
            caseId: 'VAL-06',
            severity: 'ERROR',
            errorClass: 'ACT_LEAK',
            path: `evidence[${idx}].unlock_condition.min_act`,
            message: `Улика "${ev.id}" принадлежит акту ${ev.act_id} (order ${evAct.order}), но min_act установлен на более ранний акт ${minAct.id} (order ${minAct.order}).`,
            autoFixable: 'sync_confrontations',
            target: { tab: 'evidence', entityId: ev.id }
          });
        }
      }
    }
  });

  suspectsList.forEach((s, idx) => {
    if (!s || !Array.isArray(s.confrontations)) return;
    s.confrontations.forEach((rule, rIdx) => {
      if (!rule || !rule.unlocks_evidence_id) return;
      const targetEv = evidenceById.get(rule.unlocks_evidence_id);
      const targetAct = targetEv ? actById.get(targetEv.act_id) : undefined;
      const ruleMinAct = actById.get(rule.min_act);
      if (targetEv && targetAct && ruleMinAct && ruleMinAct.order < targetAct.order) {
        pushIssue({
          caseId: 'VAL-06',
          severity: 'ERROR',
          errorClass: 'ACT_LEAK',
          path: `suspects[${idx}].confrontations[${rIdx}].min_act`,
          message: `Конфронтация подозреваемого "${s.id}" разблокирует улику "${targetEv.id}" (${targetAct.id}) раньше её акта (min_act=${ruleMinAct.id}).`,
          autoFixable: 'sync_confrontations',
          target: { tab: 'suspects', entityId: s.id }
        });
      }
    });
  });

  // VAL-07: Mirror rule consistency between evidence.unlock_condition and suspects.confrontations
  const rulesUnlockingEvidence = new Map<
    string,
    Array<{ suspectId: string; evidenceId: string; minAct: string }>
  >();

  suspectsList.forEach((s, sIdx) => {
    if (!s || !Array.isArray(s.confrontations)) return;
    s.confrontations.forEach((rule, rIdx) => {
      if (!rule || !rule.unlocks_evidence_id) return;
      const list = rulesUnlockingEvidence.get(rule.unlocks_evidence_id) ?? [];
      list.push({
        suspectId: s.id,
        evidenceId: rule.evidence_id,
        minAct: rule.min_act
      });
      rulesUnlockingEvidence.set(rule.unlocks_evidence_id, list);

      const targetEv = evidenceById.get(rule.unlocks_evidence_id);
      if (targetEv) {
        if (targetEv.initial_status !== 'locked' || targetEv.unlock_condition?.type !== 'confrontation') {
          pushIssue({
            caseId: 'VAL-07',
            severity: 'ERROR',
            errorClass: 'BROKEN_REF',
            path: `suspects[${sIdx}].confrontations[${rIdx}].unlocks_evidence_id`,
            message: `Правило у "${s.id}" открывает "${targetEv.id}", но эта улика не имеет статуса locked с типом confrontation.`,
            autoFixable: 'sync_confrontations',
            target: { tab: 'suspects', entityId: s.id }
          });
        } else if (targetEv.unlock_condition.suspect_id === s.id) {
          const reqList = targetEv.unlock_condition.evidence_ids ?? [];
          if (!reqList.includes(rule.evidence_id) || targetEv.unlock_condition.min_act !== rule.min_act) {
            pushIssue({
              caseId: 'VAL-07',
              severity: 'ERROR',
              errorClass: 'BROKEN_REF',
              path: `suspects[${sIdx}].confrontations[${rIdx}]`,
              message: `Рассогласование правила конфронтации у "${s.id}" с unlock_condition улики "${targetEv.id}".`,
              autoFixable: 'sync_confrontations',
              target: { tab: 'evidence', entityId: targetEv.id }
            });
          }
        }
      }
    });
  });

  evidenceList.forEach((ev, idx) => {
    if (!ev || ev.initial_status !== 'locked' || !ev.unlock_condition) return;
    if (ev.unlock_condition.type === 'confrontation') {
      const suspectId = ev.unlock_condition.suspect_id;
      const reqIds = ev.unlock_condition.evidence_ids ?? [];
      const minAct = ev.unlock_condition.min_act;
      const suspect = suspectId ? suspectById.get(suspectId) : undefined;
      if (suspect && Array.isArray(reqIds)) {
        for (const reqId of reqIds) {
          const match = suspect.confrontations?.find(
            (r) =>
              r.unlocks_evidence_id === ev.id &&
              r.evidence_id === reqId &&
              r.min_act === minAct
          );
          if (!match) {
            pushIssue({
              caseId: 'VAL-07',
              severity: 'ERROR',
              errorClass: 'BROKEN_REF',
              path: `evidence[${idx}].unlock_condition`,
              message: `В unlock_condition улики "${ev.id}" указана конфронтация ${suspectId} + ${reqId} (${minAct}), но у подозреваемого отсутствует зеркальное правило.`,
              autoFixable: 'sync_confrontations',
              target: { tab: 'evidence', entityId: ev.id }
            });
          }
        }
      }
    }
  });

  // Progressive reachability & Cycle/Softlock analysis (VAL-03, VAL-04)
  const sortedActs = [...actsList]
    .filter((a) => a && typeof a.order === 'number')
    .sort((a, b) => a.order - b.order);

  const reachableAtAct = new Map<string, number>();

  for (const act of sortedActs) {
    for (const ev of evidenceList) {
      if (!ev || !ev.id) continue;
      const evAct = actById.get(ev.act_id);
      if (ev.initial_status === 'open' && evAct && evAct.order <= act.order) {
        if (!reachableAtAct.has(ev.id)) {
          reachableAtAct.set(ev.id, evAct.order);
        }
      }
    }

    let changed = true;
    while (changed) {
      changed = false;
      for (const ev of evidenceList) {
        if (!ev || !ev.id || reachableAtAct.has(ev.id)) continue;
        const evAct = actById.get(ev.act_id);
        if (!evAct || evAct.order > act.order) continue;
        if (ev.initial_status !== 'locked' || !ev.unlock_condition) continue;

        const uc = ev.unlock_condition;
        const minAct = actById.get(uc.min_act);
        if (!minAct || minAct.order > act.order || minAct.order < evAct.order) {
          continue;
        }

        if (uc.type === 'code') {
          if (isNonEmptyString(uc.access_code)) {
            reachableAtAct.set(ev.id, act.order);
            changed = true;
          }
        } else if (uc.type === 'confrontation') {
          const rules = rulesUnlockingEvidence.get(ev.id) ?? [];
          const canUnlockNow = rules.some((rule) => {
            const ruleAct = actById.get(rule.minAct);
            const prereqAct = reachableAtAct.get(rule.evidenceId);
            return (
              ruleAct &&
              ruleAct.order <= act.order &&
              ruleAct.order >= evAct.order &&
              prereqAct !== undefined &&
              prereqAct <= act.order
            );
          });
          if (canUnlockNow) {
            reachableAtAct.set(ev.id, act.order);
            changed = true;
          }
        }
      }
    }
  }

  // Build dependency graph of unreachable locked nodes to detect cycles (VAL-03)
  const unreachableLocked = evidenceList.filter(
    (ev) => ev && ev.id && ev.initial_status === 'locked' && !reachableAtAct.has(ev.id)
  );
  const unreachableSet = new Set(unreachableLocked.map((ev) => ev.id));
  const dependencyAdjacency = new Map<string, string[]>();

  for (const ev of unreachableLocked) {
    const deps = new Set<string>();
    const rules = rulesUnlockingEvidence.get(ev.id) ?? [];
    for (const rule of rules) {
      if (unreachableSet.has(rule.evidenceId) || rule.evidenceId === ev.id) {
        deps.add(rule.evidenceId);
      }
    }
    if (ev.unlock_condition?.type === 'confrontation' && Array.isArray(ev.unlock_condition.evidence_ids)) {
      for (const reqId of ev.unlock_condition.evidence_ids) {
        if (unreachableSet.has(reqId) || reqId === ev.id) {
          deps.add(reqId);
        }
      }
    }
    dependencyAdjacency.set(ev.id, Array.from(deps));
  }

  const cyclicNodes = findCyclicNodes(dependencyAdjacency);
  for (const cyclicId of cyclicNodes) {
    pushIssue({
      caseId: 'VAL-03',
      severity: 'ERROR',
      errorClass: 'CYCLE',
      path: `evidence.${cyclicId}`,
      message: `Обнаружена циклическая зависимость разблокировки улики "${cyclicId}" без внешней точки входа.`,
      target: { tab: 'evidence', entityId: cyclicId }
    });
  }

  // VAL-04: Softlocks on unreachable or misconfigured locked evidence
  evidenceList.forEach((ev, idx) => {
    if (!ev || !ev.id || ev.initial_status !== 'locked') return;
    if (cyclicNodes.has(ev.id)) return;

    if (!ev.unlock_condition) {
      pushIssue({
        caseId: 'VAL-04',
        severity: 'ERROR',
        errorClass: 'SOFTLOCK',
        path: `evidence[${idx}].unlock_condition`,
        message: `Закрытая улика "${ev.id}" не имеет unlock_condition (Soft-lock).`,
        target: { tab: 'evidence', entityId: ev.id }
      });
      return;
    }

    if (ev.unlock_condition.type === 'code' && !isNonEmptyString(ev.unlock_condition.access_code)) {
      pushIssue({
        caseId: 'VAL-04',
        severity: 'ERROR',
        errorClass: 'SOFTLOCK',
        path: `evidence[${idx}].unlock_condition.access_code`,
        message: `У кодовой улики "${ev.id}" не задан непустой access_code (Soft-lock).`,
        target: { tab: 'evidence', entityId: ev.id }
      });
      return;
    }

    if (ev.unlock_condition.type === 'confrontation') {
      const reqIds = ev.unlock_condition.evidence_ids ?? [];
      const rules = rulesUnlockingEvidence.get(ev.id) ?? [];
      if (reqIds.length === 0 || rules.length === 0) {
        pushIssue({
          caseId: 'VAL-04',
          severity: 'ERROR',
          errorClass: 'SOFTLOCK',
          path: `evidence[${idx}].unlock_condition`,
          message: `Недостижимая закрытая улика "${ev.id}": отсутствуют правила конфронтации для разблокировки.`,
          target: { tab: 'evidence', entityId: ev.id }
        });
        return;
      }
    }

    if (!reachableAtAct.has(ev.id)) {
      pushIssue({
        caseId: 'VAL-04',
        severity: 'ERROR',
        errorClass: 'SOFTLOCK',
        path: `evidence[${idx}]`,
        message: `Улика "${ev.id}" недостижима в графе расследования (Soft-lock).`,
        target: { tab: 'evidence', entityId: ev.id }
      });
    }
  });

  // VAL-05: key_evidence trigger checks
  actsList.forEach((act, idx) => {
    if (!act || act.trigger !== 'key_evidence') return;
    const triggerIds = act.trigger_evidence_ids ?? [];
    if (triggerIds.length === 0) {
      pushIssue({
        caseId: 'VAL-05',
        severity: 'ERROR',
        errorClass: 'SOFTLOCK',
        path: `acts[${idx}].trigger_evidence_ids`,
        message: `Акт "${act.id}" использует триггер key_evidence, но trigger_evidence_ids пуст.`,
        target: { tab: 'acts', entityId: act.id }
      });
      return;
    }
    for (const evId of triggerIds) {
      const ev = evidenceById.get(evId);
      if (!ev) continue;
      const reachedOrder = reachableAtAct.get(evId);
      const evAct = actById.get(ev.act_id);
      if (
        (evAct && evAct.order > act.order) ||
        reachedOrder === undefined ||
        reachedOrder > act.order
      ) {
        pushIssue({
          caseId: 'VAL-05',
          severity: 'ERROR',
          errorClass: 'SOFTLOCK',
          path: `acts[${idx}].trigger_evidence_ids`,
          message: `Ключевая улика "${evId}" в триггере акта "${act.id}" недоступна до завершения этого акта.`,
          target: { tab: 'acts', entityId: act.id }
        });
      }
    }
  });

  // VAL-09: Missing physical media warnings
  const normalizedAssets = new Set<string>();
  if (availableAssets) {
    for (const rawPath of availableAssets) {
      const norm = normalizeAssetPath(rawPath);
      if (norm) normalizedAssets.add(norm);
    }
  }

  evidenceList.forEach((ev, idx) => {
    if (!ev || !ev.id) return;
    const normSrc = ev.media_src ? normalizeAssetPath(ev.media_src) : null;
    if (!normSrc || !normalizedAssets.has(normSrc)) {
      pushIssue({
        caseId: 'VAL-09',
        severity: 'WARNING',
        errorClass: 'MEDIA_MISSING',
        path: `evidence[${idx}].media_src`,
        message: `Медиафайл для улики "${ev.id}" отсутствует (${ev.media_src ?? 'не задан'}). В игре будет показан тематический плейсхолдер и текст content.`,
        target: { tab: 'evidence', entityId: ev.id }
      });
    }
  });

  suspectsList.forEach((s, idx) => {
    if (!s || !s.id) return;
    const normSrc = s.portrait_src ? normalizeAssetPath(s.portrait_src) : null;
    if (!normSrc || !normalizedAssets.has(normSrc)) {
      pushIssue({
        caseId: 'VAL-09',
        severity: 'WARNING',
        errorClass: 'MEDIA_MISSING',
        path: `suspects[${idx}].portrait_src`,
        message: `Портрет подозреваемого "${s.id}" отсутствует (${s.portrait_src ?? 'не задан'}). Будет использован силуэт темы.`,
        target: { tab: 'suspects', entityId: s.id }
      });
    }
  });

  const validateOptionalMedia = (
    rawSrc: unknown,
    fieldPath: string,
    label: string,
    tab: ValidationTarget['tab']
  ) => {
    if (typeof rawSrc !== 'string' || !rawSrc.trim()) return;
    const norm = normalizeAssetPath(rawSrc);
    if (!norm) {
      pushIssue({
        caseId: 'VAL-01',
        severity: 'ERROR',
        errorClass: 'SCHEMA',
        path: fieldPath,
        message: `Некорректный относительный путь к медиафайлу в "${fieldPath}".`,
        target: { tab }
      });
      return;
    }
    if (!normalizedAssets.has(norm)) {
      pushIssue({
        caseId: 'VAL-09',
        severity: 'WARNING',
        errorClass: 'MEDIA_MISSING',
        path: fieldPath,
        message: `Изображение для ${label} не найдено в пакете (${rawSrc}).`,
        target: { tab }
      });
    }
  };

  if (isPlainObject(raw.passport)) {
    validateOptionalMedia(
      raw.passport.briefing_image_src,
      'passport.briefing_image_src',
      'вводного брифинга',
      'passport'
    );
    if (isPlainObject(raw.passport.authority_sender)) {
      validateOptionalMedia(
        raw.passport.authority_sender.avatar_src,
        'passport.authority_sender.avatar_src',
        'отправителя официальных сводок',
        'passport'
      );
    }
  }
  if (finale) {
    validateOptionalMedia(
      finale.finale_image_src,
      'finale.finale_image_src',
      'финальной развязки',
      'finale'
    );
  }

  // VAL-10: Finale proof chains reachability & red herring checks
  if (finale && Array.isArray(finale.proof_chains)) {
    finale.proof_chains.forEach((chain, cIdx) => {
      if (!chain || !Array.isArray(chain.evidence_ids)) return;
      chain.evidence_ids.forEach((evId, eIdx) => {
        const ev = evidenceById.get(evId);
        if (!ev) return;
        if (!reachableAtAct.has(evId)) {
          pushIssue({
            caseId: 'VAL-10',
            severity: 'ERROR',
            errorClass: 'SOFTLOCK',
            path: `finale.proof_chains[${cIdx}].evidence_ids[${eIdx}]`,
            message: `Улика "${evId}" в финальной цепочке "${chain.name}" недостижима к концу игры.`,
            target: { tab: 'finale' }
          });
        } else if (ev.is_true_clue === false) {
          pushIssue({
            caseId: 'VAL-10',
            severity: 'WARNING',
            errorClass: 'SOFTLOCK',
            path: `finale.proof_chains[${cIdx}].evidence_ids[${eIdx}]`,
            message: `Улика "${evId}" в финальной цепочке «${chain.name}» отмечена как ложный след (is_true_clue: false). Если это использовано намеренно для опровержения версии, игнорируйте предупреждение; иначе проверьте цепочку доказательств.`,
            target: { tab: 'finale' }
          });
        }
      });
    });
  }

  const errors = issues.filter((item) => item.severity === 'ERROR');
  const warnings = issues.filter((item) => item.severity === 'WARNING');

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    issues,
    reachableEvidenceIds: Array.from(reachableAtAct.keys()),
    cyclicEvidenceIds: Array.from(cyclicNodes)
  };
}
