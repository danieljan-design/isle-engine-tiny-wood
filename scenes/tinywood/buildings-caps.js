import * as THREE from 'three';
import { paramSurface, ringNoise, lump, tone, leafGeom } from './buildings-kit.js';
import { vnoise } from '../../engine/noise.js';

// Mushroom caps (the houses' roofs). A cap is a dome over a curled-under margin; below the margin the gills (or the
// penny bun's sponge) curl in and up to the stem. From the play camera (30 degrees down) you see a cap's top and,
// under its rim, the curled margin: the gills or the sponge are drawn there, a band you see, so the underside reads.
//
// Profile (in the cap's frame, y up from the house's foot):
//   the dome:   r = R sin(psi), y = yRim + (yTop - yRim - U) cos(psi)^k + U exp(-(r / ru)^2)   psi 0 (crown) .. 90 (rim)
//   the margin: an ellipse below the rim, half widths cr (in) and cy (down): r = R - cr + cr cos(a), y = yRim - cy sin(a)
//               the cuticle (the cap's colour) wraps it down to a0, the gills or sponge take over below that
//   underneath: from the margin's foot (a = 90) in to the stem's top (rs, ys)
// Lobes and a little wobble make every cap its own; both surfaces share them, so they always meet.

const TAU = Math.PI * 2;

export class Cap {
  constructor(o) {
    this.o = { k: 1, umbo: null, cr: 0.3, cy: 0.6, a0: 28, lob: 0.04, wob: 0.06, seed: 1, bulge: 0, gills: 0, gillD: 0.06, ...o };
    const c = this.o;
    this.a0 = (c.a0 * Math.PI) / 180;
  }
  /** radius and height multipliers for a turn v at radius r */
  _lobe(v, r) {
    const c = this.o;
    const f = r / c.R;
    const m = 1 + c.lob * (ringNoise(v, 2.3, c.seed) - 0.5) * 2 * f + c.lob * 0.5 * (ringNoise(v, 6.1, c.seed + 9) - 0.5) * 2 * f;
    const dy = c.wob * (ringNoise(v, 2.8, c.seed + 4) - 0.5) * 2 * f * f;
    return [m, dy];
  }
  /** the dome and the cuticle's part of the margin: s 0 (the margin at a0) .. 1 (the crown) -> [r, y] */
  topProfile(s) {
    const c = this.o;
    const sA = 0.16; // the curl's share of the parameter
    if (s < sA) {
      const a = this.a0 * (1 - s / sA);
      return [c.R - c.cr + c.cr * Math.cos(a), c.yRim - c.cy * Math.sin(a)];
    }
    const t = (s - sA) / (1 - sA);
    const psi = (1 - t) * Math.PI * 0.5;
    const r = c.R * Math.sin(psi);
    const U = c.umbo ? c.umbo.h : 0;
    let y = c.yRim + (c.yTop - c.yRim - U) * Math.pow(Math.cos(psi), c.k);
    if (c.umbo) y += U * Math.exp(-((r / c.umbo.r) ** 2));
    return [r, y];
  }
  /** underneath: t 0 (the stem) .. 1 (the margin, a little past a0 into the cuticle) -> [r, y] */
  underProfile(t) {
    const c = this.o;
    const tC = 0.42;
    if (t < tC) {
      const w = t / tC;
      const r = c.rs + (c.R - c.cr - c.rs) * w;
      let y = c.ys + (c.yRim - c.cy - c.ys) * Math.pow(w, 0.85);
      y -= c.bulge * Math.sin(Math.PI * w) * (c.yRim - c.cy < c.ys ? 1 : 0);
      return [r, y];
    }
    const w = (t - tC) / (1 - tC);
    const a = Math.PI / 2 + (this.a0 * 0.8 - Math.PI / 2) * w;
    return [c.R - c.cr + c.cr * Math.cos(a), c.yRim - c.cy * Math.sin(a)];
  }
  /** a point on the top: [x, y, z] */
  top(s, v) {
    const [r0, y0] = this.topProfile(s);
    const [m, dy] = this._lobe(v, r0);
    const a = v * TAU;
    return [r0 * m * Math.sin(a), y0 + dy, r0 * m * Math.cos(a)];
  }
  /** the top's outward normal (finite differences) */
  topNormal(s, v) {
    const e = 0.004;
    const s0 = Math.min(s, 1 - e);
    const p = this.top(s0, v), pu = this.top(s0 + e, v), pv = this.top(s0, v + e);
    const du = [pu[0] - p[0], pu[1] - p[1], pu[2] - p[2]];
    const dv = [pv[0] - p[0], pv[1] - p[1], pv[2] - p[2]];
    // faces dv x du (paramSurface's rule)
    let n = [dv[1] * du[2] - dv[2] * du[1], dv[2] * du[0] - dv[0] * du[2], dv[0] * du[1] - dv[1] * du[0]];
    const l = Math.hypot(...n) || 1;
    n = n.map((q) => q / l);
    if (s > 0.98) return [0, 1, 0];
    return n;
  }
  under(t, v, j = 0) {
    const c = this.o;
    const [r0, y0] = this.underProfile(t);
    const [m, dy] = this._lobe(v, r0);
    const a = v * TAU;
    let r = r0 * m, y = y0 + dy;
    if (c.gills) {
      // the gills: every other column stands proud along the profile's normal (fading out at both ends)
      const e = 0.01;
      const [r1, y1] = this.underProfile(Math.min(1, t + e));
      const [r2, y2] = this.underProfile(Math.max(0, t - e));
      const dr = r1 - r2, dyy = y1 - y2;
      const l = Math.hypot(dr, dyy) || 1;
      const nr = dyy / l, ny = -dr / l;
      const d = (j % 2 === 0 ? 1 : 0) * c.gillD * Math.sin(Math.PI * Math.min(1, t * 1.05)) * (0.75 + 0.5 * vnoise(j * 0.37, 1.3, c.seed));
      r += nr * d;
      y += ny * d;
    }
    return [r * Math.sin(a), y, r * Math.cos(a)];
  }
  topGeom(nu, nv, vfn, opts = {}) {
    return paramSurface(nu, nv, (s, v) => this.top(s, v), { vfn, ...opts });
  }
  underGeom(nu, nv, vfn, opts = {}) {
    const g = this.o.gills;
    const n = g ? g * 2 : nv;
    return paramSurface(nu, n, (t, v) => this.under(t, v, Math.round(v * n)), { vfn, ...opts });
  }
  /** the crown (a perch): [x, y, z] */
  crown() {
    return this.top(1, 0);
  }
  /** the top's height at a horizontal radius fraction f (0 crown .. 1 rim) on turn v: a point and its normal */
  at(f, v) {
    // invert the dome's r = R sin(psi) for psi, then the profile parameter
    const psi = Math.asin(Math.min(1, Math.max(0, f)));
    const t = 1 - psi / (Math.PI * 0.5);
    const s = 0.16 + t * (1 - 0.16);
    return { p: this.top(s, v), n: this.topNormal(s, v), s };
  }
}

/** scatter things over a cap's top: n items at radius fractions [f0, f1] (denser in by `bias`), each fn(p, n, f, v, i) */
export function scatterTop(cap, n, f0, f1, rng, fn, { bias = 1, minD = 0.2, keep = null } = {}) {
  const pts = [];
  let tries = 0;
  while (pts.length < n && tries < n * 30) {
    tries++;
    const f = f0 + (f1 - f0) * Math.pow(rng.next(), bias);
    const v = rng.next();
    const q = cap.at(f, v);
    if (keep && !keep(q.p, f, v)) continue;
    if (pts.some((o) => Math.hypot(o[0] - q.p[0], o[1] - q.p[1], o[2] - q.p[2]) < minD)) continue;
    pts.push(q.p);
    fn(q.p, q.n, f, v, pts.length - 1);
  }
  return pts;
}

/** a wart: a low lumpy pyramid, cream */
export function wartGeom(r, seed) {
  return lump(r, { detail: 0, squash: 0.55, seed, amt: 0.3 });
}

/** a flat scale (parasol, honey centre): a squashed lump, longer round the cap than across */
export function scaleGeom(r, seed) {
  return lump(r, { detail: 0, squash: 0.28, seed, amt: 0.35 }).scale(1.25, 1, 0.8);
}

/**
 * leaves caught on a cap (autumn): count leaves laid over the dome at radius fractions 0.2..0.75, pointing downhill
 * Returns a list of geometries in the cap's frame.
 */
export function capLeaves(cap, rng, count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const v0 = rng.next(), f0 = rng.float(0.15, 0.6);
    const len = rng.float(1.05, 1.5), wid = len * rng.float(0.5, 0.62);
    const kind = rng.chance(0.55) ? 'beech' : 'oak';
    const turn = rng.float(-0.5, 0.5);
    const place = (lx, ly) => {
      // the leaf runs downhill from its stalk; ly turns round the cap
      const rr = cap.o.R;
      const f = Math.min(0.98, f0 + (lx * Math.cos(turn)) / rr);
      const v = v0 + (ly + lx * Math.sin(turn) * 0.5) / (TAU * Math.max(0.4, f * rr));
      const q = cap.at(f, v);
      return { p: q.p, n: q.n };
    };
    out.push(leafGeom(len, wid, kind, place, { seed: i * 1.7, gold: rng.chance(0.4) ? 1 : rng.float(0, 0.5), curl: rng.float(0.08, 0.18) }));
  }
  return out;
}

export { tone, THREE };
