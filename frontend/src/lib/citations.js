/**
 * Pure citation parsing utilities for FOR06 ForensicQuery.
 * Matches inline tokens like [badge_log.csv#c2] including adjacent tokens [a#c1][b#c2].
 */

export const CITATION_TOKEN_RE = /\[([^\[\]]+?#c\d+)\]/g;

/**
 * Splits a source identifier like "badge_log.csv#c3" into { filename, chunk }.
 */
export function splitSourceId(source = '') {
  const hashIndex = source.lastIndexOf('#');
  if (hashIndex === -1) {
    return { filename: source, chunk: '' };
  }
  return {
    filename: source.slice(0, hashIndex),
    chunk: source.slice(hashIndex + 1),
  };
}

/**
 * Parses a block of prose into ordered text/citation segments with deduplicated
 * footnote numbering (order of first appearance).
 *
 * Strips trailing whitespace immediately preceding a citation token so badges
 * attach tightly to the preceding word (4px margin-left, nowrap) and never orphan.
 *
 * @param {string} text
 * @param {Map<string, number>} [existingNumbers] - shared numbering map across bullets/paragraphs
 * @returns {{ segments: Array<{type:'text'|'citation', value:string, number?:number}>, numberMap: Map<string, number> }}
 */
export function parseCitationSegments(text = '', existingNumbers = null) {
  const numberMap = existingNumbers ? new Map(existingNumbers) : new Map();
  const segments = [];
  if (!text) return { segments, numberMap };

  const re = new RegExp(CITATION_TOKEN_RE.source, 'g');
  let lastIndex = 0;
  let match;

  while ((match = re.exec(text)) !== null) {
    const rawBefore = text.slice(lastIndex, match.index);
    // Remove horizontal whitespace immediately before the citation token
    const trimmedBefore = rawBefore.replace(/[ \t]+$/, '');
    if (trimmedBefore) {
      segments.push({ type: 'text', value: trimmedBefore });
    }

    const source = match[1].trim();
    if (!numberMap.has(source)) {
      numberMap.set(source, numberMap.size + 1);
    }
    segments.push({
      type: 'citation',
      value: source,
      number: numberMap.get(source),
    });

    lastIndex = re.lastIndex;
  }

  const tail = text.slice(lastIndex);
  if (tail) {
    segments.push({ type: 'text', value: tail });
  }

  return { segments, numberMap };
}

/**
 * Parses multi-paragraph text and appends any entries from `extraCitations`
 * that never appeared inline.
 *
 * @param {string} text
 * @param {string[]} [extraCitations]
 */
export function parseCitedDocument(text = '', extraCitations = []) {
  const rawParagraphs = (text || '').split(/\n+/).filter((p) => p.length > 0);
  let numberMap = new Map();
  const paragraphs = rawParagraphs.map((paragraph) => {
    const result = parseCitationSegments(paragraph, numberMap);
    numberMap = result.numberMap;
    return result.segments;
  });

  const missing = [];
  for (const raw of extraCitations || []) {
    const src = (raw || '').trim();
    if (src && !numberMap.has(src)) {
      numberMap.set(src, numberMap.size + 1);
      missing.push({ source: src, number: numberMap.get(src) });
    }
  }

  const orderedSources = Array.from(numberMap.entries()).map(([source, number]) => ({
    source,
    number,
  }));

  return {
    paragraphs,
    trailingCitations: missing,
    numberMap,
    orderedSources,
  };
}

/**
 * Given a list of bullets, assigns sequential deduplicated footnote numbers across the brief.
 */
export function parseBriefBullets(bullets = [], extraCitations = []) {
  let numberMap = new Map();
  const parsedBullets = (bullets || []).map((bullet) => {
    const result = parseCitationSegments(bullet, numberMap);
    numberMap = result.numberMap;
    return result.segments;
  });

  const missing = [];
  for (const raw of extraCitations || []) {
    const src = (raw || '').trim();
    if (src && !numberMap.has(src)) {
      numberMap.set(src, numberMap.size + 1);
      missing.push({ source: src, number: numberMap.get(src) });
    }
  }

  return {
    bullets: parsedBullets,
    trailingCitations: missing,
    numberMap,
  };
}
