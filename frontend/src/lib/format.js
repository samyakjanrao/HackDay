/**
 * Case status metadata and normalization helpers (Paper & Ink palette).
 */
export const CASE_STATUSES = [
  {
    value: 'under_investigation',
    label: 'Under Investigation',
    shortLabel: 'Active',
    dotClass: 'bg-accent',
    pillClass: 'bg-accent-soft text-accent border-accent/20',
  },
  {
    value: 'pending',
    label: 'Pending',
    shortLabel: 'Pending',
    dotClass: 'bg-abstain',
    pillClass: 'bg-abstain-soft text-abstain border-abstain-border',
  },
  {
    value: 'completed',
    label: 'Completed',
    shortLabel: 'Completed',
    dotClass: 'bg-verified',
    pillClass: 'bg-verified-soft text-verified border-verified/25',
  },
  {
    value: 'closed',
    label: 'Closed',
    shortLabel: 'Closed',
    dotClass: 'bg-ink-500',
    pillClass: 'bg-sunken text-ink-700 border-hairline-strong',
  },
];

export const CASE_STATUS_MAP = Object.fromEntries(
  CASE_STATUSES.map((item) => [item.value, item]),
);

export function getCaseStatusMeta(status) {
  return CASE_STATUS_MAP[status] || CASE_STATUS_MAP.under_investigation;
}

export function normalizeCaseNumber(raw = '') {
  return String(raw)
    .trim()
    .replace(/^case\s+/i, '')
    .replace(/^#+\s*/, '')
    .trim();
}

export function normalizeCaseName(raw = '') {
  return String(raw).trim().replace(/\s+/g, ' ');
}

export function buildCaseIdFromNumber(raw = '', suffix = Date.now().toString(36)) {
  const norm = normalizeCaseNumber(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = norm || 'new';
  return `case_${base}_${suffix}`;
}

export function formatCaseTitle(caseNumber, caseName) {
  const num = normalizeCaseNumber(caseNumber);
  const name = normalizeCaseName(caseName);
  if (num && name) return `Case #${num} · ${name}`;
  if (num) return `Case #${num}`;
  return name || 'Untitled Case';
}

export function parseLegacyCaseTitle(title = '', fallbackId = '') {
  const raw = String(title || '').trim();
  const match = raw.match(/^(?:case\s*)?#?\s*([a-z0-9-]+)\s*[·:\-—]\s*(.+)$/i);
  if (match) {
    return {
      caseNumber: normalizeCaseNumber(match[1]),
      caseName: normalizeCaseName(match[2]),
    };
  }
  const idMatch = String(fallbackId || '').match(/^case[_-]?(.+)$/i);
  return {
    caseNumber: idMatch ? normalizeCaseNumber(idMatch[1]) : '100',
    caseName: normalizeCaseName(raw.replace(/^case\s*#?\s*/i, '')) || 'Untitled',
  };
}

/**
 * Formatting, validation, and chunking helpers.
 */

export const ALLOWED_EXTENSIONS = ['txt', 'md', 'csv', 'pdf', 'png', 'jpg', 'jpeg', 'log'];
export const ACCEPT_ATTR = '.txt,.md,.csv,.pdf,.png,.jpg,.jpeg,.log';
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

export function getExtension(filename = '') {
  const parts = filename.split('.');
  if (parts.length < 2) return '';
  return parts.pop().toLowerCase();
}

export function inferEvidenceType(filename = '') {
  const ext = getExtension(filename);
  if (ext === 'csv' || ext === 'log') return 'log';
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') return 'image';
  if (ext === 'pdf' || ext === 'md') return 'report';
  if (ext === 'txt') {
    const lower = filename.toLowerCase();
    if (lower.includes('slack') || lower.includes('email') || lower.includes('chat') || lower.includes('thread')) {
      return 'message';
    }
    return 'report';
  }
  return 'report';
}

export function validateEvidenceFile(file) {
  const ext = getExtension(file.name);
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return `Unsupported file type ".${ext || 'unknown'}". Allowed: .txt, .md, .csv, .pdf, .png, .jpg`;
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `File exceeds 25 MB limit (${formatBytes(file.size)}).`;
  }
  return null;
}

export function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeTime(timestamp) {
  if (!timestamp) return 'just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - Number(timestamp)) / 1000));
  if (diffSec < 45) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function formatClockTime(timestamp) {
  if (!timestamp) return '';
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(Number(timestamp)));
  } catch {
    return '';
  }
}

/**
 * Reads a File as UTF-8 text via FileReader.
 */
export function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
    reader.readAsText(file);
  });
}

/**
 * Splits text into ~500-character chunks preserving blank-line and line boundaries when possible.
 */
export function chunkTextContent(rawText = '', maxChars = 500) {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const chunks = [];
  let current = '';

  for (const block of blocks) {
    if (block.length <= maxChars) {
      if (!current) {
        current = block;
      } else if (current.length + 2 + block.length <= maxChars) {
        current = `${current}\n\n${block}`;
      } else {
        chunks.push(current);
        current = block;
      }
      continue;
    }

    // Flush existing buffer before splitting a large block by lines
    if (current) {
      chunks.push(current);
      current = '';
    }

    const lines = block.split('\n');
    for (const line of lines) {
      if (!current) {
        current = line.length <= maxChars ? line : line.slice(0, maxChars);
        if (line.length > maxChars) {
          chunks.push(current);
          current = line.slice(maxChars);
        }
      } else if (current.length + 1 + line.length <= maxChars) {
        current = `${current}\n${line}`;
      } else {
        chunks.push(current);
        current = line;
      }
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

/**
 * Extracts a concise first sentence (<= 220 chars) for deterministic mock citations.
 */
export function firstSentence(text = '', maxLen = 220) {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const match = cleaned.match(/^(.{24,}?[.!?])(\s|$)/);
  const candidate = match ? match[1] : cleaned;
  if (candidate.length <= maxLen) return candidate;
  return `${candidate.slice(0, maxLen - 1).trimEnd()}…`;
}
