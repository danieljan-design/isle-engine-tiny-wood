import * as THREE from 'three';
import { U, makeVaryingMaterial } from '../../engine/material.js';
import { defineRamp, hexToLinear } from '../../engine/palette.js';
import { LAYER_SHADOW } from '../../engine/core.js';

// The lowlands' own materials and the low mist (lowlands.js; docs/tinywood/lowlands.md). The dark kit (dark-kit.js)
// does the bones, blood, webs and cocoons. This file adds what the kit has not got: the giant fallen leaves' browns,
// the glowing caps' sickly green (the only green light left in the wood), the glow-worms' beads, the black pool, and
// a mist that lies low in the hollows (a dithered veil, drawn in one mesh per area, nothing moves on the CPU).

let mats = null;
export function lowMats() {
  if (mats) return mats;
  // dead leaves: dull brown, rust, near black, a dry ochre. Dark and cool to light and warm, as every ramp here.
  defineRamp('tlow.leafBrown', ['#22160c', '#33210f', '#473013', '#5c3f18', '#724f1e', '#896026', '#9f7230', '#b2843c']);
  defineRamp('tlow.leafRust', ['#26110a', '#3a1a0c', '#51240e', '#6a2f11', '#843b15', '#9c481a', '#b15621']);
  defineRamp('tlow.leafDark', ['#18100b', '#24180f', '#322114', '#412b1a', '#513620', '#614127']);
  defineRamp('tlow.leafPale', ['#2c2416', '#41351f', '#584829', '#705c34', '#887040', '#9e844d', '#b2975b', '#c2a86a']);
  // the glowing caps: a sick green, the gills brighter; the stems a pale grey
  // (Dec 7: darker and greyer on top, so a cap reads as a dead thing lit from under, not as a lit green lollipop)
  defineRamp('tlow.cap', ['#11140f', '#181d14', '#20271a', '#29321f', '#333d25', '#3e4a2b', '#4a5732']);
  defineRamp('tlow.gill', ['#33481a', '#466222', '#5c7f2b', '#769e36', '#93bb46', '#b0d25c']);
  defineRamp('tlow.stem', ['#22231d', '#303128', '#403f34', '#514f42', '#636050', '#76725f']);
  // the black pool: almost no light in it
  defineRamp('tlow.black', ['#040607', '#080b0d', '#0d1114', '#13181c', '#1a2126', '#232c32']);
  // (dress2, Dec 7) the egg sacs: a waxy, sickly amber-olive skin, never the bone's grey-white; the brood dark in it
  defineRamp('tlow.sac', ['#1c1608', '#2c2410', '#3f3517', '#55481d', '#6c5b24', '#84702e', '#9a8438', '#ab9446']);
  // a pale scum on the black pool's edge and the husks' cast skins: a dead, chalky yellow-grey
  // (dress2, Dec 7, for the look fixer) the hollow's own floor: moss gone green-black under her rot
  defineRamp('tlow.mossBlack', ['#050805', '#080d07', '#0c1309', '#10190c', '#152010', '#1a2814', '#203019']);
  defineRamp('tlow.husk', ['#2c2a22', '#3f3c31', '#555142', '#6d6854', '#868069', '#9e977d', '#b4ad92', '#c6bfa3']);
  const P = (o) => makeVaryingMaterial(o);
  mats = {
    leaf: P({ splat: ['tlow.leafBrown', 'tlow.leafRust', 'tlow.leafDark', 'tlow.leafPale'], ramp: 'tlow.leafBrown', grain: 0.4, mottle: 0.35, mottleScale: 1.6, wrap: 0.2, sunK: 0.55, skyK: 0.26, outline: 0.8, doubleSide: true, snow: 0.6 }),
    stem: P({ ramp: 'tlow.stem', grain: 0.35, mottle: 0.2, mottleScale: 3, sunK: 0.45, skyK: 0.22, outline: 0.85, lift: 0.04 }),
    cap: P({ splat: ['tlow.cap', 'tlow.gill'], ramp: 'tlow.cap', grain: 0.3, mottle: 0.4, mottleScale: 3, sunK: 0.3, skyK: 0.2, outline: 0.7, shadowRecv: 0.3, snow: 0, emissive: [0.05, 0.13, 0.03], emissiveDay: 0.02, emissiveNight: 0.3, glow: 0.2, lift: -0.06 }),
    // the gills under the caps and their rims: the glow itself, dim and sickly (one more draw for the whole hollow)
    // (dress2: brighter at night, so the rim of caps reads as her light at the wide view)
    gills: P({ ramp: 'tlow.gill', grain: 0.2, mottle: 0.3, mottleScale: 5, sunK: 0.2, skyK: 0.2, outline: 0, speckle: 0, snow: 0, wet: 0, shadowRecv: 0, emissive: [0.2, 0.46, 0.1], emissiveDay: 0.14, emissiveNight: 1.15, glow: 0.65, lift: 0.14 }),
    sac: P({ ramp: 'tlow.sac', ramp2: 'tdark.blood', grain: 0.35, mottle: 0.45, mottleScale: 4, wrap: 0.3, sunK: 0.5, skyK: 0.26, outline: 0.9, wet: 0.6 }),
    husk: P({ ramp: 'tlow.husk', ramp2: 'tlow.black', grain: 0.45, mottle: 0.4, mottleScale: 5, wrap: 0.1, sunK: 0.55, skyK: 0.28, outline: 0.9 }),
    bead: P({ ramp: 'tlow.gill', grain: 0.1, sunK: 0.2, skyK: 0.2, outline: 0, speckle: 0, snow: 0, wet: 0, shadowRecv: 0, emissive: [0.22, 0.55, 0.16], emissiveDay: 0.3, emissiveNight: 0.7, glow: 0.3, lift: 0.2 }),
    // (dress2) laid a hair over Glowcap Hollow's ground and the cave's floor (ramp2: the black of her pools)
    mossFloor: P({ ramp: 'tlow.mossBlack', ramp2: 'tlow.black', grain: 0.45, mottle: 0.5, mottleScale: 1.8, sunK: 0.4, skyK: 0.3, outline: 0, speckle: 0, snow: 0, tlowFloor: 1 }),
    water: P({ ramp: 'tlow.black', grain: 0.2, mottle: 0.2, mottleScale: 2, sunK: 0.15, skyK: 0.45, outline: 0.3, speckle: 0, snow: 0, wet: 1, lift: -0.05 }),
  };
  // (under her blood and ash decals: they pull -2, this -1)
  mats.mossFloor.polygonOffset = true;
  mats.mossFloor.polygonOffsetFactor = -1;
  mats.mossFloor.polygonOffsetUnits = -1;
  return mats;
}

/** a Mesh from a lowlands-geo Geo (or a BufferGeometry) */
export function geoMesh(g, mat, name, cast = false) {
  const geo = g.isBufferGeometry ? g : g.build();
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  if (cast) m.layers.enable(LAYER_SHADOW);
  return m;
}

// ---- the low mist ------------------------------------------------------------------------------------------------

const MIST_VERT = /* glsl */ `
in float aF;
out vec3 vW;
out float vF;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vF = aF;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const MIST_FRAG = /* glsl */ `
precision highp float;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oNormal;
in vec3 vW;
in float vF;
uniform float uPass;
uniform float uTime;
uniform vec2 uPixOrigin;
uniform vec3 uSunTint;
uniform vec3 uShadeTint;
uniform float uSkyAmt;
uniform float uNight;
uniform vec3 uCol;
uniform vec3 uColNight;
uniform float uAmt;
const int BAYER[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
float bayer4(ivec2 p) { return (float(BAYER[(p.y & 3) * 4 + (p.x & 3)]) + 0.5) / 16.0; }
float h2(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  if (uPass > 0.5) discard;
  ivec2 pix = ivec2(gl_FragCoord.xy) + ivec2(uPixOrigin);
  // two layers of slow drifting cloud: banks and wisps
  vec2 p = vW.xz;
  float a = n2(p * 0.09 + vec2(uTime * 0.018, uTime * 0.007));
  float b = n2(p * 0.27 - vec2(uTime * 0.03, -uTime * 0.02) + 9.0);
  float k = smoothstep(0.42, 0.9, a * 0.75 + b * 0.4);
  float cov = uAmt * mix(0.4, 1.0, uNight) * vF * k;
  // half ordered, half hashed: the veil grains like mist, never a checkerboard
  float th = mix(bayer4(pix), h2(vec2(pix) * 0.37), 0.6);
  if (cov <= th * 0.98 + 0.01) discard;
  vec3 tint = mix(uShadeTint, uSunTint, 0.3);
  vec3 c = mix(uCol * tint * (0.6 + 0.4 * uSkyAmt), uColNight, uNight);
  c *= 0.85 + 0.3 * b;
  oColor = vec4(c, 0.0);
  oNormal = vec4(0.5, 0.5, 1.0, 0.0);
}
`;

/**
 * A low mist over the ground: a grid draped `lift` metres over H, covering [x0, x1] x [z0, z1] at `step` metres,
 * as thick as fade(x, z) (0..1; 0 leaves the cell out). o: col (day, sRGB hex), night (hex), amount (0..1).
 */
export function mistMesh(name, H, { x0, x1, z0, z1, step = 1.6, lift = 0.45, fade, col = '#9aa7a4', night = '#2c3a40', amount = 0.42 }) {
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const pos = [], f = [], idx = [];
  const id = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
  const F = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) F[j * (nx + 1) + i] = Math.max(0, Math.min(1, fade(x0 + i * step, z0 + j * step)));
  const vid = (i, j) => {
    const k = j * (nx + 1) + i;
    if (id[k] < 0) {
      const x = x0 + i * step, z = z0 + j * step;
      id[k] = pos.length / 3;
      pos.push(x, H(x, z) + lift, z);
      f.push(F[k]);
    }
    return id[k];
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * (nx + 1) + i;
    if (F[k] + F[k + 1] + F[k + nx + 1] + F[k + nx + 2] <= 0) continue;
    const a = vid(i, j), b = vid(i + 1, j), c = vid(i, j + 1), d = vid(i + 1, j + 1);
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(f, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: MIST_VERT,
    fragmentShader: MIST_FRAG,
    side: THREE.DoubleSide,
    uniforms: {
      uPass: U.uPass, uTime: U.uTime, uPixOrigin: U.uPixOrigin, uSunTint: U.uSunTint, uShadeTint: U.uShadeTint, uSkyAmt: U.uSkyAmt, uNight: U.uNight,
      uCol: { value: new THREE.Vector3(...hexToLinear(col)) }, uColNight: { value: new THREE.Vector3(...hexToLinear(night)) }, uAmt: { value: amount },
    },
  });
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  return m;
}
