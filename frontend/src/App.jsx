import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Plus, FolderOpen } from 'lucide-react';
import AppShell from './components/layout/AppShell.jsx';
import CaseRail from './components/layout/CaseRail.jsx';
import TopBar from './components/layout/TopBar.jsx';
import RightPanel from './components/layout/RightPanel.jsx';
import DualPaneWorkspace from './components/layout/DualPaneWorkspace.jsx';
import EvidenceList from './components/evidence/EvidenceList.jsx';
import TimelineView from './components/evidence/TimelineView.jsx';
import Inspector from './components/evidence/Inspector.jsx';
import EvidenceGraphModal from './components/evidence/EvidenceGraphModal.jsx';
import UploadHero from './components/case/UploadHero.jsx';
import CaseHub from './components/case/CaseHub.jsx';
import CaseBrief from './components/case/CaseBrief.jsx';
import SampleQuestions from './components/case/SampleQuestions.jsx';
import Conversation from './components/case/Conversation.jsx';
import Composer from './components/case/Composer.jsx';
import CasePane from './components/case/CasePane.jsx';
import NewCaseModal from './components/case/NewCaseModal.jsx';
import DeleteCaseModal from './components/case/DeleteCaseModal.jsx';
import CameraUploadModal from './components/case/CameraUploadModal.jsx';
import PrintBrief from './components/case/PrintBrief.jsx';
import CommandPalette from './components/ui/CommandPalette.jsx';
import AuthScreen from './components/auth/AuthScreen.jsx';
import IntroSplash from './components/ui/IntroSplash.jsx';
import { BrandMark } from './components/ui/BrandMark.jsx';
import Toast from './components/ui/Toast.jsx';
import Button from './components/ui/Button.jsx';
import { useAuth } from './state/AuthContext.jsx';
import { CaseStoreProvider, useCaseStore } from './state/CaseStore.jsx';
import { useSpeakReply } from './hooks/useSpeakReply.js';
import {
  askQuestion,
  deleteCase,
  downloadForensicReport,
  getEvidence,
  getMockMode,
  synthesizeSpeech,
  uploadEvidence,
} from './services/api.js';
import { sampleQuestions } from './services/mockData.js';
import { splitSourceId } from './lib/citations.js';
import { buildCaseTimeline } from './lib/timeline.js';

const PANEL_DEFAULTS = {
  leftWidth: 260,
  leftMin: 210,
  leftMax: 400,
  rightWidth: 320,
  rightMin: 240,
  rightMax: 480,
};

function readStoredNumber(key, fallback, min, max) {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      return Math.min(max, Math.max(min, Math.round(parsed)));
    }
  } catch {
    // Ignore storage access errors
  }
  return fallback;
}

function readStoredBool(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // Ignore storage access errors
  }
  return fallback;
}

function writeStoredPref(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage access errors
  }
}

function getHighlightStorageKey(userId) {
  return userId ? `fq:highlightEntities:${userId}` : null;
}

let idCounter = 0;

function createId(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  idCounter += 1;
  return `${prefix}_${Date.now()}_${idCounter}_${Math.random().toString(36).slice(2, 7)}`;
}

function readInitialHighlightPref(userId) {
  const key = getHighlightStorageKey(userId);
  if (!key) return true;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === 'false') return false;
  } catch {
    // Ignore storage access errors
  }
  return true;
}

export default function App() {
  const { session, user, authLoading, signOut } = useAuth();
  const [introState, setIntroState] = useState('playing'); // 'playing' | 'revealing' | 'done'

  const isRevealed = introState !== 'playing';
  const showSplash = introState !== 'done';

  let appContent;
  if (authLoading) {
    appContent = (
      <div className="desk-wash desk-grain flex min-h-dvh flex-col items-center justify-center px-4 text-ink-900" />
    );
  } else if (!session || !user?.id) {
    appContent = <AuthScreen />;
  } else {
    appContent = (
      <CaseStoreProvider key={user.id} userId={user.id}>
        <div className="h-dvh w-full">
          <AuthenticatedWorkspace user={user} onSignOut={signOut} />
        </div>
      </CaseStoreProvider>
    );
  }

  return (
    <>
      <div
        className={
          introState === 'playing'
            ? 'app-reveal-root awaiting-reveal h-full w-full'
            : introState === 'revealing'
              ? 'app-reveal-root is-revealed h-full w-full'
              : 'app-reveal-root h-full w-full'
        }
        aria-hidden={!isRevealed ? true : undefined}
        inert={!isRevealed ? '' : undefined}
      >
        {appContent}
      </div>

      {showSplash && (
        <IntroSplash
          pendingAuth={authLoading}
          onRevealStart={() => setIntroState('revealing')}
          onDone={() => setIntroState('done')}
        />
      )}
    </>
  );
}

function AuthenticatedWorkspace({ user, onSignOut }) {
  const { state, dispatch, isHydrated } = useCaseStore();
  const [isMockMode] = useState(() => getMockMode());
  const speakReply = useSpeakReply();
  const speakReplyRef = useRef(speakReply);
  speakReplyRef.current = speakReply;
  const [highlightEntities, setHighlightEntities] = useState(() =>
    readInitialHighlightPref(user.id),
  );

  const [leftOpen, setLeftOpen] = useState(() =>
    typeof window === 'undefined' ? true : readStoredBool('fq_case_desk_open', true),
  );
  const [leftWidth, setLeftWidth] = useState(() =>
    typeof window === 'undefined'
      ? PANEL_DEFAULTS.leftWidth
      : readStoredNumber(
          'fq_case_desk_width',
          PANEL_DEFAULTS.leftWidth,
          PANEL_DEFAULTS.leftMin,
          PANEL_DEFAULTS.leftMax,
        ),
  );
  const [rightOpen, setRightOpen] = useState(() => {
    if (typeof window === 'undefined') return true;
    const fallback = window.innerWidth >= 900;
    return readStoredBool('fq_evidence_bar_open', fallback);
  });
  const [rightWidth, setRightWidth] = useState(() =>
    typeof window === 'undefined'
      ? PANEL_DEFAULTS.rightWidth
      : readStoredNumber(
          'fq_evidence_bar_width',
          PANEL_DEFAULTS.rightWidth,
          PANEL_DEFAULTS.rightMin,
          PANEL_DEFAULTS.rightMax,
        ),
  );

  const handleToggleLeftPanel = useCallback(() => {
    setLeftOpen((prev) => {
      const next = !prev;
      writeStoredPref('fq_case_desk_open', next);
      return next;
    });
  }, []);

  const handleResizeLeft = useCallback((nextWidth) => {
    setLeftWidth(nextWidth);
    writeStoredPref('fq_case_desk_width', nextWidth);
  }, []);

  const handleToggleRightPref = useCallback((updater) => {
    setRightOpen((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      writeStoredPref('fq_evidence_bar_open', next);
      return next;
    });
  }, []);

  const handleResizeRight = useCallback((nextWidth) => {
    setRightWidth(nextWidth);
    writeStoredPref('fq_evidence_bar_width', nextWidth);
  }, []);
  const [rightTab, setRightTab] = useState('evidence');
  const [railOpenMobile, setRailOpenMobile] = useState(false);
  const [view, setView] = useState('hub'); // 'hub' | 'workspace'

  const [newCaseOpen, setNewCaseOpen] = useState(false);
  const [cameraTargetChatId, setCameraTargetChatId] = useState(null);
  const [graphOpen, setGraphOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [deleteState, setDeleteState] = useState({
    target: null,
    isDeleting: false,
    error: null,
  });

  const [pinnedOnlyByCase, setPinnedOnlyByCase] = useState({});
  const [printMode, setPrintMode] = useState('all');
  const [exportingPdfByCase, setExportingPdfByCase] = useState({});
  const [audioByMsg, setAudioByMsg] = useState({});

  const [inspectorByCase, setInspectorByCase] = useState({});
  const [uploadingByCase, setUploadingByCase] = useState({});
  const [scrolled, setScrolled] = useState(false);
  const [toasts, setToasts] = useState([]);

  const scrollContainerRef = useRef(null);
  const composerInputRef = useRef(null);
  const flashCounterRef = useRef(1);
  const liveSyncedRef = useRef(new Set());
  const toastTimersRef = useRef(new Map());
  const audioUrlsRef = useRef(new Map());
  const askInFlightRef = useRef(new Set());
  const appMountedRef = useRef(true);

  const activeCase = state.activeCaseId ? state.cases[state.activeCaseId] || null : null;
  const casesList = useMemo(
    () => state.order.map((id) => state.cases[id]).filter(Boolean),
    [state.order, state.cases],
  );

  const pushToast = useCallback((message, tone = 'info', duration = 3400) => {
    const id = createId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    const timer = setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      toastTimersRef.current.delete(id);
    }, duration);
    toastTimersRef.current.set(id, timer);
  }, []);

  const dismissToast = useCallback((id) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    appMountedRef.current = true;
    const timers = toastTimersRef.current;
    const audioUrls = audioUrlsRef.current;
    return () => {
      appMountedRef.current = false;
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      for (const url of audioUrls.values()) {
        URL.revokeObjectURL(url);
      }
      audioUrls.clear();
    };
  }, []);

  const triggerSpeak = useCallback(async (messageId, text, { autoPlay = true } = {}) => {
    const cleanText = (text || '').trim();
    if (!messageId || !cleanText) return;

    // Revoke any previous audio URL for this message before replacing
    const prevUrl = audioUrlsRef.current.get(messageId);
    if (prevUrl) {
      URL.revokeObjectURL(prevUrl);
      audioUrlsRef.current.delete(messageId);
    }

    setAudioByMsg((prev) => ({
      ...prev,
      [messageId]: { status: 'loading', url: null, error: null, autoPlay, text: cleanText },
    }));

    try {
      const objectUrl = await synthesizeSpeech(cleanText);
      if (!appMountedRef.current) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      audioUrlsRef.current.set(messageId, objectUrl);
      setAudioByMsg((prev) => ({
        ...prev,
        [messageId]: { status: 'ready', url: objectUrl, error: null, autoPlay, text: cleanText },
      }));
    } catch (err) {
      if (!appMountedRef.current) return;
      setAudioByMsg((prev) => ({
        ...prev,
        [messageId]: {
          status: 'error',
          url: null,
          error: err?.message || 'Speech synthesis failed.',
          autoPlay: false,
          text: cleanText,
        },
      }));
    }
  }, []);

  // Persist entity highlighting preference per authenticated user
  const handleToggleHighlightEntities = useCallback(() => {
    setHighlightEntities((prev) => {
      const next = !prev;
      const key = getHighlightStorageKey(user.id);
      if (key) {
        try {
          window.localStorage.setItem(key, next ? 'true' : 'false');
        } catch {
          // Ignore storage errors
        }
      }
      return next;
    });
  }, [user.id]);

  // Global keyboard shortcuts: Ctrl/Cmd+K for Command Palette, "/" focuses composer
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (newCaseOpen || cameraTargetChatId || graphOpen || commandPaletteOpen || deleteState.target) return;

      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) {
        return;
      }
      if (!composerInputRef.current) return;
      e.preventDefault();
      composerInputRef.current.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [newCaseOpen, cameraTargetChatId, graphOpen, commandPaletteOpen, deleteState.target]);

  // Restore scroll position when switching cases
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !activeCase) return;
    const saved = state.scrollPositions[activeCase.id] || 0;
    container.scrollTop = saved;
    setScrolled(saved > 4);
  }, [activeCase?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset inspector tab cleanly if newly selected case has no selection yet
  const activeInspectorSelection = activeCase ? inspectorByCase[activeCase.id] || null : null;
  useEffect(() => {
    if (!activeInspectorSelection && rightTab === 'inspector') {
      setRightTab('evidence');
    }
  }, [activeCase?.id, activeInspectorSelection, rightTab]);

  // In Live API mode, call getEvidence on selecting a case that is not brand-new (isFresh: false)
  useEffect(() => {
    if (isMockMode || !activeCase?.id || activeCase.isFresh) return;
    const chatId = activeCase.id;
    const syncKey = `${chatId}:live`;
    if (liveSyncedRef.current.has(syncKey)) return;
    liveSyncedRef.current.add(syncKey);

    let cancelled = false;
    (async () => {
      try {
        const res = await getEvidence(chatId);
        if (cancelled) return;
        dispatch({ type: 'MERGE_REMOTE_FILES', chatId, files: res?.files || [] });
      } catch (err) {
        if (cancelled) return;
        pushToast(err?.message || `Failed to load evidence for ${chatId}`, 'error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isMockMode, activeCase?.id, activeCase?.isFresh, dispatch, pushToast]);

  const splitCase =
    state.splitCaseId &&
    state.cases[state.splitCaseId] &&
    state.splitCaseId !== activeCase?.id
      ? state.cases[state.splitCaseId]
      : null;
  const splitOpen = Boolean(splitCase);

  // Sync evidence for Reference Case B in Live API mode when not fresh
  useEffect(() => {
    if (isMockMode || !splitCase?.id || splitCase.isFresh) return;
    const chatId = splitCase.id;
    const syncKey = `${chatId}:live`;
    if (liveSyncedRef.current.has(syncKey)) return;
    liveSyncedRef.current.add(syncKey);

    let cancelled = false;
    (async () => {
      try {
        const res = await getEvidence(chatId);
        if (cancelled) return;
        dispatch({ type: 'MERGE_REMOTE_FILES', chatId, files: res?.files || [] });
      } catch (err) {
        if (cancelled) return;
        pushToast(err?.message || `Failed to load evidence for ${chatId}`, 'error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isMockMode, splitCase?.id, splitCase?.isFresh, dispatch, pushToast]);

  const handleOpenSplit = useCallback(
    (chatId) => {
      if (!chatId || !state.cases[chatId]) return;
      if (chatId === activeCase?.id) {
        pushToast('Select a different case to compare side-by-side.', 'info');
        return;
      }
      dispatch({ type: 'OPEN_SPLIT', chatId });
    },
    [state.cases, activeCase?.id, dispatch, pushToast],
  );

  const handleCloseSplit = useCallback(() => {
    dispatch({ type: 'CLOSE_SPLIT' });
  }, [dispatch]);

  const handleToggleSplitView = useCallback(() => {
    if (splitOpen) {
      dispatch({ type: 'CLOSE_SPLIT' });
      return;
    }
    const others = casesList
      .filter((c) => c.id !== activeCase?.id)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (others.length === 0) {
      pushToast('Create another case to use split view.', 'info');
      return;
    }
    dispatch({ type: 'OPEN_SPLIT', chatId: others[0].id });
  }, [splitOpen, casesList, activeCase?.id, dispatch, pushToast]);

  const handleSwapSplitPanes = useCallback(() => {
    dispatch({ type: 'SWAP_SPLIT_PANES' });
  }, [dispatch]);

  const handleReferenceToPrimary = useCallback(
    (refData) => {
      if (!activeCase?.id || !refData) return;
      dispatch({
        type: 'ADD_CROSS_CASE_REF',
        targetChatId: activeCase.id,
        refData,
      });
      pushToast(
        `Referenced from Case #${refData.sourceCaseNumber} into Case #${activeCase.caseNumber}.`,
        'success',
      );
    },
    [activeCase?.id, activeCase?.caseNumber, dispatch, pushToast],
  );

  const handleRemoveCrossRef = useCallback(
    (targetChatId, refId) => {
      dispatch({ type: 'REMOVE_CROSS_CASE_REF', targetChatId, refId });
    },
    [dispatch],
  );

  const handleOpenSourceCase = useCallback(
    (sourceCaseId) => {
      if (!sourceCaseId || !state.cases[sourceCaseId]) {
        pushToast('Source case is no longer available.', 'error');
        return;
      }
      if (sourceCaseId === activeCase?.id) return;
      dispatch({ type: 'OPEN_SPLIT', chatId: sourceCaseId });
    },
    [state.cases, activeCase?.id, dispatch, pushToast],
  );

  const handleSelectCase = useCallback(
    (chatId) => {
      speakReplyRef.current?.stop();
      if (scrollContainerRef.current && activeCase) {
        dispatch({
          type: 'SET_SCROLL',
          chatId: activeCase.id,
          top: scrollContainerRef.current.scrollTop,
        });
      }
      dispatch({ type: 'SELECT_CASE', chatId });
      setView('workspace');
    },
    [activeCase, dispatch],
  );

  const handleCreateCase = useCallback(
    ({ id, caseNumber, caseName, status }) => {
      if (scrollContainerRef.current && activeCase) {
        dispatch({
          type: 'SET_SCROLL',
          chatId: activeCase.id,
          top: scrollContainerRef.current.scrollTop,
        });
      }
      dispatch({ type: 'CREATE_CASE', id, caseNumber, caseName, status });
      setRightTab('evidence');
      setView('workspace');
      pushToast(`Created Case #${caseNumber} · ${caseName}.`, 'success');
    },
    [activeCase, dispatch, pushToast],
  );

  const finalizeLocalDelete = useCallback(
    (chatId) => {
      // Revoke any synthesized audio object URLs belonging to the deleted case
      const caseMessages = state.cases[chatId]?.messages || [];
      if (caseMessages.length > 0) {
        setAudioByMsg((prev) => {
          const next = { ...prev };
          for (const msg of caseMessages) {
            const url = audioUrlsRef.current.get(msg.id);
            if (url) {
              URL.revokeObjectURL(url);
              audioUrlsRef.current.delete(msg.id);
            }
            delete next[msg.id];
          }
          return next;
        });
      }
      liveSyncedRef.current.delete(`${chatId}:live`);
      setInspectorByCase((prev) => {
        const next = { ...prev };
        delete next[chatId];
        return next;
      });
      setUploadingByCase((prev) => {
        const next = { ...prev };
        delete next[chatId];
        return next;
      });
      setPinnedOnlyByCase((prev) => {
        const next = { ...prev };
        delete next[chatId];
        return next;
      });
      const remainingCount = state.order.filter((cid) => cid !== chatId).length;
      dispatch({ type: 'DELETE_CASE', chatId });
      setDeleteState({ target: null, isDeleting: false, error: null });
      setRightTab('evidence');
      if (remainingCount === 0) {
        setView('hub');
      }
      pushToast('Case deleted.', 'success');
    },
    [state.cases, state.order, dispatch, pushToast],
  );

  const handleConfirmDeleteCase = useCallback(async () => {
    const target = deleteState.target;
    if (!target) return;
    setDeleteState((prev) => ({ ...prev, isDeleting: true, error: null }));
    try {
      await deleteCase(target.id);
      finalizeLocalDelete(target.id);
    } catch (err) {
      setDeleteState((prev) => ({
        ...prev,
        isDeleting: false,
        error: err?.message || 'Unable to delete case from backend.',
      }));
    }
  }, [deleteState.target, finalizeLocalDelete]);

  const handleUploadFilesForCase = useCallback(
    async (chatId, files, summaryFocus) => {
      if (!chatId) return false;

      setUploadingByCase((prev) => ({ ...prev, [chatId]: true }));
      try {
        const res = await uploadEvidence(chatId, files, summaryFocus);
        // Mark synced before flipping isFresh to false so we don't fire a redundant immediate GET
        liveSyncedRef.current.add(`${chatId}:live`);
        dispatch({
          type: 'APPLY_UPLOAD',
          chatId,
          payload: res,
          summaryFocus,
        });
        const count = res?.files_indexed?.length || files.length;
        pushToast(
          `Indexed ${count} ${count === 1 ? 'file' : 'files'} into ${chatId}.`,
          'success',
        );
        return true;
      } catch (err) {
        pushToast(err?.message || 'Upload failed. Staged files were kept.', 'error');
        return false;
      } finally {
        setUploadingByCase((prev) => ({ ...prev, [chatId]: false }));
      }
    },
    [dispatch, pushToast],
  );

  const handleUploadFiles = useCallback(
    (files, summaryFocus) => handleUploadFilesForCase(activeCase?.id, files, summaryFocus),
    [activeCase?.id, handleUploadFilesForCase],
  );

  const handleUploadPhoto = useCallback(
    async (photoFile, summaryFocus) => {
      const chatId = cameraTargetChatId || activeCase?.id;
      if (!chatId) {
        throw new Error('No active case selected.');
      }
      const res = await uploadEvidence(chatId, [photoFile], summaryFocus);
      const indexed = Array.isArray(res?.files_indexed) ? res.files_indexed : [];
      if (indexed.length === 0) {
        throw new Error('Backend did not return any indexed evidence record for the photo.');
      }
      liveSyncedRef.current.add(`${chatId}:live`);
      dispatch({
        type: 'APPLY_UPLOAD',
        chatId,
        payload: res,
        summaryFocus,
      });
      const newIds = indexed.map((f) => f.evidence_id).filter(Boolean).join(', ');
      pushToast(
        newIds ? `Photo uploaded and indexed (${newIds}).` : 'Photo uploaded and indexed.',
        'success',
      );
      return res;
    },
    [cameraTargetChatId, activeCase?.id, dispatch, pushToast],
  );

  const runAsk = useCallback(
    async (chatId, question, scopeIds, messageId, { speak = false } = {}) => {
      askInFlightRef.current.add(chatId);
      try {
        const payload = await askQuestion(chatId, question, scopeIds);
        dispatch({
          type: 'FINISH_ASK',
          chatId,
          messageId,
          payload,
        });
        requestAnimationFrame(() => {
          document
            .getElementById(`turn-${messageId}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
        if (speak || speakReplyRef.current?.speakMode) {
          const spokenText = payload?.abstained
            ? 'The active case files do not contain enough verifiable evidence to answer this question.'
            : payload?.answer || '';
          if (spokenText.trim()) {
            speakReplyRef.current.speak(messageId, spokenText);
          }
        }
      } catch (err) {
        dispatch({
          type: 'FAIL_ASK',
          chatId,
          messageId,
          error: err?.message || 'Unexpected error querying backend.',
        });
      } finally {
        askInFlightRef.current.delete(chatId);
      }
    },
    [dispatch, triggerSpeak],
  );

  const handleAskForCase = useCallback(
    (chatId, rawQuestion, options = {}) => {
      const targetCase = state.cases[chatId];
      const question = (rawQuestion || '').trim();
      if (!targetCase || !question) return;
      // Synchronous lock prevents duplicate concurrent POST /ask submits before React re-renders
      if (askInFlightRef.current.has(chatId)) return;
      const isInFlight = targetCase.messages.some(
        (m) => m.kind !== 'cross_case_reference' && m.status === 'loading',
      );
      if (isInFlight) return;
      askInFlightRef.current.add(chatId);

      const messageId = createId('msg');
      const validFileIds = new Set(targetCase.files.map((f) => f.evidence_id).filter(Boolean));
      const scopeIds = Array.from(
        new Set((targetCase.activeIds || []).filter((id) => validFileIds.has(id))),
      );

      dispatch({ type: 'SET_DRAFT', chatId, value: '' });
      dispatch({ type: 'START_ASK', chatId, messageId, question, scopeIds });
      if (chatId === activeCase?.id) {
        setPinnedOnlyByCase((prev) => (prev[chatId] ? { ...prev, [chatId]: false } : prev));
        requestAnimationFrame(() => {
          if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTo({
              top: scrollContainerRef.current.scrollHeight,
              behavior: 'smooth',
            });
          }
        });
      }

      runAsk(chatId, question, scopeIds, messageId, { speak: Boolean(options?.speak) });
    },
    [state.cases, activeCase?.id, dispatch, runAsk],
  );

  const handleAsk = useCallback(
    (rawQuestion, options = {}) => {
      if (!activeCase?.id) return;
      handleAskForCase(activeCase.id, rawQuestion, options);
    },
    [activeCase?.id, handleAskForCase],
  );

  const handleRetryForCase = useCallback(
    (chatId, message) => {
      const targetCase = state.cases[chatId];
      if (!targetCase || !message) return;
      const scopeIds = Array.isArray(message.scopeIds)
        ? [...message.scopeIds]
        : [...targetCase.activeIds];

      dispatch({
        type: 'RETRY_ASK_START',
        chatId,
        messageId: message.id,
        scopeIds,
      });
      runAsk(chatId, message.question, scopeIds, message.id);
    },
    [state.cases, dispatch, runAsk],
  );

  const handleRetry = useCallback(
    (message) => {
      if (!activeCase?.id) return;
      handleRetryForCase(activeCase.id, message);
    },
    [activeCase?.id, handleRetryForCase],
  );

  const handleExportBrief = useCallback((mode = 'all') => {
    setPrintMode(mode);
    setTimeout(() => {
      window.print();
    }, 60);
  }, []);

  const handleExportPdf = useCallback(async () => {
    if (!activeCase?.id) return;
    if (isMockMode) {
      pushToast('Switch to Live API to export a forensic PDF report.', 'info');
      return;
    }
    const chatId = activeCase.id;
    if (exportingPdfByCase[chatId]) return;

    setExportingPdfByCase((prev) => ({ ...prev, [chatId]: true }));
    try {
      const { filename, reportSha256 } = await downloadForensicReport(chatId);
      const hashNote = reportSha256
        ? ` · SHA-256: ${reportSha256.slice(0, 12)}…`
        : '';
      pushToast(`Downloaded ${filename}${hashNote}`, 'success', 5500);
    } catch (err) {
      pushToast(
        err?.message || 'Backend failed to generate the PDF report.',
        'error',
        5500,
      );
    } finally {
      setExportingPdfByCase((prev) => ({ ...prev, [chatId]: false }));
    }
  }, [activeCase?.id, isMockMode, exportingPdfByCase, pushToast]);

  const handleJumpToQuestion = useCallback(
    (messageId) => {
      if (!activeCase) return;
      setPinnedOnlyByCase((prev) =>
        prev[activeCase.id] ? { ...prev, [activeCase.id]: false } : prev,
      );
      requestAnimationFrame(() => {
        const el = document.getElementById(`turn-${messageId}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    },
    [activeCase],
  );

  const openInspectorForMessage = useCallback(
    (focusedSource, message, orderedSources = []) => {
      if (!activeCase || !message) return;
      const excerptLookup = new Map(
        (message.excerpts || []).map((ex) => [ex.source, ex.text]),
      );
      const sourceOrder = [];
      const seen = new Set();

      for (const entry of orderedSources || []) {
        if (entry?.source && !seen.has(entry.source)) {
          seen.add(entry.source);
          sourceOrder.push(entry.source);
        }
      }
      for (const ex of message.excerpts || []) {
        if (ex?.source && !seen.has(ex.source)) {
          seen.add(ex.source);
          sourceOrder.push(ex.source);
        }
      }
      if (focusedSource && !seen.has(focusedSource)) {
        sourceOrder.unshift(focusedSource);
      }

      const items = sourceOrder.map((src) => ({
        source: src,
        text: excerptLookup.get(src) || '',
        citedInAnswer: true,
      }));

      const targetSource = focusedSource || items[0]?.source || null;
      const flashKey = ++flashCounterRef.current;

      setInspectorByCase((prev) => ({
        ...prev,
        [activeCase.id]: {
          focusedSource: targetSource,
          flashKey,
          subtitle: `${items.length} ${items.length === 1 ? 'source' : 'sources'} cited in answer`,
          items,
        },
      }));
      setRightTab('inspector');
      setRightOpen(true);
    },
    [activeCase],
  );

  const openInspectorForBrief = useCallback(
    (focusedSource, numberMap) => {
      if (!activeCase?.brief) return;
      const briefExcerpts = activeCase.brief.excerpts || {};
      const ordered = numberMap ? Array.from(numberMap.keys()) : [];
      const allSources = Array.from(
        new Set([...ordered, ...(activeCase.brief.citations || []), focusedSource]),
      ).filter(Boolean);

      const items = allSources.map((src) => ({
        source: src,
        text: briefExcerpts[src]?.text || '',
        citedInAnswer: false,
      }));

      const flashKey = ++flashCounterRef.current;
      setInspectorByCase((prev) => ({
        ...prev,
        [activeCase.id]: {
          focusedSource,
          flashKey,
          subtitle: 'Sources referenced in Case Brief',
          items,
        },
      }));
      setRightTab('inspector');
      setRightOpen(true);
    },
    [activeCase],
  );

  const openInspectorForAbstention = useCallback(
    (focusedSource, passages = []) => {
      if (!activeCase) return;
      const items = passages.map((ex) => ({
        source: ex.source,
        text: ex.text || '',
        citedInAnswer: false,
      }));
      const flashKey = ++flashCounterRef.current;

      setInspectorByCase((prev) => ({
        ...prev,
        [activeCase.id]: {
          focusedSource,
          flashKey,
          subtitle: 'Closest passages (not sufficient to answer)',
          items,
        },
      }));
      setRightTab('inspector');
      setRightOpen(true);
    },
    [activeCase],
  );

  const handleSelectTimelineEvent = useCallback(
    (ev) => {
      if (!activeCase || !ev) return;
      const flashKey = ++flashCounterRef.current;
      setInspectorByCase((prev) => ({
        ...prev,
        [activeCase.id]: {
          focusedSource: ev.source,
          flashKey,
          subtitle: `Timeline event · ${ev.timestampLabel}`,
          items: [{ source: ev.source, text: ev.text, citedInAnswer: false }],
        },
      }));
      setRightTab('inspector');
      setRightOpen(true);
    },
    [activeCase],
  );

  const handleViewGraphExcerptInInspector = useCallback(
    (source, excerptObj) => {
      if (!activeCase || !source) return;
      setGraphOpen(false);
      if (splitOpen) {
        dispatch({ type: 'CLOSE_SPLIT' });
      }

      const items = [];
      const seen = new Set();
      const pushItem = (src, text, citedInAnswer) => {
        if (!src || seen.has(src)) return;
        seen.add(src);
        items.push({ source: src, text: text || '', citedInAnswer: Boolean(citedInAnswer) });
      };

      pushItem(source, excerptObj?.text || '', Boolean(excerptObj?.messageId));

      if (excerptObj?.messageId) {
        const msg = (activeCase.messages || []).find((m) => m.id === excerptObj.messageId);
        if (msg?.excerpts) {
          for (const ex of msg.excerpts) {
            pushItem(ex.source, ex.text, (msg.citations || []).includes(ex.source));
          }
        }
      } else if (activeCase.brief?.excerpts) {
        for (const [src, ex] of Object.entries(activeCase.brief.excerpts)) {
          if (src === source) pushItem(src, ex?.text, false);
        }
      }

      const flashKey = ++flashCounterRef.current;
      setInspectorByCase((prev) => ({
        ...prev,
        [activeCase.id]: {
          focusedSource: source,
          flashKey,
          subtitle: 'Opened from Evidence Relationship Graph',
          items,
        },
      }));
      setRightTab('inspector');
      setRightOpen(true);
    },
    [activeCase, splitOpen, dispatch],
  );

  const handleAskAboutSource = useCallback(
    (source) => {
      if (!activeCase) return;
      const { filename, chunk } = splitSourceId(source);
      const prompt = `What does ${filename}${chunk ? ` (#${chunk})` : ''} say?`;
      dispatch({ type: 'SET_DRAFT', chatId: activeCase.id, value: prompt });
      composerInputRef.current?.focus();
    },
    [activeCase, dispatch],
  );

  const timelineEvents = useMemo(() => buildCaseTimeline(activeCase), [activeCase]);

  const files = activeCase?.files || [];
  const activeIds = activeCase?.activeIds || [];
  const activeCount = files.filter((f) => activeIds.includes(f.evidence_id)).length;
  const totalCount = files.length;
  const messages = activeCase?.messages || [];
  const nonRefMessages = messages.filter((m) => m.kind !== 'cross_case_reference');
  const pinnedCount = nonRefMessages.filter(
    (m) => m.status === 'done' && !m.abstained && m.pinned,
  ).length;
  const pinnedOnly = activeCase ? Boolean(pinnedOnlyByCase[activeCase.id]) && pinnedCount > 0 : false;
  const isInFlight = nonRefMessages.some((m) => m.status === 'loading');
  const isUploading = activeCase ? Boolean(uploadingByCase[activeCase.id]) : false;
  const draft = activeCase ? state.drafts[activeCase.id] || '' : '';
  const briefCollapsed = activeCase ? Boolean(state.briefCollapsed[activeCase.id]) : false;
  const chips = activeCase ? sampleQuestions(activeCase.id, files) : [];
  const hasFiles = totalCount > 0;
  const hasMessages = nonRefMessages.length > 0;

  if (view === 'hub') {
    return (
      <>
        <CaseHub
          user={user}
          cases={casesList}
          isLoading={!isHydrated}
          onOpenNewCase={() => setNewCaseOpen(true)}
          onSelectCase={handleSelectCase}
          onRequestDeleteCase={(target) =>
            setDeleteState({ target, isDeleting: false, error: null })
          }
          onSignOut={onSignOut}
        />

        <NewCaseModal
          isOpen={newCaseOpen}
          existingCases={casesList}
          onClose={() => setNewCaseOpen(false)}
          onCreate={handleCreateCase}
        />

        <DeleteCaseModal
          targetCase={deleteState.target}
          isDeleting={deleteState.isDeleting}
          error={deleteState.error}
          onClose={() =>
            !deleteState.isDeleting &&
            setDeleteState({ target: null, isDeleting: false, error: null })
          }
          onConfirm={handleConfirmDeleteCase}
          onRemoveLocalOnly={() =>
            deleteState.target && finalizeLocalDelete(deleteState.target.id)
          }
        />

        <Toast toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <>
      <AppShell
        railOpenMobile={railOpenMobile}
        onCloseRailMobile={() => setRailOpenMobile(false)}
        leftOpen={leftOpen}
        leftWidth={leftWidth}
        onResizeLeft={handleResizeLeft}
        onResetLeftWidth={() => handleResizeLeft(PANEL_DEFAULTS.leftWidth)}
        showRightDock={Boolean(activeCase) && !splitOpen}
        rightOpen={Boolean(activeCase) && rightOpen && !splitOpen}
        rightWidth={rightWidth}
        onResizeRight={handleResizeRight}
        onResetRightWidth={() => handleResizeRight(PANEL_DEFAULTS.rightWidth)}
        onCloseRightOverlay={() => handleToggleRightPref(false)}
        rail={
          <CaseRail
            cases={casesList}
            activeCaseId={activeCase?.id}
            splitCaseId={splitCase?.id || null}
            onSelectCase={handleSelectCase}
            onBackToHub={() => {
              speakReplyRef.current?.stop();
              setView('hub');
            }}
            onOpenNewCase={() => setNewCaseOpen(true)}
            onRenameCase={(chatId, caseName) =>
              dispatch({ type: 'RENAME_CASE', chatId, caseName })
            }
            onTogglePinCase={(chatId) =>
              dispatch({ type: 'TOGGLE_PIN_CASE', chatId })
            }
            onOpenSplit={handleOpenSplit}
            onCloseSplit={handleCloseSplit}
            onRequestDeleteCase={(target) =>
              setDeleteState({ target, isDeleting: false, error: null })
            }
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            onCloseMobile={() => setRailOpenMobile(false)}
            user={user}
            onSignOut={onSignOut}
          />
        }
        topBar={
          <TopBar
            hasActiveCase={Boolean(activeCase)}
            caseId={activeCase?.id}
            title={activeCase?.title || 'ForensicQuery'}
            status={activeCase?.status}
            fileCount={totalCount}
            activeCount={activeCount}
            pinnedCount={pinnedCount}
            pinnedOnly={pinnedOnly}
            isMockMode={isMockMode}
            isExportingPdf={activeCase ? Boolean(exportingPdfByCase[activeCase.id]) : false}
            scrolled={scrolled}
            leftOpen={leftOpen}
            rightOpen={rightOpen && !splitOpen}
            graphOpen={graphOpen}
            splitOpen={splitOpen}
            onOpenMobileRail={() => setRailOpenMobile(true)}
            onToggleLeftPanel={handleToggleLeftPanel}
            onBackToHub={() => {
              speakReplyRef.current?.stop();
              setView('hub');
            }}
            onSignOut={onSignOut}
            onToggleRightPanel={() => {
              if (splitOpen) {
                handleCloseSplit();
                handleToggleRightPref(true);
              } else {
                handleToggleRightPref((prev) => !prev);
              }
            }}
            onToggleGraph={() => setGraphOpen((prev) => !prev)}
            onToggleSplitView={handleToggleSplitView}
            onChangeStatus={(nextStatus) =>
              activeCase &&
              dispatch({ type: 'SET_CASE_STATUS', chatId: activeCase.id, status: nextStatus })
            }
            onTogglePinnedOnly={() =>
              activeCase &&
              setPinnedOnlyByCase((prev) => ({
                ...prev,
                [activeCase.id]: !prev[activeCase.id],
              }))
            }
            onExportPdf={handleExportPdf}
          />
        }
        main={
          activeCase && splitOpen && splitCase ? (
            <DualPaneWorkspace
              ratio={state.splitRatio}
              swapped={state.swappedPanes}
              onChangeRatio={(ratio) => dispatch({ type: 'SET_SPLIT_RATIO', ratio })}
              primaryPane={
                <CasePane
                  caseData={activeCase}
                  role="primary"
                  primaryCase={activeCase}
                  allCases={casesList}
                  draft={state.drafts[activeCase.id] || ''}
                  briefCollapsed={Boolean(state.briefCollapsed[activeCase.id])}
                  isUploading={Boolean(uploadingByCase[activeCase.id])}
                  audioByMsg={audioByMsg}
                  highlightEntities={highlightEntities}
                  onToggleHighlightEntities={handleToggleHighlightEntities}
                  onChangeDraft={(chatId, value) => dispatch({ type: 'SET_DRAFT', chatId, value })}
                  onToggleBriefCollapsed={(chatId) =>
                    dispatch({ type: 'TOGGLE_BRIEF_COLLAPSED', chatId })
                  }
                  onAsk={handleAskForCase}
                  onRetry={handleRetryForCase}
                  onRetryAudio={(messageId, text) =>
                    triggerSpeak(messageId, text, { autoPlay: true })
                  }
                  onTogglePinMessage={(chatId, messageId) =>
                    dispatch({ type: 'TOGGLE_PIN_MESSAGE', chatId, messageId })
                  }
                  onUploadFiles={handleUploadFilesForCase}
                  onOpenCamera={(chatId) => setCameraTargetChatId(chatId)}
                  onToggleEvidence={(chatId, evidenceId) =>
                    dispatch({ type: 'TOGGLE_EVIDENCE', chatId, evidenceId })
                  }
                  onSelectAllEvidence={(chatId) =>
                    dispatch({
                      type: 'SET_ACTIVE_IDS',
                      chatId,
                      activeIds: (state.cases[chatId]?.files || []).map((f) => f.evidence_id),
                    })
                  }
                  onClearEvidence={(chatId) =>
                    dispatch({ type: 'SET_ACTIVE_IDS', chatId, activeIds: [] })
                  }
                  onRemoveCrossRef={handleRemoveCrossRef}
                  onOpenSourceCase={handleOpenSourceCase}
                  onNotify={pushToast}
                  speakReply={speakReply}
                />
              }
              referencePane={
                <CasePane
                  caseData={splitCase}
                  role="reference"
                  primaryCase={activeCase}
                  allCases={casesList}
                  draft={state.drafts[splitCase.id] || ''}
                  briefCollapsed={Boolean(state.briefCollapsed[splitCase.id])}
                  isUploading={Boolean(uploadingByCase[splitCase.id])}
                  audioByMsg={audioByMsg}
                  highlightEntities={highlightEntities}
                  onToggleHighlightEntities={handleToggleHighlightEntities}
                  onChangeDraft={(chatId, value) => dispatch({ type: 'SET_DRAFT', chatId, value })}
                  onToggleBriefCollapsed={(chatId) =>
                    dispatch({ type: 'TOGGLE_BRIEF_COLLAPSED', chatId })
                  }
                  onAsk={handleAskForCase}
                  onRetry={handleRetryForCase}
                  onRetryAudio={(messageId, text) =>
                    triggerSpeak(messageId, text, { autoPlay: true })
                  }
                  onTogglePinMessage={(chatId, messageId) =>
                    dispatch({ type: 'TOGGLE_PIN_MESSAGE', chatId, messageId })
                  }
                  onUploadFiles={handleUploadFilesForCase}
                  onOpenCamera={(chatId) => setCameraTargetChatId(chatId)}
                  onToggleEvidence={(chatId, evidenceId) =>
                    dispatch({ type: 'TOGGLE_EVIDENCE', chatId, evidenceId })
                  }
                  onSelectAllEvidence={(chatId) =>
                    dispatch({
                      type: 'SET_ACTIVE_IDS',
                      chatId,
                      activeIds: (state.cases[chatId]?.files || []).map((f) => f.evidence_id),
                    })
                  }
                  onClearEvidence={(chatId) =>
                    dispatch({ type: 'SET_ACTIVE_IDS', chatId, activeIds: [] })
                  }
                  onSwitchReferenceCase={handleOpenSplit}
                  onSwapPanes={handleSwapSplitPanes}
                  onCloseSplit={handleCloseSplit}
                  onReferenceToPrimary={handleReferenceToPrimary}
                  onNotify={pushToast}
                  speakReply={speakReply}
                />
              }
            />
          ) : activeCase ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Scrollable Center Reading Canvas */}
              <div
                ref={scrollContainerRef}
                onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 4)}
                className="m-scroll-mask-y m-chat-scroll min-h-0 flex-1 overflow-y-auto"
              >
                <div
                  key={activeCase.id}
                  className="m-screen-enter mx-auto w-full max-w-[800px] px-4 pt-6 pb-10 sm:px-6"
                >
                  {!hasFiles ? (
                    <UploadHero
                      key={activeCase.id}
                      onUploadFiles={handleUploadFiles}
                      onOpenCamera={() => setCameraTargetChatId(activeCase.id)}
                      isUploading={isUploading}
                    />
                  ) : (
                    <>
                      <CaseBrief
                        brief={activeCase.brief}
                        fileCount={totalCount}
                        collapsed={briefCollapsed}
                        onToggleCollapse={() =>
                          dispatch({ type: 'TOGGLE_BRIEF_COLLAPSED', chatId: activeCase.id })
                        }
                        activeSource={
                          rightOpen && rightTab === 'inspector'
                            ? activeInspectorSelection?.focusedSource
                            : null
                        }
                        onCitationClick={openInspectorForBrief}
                      />

                      {!hasMessages && (
                        <SampleQuestions
                          questions={chips}
                          disabled={isInFlight}
                          onPick={handleAsk}
                        />
                      )}
                    </>
                  )}

                  <Conversation
                    messages={messages}
                    audioByMsg={audioByMsg}
                    onRetryAudio={(messageId, text) =>
                      triggerSpeak(messageId, text, { autoPlay: true })
                    }
                    totalFileCount={totalCount}
                    targetCaseNumber={activeCase.caseNumber}
                    onRemoveCrossRef={(refId) => handleRemoveCrossRef(activeCase.id, refId)}
                    onOpenSourceCase={handleOpenSourceCase}
                    pinnedOnly={pinnedOnly}
                    onShowAllTurns={() =>
                      setPinnedOnlyByCase((prev) => ({ ...prev, [activeCase.id]: false }))
                    }
                    activeSource={
                      rightOpen && rightTab === 'inspector'
                        ? activeInspectorSelection?.focusedSource
                        : null
                    }
                    onCitationClick={openInspectorForMessage}
                    onViewExcerpts={(msg, ordered) =>
                      openInspectorForMessage(ordered?.[0]?.source, msg, ordered)
                    }
                    onTogglePin={(messageId) =>
                      dispatch({
                        type: 'TOGGLE_PIN_MESSAGE',
                        chatId: activeCase.id,
                        messageId,
                      })
                    }
                    onIncludeAllFiles={() =>
                      dispatch({
                        type: 'SET_ACTIVE_IDS',
                        chatId: activeCase.id,
                        activeIds: files.map((f) => f.evidence_id),
                      })
                    }
                    onInspectAbstentionPassage={openInspectorForAbstention}
                    onRetry={handleRetry}
                    speakReply={speakReply}
                  />
                </div>
              </div>

              {/* Pinned Bottom Composer */}
              <Composer
                caseId={activeCase.id}
                inputRef={composerInputRef}
                value={draft}
                onChange={(val) =>
                  dispatch({ type: 'SET_DRAFT', chatId: activeCase.id, value: val })
                }
                onSubmit={handleAsk}
                activeCount={activeCount}
                totalCount={totalCount}
                isInFlight={isInFlight}
                onOpenEvidence={() => {
                  setRightTab('evidence');
                  setRightOpen(true);
                }}
                onOpenCamera={() => setCameraTargetChatId(activeCase.id)}
                onNotify={pushToast}
                speakReply={speakReply}
              />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-sunken text-ink-500">
                <FolderOpen className="h-5 w-5" />
              </div>
              <h2 className="mt-4 font-serif text-[26px] font-semibold leading-[32px] tracking-[-0.01em] text-ink-900">
                No case selected
              </h2>
              <p className="mt-2 max-w-[380px] text-[14px] leading-[22px] text-ink-500">
                Create a new isolated case workspace to upload evidence files and start cited
                investigation.
              </p>
              <Button
                variant="primary"
                className="mt-5"
                onClick={() => setNewCaseOpen(true)}
              >
                <Plus className="h-4 w-4" />
                <span>New case</span>
              </Button>
            </div>
          )
        }
        rightPanel={
          <RightPanel
            isOpen={Boolean(activeCase) && rightOpen}
            activeTab={rightTab}
            fileCount={totalCount}
            inspectorEnabled={Boolean(activeInspectorSelection)}
            onChangeTab={setRightTab}
            onClose={() => handleToggleRightPref(false)}
            evidenceContent={
              <EvidenceList
                key={activeCase?.id}
                files={files}
                activeIds={activeIds}
                onToggleFile={(evidenceId) =>
                  activeCase &&
                  dispatch({
                    type: 'TOGGLE_EVIDENCE',
                    chatId: activeCase.id,
                    evidenceId,
                  })
                }
                onSelectAll={() =>
                  activeCase &&
                  dispatch({
                    type: 'SET_ACTIVE_IDS',
                    chatId: activeCase.id,
                    activeIds: files.map((f) => f.evidence_id),
                  })
                }
                onSelectNone={() =>
                  activeCase &&
                  dispatch({
                    type: 'SET_ACTIVE_IDS',
                    chatId: activeCase.id,
                    activeIds: [],
                  })
                }
                onUploadFiles={handleUploadFiles}
                onOpenCamera={() => activeCase && setCameraTargetChatId(activeCase.id)}
                isUploading={isUploading}
              />
            }
            timelineContent={
              <TimelineView
                events={timelineEvents}
                onSelectEvent={handleSelectTimelineEvent}
              />
            }
            inspectorContent={
              <Inspector
                selection={activeInspectorSelection}
                files={files}
                highlightEntities={highlightEntities}
                onToggleHighlightEntities={handleToggleHighlightEntities}
                onBackToEvidence={() => setRightTab('evidence')}
                onAskAboutSource={handleAskAboutSource}
              />
            }
          />
        }
      />

      {/* Court-ready print view — visible only under @media print */}
      <PrintBrief caseObj={activeCase} mode={printMode} />

      {/* Modals & Command Palette (hidden during print) */}
      <div className="print:hidden">
        <NewCaseModal
          isOpen={newCaseOpen}
          existingCases={casesList}
          onClose={() => setNewCaseOpen(false)}
          onCreate={handleCreateCase}
        />

        <CameraUploadModal
          isOpen={Boolean(cameraTargetChatId && state.cases[cameraTargetChatId])}
          caseTitle={cameraTargetChatId ? state.cases[cameraTargetChatId]?.title : undefined}
          onClose={() => setCameraTargetChatId(null)}
          onUploadPhoto={handleUploadPhoto}
        />

        <EvidenceGraphModal
          isOpen={Boolean(activeCase) && graphOpen}
          activeCase={activeCase}
          onClose={() => setGraphOpen(false)}
          onViewInInspector={handleViewGraphExcerptInInspector}
        />

        <DeleteCaseModal
          targetCase={deleteState.target}
          isDeleting={deleteState.isDeleting}
          error={deleteState.error}
          onClose={() =>
            !deleteState.isDeleting &&
            setDeleteState({ target: null, isDeleting: false, error: null })
          }
          onConfirm={handleConfirmDeleteCase}
          onRemoveLocalOnly={() =>
            deleteState.target && finalizeLocalDelete(deleteState.target.id)
          }
        />

        <CommandPalette
          isOpen={commandPaletteOpen}
          onClose={() => setCommandPaletteOpen(false)}
          cases={casesList}
          activeCase={activeCase}
          pinnedOnly={pinnedOnly}
          splitOpen={splitOpen}
          onNewCase={() => setNewCaseOpen(true)}
          onDeleteCurrentCase={() =>
            activeCase &&
            setDeleteState({ target: activeCase, isDeleting: false, error: null })
          }
          onToggleSplitView={handleToggleSplitView}
          onSwapSplitPanes={handleSwapSplitPanes}
          onOpenGraph={() => setGraphOpen(true)}
          onExportBrief={() => handleExportBrief('all')}
          onOpenTimeline={() => {
            setRightTab('timeline');
            setRightOpen(true);
          }}
          onOpenEvidence={() => {
            setRightTab('evidence');
            setRightOpen(true);
          }}
          onTogglePinnedFilter={() =>
            activeCase &&
            setPinnedOnlyByCase((prev) => ({
              ...prev,
              [activeCase.id]: !prev[activeCase.id],
            }))
          }
          onSelectCase={handleSelectCase}
          onToggleFile={(evidenceId) =>
            activeCase &&
            dispatch({
              type: 'TOGGLE_EVIDENCE',
              chatId: activeCase.id,
              evidenceId,
            })
          }
          onJumpToQuestion={handleJumpToQuestion}
          onSignOut={onSignOut}
        />

        <Toast toasts={toasts} onDismiss={dismissToast} />
      </div>
    </>
  );
}
