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

const DRAG_THRESHOLD_PX = 5;

function resolveDocIconKind(node) {
  const ft = String(node.fileType || '').toLowerCase();
  const label = String(node.label || '').toLowerCase();
  if (ft === 'image' || /\.(png|jpe?g|webp|gif|svg)$/.test(label)) return 'image';
  if (ft === 'audio' || /\.(mp3|wav|m4a|webm|ogg)$/.test(label)) return 'audio';
  if (label.endsWith('.pdf') || ft === 'pdf') return 'pdf';
  return 'doc';
}

const NodeCircle = memo(function NodeCircle({ node, pos, index, totalCount, isSelected, onEnter, onLeave, onDown, onKey }) {
  const r = nodeRadius(node.type);
  const isCase = node.type === 'case';
  const isDoc = node.type === 'document';
  const cls = isCase ? 'eg-circle--case' : isDoc ? 'eg-circle--document' : 'eg-circle--entity';
  const label = `${node.label} (${node.type})`;
  const docKind = isDoc ? resolveDocIconKind(node) : null;
  const enterDelay = totalCount <= 80 ? `${Math.min(index, 30) * 10}ms` : '0ms';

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
      onKeyDown={(e) => onKey(e, node.id)}
      className={isSelected ? 'eg-node is-selected' : 'eg-node'}
    >
      <title>{label}</title>
      <g className={totalCount <= 80 ? 'eg-node__enter' : undefined} style={totalCount <= 80 ? { '--eg-delay': enterDelay } : undefined}>
        <circle r={r + 10} className="eg-hit" />
        <circle r={r + 7} className="eg-pulse" />
        <circle r={r + 4} className="eg-halo" />
        <circle r={r} className={cls} />
        <path
          d={`M ${-(r * 0.62).toFixed(1)} ${-(r * 0.42).toFixed(1)} A ${(r - 1.5).toFixed(1)} ${(r - 1.5).toFixed(1)} 0 0 1 ${(r * 0.62).toFixed(1)} ${-(r * 0.42).toFixed(1)}`}
          className="eg-inner-hi"
        />
        {isCase && <circle r={6} className="eg-glyph--case" />}
        {isDoc && docKind === 'image' && (
          <g className="eg-glyph--file">
            <rect x="-6" y="-5" width="12" height="10" rx="1.5" />
            <circle cx="-2.5" cy="-1.8" r="1.1" />
            <path d="M -5.2 3.6 L -1.2 -0.2 L 1.6 2.4 L 3.4 0.8 L 5.4 3.6" />
          </g>
        )}
        {isDoc && docKind === 'audio' && (
          <g className="eg-glyph--file">
            <path d="M -5 -2 L -5 2 M -1.8 -4.8 L -1.8 4.8 M 1.6 -3.2 L 1.6 3.2 M 5 -1.6 L 5 1.6" />
          </g>
        )}
        {isDoc && docKind === 'pdf' && (
          <g className="eg-glyph--file">
            <path d="M -4.5 -6 L 1.5 -6 L 5 -2.5 L 5 6 L -4.5 6 Z" />
            <path d="M 1.5 -6 L 1.5 -2.5 L 5 -2.5" />
            <path d="M -2.2 1.2 L 2.4 1.2 M -2.2 3.4 L 1.2 3.4" />
          </g>
        )}
        {isDoc && docKind === 'doc' && (
          <g className="eg-glyph--file">
            <path d="M -4.5 -6 L 1.5 -6 L 5 -2.5 L 5 6 L -4.5 6 Z" />
            <path d="M 1.5 -6 L 1.5 -2.5 L 5 -2.5" />
          </g>
        )}
      </g>
    </g>
  );
});

export default function EvidenceGraph({ nodes = [], edges = [], onViewInInspector }) {
  const rootRef = useRef(null);
  const svgRef = useRef(null);
  const dragRef = useRef(null);
  const positionsRef = useRef({});
  const viewRef = useRef({ x: 0, y: 0, zoom: 1 });
  const dialogRef = useRef(null);
  const lastFocusedNodeIdRef = useRef(null);
  const openedByUserRef = useRef(false);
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

  useEffect(() => { positionsRef.current = positions; }, [positions]);
  useEffect(() => { viewRef.current = view; }, [view]);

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
        const resizing = Boolean(document.querySelector('[data-resizing="true"]'));
        setSize(next);
        fitToPositions(basePositions, next, !resizing);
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

  const clearSelection = useCallback((restoreFocus = false) => {
    if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
    const prevNodeId = lastFocusedNodeIdRef.current;
    openedByUserRef.current = false;
    setSelectedId(null);
    setTipId(null);
    applyHighlight(null);
    if (restoreFocus && prevNodeId) {
      requestAnimationFrame(() => {
        const el = svgRef.current?.querySelector(`[data-node-id="${CSS.escape ? CSS.escape(prevNodeId) : prevNodeId}"]`);
        el?.focus?.({ preventScroll: true });
      });
    }
    lastFocusedNodeIdRef.current = null;
  }, [applyHighlight]);

  // Capture-phase Escape closes the node inspector before the parent modal closes
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && (selectedId || tipId)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        clearSelection(Boolean(selectedId));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [selectedId, tipId, clearSelection]);

  // Move focus into inspector dialog when a node is explicitly selected
  useEffect(() => {
    if (selectedId && openedByUserRef.current && dialogRef.current) {
      const target = dialogRef.current.querySelector('[data-inspector-focus]') || dialogRef.current;
      requestAnimationFrame(() => target?.focus?.({ preventScroll: true }));
    }
  }, [selectedId]);

  const selectNode = useCallback((id) => {
    if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
    const strId = String(id);
    setSelectedId((prev) => {
      const next = prev === strId ? null : strId;
      if (next) {
        lastFocusedNodeIdRef.current = next;
        openedByUserRef.current = true;
      } else {
        openedByUserRef.current = false;
        lastFocusedNodeIdRef.current = null;
      }
      setTipId(next);
      return next;
    });
  }, []);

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

  const handleNodeKey = useCallback((e, id) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      selectNode(id);
    }
  }, [selectNode]);

  // Pointer model: single source of truth for click vs drag vs pan (never rely on native click)
  const handleNodeDown = useCallback((e, id) => {
    if (e.button !== 0 && e.pointerType !== 'touch') return;
    e.stopPropagation();
    const p = positionsRef.current[id];
    if (!p) return;
    dragRef.current = {
      kind: 'node',
      id: String(id),
      sx: e.clientX,
      sy: e.clientY,
      ox: p.x,
      oy: p.y,
      moved: false,
      pointerId: e.pointerId,
    };
    try {
      svgRef.current?.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }
  }, []);

  const handleBgDown = (e) => {
    if (e.button !== 0 && e.pointerType !== 'touch') return;
    if (e.target !== svgRef.current && e.target?.dataset?.bg !== 'true') return;
    const v = viewRef.current;
    dragRef.current = {
      kind: 'pan',
      sx: e.clientX,
      sy: e.clientY,
      ox: v.x,
      oy: v.y,
      moved: false,
      pointerId: e.pointerId,
    };
    setIsPanning(true);
    try {
      svgRef.current?.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }
  };

  const handleMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) d.moved = true;
    if (!d.moved) return;
    if (d.kind === 'pan') {
      setView((v) => ({ ...v, x: d.ox + dx, y: d.oy + dy }));
    } else {
      const zoom = viewRef.current.zoom || 1;
      setPositions((prev) => ({
        ...prev,
        [d.id]: { x: d.ox + dx / zoom, y: d.oy + dy / zoom },
      }));
    }
  };

  const handleUp = (e) => {
    const d = dragRef.current;
    dragRef.current = null;
    setIsPanning(false);
    if (d?.pointerId != null) {
      try {
        if (svgRef.current?.hasPointerCapture?.(d.pointerId)) {
          svgRef.current.releasePointerCapture(d.pointerId);
        }
      } catch {
        // Ignore capture release errors
      }
    }
    if (!d) return;
    if (e?.type === 'pointercancel') return;
    if (d.kind === 'node' && !d.moved) {
      e?.stopPropagation?.();
      selectNode(d.id);
    } else if (d.kind === 'pan' && !d.moved) {
      clearSelection(false);
    }
  };

  const handleLostCapture = (e) => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      dragRef.current = null;
      setIsPanning(false);
    }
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
        onLostPointerCapture={handleLostCapture}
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
          {nodes.map((n, idx) => positions[n.id] && (
            <NodeCircle
              key={n.id}
              node={n}
              pos={positions[n.id]}
              index={idx}
              totalCount={nodes.length}
              isSelected={n.id === selectedId}
              onEnter={handleEnter}
              onLeave={handleLeave}
              onDown={handleNodeDown}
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
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-label={`Details for ${tipNode.label}`}
          style={{
            left: `${Math.round(Math.max(16, Math.min(size.w - 284, tipPos.x + 24)))}px`,
            top: `${Math.round(Math.max(16, Math.min(size.h - 210, tipPos.y - 24)))}px`,
          }}
          className="eg-tooltip outline-none"
        >
          <div key={tipNode.id} className="eg-tooltip__body">
            <div className="flex items-start justify-between gap-2">
              <span className="label-text pt-1 text-accent">{tipNode.type}</span>
              {selectedId && (
                <button
                  type="button"
                  data-inspector-focus
                  onClick={() => clearSelection(true)}
                  aria-label="Close inspector"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-400 transition-colors hover:bg-[var(--bg-hover)] hover:text-ink-900 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <p className="mono-text mt-1 break-words text-[13px] font-semibold leading-[19px] text-ink-900">
              {tipNode.label}
            </p>
            <dl className="eg-meta mt-3">
              {tipNode.evidenceId && (
                <div className="eg-meta__row">
                  <dt>Exhibit ID</dt>
                  <dd>{tipNode.evidenceId}</dd>
                </div>
              )}
              {tipNode.fileType && (
                <div className="eg-meta__row">
                  <dt>Type</dt>
                  <dd>{tipNode.fileType.toUpperCase()}</dd>
                </div>
              )}
              <div className="eg-meta__row">
                <dt>Links</dt>
                <dd>{tipNode.degree}</dd>
              </div>
            </dl>
            {inspectable && onViewInInspector && (
              <button
                type="button"
                onClick={() => onViewInInspector(inspectable.source, inspectable)}
                className="eg-inspector-btn mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[var(--r-sm)] border border-hairline bg-sunken px-3 text-[12.5px] font-medium text-ink-900 hover:border-accent hover:bg-accent-soft hover:text-accent cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>View in Inspector</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
