import { useEffect, useMemo, useState } from 'react';
import { Network, Search, X } from 'lucide-react';
import clsx from 'clsx';
import { buildCaseGraph } from '../../lib/graphBuilder.js';
import EvidenceGraph from '../graph/EvidenceGraph.jsx';

const FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'document', label: 'Files' },
  { id: 'message', label: 'Findings' },
  { id: 'person', label: 'People' },
  { id: 'location', label: 'Locations' },
  { id: 'event', label: 'Events' },
  { id: 'reference', label: 'References' },
];

export default function EvidenceGraphModal({
  isOpen,
  activeCase,
  onClose,
  onViewInInspector,
}) {
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isOpen) return undefined;
    setTypeFilter('all');
    setSearchQuery('');
    const onKey = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, activeCase?.id, onClose]);

  const rawGraph = useMemo(
    () =>
      isOpen
        ? buildCaseGraph(activeCase)
        : { nodes: [], edges: [], stats: { totalNodes: 0, totalEdges: 0, byType: {} } },
    [isOpen, activeCase],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const keptIds = new Set();
    for (const node of rawGraph.nodes) {
      const passType =
        typeFilter === 'all' || node.type === typeFilter || node.type === 'case';
      const passSearch =
        !q ||
        node.label.toLowerCase().includes(q) ||
        node.type.toLowerCase().includes(q);
      if (passType && passSearch) keptIds.add(node.id);
    }
    return {
      nodes: rawGraph.nodes.filter((n) => keptIds.has(n.id)),
      edges: rawGraph.edges.filter(
        (e) => keptIds.has(e.source) && keptIds.has(e.target),
      ),
    };
  }, [rawGraph, typeFilter, searchQuery]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-2 sm:p-4 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Evidence Relationship Graph"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        style={{ background: 'var(--bg-scrim)' }}
        className="fixed inset-0"
      />

      <div className="animate-rise-in relative z-10 flex h-full w-full flex-col overflow-hidden rounded-[20px] border border-hairline bg-surface shadow-[var(--shadow-md)]">
        {/* Clean Header */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-hairline bg-surface px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent">
              <Network className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="title-text truncate text-ink-900">
                Evidence Graph
              </h2>
              {activeCase && (
                <p className="mono-text truncate text-[11px] text-ink-400">
                  {activeCase.title} · {filtered.nodes.length} nodes · {filtered.edges.length} links
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-[180px] sm:w-[220px]">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter nodes…"
                aria-label="Filter graph nodes"
                className="h-9 w-full rounded-full border border-hairline bg-sunken pl-8 pr-7 text-[13px] text-ink-900 placeholder:text-ink-400 outline-none transition-colors focus:border-accent"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear filter"
                  className="absolute top-1/2 right-1.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-ink-400 hover:text-ink-900 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Evidence Graph"
              title="Close (Esc)"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-500 transition-colors hover:bg-[var(--bg-hover)] hover:text-ink-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Filter Pills (only show types present in current case) */}
          {rawGraph.nodes.length > 0 && (
            <div
              role="group"
              aria-label="Filter node types"
              className="no-scrollbar flex w-full items-center gap-1 overflow-x-auto border-t border-hairline/70 pt-2.5"
            >
              {FILTER_OPTIONS.filter(
                (opt) =>
                  opt.id === 'all' || (rawGraph.stats.byType[opt.id] || 0) > 0,
              ).map((opt) => {
                const active = typeFilter === opt.id;
                const count =
                  opt.id === 'all'
                    ? rawGraph.stats.totalNodes
                    : rawGraph.stats.byType[opt.id] || 0;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTypeFilter(opt.id)}
                    className={clsx(
                      'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors cursor-pointer',
                      active
                        ? 'border-accent/30 bg-accent-soft text-accent'
                        : 'border-transparent text-ink-500 hover:bg-[var(--bg-hover)] hover:text-ink-900',
                    )}
                  >
                    <span>{opt.label}</span>
                    <span className="mono-text text-[10.5px] opacity-75">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </header>

        {/* Full Graph Canvas */}
        <div className="min-h-0 flex-1">
          <EvidenceGraph
            nodes={filtered.nodes}
            edges={filtered.edges}
            onViewInInspector={onViewInInspector}
          />
        </div>
      </div>
    </div>
  );
}
