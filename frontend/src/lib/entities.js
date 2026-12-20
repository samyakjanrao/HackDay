/**
 * Pure React-safe forensic entity tokenizer.
 * Never returns HTML — consumers render typed token spans safely in JSX.
 */

const COMBINED_ENTITY_RE = new RegExp(
  [
    // 1. Timestamps & dates (most specific first)
    '(?<timestamp>\\b\\d{4}-\\d{2}-\\d{2}[ T]\\d{2}:\\d{2}(?::\\d{2})?Z?\\b|\\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\s+\\d{1,2}\\s+\\d{2}:\\d{2}:\\d{2}\\b|\\b\\d{1,2}\\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\s+\\d{4}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?\\b)',
    // 2. IPv4 addresses
    '(?<ip>\\b(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\b)',
    // 3. Badge, ticket, rule, room, camera, and hardware IDs
    '(?<identifier>\\b(?:B|IT|FW|SR|LD|CAM|DOOR|HID|RDR|IR|CASE)-\\d+(?:-[A-Z0-9]+)?\\b)',
    // 4. Unix file paths & service/system accounts
    '(?<path>(?:(?<=[\\s=("\\x27:;,])|^)\\/(?:[A-Za-z0-9._-]+\\/)*[A-Za-z0-9._-]+|\\bsvc_[a-z0-9_]+\\b|\\bsrv-[a-z0-9-]+\\b)',
  ].join('|'),
  'g',
);

/**
 * Splits verbatim text into typed tokens: text | timestamp | ip | identifier | path.
 *
 * @param {string} text
 * @returns {Array<{type: 'text'|'timestamp'|'ip'|'identifier'|'path', value: string}>}
 */
export function tokenizeEntities(text = '') {
  if (!text) return [];
  const tokens = [];
  let lastIndex = 0;
  const re = new RegExp(COMBINED_ENTITY_RE.source, 'g');
  let match;

  while ((match = re.exec(text)) !== null) {
    if (match[0].length === 0) {
      re.lastIndex += 1;
      continue;
    }

    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }

    const groups = match.groups || {};
    let type = 'text';
    if (groups.timestamp) type = 'timestamp';
    else if (groups.ip) type = 'ip';
    else if (groups.identifier) type = 'identifier';
    else if (groups.path) type = 'path';

    tokens.push({ type, value: match[0] });
    lastIndex = re.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

export const ENTITY_STYLES = {
  timestamp: 'rounded-[4px] border border-hairline bg-surface px-1 text-ink-900',
  ip: 'rounded-[4px] bg-accent-soft px-1 text-accent font-medium',
  identifier: 'rounded-[4px] bg-abstain-soft px-1 text-abstain font-medium',
  path: 'rounded-[4px] bg-verified-soft px-1 text-verified',
};
