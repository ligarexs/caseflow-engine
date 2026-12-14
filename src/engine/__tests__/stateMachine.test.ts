import { describe, expect, it } from 'vitest';
import { normalizeAssetPath, packCaseArchive, unpackCaseArchive } from '../packageIO';
import { projectPlayerView } from '../projection';
import {
  NEUTRAL_CONFRONTATION_RESPONSE,
  applyEngineAction,
  createInitialSession,
  getEffectiveRemainingMs
} from '../stateMachine';
import { resolveThemePreset, sanitizeThemeTokens } from '../themes';
import type { CaseScenario } from '../../types/case';

function createEngineTestScenario(): CaseScenario {
  return {
    schema_version: '1.0',
    passport: {
      case_id: 'CASE-ENGINE-SPEC',
      title: 'Спецификационный тест ядра',
      archive_number: 'SPEC-001',
      visual_theme: 'Кибер-терминал (неон)',
      theme_tokens: {
        '--accent': '#19d68e',
        '--bad-url': 'url(https://evil.example/a.png)'
      },
      setting: 'Тестовый стенд',
      timer_minutes: 30,
      difficulty: 'high',
      mode: {
        act_switching: 'key_evidence',
        hints_enabled: true,
        live_validation_enabled: false,
        reveal_solution_at_end: false
      },
      briefing: 'Стартовый брифинг без секретов.'
    },
    acts: [
      {
        id: 'ACT-1',
        order: 1,
        title: 'Этап первый',
        recommended_duration_minutes: 10,
        trigger: 'key_evidence',
        trigger_evidence_ids: ['EV-02'],
        goal: 'Открыть код EV-02',
        open_evidence: ['EV-01'],
        locked_evidence: ['EV-02']
      },
      {
        id: 'ACT-2',
        order: 2,
        title: 'Этап второй',
        recommended_duration_minutes: 10,
        trigger: 'timer',
        goal: 'Разблокировать EV-04 двумя путями',
        open_evidence: ['EV-03'],
        locked_evidence: ['EV-04']
      },
      {
        id: 'ACT-3',
        order: 3,
        title: 'Этап третий',
        recommended_duration_minutes: 10,
        trigger: 'manual_gm',
        goal: 'Сдать финальный рапорт',
        open_evidence: [],
        locked_evidence: []
      }
    ],
    evidence: [
      {
        id: 'EV-01',
        title: 'Первичный лог',
        media_type: 'document',
        act_id: 'ACT-1',
        initial_status: 'open',
        unlock_condition: null,
        is_true_clue: true,
        content: 'Публичное содержание EV-01',
        hint: 'HINT_SENTINEL_EV01',
        gm_note: 'SECRET_GM_NOTE_EV01',
        media_prompt: 'SECRET_MEDIA_PROMPT_EV01'
      },
      {
        id: 'EV-02',
        title: 'Скрытый шифр-пакет',
        media_type: 'schema',
        act_id: 'ACT-1',
        initial_status: 'locked',
        unlock_condition: {
          type: 'code',
          access_code: 'ALPHA-42',
          code_prompt: 'Код из сектора А',
          min_act: 'ACT-1'
        },
        is_true_clue: true,
        content: 'SECRET_LOCKED_CONTENT_EV02',
        gm_note: 'SECRET_GM_NOTE_EV02'
      },
      {
        id: 'EV-03',
        title: 'Улика второго акта',
        media_type: 'photo',
        act_id: 'ACT-2',
        initial_status: 'open',
        unlock_condition: null,
        is_true_clue: true,
        content: 'SECRET_FUTURE_ACT2_CONTENT_EV03',
        gm_note: 'SECRET_GM_NOTE_EV03'
      },
      {
        id: 'EV-04',
        title: 'Скрытая запись допроса',
        media_type: 'audio',
        act_id: 'ACT-2',
        initial_status: 'locked',
        unlock_condition: {
          type: 'confrontation',
          suspect_id: 'S-01',
          evidence_ids: ['EV-01', 'EV-03'],
          min_act: 'ACT-2'
        },
        is_true_clue: true,
        content: 'SECRET_CONVERGENT_CONTENT_EV04',
        gm_note: 'SECRET_GM_NOTE_EV04'
      }
    ],
    suspects: [
      {
        id: 'S-01',
        name: 'Субъект Первый',
        age: 33,
        role: 'Оператор',
        is_culprit: true,
        bio: 'Профиль 1',
        motive: 'Мотив 1',
        alibi: 'Алиби 1',
        basic_qa: [{ question: 'Базовый вопрос', answer: 'Базовый ответ' }],
        confrontations: [
          {
            evidence_id: 'EV-01',
            min_act: 'ACT-2',
            response: 'SECRET_CONFRONTATION_RESPONSE_A',
            unlocks_evidence_id: 'EV-04'
          },
          {
            evidence_id: 'EV-03',
            min_act: 'ACT-2',
            response: 'SECRET_CONFRONTATION_RESPONSE_B',
            unlocks_evidence_id: 'EV-04'
          }
        ]
      }
    ],
    finale: {
      culprit_id: 'S-01',
      questions: [
        {
          id: 'Q-1',
          question: 'Укажите ответственного',
          expected_answer: 'SECRET_EXPECTED_ANSWER_Q1'
        }
      ],
      proof_chains: [
        {
          id: 'PROOF-1',
          name: 'SECRET_PROOF_CHAIN_NAME',
          evidence_ids: ['EV-01', 'EV-02', 'EV-04']
        }
      ],
      solution_key: 'SECRET_SOLUTION_KEY_FULL'
    }
  };
}

describe('State Machine, Timer, Confrontations & Spoiler Isolation', () => {
  it('handles briefing -> active, drift-free timer, pause/adjust and expiry', () => {
    const scenario = createEngineTestScenario();
    const t0 = 1_700_000_000_000;
    let session = createInitialSession({
      sessionId: 'ses-1',
      storageKey: 'pkg::ses-1',
      scenario,
      soloMode: false,
      gmPinHash: 'pinhash',
      now: t0
    });

    expect(session.status).toBe('briefing');
    expect(session.timerRunning).toBe(false);

    session = applyEngineAction(scenario, session, { type: 'START_GAME' }, t0 + 1000);
    expect(session.status).toBe('active');
    expect(session.timerRunning).toBe(true);

    // Simulate 3-minute tab suspension without drift
    const after3Min = getEffectiveRemainingMs(session, t0 + 1000 + 180_000);
    expect(after3Min).toBe(27 * 60_000);

    // Pause + adjust +5 min
    session = applyEngineAction(
      scenario,
      session,
      { type: 'GM_TIMER_TOGGLE' },
      t0 + 1000 + 180_000
    );
    expect(session.timerRunning).toBe(false);
    expect(session.timerRemainingMs).toBe(27 * 60_000);

    session = applyEngineAction(
      scenario,
      session,
      { type: 'GM_TIMER_ADJUST', deltaMinutes: 5 },
      t0 + 1000 + 200_000
    );
    expect(session.timerRemainingMs).toBe(32 * 60_000);

    // Resume and tick past 32 minutes -> expires at 00:00
    session = applyEngineAction(
      scenario,
      session,
      { type: 'GM_TIMER_TOGGLE' },
      t0 + 1000 + 200_000
    );
    session = applyEngineAction(
      scenario,
      session,
      { type: 'TICK' },
      t0 + 1000 + 200_000 + 35 * 60_000
    );
    expect(session.timerRemainingMs).toBe(0);
    expect(session.timerRunning).toBe(false);
    expect(session.timerExpiredNotified).toBe(true);
  });

  it('unlocks code-locked evidence case-insensitively and triggers key_evidence + timer act switch', () => {
    const scenario = createEngineTestScenario();
    const t0 = 1_700_000_000_000;
    let session = createInitialSession({
      sessionId: 'ses-2',
      storageKey: 'pkg::ses-2',
      scenario,
      soloMode: false,
      gmPinHash: null,
      now: t0
    });
    session = applyEngineAction(scenario, session, { type: 'START_GAME' }, t0);
    expect(session.currentActOrder).toBe(1);

    // Wrong code leaves state unchanged
    const wrong = applyEngineAction(
      scenario,
      session,
      { type: 'SUBMIT_ACCESS_CODE', evidenceId: 'EV-02', code: 'WRONG' },
      t0 + 500
    );
    expect(wrong).toBe(session);

    // Valid trimmed case-insensitive code unlocks EV-02 AND triggers key_evidence transition to ACT-2
    session = applyEngineAction(
      scenario,
      session,
      { type: 'SUBMIT_ACCESS_CODE', evidenceId: 'EV-02', code: '  alpha-42 ' },
      t0 + 1000
    );
    expect(session.openedEvidenceIds).toContain('EV-02');
    expect(session.currentActOrder).toBe(2);
    expect(session.openedEvidenceIds).toContain('EV-03');

    // Timer trigger on ACT-2 (10 min) advances to ACT-3
    session = applyEngineAction(
      scenario,
      session,
      { type: 'TICK' },
      t0 + 1000 + 10 * 60_000
    );
    expect(session.currentActOrder).toBe(3);
  });

  it('enforces min_act neutrality and OR-convergence without duplicate evidence IDs', () => {
    const scenario = createEngineTestScenario();
    const t0 = 1_700_000_000_000;
    let session = createInitialSession({
      sessionId: 'ses-3',
      storageKey: 'pkg::ses-3',
      scenario,
      soloMode: true,
      gmPinHash: null,
      now: t0
    });
    session = applyEngineAction(scenario, session, { type: 'START_GAME' }, t0);

    // In ACT-1, when unlocking confrontations only begin at ACT-2, interrogations are locked
    expect(projectPlayerView(scenario, session, t0).interrogationLocked).toBe(true);
    expect(projectPlayerView(scenario, session, t0).interrogationMinActOrder).toBe(2);
    const blockedConfront = applyEngineAction(
      scenario,
      session,
      { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-01' },
      t0 + 1000
    );
    expect(blockedConfront).toBe(session);
    const blockedQa = applyEngineAction(
      scenario,
      session,
      { type: 'ASK_BASIC_QA', suspectId: 'S-01', qaIndex: 0 },
      t0 + 1100
    );
    expect(blockedQa).toBe(session);
    expect(session.interrogationLog).toHaveLength(0);

    // Advance to ACT-2 via soloMode PLAYER_ADVANCE_ACT -> interrogations unlock
    session = applyEngineAction(scenario, session, { type: 'PLAYER_ADVANCE_ACT' }, t0 + 2000);
    expect(session.currentActOrder).toBe(2);
    expect(projectPlayerView(scenario, session, t0 + 2000).interrogationLocked).toBe(false);

    // First path (EV-01) unlocks EV-04
    session = applyEngineAction(
      scenario,
      session,
      { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-01' },
      t0 + 3000
    );
    expect(session.openedEvidenceIds.filter((id) => id === 'EV-04')).toHaveLength(1);
    expect(session.interrogationLog[0].matched).toBe(true);

    // Second path (EV-03) triggers response cleanly without duplicating EV-04
    session = applyEngineAction(
      scenario,
      session,
      { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-03' },
      t0 + 4000
    );
    expect(session.openedEvidenceIds.filter((id) => id === 'EV-04')).toHaveLength(1);
    expect(session.interrogationLog[1].matched).toBe(true);
  });

  it('strictly strips all spoilers from PlayerViewState until official reveal', () => {
    const scenario = createEngineTestScenario();
    const t0 = 1_700_000_000_000;
    let session = createInitialSession({
      sessionId: 'ses-sec',
      storageKey: 'pkg::ses-sec',
      scenario,
      soloMode: false,
      gmPinHash: 'hash',
      now: t0
    });

    const sentinels = [
      'HINT_SENTINEL_EV01',
      'SECRET_GM_NOTE_EV01',
      'SECRET_MEDIA_PROMPT_EV01',
      'ALPHA-42',
      'SECRET_LOCKED_CONTENT_EV02',
      'SECRET_GM_NOTE_EV02',
      'SECRET_FUTURE_ACT2_CONTENT_EV03',
      'SECRET_CONVERGENT_CONTENT_EV04',
      'SECRET_CONFRONTATION_RESPONSE_A',
      'SECRET_CONFRONTATION_RESPONSE_B',
      'SECRET_EXPECTED_ANSWER_Q1',
      'SECRET_PROOF_CHAIN_NAME',
      'SECRET_SOLUTION_KEY_FULL',
      'is_culprit',
      'is_true_clue'
    ];

    const assertNoSentinels = (serialized: string) => {
      for (const token of sentinels) {
        expect(serialized).not.toContain(token);
      }
    };

    // 1. Briefing
    assertNoSentinels(JSON.stringify(projectPlayerView(scenario, session, t0)));

    // 2. Active on ACT-1
    session = applyEngineAction(scenario, session, { type: 'START_GAME' }, t0 + 100);
    assertNoSentinels(JSON.stringify(projectPlayerView(scenario, session, t0 + 100)));

    // 3. Submitted with reveal_solution_at_end: false -> still hidden!
    session = applyEngineAction(
      scenario,
      session,
      {
        type: 'SUBMIT_FINALE',
        selectedCulpritIds: ['S-01'],
        answers: { 'Q-1': 'Мой ответ' },
        attachedEvidenceIds: ['EV-01']
      },
      t0 + 200
    );
    expect(session.status).toBe('submitted');
    assertNoSentinels(JSON.stringify(projectPlayerView(scenario, session, t0 + 200)));

    // 4. GM reveals solution -> debrief becomes visible
    session = applyEngineAction(scenario, session, { type: 'GM_REVEAL_SOLUTION' }, t0 + 300);
    expect(session.status).toBe('revealed');
    const revealedView = projectPlayerView(scenario, session, t0 + 300);
    expect(revealedView.debrief).not.toBeNull();
    expect(revealedView.debrief?.solutionKey).toBe('SECRET_SOLUTION_KEY_FULL');
    expect(revealedView.debrief?.culpritMatch).toBe(true);
  });

  it('packs/unpacks ZIP packages, strips single wrapper folder, and rejects path traversal', async () => {
    const scenario = createEngineTestScenario();
    const assets = new Map<string, Blob>([
      ['assets/evidence/ev-01.png', new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' })]
    ]);
    const archive = await packCaseArchive(scenario, assets);
    const bytes = new Uint8Array(await archive.arrayBuffer());
    const unpacked = await unpackCaseArchive(bytes);

    expect(unpacked.parseError).toBeUndefined();
    expect(unpacked.assetPaths.has('assets/evidence/ev-01.png')).toBe(true);
    expect((unpacked.rawScenario as CaseScenario).passport.case_id).toBe(
      scenario.passport.case_id
    );

    // Construct a ZIP with wrapper directory + raw '../../evil.js' traversal entry
    const JSZip = (await import('jszip')).default;
    const customZip = new JSZip();
    customZip.file('bundle_dir/case.json', JSON.stringify(scenario));
    customZip.file('bundle_dir/assets/evidence/ev-02.png', new Uint8Array([9, 8]));
    customZip.file('xx_xx_evil.js', 'alert(1)');
    const customBytes = await customZip.generateAsync({ type: 'uint8array' });
    // Replace every occurrence of placeholder 'xx_xx_evil.js' (13 bytes) with '../../evil.js' (13 bytes)
    const needle = new TextEncoder().encode('xx_xx_evil.js');
    const replacement = new TextEncoder().encode('../../evil.js');
    for (let i = 0; i <= customBytes.length - needle.length; i += 1) {
      let match = true;
      for (let j = 0; j < needle.length; j += 1) {
        if (customBytes[i + j] !== needle[j]) {
          match = false;
          break;
        }
      }
      if (match) {
        customBytes.set(replacement, i);
      }
    }
    const unpackedCustom = await unpackCaseArchive(customBytes);

    expect(unpackedCustom.parseError).toBeUndefined();
    expect(unpackedCustom.rejectedPaths).toContain('../../evil.js');
    expect(unpackedCustom.assetPaths.has('assets/evidence/ev-02.png')).toBe(true);
    expect(unpackedCustom.assetPaths.has('../../evil.js')).toBe(false);
    expect(normalizeAssetPath('../../evil.js')).toBeNull();
    expect(normalizeAssetPath('/etc/passwd')).toBeNull();
    expect(normalizeAssetPath('C:\\secret\\a.txt')).toBeNull();
  });

  it('maps themes and sanitizes custom CSS theme tokens', () => {
    expect(resolveThemePreset('cyber_terminal')).toBe('cyber_terminal');
    expect(resolveThemePreset('Цифровой архив XIX века')).toBe('archive_classic');
    expect(resolveThemePreset('Неоновый кибер-терминал 2099')).toBe('cyber_terminal');
    expect(resolveThemePreset('Полицейская доска 90-х')).toBe('noir_board');
    expect(resolveThemePreset('Криминалистическая лаборатория')).toBe('forensic_lab');

    const cleaned = sanitizeThemeTokens({
      '--accent': '#19d68e',
      '--bad': 'url(https://evil.com/x.png)',
      invalidKey: '#000',
      '--semi': '#fff; color: red'
    });
    expect(cleaned).toEqual({ '--accent': '#19d68e' });
  });

  it('enforces basic Q&A cap, distinct confrontation cap, idempotency, free cross-act retry, and GM bonuses', () => {
    const base = createEngineTestScenario();
    const quotaScenario: CaseScenario = {
      ...base,
      passport: {
        ...base.passport,
        mode: {
          ...base.passport.mode,
          act_switching: 'manual_gm',
          max_basic_questions_per_suspect: 3,
          max_confrontations_per_suspect: 4,
          interrogation_min_act: 'ACT-1'
        }
      },
      acts: [
        {
          id: 'ACT-1',
          order: 1,
          title: 'Акт 1',
          trigger: 'manual_gm',
          goal: 'Проверка лимитов',
          open_evidence: ['EV-A', 'EV-B', 'EV-C', 'EV-D', 'EV-E'],
          locked_evidence: []
        },
        {
          id: 'ACT-2',
          order: 2,
          title: 'Акт 2',
          trigger: 'manual_gm',
          goal: 'Повтор в новом акте',
          open_evidence: [],
          locked_evidence: ['EV-UNLOCK']
        }
      ],
      evidence: [
        {
          id: 'EV-A',
          title: 'Материал А',
          media_type: 'document',
          act_id: 'ACT-1',
          initial_status: 'open',
          unlock_condition: null,
          is_true_clue: true,
          content: 'Текст А'
        },
        {
          id: 'EV-B',
          title: 'Материал Б',
          media_type: 'document',
          act_id: 'ACT-1',
          initial_status: 'open',
          unlock_condition: null,
          is_true_clue: true,
          content: 'Текст Б'
        },
        {
          id: 'EV-C',
          title: 'Материал В',
          media_type: 'photo',
          act_id: 'ACT-1',
          initial_status: 'open',
          unlock_condition: null,
          is_true_clue: true,
          content: 'Текст В'
        },
        {
          id: 'EV-D',
          title: 'Материал Г',
          media_type: 'schema',
          act_id: 'ACT-1',
          initial_status: 'open',
          unlock_condition: null,
          is_true_clue: false,
          content: 'Текст Г'
        },
        {
          id: 'EV-E',
          title: 'Материал Д',
          media_type: 'audio',
          act_id: 'ACT-1',
          initial_status: 'open',
          unlock_condition: null,
          is_true_clue: false,
          content: 'Текст Д'
        },
        {
          id: 'EV-UNLOCK',
          title: 'Открываемый материал',
          media_type: 'document',
          act_id: 'ACT-2',
          initial_status: 'locked',
          unlock_condition: {
            type: 'confrontation',
            suspect_id: 'S-01',
            evidence_ids: ['EV-A'],
            min_act: 'ACT-2'
          },
          is_true_clue: true,
          content: 'SECRET_UNLOCKED_TEXT'
        }
      ],
      suspects: [
        {
          id: 'S-01',
          name: 'Фигурант Тест',
          age: 40,
          role: 'Свидетель',
          is_culprit: true,
          bio: 'Биография',
          motive: 'Мотив',
          alibi: 'Алиби',
          basic_qa: [
            { question: 'Вопрос 1', answer: 'Ответ 1' },
            { question: 'Вопрос 2', answer: 'Ответ 2' },
            { question: 'Вопрос 3', answer: 'Ответ 3' },
            { question: 'Вопрос 4', answer: 'SECRET_QA_4' }
          ],
          confrontations: [
            {
              evidence_id: 'EV-A',
              min_act: 'ACT-2',
              response: 'SECRET_ACT2_RESPONSE_A',
              unlocks_evidence_id: 'EV-UNLOCK'
            },
            {
              evidence_id: 'EV-B',
              min_act: 'ACT-1',
              response: 'Ответ по Б в первом акте',
              unlocks_evidence_id: null
            }
          ]
        }
      ]
    };

    const t0 = 5_000_000;
    let session = createInitialSession({
      sessionId: 'sess-quota',
      storageKey: 'case-quota',
      scenario: quotaScenario,
      soloMode: false,
      gmPinHash: null,
      now: t0
    });
    session = applyEngineAction(quotaScenario, session, { type: 'START_GAME' }, t0 + 10);

    // Before triggers, player projection must not leak future rule or unlocked content
    const beforeView = projectPlayerView(quotaScenario, session, t0 + 15);
    expect(JSON.stringify(beforeView)).not.toContain('SECRET_ACT2_RESPONSE_A');
    expect(JSON.stringify(beforeView)).not.toContain('SECRET_UNLOCKED_TEXT');

    // 1. Ask 3 of 4 basic questions
    session = applyEngineAction(quotaScenario, session, { type: 'ASK_BASIC_QA', suspectId: 'S-01', qaIndex: 0 }, t0 + 20);
    session = applyEngineAction(quotaScenario, session, { type: 'ASK_BASIC_QA', suspectId: 'S-01', qaIndex: 1 }, t0 + 30);
    // Re-asking an already asked question is an idempotent no-op
    const sameAfterRepeatQa = applyEngineAction(quotaScenario, session, { type: 'ASK_BASIC_QA', suspectId: 'S-01', qaIndex: 1 }, t0 + 35);
    expect(sameAfterRepeatQa).toBe(session);

    session = applyEngineAction(quotaScenario, session, { type: 'ASK_BASIC_QA', suspectId: 'S-01', qaIndex: 2 }, t0 + 40);
    // 4th distinct question is blocked
    const sameAfterCapQa = applyEngineAction(quotaScenario, session, { type: 'ASK_BASIC_QA', suspectId: 'S-01', qaIndex: 3 }, t0 + 45);
    expect(sameAfterCapQa).toBe(session);

    // 2. Confrontations: present EV-A (below min_act ACT-2 -> miss), EV-B (match), EV-C (neutral), EV-D (neutral)
    session = applyEngineAction(quotaScenario, session, { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-A' }, t0 + 50);
    expect(session.interrogationLog[session.interrogationLog.length - 1].response).toBe(
      NEUTRAL_CONFRONTATION_RESPONSE
    );
    // Re-presenting same-act miss EV-A is a no-op
    expect(
      applyEngineAction(quotaScenario, session, { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-A' }, t0 + 55)
    ).toBe(session);

    session = applyEngineAction(quotaScenario, session, { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-B' }, t0 + 60);
    // Re-presenting already-matched EV-B is a no-op
    expect(
      applyEngineAction(quotaScenario, session, { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-B' }, t0 + 65)
    ).toBe(session);

    session = applyEngineAction(quotaScenario, session, { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-C' }, t0 + 70);
    session = applyEngineAction(quotaScenario, session, { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-D' }, t0 + 80);

    // 5th distinct evidence EV-E is blocked once 4/4 quota is used
    const sameAfterCapEv = applyEngineAction(
      quotaScenario,
      session,
      { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-E' },
      t0 + 85
    );
    expect(sameAfterCapEv).toBe(session);

    // Verify player projection quota summary in Act 1
    const act1View = projectPlayerView(quotaScenario, session, t0 + 90);
    const p1 = act1View.suspects[0];
    expect(p1.askedBasicCount).toBe(3);
    expect(p1.maxBasicQuestions).toBe(3);
    expect(p1.usedConfrontationEvidenceIds).toEqual(['EV-A', 'EV-B', 'EV-C', 'EV-D']);
    expect(p1.matchedConfrontationEvidenceIds).toEqual(['EV-B']);
    expect(p1.triedThisActEvidenceIds).toEqual(['EV-A', 'EV-C', 'EV-D']);
    expect(p1.maxConfrontations).toBe(4);

    // 3. Advance to Act 2 -> triedThisAct resets, EV-A retries for FREE even at 4/4 and unlocks EV-UNLOCK!
    session = applyEngineAction(quotaScenario, session, { type: 'GM_SET_ACT', order: 2 }, t0 + 100);
    const act2BeforeRetry = projectPlayerView(quotaScenario, session, t0 + 105);
    expect(act2BeforeRetry.suspects[0].triedThisActEvidenceIds).toEqual([]);

    session = applyEngineAction(quotaScenario, session, { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-A' }, t0 + 110);
    expect(session.openedEvidenceIds).toContain('EV-UNLOCK');
    const act2AfterRetry = projectPlayerView(quotaScenario, session, t0 + 115);
    expect(act2AfterRetry.suspects[0].matchedConfrontationEvidenceIds).toEqual(['EV-B', 'EV-A']);
    expect(act2AfterRetry.suspects[0].usedConfrontationEvidenceIds).toHaveLength(4);
    // Re-presenting EV-A after match is a no-op
    expect(
      applyEngineAction(quotaScenario, session, { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-A' }, t0 + 118)
    ).toBe(session);

    // 4. GM grants +1 basic Q&A and +1 confrontation bonus -> 4th Q&A and 5th evidence succeed
    session = applyEngineAction(
      quotaScenario,
      session,
      { type: 'GM_GRANT_INTERROGATION_BONUS', suspectId: 'S-01', kind: 'basic_qa' },
      t0 + 120
    );
    session = applyEngineAction(
      quotaScenario,
      session,
      { type: 'GM_GRANT_INTERROGATION_BONUS', suspectId: 'S-01', kind: 'confrontation' },
      t0 + 125
    );
    session = applyEngineAction(quotaScenario, session, { type: 'ASK_BASIC_QA', suspectId: 'S-01', qaIndex: 3 }, t0 + 130);
    session = applyEngineAction(quotaScenario, session, { type: 'PRESENT_EVIDENCE', suspectId: 'S-01', evidenceId: 'EV-E' }, t0 + 135);
    const afterBonusView = projectPlayerView(quotaScenario, session, t0 + 140);
    expect(afterBonusView.suspects[0].askedBasicCount).toBe(4);
    expect(afterBonusView.suspects[0].maxBasicQuestions).toBe(4);
    expect(afterBonusView.suspects[0].usedConfrontationEvidenceIds).toContain('EV-E');
    expect(afterBonusView.suspects[0].maxConfrontations).toBe(5);

    // Bonus is a no-op when limit is null/undefined
    const unlimitedSession = createInitialSession({
      sessionId: 'sess-unlim',
      storageKey: 'case-unlim',
      scenario: base,
      soloMode: false,
      gmPinHash: null,
      now: t0
    });
    expect(
      applyEngineAction(
        base,
        unlimitedSession,
        { type: 'GM_GRANT_INTERROGATION_BONUS', suspectId: 'S-01', kind: 'basic_qa' },
        t0 + 5
      )
    ).toBe(unlimitedSession);

    // Bonus is a no-op when session is submitted or revealed
    const submittedSession = applyEngineAction(
      quotaScenario,
      session,
      {
        type: 'SUBMIT_FINALE',
        selectedCulpritIds: ['S-01'],
        answers: { 'Q-1': 'Ответ' },
        attachedEvidenceIds: []
      },
      t0 + 150
    );
    expect(
      applyEngineAction(
        quotaScenario,
        submittedSession,
        { type: 'GM_GRANT_INTERROGATION_BONUS', suspectId: 'S-01', kind: 'confrontation' },
        t0 + 160
      )
    ).toBe(submittedSession);
    const revealedSession = applyEngineAction(
      quotaScenario,
      submittedSession,
      { type: 'GM_REVEAL_SOLUTION' },
      t0 + 170
    );
    expect(
      applyEngineAction(
        quotaScenario,
        revealedSession,
        { type: 'GM_GRANT_INTERROGATION_BONUS', suspectId: 'S-01', kind: 'basic_qa' },
        t0 + 180
      )
    ).toBe(revealedSession);
  });

  it('manages virtual investigation board nodes, links, sticky notes, and hides locked pins from player view', () => {
    const scenario = createEngineTestScenario();
    const t0 = 6_000_000;
    let session = createInitialSession({
      sessionId: 'sess-board',
      storageKey: 'case-board',
      scenario,
      soloMode: false,
      gmPinHash: null,
      now: t0
    });
    session = applyEngineAction(scenario, session, { type: 'START_GAME' }, t0 + 10);

    // Unasked basic_qa answers must remain blank in player projection
    const initialView = projectPlayerView(scenario, session, t0 + 15);
    expect(initialView.suspects[0].basic_qa[0].asked).toBe(false);
    expect(initialView.suspects[0].basic_qa[0].answer).toBe('');

    // Add sticky notes atomically; blank text ignored; notify creates toast
    const sameBlank = applyEngineAction(
      scenario,
      session,
      { type: 'ADD_BOARD_STICKY_NOTE', text: '   ', color: 'yellow' },
      t0 + 20
    );
    expect(sameBlank).toBe(session);

    session = applyEngineAction(
      scenario,
      session,
      {
        type: 'ADD_BOARD_STICKY_NOTE',
        text: 'Гипотеза игрока',
        color: 'mint',
        author: 'Игрок 1',
        notify: true
      },
      t0 + 30
    );
    expect(session.investigationBoard?.notes).toHaveLength(1);
    expect(session.investigationBoard?.notes[0].author).toBe('Игрок 1');
    expect(session.notifications[0].title).toBe('Новый стикер на доске');

    const noteId = session.investigationBoard!.notes[0].id;

    // Update board with out-of-bounds coordinates, self-loop, duplicate link, dangling link, and hidden EV-02 pin
    session = applyEngineAction(
      scenario,
      session,
      {
        type: 'UPDATE_INVESTIGATION_BOARD',
        board: {
          nodes: [
            { key: 'ev:EV-01', kind: 'evidence', refId: 'EV-01', x: -50, y: 9999, rotation: 1.2, zIndex: 2 },
            { key: 'ev:EV-02', kind: 'evidence', refId: 'EV-02', x: 300, y: 300, rotation: 0, zIndex: 3 },
            { key: 'sus:S-01', kind: 'suspect', refId: 'S-01', x: 500, y: 100, rotation: -1, zIndex: 4 }
          ],
          links: [
            { id: 'l-self', fromKey: 'ev:EV-01', toKey: 'ev:EV-01', color: 'red', label: 'Самосвязь' },
            { id: 'l-valid', fromKey: 'ev:EV-01', toKey: 'sus:S-01', color: 'blue', label: '   Связь '.padEnd(50, 'x') },
            { id: 'l-dup', fromKey: 'sus:S-01', toKey: 'ev:EV-01', color: 'green', label: 'Дубликат' },
            { id: 'l-note', fromKey: 'ev:EV-01', toKey: `note:${noteId}`, color: 'amber', label: 'К заметке' },
            { id: 'l-locked', fromKey: 'ev:EV-02', toKey: 'sus:S-01', color: 'red', label: 'Скрытая' },
            { id: 'l-dangling', fromKey: 'ev:EV-99', toKey: 'sus:S-01', color: 'red', label: 'Битая' }
          ],
          notes: session.investigationBoard!.notes
        }
      },
      t0 + 40
    );

    expect(session.investigationBoard?.nodes[0].x).toBe(0);
    expect(session.investigationBoard?.nodes[0].y).toBeLessThanOrEqual(1500);
    expect(session.investigationBoard?.links.map((l) => l.id)).toEqual(['l-valid', 'l-note', 'l-locked']);
    expect(session.investigationBoard?.links[0].label.length).toBeLessThanOrEqual(40);

    // Player projection must strip locked node ev:EV-02 and any link referencing it
    const projected = projectPlayerView(scenario, session, t0 + 45);
    expect(projected.investigationBoard.nodes.map((n) => n.key)).toEqual(['ev:EV-01', 'sus:S-01']);
    expect(projected.investigationBoard.links.map((l) => l.id)).toEqual(['l-valid', 'l-note']);

    // Cap notes at 60
    for (let i = 0; i < 65; i += 1) {
      session = applyEngineAction(
        scenario,
        session,
        { type: 'ADD_BOARD_STICKY_NOTE', text: `Заметка ${i}`, color: 'yellow' },
        t0 + 50 + i
      );
    }
    expect(session.investigationBoard?.notes).toHaveLength(60);

    // Clear board removes all nodes, links, and notes
    session = applyEngineAction(scenario, session, { type: 'CLEAR_INVESTIGATION_BOARD' }, t0 + 200);
    expect(session.investigationBoard).toEqual({ nodes: [], links: [], notes: [] });
  });

  it('enforces single-select evidence status tags and clamps legacy multi-tag saves in projection', () => {
    const scenario = createEngineTestScenario();
    const t0 = 6_000_000;
    let session = createInitialSession({
      sessionId: 'ses-tags',
      storageKey: 'pkg::ses-tags',
      scenario,
      soloMode: false,
      gmPinHash: null,
      now: t0
    });

    session = applyEngineAction(
      scenario,
      session,
      { type: 'TOGGLE_EVIDENCE_TAG', evidenceId: 'EV-01', tag: 'important' },
      t0 + 10
    );
    expect(session.evidenceTags['EV-01']).toEqual(['important']);

    // Selecting another status replaces the previous status rather than stacking
    session = applyEngineAction(
      scenario,
      session,
      { type: 'TOGGLE_EVIDENCE_TAG', evidenceId: 'EV-01', tag: 'checked' },
      t0 + 20
    );
    expect(session.evidenceTags['EV-01']).toEqual(['checked']);

    // Re-clicking active status clears it
    session = applyEngineAction(
      scenario,
      session,
      { type: 'TOGGLE_EVIDENCE_TAG', evidenceId: 'EV-01', tag: 'checked' },
      t0 + 30
    );
    expect(session.evidenceTags['EV-01']).toEqual([]);

    // Legacy session with multiple tags on one card projects only the first status
    const legacySession = {
      ...session,
      evidenceTags: { 'EV-01': ['red_herring', 'important'] as ('important' | 'checked' | 'red_herring')[] }
    };
    const projectedLegacy = projectPlayerView(scenario, legacySession, t0 + 40);
    expect(projectedLegacy.openEvidence.find((e) => e.id === 'EV-01')?.tags).toEqual(['red_herring']);
  });

  it('supports always-on multi-culprit debrief, partial matches, and prepared act bulletins', () => {
    const scenario = createEngineTestScenario();
    scenario.passport.authority_sender = {
      name: 'Дежурный инспектор',
      role: 'Следственный отдел'
    };
    scenario.acts[0].authority_bulletin = 'Первичная ориентировка к Акту 1.';
    scenario.acts[1].authority_bulletin = {
      title: 'Срочная сводка',
      message: 'Найдена новая улика в архиве.'
    };
    scenario.suspects.push({
      id: 'S-02',
      name: 'Сообщник Бета',
      role: 'Ассистент',
      is_culprit: true,
      bio: 'Био',
      motive: 'Мотив',
      alibi: 'Алиби',
      basic_qa: [],
      confrontations: []
    });
    scenario.finale.culprit_id = ['S-01', 'S-02'];
    scenario.finale.finale_image_src = 'assets/finale.webp';

    const t0 = 7_000_000;
    let session = createInitialSession({
      sessionId: 'ses-multi-bulletin',
      storageKey: 'pkg::ses-multi',
      scenario,
      soloMode: false,
      gmPinHash: 'hash',
      now: t0
    });
    session = applyEngineAction(scenario, session, { type: 'START_GAME' }, t0 + 10);

    // Even before submitting, UI supports multi-culprit checkboxes unconditionally
    let view = projectPlayerView(scenario, session, t0 + 10);
    expect(view.supportsMultiCulprit).toBe(true);
    expect(view.publishedBulletins).toHaveLength(0);

    // 1-tap GM bulletin publish for Act 1
    session = applyEngineAction(
      scenario,
      session,
      { type: 'GM_PUBLISH_ACT_BULLETIN', actId: 'ACT-1' },
      t0 + 20
    );
    view = projectPlayerView(scenario, session, t0 + 20);
    expect(view.publishedBulletins).toHaveLength(1);
    expect(view.publishedBulletins[0].senderName).toBe('Дежурный инспектор');
    expect(view.notifications[0].kind).toBe('bulletin');

    // Advancing act via GM auto-publishes Act 2 prepared bulletin when publishBulletin !== false
    session = applyEngineAction(
      scenario,
      session,
      { type: 'GM_SET_ACT', order: 2, publishBulletin: true },
      t0 + 30
    );
    view = projectPlayerView(scenario, session, t0 + 30);
    expect(view.publishedBulletins).toHaveLength(2);
    expect(view.publishedBulletins[1].title).toBe('Срочная сводка');

    // Selecting 1 of 2 culprits produces partial match debrief + exposes finaleImageSrc
    session = applyEngineAction(
      scenario,
      session,
      {
        type: 'SUBMIT_FINALE',
        selectedCulpritIds: ['S-01'],
        answers: { 'Q-1': 'Ответ команды' },
        attachedEvidenceIds: []
      },
      t0 + 40
    );
    session = applyEngineAction(scenario, session, { type: 'GM_REVEAL_SOLUTION' }, t0 + 50);
    const debriefView = projectPlayerView(scenario, session, t0 + 50);
    expect(debriefView.debrief?.culpritMatch).toBe(false);
    expect(debriefView.debrief?.culpritPartialMatch).toBe(true);
    expect(debriefView.debrief?.finaleImageSrc).toBe('assets/finale.webp');
  });
});
