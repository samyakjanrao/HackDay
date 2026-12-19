import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  SwitchCamera,
  X,
  RotateCcw,
  Loader2,
  AlertCircle,
  Upload,
} from 'lucide-react';
import clsx from 'clsx';
import Button from '../ui/Button.jsx';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function buildPhotoFilename() {
  const d = new Date();
  return `photo_evidence_${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}.jpg`;
}

function sanitizeImageFilename(raw, fallbackName, mimeType = 'image/jpeg') {
  const trimmed = (raw || '').trim();
  const base = trimmed || fallbackName;
  if (/\.(jpe?g|png|webp)$/i.test(base)) return base;
  const ext = mimeType === 'image/png' ? 'png' : 'jpg';
  return `${base}.${ext}`;
}

export default function CameraUploadModal({
  isOpen,
  caseTitle,
  onClose,
  onUploadPhoto,
}) {
  const [step, setStep] = useState('camera'); // 'camera' | 'preview'
  const [facingMode, setFacingMode] = useState('environment');
  const [streamReady, setStreamReady] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [fallbackReason, setFallbackReason] = useState(null);

  const [capturedBlob, setCapturedBlob] = useState(null);
  const [capturedMime, setCapturedMime] = useState('image/jpeg');
  const [previewUrl, setPreviewUrl] = useState(null);
  const [filename, setFilename] = useState('');
  const [summaryFocus, setSummaryFocus] = useState('');

  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const previewUrlRef = useRef(null);
  const nativeInputRef = useRef(null);
  const requestSeqRef = useRef(0);
  const openRef = useRef(isOpen);
  const uploadingRef = useRef(isUploading);

  useEffect(() => {
    openRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    uploadingRef.current = isUploading;
  }, [isUploading]);

  const stopCameraTracks = useCallback(() => {
    // Invalidate any pending getUserMedia promise
    requestSeqRef.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreamReady(false);
    setCameraLoading(false);
  }, []);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  }, []);

  const startCamera = useCallback(
    async (targetFacing = 'environment') => {
      stopCameraTracks();
      setFallbackReason(null);
      setUploadError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setFallbackReason(
          'Live camera preview is unavailable on this browser or connection. Use the device camera below.',
        );
        return;
      }

      const seq = ++requestSeqRef.current;
      setCameraLoading(true);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: targetFacing },
          audio: false,
        });

        // If modal closed, switched step, or flipped camera while awaiting permission, stop immediately
        if (!openRef.current || requestSeqRef.current !== seq) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch {
            // Autoplay muted stream may resolve asynchronously via onLoadedMetadata
          }
        }
        setStreamReady(true);
      } catch (err) {
        if (!openRef.current || requestSeqRef.current !== seq) return;
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          setFallbackReason(
            'Camera permission was denied. Allow camera access or open the device camera directly.',
          );
        } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
          setFallbackReason('No camera detected. You can still select or capture an image below.');
        } else {
          setFallbackReason(
            'Unable to start live camera preview. Open the device camera to capture a photo.',
          );
        }
      } finally {
        if (requestSeqRef.current === seq) {
          setCameraLoading(false);
        }
      }
    },
    [stopCameraTracks],
  );

  // Open/close lifecycle & strict cleanup
  useEffect(() => {
    if (!isOpen) {
      stopCameraTracks();
      revokePreviewUrl();
      setCapturedBlob(null);
      setFilename('');
      setSummaryFocus('');
      setUploadError(null);
      setIsUploading(false);
      setStep('camera');
      setFacingMode('environment');
      return undefined;
    }

    setStep('camera');
    setFacingMode('environment');
    setUploadError(null);
    setSummaryFocus('');
    startCamera('environment');

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !uploadingRef.current) {
        e.preventDefault();
        stopCameraTracks();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      stopCameraTracks();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Extra safety cleanup on unmount
  useEffect(() => {
    return () => {
      stopCameraTracks();
      revokePreviewUrl();
    };
  }, [stopCameraTracks, revokePreviewUrl]);

  const handleClose = () => {
    if (isUploading) return;
    stopCameraTracks();
    onClose();
  };

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    startCamera(nextFacing);
  };

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Draw un-mirrored frame so forensic text/badges remain accurate
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Stop camera tracks immediately upon capturing the still frame
    stopCameraTracks();

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setFallbackReason('Failed to capture image frame. Try again.');
          return;
        }
        revokePreviewUrl();
        const objectUrl = URL.createObjectURL(blob);
        previewUrlRef.current = objectUrl;
        setCapturedBlob(blob);
        setCapturedMime('image/jpeg');
        setPreviewUrl(objectUrl);
        setFilename(buildPhotoFilename());
        setUploadError(null);
        setStep('preview');
      },
      'image/jpeg',
      0.92,
    );
  };

  const handleNativeCameraPick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    stopCameraTracks();
    revokePreviewUrl();

    const objectUrl = URL.createObjectURL(file);
    previewUrlRef.current = objectUrl;
    setCapturedBlob(file);
    setCapturedMime(file.type || 'image/jpeg');
    setPreviewUrl(objectUrl);
    setFilename(file.name && /\.(jpe?g|png|webp)$/i.test(file.name) ? file.name : buildPhotoFilename());
    setUploadError(null);
    setStep('preview');
  };

  const handleRetake = () => {
    if (isUploading) return;
    revokePreviewUrl();
    setCapturedBlob(null);
    setUploadError(null);
    setStep('camera');
    startCamera(facingMode);
  };

  const handleUpload = async (e) => {
    e?.preventDefault();
    if (!capturedBlob || isUploading) return;

    const finalName = sanitizeImageFilename(filename, buildPhotoFilename(), capturedMime);
    const photoFile = new File([capturedBlob], finalName, {
      type: capturedMime || 'image/jpeg',
    });

    setIsUploading(true);
    setUploadError(null);

    try {
      await onUploadPhoto(photoFile, summaryFocus);
      stopCameraTracks();
      revokePreviewUrl();
      onClose();
    } catch (err) {
      setUploadError(err?.message || 'Failed to upload photo evidence.');
    } finally {
      setIsUploading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-upload-modal-title"
    >
      <div
        aria-hidden="true"
        onClick={handleClose}
        className="fixed inset-0 bg-[#14171F]/28"
      />

      <div
        style={{
          boxShadow: '0 8px 30px rgba(20,23,31,.08), 0 1px 2px rgba(20,23,31,.04)',
        }}
        className="animate-rise-in relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-hairline bg-surface p-6"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="eyebrow">Photo evidence</div>
            <h2
              id="camera-upload-modal-title"
              className="mt-1 truncate font-serif text-[22px] font-semibold leading-[28px] tracking-[-0.01em] text-ink-900"
            >
              {step === 'camera' ? 'Capture evidence photo' : 'Review & upload photo'}
            </h2>
            {caseTitle && (
              <p className="mt-0.5 truncate text-[12px] text-ink-500">
                Direct upload to {caseTitle}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={isUploading}
            onClick={handleClose}
            aria-label="Close camera modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-ink-500 transition-colors hover:bg-sunken hover:text-ink-900 disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Hidden native camera capture input for mobile / non-HTTPS fallback */}
        <input
          ref={nativeInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleNativeCameraPick}
          className="hidden"
        />

        {step === 'camera' ? (
          <div className="mt-4 space-y-4">
            {fallbackReason ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-hairline-strong bg-sunken px-5 py-10 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-surface border border-hairline text-ink-700">
                  <Camera className="h-4.5 w-4.5" />
                </div>
                <p className="mt-3 max-w-[340px] text-[13.5px] leading-[20px] text-ink-700">
                  {fallbackReason}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="primary"
                    onClick={() => nativeInputRef.current?.click()}
                  >
                    <Camera className="h-4 w-4" />
                    <span>Open Device Camera</span>
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => startCamera(facingMode)}
                  >
                    Retry live view
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-hairline bg-sunken">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    onLoadedMetadata={() => setStreamReady(true)}
                    className={clsx(
                      'h-full w-full object-cover',
                      facingMode === 'user' && '-scale-x-100',
                    )}
                  />
                  {cameraLoading && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-sunken text-[13px] text-ink-500">
                      <Loader2 className="h-5 w-5 animate-spin text-accent" />
                      <span>Starting camera…</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleFlipCamera}
                    disabled={cameraLoading}
                    aria-label="Flip camera"
                    title="Flip camera"
                    className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-hairline-strong bg-surface px-3 text-[13px] font-medium text-ink-700 transition-colors hover:bg-sunken hover:text-ink-900 disabled:opacity-45 cursor-pointer"
                  >
                    <SwitchCamera className="h-4 w-4" />
                    <span>Flip camera</span>
                  </button>

                  <Button
                    variant="primary"
                    disabled={!streamReady || cameraLoading}
                    onClick={handleCapture}
                  >
                    <Camera className="h-4 w-4" />
                    <span>Capture photo</span>
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : (
          <form onSubmit={handleUpload} className="mt-4 space-y-4">
            <div className="overflow-hidden rounded-xl border border-hairline bg-sunken">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Captured evidence preview"
                  className="mx-auto max-h-[280px] w-full object-contain"
                />
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="camera-photo-filename"
                  className="block text-[12px] font-medium text-ink-700"
                >
                  Filename
                </label>
                <input
                  id="camera-photo-filename"
                  type="text"
                  disabled={isUploading}
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  className="mt-1 h-9 w-full rounded-[8px] border border-hairline-strong bg-surface px-2.5 font-mono text-[12px] text-ink-900 outline-none focus:border-accent"
                />
              </div>

              <div>
                <label
                  htmlFor="camera-summary-focus"
                  className="block text-[12px] font-medium text-ink-700"
                >
                  What should I summarize?
                </label>
                <input
                  id="camera-summary-focus"
                  type="text"
                  disabled={isUploading}
                  value={summaryFocus}
                  onChange={(e) => setSummaryFocus(e.target.value)}
                  placeholder="Optional focus…"
                  className="mt-1 h-9 w-full rounded-[8px] border border-hairline-strong bg-surface px-2.5 text-[13px] text-ink-900 placeholder:text-ink-400 outline-none focus:border-accent"
                />
              </div>
            </div>

            {uploadError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[10px] border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[12.5px] text-danger"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="break-words">{uploadError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                variant="secondary"
                disabled={isUploading}
                onClick={handleRetake}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retake</span>
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={isUploading}
              >
                {isUploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Uploading &amp; indexing photo…</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    <span>{uploadError ? 'Retry upload' : 'Upload photo'}</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
