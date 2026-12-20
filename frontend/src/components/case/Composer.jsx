import { useEffect, useRef } from 'react';
import {
  FileText,
  Mic,
  ArrowUp,
  Square,
  X,
  Camera,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import clsx from 'clsx';
import Tooltip from '../ui/Tooltip.jsx';
import { useVoiceInput } from '../../hooks/useVoiceInput.js';

function getBarColor(index, total) {
  const ratio = index / Math.max(1, total - 1);
  if (ratio <= 0.5) {
    const p = Math.round((ratio / 0.5) * 100);
    return `color-mix(in srgb, var(--voice-2) ${p}%, var(--voice-1))`;
  }
  const p = Math.round(((ratio - 0.5) / 0.5) * 100);
  return `color-mix(in srgb, var(--voice-3) ${p}%, var(--voice-2))`;
}

function SpeakerIcon({ active }) {
  if (active) {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M11 5 6 9H2v6h4l5 4V5Z" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </svg>
    );
  }
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
      <line x1="22" y1="9" x2="16" y2="15" />
      <line x1="16" y1="9" x2="22" y2="15" />
    </svg>
  );
}

export default function Composer({
  caseId,
  value,
  onChange,
  onSubmit,
  activeCount,
  totalCount,
  isInFlight,
  onOpenEvidence,
  onOpenCamera,
  onNotify,
  inputRef,
  speakReply,
}) {
  const internalRef = useRef(null);
  const textareaRef = inputRef || internalRef;
  const composerRootRef = useRef(null);
  const barRefs = useRef([]);

  const voice = useVoiceInput({
    caseId,
    value,
    onChange,
    onSubmit,
    onNotify,
    composerRef: composerRootRef,
    barRefs,
  });

  const isSpeakingBusy =
    speakReply?.status === 'loading' || speakReply?.status === 'speaking';

  // Auto-grow textarea between 1 and 8 lines
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = 24 * 8;
    el.style.height = `${Math.min(maxHeight, Math.max(24, el.scrollHeight))}px`;
    if (voice.isVoiceActive) {
      el.scrollTop = el.scrollHeight;
    }
  }, [value, voice.isVoiceActive, textareaRef]);

  // Esc cancels voice input or stops spoken reply
  useEffect(() => {
    if (!voice.isVoiceActive && !isSpeakingBusy) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (voice.isVoiceActive) {
          e.preventDefault();
          voice.cancelVoice();
        } else if (isSpeakingBusy) {
          e.preventDefault();
          speakReply?.stop();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [voice, isSpeakingBusy, speakReply]);

  const noActive = activeCount === 0;
  const canSend = value.trim().length > 0 && !isInFlight && !voice.isTranscribing;

  const handleStartVoice = () => {
    // Stop spoken reply immediately so the mic never hears the assistant
    speakReply?.stop();
    speakReply?.unlockAudio();
    voice.startVoice();
  };

  const handleFormSubmit = (e) => {
    e?.preventDefault();
    speakReply?.stop();
    speakReply?.unlockAudio();
    if (voice.isVoiceActive) {
      voice.sendVoice();
      return;
    }
    if (!canSend) return;
    onSubmit(value.trim(), { speak: Boolean(speakReply?.speakMode) });
  };

  const liveAnnouncement =
    voice.announcement || speakReply?.announcement || '';

  return (
    <div className="relative shrink-0 bg-canvas px-4 pt-1.5 sm:px-6">
      {/* 36px upward fade mask (below composer z-order, never clips ring) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-9 left-0 right-0 z-0 h-9"
        style={{ background: 'linear-gradient(to top, var(--bg-canvas), transparent)' }}
      />

      {/* Screen reader status announcements */}
      <span aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </span>

      <div
        className="relative z-10 mx-auto w-full max-w-[800px] px-1.5 pt-1"
        style={{ marginBottom: 'max(16px, env(safe-area-inset-bottom))' }}
      >
        {/* Floating Speak-to-Speak chip centered above composer */}
        {isSpeakingBusy && (
          <div className="mb-2.5 flex justify-center">
            <div
              role="status"
              className="animate-rise-in inline-flex h-[36px] items-center gap-2.5 rounded-full border border-hairline bg-surface pl-3.5 pr-1.5 shadow-[var(--shadow-sm)]"
            >
              <span
                aria-hidden="true"
                className="flex h-4 items-center gap-[3px]"
              >
                {[0, 1, 2, 3, 4].map((i) => (
                  <span
                    key={i}
                    style={{ animationDelay: `${i * 90}ms` }}
                    className="speak-eq-bar"
                  />
                ))}
              </span>
              <span className="small-text font-medium text-ink-900">
                {speakReply.status === 'loading' ? 'Preparing audio…' : 'Speaking…'}
              </span>
              <button
                type="button"
                onClick={speakReply.stop}
                aria-label="Stop spoken reply"
                title="Stop (Esc)"
                className="flex h-[28px] w-[28px] items-center justify-center rounded-full text-ink-700 transition-colors hover:bg-[var(--bg-hover)] hover:text-ink-900 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            </div>
          </div>
        )}

        {/* Inline voice input error */}
        {voice.error && (
          <div
            role="alert"
            className="mb-2 flex items-start justify-between gap-2 rounded-[14px] border border-danger/20 bg-danger-soft px-4 py-2.5 text-[13px] text-danger"
          >
            <span className="flex min-w-0 items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{voice.error}</span>
            </span>
            <button
              type="button"
              onClick={voice.clearError}
              aria-label="Dismiss voice error"
              className="shrink-0 rounded-full p-0.5 text-danger/80 hover:text-danger cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Inline Speak-to-Speak error (auto-dismisses after 4s) */}
        {speakReply?.error && (
          <div
            role="alert"
            className="mb-2 flex items-start justify-between gap-2 rounded-[14px] border border-danger/20 bg-danger-soft px-4 py-2.5 text-[13px] text-danger"
          >
            <span className="flex min-w-0 items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{speakReply.error}</span>
            </span>
            <button
              type="button"
              onClick={speakReply.clearError}
              aria-label="Dismiss audio error"
              className="shrink-0 rounded-full p-0.5 text-danger/80 hover:text-danger cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Floating Two-Row Composer Shell with Shape-Locked Focus Ring & Voice Aura */}
        <form
          ref={composerRootRef}
          onSubmit={handleFormSubmit}
          data-voice={voice.isVoiceActive ? 'on' : 'off'}
          className="composer-v2"
        >
          <div className="composer-v2__surface">
            {/* Row 1: Neutral editable auto-growing textarea */}
            <textarea
              ref={textareaRef}
              rows={1}
              value={value}
              onChange={(e) => {
                voice.notifyManualEdit(e.target.value);
                onChange(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleFormSubmit();
                } else if (e.key === 'Escape' && voice.isVoiceActive) {
                  e.preventDefault();
                  voice.cancelVoice();
                }
              }}
              placeholder={
                voice.isVoiceActive
                  ? 'Listening… start speaking'
                  : voice.isTranscribing
                    ? 'Finalizing transcript…'
                    : 'Ask a question about the active evidence…'
              }
              aria-label="Ask a question about the active evidence"
              className="block w-full bg-transparent px-[22px] pt-[18px] pb-[6px] text-[16px] leading-[24px] text-ink-900 placeholder:text-ink-400"
            />

            {/* Row 2A: Normal Toolbar */}
            <div
              className={clsx(
                'voice-toolbar-collapse',
                voice.isVoiceActive && 'is-hidden',
              )}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-[10px] pt-[6px] pb-[10px]">
                  {/* Left: Camera + Mic + Voice reply toggle + Scope Pill */}
                  <div className="flex min-w-0 items-center gap-1">
                    {onOpenCamera && (
                      <Tooltip content="Take photo & upload">
                        <button
                          type="button"
                          onClick={onOpenCamera}
                          disabled={voice.isTranscribing}
                          aria-label="Take photo and upload"
                          className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full text-ink-500 transition-colors hover:bg-[var(--bg-hover)] hover:text-ink-900 disabled:opacity-40 cursor-pointer"
                        >
                          <Camera className="h-[18px] w-[18px]" strokeWidth={1.75} />
                        </button>
                      </Tooltip>
                    )}

                    {voice.isSupported && (
                      <Tooltip content={voice.isTranscribing ? 'Transcribing…' : 'Speak your question'}>
                        <button
                          type="button"
                          onClick={handleStartVoice}
                          disabled={voice.isTranscribing || isInFlight}
                          aria-label="Start voice input"
                          aria-pressed={voice.isVoiceActive}
                          className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full text-ink-500 transition-colors hover:bg-[var(--bg-hover)] hover:text-ink-900 disabled:opacity-40 cursor-pointer"
                        >
                          {voice.isTranscribing ? (
                            <Loader2 className="h-[18px] w-[18px] animate-spin text-accent" />
                          ) : (
                            <Mic className="h-[18px] w-[18px]" strokeWidth={1.75} />
                          )}
                        </button>
                      </Tooltip>
                    )}

                    {speakReply?.isSupported && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={speakReply.toggleSpeakMode}
                          aria-label="Voice reply"
                          aria-pressed={speakReply.speakMode}
                          title="Voice reply: spoken answers"
                          className={clsx(
                            'flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer',
                            speakReply.speakMode
                              ? 'bg-accent-soft text-accent hover:bg-accent-soft-hover'
                              : 'text-ink-500 hover:bg-[var(--bg-hover)] hover:text-ink-900',
                          )}
                        >
                          <SpeakerIcon active={speakReply.speakMode} />
                        </button>
                        {speakReply.speakMode && (
                          <span className="small-text hidden rounded-full bg-accent-soft px-2.5 py-0.5 text-[12px] font-medium text-accent sm:inline-block whitespace-nowrap">
                            Voice reply on
                          </span>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={onOpenEvidence}
                      className={clsx(
                        'ml-1 inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors duration-150 cursor-pointer',
                        noActive
                          ? 'border-warning/30 bg-warning-soft text-warning'
                          : 'border-hairline bg-sunken text-ink-700 hover:border-hairline-strong hover:text-ink-900',
                      )}
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                      <span
                        key={`${activeCount}-${totalCount}`}
                        className="animate-scope-tick tabular-nums whitespace-nowrap"
                      >
                        {noActive
                          ? `0 of ${totalCount} files`
                          : `${activeCount} of ${totalCount} ${totalCount === 1 ? 'file' : 'files'}`}
                      </span>
                    </button>
                  </div>

                  {/* Right: 40px Cobalt Send Circle */}
                  <button
                    type="submit"
                    disabled={!canSend}
                    aria-label="Send question"
                    className={clsx(
                      'flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150',
                      isInFlight
                        ? 'bg-accent text-on-accent cursor-wait'
                        : canSend
                          ? 'bg-accent text-on-accent hover:bg-accent-hover active:scale-[0.96] cursor-pointer'
                          : 'bg-sunken text-ink-400 cursor-not-allowed',
                    )}
                  >
                    {isInFlight ? (
                      <Loader2 className="h-[18px] w-[18px] animate-spin" />
                    ) : (
                      <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2} />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Row 2B: Gemini-Inspired Voice Strip (0fr -> 1fr morph) */}
            <div
              className={clsx(
                'voice-strip-collapse',
                voice.isVoiceActive && 'is-open',
              )}
            >
              <div>
                <div className="flex h-[56px] items-center gap-2 px-[10px]">
                  {/* Cancel */}
                  <button
                    type="button"
                    onClick={voice.cancelVoice}
                    aria-label="Cancel voice recording"
                    title="Cancel (Esc)"
                    className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full border border-hairline bg-surface text-ink-700 transition-colors hover:bg-[var(--bg-hover)] hover:text-ink-900 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  {/* 36-bar Waveform + Mono Timer */}
                  <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden px-1">
                    <div
                      aria-hidden="true"
                      className="flex h-[36px] min-w-0 flex-1 items-center justify-center gap-[4px] overflow-hidden"
                    >
                      {Array.from({ length: voice.barCount }).map((_, idx) => (
                        <span
                          key={idx}
                          ref={(el) => {
                            barRefs.current[idx] = el;
                          }}
                          style={{
                            background: getBarColor(idx, voice.barCount),
                            transitionDelay: voice.isVoiceActive
                              ? `${Math.abs(idx - (voice.barCount - 1) / 2) * 8}ms`
                              : '0ms',
                          }}
                          className="voice-wave-bar shrink-0"
                        />
                      ))}
                    </div>

                    <span className="mono-text shrink-0 text-[12px] text-ink-700 tabular-nums">
                      {voice.elapsedLabel}
                    </span>
                  </div>

                  {/* Voice Reply Toggle stays visible inside voice strip */}
                  {speakReply?.isSupported && (
                    <button
                      type="button"
                      onClick={speakReply.toggleSpeakMode}
                      aria-label="Voice reply"
                      aria-pressed={speakReply.speakMode}
                      title="Voice reply: spoken answers"
                      className={clsx(
                        'flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer',
                        speakReply.speakMode
                          ? 'bg-accent-soft text-accent hover:bg-accent-soft-hover'
                          : 'text-ink-500 hover:bg-[var(--bg-hover)] hover:text-ink-900',
                      )}
                    >
                      <SpeakerIcon active={speakReply.speakMode} />
                    </button>
                  )}

                  {/* Stop / Done Pill */}
                  <button
                    type="button"
                    onClick={voice.stopVoice}
                    aria-label="Stop listening and keep text"
                    className={clsx(
                      'inline-flex h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-hairline-strong bg-sunken px-3 text-[13px] font-medium text-ink-900 transition-colors hover:bg-[var(--bg-hover)] cursor-pointer',
                      voice.isVoiceActive && 'voice-bar-pulse',
                    )}
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span className="hidden sm:inline">Done</span>
                  </button>

                  {/* Send straight from voice mode */}
                  <button
                    type="button"
                    onClick={() => {
                      speakReply?.unlockAudio();
                      voice.sendVoice();
                    }}
                    aria-label="Stop and send question"
                    className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition-colors hover:bg-accent-hover active:scale-[0.96] cursor-pointer"
                  >
                    <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
