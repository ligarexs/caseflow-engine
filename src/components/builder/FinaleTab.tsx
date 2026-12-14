import React from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import { normalizeAssetPath } from '../../engine/packageIO';
import { getCharacterType, normalizeCulpritIds } from '../../engine/validator';
import type { CaseScenario, FinaleQuestion, ProofChain } from '../../types/case';

export interface FinaleTabProps {
  scenario: CaseScenario;
  availableAssets: Set<string>;
  onChange: (next: CaseScenario) => void;
  onUploadAsset: (path: string, file: File) => Promise<void>;
  onDeleteAsset: (path: string) => Promise<void>;
}

export const FinaleTab: React.FC<FinaleTabProps> = ({
  scenario,
  availableAssets,
  onChange,
  onUploadAsset,
  onDeleteAsset
}) => {
  const { finale } = scenario;
  const culpritIds = normalizeCulpritIds(finale.culprit_id);

  const toggleCulprit = (suspectId: string) => {
    const nextIds = culpritIds.includes(suspectId)
      ? culpritIds.filter((id) => id !== suspectId)
      : [...culpritIds, suspectId];
    const nextValue =
      nextIds.length === 1 ? nextIds[0] : nextIds;

    onChange({
      ...scenario,
      suspects: scenario.suspects.map((s) => ({
        ...s,
        is_culprit: nextIds.includes(s.id)
      })),
      finale: {
        ...finale,
        culprit_id: nextValue
      }
    });
  };

  const updateQuestion = (index: number, patch: Partial<FinaleQuestion>) => {
    onChange({
      ...scenario,
      finale: {
        ...finale,
        questions: finale.questions.map((q, i) => (i === index ? { ...q, ...patch } : q))
      }
    });
  };

  const handleAddQuestion = () => {
    const nextIdx = finale.questions.length + 1;
    onChange({
      ...scenario,
      finale: {
        ...finale,
        questions: [
          ...finale.questions,
          {
            id: `Q-${nextIdx}`,
            question: `Вопрос ${nextIdx}`,
            expected_answer: 'Укажите эталонный ответ.'
          }
        ]
      }
    });
  };

  const handleAddChain = () => {
    const nextIdx = finale.proof_chains.length + 1;
    onChange({
      ...scenario,
      finale: {
        ...finale,
        proof_chains: [
          ...finale.proof_chains,
          {
            id: `PROOF-${nextIdx}`,
            name: `Цепочка доказательств #${nextIdx}`,
            evidence_ids: []
          }
        ]
      }
    });
  };

  const updateChain = (index: number, patch: Partial<ProofChain>) => {
    onChange({
      ...scenario,
      finale: {
        ...finale,
        proof_chains: finale.proof_chains.map((c, i) => (i === index ? { ...c, ...patch } : c))
      }
    });
  };

  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <div className="card stack">
        <h3>Виновный персонаж (culprit_id)</h3>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Отметьте одного или нескольких виновных. Флаг is_culprit у подозреваемых синхронизируется
          автоматически.
        </p>
        <div className="row">
          {scenario.suspects
            .filter((s) => getCharacterType(s) !== 'witness')
            .map((s) => {
              const active = culpritIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                  onClick={() => toggleCulprit(s.id)}
                >
                  {s.id} — {s.name}
                </button>
              );
            })}
        </div>
      </div>

      <div className="card stack">
        <div className="row-between">
          <h3>Контрольные вопросы финала ({finale.questions.length})</h3>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleAddQuestion}>
            <Plus size={14} />
            Добавить вопрос
          </button>
        </div>

        {finale.questions.map((q, idx) => (
          <div key={idx} className="card stack" style={{ background: 'var(--bg-elevated)', gap: '0.55rem' }}>
            <div className="row-between">
              <span className="badge badge-accent">{q.id}</span>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                disabled={finale.questions.length <= 1}
                onClick={() =>
                  onChange({
                    ...scenario,
                    finale: {
                      ...finale,
                      questions: finale.questions.filter((_, i) => i !== idx)
                    }
                  })
                }
              >
                <Trash2 size={13} />
              </button>
            </div>

            <div className="grid-2">
              <label className="field">
                <span className="field-label">ID вопроса</span>
                <input
                  type="text"
                  className="input mono"
                  value={q.id}
                  onChange={(e) => updateQuestion(idx, { id: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">
                  Ключевые слова для автопроверки (через запятую, опционально)
                </span>
                <input
                  type="text"
                  className="input"
                  value={(q.accepted_keywords ?? []).join(', ')}
                  onChange={(e) => {
                    const list = e.target.value
                      .split(',')
                      .map((part) => part.trim())
                      .filter(Boolean);
                    updateQuestion(idx, {
                      accepted_keywords: list.length > 0 ? list : undefined
                    });
                  }}
                />
              </label>
            </div>

            <label className="field">
              <span className="field-label">Формулировка вопроса</span>
              <input
                type="text"
                className="input"
                value={q.question}
                onChange={(e) => updateQuestion(idx, { question: e.target.value })}
              />
            </label>

            <label className="field">
              <span className="field-label">Эталонный ответ (expected_answer)</span>
              <textarea
                className="textarea"
                value={q.expected_answer}
                onChange={(e) => updateQuestion(idx, { expected_answer: e.target.value })}
              />
            </label>
          </div>
        ))}
      </div>

      <div className="card stack">
        <div className="row-between">
          <h3>Логические цепочки доказательств ({finale.proof_chains.length})</h3>
          <button type="button" className="btn btn-sm" onClick={handleAddChain}>
            <Plus size={14} />
            Добавить цепочку
          </button>
        </div>

        {finale.proof_chains.map((chain, idx) => (
          <div key={idx} className="card stack" style={{ background: 'var(--bg-elevated)', gap: '0.55rem' }}>
            <div className="row-between">
              <div className="row" style={{ flex: 1 }}>
                <input
                  type="text"
                  className="input mono"
                  style={{ maxWidth: '130px' }}
                  value={chain.id}
                  onChange={(e) => updateChain(idx, { id: e.target.value })}
                />
                <input
                  type="text"
                  className="input"
                  value={chain.name}
                  onChange={(e) => updateChain(idx, { name: e.target.value })}
                />
              </div>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() =>
                  onChange({
                    ...scenario,
                    finale: {
                      ...finale,
                      proof_chains: finale.proof_chains.filter((_, i) => i !== idx)
                    }
                  })
                }
              >
                <Trash2 size={13} />
              </button>
            </div>

            <div className="row">
              {scenario.evidence.map((ev) => {
                const active = chain.evidence_ids.includes(ev.id);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                    onClick={() => {
                      const nextIds = active
                        ? chain.evidence_ids.filter((id) => id !== ev.id)
                        : [...chain.evidence_ids, ev.id];
                      updateChain(idx, { evidence_ids: nextIds });
                    }}
                  >
                    {ev.id} — {ev.title}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="card stack">
        <h3>Финальная иллюстрация и текст развязки (solution_key)</h3>
        <div className="card stack" style={{ background: 'var(--bg-elevated)', gap: '0.5rem' }}>
          <div className="row-between">
            <span className="field-label">Финальное фото / иллюстрация развязки (опционально)</span>
            {finale.finale_image_src &&
              availableAssets.has(normalizeAssetPath(finale.finale_image_src) ?? '') && (
                <span className="badge badge-success">Файл загружен</span>
              )}
          </div>
          <div className="row">
            <input
              type="text"
              className="input mono"
              style={{ flex: '1 1 240px' }}
              value={finale.finale_image_src ?? ''}
              onChange={(e) =>
                onChange({
                  ...scenario,
                  finale: {
                    ...finale,
                    finale_image_src: e.target.value.trim() || null
                  }
                })
              }
              placeholder="assets/finale.webp"
            />
            <label className="btn btn-sm">
              <Upload size={14} />
              Загрузить фото
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
                  const relPath = `assets/finale-${safeName}`;
                  void onUploadAsset(relPath, file).then(() => {
                    onChange({
                      ...scenario,
                      finale: {
                        ...finale,
                        finale_image_src: relPath
                      }
                    });
                  });
                  e.target.value = '';
                }}
              />
            </label>
            {finale.finale_image_src && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  void onDeleteAsset(finale.finale_image_src!);
                  onChange({
                    ...scenario,
                    finale: {
                      ...finale,
                      finale_image_src: null
                    }
                  });
                }}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>
        <textarea
          className="textarea"
          style={{ minHeight: '160px' }}
          value={finale.solution_key}
          onChange={(e) =>
            onChange({
              ...scenario,
              finale: {
                ...finale,
                solution_key: e.target.value
              }
            })
          }
        />
      </div>
    </div>
  );
};
