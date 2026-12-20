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

function ResizeHandle({
  side, // 'left' | 'right'
  label,
  width,
  min,
  max,
  defaultWidth,
  onResize,
  onReset,
  onDragStateChange,
}) {
  const [dragging, setDragging] = useState(false);

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handleEl = e.currentTarget;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startWidth = width;

    setDragging(true);
    onDragStateChange?.(true);
    try {
      handleEl.setPointerCapture?.(pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }

    const onMove = (moveEvent) => {
      const delta = moveEvent.clientX - startX;
      const nextRaw = side === 'left' ? startWidth + delta : startWidth - delta;
      const clamped = Math.min(max, Math.max(min, Math.round(nextRaw)));
      onResize?.(clamped);
    };

    const cleanup = () => {
      setDragging(false);
      onDragStateChange?.(false);
      try {
        if (handleEl.hasPointerCapture?.(pointerId)) {
          handleEl.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore capture release errors
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('blur', cleanup);
      handleEl.removeEventListener('lostpointercapture', cleanup);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
    handleEl.addEventListener('lostpointercapture', cleanup);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title="Drag to resize · Double-click to reset"
      onPointerDown={handlePointerDown}
      onDoubleClick={() => onReset?.(defaultWidth)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = side === 'left' ? width - 16 : width + 16;
          onResize?.(Math.min(max, Math.max(min, next)));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          const next = side === 'left' ? width + 16 : width - 16;
          onResize?.(Math.min(max, Math.max(min, next)));
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onReset?.(defaultWidth);
        }
      }}
      className={clsx('panel-resize-handle', dragging && 'is-dragging')}
    />
  );
}

export default function AppShell({
  rail,
  topBar,
  main,
  rightPanel,
  showRightDock = true,
  leftOpen = true,
  leftWidth = 260,
  onResizeLeft,
  onResetLeftWidth,
  rightOpen = true,
  rightWidth = 320,
  onResizeRight,
  onResetRightWidth,
  railOpenMobile,
  onCloseRailMobile,
  onCloseRightOverlay,
}) {
  const isDesktop = useMediaQuery('(min-width: 900px)');
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => () => {
    setIsDragging(false);
  }, []);

  return (
    <div
      data-resizing={isDragging ? 'true' : undefined}
      className="desk-wash desk-grain animate-view-in relative flex h-dvh w-full min-h-0 overflow-hidden bg-canvas text-ink-900 print:hidden"
    >
      {/* Left Case File Desk (resizable & hideable on >=900px, drawer below) */}
      {isDesktop ? (
        <>
          <div
            data-panel-region="true"
            style={{ width: leftOpen ? `${leftWidth}px` : '0px' }}
            aria-hidden={!leftOpen}
            className={clsx(
              'relative z-10 h-full min-h-0 min-w-0 shrink-0 overflow-hidden',
              !isDragging && 'transition-[width] duration-[360ms] ease-[var(--m-ease-out)]',
            )}
          >
            <div
              style={{
                width: `${leftWidth}px`,
                opacity: leftOpen ? 1 : 0,
                transitionDelay: leftOpen ? '80ms' : '0ms',
              }}
              className={clsx(
                'h-full min-h-0',
                !isDragging && 'transition-opacity duration-200 ease-[var(--m-ease-out)]',
              )}
            >
              {rail}
            </div>
          </div>

          {leftOpen && (
            <ResizeHandle
              side="left"
              label="Resize Case File Desk"
              width={leftWidth}
              min={210}
              max={400}
              defaultWidth={260}
              onResize={onResizeLeft}
              onReset={onResetLeftWidth}
              onDragStateChange={setIsDragging}
            />
          )}
        </>
      ) : (
        railOpenMobile && (
          <div className="fixed inset-0 z-50 flex">
            <div
              aria-hidden="true"
              onClick={onCloseRailMobile}
              style={{ background: 'var(--bg-scrim)' }}
              className="fixed inset-0 transition-opacity duration-200"
            />
            <div className="relative z-10 h-full min-h-0 w-[264px] max-w-[88vw] shrink-0 bg-sunken shadow-[var(--shadow-md)]">
              {rail}
            </div>
          </div>
        )
      )}

      {/* Center Column */}
      <main className="relative z-10 flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-transparent">
        {topBar}
        {main}
      </main>

      {/* Right Evidence Bar (resizable & hideable on >=900px, drawer below) */}
      {showRightDock &&
        (isDesktop ? (
          <>
            {rightOpen && (
              <ResizeHandle
                side="right"
                label="Resize Evidence Bar"
                width={rightWidth}
                min={240}
                max={480}
                defaultWidth={320}
                onResize={onResizeRight}
                onReset={onResetRightWidth}
                onDragStateChange={setIsDragging}
              />
            )}

            <div
              data-panel-region="true"
              style={{ width: rightOpen ? `${rightWidth}px` : '0px' }}
              aria-hidden={!rightOpen}
              className={clsx(
                'relative z-10 h-full min-h-0 min-w-0 shrink-0 overflow-hidden bg-surface',
                rightOpen && 'border-l border-hairline',
                !isDragging && 'transition-[width] duration-[360ms] ease-[var(--m-ease-out)]',
              )}
            >
              <div
                style={{
                  width: `${rightWidth}px`,
                  opacity: rightOpen ? 1 : 0,
                  transitionDelay: rightOpen ? '80ms' : '0ms',
                }}
                className={clsx(
                  'h-full min-h-0',
                  !isDragging && 'transition-opacity duration-200 ease-[var(--m-ease-out)]',
                )}
              >
                {rightPanel}
              </div>
            </div>
          </>
        ) : (
          rightOpen && (
            <div className="fixed inset-0 z-40 flex justify-end">
              <div
                aria-hidden="true"
                onClick={onCloseRightOverlay}
                style={{ background: 'var(--bg-scrim)' }}
                className="fixed inset-0 transition-opacity duration-200"
              />
              <div className="relative z-10 h-full min-h-0 w-[min(360px,92vw)] border-l border-hairline bg-surface shadow-[var(--shadow-md)]">
                {rightPanel}
              </div>
            </div>
          )
        ))}
    </div>
  );
}
