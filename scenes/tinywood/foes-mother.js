import * as THREE from 'three';
import { hexToLinear } from '../../engine/palette.js';
import { SkinRig, ellipsoid, capsule, cylinder, warp, TAU } from '../crypt/hero-kit.js';
import { RAMP, FOE, foeMat, eyeMat, top, env, clamp, sstep } from './foes-kit.js';
import { shootGlob } from './foes-spider.js';
import { vary, blob, tube, merge } from '../../engine/geo.js';

// Old Mother Silk (the bosses and foes pass, Dec 7; docs/tinywood/fight.md). The mother of the wood's spiders, the
// size of a house: a body about 6 m long, legs 11 m from tip to tip. The family's look grown old: a pitted, scarred
// abdomen, its bone spots grown into a ragged pattern down the back, eight red eyes in two rows, long pale fangs that
// drip. Foe kind `mother`. She sleeps on her post (the arena's centre) until she is woken: by wake(), by an arrow, or
// by the archer stepping into the arena.
//
// The silk over her hollow (final critic, finding 2): an arrow loosed from more than MOTHER.ward (9 m) from her post is
// turned by it. It bounces, does nothing and does not wake her. So she cannot be shot awake from the path or killed
// from the door: the fight is on her floor, inside her reach, with her in the frame.
//
// The fight (about 90 s):
//   1  eight eyes. A drawn arrow (FOE.weakPower or more) in an open eye shuts it. She stalks the archer over her whole
//      floor (MOTHER.tether from her post, and her lunge reaches 5.2 m past that: nowhere inside the silk is safe),
//      lunges with a fang strike when the archer is near (1.1 s of wind-up: she pulls back and her fangs spread, the
//      tell), spits silk that slows her when she is far, and calls her brood: hatchlings in waves of three from the rim.
//   2  four eyes shut. After every attack she rears for about 2 s and her belly shows: the weak spot.
//      Worn down to MOTHER.guard she pulls back to her post and makes her last stand there, so she dies and bursts in
//      the middle of her floor, never at its edge.
//   3  dead. She convulses, her abdomen bursts in a flood of ichor that covers the arena floor, her legs curl. The body
//      stays.
// What kills her: MOTHER.hpMax (22) is worn down by 1 for an eye and 2 for a belly hit (a lit arrow in the belly: 3;
// the brazier stands on the rim of her floor), and only a belly hit can end it. So: four eyes and nine belly hits, or
// all eight eyes and seven, or a third fewer with fire. An arrow anywhere else sticks and takes MOTHER.chip (it never kills).
// An eye put out makes her screw the rest shut for MOTHER.wince seconds: the pause between volleys.
//
// The handle (foes.js: api.mother, __tinywoodFoes.mother): { foe, phase (0 asleep, 1, 2, 3 dead), eyes (open), belly
// (hits), hp, hpMax, dead, wake() }.
// World events: 'boss' { id: 'mother', what: 'wake' | 'eye' | 'phase' | 'brood' | 'rear' | 'belly' | 'guard' | 'death' |
// 'burst', hp, hpMax, eyes, phase, x, y, z } (plus eye: which, seconds: how long the belly shows, n: how many hatchlings);
// 'ward' { id: 'mother', asleep, x, y, z, from } when the silk turns an arrow (the story has Sorrel say why).

export const MOTHER = {
  scale: 3.5,
  hpMax: 22, eye: 1, belly: 2, bellyLit: 3, chip: 0.1,
  wince: 6.5, // an eye put out: she screws the rest shut for this long (no eye to aim at; the red goes out, then comes back)
  ward: 9, // the silk over her hollow: an arrow loosed from farther than this from her post bounces and does not wake her
  wakeR: 7, // she wakes when the archer comes this near her post (the arena's radius)
  rouse: 1.8, // seconds she takes to rise, her eyes opening one by one
  turn: 1.3, turn2: 1.7, // how fast she turns to face the archer (radians a second), phase 1 and 2
  speed: 1.7, tether: 4.4, // she stalks the archer over her whole floor, never farther than this from her post
  guard: 4, tether2: 1.4, // worn down to `guard` she pulls back to within `tether2` of her post: her last stand
  cool: 2.0, cool2: 0.7, // seconds between her attacks, phase 1 and 2
  lunge: { range: 4.6, cone: 0.45, wind: 1.1, dur: 1.9, dmg: 1.5, reach: 5.2, hitCone: 0.6, keep: 4.3 }, // keep: she stops this short of the archer
  spit: { reach: 18, at: 0.45, dur: 0.95 },
  brood: { n: 3, first: 6, every: 12, left: 1, rim: 6.3, clear: 3.6, dur: 1.4, at: 0.5, dies: true }, // (a new wave only when `left` or fewer of the last still live)
  rear: { up: 0.45, hold: 2.0, down: 0.35 },
  death: { burst: 1.7, flood: 6.6, grow: 5.5 },
};
const S = MOTHER.scale;
const PIVOT = 0.5; // the body's joint (unit height): what she pitches about when she rears
const LEGS = [{ a: 0.55, hz: 0.3 }, { a: 1.15, hz: 0.18 }, { a: 1.85, hz: 0.05 }, { a: 2.5, hz: -0.08 }];
// the eyes (unit space, x for the left one of a pair): the lower row first, the middle pair before the outer
const EYES = [[0.055, 0.545, 0.05], [0.165, 0.55, 0.042], [0.07, 0.645, 0.037], [0.18, 0.64, 0.032]];
const CEPH = [0, 0.52, 0.14], CR = [0.3, 0.2, 0.34];
const AC = [0, 0.68, -0.66], AR = [0.46, 0.4, 0.6];
const FANG = [0.04, 0.04, 0.58]; // a fang's tip (unit space, the left one)
const SAC = [0, 0.345, 0.1]; // the belly's weak spot, under the head

const rr = (i) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** the abdomen's top at (x, z) */
function backY(x, z) {
  const b = clamp((AC[2] - z) / AR[2], 0, 1);
  const x0 = x / (1 - 0.28 * b * b);
  const u = 1 - (x0 / AR[0]) ** 2 - ((z - AC[2]) / AR[2]) ** 2;
  return AC[1] + AR[1] * Math.sqrt(Math.max(0.03, u)) + 0.06 * b * b;
}
const PITS = [];
for (let i = 0; i < 18; i++) PITS.push([(rr(i) * 2 - 1) * 0.36, AC[2] + (rr(i + 40) * 2 - 1) * 0.5, 0.05 + 0.06 * rr(i + 80)]);
function pit(x, z) {
  let p = 0;
  for (let i = 0; i < PITS.length; i++) {
    const q = PITS[i];
    const d2 = ((x - q[0]) ** 2 + (z - q[1]) ** 2) / (q[2] * q[2]);
    if (d2 < 1 && 1 - d2 > p) p = 1 - d2;
  }
  return p;
}

let M = null;
function materials() {
  return (M ||= {
    body: foeMat(RAMP.chitin, RAMP.bone, { lift: 0.05, skyK: 0.46 }),
    eye: eyeMat(RAMP.eyeRed, [1.3, 0.1, 0.05], 0.08),
    belly: foeMat(RAMP.belly, RAMP.ichor, { lift: 0.2, speckle: 0.25 }),
    sac: eyeMat(RAMP.ichor, [0.4, 0.62, 0.1], 0.1),
  });
}

function buildMother(Mt) {
  const R = new SkinRig('foe-mother');
  R.bone('body', null, 0, PIVOT, 0);
  R.bone('ceph', 'body', 0, 0.5, 0.12);
  R.bone('abd', 'body', 0, 0.54, -0.1);
  for (const [s, k] of [['L', 1], ['R', -1]]) R.bone('jaw' + s, 'ceph', k * 0.09, 0.4, 0.44);
  const legs = [];
  const ll = 1.15;
  for (let i = 0; i < 4; i++) {
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      const dx = k * Math.sin(LEGS[i].a), dz = Math.cos(LEGS[i].a);
      const hip = [k * 0.2, 0.46, LEGS[i].hz];
      const at = (d, y) => [hip[0] + dx * d * ll, y, hip[2] + dz * d * ll];
      const L = { i, s, k, dx, dz, hip, knee: at(0.5, 1.12 + 0.06 * (i % 2)), ankle: at(0.98, 0.5), foot: at(1.25, 0.02), leg: `leg${i}${s}`, shin: `shin${i}${s}`, toe: `toe${i}${s}` };
      R.bone(L.leg, 'body', ...hip);
      R.bone(L.shin, L.leg, ...L.knee);
      R.bone(L.toe, L.shin, ...L.ankle);
      legs.push(L);
    }
  }

  // ---- the head: low and wide, a ridge down its middle, a heavy brow over two rows of four eyes
  const ceph = warp(ellipsoid(CR[0], CR[1], CR[2], ...CEPH, 16, 10), (v) => {
    const t = clamp((v.y - CEPH[1]) / CR[1], 0, 1);
    v.y += 0.03 * t * Math.exp(-(v.x * v.x) / 0.004) - 0.018 * t * Math.exp(-((Math.abs(v.x) - 0.13) ** 2) / 0.003);
  });
  R.add(ceph, Mt.body, 'ceph', { light: top(0.0, 0.09) });
  R.add(ellipsoid(0.27, 0.035, 0.07, 0, 0.705, 0.3, 9, 4), Mt.body, 'ceph', { light: -0.1 }); // the brow
  const eyes = []; // { x, y, z, r } in the order they are aimed at
  for (const [ex, ey, er] of EYES) {
    for (const k of [1, -1]) {
      const u = 1 - (ex / CR[0]) ** 2 - ((ey - CEPH[1]) / CR[1]) ** 2;
      const ez = CEPH[2] + CR[2] * Math.sqrt(Math.max(0.05, u)) - 0.012;
      const n = eyes.length;
      // a dark socket (what is left when the eye is shut), the eye, a lid ridge over it
      R.add(ellipsoid(er * 1.3, er * 1.25, er * 0.7, k * ex, ey, ez - 0.006, 6, 5), Mt.body, 'ceph', { light: -0.34 });
      R.add(ellipsoid(er, er, er * 0.85, k * ex, ey, ez + 0.012, 7, 5), Mt.eye, 'ceph', { tag: 'eye' + n });
      R.add(ellipsoid(er * 1.25, er * 0.4, er * 0.8, k * ex, ey + er * 0.95, ez + 0.004, 6, 3), Mt.body, 'ceph', { light: -0.12 });
      eyes.push({ x: k * ex, y: ey, z: ez + 0.02, r: er });
    }
  }
  // the jaws: heavy dark lumps, a long pale fang curving down and in from each
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    R.add(ellipsoid(0.08, 0.115, 0.085, k * 0.09, 0.385, 0.455, 7, 6), Mt.body, 'jaw' + s, { light: -0.05 });
    R.add(cylinder([k * 0.09, 0.31, 0.5], [k * 0.075, 0.16, 0.6], 0.038, 0.024, 6), Mt.body, 'jaw' + s, { blend: 1, light: 0.1 });
    R.add(cylinder([k * 0.075, 0.16, 0.6], [k * FANG[0], FANG[1], FANG[2]], 0.024, 0.003, 5), Mt.body, 'jaw' + s, { blend: 1, light: 0.18 });
    // a feeler beside each jaw
    R.add(capsule([k * 0.18, 0.45, 0.4], [k * 0.21, 0.3, 0.6], 0.036, 5, 1), Mt.body, 'ceph', { light: 0.03 });
    R.add(capsule([k * 0.21, 0.3, 0.6], [k * 0.18, 0.12, 0.66], 0.026, 5, 1), Mt.body, 'ceph', { light: 0.06 });
  }
  // under the head: pale flesh, and the sac that is her weak spot (it shows when she rears)
  R.add(ellipsoid(0.22, 0.07, 0.26, 0, 0.375, 0.1, 9, 4), Mt.belly, 'ceph', { light: top(-0.04, 0.06) });
  R.add(ellipsoid(0.15, 0.075, 0.17, ...SAC, 8, 5), Mt.sac, 'ceph', { tag: 'sac' });
  R.add(ellipsoid(0.13, 0.1, 0.13, 0, 0.53, -0.07, 7, 5), Mt.body, 'body', { light: -0.04 }); // the waist

  // ---- the abdomen: a great sagging drop, pitted and scarred, the bone spots grown into a ragged pattern
  const A = { tag: 'abd' };
  const abd = warp(ellipsoid(AR[0], AR[1], AR[2], ...AC, 22, 16), (v) => {
    const b = clamp((AC[2] - v.z) / AR[2], 0, 1);
    v.x *= 1 - 0.28 * b * b;
    v.y += 0.06 * b * b;
    const up = clamp((v.y - AC[1]) / AR[1], 0, 1);
    v.y -= 0.04 * pit(v.x, v.z) * up;
    v.y += 0.012 * Math.sin(v.z * 26) * up; // old folds across it
  });
  R.add(abd, Mt.body, 'abd', { ...A, light: (x, y, z, nx, ny) => (0.1 + 0.04 * Math.sin(z * 26)) * clamp(ny, 0, 1) - 0.1 * clamp(-ny, 0, 1) - 0.3 * pit(x, z) * clamp(ny, 0, 1) });
  // the underside: pale and sick
  R.add(ellipsoid(AR[0] * 0.8, AR[1] * 0.6, AR[2] * 0.84, AC[0], AC[1] - 0.13, AC[2] + 0.02, 12, 6), Mt.belly, 'abd', { ...A, light: top(-0.06, 0.05) });
  // the spinnerets
  R.add(cylinder([0, 0.6, AC[2] - AR[2] * 0.86], [0, 0.5, AC[2] - AR[2] * 1.04], 0.09, 0.035, 6), Mt.body, 'abd', { ...A, blend: 1, light: -0.12 });
  // the pattern: a broken spine of bone with ragged ribs off it, and stray flecks
  const spot = (x, z, rx, rz, light = 0.08) => R.add(ellipsoid(rx, Math.min(rx, rz) * 0.42, rz, x, backY(x, z) - 0.014 - 0.03 * pit(x, z), z, 6, 4), Mt.body, 'abd', { ...A, blend: 1, light });
  for (let j = 0; j < 9; j++) {
    const z = AC[2] + 0.44 - j * 0.118;
    const r = 0.074 - 0.0045 * j;
    spot(0.025 * Math.sin(j * 2.1), z, r * (0.9 + 0.6 * rr(j + 3)), r * (0.8 + 0.5 * rr(j + 9)));
    if (j % 2 === 0 || rr(j + 20) > 0.6) {
      for (const k of [1, -1]) {
        const o = 0.12 + 0.05 * rr(j * 2 + k + 31);
        spot(k * o, z + 0.03 * (rr(j + k + 50) - 0.5), r * 0.75, r * 0.5, 0.04);
        if (rr(j * 3 + k + 60) > 0.35) spot(k * (o + 0.085 + 0.03 * rr(j + 70)), z - 0.045, r * 0.5, r * 0.36, 0.0);
        if (j < 6 && rr(j * 5 + k + 90) > 0.5) spot(k * (o + 0.17), z - 0.085, r * 0.3, r * 0.26, -0.04);
      }
    }
  }
  for (let i = 0; i < 12; i++) {
    const x = (rr(i + 120) * 2 - 1) * 0.33, z = AC[2] + (rr(i + 140) * 2 - 1) * 0.47;
    spot(x, z, 0.014 + 0.014 * rr(i + 160), 0.014 + 0.012 * rr(i + 170), -0.02);
  }
  // old scars: pale welts that cross the pattern
  for (const [x0, z0, x1, z1] of [[-0.3, AC[2] + 0.3, 0.06, AC[2] + 0.02], [0.34, AC[2] + 0.12, 0.12, AC[2] - 0.34], [-0.2, AC[2] - 0.16, -0.05, AC[2] - 0.44]]) {
    for (let i = 0; i < 4; i++) {
      const xa = x0 + ((x1 - x0) * i) / 4, za = z0 + ((z1 - z0) * i) / 4, xb = x0 + ((x1 - x0) * (i + 1)) / 4, zb = z0 + ((z1 - z0) * (i + 1)) / 4;
      R.add(cylinder([xa, backY(xa, za) + 0.002, za], [xb, backY(xb, zb) + 0.002, zb], 0.013, 0.013, 4), Mt.belly, 'abd', { ...A, light: 0.1 });
    }
  }
  // what is left when it has burst: a torn bowl, wet inside
  const H = { tag: 'husk' };
  const husk = warp(ellipsoid(AR[0] * 0.96, AR[1] * 0.9, AR[2] * 0.96, ...AC, 16, 10), (v) => {
    const a = Math.atan2(v.x, v.z - AC[2]);
    const rim = AC[1] - 0.1 + 0.09 * Math.sin(a * 5) + 0.05 * Math.sin(a * 11 + 1);
    if (v.y > rim) v.y = rim - (v.y - rim) * 0.25; // the top is gone: its edge hangs in, torn
  });
  R.add(husk, Mt.body, 'abd', { ...H, light: (x, y, z, nx, ny) => -0.08 + 0.1 * clamp(ny, 0, 1) });
  R.add(ellipsoid(AR[0] * 0.78, 0.05, AR[2] * 0.78, AC[0], AC[1] - 0.22, AC[2], 10, 3), Mt.belly, 'abd', { ...H, blend: 1, light: -0.12 });
  // (dress2) the split's lips curled out, pale and wet, and the torn flaps standing up off the rim: it reads as burst
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.3, ca = Math.cos(a), sa = Math.sin(a);
    const x = sa * AR[0] * 0.86, z = AC[2] + ca * AR[2] * 0.86;
    R.add(ellipsoid(0.1, 0.035, 0.07 + 0.03 * rr(i + 300), x, AC[1] - 0.06 + 0.05 * Math.sin(a * 5), z, 6, 3), Mt.belly, 'abd', { ...H, light: 0.14 + 0.06 * rr(i + 310) });
    if (i % 2 === 0) R.add(cylinder([x, AC[1] - 0.08, z], [x * 1.25, AC[1] + 0.12 + 0.05 * rr(i + 320), AC[2] + (z - AC[2]) * 1.25], 0.05, 0.012, 4), Mt.body, 'abd', { ...H, light: 0.05 });
  }
  R.add(ellipsoid(AR[0] * 0.5, 0.04, AR[2] * 0.55, AC[0], AC[1] - 0.16, AC[2] + 0.04, 9, 3), Mt.belly, 'abd', { ...H, blend: 1, light: 0.12 }); // the wet heart of it

  // ---- the legs: long and arched, the knees high over her back, pale at the joints, bristled
  for (const L of legs) {
    R.add(capsule(L.hip, L.knee, 0.064, 6, 1), Mt.body, L.leg, { light: top(-0.02, 0.07) });
    R.add(ellipsoid(0.078, 0.07, 0.078, ...L.knee, 6, 4), Mt.body, L.leg, { blend: 1, light: -0.2 });
    R.add(capsule(L.knee, L.ankle, 0.05, 6, 1), Mt.body, L.shin, { light: top(0.0, 0.07) });
    R.add(ellipsoid(0.056, 0.05, 0.056, ...L.ankle, 5, 4), Mt.body, L.shin, { blend: 1, light: -0.26 });
    R.add(cylinder(L.ankle, L.foot, 0.04, 0.006, 5), Mt.body, L.toe, { light: 0.03 });
    for (let j = 0; j < 6; j++) {
      const up = j < 3;
      const a = up ? L.hip : L.knee, b = up ? L.knee : L.ankle, t = 0.3 + 0.25 * (j % 3);
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      R.add(cylinder(p, [p[0] + L.dx * (up ? -0.03 : 0.07), p[1] + (up ? 0.11 : 0.08), p[2] + L.dz * (up ? -0.03 : 0.07)], 0.013, 0.002, 4), Mt.body, up ? L.leg : L.shin, { light: 0.12 });
    }
  }

  // the hit spheres: the head first (a snap shot goes there), the belly (off until she rears), the eyes, the abdomen
  const spheres = [
    { bone: 'ceph', x: 0, y: CEPH[1], z: CEPH[2] + 0.02, r: 0.3, part: 'head' },
    { bone: 'ceph', x: SAC[0], y: SAC[1] - 0.01, z: SAC[2] + 0.02, r: 0.19, weak: true, part: 'belly', off: true },
  ];
  eyes.forEach((e, n) => spheres.push({ bone: 'ceph', x: e.x, y: e.y, z: e.z, r: Math.max(0.052, e.r * 1.25), weak: true, part: 'eye' + n, off: true }));
  spheres.push({ bone: 'abd', x: 0, y: AC[1], z: AC[2], r: 0.52, part: 'abd' });
  return { R, legs, spheres, eyes };
}

// ---- (dress2, Dec 7) her brood, dead round her ------------------------------------------------------------------
/**
 * When she bursts her brood dies with her: a ring of dead hatchlings on their backs round her, legs curled up, the
 * pale bellies to the sky, some split. One group of two meshes (her chitin and her belly), built once at the burst
 * (a death, not a frame), on the ground round her post.
 */
function broodDead(f, K) {
  const g = f.parts.broodDead;
  if (!g) return;
  for (const m of g.children) m.geometry.dispose();
  g.clear();
  const Mt = materials();
  const dark = [], pale = [];
  const T = (x, y, z, ry, rx = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s));
  const n = 13;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.4 * rr(i + 500), d = 3.4 + 3.0 * rr(i + 510);
    const x = f.post.x + Math.sin(a) * d, z = f.post.z + Math.cos(a) * d;
    const y = K.world.heightAt(x, z);
    const s = 0.75 + 0.5 * rr(i + 520), ry = TAU * rr(i + 530);
    const m = T(x, y, z, ry, 0, 0, s);
    const add = (list, geo, mm) => list.push(geo.applyMatrix4(mm));
    // on its back: the dark abdomen under, the pale belly up, split on some
    add(dark, vary(blob(0.3, { detail: 1, lump: 0.12, seed: i, squash: 0.62, flatBottom: 0.4 }), -0.02, 0), m.clone().multiply(T(0, 0.12, -0.15, 0)));
    add(pale, vary(blob(0.24, { detail: 1, lump: 0.1, seed: i + 9, squash: 0.35 }), 0.08 + 0.08 * rr(i + 540), rr(i + 545) > 0.55 ? 0.9 : 0), m.clone().multiply(T(0, 0.27, -0.15, 0)));
    add(dark, vary(blob(0.17, { detail: 1, lump: 0.1, seed: i + 3, squash: 0.7, flatBottom: 0.4 }), 0.0, 0), m.clone().multiply(T(0, 0.1, 0.22, 0)));
    // the legs, drawn up and curled in over the belly
    for (let k = 0; k < 8; k++) {
      const sd = k < 4 ? 1 : -1, q = k % 4;
      const la = (sd > 0 ? 0 : Math.PI) + sd * (-0.9 + q * 0.6);
      const ca = Math.cos(la), sa = Math.sin(la);
      const pts = [new THREE.Vector3(0.12 * ca, 0.18, 0.05 + 0.12 * sa), new THREE.Vector3(0.38 * ca, 0.42, 0.05 + 0.38 * sa), new THREE.Vector3(0.22 * ca, 0.56, 0.05 + 0.22 * sa), new THREE.Vector3(0.06 * ca, 0.48, 0.05 + 0.06 * sa)];
      add(dark, vary(tube(pts, 0.03, 4), 0.04 + 0.03 * q, 0), m);
    }
  }
  for (const [list, mat] of [[dark, Mt.body], [pale, Mt.belly]]) {
    const geo = merge(list, true);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'foe-mother:brood-dead';
    g.add(mesh);
  }
  g.visible = true;
}

// ---- the pose -----------------------------------------------------------------------------------------------------
function motherPose(f, P, B) {
  const legs = f.parts.legs, d = f.data, t = f.time, burst = MOTHER.death.burst;
  const alive = f.alive, dd = f.dead;
  const conv = alive ? 0 : 1 - sstep(burst, burst + 0.6, dd); // she thrashes until she bursts
  const slump = alive ? 0 : sstep(burst, burst + 1.5, dd);
  const live = alive ? 1 : 0;
  const hurt = f.act.name === 'hurt' ? env(f.act, 0.05, 0.25) : 0;
  const m = Math.max(f.moveK, d.stepK) * live;
  const rear = d.rearK, wind = d.windK, lunge = d.lungeK, sit = d.sitK;
  const breath = Math.sin(t * 1.6) * 0.012 * live;
  P.t(B.body, 0.03 * conv * Math.sin(dd * 41), d.ty + breath + 0.04 * conv * Math.sin(dd * 37) - 0.26 * slump, d.tz);
  P.r(B.body, d.pitch + 0.1 * conv * Math.sin(dd * 33) + 0.1 * hurt, 0.06 * conv * Math.sin(dd * 27), 0.09 * conv * Math.sin(dd * 29) + 0.06 * hurt * d.flip + 0.17 * slump * d.flip);
  P.r(B.abd, 0.8 * rear + 0.03 * Math.sin(t * 1.3) * live + 0.2 * d.spitK, 0, 0);
  if (!alive && dd < burst) {
    const sw = 0.2 * sstep(0, burst, dd) + 0.04 * Math.sin(dd * 40);
    P.s(B.abd, 1 + sw, 1 + sw, 1 + sw);
  } else if (!alive) {
    // (dress2) burst, the abdomen sags open and spreads on the ground: a wide torn bowl, not a small lump
    const k = sstep(burst, burst + 1.2, dd);
    P.s(B.abd, 1 + 0.32 * k, 1 - 0.22 * k, 1 + 0.26 * k);
  } else if (d.callK > 0) {
    const sw = 0.05 * d.callK * Math.sin(t * 22);
    P.s(B.abd, 1 + sw, 1 - sw, 1 + sw);
  }
  const jaw = alive ? Math.max(0.14 + 0.08 * Math.sin(t * 2.3), wind, 0.8 * rear, 0.9 * d.roarK, 0.8 * d.callK, 0.7 * d.spitK) * (1 - 0.9 * lunge) : 0.55;
  P.r(B.jawL, -0.35 * jaw, 0, 0.55 * jaw);
  P.r(B.jawR, -0.35 * jaw, 0, -0.55 * jaw);
  const drop = (d.ty + breath - 0.26 * slump) / 1.4; // the feet stay on the ground as the body rises and sinks
  for (let i = 0; i < legs.length; i++) {
    const L = legs[i];
    const ph = (f.phase + ((L.i + (L.k > 0 ? 0 : 1)) % 2 ? 0.5 : 0)) * TAU;
    let sw = Math.sin(ph) * 0.3 * m;
    let lift = Math.max(0, Math.cos(ph)) * 0.32 * m + 0.02 * Math.sin(t * 1.1 + L.i * 2 + L.k) * live - drop;
    let knee = -0.26 * sit, toe = 0;
    let un = 0; // how much of the body's pitch this leg takes back out
    if (L.i === 0) {
      lift += 0.5 * rear + 0.4 * wind - 0.3 * lunge;
      sw -= 0.55 * rear;
      knee += 0.5 * rear;
      toe = 0.5 * rear;
    } else if (L.i === 1) {
      lift += 0.25 * rear + 0.16 * wind;
      un = 0.35;
    } else un = 1;
    if (!alive) {
      const j = Math.sin(dd * 31 + L.i * 1.7 + L.k);
      // (dress2, Dec 7: the dead heap read small beside her living size) two legs lie out long and flat; the other
      // six draw up and fold over her body in a cage, as a dead spider's do, so the heap stands high and wide
      const flat = (L.i === 3 && L.k > 0) || (L.i === 1 && L.k < 0);
      const alt = (L.i + (L.k > 0 ? 1 : 0)) % 2;
      lift += 0.4 * j * conv + (flat ? -0.36 - 0.08 * alt : 0.62 + 0.16 * alt) * slump;
      knee += 0.25 * j * conv + (flat ? 0.32 : -(1.55 + 0.25 * alt)) * slump;
      toe = (flat ? 0.3 : -1.05) * slump;
      sw += 0.12 * Math.sin(dd * 23 + L.i) * conv;
    }
    P.r(B[L.leg], -L.dz * lift - d.pitch * un, -L.k * sw, L.dx * lift);
    if (knee) P.r(B[L.shin], -L.dz * knee, 0, L.dx * knee);
    if (toe) P.r(B[L.toe], -L.dz * toe, 0, L.dx * toe);
  }
}

// ---- what she does -------------------------------------------------------------------------------------------------
const _a = new THREE.Vector3();
const STICK = { stick: true };
const BOUNCE = { stick: false, bounce: true };
const SILK = { n: 12, color: '#f2f6ff', color2: '#9fb4d8', speed: 2.4, up: 1.2, life: 0.5, gravity: 3, glow: 1.2 };
const VENOM = [hexToLinear('#c4e63a'), hexToLinear('#8fb41c')];
const HURT = { dmg: 1, weak: true, part: 'belly', power: 1, lit: false, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 };

/** a place on her in the world from its unit place (as she is now: her pitch, her rise), without the bones */
function ownPoint(f, x, y, z, out, abd = false) {
  const d = f.data;
  if (!abd) {
    const ry = y - PIVOT, ca = Math.cos(d.pitch), sa = Math.sin(d.pitch);
    y = PIVOT + ry * ca - z * sa + d.ty;
    z = ry * sa + z * ca + d.tz;
  } else {
    y += d.ty * 0.6;
    z += d.tz;
  }
  const c = Math.cos(f.facing), s = Math.sin(f.facing);
  return out.set(f.pos.x + (x * c + z * s) * S, f.pos.y + y * S, f.pos.z + (-x * s + z * c) * S);
}
/** the shape of her body this step, from her state: what the pose and the hit spheres both read */
function shape(f) {
  const d = f.data, st = f.state, t = f.t;
  let rear = 0, wind = 0, lunge = 0, spit = 0, call = 0, roar = 0, sit = d.phase === 0 ? 1 : 0;
  if (!f.alive) sit = 0;
  else if (st === 'rouse') {
    sit = 1 - sstep(0, MOTHER.rouse * 0.6, t);
    roar = sstep(0.3, 0.8, t) * (1 - sstep(MOTHER.rouse - 0.4, MOTHER.rouse, t));
    rear = 0.35 * roar;
  } else if (st === 'rear') {
    const R = MOTHER.rear;
    rear = sstep(0, R.up, t) * (1 - sstep(R.up + R.hold, R.up + R.hold + R.down, t));
  } else if (st === 'lunge') {
    const L = MOTHER.lunge;
    wind = sstep(0, L.wind * 0.8, t) * (1 - sstep(L.wind, L.wind + 0.1, t));
    lunge = sstep(L.wind, L.wind + 0.1, t) * (1 - sstep(L.wind + 0.35, L.dur, t));
  } else if (st === 'spit') spit = sstep(0, 0.3, t) * (1 - sstep(MOTHER.spit.dur - 0.3, MOTHER.spit.dur, t));
  else if (st === 'call') call = sstep(0, 0.3, t) * (1 - sstep(MOTHER.brood.dur - 0.3, MOTHER.brood.dur, t));
  else if (st === 'pose') {
    // held for a still
    const n = f.act.name, k = f.act.t;
    if (n === 'rear') rear = 1;
    else if (n === 'attack') {
      wind = 1 - sstep(0.45, 0.55, k);
      lunge = sstep(0.45, 0.55, k);
    } else if (n === 'spit') spit = 1;
    else if (n === 'alert') roar = 1, rear = 0.35;
  }
  d.rearK = rear; d.windK = wind; d.lungeK = lunge; d.spitK = spit; d.callK = call; d.roarK = roar; d.sitK = sit;
  d.pitch = -(0.95 * rear + 0.24 * wind + 0.2 * spit) + 0.12 * lunge;
  d.ty = -0.2 * sit + 0.36 * rear + 0.05 * wind - 0.07 * lunge;
  d.tz = -0.14 * wind + 0.42 * lunge - 0.1 * rear;
}
/** the hit spheres follow her body (the kit turns them by her facing) */
function placeOwn(f) {
  const d = f.data, sp = f.spheres, base = f.parts.spheres;
  const ca = Math.cos(d.pitch), sa = Math.sin(d.pitch);
  for (let i = 0; i < sp.length; i++) {
    const b = base[i];
    if (b.bone === 'abd') {
      sp[i].by = (b.y + d.ty * 0.6) * S;
      sp[i].bz = (b.z + d.tz) * S;
    } else {
      const ry = b.y - PIVOT;
      sp[i].by = (PIVOT + ry * ca - b.z * sa + d.ty) * S;
      sp[i].bz = (ry * sa + b.z * ca + d.tz) * S;
    }
  }
  if (f.alive) sp[1].off = !(d.rearK > 0.75 && f.state === 'rear');
}
function tell(f, K, what, eye = null, seconds = null, n = null, lit = null) {
  const d = f.data;
  T.eyes = d.eyes;
  T.phase = d.phase;
  T.belly = d.belly;
  T.eye = eye;
  T.seconds = seconds;
  T.n = n;
  T.lit = lit;
  K.boss('mother', what, f, Math.max(0, +d.hp.toFixed(2)), MOTHER.hpMax, T);
}
const T = { eyes: 8, phase: 0, belly: 0, eye: null, seconds: null, n: null, lit: null };

/** she wakes: she rises, her eyes open one by one, she screams */
function rouse(f, K, why = 'call') {
  const d = f.data;
  if (!f.alive || d.phase !== 0) return false;
  d.phase = 1;
  f.awake = true;
  f.go('rouse');
  d.callT = MOTHER.brood.first;
  K.emit('wake', f, why);
  tell(f, K, 'wake');
  K.world.emit('noise', { x: f.pos.x, z: f.pos.z, r: 12, what: 'mother' });
  return true;
}
function brood(f, K) {
  let n = 0;
  for (let i = 0; i < K.list.length; i++) {
    const o = K.list[i];
    if (o.alive && o.kind === 'hatchling' && o.data.brood === f.id) n++;
  }
  return n;
}
/** after an attack: in phase 2 she rears and her belly shows; else she hunts on */
function after(f, K) {
  const d = f.data;
  if (d.phase === 2) {
    f.go('rear');
    tell(f, K, 'rear', null, MOTHER.rear.hold);
  } else {
    f.cool = MOTHER.cool * (0.8 + Math.random() * 0.4);
    f.go('hunt');
  }
}
/** her open eyes shown or screwed shut (the wince after one is put out): what is seen and what an arrow can find */
function eyesShown(f, on) {
  const d = f.data;
  for (let i = 0; i < 8; i++) {
    if (!(d.open & (1 << i)) || i >= d.opened) continue;
    f.rig.show('eye' + i, on);
    f.spheres[2 + i].off = !on;
  }
}
function shutEye(f, K, n, I) {
  const d = f.data;
  if (!(d.open & (1 << n))) return false;
  d.open &= ~(1 << n);
  d.eyes--;
  f.rig.show('eye' + n, false);
  f.spheres[2 + n].off = true;
  d.hp = Math.max(0.5, d.hp - MOTHER.eye);
  K.gore.spray('spider', I.x, I.y, I.z, -(I.dx ?? 0), 0.6, -(I.dz ?? 0), 18, 3.4);
  f.play('hurt', 0.55);
  tell(f, K, 'eye', n);
  // she screws the rest shut: the pause between volleys (the red goes out, a full draw now only finds her hide)
  d.winceT = MOTHER.wince;
  eyesShown(f, false);
  if (d.eyes <= 4 && d.phase === 1) {
    d.phase = 2;
    tell(f, K, 'phase');
  }
  return true;
}

const states = {
  idle(f, dt, K, h) {
    f.stand(dt);
    if (!h) return;
    const dx = h.pos.x - f.post.x, dz = h.pos.z - f.post.z;
    if (dx * dx + dz * dz < MOTHER.wakeR * MOTHER.wakeR && Math.abs(h.pos.y - f.pos.y) < 4) rouse(f, K, 'near');
  },
  alert(f, dt, K) {
    // (the kit's own wake put her here: a noise): she rises as she does for anything else
    f.awake = true;
    f.data.phase = 0;
    rouse(f, K, 'noise');
  },
  rouse(f, dt, K, h) {
    const d = f.data;
    f.stand(dt);
    if (h) f.faceTo(h.pos.x, h.pos.z, dt, MOTHER.turn * 0.7);
    // her eyes open, the middle ones first
    const n = Math.min(8, Math.floor((f.t - 0.3) / 0.14) + 1);
    while (d.opened < n) {
      const i = d.opened++;
      f.rig.show('eye' + i, true);
      f.spheres[2 + i].off = false;
    }
    if (f.t >= MOTHER.rouse) {
      f.cool = 0.5;
      f.go('hunt');
    }
  },
  hunt(f, dt, K, h) {
    const d = f.data, two = d.phase === 2;
    if (!h) return f.stand(dt);
    const dx = h.pos.x - f.pos.x, dz = h.pos.z - f.pos.z;
    const dist = Math.hypot(dx, dz) || 1e-3;
    const off = f.faceTo(h.pos.x, h.pos.z, dt, two ? MOTHER.turn2 : MOTHER.turn);
    // she stalks the archer over her floor, never farther than her tether from her post; nearly dead, she guards it
    const home = d.hp <= MOTHER.guard;
    const pd = Math.hypot(f.pos.x - f.post.x, f.pos.z - f.post.z);
    let tx = h.pos.x - f.post.x, tz = h.pos.z - f.post.z;
    const tl = Math.hypot(tx, tz) || 1;
    const k = Math.min(home ? MOTHER.tether2 : MOTHER.tether, Math.max(0, tl - MOTHER.lunge.keep)) / tl;
    tx = f.post.x + tx * k - f.pos.x;
    tz = f.post.z + tz * k - f.pos.z;
    const tg = Math.hypot(tx, tz);
    if (tg > 0.25) f.walk(tx / tg, tz / tg, MOTHER.speed, dt, false);
    else f.stand(dt);
    d.callT -= dt; // (her brood's clock runs only while she hunts: about one wave in every 25 s of the fight)
    if (f.cool > 0) return;
    // (her last stand is at her post: no attack, so no rear, until she is back on it)
    if (home && pd > MOTHER.tether2 + 0.9) return;
    f.struck = false;
    if (d.callT <= 0 && brood(f, K) <= MOTHER.brood.left) return f.go('call');
    if (dist < MOTHER.lunge.range && off < MOTHER.lunge.cone && Math.abs(h.pos.y - f.pos.y) < 3) return f.go('lunge');
    if (dist >= MOTHER.lunge.range && dist < MOTHER.spit.reach && off < 0.5 && K.sight(f, h)) return f.go('spit');
    if (dist < MOTHER.lunge.range && two && d.since > 5) {
      // (the archer hides at her side: she rears anyway, so the fight never stalls)
      d.since = 0;
      after(f, K);
    }
  },
  lunge(f, dt, K, h) {
    const L = MOTHER.lunge;
    f.stand(dt);
    if (h && f.t < L.wind) f.faceTo(h.pos.x, h.pos.z, dt, 0.9);
    if (!f.struck && f.t >= L.wind + 0.08) {
      f.struck = true;
      if (h) {
        const dx = h.pos.x - f.pos.x, dz = h.pos.z - f.pos.z;
        const dist = Math.hypot(dx, dz);
        let off = Math.atan2(dx, dz) - f.facing;
        off = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
        if (dist < L.reach && off < L.hitCone && Math.abs(h.pos.y - f.pos.y) < 3) h.hurt(L.dmg, f);
      }
      ownPoint(f, 0, 0.1, 0.6, _a);
      K.fx?.ring?.(K.world.surfaceAt?.(_a.x, _a.z, _a.y) || 'moss', _a.x, f.pos.y, _a.z, 12, 1.4);
      K.emit('attack', f);
    }
    if (f.t >= L.dur) after(f, K);
  },
  spit(f, dt, K, h) {
    const Sp = MOTHER.spit;
    f.stand(dt);
    if (h) f.faceTo(h.pos.x, h.pos.z, dt, 1.2);
    if (!f.struck && f.t >= Sp.at) {
      f.struck = true;
      if (h) shootGlob(f, h, K, ownPoint(f, 0, 0.42, 0.56, _a), true);
    }
    if (f.t >= Sp.dur) after(f, K);
  },
  call(f, dt, K, h) {
    const d = f.data, Br = MOTHER.brood;
    f.stand(dt);
    if (h) f.faceTo(h.pos.x, h.pos.z, dt, 0.8);
    if (!f.struck && f.t >= Br.at) {
      f.struck = true;
      d.callT = Br.every;
      // four from the rim, spread round it; the arrows in her hide shake loose (the archer can take them back)
      K.arrows?.release(f);
      const a0 = Math.random() * TAU;
      let n = 0;
      for (let i = 0; i < Br.n; i++) {
        let a = a0 + (i / Br.n) * TAU + (Math.random() - 0.5) * 0.5;
        // (never out of the ground at the archer's feet: that one comes up a little way round the rim)
        if (h && Math.hypot(f.post.x + Math.sin(a) * Br.rim - h.pos.x, f.post.z + Math.cos(a) * Br.rim - h.pos.z) < Br.clear) a += 0.75;
        for (let r = Br.rim; r > 2.5; r -= 1.2) {
          const x = f.post.x + Math.sin(a) * r, z = f.post.z + Math.cos(a) * r;
          if (!K.world.walkable(x, z) || Math.abs(K.world.standHeight(x, z, f.pos.y) - f.pos.y) > 1.6) continue;
          const o = K.api.spawn('hatchling', x, z, { keep: false, awake: true, facing: a + Math.PI });
          if (o) {
            o.data.brood = f.id;
            n++;
          }
          break;
        }
      }
      tell(f, K, 'brood', null, null, n);
    }
    if (f.t >= Br.dur) after(f, K);
  },
  rear(f, dt, K, h) {
    const R = MOTHER.rear;
    f.stand(dt);
    if (h) f.faceTo(h.pos.x, h.pos.z, dt, 0.7);
    if (f.t >= R.up + R.hold + R.down) {
      f.cool = MOTHER.cool2 * (0.8 + Math.random() * 0.4);
      f.data.since = 0;
      f.go('hunt');
    }
  },
};

const def = {
  kind: 'mother', family: 'spider', boss: true, materials, build: buildMother, pose: motherPose, states,
  scale: S, hp: MOTHER.hpMax, radius: 1.75, reach: 5.2, speed: MOTHER.speed, turn: MOTHER.turn, solid: true, stride: 0.22,
  eyeY: 0.6, view: 9, settle: MOTHER.death.burst + 3.2,
  center: [0, 0.7, -0.3], bounds: 2.4, pool: [0.66, 0.95],
  tagsOff: ['husk', 'eye0', 'eye1', 'eye2', 'eye3', 'eye4', 'eye5', 'eye6', 'eye7'],
  make(f, K) {
    // (every way of waking her is hers: she rises slowly, she does not start like a small foe)
    f.wake = (why = 'call') => rouse(f, K, why);
    // (dress2) her brood lying dead round her once she bursts: one static group, built at the burst
    f.parts.broodDead = new THREE.Group();
    f.parts.broodDead.name = 'foe-mother:brood-dead';
    f.parts.broodDead.visible = false;
    K.scene.add(f.parts.broodDead);
  },
  free(f) {
    if (f.parts.broodDead) f.parts.broodDead.visible = false;
  },
  init(f) {
    const d = f.data;
    d.phase = 0;
    d.eyes = 8;
    d.open = 0xff;
    d.opened = 0;
    d.belly = 0;
    d.hp = MOTHER.hpMax;
    d.callT = MOTHER.brood.first;
    d.flip = Math.random() < 0.5 ? 1 : -1;
    d.stepK = 0;
    d.face0 = f.facing;
    d.burst = false;
    d.broodT = 0;
    d.leak = 0;
    if (f.parts.broodDead) f.parts.broodDead.visible = false;
    d.since = 0;
    d.guarded = false;
    d.winceT = 0;
    shape(f);
    placeOwn(f);
  },
  /** every arrow in her is hers to judge: an eye, the belly, or her hide */
  hit(f, I, K, wasAwake) {
    const d = f.data;
    // the silk over her hollow turns an arrow loosed from too far: it does nothing, and she sleeps on
    const sx = I.fromX ?? I.hero?.pos?.x, sz = I.fromZ ?? I.hero?.pos?.z;
    if (I.arrow && !I.blast && Number.isFinite(sx) && Number.isFinite(sz) && Math.hypot(sx - f.post.x, sz - f.post.z) > MOTHER.ward) {
      if (d.phase === 0) f.awake = false; // (the kit woke her before it asked: she sleeps on)
      K.fx?.sparks?.(I.x, I.y, I.z, SILK);
      K.world.emit('ward', { id: 'mother', foe: f.id, asleep: d.phase === 0, x: I.x, y: I.y, z: I.z, from: Math.hypot(sx - f.post.x, sz - f.post.z), source: 'foes' });
      return BOUNCE;
    }
    if (d.phase === 0) rouse(f, K, 'arrow');
    const strong = (I.power ?? 1) >= FOE.weakPower && !I.blast;
    const part = I.part || '';
    if (strong && part.charCodeAt(0) === 101 && part.length === 4 && shutEye(f, K, part.charCodeAt(3) - 48, I)) {
      // (an eye: 'eyeN')
    } else if (strong && part === 'belly') {
      const n = I.lit ? 2 : 1;
      d.belly += n;
      d.hp -= I.lit ? MOTHER.bellyLit : MOTHER.belly;
      K.gore.spray('spider', I.x, I.y, I.z, -(I.dx ?? 0), 0.4, -(I.dz ?? 0), 26, 4.2);
      K.gore.pool('spider', I.x, I.z, 0.7, 2.5, f.pos.y);
      f.play('hurt', 0.6);
      if (d.hp <= 0) {
        d.hp = 0;
        f.hp = 0;
        f.die('weak', I);
        return STICK;
      }
      tell(f, K, 'belly', null, null, null, !!I.lit);
      // she comes down at once
      if (f.state === 'rear' && f.t < MOTHER.rear.up + MOTHER.rear.hold) f.t = MOTHER.rear.up + MOTHER.rear.hold;
    } else {
      d.hp = Math.max(0.5, d.hp - MOTHER.chip);
      K.gore.spray('spider', I.x, I.y, I.z, I.dx ?? 0, I.dy ?? 0, I.dz ?? 0, 5, 2.4);
    }
    f.hp = d.hp;
    if (!d.guarded && d.hp <= MOTHER.guard) {
      // nearly dead: she pulls back to her post for her last stand
      d.guarded = true;
      tell(f, K, 'guard');
    }
    K.emit('hit', f, null);
    return STICK;
  },
  die(f, how, K) {
    const d = f.data;
    d.phase = 3;
    d.hp = 0;
    d.burst = false;
    d.broodT = 0;
    if (f.col) f.col.enabled = true; // her body stays in the way
    if (f.roster) f.roster.done = true; // (dead is dead: no reset of the fight brings her back)
    tell(f, K, 'death');
  },
  tick(f, dt, K) {
    const d = f.data;
    // how fast she turns: her legs step as she does
    let spin = f.facing - d.face0;
    spin = Math.abs(Math.atan2(Math.sin(spin), Math.cos(spin))) / Math.max(dt, 1e-4);
    d.face0 = f.facing;
    const sk = clamp(spin / 0.8, 0, 1);
    d.stepK += (sk - d.stepK) * (1 - Math.exp(-dt * 8));
    if (f.alive) f.phase = (f.phase + spin * 0.3 * dt) % 1;
    d.since += dt;
    shape(f);
    placeOwn(f);
    if (f.alive && d.winceT > 0) {
      // the wince runs out: her eyes come open again
      d.winceT -= dt;
      if (d.winceT <= 0) eyesShown(f, true);
    }
    if (f.alive) return;
    const Dt = MOTHER.death;
    if (!d.burst && f.dead >= Dt.burst) {
      // the abdomen bursts: the biggest mess in the wood
      d.burst = true;
      f.rig.show('abd', false);
      f.rig.show('husk', true);
      ownPoint(f, 0, AC[1], AC[2], _a, true);
      K.gore.burst('spider', _a.x, _a.y, _a.z, 3.2);
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * TAU;
        K.gore.burst('spider', _a.x + Math.sin(a) * 1.3, _a.y - 0.5, _a.z + Math.cos(a) * 1.3, 1.5 + Math.random(), Math.sin(a), Math.cos(a));
      }
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * TAU, s = 2.5 + Math.random() * 5.5;
        K.gore.chunk('spider', _a.x, _a.y + 0.4, _a.z, Math.sin(a) * s, 3 + Math.random() * 5, Math.cos(a) * s, 0.14 + Math.random() * 0.3);
      }
      K.gore.flood('spider', f.post.x, f.post.z, Dt.flood, Dt.grow, f.pos.y);
      broodDead(f, K);
      tell(f, K, 'burst');
      K.world.emit('noise', { x: f.pos.x, z: f.pos.z, r: 14, what: 'mother' });
    }
    if (d.burst && MOTHER.brood.dies) {
      // her brood dies with her, one after another
      d.broodT -= dt;
      if (d.broodT <= 0) {
        d.broodT = 0.14;
        for (let i = 0; i < K.list.length; i++) {
          const o = K.list[i];
          if (o.alive && o.kind === 'hatchling' && o.data.brood === f.id) {
            o.die('body', null);
            break;
          }
        }
      }
    }
    if (d.burst && f.dead < Dt.burst + 7) {
      // the husk leaks on for a while
      d.leak += dt;
      if (d.leak > 0.3) {
        d.leak = 0;
        ownPoint(f, (Math.random() - 0.5) * 0.6, AC[1] - 0.2, AC[2] + (Math.random() - 0.5) * 0.8, _a, true);
        K.gore.spray('spider', _a.x, _a.y, _a.z, 0, 0, 0, 3, 1.2);
      }
    }
  },
  /** every drawn frame: her fangs drip */
  draw(f, K) {
    if (f.still || !f.alive) return;
    const t = K.world.time;
    for (let k = -1; k <= 1; k += 2) {
      const p = f.point(k > 0 ? 'jawL' : 'jawR', k * FANG[0], FANG[1], FANG[2], _a);
      const u = (t * 0.9 + (k > 0 ? 0 : 0.47)) % 1;
      K.dot(p.x, p.y - 0.02, p.z, 2, 0, VENOM[0], 0.5);
      const fall = u * u * (p.y - f.pos.y);
      if (u > 0.25) K.dot(p.x, p.y - fall, p.z, 1, 0, VENOM[1], 0.4);
    }
  },
};

export const mothers = {
  kinds: [def],
  /** the handle foes.js gives out: it finds the live mother each time, so it holds through a reset of the fight */
  handle(K) {
    const find = () => {
      let dead = null;
      for (let i = 0; i < K.list.length; i++) {
        const f = K.list[i];
        if (f.kind !== 'mother' || !f.live) continue;
        if (f.alive) return f;
        dead = f;
      }
      return dead;
    };
    return {
      get foe() {
        return find();
      },
      /** 0 asleep, 1 her eyes, 2 four shut (she rears), 3 dead */
      get phase() {
        return find()?.data.phase ?? 0;
      },
      /** how many of her eyes are open (8 while she sleeps: none is shut) */
      get eyes() {
        return find()?.data.eyes ?? 8;
      },
      get belly() {
        return find()?.data.belly ?? 0;
      },
      get hp() {
        return find()?.data.hp ?? 0;
      },
      hpMax: MOTHER.hpMax,
      get dead() {
        const f = find();
        return !!f && !f.alive;
      },
      get state() {
        return find()?.state ?? null;
      },
      wake(why = 'call') {
        const f = find();
        return !!f && rouse(f, K, why);
      },
      /** for stills and tests: shut n eyes, make her rear now, hit her belly */
      test: {
        shut(n = 4) {
          const f = find();
          if (!f || !f.alive) return 0;
          let done = 0;
          for (let i = 0; i < 8 && done < n; i++) {
            // (the wince hides her other eyes for a while after each one: a still or a test shuts them in one go)
            if (f.data.winceT > 0) {
              f.data.winceT = 0;
              eyesShown(f, true);
            }
            if (!(f.data.open & (1 << i)) || f.spheres[2 + i].off) continue;
            HURT.x = f.spheres[2 + i].x; HURT.y = f.spheres[2 + i].y; HURT.z = f.spheres[2 + i].z;
            if (shutEye(f, K, i, HURT)) done++;
          }
          return done;
        },
        rear() {
          const f = find();
          if (!f || !f.alive || f.data.phase === 0) return false;
          f.go('rear');
          return true;
        },
      },
    };
  },
  /** the fight was reset: a dead mother still lies in her flood */
  reset(K) {
    for (let i = 0; i < K.list.length; i++) {
      const f = K.list[i];
      if (f.kind === 'mother' && f.live && !f.alive && f.data.burst) K.gore.flood('spider', f.post.x, f.post.z, MOTHER.death.flood, 0, f.pos.y);
    }
  },
};
