import { useState, useRef, useEffect } from 'react';
import {
  Menu,
  PanelLeft,
  PanelRight,
  FileDown,
  Loader2,
  ChevronDown,
  Check,
  Pin,
  Columns2,
  Network,
  ChevronLeft,
  LogOut,
} from 'lucide-react';
import clsx from 'clsx';
import Button from '../ui/Button.jsx';
import ThemeToggle from '../ui/ThemeToggle.jsx';
import Tooltip from '../ui/Tooltip.jsx';
import { CASE_STATUSES, getCaseStatusMeta } from '../../lib/format.js';

function deriveCaseCode(id = '') {
  const cleaned = String(id || '')
    .replace(/^case[_-]?/i, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  return cleaned.slice(0, 6) || 'FILE01';
}

export default function TopBar({
  hasActiveCase,
  caseId,
  title,
  status,
  fileCount,
  activeCount,
  pinnedCount,
  pinnedOnly,
  isMockMode,
  isExportingPdf,
  scrolled,
  leftOpen = true,
  rightOpen,
  splitOpen,
  graphOpen,
  onOpenMobileRail,
  onToggleLeftPanel,
  onBackToHub,
  onSignOut,
  onToggleRightPanel,
  onToggleSplitView,
  onToggleGraph,
  onChangeStatus,
  onTogglePinnedOnly,
  onExportPdf,
}) {
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const statusRef = useRef(null);

  useEffect(() => {
    if (!statusMenuOpen) return undefined;
    const handleClickOutside = (e) => {
      if (statusRef.current && !statusRef.current.contains(e.target)) {
        setStatusMenuOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setStatusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [statusMenuOpen]);

  const statusMeta = getCaseStatusMeta(status);
  const pdfDisabled = !hasActiveCase || isMockMode || fileCount === 0 || isExportingPdf;
  const pdfTooltip = !hasActiveCase
    ? 'Select a case to export a forensic PDF report'
    : isMockMode
      ? 'Switch to Live API to export a forensic PDF report'
      : fileCount === 0
        ? 'Upload evidence first to export a forensic PDF report'
        : 'Download backend-generated forensic PDF report';

  return (
    <header
      style={{
        borderBottom: scrolled
          ? '1px solid var(--border-hairline)'
          : '1px solid transparent',
      }}
      className="sticky top-0 z-20 flex h-[60px] shrink-0 items-center justify-between gap-2 bg-canvas px-4 transition-[border-color] duration-150 sm:px-6"
    >
      {/* Left: mobile rail + desktop Case Desk toggle + pill back button + case title */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenMobileRail}
          aria-label="Open cases menu"
          className="min-[900px]:hidden"
        >
          <Menu className="h-4 w-4 text-ink-700" />
        </Button>

        {onToggleLeftPanel && (
          <Tooltip content={leftOpen ? 'Hide Case Desk' : 'Show Case Desk'} side="bottom">
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleLeftPanel}
              aria-expanded={leftOpen}
              aria-label={leftOpen ? 'Hide Case Desk' : 'Show Case Desk'}
              className={clsx(
                'hidden min-[900px]:inline-flex',
                !leftOpen && 'text-ink-400',
              )}
            >
              <PanelLeft className="h-4 w-4" />
            </Button>
          </Tooltip>
        )}

        {onBackToHub && (
          <button
            type="button"
            onClick={onBackToHub}
            title="Back to Case Hub"
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-hairline bg-surface px-2.5 pr-3 text-[13px] font-medium text-ink-700 transition-colors hover:border-hairline-strong hover:bg-[var(--bg-hover)] hover:text-ink-900 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Cases</span>
          </button>
        )}

        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="title-text max-w-[36ch] truncate text-ink-900">
            {title}
          </h1>

          {hasActiveCase && caseId && (
            <span className="mono-text hidden shrink-0 items-center gap-1.5 rounded-full bg-sunken px-2.5 py-0.5 text-[11px] text-ink-700 xl:inline-flex">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-seal" />
              <span>{deriveCaseCode(caseId)}</span>
            </span>
          )}
        </div>

        {hasActiveCase && (
          <div ref={statusRef} className="relative hidden shrink-0 md:block">
            <button
              type="button"
              onClick={() => setStatusMenuOpen((prev) => !prev)}
              aria-haspopup="listbox"
              aria-expanded={statusMenuOpen}
              aria-label={`Case status: ${statusMeta.label}`}
              className={clsx(
                'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer',
                statusMeta.pillClass,
              )}
            >
              <span
                aria-hidden="true"
                className={clsx('h-1.5 w-1.5 rounded-full', statusMeta.dotClass)}
              />
              <span>{statusMeta.shortLabel}</span>
              <ChevronDown className="h-3 w-3 opacity-75" />
            </button>

            {statusMenuOpen && (
              <ul
                role="listbox"
                aria-label="Select case status"
                className="animate-rise-in absolute left-0 top-full z-30 mt-1.5 w-[205px] rounded-[14px] border border-hairline bg-raised p-1 shadow-[var(--shadow-md)]"
              >
                {CASE_STATUSES.map((opt) => {
                  const selected = opt.value === status;
                  return (
                    <li key={opt.value}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          onChangeStatus(opt.value);
                          setStatusMenuOpen(false);
                        }}
                        className={clsx(
                          'flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer',
                          selected
                            ? 'bg-sunken text-ink-900'
                            : 'text-ink-700 hover:bg-[var(--bg-hover)] hover:text-ink-900',
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={clsx('h-1.5 w-1.5 rounded-full', opt.dotClass)}
                          />
                          <span>{opt.label}</span>
                        </span>
                        {selected && <Check className="h-3.5 w-3.5 text-accent" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Right actions */}
      {hasActiveCase && (
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {pinnedCount > 0 && (
            <button
              type="button"
              onClick={onTogglePinnedOnly}
              aria-pressed={pinnedOnly}
              className={clsx(
                'inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors cursor-pointer',
                pinnedOnly
                  ? 'border-accent/30 bg-accent-soft text-accent'
                  : 'border-hairline bg-surface text-ink-700 hover:bg-[var(--bg-hover)] hover:text-ink-900',
              )}
            >
              <Pin className="h-3.5 w-3.5" />
              <span className="hidden sm:inline tabular-nums">Pinned ({pinnedCount})</span>
            </button>
          )}

          <Tooltip content="Evidence Relationship Graph" side="bottom">
            <Button
              variant="ghost"
              size="sm"
              onClick={onToggleGraph}
              aria-pressed={graphOpen}
              aria-label="Open Evidence Relationship Graph"
              className={clsx(
                'hidden sm:inline-flex',
                graphOpen && 'border-accent/30 bg-accent-soft text-accent',
              )}
            >
              <Network className="h-3.5 w-3.5" />
              <span>Graph</span>
            </Button>
          </Tooltip>

          <Tooltip content={splitOpen ? 'Close split view' : 'Open split view'} side="bottom">
            <Button
              variant="ghost"
              size="sm"
              onClick={onToggleSplitView}
              aria-pressed={splitOpen}
              aria-label="Toggle split view"
              className={clsx(
                'hidden md:inline-flex',
                splitOpen && 'border-accent/30 bg-accent-soft text-accent',
              )}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>Split</span>
            </Button>
          </Tooltip>

          <Tooltip content={pdfTooltip} side="bottom">
            <span className="inline-flex">
              <Button
                variant="secondary"
                size="sm"
                disabled={pdfDisabled}
                onClick={() => !pdfDisabled && onExportPdf?.()}
                aria-label="Export PDF"
                className="border-hairline"
              >
                {isExportingPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-500" />
                ) : (
                  <FileDown className="h-3.5 w-3.5 text-ink-500" />
                )}
                <span className="hidden sm:inline">
                  {isExportingPdf ? 'Generating…' : 'Export PDF'}
                </span>
              </Button>
            </span>
          </Tooltip>

          <Tooltip content={rightOpen ? 'Hide Evidence Panel' : 'Show Evidence Panel'} side="bottom">
            <button
              type="button"
              onClick={onToggleRightPanel}
              aria-expanded={rightOpen}
              aria-label={rightOpen ? 'Hide Evidence Panel' : 'Show Evidence Panel'}
              className={clsx(
                'relative inline-flex h-[40px] items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors cursor-pointer',
                rightOpen
                  ? 'border-accent/30 bg-accent-soft text-accent'
                  : 'border-hairline bg-surface text-ink-700 hover:border-hairline-strong hover:bg-[var(--bg-hover)]',
              )}
            >
              <PanelRight className="h-4 w-4" />
              <span className="mono-text tabular-nums">
                {activeCount}/{fileCount}
              </span>
            </button>
          </Tooltip>

          <ThemeToggle />

          {onSignOut && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="hidden sm:inline-flex"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}
    </header>
  );
}
