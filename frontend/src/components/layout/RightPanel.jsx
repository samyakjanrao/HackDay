import { useEffect, useRef } from 'react';
import { ChevronRight, FolderOpen } from 'lucide-react';
import clsx from 'clsx';

export function EvidenceDockRail({ fileCount = 0, onExpand }) {
  return (
    <button
      type="button"
      onClick={onExpand}
      aria-label={`Expand evidence dock (${fileCount} files)`}
      title="Expand evidence dock"
      className="flex h-full w-[56px] flex-col items-center gap-2 bg-surface pt-4 text-ink-500 transition-colors hover:bg-[var(--bg-hover)] hover:text-ink-900 cursor-pointer"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sunken text-ink-700">
        <FolderOpen className="h-4 w-4" />
      </span>
      <span className="mono-text text-[11px] text-ink-500 tabular-nums">
        {fileCount}
      </span>
    </button>
  );
}

export default function RightPanel({
  isOpen,
  activeTab,
  fileCount = 0,
  inspectorEnabled,
  onChangeTab,
  onClose,
  evidenceContent,
  timelineContent,
  inspectorContent,
}) {
  const panelRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    if (window.innerWidth < 900 && panelRef.current) {
      panelRef.current.focus({ preventScroll: true });
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (window.innerWidth < 900 || panelRef.current?.contains(document.activeElement)) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const tabs = [
    { id: 'evidence', label: 'Evidence', disabled: false },
    { id: 'timeline', label: 'Timeline', disabled: false },
    { id: 'inspector', label: 'Inspector', disabled: !inspectorEnabled },
  ];

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label="Evidence, Timeline, and Inspector"
      className="flex h-full min-h-0 w-full flex-col bg-surface outline-none"
    >
      {/* Header: label EVIDENCE + mono count + collapse chevron */}
      <div className="flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-hairline px-5">
        <div className="flex items-center gap-2">
          <span className="label-text">Evidence</span>
          <span className="mono-text inline-flex h-5 min-w-[22px] items-center justify-center rounded-full bg-sunken px-1.5 text-[11px] text-ink-500">
            {fileCount}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Collapse evidence dock"
          title="Collapse"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-500 transition-colors hover:bg-[var(--bg-hover)] hover:text-ink-900 cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Segmented View Tabs */}
      <div className="shrink-0 border-b border-hairline px-5 py-2.5">
        <div
          role="tablist"
          aria-label="Dock view"
          className="grid grid-cols-3 rounded-full border border-hairline bg-sunken p-0.5"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              disabled={tab.disabled}
              onClick={() => !tab.disabled && onChangeTab(tab.id)}
              className={clsx(
                'rounded-full px-2 py-1.5 text-[12px] font-medium transition-colors duration-150',
                tab.disabled
                  ? 'cursor-not-allowed text-ink-400 opacity-60'
                  : activeTab === tab.id
                    ? 'cursor-pointer bg-raised text-ink-900 shadow-[var(--shadow-xs)]'
                    : 'cursor-pointer text-ink-500 hover:text-ink-900',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Dock Body */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab === 'inspector' && inspectorEnabled
          ? inspectorContent
          : activeTab === 'timeline'
            ? timelineContent
            : evidenceContent}
      </div>
    </aside>
  );
}
