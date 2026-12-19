import { splitSourceId } from './citations.js';

const MONTHS = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

const ISO_DT_RE = /\b(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:Z)?\b/g;
const SYSLOG_RE = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\b/g;
const HUMAN_DATE_RE = /\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{4})\b/gi;
const ISO_DATE_RE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
const TIME_RE = /\b([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\b/g;

function overlaps(spans, start, end) {
  return spans.some((s) => start < s.end && end > s.start);
}

function inferDefaultYear(excerpts) {
  for (const ex of excerpts) {
    const m = String(ex.text || '').match(/\b(20\d{2})-\d{2}-\d{2}\b/);
    if (m) return parseInt(m[1], 10);
  }
  return 2025;
}

function inferDefaultDate(excerpts, fallbackYear) {
  for (const ex of excerpts) {
    const m = String(ex.text || '').match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
    if (m) {
      return {
        year: parseInt(m[1], 10),
        month: parseInt(m[2], 10) - 1,
        day: parseInt(m[3], 10),
      };
    }
  }
  return { year: fallbackYear, month: 0, day: 1 };
}

function extractTimestampsFromLine(line, defaultYear, defaultDate) {
  const spans = [];
  const found = [];

  // 1. ISO datetime
  for (const m of line.matchAll(ISO_DT_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10) - 1;
    const d = parseInt(m[3], 10);
    const h = parseInt(m[4], 10);
    const mi = parseInt(m[5], 10);
    const s = m[6] ? parseInt(m[6], 10) : 0;
    spans.push({ start, end });
    found.push({
      label: m[0].replace('T', ' '),
      normKey: `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')} ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
      sortKey: Date.UTC(y, mo, d, h, mi, s),
      hasDate: true,
    });
  }

  // 2. Syslog datetime (e.g., Mar 14 01:44:02)
  for (const m of line.matchAll(SYSLOG_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    if (overlaps(spans, start, end)) continue;
    const mo = MONTHS[m[1].toLowerCase()];
    const d = parseInt(m[2], 10);
    const h = parseInt(m[3], 10);
    const mi = parseInt(m[4], 10);
    const s = parseInt(m[5], 10);
    spans.push({ start, end });
    found.push({
      label: `${defaultYear}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')} ${m[3]}:${m[4]}:${m[5]}`,
      normKey: `${defaultYear}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')} ${m[3]}:${m[4]}:${m[5]}`,
      sortKey: Date.UTC(defaultYear, mo, d, h, mi, s),
      hasDate: true,
    });
  }

  // 3. Human date (e.g., 21 Feb 2025 or 14 March 2025)
  for (const m of line.matchAll(HUMAN_DATE_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    if (overlaps(spans, start, end)) continue;
    const d = parseInt(m[1], 10);
    const mo = MONTHS[m[2].toLowerCase()];
    const y = parseInt(m[3], 10);
    spans.push({ start, end });
    found.push({
      label: m[0],
      normKey: `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      sortKey: Date.UTC(y, mo, d, 0, 0, 0),
      hasDate: true,
    });
  }

  // 4. ISO date (e.g., 2025-03-07)
  for (const m of line.matchAll(ISO_DATE_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    if (overlaps(spans, start, end)) continue;
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10) - 1;
    const d = parseInt(m[3], 10);
    spans.push({ start, end });
    found.push({
      label: m[0],
      normKey: `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      sortKey: Date.UTC(y, mo, d, 0, 0, 0),
      hasDate: true,
    });
  }

  // 5. Standalone time (only if line has no full datetime already captured on it)
  if (!found.some((item) => item.hasDate)) {
    for (const m of line.matchAll(TIME_RE)) {
      const start = m.index;
      const end = start + m[0].length;
      if (overlaps(spans, start, end)) continue;
      const h = parseInt(m[1], 10);
      const mi = parseInt(m[2], 10);
      const s = m[3] ? parseInt(m[3], 10) : 0;
      spans.push({ start, end });
      found.push({
        label: m[0],
        normKey: `T-${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
        sortKey: Date.UTC(defaultDate.year, defaultDate.month, defaultDate.day, h, mi, s),
        hasDate: false,
      });
    }
  }

  return found;
}

/**
 * Extracts, deduplicates, and chronologically sorts timeline events from the
 * active case's Case Brief excerpts and verified Q&A excerpts.
 *
 * @param {object} caseObj
 * @returns {Array<{id:string, timestampLabel:string, source:string, filename:string, preview:string, sortKey:number, text:string}>}
 */
export function buildCaseTimeline(caseObj) {
  if (!caseObj) return [];

  const collected = new Map();
  // Brief excerpts
  const briefExcerpts = caseObj.brief?.excerpts || {};
  for (const [key, entry] of Object.entries(briefExcerpts)) {
    const src = entry?.source || key;
    if (entry?.text && !collected.has(src)) {
      collected.set(src, { source: src, text: entry.text });
    }
  }
  // Verified Q&A excerpts only (exclude abstained and error turns)
  for (const msg of caseObj.messages || []) {
    if (msg.status !== 'done' || msg.abstained) continue;
    for (const ex of msg.excerpts || []) {
      if (ex?.source && ex?.text && !collected.has(ex.source)) {
        collected.set(ex.source, { source: ex.source, text: ex.text });
      }
    }
  }

  const excerptsList = Array.from(collected.values());
  if (!excerptsList.length) return [];

  const defaultYear = inferDefaultYear(excerptsList);
  const defaultDate = inferDefaultDate(excerptsList, defaultYear);
  const dedup = new Set();
  const events = [];

  for (const ex of excerptsList) {
    const { filename } = splitSourceId(ex.source);
    const lines = String(ex.text || '').split('\n');

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (!line) continue;

      const stamps = extractTimestampsFromLine(line, defaultYear, defaultDate);
      for (const stamp of stamps) {
        const key = `${ex.source}::${stamp.normKey}`;
        if (dedup.has(key)) continue;
        dedup.add(key);

        events.push({
          id: key,
          timestampLabel: stamp.label,
          source: ex.source,
          filename,
          preview: line.replace(/\s+/g, ' '),
          sortKey: stamp.sortKey,
          text: ex.text,
        });
      }
    }
  }

  events.sort((a, b) => a.sortKey - b.sortKey || a.source.localeCompare(b.source));
  return events;
}
