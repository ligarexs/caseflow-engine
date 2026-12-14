import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw, RotateCw, Volume2 } from 'lucide-react';
import { useAssetUrl } from '../../hooks/useAssetUrl';
import type { PlayerEvidence } from '../../types/session';
import { MediaPlaceholder } from '../common/MediaPlaceholder';

export interface AudioViewerProps {
  storageKey: string;
  evidence: PlayerEvidence;
  mobileHint?: boolean;
}

const SPEEDS = [0.75, 1, 1.25, 1.5] as const;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

type TranscriptToken =
  | { kind: 'text'; text: string }
  | { kind: 'timecode'; label: string; seconds: number };

function parseTranscriptTokens(text: string): TranscriptToken[] {
  const regex = /\[\s*(\d{1,3}):(\d{2})\s*\]/g;
  const tokens: TranscriptToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', text: text.slice(lastIndex, match.index) });
    }
    const minutes = Number(match[1]);
    const seconds = Number(match[2]);
    tokens.push({
      kind: 'timecode',
      label: match[0],
      seconds: minutes * 60 + seconds
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: 'text', text: text.slice(lastIndex) });
  }
  return tokens;
}

export const AudioViewer: React.FC<AudioViewerProps> = ({
  storageKey,
  evidence,
  mobileHint = false
}) => {
  const { url } = useAssetUrl(storageKey, evidence.media_src);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [transcriptOpen, setTranscriptOpen] = useState(true);

  const tokens = useMemo(() => parseTranscriptTokens(evidence.content), [evidence.content]);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [url]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !url) return;
    if (audio.paused) {
      void audio.play();
    } else {
      audio.pause();
    }
  };

  const seekTo = (targetSeconds: number) => {
    const audio = audioRef.current;
    if (!audio || !url) return;
    const clamped = Math.max(0, duration > 0 ? Math.min(duration, targetSeconds) : targetSeconds);
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const handleSpeed = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  };

  return (
    <div className="stack">
      {mobileHint && (
        <div
          className="card"
          style={{
            background: 'var(--warning-soft)',
            borderColor: 'var(--warning)',
            padding: '0.6rem 0.85rem',
            fontSize: '0.84rem'
          }}
        >
          Воспроизведение звука синхронно на общем экране/ТВ. На телефоне рекомендуется читать стенограмму ниже или использовать наушники.
        </div>
      )}

      {url ? (
        <div className="card" style={{ background: 'var(--bg-elevated)' }}>
          <audio
            ref={audioRef}
            src={url}
            preload={mobileHint ? 'none' : 'metadata'}
            onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime ?? 0)}
            onLoadedMetadata={() => {
              const audio = audioRef.current;
              if (!audio) return;
              setDuration(audio.duration || 0);
              audio.playbackRate = speed;
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
          />

          <div className="stack" style={{ gap: '0.7rem' }}>
            <div className="row-between">
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={togglePlay}>
                  {playing ? <Pause size={16} /> : <Play size={16} />}
                  {playing ? 'Пауза' : 'Воспроизвести'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => seekTo(currentTime - 10)}
                >
                  <RotateCcw size={14} />
                  -10 с
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => seekTo(currentTime + 10)}
                >
                  <RotateCw size={14} />
                  +10 с
                </button>
              </div>

              <div className="row">
                <Volume2 size={16} />
                <span className="mono" style={{ fontWeight: 700 }}>
                  {formatClock(currentTime)} / {formatClock(duration)}
                </span>
                <div className="row" style={{ gap: '0.25rem' }}>
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`btn btn-sm ${speed === s ? 'btn-primary' : ''}`}
                      onClick={() => handleSpeed(s)}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <input
              type="range"
              aria-label="Позиция аудиозаписи"
              min={0}
              max={duration || 100}
              step={0.1}
              value={Math.min(currentTime, duration || 100)}
              onChange={(e) => seekTo(Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </div>
        </div>
      ) : (
        <div className="card" style={{ background: 'var(--bg-elevated)' }}>
          <MediaPlaceholder
            kind="audio"
            label="Локальный аудиофайл не приложен — доступна текстовая стенограмма"
          />
        </div>
      )}

      <div className="card" style={{ background: 'var(--bg-elevated)' }}>
        <div className="row-between" style={{ marginBottom: transcriptOpen ? '0.65rem' : 0 }}>
          <h4>Расшифровка аудиозаписи (стенограмма)</h4>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setTranscriptOpen((prev) => !prev)}
          >
            {transcriptOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            {transcriptOpen ? 'Свернуть' : 'Развернуть'}
          </button>
        </div>

        {transcriptOpen && (
          <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, maxHeight: '38vh', overflowY: 'auto' }}>
            {tokens.map((token, idx) =>
              token.kind === 'timecode' ? (
                <button
                  key={idx}
                  type="button"
                  className="btn btn-sm"
                  disabled={!url}
                  onClick={() => {
                    seekTo(token.seconds);
                    if (audioRef.current?.paused) {
                      void audioRef.current.play();
                    }
                  }}
                  title={
                    url
                      ? `Перемотать к ${token.label}`
                      : 'Для перемотки требуется приложенный аудиофайл'
                  }
                  style={{
                    padding: '0.1rem 0.4rem',
                    margin: '0 0.2rem',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.82rem'
                  }}
                >
                  {token.label}
                </button>
              ) : (
                <React.Fragment key={idx}>{token.text}</React.Fragment>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
};
