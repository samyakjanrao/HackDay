import { useState, useRef } from 'react';
import { Upload, Camera } from 'lucide-react';
import clsx from 'clsx';
import Button from '../ui/Button.jsx';
import StagedFiles from './StagedFiles.jsx';
import { ACCEPT_ATTR, validateEvidenceFile } from '../../lib/format.js';

export default function UploadHero({ onUploadFiles, onOpenCamera, isUploading }) {
  const [staged, setStaged] = useState([]);
  const [focus, setFocus] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [dropFlash, setDropFlash] = useState(false);
  const inputRef = useRef(null);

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
    <section
      aria-label="Evidence intake"
      className="grid min-h-[58dvh] grid-cols-1 items-center gap-10 py-10 min-[900px]:grid-cols-[1.1fr_0.9fr] min-[900px]:gap-12"
    >
      {/* LEFT: Asymmetric editorial heading */}
      <div>
        <span className="label-text block">New case file</span>
        <h2 className="display-xl mt-3 text-ink-900">
          Add evidence, <em className="italic">then ask.</em>
        </h2>
        <p className="body-text mt-4 max-w-[38ch] text-ink-500">
          Drop logs, reports, PDFs, or photographs into this file. Every finding stays anchored to its exact source passage.
        </p>
      </div>

      {/* RIGHT: Large intake tile with two peeking paper sheets behind it */}
      <div className="relative mx-auto w-full max-w-[420px]">
        {/* Decorative peeking sheets (static, hairline, aria-hidden) */}
        <div
          aria-hidden="true"
          style={{ transform: 'rotate(-2.5deg) translate(-10px, 8px)' }}
          className="pointer-events-none absolute inset-0 rounded-[28px] border border-hairline bg-sunken"
        />
        <div
          aria-hidden="true"
          style={{ transform: 'rotate(2.5deg) translate(10px, -6px)' }}
          className="pointer-events-none absolute inset-0 rounded-[28px] border border-hairline bg-surface-2"
        />

        {/* Active Drop Surface */}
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
            'relative z-10 flex min-h-[320px] w-full flex-col items-center justify-center rounded-[var(--r-xl)] border-[1.5px] border-dashed px-6 py-10 text-center transition-[border-color,background-color,transform] duration-200 ease-[var(--ease-out)]',
            isDragging
              ? 'scale-[1.01] border-accent bg-accent-soft'
              : 'border-hairline-strong bg-surface hover:border-[var(--border-accent)]',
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

          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-sunken text-ink-700">
            <Upload className="h-5 w-5" strokeWidth={1.75} />
          </span>

          <h3 className="title-text mt-4 text-ink-900">Drop files here</h3>
          <p className="small-text mt-1 text-ink-400">
            .txt, .md, .csv, .log, .pdf, .png, .jpg
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <Button
              variant="secondary"
              disabled={isUploading}
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-4 w-4 text-ink-500" />
              <span>Choose files</span>
            </Button>
            {onOpenCamera && (
              <Button
                variant="secondary"
                disabled={isUploading}
                onClick={onOpenCamera}
              >
                <Camera className="h-4 w-4 text-ink-500" />
                <span>Take photo</span>
              </Button>
            )}
          </div>

          {(staged.length > 0 || isUploading) && (
            <div className="m-state-fade mt-6 w-full text-left">
              <StagedFiles
                staged={staged}
                focus={focus}
                onFocusChange={setFocus}
                onRemove={(idx) => setStaged((prev) => prev.filter((_, i) => i !== idx))}
                onSubmit={handleUpload}
                isUploading={isUploading}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
