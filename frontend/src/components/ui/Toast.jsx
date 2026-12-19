import { X, Info, CheckCircle2, AlertCircle } from 'lucide-react';
import clsx from 'clsx';

export default function Toast({ toasts = [], onDismiss }) {
  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 right-5 z-[90] flex flex-col gap-2"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'error'
            ? AlertCircle
            : toast.tone === 'success'
              ? CheckCircle2
              : Info;
        return (
          <div
            key={toast.id}
            role="status"
            style={{
              boxShadow: '0 8px 30px rgba(20,23,31,.08), 0 1px 2px rgba(20,23,31,.04)',
            }}
            className={clsx(
              'animate-rise-in pointer-events-auto flex max-w-[360px] items-center gap-2.5 rounded-[10px] border bg-surface px-3.5 py-2.5 text-[13px] leading-[18px] text-ink-900',
              toast.tone === 'error' ? 'border-danger/25' : 'border-hairline',
            )}
          >
            <Icon
              className={clsx(
                'h-4 w-4 shrink-0',
                toast.tone === 'error'
                  ? 'text-danger'
                  : toast.tone === 'success'
                    ? 'text-verified'
                    : 'text-accent',
              )}
            />
            <span className="min-w-0 flex-1">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded p-0.5 text-ink-400 transition-colors hover:bg-sunken hover:text-ink-900 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
