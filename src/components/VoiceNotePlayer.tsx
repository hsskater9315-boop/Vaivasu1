import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { Pause, Play } from 'lucide-react';

interface VoiceNotePlayerProps {
  src: string;
  durationMs?: number | null;
  variant?: 'own' | 'peer' | 'saved';
}

function formatSec(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const rounded = Math.floor(totalSeconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function VoiceNotePlayer({
  src,
  durationMs,
  variant = 'peer',
}: VoiceNotePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [metaDuration, setMetaDuration] = useState(0);
  const [error, setError] = useState(false);

  const fallbackSec = durationMs && durationMs > 0 ? durationMs / 1000 : 0;
  const effectiveDuration =
    Number.isFinite(metaDuration) && metaDuration > 0 ? metaDuration : fallbackSec;

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setMetaDuration(0);
    setError(false);
  }, [src]);

  async function togglePlay() {
    const el = audioRef.current;
    if (!el || error) return;
    if (playing) {
      el.pause();
      return;
    }
    try {
      await el.play();
    } catch {
      setError(true);
      setPlaying(false);
    }
  }

  function handleSeek(e: MouseEvent<HTMLDivElement>) {
    const el = audioRef.current;
    if (!el || effectiveDuration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const target = ratio * effectiveDuration;
    el.currentTime = target;
    setCurrentTime(target);
  }

  const progressPct =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  const isOwn = variant === 'own';

  return (
    <div
      className={`mt-1.5 flex items-center gap-2.5 rounded-xl px-2.5 py-2 min-w-[210px] max-w-[270px] ${
        isOwn
          ? 'bg-white/15 border border-white/20 text-white'
          : 'bg-slate-100/90 border border-slate-200 text-slate-900 dark:bg-slate-800/90 dark:border-slate-700 dark:text-slate-100'
      }`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setMetaDuration(d);
          }
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setMetaDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onError={() => {
          setError(true);
          setPlaying(false);
        }}
        className="hidden"
      />

      <button
        type="button"
        onClick={() => void togglePlay()}
        disabled={error}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
          isOwn
            ? 'bg-white text-slate-900 hover:bg-white/90 disabled:opacity-50'
            : 'bg-slate-900 text-[#FFEC1F] hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]'
        }`}
      >
        {playing ? (
          <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
        ) : (
          <Play className="h-3.5 w-3.5 fill-current ml-0.5" aria-hidden="true" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div
          role="slider"
          aria-label="Voice note progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={handleSeek}
          className={`relative h-2 w-full cursor-pointer overflow-hidden rounded-full ${
            isOwn ? 'bg-white/25' : 'bg-slate-300/80'
          }`}
        >
          <div
            className={`h-full rounded-full transition-[width] duration-100 ${
              isOwn ? 'bg-[#FFEC1F]' : 'bg-blue-600'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="mt-1 flex items-center justify-between font-mono text-[10px] opacity-80 tabular-nums">
          <span>{error ? 'Audio unavailable' : playing ? formatSec(currentTime) : 'Voice note'}</span>
          <span>{formatSec(effectiveDuration)}</span>
        </div>
      </div>
    </div>
  );
}
