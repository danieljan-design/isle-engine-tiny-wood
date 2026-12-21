import * as THREE from 'three';
import { Rng, smoothstep } from '../../engine/noise.js';
import { Geo, tube, cluster, gem, quadAt, smoothPath } from '../homestead/flora-geo.js';

// Tiny Wood's grass and ground cover (flora module): the grass tufts (this world's forest: keeled blades 5 to 9 m
// long with a light edge and a dark mid-rib, arching over), their seed stalks, the two tall stems the web and the
// laundry hang from, and the small things on the moss (cushions, star-moss colonies with their spore capsules,
// seedlings, lichen cups, pine needles, blossom petals, seeds). Every builder returns a Geo modelled round (0, 0, 0)
// on the ground, to be instanced. Mouse metres (DESIGN section 2).

const TAU = Math.PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---- one grass blade ------------------------------------------------------------------------------------------

const _side = new THREE.Vector3();
const _n = new THREE.Vector3();
const _t = new THREE.Vector3();
const _q = new THREE.Quaternion();

/**
 * A grass blade from (x, y, z): a keeled strip L long and w wide that rises at tilt0 (radians from upright) and arches
 * over towards angle `a` (in xz) to tilt1 at its tip. Five columns across: the light edge, the blade, the dark mid-rib
 * (pushed down a little: the blade is folded along it, so its two halves take the light differently), the blade, the
 * light edge. The base sits in its own shade, the tip a touch lighter. opts: { tilt0, tilt1, curve, twist, light, y,
 * segs, keel, rib, edge }. Returns the blade's top height and reach.
 */
export function grassBlade(g, x, z, L, w, a, o = {}) {
  const tilt0 = o.tilt0 ?? 0.12, tilt1 = o.tilt1 ?? 1.1, curve = o.curve ?? 1.7, twist = o.twist ?? 0.35;
  const light = o.light ?? 0, y0 = o.y ?? 0, segs = o.segs ?? 6, keel = o.keel ?? 0.14, rib = o.rib ?? 0.075;
  const edge = o.edge ?? 0.16;
  const dx = Math.cos(a), dz = Math.sin(a);
  // the spine (more rings towards the tip, where it bends most)
  const P = [], Tn = [], ts = [];
  let px = x, py = y0, pz = z;
  let prevT = 0;
  for (let i = 0; i <= segs; i++) {
    const t = Math.pow(i / segs, 0.85);
    const tm = (t + prevT) / 2;
    if (i > 0) {
      const thm = tilt0 + (tilt1 - tilt0) * Math.pow(tm, curve);
      const ds = (t - prevT) * L;
      px += Math.sin(thm) * dx * ds;
      py += Math.cos(thm) * ds;
      pz += Math.sin(thm) * dz * ds;
    }
    const th = tilt0 + (tilt1 - tilt0) * Math.pow(t, curve);
    P.push([px, py, pz]);
    Tn.push([Math.sin(th) * dx, Math.cos(th), Math.sin(th) * dz]);
    ts.push(t);
    prevT = t;
  }
  let top = -Infinity, reach = 0;
  const rows = [];
  for (let i = 0; i <= segs; i++) {
    const t = ts[i];
    _t.set(Tn[i][0], Tn[i][1], Tn[i][2]);
    // the side vector: square to the arch's plane, turned about the spine by the twist
    _side.set(-dz, 0, dx);
    _q.setFromAxisAngle(_t, twist * t);
    _side.applyQuaternion(_q);
    _n.crossVectors(_side, _t).normalize(); // the blade's upper (concave) face
    const wt = w * (t < 0.1 ? 0.72 + 2.8 * t : 1) * (t > 0.55 ? Math.pow(Math.max(0, (1 - t) / 0.45), 0.8) : 1);
    const hw = wt / 2;
    const m = Math.min(0.5, rib / Math.max(hw, 1e-4));
    // the light edge: a band about 0.12 m wide (one art pixel at play zoom), then the blade's own tone
    const uin = hw > 0.2 ? Math.max(m + 0.1, 1 - 0.12 / hw) : (1 + m) / 2;
    const k = keel * wt;
    // the fold: the two halves' normals lean towards the middle (a V opening upwards)
    const f = 0.55;
    const nL = [_n.x + _side.x * f, _n.y + _side.y * f, _n.z + _side.z * f];
    const nR = [_n.x - _side.x * f, _n.y - _side.y * f, _n.z - _side.z * f];
    const nl = Math.hypot(...nL), nr = Math.hypot(...nR);
    const base = -0.13 * (1 - smoothstep(0.0, 0.32, t)) + 0.05 * t + light;
    const [cx, cy, cz] = P[i];
    const row = [];
    for (const u of [-1, -uin, -m, 0, m, uin, 1]) {
      const off = u * hw;
      const dn = u === 0 ? -k : 0;
      const vx = cx + _side.x * off + _n.x * dn, vy = cy + _side.y * off + _n.y * dn, vz = cz + _side.z * off + _n.z * dn;
      const nn = u < 0 ? [nL[0] / nl, nL[1] / nl, nL[2] / nl] : u > 0 ? [nR[0] / nr, nR[1] / nr, nR[2] / nr] : [_n.x, _n.y, _n.z];
      const lt = base + (Math.abs(u) === 1 ? edge : u === 0 ? -0.24 : 0);
      row.push(g.v(vx, vy, vz, nn[0], nn[1], nn[2], lt, 0));
      if (vy > top) top = vy;
      const rr = Math.hypot(vx, vz);
      if (rr > reach) reach = rr;
    }
    rows.push(row);
  }
  for (let i = 0; i < segs; i++) {
    const A = rows[i], B = rows[i + 1];
    for (let j = 0; j < 6; j++) g.quad(A[j], A[j + 1], B[j + 1], B[j]);
  }
  return { top, reach };
}

/**
 * A grass tuft: n blades from a clump `spread` across, up to L long (the outer ones leaning out and arching over
 * more, the inner ones upright), w wide. Returns { geo, top, reach } (top: highest point, reach: furthest from the
 * base).
 */
export function grassTuft(seed, { L = 7, w = 0.36, n = 9, spread = 0.45, droop = 1 } = {}) {
  const rng = new Rng(seed);
  const g = new Geo();
  let top = 0, reach = 0;
  const ga = Math.PI * (3 - Math.sqrt(5));
  const a0 = rng.float(0, TAU);
  for (let i = 0; i < n; i++) {
    const outer = i / Math.max(1, n - 1); // 0 the heart of the tuft, 1 its rim
    const a = a0 + i * ga + rng.float(-0.35, 0.35);
    const d = spread * (0.15 + 0.85 * Math.sqrt(outer)) * rng.float(0.6, 1.0);
    const bx = Math.cos(a) * d, bz = Math.sin(a) * d;
    const len = L * rng.float(0.74, 1.0) * (1 - 0.14 * outer);
    const t0 = 0.05 + 0.42 * outer * rng.float(0.55, 1.15);
    const t1 = Math.min(2.45, t0 + droop * rng.float(0.65, 1.6) * (0.7 + 0.55 * outer));
    const r = grassBlade(g, bx, bz, len, w * rng.float(0.84, 1.12), a + rng.float(-0.3, 0.3), {
      tilt0: t0, tilt1: t1, curve: rng.float(1.3, 2.1), twist: rng.float(-0.8, 0.8), light: rng.float(-0.05, 0.05) - 0.05 * (1 - outer), y: -0.15,
    });
    top = Math.max(top, r.top);
    reach = Math.max(reach, r.reach);
  }
  return { geo: g, top, reach };
}

/**
 * A grass tuft's seed stalk(s), drawn by the seed-head material (splat [culm, seed, seed, culm]): a thin culm rising
 * past the blades with a nod at the top, carrying a timothy spike or a loose, drooping panicle of spikelets. h: the
 * tuft's height. Returns a Geo.
 */
export function seedStalks(seed, h, n = 1) {
  const rng = new Rng(seed);
  const g = new Geo();
  for (let s = 0; s < n; s++) {
    const a = rng.float(0, TAU);
    const H = h * rng.float(1.08, 1.3);
    const lean = rng.float(0.4, 1.2);
    const ca = Math.cos(a), sa = Math.sin(a);
    const ox = rng.float(-0.15, 0.15), oz = rng.float(-0.15, 0.15);
    const ctrl = [V(ox, -0.1, oz), V(ox + ca * lean * 0.15, H * 0.45, oz + sa * lean * 0.15), V(ox + ca * lean * 0.55, H * 0.82, oz + sa * lean * 0.55), V(ox + ca * lean * 1.05, H * 0.98, oz + sa * lean * 1.05)];
    const pts = smoothPath(ctrl, 3);
    g.ramp(0);
    tube(g, pts, pts.map((_, i) => 0.075 - 0.035 * (i / (pts.length - 1))), { sides: 4, cap: false, light: (t) => -0.06 + 0.08 * t });
    const tip = pts[pts.length - 1];
    const kind = rng.chance(0.5) ? 'spike' : 'panicle';
    g.ramp(1);
    if (kind === 'spike') {
      // timothy: a fat bristly spike along the culm's last metre and a half, nodding with it
      const dir = V(ca * 0.35, 1, sa * 0.35).normalize();
      const len = rng.float(1.3, 1.9);
      const base = tip.clone().addScaledVector(dir, -0.1);
      const sp = [];
      for (let k = 0; k <= 5; k++) sp.push(base.clone().addScaledVector(dir, (len * k) / 5).add(V(ca * 0.12 * (k / 5) ** 2, 0, sa * 0.12 * (k / 5) ** 2)));
      tube(g, sp, sp.map((_, k) => 0.1 * Math.sin(Math.PI * (0.12 + 0.82 * (k / 5))) + 0.035), { sides: 5, cap: true, rough: 0.6, light: (t) => 0.02 + 0.05 * t, ringLight: (i, j) => ((i + j) % 2 ? 0.06 : -0.06) });
    } else {
      // a loose panicle: whorls of thin branches arching out and down from the top, spikelets along them
      const whorls = 3;
      for (let w = 0; w < whorls; w++) {
        const yk = tip.y - w * rng.float(0.45, 0.6);
        const cx = tip.x - ca * w * 0.12, cz = tip.z - sa * w * 0.12;
        const nb = 3;
        for (let b = 0; b < nb; b++) {
          const ba = a + (b / nb) * TAU + rng.float(-0.4, 0.4);
          const bl = rng.float(0.7, 1.15) * (1 - w * 0.12);
          const bc = Math.cos(ba), bs = Math.sin(ba);
          const bp = smoothPath([V(cx, yk, cz), V(cx + bc * bl * 0.5, yk + 0.12, cz + bs * bl * 0.5), V(cx + bc * bl, yk - 0.35, cz + bs * bl)], 2);
          g.ramp(0);
          tube(g, bp, bp.map(() => 0.03), { sides: 3, cap: false });
          g.ramp(rng.chance(0.3) ? 2 : 1);
          for (let k = 2; k < bp.length; k += 1) {
            const p = bp[k];
            gem(g, p.x, p.y - 0.06, p.z, rng.float(0.05, 0.075), rng.float(0.12, 0.17), rng.float(-0.04, 0.08));
          }
        }
      }
    }
  }
  return g;
}

/**
 * A tall flowering grass stem (the web's and the laundry's posts): a straight culm with darker nodes, a blade
 * sheathing out at each node, a panicle at the top. Splat [culm, seed, seed, culm]. Returns { geo, top }.
 */
export function tallStem(seed, H = 10, r = 0.16) {
  const rng = new Rng(seed);
  const g = new Geo();
  const lean = rng.float(0.15, 0.35), a = rng.float(0, TAU);
  const ca = Math.cos(a), sa = Math.sin(a);
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    pts.push(V(ca * lean * t * t, -0.2 + H * t, sa * lean * t * t));
  }
  g.ramp(0);
  const nodes = [0.22, 0.45, 0.66, 0.84];
  tube(g, pts, pts.map((_, i) => r * (1 - 0.45 * (i / 10))), { sides: 6, cap: false, rough: 0.05, light: (t) => -0.08 + 0.1 * t + (nodes.some((n) => Math.abs(t - n) < 0.04) ? -0.12 : 0) });
  // node rings and the leaf blades sheathing out of them
  const bladeG = new Geo();
  for (const n of nodes) {
    const p = pts[0].clone().lerp(pts[10], n);
    p.x = ca * lean * n * n;
    p.z = sa * lean * n * n;
    tube(g, [p.clone().add(V(0, -0.08, 0)), p.clone().add(V(0, 0.08, 0))], [r * 1.25, r * 1.2], { sides: 6, cap: false, light: -0.1 });
    const ba = a + Math.PI + rng.float(-1.2, 1.2) + n * 3;
    grassBlade(bladeG, p.x, p.z, rng.float(2.8, 4.2), 0.3, ba, { tilt0: 0.35, tilt1: rng.float(1.3, 1.9), curve: 1.5, y: p.y, light: 0.02 });
  }
  // the panicle
  const tip = pts[10];
  for (let w = 0; w < 4; w++) {
    const yk = tip.y - w * 0.55;
    const nb = 4;
    for (let b = 0; b < nb; b++) {
      const ba = (b / nb) * TAU + w * 0.8 + rng.float(-0.3, 0.3);
      const bl = rng.float(0.9, 1.4) * (1 - w * 0.1);
      const bc = Math.cos(ba), bs = Math.sin(ba);
      const bp = smoothPath([V(tip.x, yk, tip.z), V(tip.x + bc * bl * 0.5, yk + 0.15, tip.z + bs * bl * 0.5), V(tip.x + bc * bl, yk - 0.4, tip.z + bs * bl)], 2);
      g.ramp(0);
      tube(g, bp, bp.map(() => 0.035), { sides: 3, cap: false });
      g.ramp(1);
      for (let k = 1; k < bp.length; k++) gem(g, bp[k].x, bp[k].y - 0.07, bp[k].z, 0.1, 0.2, rng.float(-0.02, 0.08));
    }
  }
  return { geo: g, blades: bladeG, top: tip.y + 0.2, tip: [tip.x, tip.y, tip.z] };
}

// ---- the moss and the little things on it --------------------------------------------------------------------

/**
 * A moss patch: a few cushions (lumpy low domes, flat at the bottom and sunk into the ground), the leaf cells of the
 * moss material make their bobbly texture. blend 1 on a share of cushions (the lime ramp). r: the patch's size.
 */
export function mossPatch(seed, r = 1.1, n = 4) {
  const rng = new Rng(seed);
  const g = new Geo();
  for (let i = 0; i < n; i++) {
    const a = rng.float(0, TAU), d = i === 0 ? 0 : rng.float(0.3, 1) * r;
    const cr = (i === 0 ? rng.float(0.55, 0.8) : rng.float(0.28, 0.55)) * (r / 1.1);
    const c = V(Math.cos(a) * d, -cr * 0.42, Math.sin(a) * d);
    const lime = rng.chance(0.3) ? 1 : 0;
    cluster(g, c, cr, { squash: rng.float(0.5, 0.66), lump: 0.16, seed: seed * 3 + i, low: cr < 0.45, light: rng.float(-0.05, 0.05), blend: lime });
  }
  return g;
}

/**
 * A star-moss colony (hair-cap moss): little upright shoots with a star of narrow leaves at the top, like tiny palm
 * trees, and now and then a spore capsule on a thin red seta. Splat [starMoss, spore, capsule, starMoss].
 */
export function starColony(seed, r = 0.8, n = 9, spores = 0.35) {
  const rng = new Rng(seed);
  const g = new Geo();
  for (let i = 0; i < n; i++) {
    const a = rng.float(0, TAU), d = Math.sqrt(rng.next()) * r;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = rng.float(0.22, 0.52);
    const ta = rng.float(0, TAU), lean = rng.float(0, 0.08);
    const tx = x + Math.cos(ta) * lean, tz = z + Math.sin(ta) * lean;
    g.ramp(0);
    // the stem: one upright strip (two tris), dark
    const s0 = g.v(x - 0.035, -0.03, z, 0, 1, 0, -0.2, 0), s1 = g.v(x + 0.035, -0.03, z, 0, 1, 0, -0.2, 0);
    const s2 = g.v(tx + 0.03, h, tz, 0, 1, 0, -0.08, 0), s3 = g.v(tx - 0.03, h, tz, 0, 1, 0, -0.08, 0);
    g.quad(s0, s1, s2, s3);
    // the star: 6 to 8 narrow leaves spread out and up
    const nl = rng.int(6, 8), la = rng.float(0, TAU), ll = rng.float(0.16, 0.26);
    const c = g.v(tx, h + 0.02, tz, 0, 1, 0, 0.06, 0);
    for (let k = 0; k < nl; k++) {
      const b = la + (k / nl) * TAU;
      const cb = Math.cos(b), sb = Math.sin(b);
      const up = rng.float(0.05, 0.16);
      const lt = rng.float(-0.02, 0.1);
      const p1 = g.v(tx + cb * ll * 0.45 - sb * 0.045, h + up * 0.6, tz + sb * ll * 0.45 + cb * 0.045, cb * 0.3, 1, sb * 0.3, lt, 0);
      const p2 = g.v(tx + cb * ll, h + up, tz + sb * ll, cb * 0.5, 1, sb * 0.5, lt + 0.06, 0);
      const p3 = g.v(tx + cb * ll * 0.45 + sb * 0.045, h + up * 0.6, tz + sb * ll * 0.45 - cb * 0.045, cb * 0.3, 1, sb * 0.3, lt, 0);
      g.tri(c, p1, p2);
      g.tri(c, p2, p3);
    }
    if (rng.chance(spores)) {
      // the sporophyte: a thin red-brown seta and a golden capsule, leaning
      const sh = rng.float(0.4, 0.7), sa2 = rng.float(0, TAU), sl = rng.float(0.05, 0.16);
      const ex = tx + Math.cos(sa2) * sl, ez = tz + Math.sin(sa2) * sl;
      g.ramp(1);
      const q0 = g.v(tx - 0.022, h, tz, 0, 1, 0, -0.08, 0), q1 = g.v(tx + 0.022, h, tz, 0, 1, 0, -0.08, 0);
      const q2 = g.v(ex + 0.02, h + sh, ez, 0, 1, 0, 0, 0), q3 = g.v(ex - 0.02, h + sh, ez, 0, 1, 0, 0, 0);
      g.quad(q0, q1, q2, q3);
      g.ramp(2);
      gem(g, ex + Math.cos(sa2) * 0.03, h + sh + 0.02, ez + Math.sin(sa2) * 0.03, 0.05, 0.085, rng.float(-0.04, 0.04));
    }
  }
  return g;
}

/**
 * Seedlings: a pale stem with two round seed leaves (cotyledons, a little cupped), some with a first pair of toothed
 * true leaves above them. Splat [sprout, sprout, capsule, sprout] (slot 2: a seed husk still on a leaf).
 */
export function sproutPatch(seed, n = 3, r = 0.5) {
  const rng = new Rng(seed);
  const g = new Geo();
  for (let i = 0; i < n; i++) {
    const a = rng.float(0, TAU), d = i === 0 ? 0 : rng.float(0.25, 1) * r;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = rng.float(0.32, 0.72);
    const lean = rng.float(0.02, 0.1), la = rng.float(0, TAU);
    const tx = x + Math.cos(la) * lean, tz = z + Math.sin(la) * lean;
    g.ramp(0);
    tube(g, [V(x, -0.04, z), V((x + tx) / 2, h * 0.55, (z + tz) / 2), V(tx, h, tz)], [0.04, 0.035, 0.03], { sides: 3, cap: false, light: (t) => 0.06 - 0.04 * t });
    // the cotyledons: two rounded leaves, opposite
    const ca = rng.float(0, TAU);
    for (const sgn of [-1, 1]) {
      const b = ca + (sgn > 0 ? 0 : Math.PI);
      const cb = Math.cos(b), sb = Math.sin(b);
      const L = rng.float(0.16, 0.24);
      const cx = tx + cb * L, cz = tz + sb * L, cy = h + 0.05;
      quadAt(g, cx, cy, cz, cb * L * 0.95, 0.06, sb * L * 0.95, -sb * L * 0.55, 0, cb * L * 0.55, cb * 0.25, 1, sb * 0.25, rng.float(0.0, 0.1));
    }
    if (rng.chance(0.4)) {
      // the first true leaves, smaller, at right angles above
      const b0 = ca + Math.PI / 2;
      for (const sgn of [-1, 1]) {
        const b = b0 + (sgn > 0 ? 0 : Math.PI);
        const cb = Math.cos(b), sb = Math.sin(b);
        const L = rng.float(0.12, 0.17);
        quadAt(g, tx + cb * L, h + 0.14, tz + sb * L, cb * L, 0.08, sb * L, -sb * L * 0.4, 0, cb * L * 0.4, cb * 0.35, 1, sb * 0.35, 0.08);
      }
    } else if (rng.chance(0.3)) {
      g.ramp(2);
      gem(g, tx + 0.06, h + 0.1, tz, 0.07, 0.05, 0.02);
    }
  }
  return g;
}

/**
 * Lichen: grey-mint cup lichens (little goblets on stalks) and flat lobed crusts; a share in the gold ramp. Splat
 * [lichen, lichenGold, lichen, lichen].
 */
export function lichenPatch(seed, r = 0.55) {
  const rng = new Rng(seed);
  const g = new Geo();
  const gold = rng.chance(0.25) ? 1 : 0;
  // the flat crust: a lobed rosette lying on the ground
  g.ramp(gold);
  const lobes = rng.int(5, 8);
  const c0 = g.v(0, 0.04, 0, 0, 1, 0, -0.04, 0);
  const ring = [];
  for (let k = 0; k <= lobes * 2; k++) {
    const b = (k / (lobes * 2)) * TAU;
    const rr = r * (k % 2 ? 1 : 0.62) * rng.float(0.85, 1.1);
    ring.push(g.v(Math.cos(b) * rr, 0.02 + (k % 2 ? 0.04 : 0), Math.sin(b) * rr, 0, 1, 0, k % 2 ? 0.0 : -0.12, 0));
  }
  for (let k = 0; k < lobes * 2; k++) g.tri(c0, ring[k + 1], ring[k]);
  // the cups: a stalk and an open goblet (a short cone, open at the top, darker inside)
  g.ramp(0);
  const nc = rng.int(2, 5);
  for (let i = 0; i < nc; i++) {
    const a = rng.float(0, TAU), d = rng.float(0, 0.8) * r;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = rng.float(0.14, 0.34), cr = rng.float(0.07, 0.12);
    tube(g, [V(x, 0, z), V(x, h, z)], [0.035, 0.03], { sides: 3, cap: false, light: -0.04 });
    const sides = 5;
    const lo = [], hi = [];
    for (let j = 0; j < sides; j++) {
      const b = (j / sides) * TAU;
      lo.push(g.v(x + Math.cos(b) * 0.03, h, z + Math.sin(b) * 0.03, Math.cos(b), 0.4, Math.sin(b), -0.02, 0));
      hi.push(g.v(x + Math.cos(b) * cr, h + cr * 0.9, z + Math.sin(b) * cr, Math.cos(b), 0.6, Math.sin(b), 0.08, 0));
    }
    for (let j = 0; j < sides; j++) g.quad(lo[j], lo[(j + 1) % sides], hi[(j + 1) % sides], hi[j]);
    const inner = g.v(x, h + cr * 0.35, z, 0, 1, 0, -0.22, 0);
    for (let j = 0; j < sides; j++) g.tri(inner, hi[j], hi[(j + 1) % sides]);
  }
  return g;
}

/**
 * Pine needles: pairs joined at the base (a fascicle), splayed in a V, lying across each other on the knoll's moss.
 * n pairs over a patch r across. Plain geometry (needle ramp).
 */
export function needlePatch(seed, n = 8, r = 1.3) {
  const rng = new Rng(seed);
  const g = new Geo();
  for (let i = 0; i < n; i++) {
    const a = rng.float(0, TAU), d = Math.sqrt(rng.next()) * r;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const b0 = rng.float(0, TAU), spl = rng.float(0.12, 0.45), L = rng.float(1.1, 1.8);
    const y = 0.03 + i * 0.004;
    const lt = rng.float(-0.08, 0.08);
    for (const sgn of [-1, 1]) {
      const b = b0 + sgn * spl;
      const cb = Math.cos(b), sb = Math.sin(b);
      const px = -sb * 0.035, pz = cb * 0.035;
      // two segments with a gentle bow up in the middle
      const m = L * 0.5, bow = rng.float(0.02, 0.09);
      const v0 = g.v(x - px, y, z - pz, 0, 1, 0, lt - 0.05, 0), v1 = g.v(x + px, y, z + pz, 0, 1, 0, lt - 0.05, 0);
      const v2 = g.v(x + cb * m + px, y + bow, z + sb * m + pz, 0, 1, 0, lt + 0.04, 0), v3 = g.v(x + cb * m - px, y + bow, z + sb * m - pz, 0, 1, 0, lt + 0.04, 0);
      const v4 = g.v(x + cb * L + px * 0.3, y, z + sb * L + pz * 0.3, 0, 1, 0, lt, 0), v5 = g.v(x + cb * L - px * 0.3, y, z + sb * L - pz * 0.3, 0, 1, 0, lt, 0);
      g.quad(v0, v1, v2, v3);
      g.quad(v3, v2, v4, v5);
    }
    // the papery sheath where the pair meets
    gem(g, x, y + 0.03, z, 0.06, 0.04, -0.12, 0, true);
  }
  return g;
}

/** fallen blossom petals (spring): small cupped ovals lying on the moss, a few tilted. Blossom ramp. */
export function petalPatch(seed, n = 7, r = 1.4) {
  const rng = new Rng(seed);
  const g = new Geo();
  for (let i = 0; i < n; i++) {
    const a = rng.float(0, TAU), d = Math.sqrt(rng.next()) * r;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const s = rng.float(0.16, 0.26), ra = rng.float(0, TAU);
    const ux = Math.cos(ra) * s, uz = Math.sin(ra) * s;
    const tilt = rng.chance(0.3) ? rng.float(0.3, 0.7) : 0.05;
    quadAt(g, x, 0.05 + tilt * s, z, ux, tilt * s, uz, -uz * 0.7, 0, ux * 0.7, 0, 1, 0, rng.float(-0.06, 0.1));
  }
  return g;
}

/** seeds and crumbs on the moss: little husks and grains (seed ramp, splat-free). */
export function seedCrumbs(seed, n = 5, r = 0.9) {
  const rng = new Rng(seed);
  const g = new Geo();
  for (let i = 0; i < n; i++) {
    const a = rng.float(0, TAU), d = Math.sqrt(rng.next()) * r;
    gem(g, Math.cos(a) * d, 0.05, Math.sin(a) * d, rng.float(0.07, 0.12), rng.float(0.05, 0.08), rng.float(-0.06, 0.08), 0, true);
  }
  return g;
}
