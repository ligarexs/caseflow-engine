import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  syncActEvidenceLists,
  syncConfrontationsFromEvidence,
  syncCulpritFlags
} from '../autofix';
import { validateScenario } from '../validator';
import type { CaseScenario } from '../../types/case';

function buildFourActArchiveFixture(): CaseScenario {
  return {
    schema_version: '1.0',
    passport: {
      case_id: 'CASE-ARCHIVE-TEST-01',
      title: 'Тестовый архивный сценарий из 4 актов',
      archive_number: 'ARC-01',
      visual_theme: 'archive_classic',
      setting: 'Архивный тестовый полигон',
      timer_minutes: 60,
      difficulty: 'medium',
      mode: {
        act_switching: 'manual_gm',
        hints_enabled: true,
        live_validation_enabled: false,
        reveal_solution_at_end: true
      },
      briefing: 'Базовый вводный текст для проверки многоактовой логики.'
    },
    acts: [
      {
        id: 'ACT-1',
        order: 1,
        title: 'Фаза 1',
        recommended_duration_minutes: 15,
        trigger: 'manual_gm',
        goal: 'Цель фазы 1',
        open_evidence: ['EV-01'],
        locked_evidence: []
      },
      {
        id: 'ACT-2',
        order: 2,
        title: 'Фаза 2',
        recommended_duration_minutes: 15,
        trigger: 'manual_gm',
        goal: 'Цель фазы 2',
        open_evidence: ['EV-02'],
        locked_evidence: ['EV-03']
      },
      {
        id: 'ACT-3',
        order: 3,
        title: 'Фаза 3',
        recommended_duration_minutes: 15,
        trigger: 'manual_gm',
        goal: 'Цель фазы 3',
        open_evidence: [],
        locked_evidence: ['EV-04']
      },
      {
        id: 'ACT-4',
        order: 4,
        title: 'Фаза 4',
        recommended_duration_minutes: 15,
        trigger: 'manual_gm',
        goal: 'Цель фазы 4',
        open_evidence: [],
        locked_evidence: []
      }
    ],
    evidence: [
      {
        id: 'EV-01',
        title: 'Документ 1',
        media_type: 'document',
        media_src: 'assets/evidence/ev-01.pdf',
        act_id: 'ACT-1',
        initial_status: 'open',
        unlock_condition: null,
        is_true_clue: true,
        content: 'Текст документа 1',
        gm_note: 'GM_SENTINEL_1'
      },
      {
        id: 'EV-02',
        title: 'Схема 2',
        media_type: 'schema',
        media_src: 'assets/evidence/ev-02.png',
        act_id: 'ACT-2',
        initial_status: 'open',
        unlock_condition: null,
        is_true_clue: false,
        content: 'Описание схемы 2',
        gm_note: 'GM_SENTINEL_2'
      },
      {
        id: 'EV-03',
        title: 'Фото 3',
        media_type: 'photo',
        media_src: 'assets/evidence/ev-03.jpg',
        act_id: 'ACT-2',
        initial_status: 'locked',
        unlock_condition: {
          type: 'confrontation',
          suspect_id: 'S-01',
          evidence_ids: ['EV-01'],
          min_act: 'ACT-2'
        },
        is_true_clue: true,
        content: 'Описание фото 3',
        gm_note: 'GM_SENTINEL_3'
      },
      {
        id: 'EV-04',
        title: 'Аудио 4',
        media_type: 'audio',
        media_src: 'assets/evidence/ev-04.mp3',
        act_id: 'ACT-3',
        initial_status: 'locked',
        unlock_condition: {
          type: 'confrontation',
          suspect_id: 'S-02',
          evidence_ids: ['EV-03'],
          min_act: 'ACT-3'
        },
        is_true_clue: true,
        content: '[00:05] Тестовая реплика',
        gm_note: 'GM_SENTINEL_4'
      }
    ],
    suspects: [
      {
        id: 'S-01',
        name: 'Участник Альфа',
        age: 31,
        role: 'Сотрудник А',
        portrait_src: 'assets/suspects/s-01.png',
        is_culprit: false,
        bio: 'Биография Альфа',
        motive: 'Мотив Альфа',
        alibi: 'Алиби Альфа',
        basic_qa: [{ question: 'Вопрос 1?', answer: 'Ответ 1.' }],
        confrontations: [
          {
            evidence_id: 'EV-01',
            min_act: 'ACT-2',
            response: 'Реплика Альфа с выдачей EV-03.',
            unlocks_evidence_id: 'EV-03'
          }
        ]
      },
      {
        id: 'S-02',
        name: 'Участник Бета',
        age: 40,
        role: 'Сотрудник Б',
        portrait_src: 'assets/suspects/s-02.png',
        is_culprit: true,
        bio: 'Биография Бета',
        motive: 'Мотив Бета',
        alibi: 'Алиби Бета',
        basic_qa: [{ question: 'Вопрос 2?', answer: 'Ответ 2.' }],
        confrontations: [
          {
            evidence_id: 'EV-03',
            min_act: 'ACT-3',
            response: 'Признание Бета с выдачей EV-04.',
            unlocks_evidence_id: 'EV-04'
          }
        ]
      }
    ],
    finale: {
      culprit_id: 'S-02',
      questions: [
        {
          id: 'Q-1',
          question: 'Кто виновен?',
          expected_answer: 'Участник Бета (S-02).'
        }
      ],
      proof_chains: [
        {
          id: 'PROOF-1',
          name: 'Основная цепь',
          evidence_ids: ['EV-01', 'EV-03', 'EV-04']
        }
      ],
      solution_key: 'SOLUTION_SENTINEL_ARCHIVE'
    }
  };
}

function buildTwoActCyberFixture(): CaseScenario {
  return {
    schema_version: '1.0',
    passport: {
      case_id: 'CASE-CYBER-TEST-02',
      title: 'Тестовый кибер-сценарий из 2 актов',
      visual_theme: 'cyber_terminal',
      setting: 'Виртуальный дата-центр',
      timer_minutes: 30,
      difficulty: 'high',
      mode: {
        act_switching: 'timer',
        hints_enabled: true,
        live_validation_enabled: true,
        reveal_solution_at_end: false
      },
      briefing: 'Анализ сетевых логов и расшифровка терминальных пакетов.'
    },
    acts: [
      {
        id: 'ACT-1',
        order: 1,
        title: 'Сбор логов',
        recommended_duration_minutes: 10,
        trigger: 'timer',
        goal: 'Найти ключ доступа',
        open_evidence: ['EV-01'],
        locked_evidence: ['EV-02']
      },
      {
        id: 'ACT-2',
        order: 2,
        title: 'Дешифровка ядра',
        recommended_duration_minutes: 20,
        trigger: 'manual_player',
        goal: 'Определить нарушителя',
        open_evidence: [],
        locked_evidence: []
      }
    ],
    evidence: [
      {
        id: 'EV-01',
        title: 'Лог шлюза',
        media_type: 'document',
        act_id: 'ACT-1',
        initial_status: 'open',
        unlock_condition: null,
        is_true_clue: true,
        content: 'Код доступа к узлу: X-900'
      },
      {
        id: 'EV-02',
        title: 'Дамп памяти',
        media_type: 'schema',
        act_id: 'ACT-1',
        initial_status: 'locked',
        unlock_condition: {
          type: 'code',
          access_code: 'X-900',
          code_prompt: 'Введите код из лога шлюза',
          min_act: 'ACT-1'
        },
        is_true_clue: true,
        content: 'Идентификатор сессии указывает на Узел Гамма.'
      }
    ],
    suspects: [
      {
        id: 'S-01',
        name: 'Оператор Гамма',
        role: 'Администратор',
        is_culprit: true,
        bio: 'Системный инженер',
        motive: 'Сокрытие утечки',
        alibi: 'Перезагрузка кластера',
        basic_qa: [],
        confrontations: []
      }
    ],
    finale: {
      culprit_id: 'S-01',
      questions: [
        {
          id: 'Q-1',
          question: 'Кто совершил вторжение?',
          expected_answer: 'Оператор Гамма (S-01).',
          accepted_keywords: ['Гамма', 'S-01']
        }
      ],
      proof_chains: [
        {
          id: 'PROOF-1',
          name: 'Цифровой след',
          evidence_ids: ['EV-01', 'EV-02']
        }
      ],
      solution_key: 'SOLUTION_SENTINEL_CYBER'
    }
  };
}

describe('Scenario Validator (VAL-01..VAL-10) & Auto-Fixers', () => {
  it('accepts two opposite-genre scenarios with zero errors', () => {
    const archive = buildFourActArchiveFixture();
    const archiveAssets = new Set([
      'assets/evidence/ev-01.pdf',
      'assets/evidence/ev-02.png',
      'assets/evidence/ev-03.jpg',
      'assets/evidence/ev-04.mp3',
      'assets/suspects/s-01.png',
      'assets/suspects/s-02.png'
    ]);
    const res1 = validateScenario(archive, archiveAssets);
    expect(res1.valid).toBe(true);
    expect(res1.errors).toHaveLength(0);
    expect(res1.warnings).toHaveLength(0);

    const cyber = buildTwoActCyberFixture();
    const res2 = validateScenario(cyber, new Set());
    expect(res2.valid).toBe(true);
    expect(res2.errors).toHaveLength(0);
    // Standalone JSON without assets emits only VAL-09 warnings
    expect(res2.warnings.every((w) => w.caseId === 'VAL-09')).toBe(true);
  });

  it('VAL-01: catches schema errors and duplicate IDs', () => {
    const badRoot = validateScenario('not-an-object');
    expect(badRoot.valid).toBe(false);
    expect(badRoot.errors[0].caseId).toBe('VAL-01');

    const dup = buildTwoActCyberFixture();
    dup.evidence.push({ ...dup.evidence[0] });
    dup.acts[0].open_evidence.push('EV-01');
    const res = validateScenario(dup);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.caseId === 'VAL-01')).toBe(true);
  });

  it('VAL-02: catches broken ID references across acts, evidence, suspects, finale', () => {
    const broken = buildFourActArchiveFixture();
    broken.finale.proof_chains[0].evidence_ids.push('EV-999');
    const res = validateScenario(broken);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.caseId === 'VAL-02' && e.errorClass === 'BROKEN_REF')).toBe(
      true
    );
  });

  it('VAL-03: catches circular unlock dependencies with no entry point', () => {
    const cyc = buildTwoActCyberFixture();
    cyc.evidence.push(
      {
        id: 'EV-03',
        title: 'Цикл А',
        media_type: 'document',
        act_id: 'ACT-1',
        initial_status: 'locked',
        unlock_condition: {
          type: 'confrontation',
          suspect_id: 'S-01',
          evidence_ids: ['EV-04'],
          min_act: 'ACT-1'
        },
        is_true_clue: true,
        content: 'А'
      },
      {
        id: 'EV-04',
        title: 'Цикл Б',
        media_type: 'document',
        act_id: 'ACT-1',
        initial_status: 'locked',
        unlock_condition: {
          type: 'confrontation',
          suspect_id: 'S-01',
          evidence_ids: ['EV-03'],
          min_act: 'ACT-1'
        },
        is_true_clue: true,
        content: 'Б'
      }
    );
    cyc.acts[0].locked_evidence.push('EV-03', 'EV-04');
    cyc.suspects[0].confrontations.push(
      {
        evidence_id: 'EV-04',
        min_act: 'ACT-1',
        response: 'A',
        unlocks_evidence_id: 'EV-03'
      },
      {
        evidence_id: 'EV-03',
        min_act: 'ACT-1',
        response: 'B',
        unlocks_evidence_id: 'EV-04'
      }
    );

    const res = validateScenario(cyc);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.caseId === 'VAL-03' && e.errorClass === 'CYCLE')).toBe(true);
    expect(res.cyclicEvidenceIds).toContain('EV-03');
    expect(res.cyclicEvidenceIds).toContain('EV-04');
  });

  it('VAL-04: catches soft-lock on locked evidence without unlock path', () => {
    const soft = buildTwoActCyberFixture();
    soft.evidence[1].unlock_condition = null;
    const res = validateScenario(soft);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.caseId === 'VAL-04' && e.errorClass === 'SOFTLOCK')).toBe(
      true
    );
  });

  it('VAL-05: catches unreachable key_evidence trigger in acts', () => {
    const scenario = buildFourActArchiveFixture();
    scenario.acts[0].trigger = 'key_evidence';
    // EV-03 belongs to ACT-2, cannot be reached in ACT-1
    scenario.acts[0].trigger_evidence_ids = ['EV-03'];
    const res = validateScenario(scenario);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.caseId === 'VAL-05' && e.errorClass === 'SOFTLOCK')).toBe(
      true
    );
  });

  it('VAL-06, VAL-07, VAL-08: detects leaks/mismatches and clears them via auto-fixers', () => {
    const broken = buildFourActArchiveFixture();
    // Break VAL-06 (wrong act lists + min_act earlier than act)
    broken.acts[1].locked_evidence = [];
    broken.evidence[2].unlock_condition!.min_act = 'ACT-1';
    // Break VAL-07 (remove mirror rule on S-01)
    broken.suspects[0].confrontations = [];
    // Break VAL-08 (culprit mismatch)
    broken.suspects[1].is_culprit = false;

    const before = validateScenario(broken);
    expect(before.errors.some((e) => e.caseId === 'VAL-06')).toBe(true);
    expect(before.errors.some((e) => e.caseId === 'VAL-07')).toBe(true);
    expect(before.errors.some((e) => e.caseId === 'VAL-08')).toBe(true);

    let fixed = syncActEvidenceLists(broken);
    fixed = syncConfrontationsFromEvidence(fixed);
    fixed = syncCulpritFlags(fixed);

    const after = validateScenario(fixed);
    expect(after.errors).toHaveLength(0);
    expect(after.valid).toBe(true);
  });

  it('VAL-09 & VAL-10: emits WARNING for missing media/red-herring in proof chain and ERROR for unreachable proof item', () => {
    const scenario = buildFourActArchiveFixture();
    scenario.finale.proof_chains[0].evidence_ids.push('EV-02'); // is_true_clue: false -> WARNING
    const warnRes = validateScenario(scenario, new Set());
    expect(warnRes.valid).toBe(true);
    expect(warnRes.warnings.some((w) => w.caseId === 'VAL-09')).toBe(true);
    expect(warnRes.warnings.some((w) => w.caseId === 'VAL-10')).toBe(true);

    // Make EV-04 unreachable -> VAL-10 ERROR
    scenario.suspects[1].confrontations = [];
    const errRes = validateScenario(scenario);
    expect(errRes.valid).toBe(false);
    expect(errRes.errors.some((e) => e.caseId === 'VAL-10' && e.severity === 'ERROR')).toBe(
      true
    );
  });

  it('validates witnesses, optional briefing/finale images, and act authority bulletins', () => {
    const scenario = buildFourActArchiveFixture();
    scenario.passport.briefing_image_src = 'assets/briefing.png';
    scenario.passport.authority_sender = {
      name: 'Дежурный штаб',
      role: 'Следственный отдел'
    };
    scenario.acts[0].authority_bulletin = {
      title: 'Первая ориентировка',
      message: 'Сводка по обстановке на месте происшествия.'
    };
    scenario.finale.finale_image_src = 'assets/finale.png';
    scenario.suspects.push({
      id: 'S-03',
      name: 'Дежурный техник',
      age: 42,
      role: 'Сотрудник станции',
      character_type: 'witness',
      portrait_src: 'assets/suspects/s-03.png',
      is_culprit: false,
      bio: 'Дежурил на смене.',
      motive: '',
      alibi: '',
      testimony: 'Видел силуэт у входа в 21:15.',
      basic_qa: [],
      confrontations: []
    });

    const assets = new Set([
      'assets/briefing.png',
      'assets/finale.png',
      'assets/evidence/ev-01.png',
      'assets/evidence/ev-02.png',
      'assets/evidence/ev-03.png',
      'assets/evidence/ev-04.png',
      'assets/suspects/s-01.png',
      'assets/suspects/s-02.png',
      'assets/suspects/s-03.png'
    ]);
    const validRes = validateScenario(scenario, assets);
    expect(validRes.valid).toBe(true);
    expect(validRes.errors).toHaveLength(0);

    // Witness cannot be culprit
    scenario.suspects[2].is_culprit = true;
    scenario.finale.culprit_id = ['S-02', 'S-03'];
    scenario.passport.briefing_image_src = '../secret.png';
    const invalidRes = validateScenario(scenario, assets);
    expect(invalidRes.valid).toBe(false);
    expect(invalidRes.errors.some((e) => e.path === 'suspects[2].is_culprit')).toBe(true);
    expect(invalidRes.errors.some((e) => e.path === 'finale.culprit_id')).toBe(true);
    expect(invalidRes.errors.some((e) => e.path === 'passport.briefing_image_src')).toBe(true);
  });

  it('validates external workspace sample JSON cleanly without errors when present', () => {
    const samplePath = path.join(process.cwd(), 'Detective.json');
    if (!fs.existsSync(samplePath)) return;
    const raw = JSON.parse(fs.readFileSync(samplePath, 'utf-8')) as unknown;
    const result = validateScenario(raw, new Set());
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.warnings.every((w) => w.caseId === 'VAL-09' || w.caseId === 'VAL-10')).toBe(
      true
    );
  });
});
