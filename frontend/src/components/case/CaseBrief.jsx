import { ChevronDown, ChevronUp } from 'lucide-react';
import CitationBadge from '../ui/CitationBadge.jsx';
import { parseBriefBullets } from '../../lib/citations.js';

export default function CaseBrief({
  brief,
  fileCount,
  collapsed,
  onToggleCollapse,
  activeSource,
  onCitationClick,
}) {
  if (!brief || !brief.key_points?.length) return null;

  const keyPointCount = brief.key_points.length;

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={false}
        className="flex h-[48px] w-full items-center justify-between rounded-[12px] border border-hairline bg-surface px-4 text-left transition-colors duration-150 hover:bg-sunken/70 cursor-pointer"
      >
        <span className="flex items-center gap-2 text-[14px] text-ink-900">
          <span className="font-serif font-semibold">Case Brief</span>
          <span className="text-ink-400">·</span>
          <span className="text-[13px] text-ink-500">
            {keyPointCount} key {keyPointCount === 1 ? 'point' : 'points'}
          </span>
        </span>
        <ChevronDown className="h-4 w-4 text-ink-500" />
      </button>
    );
  }

  const parsed = parseBriefBullets(brief.key_points, brief.citations);
  const excerptsMap = brief.excerpts || {};

  return (
    <section
      aria-label="Case Brief"
      className="rounded-[16px] border border-hairline bg-surface p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="eyebrow">Case brief</div>
          <h2 className="mt-1.5 font-serif text-[22px] font-semibold leading-[28px] tracking-[-0.01em] text-ink-900">
            What the evidence shows
          </h2>
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={true}
          className="inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-[12px] font-medium text-ink-500 transition-colors hover:bg-ink-900/5 hover:text-ink-900 cursor-pointer"
        >
          <span>Collapse</span>
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
      </div>

      <ul className="mt-5 space-y-3">
        {parsed.bullets.map((segments, bulletIdx) => (
          <li
            key={bulletIdx}
            className="flex items-start gap-3 text-[15px] leading-[26px] text-ink-700"
          >
            <span
              aria-hidden="true"
              className="mt-[11px] h-[5px] w-[5px] shrink-0 rounded-full bg-ink-400"
            />
            <span className="min-w-0 flex-1">
              {segments.map((seg, segIdx) => {
                if (seg.type === 'text') {
                  return <span key={segIdx}>{seg.value}</span>;
                }
                const excerptObj = excerptsMap[seg.value];
                return (
                  <CitationBadge
                    key={`${seg.value}-${segIdx}`}
                    source={seg.value}
                    number={seg.number}
                    excerptText={excerptObj?.text}
                    active={activeSource === seg.value}
                    onClick={(src) => onCitationClick(src, parsed.numberMap)}
                  />
                );
              })}
            </span>
          </li>
        ))}
      </ul>

      {parsed.trailingCitations.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1 pl-4">
          {parsed.trailingCitations.map((item) => (
            <CitationBadge
              key={item.source}
              source={item.source}
              number={item.number}
              excerptText={excerptsMap[item.source]?.text}
              active={activeSource === item.source}
              onClick={(src) => onCitationClick(src, parsed.numberMap)}
            />
          ))}
        </div>
      )}

      <div className="mt-6 border-t border-hairline pt-3.5 text-[12px] leading-[18px] text-ink-500">
        Generated from {fileCount} {fileCount === 1 ? 'file' : 'files'}
        {brief.chunkCount > 0 && ` · ${brief.chunkCount} ${brief.chunkCount === 1 ? 'passage' : 'passages'}`}
        {brief.focus && ` · Focus: ${brief.focus}`}
      </div>
    </section>
  );
}
