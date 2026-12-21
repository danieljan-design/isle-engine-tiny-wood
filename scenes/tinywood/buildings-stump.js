import * as THREE from 'three';
import * as L from './layout.js';
import { Rng, vnoise, clamp, smoothstep } from '../../engine/noise.js';
import { vary, tube } from '../../engine/geo.js';
import { paramSurface, revolve, polyTo, triGeom, tone, lump, ringNoise, orient, plankDoor, lanternHook, doorstep, leafGeom } from './buildings-kit.js';

// The Old Stump (DESIGN.md sections 3 and 6): the mountain of Tiny Wood. A cut trunk, radius 8.5, its flat top at
// 10.5, built round the plan's STUMP:
//   the trunk     deep vertical bark plates (chunky trapezoid slabs, broken into lengths) over near-black furrows
//   the top       weathered sapwood round a red-brown heart, eccentric growth rings, radial cracks from the pith and
//                 checks in from the rim, a soft rounded weathered edge, moss cushions round the rim, a low twig rail
//                 with two gaps (where the stair arrives, and the launch side towards the hamlet)
//   the door      the round-topped root door (L.STUMP.door) between two framing roots, with its own lantern
//   the ramp      a big buttress root along L.STUMP.ramp.pts, its flat-topped back at the ramp's walking heights
//   the stair     one bracket fungus per tread of L.STUMP.treads: the top of each shelf is exactly the tread
//                 (angles a0..a1, radius 8.35..10.9, at the tread's y), banded and ridged, a cream growing margin
//   the roots     buttress flares round the foot (the terrain's surface roots can carry on from `roots`)
// The trunk's collider and the walking surfaces are the plan's (index.js registers them); this adds the rail's
// colliders.

const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
const ST = L.STUMP;
const CORE = 8.18; // the furrows' floor
const TOP = ST.top;
const ryOf = (aDeg) => Math.atan2(Math.cos(aDeg * D2R), Math.sin(aDeg * D2R)); // turn whose +z points at plan angle a
const lerp = (a, b, t) => a + (b - a) * t;
const pt = (aDeg, r) => [Math.cos(aDeg * D2R) * r, Math.sin(aDeg * D2R) * r]; // [x, z] from the stump's centre

// (polish 1, Nov 29) more openings so the mouse can walk off into his glide towards each place (the rail still rings
// most of the top): east over the stair's lower flights to the meadow, south-west to the ferns and the bramble, west
// to the Dew Web, north-west into the wood; the launch gap a little wider
export const GAPS = [
  { kind: 'stair', a: ST.topA, w: 26 },
  { kind: 'launch', a: 64, w: 30 },
  { kind: 'meadow', a: 12, w: 18 },
  { kind: 'ferns', a: 122, w: 20 },
  { kind: 'web', a: 186, w: 22 },
  { kind: 'wood', a: 246, w: 20 },
];
const inGap = (aDeg, m = 0) => GAPS.some((g) => Math.abs(((aDeg - g.a + 540) % 360) - 180) < g.w / 2 + m);

/** the top surface's height at radius r (the flat top, then the weathered edge rolling down to the bark) */
export function topY(r) {
  if (r <= 8.2) return TOP;
  const t = clamp((r - 8.2) / 0.38, 0, 1);
  return 10.12 + 0.38 * Math.sqrt(1 - t * t);
}

export function buildStump(p, M, C, rng) {
  const gy = L.height(ST.x, ST.z);
  const door = ST.door;
  const DA = door.a;
  const dh = { arch: true, R: 1.0, cy: gy + 1.62, ry: 1.0, y0: gy + 0.02 };
  const doorTop = (x) => (Math.abs(x) >= dh.R ? dh.cy : dh.cy + Math.sqrt(dh.R * dh.R - x * x));

  // ---- the core: the furrows' dark floor ----------------------------------------------------------
  p.add(revolve((u) => [CORE, -0.9 + u * (10.28 + 0.9)], 4, 72, { vfn: (u, v) => [(ringNoise(v, 9, 3) - 0.5) * 0.1, 0] }), M.furrow);

  // ---- the bark: long flat-topped ridges (plates) over deep furrows, tapering at their ends and staggered, so the
  // ends interleave like an old oak's bark. Each ridge is a strip of trapezoid sections up the trunk, wandering a
  // little left and right; the furrows between them show the dark core.
  const NC = 58;
  const colW = (TAU * CORE) / NC;
  let plates = 0;
  const ridge = (aDeg, y0, y1, wMax, dMax, light, blend, seed, square = false) => {
    const n = Math.max(4, Math.round((y1 - y0) / 0.6));
    const rows = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const y = y0 + (y1 - y0) * t;
      const tt = square ? Math.min(t, 0.5) : t;
      const end = Math.pow(Math.sin(Math.PI * clamp(tt * 1.06 - 0.03, 0, 1)), 0.45);
      const w = wMax * (0.32 + 0.68 * end) * (0.92 + 0.16 * vnoise(t * 5, seed, 61));
      const d = dMax * (0.3 + 0.7 * end);
      const xc = (vnoise(t * 2.2 + seed, seed * 0.7, 63) - 0.5) * colW * 0.5;
      // the section: two feet on the core, two shoulders, a low crest a little off centre
      const cr = (vnoise(t * 3, seed + 9, 65) - 0.5) * w * 0.3;
      rows.push([[xc - w / 2, y, 0], [xc - w * 0.34, y, d], [xc + cr, y, d + 0.05], [xc + w * 0.34, y, d], [xc + w / 2, y, 0]]);
    }
    const tris = [];
    const outs = [[-1, 0, 0.35], [-0.2, 0, 1], [0.2, 0, 1], [1, 0, 0.35]];
    for (let k = 0; k < n; k++) {
      for (let f = 0; f < 4; f++) polyTo(tris, [rows[k][f], rows[k + 1][f], rows[k + 1][f + 1], rows[k][f + 1]], outs[f]);
    }
    // the ends: a sloped cap at the top and the foot (a broken plate end)
    polyTo(tris, [rows[n][0], rows[n][1], rows[n][2], rows[n][3], rows[n][4]].map((q, i) => (i === 0 || i === 4 || square ? q : [q[0], q[1] - 0.12, q[2]])), [0, 1, square ? 0 : 0.6]);
    polyTo(tris, rows[0].map((q, i) => (i === 0 || i === 4 ? q : [q[0], q[1] + 0.1, q[2]])), [0, -1, 0.6]);
    const g = triGeom(tris);
    p.push(0, 0, 0, ryOf(aDeg));
    p.add(vary(g, light, blend), M.bark, 0, 0, CORE - 0.05);
    p.pop();
    plates++;
  };
  for (let c = 0; c < NC; c++) {
    const a = (c / NC) * 360 + rng.float(-1.5, 1.5);
    const topEnd = TOP - rng.float(0.1, 0.32);
    let y = -0.8 - rng.float(0, 1.5);
    const lane = rng.float(-0.18, 0.18) * colW;
    while (y < topEnd - 0.4) {
      let len = rng.float(2.6, 5.6);
      if (topEnd - (y + len) < 1.2) len = topEnd - y;
      let y0 = y, y1 = y + len;
      // round the door: start the ridge above the arch and its frame
      const dA = ((a - DA + 540) % 360) - 180;
      const x = Math.sin(dA * D2R) * 8.3;
      if (Math.abs(x) < dh.R + 0.8 + colW * 0.5 && Math.abs(dA) < 40) {
        const above = doorTop(Math.min(Math.abs(x), dh.R - 0.01)) + 0.42;
        if (y1 <= above + 0.6) {
          y = y1 - 0.4;
          if (y1 >= topEnd - 0.01) break;
          continue;
        }
        y0 = Math.max(y0, above);
      }
      const top = y1 >= topEnd - 0.01;
      const light = rng.float(-0.07, 0.05) + (y0 > 7 ? 0.02 : 0);
      const blend = rng.chance(0.2) ? rng.float(0.35, 0.85) : 0;
      // the top ridges end square at the cut (the bark's dark rim round the top)
      ridge(a + (lane / CORE) / D2R, y0, y1, colW * rng.float(0.86, 1.08), rng.float(0.26, 0.46), light, blend, c * 13 + y0, top);
      y = y1 - rng.float(0.35, 0.9);
      if (top) break;
    }
  }

  // ---- the top: weathered sapwood, a red heart, rings, cracks ---------------------------------------
  const PITH = [0.75, -0.55];
  const topProf = (u) => {
    // u 0: the edge's foot (r 8.58, y 10.12) .. 0.1: the flat (8.2) .. 1: the centre
    if (u < 0.1) {
      const b = (u / 0.1) * Math.PI * 0.5;
      return [8.2 + 0.38 * Math.cos(b), 10.12 + 0.38 * Math.sin(b)];
    }
    const t = (u - 0.1) / 0.9;
    return [8.2 * (1 - Math.pow(t, 0.9)), TOP];
  };
  p.add(revolve(topProf, 20, 84, {
    vfn: (u, v, q) => {
      const r = Math.hypot(q[0] - PITH[0], q[2] - PITH[1]);
      const heart = 1 - smoothstep(4.6, 6.4, r + (vnoise(q[0] * 0.4, q[2] * 0.4, 7) - 0.5) * 1.4);
      const weather = (vnoise(q[0] * 0.55 + 3, q[2] * 0.55, 9) - 0.5) * 0.14 + (u < 0.1 ? -0.07 : 0) - (r > 7.4 ? 0.04 : 0);
      return [weather + (r < 0.5 ? -0.12 : 0), heart * 0.85];
    },
  }), M.wood);
  // growth rings: thin dark lines round the pith at uneven spacing (wide when the tree was young, tight near the
  // bark), now and then a darker band; eccentric (the inner ones round the pith, the outer round the centre)
  {
    const tris = [];
    const radii = [];
    let rk = 0.35;
    while (rk < 7.95) {
      radii.push(rk);
      rk += (0.24 + 0.36 * (1 - rk / 8)) * rng.float(0.55, 1.45);
    }
    radii.forEach((rk, k) => {
      const ck = [PITH[0] * (1 - rk / 8.2), PITH[1] * (1 - rk / 8.2)];
      const dark = rng.chance(0.22);
      const hw = dark ? 0.05 : rng.float(0.024, 0.034);
      const n = Math.max(24, Math.round(rk * 13));
      const ring = [];
      for (let j = 0; j <= n; j++) {
        const v = j / n;
        const a = v * TAU;
        const rr = rk * (1 + 0.03 * (ringNoise(v, 3, k) - 0.5) * 2) + 0.06 * (ringNoise(v, 11, k + 50) - 0.5);
        ring.push([ck[0] + Math.cos(a) * rr, ck[1] + Math.sin(a) * rr, Math.cos(a), Math.sin(a)]);
      }
      for (let j = 0; j < n; j++) {
        // breaks in each ring (it reads drawn, not stamped)
        if (vnoise(j * 0.27, k * 1.7, 13) > (dark ? 0.85 : 0.68)) continue;
        const A = ring[j], B = ring[j + 1];
        const y = TOP + 0.012;
        polyTo(tris, [[A[0] - A[2] * hw, y, A[1] - A[3] * hw], [B[0] - B[2] * hw, y, B[1] - B[3] * hw], [B[0] + B[2] * hw, y, B[1] + B[3] * hw], [A[0] + A[2] * hw, y, A[1] + A[3] * hw]], [0, 1, 0]);
      }
    });
    p.add(triGeom(tris), M.ringLine);
  }
  // cracks: long checks from the pith, short ones in from the rim (down over the weathered edge)
  {
    const tris = [];
    const crack = (a0, r0, r1, w0, w1, seed) => {
      const n = 9;
      const P = [];
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const r = r0 + (r1 - r0) * t;
        const a = a0 + ((vnoise(t * 4 + seed, seed, 17) - 0.5) * 0.5 + (vnoise(t * 13, seed + 3, 19) - 0.5) * 0.16) / Math.max(1, r * 0.6);
        const cx = r0 < 7 ? PITH[0] * (1 - r / 8.2) : 0, cz = r0 < 7 ? PITH[1] * (1 - r / 8.2) : 0;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        const w = (w0 + (w1 - w0) * t) * (0.7 + 0.6 * vnoise(t * 9, seed, 23));
        P.push([x, z, w, -Math.sin(a), Math.cos(a), topY(Math.hypot(x, z)) + 0.02]);
      }
      for (let k = 0; k < n; k++) {
        const A = P[k], B = P[k + 1];
        polyTo(tris, [[A[0] - A[3] * A[2], A[5], A[1] - A[4] * A[2]], [B[0] - B[3] * B[2], B[5], B[1] - B[4] * B[2]], [B[0] + B[3] * B[2], B[5], B[1] + B[4] * B[2]], [A[0] + A[3] * A[2], A[5], A[1] + A[4] * A[2]]], [0, 1, 0]);
      }
    };
    for (const [a, r0, len, w] of [[0.5, 0.6, 6.1, 0.08], [2.95, 1.3, 4.4, 0.06], [4.4, 2.2, 4.0, 0.05], [1.8, 3.1, 4.6, 0.04], [5.5, 4.4, 6.3, 0.035]]) crack(a, r0, len, 0.015, w, a * 7);
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * TAU + rng.float(-0.2, 0.2);
      crack(a, 8.55, 8.55 - rng.float(0.9, 2.6), rng.float(0.08, 0.14), 0.01, k * 3.1 + 40);
    }
    p.add(triGeom(tris), M.crack);
  }

  // ---- moss cushions round the rim, a little moss down the north face ------------------------------
  const mossAt = [];
  {
    let a = rng.float(0, 30);
    while (a < 360) {
      const aa = a;
      a += rng.float(7, 17);
      if (inGap(aa, 2)) continue;
      const cluster = rng.int(1, 3);
      for (let k = 0; k < cluster; k++) {
        const ak = aa + rng.float(-4, 4);
        const r = rng.float(8.05, 8.5);
        const s = rng.chance(0.25) ? rng.float(0.85, 1.25) : rng.float(0.4, 0.8);
        const [x, z] = pt(ak, r);
        const g = lump(s, { detail: 1, squash: rng.float(0.4, 0.55), seed: rng.int(0, 999), amt: 0.22 });
        const lime = rng.chance(0.3) ? 0.45 : 0;
        p.add(tone(g, (px, py, pz, nx, ny) => [(ny - 0.4) * 0.1 - 0.03, ny > 0.6 ? lime : 0]), M.moss, x, topY(r) - s * 0.15, z, rng.float(0, 6));
        mossAt.push([x, topY(r) + s * 0.35, z]);
      }
    }
    // the north and west faces: moss pressed to the bark, long down the plates
    for (let k = 0; k < 16; k++) {
      const ak = rng.float(190, 330);
      const y = rng.float(3.0, 9.6);
      const s = rng.float(0.4, 0.75);
      const [x, z] = pt(ak, CORE + 0.3);
      const n = [Math.cos(ak * D2R), 0, Math.sin(ak * D2R)];
      p.addOn(tone(lump(1, { detail: 1, squash: 1, seed: k * 5 }), (px, py, pz, nx, ny) => [ny * 0.1, ny > 0.4 ? 0.4 : 0]), M.moss, [x, y, z], n, 0, [s * 0.9, s * 0.35, s * 1.8]);
    }
    // (the gloom, Nov 30) moss patches all round the bark, thickest low down where the wood stays damp, so the trunk
    // reads as an old wet stump from every side (clear of the door and the stair's brackets; their own seed, so
    // nothing seeded after them moves)
    const mrng = new Rng(7319);
    const onStair = (a, y) => ST.treads.some((t) => {
      const lo = Math.min(t.a0, t.a1) - 5, hi = Math.max(t.a0, t.a1) + 5;
      const aa = ((a - lo) % 360 + 360) % 360;
      return aa <= hi - lo && y > t.y - 1.6 && y < t.y + 0.7;
    });
    for (let k = 0, placed = 0; k < 90 && placed < 30; k++) {
      const ak = mrng.float(0, 360);
      const y = 0.5 + 9.0 * Math.pow(mrng.next(), 1.6);
      const s = mrng.float(0.35, 0.85) * (y < 3 ? 1.2 : 1);
      if (Math.abs(((ak - DA + 540) % 360) - 180) < 16 && y < dh.cy + 1.8) continue;
      if (onStair(ak, y)) continue;
      const [x, z] = pt(ak, CORE + 0.3);
      const n = [Math.cos(ak * D2R), 0, Math.sin(ak * D2R)];
      p.addOn(tone(lump(1, { detail: 1, squash: 1, seed: 500 + k * 5 }), (px, py, pz, nx, ny) => [ny * 0.1, ny > 0.4 ? 0.45 : 0]), M.moss, [x, y, z], n, mrng.float(-0.4, 0.4), [s * 0.9, s * 0.35, s * mrng.float(1.4, 2.4)]);
      placed++;
    }
  }

  // ---- the twig rail round the top, open at the stair and on the launch side -----------------------
  const RR = 7.5, RAIL = 0.92;
  const posts = [];
  const step = 12.5;
  for (let a = 0; a < 360; a += step) {
    const aa = a + rng.float(-1.5, 1.5);
    if (inGap(aa)) {
      posts.push(null);
      continue;
    }
    const [x, z] = pt(aa, RR);
    const lean = [rng.float(-0.04, 0.04), rng.float(-0.04, 0.04)];
    const h = RAIL + rng.float(-0.05, 0.06);
    p.rod(M.twig, [x, TOP - 0.1, z], [x + lean[0], TOP + h, z + lean[1]], 0.075, 5, rng.float(-0.06, 0.04), 0.065);
    p.add(vary(lump(0.09, { squash: 0.8, seed: a }), 0.04), M.twig, x + lean[0], TOP + h + 0.02, z + lean[1]);
    posts.push({ a: aa, x: x + lean[0] * 0.92, z: z + lean[1] * 0.92, top: TOP + h });
  }
  const rails = [];
  for (let k = 0; k < posts.length; k++) {
    const A = posts[k], B = posts[(k + 1) % posts.length];
    if (!A || !B) continue;
    for (const [hy, rr] of [[0.84, 0.05], [0.44, 0.04]]) {
      const ya = TOP + hy, yb = TOP + hy + rng.float(-0.04, 0.04);
      const m = [(A.x + B.x) / 2, (ya + yb) / 2 - 0.035, (A.z + B.z) / 2];
      p.rod(M.twig, [A.x, ya, A.z], m, rr, 4, rng.float(-0.04, 0.05));
      p.rod(M.twig, m, [B.x, yb, B.z], rr, 4, rng.float(-0.04, 0.05));
    }
    // a grass-twine lashing at each post
    p.add(vary(new THREE.TorusGeometry(0.09, 0.025, 3, 6).rotateX(Math.PI / 2), 0.1), M.straw, A.x, TOP + 0.84, A.z);
    rails.push({ a: [A.x, A.z], b: [B.x, B.z] });
  }
  for (const r of rails) {
    const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1];
    const len = Math.hypot(dx, dz);
    C.colliderAbs({ x: ST.x + (r.a[0] + r.b[0]) / 2, z: ST.z + (r.a[1] + r.b[1]) / 2, hw: len / 2 + 0.08, hd: 0.14, ry: Math.atan2(dz, dx), top: TOP + RAIL + 0.05, kind: 'stumpRail' });
  }

  // ---- the root door -----------------------------------------------------------------------------------
  {
    p.push(0, 0, 0, door.ry);
    const rDoor = () => 8.46;
    plankDoor(p, M, dh, rDoor, { mat: M.plank, frame: M.rootBark, boards: 6, rng, peep: gy + 1.95, frameW: 0.34 });
    doorstep(p, M, rng, { zFront: 8.55, w: 1.7, gy, stones: 3 });
    const lamp = lanternHook(p, M, rDoor, { x: dh.R + 0.62, y: gy + 2.25, out: 0.6 });
    C.lamp(p, lamp, { radius: 3.5, intensity: 2.6 });
    C.door(p, 'stump', 0, gy, 8.5 + 0.6, { w: 2.0, h: 2.62, house: 'stump' });
    // a dark hollow round the frame (the gap between the roots), so the frame sits in shade
    p.pop();
  }

  // ---- roots: buttress flares round the foot, two framing the door ---------------------------------
  const roots = [];
  const flare = (aDeg, yStart, rEnd, thick, bend = 0, seed = 0) => {
    const pts = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const r = CORE + 0.05 + (rEnd - CORE - 0.05) * t;
      const a = aDeg + bend * t * t + (vnoise(t * 3, seed, 31) - 0.5) * 3;
      const [x, z] = pt(a, r);
      const g = L.height(ST.x + x, ST.z + z);
      const y = g - 0.35 + (yStart - g + 0.35) * Math.pow(1 - t, 1.7);
      pts.push(new THREE.Vector3(x, y, z));
    }
    const g = tube(pts, (t) => thick * (1 - t * 0.72) + 0.06, 7);
    g.scale(1, 1, 1);
    p.add(tone(g, (x, y, z, nx, ny) => [ny * 0.06 + (vnoise(x * 2, z * 2 + y, 37) - 0.5) * 0.1, ny > 0.5 ? 0.25 : 0]), M.rootBark);
    const tip = pts[pts.length - 1];
    roots.push({ a: aDeg + bend, x: ST.x + tip.x, z: ST.z + tip.z, r: thick * 0.3 });
  };
  flare(DA - 21, gy + 1.5, 11.0, 0.8, -6, 1);
  flare(DA + 21, gy + 1.6, 11.2, 0.85, 7, 2);
  // the big surface roots round the west and north are the terrain's (L.ROOTS); here only short flares where it has
  // none, on the east under the stair (clear of the ramp and the trails)
  const taken = (a) => (L.ROOTS || []).some((r) => Math.abs((((r.a ?? r.angle ?? 999) - a + 540) % 360) - 180) < 16);
  for (const [a, ys, re, th, b] of [[14, 1.6, 10.6, 0.85, 6], [-30, 1.8, 10.8, 0.9, -5], [-8, 1.5, 10.4, 0.8, 4]]) if (!taken(a)) flare(a, gy + ys, re, th, b, a);

  // ---- the root ramp: a big buttress root, its flat back at the plan's ramp heights -----------------
  {
    const R = ST.ramp.pts.map((q) => [q[0] - ST.x, q[1] - ST.z, q[2]]);
    // extend: a metre past the foot (sinking into the moss) and on into the trunk at the top's height
    const f0 = R[0], f1 = R[1];
    const fd = norm2([f0[0] - f1[0], f0[1] - f1[1]]);
    const foot = [f0[0] + fd[0] * 1.3, f0[1] + fd[1] * 1.3, f0[2] - 0.45];
    const e = R[R.length - 1];
    const ed = norm2([-e[0], -e[1]]);
    const inner = [e[0] + ed[0] * 1.9, e[1] + ed[1] * 1.9, e[2]];
    const line = [foot, ...R, inner];
    const cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const total = cum[cum.length - 1];
    const along = (s) => {
      let i = 0;
      while (i < line.length - 2 && cum[i + 1] < s) i++;
      const t = clamp((s - cum[i]) / (cum[i + 1] - cum[i] || 1), 0, 1);
      const a = line[i], b = line[i + 1];
      return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, y: a[2] + (b[2] - a[2]) * t, dx: b[0] - a[0], dz: b[1] - a[1] };
    };
    const NU = 30, NV = 18;
    const B = 0.5; // the top's crown above its shoulders
    const g = paramSurface(NU, NV, (u, v) => {
      const q = along(u * total);
      const l = Math.hypot(q.dx, q.dz) || 1;
      const nx = -q.dz / l, nz = q.dx / l;
      const ground = L.height(ST.x + q.x, ST.z + q.z) - 0.4;
      const a = 1.38 * (0.85 + 0.15 * smoothstep(0, 0.25, u));
      let x, y;
      if (v < 0.2) {
        const t = v / 0.2;
        x = -a * (1.22 - 0.22 * t);
        y = ground + (q.y - B - ground) * t;
      } else if (v > 0.8) {
        const t = (1 - v) / 0.2;
        x = a * (1.22 - 0.22 * t);
        y = ground + (q.y - B - ground) * t;
      } else {
        const th = Math.PI * (1 - (v - 0.2) / 0.6);
        const c = Math.cos(th), s = Math.sin(th);
        x = a * Math.sign(c) * Math.pow(Math.abs(c), 0.5);
        y = q.y - B + B * Math.pow(Math.abs(s), 0.5);
      }
      y = Math.max(y, ground);
      // bark wrinkles along the root
      const w = (vnoise(u * 40, v * 6, 41) - 0.5) * 0.05;
      return [q.x + nx * (x + w), y + (v > 0.25 && v < 0.75 ? 0 : w), q.z + nz * (x + w)];
    }, { wrap: false, faceColor: true, vfn: (u, v, q, i, j) => [(vnoise(i * 0.5, j * 1.3, 43) - 0.5) * 0.12 + (j === 8 || j === 9 ? 0.03 : 0) - (v < 0.2 || v > 0.8 ? 0.06 : 0), v > 0.3 && v < 0.7 ? 0.35 : 0] });
    orient(g, [0, 1, 0]);
    p.add(g, M.rootBark);
    // a few moss tufts along its flanks (never on the walking top)
    for (let k = 0; k < 7; k++) {
      const u = rng.float(0.1, 0.85);
      const q = along(u * total);
      const l = Math.hypot(q.dx, q.dz) || 1;
      const side = rng.chance(0.5) ? 1 : -1;
      const x = q.x + (-q.dz / l) * side * 1.45, z = q.z + (q.dx / l) * side * 1.45;
      const s = rng.float(0.3, 0.55);
      p.add(tone(lump(s, { detail: 1, squash: 0.6, seed: k * 9 }), (px, py, pz, nx, ny) => [ny * 0.1, ny > 0.5 ? 0.5 : 0]), M.moss, x, Math.max(L.height(ST.x + x, ST.z + z), q.y - 0.7), z);
    }
  }

  // ---- the bracket-fungus stair -------------------------------------------------------------------------
  // (polish 1, Nov 29: thirty identical half-rounds in an even helix read as a zebra spring) Every tread's top is
  // still exactly its plan height and covers its plan footprint (a0..a1, r 8.35..10.9); round that the shelves vary:
  // grouped in twos and threes (a group shares a colour, rust, umber or ochre tan, and overlaps more), a bigger landing
  // shelf at the start of every few groups, each shelf's reach, bulge, lip thickness and overlap its own, now and
  // then a smaller bracket doubled under it, and moss on a few tops (tucked at the bark and the outer lip, off the
  // walking line).
  const n = ST.treads.length;
  const mats = [M.bracket, M.bracketRust || M.bracket, M.bracketTan || M.bracket];
  const groups = [];
  {
    let i = 0, g = 0;
    while (i < n) {
      const len = Math.min(n - i, [2, 3, 2, 3, 3, 2][g % 6]);
      groups.push({ i0: i, len, mat: mats[[0, 1, 2, 0, 2, 1, 1][g % 7]], landing: g % 3 === 1, tint: rng.float(-0.04, 0.05) });
      i += len;
      g++;
    }
  }
  const mossTops = [];
  for (const G of groups) {
    for (let j = 0; j < G.len; j++) {
      const i = G.i0 + j;
      const t = ST.treads[i];
      const last = i === n - 1;
      const big = G.landing && j === 0;
      // overlap into the next tread's angles: more inside a group, less between groups (a visible break)
      const ext = last ? 0 : j < G.len - 1 ? rng.float(2.6, 4.2) : rng.float(0.4, 1.4);
      const bow = rng.float(0.5, 1.4);
      const B = big ? rng.float(1.1, 1.55) : rng.float(0.15, 0.85);
      const reach = big ? 11.1 : rng.float(10.85, 11.05);
      const lobe = (s) => (last ? Math.pow(Math.sin(Math.PI * s), 0.7) : s <= 0.62 ? Math.pow(Math.sin((Math.PI * s) / 0.62), big ? 0.5 : 0.7) : -0.9 * ((s - 0.62) / 0.38));
      const th0 = big ? rng.float(1.25, 1.5) : rng.float(0.8, 1.2);
      const pinch = rng.float(0.35, 0.55);
      shelf(p, M, {
        phi: (s, w) => (t.a0 + bow * Math.sin(Math.PI * w) * (1 - s) * (1 - s) + (t.a1 - ext - t.a0) * s) * D2R,
        rho: (s, w) => 8.05 + (reach + B * lobe(s) - 8.05) * w,
        y: t.y,
        thick: (w) => th0 * (1 - pinch * w),
        back: last,
        seed: i * 7 + 3,
        tint: G.tint + rng.float(-0.03, 0.03),
        rng,
        mat: G.mat,
        nw: big ? 14 : 12,
      });
      // a smaller bracket doubled under it (a fungus growing in tiers), within this tread's own angles
      if (!last && (big || rng.chance(0.22))) {
        const am = (t.a0 + t.a1) / 2, half = Math.abs(t.a1 - t.a0) * rng.float(0.7, 1.1);
        const R2 = rng.float(0.9, 1.5);
        shelf(p, M, {
          phi: (s) => (am + (2 * s - 1) * half) * D2R,
          rho: (s, w) => 8.05 + w * (R2 * Math.sqrt(Math.max(0.02, 1 - (2 * s - 1) ** 2)) + 0.3),
          y: t.y - th0 - rng.float(0.25, 0.45),
          thick: (w) => 0.5 - 0.25 * w,
          back: true,
          front: true,
          seed: i * 13 + 5,
          tint: G.tint - 0.03,
          rng,
          ns: 7,
          nw: 6,
          mat: mats[(mats.indexOf(G.mat) + 1) % 3],
        });
      }
      // moss on a few tops: at the bark, or out on the lip of a landing
      if (rng.chance(big ? 0.9 : 0.28)) {
        const a = lerp(t.a0, t.a1, rng.float(0.2, 0.8));
        const r = big && rng.chance(0.6) ? reach + B * 0.5 : rng.float(8.15, 8.45);
        const [x, z] = pt(a, r);
        mossTops.push([x, t.y, z, big ? rng.float(0.45, 0.7) : rng.float(0.28, 0.42)]);
      }
    }
  }
  for (const [k, [x, y, z, sz]] of mossTops.entries())
    p.add(tone(lump(sz, { detail: 1, squash: 0.3, seed: 300 + k * 7 }), (px, py, pz, nx, ny) => [ny * 0.1, ny > 0.4 ? 0.45 : 0]), M.moss, x, y - 0.02, z);
  // a few more brackets on the south and west faces (not walkable), in tiers
  const deco = [];
  for (const [ac, y, R] of [[150, 5.2, 1.5], [158, 4.5, 1.05], [176, 7.6, 1.3], [205, 6.1, 1.6], [214, 5.5, 1.0], [262, 8.4, 1.4], [292, 4.2, 1.2], [128, 8.8, 1.1]]) {
    const half = (R / CORE) / D2R;
    shelf(p, M, {
      phi: (s) => (ac + (2 * s - 1) * half) * D2R,
      rho: (s, w) => 8.05 + w * (R * 0.95 * Math.sqrt(Math.max(0.02, 1 - (2 * s - 1) ** 2)) + 0.25),
      y,
      thick: (w) => 0.55 - 0.3 * w,
      back: true,
      front: true,
      seed: ac,
      rng,
      ns: 8,
      nw: 7,
      mat: mats[Math.round(ac / 7) % 3],
    });
    const [x, z] = pt(ac, CORE + R * 0.6);
    deco.push([x, y + 0.04, z]);
  }

  // ---- autumn leaves on the top ------------------------------------------------------------------------
  for (let k = 0; k < 6; k++) {
    const a = rng.float(0, TAU), r = rng.float(1.2, 6.8);
    const x0 = Math.cos(a) * r, z0 = Math.sin(a) * r, t = rng.float(0, TAU);
    const len = rng.float(1.1, 1.55);
    const place = (lx, ly) => ({ p: [x0 + Math.cos(t) * lx - Math.sin(t) * ly, TOP + 0.01, z0 + Math.sin(t) * lx + Math.cos(t) * ly], n: [0, 1, 0] });
    C.leaf(p, leafGeom(len, len * rng.float(0.5, 0.62), rng.chance(0.5) ? 'oak' : 'beech', place, { seed: k, gold: rng.float(0, 1), curl: rng.float(0.1, 0.2) }));
  }

  // ---- anchors, perches ------------------------------------------------------------------------------------
  const w = (x, y, z) => [+(ST.x + x).toFixed(3), +y.toFixed(3), +(ST.z + z).toFixed(3)];
  const gaps = GAPS.map((g) => {
    const [x, z] = pt(g.a, 7.6);
    return { kind: g.kind, a: g.a, w: g.w, x: +(ST.x + x).toFixed(3), y: TOP, z: +(ST.z + z).toFixed(3) };
  });
  const postPerches = posts.filter(Boolean).filter((q, k) => k % 6 === 1).map((q) => w(q.x, q.top + 0.08, q.z));
  for (const [k, q] of postPerches.entries()) C.perchAbs(`stump:post${k}`, q, 'post');
  const mossPerches = mossAt.filter((q, k) => k % 9 === 4).slice(0, 3).map((q) => w(q[0], q[1], q[2]));
  for (const [k, q] of mossPerches.entries()) C.perchAbs(`stump:moss${k}`, q, 'moss');
  for (const [k, q] of deco.slice(0, 4).entries()) C.perchAbs(`stump:bracket${k}`, w(q[0], q[1], q[2]), 'bracket');
  // the weathered edge is walkable too (the plan's top ends at r 8.25 and its treads start at 8.35: this joins them
  // where the stair arrives, and lets a hero walk out to the lip at the launch gap)
  C.surface((x, z) => {
    const dx = x - ST.x, dz = z - ST.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 8.2 * 8.2 || d2 > 8.56 * 8.56) return null;
    return topY(Math.sqrt(d2));
  });
  C.solidAbs({ kind: 'stump', house: 'stump', x: ST.x, z: ST.z, r: ST.r + 0.3, y0: -1, y1: TOP + 0.1 });
  C.poolAbs({ x: ST.x, z: ST.z, rx: ST.r + 1.6, rz: ST.r + 1.6, solid: 0.6, strength: 0.8 });

  return {
    x: ST.x, z: ST.z, r: ST.r, top: TOP,
    door: C.D.doors.stump,
    topPoint: { x: ST.x, y: TOP, z: ST.z },
    launch: { x: L.SITES.launch.x, y: TOP, z: L.SITES.launch.z },
    gaps,
    rail: { r: RR, h: RAIL, posts: posts.filter(Boolean).map((q) => w(q.x, q.top, q.z)) },
    roots,
    perches: [...postPerches, ...mossPerches],
    brackets: deco.map((q) => w(q[0], q[1], q[2])),
    stats: { plates },
  };
}

function norm2(v) {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
}
function circleTris(x, y, z, r, n) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * TAU, a1 = ((k + 1) / n) * TAU;
    out.push([x, y, z], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r]);
  }
  return out;
}

/**
 * A bracket fungus shelf on the trunk (stump frame): plan shape phi(s, w), rho(s, w) for s 0..1 across (0 the front
 * edge) and w 0..1 out from the bark; its flat top at y (with ridges of a centimetre or two), thickness thick(w).
 * The top is banded parallel to the margin with a cream growing edge; the rounded lip shows the bands again; the
 * underside is pale pores. `back` / `front` close the back and front edges (a stair shelf's back hides under the
 * next tread).
 */
function shelf(p, M, { phi, rho, y, thick, back = false, front = true, seed = 0, rng, ns = 6, nw = 12, tint = 0, mat = null }) {
  const MB = mat || M.bracket;
  const P = (s, w, dy = 0) => {
    const a = phi(s, w), r = rho(s, w);
    return [Math.cos(a) * r, y + dy, Math.sin(a) * r];
  };
  const margin = (s, w) => (1 - w) * (rho(s, 1) - rho(s, 0));
  const band = (s, w) => {
    const d = margin(s, w);
    if (d < 0.22) return [0.06 + tint, 1];
    const b = Math.floor((d - 0.22) / 0.26 + vnoise(s * 3, seed, 47) * 0.6);
    return [[0.07, -0.1, 0.02, -0.15, 0.05, -0.05][b % 6] + tint, b % 3 === 1 ? 0.3 : 0];
  };
  // the top (up)
  const top = paramSurface(nw, ns, (u, v) => {
    const r = P(v, u, 0.016 * Math.sin(u * 30 + seed));
    return r;
  }, { wrap: false, faceColor: true, vfn: (u, v) => band(v, u) });
  p.add(orient(top, [0, 1, 0]), MB);
  // the underside (down): pores, inset under the lip
  const bot = paramSurface(nw, ns, (u, v) => {
    const a = phi(0.04 + v * 0.92, u * 0.94), r = rho(0.04 + v * 0.92, u) - 0.16 * u;
    return [Math.cos(a) * r, y - thick(u), Math.sin(a) * r];
  }, { wrap: false, vfn: (u) => [-0.05 + u * 0.08, 0] });
  p.add(orient(bot, [0, -1, 0]), M.pore);
  // the lip: round the front edge, the outer edge and (if open) the back edge, top to underside with a bulge
  const edges = [];
  if (front) edges.push({ n: nw, sw: (k) => [0, k / nw], out: (s, w) => tangent(phi, rho, s, w, -1) });
  edges.push({ n: ns, sw: (k) => [k / ns, 1], out: (s, w) => radialOut(phi, s, w) });
  if (back) edges.push({ n: nw, sw: (k) => [1, 1 - k / nw], out: (s, w) => tangent(phi, rho, s, w, 1) });
  const T = [0, 0.14, 0.4, 0.72, 1], BULGE = [0, 0.1, 0.15, 0.08, 0];
  for (const e of edges) {
    const g = paramSurface(4, e.n, (u, v) => {
      const k = Math.round(u * 4);
      const [s, w] = e.sw(Math.round(v * e.n));
      const a = P(s, w);
      const sb = 0.04 + s * 0.92;
      const ab = phi(sb, w * 0.94), rb = rho(sb, w) - 0.16 * w;
      const b = [Math.cos(ab) * rb, y - thick(w), Math.sin(ab) * rb];
      const o = e.out(s, w);
      const t = T[k];
      return [a[0] + (b[0] - a[0]) * t + o[0] * BULGE[k], a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + o[1] * BULGE[k]];
    }, { wrap: false, faceColor: true, vfn: (u, v, q, i) => [[0.06, 0.1, -0.04, -0.14][i] + tint + (vnoise(v * 9, seed, 49) - 0.5) * 0.06, i === 1 ? 1 : i === 2 ? 0.25 : 0] });
    // face outward: against the edge's outward direction at its middle
    const mid = e.sw(Math.floor(e.n / 2));
    const o = e.out(mid[0], mid[1]);
    p.add(orient(g, [o[0], 0, o[1]]), MB);
  }
}
function radialOut(phi, s, w) {
  const a = phi(s, w);
  return [Math.cos(a), Math.sin(a)];
}
/** the horizontal direction of growing s (sign 1) or of falling s (sign -1), at a point of the shelf */
function tangent(phi, rho, s, w, sign) {
  const e = 0.01;
  const a0 = phi(Math.max(0, s - e), w), a1 = phi(Math.min(1, s + e), w);
  const r0 = rho(Math.max(0, s - e), w), r1 = rho(Math.min(1, s + e), w);
  const dx = Math.cos(a1) * r1 - Math.cos(a0) * r0, dz = Math.sin(a1) * r1 - Math.sin(a0) * r0;
  const l = Math.hypot(dx, dz) || 1;
  return [(sign * dx) / l, (sign * dz) / l];
}
