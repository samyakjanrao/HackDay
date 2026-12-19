import { useEffect } from 'react';
import { X, AlertCircle, Loader2 } from 'lucide-react';
import Button from '../ui/Button.jsx';

export default function DeleteCaseModal({
  targetCase,
  isDeleting,
  error,
  onClose,
  onConfirm,
  onRemoveLocalOnly,
}) {
  useEffect(() => {
    if (!targetCase) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !isDeleting) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [targetCase, isDeleting, onClose]);

  if (!targetCase) return null;

  const fileCount = targetCase.files?.length || 0;
  const questionCount = targetCase.messages?.length || 0;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-case-modal-title"
    >
      <div
        aria-hidden="true"
        onClick={() => !isDeleting && onClose()}
        className="fixed inset-0 bg-[#14171F]/28"
      />

      <div
        style={{
          boxShadow: '0 8px 30px rgba(20,23,31,.08), 0 1px 2px rgba(20,23,31,.04)',
        }}
        className="animate-rise-in relative z-10 w-full max-w-md rounded-2xl border border-hairline bg-surface p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="eyebrow">Delete workspace</div>
            <h2
              id="delete-case-modal-title"
              className="mt-1 font-serif text-[22px] font-semibold leading-[28px] tracking-[-0.01em] text-ink-900"
            >
              Delete {targetCase.title}?
            </h2>
          </div>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onClose}
            aria-label="Close delete confirmation"
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-500 transition-colors hover:bg-sunken hover:text-ink-900 disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-[14px] leading-[22px] text-ink-700">
          This permanently deletes the case, its uploaded evidence files, and Q&amp;A history from
          this workspace and the backend server.
        </p>

        <div className="mt-3 rounded-[10px] border border-hairline bg-sunken px-3.5 py-2.5 text-[12.5px] text-ink-700">
          <div className="font-medium text-ink-900">{targetCase.title}</div>
          <div className="mt-0.5 font-mono text-[11px] text-ink-500">
            {targetCase.id} · {fileCount} {fileCount === 1 ? 'file' : 'files'} · {questionCount}{' '}
            {questionCount === 1 ? 'question' : 'questions'}
          </div>
        </div>

        {error && (
          <div className="mt-3.5 rounded-[10px] border border-danger/20 bg-danger-soft px-3.5 py-2.5">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-danger">
                  Backend deletion failed.
                </p>
                <p className="mt-0.5 break-words font-mono text-[11.5px] leading-[17px] text-ink-700">
                  {error}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {error && (
            <Button
              variant="secondary"
              size="sm"
              disabled={isDeleting}
              onClick={onRemoveLocalOnly}
              className="mr-auto"
            >
              Remove locally only
            </Button>
          )}

          <Button variant="ghost" disabled={isDeleting} onClick={onClose}>
            Cancel
          </Button>

          <button
            type="button"
            disabled={isDeleting}
            onClick={onConfirm}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-[8px] bg-danger px-3.5 text-[14px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-55 cursor-pointer disabled:cursor-not-allowed"
          >
            {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>
              {isDeleting ? 'Deleting…' : error ? 'Retry' : 'Delete permanently'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
