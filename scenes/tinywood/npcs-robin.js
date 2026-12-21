import { THREE, SkinRig, npcMat, Body, TAU, clamp, lerp, smooth, sstep, angDiff, turnTo, headingTo, keys, wob, env, lin } from './npcs-kit.js';
import { ellipsoid, capsule, tubeThrough, warp, cylinder } from '../crypt/hero-kit.js';
import { Rng } from '../../engine/noise.js';

// (the dark rework, Dec 5) She is a CARRION CROW now: blue-black, a heavy hooked beak, the same body, flight and api
// (npcs.robin and npcs.crow are the same object). What follows describes the robin she was built as.
//
// The robin (DESIGN.md section 5): the mother, a friendly giant. About 3.2 m to the crown, plump and upright: a warm
// orange face and breast, a cream belly, an olive-brown back, wings and tail, bright dark eyes, a thin dark beak and
// legs. Flight with real wing beats (bursts of flaps between short bounds, the way robins fly), the folded wings swap
// for the open ones as she takes off and lands.
//
// Before the story ends she only passes over, every few minutes by day: high across the clod, her shadow sweeping the
// moss (the shadow map: she is on the shadow layer), a call from above, and life's alarm (ctx.modules.life.alarm) so
// the beetles and butterflies scatter. After the story (robin.afterStory()) she sometimes lands in the meadow and hops
// about, cocks her head, and tugs a worm. At the finale she comes down out of the light to the basket and carries it
// up and away (robin.descend).
//
// One SkinRig on two materials (the olive and cream plumage; the orange breast with the dark eyes, beak and legs):
// two draw calls and their shadows, only while she is out.
//
// api: who, pos, state, flyover(o) -> Promise, land(x, z) -> Promise (she lands, then hops about until leave()),
// leave() -> Promise, descend(target, onTake) -> Promise (onTake(beak) when she takes it; beak is an Object3D at her
// beak's tip, placed that same step, the story parents the basket's silk to), beak, afterStory(), auto (schedule
// flags), pose(name, phase), and (the leftovers, Dec 7) flyTo(x, z, o) and guide(x, z, o): fly low to a spot and come
// down on it; guide leads the archer there, circling when she falls behind (see guideTo below)

const H = 3.2;
// (integrate, Nov 24) the model is built 3.2 m to the crown and drawn at SCALE. (polish 1, Nov 29) 1.35 -> 2.45: about
// 7.8 m to the crown, six mice tall, her beak about the mouse's height; wings about 17 m across. A giant whose landing
// makes everything hold its breath. Every offset below (the descend's beak, the pool, hops) scales with it.
const SCALE = 2.45;
const FLY_V = 9; // m/s across (heavier, slower beats than before)
const FLY_Y = 15; // flyover height over the ground (over the tall grass at her size, low enough to cross the play view)
const GAP = [150, 300]; // seconds between flyovers by day
const HOP_T = 0.46; // a ground hop's seconds (heavier at her size)
const DESC_PITCH = -1.05; // the descent's hang: nearly upright, the belly and the wings' undersides to the front
// (the leftovers, Dec 7) the crow's own shape: it kept the robin's round upright body, short wings and fan tail and read
// as a ball from above. Now a longer lower body, a smaller flatter head, a heavier beak, wings WS times as long with
// long fingered primaries, and a wedge tail.
const WS = 1.32; // the open wing's span past the shoulder, times the robin's

function buildModel(M) {
  const R = new SkinRig('npc-robin');
  R.bone('body', null, 0, 1.5, 0);
  R.bone('head', 'body', 0, 2.2, 0.5);
  R.bone('beakU', 'head', 0, 2.52, 1.08);
  R.bone('beakL', 'head', 0, 2.46, 1.08);
  R.bone('tail', 'body', 0, 1.25, -0.95);
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    R.bone('wing' + s, 'body', k * 0.72, 2.0, 0.35);
    R.bone('hand' + s, 'wing' + s, k * (0.55 + 1.45 * WS), 2.0, 0.2);
    R.bone('fold' + s, 'body', k * 0.75, 2.0, 0.35);
    R.bone('thigh' + s, 'body', k * 0.3, 1.0, 0.1);
    R.bone('leg' + s, 'thigh' + s, k * 0.3, 0.78, 0.12);
    R.bone('foot' + s, 'leg' + s, k * 0.31, 0.06, 0.24);
  }
  const feather = (o = {}) => (x, y, z, nx, ny, nz) => (o.light || 0) + 0.06 * clamp(ny) - 0.07 * clamp(-ny) + 0.04 * Math.sin(x * 19 + z * 7) * Math.sin(y * 23);

  // ---- the body: a plump upright egg, split by colour: the orange breast, the cream belly, the olive back
  const bodyG = warp(ellipsoid(0.78, 0.9, 1.5, 0, 0, 0, 22, 16), (v) => {
    v.z += 0.06 * sstep(-0.2, -1.0, v.y) * sstep(0, 1, v.z); // the belly rounds forward low
    v.x *= 1 - 0.25 * sstep(0.2, -1.5, v.z); // narrowing to the rump
  });
  bodyG.rotateX(-0.48);
  bodyG.translate(0, 1.55, -0.08);
  const region = (x, y, z, nx, ny, nz) => {
    // facing forward and high: the breast; forward and low: the belly; behind and over the top: the back
    const front = nz * 0.9 + ny * 0.25;
    if (front > 0.15 && y > 1.32) return 'breast';
    if (front > -0.05 && y <= 1.32) return 'belly';
    if (ny < -0.55) return 'belly';
    return 'back';
  };
  addSplit(R, bodyG, region, {
    breast: [M.bright, 'body', { light: feather({}) }],
    belly: [M.plum, 'body', { light: feather({ light: 0.04 }), blend: 1 }],
    back: [M.plum, 'body', { light: feather({}) }],
  });
  // ---- the head: round, the face and throat orange, the crown and nape olive
  const headG = warp(ellipsoid(0.52, 0.5, 0.64, 0, 2.55, 0.58, 18, 14), (v) => {
    v.y -= 0.08 * sstep(2.7, 3.05, v.y); // a flat crown
  });
  addSplit(R, headG, (x, y, z, nx, ny, nz) => (nz > 0.05 && ny < 0.62 ? 'face' : 'crown'), {
    face: [M.bright, 'head', { light: feather({ light: 0.03 }) }],
    crown: [M.plum, 'head', { light: feather({}) }],
  });
  // a soft grey-blue edge between the orange and the olive (a few feathers' width), as robins have
  // the eyes: big, dark and bright, with a glint
  for (const k of [1, -1]) {
    R.add(ellipsoid(0.09, 0.09, 0.08, k * 0.38, 2.68, 0.96, 10, 8), M.bright, 'head', { blend: 1, light: (x, y, z, nx, ny) => 0.05 * clamp(ny) });
    R.add(ellipsoid(0.03, 0.03, 0.025, k * 0.43, 2.72, 1.01, 6, 4), M.plum, 'head', { blend: 1, light: 0.4 });
  }
  // the beak. (the dark rework, Dec 5) The carrion crow's: long, deep and heavy, the upper half arched and hooked
  // at the tip, bristles over its root. It was the robin's short fine spike (radius 0.1, to z 1.52).
  R.add(warp(cylinder([0, 2.57, 1.0], [0, 2.46, 1.8], 0.27, 0.035, 8), (v) => {
    const t = clamp((v.z - 1.0) / 0.8);
    v.y += 0.09 * Math.sin(t * Math.PI) - 0.07 * t * t; // the arch of the culmen, the tip turned down
    v.x *= 0.72;
  }), M.bright, 'beakU', { blend: 1, light: (x, y, z) => 0.1 + 0.1 * sstep(1.1, 1.7, z) });
  R.add(cylinder([0, 2.44, 1.02], [0, 2.42, 1.7], 0.19, 0.025, 8).scale(0.74, 1, 1), M.bright, 'beakL', { blend: 1, light: 0.02 });
  R.add(ellipsoid(0.2, 0.13, 0.24, 0, 2.62, 1.1, 8, 6), M.plum, 'head', { light: 0.05 }); // the bristles over its root
  // ---- the tail: a fan of long feathers, cocked a little
  {
    const g = new THREE.BufferGeometry();
    const pts = [];
    const n = 7;
    for (let i = 0; i < n; i++) {
      // a wedge: the middle feathers longest, the fan narrow
      const a0 = ((i / n) * 2 - 1) * 0.3, a1 = (((i + 1) / n) * 2 - 1) * 0.3;
      const len = 1.85 - 0.55 * Math.abs(i + 0.5 - n / 2) / (n / 2);
      const p = (a, l) => [Math.sin(a) * l, 1.25 - Math.cos(a) * l * 0.45, -0.95 - Math.cos(a) * l * 0.92];
      const c = [0, 1.25, -0.95];
      pts.push(...c, ...p(a1, len), ...p(a0, len));
      pts.push(...c, ...p(a0, len), ...p(a1, len));
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.computeVertexNormals();
    const thick = warp(ellipsoid(0.26, 0.07, 0.95, 0, 1.0, -1.75, 10, 6), (v) => {
      v.x *= 1 + 0.35 * sstep(-1.2, -2.4, v.z) - 0.5 * sstep(-2.3, -2.7, v.z); // out a little, then to the wedge's point
    });
    thick.rotateX(-0.42);
    R.add(thick, M.plum, 'tail', { light: feather({ light: -0.06 }) });
  }
  // ---- the folded wings: long leaves along her sides from the shoulder to past the rump
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const w = warp(ellipsoid(0.22, 0.46, 1.5, 0, 0, 0, 12, 10), (v) => {
      v.y -= 0.18 * (v.z / 1.5) ** 2; // a gentle curve
      v.x *= 1 - 0.45 * sstep(0, -1.4, v.z);
    });
    w.rotateX(-0.36);
    w.translate(k * 0.7, 1.62, -0.62);
    R.add(w, M.plum, 'fold' + s, {
      tag: 'fold',
      light: (x, y, z, nx, ny, nz) => feather({ light: -0.03 })(x, y, z, nx, ny, nz) - 0.1 * sstep(-0.6, -1.3, z) + (Math.abs(y - 1.95 + z * 0.4) < 0.07 && z > -0.4 ? 0.12 : 0),
    });
  }
  // ---- the open wings (polish 1, Nov 29: they were one flat extruded planform, so front-on in flight they read as two
  // thin grey sticks beside an orange ball). Now each wing is a cambered, arched panel with real thickness (the arm
  // and the hand, bent smoothly at the wrist), a scalloped row of secondaries, a lighter covert band with a buff bar,
  // and seven separate primaries fanned from the hand, each twisted on its own axis so the fingers show as stacked
  // feather planes from every side; tips dark, bases lighter, the undersides a soft buff-grey.
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const wingTone = (x, y, z, nx, ny, nz) => {
      const ax = Math.abs(x), zc = z - 0.2;
      let l = 0.05 * clamp(ny) + 0.025 * Math.sin(ax * 23) * Math.sin(z * 11);
      if (zc > 0.05) l += 0.08; // the coverts, lighter
      if (Math.abs(zc + 0.12) < 0.07 && ax < 2.4) l += 0.12; // a buff wing bar
      if (zc < -0.45) l -= 0.07; // the flight feathers
      if (zc < -0.8) l -= 0.04;
      return l;
    };
    R.add(wingPanel(k), M.plum, 'wing' + s, { tag: 'open', bone2: 'hand' + s, weight: (x) => 1 - sstep(0.55 + 1.2 * WS, 0.55 + 1.8 * WS, Math.abs(x)), light: wingTone, blend: (x, y, z, nx, ny) => (ny < -0.3 ? 0.62 : 0) });
    // the primaries: fanned from the hand, leading one first; twisted so their faces turn up and forward
    for (let i = 0; i < 7; i++) {
      const f = i / 6;
      const bx = 0.55 + (1.87 + 0.5 * (1 - f) - 0.05 * f) * WS, bz = 0.22 - 0.72 * f; // base on the hand (planform x, z)
      const th = -0.16 + 0.9 * f; // angle back from straight out: the crow's spread fingers
      const len = 1.75 - 0.15 * Math.abs(f - 0.3) - (i === 0 ? 0.25 : 0);
      const wid = 0.12 + 0.03 * f;
      const g = warp(ellipsoid(len / 2, 0.028, wid, len / 2, 0, 0, 14, 6), (v) => {
        const t = clamp(v.x / len);
        v.z *= 1 - 0.35 * t * t; // narrower, rounded tips
        v.z -= 0.05 * t; // the vane curves back a little
        v.y += 0.12 * t * t; // and the tip curls up
      });
      g.rotateX(0.32 + 0.06 * i); // the twist: leading edge up, so the feather faces show from the front and the side
      g.rotateY(th);
      g.translate(bx, 2.0 + 0.04 - 0.05 * f, 0.2 + bz);
      if (k < 0) {
        g.scale(-1, 1, 1); // the right wing: mirrored
        flipWinding(g);
      }
      g.computeVertexNormals();
      const dark = -0.06 - 0.03 * (1 - f);
      R.add(g, M.plum, 'hand' + s, {
        tag: 'open',
        light: (x, y, z, nx, ny) => dark - 0.11 * sstep(0.35, 1.0, (Math.abs(x) - bx) / len) + 0.04 * clamp(ny),
        blend: (x, y, z, nx, ny) => (ny < -0.3 ? 0.5 : 0),
      });
    }
  }
  // ---- legs: feathered thighs (belly cream), thin dark tarsi, three toes forward and one back
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    R.add(ellipsoid(0.26, 0.3, 0.3, k * 0.3, 0.98, 0.05, 10, 8), M.plum, 'thigh' + s, { blend: 1, light: feather({ light: -0.02 }) });
    R.add(capsule([k * 0.3, 0.8, 0.12], [k * 0.31, 0.08, 0.24], 0.055, 6, 1), M.bright, 'leg' + s, { blend: 1, light: 0.12 });
    for (const a of [-0.5, 0, 0.5]) R.add(capsule([k * 0.31, 0.05, 0.24], [k * 0.31 + Math.sin(a) * 0.34, 0.03, 0.24 + Math.cos(a) * 0.34], 0.04, 5, 1), M.bright, 'foot' + s, { blend: 1, light: 0.12 });
    R.add(capsule([k * 0.31, 0.05, 0.24], [k * 0.31, 0.03, -0.06], 0.04, 5, 1), M.bright, 'foot' + s, { blend: 1, light: 0.12 });
  }
  return R;
}

/** turn every triangle round (after a mirroring transform) so its faces point out again */
function flipWinding(g) {
  if (g.index) {
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i += 3) {
      const t = ix[i + 1];
      ix[i + 1] = ix[i + 2];
      ix[i + 2] = t;
    }
    return g;
  }
  const p = g.attributes.position.array;
  for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) {
    const t = p[i + 3 + k];
    p[i + 3 + k] = p[i + 6 + k];
    p[i + 6 + k] = t;
  }
  return g;
}

/**
 * one open wing's inner panel (arm and hand, planform x 0.55 to 2.95 out from the body): an arched, cambered slab with
 * a rounded leading edge and a scalloped trailing edge (the secondaries), top and bottom surfaces stitched at the rims.
 * k = 1 left (+x), -1 right. Bind space: the shoulder line at y 2.0, z offset 0.2.
 */
function wingPanel(k) {
  const NU = 44, NV = 9;
  const X0 = 0.55, X1 = 2.95;
  const le = (x) => 0.34 + 0.2 * Math.sin(Math.PI * clamp((x - 0.45) / 2.7)) - 0.16 * sstep(2.5, 2.95, x);
  const te = (x) => {
    const sc = Math.sqrt(Math.abs(Math.sin((Math.PI * (x - X0)) / 0.24)));
    return -0.96 - 0.09 * sc + 0.3 * sstep(2.0, 2.95, x) - 0.04 * sstep(0.55, 0.8, X0 + 0.8 - x);
  };
  const P = [];
  const at = (u, v, side) => {
    const x = lerp(X0, X1, u);
    const zl = le(x), zt = te(x);
    const z = lerp(zl, zt, Math.pow(v, 0.9));
    // camber (highest a third back from the leading edge), a gentle spanwise arch (tips lower), washout at the tips
    const cam = 0.17 * (1 - 0.45 * u) * Math.sin(Math.PI * Math.pow(v, 0.75));
    const arch = 0.12 * Math.sin(Math.PI * u * 0.85) - 0.1 * u * u;
    const th = (0.018 + 0.09 * Math.pow(1 - v, 1.4) * (1 - 0.5 * u)) * (v < 0.02 ? 0.6 : 1);
    const y = cam + arch - 0.05 * u * v + side * th * 0.5;
    return [k * (X0 + (x - X0) * WS), 2.0 + y, 0.2 + z];
  };
  for (const side of [1, -1]) for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) P.push(...at(i / NU, j / NV, side));
  const top = (i, j) => i * (NV + 1) + j;
  const bot = (i, j) => (NU + 1) * (NV + 1) + i * (NV + 1) + j;
  const idx = [];
  const quad = (a, b, c, d) => {
    // a b c d counter-clockwise seen from outside (for k = 1)
    if (k > 0) idx.push(a, b, c, a, c, d);
    else idx.push(a, c, b, a, d, c);
  };
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NV; j++) {
      quad(top(i, j), top(i + 1, j), top(i + 1, j + 1), top(i, j + 1));
      quad(bot(i, j), bot(i, j + 1), bot(i + 1, j + 1), bot(i + 1, j));
    }
  // the rims: leading edge, trailing edge, root and tip
  for (let i = 0; i < NU; i++) {
    quad(bot(i, 0), top(i, 0), top(i + 1, 0), bot(i + 1, 0));
    quad(top(i, NV), bot(i, NV), bot(i + 1, NV), top(i + 1, NV));
  }
  for (let j = 0; j < NV; j++) {
    quad(top(0, j), bot(0, j), bot(0, j + 1), top(0, j + 1));
    quad(bot(NU, j), top(NU, j), top(NU, j + 1), bot(NU, j + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** add a geometry split by triangle into named regions, each with its own [material, bone, opts] */
function addSplit(R, g, region, map) {
  const src = g.index ? g.toNonIndexed() : g;
  src.computeVertexNormals();
  const p = src.attributes.position.array, n = src.attributes.normal.array;
  const out = {};
  for (let i = 0; i < p.length; i += 9) {
    const cx = (p[i] + p[i + 3] + p[i + 6]) / 3, cy = (p[i + 1] + p[i + 4] + p[i + 7]) / 3, cz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
    const nx = (n[i] + n[i + 3] + n[i + 6]) / 3, ny = (n[i + 1] + n[i + 4] + n[i + 7]) / 3, nz = (n[i + 2] + n[i + 5] + n[i + 8]) / 3;
    const r = region(cx, cy, cz, nx, ny, nz);
    (out[r] ||= { p: [], n: [] });
    for (let k = 0; k < 9; k++) {
      out[r].p.push(p[i + k]);
      out[r].n.push(n[i + k]);
    }
  }
  for (const [r, d] of Object.entries(out)) {
    const m = map[r];
    if (!m) continue;
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3));
    ng.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3));
    R.add(ng, m[0], m[1], m[2]);
  }
}

// ---------------------------------------------------------------------------------------------

export function buildRobin(K) {
  const { world, L, cond, rig } = K;
  const M = {
    // (the dark rework) the crow's blacks; the robin's were 'robinBack' + 'robinBelly' and 'robinBreast' + 'robinDark'
    plum: npcMat('crowBack', 'crowBelly', { grain: 0.18, speckle: 0.65, sunK: 0.58, wrap: 0.16, skyK: 0.24, lift: 0.04, outline: 0.8 }),
    bright: npcMat('crowBreast', 'crowDark', { grain: 0.14, speckle: 0.55, sunK: 0.56, wrap: 0.18, skyK: 0.24, lift: 0.05, outline: 0.82 }),
  };
  const R = buildModel(M);
  const body = new Body(K, R, { center: [0, 1.8, -0.2], radius: 4.2, pool: [1.1 * SCALE, 1.3 * SCALE], solid: 0.55, depth: 1.0, lean: 0.2, cull: 0 });
  R.group.scale.setScalar(SCALE);
  const B = body.B, P = body.P;
  const rng = new Rng(1414);
  const beak = new THREE.Object3D();
  beak.name = 'npc-robin-beak';
  beak.userData.npcs = true;
  K.scene.add(beak);

  const st = {
    state: 'away', t: 0, time: 0,
    x: 0, y: 60, z: 0, h: 0, pitch: 0, roll: 0,
    flap: 0, flapK: 0, open: 0, bound: 0,
    look: { yaw: 0, pitch: 0, tilt: 0 },
    path: null, // the flight: { p0, p1, ... }
    hop: null, act: null, worm: null,
    nextFly: rng.float(40, 90), // the first flyover comes soon after the day starts
    free: false, // after the story: she may land in the meadow
    held: null,
    landT: 0,
    beakOpen: 0,
  };
  const pos = new THREE.Vector3(0, 60, 0);
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
  const promise = { resolve: null };
  const done = () => {
    const r = promise.resolve;
    promise.resolve = null;
    r?.();
  };
  function setState(s) {
    st.state = s;
    st.t = 0;
    if (s !== 'ground') st.perch = false;
  }
  const call = (what = 'call') => K.emit('robin', { what, x: pos.x, y: pos.y, z: pos.z });

  // ---- a flyover: a straight pass across the clod (bounding flight), over the view if a hero is about
  function flyover(o = {}) {
    return new Promise((resolve) => {
      done();
      promise.resolve = resolve;
      const c = o.over || (K.heroes.all()[0]?.pos ?? rig.target);
      const a = o.dir ?? rng.float(0, TAU);
      const dx = Math.sin(a), dz = Math.cos(a);
      const span = o.span ?? 70;
      const cx = c.x + rng.float(-6, 6), cz = c.z + rng.float(-6, 6);
      st.path = { kind: 'over', x0: cx - dx * span, z0: cz - dz * span, x1: cx + dx * span, z1: cz + dz * span, len: span * 2, alt: o.alt ?? FLY_Y, called: false, alarmed: false };
      st.h = headingTo(dx, dz);
      setState('flyover');
      flyStep(0);
    });
  }
  function flyStep(dt) {
    const p = st.path;
    const s = Math.min(1, (st.t * FLY_V) / p.len);
    const gx = lerp(p.x0, p.x1, s), gz = lerp(p.z0, p.z1, s);
    const gy = Math.max(L.height(gx, gz), 0);
    // bounding: up a little in each burst of flaps, a sink in each short glide
    pos.set(gx, gy + p.alt + 0.8 * Math.sin(st.t * 2.2) + 2 * Math.sin(s * Math.PI), gz);
    st.pitch = 0.05 * Math.cos(st.t * 2.2);
    st.roll = 0.06 * Math.sin(st.t * 0.9);
    if (!p.alarmed && s > 0.32) {
      p.alarmed = true;
      try {
        K.modules.life?.alarm?.(gx + (p.x1 - p.x0) / p.len * 14, gz + (p.z1 - p.z0) / p.len * 14, 22);
      } catch (e) {
        console.error('[npcs] robin: life.alarm failed', e);
      }
      K.emit('robin', { what: 'shadow', x: gx, y: gy, z: gz });
    }
    if (!p.called && s > 0.45) {
      p.called = true;
      call('call');
      st.beakT = 0.8;
    }
    if (s >= 1) {
      setState('away');
      pos.y = 80;
      st.nextFly = rng.float(GAP[0], GAP[1]);
      done();
    }
  }

  // ---- landing: in from high behind, a glide down, the flare, then she hops about
  const noLand = []; // places she will not land: { x, z, r } (the story keeps her out of the lair)
  function land(x, z) {
    if (noLand.some((p) => Math.hypot(x - p.x, z - p.z) < p.r)) return Promise.resolve(false);
    return new Promise((resolve) => {
      done();
      const gy = K.groundY(x, z);
      const a = rng.float(0, TAU);
      const from = new THREE.Vector3(x - Math.sin(a) * 38, gy + 24, z - Math.cos(a) * 38);
      st.path = { kind: 'land', from, to: new THREE.Vector3(x, gy, z), dur: 6.5 };
      st.h = headingTo(Math.sin(a), Math.cos(a));
      pos.copy(from);
      setState('land');
      promise.resolve = null;
      st.onLanded = resolve;
      call('call');
    });
  }
  // ---- feeding at a kill (the final round, Dec 7): it waits out the fight, then comes down behind the body
  // clear: no foe awake this near the kill or the archer; calm: for this long; wait: then it gives up; off: metres
  // from the body; keep: never this near a hero; lane: never this near the line from the camera to a hero
  const FEED = { clear: 15, calm: 2.5, wait: 50, off: 3.4, keep: 3.6, lane: 3.4 };
  let feed = null;
  function fightNear(x, z) {
    const hs = K.heroes.all();
    for (const f of world.foes || []) {
      if (!f.alive || !f.awake) continue;
      if (Math.hypot(f.pos.x - x, f.pos.z - z) < FEED.clear) return true;
      for (const h of hs) if (Math.hypot(f.pos.x - h.pos.x, f.pos.z - h.pos.z) < FEED.clear) return true;
    }
    return false;
  }
  /** a spot beside the kill at (x, z): behind the body from the default camera (which looks from +x +z), clear of heroes */
  function feedSpot(x, z) {
    const hs = K.heroes.all();
    let best = null, bs = -Infinity;
    for (let i = 0; i < 26; i++) {
      const k = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (TAU / 26);
      const a = -Math.PI * 0.75 + k;
      for (let j = 0; j < 2; j++) {
        const r = FEED.off + j * 1.6;
        const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
        if (world.walkable && !world.walkable(px, pz)) continue;
        if (noLand.some((q) => Math.hypot(px - q.x, pz - q.z) < q.r)) continue;
        let ok = true;
        for (const h of hs) {
          const dx = px - h.pos.x, dz = pz - h.pos.z;
          const along = (dx + dz) * Math.SQRT1_2, across = Math.abs(dx - dz) * Math.SQRT1_2;
          if (Math.hypot(dx, dz) < FEED.keep || (along > 0 && along < 16 && across < FEED.lane)) ok = false;
        }
        if (!ok) continue;
        const score = -Math.abs(k) - j * 0.4;
        if (score > bs) {
          bs = score;
          best = { x: px, z: pz };
        }
      }
    }
    return best;
  }
  function feedStep(dt) {
    const F = feed;
    F.t += dt;
    F.calm = fightNear(F.x, F.z) ? 0 : F.calm + dt;
    if (st.state !== 'away' || st.held || F.t > FEED.wait) {
      feed = null;
      return F.resolve(false);
    }
    if (F.calm < FEED.calm) return;
    const p = feedSpot(F.x, F.z);
    if (!p) return;
    feed = null;
    land(p.x, p.z).then(F.resolve);
  }
  function leave() {
    return new Promise((resolve) => {
      if (st.state !== 'ground') return resolve();
      done();
      promise.resolve = resolve;
      const a = st.h + rng.float(-0.6, 0.6);
      st.path = { kind: 'leave', from: pos.clone(), dir: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)) };
      st.h = a;
      setState('takeoff');
    });
  }
  // ---- flyTo and guide (the leftovers, Dec 7): low and slow to a spot, then down on it
  /**
   * o: { lead (wait for the archer: guide), wait (metres she may fall behind before it circles, 12), lose (metres
   * off that count as lost, 28), patience (seconds lost before it gives up, 10), speed, alt (cruise height over the
   * ground, 4.5), face ({ x, z } to face once down), stay (seconds down before it leaves, default: until leave()),
   * done(ok) (called in the same step, for callers that cannot wait for the promise) }.
   * Resolves true when it is down on the spot, false when it gave up or the spot is one it will not land on.
   */
  function guideTo(x, z, o = {}) {
    if (noLand.some((p) => Math.hypot(x - p.x, z - p.z) < p.r)) return Promise.resolve(false);
    return new Promise((resolve) => {
      done();
      st.held = null;
      st.act = st.worm = st.hop = null;
      const gy = K.groundY(x, z);
      if (st.state === 'away') {
        // in from high behind, towards the spot
        const a = Math.atan2(x - pos.x, z - pos.z) || rng.float(0, TAU);
        pos.set(x - Math.sin(a) * 34, gy + 16, z - Math.cos(a) * 34);
      } else if (st.state === 'ground') K.fx.puff(pos.x, pos.y, pos.z, 8, '#8f7b5c', 1.0);
      st.h = Math.atan2(x - pos.x, z - pos.z);
      st.path = { kind: 'guide', x, z, y: gy, lead: !!o.lead, wait: o.wait ?? 12, lose: o.lose ?? 28, patience: o.patience ?? 10, far: 0, speed: o.speed ?? (o.lead ? 5.2 : 8), alt: o.alt ?? 4.5, face: o.face || null, stay: o.stay ?? 1e9, resolve, done: o.done || null };
      st.open = 1;
      setState('guide');
      call('call');
    });
  }
  function guideStep(dt) {
    const p = st.path;
    const hero = K.heroes.nearest(pos.x, pos.z, 1e4)?.hero || null;
    const dh = hero ? Math.hypot(hero.pos.x - pos.x, hero.pos.z - pos.z) : 0;
    if (p.lead) {
      p.far = !hero || dh > p.lose ? p.far + dt : 0;
      if (p.far > p.patience) {
        // she is lost: it gives up and flies off
        const r = p.resolve;
        st.path = { kind: 'leave', from: pos.clone(), dir: new THREE.Vector3(Math.sin(st.h), 0, Math.cos(st.h)) };
        setState('takeoff');
        st.path.t0 = 0.3;
        p.done?.(false);
        r?.(false);
        return;
      }
    }
    const dx = p.x - pos.x, dz = p.z - pos.z;
    const dist = Math.hypot(dx, dz);
    let goal = Math.atan2(dx, dz), sp = p.speed;
    if (p.lead && dh > p.wait && dist > 2) {
      // it circles where it is until she comes on
      goal = st.h + 0.9;
      sp = p.speed * 0.77;
    }
    const dd = angDiff(st.h, goal);
    const turn = Math.sign(dd) * Math.min(Math.abs(dd), dt * (dist < 6 ? 3.2 : 1.6));
    st.h += turn;
    const step = Math.min(sp * dt, dist);
    pos.x += Math.sin(st.h) * step;
    pos.z += Math.cos(st.h) * step;
    const gy = K.groundY(pos.x, pos.z);
    const alt = Math.min(p.alt, 0.15 + dist * 0.4);
    pos.y += (gy + alt - pos.y) * Math.min(1, dt * 2.2);
    st.roll = (-turn / Math.max(dt, 1e-3)) * 0.25;
    st.pitch = dist < 4 ? -0.5 * (1 - dist / 4) : 0;
    if (dist < 0.9) {
      // down on the spot
      pos.set(p.x, p.y, p.z);
      if (p.face) st.h = Math.atan2(p.face.x - p.x, p.face.z - p.z);
      st.pitch = st.roll = 0;
      st.bound = 0;
      const r = p.resolve;
      setState('ground');
      st.perch = true;
      st.landT = 0;
      st.stay = p.stay;
      K.fx.puff(pos.x, pos.y, pos.z, 8, '#8f7b5c', 1.0);
      K.emit('robin', { what: 'landed', x: pos.x, y: pos.y, z: pos.z });
      p.done?.(true);
      r?.(true);
    }
  }

  // ---- the finale: down out of the light to the target, take it, up and away into the canopy
  function descend(target, onTake) {
    return new Promise((resolve) => {
      done();
      promise.resolve = resolve;
      const t = new THREE.Vector3(target.x, target.y ?? K.groundY(target.x, target.z), target.z);
      // she faces the default camera's way round so her front shows, and comes down a little from behind it
      const face = Math.PI / 4 + Math.PI;
      st.h = face + Math.PI;
      st.path = { kind: 'descend', target: t, onTake, from: new THREE.Vector3(t.x - Math.sin(st.h) * 6, t.y + 42, t.z - Math.cos(st.h) * 6), took: false };
      setState('descend');
      // (polish 1) where her beak sits from her feet in the descent's pose, measured on the model (her size and pose
      // can change; the beak lands exactly on the target)
      st.path.bo = beakOffset();
      pos.copy(st.path.from);
      call('song');
    });
  }

  /**
   * a landing spot near (x, z) the default camera can see her on: the most room from the grass tufts (flora's
   * colliders, kind 'grass'), with a clear way towards the camera (south-east)
   */
  function clearSpot(x, z, reach = 8) {
    const grass = (world.colliders || []).filter((c) => c.kind === 'grass' && c.r !== undefined && Math.abs(c.x - x) < reach + 12 && Math.abs(c.z - z) < reach + 12);
    let best = { x, z }, bs = -Infinity;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU * 3.7, r = (i / 40) * reach;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (world.walkable && !world.walkable(px, pz)) continue;
      let room = 9, block = 0;
      for (const c of grass) {
        const dx = c.x - px, dz = c.z - pz;
        room = Math.min(room, Math.hypot(dx, dz) - c.r);
        // a tuft between her and the default camera (towards +x +z) hides her
        const along = (dx + dz) * Math.SQRT1_2, across = Math.abs(dx - dz) * Math.SQRT1_2;
        if (along > 0 && along < 12 && across < c.r + 3.2) block++;
      }
      const score = Math.min(room, 5.5) - block * 1.5 - r * 0.08;
      if (score > bs) {
        bs = score;
        best = { x: px, z: pz };
      }
    }
    return best;
  }

  // ---- ground life: hops, head cocks, a worm now and then
  function groundUpdate(dt) {
    if (st.hop) {
      const hp = st.hop;
      hp.t += dt;
      const q = clamp(hp.t / HOP_T);
      pos.x = lerp(hp.x0, hp.x1, q);
      pos.z = lerp(hp.z0, hp.z1, q);
      pos.y = K.groundY(pos.x, pos.z) + Math.sin(q * Math.PI) * 0.3 * SCALE;
      if (q >= 1) {
        st.hop = null;
        st.hops--;
        if (st.hops > 0) startHop();
      }
      return;
    }
    if (st.worm) {
      const w = st.worm;
      w.t += dt;
      if (w.t > 4.2) {
        st.worm = null;
        K.emit('robin', { what: 'worm', x: pos.x, y: pos.y, z: pos.z });
      }
      return;
    }
    st.idleT = (st.idleT ?? 1.5) - dt;
    if (st.idleT <= 0) {
      const r = rng.next();
      if (r < 0.45 && !st.perch) {
        st.hops = rng.int(1, 4);
        st.h += rng.float(-0.9, 0.9);
        startHop();
        st.idleT = rng.float(0.8, 2.2);
      } else if (r < 0.75) {
        st.act = { name: 'cock', t: 0, dur: 1.8, side: rng.chance(0.5) ? 1 : -1 };
        st.idleT = 2.0;
      } else {
        st.worm = { t: 0 };
        st.idleT = 4.6;
      }
    }
    // a wandering hero gets a look and a head cock; she leaves after a while, or if one runs right at her
    st.landT += dt;
    const near = K.heroes.nearest(pos.x, pos.z, 5);
    if (near && K.heroes.speedOf(near.hero) > 3) st.landT = Math.max(st.landT, 1e3);
    if (st.landT > (st.stay ?? 60) && !st.hop && !st.worm) leave();
  }
  function startHop() {
    const d = rng.float(0.45, 0.75) * SCALE * 0.8;
    let x1 = pos.x + Math.sin(st.h) * d, z1 = pos.z + Math.cos(st.h) * d;
    if (world.walkable && !world.walkable(x1, z1)) {
      st.h += Math.PI * 0.7;
      x1 = pos.x;
      z1 = pos.z;
    }
    st.hop = { x0: pos.x, z0: pos.z, x1, z1, t: 0 };
  }

  // ---- the schedule
  function update(dt) {
    st.time += dt;
    st.t += dt;
    if (feed) feedStep(dt);
    if (st.held) return;
    if (st.act) {
      st.act.t += dt;
      if (st.act.t >= st.act.dur) st.act = null;
    }
    if (st.beakT > 0) st.beakT -= dt;
    switch (st.state) {
      case 'away': {
        if (!api.auto.flyovers) break;
        const fair = cond.day > 0.7 && cond.rain < 0.3 && cond.fog < 0.6;
        if (!fair) break;
        st.nextFly -= dt;
        if (st.nextFly <= 0) {
          if (st.free && api.auto.landings && rng.chance(0.4)) {
            const s = clearSpot(L.SITES.robinMeadow.x, L.SITES.robinMeadow.z);
            land(s.x, s.z);
          } else flyover();
          st.nextFly = rng.float(GAP[0], GAP[1]);
        }
        break;
      }
      case 'flyover':
        flyStep(dt);
        break;
      case 'guide':
        guideStep(dt);
        break;
      case 'land': {
        const p = st.path;
        const q = clamp(st.t / p.dur);
        // a glide down that flattens, the last stretch braking
        const e = 1 - Math.pow(1 - q, 2.2);
        pos.lerpVectors(p.from, p.to, e);
        pos.y += Math.sin(q * Math.PI) * 2;
        st.pitch = lerp(0.15, -0.75, sstep(0.72, 1, q));
        if (q >= 1) {
          pos.copy(p.to);
          st.pitch = 0;
          setState('ground');
          st.landT = 0;
          st.stay = rng.float(40, 80);
          K.fx.puff(pos.x, pos.y, pos.z, 8, '#8f7b5c', 1.0);
          K.emit('robin', { what: 'landed', x: pos.x, y: pos.y, z: pos.z });
          try {
            K.modules.life?.alarm?.(pos.x, pos.z, 18);
          } catch (e) {}
          st.onLanded?.();
          st.onLanded = null;
        }
        break;
      }
      case 'ground':
        st.pitch = 0;
        groundUpdate(dt);
        break;
      case 'takeoff': {
        const p = st.path;
        const k = st.t;
        // a crouch, a spring, then a steep climb away
        const climb = sstep(0.35, 3.5, k);
        pos.copy(p.from).addScaledVector(p.dir, Math.pow(Math.max(0, k - 0.3), 1.6) * 3.2);
        pos.y = p.from.y + Math.pow(Math.max(0, k - 0.3), 1.5) * 4.5;
        st.pitch = -0.4 * climb;
        if (k > 0.3 && !p.sprung) {
          p.sprung = true;
          K.fx.puff(p.from.x, p.from.y, p.from.z, 8, '#8f7b5c', 1.0);
        }
        if (pos.y - p.from.y > 40) {
          setState('away');
          pos.y = 80;
          done();
        }
        break;
      }
      case 'descend': {
        const p = st.path;
        if (!p.took) {
          // straight down out of the light, slowing as she nears it, beak to the target
          const q = clamp(st.t / 9);
          const e = 1 - Math.pow(1 - q, 2.4);
          const bo = p.bo;
          pos.set(lerp(p.from.x, p.target.x - bo.x, e), lerp(p.from.y, p.target.y - bo.y, e), lerp(p.from.z, p.target.z - bo.z, e));
          st.pitch = lerp(-0.7, DESC_PITCH, sstep(0, 0.6, q));
          if (q >= 1) {
            p.took = true;
            p.t1 = st.t;
            st.beakT = 0.6;
            // the beak where she is now (drawn frames can be few: a held capture), so onTake sees its real place
            placeBeak();
            try {
              p.onTake?.(beak);
            } catch (e2) {
              console.error('[npcs] robin: onTake failed', e2);
            }
            K.emit('robin', { what: 'take', x: p.target.x, y: p.target.y, z: p.target.z });
          }
        } else {
          // up and away: climbing towards the canopy, drifting north-west into the light
          const k = st.t - p.t1;
          const up = Math.pow(Math.max(0, k - 0.5), 1.4) * 2.6;
          pos.set(p.target.x - p.bo.x - k * k * 0.25, p.target.y - p.bo.y + up, p.target.z - p.bo.z - k * k * 0.25);
          st.pitch = lerp(DESC_PITCH, -0.5, sstep(0, 3, k));
          if (k > 1.5 && !p.sang) {
            p.sang = true;
            call('song');
          }
          if (up > 46) {
            setState('away');
            pos.y = 80;
            K.emit('robin', { what: 'gone', x: pos.x, y: pos.y, z: pos.z });
            done();
          }
        }
        break;
      }
    }
    // wings: the flap phase runs whenever she flies; bursts of beats with short bounds (folded) between
    const flying = st.state === 'flyover' || st.state === 'guide' || st.state === 'land' || st.state === 'takeoff' || st.state === 'descend';
    const takeoffK = st.state === 'takeoff' ? sstep(0.25, 0.5, st.t) : 1;
    const landingK = st.state === 'land' ? 1 - sstep(0.96, 1.0, st.t / st.path.dur) : 1;
    const openGoal = flying ? takeoffK * landingK : 0;
    st.open += (openGoal - st.open) * Math.min(1, dt * 8);
    // (polish 1) a bigger bird beats slower and deeper
    let rate = 2.3;
    if (st.state === 'takeoff') rate = 2.9;
    if (st.state === 'descend') rate = 1.7;
    if (st.state === 'land' && st.t / st.path.dur > 0.75) rate = 3.2;
    st.flap += dt * rate;
    // the bound: in a flyover she folds for a moment after every few beats
    const cyc = st.flap % 4;
    st.bound = st.state === 'flyover' || (st.state === 'guide' && st.path.alt > 2) ? (cyc > 3.15 ? 1 : 0) : st.state === 'land' && st.t / st.path.dur < 0.6 ? 0.6 : 0;
  }

  // ---- the beak's tip (the Object3D the story hangs the balloon's handle on)
  function beakTip() {
    body.world(B.beakU, 0, 2.46, 1.74, _a);
    beak.position.copy(_a);
    beak.quaternion.setFromAxisAngle(_b.set(0, 1, 0), st.h);
    beak.updateMatrixWorld(true);
  }
  /** the skeleton set from where she is this step (as a draw does, unsnapped) and the beak's tip put there */
  function placeBeak(pose = true) {
    if (pose) buildPose();
    R.group.position.copy(pos);
    R.group.rotation.set(st.pitch, st.h, st.roll, 'YXZ');
    R.group.updateMatrixWorld(true);
    R.apply(P);
    beakTip();
  }

  /** her beak's tip from her feet (world axes, at her heading) in the descent's held pose */
  function beakOffset() {
    const keep = { pitch: st.pitch, open: st.open, flap: st.flap };
    st.pitch = DESC_PITCH;
    st.open = 1;
    st.flap = 0.25;
    buildPose();
    R.group.position.set(0, 0, 0);
    R.group.rotation.set(st.pitch, st.h, st.roll, 'YXZ');
    R.group.updateMatrixWorld(true);
    R.apply(P);
    const o = body.world(B.beakU, 0, 2.46, 1.74, new THREE.Vector3());
    Object.assign(st, keep);
    return o;
  }

  // ---- the pose
  function buildPose() {
    P.clear();
    const t = st.time;
    const open = st.open;
    R.show('open', open > 0.5);
    R.show('fold', open <= 0.5);
    // breathing and a slight bob
    const br = Math.sin((t * TAU) / 1.8);
    P.s(B.body, 1 + 0.012 * br, 1 + 0.015 * br, 1 + 0.012 * br);
    // flight: the body levels out (the group pitch tilts her forward), legs tucked, the tail fanned
    if (open > 0.01) {
      const fl = open;
      const ph = (st.flap % 1) * TAU;
      const beat = Math.sin(ph);
      // in a bound the wings close to the body for a moment
      const bnd = st.bound;
      // the finale's descent: she hangs nearly upright (a landing bird's flare), wings spread wide and cupped forward
      // with slow deep strokes, so from the front and the three-quarter view she is all wings (the buff undersides
      // and the fanned primaries) round the orange breast
      const dsc = st.state === 'descend' ? 1 : 0;
      const up = dsc ? 0.2 + 0.45 * beat : (0.25 + 0.7 * beat) * (1 - bnd) - 0.9 * bnd;
      for (const [sd, k] of [['L', 1], ['R', -1]]) {
        P.r(B['wing' + sd], -0.5 * fl * (1 - dsc) + 0.05 * Math.cos(ph) * (1 - bnd) - 0.15 * dsc, -k * 0.4 * bnd + k * 0.3 * dsc, k * up * fl);
        P.r(B['hand' + sd], 0, -k * 0.6 * bnd, k * 0.38 * Math.sin(ph - 0.8) * fl * (1 - bnd));
        P.r(B['thigh' + sd], 0.9 * fl, 0, 0);
        P.r(B['leg' + sd], 0.9 * fl, 0, 0);
        P.r(B['foot' + sd], 0.6 * fl, 0, 0);
      }
      P.r(B.body, 0.55 * fl * (1 - dsc), 0, 0); // level in flight (not in the descent: she hangs upright, all wings)
      P.r(B.head, -0.45 * fl * (1 - dsc) + 0.35 * dsc, 0, 0); // the head stays up; in the descent she looks down at it
      P.r(B.tail, -0.25 * fl, 0, 0);
      P.s(B.tail, 1 + 0.25 * fl, 1, 1);
      // landing: legs forward and down for the touchdown
      if (st.state === 'land') {
        const q = st.t / st.path.dur;
        const lg = sstep(0.75, 0.97, q);
        for (const sd of ['L', 'R']) {
          P.r(B['thigh' + sd], -0.9 * lg, 0, 0);
          P.r(B['leg' + sd], -0.9 * lg, 0, 0);
          P.r(B['foot' + sd], -0.4 * lg, 0, 0);
        }
        P.r(B.tail, 0.5 * lg, 0, 0);
      }
      // the finale: legs down as she reaches for it
      if (st.state === 'descend') {
        for (const sd of ['L', 'R']) {
          P.r(B['thigh' + sd], -0.6, 0, 0);
          P.r(B['leg' + sd], -0.7, 0, 0);
        }
      }
    }
    // ground life
    if (st.state === 'ground') {
      if (st.hop) {
        const q = clamp(st.hop.t / HOP_T);
        const tuck = Math.sin(q * Math.PI);
        for (const sd of ['L', 'R']) {
          P.r(B['thigh' + sd], 0.4 * tuck, 0, 0);
          P.r(B['leg' + sd], 0.6 * tuck, 0, 0);
        }
        P.r(B.tail, -0.3 * tuck, 0, 0);
      }
      // robins stand upright with a cocked tail that flicks
      P.r(B.tail, -0.12 + 0.12 * Math.max(0, Math.sin(t * 1.7)) ** 8, 0, 0);
      const a = st.act;
      if (a && a.name === 'cock') {
        const w = env(a, 0.2, 0.3);
        // the head cocked to one side, one eye to the ground (listening for worms)
        P.r(B.head, 0.35 * w, a.side * 0.35 * w, a.side * 0.5 * w);
      }
      if (st.worm) {
        const k = st.worm.t;
        // a stab, a tug (leaning back), the worm stretched, the gulp
        const stab = keys(k, [0, 0, 0.3, 1, 0.6, 0.85, 3.0, 0.85, 3.4, 0]);
        const tug = keys(k, [0.6, 0, 1.2, 1, 1.8, 0.6, 2.3, 1, 2.9, 0.4, 3.2, 0]);
        P.r(B.body, 0.75 * stab - 0.25 * tug, 0, 0);
        P.r(B.head, 0.5 * stab - 0.2 * tug, 0, 0);
        P.t(B.body, 0, -0.15 * stab, -0.1 * tug);
        st.beakOpen = k > 3.0 && k < 3.6 ? 1 : 0;
      }
    }
    // the beak opens to call and to sing
    const bo = Math.max(st.beakT > 0 ? Math.abs(Math.sin(st.time * 14)) : 0, st.beakOpen || 0);
    P.r(B.beakL, 0.4 * bo, 0, 0);
    P.r(B.beakU, -0.1 * bo, 0, 0);
    // stills
  }

  const api = {
    who: 'robin',
    get pos() {
      return pos;
    },
    get state() {
      return st.state;
    },
    body,
    beak,
    /** schedule: flyovers by day (on until the story turns it off), landings in the meadow after the story */
    auto: { flyovers: true, landings: false },
    update,
    draw() {
      if (st.state === 'away' && !st.held) {
        R.group.visible = false;
        body.pool && body.pool.move(0, 0, 0, undefined, 0);
        return;
      }
      buildPose();
      body.pos.copy(pos);
      body.h = st.h;
      body.pitch = st.pitch;
      body.roll = st.roll;
      body.cull = st.state === 'ground' ? 10 : 0;
      body.poolK = st.state === 'ground' ? 1 : 0;
      const shown = body.draw();
      if (shown) beakTip();
      else if (st.state === 'descend') placeBeak(false);
      // the worm she tugs: a pink line from her beak to the moss
      if (st.worm && shown) {
        const k = st.worm.t;
        if (k > 0.35 && k < 3.1) {
          body.world(B.beakU, 0, 2.44, 1.68, _a);
          const gy = K.groundY(_a.x, _a.z);
          const n = 7;
          for (let i = 0; i <= n; i++) {
            const f = i / n;
            K.fx.dot(lerp(_a.x, _a.x, f), lerp(_a.y, gy + 0.05, f), _a.z + 0.02 * Math.sin(f * 9 + k * 6), 2, 0, WORM);
          }
        }
      }
    },
    flyover,
    /**
     * land in a clear spot near (x, z) (see clearSpot). o.feed: (x, z) is a fresh kill: it waits until no foe is
     * awake within 15 m of the kill or the archer, then comes down beside the body on the far side from the camera,
     * never within 3.6 m of her or between her and the camera (resolves false if the fight outlasts its patience)
     */
    land(x, z, o = {}) {
      if (o.feed) {
        feed?.resolve(false);
        return new Promise((resolve) => (feed = { x, z, t: 0, calm: 0, resolve }));
      }
      const p = o.exact ? { x, z } : clearSpot(x, z, o.reach ?? 6);
      return land(p.x, p.z);
    },
    clearSpot,
    /** true while it waits for a fight to end before it comes down to feed */
    get feeding() {
      return !!feed;
    },
    feedSpot,
    noLand,
    /** fly low to (x, z) and come down there: Promise<true | false> (see guideTo) */
    flyTo: (x, z, o = {}) => guideTo(x, z, { ...o, lead: false }),
    /** lead the archer to (x, z), waiting for her, and come down there: Promise<true | false> (see guideTo) */
    guide: (x, z, o = {}) => guideTo(x, z, { ...o, lead: true }),
    leave,
    descend,
    /** after the story: landings in the meadow join the flyovers */
    afterStory() {
      st.free = true;
      api.auto.landings = true;
      return api;
    },
    /** stills: 'stand' | 'hop' | 'cock' | 'worm' | 'fly' (phase: the beat) | 'glide' | 'land' | 'descend', at phase 0..1 */
    pose(name, phase = 0.5, at = null) {
      const p = at || L.SITES.robinMeadow;
      st.held = { name, phase };
      st.act = st.worm = st.hop = null;
      pos.set(p.x, at?.y ?? K.groundY(p.x, p.z), p.z);
      st.h = at?.h ?? Math.PI / 4;
      st.pitch = st.roll = 0;
      st.open = 0;
      st.state = 'ground';
      if (name === 'cock') st.act = { name: 'cock', t: 0.9, dur: 1.8, side: 1 };
      else if (name === 'worm') st.worm = { t: phase * 4 };
      else if (name === 'hop') st.hop = { x0: pos.x, z0: pos.z, x1: pos.x, z1: pos.z, t: phase * HOP_T };
      else if (name === 'fly' || name === 'glide') {
        st.state = 'flyover';
        st.path = { kind: 'over', x0: 0, z0: 0, x1: 1, z1: 0, len: 1e9, alt: 0 };
        pos.y += at?.alt ?? 6;
        st.open = 1;
        st.flap = phase;
        st.bound = name === 'glide' ? 1 : 0;
      } else if (name === 'land') {
        st.state = 'land';
        st.open = 1;
        st.path = { kind: 'land', from: pos.clone(), to: pos.clone(), dur: 1 };
        st.t = 0.85 + phase * 0.12;
        pos.y += 1.0 * (1 - phase);
        st.pitch = -0.6;
      } else if (name === 'descend') {
        st.state = 'descend';
        st.open = 1;
        st.flap = phase;
        pos.y += at?.alt ?? 3;
        st.pitch = DESC_PITCH;
        st.path = { kind: 'descend', target: pos.clone(), took: false, from: pos.clone() };
        st.path.bo = beakOffset();
      }
      return api;
    },
    release() {
      st.held = null;
      setState('away');
      pos.y = 80;
      return api;
    },
    st,
  };
  return api;
}

const WORM = lin('#b66a62');
