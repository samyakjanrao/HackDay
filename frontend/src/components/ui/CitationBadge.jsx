import Tooltip from './Tooltip.jsx';
import { splitSourceId } from '../../lib/citations.js';
import clsx from 'clsx';

export default function CitationBadge({
  source,
  number,
  excerptText,
  active = false,
  onClick,
}) {
  const { filename, chunk } = splitSourceId(source);
  const preview = excerptText ? excerptText.replace(/\s+/g, ' ').trim().slice(0, 140) : '';

  const tooltipBody = (
    <span className="block space-y-1">
      <span className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-ink-900">
        <span className="truncate max-w-[180px]">{filename}</span>
        {chunk && <span className="text-accent">#{chunk}</span>}
      </span>
      {preview ? (
        <span className="block font-mono text-[11px] leading-[16px] text-ink-500">
          {preview}
          {excerptText.replace(/\s+/g, ' ').trim().length > 140 ? '…' : ''}
        </span>
      ) : (
        <span className="block text-[11px] text-ink-500">Click to inspect source citation</span>
      )}
    </span>
  );

  return (
    <Tooltip content={tooltipBody} delay={150} maxWidth={290} className="align-baseline">
      <button
        type="button"
        onClick={() => onClick?.(source)}
        aria-label={`Citation ${number}: ${source}`}
        className={clsx(
          'ml-[4px] inline-flex h-[20px] min-w-[20px] items-center justify-center whitespace-nowrap rounded-[6px] px-1.5 font-mono text-[11.5px] font-medium leading-none transition-colors duration-150 cursor-pointer align-[1px]',
          active
            ? 'border border-accent bg-accent text-on-accent'
            : 'border border-[var(--accent-border,transparent)] bg-accent-soft text-accent hover:bg-accent-soft-hover',
        )}
      >
        {number}
      </button>
    </Tooltip>
  );
}
