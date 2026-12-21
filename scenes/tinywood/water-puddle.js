import * as THREE from 'three';
import { U, makeVaryingMaterial } from '../../engine/material.js';
import { ramp } from '../../engine/palette.js';
import { vnoise, hash2, smoothstep, clamp, lerp } from '../../engine/noise.js';
import { SHARED_UNIFORMS, SHADER_COMMON } from '../homestead/water-surface.js';
import { CANOPY_DECL, CANOPY_FNS } from '../../engine/canopy.js';
import './water-ramps.js';

// The Puddle's surface and its muddy rim (docs/tinywood/water.md).
//
//   buildPuddle(L, H, solid)   a 0.25 m grid over the basin: every vertex gets the water level where the ground (or a
//                              solid standing in the water: the toad's pebble, the docks' piers) is under it and the
//                              cell is joined to the open water; the rest is tucked under the ground, so the bank and
//                              the pebble always cut the water cleanly. Per vertex: the depth and the distance to the
//                              nearest shore (a chamfer transform), which the shader uses for the shallows, the bank's
//                              wet line and the lapping lines round everything that stands in the water.
//   buildRim(L, H, grid)       the sandy-muddy band where the moss meets the water: wet dark mud at the waterline
//                              drying to pale sandy mud, a ragged outer edge, small pebbles on it
//   makePuddleMaterial()       the surface shader (custom: the island's two-tone dither, sky glints, silt clouds,
//                              shallows, reflections of what stands on the far shore, wind ripples, rings, rain)
//
// The water flag (outline -1) is on: no outline, no height mist, little fog on these pixels.

export const STEP = 0.25;
export const MAX_RIPS = 16; // ripple rings (x, z, start time, size)
export const MAX_FLOAT = 8; // things floating or swimming (contact rings and slow lapping rings round them)
export const MAX_CAST = 64; // reflections: what stands on the shore
export const MAX_UNDER = 4; // divers: the water dithers over them

// ---------------------------------------------------------------------------------------------
// the grid

/**
 * L: the plan, H(x, z): the drawn ground, solid(x, z): the height of something standing in the water there (or null).
 * Returns { geometry, grid, tris }; grid = { x0, z0, nx, nz, level, hgt, conn, dist, H }.
 */
export function buildPuddle(L, H, solid = () => null) {
  const P = L.PUDDLE;
  const level = P.level;
  const R = Math.max(P.rx, P.rz) * 1.25 + 1;
  const gx0 = Math.floor((P.x - R) / STEP) * STEP, gz0 = Math.floor((P.z - R) / STEP) * STEP;
  const nx = Math.ceil((2 * R) / STEP) + 2, nz = nx;
  const N = nx * nz;
  const hgt = new Float32Array(N), ground = new Float32Array(N);
  const reg = new Uint8Array(N);
  for (let j = 0; j < nz; j++) {
    const z = gz0 + j * STEP;
    for (let i = 0; i < nx; i++) {
      const x = gx0 + i * STEP;
      const k = j * nx + i;
      const g = H(x, z);
      ground[k] = g;
      const s = solid(x, z);
      hgt[k] = s !== null && s !== undefined ? Math.max(g, s) : g;
      reg[k] = L.puddleE(x, z) < 1.3 ? 1 : 0;
    }
  }
  const wet = new Uint8Array(N);
  for (let k = 0; k < N; k++) wet[k] = reg[k] && hgt[k] < level - 0.004 ? 1 : 0;
  const conn = new Uint8Array(N);
  const stack = [];
  const seed = (x, z) => {
    const i = Math.round((x - gx0) / STEP), j = Math.round((z - gz0) / STEP);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return;
    const k = j * nx + i;
    if (wet[k] && !conn[k]) {
      conn[k] = 1;
      stack.push(k);
    }
  };
  for (const [dx, dz] of [[0, 0], [4, 0], [-4, 0], [0, 3], [0, -3], [7, -1], [-7, 1]]) {
    const [x, z] = L.toWorld(P, dx, dz);
    seed(x, z);
  }
  while (stack.length) {
    const k = stack.pop();
    const i = k % nx, j = (k / nx) | 0;
    if (i > 0 && wet[k - 1] && !conn[k - 1]) { conn[k - 1] = 1; stack.push(k - 1); }
    if (i < nx - 1 && wet[k + 1] && !conn[k + 1]) { conn[k + 1] = 1; stack.push(k + 1); }
    if (j > 0 && wet[k - nx] && !conn[k - nx]) { conn[k - nx] = 1; stack.push(k - nx); }
    if (j < nz - 1 && wet[k + nx] && !conn[k + nx]) { conn[k + nx] = 1; stack.push(k + nx); }
  }
  // distance to the nearest shore (the bank or a solid), metres: a chamfer transform seeded with the sub-cell crossing
  const INF = 1e6;
  const dist = new Float32Array(N).fill(INF);
  for (let k = 0; k < N; k++) {
    if (!conn[k]) {
      dist[k] = 0;
      continue;
    }
    const i = k % nx, j = (k / nx) | 0;
    const dw = level - hgt[k];
    for (const [o, ok] of [[k - 1, i > 0], [k + 1, i < nx - 1], [k - nx, j > 0], [k + nx, j < nz - 1]]) {
      if (!ok || conn[o]) continue;
      const dd = Math.min(0, level - hgt[o]);
      const tc = dw / Math.max(1e-4, dw - dd);
      dist[k] = Math.min(dist[k], STEP * clamp(tc, 0.05, 1));
    }
  }
  const D1 = STEP, D2 = STEP * Math.SQRT2;
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (!conn[k]) continue;
      dist[k] = Math.min(dist[k], dist[k - 1] + D1, dist[k - nx] + D1, dist[k - nx - 1] + D2, dist[k - nx + 1] + D2);
    }
    for (let j = nz - 2; j > 0; j--) for (let i = nx - 2; i > 0; i--) {
      const k = j * nx + i;
      if (!conn[k]) continue;
      dist[k] = Math.min(dist[k], dist[k + 1] + D1, dist[k + nx] + D1, dist[k + nx + 1] + D2, dist[k + nx - 1] + D2);
    }
  }

  // triangles of every cell that touches the open water (the dry corners tucked just under the ground or the solid)
  const vy = (k) => (conn[k] ? level : Math.min(level, hgt[k] - 0.035));
  const pos = [], att = [];
  const vert = (k) => {
    const i = k % nx, j = (k / nx) | 0;
    pos.push(gx0 + i * STEP, vy(k), gz0 + j * STEP);
    att.push(level - hgt[k], Math.min(dist[k], 6));
  };
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      if (!(conn[a] || conn[b] || conn[c] || conn[d])) continue;
      const da = level - hgt[a], db = level - hgt[b], dc = level - hgt[c], dd = level - hgt[d];
      // split along the diagonal whose ends agree best on depth (cleaner shore lines)
      const q = Math.abs(da - dd) < Math.abs(db - dc) ? [a, c, d, a, d, b] : [a, c, b, b, c, d];
      for (const k of q) vert(k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aD', new THREE.Float32BufferAttribute(att, 2));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  const grid = { x0: gx0, z0: gz0, nx, nz, level, hgt, ground, conn, dist, H };
  return { geometry: g, grid, tris: pos.length / 9 };
}

/** the open water at (x, z): { level, depth, shore } or null (dry, on the bank or on a solid) */
export function gridSample(gr, x, z) {
  const fi = (x - gr.x0) / STEP, fj = (z - gr.z0) / STEP;
  const i = Math.floor(fi), j = Math.floor(fj);
  if (i < 0 || j < 0 || i >= gr.nx - 1 || j >= gr.nz - 1) return null;
  const k = j * gr.nx + i;
  const c = gr.conn;
  if (c[k] + c[k + 1] + c[k + gr.nx] + c[k + gr.nx + 1] < 2) return null;
  const u = fi - i, v = fj - j;
  const bl = (a) => (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + gr.nx] * (1 - u) + a[k + gr.nx + 1] * u) * v;
  const floor = bl(gr.hgt);
  const depth = gr.level - floor;
  if (depth <= 0) return null;
  return { level: gr.level, depth, shore: bl(gr.dist), ground: bl(gr.ground) };
}

// ---------------------------------------------------------------------------------------------
// the shore: the waterline round the basin and the mud flats that break its outline

/**
 * The plan's basin is a smooth bowl; a rain puddle's edge is anything but. Round the waterline (rays from the
 * puddle's centre: the basin is one convex bowl) low flats of wet mud reach into the water: broad shelves in places,
 * narrow spits, little bays between, never at the docks. They stand a few centimetres over the water, so the
 * water's shore (and its wet line, shallows and lapping) follows them, and they are walkable.
 * Returns { line: [{ a, r, x, z, nx, nz, inset }], flatsAt(x, z) -> y | null, NA }.
 */
export function planShore(L, H, clearAngles = []) {
  const P = L.PUDDLE;
  const level = P.level;
  const NA = 288;
  const line = [];
  for (let k = 0; k < NA; k++) {
    const a = (k / NA) * Math.PI * 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    let r = 3;
    while (r < 22 && H(P.x + dx * r, P.z + dz * r) < level) r += 0.05;
    let lo = r - 0.05, hi = r;
    for (let it = 0; it < 8; it++) {
      const m = (lo + hi) / 2;
      if (H(P.x + dx * m, P.z + dz * m) < level) lo = m;
      else hi = m;
    }
    line.push({ a, r: lo, x: P.x + dx * lo, z: P.z + dz * lo, nx: dx, nz: dz, inset: 0 });
  }
  // the flats: broad shelves (low frequency), a few spits (narrow peaks), a ragged edge; none at the docks
  const spits = [0.6, 2.05, 3.3, 4.4, 5.6].map((c, i) => ({ c: c + (hash2(i, 3, 731) - 0.5) * 0.4, w: 0.07 + hash2(i, 5, 733) * 0.06, h: 0.9 + hash2(i, 7, 735) * 1.1 }));
  const raw = new Float32Array(NA);
  for (let k = 0; k < NA; k++) {
    const a = line[k].a, ca = Math.cos(a), sa = Math.sin(a);
    let v = smoothstep(0.42, 0.78, vnoise(ca * 1.6 + 5.2, sa * 1.6 - 1.3, 737)) * 1.5;
    for (const sp of spits) {
      let d = Math.abs(a - sp.c) % (Math.PI * 2);
      if (d > Math.PI) d = Math.PI * 2 - d;
      v = Math.max(v, sp.h * Math.exp(-(d * d) / (2 * sp.w * sp.w)));
    }
    v += (vnoise(ca * 7 + 1.1, sa * 7 + 2.3, 739) - 0.5) * 0.35;
    for (const c of clearAngles) {
      let d = Math.abs(a - c.a) % (Math.PI * 2);
      if (d > Math.PI) d = Math.PI * 2 - d;
      v *= smoothstep(c.w, c.w * 1.8, d);
    }
    raw[k] = Math.max(0, v);
  }
  for (let k = 0; k < NA; k++) {
    let sum = 0;
    for (let j = -2; j <= 2; j++) sum += raw[(k + j + NA) % NA];
    const v = sum / 5;
    line[k].inset = v < 0.12 ? 0 : Math.min(v, line[k].r * 0.22);
  }
  const at = (x, z) => {
    let a = Math.atan2(z - P.z, x - P.x);
    if (a < 0) a += Math.PI * 2;
    const f = (a / (Math.PI * 2)) * NA;
    const k0 = Math.floor(f) % NA, k1 = (k0 + 1) % NA, t = f - Math.floor(f);
    const r = line[k0].r * (1 - t) + line[k1].r * t;
    const inset = line[k0].inset * (1 - t) + line[k1].inset * t;
    return { d: Math.hypot(x - P.x, z - P.z), r, inset };
  };
  /** the flats' height at (x, z) (just over the water, rising a little to the bank), or null */
  const flatsAt = (x, z) => {
    const q = at(x, z);
    if (q.inset < 0.05 || q.d < q.r - q.inset || q.d > q.r + 0.1) return null;
    const f = (q.d - (q.r - q.inset)) / Math.max(0.05, q.inset);
    return level + 0.025 + 0.02 * f;
  };
  return { line, flatsAt, at, NA };
}

// ---------------------------------------------------------------------------------------------
// the muddy rim

/**
 * The band of mud and sand from the water to the moss, over the flats: wet dark mud at the water, lighter mud, then
 * pale sand ragged into the moss. Returns { mesh, tris }.
 */
export function buildRim(L, H, shore) {
  const P = L.PUDDLE;
  const level = P.level;
  const { line, NA } = shore;
  const width = [];
  for (let k = 0; k < NA; k++) {
    const p = line[k];
    const slope = (H(p.x + p.nx * 0.8, p.z + p.nz * 0.8) - level) / 0.8;
    const flatK = 1 - smoothstep(0.15, 0.55, slope);
    const n1 = vnoise(Math.cos(p.a) * 3.3 + 1.1, Math.sin(p.a) * 3.3 - 2.0, 711);
    const n2 = hash2(k, 7, 713);
    // mostly a narrow margin of wet mud where the moss comes down to the water; a few little beaches on the flat
    // stretches; wider behind the flats
    const beach = smoothstep(0.62, 0.8, n1) * flatK;
    width.push(0.13 + 0.08 * hash2(k, 9, 723) + 0.7 * beach + 0.25 * smoothstep(0.2, 1, p.inset) + (n2 > 0.86 ? 0.1 : 0));
  }
  // rings: under the water, the flats' edge, half way over the flats, the waterline, then out over the bank
  const rings = [['under', 0], ['edge', 0], ['flat', 0.5], ['wl', 0], ['bank', 0.4], ['bank', 0.75], ['bank', 1]];
  const pos = [], nor = [], col = [], idx = [];
  for (let k = 0; k < NA; k++) {
    const p = line[k];
    const w = width[k];
    const ins = p.inset;
    for (let r = 0; r < rings.length; r++) {
      const [kind, f] = rings[r];
      let d;
      if (kind === 'under') d = -ins - 0.3;
      else if (kind === 'edge') d = -ins + (ins > 0.05 ? (hash2(k, 21, 715) - 0.5) * 0.12 : 0);
      else if (kind === 'flat') d = -ins * 0.5;
      else if (kind === 'wl') d = 0;
      else d = f * w + (r === rings.length - 1 ? (hash2(k, 31, 717) - 0.5) * Math.min(0.22, w * 0.6) + (k % 2 ? 0.04 : -0.04) : 0);
      const x = p.x + p.nx * d, z = p.z + p.nz * d;
      let y;
      if (kind === 'under') y = Math.min(level - 0.05, H(x, z) + 0.005);
      else if (d < 0) y = level + 0.025 + 0.02 * (1 + d / Math.max(0.05, ins)) + 0.005;
      else y = Math.max(H(x, z), level) + 0.03;
      pos.push(x, y, z);
      nor.push(0, 1, 0);
      // wet dark mud at the water and over the flats, lighter mud, then pale sand at the moss (ramp2), in patches
      const n = vnoise(x * 1.7, z * 1.7, 719);
      const n3 = vnoise(x * 4.1 + 2, z * 4.1, 721);
      let light, blend;
      if (kind === 'under' || kind === 'edge') {
        light = -0.24;
        blend = 0;
      } else if (kind === 'flat') {
        light = -0.14 + (n3 - 0.5) * 0.16;
        blend = clamp((n - 0.62) * 1.4);
      } else if (kind === 'wl') {
        light = -0.12 + n * 0.08;
        blend = clamp((n - 0.55) * 1.2);
      } else {
        // (the outer edge an earthy olive sand, not a pale border: the moss starts right after it)
        light = f < 0.5 ? -0.06 + n * 0.1 : -0.06 + n * 0.1;
        blend = f < 0.5 ? clamp(0.15 + (n - 0.5) * 0.7) : clamp(0.45 + (n - 0.5) * 0.7);
      }
      col.push(0.5 + light, blend, 0);
    }
  }
  const R = rings.length;
  for (let k = 0; k < NA; k++) {
    const k2 = (k + 1) % NA;
    for (let r = 0; r < R - 1; r++) {
      const a = k * R + r, b = k * R + r + 1, c = k2 * R + r, d = k2 * R + r + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = makeVaryingMaterial({ ramp: 'twater.mud', ramp2: 'twater.sand', grain: 0.9, mottle: 0.5, mottleScale: 1.8, ditherW: 0.3, ditherNoise: 0.4, speckle: 1.1, outline: 0, sunK: 0.5, skyK: 0.25, snow: 1, wet: 1 });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'water:rim';
  return { mesh, width, tris: idx.length / 3 };
}

// ---------------------------------------------------------------------------------------------
// the surface shader

const VERT = /* glsl */ `
in vec2 aD;
out vec3 vWorld;
out vec2 vD;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vD = aD;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
precision highp float;
precision highp int;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oNormal;
${SHARED_UNIFORMS}
uniform float uRampPool;
uniform float uRampSilt;
uniform float uRampSky;
uniform float uRampShallow;
uniform float uRampNight;
uniform float uRampFoam;
uniform float uRampIce;
uniform float uRampSnow;
uniform vec4 uRampRefl;          // green, stone, wood, red
uniform vec4 uRip[${MAX_RIPS}];   // x, z, start time, size
uniform int uRipCount;
uniform vec4 uFloatA[${MAX_FLOAT}]; // x, z, rx, rz
uniform vec4 uFloatB[${MAX_FLOAT}]; // cos, sin of its turn, strength (0 none), its rings' phase
uniform int uFloatCount;
uniform vec4 uCast[${MAX_CAST}];  // x, z, base radius, height of its top over the water
uniform vec4 uCastB[${MAX_CAST}]; // base height over the water, kind * 2 + taper, lean x, lean z (the top's offset)
uniform int uCastCount;
uniform vec4 uUnder[${MAX_UNDER}]; // x, z, r, how deep (0..1)
uniform int uUnderCount;
uniform float uTanE;             // tan of the camera's elevation
uniform float uNightK;
uniform float uWeatherShift;
uniform float uFreeze;
uniform float uFlakes;
uniform float uRainK;            // rain rings on the water (0..1, storm more)
uniform float uLevel;
${CANOPY_DECL}
in vec3 vWorld;
in vec2 vD;
${SHADER_COMMON}
${CANOPY_FNS}

void main() {
  if (uPass > 0.5) discard;
  ivec2 pix = ivec2(gl_FragCoord.xy) + ivec2(uPixOrigin);
  float bay = bayer4(pix);
  vec2 P = vWorld.xz;
  float t = uTime;
  vec3 N = vec3(0.0, 1.0, 0.0);
  float apx = 1.0 / max(uPPU, 1.0);
  float shore = vD.y;
  // the depth the eye reads: real depth, but shallow next to any shore (the bank, the flats, the pebble, the piers)
  float depth = min(vD.x, 0.03 + shore * 0.42);
  float night = uNightK;
  float season = seasonAt(P);

  // ---- divers under the surface: holes in a checker over them, so what is beneath shows dithered through ----
  for (int i = 0; i < ${MAX_UNDER}; i++) {
    if (i >= uUnderCount) break;
    vec4 u = uUnder[i];
    float d = length(P - u.xy) / max(u.z, 0.05);
    if (d < 1.0 && u.w > 0.01) {
      // just under: half the water's pixels open over it; deeper down fewer (it fades into the water)
      float k = mix(0.5, 0.26, clamp(u.w, 0.0, 1.0)) * (1.0 - smoothstep(0.55, 1.0, d));
      if (bayer4(pix + ivec2(1, 0)) < k) discard;
    }
  }

  // ---- light: soft cast shadows, cloud (and canopy) shadows, lamps ----
  float lit = smoothstep(0.1, 0.9, shadowAt(vWorld, N, N));
  // (the canopy far above: the same dappled leaf shadow as the moss round it, engine/canopy.js)
  float canopy = uCanopy.x > 0.0 ? mix(1.0, canopyLit(vWorld, uSunDir, 2.6), uCanopy.x) : 1.0;
  lit *= canopy;
  float cmask = smoothstep(0.52, 0.62, iFbm(P * uCloudScale + uCloudOffset)) * step(0.3, uCloudShadow);
  float shade = (1.0 - lit * (1.0 - cmask)) * step(0.02, uSunAmt);
  // the shade's soft edge in three dithered levels, like the land's
  shade = floor(shade * 2.0 + bayer4(pix + ivec2(1, 2)) * 0.999) * 0.5;
  float sun = max(uSunDir.y, 0.0) * (1.0 - shade) * uSunAmt;
  vec3 lampC;
  float lampQ = lampsAt(vWorld, N, pix, lampC, 1.0, 1.0);

  // ---- tone: open water at x.75 (the base tone with a 25 % lattice of darker dots); the deep middle a little
  // darker, shade a tone down, the grey weathers whole tones down, a soft darker checker at the bank ----
  float shoreK = 1.0 - smoothstep(1.5 * apx, 3.5 * apx, shore);
  float deepK = smoothstep(0.5, 1.05, depth) * 0.5;
  float sweep = 0.02 + 0.96 * iNoise2(P * 0.09 + 5.3);
  float tv = 4.75 - deepK * 0.5 - shade * (1.0 - night) - shoreK * 0.25 - floor(uWeatherShift + sweep);
  tv = clamp(tv, 0.0, 7.0);
  float base = floor(tv);
  float fq = floor(fract(tv) * 4.0 + 0.5) / 4.0;
  float tone = min(base + step(bay, fq - 0.01), 7.0);
  float hiTone = min(base + step(0.01, fq), 7.0);
  bool dotPix = tone < hiTone - 0.5;

  // ---- wind: cat's paws drifting downwind (ruffled patches with more glints and a busier lattice), calm in the lee
  // right under the bank ----
  vec2 wd = normalize(uWind.xy + vec2(1e-4, 0.0));
  float ws = clamp(uWind.z, 0.0, 1.5);
  vec2 wp = P - wd * t * (0.3 + 0.9 * ws);
  float gust = iNoise(vec3(wp * 0.2, t * 0.04)) * 0.6 + iNoise(vec3(wp * 0.5 + 3.0, t * 0.08)) * 0.4;
  float ruffle = smoothstep(0.6 - ws * 0.14, 0.64 - ws * 0.14, gust) * smoothstep(0.3, 0.9, shore);

  // ---- silt: slow tea-brown clouds of stirred mud turning in the water (2-5 m), a narrow dithered seam at their edge
  vec2 sw = vec2(sin(t * 0.04 + P.y * 0.25), cos(t * 0.035 + P.x * 0.25)) * 0.7;
  float siltN = iNoise(vec3((P + sw) * 0.45 + vec2(t * 0.018, -t * 0.012), t * 0.025)) * 0.6 + iNoise(vec3((P - sw) * 1.3, t * 0.05 + 3.0)) * 0.4;
  float siltQ = siltN + (bayer4(pix + ivec2(2, 1)) - 0.5) * 0.08 + (1.0 - smoothstep(0.1, 0.5, depth)) * 0.1;
  // (the stirred mud hangs in the shallower water near the banks and the flats; the deep middle stays teal)
  float siltT = 0.6 + 0.25 * smoothstep(0.25, 0.7, depth);
  bool silt = siltQ > siltT;
  bool siltCore = siltQ > siltT + 0.08;

  // ---- the sky in the water (the canopy's light far above): drifting patches where the dots catch it, and short
  // screen-horizontal dashes on the dot rows ----
  float skyN = iNoise(vec3(float(pix.x) * 0.045 + t * 0.06, float(pix.y) * 0.13 - t * 0.02, t * 0.035));
  vec2 dp = vec2(pix);
  float driftN = iNoise(vec3(dp.x * 0.05 - t * 0.03 + 17.3, dp.y * 0.14 + t * 0.01 + 5.1, t * 0.014 + 2.7)) * 0.3
               + iNoise(vec3(dp.x * 0.09 + dp.y * 0.025 + t * 0.05 + 3.9, dp.y * 0.24 - dp.x * 0.012 - t * 0.02 + 8.2, t * 0.03 + 6.1)) * 0.4
               + iNoise(vec3(dp.x * 0.16 - dp.y * 0.03 + t * 0.07 + 9.1, dp.y * 0.4 + dp.x * 0.02 + 1.3, t * 0.04 + 4.4)) * 0.3;
  float driftQ = driftN + (bayer4(pix + ivec2(2, 1)) - 0.5) * 0.04;
  bool drift = driftQ > 0.58 - ruffle * 0.05;
  float driftCore = step(0.64 - ruffle * 0.05, driftQ);
  float skyPatch = max(step(0.6, skyN), driftCore);
  float dash = 0.0;
  if ((pix.y & 1) == 1) {
    float rowH = iHash(vec2(float(pix.y), 3.7));
    float xs = float(pix.x) + floor(rowH * 37.0);
    float cell = floor(xs / 8.0);
    float on = step(iHash(vec2(cell, float(pix.y)) + floor(t * 0.13 + rowH * 5.0) * 0.137), 0.26 + 0.24 * ruffle);
    float len = 2.0 + floor(iHash(vec2(cell + 0.5, float(pix.y))) * 2.99);
    dash = on * step(mod(xs, 8.0), len - 1.0);
  }
  float sky = max(dotPix ? skyPatch : 0.0, dash * step(0.5 - 0.1 * ruffle, skyN));
  // sun glints: single pale pixels winking where the light catches a ripple (more on the ruffled patches)
  float glint = step(0.9994 - 0.0012 * ruffle, iHash(vec2(pix) * 0.913 + floor(t * 2.3 + iHash(vec2(pix)) * 7.0) * 1.37)) * step(0.15, sun) * step(0.3, shore);

  // ---- the shallows: a few centimetres over the bed, its sandy mud shows through (dithered into the teal) ----
  float shal = 1.0 - smoothstep(0.03, 0.2, depth);
  bool bed = shal + (bayer4(pix + ivec2(3, 1)) - 0.5) * 0.55 > 0.5;
  float wetLine = step(shore, max(1.1 * apx, 0.03));

  // ---- marks (a tone up): ripples, the rings round floating and swimming things, lapping lines round everything
  // that stands in the water (and along the bank), rain rings ----
  float mark = 0.0;
  float crest = 0.0; // the brightest marks (a ring's first crest, a raindrop's crown)
  float ring = 0.0;  // darker: the contact line round something floating
  for (int i = 0; i < ${MAX_RIPS}; i++) {
    if (i >= uRipCount) break;
    vec4 rp = uRip[i];
    float age = t - rp.z;
    float sz = rp.w;
    float life = 2.6 + 1.6 * sz;
    if (age < 0.0 || age > life) continue;
    float d = length(P - rp.xy);
    float fw = max(fwidth(d), 1e-4);
    float fade = 1.0 - age / life;
    float spd = 0.22 + 0.22 * sz;
    for (int j = 0; j < 3; j++) {
      float rr = 0.06 + (age - float(j) * (0.32 + 0.12 * sz)) * spd;
      if (rr < 0.04) continue;
      float wob = (iNoise2(vec2(atan(P.y - rp.y, P.x - rp.x) * 2.0, rp.x + float(j))) - 0.5) * 0.04 * (1.0 + sz);
      float on = step(abs(d - rr - wob), 0.6 * fw + 0.002) * step(bay, fade * 1.35 - float(j) * 0.28);
      mark = max(mark, on);
      if (j == 0) crest = max(crest, on * step(0.6, fade));
    }
    // the first instant: a pale splash disc where it went in
    crest = max(crest, step(d, 0.07 * sz + apx) * step(age, 0.18));
  }
  for (int i = 0; i < ${MAX_FLOAT}; i++) {
    if (i >= uFloatCount) break;
    vec4 a = uFloatA[i];
    vec4 b = uFloatB[i];
    if (b.z < 0.01) continue;
    vec2 dv = P - a.xy;
    vec2 q = vec2(dot(dv, vec2(b.x, -b.y)), dot(dv, vec2(b.y, b.x)));
    float e = length(q / a.zw);
    float d = (e - 1.0) * min(a.z, a.w);
    if (d > 1.4) continue;
    float fw = max(fwidth(d), 1e-4);
    ring = max(ring, step(abs(d - 0.5 * apx), 0.85 * apx) * b.z);
    // two slow rings drifting out and fading
    for (int j = 0; j < 2; j++) {
      float ph = fract(t * 0.28 + b.w + float(j) * 0.5);
      float rr = 0.08 + ph * 1.1;
      mark = max(mark, step(abs(d - rr), 0.55 * fw + 0.002) * step(bay, (1.0 - ph) * 1.2 * b.z) * step(0.35, iNoise2(P * 2.1 + t * 0.15)));
    }
  }
  // lapping: thin lines drifting out from every shore (round the pebble, the piers, along the bank), broken up
  {
    float lapR = shore * 2.4 - t * 0.32;
    float lapL = abs(fract(lapR) - 0.5) / 2.4;
    float fw = max(fwidth(shore), 1e-4);
    float near = 1.0 - smoothstep(0.2, 0.75, shore);
    mark = max(mark, step(lapL, 0.6 * fw + 0.002) * near * step(2.5 * apx, shore) * step(0.58, iNoise2(P * 1.4 + vec2(t * 0.08, 0.0))) * step(bay, near * 1.1));
  }
  // rain: rings opening where the big drops land (a crown at the first instant), one or two per cell a beat
  if (uRainK > 0.01) {
    for (int k = 0; k < 2; k++) {
      vec2 g = P * 0.62 + float(k) * vec2(0.37, 0.61);
      vec2 cell = floor(g);
      vec2 loc = fract(g) - 0.5;
      float sd = iHash(cell + float(k) * 7.1);
      float tt = fract(t * (0.55 + 0.3 * iHash(cell + 2.0)) + sd * 3.0);
      vec2 c = (vec2(iHash(cell + 5.0 + floor(t * 0.4)), iHash(cell + 8.0 + floor(t * 0.4))) - 0.5) * 0.5;
      float rr = length(loc - c) / 0.62;
      float rad = 0.05 + tt * 0.55;
      float on = step(sd, uRainK * 0.75) * smoothstep(5.0, 9.0, uPPU);
      float fw = 0.55 * fwidth(rr) + 0.002;
      mark = max(mark, step(abs(rr - rad), fw) * step(tt, 0.7) * step(bay, 1.2 - tt * 1.4) * on);
      mark = max(mark, step(abs(rr - rad * 0.55), fw) * step(0.12, tt) * step(tt, 0.45) * step(bay, 0.6) * on);
      crest = max(crest, step(rr, 0.06 + apx) * step(tt, 0.06) * on);
    }
  }
  // snowflakes landing and melting: single pale pixels, gone in a blink
  if (uFlakes > 0.01) mark = max(mark, step(1.0 - uFlakes * 0.006, iHash(vec2(pix) * 0.37 + floor(t * 5.0) * 1.31)));

  // ---- reflections: what stands on the far shore (grass blades, stems, the pebble, the piers), mirrored in the water.
  // A water point shows the reflection of whatever stands on its reflected view ray: from it away from the camera,
  // rising at the camera's elevation. Dark and dithered, broken into short rows by the ripples, fading towards the
  // reflected tops ----
  vec2 F = normalize(uCamDir.xz + vec2(1e-5, 0.0));
  vec2 Fp = vec2(-F.y, F.x);
  float refl = 0.0;
  float reflKind = 0.0;
  float row = floor(float(pix.y) * 0.5);
  float wobRow = (iHash(vec2(row, floor(t * 0.9 + iHash(vec2(row, 1.3)) * 4.0))) - 0.5) * (0.06 + 0.1 * ruffle) + sin(P.x * 3.1 + t * 1.3 + row * 0.7) * 0.025;
  for (int i = 0; i < ${MAX_CAST}; i++) {
    if (i >= uCastCount) break;
    vec4 c = uCast[i];
    vec4 b = uCastB[i];
    vec2 dv = c.xy - P;
    float along = dot(dv, F);
    float lat0 = dot(dv, Fp);
    float R = abs(c.z) + length(b.zw);
    if (along < -R || abs(lat0) > R + 0.3 || (along - R) * uTanE > c.w + 0.2) continue;
    float kind = floor(b.y * 0.5);
    float taper = b.y - kind * 2.0;
    float span = max(c.w - b.x, 0.05);
    float lf = dot(b.zw, F), lp = dot(b.zw, Fp);
    // the reflected ray from here rises away from the camera; where does it meet the object's near side? (a few
    // steps: guess a height, take the object's radius there, step to its near side, again)
    float d = max(along - abs(c.z), 0.0);
    float u = 0.0, rr = 0.0, l = 0.0;
    bool under = false;
    for (int it = 0; it < 3; it++) {
      u = clamp((d * uTanE - b.x) / span, 0.0, 1.0);
      // a stem or blade tapers; a round thing (radius given negative) is a dome sitting in the water (taper under
      // 0.5: the pebble) or a blob sitting on something (a toad, a mouse, a cap)
      rr = c.z > 0.0 ? c.z * mix(1.0, taper, u)
         : taper < 0.5 ? -c.z * pow(max(1.0 - u * u * u, 0.0), 0.45)
         : -c.z * pow(sin(3.1416 * clamp(0.1 + 0.9 * u, 0.0, 1.0)), 0.6);
      l = lat0 + lp * u;
      float q = rr * rr - l * l;
      if (q <= 0.0) break;
      float dd = along + lf * u - sqrt(q);
      // (this water point lies under the thing itself, or behind it: nothing to see here)
      under = dd < -0.02;
      d = max(dd, 0.0);
    }
    if (under) continue;
    float uu = (d * uTanE - b.x) / span;
    l += wobRow * (0.4 + uu);
    if (uu >= 0.0 && uu <= 1.0 && abs(l) < rr + 0.3 * apx) {
      // soft: solid near the waterline, thinning out in a dither towards the reflected top, every few rows broken
      float k = 1.0 - smoothstep(0.45, 1.0, uu) * 0.8;
      k *= step(0.18, iHash(vec2(row, floor(t * 0.7) + float(i))));
      if (bayer4(pix + ivec2(2, 3)) < k) {
        refl = max(refl, 1.0 - uu);
        reflKind = kind;
      }
    }
  }

  // ---- colour (day) ----
  vec3 col = (silt && !dotPix) || (siltCore && dotPix) ? pal(uRampSilt, tone, season) : pal(uRampPool, tone, season);
  if (bed) {
    float bt = clamp(4.0 + shal * 1.2 - shade * (1.0 - night) + (bay - 0.5) * 0.7 - floor(uWeatherShift + sweep), 0.0, 7.0);
    col = pal(uRampShallow, floor(bt), season);
  }
  if (sky > 0.5 && !bed) col = pal(uRampSky, hiTone, season);
  if (drift && dotPix && !bed && !silt) col = pal(uRampSky, max(hiTone - 1.0, 0.0), season);
  if (refl > 0.0) {
    float rk = reflKind < 0.5 ? uRampRefl.x : reflKind < 1.5 ? uRampRefl.y : reflKind < 2.5 ? uRampRefl.z : uRampRefl.w;
    col = pal(rk, clamp(tone + (sky > 0.5 ? 1.0 : 0.0) + step(refl, 0.45) * step(bay, 0.5), 0.0, 7.0), season);
  }
  if (wetLine > 0.5) col = pal(uRampShallow, max(tone - 1.5, 0.0), season);
  float markT = min(hiTone + 1.0, 7.0);
  if (mark > 0.5) col = refl > 0.0 ? pal(uRampPool, hiTone, season) : pal(bed ? uRampShallow : uRampSky, markT, season);
  if (ring > 0.5) col = pal(uRampPool, max(tone - 1.5, 0.0), season);
  if (crest > 0.5 || (glint > 0.5 && refl <= 0.0)) {
    float ft = clamp(1.0 + sun * 1.6 + (iHash(vec2(pix) + 0.3) - 0.5) * 0.9, 0.0, 3.0);
    col = pal(uRampFoam, floor(ft), season);
  }

  // ---- thin ice round the rim (winter): from the bank out about a metre, cracked, snow dusted on it ----
  float frozen = 0.0;
  if (uFreeze > 0.001) {
    float reach = uFreeze * (0.5 + 1.1 * iFbm(P * 0.35 + 4.0));
    float iceD = shore - reach;
    if (iceD < 0.0) {
      frozen = 1.0;
      vec2 g = P * 0.9;
      vec2 i0 = floor(g);
      float d1 = 9.0, d2 = 9.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 c = i0 + vec2(x, y);
        vec2 o = c + vec2(iHash(c + 1.3), iHash(c + 7.9)) * 0.85 + 0.075;
        float dd = length(g - o);
        if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) { d2 = dd; }
      }
      float cedge = (d2 - d1) / 0.9;
      float crack = step(cedge, max(0.01, 0.75 * fwidth(cedge))) * step(0.5, iNoise2(P * 1.3 + 2.0));
      float il = 2.4 + (iFbm(P * 0.8) - 0.5) * 0.9 - shade * 0.8 + step(0.8, iNoise(vec3(float(pix.x + pix.y) * 0.04, float(pix.x - pix.y) * 0.4, 1.0))) * 0.75;
      float itone = clamp(floor(il) + step(bay, floor(fract(il) * 4.0 + 0.5) / 4.0 - 0.01) - crack, 0.0, 5.0);
      col = pal(uRampIce, itone, season);
      float sn = iFbm(P * 0.7 + 9.0) + (iHash(vec2(pix)) - 0.5) * 0.06;
      if (uSnow > 0.05 && sn > 0.6 - uSnow * 0.1 && crack < 0.5) col = pal(uRampSnow, floor(clamp(3.2 - shade * 1.4 + (bay - 0.5) * 0.9, 0.0, 4.0)), season);
      if (iceD > -0.04 - fwidth(shore)) col = pal(uRampIce, 4.0, season);
    }
  }

  // ---- light colour ----
  float litMask = step(0.15, sun / max(uSunAmt, 1e-3)) * step(0.02, uSunAmt);
  vec3 tint = mix(uShadeTint, uSunTint, litMask);
  vec3 lampK = lampC * lampQ;
  col *= tint + lampK * 0.9;
  col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), uWeatherGrey * 0.45 * (1.0 - frozen));

  // ---- night: a flat dark slate sheet (the night canopy in the water); its ripples a few darker dashes, the marks a
  // step up, reflections a step down, a lamp lifts a small warm pool of rings ----
  if (night > 0.001) {
    float nt = 2.0 - step(0.5, dash) * step(0.5, 1.0 - sky) - shoreK * step(bay, 0.5) - step(0.001, refl) * step(bayer4(pix + 1), 0.75);
    nt += (mark > 0.5 ? 1.0 : 0.0) + (crest > 0.5 ? 1.0 : 0.0);
    nt = clamp(nt + floor(lampQ * 1.6 + bayer4(pix + 3) * 0.5), 0.0, 4.0);
    vec3 nc = pal(uRampNight, nt, season) * (tint + lampK * 2.6);
    if (ring > 0.5) nc *= 0.8;
    col = mix(col, nc, night * (1.0 - frozen * 0.5));
  }

  vec3 vn = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  oColor = vec4(col, 0.0);
  oNormal = vec4(vn * 0.5 + 0.5, -1.0);
}
`;

export function makePuddleMaterial(level) {
  const v4 = (n) => Array.from({ length: n }, () => new THREE.Vector4(0, 0, -99, 0));
  const own = {
    uRampPool: { value: ramp('twater.pool') },
    uRampSilt: { value: ramp('twater.silt') },
    uRampSky: { value: ramp('twater.sky') },
    uRampShallow: { value: ramp('twater.shallow') },
    uRampNight: { value: ramp('twater.night') },
    uRampFoam: { value: ramp('twater.foam') },
    uRampIce: { value: ramp('twater.ice') },
    uRampSnow: { value: ramp('snow') },
    uRampRefl: { value: new THREE.Vector4(ramp('twater.reflGreen'), ramp('twater.reflStone'), ramp('twater.reflWood'), ramp('twater.reflRed')) },
    uRip: { value: v4(MAX_RIPS) },
    uRipCount: { value: 0 },
    uFloatA: { value: v4(MAX_FLOAT) },
    uFloatB: { value: v4(MAX_FLOAT) },
    uFloatCount: { value: 0 },
    uCast: { value: v4(MAX_CAST) },
    uCastB: { value: v4(MAX_CAST) },
    uCastCount: { value: 0 },
    uUnder: { value: v4(MAX_UNDER) },
    uUnderCount: { value: 0 },
    uTanE: { value: Math.tan((30 * Math.PI) / 180) },
    uNightK: { value: 0 },
    uWeatherShift: { value: 0 },
    uFreeze: { value: 0 },
    uFlakes: { value: 0 },
    uRainK: { value: 0 },
    uLevel: { value: level },
  };
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { ...U, ...own },
  });
  m.name = 'water:puddle';
  return m;
}

