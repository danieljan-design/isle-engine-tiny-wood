import * as THREE from 'three';
import { U, makeVaryingMaterial, flickerAt } from '../../engine/material.js';
import { defineRamp, hexToLinear } from '../../engine/palette.js';
import { Builder, at, vary, flat, box, boxC, cyl, cone, ball, blob, tube } from '../../engine/geo.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { Particles } from '../../engine/particles.js';
import { Rng, vnoise, clamp, lerp, smoothstep } from '../../engine/noise.js';
import { Silk } from './props-silk.js';

// The dark kit (Tiny Wood's dark rework, Dec 5 2026; docs/tinywood/dark.md): the shared dressing of the haunted
// wood. Webs, cocoons, bones, blood, the orcs' camp gear, totems, dead thorn. All in the world's ramps and dither.
//
//   import { darkKit } from './dark-kit.js';
//   const K = darkKit(ctx);                  // one kit per scene (cached on the scene)
//   const S = K.site('myplace');             // a batch: its static parts merge into one mesh per material
//   S.bonePile(x, z, { r: 0.9, n: 9 });      // static dressing: y comes from the ground unless you pass o.y
//   S.sheet([x, y, z], [x, y, z], { drop: 3 });            // a web sheet hung from two points
//   const k = S.curtain({ id: 'k9', a: [x, y, z], b: [x, y, z] });   // k.fall(), k.anchors[0].hit(arrow)
//   const c = S.cocoon({ id: 'c9', from: [x, y, z], len: 2, kind: 'bloody', holds: 'husk' });   // c.cut()
//   S.build();                               // merge and add to the scene (once, after everything is added)
//
// The dark module (dark.js) runs K.update(dt, t) every frame. Without it, call K.update yourself (it is safe to call
// twice in a frame). Everything that can be shot is in K.anchors, every fire in K.flames (see dark.js for the lists).
// Events: world.emit('dark', { id, what, ... }) for every state change (what: 'cut', 'split', 'fall', 'burn',
// 'burnt', 'knock', 'totems', 'drop', 'open', 'burst', 'hit').
//
// Static makers (on a site S; all take (x, z, o) and stand on the ground; o.y overrides the height, o.ry turns):
//   skull, bone, bonePile, ribCage, helm (o.kind 'orc' | 'warden'), spear (o.broken), bloodPool, dragMark(x0, z0, x1,
//   z1), ashFloor, scorch, eggSacs, stakeWall(pts, o), skullPike, choppingBlock, bedroll, lootSack, carcass,
//   hanged, gibbet, thorn, deadStem, deadReeds, grave, ladder(foot, top), spike(p, dir), charLump(p, r), stone
// Webs: sheet(a, b, o), sheet4(a, b, c, d, o), fan(apex, a, b, o), orb(a, b, o), strand(a, b, o), cable(a, b, o)
// Things with a state (each returns an object, listed in K.<plural>): curtain, gate, cocoon, fire, totem, cage,
//   banner, puffball, target

const TAU = Math.PI * 2;
const PI = Math.PI;

// ---- ramps and materials ------------------------------------------------------------------------------------------

let mats = null;
function darkMats() {
  if (mats) return mats;
  // dark and cool to light and warm, no pure black and no pure white (as every ramp in this world)
  defineRamp('tdark.pale', ['#353437', '#4b494c', '#636062', '#7d7977', '#97928b', '#aea89d', '#c2bcae', '#d0cbbd']);
  defineRamp('tdark.blood', ['#1a0507', '#2b070a', '#42090d', '#5c0c11', '#781016', '#93161b', '#aa2020']);
  defineRamp('tdark.iron', ['#131316', '#1c1c20', '#27272c', '#333339', '#414147', '#515056', '#626167']);
  defineRamp('tdark.rust', ['#1c110c', '#2b1910', '#3d2314', '#512f19', '#663c1f', '#7a4a27', '#8c5a31']);
  defineRamp('tdark.wood', ['#16100c', '#211811', '#2e2217', '#3c2d1e', '#4b3926', '#5b462f', '#6c5439']);
  defineRamp('tdark.char', ['#0c0b0b', '#121110', '#191716', '#211e1c', '#2a2623', '#35302c']);
  defineRamp('tdark.hide', ['#0f0d0e', '#171415', '#201c1c', '#2b2524', '#372f2c', '#443a35', '#52463f']);
  defineRamp('tdark.flesh', ['#27110e', '#3d1c16', '#57291f', '#72392a', '#8c4b38', '#a25f48']);
  defineRamp('tdark.ash', ['#14110f', '#1d1915', '#27221c', '#322c24', '#3e372d', '#4a4337']);
  defineRamp('tdark.flame', ['#8a2408', '#bb420c', '#e06c14', '#f69a26', '#ffc64e', '#ffe690']);
  defineRamp('tdark.flameCore', ['#e88a1c', '#f8b23a', '#ffd468', '#ffeaa0', '#fff4c8']);
  const P = (o) => makeVaryingMaterial(o);
  const decal = P({ ramp: 'tdark.blood', ramp2: 'tdark.ash', grain: 0.4, mottle: 0.5, mottleScale: 2.4, sunK: 0.4, skyK: 0.3, outline: 0, speckle: 0, snow: 0, tdarkDecal: 1 });
  // laid a hair over the ground: pulled towards the camera in depth so the coarser ground mesh never hides it
  decal.polygonOffset = true;
  decal.polygonOffsetFactor = -2;
  decal.polygonOffsetUnits = -2;
  mats = {
    // bone, silk wrap and egg skin (ramp) with blood on them (ramp2)
    pale: P({ ramp: 'tdark.pale', ramp2: 'tdark.blood', grain: 0.4, mottle: 0.3, mottleScale: 3, wrap: 0.15, sunK: 0.55, skyK: 0.26, outline: 0.9 }),
    // black iron (ramp) and rust (ramp2)
    metal: P({ ramp: 'tdark.iron', ramp2: 'tdark.rust', grain: 0.4, mottle: 0.45, mottleScale: 4, sunK: 0.6, skyK: 0.22, outline: 0.95 }),
    // dark wood (ramp) and char or dead thorn (ramp2)
    wood: P({ ramp: 'tdark.wood', ramp2: 'tdark.char', grain: 0.45, mottle: 0.3, mottleScale: 2.2, pattern: 'streaks', patternSize: [0.3, 1.2], patternAmt: 0.6, sunK: 0.52, skyK: 0.22, outline: 0.9 }),
    // hides and black cloth (ramp) and raw meat (ramp2)
    hide: P({ ramp: 'tdark.hide', ramp2: 'tdark.flesh', grain: 0.5, mottle: 0.35, mottleScale: 4, wrap: 0.15, sunK: 0.5, skyK: 0.24, outline: 0.85 }),
    // the banner's cloth: black with the sign in red, both sides, a little flutter
    banner: P({ ramp: 'tdark.hide', ramp2: 'tdark.blood', grain: 0.35, mottle: 0.2, mottleScale: 4, wrap: 0.3, doubleSide: true, snow: 0, outline: 0.8, sunK: 0.5, skyK: 0.26, flutter: 0.05, windHeight: -0.8, tdarkBanner: 1 }),
    // flames: lit from inside at any hour, the hottest thing in the picture
    flame: P({ ramp: 'tdark.flame', ramp2: 'tdark.flameCore', grain: 0.2, lift: 0.5, sunK: 0.2, skyK: 0.2, outline: 0, speckle: 0, snow: 0, wet: 0, shadowRecv: 0, emissive: [1.0, 0.5, 0.14], emissiveDay: 0.9, emissiveNight: 1.25, glow: 0.75, emissiveFlicker: { kind: 'brazier', amt: 0.3 }, flutter: 0.1, windHeight: -0.4 }),
    decal,
    // (dress2, Dec 7) embers: char with a faint hot glow from inside, breathing (the fallen tower's scorch still warm)
    ember: P({ ramp: 'tdark.char', ramp2: 'tdark.flame', grain: 0.3, mottle: 0.4, mottleScale: 6, sunK: 0.3, skyK: 0.2, outline: 0, speckle: 0, snow: 0, shadowRecv: 0, emissive: [1.0, 0.34, 0.07], emissiveDay: 0.2, emissiveNight: 0.7, glow: 0.4, emissiveFlicker: { kind: 'brazier', amt: 0.45 } }),
  };
  return mats;
}

const G = (g, light = 0, blend = 0) => vary(g, light, blend);
const M4 = (x = 0, y = 0, z = 0, ry = 0, s = 1, rx = 0, rz = 0) => at(x, y, z, ry, s, rx, rz);
const tmpV = new THREE.Vector3();

// ---- web sheets: one mesh per site, a gauze of dithered silk with drawn threads -----------------------------------
//
// A sheet is a patch of silk between anchor points. The shader draws it as pixel art: one art pixel threads (hanging
// threads and sagging cross threads, or the spokes and turns of an orb) over a dithered veil that is thick in
// clots and thin elsewhere, torn at the hem. It takes the moon, the sun and any lamp close by. No shadow, no
// outline. A sheet in a state slot can fall (its anchors cut) or burn away from a point (an ember edge eats it).

const SLOTS = 16;
const SHEET_VERT = /* glsl */ `
in vec2 aUV;
in vec4 aQ; // x state slot, y pattern (0 weave, 1 orb), z how free the vertex is (0 pinned), w the ground under it
in float aD; // how dim (0..1): far sheets sit back
in vec4 aO; // weave: x width, y drop, z thickness + 10 * hem tenths, w seed.  orb: x, y the hub (in aUV metres), z size, w seed
out vec2 vUV;
out vec4 vO;
out vec3 vW;
out vec4 vSt;
out vec3 vBo;
out float vPat;
out float vDim;
uniform float uTime;
uniform vec4 uWind;
uniform vec4 uSt[${SLOTS}];
uniform vec4 uBo[${SLOTS}];
void main() {
  int sl = int(aQ.x + 0.5);
  vec4 st = uSt[sl];
  vec3 p = position;
  float f = st.x;
  // it breathes: the free parts belly in and out
  p += normal * aQ.z * (0.05 + 0.06 * uWind.z) * sin(uTime * 1.1 + aO.w * 5.0 + p.y * 0.8 + p.x * 0.5);
  // the fall: down to the moss, billowing out on the way
  float e = f * f * (3.0 - 2.0 * f);
  p.y = mix(p.y, aQ.w + 0.05 + 0.12 * aQ.z, e);
  p.xz += normal.xz * sin(f * 3.1416) * 0.55 * aQ.z;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vUV = aUV;
  vO = aO;
  vSt = st;
  vBo = uBo[sl].xyz;
  vPat = aQ.y;
  vDim = aD;
  gl_Position = projectionMatrix * viewMatrix * wp;
  if (st.z > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
const SHEET_FRAG = (nl) => /* glsl */ `
precision highp float;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oNormal;
in vec2 vUV;
in vec4 vO;
in vec3 vW;
in vec4 vSt;
in vec3 vBo;
in float vPat;
in float vDim;
uniform float uPass;
uniform float uTime;
uniform float uPPU;
uniform vec2 uPixOrigin;
uniform vec3 uSunTint;
uniform vec3 uShadeTint;
uniform float uSunAmt;
uniform float uSkyAmt;
uniform float uNight;
uniform vec4 uLightPos[${nl}];
uniform vec4 uLightCol[${nl}];
uniform int uLightCount;
uniform vec3 uTone[4];
uniform vec4 uLook; // x brightness, y veil amount, z lamp catch, w thread weight
const int BAYER[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
float bayer4(ivec2 p) {
  return (float(BAYER[(p.y & 3) * 4 + (p.x & 3)]) + 0.5) / 16.0;
}
float h2(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  if (uPass > 0.5) discard;
  ivec2 pix = ivec2(gl_FragCoord.xy) + ivec2(uPixOrigin);
  float by = bayer4(pix);
  float px = 0.56 / max(uPPU, 1.0); // half an art pixel, metres
  float seed = vO.w;
  vec2 uv = vUV;
  float nA = n2(uv * 1.5 + seed * 7.3);
  float nB = n2(uv * 0.5 + seed * 3.1);
  float nC = n2(uv * 4.5 + seed * 1.7);
  float line = 0.0, veil = 0.0, heavy = 0.0;
  // zoomed out the threads would touch: every other one goes
  float lod = uPPU < 11.0 ? 2.0 : 1.0;
  if (vPat > 0.5) {
    // an orb: spokes from the hub, turns that sag between them, a thick hub, a ragged rim
    vec2 d = uv - vO.xy;
    float r = length(d);
    float a = atan(d.y, d.x);
    float nsp = 22.0 / lod;
    float sa = a / 6.2832 * nsp + 0.35 * sin(a * 3.0 + seed);
    float da = abs(fract(sa + 0.5) - 0.5) / nsp * 6.2832;
    float R = vO.z * (0.8 + 0.28 * n2(vec2(a * 1.6 + seed, seed)));
    float spoke = step(r * sin(min(da, 1.5)), px);
    float gap = 0.36 * lod * (0.75 + 0.5 * smoothstep(0.0, vO.z, r));
    float scal = 1.0 - abs(fract(sa) - 0.5) * 2.0; // 1 on a spoke, 0 between
    float rr = (r + gap * 0.32 * (1.0 - scal * scal)) / gap - a / 6.2832;
    float ring = step(abs(fract(rr + 0.5) - 0.5) * gap, px) * step(0.42, r);
    float inside = step(r, R);
    line = max(spoke, ring) * inside;
    // outside the rim only the spokes run on, to their moorings
    line = max(line, spoke * step(R, r) * step(h2(vec2(floor(sa + 0.5), seed)), 0.45));
    veil = inside * (0.05 + 0.3 * smoothstep(0.5, 0.82, nB) + 0.5 * (1.0 - smoothstep(0.15, 0.7, r)));
    heavy = inside * smoothstep(0.6, 0.85, nB);
    // old tears
    float hole = smoothstep(0.7, 0.76, n2(uv * 0.75 + seed * 5.7));
    line *= 1.0 - hole;
    veil *= 1.0 - hole;
  } else {
    // a hung sheet: threads strung along it that sag, a few that hang, a few stays slanting across, a veil that is
    // thick at the top and in clots, in tatters at the hem. All of it warped, so no two threads run true
    vec2 w = uv + (vec2(n2(uv * 0.55 + seed), n2(uv * 0.55 + seed + 17.0)) - 0.5) * 0.8;
    float cp = 0.3 * lod;
    float vv = (w.y + 0.22 * sin(w.x * 0.8 + seed * 2.0)) / cp;
    float keepR = step(h2(vec2(floor(vv + 0.5), seed)), 0.7);
    float dv = abs(fract(vv + 0.5) - 0.5) * cp;
    float sp = 0.45 * lod;
    float sj = (w.x + 0.22 * w.y) / sp;
    float keepC = step(h2(vec2(floor(sj + 0.5), seed + 3.0)), 0.4);
    float ds = abs(fract(sj + 0.5) - 0.5) * sp;
    float dp = 0.8 * lod;
    float dj = (w.x * 0.8 - w.y * 0.6) / dp;
    float keepD = step(h2(vec2(floor(dj + 0.5), seed + 7.0)), 0.4);
    float dd = abs(fract(dj + 0.5) - 0.5) * dp;
    float hemK = floor(vO.z / 10.0) / 10.0;
    float thick = mod(vO.z, 10.0);
    float hem = vO.y * (hemK + (1.0 - hemK) * n2(vec2(uv.x * 0.9 + seed, seed * 2.0)));
    float body = 1.0 - step(hem, uv.y);
    float tail = step(uv.y, hem + 1.1 * h2(vec2(floor(sj + 0.5), seed)));
    line = max(step(dv, px) * keepR * body, max(step(ds, px) * keepC * tail, step(dd, px) * keepD * body));
    float top = 1.0 - smoothstep(0.0, 0.9, uv.y);
    veil = body * (0.07 + 0.34 * smoothstep(0.4, 0.78, nB) + 0.22 * top) * thick;
    heavy = body * smoothstep(0.55, 0.8, nB);
    float hole = smoothstep(0.72, 0.78, n2(uv * 0.6 + seed * 9.1));
    line *= 1.0 - hole * 0.8;
    veil *= 1.0 - hole;
  }
  float cov = max(line * uLook.w, veil * uLook.y) * (1.0 - 0.35 * vDim);
  // falling: it thins as it goes down
  cov *= 1.0 - 0.55 * vSt.x;
  // burning: an ember edge eats outwards from where the fire took
  float ember = 0.0;
  if (vSt.y > 0.0) {
    float bd = distance(vW, vBo) + (n2(vW.xy * 1.7 + vW.z) - 0.5) * 1.1;
    float br = vSt.y * vSt.w;
    if (bd < br) discard;
    ember = 1.0 - smoothstep(0.0, 0.5, bd - br);
    cov = max(cov, ember * 0.9);
  }
  if (cov <= by * 0.98 + 0.01) discard;
  // tone: threads and clots pale, the veil a tone or two down, all a little uneven
  float lv = 0.1 + 1.3 * nA + 0.8 * line + 0.8 * heavy + 0.5 * nC - 1.4 * vDim;
  // lamps close by (a lamp pool's falloff, no facing: silk catches light from any side)
  vec3 lc = vec3(0.0);
  for (int i = 0; i < ${nl}; i++) {
    if (i >= uLightCount) break;
    vec3 d = uLightPos[i].xyz - vW;
    float r = uLightPos[i].w;
    float dd = dot(d, d);
    if (dd < r * r) {
      float att = 1.0 - sqrt(dd) / r;
      lc += uLightCol[i].rgb * uLightCol[i].w * att * att;
    }
  }
  float lamp = dot(lc, vec3(0.33));
  lv += min(1.2, lamp * 1.5) * uLook.z;
  lv = clamp(lv, 0.0, 2.999);
  float base = floor(lv);
  float tone = min(base + step(by, fract(lv)), 3.0);
  vec3 c = tone < 0.5 ? uTone[0] : tone < 1.5 ? uTone[1] : tone < 2.5 ? uTone[2] : uTone[3];
  vec3 tint = mix(uShadeTint, uSunTint, 0.35 + 0.25 * uSunAmt);
  float amb = (0.62 + 0.38 * uSkyAmt) * mix(1.0, 0.8, uNight) * uLook.x;
  c = c * tint * amb + c * lc * 0.55 * uLook.z;
  float glow = 0.0;
  if (ember > 0.0) {
    float hot = ember * (0.7 + 0.3 * sin(uTime * 23.0 + vW.x * 9.0 + vW.y * 7.0));
    c = mix(c * (1.0 - 0.7 * ember), vec3(1.0, 0.42, 0.08) * 1.5, hot * hot);
    glow = hot * 0.8;
  }
  oColor = vec4(c, glow);
  oNormal = vec4(0.5, 0.5, 1.0, 0.0);
}
`;

class Sheets {
  constructor(name, H) {
    this.name = name;
    this.H = H;
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.q = [];
    this.o = [];
    this.dim = [];
    this.idx = [];
    this.n = 0;
    this.st = Array.from({ length: SLOTS }, () => new THREE.Vector4(0, 0, 0, 1));
    this.bo = Array.from({ length: SLOTS }, () => new THREE.Vector4());
    this.nslot = 1;
    this.look = new THREE.Vector4(0.9, 1, 1, 1);
    this.mesh = null;
  }
  /** a state slot for sheets that fall or burn together (0 is the static one) */
  slot() {
    return this.nslot < SLOTS ? this.nslot++ : SLOTS - 1;
  }
  /**
   * a patch between four points: p00 and p10 the top edge, p01 and p11 under them (the same point twice makes a fan).
   * o: slot, pattern (0 weave, 1 orb), nu, nv, sag (m, the top edge), belly (m, along the normal), pin ('top' |
   * 'sides' | 'corners'), seed, thick (the veil's weight), hem (0..1: how far down the cloth is whole before the
   * tatters start; 0.5), dim (0..1: a far sheet sits back, darker and thinner), hub [s, v] and size (orb, metres in the sheet),
   * hug (m: every vertex that far over the ground, a web carpet)
   */
  quad(p00, p10, p01, p11, o = {}) {
    const { slot = 0, pattern = 0, nu = 6, nv = 5, sag = 0, belly = 0, pin = 'top', seed = this.n * 0.37 + 0.11, thick = 1, hem = 0.5 } = o;
    const A = new THREE.Vector3(...p00), B = new THREE.Vector3(...p10), C = new THREE.Vector3(...p01), D = new THREE.Vector3(...p11);
    const N = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A).add(new THREE.Vector3().subVectors(D, B)));
    if (N.lengthSq() < 1e-8) N.set(0, 0, 1);
    N.normalize();
    const W = A.distanceTo(B), Hh = (A.distanceTo(C) + B.distanceTo(D)) / 2;
    const hub = o.hub || [W / 2, Hh / 2], size = o.size ?? Math.min(W, Hh) / 2;
    const base = this.n;
    const T = new THREE.Vector3(), Bt = new THREE.Vector3(), P = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv;
        T.lerpVectors(A, B, u);
        T.y -= sag * 4 * u * (1 - u);
        Bt.lerpVectors(C, D, u);
        P.lerpVectors(T, Bt, v);
        const w = pin === 'corners' ? Math.sin(PI * u) * Math.sin(PI * v) : pin === 'sides' ? Math.sin(PI * u) : v * (0.4 + 0.6 * Math.sin(PI * u));
        P.addScaledVector(N, belly * (pin === 'top' ? Math.sin(PI * u) * v : w));
        if (o.hug !== undefined) P.y = this.H(P.x, P.z) + o.hug; // (dress2) a web laid on the ground follows it
        this.pos.push(P.x, P.y, P.z);
        this.nrm.push(N.x, N.y, N.z);
        this.uv.push(u * W, v * Hh);
        this.q.push(slot, pattern, w, o.ground ?? this.H(P.x, P.z));
        this.dim.push(o.dim ?? 0);
        if (pattern) this.o.push(hub[0], hub[1], size, seed);
        else this.o.push(W, Hh, Math.min(9.9, thick) + 10 * Math.round(clamp(hem) * 10), seed);
        this.n++;
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        this.idx.push(a, c, b, b, c, d);
      }
    }
    return slot;
  }
  build(parent) {
    if (!this.n) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('aUV', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aQ', new THREE.Float32BufferAttribute(this.q, 4));
    g.setAttribute('aO', new THREE.Float32BufferAttribute(this.o, 4));
    g.setAttribute('aD', new THREE.Float32BufferAttribute(this.dim, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.boundingSphere.radius += 1.5;
    const nl = U.uLightPos.value.length;
    const tones = ['#39404b', '#687079', '#9ba1a2', '#cfd0c6'].map((h) => new THREE.Vector3(...hexToLinear(h)));
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: SHEET_VERT,
      fragmentShader: SHEET_FRAG(nl),
      side: THREE.DoubleSide,
      uniforms: {
        uPass: U.uPass, uTime: U.uTime, uPPU: U.uPPU, uPixOrigin: U.uPixOrigin, uWind: U.uWind, uSunTint: U.uSunTint, uShadeTint: U.uShadeTint,
        uSunAmt: U.uSunAmt, uSkyAmt: U.uSkyAmt, uNight: U.uNight, uLightPos: U.uLightPos, uLightCol: U.uLightCol, uLightCount: U.uLightCount,
        uSt: { value: this.st }, uBo: { value: this.bo }, uTone: { value: tones }, uLook: { value: this.look },
      },
    });
    const m = new THREE.Mesh(g, mat);
    m.name = `tdark:${this.name}:sheets`;
    this.mesh = m;
    parent.add(m);
    return m;
  }
}

// ---- shapes -------------------------------------------------------------------------------------------------------

/** a lathe round the y axis from rows [[y, r], ...]; cols(i, j, t) -> [light, blend] per vertex; skip(i, j) drops a quad */
function lathe(rows, seg = 10, col = null, skip = null) {
  const pos = [], colr = [], idx = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * TAU;
      pos.push(Math.cos(a) * rows[i][1], rows[i][0], Math.sin(a) * rows[i][1]);
      const c = col ? col(i, j % seg, i / (rows.length - 1)) : [0, 0];
      colr.push(0.5 + c[0], c[1], 0);
    }
  }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      if (skip && skip(i, j)) continue;
      const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

/** a flat ragged patch on the ground (a decal): radius r, n rim points, each vertex on the ground */
function patchGeo(H, x, z, r, { seed = 0, n = 14, rag = 0.35, sx = 1, sz = 1, ry = 0, lift = 0.035, light = 0, blend = 0 } = {}) {
  const pos = [], colr = [], idx = [];
  const cs = Math.cos(ry), sn = Math.sin(ry);
  const P = (lx, lz) => {
    const wx = x + lx * cs + lz * sn, wz = z - lx * sn + lz * cs;
    pos.push(wx, H(wx, wz) + lift, wz);
    colr.push(0.5 + light, blend, 0);
  };
  P(0, 0);
  for (let ring = 1; ring <= 2; ring++) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const k = (ring / 2) * (1 + (ring === 2 ? (vnoise(Math.cos(a) * 1.7 + seed, Math.sin(a) * 1.7 + seed * 0.3, 11) - 0.5) * 2 * rag : 0));
      P(Math.cos(a) * r * k * sx, Math.sin(a) * r * k * sz);
    }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    idx.push(0, 1 + j, 1 + i);
    idx.push(1 + i, 1 + j, 1 + n + i, 1 + j, 1 + n + j, 1 + n + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** a skull's parts into builder b at matrix m (about 0.4 m tall at s = 1; its base at the origin, facing +z) */
function skullParts(b, M, m, { s = 1, horns = false, jaw = true, light = 0 } = {}) {
  const put = (g, mat, l) => b.add(g, mat, m.clone().multiply(l));
  put(G(flat(blob(0.19 * s, { detail: 1, lump: 0.06, seed: 3, squash: 0.92 })), 0.06 + light), M.pale, M4(0, 0.25 * s, -0.02 * s));
  put(G(box(0.2 * s, 0.13 * s, 0.17 * s), 0.02 + light), M.pale, M4(0, 0.02 * s, 0.06 * s)); // the muzzle
  if (jaw) put(G(box(0.17 * s, 0.045 * s, 0.15 * s), -0.08 + light), M.pale, M4(0, -0.035 * s, 0.07 * s, 0, 1, 0.18));
  // the sockets and the nose: dark holes
  for (const sx of [-1, 1]) put(G(boxC(0.075 * s, 0.075 * s, 0.05 * s), -0.3, 1), M.pale, M4(sx * 0.075 * s, 0.24 * s, 0.155 * s));
  put(G(boxC(0.04 * s, 0.05 * s, 0.04 * s), -0.3, 1), M.pale, M4(0, 0.13 * s, 0.15 * s));
  if (horns) {
    for (const sx of [-1, 1]) {
      const pts = [new THREE.Vector3(sx * 0.14 * s, 0.33 * s, -0.02 * s), new THREE.Vector3(sx * 0.34 * s, 0.42 * s, -0.04 * s), new THREE.Vector3(sx * 0.44 * s, 0.66 * s, 0.02 * s)];
      put(G(tube(pts, (t) => 0.055 * s * (1 - 0.8 * t), 5), -0.04 + light), M.pale, M4());
    }
  }
}

/** a long bone along local y (length l), its middle at the origin */
function boneGeo(l = 0.5, r = 0.035) {
  const b = new Builder();
  const mm = {};
  b.add(cyl(r, r, l, 5).translate(0, -l / 2, 0), mm);
  for (const e of [-1, 1]) for (const k of [-1, 1]) b.add(ball(r * 1.55, 5, 4), mm, M4(k * r * 0.7, (e * l) / 2, 0));
  const list = b.parts.get(mm);
  return list;
}

/** a rib cage's parts: a spine along local z, n pairs of ribs arching over it (about 0.7 m long at s = 1) */
function ribParts(b, M, m, { s = 1, n = 5, light = 0, bloody = 0 } = {}) {
  const put = (g, mat, l) => b.add(g, mat, m.clone().multiply(l));
  put(G(cyl(0.035 * s, 0.035 * s, 0.75 * s, 5).rotateX(PI / 2).translate(0, 0.06 * s, 0), -0.05 + light), M.pale, M4(0, 0, -0.375 * s));
  for (let i = 0; i < n; i++) {
    const z = (-0.3 + (0.6 * i) / (n - 1)) * s;
    const r = (0.2 + 0.07 * Math.sin((PI * (i + 0.5)) / n)) * s;
    const g = new THREE.TorusGeometry(r, 0.022 * s, 4, 9, PI * 1.25).rotateZ(-PI * 0.125);
    put(G(g, 0.05 + light, bloody && i % 2 ? 0.8 : 0), M.pale, M4(0, 0.05 * s, z, 0, 1, 0.12));
  }
}

/** a rusted helm's parts (its rim at the origin): 'orc' a crude cap with a spike, 'warden' a tall one with a leaf crest */
function helmParts(b, M, m, { s = 1, kind = 'orc', rust = 0.6 } = {}) {
  const put = (g, mat, l) => b.add(g, mat, m.clone().multiply(l));
  const dome = new THREE.SphereGeometry(0.2 * s, 8, 5, 0, TAU, 0, PI / 2);
  if (kind === 'orc') {
    put(G(flat(dome), 0, rust), M.metal, M4(0, 0, 0, 0, [1, 0.95, 1.05]));
    put(G(cyl(0.215 * s, 0.215 * s, 0.05 * s, 8), -0.1, rust * 0.6), M.metal, M4());
    put(G(cone(0.05 * s, 0.2 * s, 4), 0.1, 0), M.metal, M4(0, 0.17 * s, 0));
    put(G(box(0.05 * s, 0.14 * s, 0.03 * s), -0.05, rust), M.metal, M4(0, -0.12 * s, 0.2 * s)); // the nose bar
  } else {
    put(G(dome, 0.4, rust * 0.5), M.metal, M4(0, 0, 0, 0, [0.95, 1.3, 1.05]));
    put(G(cyl(0.2 * s, 0.21 * s, 0.04 * s, 8), 0.1, rust * 0.3), M.metal, M4());
    put(G(box(0.035 * s, 0.2 * s, 0.26 * s), 0.5, 0), M.metal, M4(0, 0.12 * s, -0.06 * s, 0, 1, -0.5)); // the leaf crest
    for (const sx of [-1, 1]) put(G(box(0.02 * s, 0.16 * s, 0.1 * s), 0.15, rust * 0.4), M.metal, M4(sx * 0.19 * s, -0.14 * s, 0.03 * s)); // cheek leaves
  }
}

/** a carcass's parts hanging down local -y from the origin (about l long): raw meat, ribs showing */
function carcassParts(b, M, m, { l = 1, seed = 1 } = {}) {
  const put = (g, mat, li) => b.add(g, mat, m.clone().multiply(li));
  put(G(blob(0.26 * l, { detail: 1, lump: 0.2, seed, squash: 1.9 }), 0, 1), M.hide, M4(0, -0.55 * l, 0));
  put(G(blob(0.16 * l, { detail: 1, lump: 0.2, seed: seed + 3, squash: 1.2 }), -0.1, 1), M.hide, M4(0.03 * l, -0.98 * l, 0)); // the neck end
  for (const sx of [-1, 1]) put(G(cyl(0.035 * l, 0.06 * l, 0.42 * l, 5), -0.05, 1), M.hide, M4(sx * 0.1 * l, -0.3 * l, 0, 0, 1, 0, sx * 0.25)); // legs to the tie
  // ribs showing down one side, and the wet of it
  for (let i = 0; i < 4; i++) put(G(new THREE.TorusGeometry(0.2 * l, 0.02 * l, 4, 6, PI * 0.8), 0.1), M.pale, M4(0, (-0.42 - i * 0.1) * l, 0.08 * l, PI / 2, 1, PI / 2));
  put(G(blob(0.12 * l, { detail: 0, lump: 0.3, seed: seed + 9, squash: 1.5 }), -0.1, 1), M.pale, M4(0.02 * l, -0.62 * l, 0.2 * l));
}

// the banner's sign, our own: a broken antler (the left beam whole with its tines, the right one snapped off)
const SIGN = [
  '#..#.....',
  '#..#.....',
  '#.##...#.',
  '.##...#..',
  '..##.#...',
  '...##....',
  '...##....',
  '....#....',
  '....#....',
];

// ---- the kit ------------------------------------------------------------------------------------------------------

/** the scene's dark kit (made on first use) */
export function darkKit(ctx) {
  const { scene } = ctx;
  if (scene.userData.tdarkKit) return scene.userData.tdarkKit;
  const K = makeKit(ctx);
  scene.userData.tdarkKit = K;
  return K;
}

function makeKit(ctx) {
  const { scene, world, layout: L, engine } = ctx;
  const M = darkMats();
  const T = ctx.modules?.terrain;
  const drawn = typeof T?.heightAt === 'function' ? T.heightAt : null;
  const H = (x, z) => {
    if (drawn) {
      const h = drawn(x, z);
      if (Number.isFinite(h)) return h;
    }
    return L.height(x, z);
  };
  const fx = new Particles({ capacity: 700, lit: 0, name: 'tdark:fx' });
  scene.add(fx.points);
  const EM = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 1, color: [1, 1, 1], glow: 0, shape: 0, gravity: 0, drag: 0 };
  const COL = {
    silk: hexToLinear('#8f9499'), blood: hexToLinear('#7a0f14'), bloodDark: hexToLinear('#3d070b'), ember: [1.6, 0.62, 0.12], spark: [1.8, 1.1, 0.3],
    spore: hexToLinear('#9a9a52'), sporePale: hexToLinear('#c9c98a'), bone: hexToLinear('#a8a294'), ash: hexToLinear('#3a3530'),
  };
  let rs = 7919;
  const rnd = () => {
    rs = (Math.imul(rs, 1103515245) + 12345) >>> 0;
    return rs / 4294967296;
  };

  const K = {
    M, H, L, fx, COL,
    sites: [],
    anchors: [], flames: [], cocoons: [], curtains: [], totems: [], fires: [], puffballs: [], targets: [], cages: [], banners: [], gates: [],
    dyn: [], // things that move every frame: { update(dt, t) }
    anims: [], // running one-off animations: fn(dt) -> false when done
    solids: [], // footprints, for clearing flora's ground cover
    time: 0,
    lastT: -1,
    emit(id, what, more) {
      world.emit?.('dark', { id, what, ...more });
    },
    /** a puff of n particles at a point. o: color, speed, up, life, gravity, glow, size, spread, drag */
    burst(x, y, z, n, o = {}) {
      const { color = COL.silk, speed = 1.5, up = 1, life = 1.2, gravity = 5, glow = 0, size = 1, spread = 0.15, drag = 0.5, shape = 0 } = o;
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU, s = speed * (0.3 + 0.7 * rnd());
        EM.x = x + (rnd() - 0.5) * spread * 2;
        EM.y = y + (rnd() - 0.5) * spread * 2;
        EM.z = z + (rnd() - 0.5) * spread * 2;
        EM.vx = Math.cos(a) * s;
        EM.vz = Math.sin(a) * s;
        EM.vy = up * (0.3 + 0.9 * rnd());
        EM.life = life * (0.5 + 0.7 * rnd());
        EM.size = size;
        EM.color = color;
        EM.glow = glow;
        EM.shape = shape;
        EM.gravity = gravity;
        EM.drag = drag;
        fx.emit(EM);
      }
    },
    rnd,
    /** run fn(dt) every frame until it returns false */
    run(fn) {
      K.anims.push(fn);
    },
    /** nudge (x, z) off the trails: at least `clear` metres from the nearest one's edge */
    clear(x, z, clear = 0.8) {
      for (let i = 0; i < 16; i++) {
        const p = L.pathAt(x, z);
        const g = p.d - p.w;
        if (g >= clear) break;
        const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1;
        x += (dx / d) * (clear - g + 0.02);
        z += (dz / d) * (clear - g + 0.02);
      }
      return [x, z];
    },
    site(name) {
      const S = makeSite(K, ctx, name);
      K.sites.push(S);
      return S;
    },
    /** every frame (dark.js calls it; safe to call twice) */
    update(dt, t) {
      if (t === K.lastT) return;
      K.lastT = t;
      K.time = t;
      for (let i = 0; i < K.dyn.length; i++) K.dyn[i].update(dt, t);
      for (let i = K.anims.length - 1; i >= 0; i--) {
        if (K.anims[i](dt) === false) K.anims.splice(i, 1);
      }
      fx.update(dt);
    },
    /** clear flora's ground cover from under what was built (call once, after the sites are built) */
    clearGround(extra = null) {
      const F = ctx.modules?.flora;
      if (!F?.clearGround) return 0;
      const S = K.solids;
      return F.clearGround((x, z) => {
        for (let i = 0; i < S.length; i++) {
          const c = S[i];
          const dx = x - c.x, dz = z - c.z;
          if (dx * dx + dz * dz < c.r * c.r) return true;
        }
        return extra ? extra(x, z) : false;
      });
    },
    stats() {
      let tris = 0, draws = 0;
      const count = (o) => {
        o?.traverse?.((m) => {
          if (!(m.isMesh || m.isLineSegments || m.isPoints) || !m.geometry || !m.visible) return;
          draws++;
          if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
        });
      };
      for (const S of K.sites) count(S.group);
      count(fx.points);
      return { triangles: Math.round(tris), draws, sites: K.sites.length, anchors: K.anchors.length, flames: K.flames.length, lights: K.fires.length };
    },
  };
  K.engine = engine;
  return K;
}

function makeSite(K, ctx, name) {
  const { scene, world, layout: L, engine } = ctx;
  const { M, H } = K;
  const b = new Builder();
  const decals = [];
  const group = new THREE.Group();
  group.name = `tdark:${name}`;
  const sheets = new Sheets(name, H);
  const silk = new Silk({ name: `tdark:${name}`, base: '#c9cdc8', glint: 1.2, lamp: 1.3, body: 1.9, cap: 64 });
  const rng = new Rng(9001 + name.length * 131 + name.charCodeAt(0));
  const Y = (x, z, o) => (o && o.y !== undefined ? o.y : H(x, z));
  const mesh1 = (builder, nm, cast = true) => {
    const g = builder.build({ name: nm, castShadow: cast });
    return g;
  };
  const anchor = (a) => {
    K.anchors.push(a);
    return a;
  };

  const S = {
    name, b, group, sheets, silk, rng, K,

    // ---- bones ----
    skull(x, z, o = {}) {
      skullParts(b, M, M4(x, Y(x, z, o), z, o.ry ?? rng.float(0, TAU), 1, o.rx ?? 0, o.rz ?? 0), o);
    },
    bone(x, z, o = {}) {
      const l = o.l ?? rng.float(0.35, 0.6);
      const m = M4(x, Y(x, z, o) + 0.05, z, o.ry ?? rng.float(0, TAU), 1, o.rx ?? PI / 2 + rng.float(-0.15, 0.15), 0);
      for (const g of boneGeo(l, o.r ?? 0.035)) b.add(G(g, rng.float(-0.06, 0.08), o.bloody ? 0.7 : 0), M.pale, m);
    },
    ribCage(x, z, o = {}) {
      ribParts(b, M, M4(x, Y(x, z, o), z, o.ry ?? rng.float(0, TAU), 1, o.rx ?? 0, o.rz ?? 0), o);
    },
    /** a heap of bones: o.r (m), o.n bones, o.skulls, o.ribs, o.bloody */
    bonePile(x, z, o = {}) {
      const { r = 0.8, n = 8, skulls = 1, ribs = 1, bloody = 0 } = o;
      for (let i = 0; i < n; i++) {
        const a = rng.float(0, TAU), d = r * Math.sqrt(rng.next());
        S.bone(x + Math.cos(a) * d, z + Math.sin(a) * d, { bloody: rng.next() < bloody });
      }
      for (let i = 0; i < ribs; i++) {
        const a = rng.float(0, TAU), d = r * 0.4 * rng.next();
        S.ribCage(x + Math.cos(a) * d, z + Math.sin(a) * d, { s: rng.float(0.8, 1.15), rz: rng.float(-0.5, 0.5), bloody: bloody > 0.3 });
      }
      for (let i = 0; i < skulls; i++) {
        const a = rng.float(0, TAU), d = r * rng.float(0.2, 0.8);
        S.skull(x + Math.cos(a) * d, z + Math.sin(a) * d, { s: rng.float(0.95, 1.2), rz: rng.float(-0.4, 0.4), ry: rng.float(-0.6, 1.4) });
      }
      K.solids.push({ x, z, r: r + 0.2 });
    },
    helm(x, z, o = {}) {
      helmParts(b, M, M4(x, Y(x, z, o) + (o.lift ?? 0.02), z, o.ry ?? rng.float(0, TAU), 1, o.rx ?? rng.float(-0.5, 0.5), o.rz ?? rng.float(-0.6, 0.6)), o);
    },
    /** a spear stuck in the ground (o.broken: a snapped shaft), leaning o.lean radians */
    spear(x, z, o = {}) {
      const { l = o.broken ? 0.9 : 2.1, lean = rng.float(0.1, 0.4), ry = rng.float(0, TAU) } = o;
      const m = M4(x, Y(x, z, o) - 0.1, z, ry, 1, lean, 0);
      b.add(G(cyl(0.03, 0.035, l, 5), 0.05), M.wood, m);
      if (o.broken) b.add(G(cone(0.04, 0.12, 4), 0.2), M.wood, m.clone().multiply(M4(0, l, 0, 0, 1, 0.3)));
      else b.add(G(cone(0.07, 0.3, 4), 0.1, o.rust ?? 0.5), M.metal, m.clone().multiply(M4(0, l, 0, 0, [1, 1, 0.4])));
    },

    // ---- blood and ash on the ground (decals) ----
    bloodPool(x, z, r = 0.6, o = {}) {
      decals.push(patchGeo(H, x, z, r, { seed: rng.float(0, 99), rag: 0.4, light: o.light ?? 0, blend: 0, sx: o.sx ?? 1, sz: o.sz ?? rng.float(0.7, 1), ry: o.ry ?? rng.float(0, TAU) }));
      K.solids.push({ x, z, r: r * 1.15 });
      if (o.splats !== 0) {
        for (let i = 0; i < (o.splats ?? 3); i++) {
          const a = rng.float(0, TAU), d = r * rng.float(1.1, 1.7);
          decals.push(patchGeo(H, x + Math.cos(a) * d, z + Math.sin(a) * d, r * rng.float(0.1, 0.22), { seed: rng.float(0, 99), n: 7, rag: 0.3, light: -0.05 }));
        }
      }
    },
    /** a drag mark: a ragged smear of blood from (x0, z0) to (x1, z1), w wide */
    dragMark(x0, z0, x1, z1, w = 0.4) {
      const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(l / 0.9));
      const ry = Math.atan2(-(z1 - z0), x1 - x0);
      for (let i = 0; i < n; i++) {
        if (rng.next() < 0.18) continue; // it skips where the load was lifted
        const t = (i + 0.5) / n;
        const j = rng.float(-0.15, 0.15);
        K.solids.push({ x: lerp(x0, x1, t), z: lerp(z0, z1, t), r: 0.6 });
        decals.push(patchGeo(H, lerp(x0, x1, t) + j, lerp(z0, z1, t) + j, 0.62, { seed: rng.float(0, 99), n: 9, rag: 0.45, sx: 1, sz: (w / 1.2) * rng.float(0.6, 1.1), ry: ry + rng.float(-0.15, 0.15), light: -0.12 - 0.1 * t }));
      }
    },
    /** trampled, ashy ground (the camp's floor) */
    ashFloor(x, z, r = 3, o = {}) {
      decals.push(patchGeo(H, x, z, r, { seed: rng.float(0, 99), n: 28, rag: 0.16, lift: 0.02, light: o.light ?? 0, blend: 1, sx: o.sx ?? 1, sz: o.sz ?? 1, ry: o.ry ?? 0 }));
    },
    /**
     * (dress2, Dec 7) a wide fouled floor: one ground-hugging decal over r metres, ragged at its edge, its value and
     * its blood or ash mottled by o.tone(x, z, u) -> [light, blend] (u 0 at the centre, 1 at the rim). o.rag, o.seed,
     * o.step (ring spacing, m), o.clear (false: leave flora's cover). No collider.
     */
    floor(x, z, r, o = {}) {
      const { rag = 0.3, seed = rng.float(0, 99), step = 0.55, sx = 1, sz = 1, ry = 0, lift = 0.04 } = o;
      const tone = o.tone || ((px, pz, u) => [-0.3 + 0.12 * vnoise(px * 0.6, pz * 0.6, seed), 1 - 0.6 * smoothstep(0.55, 0.8, vnoise(px * 0.35 + 7, pz * 0.35, seed + 3)) * (1 - u)]);
      const nr = Math.max(2, Math.ceil(r / step)), na = Math.max(16, Math.round((TAU * r) / 0.9));
      const cs = Math.cos(ry), sn = Math.sin(ry);
      const pos = [], colr = [], idx = [];
      const edge = [];
      for (let j = 0; j < na; j++) {
        const a = (j / na) * TAU;
        edge.push(1 + (vnoise(Math.cos(a) * 1.9 + seed, Math.sin(a) * 1.9 + seed * 0.7, 13) - 0.5) * 2 * rag);
      }
      const P = (lx, lz, u) => {
        const wx = x + lx * cs + lz * sn, wz = z - lx * sn + lz * cs;
        pos.push(wx, H(wx, wz) + lift, wz);
        const [l, bl] = tone(wx, wz, u);
        colr.push(0.5 + l, clamp(bl), 0);
      };
      P(0, 0, 0);
      for (let i = 1; i <= nr; i++) {
        for (let j = 0; j < na; j++) {
          const a = (j / na) * TAU, k = (i / nr) * (i === nr ? edge[j] : lerp(1, edge[j], i / nr));
          P(Math.cos(a) * r * k * sx, Math.sin(a) * r * k * sz, i / nr);
        }
      }
      for (let j = 0; j < na; j++) idx.push(0, 1 + ((j + 1) % na), 1 + j);
      for (let i = 1; i < nr; i++) {
        const r0 = 1 + (i - 1) * na, r1 = 1 + i * na;
        for (let j = 0; j < na; j++) {
          const j1 = (j + 1) % na;
          idx.push(r0 + j, r0 + j1, r1 + j, r0 + j1, r1 + j1, r1 + j);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      decals.push(g);
      if (o.clear !== false) K.solids.push({ x, z, r: r * Math.max(sx, sz) });
    },
    /** a scorch on the ground */
    scorch(x, z, r = 0.8) {
      decals.push(patchGeo(H, x, z, r, { seed: rng.float(0, 99), n: 12, rag: 0.4, lift: 0.045, light: -0.3, blend: 1 }));
      K.solids.push({ x, z, r: r * 1.1 });
    },

    // ---- the spiders' ----
    /** a clutch of egg sacs: o.n sacs of about o.r, on the ground or at o.y (hung) */
    eggSacs(x, z, o = {}) {
      const { n = 4, r = 0.32 } = o;
      const y0 = Y(x, z, o);
      for (let i = 0; i < n; i++) {
        const a = rng.float(0, TAU), d = i ? r * rng.float(0.9, 1.6) : 0;
        const rr = r * rng.float(0.65, 1.1);
        const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        const py = (o.y !== undefined ? y0 + rng.float(-0.2, 0.2) : H(px, pz)) + rr * 0.7;
        b.add(G(blob(rr, { detail: 1, lump: 0.1, seed: i * 3.1 + x, squash: 1.1 }), 0.12), M.pale, M4(px, py, pz));
        // the dark of what is inside showing through, and a web skirt
        for (let k = 0; k < 3; k++) {
          const q = rng.float(0, TAU), e = rng.float(-0.3, 0.6);
          b.add(G(ball(rr * 0.2, 5, 4), -0.2, 0.85), M.pale, M4(px + Math.cos(q) * Math.cos(e) * rr * 0.88, py + Math.sin(e) * rr * 0.9, pz + Math.sin(q) * Math.cos(e) * rr * 0.88));
        }
        if (o.y === undefined) S.fan([px, py + rr * 0.6, pz], [px + rr * 1.5, H(px + rr * 1.5, pz) + 0.03, pz + rr * 0.6], [px - rr * 1.2, H(px - rr * 1.2, pz + rr) + 0.03, pz + rr * 1.3], { thick: 1.6, nu: 2, nv: 2 });
      }
      K.solids.push({ x, z, r: r * 2.2 });
    },

    // ---- the orcs' ----
    /**
     * a wall of sharpened stakes along a polyline pts [[x, z], ...]. o: h, step, lean (radians, away from o.centre
     * [x, z]), gaps [[x, z, r], ...] left open (a gate), collide. Stakes at the rim or in water are left out.
     */
    stakeWall(pts, o = {}) {
      const { h = 2.0, step = 0.42, lean = 0.22, gaps = [], centre = null, collide = true } = o;
      // (dress2, Dec 7) o.pale: fresh-cut pale points and a pale rope lashing, so a wall reads on dark moss at night;
      // o.rags: every so many stakes a rust-red rag tied on, and a band of the same red daubed across the wall
      const pale = !!o.pale, rags = o.rags ?? 0;
      let acc = 0, last = null, railA = null, nst = 0;
      const place = (x, z, dx, dz) => {
        if (L.edgeDist(x, z) < 0.9 || L.waterDepthAt(x, z) > 0.05) return (railA = null);
        for (const g of gaps) if (Math.hypot(x - g[0], z - g[1]) < g[2]) return (railA = null);
        const y = H(x, z);
        const hh = h * rng.float(0.82, 1.15), r = rng.float(0.085, 0.125);
        let ox = -dz, oz = dx;
        if (centre && (x - centre[0]) * ox + (z - centre[1]) * oz < 0) (ox = -ox), (oz = -oz);
        const ry = Math.atan2(ox, oz);
        const m = M4(x, y - 0.15, z, ry, 1, lean + rng.float(-0.08, 0.08), rng.float(-0.1, 0.1));
        b.add(G(cyl(r * 0.85, r, hh, 6), rng.float(-0.08, 0.08), rng.next() < 0.2 ? 0.5 : 0), M.wood, m);
        if (pale) b.add(G(cone(r * 0.86, 0.38, 6), rng.float(-0.12, 0.02)), M.pale, m.clone().multiply(M4(0, hh - 0.02, 0)));
        else b.add(G(cone(r * 0.85, 0.34, 6), 0.16), M.wood, m.clone().multiply(M4(0, hh, 0)));
        nst++;
        if (rags && nst % rags === 0) {
          // a rag of rust-red cloth knotted under the point, its tail hanging
          b.add(G(boxC(r * 2.3, 0.14, r * 2.3), 0.28, 1), M.hide, m.clone().multiply(M4(0, hh * 0.86, 0, rng.float(0, 1))));
          b.add(G(box(0.16, 0.5, 0.02), 0.22, 1), M.hide, m.clone().multiply(M4(r * 0.9, hh * 0.86 - 0.5, 0, 0.3, 1, 0, rng.float(-0.2, 0.2))));
        }
        if (rags) b.add(G(boxC(r * 2.15, 0.16, r * 2.15), 0.2 + rng.float(-0.06, 0.06), 1), M.hide, m.clone().multiply(M4(0, hh * 0.42 + rng.float(-0.04, 0.04), 0))); // the daub
        if (collide && (!last || Math.hypot(x - last[0], z - last[1]) > 0.45)) {
          world.addCollider({ x, z, r: 0.26, top: y + hh * 0.9, kind: 'stakes' });
          last = [x, z];
        }
        // the lashing rail from the stake before
        const top = [x + ox * Math.sin(lean) * hh * 0.55, y + hh * 0.55, z + oz * Math.sin(lean) * hh * 0.55];
        if (railA) {
          const pA = new THREE.Vector3(...railA), pB = new THREE.Vector3(...top);
          const len = pA.distanceTo(pB);
          const mm = new THREE.Matrix4().lookAt(pA, pB, new THREE.Vector3(0, 1, 0)).setPosition(pA.lerp(pB, 0.5));
          if (pale) b.add(G(boxC(0.07, 0.08, len + 0.1), -0.08), M.pale, mm);
          else b.add(G(boxC(0.06, 0.07, len + 0.1), -0.1), M.wood, mm);
        }
        railA = top;
        K.solids.push({ x, z, r: 0.45 });
      };
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
        while (acc < l) {
          place(ax + dx * acc, az + dz * acc, dx, dz);
          acc += step * rng.float(0.85, 1.15);
        }
        acc -= l;
      }
    },
    /** a skull on a pike. o.h, o.lean, o.horns */
    skullPike(x, z, o = {}) {
      const { h = 2.3, lean = rng.float(-0.12, 0.12), ry = rng.float(-0.5, 1.2) } = o;
      const y = Y(x, z, o);
      const m = M4(x, y - 0.1, z, ry, 1, lean, rng.float(-0.08, 0.08));
      b.add(G(cyl(0.035, 0.05, h, 5), 0.02), M.wood, m);
      skullParts(b, M, m.clone().multiply(M4(0, h - 0.12, 0, 0, 1, 0.15)), { s: o.s ?? 1.15, horns: o.horns });
      b.add(G(box(0.07, 0.3, 0.03), -0.05, 0.9), M.pale, m.clone().multiply(M4(0, h - 0.42, 0.05))); // what ran down the pole
      K.solids.push({ x, z, r: 0.25 });
    },
    /** the chopping block: a stump of wood with a cleaver in it, wet */
    choppingBlock(x, z, o = {}) {
      const y = Y(x, z, o), ry = o.ry ?? 0.4;
      b.add(G(flat(cyl(0.42, 0.48, 0.55, 9)), -0.02), M.wood, M4(x, y - 0.05, z, ry));
      b.add(G(cyl(0.4, 0.4, 0.03, 9), -0.05, 0.85), M.pale, M4(x, y + 0.5, z, ry)); // the wet top
      for (let i = 0; i < 4; i++) b.add(G(box(0.05, rng.float(0.15, 0.35), 0.02), -0.1, 0.9), M.pale, M4(x + Math.cos(ry + i * 1.4) * 0.43, y + 0.2, z - Math.sin(ry + i * 1.4) * 0.43, ry + i * 1.4 + PI / 2));
      // the cleaver: a black blade, a wrapped grip
      const m = M4(x + 0.08, y + 0.5, z, ry + 0.6, 1, 0, -0.35);
      b.add(G(box(0.03, 0.3, 0.22), 0.12, 0.15), M.metal, m);
      b.add(G(cyl(0.028, 0.028, 0.3, 5), 0, 0), M.hide, m.clone().multiply(M4(0, 0.28, -0.08)));
      // a bone or two left on it
      S.bone(x - 0.12, z + 0.1, { y: y + 0.5, bloody: true, l: 0.4 });
      world.addCollider({ x, z, r: 0.48, top: y + 0.55, kind: 'block' });
      K.solids.push({ x, z, r: 0.7 });
    },
    bedroll(x, z, o = {}) {
      const y = Y(x, z, o), ry = o.ry ?? rng.float(0, TAU);
      b.add(G(box(0.75, 0.08, 1.7), rng.float(0, 0.12)), M.hide, M4(x, y, z, ry));
      b.add(G(cyl(0.16, 0.16, 0.78, 7).rotateZ(PI / 2), 0.14), M.hide, M4(x - Math.sin(ry) * 0.75, y + 0.16, z - Math.cos(ry) * 0.75, ry));
      b.add(G(box(0.7, 0.05, 0.5), -0.12), M.hide, M4(x + Math.sin(ry) * 0.3, y + 0.08, z + Math.cos(ry) * 0.3, ry + 0.2));
      K.solids.push({ x, z, r: 0.9 });
    },
    /** a loot sack: hide, tied, o.spill: what fell out (a helm, a bone) */
    lootSack(x, z, o = {}) {
      const y = Y(x, z, o), s = o.s ?? rng.float(0.8, 1.15);
      b.add(G(blob(0.36 * s, { detail: 1, lump: 0.2, seed: x * 3.3, squash: 0.95, flatBottom: 0.5 }), rng.float(0.08, 0.2)), M.hide, M4(x, y + 0.2 * s, z, rng.float(0, TAU)));
      b.add(G(cyl(0.07 * s, 0.11 * s, 0.14 * s, 6), 0.25), M.hide, M4(x, y + 0.5 * s, z, 0, 1, 0.3));
      if (o.spill) {
        S.helm(x + 0.5, z + 0.25, { kind: 'warden', rust: 0.1 });
        S.bone(x - 0.4, z + 0.4);
      }
      K.solids.push({ x, z, r: 0.5 });
    },
    /** raw meat on a hook or a spit: hangs down from (x, o.y, z) */
    carcass(x, z, o = {}) {
      carcassParts(b, M, M4(x, o.y ?? H(x, z) + 1.5, z, o.ry ?? 0, 1, o.rx ?? 0, o.rz ?? 0), o);
    },
    /** a hanged thing: a leaning pole with an arm, a rope, and what is left on it; blood under it */
    hanged(x, z, o = {}) {
      const y = Y(x, z, o), ry = o.ry ?? rng.float(0, TAU), h = o.h ?? 3.4;
      const m = M4(x, y - 0.15, z, ry, 1, 0.1, 0);
      b.add(G(cyl(0.07, 0.1, h, 6), 0), M.wood, m);
      b.add(G(cyl(0.05, 0.06, 1.3, 5), 0.05), M.wood, m.clone().multiply(M4(0, h - 0.25, -0.1, 0, 1, PI / 2 - 0.2, 0)));
      const tip = new THREE.Vector3(0, h - 0.02, 1.12).applyMatrix4(m);
      b.add(G(cyl(0.018, 0.018, 0.5, 4), 0.2), M.hide, M4(tip.x, tip.y - 0.5, tip.z));
      carcassParts(b, M, M4(tip.x, tip.y - 0.42, tip.z, ry + 0.5), { l: o.l ?? 1.15, seed: x });
      S.bloodPool(tip.x, tip.z, 0.42, { splats: 2 });
      world.addCollider({ x, z, r: 0.2, kind: 'pole' });
      K.solids.push({ x: tip.x, z: tip.z, r: 0.7 });
    },

    // ---- the wood's ----
    /** a dead thorn bush: black crooked stems with spines */
    thorn(x, z, o = {}) {
      const y = Y(x, z, o), s = o.s ?? rng.float(0.8, 1.3), n = o.n ?? 5;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rng.float(-0.4, 0.4), l = s * rng.float(0.9, 1.7);
        const pts = [];
        let px = 0, py = 0, pz = 0, dirA = a, pitch = rng.float(0.5, 1.1);
        for (let k = 0; k <= 4; k++) {
          pts.push(new THREE.Vector3(px, py, pz));
          dirA += rng.float(-0.7, 0.7);
          pitch += rng.float(-0.45, 0.3);
          px += Math.cos(dirA) * Math.cos(pitch) * l * 0.25;
          pz += Math.sin(dirA) * Math.cos(pitch) * l * 0.25;
          py += Math.abs(Math.sin(pitch)) * l * 0.25 + 0.03;
        }
        b.add(G(tube(pts, (t) => 0.05 * s * (1 - 0.75 * t), 4), rng.float(0, 0.15), 1), M.wood, M4(x, y - 0.05, z));
        for (let k = 1; k < pts.length; k++) {
          const p = pts[k];
          for (let q = 0; q < 2; q++) b.add(G(cone(0.02 * s, 0.17 * s, 3), 0.2, 1), M.wood, M4(x + p.x, y + p.y, z + p.z, rng.float(0, TAU), 1, rng.float(0.8, 1.9), 0));
        }
      }
      if (o.collide !== false) world.addCollider({ x, z, r: 0.35 * s, top: y + s * 1.2, kind: 'thorn' });
      K.solids.push({ x, z, r: 0.6 * s });
    },
    /**
     * a dead grass stem, grey and dry, something for a web to hang from. o.h (m), o.bend [dx, dz] at the tip.
     * Returns pointAt(t) -> [x, y, z] (0 the foot, 1 the tip) and top.
     */
    deadStem(x, z, o = {}) {
      const y = Y(x, z, o), h = o.h ?? 6, bend = o.bend || [rng.float(-0.5, 0.5), rng.float(-0.5, 0.5)], r = o.r ?? 0.11;
      const pointAt = (t) => [x + bend[0] * t * t, y - 0.2 + (h + 0.2) * t, z + bend[1] * t * t];
      const pts = [];
      for (let i = 0; i <= 5; i++) pts.push(new THREE.Vector3(...pointAt(i / 5)));
      b.add(G(tube(pts, (t) => r * (1 - 0.6 * t), 5), 0.22, 0.25), M.wood, M4());
      // a broken dry blade or two hanging off it
      for (let i = 0; i < 2; i++) {
        const t = rng.float(0.3, 0.75), p = pointAt(t), a = rng.float(0, TAU);
        b.add(G(box(0.09, 0.02, h * 0.16), 0.3, 0.2), M.wood, M4(p[0], p[1], p[2], a, 1, 0.9, 0));
      }
      if (o.collide !== false) world.addCollider({ x, z, r: 0.22, kind: 'stem' });
      K.solids.push({ x, z, r: 0.35 });
      return { x, y, z, h, pointAt, top: pointAt(1) };
    },
    /** a flat stone (a stepping stone): its top at o.top */
    stone(x, z, o = {}) {
      const r = o.r ?? 0.6, top = o.top ?? H(x, z) + 0.2;
      // (grey stone: the bone ramp, darker; a flat worn top a foot can find)
      b.add(G(flat(blob(r, { detail: 1, lump: 0.16, seed: x * 1.7 + z, squash: 0.45, flatBottom: 0.35 })), o.light ?? -0.12, 0), o.iron ? M.metal : M.pale, M4(x, top - r * 0.4, z, o.ry ?? rng.float(0, TAU), [1, 1, o.sz ?? rng.float(0.8, 1)]));
    },
    /** a warden's grave: a low mound ringed with stones, a carved stake with the leaf mark, her helm on it, her bow against it */
    grave(x, z, o = {}) {
      const y = Y(x, z, o), ry = o.ry ?? 0, k = o.s ?? 1.4;
      const cs = Math.cos(ry), sn = Math.sin(ry);
      const Lp = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
      // the mound lies behind the stake (local -z), the stake at its head
      const [mx, mz] = Lp(0, -0.8 * k);
      b.add(G(blob(0.62 * k, { detail: 1, lump: 0.14, seed: x + z, squash: 0.36, flatBottom: 0.1 }), 0.1, 0.2), M.wood, M4(mx, H(mx, mz) + 0.05, mz, ry, [0.95, 1, 1.55]));
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU;
        const [px, pz] = Lp(Math.cos(a) * 0.62 * k, -0.8 * k + Math.sin(a) * 0.98 * k);
        b.add(G(flat(blob(rng.float(0.11, 0.17) * k, { detail: 0, lump: 0.2, seed: i, squash: 0.7 })), 0.28), M.pale, M4(px, H(px, pz) + 0.05, pz));
      }
      // the stake: pale carved wood, a leaf cut at its head, notches for her years
      const m = M4(x, y - 0.1, z, ry, k, -0.06, o.tilt ?? rng.float(-0.07, 0.07));
      b.add(G(box(0.2, 1.25, 0.11), 0.1), M.pale, m);
      b.add(G(cone(0.17, 0.34, 4), 0.16), M.pale, m.clone().multiply(M4(0, 1.25, 0, PI / 4, [1, 1, 0.55])));
      for (let i = 0; i < 3; i++) b.add(G(boxC(0.22, 0.03, 0.12), -0.3), M.pale, m.clone().multiply(M4(0, 0.4 + i * 0.13, 0)));
      b.add(G(boxC(0.08, 0.2, 0.03), -0.3), M.pale, m.clone().multiply(M4(0, 0.98, 0.055, 0, 1, 0, 0.5)));
      if (o.helm !== false) helmParts(b, M, m.clone().multiply(M4(0, 1.44, 0, 0.2, 1, 0.12, 0.1)), { kind: 'warden', rust: 0.15, s: 1.2 });
      if (o.bow !== false) {
        // her bow, unstrung, leaning on the stake
        const pts = [];
        for (let i = 0; i <= 6; i++) {
          const t = i / 6 - 0.5;
          pts.push(new THREE.Vector3(0.26 + 0.28 * (1 - 4 * t * t), 0.02 + (t + 0.5) * 1.3, 0.12 + 0.16 * (t + 0.5)));
        }
        b.add(G(tube(pts, (t) => 0.03 + 0.016 * Math.sin(PI * t), 5), 0.3), M.wood, m);
      }
      world.addCollider({ x, z, r: 0.2, kind: 'grave' });
      K.solids.push({ x: mx, z: mz, r: 1.1 * k });
      K.solids.push({ x, z, r: 0.6 });
    },
    /** a crude ladder from foot [x, y, z] to top [x, y, z] */
    ladder(foot, top, o = {}) {
      const A = new THREE.Vector3(...foot), B = new THREE.Vector3(...top);
      const len = A.distanceTo(B), w = o.w ?? 0.55;
      const mm = new THREE.Matrix4().lookAt(A, B, new THREE.Vector3(0, 1, 0)).setPosition(A);
      // lookAt points local -z at the target: rails run along -z
      for (const sx of [-1, 1]) b.add(G(cyl(0.07, 0.085, len, 5).rotateX(-PI / 2), rng.float(0.12, 0.22)), M.wood, mm.clone().multiply(M4(sx * w * 0.5 + rng.float(-0.03, 0.03), 0, 0, 0, 1, 0, 0)));
      const n = Math.floor(len / 0.5);
      for (let i = 1; i <= n; i++) {
        if (rng.next() < 0.12) continue; // a rung gone
        b.add(G(cyl(0.05, 0.05, w + 0.24, 4).rotateZ(PI / 2), 0.2), M.wood, mm.clone().multiply(M4(0, 0.01, -(i * len) / (n + 1), 0, 1, 0, rng.float(-0.12, 0.12))));
      }
    },
    /** a charred lump at p [x, y, z] (burnt scales, burnt wood) */
    charLump(p, r = 0.35, seed = 0) {
      b.add(G(flat(blob(r, { detail: 1, lump: 0.3, seed, squash: 0.55 })), -0.04, 1), M.wood, M4(p[0], p[1], p[2], seed * 1.3));
    },
    /** an iron spike driven in at p [x, y, z], pointing along dir [x, y, z] */
    spike(p, dir, o = {}) {
      const l = o.l ?? 0.9, r = o.r ?? 0.07;
      const d = new THREE.Vector3(...dir).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), q, new THREE.Vector3(1, 1, 1));
      b.add(G(cone(r, l, 4), o.light ?? 0.08, o.rust ?? 0.35), M.metal, m);
      b.add(G(cyl(r * 1.5, r * 1.5, 0.05, 5), 0, 0.7), M.metal, m);
    },

    /**
     * a gibbet: a post with an arm, for hanging things from. { h, arm (m), ry (the arm points along (sin ry, cos ry)) }
     * Returns { tip: [x, y, z] } (the arm's end, where the rope is tied).
     */
    gibbet(x, z, o = {}) {
      const y = Y(x, z, o), h = o.h ?? 4.2, arm = o.arm ?? 1.8, ry = o.ry ?? 0;
      const m = M4(x, y - 0.2, z, ry, 1, 0.03, 0);
      b.add(G(flat(cyl(0.085, 0.13, h + 0.2, 6)), 0), M.wood, m);
      b.add(G(cyl(0.06, 0.075, arm + 0.25, 5).rotateX(PI / 2).translate(0, 0, -0.2), 0.05), M.wood, m.clone().multiply(M4(0, h, 0, 0, 1, -0.08, 0)));
      b.add(G(cyl(0.04, 0.05, 1.25, 5), -0.05), M.wood, m.clone().multiply(M4(0, h - 0.95, 0.08, 0, 1, 0.8, 0))); // the brace
      b.add(G(cyl(0.02, 0.02, 0.22, 4), 0.2, 1), M.wood, m.clone().multiply(M4(0, h - 0.05, arm * 0.96, 0, 1, 0, 0)));
      const tip = new THREE.Vector3(0, h + arm * 0.08, arm * 0.96).applyMatrix4(m);
      if (o.collide !== false) world.addCollider({ x, z, r: 0.2, top: y + h, kind: 'pole' });
      K.solids.push({ x, z, r: 0.4 });
      return { tip: tip.toArray() };
    },
    /** a clump of dead reeds, black and broken. { n, h } */
    deadReeds(x, z, o = {}) {
      const { n = 7, h = 2.2, r = 0.5 } = o;
      for (let i = 0; i < n; i++) {
        const a = rng.float(0, TAU), d = r * Math.sqrt(rng.next());
        const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        const y = Math.min(H(px, pz), o.y ?? 1e9);
        const hh = h * rng.float(0.55, 1.15), lean = rng.float(0.03, 0.3), ry = rng.float(0, TAU);
        const m = M4(px, y - 0.1, pz, ry, 1, lean, 0);
        const li = rng.float(-0.05, 0.2);
        if (rng.next() < 0.35) {
          // snapped: the top hangs down
          const k = rng.float(0.4, 0.7);
          b.add(G(cyl(0.02, 0.032, hh * k, 4), li, 1), M.wood, m);
          b.add(G(cyl(0.012, 0.02, hh * (1 - k), 4), li, 1), M.wood, m.clone().multiply(M4(0, hh * k, 0, 0, 1, rng.float(1.9, 2.7), 0)));
        } else {
          b.add(G(cyl(0.012, 0.032, hh, 4), li, 1), M.wood, m);
          if (rng.next() < 0.6) b.add(G(cyl(0.05, 0.05, 0.3, 5), li - 0.05, 0.8), M.wood, m.clone().multiply(M4(0, hh - 0.36, 0)));
        }
      }
    },

    // ---- webs ----
    /**
     * a web sheet hung from a to b, dropping o.drop metres (to the ground at most, or to o.floor: a walkway's
     * height). o: sag, belly, thick, hem, slot, seed
     */
    sheet(a, b2, o = {}) {
      const drop = o.drop ?? 3;
      const fl = o.floor;
      const ya = Math.max((fl ?? H(a[0], a[2])) + 0.06, a[1] - drop), yb = Math.max((fl ?? H(b2[0], b2[2])) + 0.06, b2[1] - drop);
      const w = Math.hypot(b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]);
      const real = Math.max(a[1] - ya, b2[1] - yb);
      return sheets.quad(a, b2, [a[0], ya, a[2]], [b2[0], yb, b2[2]], { nu: Math.max(3, Math.round(w / 0.8)), nv: Math.max(3, Math.min(10, Math.round(real / 0.8))), sag: o.sag ?? w * 0.06, belly: o.belly ?? 0.25, ground: fl, ...o });
    },
    /** a sheet between four points (a, b the top edge; c under a, d under b), pinned at its corners unless o.pin */
    sheet4(a, b2, c, d, o = {}) {
      return sheets.quad(a, b2, c, d, { pin: 'corners', nu: 6, nv: 5, belly: 0.3, ...o });
    },
    /** a fan of web from an apex down to the points a and b */
    fan(apex, a, b2, o = {}) {
      return sheets.quad(a, b2, apex, apex, { nu: 4, nv: 3, pin: 'sides', belly: 0.1, ...o });
    },
    /** an orb web in the upright rectangle hung from a to b (o.drop tall); o.hub [s, v] and o.size in its own metres */
    orb(a, b2, o = {}) {
      const drop = o.drop ?? 3;
      const w = Math.hypot(b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]);
      return sheets.quad(a, b2, [a[0], a[1] - drop, a[2]], [b2[0], b2[1] - drop, b2[2]], { pattern: 1, pin: 'corners', nu: Math.max(4, Math.round(w / 0.9)), nv: Math.max(4, Math.round(drop / 0.9)), belly: 0.3, ...o });
    },
    /** one thread from a to b (o.sag metres at the middle) */
    strand(a, b2, o = {}) {
      silk.sag(a, b2, o.sag ?? 0.15, o.steps ?? 6, { w: 0.03, k: o.k ?? 1, rank: o.rank ?? 0 });
    },
    /** a cable: a few threads together from a to b, a narrow band of web along it */
    cable(a, b2, o = {}) {
      const sag = o.sag ?? 0.5;
      for (let i = 0; i < 3; i++) silk.sag([a[0], a[1] - i * 0.07, a[2]], [b2[0], b2[1] - i * 0.07, b2[2]], sag * (1 + i * 0.12), 8, { w: 0.03 });
      if (o.band !== false) sheets.quad(a, b2, [a[0], a[1] - (o.band ?? 0.9), a[2]], [b2[0], b2[1] - (o.band ?? 0.9), b2[2]], { nu: Math.max(4, Math.round(Math.hypot(b2[0] - a[0], b2[2] - a[2]) / 0.9)), nv: 2, sag, belly: 0.1, thick: 1.5, slot: o.slot ?? 0 });
      /** the point at t along the cable (with its sag) */
      return (t) => [lerp(a[0], b2[0], t), lerp(a[1], b2[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b2[2], t)];
    },

    // ---- things with a state ----
    /**
     * a web curtain between two anchors, down to the ground (or to o.floor, a walkway's height): it blocks the way
     * until it falls. { id, a, b, blocks, floor }
     * -> { id, anchors: [{ id, x, y, z, r, kind: 'web', hit(arrow) }, ...], fallen, cuts, fall(), burn(at), collider }
     * One anchor cut: it sags and still blocks. Both: it falls. A lit arrow on either burns it.
     */
    curtain(o) {
      const { id, a, b: b2 } = o;
      const slot = sheets.slot();
      // a wheel of web across the way: an orb from anchor to anchor, down to the ground, its hub at a walker's chest
      {
        const fl = o.floor;
        const ya = (fl ?? H(a[0], a[2])) + 0.05, yb = (fl ?? H(b2[0], b2[2])) + 0.05;
        const w = Math.hypot(b2[0] - a[0], b2[2] - a[2]), hh = (a[1] - ya + b2[1] - yb) / 2;
        sheets.quad(a, b2, [a[0], ya, a[2]], [b2[0], yb, b2[2]], { slot, pattern: 1, nu: 5, nv: 5, sag: 0.2, belly: 0.3, pin: 'top', seed: o.seed, ground: fl, hub: [w * 0.5, hh * 0.52], size: Math.max(w, hh) * 0.6 });
      }
      // moorings up from the anchors
      const dx = b2[0] - a[0], dz = b2[2] - a[2], l = Math.hypot(dx, dz) || 1;
      const mid = [(a[0] + b2[0]) / 2, 0, (a[2] + b2[2]) / 2];
      mid[1] = o.floor ?? H(mid[0], mid[2]);
      // (floor: the curtain hangs over a walkway at that height; dark.js lets walkers on the ground under it pass)
      const collider = o.blocks === false ? null : world.addCollider({ x: mid[0], z: mid[2], hw: l / 2, hd: 0.22, ry: Math.atan2(dz, dx), top: Math.max(a[1], b2[1]) + 0.2, kind: 'curtain', floor: o.floor });
      const st = sheets.st[slot], bo = sheets.bo[slot];
      const C = {
        id, kind: 'curtain', a, b: b2, slot, collider, floor: o.floor, fallen: false, cuts: 0, anchors: [],
        open() {
          if (collider) collider.enabled = false;
          for (const an of C.anchors) an.enabled = false;
        },
        /** it comes down (seconds to fall). Returns false if it was down already. */
        fall(dur = 1.1) {
          if (C.fallen) return false;
          C.fallen = true;
          C.open();
          K.emit(id, 'fall', { x: mid[0], y: mid[1], z: mid[2] });
          K.burst(mid[0], (a[1] + b2[1]) / 2, mid[2], 14, { color: K.COL.silk, speed: 1.2, life: 1.6, gravity: 1.2, spread: l * 0.3 });
          let t = 0;
          K.run((dt) => {
            t += dt;
            st.x = clamp(t / dur);
            return t < dur;
          });
          return true;
        },
        /** it burns away from a point (default its middle) */
        burn(atP = null, dur = 2.2) {
          if (C.burnt) return false;
          C.burnt = C.fallen = true;
          C.open();
          const p = atP || [mid[0], (a[1] + b2[1]) / 2 - 0.5, mid[2]];
          bo.set(p[0], p[1], p[2], 0);
          st.w = Math.hypot(l, Math.max(a[1], b2[1]) - mid[1]) + 1.5;
          K.emit(id, 'burn', { x: p[0], y: p[1], z: p[2] });
          let t = 0;
          K.run((dt) => {
            t += dt;
            st.y = clamp(t / dur);
            if (K.rnd() < dt * 26) K.burst(lerp(a[0], b2[0], K.rnd()), lerp(mid[1], a[1], K.rnd()), lerp(a[2], b2[2], K.rnd()), 1, { color: K.COL.ember, speed: 0.4, up: 1.6, life: 1.4, gravity: -0.6, glow: 1 });
            if (t >= dur) st.z = 1;
            return t < dur;
          });
          return true;
        },
        cut(i, arrow) {
          if (arrow?.lit) return C.burn([arrow.x ?? C.anchors[i].x, arrow.y ?? C.anchors[i].y, arrow.z ?? C.anchors[i].z]);
          if (C.fallen || C.anchors[i].cut) return false;
          C.anchors[i].cut = true;
          C.cuts++;
          if (C.cuts >= 2) return C.fall();
          // one side goes: it sags, and still holds
          K.emit(id, 'sag', { anchor: i });
          let t = 0;
          K.run((dt) => {
            t += dt;
            if (!C.fallen) st.x = 0.3 * smoothstep(0, 0.5, t);
            return t < 0.5 && !C.fallen;
          });
          return true;
        },
      };
      [a, b2].forEach((p, i) => {
        C.anchors.push(anchor({ id: `${id}.${i ? 'b' : 'a'}`, x: p[0], y: p[1], z: p[2], r: 0.45, kind: 'web', of: C, hit: (arrow) => C.cut(i, arrow) }));
        S.strand(p, [p[0] + (i ? 0.25 : -0.25) * (dx / l), p[1] + 0.9, p[2] + (i ? 0.25 : -0.25) * (dz / l)], { sag: 0 });
      });
      K.curtains.push(C);
      return C;
    },
    /**
     * the nest's gate: a great orb web in the rectangle hung from a to b, o.drop tall. { id, a, b, drop, hub, size,
     * collider (one that goes when it has burned), onGone() } -> { id, burn(at), burnt, anchor }
     */
    gate(o) {
      const { id = 'gate', a, b: b2, drop } = o;
      const slot = sheets.slot();
      S.orb(a, b2, { drop, slot, hub: o.hub, size: o.size, belly: o.belly ?? 0.35, seed: o.seed ?? 0.77 });
      const st = sheets.st[slot], bo = sheets.bo[slot];
      const w = Math.hypot(b2[0] - a[0], b2[2] - a[2]);
      const u = (o.hub ? o.hub[0] : w / 2) / w;
      const c = [lerp(a[0], b2[0], u), lerp(a[1], b2[1], u) - (o.hub ? o.hub[1] : drop / 2), lerp(a[2], b2[2], u)];
      const Gt = {
        id, kind: 'gate', slot, burnt: false, centre: c, collider: o.collider || null,
        /** burn it away from a point (default the hub), over dur seconds */
        burn(atP = null, dur = 3.6) {
          if (Gt.burnt) return false;
          Gt.burnt = true;
          Gt.anchor.enabled = false;
          const p = atP || c;
          bo.set(p[0], p[1], p[2], 0);
          st.w = Math.hypot(w, drop) + 1.5;
          K.emit(id, 'burn', { x: p[0], y: p[1], z: p[2] });
          let t = 0;
          K.run((dt) => {
            t += dt;
            st.y = clamp(t / dur);
            // sparks off the burning edge
            const n = K.rnd() < dt * 60 ? 2 : 0;
            for (let i = 0; i < n; i++) {
              const q = K.rnd() * TAU, r = st.y * st.w * 0.95;
              const ex = Math.cos(q) * r, ey = Math.sin(q) * r;
              const px = p[0] + ((b2[0] - a[0]) / w) * ex, pz = p[2] + ((b2[2] - a[2]) / w) * ex, py = p[1] + ey;
              if (py < c[1] - (drop - (o.hub ? o.hub[1] : drop / 2)) || py > a[1] + 0.3 || Math.abs(ex) > w * 0.6) continue;
              K.burst(px, py, pz, 1, { color: K.rnd() < 0.3 ? K.COL.spark : K.COL.ember, speed: 0.5, up: 1.8, life: 1.6, gravity: -0.7, glow: 1 });
            }
            if (t >= dur) {
              st.z = 1;
              if (Gt.collider) Gt.collider.enabled = false;
              o.onGone?.();
              K.emit(id, 'burnt', {});
            }
            return t < dur;
          });
          return true;
        },
      };
      Gt.anchor = anchor({ id, x: c[0], y: c[1], z: c[2], r: o.r ?? Math.min(w, drop) * 0.32, kind: 'web', of: Gt, hit: (arrow) => (arrow?.lit ? Gt.burn([arrow.x ?? c[0], arrow.y ?? c[1], arrow.z ?? c[2]]) : false) });
      K.gates.push(Gt);
      return Gt;
    },
    /**
     * a cocoon on a thread. { id, from: [x, y, z] (where the thread is tied), thread (m), len (m), kind: 'fresh' |
     * 'bloody' | 'torn' (torn open already, bones showing), holds: 'living' | 'husk' | 'old', lying (on the ground at
     * `from`, no thread) } -> { id, holds, kind, anchor (the thread: kind 'thread'), cut(), isCut, pos }
     * cut(): the thread parts, it drops, lands and splits. A living one splits clean (the story takes the warden out
     * of it: event 'split' with holds); a husk spills bones and blood.
     */
    cocoon(o) {
      const { id, from, thread = 1.6, len = 1.8, kind = 'fresh', holds = 'husk' } = o;
      const R = len * 0.25;
      const seed = (o.seed ?? from[0] * 3.1 + from[2] * 1.7) % 50;
      const grp = new THREE.Group();
      grp.name = `tdark:cocoon:${id}`;
      const closed = new THREE.Mesh(cocoonGeo(len, R, kind, seed), M.pale);
      const open = new THREE.Mesh(cocoonGeo(len, R, holds === 'living' ? 'shed' : 'spilt', seed), M.pale);
      // (dress2, Dec 7: a hanging bundle with no shadow read as pasted on. The closed one casts; the open one lies on
      // the ground once cut and needs none. One shadow-pass draw each, only when the light's frustum holds it)
      for (const m of [closed, open]) grp.add(m);
      if (!o.lying) closed.layers.enable(LAYER_SHADOW);
      open.visible = false;
      closed.name = `${grp.name}:closed`;
      open.name = `${grp.name}:open`;
      const top = o.lying ? [from[0], from[1] + R * 0.9, from[2]] : [from[0], from[1] - thread, from[2]];
      grp.position.set(top[0], top[1], top[2]);
      grp.rotation.order = 'YXZ';
      grp.rotation.y = o.ry ?? (kind === 'torn' ? 3.93 : seed);
      if (o.lying) grp.rotation.x = PI / 2;
      group.add(grp);
      let segs = null;
      if (!o.lying) {
        const s0 = silk.n;
        // the thread: two strands twisted, and the knot's stays down onto the cocoon's shoulders
        silk.seg(from, top, { w: 0.02, k: 1.3 });
        silk.seg([from[0] + 0.03, from[1], from[2]], [top[0] + 0.02, top[1], top[2] + 0.02], { w: 0.02, k: 1 });
        segs = [s0, silk.n];
      }
      const ph = seed * 1.7;
      const C = {
        id, kind, holds, group: grp, isCut: false, split: false, lying: !!o.lying,
        pos: grp.position,
        /** the thread parts. Returns false if it was cut already. */
        cut(arrow = null) {
          if (C.isCut) return false;
          C.isCut = true;
          if (C.anchor) C.anchor.enabled = false;
          K.emit(id, 'cut', { holds, lit: !!arrow?.lit, x: grp.position.x, y: grp.position.y, z: grp.position.z });
          if (segs) {
            // the cut ends: a stub stays on the tie, the rest goes down with it
            const stub = [lerp(from[0], top[0], 0.3), lerp(from[1], top[1], 0.3), lerp(from[2], top[2], 0.3)];
            for (let i = segs[0]; i < segs[1]; i++) {
              silk.pos[i * 6 + 3] = stub[0] + (i - segs[0]) * 0.04;
              silk.pos[i * 6 + 4] = stub[1];
              silk.pos[i * 6 + 5] = stub[2];
            }
            silk.rebuild();
          }
          if (C.lying) return C.land(), true;
          let vy = 0, spin = (K.rnd() - 0.5) * 2;
          const gy = world.standHeight ? world.standHeight(grp.position.x, grp.position.z, grp.position.y) : H(grp.position.x, grp.position.z);
          K.run((dt) => {
            vy -= 16 * dt;
            grp.position.y += vy * dt;
            grp.rotation.z += spin * dt;
            if (grp.position.y - len <= gy) {
              // it tips over onto its side
              grp.position.y = gy + len;
              let t = 0;
              const z0 = grp.rotation.z;
              K.run((dt2) => {
                t += dt2 * 3.2;
                const e = Math.min(1, t);
                grp.rotation.x = (PI / 2) * e * e;
                grp.rotation.z = z0 * (1 - e);
                grp.position.y = gy + lerp(len, R * 0.9, e * e);
                if (e >= 1) return C.land(), false;
                return true;
              });
              K.burst(grp.position.x, gy + 0.2, grp.position.z, 8, { color: K.COL.silk, speed: 1.4, life: 0.9 });
              return false;
            }
            return true;
          });
          return true;
        },
        /** it splits where it lies */
        land() {
          if (C.split) return;
          C.split = true;
          closed.visible = false;
          open.visible = true;
          const p = grp.position;
          // where its middle lies
          const mx = p.x - Math.sin(grp.rotation.y) * len * 0.5, mz = p.z - Math.cos(grp.rotation.y) * len * 0.5;
          K.burst(mx, p.y + 0.2, mz, 16, { color: K.COL.silk, speed: 1.8, life: 1.1, spread: 0.3 });
          if (holds !== 'living') {
            K.burst(mx, p.y + 0.2, mz, 26, { color: K.COL.blood, speed: 2.4, up: 2, life: 1.0, gravity: 9, spread: 0.3 });
            K.burst(mx, p.y + 0.2, mz, 8, { color: K.COL.bone, speed: 1.6, up: 2.2, life: 0.9, gravity: 9, size: 2 });
            if (pool) pool.visible = true;
          }
          K.emit(id, 'split', { holds, x: mx, y: p.y, z: mz });
        },
      };
      // what a husk leaves on the ground when it splits (made now, shown then)
      let pool = null;
      if (holds !== 'living') {
        const gx = from[0], gz = from[2];
        const g = patchGeo(H, gx, gz - (o.lying ? 0 : len * 0.4), 0.85, { seed, rag: 0.45, sz: 0.8 });
        pool = new THREE.Mesh(g.index ? g.toNonIndexed() : g, M.decal);
        pool.name = `${grp.name}:pool`;
        pool.visible = false;
        if (!o.onStructure) group.add(pool);
        else pool = null;
      }
      if (!o.lying) {
        C.anchor = anchor({ id, x: (from[0] + top[0]) / 2, y: (from[1] + top[1]) / 2, z: (from[2] + top[2]) / 2, r: Math.max(0.3, thread * 0.4), kind: 'thread', of: C, hit: (arrow) => C.cut(arrow) });
        // it turns a little on its thread
        K.dyn.push({
          update(dt, t) {
            if (C.isCut) return;
            grp.rotation.z = 0.035 * Math.sin(t * 0.9 + ph);
            grp.rotation.x = 0.03 * Math.sin(t * 0.7 + ph * 1.3);
          },
        });
      } else {
        C.anchor = anchor({ id, x: from[0], y: from[1] + R, z: from[2], r: R * 1.4, kind: 'thread', of: C, hit: (arrow) => C.cut(arrow) });
      }
      K.cocoons.push(C);
      return C;
    },
    /**
     * an orc fire: a ring of stones, charred logs, flames, embers, an orange light (the hottest thing in the picture).
     * { id, x, z, r, spit (a kill on a spit over it), light: { radius, intensity } } -> { id, x, y, z, lit(), set(on), light }
     */
    fire(o) {
      const { id = 'fire', x, z, r = 0.55 } = o;
      const y = Y(x, z, o);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + 0.2;
        b.add(G(flat(blob(rng.float(0.14, 0.2), { detail: 0, lump: 0.2, seed: i, squash: 0.75 })), 0.05, 0.1), M.metal, M4(x + Math.cos(a) * (r + 0.16), y + 0.07, z + Math.sin(a) * (r + 0.16), a));
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.5;
        b.add(G(cyl(0.07, 0.09, r * 1.9, 6), -0.05, 0.8), M.wood, M4(x + Math.cos(a) * r * 0.75, y + 0.05, z + Math.sin(a) * r * 0.75, -a - PI / 2, 1, 1.1, 0));
      }
      S.scorch(x, z, r + 0.75);
      if (o.spit) {
        // two forked posts, a skewer, the kill
        const ry = o.spitRy ?? 0.5, hw = r + 0.75, hh = 1.25;
        const ex = Math.cos(ry) * hw, ez = -Math.sin(ry) * hw;
        for (const s of [-1, 1]) {
          const m = M4(x + s * ex, H(x + s * ex, z + s * ez) - 0.1, z + s * ez, ry);
          b.add(G(cyl(0.05, 0.07, hh + 0.1, 5), 0), M.wood, m);
          for (const f of [-1, 1]) b.add(G(cyl(0.03, 0.04, 0.3, 4), 0.05), M.wood, m.clone().multiply(M4(0, hh + 0.05, 0, 0, 1, 0, f * 0.6)));
        }
        b.add(G(cyl(0.025, 0.025, hw * 2 + 0.7, 4).rotateZ(PI / 2).translate(0, 0, 0), 0.1, 0.2), M.metal, M4(x, y + hh + 0.2, z, ry));
        carcassParts(b, M, M4(x - Math.cos(ry) * 0.55, y + hh + 0.2, z + Math.sin(ry) * 0.55, ry, 1, 0, -PI / 2), { l: 1.05, seed: 5 });
      }
      // the flames: three tongues and a core, in one mesh
      const fb = new Builder();
      const tongues = [[0, 0, 1], [0.22, 0.1, 0.72], [-0.2, 0.14, 0.66], [0.05, -0.22, 0.6], [-0.12, -0.14, 0.8]];
      for (const [tx, tz, k] of tongues) {
        fb.add(G(flat(cone(r * 0.44 * k, r * 2.3 * k, 5)), 0, 0), M.flame, M4(tx * r * 1.4, 0, tz * r * 1.4, tx * 9));
        fb.add(G(flat(cone(r * 0.22 * k, r * 1.3 * k, 4)), 0.1, 1), M.flame, M4(tx * r * 1.4, 0.02, tz * r * 1.4, tz * 7));
      }
      const fg = fb.build({ name: `tdark:fire:${id}`, castShadow: false });
      const flame = fg.children[0];
      flame.name = `tdark:fire:${id}.flame`;
      flame.position.set(x, y + 0.1, z);
      group.add(flame);
      const lo = o.light || {};
      const light = engine.addLight?.({ pos: new THREE.Vector3(x, y + 1.0, z), radius: lo.radius ?? 8.5, color: '#ffbc69', intensity: lo.intensity ?? 1.5, flicker: 'brazier', flickerAmt: 0.25, night: false, priority: 1 }) || null;
      if (light) light.tone = 'fire'; // (look fixer 2) an orc fire: orange pool and fill, the hottest (sky-warm.js)
      const seedF = x * 3.7 + z * 1.3;
      const F = {
        id, kind: 'fire', x, y: y + 0.5, z, on: o.on !== false, light, flame,
        lit: () => F.on,
        set(on) {
          F.on = !!on;
          flame.visible = F.on;
          if (light) light.on = F.on;
          K.emit(id, on ? 'lit' : 'out', {});
        },
      };
      F.set = F.set.bind(F);
      flame.visible = F.on;
      if (light) light.on = F.on;
      K.flames.push({ id, x, y: y + 0.5, z, lit: F.lit, of: F });
      let acc = 0;
      // (made once: nothing is allocated while it burns)
      const SPARK = { color: K.COL.spark, speed: 0.35, up: 2.0, life: 1.7, gravity: -0.8, glow: 1, spread: r * 0.5, drag: 0.2 };
      const EMBER = { ...SPARK, color: K.COL.ember };
      K.dyn.push({
        update(dt, t) {
          if (!F.on) return;
          const k = flickerAt('brazier', t, seedF, 0.3);
          flame.scale.set(0.9 + 0.2 * k, 0.55 + 0.6 * k + 0.08 * Math.sin(t * 13 + seedF), 0.9 + 0.2 * k);
          flame.rotation.y = t * 1.7;
          acc += dt * 9;
          while (acc > 1) {
            acc -= 1;
            K.burst(x, y + r * 1.2, z, 1, K.rnd() < 0.4 ? SPARK : EMBER);
          }
        },
      });
      world.addCollider({ x, z, r: r + 0.2, top: y + 0.6, kind: 'fire' });
      K.solids.push({ x, z, r: r + 1.0 });
      K.fires.push(F);
      return F;
    },
    /**
     * an orc totem: a daubed post with a crossbar of bones and a horned skull on top. { id, x, z, ry, h }
     * -> { id, knock(arrow), down, anchor (the skull: kind 'totem') }. knock(): the skull flies off and stays down.
     */
    totem(o) {
      const { id, x, z, ry = 0, h = 2.7 } = o;
      const y = Y(x, z, o);
      const m = M4(x, y - 0.15, z, ry, 1, 0.05, -0.04);
      b.add(G(flat(cyl(0.13, 0.19, h, 7)), 0, 0.1), M.wood, m);
      // daubs of red, a crossbar hung with bones, a strip of black cloth with the sign's red
      for (let i = 0; i < 3; i++) b.add(G(cyl(0.165 - i * 0.012, 0.172 - i * 0.012, 0.13, 7), -0.05, 0.92), M.pale, m.clone().multiply(M4(0, 0.7 + i * 0.5, 0)));
      b.add(G(cyl(0.045, 0.055, 1.5, 5).rotateZ(PI / 2), 0.05), M.wood, m.clone().multiply(M4(0, h - 0.5, 0.04)));
      for (const sx of [-0.62, -0.3, 0.34, 0.66]) {
        const l = rng.float(0.3, 0.55);
        b.add(G(cyl(0.012, 0.012, l * 0.5, 3), 0.2, 1), M.wood, m.clone().multiply(M4(sx, h - 0.5 - l * 0.5, 0.05)));
        for (const g of boneGeo(l * 0.7, 0.03)) b.add(G(g, 0.04), M.pale, m.clone().multiply(M4(sx, h - 0.52 - l * 0.85, 0.05, 0, 1, 0, rng.float(-0.3, 0.3))));
      }
      b.add(G(box(0.34, 0.7, 0.03), 0.1, 1), M.wood, m.clone().multiply(M4(0, h - 1.35, 0.17)));
      b.add(G(box(0.1, 0.34, 0.035), 0, 0.95), M.pale, m.clone().multiply(M4(0.02, h - 1.2, 0.175, 0, 1, 0, 0.3)));
      b.add(G(cone(0.07, 0.3, 4), 0.1), M.wood, m.clone().multiply(M4(0, h, 0)));
      // the skull: its own mesh, so it can be shot off
      const sb = new Builder();
      skullParts(sb, M, M4(0, -0.02, 0), { s: 1.45, horns: true });
      const sg = sb.build({ name: `tdark:totem:${id}` });
      const skull = sg.children[0];
      skull.name = `tdark:totem:${id}.skull`;
      const sp = new THREE.Vector3(0, h + 0.1, 0.02).applyMatrix4(m);
      skull.position.copy(sp);
      skull.rotation.order = 'YXZ';
      skull.rotation.y = ry;
      group.add(skull);
      const Tt = {
        id, kind: 'totem', x, z, down: false, skull,
        /** the skull is shot off. Returns false if it was down already. */
        knock(arrow = null) {
          if (Tt.down) return false;
          Tt.down = true;
          Tt.anchor.enabled = false;
          const dxz = Math.hypot(arrow?.dx ?? 0, arrow?.dz ?? 0);
          let vx = dxz > 0.01 ? (arrow.dx / dxz) * 3.2 : -Math.sin(ry) * 2.6, vz = dxz > 0.01 ? (arrow.dz / dxz) * 3.2 : -Math.cos(ry) * 2.6, vy = 3.4;
          const gy = (px, pz) => H(px, pz) + 0.05;
          let bounces = 0;
          K.burst(sp.x, sp.y + 0.3, sp.z, 10, { color: K.COL.bone, speed: 1.6, up: 2, life: 0.8, gravity: 9, size: 1 });
          K.run((dt) => {
            vy -= 14 * dt;
            skull.position.x += vx * dt;
            skull.position.y += vy * dt;
            skull.position.z += vz * dt;
            skull.rotation.x += 7 * dt;
            skull.rotation.z += 3 * dt;
            const g = gy(skull.position.x, skull.position.z);
            if (skull.position.y <= g) {
              skull.position.y = g;
              if (++bounces >= 3) {
                skull.rotation.x = 0.5;
                skull.rotation.z = 1.2;
                return false;
              }
              vy = -vy * 0.35;
              vx *= 0.5;
              vz *= 0.5;
            }
            return true;
          });
          const downs = K.totems.filter((q) => q.down).length;
          K.emit(id, 'knock', { down: downs, of: K.totems.length });
          if (downs === K.totems.length) K.emit('totems', 'totems', { down: downs });
          return true;
        },
      };
      Tt.anchor = anchor({ id, x: sp.x, y: sp.y + 0.36, z: sp.z, r: 0.42, kind: 'totem', of: Tt, hit: (arrow) => Tt.knock(arrow) });
      world.addCollider({ x, z, r: 0.24, kind: 'totem' });
      K.solids.push({ x, z, r: 0.5 });
      K.totems.push(Tt);
      return Tt;
    },
    /**
     * the rib cage: a cage of great ribs with a door, hung by a rope from `from` [x, y, z]. { id, from, rope (m), ry }
     * -> { id, drop(), dropped, open(), anchor (the rope: kind 'rope'), seat: [x, y, z] (where a prisoner sits),
     *      group }. drop(): the rope parts, it falls, lands, and the door swings open.
     */
    cage(o) {
      const { id = 'cage', from, rope = 1.2, ry = 0 } = o;
      const R = 0.62, Hc = 1.5;
      const grp = new THREE.Group();
      grp.name = `tdark:cage:${id}`;
      const cb = new Builder();
      // its origin is the top ring (the rope's tie); the cage hangs below
      cb.add(G(new THREE.TorusGeometry(0.12, 0.035, 4, 8).rotateX(PI / 2), -0.05), M.pale, M4(0, -0.02, 0));
      const NR = 11;
      for (let i = 0; i < NR; i++) {
        if (i === 0 || i === 1) continue; // the doorway (the door hangs there)
        const a = (i / NR) * TAU;
        const pts = [];
        for (let k = 0; k <= 6; k++) {
          const t = k / 6;
          const rr = R * Math.sin(PI * (0.06 + 0.5 * t)) * (t > 0.8 ? 1 - (t - 0.8) * 0.6 : 1);
          pts.push(new THREE.Vector3(Math.cos(a) * rr, -0.05 - t * Hc, Math.sin(a) * rr));
        }
        cb.add(G(tube(pts, (t) => 0.035 + 0.02 * Math.sin(PI * t), 4), (i % 3) * 0.05 - 0.03, i % 4 === 2 ? 0.35 : 0), M.pale, M4());
      }
      // the floor: a ring of bone and a slab of old hide (bone-pale, bloodied)
      cb.add(G(new THREE.TorusGeometry(R * 0.9, 0.05, 4, 12).rotateX(PI / 2), -0.08), M.pale, M4(0, -Hc - 0.05, 0));
      cb.add(G(cyl(R * 0.9, R * 0.9, 0.05, 10), -0.25, 0.45), M.pale, M4(0, -Hc - 0.09, 0));
      cb.add(G(new THREE.TorusGeometry(R * 0.99, 0.03, 4, 12).rotateX(PI / 2), 0), M.pale, M4(0, -Hc * 0.5, 0));
      const body = cb.build({ name: grp.name }).children[0];
      body.name = `${grp.name}.body`;
      grp.add(body);
      // the door: two ribs and three bars, hinged on the rib beside the doorway
      const db = new Builder();
      const a0 = (2 / NR) * TAU, a1 = -0.5;
      const hx = Math.cos(a0) * R * 0.98, hz = Math.sin(a0) * R * 0.98;
      const ex = Math.cos(a1) * R * 0.98 - hx, ez = Math.sin(a1) * R * 0.98 - hz;
      const dw = Math.hypot(ex, ez);
      for (const t of [0.5, 1]) db.add(G(cyl(0.03, 0.03, Hc * 0.72, 4), 0.06), M.pale, M4(dw * t, -Hc * 0.86, 0));
      for (const yy of [0.2, 0.5, 0.8]) db.add(G(cyl(0.025, 0.025, dw, 4).rotateZ(PI / 2).translate(dw / 2, 0, 0), -0.02, yy === 0.5 ? 0.4 : 0), M.pale, M4(0, -Hc * (0.16 + 0.7 * yy), 0));
      const door = db.build({ name: `${grp.name}.door` }).children[0];
      door.name = `${grp.name}.door`;
      const hinge = new THREE.Group();
      hinge.position.set(hx, 0, hz);
      const doorRy = Math.atan2(-ez, ex);
      hinge.rotation.y = doorRy;
      hinge.add(door);
      grp.add(hinge);
      const top = [from[0], from[1] - rope, from[2]];
      grp.position.set(...top);
      grp.rotation.y = ry;
      group.add(grp);
      const s0 = silk.n;
      silk.seg(from, top, { k: 1.5 });
      silk.seg([from[0] + 0.03, from[1], from[2]], [top[0] + 0.03, top[1], top[2]], { k: 1.2 });
      const Cg = {
        id, kind: 'cage', group: grp, dropped: false, isOpen: false,
        get seat() {
          return [grp.position.x, grp.position.y - Hc - 0.05, grp.position.z];
        },
        open() {
          if (Cg.isOpen) return false;
          Cg.isOpen = true;
          let t = 0;
          K.run((dt) => {
            t += dt * 1.6;
            const e = Math.min(1, t);
            hinge.rotation.y = doorRy - 1.9 * (1 - (1 - e) * (1 - e)) * (1 + 0.12 * Math.sin(e * 9) * (1 - e));
            return e < 1;
          });
          K.emit(id, 'open', {});
          return true;
        },
        /** the rope parts. Returns false if it was down already. */
        drop(arrow = null) {
          if (Cg.dropped) return false;
          Cg.dropped = true;
          Cg.anchor.enabled = false;
          for (let i = s0; i < s0 + 2; i++) {
            silk.pos[i * 6 + 3] = from[0] + (i - s0) * 0.05;
            silk.pos[i * 6 + 4] = from[1] - rope * 0.35;
            silk.pos[i * 6 + 5] = from[2];
          }
          silk.rebuild();
          K.emit(id, 'drop', { lit: !!arrow?.lit });
          const gy = H(top[0], top[2]) + Hc + 0.12;
          let vy = 0, phase = 0, t = 0;
          K.run((dt) => {
            if (phase === 0) {
              vy -= 16 * dt;
              grp.position.y += vy * dt;
              if (grp.position.y <= gy) {
                grp.position.y = gy;
                phase = 1;
                K.burst(top[0], gy - Hc, top[2], 14, { color: K.COL.ash, speed: 2, up: 1, life: 0.7, gravity: 4, spread: 0.5 });
                K.burst(top[0], gy - Hc * 0.5, top[2], 6, { color: K.COL.bone, speed: 1.5, up: 1.5, life: 0.7, gravity: 9 });
                K.emit(id, 'land', { x: top[0], y: gy - Hc, z: top[2] });
              }
              return true;
            }
            // it rocks and settles, leaning
            t += dt;
            grp.rotation.z = 0.16 * Math.exp(-t * 3) * Math.cos(t * 14) + 0.07 * (1 - Math.exp(-t * 4));
            if (t > 0.35 && !Cg.isOpen) Cg.open();
            return t < 1.6;
          });
          return true;
        },
      };
      Cg.anchor = anchor({ id: `${id}.rope`, x: from[0], y: from[1] - rope * 0.5, z: from[2], r: Math.max(0.32, rope * 0.45), kind: 'rope', of: Cg, hit: (arrow) => Cg.drop(arrow) });
      K.cages.push(Cg);
      return Cg;
    },
    /**
     * the Ashmaw banner on a pole: black cloth, a broken antler in red. { id, x, z, h, ry } -> { id, fall(), fallen }
     */
    banner(o) {
      const { id = 'banner', x, z, h = 4.6, ry = 0 } = o;
      const y = Y(x, z, o);
      const m = M4(x, y - 0.2, z, ry, 1, 0.04, 0.03);
      b.add(G(cyl(0.06, 0.09, h, 6), 0), M.wood, m);
      b.add(G(cyl(0.035, 0.04, 1.5, 5).rotateZ(PI / 2).translate(0.62, 0, 0), 0.05), M.wood, m.clone().multiply(M4(0, h - 0.3, 0)));
      skullParts(b, M, m.clone().multiply(M4(0, h - 0.05, 0)), { s: 1.1, horns: true });
      // the cloth: a grid of cells, the sign painted cell by cell; a ragged swallow tail
      const cw = 0.125, cols = SIGN[0].length + 2, rows = SIGN.length + 6;
      const pos = [], colr = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          // the tail: a notch cut up the middle, the corners gnawed
          const fromEnd = rows - 1 - r, mid = Math.abs(c - (cols - 1) / 2);
          if (fromEnd < 3 && mid < 1.6 - fromEnd * 0.5) continue;
          if (fromEnd === 0 && (c === 0 || c === cols - 1)) continue;
          const red = r >= 1 && r - 1 < SIGN.length && c >= 1 && c - 1 < SIGN[0].length && SIGN[r - 1][c - 1] === '#';
          const x0 = c * cw, x1 = x0 + cw, y0 = -r * cw, y1 = y0 - cw;
          pos.push(x0, y0, 0, x0, y1, 0, x1, y0, 0, x1, y0, 0, x0, y1, 0, x1, y1, 0);
          const li = red ? 0.3 : ((r * 7 + c * 3) % 5) * 0.03 - 0.02;
          for (let k = 0; k < 6; k++) colr.push(0.5 + li, red ? 1 : 0, 0);
        }
      }
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      cg.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
      cg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
      cg.computeVertexNormals();
      const cloth = new THREE.Mesh(cg, M.banner);
      cloth.name = `tdark:banner:${id}.cloth`;
      cloth.layers.enable(LAYER_SHADOW);
      const hang = new THREE.Vector3(0.06, h - 0.34, 0.02).applyMatrix4(m);
      cloth.position.copy(hang);
      cloth.rotation.order = 'YXZ';
      cloth.rotation.y = ry;
      group.add(cloth);
      const Bn = {
        id, kind: 'banner', x, z, cloth, fallen: false,
        /** it comes down off its pole and lies in the dirt. Returns false if it was down already. */
        fall() {
          if (Bn.fallen) return false;
          Bn.fallen = true;
          K.emit(id, 'fall', { x, z });
          const gy = H(hang.x, hang.z) + 0.08;
          let t = 0;
          K.run((dt) => {
            t += dt;
            const e = clamp(t / 1.3);
            const q = e * e;
            cloth.position.y = lerp(hang.y, gy, q);
            cloth.rotation.x = -1.45 * smoothstep(0.35, 1, e);
            cloth.rotation.z = 0.35 * Math.sin(e * 5) * (1 - e);
            cloth.position.x = hang.x + Math.sin(ry) * 0.5 * q;
            cloth.position.z = hang.z + Math.cos(ry) * 0.5 * q;
            if (e >= 1) K.burst(cloth.position.x, gy + 0.1, cloth.position.z, 8, { color: K.COL.ash, speed: 1.2, up: 0.6, life: 0.7, gravity: 3 });
            return e < 1;
          });
          return true;
        },
      };
      world.addCollider({ x, z, r: 0.18, kind: 'pole' });
      K.solids.push({ x, z, r: 0.4 });
      K.banners.push(Bn);
      return Bn;
    },
    /**
     * a giant puffball. { id, x, z, r } -> { id, burst(), isBurst, anchor (kind 'puffball') }. burst(): it splits and a
     * cloud of spores rolls out (event 'burst').
     */
    puffball(o) {
      const { id = 'puffball', x, z, r = 1.25 } = o;
      const y = Y(x, z, o);
      const whole = new THREE.Mesh(puffGeo(r, false), M.pale);
      const spent = new THREE.Mesh(puffGeo(r, true), M.pale);
      for (const m of [whole, spent]) {
        m.position.set(x, y, z);
        m.layers.enable(LAYER_SHADOW);
        group.add(m);
      }
      whole.name = `tdark:puffball:${id}`;
      spent.name = `tdark:puffball:${id}.spent`;
      spent.visible = false;
      const col = world.addCollider({ x, z, r: r * 0.85, top: y + r * 1.5, kind: 'puffball' });
      const Pb = {
        id, kind: 'puffball', x, y, z, r, isBurst: false,
        burst() {
          if (Pb.isBurst) return false;
          Pb.isBurst = true;
          Pb.anchor.enabled = false;
          whole.visible = false;
          spent.visible = true;
          col.top = y + r * 0.6;
          K.emit(id, 'burst', { x, y, z });
          K.burst(x, y + r, z, 110, { color: K.COL.spore, speed: 3.2, up: 2.4, life: 6.5, gravity: -0.12, spread: r * 0.5, drag: 1.1, size: 2 });
          K.burst(x, y + r, z, 70, { color: K.COL.sporePale, speed: 1.6, up: 3.4, life: 5, gravity: -0.2, spread: r * 0.4, drag: 0.8 });
          // it goes on smoking a while
          let t = 0;
          K.run((dt) => {
            t += dt;
            if (K.rnd() < dt * 14) K.burst(x, y + r * 0.5, z, 1, { color: K.COL.spore, speed: 0.5, up: 1.6, life: 4, gravity: -0.1, spread: r * 0.3, drag: 0.6 });
            return t < 5;
          });
          return true;
        },
      };
      Pb.anchor = anchor({ id, x, y: y + r * 1.0, z, r: r * 0.95, kind: 'puffball', of: Pb, hit: () => Pb.burst() });
      K.solids.push({ x, z, r: r * 1.2 });
      K.puffballs.push(Pb);
      return Pb;
    },
    /**
     * a weathered archery target carved in bark: rings on a face at p [x, y, z] looking along n [x, y, z].
     * { id, p, n, r } -> { id, x, y, z, r, hit(arrow) -> { ring, bullseye }, hits }
     */
    target(o) {
      const { id = 'target', p, n, r = 0.62 } = o;
      const N = new THREE.Vector3(...n).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), N);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), q, new THREE.Vector3(1, 1, 1));
      // carved rings: pale cut wood and the dark of the old paint, worn; a gouge or two, an old arrow's stub
      const rings = [[1, -0.1, 0], [0.8, 0.12, 0], [0.58, -0.22, 0.55], [0.36, 0.16, 0], [0.15, -0.05, 0.95]];
      rings.forEach(([k, li, bl], i) => b.add(G(cyl(r * k, r * k, 0.03 + i * 0.012, 14), li, bl), M.pale, m));
      b.add(G(cyl(r * 1.12, r * 1.12, 0.025, 14), -0.1, 0.6), M.wood, m.clone().multiply(M4(0, -0.01, 0)));
      b.add(G(box(0.03, 0.03, 0.3), 0.1), M.wood, m.clone().multiply(M4(r * 0.45, 0.02, r * 0.2, 0.4, 1, -0.5, 0)));
      const Tg = {
        id, kind: 'target', x: p[0], y: p[1], z: p[2], r, n: N.toArray(), hits: 0,
        /** an arrow lands: which ring (0 the bullseye, 4 the rim) by where it struck */
        hit(arrow = null) {
          const d = arrow && arrow.x !== undefined ? Math.hypot(arrow.x - p[0], arrow.y - p[1], arrow.z - p[2]) : 0;
          const ring = Math.min(4, Math.floor((d / r) * 5));
          Tg.hits++;
          const res = { ring, bullseye: ring === 0, hits: Tg.hits };
          K.burst(arrow?.x ?? p[0], arrow?.y ?? p[1], arrow?.z ?? p[2], 6, { color: K.COL.bone, speed: 1, up: 0.8, life: 0.5, gravity: 6 });
          K.emit(id, 'hit', res);
          return res;
        },
      };
      Tg.anchor = anchor({ id, x: p[0], y: p[1], z: p[2], r, kind: 'target', of: Tg, hit: (arrow) => Tg.hit(arrow) });
      K.targets.push(Tg);
      return Tg;
    },

    /** merge everything added so far and put it in the scene (once) */
    build() {
      const g = b.build({ name: `tdark:${name}` });
      while (g.children.length) group.add(g.children[0]);
      if (decals.length) {
        const db = new Builder();
        for (const d of decals) db.add(d, M.decal);
        const dg = db.build({ name: `tdark:${name}:decals`, castShadow: false });
        while (dg.children.length) group.add(dg.children[0]);
      }
      sheets.build(group);
      if (silk.n) {
        silk.cap = silk.n;
        silk.build(group);
      }
      scene.add(group);
      S.built = true;
      return group;
    },
  };
  return S;
}

/** a cocoon's geometry, hanging down from the origin: 'fresh' | 'bloody' | 'torn' | 'shed' | 'spilt' */
function cocoonGeo(len, R, kind, seed) {
  const b = new Builder();
  const mm = { vertexColors: true, userData: {} };
  const rows = [];
  const NR = 11, SEG = 10;
  for (let i = 0; i <= NR; i++) {
    const t = i / NR;
    // a blunt foot, a full belly, shoulders, a neck up into the thread's knot
    const r = R * Math.pow(Math.sin(PI * clamp(0.04 + 0.9 * t, 0, 1)), 0.62) * (t > 0.82 ? 1 - (t - 0.82) * 2.6 : 1) * (1 + 0.07 * Math.sin(t * 17 + seed));
    rows.push([-len + t * len * 0.96, Math.max(0.03, r)]);
  }
  const openK = kind === 'torn' || kind === 'shed' || kind === 'spilt';
  const bloody = kind === 'bloody' || kind === 'spilt' || kind === 'torn';
  // the gash is on local -z: the side that turns up when it lies, and faces out when a torn one hangs
  const gash = (i, j) => openK && i >= 2 && i <= 7 && (j === 6 || j === 7 || j === 8 || (j === 9 && i > 3 && i < 7) || (j === 5 && i > 2 && i < 6));
  const col = (i, j, t) => {
    // the wrap: bands of thread, light and dark by turns
    let light = (i % 2 ? 0.07 : -0.05) + (vnoise(j * 1.3 + seed, i * 0.9, 5) - 0.5) * 0.12;
    let blend = 0;
    if (bloody) {
      // it has soaked through from inside, low down, and run
      const soak = 0.46 + 0.22 * vnoise(j * 0.9 + seed * 2, 1.3, 9) - t;
      if (soak > 0) blend = clamp(0.45 + soak * 3);
      if (kind === 'torn' && t < 0.75) blend = Math.max(blend, 0.3 * vnoise(j * 2.1, i * 1.7 + seed, 3));
    }
    if (openK && i >= 1 && i <= 8 && j >= 5) light -= 0.06; // the torn lips
    return [light, blend];
  };
  b.add(lathe(rows, SEG, col, gash), mm);
  // wraps of thread standing off it, slanted
  for (let i = 0; i < 6; i++) {
    const t = 0.14 + i * 0.13;
    const rr = R * Math.pow(Math.sin(PI * clamp(0.04 + 0.9 * t, 0, 1)), 0.62);
    if (openK && i >= 1 && i <= 4) continue;
    b.add(G(new THREE.TorusGeometry(rr * 1.03, 0.022, 3, 10).rotateX(PI / 2), 0.14, 0), mm, M4(0, -len + t * len * 0.96, 0, seed + i, 1, 0.22 * (i % 2 ? 1 : -1), 0.12));
  }
  // the knot
  b.add(G(cyl(0.035, 0.07, len * 0.07, 5), 0.1), mm, M4(0, -len * 0.07, 0));
  if (bloody && kind !== 'torn') {
    // drips off the foot
    for (let i = 0; i < 3; i++) b.add(G(box(0.035, 0.12 + i * 0.07, 0.035), -0.08, 1), mm, M4((i - 1) * 0.07, -len - 0.1 - i * 0.05, 0.04 * (i % 2)));
  }
  if (openK) {
    // the hollow, and what is in it
    const husk = kind !== 'shed';
    b.add(G(blob(R * 0.9, { detail: 1, lump: 0.08, seed, squash: (len * 0.36) / R }), -0.3, husk ? 0.9 : 0.15), mm, M4(0, -len * 0.52, 0, 0, [0.86, 1, 0.86]));
    if (husk) {
      const ang = (7.5 / SEG) * TAU; // the gash's middle
      const ox = Math.cos(ang), oz = Math.sin(ang);
      const inner = new Builder();
      const fake = { pale: mm };
      ribParts(inner, fake, M4(ox * R * 0.42, -len * 0.5, oz * R * 0.42, -ang + PI / 2, 1, PI / 2, 0), { s: R * 2.6, n: 5, bloody: 1 });
      skullParts(inner, fake, M4(ox * R * 0.5, -len * 0.3, oz * R * 0.5, -ang + PI / 2, 1, -0.3, 0), { s: R * 2.4 });
      for (const list of inner.parts.values()) for (const g of list) b.add(g, mm);
      if (kind === 'spilt') {
        // spilled out of it: an arm's bones, and worse
        for (let i = 0; i < 3; i++) for (const g of boneGeo(R * 1.1, 0.03)) b.add(G(g, 0.05, i === 1 ? 0.7 : 0), mm, M4(ox * R * (1.1 + i * 0.3), -len * (0.35 + i * 0.16), oz * R * (1.1 + i * 0.3), i * 1.3, 1, 0.5 + i * 0.4, 0.3));
        b.add(G(blob(R * 0.42, { detail: 0, lump: 0.3, seed: seed + 4, squash: 0.7 }), -0.1, 1), mm, M4(ox * R * 1.05, -len * 0.62, oz * R * 1.05));
      }
    }
  }
  const list = b.parts.get(mm);
  // one geometry, with colours
  const merged = mergeColoured(list);
  return merged;
}

/** merge geometries that all carry position, normal and colour */
function mergeColoured(list) {
  let n = 0;
  const parts = list.map((g) => {
    const q = g.index ? g.toNonIndexed() : g;
    if (!q.attributes.normal) q.computeVertexNormals();
    n += q.attributes.position.count;
    return q;
  });
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const q of parts) {
    const c = q.attributes.position.count;
    pos.set(q.attributes.position.array.subarray(0, c * 3), o * 3);
    nrm.set(q.attributes.normal.array.subarray(0, c * 3), o * 3);
    if (q.attributes.color) col.set(q.attributes.color.array.subarray(0, c * 3), o * 3);
    else for (let i = 0; i < c; i++) col[(o + i) * 3] = 0.5;
    o += c;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

/** a giant puffball (its foot at the origin): whole, or spent (a split, sunken skin) */
function puffGeo(r, spent) {
  const b = new Builder();
  const mm = {};
  if (!spent) {
    // a pear of a thing: a narrow foot, a full round head, its skin cracked into scales, a dark pore on top
    const rows = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const rr = t < 0.3 ? r * (0.42 + 0.5 * (t / 0.3) ** 1.5) : r * Math.sqrt(Math.max(0, 1 - ((t - 0.58) / 0.42) ** 2)) * (t < 0.58 ? 0.92 + 0.08 * ((t - 0.3) / 0.28) : 1);
      rows.push([t * r * 1.75, Math.max(0.02, rr)]);
    }
    b.add(lathe(rows, 14, (i, j) => [0.16 + ((i * 5 + j * 3) % 4) * 0.035 - (i < 4 ? 0.12 : 0) + ((i + j) % 2 && i > 5 ? -0.05 : 0), 0]), mm);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, e = 0.0 + ((i * 37) % 13) * 0.1;
      b.add(G(flat(ball(r * 0.085, 4, 3)), 0.0), mm, M4(Math.cos(a) * Math.cos(e) * r * 0.97, r * 1.02 + Math.sin(e) * r * 0.71, Math.sin(a) * Math.cos(e) * r * 0.97, a));
    }
    b.add(G(cyl(r * 0.2, r * 0.26, 0.08, 7), -0.36, 0), mm, M4(0, r * 1.72, 0));
  } else {
    // the skin fallen in on itself, split open like a cup, dark with what is left
    const rows = [[0, r * 0.6], [r * 0.25, r * 0.95], [r * 0.55, r * 0.9], [r * 0.7, r * 0.6], [r * 0.5, r * 0.35], [r * 0.3, r * 0.1]];
    b.add(lathe(rows, 11, (i, j) => [i >= 3 ? -0.3 : 0.02 + (j % 3) * 0.04, 0], (i, j) => i === 2 && j % 4 === 0), mm);
    for (let i = 0; i < 5; i++) b.add(G(cone(r * 0.16, r * 0.4, 3), 0.08), mm, M4(Math.cos(i * 1.3) * r * 0.8, r * 0.55, Math.sin(i * 1.3) * r * 0.8, i, 1, 0.5, 0));
  }
  return mergeColoured(b.parts.get(mm));
}
