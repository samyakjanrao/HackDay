import { useEffect, useRef } from 'react';
import { AlertCircle, RotateCcw, Pin } from 'lucide-react';
import clsx from 'clsx';
import ThinkingState from './ThinkingState.jsx';
import AnswerBlock from './AnswerBlock.jsx';
import AbstentionBlock from './AbstentionBlock.jsx';
import CrossCaseReferenceCard from './CrossCaseReferenceCard.jsx';
import Button from '../ui/Button.jsx';
import { formatClockTime } from '../../lib/format.js';
import { splitSourceId } from '../../lib/citations.js';

export default function Conversation({
  messages = [],
  audioByMsg = {},
  onRetryAudio,
  totalFileCount,
  pinnedOnly = false,
  onShowAllTurns,
  targetCaseNumber,
  referenceLabel,
  onReferenceToPrimary,
  sourceCase,
  onRemoveCrossRef,
  onOpenSourceCase,
  activeSource,
  onCitationClick,
  onViewExcerpts,
  onTogglePin,
  onIncludeAllFiles,
  onInspectAbstentionPassage,
  onRetry,
  speakReply,
}) {
  const seenIdsRef = useRef(null);
  const wasLoadingIdsRef = useRef(new Set());

  if (seenIdsRef.current === null) {
    // Snapshot initial history so opening a case only gently fades existing turns
    seenIdsRef.current = new Set(messages.map((m) => m.id));
  }

  useEffect(() => {
    for (const m of messages) {
      if (m.status === 'loading') {
        wasLoadingIdsRef.current.add(m.id);
      }
      seenIdsRef.current.add(m.id);
    }
  }, [messages]);

  const visibleMessages = pinnedOnly
    ? messages.filter(
        (m) => m.kind !== 'cross_case_reference' && m.status === 'done' && !m.abstained && m.pinned,
      )
    : messages;

  if (!messages.length) return null;

  const sourceFilesByName = new Map((sourceCase?.files || []).map((f) => [f.name, f]));

  const handleRefAnswer = (msg, orderedSources) => {
    if (!onReferenceToPrimary || !sourceCase) return;
    const firstSource = orderedSources?.[0]?.source || msg.citations?.[0] || '';
    const { filename } = splitSourceId(firstSource);
    const fileMeta = filename ? sourceFilesByName.get(filename) : null;
    onReferenceToPrimary({
      sourceCaseId: sourceCase.id,
      sourceCaseNumber: sourceCase.caseNumber,
      sourceCaseName: sourceCase.caseName,
      exhibitName: filename || 'Verified answer',
      locator: firstSource || formatClockTime(msg.askedAt) || 'Verified Q&A',
      fileHash: fileMeta?.sha256 || null,
      quote: msg.answer,
    });
  };

  let turnCounter = 0;

  return (
    <div aria-live="polite" className="mt-12 space-y-12">
      {pinnedOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-accent/25 bg-accent-soft px-4 py-3 text-[13px] text-accent">
          <span className="inline-flex items-center gap-2 font-medium">
            <Pin className="h-3.5 w-3.5" />
            Showing {visibleMessages.length} pinned{' '}
            {visibleMessages.length === 1 ? 'finding' : 'findings'}
          </span>
          <button
            type="button"
            onClick={onShowAllTurns}
            className="font-medium underline underline-offset-2 hover:text-accent-hover cursor-pointer"
          >
            Show all
          </button>
        </div>
      )}

      {visibleMessages.length === 0 && pinnedOnly && (
        <p className="rounded-[20px] border border-dashed border-hairline-strong px-6 py-10 text-center text-[14px] text-ink-500">
          No pinned findings in this case yet. Pin a verified answer to save it here.
        </p>
      )}

      {visibleMessages.map((msg) => {
        if (msg.kind === 'cross_case_reference') {
          return (
            <div
              key={msg.id}
              className="border-t border-hairline pt-12 first:border-t-0 first:pt-0"
            >
              <CrossCaseReferenceCard
                entry={msg}
                targetCaseNumber={targetCaseNumber}
                onRemove={onRemoveCrossRef}
                onOpenSourceCase={onOpenSourceCase}
              />
            </div>
          );
        }

        turnCounter += 1;
        const turnNumber = String(turnCounter).padStart(2, '0');
        const searchedCount = msg.scopeIds?.length ?? 0;
        const timeStr = formatClockTime(msg.askedAt);
        const isNewTurn = !seenIdsRef.current.has(msg.id);
        const isFreshFinding =
          msg.status === 'done' && wasLoadingIdsRef.current.has(msg.id);

        return (
          <article
            key={msg.id}
            id={`turn-${msg.id}`}
            className={clsx(
              'scroll-mt-20 grid grid-cols-1 gap-4 border-t border-hairline pt-12 first:border-t-0 first:pt-0 sm:grid-cols-[56px_1fr] sm:gap-5',
              isNewTurn ? 'm-turn-new' : 'm-turn-history',
            )}
          >
            {/* Left Gutter: mono turn number + vertical hairline */}
            <div className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-2">
              <span className="mono-text text-[12px] text-ink-400">
                {turnNumber}
              </span>
              <span
                aria-hidden="true"
                className="hidden w-px flex-1 bg-hairline sm:ml-2 sm:block"
              />
            </div>

            {/* Right Editorial Column */}
            <div className="min-w-0 space-y-6">
              <header className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="label-text">Query</span>
                  <span className="small-text text-ink-400 tabular-nums">
                    Searched {searchedCount} of {totalFileCount}{' '}
                    {totalFileCount === 1 ? 'file' : 'files'}
                    {timeStr ? ` · ${timeStr}` : ''}
                  </span>
                </div>
                <h2 className="display-md text-ink-900">
                  {msg.question}
                </h2>
              </header>

              <div className="space-y-3">
                <span className="label-text block text-accent">Findings</span>

                {msg.status === 'loading' && <ThinkingState />}

                {msg.status === 'error' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-danger/25 bg-danger-soft px-4 py-3.5">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-danger">
                          Couldn&apos;t reach the evidence service.
                        </p>
                        {msg.error && (
                          <p className="mono-text mt-1 break-words text-[12px] text-ink-700">
                            {msg.error}
                          </p>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onRetry(msg)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Retry</span>
                    </Button>
                  </div>
                )}

                {msg.status === 'done' && msg.abstained && (
                  <div className={isFreshFinding ? 'm-finding-new' : undefined}>
                    <AbstentionBlock
                      message={msg}
                      audioState={audioByMsg[msg.id]}
                      onRetryAudio={onRetryAudio}
                      totalFileCount={totalFileCount}
                      onIncludeAllFiles={onIncludeAllFiles}
                      onInspectPassage={onInspectAbstentionPassage}
                    />
                  </div>
                )}

                {msg.status === 'done' && !msg.abstained && (
                  <div className={isFreshFinding ? 'm-finding-new' : undefined}>
                    <AnswerBlock
                      message={msg}
                      audioState={audioByMsg[msg.id]}
                      onRetryAudio={onRetryAudio}
                      activeSource={activeSource}
                      onCitationClick={onCitationClick}
                      onViewExcerpts={onViewExcerpts}
                      onTogglePin={onTogglePin}
                      referenceLabel={referenceLabel}
                      onReference={onReferenceToPrimary ? handleRefAnswer : undefined}
                      speakReply={speakReply}
                    />
                  </div>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
