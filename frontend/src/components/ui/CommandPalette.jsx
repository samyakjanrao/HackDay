import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  Plus,
  Printer,
  Clock,
  FileText,
  Pin,
  Trash2,
  FolderOpen,
  MessageSquare,
  Check,
  Columns2,
  ArrowLeftRight,
  Network,
  LogOut,
} from 'lucide-react';
import clsx from 'clsx';
import { getCaseStatusMeta } from '../../lib/format.js';

export default function CommandPalette({
  isOpen,
  onClose,
  cases = [],
  activeCase,
  pinnedOnly,
  splitOpen,
  onNewCase,
  onDeleteCurrentCase,
  onToggleSplitView,
  onSwapSplitPanes,
  onOpenGraph,
  onExportBrief,
  onOpenTimeline,
  onOpenEvidence,
  onTogglePinnedFilter,
  onSelectCase,
  onToggleFile,
  onJumpToQuestion,
  onSignOut,
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const itemRefs = useRef(new Map());

  useEffect(() => {
    if (!isOpen) return undefined;
    setQuery('');
    setActiveIndex(0);
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [isOpen]);

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (hay) => !q || String(hay || '').toLowerCase().includes(q);

    const hasActive = Boolean(activeCase);
    const canExport = Boolean(
      activeCase && (activeCase.files?.length > 0 || activeCase.messages?.length > 0),
    );
    const pinnedCount = (activeCase?.messages || []).filter(
      (m) => m.kind !== 'cross_case_reference' && m.status === 'done' && !m.abstained && m.pinned,
    ).length;

    const actions = [
      {
        id: 'act-new-case',
        group: 'Quick Actions',
        label: 'New case',
        hint: 'Create workspace',
        Icon: Plus,
        run: () => onNewCase(),
      },
      ...(hasActive
        ? [
            {
              id: 'act-open-graph',
              group: 'Quick Actions',
              label: 'Open Evidence Relationship Graph',
              hint: 'Map entities',
              Icon: Network,
              run: () => onOpenGraph?.(),
            },
          ]
        : []),
      {
        id: 'act-toggle-split',
        group: 'Quick Actions',
        label: splitOpen ? 'Close split view' : 'Toggle split view',
        hint: splitOpen ? 'Single pane' : 'Dual panes',
        Icon: Columns2,
        disabled: !splitOpen && cases.length < 2,
        run: () => onToggleSplitView?.(),
      },
      ...(splitOpen
        ? [
            {
              id: 'act-swap-split',
              group: 'Quick Actions',
              label: 'Swap split panes',
              hint: 'Flip Left / Right',
              Icon: ArrowLeftRight,
              run: () => onSwapSplitPanes?.(),
            },
          ]
        : []),
      ...(hasActive
        ? [
            {
              id: 'act-export',
              group: 'Quick Actions',
              label: 'Export forensic brief',
              hint: canExport ? 'Print / PDF' : 'No content yet',
              Icon: Printer,
              disabled: !canExport,
              run: () => onExportBrief(),
            },
            {
              id: 'act-timeline',
              group: 'Quick Actions',
              label: 'Open Timeline tab',
              hint: 'Chronological view',
              Icon: Clock,
              run: () => onOpenTimeline(),
            },
            {
              id: 'act-evidence',
              group: 'Quick Actions',
              label: 'Open Evidence tab',
              hint: 'Manage active files',
              Icon: FileText,
              run: () => onOpenEvidence(),
            },
            ...(pinnedCount > 0 || pinnedOnly
              ? [
                  {
                    id: 'act-pinned',
                    group: 'Quick Actions',
                    label: pinnedOnly ? 'Show all turns' : `Show pinned findings (${pinnedCount})`,
                    hint: 'Filter board',
                    Icon: Pin,
                    run: () => onTogglePinnedFilter(),
                  },
                ]
              : []),
            {
              id: 'act-delete-case',
              group: 'Quick Actions',
              label: `Delete ${activeCase.title}`,
              hint: 'Permanent',
              Icon: Trash2,
              danger: true,
              run: () => onDeleteCurrentCase(),
            },
          ]
        : []),
      ...(onSignOut
        ? [
            {
              id: 'act-sign-out',
              group: 'Quick Actions',
              label: 'Sign out',
              hint: 'End session',
              Icon: LogOut,
              run: () => onSignOut(),
            },
          ]
        : []),
    ].filter((item) => matches(`${item.label} ${item.hint}`));

    const caseItems = cases
      .filter((c) => {
        const statusLabel = getCaseStatusMeta(c.status).label;
        return matches(`${c.caseNumber} #${c.caseNumber} ${c.caseName} ${c.title} ${statusLabel}`);
      })
      .map((c) => {
        const statusMeta = getCaseStatusMeta(c.status);
        return {
          id: `case-${c.id}`,
          group: 'Switch Case',
          label: c.title,
          hint: statusMeta.label,
          statusDot: statusMeta.dotClass,
          isCurrent: c.id === activeCase?.id,
          Icon: FolderOpen,
          run: () => onSelectCase(c.id),
        };
      });

    const activeSet = new Set(activeCase?.activeIds || []);
    const evidenceItems = (activeCase?.files || [])
      .filter((f) => matches(`${f.name} ${f.type} ${f.evidence_id}`))
      .map((f) => {
        const isOn = activeSet.has(f.evidence_id);
        return {
          id: `ev-${f.evidence_id}`,
          group: 'Active Case Evidence',
          label: f.name,
          hint: isOn ? 'Active — click to exclude' : 'Inactive — click to include',
          checked: isOn,
          Icon: FileText,
          run: () => onToggleFile(f.evidence_id),
          keepOpen: true,
        };
      });

    const questionItems = (activeCase?.messages || [])
      .filter((m) => m.kind !== 'cross_case_reference' && matches(m.question))
      .map((m) => ({
        id: `msg-${m.id}`,
        group: 'Past Questions',
        label: m.question,
        hint: m.abstained ? 'Insufficient evidence' : m.pinned ? 'Pinned' : 'Jump to turn',
        Icon: MessageSquare,
        run: () => onJumpToQuestion(m.id),
      }));

    return [
      { title: 'Quick Actions', items: actions },
      { title: 'Switch Case', items: caseItems },
      { title: 'Active Case Evidence', items: evidenceItems },
      { title: 'Past Questions', items: questionItems },
    ].filter((sec) => sec.items.length > 0);
  }, [
    query,
    cases,
    activeCase,
    pinnedOnly,
    splitOpen,
    onNewCase,
    onDeleteCurrentCase,
    onToggleSplitView,
    onSwapSplitPanes,
    onOpenGraph,
    onExportBrief,
    onOpenTimeline,
    onOpenEvidence,
    onTogglePinnedFilter,
    onSelectCase,
    onToggleFile,
    onJumpToQuestion,
    onSignOut,
  ]);

  const flatItems = useMemo(
    () => sections.flatMap((s) => s.items).filter((i) => !i.disabled),
    [sections],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const target = flatItems[activeIndex];
    if (!target) return;
    const node = itemRefs.current.get(target.id);
    node?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, flatItems]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          flatItems.length ? (prev + 1) % flatItems.length : 0,
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          flatItems.length ? (prev - 1 + flatItems.length) % flatItems.length : 0,
        );
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = flatItems[activeIndex];
        if (!item) return;
        item.run();
        if (!item.keepOpen) onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, flatItems, activeIndex, onClose]);

  if (!isOpen) return null;

  let runningFlatIdx = -1;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-[#14171F]/28"
      />

      <div
        style={{
          boxShadow: '0 8px 30px rgba(20,23,31,.08), 0 1px 2px rgba(20,23,31,.04)',
        }}
        className="animate-rise-in relative z-10 flex max-h-[68vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-hairline bg-surface"
      >
        {/* Search Bar */}
        <div className="flex h-[52px] shrink-0 items-center gap-2.5 border-b border-hairline px-4">
          <Search className="h-4 w-4 shrink-0 text-ink-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search actions, cases, evidence, or past questions…"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-ink-900 placeholder:text-ink-400 outline-none"
          />
          <kbd className="rounded-[5px] border border-hairline bg-sunken px-1.5 py-0.5 font-mono text-[10px] text-ink-500">
            ESC
          </kbd>
        </div>

        {/* Grouped Results */}
        <div className="flex-1 overflow-y-auto px-2 py-2">
          {sections.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-ink-500">
              No matching commands or records.
            </p>
          ) : (
            sections.map((section) => (
              <div key={section.title} className="mb-2 last:mb-0">
                <div className="eyebrow px-2.5 pt-2 pb-1">{section.title}</div>
                <ul className="space-y-0.5">
                  {section.items.map((item) => {
                    if (!item.disabled) runningFlatIdx += 1;
                    const myIndex = item.disabled ? -1 : runningFlatIdx;
                    const isActive = !item.disabled && myIndex === activeIndex;
                    const Icon = item.Icon;

                    return (
                      <li key={item.id}>
                        <button
                          ref={(el) => {
                            if (el) itemRefs.current.set(item.id, el);
                            else itemRefs.current.delete(item.id);
                          }}
                          type="button"
                          disabled={item.disabled}
                          onMouseEnter={() => {
                            if (!item.disabled) setActiveIndex(myIndex);
                          }}
                          onClick={() => {
                            if (item.disabled) return;
                            item.run();
                            if (!item.keepOpen) onClose();
                          }}
                          className={clsx(
                            'flex w-full items-center justify-between gap-3 rounded-[8px] px-2.5 py-2 text-left text-[13.5px] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45',
                            isActive
                              ? item.danger
                                ? 'bg-danger-soft text-danger'
                                : 'bg-accent-soft text-ink-900'
                              : item.danger
                                ? 'text-danger hover:bg-danger-soft'
                                : 'text-ink-900 hover:bg-sunken',
                          )}
                        >
                          <span className="flex min-w-0 flex-1 items-center gap-2.5">
                            {typeof item.checked === 'boolean' ? (
                              <span
                                className={clsx(
                                  'flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border',
                                  item.checked
                                    ? 'border-accent bg-accent text-white'
                                    : 'border-hairline-strong bg-surface',
                                )}
                              >
                                {item.checked && <Check className="h-2.5 w-2.5" strokeWidth={2.75} />}
                              </span>
                            ) : (
                              <Icon
                                className={clsx(
                                  'h-4 w-4 shrink-0',
                                  item.danger
                                    ? 'text-danger'
                                    : isActive
                                      ? 'text-accent'
                                      : 'text-ink-500',
                                )}
                              />
                            )}
                            <span className="truncate font-medium">{item.label}</span>
                            {item.statusDot && (
                              <span
                                aria-hidden="true"
                                className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', item.statusDot)}
                              />
                            )}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-ink-500">
                            {item.isCurrent ? 'Current' : item.hint}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
