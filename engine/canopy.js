import * as THREE from 'three';

// The canopy (world four, Tiny Wood; docs/tinywood/sky.md): an unseen forest far above the clod, shown only by the
// light it lets through. Polish round 1 (Nov 24, the critic's M4): mostly sun. Most of the ground (about two thirds)
// lies in the sun, and the canopy's shade comes down as discrete leaf-cluster blotches (a few metres across, ragged
// leafy rims) drifting slowly over it, with a few sun coins in the bigger blotches; a broad field makes some stretches
// a little shadier than others. A few sunbeams (uCanopyB: three to five, placed by the sky module on the places they
// light) come down through gaps in the leaves: each lands as a pool of sun ringed by a little shade, so the pool reads
// even in the open. The blotches live on the ground plane: a point is looked up where the key light through it lands
// on y 0, so a cap and the ground under it agree; the beams' pools are fixed on the ground (they do not drift).
//
// Off by default: with uCanopy.x at 0 every material renders exactly as before (Homestead, the Crypt and the Monastery
// never turn it on). Tiny Wood's sky module writes the uniforms every frame. The GLSL is plain functions with their own
// integer hash, so the JS twin below (canopyLit, canopyBeamAt, canopyHole) gives the same field on the CPU (the motes
// glint in the beams, the gnats dance in them).
//
// Custom shaders that do their own light (water, clouds) can take it too: put CANOPY_DECL and CANOPY_FNS in, share
// CANOPY_U by reference, and multiply their sun term by mix(1.0, canopyLit(worldPos, uSunDir, 1.6), uCanopy.x).

/** how many beams (pools of sun) the canopy carries at most */
export const CANOPY_BEAMS = 6;

export const CANOPY_U = {
  // x strength (0 off), y openness bias (-1 shadier .. 1 sunnier), z the leaves' sway (m), w time (s, wrapped)
  uCanopy: { value: new THREE.Vector4(0, 0, 0.3, 0) },
  // xy the wind's heading (unit, world xz), z how far the pattern has drifted along it (m, wrapped), w the gust 0..1
  uCanopyW: { value: new THREE.Vector4(1, 0, 0, 0) },
  // x the broad field's scale (m), y the leaf clusters' scale (m), z the coins' share in the blotches (0..1), w the
  // coins' cell (m)
  uCanopyS: { value: new THREE.Vector4(26, 2.6, 0.32, 1.7) },
  // x the cell canopyHole() answers by (m: life's gnats look for the beams cell by cell), y the blotches' share of the
  // ground (0..1, about a third), z the blotches' scale (m), w the shade ring round a beam's pool (m)
  uCanopyH: { value: new THREE.Vector4(23, 0.33, 7.5, 3.2) },
  // (the gloom, Nov 30) x the leaf clusters' weight in the field (polish 1: 0.26; more makes the light that gets
  // through come as many small flecks between the leaves rather than a few big pools), y the broad field's pull on
  // the threshold (polish 1: 0.08; more gathers the flecks into thinner stretches and leaves deep stretches dark),
  // z the flecks' share (0 none): small round-ish flecks of sun between the leaves (a field of its own, gathered into
  // the thinner stretches by the broad field), the light that gets through a dense canopy; w their size (m)
  uCanopyF: { value: new THREE.Vector4(0.26, 0.08, 0, 1.4) },
  // (the gloom) a coarse map of the ground (the sky module's: G how near a trail, R the floor's height for the
  // composite's mist), over the square uCanopyMapP.xy (its corner, world xz) .. + 1 / uCanopyMapP.z (0: no map); w how
  // much more of the flecks fall on the trails (the light finds the paths, so they read in the deep shade)
  uCanopyMap: { value: null },
  uCanopyMapP: { value: new THREE.Vector4(0, 0, 0, 0) },
  // the beams' pools on the ground plane (y 0, where the key light through the gap lands): xy the centre (world xz),
  // z the radius (m), w the strength (0 none)
  uCanopyB: { value: Array.from({ length: CANOPY_BEAMS }, () => new THREE.Vector4(0, 0, 0, 0)) },
};

export const CANOPY_DECL = /* glsl */ `
uniform vec4 uCanopy;
uniform vec4 uCanopyW;
uniform vec4 uCanopyS;
uniform vec4 uCanopyH;
uniform vec4 uCanopyF;
uniform sampler2D uCanopyMap;
uniform vec4 uCanopyMapP;
uniform vec4 uCanopyB[${CANOPY_BEAMS}];
`;

export const CANOPY_FNS = /* glsl */ `
uint cnU(uint x) { x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
float cnH(ivec2 p, uint s) {
  uvec2 u = uvec2(p + ivec2(65536));
  return float(cnU((u.x * 73856093u) ^ (u.y * 19349663u) ^ (s * 83492791u))) * (1.0 / 4294967296.0);
}
float cnN(vec2 p, uint s) {
  vec2 fl = floor(p);
  ivec2 i = ivec2(fl);
  vec2 f = p - fl;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cnH(i, s), cnH(i + ivec2(1, 0), s), f.x), mix(cnH(i + ivec2(0, 1), s), cnH(i + ivec2(1, 1), s), f.x), f.y);
}
// where the key light through wp lands on the ground plane (y 0)
vec2 canopyG(vec3 wp, vec3 sd) {
  return wp.xz - sd.xz * (wp.y / max(sd.y, 0.1));
}
// ...drifted with the canopy: the canopy's own coordinates
vec2 canopyQ(vec3 wp, vec3 sd) {
  return canopyG(wp, sd) - uCanopyW.xy * uCanopyW.z;
}
// the leaves sway: each patch of canopy rocks back and forth along the wind at its own phase (ph: the patch's phase
// 0..1, the broad field below serves)
vec2 canopySway(float ph) {
  float t = uCanopy.w;
  float a = uCanopy.z * (0.55 + 0.45 * uCanopyW.w);
  vec2 w = uCanopyW.xy;
  ph *= 6.2832;
  return w * (sin(t * 1.13 + ph * 3.0) + 0.35 * sin(t * 2.71 + ph * 6.0)) * a + vec2(-w.y, w.x) * sin(t * 0.83 + ph * 5.1) * a * 0.45;
}
// the broad field: 0 a shadier stretch .. 1 an open one
float canopyPool(vec2 q) {
  vec2 p = q / uCanopyS.x;
  return cnN(p, 21u) * 0.66 + cnN(p * 2.3 + vec2(4.1, -1.7), 22u) * 0.34;
}
// the leaf clusters' fine field (0..1): the blotches' ragged rims
float canopyLeaf(vec2 q) {
  vec2 p = q / uCanopyS.y;
  vec2 w = vec2(cnN(p * 0.43 + vec2(3.1, 0.7), 11u), cnN(p * 0.43 + vec2(-5.7, 2.3), 12u)) - 0.5;
  p += w * 1.7;
  return cnN(p, 13u) * 0.62 + cnN(p * 2.17 + vec2(1.3, 4.4), 14u) * 0.38;
}
// the blotches (0..1, high under a leaf cluster): a domain-warped field a few metres across
float canopyBlot(vec2 q) {
  vec2 p = q / uCanopyH.z;
  vec2 w = vec2(cnN(p * 0.5 + vec2(7.3, 1.1), 15u), cnN(p * 0.5 + vec2(-2.9, 6.4), 16u)) - 0.5;
  p += w * 1.5;
  return cnN(p, 17u) * 0.72 + cnN(p * 2.3 + vec2(3.3, -1.9), 18u) * 0.28;
}
// the beams' pools at ground point g: x inside a pool (0..1, a ragged rim), y in the shade ring round one (0..1)
vec2 canopyBeamPools(vec2 g, float lf) {
  vec2 o = vec2(0.0);
  for (int i = 0; i < ${CANOPY_BEAMS}; i++) {
    vec4 B = uCanopyB[i];
    if (B.w <= 0.0) continue;
    vec2 dv = g - B.xy;
    float d = length(dv);
    if (d > B.z + uCanopyH.w + 3.0) continue;
    // a lobed rim (the gap is a hole in the leaves, not a disc)
    float lobe = (cnN(vec2(atan(dv.y, dv.x) * 1.6 + B.x * 0.37, B.y * 0.21), 45u) - 0.5) * B.z * 0.55;
    float dr = d + lobe + (lf - 0.5) * 1.1;
    o.x = max(o.x, 1.0 - smoothstep(B.z - 0.45, B.z + 0.35, dr));
    // (the ring at about half shade: one dithered level, so the pool reads without a dark moat round it)
    o.y = max(o.y, 0.55 * min(1.0, B.w * 1.6) * smoothstep(B.z + 0.1, B.z + 0.9, dr) * (1.0 - smoothstep(B.z + uCanopyH.w * 0.55, B.z + uCanopyH.w, dr)));
  }
  return o;
}
// the canopy's light at world point wp: 1 where the sun comes through, 0 in a blotch's shade. sd: towards the key
// light (unit); ewK: the edges' half width in art pixels (worked out from the zoom, no screen gradient, so a shader
// may call it under any branch: the materials skip it where the cast shadow or the facing already shade the pixel)
float canopyLit(vec3 wp, vec3 sd, float ewK) {
  vec2 g = canopyG(wp, sd);
  vec2 q0 = g - uCanopyW.xy * uCanopyW.z;
  float O = canopyPool(q0);
  vec2 q = q0 + canopySway(O);
  float lf = canopyLeaf(q);
  float v = canopyBlot(q) * (1.0 - uCanopyF.x) + lf * uCanopyF.x;
  // the blotches' share: about uCanopyH.y of the ground, more in the shadier stretches, fewer in the open ones
  float thr = 0.62 - uCanopyH.y * 0.26 + (smoothstep(0.3, 0.7, O) - 0.5) * uCanopyF.y - uCanopy.y * 0.06;
  // (about how much the field changes over an art pixel on the ground, times ewK)
  float ew = ewK * 0.55 / (uPPU * uCanopyS.y);
  float shade = smoothstep(thr - ew, thr + ew, v);
  // (the gloom) flecks of sun between the leaves: a field of its own a metre or two across, more in the thinner
  // stretches of canopy, none in the deepest
  if (uCanopyF.z > 0.0) {
    vec2 fp = q / uCanopyF.w;
    float fk = cnN(fp, 19u) * 0.68 + cnN(fp * 2.3 + vec2(2.1, -3.7), 20u) * 0.32;
    float ft = 1.0 - uCanopyF.z * mix(0.12, 1.0, smoothstep(0.32, 0.72, O)) * 0.5;
    if (uCanopyMapP.z > 0.0 && uCanopyMapP.w > 0.0) {
      vec2 mu = (wp.xz - uCanopyMapP.xy) * uCanopyMapP.z;
      if (mu.x > 0.0 && mu.y > 0.0 && mu.x < 1.0 && mu.y < 1.0) ft -= textureLod(uCanopyMap, mu, 0.0).g * uCanopyMapP.w;
    }
    float fe = ewK * 0.55 / (uPPU * uCanopyF.w);
    shade = min(shade, 1.0 - smoothstep(ft - fe, ft + fe, fk));
  }
  vec2 bp = canopyBeamPools(g, lf);
  shade = max(shade * (1.0 - bp.x), bp.y * smoothstep(0.3, 0.75, lf + 0.25) * (1.0 - bp.x));
  float lit = 1.0 - shade;
  // sun coins: small round images of the sun through pinholes in the leaves, in the deeper middle of the bigger
  // blotches, stretched along the light's way over the ground (longer at a low sun); sizes vary a lot
  float deep = smoothstep(thr + 0.03, thr + 0.1, v) * (1.0 - bp.x) * (1.0 - bp.y);
  if (deep > 0.01) {
    vec2 cq = (q0 + canopySway(O) * 0.6) / uCanopyS.w;
    vec2 cf = floor(cq);
    ivec2 ci = ivec2(cf);
    if (cnH(ci, 31u) < uCanopyS.z * deep) {
      float r = mix(0.07, 0.2, pow(cnH(ci, 34u), 1.6));
      vec2 d = cq - cf - 0.5 - (vec2(cnH(ci, 32u), cnH(ci, 33u)) - 0.5) * (0.92 - 2.0 * r);
      vec2 gd = normalize(sd.xz + vec2(1e-4, 0.0));
      float st = clamp(0.55 / max(sd.y, 0.1), 1.0, 2.3);
      float dd = length(vec2(dot(d, gd) / st, dot(d, vec2(-gd.y, gd.x))));
      float ec = ewK * 0.9 / (uPPU * uCanopyS.w);
      lit = max(lit, smoothstep(r + ec, r - ec, dd));
    }
  }
  return lit;
}
`;

// ---- the JS twin (the same field on the CPU; the edges are hard: no screen gradient here) ----

const imul = Math.imul;
function cnU(x) {
  x >>>= 0;
  x ^= x >>> 16;
  x = imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}
function cnH(ix, iz, s) {
  const ux = (ix + 65536) >>> 0, uz = (iz + 65536) >>> 0;
  return cnU((imul(ux, 73856093) ^ imul(uz, 19349663) ^ imul(s, 83492791)) >>> 0) / 4294967296;
}
function cnN(x, z, s) {
  const fx = Math.floor(x), fz = Math.floor(z);
  let u = x - fx, v = z - fz;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = cnH(fx, fz, s), b = cnH(fx + 1, fz, s), c = cnH(fx, fz + 1, s), d = cnH(fx + 1, fz + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** where the key light through world point (x, y, z) lands on the ground plane (y 0); sd towards the light */
export function canopyG(x, y, z, sd, out = { x: 0, z: 0 }) {
  const k = y / Math.max(sd.y, 0.1);
  out.x = x - sd.x * k;
  out.z = z - sd.z * k;
  return out;
}

/** the canopy's coordinates of world point (x, y, z) for the key light sd ({ x, y, z } towards the light); fills out */
export function canopyQ(x, y, z, sd, out = { x: 0, z: 0 }) {
  const W = CANOPY_U.uCanopyW.value;
  canopyG(x, y, z, sd, out);
  out.x -= W.x * W.z;
  out.z -= W.y * W.z;
  return out;
}

function sway(ph, out) {
  const C = CANOPY_U.uCanopy.value, W = CANOPY_U.uCanopyW.value;
  const t = C.w;
  const a = C.z * (0.55 + 0.45 * W.w);
  ph *= 6.2832;
  const s1 = (Math.sin(t * 1.13 + ph * 3) + 0.35 * Math.sin(t * 2.71 + ph * 6)) * a;
  const s2 = Math.sin(t * 0.83 + ph * 5.1) * a * 0.45;
  out.x = W.x * s1 - W.y * s2;
  out.z = W.y * s1 + W.x * s2;
  return out;
}

/**
 * A beam's gap for the old grid interface (life's gnats ask cell by cell): the beam whose pool, taken into the canopy's
 * coordinates (the drift taken off), falls in cell (ix, iz) of uCanopyH.x metres. Fills out { x, z, r } in canopy
 * coordinates (r 0: none), so out + drift is the pool on the ground.
 */
export function canopyHole(ix, iz, out = { x: 0, z: 0, r: 0 }) {
  const H = CANOPY_U.uCanopyH.value, W = CANOPY_U.uCanopyW.value;
  out.r = 0;
  for (const B of CANOPY_U.uCanopyB.value) {
    if (B.w <= 0) continue;
    const qx = B.x - W.x * W.z, qz = B.y - W.y * W.z;
    if (Math.floor(qx / H.x) === ix && Math.floor(qz / H.x) === iz) {
      out.x = qx;
      out.z = qz;
      out.r = B.z;
      return out;
    }
  }
  return out;
}

const _g = { x: 0, z: 0 }, _s = { x: 0, z: 0 };
/** the canopy's light at world point (x, y, z), 0..1 (the GLSL canopyLit with hard edges and no coins); sd towards
 *  the light */
export function canopyLit(x, y, z, sd) {
  const S = CANOPY_U.uCanopyS.value, H = CANOPY_U.uCanopyH.value, C = CANOPY_U.uCanopy.value, W = CANOPY_U.uCanopyW.value, F = CANOPY_U.uCanopyF.value;
  canopyG(x, y, z, sd, _g);
  const q0x = _g.x - W.x * W.z, q0z = _g.z - W.y * W.z;
  const O = cnN(q0x / S.x, q0z / S.x, 21) * 0.66 + cnN((q0x / S.x) * 2.3 + 4.1, (q0z / S.x) * 2.3 - 1.7, 22) * 0.34;
  sway(O, _s);
  const qx = q0x + _s.x, qz = q0z + _s.z;
  let px = qx / S.y, pz = qz / S.y;
  const wx = cnN(px * 0.43 + 3.1, pz * 0.43 + 0.7, 11) - 0.5, wz = cnN(px * 0.43 - 5.7, pz * 0.43 + 2.3, 12) - 0.5;
  px += wx * 1.7;
  pz += wz * 1.7;
  const lf = cnN(px, pz, 13) * 0.62 + cnN(px * 2.17 + 1.3, pz * 2.17 + 4.4, 14) * 0.38;
  let bx = qx / H.z, bz = qz / H.z;
  const vx = cnN(bx * 0.5 + 7.3, bz * 0.5 + 1.1, 15) - 0.5, vz = cnN(bx * 0.5 - 2.9, bz * 0.5 + 6.4, 16) - 0.5;
  bx += vx * 1.5;
  bz += vz * 1.5;
  const blot = cnN(bx, bz, 17) * 0.72 + cnN(bx * 2.3 + 3.3, bz * 2.3 - 1.9, 18) * 0.28;
  const v = blot * (1 - F.x) + lf * F.x;
  const thr = 0.62 - H.y * 0.26 + (smooth(0.3, 0.7, O) - 0.5) * F.y - C.y * 0.06;
  // (the gloom) the flecks
  if (F.z > 0) {
    const fx = qx / F.w, fz = qz / F.w;
    const fk = cnN(fx, fz, 19) * 0.68 + cnN(fx * 2.3 + 2.1, fz * 2.3 - 3.7, 20) * 0.32;
    const ft = 1 - F.z * (0.12 + 0.88 * smooth(0.32, 0.72, O)) * 0.5;
    if (fk > ft) return 1;
  }
  // the beams' pools are lit, their rings shaded
  for (const B of CANOPY_U.uCanopyB.value) {
    if (B.w <= 0) continue;
    const d = Math.hypot(_g.x - B.x, _g.z - B.y) + (lf - 0.5) * 1.1;
    if (d < B.z) return 1;
    if (d < B.z + H.w * 0.75 && B.w > 0.3) return 0.5;
  }
  return v < thr ? 1 : 0;
}

/** inside a beam's shaft: is world point (x, y, z) in the light coming down through one of the beams' gaps? (0..1,
 *  times the beam's strength) */
export function canopyBeamAt(x, y, z, sd) {
  canopyG(x, y, z, sd, _g);
  let best = 0;
  for (const B of CANOPY_U.uCanopyB.value) {
    if (B.w <= 0) continue;
    const d = Math.hypot(_g.x - B.x, _g.z - B.y);
    if (d < B.z) best = Math.max(best, (1 - smooth(B.z * 0.75, B.z, d)) * Math.min(1, B.w * 1.6));
  }
  return best;
}
