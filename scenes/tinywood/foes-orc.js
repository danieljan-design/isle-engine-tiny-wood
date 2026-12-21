import * as THREE from 'three';
import { hexToLinear } from '../../engine/palette.js';
import { humanoid, idlePose, walkPose, ellipsoid, capsule, cylinder, cube, lathe, warp } from '../crypt/hero-kit.js';
import { RAMP, foeMat, eyeMat, top, env, clamp, sstep } from './foes-kit.js';

// The Ashmaw orcs of the dark wood (the dark rework, Dec 4; made meaner Dec 7; docs/tinywood/fight.md). An original
// design: hunched, the head thrust forward and low between the shoulders, long arms with the fists near the ground,
// a sallow grey-green skin that stays grey-green under firelight, a heavy underslung jaw with two short pale tusks,
// small deep-set eyes that catch the light, long ragged ears, scars, a crude black iron cap with a bar down the nose,
// one spiked shoulder, hides and rat fur, notched blades with old blood on them. One model, three builds (Skarn, the
// chief, is a fourth: foes-skarn.js):
//   sneak   wiry and crouched, fast, a hooked knife; when it sees her it runs to wake the others first
//   brute   huge across the shoulders, one eye, slow, a cleaver that takes two hearts; four arrows in the body or one
//           in the head
//   torch   hooded; carries a lit torch (a flame she can light arrows at) and an oil flask plain on its belt that a
//           hit sets off
// Weak spots: the head (it comes off), the torch orc's flask (it goes up).

export const BLAST = { r: 2.8, dmg: 3, hero: 1, heroR: 2.2 };
export const TORCH = { burn: 14, radius: 5.5, intensity: 1.7 };

let M = null;
export function orcMaterials() {
  return (M ||= {
    // (lampK low on the skin: under a torch it stays a sallow grey-green and does not go tan)
    skin: foeMat(RAMP.skin, RAMP.hide, { lift: 0.3, lampK: 0.42 }),
    iron: foeMat(RAMP.iron, RAMP.bone, { lift: 0.16, speckle: 0.2, lampK: 0.8 }),
    fur: foeMat(RAMP.fur, RAMP.dried, { lift: 0.2, lampK: 0.6 }),
    eye: eyeMat(RAMP.eyeGold, [1.3, 0.92, 0.2], 0.3),
  });
}
const materials = orcMaterials;
const IDLE = { breath: 1.4, sway: 1.2, armOut: 0.16, elbow: 0.3 };
// the stance every Ashmaw orc holds: how far the chest pitches forward and the head back up (radians at hunch 1)
export const STANCE = { chest: 0.52, head: -0.4, drop: 0.04 };
const rotX = (y, z, a, out) => {
  out[0] = y * Math.cos(a) - z * Math.sin(a);
  out[1] = y * Math.sin(a) + z * Math.cos(a);
  return out;
};
const _r = [0, 0];

/**
 * One Ashmaw orc. o: { name, bulk (the trunk), sh (how broad across the shoulders), lt (how thick the limbs), al (arm
 * length), hs (head size), hunch, crouch (0..1: knees bent, low), weapon: 'cleaver' | 'knife' | 'torch' | 'hook',
 * cap: 'pot' | 'skull' | 'horned', hood, fur (the mantle's size, 0 none), oneEye, chief (Skarn: the iron half jaw) }
 */
export function buildOrc(Mt, o = {}) {
  const b = o.bulk ?? 1, sh = o.sh ?? b, lt = o.lt ?? b, al = o.al ?? 1, hs = o.hs ?? 1, hunch = o.hunch ?? 1;
  const shoulderY = 0.93, elbowY = shoulderY - 0.27 * al, wristY = elbowY - 0.26 * al;
  const D = { hipY: 0.5, hipX: 0.115 * b, chestY: 0.64, neckY: 0.95, headY: 1.02, headTop: 1.2, shoulderX: 0.27 * sh, shoulderY, elbowY, wristY, kneeY: 0.27, ankleY: 0.07 };
  const R = humanoid(`foe-${o.name || 'orc'}`, D);
  const sx = D.shoulderX, hx = D.hipX;
  const hy = D.neckY + 0.085 * hs, hz = 0.105 * hs; // the middle of the head: low, thrust forward
  R.bone('jaw', 'head', 0, hy - 0.03 * hs, hz + 0.02 * hs);
  const HIDE = 1;
  const H = { tag: 'head' };

  // ---- the trunk: a barrel chest wide at the shoulders, a hump behind the neck, a hide wrap and a ragged kilt
  R.add(ellipsoid(0.235 * sh + 0.03, 0.245, 0.19 * b + 0.015, 0, 0.84, 0.0, 12, 9), Mt.skin, 'chest', { light: top(0, 0.1), bone2: 'hips', weight: (x, y) => sstep(0.62, 0.78, y) });
  R.add(ellipsoid(0.2 * sh, 0.15, 0.16 * b, 0, 0.965, -0.1, 9, 6), Mt.skin, 'chest', { light: top(-0.03, 0.1) });
  // (dress2, Dec 7: they read soft at play zoom) a harder hump that rides up over the neck, so the head sits low and
  // thrust forward between the shoulders in silhouette
  R.add(ellipsoid(0.16 * sh, 0.12, 0.13 * b, 0, 1.04, -0.13, 8, 5), Mt.skin, 'chest', { light: top(-0.02, 0.12) });
  R.add(ellipsoid(0.215 * b, 0.19, 0.18 * b, 0, 0.62, 0.025, 10, 7), Mt.skin, 'hips', { blend: HIDE, light: top(-0.02, 0.08) });
  const kilt = warp(cylinder([0, 0.31, 0], [0, 0.6, 0], 0.27 * b, 0.2 * b, 12, true), (v) => {
    v.z *= 0.85;
    const a = Math.atan2(v.x, v.z);
    if (v.y < 0.4) v.y += 0.06 * Math.sin(a * 5) + 0.04 * Math.sin(a * 11 + 1);
  });
  R.add(kilt, Mt.skin, 'hips', { blend: HIDE, light: (x, y) => -0.1 + 0.2 * (y - 0.31) });
  R.add(cylinder([0, 0.59, 0], [0, 0.655, 0], 0.235 * b, 0.235 * b, 10), Mt.iron, 'hips', { light: -0.02 }); // a belt
  R.add(ellipsoid(0.042, 0.048, 0.03, 0.03 * b, 0.615, 0.225 * b, 6, 5), Mt.iron, 'hips', { blend: 1, light: -0.04 }); // a small skull on it
  // a strap across the chest, a scar beside it
  R.add(warp(cube(0.05, 0.5, 0.03, 0, 0.84, 0.19, 0, 0, 0.7), (v) => { v.z = 0.17 * b + 0.025 + 0.03 * (1 - ((v.x / (0.26 * sh)) ** 2)); }), Mt.skin, 'chest', { blend: HIDE, light: -0.08 });
  R.add(warp(cube(0.016, 0.2, 0.02, 0, 0.88, 0.19, 0, 0, -0.5), (v) => { v.x -= 0.09 * sh; v.z = 0.172 * b + 0.022 + 0.02 * (1 - ((v.x / (0.26 * sh)) ** 2)); }), Mt.skin, 'chest', { light: 0.2 });
  // rat fur: a ragged mantle over the shoulders and the hump, pelts on the belt
  const fur = o.fur ?? 1;
  if (fur > 0) {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = Math.PI + ((i / (n - 1)) * 2 - 1) * 1.95;
      const s0 = Math.sin(a), c0 = Math.cos(a), j = 0.5 + 0.5 * Math.sin(i * 2.3 + 1);
      const from = [s0 * 0.17 * sh, 1.0, c0 * 0.12 * b - 0.05], to = [s0 * (0.3 * sh + 0.04 * fur), 0.86 - 0.07 * j * fur, c0 * (0.2 * b + 0.05 * fur) - 0.07];
      R.add(cylinder(from, to, 0.075 * fur, 0.006, 5), Mt.fur, 'chest', { light: -0.04 + 0.1 * j });
    }
    R.add(ellipsoid(0.2 * sh, 0.07, 0.16 * b, 0, 1.0, -0.08, 8, 4), Mt.fur, 'chest', { light: top(-0.02, 0.1) });
  }
  for (const [px, pz, l] of [[-0.17 * b, -0.13 * b, 0.19], [0.2 * b, -0.06 * b, 0.15]]) {
    R.add(ellipsoid(0.04, l * 0.5, 0.03, px, 0.58 - l * 0.5, pz, 5, 4), Mt.fur, 'hips', { light: 0.02 });
    R.add(cylinder([px, 0.58 - l, pz], [px + 0.02, 0.58 - l - 0.1, pz - 0.02], 0.008, 0.003, 4), Mt.fur, 'hips', { light: 0.12 });
  }

  // ---- the head: low and thrust forward, a small skull, a heavy brow over small deep-set eyes, an underslung jaw
  // wider than the skull with two short pale tusks, long ragged ears
  R.add(cylinder([0, D.neckY - 0.07, -0.02], [0, hy - 0.03, hz - 0.03], 0.09 * Math.min(1.25, b), 0.08 * hs, 7), Mt.skin, 'head', { light: -0.07, bone2: 'chest', weight: (x, y) => sstep(D.neckY - 0.07, D.neckY + 0.02, y) });
  R.add(ellipsoid(0.125 * hs, 0.1 * hs, 0.15 * hs, 0, hy + 0.018 * hs, hz - 0.012 * hs, 10, 8), Mt.skin, 'head', { ...H, light: top(0.0, 0.08) });
  R.add(ellipsoid(0.134 * hs, 0.036 * hs, 0.064 * hs, 0, hy + 0.046 * hs, hz + 0.112 * hs, 8, 4), Mt.skin, 'head', { ...H, light: -0.16 }); // the brow
  R.add(ellipsoid(0.032 * hs, 0.028 * hs, 0.034 * hs, 0, hy - 0.016 * hs, hz + 0.152 * hs, 5, 4), Mt.skin, 'head', { ...H, light: 0.04 }); // the nose: flat
  const jaw = warp(ellipsoid(0.146 * hs, 0.072 * hs, 0.128 * hs, 0, hy - 0.088 * hs, hz + 0.082 * hs, 9, 6), (v) => {
    const f = clamp((v.z - hz) / (0.2 * hs), 0, 1);
    v.x *= 1 + 0.14 * f; // square across the chin
  });
  R.add(jaw, Mt.skin, 'jaw', { ...H, light: top(-0.05, 0.07) });
  // (dress2) the chin juts: a square shelf out in front of the face
  R.add(ellipsoid(0.11 * hs, 0.045 * hs, 0.06 * hs, 0, hy - 0.11 * hs, hz + 0.175 * hs, 7, 4), Mt.skin, 'jaw', { ...H, light: top(-0.04, 0.08) });
  R.add(ellipsoid(0.07 * hs, 0.01 * hs, 0.02 * hs, 0, hy - 0.042 * hs, hz + 0.19 * hs, 7, 3), Mt.iron, 'jaw', { ...H, blend: 1, light: -0.3 }); // the lower teeth
  for (const k of [1, -1]) {
    // a tusk: short, thick, pale
    // (dress2: longer and thicker, up past the lip: a pale point either side of the face at play zoom)
    R.add(cylinder([k * 0.095 * hs, hy - 0.075 * hs, hz + 0.18 * hs], [k * 0.118 * hs, hy + 0.085 * hs, hz + 0.21 * hs], 0.04 * hs, 0.008, 5), Mt.iron, 'jaw', { ...H, blend: 1, light: 0.26 });
    // an eye: small, deep under the brow (the brute has lost one: a scar runs through where it was)
    R.add(ellipsoid(0.04 * hs, 0.03 * hs, 0.02 * hs, k * 0.06 * hs, hy + 0.012 * hs, hz + 0.128 * hs, 5, 4), Mt.skin, 'head', { ...H, light: -0.32 });
    if (!(o.oneEye && k === 1)) R.add(ellipsoid(0.022 * hs, 0.017 * hs, 0.013 * hs, k * 0.058 * hs, hy + 0.012 * hs, hz + 0.144 * hs, 5, 4), Mt.eye, 'head', H);
    // an ear: long, swept out and back, two bites torn from its edge
    // (dress2: longer, so the ragged ears stand out of the silhouette)
    const ear = warp(ellipsoid(0.2 * hs, 0.058 * hs, 0.016, 0, 0, 0, 10, 4), (v) => {
      const t = clamp((v.x * k + 0.2 * hs) / (0.4 * hs), 0, 1);
      v.y *= 1 - 0.85 * t;
      v.y += 0.05 * hs * t * t;
      if (((t > 0.34 && t < 0.48) || (t > 0.62 && t < 0.72)) && v.y < 0.01) v.y *= 0.1;
    });
    ear.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, k * 0.62, k * 0.42, 'YXZ')));
    ear.translate(k * 0.245 * hs, hy + 0.05 * hs, hz - 0.08 * hs);
    R.add(ear, Mt.skin, 'head', { ...H, light: -0.03 });
  }
  // a scar down the left of the face, pale
  R.add(cube(0.014 * hs, 0.15 * hs, 0.014, 0.06 * hs, hy + 0.0, hz + 0.146 * hs, 0.25, 0, 0.3), Mt.skin, 'head', { ...H, light: 0.22 });
  if (o.chief) {
    // Skarn's half jaw: the right side is black iron, riveted, an iron tusk on it (tagged: it is thrown clear when he dies)
    const J = { tag: 'ironjaw' };
    const plate = warp(ellipsoid(0.085 * hs, 0.082 * hs, 0.138 * hs, -0.072 * hs, hy - 0.086 * hs, hz + 0.086 * hs, 7, 6), (v) => { if (v.x > -0.01 * hs) v.x = -0.01 * hs; });
    R.add(plate, Mt.iron, 'jaw', { ...J, light: top(0.04, 0.12) });
    R.add(cylinder([-0.1 * hs, hy - 0.07 * hs, hz + 0.18 * hs], [-0.125 * hs, hy + 0.075 * hs, hz + 0.21 * hs], 0.036 * hs, 0.006, 5), Mt.iron, 'jaw', { ...J, light: 0.16 });
    for (const [rx, ry2, rz] of [[-0.15, -0.06, 0.1], [-0.155, -0.1, 0.03], [-0.12, -0.13, 0.15]]) R.add(ellipsoid(0.014, 0.014, 0.014, rx * hs, hy + ry2 * hs, hz + rz * hs, 4, 3), Mt.iron, 'jaw', { ...J, blend: 1, light: -0.1 });
  }
  // the iron cap: crude and black, a rim, a welded ridge, a bar down the nose
  const cap = o.cap ?? 'pot';
  const capK = cap === 'skull' ? 0.8 : 1;
  const capZ = hz - 0.012 * hs;
  // (a low pot with a blunt point, hammered out of one plate; a wide rim low over the brow)
  R.add(lathe([[0.158 * hs, hy + 0.035 * hs], [0.16 * hs, hy + 0.08 * hs], [0.14 * hs, hy + 0.13 * hs * capK], [0.085 * hs, hy + 0.165 * hs * capK], [0.03 * hs, hy + 0.19 * hs * capK], [0, hy + 0.215 * hs * capK]], 9, 1.1).translate(0, 0, capZ), Mt.iron, 'head', { ...H, light: top(-0.06, 0.14) });
  R.add(cylinder([0, hy + 0.028 * hs, capZ], [0, hy + 0.05 * hs, capZ], (cap === 'skull' ? 0.17 : 0.2) * hs, 0.165 * hs, 9), Mt.iron, 'head', { ...H, light: 0.1 });
  R.add(cube(0.04 * hs, 0.135 * hs, 0.026, 0, hy - 0.012 * hs, hz + 0.164 * hs), Mt.iron, 'head', { ...H, light: 0.06 });
  if (cap === 'horned') {
    // two antler horns bolted to the cap: one whole, one broken off short (the Ashmaw sign is a broken antler)
    const horn = (k, len, tines) => {
      const base = [k * 0.13 * hs, hy + 0.1 * hs, hz - 0.03 * hs];
      const mid = [k * (0.25 * hs), hy + 0.2 * hs, hz - 0.06 * hs];
      R.add(cylinder(base, mid, 0.034, 0.028, 5), Mt.iron, 'head', { ...H, blend: 1, light: -0.14 });
      if (len < 0.5) {
        R.add(cylinder(mid, [mid[0] + k * 0.03, mid[1] + 0.05, mid[2]], 0.028, 0.02, 5), Mt.iron, 'head', { ...H, blend: 1, light: 0.06 }); // the snapped end
        return;
      }
      const tip = [k * 0.3 * hs, hy + 0.44 * hs, hz + 0.02 * hs];
      R.add(cylinder(mid, tip, 0.028, 0.005, 5), Mt.iron, 'head', { ...H, blend: 1, light: -0.08 });
      for (let i = 0; i < tines; i++) {
        const t = 0.25 + i * 0.3;
        const p = [mid[0] + (tip[0] - mid[0]) * t, mid[1] + (tip[1] - mid[1]) * t, mid[2] + (tip[2] - mid[2]) * t];
        R.add(cylinder(p, [p[0] + k * 0.1, p[1] + 0.09, p[2] + 0.06], 0.018, 0.003, 4), Mt.iron, 'head', { ...H, blend: 1, light: -0.04 });
      }
    };
    horn(1, 1, 2);
    horn(-1, 0.3, 0);
  }
  if (o.hood) {
    // a hide hood over the cap: the face pokes out of it, a peak hangs behind, a ragged cape on the shoulders
    const hood = warp(ellipsoid(0.19 * hs, 0.18 * hs, 0.2 * hs, 0, hy + 0.045 * hs, hz - 0.04 * hs, 10, 8), (v) => {
      const front = hz + 0.085 * hs;
      if (v.z > front) v.z = front + (v.z - front) * 0.2;
      const back = clamp((hz - 0.06 * hs - v.z) / (0.2 * hs), 0, 1);
      v.z -= 0.07 * hs * back * back;
      v.y -= 0.05 * hs * back * back * (v.y > hy ? 1 : 0);
    });
    R.add(hood, Mt.skin, 'head', { ...H, blend: HIDE, light: top(-0.1, 0.1) });
    const cape = warp(cylinder([0, 0.83, -0.02], [0, hy - 0.03, hz - 0.05], 0.31 * sh, 0.15 * hs, 10, true), (v) => {
      const a = Math.atan2(v.x, v.z);
      if (v.y < 0.9) v.y += 0.05 * Math.sin(a * 4) + 0.03 * Math.sin(a * 9 + 2);
      v.z *= 0.86;
    });
    R.add(cape, Mt.skin, 'chest', { blend: HIDE, light: (x, y) => -0.14 + 0.25 * (y - 0.83) });
  }

  // ---- arms: long, the fists near the knees; a hide bracer on each forearm
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const A = { tag: 'arm' + s };
    const sp = [k * sx, D.shoulderY, 0], el = [k * sx * 1.055, D.elbowY, 0], wr = [k * sx * 1.08, D.wristY, 0.005];
    R.add(capsule(sp, el, 0.074 * lt, 6, 1), Mt.skin, 'arm' + s, { ...A, light: top(0, 0.06) });
    R.add(ellipsoid(0.095 * lt, 0.088 * lt, 0.095 * lt, ...sp, 6, 5), Mt.skin, 'arm' + s, { ...A, light: 0.03 });
    R.add(capsule(el, wr, 0.062 * lt, 6, 1), Mt.skin, 'fore' + s, { ...A, light: top(-0.02, 0.06) });
    R.add(cylinder([wr[0], D.wristY + 0.03, 0], [el[0], D.elbowY - 0.07, 0], 0.07 * lt, 0.076 * lt, 6), Mt.skin, 'fore' + s, { ...A, blend: HIDE, light: -0.04 });
    R.add(ellipsoid(0.066 * lt, 0.074 * lt, 0.074 * lt, wr[0], D.wristY - 0.055, 0.01, 6, 5), Mt.skin, 'hand' + s, { ...A, light: 0.0 });
  }
  // one spiked shoulder (the left): a black iron plate, three long spikes
  R.add(ellipsoid(0.128 * lt, 0.092 * lt, 0.128 * lt, sx + 0.012, D.shoulderY + 0.04, 0, 7, 5), Mt.iron, 'armL', { tag: 'armL', light: top(-0.02, 0.12) });
  // (dress2: four long spikes, their points pale where the iron is worn bright, so the shoulder reads as a spiked
  // silhouette at play zoom)
  for (const [dx, dz, h] of [[0.02, 0, 0.32], [0.085, 0.07, 0.25], [0.075, -0.08, 0.25], [0.0, -0.1, 0.2]]) {
    const p0 = [sx + dx * lt, D.shoulderY + 0.09 * lt, dz * lt], p1 = [sx + dx * 2.3 * lt, D.shoulderY + (0.09 + h) * lt, dz * 1.9 * lt];
    const pm = [p0[0] + (p1[0] - p0[0]) * 0.65, p0[1] + (p1[1] - p0[1]) * 0.65, p0[2] + (p1[2] - p0[2]) * 0.65];
    R.add(cylinder(p0, pm, 0.036 * lt, 0.016 * lt, 5), Mt.iron, 'armL', { tag: 'armL', light: 0.1 });
    R.add(cylinder(pm, p1, 0.016 * lt, 0.003, 5), Mt.iron, 'armL', { tag: 'armL', blend: 1, light: 0.2 });
  }
  // a scar across the right arm
  R.add(cube(0.02, 0.014, 0.16 * lt, -sx * 1.02, D.shoulderY - 0.1, 0, 0.5, 0, 0), Mt.skin, 'armR', { tag: 'armR', light: 0.2 });
  // ---- legs: short and bowed, hide wraps on the shins, broad feet
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const hp = [k * hx, D.hipY - 0.03, 0], kn = [k * hx * 1.15, D.kneeY, 0.01], an = [k * hx * 1.1, D.ankleY, 0];
    R.add(capsule(hp, kn, 0.09 * Math.max(0.8, lt), 6, 1), Mt.skin, 'thigh' + s, { light: top(-0.03, 0.05) });
    R.add(capsule(kn, an, 0.068 * Math.max(0.8, lt), 6, 1), Mt.skin, 'shin' + s, { blend: HIDE, light: top(-0.04, 0.05) });
    R.add(ellipsoid(0.078 * Math.max(0.85, lt), 0.048, 0.12, an[0], 0.045, 0.045, 6, 4), Mt.skin, 'foot' + s, { light: -0.06 });
  }
  // ---- what it carries
  const wx = -sx * 1.08, wy = D.wristY - 0.055;
  let tip = null;
  if (o.weapon === 'cleaver') {
    // a notched cleaver, heavy at the end, a hook on its back, old blood dried on the blade
    R.add(cylinder([wx, wy, -0.08], [wx, wy, 0.18], 0.022, 0.022, 5), Mt.skin, 'handR', { tag: 'armR', blend: HIDE, light: -0.08 });
    const blade = warp(cube(0.026, 0.23, 0.36, wx, wy + 0.07, 0.36), (v) => {
      const t = clamp((v.z - 0.18) / 0.36, 0, 1);
      if (v.y > wy + 0.07) v.y += 0.09 * t; // heavier at the end
      if (v.y < wy + 0.07 && ((t > 0.22 && t < 0.4) || (t > 0.62 && t < 0.74))) v.y += 0.04; // notches in the edge
    });
    R.add(blade, Mt.iron, 'handR', { tag: 'armR', light: (x, y) => (y < wy - 0.01 ? 0.3 : -0.02) });
    R.add(cylinder([wx, wy + 0.26, 0.5], [wx, wy + 0.36, 0.42], 0.022, 0.003, 4), Mt.iron, 'handR', { tag: 'armR', light: 0.1 });
    R.add(cube(0.034, 0.1, 0.24, wx, wy + 0.02, 0.4, 0.1, 0, 0), Mt.fur, 'handR', { tag: 'armR', blend: 1, light: 0.02 });
  } else if (o.weapon === 'knife') {
    // a long hooked knife, blood on it
    R.add(cylinder([wx, wy, -0.04], [wx, wy, 0.09], 0.017, 0.017, 5), Mt.skin, 'handR', { tag: 'armR', blend: HIDE, light: -0.08 });
    R.add(warp(cube(0.014, 0.06, 0.27, wx, wy, 0.22), (v) => {
      const t = clamp((v.z - 0.09) / 0.27, 0, 1);
      v.y += 0.07 * t * t; // it hooks up at the point
      if (t > 0.8) v.y = wy + 0.07 * t * t + (v.y - wy - 0.07 * t * t) * 0.25;
    }), Mt.iron, 'handR', { tag: 'armR', light: (x, y) => (y < wy ? 0.3 : 0.02) });
    R.add(cube(0.02, 0.035, 0.1, wx, wy + 0.022, 0.27), Mt.fur, 'handR', { tag: 'armR', blend: 1, light: 0.02 });
  } else if (o.weapon === 'hook') {
    // Skarn's blade: long, single edged, a hook like a broken antler at the end
    R.add(cylinder([wx, wy, -0.12], [wx, wy, 0.2], 0.024, 0.024, 5), Mt.skin, 'handR', { tag: 'armR', blend: HIDE, light: -0.08 });
    R.add(cube(0.05, 0.035, 0.03, wx, wy, 0.2), Mt.iron, 'handR', { tag: 'armR', light: 0.05 });
    const blade = warp(cube(0.022, 0.09, 0.78, wx, wy + 0.02, 0.6), (v) => {
      const t = clamp((v.z - 0.21) / 0.78, 0, 1);
      v.y += 0.05 * t + 0.16 * t * t * t; // it sweeps up
      if (v.y < wy + 0.02 + 0.05 * t + 0.16 * t * t * t && t > 0.3 && t < 0.42) v.y += 0.03; // a notch
    });
    R.add(blade, Mt.iron, 'handR', { tag: 'armR', light: (x, y, z) => (y < wy + 0.0 + 0.05 * ((z - 0.21) / 0.78) + 0.16 * ((z - 0.21) / 0.78) ** 3 ? 0.32 : -0.02) });
    R.add(cylinder([wx, wy + 0.2, 0.93], [wx, wy + 0.02, 1.08], 0.03, 0.004, 5), Mt.iron, 'handR', { tag: 'armR', light: 0.14 }); // the hook, pointing back down
    R.add(cylinder([wx, wy + 0.22, 0.9], [wx, wy + 0.38, 0.98], 0.022, 0.003, 4), Mt.iron, 'handR', { tag: 'armR', light: 0.08 });
    R.add(cube(0.03, 0.06, 0.34, wx, wy + 0.1, 0.72, -0.25, 0, 0), Mt.fur, 'handR', { tag: 'armR', blend: 1, light: 0.02 });
  } else if (o.weapon === 'torch') {
    const lx = sx * 1.08;
    R.add(cylinder([lx, wy - 0.04, -0.06], [lx, wy + 0.1, 0.4], 0.02, 0.024, 5), Mt.skin, 'handL', { tag: 'armL', blend: HIDE, light: -0.04 });
    R.add(ellipsoid(0.05, 0.06, 0.055, lx, wy + 0.115, 0.44, 6, 5), Mt.iron, 'handL', { tag: 'armL', light: -0.05 });
    tip = [lx, wy + 0.15, 0.47];
  }
  let flask = null;
  if (o.weapon === 'torch') {
    // the oil flask, plain on its belt at the front of the hip: amber glass that glows, an iron band, a cork, a strap
    flask = [-0.17 * b, 0.53, 0.19 * b];
    R.add(ellipsoid(0.085, 0.1, 0.085, ...flask, 8, 6), Mt.eye, 'hips', { tag: 'flask' });
    R.add(cylinder([flask[0], flask[1] - 0.012, flask[2]], [flask[0], flask[1] + 0.012, flask[2]], 0.089, 0.089, 8, true), Mt.iron, 'hips', { tag: 'flask', light: 0 });
    R.add(cylinder([flask[0], flask[1] + 0.09, flask[2]], [flask[0], flask[1] + 0.15, flask[2]], 0.034, 0.028, 5), Mt.skin, 'hips', { tag: 'flask', blend: HIDE, light: 0.12 });
    R.add(cube(0.02, 0.09, 0.012, flask[0], flask[1] + 0.12, flask[2] - 0.04, -0.6, 0, 0), Mt.skin, 'hips', { tag: 'flask', blend: HIDE, light: -0.05 });
  }
  // ---- (dress2) one accent each that reads on moss at night: pale bone war-paint slashed across the hump and the
  // brow (all); the sneak a string of pale finger bones round its neck, the brute a pale skull lashed to its right
  // shoulder, the torch bearer a rust-red hood (Skarn has his own: the iron jaw, the horns, the banner)
  for (let i = 0; i < 3; i++) {
    const y = 1.0 - i * 0.06, w = (0.15 - i * 0.02) * sh;
    R.add(warp(cube(w * 2, 0.022, 0.03, 0, y, -0.2 * b - 0.03 + i * 0.012, 0.15, 0, 0.35 * (i % 2 ? 1 : -1)), (v) => {
      v.z = Math.min(v.z, -0.06) - 0.12 * (1 - (v.x / (0.22 * sh)) ** 2) * b - 0.04;
    }), Mt.iron, 'chest', { blend: 1, light: 0.22 });
  }
  R.add(cube(0.2 * hs, 0.022 * hs, 0.02, 0, hy + 0.072 * hs, hz + 0.15 * hs, -0.2, 0, 0.12), Mt.iron, 'head', { ...H, blend: 1, light: 0.24 });
  if (o.name === 'sneak') {
    for (let i = 0; i < 7; i++) {
      const a = ((i / 6) * 2 - 1) * 1.2;
      R.add(cylinder([Math.sin(a) * 0.13 * sh, 0.95 - 0.04 * Math.cos(a), Math.cos(a) * 0.1 * b + 0.04], [Math.sin(a) * 0.14 * sh, 0.88 - 0.05 * Math.cos(a), Math.cos(a) * 0.12 * b + 0.06], 0.014, 0.01, 4), Mt.iron, 'chest', { blend: 1, light: 0.22 });
    }
  } else if (o.name === 'brute') {
    const c = [-sx * 1.05, D.shoulderY + 0.11, 0.0];
    R.add(ellipsoid(0.085, 0.08, 0.095, c[0], c[1], c[2], 7, 5), Mt.iron, 'armR', { tag: 'armR', blend: 1, light: 0.22 });
    R.add(ellipsoid(0.06, 0.04, 0.06, c[0], c[1] - 0.06, c[2] + 0.05, 6, 4), Mt.iron, 'armR', { tag: 'armR', blend: 1, light: 0.12 });
    for (const k of [1, -1]) R.add(ellipsoid(0.022, 0.022, 0.012, c[0] + k * 0.032, c[1] + 0.005, c[2] + 0.088, 4, 3), Mt.iron, 'armR', { tag: 'armR', light: -0.3 });
  } else if (o.name === 'torch' && o.hood) {
    const hood = warp(ellipsoid(0.195 * hs, 0.185 * hs, 0.205 * hs, 0, hy + 0.05 * hs, hz - 0.045 * hs, 10, 8), (v) => {
      const front = hz + 0.08 * hs;
      if (v.z > front) v.z = front + (v.z - front) * 0.2;
      if (v.y < hy - 0.02 * hs) v.y = hy - 0.02 * hs;
    });
    R.add(hood, Mt.fur, 'head', { ...H, blend: 1, light: top(0.22, 0.12) });
  }
  // the hit spheres, where the stance puts the chest and the head
  const ac = STANCE.chest * hunch, ah = (STANCE.chest + STANCE.head) * hunch, drop = STANCE.drop * hunch + 0.07 * (o.crouch || 0);
  rotX(0.2, 0.02, ac, _r);
  const cy = D.chestY + _r[0] - drop, cz = _r[1];
  rotX(D.neckY - D.chestY, 0, ac, _r);
  const ny = D.chestY + _r[0] - drop, nz = _r[1];
  rotX(hy - D.neckY, hz, ah, _r);
  const spheres = [
    { bone: 'chest', x: 0, y: cy, z: cz, r: 0.3 + 0.04 * sh },
    { bone: 'hips', x: 0, y: 0.34, z: 0, r: 0.24, part: 'legs' },
    { bone: 'head', x: 0, y: ny + _r[0], z: nz + _r[1], r: 0.17 * hs + 0.01, weak: true, part: 'head' },
  ];
  if (flask) spheres.push({ bone: 'hips', x: flask[0], y: flask[1] - drop, z: flask[2] + 0.03, r: 0.14, weak: true, part: 'flask' });
  return { R, D, spheres, tip, hunch, crouch: o.crouch || 0, weapon: o.weapon, head: [hy, hz], hs };
}

// ---- the pose ----------------------------------------------------------------------------------------------------
/** Skarn in the saddle: astride, upright, the blade held out to the side (foes-skarn.js sets parts.ride) */
function ridePose(f, P, B, live) {
  P.r(B.chest, 0.2 * live, 0, 0);
  P.r(B.head, -0.12 * live, 0, 0);
  P.r(B.thighL, -1.15 * live, 0, 0.75 * live);
  P.r(B.thighR, -1.15 * live, 0, -0.75 * live);
  P.r(B.shinL, 1.3 * live, 0, 0);
  P.r(B.shinR, 1.3 * live, 0, 0);
  P.r(B.armL, -0.7 * live, 0, 0.2 * live);
  P.r(B.foreL, -0.7 * live, 0, 0);
  P.r(B.armR, -0.25 * live, 0, -0.75 * live);
  P.r(B.foreR, -0.9 * live, 0, 0);
}
export function orcPose(f, P, B) {
  const d = f.data, s = d.s, a = f.act, def = f.def, D = f.parts.D;
  const dead = f.alive ? 0 : sstep(0.02, 0.6, f.dead);
  const live = 1 - dead;
  s.time = f.time;
  s.moveK = f.moveK * live;
  s.runK = def.runK * f.moveK;
  s.phase = f.phase;
  idlePose(P, B, s, IDLE);
  walkPose(P, B, s, def.gait);
  const hu = f.parts.hunch * live;
  const asleep = f.awake ? 0 : 1;
  const cr = (f.parts.crouch || 0) * live;
  if (f.parts.ride) ridePose(f, P, B, live);
  else {
    P.r(B.chest, (STANCE.chest + 0.12 * asleep) * hu, 0, 0);
    P.r(B.head, (STANCE.head + 0.36 * asleep) * hu, 0, 0);
    P.t(B.hips, 0, -STANCE.drop * hu - 0.07 * cr, 0);
    P.r(B.thighL, -0.34 * hu - 0.3 * cr, 0, 0.07 * hu);
    P.r(B.thighR, -0.34 * hu - 0.3 * cr, 0, -0.07 * hu);
    P.r(B.shinL, 0.62 * hu + 0.55 * cr, 0, 0);
    P.r(B.shinR, 0.62 * hu + 0.55 * cr, 0, 0);
    P.r(B.footL, -0.28 * hu - 0.25 * cr, 0, 0);
    P.r(B.footR, -0.28 * hu - 0.25 * cr, 0, 0);
    // the arms hang forward and out, ape like, the fists by the knees
    P.r(B.armL, -0.4 * hu, 0, 0.24 * hu);
    P.r(B.armR, -0.4 * hu, 0, -0.24 * hu);
    P.r(B.foreL, -0.28 * hu, 0, 0);
    P.r(B.foreR, -0.28 * hu, 0, 0);
  }
  P.r(B.jaw, 0.08 + 0.05 * Math.sin(f.time * 2.1), 0, 0);
  const torch = f.parts.weapon === 'torch';
  const arm = torch ? B.armL : B.armR, fore = torch ? B.foreL : B.foreR, sg = torch ? -1 : 1;
  if (torch) {
    // the torch held up ahead of it
    P.r(B.armL, -0.95 * live, 0, -0.12 * live);
    P.r(B.foreL, -0.4 * live, 0, 0);
  }
  const w = env(a);
  if (a.name === 'attack') {
    const k = a.t / a.dur, wk = def.attack.wind / def.attack.dur;
    const up = sstep(0, wk * 0.8, k) * (1 - sstep(wk, wk + 0.1, k));
    const dn = sstep(wk, wk + 0.1, k) * (1 - sstep(0.75, 1, k));
    if (def.stab) {
      P.r(arm, 0.5 * up - 1.25 * dn, 0, 0);
      P.r(fore, -0.9 * up + 0.35 * dn, 0, 0);
      P.r(B.chest, 0.22 * dn, (-0.5 * up + 0.45 * dn) * sg, 0);
      P.t(B.hips, 0, -0.03 * dn, 0.14 * dn);
    } else {
      const base = torch ? 1.3 : 0;
      P.r(arm, (-2.55 + base) * up + (-0.95 + base) * dn, 0, 0);
      P.r(fore, -0.5 * up + 0.25 * dn, 0, 0);
      P.r(B.chest, -0.3 * up + 0.5 * dn, (0.3 * up - 0.3 * dn) * sg, 0);
      P.r(B.head, 0.2 * up - 0.2 * dn, 0, 0);
      P.t(B.hips, 0, -0.05 * dn, 0.1 * dn);
    }
    P.r(B.jaw, 0.5 * (up + dn), 0, 0);
  } else if (a.name === 'alert') {
    P.r(B.chest, -0.36 * w, 0, 0);
    P.r(B.head, -0.3 * w, 0, 0);
    P.r(B.jaw, 0.65 * w, 0, 0);
    P.r(B.armR, 0, 0, -0.6 * w);
    if (!torch) P.r(B.armL, 0, 0, 0.6 * w);
  } else if (a.name === 'hurt') {
    P.r(B.chest, -0.4 * w, 0.2 * w * d.side, 0);
    P.r(B.head, 0.25 * w, 0, 0);
    P.t(B.hips, 0, 0, -0.06 * w);
    P.r(B.jaw, 0.4 * w, 0, 0);
  }
  if (dead) {
    // it drops to its knees, then onto its back (or its face, by where the arrow came from)
    const bk = d.bk;
    const kneel = sstep(0, 0.3, f.dead) * (1 - sstep(0.3, 0.6, f.dead));
    P.t(B.hips, 0, -(D.hipY - 0.17) * dead - 0.12 * kneel, -0.18 * dead * bk);
    P.r(B.hips, -1.5 * dead * bk, 0, 0.12 * dead * d.side);
    P.r(B.chest, 0.1 * dead * bk, 0, 0);
    P.r(B.head, 0.25 * dead * bk, 0.5 * dead * d.side, 0);
    P.r(B.armL, 0.25 * dead, 0, 1.1 * dead);
    P.r(B.armR, 0.15 * dead, 0, -0.9 * dead);
    P.r(B.foreR, -0.5 * dead, 0, 0);
    P.r(B.thighL, 0.12 * dead * bk + 0.5 * kneel, 0, 0.16 * dead);
    P.r(B.thighR, -0.3 * dead * bk + 0.4 * kneel, 0, -0.1 * dead);
    P.r(B.shinR, 0.7 * dead * (bk > 0 ? 1 : 0.2) - 0.8 * kneel, 0, 0);
    P.r(B.shinL, -0.9 * kneel, 0, 0);
    P.r(B.jaw, 0.45 * dead, 0, 0);
  }
}

// ---- what they share ----------------------------------------------------------------------------------------------
const _a = new THREE.Vector3();
export function bodyPoint(f, x, y, z, out) {
  const sc = f.def.scale, c = Math.cos(f.facing), s = Math.sin(f.facing);
  return out.set(f.pos.x + (x * c + z * s) * sc, f.pos.y + y * sc, f.pos.z + (-x * s + z * c) * sc);
}
export function orcDie(f, how, K, I) {
  const d = f.data, sc = f.def.scale;
  const ax = I?.dx ?? -Math.sin(f.facing), az = I?.dz ?? -Math.cos(f.facing);
  d.bk = Math.cos(f.dir - f.facing) < 0 ? 1 : -1;
  if (how === 'blast') {
    // its own oil: it goes up, and takes what stands near with it
    d.lit = false;
    f.rig.show('flask', false);
    f.rig.show('armL', false);
    bodyPoint(f, -0.2, 0.6, 0.1, _a);
    K.blast(_a.x, _a.y, _a.z, BLAST, f);
    K.gore.burst('orc', _a.x, _a.y, _a.z, sc * 0.9, ax, az);
    K.gore.limb('orc', _a.x, _a.y + 0.3, _a.z, ax * 2 + 1.5, 4.2, az * 2 - 1, 0.6 * sc);
    return;
  }
  if (how === 'weak') {
    // the head comes off
    f.rig.show('head', false);
    bodyPoint(f, 0, 1.02, 0.42, _a);
    K.gore.head(_a.x, _a.y, _a.z, ax * 3.2 + (Math.random() - 0.5), 3.6, az * 3.2 + (Math.random() - 0.5), 0.3 * sc);
    K.gore.spray('orc', _a.x, _a.y, _a.z, ax, 1.4, az, 22, 3.6);
    d.spurt = 2.4;
    d.pin = K.gore.pin('orc', _a.x, _a.y - 0.08 * sc, _a.z, 0.085 * sc);
  } else if (Math.random() < 0.4 && f.parts.weapon !== 'torch') {
    // an arm comes off
    f.rig.show('armL', false);
    bodyPoint(f, 0.27, 0.8, 0, _a);
    K.gore.limb('orc', _a.x, _a.y, _a.z, ax * 2 + (Math.random() - 0.5) * 2, 3.4, az * 2 + (Math.random() - 0.5) * 2, 0.62 * sc);
  }
  // it lies where it fell, and a pool spreads from under its chest
  bodyPoint(f, 0, 0, -0.45 * d.bk, _a);
  K.gore.pool('orc', _a.x, _a.z, (0.5 + 0.2 * Math.random()) * sc + (how === 'weak' ? 0.15 : 0), 7, f.pos.y);
}
/** the stump: blood pumps from the neck for a moment (the drawn frame knows where the neck is) */
export function orcDraw(f, K) {
  const d = f.data;
  if (d.spurt > 0 && !f.still) {
    const p = f.point('chest', 0, f.parts.D.neckY + 0.02, 0.02, _a);
    K.gore.movePin(d.pin, p.x, p.y, p.z);
    while (d.spurtN > 0) {
      d.spurtN--;
      K.gore.spray('orc', p.x, p.y, p.z, Math.sin(f.facing) * 0.3, 1.2 * (d.spurt / 2.4), Math.cos(f.facing) * 0.3, 3, 2.2);
    }
  }
}
export function orcTick(f, dt) {
  const d = f.data;
  if (d.spurt > 0) {
    d.spurt -= dt;
    d.spurtT += dt;
    // in pulses, like a heart
    if (d.spurtT > 0.11 && Math.sin(f.dead * 11) > -0.2) {
      d.spurtT = 0;
      d.spurtN = Math.min(3, d.spurtN + 1);
    }
  }
}
export const common = {
  family: 'orc',
  materials,
  pose: orcPose,
  aimPart: 'head',
  init(f) {
    const d = f.data;
    d.s ||= { time: 0, moveK: 0, runK: 0, phase: 0, turn: 0, speed: 0, look: { yaw: 0, pitch: 0, tilt: 0 } };
    d.side = Math.random() < 0.5 ? 1 : -1;
    d.bk = 1;
    d.spurt = 0;
    d.spurtT = 0;
    d.spurtN = 0;
    d.pin = -1;
    d.to = null;
  },
  tick: orcTick,
  draw: orcDraw,
  die: orcDie,
};

const FLAME = [hexToLinear('#fff0a8'), hexToLinear('#ffb040'), hexToLinear('#f0541c'), hexToLinear('#b02a10')];

export const orcs = {
  kinds: [
    {
      ...common, kind: 'sneak', scale: 0.8, hp: 2, radius: 0.26, reach: 0.95, speed: 4.4, turn: 10, runK: 1, stride: 0.62, stab: true,
      // (Dec 8: cool 0.9 to 1.3. A sneak at her heels stabbed every 1.2 to 1.6 s, she cannot outrun it (4.4 m/s to her 3)
      // and a flinch and a snap shot take 0.8 s: five stabs in six seconds from one sneak. Now every 1.5 to 2.1 s)
      attack: { range: 1.05, wind: 0.2, dur: 0.5, dmg: 1, cool: 1.3 },
      gait: { stride: 1.1, lean: 1.3 }, keep: ['alarm', 'hunt'],
      center: [0, 0.7, 0], bounds: 1.5, pool: [0.36, 0.3],
      build: (Mt) => buildOrc(Mt, { name: 'sneak', bulk: 0.74, sh: 0.84, lt: 0.72, al: 1.16, hs: 0.98, weapon: 'knife', hunch: 1.25, crouch: 1, cap: 'skull', fur: 0 }),
      /** when it wakes: if others sleep near, it runs to wake them before it fights */
      first(f, K) {
        let best = null, bd = 16;
        for (const o of K.list) {
          if (o === f || !o.alive || o.awake || o.kind === 'sneak') continue;
          const d = Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z);
          if (d < bd) {
            bd = d;
            best = o;
          }
        }
        f.data.to = best;
        return best ? 'alarm' : 'hunt';
      },
      states: {
        alarm(f, dt, K) {
          const t = f.data.to;
          const dx = t ? t.pos.x - f.pos.x : 0, dz = t ? t.pos.z - f.pos.z : 0;
          const d = Math.hypot(dx, dz);
          if (t && t.alive && !t.awake && f.t < 8 && d > 1.9) {
            f.walk(dx / d, dz / d, f.def.speed * 1.15, dt);
            return;
          }
          K.wakeNear(f.pos.x, f.pos.z, 6.5, 'alarm');
          K.emit('alarm', f);
          f.data.to = null;
          f.go('hunt');
        },
      },
    },
    {
      ...common, kind: 'brute', scale: 1.35, hp: 4, radius: 0.5, reach: 1.5, speed: 1.8, turn: 4.5, runK: 0.15, stride: 0.4, solid: true,
      attack: { range: 1.75, wind: 0.55, dur: 1.15, dmg: 2, cool: 1.0 },
      gait: { stride: 0.9, arms: 0.6, armR: 'hold' }, keep: ['hunt'],
      center: [0, 0.7, 0], bounds: 1.6, pool: [0.5, 0.4],
      build: (Mt) => buildOrc(Mt, { name: 'brute', bulk: 1.3, sh: 1.52, lt: 1.34, al: 1.06, hs: 0.92, weapon: 'cleaver', hunch: 1.05, oneEye: true, fur: 1.25 }),
    },
    {
      ...common, kind: 'torch', scale: 1.08, hp: 3, radius: 0.36, reach: 1.25, speed: 2.6, turn: 6, runK: 0.3, stride: 0.5, solid: true, aimPart: 'flask',
      attack: { range: 1.45, wind: 0.4, dur: 0.9, dmg: 1, cool: 1.0 },
      gait: { stride: 1, arms: 0.7, armL: 'hold' }, keep: ['hunt'],
      center: [0, 0.7, 0], bounds: 1.6, pool: [0.42, 0.34],
      build: (Mt) => buildOrc(Mt, { name: 'torch', bulk: 1, sh: 1.02, lt: 1, weapon: 'torch', hunch: 0.95, hood: true, fur: 0 }),
      make(f, K) {
        const d = f.data;
        d.light = K.engine.addLight({ pos: new THREE.Vector3(0, -50, 0), radius: TORCH.radius, color: '#ff9a3c', intensity: TORCH.intensity, flicker: 0.3, night: false });
        d.light.on = false;
        d.light.tone = 'fire'; // (look fixer 2) the torch's pool is orange (sky-warm.js)
        d.flame = { x: 0, y: -50, z: 0, lit: () => f.live && d.lit, foe: f };
      },
      init(f, o, K) {
        common.init(f);
        f.data.lit = true;
        f.data.light.on = true;
        K.world.flames.add(f.data.flame);
        bodyPoint(f, 0.27, 1.1, 0.4, _a);
        f.data.flame.x = _a.x; f.data.flame.y = _a.y; f.data.flame.z = _a.z;
      },
      free(f, K) {
        f.data.lit = false;
        f.data.light.on = false;
        K.world.flames.remove(f.data.flame);
      },
      hit(f, I) {
        return I.part === 'flask' ? 'blast' : null;
      },
      tick(f, dt, K) {
        orcTick(f, dt);
        const d = f.data, fl = d.flame;
        if (!f.alive && d.lit && f.dead > TORCH.burn) d.lit = false; // the dropped torch burns down
        d.light.on = d.lit;
        // about where the torch is (the drawn frame puts it exactly)
        if (f.alive) bodyPoint(f, 0.27, 1.1, 0.4, _a);
        else bodyPoint(f, 0.45, 0.12, 0.2, _a);
        if (!f.rig.group.visible) fl.x = _a.x, fl.y = _a.y, fl.z = _a.z;
        d.light.pos.set(fl.x, fl.y + 0.1, fl.z);
      },
      draw(f, K) {
        orcDraw(f, K);
        const d = f.data, fl = d.flame;
        if (!d.lit) return;
        if (!f.still && f.rig.shown('armL')) {
          const p = f.point('handL', ...f.parts.tip, _a);
          fl.x = p.x; fl.y = p.y; fl.z = p.z;
        }
        const t = K.world.time + f.id;
        const k = Math.sin(t * 29) * 0.5 + Math.sin(t * 17.3) * 0.5;
        const z = K.rig.ppu > 30 ? 2 : 1; // bigger pixels when the camera is close
        K.dot(fl.x, fl.y + 0.03, fl.z, 3 * z, 3, FLAME[0], 1.5);
        K.dot(fl.x + 0.03 * k, fl.y + 0.11, fl.z, 3 * z, 3, FLAME[1], 1.3);
        K.dot(fl.x - 0.03 * k, fl.y + 0.2 + 0.02 * k, fl.z + 0.01, 2 * z, 0, FLAME[1], 1.1);
        K.dot(fl.x + 0.04 * k, fl.y + 0.29, fl.z, 2 * z, 0, FLAME[2], 1.0);
        K.dot(fl.x - 0.02 * k, fl.y + 0.37 + 0.03 * k, fl.z, z, 0, FLAME[2], 0.9);
        if (k > 0) K.dot(fl.x + 0.02, fl.y + 0.45 + 0.06 * k, fl.z, z, 0, FLAME[3], 0.7);
      },
    },
  ],
  update() {},
  draw() {},
  reset() {},
};
