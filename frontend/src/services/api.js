import { mockAsk, mockDeleteCase, mockEvidence, mockUpload } from './mockData.js';
import { getAccessToken } from '../lib/supabase.js';

const BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/$/, '');
const ENV_USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';
const MOCK_STORAGE_KEY = 'fq:mock';

let unauthorizedHandler = null;

export const API_BASE_URL = BASE;

export function registerUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null;
}

function isProtectedChatPath(path) {
  return /^\/chats(?:\/|\?|$)/.test(path);
}

async function getAuthHeaders(extraHeaders = {}) {
  const token = await getAccessToken();
  if (!token) {
    if (unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError('Your session expired. Please sign in again.', 401);
  }
  return {
    ...extraHeaders,
    Authorization: `Bearer ${token}`,
  };
}

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function getMockMode() {
  // Default to Live API unless VITE_USE_MOCK=true is explicitly set in .env.
  // Ignores stale localStorage overrides (`fq:mock`).
  return ENV_USE_MOCK;
}

export function setMockMode(enabled) {
  const next = Boolean(enabled);
  try {
    window.localStorage.setItem(MOCK_STORAGE_KEY, next ? 'true' : 'false');
  } catch {
    // Ignore storage access errors
  }
  return next;
}

async function request(path, options = {}) {
  const url = `${BASE}${path}`;
  const protectedPath = isProtectedChatPath(path);
  let headers = options.headers;

  if (protectedPath) {
    headers = await getAuthHeaders(options.headers || {});
  }

  let response;

  try {
    response = await fetch(url, { ...options, headers });
  } catch {
    throw new ApiError(`Network error — is the backend running at ${BASE}?`, 0);
  }

  if (protectedPath && response.status === 401) {
    if (unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError('Your session expired. Please sign in again.', 401);
  }

  if (protectedPath && response.status === 403) {
    throw new ApiError('Access denied: this case belongs to another investigator account.', 403);
  }

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const payload = await response.json();
        if (typeof payload?.detail === 'string') {
          detail = payload.detail;
        } else if (Array.isArray(payload?.detail)) {
          detail = payload.detail.map((entry) => entry?.msg || JSON.stringify(entry)).join('; ');
        } else if (typeof payload?.message === 'string') {
          detail = payload.message;
        }
      } else {
        const text = await response.text();
        if (text.trim()) detail = text.trim();
      }
    } catch {
      // Keep default HTTP status message
    }
    throw new ApiError(detail, response.status);
  }

  if (response.status === 204) {
    return { deleted: true };
  }

  const text = await response.text();
  if (!text.trim()) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * 0. GET /health (intentionally unauthenticated)
 */
export async function checkHealth() {
  return request('/health', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
}

/**
 * 1. POST /chats/{chat_id}/upload
 * multipart/form-data — files under `files`, optional `summary_focus` if non-empty.
 * Does NOT set Content-Type header so browser attaches multipart boundary.
 */
export async function uploadEvidence(chatId, files, summaryFocus = '') {
  if (getMockMode()) {
    return mockUpload(chatId, files, summaryFocus);
  }

  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }
  const cleanFocus = (summaryFocus || '').trim();
  if (cleanFocus) {
    formData.append('summary_focus', cleanFocus);
  }

  return request(`/chats/${encodeURIComponent(chatId)}/upload`, {
    method: 'POST',
    body: formData,
  });
}

/**
 * 2. GET /chats/{chat_id}/evidence
 * Safely treats 404 (brand-new / Supabase-hydrated case with no backend uploads yet) as empty list.
 */
export async function getEvidence(chatId) {
  if (getMockMode()) {
    return mockEvidence(chatId);
  }

  try {
    return await request(`/chats/${encodeURIComponent(chatId)}/evidence`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return { files: [] };
    }
    throw err;
  }
}

/**
 * 3. POST /chats/{chat_id}/ask
 */
export async function askQuestion(chatId, question, activeEvidenceIds = []) {
  if (getMockMode()) {
    return mockAsk(chatId, question, activeEvidenceIds);
  }

  return request(`/chats/${encodeURIComponent(chatId)}/ask`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      question,
      active_evidence_ids: activeEvidenceIds,
    }),
  });
}

/**
 * 4. DELETE /chats/{chat_id}
 * Treats 200, 204, and 404 (local-only case with no backend uploads) as successful deletion.
 */
export async function deleteCase(chatId) {
  if (getMockMode()) {
    return mockDeleteCase(chatId);
  }

  try {
    await request(`/chats/${encodeURIComponent(chatId)}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    });
    return { deleted: true };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return { deleted: true };
    }
    throw err;
  }
}

function parseReportFilename(contentDisposition, fallbackName) {
  if (!contentDisposition) return fallbackName;
  // Support RFC 5987 filename*=UTF-8''...
  const utf8Match = contentDisposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ''));
    } catch {
      return utf8Match[1].trim().replace(/^["']|["']$/g, '');
    }
  }
  // Support standard filename="forensic_report_x.pdf" or unquoted filename=...
  const plainMatch = contentDisposition.match(/filename\s*=\s*("([^"]+)"|'([^']+)'|[^;\s]+)/i);
  const extracted = plainMatch?.[2] || plainMatch?.[3] || plainMatch?.[1];
  return extracted ? extracted.trim() : fallbackName;
}

/**
 * 5. GET /chats/{chat_id}/report
 * Downloads the backend-generated forensic PDF report and returns { filename, reportSha256 }.
 */
export async function downloadForensicReport(chatId) {
  if (getMockMode()) {
    throw new ApiError('Switch to Live API to export a forensic PDF report.', 0);
  }

  const url = `${BASE}/chats/${encodeURIComponent(chatId)}/report`;
  const headers = await getAuthHeaders({ Accept: 'application/pdf' });
  let res;

  try {
    res = await fetch(url, {
      method: 'GET',
      headers,
    });
  } catch {
    throw new ApiError(
      `Couldn't reach the backend at ${BASE} to generate the PDF report.`,
      0,
    );
  }

  if (res.status === 401) {
    if (unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError('Your session expired. Please sign in again.', 401);
  }

  if (res.status === 403) {
    throw new ApiError('Access denied: this case belongs to another investigator account.', 403);
  }

  if (!res.ok) {
    let detail = '';
    try {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const payload = await res.json();
        if (typeof payload?.detail === 'string') {
          detail = payload.detail;
        } else if (Array.isArray(payload?.detail)) {
          detail = payload.detail.map((entry) => entry?.msg || JSON.stringify(entry)).join('; ');
        } else if (typeof payload?.message === 'string') {
          detail = payload.message;
        }
      } else {
        const text = await res.text();
        if (text.trim()) detail = text.trim();
      }
    } catch {
      // Ignore body parse failure
    }

    if (res.status === 404) {
      throw new ApiError(
        detail || 'No case data yet. Upload evidence or ask a question first.',
        404,
      );
    }
    if (res.status >= 500) {
      throw new ApiError(
        detail
          ? `Backend failed to generate the PDF report: ${detail}`
          : 'Backend failed to generate the PDF report.',
        res.status,
      );
    }
    throw new ApiError(detail || `Failed to download report (HTTP ${res.status}).`, res.status);
  }

  const fallbackFilename = `forensic_report_${chatId}.pdf`;
  const filename = parseReportFilename(res.headers.get('Content-Disposition'), fallbackFilename);
  const reportSha256 = res.headers.get('X-Report-SHA256')?.trim() || null;

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

  return { filename, reportSha256 };
}

/**
 * 6. POST /transcribe
 * Sends FormData with field `file` (`question.webm`) and returns data.text.
 */
export async function transcribeAudio(audioBlob) {
  if (getMockMode()) {
    throw new ApiError(
      'Voice transcription requires Live API (set VITE_USE_MOCK=false in .env).',
      0,
    );
  }

  const formData = new FormData();
  formData.append('file', audioBlob, 'question.webm');

  const data = await request('/transcribe', {
    method: 'POST',
    body: formData,
  });

  return typeof data?.text === 'string' ? data.text.trim() : '';
}

/**
 * 7. POST /speak
 * Sends JSON `{ text }`, reads audio/mpeg Blob, and returns an object URL.
 * Caller is responsible for revoking the returned URL via URL.revokeObjectURL().
 */
export async function synthesizeSpeech(text) {
  if (getMockMode()) {
    throw new ApiError(
      'Speech synthesis requires Live API (set VITE_USE_MOCK=false in .env).',
      0,
    );
  }

  const cleanText = (text || '').trim();
  if (!cleanText) {
    throw new ApiError('No answer text available to synthesize.', 400);
  }

  const url = `${BASE}/speak`;
  let res;

  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg, audio/*;q=0.9',
      },
      body: JSON.stringify({ text: cleanText }),
    });
  } catch {
    throw new ApiError(`Couldn't reach the backend at ${BASE} for speech synthesis.`, 0);
  }

  if (!res.ok) {
    let detail = '';
    try {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const payload = await res.json();
        if (typeof payload?.detail === 'string') {
          detail = payload.detail;
        } else if (Array.isArray(payload?.detail)) {
          detail = payload.detail.map((entry) => entry?.msg || JSON.stringify(entry)).join('; ');
        } else if (typeof payload?.message === 'string') {
          detail = payload.message;
        }
      } else {
        const bodyText = await res.text();
        if (bodyText.trim()) detail = bodyText.trim();
      }
    } catch {
      // Ignore parse failure
    }
    throw new ApiError(
      detail || `Speech synthesis failed (HTTP ${res.status}).`,
      res.status,
    );
  }

  const blob = await res.blob();
  if (!blob || blob.size === 0) {
    throw new ApiError('Backend returned empty audio.', res.status);
  }

  return URL.createObjectURL(blob);
}
