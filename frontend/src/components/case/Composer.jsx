import { useEffect, useRef, useState, useCallback } from 'react';
import {
  FileText,
  Mic,
  MicOff,
  ArrowUp,
  Square,
  Loader2,
  AlertCircle,
  X,
  Keyboard,
  AudioLines,
  Camera,
} from 'lucide-react';
import clsx from 'clsx';
import Tooltip from '../ui/Tooltip.jsx';
import { transcribeAudio } from '../../services/api.js';

function formatElapsed(sec) {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

/**
 * Rebuilds final + interim speech transcript cleanly from event.results
 * without duplicating phrases across desktop/mobile Chrome events.
 */
function buildTranscriptFromResults(results) {
  const finalParts = [];
  const interimParts = [];
  for (let i = 0; i < results.length; i += 1) {
    const res = results[i];
    const seg = (res[0]?.transcript || '').trim();
    if (!seg) continue;
    if (res.isFinal) {
      finalParts.push(seg);
    } else {
      interimParts.push(seg);
    }
  }
  return [finalParts.join(' '), interimParts.join(' ')]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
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
}) {
  const internalRef = useRef(null);
  const textareaRef = inputRef || internalRef;

  // Input mode: Text Mode (default) | Speaking Mode
  const [mode, setMode] = useState('text');
  const [autoSend, setAutoSend] = useState(false);

  // Text Mode browser dictation (SpeechRecognition)
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  // Shared draft snapshot before live dictation / recording starts
  const baseTextRef = useRef('');
  const liveTranscriptRef = useRef('');
  const latestValueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onSubmitRef = useRef(onSubmit);
  const autoSendRef = useRef(autoSend);

  // Speaking Mode MediaRecorder + parallel live SpeechRecognition
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const liveRecognitionRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onSubmitRef.current = onSubmit;
  }, [onSubmit]);

  useEffect(() => {
    autoSendRef.current = autoSend;
  }, [autoSend]);

  const stopLiveRecognition = useCallback(() => {
    const rec = liveRecognitionRef.current;
    liveRecognitionRef.current = null;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {
        // Ignore stop errors if already stopped
      }
    }
  }, []);

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {
        // Ignore stop errors if already stopped
      }
    }
    setListening(false);
  }, []);

  const releaseMediaResources = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  const cancelRecording = useCallback(() => {
    stopLiveRecognition();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        recorder.stop();
      } catch {
        // Ignore stop errors
      }
    }
    audioChunksRef.current = [];
    liveTranscriptRef.current = '';
    releaseMediaResources();
    setIsRecording(false);
    setRecordSeconds(0);
  }, [releaseMediaResources, stopLiveRecognition]);

  // Stop all speech recognition & recording on unmount or case switch
  useEffect(() => {
    return () => {
      stopListening();
      cancelRecording();
    };
  }, [caseId, stopListening, cancelRecording]);

  // Auto-grow textarea between 1 and 6 rows and follow live incoming words
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = 24 * 6;
    el.style.height = `${Math.min(maxHeight, Math.max(24, el.scrollHeight))}px`;
    if (isRecording || listening) {
      el.scrollTop = el.scrollHeight;
    }
  }, [value, isRecording, listening, textareaRef]);

  const handleModeChange = (nextMode) => {
    if (nextMode === mode) return;
    stopListening();
    cancelRecording();
    setVoiceError(null);
    setMode(nextMode);
  };

  // Text Mode quick dictation using Web Speech API
  const handleToggleDictation = () => {
    if (listening) {
      stopListening();
      return;
    }

    const SpeechRecognition =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRecognition) {
      onNotify?.('Voice input is not supported in this browser.', 'error');
      return;
    }

    try {
      const rec = new SpeechRecognition();
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.continuous = true;

      baseTextRef.current = (latestValueRef.current || '').trim();
      liveTranscriptRef.current = '';

      rec.onresult = (event) => {
        const spoken = buildTranscriptFromResults(event.results);
        liveTranscriptRef.current = spoken;
        const combined = [baseTextRef.current, spoken].filter(Boolean).join(' ');
        onChangeRef.current?.(combined);
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          onNotify?.('Microphone permission was denied.', 'error');
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          onNotify?.(`Voice input error: ${event.error}`, 'error');
        }
        stopListening();
      };

      rec.onend = () => {
        recognitionRef.current = null;
        setListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      stopListening();
      onNotify?.('Unable to start voice dictation.', 'error');
    }
  };

  // Speaking Mode: start parallel SpeechRecognition (live streaming) + MediaRecorder (backend STT)
  const startParallelLiveRecognition = () => {
    const SpeechRecognition =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRecognition) {
      onNotify?.('Live preview unavailable in this browser; transcript will appear after Stop.', 'info');
      return;
    }

    try {
      const rec = new SpeechRecognition();
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.continuous = true;

      rec.onresult = (event) => {
        if (!mountedRef.current) return;
        const spoken = buildTranscriptFromResults(event.results);
        liveTranscriptRef.current = spoken;
        const combined = [baseTextRef.current, spoken].filter(Boolean).join(' ');
        onChangeRef.current?.(combined);
      };

      rec.onerror = (event) => {
        // Non-fatal: MediaRecorder + backend STT continues seamlessly unless mic itself is blocked
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          onNotify?.('Live transcript permission denied.', 'error');
        }
        stopLiveRecognition();
      };

      rec.onend = () => {
        liveRecognitionRef.current = null;
      };

      liveRecognitionRef.current = rec;
      rec.start();
    } catch {
      stopLiveRecognition();
    }
  };

  const handleStartRecording = async () => {
    setVoiceError(null);
    if (!navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      // Fall back to pure SpeechRecognition if available
      const SpeechRecognition =
        typeof window !== 'undefined' &&
        (window.SpeechRecognition || window.webkitSpeechRecognition);
      if (SpeechRecognition) {
        handleToggleDictation();
      } else {
        setVoiceError('Audio recording is not supported in this browser.');
      }
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setVoiceError('Microphone permission denied. Allow microphone access and try again.');
      } else {
        setVoiceError('Unable to access microphone.');
      }
      return;
    }

    if (!mountedRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm'];
    const selectedMime = mimeCandidates.find(
      (m) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m),
    );

    let recorder;
    try {
      recorder = selectedMime
        ? new MediaRecorder(stream, { mimeType: selectedMime })
        : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setVoiceError('Could not initialize audio recorder.');
      return;
    }

    // Snapshot pre-recording draft and reset live transcript buffer
    baseTextRef.current = (latestValueRef.current || '').trim();
    liveTranscriptRef.current = '';
    audioChunksRef.current = [];
    mediaStreamRef.current = stream;
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        audioChunksRef.current.push(event.data);
      }
    };

    recorder.onerror = () => {
      stopLiveRecognition();
      releaseMediaResources();
      if (!mountedRef.current) return;
      setIsRecording(false);
      setRecordSeconds(0);
      setVoiceError('Recording failed unexpectedly. Please try again.');
    };

    recorder.onstop = async () => {
      stopLiveRecognition();
      const mimeType = recorder.mimeType || selectedMime || 'audio/webm';
      const chunks = audioChunksRef.current;
      const liveFallback = liveTranscriptRef.current.trim();
      const baseSnapshot = baseTextRef.current;
      audioChunksRef.current = [];
      releaseMediaResources();

      if (!mountedRef.current) return;
      setIsRecording(false);
      setRecordSeconds(0);

      if (!chunks.length) {
        if (liveFallback) {
          const merged = [baseSnapshot, liveFallback].filter(Boolean).join(' ');
          onChangeRef.current?.(merged);
          if (autoSendRef.current) {
            onSubmitRef.current?.(merged, { speak: true });
          }
          return;
        }
        setVoiceError('No audio captured. Hold your question for a moment before stopping.');
        return;
      }

      const audioBlob = new Blob(chunks, { type: mimeType });
      setIsTranscribing(true);
      setVoiceError(null);

      try {
        const backendTranscript = await transcribeAudio(audioBlob);
        if (!mountedRef.current) return;

        const chosenTranscript = (backendTranscript || '').trim() || liveFallback;
        if (!chosenTranscript) {
          setVoiceError('No speech detected in the recording. Try speaking clearly and retry.');
          return;
        }

        // Smoothly replace only the newly dictated portion, preserving pre-existing draft text
        const merged = [baseSnapshot, chosenTranscript].filter(Boolean).join(' ');
        onChangeRef.current?.(merged);

        if (autoSendRef.current) {
          onSubmitRef.current?.(merged, { speak: true });
        } else {
          requestAnimationFrame(() => textareaRef.current?.focus());
        }
      } catch (err) {
        if (!mountedRef.current) return;
        if (liveFallback) {
          // Keep the live browser transcript seamlessly if backend STT fails
          const merged = [baseSnapshot, liveFallback].filter(Boolean).join(' ');
          onChangeRef.current?.(merged);
          onNotify?.('Using live browser transcript.', 'info');
          if (autoSendRef.current) {
            onSubmitRef.current?.(merged, { speak: true });
          }
        } else {
          setVoiceError(err?.message || 'Transcription failed.');
        }
      } finally {
        if (mountedRef.current) {
          setIsTranscribing(false);
        }
      }
    };

    recorder.start();
    startParallelLiveRecognition();
    setRecordSeconds(0);
    setIsRecording(true);
    recordTimerRef.current = setInterval(() => {
      setRecordSeconds((prev) => prev + 1);
    }, 1000);
  };

  const handleStopRecording = () => {
    stopLiveRecognition();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        cancelRecording();
      }
    }
  };

  const noActive = activeCount === 0;
  const canSend = value.trim().length > 0 && !isInFlight && !isRecording && !isTranscribing;

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (isRecording || isTranscribing) return;
    if (listening) {
      stopListening();
    }
    if (!canSend) return;
    onSubmit(value.trim(), { speak: mode === 'speaking' });
  };

  return (
    <div className="shrink-0 bg-canvas px-4 pt-3 pb-4 sm:px-6">
      <div className="mx-auto w-full max-w-[720px]">
        {/* Composer Card */}
        <form
          onSubmit={handleSubmit}
          style={{
            boxShadow: '0 1px 2px rgba(20, 23, 31, 0.04)',
          }}
          className="composer-shell overflow-hidden rounded-[16px] border border-hairline-strong bg-surface transition-[border-color,box-shadow] duration-150"
        >
          {/* Mode Toggle Bar */}
          <div className="flex items-center justify-between gap-2 border-b border-hairline px-3.5 py-2">
            <div
              role="tablist"
              aria-label="Input mode"
              className="inline-flex rounded-[8px] border border-hairline bg-sunken p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'text'}
                onClick={() => handleModeChange('text')}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                  mode === 'text'
                    ? 'border border-hairline bg-surface text-ink-900'
                    : 'border border-transparent text-ink-500 hover:text-ink-900',
                )}
              >
                <Keyboard className="h-3.5 w-3.5" />
                <span>Text Mode</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'speaking'}
                onClick={() => handleModeChange('speaking')}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                  mode === 'speaking'
                    ? 'border border-hairline bg-surface text-ink-900'
                    : 'border border-transparent text-ink-500 hover:text-ink-900',
                )}
              >
                <AudioLines className="h-3.5 w-3.5" />
                <span>Speaking Mode</span>
              </button>
            </div>

            {mode === 'speaking' && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-ink-700 select-none">
                <input
                  type="checkbox"
                  checked={autoSend}
                  onChange={(e) => setAutoSend(e.target.checked)}
                  className="h-3.5 w-3.5 rounded-[3px] border border-hairline-strong accent-accent cursor-pointer"
                />
                <span>Auto-send</span>
              </label>
            )}
          </div>

          {/* Inline Voice Error */}
          {voiceError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2 border-b border-danger/15 bg-danger-soft px-3.5 py-2 text-[12px] text-danger"
            >
              <span className="flex min-w-0 items-start gap-1.5">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{voiceError}</span>
              </span>
              <button
                type="button"
                onClick={() => setVoiceError(null)}
                aria-label="Dismiss voice error"
                className="shrink-0 rounded p-0.5 text-danger/80 hover:text-danger cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Question Input Area (live streamed words appear here immediately) */}
          <div className="px-3.5 pt-3 pb-2.5">
            <textarea
              ref={textareaRef}
              rows={1}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={
                mode === 'speaking'
                  ? 'Click Record and start speaking — words appear live here…'
                  : 'Ask a question about the active evidence…'
              }
              aria-label="Ask a question about the active evidence"
              className="block w-full resize-none bg-transparent text-[15px] leading-[24px] text-ink-900 placeholder:text-ink-400 outline-none"
            />

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              {/* Scope Chip + Listening status */}
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={onOpenEvidence}
                  className={clsx(
                    'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors duration-150 cursor-pointer',
                    noActive
                      ? 'border-abstain-border bg-abstain-soft text-abstain hover:bg-[#F9ECCE]'
                      : 'border-hairline bg-sunken text-ink-700 hover:border-hairline-strong hover:text-ink-900',
                  )}
                >
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span
                    key={`${activeCount}-${totalCount}`}
                    className="animate-scope-tick tabular-nums whitespace-nowrap"
                  >
                    {noActive
                      ? `0 of ${totalCount} files · answers will abstain`
                      : `${activeCount} of ${totalCount} ${totalCount === 1 ? 'file' : 'files'}`}
                  </span>
                </button>

                {mode === 'text' && listening && (
                  <span
                    aria-live="polite"
                    className="truncate text-[12px] font-medium text-danger"
                  >
                    Listening… click to stop
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {onOpenCamera && (
                  <Tooltip content="Take photo & upload">
                    <button
                      type="button"
                      onClick={onOpenCamera}
                      disabled={isRecording || isTranscribing}
                      aria-label="Take photo and upload"
                      className="flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-500 transition-colors hover:bg-ink-900/5 hover:text-ink-900 disabled:opacity-40 cursor-pointer"
                    >
                      <Camera className="h-4 w-4" />
                    </button>
                  </Tooltip>
                )}

                {mode === 'speaking' ? (
                  <button
                    type="button"
                    disabled={isTranscribing || isInFlight}
                    onClick={isRecording ? handleStopRecording : handleStartRecording}
                    aria-label={isRecording ? 'Stop recording' : 'Record voice question'}
                    aria-pressed={isRecording}
                    className={clsx(
                      'inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-[12.5px] font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
                      isRecording
                        ? 'border-danger/20 bg-danger-soft text-danger hover:bg-danger/15'
                        : 'border-hairline-strong bg-surface text-ink-900 hover:border-accent/40 hover:bg-accent-soft hover:text-accent',
                    )}
                  >
                    {isTranscribing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                        <span>Finalizing…</span>
                      </>
                    ) : isRecording ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full bg-danger animate-pulse"
                        />
                        <Square className="h-2.5 w-2.5 fill-current" />
                        <span>Stop</span>
                        <span className="font-mono text-[11px] tabular-nums opacity-85">
                          {formatElapsed(recordSeconds)}
                        </span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" />
                        <span>Record</span>
                      </>
                    )}
                  </button>
                ) : (
                  <Tooltip content={listening ? 'Stop voice input' : 'Voice dictation'}>
                    <button
                      type="button"
                      onClick={handleToggleDictation}
                      aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                      aria-pressed={listening}
                      className={clsx(
                        'flex h-8 w-8 items-center justify-center rounded-[8px] transition-colors cursor-pointer',
                        listening
                          ? 'bg-danger-soft text-danger hover:bg-danger/15'
                          : 'text-ink-500 hover:bg-ink-900/5 hover:text-ink-900',
                      )}
                    >
                      {listening ? (
                        <MicOff className="h-4 w-4" />
                      ) : (
                        <Mic className="h-4 w-4" />
                      )}
                    </button>
                  </Tooltip>
                )}

                {/* Send CTA — never blocked by 0 active files */}
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label="Send question"
                  className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-accent text-white transition-colors duration-150 hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={2.2} />
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
