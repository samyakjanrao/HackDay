import { useState } from 'react';
import { ShieldAlert, ChevronDown, ChevronRight } from 'lucide-react';
import Button from '../ui/Button.jsx';
import AudioPlayerBar from './AudioPlayerBar.jsx';
import { splitSourceId } from '../../lib/citations.js';

export default function AbstentionBlock({
  message,
  audioState,
  onRetryAudio,
  totalFileCount,
  onIncludeAllFiles,
  onInspectPassage,
}) {
  const [expanded, setExpanded] = useState(false);

  const searchedCount = message.scopeIds?.length ?? 0;
  const hasInactiveFiles = totalFileCount > 0 && searchedCount < totalFileCount;
  const closest = Array.isArray(message.excerpts) ? message.excerpts : [];

  return (
    <div className="animate-rise-in mt-3 border-l-2 border-hairline-strong py-0.5 pl-4">
      {/* Subtle micro-status row */}
      <div className="flex items-center gap-1.5 text-[12px] font-medium leading-[18px] text-ink-500">
        <ShieldAlert aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-400" />
        <span>No supporting evidence</span>
      </div>

      {/* Single concise editorial body line */}
      <p className="mt-2 text-[15px] leading-[26px] text-ink-700">
        The active case files do not contain enough verifiable evidence to answer this question.
      </p>

      {/* Compact audio player when Speaking Mode synthesized this abstention */}
      <AudioPlayerBar
        audioState={audioState}
        onRetry={() =>
          onRetryAudio?.(
            message.id,
            'The active case files do not contain enough verifiable evidence to answer this question.',
          )
        }
      />

      {/* Meta & optional scope recovery */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-[12px] text-ink-500 tabular-nums">
          Searched {searchedCount} of {totalFileCount} {totalFileCount === 1 ? 'file' : 'files'}
        </span>
        {hasInactiveFiles && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onIncludeAllFiles}
            className="-ml-1.5 text-ink-700 hover:text-ink-900"
          >
            Include all {totalFileCount} files
          </Button>
        )}
      </div>

      {/* Neutral collapsible closest passages */}
      {closest.length > 0 && (
        <div className="mt-3.5 pt-1">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-500 transition-colors hover:text-ink-900 cursor-pointer"
          >
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            <span>Closest passages</span>
          </button>

          {expanded && (
            <ul className="mt-2 space-y-2">
              {closest.map((ex) => {
                const { filename, chunk } = splitSourceId(ex.source);
                return (
                  <li key={ex.source}>
                    <button
                      type="button"
                      onClick={() => onInspectPassage(ex.source, closest)}
                      className="w-full rounded-[8px] border border-hairline bg-surface px-3 py-2.5 text-left transition-colors hover:border-hairline-strong hover:bg-sunken/60 cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12.5px] font-semibold text-ink-900">
                          {filename}
                        </span>
                        {chunk && (
                          <span className="rounded-full bg-sunken px-2 py-0.5 font-mono text-[11px] text-ink-500">
                            #{chunk}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 font-mono text-[12px] leading-[18px] text-ink-700">
                        {ex.text}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
