/**
 * Deterministic force-directed layout (zero Math.random()).
 * Seeds positions by node-type cluster around a soft radial ring and runs
 * ~140 synchronous iterations so nodes settle cleanly on first paint.
 */

function hashString(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const CLUSTER_ANGLES = {
  case: 0,
  document: -Math.PI * 0.82,
  person: -Math.PI * 0.35,
  location: Math.PI * 0.08,
  event: Math.PI * 0.48,
  reference: Math.PI * 0.85,
  message: -Math.PI * 0.62,
};

/**
 * Computes deterministic { [nodeId]: { x, y } } coordinates inside (width × height).
 *
 * @param {Array<{id: string, type: string, degree?: number}>} nodes
 * @param {Array<{source: string, target: string, label?: string}>} edges
 * @param {number} width
 * @param {number} height
 * @returns {Record<string, {x: number, y: number}>}
 */
export function computeGraphLayout(nodes = [], edges = [], width = 1040, height = 660) {
  if (!nodes.length) return {};

  const cx = width / 2;
  const cy = height / 2;
  const padX = Math.min(115, width * 0.14);
  const padY = Math.min(64, height * 0.12);

  // Group nodes by type so seeded angles fan evenly within each cluster
  const grouped = new Map();
  for (const node of nodes) {
    if (!grouped.has(node.type)) grouped.set(node.type, []);
    grouped.get(node.type).push(node);
  }

  const state = nodes.map((node) => {
    const group = grouped.get(node.type);
    const idx = group.indexOf(node);
    const count = group.length || 1;
    const h = hashString(node.id);
    const jitterAngle = ((h % 1000) / 1000 - 0.5) * 0.32;
    const baseAngle = CLUSTER_ANGLES[node.type] ?? 0;
    const fan = count > 1 ? ((idx / (count - 1)) - 0.5) * 0.88 : 0;

    if (node.type === 'case') {
      return { id: node.id, x: cx, y: cy, vx: 0, vy: 0, pinned: false };
    }

    const radiusBase =
      node.type === 'document'
        ? Math.min(width, height) * 0.2
        : node.type === 'message'
          ? Math.min(width, height) * 0.28
          : Math.min(width, height) * 0.36;

    const radiusJitter = ((h % 200) / 200 - 0.5) * 48;
    const r = radiusBase + radiusJitter;
    const angle = baseAngle + fan + jitterAngle;

    return {
      id: node.id,
      x: cx + Math.cos(angle) * r * 1.25,
      y: cy + Math.sin(angle) * r * 0.85,
      vx: 0,
      vy: 0,
      pinned: false,
    };
  });

  const byId = new Map(state.map((s) => [s.id, s]));
  const iterations = 140;
  const repulsionX = 11500;
  const repulsionY = 8200;

  for (let step = 0; step < iterations; step += 1) {
    const cooling = 1 - step / (iterations + 20);

    // Node-node repulsion (elliptical to respect pill aspect ratio)
    for (let i = 0; i < state.length; i += 1) {
      const a = state[i];
      for (let j = i + 1; j < state.length; j += 1) {
        const b = state[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < 1) {
          dx = (i % 2 === 0 ? 1 : -1) * 1.5;
          dy = (j % 2 === 0 ? 1 : -1) * 1.5;
        }
        const invDist = 1 / Math.sqrt(Math.max(distSq, 64));
        const fx = dx * invDist * (repulsionX / Math.max(distSq, 260));
        const fy = dy * invDist * (repulsionY / Math.max(distSq, 260));

        // Extra horizontal pill separation when very close vertically
        const overlapBoost = Math.abs(dy) < 42 && Math.abs(dx) < 155 ? 2.4 : 1;
        a.vx += fx * overlapBoost;
        a.vy += fy * overlapBoost;
        b.vx -= fx * overlapBoost;
        b.vy -= fy * overlapBoost;
      }
    }

    // Edge spring attraction
    for (const edge of edges) {
      const s = byId.get(edge.source);
      const t = byId.get(edge.target);
      if (!s || !t) continue;
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const restLen =
        edge.label === 'contains'
          ? 155
          : edge.label === 'co-occurs'
            ? 145
            : 130;
      const k = edge.label === 'co-occurs' ? 0.015 : 0.032;
      const force = (dist - restLen) * k;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      s.vx += fx;
      s.vy += fy;
      t.vx -= fx;
      t.vy -= fy;
    }

    // Center gravity, damping, and clamping
    for (const p of state) {
      p.vx += (cx - p.x) * 0.012;
      p.vy += (cy - p.y) * 0.016;

      p.vx *= 0.82;
      p.vy *= 0.82;

      const maxStep = 24 * cooling;
      const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy) || 1;
      const factor = speed > maxStep ? maxStep / speed : 1;

      p.x += p.vx * factor;
      p.y += p.vy * factor;

      p.x = Math.max(padX, Math.min(width - padX, p.x));
      p.y = Math.max(padY, Math.min(height - padY, p.y));
    }
  }

  const result = {};
  for (const p of state) {
    result[p.id] = { x: Math.round(p.x), y: Math.round(p.y) };
  }
  return result;
}
