import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  FileText,
  ArrowLeftRight,
  X,
  ChevronDown,
  Check,
  ArrowUpLeft,
  Sparkles,
} from 'lucide-react';
import clsx from 'clsx';
import UploadHero from './UploadHero.jsx';
import CaseBrief from './CaseBrief.jsx';
import SampleQuestions from './SampleQuestions.jsx';
import Conversation from './Conversation.jsx';
import Composer from './Composer.jsx';
import EvidenceList from '../evidence/EvidenceList.jsx';
import ExcerptCard from '../evidence/ExcerptCard.jsx';
import { splitSourceId } from '../../lib/citations.js';
import { sampleQuestions } from '../../services/mockData.js';

export default function CasePane({
  caseData,
  role, // 'primary' | 'reference'
  primaryCase,
  allCases = [],
  draft = '',
  briefCollapsed = false,
  isUploading = false,
  audioByMsg = {},
  highlightEntities = true,
  onToggleHighlightEntities,
  onChangeDraft,
  onToggleBriefCollapsed,
  onAsk,
  onRetry,
  onRetryAudio,
  onTogglePinMessage,
  onUploadFiles,
  onOpenCamera,
  onToggleEvidence,
  onSelectAllEvidence,
  onClearEvidence,
  onSwitchReferenceCase,
  onSwapPanes,
  onCloseSplit,
  onReferenceToPrimary,
  onRemoveCrossRef,
  onOpenSourceCase,
  onNotify,
}) {
  const isPrimary = role === 'primary';
  const isReference = role === 'reference';

  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [inspector, setInspector] = useState(null); // { focusedSource, items, flashKey, subtitle }
  const [selectionPill, setSelectionPill] = useState(null); // { text, top, left, meta }

  const scrollRef = useRef(null);
  const evidencePopoverRef = useRef(null);
  const switcherRef = useRef(null);
  const flashCounterRef = useRef(1);

  const files = caseData?.files || [];
  const activeIds = caseData?.activeIds || [];
  const activeCount = files.filter((f) => activeIds.includes(f.evidence_id)).length;
  const totalCount = files.length;
  const messages = caseData?.messages || [];
  const nonRefMessages = messages.filter((m) => m.kind !== 'cross_case_reference');
  const isInFlight = nonRefMessages.some((m) => m.status === 'loading');
  const chips = sampleQuestions(caseData?.id, files);
  const fileByName = new Map(files.map((f) => [f.name, f]));

  const referenceLabel =
    isReference && primaryCase ? `Ref → #${primaryCase.caseNumber}` : null;

  // Reset inline drawers when reference case switches
  useEffect(() => {
    setInspector(null);
    setEvidenceOpen(false);
    setSelectionPill(null);
  }, [caseData?.id]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!evidenceOpen && !switcherOpen) return undefined;
    const handleOutside = (e) => {
      if (evidenceOpen && evidencePopoverRef.current && !evidencePopoverRef.current.contains(e.target)) {
        setEvidenceOpen(false);
      }
      if (switcherOpen && switcherRef.current && !switcherRef.current.contains(e.target)) {
        setSwitcherOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setEvidenceOpen(false);
        setSwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [evidenceOpen, switcherOpen]);

  // Text-highlight floating "Reference in Case A" pill inside Reference Pane
  const evaluateSelection = useCallback(() => {
    if (!isReference || !scrollRef.current || !primaryCase) {
      setSelectionPill(null);
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setSelectionPill(null);
      return;
    }
    const rawText = sel.toString().trim();
    if (rawText.length < 3) {
      setSelectionPill(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const common = range.commonAncestorContainer;
    const hostEl = common.nodeType === 1 ? common : common.parentElement;
    if (!hostEl || !scrollRef.current.contains(hostEl)) {
      setSelectionPill(null);
      return;
    }

    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setSelectionPill(null);
      return;
    }

    const sourceContainer = hostEl.closest?.('[data-exhibit], [data-source]');
    const exhibitName =
      sourceContainer?.getAttribute('data-exhibit') ||
      (sourceContainer?.getAttribute('data-source') || '').split('#')[0] ||
      'Highlighted passage';
    const locator =
      sourceContainer?.getAttribute('data-locator') ||
      sourceContainer?.getAttribute('data-source') ||
      caseData.title;
    const fileHash =
      sourceContainer?.getAttribute('data-hash') ||
      fileByName.get(exhibitName)?.sha256 ||
      null;

    setSelectionPill({
      text: rawText,
      top: Math.max(12, rect.top - 40),
      left: Math.max(12, Math.min(window.innerWidth - 220, rect.left + rect.width / 2 - 90)),
      meta: { exhibitName, locator, fileHash },
    });
  }, [isReference, primaryCase, caseData?.title, fileByName]);

  useEffect(() => {
    if (!isReference) return undefined;
    const onMouseUp = () => setTimeout(evaluateSelection, 10);
    const onSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) setSelectionPill(null);
    };
    const onScroll = () => setSelectionPill(null);

    const scroller = scrollRef.current;
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('selectionchange', onSelectionChange);
    scroller?.addEventListener('scroll', onScroll);
    return () => {
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('selectionchange', onSelectionChange);
      scroller?.removeEventListener('scroll', onScroll);
    };
  }, [isReference, evaluateSelection]);

  const handleSendRefFromSelection = () => {
    if (!selectionPill || !onReferenceToPrimary) return;
    onReferenceToPrimary({
      sourceCaseId: caseData.id,
      sourceCaseNumber: caseData.caseNumber,
      sourceCaseName: caseData.caseName,
      exhibitName: selectionPill.meta.exhibitName,
      locator: selectionPill.meta.locator,
      fileHash: selectionPill.meta.fileHash,
      quote: selectionPill.text,
    });
    window.getSelection()?.removeAllRanges();
    setSelectionPill(null);
  };

  const openInspectorForMessage = (focusedSource, message, orderedSources = []) => {
    const excerptLookup = new Map((message.excerpts || []).map((ex) => [ex.source, ex.text]));
    const sourceOrder = [];
    const seen = new Set();

    for (const entry of orderedSources || []) {
      if (entry?.source && !seen.has(entry.source)) {
        seen.add(entry.source);
        sourceOrder.push(entry.source);
      }
    }
    for (const ex of message.excerpts || []) {
      if (ex?.source && !seen.has(ex.source)) {
        seen.add(ex.source);
        sourceOrder.push(ex.source);
      }
    }
    if (focusedSource && !seen.has(focusedSource)) {
      sourceOrder.unshift(focusedSource);
    }

    setInspector({
      focusedSource: focusedSource || sourceOrder[0] || null,
      flashKey: ++flashCounterRef.current,
      subtitle: `${sourceOrder.length} ${sourceOrder.length === 1 ? 'source' : 'sources'} cited`,
      items: sourceOrder.map((src) => ({
        source: src,
        text: excerptLookup.get(src) || '',
        citedInAnswer: true,
      })),
    });
  };

  const openInspectorForBrief = (focusedSource, numberMap) => {
    if (!caseData?.brief) return;
    const briefExcerpts = caseData.brief.excerpts || {};
    const ordered = numberMap ? Array.from(numberMap.keys()) : [];
    const allSources = Array.from(
      new Set([...ordered, ...(caseData.brief.citations || []), focusedSource]),
    ).filter(Boolean);
    setInspector({
      focusedSource,
      flashKey: ++flashCounterRef.current,
      subtitle: 'Case Brief citations',
      items: allSources.map((src) => ({
        source: src,
        text: briefExcerpts[src]?.text || '',
        citedInAnswer: false,
      })),
    });
  };

  const openInspectorForAbstention = (focusedSource, passages = []) => {
    setInspector({
      focusedSource,
      flashKey: ++flashCounterRef.current,
      subtitle: 'Closest passages (not sufficient)',
      items: passages.map((ex) => ({
        source: ex.source,
        text: ex.text || '',
        citedInAnswer: false,
      })),
    });
  };

  const handleReferenceFromExcerpt = (source, text, fileMeta) => {
    if (!onReferenceToPrimary) return;
    const { filename } = splitSourceId(source);
    onReferenceToPrimary({
      sourceCaseId: caseData.id,
      sourceCaseNumber: caseData.caseNumber,
      sourceCaseName: caseData.caseName,
      exhibitName: filename || fileMeta?.name || source,
      locator: source,
      fileHash: fileMeta?.sha256 || null,
      quote: text,
    });
  };

  const otherCases = allCases.filter((c) => c.id !== primaryCase?.id);

  return (
    <section
      aria-label={`${isPrimary ? 'Primary' : 'Reference'} pane: ${caseData.title}`}
      className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-canvas"
    >
      {/* Color-Coded Strict Pane Header */}
      <header
        className={clsx(
          'flex h-11 shrink-0 items-center justify-between gap-2 border-b border-hairline border-t-2 bg-surface px-3.5',
          isPrimary ? 'border-t-accent' : 'border-t-amber',
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          {isReference ? (
            <div ref={switcherRef} className="relative min-w-0">
              <button
                type="button"
                onClick={() => setSwitcherOpen((prev) => !prev)}
                aria-haspopup="listbox"
                aria-expanded={switcherOpen}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber/20 bg-amber-soft px-2 py-0.5 font-mono text-[10.5px] font-semibold text-amber hover:bg-[#F9ECCE] cursor-pointer"
              >
                <span className="truncate">
                  REFERENCE · Case #{caseData.caseNumber}
                </span>
                <ChevronDown className="h-3 w-3 shrink-0" />
              </button>

              {switcherOpen && (
                <ul
                  role="listbox"
                  aria-label="Switch reference case"
                  style={{
                    boxShadow: '0 8px 30px rgba(20,23,31,.08), 0 1px 2px rgba(20,23,31,.04)',
                  }}
                  className="animate-rise-in absolute left-0 top-full z-40 mt-1.5 w-[240px] rounded-[10px] border border-hairline bg-surface p-1"
                >
                  {otherCases.map((opt) => {
                    const selected = opt.id === caseData.id;
                    return (
                      <li key={opt.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            onSwitchReferenceCase?.(opt.id);
                            setSwitcherOpen(false);
                          }}
                          className={clsx(
                            'flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer',
                            selected
                              ? 'bg-amber-soft font-medium text-amber'
                              : 'text-ink-700 hover:bg-sunken hover:text-ink-900',
                          )}
                        >
                          <span className="truncate">{opt.title}</span>
                          {selected && <Check className="h-3.5 w-3.5 shrink-0 text-amber" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <span className="inline-flex shrink-0 items-center rounded-full border border-accent/20 bg-accent-soft px-2 py-0.5 font-mono text-[10.5px] font-semibold text-accent">
              PRIMARY · Case #{caseData.caseNumber}
            </span>
          )}

          <span className="truncate font-serif text-[13.5px] font-semibold text-ink-900">
            {caseData.caseName}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {/* Per-Pane Evidence Popover */}
          <div ref={evidencePopoverRef} className="relative">
            <button
              type="button"
              onClick={() => setEvidenceOpen((prev) => !prev)}
              aria-expanded={evidenceOpen}
              className={clsx(
                'inline-flex h-7 items-center gap-1 rounded-[7px] border px-2 text-[11.5px] font-medium transition-colors cursor-pointer',
                evidenceOpen
                  ? 'border-hairline-strong bg-sunken text-ink-900'
                  : 'border-transparent text-ink-700 hover:bg-sunken hover:text-ink-900',
              )}
            >
              <FileText className="h-3.5 w-3.5 text-ink-500" />
              <span className="tabular-nums">
                {activeCount}/{totalCount}
              </span>
            </button>

            {evidenceOpen && (
              <div
                style={{
                  boxShadow: '0 8px 30px rgba(20,23,31,.08), 0 1px 2px rgba(20,23,31,.04)',
                }}
                className="animate-rise-in absolute right-0 top-full z-40 mt-1.5 flex max-h-[420px] w-[320px] flex-col overflow-hidden rounded-xl border border-hairline bg-surface"
              >
                <div className="flex items-center justify-between border-b border-hairline px-3.5 py-2">
                  <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wide text-ink-500">
                    Case #{caseData.caseNumber} Evidence
                  </span>
                  <button
                    type="button"
                    onClick={() => setEvidenceOpen(false)}
                    aria-label="Close evidence popover"
                    className="rounded p-0.5 text-ink-400 hover:bg-sunken hover:text-ink-900 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-hidden">
                  <EvidenceList
                    key={caseData.id}
                    files={files}
                    activeIds={activeIds}
                    onToggleFile={(evidenceId) => onToggleEvidence(caseData.id, evidenceId)}
                    onSelectAll={() => onSelectAllEvidence(caseData.id)}
                    onSelectNone={() => onClearEvidence(caseData.id)}
                    onUploadFiles={(incoming, focus) => onUploadFiles(caseData.id, incoming, focus)}
                    onOpenCamera={() => {
                      setEvidenceOpen(false);
                      onOpenCamera(caseData.id);
                    }}
                    isUploading={isUploading}
                  />
                </div>
              </div>
            )}
          </div>

          {isReference && (
            <>
              <button
                type="button"
                onClick={onSwapPanes}
                title="Swap panes"
                aria-label="Swap panes"
                className="flex h-7 w-7 items-center justify-center rounded-[7px] text-ink-500 transition-colors hover:bg-sunken hover:text-ink-900 cursor-pointer"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onCloseSplit}
                title="Close split view"
                aria-label="Close split view"
                className="flex h-7 w-7 items-center justify-center rounded-[7px] text-ink-500 transition-colors hover:bg-sunken hover:text-ink-900 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Scrollable Pane Body */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-6"
      >
        <div className="mx-auto w-full max-w-[640px]">
          {totalCount === 0 ? (
            <UploadHero
              key={caseData.id}
              onUploadFiles={(incoming, focus) => onUploadFiles(caseData.id, incoming, focus)}
              onOpenCamera={() => onOpenCamera(caseData.id)}
              isUploading={isUploading}
            />
          ) : (
            <>
              <CaseBrief
                brief={caseData.brief}
                fileCount={totalCount}
                collapsed={briefCollapsed}
                onToggleCollapse={() => onToggleBriefCollapsed(caseData.id)}
                activeSource={inspector?.focusedSource || null}
                onCitationClick={openInspectorForBrief}
              />

              {nonRefMessages.length === 0 && (
                <SampleQuestions
                  questions={chips}
                  disabled={isInFlight}
                  onPick={(q) => onAsk(caseData.id, q)}
                />
              )}
            </>
          )}

          <Conversation
            messages={messages}
            audioByMsg={audioByMsg}
            onRetryAudio={onRetryAudio}
            totalFileCount={totalCount}
            targetCaseNumber={isPrimary ? caseData.caseNumber : undefined}
            referenceLabel={referenceLabel}
            onReferenceToPrimary={isReference ? onReferenceToPrimary : undefined}
            sourceCase={caseData}
            onRemoveCrossRef={
              isPrimary ? (refId) => onRemoveCrossRef?.(caseData.id, refId) : undefined
            }
            onOpenSourceCase={isPrimary ? onOpenSourceCase : undefined}
            activeSource={inspector?.focusedSource || null}
            onCitationClick={openInspectorForMessage}
            onViewExcerpts={(msg, ordered) =>
              openInspectorForMessage(ordered?.[0]?.source, msg, ordered)
            }
            onTogglePin={(messageId) => onTogglePinMessage(caseData.id, messageId)}
            onIncludeAllFiles={() => onSelectAllEvidence(caseData.id)}
            onInspectAbstentionPassage={openInspectorForAbstention}
            onRetry={(msg) => onRetry(caseData.id, msg)}
          />
        </div>
      </div>

      {/* Inline Per-Pane Excerpt Inspector Drawer (bottom sheet inside pane) */}
      {inspector && (
        <div className="max-h-[42%] shrink-0 overflow-hidden border-t border-hairline bg-surface flex flex-col">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline px-3.5 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="font-serif text-[13.5px] font-semibold text-ink-900">
                Source Excerpts
              </span>
              <span className="truncate text-[11.5px] text-ink-500">
                {inspector.subtitle}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                role="switch"
                aria-checked={highlightEntities}
                onClick={onToggleHighlightEntities}
                className={clsx(
                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium cursor-pointer',
                  highlightEntities
                    ? 'border-accent/25 bg-accent-soft text-accent'
                    : 'border-hairline bg-surface text-ink-500',
                )}
              >
                <Sparkles className="h-2.5 w-2.5" />
                <span>Entities</span>
              </button>
              <button
                type="button"
                onClick={() => setInspector(null)}
                aria-label="Close source excerpts"
                className="flex h-6 w-6 items-center justify-center rounded text-ink-400 hover:bg-sunken hover:text-ink-900 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5">
            {inspector.items.map((item) => {
              const { filename } = splitSourceId(item.source);
              const fileMeta = fileByName.get(filename);
              return (
                <ExcerptCard
                  key={item.source}
                  source={item.source}
                  text={item.text}
                  fileMeta={fileMeta}
                  citedInAnswer={item.citedInAnswer}
                  highlightEntities={highlightEntities}
                  isFocused={item.source === inspector.focusedSource}
                  flashKey={inspector.flashKey}
                  referenceLabel={referenceLabel}
                  onReference={
                    isReference && item.text
                      ? () => handleReferenceFromExcerpt(item.source, item.text, fileMeta)
                      : undefined
                  }
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Independent Per-Pane Composer */}
      <Composer
        caseId={caseData.id}
        value={draft}
        onChange={(val) => onChangeDraft(caseData.id, val)}
        onSubmit={(question, opts) => onAsk(caseData.id, question, opts)}
        activeCount={activeCount}
        totalCount={totalCount}
        isInFlight={isInFlight}
        onOpenEvidence={() => setEvidenceOpen(true)}
        onOpenCamera={() => onOpenCamera(caseData.id)}
        onNotify={onNotify}
      />

      {/* Floating Selection Pill in Reference Pane */}
      {isReference &&
        selectionPill &&
        primaryCase &&
        createPortal(
          <button
            type="button"
            onMouseDown={(e) => {
              // Prevent clearing selection before click completes
              e.preventDefault();
            }}
            onClick={handleSendRefFromSelection}
            style={{
              position: 'fixed',
              top: selectionPill.top,
              left: selectionPill.left,
              boxShadow: '0 8px 30px rgba(20,23,31,.12), 0 1px 2px rgba(20,23,31,.06)',
            }}
            className="z-[90] inline-flex items-center gap-1.5 rounded-full border border-amber/30 bg-surface px-3 py-1.5 text-[12px] font-medium text-ink-900 transition-colors hover:bg-amber-soft hover:text-amber cursor-pointer"
          >
            <ArrowUpLeft className="h-3.5 w-3.5 text-amber" />
            <span>Reference in Case #{primaryCase.caseNumber}</span>
          </button>,
          document.body,
        )}
    </section>
  );
}
