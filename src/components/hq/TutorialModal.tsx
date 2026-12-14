import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  FolderSearch,
  GraduationCap,
  Users,
  X
} from 'lucide-react';

export interface TutorialModalProps {
  onClose: () => void;
}

interface TutorialStep {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  points: string[];
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: '1. Улики и «Доска связей»',
    subtitle: 'Материалы дела в «Архиве» и на виртуальной доске',
    icon: <FolderSearch size={20} />,
    points: [
      'Изучайте документы, фото, схемы и аудиозаписи в «Архиве» — любое изображение раскрывается во весь экран.',
      'На «Доске связей» перетаскивайте листы из «Стопки» на холст и соединяйте их цветными нитями.',
      'Для каждой улики можно выбрать один статус: «Важно», «Проверено» или «Ложный след».'
    ]
  },
  {
    title: '2. Досье, допросы и акты',
    subtitle: 'Подозреваемые и этапы расследования',
    icon: <Users size={20} />,
    points: [
      'Просматривайте портреты, мотивы и алиби фигурантов во вкладке «Досье и допросы».',
      'Задавайте вопросы и предъявляйте улики, когда расследование дойдёт до нужного акта.',
      'Переход в новый акт открывает дополнительные материалы и реакции подозреваемых.'
    ]
  },
  {
    title: '3. Финальный рапорт',
    subtitle: 'Подведение итогов расследования',
    icon: <FileCheck2 size={20} />,
    points: [
      'Когда версия готова, перейдите в «Финальный рапорт», выберите виновного и ответьте на вопросы.',
      'Прикрепите ключевые улики в подтверждение выводов перед отправкой.',
      'Вернуться к этой памятке можно кнопкой «Обучение» в верхней панели.'
    ]
  }
];

export const TutorialModal: React.FC<TutorialModalProps> = ({ onClose }) => {
  const [stepIndex, setStepIndex] = useState(0);
  const currentStep = TUTORIAL_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        setStepIndex((prev) => Math.min(TUTORIAL_STEPS.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Обучение работе со штабом расследования"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel" style={{ width: 'min(540px, 100%)' }}>
        <div className="modal-header" style={{ alignItems: 'center' }}>
          <div className="row" style={{ gap: '0.5rem' }}>
            <span className="badge badge-accent">
              <GraduationCap size={13} />
              Обучение
            </span>
            <span className="badge">
              Шаг {stepIndex + 1} из {TUTORIAL_STEPS.length}
            </span>
          </div>

          <div className="row" style={{ gap: '0.4rem' }}>
            <button type="button" className="btn btn-sm" onClick={onClose}>
              Пропустить
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
              aria-label="Закрыть обучение"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body stack" style={{ gap: '0.85rem' }}>
          <div className="row" style={{ gap: '0.7rem', alignItems: 'center' }}>
            <div
              className="card"
              style={{
                padding: '0.6rem',
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                borderColor: 'var(--accent)',
                flexShrink: 0
              }}
            >
              {currentStep.icon}
            </div>
            <div className="stack" style={{ gap: '0.15rem' }}>
              <h3 style={{ margin: 0 }}>{currentStep.title}</h3>
              <p className="muted" style={{ fontSize: '0.86rem', margin: 0 }}>
                {currentStep.subtitle}
              </p>
            </div>
          </div>

          <div className="card stack" style={{ background: 'var(--bg-elevated)', gap: '0.5rem' }}>
            {currentStep.points.map((pt, idx) => (
              <div
                key={idx}
                className="row"
                style={{ alignItems: 'flex-start', gap: '0.5rem', flexWrap: 'nowrap' }}
              >
                <span className="badge badge-accent" style={{ marginTop: '0.1rem' }}>
                  {idx + 1}
                </span>
                <p style={{ lineHeight: 1.48, margin: 0, fontSize: '0.92rem' }}>{pt}</p>
              </div>
            ))}
          </div>

          <div
            className="row-between"
            style={{ paddingTop: '0.45rem', borderTop: '1px solid var(--border-subtle)' }}
          >
            <div className="tutorial-dots" role="tablist" aria-label="Шаги обучения">
              {TUTORIAL_STEPS.map((st, idx) => (
                <button
                  key={st.title}
                  type="button"
                  role="tab"
                  aria-selected={idx === stepIndex}
                  aria-label={`Перейти к шагу ${idx + 1}`}
                  className={`tutorial-dot ${idx === stepIndex ? 'active' : ''}`}
                  onClick={() => setStepIndex(idx)}
                />
              ))}
            </div>

            <div className="row" style={{ gap: '0.45rem' }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={isFirst}
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              >
                <ChevronLeft size={15} />
                Назад
              </button>
              {isLast ? (
                <button type="button" className="btn btn-primary" onClick={onClose}>
                  Начать
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    setStepIndex((prev) => Math.min(TUTORIAL_STEPS.length - 1, prev + 1))
                  }
                >
                  Далее
                  <ChevronRight size={15} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
