import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck,
  Send,
  Sparkles,
  XCircle
} from 'lucide-react';
import type { PlayerViewState } from '../../types/session';
import { FinaleVerdictModal } from './FinaleVerdictModal';

export interface FinalePanelProps {
  playerView: PlayerViewState;
  readOnly?: boolean;
  suppressAutoVerdictModal?: boolean;
  onSubmitFinale: (payload: {
    selectedCulpritIds: string[];
    answers: Record<string, string>;
    attachedEvidenceIds: string[];
  }) => void;
  onToggleDebriefAllEvidence: (show: boolean) => void;
  onOpenEvidence: (evidenceId: string) => void;
}

export const FinalePanel: React.FC<FinalePanelProps> = ({
  playerView,
  readOnly = false,
  suppressAutoVerdictModal = false,
  onSubmitFinale,
  onToggleDebriefAllEvidence,
  onOpenEvidence
}) => {
  const [selectedCulpritIds, setSelectedCulpritIds] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [attachedEvidenceIds, setAttachedEvidenceIds] = useState<string[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [verdictDismissedSessionId, setVerdictDismissedSessionId] = useState<string | null>(null);
  const [verdictForcedOpen, setVerdictForcedOpen] = useState(false);

  const toggleCulprit = (id: string) => {
    if (playerView.supportsMultiCulprit) {
      setSelectedCulpritIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      );
    } else {
      setSelectedCulpritIds([id]);
    }
  };

  const toggleAttachment = (evId: string) => {
    setAttachedEvidenceIds((prev) =>
      prev.includes(evId) ? prev.filter((item) => item !== evId) : [...prev, evId]
    );
  };

  const isFormValid =
    selectedCulpritIds.length > 0 &&
    playerView.finaleQuestions.every((q) => (answers[q.id] ?? '').trim().length > 0);

  // Waiting state when reveal_solution_at_end is false
  if (playerView.status === 'submitted' && playerView.finaleSubmission) {
    const sub = playerView.finaleSubmission;
    const suspectNameById = new Map(playerView.suspects.map((s) => [s.id, s.name]));

    return (
      <div className="stack">
        <div
          className="card stack"
          style={{
            background: 'var(--warning-soft)',
            borderColor: 'var(--warning)'
          }}
        >
          <div className="row">
            <FileCheck size={22} />
            <h3>Рапорт передан на проверку ведущему</h3>
          </div>
          <p>
            Итоговая версия команды зафиксирована и таймер остановлен. Ведущий сверит ваши ответы и
            раскроет официальную развязку дела.
          </p>
        </div>

        <div className="card stack">
          <h4>Ваше отправленное обвинение</h4>
          <p>
            <strong>Обвиняемый:</strong>{' '}
            {sub.selectedCulpritIds
              .map((id) => `${suspectNameById.get(id) ?? id} (${id})`)
              .join(', ')}
            {playerView.liveValidation && (
              <span
                className={`badge ${
                  playerView.liveValidation.culpritMatch ? 'badge-success' : 'badge-danger'
                }`}
                style={{ marginLeft: '0.6rem' }}
              >
                {playerView.liveValidation.culpritMatch ? 'Совпадает' : 'Не совпадает'}
              </span>
            )}
          </p>

          {playerView.finaleQuestions.map((q) => (
            <div
              key={q.id}
              className="card"
              style={{ background: 'var(--bg-elevated)' }}
            >
              <strong>
                {q.id}. {q.question}
              </strong>
              <p style={{ marginTop: '0.35rem' }}>{sub.answers[q.id]}</p>
              {playerView.liveValidation &&
                playerView.liveValidation.questionMatches[q.id] !== null && (
                  <span
                    className={`badge ${
                      playerView.liveValidation.questionMatches[q.id]
                        ? 'badge-success'
                        : 'badge-warning'
                    }`}
                    style={{ marginTop: '0.4rem' }}
                  >
                    {playerView.liveValidation.questionMatches[q.id]
                      ? 'Ключевые факты затронуты'
                      : 'Требуется уточнение деталей'}
                  </span>
                )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Revealed Debrief View
  if (playerView.status === 'revealed' && playerView.debrief) {
    const debrief = playerView.debrief;
    const suspectNameById = new Map(playerView.suspects.map((s) => [s.id, s.name]));
    const showVerdictModal =
      verdictForcedOpen ||
      (!suppressAutoVerdictModal && verdictDismissedSessionId !== playerView.sessionId);
    const verdictBg = debrief.culpritMatch
      ? 'var(--success-soft)'
      : debrief.culpritPartialMatch
        ? 'var(--warning-soft)'
        : 'var(--warning-soft)';
    const verdictBorder = debrief.culpritMatch
      ? 'var(--success)'
      : debrief.culpritPartialMatch
        ? 'var(--warning)'
        : 'var(--danger)';

    return (
      <div className="stack" style={{ gap: '1.15rem' }}>
        {showVerdictModal && (
          <FinaleVerdictModal
            storageKey={playerView.storageKey}
            debrief={debrief}
            suspects={playerView.suspects}
            onProceedToDebrief={() => {
              setVerdictDismissedSessionId(playerView.sessionId);
              setVerdictForcedOpen(false);
            }}
          />
        )}

        <div
          className="card stack"
          style={{
            background: verdictBg,
            borderColor: verdictBorder
          }}
        >
          <div className="row-between" style={{ gap: '0.75rem' }}>
            <div className="row">
              {debrief.culpritMatch ? <Award size={24} /> : <AlertTriangle size={24} />}
              <div>
                <h3>
                  {debrief.culpritMatch
                    ? 'Вердикт точный: виновные установлены верно!'
                    : debrief.culpritPartialMatch
                      ? 'Частичное совпадение: установлена часть участников'
                      : 'Версия команды разошлась с официальным выводом'}
                </h3>
                <p style={{ fontSize: '0.9rem', marginTop: '0.2rem' }}>
                  <strong>Истинные виновные:</strong>{' '}
                  {debrief.culpritIds
                    .map((id) => `${suspectNameById.get(id) ?? id} (${id})`)
                    .join(', ')}
                </p>
                {debrief.selectedCulpritIds.length > 0 && (
                  <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                    <strong>Выбор команды:</strong>{' '}
                    {debrief.selectedCulpritIds
                      .map((id) => `${suspectNameById.get(id) ?? id} (${id})`)
                      .join(', ')}
                  </p>
                )}
              </div>
            </div>
            <div className="row" style={{ gap: '0.5rem' }}>
              <span
                className={`stamp ${
                  debrief.culpritMatch
                    ? 'badge-success'
                    : debrief.culpritPartialMatch
                      ? 'badge-warning'
                      : 'badge-danger'
                }`}
              >
                {debrief.culpritMatch
                  ? 'ДЕЛО РАСКРЫТО'
                  : debrief.culpritPartialMatch
                    ? 'ЧАСТИЧНОЕ РАСКРЫТИЕ'
                    : 'ОШИБКА ОБВИНЕНИЯ'}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setVerdictForcedOpen(true)}
              >
                <Sparkles size={14} />
                Экран вердикта
              </button>
            </div>
          </div>
        </div>

        <div className="card stack">
          <h3>Официальная развязка</h3>
          <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>{debrief.solutionKey}</p>
        </div>

        <div className="card stack">
          <h3>Сравнение ответов на вопросы финала</h3>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Вопрос</th>
                  <th>Ответ команды</th>
                  <th>Эталонный ответ</th>
                </tr>
              </thead>
              <tbody>
                {debrief.questions.map((q) => (
                  <tr key={q.id}>
                    <td>
                      <strong>{q.id}:</strong> {q.question}
                    </td>
                    <td>{q.teamAnswer || '—'}</td>
                    <td>{q.expectedAnswer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {debrief.proofChains.length > 0 && (
          <div className="card stack">
            <h3>Логические цепочки доказательств</h3>
            <div className="cards-grid">
              {debrief.proofChains.map((chain) => {
                const foundCount = chain.evidence.filter((e) => e.discovered).length;
                return (
                  <div
                    key={chain.id}
                    className="card stack"
                    style={{ background: 'var(--bg-elevated)', gap: '0.55rem' }}
                  >
                    <div className="row-between">
                      <strong>{chain.name}</strong>
                      <span className="badge">
                        {foundCount} / {chain.evidence.length}
                      </span>
                    </div>
                    <div className="stack" style={{ gap: '0.35rem' }}>
                      {chain.evidence.map((item) => (
                        <div key={item.id} className="row-between">
                          <span style={{ fontSize: '0.86rem' }}>
                            <strong>{item.id}</strong> — {item.title}
                          </span>
                          {item.discovered ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onOpenEvidence(item.id)}
                            >
                              <CheckCircle2 size={13} />
                              Найдена
                            </button>
                          ) : (
                            <span className="badge">
                              <XCircle size={12} />
                              Пропущена
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="card stack">
          <div className="row-between">
            <h3>Полный архив улик и заметок ведущего ({debrief.allEvidence.length})</h3>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onToggleDebriefAllEvidence(!playerView.debriefShowAllEvidence)}
            >
              {playerView.debriefShowAllEvidence ? <EyeOff size={15} /> : <Eye size={15} />}
              {playerView.debriefShowAllEvidence
                ? 'Скрыть полный архив'
                : 'Показать все материалы дела'}
            </button>
          </div>

          {playerView.debriefShowAllEvidence && (
            <div className="cards-grid">
              {debrief.allEvidence.map((ev) => (
                <div
                  key={ev.id}
                  className="card stack"
                  style={{ background: 'var(--bg-elevated)', gap: '0.45rem' }}
                >
                  <div className="row-between">
                    <div className="row">
                      <span className="badge badge-accent">{ev.id}</span>
                      <span className="badge">{ev.act_id}</span>
                    </div>
                    <span
                      className={`badge ${
                        ev.is_true_clue ? 'badge-success' : 'badge-warning'
                      }`}
                    >
                      {ev.is_true_clue ? 'Истинная улика' : 'Ложный след'}
                    </span>
                  </div>
                  <strong>{ev.title}</strong>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    Статус в партии: {ev.discovered ? 'Открыта командой' : 'Не была открыта'}
                  </span>
                  <p style={{ fontSize: '0.85rem' }}>{ev.content}</p>
                  {ev.gm_note && (
                    <p
                      style={{
                        fontSize: '0.82rem',
                        color: 'var(--text-secondary)',
                        borderTop: '1px dashed var(--border-subtle)',
                        paddingTop: '0.35rem'
                      }}
                    >
                      <strong>Заметка ведущего:</strong> {ev.gm_note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Active Finale Form
  if (readOnly) {
    return (
      <div className="card stack">
        <h3>Финальный рапорт команды</h3>
        <p style={{ color: 'var(--text-secondary)' }}>
          Обвинение и ответы на итоговые вопросы оформляются на основном экране штаба. После отправки и раскрытия итогов результат появится здесь автоматически.
        </p>
      </div>
    );
  }

  const accusableRaw = playerView.suspects.filter((s) => s.characterType !== 'witness');
  const accusableSuspects = accusableRaw.length > 0 ? accusableRaw : playerView.suspects;

  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <div className="card stack">
        <h3>1. Выбор виновных</h3>
        <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
          Отметьте одного или нескольких участников преступления (если команда считает, что действовали сообщники).
        </p>

        <div className="cards-grid">
          {accusableSuspects.map((s) => {
            const checked = selectedCulpritIds.includes(s.id);
            return (
              <label
                key={s.id}
                className="card row"
                style={{
                  cursor: 'pointer',
                  background: checked ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  borderColor: checked ? 'var(--accent)' : undefined
                }}
              >
                <input
                  type="checkbox"
                  name="culprit-choice"
                  checked={checked}
                  onChange={() => toggleCulprit(s.id)}
                />
                <div>
                  <span className="badge">{s.id}</span> <strong>{s.name}</strong>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {s.role}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      <div className="card stack">
        <h3>2. Ответы на ключевые вопросы расследования</h3>
        {playerView.finaleQuestions.map((q, idx) => (
          <label key={q.id} className="field">
            <span className="field-label">
              {idx + 1}. {q.question}
            </span>
            <textarea
              className="textarea"
              value={answers[q.id] ?? ''}
              onChange={(e) =>
                setAnswers((prev) => ({
                  ...prev,
                  [q.id]: e.target.value
                }))
              }
              placeholder="Изложите аргументированный ответ команды со ссылкой на факты..."
            />
          </label>
        ))}
      </div>

      <div className="card stack">
        <h3>3. Прикрепление опорных улик (опционально)</h3>
        <div className="row">
          {playerView.openEvidence.map((ev) => {
            const active = attachedEvidenceIds.includes(ev.id);
            return (
              <button
                key={ev.id}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                onClick={() => toggleAttachment(ev.id)}
              >
                {ev.id} — {ev.title}
              </button>
            );
          })}
        </div>
      </div>

      <div className="row-between">
        <span style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
          {isFormValid
            ? 'Все обязательные поля заполнены. Рапорт готов к отправке.'
            : 'Для сдачи рапорта выберите обвиняемого и ответьте на все вопросы.'}
        </span>

        <button
          type="button"
          className="btn btn-primary"
          disabled={!isFormValid}
          onClick={() => setConfirmOpen(true)}
        >
          <Send size={16} />
          Завершить расследование и сдать рапорт
        </button>
      </div>

      {confirmOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Подтверждение отправки">
          <div className="modal-panel modal-panel-sm">
            <div className="modal-header">
              <h3>Зафиксировать финальный рапорт?</h3>
            </div>
            <div className="modal-body stack">
              <p>
                После отправки таймер будет остановлен, а ответы зафиксируются без возможности
                редактирования.
              </p>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn" onClick={() => setConfirmOpen(false)}>
                  Вернуться к редактированию
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setConfirmOpen(false);
                    onSubmitFinale({
                      selectedCulpritIds,
                      answers,
                      attachedEvidenceIds
                    });
                  }}
                >
                  Подтвердить и сдать рапорт
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
