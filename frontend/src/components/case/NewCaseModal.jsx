import { useState, useEffect, useRef, useMemo } from 'react';
import { X, AlertCircle } from 'lucide-react';
import clsx from 'clsx';
import Button from '../ui/Button.jsx';
import {
  buildCaseIdFromNumber,
  normalizeCaseName,
  normalizeCaseNumber,
} from '../../lib/format.js';

export default function NewCaseModal({ isOpen, existingCases = [], onClose, onCreate }) {
  const [caseNumber, setCaseNumber] = useState('');
  const [caseName, setCaseName] = useState('');
  const [idSuffix, setIdSuffix] = useState(() => Date.now().toString(36));
  const firstInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    setCaseNumber('');
    setCaseName('');
    setIdSuffix(Date.now().toString(36));
    const raf = requestAnimationFrame(() => {
      firstInputRef.current?.focus();
    });
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const normalizedNumber = normalizeCaseNumber(caseNumber);
  const normalizedName = normalizeCaseName(caseName);

  const numberError = useMemo(() => {
    if (!normalizedNumber) return null;
    const target = normalizedNumber.toLowerCase();
    const exists = existingCases.some(
      (c) => normalizeCaseNumber(c.caseNumber).toLowerCase() === target,
    );
    return exists ? 'Case number already exists.' : null;
  }, [normalizedNumber, existingCases]);

  const nameError = useMemo(() => {
    if (!normalizedName) return null;
    const target = normalizedName.toLowerCase();
    const exists = existingCases.some(
      (c) => normalizeCaseName(c.caseName).toLowerCase() === target,
    );
    return exists ? 'Case name already exists.' : null;
  }, [normalizedName, existingCases]);

  const canSubmit =
    Boolean(normalizedNumber) &&
    Boolean(normalizedName) &&
    !numberError &&
    !nameError;

  const previewChatId = normalizedNumber ? buildCaseIdFromNumber(normalizedNumber, idSuffix) : '';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    onCreate({
      id: buildCaseIdFromNumber(normalizedNumber, idSuffix),
      caseNumber: normalizedNumber,
      caseName: normalizedName,
      status: 'under_investigation',
    });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-case-modal-title"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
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
            <div className="eyebrow">New workspace</div>
            <h2
              id="new-case-modal-title"
              className="mt-1 font-serif text-[22px] font-semibold leading-[28px] tracking-[-0.01em] text-ink-900"
            >
              Create case
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new case dialog"
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-500 transition-colors hover:bg-sunken hover:text-ink-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Case Number */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="new-case-number"
                className="text-[13px] font-medium text-ink-900"
              >
                Case number
              </label>
              {previewChatId && !numberError && (
                <span className="font-mono text-[11px] text-ink-500">
                  {previewChatId}
                </span>
              )}
            </div>
            <input
              ref={firstInputRef}
              id="new-case-number"
              type="text"
              value={caseNumber}
              onChange={(e) => setCaseNumber(e.target.value)}
              placeholder="e.g. 109 or FOR-109"
              aria-invalid={Boolean(numberError)}
              className={clsx(
                'mt-1.5 h-9 w-full rounded-[8px] border bg-surface px-3 font-mono text-[13px] text-ink-900 placeholder:font-sans placeholder:text-ink-400 outline-none transition-colors',
                numberError
                  ? 'border-danger focus:border-danger'
                  : 'border-hairline-strong focus:border-accent',
              )}
            />
            {numberError && (
              <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-danger">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{numberError}</span>
              </p>
            )}
          </div>

          {/* Case Name */}
          <div>
            <label
              htmlFor="new-case-name"
              className="block text-[13px] font-medium text-ink-900"
            >
              Case name
            </label>
            <input
              id="new-case-name"
              type="text"
              value={caseName}
              onChange={(e) => setCaseName(e.target.value)}
              placeholder="e.g. Insider Wire Transfer"
              aria-invalid={Boolean(nameError)}
              className={clsx(
                'mt-1.5 h-9 w-full rounded-[8px] border bg-surface px-3 text-[14px] text-ink-900 placeholder:text-ink-400 outline-none transition-colors',
                nameError
                  ? 'border-danger focus:border-danger'
                  : 'border-hairline-strong focus:border-accent',
              )}
            />
            {nameError && (
              <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-danger">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{nameError}</span>
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!canSubmit}>
              Create case
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
