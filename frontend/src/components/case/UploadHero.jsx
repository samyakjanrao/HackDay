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
      className={clsx(
        'rounded-[20px] border-[1.5px] border-dashed px-6 py-14 text-center transition-colors duration-150 sm:px-14',
        isDragging
          ? 'border-accent bg-accent-soft/60'
          : 'border-hairline-strong bg-surface/60',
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

      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-sunken text-ink-700">
        <Upload className="h-4.5 w-4.5" />
      </div>

      <h2 className="mt-4 font-serif text-[28px] font-semibold leading-[34px] tracking-[-0.01em] text-ink-900">
        Add evidence to begin
      </h2>

      <p className="mx-auto mt-2 max-w-[420px] text-[14px] leading-[22px] text-ink-500">
        Drop .txt, .md, .csv, .pdf, .png or .jpg files. Everything stays isolated to this case.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <Button
          variant="primary"
          disabled={isUploading}
          onClick={() => inputRef.current?.click()}
        >
          Browse files
        </Button>
        {onOpenCamera && (
          <Button
            variant="secondary"
            disabled={isUploading}
            onClick={onOpenCamera}
          >
            <Camera className="h-4 w-4 text-ink-700" />
            <span>Take photo</span>
          </Button>
        )}
      </div>

      {(staged.length > 0 || isUploading) && (
        <div className="mx-auto max-w-[500px]">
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
  );
}
