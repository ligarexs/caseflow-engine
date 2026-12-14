import React, { useEffect } from 'react';
import { Award, AlertTriangle, ArrowRight, FileCheck2, X } from 'lucide-react';
import { useAssetUrl } from '../../hooks/useAssetUrl';
import type { PlayerDebrief, PlayerSuspect } from '../../types/session';

export interface FinaleVerdictModalProps {
  storageKey: string;
  debrief: PlayerDebrief;
  suspects: PlayerSuspect[];
  onProceedToDebrief: () => void;
}

export const FinaleVerdictModal: React.FC<FinaleVerdictModalProps> = ({
  storageKey,
  debrief,
  suspects,
  onProceedToDebrief
}) => {
  const { url: finaleImageUrl } = useAssetUrl(storageKey, debrief.finaleImageSrc);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onProceedToDebrief();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onProceedToDebrief]);

  const nameMap = new Map(suspects.map((s) => [s.id, s.name]));
  const formatList = (ids: string[]) =>
    ids.length > 0
      ? ids.map((id) => `${nameMap.get(id) ?? id} (${id})`).join(', ')
      : 'Не выбрано';

  const verdictTone = debrief.culpritMatch
    ? 'success'
    : debrief.culpritPartialMatch
      ? 'warning'
      : 'danger';

  const stampLabel = debrief.culpritMatch
    ? 'ДЕЛО РАСКРЫТО'
    : debrief.culpritPartialMatch
      ? 'ЧАСТИЧНОЕ РАСКРЫТИЕ'
      : 'ДЕЛО НЕ РАСКРЫТО';

  const headline = debrief.culpritMatch
    ? 'Вердикт команды подтверждён!'
    : debrief.culpritPartialMatch
      ? 'Установлена часть участников преступления'
      : 'Версия команды разошлась с официальным итогом';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Итоговый вердикт расследования"
      onClick={(e) => {
        if (e.target === e.currentTarget) onProceedToDebrief();
      }}
    >
      <div className="modal-panel verdict-modal-panel">
        <div className="modal-header">
          <div className="row" style={{ gap: '0.5rem' }}>
            {debrief.culpritMatch ? <Award size={20} /> : <AlertTriangle size={20} />}
            <h3 style={{ margin: 0 }}>Официальный вердикт по делу</h3>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onProceedToDebrief}
            aria-label="Закрыть окно вердикта"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body stack" style={{ gap: '1.1rem' }}>
          <div className={`verdict-hero ${finaleImageUrl ? 'with-image' : ''}`}>
            {finaleImageUrl && (
              <div className="verdict-image-frame">
                <img src={finaleImageUrl} alt="Иллюстрация развязки дела" />
              </div>
            )}

            <div className={`verdict-stamp-card tone-${verdictTone}`}>
              <div className={`verdict-stamp-animated tone-${verdictTone}`}>
                {stampLabel}
              </div>
              <h2 style={{ margin: 0 }}>{headline}</h2>
              <div className="stack" style={{ gap: '0.25rem', fontSize: '0.94rem' }}>
                <div>
                  <strong>Истинные виновные:</strong> {formatList(debrief.culpritIds)}
                </div>
                {debrief.selectedCulpritIds.length > 0 && (
                  <div className="muted">
                    <strong>Выбор команды:</strong> {formatList(debrief.selectedCulpritIds)}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div
            className="card stack"
            style={{
              background: 'var(--bg-elevated)',
              gap: '0.45rem',
              padding: '1.1rem 1.25rem'
            }}
          >
            <div className="row" style={{ gap: '0.4rem' }}>
              <FileCheck2 size={17} />
              <h4 style={{ margin: 0 }}>Заключительная история и развязка</h4>
            </div>
            <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.72, fontSize: '1rem', margin: 0 }}>
              {debrief.solutionKey}
            </p>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onProceedToDebrief}
            >
              Перейти к разбору и сравнению ответов
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
