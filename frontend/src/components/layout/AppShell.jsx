import { useEffect, useState } from 'react';
import clsx from 'clsx';

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mql = window.matchMedia(query);
    const handler = (e) => setMatches(e.matches);
    setMatches(mql.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, [query]);

  return matches;
}

export default function AppShell({
  rail,
  topBar,
  main,
  rightPanel,
  rightOpen,
  railOpenMobile,
  onCloseRailMobile,
  onCloseRightOverlay,
}) {
  const isLg = useMediaQuery('(min-width: 1024px)');
  const isXl = useMediaQuery('(min-width: 1280px)');

  return (
    <div className="relative flex h-dvh w-full min-h-0 overflow-hidden bg-canvas text-ink-900 print:hidden xl:grid xl:grid-cols-[248px_1fr_auto]">
      {/* Rail — strictly single mounted instance */}
      {isLg ? (
        <div className="h-full min-h-0 w-[248px] shrink-0 overflow-hidden">{rail}</div>
      ) : (
        railOpenMobile && (
          <div className="fixed inset-0 z-50 flex">
            <div
              aria-hidden="true"
              onClick={onCloseRailMobile}
              className="fixed inset-0 bg-[#14171F]/28 transition-opacity duration-200"
            />
            <div
              style={{
                boxShadow: '0 8px 30px rgba(20,23,31,.08), 0 1px 2px rgba(20,23,31,.04)',
              }}
              className="relative z-10 h-full min-h-0 w-[248px] shrink-0 bg-rail"
            >
              {rail}
            </div>
          </div>
        )
      )}

      {/* Center Reading Canvas */}
      <main className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-canvas">
        {topBar}
        {main}
      </main>

      {/* Right Panel — strictly single mounted instance */}
      {isXl ? (
        <div
          className={clsx(
            'h-full min-h-0 shrink-0 overflow-hidden transition-[width] duration-[220ms] ease-[cubic-bezier(.2,.8,.2,1)]',
            rightOpen ? 'w-[380px]' : 'w-0',
          )}
          aria-hidden={!rightOpen}
        >
          <div className="h-full min-h-0 w-[380px]">{rightPanel}</div>
        </div>
      ) : (
        rightOpen && (
          <div className="fixed inset-0 z-40 flex justify-end">
            <div
              aria-hidden="true"
              onClick={onCloseRightOverlay}
              className="fixed inset-0 bg-[#14171F]/28 transition-opacity duration-200"
            />
            <div
              style={{
                boxShadow: '0 8px 30px rgba(20,23,31,.08), 0 1px 2px rgba(20,23,31,.04)',
              }}
              className="relative z-10 h-full min-h-0 w-full max-w-[380px] bg-surface"
            >
              {rightPanel}
            </div>
          </div>
        )
      )}
    </div>
  );
}
