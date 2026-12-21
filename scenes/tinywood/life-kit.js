import * as THREE from 'three';
import { makeMaterial, makeVaryingMaterial, U } from '../../engine/material.js';
import { defineRamp, hexToLinear, ramp as rampIndex, rampTones } from '../../engine/palette.js';
import { CANOPY_U, canopyLit, canopyHole, canopyQ, canopyBeamAt } from '../../engine/canopy.js';
import {
  PartSet, RigDef, Pose, Dots, PoolShadows, Conditions as HomeConditions, prim as homePrim,
  TAU, clamp, lerp, smooth, angDiff, turnTo, headingTo, wob,
} from '../homestead/life-kit.js';

// Tiny Wood's small-life kit (life-*.js). Built on the island's life kit (scenes/homestead/life-kit.js, read only):
// its instanced part sets (PartSet), the tiny bone rig (RigDef, Pose), pixel dots and ground pools. What is Tiny
// Wood's own lives here: the ramps (tinywood.life.*), a part bank with two groups (`cast` throws shadow-map shadows,
// `flat` does not), insect primitives (leg segments, wing plates, double-faced butterfly wings, rings), a helper that
// builds jointed insect legs, the shell glints (a moving highlight placed where the sun's half-vector meets the shell),
// the hour, weather and season gates for insects, and the heroes (mouse, frog, bee) as the bugs see them.

export { PartSet, RigDef, Pose, Dots, PoolShadows, TAU, clamp, lerp, smooth, angDiff, turnTo, headingTo, wob, U, CANOPY_U, canopyLit, canopyHole, canopyQ, canopyBeamAt };
export const lin = (hex) => hexToLinear(hex);
export const RAMP = (n) => `tinywood.life.${n}`;

// ---------------------------------------------------------------------------------------------
// ramps (dark and cool to light and warm). Shells keep a wide range so the dither carries their sheen.

let rampsDone = false;
export function defineTinyLifeRamps() {
  if (rampsDone) return;
  rampsDone = true;
  const R = (n, t) => defineRamp(RAMP(n), t);
  // the beetles: a muted green-bronze, blue-green in the shade, a warm bronze where the sun lands
  R('beetle', ['#0b1018', '#0f1a24', '#13262c', '#183630', '#1f4632', '#2c5634', '#4a6a38', '#94884a']);
  // a shell's sheen: the broad bronze-gold lobe of the sun's reflection round the glint (beetles, the bluebottle)
  R('sheen', ['#3e4a2a', '#66682e', '#94843c', '#b89e50', '#d2b466']);
  R('beetleDark', ['#0e1012', '#15181a', '#1d2122', '#272b2a', '#333633', '#41423c']);
  // a shell's glint: pale warm light (always near its top tones)
  R('glint', ['#8a8a5e', '#b4b07a', '#d6cf9c', '#ece4bc']);
  // the ladybirds, dark (fixer C): carrion beetles now, near black with a dull dried-blood sheen (the ramp keeps its
  // old name; was a lacquer red with cream cheeks)
  R('ladyRed', ['#08070a', '#0e0a0c', '#150d0e', '#1c100f', '#241311', '#2e1613', '#3a1a15']);
  R('ink', ['#0f0e12', '#16151a', '#1e1d22', '#28262b', '#343136', '#423e42']);
  R('cream', ['#5e574a', '#8a826e', '#b2a98e', '#d2caae', '#e6e0c8']);
  // the bluebottle: metallic blue-green abdomen, grey thorax, dark red eyes
  R('flyBlue', ['#0a121e', '#0f1c30', '#142a44', '#183c56', '#1e5262', '#28686c', '#3e8274', '#5e9c84']);
  R('flyGrey', ['#16171b', '#202227', '#2c2e33', '#3a3c40', '#4b4c4e', '#5f5f5e']);
  R('flyEye', ['#260c0c', '#42140f', '#621e14', '#84301c', '#a04628', '#b4603a']);
  // membrane wings: a pale smoky glass, and the paler blur of a beating wing
  R('wing', ['#4c5862', '#687680', '#87949c', '#a7b2b6', '#c4ccca', '#d8dedb']);
  R('blur', ['#7c8890', '#98a4aa', '#b2bcbe', '#c8d0ce', '#d8dedb', '#e4e8e4']);
  // butterflies: a brimstone (soft lemon) and a peacock (rust red with eye spots)
  R('brimstone', ['#4a4c20', '#6c6e2a', '#8e8e38', '#aeaa48', '#c4be5a', '#d2cc72', '#ded68e']);
  R('peacock', ['#2c0e10', '#481412', '#681c16', '#86281c', '#9c3622', '#ae482c', '#bc5e3a']);
  R('eyeRing', ['#6a5a32', '#968044', '#bea454', '#d8c070', '#e8d690']);
  R('eyeBlue', ['#1c2440', '#283660', '#36507e', '#4a6c98', '#6488ae']);
  R('bfBody', ['#18140f', '#251f18', '#342b22', '#453a2e', '#574a3c', '#6b5c4b']);
  // the dragonfly: a blue abdomen with dark rings, an olive-green thorax, blue-green eyes
  R('dfBlue', ['#0e1a2a', '#142a40', '#1c3e58', '#265470', '#326c88', '#4886a0', '#64a0b4']);
  R('dfGreen', ['#182014', '#24301a', '#344422', '#46582c', '#5c6e38', '#748646']);
  // water striders: dark brown-grey with a paler belly line
  R('strider', ['#121010', '#1b1816', '#25211d', '#302a24', '#3c352d', '#4a4237', '#5a5144']);
  R('striderPale', ['#3c3a34', '#55524a', '#706c60', '#8c8676', '#a6a08e']);
  // worms: pink-brown with an orange saddle
  R('worm', ['#3a1a1c', '#572626', '#743630', '#8e4a3e', '#a65e4e', '#ba7462', '#cc8c78', '#daa492']);
  R('wormSaddle', ['#4c1c1a', '#6c2a24', '#8a3c2e', '#a4503a', '#ba6648', '#cc7e5a']);
  // moths: buff and soft brown
  R('moth', ['#3a3328', '#544a3a', '#6e624e', '#8a7d64', '#a6997e', '#bfb398', '#d4cab0']);
  R('mothDark', ['#1e1a16', '#2c2620', '#3a332b', '#4a4136', '#5a5042']);
  // the puddle's dimples and rings (flagged as water)
  R('dimple', ['#1c3633', '#21403c', '#274a45']);
  R('ripple', ['#33464a', '#40545a', '#4e6268', '#5c7076']); // (fixer C) the striders' foot rings, muted (was a pale cyan, up to #b4c8bc)
  // soil at a worm's hole, its casts
  R('soil', ['#1a1210', '#261a14', '#33241a', '#433022', '#563e2c', '#6a4e38']);
  // the fireflies (the glow shader): dim speck, two olive-gold halo adds, a pale warm core
  R('firefly', ['#34421a', '#5e6a28', '#7e8a36', '#eef2cc']);
  // the stand-in ground (life-lab.js, only when there is no terrain)
  R('labMoss', ['#1c3018', '#26401e', '#325024', '#40622a', '#527432', '#68863c', '#7e9646']);
  R('labWater', ['#24423e', '#2c4e48', '#365a52', '#42665c']);
}

// ---------------------------------------------------------------------------------------------
// materials. Creatures are soft shapes (outline under 0.8, so the line drops on their sunlit rim); shells are glossy:
// no wrap and a strong sun term, so the light falls off fast and the dither carries a sheen across them.

const MAT = {
  base: { grain: 0.26, sunK: 0.58, skyK: 0.2, wrap: 0.18, snow: 0, wet: 0.2, outline: 0.74, ditherW: 0.24, speckle: 0.6 },
  [RAMP('beetle')]: { grain: 0.16, sunK: 0.62, skyK: 0.5, wrap: 0.0, ditherW: 0.3, speckle: 0.45, lift: -0.13 },
  [RAMP('sheen')]: { grain: 0.1, sunK: 0.3, skyK: 0.1, wrap: 0.4, lift: 0.36, speckle: 0.3, outline: 0, ditherW: 0.4 },
  [RAMP('ladyRed')]: { grain: 0.22, sunK: 0.5, skyK: 0.22, wrap: 0.0, ditherW: 0.3, speckle: 0.35, lift: -0.04 },
  [RAMP('flyBlue')]: { grain: 0.18, sunK: 0.72, skyK: 0.4, wrap: 0.0, ditherW: 0.36, speckle: 0.5, lift: -0.02 },
  [RAMP('ink')]: { grain: 0.2, sunK: 0.5, skyK: 0.24, wrap: 0.1, speckle: 0.4, lift: 0.02 },
  [RAMP('glint')]: { grain: 0, sunK: 0.25, skyK: 0.1, wrap: 0.3, lift: 0.62, speckle: 0, outline: 0, shadowRecv: 0, ditherW: 0.1 },
  [RAMP('wing')]: { grain: 0.12, sunK: 0.35, skyK: 0.5, wrap: 0.4, speckle: 0.3, lift: 0.08, outline: 0.55, ditherW: 0.3, shadowRecv: 0.5 },
  [RAMP('brimstone')]: { grain: 0.16, sunK: 0.5, skyK: 0.34, wrap: 0.35, speckle: 0.5, lift: 0.04, outline: 0.7 },
  [RAMP('eyeRing')]: { grain: 0.1, sunK: 0.45, skyK: 0.3, wrap: 0.35, speckle: 0.3, lift: 0.06, outline: 0 },
  [RAMP('bfBody')]: { grain: 0.4, mottle: 0.3, mottleScale: 9, wrap: 0.3, speckle: 0.7 },
  [RAMP('dfBlue')]: { grain: 0.18, sunK: 0.75, skyK: 0.26, wrap: 0.05, ditherW: 0.3, speckle: 0.5 },
  [RAMP('strider')]: { grain: 0.24, sunK: 0.6, skyK: 0.22, wrap: 0.1, speckle: 0.5 },
  [RAMP('worm')]: { grain: 0.2, sunK: 0.6, skyK: 0.25, wrap: 0.25, speckle: 0.5, wet: 0.9, lift: 0.02 },
  [RAMP('moth')]: { grain: 0.36, mottle: 0.4, mottleScale: 7, sunK: 0.45, skyK: 0.3, wrap: 0.35, speckle: 0.8, lampK: 1.4 },
  [RAMP('dimple')]: { grain: 0, mottle: 0, sunK: 0, skyK: 0, wrap: 0, lift: 0.5, outline: -1, speckle: 0, shadowRecv: 0, wet: 0, ditherW: 0 },
  [RAMP('ripple')]: { grain: 0, mottle: 0, sunK: 0.2, skyK: 0.3, wrap: 0.5, lift: 0.03, outline: -1, speckle: 0, shadowRecv: 0, wet: 0, ditherW: 0.2 },
  [RAMP('soil')]: { grain: 0.5, mottle: 0.3, mottleScale: 5, sunK: 0.5, skyK: 0.2, wrap: 0.2, outline: 0.5, speckle: 0.8, wet: 1 },
};
export function lifeMat(ramp, ramp2 = ramp, { varying = false, ...extra } = {}) {
  if (ramp === RAMP('wing')) return wingMaterial();
  const o = { ramp, ramp2, ...MAT.base, ...(MAT[ramp] || {}), ...extra };
  return varying ? makeVaryingMaterial(o) : makeMaterial(o);
}

// ---------------------------------------------------------------------------------------------
// membrane wings (the dragonfly, the bluebottle, the beetles' and ladybirds' hind wings): see-through glass, drawn
// as an ordered-dither screen (about half the pixels of a resting wing, a third of a beating wing's blur, so what is
// under it shows through), with dark veins and the dragonfly's pterostigma as solid pixels. Lit from both sides, no
// outline (its holes would print one), no shadow. Instanced like the part sets: instance colour x is a light shift,
// y 1 picks the blur ramp and its thinner screen. Plate space: x 0..1 along the span, z across the chord.

const WING_VERT = /* glsl */ `
out vec3 vWorld;
out vec3 vN;
out vec2 vLocal;
out vec2 vVar;
void main() {
  vec4 wp = vec4(position, 1.0);
  vec3 nrm = normal;
#ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  nrm = mat3(instanceMatrix) * nrm;
#endif
  wp = modelMatrix * wp;
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * nrm);
  vLocal = position.xz;
  vVar = vec2(0.5, 0.0);
#ifdef USE_INSTANCING_COLOR
  vVar = instanceColor.xy;
#endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const WING_FRAG = /* glsl */ `
precision highp float;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oNormal;
uniform float uPass;
uniform vec2 uPixOrigin;
uniform sampler2D uPalette;
uniform float uSeason;
uniform vec3 uSunDir;
uniform float uSunAmt;
uniform float uSkyAmt;
uniform vec3 uSunTint;
uniform vec3 uShadeTint;
uniform vec2 uRamps;
uniform vec2 uTones;
uniform vec2 uDensity;
uniform float uVeins;
in vec3 vWorld;
in vec3 vN;
in vec2 vLocal;
in vec2 vVar;
float bayer4(ivec2 p) {
  int i = (p.y & 3) * 4 + (p.x & 3);
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[i]) + 0.5) / 16.0;
}
void main() {
  if (uPass > 0.5) discard;
  ivec2 pix = ivec2(gl_FragCoord.xy) + ivec2(uPixOrigin);
  bool blur = vVar.y > 0.5;
  float ramp = blur ? uRamps.y : uRamps.x;
  float tones = blur ? uTones.y : uTones.x;
  // veins: a few long ones along the span, cross veins, the leading edge, a dark spot near the tip
  float vein = 0.0;
  if (!blur && uVeins > 0.0) {
    float x = vLocal.x, z = vLocal.y;
    float fx = max(fwidth(x), 1e-4), fz = max(fwidth(z), 1e-4);
    float lon = abs(fract(z * 4.5 + 0.5) - 0.5) / 4.5;
    float crs = abs(fract(x * 6.0 + 0.25) - 0.5) / 6.0;
    vein = max(step(lon, fz * 0.55), step(crs, fx * 0.55) * step(0.18, x));
    vein = max(vein, step(0.36, z) * step(z, 0.36 + fz * 1.2));
    vein *= uVeins;
    if (x > 0.76 && x < 0.86 && z > 0.12) vein = 2.0;
  }
  float dens = blur ? uDensity.y : uDensity.x;
  if (vein < 0.5 && bayer4(pix) >= dens) discard;
  vec3 N = normalize(vN);
  float ndl = abs(dot(N, uSunDir));
  float lv = 0.28 + 0.32 * uSkyAmt * (0.5 + 0.5 * abs(N.y)) + 0.36 * ndl * uSunAmt + (vVar.x - 0.5);
  lv -= vein > 1.5 ? 0.62 : vein * 0.34;
  float t = clamp(lv, 0.0, 1.0) * (tones - 1.0);
  float tone = min(floor(t) + step(bayer4(pix + ivec2(2, 1)), fract(t)), tones - 1.0);
  int season = int(floor(mod(uSeason, 4.0)));
  vec3 col = texelFetch(uPalette, ivec2(int(tone), int(ramp) * 4 + season), 0).rgb;
  col *= mix(uShadeTint, uSunTint, step(0.15, ndl * uSunAmt));
  oColor = vec4(col, 0.0);
  vec3 vn = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  oNormal = vec4(vn * 0.5 + 0.5, 0.0);
}
`;
let wingMat = null;
export function wingMaterial() {
  if (wingMat) return wingMat;
  wingMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: WING_VERT,
    fragmentShader: WING_FRAG,
    uniforms: {
      uPass: U.uPass,
      uPixOrigin: U.uPixOrigin,
      uPalette: U.uPalette,
      uSeason: U.uSeason,
      uSunDir: U.uSunDir,
      uSunAmt: U.uSunAmt,
      uSkyAmt: U.uSkyAmt,
      uSunTint: U.uSunTint,
      uShadeTint: U.uShadeTint,
      uRamps: { value: new THREE.Vector2(rampIndex(RAMP('wing')), rampIndex(RAMP('blur'))) },
      uTones: { value: new THREE.Vector2(rampTones(RAMP('wing')), rampTones(RAMP('blur'))) },
      uDensity: { value: new THREE.Vector2(0.56, 0.3) },
      uVeins: { value: 1 },
    },
    side: THREE.FrontSide,
  });
  return wingMat;
}

// ---------------------------------------------------------------------------------------------
// primitives (unit sized). The island kit's ('ell', 'ball', 'box', 'disc', 'wing', ...) plus:
//   seg    a leg segment: a 5-sided tube along y from -0.5 to 0.5, radius 1 (scale [r, length, r])
//   plate  a double-faced oval wing plate in the xz plane, root at x 0, tip at x 1, chord z -0.5..0.5 (symmetric)
//   fore   a butterfly forewing, double-faced, root at the origin, span along +x, leading edge at +z
//   hind   a butterfly hindwing, double-faced, root at the origin, span along +x, trailing back along -z
//   dot2   a double-faced disc (radius 1) in the xz plane (wing spots)
//   ring   a flat ring (inner 0.78, outer 1) facing up (ripples, meniscus rings)
//   lump   a lumpy blob (soil casts)

const PRIM = {};
/**
 * a flat shape (points [x, z] in the xz plane) as a double-faced plate: a centre, an inner ring and the rim, with a
 * vertex colour per point (x = 0.5 + light(x, z, ring) where ring is 0 at the centre, 0.62 on the inner ring, 1 on
 * the rim), for the materials that read vertex colours (the butterfly and moth wings' shading)
 */
function doubleFaced(pts0, light = null) {
  // counter-clockwise in (x, z) (increasing atan2(z, x)), so the +y face's triangles go (centre, b, a)
  let area = 0;
  for (let i = 0; i < pts0.length; i++) {
    const [x0, z0] = pts0[i], [x1, z1] = pts0[(i + 1) % pts0.length];
    area += x0 * z1 - x1 * z0;
  }
  const pts = area < 0 ? pts0.slice().reverse() : pts0;
  const n = pts.length;
  let cx = 0, cz = 0;
  for (const [x, z] of pts) {
    cx += x;
    cz += z;
  }
  cx /= n;
  cz /= n;
  const RING = 0.62;
  const pos = [], nor = [], col = [], idx = [];
  const vtx = (x, z, face, ring) => {
    pos.push(x, 0, z);
    nor.push(0, face, 0);
    col.push(0.5 + (light ? light(x, z, ring) : 0), 0, 0);
    return pos.length / 3 - 1;
  };
  for (const face of [1, -1]) {
    const c = vtx(cx, cz, face, 0);
    const inner = [], rim = [];
    for (const [x, z] of pts) inner.push(vtx(cx + (x - cx) * RING, cz + (z - cz) * RING, face, RING));
    for (const [x, z] of pts) rim.push(vtx(x, z, face, 1));
    const tri = (a, b, d) => (face > 0 ? idx.push(a, d, b) : idx.push(a, b, d));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tri(c, inner[i], inner[j]);
      tri(inner[i], rim[i], rim[j]);
      tri(inner[i], rim[j], inner[j]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
/** sample a closed curve given as control points [x, z] (Catmull-Rom) into n points */
function smoothLoop(ctrl, n) {
  const c = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  return c.getSpacedPoints(n).slice(0, n).map((v) => [v.x, v.z]);
}
/** a butterfly or moth wing's shading: a darker furry base, a lighter middle, a soft darker margin */
const wingLight = (x, z, ring) => {
  const d = Math.hypot(x, z);
  return -0.24 * (1 - smooth(d / 0.45)) + (ring > 0.9 ? -0.1 : ring > 0.5 ? 0.04 : 0);
};
export function prim(name) {
  if (PRIM[name]) return PRIM[name];
  let g;
  if (name === 'seg') g = new THREE.CylinderGeometry(1, 1, 1, 5, 1, false);
  else if (name === 'plate') {
    const pts = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      // a paddle: narrow at the root, widest two thirds out
      const x = 0.5 + Math.cos(a) * 0.5;
      const w = 0.5 * Math.sin(a) * (0.55 + 0.45 * Math.sin(Math.min(1, x * 1.15) * Math.PI * 0.5));
      pts.push([x, w]);
    }
    g = doubleFaced(pts);
  } else if (name === 'fore') {
    // root near the origin, the leading edge along +z, out to a rounded tip at x 1
    g = doubleFaced(smoothLoop([[0.02, 0.1], [0.4, 0.34], [0.82, 0.44], [1.0, 0.34], [0.98, 0.08], [0.78, -0.16], [0.46, -0.22], [0.12, -0.12]], 22), wingLight);
  } else if (name === 'hind') {
    g = doubleFaced(smoothLoop([[0.02, 0.04], [0.42, 0.12], [0.74, -0.02], [0.84, -0.3], [0.66, -0.58], [0.38, -0.7], [0.16, -0.5], [0.04, -0.22]], 20), wingLight);
  } else if (name === 'dot2') {
    const pts = [];
    for (let i = 0; i < 10; i++) pts.push([Math.cos((i / 10) * TAU), Math.sin((i / 10) * TAU)]);
    g = doubleFaced(pts);
  } else if (name === 'ring') g = new THREE.RingGeometry(0.78, 1, 18, 1).rotateX(-Math.PI / 2);
  else if (name === 'lump') {
    g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.18 * Math.sin(x * 5.1 + z * 3.7) * Math.cos(y * 4.3 + x * 2.1);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals();
  } else return homePrim(name);
  g.computeBoundingSphere();
  PRIM[name] = g;
  return g;
}

// ---------------------------------------------------------------------------------------------
// the part bank: one InstancedMesh per (group, ramp pair, primitive). Two groups: `cast` (every creature: they throw
// real shadows) and `flat` (the glints and the marks on the water and the moss, which must not). Each creature
// kind's own ramp pairs make sets whose bounds stay round that kind, so the ones off screen are culled.

const PAIRS = [
  [RAMP('beetle'), RAMP('beetleDark')],
  [RAMP('ink'), RAMP('cream')],
  [RAMP('ladyRed'), RAMP('ink')],
  [RAMP('flyBlue'), RAMP('flyGrey')],
  [RAMP('flyEye'), RAMP('cream')],
  [RAMP('wing'), RAMP('blur')],
  [RAMP('brimstone'), RAMP('peacock')],
  [RAMP('eyeRing'), RAMP('eyeBlue')],
  [RAMP('bfBody'), RAMP('cream')],
  [RAMP('dfBlue'), RAMP('dfGreen')],
  [RAMP('strider'), RAMP('striderPale')],
  [RAMP('worm'), RAMP('wormSaddle')],
  [RAMP('moth'), RAMP('mothDark')],
  [RAMP('dimple'), RAMP('dimple')],
  [RAMP('ripple'), RAMP('ripple')],
  [RAMP('soil'), RAMP('soil')],
  [RAMP('glint'), RAMP('glint')],
  [RAMP('sheen'), RAMP('sheen')],
];

export class SetBank {
  constructor(scene) {
    this.scene = scene;
    this.sets = new Map();
    this.list = [];
  }
  /** { set, blend } for a ramp in a group ('cast' | 'flat'): blend 1 picks the pair's second ramp */
  ref(group, ramp, primName = 'ell', { cap = 256 } = {}) {
    const pair = PAIRS.find((p) => p[0] === ramp || p[1] === ramp) || [ramp, ramp];
    const blend = pair[0] !== pair[1] && pair[1] === ramp && pair[0] !== ramp ? 1 : 0;
    const key = `${group}|${pair[0]}|${pair[1]}|${primName}`;
    let s = this.sets.get(key);
    if (!s) {
      const mat = primName === 'fore' || primName === 'hind' ? lifeMat(pair[0], pair[1], { varying: true }) : lifeMat(pair[0], pair[1]);
      const short = (r) => r.replace('tinywood.life.', '');
      s = new PartSet(this.scene, prim(primName), mat, cap, { shadow: group === 'cast', name: `life:${group}:${short(pair[0])}+${short(pair[1])}:${primName}`, color: true });
      s.mesh.userData.tinyLife = true;
      this.sets.set(key, s);
      this.list.push(s);
    }
    return { set: s, blend, group, ramp };
  }
  begin() {
    for (const s of this.list) s.begin();
  }
  end() {
    for (const s of this.list) s.end();
  }
}

// ---------------------------------------------------------------------------------------------
// rig helpers

const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _Y = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
/** YXZ euler [rx, ry, rz] that turns +y onto the direction (dx, dy, dz) */
export function eulerFromDir(dx, dy, dz) {
  _d.set(dx, dy, dz).normalize();
  _q.setFromUnitVectors(_Y, _d);
  _e.setFromQuaternion(_q, 'YXZ');
  return [_e.x, _e.y, _e.z];
}
/** a tube part from A to B (rest space) with radius r on a bone */
export function segPart(def, bone, ref, A, B, r, tag = null, light = 0) {
  const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2];
  const len = Math.hypot(dx, dy, dz);
  return def.part(bone, ref, [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2], [r, len, r], eulerFromDir(dx, dy, dz), tag, light);
}

/**
 * Six jointed legs on a rig (each a femur bone at the coxa and a tibia bone at the knee, with a tarsus on the tibia).
 * spec: { ref (leg ref), parent (bone or null), legs: [{ c: coxa [x, y, z], k: knee, f: foot, t: tarsus tip }] for
 * the left side (+x); the right side is mirrored }, radii rf, rt, rs. Returns [{ f: femur bone name, t: tibia bone
 * name, side: 1 | -1, i }] in the order L0, R0, L1, R1, L2, R2.
 */
export function insectLegs(def, spec) {
  const out = [];
  const { ref, parent = null, legs, rf = 0.06, rt = 0.045, rs = 0.035, tag = 'legs', joint = null } = spec;
  legs.forEach((L, i) => {
    for (const side of [1, -1]) {
      const m = (p) => [p[0] * side, p[1], p[2]];
      const c = m(L.c), k = m(L.k), f = m(L.f), t = m(L.t || [L.f[0] + 0.1, L.f[1], L.f[2]]);
      const nf = `leg${side > 0 ? 'L' : 'R'}${i}f`, nt = `leg${side > 0 ? 'L' : 'R'}${i}t`;
      def.bone(nf, parent, c);
      def.bone(nt, nf, k);
      segPart(def, nf, ref, c, k, L.rf ?? rf, tag);
      segPart(def, nt, ref, k, f, L.rt ?? rt, tag);
      segPart(def, nt, ref, f, t, L.rs ?? rs, tag);
      if (joint) def.part(nf, joint, k, [(L.rf ?? rf) * 1.15, (L.rf ?? rf) * 1.15, (L.rf ?? rf) * 1.15], [0, 0, 0], tag);
      out.push({ f: nf, t: nt, side, i });
    }
  });
  return out;
}

/**
 * Pose six legs for a tripod gait. phase in cycles; amp the swing (radians); lift the raise (radians); tuck 0..1 pulls
 * the legs in under the body (resting, hunkered, flying). Sets A (L0, R1, L2) and B (R0, L1, R2) alternate.
 */
export function poseLegs(pose, legs, phase, amp, lift, tuck = 0, splay = 0) {
  for (const L of legs) {
    const fi = pose.b(L.f), ti = pose.b(L.t);
    const setA = (L.side > 0) === (L.i % 2 === 0);
    const ph = (phase + (setA ? 0 : 0.5)) * TAU;
    const sw = Math.sin(ph) * amp;
    // stance while the foot sweeps back (cos > 0), lifted while it swings forward
    const up = Math.max(0, -Math.cos(ph)) * lift;
    pose.ry[fi] = sw * L.side + splay * (L.i - 1) * L.side * 0.2;
    pose.rz[fi] = (up + tuck * 0.55) * L.side;
    pose.rz[ti] = -tuck * 1.1 * L.side;
  }
}

// ---------------------------------------------------------------------------------------------
// glints: a pale highlight where the sun's half-vector meets an ellipsoid on a bone (the shell's specular)

const _H = new THREE.Vector3();
const _V = new THREE.Vector3();
const _m3 = new THREE.Matrix3();
const _gp = new THREE.Vector3();
const _gm = new THREE.Matrix4();
const _gq = new THREE.Quaternion();
const _gs = new THREE.Vector3();
const _UPV = new THREE.Vector3(0, 1, 0);
export class Glints {
  constructor(bank, rig) {
    this.ref = bank.ref('flat', RAMP('glint'), 'ell', { cap: 96 });
    this.bank = bank;
    this.sheenRef = null; // made on first use (no shell asks for a sheen lobe now)
    this.rig = rig;
    this.k = 0; // 0 none .. 1 full sun (set each frame by life.js)
  }
  /** the half-vector this frame (world) */
  frame(k) {
    this.k = k;
    const L = U.uSunDir.value;
    const f = this.rig.forward;
    _H.set(L.x - f.x, L.y - f.y, L.z - f.z).normalize();
  }
  /**
   * a glint on the ellipsoid (centre c, semi-axes s, rest space) of a posed bone: size in metres, minY the lowest
   * local normal y that may carry one (under it the glint would sit on the belly)
   */
  add(pose, bone, c, s, size, minY = -0.1, sheen = 0) {
    if (this.k < 0.05) return;
    const M = pose.mats[pose.b(bone)];
    // the half-vector in the bone's rest frame (inverse of its rotation; uniform scale so the transpose will do)
    _m3.setFromMatrix4(M);
    _V.copy(_H).applyMatrix3(_m3.transpose()).normalize();
    if (_V.y < minY) return;
    // the point on the ellipsoid whose normal is V: p = (a^2 nx, b^2 ny, c^2 nz) / sqrt(a^2 nx^2 + ...)
    const ax = s[0] * s[0] * _V.x, ay = s[1] * s[1] * _V.y, az = s[2] * s[2] * _V.z;
    const d = Math.sqrt(ax * _V.x + ay * _V.y + az * _V.z) || 1;
    _gp.set(c[0] + ax / d, c[1] + ay / d, c[2] + az / d).applyMatrix4(M);
    // no glint where the canopy's leaves shade the shell
    if (CANOPY_U.uCanopy.value.x > 0.3 && canopyLit(_gp.x, _gp.y, _gp.z, U.uSunDir.value) < 0.5) return;
    const sc = Math.cbrt(Math.abs(M.determinant())) || 1;
    if (sheen > 0) {
      this.sheenRef ||= this.bank.ref('flat', RAMP('sheen'), 'ell', { cap: 64 });
      // the lobe: a thin lens laid on the shell, square to the half-vector (the shell's normal there, by design)
      _gq.setFromUnitVectors(_UPV, _H);
      const r = sheen * sc * (0.7 + 0.3 * this.k);
      _gm.compose(_gp, _gq, _gs.set(r, r * 0.16, r));
      this.sheenRef.set.push(_gm, (this.k - 1) * 0.2, 0);
    }
    const z = size * sc * (0.6 + 0.4 * this.k);
    _gm.compose(_gp, _gq.identity(), _gs.set(z, z, z));
    this.ref.set.push(_gm, 0, 0);
  }
}

// ---------------------------------------------------------------------------------------------
// conditions: the island's gates plus what insects care about

export class Conditions extends HomeConditions {
  constructor(env) {
    super(env);
    this.rainedAgo = 999; // seconds since it last rained
    this.update(0);
    this.jump = true;
  }
  update(dt) {
    super.update(dt);
    const env = this.env;
    this.cold = this.winter || (env.snowCover ?? 0) > 0.3 || this.snowing > 0.5;
    if (this.rain > 0.45) this.rainedAgo = 0;
    else this.rainedAgo = (this.rainedAgo ?? 999) + dt;
    /** worms are up: in the rain and for two minutes after it */
    this.wormy = !this.cold && (this.rain > 0.3 || this.rainedAgo < 120);
    /** how lively the day bugs are (0..1): daylight, fair weather, warmth */
    this.lively = this.cold ? 0 : clamp(this.day * (0.25 + 0.75 * this.fair));
    /** the lamps are lit (dusk to dawn) */
    this.lamps = U.uLamps.value;
  }
}

// ---------------------------------------------------------------------------------------------
// the heroes as the bugs see them: positions, the mouse's raised lantern, the frog in the water, the bee's buzz

const LANTERN_ACTS = new Set(['lantern', 'raise', 'lamp', 'raiseLantern', 'lift']);
export class Heroes {
  constructor(K) {
    this.K = K;
    this.mouse = { has: false, x: 0, y: 0, z: 0, lantern: false, lanternT: 0 };
    this.frog = { has: false, x: 0, y: 0, z: 0, swimming: false };
    this.bee = { has: false, x: 0, y: 0, z: 0 };
    // (the gloom, Nov 30) the wood-elf, Tiny Wood's main hero: only the gnats read her so far (she scatters a swarm)
    this.elf = { has: false, x: 0, y: 0, z: 0 };
    this.lampEvt = null; // last 'lamp' / 'lantern' event state (null = never heard)
    this.buzzes = []; // queued 'buzz' events for this step
    K.world.on((type, d) => {
      if ((type === 'lamp' || type === 'lantern') && d && typeof d.raised === 'boolean') this.lampEvt = d.raised;
      else if (type === 'buzz' && d && Number.isFinite(d.x) && Number.isFinite(d.z)) this.buzzes.push({ x: d.x, z: d.z, r: d.r ?? 6 });
    });
  }
  /** the hero object of a kind, if the controls (or the world) have one */
  get(kind) {
    const K = this.K;
    const c = K.ctx.modules?.characters?.controls || K.ctx.app?.controls;
    const h = c?.heroes?.[kind] || K.world.heroes?.[kind] || null;
    if (h && h.pos) return h;
    const a = K.world.actor;
    return a && a.pos && a.kind === kind ? a : null;
  }
  update(dt) {
    const L = this.K.L;
    for (const kind of ['mouse', 'frog', 'bee', 'elf']) {
      const h = this.get(kind);
      const o = this[kind];
      o.has = !!h;
      if (!h) continue;
      o.x = h.pos.x;
      o.y = Number.isFinite(h.pos.y) ? h.pos.y : this.K.world.heightAt(h.pos.x, h.pos.z);
      o.z = h.pos.z;
      o.hero = h;
    }
    // the mouse's lantern: the event, or a flag on the hero
    const m = this.mouse;
    if (m.has) {
      const h = m.hero;
      let up = this.lampEvt;
      const flag = h.lantern?.raised ?? h.lanternRaised ?? h.lampRaised ?? h.state?.user?.lanternRaised;
      if (typeof flag === 'boolean') up = flag;
      const act = h.state?.act?.name;
      if (act && LANTERN_ACTS.has(act)) up = true;
      m.lantern = !!up;
    } else m.lantern = false;
    m.lanternT = m.lantern ? m.lanternT + dt : 0;
    // the frog in the puddle: a flag if he has one, else his feet at the water
    const f = this.frog;
    if (f.has) {
      const h = f.hero;
      const flag = h.frog?.swimming ?? h.swimming ?? h.state?.user?.swimming ?? h.state?.user?.swim;
      if (typeof flag === 'boolean') f.swimming = flag;
      else {
        const lv = L.waterLevelAt(f.x, f.z);
        f.swimming = lv !== null && L.waterDepthAt(f.x, f.z) > 0.15 && Math.abs(f.y - lv) < 0.6;
      }
    } else f.swimming = false;
  }
  /** the buzzes heard this step (cleared by life.js after every system has seen them) */
  takeBuzzes() {
    // two arrays swapped each step (no allocation): what was heard since the last step, then cleared next time
    const b = this.buzzes;
    this.buzzes = this._spare || [];
    this.buzzes.length = 0;
    this._spare = b;
    return b;
  }
}

// ---------------------------------------------------------------------------------------------
// small helpers

/** perches from the world's registry (world.addPerch: the bee's), as { x, y, z, kind, id }, filtered */
export function worldPerches(world, test) {
  const out = [];
  for (const p of world.perches || []) {
    const v = p.pos;
    if (!v) continue;
    const x = Array.isArray(v) ? v[0] : v.x, y = Array.isArray(v) ? v[1] : v.y, z = Array.isArray(v) ? v[2] : v.z;
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const q = { x, y: Number.isFinite(y) ? y : world.heightAt(x, z), z, kind: String(p.kind || ''), id: p.id, r: p.r ?? 0.6 };
    if (!test || test(q)) out.push(q);
  }
  return out;
}

// a coarse grid over the world's colliders (built on first use, rebuilt when the list grows), so the bugs' spot
// picks and steps look only at the colliders near them
const GRID = { n: -1, cell: 4, map: new Map(), big: [] };
function colliderGrid(world) {
  const list = world.colliders;
  if (GRID.n === list.length) return GRID;
  GRID.n = list.length;
  GRID.map.clear();
  GRID.big.length = 0;
  for (const c of list) {
    const r = c.r !== undefined ? c.r : Math.hypot(c.hw, c.hd);
    if (r > 6) {
      GRID.big.push(c);
      continue;
    }
    const i0 = Math.floor((c.x - r) / GRID.cell), i1 = Math.floor((c.x + r) / GRID.cell);
    const j0 = Math.floor((c.z - r) / GRID.cell), j1 = Math.floor((c.z + r) / GRID.cell);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = i * 4096 + j;
        let a = GRID.map.get(k);
        if (!a) GRID.map.set(k, (a = []));
        a.push(c);
      }
    }
  }
  return GRID;
}
/** does the collider c come within m metres of (x, z) */
function hitsCollider(c, x, z, m) {
  if (c.enabled === false) return false;
  if (c.r !== undefined) {
    const dx = x - c.x, dz = z - c.z, rr = c.r + m;
    return dx * dx + dz * dz < rr * rr;
  }
  const cs = Math.cos(-(c.ry || 0)), sn = Math.sin(-(c.ry || 0));
  const lx = (x - c.x) * cs - (z - c.z) * sn, lz = (x - c.x) * sn + (z - c.z) * cs;
  return Math.abs(lx) < c.hw + m && Math.abs(lz) < c.hd + m;
}
/** call fn(c) for the colliders whose grid cells are within m of (x, z) (each at most once per cell walk) */
export function collidersNear(world, x, z, m, fn) {
  const G = colliderGrid(world);
  for (const c of G.big) fn(c);
  const i0 = Math.floor((x - m) / G.cell), i1 = Math.floor((x + m) / G.cell);
  const j0 = Math.floor((z - m) / G.cell), j1 = Math.floor((z + m) / G.cell);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const a = G.map.get(i * 4096 + j);
      if (a) for (const c of a) fn(c);
    }
  }
}
/** clear of every collider (tufts, stems, caps, houses) by m metres: a spot with room for a creature */
export function clearOfColliders(world, x, z, m = 1) {
  let ok = true;
  collidersNear(world, x, z, m + 1, (c) => {
    if (ok && hitsCollider(c, x, z, m)) ok = false;
  });
  return ok;
}
/** how many colliders lie within r metres of (x, z) (a cluttered spot) */
export function crowding(world, x, z, r = 3.5) {
  let n = 0;
  collidersNear(world, x, z, r, (c) => {
    if (c.r !== undefined && Math.hypot(x - c.x, z - c.z) < r) n++;
  });
  return n;
}
/**
 * A light step for a ground walker (radius r) from (x, z) to (nx, nz): slides off the colliders near it (the grid),
 * no walkable test (callers walk between checked spots). Fills out { x, z }.
 */
export function stepAround(world, x, z, nx, nz, r, out) {
  let px = nx, pz = nz;
  collidersNear(world, px, pz, r + 1, (c) => {
    if (c.enabled === false || c.r === undefined) return;
    const dx = px - c.x, dz = pz - c.z, d = Math.hypot(dx, dz), min = c.r + r;
    if (d < min && d > 1e-6) {
      px = c.x + (dx / d) * min;
      pz = c.z + (dz / d) * min;
    }
  });
  out.x = px;
  out.z = pz;
  return out;
}

/** the rig's view half-size in metres (for skipping work far off screen) */
export function viewNear(rig, x, z, margin = 6) {
  const hw = 1600 / 4 / Math.max(2, rig.ppu) + margin; // half the window's width in metres (2 css px per art px)
  const dx = x - rig.target.x, dz = z - rig.target.z;
  return dx * dx + dz * dz < hw * hw * 1.6;
}

/** quadratic bezier between a, c (control), b at u (fills out) */
export function bez(ax, ay, az, cx, cy, cz, bx, by, bz, u, out) {
  const a = 1 - u;
  out.x = a * a * ax + 2 * a * u * cx + u * u * bx;
  out.y = a * a * ay + 2 * a * u * cy + u * u * by;
  out.z = a * a * az + 2 * a * u * cz + u * u * bz;
  return out;
}

const _pm = new THREE.Matrix4();
const _pq = new THREE.Quaternion();
const _pe = new THREE.Euler(0, 0, 0, 'YXZ');
const _pp = new THREE.Vector3();
const _ps = new THREE.Vector3();
/** push one free part (no rig): position, YXZ rotation (rx, ry, rz), scale */
export function pushPart(ref, x, y, z, rx, ry, rz, sx, sy, sz, light = 0, blend = null) {
  _pe.set(rx, ry, rz);
  _pq.setFromEuler(_pe);
  _pm.compose(_pp.set(x, y, z), _pq, _ps.set(sx, sy, sz));
  ref.set.push(_pm, light, blend ?? ref.blend);
}
/** push one free part with a quaternion */
export function pushPartQ(ref, x, y, z, q, sx, sy, sz, light = 0, blend = null) {
  _pm.compose(_pp.set(x, y, z), q, _ps.set(sx, sy, sz));
  ref.set.push(_pm, light, blend ?? ref.blend);
}

/**
 * A short hop flight for shelled bugs (beetles, ladybirds): the wing cases open on the ground, the bug lifts off on an
 * arc to its landing spot, then folds up. start() it, then update(dt) each step: it fills pos (x, y, z), heading,
 * pitch, open (wing cases 0..1), wings (hind wings out 0..1) and reports done when folded.
 */
export class Hop {
  constructor() {
    this.on = false;
    this.t = 0;
    this.x = this.y = this.z = 0;
    this.heading = 0;
    this.pitch = 0;
    this.open = 0;
    this.wings = 0;
    this.air = false;
  }
  start(ax, ay, az, bx, by, bz, peak = 2, speed = 2.2, openT = 0.45, foldT = 0.5) {
    this.ax = ax; this.ay = ay; this.az = az;
    this.bx = bx; this.by = by; this.bz = bz;
    const d = Math.hypot(bx - ax, bz - az);
    this.cx = (ax + bx) / 2;
    this.cz = (az + bz) / 2;
    this.cy = Math.max(ay, by) + peak;
    this.dur = Math.max(0.9, d / speed);
    this.openT = openT;
    this.foldT = foldT;
    this.t = -openT;
    this.on = true;
    this.done = false;
    this.heading = Math.atan2(bx - ax, bz - az);
    this.x = ax; this.y = ay; this.z = az;
  }
  update(dt) {
    if (!this.on) return this;
    this.t += dt;
    const t = this.t;
    if (t < 0) {
      // opening on the ground
      const k = 1 + t / this.openT;
      this.open = smooth(k * 1.6);
      this.wings = smooth((k - 0.45) * 2.2);
      this.air = false;
      this.pitch = -0.12 * k;
    } else if (t < this.dur) {
      const u = t / this.dur;
      const a = 1 - u;
      this.x = a * a * this.ax + 2 * a * u * this.cx + u * u * this.bx;
      this.y = a * a * this.ay + 2 * a * u * this.cy + u * u * this.by;
      this.z = a * a * this.az + 2 * a * u * this.cz + u * u * this.bz;
      this.open = 1;
      this.wings = 1;
      this.air = true;
      // nose up while climbing, level towards the landing
      this.pitch = lerp(-0.45, -0.1, u);
    } else {
      const k = Math.min(1, (t - this.dur) / this.foldT);
      this.x = this.bx; this.y = this.by; this.z = this.bz;
      this.air = false;
      this.wings = 1 - smooth(k * 1.8);
      this.open = 1 - smooth((k - 0.3) * 1.5);
      this.pitch = lerp(-0.1, 0, k);
      if (k >= 1) {
        this.on = false;
        this.done = true;
        this.open = 0;
        this.wings = 0;
        this.pitch = 0;
      }
    }
    return this;
  }
}
