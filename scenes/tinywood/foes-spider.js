import * as THREE from 'three';
import { hexToLinear } from '../../engine/palette.js';
import { SkinRig, ellipsoid, capsule, cylinder, warp, TAU } from '../crypt/hero-kit.js';
import { RAMP, foeMat, eyeMat, top, env, clamp, sstep } from './foes-kit.js';

// The spiders of the dark wood (the dark rework, Dec 4; docs/tinywood/fight.md). An original design: black, with
// violet only in the sheen on its top (darker since Dec 7), pale bone spots down the back, eight red eyes that glow,
// pale fangs, long arched legs with pale joints. One model at three sizes and shapes (Old Mother Silk, the fourth,
// is foes-mother.js):
//   hatchling   knee high, comes in swarms, one arrow, pops
//   hunter      waist to head high, leaps at her from 6 m, two or three arrows or one in the eyes
//   spinner     sits still, fat with silk, shoots a glob that slows her for 3 s, dies easily
// Weak spots: the eyes, and the belly while it rears or leaps.

// a dead spider's legs: how far each leg turns at the hip and folds at the knee (radians)
export const CURL = { lift: -2.1, knee: -0.9 };
export const LEAP = { min: 2.6, max: 6.6, wind: 0.38, T: 0.55, H: 1.15, dmg: 1, cool: 2.6, hitR: 0.95 };
export const GLOB = { n: 10, speed: 10, life: 1.8, hitR: 0.62, slow: 3, reach: 11, cool: 2.8, at: 0.32, dur: 0.6 };

const LEGS = [{ a: 0.62, hz: 0.3 }, { a: 1.2, hz: 0.19 }, { a: 1.86, hz: 0.07 }, { a: 2.5, hz: -0.04 }];

let M = null;
function materials() {
  return (M ||= {
    body: foeMat(RAMP.chitin, RAMP.bone, { lift: 0.07, skyK: 0.46 }),
    eye: eyeMat(RAMP.eyeRed, [1.2, 0.1, 0.05], 0.05),
  });
}

/** o: { abd (the abdomen's size), leg (the legs' length), fine (more faces: the big ones), eyes (their size), spots (the bone spots' size), thick (the legs) } */
function buildSpider(Mt, o = {}) {
  const ab = o.abd ?? 1, ll = o.leg ?? 1, fine = o.fine ?? 1, ek = o.eyes ?? 1, sk = o.spots ?? 1, th = o.thick ?? 1;
  const R = new SkinRig(`foe-${o.name || 'spider'}`);
  R.bone('body', null, 0, 0.5, 0);
  R.bone('ceph', 'body', 0, 0.5, 0.12);
  R.bone('abd', 'body', 0, 0.54, -0.1);
  for (const [s, k] of [['L', 1], ['R', -1]]) R.bone('jaw' + s, 'ceph', k * 0.07, 0.44, 0.36);
  const legs = [];
  for (let i = 0; i < 4; i++) {
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      const dx = k * Math.sin(LEGS[i].a), dz = Math.cos(LEGS[i].a);
      const hip = [k * 0.16, 0.46, LEGS[i].hz];
      const at = (d, y) => [hip[0] + dx * d * ll, y, hip[2] + dz * d * ll];
      const L = { i, s, k, dx, dz, hip, knee: at(0.42, 0.9 + 0.04 * (i % 2)), ankle: at(0.84, 0.4), foot: at(1.0, 0.02), leg: `leg${i}${s}`, shin: `shin${i}${s}`, tag: `L${i}${s}` };
      R.bone(L.leg, 'body', ...hip);
      R.bone(L.shin, L.leg, ...L.knee);
      legs.push(L);
    }
  }
  const seg = (n) => Math.max(4, Math.round(n * fine));

  // the head: low and wide, the eyes across its front
  R.add(ellipsoid(0.25, 0.18, 0.28, 0, 0.52, 0.16, seg(12), seg(8)), Mt.body, 'ceph', { light: top(0.02, 0.14) });
  // eight red eyes: two big ones in front, two beside them, four small ones over the brow
  const eyes = [[0.075, 0.585, 0.405, 0.05], [0.165, 0.6, 0.325, 0.034], [0.06, 0.672, 0.33, 0.022], [0.14, 0.662, 0.25, 0.022]];
  for (const [x, y, z, r] of eyes) for (const k of [1, -1]) R.add(ellipsoid(r * ek, r * ek, r * ek * 0.8, k * x, y, z, 6, 4), Mt.eye, 'ceph');
  // the jaws: dark lumps, a pale fang curving down from each
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    R.add(ellipsoid(0.062, 0.085, 0.065, k * 0.07, 0.42, 0.37, 6, 5), Mt.body, 'jaw' + s, { light: -0.04 });
    R.add(cylinder([k * 0.07, 0.37, 0.41], [k * 0.045, 0.2, 0.47], 0.024, 0.003, 5), Mt.body, 'jaw' + s, { blend: 1, light: 0.12 });
    R.add(capsule([k * 0.13, 0.45, 0.36], [k * 0.15, 0.33, 0.5], 0.026, 4, 1), Mt.body, 'ceph', { light: 0.05 });
  }
  // the abdomen: a fat drop, pointed behind, a violet sheen over its top, pale bone spots down the back
  const AC = [0, 0.6, -0.1 - 0.42 * ab], AR = [0.34 * ab, 0.3 * ab, 0.44 * ab];
  const abd = warp(ellipsoid(AR[0], AR[1], AR[2], AC[0], AC[1], AC[2], seg(14), seg(10)), (v) => {
    const b = clamp((AC[2] - v.z) / AR[2], 0, 1);
    v.x *= 1 - 0.3 * b * b;
    v.y += 0.05 * ab * b * b;
  });
  R.add(abd, Mt.body, 'abd', { tag: 'abd', light: (x, y, z, nx, ny) => 0.16 * clamp(ny, 0, 1) - 0.08 * clamp(-ny, 0, 1) + 0.05 * Math.sin(z * 19) * clamp(ny, 0, 1) });
  for (let j = 0; j < 5; j++) {
    const dz = (0.26 - j * 0.15) * ab, hx = (0.105 - j * 0.014) * ab;
    const zc = AC[2] + dz;
    const r = (0.062 - j * 0.007) * ab * sk;
    for (const k of j === 0 ? [0] : [1, -1]) {
      const x = j === 0 ? 0 : k * hx;
      const u = 1 - (x / AR[0]) ** 2 - (dz / AR[2]) ** 2;
      const y = AC[1] + AR[1] * Math.sqrt(Math.max(0.05, u)) - 0.012;
      R.add(ellipsoid(j === 0 ? r * 1.5 : r, r * 0.45, r * 1.15, x, y, zc, 6, 4), Mt.body, 'abd', { tag: 'abd', blend: 1, light: 0.1 });
    }
  }
  if (o.spinner) R.add(cylinder([0, 0.5, AC[2] - AR[2] * 0.82], [0, 0.44, AC[2] - AR[2] * 1.02], 0.07, 0.03, 5), Mt.body, 'abd', { tag: 'abd', blend: 1, light: -0.1 });
  R.add(ellipsoid(0.1, 0.09, 0.1, 0, 0.53, -0.06, 6, 4), Mt.body, 'body', { light: -0.03 }); // the waist
  // the legs: long and arched, the knees high, pale at the joints
  for (const L of legs) {
    const t = { tag: L.tag };
    // (the joints: a dim bone colour, the one pale thing on a leg, so the legs still read against the dark)
    R.add(capsule(L.hip, L.knee, 0.042 * th, seg(5), 1), Mt.body, L.leg, { ...t, light: top(0.0, 0.1) });
    R.add(ellipsoid(0.056 * th, 0.05 * th, 0.056 * th, ...L.knee, 5, 4), Mt.body, L.leg, { ...t, blend: 1, light: -0.2 });
    R.add(capsule(L.knee, L.ankle, 0.032 * th, seg(5), 1), Mt.body, L.shin, { ...t, light: top(0.02, 0.1) });
    R.add(ellipsoid(0.04 * th, 0.036 * th, 0.04 * th, ...L.ankle, 5, 4), Mt.body, L.shin, { ...t, blend: 1, light: -0.26 });
    R.add(cylinder(L.ankle, L.foot, 0.026 * th, 0.006, 4), Mt.body, L.shin, { ...t, light: 0.06 });
  }
  const spheres = o.small
    ? [{ bone: 'body', x: 0, y: 0.5, z: -0.1, r: 0.72 }]
    : [
        { bone: 'body', x: 0, y: 0.54, z: -0.14 - 0.1 * ab, r: 0.44 + 0.06 * ab },
        { bone: 'ceph', x: 0, y: 0.68, z: 0.36, r: 0.1, weak: true, part: 'eyes' },
        { bone: 'abd', x: 0, y: 0.34, z: -0.3, r: 0.3, weak: true, part: 'belly', off: true },
      ];
  return { R, legs, spheres, AC, AR };
}

// ---- the pose ----------------------------------------------------------------------------------------------------
function spiderPose(f, P, B) {
  const legs = f.parts.legs;
  const t = f.time, m = f.moveK, a = f.act, d = f.data;
  const w = env(a);
  const dead = f.alive ? 0 : sstep(0, 0.45, f.dead);
  const tw = f.alive ? 0 : 1 - sstep(0.4, 2.0, f.dead);
  const live = 1 - dead;
  let rear = 0, lunge = 0, crouch = 0, fly = 0, spit = 0, jaw = 0.12 + 0.08 * Math.sin(t * 3.1);
  if (a.name === 'alert') {
    rear = w;
    jaw = 0.9 * w;
  } else if (a.name === 'attack') {
    const k = a.t / a.dur;
    rear = sstep(0, 0.3, k) * (1 - sstep(0.36, 0.5, k));
    lunge = sstep(0.3, 0.46, k) * (1 - sstep(0.6, 1, k));
    jaw = 0.9 * rear + 0.2;
  } else if (a.name === 'hurt') {
    P.t(B.body, 0, 0, -0.1 * w);
    P.r(B.body, -0.22 * w, 0, 0.18 * w * d.flip);
  } else if (a.name === 'crouch') crouch = sstep(0, 0.7, a.t / a.dur);
  else if (a.name === 'leap') {
    fly = sstep(0, 0.2, a.t / a.dur);
    jaw = 0.9;
  } else if (a.name === 'land') crouch = 1 - sstep(0, 1, a.t / a.dur);
  else if (a.name === 'spit') spit = w;
  // sleeping at its post it sits low, legs drawn in a little
  const sit = f.awake ? 0 : 0.5;
  P.t(B.body, 0, (Math.sin(t * 2.2) * 0.012 + 0.025 * Math.sin(f.phase * TAU * 2) * m) * live - 0.14 * crouch - 0.1 * sit + 0.05 * rear, 0.3 * lunge - 0.08 * crouch);
  P.r(B.body, -0.38 * rear - 0.55 * fly + 0.1 * crouch - 0.4 * spit, 0, 0);
  P.r(B.abd, 0.05 * Math.sin(t * 1.7) * live - 0.95 * spit + 0.25 * fly, 0, 0);
  P.r(B.jawL, -0.3 * jaw, 0, 0.5 * jaw);
  P.r(B.jawR, -0.3 * jaw, 0, -0.5 * jaw);
  if (dead) {
    // onto its back, legs curling in over the belly
    P.r(B.body, 0, 0, Math.PI * dead * d.flip);
    P.t(B.body, 0, -0.2 * dead + 0.3 * Math.sin(Math.PI * dead), 0);
  }
  for (let i = 0; i < legs.length; i++) {
    const L = legs[i];
    const ph = (f.phase + ((L.i + (L.k > 0 ? 0 : 1)) % 2 ? 0.5 : 0)) * TAU;
    let sw = Math.sin(ph) * 0.5 * m;
    let lift = Math.max(0, Math.cos(ph)) * 0.42 * m + 0.03 * Math.sin(t * 1.3 + L.i * 2 + L.k);
    let knee = 0;
    if (L.i === 0) lift += 0.95 * rear + 0.55 * fly - 0.35 * lunge;
    else if (L.i === 1) lift += 0.45 * rear + 0.2 * fly;
    else {
      lift -= 0.3 * fly;
      sw -= 0.55 * fly;
    }
    lift += 0.26 * crouch + 0.2 * sit;
    knee -= 0.3 * crouch + 0.22 * sit;
    if (dead) {
      const j = tw * Math.sin(f.dead * 31 + L.i * 1.7 + L.k);
      lift = lift * live + CURL.lift * dead + 0.12 * j;
      knee = CURL.knee * dead + 0.1 * j;
      sw *= live;
    }
    P.r(B[L.leg], -L.dz * lift, -L.k * sw, L.dx * lift);
    if (knee) P.r(B[L.shin], -L.dz * knee, 0, L.dx * knee);
  }
}

// ---- what they share ----------------------------------------------------------------------------------------------
const _a = new THREE.Vector3();
const OUT = { x: 0, z: 0 };
/** a place on the body in the world, from the bind place (x, y, z), without the bones (cheap, any step) */
function bodyPoint(f, x, y, z, out) {
  const sc = f.def.scale, c = Math.cos(f.facing), s = Math.sin(f.facing);
  return out.set(f.pos.x + (x * c + z * s) * sc, f.pos.y + y * sc, f.pos.z + (-x * s + z * c) * sc);
}
function leak(f, dt, K) {
  // a dead one leaks for a while: a few drops from under it
  const d = f.data;
  if (f.alive || f.dead > 5 || d.popped) return;
  d.drip = (d.drip || 0) + dt;
  if (d.drip > 0.22) {
    d.drip = 0;
    K.gore.spray('spider', f.pos.x, f.pos.y + 0.25 * f.def.scale, f.pos.z, 0, 0, 0, 2, 0.8);
  }
}
/** a leg comes off (a hit that did not kill) */
function loseLeg(f, I, K) {
  const d = f.data;
  if (d.legsOff >= 3 || Math.random() > 0.4) return;
  const legs = f.parts.legs;
  let L = legs[(Math.random() * legs.length) | 0];
  for (let n = 0; n < legs.length && d.off & (1 << legs.indexOf(L)); n++) L = legs[(legs.indexOf(L) + 1) % legs.length];
  const bit = 1 << legs.indexOf(L);
  if (d.off & bit) return;
  d.off |= bit;
  d.legsOff++;
  f.rig.show(L.tag, false);
  f.speedK = 1 - 0.13 * d.legsOff;
  bodyPoint(f, L.knee[0], L.knee[1], L.knee[2], _a);
  K.gore.limb('spider', _a.x, _a.y, _a.z, (I.dx ?? 0) * 2 + L.dx * 1.5, 3.2, (I.dz ?? 0) * 2 + L.dz * 1.5, 0.6 * f.def.scale);
}
function spiderDie(f, how, K, I) {
  const sc = f.def.scale, d = f.data;
  if (how === 'weak' || how === 'blast') {
    // the abdomen bursts
    f.rig.show('abd', false);
    bodyPoint(f, 0, 0.6, -0.5, _a);
    K.gore.burst('spider', _a.x, _a.y, _a.z, sc, (I?.dx ?? 0) * 0.6, (I?.dz ?? 0) * 0.6);
    d.popped = false;
  } else {
    // it curls up and leaks: a pool spreads from under it
    K.gore.pool('spider', f.pos.x, f.pos.z, 0.55 * sc, 7, f.pos.y);
    K.gore.spray('spider', f.pos.x, f.pos.y + 0.4 * sc, f.pos.z, 0, 0.5, 0, 12, 2.2);
  }
}
const common = {
  family: 'spider',
  materials,
  pose: spiderPose,
  stride: 0.9,
  init(f) {
    f.data.flip = Math.random() < 0.5 ? 1 : -1;
    f.data.off = 0;
    f.data.legsOff = 0;
    f.data.leapCool = 0.15 + Math.random() * 0.3;
    f.data.popped = false;
    f.data.drip = 0;
    f.data.brood = 0; // (Old Mother Silk's id when she called it)
  },
  tick: leak,
};

// ---- the spinner's silk ------------------------------------------------------------------------------------------------
const globs = [];
for (let i = 0; i < GLOB.n; i++) globs.push({ on: false, t: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), from: null, big: false });
const SILK = [hexToLinear('#f4f4ee'), hexToLinear('#c8ccd0'), hexToLinear('#9ea4aa')];
/** a glob of silk from a foe at her. from: where it leaves (a Vector3; default the spinner's mouth). big: Old Mother Silk's */
export function shootGlob(f, h, K, from = null, big = false) {
  let g = globs[0];
  for (let i = 0; i < globs.length; i++) {
    if (!globs[i].on) {
      g = globs[i];
      break;
    }
  }
  if (from) g.pos.copy(from);
  else bodyPoint(f, 0, 0.5, 0.55, g.pos);
  g.big = big;
  const tx = h.pos.x, ty = h.pos.y + 0.75, tz = h.pos.z;
  const T = Math.max(0.1, Math.hypot(tx - g.pos.x, tz - g.pos.z) / GLOB.speed);
  const vx = h.mover?.vel.x || 0, vz = h.mover?.vel.z || 0;
  g.vel.set(tx + vx * T * 0.7 - g.pos.x, ty - g.pos.y, tz + vz * T * 0.7 - g.pos.z).normalize().multiplyScalar(GLOB.speed);
  g.on = true;
  g.t = 0;
  g.from = f;
  K.emit('silk', f);
}

export const spiders = {
  kinds: [
    {
      ...common, kind: 'hatchling', scale: 0.46, hp: 1, radius: 0.22, reach: 0.55, speed: 3.4, turn: 10, sight: 10, near: 2, eyeY: 0.6,
      attack: { range: 0.8, wind: 0.16, dur: 0.42, dmg: 0.5, cool: 0.9 },
      center: [0, 0.5, 0], bounds: 1.6, pool: [0.55, 0.6],
      // (Dec 7: a little bigger, thicker legs, bigger eyes and bone spots, so a swarm reads at play zoom)
      build: (Mt) => buildSpider(Mt, { name: 'hatchling', small: true, fine: 0.6, abd: 0.8, leg: 0.85, eyes: 2.1, spots: 1.7, thick: 1.35 }),
      die(f, how, K) {
        // it pops: nothing of it is left but the mess
        f.data.popped = true;
        K.gore.pop('spider', f.pos.x, f.pos.y + 0.15, f.pos.z, 1);
        K.remove(f);
      },
    },
    {
      ...common, kind: 'hunter', scale: 1.15, hp: 3, radius: 0.5, reach: 1.35, speed: 3.0, turn: 7, solid: true, aimPart: 'eyes',
      attack: { range: 1.5, wind: 0.24, dur: 0.6, dmg: 0.5, cool: 1.1 },
      center: [0, 0.6, -0.1], bounds: 1.7, pool: [0.8, 0.95], keep: ['hunt'],
      build: (Mt) => buildSpider(Mt, { name: 'hunter' }),
      hunt(f, dt, K, h, d) {
        f.data.leapCool -= dt;
        if (f.data.leapCool > 0 || d < LEAP.min || d > LEAP.max || Math.abs(h.pos.y - f.pos.y) > 2) return false;
        if (!K.sight(f, h)) return false; // (never a leap through a house stem or a rock: it walks round)
        f.go('crouch');
        f.play('crouch', LEAP.wind);
        return true;
      },
      states: {
        crouch(f, dt, K, h) {
          f.stand(dt);
          if (!h) return f.go('hunt');
          f.faceTo(h.pos.x, h.pos.z, dt, 10);
          if (f.t < LEAP.wind) return;
          const p = (f.data.plan ||= { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 });
          const T = LEAP.T;
          let dx = h.pos.x + (h.mover?.vel.x || 0) * T * 0.5 - f.pos.x, dz = h.pos.z + (h.mover?.vel.z || 0) * T * 0.5 - f.pos.z;
          const d = Math.hypot(dx, dz) || 1;
          const k = Math.min(LEAP.max + 1, Math.max(0, d - 0.35)) / d;
          dx *= k;
          dz *= k;
          p.x0 = f.pos.x; p.y0 = f.pos.y; p.z0 = f.pos.z;
          p.x1 = p.x0 + dx; p.z1 = p.z0 + dz;
          p.y1 = K.world.standHeight(p.x1, p.z1, h.pos.y + 0.3);
          // never into a wall or a house: the landing is pushed out of whatever stands there
          if (f.col) f.col.enabled = false;
          K.world.move(p.x1, p.z1, p.x1, p.z1, f.radius, OUT);
          if (f.col) f.col.enabled = true;
          p.x1 = OUT.x;
          p.z1 = OUT.z;
          dx = p.x1 - p.x0;
          dz = p.z1 - p.z0;
          p.y1 = K.world.standHeight(p.x1, p.z1, h.pos.y + 0.3);
          if (!K.world.walkable(p.x1, p.z1) || Math.abs(p.y1 - p.y0) > 2.5 || Math.hypot(dx, dz) < 1) {
            f.data.leapCool = 1;
            return f.go('hunt');
          }
          f.go('leap');
          f.play('leap', T);
          f.air = 1;
          f.struck = false;
          f.spheres[2].off = false; // the belly shows
          f.vel.set(dx / T, 0, dz / T);
          f.facing = Math.atan2(dx, dz);
          K.emit('leap', f);
        },
        leap(f, dt, K, h) {
          const p = f.data.plan;
          const s = Math.min(1, f.t / LEAP.T);
          f.pos.set(p.x0 + (p.x1 - p.x0) * s, p.y0 + (p.y1 - p.y0) * s + 4 * LEAP.H * s * (1 - s), p.z0 + (p.z1 - p.z0) * s);
          if (h && !f.struck && s > 0.3) {
            const ex = h.pos.x - f.pos.x, ey = h.pos.y + 0.7 - (f.pos.y + 0.45), ez = h.pos.z - f.pos.z;
            if (ex * ex + ey * ey + ez * ez < LEAP.hitR * LEAP.hitR) {
              f.struck = true;
              h.hurt(LEAP.dmg, f);
            }
          }
          if (s < 1) return;
          f.air = 0;
          f.gy = f.pos.y = p.y1;
          f.spheres[2].off = true;
          f.vel.set(0, 0, 0);
          f.data.leapCool = LEAP.cool * (0.8 + Math.random() * 0.4);
          if (f.col) {
            f.col.x = f.pos.x;
            f.col.z = f.pos.z;
          }
          K.fx?.ring?.(K.world.surfaceAt?.(f.pos.x, f.pos.z, f.pos.y) || 'moss', f.pos.x, f.pos.y, f.pos.z, 8, 0.8);
          f.go('land');
          f.play('land', 0.3);
        },
        land(f, dt) {
          f.stand(dt);
          if (f.t >= 0.3) f.go('hunt');
        },
      },
      hurt: loseLeg,
      die: spiderDie,
    },
    {
      ...common, kind: 'spinner', scale: 1.0, hp: 1, radius: 0.55, reach: 1.4, speed: 0, turn: 5, solid: true, aimPart: 'eyes', sight: 13, cone: 1.4,
      attack: { range: 1.35, wind: 0.24, dur: 0.6, dmg: 0.5, cool: 1.2 },
      center: [0, 0.6, -0.3], bounds: 1.9, pool: [0.85, 1.15],
      build: (Mt) => buildSpider(Mt, { name: 'spinner', abd: 1.4, leg: 0.82, spinner: true }),
      hunt(f, dt, K, h, d) {
        if (d < 1.35) return false; // she is on it: it bites
        f.stand(dt);
        f.faceTo(h.pos.x, h.pos.z, dt, 5);
        if (d < GLOB.reach && f.cool <= 0 && K.sight(f, h)) {
          f.go('spit');
          f.play('spit', GLOB.dur);
          f.struck = false;
        }
        return true;
      },
      states: {
        spit(f, dt, K, h) {
          f.stand(dt);
          if (h) f.faceTo(h.pos.x, h.pos.z, dt, 6);
          if (!f.struck && f.t >= GLOB.at) {
            f.struck = true;
            if (h) shootGlob(f, h, K);
          }
          if (f.t >= GLOB.dur) {
            f.cool = GLOB.cool * (0.85 + Math.random() * 0.3);
            f.go('hunt');
          }
        },
      },
      die: spiderDie,
    },
  ],
  /** every fixed step: the silk in the air */
  update(dt, K) {
    const h = K.hero();
    for (let i = 0; i < globs.length; i++) {
      const g = globs[i];
      if (!g.on) continue;
      g.t += dt;
      g.pos.addScaledVector(g.vel, dt);
      if (h) {
        const ex = h.pos.x - g.pos.x, ey = h.pos.y + 0.75 - g.pos.y, ez = h.pos.z - g.pos.z;
        const hr = GLOB.hitR * (g.big ? 1.35 : 1);
        if (ex * ex + ey * ey * 0.5 + ez * ez < hr * hr) {
          g.on = false;
          h.slow?.(GLOB.slow);
          K.fx?.sparks?.(g.pos.x, g.pos.y, g.pos.z, SILK_HIT);
          K.world.emit('foe', { phase: 'silked', id: g.from?.id ?? null, kind: g.from?.kind ?? 'spinner', family: 'spider', x: g.pos.x, y: g.pos.y, z: g.pos.z });
          continue;
        }
      }
      // it ends on the ground, at the end of its reach, or on a big solid (a house stem, a rock)
      if (g.t > GLOB.life * (g.big ? 1.6 : 1) || g.pos.y < K.world.heightAt(g.pos.x, g.pos.z) || K.los.at(g.pos.x, g.pos.y, g.pos.z)) {
        g.on = false;
        K.fx?.sparks?.(g.pos.x, g.pos.y, g.pos.z, SILK_MISS);
      }
    }
  },
  /** every drawn frame: the globs, and the silk on her while she is slowed */
  draw(K) {
    for (let i = 0; i < globs.length; i++) {
      const g = globs[i];
      if (!g.on) continue;
      const p = g.pos, v = g.vel;
      K.dot(p.x, p.y, p.z, g.big ? 5 : 3, 3, SILK[0], 0.5);
      if (g.big) K.dot(p.x + 0.08, p.y + 0.06, p.z - 0.05, 3, 3, SILK[1], 0.4);
      K.dot(p.x - v.x * 0.02, p.y - v.y * 0.02, p.z - v.z * 0.02, 2, 0, SILK[1], 0.3);
      K.dot(p.x - v.x * 0.045, p.y - v.y * 0.045 + 0.03, p.z - v.z * 0.045, 1, 0, SILK[1], 0.25);
      K.dot(p.x - v.x * 0.07, p.y - v.y * 0.07 - 0.02, p.z - v.z * 0.07, 1, 0, SILK[2], 0.2);
    }
    const h = K.hero();
    if (h?.health?.slowed) {
      // strands round her legs
      const t = K.world.time;
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + Math.sin(t * 2 + i) * 0.2;
        K.dot(h.pos.x + Math.cos(a) * 0.2, h.pos.y + 0.12 + (i % 3) * 0.2, h.pos.z + Math.sin(a) * 0.2, i % 2 ? 1 : 2, 0, SILK[i % 3], 0.3);
      }
    }
  },
  reset() {
    for (const g of globs) g.on = false;
  },
};
const SILK_HIT = { n: 10, color: SILK[0], color2: SILK[1], speed: 1.2, up: 0.6, life: 0.6, gravity: 1.5, glow: 0.4 };
const SILK_MISS = { n: 4, color: SILK[1], color2: SILK[2], speed: 0.6, up: 0.3, life: 0.4, gravity: 1.5, glow: 0.2 };
