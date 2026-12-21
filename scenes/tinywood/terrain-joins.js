import * as THREE from 'three';
import { LAYER_SHADOW } from '../../engine/core.js';
import { merge } from '../../engine/geo.js';
import { Rng, vnoise, fbm, smoothstep, clamp, lerp } from '../../engine/noise.js';
import * as L from './layout.js';
import { rootTube } from './terrain-edge.js';
import { lobeWeights } from './terrain-surface.js';

// The expansion's joins and structures, drawn by the terrain (DESIGN 13; the plan is layout.js):
//   - the hollow log over the ravine: a bark shell with deep furrows and broken ends, its rotten inside (the tunnel),
//     the tunnel's floor of punky wood and debris, a moss blanket on its back, shelf fungi on its flanks
//   - the two branches leaning onto its ends from the moss (the ways up), bark with moss on their backs
//   - the Glowcap root stair on the heart's cliff: a big root running down the soil in a switchback, its treads
//     knuckles of root wood, thinner roots along its edges
//   - the cave's hood in Glowcap's bank: the vault (dark soil, roots hanging), the soil face over its mouth, the moss lid
//   - roots threading the ravine's walls
// Every walking height comes from the plan (L.LOG.topAt, L.LOG.tunnelAt, L.BEAMS, L.STAIRS.glowcap, L.caveRoofAt).

const TAU = Math.PI * 2;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

function mesh(g, mat, name, shadow = true) {
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  if (shadow) m.layers.enable(LAYER_SHADOW);
  g.computeBoundingSphere();
  return m;
}
const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** splat attributes (the ground's layers) for a moss shell: the area's moss greens */
function paintMoss(g, sheet = 'east') {
  const p = g.attributes.position;
  const s1 = new Float32Array(p.count * 4), s2 = new Float32Array(p.count * 4);
  const w = {};
  for (let i = 0; i < p.count; i++) {
    lobeWeights(sheet, p.getX(i), p.getZ(i), w, null, 0);
    s1.set([w.moss, w.olive, w.lime, 0], i * 4);
    s2.set([0, 0, w.litter, 0], i * 4);
  }
  g.setAttribute('aSplat', new THREE.BufferAttribute(s1, 4));
  g.setAttribute('aSplat2', new THREE.BufferAttribute(s2, 4));
  if (!g.attributes.color) {
    const c = new Float32Array(p.count * 3).fill(0);
    for (let i = 0; i < p.count; i++) c[i * 3] = 0.5;
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  return g;
}
/** constant splat (soil bands) for the wall-like materials */
function paintSoil(g, w = [0, 1, 0, 0]) {
  const p = g.attributes.position;
  const s1 = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) s1.set(w, i * 4);
  g.setAttribute('aSplat', new THREE.BufferAttribute(s1, 4));
  g.setAttribute('aSplat2', new THREE.BufferAttribute(new Float32Array(p.count * 4), 4));
  return g;
}

// ---- the hollow log ---------------------------------------------------------------------------------------------------

/**
 * A straight tube shell along the log from s0 to s1 (local frame: s along it, a round it from its south side, up at
 * a = PI / 2), radius r(a, s); `inward` flips it (the tunnel's inside). Light per vertex from shade(a, s).
 */
function logShell(rFn, shade, { s0 = 0, s1 = L.LOG.len, ns = 60, na = 40, inward = false, a0 = 0, a1 = TAU, jag = null } = {}) {
  const G = L.LOG;
  const pos = [], col = [], idx = [];
  const side = { x: -G.dir.z, z: G.dir.x };
  for (let i = 0; i <= ns; i++) {
    for (let k = 0; k <= na; k++) {
      const a = lerp(a0, a1, k / na);
      let s = lerp(s0, s1, i / ns);
      if (jag && (i === 0 || i === ns)) s += jag(a, i === 0 ? -1 : 1);
      const t = clamp(s / G.len);
      const r = rFn(a, s);
      const cy = G.axisAt(t);
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(G.a.x + G.dir.x * s + side.x * ca * r, cy + sa * r, G.a.z + G.dir.z * s + side.z * ca * r);
      col.push(0.5 + shade(a, s), 0, 0);
    }
  }
  for (let i = 0; i < ns; i++) for (let k = 0; k < na; k++) {
    const A = i * (na + 1) + k, B = A + 1, C = A + na + 1, D = C + 1;
    if (inward) idx.push(A, B, C, B, D, C);
    else idx.push(A, C, B, B, C, D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildLog(M) {
  const G = L.LOG;
  const group = new THREE.Group();
  group.name = 'terrain:log';
  let tris = 0;
  const add = (g, mat, name, shadow = true) => {
    const m = mesh(g, mat, name, shadow);
    group.add(m);
    tris += triCount(g);
    return m;
  };
  // the broken ends: jagged, the top of the west end torn back a little further
  const jag = (a, sg) => sg * (0.25 * Math.sin(a * 5 + (sg > 0 ? 1.3 : 0.2)) + 0.3 * (vnoise(Math.cos(a) * 2 + (sg > 0 ? 7 : 3), Math.sin(a) * 2, 971) - 0.5)) - (sg < 0 ? 0.5 * smoothstep(0.4, 1, Math.sin(a)) : -0.35 * smoothstep(0.5, 1, Math.sin(a)));
  // the bark: deep furrows along the log between broad ridges, plates broken across every metre or so
  const ridge = (a, s) => Math.pow(Math.abs(Math.sin(a * 9 + 0.35 * Math.sin(s * 0.18) + vnoise(s * 0.08, a, 973) * 1.2)), 0.55);
  const plate = (a, s) => 0.5 + 0.5 * Math.sin(s * 1.1 + Math.floor(a * 9 / Math.PI) * 2.3);
  const outerR = (a, s) => G.R * (0.93 + 0.07 * ridge(a, s) * (0.7 + 0.3 * plate(a, s))) * (1 + 0.012 * Math.sin(s * 0.5));
  // furrows two tones down, the plates' faces lighter where they are proud, lichen-pale flecks on the sunny side
  const outerShade = (a, s) => -0.24 * (1 - ridge(a, s)) + 0.07 * plate(a, s) * ridge(a, s) + 0.05 * Math.sin(a) - 0.07 * smoothstep(-0.2, -0.9, Math.sin(a)) + (vnoise(s * 1.7, a * 5, 987) > 0.78 ? 0.08 : 0) + (vnoise(s * 0.3, a * 1.5, 989) - 0.5) * 0.1;
  add(logShell(outerR, outerShade, { ns: 220, na: 72, jag }), M.bark, 'terrain:log:bark');
  // the inside: rotten heartwood, soft ribs along it, darker towards the middle (the tunnel)
  const innerR = (a, s) => G.inner * (1 + 0.03 * Math.sin(a * 13 + s * 0.4) + 0.025 * (vnoise(s * 0.4, a * 2, 975) - 0.5));
  const innerShade = (a, s) => -0.06 - 0.1 * smoothstep(2, 7, Math.min(s, G.len - s)) + 0.05 * Math.sin(a * 13 + s * 0.4);
  add(logShell(innerR, innerShade, { ns: 90, na: 40, inward: true, jag }), M.rotten, 'terrain:log:inside', false);
  // the broken end rings: the wood's cut face between the inside and the bark (end grain, a lighter ring)
  for (const [s, sg] of [[0, -1], [G.len, 1]]) {
    const pos = [], col = [], idx = [];
    const na = 48;
    const side = { x: -G.dir.z, z: G.dir.x };
    const cy = G.axisAt(clamp(s / G.len));
    for (let k = 0; k <= na; k++) {
      const a = (k / na) * TAU;
      const ss = s + jag(a, sg);
      const ca = Math.cos(a), sa = Math.sin(a);
      for (const [r, light] of [[innerR(a, ss), -0.08], [(innerR(a, ss) + outerR(a, ss)) / 2, 0.08], [outerR(a, ss) * 0.985, 0.02]]) {
        pos.push(G.a.x + G.dir.x * ss + side.x * ca * r, cy + sa * r, G.a.z + G.dir.z * ss + side.z * ca * r);
        col.push(0.5 + light + (vnoise(a * 3, sg, 977) - 0.5) * 0.08, 0, 0);
      }
    }
    for (let k = 0; k < na; k++) for (let j = 0; j < 2; j++) {
      const A = k * 3 + j, B = A + 1, C = A + 3, D = C + 1;
      if (sg < 0) idx.push(A, B, C, B, D, C);
      else idx.push(A, C, B, B, C, D);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    add(g, M.endGrain, `terrain:log:end${sg}`);
  }
  // the tunnel's floor: punky wood and debris, flat across, its edges curling up into the walls
  {
    const pos = [], col = [], idx = [];
    const ns = 70, nw = 8;
    const side = { x: -G.dir.z, z: G.dir.x };
    const W = Math.sqrt(G.inner * G.inner - (G.inner - (G.sink * 0 + G.R - G.sink - G.floorUp - (G.R - G.inner))) ** 2);
    void W;
    for (let i = 0; i <= ns; i++) {
      const s = lerp(-0.1, G.len + 0.1, i / ns);
      const t = clamp(s / G.len);
      const fy = G.floorAt(t);
      const axis = G.axisAt(t);
      const halfW = Math.sqrt(Math.max(0.1, G.inner * G.inner - (axis - fy) ** 2)) * 0.98;
      for (let k = 0; k <= nw; k++) {
        const u = lerp(-1, 1, k / nw);
        const lat = u * halfW;
        const y = fy + (vnoise(s * 1.3, u * 3, 979) - 0.5) * 0.06 + Math.pow(Math.abs(u), 6) * 0.08;
        pos.push(G.a.x + G.dir.x * s + side.x * lat, y, G.a.z + G.dir.z * s + side.z * lat);
        col.push(0.42 + (vnoise(s * 0.7, u * 2, 981) - 0.5) * 0.1 - 0.08 * smoothstep(2, 8, Math.min(s, G.len - s)), 0, 0);
      }
    }
    for (let i = 0; i < ns; i++) for (let k = 0; k < nw; k++) {
      const A = i * (nw + 1) + k, B = A + 1, C = A + nw + 1, D = C + 1;
      idx.push(A, C, B, B, C, D);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    add(g, M.rotten, 'terrain:log:floor', false);
  }
  // the moss blanket on its back: ragged edges, thicker towards the ends where the moss crept on from the ground
  {
    const thick = (a, s) => {
      const n = vnoise(s * 0.35 + 3, Math.cos(a) * 2, 983);
      const half = 0.55 + 0.32 * n + 0.18 * smoothstep(G.len * 0.25, 0, Math.min(s, G.len - s));
      return Math.abs(a - Math.PI / 2) < half ? 1 : 0;
    };
    const g = logShell((a, s) => outerR(a, s) + 0.07 + 0.05 * vnoise(s * 2, a * 4, 985), (a, s) => 0.02 * Math.sin(a), { s0: 0.4, s1: G.len - 0.4, ns: 80, na: 24, a0: Math.PI / 2 - 1.05, a1: Math.PI / 2 + 1.05 });
    // drop the triangles off the blanket's ragged edge
    const p = g.attributes.position, ix = g.index.array, keep = [];
    const na = 24, ns = 80;
    for (let q = 0; q < ix.length; q += 3) {
      let ok = true;
      for (let e = 0; e < 3; e++) {
        const v = ix[q + e];
        const i = Math.floor(v / (na + 1)), k = v % (na + 1);
        const a = lerp(Math.PI / 2 - 1.05, Math.PI / 2 + 1.05, k / na), s = lerp(0.4, G.len - 0.4, i / ns);
        if (!thick(a, s)) ok = false;
      }
      if (ok) keep.push(ix[q], ix[q + 1], ix[q + 2]);
    }
    void p;
    g.setIndex(keep);
    paintMoss(g, 'east');
    add(g, M.mossy, 'terrain:log:moss');
  }
  // shelf fungi on its flanks, a few inside the tunnel's walls: half discs with ridged bands
  {
    const rng = new Rng(9811);
    const parts = [];
    const side = { x: -G.dir.z, z: G.dir.x };
    const shelf = (s, a, w, inward) => {
      const r = (inward ? G.inner : G.R) + (inward ? -0.05 : 0.05);
      const ca = Math.cos(a), sa = Math.sin(a);
      const cy = G.axisAt(clamp(s / G.len));
      const cx = G.a.x + G.dir.x * s + side.x * ca * r, cz = G.a.z + G.dir.z * s + side.z * ca * r;
      const c = new THREE.CylinderGeometry(w, w * 1.05, w * 0.22, 12, 1, false, 0, Math.PI);
      // the half disc's flat side against the wood, sticking out along the surface normal
      const nx = side.x * ca * (inward ? -1 : 1), ny = sa * (inward ? -1 : 1), nz = side.z * ca * (inward ? -1 : 1);
      const m = new THREE.Matrix4();
      const X = v3(G.dir.x, 0, G.dir.z), Zv = v3(nx, 0, nz);
      if (Zv.lengthSq() < 0.05) Zv.set(side.x, 0, side.z);
      Zv.normalize();
      const Y = v3(0, 1, 0);
      X.crossVectors(Y, Zv).normalize();
      m.makeBasis(X, Y, Zv).setPosition(cx, cy + sa * r - (inward ? 0 : 0.05), cz);
      void ny;
      parts.push(c.applyMatrix4(m).toNonIndexed());
    };
    for (let k = 0; k < 16; k++) {
      const s = rng.float(1.5, G.len - 1.5);
      const a = rng.chance(0.5) ? rng.float(-0.4, 0.6) : rng.float(Math.PI - 0.6, Math.PI + 0.4);
      shelf(s, a, rng.float(0.35, 0.8), false);
    }
    for (let k = 0; k < 9; k++) {
      const s = rng.float(3, G.len - 3);
      const a = rng.chance(0.5) ? rng.float(0.15, 0.7) : rng.float(Math.PI - 0.7, Math.PI - 0.15);
      shelf(s, a, rng.float(0.3, 0.55), true);
    }
    add(merge(parts, true), M.shelf, 'terrain:log:shelves');
  }
  return { group, tris };
}

/** the two branches leaning onto the log's ends: bark tubes, moss along their backs, a few twig stubs */
function buildBeams(M) {
  const group = new THREE.Group();
  group.name = 'terrain:beams';
  let tris = 0;
  const bark = [], moss = [];
  for (const B of L.BEAMS) {
    const dx = B.b.x - B.a.x, dz = B.b.z - B.a.z, l = Math.hypot(dx, dz);
    const ux = dx / l, uz = dz / l;
    const pts = [];
    const tEnd = 1 + (Math.hypot(B.c.x - B.b.x, B.c.z - B.b.z) + 0.6) / l;
    for (let k = -2; k <= 12; k++) {
      const t = k <= 10 ? k / 10 : lerp(1, tEnd, (k - 10) / 2);
      // the top of the branch is the walk line; a little sag and wander, and it runs on 1.5 m past the crown's edge
      const y = (t <= 1 ? lerp(B.a.y, B.b.y, t) : B.b.y) - B.r + Math.sin(clamp(t) * Math.PI) * 0.05;
      const w = Math.sin(t * 5.3) * 0.12;
      pts.push(v3(B.a.x + dx * t - uz * w, y, B.a.z + dz * t + ux * w));
    }
    // the foot end dives into the moss
    pts[0].y -= 0.8; pts[1].y -= 0.35;
    bark.push(rootTube(pts, (t) => B.r * (1.08 - 0.22 * t), 10, { furrows: 7, seed: B.a.x }));
    const top = pts.map((p) => p.clone().setY(p.y + B.r * 0.93));
    moss.push(rootTube(top.slice(2, 11), (t) => 0.42 * Math.sin(Math.PI * clamp(t * 1.1)) + 0.05, 6));
    // two twig stubs on each
    for (const [t, side] of [[0.35, 1], [0.62, -1]]) {
      const p = pts[Math.round(2 + t * 10)];
      bark.push(rootTube([p, p.clone().add(v3(-uz * side * 1.4, 0.9, ux * side * 1.4)), p.clone().add(v3(-uz * side * 2.0, 1.6, ux * side * 2.0))], (q) => 0.28 * (1 - q * 0.7), 6));
    }
  }
  const gb = merge(bark, true);
  group.add(mesh(gb, M.bark, 'terrain:beams:bark'));
  tris += triCount(gb);
  const gm = paintMoss(merge(moss, true), 'east');
  group.add(mesh(gm, M.mossy, 'terrain:beams:moss'));
  tris += triCount(gm);
  return { group, tris };
}

/** the Glowcap root stair: a big root down the cliff in two flights and a landing, its treads root knuckles */
function buildStair(M, S = L.STAIRS.glowcap) {
  const group = new THREE.Group();
  group.name = `terrain:stair:${S.name}`;
  const treads = [], roots = [];
  for (const f of S.flights) {
    if (f.len < 0.5) continue;
    // treads: slabs of root wood, the walking height their top, each a little rounded and turned
    const n = Math.max(1, Math.round(f.len / Math.max(0.45, f.run)));
    for (let k = 0; k <= f.n; k++) {
      const s = clamp(k * f.run, 0, f.len);
      const q = nearestPoint(f.pts, s);
      const y = f.yAt(s);
      const run = f.y0 === f.y1 ? f.len + 0.4 : f.run + 0.12;
      const g = new THREE.CylinderGeometry(1, 1, 1, 10);
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(q.dx, q.dz));
      g.scale(f.hw * 1.05, 0.34, run * 0.62).applyMatrix4(m).translate(q.x, y - 0.17, q.z);
      treads.push(g.toNonIndexed());
      void n;
    }
    // the root under the treads along each flight, and a thinner one along its outer edge
    const pts = [];
    for (let s = 0; s <= f.len + 1e-6; s += Math.max(0.6, f.len / 18)) {
      const q = nearestPoint(f.pts, s);
      pts.push(v3(q.x, lerp(f.y0, f.y1, s / f.len) - 0.75, q.z));
    }
    if (pts.length >= 2) roots.push(rootTube(pts, () => 0.62, 8, { furrows: 6, seed: f.len }));
    const outer = pts.map((p, i) => {
      const q = nearestPoint(f.pts, (i / (pts.length - 1)) * f.len);
      return p.clone().add(v3(q.dz * f.hw * 0.95, 0.45, -q.dx * f.hw * 0.95));
    });
    if (outer.length >= 2) roots.push(rootTube(outer, (t) => 0.2 + 0.06 * Math.sin(t * 9), 6));
  }
  const gt = merge(treads, true);
  const gr = merge(roots, true);
  group.add(mesh(gt, M.bark, 'terrain:stair:treads'));
  group.add(mesh(gr, M.wallRoot, 'terrain:stair:roots'));
  return { group, tris: triCount(gt) + triCount(gr) };
}
/** the point s metres along a polyline [[x, z], ...]: { x, z, dx, dz } */
function nearestPoint(pts, s) {
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    if (acc + l >= s || i === pts.length - 2) {
      const t = clamp((s - acc) / (l || 1));
      return { x: lerp(pts[i][0], pts[i + 1][0], t), z: lerp(pts[i][1], pts[i + 1][1], t), dx: (pts[i + 1][0] - pts[i][0]) / (l || 1), dz: (pts[i + 1][1] - pts[i][1]) / (l || 1) };
    }
    acc += l;
  }
  return { x: pts[0][0], z: pts[0][1], dx: 1, dz: 0 };
}

/** the cave's hood: the vault over the notch (dark soil, inside), the soil face over its mouth, the moss lid on top */
function buildCave(M) {
  const C = L.CAVE;
  const group = new THREE.Group();
  group.name = 'terrain:cave';
  const D = { x: C.dir[0], z: C.dir[1] }, A = { x: C.dir[1], z: -C.dir[0] }; // out of the cave, across it
  const W = (s, t) => [C.mouth.x + D.x * s + A.x * t, C.mouth.z + D.z * s + A.z * t];
  const S0 = 0.1, S1 = -C.len - 0.9;
  let tris = 0;
  // the vault: rings across the cave (an arch on its feet), inward faces, the back closed by a rounded end
  {
    const pos = [], col = [], idx = [];
    const ns = 18, na = 16;
    for (let i = 0; i <= ns; i++) {
      const s = lerp(S0, S1, i / ns);
      const u = i / ns;
      const hw = C.hw * (1.02 - 0.12 * u), h = C.h * (1 - 0.16 * u);
      for (let k = 0; k <= na; k++) {
        const ph = lerp(-0.12, Math.PI + 0.12, k / na);
        const lump = (vnoise(s * 0.9, ph * 2, 991) - 0.5) * 0.3;
        const t = Math.cos(ph) * (hw + lump), y = C.floorY - 0.2 + Math.sin(ph) * (h + lump * 0.5) + 0.2;
        const [x, z] = W(s, t);
        pos.push(x, y, z);
        col.push(0.36 - 0.1 * u + lump * 0.2, 0, 0);
      }
    }
    for (let i = 0; i < ns; i++) for (let k = 0; k < na; k++) {
      const a = i * (na + 1) + k, b = a + 1, c = a + na + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    // the back wall: a fan from the last ring to its middle, pushed back
    const last = ns * (na + 1);
    const [bx, bz] = W(S1 - 0.8, 0);
    const cIdx = pos.length / 3;
    pos.push(bx, C.floorY + C.h * 0.4, bz);
    col.push(0.28, 0, 0);
    for (let k = 0; k < na; k++) idx.push(cIdx, last + k + 1, last + k);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    paintSoil(g, [0, 1, 0, 0]);
    group.add(mesh(g, M.cave, 'terrain:cave:vault', false));
    tris += triCount(g);
  }
  // the face over the mouth: soil from the arch up to the bank's lip, a little proud of it (a lintel of crumbly soil)
  {
    const pos = [], col = [], idx = [];
    const na = 20, rows = 6;
    for (let k = 0; k <= na; k++) {
      const ph = lerp(-0.12, Math.PI + 0.12, k / na);
      const t0 = Math.cos(ph) * C.hw * 1.02, y0 = C.floorY + Math.sin(ph) * C.h;
      for (let r = 0; r <= rows; r++) {
        const u = r / rows;
        // a rounded lip of soil round the mouth: out from the arch and forward over the notch's jambs, then back up
        // into the bank's face
        const t = t0 * (1 + u * 0.75) + Math.sign(t0) * u * 0.6;
        const fwd = Math.sin(u * Math.PI) * 1.3 + u * 0.4;
        const [x, z] = W(S0 + 0.05 + fwd, t);
        const top = L.glowBankAt(x - D.x * 0.8, z - D.z * 0.8) + 0.1;
        const y = lerp(y0, Math.max(y0 + 0.3, top), Math.pow(u, 0.8)) - (1 - Math.abs(Math.cos(ph))) * 0 ;
        pos.push(x, y, z);
        col.push(0.46 + (vnoise(t * 2, y * 2, 993) - 0.5) * 0.12, 0, 0);
      }
    }
    for (let k = 0; k < na; k++) for (let r = 0; r < rows; r++) {
      const a = k * (rows + 1) + r, b = a + 1, c = a + rows + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    // wind every triangle to face out of the cave (and up), so it is seen from the hollow and culled from inside
    {
      const P = g.attributes.position, ix = g.index.array;
      const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), n = new THREE.Vector3();
      for (let q = 0; q < ix.length; q += 3) {
        va.fromBufferAttribute(P, ix[q]); vb.fromBufferAttribute(P, ix[q + 1]); vc.fromBufferAttribute(P, ix[q + 2]);
        n.crossVectors(vb.sub(va), vc.sub(va));
        if (n.x * D.x + n.z * D.z + n.y * 0.3 < 0) { const s = ix[q + 1]; ix[q + 1] = ix[q + 2]; ix[q + 2] = s; }
      }
    }
    g.computeVertexNormals();
    paintSoil(g, [0.15, 0.55, 0.3, 0]);
    group.add(mesh(g, M.wall, 'terrain:cave:face'));
    tris += triCount(g);
  }
  // the lid: the bank's moss over the notch (its walking surface is L.caveRoofAt)
  {
    const pos = [], idx = [];
    const ns = 16, nt = 10;
    for (let i = 0; i <= ns; i++) {
      const s = lerp(S0 - 0.5, S1 - 1.0, i / ns);
      for (let k = 0; k <= nt; k++) {
        const t = lerp(-C.hw - 0.5, C.hw + 0.5, k / nt);
        const [x, z] = W(s, t);
        pos.push(x, L.glowBankAt(x, z) + 0.03, z);
      }
    }
    for (let i = 0; i < ns; i++) for (let k = 0; k < nt; k++) {
      const a = i * (nt + 1) + k, b = a + 1, c = a + nt + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const n = g.attributes.normal;
    for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    paintMoss(g, 'glow');
    group.add(mesh(g, M.moss, 'terrain:cave:lid'));
    tris += triCount(g);
  }
  // roots hanging from the vault's ceiling and over the mouth
  {
    const rng = new Rng(7717);
    const parts = [];
    for (let k = 0; k < 22; k++) {
      const s = rng.float(S1 + 0.5, S0 + 0.3), t = rng.float(-C.hw * 0.7, C.hw * 0.7);
      const [x, z] = W(s, t);
      const top = C.floorY + C.h * Math.sqrt(Math.max(0, 1 - (t / C.hw) ** 2)) * 0.97;
      const len = rng.float(0.6, s > -1 ? 2.2 : 1.6);
      const p0 = v3(x, top + 0.1, z);
      parts.push(rootTube([p0, p0.clone().add(v3(rng.float(-0.15, 0.15), -len * 0.5, rng.float(-0.15, 0.15))), p0.clone().add(v3(rng.float(-0.25, 0.25), -len, rng.float(-0.25, 0.25)))], (q) => 0.06 * (1 - q * 0.8) + 0.01, 4));
    }
    const g = merge(parts, true);
    group.add(mesh(g, M.rootlet, 'terrain:cave:roots', false));
    tris += triCount(g);
  }
  return { group, tris };
}

/** roots threading the ravine's walls, a few crossing it below the log */
function buildRavineRoots(M) {
  const rng = new Rng(6631);
  const parts = [];
  const R = L.RAVINE;
  for (let k = 0; k < 26; k++) {
    const s = rng.float(4, R.len * 0.85);
    const q = resamplePoint(R.pts, s);
    const r = L.ravineAt(q.x, q.z);
    if (r.hw < 1.5) continue;
    const side = rng.chance(0.5) ? 1 : -1;
    const off = r.hw * 0.78;
    const nx = -q.dz * side, nz = q.dx * side;
    const y0 = L.height(q.x + nx * (off + 1.2), q.z + nz * (off + 1.2));
    const d0 = rng.float(0.5, 4.5);
    const pts = [];
    const len = rng.float(2.5, 6);
    for (let j = 0; j <= 6; j++) {
      const t = j / 6;
      const along = (t - 0.5) * len;
      const dd = d0 + t * rng.float(0.5, 2.5);
      const out = off + 0.05 + Math.sin(t * Math.PI) * 0.35 - (dd / R.depth) * 0.6;
      pts.push(v3(q.x + q.dx * along + nx * out, y0 - dd, q.z + q.dz * along + nz * out));
    }
    parts.push(rootTube(pts, (t) => rng.float(0.08, 0.22) * (1 - t * 0.4) + 0.03, 5));
  }
  // three that cross the gap, sagging
  for (const s of [R.len * 0.22, R.len * 0.48, R.len * 0.66]) {
    const q = resamplePoint(R.pts, s);
    const r = L.ravineAt(q.x, q.z);
    const nx = -q.dz, nz = q.dx;
    const a = v3(q.x + nx * (r.hw + 0.4), L.height(q.x + nx * (r.hw + 1.5), q.z + nz * (r.hw + 1.5)) - 2.2, q.z + nz * (r.hw + 0.4));
    const b = v3(q.x - nx * (r.hw + 0.4), L.height(q.x - nx * (r.hw + 1.5), q.z - nz * (r.hw + 1.5)) - 3.0, q.z - nz * (r.hw + 0.4));
    const m = a.clone().add(b).multiplyScalar(0.5).add(v3(0, -1.6, 0));
    parts.push(rootTube([a, a.clone().lerp(m, 0.5).add(v3(0, -0.4, 0)), m, m.clone().lerp(b, 0.5).add(v3(0, -0.3, 0)), b], () => 0.16, 6));
  }
  const g = merge(parts, true);
  const group = new THREE.Group();
  group.name = 'terrain:ravineRoots';
  group.add(mesh(g, M.wallRoot, 'terrain:ravine:roots'));
  return { group, tris: triCount(g) };
}
function resamplePoint(pts, s) {
  return nearestPoint(pts, s);
}

/**
 * Leafdown Dell's tangled roots: roots knotting along each terrace's riser (half sunk in the leaf litter, looping out and
 * back in), and roots hanging from the east land's cliff over the dell's top terrace
 */
function buildDellRoots(M) {
  const rng = new Rng(5521);
  const D = L.DELL;
  const parts = [];
  const across = (u, a) => [D.a.x + D.dir.x * D.len * u + D.dir.z * a, D.a.z + D.dir.z * D.len * u - D.dir.x * a];
  const H = (x, z) => L.sheetHeight('glow', x, z);
  for (const [ue] of D.terraces) {
    for (let k = 0; k < 7; k++) {
      const a0 = rng.float(-16, 14), len = rng.float(4, 9);
      const pts = [];
      for (let j = 0; j <= 7; j++) {
        const t = j / 7;
        const a = a0 + t * len;
        const u = ue + 0.006 + Math.sin(t * Math.PI * 2 + k) * 0.01;
        const [x, z] = across(u, a);
        if (L.LOBES.dell.edge(x, z) < 1.5) break;
        pts.push(v3(x, H(x, z) + Math.sin(t * Math.PI * (1.5 + rng.float(0, 1))) * 0.35 - 0.12, z));
      }
      if (pts.length >= 3) parts.push(rootTube(pts, (t) => rng.float(0.12, 0.3) * (1 - t * 0.5) + 0.04, 6, { furrows: 4, seed: k }));
    }
  }
  // hanging from the east land's cliff over the dell
  const E = L.LOBES.hollowLog;
  for (let k = 0; k < 18; k++) {
    const aDeg = rng.float(70, 132), a = (aDeg * Math.PI) / 180;
    const [rx, rz] = E.rimPoint(a);
    if (L.glowEdge(rx + Math.cos(a) * 1.5, rz + Math.sin(a) * 1.5) < 0) continue;
    const top = L.height(rx - Math.cos(a) * 0.6, rz - Math.sin(a) * 0.6) - rng.float(0.6, 2.4);
    const len = rng.float(1.5, 4.0);
    const ox = Math.cos(a) * 0.25, oz = Math.sin(a) * 0.25;
    const p0 = v3(rx + ox, top, rz + oz);
    parts.push(rootTube([p0, p0.clone().add(v3(ox * 1.5, -len * 0.5, oz * 1.5)), p0.clone().add(v3(ox * 2 + rng.float(-0.3, 0.3), -len, oz * 2 + rng.float(-0.3, 0.3)))], (t) => 0.09 * (1 - t * 0.7) + 0.02, 4));
  }
  const group = new THREE.Group();
  group.name = 'terrain:dellRoots';
  if (!parts.length) return { group, tris: 0 };
  const g = merge(parts, true);
  group.add(mesh(g, M.wallRoot, 'terrain:dell:roots'));
  return { group, tris: triCount(g) };
}

/** Build every join. Returns { group, tris, colliders } */
export function buildJoins(M) {
  const group = new THREE.Group();
  group.name = 'terrain:joins';
  let tris = 0;
  for (const part of [buildLog(M), buildBeams(M), buildStair(M), buildStair(M, L.STAIRS.dell), buildCave(M), buildRavineRoots(M), buildDellRoots(M)]) {
    group.add(part.group);
    tris += part.tris;
  }
  void fbm;
  return { group, tris, colliders: L.LOG.colliders };
}
