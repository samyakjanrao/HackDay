import { AlertCircle, RotateCcw, Pin } from 'lucide-react';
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
}) {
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

  return (
    <div className="mt-8 space-y-12">
      {pinnedOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-accent/20 bg-accent-soft px-4 py-2.5 text-[13px] text-accent">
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
        <p className="rounded-[12px] border border-dashed border-hairline-strong px-6 py-8 text-center text-[13.5px] text-ink-500">
          No pinned findings in this case yet. Pin a verified answer to save it here.
        </p>
      )}

      {visibleMessages.map((msg, idx) => {
        if (msg.kind === 'cross_case_reference') {
          return (
            <CrossCaseReferenceCard
              key={msg.id}
              entry={msg}
              targetCaseNumber={targetCaseNumber}
              onRemove={onRemoveCrossRef}
              onOpenSourceCase={onOpenSourceCase}
            />
          );
        }

        const isLatest = idx === visibleMessages.length - 1;
        const searchedCount = msg.scopeIds?.length ?? 0;
        const timeStr = formatClockTime(msg.askedAt);

        return (
          <article
            key={msg.id}
            id={`turn-${msg.id}`}
            aria-live={isLatest ? 'polite' : undefined}
            className="scroll-mt-6"
          >
            {/* Question Line — serif, no bubble, no avatar */}
            <h2 className="font-serif text-[22px] font-semibold leading-[30px] tracking-[-0.01em] text-ink-900">
              {msg.question}
            </h2>
            <p className="mt-1 text-[12px] leading-[18px] text-ink-500 tabular-nums">
              Searched {searchedCount} of {totalFileCount}{' '}
              {totalFileCount === 1 ? 'file' : 'files'}
              {timeStr ? ` · ${timeStr}` : ''}
            </p>

            {/* Body by status */}
            {msg.status === 'loading' && (
              <ThinkingState activeFileCount={searchedCount} />
            )}

            {msg.status === 'error' && (
              <div className="animate-rise-in mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-danger/20 bg-danger-soft px-4 py-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-danger">
                      Couldn&apos;t reach the evidence service.
                    </p>
                    {msg.error && (
                      <p className="mt-0.5 break-words font-mono text-[12px] leading-[18px] text-ink-700">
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
              <AbstentionBlock
                message={msg}
                audioState={audioByMsg[msg.id]}
                onRetryAudio={onRetryAudio}
                totalFileCount={totalFileCount}
                onIncludeAllFiles={onIncludeAllFiles}
                onInspectPassage={onInspectAbstentionPassage}
              />
            )}

            {msg.status === 'done' && !msg.abstained && (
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
              />
            )}
          </article>
        );
      })}
    </div>
  );
}
