import { tokenizeEntities } from './entities.js';
import { splitSourceId } from './citations.js';

export const NODE_TYPE_META = {
  case: {
    key: 'case',
    label: 'Case',
    plural: 'Case',
    fill: 'var(--chart-1)',
    stroke: 'var(--chart-1)',
    text: 'var(--accent-on)',
    dot: 'var(--accent-on)',
    badgeBg: 'bg-accent',
    badgeText: 'text-on-accent',
    badgeBorder: 'border-accent',
  },
  document: {
    key: 'document',
    label: 'Document',
    plural: 'Documents',
    fill: 'var(--bg-surface)',
    stroke: 'var(--chart-1)',
    text: 'var(--text-primary)',
    dot: 'var(--chart-1)',
    badgeBg: 'bg-accent-soft',
    badgeText: 'text-accent',
    badgeBorder: 'border-accent/30',
  },
  person: {
    key: 'person',
    label: 'Person',
    plural: 'People',
    fill: 'var(--bg-surface)',
    stroke: 'var(--chart-4)',
    text: 'var(--text-primary)',
    dot: 'var(--chart-4)',
    badgeBg: 'bg-sunken',
    badgeText: 'text-ink-900',
    badgeBorder: 'border-hairline-strong',
  },
  location: {
    key: 'location',
    label: 'Location',
    plural: 'Locations',
    fill: 'var(--bg-surface)',
    stroke: 'var(--chart-2)',
    text: 'var(--text-primary)',
    dot: 'var(--chart-2)',
    badgeBg: 'bg-seal-soft',
    badgeText: 'text-seal',
    badgeBorder: 'border-seal/30',
  },
  event: {
    key: 'event',
    label: 'Event',
    plural: 'Events',
    fill: 'var(--bg-surface)',
    stroke: 'var(--chart-3)',
    text: 'var(--text-primary)',
    dot: 'var(--chart-3)',
    badgeBg: 'bg-warning-soft',
    badgeText: 'text-warning',
    badgeBorder: 'border-warning/30',
  },
  reference: {
    key: 'reference',
    label: 'Reference',
    plural: 'References',
    fill: 'var(--bg-sunken)',
    stroke: 'var(--chart-5)',
    text: 'var(--text-secondary)',
    dot: 'var(--chart-5)',
    badgeBg: 'bg-sunken',
    badgeText: 'text-ink-700',
    badgeBorder: 'border-hairline-strong',
  },
  message: {
    key: 'message',
    label: 'Finding',
    plural: 'Messages',
    fill: 'var(--accent-soft)',
    stroke: 'var(--chart-1)',
    text: 'var(--accent)',
    dot: 'var(--chart-1)',
    badgeBg: 'bg-accent-soft',
    badgeText: 'text-accent',
    badgeBorder: 'border-accent/30',
  },
};

const NAME_STOP_PHRASES = new Set([
  'server room',
  'case brief',
  'general forensic',
  'loading dock',
  'lobby east',
  'lobby west',
  'executive floor',
  'finance vault',
  'parking gate',
  'incident report',
  'contractor access',
  'lost badge',
  'badge anomalies',
  'halden systems',
  'meridian financial',
  'camera ld',
  'accepted password',
  'failed password',
  'firewall rule',
  'password rotation',
  'initial review',
  'active evidence',
  'command palette',
  'evidence inspector',
  'cross case',
  'verbatim excerpt',
  'summary focus',
  'monday',
  'friday',
  'sunday',
  'saturday',
  'tuesday',
  'wednesday',
  'thursday',
  'march',
  'february',
  'january',
  'april',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
  'security ops',
  'facilities confirmed',
  'travel records',
  'badge log',
  'auth server',
  'east corridor',
  'west corridor',
]);

const FIRST_WORD_STOP = new Set([
  'The', 'This', 'That', 'On', 'In', 'At', 'For', 'From', 'To', 'By', 'With',
  'And', 'Or', 'But', 'Yes', 'No', 'All', 'Any', 'One', 'Two', 'Three',
  'Subject', 'Summary', 'Containment', 'Contractor', 'Incident', 'Badge',
  'Server', 'Loading', 'Lobby', 'Finance', 'Executive', 'Parking', 'Floor',
  'Building', 'Level', 'Locker', 'Gate', 'Camera', 'Firewall', 'Password',
  'Failed', 'Accepted', 'Initial', 'Travel', 'Reminder', 'Alert', 'Command',
  'User', 'Overlay', 'Backpack', 'Signed', 'Facilities', 'Staff', 'Case',
  'Mar', 'Feb', 'Jan', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'March', 'February', 'January', 'April', 'June', 'July', 'August', 'September',
  'October', 'November', 'December',
]);

const INITIAL_NAME_RE = /\b([A-Z]\.\s+[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b/g;
const FULL_NAME_RE = /\b([A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b/g;
const EMAIL_RE = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
const HANDLE_RE = /(?:^|[\s([,;:])(@[a-zA-Z][a-zA-Z0-9._-]{2,})/g;
const LOCATION_RE =
  /\b(?:(?:SR-\d+\s+)?Server Room(?:\s+[A-Z0-9]+)?|Loading Dock|Lobby (?:East|West|North|South)|Executive Floor(?:\s+\d+)?|Finance Vault|Parking Gate(?:\s+[A-Z0-9]+)?|Locker\s+\d+|Gate\s+[A-Z]?\d+|Floor\s+\d+|Building\s+[A-Z0-9]+|Level\s+\d+(?:\s+reception)?|East Corridor|West Corridor)\b/g;

function truncateLabel(str, max = 32) {
  const clean = String(str || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

function makeNodeKey(type, label) {
  return `${type}:${String(label).trim().toLowerCase()}`;
}

function isLikelyPersonName(candidate) {
  const trimmed = candidate.trim();
  if (trimmed.length < 4 || trimmed.length > 36) return false;
  const lower = trimmed.toLowerCase();
  if (NAME_STOP_PHRASES.has(lower)) return false;
  const firstWord = trimmed.split(/\s+/)[0];
  if (FIRST_WORD_STOP.has(firstWord)) return false;
  // Filter phrases containing location keywords
  if (/\b(room|dock|lobby|floor|vault|gate|locker|building|level|report|memo|log|ticket|rule|corridor|camera)\b/i.test(trimmed)) {
    return false;
  }
  return true;
}

function extractEntitiesFromText(text) {
  const people = new Set();
  const locations = new Set();
  const events = new Set();
  const references = new Set();

  if (!text) return { people, locations, events, references };

  // Reuse existing forensic entity tokenizer
  const tokens = tokenizeEntities(text);
  for (const tok of tokens) {
    if (tok.type === 'timestamp') {
      events.add(tok.value.trim());
    } else if (tok.type === 'ip') {
      locations.add(tok.value.trim());
    } else if (tok.type === 'identifier') {
      references.add(tok.value.trim());
    } else if (tok.type === 'path') {
      const val = tok.value.trim();
      if (val.startsWith('/')) {
        locations.add(val);
      } else if (val.startsWith('svc_')) {
        people.add(val);
      } else if (val.startsWith('srv-')) {
        locations.add(val);
      }
    }
  }

  // Extract people: initials ("M. Hale"), full names, emails, @handles
  for (const m of text.matchAll(INITIAL_NAME_RE)) {
    if (isLikelyPersonName(m[1])) people.add(m[1].replace(/\s+/g, ' ').trim());
  }
  for (const m of text.matchAll(FULL_NAME_RE)) {
    if (isLikelyPersonName(m[1])) people.add(m[1].replace(/\s+/g, ' ').trim());
  }
  for (const m of text.matchAll(EMAIL_RE)) {
    people.add(m[0].toLowerCase());
  }
  for (const m of text.matchAll(HANDLE_RE)) {
    people.add(m[1].toLowerCase());
  }

  // Extract named physical locations
  for (const m of text.matchAll(LOCATION_RE)) {
    locations.add(m[0].replace(/\s+/g, ' ').trim());
  }

  return { people, locations, events, references };
}

/**
 * Builds a strictly case-isolated Evidence Relationship Graph for `activeCase`.
 * Never reads global stores or other cases, and excludes cross-case references
 * and abstained/error turns.
 *
 * @param {object|null} activeCase
 * @param {number} maxNodes
 * @returns {{ nodes: Array<object>, edges: Array<object>, stats: object }}
 */
export function buildCaseGraph(activeCase, maxNodes = 45) {
  if (!activeCase) {
    return {
      nodes: [],
      edges: [],
      stats: { totalNodes: 0, totalEdges: 0, byType: {} },
    };
  }

  const files = activeCase.files || [];
  const verifiedMessages = (activeCase.messages || []).filter(
    (m) => m.kind !== 'cross_case_reference' && m.status === 'done' && !m.abstained,
  );

  if (files.length === 0 && verifiedMessages.length === 0) {
    return {
      nodes: [],
      edges: [],
      stats: { totalNodes: 0, totalEdges: 0, byType: {} },
    };
  }

  const nodeMap = new Map();
  const edgeMap = new Map();

  function ensureNode(type, label, extra = {}) {
    const cleanLabel = String(label || '').trim();
    if (!cleanLabel) return null;
    const id = makeNodeKey(type, cleanLabel);
    if (!nodeMap.has(id)) {
      nodeMap.set(id, {
        id,
        type,
        label: cleanLabel,
        displayLabel: extra.displayLabel || truncateLabel(cleanLabel, type === 'message' ? 32 : 26),
        fileType: extra.fileType || null,
        evidenceId: extra.evidenceId || null,
        messageId: extra.messageId || null,
        question: extra.question || null,
        documentsSet: new Set(),
        excerptsMap: new Map(),
        neighborsSet: new Set(),
        degree: 0,
      });
    }
    const node = nodeMap.get(id);
    if (extra.document) node.documentsSet.add(extra.document);
    if (extra.excerpt?.source) {
      const exKey = `${extra.excerpt.source}::${extra.excerpt.messageId || 'brief'}`;
      if (!node.excerptsMap.has(exKey)) {
        node.excerptsMap.set(exKey, extra.excerpt);
      }
    }
    return node;
  }

  function addEdge(sourceId, targetId, relation) {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const ordered =
      relation === 'co-occurs'
        ? [sourceId, targetId].sort()
        : [sourceId, targetId];
    const key = `${ordered[0]}-->${ordered[1]}:${relation}`;
    if (!edgeMap.has(key)) {
      edgeMap.set(key, {
        id: key,
        source: ordered[0],
        target: ordered[1],
        label: relation,
      });
    }
  }

  // 1. Seed document nodes for every indexed file in activeCase
  const fileByName = new Map();
  for (const file of files) {
    fileByName.set(file.name, file);
    ensureNode('document', file.name, {
      fileType: file.type,
      evidenceId: file.evidence_id,
      document: file.name,
    });
  }

  // Helper to process an excerpt and link entities -> doc, optional message, and co-occurrences
  function processExcerpt(source, text, messageCtx = null) {
    const { filename } = splitSourceId(source || '');
    const docMeta = filename ? fileByName.get(filename) : null;
    const excerptPayload = {
      source: source || filename || 'finding',
      text: text || '',
      messageId: messageCtx?.id || null,
      question: messageCtx?.question || null,
    };

    const docNode = filename
      ? ensureNode('document', filename, {
          fileType: docMeta?.type || null,
          evidenceId: docMeta?.evidence_id || null,
          document: filename,
          excerpt: excerptPayload,
        })
      : null;

    const msgNode = messageCtx
      ? ensureNode('message', messageCtx.question, {
          displayLabel: truncateLabel(messageCtx.question, 32),
          messageId: messageCtx.id,
          question: messageCtx.question,
          document: filename || undefined,
          excerpt: excerptPayload,
        })
      : null;

    if (docNode && msgNode) {
      addEdge(docNode.id, msgNode.id, 'cited in');
    }

    // Add chunk reference node when a specific #cN locator is present
    const extracted = extractEntitiesFromText(text);
    if (source && source.includes('#')) {
      extracted.references.add(source);
    }

    const entityGroups = [
      { type: 'person', items: Array.from(extracted.people) },
      { type: 'location', items: Array.from(extracted.locations) },
      { type: 'event', items: Array.from(extracted.events) },
      { type: 'reference', items: Array.from(extracted.references) },
    ];

    const createdNodes = [];
    for (const group of entityGroups) {
      for (const value of group.items) {
        const node = ensureNode(group.type, value, {
          document: filename || undefined,
          excerpt: excerptPayload,
        });
        if (!node) continue;
        createdNodes.push(node);
        if (docNode) {
          addEdge(node.id, docNode.id, 'found in');
        }
        if (msgNode) {
          addEdge(node.id, msgNode.id, 'cited in');
        }
      }
    }

    // Co-occurrence edges between high-signal entities inside the same verbatim excerpt
    const pairTypes = new Set([
      'person|location',
      'person|event',
      'person|reference',
      'location|event',
      'location|reference',
    ]);
    for (let i = 0; i < createdNodes.length; i += 1) {
      for (let j = i + 1; j < createdNodes.length; j += 1) {
        const a = createdNodes[i];
        const b = createdNodes[j];
        const k1 = `${a.type}|${b.type}`;
        const k2 = `${b.type}|${a.type}`;
        if (pairTypes.has(k1) || pairTypes.has(k2)) {
          addEdge(a.id, b.id, 'co-occurs');
        }
      }
    }
  }

  // 2. Process Case Brief excerpts (and key points when brief has no excerpts object)
  const briefExcerpts = activeCase.brief?.excerpts || {};
  const briefExcerptEntries = Object.entries(briefExcerpts);
  if (briefExcerptEntries.length > 0) {
    for (const [key, entry] of briefExcerptEntries) {
      const src = entry?.source || key;
      if (entry?.text) {
        processExcerpt(src, entry.text, null);
      }
    }
  } else if (activeCase.brief?.key_points?.length) {
    activeCase.brief.key_points.forEach((pt, idx) => {
      const citeMatch = pt.match(/\[([^\[\]]+?#c\d+)\]/);
      const src = citeMatch ? citeMatch[1] : activeCase.brief?.citations?.[idx] || '';
      processExcerpt(src, pt, null);
    });
  }

  // 3. Process verified (non-abstained) Q&A turns
  for (const msg of verifiedMessages) {
    const msgNode = ensureNode('message', msg.question, {
      displayLabel: truncateLabel(msg.question, 32),
      messageId: msg.id,
      question: msg.question,
      excerpt: {
        source: `Finding · ${truncateLabel(msg.question, 24)}`,
        text: msg.answer || '',
        messageId: msg.id,
        question: msg.question,
      },
    });

    if (Array.isArray(msg.excerpts) && msg.excerpts.length > 0) {
      for (const ex of msg.excerpts) {
        if (ex?.source) {
          processExcerpt(ex.source, ex.text || '', msg);
        }
      }
    } else if (Array.isArray(msg.citations)) {
      for (const cite of msg.citations) {
        processExcerpt(cite, msg.answer || '', msg);
      }
    }

    // Also link document nodes mentioned in citations
    for (const cite of msg.citations || []) {
      const { filename } = splitSourceId(cite);
      if (filename && msgNode) {
        const docNode = ensureNode('document', filename, {
          fileType: fileByName.get(filename)?.type || null,
          evidenceId: fileByName.get(filename)?.evidence_id || null,
          document: filename,
        });
        if (docNode) addEdge(docNode.id, msgNode.id, 'cited in');
      }
    }
  }

  // 4. If files exist before any Q&A or rich links, connect documents to a central Case hub
  if (files.length > 0 && verifiedMessages.length === 0) {
    const caseHub = ensureNode('case', activeCase.title || `Case #${activeCase.caseNumber}`, {
      displayLabel: `Case #${activeCase.caseNumber}`,
    });
    for (const file of files) {
      const docNode = nodeMap.get(makeNodeKey('document', file.name));
      if (caseHub && docNode) {
        addEdge(caseHub.id, docNode.id, 'contains');
      }
    }
  }

  // 5. Compute raw degrees before anti-clutter capping
  const rawDegree = new Map();
  for (const edge of edgeMap.values()) {
    rawDegree.set(edge.source, (rawDegree.get(edge.source) || 0) + 1);
    rawDegree.set(edge.target, (rawDegree.get(edge.target) || 0) + 1);
  }

  // Keep all document, message, and case hub nodes; fill remaining slots with highest-degree entities
  const mustKeep = [];
  const optional = [];
  for (const node of nodeMap.values()) {
    node.degree = rawDegree.get(node.id) || 0;
    if (node.type === 'document' || node.type === 'message' || node.type === 'case') {
      mustKeep.push(node);
    } else {
      optional.push(node);
    }
  }
  optional.sort((a, b) => b.degree - a.degree || a.label.localeCompare(b.label));
  const remainingSlots = Math.max(0, maxNodes - mustKeep.length);
  const keptNodesRaw = [...mustKeep, ...optional.slice(0, remainingSlots)];
  const keptIdSet = new Set(keptNodesRaw.map((n) => n.id));

  // Filter edges to kept nodes & recompute clean adjacency/degrees
  const keptEdges = Array.from(edgeMap.values()).filter(
    (e) => keptIdSet.has(e.source) && keptIdSet.has(e.target),
  );

  for (const node of keptNodesRaw) {
    node.neighborsSet.clear();
    node.degree = 0;
  }
  for (const edge of keptEdges) {
    const s = nodeMap.get(edge.source);
    const t = nodeMap.get(edge.target);
    if (s && t) {
      s.neighborsSet.add(t.id);
      t.neighborsSet.add(s.id);
      s.degree += 1;
      t.degree += 1;
    }
  }

  const byType = {};
  const finalNodes = keptNodesRaw.map((node) => {
    byType[node.type] = (byType[node.type] || 0) + 1;
    return {
      id: node.id,
      type: node.type,
      label: node.label,
      displayLabel: node.displayLabel,
      fileType: node.fileType,
      evidenceId: node.evidenceId,
      messageId: node.messageId,
      question: node.question,
      degree: node.degree,
      documents: Array.from(node.documentsSet),
      excerpts: Array.from(node.excerptsMap.values()),
      neighbors: Array.from(node.neighborsSet),
    };
  });

  return {
    nodes: finalNodes,
    edges: keptEdges,
    stats: {
      totalNodes: finalNodes.length,
      totalEdges: keptEdges.length,
      byType,
    },
  };
}
