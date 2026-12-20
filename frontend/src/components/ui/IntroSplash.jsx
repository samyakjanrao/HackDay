import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';

/**
 * Scanner-wipe + curtain opening slide (~1.7s total).
 * Plays on EVERY load and reload (zero storage/cookies/flags).
 * Real app mounts underneath with `inert` until `onRevealStart` fires at 1100ms.
 */
export default function IntroSplash({ pendingAuth = false, onRevealStart, onDone }) {
  const [stage, setStage] = useState('init'); // 'init' | 'playing' | 'holding' | 'exiting' | 'done'
  const [reduced, setReduced] = useState(false);

  const pendingAuthRef = useRef(pendingAuth);
  const stageRef = useRef(stage);
  const exitStartedRef = useRef(false);
  const onRevealStartRef = useRef(onRevealStart);
  const onDoneRef = useRef(onDone);

  pendingAuthRef.current = pendingAuth;
  stageRef.current = stage;
  onRevealStartRef.current = onRevealStart;
  onDoneRef.current = onDone;

  // Allow skipping smoothly out of hold as soon as pendingAuth resolves
  const releaseHoldRef = useRef(null);
  useEffect(() => {
    if (!pendingAuth && releaseHoldRef.current) {
      const fn = releaseHoldRef.current;
      releaseHoldRef.current = null;
      fn();
    }
  }, [pendingAuth]);

  useEffect(() => {
    const isReduced = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
    );
    setReduced(isReduced);

    let cancelled = false;
    let started = false;
    const timers = [];

    const addTimer = (fn, ms) => {
      const id = window.setTimeout(fn, ms);
      timers.push(id);
      return id;
    };

    const startExit = () => {
      if (cancelled || exitStartedRef.current) return;
      exitStartedRef.current = true;
      releaseHoldRef.current = null;
      setStage('exiting');
      onRevealStartRef.current?.();

      const exitMs = isReduced ? 320 : 600;
      addTimer(() => {
        if (cancelled) return;
        setStage('done');
        onDoneRef.current?.();
      }, exitMs);
    };

    const runTimeline = () => {
      if (cancelled || started) return;
      started = true;

      // Next frame ensures CSS transitions run cleanly from initial state
      requestAnimationFrame(() => {
        if (cancelled || exitStartedRef.current) return;
        setStage('playing');
      });

      if (isReduced) {
        addTimer(startExit, 600);
        return;
      }

      // 1100ms poster moment -> exit, or hold up to 800ms if auth check still unresolved
      addTimer(() => {
        if (cancelled || exitStartedRef.current) return;
        if (pendingAuthRef.current) {
          setStage('holding');
          releaseHoldRef.current = () => {
            if (!cancelled && !exitStartedRef.current) startExit();
          };
          addTimer(startExit, 800);
        } else {
          startExit();
        }
      }, 1100);
    };

    // Wait for fonts.ready, capped at 250ms
    const capTimer = addTimer(runTimeline, 250);
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        window.clearTimeout(capTimer);
        runTimeline();
      }).catch(runTimeline);
    } else {
      window.clearTimeout(capTimer);
      runTimeline();
    }

    // Any click or Enter/Space/Escape skips straight to the exit phase
    const handleSkipKey = (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        startExit();
      }
    };
    const handleSkipPointer = () => {
      startExit();
    };

    window.addEventListener('keydown', handleSkipKey);
    window.addEventListener('pointerdown', handleSkipPointer);

    return () => {
      cancelled = true;
      releaseHoldRef.current = null;
      timers.forEach((id) => window.clearTimeout(id));
      window.removeEventListener('keydown', handleSkipKey);
      window.removeEventListener('pointerdown', handleSkipPointer);
    };
  }, []);

  if (stage === 'done') return null;

  return (
    <div
      role="presentation"
      className={clsx(
        'intro',
        reduced && 'is-reduced',
        stage === 'playing' && 'is-playing',
        stage === 'holding' && 'is-holding',
        stage === 'exiting' && 'is-exiting',
      )}
    >
      <div className="intro__bloom" />
      <div className="intro__stage">
        <div className="intro__word">
          <span className="intro__wipe">
            <span className="intro__wipe-in">
              FOR<i>06</i>
            </span>
          </span>
          <span className="intro__sweep" />
        </div>
        <p className="intro__sub">ForensicQuery</p>
        <p className="intro__tag">Ask your evidence.</p>
      </div>
    </div>
  );
}
