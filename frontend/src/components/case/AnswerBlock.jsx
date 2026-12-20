import { useState } from 'react';
import { Copy, Check, FileText, Pin, ArrowUpLeft, Square, Volume2 } from 'lucide-react';
import clsx from 'clsx';
import Button from '../ui/Button.jsx';
import Tooltip from '../ui/Tooltip.jsx';
import CitationBadge from '../ui/CitationBadge.jsx';
import AudioPlayerBar from './AudioPlayerBar.jsx';
import { parseCitedDocument, splitSourceId } from '../../lib/citations.js';

export default function AnswerBlock({
  message,
  audioState,
  onRetryAudio,
  activeSource,
  onCitationClick,
  onViewExcerpts,
  onTogglePin,
  referenceLabel,
  onReference,
  speakReply,
}) {
  const [copied, setCopied] = useState(false);
  const [hoveredSource, setHoveredSource] = useState(null);

  const excerptMap = new Map(
    (message.excerpts || []).map((ex) => [ex.source, ex.text]),
  );

  const parsed = parseCitedDocument(message.answer, message.citations);
  const uniqueSources = parsed.orderedSources;
  const sourceCount = uniqueSources.length;
  const isUncited = !message.abstained && sourceCount === 0;
  const isPinned = Boolean(message.pinned);

  const handleCopyAnswer = async () => {
    const text = message.answer || '';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const firstCitation = uniqueSources[0]?.source || '';
  const firstExhibit = firstCitation ? firstCitation.split('#')[0] : 'Verified answer';

  return (
    <div
      className="space-y-6"
      data-exhibit={firstExhibit}
      data-locator={firstCitation || 'Verified answer'}
    >
      {/* Answer Body */}
      <div className="body-lg fq-prose text-ink-900">
        {parsed.paragraphs.map((segments, pIdx) => (
          <p key={pIdx}>
            {segments.map((seg, sIdx) => {
              if (seg.type === 'text') {
                return <span key={sIdx}>{seg.value}</span>;
              }
              return (
                <span
                  key={`${seg.value}-${sIdx}`}
                  onMouseEnter={() => setHoveredSource(seg.value)}
                  onMouseLeave={() =>
                    setHoveredSource((prev) => (prev === seg.value ? null : prev))
                  }
                >
                  <CitationBadge
                    source={seg.value}
                    number={seg.number}
                    excerptText={excerptMap.get(seg.value)}
                    active={activeSource === seg.value || hoveredSource === seg.value}
                    onClick={(src) => onCitationClick(src, message, parsed.orderedSources)}
                  />
                </span>
              );
            })}
            {pIdx === parsed.paragraphs.length - 1 &&
              parsed.trailingCitations.map((item) => (
                <span
                  key={`tail-${item.source}`}
                  onMouseEnter={() => setHoveredSource(item.source)}
                  onMouseLeave={() =>
                    setHoveredSource((prev) => (prev === item.source ? null : prev))
                  }
                >
                  <CitationBadge
                    source={item.source}
                    number={item.number}
                    excerptText={excerptMap.get(item.source)}
                    active={activeSource === item.source || hoveredSource === item.source}
                    onClick={(src) => onCitationClick(src, message, parsed.orderedSources)}
                  />
                </span>
              ))}
          </p>
        ))}
      </div>

      {/* Compact TTS Audio Pill */}
      <AudioPlayerBar
        audioState={audioState}
        onRetry={() => onRetryAudio?.(message.id, message.answer)}
      />

      {/* Sources Card Grid (highlights on matching inline citation hover) */}
      {sourceCount > 0 && (
        <div className="space-y-3 pt-1">
          <span className="label-text block">Sources</span>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5">
            {uniqueSources.map((item) => {
              const { filename, chunk } = splitSourceId(item.source);
              const excerpt = excerptMap.get(item.source);
              const snippet = excerpt ? excerpt.replace(/\s+/g, ' ').trim() : '';
              const isHighlighted =
                activeSource === item.source || hoveredSource === item.source;

              return (
                <button
                  key={item.source}
                  type="button"
                  onMouseEnter={() => setHoveredSource(item.source)}
                  onMouseLeave={() =>
                    setHoveredSource((prev) => (prev === item.source ? null : prev))
                  }
                  onClick={() => onCitationClick(item.source, message, parsed.orderedSources)}
                  className={clsx(
                    'flex w-full flex-col rounded-[14px] border px-3.5 py-3 text-left transition-[border-color,background-color,box-shadow] duration-150 cursor-pointer',
                    isHighlighted
                      ? 'border-accent bg-accent-soft shadow-[var(--shadow-xs)]'
                      : 'border-hairline bg-surface hover:border-hairline-strong hover:bg-[var(--bg-hover)]',
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="mono-text truncate text-[12px] text-ink-900">
                      {filename}
                    </span>
                    <span className="small-text shrink-0 text-[12px] text-ink-400 tabular-nums">
                      {chunk ? `#${chunk}` : `[${item.number}]`}
                    </span>
                  </div>
                  {snippet && (
                    <p className="small-text mt-2 line-clamp-2 border-l-2 border-accent pl-2.5 text-[12.5px] leading-[18px] text-ink-500">
                      {snippet}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Status & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {isUncited ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1 text-[12px] font-medium text-warning">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-warning" />
            Uncited response
          </span>
        ) : (
          <Tooltip content="Every statement is linked to a verbatim excerpt">
            <span className="small-text inline-flex cursor-default items-center gap-1.5 font-medium text-verified">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-verified" />
              Verified · {sourceCount} {sourceCount === 1 ? 'source' : 'sources'}
            </span>
          </Tooltip>
        )}

        <div className="flex items-center gap-1">
          {speakReply?.isSupported && (() => {
            const isThisTurn =
              speakReply.speakingTurnId === message.id &&
              (speakReply.status === 'loading' || speakReply.status === 'speaking');
            return (
              <button
                type="button"
                onClick={() =>
                  isThisTurn
                    ? speakReply.stop()
                    : speakReply.speak(message.id, message.answer)
                }
                aria-label={isThisTurn ? 'Stop listening to answer' : 'Listen to answer'}
                className={clsx(
                  'inline-flex h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors cursor-pointer',
                  isThisTurn
                    ? 'border-accent/30 bg-accent-soft text-accent hover:bg-accent-soft-hover'
                    : 'border-hairline bg-surface text-ink-700 hover:border-hairline-strong hover:bg-[var(--bg-hover)] hover:text-ink-900',
                )}
              >
                {isThisTurn ? (
                  <>
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Listen</span>
                  </>
                )}
              </button>
            );
          })()}

          {onReference && referenceLabel && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onReference(message, uniqueSources)}
              className="text-accent hover:bg-accent-soft hover:text-accent"
            >
              <ArrowUpLeft className="h-3.5 w-3.5" />
              <span>{referenceLabel}</span>
            </Button>
          )}

          {sourceCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onViewExcerpts(message, parsed.orderedSources)}
            >
              <FileText className="h-3.5 w-3.5 text-ink-500" />
              <span>Excerpts ({sourceCount})</span>
            </Button>
          )}

          <Tooltip content={isPinned ? 'Unpin finding' : 'Pin finding'}>
            <Button
              variant="ghost"
              size={isPinned ? 'sm' : 'icon'}
              aria-label={isPinned ? 'Unpin finding' : 'Pin finding'}
              aria-pressed={isPinned}
              onClick={() => onTogglePin?.(message.id)}
              className={clsx(
                isPinned && 'border-accent/25 bg-accent-soft text-accent hover:bg-accent-soft-hover',
              )}
            >
              <Pin className={clsx('h-3.5 w-3.5', isPinned ? 'text-accent' : 'text-ink-500')} />
              {isPinned && <span>Pinned</span>}
            </Button>
          </Tooltip>

          <Tooltip content={copied ? 'Copied' : 'Copy answer'}>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Copy answer"
              onClick={handleCopyAnswer}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-verified" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-ink-500" />
              )}
            </Button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}
