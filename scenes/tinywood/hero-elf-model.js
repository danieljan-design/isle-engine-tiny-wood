import * as THREE from 'three';
import { defineRamp } from '../../engine/palette.js';
import { makeMaterial } from '../../engine/material.js';
import { humanoid, heroMat, KIT_RAMPS, GESTURES, ellipsoid, capsule, cylinder, cube, lathe, ring, tubeThrough, flatBottom, warp, sstep, clamp01, TAU } from '../crypt/hero-kit.js';
import { setWorldTurn, fadeBone } from './mouse-model.js';

// The wood-elf's body (docs/tinywood/heroes.md section 9): Tiny Wood's first hero, an original little forest archer
// in the spirit of the old tales' wood-elves. A skinned rig on the Crypt's hero kit (scenes/crypt/hero-kit.js, read
// only), modelled at its shown size: feet at y 0, facing +z, the elf's left on +x, 1.42 m to the crown of the hood.
//
//   buildElfRig() -> { R, M, D, anchors, bow }   the rig in the bind pose with its six materials
//   ELF_ACTIONS                                    the gestures (talk, nod, wave, point, laugh, shrug, bow, reach,
//                                                  pat, blow, sit, rest, scan, string, look), kit action format
//
// Slender and long in the leg, a pale face with almond eyes and long pointed ears that poke out through the hood,
// two long locks of pale hair down the front, a deep green hooded cloak with a leaf-cut hem over a mantle (pale sage trim), a pale sage
// tunic split in leaf points over the thighs, a leather jerkin and belt with a silver buckle and a silver leaf clasp,
// leather bracers, soft boots with turned cuffs, a quiver of pale-fletched arrows on the back, a pale birch longbow in
// the left hand (silver tips), and a little warm lantern-bead hanging from the belt.

// ---- colours: 5 or 6 tones, dark and cool to light and warm --------------------------------------------------------

const RAMP = {
  cloak: 'tw.hero.elf.cloak', // the hooded cloak and mantle: deep forest green
  tunic: 'tw.hero.elf.tunic', // the tunic, sleeves and the cloak's lining: muted olive brown
  skin: 'tw.hero.elf.skin', // pale
  hair: 'tw.hero.elf.hair', // pale silver-gold
  leather: 'tw.hero.elf.leather', // jerkin, belt, bracers, boots, quiver
  silver: 'tw.hero.elf.silver', // the clasp, buckle, bands, arrowheads, the bow's tips
  wood: 'tw.hero.elf.wood', // the birch longbow, the arrow shafts
  fletch: 'tw.hero.elf.fletch', // pale goose-grey fletching
  string: 'tw.hero.elf.string', // the bowstring
  bead: 'tw.hero.elf.bead', // the warm lantern-bead's glass
};
// (the gloom, Nov 30) the cloak about two tones lighter than the darkest moss and a little cooler (blue-green against
// the moss's yellow-green), and the tunic a pale sage: it shows at the chest, the sleeves and the skirt, it lines the
// cloak, and it trims the hood's face edge and the leaf points of the mantle and the cloak's hem, so she reads in shade
defineRamp(RAMP.cloak, ['#152620', '#1e352b', '#294737', '#365a45', '#476f54', '#5d8768']);
defineRamp(RAMP.tunic, ['#2f3529', '#454d3a', '#5f694f', '#7b8667', '#98a280', '#b4bc9b']);
defineRamp(RAMP.skin, ['#4d3d3c', '#7b6661', '#a68f85', '#cab3a6', '#e4d2c3', '#f3e8dc']);
defineRamp(RAMP.hair, ['#5d5747', '#887f67', '#b0a788', '#d0c8a8', '#e6e0c6', '#f4f0de']);
defineRamp(RAMP.leather, ['#1b120c', '#2c1d14', '#43301f', '#5b432b', '#755838', '#8f6f4a']);
defineRamp(RAMP.silver, ['#3a4049', '#5e666f', '#8b939c', '#b7bec5', '#dde2e7']);
defineRamp(RAMP.wood, ['#3b2b1d', '#5d4731', '#816548', '#a48660', '#c3a77e', '#dbc59d']);
defineRamp(RAMP.fletch, ['#5b5d5f', '#898b8b', '#b4b5b2', '#d7d6cf', '#eeede6']);
defineRamp(RAMP.string, ['#4a4842', '#6f6b62', '#979285', '#bcb6a8']);
defineRamp(RAMP.bead, ['#6e4416', '#a96a20', '#dc9c36', '#f4c967', '#fce8aa']);

// ---- proportions (bind metres, shown 1:1) --------------------------------------------------------------------------

export const ELF_DIMS = {
  hipY: 0.7, hipX: 0.068, chestY: 0.86, neckY: 1.13, headY: 1.19, headTop: 1.42,
  shoulderX: 0.145, shoulderY: 1.07, elbowY: 0.865, wristY: 0.665, kneeY: 0.385, ankleY: 0.075,
};
export const ELF = { height: 1.4, crown: 1.42, eyeY: 1.283, faceZ: 0.105 };
// the longbow: its grip in the left fist (bind), the half length from the grip to a tip, the string's distance
// behind the grip (towards the archer), and the arrow's length
export const BOW = { x: 0.158, y: 0.638, z: 0.022, half: 0.6, brace: 0.11, arrow: 0.62 };
const STR_Z = BOW.z - BOW.brace;

// ---- small geometry helpers ------------------------------------------------------------------------------------------

const _m4 = new THREE.Matrix4();
const _eu = new THREE.Euler();
/** turn a geometry about the origin (YXZ: yaw outermost) */
function turn(g, rx = 0, ry = 0, rz = 0) {
  g.applyMatrix4(_m4.makeRotationFromEuler(_eu.set(rx, ry, rz, 'YXZ')));
  return g;
}
/** a lathe with an open front gap (radians, centred on +z), or a part of the round (from, len) */
function shell(profile, seg, zs, gap = 0, from = null, len = null) {
  return lathe(profile, seg, zs, from ?? gap / 2, len ?? TAU - gap);
}
/** a leaf-cut hem: 0 between the points, 1 at each point (n points round the full turn, at angle a) */
function leafCut(a, n, phase = 0) {
  const u = ((((a + phase) / TAU) * n) % 1 + 1) % 1;
  return 1 - Math.abs(u - 0.5) * 2;
}

// ---- the rig --------------------------------------------------------------------------------------------------------

export function buildElfRig(kind = 'elf') {
  const M = {
    skin: heroMat(RAMP.skin, RAMP.hair, { outline: 0.9, lift: 0.13, grain: 0.06 }),
    cloth: heroMat(RAMP.cloak, RAMP.tunic, { outline: 0.85, doubleSide: true, grain: 0.15, lift: 0.07 }),
    leather: heroMat(RAMP.leather, RAMP.silver, { lift: 0.06 }),
    wood: heroMat(RAMP.wood, RAMP.fletch, { lift: 0.08, outline: 0.9 }),
    // the bowstring and the eyes: never outlined (a 1 px line reads by itself)
    fine: heroMat(RAMP.string, KIT_RAMPS.ink, { outline: 0, speckle: 0, grain: 0, lift: 0.05 }),
    // the lantern-bead: its own material (owner), so the hero can brighten it alone
    glow: makeMaterial({
      ramp: RAMP.bead, grain: 0.04, mottle: 0, speckle: 0, ditherW: 0.12, sunK: 0.3, skyK: 0.2,
      emissive: [1.55, 0.95, 0.36], emissiveDay: 0.3, emissiveNight: 1, glow: 1.3, outline: 0.3, snow: 0, wet: 0, lift: 0.12, owner: kind,
    }),
  };
  const D = ELF_DIMS;
  const R = humanoid(kind, D);
  const sx = D.shoulderX, hx = D.hipX;
  R.bone('cape', 'chest', 0, 1.06, -0.15); // the cloak's back: streams out behind, flares in the glide
  R.bone('bow', 'handL', BOW.x, BOW.y, BOW.z); // the longbow's grip
  R.bone('pull', 'bow', BOW.x, BOW.y, STR_Z); // the string's middle (drawn back towards the archer)
  R.bone('bead', 'hips', 0.088, 0.772, 0.078); // the lantern-bead's hook on the belt
  const TUNIC = { blend: 1 };
  const SILVER = { blend: 1 };

  // ---- head: a pale oval with a pointed chin, almond eyes, long pointed ears ----
  const face = warp(ellipsoid(0.1, 0.122, 0.104, 0, 1.276, 0.004, 14, 10), (v) => {
    const k = sstep(1.25, 1.165, v.y);
    v.x *= 1 - 0.38 * k;
    v.z += 0.012 * k;
  });
  R.add(face, M.skin, 'head', { light: (x, y, z) => 0.03 * sstep(1.25, 1.33, y) - 0.04 * sstep(1.2, 1.16, y) + 0.02 * sstep(0.04, 0.1, z) });
  R.add(ellipsoid(0.011, 0.02, 0.012, 0, 1.257, 0.106, 6, 5), M.skin, 'head', { light: 0.05 });
  for (const sd of [1, -1]) {
    R.add(turn(ellipsoid(0.019, 0.011, 0.008, 0, 0, 0, 8, 5), 0, sd * 0.35, sd * 0.22).translate(sd * 0.041, ELF.eyeY, 0.094), M.fine, 'head', { blend: 1, tag: 'eyes' });
    R.add(turn(cube(0.034, 0.007, 0.008, 0, 0, 0), 0, sd * 0.35, sd * 0.22).translate(sd * 0.041, ELF.eyeY - 0.003, 0.096), M.fine, 'head', { blend: 1, tag: 'shut' });
    // the brows, a little slanted (pale, the hair's colour)
    R.add(turn(ellipsoid(0.026, 0.0065, 0.008, 0, 0, 0, 7, 4), 0, sd * 0.35, sd * 0.3).translate(sd * 0.045, 1.307, 0.092), M.skin, 'head', { blend: 1, light: -0.04 });
    // the ears: long and pointed, out and up and a little back, through slits in the hood
    const ear = warp(ellipsoid(0.07, 0.028, 0.011, 0, 0, 0, 9, 5), (v) => {
      const t = clamp01((v.x * sd + 0.07) / 0.14);
      v.y *= 1 - 0.78 * t;
      v.y -= 0.008 * t;
    });
    turn(ear, 0, sd * 0.42, sd * 0.62).translate(sd * 0.148, 1.31, -0.03);
    R.add(ear, M.skin, 'head', { light: (x, y) => -0.02 + 0.05 * sstep(1.28, 1.36, y) });
  }
  R.show('shut', false);
  // the hair: a pale fringe under the hood's rim, two long locks falling in front of the shoulders
  R.add(warp(ellipsoid(0.104, 0.062, 0.1, 0, 1.338, 0.014, 12, 7), (v) => {
    v.y -= 0.014 * sstep(0.0, 0.08, v.x) * sstep(0.04, 0.1, v.z); // swept a little to one side
  }), M.skin, 'head', { blend: 1, light: (x, y) => 0.03 * sstep(1.32, 1.38, y) });
  for (const sd of [1, -1]) {
    const lock = [[sd * 0.07, 1.31, 0.07], [sd * 0.1, 1.215, 0.082], [sd * 0.115, 1.1, 0.106], [sd * 0.11, 0.99, 0.132], [sd * 0.104, 0.89, 0.138], [sd * 0.098, 0.81, 0.13]];
    R.add(tubeThrough(lock, (t) => 0.034 * (1 - 0.45 * t), 6, 16), M.skin, 'head', {
      blend: 1, bone2: 'chest', weight: (x, y) => sstep(1.05, 1.22, y),
      light: (x, y, z, nx) => 0.04 + 0.02 * Math.sin(y * 70) + 0.03 * sstep(0.0, 0.6, nx * sd),
    });
  }
  // a long braid down the back, out from under the hood over the cloak (so the elf reads from behind too), a silver
  // band at its end
  const braid = [[0.01, 1.17, -0.14], [0.06, 1.09, -0.205], [0.1, 0.98, -0.235], [0.116, 0.88, -0.24], [0.118, 0.82, -0.238]];
  R.add(tubeThrough(braid, (t) => 0.034 * (1 - 0.4 * t), 6, 14), M.skin, 'cape', {
    blend: 1, bone2: 'chest', weight: (x, y) => sstep(1.07, 0.86, y), light: (x, y) => 0.03 + 0.05 * Math.max(0, Math.sin(y * 95)),
  });
  R.add(cylinder([0.117, 0.86, -0.24], [0.118, 0.835, -0.239], 0.022, 0.022, 6), M.leather, 'cape', { ...SILVER, bone2: 'chest', weight: () => 1, light: 0.06 });
  R.add(capsule([0, 1.1, -0.005], [0, 1.19, -0.005], 0.038, 6), M.skin, 'head', { bone2: 'chest', weight: (x, y) => sstep(1.12, 1.18, y), light: -0.06 });

  // ---- the hood (up): round the head, open at the face, its peak swept back to a leaf's tip ----
  const hoodP = [[0.122, 1.11], [0.138, 1.16], [0.148, 1.22], [0.151, 1.29], [0.143, 1.355], [0.122, 1.405], [0.088, 1.445], [0.045, 1.47], [0.0, 1.478]];
  const hood = warp(shell(hoodP, 18, 1.02, 1.72), (v) => {
    const k = sstep(1.38, 1.478, v.y);
    v.z -= 0.13 * k * k - 0.012;
    v.y -= 0.012 * k;
    // the face's opening comes forward a little at the cheeks
    const a = Math.atan2(v.x, v.z);
    v.z += 0.012 * Math.max(0, Math.cos(a)) * sstep(1.32, 1.2, v.y);
  });
  const rim = (x, z) => sstep(0.62, 0.84, Math.abs(Math.atan2(x, z))) * (1 - sstep(0.9, 1.05, Math.abs(Math.atan2(x, z)))) * sstep(0.02, 0.07, z);
  R.add(hood, M.cloth, 'head', { bone2: 'chest', weight: (x, y) => sstep(1.12, 1.21, y), blend: (x, y, z) => rim(x, z), light: (x, y, z) => 0.04 * sstep(1.3, 1.45, y) + 0.13 * rim(x, z) });
  // its point, a little leaf curl at the back
  R.add(tubeThrough([[0, 1.46, -0.105], [0, 1.455, -0.15], [0, 1.43, -0.18]], (t) => 0.022 * (1 - 0.8 * t), 5, 6), M.cloth, 'head', { light: 0.03 });

  // ---- the mantle over the shoulders, its hem in leaf points, and the silver leaf clasp ----
  const mant = [[0.098, 1.135], [0.148, 1.108], [0.184, 1.066], [0.205, 1.01], [0.214, 0.958]];
  R.add(warp(shell(mant, 22, 0.9, 0.62), (v) => {
    const a = Math.atan2(v.x, v.z);
    v.y -= 0.045 * leafCut(a, 11, 0.3) * sstep(0.99, 0.958, v.y);
  }), M.cloth, 'chest', { blend: (x, y) => sstep(0.955, 0.932, y), light: (x, y) => 0.05 * sstep(1.04, 1.12, y) + 0.08 * sstep(0.95, 0.92, y) });
  R.add(turn(ellipsoid(0.03, 0.018, 0.01, 0, 0, 0, 8, 5), 0, 0, 0.55).translate(0.008, 1.103, 0.13), M.leather, 'chest', { ...SILVER, light: 0.08 });
  R.add(turn(ellipsoid(0.024, 0.015, 0.009, 0, 0, 0, 8, 5), 0, 0, -0.65).translate(-0.014, 1.094, 0.131), M.leather, 'chest', { ...SILVER, light: -0.02 });

  // ---- the cloak's back: from the shoulders to the knees, the hem in leaf points; a brown lining ----
  const cape = [[0.13, 1.115], [0.168, 1.068], [0.192, 1.0], [0.2, 0.9], [0.207, 0.78], [0.217, 0.66], [0.23, 0.54], [0.242, 0.44], [0.252, 0.37]];
  const capeW = (x, y) => sstep(1.07, 0.86, y);
  const capeGeo = (k, gap) => warp(shell(cape.map(([r, y]) => [r * k, y]), 16, 0.88, 0, Math.PI - gap, gap * 2), (v) => {
    const a = Math.atan2(v.x, v.z);
    v.y -= 0.075 * leafCut(a, 13, 0.12) * sstep(0.46, 0.37, v.y);
    const r = 1 + 0.03 * Math.sin(a * 8) * sstep(0.85, 0.45, v.y); // folds that catch the light
    v.x *= r;
    v.z *= r;
  });
  // (the leaf points lighter: a lit edge that draws the cloak's shape on the moss)
  R.add(capeGeo(1, 1.8), M.cloth, 'cape', { bone2: 'chest', weight: capeW, blend: (x, y) => sstep(0.43, 0.385, y), light: (x, y) => -0.04 * sstep(0.62, 0.48, y) + 0.1 * sstep(0.4, 0.33, y) + 0.04 * sstep(0.95, 1.08, y) });
  R.add(capeGeo(0.955, 1.72), M.cloth, 'cape', { ...TUNIC, bone2: 'chest', weight: capeW, light: -0.1 });

  // ---- body: the olive tunic, the leather jerkin over it, the belt with its silver buckle ----
  const torso = [[0.0, 0.7], [0.1, 0.705], [0.108, 0.76], [0.112, 0.84], [0.122, 0.93], [0.13, 1.0], [0.127, 1.05], [0.104, 1.09], [0.066, 1.12], [0.04, 1.135]];
  R.add(lathe(torso, 14, 0.78), M.cloth, 'chest', { ...TUNIC, bone2: 'hips', weight: (x, y) => sstep(0.76, 0.9, y), light: (x, y) => 0.03 * sstep(0.95, 1.06, y) });
  const jerk = [[0.118, 0.765], [0.122, 0.84], [0.131, 0.93], [0.139, 1.0], [0.134, 1.045]];
  R.add(warp(shell(jerk, 16, 0.8, 0.5), (v) => {
    const a = Math.atan2(v.x, v.z);
    v.y -= 0.03 * Math.max(0, Math.cos(a)) ** 4 * sstep(0.95, 1.05, v.y); // a V at the neck
  }), M.leather, 'chest', { bone2: 'hips', weight: (x, y) => sstep(0.77, 0.9, y), light: (x, y) => 0.04 * sstep(0.92, 1.03, y) - 0.03 * sstep(0.82, 0.77, y) });
  // the tunic's skirt, split at the sides into two leaf-pointed halves that follow the legs
  const skirt = [[0.113, 0.79], [0.12, 0.72], [0.131, 0.64], [0.143, 0.56], [0.153, 0.49], [0.157, 0.455]];
  for (const [S, sd] of [['L', 1], ['R', -1]]) {
    const g = warp(lathe(skirt, 9, 0.86, sd > 0 ? 0.05 : Math.PI + 0.05, Math.PI - 0.1), (v) => {
      const a = Math.atan2(v.x, v.z);
      v.y -= 0.045 * leafCut(a, 10, 0.31) * sstep(0.53, 0.455, v.y);
    });
    R.add(g, M.cloth, 'thigh' + S, { ...TUNIC, bone2: 'hips', weight: (x, y) => 0.6 * sstep(0.74, 0.5, y), light: (x, y) => -0.05 * sstep(0.56, 0.46, y) });
  }
  R.add(ring(0.118, 0.015, 0, 0.785, 0, Math.PI / 2, 0, 16, 4).scale(1, 1, 0.82), M.leather, 'hips', { light: -0.04 });
  R.add(cube(0.032, 0.027, 0.012, 0, 0.785, 0.104), M.leather, 'hips', { ...SILVER, light: 0.08 });
  // a little pouch on the right hip (the dandelion seed comes out of it)
  R.add(turn(cube(0.058, 0.06, 0.036, 0, 0, 0), 0, -0.6, 0).translate(-0.1, 0.738, 0.058), M.leather, 'hips', { light: (x, y) => -0.03 + 0.05 * sstep(0.73, 0.77, y) });
  // the lantern-bead hanging from the belt: a silver cap, a short thread, warm glass
  R.add(ellipsoid(0.015, 0.011, 0.015, 0.088, 0.758, 0.078, 6, 4), M.leather, 'bead', { ...SILVER, light: 0.04 });
  R.add(cylinder([0.088, 0.772, 0.078], [0.088, 0.752, 0.078], 0.006, 0.006, 3), M.fine, 'bead');
  R.add(ellipsoid(0.036, 0.042, 0.036, 0.088, 0.712, 0.08, 8, 6), M.glow, 'bead');
  R.add(ellipsoid(0.01, 0.008, 0.01, 0.088, 0.668, 0.08, 5, 3), M.leather, 'bead', { ...SILVER, light: -0.04 });

  // ---- arms: olive sleeves, leather bracers banded in silver, slim pale hands ----
  for (const [S, sd] of [['L', 1], ['R', -1]]) {
    const x = sd * sx;
    R.add(capsule([x, 1.062, 0], [x * 1.055, 0.87, 0.004], 0.042, 7), M.cloth, 'arm' + S, TUNIC);
    R.add(cylinder([x * 1.055, 0.855, 0.004], [x * 1.077, 0.69, 0.008], 0.043, 0.036, 8), M.leather, 'fore' + S, { light: (px, py) => 0.03 * sstep(0.75, 0.85, py) });
    R.add(ring(0.038, 0.007, x * 1.077, 0.698, 0.008, Math.PI / 2, 0, 10, 3), M.leather, 'fore' + S, { ...SILVER, light: 0.02 });
    R.add(ellipsoid(0.031, 0.047, 0.037, x * 1.08, 0.637, 0.012, 8, 6), M.skin, 'hand' + S, { light: 0.02 });
    R.add(ellipsoid(0.011, 0.022, 0.012, x * 1.08 - sd * 0.024, 0.65, 0.04, 5, 4), M.skin, 'hand' + S, { light: 0.04 });
  }

  // ---- legs: slim leggings, soft boots to below the knee with turned cuffs ----
  for (const [S, sd] of [['L', 1], ['R', -1]]) {
    const x = sd * hx;
    R.add(capsule([x, 0.66, 0], [x, 0.4, 0.004], 0.045, 7), M.leather, 'thigh' + S, { light: -0.08 });
    R.add(capsule([x, 0.385, 0.004], [x, 0.12, 0.0], 0.035, 7), M.leather, 'shin' + S, { light: -0.07 });
    R.add(cylinder([x, 0.325, 0.003], [x, 0.07, 0.006], 0.043, 0.038, 9), M.leather, 'shin' + S, { light: (px, py) => 0.02 * sstep(0.1, 0.3, py) });
    R.add(lathe([[0.04, 0.31], [0.05, 0.318], [0.052, 0.345], [0.044, 0.352]], 10).translate(x, 0, 0.003), M.leather, 'shin' + S, { light: 0.07 });
    R.add(flatBottom(ellipsoid(0.04, 0.038, 0.092, x, 0.038, 0.04, 9, 6), 0.004), M.leather, 'foot' + S, { light: (px, py, pz) => 0.03 * sstep(0.0, 0.1, pz) });
  }

  // ---- the quiver on the back (over the cloak), its strap across the chest, pale fletchings over the right shoulder ----
  const qa = [0.06, 0.76, -0.215], qb = [-0.075, 1.15, -0.2];
  R.add(cylinder(qa, qb, 0.04, 0.047, 9), M.leather, 'chest', { bone2: 'hips', weight: (x, y) => sstep(0.8, 0.92, y), light: (x, y) => -0.04 + 0.05 * sstep(1.0, 1.15, y) });
  R.add(turn(ring(0.047, 0.009, 0, 0, 0, Math.PI / 2, 0, 10, 3), 0, 0, -0.36).translate(-0.064, 1.115, -0.202), M.leather, 'chest', { ...SILVER, light: 0.03 });
  R.add(tubeThrough([[-0.1, 1.12, -0.17], [-0.128, 1.1, -0.02], [-0.11, 1.07, 0.09], [-0.03, 0.99, 0.118], [0.06, 0.89, 0.112], [0.11, 0.81, 0.07]], 0.011, 4, 16), M.leather, 'chest', { bone2: 'hips', weight: (x, y) => sstep(0.8, 0.9, y), light: -0.03 });
  const fl = [[-0.062, 1.26, -0.196], [-0.09, 1.28, -0.186], [-0.108, 1.245, -0.21], [-0.076, 1.236, -0.22]];
  for (const [fx, fy, fz] of fl) {
    R.add(cylinder([fx + 0.04, fy - 0.12, fz], [fx, fy, fz], 0.007, 0.007, 4), M.wood, 'chest', { light: -0.02 });
    R.add(turn(ellipsoid(0.013, 0.042, 0.017, 0, 0, 0, 6, 4), 0, 0, 0.32).translate(fx + 0.004, fy - 0.01, fz), M.wood, 'chest', { blend: 1, light: 0.06 });
  }

  // ---- the longbow: pale birch limbs curving back to recurved silver tips, a leather grip, the string ----
  const B0 = BOW;
  const limb = (sg) => [[0, 0], [0.16, -0.032], [0.31, -0.072], [0.45, -0.108], [0.55, -0.122], [0.6, -0.108]].map(([d, z]) => [B0.x, B0.y + sg * d, B0.z + z + 0.0]);
  for (const sg of [1, -1]) {
    R.add(tubeThrough(limb(sg), (t) => 0.022 - 0.012 * t, 5, 14), M.wood, 'bow', { light: (x, y) => 0.03 * Math.sin((y - B0.y) * 26) });
    R.add(ellipsoid(0.013, 0.02, 0.013, B0.x, B0.y + sg * 0.6, B0.z - 0.108, 5, 4), M.leather, 'bow', { ...SILVER, light: 0.06 });
  }
  R.add(cylinder([B0.x, B0.y - 0.06, B0.z], [B0.x, B0.y + 0.06, B0.z], 0.026, 0.026, 7), M.leather, 'bow', { light: -0.02 });
  // the string: tip to the middle (the `pull` bone), the middle to the other tip
  for (const sg of [1, -1]) {
    const a = [B0.x, B0.y + sg * 0.6, STR_Z], b = [B0.x, B0.y, STR_Z];
    R.add(cylinder(a, b, 0.0075, 0.0075, 4), M.fine, 'bow', { bone2: 'pull', weight: (x, y) => clamp01(Math.abs(y - B0.y) / 0.6), light: 0.04 });
  }
  // the nocked arrow (shown while it draws): from the string forward past the grip
  const az0 = STR_Z, az1 = STR_Z + B0.arrow, ax = B0.x - 0.016, ay = B0.y + 0.006;
  R.add(cylinder([ax, ay, az0], [ax, ay, az1 - 0.05], 0.008, 0.008, 4), M.wood, 'pull', { tag: 'nock', light: 0.02 });
  R.add(cylinder([ax, ay, az1 - 0.055], [ax, ay, az1], 0.016, 0.001, 5), M.leather, 'pull', { ...SILVER, tag: 'nock', light: 0.06 });
  for (const [dx, dy] of [[0, 0.016], [-0.014, -0.009], [0.014, -0.009]]) {
    R.add(ellipsoid(0.004 + Math.abs(dx) * 0.6, 0.004 + Math.abs(dy) * 0.6, 0.042, ax + dx, ay + dy, az0 + 0.07, 5, 3), M.wood, 'pull', { blend: 1, tag: 'nock', light: 0.05 });
  }
  R.show('nock', false);

  const anchors = {
    head: [0, 1.31, 0.04], nose: [0, 1.257, 0.12], hand: [-sx * 1.08, 0.62, 0.03], handL: [sx * 1.08, 0.62, 0.03],
    tip: [B0.x, B0.y + 0.6, B0.z - 0.108], bead: [0.088, 0.716, 0.078], seat: [0, 0.66, -0.02],
    nock: [ax, ay, az1], brow: [0, 1.305, 0.1],
  };
  // bounds: the bow's tips and the hood's peak
  R.build({ center: [0, 0.75, -0.02], radius: 1.05 });
  return { R, M, D, anchors, bow: B0 };
}

// ---- gestures (kit action defs). The bow is in the left hand: gestures use the right ------------------------------

const _bp = new THREE.Vector3();
export const ELF_ACTIONS = {
  talk: {
    // the free hand talks, the head tilts and nods with the words
    dur: 2.6, freeze: 0.3, in: 0.25, out: 0.35,
    pose(P, B, a) {
      const w = a.w, t = a.t;
      P.r(B.head, (0.04 + 0.06 * Math.sin(t * 5.1)) * w, 0.12 * Math.sin(t * 1.6) * w, 0.07 * Math.sin(t * 2.1) * w);
      P.r(B.chest, 0, 0.07 * Math.sin(t * 1.3) * w, 0);
      P.r(B.armR, (-0.55 - 0.25 * Math.sin(t * 3.0)) * w, 0.1 * w, -0.25 * w);
      P.r(B.foreR, (-1.0 + 0.35 * Math.sin(t * 4.2)) * w, 0.3 * w, 0);
    },
  },
  nod: {
    dur: 0.8, freeze: 0.4, in: 0.15, out: 0.25,
    pose(P, B, a) {
      P.r(B.head, 0.28 * Math.sin(a.k * TAU * 1.5) * a.w, 0, 0);
    },
  },
  wave: {
    dur: 1.6, freeze: 0.9, in: 0.3, out: 0.35,
    pose(P, B, a) {
      const w = a.w;
      const wv = Math.sin(a.t * 10) * sstep(0.25, 0.4, a.t);
      P.r(B.armR, -0.3 * w, 0.2 * w, -2.7 * w);
      P.r(B.foreR, -0.3 * w, 0, wv * 0.45 * w);
      P.r(B.chest, 0, 0, 0.05 * w);
      P.r(B.head, -0.06 * w, -0.15 * w, 0.08 * w);
    },
  },
  point: {
    dur: 1.8, freeze: 1.1, in: 0.25, out: 0.4,
    start(a, s, h) {
      const p = a.data.at;
      if (p && h) h.face(p.x ?? p[0], p.z ?? p[2]);
    },
    pose(P, B, a) {
      const w = a.w;
      P.r(B.armR, -1.45 * w, 0.15 * w, -0.15 * w);
      P.r(B.foreR, -0.05 * w, 0, 0);
      P.r(B.chest, 0, -0.14 * w, 0);
      P.r(B.head, -0.05 * w, -0.1 * w, 0);
    },
  },
  laugh: {
    dur: 1.9, freeze: 0.8, in: 0.2, out: 0.45,
    start(a, s, h) {
      h?.rig.show('shut', true);
    },
    end(a, s, h) {
      h?.rig.show('shut', false);
    },
    pose(P, B, a) {
      const w = a.w, t = a.t;
      const b = Math.abs(Math.sin(t * 14)) * sstep(0.15, 0.3, a.t) * (1 - sstep(1.3, 1.7, a.t));
      P.r(B.head, (-0.24 + 0.08 * b) * w, 0, 0.06 * Math.sin(t * 3) * w);
      P.t(B.chest, 0, 0.01 * b * w, 0);
      P.r(B.chest, (-0.08 + 0.04 * b) * w, 0, 0);
      P.r(B.armR, -0.5 * w, 0, 0.2 * w);
      P.r(B.foreR, -1.5 * w, 0, 0);
    },
  },
  shrug: GESTURES.shrug,
  bow: {
    // a courtly bow: the right hand to the heart, the head and body down, the bow held out to the side
    dur: 1.7, freeze: true, in: 0.35, out: 0.45,
    pose(P, B, a) {
      const w = a.w;
      P.r(B.hips, 0.1 * w, 0, 0);
      P.r(B.chest, 0.5 * w, 0, 0);
      P.r(B.head, 0.3 * w, 0, 0);
      P.r(B.thighL, -0.08 * w, 0, 0);
      P.r(B.thighR, 0.18 * w, 0, 0);
      P.r(B.shinR, 0.2 * w, 0, 0);
      P.r(B.armR, -0.42 * w, 0, 0.42 * w);
      P.r(B.foreR, -1.95 * w, 0, 0);
      P.r(B.armL, 0.2 * w, 0, 0.45 * w);
    },
  },
  reach: {
    dur: 0.85, freeze: 0.5, in: 0.2, out: 0.3,
    pose(P, B, a) {
      const w = a.w;
      P.r(B.armR, -1.25 * w, 0, -0.08 * w);
      P.r(B.foreR, -0.25 * w, 0, 0);
      P.r(B.chest, 0.18 * w, -0.08 * w, 0);
      P.r(B.head, 0.14 * w, 0, 0);
      P.r(B.thighL, -0.12 * w, 0, 0);
      P.r(B.shinL, 0.2 * w, 0, 0);
    },
  },
  pat: {
    dur: 1.35, freeze: 0.95, in: 0.2, out: 0.3,
    pose(P, B, a) {
      const w = a.w;
      const p = Math.max(0, Math.sin((a.t - 0.3) * 11)) * sstep(0.3, 0.4, a.t) * (1 - sstep(0.95, 1.05, a.t));
      P.r(B.armR, (-1.05 + 0.22 * p) * w, 0, -0.08 * w);
      P.r(B.foreR, (-0.4 - 0.15 * p) * w, 0, 0);
      P.r(B.chest, 0.25 * w, -0.06 * w, 0);
      P.r(B.head, 0.18 * w, 0, 0);
    },
  },
  blow: {
    // a breath in, then a long soft puff with the hand cupped beside the mouth ('blow' event)
    dur: 1.8, freeze: true, in: 0.15, out: 0.35,
    start(a) {
      a.data.sent = false;
    },
    update(dt, a, s, h) {
      if (!a.data.sent && a.k > 0.48 && h) {
        a.data.sent = true;
        const p = h.worldPoint('nose', _bp);
        const dx = Math.sin(h.facing), dz = Math.cos(h.facing);
        h.fx?.puff?.(p.x + dx * 0.06, p.y - 0.02, p.z + dz * 0.06, dx, dz, 8);
        h.mover.world.emit('blow', { kind: h.kind, x: p.x, y: p.y, z: p.z, dx, dz });
      }
    },
    pose(P, B, a) {
      const w = a.w, k = a.k;
      const inh = sstep(0.05, 0.42, k) * (1 - sstep(0.45, 0.6, k));
      const out = sstep(0.42, 0.55, k) * (1 - sstep(0.85, 1, k));
      P.s(B.chest, 1 + 0.05 * inh * w, 1 + 0.04 * inh * w, 1 + 0.05 * inh * w);
      P.r(B.head, (-0.18 * inh + 0.2 * out) * w, 0, 0);
      P.r(B.chest, (-0.06 * inh + 0.2 * out) * w, 0, 0);
      P.r(B.armR, -0.75 * w, 0.2 * w, -0.1 * w);
      P.r(B.foreR, -1.7 * w, 0.5 * w, 0);
    },
  },
  sit: {
    // sits down on the moss (or a root) for a while, the bow across the knees, then gets up
    dur: 4, freeze: true, cancelOnMove: true, in: 0.6, out: 0.6,
    pose(P, B, a) {
      elfSit(P, B, a.w, a.data.seat ?? 0);
    },
  },
  scan: {
    // a hand at the brow, scanning the trees: the head sweeps slowly one way and back
    dur: 3.6, cancelOnMove: true, in: 0.45, out: 0.5,
    pose(P, B, a) {
      const w = a.w, t = a.t;
      const sw = Math.sin(t * 1.2) * sstep(0.4, 0.9, t);
      P.r(B.armR, -2.2 * w, -0.3 * w, -0.55 * w);
      P.r(B.foreR, -1.55 * w, 0.2 * w, 0);
      P.r(B.head, -0.2 * w, 0.55 * sw * w, 0);
      P.r(B.chest, -0.05 * w, 0.18 * sw * w, 0);
      P.t(B.hips, 0, 0.012 * w, 0);
      P.r(B.footL, 0.18 * w, 0, 0);
      P.r(B.footR, 0.18 * w, 0, 0);
    },
  },
  string: {
    // testing the bowstring: the bow up in front, the string pulled a little and let go, twice; it hums
    dur: 2.6, cancelOnMove: true, in: 0.45, out: 0.5,
    start(a) {
      a.data.strum = 0;
    },
    pose(P, B, a, s, h) {
      const w = a.w, t = a.t;
      P.r(B.armL, -0.95 * w, 0.25 * w, 0.05 * w);
      P.r(B.foreL, -0.85 * w, 0, 0);
      P.r(B.armR, -0.7 * w, 0.25 * w, 0.15 * w);
      P.r(B.foreR, -1.2 * w, 0.35 * w, 0);
      P.r(B.head, 0.22 * w, 0.18 * w, 0.08 * w);
      // two little plucks: the string back a few centimetres, then let go and humming
      const p1 = sstep(0.75, 0.95, t) * (1 - sstep(1.0, 1.03, t)), p2 = sstep(1.55, 1.75, t) * (1 - sstep(1.8, 1.83, t));
      const hum = (Math.exp(-(t - 1.03) * 6) * (t > 1.03 ? 1 : 0) + Math.exp(-(t - 1.83) * 6) * (t > 1.83 ? 1 : 0)) * Math.sin(t * 80);
      if (h?.bowPull) h.bowPull.extra = (-0.06 * (p1 + p2) + 0.012 * hum) * w;
    },
    end(a, s, h) {
      if (h?.bowPull) h.bowPull.extra = 0;
    },
  },
  look: GESTURES.look,
  stretch: GESTURES.stretch,
};
ELF_ACTIONS.rest = { ...ELF_ACTIONS.sit, dur: 6.5, freeze: false };

/** sitting, weighted k: on the moss with the knees up (seat 0), or on something that high (a root) */
export function elfSit(P, B, k, seat = 0) {
  if (k < 0.001) return;
  const ground = seat < 0.1;
  const drop = ground ? 0.55 : Math.max(0, 0.7 - (seat + 0.06));
  for (const b of [B.thighL, B.thighR, B.shinL, B.shinR, B.footL, B.footR]) fadeBone(P, b, k);
  P.t(B.hips, 0, -drop * k, -0.08 * k);
  P.r(B.hips, -0.12 * k, 0, 0);
  P.r(B.chest, 0.18 * k, 0, 0);
  P.r(B.head, -0.05 * k, 0, 0);
  const th = ground ? -1.95 : -1.5, sh = ground ? 2.25 : 1.45, ft = ground ? -0.35 : 0.0;
  P.r(B.thighL, th * k, 0.1 * k, 0.12 * k);
  P.r(B.thighR, (th + 0.2) * k, -0.1 * k, -0.16 * k);
  P.r(B.shinL, sh * k, 0, 0);
  P.r(B.shinR, (sh - 0.25) * k, 0, 0);
  P.r(B.footL, ft * k, 0, 0);
  P.r(B.footR, ft * k, 0, 0);
  // the cloak spread out behind on the moss; the arms rest on the knees, the bow across them
  P.r(B.cape, -0.55 * k, 0, 0);
  P.r(B.armL, -0.75 * k, 0, -0.12 * k);
  P.r(B.foreL, -0.55 * k, 0, 0);
  P.r(B.armR, -0.7 * k, 0, 0.12 * k);
  P.r(B.foreR, -0.6 * k, 0, 0);
}

export { setWorldTurn, fadeBone };
