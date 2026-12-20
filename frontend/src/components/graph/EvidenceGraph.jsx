import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Minus, Plus, X } from 'lucide-react';
import './EvidenceGraph.css';
import {
  computeForceLayout,
  estimateLabelWidth,
  middleEllipsis,
  nodeRadius,
  quadEdgePath,
} from './forceLayout.js';

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.5;

const NodeCircle = memo(function NodeCircle({ node, pos, isSelected, onEnter, onLeave, onDown, onClick, onKey }) {
  const r = nodeRadius(node.type);
  const isCase = node.type === 'case';
  const isDoc = node.type === 'document';
  const cls = isCase ? 'eg-circle--case' : isDoc ? 'eg-circle--document' : 'eg-circle--entity';
  const label = `${node.label} (${node.type})`;

  return (
    <g
      data-node-id={node.id}
      data-state="default"
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={isSelected}
      transform={`translate(${pos.x}, ${pos.y})`}
      onMouseEnter={() => onEnter(node.id)}
      onMouseLeave={onLeave}
      onPointerDown={(e) => onDown(e, node.id)}
      onClick={(e) => { e.stopPropagation(); onClick(node.id); }}
      onKeyDown={(e) => onKey(e, node.id)}
      className={isSelected ? 'eg-node is-selected' : 'eg-node'}
    >
      <title>{label}</title>
      <circle r={r + 10} className="eg-hit" />
      <circle r={r + 2.5} className="eg-halo" />
      <circle r={r} className={cls} />
      {isCase && <circle r={6} className="eg-glyph--case" />}
      {isDoc && (
        <g className="eg-glyph--file">
          <path d="M -4.5 -6 L 1.5 -6 L 5 -2.5 L 5 6 L -4.5 6 Z" />
          <path d="M 1.5 -6 L 1.5 -2.5 L 5 -2.5" />
        </g>
      )}
    </g>
  );
});

export default function EvidenceGraph({ nodes = [], edges = [], onViewInInspector }) {
  const rootRef = useRef(null);
  const svgRef = useRef(null);
  const dragRef = useRef(null);
  const tipTimerRef = useRef(null);
  const animTimerRef = useRef(null);
  const resizeTimerRef = useRef(null);

  const [size, setSize] = useState({ w: 960, h: 560 });
  const [positions, setPositions] = useState({});
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [isPanning, setIsPanning] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [tipId, setTipId] = useState(null);

  // Memoized base layout + adjacency
  const sig = useMemo(() => `${nodes.map((n) => n.id).join('|')}::${edges.map((e) => e.id).join('|')}`, [nodes, edges]);
  const basePositions = useMemo(() => computeForceLayout(nodes, edges), [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPositions(basePositions); setSelectedId(null); setTipId(null); }, [basePositions]);

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const adjacency = useMemo(() => {
    const nbs = new Map(nodes.map((n) => [n.id, new Set()]));
    const eIds = new Map(nodes.map((n) => [n.id, new Set()]));
    for (const e of edges) {
      if (nbs.has(e.source) && nbs.has(e.target)) {
        nbs.get(e.source).add(e.target);
        nbs.get(e.target).add(e.source);
        eIds.get(e.source).add(e.id);
        eIds.get(e.target).add(e.id);
      }
    }
    return { nbs, eIds };
  }, [nodes, edges]);

  // Auto-fit helper (56px outer margin, 72px bottom-right, max 1.15x)
  const fitToPositions = useCallback((posMap, curSize, animate = true) => {
    if (!nodes.length || !curSize.w || !curSize.h) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of nodes) {
      const p = posMap[n.id];
      if (!p) continue;
      const r = nodeRadius(n.type);
      const halfW = Math.max(r, estimateLabelWidth(middleEllipsis(n.label, 22)) / 2);
      minX = Math.min(minX, p.x - halfW);
      maxX = Math.max(maxX, p.x + halfW);
      minY = Math.min(minY, p.y - r);
      maxY = Math.max(maxY, p.y + r + 40);
    }
    if (!Number.isFinite(minX)) return;
    const availW = Math.max(120, curSize.w - 56 - 72);
    const availH = Math.max(120, curSize.h - 56 - 72);
    const zoom = Math.max(MIN_ZOOM, Math.min(1.15, Math.min(availW / Math.max(80, maxX - minX), availH / Math.max(80, maxY - minY))));
    const next = {
      zoom,
      x: 56 + availW / 2 - ((minX + maxX) / 2) * zoom,
      y: 56 + availH / 2 - ((minY + maxY) / 2) * zoom,
    };
    const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    if (animTimerRef.current) clearTimeout(animTimerRef.current);
    if (animate && !reduced) {
      setIsAnimating(true);
      animTimerRef.current = setTimeout(() => setIsAnimating(false), 340);
    }
    setView(next);
  }, [nodes]);

  // Observe container size (debounced ~120ms for Evidence Bar resize/collapse)
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
      resizeTimerRef.current = setTimeout(() => {
        const next = { w: Math.round(rect.width), h: Math.round(rect.height) };
        setSize(next);
        fitToPositions(basePositions, next, true);
      }, 120);
    });
    ro.observe(el);
    return () => {
      if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
      ro.disconnect();
    };
  }, [basePositions, fitToPositions]);

  // Initial fit on data change
  useEffect(() => {
    if (Object.keys(basePositions).length) fitToPositions(basePositions, size, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basePositions]);

  useEffect(() => () => {
    if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
    if (animTimerRef.current) clearTimeout(animTimerRef.current);
  }, []);

  // Attribute-driven hover/select highlight (dims unrelated to 35%)
  const applyHighlight = useCallback((focusId) => {
    const svg = svgRef.current;
    if (!svg) return;
    const nodeEls = svg.querySelectorAll('[data-node-id]');
    const labelEls = svg.querySelectorAll('[data-label-id]');
    const edgeEls = svg.querySelectorAll('[data-edge-id]');
    if (!focusId || !adjacency.nbs.has(focusId)) {
      nodeEls.forEach((el) => el.setAttribute('data-state', 'default'));
      labelEls.forEach((el) => el.setAttribute('data-state', 'default'));
      edgeEls.forEach((el) => el.setAttribute('data-state', 'default'));
      return;
    }
    const nbs = adjacency.nbs.get(focusId);
    const eIds = adjacency.eIds.get(focusId);
    nodeEls.forEach((el) => {
      const id = el.getAttribute('data-node-id');
      el.setAttribute('data-state', id === focusId ? 'active' : nbs.has(id) ? 'neighbor' : 'dim');
    });
    labelEls.forEach((el) => {
      const id = el.getAttribute('data-label-id');
      el.setAttribute('data-state', id === focusId || nbs.has(id) ? 'active' : 'dim');
    });
    edgeEls.forEach((el) => {
      el.setAttribute('data-state', eIds.has(el.getAttribute('data-edge-id')) ? 'active' : 'dim');
    });
  }, [adjacency]);

  useEffect(() => { applyHighlight(selectedId); }, [selectedId, nodes, edges, applyHighlight]);

  const clearSelection = useCallback(() => {
    if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
    setSelectedId(null);
    setTipId(null);
    applyHighlight(null);
  }, [applyHighlight]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && (selectedId || tipId)) clearSelection(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, tipId, clearSelection]);

  const handleEnter = useCallback((id) => {
    if (selectedId || dragRef.current) return;
    applyHighlight(id);
    if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
    tipTimerRef.current = setTimeout(() => setTipId(id), 200);
  }, [selectedId, applyHighlight]);

  const handleLeave = useCallback(() => {
    if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
    if (selectedId) return;
    applyHighlight(null);
    setTipId(null);
  }, [selectedId, applyHighlight]);

  const handleSelect = useCallback((id) => {
    if (dragRef.current?.moved) return;
    if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
    setSelectedId((prev) => {
      const next = prev === id ? null : id;
      setTipId(next);
      return next;
    });
  }, []);

  const handleNodeKey = useCallback((e, id) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelectedId((prev) => { const next = prev === id ? null : id; setTipId(next); return next; });
    }
  }, []);

  // Pointer drag node or pan background
  const handleNodeDown = useCallback((e, id) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const p = positions[id];
    if (!p) return;
    dragRef.current = { kind: 'node', id, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, moved: false };
    svgRef.current?.setPointerCapture?.(e.pointerId);
  }, [positions]);

  const handleBgDown = (e) => {
    if (e.button !== 0 || e.target.closest?.('[data-node-id]')) return;
    dragRef.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y, moved: false };
    setIsPanning(true);
    svgRef.current?.setPointerCapture?.(e.pointerId);
  };

  const handleMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (Math.hypot(dx, dy) > 4) d.moved = true;
    if (d.kind === 'pan') {
      setView((v) => ({ ...v, x: d.ox + dx, y: d.oy + dy }));
    } else {
      setPositions((prev) => ({
        ...prev,
        [d.id]: { x: d.ox + dx / view.zoom, y: d.oy + dy / view.zoom },
      }));
    }
  };

  const handleUp = () => {
    const d = dragRef.current;
    setIsPanning(false);
    if (d && d.kind === 'pan' && !d.moved) clearSelection();
    setTimeout(() => { dragRef.current = null; }, 0);
  };

  const handleWheel = (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const f = e.deltaY < 0 ? 1.12 : 0.89;
    setView((v) => {
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * f));
      const ratio = z / v.zoom;
      return { zoom: z, x: cx - (cx - v.x) * ratio, y: cy - (cy - v.y) * ratio };
    });
  };

  const stepZoom = (f) => {
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * f));
    const ratio = z / view.zoom;
    const cx = size.w / 2, cy = size.h / 2;
    setIsAnimating(true);
    if (animTimerRef.current) clearTimeout(animTimerRef.current);
    animTimerRef.current = setTimeout(() => setIsAnimating(false), 340);
    setView({ zoom: z, x: cx - (cx - view.x) * ratio, y: cy - (cy - view.y) * ratio });
  };

  if (!nodes.length) {
    return (
      <div ref={rootRef} className="eg-root">
        <div className="eg-empty">
          <svg viewBox="0 0 112 44" width="112" height="44" aria-hidden="true" className="mb-4">
            <line x1="20" y1="22" x2="56" y2="12" className="eg-empty-line" />
            <line x1="56" y1="12" x2="92" y2="28" className="eg-empty-line" />
            <circle cx="20" cy="22" r="8" className="eg-empty-circle" />
            <circle cx="56" cy="12" r="8" className="eg-empty-circle" />
            <circle cx="92" cy="28" r="8" className="eg-empty-circle" />
          </svg>
          <h3 className="title-text text-ink-900">No evidence to map yet</h3>
          <p className="small-text mt-1 max-w-[300px] text-ink-500">
            Add files to this case and their connections will appear here.
          </p>
        </div>
      </div>
    );
  }

  const hasCase = nodes.some((n) => n.type === 'case');
  const hasDoc = nodes.some((n) => n.type === 'document');
  const hasEntity = nodes.some((n) => n.type !== 'case' && n.type !== 'document');
  const kindsCount = [hasCase, hasDoc, hasEntity].filter(Boolean).length;
  const isSingle = nodes.length <= 2 && edges.length <= 1;
  const labelScale = Math.max(11 / 12, Math.min(14 / 12, 1 / view.zoom));

  const tipNode = tipId ? nodeById.get(tipId) : null;
  const tipPos = tipNode && positions[tipNode.id]
    ? { x: positions[tipNode.id].x * view.zoom + view.x, y: positions[tipNode.id].y * view.zoom + view.y }
    : null;
  const inspectable = tipNode?.excerpts?.find((ex) => ex?.source?.includes('#'));

  return (
    <div ref={rootRef} className="eg-root">
      <div className="eg-dots" aria-hidden="true" />
      <svg
        ref={svgRef}
        role="group"
        aria-label={`Evidence graph with ${nodes.length} nodes and ${edges.length} links`}
        viewBox={`0 0 ${size.w} ${size.h}`}
        onPointerDown={handleBgDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        onWheel={handleWheel}
        className={isPanning ? 'eg-svg is-panning' : 'eg-svg'}
      >
        <g transform={`translate(${view.x}, ${view.y}) scale(${view.zoom})`} className={isAnimating ? 'eg-view is-animating' : 'eg-view'}>
          {/* Edges beneath nodes & labels */}
          {edges.map((e) => {
            const a = positions[e.source], b = positions[e.target];
            return a && b ? (
              <path key={e.id} data-edge-id={e.id} data-state="default" d={quadEdgePath(a, b)} className="eg-edge" />
            ) : null;
          })}

          {/* Circle nodes */}
          {nodes.map((n) => positions[n.id] && (
            <NodeCircle
              key={n.id}
              node={n}
              pos={positions[n.id]}
              isSelected={n.id === selectedId}
              onEnter={handleEnter}
              onLeave={handleLeave}
              onDown={handleNodeDown}
              onClick={handleSelect}
              onKey={handleNodeKey}
            />
          ))}

          {/* Label pills centered below nodes (edges never cross text) */}
          {nodes.map((n) => {
            const p = positions[n.id];
            if (!p) return null;
            const text = middleEllipsis(n.label, 22);
            const w = estimateLabelWidth(text);
            const ly = p.y + nodeRadius(n.type) + 18;
            return (
              <g key={`lbl-${n.id}`} data-label-id={n.id} data-state="default" transform={`translate(${p.x}, ${ly}) scale(${labelScale})`} className="eg-label">
                <rect x={-w / 2} y={-11} width={w} height={22} rx={8} className="eg-pill-bg" />
                <text textAnchor="middle" dominantBaseline="central" className="eg-pill-text">{text}</text>
              </g>
            );
          })}
        </g>
      </svg>

      {isSingle && (
        <p className="small-text pointer-events-none absolute right-0 bottom-16 left-0 text-center text-ink-400">
          Add more evidence to see connections.
        </p>
      )}

      {kindsCount >= 2 && (
        <div className="eg-legend" aria-label="Graph legend">
          {hasCase && <span className="eg-legend__item"><span className="eg-dot eg-dot--case" />Case</span>}
          {hasDoc && <span className="eg-legend__item"><span className="eg-dot eg-dot--doc" />Evidence</span>}
          {hasEntity && <span className="eg-legend__item"><span className="eg-dot eg-dot--entity" />Entity</span>}
        </div>
      )}

      {!isSingle && (
        <div className="eg-controls" aria-label="Zoom controls">
          <button type="button" onClick={() => stepZoom(1.25)} disabled={view.zoom >= MAX_ZOOM - 0.01} aria-label="Zoom in" title="Zoom in"><Plus className="h-4 w-4" /></button>
          <button type="button" onClick={() => stepZoom(0.8)} disabled={view.zoom <= MIN_ZOOM + 0.01} aria-label="Zoom out" title="Zoom out"><Minus className="h-4 w-4" /></button>
          <button type="button" onClick={() => fitToPositions(positions, size, true)} aria-label="Reset fit" title="Reset fit">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 4H4v5M15 4h5v5M20 15v5h-5M4 15v5h5" />
            </svg>
          </button>
        </div>
      )}

      {tipNode && tipPos && (
        <div
          role="dialog"
          aria-label={`Details for ${tipNode.label}`}
          style={{
            left: `${Math.round(Math.max(16, Math.min(size.w - 276, tipPos.x + 24)))}px`,
            top: `${Math.round(Math.max(16, Math.min(size.h - 160, tipPos.y - 24)))}px`,
          }}
          className="eg-tooltip"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="label-text text-accent">{tipNode.type}</span>
            {selectedId && (
              <button type="button" onClick={clearSelection} aria-label="Close tooltip" className="rounded-full p-0.5 text-ink-400 hover:text-ink-900 cursor-pointer"><X className="h-3.5 w-3.5" /></button>
            )}
          </div>
          <p className="mono-text mt-1 break-words text-[12px] text-ink-900">{tipNode.label}</p>
          <p className="small-text mt-1.5 text-ink-500 tabular-nums">
            {tipNode.evidenceId ? `${tipNode.evidenceId} · ` : ''}
            {tipNode.fileType ? `${tipNode.fileType.toUpperCase()} · ` : ''}
            {tipNode.degree} {tipNode.degree === 1 ? 'connection' : 'connections'}
          </p>
          {inspectable && onViewInInspector && (
            <button
              type="button"
              onClick={() => onViewInInspector(inspectable.source, inspectable)}
              className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[8px] border border-hairline bg-sunken px-3 text-[12px] font-medium text-ink-900 hover:border-accent hover:bg-accent-soft hover:text-accent cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>View in Inspector</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
