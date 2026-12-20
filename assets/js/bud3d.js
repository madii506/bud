/* BUD in three dimensions. Every genome becomes a little plant with a face, at any stage from seed (0) to bloom (4).
   Bud3D is the animated one (it grows, sways, blinks and looks at you). bakeBud() freezes one into a single
   vertex-coloured geometry so thousands can be drawn as instances on the shelves. */
import * as THREE from 'three';
import { mergeGeometries } from './three/BufferGeometryUtils.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k);
const sstep = (a, b, v) => ease(clamp((v - a) / (b - a), 0, 1));
export const STEM = [0, 0.3, 0.56, 0.82, 1];
export const stemFrac = s => { const i = Math.floor(clamp(s, 0, 3.999)); return lerp(STEM[i], STEM[i + 1], clamp(s - i, 0, 1)); };
const SRGB = THREE.SRGBColorSpace;
export const hsl = (h, s, l) => new THREE.Color().setHSL((((h % 360) + 360) % 360) / 360, clamp(s, 0, 100) / 100, clamp(l, 0, 100) / 100, SRGB);

// ------------------------------------------------------------------ leaf outlines, unit length along +x
const W = 0.34;
function lance(L, w, sh = new THREE.Shape()) { sh.moveTo(0, 0); sh.quadraticCurveTo(L * 0.5, -w, L, 0); sh.quadraticCurveTo(L * 0.5, w, 0, 0); return sh; }
function oval(cx, rx, ry) { const s = new THREE.Shape(); s.absellipse(cx, 0, rx, ry, 0, Math.PI * 2, false, 0); return s; }
function flat(shape, seg) { const g = new THREE.ShapeGeometry(shape, seg); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; }
function inPlane(g, x, y, a) { return g.applyMatrix4(new THREE.Matrix4().makeRotationZ(a).setPosition(x, y, 0)); }
function strip(x0, x1, w) { const s = new THREE.Shape(); s.moveTo(x0, -w); s.lineTo(x1, -w * 0.5); s.lineTo(x1, w * 0.5); s.lineTo(x0, w); s.lineTo(x0, -w); return s; }

const LEAVES = new Map();
function leafGeo(kind, lod) {
  const key = kind + ':' + lod; if (LEAVES.has(key)) return LEAVES.get(key);
  const seg = lod ? 3 : 9, parts = [];
  switch (kind) {
    case 'round': parts.push(flat(oval(0.5, 0.5, W * 1.15), seg + 3)); break;
    case 'broad': parts.push(flat(oval(0.56, 0.56, W * 1.55), seg + 3)); break;
    case 'heart': { const s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(0.15, -W * 1.7, 0.92, -W * 1.2, 1, 0); s.bezierCurveTo(0.92, W * 1.2, 0.15, W * 1.7, 0, 0); parts.push(flat(s, seg)); break; }
    case 'lobed': { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.2, -W * 1.5, 0.45, -W * 1.35); s.quadraticCurveTo(0.5, -W * 0.5, 1, 0); s.quadraticCurveTo(0.5, W * 0.5, 0.45, W * 1.35); s.quadraticCurveTo(0.2, W * 1.5, 0, 0); parts.push(flat(s, seg)); break; }
    case 'droop': parts.push(flat(lance(1.3, W * 0.62), seg)); break;
    case 'clover': parts.push(flat(strip(0, 0.6, 0.035), 1)); for (const [px, py] of [[0.84, 0], [0.62, -0.6], [0.62, 0.6]]) parts.push(flat(oval(px, W * 0.8, W * 0.8), seg + 2)); break;
    case 'needle': for (const a of [-0.34, -0.11, 0.12, 0.35]) parts.push(inPlane(flat(lance(1 - Math.abs(a) * 0.6, W * 0.2), seg), 0, 0, a)); break;
    case 'pinnate': parts.push(flat(strip(0, 1, 0.026), 1)); for (let i = 1; i <= 6; i++) { const u = i / 7, s = 1 - u * 0.55; for (const sd of [-1, 1]) parts.push(inPlane(flat(lance(0.32 * s, W * 0.34 * s), seg), u, 0, sd * 0.95)); } parts.push(flat(lance(1.05, W * 0.3), seg)); break;
    default: parts.push(flat(lance(1, W), seg));
  }
  const g = parts.length > 1 ? mergeGeometries(parts) : parts[0];
  // into 3D: the edges cup up, the tip arches down. "shade" runs 0 at the stem to 1 at the tip, with a darker midrib
  const p = g.attributes.position, n = p.count, shade = new Float32Array(n);
  const arch = kind === 'droop' ? 0.62 : kind === 'needle' ? 0.1 : kind === 'round' || kind === 'broad' ? 0.12 : 0.24, cup = kind === 'round' || kind === 'broad' ? 0.55 : 0.85;
  const rib = kind !== 'round' && kind !== 'broad' && kind !== 'clover' && kind !== 'needle';
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setZ(i, cup * y * y - arch * x * x);
    shade[i] = clamp(x, 0, 1.2) / 1.2 - (rib && Math.abs(y) < 0.02 ? 0.55 : 0);
  }
  g.setAttribute('shade', new THREE.BufferAttribute(shade, 1));
  g.computeVertexNormals();
  LEAVES.set(key, g); return g;
}

// ------------------------------------------------------------------ the head: a teardrop on a lathe (bottom point at -1, tip at 1.25, in head radii)
const HEADS = new Map();
function profile(t) { const m = 1 - t; return [3 * m * m * t * 1.25 + 3 * m * t * t * 0.95, m * m * m * -1 + 3 * m * m * t * -0.6 + 3 * m * t * t * 0.95 + t * t * t * 1.25]; }
function radiusAt(y) { let best = 0, bd = 9; for (let i = 0; i <= 60; i++) { const [x, yy] = profile(i / 60), d = Math.abs(yy - y); if (d < bd) { bd = d; best = x; } } return best; }
function headGeo(lod) {
  if (HEADS.has(lod)) return HEADS.get(lod);
  const pts = [], N = lod ? 7 : 24; for (let i = 0; i <= N; i++) { const [x, y] = profile(i / N); pts.push(new THREE.Vector2(Math.max(x, 1e-4), y)); }
  const g = new THREE.LatheGeometry(pts, lod ? 8 : 32); g.deleteAttribute('uv'); g.computeVertexNormals();
  const out = g.index ? g.toNonIndexed() : g; HEADS.set(lod, out); return out;
}
const SHARED = {};
function shared(name, make) { return SHARED[name] || (SHARED[name] = make()); }
const eyeGeo = lod => shared('eye' + lod, () => { const g = new THREE.SphereGeometry(1, lod ? 5 : 14, lod ? 4 : 10); g.deleteAttribute('uv'); return g.toNonIndexed(); });
const arcGeo = (lod, arc) => shared('arc' + lod + arc, () => { const g = new THREE.TorusGeometry(1, 0.2, lod ? 3 : 6, lod ? 6 : 14, arc); g.deleteAttribute('uv'); return g.toNonIndexed(); });
const barGeo = lod => shared('bar' + lod, () => { const g = new THREE.CapsuleGeometry(0.2, 1.2, 2, lod ? 4 : 8); g.rotateZ(Math.PI / 2); g.deleteAttribute('uv'); return g.toNonIndexed(); });
const petalGeo = lod => shared('petal' + lod, () => {
  const g = flat(oval(1.25, 0.95, 0.55), lod ? 4 : 10), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, 0.16 * (x - 0.3) * (x - 0.3) * 0.5 - 0.1 * y * y); }
  g.computeVertexNormals(); return g;
});
const potGeo = () => shared('pot', () => {
  const P = [[0.001, -0.072], [0.04, -0.072], [0.043, -0.066], [0.05, -0.014], [0.057, -0.012], [0.058, 0.004], [0.052, 0.005], [0.05, -0.004], [0.001, -0.004]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(P, 40); g.computeVertexNormals(); return g;
});
const soilGeo = () => shared('soil', () => { const g = new THREE.CircleGeometry(0.0505, 40); g.rotateX(-Math.PI / 2); g.translate(0, -0.003, 0); return g; });

// ------------------------------------------------------------------ the stem: a tapered tube that is revealed from the soil up
class Stem {
  constructor(curve, NS, RAD, r0, r1) {
    this.curve = curve; this.NS = NS; this.RAD = RAD; this.r0 = r0; this.r1 = r1;
    const nv = (NS + 1) * (RAD + 1), pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = [];
    for (let j = 0; j < NS; j++) for (let i = 0; i < RAD; i++) { const a = j * (RAD + 1) + i, b = a + RAD + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    this.geo = new THREE.BufferGeometry(); this.geo.setIndex(idx);
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    this.P = new THREE.Vector3(); this.T = new THREE.Vector3(); this.N = new THREE.Vector3(); this.B = new THREE.Vector3(); this.ref = new THREE.Vector3(0, 0, 1);
  }
  set(k) {
    const { NS, RAD, P, T, N, B } = this, pos = this.geo.attributes.position.array, nor = this.geo.attributes.normal.array;
    for (let j = 0; j <= NS; j++) {
      const u = Math.max(1e-4, k * j / NS); this.curve.getPointAt(u, P); this.curve.getTangentAt(u, T);
      N.crossVectors(T, this.ref).normalize(); B.crossVectors(T, N).normalize();
      const r = lerp(this.r0, this.r1, u) * (j === NS && k < 0.999 ? 0.75 : 1);
      for (let i = 0; i <= RAD; i++) {
        const a = (i / RAD) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), o = (j * (RAD + 1) + i) * 3;
        const nx = c * N.x + s * B.x, ny = c * N.y + s * B.y, nz = c * N.z + s * B.z;
        pos[o] = P.x + nx * r; pos[o + 1] = P.y + ny * r; pos[o + 2] = P.z + nz * r; nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true; this.geo.computeBoundingSphere();
  }
}

// ------------------------------------------------------------------ one bud
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _LP = new THREE.Vector3(), _LT = new THREE.Vector3(), _LR = new THREE.Vector3(), _LD = new THREE.Vector3(), _LS = new THREE.Vector3(), _LZ = new THREE.Vector3(), _LSC = new THREE.Vector3(), _HW = new THREE.Vector3(), _HD = new THREE.Vector3(), _HQ = new THREE.Quaternion();
export class Bud3D {
  constructor(G, o = {}) {
    this.G = G; this.lod = o.lod ? 1 : 0; this.size = o.size || 1; this.stage = -1; this.look = new THREE.Vector3(0, 0.3, 2); this.yaw = 0; this.pitch = 0; this.awake = 1; this.talk = 0;
    const lod = this.lod, S = this.size;
    this.group = new THREE.Group(); this.group.name = 'bud';
    this.plant = new THREE.Group(); this.group.add(this.plant);
    if (o.pot !== false) {
      const pot = new THREE.Mesh(potGeo(), MATS.pot()); pot.scale.setScalar(S); pot.castShadow = true; pot.receiveShadow = true; this.group.add(pot);
      const soil = new THREE.Mesh(soilGeo(), MATS.soil()); soil.scale.setScalar(S); soil.receiveShadow = true; this.group.add(soil);
      this.pot = pot;
    }
    // stem
    this.H = 0.3 * G.height * (G.leaf === 'round' ? 0.8 : 1) * S;
    const c = G.curve, H = this.H;
    this.curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(c * 0.22 * H, 0.55 * H, (G.phase / 6.283 - 0.5) * 0.12 * H), new THREE.Vector3(c * 0.1 * H, H, 0));
    this.curve.arcLengthDivisions = 60;
    this.stem = new Stem(this.curve, lod ? 7 : 36, lod ? 4 : 10, 0.0036 * S, 0.0022 * S);
    const stemMat = MATS.stem(G); this.stemMesh = new THREE.Mesh(this.stem.geo, stemMat); this.stemMesh.castShadow = true; this.plant.add(this.stemMesh);
    // leaves: pairs at fixed nodes along the stem; each unfolds as the tip passes it
    const wide = G.leaf === 'round' || G.leaf === 'broad', N = wide ? 3 : Math.max(3, Math.round(2 + 3.2 * G.density));
    const lg = leafGeo(G.leaf, lod), leafMat = MATS.leaf(G); this.leaves = [];
    const geoC = this.leafColored(lg);
    for (let k = 0; k < N; k++) {
      const u = lerp(0.2, wide ? 0.7 : 0.84, N === 1 ? 0 : k / (N - 1));
      const L = 0.078 * S * (1 - 0.32 * k / N) * (wide ? 0.78 : G.leaf === 'needle' ? 0.82 : G.leaf === 'pinnate' ? 1.12 : 1);
      for (const sd of [-1, 1]) {
        const m = new THREE.Mesh(geoC, leafMat); m.castShadow = true; m.matrixAutoUpdate = false; this.plant.add(m);
        const tw = (k % 2 ? 0.38 : -0.38) + Math.sin(G.phase * 3 + k) * 0.25;
        this.leaves.push({ m, u, L, az: (sd > 0 ? 0 : Math.PI) + tw * sd, sd, k, grow: 0, spread: G.leaf === 'droop' ? 1.2 : 0.95 + (k / N) * -0.12 });
      }
    }
    // head with a face
    this.head = new THREE.Group(); this.plant.add(this.head);
    this.headPivot = new THREE.Group(); this.head.add(this.headPivot);
    const hm = new THREE.Mesh(headGeo(lod), MATS.head(G)); hm.castShadow = true; this.headPivot.add(hm); this.headMesh = hm;
    this.face = new THREE.Group(); this.headPivot.add(this.face);
    const eyeM = MATS.eye(), hiM = MATS.hi(), ey = -0.03, er = 0.16, rE = radiusAt(ey);
    this.eyes = [];
    for (const sd of [-1, 1]) {
      const x = sd * 0.36, z = Math.sqrt(Math.max(0, rE * rE - x * x)), e = new THREE.Group(); e.position.set(x, ey, z * 0.97);
      e.lookAt(_v.set(x * 2.2, ey, z * 2.2)); this.face.add(e);
      let lid = null, ball = null;
      if (G.eyes === 'sleepy') { lid = new THREE.Mesh(arcGeo(lod, Math.PI * 0.72), eyeM); lid.scale.setScalar(er * 0.9); lid.rotation.z = Math.PI + Math.PI * 0.14; lid.position.y = er * 0.25; e.add(lid); }
      else {
        const wd = G.eyes === 'wide'; ball = new THREE.Mesh(eyeGeo(lod), eyeM); ball.scale.set(er * (wd ? 1.12 : 0.9), er * (wd ? 1.32 : 1.1), er * 0.42); e.add(ball);
        if (G.eyes !== 'dots' && !lod) { const h = new THREE.Mesh(eyeGeo(lod), hiM); const hr = er * (G.eyes === 'sparkle' ? 0.42 : 0.3); h.scale.set(hr, hr, hr * 0.5); h.position.set(er * 0.3, er * 0.36, er * 0.3); ball.add(h); h.scale.divide(ball.scale); h.position.divide(ball.scale); }
        lid = new THREE.Mesh(arcGeo(lod, Math.PI * 0.72), eyeM); lid.scale.setScalar(er * 0.9); lid.rotation.z = Math.PI + Math.PI * 0.14; lid.position.y = er * 0.25; lid.visible = false; e.add(lid);
      }
      this.eyes.push({ e, ball, lid });
    }
    const my = -0.3, rM = radiusAt(my);
    if (G.temper[3].v < 50) { const mo = new THREE.Mesh(arcGeo(lod, Math.PI * 0.7), eyeM); mo.scale.setScalar(0.17); mo.rotation.z = Math.PI + Math.PI * 0.15; mo.position.set(0, my + 0.1, rM * 0.95); this.face.add(mo); this.mouth = mo; }
    else { const mo = new THREE.Mesh(barGeo(lod), eyeM); mo.scale.setScalar(0.12); mo.position.set(0, my, rM * 0.97); this.face.add(mo); this.mouth = mo; }
    // petals, behind the face, for the bloom
    this.petals = new THREE.Group(); this.headPivot.add(this.petals); this.petalList = [];
    const pm = MATS.petal(G);
    for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(petalGeo(lod), pm); p.castShadow = true; const piv = new THREE.Group(); piv.rotation.z = (i / 6) * Math.PI * 2 + G.phase; piv.add(p); p.position.z = -0.12; this.petals.add(piv); this.petalList.push(p); }
    this.setStage(o.stage == null ? 4 : o.stage);
  }
  leafColored(g) {
    const G = this.G, a = hsl(G.hue, G.sat + 4, G.lit - 14), b = hsl(G.hue + 8, G.sat + 8, G.lit + 4), rib = hsl(G.hue - 4, G.sat - 10, G.lit - 26);
    const out = g.clone(), sh = g.attributes.shade.array, col = new Float32Array(sh.length * 3), c = new THREE.Color();
    for (let i = 0; i < sh.length; i++) { const s = sh[i]; if (s < 0) c.copy(rib).lerp(a, clamp(s + 0.55, 0, 1) * 0.5); else c.copy(a).lerp(b, s); col.set([c.r, c.g, c.b], i * 3); }
    out.setAttribute('color', new THREE.BufferAttribute(col, 3)); return out;
  }
  setStage(s) {
    s = clamp(s, 0, 4); if (Math.abs(s - this.stage) < 1e-4) return; this.stage = s;
    const k = stemFrac(s); this.k = k; this.stem.set(Math.max(k, 0.0005)); this.stemMesh.visible = k > 0.004;
    this.r = 0.026 * this.size * (0.62 + 0.38 * clamp(s / 2, 0, 1)) * lerp(1.15, 1, clamp(s, 0, 1));
    for (const l of this.leaves) l.grow = sstep(l.u - 0.03, l.u + 0.15, k);
    this.bloom = sstep(3.55, 4, s);
  }
  // t in seconds. look = a world-space point the face turns toward
  update(t, look, dt = 0.016, wind = 0) {
    const G = this.G, H = this.H, k = this.k, r = this.r, s = this.stage;
    const sway = (Math.sin(t * 1.1 + G.phase) * 0.035 + wind * 0.05) * (0.35 + s / 6);
    this.plant.rotation.z = sway; this.plant.rotation.x = Math.sin(t * 0.8 + G.phase * 1.7) * 0.025 * (0.35 + s / 6);
    // leaves
    const P = _LP, T = _LT, R = _LR, D = _LD, Sd = _LS, Z = _LZ;
    for (const l of this.leaves) {
      const vis = l.grow > 0.01; l.m.visible = vis; if (!vis) continue;
      this.curve.getPointAt(l.u, P); this.curve.getTangentAt(l.u, T);
      const fl = Math.sin(t * 1.7 + l.k + G.phase) * 0.06 * l.sd;
      R.set(Math.cos(l.az), 0, Math.sin(l.az)); R.addScaledVector(T, -R.dot(T)).normalize();
      const sp = lerp(0.35, l.spread, l.grow) + fl; D.copy(T).multiplyScalar(Math.cos(sp)).addScaledVector(R, Math.sin(sp)).normalize();
      Sd.crossVectors(T, R).normalize(); Z.crossVectors(D, Sd).normalize();
      const sc = l.L * l.grow; _m.makeBasis(D, Sd, Z).scale(_LSC.set(sc, sc, sc)).setPosition(P.x, P.y, P.z); l.m.matrix.copy(_m); l.m.matrixWorldNeedsUpdate = true;
    }
    // head rides the tip; a seed sits half in the soil
    const seed = 1 - sstep(0.02, 0.3, s), tip = this.curve.getPointAt(Math.max(k, 0.0005), _v);
    const hy = lerp(tip.y + r * 0.62, r * 0.32, seed);
    this.head.position.set(lerp(tip.x, 0, seed), hy, lerp(tip.z, 0, seed));
    const br = 1 + Math.sin(t * 2.1 + G.phase) * 0.012 + this.talk * Math.abs(Math.sin(t * 14)) * 0.05;
    this.head.scale.set(r * br, r * (2 - br) , r * br);
    // face turns toward the look point
    if (look) {
      const hw = this.head.getWorldPosition(_HW), d = _HD.copy(look).sub(hw);
      this.group.getWorldQuaternion(_HQ).invert(); d.applyQuaternion(_HQ);
      const ty = clamp(Math.atan2(d.x, d.z), -0.75, 0.75), tp = clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.45, 0.35), f = 1 - Math.exp(-dt * 4);
      this.yaw += (ty - this.yaw) * f; this.pitch += (tp - this.pitch) * f;
    }
    this.headPivot.rotation.set(this.pitch * 0.8 - this.plant.rotation.x, this.yaw, -sway * 0.6 + Math.sin(t * 0.9 + G.phase) * 0.04);
    // blink (and sleep)
    const bt = (t + G.phase * 2) % G.blink, shut = Math.max(bt < 0.14 ? 1 - Math.abs(bt - 0.07) / 0.07 : 0, 1 - this.awake);
    for (const e of this.eyes) { if (!e.ball) continue; const closed = shut > 0.55; e.ball.visible = !closed; e.lid.visible = closed; if (!closed) e.ball.scale.y = e.ball.userData.sy || (e.ball.userData.sy = e.ball.scale.y); }
    if (this.mouth) this.mouth.scale.y = (this.mouth.userData.sy || (this.mouth.userData.sy = this.mouth.scale.y)) * (1 + this.talk * Math.abs(Math.sin(t * 13)) * 1.6);
    // petals open at bloom
    const b = this.bloom; this.petals.visible = b > 0.01;
    for (let i = 0; i < this.petalList.length; i++) { const p = this.petalList[i]; p.scale.setScalar(Math.max(0.001, b)); p.rotation.y = (1 - b) * -1.1 + Math.sin(t * 0.8 + i) * 0.04; }
  }
  dispose() { this.stem.geo.dispose(); this.group.traverse(o => { if (o.isMesh && o.geometry && !o.geometry.userData.shared && o.geometry !== this.stem.geo) { /* shared geometries stay cached */ } }); }
}

// ------------------------------------------------------------------ materials (cached per genome colour)
const MC = new Map();
export const MAT_HOOK = { fn: null };
const cached = (key, make) => MC.get(key) || (MC.set(key, MAT_HOOK.fn ? MAT_HOOK.fn(make()) : make()), MC.get(key));
export const MATS = {
  pot: () => cached('pot', () => new THREE.MeshStandardMaterial({ color: 0x1d1f1c, roughness: 0.62, metalness: 0.05 })),
  soil: () => cached('soil', () => new THREE.MeshStandardMaterial({ color: 0x17110c, roughness: 1 })),
  stem: G => cached('stem' + G.hue + G.sat + G.lit, () => new THREE.MeshStandardMaterial({ color: hsl(G.hue - 6, G.sat - 8, G.lit - 12), roughness: 0.6 })),
  leaf: G => cached('leaf', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide, envMapIntensity: 0.4 })),
  head: G => cached('head' + G.budColor, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(G.budColor), roughness: 0.4 })),
  petal: G => cached('petal' + G.budColor, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(G.budColor).lerp(new THREE.Color(0xffffff), 0.12), roughness: 0.5, side: THREE.DoubleSide })),
  eye: () => cached('eye', () => new THREE.MeshStandardMaterial({ color: 0x161614, roughness: 0.2 })),
  hi: () => cached('hi', () => new THREE.MeshBasicMaterial({ color: 0xffffff }))
};

// ------------------------------------------------------------------ freeze a bud into one vertex-coloured geometry (for instancing)
export function bakeBud(G, stage, o = {}) {
  const b = new Bud3D(G, { lod: o.lod == null ? 1 : o.lod, pot: false, size: o.size || 1, stage });
  b.yaw = 0; b.pitch = 0; b.update(o.t || 0, null, 0); b.group.updateMatrixWorld(true);
  const parts = [], c = new THREE.Color();
  b.group.traverseVisible(m => {
    if (!m.isMesh) return; let g = m.geometry.clone(); if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.color) { c.copy(m.material.color); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    g.applyMatrix4(m.matrixWorld); parts.push(g);
  });
  const out = mergeGeometries(parts); b.dispose(); return out;
}
