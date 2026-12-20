import { Lock, X, ExternalLink } from 'lucide-react';
import { formatClockTime } from '../../lib/format.js';

export default function CrossCaseReferenceCard({
  entry,
  targetCaseNumber,
  onRemove,
  onOpenSourceCase,
}) {
  const refData = entry?.refData || {};
  const {
    sourceCaseId,
    sourceCaseNumber,
    sourceCaseName,
    exhibitName,
    locator,
    fileHash,
    quote,
  } = refData;

  const shortHash =
    typeof fileHash === 'string' && fileHash.trim().length > 0
      ? fileHash.trim().slice(0, 12)
      : null;

  return (
    <article
      id={`turn-${entry.id}`}
      className="animate-rise-in scroll-mt-6 rounded-[14px] border border-hairline border-l-[3px] border-l-hairline-strong bg-surface p-4"
    >
      {/* Top Provenance Strip */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span className="inline-flex items-center rounded-full border border-hairline-strong bg-sunken px-2.5 py-0.5 font-medium text-ink-900">
            CROSS-CASE REF · Case #{sourceCaseNumber} · {sourceCaseName}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-[10.5px] text-ink-500">
            <Lock className="h-2.5 w-2.5 shrink-0" />
            <span>
              Read-only · Outside Case {targetCaseNumber ? `#${targetCaseNumber}` : 'A'} AI scope
            </span>
          </span>
        </div>

        {onRemove && (
          <button
            type="button"
            onClick={() => onRemove(entry.id)}
            aria-label="Remove cross-case reference"
            title="Remove reference note"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-ink-400 transition-colors hover:bg-sunken hover:text-ink-900 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Verbatim Quoted Text */}
      <blockquote className="mt-3 rounded-lg bg-sunken/70 px-3.5 py-2.5 text-[13.5px] leading-[22px] text-ink-800 whitespace-pre-wrap break-words">
        {quote}
      </blockquote>

      {/* Metadata Footer */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 font-mono text-[11px] text-ink-500">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {exhibitName && (
            <span>
              <span className="text-ink-400">Exhibit:</span> {exhibitName}
            </span>
          )}
          {locator && (
            <span>
              <span className="text-ink-400">Locator:</span> {locator}
            </span>
          )}
          {shortHash && (
            <span title={fileHash}>
              <span className="text-ink-400">SHA-256:</span> {shortHash}…
            </span>
          )}
          {entry.createdAt && (
            <span className="text-ink-400">{formatClockTime(entry.createdAt)}</span>
          )}
        </div>

        {onOpenSourceCase && sourceCaseId && (
          <button
            type="button"
            onClick={() => onOpenSourceCase(sourceCaseId)}
            className="inline-flex items-center gap-1 font-sans text-[11.5px] font-medium text-accent hover:text-accent-hover cursor-pointer"
          >
            <ExternalLink className="h-3 w-3" />
            <span>Open source case</span>
          </button>
        )}
      </div>
    </article>
  );
}
