import type { CaseScenario } from '../types/case';
import type {
  PlayerAct,
  PlayerCodeLockedSlot,
  PlayerDebrief,
  PlayerEvidence,
  PlayerSuspect,
  PlayerViewState,
  PublishedBulletin,
  SessionState
} from '../types/session';
import { normalizeAssetPath } from './packageIO';
import {
  EMPTY_INVESTIGATION_BOARD,
  getEffectiveRemainingMs,
  getInterrogationMinActOrder,
  getSuspectQuotaSummary,
  sanitizeInvestigationBoard
} from './stateMachine';
import { getCharacterType, normalizeActBulletin, normalizeCulpritIds } from './validator';

function evaluateKeywordMatch(
  teamAnswer: string,
  keywords?: string[]
): boolean | null {
  if (!keywords || keywords.length === 0) return null;
  const norm = teamAnswer.trim().toLowerCase();
  if (!norm) return false;
  return keywords.some((kw) => norm.includes(kw.trim().toLowerCase()));
}

export function projectPlayerView(
  scenario: CaseScenario,
  session: SessionState,
  now: number = Date.now()
): PlayerViewState {
  const sortedActs = [...scenario.acts].sort((a, b) => a.order - b.order);
  const actOrderById = new Map(sortedActs.map((a) => [a.id, a.order]));

  const unlockedActs: PlayerAct[] = sortedActs
    .filter((act) => act.order <= session.currentActOrder)
    .map((act) => ({
      id: act.id,
      order: act.order,
      title: act.title,
      recommended_duration_minutes: act.recommended_duration_minutes,
      trigger: act.trigger,
      goal: act.goal
    }));

  const currentAct: PlayerAct =
    unlockedActs[unlockedActs.length - 1] ?? {
      id: sortedActs[0]?.id ?? 'ACT-1',
      order: sortedActs[0]?.order ?? 1,
      title: sortedActs[0]?.title ?? 'Акт 1',
      recommended_duration_minutes: sortedActs[0]?.recommended_duration_minutes,
      trigger: sortedActs[0]?.trigger ?? 'manual_gm',
      goal: sortedActs[0]?.goal ?? ''
    };

  const maxOrder = sortedActs[sortedActs.length - 1]?.order ?? 1;
  const canPlayerAdvanceAct =
    session.status === 'active' &&
    currentAct.order < maxOrder &&
    (session.soloMode || currentAct.trigger === 'manual_player');

  const openedSet = new Set(session.openedEvidenceIds);
  const seenSet = new Set(session.seenEvidenceIds);
  const revealedHintSet = new Set(session.revealedHintEvidenceIds);

  const openEvidence: PlayerEvidence[] = [];
  const codeLockedSlots: PlayerCodeLockedSlot[] = [];
  let lockedConfrontationCount = 0;

  for (const ev of scenario.evidence) {
    const evActOrder = actOrderById.get(ev.act_id) ?? 1;
    if (evActOrder > session.currentActOrder) {
      continue;
    }

    if (openedSet.has(ev.id)) {
      const hasHint = Boolean(
        scenario.passport.mode.hints_enabled && ev.hint && ev.hint.trim().length > 0
      );
      openEvidence.push({
        id: ev.id,
        title: ev.title,
        media_type: ev.media_type,
        media_src: ev.media_src ?? null,
        act_id: ev.act_id,
        content: ev.content,
        hasHint,
        hint: hasHint && revealedHintSet.has(ev.id) ? (ev.hint ?? null) : null,
        isNew: !seenSet.has(ev.id),
        tags: (session.evidenceTags[ev.id] ?? []).slice(0, 1)
      });
    } else if (ev.unlock_condition?.type === 'code') {
      const minOrder = actOrderById.get(ev.unlock_condition.min_act) ?? evActOrder;
      if (session.currentActOrder >= minOrder) {
        codeLockedSlots.push({
          id: ev.id,
          act_id: ev.act_id,
          media_type: ev.media_type,
          code_prompt:
            ev.unlock_condition.code_prompt?.trim() ||
            `Введите код доступа для разблокировки материала ${ev.id}`
        });
      }
    } else {
      lockedConfrontationCount += 1;
    }
  }

  const askedSet = new Set(session.askedBasicQaKeys);
  const suspects: PlayerSuspect[] = scenario.suspects.map((s) => {
    const quotas = getSuspectQuotaSummary(scenario, session, s.id);
    const characterType = getCharacterType(s);
    const testimony =
      (typeof s.testimony === 'string' && s.testimony.trim()) ||
      (characterType === 'witness' ? s.alibi : '');
    return {
      id: s.id,
      name: s.name,
      age: s.age ?? null,
      role: s.role,
      characterType,
      portrait_src: s.portrait_src ?? null,
      bio: s.bio,
      motive: s.motive,
      alibi: s.alibi,
      testimony,
      basic_qa: s.basic_qa.map((qa, idx) => {
        const asked = askedSet.has(`${s.id}::${idx}`);
        return {
          question: qa.question,
          answer: asked ? qa.answer : '',
          asked
        };
      }),
      askedBasicCount: quotas.askedBasicCount,
      maxBasicQuestions: quotas.maxBasicQuestions,
      usedConfrontationEvidenceIds: quotas.usedConfrontationEvidenceIds,
      matchedConfrontationEvidenceIds: quotas.matchedConfrontationEvidenceIds,
      triedThisActEvidenceIds: quotas.triedThisActEvidenceIds,
      maxConfrontations: quotas.maxConfrontations
    };
  });

  const finaleQuestions = scenario.finale.questions.map((q) => ({
    id: q.id,
    question: q.question
  }));

  const culpritIds = normalizeCulpritIds(scenario.finale.culprit_id);
  // Always expose multi-select checkboxes so UI never leaks culprit count before reveal
  const supportsMultiCulprit = true;

  let liveValidation: PlayerViewState['liveValidation'] = null;
  if (
    scenario.passport.mode.live_validation_enabled &&
    session.finaleSubmission &&
    session.status !== 'revealed'
  ) {
    const sub = session.finaleSubmission;
    const culpritMatch =
      culpritIds.length === sub.selectedCulpritIds.length &&
      culpritIds.every((id) => sub.selectedCulpritIds.includes(id));
    const questionMatches: Record<string, boolean | null> = {};
    for (const q of scenario.finale.questions) {
      questionMatches[q.id] = evaluateKeywordMatch(
        sub.answers[q.id] ?? '',
        q.accepted_keywords
      );
    }
    liveValidation = { culpritMatch, questionMatches };
  }

  let debrief: PlayerDebrief | null = null;
  if (session.status === 'revealed') {
    const sub = session.finaleSubmission;
    const selected = sub?.selectedCulpritIds ?? [];
    const culpritMatch =
      culpritIds.length === selected.length &&
      culpritIds.every((id) => selected.includes(id));
    const culpritPartialMatch =
      !culpritMatch && selected.some((id) => culpritIds.includes(id));
    const rawFinaleImg = scenario.finale.finale_image_src
      ? normalizeAssetPath(scenario.finale.finale_image_src)
      : null;

    const evidenceById = new Map(scenario.evidence.map((e) => [e.id, e]));

    debrief = {
      culpritIds,
      selectedCulpritIds: selected,
      culpritMatch,
      culpritPartialMatch,
      questions: scenario.finale.questions.map((q) => ({
        id: q.id,
        question: q.question,
        teamAnswer: sub?.answers[q.id] ?? '',
        expectedAnswer: q.expected_answer,
        keywordMatch: evaluateKeywordMatch(
          sub?.answers[q.id] ?? '',
          q.accepted_keywords
        )
      })),
      proofChains: scenario.finale.proof_chains.map((chain) => ({
        id: chain.id,
        name: chain.name,
        evidence: chain.evidence_ids.map((evId) => ({
          id: evId,
          title: evidenceById.get(evId)?.title ?? evId,
          discovered: openedSet.has(evId)
        }))
      })),
      solutionKey: scenario.finale.solution_key,
      finaleImageSrc: rawFinaleImg,
      allEvidence: scenario.evidence.map((ev) => ({
        id: ev.id,
        title: ev.title,
        act_id: ev.act_id,
        media_type: ev.media_type,
        media_src: ev.media_src ?? null,
        is_true_clue: ev.is_true_clue,
        content: ev.content,
        gm_note: ev.gm_note ?? null,
        discovered: openedSet.has(ev.id)
      }))
    };
  }

  const rawBoard = session.investigationBoard
    ? sanitizeInvestigationBoard(session.investigationBoard)
    : EMPTY_INVESTIGATION_BOARD;
  const openEvidenceIdsSet = new Set(openEvidence.map((e) => e.id));
  const suspectIdsSet = new Set(suspects.map((s) => s.id));
  const visibleNodes = rawBoard.nodes.filter((n) =>
    n.kind === 'evidence' ? openEvidenceIdsSet.has(n.refId) : suspectIdsSet.has(n.refId)
  );
  const visibleAnchorKeys = new Set<string>(visibleNodes.map((n) => n.key));
  for (const note of rawBoard.notes) {
    visibleAnchorKeys.add(`note:${note.id}`);
  }
  const investigationBoard = {
    nodes: visibleNodes,
    notes: rawBoard.notes,
    links: rawBoard.links.filter(
      (link) => visibleAnchorKeys.has(link.fromKey) && visibleAnchorKeys.has(link.toKey)
    )
  };

  const interrogationMinActOrder = getInterrogationMinActOrder(scenario);
  const unlockAct = sortedActs.find((a) => a.order === interrogationMinActOrder) ?? null;
  const interrogationMinActTitle = unlockAct ? unlockAct.title : null;
  const interrogationLocked = session.currentActOrder < interrogationMinActOrder;

  const briefingImageSrc = scenario.passport.briefing_image_src
    ? normalizeAssetPath(scenario.passport.briefing_image_src)
    : null;
  const rawSender = scenario.passport.authority_sender;
  const authoritySender =
    rawSender && rawSender.name?.trim()
      ? {
          name: rawSender.name.trim(),
          role: rawSender.role?.trim() || undefined,
          avatarSrc: rawSender.avatar_src ? normalizeAssetPath(rawSender.avatar_src) : null
        }
      : null;

  const publishedSet = new Set(session.publishedBulletinActIds ?? []);
  const publishedBulletins: PublishedBulletin[] = [];
  for (const act of sortedActs) {
    if (!publishedSet.has(act.id)) continue;
    const bulletin = normalizeActBulletin(act.authority_bulletin);
    if (!bulletin) continue;
    publishedBulletins.push({
      actId: act.id,
      actOrder: act.order,
      senderName: authoritySender?.name ?? 'Официальная сводка',
      senderRole: authoritySender?.role,
      senderAvatarSrc: authoritySender?.avatarSrc ?? null,
      title: bulletin.title ?? `Сводка этапа ${act.order}: ${act.title}`,
      message: bulletin.message,
      publishedAt: session.publishedBulletinTimes?.[act.id] ?? session.updatedAt
    });
  }

  return {
    sessionId: session.sessionId,
    storageKey: session.storageKey,
    caseId: scenario.passport.case_id,
    title: scenario.passport.title,
    archiveNumber: scenario.passport.archive_number ?? null,
    visualTheme: scenario.passport.visual_theme,
    themeTokens: scenario.passport.theme_tokens,
    setting: scenario.passport.setting,
    difficulty: scenario.passport.difficulty ?? 'medium',
    briefing: scenario.passport.briefing,
    briefingImageSrc,
    authoritySender,
    publishedBulletins,
    mode: scenario.passport.mode,
    soloMode: session.soloMode,
    status: session.status,
    totalActs: sortedActs.length,
    currentAct,
    unlockedActs,
    canPlayerAdvanceAct,
    interrogationMinActOrder,
    interrogationMinActTitle,
    interrogationLocked,
    timerDurationMs: session.timerDurationMs,
    timerRemainingMs: getEffectiveRemainingMs(session, now),
    timerRunning: session.timerRunning,
    timerAnchorAt: session.timerAnchorAt,
    openEvidence,
    codeLockedSlots,
    lockedConfrontationCount,
    suspects,
    interrogationLog: session.interrogationLog,
    notifications: session.notifications,
    teamNotes: session.teamNotes,
    documentHighlights: session.documentHighlights,
    schemaAnnotations: session.schemaAnnotations,
    investigationBoard,
    finaleQuestions,
    supportsMultiCulprit,
    finaleSubmission: session.finaleSubmission,
    liveValidation,
    debriefShowAllEvidence: session.debriefShowAllEvidence,
    debrief
  };
}
