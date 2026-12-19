import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  X,
  Search,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
  FileText,
  ExternalLink,
  Network,
} from 'lucide-react';
import clsx from 'clsx';
import { buildCaseGraph, NODE_TYPE_META } from '../../lib/graphBuilder.js';
import { computeGraphLayout } from '../../lib/graphLayout.js';

const WORLD_W = 1120;
const WORLD_H = 680;

const FILTER_OPTIONS = [
  { id: 'all', label: 'All', dot: null },
  { id: 'person', label: 'People', dot: NODE_TYPE_META.person.dot },
  { id: 'location', label: 'Locations', dot: NODE_TYPE_META.location.dot },
  { id: 'event', label: 'Events', dot: NODE_TYPE_META.event.dot },
  { id: 'document', label: 'Documents', dot: NODE_TYPE_META.document.dot },
  { id: 'message', label: 'Messages', dot: NODE_TYPE_META.message.dot },
  { id: 'reference', label: 'References', dot: NODE_TYPE_META.reference.dot },
];

const LEGEND_TYPES = ['person', 'location', 'event', 'document', 'message', 'reference'];

function estimateNodeWidth(node) {
  const len = (node.displayLabel || node.label || '').length;
  return Math.max(92, Math.min(220, len * 6.9 + 34));
}

function renderHighlightedText(text, term) {
  if (!text || !term || term.length < 2) return text;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${escaped})`, 'gi');
  const parts = String(text).split(re);
  if (parts.length <= 1) return text;
  const lower = term.toLowerCase();
  return parts.map((part, idx) =>
    part.toLowerCase() === lower ? (
      <mark
        key={idx}
        className="rounded-[2px] bg-[#FEF3C7] px-0.5 text-ink-900"
      >
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
}

export default function EvidenceGraphModal({
  isOpen,
  activeCase,
  onClose,
  onViewInInspector,
}) {
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [hoveredNodeId, setHoveredNodeId] = useState(null);

  const [positions, setPositions] = useState({});
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);

  const svgRef = useRef(null);
  const dragStateRef = useRef(null);
  const lastCaseIdRef = useRef(null);

  // Build strictly case-isolated graph
  const graph = useMemo(
    () => (isOpen ? buildCaseGraph(activeCase) : { nodes: [], edges: [], stats: { totalNodes: 0, totalEdges: 0, byType: {} } }),
    [isOpen, activeCase],
  );

  // Recompute deterministic layout whenever active case or node structure changes
  const graphSignature = useMemo(
    () => graph.nodes.map((n) => n.id).sort().join('|'),
    [graph.nodes],
  );

  const resetLayoutAndView = useCallback(() => {
    const nextPos = computeGraphLayout(graph.nodes, graph.edges, WORLD_W, WORLD_H);
    setPositions(nextPos);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [graph.nodes, graph.edges]);

  const fitToScreen = useCallback(() => {
    const svg = svgRef.current;
    const nodeIds = Object.keys(positions);
    if (!svg || !nodeIds.length) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of graph.nodes) {
      const p = positions[n.id];
      if (!p) continue;
      const hw = estimateNodeWidth(n) / 2 + 24;
      minX = Math.min(minX, p.x - hw);
      maxX = Math.max(maxX, p.x + hw);
      minY = Math.min(minY, p.y - 36);
      maxY = Math.max(maxY, p.y + 36);
    }
    const contentW = Math.max(100, maxX - minX);
    const contentH = Math.max(100, maxY - minY);
    const nextZoom = Math.min(
      1.35,
      Math.max(0.42, Math.min(rect.width / contentW, rect.height / contentH) * 0.88),
    );
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    setZoom(nextZoom);
    setPan({
      x: rect.width / 2 - midX * nextZoom,
      y: rect.height / 2 - midY * nextZoom,
    });
  }, [graph.nodes, positions]);

  useEffect(() => {
    if (!isOpen) return;
    const nextPos = computeGraphLayout(graph.nodes, graph.edges, WORLD_W, WORLD_H);
    setPositions(nextPos);
    if (lastCaseIdRef.current !== activeCase?.id) {
      lastCaseIdRef.current = activeCase?.id || null;
      setSelectedNodeId(null);
      setHoveredNodeId(null);
      setTypeFilter('all');
      setSearchQuery('');
    }
    // Center nicely once container measures
    const raf = requestAnimationFrame(() => {
      const svg = svgRef.current;
      if (!svg || !graph.nodes.length) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const fitZ = Math.min(1.08, Math.max(0.55, Math.min(rect.width / WORLD_W, rect.height / WORLD_H) * 0.96));
      setZoom(fitZ);
      setPan({
        x: (rect.width - WORLD_W * fitZ) / 2,
        y: (rect.height - WORLD_H * fitZ) / 2,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen, activeCase?.id, graphSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close with Escape
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const nodeById = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  const visibleNodeIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = new Set();
    for (const node of graph.nodes) {
      const passType = typeFilter === 'all' || node.type === typeFilter || node.type === 'case';
      const passSearch = !q || node.label.toLowerCase().includes(q) || node.type.toLowerCase().includes(q);
      if (passType && passSearch) {
        matched.add(node.id);
      }
    }
    return matched;
  }, [graph.nodes, typeFilter, searchQuery]);

  const visibleNodes = useMemo(
    () => graph.nodes.filter((n) => visibleNodeIds.has(n.id)),
    [graph.nodes, visibleNodeIds],
  );

  const visibleEdges = useMemo(
    () => graph.edges.filter((e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)),
    [graph.edges, visibleNodeIds],
  );

  // Active focus node: hover takes priority, otherwise selected
  const focusId = hoveredNodeId && visibleNodeIds.has(hoveredNodeId)
    ? hoveredNodeId
    : selectedNodeId && visibleNodeIds.has(selectedNodeId)
      ? selectedNodeId
      : null;

  const focusNeighbors = useMemo(() => {
    if (!focusId) return null;
    const set = new Set([focusId]);
    for (const edge of visibleEdges) {
      if (edge.source === focusId) set.add(edge.target);
      if (edge.target === focusId) set.add(edge.source);
    }
    return set;
  }, [focusId, visibleEdges]);

  const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) || null : null;

  const groupedNeighbors = useMemo(() => {
    if (!selectedNode) return [];
    const groups = new Map();
    for (const nId of selectedNode.neighbors || []) {
      const nb = nodeById.get(nId);
      if (!nb) continue;
      if (!groups.has(nb.type)) groups.set(nb.type, []);
      groups.get(nb.type).push(nb);
    }
    return Array.from(groups.entries()).map(([type, items]) => ({
      type,
      meta: NODE_TYPE_META[type] || NODE_TYPE_META.reference,
      items: items.sort((a, b) => a.label.localeCompare(b.label)),
    }));
  }, [selectedNode, nodeById]);

  const centerOnNode = useCallback(
    (nodeId) => {
      setSelectedNodeId(nodeId);
      setTypeFilter('all');
      setSearchQuery('');
      const svg = svgRef.current;
      const p = positions[nodeId];
      if (!svg || !p) return;
      const rect = svg.getBoundingClientRect();
      setPan({
        x: rect.width / 2 - p.x * zoom,
        y: rect.height / 2 - p.y * zoom,
      });
    },
    [positions, zoom],
  );

  // Pointer handlers for canvas panning & node dragging
  const handleCanvasPointerDown = (e) => {
    if (e.button !== 0) return;
    if (e.target.closest?.('[data-graph-node="true"]')) return;
    dragStateRef.current = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      originPanX: pan.x,
      originPanY: pan.y,
      moved: false,
    };
    setIsPanning(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleNodePointerDown = (e, nodeId) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const pos = positions[nodeId];
    if (!pos) return;
    dragStateRef.current = {
      kind: 'node',
      nodeId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pos.x,
      originY: pos.y,
      moved: false,
    };
    svgRef.current?.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 4) {
      drag.moved = true;
    }

    if (drag.kind === 'pan') {
      setPan({ x: drag.originPanX + dx, y: drag.originPanY + dy });
    } else if (drag.kind === 'node') {
      setPositions((prev) => ({
        ...prev,
        [drag.nodeId]: {
          x: drag.originX + dx / zoom,
          y: drag.originY + dy / zoom,
        },
      }));
    }
  };

  const handlePointerUp = () => {
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    setIsPanning(false);
    if (!drag) return;

    if (!drag.moved) {
      if (drag.kind === 'node') {
        setSelectedNodeId((prev) => (prev === drag.nodeId ? null : drag.nodeId));
      } else if (drag.kind === 'pan') {
        setSelectedNodeId(null);
      }
    }
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const cursorX = e.clientX - rect.left;
    const cursorY = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.min(2.4, Math.max(0.35, zoom * factor));
    const ratio = nextZoom / zoom;
    setPan({
      x: cursorX - (cursorX - pan.x) * ratio,
      y: cursorY - (cursorY - pan.y) * ratio,
    });
    setZoom(nextZoom);
  };

  const adjustZoom = (factor) => {
    const svg = svgRef.current;
    const nextZoom = Math.min(2.4, Math.max(0.35, zoom * factor));
    if (!svg) {
      setZoom(nextZoom);
      return;
    }
    const rect = svg.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const ratio = nextZoom / zoom;
    setPan({
      x: cx - (cx - pan.x) * ratio,
      y: cy - (cy - pan.y) * ratio,
    });
    setZoom(nextZoom);
  };

  if (!isOpen) return null;

  const isEmpty = graph.nodes.length === 0;
  const fileByName = new Map((activeCase?.files || []).map((f) => [f.name, f]));

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-2 sm:p-4 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Evidence Relationship Graph"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-[#14171F]/28"
      />

      <div
        style={{
          boxShadow: '0 8px 30px rgba(20,23,31,.12), 0 1px 2px rgba(20,23,31,.05)',
        }}
        className="animate-rise-in relative z-10 flex h-full w-full flex-col overflow-hidden rounded-2xl border border-hairline bg-canvas"
      >
        {/* Top Control Bar */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-surface px-4 py-2.5">
          {/* Left: Title + Case Badge + Live Stats */}
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-accent-soft text-accent">
              <Network className="h-4 w-4" />
            </div>
            <h2 className="truncate font-serif text-[17px] font-semibold leading-[22px] tracking-[-0.01em] text-ink-900">
              Evidence Relationship Graph
            </h2>
            {activeCase && (
              <span className="hidden rounded-full border border-hairline bg-sunken px-2 py-0.5 font-mono text-[11px] font-medium text-ink-700 xl:inline-block truncate max-w-[200px]">
                {activeCase.title}
              </span>
            )}
            <span className="shrink-0 font-mono text-[11px] text-ink-500 tabular-nums">
              {visibleNodes.length} {visibleNodes.length === 1 ? 'node' : 'nodes'} ·{' '}
              {visibleEdges.length} {visibleEdges.length === 1 ? 'link' : 'links'}
            </span>
          </div>

          {/* Right: Zoom Controls + Close */}
          <div className="flex shrink-0 items-center gap-1">
            <div className="flex items-center rounded-[8px] border border-hairline bg-sunken p-0.5">
              <button
                type="button"
                onClick={() => adjustZoom(0.84)}
                aria-label="Zoom out"
                title="Zoom out"
                className="flex h-6 w-6 items-center justify-center rounded-[6px] text-ink-700 hover:bg-surface cursor-pointer"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[44px] text-center font-mono text-[11px] text-ink-700 tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => adjustZoom(1.18)}
                aria-label="Zoom in"
                title="Zoom in"
                className="flex h-6 w-6 items-center justify-center rounded-[6px] text-ink-700 hover:bg-surface cursor-pointer"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={fitToScreen}
              aria-label="Fit graph to screen"
              title="Fit to screen"
              className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-hairline bg-surface text-ink-700 hover:bg-sunken cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={resetLayoutAndView}
              aria-label="Reset layout"
              title="Reset layout"
              className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-hairline bg-surface text-ink-700 hover:bg-sunken cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Evidence Relationship Graph"
              title="Close (Esc)"
              className="ml-1 flex h-7 w-7 items-center justify-center rounded-[8px] text-ink-500 hover:bg-sunken hover:text-ink-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Filter Pills + Search Row */}
          <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-hairline/70 pt-2">
            <div
              role="group"
              aria-label="Filter node types"
              className="no-scrollbar flex items-center gap-1 overflow-x-auto"
            >
              {FILTER_OPTIONS.map((opt) => {
                const active = typeFilter === opt.id;
                const count =
                  opt.id === 'all' ? graph.stats.totalNodes : graph.stats.byType[opt.id] || 0;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTypeFilter(opt.id)}
                    className={clsx(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors cursor-pointer',
                      active
                        ? 'border-ink-900/20 bg-surface text-ink-900'
                        : 'border-transparent text-ink-500 hover:bg-sunken hover:text-ink-900',
                    )}
                  >
                    {opt.dot && (
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: opt.dot }}
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                      />
                    )}
                    <span>{opt.label}</span>
                    {count > 0 && (
                      <span className="font-mono text-[10px] text-ink-400 tabular-nums">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-[220px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search nodes…"
                aria-label="Search graph nodes"
                className="h-7 w-full rounded-[8px] border border-hairline bg-canvas pl-8 pr-6 text-[12px] text-ink-900 placeholder:text-ink-400 outline-none focus:border-accent"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear node search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-400 hover:text-ink-900 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Body: Interactive SVG Canvas + Right Details Drawer */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Canvas Area */}
          <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-canvas">
            {isEmpty ? (
              <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-sunken text-ink-500">
                  <Network className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-serif text-[22px] font-semibold text-ink-900">
                  No evidence graph yet
                </h3>
                <p className="mt-2 max-w-[380px] text-[13.5px] leading-[21px] text-ink-500">
                  Upload evidence files and ask verified questions inside{' '}
                  <span className="font-medium text-ink-900">{activeCase?.title || 'this case'}</span>{' '}
                  to map people, locations, events, documents, and findings automatically.
                </p>
              </div>
            ) : (
              <>
                <svg
                  ref={svgRef}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onWheel={handleWheel}
                  className={clsx(
                    'block h-full w-full touch-none select-none',
                    isPanning ? 'cursor-grabbing' : 'cursor-grab',
                  )}
                >
                  <defs>
                    <pattern
                      id="fq-dot-grid"
                      width="24"
                      height="24"
                      patternUnits="userSpaceOnUse"
                    >
                      <circle cx="1" cy="1" r="1" fill="#E0DDD5" />
                    </pattern>
                    <marker
                      id="fq-arrow"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5"
                      markerHeight="5"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#C4C0B5" />
                    </marker>
                    <marker
                      id="fq-arrow-active"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5"
                      markerHeight="5"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#2F3FBF" />
                    </marker>
                  </defs>

                  {/* Subtle Dot Grid Background */}
                  <rect width="100%" height="100%" fill="url(#fq-dot-grid)" />

                  <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                    {/* Edges */}
                    {visibleEdges.map((edge) => {
                      const sPos = positions[edge.source];
                      const tPos = positions[edge.target];
                      if (!sPos || !tPos) return null;

                      const isFocused =
                        focusId && (edge.source === focusId || edge.target === focusId);
                      const dimmed = focusId && !isFocused;
                      const mx = (sPos.x + tPos.x) / 2;
                      const my = (sPos.y + tPos.y) / 2;

                      return (
                        <g
                          key={edge.id}
                          style={{
                            opacity: dimmed ? 0.14 : isFocused ? 0.95 : 0.72,
                            transition: 'opacity 150ms ease',
                          }}
                        >
                          <line
                            x1={sPos.x}
                            y1={sPos.y}
                            x2={tPos.x}
                            y2={tPos.y}
                            stroke={isFocused ? '#2F3FBF' : '#D5D2C9'}
                            strokeWidth={isFocused ? 1.6 : 1}
                            strokeDasharray={edge.label === 'co-occurs' ? '4 3' : undefined}
                            markerEnd={
                              edge.label !== 'co-occurs'
                                ? isFocused
                                  ? 'url(#fq-arrow-active)'
                                  : 'url(#fq-arrow)'
                                : undefined
                            }
                          />
                          {isFocused && (
                            <g transform={`translate(${mx}, ${my})`}>
                              <rect
                                x={-26}
                                y={-8}
                                width={52}
                                height={16}
                                rx={8}
                                fill="#FFFFFF"
                                stroke="#E7E5DF"
                                strokeWidth={1}
                              />
                              <text
                                textAnchor="middle"
                                dominantBaseline="central"
                                fill="#3A3F4B"
                                fontSize="9.5"
                                fontFamily="JetBrains Mono Variable, monospace"
                              >
                                {edge.label}
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}

                    {/* Nodes */}
                    {visibleNodes.map((node) => {
                      const pos = positions[node.id];
                      if (!pos) return null;
                      const meta = NODE_TYPE_META[node.type] || NODE_TYPE_META.reference;
                      const w = estimateNodeWidth(node);
                      const h = node.type === 'case' ? 36 : 30;
                      const isSelected = node.id === selectedNodeId;
                      const isHovered = node.id === hoveredNodeId;
                      const dimmed = focusNeighbors && !focusNeighbors.has(node.id);

                      return (
                        <g
                          key={node.id}
                          data-graph-node="true"
                          transform={`translate(${pos.x}, ${pos.y})`}
                          onPointerDown={(e) => handleNodePointerDown(e, node.id)}
                          onMouseEnter={() => setHoveredNodeId(node.id)}
                          onMouseLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
                          style={{
                            opacity: dimmed ? 0.18 : 1,
                            transition: 'opacity 150ms ease',
                            cursor: 'pointer',
                          }}
                        >
                          <title>{`${meta.label}: ${node.label} (${node.degree} connections)`}</title>
                          <rect
                            x={-w / 2}
                            y={-h / 2}
                            width={w}
                            height={h}
                            rx={node.type === 'document' ? 8 : h / 2}
                            fill={meta.fill}
                            stroke={isSelected || isHovered ? meta.stroke : meta.stroke}
                            strokeOpacity={isSelected || isHovered ? 1 : node.type === 'document' ? 0.65 : 0.45}
                            strokeWidth={isSelected ? 2 : isHovered ? 1.6 : 1}
                          />
                          <circle
                            cx={-w / 2 + 12}
                            cy={0}
                            r={3.5}
                            fill={node.type === 'case' ? '#FBFAF8' : meta.dot}
                          />
                          <text
                            x={-w / 2 + 21}
                            y={0}
                            dominantBaseline="central"
                            fill={meta.text}
                            fontSize="11.5"
                            fontWeight={node.type === 'document' || node.type === 'case' ? '600' : '500'}
                            fontFamily={
                              node.type === 'event' || node.type === 'reference'
                                ? 'JetBrains Mono Variable, monospace'
                                : 'Inter Variable, sans-serif'
                            }
                          >
                            {node.displayLabel}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </svg>

                {/* Legend Bar */}
                <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border border-hairline bg-surface/95 px-3 py-1.5 text-[11px] text-ink-700">
                  {LEGEND_TYPES.map((t) => {
                    const meta = NODE_TYPE_META[t];
                    return (
                      <span key={t} className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: meta.dot }}
                          className="h-2 w-2 rounded-full"
                        />
                        <span>{meta.plural}</span>
                      </span>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Right Node Details & Related Excerpts Side Drawer */}
          <aside
            aria-label="Node details"
            className="hidden h-full w-[340px] shrink-0 flex-col border-l border-hairline bg-surface md:flex"
          >
            {!selectedNode ? (
              <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                <Network className="h-6 w-6 text-ink-400" />
                <p className="mt-3 text-[13px] leading-[20px] text-ink-500">
                  Click any node to inspect related documents and verbatim excerpts
                </p>
              </div>
            ) : (
              <div className="flex h-full min-h-0 flex-col">
                {/* Node Header */}
                <div className="shrink-0 border-b border-hairline px-4 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={clsx(
                        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide',
                        (NODE_TYPE_META[selectedNode.type] || NODE_TYPE_META.reference).badgeBg,
                        (NODE_TYPE_META[selectedNode.type] || NODE_TYPE_META.reference).badgeText,
                        (NODE_TYPE_META[selectedNode.type] || NODE_TYPE_META.reference).badgeBorder,
                      )}
                    >
                      {(NODE_TYPE_META[selectedNode.type] || NODE_TYPE_META.reference).label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedNodeId(null)}
                      aria-label="Clear node selection"
                      className="rounded p-0.5 text-ink-400 hover:bg-sunken hover:text-ink-900 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <h3 className="mt-2 break-words font-serif text-[18px] font-semibold leading-[24px] text-ink-900">
                    {selectedNode.label}
                  </h3>
                  <p className="mt-1 text-[12px] text-ink-500 tabular-nums">
                    Connected to {selectedNode.degree}{' '}
                    {selectedNode.degree === 1 ? 'item' : 'items'}
                  </p>
                </div>

                {/* Scrollable Node Details */}
                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-5">
                  {/* Connected Nodes Grouped by Type */}
                  {groupedNeighbors.length > 0 && (
                    <section>
                      <div className="eyebrow mb-2">Connected nodes</div>
                      <div className="space-y-2.5">
                        {groupedNeighbors.map((group) => (
                          <div key={group.type}>
                            <div className="mb-1 text-[11px] font-medium text-ink-500">
                              {group.meta.plural}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {group.items.map((nb) => (
                                <button
                                  key={nb.id}
                                  type="button"
                                  onClick={() => centerOnNode(nb.id)}
                                  className={clsx(
                                    'max-w-full truncate rounded-full border px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80 cursor-pointer',
                                    group.meta.badgeBg,
                                    group.meta.badgeText,
                                    group.meta.badgeBorder,
                                  )}
                                >
                                  {nb.displayLabel}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Related Documents */}
                  {selectedNode.documents?.length > 0 && (
                    <section>
                      <div className="eyebrow mb-2">Related documents</div>
                      <ul className="space-y-1.5">
                        {selectedNode.documents.map((docName) => {
                          const docMeta = fileByName.get(docName);
                          return (
                            <li
                              key={docName}
                              className="flex items-center justify-between gap-2 rounded-[8px] border border-hairline bg-sunken/70 px-2.5 py-1.5"
                            >
                              <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-ink-900">
                                <FileText className="h-3.5 w-3.5 shrink-0 text-ink-500" />
                                <span className="truncate font-mono">{docName}</span>
                              </span>
                              {docMeta?.type && (
                                <span className="shrink-0 rounded-[4px] bg-surface px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-ink-500 border border-hairline">
                                  {docMeta.type}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}

                  {/* Verbatim Excerpts & Findings */}
                  {selectedNode.excerpts?.length > 0 && (
                    <section>
                      <div className="eyebrow mb-2">Verbatim excerpts</div>
                      <div className="space-y-2.5">
                        {selectedNode.excerpts.map((ex, idx) => (
                          <div
                            key={`${ex.source}-${idx}`}
                            className="rounded-[10px] border border-hairline bg-sunken/70 p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-mono text-[10.5px] font-semibold text-accent">
                                {ex.source}
                              </span>
                              {ex.source.includes('#') && onViewInInspector && (
                                <button
                                  type="button"
                                  onClick={() => onViewInInspector(ex.source, ex)}
                                  className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-ink-700 hover:text-accent cursor-pointer"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  <span>View in Inspector</span>
                                </button>
                              )}
                            </div>
                            {ex.text && (
                              <pre className="mt-1.5 m-0 whitespace-pre-wrap break-words font-mono text-[11px] leading-[17px] text-ink-700">
                                {renderHighlightedText(
                                  ex.text,
                                  selectedNode.type === 'message' ? '' : selectedNode.label,
                                )}
                              </pre>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
