import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

const RADIAL_DURATION_MS = 880;
const FALLBACK_DURATION_MS = 700;
const THEME_KEY = 'for06-theme';

function readTheme() {
  try {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyThemeToDom(next) {
  const root = document.documentElement;
  root.setAttribute('data-theme', next);
  try {
    window.localStorage.setItem(THEME_KEY, next);
  } catch {
    // Ignore storage access errors
  }
}

let activeViewTransition = null;
let fallbackCleanupTimer = null;

export default function ThemeToggle({ className = '' }) {
  const [theme, setTheme] = useState(readTheme);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setTheme(readTheme());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  const isDark = theme === 'dark';

  const handleToggle = (e) => {
    const next = isDark ? 'light' : 'dark';
    const root = document.documentElement;
    const prefersReduced = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
    );

    if (prefersReduced) {
      applyThemeToDom(next);
      setTheme(next);
      return;
    }

    // Primary: View Transitions API radial reveal (880ms, clean skip on rapid re-click)
    if (typeof document.startViewTransition === 'function') {
      if (activeViewTransition) {
        try {
          activeViewTransition.skipTransition?.();
        } catch {
          // Ignore
        }
        activeViewTransition = null;
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      root.classList.add('is-radial-theme-switch');
      const transition = document.startViewTransition(() => {
        flushSync(() => {
          applyThemeToDom(next);
          setTheme(next);
        });
      });
      activeViewTransition = transition;

      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: RADIAL_DURATION_MS,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              pseudoElement: '::view-transition-new(root)',
            },
          );
        })
        .catch(() => {
          // Graceful no-op
        });

      transition.finished.finally(() => {
        if (activeViewTransition === transition) {
          activeViewTransition = null;
          root.classList.remove('is-radial-theme-switch');
        }
      });
      return;
    }

    // Graceful fallback: temporary class transition (650ms CSS, removed at 700ms)
    if (fallbackCleanupTimer) window.clearTimeout(fallbackCleanupTimer);
    root.classList.add('theme-transitioning');
    applyThemeToDom(next);
    setTheme(next);
    fallbackCleanupTimer = window.setTimeout(() => {
      root.classList.remove('theme-transitioning');
      fallbackCleanupTimer = null;
    }, FALLBACK_DURATION_MS);
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="Dark theme"
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={handleToggle}
      className={`theme-switch ${className}`.trim()}
    >
      <span className="theme-switch__knob">
        {/* Sun icon */}
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="theme-switch__icon"
          style={{
            opacity: isDark ? 0 : 1,
            transform: isDark ? 'rotate(90deg) scale(0.7)' : 'rotate(0deg) scale(1)',
          }}
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>

        {/* Moon icon */}
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="theme-switch__icon"
          style={{
            opacity: isDark ? 1 : 0,
            transform: isDark ? 'rotate(0deg) scale(1)' : 'rotate(-90deg) scale(0.7)',
          }}
        >
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      </span>
    </button>
  );
}
