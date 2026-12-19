import { useState, useRef, useEffect } from 'react';
import {
  Menu,
  FileText,
  FileDown,
  Loader2,
  ChevronDown,
  Check,
  Pin,
  Columns2,
  Network,
} from 'lucide-react';
import clsx from 'clsx';
import Button from '../ui/Button.jsx';
import Tooltip from '../ui/Tooltip.jsx';
import { CASE_STATUSES, getCaseStatusMeta } from '../../lib/format.js';

export default function TopBar({
  hasActiveCase,
  title,
  status,
  fileCount,
  activeCount,
  pinnedCount,
  pinnedOnly,
  isMockMode,
  isExportingPdf,
  scrolled,
  rightOpen,
  splitOpen,
  graphOpen,
  onOpenMobileRail,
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
      className={clsx(
        'flex h-[56px] shrink-0 items-center justify-between gap-2 bg-canvas px-4 transition-[border-color] duration-150 sm:px-6',
        scrolled ? 'border-b border-hairline' : 'border-b border-transparent',
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenMobileRail}
          aria-label="Open cases menu"
          className="lg:hidden"
        >
          <Menu className="h-4 w-4 text-ink-700" />
        </Button>

        <h1 className="truncate font-serif text-[15px] font-semibold leading-[20px] tracking-[-0.01em] text-ink-900">
          {title}
        </h1>

        {hasActiveCase && (
          <div ref={statusRef} className="relative shrink-0 hidden sm:block">
            <button
              type="button"
              onClick={() => setStatusMenuOpen((prev) => !prev)}
              aria-haspopup="listbox"
              aria-expanded={statusMenuOpen}
              aria-label={`Case status: ${statusMeta.label}`}
              className={clsx(
                'inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-[11.5px] font-medium transition-colors cursor-pointer',
                statusMeta.pillClass,
              )}
            >
              <span
                aria-hidden="true"
                className={clsx('h-1.5 w-1.5 rounded-full', statusMeta.dotClass)}
              />
              <span>{statusMeta.label}</span>
              <ChevronDown className="h-3 w-3 opacity-75" />
            </button>

            {statusMenuOpen && (
              <ul
                role="listbox"
                aria-label="Select case status"
                style={{
                  boxShadow: '0 8px 30px rgba(20,23,31,.08), 0 1px 2px rgba(20,23,31,.04)',
                }}
                className="animate-rise-in absolute left-0 top-full z-30 mt-1.5 w-[200px] rounded-[10px] border border-hairline bg-surface p-1"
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
                          'flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer',
                          selected
                            ? 'bg-sunken text-ink-900'
                            : 'text-ink-700 hover:bg-sunken/70 hover:text-ink-900',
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

        {hasActiveCase && (
          <span className="hidden shrink-0 text-[12px] text-ink-500 xl:inline">
            {fileCount} {fileCount === 1 ? 'file' : 'files'} indexed
          </span>
        )}
      </div>

      {hasActiveCase && (
        <div className="flex shrink-0 items-center gap-1.5">
          {pinnedCount > 0 && (
            <button
              type="button"
              onClick={onTogglePinnedOnly}
              aria-pressed={pinnedOnly}
              className={clsx(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors cursor-pointer',
                pinnedOnly
                  ? 'border-accent/30 bg-accent-soft text-accent'
                  : 'border-hairline bg-surface text-ink-700 hover:bg-sunken hover:text-ink-900',
              )}
            >
              <Pin className="h-3.5 w-3.5" />
              <span className="tabular-nums">Pinned ({pinnedCount})</span>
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
                graphOpen && 'bg-accent-soft text-accent',
              )}
            >
              <Network className={clsx('h-3.5 w-3.5', graphOpen ? 'text-accent' : 'text-ink-500')} />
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
                splitOpen && 'bg-accent-soft text-accent',
              )}
            >
              <Columns2 className={clsx('h-3.5 w-3.5', splitOpen ? 'text-accent' : 'text-ink-500')} />
              <span>Split view</span>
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
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-500" />
                    <span>Generating...</span>
                  </>
                ) : (
                  <>
                    <FileDown className="h-3.5 w-3.5 text-ink-500" />
                    <span>Export PDF</span>
                  </>
                )}
              </Button>
            </span>
          </Tooltip>

          <Button
            variant="ghost"
            size="sm"
            onClick={onToggleRightPanel}
            aria-expanded={rightOpen}
            aria-label="Toggle Evidence panel"
            className={clsx(rightOpen && 'bg-ink-900/5 text-ink-900')}
          >
            <FileText className="h-4 w-4 text-ink-500" />
            <span className="tabular-nums">
              Evidence {activeCount}/{fileCount}
            </span>
          </Button>
        </div>
      )}
    </header>
  );
}
