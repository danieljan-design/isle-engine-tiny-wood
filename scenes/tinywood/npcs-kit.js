import * as THREE from 'three';
import { makeVaryingMaterial, makeMaterial, U } from '../../engine/material.js';
import { defineRamp, hexToLinear } from '../../engine/palette.js';
import { Particles } from '../../engine/particles.js';
import { groundFor } from '../../engine/ground.js';
import { Rng } from '../../engine/noise.js';
import { SkinRig, Pose, snapToPixels } from '../crypt/hero-kit.js';
import { Conditions } from '../homestead/life-kit.js';

// Tiny Wood's supporting characters' kit (npcs*.js, docs/tinywood/npcs.md): ramps, materials, the creature body
// every skinned character shares (a SkinRig from the Crypt's hero kit, posed in post, snapped to the art-pixel
// grid, culled off screen, with a moving ground pool), the heroes' watch, the talk flow, gestures and a few
// small effects (pixel dots for flies, splashes, sparkles).

export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
export const sstep = (a, b, v) => smooth((v - a) / (b - a));
export const angDiff = (a, b) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
export const turnTo = (a, b, step) => {
  const d = angDiff(a, b);
  return a + (Math.abs(d) <= step ? d : Math.sign(d) * step);
};
/** heading (three.js rotation.y) that faces world direction (dx, dz) */
export const headingTo = (dx, dz) => Math.atan2(dx, dz);
export const lin = (hex) => hexToLinear(hex);
/** smooth keyframes: keys(t, [t0, v0, t1, v1, ...]) */
export function keys(t, kv) {
  const n = kv.length;
  if (t <= kv[0]) return kv[1];
  for (let i = 0; i + 2 < n; i += 2) {
    const t0 = kv[i], t1 = kv[i + 2];
    if (t <= t1) {
      const u = (t - t0) / Math.max(1e-6, t1 - t0);
      return kv[i + 1] + (kv[i + 3] - kv[i + 1]) * u * u * (3 - 2 * u);
    }
  }
  return kv[n - 1];
}
/** a cheap smooth noise in -1..1 */
export const wob = (t, s) => Math.sin(t * 1.13 + s * 1.7) * 0.5 + Math.sin(t * 2.31 + s * 3.1) * 0.3 + Math.sin(t * 4.7 + s * 5.3) * 0.2;

// ---------------------------------------------------------------------------------------------
// ramps: tinywood.npcs.* only (dark and cool to light and warm)

export const RAMP = (n) => `tinywood.npcs.${n}`;
let rampsDone = false;
export function defineNpcRamps() {
  if (rampsDone) return;
  rampsDone = true;
  const R = (n, t) => defineRamp(RAMP(n), t);
  R('ink', ['#121116', '#19181e', '#222027', '#2c2930']);
  R('glint', ['#8c8a86', '#b8b6ae', '#dcdad0', '#f2f0e6']);
  // Old Toad: olive-brown back with darker brown blotches, a cream throat, gold eyes, a pink mouth
  R('toad', ['#211f18', '#302c21', '#413a2a', '#544a33', '#675b3c', '#7b6d46', '#907f51', '#a3925e']);
  R('toadBlotch', ['#1d160f', '#2a1f15', '#38291b', '#473422', '#57412a', '#684f33']);
  R('toadBelly', ['#4f4a3c', '#6c654f', '#8b8266', '#a89d7e', '#c2b694', '#d6caa8', '#e3d8b8']);
  R('toadEye', ['#3e2a08', '#6a480e', '#946816', '#b98920', '#d6a82e', '#ecc64a', '#f6de78']);
  R('pink', ['#4e2028', '#76323a', '#9e4a4e', '#c06662', '#d8867a', '#e8a692']);
  // the weaver: warm fuzzy browns with a cream band, glossy black eyes, a touch of teal on the eye's sheen
  // (polish 1: a lighter, warmer caramel brown, so she reads as a soft toy and not a dark blob at play zoom)
  R('spider', ['#2a1c14', '#3c291c', '#523825', '#6a4a30', '#835e3c', '#9c744b', '#b48b5c', '#c8a06e']);
  R('spiderCream', ['#6c5c46', '#8c7a5e', '#ab9878', '#c6b390', '#dbcaa6', '#eadbbb', '#f4ead2']);
  R('spiderEye', ['#0b0c11', '#12151c', '#1a1f28', '#232b36', '#2f3d4a', '#43606e']);
  // the snail: a soft grey-violet body, an amber and cream swirled shell
  R('snail', ['#2e2c33', '#3f3d45', '#524f58', '#66626b', '#7b767e', '#918b91', '#a7a0a3', '#bab3b2']);
  R('snailFoot', ['#3c3838', '#504a48', '#655d58', '#7b7169', '#90857a', '#a4988a']);
  R('shell', ['#3a1f0e', '#5a3012', '#7d4516', '#a05c1c', '#bf7626', '#d6923a', '#e4ac56', '#eec478']);
  R('shellCream', ['#5e5240', '#7f7156', '#a0916e', '#bdae88', '#d3c5a0', '#e2d6b4', '#ece2c4']);
  R('slime', ['#6c7474', '#8a9494', '#a8b2b0', '#c6cecb', '#dfe6e1']);
  // the ants: glossy red-brown, darker legs; seeds and crumbs
  R('ant', ['#140b0a', '#22110e', '#331812', '#462116', '#5a2b1a', '#6e3820', '#844a2a']);
  R('antLeg', ['#0f0909', '#180e0c', '#231411', '#2f1b15', '#3c2219']);
  R('seed', ['#3a2a14', '#57401c', '#755926', '#937232', '#ad8b42', '#c4a256', '#d6b86c']);
  R('crumb', ['#5c3c1e', '#7e5428', '#a06e36', '#bd8a48', '#d4a660', '#e4bf7c']);
  R('twig', ['#241912', '#33241a', '#453223', '#58412e', '#6c5139', '#806347']);
  // the robin: an olive-brown back, a warm orange breast and face, a cream-white belly, dark legs and beak
  R('robinBack', ['#23201a', '#312c22', '#423a2b', '#544935', '#675a40', '#7a6b4b', '#8e7d58']);
  R('robinBreast', ['#5a200e', '#842f12', '#ad4419', '#cc5c22', '#e2762e', '#ef9040', '#f6aa58']);
  R('robinBelly', ['#5a5650', '#7a756c', '#9c968a', '#bcb5a6', '#d6cfbe', '#e6e0d0']);
  R('robinDark', ['#141210', '#1d1a17', '#28241f', '#342f28', '#423b32']);
  // (the dark rework, Dec 5) the carrion crow the robin became: blue-black plumage with a cold sheen, a dark grey
  // underside, a heavy horn-black beak and legs, a pale eye ring
  // (the leftovers, Dec 7) black with a dull blue-violet sheen in the top tones only
  R('crowBack', ['#07080a', '#0c0d11', '#121419', '#191c24', '#222634', '#2d3145', '#3a3e57']);
  R('crowBelly', ['#0c0c0f', '#141418', '#1d1e23', '#28292f', '#34363c', '#42444a']);
  R('crowBreast', ['#0a0a0d', '#111216', '#191b21', '#23262d', '#2e323a', '#3b4048', '#4a505a']);
  R('crowDark', ['#0e0d0c', '#181614', '#24211e', '#322e29', '#423d36']);
  R('worm', ['#4a2024', '#6c3234', '#904a48', '#b2645c', '#cc8070', '#e09c88']);
}

// ---------------------------------------------------------------------------------------------
// materials (shared by options inside makeMaterial)

// Characters are firm toy shapes with soft fur or skin: crisp bands, a little grain and speckle, a dark outline that
// stays on their shaded side (weight 0.86: the composite drops the line on sunlit rims of soft things under 0.8 and
// keeps 70% of it from 0.8, so their faces keep a rim), no snow cover, lamp light a touch stronger than the walls.
export const NPC_MAT = { grain: 0.12, mottle: 0, ditherW: 0.14, sunK: 0.56, skyK: 0.24, wrap: 0.18, lift: 0.04, snow: 0, wet: 0.45, outline: 0.86, lampK: 1.1, speckle: 0.55, shadowRecv: 0.75 };

/** a character material on a ramp pair (per-vertex `blend` picks ramp2, `light` shifts the tone) */
export function npcMat(ramp, ramp2 = null, opts = {}) {
  return makeVaryingMaterial({ ...NPC_MAT, ramp: RAMP(ramp), ramp2: RAMP(ramp2 || ramp), ...opts });
}
/** a plain (instanced) material on a ramp pair, per-instance light and blend from instanceColor */
export function npcPlainMat(ramp, ramp2 = null, opts = {}) {
  return makeMaterial({ ...NPC_MAT, ramp: RAMP(ramp), ramp2: RAMP(ramp2 || ramp), ...opts });
}

// ---------------------------------------------------------------------------------------------
// the kit every character module receives

const _tmp = new THREE.Vector3();

export function makeKit(ctx) {
  defineNpcRamps();
  const { world, env, rig, scene } = ctx;
  const cond = new Conditions(env);
  const fx = new Fx(scene);
  const heroes = new HeroWatch(ctx);
  const K = {
    ctx, world, env, rig, scene, L: ctx.layout, cond, fx, heroes,
    get modules() {
      return ctx.modules || {};
    },
    rng: new Rng(5307),
    time: 0,
    frame: 0,
    ground: groundFor(ctx),
    groundY(x, z) {
      return world.standHeight ? world.standHeight(x, z) : world.heightAt(x, z);
    },
    emit(type, data) {
      world.emit(type, { source: 'npcs', ...data });
    },
    /** is (x, z) near the camera's view (cheap: far-off characters keep their routine but are not posed) */
    inView(x, z, margin = 6) {
      const r = (900 / Math.max(2, rig.ppu)) * 0.5 + margin;
      return Math.abs(x - rig.target.x) < r * 1.25 && Math.abs(z - rig.target.z) < r * 1.25;
    },
    /** hour helpers: day (light), dusk (about 18.5 to 21), night, dawn */
    get hour() {
      return env.hour;
    },
    between(a, b) {
      const h = env.hour;
      return a <= b ? h >= a && h < b : h >= a || h < b;
    },
  };
  return K;
}

// ---------------------------------------------------------------------------------------------
// the heroes: the mouse, the frog and the bee (whatever the characters module gives), with their speeds

export class HeroWatch {
  constructor(ctx) {
    this.ctx = ctx;
    this.list = [];
    this.speed = new Map();
    this.last = new Map();
  }
  /** every hero with a pos (the played one first) */
  all() {
    const ctx = this.ctx;
    const c = ctx.modules?.characters;
    let list = c?.heroes || c?.controls?.heroes || null;
    if (list && !Array.isArray(list)) list = Object.values(list);
    const out = this.list;
    out.length = 0;
    const a = ctx.world.actor;
    if (a && a.pos) out.push(a);
    if (list) for (const h of list) if (h && h.pos && h !== a) out.push(h);
    return out;
  }
  update(dt) {
    for (const h of this.all()) {
      const k = h.kind || 'hero';
      const p = h.pos;
      const l = this.last.get(k);
      if (l) {
        const d = Math.hypot(p.x - l.x, p.z - l.z);
        const sp = d / Math.max(dt, 1e-4);
        const s0 = this.speed.get(k) || 0;
        this.speed.set(k, d > 3 ? s0 : s0 + (sp - s0) * Math.min(1, dt * 6));
        l.set(p.x, p.y ?? 0, p.z);
      } else this.last.set(k, new THREE.Vector3(p.x, p.y ?? 0, p.z));
    }
  }
  speedOf(h) {
    return this.speed.get(h?.kind || 'hero') || 0;
  }
  /** the nearest hero to (x, z) within r: { hero, d } or null */
  nearest(x, z, r = Infinity) {
    let best = null, bd = r;
    for (const h of this.all()) {
      const d = Math.hypot(h.pos.x - x, h.pos.z - z);
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    return best ? { hero: best, d: bd } : null;
  }
}

// ---------------------------------------------------------------------------------------------
// small effects: one lit particle layer (splashes, crumbs, dust) and one glowing (glints, sparkles, fireflies)

export class Fx {
  constructor(scene) {
    this.lit = new Particles({ capacity: 600, lit: 1, name: 'npcs:fx' });
    this.glow = new Particles({ capacity: 200, lit: 0, name: 'npcs:glow' });
    scene.add(this.lit.points);
    scene.add(this.glow.points);
    this.dots = new Particles({ capacity: 64, lit: 1, name: 'npcs:dots' });
    scene.add(this.dots.points);
    this.nd = 0;
  }
  update(dt) {
    this.lit.update(dt);
    this.glow.update(dt);
  }
  /** immediate dots, written fresh each frame (flies, gnats): begin, dot() per dot, end */
  begin() {
    this.nd = 0;
  }
  dot(x, y, z, size, shape, c, glow = 0) {
    if (this.nd >= 64) return;
    this.dots.write(this.nd++, x, y, z, size, shape, c[0], c[1], c[2], glow);
  }
  end() {
    this.dots.setCount(this.nd);
  }
  /** a splash: drops up and out, ring dots on the water */
  splash(x, y, z, n = 10, r = 0.6, speed = 1.6) {
    const c = lin('#c9d6cf');
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.lit.emit({ x: x + Math.cos(a) * r * 0.3, y, z: z + Math.sin(a) * r * 0.3, vx: Math.cos(a) * s * 0.5, vy: s * 1.4, vz: Math.sin(a) * s * 0.5, gravity: 9, drag: 0.6, life: 0.55 + Math.random() * 0.3, size: 1.3, shape: 'square', color: c });
    }
  }
  /** a puff of dust or crumbs */
  puff(x, y, z, n = 6, col = '#8a7656', spread = 0.4) {
    const c = lin(col);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      this.lit.emit({ x: x + Math.cos(a) * spread * Math.random(), y: y + 0.05, z: z + Math.sin(a) * spread * Math.random(), vx: Math.cos(a) * 0.5, vy: 0.4 + Math.random() * 0.5, vz: Math.sin(a) * 0.5, gravity: 0.6, drag: 2, life: 0.6 + Math.random() * 0.4, size: 1, shape: 'square', color: c });
    }
  }
  /** a few glints (dew, slime, a shiny eye) */
  sparkle(x, y, z, n = 1, col = '#f4f2e8', life = 0.6) {
    const c = lin(col);
    for (let i = 0; i < n; i++) this.glow.emit({ x, y, z, vx: 0, vy: 0, vz: 0, gravity: 0, life: life * (0.6 + Math.random() * 0.6), size: 1, shape: 'sparkle', color: c, glow: 0.6 });
  }
}

// ---------------------------------------------------------------------------------------------
// the body every skinned character shares

const _snap = new THREE.Vector3();

export class Body {
  /**
   * K: the kit; R: a SkinRig with its parts added; o: { center, radius (bounds for the build), pool: [rx, rz],
   * solid, depth, lean, cull (margin metres, 0 = never cull) }
   */
  constructor(K, R, o = {}) {
    this.K = K;
    this.R = R;
    R.build({ center: o.center || [0, 1, 0], radius: o.radius || 3, castShadow: o.castShadow !== false });
    K.scene.add(R.group);
    R.group.userData.npcs = true;
    this.B = R.index;
    this.P = new Pose(R.bones.length);
    this.pos = new THREE.Vector3();
    this.h = 0; // heading
    this.pitch = 0;
    this.roll = 0;
    this.cull = o.cull ?? 8;
    this.visible = true;
    this.pool = o.pool ? K.ground.add({ x: 0, z: 0, rx: o.pool[0], rz: o.pool[1], strength: 0, lean: o.lean ?? 0.14, solid: o.solid ?? 0.5, depth: o.depth ?? 1.05 }) : null;
    this.poolK = 1;
    this.poolY = undefined;
    this.poolXZ = null; // { x, z } to put the pool somewhere else than under the origin (a climbing snail)
    this.hidden = false;
  }
  /** pose the bones from this.P, skin, snap and place; returns false when off screen (nothing posed) */
  draw() {
    const K = this.K, R = this.R;
    const vis = !this.hidden && (this.cull === 0 || K.inView(this.pos.x, this.pos.z, this.cull));
    R.group.visible = vis;
    this.visible = vis;
    if (this.pool) {
      const px = this.poolXZ ? this.poolXZ.x : this.pos.x, pz = this.poolXZ ? this.poolXZ.z : this.pos.z;
      this.pool.move(px, pz, this.h, this.poolY, vis ? this.poolK : 0);
    }
    if (!vis) return false;
    // zoomed out (under ppu 9) a character is re-skinned every other frame (its place still moves every frame)
    const lod = K.rig.ppu < 9 && ((K.frame + (this.lodSeed ??= Math.floor(Math.random() * 2))) & 1) === 1 && this.skinned;
    if (!lod) R.apply(this.P);
    this.skinned = true;
    snapToPixels(K.rig, this.pos, _snap);
    R.group.position.copy(_snap);
    R.group.rotation.set(this.pitch, this.h, this.roll, 'YXZ');
    R.group.updateMatrixWorld(true);
    return true;
  }
  /** a bind-space point on bone b in the world (after draw) */
  world(b, x, y, z, out) {
    return this.R.worldPoint(typeof b === 'string' ? this.B[b] : b, x, y, z, out);
  }
}

// ---------------------------------------------------------------------------------------------
// gestures and the talk flow

/** an action envelope: eases in over a.inT and out over the last a.outT seconds */
export function env(a, inT = 0.25, outT = 0.3) {
  return sstep(0, inT, a.t) * (1 - sstep(a.dur - outT, a.dur, a.t));
}

/**
 * Talk: register the character's interactable (id 'npc:<who>'). On E it calls npc.talkTo(actor), which turns it to the
 * hero, gestures and raises world 'talk' { who, id, hero (the hero's kind), actor }. The story supplies the lines.
 */
export function addTalk(K, npc, o) {
  const it = K.world.addInteractable({
    id: `npc:${npc.who}`,
    pos: o.pos || new THREE.Vector3(npc.pos.x, npc.pos.y + 0.6, npc.pos.z),
    r: o.r ?? 1.6,
    label: o.label || 'Talk',
    icon: o.icon || 'talk',
    kind: 'npc',
    who: o.who,
    npc: npc.who,
    onInteract(actor) {
      npc.talkTo(actor);
      return true;
    },
  });
  if (!o.who) delete it.who;
  return it;
}

/** the look a character wants: yaw and pitch (body-relative) towards a world point, clamped */
export function lookAngles(fromX, fromY, fromZ, heading, p, maxYaw = 1.2, maxPitch = 0.6, out = { yaw: 0, pitch: 0 }) {
  const dx = p.x - fromX, dz = p.z - fromZ;
  const yaw = clamp(angDiff(heading, headingTo(dx, dz)), -maxYaw, maxYaw);
  const d = Math.hypot(dx, dz) || 1;
  const pitch = clamp(-Math.atan2((p.y ?? fromY) - fromY, d), -maxPitch, maxPitch);
  out.yaw = yaw;
  out.pitch = pitch;
  return out;
}

export { SkinRig, Pose, snapToPixels, U, THREE };
