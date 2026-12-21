import * as THREE from 'three';
import { Rng, smoothstep, clamp } from '../../engine/noise.js';
import { Geo, tube, cluster, gem, smoothPath } from '../homestead/flora-geo.js';

// Tiny Wood's bigger plants (flora module), modelled at mouse scale (DESIGN section 2) so they hold up close: clover
// umbrellas with pale chevrons and round florets, daisies, buttercups and dandelions with real petals, the dandelion
// clocks (a ball of parachute seeds, the bald head they leave, and the single seed that flies), ferns with pinnae and
// fiddleheads, the blackberry bramble (canes, thorns, leaves, berries, flowers), big curled oak and beech leaves,
// and the small mushrooms. Every builder returns Geos modelled round (0, 0, 0) on the ground (the bramble round its
// own centre), to be instanced; splat orders are given next to each one.

const TAU = Math.PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = [0, 1, 0];

// ---- helpers ----------------------------------------------------------------------------------------------------

/**
 * A grid surface: f(i, j) -> [x, y, z] for i in 0..nu, j in 0..nv. Normals from the grid (turned to the `up` side),
 * triangles wound to agree with them. light(i, j), blend(i, j) per vertex. Rows that collapse to a point (a leaf's
 * base) borrow the next row's normal.
 */
export function surf(g, nu, nv, f, { light = () => 0, blend = () => 0, up: up0 = UP, bend = 0 } = {}) {
  const up = Array.isArray(up0) ? up0 : [up0.x, up0.y, up0.z];
  const P = [];
  for (let i = 0; i <= nu; i++) {
    const row = [];
    for (let j = 0; j <= nv; j++) row.push(f(i, j));
    P.push(row);
  }
  const N = [];
  for (let i = 0; i <= nu; i++) {
    const row = [];
    for (let j = 0; j <= nv; j++) {
      const a = P[Math.min(nu, i + 1)][j], b = P[Math.max(0, i - 1)][j];
      const c = P[i][Math.min(nv, j + 1)], d = P[i][Math.max(0, j - 1)];
      const du = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dv = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
      let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
      let l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-7) n = null;
      else {
        if (n[0] * up[0] + n[1] * up[1] + n[2] * up[2] < 0) l = -l;
        n = [n[0] / l, n[1] / l, n[2] / l];
        // a share of `up` mixed in (soft, leafy light)
        if (bend > 0) {
          n = [n[0] + up[0] * bend, n[1] + up[1] * bend, n[2] + up[2] * bend];
          const l2 = Math.hypot(n[0], n[1], n[2]);
          n = [n[0] / l2, n[1] / l2, n[2] / l2];
        }
      }
      row.push(n);
    }
    N.push(row);
  }
  // collapsed rows and columns: borrow a neighbour's normal
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      if (N[i][j]) continue;
      N[i][j] = N[Math.min(nu, i + 1)][j] || N[Math.max(0, i - 1)][j] || N[i][Math.min(nv, j + 1)] || N[i][Math.max(0, j - 1)] || null;
    }
  }
  const idx = [];
  for (let i = 0; i <= nu; i++) {
    const row = [];
    for (let j = 0; j <= nv; j++) {
      const p = P[i][j], n = N[i][j] || up;
      row.push(g.v(p[0], p[1], p[2], n[0], n[1], n[2], light(i, j), blend(i, j)));
    }
    idx.push(row);
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = idx[i][j], b = idx[i][j + 1], c = idx[i + 1][j + 1], d = idx[i + 1][j];
      // wind so the front face agrees with the normal (single-sided materials, and the double-side flip)
      const pa = P[i][j], pb = P[i][j + 1], pd = P[i + 1][j];
      const e1 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], e2 = [pd[0] - pa[0], pd[1] - pa[1], pd[2] - pa[2]];
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const n = N[i][j] || up;
      if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) g.quad(a, b, c, d);
      else g.quad(a, d, c, b);
    }
  }
  return idx;
}

/** an orthonormal pair square to unit d: [e1, e2] */
function frame(d) {
  const ref = Math.abs(d.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
  const e1 = V().crossVectors(d, ref).normalize();
  const e2 = V().crossVectors(d, e1).normalize();
  return [e1, e2];
}

/** a thin cone from c along unit d (florets, thorns, bristles): `sides` triangles, no base */
export function spike(g, c, d, len, r, light = 0, blend = 0, sides = 3, nk = 0.6) {
  const [e1, e2] = frame(d);
  const tip = g.v(c.x + d.x * len, c.y + d.y * len, c.z + d.z * len, d.x, d.y, d.z, light + 0.05, blend);
  const ring = [];
  for (let j = 0; j < sides; j++) {
    const a = (j / sides) * TAU;
    const ox = e1.x * Math.cos(a) + e2.x * Math.sin(a), oy = e1.y * Math.cos(a) + e2.y * Math.sin(a), oz = e1.z * Math.cos(a) + e2.z * Math.sin(a);
    const nx = ox + d.x * nk, ny = oy + d.y * nk, nz = oz + d.z * nk, nl = Math.hypot(nx, ny, nz);
    ring.push(g.v(c.x + ox * r, c.y + oy * r, c.z + oz * r, nx / nl, ny / nl, nz / nl, light - 0.04, blend));
  }
  for (let j = 0; j < sides; j++) g.tri(ring[j], ring[(j + 1) % sides], tip);
}

/** a strip quad from a to b, w wide, facing n (both windings when two: true) */
function strip(g, a, b, w, side, n, light = 0, blend = 0, two = false, lightB = light) {
  const hx = side.x * w * 0.5, hy = side.y * w * 0.5, hz = side.z * w * 0.5;
  const v0 = g.v(a.x - hx, a.y - hy, a.z - hz, n.x, n.y, n.z, light, blend);
  const v1 = g.v(a.x + hx, a.y + hy, a.z + hz, n.x, n.y, n.z, light, blend);
  const v2 = g.v(b.x + hx, b.y + hy, b.z + hz, n.x, n.y, n.z, lightB, blend);
  const v3 = g.v(b.x - hx, b.y - hy, b.z - hz, n.x, n.y, n.z, lightB, blend);
  g.quad(v0, v1, v2, v3);
  if (two) g.quad(v0, v3, v2, v1);
}

/** Fibonacci directions on the sphere, skipping those under yMin (where the stem joins) */
function sphereDirs(n, rng, yMin = -1, jitter = 0.25) {
  const out = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    if (y < yMin) continue;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * ga;
    const d = V(Math.cos(a) * r, y, Math.sin(a) * r);
    d.x += rng.float(-1, 1) * jitter / Math.sqrt(n) * 2;
    d.y += rng.float(-1, 1) * jitter / Math.sqrt(n) * 2;
    d.z += rng.float(-1, 1) * jitter / Math.sqrt(n) * 2;
    out.push(d.normalize());
  }
  return out;
}

/** a curved stem from (x, 0, z) to `top` (tube), radius r0 to r1 */
function stemTo(g, x, z, top, r0, r1, lean = 0.3, sides = 4, light = -0.06) {
  const mid = V(x + (top.x - x) * 0.25, top.y * 0.5, z + (top.z - z) * 0.25);
  const pts = smoothPath([V(x, -0.12, z), mid, V(x + (top.x - x) * 0.75, top.y * 0.86, z + (top.z - z) * 0.75), top], 2);
  tube(g, pts, pts.map((_, i) => r0 + (r1 - r0) * (i / (pts.length - 1))), { sides, cap: false, light: (t) => light - 0.06 * (1 - t) + 0.04 * t });
  return pts;
}

/**
 * A toothed basal leaf lying on the ground (dandelion: lion's teeth; daisy: a spoon), from (x, 0, z) towards angle a,
 * L long. teeth: 0 a smooth spoon, else the depth of the backward-pointing lobes.
 */
export function basalLeaf(g, x, z, a, L, w, teeth = 0.5, light = -0.04, y0 = 0.04) {
  const nu = teeth > 0 ? 10 : 5;
  const ca = Math.cos(a), sa = Math.sin(a);
  const sx = -sa, sz = ca;
  surf(g, nu, 2, (i, j) => {
    const u = i / nu;
    const env = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.08)), 0.7) * (teeth > 0 ? 0.55 + 0.45 * u : 0.4 + 0.6 * Math.sqrt(u));
    const tooth = teeth > 0 ? (i % 2 ? 1 : 1 - teeth) : 1;
    const hw = w * env * tooth * (j === 1 ? 0 : 1) * (j === 0 ? -1 : 1);
    const along = u * L + (teeth > 0 && i % 2 ? -0.04 * L : 0);
    const y = y0 + 0.12 * L * Math.sin(Math.PI * u) * 0.5 + (j === 1 ? 0.03 : 0);
    return [x + ca * along + sx * hw, y, z + sa * along + sz * hw];
  }, { light: (i, j) => light + (j === 1 ? -0.1 : 0.02) + 0.04 * (i / nu), bend: 0.3 });
}

// ---- clover -----------------------------------------------------------------------------------------------------

/** one clover leaflet from c pointing at angle b: an obovate fan with a notch and a pale chevron (blend 1) */
function leaflet(g, c, b, L, { droop = 0.16, cup = 0.08, lift = 0.05, light = 0 } = {}) {
  const NR = 5, psiMax = 0.64;
  const dx = Math.cos(b), dz = Math.sin(b), sx = -dz, sz = dx;
  const rows = (q) => {
    const sc = 0.4 + 0.27 * Math.abs(q);
    return [0, 0.18, sc - 0.11, sc - 0.05, sc + 0.05, sc + 0.11, 0.86, 1];
  };
  surf(g, 7, NR - 1, (i, j) => {
    const q = (j / (NR - 1)) * 2 - 1;
    const psi = q * psiMax;
    const rr = L * Math.pow(Math.max(0, Math.cos((q * Math.PI) / 2)), 0.3) * (1 - 0.12 * Math.exp(-((q / 0.22) ** 2)));
    const s = rows(q)[i];
    const r = rr * s;
    const along = Math.cos(psi) * r, across = Math.sin(psi) * r;
    const y = c.y + lift * s * L - droop * L * s * s + cup * L * s * Math.abs(q);
    return [c.x + dx * along + sx * across, y, c.z + dz * along + sz * across];
  }, { light: (i, j) => light + (i >= 6 ? 0.05 : 0) + (j === 2 ? -0.07 : 0) - (i <= 1 ? 0.06 : 0), blend: (i) => (i === 3 || i === 4 ? 1 : 0), bend: 0.25 });
}

/**
 * A clover plant: one to three three-leaf umbrellas (leaflets about 0.8 m, so an umbrella is about 1.6 m across) on
 * 1.6 to 2.4 m stems, and maybe a round white-pink flower head on a taller stem. Returns { leaf (clover ramp,
 * ramp2 the chevron), flower (splat [stem, cloverFlower, cloverPink, cloverBrown]), tops: [{ x, y, z, r }] umbrella
 * centres, head: { x, y, z } | null }.
 */
export function cloverPlant(seed, { leaves = 2, flower = false, H = 2.0 } = {}) {
  const rng = new Rng(seed);
  const leaf = new Geo();
  const fl = new Geo();
  const tops = [];
  for (let l = 0; l < leaves; l++) {
    const a = rng.float(0, TAU), d = l === 0 ? 0 : rng.float(0.45, 1.0);
    const bx = Math.cos(a) * d, bz = Math.sin(a) * d;
    const h = H * (l === 0 ? rng.float(0.95, 1.15) : rng.float(0.72, 0.95));
    const lean = rng.float(0.1, 0.45), la = a + rng.float(-0.7, 0.7);
    const top = V(bx + Math.cos(la) * lean, h, bz + Math.sin(la) * lean);
    stemTo(leaf, bx, bz, top, 0.075, 0.055, lean, 4, -0.1);
    const R = rng.float(0.92, 1.08);
    const rot = rng.float(0, TAU);
    for (let k = 0; k < 3; k++) leaflet(leaf, top, rot + (k * TAU) / 3 + rng.float(-0.12, 0.12), R * rng.float(0.92, 1.05), { droop: rng.float(0.1, 0.22), cup: rng.float(0.04, 0.12), lift: rng.float(0.04, 0.12), light: rng.float(-0.03, 0.05) });
    tops.push({ x: top.x, y: top.y + 0.06, z: top.z, r: R });
  }
  let head = null;
  if (flower) {
    const a = rng.float(0, TAU);
    const bx = Math.cos(a) * 0.4, bz = Math.sin(a) * 0.4;
    const hh = H * rng.float(1.15, 1.35);
    const c = V(bx + Math.cos(a) * 0.35, hh, bz + Math.sin(a) * 0.35);
    fl.ramp(0);
    stemTo(fl, bx, bz, c.clone().add(V(0, -0.2, 0)), 0.06, 0.045, 0.3, 4, -0.08);
    cloverHead(fl, c, rng.float(0.32, 0.38), rng);
    head = { x: c.x, y: c.y + 0.3, z: c.z };
  }
  return { leaf, flower: fl, tops, head };
}

/** a round clover flower head of florets: white above, pink and drooping below, a few brown at the bottom */
function cloverHead(g, c, r, rng) {
  g.ramp(1);
  cluster(g, c, r * 0.72, { squash: 0.92, lump: 0.22, seed: rng.int(0, 999), light: -0.02 });
  for (const d of sphereDirs(44, rng, -0.85, 0.35)) {
    const low = d.y < -0.2, bottom = d.y < -0.6;
    const dd = d.clone();
    if (low) dd.y -= 0.5; // the older florets droop
    dd.normalize();
    g.ramp(bottom ? 3 : low ? 2 : 1);
    spike(g, c.clone().addScaledVector(d, r * 0.58), dd, r * rng.float(0.38, 0.52), 0.075, (d.y > 0.3 ? 0.08 : 0) + rng.float(-0.05, 0.05), 0, 3, 0.9);
  }
}

// ---- flowers ----------------------------------------------------------------------------------------------------

/** the head's frame: centre c, facing n (a unit vector), with two in-plane axes */
function headFrame(n) {
  const [e1, e2] = frame(n);
  return { n, e1, e2 };
}

/**
 * A daisy: a stem 1.5 to 2.4 m with a head 0.8 to 1.2 m across (18 to 22 cream-white ray petals, a golden disc),
 * tilted towards local +z, over a rosette of spoon leaves. pink: pink-tipped petals. Splat [stem, petalWhite,
 * petalPink, disc]. Returns { geo, head: { x, y, z } }.
 */
export function daisy(seed, { H = 2.0, R = 0.6, pink = false, tilt = 0.55 } = {}) {
  const rng = new Rng(seed);
  const g = new Geo();
  g.ramp(0);
  for (let k = 0, n = rng.int(4, 6), a0 = rng.float(0, TAU); k < n; k++) basalLeaf(g, 0, 0, a0 + (k / n) * TAU + rng.float(-0.3, 0.3), rng.float(0.55, 0.85), 0.2, 0, -0.06);
  const c = V(rng.float(-0.1, 0.1), H, 0.25 + rng.float(0, 0.15));
  stemTo(g, 0, 0, c.clone().add(V(0, -0.06, -0.04)), 0.06, 0.045, 0.2, 4, -0.08);
  const n = V(0, Math.cos(tilt), Math.sin(tilt));
  const F = headFrame(n);
  // the petals: a ring of rays, cupped up a little, each tipped pink on the pink heads
  const np = rng.int(18, 22);
  for (let i = 0; i < np; i++) {
    const a = (i / np) * TAU + rng.float(-0.05, 0.05);
    const dir = F.e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(F.e2, Math.sin(a));
    const side = V().crossVectors(n, dir).normalize();
    const L = R * rng.float(0.88, 1.0), w = R * 0.2;
    const cup = rng.float(0.06, 0.16);
    const p0 = c.clone().addScaledVector(dir, R * 0.28).addScaledVector(n, 0.03);
    const p1 = c.clone().addScaledVector(dir, L * 0.68).addScaledVector(n, 0.03 + cup * 0.4);
    const p2 = c.clone().addScaledVector(dir, L).addScaledVector(n, 0.02 + cup);
    const lt = rng.float(-0.03, 0.06) + (i % 2 ? 0.03 : -0.02);
    g.ramp(1);
    const v0 = g.v(p0.x - side.x * w * 0.3, p0.y - side.y * w * 0.3, p0.z - side.z * w * 0.3, n.x, n.y, n.z, lt - 0.06, 0);
    const v1 = g.v(p0.x + side.x * w * 0.3, p0.y + side.y * w * 0.3, p0.z + side.z * w * 0.3, n.x, n.y, n.z, lt - 0.06, 0);
    const v2 = g.v(p1.x + side.x * w * 0.5, p1.y + side.y * w * 0.5, p1.z + side.z * w * 0.5, n.x, n.y, n.z, lt, 0);
    const v3 = g.v(p1.x - side.x * w * 0.5, p1.y - side.y * w * 0.5, p1.z - side.z * w * 0.5, n.x, n.y, n.z, lt, 0);
    if (pink) g.ramp(2);
    const v4 = g.v(p2.x, p2.y, p2.z, n.x, n.y, n.z, lt + 0.05, 0);
    g.quad(v0, v1, v2, v3);
    g.tri(v3, v2, v4);
  }
  // the disc: a low golden dome, its florets in rings
  g.ramp(3);
  const dr = R * 0.3;
  const top = g.v(c.x + n.x * dr * 0.45, c.y + n.y * dr * 0.45, c.z + n.z * dr * 0.45, n.x, n.y, n.z, 0.06, 0);
  const ring = [], ring2 = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const dir = F.e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(F.e2, Math.sin(a));
    const p = c.clone().addScaledVector(dir, dr).addScaledVector(n, 0.05);
    const q = c.clone().addScaledVector(dir, dr * 0.55).addScaledVector(n, dr * 0.32);
    const nn = n.clone().multiplyScalar(0.6).addScaledVector(dir, 0.6).normalize();
    ring.push(g.v(p.x, p.y, p.z, nn.x, nn.y, nn.z, -0.08 + (i % 2 ? 0.05 : 0), 0));
    ring2.push(g.v(q.x, q.y, q.z, n.x, n.y, n.z, 0.02 + (i % 2 ? 0 : 0.05), 0));
  }
  for (let i = 0; i < 10; i++) {
    const j = (i + 1) % 10;
    g.quad(ring[i], ring[j], ring2[j], ring2[i]);
    g.tri(ring2[i], ring2[j], top);
  }
  // the green cup under the head
  g.ramp(0);
  cluster(g, c.clone().addScaledVector(n, -0.08), R * 0.22, { axis: n, squash: 0.45, lump: 0.1, seed, low: true, light: -0.04 });
  return { geo: g, head: { x: c.x, y: c.y + 0.12, z: c.z } };
}

/**
 * A buttercup: a branching stem 1.6 to 2.2 m, a cup of five broad glossy yellow petals about 0.9 m across (the gloss
 * a bright spot on each petal's inner face), a green-gold heart of stamens, a side bud, three-lobed leaves low down.
 * Splat [stem, buttercup, disc, bract]. Returns { geo, head }.
 */
export function buttercup(seed, { H = 1.9, R = 0.45, tilt = 0.45 } = {}) {
  const rng = new Rng(seed);
  const g = new Geo();
  g.ramp(0);
  // three-lobed basal leaves on petioles
  for (let k = 0, n = rng.int(2, 3), a0 = rng.float(0, TAU); k < n; k++) {
    const a = a0 + (k / n) * TAU + rng.float(-0.3, 0.3);
    const L = rng.float(0.5, 0.7);
    const tip = V(Math.cos(a) * L, rng.float(0.35, 0.6), Math.sin(a) * L);
    stemTo(g, 0, 0, tip, 0.035, 0.03, 0.2, 3, -0.08);
    for (let j = 0; j < 3; j++) basalLeaf(g, tip.x, tip.z, a + (j - 1) * 0.85, rng.float(0.4, 0.55), 0.17, 0.35, -0.02, tip.y - 0.02);
  }
  const c = V(rng.float(-0.1, 0.1), H, 0.2 + rng.float(0, 0.12));
  const pts = stemTo(g, 0, 0, c.clone().add(V(0, -0.05, -0.03)), 0.055, 0.04, 0.2, 4, -0.08);
  // a side branch with a round bud
  const bp = pts[Math.floor(pts.length * 0.55)];
  const ba = rng.float(0, TAU);
  const bud = V(bp.x + Math.cos(ba) * 0.55, bp.y + 0.5, bp.z + Math.sin(ba) * 0.55);
  tube(g, [bp, bp.clone().lerp(bud, 0.5).add(V(0, 0.08, 0)), bud], [0.035, 0.03, 0.028], { sides: 3, cap: false, light: -0.06 });
  g.ramp(3);
  cluster(g, bud.clone().add(V(0, 0.08, 0)), 0.13, { squash: 0.9, lump: 0.1, seed: seed + 1, low: true, light: 0.0 });
  const n = V(0, Math.cos(tilt), Math.sin(tilt));
  const F = headFrame(n);
  // sepals behind the cup
  g.ramp(3);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.6;
    const dir = F.e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(F.e2, Math.sin(a));
    spike(g, c.clone().addScaledVector(n, -0.05), dir.clone().addScaledVector(n, -0.3).normalize(), R * 0.5, 0.07, -0.04, 0, 3, 0.3);
  }
  // the five petals: broad spoons rising from the heart, cupped (the gloss: a bright spot on the inner face)
  g.ramp(1);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rng.float(-0.08, 0.08);
    const dir = F.e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(F.e2, Math.sin(a));
    const side = V().crossVectors(n, dir).normalize();
    const L = R * rng.float(0.95, 1.05);
    surf(g, 3, 2, (u, v) => {
      const s = u / 3;
      const q = v - 1; // -1, 0, 1
      const hw = L * 0.42 * Math.sin(Math.PI * Math.min(1, 0.25 + s * 0.85)) * q;
      const rise = L * (0.5 * s * s + 0.1 * s);
      const cupV = L * 0.12 * q * q;
      const p = c.clone().addScaledVector(dir, s * L * 0.92).addScaledVector(side, hw).addScaledVector(n, rise + cupV + 0.02);
      return [p.x, p.y, p.z];
    }, { up: n, light: (u, v) => (u === 2 && v === 1 ? 0.3 : u === 1 && v === 1 ? 0.12 : u === 3 ? 0.06 : -0.04), bend: 0.2 });
  }
  // the heart: a green-gold dome ringed with stamens
  g.ramp(3);
  cluster(g, c.clone().addScaledVector(n, 0.1), R * 0.14, { axis: n, squash: 0.7, lump: 0.1, seed: seed + 2, low: true, light: 0.05 });
  g.ramp(2);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const dir = F.e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(F.e2, Math.sin(a));
    spike(g, c.clone().addScaledVector(n, 0.08).addScaledVector(dir, R * 0.12), dir.clone().addScaledVector(n, 1.4).normalize(), R * 0.24, 0.03, 0.06, 0, 3);
  }
  return { geo: g, head: { x: c.x, y: c.y + 0.2, z: c.z } };
}

/**
 * A yellow dandelion flower: a hollow stem 2 to 2.8 m, a dense head about 1 m across of strap florets in three rings
 * (the outer flat, the inner rising), green bracts under it (the outer ones turned down), and a rosette of toothed
 * leaves. Splat [stem, dandelion, bract, stem]. Returns { geo, head }.
 */
export function dandelionFlower(seed, { H = 2.4, R = 0.5, tilt = 0.5 } = {}) {
  const rng = new Rng(seed);
  const g = new Geo();
  g.ramp(0);
  for (let k = 0, n = rng.int(5, 7), a0 = rng.float(0, TAU); k < n; k++) basalLeaf(g, 0, 0, a0 + (k / n) * TAU + rng.float(-0.25, 0.25), rng.float(1.2, 1.9), 0.26, 0.55, -0.05);
  const c = V(rng.float(-0.12, 0.12), H, 0.22 + rng.float(0, 0.15));
  stemTo(g, 0, 0, c.clone().add(V(0, -0.1, -0.04)), 0.075, 0.06, 0.2, 5, -0.02);
  const n = V(0, Math.cos(tilt), Math.sin(tilt));
  const F = headFrame(n);
  // bracts: an inner cup and outer ones turned down
  g.ramp(2);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const dir = F.e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(F.e2, Math.sin(a));
    const down = i % 2 ? -0.9 : 0.25;
    spike(g, c.clone().addScaledVector(n, -0.1), dir.clone().addScaledVector(n, down).normalize(), R * (i % 2 ? 0.42 : 0.3), 0.05, -0.06, 0, 3, 0.3);
  }
  // the florets: straps in three rings
  g.ramp(1);
  const rings = [[24, 1.0, 0.12], [17, 0.72, 0.45], [11, 0.42, 1.0]];
  rings.forEach(([cnt, len, up], ri) => {
    for (let i = 0; i < cnt; i++) {
      const a = (i / cnt) * TAU + ri * 0.4 + rng.float(-0.06, 0.06);
      const dir = F.e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(F.e2, Math.sin(a));
      const side = V().crossVectors(n, dir).normalize();
      const d2 = dir.clone().addScaledVector(n, up).normalize();
      const a0 = c.clone().addScaledVector(n, 0.04 + ri * 0.05).addScaledVector(dir, R * 0.08);
      const b0 = a0.clone().addScaledVector(d2, R * len * rng.float(0.9, 1.05));
      const nn = n.clone().addScaledVector(dir, 0.25).normalize();
      strip(g, a0, b0, R * (ri === 0 ? 0.17 : 0.14), side, nn, -0.06 + ri * 0.05, 0, false, 0.06 + ri * 0.04);
    }
  });
  return { geo: g, head: { x: c.x, y: c.y + 0.18, z: c.z } };
}

// ---- the dandelion clocks ---------------------------------------------------------------------------------------

/**
 * One parachute seed for the clock's head and for flight, in the seed's own frame: the pappus (an eight-pointed star
 * of bristles opening outwards) at the origin, facing +d, the beak (two crossed strips, both windings) running back
 * along -d to the achene. blend 1 on the beak and achene (the beak ramp). R: the head's radius (sets the sizes).
 */
export function seedInto(g, c, d, R, rng, { beak = 0.5, light = 0 } = {}) {
  const [e1, e2] = frame(d);
  const pr = 0.3 * R; // the star's reach
  // the star
  const cen = g.v(c.x + d.x * 0.02, c.y + d.y * 0.02, c.z + d.z * 0.02, d.x, d.y, d.z, light - 0.06, 0);
  const pts = [], inn = [];
  const a0 = rng.float(0, TAU);
  for (let k = 0; k < 8; k++) {
    const a = a0 + (k / 8) * TAU + rng.float(-0.12, 0.12);
    const ox = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
    const pd = ox.clone().addScaledVector(d, 0.62).normalize();
    const len = pr * rng.float(0.8, 1.1);
    const p = c.clone().addScaledVector(pd, len);
    const nn = d.clone().addScaledVector(pd, 0.35).normalize();
    pts.push(g.v(p.x, p.y, p.z, nn.x, nn.y, nn.z, light + 0.05 + rng.float(-0.03, 0.04), 0));
    const ai = a + TAU / 16;
    const oi = e1.clone().multiplyScalar(Math.cos(ai)).addScaledVector(e2, Math.sin(ai));
    const q = c.clone().addScaledVector(oi, 0.055 * R).addScaledVector(d, 0.03 * R);
    inn.push(g.v(q.x, q.y, q.z, d.x, d.y, d.z, light - 0.02, 0));
  }
  for (let k = 0; k < 8; k++) {
    g.tri(cen, inn[(k + 7) % 8], pts[k]);
    g.tri(cen, pts[k], inn[k]);
  }
  // the beak, back towards the head's heart, and the achene at its end
  const b0 = c.clone().addScaledVector(d, -0.015), b1 = c.clone().addScaledVector(d, -beak * R);
  strip(g, b0, b1, 0.05, e1, d, light - 0.08, 1, true, light - 0.14);
  strip(g, b0, b1, 0.05, e2, d, light - 0.08, 1, true, light - 0.14);
  spike(g, b1.clone().addScaledVector(d, -0.02 * R), d.clone().negate(), 0.12 * R, 0.035, -0.12, 1, 3, 0.2);
}

/**
 * A dandelion clock: a stem 4 to 5 m (pale green, leaning a little), a rosette of big toothed leaves, and a head
 * about 1.6 m across of N parachute seeds round a small receptacle, lit as one soft ball. Returns { stem (clockStem
 * ramp: the stem, the receptacle and the turned-down bracts), rosette (the same ramp: the big toothed leaves), head (pappus ramp, ramp2 beak: every seed),
 * bald (the same ramps: a few stragglers left on the bald head), seeds: [{ d, c }] (each seed's direction and
 * pappus centre in the model's frame), headC: the head's centre, R, H }.
 */
export function dandelionClock(seed, { H = 4.5, R = 0.95, N = 150, leaves = true } = {}) {
  const rng = new Rng(seed);
  const stem = new Geo();
  const lean = rng.float(0.2, 0.4), la = rng.float(0, TAU);
  const headC = V(Math.cos(la) * lean, H, Math.sin(la) * lean);
  const pts = smoothPath([V(0, -0.15, 0), V(Math.cos(la) * lean * 0.08, H * 0.45, Math.sin(la) * lean * 0.08), V(Math.cos(la) * lean * 0.55, H * 0.85, Math.sin(la) * lean * 0.55), headC.clone().add(V(0, -R * 0.1, 0))], 3);
  tube(stem, pts, pts.map((_, i) => 0.12 - 0.045 * (i / (pts.length - 1))), { sides: 6, cap: false, light: (t) => -0.1 + 0.14 * t });
  const rosette = new Geo();
  if (leaves) for (let k = 0, n = rng.int(5, 6), a0 = rng.float(0, TAU); k < n; k++) basalLeaf(rosette, 0, 0, a0 + (k / n) * TAU + rng.float(-0.25, 0.25), rng.float(2.0, 2.9), 0.36, 0.55, -0.06);
  // the receptacle and the bracts turned down under it
  cluster(stem, headC.clone().add(V(0, -R * 0.02, 0)), R * 0.15, { squash: 0.75, lump: 0.25, seed, light: 0.06 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const dir = V(Math.cos(a), -1.6, Math.sin(a)).normalize();
    spike(stem, headC.clone().add(V(Math.cos(a) * R * 0.1, -R * 0.12, Math.sin(a) * R * 0.1)), dir, R * 0.38, 0.045, -0.04, 0, 3, 0.3);
  }
  const head = new Geo();
  const bald = new Geo();
  const seeds = [];
  const dirs = sphereDirs(Math.round(N * 1.22), rng, -0.64, 0.3);
  dirs.forEach((d, i) => {
    const c = headC.clone().addScaledVector(d, R * 0.66);
    const light = (d.y > 0.2 ? 0.03 : 0) + rng.float(-0.04, 0.04);
    seedInto(head, c, d, R, rng, { light });
    seeds.push({ d, c, light });
    // a few stragglers stay on the bald head (low down, where the breath doesn't reach)
    if (i % 23 === 7 && d.y < 0.1) seedInto(bald, c, d, R, rng, { light });
  });
  // the bald receptacle's pits: small dark dimples on its dome (in the bald geo, so the full head hides them)
  for (const d of sphereDirs(16, rng, -0.3, 0.4)) {
    const p = headC.clone().addScaledVector(d, R * 0.15);
    spike(bald, p, d, R * 0.05, 0.03, -0.1, 1, 3, 0.4);
  }
  return { stem, rosette, head, bald, seeds, headC, R, H };
}

/** the flying seed: one parachute in its own frame (pappus at the origin facing +y, the beak hanging under it) */
export function flyingSeed(R = 0.95) {
  const g = new Geo();
  const rng = new Rng(77);
  seedInto(g, V(0, 0, 0), V(0, 1, 0), R, rng, { beak: 0.55, light: 0.02 });
  return g;
}

// ---- ferns ------------------------------------------------------------------------------------------------------

/**
 * A fern: n fronds 10 to 14 m long arching out from a crown (rachis, pinnae with lobed edges, smaller towards the
 * tip and the base), and a few curled fiddleheads in the middle. Returns { frond (fern ramp, ramp2 fernDeep),
 * rachis (rachis ramp), fiddle (fiddle ramp, ramp2 scale), top, reach }.
 */
export function fernPlant(seed, { L = 12, n = 7, fiddles = 2, pairs = 14 } = {}) {
  const rng = new Rng(seed);
  const frond = new Geo();
  const rach = new Geo();
  const fid = new Geo();
  let top = 0, reach = 0;
  const a0 = rng.float(0, TAU);
  for (let f = 0; f < n; f++) {
    const az = a0 + (f / n) * TAU + rng.float(-0.25, 0.25);
    const dx = Math.cos(az), dz = Math.sin(az);
    const Lf = L * rng.float(0.78, 1.04);
    const tilt0 = rng.float(0.3, 0.6), tilt1 = rng.float(1.75, 2.25), curve = rng.float(1.2, 1.7);
    const segs = 12;
    const P = [], T = [];
    let px = dx * 0.35, py = -0.1, pz = dz * 0.35;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const th = tilt0 + (tilt1 - tilt0) * Math.pow(t, curve);
      if (i > 0) {
        const tm = (i - 0.5) / segs;
        const thm = tilt0 + (tilt1 - tilt0) * Math.pow(tm, curve);
        const ds = Lf / segs;
        px += Math.sin(thm) * dx * ds;
        py += Math.cos(thm) * ds;
        pz += Math.sin(thm) * dz * ds;
      }
      P.push(V(px, py, pz));
      T.push(V(Math.sin(th) * dx, Math.cos(th), Math.sin(th) * dz));
      top = Math.max(top, py);
      reach = Math.max(reach, Math.hypot(px, pz));
    }
    tube(rach, P, P.map((_, i) => 0.13 * (1 - 0.72 * (i / segs)) + 0.02), { sides: 4, cap: true, light: (t) => -0.08 + 0.1 * t });
    const side = V(-dz, 0, dx);
    const deep = f % 3 === 0 ? 1 : 0;
    const fl = rng.float(-0.06, 0.05);
    const at = (t) => {
      const k = t * segs, i = Math.min(segs - 1, Math.floor(k)), u = k - i;
      return { p: P[i].clone().lerp(P[i + 1], u), t: T[i].clone().lerp(T[i + 1], u).normalize() };
    };
    for (let k = 0; k < pairs; k++) {
      const tk = 0.14 + 0.83 * (k / (pairs - 1));
      for (const sgn of [-1, 1]) {
        const t = clamp(tk + sgn * 0.012);
        const { p, t: tan } = at(t);
        const N = V().crossVectors(side, tan).normalize(); // the frond's upper face
        const shape = Math.pow(Math.sin(Math.PI * clamp((t - 0.06) / 0.98)), 0.75);
        const Lp = 0.19 * Lf * shape * rng.float(0.9, 1.06) + 0.15;
        const dir = side.clone().multiplyScalar(sgn).addScaledVector(tan, 0.62).normalize();
        const ps = V().crossVectors(N, dir).normalize();
        const droop = rng.float(0.12, 0.24);
        const nu = 5;
        surf(frond, nu, 2, (i, j) => {
          const s = i / nu;
          const lobe = i % 2 ? 1 : 0.6;
          const w = Lp * 0.17 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + s * 0.95)), 0.6) * lobe * (s >= 1 ? 0 : 1);
          const q = j - 1;
          const c = p.clone().addScaledVector(dir, Lp * s).addScaledVector(N, -droop * Lp * s * s + (q === 0 ? 0.02 * Lp : 0));
          c.addScaledVector(ps, w * q);
          return [c.x, c.y, c.z];
        }, { up: N, light: (i, j) => fl + (j === 1 ? -0.09 : 0.03) + 0.06 * (i / nu) - 0.12 * (1 - smoothstep(0.1, 0.4, t)) + 0.03 * t - (i === 0 ? 0.08 : 0), blend: () => deep, bend: 0.15 });
      }
    }
  }
  // the fiddleheads: a stalk rising, then a crozier coiling over and in, furred with brown scales
  for (let k = 0; k < fiddles; k++) {
    const az = rng.float(0, TAU);
    const hx = Math.cos(az), hz = Math.sin(az);
    const Hs = rng.float(0.9, 1.9);
    const rho0 = rng.float(0.3, 0.42);
    const bx = rng.float(-0.25, 0.25), bz = rng.float(-0.25, 0.25);
    const pts = [V(bx, -0.1, bz), V(bx + hx * 0.05, Hs * 0.5, bz + hz * 0.05), V(bx, Hs, bz)];
    const C = V(bx + hx * rho0, Hs, bz + hz * rho0);
    for (let i = 1; i <= 16; i++) {
      const a = (i / 16) * 3.1 * Math.PI;
      const rho = rho0 * Math.exp(-0.27 * a);
      pts.push(V(C.x - hx * Math.cos(a) * rho, C.y + Math.sin(a) * rho, C.z - hz * Math.cos(a) * rho));
    }
    tube(fid, pts, pts.map((_, i) => 0.12 - 0.07 * (i / (pts.length - 1))), { sides: 5, cap: true, light: (t) => -0.06 + 0.1 * t, blend: (t) => (t > 0.25 ? 1 : 0), ringLight: (i, j) => ((i + j) % 3 === 0 ? -0.08 : 0.03) });
  }
  return { frond, rachis: rach, fiddle: fid, top, reach };
}

// ---- the blackberry bramble -------------------------------------------------------------------------------------

/** a drupelet berry at c (radius r): glossy drupelets on a little ellipsoid, a green calyx on top. ramp: splat slot */
export function berryInto(g, c, r, slot, rng, light = 0) {
  g.ramp(slot);
  cluster(g, c, r * 0.76, { squash: 1.1, lump: 0.05, seed: rng.int(0, 999), low: true, light: light - 0.14 });
  const dirs = sphereDirs(30, rng, -0.95, 0.25);
  for (const d of dirs) {
    const p = c.clone().add(V(d.x * r * 0.8, d.y * r * 0.9, d.z * r * 0.8));
    const b = g.count;
    gem(g, p.x, p.y, p.z, r * 0.25, r * 0.25, light + (d.y > 0.3 ? 0.04 : -0.04));
    g.c[b * 3] += 0.42; // the gloss: each drupelet's top vertex bright
  }
  // the calyx: a few small sepals turned back over the top
  g.ramp(2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rng.float(-0.2, 0.2);
    spike(g, c.clone().add(V(0, r * 0.92, 0)), V(Math.cos(a), 0.35, Math.sin(a)).normalize(), r * 0.55, 0.05, -0.1, 0, 3, 0.3);
  }
}

/** a bramble leaf: five (or three) serrated, folded leaflets on a petiole from p towards dir */
function bramLeaf(g, p, dir, size, rng, light = 0) {
  const n = rng.chance(0.6) ? 5 : 3;
  const up = V(0, 1, 0);
  const tip = p.clone().addScaledVector(dir, 0.45 * size).add(V(0, 0.12 * size, 0));
  tube(g, [p, tip], [0.045, 0.035], { sides: 3, cap: false, light: -0.1 });
  const side = V().crossVectors(up, dir).normalize();
  for (let k = 0; k < n; k++) {
    const spread = n === 5 ? [-1.25, -0.6, 0, 0.6, 1.25][k] : [-0.75, 0, 0.75][k];
    const ld = dir.clone().multiplyScalar(Math.cos(spread)).addScaledVector(side, Math.sin(spread)).normalize();
    const L = size * (k === (n - 1) / 2 ? 1 : Math.abs(spread) > 1 ? 0.62 : 0.82) * rng.float(0.9, 1.05);
    const ls = V().crossVectors(up, ld).normalize();
    const droop = rng.float(0.1, 0.25);
    surf(g, 6, 2, (i, j) => {
      const u = i / 6;
      const q = j - 1;
      const w = L * 0.3 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.98)), 0.75) * (i % 2 ? 1 : 0.86);
      const c = tip.clone().addScaledVector(ld, L * u).add(V(0, -droop * L * u * u + Math.abs(q) * w * 0.25, 0));
      c.addScaledVector(ls, w * q);
      return [c.x, c.y, c.z];
    }, { light: (i, j) => light + (j === 1 ? -0.06 : 0.04) + 0.03 * (i / 6), blend: (i, j) => (j === 1 ? 1 : 0), bend: 0.2 });
  }
}

/** a bramble flower (spring): five pale petals round a ring of stamens. Splat slot 1 petals, slot 3 the heart */
function bramFlowerInto(g, c, n, r, rng) {
  const F = headFrame(n);
  g.ramp(1);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rng.float(-0.1, 0.1);
    const dir = F.e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(F.e2, Math.sin(a));
    const side = V().crossVectors(n, dir).normalize();
    const p0 = c.clone().addScaledVector(dir, r * 0.15), p1 = c.clone().addScaledVector(dir, r).addScaledVector(n, r * 0.12);
    strip(g, p0, p1, r * 0.75, side, n, 0.0, 0, false, 0.06);
  }
  g.ramp(3);
  cluster(g, c.clone().addScaledVector(n, 0.05), r * 0.22, { axis: n, squash: 0.6, lump: 0.2, seed: rng.int(0, 999), low: true, light: 0.05 });
}

/**
 * The bramble: arching canes (thick, wine-red over green, with thorns), laterals carrying leaves and berry clusters,
 * round its own centre. r: the thicket's radius; ripe: [x, y, z] (relative to the centre) where the ripest berry
 * hangs (a lateral ends just above it). Returns { cane (cane ramp, ramp2 caneGreen), bits (splat [berryBlack,
 * berryRed, berryGreen, thorn]: berries, thorns, calyces), leaves (bramLeaf, ramp2 vein), flowers (splat [bract,
 * bramFlower, bramFlower, disc]), berries: [{ x, y, z, r }], tips, colliders: [{ x, z, r }] }.
 */
export function bramble(seed, { r = 5, ripe = [0.8, 3.4, -1.4], zs = 1 / 1.15, avoid = null } = {}) {
  const rng = new Rng(seed);
  const cane = new Geo(), bits = new Geo(), leaves = new Geo(), flowers = new Geo();
  const berries = [];
  const up = V(0, 1, 0);
  const nCanes = 21;
  const laterals = [];
  for (let k = 0; k < nCanes; k++) {
    const az = (k / nCanes) * TAU + rng.float(-0.3, 0.3);
    const dx = Math.cos(az), dz = Math.sin(az) * zs;
    const b = V(rng.float(-1.5, 1.5), -0.2, rng.float(-1.3, 1.3));
    let reach = r * rng.float(0.72, 1.18);
    // canes that would reach onto a trail (or another kept spot) stop short of it
    if (avoid) for (let tries = 0; tries < 8 && reach > 1.6; tries++) {
      let hit = false;
      for (const f of [0.55, 0.8, 1.0]) if (avoid(b.x + dx * reach * f, b.z + dz * reach * f)) { hit = true; break; }
      if (!hit) break;
      reach *= 0.8;
    }
    const hp = Math.min(rng.float(2.4, 4.8), 1.2 + reach * 0.75);
    const tipY = rng.chance(0.6) ? rng.float(-0.1, 0.3) : rng.float(0.5, 1.4);
    const wob = rng.float(-0.8, 0.8);
    const ctrl = [
      b,
      b.clone().add(V(dx * reach * 0.12, hp * 0.6, dz * reach * 0.12)),
      b.clone().add(V(dx * reach * 0.38 - dz * wob * 0.5, hp, dz * reach * 0.38 + dx * wob * 0.5)),
      b.clone().add(V(dx * reach * 0.7 - dz * wob, (hp + tipY) * 0.55, dz * reach * 0.7 + dx * wob)),
      b.clone().add(V(dx * reach - dz * wob * 1.2, tipY, dz * reach + dx * wob * 1.2)),
    ];
    const pts = smoothPath(ctrl, 4);
    const R0 = rng.float(0.17, 0.24);
    tube(cane, pts, pts.map((_, i) => R0 * (1 - 0.55 * (i / (pts.length - 1)))), { sides: 5, cap: true, light: (t) => -0.06 + 0.06 * t, blend: (t, j) => ((j + k) % 5 < 2 ? 1 : 0), ringLight: (i, j) => (j % 5 === 0 ? -0.06 : 0) });
    // thorns along it, pointing back and out
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const seg = pts[i].distanceTo(pts[i - 1]);
      acc += seg;
      while (acc > 0.5) {
        acc -= 0.5;
        const tan = pts[i].clone().sub(pts[i - 1]).normalize();
        const [e1, e2] = frame(tan);
        const a = rng.float(0, TAU);
        const out = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
        const rr = R0 * (1 - 0.55 * (i / (pts.length - 1)));
        const base = pts[i].clone().addScaledVector(out, rr * 0.9);
        bits.ramp(3);
        spike(bits, base, out.clone().addScaledVector(tan, -0.6).normalize(), rng.float(0.22, 0.32), 0.075, rng.float(0.0, 0.1), 0, 3, 0.4);
      }
    }
    // leaves at nodes along the cane; laterals from its arch
    for (let i = 2; i < pts.length - 1; i += 2) {
      const tan = pts[i + 1].clone().sub(pts[i]).normalize();
      const side = V().crossVectors(up, tan).normalize().multiplyScalar(i % 2 ? 1 : -1);
      const ld = side.clone().addScaledVector(tan, 0.5).add(V(0, 0.15, 0)).normalize();
      bramLeaf(leaves, pts[i], ld, rng.float(1.0, 1.35), rng, rng.float(-0.04, 0.04));
    }
    for (const t of [0.4, 0.62, 0.82]) {
      if (!rng.chance(0.75)) continue;
      const i = Math.floor(t * (pts.length - 1));
      laterals.push({ p: pts[i].clone(), dir: V(dx + rng.float(-0.6, 0.6), rng.float(-0.5, 0.1), dz + rng.float(-0.6, 0.6)).normalize(), L: rng.float(1.2, 2.2) });
    }
  }
  // the ripest berry's lateral: from the nearest arch, ending right over it
  const ripeP = V(...ripe);
  {
    const from = ripeP.clone().add(V(-0.9, 1.4, 0.6));
    const pts = smoothPath([from, from.clone().lerp(ripeP, 0.5).add(V(0, 0.3, 0)), ripeP.clone().add(V(0, 0.62, 0))], 3);
    tube(cane, pts, pts.map((_, i) => 0.09 - 0.035 * (i / (pts.length - 1))), { sides: 4, cap: true, light: 0 });
    tube(cane, [from.clone().add(V(0.3, 0.9, -0.2)), from], [0.12, 0.1], { sides: 4, cap: false });
    bramLeaf(leaves, pts[2], V(0.6, 0.2, -0.8).normalize(), 1.15, rng, 0.02);
  }
  // laterals: leaves and a cluster of berries (or flowers in spring) at the end
  const flowerSpots = [];
  for (const lt of laterals) {
    const end = lt.p.clone().addScaledVector(lt.dir, lt.L);
    if (end.y < 0.9) end.y = 0.9 + rng.float(0, 0.4);
    if (end.distanceTo(ripeP) < 1.3) continue;
    const pts = smoothPath([lt.p, lt.p.clone().lerp(end, 0.5).add(V(0, 0.35, 0)), end], 2);
    tube(cane, pts, pts.map((_, i) => 0.085 - 0.03 * (i / (pts.length - 1))), { sides: 4, cap: true });
    bramLeaf(leaves, pts[1], lt.dir.clone().add(V(0, 0.3, 0)).normalize(), rng.float(0.9, 1.2), rng);
    const nb = rng.int(2, 5);
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * TAU + rng.float(-0.4, 0.4);
      const ped = i === 0 ? 0 : rng.float(0.35, 0.6);
      const bc = end.clone().add(V(Math.cos(a) * ped, -0.45 - rng.float(0, 0.35), Math.sin(a) * ped));
      tube(cane, [end, end.clone().lerp(bc, 0.5).add(V(0, 0.08, 0)), bc.clone().add(V(0, 0.3, 0))], [0.04, 0.035, 0.03], { sides: 3, cap: false, blend: 1 });
      const roll = rng.next();
      const slot = roll < 0.55 ? 0 : roll < 0.85 ? 1 : 2;
      const br = slot === 2 ? rng.float(0.2, 0.26) : rng.float(0.3, 0.38);
      berryInto(bits, bc, br, slot, rng, (slot === 0 ? -0.1 : 0) + rng.float(-0.03, 0.03));
      berries.push({ x: bc.x, y: bc.y, z: bc.z, r: br, slot });
    }
    flowerSpots.push({ c: end.clone().add(V(0, 0.12, 0)), n: lt.dir.clone().add(V(0, 1.4, 0)).normalize() });
  }
  // spring flowers on the laterals' ends and along the arches
  for (const f of flowerSpots) {
    bramFlowerInto(flowers, f.c, f.n, rng.float(0.42, 0.55), rng);
    if (rng.chance(0.6)) bramFlowerInto(flowers, f.c.clone().add(V(rng.float(-0.6, 0.6), -0.3, rng.float(-0.6, 0.6))), f.n, rng.float(0.36, 0.48), rng);
  }
  const colliders = [{ x: 0, z: 0, r: r * 0.5 }, { x: r * 0.4, z: r * 0.25, r: r * 0.32 }, { x: -r * 0.4, z: -r * 0.2, r: r * 0.32 }];
  return { cane, bits, leaves, flowers, berries, colliders };
}

/** the ripest berry on its own (it can be plucked and carried): splat [berryBlack, ...], a short stalk stub on top */
export function ripeBerry(seed, r = 0.42) {
  const rng = new Rng(seed);
  const g = new Geo();
  berryInto(g, V(0, 0, 0), r, 0, rng, -0.08);
  g.ramp(2);
  tube(g, [V(0, r * 0.9, 0), V(0.02, r * 1.35, 0)], [0.04, 0.032], { sides: 3, cap: true, light: -0.05 });
  return g;
}

// ---- fallen leaves ----------------------------------------------------------------------------------------------

/**
 * A fallen leaf, lying on the ground along +x from the origin (its stalk end): an oak leaf (lobed) or a beech leaf
 * (oval, wavy, straight parallel veins), L long, its edges curled up, its tip lifted, a little twisted. The midrib
 * and the lateral veins are darker. Plain geometry (one ramp per material).
 */
export function fallenLeaf(seed, kind = 'oak', L = 2.2) {
  const rng = new Rng(seed);
  const g = new Geo();
  const W = kind === 'oak' ? L * 0.36 : L * 0.3;
  const nu = kind === 'oak' ? 14 : 9;
  const lobes = rng.float(4.2, 5.2);
  const ph = rng.float(0, 0.5);
  const curl = rng.float(0.15, 0.55), lift = rng.float(0.05, 0.35), twist = rng.float(-0.35, 0.35);
  const hw = (u) => {
    if (kind === 'oak') {
      const env = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.02)), 0.65) * (0.65 + 0.35 * Math.min(1, u * 1.6));
      return W * env * (0.6 + 0.4 * Math.pow(Math.abs(Math.sin(Math.PI * lobes * u + ph)), 0.55));
    }
    return W * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.04)), 0.8) * (0.95 + 0.05 * Math.sin(u * 40));
  };
  const yAt = (u, q) => 0.05 + curl * W * q * q * (0.6 + 0.4 * u) + lift * L * Math.pow(u, 3) + twist * q * W * u;
  // stalk
  const s0 = V(-0.35 * L * 0.25, 0.04, 0), s1 = V(0.02, 0.06, 0);
  strip(g, s0, s1, 0.06, V(0, 0, 1), V(0, 1, 0), -0.12, 0, false, -0.1);
  surf(g, nu, 4, (i, j) => {
    const u = i / nu;
    const q = (j - 2) / 2;
    const w = hw(u) * (j === 2 ? 0 : Math.sign(q) * (Math.abs(q) === 1 ? 1 : 0.5));
    return [u * L, yAt(u, q) + (j === 2 ? 0.015 : 0), w];
  }, { light: (i, j) => (j === 2 ? -0.16 : Math.abs(j - 2) === 2 ? 0.05 : 0) + rng.float(-0.03, 0.03), bend: 0.2 });
  // lateral veins: thin dark strips over the face, from the midrib out to each lobe (oak) or straight and parallel
  const nv = kind === 'oak' ? 4 : 7;
  for (let k = 0; k < nv; k++) {
    const u = kind === 'oak' ? (k + 0.5 + ph / Math.PI) / (lobes + 0.3) : 0.12 + (k / (nv - 1)) * 0.74;
    if (u >= 0.95) continue;
    for (const sgn of [-1, 1]) {
      const u2 = Math.min(0.97, u + 0.08);
      const w2 = hw(u2) * 0.82;
      const a = V(u * L, yAt(u, 0) + 0.03, 0), b = V(u2 * L, yAt(u2, sgn * 0.82) + 0.03, sgn * w2);
      const dir = b.clone().sub(a).normalize();
      strip(g, a, b, 0.055, V(-dir.z, 0, dir.x), V(0, 1, 0), -0.2, 0);
    }
  }
  return g;
}

// ---- small mushrooms --------------------------------------------------------------------------------------------

/**
 * A mushroom at (x, z): a stem and a lathed cap with gills (or a ridged underside) seen from below. kind: 'bonnet'
 * (a small conical tan cap on a tall thin stem), 'brown' (a broad convex brown cap: the frog can hop onto these),
 * 'chanterelle' (a golden funnel with a wavy rim), 'waxcap' (a small red one), 'inkcap' (a tall shaggy grey bell),
 * 'fairy' (the ring's pale cream ones). Splat slots: [stem, capA, capB, gill] per material (see flora.js). Returns
 * { top, r }: the cap's top height and radius.
 */
export function mushroomInto(g, x, z, kind, s, rng, slots) {
  const sides = kind === 'bonnet' || kind === 'waxcap' || kind === 'fairy' ? 8 : kind === 'russula' ? 13 : 11;
  const lean = rng.float(0, 0.12) * s, la = rng.float(0, TAU);
  const spec = {
    bonnet: { R: 0.34, h: 1.15, sr: 0.07, prof: [[1, 0], [0.9, 0.22], [0.62, 0.5], [0.3, 0.74], [0, 0.82]] },
    brown: { R: 0.95, h: 1.05, sr: 0.2, prof: [[1, -0.05], [0.96, 0.14], [0.8, 0.34], [0.52, 0.47], [0.2, 0.53], [0, 0.54]] },
    chanterelle: { R: 0.55, h: 0.75, sr: 0.16, prof: [[1, 0.12], [0.82, 0.18], [0.5, 0.12], [0.2, 0.06], [0, 0.05]] },
    waxcap: { R: 0.42, h: 0.7, sr: 0.09, prof: [[1, 0], [0.92, 0.2], [0.65, 0.42], [0.3, 0.58], [0, 0.62]] },
    // (polish 1, the critic's S8: they read as grey ghosts) a shaggy ink cap: a tall cream bell standing clear of a
    // white stem, shaggy rows of scales, a tan crown and the rim gone inky black where it starts to melt
    inkcap: { R: 0.34, h: 1.05, sr: 0.1, prof: [[0.84, -1.0], [0.97, -0.62], [1, -0.15], [0.96, 0.42], [0.8, 0.95], [0.5, 1.3], [0.18, 1.42], [0, 1.44]] },
    fairy: { R: 0.32, h: 0.62, sr: 0.07, prof: [[1, 0], [0.92, 0.18], [0.68, 0.36], [0.34, 0.48], [0, 0.5]] },
    // a russula: a flat, slightly dished cap in a strong colour on a stout white stem (the frog's stepping caps)
    // (polish 1: from the play camera the flat dished cap read as a flat disc lying on the moss) a low dome with a
    // turned-down dark rim, so the cap's edge and its side show
    russula: { R: 0.82, h: 0.95, sr: 0.2, prof: [[0.97, -0.12], [1, 0.02], [0.92, 0.15], [0.74, 0.24], [0.46, 0.29], [0.2, 0.3], [0, 0.3]] },
  }[kind];
  const R = spec.R * s, h = spec.h * s * rng.float(0.85, 1.15), sr = spec.sr * s;
  const top = V(x + Math.cos(la) * lean, h, z + Math.sin(la) * lean);
  // the stem
  g.ramp(slots.stem);
  const stemPts = [V(x, -0.1, z), V(x + Math.cos(la) * lean * 0.3, h * 0.5, z + Math.sin(la) * lean * 0.3), top.clone()];
  tube(g, stemPts, [sr * (kind === 'chanterelle' ? 0.9 : 1.25), sr, sr * (kind === 'chanterelle' ? 1.6 : 0.95)], { sides: 6, cap: false, light: (t) => -0.04 + 0.08 * t });
  // the cap: the profile lathed round, the rim a little ragged
  g.ramp(slots.cap);
  const wav = kind === 'chanterelle' ? 0.12 : kind === 'russula' ? 0.05 : 0.03;
  const rings = spec.prof.map(([rr, yy], k) => {
    const ring = [];
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU;
      const rag = 1 + (k === 0 ? Math.sin(a * 5 + rng.float(0, 3)) * wav : 0);
      const px = top.x + Math.cos(a) * R * rr * rag, pz = top.z + Math.sin(a) * R * rr * rag;
      const py = top.y + yy * R + (k === 0 ? Math.sin(a * 3) * wav * R * 0.6 : 0);
      // the normal: from the profile's slope
      const nxt = spec.prof[Math.min(spec.prof.length - 1, k + 1)], prv = spec.prof[Math.max(0, k - 1)];
      const dr = nxt[0] - prv[0], dy = nxt[1] - prv[1];
      let nr = -dy, ny = dr;
      if (ny < 0) { nr = -nr; ny = -ny; }
      if (kind === 'chanterelle' && k > 1) { nr = -0.3; ny = 1; }
      const nl = Math.hypot(nr, ny) || 1;
      const lt = (k === spec.prof.length - 1 ? 0.06 : 0) + (k === 0 ? -0.06 : 0) + ((j + k) % 2 ? 0.02 : -0.02) + (kind === 'inkcap' ? (k === 0 ? -0.62 : k === 1 ? -0.26 : k >= spec.prof.length - 2 ? -0.16 : (j + k) % 3 === 0 ? -0.13 : 0.06) : 0) + (kind === 'russula' ? (k === 0 ? -0.2 : k === 1 ? -0.06 : k >= spec.prof.length - 3 ? 0.07 : 0) : 0);
      ring.push(g.v(px, py, pz, (Math.cos(a) * nr) / nl, ny / nl, (Math.sin(a) * nr) / nl, lt, 0));
    }
    return ring;
  });
  for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < sides; j++) {
    const j2 = (j + 1) % sides;
    g.quad(rings[k][j], rings[k + 1][j], rings[k + 1][j2], rings[k][j2]);
  }
  // white warts on a share of the brown caps? no: speckles on the bonnets and waxcaps only (lighter dots)
  if (kind === 'brown' && rng.chance(0.4)) {
    for (let i = 0; i < 5; i++) {
      const a = rng.float(0, TAU), d = rng.float(0.15, 0.55) * R;
      gem(g, top.x + Math.cos(a) * d, top.y + R * 0.5 - (d / R) * R * 0.18, top.z + Math.sin(a) * d, 0.06 * s, 0.03 * s, 0.14, 0, true);
    }
  }
  // the underside: gills from the rim in to the stem (dark radial lines), or the chanterelle's ridges
  g.ramp(slots.gill);
  const rim = spec.prof[0];
  const yRim = top.y + rim[1] * R - 0.01;
  const yIn = kind === 'chanterelle' ? top.y - R * 0.25 : top.y - R * 0.06;
  const outer = [], inner = [];
  for (let j = 0; j < sides * 2; j++) {
    const a = (j / (sides * 2)) * TAU;
    const rr = R * rim[0] * 0.97;
    outer.push(g.v(top.x + Math.cos(a) * rr, yRim, top.z + Math.sin(a) * rr, 0, -1, 0, j % 2 ? -0.2 : 0.02, 0));
    inner.push(g.v(top.x + Math.cos(a) * sr * 1.2, yIn, top.z + Math.sin(a) * sr * 1.2, 0, -1, 0, -0.1, 0));
  }
  for (let j = 0; j < sides * 2; j++) {
    const j2 = (j + 1) % (sides * 2);
    g.quad(outer[j], outer[j2], inner[j2], inner[j]);
  }
  const capTop = top.y + Math.max(...spec.prof.map((p) => p[1])) * R;
  return { x: top.x, z: top.z, top: capTop, r: R * rim[0], h };
}

/** a cluster of n mushrooms of one kind round (0, 0) within `spread`; returns { geo, caps: [{ x, z, top, r }] } */
export function mushroomCluster(seed, kind, n, spread, s, slots) {
  const rng = new Rng(seed);
  const g = new Geo();
  const caps = [];
  for (let i = 0; i < n; i++) {
    const a = rng.float(0, TAU), d = i === 0 ? 0 : rng.float(0.35, 1) * spread;
    const si = s * (i === 0 ? 1.15 : rng.float(0.55, 1.0));
    let x = Math.cos(a) * d, z = Math.sin(a) * d;
    // keep the caps from passing through each other
    for (let tries = 0; tries < 6 && caps.some((c) => Math.hypot(c.x - x, c.z - z) < (c.r + 0.3 * si) * 0.9); tries++) {
      const b = rng.float(0, TAU);
      x += Math.cos(b) * 0.4 * s;
      z += Math.sin(b) * 0.4 * s;
    }
    caps.push(mushroomInto(g, x, z, kind, si, rng, slots));
  }
  return { geo: g, caps };
}
