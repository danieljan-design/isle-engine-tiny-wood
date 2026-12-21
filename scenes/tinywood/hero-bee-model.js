import * as THREE from 'three';
import { defineRamp } from '../../engine/palette.js';
import { SkinRig, heroMat, capsule, ellipsoid, sstep, clamp01 } from '../crypt/hero-kit.js';

// The bumblebee's body (docs/tinywood/bee.md): a CPU-skinned rig of fuzzy primitives on the Crypt's hero kit
// (scenes/crypt/hero-kit.js, read only). Bind space: feet at y 0, facing +z, her left on +x, about 1.15 m nose to
// tail. Round and fuzzy: black and amber-gold bands with a cream tail, a soft round face (gold mask, black crown)
// with big dark eyes, short elbowed antennae, six slender legs with pollen on the hind ones, smoky wings folded over
// the back (shown when she is landed; in flight the wing blur in hero-bee-wings.js takes over).
//
// Fur: every furry part is a dense ellipsoid whose vertices are pushed out along the normal by a spiky,
// object-locked noise (so the tufts ride with her, never crawl), shaded with its smooth normal; on the silhouette
// that reads as 1 px tufts at play zoom and 2 px at close zoom.
//
//   const M = beeModel()   ->  { R (SkinRig), mats, dims, tris }

export const KIND = 'bee';

// ramps: tw.hero.bee.<part>, dark and cool to light and warm, inside about lum 0.11 to 0.87
defineRamp('tw.hero.bee.black', ['#19161c', '#211c23', '#2b242b', '#372d31', '#463838', '#5a4743']);
defineRamp('tw.hero.bee.gold', ['#5f3814', '#8f5a1a', '#bb7f22', '#da9f2e', '#ecbd48', '#f6d576']);
defineRamp('tw.hero.bee.cream', ['#6c6152', '#968873', '#bdad90', '#d9cba9', '#ebdfbf', '#f5edd5']);
defineRamp('tw.hero.bee.pollen', ['#7c4b12', '#b06c16', '#d98f1d', '#efb236', '#f8d15e']);
defineRamp('tw.hero.bee.eye', ['#16141d', '#1d1b27', '#262535', '#34344a', '#4c4f69']);
defineRamp('tw.hero.bee.wing', ['#5b6279', '#7d869d', '#a1aabd', '#c2c9d6', '#dde2ea', '#eef1f5']);
defineRamp('tw.hero.bee.blush', ['#7b3d3f', '#a6585a', '#c87370', '#dc9182']);

/** bind-space proportions (metres) */
export const DIMS = {
  bodyY: 0.47, // the thorax centre (the root bone): her cruise height is measured to this
  thorax: { c: [0, 0.48, 0.06], r: [0.25, 0.235, 0.235] },
  head: { c: [0, 0.5, 0.33], r: [0.215, 0.205, 0.185] },
  abd: { c: [0, 0.455, -0.33], r: [0.305, 0.29, 0.36], tilt: 0.16 },
  neck: [0, 0.5, 0.22],
  waist: [0, 0.47, -0.08],
  wingRoot: [0.1, 0.75, 0.04],
  length: 1.17,
};

// ---- small deterministic noise (object-space, so the fur is the same every load) ----
function hash3(x, y, z, s = 0) {
  const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.19) * 43758.5453;
  return v - Math.floor(v);
}
/** a smooth-ish object-space value noise on the unit sphere's directions */
function vn3(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  let acc = 0;
  for (let dz = 0; dz < 2; dz++)
    for (let dy = 0; dy < 2; dy++)
      for (let dx = 0; dx < 2; dx++) {
        const h = hash3(xi + dx, yi + dy, zi + dz, s);
        acc += h * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
      }
  return acc;
}

const _e = new THREE.Euler();
const _m = new THREE.Matrix4();

/**
 * A fuzzy ellipsoid: radii r [rx, ry, rz] at c [x, y, z], turned by rot [rx, ry, rz] (Euler YXZ), poles on `axis`.
 * tuft: the longest tuft (metres); a spiky noise pushes about a third of the vertices out, a few of them all the way.
 * Normals stay the smooth ellipsoid's, so the shading is calm and only the silhouette goes ragged.
 * Each vertex keeps its unit-sphere direction in `userData.dir` order (for banding, see fuzzBands).
 */
export function fuzzBall(r, c, o = {}) {
  const { rot = [0, 0, 0], ws = 18, hs = 13, axis = 'y', tuft = 0.06, seed = 1, freq = 3.2, flat = null } = o;
  const g = new THREE.SphereGeometry(1, ws, hs);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  const p = g.attributes.position, n = g.attributes.normal;
  const dirs = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const ux = p.getX(i), uy = p.getY(i), uz = p.getZ(i);
    dirs[i * 3] = ux; dirs[i * 3 + 1] = uy; dirs[i * 3 + 2] = uz;
    // smooth normal of the ellipsoid
    let nx = ux / r[0], ny = uy / r[1], nz = uz / r[2];
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    // tufts: clumps (a low noise) times a spike per vertex (a hash), so they come in little bunches
    const clump = vn3(ux * freq + 5, uy * freq - 3, uz * freq + 1, seed);
    const spike = hash3(Math.round(ux * 97), Math.round(uy * 97), Math.round(uz * 97), seed + 3);
    let k = sstep(0.35, 0.95, clump * 0.55 + spike * 0.6);
    k = k * k * (0.55 + 0.45 * spike);
    let x = ux * r[0] + nx * tuft * k, y = uy * r[1] + ny * tuft * k, z = uz * r[2] + nz * tuft * k;
    if (flat !== null && y < flat) y = flat; // a flat underside (rarely needed)
    p.setXYZ(i, x, y, z);
    n.setXYZ(i, nx, ny, nz);
  }
  if (rot[0] || rot[1] || rot[2]) {
    _m.makeRotationFromEuler(_e.set(rot[0], rot[1], rot[2], 'YXZ'));
    g.applyMatrix4(_m);
  }
  g.translate(c[0], c[1], c[2]);
  g.userData.dirs = dirs;
  return g;
}

/** a flat wing: a rounded blade from the root (0, 0, 0) along -z, `len` long and `wid` wide, in the xz plane */
function wingBlade(len, wid, seg = 9, mirror = false) {
  const shape = new THREE.Shape();
  // outline: from the root, along the leading edge (out, +x side), round the tip, back along the trailing edge
  const pts = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const zz = -len * t;
    const w = wid * Math.sin(Math.PI * Math.pow(t, 0.72)) * (0.35 + 0.65 * t);
    pts.push([w * 0.35, zz]);
  }
  for (let i = seg; i >= 0; i--) {
    const t = i / seg;
    const zz = -len * t;
    const w = wid * Math.sin(Math.PI * Math.pow(t, 0.72)) * (0.35 + 0.65 * t);
    pts.push([-w * 0.65, zz]);
  }
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  const g = new THREE.ShapeGeometry(shape);
  // ShapeGeometry lies in xy (the blade along -y): turn it into xz, the blade along -z (y up is the wing's normal)
  g.rotateX(Math.PI / 2);
  // (flat, so a y flip only turns the winding: the front face looks up); the right wing mirrors x and keeps it
  g.scale(mirror ? -1 : 1, -1, 1);
  if (mirror) g.scale(1, -1, 1);
  // the blade is drawn on both sides (double-sided material); give it an upward normal
  const nn = g.attributes.normal;
  for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0);
  return g;
}

/** place a geometry: rotate (Euler YXZ) about the origin, then move to (x, y, z) */
function placed(g, x, y, z, rx = 0, ry = 0, rz = 0) {
  if (rx || ry || rz) g.applyMatrix4(_m.makeRotationFromEuler(_e.set(rx, ry, rz, 'YXZ')));
  g.translate(x, y, z);
  return g;
}

/** the bee's rig and materials */
export function beeModel() {
  const M = {
    // black and gold fur (one skinned mesh: blend 0 black, 1 gold); soft (outline under 0.8: no line on the lit rim)
    fur: heroMat('tw.hero.bee.black', 'tw.hero.bee.gold', { outline: 0.7, grain: 0.3, lift: 0.06, wrap: 0.35 }),
    // cream tail and pollen (blend 1)
    cream: heroMat('tw.hero.bee.cream', 'tw.hero.bee.pollen', { outline: 0.7, grain: 0.28, lift: 0.05, wrap: 0.35 }),
    // the big dark eyes (blend 0) and the smoky wings (blend 1), both drawn double-sided (the wings are thin blades)
    eyewing: heroMat('tw.hero.bee.eye', 'tw.hero.bee.wing', { outline: 0.85, grain: 0.05, lift: 0.02, doubleSide: true, sunK: 0.42, skyK: 0.3 }),
  };
  const D = DIMS;
  const R = new SkinRig(KIND);
  R.dims = D;
  // bones: body (the thorax, the root) > head > antennae; body > abdomen; body > wings; body > six legs
  R.bone('body', null, 0, D.bodyY, 0.06);
  R.bone('head', 'body', ...D.neck);
  R.bone('abd', 'body', ...D.waist);
  for (const [S, s] of [['L', 1], ['R', -1]]) {
    R.bone('ant' + S, 'head', s * 0.075, 0.66, 0.4);
    R.bone('antT' + S, 'ant' + S, s * 0.095, 0.79, 0.465);
    R.bone('wing' + S, 'body', s * D.wingRoot[0], D.wingRoot[1], D.wingRoot[2]);
  }
  // legs: hip (femur) > knee (shin); F front, M middle, H hind
  const LEGS = {
    F: { hip: [0.085, 0.33, 0.17], knee: [0.19, 0.25, 0.25], foot: [0.215, 0.015, 0.31] },
    M: { hip: [0.1, 0.32, 0.05], knee: [0.255, 0.235, 0.05], foot: [0.315, 0.015, 0.03] },
    H: { hip: [0.095, 0.32, -0.06], knee: [0.25, 0.25, -0.17], foot: [0.285, 0.015, -0.33] },
  };
  for (const [S, s] of [['L', 1], ['R', -1]]) {
    for (const k of ['F', 'M', 'H']) {
      const L = LEGS[k];
      R.bone('leg' + k + S, 'body', s * L.hip[0], L.hip[1], L.hip[2]);
      R.bone('shin' + k + S, 'leg' + k + S, s * L.knee[0], L.knee[1], L.knee[2]);
    }
  }

  // ---- fur parts ----
  // the thorax: a gold collar in front, black between the wings, gold again just behind them (a thin band)
  const T = D.thorax;
  const thorax = fuzzBall(T.r, T.c, { axis: 'z', tuft: 0.08, seed: 11 });
  R.add(thorax, M.fur, 'body', {
    blend: (x, y, z) => (z - T.c[2] > 0.07 ? 1 : z - T.c[2] < -0.15 && y < T.c[1] + 0.12 ? 0.85 : 0),
    light: (x, y, z, nx, ny) => 0.04 * sstep(0.2, 0.9, ny) + (hash3(x * 50, y * 50, z * 50, 2) - 0.5) * 0.06,
  });
  // the abdomen: tilted a little tail-down. Bands from the waist: black, gold, black, then the cream tail
  const A = D.abd;
  const ax = [0, -Math.sin(A.tilt), -Math.cos(A.tilt)]; // towards the tail
  const band = (x, y, z) => ((x - A.c[0]) * ax[0] + (y - A.c[1]) * ax[1] + (z - A.c[2]) * ax[2]) / A.r[2]; // -1 front .. 1 tail
  const abd = fuzzBall(A.r, A.c, { axis: 'z', rot: [-A.tilt, 0, 0], tuft: 0.085, seed: 23, ws: 20, hs: 15 });
  // split it: the tail cap (cream) is its own part on the cream material; the rest is fur
  const { a: abdFur, b: abdTail } = splitTris(abd, (x, y, z) => band(x, y, z) > 0.5);
  R.add(abdFur, M.fur, 'abd', {
    blend: (x, y, z) => {
      const t = band(x, y, z);
      return t < -0.55 ? 0 : t < -0.02 ? 1 : 0; // black waist, the gold band, the black band
    },
    light: (x, y, z, nx, ny) => 0.05 * sstep(0.1, 0.9, ny) - 0.04 * sstep(-0.2, -0.8, ny) + (hash3(x * 50, y * 50, z * 50, 4) - 0.5) * 0.06,
  });
  R.add(abdTail, M.cream, 'abd', {
    blend: 0,
    light: (x, y, z, nx, ny) => 0.03 * sstep(0.1, 0.9, ny) - 0.05 * sstep(-0.2, -0.8, ny) + (hash3(x * 50, y * 50, z * 50, 5) - 0.5) * 0.05,
  });

  // the head: a black crown and back, a soft gold face mask in front
  const H = D.head;
  const head = fuzzBall(H.r, H.c, { tuft: 0.055, seed: 37, ws: 18, hs: 13 });
  R.add(head, M.fur, 'head', {
    blend: (x, y, z, nx, ny, nz) => (nz > 0.22 && ny < 0.56 - 0.18 * nz && Math.abs(nx) < 0.86 ? 1 : 0),
    light: (x, y, z, nx, ny, nz) => 0.03 * sstep(0.3, 0.9, ny) + 0.03 * sstep(0.5, 0.95, nz) + (hash3(x * 50, y * 50, z * 50, 6) - 0.5) * 0.05,
  });
  // big dark eyes: tall ovals on the face's front corners, with a bright glint each (cream, top tone)
  for (const s of [1, -1]) {
    const e = ellipsoid(0.072, 0.098, 0.05, 0, 0, 0, 12, 9);
    placed(e, s * 0.105, 0.525, 0.468, -0.1, s * 0.42, 0);
    R.add(e, M.eyewing, 'head', { blend: 0, light: (x, y) => 0.06 * sstep(0.52, 0.6, y) - 0.02, tag: 'eyes' });
    const g = ellipsoid(0.024, 0.026, 0.016, s * 0.118, 0.568, 0.507, 6, 5);
    R.add(g, M.cream, 'head', { blend: 0, light: 0.45, tag: 'eyes' });
    // a lid of fur over each eye, shown while she blinks
    const lid = ellipsoid(0.08, 0.104, 0.054, 0, 0, 0, 10, 7);
    placed(lid, s * 0.105, 0.527, 0.474, -0.1, s * 0.42, 0);
    R.add(lid, M.fur, 'head', { blend: 1, light: -0.02, tag: 'lids' });
    // a soft blush under each eye (two pale pixels at close zoom): the cream ramp's low tone reads warm on gold
    const b = ellipsoid(0.03, 0.02, 0.012, s * 0.155, 0.43, 0.43, 6, 4);
    placed(b, 0, 0, 0, 0, 0, 0);
    R.add(b, M.cream, 'head', { blend: 1, light: -0.12 });
  }
  // a tiny smile: a short dark arc under the face (one pixel at close zoom)
  {
    const smile = new THREE.TorusGeometry(0.035, 0.0105, 3, 8, Math.PI * 0.8);
    smile.rotateZ(Math.PI * 1.1);
    placed(smile, 0, 0.425, 0.505, -0.35, 0, 0);
    R.add(smile, M.eyewing, 'head', { blend: 0, light: 0.0 });
  }
  // antennae: a short scape up and forward, an elbow, then the flagellum out and forward with a round tip
  for (const [S, s] of [['L', 1], ['R', -1]]) {
    R.add(capsule([s * 0.075, 0.66, 0.4], [s * 0.095, 0.79, 0.465], 0.024, 5, 1), M.fur, 'ant' + S, { blend: 0, light: -0.03 });
    R.add(capsule([s * 0.095, 0.79, 0.465], [s * 0.165, 0.83, 0.6], 0.022, 5, 1), M.fur, 'antT' + S, { blend: 0, light: -0.02 });
    R.add(ellipsoid(0.034, 0.034, 0.038, s * 0.172, 0.832, 0.612, 7, 5), M.fur, 'antT' + S, { blend: 0, light: 0.01 });
  }
  // legs: dark, slender; pollen dusting on the middle legs, full pollen baskets on the hind legs
  for (const [S, s] of [['L', 1], ['R', -1]]) {
    for (const k of ['F', 'M', 'H']) {
      const L = LEGS[k];
      const hip = [s * L.hip[0], L.hip[1], L.hip[2]], knee = [s * L.knee[0], L.knee[1], L.knee[2]], foot = [s * L.foot[0], L.foot[1], L.foot[2]];
      const rf = k === 'H' ? 0.036 : 0.032, rs = k === 'H' ? 0.032 : 0.027;
      R.add(capsule(hip, knee, rf, 5, 1), M.fur, 'leg' + k + S, { blend: 0, light: -0.02 });
      R.add(capsule(knee, foot, rs, 5, 1), M.fur, 'shin' + k + S, {
        blend: k === 'M' ? (x, y) => (y > 0.08 && y < 0.17 ? 0.7 : 0) : 0,
        light: (x, y) => -0.04 + 0.03 * sstep(0.02, 0.2, y),
      });
      if (k === 'H') {
        // the pollen basket: a plump orange lump on the hind shin
        const mx = (knee[0] * 0.45 + foot[0] * 0.55), my = (knee[1] * 0.45 + foot[1] * 0.55), mz = (knee[2] * 0.45 + foot[2] * 0.55);
        R.add(fuzzBall([0.055, 0.075, 0.06], [mx + s * 0.01, my, mz], { tuft: 0.02, seed: 50 + s, ws: 9, hs: 7 }), M.cream, 'shin' + k + S, {
          blend: 1,
          light: (x, y, z, nx, ny) => 0.05 * sstep(0, 0.8, ny) + (hash3(x * 60, y * 60, z * 60, 8) - 0.5) * 0.1,
        });
      }
    }
  }
  // wings: two smoky blades a side (fore and hind), folded back over the abdomen, a little apart (tag 'wings':
  // hidden while the blur flies)
  for (const [S, s] of [['L', 1], ['R', -1]]) {
    const [wx, wy, wz] = [s * D.wingRoot[0], D.wingRoot[1], D.wingRoot[2]];
    const fore = wingBlade(0.58, 0.2, 9, s < 0); // the right wing mirrored
    placed(fore, wx, wy, wz, 0.1, -s * 0.26, -s * 0.22);
    R.add(fore, M.eyewing, 'wing' + S, { blend: 1, light: (x, y, z) => -0.1 - 0.05 * sstep(-0.05, -0.45, z - wz), tag: 'wings' });
    const hind = wingBlade(0.4, 0.14, 7, s < 0);
    placed(hind, wx * 0.95, wy - 0.015, wz - 0.05, 0.09, -s * 0.46, -s * 0.16);
    R.add(hind, M.eyewing, 'wing' + S, { blend: 1, light: -0.16, tag: 'wings' });
  }

  R.build({ center: [0, 0.45, 0], radius: 0.85 });
  const tris = R.meshes.reduce((n, m) => n + m.mesh.geometry.index.count / 3, 0);
  return { R, M, D, LEGS, tris };
}

/** split a geometry's triangles in two by a test on each triangle's centre (non-indexed results) */
function splitTris(g, test) {
  const src = g.index ? g.toNonIndexed() : g;
  const p = src.attributes.position, n = src.attributes.normal;
  const A = [], B = [];
  for (let t = 0; t < p.count; t += 3) {
    const cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3;
    const cy = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3;
    const cz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
    (test(cx, cy, cz) ? B : A).push(t);
  }
  const make = (list) => {
    const pos = new Float32Array(list.length * 9), nor = new Float32Array(list.length * 9);
    list.forEach((t, k) => {
      for (let j = 0; j < 3; j++) {
        pos[k * 9 + j * 3] = p.getX(t + j); pos[k * 9 + j * 3 + 1] = p.getY(t + j); pos[k * 9 + j * 3 + 2] = p.getZ(t + j);
        nor[k * 9 + j * 3] = n.getX(t + j); nor[k * 9 + j * 3 + 1] = n.getY(t + j); nor[k * 9 + j * 3 + 2] = n.getZ(t + j);
      }
    });
    const o = new THREE.BufferGeometry();
    o.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    o.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    return o;
  };
  return { a: make(A), b: make(B) };
}

export { clamp01 };
