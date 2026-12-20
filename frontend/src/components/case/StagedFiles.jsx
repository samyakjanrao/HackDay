import { useEffect, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import clsx from 'clsx';
import Button from '../ui/Button.jsx';
import { formatBytes } from '../../lib/format.js';

export default function StagedFiles({
  staged = [],
  focus = '',
  onFocusChange,
  onRemove,
  onSubmit,
  isUploading = false,
  submitLabel = 'Index evidence & build brief',
  compact = false,
}) {
  const validCount = staged.filter((item) => !item.error).length;
  const [phaseIdx, setPhaseIdx] = useState(0);

  useEffect(() => {
    if (!isUploading) {
      setPhaseIdx(0);
      return undefined;
    }
    const timer = setInterval(() => {
      setPhaseIdx((prev) => (prev + 1) % 3);
    }, 650);
    return () => clearInterval(timer);
  }, [isUploading]);

  const statusSteps = [
    `Uploading ${validCount || staged.length} ${(validCount || staged.length) === 1 ? 'file' : 'files'}…`,
    'Chunking and indexing…',
    'Drafting Case Brief…',
  ];

  const focusId = compact ? 'compact-summary-focus' : 'hero-summary-focus';

  return (
    <div className={clsx('space-y-3', !compact && 'mt-5 text-left')}>
      {/* Staged File List */}
      {staged.length > 0 && (
        <ul className="divide-y divide-hairline rounded-[12px] border border-hairline bg-surface">
          {staged.map((item, idx) => (
            <li
              key={`${item.file.name}-${item.file.size}-${idx}`}
              className="px-3.5 py-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate mono-text text-[12.5px] font-medium text-ink-900">
                      {item.file.name}
                    </span>
                    <span className="shrink-0 small-text text-ink-400 tabular-nums">
                      {formatBytes(item.file.size)}
                    </span>
                  </div>
                  {item.error && (
                    <p className="mt-0.5 flex items-center gap-1 text-[12px] text-danger">
                      <AlertCircle className="h-3 w-3 shrink-0" />
                      <span>{item.error}</span>
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => onRemove(idx)}
                  aria-label={`Remove ${item.file.name}`}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-400 transition-colors hover:bg-[var(--bg-hover)] hover:text-ink-900 disabled:opacity-40 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Optional Focus Input */}
      {staged.length > 0 && (
        <div>
          <label
            htmlFor={focusId}
            className="block text-[12.5px] font-medium text-ink-700"
          >
            What should I summarize?
          </label>
          <input
            id={focusId}
            type="text"
            disabled={isUploading}
            value={focus}
            onChange={(e) => onFocusChange(e.target.value)}
            placeholder="e.g. Focus on timelines, IP addresses, and badge access"
            className="mt-1.5 h-10 w-full rounded-[12px] border border-hairline bg-surface px-3.5 text-[16px] sm:text-[13.5px] text-ink-900 placeholder:text-ink-400 outline-none transition-colors focus:border-accent"
          />
        </div>
      )}

      {/* Progress Line */}
      {isUploading && (
        <div className="m-state-fade space-y-1.5">
          <div className="h-[2px] w-full overflow-hidden rounded-full bg-hairline">
            <div className="fq-progress-indeterminate h-full w-1/3 rounded-full bg-accent transition-transform duration-200 ease-linear" />
          </div>
          <p key={phaseIdx} aria-live="polite" className="m-state-fade text-[12px] text-ink-500">
            {statusSteps[phaseIdx]}
          </p>
        </div>
      )}

      {/* Submit Action */}
      {staged.length > 0 && (
        <div className={clsx('flex', compact ? 'justify-end' : 'justify-start')}>
          <Button
            variant="primary"
            size={compact ? 'sm' : 'md'}
            disabled={validCount === 0 || isUploading}
            onClick={onSubmit}
          >
            {isUploading ? 'Indexing…' : submitLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
