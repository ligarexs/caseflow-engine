import type { CaseScenario, ConfrontationRule } from '../types/case';
import { normalizeCulpritIds } from './validator';

export function syncActEvidenceLists(scenario: CaseScenario): CaseScenario {
  const nextActs = scenario.acts.map((act) => {
    const bound = scenario.evidence.filter((ev) => ev.act_id === act.id);
    return {
      ...act,
      open_evidence: bound.filter((ev) => ev.initial_status === 'open').map((ev) => ev.id),
      locked_evidence: bound.filter((ev) => ev.initial_status === 'locked').map((ev) => ev.id)
    };
  });

  return {
    ...scenario,
    acts: nextActs
  };
}

export function syncConfrontationsFromEvidence(scenario: CaseScenario): CaseScenario {
  const actOrderById = new Map(scenario.acts.map((a) => [a.id, a.order]));
  const actIdByOrder = new Map(scenario.acts.map((a) => [a.order, a.id]));

  // Clamp min_act on evidence unlock_condition to be >= evidence act order
  const nextEvidence = scenario.evidence.map((ev) => {
    if (!ev.unlock_condition) return ev;
    const evOrder = actOrderById.get(ev.act_id);
    const minOrder = actOrderById.get(ev.unlock_condition.min_act);
    if (evOrder !== undefined && (minOrder === undefined || minOrder < evOrder)) {
      return {
        ...ev,
        unlock_condition: {
          ...ev.unlock_condition,
          min_act: actIdByOrder.get(evOrder) ?? ev.act_id
        }
      };
    }
    return ev;
  });

  const evidenceById = new Map(nextEvidence.map((ev) => [ev.id, ev]));

  const nextSuspects = scenario.suspects.map((suspect) => {
    // Keep only valid rules referencing locked confrontation evidence with aligned min_act
    const keptRules: ConfrontationRule[] = [];
    for (const rule of suspect.confrontations) {
      if (!rule.unlocks_evidence_id) {
        keptRules.push(rule);
        continue;
      }
      const targetEv = evidenceById.get(rule.unlocks_evidence_id);
      if (
        !targetEv ||
        targetEv.initial_status !== 'locked' ||
        targetEv.unlock_condition?.type !== 'confrontation'
      ) {
        continue;
      }
      const targetActOrder = actOrderById.get(targetEv.act_id) ?? 1;
      const ruleActOrder = actOrderById.get(rule.min_act) ?? targetActOrder;
      const effectiveMinAct =
        targetEv.unlock_condition.suspect_id === suspect.id
          ? targetEv.unlock_condition.min_act
          : ruleActOrder < targetActOrder
            ? targetEv.act_id
            : rule.min_act;

      if (targetEv.unlock_condition.suspect_id === suspect.id) {
        const reqIds = targetEv.unlock_condition.evidence_ids ?? [];
        if (!reqIds.includes(rule.evidence_id)) {
          continue;
        }
      }

      keptRules.push({
        ...rule,
        min_act: effectiveMinAct
      });
    }

    // Add missing mirror rules declared on evidence.unlock_condition for this suspect
    for (const ev of nextEvidence) {
      if (
        ev.initial_status === 'locked' &&
        ev.unlock_condition?.type === 'confrontation' &&
        ev.unlock_condition.suspect_id === suspect.id
      ) {
        const reqIds = ev.unlock_condition.evidence_ids ?? [];
        for (const reqId of reqIds) {
          const exists = keptRules.some(
            (r) => r.unlocks_evidence_id === ev.id && r.evidence_id === reqId
          );
          if (!exists) {
            keptRules.push({
              evidence_id: reqId,
              min_act: ev.unlock_condition.min_act || ev.act_id,
              response: `Персонаж реагирует на улику ${reqId} и раскрывает материал ${ev.id}.`,
              unlocks_evidence_id: ev.id
            });
          }
        }
      }
    }

    return {
      ...suspect,
      confrontations: keptRules
    };
  });

  return {
    ...scenario,
    evidence: nextEvidence,
    suspects: nextSuspects
  };
}

export function syncCulpritFlags(scenario: CaseScenario): CaseScenario {
  const culpritSet = new Set(normalizeCulpritIds(scenario.finale.culprit_id));
  return {
    ...scenario,
    suspects: scenario.suspects.map((s) => ({
      ...s,
      is_culprit: culpritSet.has(s.id)
    }))
  };
}
