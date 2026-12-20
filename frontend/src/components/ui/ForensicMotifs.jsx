import clsx from 'clsx';

/**
 * Lightweight inline SVG corner targeting reticles for key forensic dossier cards.
 */
export function CornerReticles({
  color = 'amber',
  size = 12,
  className = '',
}) {
  const strokeClass =
    color === 'cyan'
      ? 'border-cyan/45'
      : color === 'slate'
        ? 'border-ink-400/40'
        : 'border-accent/55';
  const dim = { width: `${size}px`, height: `${size}px` };

  return (
    <div aria-hidden="true" className={clsx('pointer-events-none', className)}>
      <span
        style={dim}
        className={clsx('absolute top-0 left-0 rounded-tl-[2px] border-t-2 border-l-2', strokeClass)}
      />
      <span
        style={dim}
        className={clsx('absolute top-0 right-0 rounded-tr-[2px] border-t-2 border-r-2', strokeClass)}
      />
      <span
        style={dim}
        className={clsx('absolute bottom-0 left-0 rounded-bl-[2px] border-b-2 border-l-2', strokeClass)}
      />
      <span
        style={dim}
        className={clsx('absolute bottom-0 right-0 rounded-br-[2px] border-b-2 border-r-2', strokeClass)}
      />
    </div>
  );
}

/**
 * Subtle inline SVG fingerprint contour ridge motif — pure vector, zero external assets.
 */
export function FingerprintContour({ className = '' }) {
  return (
    <svg
      viewBox="0 0 320 380"
      fill="none"
      aria-hidden="true"
      className={clsx('pointer-events-none select-none', className)}
    >
      <g stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
        <path d="M160 44c-64 0-112 52-112 122 0 48 16 96 42 134" opacity="0.28" />
        <path d="M160 44c64 0 112 52 112 122 0 44-10 82-28 118" opacity="0.26" />
        <path d="M160 66c-52 0-92 42-92 100 0 46 14 90 38 128 8 13 18 24 28 34" opacity="0.34" />
        <path d="M160 66c52 0 92 42 92 100 0 42-10 80-28 114" opacity="0.30" />
        <path d="M160 88c-40 0-72 34-72 78 0 48 16 94 46 132 14 18 32 32 52 40" opacity="0.42" />
        <path d="M160 88c40 0 72 34 72 78 0 34-8 66-22 96" opacity="0.36" />
        <path d="M160 110c-28 0-52 24-52 56 0 44 16 86 44 118 14 16 32 26 52 32" opacity="0.50" />
        <path d="M160 110c28 0 52 24 52 56 0 30-8 60-24 86" opacity="0.44" />
        <path d="M160 132c-16 0-30 14-30 34 0 38 16 74 42 98 10 10 22 18 36 22" opacity="0.56" />
        <path d="M160 132c16 0 30 14 30 34 0 24-6 48-20 70" opacity="0.48" />
        <path d="M160 154c-6 0-10 6-10 12 0 30 14 58 38 78" opacity="0.62" />
        <path d="M160 154c6 0 10 6 10 12 0 18-4 36-14 52" opacity="0.56" />
        <path d="M76 232c10 34 26 66 48 92" opacity="0.24" strokeDasharray="8 10" />
        <path d="M244 206c-4 28-14 56-30 82" opacity="0.22" strokeDasharray="6 9" />
      </g>
    </svg>
  );
}

/**
 * Crisp horizontal forensic evidence scale ruler strip.
 */
export function EvidenceRuler({ label = 'SCALE // 01', className = '' }) {
  return (
    <div
      aria-hidden="true"
      className={clsx(
        'pointer-events-none flex items-center gap-3 overflow-hidden select-none',
        className,
      )}
    >
      <span className="shrink-0 font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-ink-400">
        {label}
      </span>
      <div className="h-[6px] flex-1 fq-ruler-top opacity-70" />
    </div>
  );
}
