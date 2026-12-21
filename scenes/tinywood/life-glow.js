import * as THREE from 'three';
import { Particles } from '../../engine/particles.js';
import { Rng } from '../../engine/noise.js';
import { ramp } from '../../engine/palette.js';
import { TAU, clamp, lerp, smooth, wob, lin, RAMP, U, CANOPY_U, canopyHole, canopyQ, canopyBeamAt } from './life-kit.js';

// Lights of the small life: fireflies at night (lantern-sized glows drifting low over the moss, blinking, a few of
// them lighting the moss under them), the fireflies that rise out of the moss on cue (the finale, the fairy ring) and
// their circle dance, and gnats dancing in the sunbeams by day (the gloom, Nov 30: a swarm in each of the sky's four
// all-day beams, and a few dim fireflies round the fairy ring by day).
//
// A firefly is a point sprite with its own shader (after the island's): a pale warm core and a dithered olive-gold
// halo that adds light to whatever is behind it, plus a touch of bloom. Gnats are single pixels (the engine's dots).

const FF_VERT = /* glsl */ `
in float aSize;
in vec3 aColor;
in float aGlow;
in float aShape;
out float vBright;
out float vSize;
out float vGlowK;
void main() {
  vBright = aGlow;
  vSize = aSize;
  vGlowK = aShape; // the glow share rides in the shape slot
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize;
}
`;
const FF_FRAG = /* glsl */ `
precision highp float;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oNormal;
uniform float uPass;
uniform vec2 uPixOrigin;
uniform sampler2D uPalette;
uniform float uRampFF;
uniform float uHalo;
in float vBright;
in float vSize;
in float vGlowK;
vec3 ff(int t) { return texelFetch(uPalette, ivec2(t, int(uRampFF) * 4 + 1), 0).rgb; }
float bayer4(ivec2 p) {
  int i = (p.y & 3) * 4 + (p.x & 3);
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[i]) + 0.5) / 16.0;
}
void main() {
  if (uPass > 0.5) discard;
  float n = vSize;
  vec2 c = floor(gl_PointCoord * n) + 0.5 - n * 0.5;
  float b = vBright;
  if (b < 0.02) discard;
  ivec2 pix = ivec2(gl_FragCoord.xy) + ivec2(uPixOrigin);
  float r = length(c);
  float R = n * 0.5 * (0.5 + 0.5 * smoothstep(0.1, 0.7, b)); // the glow grows as it lights up
  float core = n > 14.0 ? 1.6 : 1.0; // a 2 x 2 core (3 x 3 up close), one pixel at size 1
  vec3 col;
  float glow = 0.0;
  if (r < core) {
    col = mix(ff(1) * 0.6, ff(3), smoothstep(0.12, 0.6, b)) * (0.4 + 0.6 * b);
    if (r < 0.8) col *= 1.15;
    glow = vGlowK * b * b;
  } else {
    if (r >= R || b < 0.16) discard;
    // a disc of light in two greens: an inner checker and an outer sparse dither, brighter towards the middle
    float f = 1.0 - r / R;
    if (f < 0.35 && bayer4(pix) > f * 2.4) discard;
    bool odd = ((pix.x + pix.y) & 1) == 1;
    vec3 a1 = ff(1), a2 = ff(2);
    col = (odd ? a1 * (0.55 + 0.45 * f) : mix(a1, a2, 0.4 + 0.6 * f)) * uHalo * smoothstep(0.16, 0.55, b);
  }
  oColor = vec4(col, glow);
  oNormal = vec4(0.0);
}
`;

export function buildGlow(K) {
  const { L, world, rng, cond, scene, rig, ctx } = K;
  const S = L.SITES;
  const gy = (x, z) => world.heightAt(x, z);
  const ground = (x, z) => world.standHeight ? world.standHeight(x, z) : gy(x, z);
  const okGround = (x, z) => L.edgeDist(x, z) > 2.5 && L.waterDepthAt(x, z) < 0.01;

  // ------------------------------------------------------------------ firefly homes (the ambient ones)
  const homes = [];
  const addHomes = (n, cx, cz, r, test = null) => {
    for (let i = 0, k = 0; i < 600 && k < n; i++) {
      const a = rng.next() * TAU, d = Math.sqrt(rng.next()) * r;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (!okGround(x, z) || (test && !test(x, z))) continue;
      if (homes.some((h) => Math.hypot(h.x - x, h.z - z) < 2.6)) continue;
      homes.push({ x, z });
      k++;
    }
  };
  // round the puddle's shore, along the fern edge, the fairy ring, the meadow, the hamlet's edges, the stump's foot
  addHomes(12, S.puddle.x, S.puddle.z, 17, (x, z) => L.puddleE(x, z) > 1.08 && L.puddleE(x, z) < 1.7);
  addHomes(9, S.ferns.x + 4, S.ferns.z, 13);
  addHomes(6, S.fairyRing.x, S.fairyRing.z, 8);
  addHomes(8, S.meadow.x, S.meadow.z, 14);
  addHomes(9, S.hamlet.x, S.hamlet.z, 16, (x, z) => !L.houseAt(x, z, 1.5));
  addHomes(6, S.stump.x, S.stump.z, 15, (x, z) => Math.hypot(x - S.stump.x, z - S.stump.z) > S.stump.r + 2.5);
  addHomes(4, S.web.x + 3, S.web.z + 4, 7);
  const amb = homes.map((h) => ({
    hx: h.x, hz: h.z,
    seed: rng.float(0, 100),
    period: rng.float(3.4, 7.5),
    on: rng.float(1.2, 2.6),
    off: rng.float(0, 10),
    hy: rng.float(0.5, 1.7),
    x: h.x, y: 0, z: h.z, b: 0,
  }));

  // ------------------------------------------------------------------ the risen swarm and the dancers
  const NR = 110, ND = 16, NDANCE = 3;
  const risen = Array.from({ length: NR }, () => ({ on: false, t: 0, delay: 0, x: 0, y: 0, z: 0, gx: 0, gz: 0, y0: 0, top: 0, speed: 0, seed: rng.float(0, 100), period: rng.float(2.6, 5.5), lit: rng.float(1.2, 2.4), fade: 1, b: 0 }));
  let riseOn = false;
  // the dances: each its own ring of 16 (up to three at once: the fairy ring's and Old Toad's lullaby's never take
  // each other over); a dance's handle stops only that dance
  // (the first ring's seeds come off rng as the one ring's did, so nothing seeded after it moves)
  const ring0 = Array.from({ length: ND }, (_, i) => ({ sx: 0, sy: 0, sz: 0, x: 0, y: 0, z: 0, b: 0, seed: rng.float(0, 50), i }));
  const dances = Array.from({ length: NDANCE }, (_, k) => ({
    on: false, x: 0, z: 0, r: 3, t: 0, end: 0, fade: 0, gen: 0, born: 0,
    dancers: k ? ring0.map((d) => ({ ...d, seed: (d.seed + 17 * k) % 50 })) : ring0,
  }));
  let danceN = 0;
  const mossPoint = (cx, cz, r) => {
    for (let k = 0; k < 30; k++) {
      const a = rng.next() * TAU, d = Math.sqrt(rng.next()) * r;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (okGround(x, z)) return [x, z];
    }
    return [cx, cz];
  };
  function rise(on = true) {
    on = !!on;
    if (on === riseOn) return;
    riseOn = on;
    if (on) {
      // out of the moss round where you are looking, the fairy ring, the stump and the hamlet
      const cx = rig.target.x, cz = rig.target.z;
      risen.forEach((f, i) => {
        const pick = i % 5;
        const [x, z] = pick < 3 ? mossPoint(cx, cz, 24) : pick === 3 ? mossPoint(S.fairyRing.x, S.fairyRing.z, 9) : mossPoint(S.hamlet.x, S.hamlet.z, 14);
        f.on = true;
        f.t = 0;
        f.delay = rng.float(0, 6);
        f.x = f.gx = x;
        f.z = f.gz = z;
        f.y0 = ground(x, z) + 0.1;
        f.y = f.y0;
        f.top = f.y0 + rng.float(2, 13);
        f.speed = rng.float(0.35, 0.9);
        f.fade = 1;
      });
    }
  }
  /**
   * a circle dance round (x, z) at radius r for o.seconds (30): returns its handle { stop(), get on } (stop ends this
   * dance only). A free ring takes it (one that has faded out), else the oldest. dance(null) ends them all.
   */
  function startDance(x, z, r = 3, o = {}) {
    if (x === null || x === undefined || x === false) return stopDance();
    const dance = dances.find((d) => !d.on && d.fade <= 0.01) || dances.find((d) => !d.on) || dances.reduce((a, b) => (b.born < a.born ? b : a));
    dance.on = true;
    dance.gen++;
    dance.born = ++danceN;
    dance.x = x;
    dance.z = z;
    dance.r = Math.max(1.2, r);
    dance.t = 0;
    dance.end = o.seconds ?? 30;
    dance.fade = 0;
    for (const d of dance.dancers) {
      const a = rng.next() * TAU, dd = rng.float(6, 11);
      d.sx = x + Math.cos(a) * dd;
      d.sz = z + Math.sin(a) * dd;
      d.sy = ground(d.sx, d.sz) + rng.float(0.5, 3);
    }
    const gen = dance.gen;
    const mine = () => dance.gen === gen;
    return {
      stop() {
        if (mine() && dance.on) dance.on = false;
        return true;
      },
      get on() {
        return mine() && dance.on;
      },
    };
  }
  /** every dance ends (they fade out) */
  function stopDance() {
    for (const d of dances) d.on = false;
    return true;
  }

  // ------------------------------------------------------------------ (the gloom, Nov 30) day fireflies at the fairy ring
  // a few dim ones drift low round the ring all day in its beam (the ring's magic), out in rain and the cold; their
  // own seed, so nothing seeded before them moves
  const grng = new Rng(4473);
  const FR = S.fairyRing;
  const dayFF = Array.from({ length: 8 }, (_, i) => ({
    a0: (i / 8) * TAU + grng.float(-0.3, 0.3), r: FR.r * grng.float(0.55, 1.15), hy: grng.float(0.3, 1.4),
    seed: grng.float(0, 100), period: grng.float(2.6, 5.2), lit: grng.float(0.8, 1.9), dir: grng.chance(0.5) ? 1 : -1,
  }));
  let dayLevel = 0;

  // ------------------------------------------------------------------ the sprite set and its lights
  const CAP = amb.length + NR + ND * NDANCE + dayFF.length;
  const ffp = new Particles({ capacity: CAP, lit: 0, name: 'life:fireflies' });
  const uHalo = { value: 1 };
  ffp.points.material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: FF_VERT,
    fragmentShader: FF_FRAG,
    uniforms: { uPass: U.uPass, uPixOrigin: U.uPixOrigin, uPalette: U.uPalette, uRampFF: { value: ramp(RAMP('firefly')) }, uHalo },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.AddEquation,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  ffp.points.renderOrder = 10;
  ffp.points.userData.tinyLife = true;
  scene.add(ffp.points);
  // a few of the nearest bright ones light the moss under them (lantern-sized pools)
  const NL = 3;
  const lights = [];
  for (let i = 0; i < NL; i++) lights.push(ctx.engine.addLight({ pos: new THREE.Vector3(0, -99, 0), radius: 2.6, color: '#c4dc72', intensity: 0, night: true, seed: 11 + i * 7 }));

  let level = 0; // the ambient fireflies, 0 none .. 1 a full night
  const goal = () => {
    if (cond.cold || cond.winter || cond.rain > 0.4 || cond.snowing > 0.3) return 0;
    const h = cond.hour;
    return clamp(Math.max(smooth((h - 20.0) / 0.9), smooth((5.0 - h) / 0.8))) * (cond.autumn ? 0.6 : 1);
  };
  const live = []; // the sprites drawn this frame (for the lights)

  function update(dt, time) {
    const g = goal();
    level = cond.jump ? g : level + (g - level) * Math.min(1, dt * 0.5);
    const dg = cond.cold || cond.winter || cond.rain > 0.4 || cond.snowing > 0.3 ? 0 : cond.day * (1 - level);
    dayLevel = cond.jump ? dg : dayLevel + (dg - dayLevel) * Math.min(1, dt * 0.4);
    // the risen swarm
    for (const f of risen) {
      if (!f.on) continue;
      f.t += dt;
      if (!riseOn) {
        f.fade -= dt * rng.float(0.2, 0.45);
        if (f.fade <= 0) {
          f.on = false;
          continue;
        }
      }
      const u = f.t - f.delay;
      if (u < 0) continue;
      f.y = Math.min(f.top, f.y0 + u * f.speed) + (riseOn ? 0 : (1 - f.fade) * 2);
      const tt = time + f.seed;
      f.x = f.gx + wob(tt * 0.12, f.seed) * 2.2 * smooth(u / 4);
      f.z = f.gz + wob(tt * 0.1, f.seed + 4) * 2.2 * smooth(u / 4);
    }
    // the dances
    for (const dance of dances) {
      if (dance.on) {
        dance.t += dt;
        dance.fade = Math.min(1, dance.fade + dt * 0.6);
        if (dance.t > dance.end) dance.on = false;
      } else dance.fade = Math.max(0, dance.fade - dt * 0.4);
    }
  }

  function draw(time) {
    const p = ffp;
    let n = 0;
    live.length = 0;
    const ppu = rig.ppu;
    // lantern-sized: about 1.45 m of glow (22 px at the play zoom), smaller far out, and a third of them far out
    // (polish 2, LOOK round 2 S4) capped on screen: close views keep small glints with a modest halo, never 20 to 40 px
    // fuzzballs across the frame (the finale leaning in over the lit wood); the risen and dancing ones smaller still
    const size = ppu < 6 ? 2 : Math.round(clamp(ppu * 1.45, 7, 18));
    const sizeUp = Math.min(size, 11);
    const thin = ppu < 6;
    const gk = ppu >= 8 ? 0.5 : 0.2;
    const put = (x, y, z, b, sz = size) => {
      if (n >= CAP || b < 0.02) return;
      p.x[n] = x;
      p.y[n] = y;
      p.z[n] = z;
      p.size[n] = sz;
      p.glow[n] = b;
      p.shape[n] = gk;
      p.r[n] = p.g[n] = p.b[n] = 1;
      n++;
      if (b > 0.4) live.push(x, y, z, b);
    };
    const day = cond.day;
    if (level > 0.01) {
      for (let i = 0; i < amb.length; i++) {
        if (thin && i % 3) continue;
        const f = amb[i];
        const t = time + f.seed;
        K.wind(f.hx, 1, f.hz, _w);
        f.x = f.hx + wob(t * 0.11, f.seed) * 2.4 + _w.x * 0.8;
        f.z = f.hz + wob(t * 0.1, f.seed + 4) * 2.4 + _w.z * 0.8;
        f.y = gy(f.x, f.z) + f.hy + 0.45 * wob(t * 0.13, f.seed + 9) + Math.sin(t * 1.3) * 0.08;
        const u = (time + f.off) % f.period;
        f.b = smooth(u / 0.35) * (1 - smooth((u - f.on) / 0.45));
        put(f.x, f.y, f.z, Math.max(f.b, 0.07) * level);
      }
    }
    // the risen ones (any hour: the story calls them), dimmer by day
    const dayK = 1 - day * 0.45;
    for (const f of risen) {
      if (!f.on || f.t < f.delay) continue;
      const u = (time + f.seed) % f.period;
      const blink = smooth(u / 0.3) * (1 - smooth((u - f.lit) / 0.5));
      const grow = smooth((f.t - f.delay) / 1.5);
      put(f.x, f.y, f.z, Math.max(blink, 0.25) * grow * f.fade * dayK, sizeUp);
    }
    // the circle dances: they fly in, then circle and bob, a blink wave running round the ring
    for (const dance of dances) {
      if (dance.fade <= 0.01) continue;
      const k = smooth(clamp(dance.t / 2.8));
      for (const d of dance.dancers) {
        const a = (d.i / ND) * TAU + dance.t * 0.55;
        const tx = dance.x + Math.cos(a) * dance.r, tz = dance.z + Math.sin(a) * dance.r;
        const ty = ground(dance.x, dance.z) + 1.3 + Math.sin(a * 2 + dance.t * 1.6) * 0.45;
        d.x = lerp(d.sx, tx, k);
        d.z = lerp(d.sz, tz, k);
        d.y = lerp(d.sy, ty, k) + (dance.on ? 0 : (1 - dance.fade) * 3);
        const wave = 0.5 + 0.5 * Math.sin(dance.t * 2.4 - (d.i / ND) * TAU * 2);
        put(d.x, d.y, d.z, (0.35 + 0.65 * wave) * dance.fade * dayK, sizeUp);
      }
    }
    // the fairy ring's day fireflies: small, dim, circling slowly low over the ring
    if (dayLevel > 0.02 && Math.hypot(FR.x - rig.target.x, FR.z - rig.target.z) < 50) {
      const gy0 = ground(FR.x, FR.z);
      for (const f of dayFF) {
        const t = time + f.seed;
        const a = f.a0 + f.dir * time * 0.09 + wob(t * 0.07, f.seed) * 0.5;
        const r = f.r + wob(t * 0.11, f.seed + 3) * 0.5;
        const u = t % f.period;
        const blink = smooth(u / 0.3) * (1 - smooth((u - f.lit) / 0.45));
        put(FR.x + Math.cos(a) * r, gy0 + f.hy + 0.3 * wob(t * 0.15, f.seed + 7), FR.z + Math.sin(a) * r, Math.max(blink, 0.22) * dayLevel * 0.74, Math.min(sizeUp, 9));
      }
    }
    p.count = n;
    p.flush();
    // the lights: the brightest few near the view's centre
    for (let i = 0; i < NL; i++) {
      let best = -1, bs = 0;
      for (let j = 0; j < live.length; j += 4) {
        const d = Math.hypot(live[j] - rig.target.x, live[j + 2] - rig.target.z);
        const sc = live[j + 3] / (1 + d * 0.08);
        let taken = false;
        for (let q = 0; q < i; q++) if (lights[q]._src === j) taken = true;
        if (!taken && sc > bs) {
          bs = sc;
          best = j;
        }
      }
      const l = lights[i];
      l._src = best;
      if (best >= 0 && cond.night) {
        l.pos.set(live[best], live[best + 1] - 0.2, live[best + 2]);
        l.intensity = 1.1 * live[best + 3];
        l.on = true;
      } else {
        l.intensity = 0;
        l.on = false;
      }
    }
  }

  // ------------------------------------------------------------------ gnats in the sunbeams
  const NS = 7, PER = 22;
  const swarmHomes = [];
  for (const [cx, cz, r] of [[S.meadow.x - 3, S.meadow.z + 2, 8], [S.fairyRing.x, S.fairyRing.z, 5], [S.hamlet.x - 2, S.hamlet.z - 6, 7], [S.puddle.x + 10, S.puddle.z - 6, 5], [S.knoll.x - 6, S.knoll.z + 6, 5], [S.ferns.x + 10, S.ferns.z + 4, 5], [S.stump.x + 9, S.stump.z + 9, 4]]) {
    const [x, z] = mossPoint(cx, cz, r);
    swarmHomes.push({ x, z });
  }
  const swarms = swarmHomes.slice(0, NS).map((h, i) => ({ home: h, bx: h.x, bz: h.z, x: h.x, z: h.z, y: 0, wx: 0, wz: 0, beam: false, seed: rng.float(0, 60), scatter: 0, i }));
  const _w = { x: 0, y: 0, z: 0 };
  const _cq = { x: 0, z: 0 }, _ch = { x: 0, z: 0, r: 0 };
  const gnatSeeds = Array.from({ length: NS * PER }, () => [rng.float(0, 50), rng.float(0.6, 1.4), rng.float(0, 1)]);
  const cGnat = lin('#fff4cc'), cGnatDim = lin('#a8a07a');
  let beamCheck = 0;
  const gnatLevel = () => {
    if (cond.rain > 0.3 || cond.snowing > 0.3 || cond.fog > 0.6) return 0;
    const morning = smooth((cond.hour - 6) / 1) * (1 - smooth((cond.hour - 11.5) / 1.5));
    const k = cond.day * cond.fair * (0.45 + 0.55 * morning);
    return cond.winter ? k * 0.4 : k;
  };
  function gnatUpdate(dt, time) {
    beamCheck -= dt;
    if (beamCheck < 0) {
      beamCheck = 4;
      // the canopy's big gaps (engine/canopy.js, the sky's beams come down through them): each swarm dances in the
      // shaft of the nearest one to its home, if there is one within reach, else over its home
      const on = CANOPY_U.uCanopy.value.x > 0.3;
      const H = CANOPY_U.uCanopyH.value, W = CANOPY_U.uCanopyW.value;
      for (const s of swarms) {
        s.bx = s.home.x;
        s.bz = s.home.z;
        s.beam = false;
        if (!on) continue;
        canopyQ(s.home.x, 0, s.home.z, U.uSunDir.value, _cq);
        const ix = Math.floor(_cq.x / H.x), iz = Math.floor(_cq.z / H.x);
        let bd = 16;
        for (let a = -1; a <= 1; a++) {
          for (let b = -1; b <= 1; b++) {
            canopyHole(ix + a, iz + b, _ch);
            if (_ch.r <= 0) continue;
            // the gap's pool on the ground (y 0): back from canopy space by the drift
            const gx = _ch.x + W.x * W.z, gz = _ch.z + W.y * W.z;
            const d = Math.hypot(gx - s.home.x, gz - s.home.z);
            if (d < bd && okGround(gx, gz)) {
              bd = d;
              s.bx = gx;
              s.bz = gz;
              s.beam = true;
            }
          }
        }
      }
    }
    for (const s of swarms) {
      s.scatter = Math.max(0, s.scatter - dt * 0.35);
      const k = cond.jump ? 1 : Math.min(1, dt * 0.2);
      s.x += (s.bx - s.x) * k;
      s.z += (s.bz - s.z) * k;
      // the wind leans the swarm downwind a little (more in a gust), it settles back when it drops
      K.wind(s.x, 2.5, s.z, _w);
      s.wx += (_w.x * 0.9 - s.wx) * Math.min(1, dt * 0.8);
      s.wz += (_w.z * 0.9 - s.wz) * Math.min(1, dt * 0.8);
      s.y = gy(s.x, s.z);
      // heroes walking through scatter them a moment
      for (const h of [K.heroes.mouse, K.heroes.frog, K.heroes.bee, K.heroes.elf]) if (h?.has && Math.hypot(h.x - s.x, h.z - s.z) < 1.6) s.scatter = 1;
    }
  }
  function gnatDraw(time) {
    const lv = gnatLevel();
    if (lv < 0.05) return;
    const dots = K.dots;
    const big = rig.ppu >= 17 ? 2 : 1; // a pixel far out, two from just over the play zoom (they glint)
    // the sky's beams (sky.light.beams, 0..1): gnats show bright inside a shaft (engine/canopy.js canopyBeamAt), and
    // only a few dim ones in the shade outside it
    const beamsK = K.modules.sky?.light?.beams ?? 0;
    const sd = U.uSunDir.value;
    const canopyOn = CANOPY_U.uCanopy.value.x > 0.3;
    for (const s of swarms) {
      if (Math.hypot(s.x - rig.target.x, s.z - rig.target.z) > 40) continue;
      const nOn = Math.round(PER * lv);
      for (let k = 0; k < nOn; k++) {
        const [sd0, sp, hy] = gnatSeeds[s.i * PER + k];
        const t = time * sp + sd0;
        const spread = 0.62 + s.scatter * 2.5;
        const x = s.x + s.wx + wob(t * 1.7, sd0) * spread + Math.sin(t * 9 + sd0) * 0.06;
        const z = s.z + s.wz + wob(t * 1.5, sd0 + 3) * spread + Math.cos(t * 8 + sd0) * 0.06;
        const hh = 2.7 + hy * 1.6 + wob(t * 1.2, sd0 + 7) * 0.45 + s.scatter * 1.2; // over the flower heads
        const y = s.y + hh;
        // up the beam's slanting shaft: higher is further towards the light
        const sl = s.beam ? hh / Math.max(0.18, sd.y) : Math.min(4, hh / Math.max(0.25, sd.y));
        const xs = x + sd.x * sl, zs = z + sd.z * sl;
        const inBeam = canopyOn && beamsK > 0.12 && canopyBeamAt(xs, y, zs, sd) > 0.4;
        if (!inBeam && k % 3) continue;
        const glint = inBeam ? Math.sin(t * 3.3 + sd0 * 2) > -0.2 : Math.sin(t * 3.3 + sd0 * 2) > 0.8;
        dots.add(xs, y, zs, big, 0, glint ? cGnat : cGnatDim, glint ? (inBeam ? 0.6 * Math.max(0.5, beamsK) : 0.15) : 0.03);
      }
    }
  }

  // ------------------------------------------------------------------ (the gloom, Nov 30) gnats in the four all-day beams
  // the sky's beams (sky.beamSpots: the hamlet's green, the fairy ring, the stump's top, Mossrock's lookout) stand all
  // day: a swarm dances in each shaft, over the spot and up the slant towards the sun, bright where the shaft lights it
  const brng = new Rng(4471);
  const NB = 4, PERB = 26;
  const beamSwarms = Array.from({ length: NB }, (_, i) => ({ i, scatter: 0, wx: 0, wz: 0, seed: brng.float(0, 60) }));
  const beamSeeds = Array.from({ length: NB * PERB }, () => [brng.float(0, 50), brng.float(0.6, 1.4), brng.float(0, 1), brng.float(0, 1)]);
  const beamLevel = () => {
    if (cond.rain > 0.3 || cond.snowing > 0.3 || cond.fog > 0.6) return 0;
    const k = cond.day * (0.35 + 0.65 * cond.fair);
    return cond.winter ? k * 0.4 : k;
  };
  function beamUpdate(dt) {
    const spots = K.modules.sky?.beamSpots;
    if (!spots) return;
    for (const s of beamSwarms) {
      const o = spots[s.i];
      if (!o) continue;
      s.scatter = Math.max(0, s.scatter - dt * 0.35);
      K.wind(o.x, (o.y || 0) + 2.5, o.z, _w);
      s.wx += (_w.x * 0.7 - s.wx) * Math.min(1, dt * 0.8);
      s.wz += (_w.z * 0.7 - s.wz) * Math.min(1, dt * 0.8);
      for (const h of [K.heroes.mouse, K.heroes.frog, K.heroes.bee, K.heroes.elf]) if (h?.has && Math.hypot(h.x - o.x, h.z - o.z) < 1.8 && Math.abs(h.y - (o.y || 0)) < 3) s.scatter = 1;
    }
  }
  function beamDraw(time) {
    const spots = K.modules.sky?.beamSpots;
    const lv = beamLevel();
    if (!spots || lv < 0.05 || CANOPY_U.uCanopy.value.x <= 0.3) return;
    const dots = K.dots;
    const big = rig.ppu >= 17 ? 2 : 1;
    const sd = U.uSunDir.value, sy = Math.max(sd.y, 0.12);
    const B = CANOPY_U.uCanopyB.value;
    for (const s of beamSwarms) {
      const o = spots[s.i];
      const bk = B[s.i] ? B[s.i].w : 0;
      if (!o || bk < 0.08) continue;
      if (Math.hypot(o.x - rig.target.x, o.z - rig.target.z) > 45) continue;
      const nOn = Math.round(PERB * lv * Math.min(1, bk * 1.4));
      const spread = (o.r || 3.5) * 0.32 + s.scatter * 2.2;
      for (let k = 0; k < nOn; k++) {
        const [sd0, sp, hy, ph] = beamSeeds[s.i * PERB + k];
        const t = time * sp + sd0;
        const x = o.x + s.wx + wob(t * 1.5, sd0) * spread + Math.sin(t * 9 + sd0) * 0.06;
        const z = o.z + s.wz + wob(t * 1.4, sd0 + 3) * spread + Math.cos(t * 8 + sd0) * 0.06;
        const hh = 0.9 + hy * 3.4 + wob(t * 1.1, sd0 + 7) * 0.5 + s.scatter * 1.2;
        const y = (o.y || 0) + hh;
        // up the shaft's slant: a point hh over the spot is hh / sun-height towards the sun
        const xs = x + sd.x * (hh / sy), zs = z + sd.z * (hh / sy);
        const inBeam = canopyBeamAt(xs, y, zs, sd) > 0.3;
        if (!inBeam && k % 4) continue;
        const glint = Math.sin(t * 3.1 + ph * 6.3) > (inBeam ? -0.3 : 0.8);
        dots.add(xs, y, zs, big, 0, glint ? cGnat : cGnatDim, glint ? (inBeam ? 0.62 * Math.max(0.55, bk) : 0.12) : 0.03);
      }
    }
  }

  const fireflies = {
    rise,
    dance: startDance,
    stopDance,
    get level() {
      return level;
    },
    get rising() {
      return riseOn;
    },
    get dancing() {
      return dances.some((d) => d.on);
    },
  };
  return {
    update(dt, time) {
      update(dt, time);
      gnatUpdate(dt, time);
      beamUpdate(dt);
    },
    draw(time) {
      draw(time);
      gnatDraw(time);
      beamDraw(time);
    },
    alarm(x, z, r) {
      for (const s of swarms) if (Math.hypot(s.x - x, s.z - z) < r) s.scatter = 1;
      const spots = K.modules.sky?.beamSpots;
      for (const s of beamSwarms) if (spots?.[s.i] && Math.hypot(spots[s.i].x - x, spots[s.i].z - z) < r) s.scatter = 1;
    },
    fireflies,
    ambient: amb,
    swarms,
  };
}
