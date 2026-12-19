import { getCaseStatusMeta, formatClockTime } from '../../lib/format.js';
import { parseCitedDocument, splitSourceId } from '../../lib/citations.js';

export default function PrintBrief({ caseObj, mode = 'all' }) {
  if (!caseObj) return null;

  const statusMeta = getCaseStatusMeta(caseObj.status);
  const files = caseObj.files || [];
  const activeSet = new Set(caseObj.activeIds || []);
  const generatedAt = new Date().toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const verifiedMessages = (caseObj.messages || []).filter((m) => {
    if (m.kind === 'cross_case_reference') return false;
    if (m.status !== 'done' || m.abstained) return false;
    if (mode === 'pinned') return Boolean(m.pinned);
    return true;
  });

  const crossCaseRefs = (caseObj.messages || []).filter(
    (m) => m.kind === 'cross_case_reference',
  );

  // Deduplicated cited excerpt appendix across brief (when full) + included verified findings
  const appendixMap = new Map();
  if (mode === 'all' && caseObj.brief?.excerpts) {
    for (const [key, entry] of Object.entries(caseObj.brief.excerpts)) {
      const src = entry?.source || key;
      if (entry?.text && !appendixMap.has(src)) {
        appendixMap.set(src, { source: src, text: entry.text });
      }
    }
  }
  for (const msg of verifiedMessages) {
    for (const ex of msg.excerpts || []) {
      if (ex?.source && ex?.text && !appendixMap.has(ex.source)) {
        appendixMap.set(ex.source, { source: ex.source, text: ex.text });
      }
    }
  }
  const appendix = Array.from(appendixMap.values());

  return (
    <div className="hidden print:block bg-white text-[#14171F] font-sans">
      {/* Document Header */}
      <header className="border-b border-[#D6D3CB] pb-4">
        <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B7180]">
          FOR06 ForensicQuery — Forensic Case Brief
        </div>
        <h1 className="mt-1 font-serif text-[26px] font-semibold leading-[32px] text-[#14171F]">
          {caseObj.title}
        </h1>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-[#3A3F4B]">
          <span>
            <strong className="font-semibold text-[#14171F]">Status:</strong> {statusMeta.label}
          </span>
          <span>
            <strong className="font-semibold text-[#14171F]">Case ID:</strong>{' '}
            <span className="font-mono">{caseObj.id}</span>
          </span>
          <span>
            <strong className="font-semibold text-[#14171F]">Scope:</strong>{' '}
            {mode === 'pinned' ? 'Pinned findings only' : 'Full case brief'}
          </span>
          <span>
            <strong className="font-semibold text-[#14171F]">Generated:</strong> {generatedAt}
          </span>
        </div>
      </header>

      {/* Evidence Manifest */}
      <section className="mt-6 print-avoid-break">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B7180]">
          Evidence Manifest
        </h2>
        {files.length === 0 ? (
          <p className="mt-2 text-[13px] text-[#6B7180]">No evidence files indexed.</p>
        ) : (
          <table className="mt-2 w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[#D6D3CB] text-[#6B7180]">
                <th className="py-1.5 pr-3 font-medium">ID</th>
                <th className="py-1.5 pr-3 font-medium">Filename</th>
                <th className="py-1.5 pr-3 font-medium">Type</th>
                <th className="py-1.5 font-medium">State</th>
              </tr>
            </thead>
            <tbody>
              {files.map((f) => (
                <tr key={f.evidence_id} className="border-b border-[#E7E5DF]">
                  <td className="py-1.5 pr-3 font-mono text-[11.5px] text-[#6B7180]">
                    {f.evidence_id}
                  </td>
                  <td className="py-1.5 pr-3 font-mono text-[12px] text-[#14171F]">
                    {f.name}
                  </td>
                  <td className="py-1.5 pr-3 uppercase text-[11px] text-[#6B7180]">
                    {f.type}
                  </td>
                  <td className="py-1.5 text-[12px] text-[#3A3F4B]">
                    {activeSet.has(f.evidence_id) ? 'Active' : 'Inactive'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Case Brief Summary (full mode) */}
      {mode === 'all' && caseObj.brief?.key_points?.length > 0 && (
        <section className="mt-6 print-avoid-break">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B7180]">
            Case Brief Summary
          </h2>
          <ul className="mt-2 space-y-1.5 pl-4 list-disc text-[13.5px] leading-[22px] text-[#14171F]">
            {caseObj.brief.key_points.map((pt, i) => (
              <li key={i}>{pt}</li>
            ))}
          </ul>
          {caseObj.brief.focus && (
            <p className="mt-2 text-[11.5px] text-[#6B7180]">
              Summary focus: {caseObj.brief.focus}
            </p>
          )}
        </section>
      )}

      {/* Verified Findings */}
      <section className="mt-6">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B7180]">
          {mode === 'pinned' ? 'Pinned Verified Findings' : 'Verified Findings'}
        </h2>
        {verifiedMessages.length === 0 ? (
          <p className="mt-2 text-[13px] text-[#6B7180]">
            {mode === 'pinned'
              ? 'No pinned verified findings recorded.'
              : 'No verified findings recorded yet.'}
          </p>
        ) : (
          <div className="mt-3 space-y-5">
            {verifiedMessages.map((msg) => {
              const parsed = parseCitedDocument(msg.answer, msg.citations);
              return (
                <article
                  key={msg.id}
                  className="print-avoid-break border-b border-[#E7E5DF] pb-4"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-serif text-[17px] font-semibold leading-[23px] text-[#14171F]">
                      {msg.question}
                    </h3>
                    <span className="font-mono text-[10.5px] text-[#6B7180]">
                      {msg.pinned ? '[PINNED] · ' : ''}
                      {formatClockTime(msg.askedAt)}
                    </span>
                  </div>
                  <div className="mt-1.5 space-y-2 text-[13.5px] leading-[22px] text-[#14171F]">
                    {parsed.paragraphs.map((segs, pIdx) => (
                      <p key={pIdx}>
                        {segs.map((seg, sIdx) =>
                          seg.type === 'text' ? (
                            <span key={sIdx}>{seg.value}</span>
                          ) : (
                            <span
                              key={`${seg.value}-${sIdx}`}
                              className="ml-1 font-mono text-[11px] font-medium text-[#2F3FBF]"
                            >
                              [{seg.value}]
                            </span>
                          ),
                        )}
                      </p>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Cross-Case References (External Provenance) */}
      {crossCaseRefs.length > 0 && (
        <section className="mt-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A15C07]">
            Cross-Case References (External Provenance)
          </h2>
          <p className="mt-1 text-[11px] text-[#6B7180]">
            Read-only references linked from separate cases. Excluded from this case&apos;s AI retrieval scope.
          </p>
          <div className="mt-3 space-y-3">
            {crossCaseRefs.map((entry) => {
              const r = entry.refData || {};
              return (
                <div
                  key={entry.id}
                  className="print-avoid-break rounded-[6px] border border-[#E7E5DF] border-l-[3px] border-l-[#A15C07] bg-white px-3 py-2.5"
                >
                  <div className="font-mono text-[10.5px] font-semibold text-[#A15C07]">
                    Case #{r.sourceCaseNumber} · {r.sourceCaseName}
                  </div>
                  <blockquote className="mt-1.5 text-[12.5px] leading-[19px] text-[#14171F]">
                    {r.quote}
                  </blockquote>
                  <div className="mt-1.5 font-mono text-[10px] text-[#6B7180]">
                    {r.exhibitName ? `Exhibit: ${r.exhibitName}` : ''}
                    {r.locator ? ` · Locator: ${r.locator}` : ''}
                    {r.fileHash ? ` · SHA-256: ${String(r.fileHash).slice(0, 12)}…` : ''}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Verbatim Excerpt Appendix */}
      {appendix.length > 0 && (
        <section className="mt-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B7180]">
            Verbatim Excerpt Appendix
          </h2>
          <div className="mt-3 space-y-3">
            {appendix.map((item) => {
              const { filename, chunk } = splitSourceId(item.source);
              return (
                <div
                  key={item.source}
                  className="print-avoid-break rounded-[6px] border border-[#E7E5DF] bg-[#F6F5F1] px-3 py-2.5"
                >
                  <div className="font-mono text-[11px] font-semibold text-[#14171F]">
                    {filename}
                    {chunk ? `#${chunk}` : ''}
                  </div>
                  <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-[11px] leading-[17px] text-[#3A3F4B]">
                    {item.text}
                  </pre>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
