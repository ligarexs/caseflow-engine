import React from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import { syncActEvidenceLists, syncConfrontationsFromEvidence } from '../../engine/autofix';
import { normalizeAssetPath } from '../../engine/packageIO';
import type {
  CaseScenario,
  Evidence,
  EvidenceStatus,
  MediaType,
  UnlockCondition
} from '../../types/case';

export interface EvidenceTabProps {
  scenario: CaseScenario;
  selectedEvidenceId: string | null;
  availableAssets: Set<string>;
  onSelectEvidence: (id: string) => void;
  onChange: (next: CaseScenario) => void;
  onUploadAsset: (path: string, file: File) => Promise<void>;
  onDeleteAsset: (path: string) => Promise<void>;
}

export const EvidenceTab: React.FC<EvidenceTabProps> = ({
  scenario,
  selectedEvidenceId,
  availableAssets,
  onSelectEvidence,
  onChange,
  onUploadAsset,
  onDeleteAsset
}) => {
  const activeEvidence =
    scenario.evidence.find((e) => e.id === selectedEvidenceId) ??
    scenario.evidence[0] ??
    null;

  const commitScenario = (next: CaseScenario, resyncConfrontations = false) => {
    const withActs = syncActEvidenceLists(next);
    onChange(resyncConfrontations ? syncConfrontationsFromEvidence(withActs) : withActs);
  };

  const handleAddEvidence = () => {
    let idx = scenario.evidence.length + 1;
    const existing = new Set(scenario.evidence.map((e) => e.id));
    let nextId = `EV-${String(idx).padStart(2, '0')}`;
    while (existing.has(nextId)) {
      idx += 1;
      nextId = `EV-${String(idx).padStart(2, '0')}`;
    }

    const firstActId = [...scenario.acts].sort((a, b) => a.order - b.order)[0]?.id ?? 'ACT-1';
    const created: Evidence = {
      id: nextId,
      title: `Новая улика ${nextId}`,
      media_type: 'document',
      media_src: null,
      act_id: firstActId,
      initial_status: 'open',
      unlock_condition: null,
      is_true_clue: true,
      content: 'Введите текстовое содержание, описание или стенограмму улики.',
      hint: null,
      gm_note: null,
      media_prompt: null
    };

    commitScenario({
      ...scenario,
      evidence: [...scenario.evidence, created]
    });
    onSelectEvidence(nextId);
  };

  const handleDeleteEvidence = (evId: string) => {
    if (scenario.evidence.length <= 1) return;
    const remaining = scenario.evidence.filter((e) => e.id !== evId);
    const nextSuspects = scenario.suspects.map((s) => ({
      ...s,
      confrontations: s.confrontations.filter(
        (r) => r.evidence_id !== evId && r.unlocks_evidence_id !== evId
      )
    }));
    const nextChains = scenario.finale.proof_chains.map((c) => ({
      ...c,
      evidence_ids: c.evidence_ids.filter((id) => id !== evId)
    }));

    commitScenario({
      ...scenario,
      evidence: remaining,
      suspects: nextSuspects,
      finale: {
        ...scenario.finale,
        proof_chains: nextChains
      }
    });
    if (selectedEvidenceId === evId) {
      onSelectEvidence(remaining[0].id);
    }
  };

  const updateEvidence = (
    evId: string,
    patch: Partial<Evidence>,
    resyncConfrontations = false
  ) => {
    commitScenario(
      {
        ...scenario,
        evidence: scenario.evidence.map((e) => (e.id === evId ? { ...e, ...patch } : e))
      },
      resyncConfrontations
    );
  };

  const renameEvidenceId = (oldId: string, rawNewId: string) => {
    const newId = rawNewId.trim();
    if (!newId || newId === oldId || scenario.evidence.some((e) => e.id === newId)) {
      return;
    }
    commitScenario({
      ...scenario,
      acts: scenario.acts.map((a) => ({
        ...a,
        trigger_evidence_ids: a.trigger_evidence_ids?.map((id) =>
          id === oldId ? newId : id
        )
      })),
      evidence: scenario.evidence.map((e) => {
        const updated = e.id === oldId ? { ...e, id: newId } : e;
        if (updated.unlock_condition?.evidence_ids) {
          return {
            ...updated,
            unlock_condition: {
              ...updated.unlock_condition,
              evidence_ids: updated.unlock_condition.evidence_ids.map((id) =>
                id === oldId ? newId : id
              )
            }
          };
        }
        return updated;
      }),
      suspects: scenario.suspects.map((s) => ({
        ...s,
        confrontations: s.confrontations.map((r) => ({
          ...r,
          evidence_id: r.evidence_id === oldId ? newId : r.evidence_id,
          unlocks_evidence_id:
            r.unlocks_evidence_id === oldId ? newId : r.unlocks_evidence_id
        }))
      })),
      finale: {
        ...scenario.finale,
        proof_chains: scenario.finale.proof_chains.map((c) => ({
          ...c,
          evidence_ids: c.evidence_ids.map((id) => (id === oldId ? newId : id))
        }))
      }
    });
    onSelectEvidence(newId);
  };

  const handleStatusChange = (ev: Evidence, status: EvidenceStatus) => {
    if (status === 'open') {
      updateEvidence(ev.id, { initial_status: 'open', unlock_condition: null }, true);
      return;
    }
    const defaultCondition: UnlockCondition = {
      type: 'code',
      access_code: '0000',
      code_prompt: 'Введите код доступа',
      min_act: ev.act_id
    };
    updateEvidence(
      ev.id,
      {
        initial_status: 'locked',
        unlock_condition: ev.unlock_condition ?? defaultCondition
      },
      true
    );
  };

  const handleConditionTypeChange = (ev: Evidence, type: 'code' | 'confrontation') => {
    const minAct = ev.unlock_condition?.min_act || ev.act_id;
    if (type === 'code') {
      updateEvidence(
        ev.id,
        {
          unlock_condition: {
            type: 'code',
            access_code: ev.unlock_condition?.access_code ?? '0000',
            code_prompt: ev.unlock_condition?.code_prompt ?? 'Введите код доступа',
            min_act: minAct
          }
        },
        true
      );
    } else {
      const otherEv = scenario.evidence.find((item) => item.id !== ev.id)?.id;
      updateEvidence(
        ev.id,
        {
          unlock_condition: {
            type: 'confrontation',
            suspect_id: ev.unlock_condition?.suspect_id ?? scenario.suspects[0]?.id ?? '',
            evidence_ids:
              ev.unlock_condition?.evidence_ids && ev.unlock_condition.evidence_ids.length > 0
                ? ev.unlock_condition.evidence_ids
                : otherEv
                  ? [otherEv]
                  : [],
            min_act: minAct
          }
        },
        true
      );
    }
  };

  const handleFilePick = async (ev: Evidence, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
    const relPath = `assets/evidence/${ev.id.toLowerCase()}-${safeName}`;
    await onUploadAsset(relPath, file);
    updateEvidence(ev.id, { media_src: relPath });
    e.target.value = '';
  };

  const sortedActs = [...scenario.acts].sort((a, b) => a.order - b.order);

  return (
    <div className="builder-split">
      <div className="card stack">
        <div className="row-between">
          <h3>Улики ({scenario.evidence.length})</h3>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleAddEvidence}>
            <Plus size={14} />
            Улика
          </button>
        </div>

        <div className="stack" style={{ gap: '0.45rem' }}>
          {scenario.evidence.map((ev) => {
            const active = activeEvidence?.id === ev.id;
            return (
              <button
                key={ev.id}
                type="button"
                className="card"
                onClick={() => onSelectEvidence(ev.id)}
                style={{
                  textAlign: 'left',
                  padding: '0.65rem 0.75rem',
                  borderColor: active ? 'var(--accent)' : undefined,
                  borderWidth: active ? '2px' : undefined,
                  background: active ? 'var(--accent-soft)' : 'var(--bg-elevated)'
                }}
              >
                <div className="row-between" style={{ marginBottom: '0.2rem' }}>
                  <span className="badge badge-accent">{ev.id}</span>
                  <div className="row" style={{ gap: '0.25rem' }}>
                    <span className="badge">{ev.act_id}</span>
                    <span className="badge">{ev.initial_status}</span>
                  </div>
                </div>
                <strong style={{ fontSize: '0.88rem' }}>{ev.title}</strong>
              </button>
            );
          })}
        </div>
      </div>

      {activeEvidence && (
        <div className="card stack">
          <div className="row-between">
            <h3>Редактирование улики {activeEvidence.id}</h3>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={scenario.evidence.length <= 1}
              onClick={() => handleDeleteEvidence(activeEvidence.id)}
            >
              <Trash2 size={14} />
              Удалить улику
            </button>
          </div>

          <div className="grid-3">
            <label className="field">
              <span className="field-label">ID улики</span>
              <input
                key={activeEvidence.id}
                type="text"
                className="input mono"
                defaultValue={activeEvidence.id}
                onBlur={(e) => renameEvidenceId(activeEvidence.id, e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Акт появления</span>
              <select
                className="select"
                value={activeEvidence.act_id}
                onChange={(e) => updateEvidence(activeEvidence.id, { act_id: e.target.value })}
              >
                {sortedActs.map((a) => (
                  <option key={a.id} value={a.id}>
                    Акт {a.order}: {a.id} ({a.title})
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field-label">Тип медиа</span>
              <select
                className="select"
                value={activeEvidence.media_type}
                onChange={(e) =>
                  updateEvidence(activeEvidence.id, {
                    media_type: e.target.value as MediaType
                  })
                }
              >
                <option value="document">Документ (document)</option>
                <option value="photo">Фото (photo)</option>
                <option value="schema">Схема (schema)</option>
                <option value="audio">Аудио (audio)</option>
              </select>
            </label>
          </div>

          <label className="field">
            <span className="field-label">Заголовок карточки</span>
            <input
              type="text"
              className="input"
              value={activeEvidence.title}
              onChange={(e) => updateEvidence(activeEvidence.id, { title: e.target.value })}
            />
          </label>

          <div className="card stack" style={{ background: 'var(--bg-elevated)', gap: '0.55rem' }}>
            <div className="row-between">
              <span className="field-label">Прикрепленный локальный медиафайл (assets/)</span>
              {activeEvidence.media_src &&
              availableAssets.has(normalizeAssetPath(activeEvidence.media_src) ?? '') ? (
                <span className="badge badge-success">Файл загружен</span>
              ) : (
                <span className="badge badge-warning">Медиафайл не прикреплен</span>
              )}
            </div>

            <div className="row">
              <input
                type="text"
                className="input mono"
                style={{ flex: '1 1 240px' }}
                value={activeEvidence.media_src ?? ''}
                onChange={(e) =>
                  updateEvidence(activeEvidence.id, {
                    media_src: e.target.value.trim() || null
                  })
                }
                placeholder="assets/evidence/file.png"
              />
              <label className="btn btn-sm">
                <Upload size={14} />
                Загрузить файл
                <input
                  type="file"
                  accept="image/*,application/pdf,audio/*"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleFilePick(activeEvidence, e)}
                />
              </label>
              {activeEvidence.media_src && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => {
                    const p = activeEvidence.media_src!;
                    void onDeleteAsset(p);
                    updateEvidence(activeEvidence.id, { media_src: null });
                  }}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="grid-2">
            <label className="field">
              <span className="field-label">Начальный статус</span>
              <select
                className="select"
                value={activeEvidence.initial_status}
                onChange={(e) =>
                  handleStatusChange(activeEvidence, e.target.value as EvidenceStatus)
                }
              >
                <option value="open">Открыта сразу в акте (open)</option>
                <option value="locked">Скрыта, требует открытия (locked)</option>
              </select>
            </label>

            <label className="row" style={{ alignSelf: 'end', paddingBottom: '0.4rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={activeEvidence.is_true_clue}
                onChange={(e) =>
                  updateEvidence(activeEvidence.id, { is_true_clue: e.target.checked })
                }
              />
              <span>Истинная улика дела (снято = ложный след)</span>
            </label>
          </div>

          {activeEvidence.initial_status === 'locked' && activeEvidence.unlock_condition && (
            <div className="card stack" style={{ background: 'var(--bg-elevated)' }}>
              <h4>Условие разблокировки (unlock_condition)</h4>
              <div className="grid-2">
                <label className="field">
                  <span className="field-label">Механизм открытия</span>
                  <select
                    className="select"
                    value={activeEvidence.unlock_condition.type}
                    onChange={(e) =>
                      handleConditionTypeChange(
                        activeEvidence,
                        e.target.value as 'code' | 'confrontation'
                      )
                    }
                  >
                    <option value="code">Кодовый замок (code)</option>
                    <option value="confrontation">Конфронтация на допросе (confrontation)</option>
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">Минимальный акт (min_act)</span>
                  <select
                    className="select"
                    value={activeEvidence.unlock_condition.min_act}
                    onChange={(e) =>
                      updateEvidence(
                        activeEvidence.id,
                        {
                          unlock_condition: {
                            ...activeEvidence.unlock_condition!,
                            min_act: e.target.value
                          }
                        },
                        true
                      )
                    }
                  >
                    {sortedActs.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.id} (Порядок {a.order})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {activeEvidence.unlock_condition.type === 'code' ? (
                <div className="grid-2">
                  <label className="field">
                    <span className="field-label">Секретный код доступа (access_code)</span>
                    <input
                      type="text"
                      className="input mono"
                      value={activeEvidence.unlock_condition.access_code ?? ''}
                      onChange={(e) =>
                        updateEvidence(activeEvidence.id, {
                          unlock_condition: {
                            ...activeEvidence.unlock_condition!,
                            access_code: e.target.value
                          }
                        })
                      }
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Подпись на замке (code_prompt)</span>
                    <input
                      type="text"
                      className="input"
                      value={activeEvidence.unlock_condition.code_prompt ?? ''}
                      onChange={(e) =>
                        updateEvidence(activeEvidence.id, {
                          unlock_condition: {
                            ...activeEvidence.unlock_condition!,
                            code_prompt: e.target.value
                          }
                        })
                      }
                    />
                  </label>
                </div>
              ) : (
                <div className="stack">
                  <label className="field">
                    <span className="field-label">Подозреваемый для конфронтации</span>
                    <select
                      className="select"
                      value={activeEvidence.unlock_condition.suspect_id ?? ''}
                      onChange={(e) =>
                        updateEvidence(
                          activeEvidence.id,
                          {
                            unlock_condition: {
                              ...activeEvidence.unlock_condition!,
                              suspect_id: e.target.value
                            }
                          },
                          true
                        )
                      }
                    >
                      <option value="">Выберите фигуранта...</option>
                      {scenario.suspects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.id} — {s.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="stack" style={{ gap: '0.35rem' }}>
                    <span className="field-label">
                      Улики-триггеры (предъявление любой из выбранных откроет материал):
                    </span>
                    <div className="row">
                      {scenario.evidence
                        .filter((item) => item.id !== activeEvidence.id)
                        .map((item) => {
                          const reqIds = activeEvidence.unlock_condition?.evidence_ids ?? [];
                          const selected = reqIds.includes(item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                              onClick={() => {
                                const nextIds = selected
                                  ? reqIds.filter((id) => id !== item.id)
                                  : [...reqIds, item.id];
                                updateEvidence(
                                  activeEvidence.id,
                                  {
                                    unlock_condition: {
                                      ...activeEvidence.unlock_condition!,
                                      evidence_ids: nextIds
                                    }
                                  },
                                  true
                                );
                              }}
                            >
                              {item.id} — {item.title}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <label className="field">
            <span className="field-label">Основной текст / описание / стенограмма (content)</span>
            <textarea
              className="textarea"
              style={{ minHeight: '130px' }}
              value={activeEvidence.content}
              onChange={(e) => updateEvidence(activeEvidence.id, { content: e.target.value })}
            />
          </label>

          <div className="grid-2">
            <label className="field">
              <span className="field-label">Подсказка игрокам (hint, опционально)</span>
              <textarea
                className="textarea"
                value={activeEvidence.hint ?? ''}
                onChange={(e) =>
                  updateEvidence(activeEvidence.id, { hint: e.target.value || null })
                }
              />
            </label>
            <label className="field">
              <span className="field-label">Заметка ведущего (gm_note, скрыта от игроков)</span>
              <textarea
                className="textarea"
                value={activeEvidence.gm_note ?? ''}
                onChange={(e) =>
                  updateEvidence(activeEvidence.id, { gm_note: e.target.value || null })
                }
              />
            </label>
          </div>

          <label className="field">
            <span className="field-label">ТЗ для генерации медиа (media_prompt, скрыто от игроков)</span>
            <input
              type="text"
              className="input"
              value={activeEvidence.media_prompt ?? ''}
              onChange={(e) =>
                updateEvidence(activeEvidence.id, {
                  media_prompt: e.target.value || null
                })
              }
            />
          </label>
        </div>
      )}
    </div>
  );
};
