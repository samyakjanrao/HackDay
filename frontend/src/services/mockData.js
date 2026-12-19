import {
  chunkTextContent,
  firstSentence,
  inferEvidenceType,
  readFileAsText,
} from '../lib/format.js';

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'between', 'both', 'but',
  'by', 'can', 'could', 'did', 'do', 'does', 'for', 'from', 'had', 'has', 'have', 'he',
  'her', 'here', 'his', 'how', 'if', 'in', 'into', 'is', 'it', 'its', 'many', 'may', 'me',
  'more', 'most', 'much', 'no', 'not', 'of', 'on', 'or', 'our', 'out', 'over', 'she',
  'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'them', 'then', 'there',
  'these', 'they', 'this', 'those', 'to', 'up', 'was', 'we', 'were', 'what', 'when',
  'where', 'which', 'who', 'why', 'will', 'with', 'would', 'you', 'your', 'any', 'about',
  'all', 'used', 'using', 'file', 'files', 'evidence', 'case', 'tell', 'show', 'give',
]);

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomLatency(min = 700, max = 1400) {
  return Math.floor(min + Math.random() * (max - min));
}

function tokenize(text = '') {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok));
}

/**
 * Curated verbatim chunks for Seed Case A (Halden Systems) and Seed Case B (Meridian Financial).
 */
export const CURATED_FILES = {
  'badge_log.csv': {
    type: 'log',
    caseKey: 'case_101',
    chunks: [
      {
        source: 'badge_log.csv#c1',
        text: 'timestamp,badge_id,holder,door,result\n2025-03-14 01:31:12,B-2208,S. Okonkwo (Security),Lobby East,GRANTED\n2025-03-14 01:38:44,B-4471,M. Hale (Contractor),Loading Dock,GRANTED',
      },
      {
        source: 'badge_log.csv#c2',
        text: '2025-03-14 01:42:07,B-4471,M. Hale (Contractor),SR-2 Server Room,GRANTED\n2025-03-14 01:42:51,B-4471,M. Hale (Contractor),SR-2 Server Room,GRANTED (door held open 38s)',
      },
      {
        source: 'badge_log.csv#c3',
        text: '2025-03-14 02:26:19,B-4471,M. Hale (Contractor),Loading Dock,GRANTED\n2025-03-14 02:27:03,B-4471,M. Hale (Contractor),Lobby East,DENIED (outside contractor hours)',
      },
    ],
  },
  'auth_server.log': {
    type: 'log',
    caseKey: 'case_101',
    chunks: [
      {
        source: 'auth_server.log#c1',
        text: 'Mar 14 01:44:02 srv-core-02 sshd[8841]: Failed password for svc_backup from 10.20.4.17 port 51022 ssh2\nMar 14 01:44:09 srv-core-02 sshd[8841]: Failed password for svc_backup from 10.20.4.17 port 51022 ssh2',
      },
      {
        source: 'auth_server.log#c2',
        text: 'Mar 14 01:46:58 srv-core-02 sshd[8860]: Accepted password for svc_backup from 10.20.4.17 port 51107 ssh2\nMar 14 01:47:31 srv-core-02 sudo: svc_backup : TTY=pts/1 ; USER=root ; COMMAND=/usr/bin/tar czf /tmp/.hr_export.tgz /srv/hr',
      },
      {
        source: 'auth_server.log#c3',
        text: 'Mar 14 02:09:44 srv-core-02 kernel: [fw] OUTBOUND ACCEPT src=10.20.4.17 dst=203.0.113.58 dpt=443 bytes=2469606400\nMar 14 02:10:02 srv-core-02 sshd[8860]: pam_unix(sshd:session): session closed for user svc_backup',
      },
    ],
  },
  'incident_report.md': {
    type: 'report',
    caseKey: 'case_101',
    chunks: [
      {
        source: 'incident_report.md#c1',
        text: '## Summary\nOn 14 March 2025 at approximately 02:15 the on-call SOC analyst (P. Nair) received an alert for anomalous outbound traffic from srv-core-02. Initial review indicates unauthorized access to the HR file share (/srv/hr) using the service account svc_backup.',
      },
      {
        source: 'incident_report.md#c2',
        text: "## Contractor Access\nContractor M. Hale's engagement ended on 2025-03-07. A revocation ticket (IT-5521) was opened on 2025-03-10 but badge B-4471 was not deactivated before the incident. Facilities confirmed B-4471 had not been returned.",
      },
      {
        source: 'incident_report.md#c3',
        text: '## Containment\nsvc_backup was disabled at 02:41. Firewall rule FW-117 now blocks 203.0.113.58. Password rotation for all service accounts completed 2025-03-14 09:30.',
      },
    ],
  },
  'slack_export.txt': {
    type: 'message',
    caseKey: 'case_101',
    chunks: [
      {
        source: 'slack_export.txt#c1',
        text: "[2025-03-12 16:22] d.alvarez: reminder that the Hale badge still shows active in the system, facilities hasn't gotten the ticket yet\n[2025-03-12 16:25] t.brennan: I'll chase it Monday",
      },
      {
        source: 'slack_export.txt#c2',
        text: '[2025-03-14 02:18] p.nair: seeing ~2.3GB going out of srv-core-02 to an external IP, paging Dana\n[2025-03-14 02:20] d.alvarez: on my way, killing the session',
      },
    ],
  },
  'cctv_still_0214.png': {
    type: 'image',
    caseKey: 'case_101',
    chunks: [
      {
        source: 'cctv_still_0214.png#c1',
        text: '[Caption/OCR] Camera LD-1, Loading Dock. Overlay timestamp 2025-03-14 01:38:41. One individual in a dark hooded jacket entering through the dock door; face not visible. Backpack on left shoulder.',
      },
    ],
  },
  'badge_audit.csv': {
    type: 'log',
    caseKey: 'case_102',
    chunks: [
      {
        source: 'badge_audit.csv#c1',
        text: 'badge_id,issued_to,issued,status\nB-3310,L. Ferreira,2024-06-02,ACTIVE\nB-3311,L. Ferreira,2025-02-18,ACTIVE (reissued; duplicate of B-3310)',
      },
      {
        source: 'badge_audit.csv#c2',
        text: 'timestamp,badge_id,door,result\n2025-02-21 22:14:09,B-3310,Executive Floor 7,GRANTED\n2025-02-21 22:14:40,B-3310,Finance Vault,GRANTED\n2025-02-21 22:51:17,B-3310,Parking Gate P2,GRANTED',
      },
    ],
  },
  'hr_memo.pdf': {
    type: 'report',
    caseKey: 'case_102',
    chunks: [
      {
        source: 'hr_memo.pdf#c1',
        text: 'MEMO — 2025-02-24. Subject: Lost badge report. L. Ferreira reported badge B-3310 missing on 2025-02-18 and was issued replacement B-3311. The original badge was not deactivated at the time of reissue due to a ticketing error.',
      },
      {
        source: 'hr_memo.pdf#c2',
        text: 'Travel records confirm L. Ferreira was on an overnight flight from 20:30 on 21 February until 06:10 on 22 February and was not on site.',
      },
    ],
  },
  'email_thread.txt': {
    type: 'message',
    caseKey: 'case_102',
    chunks: [
      {
        source: 'email_thread.txt#c1',
        text: "From: security-ops@meridianfs.example\nTo: hr-ops@meridianfs.example\nSubject: RE: Badge anomalies — 21 Feb\n\nWe reviewed Friday night's entries. Three entries on B-3310 are inconsistent with L. Ferreira's travel. Requesting a hold on the Finance Vault audit trail.",
      },
      {
        source: 'email_thread.txt#c2',
        text: 'From: facilities@meridianfs.example\nSubject: RE: Badge anomalies — 21 Feb\n\nB-3310 was last seen in the lost-property box at Level 3 reception on 17 February. We have no record of it being signed out.',
      },
    ],
  },
};

const CASE_RULES = {
  case_101: [
    {
      id: 'R-badge-active',
      patterns: [/still active|revok|deactivat|why.*(badge|contractor)/],
      requiresFiles: ['incident_report.md'],
      answer:
        "Contractor M. Hale's engagement ended on 7 March 2025, and a revocation ticket (IT-5521) was opened on 10 March, but badge B-4471 was not deactivated before the incident and had not been returned [incident_report.md#c2].",
      citations: ['incident_report.md#c2'],
      enrich: [
        {
          file: 'slack_export.txt',
          sentence:
            ' Staff had flagged on 12 March that the badge still showed active; the follow-up was deferred to Monday, after the incident [slack_export.txt#c1].',
          citation: 'slack_export.txt#c1',
        },
      ],
    },
    {
      id: 'R-exfil',
      patterns: [/^(?!.*(?:ceo|notif)).*(?:data left|exfil|how much|outbound|where did it go|203\.0)/],
      requiresFiles: ['auth_server.log'],
      answer:
        'Approximately 2.3 GiB (2,469,606,400 bytes) was sent from srv-core-02 to external address 203.0.113.58 over port 443 at 02:09:44 on 14 March [auth_server.log#c3]. The data was first staged by the svc_backup account, which archived /srv/hr to /tmp/.hr_export.tgz as root at 01:47:31 [auth_server.log#c2].',
      citations: ['auth_server.log#c3', 'auth_server.log#c2'],
      enrich: [
        {
          file: 'slack_export.txt',
          sentence:
            ' The on-call analyst independently reported roughly 2.3 GB leaving the host at 02:18 [slack_export.txt#c2].',
          citation: 'slack_export.txt#c2',
        },
      ],
    },
    {
      id: 'R-svc',
      patterns: [/svc_backup|command|sudo|login|ssh|credential/],
      requiresFiles: ['auth_server.log'],
      answer:
        'The svc_backup account failed password authentication twice at 01:44 from 10.20.4.17, then succeeded at 01:46:58 [auth_server.log#c1][auth_server.log#c2]. Thirty-three seconds later it used sudo to run tar czf /tmp/.hr_export.tgz /srv/hr as root [auth_server.log#c2].',
      citations: ['auth_server.log#c1', 'auth_server.log#c2'],
      enrich: [],
    },
    {
      id: 'R-server-room',
      patterns: [/server room|sr-2|who (entered|accessed)|badge/],
      requiresFiles: ['badge_log.csv'],
      answer:
        'Badge B-4471, issued to contractor M. Hale, opened the SR-2 Server Room door twice at 01:42 on 14 March 2025, at 01:42:07 and again at 01:42:51, when the door was held open for 38 seconds [badge_log.csv#c2]. The same badge had entered through the Loading Dock about three minutes earlier, at 01:38:44 [badge_log.csv#c1].',
      citations: ['badge_log.csv#c2', 'badge_log.csv#c1'],
      enrich: [
        {
          file: 'cctv_still_0214.png',
          sentence:
            ' A CCTV still from the Loading Dock at 01:38:41 shows one person in a dark hooded jacket entering; the face is not visible [cctv_still_0214.png#c1].',
          citation: 'cctv_still_0214.png#c1',
        },
      ],
    },
  ],
  case_102: [
    {
      id: 'R-deactivate',
      patterns: [/deactivat|why.*original|reissue|replacement|ticket/],
      requiresFiles: ['hr_memo.pdf'],
      answer:
        'L. Ferreira reported B-3310 missing on 18 February and received replacement B-3311, but the original was not deactivated because of a ticketing error at the time of reissue [hr_memo.pdf#c1].',
      citations: ['hr_memo.pdf#c1'],
      enrich: [
        {
          file: 'email_thread.txt',
          sentence:
            ' Facilities later reported the badge was last seen in the Level 3 lost-property box on 17 February, with no sign-out record [email_thread.txt#c2].',
          citation: 'email_thread.txt#c2',
        },
      ],
    },
    {
      id: 'R-where',
      patterns: [/where was|ferreira|travel|flight|on site/],
      requiresFiles: ['hr_memo.pdf'],
      answer:
        'L. Ferreira was on an overnight flight from 20:30 on 21 February until 06:10 on 22 February and was not on site when B-3310 was used [hr_memo.pdf#c2].',
      citations: ['hr_memo.pdf#c2'],
      enrich: [
        {
          file: 'email_thread.txt',
          sentence:
            ' Security separately flagged three B-3310 entries as inconsistent with her travel [email_thread.txt#c1].',
          citation: 'email_thread.txt#c1',
        },
      ],
    },
    {
      id: 'R-which-badge',
      patterns: [/executive floor|floor 7|which badge|night of 21|used on/],
      requiresFiles: ['badge_audit.csv'],
      answer:
        'Badge B-3310 was used to enter Executive Floor 7 at 22:14:09 on 21 February 2025, then the Finance Vault at 22:14:40, and left via Parking Gate P2 at 22:51:17 [badge_audit.csv#c2]. Both B-3310 and its replacement B-3311 were issued to L. Ferreira and both showed ACTIVE status [badge_audit.csv#c1].',
      citations: ['badge_audit.csv#c2', 'badge_audit.csv#c1'],
      enrich: [],
    },
  ],
};

function buildExcerptsMap(filenames = []) {
  const map = {};
  for (const name of filenames) {
    const curated = CURATED_FILES[name];
    if (!curated) continue;
    for (const chunk of curated.chunks) {
      map[chunk.source] = { source: chunk.source, text: chunk.text };
    }
  }
  return map;
}

const now = Date.now();

export const SEED_CASES = [];

// Legacy seed definitions kept unexported for reference only (never preloaded on startup)
const _LEGACY_SEED_CASES = [
  {
    id: 'case_101',
    caseNumber: '101',
    caseName: 'Server Breach',
    title: 'Case #101 · Server Breach',
    status: 'under_investigation',
    updatedAt: now - 2 * 60 * 1000,
    files: [
      { evidence_id: 'e1', name: 'badge_log.csv', type: 'log' },
      { evidence_id: 'e2', name: 'auth_server.log', type: 'log' },
      { evidence_id: 'e3', name: 'incident_report.md', type: 'report' },
      { evidence_id: 'e4', name: 'slack_export.txt', type: 'message' },
      { evidence_id: 'e5', name: 'cctv_still_0214.png', type: 'image' },
    ],
    activeIds: ['e1', 'e2', 'e3', 'e4', 'e5'],
    brief: {
      key_points: [
        'Contractor badge B-4471 (M. Hale) was used to enter the SR-2 Server Room twice at 01:42 on 14 March 2025. [badge_log.csv#c2]',
        'Service account svc_backup logged in from 10.20.4.17 at 01:46:58 after two failed attempts, then archived /srv/hr as root. [auth_server.log#c1][auth_server.log#c2]',
        'About 2.3 GiB left srv-core-02 for external IP 203.0.113.58 at 02:09:44. [auth_server.log#c3]',
        "Hale's engagement ended on 7 March; revocation ticket IT-5521 was opened 10 March, yet the badge stayed active and unreturned. [incident_report.md#c2]",
        'Staff flagged the still-active badge on 12 March; the follow-up was deferred to the following Monday. [slack_export.txt#c1]',
      ],
      citations: [
        'badge_log.csv#c2',
        'auth_server.log#c1',
        'auth_server.log#c2',
        'auth_server.log#c3',
        'incident_report.md#c2',
        'slack_export.txt#c1',
      ],
      excerpts: buildExcerptsMap([
        'badge_log.csv',
        'auth_server.log',
        'incident_report.md',
        'slack_export.txt',
        'cctv_still_0214.png',
      ]),
      focus: 'Timelines, IP addresses and badge access',
      chunkCount: 12,
    },
    messages: [],
  },
  {
    id: 'case_102',
    caseNumber: '102',
    caseName: 'Badge Leak',
    title: 'Case #102 · Badge Leak',
    status: 'pending',
    updatedAt: now - 38 * 60 * 1000,
    files: [
      { evidence_id: 'e1', name: 'badge_audit.csv', type: 'log' },
      { evidence_id: 'e2', name: 'hr_memo.pdf', type: 'report' },
      { evidence_id: 'e3', name: 'email_thread.txt', type: 'message' },
    ],
    activeIds: ['e1', 'e2', 'e3'],
    brief: {
      key_points: [
        'Badge B-3310 entered Executive Floor 7 and the Finance Vault between 22:14 and 22:51 on 21 Feb 2025. [badge_audit.csv#c2]',
        'B-3310 belonged to L. Ferreira, who reported it missing on 18 Feb; replacement B-3311 was issued but the original stayed active. [hr_memo.pdf#c1][badge_audit.csv#c1]',
        'Ferreira was on an overnight flight at the time and was not on site. [hr_memo.pdf#c2]',
        'Facilities last saw the badge in the Level 3 lost-property box on 17 Feb. [email_thread.txt#c2]',
      ],
      citations: [
        'badge_audit.csv#c2',
        'hr_memo.pdf#c1',
        'badge_audit.csv#c1',
        'hr_memo.pdf#c2',
        'email_thread.txt#c2',
      ],
      excerpts: buildExcerptsMap(['badge_audit.csv', 'hr_memo.pdf', 'email_thread.txt']),
      focus: '',
      chunkCount: 6,
    },
    messages: [],
  },
];

export const GENERIC_SAMPLE_QUESTIONS = [
  'Summarize the key events in chronological order',
  'Which people and roles are mentioned?',
  'Which IP addresses or identifiers appear?',
  'What was the total financial loss in dollars?',
];

export const SAMPLE_QUESTIONS = {
  case_101: [
    'Who entered the server room between 1:30 and 2:30 AM?',
    'How much data left the network, and where did it go?',
    "Why was the contractor's badge still active?",
    'Was the CEO notified before the data was exfiltrated?',
  ],
  case_102: [
    'Which badge was used on Executive Floor 7 on the night of 21 Feb?',
    'Where was L. Ferreira when badge B-3310 was used?',
    "Why wasn't the original badge deactivated?",
    'What was removed from the Finance Vault?',
  ],
};

export function sampleQuestions(chatId, files = []) {
  if (!files || files.length === 0) return [];
  if (SAMPLE_QUESTIONS[chatId]) return SAMPLE_QUESTIONS[chatId];
  return GENERIC_SAMPLE_QUESTIONS;
}

// Runtime in-memory mock index isolated per chat_id
const runtimeStore = new Map();

function ensureChatState(chatId) {
  if (runtimeStore.has(chatId)) return runtimeStore.get(chatId);

  const seed = SEED_CASES.find((c) => c.id === chatId);
  if (seed) {
    const files = seed.files.map((f) => ({ ...f }));
    const chunks = [];
    for (const file of files) {
      const curated = CURATED_FILES[file.name];
      if (curated) {
        for (const ch of curated.chunks) {
          chunks.push({
            evidence_id: file.evidence_id,
            filename: file.name,
            type: file.type,
            source: ch.source,
            text: ch.text,
          });
        }
      }
    }
    const record = {
      files,
      chunks,
      summary: {
        key_points: [...seed.brief.key_points],
        citations: [...seed.brief.citations],
        excerpts: { ...seed.brief.excerpts },
      },
      focus: seed.brief.focus || '',
    };
    runtimeStore.set(chatId, record);
    return record;
  }

  const empty = { files: [], chunks: [], summary: null, focus: '' };
  runtimeStore.set(chatId, empty);
  return empty;
}

// Pre-seed runtime store for seed cases
SEED_CASES.forEach((c) => ensureChatState(c.id));

export function resetMockStore() {
  runtimeStore.clear();
  SEED_CASES.forEach((c) => ensureChatState(c.id));
}

export async function mockDeleteCase(chatId) {
  await sleep(250);
  runtimeStore.delete(chatId);
  return { deleted: true };
}

export async function mockEvidence(chatId) {
  await sleep(randomLatency(180, 320));
  const record = ensureChatState(chatId);
  return {
    files: record.files.map(({ evidence_id, name, type }) => ({
      evidence_id,
      name,
      type,
    })),
  };
}

function nextEvidenceId(existingFiles) {
  let max = 0;
  for (const f of existingFiles) {
    const match = String(f.evidence_id).match(/^e(\d+)$/);
    if (match) max = Math.max(max, parseInt(match[1], 10));
  }
  return `e${max + 1}`;
}

export async function mockUpload(chatId, files = [], summaryFocus = '') {
  await sleep(randomLatency(850, 1400));
  const record = ensureChatState(chatId);
  const filesIndexed = [];
  const addedKeyPoints = [];
  const addedCitations = [];
  const addedExcerpts = {};

  for (const file of files) {
    const curated = CURATED_FILES[file.name];
    const type = curated?.type || inferEvidenceType(file.name);
    const existing = record.files.find((f) => f.name === file.name);
    const evidenceId = existing ? existing.evidence_id : nextEvidenceId(record.files);

    if (!existing) {
      const meta = { evidence_id: evidenceId, name: file.name, type };
      record.files.push(meta);
      filesIndexed.push(meta);
    } else {
      filesIndexed.push({ ...existing });
    }

    // Remove previous chunks for the same filename before re-indexing
    record.chunks = record.chunks.filter((c) => c.filename !== file.name);

    if (curated) {
      for (const ch of curated.chunks) {
        record.chunks.push({
          evidence_id: evidenceId,
          filename: file.name,
          type,
          source: ch.source,
          text: ch.text,
        });
        addedExcerpts[ch.source] = { source: ch.source, text: ch.text };
      }
      const firstSource = curated.chunks[0].source;
      const summaryLine = firstSentence(curated.chunks[0].text.replace(/^#+\s*/gm, ''), 160);
      addedKeyPoints.push(`${summaryLine} [${firstSource}]`);
      addedCitations.push(firstSource);
    } else if (type === 'pdf' || type === 'image' || file.name.toLowerCase().endsWith('.pdf')) {
      const source = `${file.name}#c1`;
      const text = '[Binary file — content is processed by the backend. Mock mode indexes the filename only.]';
      record.chunks.push({ evidence_id: evidenceId, filename: file.name, type, source, text });
      addedExcerpts[source] = { source, text };
      addedKeyPoints.push(`Indexed ${file.name} (${type} file; content extracted by live backend). [${source}]`);
      addedCitations.push(source);
    } else {
      let rawText = '';
      try {
        rawText = await readFileAsText(file);
      } catch {
        rawText = '';
      }
      const splitChunks = chunkTextContent(rawText, 500);
      const finalChunks = splitChunks.length > 0 ? splitChunks : [`(Empty text file: ${file.name})`];
      finalChunks.forEach((chunkBody, idx) => {
        const source = `${file.name}#c${idx + 1}`;
        record.chunks.push({
          evidence_id: evidenceId,
          filename: file.name,
          type,
          source,
          text: chunkBody,
        });
        addedExcerpts[source] = { source, text: chunkBody };
      });
      const firstMeaningful =
        finalChunks[0]
          .split('\n')
          .map((l) => l.trim())
          .find((l) => l.length > 6 && !l.startsWith('#')) || finalChunks[0].slice(0, 140);
      const cleanPoint = firstSentence(firstMeaningful, 175);
      const firstSource = `${file.name}#c1`;
      addedKeyPoints.push(`${cleanPoint} [${firstSource}]`);
      addedCitations.push(firstSource);
    }
  }

  // Merge brief cleanly; if uploaded curated case_101 or case_102 set completely into fresh chat, upgrade brief!
  const seedMatch = SEED_CASES.find((seed) =>
    seed.files.every((sf) => record.files.some((rf) => rf.name === sf.name)),
  );

  const prevPoints = record.summary?.key_points || [];
  const prevCitations = record.summary?.citations || [];
  const prevExcerpts = record.summary?.excerpts || {};

  let keyPoints;
  let citations;
  let excerpts = { ...prevExcerpts, ...addedExcerpts };

  if (seedMatch && record.files.length === seedMatch.files.length && !record.summary) {
    keyPoints = [...seedMatch.brief.key_points];
    citations = [...seedMatch.brief.citations];
    excerpts = { ...excerpts, ...seedMatch.brief.excerpts };
  } else {
    const dedupPoints = [...prevPoints];
    for (const pt of addedKeyPoints) {
      if (!dedupPoints.includes(pt)) dedupPoints.push(pt);
    }
    keyPoints = dedupPoints.slice(0, 6);
    citations = Array.from(new Set([...prevCitations, ...addedCitations]));
  }

  const trimmedFocus = (summaryFocus || '').trim();
  if (trimmedFocus) {
    record.focus = trimmedFocus;
  }

  record.summary = { key_points: keyPoints, citations, excerpts };

  return {
    chat_id: chatId,
    files_indexed: filesIndexed,
    chunk_count: record.chunks.length,
    summary: {
      key_points: keyPoints,
      citations,
      excerpts,
    },
  };
}

function getRelevantRules(chatId, files) {
  if (CASE_RULES[chatId]) return CASE_RULES[chatId];
  const combined = [];
  const names = new Set(files.map((f) => f.name));
  if ([...names].some((n) => CURATED_FILES[n]?.caseKey === 'case_101')) {
    combined.push(...CASE_RULES.case_101);
  }
  if ([...names].some((n) => CURATED_FILES[n]?.caseKey === 'case_102')) {
    combined.push(...CASE_RULES.case_102);
  }
  return combined;
}

function scoreKeywordOverlap(queryTokens, chunks) {
  if (!queryTokens.length || !chunks.length) return [];
  return chunks
    .map((chunk) => {
      const hay = `${chunk.filename} ${chunk.text}`.toLowerCase();
      const matched = queryTokens.filter((tok) => hay.includes(tok));
      return { chunk, score: matched.length };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
}

export async function mockAsk(chatId, question, activeEvidenceIds = []) {
  await sleep(randomLatency(700, 1400));

  const record = ensureChatState(chatId);
  const activeSet = new Set(activeEvidenceIds || []);
  const activeFiles = record.files.filter((f) => activeSet.has(f.evidence_id));
  const activeFileByName = new Map(activeFiles.map((f) => [f.name, f]));
  const activeChunks = record.chunks.filter((ch) => activeSet.has(ch.evidence_id));

  const lowerQ = (question || '').toLowerCase();
  const queryTokens = tokenize(question);

  // 0 active files -> immediate abstention with no excerpts
  if (activeChunks.length === 0) {
    return {
      answer: 'The active evidence does not contain enough information to answer this question.',
      abstained: true,
      citations: [],
      excerpts: [],
    };
  }

  // Step 1 & 2: Check curated rules in order. First rule whose pattern matches AND all required files are active wins.
  const rules = getRelevantRules(chatId, record.files);
  for (const rule of rules) {
    const patternMatched = rule.patterns.some((re) => re.test(lowerQ));
    if (!patternMatched) continue;

    const hasAllRequired = rule.requiresFiles.every((fname) => activeFileByName.has(fname));
    if (!hasAllRequired) continue;

    let finalAnswer = rule.answer;
    const finalCitations = [...rule.citations];

    for (const extra of rule.enrich || []) {
      if (activeFileByName.has(extra.file)) {
        finalAnswer += extra.sentence;
        if (!finalCitations.includes(extra.citation)) {
          finalCitations.push(extra.citation);
        }
      }
    }

    const excerpts = finalCitations
      .map((src) => activeChunks.find((ch) => ch.source === src))
      .filter(Boolean)
      .map(({ source, text }) => ({ source, text }));

    return {
      answer: finalAnswer,
      abstained: false,
      citations: finalCitations,
      excerpts,
    };
  }

  // Step 3: For new non-curated text files only, allow stopword-stripped keyword overlap when best chunk shares >= 2 keywords
  const hasCuratedRuleMatchAttempt = rules.some((r) => r.patterns.some((re) => re.test(lowerQ)));
  const isCustomOnlyCase = !CASE_RULES[chatId] && rules.length === 0;
  const scored = scoreKeywordOverlap(queryTokens, activeChunks);

  if (isCustomOnlyCase && !hasCuratedRuleMatchAttempt && scored.length > 0 && scored[0].score >= 2) {
    const topTwo = scored.slice(0, 2).map((s) => s.chunk);
    const best = topTwo[0];
    const quoted = firstSentence(best.text, 220);
    return {
      answer: `From the active evidence, the closest indexed passage states: "${quoted}" [${best.source}]`,
      abstained: false,
      citations: topTwo.map((c) => c.source),
      excerpts: topTwo.map(({ source, text }) => ({ source, text })),
    };
  }

  // Step 4: Strict abstention — return top 2 closest chunks from ACTIVE files only (or [])
  const closest = scored.slice(0, 2).map(({ chunk }) => ({
    source: chunk.source,
    text: chunk.text,
  }));

  return {
    answer: 'The active evidence does not contain enough information to answer this question.',
    abstained: true,
    citations: [],
    excerpts: closest,
  };
}
