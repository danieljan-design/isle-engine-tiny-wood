import * as THREE from 'three';
import { U } from '../../engine/material.js';
import { lin } from './props-mat.js';

// Silk: spider-silk threads drawn as crisp one art pixel lines (gl.LINES on the art-pixel target, whatever the zoom),
// for the Dew Web, the laundry line, the lanterns' hanging threads and the finale's seed bunches. A thread has no
// colour of its own: it reads by the light it catches. Each segment knows its direction, so it lights like a hair
// (bright where the light crosses it, a hot glint where the light bounces towards the camera) under the sun, the moon
// and any lantern close by (the engine's light list). By day it is a pale grey-cream line, at dawn it glints, at night
// it sits dark and catches the moon and the lanterns. It casts no shadow and has no outline.
//
//   const s = new Silk({ name, base: '#b9b2a6', glint: 1 });
//   s.seg(a, b, { n: wobble dir [x, y, z], w: wobble weight 0..1, loose: sway 0..1, rank: lod 0..3, k: brightness })
//   s.build(parent)  -> the LineSegments (static positions; s.update(dt) eases the wobble)
//   s.rebuild()      after changing s.pos (the web's tear and mend) when the segment count is unchanged or lower
//
// rank: 0 always drawn, 1 from ppu 6.5, 2 from ppu 9, 3 from ppu 12 (zoomed out a web would be a solid disc).
//
// (polish 1) faint: a thread laid over what is behind it instead of drawn solid: { faint: 0.3 } is its opacity where no
// light catches it, rising to full where the sun or a lantern glints on it. For the Dew Web (an opaque pale line on
// every thread read as wire netting): the silk shows as a faint line one tone off the moss or the sky, and glows
// only where the light catches it. It writes no depth and leaves the normals, outlines and glow under it as they are.

const VERT = /* glsl */ `
in vec3 aT;
in vec3 aN;
in vec4 aK;
in float aB;
out vec3 vT;
out vec3 vW;
out float vSeed;
out float vBright;
uniform float uTime;
uniform float uPPU;
uniform vec4 uWob;
uniform vec4 uSway;
void main() {
  float rank = aK.w;
  float lodMax = uPPU >= 12.0 ? 3.0 : uPPU >= 9.0 ? 2.0 : uPPU >= 6.5 ? 1.0 : 0.0;
  vec3 p = position;
  // the wobble (a tear, a gust): along the thread's own wobble direction, strongest where its weight is
  float w = aK.x;
  p += aN * w * (uWob.x * sin(uTime * uWob.y + aK.y) + uWob.z * sin(uTime * 1.31 + aK.y * 0.7));
  // loose threads (a torn web) sway with the air
  float lo = aK.z;
  p.xz += uSway.xy * lo * sin(uTime * (1.7 + lo) + aK.y * 2.3) * uSway.z;
  p.y += -abs(sin(uTime * 0.9 + aK.y)) * lo * uSway.w;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vT = normalize(mat3(modelMatrix) * aT);
  vSeed = fract(sin(dot(position.xz, vec2(12.9898, 78.233)) + position.y * 3.1) * 43758.5453);
  vBright = aB;
  gl_Position = projectionMatrix * viewMatrix * wp;
  if (rank > lodMax + 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const FRAG = (nl) => /* glsl */ `
precision highp float;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oNormal;
in vec3 vT;
in vec3 vW;
in float vSeed;
in float vBright;
uniform float uPass;
uniform float uTime;
uniform vec3 uSunDir;
uniform float uSunAmt;
uniform vec3 uSunTint;
uniform vec3 uShadeTint;
uniform float uSkyAmt;
uniform float uNight;
uniform float uWeatherGrey;
uniform vec3 uCamDir;
uniform vec4 uLightPos[${nl}];
uniform vec4 uLightCol[${nl}];
uniform int uLightCount;
uniform vec3 uBase;
uniform vec4 uLook; // x glint strength, y dawn sparkle, z lamp catch, w body level
uniform vec2 uFaint; // x opacity where unlit (0 = solid silk), y how fast a glint brings it to full
void main() {
  if (uPass > 0.5) discard;
  vec3 T = normalize(vT);
  vec3 V = -normalize(uCamDir);
  vec3 L = normalize(uSunDir);
  // a hair's light: the thread is lit by how square the light falls across it, and glints where the light's
  // reflection off the thread's cone reaches the camera
  float tl = dot(T, L);
  float diff = sqrt(max(0.0, 1.0 - tl * tl));
  vec3 H = normalize(L + V);
  float th = dot(T, H);
  float spec = pow(max(0.0, 1.0 - th * th), 24.0);
  float grey = 1.0 - 0.6 * uWeatherGrey;
  vec3 tint = mix(uShadeTint, uSunTint, 0.5 + 0.5 * diff);
  // the thread's body: a pale line by day, dim at night (it is thin: it never reaches the light a wall gets)
  // the glint (a slow shimmer runs along the threads), stronger at dawn and in low sun
  float shimmer = 0.55 + 0.45 * sin(uTime * 0.8 + vSeed * 40.0 + dot(vW, vec3(1.7, 2.3, 1.1)));
  float body = uLook.w * (0.2 + 0.3 * diff * uSunAmt) * (0.55 + 0.45 * uSkyAmt) * (0.75 + 0.35 * shimmer) * (1.0 - 0.3 * uNight);
  vec3 c = uBase * tint * body;
  float g = spec * uSunAmt * grey * uLook.x * shimmer * (1.0 + uLook.y);
  c += uSunTint * g * 0.9;
  float glow = g * 0.25;
  // lanterns and windows close by: the thread catches their colour (the same falloff as a lamp pool, no facing)
  vec3 lc = vec3(0.0);
  for (int i = 0; i < ${nl}; i++) {
    if (i >= uLightCount) break;
    vec3 d = uLightPos[i].xyz - vW;
    float r = uLightPos[i].w;
    float dd = dot(d, d);
    if (dd < r * r) {
      float att = 1.0 - sqrt(dd) / r;
      att *= att;
      vec3 Ld = normalize(d);
      float tq = dot(T, Ld);
      float dq = sqrt(max(0.0, 1.0 - tq * tq));
      vec3 Hq = normalize(Ld + V);
      float hq = dot(T, Hq);
      float sq = pow(max(0.0, 1.0 - hq * hq), 18.0);
      lc += uLightCol[i].rgb * uLightCol[i].w * att * (0.35 * dq + 1.4 * sq * shimmer);
    }
  }
  c += lc * uLook.z;
  glow += min(0.4, dot(lc, vec3(0.33)) * 0.12) * uLook.z;
  if (uFaint.x > 0.0) {
    // laid over the scene: faint where unlit, full where it glints (the blend keeps the glow and the normals under it)
    float op = clamp(uFaint.x * vBright + (g * 0.9 + dot(lc, vec3(0.33)) * uLook.z) * uFaint.y, 0.0, 1.0);
    oColor = vec4(c * vBright * (1.0 + g * 0.6), op);
    oNormal = vec4(0.5, 0.5, 1.0, 0.0);
    return;
  }
  oColor = vec4(c * vBright, glow);
  oNormal = vec4(0.5, 0.5, 1.0, 0.0);
}
`;

const tA = new THREE.Vector3();

export class Silk {
  constructor({ name = 'silk', base = '#b8b1a5', glint = 1, lamp = 1, body = 1, cap = 4096, faint = 0, faintGain = 4 } = {}) {
    this.name = name;
    this.faint = new THREE.Vector2(faint, faintGain);
    this.cap = cap;
    this.pos = [];
    this.tan = [];
    this.nrm = [];
    this.k = [];
    this.b = [];
    this.n = 0;
    this.base = lin(base);
    this.look = new THREE.Vector4(glint, 0, lamp, body);
    this.wob = new THREE.Vector4(0, 7.0, 0, 0);
    this.sway = new THREE.Vector4(0.6, 0.4, 0, 0);
    this.mesh = null;
  }

  /** one segment a -> b ([x, y, z]); o: { n (wobble direction), w (wobble weight), loose, rank, ph (phase) } */
  seg(a, b, o = {}) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    const n = o.n || [0, 0, 0];
    const ph = o.ph ?? (a[0] * 1.3 + a[1] * 2.1 + a[2] * 0.7);
    for (const p of [a, b]) {
      this.pos.push(p[0], p[1], p[2]);
      this.tan.push(dx / l, dy / l, dz / l);
      this.nrm.push(n[0], n[1], n[2]);
    }
    this.k.push(o.w ?? 0, ph, o.loose ?? 0, o.rank ?? 0);
    this.k.push(o.wb ?? o.w ?? 0, ph + (o.dph ?? 0.15), o.looseB ?? o.loose ?? 0, o.rank ?? 0);
    this.b.push(o.k ?? 1, o.k ?? 1);
    this.n++;
    return this.n - 1;
  }

  /** a sagging thread from a to b in `steps` segments, sag metres at the middle */
  sag(a, b, sag = 0.2, steps = 8, o = {}) {
    let prev = a;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      this.seg(prev, p, { ...o, w: (o.w ?? 0) * Math.sin(Math.PI * (t - 0.5 / steps)) });
      prev = p;
    }
  }

  build(parent) {
    const geo = new THREE.BufferGeometry();
    const cap = Math.max(this.cap, this.n);
    const f = (arr, k) => {
      const a = new Float32Array(cap * 2 * k);
      a.set(arr);
      return new THREE.BufferAttribute(a, k).setUsage(THREE.DynamicDrawUsage);
    };
    geo.setAttribute('position', f(this.pos, 3));
    geo.setAttribute('aT', f(this.tan, 3));
    geo.setAttribute('aN', f(this.nrm, 3));
    geo.setAttribute('aK', f(this.k, 4));
    geo.setAttribute('aB', f(this.b, 1));
    geo.setDrawRange(0, this.n * 2);
    const nl = U.uLightPos.value.length;
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG(nl),
      uniforms: {
        uPass: U.uPass, uTime: U.uTime, uPPU: U.uPPU, uSunDir: U.uSunDir, uSunAmt: U.uSunAmt, uSunTint: U.uSunTint, uShadeTint: U.uShadeTint,
        uSkyAmt: U.uSkyAmt, uNight: U.uNight, uWeatherGrey: U.uWeatherGrey, uCamDir: U.uCamDir,
        uLightPos: U.uLightPos, uLightCol: U.uLightCol, uLightCount: U.uLightCount,
        uBase: { value: new THREE.Vector3(...this.base) },
        uLook: { value: this.look },
        uWob: { value: this.wob },
        uSway: { value: this.sway },
        uFaint: { value: this.faint },
      },
      ...(this.faint.x > 0
        ? {
            transparent: true,
            depthWrite: false,
            blending: THREE.CustomBlending,
            blendEquation: THREE.AddEquation,
            blendSrc: THREE.SrcAlphaFactor,
            blendDst: THREE.OneMinusSrcAlphaFactor,
            blendEquationAlpha: THREE.AddEquation,
            blendSrcAlpha: THREE.ZeroFactor,
            blendDstAlpha: THREE.OneFactor,
          }
        : {}),
    });
    const m = new THREE.LineSegments(geo, mat);
    m.name = `tprops:silk:${this.name}`;
    m.frustumCulled = this.n > 0;
    geo.computeBoundingSphere();
    if (geo.boundingSphere) geo.boundingSphere.radius += 1.5;
    this.mesh = m;
    this.geo = geo;
    parent?.add(m);
    return m;
  }

  /** re-upload after editing pos / tan / nrm / k in place (or after a reset() and new segs) */
  rebuild() {
    if (!this.geo) return;
    const g = this.geo;
    const cap = g.attributes.position.count / 2;
    if (this.n > cap) this.n = cap;
    g.attributes.position.array.set(this.pos.slice(0, cap * 6));
    g.attributes.aT.array.set(this.tan.slice(0, cap * 6));
    g.attributes.aN.array.set(this.nrm.slice(0, cap * 6));
    g.attributes.aK.array.set(this.k.slice(0, cap * 8));
    g.attributes.aB.array.set(this.b.slice(0, cap * 2));
    for (const k of ['position', 'aT', 'aN', 'aK', 'aB']) g.attributes[k].needsUpdate = true;
    g.setDrawRange(0, this.n * 2);
  }

  /** forget every segment (then seg() again and rebuild()) */
  reset() {
    this.pos.length = 0;
    this.tan.length = 0;
    this.nrm.length = 0;
    this.k.length = 0;
    this.b.length = 0;
    this.n = 0;
  }

  /** the point at index i of the position list */
  point(i, out = tA) {
    return out.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
  }
}
