export type ThemePresetId =
  | 'archive_classic'
  | 'noir_board'
  | 'cyber_terminal'
  | 'forensic_lab';

export type Difficulty = 'low' | 'medium' | 'high';

export type ActTrigger = 'manual_gm' | 'timer' | 'key_evidence' | 'manual_player';

export type MediaType = 'document' | 'photo' | 'schema' | 'audio';

export type EvidenceStatus = 'open' | 'locked';

export type CharacterType = 'suspect' | 'witness';

export interface AuthoritySender {
  name: string;
  role?: string;
  avatar_src?: string | null;
}

export interface ActBulletin {
  title?: string;
  message: string;
}

export interface CaseMode {
  act_switching: ActTrigger;
  hints_enabled: boolean;
  live_validation_enabled: boolean;
  reveal_solution_at_end: boolean;
  max_basic_questions_per_suspect?: number | null;
  max_confrontations_per_suspect?: number | null;
  interrogation_min_act?: string | null;
}

export interface Passport {
  case_id: string;
  title: string;
  archive_number?: string;
  visual_theme: string;
  theme_tokens?: Record<string, string>;
  setting: string;
  timer_minutes: number;
  difficulty?: Difficulty;
  mode: CaseMode;
  briefing: string;
  briefing_image_src?: string | null;
  authority_sender?: AuthoritySender | null;
}

export interface Act {
  id: string;
  order: number;
  title: string;
  recommended_duration_minutes?: number;
  trigger: ActTrigger;
  trigger_evidence_ids?: string[];
  goal: string;
  authority_bulletin?: ActBulletin | string | null;
  open_evidence: string[];
  locked_evidence: string[];
}

export interface UnlockCondition {
  type: 'confrontation' | 'code';
  suspect_id?: string;
  evidence_ids?: string[];
  access_code?: string;
  code_prompt?: string;
  min_act: string;
}

export interface Evidence {
  id: string;
  title: string;
  media_type: MediaType;
  media_src?: string | null;
  act_id: string;
  initial_status: EvidenceStatus;
  unlock_condition: UnlockCondition | null;
  is_true_clue: boolean;
  content: string;
  hint?: string | null;
  gm_note?: string | null;
  media_prompt?: string | null;
}

export interface BasicQA {
  question: string;
  answer: string;
}

export interface ConfrontationRule {
  evidence_id: string;
  min_act: string;
  response: string;
  unlocks_evidence_id: string | null;
}

export interface Suspect {
  id: string;
  name: string;
  age?: number | null;
  role: string;
  character_type?: CharacterType;
  portrait_src?: string | null;
  is_culprit: boolean;
  bio: string;
  motive: string;
  alibi: string;
  testimony?: string | null;
  basic_qa: BasicQA[];
  confrontations: ConfrontationRule[];
}

export interface FinaleQuestion {
  id: string;
  question: string;
  expected_answer: string;
  accepted_keywords?: string[];
}

export interface ProofChain {
  id: string;
  name: string;
  evidence_ids: string[];
}

export interface Finale {
  culprit_id: string | string[];
  finale_image_src?: string | null;
  questions: FinaleQuestion[];
  proof_chains: ProofChain[];
  solution_key: string;
}

export interface CaseScenario {
  schema_version?: string;
  passport: Passport;
  acts: Act[];
  evidence: Evidence[];
  suspects: Suspect[];
  finale: Finale;
}

export function createBlankScenario(): CaseScenario {
  return {
    schema_version: '1.0',
    passport: {
      case_id: 'CASE-NEW-001',
      title: 'Новое расследование',
      archive_number: 'ARCH-001',
      visual_theme: 'archive_classic',
      setting: 'Укажите место, дату и общую обстановку происшествия',
      timer_minutes: 60,
      difficulty: 'medium',
      mode: {
        act_switching: 'manual_gm',
        hints_enabled: true,
        live_validation_enabled: false,
        reveal_solution_at_end: true
      },
      briefing: 'Введите вводный брифинг для команды расследования.'
    },
    acts: [
      {
        id: 'ACT-1',
        order: 1,
        title: 'Первичный осмотр',
        recommended_duration_minutes: 20,
        trigger: 'manual_gm',
        goal: 'Изучить стартовые материалы дела и опросить фигурантов.',
        open_evidence: ['EV-01'],
        locked_evidence: []
      }
    ],
    evidence: [
      {
        id: 'EV-01',
        title: 'Первичный рапорт',
        media_type: 'document',
        media_src: null,
        act_id: 'ACT-1',
        initial_status: 'open',
        unlock_condition: null,
        is_true_clue: true,
        content: 'Опишите текст документа, расшифровку или содержание стартового артефакта.',
        hint: 'Обратите внимание на детали документа и сопоставьте их с показаниями.',
        gm_note: 'Стартовая опорная улика дела.',
        media_prompt: null
      }
    ],
    suspects: [
      {
        id: 'S-01',
        name: 'Фигурант №1',
        age: 35,
        role: 'Основной участник событий',
        portrait_src: null,
        is_culprit: true,
        bio: 'Краткая биографическая справка.',
        motive: 'Предполагаемый мотив.',
        alibi: 'Заявленное алиби.',
        basic_qa: [
          {
            question: 'Где вы находились в момент инцидента?',
            answer: 'Укажите базовый ответ персонажа.'
          }
        ],
        confrontations: []
      }
    ],
    finale: {
      culprit_id: 'S-01',
      questions: [
        {
          id: 'Q-1',
          question: 'Кто несет ответственность за произошедшее?',
          expected_answer: 'Фигурант №1 (S-01).'
        }
      ],
      proof_chains: [
        {
          id: 'PROOF-1',
          name: 'Базовая цепочка доказательств',
          evidence_ids: ['EV-01']
        }
      ],
      solution_key: 'Введите официальный разбор и итог расследования.'
    }
  };
}
