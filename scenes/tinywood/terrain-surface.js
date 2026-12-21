import * as THREE from 'three';
import { LAYER_SHADOW } from '../../engine/core.js';
import { fbm, vnoise, hash2, smoothstep, clamp, lerp } from '../../engine/noise.js';
import * as L from './layout.js';

// Tiny Wood's top surface: the plan's heights plus a fine moss relief (cushions about 1 to 2 m across, a hand's
// height), drawn as a 1/3 m grid in culled tiles, with eight ground layers painted per vertex:
//   moss, mossOlive, mossLime (the three close moss greens: every cushion takes one of them), trail (packed soil),
//   sand (the anthill), bare (worn soil and the puddle's muddy bed), litter (the leaf-litter tint), rift (its walls
//   and floor).
// The normals come from a stronger copy of the relief than the mesh carries (CUSHION_NK), so each cushion reads lit on
// its upper left and shaded on its lower right without lifting anything off the plan's ground by more than a few
// centimetres; the crevices between cushions are darkened per vertex.

export const LAYERS = ['moss', 'olive', 'lime', 'trail', 'sand', 'bare', 'litter', 'rift'];
export const GROUND_RAMPS = ['twterrain.moss', 'twterrain.mossOlive', 'twterrain.mossLime', 'twterrain.trail', 'twterrain.sand', 'twterrain.bare', 'twterrain.litter', 'twterrain.rift'];

/** Homestead's ground light (terrain-surface.js there): more light from the sky, slopes given it back per vertex */
export const GROUND_SKY = { skyK: 0.8, lift: -0.44, comp: 0.5 * (0.8 - 0.2) };

const S = L.SITES;
const near = (s, x, z) => Math.hypot(x - s.x, z - s.z);

// ---- the moss cushions ----------------------------------------------------------------------------------------

const CELL = 1.25; // cushion grid (m)
/**
 * The cushion field at (x, z): fills out = { h (0..1 dome height), id (the cushion's hash 0..1), edge (0..1, 1 in a
 * crevice) }. Cushions are domes on a jittered grid, radius 0.55 to 0.95 of the cell, so they touch and overlap
 * into lumpy mats with dark crevices between.
 */
export function cushionAt(x, z, out = { h: 0, id: 0, edge: 0 }) {
  const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
  let best = 0, bid = 0, second = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = gx + i, cz = gz + j;
    const px = (cx + 0.15 + hash2(cx, cz, 611) * 0.7) * CELL;
    const pz = (cz + 0.15 + hash2(cx, cz, 613) * 0.7) * CELL;
    const r = CELL * (0.55 + hash2(cx, cz, 615) * 0.4);
    const d = Math.hypot(x - px, z - pz) / r;
    if (d >= 1) continue;
    // a pillow: a broad rounded top, steep sides into the crevice
    const v = Math.pow(1 - d * d * d * d, 0.6) * (0.65 + 0.35 * hash2(cx, cz, 617));
    if (v > best) {
      second = best;
      best = v;
      bid = hash2(cx, cz, 619);
    } else if (v > second) second = v;
  }
  out.h = best;
  out.id = bid;
  // a crevice: low ground, or where two cushions meet at about the same height
  out.edge = clamp(Math.max(1 - best * 2.2, 1 - (best - second) * 4) * (best > 0 ? 1 : 1));
  return out;
}
const _c = { h: 0, id: 0, edge: 0 };

/** how much moss relief the ground carries at (x, z) (0 on trails, sand, soil, water, the rift and the rim's lip) */
function mossK(w) {
  return clamp(w.moss + w.olive + w.lime + w.litter * 0.7);
}

/** cushion height at (x, z) in metres for the mesh (about -0.05..+0.09), given the moss share */
const CUSHION_H = 0.14;
export const CUSHION_NK = 2.4; // the normals see the relief this many times stronger

// ---- ground layers ----------------------------------------------------------------------------------------------

/**
 * Ground layer weights at (x, z): { moss, olive, lime, trail, sand, bare, litter, rift } (sum 1). Later layers paint
 * over earlier ones. `cush` (optional) is the cushion field there.
 */
export function groundWeights(x, z, out = {}, cush = null) {
  for (const k of LAYERS) out[k] = 0;
  const n1 = fbm(x * 0.13 + 3.1, z * 0.13 - 1.7, 3, 701); // ~8 m patches
  const n2 = fbm(x * 0.8 + 7.3, z * 0.8 + 2.9, 2, 703); // ~1 m
  const c = cush || cushionAt(x, z, _c);
  const paint = (k, v) => {
    if (!(v > 0)) return;
    v = Math.min(1, v);
    for (const key of LAYERS) out[key] *= 1 - v;
    out[k] += v;
  };
  // the moss: each cushion one of the three greens. The share of each leans with broad patches: brighter lime by the
  // puddle and in the open sun of the meadow and the front, more olive under the stump, on the knoll and in the north
  {
    const wet = 1 - smoothstep(1.1, 1.9, L.puddleE(x, z));
    const shady = Math.max(1 - smoothstep(10, 20, near(S.stump, x, z)), smoothstep(-25, -45, z) * 0.7, 1 - smoothstep(6, 12, near(S.knoll, x, z)));
    const lime = clamp(0.24 + wet * 0.35 + (n1 - 0.5) * 0.7 - shady * 0.15);
    const olive = clamp(0.28 + shady * 0.3 - (n1 - 0.5) * 0.5 - wet * 0.2);
    // the variety: mostly by small patches of a few cushions (about 2.5 m), a share by the cushion itself
    const pick = clamp(vnoise(x * 0.42 + 5.1, z * 0.42 - 2.3, 709) * 0.62 + c.id * 0.38);
    if (pick < lime) out.lime = 1;
    else if (pick > 1 - olive) out.olive = 1;
    else out.moss = 1;
  }
  // the leaf-litter tint (flora lays the leaves): broken into clumps
  {
    // in clumps a metre or two across, about half the ground where the zone is full, the moss showing between
    const lz = L.zones.litter(x, z);
    if (lz > 0.05) paint('litter', smoothstep(0.5, 0.62, lz * 0.55 + vnoise(x * 0.75 + 3.3, z * 0.75 - 1.9, 711) * 0.6 + (n2 - 0.5) * 0.2));
  }
  // bare soil where the moss has worn through, and the crevices of the worn patches' edges
  paint('bare', smoothstep(0.35, 0.65, L.zones.bare(x, z) + (n2 - 0.5) * 0.3));
  // the puddle: a muddy bed under the water and a thin muddy rim at the waterline
  {
    const e = L.puddleE(x, z);
    if (e < 1.15) paint('bare', 1 - smoothstep(1.0, 1.06, e + (n2 - 0.5) * 0.05));
  }
  // the anthill's sand, with a ragged skirt of spilled grains
  {
    const d = near(S.anthill, x, z);
    if (d < S.anthill.r + 2.5) paint('sand', 1 - smoothstep(S.anthill.r + 0.2, S.anthill.r + 1.1, d + (n2 - 0.5) * 1.2 + (vnoise(x * 2.1, z * 2.1, 705) - 0.5) * 0.6));
  }
  // the green: packed soil in the middle (the plan's surfaceAt says soil inside 3.2 m)
  {
    const d = near(S.green, x, z);
    if (d < 5) paint('trail', 1 - smoothstep(2.7, 3.5, d + (n2 - 0.5) * 0.7));
  }
  // trails on top: packed soil with a soft ragged edge where the moss creeps in
  {
    const p = L.pathAt(x, z);
    if (p.d < p.w + 1) {
      const edge = (n2 - 0.5) * 0.36 + (vnoise(x * 2.3, z * 2.3, 707) - 0.5) * 0.2;
      paint('trail', 1 - smoothstep(p.w * 0.55, p.w + 0.12, p.d + edge));
    }
  }
  // the rift: dark crumbly soil on its walls and floor, the moss ending in a ragged line at its lip
  {
    const r = L.riftAt(x, z);
    // (polish 1) a ragged band of bare crumbly soil along the lip first (the moss torn back from the edge), so the
    // chasm has an outline against the moss at play zoom
    if (r.hw > 0.02 && r.d < r.hw + 1.4) paint('bare', smoothstep(r.hw + 0.95, r.hw + 0.55, r.d + (n2 - 0.5) * 0.5 + (vnoise(x * 1.7, z * 1.7, 713) - 0.5) * 0.35) * smoothstep(0.1, 0.5, r.hw));
    if (r.hw > 0.02 && r.d < r.hw + 1.2) paint('rift', smoothstep(r.hw + 0.5, r.hw + 0.22, r.d + (n2 - 0.5) * 0.3) * smoothstep(0.05, 0.3, r.hw));
  }
  return out;
}

/** the dominant ground kind at (x, z): one of LAYERS */
export function groundKind(x, z) {
  const w = groundWeights(x, z);
  let best = 'moss';
  for (const k of LAYERS) if (w[k] > w[best]) best = k;
  return best;
}

// ---- the new areas' ground (the expansion): the same eight layers, painted by each area's own rules ----------------

/**
 * Ground layer weights on the new areas ('glow' Glowcap Hollow, 'moss' Mossrock, 'east' the east land beyond the log):
 * as groundWeights, plus out.rock (1 where Mossrock's faces are bare stone: the rock material draws those).
 */
export function lobeWeights(sheet, x, z, out = {}, cush = null, slope = 0) {
  for (const k of LAYERS) out[k] = 0;
  out.rock = 0;
  const n1 = fbm(x * 0.13 + 3.1, z * 0.13 - 1.7, 3, 701);
  const n2 = fbm(x * 0.8 + 7.3, z * 0.8 + 2.9, 2, 703);
  const c = cush || cushionAt(x, z, _c);
  const paint = (k, v) => {
    if (!(v > 0)) return;
    v = Math.min(1, v);
    for (const key of LAYERS) out[key] *= 1 - v;
    out[k] += v;
  };
  // the moss greens: olive and darker in the hollow under the cliff, lime on Mossrock's sunny rise
  // Mossrock's sunny ledges
  {
    let wet = 0, shady = 0;
    if (sheet === 'glow') shady = 0.55 + 0.45 * (1 - smoothstep(2, 14, -L.heartEdge(x, z)));
    if (sheet === 'east') shady = 0.15;
    if (sheet === 'dell') shady = 0.4 + 0.5 * (1 - smoothstep(1, 12, -L.mainEdge(x, z)));
    if (sheet === 'moss') wet = 0.25;
    const lime = clamp(0.24 + wet * 0.35 + (n1 - 0.5) * 0.7 - shady * 0.2);
    const olive = clamp(0.28 + shady * 0.35 - (n1 - 0.5) * 0.5 - wet * 0.2);
    const pick = clamp(vnoise(x * 0.42 + 5.1, z * 0.42 - 2.3, 709) * 0.62 + c.id * 0.38);
    if (pick < lime) out.lime = 1;
    else if (pick > 1 - olive) out.olive = 1;
    else out.moss = 1;
  }
  // leaf litter
  {
    const Z = L.zones;
    const lz = sheet === 'east' ? Z.hollowLog.litter(x, z) * 0.8 : sheet === 'dell' ? Math.max(Z.dell.leaves(x, z) * 1.15, Z.dell.bank(x, z)) : 0;
    if (lz > 0.05) paint('litter', smoothstep(0.5, 0.62, lz * 0.55 + vnoise(x * 0.75 + 3.3, z * 0.75 - 1.9, 711) * 0.6 + (n2 - 0.5) * 0.2));
  }
  // bare soil: the cliffs (crumbly soil), the log's cradle, the rotting stump's pad, the cave's floor
  {
    const cliff = smoothstep(36, 46, slope + (n2 - 0.5) * 8);
    if (sheet === 'glow' || sheet === 'east' || sheet === 'dell') paint('bare', cliff);
    if (sheet === 'dell') paint('bare', (1 - smoothstep(0.5, 3, -L.mainEdge(x, z))) * 0.85);
    if (sheet === 'moss') out.rock = smoothstep(34, 40, slope + (n2 - 0.5) * 6);
    if (sheet === 'east') {
      const q = L.LOG.local(x, z);
      if (q.s > -1.5 && q.s < L.LOG.len + 1.5 && Math.abs(q.lat) < L.LOG.R + 1.2) paint('bare', 1 - smoothstep(L.LOG.R - 0.4, L.LOG.R + 1.2, Math.abs(q.lat) + (n2 - 0.5) * 0.8));
      const S = L.SITES.rottenStump;
      paint('bare', 1 - smoothstep(S.r - 0.2, S.r + 1.6, Math.hypot(x - S.x, z - S.z) + (n2 - 0.5) * 1.2));
    }
    if (sheet === 'glow') {
      // the cave's floor: dark soil; the hollow's floor at the heart's wall foot: bare
      paint('rift', smoothstep(0.02, 0.3, L.caveCut(x, z)));
      // the notch's jambs and the cliff right round the mouth: dark soil, no moss
      {
        const c = L.caveLocal(x, z);
        if (c.s > -L.CAVE.len - 1.5 && c.s < 2.2) paint('rift', (1 - smoothstep(L.CAVE.hw + 0.2, L.CAVE.hw + 1.4, Math.abs(c.t) + (n2 - 0.5) * 0.6)) * (1 - smoothstep(1.2, 2.2, c.s)) * smoothstep(-L.CAVE.len - 1.5, -L.CAVE.len, c.s) * smoothstep(28, 42, slope));
      }
      paint('bare', (1 - smoothstep(0.5, 2.5, -L.heartEdge(x, z))) * 0.8);
    }
  }
  // trails: packed soil, ragged edges
  {
    const p = L.pathAt(x, z);
    if (p.d < p.w + 1) {
      const edge = (n2 - 0.5) * 0.36 + (vnoise(x * 2.3, z * 2.3, 707) - 0.5) * 0.2;
      paint('trail', 1 - smoothstep(p.w * 0.55, p.w + 0.12, p.d + edge));
    }
  }
  return out;
}

// ---- mesh -----------------------------------------------------------------------------------------------------------

/** the heart's old grid (kept for reference: the main sheet's grid has this origin and step) */
export const GRID = { x0: -60, z0: -60, step: 1 / 3, nx: 0, nz: 0 };
GRID.nx = Math.round((60 - GRID.x0) / GRID.step) + 1;
GRID.nz = Math.round((58 - GRID.z0) / GRID.step) + 1;

/** project a point radially onto the heart's rim (layout's rim parametrisation) */
export function toRim(x, z, inset = 0) {
  const a = Math.atan2(z - L.CENTRE.z, x - L.CENTRE.x);
  const r = L.rimRadius(a) - inset;
  return [L.CENTRE.x + Math.cos(a) * r, L.CENTRE.z + Math.sin(a) * r];
}

/**
 * Each sheet's description for the surface builder: its pieces, its inside test, how a point just outside is pulled
 * onto its rim, its ground height, its layer weights.
 */
export function sheetSpec(sheet) {
  const LB = L.LOBES;
  if (sheet === 'main') {
    const H = (x, z) => L.sheetHeight('main', x, z);
    return {
      sheet, pieces: [L.PIECES[0], LB.mossrock, LB.hollowLog],
      edge: (x, z) => L.mainEdge(x, z),
      blocked: () => false,
      toRim: (x, z) => {
        const he = L.heartEdge(x, z), me = LB.mossrock.edge(x, z), ee = LB.hollowLog.edge(x, z);
        if (he >= me && he >= ee) return toRim(x, z);
        const P = me >= ee ? LB.mossrock : LB.hollowLog;
        return P.rimPoint(Math.atan2(z - P.z, x - P.x));
      },
      height: H,
      weights: (x, z, w, cu, slope) => mainWeights(x, z, w, cu, slope),
    };
  }
  // the low sheet: Glowcap Hollow and Leafdown Dell; its ground runs on under the heart's and the east land's rims a
  // little (behind their walls), no further
  const G = LB.glowcap, D = LB.dell;
  return {
    sheet, pieces: [G, D],
    edge: (x, z) => L.glowEdge(x, z),
    blocked: (x, z) => L.mainEdge(x, z) > L.LEDGE_TUCK,
    toRim: (x, z) => {
      const P = G.edge(x, z) >= D.edge(x, z) ? G : D;
      return P.rimPoint(Math.atan2(z - P.z, x - P.x));
    },
    height: (x, z) => L.sheetHeight(sheet, x, z),
    weights: (x, z, w, cu, slope) => {
      const k = smoothstep(-3, 3, D.edge(x, z) - G.edge(x, z));
      if (k <= 0) return lobeWeights('glow', x, z, w, cu, slope);
      if (k >= 1) return lobeWeights('dell', x, z, w, cu, slope);
      lobeWeights('glow', x, z, w, cu, slope);
      lobeWeights('dell', x, z, _wm, cu, slope);
      for (const key of LAYERS) w[key] = lerp(w[key], _wm[key], k);
      return w;
    },
  };
}
/** the main sheet's weights: the heart's, blending into Mossrock's and the east land's where they reach in; the ravine */
const _wm = {};
function mainWeights(x, z, out, cu, slope) {
  const he = L.heartEdge(x, z), me = L.LOBES.mossrock.edge(x, z), ee = L.LOBES.hollowLog.edge(x, z);
  const km = smoothstep(-3, 3, me - Math.max(he, ee)), ke = smoothstep(-3, 3, ee - Math.max(he, me));
  if (km >= 1) lobeWeights('moss', x, z, out, cu, slope);
  else if (ke >= 1) lobeWeights('east', x, z, out, cu, slope);
  else {
    groundWeights(x, z, out, cu);
    out.rock = 0;
    for (const [k, sh] of [[km, 'moss'], [ke, 'east']]) {
      if (k <= 0) continue;
      lobeWeights(sh, x, z, _wm, cu, slope);
      for (const key of LAYERS) out[key] = lerp(out[key], _wm[key], k);
      out.rock = Math.max(out.rock, _wm.rock * k);
    }
  }
  // the ravine: its walls dark crumbly soil, a ragged band of bare soil along its lips
  const r = L.ravineAt(x, z);
  if (r.hw > 0.05 && r.d < r.hw + 2) {
    const n2 = fbm(x * 0.8 + 7.3, z * 0.8 + 2.9, 2, 703);
    const v1 = smoothstep(r.hw + 1.5, r.hw + 0.9, r.d + (n2 - 0.5) * 0.7) * smoothstep(0.2, 1, r.hw);
    const v2 = smoothstep(r.hw + 0.9, r.hw + 0.4, r.d + (n2 - 0.5) * 0.4) * smoothstep(0.1, 0.6, r.hw);
    for (const [k, v] of [['bare', v1], ['rift', v2]]) {
      if (!(v > 0)) continue;
      for (const key of LAYERS) out[key] *= 1 - v;
      out[k] += v;
    }
    out.rock = (out.rock || 0) * (1 - v2);
  }
  return out;
}

/**
 * Build one sheet's top surface (the expansion: every sheet the same way; the heart's vertices are as before). On a
 * grid of `step` (1/3 m, the coarse LOD 1 m) aligned to the heart's, in tiles of `tile` vertices. aoAt(x, z, y, w, cush,
 * sheet) adds a light shift per vertex. Material classes: 0 plain (trails, wet mud), 1 moss, 2 soil, 3 rock.
 * Returns { group, meshHeight(x, z), relief(x, z), inside(x, z), tris }.
 */
export function buildSurface(material, { sheet = 'main', tile = 90, aoAt = null, step = 1 / 3, name = 'terrain:top', relief: withRelief = true } = {}) {
  const spec = sheetSpec(sheet);
  // the sheet's box, on the heart's lattice
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (const P of spec.pieces) {
    const r = (P.rmax ?? 62) + 1;
    bx0 = Math.min(bx0, P.x - r); bx1 = Math.max(bx1, P.x + r); bz0 = Math.min(bz0, P.z - r); bz1 = Math.max(bz1, P.z + r);
  }
  if (sheet === 'main') { bx0 = Math.min(bx0, -60); bz1 = Math.max(bz1, 58); }
  const x0 = -60 + Math.floor((bx0 + 60) / step) * step, z0 = -60 + Math.floor((bz0 + 60) / step) * step;
  const nx = Math.ceil((bx1 - x0) / step) + 1, nz = Math.ceil((bz1 - z0) / step) + 1;
  const N = nx * nz;
  const inside = new Uint8Array(N);
  const need = new Uint8Array(N);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * step, z = z0 + j * step;
    if (spec.edge(x, z) > 0 && !spec.blocked(x, z)) inside[j * nx + i] = 1;
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (!inside[j * nx + i]) continue;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const ii = i + a, jj = j + b;
      if (ii >= 0 && jj >= 0 && ii < nx && jj < nz) {
        const k = jj * nx + ii;
        // outside its rim (pulled onto it); never past a ledge's tuck under the heart
        if (!inside[k] && spec.blocked(x0 + ii * step, z0 + jj * step)) continue;
        need[k] = 1;
      }
    }
  }
  // pass 1: positions, the relief, weights
  const px = new Float32Array(N), pz = new Float32Array(N);
  const hgt = new Float32Array(N);
  const hn = new Float32Array(N);
  const sp1 = new Float32Array(N * 4), sp2 = new Float32Array(N * 4);
  const cid = new Float32Array(N), cedge = new Float32Array(N), ch = new Float32Array(N), rock = new Float32Array(N);
  const w = {};
  const cu = { h: 0, id: 0, edge: 0 };
  const H = spec.height;
  const slopeAt = (x, z) => {
    const e = 0.5;
    const hx = H(x + e, z) - H(x - e, z), hz = H(x, z + e) - H(x, z - e);
    return Math.atan(Math.hypot(hx, hz) / (2 * e)) * 57.2958;
  };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!need[k]) continue;
      let x = x0 + i * step, z = z0 + j * step;
      if (!inside[k]) [x, z] = spec.toRim(x, z);
      px[k] = x; pz[k] = z;
      const base = H(x, z);
      cushionAt(x, z, cu);
      const sl = sheet === 'main' && L.LOBES.mossrock.edge(x, z) < L.heartEdge(x, z) - 4 ? 0 : slopeAt(x, z);
      spec.weights(x, z, w, cu, sl);
      const mk = withRelief ? mossK(w) * smoothstep(0.15, 1.4, spec.edge(x, z)) * (1 - (w.rock || 0)) : 0;
      const rel = (cu.h - 0.42) * CUSHION_H * mk;
      const crumb = (vnoise(x * 3.1, z * 3.1, 721) - 0.5) * (w.trail * 0.025 + w.bare * 0.05 + w.sand * 0.06 + w.rift * 0.08 + (w.rock || 0) * 0.1);
      hgt[k] = base + rel;
      hn[k] = base + rel * CUSHION_NK + crumb * 2;
      sp1[k * 4] = w.moss; sp1[k * 4 + 1] = w.olive; sp1[k * 4 + 2] = w.lime; sp1[k * 4 + 3] = w.trail;
      sp2[k * 4] = w.sand; sp2[k * 4 + 1] = w.bare; sp2[k * 4 + 2] = w.litter; sp2[k * 4 + 3] = w.rift;
      cid[k] = cu.id; cedge[k] = cu.edge * mk; ch[k] = cu.h * mk; rock[k] = w.rock || 0;
    }
  }
  // pass 2: normals, light per vertex
  const nrm = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const Hn = (i, j) => {
    i = clamp(i, 0, nx - 1); j = clamp(j, 0, nz - 1);
    const k = j * nx + i;
    return need[k] ? hn[k] : null;
  };
  const planN = (x, z) => {
    const e = 0.5;
    const hx = H(x + e, z) - H(x - e, z), hz = H(x, z + e) - H(x, z - e);
    const n = [-hx, 2 * e, -hz], l = Math.hypot(n[0], n[1], n[2]);
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!need[k]) continue;
      const hc = hn[k];
      const hl = Hn(i - 1, j) ?? hc, hr = Hn(i + 1, j) ?? hc, hu = Hn(i, j - 1) ?? hc, hd = Hn(i, j + 1) ?? hc;
      let nxv = -(hr - hl) / (2 * step), nzv = -(hd - hu) / (2 * step);
      const pn = planN(px[k], pz[k]);
      if (!inside[k] || spec.edge(px[k], pz[k]) < 0.5) { nxv = pn[0] / pn[1]; nzv = pn[2] / pn[1]; }
      const l = Math.hypot(nxv, 1, nzv);
      const ny = 1 / l;
      nrm[k * 3] = nxv / l; nrm[k * 3 + 1] = ny; nrm[k * 3 + 2] = nzv / l;
      for (const key of LAYERS) w[key] = 0;
      w.moss = sp1[k * 4]; w.olive = sp1[k * 4 + 1]; w.lime = sp1[k * 4 + 2]; w.trail = sp1[k * 4 + 3];
      w.sand = sp2[k * 4]; w.bare = sp2[k * 4 + 1]; w.litter = sp2[k * 4 + 2]; w.rift = sp2[k * 4 + 3];
      w.rock = rock[k];
      cu.h = ch[k]; cu.id = cid[k]; cu.edge = cedge[k];
      col[k * 3] = 0.5 + (aoAt ? aoAt(px[k], pz[k], hgt[k], w, cu, sheet) : 0) + GROUND_SKY.comp * (1 - Math.max(ny, pn[1]));
      // (the gloom, Nov 30) moss creeps over Mossrock's bare faces: on the ledges and the gentler parts of a face, in
      // ragged patches (the rock material's ramp2; the ground's splat materials never read this channel)
      if (rock[k] > 0) col[k * 3 + 1] = clamp((ny - 0.3) * 1.3 + (fbm(px[k] * 0.32 + 17.3, pz[k] * 0.32 - 4.1, 3, 733) - 0.5) * 2.4 + 0.16);
    }
  }
  // each vertex's class: plain (0) on trails and wet mud, soil (2), moss (1), rock (3); a triangle takes the lowest of its
  // corners, rock only when all three are rock
  const cls = new Uint8Array(N);
  const wetMud = sheet === 'main' ? (x, z) => L.puddleE(x, z) < 1.08 : () => false;
  for (let k = 0; k < N; k++) {
    if (!need[k]) continue;
    const trail = sp1[k * 4 + 3], sand = sp2[k * 4], bare = sp2[k * 4 + 1], rift = sp2[k * 4 + 3];
    if (rock[k] > 0.5) cls[k] = 3;
    else if (trail > 0.02 || (bare > 0.02 && wetMud(px[k], pz[k]))) cls[k] = 0;
    else if (bare + rift + sand > 0.02) cls[k] = 2;
    else cls[k] = 1;
  }
  const mats = Array.isArray(material) ? material : [material, material, material, material];

  const group = new THREE.Group();
  group.name = name;
  let tris = 0;
  for (let tj = 0; tj < nz - 1; tj += tile) {
    for (let ti = 0; ti < nx - 1; ti += tile) {
      const i1 = Math.min(nx - 1, ti + tile), j1 = Math.min(nz - 1, tj + tile);
      const tw = i1 - ti + 1, th = j1 - tj + 1;
      const idx = [[], [], [], []];
      for (let j = tj; j < j1; j++) for (let i = ti; i < i1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        if (!(inside[a] || inside[b] || inside[c] || inside[d])) continue;
        if (!(need[a] && need[b] && need[c] && need[d])) continue;
        const la = (j - tj) * tw + (i - ti);
        const diag = Math.abs(hgt[a] - hgt[d]) < Math.abs(hgt[b] - hgt[c]);
        const t1 = diag ? [a, c, d] : [a, c, b], t2 = diag ? [a, d, b] : [b, c, d];
        const l1 = diag ? [la, la + tw, la + tw + 1] : [la, la + tw, la + 1];
        const l2 = diag ? [la, la + tw + 1, la + 1] : [la + 1, la + tw, la + tw + 1];
        for (const [tv, lv] of [[t1, l1], [t2, l2]]) {
          const c0 = cls[tv[0]], c1 = cls[tv[1]], c2 = cls[tv[2]];
          const m = c0 === 3 && c1 === 3 && c2 === 3 ? 3 : c0 === 0 || c1 === 0 || c2 === 0 ? 0 : c0 === 2 || c1 === 2 || c2 === 2 ? 2 : 1;
          idx[m].push(lv[0], lv[1], lv[2]);
        }
      }
      if (!idx[0].length && !idx[1].length && !idx[2].length && !idx[3].length) continue;
      const tp = new Float32Array(tw * th * 3), tn = new Float32Array(tw * th * 3);
      const t1 = new Float32Array(tw * th * 4), t2 = new Float32Array(tw * th * 4), tc = new Float32Array(tw * th * 3);
      for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
        const k = (tj + j) * nx + ti + i, l = j * tw + i;
        tp[l * 3] = px[k]; tp[l * 3 + 1] = hgt[k]; tp[l * 3 + 2] = pz[k];
        tn.set(nrm.subarray(k * 3, k * 3 + 3), l * 3);
        t1.set(sp1.subarray(k * 4, k * 4 + 4), l * 4);
        t2.set(sp2.subarray(k * 4, k * 4 + 4), l * 4);
        tc.set(col.subarray(k * 3, k * 3 + 3), l * 3);
      }
      const attrs = {
        position: new THREE.BufferAttribute(tp, 3),
        normal: new THREE.BufferAttribute(tn, 3),
        aSplat: new THREE.BufferAttribute(t1, 4),
        aSplat2: new THREE.BufferAttribute(t2, 4),
        color: new THREE.BufferAttribute(tc, 3),
      };
      for (let m = 0; m < 4; m++) {
        if (!idx[m].length) continue;
        const g = new THREE.BufferGeometry();
        for (const [key, a] of Object.entries(attrs)) g.setAttribute(key, a);
        g.setIndex(idx[m]);
        g.computeBoundingSphere();
        g.computeBoundingBox();
        const mesh = new THREE.Mesh(g, mats[m] || mats[2]);
        mesh.name = `${name}:${['plain', 'moss', 'soil', 'rock'][m]}:${sheet}:${ti}:${tj}`;
        mesh.layers.enable(LAYER_SHADOW);
        group.add(mesh);
        tris += idx[m].length / 3;
      }
    }
  }

  /** exact height of the drawn surface (bilinear over the grid's quads); the plan's sheet height near the rim */
  function meshHeight(x, z) {
    const fx = (x - x0) / step, fz = (z - z0) / step;
    const i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return H(x, z);
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    if (!(inside[a] && inside[b] && inside[c] && inside[d])) return H(x, z);
    const u = fx - i, t = fz - j;
    return lerp(lerp(hgt[a], hgt[b], u), lerp(hgt[c], hgt[d], u), t);
  }
  const relief = (x, z) => meshHeight(x, z) - H(x, z);
  const isInside = (x, z) => {
    const i = Math.round((x - x0) / step), j = Math.round((z - z0) / step);
    return i >= 0 && j >= 0 && i < nx && j < nz && !!inside[j * nx + i];
  };
  return { group, meshHeight, relief, inside: isInside, tris, sheet };
}

/** splat attributes for any geometry from world positions (the rim's lip): returns the geometry */
export function paintGeometry(g, { weightsAt = groundWeights, offset = [0, 0, 0] } = {}) {
  const p = g.attributes.position;
  const s1 = new Float32Array(p.count * 4), s2 = new Float32Array(p.count * 4);
  const w = {};
  for (let i = 0; i < p.count; i++) {
    weightsAt(p.getX(i) + offset[0], p.getZ(i) + offset[2], w);
    s1.set([w.moss, w.olive, w.lime, w.trail], i * 4);
    s2.set([w.sand, w.bare, w.litter, w.rift], i * 4);
  }
  g.setAttribute('aSplat', new THREE.BufferAttribute(s1, 4));
  g.setAttribute('aSplat2', new THREE.BufferAttribute(s2, 4));
  return g;
}
