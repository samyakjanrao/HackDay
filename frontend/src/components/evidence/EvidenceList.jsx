import { useState, useRef } from 'react';
import {
  Terminal,
  FileText,
  MessageSquare,
  Image as ImageIcon,
  Upload,
<<<<<<< HEAD
=======
  Camera,
>>>>>>> 13d68a6c9f0d689c4f18152346c12db8040f7910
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
<<<<<<< HEAD
=======
  onOpenCamera,
>>>>>>> 13d68a6c9f0d689c4f18152346c12db8040f7910
  isUploading,
}) {
  const [staged, setStaged] = useState([]);
  const [focus, setFocus] = useState('');
  const [isDragging, setIsDragging] = useState(false);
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
      {/* Scrollable Evidence List */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex items-center justify-between gap-2 pb-3">
          <div>
            <div className="eyebrow">Active evidence</div>
            <div className="mt-0.5 text-[12px] text-ink-500 tabular-nums">
              {activeCount} of {files.length} active
            </div>
          </div>
          {files.length > 0 && (
            <div className="flex items-center gap-2 text-[12px]">
              <button
                type="button"
                onClick={onSelectAll}
                className="font-medium text-accent hover:text-accent-hover cursor-pointer"
              >
                Select all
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
          <p className="rounded-[10px] border border-dashed border-hairline-strong px-3 py-5 text-center text-[13px] text-ink-500">
            No files in this case yet.
          </p>
        ) : (
          <ul className="divide-y divide-hairline/70">
            {files.map((file) => {
              const checked = activeSet.has(file.evidence_id);
              const Icon = getTypeIcon(file.type);
              const checkboxId = `ev-${file.evidence_id}`;
              const hasSha = typeof file.sha256 === 'string' && file.sha256.trim().length > 0;
              const sha = hasSha ? file.sha256.trim() : '';
              const hasSize = typeof file.size_bytes === 'number' && Number.isFinite(file.size_bytes);
              const hasUploadedAt = typeof file.uploaded_at === 'string' && file.uploaded_at.trim().length > 0;
              const metaParts = [];
              if (hasSize) metaParts.push(formatBytes(file.size_bytes));
              if (hasUploadedAt) {
                const parsed = new Date(file.uploaded_at);
                if (!Number.isNaN(parsed.getTime())) {
                  metaParts.push(
                    parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                  );
                }
              }

              return (
                <li key={file.evidence_id}>
                  <label
                    htmlFor={checkboxId}
                    className={clsx(
                      'flex cursor-pointer items-start gap-2.5 rounded-[8px] px-2 transition-all duration-150 hover:bg-ink-900/5',
                      hasSha || metaParts.length > 0 ? 'min-h-[44px] py-2' : 'h-[44px] items-center',
                      !checked && 'opacity-55',
                    )}
                  >
                    <Checkbox
                      id={checkboxId}
                      checked={checked}
                      onChange={() => onToggleFile(file.evidence_id)}
                      className={hasSha || metaParts.length > 0 ? 'mt-0.5' : undefined}
                    />
                    <Icon
                      className={clsx(
                        'h-4 w-4 shrink-0 text-ink-500',
                        (hasSha || metaParts.length > 0) && 'mt-0.5',
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <Tooltip content={file.name} side="top" className="min-w-0 flex-1">
                          <span
                            className={clsx(
                              'block truncate text-[14px] leading-[19px] text-ink-900',
                              !checked && 'line-through text-ink-500',
                            )}
                          >
                            {file.name}
                          </span>
                        </Tooltip>
                        <span className="shrink-0 rounded-[4px] bg-sunken px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-500">
                          {file.type}
                        </span>
                      </div>

                      {(hasSha || metaParts.length > 0) && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {hasSha && (
                            <span
                              title={sha}
                              className="inline-flex items-center gap-1 font-mono text-[10.5px] leading-[15px] text-ink-500"
                            >
                              <span>SHA-256: {sha.slice(0, 12)}…</span>
                              <button
                                type="button"
                                onClick={(e) => handleCopyHash(e, file.evidence_id, sha)}
                                aria-label={`Copy full SHA-256 for ${file.name}`}
                                title="Copy full SHA-256"
                                className="rounded p-0.5 text-ink-400 transition-colors hover:bg-surface hover:text-ink-900 cursor-pointer"
                              >
                                {copiedHashId === file.evidence_id ? (
                                  <Check className="h-2.5 w-2.5 text-verified" />
                                ) : (
                                  <Copy className="h-2.5 w-2.5" />
                                )}
                              </button>
                            </span>
                          )}
                          {metaParts.length > 0 && (
                            <span className="font-mono text-[10.5px] leading-[15px] text-ink-400">
                              {metaParts.join(' · ')}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Bottom Compact Dropzone + Staging */}
      <div className="shrink-0 border-t border-hairline bg-canvas/60 px-4 py-3.5 space-y-3">
<<<<<<< HEAD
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
            stageIncoming(e.dataTransfer?.files);
          }}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={clsx(
            'flex h-[64px] cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed transition-colors duration-150',
            isDragging
              ? 'border-accent bg-accent-soft text-accent'
              : 'border-hairline-strong bg-surface text-ink-500 hover:border-ink-400 hover:text-ink-900',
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
          <Upload className="h-4 w-4 shrink-0" />
          <span className="text-[13px] font-medium">Add evidence</span>
=======
        <div className="flex items-stretch gap-2">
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
              stageIncoming(e.dataTransfer?.files);
            }}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            className={clsx(
              'flex h-[64px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed transition-colors duration-150',
              isDragging
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-hairline-strong bg-surface text-ink-500 hover:border-ink-400 hover:text-ink-900',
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
            <Upload className="h-4 w-4 shrink-0" />
            <span className="text-[13px] font-medium">Add evidence</span>
          </div>

          {onOpenCamera && (
            <button
              type="button"
              disabled={isUploading}
              onClick={onOpenCamera}
              className="flex h-[64px] shrink-0 flex-col items-center justify-center gap-1 rounded-[10px] border border-hairline-strong bg-surface px-3 text-[11.5px] font-medium text-ink-700 transition-colors hover:bg-sunken hover:text-ink-900 disabled:opacity-45 cursor-pointer"
            >
              <Camera className="h-4 w-4 text-ink-500" />
              <span>Take photo</span>
            </button>
          )}
>>>>>>> 13d68a6c9f0d689c4f18152346c12db8040f7910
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
    </div>
  );
}
