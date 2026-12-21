import * as THREE from 'three';
import { defineRamp } from '../../engine/palette.js';
import { makeMaterial, makeVaryingMaterial } from '../../engine/material.js';
import { makeFx } from './characters-fx.js';
import { humanoid, makeHero, HERO_MAT, KIT_RAMPS, GESTURES, ellipsoid, capsule, cylinder, cube, lathe, ring, tubeThrough, flatBottom, warp, sstep, clamp, clamp01, lerp, TAU, Spring, Swing } from '../crypt/hero-kit.js';

// Tiny Wood's mouse body (docs/tinywood/DESIGN.md sections 4 and 5; docs/tinywood/heroes.md section 8): one skinned
// mouse on the Crypt's hero kit (scenes/crypt/hero-kit.js, read only), dressed by an outfit, shared by the playable
// mouse (hero-mouse.js), the Elder and the villagers (npcs*.js).
//
//   buildMouseBody(ctx, outfit, extra?) -> a kit hero (makeHero) with the mouse's own gestures, secondary motion
//       (tail, ears, the cloak's back, whiskers) and sit(on, { seat, sleep }), lit(on), worldPoint(name, out)
//   buildMouseRig(kind, outfit) -> { R, M, D, anchors, opts }   the rig alone (bind pose), for a builder that wraps it
//   MOUSE_ACTIONS                the gesture defs (talk, nod, wave, point, laugh, sit, wash, nibble, sniff, blow, pat,
//                                scratch, yawn, rest), in the kit's action format
//
// Bind space (metres, size 1): feet at y 0, facing +z, the mouse's left on +x; 1.3 m to the ear tips, the crown at
// about 1.06. Storybook proportions: a big head with a pointed muzzle and big round ears, a pear of a body, short
// legs with long pink feet, a long thin tail. `extra` is merged into the makeHero spec (actions and idles added,
// update / pose / draw run after the body's own), so the hero builds on the same body.

// ---- colours: 4 to 6 tones, dark and cool to light and warm, about lum 0.11 to 0.87 -----------------------------

export const FUR = {
  brown: ['#2e1c16', '#51321f', '#784b2b', '#9d6838', '#bd874b', '#d4a466'],
  grey: ['#29292f', '#434248', '#625f5c', '#837e76', '#a39d91', '#c0baad'],
  fawn: ['#38291e', '#5b432f', '#82623e', '#a5804e', '#c19d66', '#d9bb86'],
  russet: ['#321913', '#572b1b', '#7e4025', '#a35930', '#c17a44', '#d69960'],
  dusk: ['#221b1b', '#382d2a', '#54433b', '#715c4e', '#8e7664', '#a9907a'],
  white: ['#5a5650', '#868077', '#ada69a', '#cbc4b6', '#e0dacd', '#ece7dc'],
};
export const BELLY = {
  cream: ['#6a5646', '#987f66', '#bfa683', '#d9c39e', '#ebd9b5'],
  grey: ['#5d5852', '#8a8378', '#b2aa9b', '#d0c8b7', '#e5dece'],
};
export const CLOTH = {
  // (round 1's hero cloak, kept for anyone who wants it: on the moss it was camouflage)
  moss: ['#132b25', '#1b4134', '#255a43', '#317352', '#438d61', '#5ca572'],
  // the hero's cloak (polish 1): a warm storybook madder red, lighter on its lit folds, so he pops off every green
  madder: ['#3b1412', '#60201b', '#892f25', '#ac422d', '#c65c3c', '#dc7c55'],
  leaf: ['#29391a', '#425c20', '#5f7f28', '#7e9f33', '#9fbb48'],
  oat: ['#463c32', '#6b5d4c', '#918067', '#b2a183', '#ccbd9d', '#e0d4b6'],
  lavender: ['#2b2736', '#443c53', '#5f5571', '#7b718d', '#988fa7', '#b3abbe'],
  flour: ['#5b5752', '#87827a', '#ada89e', '#ccc7ba', '#e2ded1'],
  rose: ['#3c1e23', '#5f3138', '#844651', '#a26168', '#be8380'],
  teal: ['#132326', '#1e3639', '#2a4d4d', '#3a6563', '#527f78', '#6d978c'],
  felt: ['#191615', '#292422', '#3b3330', '#504641', '#665951'],
  mustard: ['#3c2e13', '#604d1d', '#866d28', '#a78b36', '#c2a64a', '#d7be6c'],
  rust: ['#381912', '#5c2a1a', '#823e25', '#a45532', '#bf7244'],
  sky: ['#1e2b3b', '#2f445a', '#456178', '#607e95', '#7f9bae'],
  plum: ['#2a1622', '#432435', '#5f364b', '#7b4c62', '#96677a'],
};
const FIXED = {
  pink: ['#55282f', '#844350', '#ad6168', '#cc8580', '#e2a596'],
  leather: ['#24160e', '#3c2516', '#57371f', '#74502c', '#8f683b'],
  twig: ['#281b13', '#42301f', '#62472f', '#836141', '#a07b55', '#b9956f'],
  crust: ['#45291a', '#704424', '#9a6431', '#bd8646', '#d6a868'],
  whisker: ['#4a4640', '#6b665d', '#8c867b', '#a8a194'],
  dew: ['#3b5864', '#678c96', '#9dbfc1', '#d0e5df'],
  bead: ['#4b581d', '#7b8a29', '#afbb3d', '#dce079', '#f1efad'],
  flame: ['#7a4a1c', '#b8792a', '#e8b445', '#fbe28a'],
};
for (const [n, t] of Object.entries(FIXED)) defineRamp(`tw.mouse.${n}`, t);

const defined = new Set();
/** a ramp name for a preset (or a custom list of tones, made the mouse's own) */
function rampOf(group, v, kind, table, fallback) {
  if (Array.isArray(v)) {
    const name = `tw.mouse.${kind}.${group}`;
    defineRamp(name, v);
    return name;
  }
  const key = table[v] ? v : fallback;
  const name = `tw.mouse.${group}.${key}`;
  if (!defined.has(name)) {
    defineRamp(name, table[key]);
    defined.add(name);
  }
  return name;
}

// ---- small geometry helpers ---------------------------------------------------------------------------------------

const _m4 = new THREE.Matrix4();
const _eu = new THREE.Euler();
/** turn a geometry (YXZ: yaw outermost) about the origin */
function turn(g, rx = 0, ry = 0, rz = 0) {
  g.applyMatrix4(_m4.makeRotationFromEuler(_eu.set(rx, ry, rz, 'YXZ')));
  return g;
}
const at = (g, x, y, z) => g.translate(x, y, z);
/** a lathe with an open front gap (radians, centred on +z) or a part of the round (from, len) */
function shell(profile, seg, zs, gap = 0, from = null, len = null) {
  const a0 = from ?? gap / 2;
  const al = len ?? TAU - gap;
  return lathe(profile, seg, zs, a0, al);
}

// ---- the body's proportions ----------------------------------------------------------------------------------------

/** joint heights (bind metres, size 1); girth widens the body, the arms and the hips */
function dims(girth) {
  const gx = Math.pow(girth, 0.65);
  return {
    hipY: 0.33, hipX: 0.085 * gx, chestY: 0.45, neckY: 0.69, headY: 0.88, headTop: 1.06,
    shoulderX: 0.14 * gx, shoulderY: 0.625, elbowY: 0.5, wristY: 0.395,
    kneeY: 0.185, ankleY: 0.055,
  };
}
// the tail's spine (bind metres): out behind from under the hips, down to the moss, a curl up at the tip
const TAIL = [[0, 0.22, -0.11], [0, 0.13, -0.26], [0.01, 0.075, -0.43], [0.035, 0.055, -0.61], [0.07, 0.07, -0.79], [0.1, 0.13, -0.93], [0.1, 0.23, -1.01]];
const TAIL_R = [0.036, 0.032, 0.029, 0.026, 0.023, 0.02, 0.017];
export const MOUSE = { height: 1.3, crown: 1.06, eyeY: 0.912, noseY: 0.845, TAIL };

/** what each garment wears by default (cloth = the first colour, cloth2 = the second) */
const TONE = { cloak: 0, clasp: 1, shawl: 0, patch: 1, dress: 1, skirt: 1, apron: 0, coat: 0, button: 1, smock: 0, trim: 1, scarf: 1 };

// ---- the rig ---------------------------------------------------------------------------------------------------------

/**
 * The mouse rig in the bind pose, dressed: { R, M (materials), D (dims), anchors, opts (the outfit, filled in) }.
 * Outfit: heroes.md section 8.
 */
export function buildMouseRig(kind = 'villager', outfit = {}) {
  const o = {
    fur: 'brown', belly: null, wear: [], cloth: 'moss', cloth2: 'leaf', hat: null, hatTone: 'cloth2', spectacles: false,
    hold: null, satchel: false, size: 1, girth: 1, gear2: null, tones: {}, seed: 0, whiskers: true,
    ...outfit,
  };
  o.wear = Array.isArray(o.wear) ? o.wear : o.wear ? [o.wear] : [];
  if (!o.belly) o.belly = o.fur === 'grey' || o.fur === 'white' || o.fur === 'dusk' ? 'grey' : 'cream';
  const g = o.girth;
  const D = dims(g);
  const tone = (part) => {
    const v = o.tones[part] ?? TONE[part] ?? 0;
    return v === 1 || v === 'cloth2' ? 1 : 0;
  };

  const ramps = {
    fur: rampOf('fur', o.fur, kind, FUR, 'brown'),
    belly: rampOf('belly', o.belly, kind, BELLY, 'cream'),
    cloth: rampOf('cloth', o.cloth, kind, CLOTH, 'moss'),
    cloth2: rampOf('cloth2', o.cloth2, kind + '2', CLOTH, 'leaf'),
  };
  const gear2 = o.gear2 || (o.hold === 'loaf' || o.hold === 'basket' ? 'crust' : 'twig');
  const M = {
    fur: makeVaryingMaterial({ ramp: ramps.fur, ramp2: ramps.belly, ...HERO_MAT, grain: 0.14, lift: 0.08 }),
    pink: makeVaryingMaterial({ ramp: 'tw.mouse.pink', ramp2: KIT_RAMPS.ink, ...HERO_MAT, lift: 0.07 }),
    cloth: makeVaryingMaterial({ ramp: ramps.cloth, ramp2: ramps.cloth2, ...HERO_MAT, outline: 0.85, doubleSide: true, grain: 0.16, lift: 0.07 }),
    gear: makeVaryingMaterial({ ramp: 'tw.mouse.leather', ramp2: `tw.mouse.${gear2}`, ...HERO_MAT }),
    // whiskers, a thread, spectacle lenses: never outlined (a 1 px line reads by itself)
    fine: makeVaryingMaterial({ ramp: 'tw.mouse.whisker', ramp2: 'tw.mouse.dew', ...HERO_MAT, outline: 0, speckle: 0, grain: 0, lift: 0.08 }),
  };
  const glowing = o.hold === 'staff' || o.hold === 'taper';
  if (glowing) {
    // the glow-worm bead (or the taper's flame): its own material (owner), so a hero can dim or brighten it alone
    const flame = o.hold === 'taper';
    M.glow = makeMaterial({
      ramp: flame ? 'tw.mouse.flame' : 'tw.mouse.bead', grain: 0.04, mottle: 0, speckle: 0, ditherW: 0.12, sunK: 0.3, skyK: 0.2,
      emissive: flame ? [1.7, 0.95, 0.35] : [0.95, 1.12, 0.32], emissiveDay: flame ? 0.6 : 0.42, emissiveNight: 1, glow: flame ? 1.6 : 1.5,
      outline: 0.3, snow: 0, wet: 0, lift: 0.12, owner: kind,
    });
  }

  const R = humanoid(kind, D);
  const B = (n) => R.index[n];
  const sx = D.shoulderX, hx = D.hipX;
  R.bone('snout', 'head', 0, 0.85, 0.16);
  R.bone('whisk', 'snout', 0, 0.848, 0.235);
  R.bone('earL', 'head', 0.11, 1.0, -0.03);
  R.bone('earR', 'head', -0.11, 1.0, -0.03);
  for (let i = 0; i < TAIL.length - 1; i++) R.bone('tail' + i, i ? 'tail' + (i - 1) : 'hips', ...TAIL[i]);
  R.bone('cape', 'chest', 0, 0.62, -0.17);
  // what the right hand holds (a staff, a stick, a taper), its far end, the lantern hanging from that end
  const xh = -sx * 1.1;
  R.bone('held', 'handR', xh, 0.378, 0.035);
  const tipAt = o.hold === 'staff' ? [xh, 1.515, 0.168] : o.hold === 'taper' ? [xh - 0.01, 1.84, 0.13] : o.hold === 'stick' ? [xh, 0.0, 0.09] : [xh, 0.3, 0.04];
  R.bone('tip', 'held', ...tipAt);
  R.bone('lantern', 'tip', ...tipAt);
  R.bone('item', 'chest', 0, 0.5, 0.2);
  R.bone('snack', 'handL', sx * 0.85, 0.37, 0.07);
  R.bone('satchel', 'hips', 0.17 * g, 0.42, 0.04);

  const FUR_ = { blend: 0 };
  const P = { blend: 0 };
  const INK = { blend: 1 };
  const rnd = mulberry(o.seed || hashStr(kind));

  // ---- head ----
  // the crown and cheeks: a little lighter on top, the cheeks and the jaw cream
  R.add(ellipsoid(0.19, 0.172, 0.176, 0, 0.88, -0.012, 14, 10), M.fur, 'head', {
    light: (x, y) => 0.05 * sstep(0.92, 1.04, y) - 0.03 * sstep(0.82, 0.74, y),
    blend: (x, y, z) => sstep(0.868, 0.83, y) * sstep(-0.03, 0.07, z),
  });
  // the muzzle: pointed, a brown bridge over a cream underside, the tip dipping a touch
  const muzzle = warp(ellipsoid(0.104, 0.092, 0.165, 0, 0.848, 0.115, 12, 8), (v) => {
    const k = 1 - 0.52 * sstep(0.08, 0.28, v.z);
    v.x *= k;
    v.y = 0.848 + (v.y - 0.848) * k - 0.018 * sstep(0.12, 0.28, v.z);
  });
  R.add(muzzle, M.fur, 'head', { blend: (x, y, z) => sstep(0.858, 0.83, y) + 0.6 * sstep(0.2, 0.27, z) * sstep(0.85, 0.83, y), light: (x, y, z) => 0.03 * sstep(0.84, 0.88, y) });
  R.add(ellipsoid(0.037, 0.031, 0.031, 0, 0.839, 0.276, 8, 6), M.pink, 'snout', { light: 0.06 });
  // eyes: black beads (they blink); shut lines for sleep and a laugh
  const eyeZ = o.spectacles ? 0.17 : 0.152;
  for (const sd of [1, -1]) {
    R.add(turn(ellipsoid(0.039, 0.048, 0.026, 0, 0, 0, 8, 6), 0, sd * 0.5, 0).translate(sd * 0.084, MOUSE.eyeY, eyeZ + 0.006), M.pink, 'head', { ...INK, tag: 'eyes' });
    R.add(turn(cube(0.056, 0.016, 0.014, 0, 0, 0), 0, sd * 0.5, -sd * 0.18).translate(sd * 0.084, MOUSE.eyeY - 0.006, eyeZ + 0.004), M.pink, 'head', { ...INK, tag: 'shut' });
  }
  R.show('shut', false);
  // ears: big round discs, pink inside, turned out and forward
  const tilt = 0.4 + (rnd() - 0.5) * 0.08;
  for (const [S, sd] of [['L', 1], ['R', -1]]) {
    const outer = turn(ellipsoid(0.162, 0.158, 0.034, 0, 0, 0, 12, 8), -0.1, sd * 0.45, -sd * tilt);
    R.add(outer.translate(sd * 0.168, 1.105, -0.035), M.fur, 'ear' + S, { light: (x, y) => 0.03 * sstep(1.05, 1.22, y) });
    const inner = turn(ellipsoid(0.118, 0.114, 0.02, 0, -0.012, 0.022, 10, 6), -0.1, sd * 0.45, -sd * tilt);
    R.add(inner.translate(sd * 0.168, 1.105, -0.035), M.pink, 'ear' + S, { light: (x, y) => -0.05 + 0.06 * sstep(1.0, 1.2, y) });
  }
  // whiskers: three a side, pale, about a pixel thick at play zoom (the pose thins them as you zoom in)
  if (o.whiskers) {
    for (const sd of [1, -1]) {
      for (const k of [-1, 1]) {
        const a = [sd * 0.07, 0.848 + k * 0.01, 0.236];
        const b = [sd * 0.27, 0.848 + k * 0.045 + 0.01, 0.205 - (k + 1) * 0.012];
        R.add(cylinder(a, b, 0.017, 0.013, 4), M.fine, 'whisk', { light: -0.02 });
      }
    }
  }
  if (o.spectacles) {
    // two dew drops for lenses, their eyes looking big through them, a silk bridge over the snout
    for (const sd of [1, -1]) {
      R.add(turn(ellipsoid(0.055, 0.055, 0.012, 0, 0, 0, 12, 6), -0.05, sd * 0.5, 0).translate(sd * 0.084, MOUSE.eyeY, 0.158), M.fine, 'head', { blend: 1, light: (x, y) => 0.08 * sstep(0.9, 0.95, y) });
      R.add(turn(ring(0.055, 0.009, 0, 0, 0, 0, 0, 14, 4), -0.05, sd * 0.5, 0).translate(sd * 0.084, MOUSE.eyeY, 0.159), M.gear, 'head', { blend: 1, light: -0.02 });
    }
    R.add(cylinder([-0.035, 0.93, 0.19], [0.035, 0.93, 0.19], 0.008, 0.008, 4), M.gear, 'head', { blend: 1 });
  }

  // ---- body: a pear, the belly cream ----
  const bodyProf = [[0, 0.15], [0.1, 0.165], [0.155, 0.22], [0.178, 0.3], [0.178, 0.39], [0.165, 0.48], [0.14, 0.57], [0.11, 0.645], [0.085, 0.7], [0.05, 0.735], [0, 0.75]].map(([r, y]) => [r * g, y]);
  R.add(lathe(bodyProf, 14, 0.86), M.fur, 'chest', {
    bone2: 'hips', weight: (x, y) => sstep(0.36, 0.52, y),
    blend: (x, y, z, nx, ny, nz) => sstep(0.25, 0.7, nz) * sstep(0.68, 0.6, y) * sstep(0.17, 0.24, y),
    light: (x, y) => -0.04 * sstep(0.3, 0.18, y),
  });
  // arms: short, fur to the wrist, small pink paws
  for (const [S, sd] of [['L', 1], ['R', -1]]) {
    const x = sd * sx;
    R.add(capsule([x, 0.625, 0], [x * 1.06, 0.5, 0.012], 0.044, 7), M.fur, 'arm' + S, FUR_);
    R.add(capsule([x * 1.06, 0.5, 0.012], [x * 1.09, 0.405, 0.025], 0.037, 7), M.fur, 'fore' + S, FUR_);
    R.add(ellipsoid(0.04, 0.046, 0.038, x * 1.1, 0.376, 0.03, 8, 6), M.pink, 'hand' + S, { ...P, light: 0.02 });
    // legs: round haunches, a short shin, a long pink foot
    const lx = sd * hx;
    R.add(ellipsoid(0.083 * Math.sqrt(g), 0.093, 0.1, lx, 0.252, -0.012, 10, 7), M.fur, 'thigh' + S, { ...FUR_, light: (x2, y) => -0.03 * sstep(0.22, 0.17, y) });
    R.add(capsule([lx, 0.19, 0.004], [lx, 0.07, 0.0], 0.037, 6), M.fur, 'shin' + S, FUR_);
    R.add(flatBottom(ellipsoid(0.049, 0.031, 0.106, lx + sd * 0.006, 0.032, 0.062, 9, 6), 0.003), M.pink, 'foot' + S, { ...P, light: (x2, y) => 0.03 * sstep(0.02, 0.05, y) });
  }
  // the tail: a chain of short tubes, a bone each (it sways and curls)
  for (let i = 0; i < TAIL.length - 1; i++) {
    const a = TAIL[i], b = TAIL[i + 1];
    const ra = TAIL_R[i], rb = TAIL_R[i + 1];
    R.add(tubeThrough([a, b], (t) => lerp(ra, rb, t), 5, 3), M.pink, 'tail' + i, { light: -0.04 + i * 0.008 });
  }

  // ---- garments ----
  const T = (part, extra = {}) => ({ blend: tone(part), ...extra });
  for (const w of o.wear) {
    if (w === 'cloak') addCloak();
    else if (w === 'shawl') addShawl();
    else if (w === 'dress') {
      addBodice('dress');
      addSkirt('dress');
    } else if (w === 'skirt') addSkirt('skirt');
    else if (w === 'apron') addApron();
    else if (w === 'coat') addCoat();
    else if (w === 'smock') addSmock();
    else if (w === 'scarf') addScarf();
  }

  function addCloak() {
    // the mantle round the shoulders (open a little at the throat), the long back cape that swings, the hood down
    // behind the neck, and a leaf clasp
    const mant = [[0.092, 0.718], [0.15, 0.692], [0.192, 0.646], [0.218, 0.58], [0.233, 0.52], [0.24, 0.485]].map(([r, y]) => [r * g, y]);
    const m = warp(shell(mant, 18, 0.92, 0.62), (v) => {
      const a = Math.atan2(v.x, v.z);
      v.y += 0.012 * Math.sin(a * 6) * sstep(0.55, 0.49, v.y); // a soft wave in the hem
    });
    R.add(m, M.cloth, 'chest', T('cloak', { light: (x, y) => 0.04 * sstep(0.6, 0.7, y) - 0.05 * sstep(0.53, 0.49, y) }));
    const cape = [[0.17, 0.645], [0.216, 0.56], [0.246, 0.45], [0.266, 0.34], [0.283, 0.24], [0.296, 0.155]].map(([r, y]) => [r * g, y]);
    const c = warp(shell(cape, 14, 0.95, 0, Math.PI - 1.38, 2.76), (v) => {
      const a = Math.atan2(v.x, v.z);
      const k = 1 + 0.035 * Math.sin(a * 9) * sstep(0.55, 0.2, v.y); // pleats that catch the light
      v.x *= k;
      v.z *= k;
      v.y += 0.014 * Math.sin(a * 7 + 1) * sstep(0.24, 0.16, v.y);
    });
    R.add(c, M.cloth, 'cape', T('cloak', { bone2: 'chest', weight: (x, y) => sstep(0.6, 0.44, y), light: (x, y) => -0.05 * sstep(0.3, 0.16, y) + 0.03 * sstep(0.5, 0.62, y) }));
    // the hood, down: a soft roll behind the neck and its bag down the back with a point
    R.add(ellipsoid(0.15 * g, 0.072, 0.09, 0, 0.716, -0.095, 12, 7), M.cloth, 'chest', T('cloak', { light: (x, y, z) => -0.07 * sstep(-0.04, 0.0, z) + 0.03 * sstep(0.72, 0.78, y) }));
    R.add(warp(ellipsoid(0.12 * g, 0.13, 0.055, 0, 0.6, -0.222, 10, 7), (v) => {
      v.z -= 0.03 * sstep(0.6, 0.48, v.y);
    }), M.cloth, 'chest', T('cloak', { light: -0.02 }));
    R.add(cylinder([0, 0.5, -0.255], [0, 0.42, -0.265], 0.04, 0.006, 6), M.cloth, 'cape', T('cloak', { light: -0.04 }));
    // the leaf clasp: two little leaves crossed at the throat
    R.add(turn(ellipsoid(0.052, 0.03, 0.014, 0, 0, 0, 8, 5), 0, 0, 0.5).translate(0.012, 0.68, 0.118 * Math.min(1, g)), M.cloth, 'chest', T('clasp', { light: 0.05 }));
    R.add(turn(ellipsoid(0.044, 0.026, 0.013, 0, 0, 0, 8, 5), 0, 0, -0.6).translate(-0.016, 0.672, 0.12 * Math.min(1, g)), M.cloth, 'chest', T('clasp', { light: -0.02 }));
  }

  function addShawl() {
    const prof = [[0.09, 0.718], [0.15, 0.69], [0.196, 0.64], [0.222, 0.575], [0.234, 0.53]].map(([r, y]) => [r * g, y]);
    const s = warp(shell(prof, 18, 0.92, 0.55), (v) => {
      const a = Math.atan2(v.x, v.z);
      const back = Math.pow(Math.max(0, -Math.cos(a)), 2.5);
      const hem = sstep(0.6, 0.53, v.y);
      v.y -= 0.17 * back * hem; // its point hangs down the back
      const r = 1 + 0.02 * back * hem;
      v.x *= r;
      v.z *= r;
    });
    R.add(s, M.cloth, 'chest', T('shawl', { light: (x, y) => 0.03 * sstep(0.6, 0.7, y) - 0.05 * sstep(0.48, 0.38, y) }));
    // patches (the other colour) sewn on
    const patches = [[2.2, 0.62, 0.07], [-2.5, 0.58, 0.06], [3.3, 0.52, 0.065], [-1.7, 0.66, 0.05]];
    for (const [a, y, w] of patches) {
      const r = (0.236 - (y - 0.53) * 0.6) * g + 0.008;
      const px = Math.sin(a) * r, pz = Math.cos(a) * r * 0.92;
      R.add(turn(cube(w, w * 0.9, 0.012, 0, 0, 0), -0.35, a, 0.2).translate(px, y, pz), M.cloth, 'chest', T('patch', { light: 0.02 }));
    }
    // the knot at the throat and its two tails
    R.add(ellipsoid(0.04, 0.034, 0.03, 0, 0.668, 0.128 * Math.min(1, g), 8, 6), M.cloth, 'chest', T('shawl', { light: 0.03 }));
    R.add(capsule([0.012, 0.65, 0.135], [0.03, 0.56, 0.15], 0.022, 5), M.cloth, 'chest', T('shawl', { light: -0.02 }));
    R.add(capsule([-0.012, 0.65, 0.135], [-0.026, 0.575, 0.148], 0.02, 5), M.cloth, 'chest', T('shawl', { light: 0.01 }));
  }

  function addBodice(part) {
    const prof = [[0.075, 0.71], [0.128, 0.67], [0.162, 0.6], [0.176, 0.52], [0.176, 0.45]].map(([r, y]) => [(r + 0.006) * g, y]);
    R.add(shell(prof, 14, 0.88), M.cloth, 'chest', T(part, { bone2: 'hips', weight: (x, y) => sstep(0.4, 0.5, y) }));
  }
  function addSkirt(part) {
    const prof = [[0.172, 0.5], [0.188, 0.42], [0.212, 0.32], [0.24, 0.2], [0.256, 0.09], [0.25, 0.07]].map(([r, y]) => [r * g, y]);
    const s = warp(shell(prof, 18, 0.9), (v) => {
      const a = Math.atan2(v.x, v.z);
      const k = 1 + 0.03 * Math.sin(a * 10) * sstep(0.4, 0.1, v.y);
      v.x *= k;
      v.z *= k;
    });
    R.add(s, M.cloth, 'hips', T(part, { light: (x, y) => -0.05 * sstep(0.2, 0.08, y) + 0.02 * sstep(0.4, 0.5, y) }));
  }
  function addApron() {
    const panel = [[0.182, 0.56], [0.19, 0.46], [0.218, 0.33], [0.248, 0.2], [0.262, 0.13]].map(([r, y]) => [(r + 0.014) * g, y]);
    R.add(shell(panel, 6, 0.94, 0, -0.78, 1.56), M.cloth, 'hips', T('apron', { bone2: 'chest', weight: (x, y) => 1 - sstep(0.46, 0.54, y), light: (x, y) => -0.04 * sstep(0.22, 0.13, y) }));
    const bib = [[0.15, 0.665], [0.168, 0.6], [0.18, 0.53]].map(([r, y]) => [(r + 0.012) * g, y]);
    R.add(shell(bib, 4, 0.9, 0, -0.5, 1.0), M.cloth, 'chest', T('apron', { light: 0.03 }));
    R.add(ring(0.18 * g, 0.014, 0, 0.5, 0, Math.PI / 2, 0, 16, 4).scale(1, 1, 0.9), M.cloth, 'hips', T('apron', { light: -0.03 }));
    // the bow at the back
    for (const sd of [1, -1]) R.add(turn(ellipsoid(0.05, 0.03, 0.02, 0, 0, 0, 7, 5), 0, 0, sd * 0.5).translate(sd * 0.04, 0.5, -0.172 * g), M.cloth, 'hips', T('apron'));
    // a big pocket
    R.add(turn(cube(0.11, 0.07, 0.012, 0, 0, 0), -0.18, 0, 0).translate(0.03, 0.31, 0.236 * g), M.cloth, 'hips', T('apron', { light: -0.04 }));
  }
  function addCoat() {
    const top = [[0.09, 0.725], [0.15, 0.69], [0.186, 0.625], [0.196, 0.53], [0.193, 0.45]].map(([r, y]) => [r * g, y]);
    R.add(shell(top, 16, 0.88), M.cloth, 'chest', T('coat', { bone2: 'hips', weight: (x, y) => sstep(0.42, 0.52, y), light: (x, y) => 0.03 * sstep(0.62, 0.72, y) }));
    const skirt = [[0.19, 0.47], [0.214, 0.37], [0.238, 0.27], [0.256, 0.19]].map(([r, y]) => [r * g, y]);
    R.add(shell(skirt, 16, 0.9, 0.5), M.cloth, 'hips', T('coat', { light: (x, y) => -0.05 * sstep(0.26, 0.19, y) }));
    for (const [S, sd] of [['L', 1], ['R', -1]]) {
      const x = sd * sx;
      R.add(capsule([x, 0.625, 0], [x * 1.06, 0.5, 0.012], 0.053, 7), M.cloth, 'arm' + S, T('coat'));
      R.add(capsule([x * 1.06, 0.5, 0.012], [x * 1.09, 0.42, 0.024], 0.047, 7), M.cloth, 'fore' + S, T('coat'));
      R.add(turn(ring(0.046, 0.012, 0, 0, 0, Math.PI / 2, 0, 10, 4), 0.15, 0, 0).translate(x * 1.09, 0.425, 0.024), M.cloth, 'fore' + S, T('button'));
    }
    for (const y of [0.64, 0.57, 0.5]) R.add(ellipsoid(0.017, 0.017, 0.012, 0, y, (0.172 + (0.64 - y) * 0.16) * g * 0.88 + 0.012, 6, 4), M.cloth, 'chest', T('button', { light: 0.05 }));
    R.add(ring(0.1 * g, 0.026, 0, 0.71, 0.0, Math.PI / 2 + 0.25, 0, 14, 4), M.cloth, 'chest', T('coat', { light: 0.04 }));
  }
  function addSmock() {
    const prof = [[0.085, 0.705], [0.145, 0.67], [0.182, 0.59], [0.198, 0.46], [0.222, 0.34], [0.236, 0.275]].map(([r, y]) => [r * g, y]);
    R.add(shell(prof, 16, 0.88), M.cloth, 'chest', T('smock', { bone2: 'hips', weight: (x, y) => sstep(0.36, 0.5, y), light: (x, y) => -0.04 * sstep(0.35, 0.28, y) }));
    R.add(ring(0.234 * g, 0.014, 0, 0.28, 0, Math.PI / 2, 0, 18, 4).scale(1, 1, 0.88), M.cloth, 'hips', T('trim'));
    for (const [S, sd] of [['L', 1], ['R', -1]]) R.add(capsule([sd * sx, 0.625, 0], [sd * sx * 1.05, 0.54, 0.01], 0.055, 7), M.cloth, 'arm' + S, T('smock'));
    R.add(turn(cube(0.08, 0.06, 0.012, 0, 0, 0), -0.1, 0, 0).translate(-0.05, 0.4, 0.178 * g), M.cloth, 'hips', T('trim'));
  }
  function addScarf() {
    R.add(ring(0.1 * g, 0.036, 0, 0.705, 0.012, Math.PI / 2 + 0.2, 0, 14, 5), M.cloth, 'chest', T('scarf', { light: 0.03 }));
    R.add(capsule([0.07, 0.69, 0.1], [0.1, 0.56, 0.135], 0.034, 6), M.cloth, 'chest', T('scarf', { light: -0.02 }));
    R.add(ellipsoid(0.045, 0.03, 0.02, 0.105, 0.545, 0.14, 7, 5), M.cloth, 'chest', T('scarf', { light: -0.05 }));
  }

  // ---- hats ----
  const H = o.hatTone === 'cloth' ? 0 : 1;
  if (o.hat === 'cap') {
    R.add(warp(ellipsoid(0.17, 0.085, 0.16, 0, 1.05, -0.035, 14, 8), (v) => {
      v.x += 0.03 * sstep(1.04, 1.12, v.y); // it flops over to one side
    }), M.cloth, 'head', { blend: H, light: (x, y) => 0.04 * sstep(1.05, 1.12, y) });
    R.add(cylinder([0, 0.998, -0.03], [0, 1.03, -0.03], 0.142, 0.15, 16, true), M.cloth, 'head', { blend: H, light: -0.04 });
  } else if (o.hat === 'tall') {
    R.add(turn(cylinder([0, 0, 0], [0, 0.022, 0], 0.122, 0.122, 14), -0.14, 0, 0.06).translate(0.0, 1.035, -0.02), M.cloth, 'head', { blend: H, light: -0.03 });
    R.add(turn(cylinder([0, 0.02, 0], [0, 0.22, 0], 0.074, 0.082, 12), -0.14, 0, 0.06).translate(0.0, 1.035, -0.02), M.cloth, 'head', { blend: H, light: (x, y) => 0.03 * sstep(1.1, 1.24, y) });
    R.add(turn(cylinder([0, 0.035, 0], [0, 0.07, 0], 0.08, 0.081, 12), -0.14, 0, 0.06).translate(0.0, 1.035, -0.02), M.cloth, 'head', { blend: 1 - H, light: 0.02 });
  } else if (o.hat === 'beret') {
    R.add(turn(ellipsoid(0.145, 0.045, 0.138, 0, 0, 0, 14, 6), 0, 0, 0.22).translate(0.025, 1.065, -0.02), M.cloth, 'head', { blend: H, light: (x, y) => 0.04 * sstep(1.06, 1.1, y) });
    R.add(cylinder([0.03, 1.1, -0.02], [0.034, 1.13, -0.02], 0.012, 0.008, 5), M.cloth, 'head', { blend: H });
  } else if (o.hat === 'acorn') {
    R.add(lathe([[0, 1.15], [0.05, 1.145], [0.11, 1.12], [0.14, 1.08], [0.15, 1.04], [0.145, 1.02]], 14), M.gear, 'head', { blend: 1, light: (x, y) => -0.05 + 0.05 * sstep(1.03, 1.14, y) });
    R.add(cylinder([0, 1.14, 0], [0.02, 1.2, 0.01], 0.016, 0.012, 5), M.gear, 'head', { blend: 1, light: -0.06 });
  }

  // ---- what the right hand holds ----
  const anchors = { tip: tipAt, bead: null, seat: [0, 0.16, -0.02], nose: [0, 0.839, 0.29], head: [0, 0.95, 0.05], hand: [xh, 0.376, 0.03], handL: [-xh, 0.376, 0.03] };
  if (o.hold === 'staff') {
    // a twig staff, a knot and a side stub, a hook at the top; the glow-worm bead hangs from the hook on a silk thread
    R.add(tubeThrough([[xh, 0.02, 0.075], [xh + 0.008, 0.55, 0.05], [xh - 0.006, 1.05, 0.03], [xh, 1.485, 0.022]], (t) => 0.031 - 0.006 * t, 5, 10), M.gear, 'held', { blend: 1, light: (x, y) => -0.03 + 0.04 * sstep(0.4, 1.4, y) });
    R.add(ellipsoid(0.04, 0.05, 0.04, xh, 1.02, 0.03, 7, 5), M.gear, 'held', { blend: 1, light: -0.05 });
    R.add(capsule([xh, 1.18, 0.028], [xh - 0.07, 1.27, 0.02], 0.017, 5), M.gear, 'held', { blend: 1, light: 0.02 });
    R.add(ellipsoid(0.03, 0.018, 0.012, xh - 0.085, 1.285, 0.02, 6, 4), M.cloth, 'held', { blend: 1, light: 0.05 }); // a leaf on the stub
    R.add(tubeThrough([[xh, 1.48, 0.022], [xh, 1.565, 0.06], [xh, 1.565, 0.135], [xh, 1.522, 0.168]], 0.023, 5, 10), M.gear, 'held', { blend: 1, light: 0.04 });
    const ly = tipAt[1];
    R.add(cylinder([xh, ly, tipAt[2]], [xh, ly - 0.065, tipAt[2]], 0.009, 0.009, 3), M.fine, 'lantern', { light: -0.04, tag: 'lantern' });
    R.add(lathe([[0, ly - 0.06], [0.034, ly - 0.072], [0.046, ly - 0.1], [0.04, ly - 0.112]], 10).translate(xh, 0, tipAt[2]), M.gear, 'lantern', { blend: 1, light: -0.02, tag: 'lantern' });
    R.add(ellipsoid(0.058, 0.07, 0.058, xh, ly - 0.17, tipAt[2], 10, 8), M.glow, 'lantern', { tag: 'lantern' });
    R.add(ellipsoid(0.018, 0.016, 0.018, xh, ly - 0.243, tipAt[2], 6, 4), M.gear, 'lantern', { blend: 1, light: -0.06, tag: 'lantern' });
    anchors.bead = [xh, ly - 0.17, tipAt[2]];
  } else if (o.hold === 'stick') {
    R.add(tubeThrough([[xh, 0.0, 0.09], [xh + 0.004, 0.22, 0.065], [xh, 0.41, 0.035]], 0.024, 5, 6), M.gear, 'held', { blend: 1, light: -0.02 });
    R.add(tubeThrough([[xh, 0.41, 0.035], [xh, 0.465, 0.06], [xh, 0.46, 0.115], [xh, 0.425, 0.13]], 0.022, 5, 8), M.gear, 'held', { blend: 1, light: 0.03 });
  } else if (o.hold === 'taper') {
    R.add(tubeThrough([[xh, 0.06, 0.05], [xh - 0.004, 0.9, 0.09], [xh - 0.01, 1.8, 0.128]], 0.02, 5, 10), M.gear, 'held', { blend: 1, light: (x, y) => -0.03 + 0.05 * sstep(0.2, 1.6, y) });
    R.add(cylinder([xh - 0.01, 1.79, 0.128], [xh - 0.01, 1.83, 0.13], 0.03, 0.022, 6), M.gear, 'held', { blend: 0, light: 0.02 });
    R.add(ellipsoid(0.026, 0.044, 0.026, xh - 0.01, 1.862, 0.13, 6, 5), M.glow, 'tip', { tag: 'flame' });
    anchors.bead = [xh - 0.01, 1.862, 0.13];
  } else if (o.hold === 'loaf') {
    R.add(ellipsoid(0.13, 0.085, 0.1, 0, 0.5, 0.205, 12, 8), M.gear, 'item', { blend: 1, light: (x, y) => 0.06 * sstep(0.5, 0.58, y) });
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, r = 0.03 + (i % 3) * 0.03;
      R.add(ellipsoid(0.012, 0.007, 0.018, Math.cos(a) * r, 0.582 - r * 0.25, 0.205 + Math.sin(a) * r * 0.7, 4, 3), M.fine, 'item', { light: 0.06 });
    }
  } else if (o.hold === 'basket') {
    R.add(lathe([[0, 0.25], [0.07, 0.26], [0.11, 0.3], [0.125, 0.35], [0.12, 0.37], [0.105, 0.37], [0.11, 0.35], [0.095, 0.3], [0, 0.28]], 12).translate(-xh + 0.03, 0, 0.06), M.gear, 'handL', { blend: 1, light: (x, y) => -0.05 + 0.05 * sstep(0.3, 0.37, y) });
    R.add(ring(0.1, 0.012, -xh + 0.03, 0.37, 0.06, 0, 0, 12, 4), M.gear, 'handL', { blend: 1 });
  }
  // a seed for nibbling (shown while it nibbles)
  R.add(ellipsoid(0.026, 0.038, 0.022, sx * 0.85, 0.37, 0.075, 6, 5), M.gear, 'snack', { blend: 1, light: 0.06, tag: 'snack' });
  R.show('snack', false);
  if (o.satchel) {
    const s = [0.185 * g, 0.335, 0.05];
    R.add(turn(cube(0.13, 0.11, 0.062, 0, 0, 0), 0, 0.35, 0).translate(...s), M.gear, 'satchel', { light: (x, y) => -0.03 + 0.04 * sstep(0.3, 0.38, y) });
    R.add(turn(warp(ellipsoid(0.07, 0.035, 0.036, 0, 0, 0, 8, 5), (v) => (v.y = Math.max(v.y, -0.004))), 0, 0.35, 0).translate(s[0], s[1] + 0.045, s[2] + 0.004), M.gear, 'satchel', { light: 0.04 });
    R.add(turn(cube(0.022, 0.026, 0.014, 0, 0, 0), 0, 0.35, 0).translate(s[0] + 0.012, s[1] + 0.022, s[2] + 0.035), M.gear, 'satchel', { blend: 1, light: 0.08 });
    // the strap: from the bag, up across the belly to the right shoulder and over it
    R.add(tubeThrough([[0.15 * g, 0.39, 0.07], [0.06 * g, 0.47, 0.155], [-0.06 * g, 0.56, 0.16], [-0.14 * g, 0.655, 0.09], [-0.15 * g, 0.7, -0.03], [-0.1 * g, 0.66, -0.15]], 0.017, 4, 14), M.gear, 'chest', { bone2: 'hips', weight: (x, y) => sstep(0.42, 0.5, y), light: -0.02 });
  }

  // bounds: the staff's hook and the taper's tip reach well over the ears
  const top = o.hold === 'taper' ? 1.95 : o.hold === 'staff' ? 1.62 : 1.32;
  R.build({ center: [0, top / 2, -0.1], radius: Math.max(1.1, top * 0.62) + 0.35 });
  return { R, M, D, anchors, opts: o };
}

// ---- exact turns from the pose buffer (as the Monastery's mountaineer: the kit's hang() drifts once an arm turns a lot)

const _qc = new THREE.Quaternion();
const _qw = new THREE.Quaternion();
const _qo = new THREE.Quaternion();
const _e2 = new THREE.Euler();
function chainQuat(P, chain, out) {
  out.identity();
  for (let i = 0; i < chain.length; i++) {
    const o = chain[i] * 9;
    _e2.set(P.a[o], P.a[o + 1], P.a[o + 2], 'YXZ');
    out.multiply(_qw.setFromEuler(_e2));
  }
  return out;
}
/** turn `bone` so that under its parents (root first) it ends up turned (wx, wy, wz) in the body's frame; k blends */
export function setWorldTurn(P, bone, chain, wx, wy, wz, k = 1) {
  chainQuat(P, chain, _qc).invert();
  _e2.set(wx, wy, wz, 'YXZ');
  _qc.multiply(_qw.setFromEuler(_e2));
  const o = bone * 9;
  if (k < 0.999) {
    _e2.set(P.a[o], P.a[o + 1], P.a[o + 2], 'YXZ');
    _qo.setFromEuler(_e2);
    _qc.copy(_qo.slerp(_qc, k));
  }
  _e2.setFromQuaternion(_qc, 'YXZ');
  P.a[o] = _e2.x;
  P.a[o + 1] = _e2.y;
  P.a[o + 2] = _e2.z;
}
/** scale down what was added to bone b so far by (1 - k) (to fade the base pose out under a pose of your own) */
export function fadeBone(P, b, k) {
  const o = b * 9, f = 1 - k;
  for (let i = 0; i < 9; i++) P.a[o + i] *= f;
}

// ---- poses: sitting, paws to the face ----------------------------------------------------------------------------

/** sitting, weighted k: back on the tail on the ground (seat 0), or on a seat that high over the feet */
export function sitPose(P, B, k, seat = 0, sleep = 0) {
  if (k < 0.001) return;
  const ground = seat < 0.08;
  // the hip joint comes down to the seat (the haunches under it)
  const drop = ground ? 0.215 : Math.max(0, 0.33 - (seat + 0.1));
  P.t(B.hips, 0, -drop * k, (ground ? -0.05 : -0.08) * k);
  P.r(B.hips, (ground ? -0.2 : -0.08) * k, 0, 0);
  P.r(B.chest, (ground ? 0.12 : 0.05) * k, 0, 0);
  const th = ground ? -1.75 : -1.45, sh = ground ? 1.95 : 1.35, ft = ground ? -0.15 : 0.15;
  sitLeg(P, B.thighL, B.shinL, B.footL, 1, k, th, sh, ft);
  sitLeg(P, B.thighR, B.shinR, B.footR, -1, k, th, sh, ft);
  // the cloak's back spreads out on the moss behind
  if (B.cape !== undefined) P.r(B.cape, (ground ? -0.75 : -0.3) * k, 0, 0);
  // paws resting on the knees
  P.r(B.armL, -0.55 * k, 0, -0.1 * k);
  P.r(B.armR, -0.55 * k, 0, 0.1 * k);
  P.r(B.foreL, -0.55 * k, 0, 0);
  P.r(B.foreR, -0.55 * k, 0, 0);
  // the tail curls round to the front, along the ground
  if (B.tail0 !== undefined) {
    P.r(B.tail0, 0.35 * k, 0.5 * k, 0);
    for (let i = 1; i < 6; i++) P.r(B[TAILS[i]], -0.05 * k, 0.42 * k, 0);
  }
  if (sleep > 0.001) {
    P.r(B.head, 0.42 * sleep, 0, 0.16 * sleep);
    P.r(B.chest, 0.12 * sleep, 0, 0);
    P.r(B.earL, 0.25 * sleep, 0, -0.2 * sleep);
    P.r(B.earR, 0.25 * sleep, 0, 0.2 * sleep);
  }
}

function sitLeg(P, t, s, f, sd, k, th, sh, ft) {
  fadeBone(P, t, k);
  fadeBone(P, s, k);
  fadeBone(P, f, k);
  P.r(t, th * k, sd * 0.12 * k, sd * 0.2 * k);
  P.r(s, sh * k, 0, 0);
  P.r(f, ft * k, 0, 0);
}

/** both paws up to the face (washing, nibbling), weighted w; rub 0..1 and t make them circle */
function pawsToFace(P, B, w, t, rub, inward = 0.48, lift = 2.0, bend = 0.95) {
  const r1 = Math.sin(t * 9) * rub, r2 = Math.sin(t * 9 + 2.2) * rub;
  P.r(B.armL, (-lift - 0.16 * r1) * w, 0.1 * w, (-inward - 0.08 * r2) * w);
  P.r(B.armR, (-lift - 0.16 * r2) * w, -0.1 * w, (inward + 0.08 * r1) * w);
  P.r(B.foreL, (-bend + 0.12 * r2) * w, 0, 0);
  P.r(B.foreR, (-bend + 0.12 * r1) * w, 0, 0);
}

// ---- the gestures every mouse can play (kit action defs) --------------------------------------------------------

const TAILS = ['tail0', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5'];
const RIGHT_HELD = new Set(['staff', 'stick', 'taper']);
/** the gesturing arm: the left when the right paw holds a staff, a stick or a taper (else the right); side +1 left */
function freeArm(a, s, h) {
  const B = h?.bones;
  if (!B) {
    a.data.sd = -1; // (no hero: poses fall back to plain numbers, never NaN)
    return;
  }
  const left = RIGHT_HELD.has(h.outfit?.hold);
  a.data.arm = left ? B.armL : B.armR;
  a.data.fore = left ? B.foreL : B.foreR;
  a.data.other = left ? B.armR : B.armL;
  a.data.otherFore = left ? B.foreR : B.foreL;
  a.data.sd = left ? 1 : -1;
}

export const MOUSE_ACTIONS = {
  talk: {
    // paws and head while talking (the free paw does the talking); the snout moves with the words
    dur: 2.6, freeze: 0.3, in: 0.25, out: 0.35,
    start: freeArm,
    pose(P, B, a) {
      const w = a.w, t = a.t, d = a.data;
      P.r(B.head, (0.05 + 0.07 * Math.sin(t * 5.3)) * w, 0.12 * Math.sin(t * 1.7) * w, 0.06 * Math.sin(t * 2.3) * w);
      P.r(B.snout, 0.06 * Math.max(0, Math.sin(t * 13)) * w, 0, 0);
      P.r(B.chest, 0, 0.08 * Math.sin(t * 1.3) * w, 0);
      P.r(d.arm, (-0.75 - 0.3 * Math.sin(t * 3.1)) * w, -d.sd * 0.1 * w, d.sd * 0.3 * w);
      P.r(d.fore, (-0.85 + 0.3 * Math.sin(t * 4.4)) * w, 0, 0);
      if (d.sd < 0) {
        P.r(d.other, (-0.3 - 0.12 * Math.sin(t * 2.2 + 1)) * w, 0, 0.12 * w);
        P.r(d.otherFore, -0.95 * w, 0, 0);
      }
      P.r(B.earL, -0.12 * w, 0, 0);
      P.r(B.earR, -0.12 * w, 0, 0);
    },
  },
  nod: {
    dur: 0.8, freeze: 0.4, in: 0.15, out: 0.25,
    pose(P, B, a) {
      const n = Math.sin(a.k * TAU * 1.5) * a.w;
      P.r(B.head, 0.3 * n, 0, 0);
      P.r(B.earL, 0.12 * n, 0, 0);
      P.r(B.earR, 0.12 * n, 0, 0);
    },
  },
  wave: {
    // the kit's wave, with the free paw
    dur: 1.6, freeze: 0.9, in: 0.3, out: 0.35,
    start: freeArm,
    pose(P, B, a) {
      const w = a.w, d = a.data;
      const wv = Math.sin(a.t * 11) * sstep(0.25, 0.4, a.t);
      P.r(d.arm, -0.25 * w, -d.sd * 0.2 * w, d.sd * 2.9 * w);
      P.r(d.fore, -0.25 * w, 0, wv * 0.5 * w);
      P.r(B.chest, 0, 0, -d.sd * 0.06 * w);
      P.r(B.head, -0.06 * w, d.sd * 0.15 * w, -d.sd * 0.08 * w);
      P.r(B.earL, -0.1 * w, 0, 0);
      P.r(B.earR, -0.1 * w, 0, 0);
    },
  },
  point: {
    dur: 1.8, freeze: 1.1, in: 0.25, out: 0.4,
    start(a, s, h) {
      freeArm(a, s, h);
      const p = a.data.at;
      if (p && h) h.face(p.x ?? p[0], p.z ?? p[2]);
    },
    pose(P, B, a) {
      const w = a.w, d = a.data;
      P.r(d.arm, -1.45 * w, -d.sd * 0.15 * w, d.sd * 0.2 * w);
      P.r(d.fore, -0.05 * w, 0, 0);
      P.r(B.chest, 0, d.sd * 0.14 * w, 0);
      P.r(B.head, -0.05 * w, d.sd * 0.1 * w, 0);
      P.r(B.earL, -0.15 * w, 0, 0);
      P.r(B.earR, -0.15 * w, 0, 0);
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
    pose(P, B, a, s, h) {
      const w = a.w, t = a.t;
      const b = Math.abs(Math.sin(t * 15)) * sstep(0.15, 0.3, a.t) * (1 - sstep(1.3, 1.7, a.t));
      P.r(B.head, (-0.28 + 0.1 * b) * w, 0, 0.08 * Math.sin(t * 3) * w);
      P.t(B.chest, 0, 0.012 * b * w, 0);
      P.r(B.chest, (-0.1 + 0.05 * b) * w, 0, 0);
      P.r(B.armL, -0.55 * w, 0, -0.32 * w);
      P.r(B.armR, -0.55 * w, 0, 0.32 * w);
      P.r(B.foreL, -1.35 * w, 0, 0);
      P.r(B.foreR, -1.35 * w, 0, 0);
      P.r(B.earL, 0.15 * w, 0, 0.1 * w);
      P.r(B.earR, 0.15 * w, 0, -0.1 * w);
    },
  },
  sit: {
    // sits back on its tail for a while (data.seat: a seat that high; data.sleep: nods off), then gets up
    dur: 4, freeze: true, cancelOnMove: true, in: 0.55, out: 0.6,
    pose(P, B, a) {
      sitPose(P, B, a.w, a.data.seat ?? 0, (a.data.sleep ? 1 : 0) * a.w);
    },
  },
  wash: {
    // washes its whiskers: both paws up to the cheeks, rubbing
    dur: 2.9, cancelOnMove: true, in: 0.4, out: 0.45,
    pose(P, B, a) {
      const w = a.w, rub = sstep(0.35, 0.6, a.t);
      pawsToFace(P, B, w, a.t, rub);
      P.r(B.head, (0.22 + 0.05 * Math.sin(a.t * 9)) * w, 0.06 * Math.sin(a.t * 4.5) * w, 0.08 * Math.sin(a.t * 4.5) * w);
      P.r(B.whisk, 0, 0.08 * Math.sin(a.t * 18) * rub * w, 0);
      P.r(B.earL, 0.1 * w, 0, 0);
      P.r(B.earR, 0.1 * w, 0, 0);
    },
  },
  nibble: {
    // a seed in both paws at the mouth, quick little nibbles
    dur: 3.2, cancelOnMove: true, in: 0.4, out: 0.45,
    start(a, s, h) {
      h?.rig.show('snack', true);
    },
    end(a, s, h) {
      h?.rig.show('snack', false);
    },
    pose(P, B, a) {
      const w = a.w, t = a.t;
      pawsToFace(P, B, w, t, 0, 0.56, 1.78, 1.12);
      const nib = Math.abs(Math.sin(t * 15)) * sstep(0.4, 0.6, t) * (1 - sstep(2.7, 2.9, t));
      P.r(B.head, (0.32 + 0.04 * nib) * w, 0, 0.04 * w);
      P.r(B.snout, 0.1 * nib * w, 0, 0);
      P.r(B.earL, -0.08 * w, 0, 0);
      P.r(B.earR, -0.08 * w, 0, 0);
    },
  },
  sniff: {
    // nose up, twitching, turning to catch the air; up on its toes
    dur: 2.3, cancelOnMove: true, in: 0.3, out: 0.4,
    pose(P, B, a) {
      const w = a.w, t = a.t;
      const tw = Math.sin(t * 24) * sstep(0.25, 0.4, t);
      P.r(B.head, -0.28 * w, 0.42 * Math.sin(t * 1.6) * w, 0);
      P.r(B.snout, 0.07 * tw * w, 0, 0);
      P.r(B.whisk, 0.05 * tw * w, 0, 0);
      P.t(B.hips, 0, 0.018 * w, 0);
      P.r(B.footL, 0.25 * w, 0, 0);
      P.r(B.footR, 0.25 * w, 0, 0);
      P.r(B.foreL, -0.55 * w, 0, 0);
      P.r(B.foreR, -0.55 * w, 0, 0);
      P.r(B.earL, -0.2 * w, 0, 0.05 * w);
      P.r(B.earR, -0.2 * w, 0, -0.05 * w);
    },
  },
  blow: {
    // a deep breath (chest up, head back), then leaning in with puffed cheeks and a long puff ('blow' event)
    dur: 1.8, freeze: true, in: 0.15, out: 0.35,
    start(a) {
      a.data.sent = false;
    },
    update(dt, a, s, h) {
      if (!a.data.sent && a.k > 0.48 && h) {
        a.data.sent = true;
        const p = h.worldPoint('nose', _bp);
        const dx = Math.sin(h.facing), dz = Math.cos(h.facing);
        h.fx?.puff?.(p.x + dx * 0.08, p.y - 0.02, p.z + dz * 0.08, dx, dz, 8);
        h.mover.world.emit('blow', { kind: h.kind, x: p.x, y: p.y, z: p.z, dx, dz });
      }
    },
    pose(P, B, a) {
      const w = a.w, k = a.k;
      const inh = sstep(0.05, 0.42, k) * (1 - sstep(0.45, 0.6, k));
      const out = sstep(0.42, 0.55, k) * (1 - sstep(0.85, 1, k));
      P.s(B.chest, 1 + 0.06 * inh * w, 1 + 0.05 * inh * w, 1 + 0.06 * inh * w);
      P.r(B.head, (-0.2 * inh + 0.24 * out) * w, 0, 0);
      P.r(B.chest, (-0.08 * inh + 0.22 * out) * w, 0, 0);
      P.s(B.snout, 1 + 0.14 * out * w, 1 + 0.1 * out * w, 1 - 0.05 * out * w);
      P.r(B.armL, (-0.2 * inh - 0.4 * out) * w, 0, (0.25 * inh) * w);
      P.r(B.armR, (-0.2 * inh - 0.4 * out) * w, 0, (-0.25 * inh) * w);
      P.r(B.foreL, -0.9 * w, 0, 0);
      P.r(B.foreR, -0.9 * w, 0, 0);
      P.r(B.earL, (0.2 * out - 0.1 * inh) * w, 0, 0);
      P.r(B.earR, (0.2 * out - 0.1 * inh) * w, 0, 0);
    },
  },
  pat: {
    dur: 1.35, freeze: 0.95, in: 0.2, out: 0.3,
    start: freeArm,
    pose(P, B, a) {
      const w = a.w, d = a.data;
      const p = Math.max(0, Math.sin((a.t - 0.3) * 11)) * sstep(0.3, 0.4, a.t) * (1 - sstep(0.95, 1.05, a.t));
      P.r(d.arm, (-1.15 + 0.22 * p) * w, -d.sd * 0.1 * w, d.sd * 0.08 * w);
      P.r(d.fore, (-0.45 - 0.15 * p) * w, 0, 0);
      P.r(B.chest, 0.2 * w, d.sd * 0.08 * w, 0);
      P.r(B.head, 0.16 * w, 0, 0);
    },
  },
  reach: {
    // the kit's reach, with the free paw
    dur: 0.8, freeze: 0.45, in: 0.2, out: 0.3,
    start: freeArm,
    pose(P, B, a) {
      const w = a.w, d = a.data;
      P.r(d.arm, -1.3 * w, 0, d.sd * 0.1 * w);
      P.r(d.fore, -0.3 * w, 0, 0);
      P.r(B.chest, 0.14 * w, d.sd * 0.08 * w, 0);
      P.r(B.head, 0.12 * w, 0, 0);
    },
  },
  scratch: {
    // a paw up behind an ear, scratching
    dur: 1.9, cancelOnMove: true, in: 0.3, out: 0.4,
    pose(P, B, a) {
      const w = a.w, sc = Math.sin(a.t * 26) * sstep(0.3, 0.45, a.t) * (1 - sstep(1.4, 1.55, a.t));
      P.r(B.armL, -2.45 * w, 0, 0.75 * w);
      P.r(B.foreL, (-1.5 + 0.18 * sc) * w, 0, 0);
      P.r(B.head, 0.08 * w, 0.15 * w, 0.28 * w);
      P.r(B.earL, 0.15 * sc * w, 0, 0.1 * w);
    },
  },
  yawn: {
    dur: 2.3, cancelOnMove: true, in: 0.45, out: 0.5,
    start(a) {
      a.data.shut = false;
    },
    update(dt, a, s, h) {
      const on = a.k > 0.3 && a.k < 0.75;
      if (h && on !== a.data.shut) {
        a.data.shut = on;
        h.rig.show('shut', on);
      }
    },
    end(a, s, h) {
      h?.rig.show('shut', false);
    },
    pose(P, B, a) {
      const w = a.w, k = sstep(0.15, 0.5, a.k) * (1 - sstep(0.7, 0.95, a.k));
      P.r(B.head, -0.35 * k * w, 0, 0);
      P.s(B.snout, 1 + 0.06 * k * w, 1 + 0.14 * k * w, 1);
      P.r(B.armL, -2.5 * k * w, 0, 0.35 * k * w);
      P.r(B.armR, -2.5 * k * w, 0, -0.35 * k * w);
      P.r(B.foreL, -0.3 * k * w, 0, 0);
      P.r(B.foreR, -0.3 * k * w, 0, 0);
      P.r(B.chest, -0.12 * k * w, 0, 0);
      P.t(B.hips, 0, 0.015 * k * w, 0);
    },
  },
  // the hero's idle "sits back on his tail", a little longer than the plain sit
  rest: null,
  bow: GESTURES.bow,
  shrug: GESTURES.shrug,
  stretch: GESTURES.stretch,
};
MOUSE_ACTIONS.rest = { ...MOUSE_ACTIONS.sit, dur: 5.5, freeze: false };
const _bp = new THREE.Vector3();

// ---- the body as a kit hero ------------------------------------------------------------------------------------

/** the gait every mouse walks with (kit walkPose options): a quick scurry with paws held up */
export const MOUSE_GAIT = {
  stride: 1.15, knee: 1.15, bob: 0.85, twist: 0.6, lean: 1.3, arms: 0.75, elbows: 1.1, head: 0.6,
  breath: 1.4, breathPeriod: 2.4, sway: 0.8, armOut: 0.1, elbow: 0.55,
  cycle: 0.58, runCycle: 0.98,
};
const DEFAULT_IDLES = [['look', 2], ['wash', 1.2], ['sniff', 1.2], ['nibble', 0.7], ['scratch', 0.6]];

/**
 * A dressed, animated mouse: a kit hero (makeHero) with the mouse's gestures, secondary motion and a held sit.
 * extra (optional) is merged into the makeHero spec: { actions, idles, lights, move, gait, update, pose, draw,
 * onKey, onInput, pick, onStep, onActive, size, focus, pool, label }.
 */
export function buildMouseBody(ctx, outfit = {}, extra = {}) {
  const kind = outfit.kind || extra.kind || 'villager';
  // the wood's hero effects (moss flecks, soil dust, spores) before the kit makes its crypt dust: the villagers are
  // built by npcs, before the characters module installs them
  makeFx(ctx);
  const { R, M, D, anchors, opts } = buildMouseRig(kind, outfit);
  const B = R.index;
  const size = opts.size;
  const hold = opts.hold;
  const CHAIN_HELD = ['hips', 'chest', 'armR', 'foreR', 'handR'].map((n) => B[n]);
  const CHAIN_TIP = [...CHAIN_HELD, B.held, B.tip];
  const rnd = mulberry((opts.seed || hashStr(kind)) + 7);

  // secondary motion
  const tailYaw = new Spring(60, 7, -0.9, 0.9);
  const tailLift = new Spring(80, 9, -0.6, 0.6);
  const earP = new Spring(260, 9, -0.5, 0.5);
  const capeP = new Spring(70, 8, -1.0, 0.4);
  const lampX = new Swing(0.12, 2.2, 0.8);
  const lampZ = new Swing(0.12, 2.2, 0.8);
  const twitch = { t: 2 + rnd() * 3, side: 1, k: 0 };
  const phase = rnd() * TAU;
  const sit = { goal: 0, k: 0, seat: 0, sleep: 0, sleepGoal: 0, shutNow: false };
  let flameOn = false;
  let hero = null;
  const dr = { vx: 0, vz: 0, init: false };

  const gait = { ...MOUSE_GAIT, ...(hold && hold !== 'basket' ? { armR: 'hold' } : {}), ...(hold === 'loaf' ? { armL: 'hold' } : {}), ...(extra.gait || {}) };
  const height = MOUSE.crown * size;
  const spec = {
    kind,
    label: extra.label || outfit.label || kind.charAt(0).toUpperCase() + kind.slice(1),
    rig: R,
    scale: size,
    size: { height, radius: 0.22 * size * Math.sqrt(opts.girth), ...(extra.size || {}) },
    focus: extra.focus ?? 0.62 * size,
    move: { walk: opts.walk ?? 1.0, run: opts.run ?? 2.0, accel: 11, turnRate: 12, maxStep: 0.42 * Math.max(0.8, size), ...(extra.move || {}) },
    gait,
    pool: extra.pool || { rx: 0.4 * size * Math.sqrt(opts.girth), rz: 0.32 * size * Math.sqrt(opts.girth), strength: 0.9 },
    actions: { ...MOUSE_ACTIONS, interact: MOUSE_ACTIONS.reach, ...(extra.actions || {}) },
    idles: extra.idles || opts.idles || DEFAULT_IDLES,
    // a light's `at` may name an anchor ('bead': the lantern's glow-worm, the taper's flame)
    lights: (extra.lights || (hold === 'taper' ? [{ name: 'flame', bone: 'tip', at: 'bead', radius: 2.2, color: '#ffc061', intensity: 1.6, flicker: 'candle', on: false }] : [])).map((d) => ({ ...d, at: typeof d.at === 'string' ? anchors[d.at] || [0, 0, 0] : d.at })),
    onKey: extra.onKey,
    onInput: extra.onInput,
    pick: extra.pick,
    onStep: extra.onStep,
    onActive: extra.onActive,
    lightIt: extra.lightIt,
    update(dt, s, h) {
      // a held sit keeps it still; moving gets it up (the hero), a scripted mouse calls sit(false)
      sit.k += (sit.goal - sit.k) * (1 - Math.exp(-dt * (sit.goal > sit.k ? 3.2 : 4.5)));
      sit.sleep += (sit.sleepGoal * sit.goal - sit.sleep) * (1 - Math.exp(-dt * 1.4));
      if (sit.goal > 0 || sit.k > 0.3) h.mover.frozen = Math.max(h.mover.frozen, 0.1);
      if (sit.sleep > 0.5 !== !!sit.shutNow) {
        sit.shutNow = sit.sleep > 0.5;
        R.show('shut', sit.shutNow);
      }
      // drives: speeding up, turning, the walk's bounce
      const vx = h.mover.vel.x, vz = h.mover.vel.z;
      if (!dr.init) {
        dr.vx = vx;
        dr.vz = vz;
        dr.init = true;
      }
      const f = h.mover.facing, sf = Math.sin(f), cf = Math.cos(f);
      const ax = clamp((vx - dr.vx) / dt, -30, 30), az = clamp((vz - dr.vz) / dt, -30, 30);
      dr.vx = vx;
      dr.vz = vz;
      const aF = ax * sf + az * cf;
      const aL = ax * cf - az * sf + h.mover.speed * (h.mover.turnVel || 0);
      const posed = !!s.frozen;
      tailYaw.step(dt, clamp(-(s.turn || 0) * 0.12, -0.6, 0.6), posed ? 0 : aL * 0.4);
      tailLift.step(dt, -0.22 * s.moveK - 0.2 * s.runK, posed ? 0 : -aF * 0.25);
      earP.step(dt, 0.1 * s.runK, posed ? 0 : -s.bobA * 0.012 - aF * 0.5);
      capeP.step(dt, -(0.22 * s.moveK + 0.5 * s.runK) * Math.min(1.4, s.speed / 1.2), posed ? 0 : aF * 0.8);
      lampX.step(dt, posed ? 0 : (aF / 0.12) * 0.5 + s.bobA * 0.04);
      lampZ.step(dt, posed ? 0 : (-aL / 0.12) * 0.5);
      // an ear twitch now and then
      twitch.t -= dt;
      if (twitch.t <= 0) {
        twitch.t = 2.5 + rnd() * 5;
        twitch.side = rnd() < 0.5 ? 1 : -1;
        twitch.k = 1;
      }
      twitch.k = Math.max(0, twitch.k - dt * 5);
      extra.update?.(dt, s, h);
    },
    pose(P, B2, s, h) {
      const t = s.time + phase;
      // paws held up a little in front (the mouse stance), less while walking
      // the tail: lifted off the moss as it walks, a slow sway, swinging out of turns
      const m = s.moveK;
      for (let i = 0; i < 6; i++) {
        const b = B[TAILS[i]];
        const sway = (0.07 + 0.03 * i) * Math.sin(t * 1.5 - i * 0.75) * (1 - 0.5 * m) + (0.08 + 0.05 * i) * Math.sin(s.phase * TAU * 2 - i * 0.9) * m * 0.6;
        const lift = i === 0 ? tailLift.x : i < 3 ? -tailLift.x * 0.35 : 0.04 * m;
        P.r(b, lift, sway + tailYaw.x * (0.5 + i * 0.2), 0);
      }
      // ears: the bounce, a twitch
      const tw = Math.sin(twitch.k * Math.PI) * 0.35;
      P.r(B.earL, earP.x, 0, twitch.side > 0 ? tw : 0);
      P.r(B.earR, earP.x, 0, twitch.side < 0 ? -tw : 0);
      // whiskers: about a pixel thick at any zoom (thinner as you zoom in), a little twitch
      const zk = clamp(30 / Math.max(6, ctx.rig.ppu || 15), 0.33, 2.2);
      P.s(B.whisk, 1, zk, zk);
      P.r(B.whisk, 0.04 * Math.sin(t * 7.3) * Math.max(0, Math.sin(t * 0.9)), 0, 0);
      // the cloak's back streams out behind
      P.r(B.cape, capeP.x, 0, 0);
      // a held sit
      if (sit.k > 0.001) sitPose(P, B, sit.k, sit.seat, sit.sleep);
      // what the hand holds
      if (hold === 'staff') {
        P.r(B.armR, -0.22, 0.05, -0.22);
        P.r(B.foreR, -0.7, 0, 0);
        const tilt = m * (0.04 + 0.1 * Math.sin(s.phase * TAU + 0.4));
        setWorldTurn(P, B.held, CHAIN_HELD, tilt + 0.02, 0, 0.03);
      } else if (hold === 'stick') {
        P.r(B.armR, -0.32, 0.05, -0.18);
        P.r(B.foreR, -0.45, 0, 0);
        const tilt = m * (0.1 + 0.16 * Math.sin(s.phase * TAU + 0.6));
        setWorldTurn(P, B.held, CHAIN_HELD, tilt - 0.05, 0, 0.05);
      } else if (hold === 'taper') {
        P.r(B.armR, -0.42, 0.05, -0.15);
        P.r(B.foreR, -0.6, 0, 0);
        setWorldTurn(P, B.held, CHAIN_HELD, 0.3 + m * 0.05 * Math.sin(s.phase * TAU), 0, 0.04);
      } else if (hold === 'loaf') {
        fadeBone(P, B.armL, 0.7);
        fadeBone(P, B.armR, 0.7);
        P.r(B.armL, -0.7, 0, -0.32);
        P.r(B.armR, -0.7, 0, 0.32);
        P.r(B.foreL, -0.95, 0, 0);
        P.r(B.foreR, -0.95, 0, 0);
      }
      extra.pose?.(P, B2, s, h);
      // the lantern hangs straight down from the hook, swinging (last: after every arm and staff turn)
      if (hold === 'staff') setWorldTurn(P, B.lantern, CHAIN_TIP, lampX.a, 0, lampZ.a);
      // shut eyes (asleep, a laugh, a yawn) hide the open ones (the kit shows them every frame for its blink)
      if (R.shown('shut')) R.show('eyes', false);
    },
    draw: extra.draw,
  };
  hero = makeHero(ctx, spec);
  hero.outfit = opts;
  hero.materials = M;
  hero.anchors = anchors;
  hero.dims = D;
  if (hero.light('flame')) hero.light('flame').night = true;
  if (hold === 'taper') R.show('flame', false);
  const _wp = new THREE.Vector3();
  Object.defineProperties(hero, Object.getOwnPropertyDescriptors({
    /** sit down and stay (seat: its height over the feet, 0 = on the ground; sleep: nod off), or get up */
    sit(on, o = {}) {
      sit.goal = on ? 1 : 0;
      if (on) {
        sit.seat = o.seat ?? 0;
        sit.sleepGoal = o.sleep ? 1 : 0;
      }
      return !!on;
    },
    get sitting() {
      return sit.goal > 0;
    },
    get sitK() {
      return sit.k;
    },
    /** the taper's flame (the lamplighter): lit or out */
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
      const bone = { tip: B.tip, bead: hold === 'taper' ? B.tip : B.lantern, nose: B.snout, head: B.head, hand: B.handR, handL: B.handL, seat: B.hips }[name] ?? B.head;
      return R.worldPoint(bone, a[0], a[1], a[2], out);
    },
    /** the lantern's two swings (the hero drives them harder when it raises the staff) */
    lampSwing: { x: lampX, z: lampZ },
    capeSpring: capeP,
    tailSprings: { yaw: tailYaw, lift: tailLift },
    stats() {
      const tris = R.meshes.reduce((n, m) => n + m.mesh.geometry.index.count / 3, 0);
      return { triangles: tris, meshes: R.meshes.length, bones: R.bones.length };
    },
  }));
  return hero;
}

// ---- seeded variation -----------------------------------------------------------------------------------------------

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function mulberry(a) {
  a >>>= 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

