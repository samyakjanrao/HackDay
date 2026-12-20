import { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  X,
  Search,
  Trash2,
  AlertCircle,
  MoreVertical,
  Pin,
  Pencil,
  Columns2,
  LogOut,
  LayoutGrid,
} from 'lucide-react';
import clsx from 'clsx';
import Button from '../ui/Button.jsx';
import { BrandLogo } from '../ui/BrandMark.jsx';
import {
  formatRelativeTime,
  getCaseStatusMeta,
  normalizeCaseName,
} from '../../lib/format.js';

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'under_investigation', label: 'Active' },
  { id: 'pending', label: 'Pending' },
  { id: 'done', label: 'Done' },
];

export default function CaseRail({
  cases,
  activeCaseId,
  splitCaseId,
  onSelectCase,
  onBackToHub,
  onOpenNewCase,
  onRenameCase,
  onTogglePinCase,
  onOpenSplit,
  onCloseSplit,
  onRequestDeleteCase,
  onOpenCommandPalette,
  onCloseMobile,
  user,
  onSignOut,
}) {
  const [editingId, setEditingId] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [renameError, setRenameError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [menuState, setMenuState] = useState(null); // { caseId, top, left, openUp }
  const inputRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (editingId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingId]);

  useEffect(() => {
    if (!menuState) return undefined;
    const handleClickOutside = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      if (e.target.closest?.('[data-case-menu-trigger="true"]')) return;
      setMenuState(null);
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuState(null);
      }
    };
    const handleScrollOrResize = () => setMenuState(null);

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [menuState]);

  const startRename = (c) => {
    setMenuState(null);
    setEditingId(c.id);
    setDraftName(c.caseName || c.title);
    setRenameError(null);
  };

  const validateRename = (targetId, value) => {
    const clean = normalizeCaseName(value);
    if (!clean) return 'Case name cannot be empty.';
    const lower = clean.toLowerCase();
    const dup = cases.some(
      (c) => c.id !== targetId && normalizeCaseName(c.caseName).toLowerCase() === lower,
    );
    return dup ? 'Case name already exists.' : null;
  };

  const commitRename = () => {
    if (!editingId) return;
    const err = validateRename(editingId, draftName);
    if (err) {
      setRenameError(err);
      return;
    }
    onRenameCase(editingId, normalizeCaseName(draftName));
    setEditingId(null);
    setDraftName('');
    setRenameError(null);
  };

  const cancelRename = () => {
    setEditingId(null);
    setDraftName('');
    setRenameError(null);
  };

  const toggleMenu = (e, caseId) => {
    e.stopPropagation();
    if (menuState?.caseId === caseId) {
      setMenuState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 196;
    const estimatedHeight = 205;
    const openUp = window.innerHeight - rect.bottom < estimatedHeight + 16;
    const clampedLeft = Math.max(
      8,
      Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth),
    );
    setMenuState({
      caseId,
      left: clampedLeft,
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      openUp,
    });
  };

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^#/, '');
    return cases
      .filter((c) => {
        if (statusFilter === 'under_investigation' && c.status !== 'under_investigation') {
          return false;
        }
        if (statusFilter === 'pending' && c.status !== 'pending') {
          return false;
        }
        if (statusFilter === 'done' && c.status !== 'completed' && c.status !== 'closed') {
          return false;
        }
        if (!q) return true;
        const num = String(c.caseNumber || '').toLowerCase();
        const name = String(c.caseName || '').toLowerCase();
        const title = String(c.title || '').toLowerCase();
        return num.includes(q) || name.includes(q) || title.includes(q);
      })
      .sort((a, b) => {
        const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
        if (pinDiff !== 0) return pinDiff;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
  }, [cases, searchQuery, statusFilter]);

  const activeMenuCase = menuState
    ? cases.find((c) => c.id === menuState.caseId) || null
    : null;

  return (
    <nav
      aria-label="Cases"
      className="flex h-full min-h-0 w-full flex-col border-r border-hairline bg-surface text-ink-900"
    >
      {/* Wordmark, Back to Hub, New Case, Search & Filters */}
      <div className="shrink-0 px-4 pt-4 pb-3">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onBackToHub?.();
              onCloseMobile?.();
            }}
            title="Return to Case Hub"
            className="text-left transition-opacity hover:opacity-85 cursor-pointer"
          >
            <BrandLogo markSize={22} showTagline />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close cases menu"
            className="rounded-full p-1.5 text-ink-500 hover:bg-[var(--bg-hover)] hover:text-ink-900 min-[900px]:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {onBackToHub && (
          <button
            type="button"
            onClick={() => {
              onBackToHub();
              onCloseMobile?.();
            }}
            className="mt-3 flex h-9 w-full items-center gap-2 rounded-[10px] border border-hairline bg-surface px-2.5 text-[12.5px] font-medium text-ink-700 transition-colors hover:border-hairline-strong hover:bg-[var(--bg-hover)] hover:text-ink-900 cursor-pointer"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-ink-500" />
            <span>Case Hub</span>
          </button>
        )}

        <Button
          variant="primary"
          size="sm"
          className="mt-2.5 w-full"
          onClick={() => {
            onOpenNewCase();
            onCloseMobile?.();
          }}
        >
          <Plus className="h-4 w-4" />
          <span>New case</span>
        </Button>

        {/* Search Input */}
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by case name or #..."
            aria-label="Search cases"
            className="h-9 w-full rounded-[10px] border border-hairline bg-surface pl-8 pr-7 text-[16px] sm:text-[12.5px] text-ink-900 placeholder:text-ink-400 outline-none transition-colors focus:border-accent"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear case search"
              className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-ink-400 hover:bg-sunken hover:text-ink-900 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Status Filter Pills */}
        <div
          role="group"
          aria-label="Filter cases by status"
          className="mt-2 flex items-center gap-1"
        >
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(f.id)}
                className={clsx(
                  'flex-1 rounded-full border px-1.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                  active
                    ? 'border-accent/30 bg-accent-soft text-accent'
                    : 'border-transparent text-ink-500 hover:bg-[var(--bg-hover)] hover:text-ink-900',
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Case List */}
      <div className="m-scroll-mask-y min-h-0 flex-1 overflow-y-auto px-2.5 py-2">
        <div className="mb-1.5 flex items-center justify-between px-2">
          <span className="eyebrow">Cases</span>
          <span className="font-mono text-[10.5px] text-ink-400 tabular-nums">
            {filteredCases.length}
          </span>
        </div>

        {filteredCases.length === 0 ? (
          <div className="px-2 py-6 text-center">
            <p className="text-[12.5px] text-ink-500">
              {cases.length === 0 ? 'No cases yet' : 'No matching cases'}
            </p>
            {(searchQuery || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
                className="mt-1.5 text-[12px] font-medium text-accent hover:underline cursor-pointer"
              >
                Clear search
              </button>
            )}
          </div>
        ) : (
          <ul
            key={searchQuery.trim() || statusFilter !== 'all' ? `filter-${statusFilter}` : 'all-cases'}
            className={clsx('space-y-0.5', (searchQuery.trim() || statusFilter !== 'all') && 'm-list-fade')}
          >
            {filteredCases.map((c, idx) => {
              const isActive = c.id === activeCaseId;
              const isSplitRef = c.id === splitCaseId;
              const isMenuOpen = menuState?.caseId === c.id;
              const isEditing = editingId === c.id;
              const fileCount = c.files?.length || 0;
              const questionCount = (c.messages || []).filter(
                (m) => m.kind !== 'cross_case_reference',
              ).length;
              const statusMeta = getCaseStatusMeta(c.status);
              const meta = `${fileCount} ${fileCount === 1 ? 'file' : 'files'} · ${questionCount} ${questionCount === 1 ? 'question' : 'questions'} · ${formatRelativeTime(c.updatedAt)}`;
              const isFiltering = Boolean(searchQuery.trim() || statusFilter !== 'all');

              return (
                <li
                  key={c.id}
                  style={!isFiltering ? { '--i': idx } : undefined}
                  className={clsx('group relative', !isFiltering && 'm-stagger')}
                >
                  {isEditing ? (
                    <div className="rounded-[10px] border border-hairline-strong bg-surface px-2.5 py-2">
                      <div className="mb-1 font-mono text-[10.5px] text-ink-500">
                        Case #{c.caseNumber}
                      </div>
                      <input
                        ref={inputRef}
                        type="text"
                        value={draftName}
                        onChange={(e) => {
                          setDraftName(e.target.value);
                          if (renameError) {
                            setRenameError(validateRename(c.id, e.target.value));
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitRename();
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelRename();
                          }
                        }}
                        onBlur={() => {
                          const err = validateRename(c.id, draftName);
                          if (err) {
                            cancelRename();
                          } else {
                            commitRename();
                          }
                        }}
                        aria-label="Rename case name"
                        className="w-full rounded-[var(--r-xs)] border border-hairline bg-canvas px-1.5 py-1 text-[13.5px] font-medium text-ink-900 outline-none focus:border-accent"
                      />
                      {renameError && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-danger">
                          <AlertCircle className="h-3 w-3 shrink-0" />
                          <span>{renameError}</span>
                        </p>
                      )}
                    </div>
                  ) : (
                    <div
                      className={clsx(
                        'relative rounded-[10px] border transition-colors duration-150',
                        isActive
                          ? 'border-hairline bg-surface shadow-[var(--shadow-xs)]'
                          : isSplitRef
                            ? 'border-hairline-strong bg-surface'
                            : 'border-transparent hover:bg-[var(--bg-hover)]',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCase(c.id);
                          onCloseMobile?.();
                        }}
                        onDoubleClick={() => startRename(c)}
                        title="Double-click to rename case name"
                        className="w-full rounded-[10px] px-3 py-2.5 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5 pr-6">
                          {c.isPinned && (
                            <Pin
                              aria-label="Pinned case"
                              className="h-3 w-3 shrink-0 text-accent"
                            />
                          )}
                          <span className="truncate text-[13.5px] font-medium leading-[19px] text-ink-900">
                            {c.title}
                          </span>
                        </div>

                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5 text-[11px] leading-[15px] text-ink-500">
                            <span
                              aria-hidden="true"
                              className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', statusMeta.dotClass)}
                            />
                            <span className="truncate">{statusMeta.label}</span>
                          </span>
                          {isSplitRef && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-hairline-strong bg-sunken px-1.5 py-px font-mono text-[9.5px] font-medium text-ink-700">
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 rounded-full bg-ink-500"
                              />
                              Split
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 whitespace-nowrap text-[11px] leading-[15px] text-ink-500 tabular-nums">
                          {meta}
                        </div>
                      </button>

                      {/* Three-dots Case Actions Trigger */}
                      <button
                        type="button"
                        data-case-menu-trigger="true"
                        onClick={(e) => toggleMenu(e, c.id)}
                        aria-label={`Actions for ${c.title}`}
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        title="Case actions"
                        className={clsx(
                          'absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-[6px] text-ink-500 transition-opacity hover:bg-[var(--bg-hover)] hover:text-ink-900 focus-visible:opacity-100 cursor-pointer',
                          isMenuOpen ? 'opacity-100 bg-[var(--bg-hover)] text-ink-900' : 'opacity-0 group-hover:opacity-100',
                        )}
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer: Command Palette trigger + Authenticated user badge */}
      <div className="shrink-0 border-t border-hairline bg-surface">
        <div className="px-3 py-2.5">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="flex w-full items-center justify-between rounded-[var(--r-sm)] border border-hairline bg-surface px-2.5 py-1.5 text-[12px] text-ink-500 transition-[border-color,color,transform] duration-150 hover:border-hairline-strong hover:text-ink-900 active:scale-[0.985] cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Search className="h-3 w-3 text-ink-400" />
              <span>Commands</span>
            </span>
            <kbd className="rounded-[var(--r-xs)] border border-hairline bg-sunken px-1 py-px font-mono text-[10px] text-ink-500">
              Ctrl K
            </kbd>
          </button>
        </div>

        {user && (
          <div className="flex items-center gap-2.5 border-t border-hairline p-3">
            <div
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-xs font-semibold text-accent"
            >
              {(user.email || '?').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p
                title={user.email}
                className="truncate text-xs font-medium text-ink-900"
              >
                {user.email || 'Investigator'}
              </p>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-verified"
                />
                <span className="text-[10.5px] leading-none text-ink-500">
                  Authenticated
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-sm)] text-ink-500 transition-[background-color,color,transform] duration-150 hover:bg-danger-soft hover:text-danger active:scale-95 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Portal Popover Menu (never clipped by rail overflow, flips upward near bottom) */}
      {menuState &&
        activeMenuCase &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Actions for ${activeMenuCase.title}`}
            style={{
              position: 'fixed',
              left: menuState.left,
              top: menuState.top,
              transform: menuState.openUp ? 'translateY(-100%)' : 'translateY(0)',
            }}
            className="z-50 w-48 rounded-[12px] border border-hairline bg-surface py-1.5 shadow-[var(--shadow-md)]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onTogglePinCase(activeMenuCase.id);
                setMenuState(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] font-medium text-ink-900 transition-colors hover:bg-sunken cursor-pointer"
            >
              <Pin className="h-3.5 w-3.5 text-ink-500" />
              <span>{activeMenuCase.isPinned ? 'Unpin' : 'Pin'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => startRename(activeMenuCase)}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] font-medium text-ink-900 transition-colors hover:bg-sunken cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5 text-ink-500" />
              <span>Rename</span>
            </button>

            {(() => {
              const isPrimary = activeMenuCase.id === activeCaseId;
              const isOpenSplit = activeMenuCase.id === splitCaseId;
              const cannotSplit = isPrimary || cases.length < 2;

              return (
                <button
                  type="button"
                  role="menuitem"
                  disabled={cannotSplit && !isOpenSplit}
                  onClick={() => {
                    if (isOpenSplit) {
                      onCloseSplit();
                    } else if (!cannotSplit) {
                      onOpenSplit(activeMenuCase.id);
                    }
                    setMenuState(null);
                    onCloseMobile?.();
                  }}
                  className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left text-[13px] font-medium text-ink-900 transition-colors hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent cursor-pointer"
                >
                  <Columns2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-500" />
                  <span className="flex flex-col leading-tight">
                    <span>{isOpenSplit ? 'Close split view' : 'Open in split view'}</span>
                    {isPrimary && (
                      <span className="mt-0.5 text-[11px] font-normal text-ink-400">
                        Active primary case
                      </span>
                    )}
                    {!isPrimary && cases.length < 2 && (
                      <span className="mt-0.5 text-[11px] font-normal text-ink-400">
                        Need another case
                      </span>
                    )}
                  </span>
                </button>
              );
            })()}

            <div className="my-1 border-t border-hairline" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuState(null);
                onRequestDeleteCase(activeMenuCase);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] font-medium text-danger transition-colors hover:bg-danger-soft cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          </div>,
          document.body,
        )}
    </nav>
  );
}
