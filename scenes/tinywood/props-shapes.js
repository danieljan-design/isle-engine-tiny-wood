import * as THREE from 'three';
import { at, box, boxC, cyl, cone, blob, vary, flat } from '../../engine/geo.js';
import { Rng, vnoise, smoothstep, clamp, lerp } from '../../engine/noise.js';

// Tiny Wood's prop shapes, at mouse scale (1 unit = 1 mouse metre, about 20x life). Each adder takes a builder (a
// PBuilder from props-mat.js), the materials and a parent matrix P (prop space: +y up, front +z unless noted) and adds
// its parts. Generators (twigGeo, stalkGeo, leafGeo...) return plain geometries with a vertex colour (x light shift,
// y ramp2 blend) for the paired materials. Thin parts stay at least about 0.06 m so they hold up at play zoom.

const TAU = Math.PI * 2;
const V3 = THREE.Vector3;

/** P * at(...) (P may be null) */
export function A(P, x = 0, y = 0, z = 0, ry = 0, s = 1, rx = 0, rz = 0) {
  const m = at(x, y, z, ry, s, rx, rz);
  return P ? P.clone().multiply(m) : m;
}

export function lathe(pts, seg = 10) {
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

/** a geometry with a vertex colour from fn(x, y, z, nx, ny, nz) -> [light, blend] (non-indexed) */
export function shade(g, fn) {
  const n = g.index ? g.toNonIndexed() : g;
  if (!n.attributes.normal) n.computeVertexNormals();
  const p = n.attributes.position, nr = n.attributes.normal;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const [l, b] = fn(p.getX(i), p.getY(i), p.getZ(i), nr.getX(i), nr.getY(i), nr.getZ(i), i);
    c[i * 3] = 0.5 + l;
    c[i * 3 + 1] = b;
  }
  n.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return n;
}

/** reverse a geometry's winding (an inside surface), in place; returns it */
export function flipWinding(g) {
  if (g.index) {
    const ix = g.index.array;
    for (let q = 0; q < ix.length; q += 3) {
      const t = ix[q + 1];
      ix[q + 1] = ix[q + 2];
      ix[q + 2] = t;
    }
  } else {
    const p = g.attributes.position;
    for (let q = 0; q < p.count; q += 3) {
      const x = p.getX(q + 1), y = p.getY(q + 1), z = p.getZ(q + 1);
      p.setXYZ(q + 1, p.getX(q + 2), p.getY(q + 2), p.getZ(q + 2));
      p.setXYZ(q + 2, x, y, z);
    }
  }
  g.computeVertexNormals();
  return g;
}

/** a 3D value noise (three 2D lookups), 0..1 */
export function n3(x, y, z, seed = 0) {
  return (vnoise(x + seed * 1.7, z - seed, 901) + vnoise(y + seed, x * 0.7 + 3.1, 903) + vnoise(z * 0.9 - 2.3, y + seed * 0.3, 905)) / 3;
}

/** a frame matrix whose local +y runs from a to b (world points, [x, y, z]), local +x level; for bark streaks */
export function frameAlong(a, b) {
  const yv = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  let xv = new V3(0, 1, 0).cross(yv);
  if (xv.lengthSq() < 1e-6) xv = new V3(1, 0, 0);
  xv.normalize();
  const zv = new V3().crossVectors(xv, yv).normalize();
  return new THREE.Matrix4().makeBasis(xv, yv, zv).setPosition(a[0], a[1], a[2]);
}

// ---------------------------------------------------------------------------------------------
// twigs: bark on a tapering, slightly crooked tube with nodes, lichen patches, lenticels; cut, snapped or tipped ends

/**
 * A twig along a centre line (local points, THREE.Vector3[]). o: { r: [r0, r1] or fn(t), seg, step, seed, lichen
 * (share of the bark under lichen), knots: [t, ...] (node swellings), ends: [start, end] each 'cut' | 'snap' | 'tip' |
 * 'none', bumps, flatTop (0..1: the top of the tube flattened, a deck) }. Returns { bark, wood } (wood may be null).
 */
export function twigGeo(pts, o = {}) {
  const seed = o.seed ?? 1;
  const seg = o.seg ?? 8;
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const len = curve.getLength();
  const rings = Math.max(3, Math.ceil(len / (o.step ?? 0.16)) + 1);
  const rf = typeof o.r === 'function' ? o.r : ((r0, r1) => (t) => lerp(r0, r1, t))(...(o.r || [0.12, 0.08]));
  const ends = o.ends || ['cut', 'tip'];
  const knots = o.knots || [];
  const lichen = o.lichen ?? 0.22;
  const bumps = o.bumps ?? 0.06;
  const frames = curve.computeFrenetFrames(rings - 1, false);
  const pos = [], col = [], idx = [];
  const P = new V3(), d = new V3();
  const ringR = [];
  const centres = [];
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1);
    curve.getPointAt(t, P);
    centres.push(P.clone());
    const N = frames.normals[i], B = frames.binormals[i];
    let rr = rf(t);
    for (const k of knots) rr *= 1 + 0.13 * Math.exp(-((((t - k) * len) / 0.22) ** 2));
    // a tipped end tapers to a blunt point over its last 0.35 m
    if (ends[1] === 'tip') rr *= 0.25 + 0.75 * smoothstep(0, 0.35, (1 - t) * len);
    if (ends[0] === 'tip') rr *= 0.25 + 0.75 * smoothstep(0, 0.35, t * len);
    ringR.push(rr);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * TAU;
      d.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      const rn = n3(P.x * 2.1 + Math.cos(a) * 0.8, P.y * 2.1, P.z * 2.1 + Math.sin(a) * 0.8, seed) - 0.5;
      let k = 1 + rn * bumps * 2;
      if (o.flatTop && d.y > 0.2) k *= 1 - o.flatTop * (d.y - 0.2) * 0.5;
      const x = P.x + d.x * rr * k, y = P.y + d.y * rr * k, z = P.z + d.z * rr * k;
      pos.push(x, y, z);
      // lichen in ragged patches (more on the shaded underside of a lying twig is not modelled: the cover adds moss on top)
      const ln = n3(x * 1.3, y * 1.3, z * 1.3, seed + 7);
      const bl = lichen > 0 ? smoothstep(1 - lichen * 0.62 - 0.06, 1 - lichen * 0.62 + 0.06, ln + 0.16) : 0;
      col.push(0.5 + rn * 0.5 - 0.04 + (n3(x * 6, y * 6, z * 6, seed + 3) - 0.5) * 0.12, bl, 0);
    }
  }
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, e = c + 1;
      idx.push(a, c, b, b, c, e);
    }
  }
  const bark = new THREE.BufferGeometry();
  bark.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  bark.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  bark.setIndex(idx);
  bark.computeVertexNormals();
  // the ends
  const woodParts = [];
  const cap = (which) => {
    const kind = ends[which];
    const i = which === 0 ? 0 : rings - 1;
    const c = centres[i];
    const T = frames.tangents[i].clone().multiplyScalar(which === 0 ? -1 : 1);
    const N = frames.normals[i], B = frames.binormals[i];
    const rr = ringR[i];
    if (kind === 'none') return;
    if (kind === 'tip') {
      // a small blunt bud-like cone closing the taper (bark)
      const g = new THREE.ConeGeometry(rr * 1.02, rr * 2.2, seg, 1).translate(0, rr * 1.1, 0);
      const m = new THREE.Matrix4().makeBasis(N, T, B).setPosition(c);
      g.applyMatrix4(m);
      const gg = shade(g, () => [-0.02, 0]);
      woodParts.push({ g: gg, bark: true });
      return;
    }
    // a cut or snapped face: the pale wood in rings round a dark pith; snapped ones carry splinters
    const ringsN = 4;
    const cpos = [], ccol = [], cidx = [];
    const rng = new Rng(seed * 31 + which);
    cpos.push(c.x + T.x * 0.01, c.y + T.y * 0.01, c.z + T.z * 0.01);
    ccol.push(0.5 - 0.22, 0, 0);
    for (let k = 1; k <= ringsN; k++) {
      const f = k / ringsN;
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * TAU;
        d.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
        const out = kind === 'snap' ? (rng.next() - 0.3) * rr * 0.9 * f * f : 0;
        const rad = rr * f * (k === ringsN ? 0.98 : 1);
        cpos.push(c.x + d.x * rad + T.x * out, c.y + d.y * rad + T.y * out, c.z + d.z * rad + T.z * out);
        // growth rings: alternate light and dark bands, the outer band darker (the bark's inner skin)
        const band = k === ringsN ? -0.2 : k % 2 ? 0.08 : -0.06;
        ccol.push(0.5 + band + (rng.next() - 0.5) * 0.06, 0, 0);
      }
    }
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      cidx.push(0, 1 + j, 1 + j1);
      for (let k = 1; k < ringsN; k++) {
        const a = 1 + (k - 1) * seg + j, b = 1 + (k - 1) * seg + j1, cc = 1 + k * seg + j, e = 1 + k * seg + j1;
        cidx.push(a, cc, b, b, cc, e);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(ccol, 3));
    g.setIndex(cidx);
    g.computeVertexNormals();
    // keep the face pointing outwards
    const nr = g.attributes.normal;
    if (nr.getX(0) * T.x + nr.getY(0) * T.y + nr.getZ(0) * T.z < 0) {
      const ix = g.index.array;
      for (let q = 0; q < ix.length; q += 3) {
        const tmp = ix[q + 1];
        ix[q + 1] = ix[q + 2];
        ix[q + 2] = tmp;
      }
      g.computeVertexNormals();
    }
    woodParts.push({ g, bark: false });
  };
  cap(0);
  cap(1);
  const wood = woodParts.filter((p) => !p.bark).map((p) => p.g);
  const barkCaps = woodParts.filter((p) => p.bark).map((p) => p.g);
  return { bark, barkCaps, wood, curve, len, ringR, frames };
}

/** add a twig's parts to a builder: bark (and its tip caps) in barkMat, cut faces in woodMat */
export function addTwig(b, barkMat, woodMat, P, pts, o = {}) {
  const t = twigGeo(pts, o);
  b.add(t.bark, barkMat, P);
  for (const g of t.barkCaps) b.add(g, barkMat, P);
  for (const g of t.wood) b.add(g, woodMat, P);
  return t;
}

/** a pointed bud (local +y out from the bark), about h long */
export function budGeo(h = 0.32, r = 0.09) {
  const g = lathe([[0.0, 0], [r * 0.8, 0.0], [r, h * 0.18], [r * 0.9, h * 0.45], [r * 0.55, h * 0.75], [0.0, h]], 6);
  return shade(g, (x, y) => [y > h * 0.4 ? 0.06 : -0.08, 0]);
}

/**
 * lenticels: small pale dashes across a twig's bark (along the ring direction), flush on the bark (placed on its own
 * vertices); `keep(x, y, z)` may refuse spots (under the ground). Returns geometries.
 */
export function lenticels(t, count, seed = 3, keep = null) {
  const rng = new Rng(seed);
  const out = [];
  const p = t.bark.attributes.position, nr = t.bark.attributes.normal;
  const P = new V3(), N = new V3(), T = new V3();
  const n = p.count;
  let tries = 0;
  while (out.length < count && tries++ < count * 4) {
    const i = Math.floor(rng.next() * n);
    P.fromBufferAttribute(p, i);
    N.fromBufferAttribute(nr, i).normalize();
    if (keep && !keep(P.x, P.y, P.z)) continue;
    // the twig's direction near this vertex: towards the next ring
    const j = Math.min(n - 1, i + 15);
    T.fromBufferAttribute(p, j).sub(P);
    T.addScaledVector(N, -T.dot(N));
    if (T.lengthSq() < 1e-6) continue;
    T.normalize();
    const side = new V3().crossVectors(T, N).normalize();
    const g = boxC(rng.float(0.07, 0.12), 0.012, 0.026);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(side, N, T).setPosition(P.x + N.x * 0.004, P.y + N.y * 0.004, P.z + N.z * 0.004));
    out.push(vary(g, rng.float(0.03, 0.1)));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// leaves

/**
 * A leaf blade along local +z (stalk end at the origin), lying in the xz plane, upper side +y. o: { len, w, kind
 * ('beech' | 'oak' | 'blade'), curl (edges rolled up, 0..1), droop (tip bends down, m), cup (the whole leaf bowed,
 * m), twist, seed, dry (0..1: blend to the dry ramp, ragged, browner edges), cols, rows }
 */
export function leafGeo(o = {}) {
  const len = o.len ?? 1.4, w = o.w ?? 0.8;
  const kind = o.kind ?? 'beech';
  const cols = o.cols ?? 8, rows = o.rows ?? 14;
  const seed = o.seed ?? 1;
  const rng = new Rng(seed);
  const curl = o.curl ?? 0, droop = o.droop ?? 0, cup = o.cup ?? 0, twist = o.twist ?? 0;
  const dry = o.dry ?? 0;
  const half = (v) => {
    // half width at v (0 stalk .. 1 tip)
    if (kind === 'blade') return w * 0.5 * (1 - Math.pow(v, 1.6)) * smoothstep(0, 0.06, v + 0.02);
    let h = Math.sin(Math.PI * Math.pow(clamp(v, 0, 1), 0.85)) * w * 0.5;
    if (kind === 'oak') h *= 0.72 + 0.28 * Math.abs(Math.sin(v * Math.PI * 4.5 + 0.4));
    else h *= 1 + 0.05 * Math.sin(v * Math.PI * 9); // beech: a gentle wave along the edge
    return h;
  };
  const pos = [], col = [], idx = [];
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    const hw = half(v);
    for (let j = 0; j <= cols; j++) {
      const u = (j / cols) * 2 - 1; // -1 .. 1 across
      let x = u * hw;
      let z = v * len;
      // rolled edges, a bowed blade, a drooping tip, a slight twist
      let y = curl * Math.pow(Math.abs(u), 2) * hw * 0.9 + cup * Math.sin(Math.PI * v) * (1 - u * u) * -0.6;
      y -= droop * v * v;
      const tw = twist * v;
      const cx = x * Math.cos(tw) - y * Math.sin(tw);
      const cy = x * Math.sin(tw) + y * Math.cos(tw);
      x = cx;
      y = cy;
      if (dry > 0) y += (rng.next() - 0.5) * 0.03 * dry;
      pos.push(x, y, z);
      // the midrib a little lighter, veins in bands, the edge darker; dry leaves go to ramp2 from the edge in
      const vein = kind === 'blade' ? 0 : Math.abs(Math.sin((v * 7 + Math.abs(u) * 1.2) * Math.PI)) > 0.92 ? 0.05 : 0;
      const mid = Math.abs(u) < 0.12 ? 0.08 : 0;
      const edge = -0.08 * smoothstep(0.7, 1, Math.abs(u));
      const bl = dry > 0 ? clamp(dry * 1.4 - 0.2 + (vnoise(x * 3 + seed, z * 3, 911) - 0.5) * 0.6 + Math.abs(u) * 0.3) : 0;
      col.push(0.5 + vein + mid + edge + (rng.next() - 0.5) * 0.04, bl, 0);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j, b = a + 1, c = a + cols + 1, e = c + 1;
      idx.push(a, b, c, b, e, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** a leaf with its stalk (petiole) and a raised midrib: add to b at P (stalk end at P's origin, along +z) */
export function addLeaf(b, M, P, o = {}) {
  const g = leafGeo(o);
  const mat = o.mat || (o.dry ? M.leafDry : M.leaf);
  b.add(g, mat, P);
  const len = o.len ?? 1.4;
  const droop = o.droop ?? 0;
  // the midrib: a thin ridge along the blade (a few short boxes following the droop)
  const n = 6;
  for (let i = 0; i < n; i++) {
    const v0 = i / n, v1 = (i + 1) / n;
    const y0 = -droop * v0 * v0 + 0.012, y1 = -droop * v1 * v1 + 0.012;
    const z0 = v0 * len * 0.92, z1 = v1 * len * 0.92;
    const l = Math.hypot(z1 - z0, y1 - y0);
    const rb = boxC(0.045 * (1 - v0 * 0.6), 0.03, l).applyMatrix4(at(0, (y0 + y1) / 2, (z0 + z1) / 2, 0, 1, -Math.atan2(y1 - y0, z1 - z0), 0));
    b.add(vary(rb, 0.1, o.dry ? 1 : 0), mat, P);
  }
  // the stalk
  const sl = o.stalk ?? 0.22;
  if (sl > 0) b.add(vary(new THREE.CylinderGeometry(0.025, 0.035, sl, 5).rotateX(Math.PI / 2).translate(0, 0, -sl / 2 + 0.02), -0.05, o.dry ? 1 : 0), mat, P);
  return g;
}

// ---------------------------------------------------------------------------------------------
// acorns, cups, seeds, berries

/** an acorn standing in its cup (about h tall, 0.5 by default), base at y 0 */
export function addAcorn(b, M, P, h = 0.5, seed = 1, o = {}) {
  const s = h / 0.5;
  const nut = lathe([[0.0, 0.04], [0.1, 0.06], [0.15, 0.12], [0.165, 0.2], [0.16, 0.28], [0.135, 0.36], [0.095, 0.43], [0.045, 0.48], [0.012, 0.5], [0.0, 0.5]].map(([r, y]) => [r * s, y * s]), 10);
  b.add(shade(nut, (x, y, z) => [(y / s > 0.44 ? -0.1 : 0) + (vnoise(x * 8 + seed, y * 8, 913) - 0.5) * 0.12 + (Math.abs(Math.sin(Math.atan2(z, x) * 5)) > 0.95 ? 0.06 : 0), 0]), M.acorn, P);
  // the little point at the tip
  b.add(vary(cyl(0.012 * s, 0.02 * s, 0.035 * s, 5), -0.1), M.acorn, A(P, 0, 0.5 * s, 0));
  if (o.cup !== false) addCup(b, M, A(P, 0, 0.005 * s, 0, seed), 0.175 * s, 0.17 * s, seed, true);
}

/**
 * an acorn cup (open upward when `nut` is false: a bowl): radius r, depth d, base at y 0. Its scales in rows (flat
 * shaded bumps), a stalk stub underneath.
 */
export function addCup(b, M, P, r = 0.2, d = 0.18, seed = 2, nut = false) {
  const prof = [];
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    // a rounded bowl, a little flared lip
    prof.push([r * (0.25 + 0.75 * Math.sin((t * Math.PI) / 2)) * (1 + (i === n ? 0.03 : 0)), d * (1 - Math.cos((t * Math.PI) / 2)) * 1.02]);
  }
  const outer = lathe(prof, 14);
  b.add(shade(flat(outer), (x, y, z) => {
    // scales: a row pattern, each scale's tip lighter
    const a = Math.atan2(z, x);
    const row = Math.floor((y / d) * 5);
    const sc = Math.sin(a * 7 + row * 1.7);
    return [sc > 0.3 ? 0.1 : -0.08 + (vnoise(x * 9 + seed, z * 9, 915) - 0.5) * 0.1, 1];
  }), M.cup, P);
  if (!nut) {
    // the inside of the bowl (pale, smooth) and the rim's top
    const inner = lathe(prof.map(([rr, y]) => [rr * 0.88, y + 0.015]).reverse(), 14);
    b.add(vary(inner, 0.08, 1), M.cup, P);
    b.add(vary(new THREE.TorusGeometry(r * 0.96, 0.022 * (r / 0.2), 4, 14).rotateX(Math.PI / 2).translate(0, d + 0.005, 0), 0.12, 1), M.cup, P);
  }
  // the stalk stub
  b.add(vary(cyl(0.025 * (r / 0.2), 0.035 * (r / 0.2), 0.07 * (r / 0.2), 5).translate(0, -0.05 * (r / 0.2), 0), -0.12, 1), M.cup, P);
}

/** a seed: a spindle (grass) or a flat teardrop (a sunflower-like seed); about 0.22 m long, lying along x */
export function seedGeo(kind = 'spindle', s = 1, seed = 1) {
  if (kind === 'spindle') {
    const g = lathe([[0, -0.11], [0.03, -0.08], [0.045, -0.02], [0.04, 0.05], [0.022, 0.1], [0, 0.12]].map(([r, y]) => [r * s, y * s]), 6).rotateZ(Math.PI / 2);
    return shade(g, (x) => [x > 0.05 * s ? 0.05 : -0.04, 0]);
  }
  const g = new THREE.SphereGeometry(0.1 * s, 7, 5).scale(1.2, 0.45, 0.7);
  return shade(g, (x, y, z) => [Math.abs(Math.sin(z * 60 / s)) > 0.8 ? -0.12 : 0.04, kind === 'striped' && Math.abs(Math.sin(z * 40 / s)) > 0.5 ? 1 : 0]);
}

/** a berry (radius r): a smooth ball (currant, bilberry) with a dark calyx dot */
export function berryGeo(r = 0.08, seed = 1) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  return shade(g, (x, y) => [y > r * 0.55 ? 0.1 : y < -r * 0.6 ? -0.12 : 0, 0]);
}

// ---------------------------------------------------------------------------------------------
// the hamlet's things

/** a burlap sack tied at the neck (about 0.85 m by default), slumped a little; base at y 0 */
export function addSack(b, M, P, s = 1, seed = 1, open = false) {
  const rng = new Rng(seed);
  const prof = open
    ? [[0.0, 0], [0.24, 0.01], [0.3, 0.12], [0.31, 0.3], [0.28, 0.46], [0.26, 0.52], [0.3, 0.56], [0.27, 0.58]]
    : [[0.0, 0], [0.25, 0.01], [0.31, 0.13], [0.3, 0.38], [0.24, 0.56], [0.1, 0.66], [0.08, 0.7], [0.12, 0.78], [0.08, 0.84], [0.0, 0.85]];
  const g = lathe(prof.map(([r, y]) => [r * s, y * s]), 10);
  const lean = rng.float(-0.06, 0.06);
  b.add(shade(g, (x, y, z) => [(vnoise(x * 7 + seed, y * 7 + z * 3, 917) - 0.5) * 0.16 + (Math.abs(Math.sin(Math.atan2(z, x) * 5 + y * 3)) > 0.93 ? -0.1 : 0), 0]), M.sack, A(P, 0, 0, 0, 0, 1, lean, -lean));
  if (!open) b.add(vary(cyl(0.095 * s, 0.095 * s, 0.05 * s, 8), -0.06, 1), M.sackStraw, A(P, 0, 0.66 * s, 0, 0, 1, lean, -lean));
  return 0.58 * s; // an open sack's mouth height
}

/** the thimble water butt: an old brass thimble standing on its dimpled end, full of water; r, h; base at y 0 */
export function addThimble(b, M, P, r = 0.75, h = 1.5, seed = 4) {
  const rng = new Rng(seed);
  // the body: narrower at the closed (bottom) end, a plain band and a rolled rim at the open top
  const prof = [[0.0, 0.0], [r * 0.7, 0.0], [r * 0.82, 0.03], [r * 0.88, 0.1], [r * 0.92, 0.35], [r * 0.96, 0.75], [r * 0.99, 1.15], [r * 1.0, h - 0.2], [r * 1.02, h - 0.06], [r * 1.0, h]];
  const body = lathe(prof, 28);
  b.add(shade(body, (x, y, z) => [(y > h - 0.24 && y < h - 0.08 ? 0.08 : 0) + (vnoise(x * 3 + seed, y * 3 + z, 919) - 0.5) * 0.14, 0]), M.brass, P);
  // the inside wall (seen over the rim) and the rolled rim
  const innerProf = [[r * 0.93, h - 0.02], [r * 0.93, h - 0.3]];
  b.add(vary(lathe(innerProf, 28), -0.18), M.brass, P);
  b.add(vary(new THREE.TorusGeometry(r * 0.97, 0.06, 5, 28).rotateX(Math.PI / 2).translate(0, h - 0.01, 0), 0.1), M.brass, P);
  // a decorated band under the rim: a row of little raised beads
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU;
    b.add(vary(new THREE.IcosahedronGeometry(0.035, 0), 0.14), M.brass, A(P, Math.cos(a) * r * 1.0, h - 0.27, Math.sin(a) * r * 1.0));
  }
  // dimples: staggered rows of small dark pits over the body (the closed end's knurling), dark with a lit lower lip
  const rows = 12;
  for (let k = 0; k < rows; k++) {
    const y = 0.12 + k * ((h - 0.44) / (rows - 1));
    const rr = (() => {
      // the body's radius at y
      for (let i = 0; i < prof.length - 1; i++) if (y >= prof[i][1] && y <= prof[i + 1][1]) return lerp(prof[i][0], prof[i + 1][0], (y - prof[i][1]) / (prof[i + 1][1] - prof[i][1]));
      return r;
    })();
    const n = Math.round((TAU * rr) / 0.115);
    for (let i = 0; i < n; i++) {
      const a = ((i + (k % 2) * 0.5) / n) * TAU;
      const g = new THREE.CircleGeometry(0.032, 6);
      const nx = Math.cos(a), nz = Math.sin(a);
      g.applyMatrix4(new THREE.Matrix4().lookAt(new V3(0, 0, 0), new V3(-nx, 0, -nz), new V3(0, 1, 0)));
      g.translate(nx * (rr + 0.008), y, nz * (rr + 0.008));
      b.add(vary(g, -0.26 + rng.float(-0.04, 0.04)), M.brass, P);
    }
  }
  // the closed end's flat underside (a dimpled disc you never see) and the water inside, a hand under the rim
  b.add(vary(new THREE.CircleGeometry(r * 0.92, 24).rotateX(-Math.PI / 2).translate(0, h - 0.17, 0), 0), M.water, P);
}

/** a twig ladle: a thin handle with an acorn-cap bowl; from its bowl (origin) up the handle along +y at a lean */
export function addLadle(b, M, P, len = 1.1) {
  addTwig(b, M.barkGrey, M.wood, P, [new V3(0, 0.05, 0), new V3(0.01, len * 0.5, 0.02), new V3(0, len, 0.05)], { r: [0.035, 0.028], seg: 5, step: 0.2, ends: ['none', 'cut'], lichen: 0, bumps: 0.03 });
  addCup(b, M, A(P, 0, -0.06, 0), 0.11, 0.09, 7, false);
}

/** a twig bench: a split twig seat (flat top in pale wood, bark underneath) on two stump legs; len along x, seat at y h */
export function addBench(b, M, P, len = 1.9, h = 0.46, seed = 5) {
  const rng = new Rng(seed);
  const r = 0.2;
  // the seat: a half round, bark below, the split face up
  const half = new THREE.CylinderGeometry(r, r, len, 10, 1, true, Math.PI, Math.PI).rotateZ(Math.PI / 2);
  b.add(shade(half, (x, y, z) => [(vnoise(x * 4 + seed, z * 9, 921) - 0.5) * 0.18, smoothstep(0.3, 0.7, vnoise(x * 1.7, z * 3 + seed, 923)) * 0.9]), M.bark, A(P, 0, h, 0));
  // the flat split face: a slab of pale wood with a grain (light streaks along x)
  const top = new THREE.PlaneGeometry(len, r * 2, 12, 3).rotateX(-Math.PI / 2);
  b.add(shade(top, (x, y, z) => [(Math.abs(Math.sin(z * 34 + Math.sin(x * 2.1) * 1.5)) > 0.86 ? -0.1 : 0.02) + (vnoise(x * 6, z * 12, 925) - 0.5) * 0.08, 0]), M.wood, A(P, 0, h, 0));
  // the end faces of the half round (pale wood, a darker outer ring)
  for (const sx of [-1, 1]) {
    const e = new THREE.CircleGeometry(r, 10, Math.PI, Math.PI).rotateY((sx * Math.PI) / 2).translate(sx * len * 0.5, 0, 0);
    b.add(shade(e, (x, y, z) => [Math.hypot(y, z) > r * 0.8 ? -0.16 : 0.02, 0]), M.wood, A(P, 0, h, 0));
  }
  // two stump legs (short cut twig sections) under the seat ends
  for (const sx of [-1, 1]) {
    const x = sx * (len * 0.5 - 0.3);
    addTwig(b, M.bark, M.wood, A(P, x, 0, rng.float(-0.03, 0.03)), [new V3(0, -0.06, 0), new V3(0.01, h * 0.5, 0), new V3(0, h - 0.14, 0)], { r: [0.17, 0.16], seg: 8, step: 0.12, ends: ['none', 'cut'], lichen: 0.25, seed: seed + sx });
  }
}

/** a woodpile of matchstick-like twigs: straight thin sticks with pale cut ends, stacked; along x (len), facing +z */
export function addWoodpile(b, M, P, len = 1.6, rows = 4, seed = 6) {
  const rng = new Rng(seed);
  const r = 0.085;
  let n = 0;
  for (let row = 0; row < rows; row++) {
    const count = 7 - row;
    const y = r + row * r * 1.78;
    for (let i = 0; i < count; i++) {
      const z = (i - (count - 1) / 2) * r * 2.08 + (row % 2) * 0.0;
      const l = len * rng.float(0.92, 1.04);
      const dx = rng.float(-0.06, 0.06);
      const m = A(P, dx, y, z, 0, 1, 0, rng.float(-0.015, 0.015));
      const side = new THREE.CylinderGeometry(r, r, l, 7, 1, true).rotateZ(Math.PI / 2);
      b.add(vary(side, rng.float(-0.06, 0.06)), n % 3 ? M.barkGrey : M.bark, m);
      for (const sx of [-1, 1]) {
        const e = new THREE.CircleGeometry(r, 7).rotateY((sx * Math.PI) / 2).translate((sx * l) / 2, 0, 0);
        b.add(shade(e, (x, yy, zz) => [Math.hypot(yy, zz) > r * 0.7 ? -0.14 : Math.hypot(yy, zz) < r * 0.2 ? -0.1 : 0.06, 0]), M.wood, m);
      }
      n++;
    }
  }
  // two stakes holding the stack's ends
  for (const sz of [-1, 1]) {
    addTwig(b, M.bark, M.wood, A(P, 0, -0.1, sz * (r * 2.08 * 3.5 + 0.1)), [new V3(0, 0, 0), new V3(0.02, 0.5, 0), new V3(0, rows * r * 1.8 + 0.12, 0)], { r: [0.055, 0.045], seg: 6, step: 0.2, ends: ['none', 'cut'], lichen: 0.15, seed: seed + sz });
  }
}

/** a wheelbarrow from half a walnut shell: the tub on two twig handles, a wheel cut from a twig, legs; front +x */
export function addWheelbarrow(b, M, P, seed = 7) {
  const rng = new Rng(seed);
  const R = 0.62;
  // the shell: a wrinkled half walnut, its seam ridge round the rim
  const shellG = new THREE.SphereGeometry(R, 22, 12, 0, TAU, Math.PI / 2, Math.PI / 2).scale(1.18, 0.62, 0.95);
  const ps = shellG.attributes.position;
  for (let i = 0; i < ps.count; i++) {
    const x = ps.getX(i), y = ps.getY(i), z = ps.getZ(i);
    const w = (vnoise(x * 5 + seed, z * 5 - y * 3, 927) - 0.5) * 0.09 + (vnoise(x * 11, z * 11 + y * 5, 929) - 0.5) * 0.04;
    const k = 1 + w;
    ps.setXYZ(i, x * k, y * k, z * k);
  }
  shellG.computeVertexNormals();
  const tubM = A(P, 0, 0.78, 0, 0, 1, Math.PI, 0); // flipped: the bowl opens upward
  b.add(shade(flat(shellG), (x, y, z) => [(vnoise(x * 7 + seed, z * 7, 931) - 0.5) * 0.22, 0]), M.walnut, tubM);
  // the inside: a darker, smoother hollow
  const inner = new THREE.SphereGeometry(R * 0.92, 18, 9, 0, TAU, Math.PI / 2, Math.PI / 2).scale(1.18, 0.58, 0.95);
  flipWinding(inner);
  b.add(vary(inner, -0.14), M.walnut, A(P, 0, 0.8, 0, 0, 1, Math.PI, 0));
  // the seam ridge round the rim
  b.add(vary(new THREE.TorusGeometry(1, 0.045, 4, 26).rotateX(Math.PI / 2).scale(R * 1.17, 1, R * 0.94).translate(0, 0.79, 0), 0.12, 1), M.walnut, P);
  // the handles: two twigs running under the shell from the wheel's axle back past the rim
  for (const sz of [-1, 1]) {
    addTwig(b, M.barkGrey, M.wood, P, [new V3(0.95, 0.32, sz * 0.2), new V3(0.2, 0.42, sz * 0.36), new V3(-0.75, 0.6, sz * 0.48), new V3(-1.45, 0.78, sz * 0.52)], { r: [0.05, 0.045], seg: 6, step: 0.2, ends: ['cut', 'cut'], lichen: 0.1, seed: seed + sz });
    // a leg under each handle at the back
    addTwig(b, M.barkGrey, M.wood, P, [new V3(-0.7, 0.58, sz * 0.47), new V3(-0.74, 0.25, sz * 0.5), new V3(-0.78, -0.02, sz * 0.52)], { r: [0.04, 0.04], seg: 5, step: 0.2, ends: ['none', 'cut'], lichen: 0, seed: seed + sz * 3 });
  }
  // the wheel: a disc cut from a twig (bark tyre, pale face with rings), on an axle between the handle ends
  const wr = 0.32;
  const wheelP = A(P, 1.0, wr, 0);
  const rim = new THREE.CylinderGeometry(wr, wr, 0.14, 14, 1, true).rotateX(Math.PI / 2);
  b.add(shade(rim, (x, y) => [(vnoise(x * 9, y * 9, 933) - 0.5) * 0.2, 0]), M.bark, wheelP);
  for (const sz of [-1, 1]) {
    const face = new THREE.CircleGeometry(wr * 0.98, 14).translate(0, 0, sz * 0.07);
    if (sz < 0) face.rotateY(Math.PI);
    b.add(shade(face, (x, y) => {
      const d = Math.hypot(x, y) / wr;
      return [d < 0.12 ? -0.2 : Math.sin(d * 18) > 0.5 ? 0.06 : -0.03, 0];
    }), M.wood, wheelP);
  }
  b.add(vary(cyl(0.03, 0.03, 0.62, 5).rotateX(Math.PI / 2).translate(0, 0.0, 0.0), -0.1), M.barkGrey, A(P, 1.0, wr, -0.31 + 0.31));
  // a load: a few acorns and seeds in the tub
  for (let i = 0; i < 3; i++) addAcorn(b, M, A(P, -0.25 + i * 0.25, 0.56 + rng.float(0, 0.05), rng.float(-0.2, 0.2), rng.float(0, TAU), 1, rng.float(0.6, 1.2), rng.float(-0.5, 0.5)), 0.42, seed + i);
}

/** an acorn-cup bowl of seeds or berries on a counter; r is the cup's radius */
export function addBowl(b, M, P, r = 0.24, fill = 'seeds', seed = 8) {
  const rng = new Rng(seed);
  const d = r * 0.8;
  addCup(b, M, P, r, d, seed, false);
  // the heap inside, mounded over the rim
  const heap = blob(r * 0.86, { detail: 1, lump: 0.1, seed, squash: 0.45 });
  const mat = fill === 'berries' ? (seed % 2 ? M.berry : M.berryBlue) : fill === 'acorns' ? M.acorn : M.seed;
  b.add(vary(heap, -0.08), mat, A(P, 0, d * 0.82, 0));
  const n = fill === 'berries' ? 9 : 12;
  for (let i = 0; i < n; i++) {
    const a = rng.float(0, TAU), rr = Math.sqrt(rng.next()) * r * 0.72;
    const y = d * 0.82 + r * 0.86 * 0.45 * (1 - (rr / (r * 0.86)) ** 2) * 0.9;
    if (fill === 'berries') b.add(berryGeo(rng.float(0.055, 0.075), seed + i), mat, A(P, Math.cos(a) * rr, y + 0.02, Math.sin(a) * rr));
    else b.add(seedGeo(i % 3 ? 'spindle' : 'flat', rng.float(0.6, 0.85), seed + i), i % 4 ? M.seed : M.seedDark, A(P, Math.cos(a) * rr, y + 0.02, Math.sin(a) * rr, rng.float(0, TAU), 1, 0, rng.float(-0.4, 0.4)));
  }
}

/** a round cob loaf (a crumb loaf): crust, scored top; with `cut` a sliced half beside it showing the crumb */
export function addLoaf(b, M, P, s = 1, seed = 9, cut = true) {
  const g = blob(0.34 * s, { detail: 2, lump: 0.08, seed, squash: 0.62, flatBottom: 0.35 });
  b.add(shade(g, (x, y, z) => [(y > 0.12 * s ? 0.06 : -0.04) + (vnoise(x * 8 + seed, z * 8, 935) - 0.5) * 0.16, 0]), M.crust, A(P, 0, 0.12 * s, 0));
  // the scoring: three pale slashes across the top
  for (let i = -1; i <= 1; i++) b.add(vary(boxC(0.36 * s, 0.03, 0.035), 0.0, 1), M.crumb, A(P, i * 0.1 * s, 0.33 * s, 0, 0.5, 1, 0, 0.12 * i));
  if (cut) {
    // half a loaf lying cut face up beside it
    const hg = new THREE.SphereGeometry(0.26 * s, 12, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.62, 1);
    b.add(shade(hg, (x, y) => [(y > 0.08 * s ? 0.05 : -0.05), 0]), M.crust, A(P, 0.5 * s, 0.0, 0.12 * s, 0, 1, -Math.PI / 2 + 0.05, 0));
    const face = new THREE.CircleGeometry(0.245 * s, 12).scale(1, 0.6, 1);
    b.add(shade(face, (x, y) => [(vnoise(x * 20, y * 20, 937) > 0.62 ? -0.14 : 0.04), 1]), M.crumb, A(P, 0.5 * s, 0.002, 0.12 * s, 0, 1, -Math.PI / 2 + 0.05, 0).multiply(at(0, 0, 0.001, 0, 1, Math.PI, 0)));
  }
}

// ---------------------------------------------------------------------------------------------
// grass stalks (the web's and the laundry line's posts)

/**
 * A tall grass culm along a gently bending curve from the ground (local origin) up to about h, with nodes, two or
 * three leaf blades sheathing off its nodes and a seed head (panicle) at the top. Returns { pointAt(t) -> V3 (on the
 * stem's axis, t 0..1 by height share), top: V3, h }.
 */
export function addStalk(b, M, P, h = 11, o = {}) {
  const seed = o.seed ?? 11;
  const rng = new Rng(seed);
  const bend = o.bend ?? [0.6, 0.25]; // the top's lean (local x, z), metres
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push(new V3(bend[0] * t * t, -0.25 + t * (h + 0.25), bend[1] * t * t));
  }
  const r0 = o.r ?? 0.17;
  const nodes = [0.18, 0.4, 0.62, 0.8];
  const tw = twigGeo(pts, { r: (t) => r0 * (1 - 0.62 * t), seg: 7, step: 0.32, seed, lichen: 0, knots: nodes, ends: ['none', 'tip'], bumps: 0.02 });
  // the culm greens at the foot and dries to straw up high
  const c = tw.bark.attributes.color, p = tw.bark.attributes.position;
  for (let i = 0; i < c.count; i++) {
    const t = (p.getY(i) + 0.25) / (h + 0.25);
    c.setY(i, smoothstep(0.45, 0.85, t + (vnoise(p.getX(i) * 3, p.getY(i) * 0.7, 939) - 0.5) * 0.25));
    c.setX(i, 0.5 + (c.getX(i) - 0.5) * 0.5 + (nodes.some((k) => Math.abs(t - k) < 0.012) ? 0.1 : 0));
  }
  b.add(tw.bark, M.stalk, P);
  for (const g of tw.barkCaps) b.add(g, M.stalk, P);
  const pointAt = (t) => tw.curve.getPointAt(clamp(t, 0, 1)).applyMatrix4(P);
  // leaf blades off the lower nodes, arching out and drooping
  const blades = o.blades ?? 3;
  for (let i = 0; i < blades; i++) {
    const t = nodes[i] ?? 0.2;
    const q = tw.curve.getPointAt(t);
    const a = rng.float(0, TAU) + i * 2.1;
    addLeaf(b, M, A(P, q.x, q.y, q.z, a, 1, -0.75 + rng.float(-0.15, 0.15), 0), { kind: 'blade', len: rng.float(3.4, 4.6), w: 0.72, droop: rng.float(1.1, 1.9), curl: 0.22, twist: rng.float(-0.35, 0.35), seed: seed + i, stalk: 0, mat: i === 0 ? M.straw : M.stalk, rows: 12, cols: 3 });
  }
  // the seed head: spikelets along the top 1.7 m, nodding a little
  const head = o.head ?? true;
  if (head) {
    // a loose panicle: short branches off the top, each with a few spikelets, the whole head nodding a little
    for (let i = 0; i < 11; i++) {
      const t = 0.82 + (i / 11) * 0.17;
      const q = tw.curve.getPointAt(Math.min(0.995, t));
      const a = i * 2.4 + rng.float(-0.3, 0.3);
      const out = (0.3 + 0.35 * Math.sin((i / 11) * Math.PI)) * (1 - i / 22);
      const tip = new V3(q.x + Math.cos(a) * out, q.y - 0.25 * out, q.z + Math.sin(a) * out);
      b.add(vary(new THREE.CylinderGeometry(0.018, 0.022, out * 1.05, 4).translate(0, out * 0.52, 0), 0.02, 1), M.straw, A(P, q.x, q.y, q.z, -a + Math.PI / 2, 1, 0, -1.2));
      for (let k = 0; k < 3; k++) {
        const sp = new THREE.SphereGeometry(0.065, 5, 4).scale(1, 2.4, 1);
        const f = 0.55 + k * 0.22;
        b.add(vary(sp, rng.float(-0.05, 0.08), 1), M.straw, A(P, lerp(q.x, tip.x, f), lerp(q.y, tip.y, f) - 0.06 * k, lerp(q.z, tip.z, f), 0, 1, Math.sin(a) * 0.9, -Math.cos(a) * 0.9));
      }
    }
  }
  return { pointAt, top: pointAt(1), h, curve: tw.curve, P };
}

// ---------------------------------------------------------------------------------------------
// small finds: a feather, a beech nut husk, an old snail shell, a glass bead

/**
 * A feather along local +x (quill end at the origin), lying in the xz plane, upper side +y: a tapering rachis, two
 * vanes (the leading one narrower) with a couple of splits, fluffy down at the base. len about 1.6.
 */
export function addFeather(b, M, P, len = 1.6, o = {}) {
  const seed = o.seed ?? 12;
  const rng = new Rng(seed);
  const mat = o.mat || M.feather;
  const vaneMat = o.vaneMat || mat;
  const curve = (u) => 0.08 * len * Math.sin(Math.PI * u) * (o.curve ?? 1); // the rachis bows sideways
  const lift = (u) => 0.05 * len * Math.sin(Math.PI * u); // and lifts in the middle
  // the vanes: strips from the rachis out to the edge, the trailing side wider; a few splits
  const rows = 18, cols = 4;
  const splits = [rng.float(0.35, 0.5), rng.float(0.6, 0.78)];
  for (const side of [-1, 1]) {
    const W = (side > 0 ? 0.2 * len : 0.12 * len) * (o.wide ?? 1);
    const pos = [], col = [], idx = [];
    for (let i = 0; i <= rows; i++) {
      const u = 0.16 + (i / rows) * 0.84;
      const shape = Math.pow(Math.sin(Math.PI * Math.min(1, (u - 0.1) / 0.92)), 0.6) * (u > 0.9 ? 1 - (u - 0.9) * 4 : 1);
      for (let j = 0; j <= cols; j++) {
        const v = j / cols;
        // barbs sweep back towards the tip
        const x = u * len + v * W * 0.55;
        const z = curve(u) + side * v * W * shape;
        const y = lift(u) - v * v * 0.04 * len + (o.droop ?? 0) * v;
        pos.push(x, y, z);
        const split = splits.some((s) => Math.abs(u - s) < 0.012) && v > 0.3 ? -0.25 : 0;
        const bar = Math.abs(Math.sin((u * 46 - v * 3) * Math.PI)) > 0.85 ? -0.07 : 0.02;
        col.push(0.5 + bar + split - v * 0.06 + (o.speckle ? (vnoise(x * 7 + seed, z * 7, 941) > 0.7 ? -0.18 : 0) : 0), o.blend ? o.blend(u, v) : 0, 0);
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = i * (cols + 1) + j, bb = a + 1, c = a + cols + 1, e = c + 1;
        if (side > 0) idx.push(a, bb, c, bb, e, c);
        else idx.push(a, c, bb, bb, c, e);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    b.add(g, vaneMat, P);
  }
  // the rachis: a pale tapering quill
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const u = i / 6;
    pts.push(new V3(u * len * 1.02, lift(u) + 0.012, curve(u)));
  }
  const tw = twigGeo(pts, { r: [0.03 * (len / 1.6), 0.006], seg: 5, step: 0.12, lichen: 0, ends: ['cut', 'none'], bumps: 0 });
  b.add(vary(tw.bark, 0.22, o.rachisBlend ?? 1), mat, P);
  for (const g of tw.wood) b.add(vary(g, 0.2, o.rachisBlend ?? 1), mat, P);
  // down at the base: a few soft tufts
  for (let i = 0; i < 5; i++) {
    b.add(vary(blob(0.07 * (len / 1.6), { detail: 0, seed: seed + i }), 0.16), mat, A(P, 0.06 + i * 0.05 * len * 0.4, 0.02, (rng.next() - 0.5) * 0.18 * len * 0.4));
  }
}

/** an opened beech nut husk: four woody valves spread like a star, spiky outside, smooth buff inside (about 0.7 m) */
export function addHusk(b, M, P, s = 1, seed = 13) {
  const rng = new Rng(seed);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + rng.float(-0.15, 0.15);
    const valve = new THREE.SphereGeometry(0.2 * s, 6, 6, 0, Math.PI / 2.2, 0, Math.PI / 2).scale(1, 1.5, 1);
    const pv = valve.attributes.position;
    for (let i = 0; i < pv.count; i++) {
      const x = pv.getX(i), y = pv.getY(i), z = pv.getZ(i);
      const sp = (vnoise(x * 30 + seed, y * 30 + z * 30, 943) > 0.6 ? 0.12 : 0) + 1;
      pv.setXYZ(i, x * sp, y, z * sp);
    }
    valve.computeVertexNormals();
    b.add(shade(flat(valve), (x, y) => [y > 0.2 * s ? 0.06 : -0.05, 0]), M.walnut, A(P, 0, 0.04 * s, 0, a, 1, -0.9 - rng.float(0, 0.25), 0));
  }
  // the two triangular nuts left in it (one tipped over)
  for (let i = 0; i < 2; i++) {
    const g = new THREE.ConeGeometry(0.09 * s, 0.24 * s, 3, 1).translate(0, 0.12 * s, 0);
    b.add(vary(flat(g), 0.04), M.acorn, A(P, (i - 0.5) * 0.12 * s, 0.03 * s, 0.02, i * 1.2, 1, i ? 1.1 : 0.15, 0));
  }
  b.add(vary(cyl(0.025 * s, 0.03 * s, 0.14 * s, 5), -0.1), M.walnut, A(P, 0, -0.08 * s, 0));
}

/**
 * An old empty snail shell (a helix of growing whorls, faded brown bands on chalky cream, its lip chipped), lying
 * on its side: about `size` across; the aperture faces local +z.
 */
export function addSnailShell(b, M, P, size = 1.1, seed = 14) {
  const rng = new Rng(seed);
  const turns = 3.6;
  const steps = 64, segs = 12;
  const pos = [], col = [], idx = [];
  const k = 0.3; // growth per radian (log spiral)
  const a0 = 0.05;
  const rMax = a0 * Math.exp(k * turns * TAU);
  const sc = (size * 0.5) / (rMax * 1.55);
  for (let i = 0; i <= steps; i++) {
    const th = (i / steps) * turns * TAU;
    const R = a0 * Math.exp(k * th) * sc;
    const rho = R * 0.62; // the whorl's tube
    const cx = Math.cos(th) * R, cz = Math.sin(th) * R;
    const cy = -R * 1.05 + rMax * sc * 0.3; // whorls step down as they grow (the spire up)
    for (let j = 0; j <= segs; j++) {
      const ph = (j / segs) * TAU;
      // the tube's cross-section: outward (along the radius) and up
      const ox = Math.cos(th) * Math.cos(ph), oz = Math.sin(th) * Math.cos(ph), oy = Math.sin(ph);
      let rr = rho;
      // a chipped lip on the last part of the last whorl
      if (i > steps - 3 && Math.sin(ph * 3 + 1) > 0.5) rr *= 0.9;
      pos.push(cx + ox * rr, cy + oy * rr, cz + oz * rr);
      const band = Math.abs(Math.sin(ph * 1.5 + 0.6)) < 0.22 || Math.abs(ph - Math.PI * 0.35) < 0.18 ? 1 : 0;
      const growth = Math.sin(th * 9) > 0.85 ? -0.07 : 0;
      col.push(0.5 + growth + (vnoise(cx * 9 + j, cz * 9, 945) - 0.5) * 0.14, band * (0.6 + rng.next() * 0.5), 0);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * (segs + 1) + j, bb = a + 1, c = a + segs + 1, e = c + 1;
      idx.push(a, c, bb, bb, c, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  b.add(g, M.snail, P);
  // the dark opening: a disc in the aperture
  const thE = turns * TAU;
  const RE = a0 * Math.exp(k * thE) * sc;
  const disc = new THREE.CircleGeometry(RE * 0.6, 10);
  const nx = -Math.sin(thE), nz = Math.cos(thE);
  disc.applyMatrix4(new THREE.Matrix4().lookAt(new V3(0, 0, 0), new V3(-nx, 0, -nz), new V3(0, 1, 0)));
  disc.translate(Math.cos(thE) * RE + nx * 0.01, -RE * 1.05 + rMax * sc * 0.3, Math.sin(thE) * RE + nz * 0.01);
  b.add(vary(disc, -0.42), M.snailBand, P);
}

/** the glow-worm lantern's post: a twig stuck in the moss with a crook at the top; returns the hook point (local) */
export function addLanternPost(b, M, P, h = 1.8, seed = 15) {
  const rng = new Rng(seed);
  const lean = rng.float(-0.06, 0.06);
  const hook = new V3(0.42, h + 0.02, 0.0);
  addTwig(b, M.bark, M.wood, P, [new V3(0, -0.15, 0), new V3(lean, h * 0.45, 0.02), new V3(0.02, h - 0.12, 0), new V3(0.18, h + 0.12, 0), new V3(hook.x, hook.y, 0)], { r: [0.07, 0.04], seg: 6, step: 0.16, ends: ['none', 'cut'], lichen: 0.3, knots: [0.45], seed });
  // a little side shoot with a bud lower down (it was a living twig)
  b.add(budGeo(0.16, 0.035), M.bark, A(P, 0.04, h * 0.45, 0.0, 0, 1, 0, -0.9));
  return hook;
}

/** the glass bead (radius r) as one geometry, centred, with a lighter cap (the light pane) on its upper side */
export function beadGeo(r = 0.15) {
  const g = new THREE.IcosahedronGeometry(r, 2);
  return g;
}
