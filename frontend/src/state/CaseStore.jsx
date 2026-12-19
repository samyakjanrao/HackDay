import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import { SEED_CASES, resetMockStore } from '../services/mockData.js';
import { getEvidence } from '../services/api.js';
import {
  deleteCaseRecord,
  fetchUserCasesAndMessages,
  insertMessageRecord,
  upsertCaseRecord,
} from '../services/casePersistence.js';
import { isSupabaseConfigured } from '../lib/supabase.js';
import {
  buildCaseIdFromNumber,
  formatCaseTitle,
  normalizeCaseName,
  normalizeCaseNumber,
  parseLegacyCaseTitle,
  CASE_STATUS_MAP,
} from '../lib/format.js';

const LEGACY_STORAGE_KEYS = ['fq:v1', 'fq:v2'];
const LEGACY_SEED_IDS = new Set(['case_101', 'case_102']);

function getStorageKey(userId) {
  return userId ? `fq:v2:${userId}` : null;
}

function getSplitRatioKey(userId) {
  return userId ? `fq:splitRatio:${userId}` : null;
}

function clampSplitRatio(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0.52;
  return Math.min(0.68, Math.max(0.32, num));
}

function readStoredSplitRatio(userId) {
  const key = getSplitRatioKey(userId);
  if (!key) return 0.52;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw != null) return clampSplitRatio(raw);
  } catch {
    // Ignore storage errors
  }
  return 0.52;
}

function writeStoredSplitRatio(userId, ratio) {
  const key = getSplitRatioKey(userId);
  if (!key) return;
  try {
    window.localStorage.setItem(key, String(clampSplitRatio(ratio)));
  } catch {
    // Ignore storage errors
  }
}

function createEmptyState(userId) {
  return {
    userId: userId || null,
    order: [],
    cases: {},
    activeCaseId: null,
    splitCaseId: null,
    splitRatio: readStoredSplitRatio(userId),
    swappedPanes: false,
    drafts: {},
    scrollPositions: {},
    briefCollapsed: {},
  };
}

function normalizeStatus(status, fallback = 'under_investigation') {
  return CASE_STATUS_MAP[status] ? status : fallback;
}

function migrateCase(raw, id) {
  const fallbackParsed = parseLegacyCaseTitle(raw?.title, id);
  const caseNumber = normalizeCaseNumber(raw?.caseNumber ?? fallbackParsed.caseNumber);
  const caseName = normalizeCaseName(raw?.caseName ?? fallbackParsed.caseName) || 'Untitled';
  const defaultStatus = id === 'case_102' ? 'pending' : 'under_investigation';
  const status = normalizeStatus(raw?.status, defaultStatus);
  const messages = Array.isArray(raw?.messages)
    ? raw.messages.map((m) =>
        m?.kind === 'cross_case_reference'
          ? m
          : {
              ...m,
              pinned: Boolean(m?.pinned),
              ...(m?.status === 'loading'
                ? {
                    status: 'error',
                    error: 'Request was interrupted when the page reloaded.',
                  }
                : {}),
            },
      )
    : [];

  const files = Array.isArray(raw?.files) ? raw.files : [];
  const brief = raw?.brief || null;
  const isFresh =
    typeof raw?.isFresh === 'boolean'
      ? raw.isFresh
      : files.length === 0 && !brief && messages.length === 0;

  return {
    id: raw?.id || id,
    caseNumber,
    caseName,
    title: formatCaseTitle(caseNumber, caseName),
    status,
    isPinned: Boolean(raw?.isPinned),
    updatedAt: raw?.updatedAt || Date.now(),
    files,
    activeIds: Array.isArray(raw?.activeIds) ? raw.activeIds : [],
    brief,
    messages,
    isFresh,
  };
}

function cloneSeedCases(userId) {
  const byId = {};
  const order = [];
  for (const seed of SEED_CASES) {
    order.push(seed.id);
    const caseNumber = seed.caseNumber || parseLegacyCaseTitle(seed.title, seed.id).caseNumber;
    const caseName = seed.caseName || parseLegacyCaseTitle(seed.title, seed.id).caseName;
    byId[seed.id] = {
      id: seed.id,
      caseNumber,
      caseName,
      title: formatCaseTitle(caseNumber, caseName),
      status: normalizeStatus(seed.status, seed.id === 'case_102' ? 'pending' : 'under_investigation'),
      isPinned: false,
      updatedAt: seed.updatedAt,
      files: seed.files.map((f) => ({ ...f })),
      activeIds: [...seed.activeIds],
      brief: seed.brief
        ? {
            key_points: [...seed.brief.key_points],
            citations: [...seed.brief.citations],
            excerpts: seed.brief.excerpts ? { ...seed.brief.excerpts } : undefined,
            focus: seed.brief.focus || '',
            chunkCount: seed.brief.chunkCount || 0,
          }
        : null,
      messages: [],
      isFresh: false,
    };
  }
  return {
    userId: userId || null,
    order,
    cases: byId,
    activeCaseId: order[0] || null,
    splitCaseId: null,
    splitRatio: readStoredSplitRatio(userId),
    swappedPanes: false,
    drafts: {},
    scrollPositions: {},
    briefCollapsed: {},
  };
}

function hydrateState(userId) {
  const empty = createEmptyState(userId);
  const storageKey = getStorageKey(userId);

  try {
    // Clear legacy un-scoped cached state so preloaded demo cases never reappear
    for (const oldKey of LEGACY_STORAGE_KEYS) {
      window.localStorage.removeItem(oldKey);
    }
  } catch {
    // Ignore storage errors
  }

  if (!storageKey) return empty;

  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.order) || !parsed.cases) {
      return empty;
    }

    const sanitizedCases = {};
    const validOrder = parsed.order.filter(
      (id) => parsed.cases[id] && !LEGACY_SEED_IDS.has(id),
    );

    if (validOrder.length === 0) {
      return empty;
    }

    for (const id of validOrder) {
      sanitizedCases[id] = migrateCase(parsed.cases[id], id);
    }

    const activeCaseId =
      parsed.activeCaseId && sanitizedCases[parsed.activeCaseId]
        ? parsed.activeCaseId
        : validOrder[0];

    const rawSplit = parsed.splitCaseId;
    const splitCaseId =
      rawSplit && rawSplit !== activeCaseId && sanitizedCases[rawSplit] ? rawSplit : null;

    return {
      userId: userId || null,
      order: validOrder,
      cases: sanitizedCases,
      activeCaseId,
      splitCaseId,
      splitRatio: readStoredSplitRatio(userId),
      swappedPanes: Boolean(parsed.swappedPanes && splitCaseId),
      drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
      scrollPositions: {},
      briefCollapsed:
        parsed.briefCollapsed && typeof parsed.briefCollapsed === 'object'
          ? parsed.briefCollapsed
          : {},
    };
  } catch {
    return empty;
  }
}

function reconstructTurnsFromRows(rows = []) {
  const turns = [];
  const pendingByMessageId = new Map();
  const pendingQueue = [];

  for (const row of rows) {
    if (!row) continue;
    const role = String(row.role || '').toLowerCase();
    const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
    const msgKey = meta.message_id || null;
    const createdMs = row.created_at ? Date.parse(row.created_at) : NaN;
    const askedAt = Number.isFinite(meta.asked_at)
      ? meta.asked_at
      : Number.isFinite(createdMs)
        ? createdMs
        : Date.now();

    if (role === 'user') {
      const turn = {
        id: msgKey || `sb_${row.id || `${askedAt}_${turns.length}`}`,
        question: typeof row.content === 'string' ? row.content : '',
        status: 'error',
        answer: '',
        abstained: false,
        answer_type: null,
        citations: [],
        excerpts: [],
        scopeIds: Array.isArray(meta.scope_ids) ? meta.scope_ids : [],
        askedAt,
        pinned: false,
        error: 'No response recorded.',
      };
      turns.push(turn);
      if (msgKey) pendingByMessageId.set(msgKey, turn);
      pendingQueue.push(turn);
    } else if (role === 'assistant') {
      let target = msgKey ? pendingByMessageId.get(msgKey) : null;
      if (!target && pendingQueue.length > 0) {
        target = pendingQueue.shift();
      }
      const answer = typeof row.content === 'string' ? row.content : '';
      const abstained = Boolean(meta.abstained);
      const citations = Array.isArray(meta.citations) ? meta.citations : [];
      const excerpts = Array.isArray(meta.excerpts) ? meta.excerpts : [];
      const answerType = meta.answer_type || null;

      if (target) {
        target.status = 'done';
        target.answer = answer;
        target.abstained = abstained;
        target.answer_type = answerType;
        target.citations = citations;
        target.excerpts = excerpts;
        target.error = null;
        if (Array.isArray(meta.scope_ids) && meta.scope_ids.length > 0) {
          target.scopeIds = meta.scope_ids;
        }
        if (msgKey) pendingByMessageId.delete(msgKey);
        const qIdx = pendingQueue.indexOf(target);
        if (qIdx !== -1) pendingQueue.splice(qIdx, 1);
      } else {
        turns.push({
          id: msgKey || `sb_${row.id || `${askedAt}_${turns.length}`}`,
          question: typeof meta.question === 'string' ? meta.question : 'Previous question',
          status: 'done',
          answer,
          abstained,
          answer_type: answerType,
          citations,
          excerpts,
          scopeIds: Array.isArray(meta.scope_ids) ? meta.scope_ids : [],
          askedAt,
          pinned: false,
          error: null,
        });
      }
    }
  }

  return turns;
}

function reducer(state, action) {
  switch (action.type) {
    case 'HYDRATE_REMOTE_STATE': {
      const remoteOrder = Array.isArray(action.order) ? action.order : [];
      const remoteCases = action.cases && typeof action.cases === 'object' ? action.cases : {};

      const mergedCases = {};
      const validOrder = [];

      for (const id of remoteOrder) {
        const remote = remoteCases[id];
        if (!remote) continue;
        const local = state.cases[id];
        const remoteFiles = Array.isArray(remote.files) ? remote.files : null;
        const files = remoteFiles !== null ? remoteFiles : local?.files || [];
        const fileIdSet = new Set(files.map((f) => f.evidence_id).filter(Boolean));
        let activeIds;
        if (Array.isArray(local?.activeIds) && local.activeIds.length > 0) {
          activeIds = local.activeIds.filter((eid) => fileIdSet.has(eid));
          // Activate any newly discovered remote evidence files
          for (const eid of fileIdSet) {
            if (!local.files?.some((lf) => lf.evidence_id === eid) && !activeIds.includes(eid)) {
              activeIds.push(eid);
            }
          }
        } else {
          activeIds = Array.from(fileIdSet);
        }

        const remoteMessages = Array.isArray(remote.messages) ? remote.messages : [];
        const localMessages = Array.isArray(local?.messages) ? local.messages : [];
        const messages = remoteMessages.length > 0 ? remoteMessages : localMessages;

        mergedCases[id] = {
          ...remote,
          isPinned: Boolean(local?.isPinned),
          brief: remote.brief || local?.brief || null,
          files,
          activeIds,
          messages,
          isFresh: files.length === 0 && messages.length === 0 && !(remote.brief || local?.brief),
        };
        validOrder.push(id);
      }

      const nextActiveId =
        state.activeCaseId && mergedCases[state.activeCaseId]
          ? state.activeCaseId
          : validOrder[0] || null;
      const nextSplitId =
        state.splitCaseId &&
        state.splitCaseId !== nextActiveId &&
        mergedCases[state.splitCaseId]
          ? state.splitCaseId
          : null;

      return {
        ...state,
        order: validOrder,
        cases: mergedCases,
        activeCaseId: nextActiveId,
        splitCaseId: nextSplitId,
        swappedPanes: Boolean(state.swappedPanes && nextSplitId),
      };
    }

    case 'SELECT_CASE': {
      if (!state.cases[action.chatId]) return state;
      if (action.chatId === state.activeCaseId) return state;
      // Same-case guard: if selecting the case currently open in Reference pane, swap cleanly
      if (state.splitCaseId && action.chatId === state.splitCaseId) {
        return {
          ...state,
          activeCaseId: action.chatId,
          splitCaseId: state.activeCaseId,
        };
      }
      return { ...state, activeCaseId: action.chatId };
    }

    case 'TOGGLE_PIN_CASE': {
      const existing = state.cases[action.chatId];
      if (!existing) return state;
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: {
            ...existing,
            isPinned: !existing.isPinned,
          },
        },
      };
    }

    case 'OPEN_SPLIT': {
      const { chatId } = action;
      if (!chatId || !state.cases[chatId] || chatId === state.activeCaseId) {
        return state;
      }
      return {
        ...state,
        splitCaseId: chatId,
      };
    }

    case 'CLOSE_SPLIT': {
      return {
        ...state,
        splitCaseId: null,
        swappedPanes: false,
      };
    }

    case 'SET_SPLIT_RATIO': {
      const ratio = clampSplitRatio(action.ratio);
      writeStoredSplitRatio(state.userId, ratio);
      return {
        ...state,
        splitRatio: ratio,
      };
    }

    case 'SWAP_SPLIT_PANES': {
      if (!state.splitCaseId) return state;
      return {
        ...state,
        swappedPanes: !state.swappedPanes,
      };
    }

    case 'ADD_CROSS_CASE_REF': {
      const target = state.cases[action.targetChatId];
      if (!target || !action.refData) return state;
      const entry = {
        kind: 'cross_case_reference',
        id: action.id || `xref_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: action.createdAt || Date.now(),
        refData: { ...action.refData },
      };
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.targetChatId]: {
            ...target,
            messages: [...target.messages, entry],
            updatedAt: Date.now(),
          },
        },
      };
    }

    case 'REMOVE_CROSS_CASE_REF': {
      const target = state.cases[action.targetChatId];
      if (!target) return state;
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.targetChatId]: {
            ...target,
            messages: target.messages.filter((m) => m.id !== action.refId),
          },
        },
      };
    }

    case 'CREATE_CASE': {
      const caseNumber = normalizeCaseNumber(action.caseNumber);
      const caseName = normalizeCaseName(action.caseName);
      if (!caseNumber || !caseName) return state;

      let id = action.id || buildCaseIdFromNumber(caseNumber);
      // Safety guarantee against ID collision
      if (state.cases[id]) {
        id = `${id}_${Math.random().toString(36).slice(2, 6)}`;
      }
      const status = normalizeStatus(action.status, 'under_investigation');
      const newCase = {
        id,
        caseNumber,
        caseName,
        title: formatCaseTitle(caseNumber, caseName),
        status,
        isPinned: false,
        updatedAt: Date.now(),
        files: [],
        activeIds: [],
        brief: null,
        messages: [],
        isFresh: true,
      };
      return {
        ...state,
        order: [id, ...state.order],
        cases: { ...state.cases, [id]: newCase },
        activeCaseId: id,
        drafts: { ...state.drafts, [id]: '' },
        briefCollapsed: { ...state.briefCollapsed, [id]: false },
      };
    }

    case 'RENAME_CASE': {
      const existing = state.cases[action.chatId];
      if (!existing) return state;
      const nextName = normalizeCaseName(action.caseName ?? action.title);
      if (!nextName) return state;

      const lower = nextName.toLowerCase();
      const hasDuplicate = state.order.some(
        (id) =>
          id !== action.chatId &&
          normalizeCaseName(state.cases[id]?.caseName).toLowerCase() === lower,
      );
      if (hasDuplicate) return state;

      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: {
            ...existing,
            caseName: nextName,
            title: formatCaseTitle(existing.caseNumber, nextName),
            updatedAt: Date.now(),
          },
        },
      };
    }

    case 'SET_CASE_STATUS': {
      const existing = state.cases[action.chatId];
      if (!existing || !CASE_STATUS_MAP[action.status]) return state;
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: {
            ...existing,
            status: action.status,
            updatedAt: Date.now(),
          },
        },
      };
    }

    case 'DELETE_CASE': {
      const { chatId } = action;
      if (!state.cases[chatId]) return state;

      const prevIndex = state.order.indexOf(chatId);
      const nextOrder = state.order.filter((id) => id !== chatId);
      const nextCases = { ...state.cases };
      delete nextCases[chatId];

      const nextDrafts = { ...state.drafts };
      delete nextDrafts[chatId];

      const nextScroll = { ...state.scrollPositions };
      delete nextScroll[chatId];

      const nextCollapsed = { ...state.briefCollapsed };
      delete nextCollapsed[chatId];

      let nextActiveId = state.activeCaseId;
      let nextSplitId = state.splitCaseId;
      let nextSwapped = state.swappedPanes;

      if (state.splitCaseId === chatId) {
        nextSplitId = null;
        nextSwapped = false;
      }
      if (state.activeCaseId === chatId) {
        nextActiveId =
          nextOrder[prevIndex] || nextOrder[prevIndex - 1] || nextOrder[0] || null;
        if (nextActiveId && nextActiveId === nextSplitId) {
          nextSplitId = null;
          nextSwapped = false;
        }
      }

      return {
        ...state,
        order: nextOrder,
        cases: nextCases,
        activeCaseId: nextActiveId,
        splitCaseId: nextSplitId,
        swappedPanes: nextSwapped,
        drafts: nextDrafts,
        scrollPositions: nextScroll,
        briefCollapsed: nextCollapsed,
      };
    }

    case 'TOGGLE_EVIDENCE': {
      const existing = state.cases[action.chatId];
      if (!existing) return state;
      const has = existing.activeIds.includes(action.evidenceId);
      const nextActive = has
        ? existing.activeIds.filter((id) => id !== action.evidenceId)
        : [...existing.activeIds, action.evidenceId];
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: { ...existing, activeIds: nextActive },
        },
      };
    }

    case 'SET_ACTIVE_IDS': {
      const existing = state.cases[action.chatId];
      if (!existing) return state;
      const validIds = new Set(existing.files.map((f) => f.evidence_id));
      const nextActive = (action.activeIds || []).filter((id) => validIds.has(id));
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: { ...existing, activeIds: nextActive },
        },
      };
    }

    case 'MERGE_REMOTE_FILES': {
      const existing = state.cases[action.chatId];
      if (!existing) return state;
      const remoteFiles = Array.isArray(action.files) ? action.files : [];
      const prevIds = new Set(existing.files.map((f) => f.evidence_id));
      const prevActiveSet = new Set(existing.activeIds);
      const nextActive = [];

      for (const rf of remoteFiles) {
        if (!prevIds.has(rf.evidence_id) || prevActiveSet.has(rf.evidence_id)) {
          nextActive.push(rf.evidence_id);
        }
      }

      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: {
            ...existing,
            files: remoteFiles.map((f) => ({ ...f })),
            activeIds: nextActive,
          },
        },
      };
    }

    case 'APPLY_UPLOAD': {
      const existing = state.cases[action.chatId];
      if (!existing) return state;
      const res = action.payload || {};
      const indexed = (Array.isArray(res.files_indexed) ? res.files_indexed : []).filter(
        (f) => f && f.evidence_id,
      );
      const mergedMap = new Map(
        existing.files.filter((f) => f && f.evidence_id).map((f) => [f.evidence_id, f]),
      );
      for (const file of indexed) {
        mergedMap.set(file.evidence_id, { ...mergedMap.get(file.evidence_id), ...file });
      }
      const mergedFiles = Array.from(mergedMap.values());
      const mergedActive = Array.from(
        new Set(
          [...existing.activeIds, ...indexed.map((f) => f.evidence_id)].filter(Boolean),
        ),
      );

      const summary = res.summary
        ? {
            key_points: Array.isArray(res.summary.key_points) ? res.summary.key_points : [],
            citations: Array.isArray(res.summary.citations) ? res.summary.citations : [],
            excerpts:
              res.summary.excerpts && typeof res.summary.excerpts === 'object'
                ? { ...(existing.brief?.excerpts || {}), ...res.summary.excerpts }
                : existing.brief?.excerpts,
            focus: (action.summaryFocus || '').trim() || existing.brief?.focus || '',
            chunkCount:
              typeof res.chunk_count === 'number'
                ? res.chunk_count
                : existing.brief?.chunkCount || 0,
          }
        : existing.brief;

      // Explicitly preserve existing messages & files; expand brief only if no Q&A history yet
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: {
            ...existing,
            files: mergedFiles,
            activeIds: mergedActive,
            brief: summary,
            messages: existing.messages,
            isFresh: false,
            updatedAt: Date.now(),
          },
        },
        briefCollapsed: {
          ...state.briefCollapsed,
          [action.chatId]: existing.messages.length > 0
            ? Boolean(state.briefCollapsed[action.chatId])
            : false,
        },
      };
    }

    case 'START_ASK': {
      const existing = state.cases[action.chatId];
      if (!existing) return state;
      const hadMessages = existing.messages.length > 0;
      const msg = {
        id: action.messageId,
        question: action.question,
        status: 'loading',
        answer: '',
        abstained: false,
        citations: [],
        excerpts: [],
        scopeIds: [...action.scopeIds],
        askedAt: Date.now(),
        pinned: false,
        error: null,
      };
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: {
            ...existing,
            messages: [...existing.messages, msg],
            updatedAt: Date.now(),
          },
        },
        briefCollapsed: hadMessages
          ? state.briefCollapsed
          : { ...state.briefCollapsed, [action.chatId]: true },
      };
    }

    case 'RETRY_ASK_START': {
      const existing = state.cases[action.chatId];
      if (!existing) return state;
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: {
            ...existing,
            messages: existing.messages.map((m) =>
              m.id === action.messageId
                ? {
                    ...m,
                    status: 'loading',
                    error: null,
                    scopeIds: [...action.scopeIds],
                    askedAt: Date.now(),
                  }
                : m,
            ),
            updatedAt: Date.now(),
          },
        },
      };
    }

    case 'FINISH_ASK': {
      const existing = state.cases[action.chatId];
      if (!existing) return state;
      const res = action.payload || {};
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: {
            ...existing,
            messages: existing.messages.map((m) =>
              m.id === action.messageId
                ? {
                    ...m,
                    status: 'done',
                    answer: typeof res.answer === 'string' ? res.answer : '',
                    abstained: Boolean(res.abstained),
                    citations: Array.isArray(res.citations) ? res.citations : [],
                    excerpts: Array.isArray(res.excerpts) ? res.excerpts : [],
                    error: null,
                  }
                : m,
            ),
            updatedAt: Date.now(),
          },
        },
      };
    }

    case 'FAIL_ASK': {
      const existing = state.cases[action.chatId];
      if (!existing) return state;
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: {
            ...existing,
            messages: existing.messages.map((m) =>
              m.id === action.messageId
                ? {
                    ...m,
                    status: 'error',
                    error: action.error || 'Request failed.',
                  }
                : m,
            ),
          },
        },
      };
    }

    case 'TOGGLE_PIN_MESSAGE': {
      const existing = state.cases[action.chatId];
      if (!existing) return state;
      return {
        ...state,
        cases: {
          ...state.cases,
          [action.chatId]: {
            ...existing,
            messages: existing.messages.map((m) =>
              m.id === action.messageId && m.status === 'done' && !m.abstained
                ? { ...m, pinned: !m.pinned }
                : m,
            ),
          },
        },
      };
    }

    case 'SET_DRAFT': {
      return {
        ...state,
        drafts: {
          ...state.drafts,
          [action.chatId]: action.value,
        },
      };
    }

    case 'SET_SCROLL': {
      return {
        ...state,
        scrollPositions: {
          ...state.scrollPositions,
          [action.chatId]: action.top,
        },
      };
    }

    case 'TOGGLE_BRIEF_COLLAPSED': {
      const current = Boolean(state.briefCollapsed[action.chatId]);
      return {
        ...state,
        briefCollapsed: {
          ...state.briefCollapsed,
          [action.chatId]: !current,
        },
      };
    }

    case 'RESET_DEMO': {
      resetMockStore();
      return createEmptyState(state.userId);
    }

    default:
      return state;
  }
}

const CaseStoreContext = createContext(null);

export function CaseStoreProvider({ userId, children }) {
  const [state, rawDispatch] = useReducer(reducer, userId, hydrateState);
  const [hydratedUserId, setHydratedUserId] = useState(
    () => (!isSupabaseConfigured || !userId ? userId || null : null),
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  // Hydrate cases, chat history, and backend evidence list from Supabase when userId becomes active
  useEffect(() => {
    if (!userId || !isSupabaseConfigured) {
      setHydratedUserId(userId || null);
      return undefined;
    }

    let cancelled = false;
    setHydratedUserId(null);

    (async () => {
      try {
        const remoteData = await fetchUserCasesAndMessages(userId);
        if (cancelled || !remoteData) return;

        const { cases: caseRows, messagesByChatId } = remoteData;
        const remoteOrder = [];
        const remoteCases = {};

        for (const row of caseRows) {
          const chatId = row?.chat_id;
          if (!chatId || LEGACY_SEED_IDS.has(chatId)) continue;

          const parsedTitle = parseLegacyCaseTitle(row.title, chatId);
          const caseNumber = normalizeCaseNumber(row.case_number ?? parsedTitle.caseNumber);
          const caseName = normalizeCaseName(parsedTitle.caseName) || 'Untitled';
          const status = normalizeStatus(row.status);
          const parsedUpdated = row.updated_at ? Date.parse(row.updated_at) : NaN;
          const updatedAt = Number.isFinite(parsedUpdated) ? parsedUpdated : Date.now();
          const reconstructedMessages = reconstructTurnsFromRows(messagesByChatId[chatId] || []);

          remoteOrder.push(chatId);
          remoteCases[chatId] = {
            id: chatId,
            caseNumber,
            caseName,
            title: row.title || formatCaseTitle(caseNumber, caseName),
            status,
            isPinned: false,
            updatedAt,
            files: null, // Populated from authenticated GET /chats/{chat_id}/evidence below
            activeIds: [],
            brief: null,
            messages: reconstructedMessages,
            isFresh: reconstructedMessages.length === 0,
          };
        }

        // Fetch uploaded evidence lists for each cloud-synced case in parallel
        if (remoteOrder.length > 0) {
          const evResults = await Promise.allSettled(
            remoteOrder.map((chatId) => getEvidence(chatId)),
          );
          if (cancelled) return;
          evResults.forEach((result, idx) => {
            const chatId = remoteOrder[idx];
            if (result.status === 'fulfilled' && Array.isArray(result.value?.files)) {
              remoteCases[chatId].files = result.value.files;
              remoteCases[chatId].activeIds = result.value.files
                .map((f) => f.evidence_id)
                .filter(Boolean);
              if (result.value.files.length > 0) {
                remoteCases[chatId].isFresh = false;
              }
            }
          });
        }

        if (!cancelled) {
          rawDispatch({
            type: 'HYDRATE_REMOTE_STATE',
            order: remoteOrder,
            cases: remoteCases,
          });
        }
      } finally {
        if (!cancelled) {
          setHydratedUserId(userId);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const isHydrated = hydratedUserId === (userId || null);

  // Guarded localStorage persistence: never overwrite cache before hydration completes
  useEffect(() => {
    const storageKey = getStorageKey(userId);
    if (!storageKey || !isHydrated) return undefined;

    const timer = setTimeout(() => {
      try {
        const snapshot = {
          order: state.order,
          cases: state.cases,
          activeCaseId: state.activeCaseId,
          splitCaseId: state.splitCaseId,
          swappedPanes: state.swappedPanes,
          drafts: state.drafts,
          briefCollapsed: state.briefCollapsed,
        };
        window.localStorage.setItem(storageKey, JSON.stringify(snapshot));
      } catch {
        // Ignore quota or privacy-mode storage errors
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [
    userId,
    isHydrated,
    state.order,
    state.cases,
    state.activeCaseId,
    state.splitCaseId,
    state.swappedPanes,
    state.drafts,
    state.briefCollapsed,
  ]);

  // Wrap dispatch to fire-and-forget Supabase Postgres mutations once per user action
  const dispatch = useCallback(
    (action) => {
      if (!action || typeof action !== 'object') return;
      const current = stateRef.current;

      if (action.type === 'CREATE_CASE') {
        const caseNumber = normalizeCaseNumber(action.caseNumber);
        const caseName = normalizeCaseName(action.caseName);
        if (!caseNumber || !caseName) return;

        let resolvedId = action.id || buildCaseIdFromNumber(caseNumber);
        if (current.cases[resolvedId]) {
          resolvedId = `${resolvedId}_${Math.random().toString(36).slice(2, 6)}`;
        }
        const status = normalizeStatus(action.status, 'under_investigation');
        const nextAction = { ...action, id: resolvedId, caseNumber, caseName, status };
        rawDispatch(nextAction);

        if (userId) {
          upsertCaseRecord(userId, {
            chat_id: resolvedId,
            title: formatCaseTitle(caseNumber, caseName),
            case_number: caseNumber,
            status,
          });
        }
        return;
      }

      rawDispatch(action);

      if (!userId) return;

      if (action.type === 'RENAME_CASE') {
        const existing = current.cases[action.chatId];
        const nextName = normalizeCaseName(action.caseName ?? action.title);
        if (!existing || !nextName) return;
        const lower = nextName.toLowerCase();
        const hasDuplicate = current.order.some(
          (id) =>
            id !== action.chatId &&
            normalizeCaseName(current.cases[id]?.caseName).toLowerCase() === lower,
        );
        if (hasDuplicate) return;
        upsertCaseRecord(userId, {
          chat_id: action.chatId,
          title: formatCaseTitle(existing.caseNumber, nextName),
          case_number: existing.caseNumber,
          status: existing.status,
        });
      } else if (action.type === 'SET_CASE_STATUS') {
        const existing = current.cases[action.chatId];
        if (!existing || !CASE_STATUS_MAP[action.status]) return;
        upsertCaseRecord(userId, {
          chat_id: action.chatId,
          title: existing.title,
          case_number: existing.caseNumber,
          status: action.status,
        });
      } else if (action.type === 'DELETE_CASE') {
        if (!current.cases[action.chatId]) return;
        deleteCaseRecord(userId, action.chatId);
      } else if (action.type === 'APPLY_UPLOAD') {
        const existing = current.cases[action.chatId];
        if (!existing) return;
        upsertCaseRecord(userId, {
          chat_id: action.chatId,
          title: existing.title,
          case_number: existing.caseNumber,
          status: existing.status,
        });
      } else if (action.type === 'FINISH_ASK') {
        const existing = current.cases[action.chatId];
        const msg = existing?.messages?.find((m) => m.id === action.messageId);
        if (!existing || !msg) return;
        const res = action.payload || {};
        const scopeIds = Array.isArray(msg.scopeIds) ? msg.scopeIds : [];
        const askedAt = msg.askedAt || Date.now();

        insertMessageRecord(userId, action.chatId, {
          role: 'user',
          content: msg.question,
          metadata: {
            message_id: msg.id,
            scope_ids: scopeIds,
            asked_at: askedAt,
          },
        }).then(() => {
          insertMessageRecord(userId, action.chatId, {
            role: 'assistant',
            content: typeof res.answer === 'string' ? res.answer : '',
            metadata: {
              message_id: msg.id,
              abstained: Boolean(res.abstained),
              answer_type: res.answer_type || null,
              citations: Array.isArray(res.citations) ? res.citations : [],
              excerpts: Array.isArray(res.excerpts) ? res.excerpts : [],
              scope_ids: scopeIds,
              asked_at: askedAt,
            },
          });
        });

        upsertCaseRecord(userId, {
          chat_id: action.chatId,
          title: existing.title,
          case_number: existing.caseNumber,
          status: existing.status,
        });
      }
    },
    [userId],
  );

  return (
    <CaseStoreContext.Provider value={{ state, dispatch, isHydrated }}>
      {children}
    </CaseStoreContext.Provider>
  );
}

export function useCaseStore() {
  const ctx = useContext(CaseStoreContext);
  if (!ctx) {
    throw new Error('useCaseStore must be used inside CaseStoreProvider');
  }
  return ctx;
}
