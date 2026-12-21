// Tiny Wood's plan (world four, docs/tinywood/DESIGN.md section 3). Every module places things from here, so the
// ground, plants, mushroom houses, water, props, creatures and the mouse all agree on where everything is.
//
// Units are "mouse metres" (about 20x life). +x east, +z south, +y up. The default camera looks from the south-east
// (az 45), so the tall things stand at the back (north and west) and the front stays open:
//
//   front (south-east):  the Mushroom Hamlet (start), the anthill to its east
//   south-west:          the Puddle, the toad's pebble, the leaf raft's two docks
//   middle:              the Fairy Ring clearing
//   east:                the Clover Meadow, rising to Pinecone Knoll in the north-east
//   north:               the rift from the north rim, crossed by the twig bridge
//   north-west:          the Old Stump (the mountain), the Dew Web beyond it
//   west:                the Fern Edge and the bramble
//
// Rotations (`ry`) are three.js rotation.y: local +z (a house's door side) faces world (sin ry, cos ry). ry 0 faces
// south, PI / 2 east, PI / 4 south-east (towards the default camera). world.addCollider boxes rotate the other way
// (world.move turns by -ry), so pass `ry: -site.ry` for a rotated box. A collider with `top` stops ground walkers
// but not a hero standing above it (the hero kit skips it): the stump's trunk uses that.
//
// Heights (docs/tinywood/plan.md): one analytic function (gentle mossy rolls, moss hummocks in the open, the knoll,
// the fern bank, the anthill, a raised rim that rolls over its lip, flat pads for the hamlet and the clearings, low
// banks under the twig bridge's ends, the puddle's basin, the rift), sampled into a 0.5 m grid, then the trails are
// graded in and the puddle's shore is kept above the water. L.height is a fast bilinear lookup of that grid; the
// terrain module draws a finer moss relief on top of it (ctx.modules.terrain.heightAt, which world.heightAt uses).
// The stump, its stair, the twig bridge and the raft are structures over the ground: the plan gives their walking
// heights (STUMP.surfaceAt, BRIDGE.heightAt) and index.js registers them with world.addSurface. The stump's big
// surface roots (ROOTS) and the pebble boulders (PEBBLES) are planned here so everyone keeps off them; the terrain
// module draws them and registers their tops and colliders.
//
// Owner: the terrain builder (v1 by the lead, v2 Nov 24). SITES, DANDELIONS, the docks, the stump and the bridge
// are where the lead put them (other builders place from them); v2 rerouted the trails, added ROUTES, ROOTS and
// PEBBLES, the hummocks, the rim's lip and the bridge banks.

import { fbm, vnoise, hash2, smoothstep, lerp, clamp, Rng } from '../../engine/noise.js';

const TAU = Math.PI * 2;
const PI = Math.PI;
const D2R = PI / 180;

// ---------------------------------------------------------------------------------------------
// small geometry helpers (exported: other modules use the same ones)

/** a point in a site's local frame (three.js rotation.y convention): [lx, lz] */
export function toLocal(s, x, z) {
  const c = Math.cos(s.ry || 0), sn = Math.sin(s.ry || 0);
  const dx = x - s.x, dz = z - s.z;
  return [dx * c - dz * sn, dx * sn + dz * c];
}
/** a site's local point in world space: [x, z] */
export function toWorld(s, lx, lz) {
  const c = Math.cos(s.ry || 0), sn = Math.sin(s.ry || 0);
  return [s.x + lx * c + lz * sn, s.z - lx * sn + lz * c];
}
/** signed distance to a site's footprint rectangle (w along local x, d along local z; negative inside) */
export function rectDist(s, x, z, round = 0) {
  const [lx, lz] = toLocal(s, x, z);
  const qx = Math.abs(lx) - s.w / 2 + round, qz = Math.abs(lz) - s.d / 2 + round;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - round;
}
/** nearest point on a polyline ([[x, z, ...], ...]): { d, i (segment), t (0..1 in segment), s (metres along), x, z, dx, dz } */
export function nearestOnPolyline(pts, x, z) {
  let best = { d: Infinity, i: 0, t: 0, s: 0, x: 0, z: 0, dx: 1, dz: 0 };
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1];
    const bx = pts[i + 1][0], bz = pts[i + 1][1];
    const vx = bx - ax, vz = bz - az;
    const len2 = vx * vx + vz * vz;
    const len = Math.sqrt(len2) || 1e-9;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / (len2 || 1e-9), 0, 1);
    const px = ax + vx * t, pz = az + vz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { d, i, t, s: acc + len * t, x: px, z: pz, dx: vx / len, dz: vz / len };
    acc += len;
  }
  return best;
}
export function polylineLength(pts) {
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) s += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return s;
}
/** ry that turns a site's front (local +z) towards world direction (dx, dz) */
export const ryToward = (dx, dz) => Math.atan2(dx, dz);
/** distance from (x, z) to the segment a-b (each [x, z]) */
function segDist(ax, az, bx, bz, x, z) {
  const vx = bx - ax, vz = bz - az;
  const l2 = vx * vx + vz * vz || 1e-9;
  let t = ((x - ax) * vx + (z - az) * vz) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = x - ax - vx * t, ez = z - az - vz * t;
  return Math.sqrt(ex * ex + ez * ez);
}

// ---------------------------------------------------------------------------------------------
// the clod's outline: a ragged rim round a centre a little north of the origin

export const CENTRE = { x: 0, z: -1 };
// rim radius at control angles (degrees, atan2(z - cz, x - cx): 0 east, 90 south, 180 west, 270 north)
const RIM_CTRL = [
  [0, 54], [30, 51], [60, 49.5], [90, 51], [120, 52], [150, 55], [180, 56.5], [210, 54.5], [240, 52.5], [270, 53], [300, 55.5], [330, 54],
];
function rimBase(aDeg) {
  const a = ((aDeg % 360) + 360) % 360;
  const n = RIM_CTRL.length;
  for (let i = 0; i < n; i++) {
    const [a0, r0] = RIM_CTRL[i];
    const [a1raw, r1] = RIM_CTRL[(i + 1) % n];
    const a1 = i === n - 1 ? a1raw + 360 : a1raw;
    if (a >= a0 && a < a1) {
      const t = (a - a0) / (a1 - a0);
      return lerp(r0, r1, t * t * (3 - 2 * t));
    }
  }
  return RIM_CTRL[0][1];
}
/** the heart's rim as it was before the expansion (its boulders are planned from it, so they stay where they were) */
function rimRadiusOld(a) {
  const ca = Math.cos(a), sa = Math.sin(a);
  const n = fbm(ca * 1.7 + 4, sa * 1.7 + 4, 3, 401) - 0.5;
  const rag = vnoise(ca * 12 + 2, sa * 12 - 3, 403) - 0.5;
  return rimBase(a / D2R) + n * 5 + rag * 1.4;
}
/**
 * (expansion, the lead: break the circle) the heart's rim is no longer round: its south-east corner has broken off
 * along a straight crack (a chord), two notches bite into it (north-north-west by the stump's roots, east-north-east
 * between Mossrock's neck and the log) and two capes jut out (a sharp point west-north-west over the cloud gap, an
 * overhang south over Glowcap Hollow). Nothing inside moves: every bite stops well short of the places and trails.
 */
const RIM_CUTS = {
  chord: { a: 38, d: 44.5 }, // the broken-off corner: a straight edge, its normal at 38 degrees, 44.5 m out
  notches: [{ a: 252, w: 9, d: 6.2 }, { a: 161, w: 7, d: 5.4 }, { a: 228, w: 6, d: 4.6 }, { a: 289, w: 6, d: 4 }, { a: 128, w: 5, d: 3.4 }],
  spurs: [{ a: 201, w: 6.5, d: 6.5 }, { a: 101, w: 5, d: 3.6 }, { a: 177, w: 4.5, d: 4.2 }, { a: 141, w: 4, d: 3.2 }, { a: 240, w: 4, d: 3.4 }],
};
const angD = (a, b) => ((((a - b) % 360) + 540) % 360) - 180;
/** radius of the heart's rim at angle a (radians, atan2(z - CENTRE.z, x - CENTRE.x)) */
export function rimRadius(a) {
  let r = rimRadiusOld(a);
  const deg = a / D2R;
  const C = RIM_CUTS.chord;
  const dc = angD(deg, C.a) * D2R;
  if (Math.abs(dc) < 1.3) {
    // the crack is not quite straight: a few small kinks along it
    const kink = (vnoise(deg * 0.35, 7.7, 405) - 0.5) * 1.6;
    r = Math.min(r, C.d / Math.cos(dc) + kink);
  }
  for (const N of RIM_CUTS.notches) {
    const t = Math.abs(angD(deg, N.a)) / N.w;
    if (t < 1) r -= N.d * Math.pow(1 - t, 1.25);
  }
  for (const P of RIM_CUTS.spurs) {
    const t = Math.abs(angD(deg, P.a)) / P.w;
    if (t < 1) r += P.d * Math.pow(1 - t, 1.7);
  }
  return r;
}
const heartEdgeOld = (x, z) => rimRadiusOld(Math.atan2(z - CENTRE.z, x - CENTRE.x)) - Math.hypot(x - CENTRE.x, z - CENTRE.z);
/** metres from (x, z) to the heart's own rim (the old clod), positive inside it (the expansion: edgeDist is the whole world's) */
export function heartEdge(x, z) {
  const dx = x - CENTRE.x, dz = z - CENTRE.z;
  return rimRadius(Math.atan2(dz, dx)) - Math.hypot(dx, dz);
}
/** the rim point at angle a: [x, z] */
export function rimPoint(a) {
  const r = rimRadius(a);
  return [CENTRE.x + Math.cos(a) * r, CENTRE.z + Math.sin(a) * r];
}
/** the rim as a closed polygon [[x, z], ...] (n points, going round from the east through the south) */
export function rimPolygon(n = 360) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(rimPoint((i / n) * TAU));
  return out;
}

// ---------------------------------------------------------------------------------------------
// the expansion (DESIGN section 13, Nov 29): five lobes of woodland floor round the heart, each with its own ragged rim
// (a radius table round its own centre, so every lobe is star-shaped and the rim, the wall and the root ball work as
// the heart's do). Lobes are on "sheets": ground drawn as one surface. The heart and Mossrock share the main sheet (a
// neck of moss joins them at the knoll); the Lily Lagoon and Glowcap Hollow are lower ledges that tuck a few metres
// under the heart's rim (the heart's soil wall stands over them as a cliff); the Great Root and the Hollow Log stand
// apart across gaps of cloud, joined by the giant root and the log.

const RIM_N = 720; // rim table: one radius every half degree
/** distance along the ray from (x, z) in direction a (radians) to the heart's rim, or Infinity if it never meets it */
function rayToHeart(x, z, a, max = 90) {
  const dx = Math.cos(a), dz = Math.sin(a);
  let prev = heartEdge(x, z), t0 = 0;
  for (let t = 0.5; t <= max; t += 0.5) {
    const e = heartEdge(x + dx * t, z + dz * t);
    if ((prev <= 0) !== (e <= 0)) {
      let lo = t0, hi = t;
      for (let k = 0; k < 14; k++) {
        const mid = (lo + hi) / 2;
        const em = heartEdge(x + dx * mid, z + dz * mid);
        if ((em <= 0) === (prev <= 0)) lo = mid; else hi = mid;
      }
      return (lo + hi) / 2;
    }
    prev = e;
    t0 = t;
  }
  return Infinity;
}
/**
 * a lobe: { id, name, sheet, x, z, ctrl [[deg, r], ...], amp, rag, seed, contact?: { from, to, over, blend } } (degrees
 * round its own centre, atan2(z - cz, x - cx) as the heart's). In its contact range its rim reaches `over` metres past
 * the heart's rim (a ledge tucked under the heart, or Mossrock's neck), blended over `blend` degrees at the ends.
 */
function makeLobe(def) {
  const ctrl = def.ctrl.slice().sort((a, b) => a[0] - b[0]);
  const base = (deg) => {
    const a = ((deg % 360) + 360) % 360;
    const n = ctrl.length;
    for (let i = 0; i < n; i++) {
      const [a0, r0] = ctrl[i];
      const [a1raw, r1] = ctrl[(i + 1) % n];
      const a1 = i === n - 1 ? a1raw + 360 : a1raw;
      const aa = a < a0 && i === n - 1 ? a + 360 : a;
      if (aa >= a0 && aa < a1) {
        const t = (aa - a0) / (a1 - a0);
        return lerp(r0, r1, t * t * (3 - 2 * t));
      }
    }
    // before the first control point: between the last and the first
    const [aL, rL] = ctrl[n - 1], [aF, rF] = ctrl[0];
    const t = (a + 360 - aL) / (aF + 360 - aL);
    return lerp(rL, rF, t * t * (3 - 2 * t));
  };
  const table = new Float32Array(RIM_N + 1);
  const angDiff = (a, b) => ((((a - b) % 360) + 540) % 360) - 180;
  for (let i = 0; i <= RIM_N; i++) {
    const deg = (i / RIM_N) * 360, a = deg * D2R;
    const ca = Math.cos(a), sa = Math.sin(a);
    const n = fbm(ca * 1.7 + def.seed * 0.01, sa * 1.7 - def.seed * 0.013, 3, def.seed) - 0.5;
    const rag = vnoise(ca * 12 + 2, sa * 12 - 3, def.seed + 2) - 0.5;
    let r = base(deg) + n * def.amp + rag * def.rag;
    const C = def.contact;
    if (C) {
      const span = angDiff(C.to, C.from);
      const into = angDiff(deg, C.from);
      // weight 1 inside the range, easing to 0 over `blend` degrees outside it
      let w = 0;
      if (into >= 0 && into <= span) w = 1;
      else {
        const off = into < 0 ? -into : into - span;
        w = 1 - smoothstep(0, C.blend, off);
      }
      if (w > 0) {
        const t = rayToHeart(def.x, def.z, a);
        if (Number.isFinite(t)) r = lerp(r, Math.max(r, Math.min(t + C.over + rag * 0.6, C.cap ?? 60)), w);
      }
    }
    table[i] = r;
  }
  const L = {
    ...def,
    table,
    /** rim radius at angle a (radians round the lobe's centre) */
    rimR(a) {
      let u = (a / TAU) % 1;
      if (u < 0) u += 1;
      const f = u * RIM_N, i = Math.min(RIM_N - 1, Math.floor(f)); // (u can round up to exactly 1)
      return lerp(table[i], table[i + 1], f - i);
    },
    /** metres to this lobe's rim, positive inside */
    edge(x, z) {
      const dx = x - def.x, dz = z - def.z;
      const d = Math.hypot(dx, dz);
      if (d > L.rmax + 4) return L.rmax - d; // far: a bound is enough
      return L.rimR(Math.atan2(dz, dx)) - d;
    },
    rimPoint(a) {
      const r = L.rimR(a);
      return [def.x + Math.cos(a) * r, def.z + Math.sin(a) * r];
    },
    rimPolygon(n = 360) {
      const out = [];
      for (let i = 0; i < n; i++) out.push(L.rimPoint((i / n) * TAU));
      return out;
    },
  };
  L.rmax = Math.max(...table);
  return L;
}

/** the heart as a lobe (the old clod: its own rim function, unchanged) */
const HEART = {
  id: 'heart', name: 'Tiny Wood', sheet: 'main', x: CENTRE.x, z: CENTRE.z, rmax: 62,
  rimR: (a) => rimRadius(a), edge: (x, z) => heartEdge(x, z), rimPoint: (a) => rimPoint(a), rimPolygon: (n) => rimPolygon(n),
};

// (Daniel, Nov 29, second direction) no circles and no lobes on stalks: one lopsided landmass. The heart's rim keeps
// its bites and capes (rimRadius); Mossrock grows out of its north-east as a big mossy rise and the east land beyond
// the Hollow Log's ravine is fused to its east side (both on the heart's sheet, one surface, no wall between); Glowcap
// Hollow is a lower shelf fused along the heart's south rim (its own sheet, 12 m down, tucked under the heart's soil
// wall, which stands over it as a cliff). Each piece is star-shaped round its own centre (control radii every 15 to 30
// degrees: points, bays, spurs); where pieces of one sheet overlap the outline is their union, so its corners are
// bays. `focus` is a point on a piece's ground for labels and the overview.
export const LOBES = {
  // the land east of the ravine the hollow log spans: a long strip north to south, fused to the meadow's side
  hollowLog: makeLobe({
    id: 'hollowLog', name: 'The Hollow Log', sheet: 'main', x: 86, z: -14, seed: 511, amp: 3.5, rag: 1.5,
    ctrl: [[0, 18], [25, 23], [50, 31], [68, 38], [85, 31], [105, 24], [128, 30], [150, 38], [172, 43], [192, 41], [212, 35], [235, 31], [262, 42], [282, 35], [305, 23], [335, 16]],
    focus: { x: 88, z: -12 },
  }),
  // Mossrock: the big mossy rise grown out of the heart's north-east, the whale-back boulder on it
  mossrock: makeLobe({
    id: 'mossrock', name: 'Mossrock', sheet: 'main', x: 56, z: -72, seed: 521, amp: 3.5, rag: 1.4,
    ctrl: [[0, 27], [30, 31], [55, 32], [80, 28], [98, 33], [115, 41], [128, 45], [142, 41], [160, 30], [180, 21], [200, 24], [228, 31], [250, 32], [272, 26], [295, 21], [320, 28], [342, 21]],
    focus: { x: 60, z: -66 },
  }),
  // Glowcap Hollow: a long shelf 12 m under the hamlet's south rim, fused along it, a point at its west end, a bay in
  // its south side
  glowcap: makeLobe({
    id: 'glowcap', name: 'Glowcap Hollow', sheet: 'glow', x: 14, z: 72, seed: 541, amp: 3.5, rag: 1.6,
    ctrl: [[0, 33], [22, 29], [45, 22], [70, 18], [92, 23], [112, 16], [135, 24], [158, 33], [180, 40], [200, 33], [300, 28], [335, 33]],
    contact: { from: 214, to: 322, over: 4, blend: 14, cap: 36 },
    focus: { x: 16, z: 72 },
  }),
  // (Nov 30, the lead for Daniel) Leafdown Dell: a sunken hollow in the south-east, between the east land and Glowcap
  // Hollow, fused to both on Glowcap's sheet: its north-east end tucked under the east land's south rim (a soil cliff
  // over it, a root stair down), stepping down in terraces of leaf litter to Glowcap's floor at its south-west end; a
  // ragged outline with a point and a broken bay on its cloud side (south-east)
  dell: makeLobe({
    id: 'dell', name: 'Leafdown Dell', sheet: 'glow', x: 73, z: 47, seed: 551, amp: 3.2, rag: 1.7,
    ctrl: [[0, 24], [22, 18], [42, 16], [62, 21], [88, 27], [112, 33], [132, 38], [152, 29], [180, 21], [205, 17], [228, 22], [255, 33], [282, 38], [308, 42], [332, 31]],
    focus: { x: 76, z: 42 },
  }),
};
/** every piece of ground: the heart, the east land, Mossrock, Glowcap Hollow */
export const PIECES = [HEART, LOBES.hollowLog, LOBES.mossrock, LOBES.glowcap, LOBES.dell];
/** the low sheet's pieces (Glowcap Hollow and Leafdown Dell) */
const GLOW = [LOBES.glowcap, LOBES.dell];
/** the low sheet's edge (positive inside either) */
export function glowEdge(x, z) {
  return Math.max(LOBES.glowcap.edge(x, z), LOBES.dell.edge(x, z));
}
/** the main sheet's pieces */
const MAIN = [HEART, LOBES.hollowLog, LOBES.mossrock];
/** how far Glowcap's ground runs on under the heart's rim (hidden behind the heart's wall) */
export const LEDGE_TUCK = 2.5;

/** the main sheet's edge: the heart, the east land and Mossrock together (positive inside) */
export function mainEdge(x, z) {
  return Math.max(heartEdge(x, z), LOBES.mossrock.edge(x, z), LOBES.hollowLog.edge(x, z));
}
/** the sheet that owns the ground at (x, z): 'main' | 'glow' | null (the cloud sea) */
export function sheetAt(x, z) {
  if (mainEdge(x, z) > 0) return 'main';
  if (glowEdge(x, z) > 0) return 'glow';
  return null;
}
/** the piece (the heart, the east land, Mossrock, Glowcap) that owns (x, z): the one it is deepest inside; or null */
export function pieceAt(x, z) {
  let best = null, be = 0;
  for (const P of MAIN) {
    const e = P.edge(x, z);
    if (e > be) { be = e; best = P; }
  }
  if (best) return best;
  const ge = LOBES.glowcap.edge(x, z), de = LOBES.dell.edge(x, z);
  return ge > 0 || de > 0 ? (ge >= de ? LOBES.glowcap : LOBES.dell) : null;
}
/**
 * metres from (x, z) to the nearest edge of the ground it stands on, positive on the ground (the whole landmass; in
 * Glowcap Hollow the foot of the heart's cliff over it counts as an edge too, so nothing is set against the cliff).
 * Off the ground: minus the metres to the nearest ground.
 */
export function edgeDist(x, z) {
  const me = mainEdge(x, z);
  if (me > 0) return me;
  const e = glowEdge(x, z);
  if (e > 0) return Math.min(e, -me);
  return Math.max(me, e);
}
/** the edge of a given sheet's own ground at (x, z) (ignoring the others), positive inside */
export function sheetEdge(sheet, x, z) {
  if (sheet === 'main') return mainEdge(x, z);
  if (sheet === 'glow') return glowEdge(x, z);
  return -Infinity;
}

// ---------------------------------------------------------------------------------------------
// sites: every place, house, dock, clock and the spawn. Footprints: w along local x, d along local z; r a radius.
// `y` is the walking level a site was planned at (the grid has the real ground: use L.height).

const SE = PI / 4; // facing the default camera

export const SITES = {
  // 1. the Mushroom Hamlet (the start): houses round a little green
  hamlet: { x: 16, z: 14, r: 12, y: 0.3, name: 'Mushroom Hamlet' },
  green: { x: 15.5, z: 14, r: 4.2 },
  home: { x: 11.5, z: 18.5, ry: SE, r: 2.1, cap: 2.0, h: 4.2, kind: 'agaric' }, // the mouse's home, round green door
  hall: { x: 20.5, z: 8.0, ry: SE + 0.2, r: 2.6, cap: 2.9, h: 5.6, kind: 'bun' }, // penny bun hall
  parasol: { x: 25.0, z: 17.0, ry: SE - 0.3, r: 1.2, cap: 3.0, h: 7.6, kind: 'parasol' }, // tall lookout
  honey: { x: 8.5, z: 9.5, ry: SE + 0.5, r: 2.8, h: 3.4, kind: 'honey' }, // a cluster of three cottages
  puffball: { x: 18.0, z: 22.5, ry: SE, r: 1.9, h: 3.2, kind: 'puffball' }, // round storehouse
  butt: { x: 15.4, z: 13.6, r: 0.75, h: 1.5 }, // the thimble water butt on the green
  market: { x: 21.2, z: 14.0, w: 4.6, d: 2.2, ry: SE - PI / 2 }, // acorn-cup stalls, seed sacks
  laundry: { a: { x: 6.0, z: 14.5 }, b: { x: 8.6, z: 22.0 } }, // a silk line between two grass stems
  spawn: { x: 12.6, z: 21.6, ry: SE }, // (v2, the lead: a metre west and south, out from behind the puffball at az 45)

  // 2. the Puddle
  puddle: { x: -14, z: 18, r: 14, name: 'The Puddle' },
  toadRock: { x: -16, z: 20.5, r: 2.2, h: 1.1 }, // the toad's pebble, standing out of the water
  dockE: { x: -0.4, z: 17.2, ry: -PI / 2 + 0.05 }, // the raft's east landing (faces the water, west)
  dockW: { x: -27.6, z: 16.4, ry: PI / 2 + 0.05 }, // the west landing (faces east)

  // 3. the Fairy Ring
  fairyRing: { x: -2, z: -6, r: 3.5, name: 'Fairy Ring' },

  // 4. the Old Stump (the mountain), its door and stair are in STUMP below
  stump: { x: -16, z: -22, r: 8.5, top: 10.5, name: 'Old Stump' },

  // 5. the Clover Meadow, 6. Pinecone Knoll
  meadow: { x: 26, z: -12, r: 14, name: 'Clover Meadow' },
  knoll: { x: 27, z: -32, r: 8.5, y: 3.2, name: 'Pinecone Knoll' },
  pinecone: { x: 29.5, z: -34.2, ry: 0.55, len: 7.0, r: 2.5 }, // lying on its side across the knoll's top
  anthill: { x: 38, z: 12, r: 3.6, h: 3.0 },

  // 7. the Fern Edge, the bramble, the snail's ground
  ferns: { x: -42, z: -2, r: 13, name: 'Fern Edge' },
  bramble: { x: -36, z: 10, r: 5 },
  snailHome: { x: -40, z: -13 },

  // 8. the Dew Web: strung between two grass stalks, its face towards the south-east
  // (v2, the lead: moved from (-30, -36), where it stood right behind the stump from az 45)
  web: { x: -38.5, z: -23.5, w: 9, ry: SE, r: 7, name: 'The Dew Web' },

  // the story (DESIGN section 7)
  eggNest: { x: 19.4, z: 18.8, r: 1.6 }, // where the robin's egg landed at dawn: a dent in the moss by the green
  elder: { x: 18.4, z: 10.4, ry: SE }, // the Elder by the hall's door
  launch: { x: -16, z: -22 }, // the balloon goes up from the stump's top (y STUMP.top)
  flyLoop: { x: -36, z: -21.5, r: 4.5 }, // the bluebottle that keeps wrecking the web buzzes round here (v2: with the web)
  berries: { x: -35.2, z: 8.6, y: 3.4 }, // the ripest blackberry, high on the bramble (the frog's tongue pulls it down)

  // where the robin likes to land (life)
  robinMeadow: { x: 30, z: -8 },
  robinShore: { x: -5, z: 7 },
};

/**
 * the five dandelion clocks (the story's seeds, DESIGN section 7). Each needs a different hero to reach it: the green
 * (anyone, the first lesson), the stump's top (the mouse climbs; the bee flies), the pine cone's top (only the bee), the
 * toad's pebble in the puddle (the frog swims; the bee flies), the web's corner (anyone, once the weaver is happy).
 * `on` says what it stands on; y is the ground (or perch) height there.
 */
export const DANDELIONS = [
  { id: 'green', x: 7.0, z: 24.0, on: 'moss' },
  { id: 'stump', x: -18.5, z: -24.5, on: 'stump' },
  { id: 'pinecone', x: 29.0, z: -34.6, on: 'pinecone' },
  { id: 'toad', x: -15.2, z: 21.6, on: 'toadRock' },
  { id: 'web', x: -33.5, z: -19.5, on: 'moss' }, // (v2: in front of the moved web)
];

// ---------------------------------------------------------------------------------------------
// the Puddle: a rotated ellipse, water level a little under the moss

export const PUDDLE = { x: -14, z: 18, rx: 13, rz: 9.5, ry: 0.25, level: -0.25, depth: 1.1 };
/** the puddle's ellipse measure (1 on the waterline, under 1 in the water) */
export function puddleE(x, z) {
  const [lx, lz] = toLocal(PUDDLE, x, z);
  return Math.hypot(lx / PUDDLE.rx, lz / PUDDLE.rz);
}
/** the leaf raft's crossing: from the east dock to the west dock (a gentle curve past the toad's pebble) */
export const RAFT = {
  route: [[SITES.dockE.x - 1.6, SITES.dockE.z], [-8, 15.4], [-16, 14.6], [-23, 15.2], [SITES.dockW.x + 1.6, SITES.dockW.z]],
  deckY: PUDDLE.level + 0.08,
};

// ---------------------------------------------------------------------------------------------
// the rift (a crack in the clod from the north rim) and the twig bridge over it

export const RIFT = {
  pts: [[5.0, -60], [7.5, -46], [6.2, -36], [4.6, -31], [2.8, -27.2]], // from outside the rim to its inner end
  hw: 1.7, // half width at the rim (tapers to 0 at the inner end)
  depth: 4.2,
};
const RIFT_LEN = polylineLength(RIFT.pts);
/** half width of the rift at distance s along it (0 at the rim side) */
function riftHalf(s, len = RIFT_LEN) {
  return RIFT.hw * (1 - smoothstep(len * 0.72, len, s));
}
/** the rift at (x, z): { d (metres from its line), hw (its half width there), s (metres along), cut (0..1, 1 on the floor) } */
export function riftAt(x, z) {
  const q = nearestOnPolyline(RIFT.pts, x, z);
  const w = riftHalf(q.s);
  const cut = w > 0.02 ? (1 - smoothstep(w * 0.55, w + 0.35, q.d)) * smoothstep(0, 0.25, w) : 0;
  return { d: q.d, hw: w, s: q.s, cut, dx: q.dx, dz: q.dz };
}
RIFT.at = riftAt;
RIFT.len = RIFT_LEN;

export const BRIDGE = {
  a: { x: 1.4, z: -35.4 }, // west end
  b: { x: 11.2, z: -34.1 }, // east end
  hw: 0.62, // walkable half width (the twig is about 0.9 m thick)
  ya: 0, yb: 0, // deck heights at the ends (set from the grid below)
  /** the deck's walking height at (x, z), or null off it */
  heightAt(x, z) {
    const q = nearestOnPolyline([[BRIDGE.a.x, BRIDGE.a.z], [BRIDGE.b.x, BRIDGE.b.z]], x, z);
    if (q.d > BRIDGE.hw || q.t <= 0 || q.t >= 1) return null;
    return lerp(BRIDGE.ya, BRIDGE.yb, q.t) + 0.06 * Math.sin(q.t * PI); // a slight bow
  },
};
/** the twig's ends rest in low moss banks (v2): the bank's top is this far under the deck */
// (polish 2, the lead) the deck stands 0.65 m over the banks' moss so the twig reads whole at az 45 (at 0.22 it was
// buried in both banks); each end rests on a heap of moss that ramps up along the twig's line from the trail, so the
// step on is a few centimetres
const BRIDGE_SEAT = 0.65;
const BRIDGE_BANK = { r: 3.2, h: 0.42 };
const BRIDGE_HEAP = { h: 0.6, run: 3.4, hw: 1.0 }; // the heap's top at the twig's end (over the bank), its run outward, its half width
/** the approach heaps at the twig's two ends: metres of moss over the bank at (x, z) */
function bridgeHeap(x, z) {
  const dx = BRIDGE.b.x - BRIDGE.a.x, dz = BRIDGE.b.z - BRIDGE.a.z, l = Math.hypot(dx, dz);
  const ux = dx / l, uz = dz / l;
  let h = 0;
  for (const [E, sg] of [[BRIDGE.a, -1], [BRIDGE.b, 1]]) {
    const ex = x - E.x, ez = z - E.z;
    const along = (ex * ux + ez * uz) * sg; // outward from the end
    if (along < -1.2 || along > BRIDGE_HEAP.run + 0.5) continue;
    const lat = Math.abs(-ex * uz + ez * ux);
    const k = (1 - smoothstep(0, BRIDGE_HEAP.run, along)) * (1 - smoothstep(-0.4, -1.2, along)) * (1 - smoothstep(BRIDGE_HEAP.hw * 0.7, BRIDGE_HEAP.hw * 1.9, lat));
    h = Math.max(h, BRIDGE_HEAP.h * k);
  }
  return h;
}

// ---------------------------------------------------------------------------------------------
// the Old Stump: a trunk with a flat top, a root door, a big root ramp and a bracket-fungus stair round its east face

export const STUMP = (() => {
  const S = SITES.stump;
  const at = (aDeg, r) => [S.x + Math.cos(aDeg * D2R) * r, S.z + Math.sin(aDeg * D2R) * r];
  const doorA = 105; // a little west of due south: seen from the default camera, clear of the stair
  const [dx, dz] = at(doorA, S.r);
  const door = { x: dx, z: dz, ry: ryToward(Math.cos(doorA * D2R), Math.sin(doorA * D2R)), w: 2.0, h: 2.6, a: doorA };
  // the root ramp: a big surface root from the moss up the trunk's south-east side, then the fungus treads round
  // the east face (angles going down = anticlockwise seen from above = south-east, east, north-east)
  const R = 9.6; // the walking line's radius (shelves stand out from the bark at 8.4 to 10.9)
  const RAMP0 = { a: 62, r: 15.5, y: 0.15 }, RAMP1 = { a: 34, r: R, y: 3.2 };
  const A1 = -58; // where the stair reaches the top
  const treads = [];
  const n = Math.round((S.top - RAMP1.y) / 0.3);
  // (v2) the rise is set so the last tread is flush with the top (10.5): a walker on it is above the trunk
  // collider's `top - 0.1` and steps straight onto the top (at 0.3 a riser the last tread stood 0.1 under it, and
  // the trunk's collider held the walker there)
  const RISE = (S.top - RAMP1.y) / n;
  for (let i = 0; i < n; i++) {
    const a0 = lerp(RAMP1.a, A1, i / n), a1 = lerp(RAMP1.a, A1, (i + 1) / n);
    treads.push({ i, a0, a1, y: RAMP1.y + RISE * (i + 1), r0: 8.35, r1: 10.9 });
  }
  const stair = [];
  for (let k = 0; k <= 8; k++) {
    const t = k / 8;
    const a = lerp(RAMP0.a, RAMP1.a, t), r = lerp(RAMP0.r, RAMP1.r, Math.pow(t, 0.8));
    const [x, z] = at(a, r);
    // (v2) the ramp climbs evenly to its top over seven eighths of its length and the last metre is level, a landing
    // before the first tread (it ran straight into the first riser at its steepest)
    stair.push([x, z, lerp(RAMP0.y, RAMP1.y, clamp(t / 0.875))]);
  }
  for (let k = 1; k <= 24; k++) {
    const t = k / 24;
    const [x, z] = at(lerp(RAMP1.a, A1, t), R);
    stair.push([x, z, lerp(RAMP1.y, S.top, t)]);
  }
  const [tx, tz] = at(A1, 7.2);
  stair.push([tx, tz, S.top]);
  const rampPts = stair.slice(0, 9);
  // (v2) the walkable treads reach 0.6 m into the trunk's top ring (the visible shelves are unchanged), so the last
  // tread and the top overlap and a walker never meets a gap between them
  const TREAD_IN = S.r - 0.6;
  const api = {
    x: S.x, z: S.z, r: S.r, top: S.top, door, treads, stair, ramp: { pts: rampPts, hw: 1.05 }, stairR: R, topA: A1, rise: RISE,
    /** the stair's tread height at (x, z), or null off the treads */
    stairAt(x, z) {
      const dx = x - S.x, dz = z - S.z;
      const r = Math.hypot(dx, dz);
      if (r < TREAD_IN || r > 10.9) return null;
      const a = Math.atan2(dz, dx) / D2R;
      if (a < A1 - 2 || a > RAMP1.a) return null;
      const t = clamp((RAMP1.a - a) / (RAMP1.a - A1));
      const i = Math.min(n - 1, Math.floor(t * n));
      return treads[i].y;
    },
    /** the root ramp's height at (x, z), or null off it */
    rampAt(x, z) {
      const q = nearestOnPolyline(rampPts, x, z);
      if (q.d > 1.05) return null;
      const a = rampPts[q.i], b = rampPts[q.i + 1];
      return lerp(a[2], b[2], q.t);
    },
    /** the flat top's height (inside the bark ring), or null */
    topAt(x, z) {
      return Math.hypot(x - S.x, z - S.z) < S.r - 0.25 ? S.top : null;
    },
    /** any of the stump's walking surfaces at (x, z): top, stair treads or the root ramp, else null */
    surfaceAt(x, z) {
      const t = api.topAt(x, z);
      if (t !== null) return t;
      const s = api.stairAt(x, z);
      if (s !== null) return s;
      return api.rampAt(x, z);
    },
  };
  return api;
})();

// ---------------------------------------------------------------------------------------------
// the trails (packed soil, about 1.8 m wide): [x, z] points; walking heights come from the graded grid.
// v2 (terrain builder): the network meets at the fairy ring's south hub (0.2, -0.6) and at the root ramp's foot; no
// trail runs through the ring or under the root ramp, the stump's door has a trail to it, the ants' trail is one.

const DOOR_FRONT = [STUMP.door.x + Math.cos(STUMP.door.a * D2R) * 1.7, STUMP.door.z + Math.sin(STUMP.door.a * D2R) * 1.7];
const RAMP_FOOT = [-8.75, -7.1]; // on the trail, just south of the root ramp's foot (the ramp starts at (-8.72, -8.31))
export const PATHS = [
  { name: 'hamlet-dock', w: 0.95, pts: [[12.6, 14.2], [8.4, 15.6], [4.5, 17.8], [0.9, 17.4]] },
  { name: 'hamlet-ring', w: 0.95, pts: [[14.0, 11.0], [11.6, 5.6], [4.8, 1.8], [0.2, -0.6]] },
  { name: 'ring-stump', w: 0.95, pts: [[0.2, -0.6], [-4.6, -1.0], [-8.0, -4.2], RAMP_FOOT, [-12.4, -8.6], [-15.8, -10.4], DOOR_FRONT] },
  { name: 'ring-bridge', w: 0.85, pts: [[4.8, 1.8], [4.2, -5.0], [2.2, -12.4], [-1.6, -19.4], [-1.4, -26.0], [-0.4, -31.2], [0.6, -34.6], [BRIDGE.a.x - 0.3, BRIDGE.a.z - 0.05]] },
  { name: 'hamlet-meadow', w: 0.9, pts: [[15.6, 10.2], [16.4, 5.4], [20.4, 1.4], [24.2, -3.2], [26.0, -9.0]] },
  { name: 'meadow-knoll', w: 0.85, pts: [[26.0, -9.0], [26.8, -17.0], [26.0, -24.0], [26.2, -29.0]] },
  { name: 'bridge-knoll', w: 0.85, pts: [[BRIDGE.b.x + 0.3, BRIDGE.b.z + 0.05], [16.0, -33.0], [21.0, -31.0], [24.6, -30.4]] },
  { name: 'stump-ferns-web', w: 0.85, pts: [DOOR_FRONT, [-22.4, -10.4], [-26.0, -8.8], [-33.6, -10.2], [-37.2, -14.6], [-36.6, -18.2], [-35.2, -20.2]] },
  { name: 'dock-ferns', w: 0.85, pts: [[-29.6, 15.6], [-33.6, 8.0], [-37.6, 1.0], [-39.0, -6.0], [-38.0, -14.0]] },
  { name: 'ring-shore', w: 0.8, pts: [[0.2, -0.6], [-3.6, 3.0], [-6.0, 7.6]] },
  { name: 'hamlet-anthill', w: 0.75, pts: [[23.4, 13.2], [27.6, 11.4], [31.4, 11.0], [33.9, 11.8]] },
];
for (const p of PATHS) p.heart = true; // (expansion) the heart's own trails, as before
const PATH = Object.fromEntries(PATHS.map((p) => [p.name, p]));

/**
 * the walk test's routes (scenes/tinywood/walk-test.mjs walks each start to end and back): { name, pts: [[x, z], ...] }.
 * The trails one by one, the stump climb (the root ramp, the fungus treads round the east face, onto the top and
 * across it) and the twig bridge from bank to bank.
 */
export const ROUTES = [
  ...PATHS.map((p) => ({ name: p.name, pts: p.pts.map(([x, z]) => [x, z]) })),
  {
    name: 'stump-climb',
    pts: [RAMP_FOOT, ...STUMP.stair.map(([x, z]) => [x, z]), [STUMP.x - 1.5, STUMP.z - 0.5], [STUMP.x + 1.0, STUMP.z + 3.5]],
  },
  {
    name: 'bridge',
    pts: [[-0.4, -31.2], [0.6, -34.6], [BRIDGE.a.x, BRIDGE.a.z], [BRIDGE.b.x, BRIDGE.b.z], [16.0, -33.0]],
  },
];

// ---------------------------------------------------------------------------------------------
// heights

function bump(x, z, cx, cz, r, h, pow = 1) {
  const d = Math.hypot(x - cx, z - cz) / r;
  if (d >= 1) return 0;
  const t = 1 - d * d;
  return h * Math.pow(t * t * (3 - 2 * t), pow);
}
/** a flat pad: weight 1 inside r0, 0 outside r1 */
function pad(x, z, cx, cz, r0, r1) {
  return 1 - smoothstep(r0, r1, Math.hypot(x - cx, z - cz));
}
/** metres to the nearest trail's centre line as planned (before grading) */
function trailDistRaw(x, z) {
  let d = Infinity;
  for (const p of PATHS) for (let i = 0; i < p.pts.length - 1; i++) d = Math.min(d, segDist(p.pts[i][0], p.pts[i][1], p.pts[i + 1][0], p.pts[i + 1][1], x, z) - p.w);
  return d;
}

/**
 * moss hummocks: round mounds 2 to 4 m across and 0.25 to 0.8 m high on a jittered 6 m grid, about half the cells
 * holding one, a few doubled into a lumpy pair (v2). Only in the open moss: the caller masks them off the trails, the
 * pads, the rim and the water.
 */
function hummocks(x, z) {
  const C = 6.0;
  const gx = Math.floor(x / C), gz = Math.floor(z / C);
  let h = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = gx + i, cz = gz + j;
    if (hash2(cx, cz, 441) > 0.55) continue;
    const mx = (cx + 0.2 + hash2(cx, cz, 443) * 0.6) * C, mz = (cz + 0.2 + hash2(cx, cz, 445) * 0.6) * C;
    const r = 2.0 + hash2(cx, cz, 447) * 2.2;
    const hh = 0.25 + hash2(cx, cz, 449) * 0.55;
    h = Math.max(h, bump(x, z, mx, mz, r, hh, 0.8));
    if (hash2(cx, cz, 451) < 0.35) {
      const a = hash2(cx, cz, 453) * TAU;
      h = Math.max(h, bump(x, z, mx + Math.cos(a) * r * 0.7, mz + Math.sin(a) * r * 0.7, r * 0.65, hh * 0.7, 0.8));
    }
  }
  return h;
}

/** the heart's ground before the trails are graded in (analytic, slow: use L.height). Unchanged by the expansion inside
 * the heart; its rim reads the main sheet's edge, so the moss runs on over Mossrock's neck without a lip */
function heartRaw(x, z) {
  const S = SITES;
  // gentle rolls and moss swells
  let h = (fbm(x * 0.04 + 3.1, z * 0.04 - 2.2, 3, 411) - 0.5) * 1.5;
  h += (vnoise(x * 0.23 + 1.7, z * 0.23 - 0.4, 413) - 0.5) * 0.28;
  const ed = mainEdge(x, z);
  // hummocks in the open moss (lower in the front, the south-east, so the views stay open)
  {
    let open = smoothstep(3.5, 7, ed);
    open *= 1 - pad(x, z, S.hamlet.x, S.hamlet.z, 11, 15);
    open *= 1 - pad(x, z, S.fairyRing.x, S.fairyRing.z, 5.5, 8);
    open *= 1 - pad(x, z, S.stump.x, S.stump.z, S.stump.r + 3, S.stump.r + 6);
    open *= 1 - pad(x, z, S.web.x, S.web.z, 6, 9);
    open *= 1 - pad(x, z, S.anthill.x, S.anthill.z, S.anthill.r + 1, S.anthill.r + 3);
    open *= 1 - pad(x, z, S.knoll.x, S.knoll.z, 6, 9) * 0.6;
    open *= smoothstep(1.45, 1.8, puddleE(x, z));
    if (open > 0) {
      const hm = hummocks(x, z);
      if (hm > 0) h += hm * open * smoothstep(1.4, 3.2, trailDistRaw(x, z)) * (1 - 0.45 * smoothstep(5, 30, x + z));
    }
  }
  // landforms
  h += bump(x, z, S.knoll.x, S.knoll.z, 12.5, 3.2, 0.9); // Pinecone Knoll
  h += bump(x, z, -41, -5, 12, 1.4); // the fern bank
  h += bump(x, z, 34, -4, 10, 0.55); // the meadow's rise
  h += bump(x, z, -22, 32, 9, 0.6); // a moss bank south of the puddle
  // the anthill: a sandy cone with a rounded top
  {
    const d = Math.hypot(x - S.anthill.x, z - S.anthill.z);
    if (d < S.anthill.r + 1.5) {
      const t = clamp(1 - d / (S.anthill.r + 0.4));
      h += S.anthill.h * Math.pow(t, 1.25) * (1 - 0.12 * Math.pow(t, 6));
    }
  }
  // the rim: the moss swells into a soft raised lip about 2 m in, then rolls over the edge
  h += smoothstep(0.4, 2.0, ed) * (1 - smoothstep(2.4, 6.5, ed)) * 0.28;
  // flat pads: the hamlet green and its houses, the fairy ring, round the stump's foot, the docks
  h = lerp(h, 0.3, pad(x, z, S.green.x, S.green.z, 8.5, 13));
  h = lerp(h, 0.05, pad(x, z, S.fairyRing.x, S.fairyRing.z, 4.5, 7.5) * 0.85);
  h = lerp(h, 0.1, pad(x, z, S.stump.x, S.stump.z, S.stump.r + 1.5, S.stump.r + 5.5));
  h = lerp(h, 0.12, pad(x, z, S.web.x, S.web.z, 3.5, 7.5) * 0.7);
  for (const D of DANDELIONS) if (D.on === 'moss') h = lerp(h, h * 0.6 + 0.05, pad(x, z, D.x, D.z, 0.8, 2.2) * 0.5);
  // the twig bridge's ends rest in low moss banks (v2), so the deck is a short step from the moss
  h += bump(x, z, BRIDGE.a.x - 0.4, BRIDGE.a.z, BRIDGE_BANK.r, BRIDGE_BANK.h, 0.7);
  h += bump(x, z, BRIDGE.b.x + 0.4, BRIDGE.b.z, BRIDGE_BANK.r, BRIDGE_BANK.h, 0.7);
  h += bridgeHeap(x, z);
  // the puddle's basin, a gentle shore
  {
    const e = puddleE(x, z);
    if (e < 1.35) {
      const shore = PUDDLE.level + 0.07;
      if (e < 1) {
        const bed = PUDDLE.level - 0.05 - PUDDLE.depth * Math.pow(1 - e * e, 0.55);
        h = Math.min(h, bed);
      } else {
        h = Math.min(h, lerp(shore, h, smoothstep(1, 1.35, e)));
      }
    }
  }
  // the rift: steep walls, a soil floor
  {
    const r = riftAt(x, z);
    if (r.cut > 0) h -= RIFT.depth * r.cut;
  }
  // (expansion) the hollow log's end rests in a shallow cradle on the meadow's rim
  h = logCradle(x, z, h);
  // the rim's lip: the moss rolls over the edge
  h -= (1 - smoothstep(0, 2.6, ed)) * 0.9;
  return h;
}

// =============================================================================================
// the expansion's places and joins (DESIGN section 13, Daniel's second direction). Heights are walking heights.

/**
 * The ravine: a crack the slab tore along, east of the meadow, from the cloud sea at the south-east up into the land
 * towards Mossrock. Steep soil walls, a rubbly floor about 8 m down; nobody walks in it (walkable is false there). The
 * hollow log lies across it. RAVINE: { pts (south to north), depth, hw (its half width in the middle), at(x, z) }.
 */
export const RAVINE = {
  pts: [[49.0, 32.0], [53.6, 16.0], [56.4, 2.0], [58.0, -12.6], [58.0, -27.0], [55.6, -40.0], [52.6, -47.0]],
  depth: 8.5,
  hw: 6.4,
};
RAVINE.len = polylineLength(RAVINE.pts);
/** the ravine at (x, z): { d, hw (its half width there), s, cut (0..1, 1 on its floor) } */
export function ravineAt(x, z) {
  if (x < 40 || x > 70 || z < -54 || z > 40) return { d: 99, hw: 0, s: 0, cut: 0 };
  const q = nearestOnPolyline(RAVINE.pts, x, z);
  // full width from the open south end to two thirds of the way, then narrowing to nothing at the north end
  const w = RAVINE.hw * (1 - smoothstep(RAVINE.len * 0.62, RAVINE.len, q.s)) * (0.85 + 0.3 * vnoise(q.s * 0.15, 3.3, 681));
  const rag = (vnoise(x * 0.5, z * 0.5, 683) - 0.5) * 0.8;
  const cut = w > 0.05 ? (1 - smoothstep(w * 0.62, w + 0.9, q.d + rag)) * smoothstep(0.05, 1.2, w) : 0;
  return { d: q.d, hw: w, s: q.s, cut };
}
RAVINE.at = ravineAt;

/** the hollow log: lying from the meadow's east side across the ravine onto the east land */
export const LOG = {
  a: { x: 46, z: -10.5 }, // the west end (the tunnel's west mouth, on the meadow's edge)
  b: { x: 78.5, z: -15.3 }, // the east end (on the east land)
  R: 4.5, // outer radius
  inner: 3.8, // the tunnel's radius
  sink: 0.9, // how far its belly sinks into the ground at each end
  floorUp: 0.3, // the tunnel floor over the ground at each mouth
  floorHw: 1.6, // the tunnel floor's walkable half width
  topHw: 1.4, // the walkable crown's half width
  ya: 0, yb: 0, // the axis heights at each end (set below)
};
LOG.len = Math.hypot(LOG.b.x - LOG.a.x, LOG.b.z - LOG.a.z);
LOG.dir = { x: (LOG.b.x - LOG.a.x) / LOG.len, z: (LOG.b.z - LOG.a.z) / LOG.len };
/** the log's frame at (x, z): { s (metres from a along it), lat (metres to its south side), t (0..1) } */
function logLocal(x, z) {
  const dx = x - LOG.a.x, dz = z - LOG.a.z;
  const s = dx * LOG.dir.x + dz * LOG.dir.z;
  return { s, lat: dx * -LOG.dir.z + dz * LOG.dir.x, t: s / LOG.len };
}
const CRADLE_A = 0.32; // the ground under the west end (the meadow's moss)
const LOG_GROUND_B = -1.3; // under the east end (the east land)
/**
 * the ground under the log's ends: flattened to a cradle under it, and a berm of moss banked under its flanks (a round
 * log touches the ground only under its middle), so no gap shows under its belly. The tunnel's floor is a surface.
 */
function logCradle(x, z, h) {
  const q = logLocal(x, z);
  const al = Math.abs(q.lat);
  if (q.s < -3 || q.s > LOG.len + 3 || al > LOG.R + 3) return h;
  const flat = q.s < LOG.len / 2 ? CRADLE_A : LOG_GROUND_B;
  const inS = smoothstep(-2.8, -0.4, q.s) * (1 - smoothstep(LOG.len + 0.4, LOG.len + 2.8, q.s));
  let g = lerp(h, flat, inS * (1 - smoothstep(LOG.R + 0.6, LOG.R + 3, al)));
  if (q.s > 0.2 && q.s < LOG.len - 0.2 && al > 2.2) {
    const axis = flat - LOG.sink + LOG.R;
    const belly = al < LOG.R ? axis - Math.sqrt(LOG.R * LOG.R - al * al) - 0.12 : axis - 0.12;
    g = Math.max(g, lerp(g, belly, 1 - smoothstep(LOG.R - 0.1, LOG.R + 1.6, al)));
  }
  return g;
}

/** Mossrock: a whale-back boulder on the north-east rise; its spine climbs from the knoll's side to its flat top */
export const MOSSROCK = {
  spine: [[38.6, -45.8], [44.5, -50.5], [53.5, -55.6], [61.2, -62.6], [63.8, -72.0], [60.6, -80.8], [53.2, -86.6], [46.2, -89.4]],
  y0: 1.6, top: 28, flat: 5, // the spine's height at its foot and on its flat top (the last `flat` metres)
  base0: -0.6, base1: 6.0, // the rise's moss: low on its east side (where the east land meets it), climbing to the north-west
  steps: [[2.4, 0], [5.2, 1.6], [8.2, 3.8], [10.6, 6.5]], // the cross profile: [half width, drop under the spine]
};
MOSSROCK.len = polylineLength(MOSSROCK.spine);
/** the spine's walking height s metres along it (an even climb, then the flat top) */
export const mossSpineY = (s) => lerp(MOSSROCK.y0, MOSSROCK.top, clamp(s / (MOSSROCK.len - MOSSROCK.flat)));
function mossRaw(x, z) {
  const M = MOSSROCK;
  const neck = M.spine[0];
  // the rise: the moss climbs from the east land's level on its east side up towards its north-west rim
  void neck;
  let h = lerp(M.base0, M.base1, smoothstep(-10, 25, -(x - 60) * 0.6 - (z + 60) * 0.8));
  h += (fbm(x * 0.05 + 8.1, z * 0.05 - 3.2, 3, 611) - 0.5) * 1.1 + (vnoise(x * 0.23, z * 0.23, 613) - 0.5) * 0.25;
  const q = nearestOnPolyline(M.spine, x, z);
  const ys = mossSpineY(q.s);
  // narrow where it rises out of the moss at its foot, broadest round its middle
  const W = M.steps[M.steps.length - 1][0] * (1.06 - 0.16 * q.s / M.len) * lerp(0.5, 1, smoothstep(4, 26, q.s));
  if (q.d < W + 2) {
    const rag = (vnoise(x * 0.4 + 2, z * 0.4, 615) - 0.5) * 1.1;
    const c = q.d + rag * smoothstep(1.5, 3, q.d);
    let drop = 0;
    const wk = W / M.steps[M.steps.length - 1][0];
    for (let i = 1; i < M.steps.length; i++) drop = lerp(drop, M.steps[i][1], smoothstep(M.steps[i - 1][0] * wk - 0.3, M.steps[i - 1][0] * wk + 0.3, c));
    const face = smoothstep(W - 0.4, W + 1.3, c);
    h = Math.max(h, lerp(ys - drop, h, face));
  }
  return h;
}

/** the east land: low moss beyond the ravine, falling a little to the south, bracken, the rotting stump's pad */
function eastRaw(x, z) {
  let h = -1.0 - 2.2 * smoothstep(-24, 26, z) + (fbm(x * 0.05 + 5, z * 0.05 - 5, 3, 651) - 0.5) * 1.2 + (vnoise(x * 0.24, z * 0.24, 653) - 0.5) * 0.28;
  const S = SITES_X.rottenStump;
  h += hummocks(x + 150, z - 70) * 0.8 * smoothstep(3.5, 7, mainEdge(x, z)) * (1 - pad(x, z, S.x, S.z, S.r + 1, S.r + 4));
  h = lerp(h, -1.5, pad(x, z, S.x, S.z, S.r + 0.5, S.r + 3));
  return h;
}

/** Glowcap Hollow: the floor, a mossy bank in its west with a cave into its face towards the camera */
export const GLOWCAP = { floor: -12, bank: { x: -8, z: 74, top: -5, rFar: 18, rNear: 7.4 } };
/** (Dec 7) the lair's arena before the cave (lowlands-lair.js keeps the same disc): its floor is kept clear of trail banks */
export const LAIR_ARENA = { x: 10, z: 79, r: 7 };
/** the cave (a notch cut into the bank, roofed by the terrain's hood): mouth, `dir` out of it, half width, height */
export const CAVE = (() => {
  const B = GLOWCAP.bank;
  const dir = [Math.SQRT1_2, Math.SQRT1_2]; // out of the cave, towards the default camera
  // the mouth is set into the cliff where the bank stands high over it (the notch opens out through the cliff's foot)
  const mouth = { x: B.x + dir[0] * B.rNear * 0.86, z: B.z + dir[1] * B.rNear * 0.86 };
  const len = 7.6;
  return {
    mouth, dir, hw: 2.5, h: 3.6, len, floorY: GLOWCAP.floor,
    back: { x: mouth.x - dir[0] * len, z: mouth.z - dir[1] * len },
    pool: { x: mouth.x - dir[0] * 5.4 + dir[1] * 0.9, z: mouth.z - dir[1] * 5.4 - dir[0] * 0.9, r: 1.5, level: GLOWCAP.floor - 0.28 },
  };
})();
/** the cave's frame at (x, z): s along CAVE.dir (out of the cave, 0 at the mouth), t across */
export function caveLocal(x, z) {
  const dx = x - CAVE.mouth.x, dz = z - CAVE.mouth.z;
  return { s: dx * CAVE.dir[0] + dz * CAVE.dir[1], t: dx * CAVE.dir[1] - dz * CAVE.dir[0] };
}
/** 0..1, 1 inside the cave's notch (its floor) */
export function caveCut(x, z) {
  const { s, t } = caveLocal(x, z);
  if (s > 2 || s < -CAVE.len - 2 || Math.abs(t) > CAVE.hw + 1) return 0;
  const along = smoothstep(-CAVE.len - 1.1, -CAVE.len + 0.2, s) * (1 - smoothstep(0.4, 1.6, s));
  const across = 1 - smoothstep(CAVE.hw - 0.25, CAVE.hw + 0.15, Math.abs(t) + Math.max(0, -s - CAVE.len + 1.2) * 0.9);
  return along * across;
}
/** the bank's height (the hood's top over the cave) at (x, z), the floor round it */
export function glowBankAt(x, z) {
  const B = GLOWCAP.bank;
  const dx = x - B.x, dz = z - B.z, d = Math.hypot(dx, dz);
  if (d > B.rFar + 1) return GLOWCAP.floor;
  // its face towards the camera (south-east) is a steep soil cliff, the other sides gentle mossy slopes
  const front = d > 0.01 ? Math.max(0, (dx * CAVE.dir[0] + dz * CAVE.dir[1]) / d) : 0;
  const k = smoothstep(0.55, 0.92, front);
  const rb = lerp(B.rFar, B.rNear, k);
  const u = d / rb;
  const prof = 1 - smoothstep(lerp(0.22, 0.84, k), 1, u + (vnoise(dx * 0.3, dz * 0.3, 641) - 0.5) * 0.08);
  return GLOWCAP.floor + (B.top - GLOWCAP.floor) * prof;
}
function glowRaw(x, z) {
  let h = GLOWCAP.floor + (fbm(x * 0.05 + 2, z * 0.05 + 9, 3, 631) - 0.5) * 1.0 + (vnoise(x * 0.25, z * 0.25, 633) - 0.5) * 0.25;
  const ed = LOBES.glowcap.edge(x, z);
  h += hummocks(x - 300, z + 40) * 0.6 * smoothstep(3, 7, ed) * smoothstep(GLOWCAP.bank.rFar, GLOWCAP.bank.rFar + 4, Math.hypot(x - GLOWCAP.bank.x, z - GLOWCAP.bank.z));
  h = Math.max(h, glowBankAt(x, z));
  const cut = caveCut(x, z);
  if (cut > 0) h = lerp(h, CAVE.floorY, cut);
  {
    const d = Math.hypot(x - CAVE.pool.x, z - CAVE.pool.z);
    if (d < CAVE.pool.r + 0.6) h = Math.min(h, lerp(CAVE.pool.level - 0.45, h, smoothstep(CAVE.pool.r * 0.4, CAVE.pool.r + 0.6, d)));
  }
  const eg = glowEdge(x, z); // (the rim's roll: the low sheet's edge, so none where Glowcap meets the dell)
  h += smoothstep(0.4, 2.0, eg) * (1 - smoothstep(2.4, 6.5, eg)) * 0.28;
  h -= (1 - smoothstep(0, 2.6, eg)) * 0.9;
  void ed;
  return h;
}

/**
 * Leafdown Dell (Nov 30): terraces stepping down along its long axis from its north-east end under the east land
 * (-8) to Glowcap's floor at its south-west end (-12), soft banks of leaf litter between them; an old leaf-litter bank
 * on its north-west side with the hedgehog's sleeping hollow at its foot. DELL: { a (the north-east end), b (the
 * south-west end), terraces: [[u where the next step down begins, its level], ...], top, bank }, dellU(x, z) 0..1.
 */
export const DELL = {
  a: { x: 97, z: 19 }, b: { x: 50, z: 73 },
  top: -8,
  terraces: [[0.25, -9.35], [0.48, -10.7], [0.72, -12]],
  bank: { x: 75.6, z: 33.4, r: 6.2, h: 2.6 },
};
DELL.len = Math.hypot(DELL.b.x - DELL.a.x, DELL.b.z - DELL.a.z);
DELL.dir = { x: (DELL.b.x - DELL.a.x) / DELL.len, z: (DELL.b.z - DELL.a.z) / DELL.len };
/** how far along the dell (0 at its north-east end, 1 at Glowcap) */
export function dellU(x, z) {
  return ((x - DELL.a.x) * DELL.dir.x + (z - DELL.a.z) * DELL.dir.z) / DELL.len;
}
/** the dell's terrace level at (x, z) (its steps ragged across it), before the rolls and the bank */
function dellTerrace(x, z) {
  const across = (x - DELL.a.x) * -DELL.dir.z + (z - DELL.a.z) * DELL.dir.x;
  const u = dellU(x, z) + (vnoise(across * 0.12 + 3, 1.7, 691) - 0.5) * 0.06;
  let h = DELL.top;
  for (const [ue, lev] of DELL.terraces) h = lerp(h, lev, smoothstep(ue - 0.012, ue + 0.012, u));
  return h;
}
function dellRaw(x, z) {
  let h = dellTerrace(x, z);
  // gentle rolls of leaf litter on the treads (none on the risers)
  let flat = 1;
  const u = dellU(x, z);
  for (const [ue] of DELL.terraces) flat = Math.min(flat, smoothstep(0.02, 0.06, Math.abs(u - ue)));
  h += ((fbm(x * 0.07 + 1, z * 0.07 - 6, 2, 693) - 0.5) * 0.6 + hummocks(x + 400, z - 200) * 0.4 * smoothstep(3, 7, LOBES.dell.edge(x, z))) * flat;
  // the old leaf-litter bank: a long heap along the dell (the hedgehog's hollow at its foot)
  {
    const B = DELL.bank;
    const dx = x - B.x, dz = z - B.z;
    const along = dx * DELL.dir.x + dz * DELL.dir.z, acr = dx * -DELL.dir.z + dz * DELL.dir.x;
    const d = Math.hypot(along / 1.6, acr);
    if (d < B.r) h += B.h * Math.pow(1 - (d / B.r) ** 2, 0.8) * (1 + 0.1 * (vnoise(x * 0.5, z * 0.5, 695) - 0.5));
  }
  const eg = glowEdge(x, z);
  h += smoothstep(0.4, 2.0, eg) * (1 - smoothstep(2.4, 6.5, eg)) * 0.28;
  h -= (1 - smoothstep(0, 2.6, eg)) * 0.9;
  return h;
}

/** each sheet's ground before the trails are graded in */
const SHEET_RAW = {
  main(x, z) {
    const he = heartEdge(x, z), me = LOBES.mossrock.edge(x, z), ee = LOBES.hollowLog.edge(x, z);
    let h = heartRaw(x, z);
    const ed = mainEdge(x, z);
    const rim = smoothstep(0.4, 2.0, ed) * (1 - smoothstep(2.4, 6.5, ed)) * 0.28 - (1 - smoothstep(0, 2.6, ed)) * 0.9;
    // Mossrock's rise and the east land blend in where they are deeper in than the heart
    const wm = smoothstep(-5, 5, me - Math.max(he, ee));
    if (wm > 0) h = lerp(h, mossRaw(x, z) + rim, wm);
    const we = smoothstep(-5, 5, ee - Math.max(he, me));
    if (we > 0) h = lerp(h, logCradle(x, z, eastRaw(x, z)) + rim, we);
    // the ravine: steep walls down to a rubbly floor
    const r = ravineAt(x, z);
    if (r.cut > 0) h = lerp(h, Math.min(h, -RAVINE.depth + (vnoise(x * 0.6, z * 0.6, 685) - 0.5) * 0.6), r.cut);
    return h;
  },
  glow(x, z) {
    // Glowcap and the dell blend where both reach (their floors meet at -12)
    const ge = LOBES.glowcap.edge(x, z), de = LOBES.dell.edge(x, z);
    const w = smoothstep(-4, 4, de - ge);
    if (w <= 0) return glowRaw(x, z);
    if (w >= 1) return dellRaw(x, z);
    return lerp(glowRaw(x, z), dellRaw(x, z), w);
  },
};
/** the ground before grading at (x, z), on the sheet that owns it (or the given sheet's) */
export function heightRaw(x, z, sheet = null) {
  const sh = sheet || sheetAt(x, z) || 'main';
  return SHEET_RAW[sh](x, z);
}

// ---- the extra sites the new areas plan from (SITES gets them below): here so the heights can read them ----
const SITES_X = {
  rottenStump: { x: 95.6, z: -29.6, r: 4.0 },
};

// ---- the grids: one per sheet, 0.5 m, over its pieces' boxes (the main one keeps the heart's old origin) ----
const GRIDS = {};
function makeGrid(sheet, x0, x1, z0, z1, inside) {
  const g = { sheet, x0, z0, step: 0.5, nx: Math.round((x1 - x0) / 0.5) + 1, nz: Math.round((z1 - z0) / 0.5) + 1, data: null };
  g.data = new Float32Array(g.nx * g.nz);
  const raw = SHEET_RAW[sheet];
  for (let j = 0; j < g.nz; j++) {
    const z = g.z0 + j * g.step;
    for (let i = 0; i < g.nx; i++) {
      const x = g.x0 + i * g.step;
      g.data[j * g.nx + i] = inside(x, z) ? raw(x, z) : -40;
    }
  }
  GRIDS[sheet] = g;
  return g;
}
const snap = (v, f) => (f(v * 2) / 2);
// the main sheet: the heart's grid (x -62..62, z -62..60, same origin and step) grown to take the east land and Mossrock
const MAIN_BOX = (() => {
  let x1 = 62, z0 = -62, z1 = 60;
  for (const P of [LOBES.hollowLog, LOBES.mossrock]) {
    x1 = Math.max(x1, P.x + P.rmax + 3); z0 = Math.min(z0, P.z - P.rmax - 3); z1 = Math.max(z1, P.z + P.rmax + 3);
  }
  return { x1: snap(x1, Math.ceil), z0: snap(z0, Math.floor), z1: snap(z1, Math.ceil) };
})();
const G = makeGrid('main', -62, MAIN_BOX.x1, MAIN_BOX.z0, MAIN_BOX.z1, (x, z) => mainEdge(x, z) > -7 || (Math.abs(x) <= 62 && z >= -62 && z <= 60));
{
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const P of GLOW) {
    const m = P.rmax + 4;
    x0 = Math.min(x0, P.x - m); x1 = Math.max(x1, P.x + m); z0 = Math.min(z0, P.z - m); z1 = Math.max(z1, P.z + m);
  }
  makeGrid('glow', snap(x0, Math.floor), snap(x1, Math.ceil), snap(z0, Math.floor), snap(z1, Math.ceil), (x, z) => glowEdge(x, z) > -5);
}
/** the main sheet's grid (the heart, the east land and Mossrock): { x0, z0, step, nx, nz, data }; GRIDS has both */
export const HEIGHT_GRID = G;
export { GRIDS };

function gridAtG(g, x, z) {
  const fx = (x - g.x0) / g.step;
  const fz = (z - g.z0) / g.step;
  const i = clamp(Math.floor(fx), 0, g.nx - 2);
  const j = clamp(Math.floor(fz), 0, g.nz - 2);
  const u = clamp(fx - i, 0, 1);
  const v = clamp(fz - j, 0, 1);
  const a = g.data[j * g.nx + i];
  const b = g.data[j * g.nx + i + 1];
  const c = g.data[(j + 1) * g.nx + i];
  const d = g.data[(j + 1) * g.nx + i + 1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const gridAt = (x, z) => gridAtG(G, x, z);

/** resample a polyline every `step` metres: [[x, z], ...] */
function resample(pts, step) {
  const len = polylineLength(pts);
  const n = Math.max(2, Math.ceil(len / step));
  const out = [];
  for (let k = 0; k <= n; k++) {
    const s = (k / n) * len;
    let acc = 0, x = pts[0][0], z = pts[0][1];
    for (let i = 0; i < pts.length - 1; i++) {
      const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      if (acc + l >= s || i === pts.length - 2) {
        const t = clamp((s - acc) / (l || 1));
        x = lerp(pts[i][0], pts[i + 1][0], t);
        z = lerp(pts[i][1], pts[i + 1][1], t);
        break;
      }
      acc += l;
    }
    out.push([x, z]);
  }
  return out;
}
/** resample a polyline with heights ([x, z, y]) every `step` metres, the heights interpolated along it */
function resampleY(pts, step) {
  const xz = resample(pts, step);
  return xz.map(([x, z]) => {
    const q = nearestOnPolyline(pts, x, z);
    return [x, z, lerp(pts[q.i][2], pts[q.i + 1][2], q.t)];
  });
}

// ---- the new trails (DESIGN section 13). A trail with heights ([x, z, y]) is graded to them; else it follows the ground ----
// (Dec 7, terrain fixer) each mouth point sits 0.6 m to the side away from its branch (the west branch leans in from
// the north, the east one from the south): on the axis it lay under the branch, and a hero placed there (place() takes
// the highest surface) stood on the branch 6 to 8 m up
const LOG_MOUTH_W = [LOG.a.x - LOG.dir.x * 1.6 - LOG.dir.z * 0.6, LOG.a.z - LOG.dir.z * 1.6 + LOG.dir.x * 0.6];
const LOG_MOUTH_E = [LOG.b.x + LOG.dir.x * 1.6 + LOG.dir.z * 0.6, LOG.b.z + LOG.dir.z * 1.6 - LOG.dir.x * 0.6];
// the two branches that lean onto the log's ends (over its mouths) from the moss: the ways up onto its top
const BEAM_FOOT_W = [30.2, -15.6];
const BEAM_FOOT_E = [94.4, -10.2];
const BEAM_PAST_E = [95.4, -9.92]; // a metre past the east branch's foot, on its line
const MOSS_NECK = MOSSROCK.spine[0];
/** a point in the dell: u along it (0 at its north-east end, 1 at Glowcap), `across` metres to its south-east side */
function dellPt(u, across) {
  return [DELL.a.x + DELL.dir.x * DELL.len * u + DELL.dir.z * across, DELL.a.z + DELL.dir.z * DELL.len * u - DELL.dir.x * across];
}
export const NEW_PATHS = [
  { name: 'meadow-log', w: 0.9, sheet: 'main', pts: [[26.0, -9.0], [31.0, -7.4], [37.2, -8.8], LOG_MOUTH_W] },
  { name: 'meadow-beam', w: 0.8, sheet: 'main', pts: [[26.7, -14.2], [28.6, -15.2], [BEAM_FOOT_W[0] - 0.9, BEAM_FOOT_W[1] + 0.1]] },
  { name: 'knoll-mossrock', w: 0.9, sheet: 'main', pts: [[26.2, -29.0], [30.6, -26.6], [35.6, -29.4], [38.0, -36.0], [38.4, -41.6], MOSS_NECK] },
  { name: 'hamlet-glowcap', w: 0.9, sheet: 'main', pts: [[14.6, 19.4], [14.6, 25.6], [13.6, 32.4], [11.8, 39.6], null] }, // ends at the stair's top
  // Mossrock: the spine, graded to its heights (the bench along the whale-back's top)
  { name: 'mossrock-climb', w: 1.0, sheet: 'main', graded: true, pts: resample(MOSSROCK.spine, 1.0).map(([x, z]) => [x, z, mossSpineY(nearestOnPolyline(MOSSROCK.spine, x, z).s) + 0.02]) },
  // the east land: from the tunnel's east mouth past the stag beetle's post to the rotting stump, the east branch's foot,
  // and north round the ravine's head to Mossrock's foot (the land goes on)
  { name: 'log-east', w: 0.9, sheet: 'main', pts: [LOG_MOUTH_E, [85.6, -17.6], [91.4, -23.6], [94.0, -25.4]] },
  { name: 'log-east-beam', w: 0.8, sheet: 'main', pts: [[85.6, -17.6], [91.8, -17.8], [96.6, -13.8], [BEAM_PAST_E[0] + 0.4, BEAM_PAST_E[1] + 0.1]] },
  { name: 'east-mossrock', w: 0.85, sheet: 'main', pts: [[85.6, -17.6], [80.6, -30.4], [77.6, -42.0], [76.6, -48.6], [72.4, -50.4], [65.0, -49.8], [56.0, -49.4], [MOSS_NECK[0] + 1.2, MOSS_NECK[1] + 0.9]],
    // (Dec 7) along Mossrock's foot the trail is cut into the boulder's lowest step: its north bank stood 1.2 m off the
    // line, where a hero walking due west met it (the walk test's snag at (52.0, -49.5))
    shoulder: { x: 50.5, z: -48.8, r: 6, add: 0.6, side: 1 } },
  // Glowcap Hollow: from the stair's foot to the cave's mouth, and up the bank's gentle back to its top
  { name: 'glowcap-cave', w: 0.9, sheet: 'glow', pts: [null, [7.4, 60.4], [5.6, 68.6], [CAVE.mouth.x + CAVE.dir[0] * 2.6, CAVE.mouth.z + CAVE.dir[1] * 2.6]] },
  { name: 'glowcap-bank', w: 0.85, sheet: 'glow', pts: [[5.6, 68.6], [-1.6, 62.6], [-8.6, 61.4], [-13.4, 65.6], [-11.6, 70.4]] },
  // Leafdown Dell (Nov 30): from the stag beetle's post south across the east land to the dell's root stair, and from
  // the stair's foot down the dell's terraces into Glowcap Hollow and west along it to the cave's trail (the loop)
  { name: 'east-dell', w: 0.9, sheet: 'main', pts: [[85.6, -17.6], [85.4, -7.6], [83.8, 2.2], null] }, // ends at the dell stair's top
  { name: 'dell-glowcap', w: 0.95, sheet: 'glow', pts: [null, ...[[0.14, 2.0], [0.27, 3.4], [0.4, 3.6], [0.52, 2.8], [0.64, 1.6], [0.78, 0.6], [0.9, 0.4]].map(([u, a]) => dellPt(u, a)), [40.4, 66.6], [27.4, 63.4], [15.8, 62.2], [8.4, 61.0]] },
];

// grade the trails in: each trail's centre line is smoothed along its length, and the ground across it is levelled
// to that line (full on the trail, fading out 1.6 m beyond its edge)
for (const p of PATHS) {
  const raw = resample(p.pts, 0.5).map(([x, z]) => [x, z, gridAt(x, z)]);
  // smooth the centre heights (a 7 m window) so the trail never bumps
  // (v2) the ends keep the ground's own height (a junction with a trail graded earlier stays level with it)
  const sm = raw.map((r, k) => {
    let s = 0, c = 0;
    for (let q = -7; q <= 7; q++) {
      const r2 = raw[clamp(k + q, 0, raw.length - 1)];
      s += r2[2];
      c++;
    }
    const pin = Math.min(1, k / 6, (raw.length - 1 - k) / 6);
    return [r[0], r[1], lerp(r[2], s / c, pin)];
  });
  // the shore: a trail that runs to the water's edge (the east dock) never dips under the water's level
  for (const r of sm) if (puddleE(r[0], r[1]) < 1.4) r[2] = Math.max(r[2], PUDDLE.level + 0.08);
  p.line = sm; // [x, z, y] every 0.5 m
  p.lineStep = polylineLength(sm) / (sm.length - 1);
  const reach = p.w + 1.6;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of sm) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const i0 = clamp(Math.floor((x0 - reach - G.x0) / G.step), 0, G.nx - 1), i1 = clamp(Math.ceil((x1 + reach - G.x0) / G.step), 0, G.nx - 1);
  const j0 = clamp(Math.floor((z0 - reach - G.z0) / G.step), 0, G.nz - 1), j1 = clamp(Math.ceil((z1 + reach - G.z0) / G.step), 0, G.nz - 1);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const x = G.x0 + i * G.step, z = G.z0 + j * G.step;
      const q = nearestOnPolyline(sm, x, z);
      if (q.d > reach) continue;
      const a = sm[q.i], b = sm[q.i + 1];
      const y = lerp(a[2], b[2], q.t);
      const w = 1 - smoothstep(p.w, reach, q.d);
      const k = j * G.nx + i;
      if (puddleE(x, z) < 1.02) continue; // never fill the puddle
      if (riftAt(x, z).cut > 0.05) continue; // nor the rift
      G.data[k] = lerp(G.data[k], y, w);
    }
  }
}
// the puddle's shore stays above the water: just outside the waterline the moss is at least 4 cm over it
// (expansion: not in the overflow's runnel)
for (let j = 0; j < G.nz; j++) {
  for (let i = 0; i < G.nx; i++) {
    const x = G.x0 + i * G.step, z = G.z0 + j * G.step;
    const e = puddleE(x, z);
    if (e >= 1.0 && e < 1.5) {
      const k = j * G.nx + i;
      G.data[k] = Math.max(G.data[k], PUDDLE.level + 0.04 + smoothstep(1.0, 1.15, e) * 0.04);
    }
  }
}

/** fast ground height (bilinear from the 0.5 m grid of the sheet that owns (x, z); off the ground, the nearest sheet's) */
export function height(x, z) {
  const sh = sheetAt(x, z);
  if (sh) return gridAtG(GRIDS[sh], x, z);
  // off the ground: the heart's grid as before near the main sheet, else the nearest lobe's
  const me = mainEdge(x, z);
  let best = 'main', be = me > -8 ? 0 : me;
  if (be < 0) for (const k of ['glowcap', 'dell']) {
    const e = LOBES[k].edge(x, z);
    if (e > be) { be = e; best = LOBES[k].sheet; }
  }
  return gridAtG(GRIDS[best], x, z);
}
/** a given sheet's ground at (x, z), whoever owns it (for drawing a ledge's ground on under the heart's rim) */
export function sheetHeight(sheet, x, z) {
  const g = GRIDS[sheet];
  const fx = (x - g.x0) / g.step, fz = (z - g.z0) / g.step;
  if (fx < 0 || fz < 0 || fx > g.nx - 1 || fz > g.nz - 1) return SHEET_RAW[sheet](x, z);
  return gridAtG(g, x, z);
}
/** ground normal [x, y, z] */
export function normalAt(x, z, e = 0.5) {
  const hx = height(x + e, z) - height(x - e, z);
  const hz = height(x, z + e) - height(x, z - e);
  const n = [-hx, 2 * e, -hz];
  const l = Math.hypot(n[0], n[1], n[2]);
  return [n[0] / l, n[1] / l, n[2] / l];
}
/** slope in degrees */
export function slopeAt(x, z) {
  return (Math.acos(normalAt(x, z)[1]) * 180) / PI;
}

// ---- the wall stairs: roots growing down the heart's soil wall, in treads (each flight a walk line and its heights) ----
/** a point `off` metres out from the heart's rim at angle a (degrees round CENTRE) */
function offRim(aDeg, off) {
  const a = aDeg * D2R;
  const [x, z] = rimPoint(a);
  return [x + Math.cos(a) * off, z + Math.sin(a) * off];
}
/** a point `inset` metres inside the heart's rim */
const inRim = (aDeg, inset) => offRim(aDeg, -inset);
/** a point `off` metres out from a piece's rim at angle a (degrees round its centre) */
function offRimP(P, aDeg, off) {
  const a = aDeg * D2R;
  const [x, z] = P.rimPoint(a);
  return [x + Math.cos(a) * off, z + Math.sin(a) * off];
}
const RISE_MAX = 0.3;
/**
 * a flight: { pts [[x, z], ...] (its walk line), y0 (at the start), y1 (at the end), hw }. Treads: the rise is at most
 * 0.3 m, tread k centred k runs along. Returns the flight with `len`, `n`, `heightAt(x, z)` (null off it) and `line`
 * ([x, z, y] every half metre, the treads' heights).
 */
function flight(f) {
  f.len = polylineLength(f.pts);
  f.n = Math.max(1, Math.ceil(Math.abs(f.y1 - f.y0) / RISE_MAX - 1e-6));
  f.run = f.len / f.n;
  f.yAt = (s) => (f.y0 === f.y1 ? f.y0 : lerp(f.y0, f.y1, clamp(Math.floor(s / f.run + 0.5) / f.n)));
  /** the tread's height and how far (x, z) is from the walk line (past an end: from the end point), or null */
  f.hitAt = (x, z) => {
    const q = nearestOnPolyline(f.pts, x, z);
    if (q.d > f.hw) return null;
    if ((q.s <= 0 && q.t <= 0 && q.i === 0) || q.s >= f.len - 1e-6) {
      // past the ends: only within the walk width round the end point (a square end)
      const e = q.s <= 0 ? f.pts[0] : f.pts[f.pts.length - 1];
      if (Math.hypot(x - e[0], z - e[1]) > f.hw) return null;
    }
    return { y: f.yAt(q.s), d: q.d };
  };
  f.heightAt = (x, z) => f.hitAt(x, z)?.y ?? null;
  f.line = resample(f.pts, 0.5).map(([x, z]) => [x, z, f.yAt(nearestOnPolyline(f.pts, x, z).s)]);
  return f;
}
const arcPts = (a0, a1, off, step = 1) => {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step));
  const out = [];
  for (let k = 0; k <= n; k++) out.push(offRim(lerp(a0, a1, k / n), off));
  return out;
};

/**
 * The stair down the heart's wall (DESIGN 13): the Glowcap root stair from the hamlet's south rim down 12 m to the
 * hollow's floor (two flights and a landing, a switchback on the cliff facing the camera). STAIRS.glowcap: { top (on
 * the heart's moss), foot (on the shelf), flights: [flight, ...], heightAt(x, z) }.
 */
export const STAIRS = (() => {
  const make = (name, area, flights, top, foot) => {
    const F = flights.map(flight);
    return {
      name, area, top, foot, flights: F, hw: F[0].hw,
      // where two flights meet (a turn), the one whose walk line is nearer wins (no lip where one runs past its end)
      heightAt(x, z) {
        let best = null, bd = Infinity;
        for (const f of F) {
          const h = f.hitAt(x, z);
          if (h !== null && h.d < bd - 0.05) { bd = h.d; best = h.y; }
        }
        return best;
      },
      line: F.flatMap((f) => f.line),
    };
  };
  // glowcap: top at the rim at 82 degrees, F1 east down to 66, a landing out from the wall, F2 back west to 81
  const gTop = inRim(83.2, 2.0), gOut = offRim(81.8, 1.5), gTurn = offRim(79.8, 1.5);
  const yTop = height(gTop[0], gTop[1]);
  const g1 = arcPts(79.8, 63.4, 1.5), gl = [offRim(63.0, 1.5), offRim(62.6, 2.6), offRim(63.0, 3.7)], g2 = arcPts(63.4, 82.0, 3.7);
  const gFoot = offRim(83.4, 3.9);
  const yFoot = sheetHeight('glow', gFoot[0], gFoot[1]);
  const glow = make('glowcap-stair', 'glowcap', [
    { pts: [gTop, gOut, gTurn], y0: yTop, y1: yTop, hw: 1.0 },
    { pts: [gTurn, ...g1], y0: yTop, y1: -6, hw: 1.0 },
    { pts: gl, y0: -6, y1: -6, hw: 1.25 },
    { pts: [...g2, gFoot], y0: -6, y1: Math.max(yFoot, -12.6), hw: 1.0 },
  ], { x: gTop[0], z: gTop[1], y: yTop }, { x: gFoot[0], z: gFoot[1], y: yFoot });
  // (Nov 30) Leafdown Dell: from the east land's south rim at 100 degrees (round its centre), one flight east down its
  // soil cliff to the dell's top terrace (-8)
  const E = LOBES.hollowLog;
  const dTop = offRimP(E, 101.5, -2.0), dOut = offRimP(E, 100, 1.5), dTurn = offRimP(E, 97.6, 1.5);
  const ydTop = height(dTop[0], dTop[1]);
  const d1 = [];
  for (let a = 97.6; a >= 76.4 - 1e-6; a -= 1.2) d1.push(offRimP(E, a, 1.5));
  const dFoot = offRimP(E, 75.2, 3.2);
  const ydFoot = sheetHeight('glow', dFoot[0], dFoot[1]);
  const dell = make('dell-stair', 'dell', [
    { pts: [dTop, dOut, dTurn], y0: ydTop, y1: ydTop, hw: 1.0 },
    { pts: [dTurn, ...d1, dFoot], y0: ydTop, y1: ydFoot, hw: 1.0 },
  ], { x: dTop[0], z: dTop[1], y: ydTop }, { x: dFoot[0], z: dFoot[1], y: ydFoot });
  return { glowcap: glow, dell };
})();

// the new trails' open ends meet the stairs
{
  const P = Object.fromEntries(NEW_PATHS.map((p) => [p.name, p]));
  const away = (st, k) => {
    // a point k metres on from the stair's foot, away from the wall (radially out from the heart's centre)
    const dx = st.foot.x - CENTRE.x, dz = st.foot.z - CENTRE.z, l = Math.hypot(dx, dz);
    return [st.foot.x + (dx / l) * k, st.foot.z + (dz / l) * k];
  };
  P['hamlet-glowcap'].pts[4] = [STAIRS.glowcap.top.x, STAIRS.glowcap.top.z];
  P['glowcap-cave'].pts[0] = away(STAIRS.glowcap, 0.6);
  P['east-dell'].pts[3] = [STAIRS.dell.top.x, STAIRS.dell.top.z];
  {
    // a metre on from the dell stair's foot, along the dell
    const f = STAIRS.dell.foot;
    P['dell-glowcap'].pts[0] = [f.x + DELL.dir.x * 1.2, f.z + DELL.dir.z * 1.2];
  }
}

// grade the new trails into their sheets' grids (as the heart's: the centre smoothed over 7 m, the ends pinned to the
// ground, the ground across levelled to it; a trail with heights is graded to them as they are)
function gradePath(p) {
  const g = GRIDS[p.sheet];
  const gy = (x, z) => gridAtG(g, x, z);
  let sm;
  if (p.graded) sm = resampleY(p.pts, 0.5);
  else {
    const raw = resample(p.pts, 0.5).map(([x, z]) => [x, z, gy(x, z)]);
    sm = raw.map((r, k) => {
      let s = 0, c = 0;
      for (let q = -7; q <= 7; q++) {
        s += raw[clamp(k + q, 0, raw.length - 1)][2];
        c++;
      }
      const pin = Math.min(1, k / 6, (raw.length - 1 - k) / 6);
      return [r[0], r[1], lerp(r[2], s / c, pin)];
    });
  }
  p.line = sm;
  p.lineStep = polylineLength(sm) / (sm.length - 1);
  const reach = p.w + (p.graded ? 1.2 : 1.6);
  // (Dec 7) a wider tread on one side within a disc (p.shoulder { x, z, r, add, side }): where a trail is cut along a
  // steep face, the cut is taken back `add` metres so a hero who strays off the line is not stopped by the bank
  const sh = p.shoulder;
  const out = reach + (sh ? sh.add : 0);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of sm) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const i0 = clamp(Math.floor((x0 - out - g.x0) / g.step), 0, g.nx - 1), i1 = clamp(Math.ceil((x1 + out - g.x0) / g.step), 0, g.nx - 1);
  const j0 = clamp(Math.floor((z0 - out - g.z0) / g.step), 0, g.nz - 1), j1 = clamp(Math.ceil((z1 + out - g.z0) / g.step), 0, g.nz - 1);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const x = g.x0 + i * g.step, z = g.z0 + j * g.step;
      const q = nearestOnPolyline(sm, x, z);
      if (q.d > out) continue;
      const a = sm[q.i], b = sm[q.i + 1];
      let wide = 0;
      if (sh && Math.sign((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) === sh.side) wide = sh.add * (1 - smoothstep(sh.r * 0.5, sh.r, Math.hypot(x - sh.x, z - sh.z)));
      if (q.d > reach + wide) continue;
      const y = lerp(a[2], b[2], q.t);
      const w = 1 - smoothstep(p.w + wide, reach + wide, q.d);
      const k = j * g.nx + i;
      if (p.sheet === 'main' && (puddleE(x, z) < 1.02 || riftAt(x, z).cut > 0.05 || ravineAt(x, z).cut > 0.05)) continue;
      if (p.sheet === 'glow' && caveCut(x, z) > 0.05) continue;
      if (g.data[k] < -30) continue;
      // (Dec 7) the lair's arena keeps its own floor: the cave trail's levelled shoulder ran in over its south-west rim
      // as a bank too steep to stand on
      // (the trail's own tread stays levelled)
      const wa = p.sheet === 'glow' ? Math.max(smoothstep(LAIR_ARENA.r + 0.6, LAIR_ARENA.r + 1.6, Math.hypot(x - LAIR_ARENA.x, z - LAIR_ARENA.z)), 1 - smoothstep(p.w + 0.3, p.w + 0.9, q.d)) : 1;
      // a graded trail cut into a slope: the ground beside it stands at most 1.6 m per metre over or under it
      g.data[k] = lerp(g.data[k], y, w * wa);
    }
  }
}
// (Dec 7) the trails with set heights are graded last, so a trail ending beside one (east-mossrock at Mossrock's foot)
// no longer pulls its graded line down into a step
for (const p of [...NEW_PATHS.filter((p) => !p.graded), ...NEW_PATHS.filter((p) => p.graded)]) gradePath(p);
for (const p of NEW_PATHS) PATHS.push(p);

// ---- the log and the branches onto it: walking surfaces over the ground ----

// the log's axis heights: its belly sunk into the cradle at each end
LOG.ya = CRADLE_A - LOG.sink + LOG.R;
LOG.yb = LOG_GROUND_B - LOG.sink + LOG.R;
LOG.axisAt = (t) => lerp(LOG.ya, LOG.yb, clamp(t));
LOG.floorAt = (t) => LOG.axisAt(t) - LOG.R + LOG.sink + LOG.floorUp;
/** the log's mossy top (its crown) at (x, z), or null */
LOG.topAt = (x, z) => {
  const q = logLocal(x, z);
  if (q.s < 0 || q.s > LOG.len || Math.abs(q.lat) > LOG.topHw) return null;
  return LOG.axisAt(q.t) + Math.sqrt(LOG.R * LOG.R - q.lat * q.lat) + 0.05;
};
/** the tunnel's floor inside the log at (x, z), or null */
LOG.tunnelAt = (x, z) => {
  const q = logLocal(x, z);
  if (q.s < -0.1 || q.s > LOG.len + 0.1 || Math.abs(q.lat) > LOG.floorHw) return null;
  return LOG.floorAt(q.t);
};
LOG.local = logLocal;
LOG.mouthW = { x: LOG_MOUTH_W[0], z: LOG_MOUTH_W[1] };
LOG.mouthE = { x: LOG_MOUTH_E[0], z: LOG_MOUTH_E[1] };
/** colliders: the log's two flanks where it lies on the ground (walls inside the tunnel and outside it), with `top` */
LOG.colliders = (() => {
  const out = [];
  const ry = Math.atan2(LOG.dir.z, LOG.dir.x); // world.move's box: local x along ry
  for (const [s0, s1] of [[0, 9.5], [18, LOG.len]]) {
    const sm = (s0 + s1) / 2;
    for (const side of [-1, 1]) {
      const lat = side * (LOG.floorHw + 0.3 + 1.35);
      const x = LOG.a.x + LOG.dir.x * sm - LOG.dir.z * lat, z = LOG.a.z + LOG.dir.z * sm + LOG.dir.x * lat;
      out.push({ x, z, hw: (s1 - s0) / 2, hd: 1.35, ry: -ry, top: LOG.axisAt(sm / LOG.len) + 1.5, kind: 'log' });
    }
  }
  return out;
})();

/**
 * The branches that lean from the moss onto the log's ends, over its mouths: the ways up onto its top. Each a straight
 * beam { a (the foot on the moss), b (on the log's crown), r, hw, heightAt(x, z) }.
 */
function beam(a, b, r, hw, name, area, ext = 1.6) {
  // it climbs from its foot to the log's crown at its end, then lies on along the crown `ext` metres, level
  const l = Math.hypot(b.x - a.x, b.z - a.z);
  const c = { x: b.x + ((b.x - a.x) / l) * ext, z: b.z + ((b.z - a.z) / l) * ext };
  const tb = l / (l + ext);
  const B = {
    name, area, a, b, c, r, hw,
    heightAt(x, z) {
      const q = nearestOnPolyline([[a.x, a.z], [c.x, c.z]], x, z);
      if (q.d > hw || (q.t <= 0 && Math.hypot(x - a.x, z - a.z) > 0.4)) return null;
      if (q.t >= 1) return null;
      return (q.t < tb ? lerp(a.y, b.y, q.t / tb) : b.y) - 0.08 * (q.d / hw) ** 2;
    },
  };
  B.line = resample([[a.x, a.z], [b.x, b.z]], 0.5).map(([x, z]) => {
    const q = nearestOnPolyline([[a.x, a.z], [b.x, b.z]], x, z);
    return [x, z, lerp(a.y, b.y, q.t)];
  });
  return B;
}
export const BEAMS = (() => {
  const onTop = (s) => {
    const x = LOG.a.x + LOG.dir.x * s, z = LOG.a.z + LOG.dir.z * s;
    return { x, z, y: LOG.axisAt(s / LOG.len) + LOG.R + 0.04 };
  };
  const w = onTop(0), e = onTop(LOG.len);
  return [
    beam({ x: BEAM_FOOT_W[0], z: BEAM_FOOT_W[1], y: height(BEAM_FOOT_W[0], BEAM_FOOT_W[1]) + 0.04 }, w, 1.0, 0.95, 'log-beam-w', 'hollowLog'),
    beam({ x: BEAM_FOOT_E[0], z: BEAM_FOOT_E[1], y: height(BEAM_FOOT_E[0], BEAM_FOOT_E[1]) + 0.04 }, e, 1.0, 0.95, 'log-beam-e', 'hollowLog'),
  ];
})();

/** the cave's roof (the hood's top over the notch, the bank's moss): a walking surface; null off it */
export function caveRoofAt(x, z) {
  if (caveCut(x, z) < 0.02) return null;
  // (Dec 7, terrain fixer) only behind the soil face over the mouth, where the drawn lid is (terrain-joins.js: from
  // 0.4 m in): before, the lid reached out over the mouth and down the face to y -7.6 over the floor in front of it
  if (caveLocal(x, z).s > -0.6) return null;
  const y = glowBankAt(x, z);
  // only where it stands over the cave's ceiling (at the mouth the notch opens out through the cliff's foot)
  return y > CAVE.floorY + CAVE.h + 0.4 ? y : null;
}


// =============================================================================================
// the expansion's exports for the area builders (DESIGN 13; docs/tinywood/plan.md "Expansion")

/** a point along the log: s metres from its west end, lat to its south */
const atLog = (s, lat = 0, y = null) => {
  const x = LOG.a.x + LOG.dir.x * s - LOG.dir.z * lat, z = LOG.a.z + LOG.dir.z * s + LOG.dir.x * lat;
  return { x: +x.toFixed(2), z: +z.toFixed(2), y: y ?? +height(x, z).toFixed(2) };
};
/** a point along Mossrock's spine: s metres up it, lat to its right (south-east side +) */
const atSpine = (s, lat = 0) => {
  const q = resample(MOSSROCK.spine, 0.5);
  const k = clamp(Math.round(s / (MOSSROCK.len / (q.length - 1))), 0, q.length - 2);
  const [x0, z0] = q[k], [x1, z1] = q[k + 1];
  const l = Math.hypot(x1 - x0, z1 - z0) || 1;
  const x = x0 - ((z1 - z0) / l) * lat, z = z0 + ((x1 - x0) / l) * lat;
  return { x: +x.toFixed(2), z: +z.toFixed(2), y: +height(x, z).toFixed(2) };
};
const at = (x, z, extra = {}) => ({ x, z, y: +height(x, z).toFixed(2), ...extra });
const floorAt = (s) => +LOG.floorAt(s / LOG.len).toFixed(2);

/**
 * The new places (in SITES too): each { x, z, y (its ground or perch), area, r?, kind? }. `home` marks a suggested
 * character home, `egg` a suggested egg spot, `look` a lookout; the area builders may move them or add more.
 */
export const AREA_SITES = {
  // ---- the Hollow Log (the log over the ravine, and the east land beyond) ----
  hollowLog: { ...at(LOBES.hollowLog.focus.x, LOBES.hollowLog.focus.z), r: 24, name: LOBES.hollowLog.name },
  logMouthW: { x: LOG_MOUTH_W[0], z: LOG_MOUTH_W[1], y: floorAt(0), kind: 'join' },
  logMouthE: { x: LOG_MOUTH_E[0], z: LOG_MOUTH_E[1], y: floorAt(LOG.len), kind: 'join' },
  logMid: { ...atLog(LOG.len * 0.45, 0, floorAt(LOG.len * 0.45)), kind: 'tunnel' }, // inside, over the ravine
  logTop: { ...atLog(LOG.len * 0.45, 0, +(LOG.axisAt(0.45) + LOG.R).toFixed(2)), kind: 'top' },
  logWoodlice: { ...atLog(LOG.len - 7, 0, floorAt(LOG.len - 7)), home: 'woodlice' }, // a family of woodlice in the tunnel
  logGlow: { ...atLog(LOG.len * 0.62, 0, floorAt(LOG.len * 0.62)), kind: 'tunnel' }, // glowing fungus on the tunnel's walls at night
  stagBeetle: { ...at(84.4, -20.2), home: 'stagBeetle', ry: ryToward(-1, 0.3) }, // the knight who guards the log's east end
  rottenStump: { ...at(SITES_X.rottenStump.x, SITES_X.rottenStump.z), r: SITES_X.rottenStump.r, kind: 'stump' }, // full of mushrooms (a flat pad)
  bracken: { ...at(88, -38), r: 10, kind: 'zone' },
  ravineView: { ...at(48.6, -22.4), look: true }, // the meadow's lip over the ravine
  logEggA: { ...atLog(LOG.len * 0.38, 0.4, floorAt(LOG.len * 0.38)), egg: true }, // in the tunnel over the ravine
  logEggB: { ...at(SITES_X.rottenStump.x + 2.2, SITES_X.rottenStump.z + 3.0), egg: true }, // at the rotting stump's foot
  // ---- Mossrock ----
  mossrock: { ...at(LOBES.mossrock.focus.x, LOBES.mossrock.focus.z), r: 24, name: LOBES.mossrock.name },
  mrNeck: { ...at(MOSS_NECK[0], MOSS_NECK[1]), kind: 'join' },
  mrTop: { ...atSpine(MOSSROCK.len - 3), look: true }, // the flat top (28), the lookout
  mrLizard: { ...atSpine(MOSSROCK.len - 5.5, 1.4), home: 'lizard' }, // the sunbathing lizard on the warm top
  mrCrack: { ...atSpine(MOSSROCK.len * 0.46, 6.6), kind: 'crack' }, // a crack with ferns, on the south-east flank's ledge
  mrHawkMoth: { ...atSpine(MOSSROCK.len * 0.7, -4.0), home: 'hawkMoth' }, // where the hawk moth comes at dusk (a ledge)
  mrLedge: { ...atSpine(MOSSROCK.len * 0.3, 3.8), kind: 'ledge' },
  mrEggA: { ...atSpine(MOSSROCK.len * 0.58, 6.8), egg: true }, // on the second ledge
  mrEggB: { ...at(70, -60), egg: true }, // at the boulder's foot in the moss
  // ---- Glowcap Hollow ----
  glowcap: { ...at(LOBES.glowcap.focus.x, LOBES.glowcap.focus.z), r: 26, name: LOBES.glowcap.name },
  gcStairFoot: { ...STAIRS.glowcap.foot, kind: 'join' },
  caveMouth: { x: CAVE.mouth.x, z: CAVE.mouth.z, y: CAVE.floorY, ry: ryToward(CAVE.dir[0], CAVE.dir[1]), kind: 'cave' },
  caveInside: { x: CAVE.mouth.x - CAVE.dir[0] * 3.2, z: CAVE.mouth.z - CAVE.dir[1] * 3.2, y: CAVE.floorY, kind: 'cave' },
  cavePool: { ...CAVE.pool, y: CAVE.pool.level, kind: 'water' }, // the underground pool
  gcMole: { x: CAVE.back.x + CAVE.dir[0] * 1.2 - CAVE.dir[1] * 1.0, z: CAVE.back.z + CAVE.dir[1] * 1.2 + CAVE.dir[0] * 1.0, y: CAVE.floorY, home: 'mole' }, // the mole's corner at the back
  gcGlowRing: { ...at(22.0, 78.0), r: 3.2, kind: 'ring' }, // a ring of glowing mushrooms on the floor
  gcBankTop: { ...at(GLOWCAP.bank.x - 2, GLOWCAP.bank.z - 2), kind: 'bank' }, // the mossy bank's top (over the cave)
  gcEggA: { x: CAVE.back.x + CAVE.dir[0] * 0.8 + CAVE.dir[1] * 1.5, z: CAVE.back.z + CAVE.dir[1] * 0.8 - CAVE.dir[0] * 1.5, y: CAVE.floorY, egg: true }, // in the cave
  gcEggB: { ...at(30.0, 86.0), egg: true }, // under the shelf's south rim
  // ---- Leafdown Dell (Nov 30) ----
  dell: { ...at(LOBES.dell.focus.x, LOBES.dell.focus.z), r: 24, name: LOBES.dell.name },
  ldStairTop: { ...STAIRS.dell.top, kind: 'join' },
  ldStairFoot: { ...STAIRS.dell.foot, kind: 'join' },
  ldLeafBank: { ...at(DELL.bank.x, DELL.bank.z), r: DELL.bank.r, kind: 'bank' }, // the old leaf-litter bank's top
  ldHedgehog: { ...at(...dellPt(0.35, -0.9)), home: 'hedgehog', ry: ryToward(DELL.dir.z, -DELL.dir.x) }, // her sleeping hollow at the bank's south-east foot, facing the trail
  ldLookout: { ...at(...(() => { const a = 52 * D2R, r = LOBES.dell.rimR(a) - 3.2; return [LOBES.dell.x + Math.cos(a) * r, LOBES.dell.z + Math.sin(a) * r]; })()), look: true }, // over the cloud gap, south-east
  ldTerraceTop: { ...at(...dellPt(0.12, 3.4)), kind: 'terrace' }, // the top terrace (-8) under the east land's cliff
  ldEggA: { ...at(...dellPt(0.33, -6.6)), egg: true }, // on the leaf-litter bank's top
  ldEggB: { ...at(...dellPt(0.6, 7.4)), egg: true }, // in a leaf drift on the third terrace, towards the cloud side
  ldEggC: { ...at(...dellPt(0.06, 5.0)), egg: true }, // in the roots under the east land's cliff, by the stair's foot
};
for (const [k, s] of Object.entries(AREA_SITES)) {
  s.area = s.area || (k.startsWith('ld') || k === 'dell' ? 'dell' : k.startsWith('log') || k === 'stagBeetle' || k === 'rottenStump' || k === 'bracken' || k === 'hollowLog' || k === 'ravineView' ? 'hollowLog' : k.startsWith('mr') || k === 'mossrock' ? 'mossrock' : 'glowcap');
}
Object.assign(SITES, AREA_SITES);

/**
 * The three new areas: { id, name, x, z (a point on its ground), r (about), y0, y1 (its walking height range), sheet,
 * edge(x, z), rimR(a), rimPolygon(n), sites: [names] }
 */
export const AREAS = [
  ['hollowLog', -8.5, +(LOG.ya + LOG.R).toFixed(1)], ['mossrock', 1.0, 28], ['glowcap', GLOWCAP.floor, GLOWCAP.bank.top], ['dell', GLOWCAP.floor, -2.5],
].map(([id, y0, y1]) => {
  const P = LOBES[id];
  return {
    id, name: P.name, x: P.focus.x, z: P.focus.z, cx: P.x, cz: P.z, r: Math.round(P.rmax - 3), y0, y1, sheet: P.sheet,
    edge: P.edge, rimR: P.rimR, rimPolygon: P.rimPolygon,
    sites: Object.keys(AREA_SITES).filter((k) => AREA_SITES[k].area === id),
  };
});

/**
 * The joins and structures over the ground (index.js registers each as a walking surface with its kind): { id, name,
 * area, kind, hw, line ([x, z, y] walk line) or lines, heightAt(x, z) }.
 */
export const STRUCTURES = [
  { id: 'logTop', name: 'log-top', area: 'hollowLog', kind: 'moss', hw: LOG.topHw, line: [[LOG.a.x, LOG.a.z, LOG.ya + LOG.R], [LOG.b.x, LOG.b.z, LOG.yb + LOG.R]], heightAt: LOG.topAt, colour: '#8E5A2E' },
  { id: 'logTunnel', name: 'log-tunnel', area: 'hollowLog', kind: 'wood', hw: LOG.floorHw, line: [[LOG.a.x, LOG.a.z, LOG.floorAt(0)], [LOG.b.x, LOG.b.z, LOG.floorAt(1)]], heightAt: LOG.tunnelAt, colour: '#5E3A1E' },
  ...BEAMS.map((B) => ({ id: B.name, name: B.name, area: 'hollowLog', kind: 'wood', hw: B.hw, line: B.line, heightAt: B.heightAt, colour: '#B07A40' })),
  { id: 'glowcapStair', name: STAIRS.glowcap.name, area: 'glowcap', kind: 'wood', hw: 1.0, lines: STAIRS.glowcap.flights.map((f) => f.line), heightAt: STAIRS.glowcap.heightAt, colour: '#C9A0FF' },
  { id: 'dellStair', name: STAIRS.dell.name, area: 'dell', kind: 'wood', hw: 1.0, lines: STAIRS.dell.flights.map((f) => f.line), heightAt: STAIRS.dell.heightAt, colour: '#C9A0FF' },
  { id: 'caveRoof', name: 'cave-roof', area: 'glowcap', kind: 'moss', hw: CAVE.hw, line: null, heightAt: caveRoofAt, colour: '#6E2BF0' },
];

// ---- the area walk-test routes ----
{
  const P = Object.fromEntries(NEW_PATHS.map((p) => [p.name, p]));
  const xz = (pts) => pts.map((p) => [p[0], p[1]]);
  // (a trail's walk starts on the ground: two of them start under the branches over the log's mouths)
  for (const p of NEW_PATHS) ROUTES.push({ name: p.name, pts: xz(p.pts), ground: true });
  ROUTES.push(
    // onto the log by its west branch, along its top over the ravine, down its east branch
    { name: 'log-top', pts: [[26.7, -14.2], [BEAM_FOOT_W[0] - 0.6, BEAM_FOOT_W[1]], [BEAM_FOOT_W[0], BEAM_FOOT_W[1]], [BEAMS[0].b.x, BEAMS[0].b.z], ...[8, LOG.len / 2, LOG.len - 8].map((s) => { const p = atLog(s); return [p.x, p.z]; }), [BEAMS[1].b.x, BEAMS[1].b.z], [BEAM_FOOT_E[0], BEAM_FOOT_E[1]], BEAM_PAST_E] },
    // through the tunnel, mouth to mouth
    { name: 'log-tunnel', pts: [[37.2, -8.8], LOG_MOUTH_W, [LOG.a.x + LOG.dir.x * 1.5, LOG.a.z + LOG.dir.z * 1.5], [LOG.b.x - LOG.dir.x * 1.5, LOG.b.z - LOG.dir.z * 1.5], LOG_MOUTH_E, [85.6, -17.6]] },
    // down the root stair from the hamlet's rim to Glowcap Hollow's floor, and into the cave
    { name: 'glowcap-stair', pts: [...xz(P['hamlet-glowcap'].pts).slice(-2), ...STAIRS.glowcap.flights.flatMap((f) => xz(f.pts)), ...xz(P['glowcap-cave'].pts).slice(0, 2)] },
    // (Nov 30) down the dell's root stair from the east land to its top terrace
    { name: 'dell-stair', ground: true, pts: [...xz(P['east-dell'].pts).slice(-2), ...STAIRS.dell.flights.flatMap((f) => xz(f.pts)), ...xz(P['dell-glowcap'].pts).slice(0, 2)] },
    // the loop: the hamlet, the meadow, through the hollow log, the east land, down Leafdown Dell, along Glowcap Hollow,
    // up its root stair to the hamlet
    { name: 'loop', ground: true, pts: [
      [14.6, 19.4], [14.0, 16.6], [12.6, 14.2], [14.0, 11.0], ...xz(PATH['hamlet-meadow'].pts), ...xz(P['meadow-log'].pts).slice(1),
      [LOG.a.x + LOG.dir.x * 1.5, LOG.a.z + LOG.dir.z * 1.5], [LOG.b.x - LOG.dir.x * 1.5, LOG.b.z - LOG.dir.z * 1.5], ...xz(P['log-east'].pts).slice(0, 2),
      ...xz(P['east-dell'].pts).slice(1), ...STAIRS.dell.flights.flatMap((f) => xz(f.pts)), ...xz(P['dell-glowcap'].pts),
      ...xz(P['glowcap-cave'].pts).slice(0, 2).reverse(), ...STAIRS.glowcap.flights.slice().reverse().flatMap((f) => xz(f.pts).reverse()), ...xz(P['hamlet-glowcap'].pts).reverse(),
    ] },
    { name: 'cave', ground: true, pts: [...xz(P['glowcap-cave'].pts).slice(-2), [CAVE.mouth.x, CAVE.mouth.z], [CAVE.mouth.x - CAVE.dir[0] * 3.5, CAVE.mouth.z - CAVE.dir[1] * 3.5], [CAVE.back.x + CAVE.dir[0] * 1.6 - CAVE.dir[1] * 1.0, CAVE.back.z + CAVE.dir[1] * 1.6 + CAVE.dir[0] * 1.0]] },
  );
}

// ---- per-area zones (0..1), for the area builders' planting ----
const onPiece = (id, x, z) => pieceAt(x, z) === LOBES[id];
const lobeAway = (x, z, a = 1.5, b = 4) => smoothstep(a, b, edgeDist(x, z));
/** the new areas' own zones: zones.<area>.<kind>(x, z) */
const areaZones = {
  dell: {
    /** drifts of giant fallen leaves: thick on the terraces' treads and against the risers' feet */
    leaves(x, z) { if (pieceAt(x, z) !== LOBES.dell) return 0; const u = dellU(x, z); let rise = 0; for (const [ue] of DELL.terraces) rise = Math.max(rise, 1 - smoothstep(0.015, 0.06, Math.abs(u - ue - 0.03))); return clamp(lobeAway(x, z, 1, 3) * (0.55 + 0.45 * fbm(x * 0.09 + 2, z * 0.09, 2, 697)) + rise * 0.3); },
    /** tangled roots: on the risers and under the east land's cliff */
    roots(x, z) { if (sheetAt(x, z) !== 'glow' || LOBES.dell.edge(x, z) < LOBES.glowcap.edge(x, z)) return 0; const u = dellU(x, z); let r = 0; for (const [ue] of DELL.terraces) r = Math.max(r, 1 - smoothstep(0.01, 0.04, Math.abs(u - ue))); return clamp(Math.max(r, 1 - smoothstep(0.5, 5, -LOBES.hollowLog.edge(x, z)))); },
    /** the old leaf-litter bank */
    bank(x, z) { const B = DELL.bank; const dx = x - B.x, dz = z - B.z; const d = Math.hypot((dx * DELL.dir.x + dz * DELL.dir.z) / 1.6, dx * -DELL.dir.z + dz * DELL.dir.x); return clamp(1 - smoothstep(B.r * 0.7, B.r * 1.1, d)); },
  },
  hollowLog: {
    /** bracken fronds on the east land's north half */
    bracken(x, z) { const B = AREA_SITES.bracken; return onPiece('hollowLog', x, z) ? clamp(lobeAway(x, z, 2, 5) * (1 - smoothstep(B.r * 0.6, B.r * 1.4, Math.hypot(x - B.x, z - B.z))) * smoothstep(0.35, 0.55, fbm(x * 0.09, z * 0.09, 2, 675))) : 0; },
    /** mushrooms round the rotting stump */
    mushrooms(x, z) { const S = AREA_SITES.rottenStump; const d = Math.hypot(x - S.x, z - S.z); return clamp((1 - smoothstep(S.r + 0.5, S.r + 6, d)) * smoothstep(S.r - 0.2, S.r + 0.6, d)); },
    /** leaf litter in the east land's open moss */
    litter(x, z) { return onPiece('hollowLog', x, z) ? clamp(lobeAway(x, z) * smoothstep(0.45, 0.65, fbm(x * 0.11 + 3, z * 0.11, 2, 677))) : 0; },
    /** roots and ferns hanging on the ravine's walls */
    ravine(x, z) { const r = ravineAt(x, z); return r.hw > 0.5 ? clamp((1 - smoothstep(r.hw - 0.5, r.hw + 1.4, r.d)) * smoothstep(r.hw * 0.3, r.hw * 0.75, r.d)) : 0; },
  },
  mossrock: {
    /** cushion moss on the ledges, the top and the rise */
    cushion(x, z) { return onPiece('mossrock', x, z) ? clamp(smoothstep(30, 18, slopeAt(x, z))) : 0; },
    /** lichen on the rock faces */
    lichen(x, z) { return onPiece('mossrock', x, z) ? clamp(smoothstep(34, 50, slopeAt(x, z))) : 0; },
    /** ferns in the crack and round the boulder's foot */
    fern(x, z) { const C = AREA_SITES.mrCrack; const q = nearestOnPolyline(MOSSROCK.spine, x, z); return clamp(Math.max(1 - smoothstep(1.5, 3.5, Math.hypot(x - C.x, z - C.z)), onPiece('mossrock', x, z) ? (1 - smoothstep(12, 16, q.d)) * smoothstep(10.2, 11.5, q.d) * 0.7 : 0)); },
  },
  glowcap: {
    /** glowing mushrooms: round the cave's mouth and inside it, the shade under the heart's cliff, the ring */
    glow(x, z) { if (sheetAt(x, z) !== 'glow') return 0; const d = Math.hypot(x - CAVE.mouth.x, z - CAVE.mouth.z); return clamp(lobeAway(x, z, 0.5, 2) * Math.max(1 - smoothstep(4, 9, d), caveCut(x, z), (1 - smoothstep(1, 7, -heartEdge(x, z))) * 0.6, 1 - smoothstep(2, 5, Math.hypot(x - AREA_SITES.gcGlowRing.x, z - AREA_SITES.gcGlowRing.z)))); },
    /** hanging roots: under the heart's cliff and in the cave */
    roots(x, z) { return sheetAt(x, z) === 'glow' ? clamp(Math.max(1 - smoothstep(0.5, 4, -heartEdge(x, z)), caveCut(x, z))) : 0; },
    /** moss on the bank and the floor */
    moss(x, z) { return sheetAt(x, z) === 'glow' ? clamp(lobeAway(x, z) * (1 - caveCut(x, z)) * smoothstep(42, 28, slopeAt(x, z))) : 0; },
  },
};

/** the ground's kind on the new areas (the plan's surfaceAt calls it there) */
function lobeSurfaceAt(sheet, x, z) {
  const p = pathAt(x, z);
  if (p.d < p.w) return 'soil';
  const sl = slopeAt(x, z);
  if (sheet === 'moss') return sl > 38 ? 'stone' : 'moss';
  if (sheet === 'glow') return caveCut(x, z) > 0.3 || sl > 40 ? 'soil' : 'moss';
  if (sheet === 'dell') return sl > 40 ? 'soil' : areaZones.dell.leaves(x, z) > 0.5 ? 'leaf' : 'moss';
  if (sheet === 'east') return ravineAt(x, z).cut > 0.1 || sl > 40 ? 'soil' : areaZones.hollowLog.litter(x, z) > 0.6 ? 'leaf' : 'moss';
  return 'moss';
}

/** the expansion's reserved ground (the log and its branches, the ravine, the stair, the cave, the rotting stump) */
function reservedAreas(x, z, m) {
  if (x > 20 && x < 110) {
    const q = logLocal(x, z);
    if (q.s > -2.5 - m && q.s < LOG.len + 2.5 + m && Math.abs(q.lat) < LOG.R + 1.2 + m) return true;
    for (const B of BEAMS) if (nearestOnPolyline([[B.a.x, B.a.z], [B.b.x, B.b.z]], x, z).d < B.r + 0.6 + m) return true;
    const r = ravineAt(x, z);
    if (r.hw > 0.05 && r.d < r.hw + 1.4 + m) return true;
  }
  for (const S of [STAIRS.glowcap, STAIRS.dell]) {
    if (Math.hypot(x - S.top.x, z - S.top.z) < 40) for (const f of S.flights) if (nearestOnPolyline(f.pts, x, z).d < f.hw + 0.5 + m) return true;
  }
  if (Math.hypot(x - AREA_SITES.ldHedgehog.x, z - AREA_SITES.ldHedgehog.z) < 1.6 + m) return true;
  if (x > -25 && x < 10 && z > 55 && z < 90) {
    if (caveCut(x, z) > 0.02) return true;
    const c = caveLocal(x, z);
    if (c.s > -CAVE.len - 1.5 && c.s < 2.8 + m && Math.abs(c.t) < CAVE.hw + 1.4 + m) return true;
  }
  const S = AREA_SITES.rottenStump;
  if (Math.hypot(x - S.x, z - S.z) < S.r + 0.6 + m) return true;
  return false;
}

// the bridge's deck heights: the twig rests in the bank at each end, its top BRIDGE_SEAT over the bank's moss
// (polish 2) the ground at each end carries the heap (BRIDGE_HEAP.h over the bank): the deck is BRIDGE_SEAT over the bank
BRIDGE.ya = height(BRIDGE.a.x, BRIDGE.a.z) - bridgeHeap(BRIDGE.a.x, BRIDGE.a.z) + BRIDGE_SEAT;
BRIDGE.yb = height(BRIDGE.b.x, BRIDGE.b.z) - bridgeHeap(BRIDGE.b.x, BRIDGE.b.z) + BRIDGE_SEAT;
BRIDGE.seat = BRIDGE_SEAT;
BRIDGE.heap = BRIDGE_HEAP;
// the dandelions' ground
for (const D of DANDELIONS) D.y = D.on === 'stump' ? STUMP.top : D.on === 'pinecone' ? height(D.x, D.z) + SITES.pinecone.r * 1.75 : D.on === 'toadRock' ? PUDDLE.level + SITES.toadRock.h : height(D.x, D.z); // pine cone and pebble tops: their owners give the exact perch (props, water)

// ---- the trails' spatial index: pathAt looks only at the segments that can be nearest anywhere in (x, z)'s cell ----
// (every cell lists each segment whose distance from the cell's middle, less its trail's half width, is within the
// nearest one's plus the cell's diagonal and a margin, so the nearest trail of any point in the cell is in its list)
// (expansion) over the whole world: cells off the ground stay empty (pathAt then looks at every trail)
const PIDX = { c: 4, x0: -124, z0: -124, n: 64, cells: null };
{
  PIDX.cells = Array.from({ length: PIDX.n * PIDX.n }, () => []);
  const segs = [];
  PATHS.forEach((p, pi) => {
    for (let i = 0; i < p.line.length - 1; i++) segs.push([pi, i, p.line[i][0], p.line[i][1], p.line[i + 1][0], p.line[i + 1][1], p.w]);
  });
  const half = PIDX.c * Math.SQRT1_2;
  const ds = new Float32Array(segs.length);
  for (let gz = 0; gz < PIDX.n; gz++) {
    for (let gx = 0; gx < PIDX.n; gx++) {
      const cx = PIDX.x0 + (gx + 0.5) * PIDX.c, cz = PIDX.z0 + (gz + 0.5) * PIDX.c;
      if (edgeDist(cx, cz) < -8) continue;
      let best = Infinity;
      for (let k = 0; k < segs.length; k++) {
        const g = segs[k];
        ds[k] = segDist(g[2], g[3], g[4], g[5], cx, cz) - g[6];
        if (ds[k] < best) best = ds[k];
      }
      const lim = best + 2 * half + 0.3;
      const list = PIDX.cells[gz * PIDX.n + gx];
      for (let k = 0; k < segs.length; k++) if (ds[k] <= lim) list.push(segs[k][0], segs[k][1]);
    }
  }
}
function pathAtFull(x, z) {
  let best = null;
  for (const p of PATHS) {
    const n = nearestOnPolyline(p.line, x, z);
    if (!best || n.d - p.w < best.d - best.w) {
      const a = p.line[n.i], b = p.line[n.i + 1];
      best = { ...n, w: p.w, name: p.name, y: lerp(a[2], b[2], n.t) };
    }
  }
  return best;
}
/** (expansion) the nearest of the heart's own trails (as they were before the expansion): the heart's boulders are planned from these */
function pathAtHeart(x, z) {
  let best = null;
  for (const p of PATHS) {
    if (!p.heart) continue;
    const n = nearestOnPolyline(p.line, x, z);
    if (!best || n.d - p.w < best.d - best.w) best = { ...n, w: p.w, name: p.name };
  }
  return best;
}
/** the nearest trail: { d, w, name, s (metres along it), i, t, x, z, dx, dz, y (trail level there) } */
export function pathAt(x, z) {
  const gx = Math.floor((x - PIDX.x0) / PIDX.c), gz = Math.floor((z - PIDX.z0) / PIDX.c);
  const list = gx >= 0 && gz >= 0 && gx < PIDX.n && gz < PIDX.n ? PIDX.cells[gz * PIDX.n + gx] : null;
  if (!list || !list.length) return pathAtFull(x, z);
  let bp = -1, bi = 0, bt = 0, bd = Infinity, bk = Infinity;
  for (let k = 0; k < list.length; k += 2) {
    const p = PATHS[list[k]], i = list[k + 1];
    const a = p.line[i], b = p.line[i + 1];
    const vx = b[0] - a[0], vz = b[1] - a[1];
    const l2 = vx * vx + vz * vz || 1e-9;
    const t = clamp(((x - a[0]) * vx + (z - a[1]) * vz) / l2, 0, 1);
    const d = Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t);
    if (d - p.w < bk) { bk = d - p.w; bd = d; bp = list[k]; bi = i; bt = t; }
  }
  const p = PATHS[bp], a = p.line[bi], b = p.line[bi + 1];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
  return { d: bd, i: bi, t: bt, s: (bi + bt) * p.lineStep, x: lerp(a[0], b[0], bt), z: lerp(a[1], b[1], bt), dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, w: p.w, name: p.name, y: lerp(a[2], b[2], bt) };
}

// ---------------------------------------------------------------------------------------------
// water and ground queries

/** water surface height at (x, z) (the puddle, the cave's pool), or null if dry */
export function waterLevelAt(x, z) {
  if (puddleE(x, z) < 1.04) return PUDDLE.level;
  if (Math.hypot(x - CAVE.pool.x, z - CAVE.pool.z) < CAVE.pool.r) return CAVE.pool.level;
  return null;
}
/** how deep the water is at (x, z) */
export function waterDepthAt(x, z) {
  const l = waterLevelAt(x, z);
  return l === null ? 0 : Math.max(0, l - height(x, z));
}

const HOUSES = ['home', 'hall', 'parasol', 'honey', 'puffball'];
/** the mushroom house whose footprint (plus m metres) holds (x, z), or null */
export function houseAt(x, z, m = 0) {
  for (const k of HOUSES) {
    const s = SITES[k];
    if (Math.hypot(x - s.x, z - s.z) < s.r + m) return k;
  }
  return null;
}

/** ground for footsteps and decals: 'moss' | 'soil' | 'sand' | 'wood' | 'fungus' | 'stone' | 'water' | 'leaf' */
export function surfaceAt(x, z) {
  if (BRIDGE.heightAt(x, z) !== null) return 'wood';
  if (STUMP.topAt(x, z) !== null) return 'wood';
  if (STUMP.stairAt(x, z) !== null && Math.hypot(x - STUMP.x, z - STUMP.z) > STUMP.r - 0.3) return 'fungus';
  if (STUMP.rampAt(x, z) !== null) return 'wood';
  if (pebbleTopAt(x, z) !== null) return 'stone';
  if (rootTopAt(x, z) !== null) return 'wood';
  // (expansion) the joins and structures
  for (const S of STRUCTURES) if (S.heightAt(x, z) !== null) return typeof S.kind === 'function' ? S.kind(x, z) : S.kind;
  return groundSurfaceAt(x, z);
}

/** the ground's own kind under any structure (the moss under a stair tread, a cap, the bridge): no wood, fungus, stone */
export function groundSurfaceAt(x, z) {
  if (waterDepthAt(x, z) > 0.03) return 'water';
  const pc = pieceAt(x, z);
  if (pc === LOBES.glowcap) return lobeSurfaceAt('glow', x, z);
  if (pc === LOBES.dell) return lobeSurfaceAt('dell', x, z);
  if (pc === LOBES.mossrock) return lobeSurfaceAt('moss', x, z);
  if (pc === LOBES.hollowLog || ravineAt(x, z).cut > 0.1) return lobeSurfaceAt('east', x, z);
  if (Math.hypot(x - SITES.anthill.x, z - SITES.anthill.z) < SITES.anthill.r + 0.6) return 'sand';
  const p = pathAt(x, z);
  if (p.d < p.w) return 'soil';
  if (Math.hypot(x - SITES.green.x, z - SITES.green.z) < 3.2) return 'soil';
  if (zones.bare(x, z) > 0.5) return 'soil';
  if (zones.litter(x, z) > 0.55) return 'leaf';
  return 'moss';
}

// ---------------------------------------------------------------------------------------------
// zones (0..1 weights) for planting and dressing

// (expansion) the heart's zones stay the heart's: they read the heart's own rim, so they are 0 on the new lobes (each
// area has its own zones below) and unchanged everywhere in the heart
const away = (x, z) => smoothstep(1.5, 4, heartEdge(x, z));
export const zones = {
  /** tall grass tufts (this world's trees): round the clearings, thick at the back and the edges, thin in front */
  grass(x, z) {
    const n = fbm(x * 0.06 + 7, z * 0.06, 3, 421);
    const back = smoothstep(-30, 10, -(x + z) * 0.7071); // more towards the north-west (the back of the view)
    const rim = 1 - smoothstep(4, 14, heartEdge(x, z));
    const v = smoothstep(0.42, 0.62, n) * (0.55 + 0.45 * back) + rim * 0.55;
    return clamp(v * away(x, z));
  },
  /** clover: the meadow, patches elsewhere */
  clover(x, z) {
    const m = 1 - smoothstep(9, 16, Math.hypot(x - SITES.meadow.x, (z - SITES.meadow.z) * 0.9));
    const n = fbm(x * 0.09 + 2, z * 0.09 + 5, 2, 423);
    return clamp(Math.max(m * smoothstep(0.3, 0.45, n), smoothstep(0.62, 0.72, n) * 0.6) * away(x, z));
  },
  /** ferns: the west rim's bank */
  fern(x, z) {
    const a = 1 - smoothstep(9, 17, Math.hypot(x - SITES.ferns.x, (z - SITES.ferns.z) * 0.75));
    const n = fbm(x * 0.08 - 3, z * 0.08 + 1, 2, 425);
    return clamp(a * smoothstep(0.3, 0.5, n) * smoothstep(1, 3, heartEdge(x, z)));
  },
  /** daisies and buttercups: the meadow and the hamlet's edges */
  flowers(x, z) {
    const m = 1 - smoothstep(8, 15, Math.hypot(x - SITES.meadow.x, z - SITES.meadow.z));
    const h = 1 - smoothstep(9, 14, Math.hypot(x - SITES.hamlet.x, z - SITES.hamlet.z));
    const n = vnoise(x * 0.18 + 4, z * 0.18, 427);
    return clamp(Math.max(m, h * 0.6) * smoothstep(0.45, 0.6, n) * away(x, z));
  },
  /** fallen leaves: under the stump, the web's corner and the north */
  litter(x, z) {
    const s = 1 - smoothstep(10, 18, Math.hypot(x - SITES.stump.x, z - SITES.stump.z));
    const w = 1 - smoothstep(4, 10, Math.hypot(x - SITES.web.x, z - SITES.web.z));
    const north = smoothstep(-20, -40, z) * 0.6;
    const n = fbm(x * 0.11 + 9, z * 0.11 - 4, 2, 429);
    return clamp(Math.max(s, w, north) * smoothstep(0.38, 0.6, n));
  },
  /** pine needles: the knoll */
  needles(x, z) {
    return clamp((1 - smoothstep(6, 12, Math.hypot(x - SITES.knoll.x, z - SITES.knoll.z))) * smoothstep(0.3, 0.5, fbm(x * 0.2, z * 0.2 + 3, 2, 431)));
  },
  /** the blackberry bramble */
  bramble(x, z) {
    return clamp(1 - smoothstep(SITES.bramble.r - 1.5, SITES.bramble.r + 1, Math.hypot(x - SITES.bramble.x, (z - SITES.bramble.z) * 1.15)));
  },
  /**
   * bare soil (v2): a few patches where the moss has worn through (a scuffed ring round the green, two by the
   * stump's foot, one on the knoll's slope, a few small ones in the open moss). The terrain paints them soil; keep
   * low planting off them.
   */
  bare(x, z) {
    const S = SITES;
    let v = 0;
    const n = fbm(x * 0.35 + 1.3, z * 0.35 - 7.1, 2, 433);
    const blob = (cx, cz, r, k = 1) => {
      const d = Math.hypot(x - cx, z - cz);
      if (d < r * 1.6) v = Math.max(v, (1 - smoothstep(r * 0.55, r * 1.15, d + (n - 0.5) * r * 0.9)) * k);
    };
    blob(-9.5, -15.4, 1.6); // by the ramp, under the stair
    blob(-23.6, -15.2, 1.9); // west of the door
    blob(31.6, -27.2, 1.5); // on the knoll's south slope
    blob(10.4, -18.0, 1.4);
    blob(-20.0, 4.0, 1.3);
    blob(-44.0, -24.0, 1.5);
    blob(36.0, -18.0, 1.3);
    blob(2.0, 26.0, 1.1, 0.8);
    const g = Math.hypot(x - S.green.x, z - S.green.z);
    v = Math.max(v, (1 - smoothstep(3.2, 4.6, g + (n - 0.5) * 1.6)) * smoothstep(2.4, 3.0, g) * 0.9); // the green's scuffed edge
    return clamp(v);
  },
};
// (expansion) each new area's own zones: zones.mossrock.lichen, zones.glowcap.glow, ...
Object.assign(zones, areaZones);

// ---------------------------------------------------------------------------------------------
// reserved ground (don't plant tall things or scatter big props here)

const near = (s, x, z, r) => Math.hypot(x - s.x, z - s.z) < r;

/** the plan's own reserved ground, before the roots and pebbles were placed (they are planned from it) */
let _heartOnly = false; // (expansion) while the heart's boulders are planned: its own rim only, so they stay as they were
function reservedBase(x, z, m = 0.5) {
  const S = SITES;
  if ((_heartOnly ? heartEdgeOld(x, z) : edgeDist(x, z)) < 1.2) return true;
  if (houseAt(x, z, m + 0.6)) return true;
  if (near(S.green, x, z, S.green.r + m) || near(S.butt, x, z, 1.2 + m) || rectDist(S.market, x, z) < m + 0.5) return true;
  if (near(S.spawn, x, z, 1.5 + m)) return true;
  if (puddleE(x, z) < 1.06 + m * 0.03) return true;
  if (near(S.toadRock, x, z, S.toadRock.r + 0.4 + m)) return true;
  if (near(S.dockE, x, z, 2.2 + m) || near(S.dockW, x, z, 2.2 + m)) return true;
  if (near(S.fairyRing, x, z, S.fairyRing.r + 0.8 + m)) return true;
  if (near(S.stump, x, z, S.stump.r + 2.6 + m)) return true;
  if (STUMP.rampAt(x, z) !== null || nearestOnPolyline(STUMP.ramp.pts, x, z).d < 1.6 + m) return true;
  if (near(S.anthill, x, z, S.anthill.r + 0.8 + m)) return true;
  if (rectDist({ x: S.pinecone.x, z: S.pinecone.z, w: S.pinecone.r * 2, d: S.pinecone.len, ry: S.pinecone.ry }, x, z) < m + 0.4) return true;
  if (rectDist({ x: S.web.x, z: S.web.z, w: S.web.w + 1, d: 2.4, ry: S.web.ry }, x, z) < m) return true;
  for (const D of DANDELIONS) if (D.on === 'moss' && near(D, x, z, 1.6 + m)) return true;
  if (near(S.eggNest, x, z, S.eggNest.r + 0.6 + m) || near(S.elder, x, z, 1.2 + m)) return true;
  const r = riftAt(x, z);
  if (r.d < r.hw + 1.0 + m) return true;
  const b = nearestOnPolyline([[BRIDGE.a.x, BRIDGE.a.z], [BRIDGE.b.x, BRIDGE.b.z]], x, z);
  if (b.d < 1.3 + m) return true;
  const p = _heartOnly ? pathAtHeart(x, z) : pathAt(x, z);
  if (p.d < p.w + 0.35 + m) return true;
  return false;
}

/**
 * true where houses, the green, trails, the puddle, the docks, the stump and its roots, the bridge, the rift, the web,
 * the clocks and the pebble boulders are (plus margin m)
 */
export function reserved(x, z, m = 0.5) {
  if (reservedBase(x, z, m)) return true;
  if (reservedAreas(x, z, m)) return true;
  if (rootDist(x, z) < m + 0.15) return true;
  for (const p of PEBBLES) if (Math.hypot(x - p.x, z - p.z) < p.r + m) return true;
  return false;
}

// ---------------------------------------------------------------------------------------------
// the stump's big surface roots and the pebble boulders (drawn by the terrain module)

/**
 * The stump's big surface roots (v2): seven roots fanning out over the moss from the trunk's foot, clear of the door,
 * the root ramp, the trails and the web. Each is a centre line [[x, z, y, r], ...] (y the centre's height, r the
 * radius) that leaves the bark as a tall buttress and sinks into the moss at its tip; two fork. `fat` is how much
 * taller than wide the buttress is at the bark. terrain-roots.js draws them (moss climbs their tops) and registers
 * their tops as walking surfaces (rootTopAt) and the tall parts as colliders.
 */
export const ROOTS = (() => {
  const S = SITES.stump;
  const rng = new Rng(9137);
  const defs = [
    { a: 152, len: 9.0, r0: 0.95, fork: 0.5 },
    { a: 186, len: 9.4, r0: 1.05 },
    { a: 219, len: 7.0, r0: 0.85 },
    { a: 252, len: 9.5, r0: 1.0, fork: 0.45 },
    { a: 288, len: 8.5, r0: 0.9 },
    { a: 324, len: 7.0, r0: 0.85 },
    { a: 354, len: 4.2, r0: 0.75 },
  ];
  const out = [];
  const grow = (x, z, dir, len, r0, y0, wob, name) => {
    const pts = [];
    const n = Math.max(8, Math.round(len / 0.45));
    let a = dir;
    const ph = rng.float(0, TAU);
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const s = t * len;
      // thick for most of its run, thinning towards the tip
      const r = r0 * (1 - 0.62 * Math.pow(t, 1.25));
      // the buttress drops off the trunk in the first metre or two, then the root runs half sunk in the moss,
      // rising and dipping a little, and dives in at its tip
      const drop = lerp(y0, r * 0.18, smoothstep(0, 2.2, s));
      const wave = Math.sin(s * 0.75 + ph) * 0.1 * r0 * smoothstep(1.5, 3, s);
      const dive = r * 1.1 * smoothstep(0.78, 1, t);
      pts.push([x, z, drop + wave - dive, r]);
      a += (rng.float(-1, 1) * wob) * D2R;
      x += Math.cos(a * D2R) * (len / n);
      z += Math.sin(a * D2R) * (len / n);
    }
    // y relative to the ground under each point (the ground is not flat)
    for (const p of pts) p[2] += height(p[0], p[1]);
    out.push({ name, a: dir, len, pts });
    return pts;
  };
  defs.forEach((d, i) => {
    const r1 = S.r - 0.55;
    const x = S.x + Math.cos(d.a * D2R) * r1, z = S.z + Math.sin(d.a * D2R) * r1;
    const pts = grow(x, z, d.a + rng.float(-6, 6), d.len, d.r0, d.r0 * 0.75, 13, `root${i}`);
    if (d.fork) {
      const k = Math.round(pts.length * d.fork);
      const p = pts[k];
      const side = rng.chance(0.5) ? 1 : -1;
      grow(p[0], p[1], d.a + side * rng.float(28, 40), d.len * 0.5, p[3] * 0.75, p[3] * 0.18, 15, `root${i}b`);
    }
  });
  // the buttress is taller than wide at the bark
  for (const r of out) r.fat = r.name.endsWith('b') ? 1.0 : 1.3;
  return out;
})();
/** the top of a root at (x, z) for walking (null off the roots): the highest root crown within 0.75 of its radius */
export function rootTopAt(x, z) {
  if (Math.hypot(x - SITES.stump.x, z - SITES.stump.z) > 22) return null;
  let best = null;
  for (const R of ROOTS) {
    const q = nearestOnPolyline(R.pts, x, z);
    if (q.d > 1.4) continue;
    const a = R.pts[q.i], b = R.pts[q.i + 1];
    const r = lerp(a[3], b[3], q.t);
    if (q.d > r * 0.75) continue;
    const yc = lerp(a[2], b[2], q.t);
    const k = 1 - (q.d / r) ** 2;
    const fat = lerp(R.fat, 1, smoothstep(0, 3, q.s));
    const top = yc + r * fat * Math.sqrt(Math.max(0, k));
    if (top > height(x, z) + 0.05 && (best === null || top > best)) best = top;
  }
  return best;
}
/** metres from (x, z) to the nearest root's skin (negative inside), for keeping off them */
export function rootDist(x, z) {
  const ds = Math.hypot(x - SITES.stump.x, z - SITES.stump.z);
  if (ds > 24) return ds - 21; // well clear of every root (they reach about 19 m from the stump's middle)
  let d = Infinity;
  for (const R of ROOTS) {
    const q = nearestOnPolyline(R.pts, x, z);
    const a = R.pts[q.i], b = R.pts[q.i + 1];
    d = Math.min(d, q.d - lerp(a[3], b[3], q.t));
  }
  return d;
}

/**
 * The pebble boulders (v2): smooth, rounded stones of granite and quartz, some half sunk, scattered on a Poisson
 * disc with more along the rim, on the fern bank, round the knoll and the puddle's west shore, few in the open front.
 * { x, z, y (ground), r (radius across), h (height showing above the ground), ry, kind: 'granite' | 'quartz' | 'flint',
 * sink (share buried), lean } . terrain-rocks.js draws them and adds their colliders (with `top`) and tops as
 * surfaces.
 */
export const PEBBLES = (() => {
  _heartOnly = true;
  const rng = new Rng(5521);
  const out = [];
  const S = SITES;
  const want = (x, z) => {
    const ed = heartEdgeOld(x, z);
    if (ed < 2.2) return 0;
    let w = 0.18;
    w += (1 - smoothstep(4, 11, ed)) * 0.55; // along the rim
    w += zones.fern(x, z) * 0.5;
    w += (1 - smoothstep(8, 14, Math.hypot(x - S.knoll.x, z - S.knoll.z))) * 0.45;
    w += (1 - smoothstep(1.3, 1.9, puddleE(x, z))) * 0.35 * smoothstep(-2, -16, x);
    w += (1 - smoothstep(11, 16, Math.hypot(x - S.stump.x, z - S.stump.z))) * 0.3;
    w *= 1 - 0.75 * smoothstep(8, 30, x + z); // the open front
    return w;
  };
  // big ones first, then smaller ones between
  for (const [rMin, rMax, spacing, tries] of [[1.2, 2.0, 11, 80], [0.6, 1.15, 6.5, 260]]) {
    for (let k = 0; k < tries; k++) {
      const x = rng.float(-55, 55), z = rng.float(-55, 52);
      const r = rng.float(rMin, rMax);
      if (rng.float() > want(x, z)) continue;
      if (heartEdgeOld(x, z) < 2.5 + r) continue;
      if (out.some((p) => Math.hypot(p.x - x, p.z - z) < (spacing + p.r + r) * 0.5)) continue;
      if (reservedBase(x, z, r + 0.6)) continue;
      if (rootDist(x, z) < r + 0.6) continue;
      if (Math.hypot(x - S.ferns.x, z - S.ferns.z) < 4 && r > 1.5) continue;
      const kindR = rng.float();
      const kind = kindR < 0.62 ? 'granite' : kindR < 0.84 ? 'quartz' : 'flint';
      const sink = rng.float(0.15, 0.5);
      const h = r * rng.float(0.75, 1.05) * (1 - sink) * 1.1;
      out.push({ x, z, y: height(x, z), r, h, ry: rng.float(0, TAU), kind, sink, lean: rng.float(-0.18, 0.18) });
    }
  }
  _heartOnly = false;
  // (expansion) the few that the rim's new bites left too near the edge are gone (the rest are where they were)
  return out.filter((p) => heartEdge(p.x, p.z) > 2.2 + p.r);
})();
/** the top of a pebble boulder at (x, z) (null off them): a dome over the middle 60% of each */
export function pebbleTopAt(x, z) {
  for (const p of PEBBLES) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r * 0.6) return p.y + p.h * Math.sqrt(1 - (d / p.r) ** 2) - 0.02;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// places (the HUD's place card) and walking

const PLACES = ['hamlet', 'puddle', 'fairyRing', 'stump', 'meadow', 'knoll', 'ferns', 'web'];
/** the place name at (x, z) for the HUD card (or 'The Cloud Sea' off the ground): the heart's eight and the five new areas */
export function placeAt(x, z, y = null) {
  // (expansion) the log and its branches belong to the Hollow Log, the stair to Glowcap Hollow
  if (x > 20 && x < 110 && (LOG.topAt(x, z) !== null || LOG.tunnelAt(x, z) !== null || BEAMS.some((B) => B.heightAt(x, z) !== null) || ravineAt(x, z).cut > 0.2)) return LOBES.hollowLog.name;
  if (STAIRS.glowcap.heightAt(x, z) !== null) return LOBES.glowcap.name;
  if (STAIRS.dell.heightAt(x, z) !== null) return LOBES.dell.name;
  const P = pieceAt(x, z);
  if (P && P !== HEART) {
    // the east land and Mossrock own only what they reach well into (their seams with the heart stay the heart's)
    if (P === LOBES.glowcap || P === LOBES.dell || P.edge(x, z) > heartEdge(x, z) + 4) return P.name;
  }
  return heartPlaceAt(x, z, y);
}
/** the heart's place names (as before the expansion) */
function heartPlaceAt(x, z, y = null) {
  if (heartEdge(x, z) < -2) return 'The Cloud Sea';
  const S = SITES;
  const d = (s) => Math.hypot(x - s.x, z - s.z);
  if (d(S.stump) < S.stump.r + 4 || (y !== null && y > 4 && d(S.stump) < 12)) return S.stump.name;
  if (puddleE(x, z) < 1.3) return S.puddle.name;
  if (d(S.fairyRing) < 7) return S.fairyRing.name;
  if (d(S.web) < 9) return S.web.name;
  if (d(S.knoll) < 11) return S.knoll.name;
  if (d(S.hamlet) < 13) return S.hamlet.name;
  let best = S.hamlet, bd = Infinity;
  for (const k of PLACES) {
    const v = d(S[k]) - S[k].r;
    if (v < bd) { bd = v; best = S[k]; }
  }
  return best.name;
}

/**
 * can a walker stand at (x, z) on the plan's own ground (the scene adds the world's surfaces in front of this):
 * on the ground, out of the deep water and the rift, off the trunk, on ground under about 38 degrees (trails always)
 */
export function walkable(x, z) {
  if (BRIDGE.heightAt(x, z) !== null) return true;
  if (edgeDist(x, z) < 0.7) return false;
  if (waterDepthAt(x, z) > 0.32) return false;
  if (Math.hypot(x - SITES.toadRock.x, z - SITES.toadRock.z) < SITES.toadRock.r) return false;
  if (riftAt(x, z).cut > 0.12) return false; // the rift's walls and floor (nobody gets stuck down there)
  if (ravineAt(x, z).cut > 0.12) return false; // the ravine (the log crosses it)
  const p = pathAt(x, z);
  if (p.d < p.w + 0.3) return true;
  return slopeAt(x, z) < 38;
}

/** the world's bounds (the whole landmass) */
export const BOUNDS = (() => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const P of PIECES) for (const [x, z] of P.rimPolygon(360)) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  return { x0: Math.floor(x0 - 3), x1: Math.ceil(x1 + 3), z0: Math.floor(z0 - 3), z1: Math.ceil(z1 + 3) };
})();
/** the overview (O): the whole landmass from the default turn (az 45), for the HUD's "See the whole wood" */
export const OVERVIEW = { x: 30, z: 2, ppu: 2.8, azimuth: 45 };
/** a disc round the whole landmass (the sky's mist and beams keep to it): { x, z, r } */
export const WORLD_DISC = (() => {
  const c = { x: 27, z: -6 };
  let r = 0;
  for (const P of PIECES) for (const [x, z] of P.rimPolygon(180)) r = Math.max(r, Math.hypot(x - c.x, z - c.z));
  return { x: c.x, z: c.z, r: Math.ceil(r) + 1 };
})();
/** the old clod's bounds (the heart alone) */
export const HEART_BOUNDS = { x0: -60, x1: 60, z0: -58, z1: 56 };
