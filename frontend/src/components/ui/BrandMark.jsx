export function BrandMark({ size = 20, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      <rect width="20" height="20" rx="5" fill="#14171F" />
      <circle cx="9" cy="9" r="3.75" stroke="#FBFAF8" strokeWidth="1.6" />
      <path d="M11.9 11.9L14.8 14.8" stroke="#FBFAF8" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function BrandLogo({ markSize = 20, showTagline = false }) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <BrandMark size={markSize} />
        <span className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900">
          ForensicQuery
        </span>
      </div>
      {showTagline && (
        <p className="mt-1 text-[12px] leading-[16px] text-ink-500">
          Ask questions across evidence
        </p>
      )}
    </div>
  );
}
