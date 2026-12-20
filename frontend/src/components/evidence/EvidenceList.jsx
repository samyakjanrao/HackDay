import { useState, useRef } from 'react';
import {
  Terminal,
  FileText,
  MessageSquare,
  Image as ImageIcon,
  Upload,
  Camera,
  Copy,
  Check,
} from 'lucide-react';
import clsx from 'clsx';
import Checkbox from '../ui/Checkbox.jsx';
import Tooltip from '../ui/Tooltip.jsx';
import StagedFiles from '../case/StagedFiles.jsx';
import { ACCEPT_ATTR, formatBytes, validateEvidenceFile } from '../../lib/format.js';

function getTypeIcon(type) {
  switch (type) {
    case 'log':
      return Terminal;
    case 'message':
      return MessageSquare;
    case 'image':
      return ImageIcon;
    default:
      return FileText;
  }
}

export default function EvidenceList({
  files = [],
  activeIds = [],
  onToggleFile,
  onSelectAll,
  onSelectNone,
  onUploadFiles,
  onOpenCamera,
  isUploading,
}) {
  const [staged, setStaged] = useState([]);
  const [focus, setFocus] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [dropFlash, setDropFlash] = useState(false);
  const [copiedHashId, setCopiedHashId] = useState(null);
  const inputRef = useRef(null);

  const handleCopyHash = async (e, evidenceId, hash) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(hash);
    } catch {
      const el = document.createElement('textarea');
      el.value = hash;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedHashId(evidenceId);
    setTimeout(() => {
      setCopiedHashId((prev) => (prev === evidenceId ? null : prev));
    }, 1500);
  };

  const activeSet = new Set(activeIds);
  const activeCount = files.filter((f) => activeSet.has(f.evidence_id)).length;

  const stageIncoming = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;
    setStaged((prev) => {
      const seen = new Set(prev.map((item) => `${item.file.name}-${item.file.size}`));
      const next = [...prev];
      for (const file of incoming) {
        const key = `${file.name}-${file.size}`;
        if (!seen.has(key)) {
          seen.add(key);
          next.push({ file, error: validateEvidenceFile(file) });
        }
      }
      return next;
    });
  };

  const handleUpload = async () => {
    const validFiles = staged.filter((s) => !s.error).map((s) => s.file);
    if (!validFiles.length || isUploading) return;
    const ok = await onUploadFiles(validFiles, focus);
    if (ok) {
      setStaged([]);
      setFocus('');
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Compact Intake Tile (112px, top of dock) */}
      <div className="shrink-0 space-y-3 border-b border-hairline px-5 py-4">
        <div
          onDragEnter={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            setDropFlash(false);
            requestAnimationFrame(() => setDropFlash(true));
            stageIncoming(e.dataTransfer?.files);
          }}
          className={clsx(
            'flex min-h-[112px] flex-col items-center justify-center gap-3 rounded-[var(--r-lg)] border-[1.5px] border-dashed px-4 py-3.5 text-center transition-[border-color,background-color,transform] duration-200 ease-[var(--ease-out)]',
            isDragging
              ? 'scale-[1.01] border-accent bg-accent-soft text-accent'
              : 'border-hairline-strong bg-surface-2 text-ink-500 hover:border-[var(--border-accent)]',
            dropFlash && 'm-drop-flash',
          )}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT_ATTR}
            onChange={(e) => {
              stageIncoming(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          <p className="small-text text-ink-500">
            Drop files to add to this case
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={isUploading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-[10px] border border-hairline-strong bg-surface px-3 text-[12.5px] font-medium text-ink-900 transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-45 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-ink-500" />
              <span>Add files</span>
            </button>
            {onOpenCamera && (
              <button
                type="button"
                disabled={isUploading}
                onClick={onOpenCamera}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-[10px] border border-hairline-strong bg-surface px-3 text-[12.5px] font-medium text-ink-900 transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-45 cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5 text-ink-500" />
                <span>Photo</span>
              </button>
            )}
          </div>
        </div>

        {(staged.length > 0 || isUploading) && (
          <StagedFiles
            compact
            staged={staged}
            focus={focus}
            onFocusChange={setFocus}
            onRemove={(idx) => setStaged((prev) => prev.filter((_, i) => i !== idx))}
            onSubmit={handleUpload}
            isUploading={isUploading}
            submitLabel="Upload"
          />
        )}
      </div>

      {/* Scrollable Evidence Items List */}
      <div className="m-scroll-mask-y min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="small-text text-ink-500 tabular-nums">
            {activeCount} of {files.length} active
          </span>
          {files.length > 0 && (
            <div className="flex items-center gap-2 text-[12.5px]">
              <button
                type="button"
                onClick={onSelectAll}
                className="font-medium text-accent hover:text-accent-hover cursor-pointer"
              >
                All
              </button>
              <span className="text-hairline-strong">·</span>
              <button
                type="button"
                onClick={onSelectNone}
                className="text-ink-500 hover:text-ink-900 cursor-pointer"
              >
                None
              </button>
            </div>
          )}
        </div>

        {files.length === 0 ? (
          <p className="rounded-[14px] border border-dashed border-hairline-strong px-4 py-8 text-center text-[13px] text-ink-500">
            No files in this case yet.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {files.map((file, idx) => {
              const checked = activeSet.has(file.evidence_id);
              const Icon = getTypeIcon(file.type);
              const checkboxId = `ev-${file.evidence_id}`;
              const hasSha = typeof file.sha256 === 'string' && file.sha256.trim().length > 0;
              const sha = hasSha ? file.sha256.trim() : '';
              const hasSize =
                typeof file.size_bytes === 'number' && Number.isFinite(file.size_bytes);
              const hasUploadedAt =
                typeof file.uploaded_at === 'string' && file.uploaded_at.trim().length > 0;
              const metaParts = [];
              if (hasSize) metaParts.push(formatBytes(file.size_bytes));
              if (hasUploadedAt) {
                const parsed = new Date(file.uploaded_at);
                if (!Number.isNaN(parsed.getTime())) {
                  metaParts.push(
                    parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
                  );
                }
              }

              return (
                <li key={file.evidence_id} style={{ '--i': idx }} className="m-stagger">
                  <label
                    htmlFor={checkboxId}
                    className={clsx(
                      'm-card-lift group grid cursor-pointer grid-cols-[40px_1fr_auto] items-center gap-3 rounded-[var(--r-md)] border border-hairline bg-surface p-3 hover:bg-[var(--bg-hover)]',
                      !checked && 'opacity-55',
                    )}
                  >
                    {/* 40px rounded-10 file-type tile */}
                    <span className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[10px] bg-sunken text-ink-700">
                      <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                    </span>

                    {/* Metadata */}
                    <div className="min-w-0">
                      <Tooltip content={file.name} side="top" className="w-full min-w-0">
                        <span
                          className={clsx(
                            'mono-text block w-full truncate text-[12px] text-ink-900',
                            !checked && 'line-through text-ink-500',
                          )}
                        >
                          {file.name}
                        </span>
                      </Tooltip>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {metaParts.length > 0 && (
                          <span className="small-text text-[12px] leading-[16px] text-ink-400 tabular-nums">
                            {metaParts.join(' · ')}
                          </span>
                        )}
                        <span className="rounded-full bg-sunken px-1.5 py-px font-mono text-[10px] uppercase tracking-wide text-ink-500">
                          {file.type}
                        </span>
                      </div>
                    </div>

                    {/* Actions: copy hash (hover/touch) + active checkbox */}
                    <div className="flex shrink-0 items-center gap-1.5">
                      {hasSha && (
                        <button
                          type="button"
                          onClick={(e) => handleCopyHash(e, file.evidence_id, sha)}
                          aria-label={`Copy SHA-256 for ${file.name}`}
                          title={`SHA-256: ${sha.slice(0, 12)}…`}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-ink-400 opacity-100 transition-[opacity,background-color,color,transform] duration-150 hover:bg-sunken hover:text-ink-900 active:scale-95 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                        >
                          {copiedHashId === file.evidence_id ? (
                            <Check className="h-3.5 w-3.5 text-verified" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                      <Checkbox
                        id={checkboxId}
                        checked={checked}
                        onChange={() => onToggleFile(file.evidence_id)}
                      />
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
