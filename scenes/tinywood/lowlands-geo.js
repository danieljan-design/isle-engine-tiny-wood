import * as THREE from 'three';
import { Rng, smoothstep, clamp, vnoise } from '../../engine/noise.js';
import { Geo, tube } from '../homestead/flora-geo.js';
import { spike } from './flora-plants.js';

// The lowlands' modelling helpers (lowlands.js, area brief 3): a grid writer that winds every quad to agree with its
// normal (closed shapes: bodies, caps), lathes and ellipsoids, giant fallen leaves draped over the ground (oak, beech,
// sweet chestnut), glowing mushrooms (bonnets and parasols, stems in one Geo and the glowing caps in another), soil
// mounds (molehills), and hanging roots. Everything writes into flora's Geo (homestead/flora-geo.js, read only):
// per-vertex light shift and ramp2 blend, and a splat slot per vertex (Geo.ramp).

export const TAU = Math.PI * 2;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export { Geo, tube, spike };

/**
 * A grid of (nu + 1) x (nv + 1) vertices: fn(i, j) -> { p: [x, y, z], n: [x, y, z], l (light), b (blend) }. Each quad is
 * wound so its front face agrees with the normals (single-sided materials). wrapV joins the last column to the first.
 */
export function grid(g, nu, nv, fn, { wrapV = false } = {}) {
  const idx = [], P = [], N = [];
  const cols = wrapV ? nv : nv + 1;
  for (let i = 0; i <= nu; i++) {
    const row = [], pr = [], nr = [];
    for (let j = 0; j < cols; j++) {
      const o = fn(i, j);
      const n = o.n, nl = Math.hypot(n[0], n[1], n[2]) || 1;
      row.push(g.v(o.p[0], o.p[1], o.p[2], n[0] / nl, n[1] / nl, n[2] / nl, o.l || 0, o.b || 0));
      pr.push(o.p);
      nr.push(n);
    }
    idx.push(row);
    P.push(pr);
    N.push(nr);
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const j2 = wrapV ? (j + 1) % nv : j + 1;
      const a = idx[i][j], b = idx[i][j2], c = idx[i + 1][j2], d = idx[i + 1][j];
      // the quad's own normal from its diagonals (never zero where a row collapses to a point, as at a pole)
      const pa = P[i][j], pb = P[i][j2], pc = P[i + 1][j2], pd = P[i + 1][j];
      const e1 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]], e2 = [pd[0] - pb[0], pd[1] - pb[1], pd[2] - pb[2]];
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const n0 = N[i][j], n1 = N[i + 1][j2];
      const n = [n0[0] + n1[0], n0[1] + n1[1], n0[2] + n1[2]];
      if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) g.quad(a, b, c, d);
      else g.quad(a, d, c, b);
    }
  }
  return idx;
}

/**
 * An ellipsoid (a body, a head) at c with radii r [x, y, z], lumped by `lump` (0..), shaped by an optional
 * fn(dir, p) that may move p (Vector3) and return a light shift. nu rings from bottom to top, nv round.
 */
export function ellip(g, c, r, { nu = 10, nv = 14, lump = 0, seed = 1, light = 0, shape = null, y0 = -1, y1 = 1 } = {}) {
  const d = V(), p = V();
  return grid(g, nu, nv, (i, j) => {
    const lat = -Math.PI / 2 + (Math.asin(y0) + Math.PI / 2 + (Math.asin(y1) - Math.asin(y0)) * (i / nu));
    const lon = (j / nv) * TAU;
    d.set(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon));
    const k = 1 + (lump ? (vnoise(d.x * 3 + seed, d.z * 3 + d.y * 2, seed) - 0.5) * lump : 0);
    p.set(c.x + d.x * r[0] * k, c.y + d.y * r[1] * k, c.z + d.z * r[2] * k);
    let l = typeof light === 'function' ? light(d) : light;
    if (shape) l += shape(d, p) || 0;
    // the ellipsoid's normal: the direction scaled by the inverse radii
    return { p: [p.x, p.y, p.z], n: [d.x / r[0], d.y / r[1], d.z / r[2]], l };
  }, { wrapV: true });
}

/**
 * A lathe round the y axis at (x, y, z): prof [[r, h], ...] from the bottom up, `sides` round, light(k, j) per vertex.
 * Normals from the profile's slope (pointing out, or in where `inside` is set).
 */
export function lathe(g, x, y, z, prof, sides = 8, { light = () => 0, rag = 0, rng = null, inside = false } = {}) {
  const ph = rng ? rng.float(0, TAU) : 0;
  return grid(g, prof.length - 1, sides, (k, j) => {
    const a = (j / sides) * TAU;
    const [rr, hh] = prof[k];
    const nx0 = prof[Math.min(prof.length - 1, k + 1)], pv0 = prof[Math.max(0, k - 1)];
    const dr = nx0[0] - pv0[0], dy = nx0[1] - pv0[1];
    let nr = dy, ny = -dr; // outward for a profile climbing up
    if (inside) { nr = -nr; ny = -ny; }
    const w = 1 + (k === 0 ? Math.sin(a * 5 + ph) * rag : 0);
    return { p: [x + Math.cos(a) * rr * w, y + hh, z + Math.sin(a) * rr * w], n: [Math.cos(a) * nr, ny, Math.sin(a) * nr], l: light(k, j) };
  }, { wrapV: true });
}

// ---- giant fallen leaves ----------------------------------------------------------------------------------------

/** half width of a leaf kind at u (0 at the stalk, 1 at the tip), W the widest half width */
function leafHalf(kind, u, W, lobes, ph) {
  if (kind === 'oak') {
    const env = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.02)), 0.65) * (0.65 + 0.35 * Math.min(1, u * 1.6));
    return W * env * (0.58 + 0.42 * Math.pow(Math.abs(Math.sin(Math.PI * lobes * u + ph)), 0.55));
  }
  if (kind === 'chestnut') {
    // long and lance shaped, its rim toothed
    const env = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.03)), 0.9);
    return W * env * (0.92 + 0.08 * Math.abs(Math.sin(u * 46 + ph)));
  }
  // beech: an oval with a wavy rim
  return W * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.04)), 0.75) * (0.95 + 0.05 * Math.sin(u * 38 + ph));
}

/**
 * A big fallen leaf draped over the ground: kind 'oak' | 'beech' | 'chestnut', its stalk at (x, z), lying along ry
 * (radians, 0 = +x), L long, its sides curled up by `curl`, its tip lifted by `lift`, twisted by `twist`. H(x, z) the
 * ground. slot: the splat slot (its colour family). Writes into g; returns { x, z, ry, L, W, kind, curl, lift, twist,
 * local(x, z) -> { u, q } , yAt(u, q) } (the walking surface reads it).
 */
export function leaf(g, { kind = 'oak', x, z, ry = 0, L = 3, curl = 0.3, lift = 0.15, twist = 0, slot = 0, H, seed = 1, light = 0, lobes: lb, sink = 0.04 }) {
  const rng = new Rng(seed);
  const W = L * (kind === 'oak' ? 0.34 : kind === 'chestnut' ? 0.17 : 0.3);
  const lobes = lb ?? rng.float(4.2, 5.2), ph = rng.float(0, 0.5);
  const cs = Math.cos(ry), sn = Math.sin(ry);
  const toW = (lx, lz) => [x + lx * cs - lz * sn, z + lx * sn + lz * cs];
  const yAt = (u, q) => sink + curl * W * q * q * (0.6 + 0.4 * u) + lift * L * Math.pow(u, 3) + twist * q * W * u;
  const nu = kind === 'oak' ? 16 : kind === 'chestnut' ? 14 : 11, nv = 6;
  const nervs = kind === 'oak' ? 5 : kind === 'chestnut' ? 12 : 8;
  g.ramp(slot);
  // the blade: a grid along u and across q, every vertex draped on the ground
  const P = [];
  for (let i = 0; i <= nu; i++) {
    const row = [];
    for (let j = 0; j <= nv; j++) {
      const u = Math.min(0.995, i / nu), q = (j - nv / 2) / (nv / 2);
      const hw = leafHalf(kind, u, W, lobes, ph);
      const [wx, wz] = toW(u * L, q * hw);
      row.push([wx, H(wx, wz) + yAt(u, q), wz]);
    }
    P.push(row);
  }
  // the veins as darker vertex light: the midrib, and the side veins running out and forward from it
  const veinL = (u, q) => {
    let v = Math.abs(q) < 0.01 ? -0.2 : 0;
    for (let k = 0; k < nervs; k++) {
      const uk = kind === 'oak' ? (k + 0.5 + ph / Math.PI) / (lobes + 0.3) : 0.1 + (k / (nervs - 1)) * 0.78;
      const du = Math.abs(u - (uk + 0.1 * Math.abs(q)));
      if (du < 0.55 / nu && Math.abs(q) > 0.05) v = Math.min(v, -0.12);
    }
    return v;
  };
  grid(g, nu, nv, (i, j) => {
    const p = P[i][j];
    const a = P[Math.min(nu, i + 1)][j], b = P[Math.max(0, i - 1)][j], c = P[i][Math.min(nv, j + 1)], d = P[i][Math.max(0, j - 1)];
    const du = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dv = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
    let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
    if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-8 || i === 0) n = [0, 1, 0];
    else n = [n[0] / l + 0, n[1] / l + 0.25, n[2] / l]; // a share of up: soft leafy light
    const u = i / nu, q = (j - nv / 2) / (nv / 2);
    return { p, n, l: light + veinL(u, q) + (Math.abs(q) === 1 ? 0.05 : 0) - 0.05 * smoothstep(0.7, 1, u) + rng.float(-0.03, 0.03) };
  });
  // and a raised midrib (a thin ridge) and the stalk
  {
    const pts = [];
    for (let m = -3; m <= 12; m++) {
      const u = Math.max(0, m / 14);
      const [wx, wz] = m < 0 ? toW(m * 0.06 * L, 0) : toW(u * L, 0);
      pts.push(V(wx, H(wx, wz) + (m < 0 ? sink + 0.05 : yAt(u, 0)) + 0.04, wz));
    }
    tube(g, pts, pts.map((_, i) => Math.max(0.02, 0.05 * L * 0.04 * (1 - i / pts.length) + 0.02)), { sides: 3, cap: false, light: light - 0.16 });
  }
  return {
    x, z, ry, L, W, kind, curl, lift, twist, sink,
    local(px, pz) {
      const dx = px - x, dz = pz - z;
      const lx = dx * cs + dz * sn, lz = -dx * sn + dz * cs;
      const u = lx / L;
      if (u < 0 || u > 1) return null;
      const hw = leafHalf(kind, u, W, lobes, ph);
      if (Math.abs(lz) > hw) return null;
      return { u, q: hw > 1e-4 ? lz / hw : 0 };
    },
    yAt,
  };
}

// ---- glowing mushrooms --------------------------------------------------------------------------------------------

const GLOW_SPEC = {
  // a bonnet (Mycena): a tall cone of a cap on a long thin stem, the gills a brighter ring under it
  bonnet: { R: 0.3, h: 1.2, sr: 0.055, prof: [[1, 0], [0.94, 0.2], [0.72, 0.52], [0.42, 0.82], [0.12, 1.0], [0, 1.03]] },
  // a parasol: a broad, gently domed cap with a turned-down rim
  parasol: { R: 0.62, h: 1.0, sr: 0.1, prof: [[0.97, -0.08], [1, 0.05], [0.88, 0.2], [0.62, 0.32], [0.3, 0.38], [0, 0.4]] },
  // a button: a small round cap, low (the carpet between the bigger ones)
  button: { R: 0.22, h: 0.42, sr: 0.06, prof: [[1, 0], [0.95, 0.28], [0.7, 0.62], [0.35, 0.82], [0, 0.86]] },
};

/**
 * One glowing mushroom standing at (x, y, z), size s: its stem into `gs` (splat 0) and its cap and gills into `gc`
 * (cap slot 0, gills slot 1 of the glow material). Returns { x, z, top, r, h }.
 */
export function glowcap(gs, gc, x, y, z, kind, s, rng, { lean = 0.12, stemSlot = 0, gills = null, freckles = 1 } = {}) {
  const sp = GLOW_SPEC[kind];
  const R = sp.R * s, h = sp.h * s * rng.float(0.85, 1.2), sr = sp.sr * s;
  const la = rng.float(0, TAU), ln = rng.float(0, lean) * h;
  const top = V(x + Math.cos(la) * ln, y + h, z + Math.sin(la) * ln);
  gs.ramp(stemSlot);
  const pts = [V(x, y - 0.1, z), V(x + Math.cos(la) * ln * 0.25, y + h * 0.45, z + Math.sin(la) * ln * 0.25), V(x + Math.cos(la) * ln * 0.7, y + h * 0.85, z + Math.sin(la) * ln * 0.7), top.clone()];
  tube(gs, pts, [sr * 1.35, sr, sr * 0.95, sr * 0.9], { sides: s > 1.5 ? 6 : 4, cap: false, light: (t) => -0.08 + 0.14 * t });
  const sides = s > 1.6 ? 12 : s > 0.9 ? 9 : 7;
  gc.ramp(0);
  const prof = sp.prof.map(([r, hh]) => [r * R, hh * R]);
  const n = prof.length;
  lathe(gc, top.x, top.y, top.z, prof, sides, { light: (k, j) => (k === n - 1 ? 0.1 : k === 0 ? -0.04 : 0) + ((j + k) % 2 ? 0.03 : -0.02) + (kind === 'bonnet' ? (k / n) * 0.06 : 0), rag: 0.04, rng });
  // the gills: a ring from the rim in to the stem, facing down (the brightest part; in their own Geo if given, so
  // they can glow on their own material while the caps stay dark)
  const gg = gills || gc;
  gg.ramp(gills ? 0 : 1);
  const rimR = prof[0][0] * 0.96, yRim = top.y + prof[0][1] - 0.01;
  const ring = [];
  for (let j = 0; j <= sides * 2; j++) ring.push(j);
  grid(gg, 1, sides * 2, (i, j) => {
    const a = (j / (sides * 2)) * TAU;
    const rr = i === 0 ? rimR : sr * 1.3;
    return { p: [top.x + Math.cos(a) * rr, i === 0 ? yRim : top.y - R * 0.12, top.z + Math.sin(a) * rr], n: [0, -1, 0], l: i === 0 ? (j % 2 ? -0.1 : 0.08) : 0.12 };
  }, { wrapV: true });
  if (gills) {
    // seen from above the gills hide under the cap: glowing freckles on its crown carry the light up to the camera
    // (dress2: o.freckles more and bigger, for the great caps round the arena that must glow at the wide view)
    const nsp = Math.round((kind === 'button' ? 2 : kind === 'parasol' ? 7 : 4) * freckles);
    for (let k = 0; k < nsp; k++) {
      const a = rng.float(0, TAU), pk = Math.min(n - 2, 1 + (k % 3));
      const [pr, ph] = prof[pk];
      const fr = R * rng.float(0.07, 0.12) * (freckles > 1 ? 1.35 : 1);
      ellip(gills, V(top.x + Math.cos(a) * pr * 0.97, top.y + ph + fr * 0.2, top.z + Math.sin(a) * pr * 0.97), [fr, fr * 0.45, fr], { nu: 2, nv: 5, light: rng.float(-0.1, 0.1) });
    }
  }
  return { x: top.x, z: top.z, top: top.y + Math.max(...prof.map((p) => p[1])), r: rimR, h };
}

// ---- soil mounds and hanging roots ------------------------------------------------------------------------------

/** a mound of crumbly soil (a molehill) at (x, y, z), radius r, height h, lumpy; a dark hole on its top if `hole` */
export function mound(g, x, y, z, r, h, rng, { hole = false, slot = 0 } = {}) {
  g.ramp(slot);
  const seed = rng.int(1, 999);
  const nr = 5, na = 12;
  grid(g, nr, na, (i, j) => {
    const t = i / nr, a = (j / na) * TAU;
    const rr = r * (1 - t) * (1 + (vnoise(Math.cos(a) * 2 + seed, Math.sin(a) * 2, seed) - 0.5) * 0.35);
    const hh = h * Math.sin((t * Math.PI) / 2) * (hole && t > 0.8 ? 0.82 : 1) + (vnoise(a * 3, t * 4, seed + 1) - 0.5) * h * 0.15;
    const sl = (h / r) * Math.cos((t * Math.PI) / 2);
    return { p: [x + Math.cos(a) * rr, y + hh - 0.05, z + Math.sin(a) * rr], n: [Math.cos(a) * sl, 1, Math.sin(a) * sl], l: (hole && t > 0.8 ? -0.35 : 0) + (vnoise(a * 5, t * 6, seed + 2) - 0.5) * 0.2 + 0.08 * t };
  }, { wrapV: true });
  // crumbs round its foot
  for (let k = 0; k < 7; k++) {
    const a = rng.float(0, TAU), d = r * rng.float(0.95, 1.4), cr = rng.float(0.05, 0.12) * Math.max(1, r);
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    crumb(g, px, y + cr * 0.4, pz, cr, rng.float(-0.1, 0.1));
  }
}

/** a little lump (a crumb of soil, a pebble) */
export function crumb(g, x, y, z, r, light = 0) {
  ellip(g, V(x, y, z), [r, r * 0.7, r * 0.9], { nu: 3, nv: 5, light });
}

/** a hanging root from p0 (its top) down `len` with a wander, radius r0 at the top; a few root hairs */
export function hangRoot(g, p0, len, r0, rng, { slot = 0, light = 0, curl = 0.35 } = {}) {
  g.ramp(slot);
  const pts = [p0.clone()];
  const ax = rng.float(-1, 1), az = rng.float(-1, 1);
  const n = Math.max(3, Math.round(len / 0.5));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    pts.push(V(p0.x + ax * curl * Math.sin(t * 2.4) * len * 0.3 + rng.float(-0.06, 0.06), p0.y - len * t, p0.z + az * curl * Math.sin(t * 2.1) * len * 0.3 + rng.float(-0.06, 0.06)));
  }
  tube(g, pts, pts.map((_, i) => Math.max(0.018, r0 * (1 - (i / n) * 0.85))), { sides: r0 > 0.08 ? 5 : 3, cap: true, light: (t) => light - 0.05 + 0.1 * t });
  // root hairs: short side shoots
  const hairs = Math.round(len * 1.2);
  for (let k = 0; k < hairs; k++) {
    const i = rng.int(1, n - 1);
    const a = rng.float(0, TAU), l = rng.float(0.15, 0.45);
    const b = pts[i];
    tube(g, [b.clone(), V(b.x + Math.cos(a) * l, b.y - l * 0.6, b.z + Math.sin(a) * l)], [0.018, 0.01], { sides: 3, cap: false, light: light - 0.02 });
  }
  return pts;
}

/** a soil look: lumpy noise light for any ground-hugging thing */
export const soilLight = (x, z, s = 1) => (vnoise(x * 1.7 * s, z * 1.7 * s, 551) - 0.5) * 0.25;
export { clamp, smoothstep };
