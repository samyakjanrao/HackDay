import { useRef, useState } from 'react';
import clsx from 'clsx';

export default function DualPaneWorkspace({
  primaryPane,
  referencePane,
  ratio = 0.52,
  swapped = false,
  onChangeRatio,
}) {
  const containerRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const leftPane = swapped ? referencePane : primaryPane;
  const rightPane = swapped ? primaryPane : referencePane;

  const handlePointerDown = (e) => {
    if (!containerRef.current) return;
    e.preventDefault();
    const divider = e.currentTarget;
    divider.setPointerCapture?.(e.pointerId);
    setDragging(true);

    const handleMove = (moveEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const raw = (moveEvent.clientX - rect.left) / rect.width;
      const clamped = Math.min(0.68, Math.max(0.32, raw));
      onChangeRatio?.(clamped);
    };

    const handleUp = () => {
      setDragging(false);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  return (
    <div
      ref={containerRef}
      className={clsx(
        'flex h-full min-h-0 min-w-0 flex-1 overflow-hidden bg-canvas',
        dragging && 'select-none cursor-col-resize',
      )}
    >
      {/* Left Pane */}
      <div
        style={{ width: `${ratio * 100}%` }}
        className="flex h-full min-h-0 min-w-[260px] shrink-0 flex-col overflow-hidden"
      >
        {leftPane}
      </div>

      {/* Draggable Vertical Resize Divider */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize split panes"
        tabIndex={0}
        title="Drag to resize · Double-click to reset 50/50"
        onPointerDown={handlePointerDown}
        onDoubleClick={() => onChangeRatio?.(0.5)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onChangeRatio?.(Math.max(0.32, ratio - 0.03));
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            onChangeRatio?.(Math.min(0.68, ratio + 0.03));
          }
        }}
        className={clsx(
          'group relative flex w-1.5 shrink-0 cursor-col-resize items-center justify-center transition-colors',
          dragging ? 'bg-accent/45' : 'bg-hairline/70 hover:bg-accent/40',
        )}
      >
        <span
          aria-hidden="true"
          className={clsx(
            'h-8 w-[3px] rounded-full transition-colors',
            dragging ? 'bg-accent' : 'bg-hairline-strong group-hover:bg-accent',
          )}
        />
      </div>

      {/* Right Pane */}
      <div className="flex h-full min-h-0 min-w-[260px] flex-1 flex-col overflow-hidden">
        {rightPane}
      </div>
    </div>
  );
}
