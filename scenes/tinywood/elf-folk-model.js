import * as THREE from 'three';
import { defineRamp } from '../../engine/palette.js';
import { makeMaterial } from '../../engine/material.js';
import { makeFx } from './characters-fx.js';
import { humanoid, makeHero, heroMat, KIT_RAMPS, ellipsoid, capsule, cylinder, cube, lathe, ring, tubeThrough, flatBottom, warp, sstep, clamp, clamp01, TAU, Spring } from '../crypt/hero-kit.js';
import { ELF_DIMS, ELF_ACTIONS, elfSit, setWorldTurn, fadeBone } from './hero-elf-model.js';

// Lanternhall's folk (the dark rework, Dec 5; docs/tinywood/hall.md): wood elves on the archer's humanoid build
// (hero-elf-model.js is read only: its proportions, gestures and sit are imported, the bodies here are our own).
// One rig builder with a look per person, so each reads apart at play zoom at night: height, build, hair, cloak
// colour and what they carry.
//
//   FOLK_LOOKS                           alder, wick, bramble, pip, warden
//   buildFolkRig(kind, look)             -> { R, M, anchors, look }
//   buildFolkBody(ctx, look, extra)      -> a kit hero (makeHero) with sit(on, o), sitting, lit(on), worldPoint(name)
//
// Original designs: pale carved wood, leaf and moth signs. Nothing from any book or film.

const RP = (n) => `tw.folk.${n}`;
let ramps = false;
function defineFolkRamps() {
  if (ramps) return;
  ramps = true;
  const R = (n, t) => defineRamp(RP(n), t);
  R('skin', ['#4d3d3c', '#7b6661', '#a68f85', '#cab3a6', '#e4d2c3', '#f3e8dc']);
  // hair: near-black brown (Mother Alder, the wardens), ash grey (Wick), auburn (Bramble), straw (Pip)
  R('hairDark', ['#15110f', '#1f1915', '#2b221c', '#3a2e25', '#4a3b2f', '#5c4a3b']);
  R('hairAsh', ['#3c3e42', '#55585c', '#727578', '#909394', '#adafae', '#c8c9c5']);
  R('hairAuburn', ['#2e120a', '#4a1c0e', '#6b2a12', '#8d3b18', '#ad5122', '#c96c34']);
  R('hairStraw', ['#5a4a22', '#7e6a30', '#a48c44', '#c4ac5e', '#dcc87e', '#eedf9f']);
  // cloth: Alder's pale robe and silver-blue mantle; Wick's slate cloak and soot-grey tunic; Bramble's rust cloak
  // and linen apron; Pip's ochre cape and green tunic; the wardens' grey-green cloak and dark mail-grey tunic
  R('robe', ['#3f4654', '#5e6878', '#8691a1', '#adb7c3', '#cfd7dd', '#edf0ee']);
  R('mantle', ['#1c2738', '#293a52', '#3a516d', '#50698a', '#6c88a6', '#8ea7be']);
  R('slate', ['#141a26', '#1c2534', '#273345', '#344459', '#44576e', '#587086']);
  R('soot', ['#1c1c1e', '#29292b', '#39393a', '#4b4a49', '#5f5d5a', '#75726d']);
  R('rust', ['#2c0f0a', '#47180e', '#672413', '#88341a', '#a84a26', '#c46638']);
  R('linen', ['#565248', '#777262', '#989380', '#b6b19c', '#cfcbb6', '#e4e1cf']);
  R('ochre', ['#3d2c08', '#5c430c', '#7f5f12', '#a37d1c', '#c39a2c', '#dab648']);
  R('leafGreen', ['#12241a', '#1a3524', '#244830', '#315d3d', '#42744c', '#578c5e']);
  R('greyGreen', ['#1a2420', '#26332d', '#34453c', '#44584d', '#576d5f', '#6d8474']);
  R('mail', ['#1c2026', '#2a3038', '#3c444e', '#525c66', '#6b7680', '#88939b']);
  R('leather', ['#1b120c', '#2c1d14', '#43301f', '#5b432b', '#755838', '#8f6f4a']);
  R('silver', ['#3a4049', '#5e666f', '#8b939c', '#b7bec5', '#dde2e7', '#f2f5f6']);
  R('wood', ['#4a4238', '#685e50', '#877c6a', '#a69b86', '#c2b8a2', '#dbd3be']);
  R('blood', ['#1e0507', '#34080b', '#4f0c10', '#6e1115', '#8e181b', '#ad2424']);
  R('flame', ['#5d7f9c', '#86aecb', '#aed3ea', '#d0eaf8', '#eaf7fd', '#fbfeff']);
}

// what each of them looks like. size: the drawn scale (the archer is 1); girth: the body's width; hold: what the
// right hand carries. Daniel may change any of these (docs/tinywood/hall.md).
export const FOLK_LOOKS = {
  // Mother Alder, the lady of the hall: tall, a pale robe to the ground, a silver-blue mantle, long dark hair, a
  // silver circlet, a hand held to a wound in her left side
  alder: { name: 'Mother Alder', size: 1.16, girth: 0.96, hair: 'long', hairRamp: 'hairDark', cloak: 'mantle', garb: 'robe', robe: true, cape: 0.2, circlet: true, wound: true, walk: 0.55, run: 0.9, idles: [['look', 2], ['nod', 0.4]] },
  // Wick, the lantern keeper: thin, a slate hood up, soot-grey tunic, a long pole with a hooked taper
  wick: { name: 'Wick', size: 1.02, girth: 0.86, hair: 'short', hairRamp: 'hairAsh', cloak: 'slate', garb: 'soot', hood: true, cape: 0.38, hold: 'taper', soot: true, walk: 0.8, run: 1.6, idles: [['look', 2], ['scan', 0.8]] },
  // Bramble, the herb-wife: short and broad, a rust cloak, a linen apron, auburn hair in a bun, a satchel, bandages
  bramble: { name: 'Bramble', size: 0.9, girth: 1.22, hair: 'bun', hairRamp: 'hairAuburn', cloak: 'rust', garb: 'linen', apron: true, cape: 0.46, satchel: true, hold: 'bandage', walk: 0.75, run: 1.5, idles: [['look', 2], ['nod', 0.5]] },
  // Pip, the squire: small, an ochre cape, a green tunic, a straw mop of hair, a bundle of arrows in his arms
  pip: { name: 'Pip', size: 0.68, girth: 0.95, hair: 'mop', hairRamp: 'hairStraw', cloak: 'ochre', garb: 'leafGreen', cape: 0.62, bundle: true, head: 1.14, walk: 1.0, run: 2.2, idles: [['look', 2], ['scan', 1.2]] },
  // a warden: a grey-green cloak over mail grey, a leaf-crested silver helm, a spear and a leaf shield
  warden: { name: 'Warden', size: 1.07, girth: 1.04, hair: 'short', hairRamp: 'hairDark', cloak: 'greyGreen', garb: 'mail', cape: 0.3, helm: true, hold: 'spear', shield: true, walk: 0.8, run: 1.8, idles: [['look', 3], ['scan', 1]] },
};

const _m4 = new THREE.Matrix4();
const _eu = new THREE.Euler();
function turn(g, rx = 0, ry = 0, rz = 0) {
  g.applyMatrix4(_m4.makeRotationFromEuler(_eu.set(rx, ry, rz, 'YXZ')));
  return g;
}
const shell = (profile, seg, zs, gap = 0, from = null, len = null) => lathe(profile, seg, zs, from ?? gap / 2, len ?? TAU - gap);
function leafCut(a, n, phase = 0) {
  const u = ((((a + phase) / TAU) * n) % 1 + 1) % 1;
  return 1 - Math.abs(u - 0.5) * 2;
}

/** the rig of one of the folk in its bind pose (feet at y 0, facing +z, its left on +x) */
export function buildFolkRig(kind, look) {
  defineFolkRamps();
  const o = look;
  const M = {
    skin: heroMat(RP('skin'), RP(o.hairRamp), { outline: 0.9, lift: 0.13, grain: 0.06 }),
    cloth: heroMat(RP(o.cloak), RP(o.garb), { outline: 0.85, doubleSide: true, grain: 0.15, lift: 0.08 }),
    gear: heroMat(RP('leather'), RP('silver'), { lift: 0.07 }),
    extra: heroMat(RP('wood'), RP('linen'), { lift: 0.08, outline: 0.9 }),
    fine: heroMat(KIT_RAMPS.ink, RP('blood'), { outline: 0, speckle: 0, grain: 0, lift: 0.05 }),
  };
  const D = ELF_DIMS;
  const R = humanoid(kind, D);
  const sx = D.shoulderX, hx = D.hipX;
  const g = o.girth ?? 1;
  /** widen a body part by the girth */
  const G = (geo) => (g === 1 ? geo : geo.scale(g, 1, 0.5 + g * 0.5));
  const hk = o.head ?? 1; // a child's bigger head
  const HEAD = (geo) => (hk === 1 ? geo : geo.translate(0, -1.16, 0).scale(hk, hk, hk).translate(0, 1.16, 0));
  const handX = -sx * 1.08;
  R.bone('cape', 'chest', 0, 1.06, -0.15);
  R.bone('held', 'handR', handX, 0.64, 0.03);
  R.bone('tip', 'held', handX, 2.26, 0.2);
  const GARB = { blend: 1 }, SILVER = { blend: 1 }, LINEN = { blend: 1 }, HAIR = { blend: 1 }, BLOOD = { blend: 1 };

  // ---- the head: a pale oval with a pointed chin, almond eyes, long pointed ears ----
  const face = warp(ellipsoid(0.1, 0.122, 0.104, 0, 1.276, 0.004, 14, 10), (v) => {
    const k = sstep(1.25, 1.165, v.y);
    v.x *= 1 - 0.38 * k;
    v.z += 0.012 * k;
  });
  R.add(HEAD(face), M.skin, 'head', { light: (x, y, z) => 0.03 * sstep(1.25, 1.33, y) - 0.04 * sstep(1.2, 1.16, y) + 0.02 * sstep(0.04, 0.1, z) });
  R.add(HEAD(ellipsoid(0.011, 0.02, 0.012, 0, 1.257, 0.106, 6, 5)), M.skin, 'head', { light: 0.05 });
  for (const sd of [1, -1]) {
    R.add(HEAD(turn(ellipsoid(0.019, 0.011, 0.008, 0, 0, 0, 8, 5), 0, sd * 0.35, sd * 0.22).translate(sd * 0.041, 1.283, 0.094)), M.fine, 'head', { tag: 'eyes' });
    R.add(HEAD(turn(cube(0.034, 0.007, 0.008, 0, 0, 0), 0, sd * 0.35, sd * 0.22).translate(sd * 0.041, 1.28, 0.096)), M.fine, 'head', { tag: 'shut' });
    R.add(HEAD(turn(ellipsoid(0.026, 0.0065, 0.008, 0, 0, 0, 7, 4), 0, sd * 0.35, sd * 0.3).translate(sd * 0.045, 1.307, 0.092)), M.skin, 'head', { ...HAIR, light: -0.04 });
    if (!o.helm || true) {
      const ear = warp(ellipsoid(0.07, 0.028, 0.011, 0, 0, 0, 9, 5), (v) => {
        const t = clamp01((v.x * sd + 0.07) / 0.14);
        v.y *= 1 - 0.78 * t;
        v.y -= 0.008 * t;
      });
      turn(ear, 0, sd * 0.42, sd * 0.62).translate(sd * 0.148, 1.31, -0.03);
      R.add(HEAD(ear), M.skin, 'head', { light: (x, y) => -0.02 + 0.05 * sstep(1.28, 1.36, y) });
    }
  }
  R.show('shut', false);
  R.add(capsule([0, 1.1, -0.005], [0, 1.19, -0.005], 0.038, 6), M.skin, 'head', { bone2: 'chest', weight: (x, y) => sstep(1.12, 1.18, y), light: -0.06 });

  // ---- hair ----
  if (!o.hood && !o.helm) {
    const capR = o.hair === 'mop' ? 1.12 : 1;
    R.add(HEAD(warp(ellipsoid(0.108 * capR, 0.075 * capR, 0.112 * capR, 0, 1.335, -0.012, 12, 8), (v) => {
      v.y -= 0.02 * sstep(0.04, 0.1, v.z) * sstep(0.0, 0.08, Math.abs(v.x));
    })), M.skin, 'head', { ...HAIR, light: (x, y) => 0.03 * sstep(1.32, 1.4, y) });
    if (o.hair === 'long') {
      // a long dark fall down the back to the waist, two locks in front of the shoulders
      const fall = warp(ellipsoid(0.112, 0.3, 0.06, 0, 1.06, -0.1, 10, 10), (v) => {
        v.z -= 0.035 * sstep(1.25, 0.9, v.y);
        v.x *= 1 - 0.25 * sstep(1.0, 0.78, v.y);
      });
      R.add(fall, M.skin, 'head', { ...HAIR, bone2: 'chest', weight: (x, y) => sstep(1.08, 1.24, y), light: (x, y) => -0.02 + 0.04 * Math.sin(x * 60) });
      for (const sd of [1, -1]) {
        const lock = [[sd * 0.075, 1.31, 0.06], [sd * 0.105, 1.21, 0.075], [sd * 0.118, 1.09, 0.1], [sd * 0.112, 0.97, 0.122], [sd * 0.104, 0.88, 0.122]];
        R.add(tubeThrough(lock, (t) => 0.036 * (1 - 0.4 * t), 6, 12), M.skin, 'head', { ...HAIR, bone2: 'chest', weight: (x, y) => sstep(1.05, 1.22, y), light: 0.02 });
      }
    } else if (o.hair === 'bun') {
      R.add(HEAD(ellipsoid(0.062, 0.06, 0.06, 0, 1.4, -0.085, 8, 6)), M.skin, 'head', { ...HAIR, light: 0.05 });
      R.add(HEAD(ellipsoid(0.105, 0.09, 0.05, 0, 1.27, -0.085, 8, 6)), M.skin, 'head', { ...HAIR, light: -0.03 });
    } else if (o.hair === 'mop') {
      // tufts sticking up and out
      for (const [tx, ty, tz, rz] of [[0.05, 1.425, 0.02, -0.5], [-0.06, 1.42, -0.01, 0.6], [0.0, 1.44, -0.05, 0.1], [0.085, 1.37, -0.06, -1.0], [-0.09, 1.365, -0.04, 1.0]]) {
        R.add(HEAD(turn(ellipsoid(0.026, 0.05, 0.026, 0, 0, 0, 5, 4), 0, 0, rz).translate(tx, ty, tz)), M.skin, 'head', { ...HAIR, light: 0.06 });
      }
      R.add(HEAD(ellipsoid(0.1, 0.07, 0.05, 0, 1.28, -0.085, 8, 6)), M.skin, 'head', { ...HAIR, light: -0.03 });
    } else {
      R.add(HEAD(ellipsoid(0.1, 0.085, 0.05, 0, 1.275, -0.08, 8, 6)), M.skin, 'head', { ...HAIR, light: -0.03 });
    }
  }
  if (o.circlet) {
    // a silver circlet with a small leaf at the brow
    R.add(turn(ring(0.108, 0.011, 0, 0, 0, Math.PI / 2, 0, 14, 4), 0.1, 0, 0).translate(0, 1.343, 0.0), M.gear, 'head', { ...SILVER, light: 0.12 });
    R.add(ellipsoid(0.016, 0.026, 0.01, 0, 1.352, 0.105, 6, 4), M.gear, 'head', { ...SILVER, light: 0.2 });
  }
  if (o.hood) {
    const hoodP = [[0.122, 1.11], [0.138, 1.16], [0.148, 1.22], [0.151, 1.29], [0.143, 1.355], [0.122, 1.405], [0.088, 1.445], [0.045, 1.47], [0.0, 1.478]];
    const hood = warp(shell(hoodP, 18, 1.02, 1.72), (v) => {
      const k = sstep(1.38, 1.478, v.y);
      v.z -= 0.13 * k * k - 0.012;
      v.y -= 0.012 * k;
    });
    R.add(hood, M.cloth, 'head', { bone2: 'chest', weight: (x, y) => sstep(1.12, 1.21, y), light: (x, y) => 0.05 * sstep(1.3, 1.45, y) });
    R.add(tubeThrough([[0, 1.46, -0.105], [0, 1.45, -0.16], [0, 1.4, -0.2]], (t) => 0.024 * (1 - 0.8 * t), 5, 6), M.cloth, 'head', { light: 0.03 });
    // a fringe of ash hair under the hood's rim
    R.add(ellipsoid(0.098, 0.03, 0.03, 0, 1.345, 0.085, 8, 4), M.skin, 'head', { ...HAIR, light: 0.04 });
  }
  if (o.helm) {
    // a silver helm like a folded leaf: a cap, a ridge down the middle running up to a tall leaf-tip crest, cheek leaves
    R.add(warp(ellipsoid(0.116, 0.1, 0.122, 0, 1.335, -0.012, 12, 8), (v) => {
      if (v.y < 1.3) v.y = 1.3 + (v.y - 1.3) * 0.3;
    }), M.gear, 'head', { ...SILVER, light: (x, y) => 0.04 + 0.1 * sstep(1.33, 1.43, y) });
    R.add(tubeThrough([[0, 1.36, 0.115], [0, 1.44, 0.06], [0, 1.5, -0.03], [0, 1.585, -0.13]], (t) => 0.03 * (1 - 0.75 * t), 5, 10).scale(0.5, 1, 1), M.gear, 'head', { ...SILVER, light: 0.2 });
    for (const sd of [1, -1]) R.add(turn(ellipsoid(0.014, 0.06, 0.04, 0, 0, 0, 5, 5), 0, 0, sd * 0.12).translate(sd * 0.108, 1.26, 0.03), M.gear, 'head', { ...SILVER, light: 0.02 });
  }

  // ---- the cloak: a mantle over the shoulders (leaf points), its back down to `cape` (the hem's height) ----
  const mant = [[0.098, 1.135], [0.148, 1.108], [0.184, 1.066], [0.205, 1.01], [0.214, 0.958]];
  R.add(G(warp(shell(mant, 20, 0.9, 0.62), (v) => {
    const a = Math.atan2(v.x, v.z);
    v.y -= 0.045 * leafCut(a, 11, 0.3) * sstep(0.99, 0.958, v.y);
  })), M.cloth, 'chest', { light: (x, y) => 0.06 * sstep(1.04, 1.12, y) + 0.1 * sstep(0.95, 0.92, y) });
  // the clasp: a silver moth (two leaf wings)
  R.add(turn(ellipsoid(0.03, 0.018, 0.01, 0, 0, 0, 8, 5), 0, 0, 0.55).translate(0.012, 1.1, 0.132 * (0.5 + g * 0.5)), M.gear, 'chest', { ...SILVER, light: 0.12 });
  R.add(turn(ellipsoid(0.03, 0.018, 0.01, 0, 0, 0, 8, 5), 0, 0, -0.55).translate(-0.012, 1.1, 0.132 * (0.5 + g * 0.5)), M.gear, 'chest', { ...SILVER, light: 0.12 });
  const hem = o.cape ?? 0.4;
  const capeP = [[0.13, 1.115], [0.168, 1.068], [0.192, 1.0], [0.2, 0.9], [0.207, 0.78], [0.217, 0.66], [0.23, 0.54], [0.242, 0.44], [0.252, 0.37], [0.262, 0.28], [0.27, 0.2]].filter(([, y]) => y >= hem - 0.001);
  const capeW = (x, y) => sstep(1.07, 0.86, y);
  R.add(G(warp(shell(capeP, 16, 0.88, 0, Math.PI - 1.8, 3.6), (v) => {
    const a = Math.atan2(v.x, v.z);
    v.y -= 0.07 * leafCut(a, 13, 0.12) * sstep(hem + 0.09, hem, v.y);
    const r = 1 + 0.03 * Math.sin(a * 8) * sstep(0.85, 0.45, v.y);
    v.x *= r;
    v.z *= r;
  })), M.cloth, 'cape', { bone2: 'chest', weight: capeW, light: (x, y) => -0.05 * sstep(hem + 0.25, hem + 0.1, y) + 0.1 * sstep(hem + 0.04, hem - 0.04, y) + 0.04 * sstep(0.95, 1.08, y) });

  // ---- the body ----
  const torso = [[0.0, 0.7], [0.1, 0.705], [0.108, 0.76], [0.112, 0.84], [0.122, 0.93], [0.13, 1.0], [0.127, 1.05], [0.104, 1.09], [0.066, 1.12], [0.04, 1.135]];
  R.add(G(lathe(torso, 14, 0.78)), M.cloth, 'chest', { ...GARB, bone2: 'hips', weight: (x, y) => sstep(0.76, 0.9, y), light: (x, y) => 0.03 * sstep(0.95, 1.06, y) });
  if (o.robe) {
    // a robe to the ground in two halves that follow the legs, a long pale fall
    const skirt = [[0.113, 0.8], [0.125, 0.7], [0.145, 0.56], [0.165, 0.4], [0.185, 0.24], [0.2, 0.1], [0.206, 0.035]];
    for (const [S, sd] of [['L', 1], ['R', -1]]) {
      const sk = warp(lathe(skirt, 10, 0.86, sd > 0 ? 0.0 : Math.PI, Math.PI), (v) => {
        const a = Math.atan2(v.x, v.z);
        const r = 1 + 0.035 * Math.sin(a * 9) * sstep(0.7, 0.2, v.y);
        v.x *= r;
        v.z *= r;
      });
      R.add(G(sk), M.cloth, 'thigh' + S, { ...GARB, bone2: 'hips', weight: (x, y) => 0.45 * sstep(0.74, 0.3, y), light: (x, y, z) => -0.06 * sstep(0.3, 0.04, y) + 0.03 * Math.sin(Math.atan2(x, z) * 9) });
    }
  } else {
    const skirt = [[0.113, 0.79], [0.12, 0.72], [0.131, 0.64], [0.143, 0.56], [0.153, 0.49], [0.157, 0.455]];
    for (const [S, sd] of [['L', 1], ['R', -1]]) {
      const sk = warp(lathe(skirt, 9, 0.86, sd > 0 ? 0.05 : Math.PI + 0.05, Math.PI - 0.1), (v) => {
        const a = Math.atan2(v.x, v.z);
        v.y -= 0.045 * leafCut(a, 10, 0.31) * sstep(0.53, 0.455, v.y);
      });
      R.add(G(sk), M.cloth, 'thigh' + S, { ...GARB, bone2: 'hips', weight: (x, y) => 0.6 * sstep(0.74, 0.5, y), light: (x, y) => -0.05 * sstep(0.56, 0.46, y) });
    }
  }
  R.add(G(ring(0.118, 0.015, 0, 0.785, 0, Math.PI / 2, 0, 16, 4).scale(1, 1, 0.82)), M.gear, 'hips', { light: -0.04 });
  R.add(cube(0.032, 0.027, 0.012, 0, 0.785, 0.104 * (0.5 + g * 0.5)), M.gear, 'hips', { ...SILVER, light: 0.08 });
  const fz = 0.5 + g * 0.5; // how far the front sits out
  if (o.apron) {
    // a linen apron from the chest to the knee (the cloth's second ramp is her linen), bandage rolls tucked in the belt
    const ap = warp(lathe([[0.136, 1.0], [0.134, 0.9], [0.128, 0.8], [0.14, 0.7], [0.155, 0.58], [0.166, 0.47]], 8, 0.84, -0.75, 1.5), () => {});
    R.add(G(ap), M.extra, 'chest', { ...LINEN, bone2: 'hips', weight: (x, y) => sstep(0.76, 0.9, y), light: (x, y) => 0.06 - 0.05 * sstep(0.6, 0.47, y) });
    for (const bx of [-0.06, 0.05]) R.add(turn(cylinder([0, -0.03, 0], [0, 0.03, 0], 0.024, 0.024, 6), 0, 0, 1.2).translate(bx, 0.805, 0.118 * fz * g), M.extra, 'hips', { ...LINEN, light: 0.14 });
    // a little blood on the apron (she has been at work)
    R.add(ellipsoid(0.035, 0.05, 0.012, 0.03 * g, 0.66, 0.128 * fz * g, 6, 4), M.fine, 'hips', { ...BLOOD, light: 0.0 });
    R.add(ellipsoid(0.02, 0.03, 0.012, -0.05 * g, 0.74, 0.118 * fz * g, 5, 4), M.fine, 'hips', { ...BLOOD, light: -0.1 });
  }
  if (o.wound) {
    // the wound in her left side: dark blood through the pale robe, a run of it down the skirt
    R.add(ellipsoid(0.055, 0.07, 0.03, 0.085, 0.84, 0.078, 8, 6), M.fine, 'chest', { ...BLOOD, bone2: 'hips', weight: () => 0.5, light: 0.02 });
    R.add(ellipsoid(0.03, 0.045, 0.03, 0.07, 0.86, 0.09, 6, 5), M.fine, 'chest', { ...BLOOD, bone2: 'hips', weight: () => 0.5, light: -0.2 });
    R.add(tubeThrough([[0.1, 0.8, 0.085], [0.118, 0.66, 0.1], [0.136, 0.5, 0.11], [0.15, 0.36, 0.118]], (t) => 0.02 * (1 - 0.5 * t), 4, 8), M.fine, 'thighL', { ...BLOOD, bone2: 'hips', weight: (x, y) => 0.45 * sstep(0.74, 0.3, y), light: 0.0 });
  }
  if (o.satchel) {
    // a leather satchel on the left hip, its strap across the chest, a sprig of herbs out of the flap
    R.add(turn(cube(0.11, 0.1, 0.06, 0, 0, 0), 0, 0.5, 0).translate(0.125 * g, 0.72, 0.06), M.gear, 'hips', { light: (x, y) => -0.02 + 0.06 * sstep(0.72, 0.77, y) });
    R.add(tubeThrough([[0.13 * g, 0.77, 0.03], [0.08 * g, 0.9, 0.12 * fz], [-0.04 * g, 1.02, 0.125 * fz], [-0.12 * g, 1.1, 0.03], [-0.1 * g, 1.1, -0.1]], 0.012, 4, 12), M.gear, 'chest', { bone2: 'hips', weight: (x, y) => sstep(0.8, 0.9, y), light: -0.03 });
    R.add(ellipsoid(0.03, 0.05, 0.02, 0.14 * g, 0.8, 0.07, 5, 4), M.cloth, 'hips', { blend: 0, light: 0.1 });
  }

  // ---- arms ----
  for (const [S, sd] of [['L', 1], ['R', -1]]) {
    const x = sd * sx;
    R.add(capsule([x, 1.062, 0], [x * 1.055, 0.87, 0.004], 0.042 * (0.6 + 0.4 * g), 7), M.cloth, 'arm' + S, GARB);
    if (o.robe) R.add(cylinder([x * 1.055, 0.87, 0.004], [x * 1.077, 0.7, 0.008], 0.042, 0.058, 8), M.cloth, 'fore' + S, { ...GARB, light: -0.03 });
    else {
      R.add(cylinder([x * 1.055, 0.855, 0.004], [x * 1.077, 0.69, 0.008], 0.043, 0.036, 8), M.gear, 'fore' + S, { light: (px, py) => 0.03 * sstep(0.75, 0.85, py) });
      R.add(ring(0.038, 0.007, x * 1.077, 0.698, 0.008, Math.PI / 2, 0, 10, 3), M.gear, 'fore' + S, { ...SILVER, light: 0.02 });
    }
    const dark = o.soot ? -0.32 : 0.02;
    R.add(ellipsoid(0.031, 0.047, 0.037, x * 1.08, 0.637, 0.012, 8, 6), M.skin, 'hand' + S, { light: dark });
    R.add(ellipsoid(0.011, 0.022, 0.012, x * 1.08 - sd * 0.024, 0.65, 0.04, 5, 4), M.skin, 'hand' + S, { light: dark + 0.02 });
    if (o.wound && sd > 0) R.add(ellipsoid(0.026, 0.03, 0.02, x * 1.08, 0.625, 0.03, 5, 4), M.fine, 'hand' + S, { ...BLOOD, light: 0.05 });
  }

  // ---- legs ----
  for (const [S, sd] of [['L', 1], ['R', -1]]) {
    const x = sd * hx;
    R.add(capsule([x, 0.66, 0], [x, 0.4, 0.004], 0.045, 7), M.gear, 'thigh' + S, { light: -0.08 });
    R.add(capsule([x, 0.385, 0.004], [x, 0.12, 0.0], 0.035, 7), M.gear, 'shin' + S, { light: -0.07 });
    R.add(cylinder([x, 0.325, 0.003], [x, 0.07, 0.006], 0.043, 0.038, 8), M.gear, 'shin' + S, { light: (px, py) => 0.02 * sstep(0.1, 0.3, py) });
    R.add(flatBottom(ellipsoid(0.04, 0.038, 0.092, x, 0.038, 0.04, 9, 6), 0.004), M.gear, 'foot' + S, { light: (px, py, pz) => 0.03 * sstep(0.0, 0.1, pz) });
  }

  // ---- what they carry ----
  const anchors = { head: [0, 1.31, 0.04], nose: [0, 1.257, 0.12], hand: [handX, 0.62, 0.03], handL: [-handX, 0.62, 0.03], seat: [0, 0.66, -0.02], tip: [handX, 2.2, 0.2], bead: [handX, 2.2, 0.2] };
  let glow = null;
  if (o.hold === 'taper') {
    // the lantern keeper's pole: pale wood taller than he is, a silver hook at the top, a taper in a little cup on it
    R.add(cylinder([handX, 0.06, 0.03], [handX, 2.2, 0.03], 0.017, 0.014, 5), M.extra, 'held', { light: (x, y) => 0.03 * Math.sin(y * 20) });
    R.add(tubeThrough([[handX, 2.18, 0.03], [handX, 2.3, 0.05], [handX, 2.33, 0.13], [handX, 2.26, 0.2], [handX, 2.2, 0.2]], 0.011, 4, 10), M.gear, 'held', { ...SILVER, light: 0.1 });
    R.add(cylinder([handX, 2.17, 0.2], [handX, 2.2, 0.2], 0.018, 0.026, 6), M.gear, 'held', { ...SILVER, light: 0.04 });
    R.add(cylinder([handX, 2.2, 0.2], [handX, 2.25, 0.2], 0.011, 0.011, 5), M.extra, 'held', { ...LINEN, light: 0.1 });
    glow = makeMaterial({ ramp: RP('flame'), grain: 0.04, mottle: 0, speckle: 0, ditherW: 0.12, sunK: 0.3, skyK: 0.2, emissive: [0.9, 1.25, 1.7], emissiveDay: 0.6, emissiveNight: 1, glow: 1.4, outline: 0, snow: 0, wet: 0, lift: 0.2, owner: kind });
    R.add(warp(ellipsoid(0.03, 0.055, 0.03, handX, 2.305, 0.2, 6, 5), (v) => {
      v.x = handX + (v.x - handX) * (1 - 0.7 * sstep(2.3, 2.36, v.y));
      v.z = 0.2 + (v.z - 0.2) * (1 - 0.7 * sstep(2.3, 2.36, v.y));
    }), glow, 'tip', { tag: 'flame' });
    anchors.tip = anchors.bead = [handX, 2.3, 0.2];
  } else if (o.hold === 'spear') {
    // a spear: a pale shaft, a long silver leaf blade, a silver butt
    R.add(cylinder([handX, 0.04, 0.03], [handX, 1.92, 0.03], 0.017, 0.015, 5), M.extra, 'held', { light: 0.0 });
    R.add(ellipsoid(0.012, 0.16, 0.036, handX, 2.07, 0.03, 5, 7), M.gear, 'held', { ...SILVER, light: (x, y) => 0.1 + 0.1 * sstep(2.0, 2.2, y) });
    R.add(cylinder([handX, 1.9, 0.03], [handX, 1.95, 0.03], 0.024, 0.02, 5), M.gear, 'held', { ...SILVER, light: 0 });
    R.add(cylinder([handX, 0.0, 0.03], [handX, 0.06, 0.03], 0.012, 0.02, 5), M.gear, 'held', { ...SILVER, light: -0.05 });
    anchors.tip = [handX, 2.2, 0.03];
  } else if (o.hold === 'bandage') {
    // a roll of bandage in her hand, an end trailing
    R.add(turn(cylinder([0, -0.045, 0], [0, 0.045, 0], 0.034, 0.034, 7), 0, 0, 1.57).translate(handX, 0.6, 0.045), M.extra, 'handR', { ...LINEN, light: 0.14 });
    R.add(tubeThrough([[handX, 0.585, 0.07], [handX + 0.01, 0.52, 0.075], [handX - 0.01, 0.45, 0.07]], 0.012, 3, 6).scale(1, 1, 1), M.extra, 'handR', { ...LINEN, light: 0.08 });
  }
  if (o.shield) {
    // a leaf shield: a pointed leaf of deep green edged in silver, a silver moth on it; held at the left, on the chest
    const leaf = warp(ellipsoid(0.2, 0.34, 0.028, 0, 0, 0, 12, 10), (v) => {
      const t = Math.abs(v.y) / 0.34;
      v.x *= 1 - 0.75 * t * t;
      v.z -= 0.06 * (v.x * v.x) / 0.04; // dished
    });
    turn(leaf, 0.08, 0.5, 0.1).translate(0.19, 0.9, 0.17);
    R.add(leaf, M.cloth, 'foreL', { bone2: 'chest', weight: () => 0.35, blend: 0, light: (x, y, z, nx, ny, nz) => (nz > 0.2 ? 0.0 : -0.1) });
    const rim = turn(warp(ring(0.2, 0.014, 0, 0, 0, 0, 0, 16, 3), (v) => {
      const t = Math.abs(v.y) / 0.2;
      v.y *= 1.7;
      v.x *= 1 - 0.55 * t * t;
      v.z -= 0.06 * (v.x * v.x) / 0.04;
    }), 0.08, 0.5, 0.1).translate(0.19, 0.9, 0.17);
    R.add(rim, M.gear, 'foreL', { ...SILVER, bone2: 'chest', weight: () => 0.35, light: 0.1 });
    for (const sd of [1, -1]) {
      const wing = turn(turn(ellipsoid(0.07, 0.04, 0.012, 0, 0, 0, 6, 4), 0, 0, sd * 0.5).translate(sd * 0.055, 0.02, 0.034), 0.08, 0.5, 0.1).translate(0.19, 0.9, 0.17);
      R.add(wing, M.gear, 'foreL', { ...SILVER, bone2: 'chest', weight: () => 0.35, light: 0.18 });
    }
  }
  if (o.bundle) {
    // a bundle of arrows hugged to the chest: six pale shafts tied with a cord, the fletchings up over his shoulder
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU, ox = Math.cos(a) * 0.022, oz = Math.sin(a) * 0.022;
      const a0 = [-0.1 + ox, 0.62, 0.17 + oz], a1 = [0.13 + ox, 1.38, 0.1 + oz];
      R.add(cylinder(a0, a1, 0.009, 0.009, 4), M.extra, 'chest', { light: 0.02 });
      R.add(turn(ellipsoid(0.016, 0.06, 0.02, 0, 0, 0, 5, 4), 0, 0, -0.29).translate(a1[0] - 0.012, a1[1] - 0.05, a1[2]), M.extra, 'chest', { ...LINEN, light: 0.16 });
      R.add(cylinder(a0, [a0[0] - 0.012, a0[1] - 0.04, a0[2]], 0.012, 0.002, 4), M.gear, 'chest', { ...SILVER, light: 0.1 });
    }
    R.add(turn(ring(0.04, 0.01, 0, 0, 0, Math.PI / 2, 0, 8, 3), 0, 0, -0.29).translate(0.0, 0.96, 0.14), M.gear, 'chest', { light: 0 });
  }
  R.build({ center: [0, 1.0, 0], radius: 1.5 });
  return { R, M, D, anchors, look: o, glow };
}

// ---- the body as a kit hero ---------------------------------------------------------------------------------------

const GAIT = { stride: 1, knee: 1, bob: 0.8, twist: 0.8, lean: 1, arms: 0.8, elbows: 1, head: 0.7, breath: 1.2, breathPeriod: 3.4, sway: 0.9, armOut: 0.08, elbow: 0.2 };

// their own gestures on top of the archer's
const FOLK_ACTIONS = {
  // down on one knee, the hands busy low in front (Bramble at a wounded elf's side)
  tend: {
    dur: 4.2, freeze: true, in: 0.5, out: 0.5,
    pose(P, B, a) {
      const w = a.w, t = a.t;
      const work = Math.sin(t * 5.2) * sstep(0.6, 1.0, t);
      P.t(B.hips, 0, -0.3 * w, 0.02 * w);
      P.r(B.hips, 0.12 * w, 0, 0);
      P.r(B.chest, 0.4 * w, 0.06 * work * w, 0);
      P.r(B.head, 0.25 * w, 0, 0);
      P.r(B.thighL, -1.5 * w, 0, 0.1 * w);
      P.r(B.shinL, 1.55 * w, 0, 0);
      P.r(B.thighR, 0.1 * w, 0, -0.08 * w);
      P.r(B.shinR, 1.7 * w, 0, 0);
      P.r(B.footR, 0.7 * w, 0, 0);
      P.r(B.armR, (-0.9 + 0.12 * work) * w, 0, 0.15 * w);
      P.r(B.foreR, (-0.6 - 0.15 * work) * w, 0, 0);
      P.r(B.armL, (-0.9 - 0.12 * work) * w, 0, -0.15 * w);
      P.r(B.foreL, (-0.6 + 0.15 * work) * w, 0, 0);
      P.r(B.cape, -0.3 * w, 0, 0);
    },
  },
  // a start of fright: a flinch back, the shoulders up, a quick look round
  flinch: {
    dur: 1.1, freeze: 0.6, in: 0.08, out: 0.4,
    pose(P, B, a) {
      const w = a.w;
      P.t(B.hips, 0, -0.04 * w, -0.03 * w);
      P.r(B.chest, -0.18 * w, 0, 0);
      P.r(B.head, -0.1 * w, 0.5 * Math.sin(a.t * 7) * w, 0);
      P.r(B.armL, -0.3 * w, 0, 0.3 * w);
      P.r(B.armR, -0.3 * w, 0, -0.3 * w);
      P.r(B.thighL, -0.2 * w, 0, 0);
      P.r(B.shinL, 0.35 * w, 0, 0);
      P.r(B.thighR, -0.12 * w, 0, 0);
      P.r(B.shinR, 0.3 * w, 0, 0);
    },
  },
  // the pole raised to a lantern (Wick)
  raise: {
    dur: 1.8, freeze: true, in: 0.35, out: 0.4,
    pose(P, B, a) {
      const w = a.w;
      P.r(B.armR, -1.3 * w, 0.1 * w, -0.1 * w);
      P.r(B.foreR, -0.3 * w, 0, 0);
      P.r(B.head, -0.3 * w, 0, 0);
      P.r(B.chest, -0.08 * w, 0, 0);
    },
  },
};

/**
 * One of the folk: a kit hero (makeHero) driven like an npc. look: a FOLK_LOOKS entry (or your own); extra is merged
 * into the makeHero spec ({ kind, pose, update, idles, actions }).
 */
export function buildFolkBody(ctx, look, extra = {}) {
  const kind = extra.kind || look.kind || 'folk';
  makeFx(ctx);
  const { R, M, anchors, glow } = buildFolkRig(kind, look);
  const B = R.index;
  const size = look.size ?? 1;
  const hold = look.hold;
  const CHAIN_HELD = ['hips', 'chest', 'armR', 'foreR', 'handR'].map((n) => B[n]);
  const capeP = new Spring(70, 8, -1.0, 0.4);
  const sit = { goal: 0, k: 0, seat: 0, sleep: 0 };
  const dr = { vx: 0, vz: 0, init: false };
  let flameOn = false;
  let hero = null;
  const upright = hold === 'taper' || hold === 'spear';
  const gait = { ...GAIT, ...(upright ? { armR: 'hold' } : {}), ...(look.wound || look.bundle || look.shield ? { armL: 'hold' } : {}), ...(look.bundle ? { armR: 'hold' } : {}), ...(extra.gait || {}) };
  const spec = {
    kind,
    label: look.name || kind,
    rig: R,
    scale: size,
    size: { height: 1.42 * size, radius: 0.2 * size * Math.sqrt(look.girth ?? 1) },
    focus: 0.82 * size,
    move: { walk: look.walk ?? 0.9, run: look.run ?? 1.8, accel: 10, turnRate: 10, maxStep: 0.45 * Math.max(0.8, size) },
    gait,
    pool: { rx: 0.36 * size, rz: 0.28 * size, strength: 0.9 },
    actions: { ...ELF_ACTIONS, ...FOLK_ACTIONS, interact: ELF_ACTIONS.reach, ...(extra.actions || {}) },
    idles: extra.idles || look.idles || [['look', 2]],
    lights: hold === 'taper' ? [{ name: 'flame', bone: 'tip', at: anchors.tip, radius: 2.8, color: '#cee7ff', intensity: 1.5, flicker: 'candle', on: false }] : [],
    update(dt, s, h) {
      sit.k += (sit.goal - sit.k) * (1 - Math.exp(-dt * (sit.goal > sit.k ? 3.2 : 4.5)));
      if (sit.goal > 0 || sit.k > 0.3) h.mover.frozen = Math.max(h.mover.frozen, 0.1);
      const vx = h.mover.vel.x, vz = h.mover.vel.z;
      if (!dr.init) {
        dr.vx = vx;
        dr.vz = vz;
        dr.init = true;
      }
      const f = h.mover.facing;
      const aF = clamp((vx - dr.vx) / dt, -30, 30) * Math.sin(f) + clamp((vz - dr.vz) / dt, -30, 30) * Math.cos(f);
      dr.vx = vx;
      dr.vz = vz;
      capeP.step(dt, -(0.2 * s.moveK + 0.45 * s.runK) * Math.min(1.4, s.speed / 1.2), s.frozen ? 0 : aF * 0.8);
      extra.update?.(dt, s, h);
    },
    pose(P, B2, s, h) {
      const m = s.moveK;
      P.r(B.cape, capeP.x, 0, 0);
      if (sit.k > 0.001) elfSit(P, B, sit.k, sit.seat);
      const busy = s.act ? s.act.w : 0; // a gesture takes the arms
      if (upright) {
        // the pole or the spear stood upright beside them, its butt near the ground
        const k = 1 - busy * (s.act?.name === 'raise' ? 0 : 0.0);
        P.r(B.armR, -0.34 * k, 0.05, -0.12);
        P.r(B.foreR, -0.62 * k, 0, 0);
        const lean = hold === 'taper' ? 0.1 : 0.03;
        setWorldTurn(P, B.held, CHAIN_HELD, lean + m * 0.05 * Math.sin(s.phase * TAU), 0, 0.03);
      }
      if (look.wound && busy < 0.5) {
        // a hand held to the wound in her left side, a little bent over it
        const k = 1 - busy * 2;
        P.r(B.armL, -0.18 * k, 0, -0.34 * k);
        P.r(B.foreL, -1.22 * k, 0, 0);
        P.r(B.chest, 0.07 * k, 0, 0.05 * k);
      }
      if (look.bundle) {
        fadeBone(P, B.armL, 0.7);
        fadeBone(P, B.armR, 0.7);
        P.r(B.armL, -0.62, 0, -0.34);
        P.r(B.armR, -0.62, 0, 0.34);
        P.r(B.foreL, -1.0, 0, 0);
        P.r(B.foreR, -1.0, 0, 0);
      }
      if (look.shield) {
        P.r(B.armL, -0.42, 0, -0.06);
        P.r(B.foreL, -1.05, 0, 0);
      }
      extra.pose?.(P, B2, s, h);
      if (R.shown('shut')) R.show('eyes', false);
    },
  };
  hero = makeHero(ctx, spec);
  hero.look = look;
  hero.materials = M;
  hero.anchors = anchors;
  if (hero.light('flame')) hero.light('flame').night = true;
  if (hold === 'taper') R.show('flame', false);
  const _wp = new THREE.Vector3();
  Object.defineProperties(hero, Object.getOwnPropertyDescriptors({
    sit(on, o = {}) {
      sit.goal = on ? 1 : 0;
      if (on) sit.seat = o.seat ?? 0;
      return !!on;
    },
    get sitting() {
      return sit.goal > 0;
    },
    get sitK() {
      return sit.k;
    },
    /** the taper's flame (Wick): lit or out */
    lit(on) {
      flameOn = !!on;
      if (hold === 'taper') R.show('flame', flameOn);
      if (hero.light('flame')) hero.setLight('flame', flameOn);
      return flameOn;
    },
    get flameOn() {
      return flameOn;
    },
    /** a named anchor in the world after the last draw: 'tip', 'bead', 'nose', 'head', 'hand', 'handL', 'seat' */
    worldPoint(name, out = _wp) {
      const a = anchors[name] || anchors.head;
      const bone = { tip: B.tip, bead: B.tip, nose: B.head, head: B.head, hand: B.handR, handL: B.handL, seat: B.hips }[name] ?? B.head;
      return R.worldPoint(bone, a[0], a[1], a[2], out);
    },
    stats() {
      const tris = R.meshes.reduce((n, mm) => n + mm.mesh.geometry.index.count / 3, 0);
      return { triangles: tris, meshes: R.meshes.length, bones: R.bones.length };
    },
  }));
  hero.glowMat = glow;
  return hero;
}
