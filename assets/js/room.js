/* The greenhouse after dark: racks of seedlings in one-point perspective, grow lights that breathe, pollen in the air.
   Layers are drawn once per resize; only pollen and the light pulse move each frame. */
(function (root) {
  'use strict';
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

  function buildLayers(W, H, D) {
    const mk = () => { const c = document.createElement('canvas'); c.width = W * D; c.height = H * D; const g = c.getContext('2d'); g.scale(D, D); return [c, g]; };
    const [base, g] = mk(), [lights, l] = mk(), [veil, v] = mk(); const rnd = rng(11);
    const VX = W / 2, VY = H * 0.47, S = W * 0.57, CEIL = H * 0.7, FLOOR = H * 0.76, K = Math.max(0.55, H / 1000);
    g.fillStyle = '#040504'; g.fillRect(0, 0, W, H);
    let gr = g.createLinearGradient(0, H, 0, VY); gr.addColorStop(0, '#0f120f'); gr.addColorStop(1, '#030403'); g.fillStyle = gr; g.beginPath(); g.moveTo(0, H); g.lineTo(W, H); g.lineTo(VX, VY); g.closePath(); g.fill();
    gr = g.createLinearGradient(0, 0, 0, VY); gr.addColorStop(0, '#0a0b0a'); gr.addColorStop(1, '#030403'); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(VX, VY); g.closePath(); g.fill();
    const zs = []; for (let z = 1.05; z < 40; z *= 1.14) zs.push(z);
    const P = (sd, z, f) => [VX + sd * S / z, VY - CEIL / z + (CEIL + FLOOR) / z * f];
    const LEAF = ['#7BE38F', '#62D27A', '#9BEFA8', '#4FBF68'];
    function sprout(x, y, sz, a, kind) {
      g.globalAlpha = a; g.strokeStyle = '#4FA864'; g.lineWidth = Math.max(0.6, sz * 0.2); g.lineCap = 'round'; const h = sz * (kind === 0 ? 1.6 : kind === 1 ? 2.4 : 3.2);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h); g.stroke(); const pairs = kind === 0 ? 1 : kind === 1 ? 2 : 3;
      for (let i = 0; i < pairs; i++) { const yy = y - h * (1 - i * 0.3), s = sz * (1 - i * 0.12); g.fillStyle = LEAF[Math.floor(rnd() * 4)]; g.beginPath(); g.ellipse(x - s * 0.72, yy, s * 0.8, s * 0.33, -0.5, 0, 6.283); g.fill(); g.beginPath(); g.ellipse(x + s * 0.72, yy - s * 0.12, s * 0.8, s * 0.33, 0.5, 0, 6.283); g.fill(); }
      if (kind === 3) { g.fillStyle = '#F1EDE4'; g.beginPath(); g.ellipse(x, y - h - sz * 0.35, sz * 0.32, sz * 0.46, 0, 0, 6.283); g.fill(); }
      g.globalAlpha = 1;
    }
    // ceiling fixtures and their reflections, on the lights layer so they can breathe
    for (let i = zs.length - 2; i >= 0; i--) { const z0 = zs[i], z1 = zs[i + 1], fog = Math.min(1, (z0 - 1) / 24);
      for (const off of [-0.34, 0.34]) { const xa = VX + off * S / z0, xb = VX + off * S / z1, ya = VY - (CEIL - 40 * K) / z0, yb = VY - (CEIL - 40 * K) / z1, k = 0.62;
        l.strokeStyle = `rgba(255,214,160,${0.75 * (1 - fog)})`; l.lineWidth = Math.max(0.6, 5 * K / z0); l.beginPath(); l.moveTo(xa, ya); l.lineTo(xa + (xb - xa) * k, ya + (yb - ya) * k); l.stroke();
        const fa = VY + (FLOOR - 60 * K) / z0, fb = VY + (FLOOR - 60 * K) / z1; l.strokeStyle = `rgba(255,200,140,${0.11 * (1 - fog)})`; l.lineWidth = Math.max(0.6, 11 * K / z0); l.beginPath(); l.moveTo(xa, fa); l.lineTo(xa + (xb - xa) * k, fa + (fb - fa) * k); l.stroke(); } }
    for (let i = zs.length - 2; i >= 0; i--) { const z0 = zs[i], z1 = zs[i + 1], fog = Math.min(1, (z0 - 1) / 22);
      for (const sd of [-1, 1]) {
        const [xa, ta] = P(sd, z0, 0.05), [, ba] = P(sd, z0, 0.93), [xb, tb] = P(sd, z1, 0.05), [, bb] = P(sd, z1, 0.93);
        const sh = Math.round(8 + 8 * (1 - fog)); g.fillStyle = `rgb(${sh},${sh + 2},${sh})`; g.beginPath(); g.moveTo(xa, ta); g.lineTo(xb, tb); g.lineTo(xb, bb); g.lineTo(xa, ba); g.closePath(); g.fill();
        const shelves = 6;
        for (let k = 0; k < shelves; k++) {
          const v0 = 0.05 + (0.88 / shelves) * k, v1 = v0 + 0.88 / shelves, [, y0a] = P(sd, z0, v0), [, y0b] = P(sd, z1, v0), [, y1a] = P(sd, z0, v1), [, y1b] = P(sd, z1, v1);
          const lg = l.createLinearGradient(0, y0a, 0, y1a); lg.addColorStop(0, `rgba(242,178,92,${0.2 * (1 - fog)})`); lg.addColorStop(1, 'rgba(242,178,92,0)');
          l.fillStyle = lg; l.beginPath(); l.moveTo(xa, y0a); l.lineTo(xb, y0b); l.lineTo(xb, y1b); l.lineTo(xa, y1a); l.closePath(); l.fill();
          l.strokeStyle = `rgba(255,205,140,${0.7 * (1 - fog)})`; l.lineWidth = Math.max(0.5, 2 * K / z0); l.beginPath(); l.moveTo(xa, y0a + 2 / z0); l.lineTo(xb, y0b + 2 / z1); l.stroke();
          g.strokeStyle = `rgba(150,165,150,${0.35 * (1 - fog)})`; g.lineWidth = Math.max(0.6, 3 * K / z0); g.beginPath(); g.moveTo(xa, y1a); g.lineTo(xb, y1b); g.stroke();
          const n = 5 + Math.floor(rnd() * 4);
          for (let j = 0; j < n; j++) { const u = 0.06 + j * (0.86 / n) + rnd() * 0.04, x = xa + (xb - xa) * u, y = y1a + (y1b - y1a) * u, zz = z0 + (z1 - z0) * u, sz = Math.max(0.5, (4.6 + 4 * rnd()) * K / zz), r = rnd();
            sprout(x, y, sz, (1 - fog * 0.92) * (0.6 + 0.4 * rnd()), r < 0.35 ? 0 : r < 0.7 ? 1 : r < 0.88 ? 2 : 3); }
        }
        g.strokeStyle = `rgba(175,190,175,${0.38 * (1 - fog)})`; g.lineWidth = Math.max(0.8, 5 * K / z0); g.beginPath(); g.moveTo(xa, ta); g.lineTo(xa, ba); g.stroke();
      } }
    let rg = v.createRadialGradient(VX, VY, 0, VX, VY, W * 0.3); rg.addColorStop(0, 'rgba(5,6,5,.97)'); rg.addColorStop(0.42, 'rgba(5,6,5,.74)'); rg.addColorStop(1, 'rgba(5,6,5,0)'); v.fillStyle = rg; v.fillRect(0, 0, W, H);
    rg = v.createRadialGradient(VX, VY, W * 0.22, VX, VY, W * 0.66); rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,.72)'); v.fillStyle = rg; v.fillRect(0, 0, W, H);
    return { base, lights, veil };
  }

  function room(cv) {
    const ctx = cv.getContext('2d'); let W, H, D, L, run = true, mx = 0, my = 0, t0 = performance.now(), dust = [];
    function size() { D = Math.min(devicePixelRatio || 1, 1.5); W = cv.clientWidth; H = cv.clientHeight; cv.width = Math.round(W * D); cv.height = Math.round(H * D); L = buildLayers(W, H, D);
      const r = rng(5); dust = Array.from({ length: Math.round(W * H / 9000) }, () => ({ x: r() * W, y: r() * H, r: 0.5 + r() * 1.6, a: 0.06 + r() * 0.3, vx: (r() - 0.5) * 6, vy: -2 - r() * 7, ph: r() * 6.28, c: r() < 0.7 ? '255,217,160' : '184,245,198' })); }
    function frame(now) {
      if (!run) return; const t = (now - t0) / 1000;
      const s = 1.035 + 0.025 * Math.sin(t * 0.07); ctx.setTransform(s, 0, 0, s, (1 - s) * cv.width / 2 + mx * 12 * D, (1 - s) * cv.height / 2 + my * 7 * D);
      ctx.drawImage(L.base, 0, 0); ctx.globalAlpha = 0.86 + 0.14 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1); ctx.drawImage(L.lights, 0, 0); ctx.globalAlpha = 1;
      ctx.setTransform(D, 0, 0, D, 0, 0);
      for (const p of dust) { const x = (p.x + p.vx * t + Math.sin(t * 0.6 + p.ph) * 6) % W, y = ((p.y + p.vy * t) % H + H) % H; ctx.globalAlpha = p.a * (0.6 + 0.4 * Math.sin(t * 1.3 + p.ph)); ctx.fillStyle = `rgb(${p.c})`; ctx.beginPath(); ctx.arc((x + W) % W, y, p.r, 0, 6.283); ctx.fill(); }
      ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(L.veil, 0, 0);
      if (!RM) requestAnimationFrame(frame);
    }
    size(); requestAnimationFrame(frame);
    let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { size(); if (RM) frame(performance.now()); }, 150); });
    addEventListener('mousemove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
    new IntersectionObserver(es => { const vis = es[0].isIntersecting; if (vis && !run) { run = true; requestAnimationFrame(frame); } run = vis; }).observe(cv);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && run && !RM) requestAnimationFrame(frame); });
    if (RM) setTimeout(() => frame(performance.now()), 60);
  }

  // pollen that drifts behind every section, so the page never sits still
  function pollen(cv) {
    const ctx = cv.getContext('2d'); let W, H, D, P = [], t0 = performance.now();
    function size() { D = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight; cv.width = W * D; cv.height = H * D; const r = rng(9); P = Array.from({ length: Math.min(90, Math.round(W * H / 16000)) }, () => ({ x: r() * W, y: r() * H, r: 0.6 + r() * 1.8, a: 0.05 + r() * 0.22, vy: -3 - r() * 9, vx: (r() - 0.5) * 5, ph: r() * 6.28, c: r() < 0.6 ? '242,190,120' : '123,227,143' })); }
    let last = 0;
    function frame(now) {
      if (document.hidden) { requestAnimationFrame(frame); return; }
      if (now - last > 33) { last = now; const t = (now - t0) / 1000; ctx.setTransform(D, 0, 0, D, 0, 0); ctx.clearRect(0, 0, W, H);
        for (const p of P) { const x = ((p.x + p.vx * t + Math.sin(t * 0.5 + p.ph) * 10) % W + W) % W, y = ((p.y + p.vy * t) % H + H) % H; ctx.globalAlpha = p.a * (0.55 + 0.45 * Math.sin(t + p.ph)); ctx.fillStyle = `rgb(${p.c})`; ctx.beginPath(); ctx.arc(x, y, p.r, 0, 6.283); ctx.fill(); } }
      if (!RM) requestAnimationFrame(frame);
    }
    size(); addEventListener('resize', size); requestAnimationFrame(frame);
  }
  root.BUDR = { room, pollen };
})(window);
