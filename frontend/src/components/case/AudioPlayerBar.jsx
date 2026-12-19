import { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Square, Loader2, Volume2, AlertCircle, Check } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../../state/AuthContext.jsx';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
const SPEED_SYNC_EVENT = 'fq:audio-speed-change';

function getSpeedStorageKey(userId) {
  return userId ? `fq:audioSpeed:${userId}` : null;
}

function readStoredSpeed(userId) {
  const key = getSpeedStorageKey(userId);
  if (!key) return 1;
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = Number(raw);
    if (SPEED_OPTIONS.includes(parsed)) return parsed;
  } catch {
    // Ignore storage errors
  }
  return 1;
}

function writeStoredSpeed(userId, nextSpeed) {
  const key = getSpeedStorageKey(userId);
  if (key) {
    try {
      window.localStorage.setItem(key, String(nextSpeed));
    } catch {
      // Ignore storage errors
    }
  }
  window.dispatchEvent(new CustomEvent(SPEED_SYNC_EVENT, { detail: nextSpeed }));
}

function formatSpeed(speed) {
  return `${speed}x`;
}

function formatSeconds(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function applyPlaybackSpeed(audioEl, speed) {
  if (!audioEl) return;
  audioEl.playbackRate = speed;
  if ('preservesPitch' in audioEl) audioEl.preservesPitch = true;
  if ('mozPreservesPitch' in audioEl) audioEl.mozPreservesPitch = true;
  if ('webkitPreservesPitch' in audioEl) audioEl.webkitPreservesPitch = true;
}

export default function AudioPlayerBar({
  audioState,
  onRetry,
  className,
}) {
  const { user } = useAuth();
  const userId = user?.id || null;
  const speedStorageKey = getSpeedStorageKey(userId);

  const audioRef = useRef(null);
  const speedMenuRef = useRef(null);
  const autoPlayedUrlRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(() => readStoredSpeed(userId));
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);

  const url = audioState?.url || null;
  const status = audioState?.status || null;
  const shouldAutoPlay = Boolean(audioState?.autoPlay);

  // Sync speed changes across all audio players and tabs
  useEffect(() => {
    const onCustomSync = (e) => {
      if (SPEED_OPTIONS.includes(e.detail)) setSpeed(e.detail);
    };
    const onStorageSync = (e) => {
      if (speedStorageKey && e.key === speedStorageKey) {
        const parsed = Number(e.newValue);
        if (SPEED_OPTIONS.includes(parsed)) setSpeed(parsed);
      }
    };
    window.addEventListener(SPEED_SYNC_EVENT, onCustomSync);
    window.addEventListener('storage', onStorageSync);
    return () => {
      window.removeEventListener(SPEED_SYNC_EVENT, onCustomSync);
      window.removeEventListener('storage', onStorageSync);
    };
  }, [speedStorageKey]);

  // Close speed menu on outside click or Escape
  useEffect(() => {
    if (!speedMenuOpen) return undefined;
    const handleClickOutside = (e) => {
      if (speedMenuRef.current && !speedMenuRef.current.contains(e.target)) {
        setSpeedMenuOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setSpeedMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [speedMenuOpen]);

  // Apply speed immediately whenever speed or audio src changes
  useEffect(() => {
    applyPlaybackSpeed(audioRef.current, speed);
  }, [speed, url]);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [url]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !url || status !== 'ready' || !shouldAutoPlay) return;
    if (autoPlayedUrlRef.current === url) return;
    autoPlayedUrlRef.current = url;
    applyPlaybackSpeed(el, speed);
    el.play().catch(() => {
      // Browser autoplay policy blocked playback; user can press Play manually.
    });
  }, [url, status, shouldAutoPlay, speed]);

  // Ensure audio stops cleanly on unmount
  useEffect(() => {
    return () => {
      const el = audioRef.current;
      if (el) {
        try {
          el.pause();
        } catch {
          // Ignore pause error
        }
      }
    };
  }, []);

  if (!audioState || !status) return null;

  if (status === 'loading') {
    return (
      <div
        aria-live="polite"
        className={clsx(
          'mt-3 inline-flex items-center gap-2 rounded-[10px] border border-hairline bg-sunken px-3 py-1.5 text-[12px] text-ink-500',
          className,
        )}
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
        <span>Generating audio…</span>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div
        role="status"
        className={clsx(
          'mt-3 flex flex-wrap items-center gap-2 rounded-[10px] border border-hairline bg-sunken px-3 py-1.5 text-[12px] text-ink-700',
          className,
        )}
      >
        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-danger" />
        <span className="min-w-0">
          Audio unavailable{audioState.error ? `: ${audioState.error}` : '.'}
        </span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="font-medium text-accent hover:text-accent-hover cursor-pointer"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      applyPlaybackSpeed(el, speed);
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleReplay = () => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setCurrentTime(0);
    applyPlaybackSpeed(el, speed);
    el.play().catch(() => {});
  };

  const handleStop = () => {
    const el = audioRef.current;
    if (!el) return;
    el.pause();
    el.currentTime = 0;
    setCurrentTime(0);
    setIsPlaying(false);
  };

  const handleSelectSpeed = (nextSpeed) => {
    setSpeed(nextSpeed);
    writeStoredSpeed(userId, nextSpeed);
    applyPlaybackSpeed(audioRef.current, nextSpeed);
    setSpeedMenuOpen(false);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className={clsx(
        'mt-3 flex max-w-[480px] items-center gap-2 rounded-[10px] border border-hairline bg-sunken px-2.5 py-1.5',
        className,
      )}
    >
      <audio
        ref={audioRef}
        src={url || undefined}
        preload="metadata"
        onPlay={(e) => {
          applyPlaybackSpeed(e.currentTarget, speed);
          setIsPlaying(true);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          applyPlaybackSpeed(e.currentTarget, speed);
          setDuration(e.currentTarget.duration);
        }}
      />

      {/* Play / Pause */}
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Pause answer audio' : 'Play answer audio'}
        title={isPlaying ? 'Pause' : 'Play'}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-hairline bg-surface text-ink-900 transition-colors hover:border-hairline-strong hover:bg-accent-soft hover:text-accent cursor-pointer"
      >
        {isPlaying ? (
          <Pause className="h-3.5 w-3.5" />
        ) : (
          <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />
        )}
      </button>

      {/* Replay */}
      <button
        type="button"
        onClick={handleReplay}
        aria-label="Replay answer audio"
        title="Replay"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-ink-500 transition-colors hover:bg-surface hover:text-ink-900 cursor-pointer"
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </button>

      {/* Stop */}
      <button
        type="button"
        onClick={handleStop}
        aria-label="Stop answer audio"
        title="Stop"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-ink-500 transition-colors hover:bg-surface hover:text-ink-900 cursor-pointer"
      >
        <Square className="h-3 w-3" />
      </button>

      {/* Quiet Progress Track + Time Readout */}
      <div className="mx-1 flex min-w-0 flex-1 items-center gap-2">
        <div
          aria-hidden="true"
          className="h-[3px] flex-1 overflow-hidden rounded-full bg-hairline-strong/80"
        >
          <div
            style={{ width: `${progressPct}%` }}
            className="h-full rounded-full bg-accent transition-[width] duration-100"
          />
        </div>
        <span className="shrink-0 font-mono text-[10.5px] text-ink-500 tabular-nums">
          {formatSeconds(currentTime)}
          {duration > 0 ? ` / ${formatSeconds(duration)}` : ''}
        </span>
      </div>

      {/* Compact Playback Speed Control */}
      <div ref={speedMenuRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setSpeedMenuOpen((prev) => !prev)}
          aria-label="Playback speed"
          aria-haspopup="menu"
          aria-expanded={speedMenuOpen}
          title={`Playback speed (${formatSpeed(speed)})`}
          className="rounded-md border border-hairline bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-ink-700 transition-colors hover:bg-sunken cursor-pointer tabular-nums"
        >
          {formatSpeed(speed)}
        </button>

        {speedMenuOpen && (
          <div
            role="menu"
            aria-label="Playback speed options"
            style={{
              boxShadow: '0 8px 30px rgba(20,23,31,.08), 0 1px 2px rgba(20,23,31,.04)',
            }}
            className="animate-rise-in absolute right-0 bottom-full z-30 mb-1.5 min-w-[84px] rounded-[8px] border border-hairline bg-surface p-1"
          >
            {SPEED_OPTIONS.map((opt) => {
              const selected = opt === speed;
              return (
                <button
                  key={opt}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => handleSelectSpeed(opt)}
                  className={clsx(
                    'flex w-full items-center justify-between gap-2 rounded-[6px] px-2 py-1 font-mono text-[11.5px] transition-colors cursor-pointer tabular-nums',
                    selected
                      ? 'bg-accent-soft font-semibold text-accent'
                      : 'text-ink-700 hover:bg-sunken hover:text-ink-900',
                  )}
                >
                  <span>{formatSpeed(opt)}</span>
                  {selected && <Check className="h-3 w-3 text-accent" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <Volume2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-400" />
    </div>
  );
}
