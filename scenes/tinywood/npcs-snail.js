import { THREE, SkinRig, npcMat, npcPlainMat, Body, addTalk, TAU, clamp, lerp, smooth, sstep, angDiff, turnTo, headingTo, keys, wob, env, lookAngles, lin, RAMP } from './npcs-kit.js';
import { ellipsoid, capsule, tubeThrough } from '../crypt/hero-kit.js';
import { makeMaterial, U } from '../../engine/material.js';
import { Rng } from '../../engine/noise.js';

// The snail (DESIGN.md section 5): the slow giant of the fern edge. A swirled amber and cream shell about 2.6 m high
// on a soft grey-violet body about 4.4 m long, two long eye stalks that wave (and pull in when a hero runs at her),
// two short feelers, a small smile. She glides a slow loop: her home under the ferns, the blackberry bramble, the
// puddle's west shore and home again, resting at each, leaving a glistening trail that fades. Snails climb walls: the
// story has her carry the egg up the stump's bark.
//
// One SkinRig (the body and the shell on two materials: two draw calls and their shadows) and one instanced draw for
// the trail.
//
// api: who, pos, state, gesture(name), lookAt(p), talkTo(hero), goTo(x, z) -> Promise, carry(obj, { upright }),
// drop() -> obj, carrier (the Object3D on her shell), climbStump({ a, to }) -> Promise (she ends on the top),
// skipClimb(below?) (the climb cut short), munch(obj?, seconds) -> Promise, resume() (back to her loop),
// place(x, z, h), stops, heading(i?) (her loop's next stop), whoosh(x, z, h) (the race egg's slide), pose(name,
// phase), release()

const LEN = 4.4;
const V = 0.36; // m/s on the ground
const V_CLIMB = 0.34; // m/s up the bark
const CLIMB_A = 64; // degrees round the stump (layout angles: 0 east, 90 south): the face the default camera sees,
// through the rail's launch gap (buildings' stump.gaps 'launch' when it gives one)
const SHELL = { cy: 1.62, cz: -0.36, Rmax: 0.94, b: 0.205, turns: 2.7, c: 0.56, side: 0.62, wide: 1.2 };
const TRAIL_N = 220;
const TRAIL_STEP = 0.42;
const TRAIL_LIFE = 120;

// ---- the body: a loft along z (tail to head), a flat foot with a skirt, the neck raised to the head
function bodyProfile(z) {
  // half width and height at z
  const t = (z + 2.2) / 4.4; // 0 tail .. 1 nose
  const w = 0.2 + 0.4 * sstep(0.0, 0.4, t) - 0.16 * sstep(0.6, 1.0, t);
  const h = 0.22 + 0.5 * sstep(0.0, 0.45, t) + 0.36 * sstep(0.58, 0.86, t) - 0.06 * sstep(0.93, 1.0, t);
  return [w, h];
}
function bodyGeometry() {
  const NZ = 30, NA = 16;
  const z0 = -2.2, z1 = 2.05;
  const pos = [], idx = [];
  for (let i = 0; i <= NZ; i++) {
    const u = i / NZ;
    const z = lerp(z0, z1, u);
    const [w, h] = bodyProfile(z);
    // round the nose and the tail tip
    const capN = Math.sqrt(Math.max(0, 1 - Math.pow(sstep(0.86, 1, u), 2)));
    const capT = Math.sqrt(Math.max(0, 1 - Math.pow(sstep(0.06, 0, u), 2)));
    const k = Math.min(capN, capT);
    for (let j = 0; j < NA; j++) {
      const a = (j / NA) * TAU;
      const s = Math.sin(a), c = Math.cos(a);
      // the cross-section: a dome over a wide, flat foot whose skirt flares out
      const skirt = 1 + 0.22 * Math.pow(Math.max(0, -s), 2);
      let x = c * w * skirt * k;
      let y = (0.5 + 0.5 * s) * h * (0.35 + 0.65 * k);
      if (y < 0.03) y = 0.03;
      // the head rises off the ground a little at the front
      y += 0.12 * sstep(0.84, 1.0, u) * (1 - Math.max(0, -s) * 0.6);
      pos.push(x, y, z);
    }
  }
  for (let i = 0; i < NZ; i++)
    for (let j = 0; j < NA; j++) {
      const a = i * NA + j, b = i * NA + ((j + 1) % NA), c = (i + 1) * NA + j, d = (i + 1) * NA + ((j + 1) % NA);
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---- the shell: a logarithmic spiral tube in the y-z plane, its apex out to her left, the aperture at the bottom
// facing forward onto her back. Each vertex carries its place on the spiral (for the bands and growth lines).
export function shellGeometry() {
  const S = SHELL;
  const phiMax = S.turns * TAU;
  const phi0 = -Math.PI / 2 - 0.42 - phiMax; // the aperture faces forward and a little down, onto her back
  const NP = 120, NA = 14;
  const rows = [];
  const R = (phi) => S.Rmax * Math.exp(-S.b * (phiMax - phi));
  const centre = (phi, out) => {
    const r = R(phi);
    const a = phi + phi0;
    out.set(S.side * Math.max(0, 1 - r / S.Rmax) ** 1.6, S.cy + Math.sin(a) * r, S.cz + Math.cos(a) * r);
    return out;
  };
  const c0 = new THREE.Vector3(), c1 = new THREE.Vector3(), T = new THREE.Vector3(), Nn = new THREE.Vector3(), Bn = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i <= NP; i++) {
    const phi = (i / NP) * phiMax * 0.985 + phiMax * 0.015;
    centre(phi, c0);
    centre(phi + 0.01, c1);
    T.subVectors(c1, c0).normalize();
    // the frame: N towards the spiral's axis (inwards in the coil's plane), B across
    Bn.copy(X).addScaledVector(T, -X.dot(T)).normalize();
    Nn.crossVectors(Bn, T).normalize();
    const r = S.c * R(phi) * (1 + 0.1 * sstep(phiMax * 0.92, phiMax, phi)); // the lip flares
    const ring = [];
    for (let j = 0; j <= NA; j++) {
      const th = (j / NA) * TAU;
      const ox = Math.cos(th), oy = Math.sin(th);
      const p = c0.clone().addScaledVector(Nn, ox * r).addScaledVector(Bn, oy * r * S.wide);
      ring.push({ p, th, phi, r });
    }
    rows.push(ring);
  }
  // an indexed grid (smooth normals), expanded below to triangles with per-corner tone and band (identical corners
  // merge again in the rig, so the shell costs its grid's vertices, not three per triangle)
  const tone = (v) => {
    const th = v.th, phi = v.phi;
    // growth lines across the whorl, a few darker flame streaks, lighter on the outer turn of the whorl
    let l = 0.05 * Math.sin(phi * 26 + Math.sin(th * 2) * 0.6) + 0.04 * Math.cos(th);
    const flame = Math.sin(phi * 7.0 + Math.sin(th * 3 + phi) * 1.2);
    if (flame > 0.72) l -= 0.14;
    l -= 0.12 * sstep(0.35, 0.0, phi / phiMax); // the apex weathered darker
    return l;
  };
  const band = (v) => {
    // two cream bands spiralling round with the whorl, one broad, one thin
    const th = v.th;
    const a = Math.cos(th - 0.3), b = Math.cos(th + 2.0);
    return a > 0.55 || b > 0.93 ? 1 : 0;
  };
  const W = NA + 1;
  const gp = [], idx = [];
  for (const row of rows) for (const v of row) gp.push(v.p.x, v.p.y, v.p.z);
  for (let i = 0; i < NP; i++)
    for (let j = 0; j < NA; j++) {
      const a = i * W + j, b = i * W + j + 1, c = (i + 1) * W + j, d = (i + 1) * W + j + 1;
      idx.push(a, c, b, b, c, d);
    }
  const gi = new THREE.BufferGeometry();
  gi.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  gi.setIndex(idx);
  gi.computeVertexNormals();
  const flatV = rows.flat();
  const lv = flatV.map(tone), bv = flatV.map(band);
  const nrm = gi.attributes.normal.array;
  const pos = [], nor = [], light = [], blend = [];
  for (const k of idx) {
    pos.push(gp[k * 3], gp[k * 3 + 1], gp[k * 3 + 2]);
    nor.push(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]);
    light.push(lv[k]);
    blend.push(bv[k]);
  }
  // the aperture's cream lip: a ring round the tube's open end, and the mantle filling it (a fan, body coloured)
  const last = rows[NP];
  const lip = [];
  for (const v of last) lip.push([v.p.x, v.p.y, v.p.z]);
  const mid = new THREE.Vector3();
  for (let j = 0; j < NA; j++) mid.add(last[j].p);
  mid.multiplyScalar(1 / NA);
  const fan = [];
  for (let j = 0; j < NA; j++) {
    const a = last[j].p, b = last[j + 1].p;
    fan.push(mid.x, mid.y, mid.z, a.x, a.y, a.z, b.x, b.y, b.z, mid.x, mid.y, mid.z, b.x, b.y, b.z, a.x, a.y, a.z);
  }
  const mantle = new THREE.BufferGeometry();
  mantle.setAttribute('position', new THREE.Float32BufferAttribute(fan, 3));
  mantle.computeVertexNormals();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return { g, light, blend, lip, mantle };
}

function buildModel(M) {
  const R = new SkinRig('npc-snail');
  R.bone('root', null, 0, 0.3, 0);
  R.bone('tail', 'root', 0, 0.25, -1.0);
  R.bone('neck', 'root', 0, 0.4, 0.9);
  R.bone('head', 'neck', 0, 0.7, 1.6);
  R.bone('shell', 'root', 0, 0.6, -0.3);
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    R.bone('stalk' + s, 'head', k * 0.16, 0.98, 1.82);
    R.bone('stalkTip' + s, 'stalk' + s, k * 0.26, 1.42, 2.02);
    R.bone('feel' + s, 'head', k * 0.16, 0.56, 2.0);
  }
  // the body (skinned along its length)
  const tone = (x, y, z, nx, ny, nz) => {
    // lighter along the top and the skirt's rim, darker in the folds, a pale mottled foot fringe
    let l = 0.05 * clamp(ny) - 0.06 * clamp(-ny) + 0.03 * Math.sin(z * 9 + x * 4) * sstep(0.2, 0.05, y);
    l += 0.04 * Math.sin(x * 21) * Math.sin(z * 17); // soft wrinkles
    return l;
  };
  // the loft in three pieces so it bends smoothly: root and tail behind, the neck (root to neck), the head (neck to head)
  const bodyG = bodyGeometry().toNonIndexed();
  R.add(splitByZ(bodyG, -10, 0.2), M.body, 'root', { light: tone, bone2: 'tail', weight: (x, y, z) => sstep(-1.4, -0.4, z) });
  R.add(splitByZ(bodyG, 0.2, 1.4), M.body, 'neck', { light: tone, bone2: 'root', weight: (x, y, z) => sstep(0.2, 1.0, z) });
  R.add(splitByZ(bodyG, 1.4, 10), M.body, 'head', { light: tone, bone2: 'neck', weight: (x, y, z) => sstep(1.4, 1.8, z) });
  // the mouth: a small soft smile under the nose
  {
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const a = ((i / 8) * 2 - 1) * 0.85;
      pts.push([Math.sin(a) * 0.2, 0.42 + 0.05 * Math.cos(a * 1.4) - 0.05, 2.02 + Math.cos(a) * 0.05 - 0.05]);
    }
    R.add(tubeThrough(pts, 0.022, 4, 16), M.body, 'head', { blend: 1 });
  }
  // eye stalks: a tapered stalk in two pieces, a dark glossy eye bulb with a glint at the tip; short feelers below
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    R.add(tubeThrough([[k * 0.16, 0.9, 1.8], [k * 0.21, 1.2, 1.92], [k * 0.26, 1.44, 2.02]], (t) => lerp(0.085, 0.06, t), 6, 8), M.body, 'stalk' + s, { light: 0.04 });
    R.add(tubeThrough([[k * 0.26, 1.42, 2.02], [k * 0.31, 1.66, 2.1], [k * 0.34, 1.84, 2.14]], (t) => lerp(0.06, 0.05, t), 6, 8), M.body, 'stalkTip' + s, { light: 0.05 });
    R.add(ellipsoid(0.12, 0.12, 0.12, k * 0.35, 1.9, 2.15, 10, 8), M.body, 'stalkTip' + s, { blend: 1, light: (x, y) => 0.06 * sstep(1.85, 2.0, y) });
    R.add(ellipsoid(0.04, 0.035, 0.03, k * 0.37, 1.96, 2.25, 5, 4), M.shell, 'stalkTip' + s, { blend: 1, light: 0.4 });
    R.add(tubeThrough([[k * 0.15, 0.52, 1.98], [k * 0.22, 0.42, 2.2], [k * 0.26, 0.34, 2.32]], (t) => lerp(0.06, 0.04, t), 5, 6), M.body, 'feel' + s, { light: 0.03 });
  }
  // the shell
  const sh = shellGeometry();
  let li = 0, bi = 0;
  R.add(sh.g, M.shell, 'shell', { light: () => sh.light[li++], blend: () => sh.blend[bi++] });
  R.add(tubeThrough(sh.lip, 0.07, 5, 40), M.shell, 'shell', { blend: 0, light: 0.12 });
  R.add(sh.mantle, M.body, 'shell', { light: -0.02 });
  // the body's hump where it goes into the shell (fills the aperture from below)
  R.add(ellipsoid(0.52, 0.5, 0.72, 0, 0.62, -0.2, 14, 10), M.body, 'root', { light: (x, y, z, nx, ny) => 0.03 * clamp(ny) });
  return R;
}
/** keep only the triangles whose centre z is in [z0, z1) (a non-indexed copy, keeping the smooth normals) */
function splitByZ(g, z0, z1) {
  const src = g.index ? g.toNonIndexed() : g;
  if (!src.attributes.normal) src.computeVertexNormals();
  const p = src.attributes.position.array, n = src.attributes.normal.array;
  const out = [], on = [];
  for (let i = 0; i < p.length; i += 9) {
    const zc = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
    if (zc >= z0 && zc < z1)
      for (let k = 0; k < 9; k++) {
        out.push(p[i + k]);
        on.push(n[i + k]);
      }
  }
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  ng.setAttribute('normal', new THREE.Float32BufferAttribute(on, 3));
  return ng;
}

// ---------------------------------------------------------------------------------------------
// the trail: a faint wet gloss on whatever she crosses (polish 1, Nov 29: it was an opaque near-white strip, a laser
// line on the moss and white tape on the bark). Each strip is now a multiply over what is already drawn, like the
// engine's ground pools: the moss or the bark one tone darker and a touch richer, never lighter, its edge wavy and
// dithered, breaking up into dashes as it dries. A few single art pixels glint (the ground's own colour lifted, never
// white), twinkling slowly in sun. Normals, outlines and glow under it stay as they are.

const TRAIL_VERT = /* glsl */ `
in vec3 aTr;
out vec2 vUv;
out vec3 vTr;
void main() {
  vUv = uv;
  vTr = aTr;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}
`;
const TRAIL_FRAG = /* glsl */ `
precision highp float;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oNormal;
uniform float uPass;
uniform vec2 uPixOrigin;
uniform float uSunAmt;
uniform float uNight;
uniform float uTime;
in vec2 vUv;
in vec3 vTr; // x freshness 1..0, y seed, z the strip's place along the trail (metres)
float bayer4(ivec2 p) {
  int i = (p.y & 3) * 4 + (p.x & 3);
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[i]) + 0.5) / 16.0;
}
float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main() {
  if (uPass > 0.5) discard;
  float k = vTr.x;
  float along = vTr.z + vUv.y * 0.5;
  // a wavy edge: the foot's print is never a ruled line
  float edge = 0.62 + 0.2 * sin(along * 3.1 + vTr.y * 6.0) + 0.12 * sin(along * 7.7 + vTr.y * 17.0);
  float ac = abs(vUv.x * 2.0 - 1.0);
  if (ac > edge) discard;
  ivec2 pix = ivec2(gl_FragCoord.xy) + ivec2(uPixOrigin);
  // drying: the outer edge goes first, then it breaks into dashes
  float dash = 0.5 + 0.5 * sin(along * 2.3 + vTr.y * 9.0);
  float cov = clamp(k * 1.6 - ac * 0.5, 0.0, 1.0) * mix(1.0, dash, 1.0 - k);
  if (bayer4(pix) > cov * 1.05) discard;
  // one tone darker and a little richer (wet), lighter blue-green kept so it reads as wet, not as a shadow
  // (the composite snaps colours to the ramps' tones: a lighter multiply vanished, this is about one tone)
  float s = 0.34 + 0.1 * k;
  vec3 mul = vec3(1.0 - s, 1.0 - s * 0.92, 1.0 - s * 0.8);
  // a few single pixels glint: the ground's own colour lifted (dst * (mul + a)), twinkling in sun
  float g = 0.0;
  float hp = h21(vec2(pix));
  if (hp < 0.06 * k && ac < edge * 0.8) {
    float tw = 0.5 + 0.5 * sin(uTime * (0.7 + hp * 30.0) + hp * 400.0);
    g = (0.35 + 0.75 * tw * tw) * (0.25 + 0.75 * uSunAmt) * (1.0 - 0.6 * uNight);
    mul = vec3(1.0);
  }
  oColor = vec4(mul, g);
  oNormal = vec4(1.0, 1.0, 1.0, 0.0);
}
`;

class Trail {
  constructor(K) {
    this.K = K;
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
      uniforms: { uPass: U.uPass, uPixOrigin: U.uPixOrigin, uSunAmt: U.uSunAmt, uNight: U.uNight, uTime: U.uTime },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      // rgb = src * dst + dst * srcAlpha: a multiply (alpha 0) that can also lift a glint pixel (alpha > 0)
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.SrcAlphaFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.aTr = new THREE.InstancedBufferAttribute(new Float32Array(TRAIL_N * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aTr', this.aTr);
    const m = (this.mesh = new THREE.InstancedMesh(g, mat, TRAIL_N));
    m.name = 'npc-snail-trail';
    m.userData.npcs = true;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.frustumCulled = false;
    m.renderOrder = 2;
    m.castShadow = m.receiveShadow = false;
    K.scene.add(m);
    this.seg = []; // { p, side, up, fwd, t }
    this.head = 0;
    this.last = null;
    this.dist = 0;
    this.m4 = new THREE.Matrix4();
    this.dirty = true;
  }
  /** lay a segment where the foot is now (p on the surface, up its normal, fwd the way she goes) */
  lay(p, up, fwd, time) {
    if (this.last && this.last.distanceTo(p) < TRAIL_STEP) return;
    if (!this.last) this.last = new THREE.Vector3();
    this.last.copy(p);
    this.dist += TRAIL_STEP;
    const side = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const s = { p: p.clone().addScaledVector(up, 0.03), up: up.clone(), fwd: fwd.clone().normalize(), side, t: time, glint: Math.abs((Math.sin(this.dist * 12.9898) * 43758.5453) % 1), d: this.dist };
    if (this.seg.length < TRAIL_N) this.seg.push(s);
    else this.seg[this.head] = s;
    this.head = (this.head + 1) % TRAIL_N;
    this.dirty = true;
  }
  draw(time) {
    const m = this.mesh;
    let n = 0;
    const A = m.instanceMatrix.array;
    const T = this.aTr.array;
    for (const s of this.seg) {
      const age = time - s.t;
      if (age > TRAIL_LIFE) continue;
      const k = 1 - age / TRAIL_LIFE;
      // narrower than her foot, narrowing as it dries; each strip overlaps the next so the edge runs on
      const w = 0.62 * (0.55 + 0.45 * k);
      const l = TRAIL_STEP * 1.35;
      this.m4.makeBasis(s.side, s.up, s.fwd);
      const e = this.m4.elements;
      e[0] *= w; e[1] *= w; e[2] *= w;
      e[8] *= l; e[9] *= l; e[10] *= l;
      e[12] = s.p.x; e[13] = s.p.y; e[14] = s.p.z;
      for (let k2 = 0; k2 < 16; k2++) A[n * 16 + k2] = e[k2];
      T[n * 3] = k;
      T[n * 3 + 1] = s.glint;
      T[n * 3 + 2] = s.d;
      n++;
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    this.aTr.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------------------------

export function buildSnail(K) {
  const { world, L, cond } = K;
  const M = {
    body: npcMat('snail', 'ink', { grain: 0.1, speckle: 0.45, sunK: 0.5, skyK: 0.3, wrap: 0.28, lift: 0.05, wet: 0.8 }),
    shell: npcMat('shell', 'shellCream', { grain: 0.16, speckle: 0.6, sunK: 0.62, wrap: 0.1, skyK: 0.22, lift: 0.03 }),
  };
  const R = buildModel(M);
  const body = new Body(K, R, { center: [0, 1.2, 0], radius: 3.2, pool: [1.0, 2.1], solid: 0.55, depth: 1.0, lean: 0.18, cull: 8 });
  const B = body.B, P = body.P;
  const trail = new Trail(K);
  const rng = new Rng(4409);

  // her loop: home under the ferns, the bramble's south-east edge, the puddle's west shore, home
  const S = L.SITES;
  const westShore = (() => {
    const [x, z] = L.toWorld(L.PUDDLE, -L.PUDDLE.rx * 1.14, -1.2);
    return { x, z };
  })();
  const stops = [
    { x: S.snailHome.x, z: S.snailHome.z, rest: 40, what: 'home' },
    { x: S.bramble.x + 3.4, z: S.bramble.z - 3.0, rest: 26, what: 'bramble' },
    { x: westShore.x, z: westShore.z, rest: 28, what: 'shore' },
  ];
  const st = {
    state: 'rest', t: 0, time: 0,
    x: stops[0].x, z: stops[0].z, y: 0, h: 0.9,
    pitch: 0, roll: 0,
    stop: 0, restLeft: 12,
    move: 0, // 0..1 how much she glides (the body's ripple)
    phase: 0,
    retract: 0, scare: 0, calmT: 0,
    look: { yaw: 0, pitch: 0 }, lookGoal: { yaw: 0, pitch: 0 }, lookAt: null,
    talk: null, act: null,
    goal: null, // { x, z, resolve }
    climb: null, // the stump climb: { phase, ... }
    munch: null,
    carry: null,
    held: null,
    free: true, // on her loop (false while the story moves her)
  };
  st.y = K.groundY(st.x, st.z);

  // ---- gestures (eye stalks and the body)
  const GEST = { nod: { dur: 1.8 }, wave: { dur: 2.4 }, point: { dur: 2.2 }, shrug: { dur: 2.0 }, laugh: { dur: 2.4 }, munch: { dur: 4 } };
  function gesture(name, o = {}) {
    if (!GEST[name]) return false;
    st.act = { name, t: 0, dur: o.dur || GEST[name].dur, data: o };
    return true;
  }

  // ---- the carrier: an Object3D on the shell's crown (the story parents the egg to it)
  const carrier = new THREE.Object3D();
  carrier.name = 'npc-snail-carrier';
  carrier.userData.npcs = true;
  K.scene.add(carrier);
  const _c = new THREE.Vector3(), _up = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Vector3();

  // ---- movement on the ground
  function glideTo(tx, tz, dt, v = V) {
    const dx = tx - st.x, dz = tz - st.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.08) return d;
    const want = headingTo(dx, dz);
    st.h = turnTo(st.h, want, dt * 0.5);
    const face = Math.cos(angDiff(st.h, want));
    const sp = v * clamp(face * 1.5 - 0.3) * clamp(d / 0.6, 0.3, 1) * (1 - st.retract * 0.9);
    const nx = st.x + Math.sin(st.h) * sp * dt, nz = st.z + Math.cos(st.h) * sp * dt;
    if (!world.walkable || world.walkable(nx, nz) || L.edgeDist(nx, nz) > 2) {
      st.x = nx;
      st.z = nz;
    }
    st.move = Math.min(1, st.move + dt * 1.5) * (sp > 0.02 ? 1 : 0.98);
    st.phase += sp * dt / 0.9;
    return d;
  }
  const footFwd = new THREE.Vector3();
  function layTrail() {
    if (st.climb && st.climb.on === 'wall') return; // (laid by the climb itself)
    _p.set(st.x, st.y, st.z);
    _up.set(0, 1, 0);
    footFwd.set(Math.sin(st.h), 0, Math.cos(st.h));
    // the segment sits under the middle of her foot, a little behind the origin
    _p.addScaledVector(footFwd, -0.9);
    _p.y = K.groundY(_p.x, _p.z);
    trail.lay(_p, _up, footFwd, st.time);
  }

  // ---- the heroes: a hero running at her makes her pull her eyes in
  function watchHeroes(dt) {
    const near = K.heroes.nearest(st.x, st.z, 6);
    let scare = 0;
    if (near) {
      const h = near.hero;
      const sp = K.heroes.speedOf(h);
      if (sp > 2.6 && near.d < 4.6) scare = 1;
      if (near.d < 1.8 && sp > 1.2) scare = 1;
    }
    if (scare) {
      st.scare = 1;
      st.calmT = 0;
    } else {
      st.calmT += dt;
      if (st.calmT > 2.2) st.scare = 0;
    }
    const goal = st.scare;
    st.retract += (goal - st.retract) * Math.min(1, dt * (goal > st.retract ? 7 : 0.9));
  }

  // ---- the routine
  function update(dt) {
    st.time += dt;
    st.t += dt;
    if (st.held) return;
    watchHeroes(dt);
    if (st.act) {
      st.act.t += dt;
      if (st.act.t >= st.act.dur) st.act = null;
    }
    // the look: a talking hero, a point of interest, or a slow wander of the stalks
    let target = st.lookAt;
    if (st.talk) {
      st.talk.t += dt;
      const hp = st.talk.hero?.pos;
      if (hp) target = _c.set(hp.x, (hp.y ?? 0) + 0.8, hp.z);
      if (st.talk.t > 12 || !hp || Math.hypot(hp.x - st.x, hp.z - st.z) > 9) st.talk = null;
    }
    if (target) lookAngles(st.x, st.y + 1.6, st.z, st.h, target, 1.0, 0.7, st.lookGoal);
    else {
      st.lookGoal.yaw = 0.35 * wob(st.time * 0.3, 1);
      st.lookGoal.pitch = 0.15 * wob(st.time * 0.25, 2);
    }
    st.look.yaw += (st.lookGoal.yaw - st.look.yaw) * Math.min(1, dt * 1.6);
    st.look.pitch += (st.lookGoal.pitch - st.look.pitch) * Math.min(1, dt * 1.6);

    if (st.munch) {
      const m = st.munch;
      m.t += dt;
      if (m.obj) m.obj.scale.setScalar(Math.max(0.001, m.s0 * (1 - smooth(clamp((m.t - 0.6) / (m.dur - 1))))));
      if (m.t >= m.dur) {
        if (m.obj) m.obj.visible = false;
        st.munch = null;
        m.resolve?.();
      }
      st.move *= 0.9;
      return;
    }
    if (st.climb) {
      climbUpdate(dt);
      return;
    }
    if (st.talk) {
      // turn to the hero, stay put
      const hp = st.talk.hero?.pos;
      if (hp) st.h = turnTo(st.h, headingTo(hp.x - st.x, hp.z - st.z), dt * 0.35);
      st.move *= 1 - Math.min(1, dt * 2);
      st.y = K.groundY(st.x, st.z);
      return;
    }
    if (st.goal) {
      const d = glideTo(st.goal.x, st.goal.z, dt);
      st.y = K.groundY(st.x, st.z);
      layTrail();
      if (d < 0.1) {
        const g = st.goal;
        st.goal = null;
        st.move = 0;
        if (g.h !== undefined) st.hTurn = g.h;
        g.resolve?.();
      }
      return;
    }
    if (st.hTurn !== undefined) {
      st.h = turnTo(st.h, st.hTurn, dt * 0.4);
      if (Math.abs(angDiff(st.h, st.hTurn)) < 0.01) st.hTurn = undefined;
    }
    if (!st.free) {
      st.move *= 1 - Math.min(1, dt * 2);
      st.y = K.groundY(st.x, st.z);
      return;
    }
    // her loop
    if (st.state === 'rest') {
      st.move *= 1 - Math.min(1, dt * 2);
      st.restLeft -= dt * (st.retract > 0.5 ? 0.3 : 1);
      if (st.restLeft <= 0) {
        st.stop = (st.stop + 1) % stops.length;
        st.state = 'go';
        st.t = 0;
      }
    } else {
      const s = stops[st.stop];
      const v = V * (cond.rain > 0.3 ? 1.25 : 1);
      const d = glideTo(s.x, s.z, dt, v);
      layTrail();
      if (d < 0.25) {
        st.state = 'rest';
        st.restLeft = s.rest * rng.float(0.8, 1.3);
        if (s.what === 'bramble') gesture('munch', { dur: 6 });
      }
    }
    st.y = K.groundY(st.x, st.z);
  }

  // ---- the climb up the stump's bark
  const STU = L.STUMP;
  const RHO = 1.5; // the fillet at the foot of the bark
  const RHO2 = 0.9; // the round over the rim
  const climbA = () => K.modules.buildings?.stump?.gaps?.find?.((g) => g.kind === 'launch')?.a ?? CLIMB_A;
  function climbUpdate(dt) {
    const c = st.climb;
    const A = (c.a * Math.PI) / 180;
    const ca = Math.cos(A), sa = Math.sin(A);
    const rw = c.rw; // the bark's radius where she climbs
    const rho = RHO, rho2 = RHO2;
    const top = STU.top;
    const hWall = Math.atan2(-ca, -sa); // facing the trunk (local up out of the bark when pitched up)
    const at = (r, y) => {
      st.x = STU.x + ca * r;
      st.z = STU.z + sa * r;
      st.y = y;
    };
    c.t += dt;
    if (c.phase === 'approach') {
      // glide to the foot of the bark, facing it
      const fx = STU.x + ca * (rw + rho), fz = STU.z + sa * (rw + rho);
      const d = glideTo(fx, fz, dt);
      st.y = K.groundY(st.x, st.z);
      layTrail();
      if (d < 0.12) {
        c.phase = 'turn';
        c.y0 = st.y;
      }
    } else if (c.phase === 'turn') {
      st.h = turnTo(st.h, hWall, dt * 0.5);
      st.move *= 0.95;
      if (Math.abs(angDiff(st.h, hWall)) < 0.01) {
        c.phase = 'foot';
        c.s = 0;
      }
    } else if (c.phase === 'foot') {
      // round the inside corner: pitch up from the ground onto the bark
      c.s += (V_CLIMB * dt) / (rho * Math.PI * 0.5);
      const g = smooth(clamp(c.s)) * Math.PI * 0.5;
      at(rw + rho - rho * Math.sin(g), c.y0 + rho - rho * Math.cos(g));
      st.pitch = -g;
      st.h = hWall;
      st.move = 1;
      st.phase += (V_CLIMB * dt) / 0.9;
      if (c.s >= 1) {
        c.phase = 'wall';
        c.on = 'wall';
      }
    } else if (c.phase === 'wall') {
      st.y += V_CLIMB * dt;
      at(rw, st.y);
      st.pitch = -Math.PI / 2;
      st.move = 1;
      st.phase += (V_CLIMB * dt) / 0.9;
      // the trail runs up the bark
      _p.set(STU.x + ca * (rw + 0.02), st.y - 0.9, STU.z + sa * (rw + 0.02));
      trail.lay(_p, _up.set(ca, 0, sa), _f.set(0, 1, 0), st.time);
      if (st.y >= top - rho2) {
        c.phase = 'rim';
        c.s = 0;
        c.on = null;
      }
    } else if (c.phase === 'rim') {
      // over the rim onto the flat top
      c.s += (V_CLIMB * dt) / (rho2 * Math.PI * 0.5);
      const b = smooth(clamp(c.s)) * Math.PI * 0.5;
      at(rw - rho2 + rho2 * Math.cos(b) - 0.0, top - rho2 + rho2 * Math.sin(b));
      st.pitch = -(Math.PI * 0.5 - b);
      st.move = 1;
      st.phase += (V_CLIMB * dt) / 0.9;
      if (c.s >= 1) {
        c.phase = 'top';
        st.pitch = 0;
      }
    } else if (c.phase === 'top') {
      const to = c.to || { x: STU.x, z: STU.z };
      const d = glideTo(to.x, to.z, dt);
      st.y = top;
      _p.set(st.x - Math.sin(st.h) * 0.9, top, st.z - Math.cos(st.h) * 0.9);
      trail.lay(_p, _up.set(0, 1, 0), _f.set(Math.sin(st.h), 0, Math.cos(st.h)), st.time);
      if (d < 0.12) {
        c.phase = 'done';
        st.hTurn = c.face ?? Math.PI / 4;
      }
    } else if (c.phase === 'done') {
      st.y = top;
      st.move *= 0.9;
      if (st.hTurn !== undefined) {
        st.h = turnTo(st.h, st.hTurn, dt * 0.4);
        if (Math.abs(angDiff(st.h, st.hTurn)) < 0.01) st.hTurn = undefined;
      }
      if (!c.resolved) {
        c.resolved = true;
        K.emit('snail', { what: 'top', x: st.x, y: st.y, z: st.z });
        c.resolve?.();
      }
    }
  }

  // ---- the pose
  function buildPose() {
    P.clear();
    const t = st.time;
    const m = st.move;
    // the glide: a slow ripple, the neck reaching and drawing back, the body breathing
    const ph = st.phase * TAU;
    P.t(B.neck, 0, 0, 0.06 * Math.sin(ph) * m);
    P.s(B.root, 1, 1 + 0.015 * Math.sin(t * 1.3), 1 + 0.02 * Math.sin(ph + 1) * m);
    P.r(B.head, 0.04 * Math.sin(ph + 0.5) * m, 0, 0);
    P.r(B.tail, 0, 0.05 * Math.sin(ph * 0.5) * m, 0);
    // her head turns where she looks; the stalks aim, wave, and pull in when she is scared
    const lk = st.look;
    P.r(B.head, lk.pitch * 0.3, lk.yaw * 0.35, 0);
    P.r(B.neck, 0, lk.yaw * 0.25, 0);
    const ret = st.retract;
    const shrink = lerp(1, 0.22, smooth(ret));
    for (const [sd, k] of [['L', 1], ['R', -1]]) {
      const w1 = wob(t * 0.55, k * 3), w2 = wob(t * 0.7, k * 5 + 1);
      P.r(B['stalk' + sd], (lk.pitch * 0.5 + 0.12 * w1) * (1 - ret), (lk.yaw * 0.4 + 0.1 * w2) * (1 - ret), k * 0.06 * w2 * (1 - ret));
      P.r(B['stalkTip' + sd], 0.18 * w2 * (1 - ret), 0.12 * w1 * (1 - ret), 0);
      P.s(B['stalk' + sd], shrink, shrink, shrink);
      P.s(B['stalkTip' + sd], lerp(1, 0.4, ret), lerp(1, 0.4, ret), lerp(1, 0.4, ret));
      P.r(B['feel' + sd], 0.15 * Math.sin(t * 1.1 + k), 0.1 * Math.sin(t * 0.8 + k), 0);
    }
    // scared: the head draws back towards the shell a little
    P.t(B.head, 0, -0.08 * ret, -0.25 * ret);
    P.t(B.neck, 0, 0, -0.15 * ret);
    // gestures
    const a = st.act;
    if (a) {
      const w = env(a, 0.4, 0.5);
      const kk = a.t;
      if (a.name === 'nod') {
        P.r(B.head, 0.18 * Math.sin(Math.min(kk / 1.4, 1) * TAU) * w, 0, 0);
        P.r(B.stalkL, 0.25 * Math.sin(Math.min(kk / 1.4, 1) * TAU) * w, 0, 0);
        P.r(B.stalkR, 0.25 * Math.sin(Math.min(kk / 1.4, 1) * TAU) * w, 0, 0);
      } else if (a.name === 'wave') {
        P.r(B.stalkL, -0.2 * w, 0, 0.45 * Math.sin(kk * 5) * w);
        P.r(B.stalkTipL, 0, 0, 0.35 * Math.sin(kk * 5 - 0.8) * w);
      } else if (a.name === 'point') {
        P.r(B.stalkL, 0.55 * w, -0.25 * w, 0);
        P.r(B.stalkR, 0.55 * w, 0.25 * w, 0);
        P.r(B.head, 0.12 * w, 0, 0);
      } else if (a.name === 'shrug') {
        P.r(B.stalkL, -0.2 * w, 0, 0.45 * w);
        P.r(B.stalkR, -0.2 * w, 0, -0.45 * w);
        P.t(B.head, 0, 0.06 * w, 0);
      } else if (a.name === 'laugh') {
        const sh = Math.sin(kk * 18) * w;
        P.r(B.head, -0.1 * w, 0, 0.06 * sh);
        P.r(B.stalkL, 0, 0, 0.18 * sh);
        P.r(B.stalkR, 0, 0, -0.18 * sh);
        P.r(B.shell, 0, 0, 0.03 * sh);
      } else if (a.name === 'munch') {
        const chew = Math.sin(kk * 9);
        P.r(B.head, (0.32 + 0.05 * chew) * w, 0, 0);
        P.r(B.neck, 0.12 * w, 0, 0);
        P.t(B.head, 0, -0.08 * w, 0.05 * w);
      }
    }
    if (st.munch) {
      const kk = st.munch.t;
      const w = sstep(0, 0.5, kk) * (1 - sstep(st.munch.dur - 0.6, st.munch.dur, kk));
      P.r(B.head, (0.34 + 0.06 * Math.sin(kk * 9)) * w, 0, 0);
      P.r(B.neck, 0.12 * w, 0, 0);
    }
  }

  const api = {
    who: 'snail',
    /** where she is now (this step's place, also between drawn frames) */
    get pos() {
      return body.pos.set(st.x, st.y, st.z);
    },
    get state() {
      return st.climb ? `climb:${st.climb.phase}` : st.goal ? 'goTo' : st.munch ? 'munch' : st.free ? st.state : 'hold';
    },
    body,
    carrier,
    trail,
    update,
    draw(time) {
      buildPose();
      body.pos.set(st.x, st.y, st.z);
      body.h = st.h;
      body.pitch = st.pitch;
      body.poolK = st.climb && st.climb.on === 'wall' ? 0 : 1 - Math.abs(st.pitch) / 1.6;
      body.poolY = st.climb && (st.climb.phase === 'top' || st.climb.phase === 'done') ? STU.top + 0.02 : undefined;
      const shown = body.draw();
      if (shown || st.carry) {
        // the carrier: the shell's crown (bind (0.1, 2.56, -0.45)), upright unless asked otherwise
        if (!shown) {
          R.group.position.copy(body.pos);
          R.group.rotation.set(st.pitch, st.h, 0, 'YXZ');
          R.group.updateMatrixWorld(true);
        }
        body.world(B.shell, 0.12, 2.5, -0.42, _c);
        carrier.position.copy(_c);
        if (st.carry && st.carry.upright === false) carrier.quaternion.copy(R.group.quaternion);
        else carrier.quaternion.setFromAxisAngle(_up.set(0, 1, 0), st.h);
        carrier.updateMatrixWorld(true);
      }
      trail.draw(time ?? st.time);
      // the talk point follows her
      if (talk) talk.pos.set(st.x, st.y + 0.6, st.z);
    },
    gesture,
    lookAt(p) {
      st.lookAt = p ? new THREE.Vector3(p.x, p.y ?? st.y + 1, p.z) : null;
      return api;
    },
    talkTo(hero) {
      st.talk = { hero, t: 0 };
      if (!st.act) gesture('nod');
      K.emit('talk', { who: 'snail', id: 'npc:snail', hero: hero?.kind, actor: hero, x: st.x, y: st.y + 1.5, z: st.z });
      return api;
    },
    /** glide to (x, z) (and turn to h when there): a Promise; she stays there until resume() */
    goTo(x, z, h) {
      st.free = false;
      st.climb = null;
      st.pitch = 0;
      return new Promise((resolve) => {
        if (st.goal) st.goal.resolve?.();
        st.goal = { x, z, h, resolve };
      });
    },
    /** put obj (any Object3D) on her shell; upright: keep it standing up whatever she does (default true) */
    carry(obj, o = {}) {
      if (st.carry?.obj && st.carry.obj !== obj) carrier.remove(st.carry.obj);
      st.carry = { obj, upright: o.upright !== false };
      carrier.add(obj);
      obj.position.set(o.x || 0, o.y || 0, o.z || 0);
      return api;
    },
    /** take the carried object off her shell (it stays where it is in the world) and return it */
    drop() {
      const c = st.carry;
      if (!c) return null;
      st.carry = null;
      c.obj.updateMatrixWorld(true);
      const m = c.obj.matrixWorld.clone();
      carrier.remove(c.obj);
      K.scene.add(c.obj);
      m.decompose(c.obj.position, c.obj.quaternion, c.obj.scale);
      return c.obj;
    },
    /** climb the stump's bark (a: degrees round it, default the face the camera sees) to `to` on its top: a Promise */
    climbStump(o = {}) {
      st.free = false;
      st.goal = null;
      return new Promise((resolve) => {
        st.climb = { phase: 'approach', t: 0, a: o.a ?? climbA(), rw: o.rw ?? STU.r + 0.14, to: o.to, face: o.face, resolve };
      });
    },
    /**
     * the climb cut short (a soft cut in a cutscene): below (metres under the top) puts her that far under the rim on
     * the bark and she climbs on from there (never lower than she is); no below: straight to the climb's end, on the
     * top at its `to`, turned to its face (the climb's Promise resolves on the next step). False when not climbing.
     */
    skipClimb(below = null) {
      const c = st.climb;
      if (!c || c.phase === 'done') return false;
      const A = (c.a * Math.PI) / 180, ca = Math.cos(A), sa = Math.sin(A);
      if (below !== null && below > RHO2) {
        if (c.phase === 'rim' || c.phase === 'top') return true; // past that already
        if (c.phase !== 'wall') {
          c.phase = 'wall';
          c.on = 'wall';
          st.h = Math.atan2(-ca, -sa);
          st.pitch = -Math.PI / 2;
        }
        st.y = Math.max(st.y, STU.top - below);
        st.x = STU.x + ca * c.rw;
        st.z = STU.z + sa * c.rw;
        return true;
      }
      const to = c.to || { x: STU.x, z: STU.z };
      st.x = to.x;
      st.z = to.z;
      st.y = STU.top;
      st.pitch = 0;
      st.h = c.face ?? Math.PI / 4;
      st.hTurn = undefined;
      st.move = 0;
      c.on = null;
      c.phase = 'done';
      return true;
    },
    /** eat: head down, chewing; obj (optional) shrinks away. A Promise */
    munch(obj = null, seconds = 5) {
      return new Promise((resolve) => {
        st.munch = { t: 0, dur: seconds, obj, s0: obj ? obj.scale.x : 1, resolve };
        K.emit('snail', { what: 'munch', x: st.x, y: st.y + 0.5, z: st.z });
      });
    },
    /** back to her loop (from wherever she is: off the stump she glides down first is not done; she resumes on the ground) */
    resume() {
      st.free = true;
      st.goal = null;
      if (st.climb && st.climb.phase !== 'done') return api;
      st.climb = null;
      st.pitch = 0;
      st.state = 'go';
      st.stop = 0;
      return api;
    },
    place(x, z, h = st.h) {
      st.x = x;
      st.z = z;
      st.h = h;
      st.pitch = 0;
      st.climb = null;
      st.y = K.groundY(x, z);
      return api;
    },
    /** her loop's stops (read only): [{ x, z, what: 'home' | 'bramble' | 'shore', rest }] */
    stops,
    /**
     * where she is bound on her loop: { stop (index into stops), x, z, what, going } (going: gliding there now, else
     * resting at it), or null while she is off her loop (the story's, a hold, a talk, a climb). heading(i) sets her
     * off for stop i on her loop now (back on it if she was off).
     */
    heading(i) {
      if (i !== undefined && stops[i]) {
        st.held = null;
        st.free = true;
        st.goal = null;
        st.climb = null;
        st.pitch = 0;
        st.stop = i;
        st.state = 'go';
        st.t = 0;
      }
      if (!st.free || st.held || st.goal || st.climb || st.munch || st.talk) return null;
      const s = stops[st.stop];
      return { stop: st.stop, x: s.x, z: s.z, what: s.what, going: st.state === 'go' };
    },
    /**
     * the whoosh (an Easter egg's race): eyes tucked in, held off her loop, slid to (x, z) facing h, her trail laid
     * under her; whoosh(null) lets go (she glides on to her stop, or rests there if she is on it)
     */
    whoosh(x, z, h) {
      if (x === null || x === undefined || x === false) {
        if (st.held?.name === 'whoosh') st.held = null;
        return api;
      }
      if (st.held?.name !== 'whoosh') {
        st.act = null;
        st.climb = null;
        st.goal = null;
        st.held = { name: 'whoosh', phase: 0 };
      }
      st.retract = 1;
      st.scare = 1;
      st.calmT = 0;
      st.pitch = 0;
      st.move = 1;
      st.x = x;
      st.z = z;
      if (h !== undefined) st.h = h;
      st.y = K.groundY(x, z);
      layTrail();
      return api;
    },
    /** stills: 'glide' | 'scared' | 'climb' (phase: how far up) | 'rim' | 'munch' | a gesture, at phase 0..1 */
    pose(name, phase = 0.5) {
      st.held = null;
      st.act = null;
      st.retract = 0;
      st.climb = null;
      st.pitch = 0;
      if (name === 'glide') {
        st.move = 1;
        st.phase = phase * 3;
      } else if (name === 'scared') st.retract = 1;
      else if (name === 'climb' || name === 'rim') {
        const A = (climbA() * Math.PI) / 180;
        st.climb = { phase: name === 'climb' ? 'wall' : 'rim', on: name === 'climb' ? 'wall' : null, t: 0, a: climbA(), rw: STU.r + 0.14, s: phase };
        st.h = Math.atan2(-Math.cos(A), -Math.sin(A));
        if (name === 'climb') {
          st.y = lerp(1.5, STU.top - 0.9, phase);
          st.pitch = -Math.PI / 2;
          st.x = STU.x + Math.cos(A) * (STU.r + 0.14);
          st.z = STU.z + Math.sin(A) * (STU.r + 0.14);
        } else climbUpdate(0);
        st.move = 1;
      } else if (GEST[name]) st.act = { name, t: phase * GEST[name].dur, dur: GEST[name].dur, data: {} };
      st.held = { name, phase };
      return api;
    },
    release() {
      st.held = null;
      return api;
    },
    st,
  };
  const talk = addTalk(K, api, { pos: new THREE.Vector3(st.x, st.y + 0.6, st.z), r: 2.4 });
  return api;
}
