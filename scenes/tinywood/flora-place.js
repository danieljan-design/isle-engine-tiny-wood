import * as THREE from 'three';
import { LAYER_SHADOW } from '../../engine/core.js';
import { Rng, fbm, vnoise, smoothstep, clamp } from '../../engine/noise.js';
import { spread, baseHeight } from '../homestead/flora-place.js';

// Where Tiny Wood's plants grow (flora module), and the instancing batch that draws them.
//
// Fields (built once from the plan, a 0.5 m grid over the clod): `res` the plan's reserved ground (L.reserved with no
// margin: houses, the green, trails, the puddle, the docks, the ring, the stump, the bridge, the rift, the web, the
// clocks...), `dist` the metres to the nearest reserved cell, and `hard` where nothing small may grow either (water,
// the trails' packed soil, the green's soil, sand, the stump, the bridge). planFlora() lays every plant out on the
// plan's zones (L.zones.grass, clover, fern, flowers, litter, needles, bramble) with natural clumps and clearings.
//
// The grass is this world's forest and the camera looks down at 30 degrees, so a tuft h metres tall hides the ground
// up to 1.73 h behind it. Every tall thing (grass, ferns) is grown no taller than what keeps the plan's reserved ground
// in sight from the default camera (az 45, strict), and mostly in sight from the other three turns (135 and 315 at
// 1.6x, 225 at 2.2x): sightCap(). So the trails, the play areas and the near side of each place stay open, and the
// grass stands thickest round the clearings' far sides, at the back and on the rim.
//
// Seeded streams only (one per kind), so the same URL gives the same wood.

const TAU = Math.PI * 2;
const SQ3 = Math.sqrt(3);

export function makeFields(L) {
  const B = L.BOUNDS;
  const step = 0.5;
  const x0 = B.x0, z0 = B.z0;
  const nx = Math.round((B.x1 - B.x0) / step) + 1, nz = Math.round((B.z1 - B.z0) / step) + 1;
  const N = nx * nz;
  const res = new Uint8Array(N); // reserved (plants keep their feet off it)
  const sight = new Uint8Array(N); // reserved ground that must stay in sight (not the rim, the boulders or the roots)
  const hard = new Uint8Array(N); // not moss: nothing small grows there either
  const PEB = L.PEBBLES || [];
  const scenery = (x, z) => {
    for (const p of PEB) if (Math.hypot(x - p.x, z - p.z) < p.r) return true;
    return L.rootDist ? L.rootDist(x, z) < 0.15 : false;
  };
  const kind = (x, z) => {
    // 0 free, 1 reserved scenery (rim, boulders, roots), 2 reserved and in sight
    if (L.edgeDist(x, z) < 2.2) return L.reserved(x, z, 0) ? 1 : 0;
    if (!L.reserved(x, z, 0)) return 0;
    return scenery(x, z) && !reservedPlain(L, x, z) ? 1 : 2;
  };
  // a coarse pass (1 m): the plan's reserved() is slowish, so the fine grid asks it only where the coarse one is
  // mixed
  const cnx = Math.ceil(nx / 2) + 1, cnz = Math.ceil(nz / 2) + 1;
  const C = new Uint8Array(cnx * cnz);
  for (let j = 0; j < cnz; j++) for (let i = 0; i < cnx; i++) C[j * cnx + i] = kind(x0 + i * 2 * step, z0 + j * 2 * step);
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * step;
    const cj = j >> 1, cj1 = Math.min(cnz - 1, cj + (j & 1));
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * step;
      const ci = i >> 1, ci1 = Math.min(cnx - 1, ci + (i & 1));
      const a = C[cj * cnx + ci], b = C[cj * cnx + ci1], c = C[cj1 * cnx + ci], d = C[cj1 * cnx + ci1];
      const k = a === b && a === c && a === d ? a : kind(x, z);
      const q = j * nx + i;
      res[q] = k > 0 ? 1 : 0;
      sight[q] = k === 2 ? 1 : 0;
    }
  }
  // hard ground: what the plan says is not moss (soil, sand, water, wood, fungus, stone), and off the clod
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * step;
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i;
      const x = x0 + i * step;
      if (L.edgeDist(x, z) < 0.3) { hard[q] = 1; continue; }
      if (!res[q]) continue;
      const s = L.surfaceAt(x, z);
      hard[q] = s === 'moss' || s === 'leaf' ? 0 : 1;
    }
  }
  const dist = chamfer(res, nx, nz, step); // metres to reserved ground (feet)
  const distS = chamfer(sight, nx, nz, step); // metres to ground that must stay in sight (blades arching over)
  const cell = (x, z) => {
    const i = Math.round((x - x0) / step), j = Math.round((z - z0) / step);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return -1;
    return j * nx + i;
  };
  return {
    step, nx, nz, x0, z0, res, hard, dist, distS, sight,
    isRes: (x, z) => { const k = cell(x, z); return k < 0 ? true : res[k] === 1; },
    isHard: (x, z) => { const k = cell(x, z); return k < 0 ? true : hard[k] === 1; },
    isSight: (x, z) => { const k = cell(x, z); return k < 0 ? false : sight[k] === 1; },
    distRes: (x, z) => { const k = cell(x, z); return k < 0 ? 0 : dist[k]; },
    distSight: (x, z) => { const k = cell(x, z); return k < 0 ? 99 : distS[k]; },
  };
}

/** the plan's reserved ground without the boulders and roots (layout.js reserved() adds those to its base) */
function reservedPlain(L, x, z) {
  // reserved() = base || roots || pebbles: test the base by asking with the scenery out of the way is not possible
  // from outside, so check the base's parts that matter for sight: trails, places, houses, water, structures
  const S = L.SITES;
  const p = L.pathAt(x, z);
  if (p && p.d < p.w + 0.35) return true;
  if (L.houseAt(x, z, 0.6)) return true;
  if (L.puddleE(x, z) < 1.06) return true;
  const near = (s, r) => s && Math.hypot(x - s.x, z - s.z) < r;
  if (near(S.green, S.green.r) || near(S.fairyRing, S.fairyRing.r + 0.8) || near(S.stump, S.stump.r + 2.6) || near(S.anthill, S.anthill.r + 0.8)) return true;
  if (near(S.dockE, 2.2) || near(S.dockW, 2.2) || near(S.toadRock, S.toadRock.r + 0.4) || near(S.eggNest, S.eggNest.r + 0.6) || near(S.elder, 1.2)) return true;
  for (const D of L.DANDELIONS) if (D.on === 'moss' && near(D, 1.6)) return true;
  return false;
}

/** two-pass chamfer distance (metres) to the set cells */
function chamfer(set, nx, nz, step) {
  const dist = new Float32Array(nx * nz);
  for (let k = 0; k < dist.length; k++) dist[k] = set[k] ? 0 : 1e4;
  const a = step, d = step * Math.SQRT2;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    let v = dist[k];
    if (i > 0) v = Math.min(v, dist[k - 1] + a);
    if (j > 0) {
      v = Math.min(v, dist[k - nx] + a);
      if (i > 0) v = Math.min(v, dist[k - nx - 1] + d);
      if (i < nx - 1) v = Math.min(v, dist[k - nx + 1] + d);
    }
    dist[k] = v;
  }
  for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const k = j * nx + i;
    let v = dist[k];
    if (i < nx - 1) v = Math.min(v, dist[k + 1] + a);
    if (j < nz - 1) {
      v = Math.min(v, dist[k + nx] + a);
      if (i < nx - 1) v = Math.min(v, dist[k + nx + 1] + d);
      if (i > 0) v = Math.min(v, dist[k + nx - 1] + d);
    }
    dist[k] = v;
  }
  return dist;
}

// the four camera turns: the ground direction a tall thing hides (the view's forward), and how much of what is behind
// it may be covered there (1 = none: the default view)
const VIEWS = [45, 135, 225, 315].map((az) => {
  const a = (az * Math.PI) / 180;
  return { az, fx: -Math.sin(a), fz: -Math.cos(a), rx: Math.cos(a), rz: -Math.sin(a), lax: az === 45 ? 1 : az === 225 ? 2.2 : 1.6 };
});

/**
 * The tallest a thing at (x, z) about `wide` metres across may grow (its top, in metres above its foot) and still
 * leave the reserved ground behind it in sight from each camera turn. extra: other points to keep in sight
 * ([{ x, z, h }]: a point h metres up).
 */
export function sightCap(F, x, z, wide, maxH = 10, extra = null) {
  let cap = maxH;
  const lat = [-wide * 0.5, 0, wide * 0.5];
  for (const v of VIEWS) {
    const sMax = Math.min(cap * v.lax, maxH) * SQ3 + 1;
    for (let s = 0.5; s <= sMax; s += 0.75) {
      let hit = false;
      for (const l of lat) {
        const qx = x + v.fx * s + v.rx * l, qz = z + v.fz * s + v.rz * l;
        if (F.isSight(qx, qz)) { hit = true; break; }
      }
      if (hit) {
        cap = Math.min(cap, (Math.max(0, s - 0.9) / SQ3) * v.lax);
        break;
      }
    }
    if (extra) for (const p of extra) {
      const dx = p.x - x, dz = p.z - z;
      const s = dx * v.fx + dz * v.fz, l = Math.abs(dx * v.rx + dz * v.rz);
      if (s > 0 && l < wide * 0.5 + (p.r ?? 1)) cap = Math.min(cap, ((Math.max(0, s - 0.9) / SQ3) + (p.h ?? 0)) * v.lax);
    }
  }
  return cap;
}

/** metres from (x, z) to the sight ground straight away from the default camera (az 45), up to `max` (else
 *  Infinity): how far in front of a trail or place a thing stands */
export function nearFront(F, x, z, max = 19) {
  const v = VIEWS[0];
  for (let s = 0.5; s <= max; s += 0.75) {
    for (const l of [-1.2, 0, 1.2]) if (F.isSight(x + v.fx * s + v.rx * l, z + v.fz * s + v.rz * l)) return s;
  }
  return Infinity;
}

/**
 * The layout of every plant. models: { tufts: [{ top, reach }], ferns: [{ top, reach }] } (the model sizes, so the
 * big ones keep their blades off the trails and out of the sightlines). Returns lists of items { x, z, ry, s, v,
 * light, blend, ... } per kind, and `stalks` (the web's and the laundry's stems).
 */
export function planFlora(L, F, H, models) {
  const S = L.SITES;
  const B = L.BOUNDS;
  const out = { tufts: [], clover: [], flowers: [], ferns: [], moss: [], fine: [], leaves: [], autumnLeaves: [], needles: [], petals: [], mush: [], hop: [], fairy: [], stalks: [] };
  const taken = []; // trunks and crowns standing: { x, z, r }
  const grid = new Map();
  const gk = (x, z) => `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
  const take = (x, z, r) => {
    const k = gk(x, z);
    if (!grid.has(k)) grid.set(k, []);
    const t = { x, z, r };
    grid.get(k).push(t);
    taken.push(t);
  };
  const near = (x, z, r) => {
    const gx = Math.floor(x / 6), gz = Math.floor(z / 6);
    for (let j = gz - 1; j <= gz + 1; j++) for (let i = gx - 1; i <= gx + 1; i++) {
      const list = grid.get(`${i},${j}`);
      if (list) for (const t of list) if (Math.hypot(t.x - x, t.z - z) < t.r + r) return true;
    }
    return false;
  };
  const inClod = (x, z, m) => L.edgeDist(x, z) > m;
  // (polish 1, the cast builder: the near bank hid the rift's floor at the twig bridge) does a plant h metres tall at
  // (x, z) stand in front of the rift's floor from the default turn (the floor within the ground it hides behind it)?
  const riftAt = L.riftAt || L.RIFT?.at || null;
  const hidesRift = (x, z, h) => {
    if (!riftAt) return false;
    const v = VIEWS[0];
    const reach = 1.8 * h + 1.2;
    for (let t = 0; t <= reach; t += 0.6) if (riftAt(x + v.fx * t, z + v.fz * t).cut > 0.25) return true;
    return false;
  };

  // ---- the stalks: the web hangs between two grass stems, the laundry line between two more ----
  {
    const w = S.web;
    const c = Math.cos(w.ry), s = Math.sin(w.ry);
    const ends = [-1, 1].map((sg) => {
      const lx = sg * (w.w / 2 + 0.25);
      return { x: w.x + lx * c, z: w.z - lx * s };
    });
    ends.forEach((p, i) => { out.stalks.push({ id: i ? 'webE' : 'webW', x: p.x, z: p.z, H: 10.5, r: 0.2 }); take(p.x, p.z, 0.8); });
    const la = S.laundry;
    if (la?.a && la?.b) {
      out.stalks.push({ id: 'laundryA', x: la.a.x, z: la.a.z, H: 7.2, r: 0.16 });
      out.stalks.push({ id: 'laundryB', x: la.b.x, z: la.b.z, H: 7.2, r: 0.16 });
      take(la.a.x, la.a.z, 0.6);
      take(la.b.x, la.b.z, 0.6);
    }
  }
  // the bramble's thicket and the clocks are taken first
  take(S.bramble.x, S.bramble.z, S.bramble.r * 1.25);
  // the bramble and its ripest berry stay in sight of the tall plants (the frog has to see it to reach it)
  const keepPts = [{ x: S.bramble.x, z: S.bramble.z, h: 1.5, r: S.bramble.r * 0.8 }, { x: S.berries.x, z: S.berries.z, h: 2.5, r: 1.2 }];
  for (const D of L.DANDELIONS) take(D.x, D.z, 1.4);

  // ---- ferns: the west rim's bank, in loose groups ----
  // (every test runs inside the spread's accept, so a spot that fails never blocks its neighbours)
  {
    const rng = new Rng(9101);
    const fm = models.ferns;
    const fit = new Map();
    const pts = spread({ x0: B.x0, z0: B.z0, x1: B.x1, z1: B.z1, r: 3.4, rng, accept: (x, z) => {
      const w = L.zones.fern(x, z);
      if (w < 0.08 || rng.next() > w * 2.4 || !inClod(x, z, 2) || F.distRes(x, z) < 1.0) return false;
      const s0 = rng.float(0.82, 1.1);
      for (let v = w > 0.55 ? fm.length - 1 : w > 0.3 ? Math.max(0, fm.length - 2) : 0; v >= 0; v--) {
        const md = fm[v];
        if (F.distSight(x, z) < md.reach * s0 * 0.3 + 0.8) continue;
        if (near(x, z, md.reach * s0 * 0.28)) continue;
        if (Math.hypot(x - S.bramble.x, z - S.bramble.z) < S.bramble.r * 1.1 + md.reach * s0 * 0.75) continue;
        if (sightCap(F, x, z, md.reach * s0 * 0.75, 12, keepPts) < md.top * s0 * 0.85) continue;
        fit.set(`${x},${z}`, { v, s0 });
        return true;
      }
      return false;
    } });
    for (const [x, z] of pts) {
      const { v, s0 } = fit.get(`${x},${z}`);
      const md = fm[v];
      out.ferns.push({ x, z, ry: rng.float(0, TAU), s: s0, v, light: rng.float(-0.04, 0.04), top: md.top * s0, reach: md.reach * s0 });
      take(x, z, md.reach * s0 * 0.4);
    }
  }

  // ---- grass tufts: the forest ----
  {
    const rng = new Rng(9203);
    const tm = models.tufts; // sorted short to tall
    const clump = (x, z) => fbm(x * 0.09 + 3, z * 0.09 - 7, 2, 911);
    const fit = new Map();
    const pts = spread({ x0: B.x0, z0: B.z0, x1: B.x1, z1: B.z1, r: 2.15, rng, accept: (x, z) => {
      const w = L.zones.grass(x, z);
      if (w < 0.05) return false;
      const p = Math.pow(w, 0.85) * (0.4 + 0.6 * smoothstep(0.28, 0.5, clump(x, z)));
      if (rng.next() > p * 2.0) return false;
      if (!inClod(x, z, 1.6) || F.distRes(x, z) < 0.9 || near(x, z, 0.9)) return false;
      const dres = F.distSight(x, z);
      // (polish 1: a band of tall grass filled the lower third of every play frame) the camera side of the trails and
      // places stays open from the default turn: no tall tufts within about 13 m in front of them (fewer out to 24),
      // so the near ground is moss, clover and flowers and the tall clumps stand behind the paths and on the rim
      if (L.edgeDist(x, z) > 7) {
        const nf = nearFront(F, x, z, 24);
        if (nf < 13 || rng.next() < (24 - nf) / 11) return false;
      }
      if (hidesRift(x, z, 5)) return false;
      // big where the zone is thick, smaller at its edges
      const s = rng.float(0.86, 1.12);
      for (let v = Math.min(tm.length - 1, Math.floor(clamp(w * 1.15 + rng.float(-0.25, 0.2)) * tm.length)); v >= 0; v--) {
        const md = tm[v];
        const reach = md.reach * s, top = md.top * s;
        if (dres < reach * 0.62 + 0.4) continue; // blades arch over the trail a little at most
        if (sightCap(F, x, z, reach * 1.1, 10.5, keepPts) < top) continue;
        fit.set(`${x},${z}`, { v, s, top, reach });
        return true;
      }
      return false;
    } });
    for (const [x, z] of pts) {
      const f = fit.get(`${x},${z}`);
      out.tufts.push({ x, z, ry: rng.float(0, TAU), s: f.s, v: f.v, light: rng.float(-0.06, 0.05), blend: rng.chance(0.28) ? 1 : 0, top: f.top, reach: f.reach, seeds: rng.chance(0.42) });
      take(x, z, 0.75 + f.reach * 0.15);
    }
  }

  // ---- the rim's crown of very tall grass (polish 1, the critic's M1): clumps of 10 to 14 m blades arching out over
  // the clouds all round the rim, with gaps between the clumps so the places stay in view; tallest at the back from
  // the default turn (the north and the west), shorter and sparser on the near side, never on the fern bank, a trail's
  // end or the rift, and never taller than keeps the trails behind them in sight (relaxed: they lean outwards) ----
  out.crown = [];
  {
    const rng = new Rng(9241);
    const C = L.CENTRE || { x: 0, z: -1 };
    const n = 180;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng.float(-0.01, 0.01);
      // clumps and gaps round the rim
      const clump = fbm(Math.cos(a) * 2.2 + 11, Math.sin(a) * 2.2 - 4, 2, 941);
      if (clump < 0.42) continue;
      const back = 0.5 + 0.5 * Math.cos(a - 1.25 * Math.PI); // 1 at the north-west (the back from az 45)
      if (rng.next() > 0.45 + 0.55 * back) continue;
      const r0 = L.rimRadius ? L.rimRadius(a) : 52;
      const d = rng.float(1.3, 3.0);
      const x = C.x + Math.cos(a) * (r0 - d), z = C.z + Math.sin(a) * (r0 - d);
      // (the rim's lip is reserved ground, but not the trails or the places: keep off those only)
      if (!inClod(x, z, 0.9) || F.distSight(x, z) < 3.5 || F.isSight(x, z)) continue;
      if (L.zones.fern(x, z) > 0.25 || near(x, z, 0.3) || hidesRift(x, z, 7)) continue;
      const want = (9.5 + 4.5 * back) * rng.float(0.82, 1.08);
      const cap = sightCap(F, x, z, 2.5, 15, keepPts) * 1.35;
      const H0 = Math.min(want, cap);
      if (H0 < 7) continue;
      out.crown.push({ x, z, a, H: H0, light: rng.float(-0.05, 0.05), blend: rng.chance(0.3) ? 1 : 0, ry: -a + rng.float(-0.3, 0.3) });
      take(x, z, 1.0);
    }
  }

  // ---- clover: the meadow, patches elsewhere ----
  {
    const rng = new Rng(9307);
    const pts = spread({ x0: B.x0, z0: B.z0, x1: B.x1, z1: B.z1, r: 1.55, rng, accept: (x, z) => {
      const w = L.zones.clover(x, z);
      return w > 0.1 && rng.next() < w * 1.25 && inClod(x, z, 2) && F.distRes(x, z) >= 0.9 && !F.isHard(x, z) && !near(x, z, 0.5);
    } });
    for (const [x, z] of pts) {
      if (!inClod(x, z, 2)) continue;
      if (F.distRes(x, z) < 0.9 || F.isHard(x, z)) continue;
      if (near(x, z, 0.5) || hidesRift(x, z, 2.2)) continue;
      const w = L.zones.clover(x, z);
      out.clover.push({ x, z, ry: rng.float(0, TAU), s: rng.float(0.85, 1.15) * (0.85 + 0.2 * w), v: rng.int(0, 5), light: rng.float(-0.05, 0.05) });
      take(x, z, 0.4);
    }
  }

  // ---- flowers: daisies and buttercups in the meadow and round the hamlet, a few yellow dandelions ----
  {
    const rng = new Rng(9409);
    const pts = spread({ x0: B.x0, z0: B.z0, x1: B.x1, z1: B.z1, r: 2.1, rng, accept: (x, z) => {
      const w = L.zones.flowers(x, z);
      return w > 0.08 && rng.next() < w * 1.3 && inClod(x, z, 2) && F.distRes(x, z) >= 0.7 && !F.isHard(x, z) && !near(x, z, 0.45);
    } });
    let dand = 0;
    for (const [x, z] of pts) {
      if (!inClod(x, z, 2)) continue;
      if (F.distRes(x, z) < 0.7 || F.isHard(x, z)) continue;
      if (near(x, z, 0.45) || hidesRift(x, z, 2.2)) continue;
      const roll = rng.next();
      const kind = roll < 0.5 ? 'daisy' : roll < 0.88 ? 'buttercup' : dand < 14 ? 'dandelion' : 'daisy';
      if (kind === 'dandelion') dand++;
      out.flowers.push({ x, z, kind, ry: rng.float(-0.9, 0.9) + Math.PI * 0.25, s: rng.float(0.85, 1.15), v: rng.int(0, 2), light: rng.float(-0.04, 0.05), spring: false });
      take(x, z, 0.4);
    }
    // spring's extra flowers (shown in spring only): a second, looser sowing over the moss
    const rs = new Rng(9413);
    const sp = spread({ x0: B.x0, z0: B.z0, x1: B.x1, z1: B.z1, r: 3.2, rng: rs, accept: (x, z) => {
      const w = Math.max(L.zones.flowers(x, z) * 0.6, L.zones.clover(x, z) * 0.4, 0.12 * (1 - L.zones.grass(x, z)));
      return rs.next() < w;
    } });
    for (const [x, z] of sp) {
      if (!inClod(x, z, 2.5)) continue;
      if (F.distRes(x, z) < 0.8 || F.isHard(x, z) || near(x, z, 0.5) || hidesRift(x, z, 2.2)) continue;
      const roll = rs.next();
      out.flowers.push({ x, z, kind: roll < 0.5 ? 'daisy' : roll < 0.8 ? 'buttercup' : 'dandelion', ry: rs.float(-0.9, 0.9) + Math.PI * 0.25, s: rs.float(0.8, 1.05), v: rs.int(0, 2), light: rs.float(-0.04, 0.05), spring: true });
    }
  }

  // ---- the little things on the moss: a jittered grid, every square metre something ----
  {
    const rng = new Rng(9511);
    const cell = 1.25;
    for (let z = B.z0; z < B.z1; z += cell) {
      for (let x = B.x0; x < B.x1; x += cell) {
        const px = x + rng.float(0, cell), pz = z + rng.float(0, cell);
        const r1 = rng.next(), r2 = rng.next(), r3 = rng.next();
        if (!inClod(px, pz, 0.8) || F.isHard(px, pz)) continue;
        const lit = L.zones.litter(px, pz), nd = L.zones.needles(px, pz);
        const n = vnoise(px * 0.3 + 2, pz * 0.3 - 1, 917);
        const ry = r2 * TAU;
        const light = (r3 - 0.5) * 0.1;
        // cushions where the noise is high, star moss in its own patches, seedlings, lichen and seeds between
        if (n > 0.56 && r1 < 0.4 * (1 - lit * 0.6) * (1 - nd * 0.6)) out.moss.push({ x: px, z: pz, ry, s: 0.75 + n * 0.6, v: Math.floor(r3 * 4), light });
        else if (n < 0.42 && r1 < 0.45 * (1 - lit * 0.5)) out.fine.push({ x: px, z: pz, ry, s: 0.8 + r3 * 0.45, kind: 'star', v: Math.floor(r3 * 3), light });
        else if (r1 < 0.55) out.fine.push({ x: px, z: pz, ry, s: 0.85 + r3 * 0.3, kind: r2 < 0.5 ? 'sprout' : r2 < 0.68 ? 'lichen' : 'crumbs', v: Math.floor(r3 * 3), light });
      }
    }
  }

  // ---- fallen leaves: big oak and beech leaves where the litter lies thick; autumn's fresh fall everywhere ----
  {
    const rng = new Rng(9613);
    const pts = spread({ x0: B.x0, z0: B.z0, x1: B.x1, z1: B.z1, r: 1.5, rng, accept: (x, z) => {
      const w = L.zones.litter(x, z);
      return w > 0.12 && rng.next() < w * 1.4;
    } });
    for (const [x, z] of pts) {
      if (!inClod(x, z, 1.2) || F.isHard(x, z)) continue;
      out.leaves.push({ x, z, ry: rng.float(0, TAU), s: rng.float(0.85, 1.2), v: rng.int(0, 3), light: rng.float(-0.08, 0.06), blend: rng.chance(0.45) ? 1 : 0 });
    }
    const ra = new Rng(9617);
    const pa = spread({ x0: B.x0, z0: B.z0, x1: B.x1, z1: B.z1, r: 2.4, rng: ra, accept: () => ra.next() < 0.55 });
    for (const [x, z] of pa) {
      if (!inClod(x, z, 1.2) || F.isHard(x, z) || L.waterDepthAt(x, z) > 0) continue;
      out.autumnLeaves.push({ x, z, ry: ra.float(0, TAU), s: ra.float(0.8, 1.15), v: ra.int(0, 3), light: ra.float(-0.06, 0.08), blend: ra.chance(0.5) ? 1 : 0 });
    }
  }

  // ---- pine needles on the knoll; blossom petals in spring ----
  {
    const rng = new Rng(9719);
    const pts = spread({ x0: B.x0, z0: B.z0, x1: B.x1, z1: B.z1, r: 1.35, rng, accept: (x, z) => {
      const w = L.zones.needles(x, z);
      return w > 0.08 && rng.next() < w * 1.5;
    } });
    for (const [x, z] of pts) {
      if (!inClod(x, z, 1.2) || F.isHard(x, z)) continue;
      out.needles.push({ x, z, ry: rng.float(0, TAU), s: rng.float(0.85, 1.15), v: rng.int(0, 2), light: rng.float(-0.06, 0.06) });
    }
    const rp = new Rng(9723);
    const pp = spread({ x0: B.x0, z0: B.z0, x1: B.x1, z1: B.z1, r: 2.6, rng: rp, accept: () => rp.next() < 0.5 });
    for (const [x, z] of pp) {
      if (!inClod(x, z, 1.5) || F.isHard(x, z)) continue;
      out.petals.push({ x, z, ry: rp.float(0, TAU), s: rp.float(0.85, 1.2), v: rp.int(0, 1), light: rp.float(-0.04, 0.06) });
    }
  }

  // ---- small mushrooms: clusters in the litter, by the ferns and the stump; more in autumn; caps to hop on ----
  {
    const rng = new Rng(9821);
    const pts = spread({ x0: B.x0, z0: B.z0, x1: B.x1, z1: B.z1, r: 4.6, rng, accept: (x, z) => {
      const w = Math.max(L.zones.litter(x, z), L.zones.fern(x, z) * 0.7, L.zones.grass(x, z) * 0.4, 0.08);
      return rng.next() < w * 1.1 && inClod(x, z, 2) && F.distRes(x, z) >= 0.8 && !F.isHard(x, z) && !near(x, z, 0.9);
    } });
    for (const [x, z] of pts) {
      if (!inClod(x, z, 2) || F.distRes(x, z) < 0.8 || F.isHard(x, z) || near(x, z, 0.9)) continue;
      const autumn = rng.chance(0.55);
      out.mush.push({ x, z, ry: rng.float(0, TAU), s: rng.float(0.85, 1.15), v: rng.int(0, 7), autumn, light: rng.float(-0.04, 0.04) });
      take(x, z, 0.8);
    }
    // the caps the frog can hop onto: broad brown ones a few metres off the trails, by the places
    const spots = [
      [S.hamlet.x - 9.5, S.hamlet.z - 3.5], [S.fairyRing.x + 5.5, S.fairyRing.z - 4.0], [S.meadow.x - 6.5, S.meadow.z + 5.5],
      [S.stump.x + 11.5, S.stump.z + 4.0], [S.ferns.x + 6.5, S.ferns.z + 7.5], [S.puddle.x + 3.0, S.puddle.z - 10.0],
      [S.knoll.x - 6.0, S.knoll.z + 5.0], [S.web.x + 6.0, S.web.z + 5.5], [S.hamlet.x + 10.0, S.hamlet.z - 8.0],
    ];
    const rh = new Rng(9829);
    for (const [sx, sz] of spots) {
      // the nearest free spot: off the reserved ground, not too far from it
      let best = null;
      for (let k = 0; k < 90; k++) {
        const a = rh.float(0, TAU), d = rh.float(0, 2 + k * 0.06);
        const x = sx + Math.cos(a) * d, z = sz + Math.sin(a) * d;
        if (!inClod(x, z, 3) || F.isHard(x, z)) continue;
        const dr = F.distRes(x, z);
        if (dr < 1.6 || dr > 7 || near(x, z, 1.4) || L.slopeAt(x, z) > 16) continue;
        best = [x, z];
        break;
      }
      if (!best) continue;
      out.hop.push({ x: best[0], z: best[1], ry: rh.float(0, TAU), s: rh.float(0.95, 1.2), v: rh.int(0, 2) });
      take(best[0], best[1], 1.6);
    }
    // the fairy ring: pale caps round the clearing, here and there in twos and threes
    const fr = S.fairyRing;
    const rf = new Rng(9839);
    const n = 19;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rf.float(-0.1, 0.1);
      const r = fr.r + rf.float(-0.25, 0.3);
      out.fairy.push({ x: fr.x + Math.cos(a) * r, z: fr.z + Math.sin(a) * r, ry: rf.float(0, TAU), s: rf.float(0.85, 1.25), v: rf.int(0, 2) });
      if (rf.chance(0.35)) out.fairy.push({ x: fr.x + Math.cos(a + 0.06) * (r + 0.45), z: fr.z + Math.sin(a + 0.06) * (r + 0.45), ry: rf.float(0, TAU), s: rf.float(0.6, 0.85), v: rf.int(0, 2) });
    }
    // (final round, Dec 7, CRITIC-final cozy leftover 4) the four warden graves round the Moon Ring (dark-ring.js: at
    // 35, 128, 215 and 305 degrees, the stake 1.9 m out from the ring, the mound behind it) each get a rim of tiny cold
    // caps round the mound, so the graves read at night. A list of its own (plan.fairyGraves), so the midnight egg's
    // wave still runs round the ring's caps only.
    out.fairyGraves = [];
    const rg = new Rng(9841);
    for (const deg of [35, 128, 215, 305]) {
      const a = (deg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
      const d0 = fr.r + 1.9 + 1.12; // the mound's middle, out from the ring
      const n = 9;
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU + rg.float(-0.12, 0.12);
        // round the mound: 1.0 m across it, 1.5 m along it (out from the ring)
        const u = Math.cos(t) * 1.5, w = Math.sin(t) * 1.0;
        if (u < -1.2) continue; // not between the stake and the ring
        out.fairyGraves.push({ x: fr.x + ca * (d0 + u) - sa * w, z: fr.z + sa * (d0 + u) + ca * w, ry: rg.float(0, TAU), s: rg.float(0.32, 0.48), v: rg.int(0, 2) });
      }
    }
  }
  // the grass's thin cover clears where the bigger plants stand
  out.moss = out.moss.filter((m) => !near(m.x, m.z, -0.1));
  out.fine = out.fine.filter((m) => !near(m.x, m.z, -0.25));
  return out;
}

/**
 * Instancing batch: collects items per (geometry, material, region, tag), builds InstancedMeshes, and remembers for
 * every item its mesh and index (item._mesh, item._i), so single instances can be moved, tilted or hidden later.
 */
export class Batch {
  constructor(name, regionSize = 40) {
    this.name = name;
    this.regionSize = regionSize;
    this.sets = new Map();
    this.meshes = [];
  }
  add(geom, mat, item, opts = {}) {
    const rs = opts.regionSize ?? this.regionSize;
    const rk = rs > 0 ? `${Math.floor((item.x + 200) / rs)},${Math.floor((item.z + 200) / rs)}` : 'all';
    const key = `${geom.uuid}|${mat.uuid}|${rk}|${opts.castShadow === false ? 0 : 1}|${opts.tag || ''}`;
    let s = this.sets.get(key);
    if (!s) {
      s = { geom, mat, items: [], castShadow: opts.castShadow !== false, tag: opts.tag || '' };
      this.sets.set(key, s);
    }
    const rec = { ...item, _tag: opts.tag || '' };
    s.items.push(rec);
    return rec;
  }
  build(scene) {
    const col = new THREE.Color();
    for (const s of this.sets.values()) {
      if (!s.items.length) continue;
      const mesh = new THREE.InstancedMesh(s.geom, s.mat, s.items.length);
      mesh.name = `flora:${this.name}${s.tag ? ':' + s.tag : ''}`;
      const useColor = s.items.some((it) => it.light !== undefined || it.blend !== undefined);
      s.items.forEach((it, i) => {
        mesh.setMatrixAt(i, compose(it));
        if (useColor) mesh.setColorAt(i, col.setRGB(0.5 + (it.light ?? 0), it.blend ?? 0, 0));
        it._mesh = mesh;
        it._i = i;
      });
      mesh.count = s.items.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      if (s.castShadow) mesh.layers.enable(LAYER_SHADOW);
      mesh.userData.floraTag = s.tag;
      scene.add(mesh);
      this.meshes.push(mesh);
    }
    return this.meshes;
  }
  byTag(...tags) {
    return this.meshes.filter((m) => tags.includes(m.userData.floraTag));
  }
  items(tag) {
    const out = [];
    for (const s of this.sets.values()) if (s.tag === tag) out.push(...s.items);
    return out;
  }
  get count() {
    let n = 0;
    for (const s of this.sets.values()) n += s.items.length;
    return n;
  }
  /** rewrite one built item's instance: its own pose, scaled (sx, sy, sz), tilted (tx about x, tz about z, at its foot) */
  setMatrix(item, sx = 1, sy = 1, sz = 1, tx = 0, tz = 0) {
    if (!item?._mesh) return;
    item._mesh.setMatrixAt(item._i, compose(item, sx, sy, sz, tx, tz));
    item._mesh.instanceMatrix.needsUpdate = true;
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
/** an item's instance matrix: its position, its turn (ry, rx, rz), its scale times (sx, sy, sz), and a world tilt
 * (tx about the world x axis, tz about z) applied at its foot; a shared Matrix4 */
export function compose(it, sx = 1, sy = 1, sz = 1, tx = 0, tz = 0) {
  const s = it.s ?? 1;
  _e.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0, 'YXZ');
  _q.setFromEuler(_e);
  if (tx || tz) {
    _e.set(tx, 0, tz, 'XYZ');
    _q2.setFromEuler(_e);
    _q.premultiply(_q2);
  }
  _p.set(it.x, it.y ?? 0, it.z);
  _s.set(s * sx, s * sy * (it.sy ?? 1), s * sz);
  return _m.compose(_p, _q, _s);
}

export { baseHeight };
