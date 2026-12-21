import * as THREE from 'three';
import { defineRamp } from '../../engine/palette.js';
import { SkinRig, heroMat, ellipsoid, capsule, cylinder, lathe, tubeThrough, flatBottom, warp, sstep, TAU } from '../crypt/hero-kit.js';

// The frog's body (docs/tinywood/frog.md): a young leaf-green frog in an acorn-cap hat, Old Toad's grandson. A
// CPU-skinned rig of primitives on the Crypt's hero kit (scenes/crypt/hero-kit.js, read only), modelled at 1:1 in
// the sitting pose: about 1.2 m from rump to snout, 0.9 m to the eye tops, the hat's stalk at about 0.95 m.
//
// Bind space: feet at y 0, facing +z, the frog's left on +x. The hind legs are modelled unsplayed, each in the
// upright plane x = +-HX (thigh forward, shin back, foot and toes forward along the ground), and the pose turns each
// leg's root bone (legL, legR) out every frame, so every joint of a hind leg folds and kicks about one axis (pitch):
// the sit, the hop's kick, the leap's trailing legs and the swim's frog kick are all the same four angles (LEG).
//
//   hips (root, the rump) > chest (the trunk) > head > jaw > throat (the vocal sac)
//   head > eyeL, eyeR > lidL, lidR (the upper lids roll down to blink);  head > hat
//   chest > armL > foreL > handL (and R)            the front legs
//   hips > legL > thighL > shinL > footL > toesL    (and R) the hind legs
//
// Four skinned materials (four draw calls): skin (leaf green, cream underneath), eye (gold, the dark mask: pupils,
// eye stripes, mouth line, nostrils, eardrums), accent (orange toe tips, the acorn cap), mouth (pink).

export const KIND = 'frog';

export const RAMP = {
  skin: 'tw.hero.frog.skin',
  belly: 'tw.hero.frog.belly',
  gold: 'tw.hero.frog.gold',
  mask: 'tw.hero.frog.mask',
  toe: 'tw.hero.frog.toe',
  acorn: 'tw.hero.frog.acorn',
  pink: 'tw.hero.frog.pink',
  mouth: 'tw.hero.frog.mouth',
  line: 'tw.hero.frog.line',
};
// a fresh yellow-green, well yellower and lighter than the moss and the clover (polish 1: the leaf green before was
// green on green at play zoom), dark and cool to light and warm
// (polish 1, round 2: a step yellower and lighter again, the darkest tones dropped so his shade side stays a light
// olive and never sinks into the moss's own greens)
defineRamp(RAMP.skin, ['#4a5a1f', '#6a8126', '#8ea52e', '#acc236', '#bdd33f', '#d3e15b', '#e6ee8d']);
// the cream belly and throat (a touch of green in the shade)
defineRamp(RAMP.belly, ['#3e4434', '#5f644b', '#878a66', '#aead84', '#cccb9e', '#e2dfb6']);
// big gold eyes, warm and glassy
defineRamp(RAMP.gold, ['#563412', '#86581a', '#b38122', '#d6a531', '#ecc54c', '#f5da7c']);
// the dark mask: the eye stripe, pupils, the mouth line (a deep brown green, never black)
defineRamp(RAMP.mask, ['#121512', '#1a1e18', '#242920', '#30352a', '#3e4334']);
// orange toe tips
defineRamp(RAMP.toe, ['#4e2111', '#7d3616', '#a8501d', '#cb6a28', '#e2883c', '#efa45a']);
// the acorn cap: a warm brown with scaly rows (the stalk a step darker)
defineRamp(RAMP.acorn, ['#24170f', '#3c2818', '#5a3c22', '#77522d', '#93693a', '#ad8350']);
// the tongue: a soft pink (the inside of the mouth a step darker)
defineRamp(RAMP.pink, ['#4f1d2a', '#7c2f42', '#a54556', '#c8606c', '#de8287', '#eca3a2']);
// the soft outline (polish 1): a deep warm olive, darker than any moss tone but never black
defineRamp(RAMP.line, ['#1b2010', '#232a13', '#2c3417', '#363f1b']);
defineRamp(RAMP.mouth, ['#2a1018', '#451a25', '#652633', '#853543', '#a24a55']);

// ---- proportions (bind metres) ----------------------------------------------------------------------------------
export const HX = 0.16; // the hind legs' plane (x)
// the hind leg's joints in its own plane: hip, knee, heel (ankle), toe base
export const HIP = [HX, 0.27, -0.28];
const KNEE = [HX, 0.27 - 0.38 * Math.sin(0.245), -0.28 + 0.38 * Math.cos(0.245)];
const HEEL = [HX, KNEE[1] - 0.37 * Math.sin(0.19), KNEE[2] - 0.37 * Math.cos(0.19)];
const TOE0 = [HX, 0.032, HEEL[2] + 0.215];
// the front leg: shoulder, elbow, wrist
const SHOULDER = [0.185, 0.39, 0.21];
const ELBOW = [0.255, 0.21, 0.25];
const WRIST = [0.225, 0.065, 0.335];
// the head and its features
export const HEAD = { c: [0, 0.62, 0.32], r: [0.25, 0.145, 0.27], mouthY: 0.585 };
export const EYE = { c: [0.156, 0.748, 0.322], r: 0.13 };
export const HAT_AT = [0, 0.728, 0.15];
/** the tongue's root (bind metres, on the jaw), where the tongue leaves the mouth */
export const MOUTH = [0, 0.575, 0.52];
/** the eye's look (bind, left eye): out, a little forward and up */
const EYE_OUT = new THREE.Vector3(0.6, 0.36, 0.72).normalize();

/**
 * The hind leg's folding angles (radians, pitch about each joint) from the sit (0) to straight back (1): the
 * thigh swings down and back, the knee and heel unfold and the toes line up, so the whole leg trails in line with
 * the thigh. Worked out from the bind joints, so the model and the pose always agree.
 */
export const LEG = (() => {
  const ang = (a, b) => Math.atan2(a[1] - b[1], b[2] - a[2]); // pitch of the segment a -> b (0 forward, + down)
  const th = ang(HIP, KNEE), sh = ang(KNEE, HEEL), ft = ang(HEEL, TOE0), to = 0.02;
  const trail = Math.PI - 0.12; // the extended thigh: straight back, a little down
  const thigh = trail - th;
  const shin = th - sh; // the shin in line with the thigh
  const foot = th - ft - shin;
  const toes = th - to - shin - foot;
  return { thigh, shin, foot, toes };
})();

// ---- geometry helpers (bind metres) -----------------------------------------------------------------------------

const _m = new THREE.Matrix4();
/** turn a geometry about the x axis through a pivot (positive: the front tips down) */
function pitchAbout(g, a, p) {
  g.translate(-p[0], -p[1], -p[2]);
  g.applyMatrix4(_m.makeRotationX(a));
  g.translate(p[0], p[1], p[2]);
  return g;
}
/** an ellipsoid whose local z axis points along dir (x stays level): pupils, eardrums, toe webs */
function ellipsoidAlong(rx, ry, rz, c, dir, ws = 10, hs = 6) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  g.scale(rx, ry, rz);
  const z = dir.clone().normalize();
  const up = Math.abs(z.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const x = new THREE.Vector3().crossVectors(up, z).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z));
  g.translate(c[0], c[1], c[2]);
  return g;
}
/** a limb segment from a to b: a spindle (lathe) thick ra at a and rb at b, its ends rounded, no hidden caps */
function spindle(a, b, ra, rb, seg = 8) {
  const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b);
  const L = A.distanceTo(Bv);
  const prof = [[0, -0.62 * ra], [ra * 0.78, -0.28 * ra], [ra, 0.12 * L], [(ra + rb) / 2 * 1.02, 0.5 * L], [rb, 0.86 * L], [rb * 0.78, L + 0.28 * rb], [0, L + 0.62 * rb]];
  const g = lathe(prof, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), Bv.clone().sub(A).normalize()));
  g.translate(A.x, A.y, A.z);
  return g;
}
/**
 * The soft outline's shell (polish 1: the frog was green on green in the clover): a copy of a part pushed out along
 * its normals by t metres with its faces turned inside out, so only its far side draws and it shows as a thin dark
 * rim round the silhouette (about one art pixel at play zoom), never over the frog himself.
 */
function hull(geom, t) {
  const g = geom.index ? geom.toNonIndexed() : geom.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  const P = g.attributes.position.array, N = g.attributes.normal.array;
  for (let i = 0; i < P.length; i += 3) {
    P[i] += N[i] * t; P[i + 1] += N[i + 1] * t; P[i + 2] += N[i + 2] * t;
    N[i] = -N[i]; N[i + 1] = -N[i + 1]; N[i + 2] = -N[i + 2];
  }
  // swap each triangle's second and third corners (positions and normals): the winding turns over
  for (let tri = 0; tri < P.length; tri += 9) {
    for (const A of [P, N]) {
      for (let k = 0; k < 3; k++) {
        const a = A[tri + 3 + k];
        A[tri + 3 + k] = A[tri + 6 + k];
        A[tri + 6 + k] = a;
      }
    }
  }
  g.attributes.position.needsUpdate = true;
  g.attributes.normal.needsUpdate = true;
  return g;
}
/** the outline's thickness (metres): about one art pixel at play zoom 26 to 30 */
const LINE = 0.034;

/** a point on an ellipsoid (centre c, radii r) along the direction d from its centre, pushed out by `out` metres */
function onEllipsoid(c, r, d, out = 0) {
  const v = new THREE.Vector3(...d).normalize();
  const k = 1 / Math.sqrt((v.x / r[0]) ** 2 + (v.y / r[1]) ** 2 + (v.z / r[2]) ** 2);
  return [c[0] + v.x * (k + out), c[1] + v.y * (k + out), c[2] + v.z * (k + out)];
}
/** mirror a list of points to the frog's right side (x -> -x) */
const mx = (pts) => pts.map(([x, y, z]) => [-x, y, z]);
/** a small stable hash noise in bind space (spots, bands), 0..1 */
function hash3(x, y, z) {
  const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return v - Math.floor(v);
}
function vnoise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hash3(ix + a, iy + b, iz + c);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v), l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v), w);
}

// ---- the body --------------------------------------------------------------------------------------------------

/**
 * Build the frog's rig and parts. Returns { R, M, tris } (the rig is built: one skinned mesh per material).
 */
export function frogModel() {
  const M = {
    skin: heroMat(RAMP.skin, RAMP.belly, { outline: 0.92, lift: 0.06, grain: 0.08 }),
    eye: heroMat(RAMP.gold, RAMP.mask, { outline: 1, lift: 0.04, grain: 0.03 }),
    accent: heroMat(RAMP.toe, RAMP.acorn, { outline: 1, lift: 0.04 }),
    mouth: heroMat(RAMP.pink, RAMP.mouth, { outline: 0.9, lift: 0.03 }),
    // the outline shell: flat dark, no lighting of its own to speak of, no composite line on top of it
    line: heroMat(RAMP.line, RAMP.line, { outline: 0, lift: 0, sunK: 0.1, skyK: 0.05, grain: 0, speckle: 0, lampK: 0.4 }),
  };
  const R = new SkinRig(KIND);
  R.bone('hips', null, 0, 0.27, -0.27);
  R.bone('chest', 'hips', 0, 0.34, -0.1);
  R.bone('head', 'chest', 0, 0.52, 0.17);
  R.bone('jaw', 'head', 0, 0.57, 0.13);
  R.bone('throat', 'jaw', 0, 0.48, 0.27);
  R.bone('hat', 'head', ...HAT_AT);
  for (const [S, sd] of [['L', 1], ['R', -1]]) {
    R.bone('eye' + S, 'head', sd * EYE.c[0], EYE.c[1], EYE.c[2]);
    R.bone('lid' + S, 'eye' + S, sd * EYE.c[0], EYE.c[1], EYE.c[2]);
  }
  for (const [S, sd] of [['L', 1], ['R', -1]]) {
    R.bone('arm' + S, 'chest', sd * SHOULDER[0], SHOULDER[1], SHOULDER[2]);
    R.bone('fore' + S, 'arm' + S, sd * ELBOW[0], ELBOW[1], ELBOW[2]);
    R.bone('hand' + S, 'fore' + S, sd * WRIST[0], WRIST[1], WRIST[2]);
  }
  for (const [S, sd] of [['L', 1], ['R', -1]]) {
    R.bone('leg' + S, 'hips', sd * HIP[0], HIP[1], HIP[2]);
    R.bone('thigh' + S, 'leg' + S, sd * HIP[0], HIP[1], HIP[2]);
    R.bone('shin' + S, 'thigh' + S, sd * KNEE[0], KNEE[1], KNEE[2]);
    R.bone('foot' + S, 'shin' + S, sd * HEEL[0], HEEL[1], HEEL[2]);
    R.bone('toes' + S, 'foot' + S, sd * TOE0[0], TOE0[1], TOE0[2]);
  }

  // skin tones: green over cream. The cream comes up the flanks and fills the throat; the back carries a few soft
  // darker spots and a lighter ridge line down each side
  const belly = (lo, hi) => (x, y, z, nx, ny) => sstep(lo, hi, -ny);
  const backSpots = (x, y, z, nx, ny) => {
    const n = vnoise3(x * 13 + 3, y * 13, z * 13 - 2);
    const spot = ny > -0.1 ? -0.11 * sstep(0.62, 0.74, n) : 0;
    const ridge = ny > 0.25 && Math.abs(Math.abs(x) - 0.17) < 0.03 ? 0.05 : 0;
    return spot + ridge + 0.03 * sstep(0.3, 0.9, ny);
  };

  // the rump and the trunk (the trunk leans up at the front; its back half follows the hips)
  const rump = ellipsoid(0.215, 0.19, 0.23, 0, 0.255, -0.33, 12, 9);
  R.add(rump, M.skin, 'hips', { blend: belly(0.25, 0.7), light: backSpots });
  R.add(hull(rump, LINE), M.line, 'hips');
  const trunk = pitchAbout(ellipsoid(0.262, 0.22, 0.37, 0, 0.395, -0.04, 14, 10), -0.42, [0, 0.395, -0.04]);
  const trunkW = (x, y, z) => sstep(-0.34, -0.02, z);
  R.add(trunk, M.skin, 'chest', { bone2: 'hips', weight: trunkW, blend: (x, y, z, nx, ny, nz) => Math.max(sstep(0.0, 0.55, -ny), sstep(0.15, 0.32, z) * sstep(0.1, -0.5, ny) * sstep(0.55, 0.45, y)), light: backSpots });
  R.add(hull(trunk, LINE), M.line, 'chest', { bone2: 'hips', weight: trunkW });
  // the throat and chest under the chin, cream
  R.add(ellipsoid(0.215, 0.13, 0.17, 0, 0.44, 0.24, 10, 7), M.skin, 'chest', { blend: (x, y, z, nx, ny, nz) => sstep(-0.2, 0.3, nz) * 0.9 + 0.1, light: 0.02 });

  // the head: the upper head (skull and snout, flat underneath at the mouth line), the lower jaw (flat on top)
  const H = HEAD;
  const upper = flatBottom(ellipsoid(H.r[0], H.r[1], H.r[2], ...H.c, 16, 11), H.mouthY + 0.003);
  warp(upper, (v) => {
    // the snout narrows and the brow swells a little behind the eyes
    const f = sstep(0.3, 0.6, v.z);
    v.x *= 1 - 0.2 * f;
    if (v.y > H.mouthY + 0.01) v.y += 0.012 * sstep(0.1, 0.3, v.z) * (1 - f);
  });
  R.add(upper, M.skin, 'head', { blend: (x, y, z, nx, ny) => sstep(-0.2, -0.8, ny) * 0.9, light: (x, y, z, nx, ny) => 0.035 * sstep(0.2, 0.9, ny) });
  R.add(hull(upper, LINE), M.line, 'head');
  const jaw = warp(ellipsoid(H.r[0] - 0.012, 0.1, H.r[2] - 0.012, H.c[0], 0.575, H.c[2] - 0.004, 14, 8), (v) => {
    if (v.y > H.mouthY - 0.002) v.y = H.mouthY - 0.002;
    const f = sstep(0.3, 0.6, v.z);
    v.x *= 1 - 0.2 * f;
  });
  R.add(jaw, M.skin, 'jaw', { blend: (x, y, z, nx, ny) => sstep(0.25, -0.35, ny), light: 0.0 });
  R.add(hull(jaw, LINE), M.line, 'jaw');
  // inside the mouth: hidden in the head while it is shut, pink in the gap when the jaw drops
  R.add(ellipsoid(0.2, 0.034, 0.215, 0, H.mouthY + 0.016, 0.34, 10, 4), M.mouth, 'jaw', { blend: (x, y, z) => (Math.abs(x) > 0.15 || z < 0.2 ? 1 : 0), light: -0.02 });
  // the vocal sac (rests inside the throat; the croak balloons it out under the chin)
  R.add(ellipsoid(0.16, 0.085, 0.14, 0, 0.485, 0.31, 12, 7), M.skin, 'throat', { blend: 1, light: 0.05 });

  // the eyes: big gold balls on top of the head, horizontal dark pupils, a pale glint; green upper lids
  for (const sd of [1, -1]) {
    const S = sd > 0 ? 'L' : 'R';
    const c = [sd * EYE.c[0], EYE.c[1], EYE.c[2]];
    const out = new THREE.Vector3(sd * EYE_OUT.x, EYE_OUT.y, EYE_OUT.z);
    R.add(hull(ellipsoid(EYE.r, EYE.r, EYE.r, ...c, 12, 9), LINE * 0.8), M.line, 'eye' + S);
    R.add(ellipsoid(EYE.r, EYE.r, EYE.r, ...c, 12, 9), M.eye, 'eye' + S, { tag: 'iris', light: (x, y, z, nx, ny, nz) => 0.07 * ny - 0.06 * sstep(0.2, -0.6, nx * sd) });
    // a dark ring where the gold meets the lid sits in the lid's own outline; the pupil is a horizontal oval
    const pc = [c[0] + out.x * (EYE.r - 0.012), c[1] + out.y * (EYE.r - 0.012), c[2] + out.z * (EYE.r - 0.012)];
    R.add(ellipsoidAlong(0.05, 0.031, 0.024, pc, out, 8, 5), M.eye, 'eye' + S, { tag: 'iris', blend: 1, light: -0.04 });
    const up = new THREE.Vector3(0, 1, 0);
    const gl = out.clone().multiplyScalar(EYE.r + 0.004).addScaledVector(up, 0.03).add(new THREE.Vector3(0, 0, 0.012));
    R.add(ellipsoid(0.02, 0.02, 0.02, c[0] + gl.x, c[1] + gl.y, c[2] + gl.z, 5, 3), M.eye, 'eye' + S, { tag: 'iris', light: 0.42 });
    // the upper lid: a cap over the top and back of the eye (it rolls forward and down to blink)
    const lid = new THREE.SphereGeometry(EYE.r + 0.011, 12, 5, 0, TAU, 0, Math.PI * 0.36);
    lid.applyMatrix4(_m.makeRotationX(-1.12)); // tipped well back: a brow over the back of the eye, the gold shows round
    lid.translate(...c);
    R.add(lid, M.skin, 'lid' + S, { light: (x, y, z, nx, ny) => 0.02 + 0.04 * sstep(0.3, 0.9, ny) });
    // a socket ring round the eye's base, in the head's green (the eye sits in a bump of skin)
    R.add(ellipsoid(EYE.r * 0.86, EYE.r * 0.5, EYE.r * 0.9, c[0] * 0.95, c[1] - 0.088, c[2] - 0.012, 10, 5), M.skin, 'head', { light: 0.01 });
    // the dark eye stripe: from the nostril along the snout's ridge into the eye, and out behind it to the eardrum
    const front = [[0.34, 0.3, 1], [0.6, 0.36, 0.8], [0.8, 0.42, 0.46]].map((d) => onEllipsoid(H.c, H.r, [d[0] * sd, d[1], d[2]], 0.002));
    R.add(tubeThrough(front, (t) => 0.007 + 0.006 * t, 4, 5), M.eye, 'head', { blend: 1, light: 0.1 });
    const back = [[0.9, 0.5, -0.12], [0.96, 0.22, -0.36], [0.92, 0.0, -0.52]].map((d) => onEllipsoid(H.c, H.r, [d[0] * sd, d[1], d[2]], 0.002));
    R.add(tubeThrough(back, (t) => 0.016 - 0.005 * t, 4, 5), M.eye, 'head', { blend: 1, light: 0.03 });
    // the eardrum: a dark disc behind the eye
    const ear = onEllipsoid(H.c, H.r, [0.95 * sd, 0.0, -0.42], 0.0);
    R.add(ellipsoidAlong(0.05, 0.046, 0.012, ear, new THREE.Vector3(sd * 0.95, 0.05, -0.3), 8, 4), M.eye, 'head', { blend: 1, light: 0.06 });
    // a nostril on the snout's top
    const no = onEllipsoid(H.c, H.r, [0.12 * sd, 0.45, 1], 0.0);
    R.add(ellipsoid(0.016, 0.012, 0.016, no[0], no[1], no[2] - 0.02, 5, 3), M.eye, 'head', { blend: 1, light: -0.04 });
  }
  // the mouth line: round the snout at the lip, up a little at the corners (a smile)
  {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const a = (-0.5 + i / 10) * Math.PI * 1.08; // across the front, from the right corner to the left
      const d = [Math.sin(a), 0, Math.cos(a)];
      const p = onEllipsoid([H.c[0], H.mouthY, H.c[2]], [H.r[0] - 0.006, 1, H.r[2] - 0.006], d, 0.006);
      p[0] *= 1 - 0.2 * sstep(0.3, 0.6, p[2]);
      p[1] = H.mouthY + 0.004 + 0.022 * Math.pow(Math.abs(Math.sin(a)), 4);
      pts.push(p);
    }
    R.add(tubeThrough(pts, 0.0065, 4, 14), M.eye, 'head', { blend: 1, light: 0.14 });
  }

  // the acorn cap: a scaly brown cup on the back of the head, a little stalk on top, worn tipped back and to one side
  {
    const prof = [[0.0, 0.118], [0.045, 0.114], [0.088, 0.098], [0.118, 0.072], [0.138, 0.04], [0.146, 0.012], [0.142, -0.006], [0.12, -0.012], [0.07, -0.008], [0.0, -0.004]];
    const cup = lathe(prof, 16);
    const stalk = cylinder([0, 0.11, 0], [0.012, 0.172, -0.01], 0.021, 0.015, 6);
    const tip = ellipsoid(0.019, 0.014, 0.019, 0.012, 0.174, -0.01, 6, 4);
    for (const g of [cup, stalk, tip]) {
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.32, 0, 0.2, 'YXZ')));
      g.translate(...HAT_AT);
    }
    // the cap's rows of little scales: a checker of lighter and darker vertices in rings
    const scales = (x, y, z) => {
      const lx = x - HAT_AT[0], ly = y - HAT_AT[1], lz = z - HAT_AT[2];
      const row = Math.floor((ly + 0.02) / 0.026);
      const a = Math.atan2(lz, lx) / TAU;
      const col = Math.floor(a * 18 + row * 0.5);
      return ((row + col) % 2 ? 0.07 : -0.05) + (ly < 0 ? -0.08 : 0);
    };
    R.add(cup, M.accent, 'hat', { blend: 1, light: scales });
    R.add(stalk, M.accent, 'hat', { blend: 1, light: -0.07 });
    R.add(tip, M.accent, 'hat', { blend: 1, light: -0.02 });
  }

  // front legs: short arms straight down to splayed hands with four fingers, orange-tipped
  for (const sd of [1, -1]) {
    const S = sd > 0 ? 'L' : 'R';
    const sh = [sd * SHOULDER[0], SHOULDER[1], SHOULDER[2]];
    const el = [sd * ELBOW[0], ELBOW[1], ELBOW[2]];
    const wr = [sd * WRIST[0], WRIST[1], WRIST[2]];
    const under = (x, y, z, nx, ny) => sstep(-0.35, -0.8, ny) * 0.8;
    R.add(spindle(sh, el, 0.074, 0.06, 8), M.skin, 'arm' + S, { blend: under, light: -0.01 });
    R.add(hull(spindle(sh, el, 0.074, 0.06, 8), LINE * 0.75), M.line, 'arm' + S);
    R.add(spindle(el, wr, 0.058, 0.046, 7), M.skin, 'fore' + S, { blend: under, light: 0.01 });
    R.add(hull(spindle(el, wr, 0.058, 0.046, 7), LINE * 0.7), M.line, 'fore' + S);
    const palm = [wr[0] + sd * 0.005, 0.03, wr[2] + 0.03];
    R.add(ellipsoid(0.058, 0.026, 0.06, ...palm, 8, 4), M.skin, 'hand' + S, { light: 0.0 });
    for (let f = 0; f < 4; f++) {
      const a = (-0.62 + f * 0.42) * sd + sd * 0.15; // fanned, turned a little in
      const len = [0.068, 0.085, 0.085, 0.07][f];
      const end = [palm[0] + Math.sin(a) * (0.05 + len), 0.02, palm[2] + Math.cos(a) * (0.05 + len)];
      const base = [palm[0] + Math.sin(a) * 0.035, 0.026, palm[2] + Math.cos(a) * 0.035];
      R.add(capsule(base, end, 0.016, 5, 1), M.skin, 'hand' + S, { light: 0.02 });
      R.add(ellipsoid(0.027, 0.022, 0.027, end[0], 0.022, end[2], 5, 3), M.accent, 'hand' + S, { light: 0.03 });
    }
  }

  // hind legs (in the plane x = +-HX; the pose splays them): a big thigh, the shin folded back under it, the long
  // foot forward along the ground and five long webbed toes, orange-tipped. A few darker bands across the leg.
  const bands = (along) => (x, y, z) => (Math.sin(along(x, y, z) * 44) > 0.62 ? -0.07 : 0.01);
  for (const sd of [1, -1]) {
    const S = sd > 0 ? 'L' : 'R';
    const P = (p) => [sd * p[0], p[1], p[2]];
    const hip = P(HIP), knee = P(KNEE), heel = P(HEEL), toe0 = P(TOE0);
    const inner = (x, y, z, nx, ny) => sstep(-0.25, -0.8, ny) * 0.75;
    R.add(spindle(hip, knee, 0.105, 0.066, 9), M.skin, 'thigh' + S, { blend: inner, light: bands((x, y, z) => z - y * 0.3) });
    R.add(hull(spindle(hip, knee, 0.105, 0.066, 9), LINE * 0.85), M.line, 'thigh' + S);
    R.add(spindle(knee, heel, 0.064, 0.043, 8), M.skin, 'shin' + S, { blend: inner, light: bands((x, y, z) => -z + y * 0.2) });
    R.add(hull(spindle(knee, heel, 0.064, 0.043, 8), LINE * 0.75), M.line, 'shin' + S);
    R.add(spindle(heel, [toe0[0], toe0[1] + 0.006, toe0[2]], 0.044, 0.032, 7), M.skin, 'foot' + S, { blend: inner, light: -0.01 });
    // the toes: five, fanned forward, the fourth the longest; a thin web between them
    const fan = [-0.5, -0.24, 0.0, 0.22, 0.44];
    const lens = [0.1, 0.135, 0.165, 0.19, 0.14];
    for (let f = 0; f < 5; f++) {
      const a = fan[f] * sd;
      const end = [toe0[0] + Math.sin(a) * lens[f], 0.02, toe0[2] + Math.cos(a) * lens[f]];
      R.add(capsule([toe0[0], 0.026, toe0[2]], end, 0.015, 5, 1), M.skin, 'toes' + S, { light: 0.02 });
      R.add(ellipsoid(0.026, 0.021, 0.026, end[0], 0.022, end[2], 5, 3), M.accent, 'toes' + S, { light: 0.03 });
    }
    R.add(flatBottom(ellipsoid(0.085, 0.01, 0.075, toe0[0] + sd * 0.012, 0.022, toe0[2] + 0.07, 8, 3), 0.016), M.skin, 'toes' + S, { blend: 0.25, light: 0.05 });
  }

  // a bounding sphere that holds the leap's trailing legs and the croak's sac
  R.build({ center: [0, 0.4, -0.2], radius: 1.45 });
  let tris = 0;
  for (const m of R.meshes) tris += m.mesh.geometry.index.count / 3;
  return { R, M, tris };
}
