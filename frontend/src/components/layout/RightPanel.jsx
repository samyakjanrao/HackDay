import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import clsx from 'clsx';

export default function RightPanel({
  isOpen,
  activeTab,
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

    if (window.innerWidth < 1280 && panelRef.current) {
      panelRef.current.focus({ preventScroll: true });
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (window.innerWidth < 1280 || panelRef.current?.contains(document.activeElement)) {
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
      className="flex h-full min-h-0 w-full flex-col border-l border-hairline bg-surface outline-none"
    >
      {/* 3-Tab Segmented Header */}
      <div className="flex h-[56px] shrink-0 items-center justify-between gap-2 border-b border-hairline px-4">
        <div
          role="tablist"
          aria-label="Right panel view"
          className="grid flex-1 grid-cols-3 rounded-[8px] border border-hairline bg-sunken p-0.5"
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
                'rounded-[6px] px-2 py-1 text-[12.5px] font-medium transition-colors duration-150',
                tab.disabled
                  ? 'cursor-not-allowed border border-transparent text-ink-400'
                  : activeTab === tab.id
                    ? 'cursor-pointer border border-hairline bg-surface text-ink-900'
                    : 'cursor-pointer border border-transparent text-ink-500 hover:text-ink-900',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={activeTab === 'inspector' ? 'Close Evidence Inspector' : 'Close right panel'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-ink-500 transition-colors hover:bg-ink-900/5 hover:text-ink-900 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tab Body */}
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
