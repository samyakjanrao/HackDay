import { Clock } from 'lucide-react';
import { splitSourceId } from '../../lib/citations.js';

export default function TimelineView({ events = [], onSelectEvent }) {
  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-hairline px-4 py-3">
        <div className="eyebrow">Extracted chronology</div>
        <p className="mt-0.5 text-[12px] text-ink-500 tabular-nums">
          {events.length} {events.length === 1 ? 'event' : 'events'} from brief and verified turns
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {events.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-hairline-strong px-4 py-10 text-center">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sunken text-ink-500">
              <Clock className="h-4 w-4" />
            </div>
            <p className="mt-3 text-[13.5px] font-medium text-ink-900">
              No timestamped events yet
            </p>
            <p className="mt-1 max-w-[240px] text-[12px] leading-[18px] text-ink-500">
              Timestamps found in the Case Brief or verified answers will appear here in chronological order.
            </p>
          </div>
        ) : (
          <ol className="relative ml-2 border-l border-hairline pl-5 space-y-4">
            {events.map((ev) => {
              const { filename, chunk } = splitSourceId(ev.source);
              return (
                <li key={ev.id} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute -left-[25px] top-[6px] h-[9px] w-[9px] rounded-full border-2 border-surface bg-accent"
                  />
                  <button
                    type="button"
                    onClick={() => onSelectEvent(ev)}
                    className="w-full rounded-[10px] border border-hairline bg-surface px-3 py-2.5 text-left transition-colors duration-150 hover:border-hairline-strong hover:bg-accent-soft/50 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="rounded-[5px] bg-sunken px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-900">
                        {ev.timestampLabel}
                      </span>
                      <span className="truncate font-mono text-[10.5px] text-accent max-w-[170px]">
                        {filename}
                        {chunk ? `#${chunk}` : ''}
                      </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 font-mono text-[11.5px] leading-[18px] text-ink-700">
                      {ev.preview}
                    </p>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
