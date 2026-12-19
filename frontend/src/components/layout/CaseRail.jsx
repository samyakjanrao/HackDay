import { useState, useRef, useEffect, useMemo } from 'react';
import { Plus, X, Search, Trash2, AlertCircle } from 'lucide-react';
import clsx from 'clsx';
import Button from '../ui/Button.jsx';
import {
  formatRelativeTime,
  getCaseStatusMeta,
  normalizeCaseName,
} from '../../lib/format.js';

function BrandMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="20" height="20" rx="5" fill="#14171F" />
      <circle cx="9" cy="9" r="3.75" stroke="#FBFAF8" strokeWidth="1.6" />
      <path d="M11.9 11.9L14.8 14.8" stroke="#FBFAF8" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'under_investigation', label: 'Active' },
  { id: 'pending', label: 'Pending' },
  { id: 'done', label: 'Done' },
];

export default function CaseRail({
  cases,
  activeCaseId,
  onSelectCase,
  onOpenNewCase,
  onRenameCase,
  onRequestDeleteCase,
  onOpenCommandPalette,
  onCloseMobile,
}) {
  const [editingId, setEditingId] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [renameError, setRenameError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const inputRef = useRef(null);

  useEffect(() => {
    if (editingId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingId]);

  const startRename = (c) => {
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

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^#/, '');
    return cases.filter((c) => {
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
    });
  }, [cases, searchQuery, statusFilter]);

  return (
    <nav
      aria-label="Cases"
      className="flex h-full min-h-0 w-full flex-col border-r border-hairline bg-rail text-ink-900"
    >
      {/* Wordmark, New Case, Search & Filters */}
      <div className="shrink-0 px-4 pt-4 pb-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <BrandMark />
              <span className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900">
                ForensicQuery
              </span>
            </div>
            <p className="mt-1 text-[12px] leading-[16px] text-ink-500">
              Ask questions across evidence
            </p>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close cases menu"
            className="rounded-[8px] p-1 text-ink-500 hover:bg-ink-900/5 hover:text-ink-900 lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <Button
          variant="secondary"
          className="mt-3.5 w-full"
          onClick={() => {
            onOpenNewCase();
            onCloseMobile?.();
          }}
        >
          <Plus className="h-4 w-4 text-ink-700" />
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
            className="h-8 w-full rounded-[8px] border border-hairline bg-surface pl-8 pr-7 text-[12.5px] text-ink-900 placeholder:text-ink-400 outline-none transition-colors focus:border-accent"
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
                    ? 'border-hairline-strong bg-surface text-ink-900'
                    : 'border-transparent text-ink-500 hover:bg-ink-900/5 hover:text-ink-900',
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Case List */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-2">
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
          <ul className="space-y-0.5">
            {filteredCases.map((c) => {
              const isActive = c.id === activeCaseId;
              const isEditing = editingId === c.id;
              const fileCount = c.files?.length || 0;
              const questionCount = c.messages?.length || 0;
              const statusMeta = getCaseStatusMeta(c.status);
              const meta = `${fileCount} ${fileCount === 1 ? 'file' : 'files'} · ${questionCount} ${questionCount === 1 ? 'question' : 'questions'} · ${formatRelativeTime(c.updatedAt)}`;

              return (
                <li key={c.id} className="group relative">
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
                        className="w-full rounded-[4px] border border-hairline bg-canvas px-1.5 py-1 text-[13.5px] font-medium text-ink-900 outline-none focus:border-accent"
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
                          ? 'border-hairline bg-surface'
                          : 'border-transparent hover:bg-ink-900/5',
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
                        <div className="truncate pr-6 text-[13.5px] font-medium leading-[19px] text-ink-900">
                          {c.title}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] leading-[15px] text-ink-500">
                          <span
                            aria-hidden="true"
                            className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', statusMeta.dotClass)}
                          />
                          <span className="truncate">{statusMeta.label}</span>
                        </div>
                        <div className="mt-0.5 whitespace-nowrap text-[11px] leading-[15px] text-ink-500 tabular-nums">
                          {meta}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestDeleteCase(c);
                        }}
                        aria-label="Delete case"
                        title="Delete case"
                        className="absolute right-2 top-2.5 flex h-6 w-6 items-center justify-center rounded-[6px] text-ink-400 opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger focus:opacity-100 group-hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer: Command Palette trigger */}
      <div className="shrink-0 border-t border-hairline px-3.5 py-3">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="flex w-full items-center justify-between rounded-[8px] border border-hairline bg-surface px-2.5 py-1.5 text-[12px] text-ink-500 transition-colors hover:border-hairline-strong hover:text-ink-900 cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <Search className="h-3 w-3 text-ink-400" />
            <span>Commands</span>
          </span>
          <kbd className="rounded-[4px] border border-hairline bg-sunken px-1 py-px font-mono text-[10px] text-ink-500">
            Ctrl K
          </kbd>
        </button>
      </div>
    </nav>
  );
}
