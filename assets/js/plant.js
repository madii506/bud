/* BUD renderer: draws any genome at any growth stage (0 seed, 1 sprout, 2 leaf, 3 plant, 4 bloom, and every value in between).
   Pure canvas 2D, no libraries. draw(ctx, genome, {x, y, size, stage, t, pot, face, dim}) */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k);
  const hsl = (h, s, l, a) => `hsla(${h},${s}%,${l}%,${a == null ? 1 : a})`;
  // how tall the stem is at each stage, as a share of a full bloom
  const STEM = [0, 0.3, 0.56, 0.82, 1];
  const stemFrac = s => { const i = Math.floor(clamp(s, 0, 3.999)); return lerp(STEM[i], STEM[i + 1], clamp(s - i, 0, 1)); };

  function leafShape(c, shape, L, W) {
    c.beginPath();
    switch (shape) {
      case 'round': c.ellipse(L * 0.5, 0, L * 0.5, W * 1.15, 0, 0, 6.2832); break;
      case 'broad': c.ellipse(L * 0.56, 0, L * 0.56, W * 1.55, 0, 0, 6.2832); break;
      case 'heart': c.moveTo(0, 0); c.bezierCurveTo(L * 0.15, -W * 1.7, L * 0.92, -W * 1.2, L, 0); c.bezierCurveTo(L * 0.92, W * 1.2, L * 0.15, W * 1.7, 0, 0); break;
      case 'lobed': c.moveTo(0, 0); c.quadraticCurveTo(L * 0.2, -W * 1.5, L * 0.45, -W * 1.35); c.quadraticCurveTo(L * 0.5, -W * 0.5, L, 0); c.quadraticCurveTo(L * 0.5, W * 0.5, L * 0.45, W * 1.35); c.quadraticCurveTo(L * 0.2, W * 1.5, 0, 0); break;
      case 'droop': c.moveTo(0, 0); c.quadraticCurveTo(L * 0.5, -W * 0.9, L, W * 1.9); c.quadraticCurveTo(L * 0.42, W * 1.2, 0, 0); break;
      default: c.moveTo(0, 0); c.quadraticCurveTo(L * 0.5, -W, L, 0); c.quadraticCurveTo(L * 0.5, W, 0, 0);
    }
  }
  function leaf(c, G, x, y, ang, L, W, k, dim) {
    if (L < 0.6) return;
    c.save(); c.translate(x, y); c.rotate(ang);
    const g = c.createLinearGradient(0, 0, L, 0); g.addColorStop(0, hsl(G.hue, G.sat, G.lit - 14 - dim * 18)); g.addColorStop(1, hsl(G.hue + 6, G.sat, G.lit + 10 - dim * 22)); c.fillStyle = g;
    const sh = G.leaf;
    if (sh === 'clover') { c.strokeStyle = hsl(G.hue - 6, G.sat - 8, G.lit - 20 - dim * 15); c.lineWidth = Math.max(0.6, L * 0.06); c.beginPath(); c.moveTo(0, 0); c.lineTo(L * 0.55, 0); c.stroke(); for (const [px, py] of [[0.82, 0], [0.62, -0.62], [0.62, 0.62]]) { c.beginPath(); c.arc(L * px, W * py, W * 0.78, 0, 6.2832); c.fill(); } }
    else if (sh === 'needle') { for (const a of [-0.32, -0.1, 0.12, 0.34]) { c.save(); c.rotate(a); leafShape(c, 'lance', L * (1 - Math.abs(a) * 0.6), W * 0.22); c.fill(); c.restore(); } }
    else if (sh === 'pinnate') { c.strokeStyle = hsl(G.hue - 6, G.sat - 8, G.lit - 18 - dim * 15); c.lineWidth = Math.max(0.6, L * 0.045); c.beginPath(); c.moveTo(0, 0); c.lineTo(L, 0); c.stroke(); for (let i = 1; i <= 6; i++) { const u = i / 7, s = (1 - u * 0.55); for (const sd of [-1, 1]) { c.save(); c.translate(L * u, 0); c.rotate(sd * 0.95); leafShape(c, 'lance', L * 0.3 * s, W * 0.32 * s); c.fill(); c.restore(); } } leafShape(c, 'lance', L * 1.05, W * 0.3); c.fill(); }
    else { leafShape(c, sh, L, W); c.fill(); if (sh !== 'round' && sh !== 'broad') { c.strokeStyle = hsl(G.hue - 4, G.sat - 10, G.lit - 24 - dim * 10, 0.55); c.lineWidth = Math.max(0.5, L * 0.035); c.beginPath(); c.moveTo(L * 0.04, 0); c.lineTo(L * 0.8, sh === 'droop' ? W * 0.9 : 0); c.stroke(); } }
    c.restore();
  }
  // quadratic bezier helpers for the stem
  const qp = (p0, p1, p2, u) => (1 - u) * (1 - u) * p0 + 2 * (1 - u) * u * p1 + u * u * p2;
  const qd = (p0, p1, p2, u) => 2 * (1 - u) * (p1 - p0) + 2 * u * (p2 - p1);

  function face(c, G, x, y, r, t, dim) {
    const blinkT = (t + G.phase * 2) % G.blink, shut = blinkT < 0.13 ? 1 - Math.abs(blinkT - 0.065) / 0.065 : 0;
    const ex = r * 0.36, ey = -r * 0.05, er = r * 0.16;
    c.fillStyle = `rgba(22,22,20,${1 - dim * 0.5})`; c.strokeStyle = c.fillStyle; c.lineCap = 'round';
    for (const sd of [-1, 1]) {
      const cx = x + sd * ex, cy = y + ey;
      if (G.eyes === 'sleepy' || shut > 0.5) { c.lineWidth = Math.max(1, er * 0.7); c.beginPath(); c.arc(cx, cy - er * 0.3, er * 0.9, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); continue; }
      const ry = er * (G.eyes === 'wide' ? 1.35 : 1.1) * (1 - shut * 0.9);
      c.beginPath(); c.ellipse(cx, cy, er * (G.eyes === 'wide' ? 1.15 : 0.9), ry, 0, 0, 6.2832); c.fill();
      if (G.eyes !== 'dots') { c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(cx + er * 0.3, cy - er * 0.35, er * (G.eyes === 'sparkle' ? 0.42 : 0.3), 0, 6.2832); c.fill(); c.fillStyle = `rgba(22,22,20,${1 - dim * 0.5})`; }
    }
    c.lineWidth = Math.max(1, r * 0.08); c.beginPath();
    if (G.temper[3].v < 50) c.arc(x, y + r * 0.2, r * 0.17, 0.15 * Math.PI, 0.85 * Math.PI); else { c.moveTo(x - r * 0.12, y + r * 0.3); c.lineTo(x + r * 0.12, y + r * 0.3); }
    c.stroke();
  }
  function head(c, G, x, y, r, open, t, dim, faceOn) {
    // petals open around the bud at bloom
    if (open > 0) {
      const n = 6; c.fillStyle = G.budColor; c.globalAlpha = (1 - dim * 0.5) * clamp(open * 1.4, 0, 1);
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832 + G.phase + Math.sin(t * 0.8) * 0.04; c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.ellipse(r * 1.05 * open + r * 0.2, 0, r * 0.95 * open + 0.1, r * 0.55 * open + 0.1, 0, 0, 6.2832); c.fill(); c.restore(); }
      c.globalAlpha = 1;
    }
    const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.2); g.addColorStop(0, '#ffffff'); g.addColorStop(1, G.budColor);
    c.fillStyle = g; c.globalAlpha = 1 - dim * 0.45; c.beginPath();
    c.moveTo(x, y + r); c.bezierCurveTo(x - r * 1.25, y + r * 0.6, x - r * 0.95, y - r * 0.95, x, y - r * 1.25); c.bezierCurveTo(x + r * 0.95, y - r * 0.95, x + r * 1.25, y + r * 0.6, x, y + r); c.fill();
    c.globalAlpha = 1; if (faceOn && r > 3) face(c, G, x, y + r * 0.08, r, t, dim);
  }
  function pot(c, x, y, w) {
    const h = w * 0.62, top = y - h; let g = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0); g.addColorStop(0, '#131412'); g.addColorStop(0.35, '#262825'); g.addColorStop(1, '#0e0f0e');
    c.fillStyle = g; c.beginPath(); c.moveTo(x - w * 0.46, top + w * 0.1); c.lineTo(x + w * 0.46, top + w * 0.1); c.lineTo(x + w * 0.36, y); c.lineTo(x - w * 0.36, y); c.closePath(); c.fill();
    c.fillStyle = '#2c2e2b'; c.fillRect(x - w / 2, top, w, w * 0.12); c.fillStyle = 'rgba(242,200,140,.25)'; c.fillRect(x - w / 2, top, w, Math.max(1, w * 0.012));
    c.fillStyle = '#0d0b09'; c.beginPath(); c.ellipse(x, top + w * 0.02, w * 0.44, w * 0.05, 0, 0, 6.2832); c.fill();
    return top + w * 0.02;
  }

  function draw(c, G, o) {
    const x = o.x, size = o.size, s = clamp(o.stage == null ? 4 : o.stage, 0, 4), t = o.t || 0, dim = o.dim || 0, faceOn = o.face !== false;
    let y = o.y;
    // shadow on the ground
    c.fillStyle = `rgba(0,0,0,${0.45 - dim * 0.2})`; c.beginPath(); c.ellipse(x, y + 1, size * 0.16, size * 0.025, 0, 0, 6.2832); c.fill();
    if (o.pot) y = pot(c, x, y, size * 0.34);
    else { c.fillStyle = `rgba(16,13,10,${1 - dim * 0.4})`; c.beginPath(); c.ellipse(x, y, size * 0.11, size * 0.022, 0, 0, 6.2832); c.fill(); }
    const H = size * G.height * stemFrac(s) * (G.leaf === 'round' ? 0.8 : 1);
    const headR = size * 0.062 * (0.62 + 0.38 * clamp(s / 2, 0, 1)) * (s < 1 ? 1.15 : 1);
    if (H < 2) { // a seed, half in the soil, already looking around
      const sy = y - headR * 0.45; head(c, G, x, sy, headR, 0, t, dim, faceOn);
      if (s > 0.55) { c.strokeStyle = hsl(G.hue, G.sat, G.lit, 1 - dim * 0.4); c.lineWidth = Math.max(1, size * 0.008); c.beginPath(); c.moveTo(x + headR * 0.3, sy - headR); c.quadraticCurveTo(x + headR * 0.7, sy - headR * 1.6, x + headR * 0.35, sy - headR * (1.4 + (s - 0.55) * 1.2)); c.stroke(); }
      return;
    }
    const sway = Math.sin(t * 1.1 + G.phase) * 0.04 * H * (0.35 + s / 6) + (o.wind || 0) * H * 0.08;
    const x0 = x, y0 = y, x2 = x + G.curve * 0.1 * H + sway, y2 = y - H, x1 = x + G.curve * 0.22 * H + sway * 0.4, y1 = y - H * 0.55;
    // stem
    c.strokeStyle = hsl(G.hue - 6, G.sat - 8, G.lit - 16 - dim * 18); c.lineCap = 'round'; c.lineWidth = Math.max(1.2, size * (0.012 + 0.008 * s / 4));
    c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x1, y1, x2, y2); c.stroke();
    // leaf pairs appear one by one as the stage rises
    const wide = G.leaf === 'round' || G.leaf === 'broad', N = wide ? 3 : Math.max(3, Math.round(2 + 3.2 * G.density)), droop = G.leaf === 'droop';
    // the first pair sits just under the head; as more pairs grow, the older ones settle lower down the stem
    const vis = []; for (let k = 0; k < N; k++) { const appear = 0.85 + (k / N) * 2.5, grow = ease(clamp((s - appear) / 0.5, 0, 1)); if (grow > 0) vis.push([k, grow]); }
    const total = vis.reduce((a, v) => a + v[1], 0); let cum = 0;
    for (const [k, grow] of vis) {
      const spreadTo = 0.26 + 0.5 * (cum / Math.max(1, total - 1)); cum += grow;
      const u = lerp(0.72, spreadTo, clamp(total - 1, 0, 1)), px = qp(x0, x1, x2, u), py = qp(y0, y1, y2, u);
      const tx = qd(x0, x1, x2, u), ty = qd(y0, y1, y2, u), ta = Math.atan2(ty, tx); // tangent, pointing up the stem
      const L = size * 0.16 * (1 - 0.34 * k / N) * grow * (wide ? 0.72 : G.leaf === 'needle' ? 0.8 : 1), W = L * (G.leaf === 'needle' ? 0.5 : 0.34);
      const fl = Math.sin(t * 1.7 + k + G.phase) * 0.06;
      const spread = droop ? 1.25 : 0.95;
      leaf(c, G, px, py, ta - spread - fl, L, W, k, dim);
      leaf(c, G, px, py - L * 0.04, ta + spread + fl, L * 1.02, W, k, dim);
    }
    const bloom = ease(clamp((s - 3.55) / 0.45, 0, 1));
    head(c, G, x2, y2 - headR * 0.6, headR, bloom, t, dim, faceOn);
  }
  root.BUDP = { draw, stemFrac, head: (c, G, x, y, r, t, open) => head(c, G, x, y, r, open || 0, t || 0, 0, true) };
})(typeof window !== 'undefined' ? window : globalThis);
