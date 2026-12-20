import { useCallback, useEffect, useRef, useState } from 'react';
import { getMockMode, synthesizeSpeech } from '../services/api.js';

/**
 * Strips markdown, citation markers, and trailing SOURCES blocks so only
 * clean answer prose is spoken aloud.
 */
export function prepareTextForSpeech(rawText = '') {
  if (!rawText) return '';
  let text = String(rawText);

  // Drop trailing SOURCES section if present in prose
  text = text.replace(/\n+(?:#+\s*)?sources\s*:?\s*[\s\S]*$/i, '');
  // Remove fenced code blocks
  text = text.replace(/```[\s\S]*?```/g, ' ');
  // Remove inline code backticks while keeping content
  text = text.replace(/`([^`]+)`/g, '$1');
  // Markdown links -> label text
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  // Remove citation markers like [1] or [badge_log.csv#c2]
  text = text.replace(/\s*\[[^\]\n]{1,80}(?:#c\d+)?\]/g, '');
  text = text.replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, '');
  // Strip heading hashes, list bullets, blockquote arrows, bold/italic markers
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '');
  text = text.replace(/^\s*[-*+•]\s+/gm, '');
  text = text.replace(/^\s*>\s?/gm, '');
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/\*([^*]+)\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/_([^_]+)_/g, '$1');
  // Collapse whitespace
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * PATH T1 Speak-to-Speak hook:
 * Reuses the existing backend `synthesizeSpeech` (POST /speak -> audio/mpeg Blob URL).
 * Single Audio element at a time; starting a new reply cancels any active playback.
 */
export function useSpeakReply() {
  const isSupported = typeof Audio !== 'undefined' && !getMockMode();

  const [speakMode, setSpeakMode] = useState(false); // in-memory, OFF on every load
  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'speaking' | 'error'
  const [speakingTurnId, setSpeakingTurnId] = useState(null);
  const [error, setError] = useState(null);
  const [announcement, setAnnouncement] = useState('');

  const audioRef = useRef(null);
  const objectUrlRef = useRef(null);
  const reqSeqRef = useRef(0);
  const errorTimerRef = useRef(null);
  const mountedRef = useRef(true);
  const unlockedRef = useRef(false);

  const clearError = useCallback(() => {
    if (errorTimerRef.current) {
      window.clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
    setError(null);
  }, []);

  const showError = useCallback(
    (msg = "Couldn't play the voice reply.") => {
      if (!mountedRef.current) return;
      clearError();
      setError(msg);
      errorTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setError(null);
        errorTimerRef.current = null;
      }, 4000);
    },
    [clearError],
  );

  const teardownAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.onplay = null;
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load?.();
      } catch {
        // Ignore teardown errors
      }
      audioRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    reqSeqRef.current += 1;
    const wasActive = status === 'loading' || status === 'speaking' || Boolean(audioRef.current);
    teardownAudio();
    if (mountedRef.current) {
      setStatus('idle');
      setSpeakingTurnId(null);
      if (wasActive) setAnnouncement('Stopped');
    }
  }, [status, teardownAudio]);

  const unlockAudio = useCallback(() => {
    if (unlockedRef.current || typeof window === 'undefined') return;
    unlockedRef.current = true;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          ctx.resume?.().catch(() => {});
        }
        window.setTimeout(() => ctx.close?.().catch(() => {}), 200);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  const toggleSpeakMode = useCallback(() => {
    unlockAudio();
    setSpeakMode((prev) => {
      const next = !prev;
      if (!next) {
        reqSeqRef.current += 1;
        teardownAudio();
        setStatus('idle');
        setSpeakingTurnId(null);
        setAnnouncement('Stopped');
      }
      return next;
    });
  }, [unlockAudio, teardownAudio]);

  const speak = useCallback(
    async (turnId, rawText) => {
      if (!isSupported) return;
      const cleanText = prepareTextForSpeech(rawText);
      if (!cleanText) return;

      // Cancel any active/pending playback first
      const seq = ++reqSeqRef.current;
      teardownAudio();
      clearError();

      setSpeakingTurnId(turnId || 'reply');
      setStatus('loading');

      try {
        const url = await synthesizeSpeech(cleanText);
        if (!mountedRef.current || reqSeqRef.current !== seq) {
          URL.revokeObjectURL(url);
          return;
        }

        objectUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;

        audio.onplay = () => {
          if (!mountedRef.current || reqSeqRef.current !== seq) return;
          setStatus('speaking');
          setAnnouncement('Speaking');
        };

        audio.onended = () => {
          if (!mountedRef.current || reqSeqRef.current !== seq) return;
          teardownAudio();
          setStatus('idle');
          setSpeakingTurnId(null);
          setAnnouncement('Stopped');
        };

        audio.onerror = () => {
          if (!mountedRef.current || reqSeqRef.current !== seq) return;
          teardownAudio();
          setStatus('error');
          setSpeakingTurnId(null);
          showError("Couldn't play the voice reply.");
        };

        await audio.play();
      } catch {
        if (!mountedRef.current || reqSeqRef.current !== seq) return;
        teardownAudio();
        setStatus('error');
        setSpeakingTurnId(null);
        showError("Couldn't play the voice reply.");
      }
    },
    [isSupported, teardownAudio, clearError, showError],
  );

  // Stop on unmount and tab hide
  useEffect(() => {
    mountedRef.current = true;
    const onVisibility = () => {
      if (document.hidden) {
        reqSeqRef.current += 1;
        teardownAudio();
        if (mountedRef.current) {
          setStatus('idle');
          setSpeakingTurnId(null);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mountedRef.current = false;
      reqSeqRef.current += 1;
      document.removeEventListener('visibilitychange', onVisibility);
      if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
      teardownAudio();
    };
  }, [teardownAudio]);

  return {
    isSupported,
    speakMode,
    setSpeakMode,
    toggleSpeakMode,
    status,
    speakingTurnId,
    error,
    clearError,
    announcement,
    speak,
    stop,
    unlockAudio,
  };
}
