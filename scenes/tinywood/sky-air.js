import * as THREE from 'three';
import { U } from '../../engine/material.js';
import { rampLinear } from '../../engine/palette.js';
import { canopyBeamAt } from '../../engine/canopy.js';
import { Rng, clamp, smoothstep } from '../../engine/noise.js';
import { SkyTops } from './sky-tops.js';
import './sky-ramps.js';

// Everything small that flies in Tiny Wood's air, in one pool and one draw call, at mouse size:
//   - rain: big drops (about 0.1 m, a bead with a pale glint) falling as long streaks leaning with the wind, crown
//     splashes about 0.5 m across where they land on the moss, the caps, the leaves and the stump (SkyTops: the clod's
//     tops seen from above), rings on the puddle (the water module draws its own);
//   - the thunderstorm: more and heavier drops, falling faster and slanting harder in the gusts;
//   - snow: big slow flakes (six-armed, turning as they fall) that settle a moment where they land;
//   - motes: pollen and dust glinting where they drift through a beam (or a coin of sun);
//   - dandelion seeds drifting past on the wind now and then, and the seed storm (sky.seedStorm): a slow blizzard of
//     parachutes lifting off the whole wood and rising.
// Point sprites with their own pixel glyphs (a streak, a crown, a flake, a parachute), depth-tested against the world.
// Everything spawns in the slab of air the camera sees, so the count on screen stays the same at every zoom.

const VERT = /* glsl */ `
in float aSize;
in vec3 aColor;
in vec3 aColor2;
in vec4 aShape; // x shape, y alpha (stipple), z lit (0 keeps its colour at night, 1 takes the light), w frame / age
in float aGlow;
out vec3 vColor;
out vec3 vColor2;
out float vGlow;
flat out float vShape;
flat out float vSize;
flat out float vAlpha;
flat out float vLit;
flat out float vFrame;
void main() {
  vColor = aColor;
  vColor2 = aColor2;
  vGlow = aGlow;
  vShape = aShape.x;
  vAlpha = aShape.y;
  vLit = aShape.z;
  vFrame = aShape.w;
  vSize = max(1.0, floor(aSize + 0.5));
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  gl_PointSize = vSize;
}
`;

const FRAG = /* glsl */ `
precision highp float;
precision highp int;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oNormal;
uniform float uPass;
uniform vec2 uPixOrigin;
uniform float uSlope;
uniform vec3 uTint;
in vec3 vColor;
in vec3 vColor2;
in float vGlow;
flat in float vShape;
flat in float vSize;
flat in float vAlpha;
flat in float vLit;
flat in float vFrame;
float bayer4(ivec2 p) {
  int i = (p.y & 3) * 4 + (p.x & 3);
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[i]) + 0.5) / 16.0;
}
void main() {
  if (uPass > 0.5) discard;
  float n = vSize;
  // pixel in the sprite, y up (0 at the bottom)
  vec2 px = floor(vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) * n);
  float c = floor(n * 0.5);
  int sh = int(vShape + 0.5);
  float accent = 0.0; // 1: this pixel takes the second colour
  if (sh == 1) {
    // a big raindrop falling: the drop a two-pixel bead at the bottom (its pale glint on top of it), the streak of its
    // fall a one-pixel line above, leaning with the wind, broken into a dotted wisp at its top
    float x = c + floor((px.y - c) * uSlope + 0.5);
    float bead = px.y < 4.0 ? 1.0 : 0.0;
    bool line = px.x == x || (bead > 0.5 && px.x == x + 1.0 && px.y > 0.5 && px.y < 3.5);
    if (!line) discard;
    if (px.y > n * 0.72 && mod(px.y, 2.0) > 0.5) discard;
    accent = (bead > 0.5 && px.y > 1.5 && px.y < 3.5 && px.x == x) ? 1.0 : 0.0;
  } else if (sh == 2) {
    // a splash (vFrame: 0..1 through its life): droplets thrown up and out in a little fan, then falling back, and a
    // ring spreading on the surface (a flat ellipse from the camera's 30 degrees), dotted as it fades
    float t = vFrame;
    vec2 d = px - vec2(c, 1.0);
    bool on = false;
    float R = max(1.5, (0.3 + 0.7 * sqrt(t)) * c);
    // the ring
    float e = length(vec2(d.x, d.y * 2.0));
    if (t > 0.15 && abs(e - R) < 0.6 && d.y > -1.5 && (t < 0.6 || mod(px.x + px.y, 2.0) < 0.5)) on = true;
    // the droplets: four, on parabolas
    for (int k = 0; k < 4; k++) {
      float sx = (float(k) - 1.5) * 0.7;
      float hx = sx * c * 1.6 * t;
      float hy = (2.2 + abs(float(k) - 1.5) * -0.6) * c * 0.9 * (t * 2.2 - t * t * 2.2);
      if (abs(d.x - floor(hx + 0.5)) < 0.5 && abs(d.y - floor(hy + 0.5)) < 0.5 && t < 0.92) { on = true; accent = 1.0; }
    }
    if (!on) discard;
  } else if (sh == 3) {
    // a big soft snowflake: a fluffy clump (a rounded blob, a pale heart, dithered edge pixels), turning a little
    vec2 d = px - c;
    float r = c + 0.35;
    float l = length(d + (vFrame > 0.5 ? vec2(0.3, -0.2) : vec2(-0.2, 0.3)));
    if (l > r) discard;
    if (l > r - 1.0 && c > 1.5 && bayer4(ivec2(px) + ivec2(int(vFrame * 3.0))) > 0.6) discard;
    accent = l < r * 0.5 ? 1.0 : 0.0;
  } else if (sh == 4) {
    // a mote glint: a little plus
    if (px.x != c && px.y != c) discard;
    accent = (px.x == c && px.y == c) ? 1.0 : 0.0;
  } else if (sh == 5) {
    // a dandelion seed: the pappus a fan of fine hairs opening upwards from the top of a long thin beak (crisp lines
    // from the hub to a ring of bright tips, the outer ones broken into dots), the seed at the bottom (second colour)
    float r = max(2.0, floor(n * 0.45));
    float hy = n - 1.0 - r;
    float dy = px.y - hy;
    bool on = false;
    float tip = 0.0;
    if (dy >= 0.0) {
      for (int k = 0; k < 7; k++) {
        if (k >= (n > 10.0 ? 7 : 5)) break;
        float m = n > 10.0 ? 6.0 : 4.0;
        float th = (-1.0 + 2.0 * float(k) / m) * 1.22 + (vFrame - 0.5) * 0.25;
        float tx = r * 1.2 * sin(th), ty = max(r * 0.85 * cos(th), 0.8);
        if (dy <= ty + 0.01) {
          float xk = c + floor(tx / ty * dy + 0.5);
          if (px.x == xk) { on = true; if (dy > ty - 1.0) tip = 1.0; }
        }
      }
    }
    // the beak down from the hub, leaning a little as it swings; the seed its last two pixels
    float lean = (vFrame - 0.5) * 0.35;
    float sx = c + floor(-dy * lean + 0.5);
    if (dy < 0.0 && px.y >= 0.0 && px.x == sx) { on = true; accent = px.y < 1.5 ? 1.0 : 0.0; }
    if (!on) discard;
    // the hairs are airy: only the tips are solid, the rest a half stipple
    if (tip < 0.5 && accent < 0.5 && dy > 0.5 && bayer4(ivec2(gl_FragCoord.xy)) > 0.62) discard;
  } else if (sh == 7) {
    // (polish 1: the finale's storm read as white T marks, confetti) a soft parachute: the pappus a round airy puff
    // (a ball of hairs, densest at its bright rim, stippled thinner towards its heart), a short beak under it and the
    // seed, swinging a little; vColor2 the seed and the shaded underside of the puff
    float r = max(3.0, floor(n * 0.4));
    vec2 hub = vec2(c + floor((vFrame - 0.5) * 1.5 + 0.5), n - 1.0 - r);
    vec2 d = px - hub;
    float l = length(d * vec2(1.0, d.y < 0.0 ? 1.15 : 1.0));
    bool on = false;
    if (l <= r + 0.3) {
      // the rim a solid ring of bright tips, the inside an airy stipple, the underside a darker half tone
      float rim = smoothstep(r - 1.6, r - 0.4, l);
      // (soft: a dense warm heart thinning to a ragged stippled rim, lit from above)
      float dens = mix(0.72, 0.38, rim) * (d.y < 0.0 ? 0.8 : 1.0);
      float hh = fract(sin(dot(px, vec2(12.9898, 78.233)) + floor(vFrame * 3.0) * 7.31) * 43758.5453);
      on = hh < dens;
      accent = d.y < -r * 0.35 ? 0.55 : 0.0;
    }
    // the beak and the seed
    float bx = c + floor((hub.x - c) * 0.3 + 0.5);
    if (!on && px.x == bx && px.y < hub.y - r * 0.4 && px.y >= 0.0) { on = true; accent = px.y < 1.5 ? 1.0 : 0.75; }
    if (!on) discard;
  } else if (sh == 6) {
    // a far seed (zoomed out): a pale dot over its seed
    if (px.x != c) discard;
    accent = px.y < c ? 1.0 : 0.0;
  }
  ivec2 pix = ivec2(gl_FragCoord.xy) + ivec2(uPixOrigin);
  if (vAlpha < 0.999 && bayer4(pix) >= vAlpha) discard;
  vec3 col = mix(vColor, vColor2, accent) * mix(vec3(1.0), uTint, vLit);
  oColor = vec4(col, vGlow);
  oNormal = vec4(0.5, 0.5, 1.0, 0.0);
}
`;

const K = { RAIN: 0, SPLASH: 1, DROP: 2, SNOW: 3, REST: 4, MOTE: 5, SEED: 6, STORM: 7 };
const SH = { square: 0, rain: 1, crown: 2, flake: 3, glint: 4, seed: 5, farSeed: 6, puff: 7 };
const KINDS = 8;

export class WoodAir {
  constructor({ scene, G, L, world, engine = null, capacity = 7000, seed = 83 }) {
    this.G = G;
    this.L = L;
    this.rng = new Rng(seed);
    this.cap = capacity;
    this.n = 0;
    const N = capacity;
    const f = () => new Float32Array(N);
    Object.assign(this, { x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(), age: f(), life: f(), size: f(), shape: f(), alpha: f(), lit: f(), glow: f(), frame: f(), r: f(), g: f(), b: f(), r2: f(), g2: f(), b2: f(), ph: f(), aux: f(), kind: new Uint8Array(N) });
    this.counts = new Int32Array(KINDS);
    this.want = new Int32Array(KINDS);

    const geo = new THREE.BufferGeometry();
    const dyn = (k) => new THREE.BufferAttribute(new Float32Array(N * k), k).setUsage(THREE.DynamicDrawUsage);
    this.aPos = dyn(3);
    this.aSize = dyn(1);
    this.aColor = dyn(3);
    this.aColor2 = dyn(3);
    this.aShape = dyn(4);
    this.aGlow = dyn(1);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aColor', this.aColor);
    geo.setAttribute('aColor2', this.aColor2);
    geo.setAttribute('aShape', this.aShape);
    geo.setAttribute('aGlow', this.aGlow);
    geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uPass: U.uPass, uPixOrigin: U.uPixOrigin, uSlope: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) } },
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.name = 'sky:air';
    scene.add(this.points);

    // where things land: the clod's tops seen from above (ground, water, the stump, caps, leaves)
    this.tops = new SkyTops({ G, L, world, engine, scene });

    const lin = (name, tone, season = 1) => new THREE.Vector3(...rampLinear(name, tone, season));
    this.C = {
      rain: [lin('wood.sky.rain', 1), lin('wood.sky.rain', 2), lin('wood.sky.rain', 2)],
      rainHead: lin('wood.sky.rain', 3),
      splash: lin('wood.sky.rain', 2),
      splashTip: lin('wood.sky.rain', 3),
      flake: [lin('wood.sky.flake', 1), lin('wood.sky.flake', 2), lin('wood.sky.flake', 2), lin('wood.sky.flake', 3)],
      mote: [lin('wood.sky.mote', 1), lin('wood.sky.mote', 2)],
      moteHi: lin('wood.sky.mote', 3),
      seed: [lin('wood.sky.seed', 2), lin('wood.sky.seed', 3)],
      seedDark: lin('wood.sky.seed', 0),
      // the storm's parachutes catch the low warm light: cream and pale gold, the underside a warm grey
      seedWarm: [lin('wood.sky.seed', 3).multiply(new THREE.Vector3(1.04, 0.98, 0.84)), lin('wood.sky.seed', 2).multiply(new THREE.Vector3(1.08, 1.0, 0.8))],
      seedShade: lin('wood.sky.seed', 1).multiply(new THREE.Vector3(1.0, 0.92, 0.82)),
    };
    this.slope = 0;
    this._tmp = { x: 0, y: 0, z: 0, gy: 0 };
    this._sd = { x: 0, y: 1, z: 0 };
    this.seedClock = 0;
  }

  emit(kind, x, y, z, vx, vy, vz, life, size, shape, c, c2, lit = 1, alpha = 1, glow = 0, aux = 0) {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    this.kind[i] = kind;
    this.x[i] = x; this.y[i] = y; this.z[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.age[i] = 0; this.life[i] = life;
    this.size[i] = size; this.shape[i] = shape; this.alpha[i] = alpha; this.lit[i] = lit; this.glow[i] = glow; this.frame[i] = 0;
    this.r[i] = c.x; this.g[i] = c.y; this.b[i] = c.z;
    this.r2[i] = c2.x; this.g2[i] = c2.y; this.b2[i] = c2.z;
    this.ph[i] = this.rng.float(0, 6.28);
    this.aux[i] = aux;
    this.counts[kind]++;
    return i;
  }

  kill(i) {
    this.counts[this.kind[i]]--;
    const j = --this.n;
    if (i === j) return;
    for (const k of KEYS) this[k][i] = this[k][j];
  }

  clearKind(kind) {
    for (let i = 0; i < this.n; i++) if (this.kind[i] === kind) this.kill(i--);
  }

  /** a random point in the air the camera sees, h metres over what is below (h in [h0, h1]); onScreen: on screen now */
  pick(view, h0, h1, out, top = false, onScreen = false) {
    const { T, right, fg, HW, HH, sinE, cosE } = view;
    const r = this.rng;
    const h = top ? h1 : r.float(h0, h1);
    const sx = r.float(-HW - 2, HW + 2);
    const D0 = (-HH - cosE * h) / sinE - 2, D1 = (onScreen ? HH - cosE * h : HH) / sinE + 2;
    let D = r.float(D0, D1);
    let x = T.x + right.x * sx + fg.x * D, z = T.z + right.z * sx + fg.z * D;
    let gy = this.tops.groundAt(x, z);
    if (gy < -40) gy = T.y;
    const sy = sinE * D + cosE * (gy + h - T.y);
    if (sy > HH + 1 || sy < -HH - cosE * h - 1) {
      D -= (cosE * (gy - T.y)) / sinE;
      x = T.x + right.x * sx + fg.x * D;
      z = T.z + right.z * sx + fg.z * D;
      gy = this.tops.groundAt(x, z);
      if (gy < -40) gy = T.y;
    }
    out.x = x; out.y = gy + h; out.z = z; out.gy = gy;
    return true;
  }

  /** inside the view slab (with a margin), so far-off particles get recycled when the camera moves */
  inView(view, x, y, z, m) {
    const { T, right, fg, HW, HH, sinE, cosE } = view;
    const dx = x - T.x, dz = z - T.z;
    const sx = dx * right.x + dz * right.z;
    const sy = sinE * (dx * fg.x + dz * fg.z) + cosE * (y - T.y);
    return Math.abs(sx) < HW + m && sy < HH + m && sy > -HH - m - 40;
  }
  inScreen(view, x, y, z, m) {
    const { T, right, fg, HW, HH, sinE, cosE } = view;
    const dx = x - T.x, dz = z - T.z;
    const sx = dx * right.x + dz * right.z;
    const sy = sinE * (dx * fg.x + dz * fg.z) + cosE * (y - T.y);
    return Math.abs(sx) < HW + m && Math.abs(sy) < HH + m;
  }

  update(dt, S) {
    const { view, wind, time } = S;
    const r = this.rng;
    const area = S.area;
    const ppu = view.ppu;
    const tmp = this._tmp;
    const sd = this._sd;
    const sv = U.uSunDir.value;
    sd.x = sv.x; sd.y = sv.y; sd.z = sv.z;
    this.tops.update(dt);
    // far out, things fall a little faster so they still read
    const zoomK = clamp(Math.pow(15 / ppu, 0.5), 1, 2.2);
    const wx = wind.dir.x, wz = wind.dir.z;
    const ws = wind.strength(4);

    // ---- targets ----
    const H = clamp((2.1 * view.HH) / view.cosE, 14, 120);
    const want = this.want;
    // (big drops: fewer than Homestead's rain, each one long and chunky)
    want[K.RAIN] = Math.round(clamp(S.rain, 0, 2) * 560 * area);
    want[K.SNOW] = Math.round(S.snow * 820 * area);
    want[K.MOTE] = Math.round(S.motes * 110 * area);
    // (polish 1: fewer, bigger and softer, rising in drifts)
    want[K.STORM] = Math.round(S.seedStorm * 170 * area * (ppu < 8 ? 0.8 : 1));
    const jumpRain = this._lastRain !== undefined && this._lastRain - S.rain > 0.35;
    const jumpSnow = this._lastSnow !== undefined && this._lastSnow - S.snow > 0.35;
    if (jumpRain) { this.clearKind(K.RAIN); this.clearKind(K.SPLASH); this.clearKind(K.DROP); }
    if (jumpSnow) { this.clearKind(K.SNOW); this.clearKind(K.REST); }
    if (this._lastStorm !== undefined && this._lastStorm - S.seedStorm > 0.35) this.clearKind(K.STORM);
    this._lastRain = S.rain;
    this._lastSnow = S.snow;
    this._lastStorm = S.seedStorm;

    // ---- rain: big drops, long streaks ----
    const storm = S.storm;
    const fall = (34 + 10 * storm) * zoomK;
    const lean = (1.6 + 2.2 * storm) * (1 + 0.8 * wind.gust);
    const rvx = wx * ws * lean * 6, rvz = wz * ws * lean * 6;
    const vsx = rvx * view.right.x + rvz * view.right.z;
    const vsy = view.sinE * (rvx * view.fg.x + rvz * view.fg.z) - view.cosE * fall;
    this.slope = clamp(vsx / Math.max(1e-3, -vsy), -0.9, 0.9);
    // (the sprite's middle is the particle; its bead is at the bottom: lift the sprite so the bead is where the drop is)
    // the streak: about a thirtieth of a second of the drop's fall on screen, at least a bead and a tail
    const len = Math.round(clamp(-vsy * ppu * 0.045, 7, 41)) | 1;
    this.rainLift = (len * 0.5 - 1) / (ppu * view.cosE);
    let need = want[K.RAIN] - this.counts[K.RAIN];
    for (let k = 0; k < need && this.n < this.cap; k++) {
      this.pick(view, 0, H, tmp, false, true);
      const c = this.C.rain[r.int(0, 2)];
      this.emit(K.RAIN, tmp.x, tmp.y, tmp.z, rvx, -fall * r.float(0.88, 1.12), rvz, 30, len, SH.rain, c, this.C.rainHead, 1, r.chance(0.25) ? 0.5 : 1);
    }

    // ---- snow: big slow flakes ----
    const sfall = 1.05 * zoomK;
    need = want[K.SNOW] - this.counts[K.SNOW];
    for (let k = 0; k < need && this.n < this.cap; k++) {
      this.pick(view, 0, H * 0.8, tmp, false, true);
      const near = r.chance(0.35);
      const c = this.C.flake[near ? 2 : r.int(0, 2)];
      // (about 0.3 m: 5 px at play zoom, the near ones 7)
      const size = Math.max(1, Math.round(clamp((near ? 0.42 : 0.28) * ppu, 1, 9))) | 1;
      this.emit(K.SNOW, tmp.x, tmp.y, tmp.z, 0, -sfall * (near ? 1.2 : r.float(0.7, 1.0)), 0, 80, size, size >= 3 ? SH.flake : SH.square, c, this.C.flake[3], 0.8, 1, 0.26, r.float(0.6, 1.4));
    }

    // ---- motes in the beams ----
    need = want[K.MOTE] - this.counts[K.MOTE];
    for (let k = 0; k < need && this.n < this.cap; k++) {
      // most of them where a shaft crosses the air (tries a few spots), the rest anywhere low in the light
      let ok = false;
      for (let t = 0; t < 8 && !ok; t++) {
        this.pick(view, 0.6, 12, tmp, false, true);
        ok = canopyBeamAt(tmp.x, tmp.y, tmp.z, sd) > 0.35;
      }
      if (!ok) break;
      const c = this.C.mote[r.int(0, 1)];
      this.emit(K.MOTE, tmp.x, tmp.y, tmp.z, 0, 0, 0, r.float(7, 14), 1, SH.square, c, this.C.moteHi, 0.35, 0, 0, r.next());
    }

    // ---- dandelion seeds drifting past now and then ----
    this.seedClock -= dt * S.seeds;
    if (this.seedClock <= 0 && S.seeds > 0.01) {
      this.seedClock = r.float(3, 9);
      // one to three seeds, blown in from upwind at the edge of the view
      const n = r.int(1, 3);
      const { T, right, fg, HW, HH } = view;
      const ws2 = wx * right.x + wz * right.z;
      for (let k = 0; k < n && this.n < this.cap; k++) {
        const sx = -Math.sign(ws2 || 1) * (HW + 2) + r.float(-1, 1);
        const sy = r.float(-0.6, 0.8) * HH;
        const h = r.float(1.5, 7);
        const D = (sy - view.cosE * h) / view.sinE;
        const x = T.x + right.x * sx + fg.x * D, z = T.z + right.z * sx + fg.z * D;
        const gy = Math.max(this.tops.groundAt(x, z), T.y - 4);
        const c = this.C.seed[r.int(0, 1)];
        this.emit(K.SEED, x, gy + h, z, 0, 0, 0, r.float(26, 40), 9, SH.seed, c, this.C.seedDark, 0.9, 0, 0, r.next());
      }
    }

    // ---- the seed storm: parachutes lifting off the whole wood and rising ----
    need = want[K.STORM] - this.counts[K.STORM];
    for (let k = 0; k < need && this.n < this.cap; k++) {
      // from the ground (most of them) or already on their way up
      const up = r.chance(this.counts[K.STORM] < want[K.STORM] * 0.3 ? 0.75 : 0.2);
      // in drifts: they lift off where a slow-moving patchwork says so (a few tries for a spot inside a drift)
      let okD = false;
      for (let t = 0; t < 5 && !okD; t++) {
        this.pick(view, up ? 3 : 0.1, up ? H * 0.9 : 1.2, tmp, false, true);
        const dn = 0.5 + 0.5 * Math.sin(tmp.x * 0.21 + time * 0.05 + Math.sin(tmp.z * 0.13) * 2.1) * Math.sin(tmp.z * 0.19 - time * 0.04 + Math.sin(tmp.x * 0.09) * 1.7);
        okD = dn > 0.62 || r.next() < 0.05;
      }
      if (!okD || (tmp.gy < -40 && !up)) continue;
      const c = this.C.seedWarm[r.int(0, 1)];
      this.emit(K.STORM, tmp.x, tmp.y, tmp.z, 0, r.float(0.5, 1.0), 0, r.float(24, 40), 9, SH.puff, c, this.C.seedShade, 0.75, 0, 0, r.next());
    }

    // ---- integrate ----
    const gust = 0.75 + 0.25 * Math.sin(time * 0.7) * Math.sin(time * 0.31 + 1.3);
    const seedPx = clamp(0.62 * ppu, 2, 15);
    const seedSize = seedPx < 5 ? 3 : Math.round(seedPx) | 1;
    const seedBig = Math.min(17, seedSize + 4) | 1;
    const seedShape = seedPx < 5 ? SH.farSeed : SH.seed;
    for (let i = 0; i < this.n; i++) {
      const kd = this.kind[i];
      this.age[i] += dt;
      const a = this.age[i];
      if (a > this.life[i] && kd !== K.RAIN) { this.kill(i--); continue; }
      if ((kd === K.SNOW || kd === K.MOTE || kd === K.STORM) && this.counts[kd] > want[kd] + 2 && r.next() < dt * 1.5) { this.kill(i--); continue; }
      let x = this.x[i], y = this.y[i], z = this.z[i];
      if (kd === K.RAIN) {
        x += this.vx[i] * dt; y += this.vy[i] * dt; z += this.vz[i] * dt;
        const top = this.tops.at(x, z);
        if (y <= top) {
          if (top > -40 && this.inView(view, x, top, z, 0)) this.splash(x, top, z, this.tops.waterAt(x, z), S.rain, ppu, storm);
          if (this.counts[K.RAIN] > want[K.RAIN]) { this.kill(i--); continue; }
          this.pick(view, 0, H, tmp, true);
          x = tmp.x; y = tmp.y; z = tmp.z;
          this.vy[i] = -fall * r.float(0.88, 1.12);
        } else if (!this.inView(view, x, y, z, 6)) {
          this.pick(view, 0, H, tmp);
          x = tmp.x; y = tmp.y; z = tmp.z;
        }
        this.vx[i] = rvx; this.vz[i] = rvz;
        this.size[i] = len;
      } else if (kd === K.SPLASH) {
        this.frame[i] = Math.min(1, a / this.life[i]);
      } else if (kd === K.DROP) {
        this.vy[i] -= 14 * dt;
        x += this.vx[i] * dt; y += this.vy[i] * dt; z += this.vz[i] * dt;
      } else if (kd === K.SNOW) {
        const ph = this.ph[i];
        x += (wx * ws * 1.6 * gust + Math.sin(a * 0.9 + ph) * 0.5) * dt;
        z += (wz * ws * 1.6 * gust + Math.cos(a * 0.7 + ph * 1.7) * 0.5) * dt;
        y += this.vy[i] * (0.85 + 0.25 * Math.sin(a * 1.3 + ph)) * dt;
        // turning: two frames
        this.frame[i] = Math.sin(a * this.aux[i] + ph) > 0 ? 1 : 0;
        const top = this.tops.at(x, z);
        if (y <= top + 0.02) {
          if (top > -40 && !this.tops.waterAt(x, z) && this.n < this.cap) {
            const j = this.emit(K.REST, x, top + 0.04, z, 0, 0, 0, r.float(1.2, 2.6), this.size[i], this.shape[i], { x: this.r[i], y: this.g[i], z: this.b[i] }, this.C.flake[2], this.lit[i], 1, 0.08);
            if (j >= 0) this.frame[j] = this.frame[i];
          }
          this.kill(i--);
          continue;
        }
        if (!this.inView(view, x, y, z, 8)) { this.kill(i--); continue; }
      } else if (kd === K.REST) {
        this.alpha[i] = Math.min(1, (this.life[i] - a) / 0.8);
      } else if (kd === K.MOTE) {
        const ph = this.ph[i];
        x += (wx * 0.3 + Math.sin(a * 0.6 + ph) * 0.28) * dt;
        z += (wz * 0.3 + Math.cos(a * 0.5 + ph * 2.1) * 0.28) * dt;
        y += Math.sin(a * 0.8 + ph * 3.3) * 0.16 * dt;
        // it shows only while it is in the light: a beam's shaft or a coin of sun near the ground
        // it shows only while it is in a beam's light, twinkling as it turns
        const inB = canopyBeamAt(x, y, z, sd) * Math.min(1, S.sun * 1.4) * S.beam;
        const fade = Math.min(1, a / 1.5, (this.life[i] - a) / 1.5);
        const tw = 0.5 + 0.5 * Math.sin(a * 3.6 + ph * 5.0);
        this.alpha[i] = fade * smoothstep(0.2, 0.5, inB) * (tw > 0.3 ? 1 : 0.5);
        const glint = tw > 0.985 && inB > 0.5 && this.aux[i] > 0.5 && ppu > 11;
        this.shape[i] = glint ? SH.glint : SH.square;
        this.size[i] = glint ? 3 : 1;
        this.glow[i] = 0.06 + 0.1 * inB;
        if (!this.inScreen(view, x, y, z, 3) || this.tops.groundAt(x, z) < -40) { this.kill(i--); continue; }
      } else if (kd === K.SEED || kd === K.STORM) {
        const ph = this.ph[i];
        const w2 = wind.strength(y);
        // carried on the wind, bobbing; the storm's rise in the warm evening air, slowing as they climb
        x += (wx * (0.7 + 2.4 * w2) * gust + Math.sin(a * 0.7 + ph) * 0.35) * dt;
        z += (wz * (0.7 + 2.4 * w2) * gust + Math.cos(a * 0.6 + ph * 1.9) * 0.35) * dt;
        if (kd === K.STORM) y += (this.vy[i] * (1 - 0.3 * smoothstep(10, 30, y)) + Math.sin(a * 1.1 + ph) * 0.25) * dt;
        else y += (Math.sin(a * 0.45 + ph) * 0.35 - 0.05) * dt;
        const fade = Math.min(1, a / 1.6, (this.life[i] - a) / 2.2);
        this.alpha[i] = fade * (kd === K.STORM ? 1 - smoothstep(28, 42, y) : 1);
        if (kd === K.STORM) {
          // the storm's parachutes: bigger, soft puffs (a dot from afar)
          this.size[i] = seedPx < 5 ? 3 : Math.min(25, Math.round(seedPx * (this.aux[i] > 0.6 ? 2.1 : 1.7)) | 1);
          this.shape[i] = seedPx < 5 ? SH.farSeed : SH.puff;
        } else {
          this.size[i] = this.aux[i] > 0.8 && seedShape === SH.seed ? seedBig : seedSize;
          this.shape[i] = seedShape;
        }
        // (they catch the low evening sun: a glow share keeps them bright through the tone curve)
        this.glow[i] = kd === K.STORM ? 0.18 : 0.08;
        this.frame[i] = 0.5 + 0.5 * Math.sin(a * 0.9 + ph);
        const gy = this.tops.at(x, z);
        if (y < gy + 0.2) y = gy + 0.2;
        if (!this.inScreen(view, x, y, z, kd === K.SEED ? 6 : 3)) { this.kill(i--); continue; }
      }
      this.x[i] = x; this.y[i] = y; this.z[i] = z;
    }
    this.flush();
  }

  /** a drop lands: a crown splash about 0.5 m across (none on water: the puddle draws its own rings), a few droplets */
  splash(x, y, z, water, amt, ppu, storm) {
    const r = this.rng;
    if (r.next() > 0.6 + 0.3 * Math.min(1, amt)) return;
    if (water) {
      // (a fleck of spray where it hits the puddle)
      if (r.chance(0.5)) this.emit(K.DROP, x, y + 0.05, z, 0, r.float(1.6, 2.4), 0, r.float(0.12, 0.2), 1, SH.square, this.C.splashTip, this.C.splashTip, 0.9);
      return;
    }
    const n = Math.round(clamp((0.55 + 0.15 * storm) * ppu, 5, 17)) | 1;
    // (the sprite's bottom row sits on the surface: the point is lifted by half the sprite's height on screen)
    this.emit(K.SPLASH, x, y + 0.03 + ((n * 0.5 - 1) / ppu) / 0.866, z, 0, 0, 0, r.float(0.3, 0.42), n, SH.crown, this.C.splash, this.C.splashTip, 0.9, 1, 0.05);
    const d = r.chance(0.5) ? 1 : 0;
    for (let k = 0; k < d && this.n < this.cap; k++) {
      const a = r.float(0, 6.28), sp = r.float(0.5, 1.1);
      this.emit(K.DROP, x, y + 0.08, z, Math.cos(a) * sp, r.float(2.2, 3.4), Math.sin(a) * sp, r.float(0.2, 0.34), 1, SH.square, this.C.splashTip, this.C.splashTip, 0.9);
    }
  }

  post() {}

  flush() {
    const n = this.n;
    const P = this.aPos.array, Sz = this.aSize.array, C = this.aColor.array, C2 = this.aColor2.array, Sh = this.aShape.array, G = this.aGlow.array;
    const lift = this.rainLift || 0;
    for (let i = 0; i < n; i++) {
      P[i * 3] = this.x[i]; P[i * 3 + 1] = this.y[i] + (this.kind[i] === K.RAIN ? lift : 0); P[i * 3 + 2] = this.z[i];
      Sz[i] = this.size[i];
      C[i * 3] = this.r[i]; C[i * 3 + 1] = this.g[i]; C[i * 3 + 2] = this.b[i];
      C2[i * 3] = this.r2[i]; C2[i * 3 + 1] = this.g2[i]; C2[i * 3 + 2] = this.b2[i];
      Sh[i * 4] = this.shape[i]; Sh[i * 4 + 1] = this.alpha[i]; Sh[i * 4 + 2] = this.lit[i]; Sh[i * 4 + 3] = this.frame[i];
      G[i] = this.glow[i];
    }
    for (const a of [this.aPos, this.aSize, this.aColor, this.aColor2, this.aShape, this.aGlow]) {
      a.needsUpdate = true;
      a.clearUpdateRanges();
      a.addUpdateRange(0, Math.max(1, n * a.itemSize));
    }
    this.points.geometry.setDrawRange(0, n);
    this.material.uniforms.uSlope.value = this.slope;
  }
}

const KEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'age', 'life', 'size', 'shape', 'alpha', 'lit', 'glow', 'frame', 'r', 'g', 'b', 'r2', 'g2', 'b2', 'ph', 'aux', 'kind'];
