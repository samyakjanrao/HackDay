import { useState, useMemo } from 'react';
import {
  Terminal,
  FileText,
  MessageSquare,
  Image as ImageIcon,
  Copy,
  Check,
  CheckCircle2,
  CornerDownLeft,
  ArrowUpLeft,
} from 'lucide-react';
import clsx from 'clsx';
import { splitSourceId } from '../../lib/citations.js';
import { inferEvidenceType } from '../../lib/format.js';
import { ENTITY_STYLES, tokenizeEntities } from '../../lib/entities.js';
import Button from '../ui/Button.jsx';

function getTypeIcon(type) {
  switch (type) {
    case 'log':
      return Terminal;
    case 'message':
      return MessageSquare;
    case 'image':
      return ImageIcon;
    default:
      return FileText;
  }
}

export default function ExcerptCard({
  source,
  text,
  fileMeta,
  citedInAnswer = false,
  highlightEntities = true,
  isFocused = false,
  flashKey = 0,
  onAskAboutSource,
  referenceLabel,
  onReference,
  cardRef,
}) {
  const [copied, setCopied] = useState(false);
  const { filename, chunk } = splitSourceId(source);
  const resolvedType = fileMeta?.type || inferEvidenceType(filename);
  const Icon = getTypeIcon(resolvedType);
  const isImage = resolvedType === 'image';
  const hasText = typeof text === 'string' && text.trim().length > 0;

  const tokenized = useMemo(() => {
    if (!hasText || !highlightEntities) return null;
    return tokenizeEntities(text);
  }, [hasText, highlightEntities, text]);

  const handleCopy = async () => {
    if (!hasText) return;
    const payload = `[${source}]\n${text}`;
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      const el = document.createElement('textarea');
      el.value = payload;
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

  return (
    <article
      ref={cardRef}
      key={isFocused ? `${source}-${flashKey}` : source}
      data-source={source}
      data-exhibit={filename}
      data-locator={source}
      data-hash={fileMeta?.sha256 || undefined}
      className={clsx(
        'rounded-[12px] border p-4 transition-colors duration-150 bg-surface',
        isFocused ? 'border-accent/40 animate-excerpt-flash' : 'border-hairline',
      )}
    >
      {/* Filename & Actions Row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Icon className="h-3.5 w-3.5 shrink-0 text-ink-500" />
            <span className="truncate text-[13px] font-semibold leading-[18px] text-ink-900">
              {filename}
            </span>
            {fileMeta?.evidence_id && (
              <span className="shrink-0 rounded-[4px] bg-sunken px-1.5 py-0.5 font-mono text-[10.5px] text-ink-500">
                {fileMeta.evidence_id}
              </span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-accent">
              {source}
            </span>
            {citedInAnswer && (
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-verified">
                <CheckCircle2 className="h-3 w-3" />
                Cited in answer
              </span>
            )}
          </div>
        </div>

        {hasText && (
          <div className="flex shrink-0 items-center gap-1">
            {onReference && referenceLabel && (
              <button
                type="button"
                onClick={onReference}
                title="Add read-only reference card in primary case"
                className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-accent/25 bg-accent-soft px-2 font-mono text-[10.5px] font-medium text-accent transition-colors hover:bg-accent-soft-hover cursor-pointer"
              >
                <ArrowUpLeft className="h-3 w-3" />
                <span>{referenceLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              aria-label={`Copy excerpt ${source}`}
              title="Copy excerpt"
              className={clsx(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border transition-colors cursor-pointer',
                copied
                  ? 'border-verified/30 bg-verified-soft text-verified'
                  : 'border-transparent text-ink-500 hover:bg-sunken hover:text-ink-900',
              )}
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        )}
      </div>

      {/* Body */}
      {hasText ? (
        <div className="mt-3">
          <div className="eyebrow mb-1.5">
            {isImage ? 'Image evidence · caption / OCR' : 'Verbatim excerpt'}
          </div>
          <div className="rounded-[8px] border-l-2 border-accent bg-sunken px-3 py-2.5">
            <pre className="m-0 whitespace-pre-wrap break-words font-mono text-[13px] leading-[22px] text-ink-900">
              {tokenized
                ? tokenized.map((tok, i) =>
                    tok.type === 'text' ? (
                      <span key={i}>{tok.value}</span>
                    ) : (
                      <span key={i} className={ENTITY_STYLES[tok.type]}>
                        {tok.value}
                      </span>
                    ),
                  )
                : text}
            </pre>
          </div>
        </div>
      ) : (
        <div className="mt-3 rounded-[8px] bg-sunken px-3 py-3 text-[13px] leading-[20px] text-ink-500">
          <p>
            Excerpt text wasn&apos;t returned for this citation
            {chunk ? ` (#${chunk})` : ''}.
          </p>
          {onAskAboutSource && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 -ml-2 text-accent hover:text-accent-hover"
              onClick={() => onAskAboutSource(source)}
            >
              <CornerDownLeft className="h-3.5 w-3.5" />
              <span>Ask about this source</span>
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
