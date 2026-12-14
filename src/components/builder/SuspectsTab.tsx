import React from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import { normalizeAssetPath } from '../../engine/packageIO';
import { getCharacterType, normalizeCulpritIds } from '../../engine/validator';
import type { CaseScenario, CharacterType, ConfrontationRule, Suspect } from '../../types/case';

export interface SuspectsTabProps {
  scenario: CaseScenario;
  selectedSuspectId: string | null;
  availableAssets: Set<string>;
  onSelectSuspect: (id: string) => void;
  onChange: (next: CaseScenario) => void;
  onUploadAsset: (path: string, file: File) => Promise<void>;
  onDeleteAsset: (path: string) => Promise<void>;
}

export const SuspectsTab: React.FC<SuspectsTabProps> = ({
  scenario,
  selectedSuspectId,
  availableAssets,
  onSelectSuspect,
  onChange,
  onUploadAsset,
  onDeleteAsset
}) => {
  const activeSuspect =
    scenario.suspects.find((s) => s.id === selectedSuspectId) ??
    scenario.suspects[0] ??
    null;

  const sortedActs = [...scenario.acts].sort((a, b) => a.order - b.order);

  const handleAddSuspect = () => {
    let idx = scenario.suspects.length + 1;
    const existing = new Set(scenario.suspects.map((s) => s.id));
    let nextId = `S-${String(idx).padStart(2, '0')}`;
    while (existing.has(nextId)) {
      idx += 1;
      nextId = `S-${String(idx).padStart(2, '0')}`;
    }

    const created: Suspect = {
      id: nextId,
      name: `Фигурант ${nextId}`,
      age: 30,
      role: 'Роль в расследовании',
      portrait_src: null,
      is_culprit: false,
      bio: 'Краткая биография.',
      motive: 'Предполагаемый мотив.',
      alibi: 'Заявленное алиби.',
      basic_qa: [],
      confrontations: []
    };

    onChange({
      ...scenario,
      suspects: [...scenario.suspects, created]
    });
    onSelectSuspect(nextId);
  };

  const handleDeleteSuspect = (suspectId: string) => {
    if (scenario.suspects.length <= 1) return;
    const remaining = scenario.suspects.filter((s) => s.id !== suspectId);
    const nextEvidence = scenario.evidence.map((ev) => {
      if (ev.unlock_condition?.suspect_id === suspectId) {
        return {
          ...ev,
          unlock_condition: {
            ...ev.unlock_condition,
            suspect_id: remaining[0].id
          }
        };
      }
      return ev;
    });

    const currentCulprits = Array.isArray(scenario.finale.culprit_id)
      ? scenario.finale.culprit_id.filter((id) => id !== suspectId)
      : scenario.finale.culprit_id === suspectId
        ? [remaining[0].id]
        : [scenario.finale.culprit_id];

    const finalCulpritValue =
      currentCulprits.length <= 1
        ? currentCulprits[0] ?? remaining[0].id
        : currentCulprits;

    onChange({
      ...scenario,
      suspects: remaining,
      evidence: nextEvidence,
      finale: {
        ...scenario.finale,
        culprit_id: finalCulpritValue
      }
    });
    if (selectedSuspectId === suspectId) {
      onSelectSuspect(remaining[0].id);
    }
  };

  const updateSuspect = (suspectId: string, patch: Partial<Suspect>) => {
    onChange({
      ...scenario,
      suspects: scenario.suspects.map((s) => (s.id === suspectId ? { ...s, ...patch } : s))
    });
  };

  const renameSuspectId = (oldId: string, rawNewId: string) => {
    const newId = rawNewId.trim();
    if (!newId || newId === oldId || scenario.suspects.some((s) => s.id === newId)) {
      return;
    }
    const culpritId = Array.isArray(scenario.finale.culprit_id)
      ? scenario.finale.culprit_id.map((id) => (id === oldId ? newId : id))
      : scenario.finale.culprit_id === oldId
        ? newId
        : scenario.finale.culprit_id;

    onChange({
      ...scenario,
      suspects: scenario.suspects.map((s) => (s.id === oldId ? { ...s, id: newId } : s)),
      evidence: scenario.evidence.map((ev) =>
        ev.unlock_condition?.suspect_id === oldId
          ? {
              ...ev,
              unlock_condition: {
                ...ev.unlock_condition,
                suspect_id: newId
              }
            }
          : ev
      ),
      finale: {
        ...scenario.finale,
        culprit_id: culpritId
      }
    });
    onSelectSuspect(newId);
  };

  const handleChangeCharacterType = (suspect: Suspect, nextType: CharacterType) => {
    const nextSuspects = scenario.suspects.map((s) =>
      s.id === suspect.id
        ? {
            ...s,
            character_type: nextType,
            is_culprit: nextType === 'witness' ? false : s.is_culprit
          }
        : s
    );
    let nextCulpritId = scenario.finale.culprit_id;
    if (nextType === 'witness') {
      const filtered = normalizeCulpritIds(scenario.finale.culprit_id).filter(
        (id) => id !== suspect.id
      );
      nextCulpritId = filtered.length <= 1 ? (filtered[0] ?? '') : filtered;
    }
    onChange({
      ...scenario,
      suspects: nextSuspects,
      finale: {
        ...scenario.finale,
        culprit_id: nextCulpritId
      }
    });
  };

  const handleToggleCulprit = (suspect: Suspect, checked: boolean) => {
    const nextSuspects = scenario.suspects.map((s) =>
      s.id === suspect.id ? { ...s, is_culprit: checked } : s
    );
    const culpritIds = nextSuspects.filter((s) => s.is_culprit).map((s) => s.id);
    onChange({
      ...scenario,
      suspects: nextSuspects,
      finale: {
        ...scenario.finale,
        culprit_id: culpritIds.length === 1 ? culpritIds[0] : culpritIds
      }
    });
  };

  const handlePortraitPick = async (s: Suspect, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
    const relPath = `assets/suspects/${s.id.toLowerCase()}-${safeName}`;
    await onUploadAsset(relPath, file);
    updateSuspect(s.id, { portrait_src: relPath });
    e.target.value = '';
  };

  const handleAddConfrontation = (s: Suspect) => {
    const evId = scenario.evidence[0]?.id ?? '';
    const actId = sortedActs[0]?.id ?? 'ACT-1';
    const nextRule: ConfrontationRule = {
      evidence_id: evId,
      min_act: actId,
      response: 'Введите реплику персонажа при предъявлении этой улики.',
      unlocks_evidence_id: null
    };
    updateSuspect(s.id, { confrontations: [...s.confrontations, nextRule] });
  };

  const updateConfrontationRule = (
    s: Suspect,
    ruleIndex: number,
    patch: Partial<ConfrontationRule>
  ) => {
    const nextRules = s.confrontations.map((r, i) =>
      i === ruleIndex ? { ...r, ...patch } : r
    );
    const updatedRule = nextRules[ruleIndex];

    // Keep locked evidence unlock_condition aligned when primary suspect matches or unset
    let nextEvidence = scenario.evidence;
    if (updatedRule.unlocks_evidence_id) {
      nextEvidence = scenario.evidence.map((ev) => {
        if (ev.id !== updatedRule.unlocks_evidence_id || ev.initial_status !== 'locked') {
          return ev;
        }
        if (
          !ev.unlock_condition ||
          ev.unlock_condition.type !== 'confrontation' ||
          ev.unlock_condition.suspect_id === s.id
        ) {
          const allReqIds = nextRules
            .filter((r) => r.unlocks_evidence_id === ev.id)
            .map((r) => r.evidence_id);
          return {
            ...ev,
            unlock_condition: {
              type: 'confrontation',
              suspect_id: s.id,
              evidence_ids: Array.from(new Set(allReqIds)),
              min_act: updatedRule.min_act
            }
          };
        }
        return ev;
      });
    }

    onChange({
      ...scenario,
      suspects: scenario.suspects.map((item) =>
        item.id === s.id ? { ...item, confrontations: nextRules } : item
      ),
      evidence: nextEvidence
    });
  };

  return (
    <div className="builder-split">
      <div className="card stack">
        <div className="row-between">
          <h3>Персонажи ({scenario.suspects.length})</h3>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleAddSuspect}>
            <Plus size={14} />
            Фигурант
          </button>
        </div>

        <div className="stack" style={{ gap: '0.45rem' }}>
          {scenario.suspects.map((s) => {
            const active = activeSuspect?.id === s.id;
            return (
              <button
                key={s.id}
                type="button"
                className="card"
                onClick={() => onSelectSuspect(s.id)}
                style={{
                  textAlign: 'left',
                  padding: '0.65rem 0.75rem',
                  borderColor: active ? 'var(--accent)' : undefined,
                  borderWidth: active ? '2px' : undefined,
                  background: active ? 'var(--accent-soft)' : 'var(--bg-elevated)'
                }}
              >
                <div className="row-between" style={{ marginBottom: '0.2rem' }}>
                  <span className="badge badge-accent">{s.id}</span>
                  <div className="row" style={{ gap: '0.25rem' }}>
                    {getCharacterType(s) === 'witness' && <span className="badge">Свидетель</span>}
                    {s.is_culprit && <span className="badge badge-danger">Виновный</span>}
                  </div>
                </div>
                <strong style={{ fontSize: '0.9rem' }}>{s.name}</strong>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {s.role}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {activeSuspect && (
        <div className="card stack">
          <div className="row-between">
            <h3>Досье {activeSuspect.id}</h3>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={scenario.suspects.length <= 1}
              onClick={() => handleDeleteSuspect(activeSuspect.id)}
            >
              <Trash2 size={14} />
              Удалить фигуранта
            </button>
          </div>

          <div className="grid-3">
            <label className="field">
              <span className="field-label">ID фигуранта</span>
              <input
                key={activeSuspect.id}
                type="text"
                className="input mono"
                defaultValue={activeSuspect.id}
                onBlur={(e) => renameSuspectId(activeSuspect.id, e.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Имя</span>
              <input
                type="text"
                className="input"
                value={activeSuspect.name}
                onChange={(e) => updateSuspect(activeSuspect.id, { name: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Возраст</span>
              <input
                type="number"
                className="input mono"
                value={activeSuspect.age ?? ''}
                onChange={(e) =>
                  updateSuspect(activeSuspect.id, {
                    age: e.target.value ? Number(e.target.value) : null
                  })
                }
              />
            </label>
          </div>

          <div className="grid-3">
            <label className="field">
              <span className="field-label">Тип персонажа</span>
              <select
                className="select"
                value={getCharacterType(activeSuspect)}
                onChange={(e) =>
                  handleChangeCharacterType(activeSuspect, e.target.value as CharacterType)
                }
              >
                <option value="suspect">Подозреваемый (участвует в финале)</option>
                <option value="witness">Свидетель (без мотива, вне обвинения)</option>
              </select>
            </label>

            <label className="field">
              <span className="field-label">Роль / статус в деле</span>
              <input
                type="text"
                className="input"
                value={activeSuspect.role}
                onChange={(e) => updateSuspect(activeSuspect.id, { role: e.target.value })}
              />
            </label>

            {getCharacterType(activeSuspect) === 'witness' ? (
              <div className="muted" style={{ alignSelf: 'end', paddingBottom: '0.45rem', fontSize: '0.84rem' }}>
                Свидетели исключены из списка обвиняемых в финале.
              </div>
            ) : (
              <label className="row" style={{ alignSelf: 'end', paddingBottom: '0.4rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={activeSuspect.is_culprit}
                  onChange={(e) => handleToggleCulprit(activeSuspect, e.target.checked)}
                />
                <span>Является виновным (is_culprit)</span>
              </label>
            )}
          </div>

          <div className="card stack" style={{ background: 'var(--bg-elevated)', gap: '0.5rem' }}>
            <div className="row-between">
              <span className="field-label">Портрет (portrait_src)</span>
              {activeSuspect.portrait_src &&
              availableAssets.has(normalizeAssetPath(activeSuspect.portrait_src) ?? '') ? (
                <span className="badge badge-success">Файл загружен</span>
              ) : (
                <span className="badge badge-warning">Портрет не загружен</span>
              )}
            </div>
            <div className="row">
              <input
                type="text"
                className="input mono"
                style={{ flex: '1 1 240px' }}
                value={activeSuspect.portrait_src ?? ''}
                onChange={(e) =>
                  updateSuspect(activeSuspect.id, {
                    portrait_src: e.target.value.trim() || null
                  })
                }
                placeholder="assets/suspects/portrait.png"
              />
              <label className="btn btn-sm">
                <Upload size={14} />
                Загрузить портрет
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => void handlePortraitPick(activeSuspect, e)}
                />
              </label>
              {activeSuspect.portrait_src && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => {
                    const p = activeSuspect.portrait_src!;
                    void onDeleteAsset(p);
                    updateSuspect(activeSuspect.id, { portrait_src: null });
                  }}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>

          {getCharacterType(activeSuspect) === 'witness' ? (
            <div className="grid-2">
              <label className="field">
                <span className="field-label">Биография</span>
                <textarea
                  className="textarea"
                  value={activeSuspect.bio}
                  onChange={(e) => updateSuspect(activeSuspect.id, { bio: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">Показания свидетеля (testimony)</span>
                <textarea
                  className="textarea"
                  value={activeSuspect.testimony ?? activeSuspect.alibi}
                  onChange={(e) =>
                    updateSuspect(activeSuspect.id, { testimony: e.target.value })
                  }
                />
              </label>
            </div>
          ) : (
            <div className="grid-3">
              <label className="field">
                <span className="field-label">Биография</span>
                <textarea
                  className="textarea"
                  value={activeSuspect.bio}
                  onChange={(e) => updateSuspect(activeSuspect.id, { bio: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">Мотив</span>
                <textarea
                  className="textarea"
                  value={activeSuspect.motive}
                  onChange={(e) => updateSuspect(activeSuspect.id, { motive: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">Алиби</span>
                <textarea
                  className="textarea"
                  value={activeSuspect.alibi}
                  onChange={(e) => updateSuspect(activeSuspect.id, { alibi: e.target.value })}
                />
              </label>
            </div>
          )}

          <div className="card stack" style={{ background: 'var(--bg-elevated)' }}>
            <div className="row-between">
              <h4>Базовые вопросы ({activeSuspect.basic_qa.length})</h4>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  updateSuspect(activeSuspect.id, {
                    basic_qa: [
                      ...activeSuspect.basic_qa,
                      { question: 'Новый вопрос', answer: 'Ответ персонажа.' }
                    ]
                  })
                }
              >
                <Plus size={14} />
                Добавить вопрос
              </button>
            </div>

            {activeSuspect.basic_qa.map((qa, idx) => (
              <div key={idx} className="card stack" style={{ background: 'var(--bg-surface)', gap: '0.5rem' }}>
                <div className="row-between">
                  <span className="badge">Вопрос #{idx + 1}</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() =>
                      updateSuspect(activeSuspect.id, {
                        basic_qa: activeSuspect.basic_qa.filter((_, i) => i !== idx)
                      })
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <input
                  type="text"
                  className="input"
                  value={qa.question}
                  onChange={(e) =>
                    updateSuspect(activeSuspect.id, {
                      basic_qa: activeSuspect.basic_qa.map((item, i) =>
                        i === idx ? { ...item, question: e.target.value } : item
                      )
                    })
                  }
                />
                <textarea
                  className="textarea"
                  value={qa.answer}
                  onChange={(e) =>
                    updateSuspect(activeSuspect.id, {
                      basic_qa: activeSuspect.basic_qa.map((item, i) =>
                        i === idx ? { ...item, answer: e.target.value } : item
                      )
                    })
                  }
                />
              </div>
            ))}
          </div>

          <div className="card stack" style={{ background: 'var(--bg-elevated)' }}>
            <div className="row-between">
              <h4>Правила конфронтации ({activeSuspect.confrontations.length})</h4>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => handleAddConfrontation(activeSuspect)}
              >
                <Plus size={14} />
                Добавить правило
              </button>
            </div>

            {activeSuspect.confrontations.map((rule, idx) => (
              <div key={idx} className="card stack" style={{ background: 'var(--bg-surface)', gap: '0.55rem' }}>
                <div className="row-between">
                  <span className="badge badge-accent">Конфронтация #{idx + 1}</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() =>
                      updateSuspect(activeSuspect.id, {
                        confrontations: activeSuspect.confrontations.filter((_, i) => i !== idx)
                      })
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                <div className="grid-3">
                  <label className="field">
                    <span className="field-label">Предъявляемая улика</span>
                    <select
                      className="select"
                      value={rule.evidence_id}
                      onChange={(e) =>
                        updateConfrontationRule(activeSuspect, idx, {
                          evidence_id: e.target.value
                        })
                      }
                    >
                      {scenario.evidence.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.id} — {ev.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span className="field-label">Мин. акт</span>
                    <select
                      className="select"
                      value={rule.min_act}
                      onChange={(e) =>
                        updateConfrontationRule(activeSuspect, idx, {
                          min_act: e.target.value
                        })
                      }
                    >
                      {sortedActs.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.id} (Порядок {a.order})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span className="field-label">Открывает улику</span>
                    <select
                      className="select"
                      value={rule.unlocks_evidence_id ?? ''}
                      onChange={(e) =>
                        updateConfrontationRule(activeSuspect, idx, {
                          unlocks_evidence_id: e.target.value || null
                        })
                      }
                    >
                      <option value="">Без разблокировки (только реплика)</option>
                      {scenario.evidence
                        .filter((ev) => ev.initial_status === 'locked')
                        .map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.id} — {ev.title}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>

                <label className="field">
                  <span className="field-label">Реплика персонажа при конфронтации</span>
                  <textarea
                    className="textarea"
                    value={rule.response}
                    onChange={(e) =>
                      updateConfrontationRule(activeSuspect, idx, {
                        response: e.target.value
                      })
                    }
                  />
                </label>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
