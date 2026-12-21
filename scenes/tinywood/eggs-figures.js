import * as THREE from 'three';
import { ellipsoid, cylinder, capsule, tubeThrough, cube } from '../crypt/hero-kit.js';
import { tint, mergeColored, meshOf, darkEggMats, clamp, smoothstep } from './eggs-kit.js';

// The thirteen eggs' models (the dark rework, Dec 7; docs/tinywood/eggs.md). Plain parts merged into one geometry per
// material, per-vertex tone and blend as the world's varying materials take them. Our own designs: a brass alarm bell
// on a frame, the ghost wardens (three poses), the hanged sneak (a puppet: head, body, arms, legs, the web wrap), a
// crowned skull, a fallen warden with a white arrow, an orc knife in a twist of cloth, a quiver of white arrows, a
// berry on a leaf cap, a hunter's eye.

const TAU = Math.PI * 2;
const E = (rx, ry, rz, x, y, z, ws = 9, hs = 7) => ellipsoid(rx, ry, rz, x, y, z, ws, hs);

/** the bell's profile (radius, height) from the crown down to the lip, in metres for a 1 m bell */
const BELL = [
  [0.0, 0.0], [0.12, -0.012], [0.205, -0.043], [0.26, -0.09], [0.288, -0.148], [0.295, -0.214], [0.288, -0.31], [0.281, -0.43],
  [0.295, -0.56], [0.329, -0.69], [0.386, -0.81], [0.457, -0.912], [0.51, -0.97], [0.529, -1.0], [0.519, -1.02],
  [0.476, -1.02], [0.438, -0.976], [0.376, -0.886], [0.314, -0.767], [0.262, -0.595], [0.243, -0.357], [0.214, -0.179], [0.0, -0.131],
];

/**
 * the watch's alarm bell: a brass bell (h metres) hung from a crossbar on two dark posts (the frame `w` wide, `top`
 * high). Returns { group, swing (the bell's pivot under the bar), clapper, mouth (local point) }
 */
export function bellFrame(h = 0.62, w = 1.5, top = 2.2) {
  const M = darkEggMats();
  const group = new THREE.Group();
  group.name = 'eggs:call:bell';
  // the frame: two posts, a crossbar, two braces (old dark wood, the iron's ramp worn to rust)
  const wood = [];
  for (const sx of [-1, 1]) {
    wood.push(tint(cylinder([sx * w * 0.5, 0, 0], [sx * w * 0.5, top + 0.12, 0], 0.07, 0.06, 6), -0.04, 0.35));
    wood.push(tint(cylinder([sx * w * 0.5, 0.05, 0], [sx * w * 0.5 + sx * 0.35, 0, 0.18], 0.04, 0.04, 5), -0.08, 0.5));
    wood.push(tint(cylinder([sx * w * 0.5, top - 0.5, 0], [sx * w * 0.2, top, 0], 0.03, 0.03, 5), -0.06, 0.4));
  }
  wood.push(tint(cylinder([-w * 0.58, top, 0], [w * 0.58, top, 0], 0.06, 0.06, 6), 0, 0.3));
  group.add(meshOf(mergeColored(wood), M.iron, 'eggs:call:frame'));
  // the bell itself, hung by its loop under the crossbar
  const swing = new THREE.Group();
  swing.position.y = top - 0.06;
  group.add(swing);
  const pts = BELL.slice().reverse().map(([r, y]) => new THREE.Vector2(r * h, y * h - 0.09));
  const parts = [
    tint(new THREE.LatheGeometry(pts, 22), (x, y, z) => 0.04 * Math.sin(y * 30) + (y < -0.95 * h ? 0.08 : 0), 0),
    tint(new THREE.CylinderGeometry(0.31 * h, 0.31 * h, 0.05 * h, 22, 1, true).translate(0, -0.33 * h - 0.09, 0), 0.06, 0),
    tint(new THREE.CylinderGeometry(0.42 * h, 0.42 * h, 0.05 * h, 22, 1, true).translate(0, -0.85 * h - 0.09, 0), 0.06, 0),
    tint(new THREE.TorusGeometry(0.06, 0.02, 6, 12), 0.04, 0),
  ];
  // a bloom of verdigris on the shoulder
  parts[0] = tint(parts[0], (x, y, z) => 0.04 * Math.sin(y * 30));
  const pc = parts[0].attributes.color, pp = parts[0].attributes.position;
  for (let i = 0; i < pc.count; i++) {
    const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i);
    const bloom = Math.sin(x * 9 + z * 7) * Math.sin(y * 13 - x * 4);
    pc.setY(i, bloom > 0.45 && y > -0.6 * h ? 0.7 : 0);
  }
  swing.add(meshOf(mergeColored(parts), M.brass, 'eggs:call:brass'));
  const clapper = new THREE.Group();
  clapper.position.y = -0.14;
  swing.add(clapper);
  clapper.add(meshOf(mergeColored([tint(cylinder([0, 0, 0], [0, -0.72 * h, 0], 0.014, 0.014, 5), -0.05, 0.3), tint(E(0.05, 0.05, 0.05, 0, -0.76 * h, 0, 7, 5), 0.05, 0.3)]), M.iron, 'eggs:call:clapper'));
  return { group, swing, clapper, mouthY: top - 0.06 - 0.95 * h };
}

// ---- the ghost wardens ----------------------------------------------------------------------------------------------
/** one ghost archer in a pose: 'stand' (bow at her side), 'salute' (right hand at the brow), 'loose' (drawn up at the sky) */
export function ghostGeo(pose) {
  const p = [];
  const L = (g, l = 0, b = 0) => p.push(tint(g, l, b));
  // legs, a long cloak from the shoulders, the body, the head under a hood with the ears out
  L(cylinder([-0.07, 0.72, 0], [-0.08, 0.02, 0.02], 0.06, 0.045, 5), -0.06, 1);
  L(cylinder([0.07, 0.72, 0], [0.08, 0.02, -0.02], 0.06, 0.045, 5), -0.06, 1);
  L(cylinder([0, 1.14, -0.02], [0, 0.32, -0.05], 0.16, 0.3, 9, true), 0.02, 0);
  L(E(0.15, 0.22, 0.1, 0, 0.98, 0), 0.06, 0);
  L(E(0.085, 0.105, 0.09, 0, 1.3, 0.01), 0.18, 0);
  L(E(0.105, 0.12, 0.11, 0, 1.33, -0.02), -0.02, 1);
  for (const s of [-1, 1]) L(cylinder([s * 0.07, 1.3, 0.0], [s * 0.17, 1.37, -0.03], 0.02, 0.003, 4), 0.14, 0);
  // the arms and the bow by pose (shoulders at y 1.12, x +-0.17)
  const arm = (a, b, c) => {
    L(capsule(a, b, 0.04, 5, 1), 0.02, 0);
    L(capsule(b, c, 0.035, 5, 1), 0.06, 0);
  };
  const bow = (grip, up, n = 1.25) => {
    // a long bow through the grip along `up` (a unit vector), bent back a little
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8 - 0.5;
      const bend = (0.25 - t * t) * 0.32;
      pts.push([grip[0] + up[0] * t * n - up[2] * bend * 0, grip[1] + up[1] * t * n, grip[2] + up[2] * t * n - bend]);
    }
    L(tubeThrough(pts, 0.016, 4, 14), 0.1, 0);
    L(cylinder(pts[0], pts[8], 0.004, 0.004, 3), 0.2, 0);
  };
  if (pose === 'stand') {
    arm([-0.18, 1.12, 0], [-0.22, 0.86, 0.03], [-0.21, 0.62, 0.06]);
    arm([0.18, 1.12, 0], [0.22, 0.86, 0], [0.2, 0.62, 0.02]);
    bow([-0.21, 0.66, 0.08], [0.0, 1, 0.12]);
  } else if (pose === 'salute') {
    arm([-0.18, 1.12, 0], [-0.22, 0.86, 0.03], [-0.21, 0.62, 0.06]);
    arm([0.18, 1.12, 0], [0.24, 1.2, 0.2], [0.05, 1.36, 0.1]);
    bow([-0.21, 0.66, 0.08], [0.0, 1, 0.12]);
  } else {
    // drawn up at the sky: the bow arm out and up, the right hand back at the cheek
    arm([-0.18, 1.12, 0], [-0.2, 1.36, 0.2], [-0.2, 1.62, 0.38]);
    arm([0.18, 1.12, 0], [0.12, 1.22, 0.06], [0.02, 1.36, 0.06]);
    bow([-0.2, 1.64, 0.4], [0.0, 0.48, -0.88]);
  }
  return mergeColored(p);
}

// ---- the hanged sneak -----------------------------------------------------------------------------------------------
/**
 * the orc the spiders strung up alive: a puppet of parts with pivots. Local origin at his neck; 1.25 m tall.
 * Returns { root, head, body, wrap, armL, armR, legL, legR, shinL, shinR }
 */
export function sneakPuppet() {
  const M = darkEggMats();
  const root = new THREE.Group();
  root.name = 'eggs:sneak';
  // the head: heavy jaw, two short tusks, ragged pointed ears, a black iron cap
  const head = new THREE.Group();
  head.position.y = 0.02;
  root.add(head);
  {
    const s = [];
    s.push(tint(E(0.1, 0.11, 0.105, 0, 0.12, 0.0), (x, y) => 0.05 * (y - 0.1) * 6, 0));
    s.push(tint(cube(0.15, 0.07, 0.11, 0, 0.04, 0.05), -0.02, 0));
    for (const sx of [-1, 1]) {
      s.push(tint(cylinder([sx * 0.04, 0.06, 0.1], [sx * 0.05, 0.12, 0.12], 0.014, 0.003, 4), 0.2, 0));
      s.push(tint(cylinder([sx * 0.09, 0.14, -0.01], [sx * 0.21, 0.2, -0.05], 0.035, 0.004, 4), 0.04, 0));
    }
    // the cap and a spiked shoulder piece showing over the wrap
    s.push(tint(E(0.112, 0.07, 0.112, 0, 0.17, -0.005, 9, 5).translate(0, 0.02, 0), -0.02, 1));
    head.add(meshOf(mergeColored(s.slice(0, 5)), M.orc, 'eggs:sneak:head'));
    head.add(meshOf(mergeColored([s[5]]), M.iron, 'eggs:sneak:cap'));
    head.add(meshOf(mergeColored([tint(E(0.016, 0.012, 0.01, -0.04, 0.13, 0.095, 5, 4), 0.3, 0), tint(E(0.016, 0.012, 0.01, 0.04, 0.13, 0.095, 5, 4), 0.3, 0)]), M.crown, 'eggs:sneak:eyes'));
  }
  // the body under the wrap: a hunched torso in black hide, arms, legs
  const body = new THREE.Group();
  root.add(body);
  body.add(meshOf(mergeColored([tint(E(0.15, 0.24, 0.12, 0, -0.22, 0.01), -0.02, 1), tint(cylinder([0, -0.4, 0], [0, -0.58, 0.01], 0.14, 0.16, 7), -0.06, 1)]), M.orc, 'eggs:sneak:torso'));
  const limb = (x, y, a, b, r, name, blend = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    g.add(meshOf(mergeColored([tint(capsule([0, 0, 0], [0, -a, 0], r, 5, 1), 0, blend)]), M.orc, `eggs:sneak:${name}`));
    body.add(g);
    if (b) {
      const lower = new THREE.Group();
      lower.position.y = -a;
      lower.add(meshOf(mergeColored([tint(capsule([0, 0, 0], [0, -b, 0], r * 0.85, 5, 1), 0.02, blend), tint(cube(r * 2.2, r * 1.2, r * 3.4, 0, -b - r * 0.2, r * 0.8), -0.1, 1)]), M.orc, `eggs:sneak:${name}2`));
      g.add(lower);
      g.lower = lower;
    }
    return g;
  };
  const armL = limb(-0.17, -0.06, 0.24, 0.22, 0.045, 'armL');
  const armR = limb(0.17, -0.06, 0.24, 0.22, 0.045, 'armR');
  const legL = limb(-0.08, -0.56, 0.3, 0.3, 0.055, 'legL');
  const legR = limb(0.08, -0.56, 0.3, 0.3, 0.055, 'legR');
  // the wrap: silk wound round and round from the neck to the shins, a smear of blood at the throat
  const wrap = (() => {
    const pts = [];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      const y = -0.03 - t * 1.08;
      const r = 0.09 + Math.sin(Math.min(1, t * 1.25) * Math.PI) * 0.17 + (t > 0.9 ? -0.03 : 0);
      pts.push(new THREE.Vector2(Math.max(0.05, r), y));
    }
    const g = new THREE.LatheGeometry(pts.reverse(), 12);
    return meshOf(tint(g, (x, y, z) => 0.07 * Math.sin(y * 40 + Math.atan2(z, x) * 2) + (y > -0.15 ? -0.05 : 0)), M.silk, 'eggs:sneak:wrap');
  })();
  const wc = wrap.geometry.attributes.color, wp = wrap.geometry.attributes.position;
  for (let i = 0; i < wc.count; i++) wc.setY(i, wp.getY(i) > -0.16 && wp.getZ(i) > 0.02 ? 0.8 : 0);
  root.add(wrap);
  return { root, head, body, wrap, armL, armR, legL, legR };
}

/** the shed wrap on the moss after he is cut down: two torn halves (one geometry, laid flat) */
export function shedGeo() {
  const parts = [];
  for (const [x, a] of [[-0.25, 0.4], [0.25, -0.6]]) {
    const g = new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI, 0, Math.PI);
    g.scale(1, 2.4, 1).rotateZ(Math.PI / 2).rotateY(a).translate(x, 0.08, 0);
    parts.push(tint(g, (px, py, pz) => 0.05 * Math.sin(px * 30 + pz * 20), 0));
  }
  return mergeColored(parts);
}

// ---- the drowned crown ---------------------------------------------------------------------------------------------
/** a skull with a crown on it, about 0.9 m tall; origin at the jaw's foot. Returns { group, bone, crown } */
export function crownedSkull() {
  const M = darkEggMats();
  const group = new THREE.Group();
  group.name = 'eggs:crown';
  const b = [];
  b.push(tint(E(0.3, 0.29, 0.34, 0, 0.42, -0.03, 12, 9), (x, y) => 0.05 * (y - 0.4) * 4, 0));
  b.push(tint(E(0.22, 0.14, 0.2, 0, 0.22, 0.12, 9, 6), 0, 0));
  b.push(tint(cube(0.3, 0.1, 0.16, 0, 0.07, 0.15), -0.04, 0.2));
  // teeth, the brow ridge, weed hanging off it (blend to the blood ramp reads as rot and weed at night)
  for (let i = 0; i < 6; i++) b.push(tint(cube(0.035, 0.055, 0.03, -0.1 + i * 0.04, 0.14, 0.24), 0.12, 0));
  b.push(tint(E(0.28, 0.06, 0.12, 0, 0.47, 0.2, 9, 5), 0.05, 0));
  for (const [x, l] of [[-0.2, 0.4], [0.05, 0.55], [0.22, 0.3]]) b.push(tint(cylinder([x, 0.5, 0.18], [x * 1.1, 0.5 - l, 0.28], 0.018, 0.006, 4), -0.1, 1));
  const bone = meshOf(mergeColored(b), M.bone, 'eggs:crown:skull');
  group.add(bone);
  // the eyes and the nose: deep holes (dark iron), a cold glint in each
  group.add(meshOf(mergeColored([tint(E(0.075, 0.07, 0.04, -0.11, 0.38, 0.27, 7, 5), -0.3, 0), tint(E(0.075, 0.07, 0.04, 0.11, 0.38, 0.27, 7, 5), -0.3, 0), tint(E(0.035, 0.05, 0.03, 0, 0.27, 0.31, 5, 4), -0.3, 0)]), M.iron, 'eggs:crown:holes'));
  // the crown: a band with seven points, each tipped with a pale stone, tarnished green in the hollows
  const c = [];
  const R = 0.27, Y = 0.62;
  c.push(tint(new THREE.CylinderGeometry(R, R * 0.98, 0.1, 18, 1, true).translate(0, Y, -0.03), 0.05, 0));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const x = Math.sin(a) * R, z = Math.cos(a) * R - 0.03;
    c.push(tint(new THREE.ConeGeometry(0.045, 0.2, 4).translate(x, Y + 0.14, z), 0.08, i % 2 ? 0.5 : 0));
    c.push(tint(E(0.025, 0.025, 0.025, x, Y + 0.25, z, 5, 4), 0.3, 0));
  }
  const crown = meshOf(mergeColored(c), M.crown, 'eggs:crown:crown');
  crown.rotation.z = -0.14;
  crown.position.x = 0.03;
  group.add(crown);
  return { group, bone, crown };
}

// ---- the fallen warden and her white arrow ---------------------------------------------------------------------------
/** a warden slumped against a root, legs out, her bow across her lap; origin at her seat, facing +z. { group, arrow } */
export function fallenWarden() {
  const M = darkEggMats();
  const group = new THREE.Group();
  group.name = 'eggs:crow:warden';
  const c = [];
  // legs out along +z, the cloak over her, leaning back against the root, the head fallen to one side
  for (const s of [-1, 1]) {
    c.push(tint(capsule([s * 0.08, 0.08, 0.02], [s * 0.1, 0.08, 0.5], 0.065, 5, 1), -0.05, 0));
    c.push(tint(capsule([s * 0.1, 0.08, 0.5], [s * 0.13, 0.05, 0.92], 0.05, 5, 1), -0.04, 0));
    c.push(tint(cube(0.09, 0.08, 0.16, s * 0.13, 0.06, 0.98), -0.14, 0));
  }
  c.push(tint(cylinder([0, 0.62, -0.18], [0, 0.04, 0.1], 0.18, 0.33, 9, true), 0.02, 0));
  c.push(tint(E(0.16, 0.24, 0.11, 0, 0.4, -0.08), 0.04, 0));
  c.push(tint(E(0.12, 0.13, 0.12, 0.05, 0.74, -0.12), -0.04, 0));
  // her arms: the left over the bow, the right open on her knee with the arrow in it
  c.push(tint(capsule([-0.18, 0.56, -0.07], [-0.22, 0.32, 0.12], 0.04, 5, 1), 0, 0));
  c.push(tint(capsule([-0.22, 0.32, 0.12], [-0.06, 0.2, 0.32], 0.035, 5, 1), 0.02, 0));
  c.push(tint(capsule([0.18, 0.56, -0.07], [0.24, 0.3, 0.12], 0.04, 5, 1), 0, 0));
  c.push(tint(capsule([0.24, 0.3, 0.12], [0.2, 0.17, 0.42], 0.035, 5, 1), 0.02, 0));
  group.add(meshOf(mergeColored(c), M.cloak, 'eggs:crow:cloak'));
  // the face and the hands (the face ramp: blend 1 on the cloak's material), the head turned down and aside
  group.add(meshOf(mergeColored([tint(E(0.07, 0.085, 0.07, 0.07, 0.68, -0.04, 7, 5), 0.06, 1), tint(E(0.035, 0.03, 0.045, -0.06, 0.2, 0.34, 5, 4), 0, 1), tint(E(0.035, 0.03, 0.045, 0.2, 0.16, 0.46, 5, 4), 0, 1)]), M.cloak, 'eggs:crow:face'));
  // a crested silver helm fallen beside her, her bow across her lap
  const bw = [];
  const pts = [];
  for (let k = 0; k <= 8; k++) {
    const t = k / 8 - 0.5;
    pts.push([-0.55 + (k / 8) * 1.1, 0.2 + (0.25 - t * t) * 0.18, 0.36 - (k / 8) * 0.12]);
  }
  bw.push(tint(tubeThrough(pts, 0.015, 4, 14), 0.05, 0));
  group.add(meshOf(mergeColored(bw), M.birch, 'eggs:crow:bow'));
  group.add(meshOf(mergeColored([tint(E(0.13, 0.1, 0.15, 0.48, 0.07, 0.15, 9, 5), 0.1, 0), tint(cube(0.03, 0.08, 0.22, 0.48, 0.16, 0.15), 0.15, 0)]), M.crown, 'eggs:crow:helm'));
  // the white arrow in her right hand, laid over her knee
  const arrow = new THREE.Group();
  arrow.position.set(0.2, 0.17, 0.46);
  arrow.rotation.set(0.1, -0.5, 0);
  arrow.add(meshOf(mergeColored([tint(cylinder([0, 0, -0.42], [0, 0, 0.3], 0.008, 0.008, 4), 0.25, 0), tint(cylinder([0, 0, 0.3], [0, 0, 0.36], 0.016, 0.001, 4), 0.3, 0)]), M.birch, 'eggs:crow:arrow'));
  arrow.add(meshOf(mergeColored([0, 1, 2].map((i) => tint(E(0.004, 0.026, 0.05, Math.cos((i * TAU) / 3) * 0.012, Math.sin((i * TAU) / 3) * 0.012, -0.36, 4, 3), 0.45, 0))), M.ghost, 'eggs:crow:fletch'));
  group.add(arrow);
  return { group, arrow };
}

// ---- small things ---------------------------------------------------------------------------------------------------
/** a notched orc knife in a twist of cloth (the sneak's gift at the gate) */
export function knifeGift() {
  const M = darkEggMats();
  const g = new THREE.Group();
  g.name = 'eggs:sneak:gift';
  g.add(meshOf(mergeColored([tint(E(0.16, 0.07, 0.11, 0, 0.06, 0, 8, 5), (x) => 0.06 * Math.sin(x * 40), 0), tint(cylinder([0.14, 0.07, 0], [0.24, 0.1, 0.04], 0.03, 0.005, 5), 0.04, 0)]), M.cloth, 'eggs:sneak:cloth'));
  const blade = [tint(cube(0.34, 0.012, 0.06, -0.3, 0.08, -0.01), 0.1, 0)];
  for (let i = 0; i < 3; i++) blade.push(tint(cube(0.03, 0.014, 0.02, -0.38 + i * 0.07, 0.08, 0.03), -0.2, 1));
  g.add(meshOf(mergeColored(blade), M.iron, 'eggs:sneak:blade'));
  g.add(meshOf(mergeColored([tint(cylinder([-0.12, 0.08, -0.01], [0.06, 0.08, -0.01], 0.022, 0.022, 5), 0.02, 0)]), M.bone, 'eggs:sneak:grip'));
  return g;
}

/** a quiver of white arrows (the Moon Ring's cache): it comes up out of the soil */
export function whiteQuiver() {
  const M = darkEggMats();
  const g = new THREE.Group();
  g.name = 'eggs:ring:quiver';
  g.add(meshOf(mergeColored([tint(cylinder([0, 0, 0], [0.05, 0.62, 0.02], 0.1, 0.085, 8), (x, y) => 0.04 * Math.sin(y * 30), 0), tint(cylinder([0.0, 0.5, 0.0], [0.05, 0.58, 0.02], 0.11, 0.11, 8, true), 0.08, 1)]), M.cloth, 'eggs:ring:case'));
  const f = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const x = 0.05 + Math.cos(a) * 0.05, z = 0.02 + Math.sin(a) * 0.05;
    f.push(tint(E(0.012, 0.075, 0.03, x, 0.74 + (i % 2) * 0.03, z, 4, 3), 0.4, 0));
  }
  g.add(meshOf(mergeColored(f), M.ghost, 'eggs:ring:fletch'));
  return g;
}

/** a red berry on a little leaf cap (Pip's trick): { group, berry, cap } with its origin on top of his head */
export function berryCap() {
  const M = darkEggMats();
  const group = new THREE.Group();
  group.name = 'eggs:holdstill';
  const cap = meshOf(mergeColored([tint(E(0.11, 0.05, 0.11, 0, 0.02, 0, 9, 5), (x, y, z) => 0.05 * Math.sin(Math.atan2(z, x) * 5), 1), tint(cylinder([0, 0.06, 0], [0.02, 0.1, 0.01], 0.008, 0.004, 4), -0.05, 1)]), M.berry, 'eggs:holdstill:cap');
  const berry = meshOf(mergeColored([tint(E(0.06, 0.055, 0.06, 0, 0.11, 0, 8, 6), (x, y) => 0.08 * (y - 0.11) * 10, 0)]), M.berry, 'eggs:holdstill:berry');
  group.add(cap, berry);
  return { group, cap, berry };
}

/** a hunter's eye on the moss: a red glowing ball with a dark iris and a torn stalk */
export function eyeGeo() {
  const M = darkEggMats();
  const g = new THREE.Group();
  g.name = 'eggs:toll:eye';
  g.add(meshOf(mergeColored([tint(E(0.075, 0.07, 0.075, 0, 0.07, 0, 8, 6), (x, y) => 0.1 * (y - 0.07) * 10, 0), tint(cylinder([0, 0.04, -0.06], [0.02, 0.01, -0.14], 0.02, 0.008, 4), -0.2, 1)]), M.eye, 'eggs:toll:ball'));
  g.add(meshOf(mergeColored([tint(E(0.03, 0.03, 0.012, 0, 0.08, 0.07, 6, 4), -0.3, 0)]), M.iron, 'eggs:toll:iris'));
  return g;
}

/** a low mound of turned soil (the cache before it is dug) */
export function moundGeo(r = 0.55) {
  const g = new THREE.SphereGeometry(r, 10, 5, 0, TAU, 0, Math.PI / 2);
  g.scale(1, 0.32, 0.8);
  return tint(g, (x, y, z) => 0.05 * Math.sin(x * 17 + z * 11), 0);
}

export { clamp, smoothstep };
