import * as THREE from 'three';
import { defineRamp } from '../../engine/palette.js';
import { makeMaterial, makeVaryingMaterial, U } from '../../engine/material.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { Pose, snapToPixels, wrapAngle, clamp, sstep } from '../crypt/hero-kit.js';

// The foe kit (the dark rework, Dec 4; docs/tinywood/fight.md). What every foe shares: the body (a skinned rig, posed
// once a drawn frame, pooled by kind), the senses (sight in a cone, noise), the walk (on the plan's ground, never off
// the land, round the buildings), the states (idle at a post, alert, hunt, attack, hurt, dead), the hit spheres the
// archer's arrows test, and the death. A kind (foes-spider.js, foes-orc.js) is a plain record: numbers, a model, a
// pose, and a few hooks for what only it does (a leap, a silk shot, an alarm run, a torch).
//
// A kind's record:
//   { kind, family: 'spider' | 'orc', hp, scale, radius (its footprint), reach (the bounding radius an arrow tests),
//     speed, turn, sight, cone, near, solid (it blocks her way), stride (walk cycles a metre),
//     attack: { range, wind, dur, dmg, cool },
//     build(M) -> { R (a SkinRig, parts added, not built), spheres: [{ bone, x, y, z, r, weak, part, off }], ... },
//     center, bounds (the rig's bounding sphere), pool: [rx, rz] (its ground shadow),
//     pose(f, P, B),                    the whole pose from the foe's state (f.time, f.phase, f.moveK, f.act, f.dead)
//     aimPart,                          the weak spot a full draw is aimed at
//     hunt(f, dt, K, h, d) -> true      when it did something of its own this step (else the kit walks it in)
//     states: { name(f, dt, K, h) },    its own states
//     hit(f, info, K, wasAwake) -> how  an arrow in a special part (the oil flask): a word and it dies that way; or an
//                                       object { stick, bounce } and the kind has dealt with the hit itself (a boss's
//                                       eyes, a shell that turns arrows): the kit does nothing more
//     eyeY (where it sees from, metres over its feet at scale 1), view (how far past the screen's edge it is still
//     drawn: a boss), settle (seconds after death until its body is skinned no more), noAim (the bow never aims at it),
//     boss (its body never fades)
//     die(f, how, K),                   what its death does past the kit's (the gore, what comes off)
//     tick(f, dt, K), draw(f, K), init(f, o, K), free(f, K) }
//
// The kit's object K (foes.js makes it): { ctx, world, scene, rig, engine, L, gore, fx, list (world.foes), hero(),
// wakeNear(x, z, r, why), emit(phase, f, more), blast(x, y, z, B, from), inView(x, z), dot(...), calm, rnd(),
// los (foes-los.js), sight(f, h) (no big solid between its eyes and her), api (the foes module: spawn, remove) }.

export const FOE = {
  sight: 12, // how far a foe sees (metres), in a cone in front
  cone: 1.05, // the cone's half angle (radians, about 60 degrees)
  near: 2.4, // this close it senses her whatever way it faces
  runNoise: 5, // she is heard this far when she runs
  killNoise: 6, // a death wakes foes this near
  hitNoise: 4.5, // an arrow landing wakes foes this near
  alert: 0.4, // the start it gives when it wakes (seconds)
  step: 0.6, // the highest step up or down it walks
  accel: 9,
  nearR: 6, nearT: 0.4, nearMove: 1.5, // its own short list of colliders: within nearR metres, read again every nearT seconds or nearMove metres
  weakPower: 0.6, // an arrow drawn less than this does a body hit's damage even in a weak spot
  settle: 2.2, // seconds after death until the body is still (it is skinned no more)
  bodies: 40, // bodies kept (the oldest fades)
  calm: 2.5, // after she wakes at a checkpoint: seconds in which no foe wakes by sight (noise and arrows still wake them)
  fade: 1.2,
};

// ---- entrances (the leftovers, Dec 7). A foe spawned with `enter` arrives in view instead of popping in: a short
// animated arrival during which it cannot hurt, be hit, be aimed at or be woken (a wake is kept for the end of it).
//   climb   over a wall: from `enterFrom` [x, z] (default: `back` metres behind its facing), up and over, down
//   drop    down from `up` metres over its post (a spider on a thread of silk, anything else a jump)
//   rise    up out of water, nose first, shedding drips
//   burrow  up out of the ground, shaking, throwing soil
// opts: enter (one of the four), enterFrom [x, z], enterDur (seconds), enterUp (metres). Events: 'foe' phase 'enter'
// (how: the kind of entrance) at the start, 'arrive' at the end.
export const ENTER = {
  climb: { dur: 1.15, back: 1.6, up: 1.45 },
  drop: { dur: 1.0, up: 5.5 },
  rise: { dur: 1.7, down: 1.3 },
  burrow: { dur: 1.4, down: 0.9 },
};
const SILK = [0.78, 0.8, 0.86];
const DRIP = { n: 3, color: '#9fb2b8', color2: '#4d6168', speed: 0.6, up: 0.9, life: 0.6, gravity: 7, glow: 0.2 };
const SPLASH = { n: 14, color: '#b9cacc', color2: '#5a6f74', speed: 1.6, up: 2.2, life: 0.7, gravity: 8, glow: 0.25 };

// ---- colours (dark and cool to light and warm). Lifted so they read in the deep night shade ------------------------
export const RAMP = {
  chitin: 'tw.foe.chitin', // the spiders: black, a violet sheen in the two top tones only
  bone: 'tw.foe.bone', // the pale spots down the back, the fangs, the tusks
  eyeRed: 'tw.foe.eye.red',
  skin: 'tw.foe.orc.skin', // a sallow grey-green
  hide: 'tw.foe.orc.hide', // hides and wraps, the torch's stick
  iron: 'tw.foe.orc.iron', // crude black iron
  fur: 'tw.foe.orc.fur', // rat fur: a dirty grey-brown
  dried: 'tw.foe.orc.dried', // old blood on a blade
  shell: 'tw.foe.shell', // the stag beetle: a glossy black-brown
  belly: 'tw.foe.belly', // Old Mother Silk's underside: pale, sick flesh
  eyeGold: 'tw.foe.eye.gold',
  blood: 'tw.gore.blood',
  ichor: 'tw.gore.ichor',
  silk: 'tw.foe.silk',
};
let rampsDone = false;
export function defineFoeRamps() {
  if (rampsDone) return;
  rampsDone = true;
  defineRamp(RAMP.chitin, ['#040405', '#070709', '#0b0b0e', '#111015', '#19171f', '#2c2342', '#52407a']);
  defineRamp(RAMP.bone, ['#55503f', '#7f775f', '#a79e80', '#c9c0a2', '#e2dbc0', '#f1ecd8']);
  defineRamp(RAMP.eyeRed, ['#4a0a0c', '#8e1210', '#d0241a', '#f4502e', '#ff8a56']);
  defineRamp(RAMP.skin, ['#171b13', '#252b1e', '#363f2b', '#4a5438', '#5f6a47', '#768158', '#8f976c']);
  defineRamp(RAMP.hide, ['#120c08', '#1f150e', '#2f2015', '#42301f', '#58422c', '#70573b']);
  defineRamp(RAMP.iron, ['#050506', '#0a0b0d', '#111317', '#1a1d22', '#262a31', '#3a3f48', '#5f6670']);
  defineRamp(RAMP.fur, ['#0e0b09', '#1a1512', '#28211c', '#393029', '#4d4238', '#63574a']);
  defineRamp(RAMP.dried, ['#120304', '#1e0506', '#2c0809', '#3d0c0c', '#521110', '#681815']);
  defineRamp(RAMP.shell, ['#050303', '#0b0705', '#150d08', '#22150c', '#352213', '#57422c', '#9a8662']);
  defineRamp(RAMP.belly, ['#1a1220', '#2d1f2e', '#4a3240', '#6d4c55', '#94706f', '#b89a8c', '#d6c3ae']);
  defineRamp(RAMP.eyeGold, ['#5a3c06', '#9a6c0c', '#d8a41c', '#f6cf4a', '#fff0a0']);
  defineRamp(RAMP.blood, ['#1c0305', '#2e0508', '#44070b', '#5c0a0e', '#780e12', '#961416', '#b01e1a']);
  defineRamp(RAMP.ichor, ['#141a04', '#222c06', '#344208', '#48590c', '#5e7212', '#768c1a', '#90a626']);
  defineRamp(RAMP.silk, ['#7c8088', '#a4a8ae', '#c8ccd0', '#e4e6e8', '#f6f6f4']);
}

// crisp toy shapes like the heroes, lifted a little and catching the sky on their tops (a paler rim in the dark)
export const FOE_MAT = { grain: 0.1, mottle: 0, ditherW: 0.12, sunK: 0.5, skyK: 0.42, wrap: 0.3, lift: 0.16, snow: 0, wet: 0.4, outline: 1, lampK: 1.25, speckle: 0.4 };
export function foeMat(ramp, ramp2 = null, opts = {}) {
  defineFoeRamps();
  const m = makeVaryingMaterial({ ...FOE_MAT, ramp, ramp2: ramp2 || ramp, ...opts });
  if (!FOE_MATS.has(m)) {
    m.userData.foeLift = m.uniforms.uLift.value;
    m.userData.foeSky = m.uniforms.uSkyK.value;
    FOE_MATS.add(m);
  }
  return m;
}
// (look fixer 2, Dec 7) the foes at night: away from a fire the orcs, Skarn and his beetle, the spiders and the
// hatchlings sank into the moss and read only by their eyes. At night (U.uNight) every foe body is lifted a little and
// takes more of the moonlit sky on its tops, so it reads as a shape. foeNight() runs once a frame (foes.js update)
export const FOE_NIGHT = { lift: 0.12, sky: 0.3 };
const FOE_MATS = new Set();
export function foeNight() {
  const n = U.uNight.value;
  for (const m of FOE_MATS) {
    m.uniforms.uLift.value = m.userData.foeLift + FOE_NIGHT.lift * n;
    m.uniforms.uSkyK.value = m.userData.foeSky + FOE_NIGHT.sky * n;
  }
}
/** eyes that glow by themselves at every hour */
export function eyeMat(ramp, emissive, glow = 1.3) {
  defineFoeRamps();
  return makeMaterial({ ramp, grain: 0.03, mottle: 0, speckle: 0, ditherW: 0.1, sunK: 0.3, skyK: 0.2, emissive, emissiveDay: 1, emissiveNight: 1, glow, outline: 0.2, snow: 0, wet: 0, lift: 0.2 });
}
/** a soft top light for a part: lighter where it faces up, darker under */
export const top = (base = 0, k = 0.08) => (x, y, z, nx, ny) => base + k * clamp(ny, 0, 1) - k * 0.8 * clamp(-ny, 0, 1);

const _snap = new THREE.Vector3();
const _v = new THREE.Vector3();
const OUT = { x: 0, z: 0 };
const rnd = Math.random;

export class Foe {
  constructor(K, def) {
    this.K = K;
    this.def = def;
    this.kind = def.kind;
    this.family = def.family;
    const built = def.build(def.materials(K));
    const R = (this.rig = built.R);
    this.parts = built;
    R.build({ center: def.center || [0, 0.6, 0], radius: def.bounds || 1.6 });
    R.group.scale.setScalar(def.scale || 1);
    R.group.visible = false;
    R.group.name = `tw:foe:${def.kind}`;
    for (const m of R.meshes) m.mesh.frustumCulled = false; // the kit culls whole foes itself
    K.scene.add(R.group);
    this.B = R.index;
    this.P = new Pose(R.bones.length);
    this.glowMeshes = R.meshes.filter((m) => m.mesh.material.userData.isle?.emissive).map((m) => m.mesh);
    for (const m of this.glowMeshes) m.layers.disable(LAYER_SHADOW);
    const sc = def.scale || 1;
    this.radius = def.radius;
    this.reachR = def.reach;
    // hit spheres: bind-space places (scaled) that follow the body's place and facing; x, y, z are world, every step
    this.spheres = built.spheres.map((s) => ({ bx: s.x * sc, by: s.y * sc, bz: s.z * sc, x: 0, y: 0, z: 0, r: s.r * sc, weak: !!s.weak, part: s.part || 'body', bone: R.index[s.bone] ?? 0, off: !!s.off, off0: !!s.off }));
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.post = { x: 0, z: 0, f: 0 };
    this.act = { name: null, t: 0, dur: 1 };
    this.pool = def.pool ? K.ground.add({ x: 0, z: 0, rx: def.pool[0] * sc, rz: def.pool[1] * sc, strength: 0, lean: 0.1, solid: 0.5, depth: 1.0 }) : null;
    this.col = def.solid ? K.world.addCollider({ x: 0, z: 0, r: def.radius * 0.8, kind: 'foe', enabled: false }) : null;
    this.data = {}; // the kind's own state
    this.near = []; // the colliders near it (see moveNear)
    this.nearAt = { x: 1e9, z: 1e9, t: 0, n: -1 };
    this.live = false;
    def.make?.(this, K);
  }

  /** put it in the world, asleep at its post */
  init(id, x, z, o = {}) {
    const def = this.def, w = this.K.world;
    this.id = id;
    this.live = true;
    this.alive = true;
    this.gone = false;
    this.awake = false;
    this.state = 'idle';
    this.t = 0;
    this.time = rnd() * 10;
    this.hp = o.hp ?? def.hp;
    this.sight = o.sight ?? null; // (its own sight, metres: a post that must not see her before she can see it)
    this.pos.set(x, w.standHeight(x, z), z);
    this.gy = this.pos.y;
    this.vel.set(0, 0, 0);
    this.facing = o.facing ?? rnd() * Math.PI * 2;
    this.post.x = x;
    this.post.z = z;
    this.post.f = this.facing;
    this.phase = rnd();
    this.moveK = 0;
    this.act.name = null;
    this.cool = 0.4 + rnd() * 0.6;
    this.stuck = 0;
    this.sideT = 0;
    this.side = 1;
    this.sx = this.sz = 0;
    this.air = 0;
    this.dead = 0; // seconds since it died
    this.how = null;
    this.still = false;
    this.fade = 0;
    this.pitch = 0;
    this.speedK = 1;
    this.struck = false;
    this.back = null;
    this.dir = 0;
    this.roster = o.roster ?? null;
    this.boss = !!o.boss || !!def.boss;
    this.nearAt.n = -1; // (its short list of colliders is read afresh)
    const R = this.rig;
    R.tagVis.fill(1);
    for (const t of def.tagsOff || []) R.show(t, false);
    R.group.visible = true;
    R.group.scale.setScalar(def.scale || 1);
    for (const m of R.meshes) {
      m.mesh.visible = true;
      if (!this.glowMeshes.includes(m.mesh)) m.mesh.layers.enable(LAYER_SHADOW);
    }
    for (const s of this.spheres) s.off = s.off0;
    if (this.col) {
      this.col.x = x;
      this.col.z = z;
      this.col.enabled = true;
    }
    def.init?.(this, o, this.K);
    this.enter = null;
    if (o.enter && ENTER[o.enter]) this.startEnter(o);
    this.placeSpheres();
    if (o.awake) {
      if (this.enter) {
        // awake from the start, but it acts only once it has arrived
        this.awake = true;
        this.K.emit('wake', this, 'spawn');
      } else this.wake('spawn');
    }
    return this;
  }

  // ---- the entrance ----------------------------------------------------------------------------------------------------
  startEnter(o) {
    const E = ENTER[o.enter], p = this.pos;
    const e = (this.enter = { how: o.enter, t: 0, dur: o.enterDur ?? E.dur, up: o.enterUp ?? E.up ?? E.down ?? 1, x0: p.x, z0: p.z, x1: p.x, z1: p.z, y1: p.y, y0: p.y, wake: null, fx: 0 });
    if (e.how === 'climb') {
      if (o.enterFrom) {
        e.x0 = o.enterFrom[0];
        e.z0 = o.enterFrom[1];
      } else {
        e.x0 = p.x - Math.sin(this.facing) * E.back;
        e.z0 = p.z - Math.cos(this.facing) * E.back;
      }
      e.y0 = this.K.world.standHeight(e.x0, e.z0);
    }
    for (const s of this.spheres) s.off = true;
    if (this.col) this.col.enabled = false;
    this.state = 'enter';
    this.t = 0;
    this.entering(0);
    this.K.emit('enter', this, e.how);
  }
  entering(dt) {
    const e = this.enter, K = this.K, p = this.pos;
    e.t += dt;
    const q = clamp(e.t / e.dur, 0, 1);
    this.pitch = 0;
    this.moveK = 0;
    if (e.how === 'climb') {
      // along from the far side, up and over the wall, down onto its post; legs going the whole way
      const s = sstep(0, 1, q);
      p.x = e.x0 + (e.x1 - e.x0) * s;
      p.z = e.z0 + (e.z1 - e.z0) * s;
      p.y = e.y0 + (e.y1 - e.y0) * s + e.up * Math.sin(Math.PI * Math.min(1, q * 1.08));
      this.pitch = -0.75 * Math.sin(2 * Math.PI * q);
      this.moveK = 1;
      this.phase = (this.phase + dt * 2.4) % 1;
    } else if (e.how === 'drop') {
      // a spider pays out silk and comes down slowing; anything else falls and lands with a jolt
      const silk = this.family === 'spider';
      const s = silk ? 1 - (1 - q) * (1 - q) : q * q;
      p.set(e.x1, e.y1 + e.up * (1 - s), e.z1);
      this.pitch = silk ? 0.5 * (1 - q) : 0;
      if (q >= 1 && !e.fx) {
        e.fx = 1;
        K.fx?.ring?.('moss', p.x, p.y, p.z, 6, 0.5);
      }
    } else if (e.how === 'rise') {
      // up out of the water, nose first, levelling as it comes out
      const s = 1 - Math.pow(1 - q, 2.2);
      p.set(e.x1, e.y1 - e.up * (1 - s), e.z1);
      this.pitch = -0.6 * (1 - s);
      if (!e.fx) {
        e.fx = 1;
        K.fx?.sparks?.(p.x, e.y1, p.z, SPLASH);
      }
      e.drip = (e.drip ?? 0) - dt;
      if (e.drip <= 0 && q > 0.25) {
        e.drip = 0.12;
        K.fx?.sparks?.(p.x, e.y1 + 0.2, p.z, DRIP);
      }
    } else {
      // burrow: up out of the moss, shaking the soil off
      const s = sstep(0, 1, q);
      const j = 0.05 * (1 - q) * Math.sin(e.t * 47);
      p.set(e.x1 + j, e.y1 - e.up * (1 - s), e.z1 - j);
      this.pitch = -0.35 * Math.sin(Math.PI * q);
      e.drip = (e.drip ?? 0) - dt;
      if (e.drip <= 0 && q < 0.9) {
        e.drip = 0.18;
        K.fx?.ring?.('soil', e.x1, e.y1, e.z1, 5, 0.5);
      }
    }
    this.gy = this.K.world.standHeight(p.x, p.z, p.y + 0.3);
    if (q >= 1) this.arrive();
  }
  arrive() {
    const e = this.enter;
    this.enter = null;
    this.pos.set(e.x1, e.y1, e.z1);
    this.gy = e.y1;
    this.pitch = 0;
    for (const s of this.spheres) s.off = s.off0;
    if (this.col) {
      this.col.x = e.x1;
      this.col.z = e.z1;
      this.col.enabled = true;
    }
    this.K.emit('arrive', this, e.how);
    if (this.awake) {
      this.state = 'alert';
      this.t = 0;
      this.play('alert', FOE.alert);
    } else {
      this.state = 'idle';
      this.t = 0;
      if (e.wake) this.wake(e.wake);
    }
  }
  /** a spider's thread in a drop (drawn each frame while it comes down) */
  drawEnter() {
    const e = this.enter;
    if (e.how !== 'drop' || this.family !== 'spider') return;
    const p = this.pos, top = e.y1 + e.up + 2.5;
    const y0 = p.y + 0.35 * (this.def.scale || 1);
    const n = Math.min(24, Math.ceil((top - y0) / 0.18));
    for (let i = 0; i < n; i++) this.K.dot(p.x, y0 + ((top - y0) * i) / n, p.z, 1, 0, SILK, 0.25);
  }

  /** take it out of the world (its rig goes back to the pool) */
  free() {
    if (!this.live) return;
    this.live = false;
    this.alive = false;
    this.gone = true;
    this.enter = null;
    this.rig.group.visible = false;
    if (this.pool) this.pool.move(this.pos.x, this.pos.z, 0, undefined, 0);
    if (this.col) this.col.enabled = false;
    this.def.free?.(this, this.K);
    this.K.arrows?.release(this);
  }

  // ---- senses --------------------------------------------------------------------------------------------------------
  sees(h) {
    const def = this.def;
    if (this.K.calm > 0) return false;
    const dx = h.pos.x - this.pos.x, dz = h.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (Math.abs(h.pos.y - this.pos.y) > 5) return false;
    // (it hears her run through anything; to sense or see her nothing big may stand between them)
    if (d < FOE.runNoise && h.mover?.running && h.mover.speed > 3) return true;
    if (d < (def.near ?? FOE.near)) return this.K.sight(this, h);
    if (d > (this.sight ?? def.sight ?? FOE.sight)) return false;
    return Math.abs(wrapAngle(Math.atan2(dx, dz) - this.facing)) < (def.cone ?? FOE.cone) && this.K.sight(this, h);
  }
  wake(why = 'sight') {
    if (!this.alive || this.awake) return false;
    if (this.enter) {
      // still arriving: it wakes when it has arrived
      this.enter.wake ||= why;
      return false;
    }
    this.awake = true;
    this.state = 'alert';
    this.t = 0;
    this.play('alert', FOE.alert);
    this.K.emit('wake', this, why);
    return true;
  }
  play(name, dur) {
    this.act.name = name;
    this.act.t = 0;
    this.act.dur = dur;
  }

  // ---- the walk ------------------------------------------------------------------------------------------------------
  /** may it stand at (x, z): land, no cliff, no deep water */
  ground(x, z) {
    const w = this.K.world;
    if (!w.walkable(x, z)) return false;
    const h = w.standHeight(x, z, this.gy);
    return Math.abs(h - this.gy) <= FOE.step;
  }
  /**
   * world.move for a foe: the same pushes and slides, but against the colliders near it only. The world has about 700
   * colliders and world.move walks them all three times a call; a swarm of foes would pay that every step. The short
   * list is read again when the foe has gone FOE.nearMove metres, every FOE.nearT seconds, and when a collider was added.
   */
  moveNear(x, z, nx, nz, r, out) {
    const w = this.K.world, cs = w.colliders, at = this.nearAt, near = this.near;
    const ex = x - at.x, ez = z - at.z;
    if (at.n !== cs.length || this.time - at.t > FOE.nearT || ex * ex + ez * ez > FOE.nearMove * FOE.nearMove) {
      at.x = x;
      at.z = z;
      at.t = this.time;
      at.n = cs.length;
      near.length = 0;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (c === this.col) continue;
        const reach = (c.r !== undefined ? c.r : Math.hypot(c.hw, c.hd)) + FOE.nearR + r;
        const dx = c.x - x, dz = c.z - z;
        if (dx * dx + dz * dz < reach * reach) near.push(c);
      }
    }
    let px = nx, pz = nz;
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < near.length; i++) {
        const c = near[i];
        if (c.enabled === false) continue;
        if (c.r !== undefined) {
          const dx = px - c.x, dz = pz - c.z;
          const d = Math.hypot(dx, dz), min = c.r + r;
          if (d < min && d > 1e-6) {
            px = c.x + (dx / d) * min;
            pz = c.z + (dz / d) * min;
          }
        } else {
          // an oriented box (as world.move)
          const ry = c.ry || 0, co = Math.cos(ry), si = Math.sin(ry);
          const lx = (px - c.x) * co + (pz - c.z) * si, lz = -(px - c.x) * si + (pz - c.z) * co;
          const qx = Math.max(-c.hw, Math.min(c.hw, lx)), qz = Math.max(-c.hd, Math.min(c.hd, lz));
          const dx = lx - qx, dz = lz - qz, d = Math.hypot(dx, dz);
          if (d < r) {
            let ox, oz;
            if (d > 1e-6) {
              ox = qx + (dx / d) * r;
              oz = qz + (dz / d) * r;
            } else {
              const hx = c.hw - Math.abs(lx), hz = c.hd - Math.abs(lz);
              ox = hx < hz ? Math.sign(lx || 1) * (c.hw + r) : lx;
              oz = hx < hz ? lz : Math.sign(lz || 1) * (c.hd + r);
            }
            px = c.x + ox * co - oz * si;
            pz = c.z + ox * si + oz * co;
          }
        }
      }
    }
    if (!w.walkable(px, pz)) {
      if (w.walkable(px, z)) pz = z;
      else if (w.walkable(x, pz)) px = x;
      else {
        px = x;
        pz = z;
      }
    }
    out.x = px;
    out.z = pz;
    return out;
  }
  /** walk towards (dx, dz) (a unit direction, or 0 0 to stand) at `speed`. Returns the metres it moved. */
  walk(dx, dz, speed, dt, face = true) {
    const w = this.K.world;
    if (this.sideT > 0 && speed > 0) {
      // something is in the way: round it, to one side
      this.sideT -= dt;
      const ox = dx;
      dx = dx * 0.25 + dz * this.side;
      dz = dz * 0.25 - ox * this.side;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
    }
    const k = 1 - Math.exp(-FOE.accel * dt);
    this.vel.x += (dx * speed + this.sx - this.vel.x) * k;
    this.vel.z += (dz * speed + this.sz - this.vel.z) * k;
    const x = this.pos.x, z = this.pos.z;
    const nx = x + this.vel.x * dt, nz = z + this.vel.z * dt;
    let px = x, pz = z;
    if (nx !== x || nz !== z) {
      // (its own collider is never in its short list, so it need not be switched off for the move)
      this.moveNear(x, z, nx, nz, this.radius, OUT);
      if (this.ground(OUT.x, OUT.z)) {
        px = OUT.x;
        pz = OUT.z;
      } else {
        this.moveNear(x, z, nx, z, this.radius, OUT);
        if (this.ground(OUT.x, OUT.z)) {
          px = OUT.x;
          pz = OUT.z;
        } else {
          this.moveNear(x, z, x, nz, this.radius, OUT);
          if (this.ground(OUT.x, OUT.z)) {
            px = OUT.x;
            pz = OUT.z;
          }
        }
      }
    }
    const moved = Math.hypot(px - x, pz - z);
    const want = speed * dt;
    if (want > 1e-5 && moved < want * 0.35) {
      this.stuck += dt;
      if (this.stuck > 0.3 && this.sideT <= 0) {
        this.stuck = 0;
        this.sideT = 0.55 + rnd() * 0.3;
        this.side = -this.side;
        this.vel.x *= 0.3;
        this.vel.z *= 0.3;
      }
    } else this.stuck = Math.max(0, this.stuck - dt * 0.5);
    this.pos.x = px;
    this.pos.z = pz;
    this.gy = w.standHeight(px, pz, this.gy);
    const sp = moved / Math.max(dt, 1e-4);
    const mk = clamp(sp / Math.max(0.5, this.def.speed * 0.6), 0, 1);
    this.moveK += (mk - this.moveK) * (1 - Math.exp(-dt * 10));
    this.phase = (this.phase + moved * (this.def.stride || 1)) % 1;
    if (face && sp > 0.25) this.turn(Math.atan2(this.vel.x, this.vel.z), dt);
    if (this.col) {
      this.col.x = px;
      this.col.z = pz;
    }
    return moved;
  }
  stand(dt) {
    this.walk(0, 0, 0, dt, false);
  }
  turn(goal, dt, rate = this.def.turn || 7) {
    const d = wrapAngle(goal - this.facing);
    this.facing = wrapAngle(this.facing + Math.sign(d) * Math.min(Math.abs(d), rate * dt));
    return Math.abs(d);
  }
  faceTo(x, z, dt, rate) {
    return this.turn(Math.atan2(x - this.pos.x, z - this.pos.z), dt, rate);
  }

  // ---- every fixed step ------------------------------------------------------------------------------------------------
  update(dt) {
    const K = this.K, def = this.def;
    this.t += dt;
    this.time += dt;
    const a = this.act;
    if (this.state === 'pose') {
      // held for a still (the test hook): it stands as it was put
      def.tick?.(this, dt, K);
      this.placeSpheres();
      return;
    }
    if (a.name) {
      a.t += dt;
      if (a.t >= a.dur && this.alive) a.name = null;
    }
    if (!this.alive) {
      this.dying(dt);
      return;
    }
    if (this.enter) {
      this.entering(dt);
      def.tick?.(this, dt, K);
      this.placeSpheres();
      return;
    }
    this.cool = Math.max(0, this.cool - dt);
    const h = K.hero();
    const own = def.states?.[this.state];
    if (own) own(this, dt, K, h);
    else if (this.state === 'idle') {
      this.stand(dt);
      // a slow look about at the post
      this.turn(this.post.f + Math.sin(this.time * 0.37 + this.id) * 0.6, dt, 0.8);
      if (h && this.sees(h)) this.wake('sight');
    } else if (this.state === 'alert') {
      this.stand(dt);
      if (h) this.faceTo(h.pos.x, h.pos.z, dt, 12);
      if (this.t >= FOE.alert) this.go(def.first?.(this, K) || 'hunt');
    } else if (this.state === 'hunt') {
      if (!h) {
        this.stand(dt);
      } else {
        const dx = h.pos.x - this.pos.x, dz = h.pos.z - this.pos.z;
        const d = Math.hypot(dx, dz) || 1e-3;
        if (!def.hunt?.(this, dt, K, h, d)) {
          const at = def.attack;
          if (at && d < at.range && Math.abs(h.pos.y - this.pos.y) < 1.6) {
            this.stand(dt);
            const off = this.faceTo(h.pos.x, h.pos.z, dt, 10);
            if (this.cool <= 0 && off < 0.5) {
              this.go('attack');
              this.play('attack', at.dur);
              this.struck = false;
            }
          } else if (def.speed > 0) this.walk(dx / d, dz / d, def.speed * this.speedK, dt);
          else {
            this.stand(dt);
            this.faceTo(h.pos.x, h.pos.z, dt);
          }
        }
      }
    } else if (this.state === 'attack') {
      const at = def.attack;
      this.stand(dt);
      if (h && this.t < at.wind) this.faceTo(h.pos.x, h.pos.z, dt, 6);
      if (!this.struck && this.t >= at.wind) {
        this.struck = true;
        if (h) {
          const dx = h.pos.x - this.pos.x, dz = h.pos.z - this.pos.z;
          const d = Math.hypot(dx, dz);
          const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.facing));
          if (d < at.range + 0.35 && off < 1.1 && Math.abs(h.pos.y - this.pos.y) < 1.6) {
            if (h.hurt(at.dmg, this)) def.struck?.(this, h, K);
          }
        }
        K.emit('attack', this);
      }
      if (this.t >= at.dur) {
        this.cool = at.cool * (0.8 + rnd() * 0.4);
        this.go('hunt');
      }
    } else if (this.state === 'hurt') {
      this.walk(0, 0, 0, dt, false);
      if (this.t >= 0.26) this.go(this.awake ? this.back || 'hunt' : 'alert');
    }
    // the ground under it (a leap handles its own height)
    if (!this.air) {
      const dy = this.gy - this.pos.y;
      this.pos.y += dy * (1 - Math.exp(-dt * 18));
    }
    def.tick?.(this, dt, K);
    this.placeSpheres();
  }
  go(state) {
    this.state = state;
    this.t = 0;
  }

  /** the hit spheres' places in the world, from the body's place and facing */
  placeSpheres() {
    const c = Math.cos(this.facing), s = Math.sin(this.facing);
    const p = this.pos;
    const sp = this.spheres;
    for (let i = 0; i < sp.length; i++) {
      const q = sp[i];
      q.x = p.x + q.bx * c + q.bz * s;
      q.y = p.y + q.by;
      q.z = p.z - q.bx * s + q.bz * c;
    }
  }
  /** where an arrow is aimed: the weak spot (a full draw) or the middle of the body */
  aim(out, weak) {
    const sp = this.spheres;
    let s = sp[0];
    if (weak) {
      const want = this.def.aimPart;
      for (let i = 0; i < sp.length; i++) {
        if (sp[i].weak && !sp[i].off && (!want || sp[i].part === want)) {
          s = sp[i];
          break;
        }
      }
    }
    return out.set(s.x, s.y, s.z);
  }

  // ---- hurt and dead ---------------------------------------------------------------------------------------------------
  /** an arrow (or anything: { dmg, weak, part, x, y, z, dx, dy, dz, lit }) hit it. Returns { stick } for the bow. */
  hit(I) {
    const K = this.K, def = this.def;
    if (!this.alive || this.enter) return HIT_NO;
    const wasAwake = this.awake;
    this.awake = true;
    let how = null;
    const own = def.hit?.(this, I, K, wasAwake);
    if (own && typeof own === 'object') return own; // (the kind dealt with it: a boss's eye, a shell)
    if (own) how = own;
    else if (I.weak && (I.power ?? 1) >= FOE.weakPower) how = 'weak';
    else {
      this.hp -= I.dmg ?? 1;
      if (this.hp <= 0) how = 'body';
    }
    K.gore.spray(this.family, I.x, I.y, I.z, I.dx ?? 0, I.dy ?? 0, I.dz ?? 0, how ? 14 : 8);
    K.emit('hit', this, how);
    if (how) {
      this.die(how, I);
      return this.gone ? HIT_NO : HIT_STICK;
    }
    // it lives: a start, a step back, and it knows where she is
    if (!this.air) {
      this.back = wasAwake && this.def.keep?.includes(this.state) ? this.state : 'hunt';
      this.go('hurt');
      this.play('hurt', 0.3);
      this.vel.x += (I.dx ?? 0) * 2.2;
      this.vel.z += (I.dz ?? 0) * 2.2;
    }
    def.hurt?.(this, I, K);
    K.wakeNear(this.pos.x, this.pos.z, FOE.hitNoise, 'noise');
    return HIT_STICK;
  }
  /** it dies. how: 'body' (worn down), 'weak' (the weak spot), 'burn', 'blast', or a kind's own word */
  die(how = 'body', I = null) {
    if (!this.alive) return;
    const K = this.K;
    if (this.enter) {
      // killed as it came (a test's kill, a blast): it drops where it was
      this.enter = null;
      this.pitch = 0;
    }
    this.alive = false;
    this.how = how;
    this.dead = 0;
    this.state = 'dead';
    this.t = 0;
    this.act.name = null;
    this.air = 0;
    if (this.col) this.col.enabled = false;
    for (const s of this.spheres) s.off = true;
    this.dir = I ? Math.atan2(I.dx ?? 0, I.dz ?? 1) : this.facing + Math.PI;
    if (this.roster) this.roster.dead = true; // (the fight's record: a checkpoint puts the dead behind her)
    this.def.die?.(this, how, K, I);
    K.emit('die', this, how);
    K.wakeNear(this.pos.x, this.pos.z, FOE.killNoise, 'noise');
  }
  dying(dt) {
    const K = this.K;
    this.dead += dt;
    if (this.gone) return;
    // it settles onto the ground it died over
    const gy = K.world.standHeight(this.pos.x, this.pos.z, this.pos.y + 0.3);
    if (this.pos.y > gy) this.pos.y = Math.max(gy, this.pos.y - (2 + this.dead * 9) * dt);
    else this.pos.y = gy;
    this.vel.multiplyScalar(Math.max(0, 1 - dt * 6));
    this.moveK *= Math.max(0, 1 - dt * 8);
    this.def.tick?.(this, dt, K);
    if (this.fade > 0) {
      // too many bodies lie about: this one sinks away
      this.fade += dt;
      const k = 1 - clamp((this.fade - 0.01) / FOE.fade, 0, 1);
      this.rig.group.scale.setScalar((this.def.scale || 1) * Math.max(0.001, k));
      if (k <= 0) K.remove(this);
    }
  }

  // ---- every drawn frame ---------------------------------------------------------------------------------------------
  /** the bones as they are now (also called by the bow when an arrow sticks in a body) */
  pose() {
    if (this.still || this.gone) return;
    const P = this.P;
    P.clear();
    this.def.pose(this, P, this.B);
    this.rig.apply(P);
    this.place();
  }
  place() {
    const g = this.rig.group;
    snapToPixels(this.K.rig, this.pos, _snap);
    g.position.copy(_snap);
    g.rotation.set(this.pitch, this.facing, 0, 'YXZ');
    g.updateMatrixWorld(true);
  }
  draw() {
    const K = this.K;
    if (this.gone) return;
    const g = this.rig.group;
    const vis = K.inView(this.pos.x, this.pos.z, this.def.view ?? 5);
    g.visible = vis;
    if (this.pool) this.pool.move(this.pos.x, this.pos.z, this.facing, undefined, vis ? (this.alive ? 0.9 : 0.5) : 0);
    if (!vis) return;
    if (this.enter) this.drawEnter();
    if (!this.still) {
      this.pose();
      if (!this.alive && this.dead > (this.def.settle ?? FOE.settle) && !this.fade) {
        // the body is still now: skinned no more, its eyes out, no shadow pass of its own
        this.still = true;
        for (const m of this.glowMeshes) m.visible = false;
        for (const m of this.rig.meshes) m.mesh.layers.disable(LAYER_SHADOW);
      }
    } else if (this.fade > 0) this.place();
    this.def.draw?.(this, K);
  }
  /** a point on a bone, in the world (after pose) */
  point(bone, x, y, z, out = _v) {
    return this.rig.worldPoint(typeof bone === 'string' ? this.B[bone] : bone, x, y, z, out);
  }
}
const HIT_STICK = { stick: true };
const HIT_NO = { stick: false };

/** an action's envelope: in over `i` seconds, out over the last `o` */
export const env = (a, i = 0.08, o = 0.12) => (a.name ? sstep(0, i, a.t) * (1 - sstep(a.dur - o, a.dur, a.t)) : 0);
export { clamp, sstep, wrapAngle };
