// Procedural tree. Geometry depends only on the growth number, so both
// phones draw the same tree, and it only ever grows.

function rng(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STAGES = [
  { at: 0, name: 'بذرة' },
  { at: 1, name: 'برعم' },
  { at: 3, name: 'شتلة' },
  { at: 6, name: 'شجرة صغيرة' },
  { at: 10, name: 'شجرة' },
  { at: 16, name: 'شجرة وارفة' }
];

export function stageOf(growth) {
  let s = STAGES[0];
  for (const st of STAGES) if (growth >= st.at) s = st;
  return s;
}

export function nextMilestone(growth) {
  for (const st of STAGES) if (growth < st.at) return st;
  return null;
}

export function treeSVG(growth, leaves, opts = {}) {
  const W = 360;
  const g = Math.max(0, Math.min(growth, 24));
  const r = rng(20261223);

  const trunkH = 26 + Math.min(g, 20) * 13.5;
  const H = Math.round(Math.max(236, trunkH + 168));
  const ground = H - 36;
  const topY = ground - trunkH;

  const branches = [];
  const tips = [];

  function grow(x, y, angle, len, depth) {
    const x2 = x + Math.cos(angle) * len;
    const y2 = y + Math.sin(angle) * len;
    branches.push({ x1: x, y1: y, x2, y2, w: Math.max(1.1, 4.6 - depth * 1.1) });
    if (depth >= 3 || len < 12) {
      tips.push({ x: x2, y: y2, a: angle });
      return;
    }
    const spread = 0.4 + r() * 0.3;
    grow(x2, y2, angle - spread, len * 0.7, depth + 1);
    grow(x2, y2, angle + spread * 0.85, len * 0.66, depth + 1);
    if (r() > 0.45) grow(x2, y2, angle + (r() - 0.5) * 0.5, len * 0.55, depth + 1);
  }

  if (g >= 1) {
    const mainLen = 30 + Math.min(g, 20) * 8.5;
    const heads = g < 3 ? 1 : g < 6 ? 2 : 3;
    for (let i = 0; i < heads; i++) {
      const a = -Math.PI / 2 + (i - (heads - 1) / 2) * 0.42;
      grow(180, topY, a, mainLen, 0);
    }
  }

  // leaves: one per resolved thing, spread across branch tips
  const leafList = [];
  if (tips.length) {
    for (let i = 0; i < leaves; i++) {
      const t = tips[i % tips.length];
      const ring = Math.floor(i / tips.length);
      const a = t.a + (r() - 0.5) * 1.1;
      const rad = 6 + ring * 7 + r() * 4;
      leafList.push({
        x: t.x + Math.cos(a) * rad * 0.7 + (r() - 0.5) * 5,
        y: t.y + Math.sin(a) * rad * 0.5 + (r() - 0.5) * 6,
        rot: (r() - 0.5) * 80,
        s: 0.82 + r() * 0.4,
        hue: 128 + Math.round(r() * 34)
      });
    }
  }

  const trunkW = 5 + Math.min(g, 20) * 0.55;
  const trunkPath =
    `M ${180 - trunkW} ${ground} ` +
    `C ${180 - trunkW * 0.8} ${ground - trunkH * 0.45}, ${180 - trunkW * 0.55} ${ground - trunkH * 0.8}, ${180 - trunkW * 0.3} ${topY} ` +
    `L ${180 + trunkW * 0.3} ${topY} ` +
    `C ${180 + trunkW * 0.55} ${ground - trunkH * 0.8}, ${180 + trunkW * 0.8} ${ground - trunkH * 0.45}, ${180 + trunkW} ${ground} Z`;

  const branchSvg = branches
    .map(b => `<path d="M${b.x1.toFixed(1)} ${b.y1.toFixed(1)} L${b.x2.toFixed(1)} ${b.y2.toFixed(1)}" stroke="url(#bark)" stroke-width="${b.w.toFixed(1)}" stroke-linecap="round" fill="none"/>`)
    .join('');

  const leafSvg = leafList
    .map(l => `<ellipse class="leaf" cx="${l.x.toFixed(1)}" cy="${l.y.toFixed(1)}" rx="${(8.5 * l.s).toFixed(1)}" ry="${(4.6 * l.s).toFixed(1)}" transform="rotate(${l.rot.toFixed(0)} ${l.x.toFixed(1)} ${l.y.toFixed(1)})" fill="hsl(${l.hue} 42% ${44 + Math.round((l.s - 0.8) * 40)}%)"/>`)
    .join('');

  const blossomSvg = (opts.blossoms || 0) > 0 && leafList.length
    ? leafList
        .slice(0, Math.min(opts.blossoms, leafList.length))
        .map((l, i) => `<circle class="blossom" cx="${(l.x + 3).toFixed(1)}" cy="${(l.y - 3).toFixed(1)}" r="${i % 3 === 0 ? 3.2 : 2.4}" fill="#f3a9c0" opacity="0.9"/>`)
        .join('')
    : '';

  const seedSvg =
    g < 1
      ? `<g class="sprout"><ellipse cx="180" cy="${ground - 4}" rx="16" ry="7" fill="#3a2b22" opacity="0.55"/>
         <path d="M180 ${ground - 6} q -1 -14 0 -18" stroke="#4c8a54" stroke-width="2.4" fill="none" stroke-linecap="round"/>
         <ellipse cx="174" cy="${ground - 26}" rx="7" ry="4" fill="#67a86e" transform="rotate(-24 174 ${ground - 26})"/>
         <ellipse cx="186" cy="${ground - 30}" rx="6" ry="3.6" fill="#78b87c" transform="rotate(22 186 ${ground - 30})"/></g>`
      : '';

  return `<svg class="tree" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="شجرتنا">
  <defs>
    <linearGradient id="bark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#8a6247"/><stop offset="100%" stop-color="#5b3f2e"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffe9b8" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#ffe9b8" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="soil" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2b4a3c"/><stop offset="100%" stop-color="#16302a"/>
    </linearGradient>
  </defs>
  <ellipse cx="180" cy="${topY - 30}" rx="120" ry="90" fill="url(#glow)"/>
  <path d="M0 ${ground} Q 180 ${ground - 16} 360 ${ground} L360 ${H} L0 ${H} Z" fill="url(#soil)"/>
  ${seedSvg}
  ${g >= 1 ? `<path d="${trunkPath}" fill="url(#bark)"/>` : ''}
  ${branchSvg}
  ${leafSvg}
  ${blossomSvg}
</svg>`;
}
