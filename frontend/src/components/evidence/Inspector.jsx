import { useEffect, useRef } from 'react';
import { ArrowLeft, Highlighter } from 'lucide-react';
import clsx from 'clsx';
import ExcerptCard from './ExcerptCard.jsx';
import { splitSourceId } from '../../lib/citations.js';

export default function Inspector({
  selection,
  files = [],
  highlightEntities,
  onToggleHighlightEntities,
  onBackToEvidence,
  onAskAboutSource,
}) {
  const cardRefs = useRef(new Map());

  useEffect(() => {
    if (!selection?.focusedSource) return;
    const node = cardRefs.current.get(selection.focusedSource);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selection?.focusedSource, selection?.flashKey]);

  const fileByName = new Map(files.map((f) => [f.name, f]));
  const items = selection?.items || [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="shrink-0 border-b border-hairline px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackToEvidence}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-ink-500 transition-colors hover:text-ink-900 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All evidence</span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={highlightEntities}
            onClick={onToggleHighlightEntities}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
              highlightEntities
                ? 'border-accent/25 bg-accent-soft text-accent'
                : 'border-hairline bg-surface text-ink-500 hover:text-ink-900',
            )}
          >
            <Highlighter className="h-3 w-3" />
            <span>Highlight entities</span>
          </button>
        </div>

        <h2 className="mt-2 font-serif text-[18px] font-semibold leading-[24px] tracking-[-0.01em] text-ink-900">
          Evidence Inspector
        </h2>
        {selection?.subtitle && (
          <p className="mt-0.5 text-[12px] text-ink-500">{selection.subtitle}</p>
        )}
      </div>

      {/* Excerpts List */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {items.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-ink-500">
            Select a citation badge to inspect its source passage.
          </p>
        ) : (
          items.map((item) => {
            const { filename } = splitSourceId(item.source);
            const fileMeta = fileByName.get(filename);
            const isFocused = item.source === selection?.focusedSource;

            return (
              <ExcerptCard
                key={item.source}
                source={item.source}
                text={item.text}
                fileMeta={fileMeta}
                citedInAnswer={Boolean(item.citedInAnswer)}
                highlightEntities={highlightEntities}
                isFocused={isFocused}
                flashKey={selection?.flashKey || 0}
                onAskAboutSource={onAskAboutSource}
                cardRef={(el) => {
                  if (el) {
                    cardRefs.current.set(item.source, el);
                  } else {
                    cardRefs.current.delete(item.source);
                  }
                }}
              />
            );
          })
        )}
      </div>
    </div>
  );
}
