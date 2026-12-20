import { useCallback, useEffect, useRef, useState } from 'react';
import { transcribeAudio } from '../services/api.js';

const BAR_COUNT = 36;
const FRAME_INTERVAL_MS = 33; // ~30fps DOM updates

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function hasMediaRecorderSupport() {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

/**
 * Center-weighted envelope so middle bars react more dynamically like Gemini.
 */
function centerWeight(index, total = BAR_COUNT) {
  const norm = (index / (total - 1)) * 2 - 1; // -1 .. 1
  return 0.38 + 0.62 * Math.cos(norm * Math.PI * 0.48);
}

function formatTimer(sec) {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

/**
 * Decision-tree Path B voice hook:
 * - Uses existing MediaRecorder -> transcribeAudio (/transcribe) as authoritative STT.
 * - Streams live preview into input via browser SpeechRecognition (when available).
 * - Reuses the same MediaStream for Web Audio AnalyserNode (fftSize=128, 36 bars).
 * - Falls back cleanly to organic sine wave if AnalyserNode is unavailable.
 */
export function useVoiceInput({
  caseId,
  value,
  onChange,
  onSubmit,
  onNotify,
  composerRef,
  barRefs,
}) {
  const supportsSpeechRec = Boolean(getSpeechRecognitionCtor());
  const supportsRecorder = hasMediaRecorderSupport();
  const isSupported = supportsSpeechRec || supportsRecorder;

  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState(null);
  const [announcement, setAnnouncement] = useState('');

  // Refs synced with latest props
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onSubmitRef = useRef(onSubmit);
  const onNotifyRef = useRef(onNotify);
  valueRef.current = value;
  onChangeRef.current = onChange;
  onSubmitRef.current = onSubmit;
  onNotifyRef.current = onNotify;

  // Session refs
  const activeRef = useRef(false);
  const cancelledRef = useRef(false);
  const submitAfterStopRef = useRef(false);
  const baseTextRef = useRef('');
  const accumulatedFinalRef = useRef('');
  const lastInterimRef = useRef('');
  const lastEmittedRef = useRef('');

  // Audio/recording/timer refs
  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recognitionRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(null);
  const timerRef = useRef(null);
  const lastFrameTsRef = useRef(0);
  const smoothedLevelRef = useRef(0);
  const mountedRef = useRef(true);

  const resetVisuals = useCallback(() => {
    if (composerRef?.current) {
      composerRef.current.style.setProperty('--voice-level', '0');
    }
    const bars = barRefs?.current || [];
    for (let i = 0; i < bars.length; i += 1) {
      if (bars[i]) bars[i].style.transform = 'scaleY(0.12)';
    }
  }, [composerRef, barRefs]);

  const stopMeterLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      analyserRef.current = null;
      ctx.close?.().catch(() => {});
    }
    smoothedLevelRef.current = 0;
    resetVisuals();
  }, [resetVisuals]);

  const stopRecognition = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {
        // Already stopped
      }
    }
  }, []);

  const releaseStreamAndTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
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

  const startMeterLoop = useCallback(
    (stream) => {
      stopMeterLoop();
      const isReduced = Boolean(
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
      );

      let analyser = null;
      let freqData = null;

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx && stream) {
          const ctx = new AudioCtx();
          ctx.resume?.().catch(() => {});
          const source = ctx.createMediaStreamSource(stream);
          analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          analyser.smoothingTimeConstant = 0.8;
          source.connect(analyser);
          freqData = new Uint8Array(analyser.frequencyBinCount);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
        }
      } catch {
        analyser = null;
        freqData = null;
      }

      const startTs = performance.now();

      const tick = (now) => {
        if (!activeRef.current || !mountedRef.current) return;
        rafRef.current = requestAnimationFrame(tick);

        if (now - lastFrameTsRef.current < FRAME_INTERVAL_MS) return;
        lastFrameTsRef.current = now;

        let rawLevel = 0;
        const t = (now - startTs) / 1000;

        if (analyser && freqData) {
          analyser.getByteFrequencyData(freqData);
          let sumSq = 0;
          for (let i = 0; i < freqData.length; i += 1) {
            const v = freqData[i] / 255;
            sumSq += v * v;
          }
          rawLevel = Math.min(1, Math.sqrt(sumSq / freqData.length) * 1.9);
        } else {
          // Organic simulated fallback when Web Audio AnalyserNode is unavailable
          rawLevel =
            0.14 +
            0.12 * Math.sin(t * 2.7) +
            0.08 * Math.sin(t * 4.3 + 1.1) +
            0.05 * Math.cos(t * 1.6);
        }

        // Smooth level
        smoothedLevelRef.current = smoothedLevelRef.current * 0.72 + rawLevel * 0.28;
        const level = smoothedLevelRef.current;

        if (composerRef?.current) {
          composerRef.current.style.setProperty('--voice-level', level.toFixed(3));
        }

        const bars = barRefs?.current || [];
        for (let i = 0; i < BAR_COUNT; i += 1) {
          const el = bars[i];
          if (!el) continue;

          const w = centerWeight(i, BAR_COUNT);
          let magnitude;

          if (analyser && freqData && level >= 0.05) {
            const binIdx = Math.min(
              freqData.length - 1,
              Math.floor((Math.abs(i - (BAR_COUNT - 1) / 2) / (BAR_COUNT / 2)) * (freqData.length * 0.75)),
            );
            const binVal = freqData[binIdx] / 255;
            magnitude = 0.14 + Math.max(binVal, level * 0.55) * w * 0.92;
          } else if (isReduced) {
            magnitude = 0.14 + level * w * 0.75;
          } else {
            // Gentle idle breathing motion when quiet
            const breath =
              0.5 +
              0.32 * Math.sin(t * 2.4 + i * 0.28) +
              0.18 * Math.cos(t * 1.5 - i * 0.18);
            magnitude = 0.1 + breath * 0.26 * w;
          }

          el.style.transform = `scaleY(${Math.min(1, Math.max(0.1, magnitude)).toFixed(3)})`;
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [stopMeterLoop, composerRef, barRefs],
  );

  const startRecognition = useCallback(() => {
    const SpeechRecognition = getSpeechRecognitionCtor();
    if (!SpeechRecognition || !activeRef.current) return;

    stopRecognition();

    try {
      const rec = new SpeechRecognition();
      rec.lang = (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (event) => {
        if (!activeRef.current || cancelledRef.current) return;
        let sessionFinal = '';
        let sessionInterim = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const res = event.results[i];
          const text = (res[0]?.transcript || '').trim();
          if (!text) continue;
          if (res.isFinal) {
            sessionFinal += (sessionFinal ? ' ' : '') + text;
          } else {
            sessionInterim += (sessionInterim ? ' ' : '') + text;
          }
        }

        const spoken = [accumulatedFinalRef.current, sessionFinal, sessionInterim]
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();

        lastInterimRef.current = [sessionFinal, sessionInterim].filter(Boolean).join(' ').trim();

        const base = baseTextRef.current;
        const nextVal = base ? (spoken ? `${base} ${spoken}` : base) : spoken;
        lastEmittedRef.current = nextVal;
        onChangeRef.current?.(nextVal);
      };

      rec.onerror = (event) => {
        if (!activeRef.current) return;
        if (event.error === 'no-speech' || event.error === 'aborted') return;
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setError('Microphone access is blocked. Allow it in your browser settings.');
          activeRef.current = false;
          stopRecognition();
          stopMeterLoop();
          releaseStreamAndTimer();
          setIsVoiceActive(false);
          setElapsedSec(0);
          setAnnouncement('Stopped');
        } else {
          setError(`Voice input error: ${event.error}.`);
        }
      };

      rec.onend = () => {
        recognitionRef.current = null;
        if (!activeRef.current || cancelledRef.current) return;
        // Persist completed phrases before Chrome silence auto-restart
        if (lastInterimRef.current) {
          accumulatedFinalRef.current = [accumulatedFinalRef.current, lastInterimRef.current]
            .filter(Boolean)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          lastInterimRef.current = '';
        }
        window.setTimeout(() => {
          if (activeRef.current && !cancelledRef.current && mountedRef.current) {
            startRecognition();
          }
        }, 120);
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      stopRecognition();
    }
  }, [stopRecognition, stopMeterLoop, releaseStreamAndTimer]);

  /**
   * Call when the user manually edits the textarea during listening so their
   * edits become the new `baseText` instead of being overwritten.
   */
  const notifyManualEdit = useCallback((nextValue) => {
    if (!activeRef.current) return;
    if (nextValue !== lastEmittedRef.current) {
      baseTextRef.current = nextValue;
      accumulatedFinalRef.current = '';
      lastInterimRef.current = '';
      lastEmittedRef.current = nextValue;
    }
  }, []);

  const cancelVoice = useCallback(() => {
    const wasActive = activeRef.current;
    cancelledRef.current = true;
    submitAfterStopRef.current = false;
    activeRef.current = false;

    stopRecognition();
    stopMeterLoop();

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
    releaseStreamAndTimer();

    if (wasActive) {
      onChangeRef.current?.(baseTextRef.current);
      setAnnouncement('Stopped');
    }

    accumulatedFinalRef.current = '';
    lastInterimRef.current = '';
    lastEmittedRef.current = '';
    setIsVoiceActive(false);
    setElapsedSec(0);
    setError(null);
  }, [stopRecognition, stopMeterLoop, releaseStreamAndTimer]);

  const finishVoice = useCallback(
    async ({ submit = false } = {}) => {
      if (!activeRef.current) return;
      cancelledRef.current = false;
      submitAfterStopRef.current = submit;
      activeRef.current = false;

      stopRecognition();
      stopMeterLoop();

      const recorder = mediaRecorderRef.current;
      const liveText = [accumulatedFinalRef.current, lastInterimRef.current]
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      const baseSnapshot = baseTextRef.current;

      setIsVoiceActive(false);
      setElapsedSec(0);
      setAnnouncement('Stopped');

      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
          return;
        } catch {
          // Fall through to live text handling
        }
      }

      releaseStreamAndTimer();
      const merged = baseSnapshot
        ? liveText
          ? `${baseSnapshot} ${liveText}`
          : baseSnapshot
        : liveText;
      if (merged) {
        onChangeRef.current?.(merged);
        if (submit) {
          onSubmitRef.current?.(merged, { speak: true });
        }
      } else if (submit && valueRef.current.trim()) {
        onSubmitRef.current?.(valueRef.current.trim(), { speak: true });
      }
    },
    [stopRecognition, stopMeterLoop, releaseStreamAndTimer],
  );

  const startVoice = useCallback(async () => {
    if (activeRef.current || isTranscribing) return;
    setError(null);

    cancelledRef.current = false;
    submitAfterStopRef.current = false;
    baseTextRef.current = (valueRef.current || '').trim();
    accumulatedFinalRef.current = '';
    lastInterimRef.current = '';
    lastEmittedRef.current = valueRef.current || '';
    audioChunksRef.current = [];

    let stream = null;
    let recorder = null;

    if (supportsRecorder) {
      try {
        // Must call getUserMedia directly inside click handler for iOS Safari
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          setError('Microphone access is blocked. Allow it in your browser settings.');
        } else {
          setError('Unable to access microphone.');
        }
        return;
      }

      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm'];
      const selectedMime = mimeCandidates.find(
        (m) =>
          typeof MediaRecorder.isTypeSupported === 'function' &&
          MediaRecorder.isTypeSupported(m),
      );

      try {
        recorder = selectedMime
          ? new MediaRecorder(stream, { mimeType: selectedMime })
          : new MediaRecorder(stream);
      } catch {
        recorder = null;
      }

      if (recorder) {
        mediaStreamRef.current = stream;
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            audioChunksRef.current.push(ev.data);
          }
        };

        recorder.onerror = () => {
          if (!mountedRef.current) return;
          stopRecognition();
          stopMeterLoop();
          releaseStreamAndTimer();
          activeRef.current = false;
          setIsVoiceActive(false);
          setElapsedSec(0);
          setError('Recording stopped unexpectedly. Please try again.');
        };

        recorder.onstop = async () => {
          const wasCancelled = cancelledRef.current;
          const shouldSubmit = submitAfterStopRef.current;
          const mimeType = recorder.mimeType || selectedMime || 'audio/webm';
          const chunks = audioChunksRef.current;
          const baseSnapshot = baseTextRef.current;
          const liveFallback = [accumulatedFinalRef.current, lastInterimRef.current]
            .filter(Boolean)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();

          audioChunksRef.current = [];
          releaseStreamAndTimer();

          if (wasCancelled || !mountedRef.current) return;

          if (!chunks.length) {
            const merged = baseSnapshot
              ? liveFallback
                ? `${baseSnapshot} ${liveFallback}`
                : baseSnapshot
              : liveFallback;
            if (merged) {
              onChangeRef.current?.(merged);
              if (shouldSubmit) onSubmitRef.current?.(merged, { speak: true });
            }
            return;
          }

          const audioBlob = new Blob(chunks, { type: mimeType });
          setIsTranscribing(true);
          setError(null);

          try {
            const authoritative = await transcribeAudio(audioBlob);
            if (!mountedRef.current) return;

            const finalText = (authoritative || '').trim() || liveFallback;
            if (!finalText) {
              if (!baseSnapshot) {
                setError('No speech detected. Try speaking clearly and retry.');
              }
              return;
            }

            const merged = baseSnapshot ? `${baseSnapshot} ${finalText}` : finalText;
            lastEmittedRef.current = merged;
            onChangeRef.current?.(merged);

            if (shouldSubmit) {
              onSubmitRef.current?.(merged, { speak: true });
            }
          } catch {
            if (!mountedRef.current) return;
            if (liveFallback) {
              const merged = baseSnapshot ? `${baseSnapshot} ${liveFallback}` : liveFallback;
              lastEmittedRef.current = merged;
              onChangeRef.current?.(merged);
              onNotifyRef.current?.('Using live browser transcript.', 'info');
              if (shouldSubmit) {
                onSubmitRef.current?.(merged, { speak: true });
              }
            } else {
              setError('Transcription failed. Please try again.');
            }
          } finally {
            if (mountedRef.current) setIsTranscribing(false);
          }
        };

        recorder.start();
      } else {
        mediaStreamRef.current = stream;
      }
    } else if (!supportsSpeechRec) {
      setError('Voice input is not supported in this browser.');
      return;
    }

    activeRef.current = true;
    setIsVoiceActive(true);
    setElapsedSec(0);
    setAnnouncement('Listening');

    timerRef.current = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    startMeterLoop(stream);
    startRecognition();
  }, [
    isTranscribing,
    supportsRecorder,
    supportsSpeechRec,
    stopRecognition,
    stopMeterLoop,
    releaseStreamAndTimer,
    startMeterLoop,
    startRecognition,
  ]);

  // Cleanup on unmount, case change, and tab hide
  useEffect(() => {
    mountedRef.current = true;
    const handleVisibility = () => {
      if (document.hidden && activeRef.current) {
        finishVoice({ submit: false });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      cancelledRef.current = true;
      activeRef.current = false;
      stopRecognition();
      stopMeterLoop();
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.ondataavailable = null;
          recorder.onstop = null;
          recorder.stop();
        } catch {
          // Ignore
        }
      }
      releaseStreamAndTimer();
    };
  }, [caseId, finishVoice, stopRecognition, stopMeterLoop, releaseStreamAndTimer]);

  return {
    isSupported,
    isVoiceActive,
    isTranscribing,
    elapsedLabel: formatTimer(elapsedSec),
    error,
    clearError: () => setError(null),
    announcement,
    startVoice,
    cancelVoice,
    stopVoice: () => finishVoice({ submit: false }),
    sendVoice: () => finishVoice({ submit: true }),
    notifyManualEdit,
    barCount: BAR_COUNT,
  };
}
