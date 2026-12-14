import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Monitor,
  Smartphone,
  ShieldCheck,
  Wifi,
  X
} from 'lucide-react';
import { checkLanHealth, type LanAddressOption } from '../../engine/lanClient';
import { buildHashUrl } from '../../hooks/useHashRoute';
import type { LanPresence } from '../../types/session';
import { QrCodeSvg } from '../common/QrCodeSvg';

export interface LanShareModalProps {
  roomId: string;
  soloMode: boolean;
  presence: LanPresence;
  onClose: () => void;
  onStopSharing: () => void;
}

function copyTextFallback(text: string): boolean {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

type ShareStep = 'tv' | 'gm' | 'players';

const STEP_LABELS: Record<ShareStep, string> = {
  tv: 'Экран ТВ',
  gm: 'Ведущий (GM)',
  players: 'Игроки'
};

export const LanShareModal: React.FC<LanShareModalProps> = ({
  roomId,
  soloMode,
  presence,
  onClose,
  onStopSharing
}) => {
  const [addresses, setAddresses] = useState<LanAddressOption[]>([]);
  const [serverPort, setServerPort] = useState<number>(() =>
    window.location.port ? Number(window.location.port) : 3000
  );
  const [selectedOrigin, setSelectedOrigin] = useState<string>(() => window.location.origin);
  const [copiedRole, setCopiedRole] = useState<string | null>(null);

  const steps: ShareStep[] = soloMode ? ['tv', 'players'] : ['tv', 'gm', 'players'];
  const [stepIndex, setStepIndex] = useState(0);
  const safeStepIndex = Math.min(stepIndex, steps.length - 1);
  const activeStep = steps[safeStepIndex];

  useEffect(() => {
    let active = true;
    const fallbackPort = window.location.port ? Number(window.location.port) : 3000;
    void checkLanHealth().then((health) => {
      if (!active || !health.available) return;
      const port = health.port ?? fallbackPort;
      setServerPort(port);
      setAddresses(health.addresses);
      const isLocalHost = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname);
      if (isLocalHost && health.addresses.length > 0) {
        setSelectedOrigin(`http://${health.addresses[0].address}:${port}`);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const isLocalSelected = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(
    selectedOrigin
  );

  const playerUrl = `${selectedOrigin}/${buildHashUrl({ page: 'lan-player', roomId })}`;
  const gmUrl = `${selectedOrigin}/${buildHashUrl({ page: 'lan-gm', roomId })}`;
  const tvUrl = `${selectedOrigin}/${buildHashUrl({ page: 'lan-tv', roomId })}`;
  const tvOpenUrl = `${window.location.origin}/${buildHashUrl({ page: 'lan-tv', roomId })}`;

  const handleCopy = async (roleKey: string, text: string) => {
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      copied = copyTextFallback(text);
    }
    if (copied) {
      setCopiedRole(roleKey);
      window.setTimeout(() => setCopiedRole(null), 1800);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Доступ по локальному Wi-Fi и QR-коды"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel" style={{ width: 'min(660px, 100%)' }}>
        <div className="modal-header" style={{ alignItems: 'center' }}>
          <div className="row" style={{ gap: '0.55rem' }}>
            <span className="badge badge-accent">
              <Wifi size={14} />
              Комната {roomId}
            </span>
            <h3 style={{ margin: 0 }}>Подключение устройств по Wi-Fi</h3>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Закрыть окно Wi-Fi">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body stack" style={{ gap: '0.9rem' }}>
          <div className="card row-between" style={{ background: 'var(--bg-elevated)', gap: '0.6rem' }}>
            <div className="row" style={{ gap: '0.4rem' }}>
              <span className="badge">Штаб: {presence.host}</span>
              <span className="badge">ТВ: {presence.tv}</span>
              {!soloMode && <span className="badge">GM: {presence.gm}</span>}
              <span className="badge badge-success">Игроки: {presence.players}</span>
            </div>

            <label className="row" style={{ gap: '0.4rem' }}>
              <span className="field-label" style={{ margin: 0 }}>
                Адрес в сети:
              </span>
              <select
                aria-label="Сетевой адрес ноутбука"
                className="select"
                style={{ width: 'auto', minWidth: 210 }}
                value={selectedOrigin}
                onChange={(e) => setSelectedOrigin(e.target.value)}
              >
                {addresses.map((item) => {
                  const origin = `http://${item.address}:${serverPort}`;
                  return (
                    <option key={origin} value={origin}>
                      {item.name} — {item.address}:{serverPort}
                    </option>
                  );
                })}
                {!addresses.some((a) => `http://${a.address}:${serverPort}` === window.location.origin) && (
                  <option value={window.location.origin}>{window.location.origin}</option>
                )}
              </select>
            </label>
          </div>

          <div className="lan-stepper" role="tablist" aria-label="Этапы подключения устройств">
            {steps.map((step, idx) => {
              const isActive = idx === safeStepIndex;
              const isDone = idx < safeStepIndex;
              return (
                <button
                  key={step}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`lan-step-pill ${isActive ? 'active' : isDone ? 'done' : ''}`}
                  onClick={() => setStepIndex(idx)}
                >
                  {isDone ? <Check size={13} /> : <span>{idx + 1}.</span>}
                  <span>{STEP_LABELS[step]}</span>
                </button>
              );
            })}
          </div>

          {isLocalSelected && activeStep !== 'tv' && (
            <div
              className="card"
              style={{
                background: 'var(--warning-soft)',
                borderColor: 'var(--warning)',
                padding: '0.65rem 0.85rem',
                fontSize: '0.84rem'
              }}
            >
              Выбран локальный адрес <code>localhost</code>. Для сканирования с телефонов выберите в списке выше IP-адрес вашей сети Wi-Fi (например, <code>192.168.x.x</code>).
            </div>
          )}

          {activeStep === 'tv' && (
            <div className="qr-step-card stack">
              <div className="row" style={{ gap: '0.45rem' }}>
                <Monitor size={18} />
                <strong style={{ fontSize: '1.05rem' }}>Шаг 1. Главный экран команды и ТВ</strong>
              </div>

              <div
                className="card"
                style={{
                  background: 'var(--bg-surface)',
                  width: '100%',
                  textAlign: 'left',
                  padding: '0.75rem 0.9rem',
                  fontSize: '0.88rem'
                }}
              >
                Это окно (где вы загрузили архив дела) автоматически является{' '}
                <strong>главным экраном команды</strong> («Штаб расследования»). Если вы выводите
                его на ТВ по кабелю или дублированию экрана, открывать отдельную вкладку не обязательно.
              </div>

              <a
                className="btn btn-primary"
                href={tvOpenUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={15} />
                Открыть экран ТВ в новой вкладке
              </a>

              <div className="row" style={{ width: '100%', gap: '0.4rem' }}>
                <input
                  type="text"
                  readOnly
                  aria-label="Ссылка на экран ТВ"
                  className="input mono"
                  style={{ fontSize: '0.76rem', flex: '1 1 240px' }}
                  value={tvUrl}
                  onFocus={(e) => e.target.select()}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleCopy('tv', tvUrl)}
                >
                  {copiedRole === 'tv' ? <Check size={13} /> : <Copy size={13} />}
                  {copiedRole === 'tv' ? 'Скопировано' : 'Копировать ссылку'}
                </button>
              </div>

              <span className="badge">
                {presence.tv > 0
                  ? `Подключено экранов ТВ: ${presence.tv}`
                  : 'Отдельная вкладка не обязательна, если этот экран транслируется на ТВ'}
              </span>

              <div className="row-between" style={{ width: '100%', paddingTop: '0.35rem' }}>
                <span className="muted" style={{ fontSize: '0.82rem' }}>
                  Шаг {safeStepIndex + 1} из {steps.length}
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setStepIndex(safeStepIndex + 1)}
                >
                  {soloMode ? 'Далее: Игроки' : 'Далее: Ведущий (GM)'}
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {activeStep === 'gm' && !soloMode && (
            <div className="qr-step-card stack">
              <div className="row" style={{ gap: '0.45rem' }}>
                <ShieldCheck size={18} />
                <strong style={{ fontSize: '1.05rem' }}>Шаг 2. Телефон ведущего (GM)</strong>
              </div>

              <p className="muted" style={{ fontSize: '0.86rem', margin: 0 }}>
                Отсканируйте QR-код на телефоне ведущего, прежде чем показывать QR-код игрокам.
                Вход в пульт выполняется по PIN-коду, заданному при запуске партии.
              </p>

              <QrCodeSvg value={gmUrl} size={228} label="QR-код для ведущего" />

              <input
                type="text"
                readOnly
                aria-label="Ссылка пульта ведущего"
                className="input mono"
                style={{ fontSize: '0.76rem' }}
                value={gmUrl}
                onFocus={(e) => e.target.select()}
              />

              <div className="row">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleCopy('gm', gmUrl)}
                >
                  {copiedRole === 'gm' ? <Check size={13} /> : <Copy size={13} />}
                  {copiedRole === 'gm' ? 'Скопировано' : 'Копировать'}
                </button>
                <a className="btn btn-sm" href={gmUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={13} />
                  Открыть
                </a>
              </div>

              <span className={`badge ${presence.gm > 0 ? 'badge-success' : ''}`}>
                {presence.gm > 0 ? 'Ведущий подключён' : 'Ожидание подключения ведущего…'}
              </span>

              <div className="row-between" style={{ width: '100%', paddingTop: '0.35rem' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setStepIndex(Math.max(0, safeStepIndex - 1))}
                >
                  <ArrowLeft size={15} />
                  Назад
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setStepIndex(safeStepIndex + 1)}
                >
                  Подтвердить — далее к игрокам
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {activeStep === 'players' && (
            <div className="qr-step-card stack">
              <div className="row" style={{ gap: '0.45rem' }}>
                <Smartphone size={18} />
                <strong style={{ fontSize: '1.05rem' }}>
                  Шаг {safeStepIndex + 1}. Телефоны игроков
                </strong>
              </div>

              <p className="muted" style={{ fontSize: '0.86rem', margin: 0 }}>
                После сканирования игроки увидят вводную историю дела без кнопки старта. Как только{' '}
                {soloMode ? 'на этом экране' : 'ведущий'} нажмёт «Старт партии», улики откроются
                у всех одновременно.
              </p>

              <QrCodeSvg value={playerUrl} size={228} label="QR-код для игроков" />

              <input
                type="text"
                readOnly
                aria-label="Ссылка для игроков"
                className="input mono"
                style={{ fontSize: '0.76rem' }}
                value={playerUrl}
                onFocus={(e) => e.target.select()}
              />

              <div className="row">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleCopy('player', playerUrl)}
                >
                  {copiedRole === 'player' ? <Check size={13} /> : <Copy size={13} />}
                  {copiedRole === 'player' ? 'Скопировано' : 'Копировать'}
                </button>
                <a className="btn btn-sm" href={playerUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={13} />
                  Открыть
                </a>
              </div>

              <span className={`badge ${presence.players > 0 ? 'badge-success' : ''}`}>
                Подключено игроков: {presence.players}
              </span>

              <div className="row-between" style={{ width: '100%', paddingTop: '0.35rem' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setStepIndex(Math.max(0, safeStepIndex - 1))}
                >
                  <ArrowLeft size={15} />
                  Назад
                </button>
                <button type="button" className="btn btn-primary" onClick={onClose}>
                  <Check size={15} />
                  Готово — к экрану команды
                </button>
              </div>
            </div>
          )}

          <div
            className="row-between"
            style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--border-subtle)' }}
          >
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              Прогресс сохраняется локально в браузере, даже если завершить Wi-Fi доступ.
            </span>
            <button type="button" className="btn btn-sm btn-danger" onClick={onStopSharing}>
              Завершить LAN-доступ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
