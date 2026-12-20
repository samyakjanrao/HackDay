/**
 * Deterministic, spacious force-directed node-link layout (zero Math.random()).
 * Runs synchronously to settle (~340 ticks), then freezes.
 */

export function nodeRadius(type) {
  if (type === 'case') return 26;
  if (type === 'document') return 18;
  return 11;
}

export function middleEllipsis(name = '', maxChars = 22) {
  const str = String(name || '');
  if (str.length <= maxChars) return str;
  const dot = str.lastIndexOf('.');
  const hasExt = dot > 0 && str.length - dot <= 8;
  const ext = hasExt ? str.slice(dot) : '';
  const stem = hasExt ? str.slice(0, dot) : str;
  const keep = Math.max(4, maxChars - ext.length - 1);
  const head = Math.ceil(keep * 0.58);
  const tail = Math.max(2, keep - head);
  return `${stem.slice(0, head)}…${stem.slice(stem.length - tail)}${ext}`;
}

export function estimateLabelWidth(text = '') {
  return Math.max(48, Math.round(String(text).length * 7.2 + 16));
}

export function computeForceLayout(nodes = [], edges = []) {
  if (!nodes.length) return {};

  const n = nodes.length;
  const densityScale = n > 12 ? Math.min(1.6, 1 + ((n - 12) / 10) * 0.1) : 1;

  // Radial pre-seed (hub-and-spoke ready, zero randomness)
  const hubIndex = nodes.findIndex((node) => node.type === 'case');
  const ringRadius = Math.max(170, n * 26) * densityScale;
  const sim = nodes.map((node, i) => {
    if (i === hubIndex) {
      return { id: node.id, type: node.type, r: nodeRadius(node.type), x: 0, y: 0, vx: 0, vy: 0 };
    }
    const spokeIdx = hubIndex >= 0 && i > hubIndex ? i - 1 : i;
    const totalSpokes = hubIndex >= 0 ? Math.max(1, n - 1) : n;
    const angle = (spokeIdx / totalSpokes) * Math.PI * 2 - Math.PI / 2;
    const ringFactor = node.type === 'document' ? 0.78 : node.type === 'message' ? 0.62 : 1.08;
    const rad = ringRadius * ringFactor;
    return {
      id: node.id,
      type: node.type,
      r: nodeRadius(node.type),
      x: Math.cos(angle) * rad,
      y: Math.sin(angle) * rad,
      vx: 0,
      vy: 0,
    };
  });

  const byId = new Map(sim.map((s) => [s.id, s]));
  const charge = -1050 * densityScale;
  const distanceMaxSq = 600 * 600 * densityScale;
  const ticks = 340;

  for (let t = 0; t < ticks; t += 1) {
    const alpha = 1 - t / (ticks + 40);

    // Many-body repulsion + label-aware collision separation
    for (let i = 0; i < sim.length; i += 1) {
      const a = sim[i];
      for (let j = i + 1; j < sim.length; j += 1) {
        const b = sim[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 1) {
          dx = i % 2 === 0 ? 1 : -1;
          dy = j % 2 === 0 ? 1 : -1;
          distSq = 2;
        }
        const dist = Math.sqrt(distSq);
        const ux = dx / dist;
        const uy = dy / dist;

        if (distSq < distanceMaxSq) {
          const repulse = (charge / Math.max(distSq, 180)) * alpha;
          a.vx += ux * repulse;
          a.vy += uy * repulse;
          b.vx -= ux * repulse;
          b.vy -= uy * repulse;
        }

        // Collision radius = node radius + 44px (protects 120x22 label underneath)
        const minDist = a.r + b.r + 44;
        if (dist < minDist) {
          const push = (minDist - dist) * 0.42;
          a.vx -= ux * push;
          a.vy -= uy * push;
          b.vx += ux * push;
          b.vy += uy * push;
        }
      }
    }

    // Link springs (generous spacing)
    for (const e of edges) {
      const s = byId.get(e.source);
      const tgt = byId.get(e.target);
      if (!s || !tgt) continue;
      const dx = tgt.x - s.x;
      const dy = tgt.y - s.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const baseLen = e.label === 'contains' ? 190 : e.label === 'co-occurs' ? 140 : 165;
      const targetLen = baseLen * densityScale;
      const k = e.label === 'co-occurs' ? 0.018 : 0.032;
      const f = (dist - targetLen) * k * alpha;
      const fx = (dx / dist) * f;
      const fy = (dy / dist) * f;
      s.vx += fx;
      s.vy += fy;
      tgt.vx -= fx;
      tgt.vy -= fy;
    }

    // Weak centering + damping
    for (const p of sim) {
      p.vx -= p.x * 0.05 * alpha;
      p.vy -= p.y * 0.05 * alpha;
      p.vx *= 0.72;
      p.vy *= 0.72;
      p.x += p.vx;
      p.y += p.vy;
    }
  }

  const out = {};
  for (const p of sim) out[p.id] = { x: Math.round(p.x), y: Math.round(p.y) };
  return out;
}

export function quadEdgePath(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  const off = Math.min(28, dist * 0.08);
  const cx = (a.x + b.x) / 2 - (dy / dist) * off;
  const cy = (a.y + b.y) / 2 + (dx / dist) * off;
  return `M ${a.x} ${a.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x} ${b.y}`;
}
