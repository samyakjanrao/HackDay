import { useState } from 'react';
import { Copy, Check, FileText, Pin, ArrowUpLeft } from 'lucide-react';
import clsx from 'clsx';
import Button from '../ui/Button.jsx';
import Tooltip from '../ui/Tooltip.jsx';
import CitationBadge from '../ui/CitationBadge.jsx';
import AudioPlayerBar from './AudioPlayerBar.jsx';
import { parseCitedDocument } from '../../lib/citations.js';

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
}) {
  const [copied, setCopied] = useState(false);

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
      className="animate-rise-in mt-3"
      data-exhibit={firstExhibit}
      data-locator={firstCitation || 'Verified answer'}
    >
      {/* Answer Body */}
      <div className="space-y-3.5 text-[16px] leading-[28px] text-ink-900">
        {parsed.paragraphs.map((segments, pIdx) => (
          <p key={pIdx}>
            {segments.map((seg, sIdx) => {
              if (seg.type === 'text') {
                return <span key={sIdx}>{seg.value}</span>;
              }
              return (
                <CitationBadge
                  key={`${seg.value}-${sIdx}`}
                  source={seg.value}
                  number={seg.number}
                  excerptText={excerptMap.get(seg.value)}
                  active={activeSource === seg.value}
                  onClick={(src) => onCitationClick(src, message, parsed.orderedSources)}
                />
              );
            })}
            {pIdx === parsed.paragraphs.length - 1 &&
              parsed.trailingCitations.map((item) => (
                <CitationBadge
                  key={`tail-${item.source}`}
                  source={item.source}
                  number={item.number}
                  excerptText={excerptMap.get(item.source)}
                  active={activeSource === item.source}
                  onClick={(src) => onCitationClick(src, message, parsed.orderedSources)}
                />
              ))}
          </p>
        ))}
      </div>

      {/* Compact audio player when Speaking Mode synthesized this answer */}
      <AudioPlayerBar
        audioState={audioState}
        onRetry={() => onRetryAudio?.(message.id, message.answer)}
      />

      {/* Status Row */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-1">
        {isUncited ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-abstain-border bg-abstain-soft px-2.5 py-1 text-[12px] font-medium text-abstain">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-abstain" />
            Uncited response
          </span>
        ) : (
          <Tooltip content="Every statement is linked to a verbatim excerpt">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-verified cursor-default">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-verified" />
              Verified · {sourceCount} {sourceCount === 1 ? 'source' : 'sources'}
            </span>
          </Tooltip>
        )}

        <div className="flex items-center gap-1">
          {onReference && referenceLabel && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onReference(message, uniqueSources)}
              className="text-amber hover:bg-amber-soft hover:text-amber"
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
              <span>View excerpts ({sourceCount})</span>
            </Button>
          )}

          <Tooltip content={isPinned ? 'Unpin finding' : 'Pin finding to case board'}>
            <Button
              variant="ghost"
              size={isPinned ? 'sm' : 'icon'}
              aria-label={isPinned ? 'Unpin finding' : 'Pin finding to case board'}
              aria-pressed={isPinned}
              onClick={() => onTogglePin?.(message.id)}
              className={clsx(
                isPinned && 'bg-accent-soft text-accent hover:bg-accent-soft-hover hover:text-accent',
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
