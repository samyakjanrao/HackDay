import { useState, useRef, useEffect, useId, useCallback } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';

export default function Tooltip({
  content,
  children,
  delay = 150,
  side = 'top',
  className,
  maxWidth = 280,
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const timerRef = useRef(null);
  const triggerRef = useRef(null);
  const tooltipId = useId();

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 8;
    const halfW = maxWidth / 2;
    const rawCenterX = rect.left + rect.width / 2;
    const clampedX = Math.max(halfW + 12, Math.min(window.innerWidth - halfW - 12, rawCenterX));

    if (side === 'bottom') {
      setCoords({ top: rect.bottom + gap, left: clampedX, placement: 'bottom' });
    } else {
      setCoords({ top: rect.top - gap, left: clampedX, placement: 'top' });
    }
  }, [maxWidth, side]);

  const show = () => {
    if (!content) return;
    clearTimer();
    timerRef.current = setTimeout(() => {
      updatePosition();
      setOpen(true);
    }, delay);
  };

  const hide = () => {
    clearTimer();
    setOpen(false);
  };

  useEffect(() => {
    return () => clearTimer();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const handleScrollOrResize = () => setOpen(false);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open]);

  if (!content) return children;

  return (
    <span
      ref={triggerRef}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      aria-describedby={open ? tooltipId : undefined}
      className={clsx('inline-flex items-center', className)}
    >
      {children}
      {open &&
        coords &&
        createPortal(
          <span
            id={tooltipId}
            role="tooltip"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              maxWidth,
              transform:
                coords.placement === 'top' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
              boxShadow: '0 8px 30px rgba(20,23,31,.08), 0 1px 2px rgba(20,23,31,.04)',
            }}
            className="pointer-events-none z-[80] rounded-[10px] border border-hairline bg-surface px-3 py-2 text-left text-[12px] leading-[17px] text-ink-700"
          >
            {content}
          </span>,
          document.body,
        )}
    </span>
  );
}
