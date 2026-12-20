import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Search,
  Trash2,
  X,
  LogOut,
  Loader2,
  ChevronDown,
} from 'lucide-react';
import clsx from 'clsx';
import { BrandLogo } from '../ui/BrandMark.jsx';
import ThemeToggle from '../ui/ThemeToggle.jsx';
import Button from '../ui/Button.jsx';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'name', label: 'Name A–Z' },
  { value: 'evidence', label: 'Most evidence' },
];

const DATE_FMT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning.';
  if (hour < 17) return 'Good afternoon.';
  return 'Good evening.';
}

function formatCaseDate(timestamp) {
  if (!timestamp) return null;
  try {
    return DATE_FMT.format(new Date(Number(timestamp)));
  } catch {
    return null;
  }
}

function deriveCaseCode(id = '') {
  const cleaned = String(id)
    .replace(/^case[_-]?/i, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  const short = (cleaned || String(id).replace(/[^a-zA-Z0-9]/g, '').toUpperCase()).slice(0, 6);
  return short || 'FILE01';
}

function HighlightMatch({ text, query }) {
  const str = String(text || '');
  const q = (query || '').trim();
  if (!q) return str;
  const idx = str.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return str;
  return (
    <>
      {str.slice(0, idx)}
      <mark className="rounded-[4px] bg-accent-soft px-0.5 text-accent">
        {str.slice(idx, idx + q.length)}
      </mark>
      {str.slice(idx + q.length)}
    </>
  );
}

export default function CaseHub({
  cases = [],
  isLoading = false,
  isCreating = false,
  createError = null,
  onOpenNewCase,
  onSelectCase,
  onRequestDeleteCase,
  onSignOut,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [scrolled, setScrolled] = useState(false);
  const searchInputRef = useRef(null);

  const greeting = useMemo(() => getGreeting(), []);

  // Press "/" to focus Hub search field
  useEffect(() => {
    const handleKey = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable) {
        return;
      }
      if (!searchInputRef.current) return;
      e.preventDefault();
      searchInputRef.current.focus();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const visibleCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = cases.filter((c) => {
      if (!q) return true;
      return (
        String(c.title || '').toLowerCase().includes(q) ||
        String(c.caseName || '').toLowerCase().includes(q) ||
        String(c.caseNumber || '').toLowerCase().includes(q) ||
        String(c.id || '').toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return (Number(a.updatedAt) || 0) - (Number(b.updatedAt) || 0);
        case 'name':
          return String(a.caseName || a.title || '').localeCompare(
            String(b.caseName || b.title || ''),
          );
        case 'evidence':
          return (b.files?.length || 0) - (a.files?.length || 0);
        case 'newest':
        default:
          return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
      }
    });
  }, [cases, searchQuery, sortBy]);

  const showFeaturedFirst =
    sortBy === 'newest' && searchQuery.trim().length === 0 && visibleCases.length > 0;

  return (
    <div className="desk-wash desk-grain animate-view-in flex h-dvh w-full flex-col overflow-hidden text-ink-900">
      {/* Header 64px */}
      <header
        style={{
          borderBottom: scrolled
            ? '1px solid var(--border-hairline)'
            : '1px solid transparent',
        }}
        className="reveal-item relative z-20 flex h-[64px] shrink-0 items-center justify-between gap-4 bg-canvas px-5 transition-[border-color] duration-150 sm:px-8"
      >
        <BrandLogo markSize={24} />

        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Button
            variant="ghost"
            size="sm"
            onClick={onSignOut}
            aria-label="Sign out"
            className="border-hairline px-3.5"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Sign out</span>
          </Button>
        </div>
      </header>

      {/* Scrollable Hub Body */}
      <main
        onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 4)}
        className="relative z-10 min-h-0 flex-1 overflow-y-auto px-5 pt-10 pb-20 sm:px-8 sm:pt-14"
      >
        <div className="mx-auto w-full max-w-[1120px]">
          {/* Editorial Greeting */}
          <section className="reveal-item" style={{ '--i': 1 }}>
            <p className="label-text">Case hub</p>
            <h1 className="display-xl mt-2.5 text-ink-900">
              {greeting}
              <span className="block text-ink-500">What are we investigating?</span>
            </h1>
          </section>

          {/* Asymmetric Bento: 360px sticky feature card + Running Cases */}
          <div className="mt-10 grid grid-cols-1 items-start gap-8 min-[960px]:grid-cols-[360px_1fr] sm:mt-12">
            {/* LEFT: Sticky Cobalt Feature Card */}
            <aside
              style={{ '--i': 2 }}
              className="reveal-item min-[960px]:sticky min-[960px]:top-[88px]"
            >
              <div
                style={{
                  background: 'var(--feature-bg)',
                  color: 'var(--feature-fg)',
                }}
                className="relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-[28px] p-8 shadow-[var(--shadow-md)] min-[960px]:min-h-[400px]"
              >
                {/* Giant decorative clipped "+" watermark */}
                <span
                  aria-hidden="true"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '280px',
                    lineHeight: 0.72,
                    opacity: 0.12,
                  }}
                  className="pointer-events-none absolute -right-5 -bottom-6 select-none font-normal"
                >
                  +
                </span>

                <div className="relative z-10">
                  <span
                    className="label-text block"
                    style={{ color: 'var(--feature-fg)', opacity: 0.65 }}
                  >
                    New case
                  </span>
                  <h2
                    className="display-lg mt-3"
                    style={{ color: 'var(--feature-fg)' }}
                  >
                    Open a new case file.
                  </h2>
                  <p
                    className="body-text mt-3 max-w-[28ch]"
                    style={{ color: 'var(--feature-fg)', opacity: 0.82 }}
                  >
                    Create a workspace, add evidence, and start asking.
                  </p>
                </div>

                <div className="relative z-10 mt-10 space-y-3">
                  {createError && (
                    <div
                      role="alert"
                      className="rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger"
                    >
                      {createError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isCreating}
                    onClick={onOpenNewCase}
                    style={{
                      background: 'var(--feature-fg)',
                      color: 'var(--feature-bg)',
                    }}
                    className="inline-flex h-[48px] w-full items-center justify-between rounded-[14px] px-5 text-[15px] font-semibold transition-transform duration-150 ease-[var(--ease-out)] hover:-translate-y-px active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      {isCreating && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>New case</span>
                    </span>
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
              </div>
            </aside>

            {/* RIGHT: Running Cases Directory */}
            <section
              aria-label="Running cases"
              style={{ '--i': 3 }}
              className="reveal-item min-w-0"
            >
              {/* Toolbar */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                  <h2 className="title-text text-ink-900">Running cases</h2>
                  <span className="mono-text inline-flex h-6 min-w-[28px] items-center justify-center rounded-full bg-sunken px-2 text-[12px] text-ink-500">
                    {cases.length}
                  </span>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  {/* Pill search with live "/" shortcut */}
                  <div className="m-search-shell relative flex h-[44px] w-full items-center rounded-full border border-hairline-strong bg-surface sm:w-[260px]">
                    <Search className="m-search-icon pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-ink-400" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' && searchQuery) {
                          e.preventDefault();
                          setSearchQuery('');
                        }
                      }}
                      placeholder="Search cases"
                      aria-label="Search cases"
                      className="h-full w-full rounded-full bg-transparent pl-10 pr-10 text-[16px] text-ink-900 placeholder:text-ink-400 outline-none sm:text-[14px]"
                    />
                    {searchQuery ? (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="m-state-fade absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-400 transition-colors hover:bg-[var(--bg-hover)] hover:text-ink-900 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <kbd
                        aria-hidden="true"
                        className="m-state-fade mono-text pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded-[var(--r-xs)] border border-hairline bg-sunken px-1.5 py-0.5 text-[11px] leading-none text-ink-400 sm:inline-flex"
                      >
                        /
                      </kbd>
                    )}
                  </div>

                  {/* Styled native sort select */}
                  <div className="m-search-shell relative w-full rounded-[var(--r-md)] border border-hairline-strong bg-surface sm:w-auto">
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      aria-label="Sort cases"
                      className="h-[44px] w-full appearance-none rounded-[var(--r-md)] bg-transparent pl-4 pr-9 text-[14px] font-medium text-ink-900 outline-none cursor-pointer sm:w-auto"
                    >
                      {SORT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="m-search-icon pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-ink-400"
                    />
                  </div>
                </div>
              </div>

              {/* Grid / States */}
              <div className="mt-5">
                {isLoading ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {[0, 1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="flex min-h-[168px] flex-col justify-between rounded-[20px] border border-hairline bg-surface p-5"
                      >
                        <div className="fq-skeleton h-5 w-28 rounded-full" />
                        <div className="space-y-2">
                          <div className="fq-skeleton h-6 w-3/4 rounded-md" />
                          <div className="fq-skeleton h-4 w-1/2 rounded-md" />
                        </div>
                        <div className="flex items-center justify-between">
                          <div className="fq-skeleton h-3.5 w-32 rounded-md" />
                          <div className="fq-skeleton h-8 w-8 rounded-full" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : cases.length === 0 ? (
                  <div className="rounded-[20px] border border-dashed border-hairline-strong bg-surface-2 px-6 py-16 text-center">
                    <p className="body-text text-ink-500">
                      No cases yet. New cases will appear here.
                    </p>
                  </div>
                ) : visibleCases.length === 0 ? (
                  <div className="rounded-[20px] border border-dashed border-hairline-strong bg-surface-2 px-6 py-14 text-center">
                    <p className="body-text text-ink-500">
                      No cases match &ldquo;{searchQuery.trim()}&rdquo;.{' '}
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="font-medium text-accent hover:underline cursor-pointer"
                      >
                        Clear search
                      </button>
                    </p>
                  </div>
                ) : (
                  <div
                    key={searchQuery.trim() ? `filter-${sortBy}` : `full-${sortBy}`}
                    className={clsx(
                      'grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4',
                      searchQuery.trim() && 'm-list-fade',
                    )}
                  >
                    {visibleCases.map((c, idx) => {
                      const isFeatured = showFeaturedFirst && idx === 0;
                      const fileCount = c.files?.length || 0;
                      const dateStr = formatCaseDate(c.updatedAt);
                      const caseCode = deriveCaseCode(c.id);
                      const displayName = c.caseName || c.title;
                      const isFiltering = Boolean(searchQuery.trim());

                      return (
                        <div
                          key={c.id}
                          style={!isFiltering ? { '--i': idx } : undefined}
                          className={clsx(
                            'group m-card-lift relative rounded-[var(--r-lg)] border',
                            !isFiltering && 'm-stagger',
                            isFeatured
                              ? 'col-span-full min-h-[144px] border-accent/25 bg-accent-soft'
                              : 'min-h-[168px] border-hairline bg-surface',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectCase(c.id)}
                            className={clsx(
                              'flex h-full w-full rounded-[20px] p-5 text-left cursor-pointer',
                              isFeatured
                                ? 'flex-col justify-between gap-4 sm:flex-row sm:items-center sm:p-6'
                                : 'flex-col justify-between gap-4',
                            )}
                          >
                            <div className={clsx('min-w-0 flex-1', isFeatured && 'space-y-2')}>
                              {/* Top chip + featured label */}
                              <div className="flex flex-wrap items-center gap-2 pr-8">
                                <span
                                  className={clsx(
                                    'mono-text inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] leading-[16px]',
                                    isFeatured
                                      ? 'bg-surface text-ink-900'
                                      : 'bg-sunken text-ink-700',
                                  )}
                                >
                                  <span
                                    aria-hidden="true"
                                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-seal"
                                  />
                                  <span>CASE · {caseCode}</span>
                                </span>
                                {isFeatured && (
                                  <span className="label-text text-accent">
                                    Continue where you left off
                                  </span>
                                )}
                              </div>

                              {/* Title */}
                              <h3
                                className={clsx(
                                  'display-md line-clamp-2 text-ink-900',
                                  !isFeatured && 'mt-3',
                                )}
                              >
                                <HighlightMatch text={displayName} query={searchQuery} />
                              </h3>

                              {/* Meta row on featured card */}
                              {isFeatured && (
                                <p className="small-text text-ink-500 tabular-nums">
                                  {dateStr || ''}
                                  {fileCount > 0 && ` · ${fileCount} evidence`}
                                </p>
                              )}
                            </div>

                            {/* Footer row */}
                            <div
                              className={clsx(
                                'flex items-center gap-3',
                                isFeatured ? 'shrink-0 self-end sm:self-center' : 'w-full justify-between pt-1',
                              )}
                            >
                              {!isFeatured && (
                                <span className="small-text truncate text-ink-400 tabular-nums">
                                  {dateStr || ''}
                                  {fileCount > 0 && ` · ${fileCount} evidence`}
                                </span>
                              )}

                              <span
                                aria-hidden="true"
                                className={clsx(
                                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors duration-200',
                                  isFeatured
                                    ? 'border-accent bg-accent text-on-accent group-hover:bg-accent-hover'
                                    : 'border-hairline-strong bg-surface text-ink-700 group-hover:border-accent group-hover:bg-accent group-hover:text-on-accent',
                                )}
                              >
                                <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                              </span>
                            </div>
                          </button>

                          {onRequestDeleteCase && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRequestDeleteCase(c);
                              }}
                              aria-label={`Delete ${c.title}`}
                              title="Delete case"
                              className="absolute top-3.5 right-3.5 flex h-8 w-8 items-center justify-center rounded-full text-ink-400 opacity-100 transition-[opacity,background-color,color,transform] duration-150 hover:bg-danger-soft hover:text-danger active:scale-95 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
