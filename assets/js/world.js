/* The BUD grow room. One long aisle between two walls of buds, lit row by row.
   You walk it by scrolling: every section of the page is a station in the aisle, and your bud is at each one.
   Talks to the page through window.BUDW (see the API at the bottom) and DOM events 'budw:ready' / 'budw:intro'. */
import * as THREE from 'three';
import { RoomEnvironment } from './three/RoomEnvironment.js';
import { Bud3D, bakeBud, stemFrac, MAT_HOOK } from './bud3d.js?v=3';

const BUDG = window.BUDG;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k);
const sstep = (a, b, v) => ease(clamp((v - a) / (b - a), 0, 1));
const MOB = matchMedia('(max-width: 760px)').matches;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }

// ------------------------------------------------------------------ shared uniforms: lights on, time, wind, the grey soil row
const U = { uOn: { value: -10 }, uTime: { value: 0 }, uWind: { value: 0 }, uSoil: { value: 0 } };
const SWAY = `
#ifdef USE_INSTANCING
  float ph = instanceMatrix[3].z * 1.7 + instanceMatrix[3].x * 2.3 + instanceMatrix[3].y * 5.1;
#else
  float ph = modelMatrix[3].z * 1.7 + modelMatrix[3].x * 2.3;
#endif
  float hh = max(position.y, 0.0) * 2.6;
  transformed.x += (sin(uTime * 1.25 + ph) * 0.012 + uWind * 0.05 * sin(uTime * 2.7 + ph * 0.7)) * hh * hh;
  transformed.z += cos(uTime * 1.05 + ph * 1.3) * 0.007 * hh * hh;`;
const WPOS = `
  vec4 bw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  bw = instanceMatrix * bw;
#endif
  vWP = (modelMatrix * bw).xyz;`;
const SOIL = `
  float zone = smoothstep(-18.6, -16.8, vWP.z) * (1.0 - smoothstep(-11.2, -9.4, vWP.z));
  float front = mix(-19.5, -8.0, uSoil);
  float grey = zone * smoothstep(front - 0.9, front + 0.9, vWP.z);
  float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(lum * 0.5), grey);`;
const LIT = `
  float dd = 6.0 - vWP.z;
  float on = uOn - dd;
  float lit = clamp(on * 0.8, 0.0, 1.0);
  float band = step(0.0, on) * (1.0 - step(2.4, on));
  float fl = fract(sin(floor(uTime * 15.0) * 12.9898 + floor(dd * 1.61) * 78.233) * 43758.5453);
  lit *= mix(1.0, step(0.42, fl), band);
  gl_FragColor.rgb *= mix(0.012, 1.0, lit);`;
function lit(mat, o = {}) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'uniform float uTime;\nuniform float uWind;\nvarying vec3 vWP;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.sway ? SWAY : ''))
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + WPOS);
    sh.fragmentShader = 'uniform float uOn;\nuniform float uTime;\nuniform float uSoil;\nvarying vec3 vWP;\n' + sh.fragmentShader
      .replace('#include <fog_fragment>', (o.soil ? SOIL : '') + LIT + '\n#include <fog_fragment>');
  };
  mat.customProgramCacheKey = () => 'budlit' + (o.sway ? 's' : '') + (o.soil ? 'g' : '');
  return mat;
}

// ------------------------------------------------------------------ the room
const CELL = 0.62, Z0 = 6, Z1 = Z0 - 158 * CELL, LEN = Z0 - Z1, TIER = 0.5, NT = 5, AX = 1.25, BACK = 1.95, Y0 = 0.1;
function canvasTex(w, h, draw, rep) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; }
function cellTex() {
  return canvasTex(256, 256, (g, w, h) => {
    let gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3a2a1a'); gr.addColorStop(0.22, '#281d13'); gr.addColorStop(1, '#120d09'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    gr = g.createRadialGradient(w / 2, -20, 10, w / 2, -20, 230); gr.addColorStop(0, 'rgba(255,196,130,.20)'); gr.addColorStop(1, 'rgba(255,196,130,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#4f3b26'; g.fillRect(0, 0, 4, h); g.fillRect(0, 0, w, 3); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(4, 3, 3, h);
  }, [LEN / CELL, NT]);
}
function buildRoom(scene, aniso) {
  const wallT = cellTex(); wallT.anisotropy = aniso;
  const wallMat = lit(new THREE.MeshBasicMaterial({ map: wallT }));
  const boardMat = lit(new THREE.MeshBasicMaterial({ color: 0x2a1f15 })), edgeMat = lit(new THREE.MeshBasicMaterial({ color: 0x8a6842 }));
  const lampMat = lit(new THREE.MeshBasicMaterial({ color: 0xe9b97e })), soilMat = lit(new THREE.MeshBasicMaterial({ color: 0x110c08 })), postMat = lit(new THREE.MeshBasicMaterial({ color: 0x1b140d }));
  const zc = (Z0 + Z1) / 2;
  for (const sd of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(LEN, NT * TIER), wallMat); wall.position.set(sd * BACK, Y0 + NT * TIER / 2, zc); wall.rotation.y = -sd * Math.PI / 2; scene.add(wall);
    for (let i = 0; i <= NT; i++) {
      const y = Y0 + i * TIER;
      const b = new THREE.Mesh(new THREE.BoxGeometry(BACK - AX + 0.04, 0.03, LEN), boardMat); b.position.set(sd * (AX + BACK) / 2, y - 0.015, zc); scene.add(b);
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, LEN), edgeMat); e.position.set(sd * AX, y + 0.002, zc); scene.add(e);
      if (i < NT) { const s = new THREE.Mesh(new THREE.BoxGeometry(BACK - AX - 0.06, 0.016, LEN), soilMat); s.position.set(sd * (AX + BACK) / 2, y + 0.008, zc); scene.add(s); }
      if (i > 0) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.006, LEN), lampMat); l.position.set(sd * (AX + 0.08), y - 0.034, zc); scene.add(l); }
    }
    const n = Math.floor(LEN / CELL) + 1, posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.028, NT * TIER + 0.03, 0.028), postMat, n), m = new THREE.Matrix4();
    for (let k = 0; k < n; k++) posts.setMatrixAt(k, m.makeTranslation(sd * AX, Y0 + NT * TIER / 2, Z0 - k * CELL)); posts.computeBoundingSphere(); scene.add(posts);
  }
  // floor: dark, a little warmer toward the shelves
  const floorT = canvasTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#2a2016'); gr.addColorStop(0.16, '#151310'); gr.addColorStop(0.5, '#121210'); gr.addColorStop(0.84, '#151310'); gr.addColorStop(1, '#2a2016'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const R = rng(9); for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,240,220' : '0,0,0'},${0.015 + R() * 0.03})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 0, w, 2); g.fillStyle = 'rgba(255,230,200,.05)'; g.fillRect(0, 2, w, 1);
  }, [1, LEN / 2.4]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(AX * 2, LEN), lit(new THREE.MeshBasicMaterial({ map: floorT }))); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, zc); scene.add(floor);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.2), lit(new THREE.MeshBasicMaterial({ color: 0x0c0a08 }))); back.position.set(0, 1.6, Z1 + 0.05); scene.add(back);
}

// walls of buds, as instances in chunks so the far ones can be skipped
function buildShelves(scene, protos, mat) {
  const R = rng(7), chunks = [], CH = 6, m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = V(0, 1, 0);
  const per = MOB ? [[0.2, [-0.17, 0.17]], [0.47, [0]]] : [[0.2, [-0.2, 0, 0.2]], [0.48, [-0.1, 0.12]]];
  const NC = Math.round(LEN / CELL), PER = Math.round(CH / CELL);
  for (let c0 = 0; c0 < NC; c0 += PER) {
    const lists = protos.map(() => []), z = Z0 - c0 * CELL;
    for (let c = c0; c < Math.min(NC, c0 + PER); c++) { const cz = Z0 - (c + 0.5) * CELL; for (const sd of [-1, 1]) for (let i = 0; i < NT; i++) for (const [dx, offs] of per) for (const o of offs) {
      const k = Math.floor(R() * protos.length), sc = 0.92 + R() * 0.26 + dx * 0.25;
      p.set(sd * (AX + dx + (R() - 0.5) * 0.05), Y0 + i * TIER + 0.017, cz + o + (R() - 0.5) * 0.07);
      q.setFromAxisAngle(up, (sd > 0 ? -1 : 1) * Math.PI / 2 + (R() - 0.5) * 0.9); s.setScalar(sc);
      lists[k].push(m.compose(p, q, s).clone());
    } }
    const meshes = [];
    lists.forEach((l, k) => { if (!l.length) return; const im = new THREE.InstancedMesh(protos[k], mat, l.length); l.forEach((mm, j) => im.setMatrixAt(j, mm)); im.computeBoundingSphere(); scene.add(im); meshes.push(im); });
    chunks.push({ z0: z, z1: z - PER * CELL, meshes });
  }
  return chunks;
}

// ------------------------------------------------------------------ props
const M = {};
function mats() {
  M.plinth = new THREE.MeshStandardMaterial({ color: 0x141614, roughness: 0.55, metalness: 0.1 });
  M.cap = new THREE.MeshStandardMaterial({ color: 0x2b2d2a, roughness: 0.4, metalness: 0.2 });
  M.wood = new THREE.MeshStandardMaterial({ color: 0x3d2c1e, roughness: 0.82 });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5, metalness: 0.3 });
  M.metal = new THREE.MeshStandardMaterial({ color: 0x6f7a6e, roughness: 0.32, metalness: 0.75 });
  M.can = new THREE.MeshStandardMaterial({ color: 0x3f6b52, roughness: 0.38, metalness: 0.55 });
  M.bulb = new THREE.MeshBasicMaterial({ color: 0xfff1d6 });
  M.inner = new THREE.MeshBasicMaterial({ color: 0xffd9a2, side: THREE.DoubleSide });
  M.shade = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.45, metalness: 0.4, side: THREE.DoubleSide });
  M.glass = new THREE.MeshPhysicalMaterial({ color: 0xdfeee4, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
  M.soil = new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 1 });
  M.root = new THREE.MeshStandardMaterial({ color: 0xe9dcc3, roughness: 0.7 });
  M.water = new THREE.MeshStandardMaterial({ color: 0x9fd7ff, roughness: 0.1, transparent: true, opacity: 0.8 });
  M.sap = new THREE.MeshStandardMaterial({ color: 0x7be38f, emissive: 0x2f7a3e, emissiveIntensity: 0.6, roughness: 0.2, transparent: true, opacity: 0.72 });
  M.drop = new THREE.MeshBasicMaterial({ color: 0xc9f7c8 });
  M.pipe = new THREE.MeshStandardMaterial({ color: 0x2a2e2a, roughness: 0.35, metalness: 0.6 });
  M.burlap = new THREE.MeshStandardMaterial({ color: 0x6d5a40, roughness: 0.95 });
  for (const k of Object.keys(M)) lit(M[k]);
  M.shadow = new THREE.ShadowMaterial({ opacity: 0.45 });
}
const cyl = (rt, rb, h, seg = 32) => new THREE.CylinderGeometry(rt, rb, h, seg);
function mesh(g, m, x = 0, y = 0, z = 0, cast = true) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; return o; }
function plinth(parent, x, z, h, r = 0.2) { const g = new THREE.Group(); g.position.set(x, 0, z); g.add(mesh(cyl(r, r * 1.08, h, 48), M.plinth, 0, h / 2)); g.add(mesh(cyl(r * 1.02, r * 1.02, 0.018, 48), M.cap, 0, h + 0.009)); parent.add(g); return h + 0.018; }
// a hanging lamp; returns a light slot the moving spotlights use
const LAMPS = [];
function pendant(parent, x, y, z, aim, power = 1, small) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); const k = small ? 0.62 : 1;
  g.add(mesh(cyl(0.004, 0.004, 3.2 - y), M.dark, 0, (3.2 - y) / 2, 0, false));
  const shade = new THREE.LatheGeometry([[0.03, 0.07], [0.05, 0.05], [0.1, -0.02], [0.12, -0.06]].map(([x, y]) => new THREE.Vector2(x * k, y * k)), 32);
  g.add(mesh(shade, M.shade, 0, 0, 0, false)); const inner = new THREE.Mesh(shade, M.inner); inner.scale.set(0.97, 0.99, 0.97); inner.position.y = -0.002; g.add(inner);
  const bulb = mesh(new THREE.SphereGeometry(0.03 * k, 16, 12), M.bulb, 0, -0.035 * k, 0, false); g.add(bulb);
  const L = { pos: new THREE.Vector3(), aim: aim.clone(), power, k: 1, obj: g, bulb }; g.updateMatrixWorld(true); L.pos.copy(bulb.getWorldPosition(new THREE.Vector3())); LAMPS.push(L); return L;
}
function sprite(draw) { const t = canvasTex(128, 128, draw); return new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }); }

// ------------------------------------------------------------------ the world
export async function startWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const DPR = Math.min(devicePixelRatio || 1, MOB ? 1.5 : 1.75); renderer.setPixelRatio(DPR);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = !MOB; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x050605); scene.fog = new THREE.FogExp2(0x050605, MOB ? 0.06 : 0.052);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.3;
  const cam = new THREE.PerspectiveCamera(40, 1, 0.03, 48);
  MAT_HOOK.fn = m => lit(m); mats();
  scene.add(new THREE.HemisphereLight(0xfff0dc, 0x15110c, 0.95));
  const sun = new THREE.DirectionalLight(0xffe2bc, 0.55); sun.position.set(0.6, 4, 2); scene.add(sun);
  const spots = [0, 1].map(i => { const s = new THREE.SpotLight(0xffd8a6, 0, 4.5, 0.62, 0.75, 1.6); if (i === 0 && !MOB) { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.01; s.shadow.camera.near = 0.1; s.shadow.camera.far = 4; } scene.add(s, s.target); return s; });
  const camFill = new THREE.PointLight(0xffe7c8, 0.5, 3.2, 1.5); scene.add(camFill);

  buildRoom(scene, renderer.capabilities.getMaxAnisotropy());
  // shelf buds: a few dozen baked genomes, repeated thousands of times
  const R = rng(3), protos = [];
  for (let i = 0; i < (MOB ? 12 : 18); i++) { const G = await BUDG.sample('shelf' + i), r = R(); protos.push(bakeBud(G, r < 0.36 ? 4 : r < 0.6 ? 3 : r < 0.82 ? 2.2 : 1.3, { lod: 1 })); }
  const shelfMat = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { sway: true, soil: true });
  const chunks = buildShelves(scene, protos, shelfMat);

  // ---------------------------------------------------------------- stations
  const slots = []; // where your bud stands: { obj, stage, size, bud, look }
  const slot = (parent, x, y, z, stage, o = {}) => { const g = new THREE.Group(); g.position.set(x, y, z); if (o.ry) g.rotation.y = o.ry; parent.add(g); const s = { obj: g, stage, size: o.size || 1.6, pot: o.pot !== false, bud: null, z: z + (parent.position ? parent.position.z : 0), awake: 1, talk: 0 }; slots.push(s); return s; };
  const W = scene;
  // hero: a plinth in the aisle under one lamp
  const ST = {};
  { const h = plinth(W, 0.32, -7, 0.64, 0.17); ST.hero = slot(W, 0.32, h + 0.072 * 1.6, -7, 1.15); ST.heroLamp = pendant(W, 0.32, 1.38, -7, V(0.32, 0.8, -7), 1.25); }
  // planting bench
  { const B = new THREE.Group(); B.position.set(0.48, 0, -21); W.add(B);
    B.add(mesh(new THREE.BoxGeometry(0.95, 0.045, 0.52), M.wood, 0, 0.8)); for (const [x, z] of [[-0.42, -0.22], [0.42, -0.22], [-0.42, 0.22], [0.42, 0.22]]) B.add(mesh(new THREE.BoxGeometry(0.04, 0.8, 0.04), M.wood, x, 0.4, z));
    B.add(mesh(new THREE.BoxGeometry(0.88, 0.03, 0.46), M.wood, 0, 0.22, 0));
    const bag = mesh(new THREE.CapsuleGeometry(0.075, 0.08, 6, 16), M.burlap, 0.32, 0.9, -0.1); bag.scale.set(1, 0.85, 0.75); B.add(bag);
    const jar = mesh(cyl(0.045, 0.045, 0.11), M.glass, -0.3, 0.878, 0.08, false); B.add(jar); const seeds = mesh(cyl(0.04, 0.04, 0.045), M.soil, -0.3, 0.846, 0.08); B.add(seeds);
    ST.plant = slot(B, 0.0, 0.8225 + 0.072 * 1.6, 0.02, 4); ST.plantLamp = pendant(W, 0.48, 1.75, -21, V(0.48, 1.0, -21), 1.2); }
  // the five stages on one long bench
  ST.stages = []; const SZ = [-27, -29, -31, -33, -35];
  { const B = new THREE.Group(); B.position.set(-0.72, 0, -31); W.add(B); B.add(mesh(new THREE.BoxGeometry(0.34, 0.04, 9.4), M.wood, 0, 0.665, 0)); for (const z of [-4.5, -1.5, 1.5, 4.5]) for (const x of [-0.14, 0.14]) B.add(mesh(new THREE.BoxGeometry(0.035, 0.645, 0.035), M.dark, x, 0.3225, z));
    SZ.forEach((z, i) => { ST.stages.push(slot(W, -0.72, 0.685 + 0.072 * 1.3, z, i, { size: 1.3 })); const L = pendant(W, -0.72, 1.5, z, V(-0.72, 0.8, z), 0.9, true); L.stage = i; ST['sl' + i] = L; }); }
  // care: a glass pot, a watering can, a lamp for sunlight
  { const C = new THREE.Group(); C.position.set(0.5, 0, -41); W.add(C);
    C.add(mesh(cyl(0.3, 0.3, 0.04, 48), M.wood, 0, 0.74)); C.add(mesh(cyl(0.035, 0.05, 0.72), M.dark, 0, 0.36)); C.add(mesh(cyl(0.2, 0.22, 0.02, 40), M.dark, 0, 0.01));
    const gp = new THREE.LatheGeometry([[0.001, 0], [0.085, 0], [0.098, 0.15], [0.104, 0.155]].map(([x, y]) => new THREE.Vector2(x, y)), 40);
    C.add(mesh(gp, M.glass, 0, 0.76, 0, false)); C.add(mesh(cyl(0.064, 0.058, 0.13, 32), M.soil, 0, 0.76 + 0.067, 0)); const top = mesh(cyl(0.097, 0.097, 0.012, 40), M.soil, 0, 0.76 + 0.134, 0); C.add(top);
    ST.careRoots = new THREE.Group(); ST.careRoots.position.set(0, 0.76 + 0.138, 0); C.add(ST.careRoots);
    ST.care = slot(C, 0, 0.76 + 0.14, 0, 2, { pot: false });
    // watering can on a pivot so it can pour
    const can = new THREE.Group(); can.position.set(0.32, 1.18, 0.04); C.add(can); ST.can = can;
    can.add(mesh(cyl(0.06, 0.066, 0.12, 32), M.can, 0, 0, 0)); can.add(mesh(cyl(0.061, 0.061, 0.008, 32), M.metal, 0, 0.062, 0));
    const sp = mesh(cyl(0.008, 0.012, 0.2, 12), M.can, -0.12, 0.02, 0); sp.rotation.z = Math.PI / 2 - 0.55; can.add(sp);
    const rose = mesh(cyl(0.022, 0.01, 0.03, 16), M.metal, -0.205, 0.075, 0); rose.rotation.z = Math.PI / 2 - 0.55; can.add(rose);
    const hd = mesh(new THREE.TorusGeometry(0.05, 0.007, 8, 24, Math.PI), M.can, 0.035, 0.07, 0); hd.rotation.z = -0.3; can.add(hd);
    ST.spout = new THREE.Object3D(); ST.spout.position.set(-0.215, 0.085, 0); can.add(ST.spout);
    ST.careLamp = pendant(W, 0.5, 1.55, -41, V(0.5, 0.9, -41), 1.0);
    ST.water = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0045, 8, 6), M.water, 36); ST.water.frustumCulled = false; W.add(ST.water); ST.wdrops = Array.from({ length: 36 }, (_, i) => ({ t0: -9, p: V(), v: V() })); ST.soilTopY = 0.76 + 0.14; }
  // the garden: a raised bed of 48 other buds
  ST.garden = []; { const B = new THREE.Group(); B.position.set(0, 0, -49.5); W.add(B);
    B.add(mesh(new THREE.BoxGeometry(1.9, 0.42, 3.6), M.wood, 0, 0.21, 0)); B.add(mesh(new THREE.BoxGeometry(1.82, 0.02, 3.52), M.soil, 0, 0.425, 0));
    const gm = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { sway: true }), RG = rng(42);
    for (let i = 0; i < 48; i++) {
      const G = await BUDG.sample('garden' + i), st = [1.2, 2, 2.6, 3.3, 4, 4][i % 6] + RG() * 0.3;
      const g = new THREE.Mesh(bakeBud(G, Math.min(4, st), { lod: 1, size: 1.25 }), gm); const col = i % 6, row = Math.floor(i / 6);
      g.position.set(-0.72 + col * 0.29 + (RG() - 0.5) * 0.08, 0.435, -1.55 + row * 0.44 + (RG() - 0.5) * 0.1); g.userData = { G, st: Math.min(4, st) }; B.add(g); ST.garden.push(g);
    }
    ST.gardenLamps = [pendant(W, 0, 1.9, -48.3, V(0, 0.5, -48.3), 1.1), pendant(W, 0, 1.9, -50.7, V(0, 0.5, -50.7), 1.1)];
    // speech bubbles and hearts that drift up out of the garden
    const bub = sprite((g, w, h) => { g.fillStyle = '#F1EDE4'; g.beginPath(); g.roundRect(8, 22, 112, 70, 30); g.fill(); g.beginPath(); g.moveTo(40, 88); g.lineTo(30, 112); g.lineTo(62, 90); g.fill(); g.fillStyle = '#1b1d1a'; for (const x of [40, 64, 88]) { g.beginPath(); g.arc(x, 57, 8, 0, 7); g.fill(); } });
    const heart = sprite((g) => { g.fillStyle = '#F2A7B6'; g.beginPath(); g.moveTo(64, 108); g.bezierCurveTo(8, 70, 18, 14, 64, 40); g.bezierCurveTo(110, 14, 120, 70, 64, 108); g.fill(); });
    const sun = sprite((g) => { g.fillStyle = '#F2C14E'; g.beginPath(); g.arc(64, 64, 22, 0, 7); g.fill(); g.strokeStyle = '#F2C14E'; g.lineWidth = 8; g.lineCap = 'round'; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(64 + Math.cos(a) * 34, 64 + Math.sin(a) * 34); g.lineTo(64 + Math.cos(a) * 48, 64 + Math.sin(a) * 48); g.stroke(); } });
    ST.floaters = []; for (let i = 0; i < 14; i++) { const s = new THREE.Sprite([bub, heart, sun][i % 3].clone()); s.scale.setScalar(0.001); B.add(s); ST.floaters.push({ s, t0: -10, dur: 2.6, from: null }); }
    ST.gardenGroup = B; }
  // cross-pollination: two blooms face each other, the child grows between them
  { const hA = plinth(W, -0.46, -57.2, 0.7, 0.15), hB = plinth(W, 0.46, -57.2, 0.7, 0.15), hC = plinth(W, 0, -56.75, 0.5, 0.14);
    ST.xa = slot(W, -0.46, hA + 0.072 * 1.4, -57.2, 4, { size: 1.4, ry: 0.5 }); ST.xb = slot(W, 0.46, hB + 0.072 * 1.4, -57.2, 4, { size: 1.4, ry: -0.5 }); ST.xc = slot(W, 0, hC + 0.072 * 1.4, -56.7, 0, { size: 1.4 });
    ST.xa.fixed = true; ST.xb.fixed = true; ST.xc.fixed = true;
    ST.crossLamp = pendant(W, 0, 1.7, -57, V(0, 0.9, -57), 1.2);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(90 * 3), 3));
    ST.pollen = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xF2C14E, size: 0.014, transparent: true, opacity: 0.95, depthWrite: false })); ST.pollen.frustumCulled = false; W.add(ST.pollen); ST.burst = -10; }
  // nutrients: a tank of sap that feeds the greenhouse, pipes along the shelves, drops that run when trades come in
  { const T = new THREE.Group(); T.position.set(0.82, 0, -63.2); W.add(T);
    T.add(mesh(cyl(0.25, 0.27, 0.1, 48), M.dark, 0, 0.05)); T.add(mesh(cyl(0.22, 0.22, 0.95, 48), M.glass, 0, 0.575, 0, false)); T.add(mesh(cyl(0.235, 0.235, 0.05, 48), M.dark, 0, 1.07));
    const liq = mesh(cyl(0.205, 0.205, 1, 40), M.sap, 0, 0.1, 0, false); liq.geometry.translate(0, 0.5, 0); liq.position.y = 0.11; liq.scale.y = 0.4; T.add(liq); ST.sap = liq;
    const path = new THREE.CatmullRomCurve3([V(0.82, 1.09, -63.2), V(0.82, 1.42, -63.2), V(1.0, 1.52, -63.0), V(1.16, 1.53, -62.4), V(1.18, 1.53, -58), V(1.18, 1.53, -52)]);
    W.add(mesh(new THREE.TubeGeometry(path, 120, 0.016, 10), M.pipe, 0, 0, 0, false)); ST.path = path;
    const path2 = new THREE.CatmullRomCurve3([V(0.82, 1.09, -63.2), V(0.9, 1.3, -63.6), V(1.1, 1.03, -64.2), V(1.18, 1.03, -66), V(1.18, 1.03, -74)]);
    W.add(mesh(new THREE.TubeGeometry(path2, 120, 0.016, 10), M.pipe, 0, 0, 0, false)); ST.path2 = path2;
    ST.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.02, 10, 8), M.drop, 80); ST.drops.frustumCulled = false; W.add(ST.drops); ST.flow = 0.35; ST.level = 0.4;
    ST.tankLamp = pendant(W, 0.55, 1.85, -63, V(0.8, 0.6, -63.2), 1.0); }
  // talk: a stool, close up
  { const S = new THREE.Group(); S.position.set(-0.36, 0, -69); W.add(S); S.add(mesh(cyl(0.17, 0.17, 0.045, 40), M.wood, 0, 0.84));
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3, l = mesh(cyl(0.016, 0.02, 0.86, 10), M.wood, Math.cos(a) * 0.12, 0.42, Math.sin(a) * 0.12); l.rotation.z = Math.cos(a) * 0.12; l.rotation.x = -Math.sin(a) * 0.12; S.add(l); }
    ST.talk = slot(S, 0, 0.8625 + 0.072 * 1.6, 0, 2.3); ST.talkLamp = pendant(W, -0.36, 1.65, -69, V(-0.36, 1.0, -69), 1.0);
    const zz = sprite(g => { g.strokeStyle = '#F1EDE4'; g.lineWidth = 12; g.lineJoin = 'round'; g.beginPath(); g.moveTo(34, 38); g.lineTo(94, 38); g.lineTo(34, 92); g.lineTo(94, 92); g.stroke(); });
    ST.zs = []; for (let i = 0; i < 3; i++) { const s = new THREE.Sprite(zz.clone()); s.scale.setScalar(0.001); W.add(s); ST.zs.push(s); } }
  // ownership: under glass
  { const h = plinth(W, 0.34, -75, 0.8, 0.21); ST.own = slot(W, 0.34, h + 0.072 * 1.6, -75, 4);
    const dome = new THREE.LatheGeometry([[0.001, 0.62], [0.03, 0.62], [0.03, 0.59], [0.09, 0.55], [0.15, 0.46], [0.18, 0.32], [0.185, 0.0]].map(([x, y]) => new THREE.Vector2(x * 1.2, y * 1.32)), 48);
    ST.cloche = mesh(dome, M.glass, 0.34, h, -75, false); ST.clocheY = h; W.add(ST.cloche); const knob = mesh(new THREE.SphereGeometry(0.034, 16, 12), M.glass, 0, 0.84, 0, false); ST.cloche.add(knob);
    ST.ownLamp = pendant(W, 0.34, 1.8, -75, V(0.34, 1.0, -75), 1.1); }
  // the end: one bud in bloom
  { const h = plinth(W, 0, -84.5, 0.8, 0.22); ST.end = slot(W, 0, h + 0.072 * 1.6, -84.5, 3.3); ST.endLamp = pendant(W, 0, 1.7, -84.5, V(0, 1.0, -84.5), 1.3); }
  // shadow catchers on the floor under the stations
  for (const [x, z, w, d] of [[0.32, -7, 1.4, 1.4], [0.48, -21, 1.6, 1.2], [-0.72, -31, 1.2, 10], [0.5, -41, 1.4, 1.4], [0, -57, 2, 1.6], [-0.36, -69, 1.2, 1.2], [0.34, -75, 1.2, 1.2], [0, -84.5, 1.4, 1.4]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), M.shadow); p.rotation.x = -Math.PI / 2; p.position.set(x, 0.002, z); p.receiveShadow = true; W.add(p); }

  // dust in the light
  const DN = MOB ? 500 : 1100, dpos = new Float32Array(DN * 3), dseed = new Float32Array(DN * 4), DR = rng(5);
  for (let i = 0; i < DN; i++) dseed.set([DR(), DR(), DR(), DR()], i * 4);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const dust = new THREE.Points(dg, lit(new THREE.PointsMaterial({ color: 0xffe9c8, size: 0.011, transparent: true, opacity: 0.55, depthWrite: false }))); dust.frustumCulled = false; scene.add(dust);

  // ---------------------------------------------------------------- your bud, at every station
  let HERO = null;
  function place(s, G) {
    if (s.bud) { s.obj.remove(s.bud.group); s.bud = null; }
    if (!G) return; const b = new Bud3D(G, { stage: s.stage, size: s.size, pot: s.pot }); b.awake = s.awake; s.obj.add(b.group); s.bud = b;
  }
  function setGenome(G) { HERO = G; for (const s of slots) if (!s.fixed) place(s, G); if (!ST.xa.bud || ST.xa.auto) { ST.xa.auto = true; place(ST.xa, G); } if (INTRO.on && ST.hero.bud) introState(INTRO.t, true); }

  // ---------------------------------------------------------------- camera: keyframes per section, eased between, held while you read
  const KF = {
    top: { p: V(-0.02, 1.03, -6.0), t: V(0.3, 0.86, -7.02), sx: 0.2 },
    soil: { p: V(0.62, 1.42, -12.4), t: V(-1.6, 1.15, -14.6), sx: -0.2, m: { p: V(0.98, 1.45, -11.6), t: V(-1.6, 1.12, -15.2) } },
    plant: { p: V(-0.48, 1.3, -19.6), t: V(0.47, 1.02, -21.0), sx: 0.24 },
    st0: { p: V(0.02, 0.98, -26.45), t: V(-0.72, 0.8, -27.0), sx: -0.2 },
    st1: { p: V(0.04, 1.02, -28.4), t: V(-0.72, 0.84, -29.0), sx: -0.2 },
    st2: { p: V(0.08, 1.07, -30.35), t: V(-0.72, 0.9, -31.0), sx: -0.2 },
    st3: { p: V(0.12, 1.12, -32.3), t: V(-0.72, 0.97, -33.0), sx: -0.2 },
    st4: { p: V(0.16, 1.18, -34.25), t: V(-0.72, 1.04, -35.0), sx: -0.2 },
    care: { p: V(-0.5, 1.26, -39.75), t: V(0.5, 1.0, -41.0), sx: 0.24 },
    garden: { p: V(0.0, 1.95, -46.75), t: V(0.0, 0.45, -49.7), sx: 0.17 },
    cross: { p: V(0.12, 1.5, -54.45), t: V(0.0, 1.02, -57.0), sx: 0.21 },
    nutrients: { p: V(-0.62, 1.45, -60.9), t: V(0.78, 0.92, -63.3), sx: 0.2 },
    talk: { p: V(0.26, 1.24, -68.05), t: V(-0.36, 1.14, -69.0), sx: -0.22 },
    own: { p: V(-0.42, 1.36, -73.35), t: V(0.34, 1.08, -75.0), sx: 0.24 },
    faq: { p: V(0.15, 1.55, -77.4), t: V(0.0, 1.2, -88), sx: 0.2, m: { p: V(0.12, 1.6, -78.4), t: V(0.0, 1.25, -88) } },
    end: { p: V(0.0, 1.5, -81.7), t: V(0.0, 1.36, -84.5), sx: 0, sy: -0.1 }
  };
  let secs = [], keys = [];
  function collect() { secs = [...document.querySelectorAll('[data-cam]')]; keys = secs.map(s => KF[s.dataset.cam] || KF.top); }
  const mob = () => innerWidth < 760;
  function framed(k) { // phones: step back and lift the subject into the top half
    if (!mob()) return { p: k.p, t: k.t, sx: k.sx, sy: k.sy || 0 };
    if (k.m) return { p: k.m.p, t: k.m.t, sx: 0, sy: 0.17 };
    const d = k.p.clone().sub(k.t), p = k.t.clone().add(d.multiplyScalar(1.5)).add(V(0, 0.08, 0));
    p.x = clamp(p.x, -1.05, 1.05); p.y = clamp(p.y, 0.35, 2.4); return { p, t: k.t, sx: 0, sy: 0.17 };
  }
  const cr = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); };
  const crV = (A, B, C, D, t, out) => out.set(cr(A.x, B.x, C.x, D.x, t), cr(A.y, B.y, C.y, D.y, t), cr(A.z, B.z, C.z, D.z, t));
  const want = { p: V(0, 1.6, 4), t: V(0, 1.2, -30), sx: 0, sy: 0 }, now = { p: V(0, 1.6, 4), t: V(0, 1.2, -30), sx: 0, sy: 0 };
  const SEC = {}; // per-section progress for the page-driven animations
  function scrollTarget() {
    if (!secs.length) collect(); const vh = innerHeight; let i = 0, f = 0;
    secs.forEach((s, j) => { const r = s.getBoundingClientRect(); SEC[s.dataset.cam] = clamp((vh * 0.6 - r.top) / Math.max(1, r.height), 0, 1); if (r.top <= vh * 0.5) { i = j; f = clamp((vh * 0.5 - r.top) / Math.max(1, r.height), 0, 1); } });
    const hold = +(secs[i] && secs[i].dataset.hold || 0.5), e = i >= secs.length - 1 ? 0 : sstep(hold, 1, f);
    const K = j => framed(keys[clamp(j, 0, keys.length - 1)]);
    const a = K(i - 1), b = K(i), c = K(i + 1), d = K(i + 2);
    crV(a.p, b.p, c.p, d.p, e, want.p); crV(a.t, b.t, c.t, d.t, e, want.t); want.sx = lerp(b.sx, c.sx, e); want.sy = lerp(b.sy, c.sy, e);
    return { i, e, cam: secs[i] && secs[i].dataset.cam };
  }

  // ---------------------------------------------------------------- the intro film: lights on row by row, down the aisle, a seed wakes up
  const params = new URLSearchParams(location.search); let seen = false; try { seen = sessionStorage.getItem('bud:intro') === '1'; } catch (e) { }
  const INTRO = { on: !RM && (params.has('intro') || (!seen && !location.hash)) && !params.has('nointro'), t: 0, dur: 9.4, skip: false };
  const IK = [
    [0.0, V(0, 1.66, 4.6), V(0, 1.3, -30), 0, 0],
    [2.7, V(0, 1.5, 1.6), V(0.05, 1.12, -24), 0, 0],
    [5.0, V(0.14, 1.06, -5.1), V(0.32, 0.86, -7.0), 0, 0],
    [7.3, V(0.25, 0.98, -6.42), V(0.32, 0.9, -7.0), 0, 0],
    [9.4, null, null, null, 0]
  ];
  function introCam(t) {
    let k = 0; while (k < IK.length - 2 && t > IK[k + 1][0]) k++;
    const A = IK[k], B = IK[k + 1], e = ease(clamp((t - A[0]) / (B[0] - A[0]), 0, 1)), hero = framed(KF.top);
    const Bp = B[1] || hero.p, Bt = B[2] || hero.t, Bs = B[3] == null ? hero.sx : B[3], Bsy = B[1] ? 0 : hero.sy;
    want.p.copy(A[1]).lerp(Bp, e); want.t.copy(A[2]).lerp(Bt, e); want.sx = lerp(A[3], Bs, e); want.sy = lerp(A[4], Bsy, e);
  }
  function introState(t, snap) {
    U.uOn.value = t < 0.7 ? -10 : lerp(0, 34, ease(clamp((t - 0.7) / 2.6, 0, 1))) + Math.max(0, t - 3.3) * 60;
    ST.heroLamp.k = t < 4.2 ? 0 : t < 4.75 ? (Math.sin(t * 90) > 0.2 ? 1 : 0.15) : 1;
    const s = ST.hero; s.awake = t < 5.15 ? 0 : 1; if (s.bud) { s.bud.awake = snap ? s.awake : lerp(s.bud.awake, s.awake, 0.25); s.bud.setStage(lerp(0, 1.15, ease(clamp((t - 5.6) / 1.7, 0, 1)))); }
  }
  function endIntro() {
    if (!INTRO.on) return; INTRO.on = false; try { sessionStorage.setItem('bud:intro', '1'); } catch (e) { }
    U.uOn.value = 400; ST.heroLamp.k = 1; const s = ST.hero; s.awake = 1; if (s.bud) { s.bud.awake = 1; s.bud.setStage(s.stage); }
    document.dispatchEvent(new CustomEvent('budw:intro', { detail: { done: true } }));
  }
  function skip() { if (INTRO.on && INTRO.t < INTRO.dur - 0.9) INTRO.t = INTRO.dur - 0.9; }

  // ---------------------------------------------------------------- input: the cursor is something to look at, and fast moves blow wind
  const mouse = { x: 0, y: 0, v: 0, at: -9, has: false }, ray = new THREE.Raycaster(), lookPt = new THREE.Vector3();
  let gHover = null;
  const busy = t => t && t.closest && t.closest('.panel,.nav,a,button,input,summary,.rail,.tape,.hin,.live');
  addEventListener('pointermove', e => {
    const nx = e.clientX / innerWidth * 2 - 1, ny = -(e.clientY / innerHeight) * 2 + 1; mouse.v += Math.hypot(nx - mouse.x, ny - mouse.y); mouse.x = nx; mouse.y = ny; mouse.at = performance.now() / 1000; mouse.has = true;
    // the garden bed: point at a bud to meet it
    let hit = null; if (!INTRO.on && Math.abs(now.p.z + 47.5) < 6 && !busy(e.target)) { ray.setFromCamera({ x: nx, y: ny }, cam); const h = ray.intersectObjects(ST.garden, false)[0]; hit = h ? h.object : null; }
    if (hit !== gHover) { gHover = hit; api.onGarden && api.onGarden(hit && hit.userData, e.clientX, e.clientY); } else if (hit && api.onGarden) api.onGarden(hit.userData, e.clientX, e.clientY);
  }, { passive: true });
  addEventListener('click', e => { if (gHover && !busy(e.target) && api.onGardenClick) api.onGardenClick(gHover.userData.G); });

  // ---------------------------------------------------------------- state the page can drive
  const S = { plantFrom: 0, plantTo: 4, plantT0: -9, plantDur: 2.8, careStage: 2, careWater: 0.4, careSun: 0.4, careRoots: 1, lapse: null, flow: 0.35, level: 0.4, talk: 'asleep', crossT0: -9, xGrow: 0 };
  function rootsBuild(k) { // roots in the glass pot, longer with a bigger bag
    const g = ST.careRoots; while (g.children.length) { const c = g.children.pop(); c.geometry.dispose(); }
    const RR = rng(11); for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + RR(), L = 0.05 + 0.08 * k * (0.6 + RR() * 0.6), pts = [V(0, 0, 0)];
      for (let j = 1; j <= 5; j++) { const u = j / 5, rr = 0.05 + 0.032 * Math.min(1, u * 2.5); pts.push(V(Math.cos(a + u * 0.6) * rr + (RR() - 0.5) * 0.006, -L * u * 1.2, Math.sin(a + u * 0.6) * rr + (RR() - 0.5) * 0.006)); }
      const c = new THREE.CatmullRomCurve3(pts); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 16, 0.0028 * (1.2 - i * 0.05), 5), M.root)); }
  }
  rootsBuild(1);

  // ---------------------------------------------------------------- size + loop
  function resize() {
    const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); cam.aspect = w / h;
    cam.fov = w / h < 1 ? clamp(2 * Math.atan(Math.tan((52 / 2) * Math.PI / 180) / (w / h)) * 180 / Math.PI, 40, 78) : 40; cam.updateProjectionMatrix(); collect();
  }
  addEventListener('resize', resize); resize();
  let last = performance.now(), T = 0, slow = 0, run = true, frames = 0;
  document.addEventListener('visibilitychange', () => { last = performance.now(); });
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  function frame(nowMs) {
    if (!run) return; requestAnimationFrame(frame); if (document.hidden) return;
    let dt = Math.min(0.05, (nowMs - last) / 1000); last = nowMs; T += dt; frames++; U.uTime.value = T;
    // quality guard: if frames stay slow, render fewer pixels
    if (dt > 0.045) slow++; else slow = Math.max(0, slow - 1); if (slow > 50 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); resize(); slow = 0; }
    // where the camera wants to be
    let cur = { cam: 'top' };
    if (INTRO.on) { if (!INTRO.frozen) INTRO.t += dt * (INTRO.skip ? 6 : 1); introCam(INTRO.t); introState(INTRO.t); if (INTRO.t >= INTRO.dur) endIntro(); now.p.copy(want.p); now.t.copy(want.t); now.sx = want.sx; now.sy = want.sy; }
    else { cur = scrollTarget(); const f = INTRO.snap ? 1 : 1 - Math.exp(-dt * (RM ? 30 : 4.2)); now.p.lerp(want.p, f); now.t.lerp(want.t, f); now.sx = lerp(now.sx, want.sx, f); now.sy = lerp(now.sy, want.sy, f); }
    cam.position.copy(now.p); cam.lookAt(now.t);
    const w = innerWidth, h = innerHeight; cam.setViewOffset(w, h, -now.sx * w, now.sy * h, w, h);
    camFill.position.copy(now.p).add(tmp.set(0, 0.3, 0));
    // wind from the cursor
    U.uWind.value = lerp(U.uWind.value, clamp(mouse.v * 6, 0, 2.2), 1 - Math.exp(-dt * 3)); mouse.v *= Math.exp(-dt * 4);
    // the look point: where the cursor points, a little in front of the camera
    if (mouse.has && T - mouse.at < 4 && !mob()) { ray.setFromCamera({ x: mouse.x, y: mouse.y }, cam); lookPt.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 1.1); } else lookPt.copy(cam.position);
    // shelves near the camera only
    const cz = now.p.z, far = MOB ? 22 : 29; for (const c of chunks) { const v = c.z1 < cz + 3 && c.z0 > cz - far; for (const m of c.meshes) m.visible = v; }
    // page-driven pieces
    U.uSoil.value = sstep(0.12, 0.78, SEC.soil || 0);
    const ownK = sstep(0.05, 0.55, SEC.own || 0); ST.cloche.position.y = ST.clocheY + (1 - ownK) * 1.9; ST.cloche.visible = ownK > 0.02;
    if (!INTRO.on) ST.end.stage = lerp(3.25, 4, sstep(0.15, 0.75, SEC.end || 0));
    // stage bench: the lamp over the stage you are reading
    const stIdx = cur.cam && cur.cam.startsWith('st') ? +cur.cam[2] : -1;
    for (let i = 0; i < 5; i++) { const L = ST['sl' + i]; L.k = lerp(L.k, stIdx === i ? 1.35 : stIdx >= 0 ? 0.45 : 0.8, 1 - Math.exp(-dt * 5)); }
    // planting: grow from seed to the chosen stage
    { const k = ease(clamp((T - S.plantT0) / S.plantDur, 0, 1)); ST.plant.stage = lerp(S.plantFrom, S.plantTo, k); }
    // care: time-lapse, water, sun, roots
    if (S.lapse) { const L = S.lapse, u = clamp((T - L.t0) / L.dur, 0, 1), st = L.onTick ? L.onTick(u) : null; ST.care.stage = st == null ? 4 * u : st; if (u >= 1) { S.lapse = null; L.onEnd && L.onEnd(); } }
    ST.careLamp.k = 0.35 + S.careSun * 1.1;
    if (Math.abs(-41 - cz) < 12) { const pour = 0.5 + 0.5 * Math.sin(T * 1.3); ST.can.rotation.z = 0.12 + pour * 0.5 * (0.35 + S.careWater);
      const m4 = new THREE.Matrix4(), sp = ST.spout.getWorldPosition(tmp), rate = pour > 0.55 ? 10 + S.careWater * 40 : 0;
      for (const d of ST.wdrops) { if (T - d.t0 > 0.9 && Math.random() < rate * dt / 6) { d.t0 = T; d.p.copy(sp); d.v.set(-0.25 - Math.random() * 0.1, -0.05, (Math.random() - 0.5) * 0.06); } }
      ST.wdrops.forEach((d, i) => { const a = T - d.t0; let y = d.p.y + d.v.y * a - 4.9 * a * a, on = a < 0.9 && y > ST.soilTopY; m4.makeTranslation(d.p.x + d.v.x * a, Math.max(y, ST.soilTopY), d.p.z + d.v.z * a); if (!on) m4.scale(tmp2.set(0.001, 0.001, 0.001)); ST.water.setMatrixAt(i, m4); });
      ST.water.instanceMatrix.needsUpdate = true; ST.water.visible = true; } else ST.water.visible = false;
    // nutrients
    ST.sap.scale.y = lerp(ST.sap.scale.y, 0.06 + 0.86 * S.level, 1 - Math.exp(-dt * 2));
    // cross: child grows after a burst of pollen
    if (ST.xc.bud) { const k = clamp((T - S.crossT0 - 1.4) / 2.4, 0, 1); ST.xc.stage = S.xGrow ? 4 * ease(k) : ST.xc.stage; }
    // talk
    ST.talk.awake = S.talk === 'asleep' ? 0 : 1; ST.talk.talk = S.talk === 'speaking' ? 1 : 0;

    // animate the buds that are close
    for (const s of slots) {
      if (!s.bud) continue; const near = Math.abs(s.obj.getWorldPosition(tmp2).z - cz) < 14; s.obj.visible = near; if (!near) continue;
      if (s !== ST.hero || !INTRO.on) { s.bud.setStage(s.stage); s.bud.awake = lerp(s.bud.awake, s.awake, 1 - Math.exp(-dt * 6)); }
      s.bud.talk = lerp(s.bud.talk, s.talk || 0, 1 - Math.exp(-dt * 8));
      s.bud.update(T, lookPt, dt, U.uWind.value);
    }
    // garden faces turn toward you
    if (Math.abs(-49.5 - cz) < 16) {
      for (const g of ST.garden) { g.getWorldPosition(tmp); const a = Math.atan2(cam.position.x - tmp.x, cam.position.z - tmp.z); g.rotation.y = lerp(g.rotation.y, clamp(a, -1.2, 1.2), 1 - Math.exp(-dt * 3)); const sc = lerp(g.scale.x, g === gHover ? 1.22 : 1, 1 - Math.exp(-dt * 10)); g.scale.setScalar(sc); }
      for (const f of ST.floaters) {
        let u = (T - f.t0) / f.dur; if (u > 1 || u < 0) { if (Math.random() < dt * 0.9) { const g = ST.garden[Math.floor(Math.random() * ST.garden.length)]; f.from = g.position.clone().add(V(0, 0.2 + g.userData.st * 0.07, 0)); f.t0 = T; f.dur = 2.2 + Math.random(); u = 0; } else { f.s.scale.setScalar(0.001); continue; } }
        f.s.position.copy(f.from).add(V(Math.sin(u * 6 + f.t0) * 0.02, u * 0.32, 0)); const sc = 0.075 * sstep(0, 0.15, u) * (1 - sstep(0.75, 1, u)); f.s.scale.setScalar(Math.max(0.001, sc)); f.s.material.opacity = 1 - sstep(0.7, 1, u);
      }
    }
    // pollen
    if (Math.abs(-57 - cz) < 14 && ST.xa.bud && ST.xb.bud) {
      const pa = ST.xa.bud.head.getWorldPosition(V()), pb = ST.xb.bud.head.getWorldPosition(V()), pc = ST.xc.obj.getWorldPosition(V()).add(V(0, 0.05, 0)), arr = ST.pollen.geometry.attributes.position.array;
      const burst = clamp((T - S.crossT0) / 1.6, 0, 1), busy = burst > 0 && burst < 1;
      for (let i = 0; i < 90; i++) { const from = i % 2 ? pa : pb, sp = 0.18 + (i % 7) * 0.03, u = ((T * sp + i * 0.137) % 1); let x, y, z;
        if (busy || i < 30) { const k = busy ? clamp(burst * 1.6 - (i / 90) * 0.6, 0, 1) : u; x = lerp(from.x, pc.x, k); z = lerp(from.z, pc.z, k); y = lerp(from.y, pc.y, k) + Math.sin(k * Math.PI) * 0.16; }
        else { x = from.x + Math.sin(T * 0.7 + i) * 0.07; y = from.y + ((T * 0.05 + i * 0.031) % 0.25) - 0.05; z = from.z + Math.cos(T * 0.6 + i * 1.3) * 0.07; }
        arr[i * 3] = x + Math.sin(i * 12.9 + T) * 0.008; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z; }
      ST.pollen.geometry.attributes.position.needsUpdate = true; ST.pollen.visible = true;
    } else ST.pollen.visible = false;
    // drops along the pipes
    if (Math.abs(-63 - cz) < 15) { const m = new THREE.Matrix4(), n = 80, sp = 0.03 + S.flow * 0.22;
      for (let i = 0; i < n; i++) { const path = i % 2 ? ST.path : ST.path2, u = ((T * sp + i / n * 2) % 1), on = (i / n) < 0.25 + S.flow * 0.75; path.getPointAt(u, tmp); m.makeTranslation(tmp.x, tmp.y, tmp.z); if (!on) m.scale(tmp2.set(0.001, 0.001, 0.001)); ST.drops.setMatrixAt(i, m); }
      ST.drops.instanceMatrix.needsUpdate = true; ST.drops.visible = true; } else ST.drops.visible = false;
    // z's over a sleeping bud
    for (let i = 0; i < ST.zs.length; i++) { const s = ST.zs[i], u = ((T * 0.35 + i / 3) % 1), on = S.talk === 'asleep' && Math.abs(-69 - cz) < 10 && ST.talk.bud; if (!on) { s.scale.setScalar(0.001); continue; }
      const hp = ST.talk.bud.head.getWorldPosition(tmp); s.position.set(hp.x + 0.05 + u * 0.08, hp.y + 0.05 + u * 0.16, hp.z); s.scale.setScalar(0.03 + u * 0.03); s.material.opacity = Math.sin(u * Math.PI); }
    // dust drifts around the camera
    { const a = dg.attributes.position.array; for (let i = 0; i < DN; i++) { const q = i * 4, sx = dseed[q], sy = dseed[q + 1], sz = dseed[q + 2], sp = dseed[q + 3];
        a[i * 3] = (sx - 0.5) * 2.4 + Math.sin(T * 0.3 + sz * 30) * 0.05; a[i * 3 + 1] = ((sy * 2.6 + T * (0.015 + sp * 0.03)) % 2.6) + 0.1; a[i * 3 + 2] = cz - 0.5 - ((((sz * 16 + cz) % 16) + 16) % 16); }
      dg.attributes.position.needsUpdate = true; }
    // the two moving spotlights go to the nearest lamps
    const lookZ = now.t.z * 0.6 + cz * 0.4; const sorted = LAMPS.slice().sort((A, B) => Math.abs(A.pos.z - lookZ) - Math.abs(B.pos.z - lookZ));
    spots.forEach((sp, i) => { const L = sorted[i]; sp.position.copy(L.pos); sp.target.position.copy(L.aim); sp.intensity = 5.2 * L.power * L.k; sp.color.setHex(L === ST.careLamp ? 0xfff0c8 : 0xffd8a6); });
    for (const L of LAMPS) L.bulb.visible = L.k > 0.2;
    renderer.render(scene, cam);
    if (frames === 2) document.dispatchEvent(new CustomEvent('budw:first'));
  }

  // ---------------------------------------------------------------- the card: your bud in a studio, as pixels
  function snapshot(G, stage, w = 600, h = 675) {
    const sc = new THREE.Scene(); sc.environment = scene.environment; sc.environmentIntensity = 0.35;
    sc.add(new THREE.HemisphereLight(0xfff0dc, 0x15110c, 1.1)); const k = new THREE.SpotLight(0xffd8a6, 14, 4, 0.7, 0.8, 1.6); k.position.set(0.2, 1.0, 0.6); k.target.position.set(0, 0.2, 0); sc.add(k, k.target);
    const rim = new THREE.DirectionalLight(0x9fe8b0, 0.9); rim.position.set(-1, 0.8, -1); sc.add(rim);
    const b = new Bud3D(G, { stage, size: 1 }); b.update(2.2, V(0, 0.25, 2), 1); sc.add(b.group);
    const c = new THREE.PerspectiveCamera(30, w / h, 0.01, 10), top = 0.06 + b.H * (0.25 + 0.75 * stemFrac(stage)) + 0.06; c.position.set(0, top * 0.55, 1.05 + top * 0.9); c.lookAt(0, top * 0.45, 0);
    const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace; renderer.setRenderTarget(rt); renderer.setClearColor(0x080a08, 1); renderer.clear(); renderer.render(sc, c);
    const px = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); renderer.setRenderTarget(null); rt.dispose(); b.dispose();
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); g.putImageData(img, 0, 0); return cv;
  }

  // ---------------------------------------------------------------- API for the page
  const api = {
    setGenome, skip, playing: () => INTRO.on,
    plant(stage) { S.plantFrom = 0; S.plantTo = stage == null ? 4 : stage; S.plantT0 = T; S.plantDur = 1.2 + S.plantTo * 0.55; },
    plantStage(stage) { S.plantFrom = ST.plant.stage; S.plantTo = stage; S.plantT0 = T; S.plantDur = 0.9; },
    care(o) { Object.assign(S, { careWater: o.water, careSun: o.sun }); if (o.roots != null && Math.abs(o.roots - S.careRoots) > 0.02) { S.careRoots = o.roots; rootsBuild(o.roots); } if (o.stage != null && !S.lapse) ST.care.stage = o.stage; },
    lapse(dur, onTick, onEnd) { S.lapse = { t0: T, dur, onTick, onEnd }; },
    flow(k, level) { S.flow = clamp(k, 0, 1); S.level = clamp(level, 0, 1); },
    talk(state) { S.talk = state; },
    talkWith(G) { ST.talk.fixed = true; place(ST.talk, G); },
    cross(child, a, b) { place(ST.xa, a); ST.xa.auto = false; place(ST.xb, b); ST.xc.stage = 0; place(ST.xc, child); S.crossT0 = T; S.xGrow = 1; },
    crossIdle(a, b) { if (ST.xa.auto || !ST.xa.bud) place(ST.xa, a); place(ST.xb, b); },
    snapshot, stemFrac,
    _dbg: { intro(t) { INTRO.on = true; INTRO.t = t; INTRO.dur = 9.4; }, freeze(v) { INTRO.frozen = v; }, snap(v) { INTRO.snap = v; }, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, progs: renderer.info.programs.length }), T: () => T },
    pause() { run = false; }, resume() { if (!run) { run = true; last = performance.now(); requestAnimationFrame(frame); } }
  };
  window.BUDW = api;
  // cross parents start as two sample blooms
  place(ST.xb, await BUDG.sample('h451')); ST.xc.stage = 0.25; place(ST.xc, await BUDG.sample('cross-seed'));
  const hero = await BUDG.sample('h43'); setGenome(hero);
  if (INTRO.on) { ST.hero.bud.setStage(0); ST.hero.bud.awake = 0; ST.heroLamp.k = 0; U.uOn.value = -10; } else { U.uOn.value = 400; }
  requestAnimationFrame(frame);
  document.dispatchEvent(new CustomEvent('budw:ready', { detail: { intro: INTRO.on } }));
  return api;
}
