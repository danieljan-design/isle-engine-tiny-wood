import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { makeVaryingMaterial } from '../../engine/material.js';
import { Particles } from '../../engine/particles.js';
import { hexToLinear } from '../../engine/palette.js';
import { HERO_MAT, cylinder, ellipsoid, insideCollider, wrapAngle, clamp } from '../crypt/hero-kit.js';
import { AFTER, AIM, FLAME_REACH } from './fight-registry.js';
import { losFor } from './foes-los.js';

// The archer's arrows (hero-elf.js, Q). The dark rework (Dec 4, docs/tinywood/fight.md): the bow kills.
//
//   const bow = makeArrows(ctx, 'elf');
//   bow.pick(from, facing, power, lit)   the best thing to aim at in a cone in front: a foe (world.foes), a world
//                                   target (world.targets), a berry or the lost bell (the old registries), or null.
//                                   A foe that is awake wins over things; lit: the arrow burns (beacons and the
//                                   webs only fire opens are aimed at only then, a cocoon's thread never then)
//   bow.loose(from, facing, pick, hero, { power, lit })   an arrow off the bow. power 0..1 is how far it was drawn:
//                                   harder, flatter, longer. lit: it burns (a flame on the head, a light with it)
//   bow.update(dt)   every fixed step        bow.draw()   every drawn frame
//   bow.quiver       { n, max }             bow.refill(n?)   bow.take()   bow.spent()   bow.clear()
//
// An arrow hits foes (their hit spheres: the body, and weak spots that kill at once), world targets (their onHit
// gets { lit, power, ... }), the ground and the wood. Line of sight (Dec 7, foes-los.js): an aimed arrow stops at and
// sticks in a big solid (a house stem, the stump, a rock) that stands between her and what she aimed at, and the aim
// likes a thing she can see better than one behind a solid. It sticks in what it hits and stays there: in a body it rides
// the bone it struck. Walk over a spent arrow to take it back. At most ARROW.world spent arrows lie about: the oldest
// fades. All arrows are one instanced mesh (one draw call), and nothing is allocated while they fly.
//
// Per-target rules (the leftovers, Dec 7), all optional, on a world target (world.targets):
//   aimReach    the auto aim considers it only this near (metres), whatever the draw: a totem does not pull a long
//               draw away from what she wants
//   reach, reachIf(from), farWeight
//               a far shot: past the draw's own reach the aim still takes it out to `reach` metres while
//               reachIf({ x, y, z, f, power, lit }) says yes (the long shot from the watch to Mossrock), weighed at
//               farWeight; the arrow then flies the whole way (it does not drop at the draw's reach)
//   aimAt(power, lit, out)
//               where on it the arrow is aimed (a Vector3 to write): the wardens' mark sends a weak draw wide
//   face [nx, ny, nz]
//               a flat face (a carved target): the arrow hits where it crosses the disc of radius r on that face,
//               not where it first enters the sphere, so onHit's x, y, z are the true place on the face
// Kinds with an arrow rule here as well as in fight-registry.js (AFTER): 'sac' (a lit arrow burns through and flies
// on, a plain one glances off the leathery skin), 'lantern' (it glances off; the lantern swings). A foe that is still
// arriving (foes-kit.js ENTER) is never aimed at or hit.
// World events (kind 'elf'): 'arrow' { phase: 'loose' | 'hit' | 'pickup' | 'empty', id, surface, lit, power, x, y, z },
// 'quiver' { n, max }.

export const ARROW = {
  reach: 13, reachFull: 30, // how far a snap shot and a full draw carry (metres); the aim's range too
  speed: 17, speedFull: 36, // metres a second off the string
  gravity: 5.5,
  cone: 0.62, // the aim cone's half angle (radians)
  aimAwake: 0.3, aimAsleep: 0.7, // the aim's weights: a foe counts as this much nearer than a thing (awake, asleep)
  quiver: 24,
  world: 40, // spent arrows kept in the world (the oldest fades)
  flying: 8, // and this many more slots for arrows in the air
  pickup: 0.85, // walk this near a spent arrow to take it back (metres)
  pickupWait: 0.5, // seconds after it lands before it can be taken
  bodyWait: 2.5, // an arrow in a foe: seconds after the foe dies before it can be pulled back out
  dmg: 1, dmgFull: 1.5, // a body hit's damage, snap shot to full draw
  weakAt: 0.9, // a draw this full is aimed at the weak spot (the eyes, the head)
  litBurn: 5, // seconds a lit arrow burns on after it sticks
  litDmg: 0.5, // a lit arrow's extra damage
  shrink: 0.35,
  // a thing that stands on a big solid (the beacon on the pine cone's back): the solid is looked for this far under
  // the aim, and an arrow aimed at the thing may skim up to `graze` metres under that solid's top (the solids are
  // flat-topped cylinders, the cone's back is round: without this a shot from the tower's foot stuck in thin air)
  perch: 2.6, graze: 1.2,
};
// buzz targets an arrow may also set off (by id): the Monastery's brass bell lost in the ferns rings from range
export const ARROW_IDS = new Set(['eggs:bell']);
/** what an arrow does after it hits a target, past fight-registry's AFTER: a word, or fn(arrow) -> word */
export const AFTER_MORE = { sac: (I) => (I.lit ? 'pass' : 'bounce'), lantern: 'bounce' };
const afterOf = (t, I) => {
  const r = t.after || AFTER[t.kind] || AFTER_MORE[t.kind] || 'stick';
  return typeof r === 'function' ? r(I, t) : r;
};

const FIRE = [hexToLinear('#fff0a8'), hexToLinear('#ffb040'), hexToLinear('#f0541c'), hexToLinear('#b02a10')];

function colour(g, light, blend) {
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    c[i * 3] = 0.5 + light;
    c[i * 3 + 1] = blend;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}

/** one arrow along +z, its tip at the origin (so a stuck arrow sits with its head in the bark) */
function arrowGeometry() {
  const parts = [];
  parts.push(colour(cylinder([0, 0, -0.62], [0, 0, -0.05], 0.011, 0.011, 4), 0.04, 0)); // the shaft (birch)
  parts.push(colour(cylinder([0, 0, -0.06], [0, 0, 0], 0.019, 0.001, 5), 0.12, 0.8)); // the head (pale, silvery)
  for (const [dx, dy] of [[0, 0.02], [-0.018, -0.011], [0.018, -0.011]]) {
    parts.push(colour(ellipsoid(0.005 + Math.abs(dx) * 0.6, 0.005 + Math.abs(dy) * 0.6, 0.05, dx, dy, -0.55, 5, 3), 0.1, 1)); // fletching
  }
  return mergeGeometries(parts, false);
}

export function makeArrows(ctx, kind = 'elf') {
  const { scene, world, engine } = ctx;
  const mat = makeVaryingMaterial({ ramp: 'tw.hero.elf.wood', ramp2: 'tw.hero.elf.fletch', ...HERO_MAT, outline: 0.8, lift: 0.14, snow: 0, wet: 0 });
  const geo = arrowGeometry();
  const CAP = ARROW.world + ARROW.flying;
  const mesh = new THREE.InstancedMesh(geo, mat, CAP);
  mesh.name = `tw:${kind}:arrows`;
  mesh.layers.enable(LAYER_SHADOW);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < CAP; i++) mesh.setMatrixAt(i, ZERO);
  let dirty = true;

  // the flames on lit arrows: a few glowing pixels each, written fresh every frame, and three small lights to share
  const fire = new Particles({ capacity: 96, lit: 0, name: `tw:${kind}:arrowfire` });
  scene.add(fire.points);
  const lights = [0, 1, 2].map((i) => {
    const l = engine.addLight({ pos: new THREE.Vector3(0, -50, 0), radius: 3.4, color: '#ff9a3c', intensity: 1.5, flicker: 0.25, night: false, seed: 31 + i * 7 });
    l.on = false;
    return l;
  });
  const nock = { on: false, pos: new THREE.Vector3() };

  const list = [];
  for (let i = 0; i < CAP; i++) {
    list.push({
      i, on: false, state: 'off', t: 0, life: 0, born: 0, target: null, hero: null,
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), aim: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1),
      wob: 0, wobV: 0, travel: 0, max: 0, reach: 0, power: 0, dmg: 1, lit: false, litT: 0, scale: 1,
      foe: null, bone: 0, lp: new THREE.Vector3(), ld: new THREE.Vector3(), passed: null, blunt: false, moved: true, skipA: null, skipB: null, perch: null, fromX: 0, fromZ: 0,
    });
  }
  let stamp = 0;
  const quiver = { n: ARROW.quiver, max: ARROW.quiver };
  const _p = new THREE.Vector3();
  const _q = new THREE.Vector3();
  const _d = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _m = new THREE.Matrix4();
  const _mi = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _z = new THREE.Vector3(0, 0, 1);
  // what a world target's onHit and a foe's hit are handed (one record, reused)
  const los = losFor(world);
  const INFO = { lit: false, power: 0, dmg: 1, weak: false, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, hero: null, fromX: 0, fromZ: 0, target: null, part: null, arrow: true };
  const PICK = { t: null, how: null };

  const posOf = (t, out) => {
    if (t.pos === undefined) return out.set(t.x, t.y ?? world.heightAt(t.x, t.z), t.z);
    const p = t.pos;
    if (Array.isArray(p)) return out.set(p[0], p[1], p[2]);
    return out.set(p.x, p.y ?? world.heightAt(p.x, p.z), p.z);
  };
  const powerLerp = (a, b, k) => a + (b - a) * clamp(k, 0, 1);

  // ---- the aim -----------------------------------------------------------------------------------------------------
  let bestT = null, bestS = Infinity, bestHow = null;
  const pickFrom = { x: 0, y: 0, z: 0, f: 0, reach: ARROW.reach, lit: false, power: 0 };
  let ex1 = null, ex2 = null; // things the aim passes over this time (a solid stands in the way)
  function score(t, how, k = 1) {
    if (t === ex1 || t === ex2) return;
    if (how === 'foe') t.aim(_p, false);
    else posOf(t, _p);
    const dx = _p.x - pickFrom.x, dz = _p.z - pickFrom.z, dy = _p.y - pickFrom.y;
    const dh = Math.hypot(dx, dz);
    let reach = pickFrom.reach, far = false;
    if (how === 'target') {
      if (t.aimReach !== undefined && t.aimReach < reach) reach = t.aimReach;
      if (dh > reach && t.reach > reach && (!t.reachIf || t.reachIf(pickFrom) !== false)) {
        reach = t.reach;
        far = true;
        if (t.farWeight !== undefined) k = t.farWeight;
      }
    }
    if (dh > reach || (!far && (dy > 9 || dy < -7))) return;
    const ang = dh < 0.4 ? 0 : Math.abs(wrapAngle(Math.atan2(dx, dz) - pickFrom.f));
    if (ang > ARROW.cone) return;
    const s = dh * (1 + ang * 1.6) * k;
    if (s < bestS) {
      bestS = s;
      bestT = t;
      bestHow = how;
    }
  }
  /** what an arrow may be aimed at */
  function candidates() {
    const foes = world.foes;
    if (foes) for (let i = 0; i < foes.length; i++) if (foes[i].alive && !foes[i].enter && !foes[i].def.noAim) score(foes[i], 'foe', foes[i].awake ? ARROW.aimAwake : ARROW.aimAsleep);
    const ts = world.targets?.list;
    if (ts) {
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i];
        if (t.enabled === false || t.cut === true) continue;
        const aim = t.aim === undefined ? AIM[t.kind] : t.aim;
        if (aim === false) continue;
        if (aim === 'lit' ? !pickFrom.lit : aim === 'plain' && pickFrom.lit) continue;
        // a beacon that burns already needs no arrow (and is the flame she just took her fire from)
        if (t.kind === 'beacon' && world.flames?.near(t.x, t.y, t.z, 0.8)) continue;
        // (a web that sags from one cut anchor: its other anchor is what she wants next)
        const w = t.weight ?? 1;
        score(t, 'target', t.of && t.of.cuts > 0 ? w * 0.5 : w);
      }
    }
    for (const t of world.tongueTargets || []) {
      if (!t || t.enabled === false || !t.pos) continue;
      if (t.arrow === false || !(t.kind === 'berry' || t.arrow === true)) continue;
      score(t, 'tongue');
    }
    for (const t of world.buzzTargets || []) {
      if (!t || t.enabled === false || !t.pos || !(ARROW_IDS.has(t.id) || t.arrow === true)) continue;
      score(t, 'buzz');
    }
    for (const t of world.arrowTargets || []) if (t && t.enabled !== false && t.pos) score(t, 'arrow');
  }

  /** the solids a thing sits in or against (a mark on the bark, an anchor on a stem): an arrow at it does not stop at them */
  let skipA = null, skipB = null, perch = null;
  function skips(t, how, at) {
    const m = how === 'foe' ? 0.2 : (t.r ?? 0.3) + 0.35;
    skipA = los.at(at.x, at.y, at.z, m);
    skipB = skipA ? los.at(at.x, at.y, at.z, m, skipA) : null;
    // (it stands over a solid, not in one: the arrow may skim the top of what it stands on)
    perch = null;
    if (how === 'target' && !skipA) perch = los.at(at.x, at.y - ARROW.perch, at.z, m)?.kind || null;
  }
  /** is the way from the bow to it clear of big solids */
  function open(t, how) {
    if (how === 'foe') t.aim(_p, false);
    else posOf(t, _p);
    skips(t, how, _p);
    return !los.hit(pickFrom.x, pickFrom.y, pickFrom.z, _p.x, _p.y, _p.z, skipA, skipB);
  }

  function free() {
    for (const a of list) if (!a.on) return a;
    // none free: the oldest spent arrow goes
    let old = null;
    for (const a of list) if (a.state !== 'fly' && (!old || a.born < old.born)) old = a;
    return old || list[0];
  }
  function spentCount() {
    let n = 0;
    for (const a of list) if (a.on && a.state !== 'fly') n++;
    return n;
  }
  function off(a) {
    a.on = false;
    a.state = 'off';
    a.foe = null;
    a.lit = false;
    a.target = null;
    mesh.setMatrixAt(a.i, ZERO);
    dirty = true;
  }
  function emitQuiver() {
    world.emit('quiver', { kind, n: quiver.n, max: quiver.max });
  }

  const api = {
    list,
    mesh,
    quiver,
    /** the foes module draws the arrows after it has posed its bodies (so an arrow in a body never lags a frame) */
    external: false,
    /** the best target in front of `from` facing f, or null. power 0..1 sets the reach; lit: the arrow burns. The result is reused. */
    pick(from, f, power = 1, lit = false) {
      pickFrom.lit = !!lit;
      bestT = null;
      bestS = Infinity;
      bestHow = null;
      pickFrom.x = from.x;
      pickFrom.y = from.y;
      pickFrom.z = from.z;
      pickFrom.f = f;
      pickFrom.power = power;
      pickFrom.reach = powerLerp(ARROW.reach, ARROW.reachFull, power);
      // the best thing she can see. Up to two that stand behind a solid are passed over; if all do, the first stands
      // (and the arrow sticks in the solid)
      ex1 = ex2 = null;
      let first = null, firstHow = null;
      for (let n = 0; n < 3; n++) {
        bestT = null;
        bestS = Infinity;
        bestHow = null;
        candidates();
        if (!bestT || open(bestT, bestHow)) break;
        if (!first) {
          first = bestT;
          firstHow = bestHow;
        }
        if (n === 0) ex1 = bestT;
        else ex2 = bestT;
        bestT = null;
      }
      ex1 = ex2 = null;
      if (!bestT && first) {
        bestT = first;
        bestHow = firstHow;
      }
      if (!bestT) return null;
      PICK.t = bestT;
      PICK.how = bestHow;
      return PICK;
    },
    /** is there a lit flame near enough to light an arrow at (x, y, z) */
    flameNear(x, y, z) {
      return world.flames?.near(x, y, z, FLAME_REACH) || null;
    },
    /** take an arrow from the quiver: false when it is empty */
    take() {
      if (quiver.n <= 0) return false;
      quiver.n--;
      emitQuiver();
      return true;
    },
    /** fill the quiver (or add n arrows) */
    refill(n) {
      quiver.n = n === undefined ? quiver.max : Math.min(quiver.max, quiver.n + n);
      emitQuiver();
      return quiver.n;
    },
    /** how many spent arrows lie about */
    spent: spentCount,
    /** take every arrow out of the world (tests, a reset) */
    clear() {
      for (const a of list) if (a.on) off(a);
    },
    /** the lit arrow on the string: its flame shows at p (null: none) */
    nockFire(p) {
      nock.on = !!p;
      if (p) nock.pos.copy(p);
    },
    /**
     * loose an arrow from `from` (a Vector3) facing f (radians) at a pick (or straight ahead).
     * o.power 0..1 (how far it was drawn), o.lit (it burns)
     */
    loose(from, f, pick, hero, o = null) {
      const power = clamp(o?.power ?? 0.35, 0, 1);
      const a = free();
      if (a.on) off(a);
      a.on = true;
      a.state = 'fly';
      a.t = 0;
      a.life = 0;
      a.born = ++stamp;
      a.wob = a.wobV = 0;
      a.hero = hero;
      a.foe = null;
      a.passed = null;
      a.blunt = false;
      a.scale = 1;
      a.power = power;
      a.lit = !!o?.lit;
      a.litT = 0;
      a.dmg = powerLerp(ARROW.dmg, ARROW.dmgFull, (power - 0.5) * 2) + (a.lit ? ARROW.litDmg : 0);
      a.reach = powerLerp(ARROW.reach, ARROW.reachFull, power);
      a.pos.copy(from);
      a.fromX = from.x; // where it left the bow (a foe may judge an arrow by how far it came: the Mother's silk)
      a.fromZ = from.z;
      a.travel = 0;
      const g = ARROW.gravity;
      const speed = powerLerp(ARROW.speed, ARROW.speedFull, power);
      a.target = null;
      a.how = null;
      a.skipA = a.skipB = null;
      a.perch = null;
      if (pick) {
        const t = pick.t;
        a.target = t;
        a.how = pick.how;
        const weak = power >= ARROW.weakAt;
        if (pick.how === 'foe') t.aim(a.aim, weak);
        else if (pick.how === 'target' && typeof t.aimAt === 'function') t.aimAt(power, a.lit, a.aim);
        else posOf(t, a.aim);
        let dx = a.aim.x - from.x, dz = a.aim.z - from.z, dy = a.aim.y - from.y;
        let T = Math.max(0.06, Math.hypot(dx, dz, dy) / speed);
        if (pick.how === 'foe' && t.vel) {
          // lead a foe that moves: where it will be when the arrow gets there
          a.aim.x += t.vel.x * T;
          a.aim.z += t.vel.z * T;
          dx = a.aim.x - from.x;
          dz = a.aim.z - from.z;
          T = Math.max(0.06, Math.hypot(dx, dz, dy) / speed);
        }
        a.vel.set(dx / T, (dy + 0.5 * g * T * T) / T, dz / T);
        a.max = T;
        // a far shot (a target's own reach): it flies the whole way
        if (pick.how === 'target' && t.reach !== undefined) a.reach = Math.max(a.reach, Math.hypot(dx, dz, dy) * 1.15 + 4);
        skips(t, pick.how, a.aim);
        a.skipA = skipA;
        a.skipB = skipB;
        a.perch = perch;
      } else {
        // straight ahead, a little up: an arc that ends where it meets something, or on the moss
        a.vel.set(Math.sin(f) * speed, 1.2 + 0.4 * power, Math.cos(f) * speed);
        a.max = 4;
      }
      a.dir.copy(a.vel).normalize();
      a.moved = true;
      world.emit('arrow', { kind, phase: 'loose', id: a.target?.id ?? null, lit: a.lit, power, x: from.x, y: from.y, z: from.z });
      return a;
    },
    update(dt) {
      const h = world.actor;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a.on) continue;
        if (a.state === 'fly') fly(a, dt);
        else rest(a, dt, h);
      }
    },
    draw() {
      let nf = 0, nl = 0;
      const t = world.time;
      if (nock.on) {
        nf = flame(nf, nock.pos, t, 1.1, 1);
        lightAt(nl++, nock.pos);
      }
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a.on) continue;
        if (a.foe) ride(a);
        if (a.moved || a.wob || a.state === 'fly' || a.state === 'fall' || a.state === 'fade') place(a);
        if (a.lit) {
          nf = flame(nf, a.pos, t + a.i, a.state === 'fly' ? 1 : 0.8, a.state === 'fly' ? 1 : 0);
          if (nl < lights.length) lightAt(nl++, a.pos);
        }
      }
      fire.setCount(nf);
      for (let i = nl; i < lights.length; i++) lights[i].on = false;
      if (dirty) {
        mesh.instanceMatrix.needsUpdate = true;
        dirty = false;
      }
    },
    get flying() {
      for (const a of list) if (a.on && a.state === 'fly') return true;
      return false;
    },
    /** arrows stuck in a foe let go (its body is going): they drop to the moss */
    release(foe) {
      for (const a of list) {
        if (a.on && a.foe === foe) {
          a.foe = null;
          drop(a, 0, 0);
        }
      }
    },
  };

  function lightAt(i, p) {
    const l = lights[i];
    l.on = true;
    l.pos.set(p.x, p.y + 0.12, p.z);
  }
  /** a lit arrow's flame: a pale core at the head, orange over it, a red tip that licks about (big: on the string and in flight) */
  function flame(n, p, t, k, big = 0) {
    if (n + 5 > fire.capacity) return n;
    const fl = Math.sin(t * 31) * 0.5 + Math.sin(t * 17.3) * 0.5;
    const z = ctx.rig && ctx.rig.ppu > 40 ? 2 : 1; // bigger pixels when the camera is close
    const h = 1 + 0.5 * big;
    fire.write(n++, p.x, p.y + 0.02, p.z, (2 + big) * z, 3, FIRE[0][0], FIRE[0][1], FIRE[0][2], 1.4 * k);
    fire.write(n++, p.x + 0.02 * fl, p.y + 0.09 * h, p.z, (2 + big) * z, 3, FIRE[1][0], FIRE[1][1], FIRE[1][2], 1.2 * k);
    fire.write(n++, p.x - 0.03 * fl, p.y + (0.16 + 0.02 * fl) * h, p.z + 0.01, (1 + big) * z, 0, FIRE[1][0], FIRE[1][1], FIRE[1][2], 1.0 * k);
    if (fl > 0.1 || big) fire.write(n++, p.x + 0.03 * fl, p.y + 0.22 * h, p.z, (1 + big) * z, 0, FIRE[2][0], FIRE[2][1], FIRE[2][2], 0.9 * k);
    if (big) fire.write(n++, p.x + 0.04 * fl, p.y + 0.42 + 0.03 * fl, p.z, z, 0, FIRE[3][0], FIRE[3][1], FIRE[3][2], 0.7 * k);
    return n;
  }

  function place(a) {
    _q.copy(a.dir);
    if (a.state !== 'fly' && a.wob) {
      // a stuck arrow quivers about its head
      _q.x += Math.cos(a.wob * 3) * a.wob * 0.25;
      _q.y += a.wob * 0.25;
      _q.normalize();
    }
    _quat.setFromUnitVectors(_z, _q);
    _m.compose(a.pos, _quat, _s.setScalar(a.scale));
    mesh.setMatrixAt(a.i, _m);
    a.moved = false;
    dirty = true;
  }

  /** an arrow in a body rides the bone it struck (after the foe was posed this frame) */
  function ride(a) {
    const f = a.foe;
    const R = f.rig;
    if (!R || f.gone) {
      a.foe = null;
      drop(a, 0, 0);
      return;
    }
    R.worldPoint(a.bone, a.lp.x, a.lp.y, a.lp.z, a.pos);
    R.worldPoint(a.bone, a.lp.x + a.ld.x * 0.3, a.lp.y + a.ld.y * 0.3, a.lp.z + a.ld.z * 0.3, _d);
    _d.sub(a.pos);
    if (_d.lengthSq() > 1e-8) a.dir.copy(_d.normalize());
    if (!f.alive && f.dead > 0) {
      // a body on the ground: its arrows stand up out of it, never under it or along the moss
      const k = clamp((f.dead - 0.25) * 2, 0, 1);
      const low = (f.pos?.y ?? a.pos.y) + 0.1;
      if (a.pos.y < low) a.pos.y += (low - a.pos.y) * k;
      if (a.dir.y > -0.45) {
        a.dir.y += (-0.45 - 0.5 * Math.max(0, a.dir.y) - a.dir.y) * k;
        a.dir.normalize();
      }
    }
    a.moved = true;
  }
  /** stick an arrow into a foe's body: its place on the bone it struck (bind space), so it follows the body */
  function stickIn(a, foe, bone) {
    const R = foe.rig;
    if (!R || !R.K) return false;
    foe.pose?.(); // the bones as they are now (a foe off screen was not posed this frame)
    R.group.updateMatrixWorld(true);
    _mi.copy(R.group.matrixWorld).invert();
    _m.fromArray(R.K, bone * 16).invert();
    a.lp.copy(a.pos).applyMatrix4(_mi).applyMatrix4(_m);
    _d.copy(a.pos).addScaledVector(a.dir, 0.3).applyMatrix4(_mi).applyMatrix4(_m);
    a.ld.copy(_d).sub(a.lp).normalize();
    a.foe = foe;
    a.bone = bone;
    return true;
  }

  /** the thing in the way at (x, y, z): a collider ('wood'), the ground (its surface), or null */
  function blocked(x, y, z) {
    const h = world.standHeight ? world.standHeight(x, z, y + 0.05) : world.heightAt(x, z);
    if (y <= h + 0.01) return world.surfaceAt?.(x, z, y) || 'moss';
    for (const c of world.colliders) {
      if (c.enabled === false || c.kind === 'hero' || c.kind === 'foe') continue;
      if (c.top !== undefined && c.top < y) continue;
      if (insideCollider(c, x, z, 0)) return 'wood';
    }
    return null;
  }
  /** an aimed arrow stops early on the ground (it flies over the little things in between) and in a big solid (fly) */
  function blockedGround(p) {
    const gh = world.heightAt(p.x, p.z);
    return p.y <= gh + 0.01 ? world.surfaceAt?.(p.x, p.z, p.y) || 'moss' : null;
  }

  /** the foe (and which of its spheres) the arrow's tip is inside, weak spots first */
  let hitFoe = null, hitSphere = null;
  function foeAt(p) {
    hitFoe = null;
    hitSphere = null;
    const foes = world.foes;
    if (!foes) return false;
    for (let i = 0; i < foes.length; i++) {
      const f = foes[i];
      if (!f.alive) continue;
      const dx = p.x - f.pos.x, dz = p.z - f.pos.z;
      const rr = f.reachR + 0.3;
      if (dx * dx + dz * dz > rr * rr) continue;
      const sp = f.spheres;
      for (let k = 0; k < sp.length; k++) {
        const s = sp[k];
        if (s.off) continue;
        const ex = p.x - s.x, ey = p.y - s.y, ez = p.z - s.z;
        if (ex * ex + ey * ey + ez * ez > s.r * s.r) continue;
        if (!hitSphere || (s.weak && !hitSphere.weak)) {
          hitFoe = f;
          hitSphere = s;
        }
      }
      if (hitFoe) return true;
    }
    return false;
  }
  const _f = new THREE.Vector3();
  /** the target the arrow meets between q (where it was) and p (where it is now); a face is met where it is crossed (_f) */
  function targetAt(p, skip, q) {
    const ts = world.targets?.list;
    if (!ts) return null;
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      if (t.enabled === false || t === skip) continue;
      const ex = p.x - t.x, ey = p.y - t.y, ez = p.z - t.z;
      if (t.face && q) {
        // a flat face: the segment q to p crosses its plane inside the disc
        const n = t.face;
        const sp = ex * n[0] + ey * n[1] + ez * n[2];
        const sq = (q.x - t.x) * n[0] + (q.y - t.y) * n[1] + (q.z - t.z) * n[2];
        if (sq < 0 || sp > 0 || sq === sp) continue; // (only from the front)
        const k = sq / (sq - sp);
        _f.set(q.x + (p.x - q.x) * k, q.y + (p.y - q.y) * k, q.z + (p.z - q.z) * k);
        const fx = _f.x - t.x, fy = _f.y - t.y, fz = _f.z - t.z;
        if (fx * fx + fy * fy + fz * fz <= t.r * t.r) return t;
        continue;
      }
      if (ex * ex + ey * ey + ez * ez <= t.r * t.r) return t;
    }
    return null;
  }

  function info(a, at) {
    INFO.lit = a.lit;
    INFO.power = a.power;
    INFO.dmg = a.dmg;
    INFO.weak = false;
    INFO.x = at.x;
    INFO.y = at.y;
    INFO.z = at.z;
    INFO.dx = a.dir.x;
    INFO.dy = a.dir.y;
    INFO.dz = a.dir.z;
    INFO.hero = a.hero;
    INFO.fromX = a.fromX;
    INFO.fromZ = a.fromZ;
    INFO.target = null;
    INFO.part = null;
    return INFO;
  }

  function fly(a, dt) {
    a.t += dt;
    // sub-steps so a fast arrow never skips through a thin stem or a small body
    const n = Math.max(1, Math.ceil((a.vel.length() * dt) / 0.12));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      a.vel.y -= ARROW.gravity * h;
      _p.copy(a.pos).addScaledVector(a.vel, h);
      a.travel += a.vel.length() * h;
      a.dir.copy(a.vel).normalize();
      if (a.t > 0.03) {
        if (foeAt(_p)) {
          hitAFoe(a, _p, hitFoe, hitSphere);
          return;
        }
        // (one arrow cuts one thing: after it has cut a thread or an anchor it flies on, but cuts nothing more)
        const t = a.blunt ? null : targetAt(_p, a.passed, a.pos);
        if (t && hitATarget(a, t.face ? _f : _p, t)) return;
      }
      // the old registries (a berry, the lost bell): the arrow arrives when its flight is done
      if (a.target && a.how !== 'foe' && a.how !== 'target' && a.t >= a.max - 1e-4) {
        hitOld(a);
        return;
      }
      if (a.t > 0.06) {
        const aimed = a.target && a.t < a.max;
        let what = aimed ? blockedGround(_p) : blocked(_p.x, _p.y, _p.z);
        if (!what && aimed) {
          // a big solid between her and what she aimed at: the arrow stops in it
          const c = los.at(_p.x, _p.y, _p.z, 0, a.skipA, a.skipB);
          if (c && !(a.perch && c.kind === a.perch && c.top !== undefined && c.top - _p.y < ARROW.graze)) what = los.surface(c);
        }
        if (what) {
          stick(a, _p, what);
          return;
        }
      }
      a.pos.copy(_p);
      if (a.travel > a.reach + 2 || a.t > Math.max(5, a.max + 1.5)) {
        // the end of its reach: it falls to the moss
        drop(a, a.vel.x * 0.3, a.vel.z * 0.3);
        return;
      }
    }
    if (a.lit && Math.random() < 0.5) ctx.fx?.sparks?.(a.pos.x, a.pos.y, a.pos.z, EMBER);
  }
  const EMBER = { n: 1, color: FIRE[1], color2: FIRE[2], speed: 0.3, up: 0.4, life: 0.4, gravity: 0.6, glow: 1.2 };

  function hitAFoe(a, at, foe, sphere) {
    a.pos.copy(at);
    const I = info(a, at);
    I.weak = !!sphere.weak;
    I.part = sphere.part || null;
    I.target = foe;
    let res = null;
    try {
      res = foe.hit(I);
    } catch (e) {
      console.error(`[tinywood] foe "${foe.kind}" failed on a hit:`, e);
    }
    world.emit('arrow', { kind, phase: 'hit', id: foe.id, surface: 'foe', foe: foe.kind, weak: I.weak, lit: a.lit, power: a.power, x: at.x, y: at.y, z: at.z });
    a.target = null;
    if (res && res.bounce) {
      // a shell that turns arrows: it glances off and drops
      ctx.fx?.dust?.(at.x, at.y, at.z, 4);
      drop(a, -a.vel.x * 0.14, -a.vel.z * 0.14, 2.2);
      return;
    }
    if (res && res.stick !== false && stickIn(a, foe, sphere.bone ?? 0)) {
      // in to a third of its shaft
      a.state = 'stuck';
      a.life = 0;
      a.wob = 0.3;
      a.wobV = 0;
      a.lp.addScaledVector(a.ld, 0.14);
      return;
    }
    // nothing left to stick in (it burst): the arrow tumbles on and drops
    drop(a, a.vel.x * 0.15, a.vel.z * 0.15);
  }

  /** a world target (world.targets): its onHit, then stick, pass on through, or bounce off. True when the flight ends. */
  function hitATarget(a, at, t) {
    const I = info(a, at);
    I.target = t;
    const was = t.enabled !== false && t.cut !== true;
    let r;
    try {
      r = t.onHit?.(I);
    } catch (e) {
      console.error(`[tinywood] arrow target "${t.id ?? t.kind}" failed:`, e);
    }
    const after = r === 'stick' || r === 'pass' || r === 'bounce' ? r : afterOf(t, I);
    world.emit('arrow', { kind, phase: 'hit', id: t.id ?? null, surface: 'target', target: t.kind ?? null, lit: a.lit, power: a.power, x: at.x, y: at.y, z: at.z });
    if (after === 'pass') {
      // it cuts through and flies on (a thread, a rope, a web's anchor). If that did something (the target is done
      // with: cut or switched off) the arrow has done its work and cuts nothing more on its way
      a.passed = t;
      if (was && (t.enabled === false || t.cut === true)) a.blunt = true;
      if (a.target === t) {
        a.target = null;
        a.max = 0;
      }
      return false;
    }
    a.pos.copy(at);
    a.target = null;
    if (after === 'bounce') {
      ctx.fx?.dust?.(at.x, at.y, at.z, 4);
      drop(a, -a.vel.x * 0.12, -a.vel.z * 0.12, 1.2);
      return true;
    }
    a.state = 'stuck';
    a.life = 0;
    a.wob = 0.35;
    a.wobV = 0;
    if (a.lit && t.kind === 'beacon') a.lit = false; // its fire went into the beacon
    a.moved = true;
    return true;
  }

  /** the old registries: a berry falls, the lost bell rings, then the arrow glances off and drops */
  function hitOld(a) {
    const t = a.target;
    const at = a.aim;
    a.pos.copy(at);
    try {
      if (a.how === 'tongue') t.onGrab?.(a.hero, { x: at.x, y: at.y, z: at.z, arrow: true });
      else if (a.how === 'buzz') t.onBuzz?.(a.hero, { arrow: true });
      else (t.onArrow || t.onHit)?.(a.hero, { x: at.x, y: at.y, z: at.z });
    } catch (e) {
      console.error(`[tinywood] arrow target "${t.id}" failed:`, e);
    }
    ctx.fx?.dust?.(at.x, at.y, at.z, 4);
    world.emit('arrow', { kind, phase: 'hit', id: t.id ?? null, surface: 'target', lit: a.lit, power: a.power, x: at.x, y: at.y, z: at.z });
    a.target = null;
    drop(a, -a.vel.x * 0.12, -a.vel.z * 0.12, 1.2);
  }

  /** it sticks in the ground or the wood: the head a little in */
  function stick(a, at, surface) {
    a.state = 'stuck';
    a.life = 0;
    a.pos.copy(at).addScaledVector(a.dir, 0.05);
    a.wob = 0.35;
    a.wobV = 0;
    a.target = null;
    a.moved = true;
    const fx = ctx.fx;
    if (surface === 'wood') fx?.dust?.(at.x, at.y, at.z, 5);
    else fx?.ring?.(surface, at.x, at.y, at.z, 5, 0.45);
    world.emit('arrow', { kind, phase: 'hit', id: null, surface, lit: a.lit, power: a.power, x: at.x, y: at.y, z: at.z });
  }
  /** it drops to the moss and lies there */
  function drop(a, vx, vz, vy = 0) {
    a.state = 'fall';
    a.life = 0;
    a.target = null;
    a.vel.set(vx, vy, vz);
    a.moved = true;
  }

  /** a spent arrow: quivering, falling, lying, burning down, waiting to be taken back, fading when too many lie about */
  function rest(a, dt, h) {
    a.life += dt;
    if (a.wob || a.wobV) {
      a.wobV += (-a.wob * 260 - a.wobV * 9) * dt;
      a.wob += a.wobV * dt;
      if (Math.abs(a.wob) < 0.002 && Math.abs(a.wobV) < 0.05) {
        a.wob = a.wobV = 0;
        a.moved = true;
      }
    }
    if (a.lit) {
      a.litT += dt;
      if (a.litT > ARROW.litBurn) a.lit = false;
    }
    if (a.state === 'fall') {
      a.vel.y -= 14 * dt;
      _p.copy(a.pos).addScaledVector(a.vel, dt);
      const gh = world.standHeight ? world.standHeight(_p.x, _p.z, a.pos.y + 0.05) : world.heightAt(_p.x, _p.z);
      if (_p.y <= gh + 0.03) {
        _p.y = gh + 0.03;
        a.state = 'lying';
        a.dir.set(a.vel.x, 0, a.vel.z);
        if (a.dir.lengthSq() < 1e-4) a.dir.set(Math.cos(a.i * 2.4), 0, Math.sin(a.i * 2.4));
        a.dir.normalize();
        a.vel.set(0, 0, 0);
        a.life = 0;
      } else a.dir.lerp(_up.set(a.vel.x, -6, a.vel.z).normalize(), Math.min(1, dt * 6)).normalize();
      a.pos.copy(_p);
      a.moved = true;
      return;
    }
    if (a.state === 'fade') {
      a.scale = clamp(1 - a.life / ARROW.shrink, 0, 1);
      if (a.scale <= 0) off(a);
      return;
    }
    // taken back: the archer walks over it (never out of something still alive)
    if (h && h.kind === kind && a.life > ARROW.pickupWait && quiver.n < quiver.max && !(a.foe && (a.foe.alive || !(a.foe.dead > ARROW.bodyWait))) && !h.dead) {
      const dx = h.pos.x - a.pos.x, dz = h.pos.z - a.pos.z;
      if (dx * dx + dz * dz < ARROW.pickup * ARROW.pickup && Math.abs(h.pos.y - a.pos.y) < 1.8) {
        quiver.n++;
        world.emit('arrow', { kind, phase: 'pickup', id: null, x: a.pos.x, y: a.pos.y, z: a.pos.z });
        emitQuiver();
        off(a);
        return;
      }
    }
    // too many lie about: the oldest fades
    if (a.born <= stamp - ARROW.world) {
      a.state = 'fade';
      a.life = 0;
      a.foe = null;
    }
  }
  return api;
}
