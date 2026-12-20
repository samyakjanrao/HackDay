export function BrandMark({ size = 26, className = '' }) {
  return (
    <span
      style={{
        fontFamily: 'var(--font-display)',
        fontSize: `${size}px`,
        lineHeight: 1,
        letterSpacing: '-0.025em',
      }}
      className={`inline-block shrink-0 font-normal text-ink-900 select-none ${className}`.trim()}
    >
      FOR<i className="not-italic text-seal">06</i>
    </span>
  );
}

export function BrandLogo({ markSize = 26, showTagline = false }) {
  return (
    <span className="inline-flex flex-col">
      <span className="inline-flex items-baseline gap-2">
        <BrandMark size={markSize} />
        <span className="small-text text-ink-400">ForensicQuery</span>
      </span>
      {showTagline && (
        <span className="mt-0.5 text-[12px] leading-[16px] text-ink-400">
          Case-file desk
        </span>
      )}
    </span>
  );
}
