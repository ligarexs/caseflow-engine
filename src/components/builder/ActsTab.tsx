import React from 'react';
import { ArrowDown, ArrowUp, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { syncActEvidenceLists } from '../../engine/autofix';
import type { Act, ActTrigger, CaseScenario } from '../../types/case';

export interface ActsTabProps {
  scenario: CaseScenario;
  selectedActId: string | null;
  onSelectAct: (id: string) => void;
  onChange: (next: CaseScenario) => void;
}

export const ActsTab: React.FC<ActsTabProps> = ({
  scenario,
  selectedActId,
  onSelectAct,
  onChange
}) => {
  const sortedActs = [...scenario.acts].sort((a, b) => a.order - b.order);

  const handleAddAct = () => {
    const nextNum = sortedActs.length + 1;
    let candidateId = `ACT-${nextNum}`;
    const existing = new Set(scenario.acts.map((a) => a.id));
    let suffix = nextNum;
    while (existing.has(candidateId)) {
      suffix += 1;
      candidateId = `ACT-${suffix}`;
    }

    const newAct: Act = {
      id: candidateId,
      order: nextNum,
      title: `Этап ${nextNum}`,
      recommended_duration_minutes: 15,
      trigger: scenario.passport.mode.act_switching,
      goal: 'Укажите цель расследования на этом этапе.',
      open_evidence: [],
      locked_evidence: []
    };

    onChange({
      ...scenario,
      acts: [...sortedActs, newAct]
    });
    onSelectAct(candidateId);
  };

  const handleDeleteAct = (actId: string) => {
    if (sortedActs.length <= 1) return;
    const remaining = sortedActs
      .filter((a) => a.id !== actId)
      .map((a, idx) => ({ ...a, order: idx + 1 }));
    const fallbackId = remaining[0].id;

    const nextEvidence = scenario.evidence.map((ev) => ({
      ...ev,
      act_id: ev.act_id === actId ? fallbackId : ev.act_id,
      unlock_condition: ev.unlock_condition
        ? {
            ...ev.unlock_condition,
            min_act:
              ev.unlock_condition.min_act === actId
                ? fallbackId
                : ev.unlock_condition.min_act
          }
        : null
    }));

    const nextSuspects = scenario.suspects.map((s) => ({
      ...s,
      confrontations: s.confrontations.map((r) => ({
        ...r,
        min_act: r.min_act === actId ? fallbackId : r.min_act
      }))
    }));

    onChange(
      syncActEvidenceLists({
        ...scenario,
        acts: remaining,
        evidence: nextEvidence,
        suspects: nextSuspects
      })
    );
    if (selectedActId === actId) {
      onSelectAct(fallbackId);
    }
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sortedActs.length) return;
    const copy = [...sortedActs];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    const reordered = copy.map((act, idx) => ({ ...act, order: idx + 1 }));
    onChange({ ...scenario, acts: reordered });
  };

  const updateAct = (actId: string, patch: Partial<Act>) => {
    onChange({
      ...scenario,
      acts: sortedActs.map((a) => (a.id === actId ? { ...a, ...patch } : a))
    });
  };

  const renameActId = (oldId: string, newIdRaw: string) => {
    const newId = newIdRaw.trim();
    if (!newId || newId === oldId || scenario.acts.some((a) => a.id === newId)) {
      return;
    }
    onChange({
      ...scenario,
      acts: sortedActs.map((a) => (a.id === oldId ? { ...a, id: newId } : a)),
      evidence: scenario.evidence.map((ev) => ({
        ...ev,
        act_id: ev.act_id === oldId ? newId : ev.act_id,
        unlock_condition: ev.unlock_condition
          ? {
              ...ev.unlock_condition,
              min_act:
                ev.unlock_condition.min_act === oldId ? newId : ev.unlock_condition.min_act
            }
          : null
      })),
      suspects: scenario.suspects.map((s) => ({
        ...s,
        confrontations: s.confrontations.map((r) => ({
          ...r,
          min_act: r.min_act === oldId ? newId : r.min_act
        }))
      }))
    });
    onSelectAct(newId);
  };

  const toggleTriggerEvidence = (act: Act, evId: string) => {
    const current = act.trigger_evidence_ids ?? [];
    const next = current.includes(evId)
      ? current.filter((id) => id !== evId)
      : [...current, evId];
    updateAct(act.id, { trigger_evidence_ids: next });
  };

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <div className="row-between">
        <h3>Фазы расследования (Акты: {sortedActs.length})</h3>
        <div className="row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onChange(syncActEvidenceLists(scenario))}
          >
            <RefreshCw size={14} />
            Синхронизировать списки улик
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleAddAct}>
            <Plus size={15} />
            Добавить акт
          </button>
        </div>
      </div>

      {sortedActs.map((act, index) => {
        const highlighted = selectedActId === act.id;
        return (
          <div
            key={act.id}
            className="card stack"
            style={{
              borderColor: highlighted ? 'var(--accent)' : undefined,
              borderWidth: highlighted ? '2px' : undefined
            }}
          >
            <div className="row-between">
              <div className="row">
                <span className="badge badge-accent">Порядок: {act.order}</span>
                <strong>{act.id}</strong>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={index === 0}
                  onClick={() => handleMove(index, -1)}
                  title="Переместить выше"
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={index === sortedActs.length - 1}
                  onClick={() => handleMove(index, 1)}
                  title="Переместить ниже"
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={sortedActs.length <= 1}
                  onClick={() => handleDeleteAct(act.id)}
                >
                  <Trash2 size={14} />
                  Удалить
                </button>
              </div>
            </div>

            <div className="grid-3">
              <label className="field">
                <span className="field-label">ID акта</span>
                <input
                  type="text"
                  className="input mono"
                  defaultValue={act.id}
                  onBlur={(e) => renameActId(act.id, e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Название акта</span>
                <input
                  type="text"
                  className="input"
                  value={act.title}
                  onChange={(e) => updateAct(act.id, { title: e.target.value })}
                />
              </label>

              <label className="field">
                <span className="field-label">Реком. длительность (мин)</span>
                <input
                  type="number"
                  min={1}
                  max={300}
                  className="input mono"
                  value={act.recommended_duration_minutes ?? 15}
                  onChange={(e) =>
                    updateAct(act.id, {
                      recommended_duration_minutes: Math.max(
                        1,
                        Math.trunc(Number(e.target.value) || 15)
                      )
                    })
                  }
                />
              </label>
            </div>

            <div className="grid-2">
              <label className="field">
                <span className="field-label">Триггер перехода к следующему акту</span>
                <select
                  className="select"
                  value={act.trigger}
                  onChange={(e) =>
                    updateAct(act.id, { trigger: e.target.value as ActTrigger })
                  }
                >
                  <option value="manual_gm">Кнопка ведущего (manual_gm)</option>
                  <option value="timer">По таймеру этапа (timer)</option>
                  <option value="key_evidence">По ключевым уликам (key_evidence)</option>
                  <option value="manual_player">Кнопка игроков (manual_player)</option>
                </select>
              </label>

              <label className="field">
                <span className="field-label">Цель фазы (отображается команде)</span>
                <input
                  type="text"
                  className="input"
                  value={act.goal}
                  onChange={(e) => updateAct(act.id, { goal: e.target.value })}
                />
              </label>
            </div>

            {(() => {
              const bulletinObj =
                typeof act.authority_bulletin === 'string'
                  ? { title: '', message: act.authority_bulletin }
                  : act.authority_bulletin ?? { title: '', message: '' };
              return (
                <div className="card stack" style={{ background: 'var(--bg-elevated)', gap: '0.45rem' }}>
                  <span className="field-label">
                    Заготовленная официальная сводка этапа (опционально)
                  </span>
                  <input
                    type="text"
                    className="input"
                    value={bulletinObj.title ?? ''}
                    onChange={(e) => {
                      const nextTitle = e.target.value;
                      const nextMsg = bulletinObj.message;
                      updateAct(act.id, {
                        authority_bulletin:
                          nextTitle.trim() || nextMsg.trim()
                            ? { title: nextTitle, message: nextMsg }
                            : null
                      });
                    }}
                    placeholder="Заголовок сводки (опционально)"
                  />
                  <textarea
                    className="textarea"
                    style={{ minHeight: '72px' }}
                    value={bulletinObj.message}
                    onChange={(e) => {
                      const nextMsg = e.target.value;
                      const nextTitle = bulletinObj.title ?? '';
                      updateAct(act.id, {
                        authority_bulletin:
                          nextTitle.trim() || nextMsg.trim()
                            ? { title: nextTitle, message: nextMsg }
                            : null
                      });
                    }}
                    placeholder="Текст ориентировки/сводки, которую ведущий выведет команде при переходе к этому акту…"
                  />
                </div>
              );
            })()}

            {act.trigger === 'key_evidence' && (
              <div className="stack" style={{ gap: '0.35rem' }}>
                <span className="field-label">
                  Ключевые улики, открытие которых переключит на следующий акт:
                </span>
                <div className="row">
                  {scenario.evidence
                    .filter((ev) => {
                      const evAct = scenario.acts.find((a) => a.id === ev.act_id);
                      return evAct && evAct.order <= act.order;
                    })
                    .map((ev) => {
                      const selected = (act.trigger_evidence_ids ?? []).includes(ev.id);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                          onClick={() => toggleTriggerEvidence(act, ev.id)}
                        >
                          {ev.id} — {ev.title}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            <div className="row" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              <span>
                <strong>Открытые ({act.open_evidence.length}):</strong>{' '}
                {act.open_evidence.join(', ') || 'нет'}
              </span>
              <span>
                <strong>Скрытые ({act.locked_evidence.length}):</strong>{' '}
                {act.locked_evidence.join(', ') || 'нет'}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
