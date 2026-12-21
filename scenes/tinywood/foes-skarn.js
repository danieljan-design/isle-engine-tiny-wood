import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hexToLinear } from '../../engine/palette.js';
import { SkinRig, ellipsoid, capsule, cylinder, cube, warp, TAU } from '../crypt/hero-kit.js';
import { RAMP, FOE, foeMat, eyeMat, top, clamp, sstep } from './foes-kit.js';
import { buildOrc, orcMaterials, orcPose, common as orc } from './foes-orc.js';

// Skarn Half-Jaw on his stag beetle (the bosses and foes pass, Dec 7; docs/tinywood/fight.md). The Ashmaw chief:
// bigger than a brute, half his jaw black iron, a horned iron cap (one antler whole, one broken: the Ashmaw sign), a
// long hooked blade. He rides a stag beetle the size of a cart: a glossy black-brown shell that turns arrows with a
// spark, great antler jaws. Two foe kinds: `skarn` (the target) and `beetle` (his mount; spawning skarn spawns it).
//
// The fight:
//   The beetle turns slowly to face the archer, paws the ground and lowers its jaws for BEETLE.paw seconds (the
//   warning), then charges in a straight line. If it connects she is tossed and loses two hearts. It cannot turn in a
//   charge: step aside. It stops on a house stem, a rock or a wall (and is stunned for a moment) or at the end of its
//   run. Arrows glance off its shell ('clang'); a hit only staggers it briefly.
//   Skarn is the target. A body shot takes the arrow's own damage; a drawn arrow in the head takes SKARN.head. He cuts
//   at her with the hooked blade if she stands at the beetle's side. At half health he sounds his horn: every orc
//   asleep within SKARN.hornR wakes.
//   (the final round, fixer A: he fell in 15 s to a player who aims) His guard: while the beetle stands, lines up or
//   paws he sits low behind the hooked blade, and an arrow that comes at him from the front (SKARN.guard.arc) glances
//   off his iron with a spark ('guard'); a shot from his flank or his back lands. The guard is down from the start
//   of a charge until SKARN.guard.open seconds after the beetle has stopped (it has run past her, so she is behind him, or it has hit a wall and is stunned): that
//   is when to shoot. An arrow that hurts him makes him duck under his cap for SKARN.guard.duck seconds, shut on every
//   side: one arrow a pass. After the horn the beetle charges in pairs (a short breath between, each with its own
//   warning) and his guard only drops on the second run (a crash on the first run stuns the beetle, not his guard). The log trap and any blast go through the guard.
//   When he dies he is thrown from the saddle, the beetle bolts (it runs from her and is gone), and his iron jaw is
//   left on the ground: a marker to pick up (the handle's `trophy`).
//
// The handle (foes.js: api.skarn, __tinywoodFoes.skarn): { foe, beetle, hp, hpMax, dead, guard (his blade is up),
// trophy ({ x, y, z } or null), wake() }.
// World events: 'boss' { id: 'skarn', what: 'wake' | 'hit' | 'horn' | 'guard' | 'death', hp, hpMax, x, y, z } (death
// also has trophy: { x, y, z }; 'guard' is an arrow turned by his iron, at most one every SKARN.guard.tell seconds),
// and 'foe' { phase: 'paw' | 'charge' | 'clang' | 'crash' | 'balk' | 'toss' | 'horn' | 'bolt' | 'guard' } from the
// beetle and from him.

export const SKARN = {
  scale: 1.55,
  // (the final round: the head was 4, three arrows and he was dead; with one arrow a pass it is 2, 3 if the arrow burns)
  // (Dec 8: health 10 to 14. With the opening eased every pass lands: five passes were over in 38 s, six in 40, and
  // seven take a player who misses none about 50)
  hpMax: 14, head: 2, // what a drawn arrow in the head takes (a body shot: the arrow's own 1 to 1.5)
  // his guard: the front arc it covers (radians each side of where he faces), how long it stays down after the beetle
  // stops, how long he ducks after an arrow hurts him, and how often the 'guard' boss event is sent
  // (Dec 8: the arc was 1.25 and the opening 1.5 s, too tight for a full draw after a sidestep; a flank shot lands now)
  guard: { arc: 0.9, open: 2.4, duck: 2.4, tell: 6 },
  sight: 15,
  // (Dec 8: the horn at 0.6 of his health, not 0.5: the paired charges are the longer half of the fight)
  hornAt: 0.6, hornR: 30, // at this share of his health he sounds the horn; orcs asleep this near wake
  slash: { range: 2.5, wind: 0.35, dur: 0.8, dmg: 1, cool: 1.8 },
  throw: 3.4, // how hard he is thrown when he dies (metres a second, fading)
};
export const BEETLE = {
  scale: 1.55, // the size of a cart: a shell 3 m long, 5 m to the points of its jaws
  turn: 1.15, // radians a second: slow
  walk: 1.7, keep: 8, // it walks in until it is this near, then holds and lines up
  aim: 0.12, // it charges when it faces her within this (radians)
  reach: 22, // and she is within this
  paw: 0.8, // the warning before a charge (seconds)
  speed: 9.5, over: 5, runMin: 8, runMax: 22, // a charge: how fast, how far past her, the shortest and longest run
  hitR: 1.5, dmg: 2, toss: 5.5, tossUp: 6.5, // what a charge does to her
  recover: 0.9, cool: 1.5, crash: 1.6,
  again: 0.3, // after the horn it charges in pairs: the breath before it lines up for the second run
  stagger: 0.45, staggerCool: 2.5,
  bolt: 8.5, boltFor: 9,
};
const SADDLE = { y: 1.24, z: 0.08 }; // where he sits (the beetle's own space, before its scale)
const SEAT = 0.44; // his hips over his own feet (unit height: the saddle carries him there)

// ---- the beetle ------------------------------------------------------------------------------------------------------
const BLEGS = [{ a: 0.75, hz: 0.62 }, { a: 1.5, hz: 0.12 }, { a: 2.3, hz: -0.45 }];
let BM = null;
function beetleMaterials() {
  const O = orcMaterials();
  return (BM ||= {
    shell: foeMat(RAMP.shell, RAMP.bone, { lift: 0.05, skyK: 0.5, wet: 0.9, speckle: 0.15 }),
    eye: eyeMat(RAMP.eyeGold, [0.9, 0.55, 0.12], 0.06),
    hide: O.skin,
    fur: O.fur,
  });
}
function buildBeetle(Mt) {
  const R = new SkinRig('foe-beetle');
  R.bone('body', null, 0, 0.62, 0);
  R.bone('head', 'body', 0, 0.6, 0.95);
  for (const [s, k] of [['L', 1], ['R', -1]]) R.bone('jaw' + s, 'head', k * 0.2, 0.56, 1.25);
  const legs = [];
  for (let i = 0; i < 3; i++) {
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      const dx = k * Math.sin(BLEGS[i].a), dz = Math.cos(BLEGS[i].a);
      const hip = [k * 0.42, 0.44, BLEGS[i].hz];
      const at = (d, y) => [hip[0] + dx * d, y, hip[2] + dz * d];
      const L = { i, s, k, dx, dz, hip, knee: at(0.56, 0.84), foot: at(1.0, 0.02), leg: `leg${i}${s}`, shin: `shin${i}${s}` };
      R.bone(L.leg, 'body', ...hip);
      R.bone(L.shin, L.leg, ...L.knee);
      legs.push(L);
    }
  }
  const gloss = (k = 0.2, rib = 0) => (x, y, z, nx, ny) => k * clamp(ny, 0, 1) ** 2 + rib * Math.sin(x * 30) * clamp(ny, 0, 1) - 0.1 * clamp(-ny, 0, 1);
  // the wing cases: one great glossy dome, ribbed along its length, a seam down the middle
  const shell = warp(ellipsoid(0.76, 0.54, 1.04, 0, 0.74, -0.4, 18, 12), (v) => {
    if (v.y < 0.58) v.y = 0.58 - (0.58 - v.y) * 0.45; // flat underneath
    const up = clamp((v.y - 0.74) / 0.54, 0, 1);
    v.y -= 0.04 * up * Math.exp(-(v.x * v.x) / 0.003);
  });
  R.add(shell, Mt.shell, 'body', { light: gloss(0.15, 0.04) });
  // the shield over the shoulders, a knob at each corner
  const shield = warp(ellipsoid(0.64, 0.42, 0.46, 0, 0.74, 0.66, 14, 9), (v) => {
    if (v.y < 0.56) v.y = 0.56 - (0.56 - v.y) * 0.45;
  });
  R.add(shield, Mt.shell, 'body', { light: gloss(0.16) });
  for (const k of [1, -1]) R.add(cylinder([k * 0.42, 1.0, 0.72], [k * 0.56, 1.22, 0.9], 0.07, 0.01, 5), Mt.shell, 'body', { light: 0.1 });
  R.add(ellipsoid(0.56, 0.2, 0.9, 0, 0.5, -0.1, 10, 4), Mt.shell, 'body', { light: -0.14 }); // the underside
  // the head: low and square, small amber eyes
  R.add(ellipsoid(0.36, 0.23, 0.32, 0, 0.58, 1.1, 10, 7), Mt.shell, 'head', { light: gloss(0.1) });
  for (const k of [1, -1]) {
    R.add(ellipsoid(0.038, 0.036, 0.036, k * 0.3, 0.66, 1.23, 5, 4), Mt.eye, 'head');
    R.add(cylinder([k * 0.18, 0.72, 1.3], [k * 0.4, 0.95, 1.62], 0.016, 0.006, 4), Mt.shell, 'head', { light: 0.1 }); // a feeler
  }
  // the antler jaws: each a long beam that sweeps out and back in to a point, tines on its inner edge
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const p = [[k * 0.2, 0.56, 1.28], [k * 0.54, 0.62, 1.76], [k * 0.58, 0.7, 2.22], [k * 0.24, 0.78, 2.66]];
    const J = { light: top(0.02, 0.1) };
    R.add(cylinder(p[0], p[1], 0.11, 0.09, 6), Mt.shell, 'jaw' + s, J);
    R.add(cylinder(p[1], p[2], 0.09, 0.07, 6), Mt.shell, 'jaw' + s, J);
    R.add(cylinder(p[2], p[3], 0.07, 0.01, 6), Mt.shell, 'jaw' + s, J);
    R.add(ellipsoid(0.1, 0.1, 0.1, ...p[1], 5, 4), Mt.shell, 'jaw' + s, J);
    R.add(ellipsoid(0.08, 0.08, 0.08, ...p[2], 5, 4), Mt.shell, 'jaw' + s, J);
    R.add(cylinder(p[1], [k * 0.24, 0.68, 1.92], 0.06, 0.008, 5), Mt.shell, 'jaw' + s, { light: 0.1 });
    R.add(cylinder(p[2], [k * 0.3, 0.76, 2.3], 0.05, 0.008, 5), Mt.shell, 'jaw' + s, { light: 0.1 });
    R.add(cylinder([k * 0.57, 0.66, 2.0], [k * 0.78, 0.74, 2.12], 0.04, 0.006, 4), Mt.shell, 'jaw' + s, { light: 0.08 });
  }
  // the legs: thick, armoured, spurred
  for (const L of legs) {
    R.add(capsule(L.hip, L.knee, 0.085, 6, 1), Mt.shell, L.leg, { light: top(-0.02, 0.1) });
    R.add(ellipsoid(0.1, 0.09, 0.1, ...L.knee, 5, 4), Mt.shell, L.leg, { light: 0.06 });
    R.add(cylinder(L.knee, L.foot, 0.07, 0.022, 6), Mt.shell, L.shin, { light: top(0.0, 0.08) });
    const m = [(L.knee[0] + L.foot[0]) / 2, (L.knee[1] + L.foot[1]) / 2, (L.knee[2] + L.foot[2]) / 2];
    R.add(cylinder(m, [m[0] + L.dx * 0.16, m[1] + 0.02, m[2] + L.dz * 0.16], 0.03, 0.004, 4), Mt.shell, L.shin, { light: 0.12 });
    R.add(cylinder(L.foot, [L.foot[0] + L.dx * 0.12, 0.0, L.foot[2] + L.dz * 0.12 + 0.05], 0.022, 0.004, 4), Mt.shell, L.shin, { light: 0.1 });
  }
  // the saddle: a hide pad on rat fur, a high back, girths down the shell, skulls hung at its side, a rag on a pole
  R.add(ellipsoid(0.5, 0.07, 0.52, 0, 1.19, 0.06, 9, 3), Mt.fur, 'body', { light: top(-0.02, 0.08) });
  R.add(ellipsoid(0.36, 0.08, 0.4, 0, SADDLE.y - 0.03, SADDLE.z, 9, 4), Mt.hide, 'body', { blend: 1, light: top(-0.04, 0.1) });
  R.add(warp(cube(0.56, 0.42, 0.09, 0, 1.4, -0.32, -0.25, 0, 0), (v) => { if (v.y > 1.45) v.x *= 0.7; }), Mt.hide, 'body', { blend: 1, light: -0.08 });
  for (const k of [1, -1]) {
    R.add(cube(0.07, 0.66, 0.13, k * 0.66, 0.92, 0.1, 0, 0, k * 0.62), Mt.hide, 'body', { blend: 1, light: -0.12 });
    R.add(cylinder([k * 0.28, 1.5, -0.34], [k * 0.3, 1.72, -0.4], 0.035, 0.006, 4), Mt.shell, 'body', { blend: 1, light: 0.0 }); // a bone spike on the back rest
  }
  for (const [x, y, z] of [[0.62, 0.98, -0.2], [0.68, 0.86, 0.0], [-0.64, 0.94, -0.24]]) {
    R.add(ellipsoid(0.085, 0.09, 0.1, x, y, z, 6, 5), Mt.shell, 'body', { blend: 1, light: -0.04 });
    R.add(ellipsoid(0.03, 0.03, 0.02, x + Math.sign(x) * 0.07, y + 0.01, z + 0.04, 4, 3), Mt.shell, 'body', { light: -0.3 });
  }
  R.add(cylinder([-0.3, 1.2, -0.5], [-0.38, 2.55, -0.72], 0.03, 0.022, 5), Mt.hide, 'body', { blend: 1, light: -0.1 });
  const rag = warp(cube(0.5, 0.6, 0.02, -0.11, 2.2, -0.68), (v) => {
    if (v.y < 2.0) v.y += 0.09 * Math.sin(v.x * 23) + 0.05 * Math.sin(v.x * 51 + 1);
    v.z += 0.05 * Math.sin(v.x * 9 + v.y * 4);
  });
  R.add(rag, Mt.fur, 'body', { blend: 1, light: (x, y) => 0.1 + 0.25 * (y - 2.2) });
  // every sphere is shell: low, so an arrow at the rider passes over them
  const spheres = [
    { bone: 'body', x: 0, y: 0.62, z: -0.1, r: 0.62, part: 'shell' },
    { bone: 'body', x: 0, y: 0.62, z: -0.85, r: 0.62, part: 'shell' },
    { bone: 'body', x: 0, y: 0.62, z: 0.62, r: 0.55, part: 'shell' },
    { bone: 'head', x: 0, y: 0.56, z: 1.3, r: 0.42, part: 'shell' },
    { bone: 'head', x: 0, y: 0.64, z: 2.05, r: 0.42, part: 'shell' },
  ];
  return { R, legs, spheres };
}
function beetlePose(f, P, B) {
  const legs = f.parts.legs, d = f.data, t = f.time;
  const m = Math.max(f.moveK, d.runK);
  const low = d.lowK, paw = d.pawK, crash = d.crashK, stag = d.stagK;
  const shake = crash * Math.sin(t * 26) * (1 - sstep(0.2, 1, d.crashT));
  const bob = Math.sin(t * 2) * 0.008 + 0.035 * Math.sin(f.phase * TAU * 2) * m;
  d.bob = bob - 0.05 * low;
  P.t(B.body, 0, d.bob - 0.1 * crash, -0.12 * paw + 0.1 * shake);
  P.r(B.body, 0.1 * low - 0.06 * paw + 0.05 * stag, 0.05 * shake, 0.04 * Math.sin(f.phase * TAU) * m + 0.06 * stag);
  P.r(B.head, 0.3 * low + 0.2 * Math.sin(t * 11) * paw * 0.3 - 0.2 * stag + 0.3 * crash, 0.12 * shake, 0);
  const open = 0.12 + 0.1 * Math.sin(t * 1.7) + 0.3 * paw * (0.5 + 0.5 * Math.sin(t * 13)) + 0.34 * d.runK;
  P.r(B.jawL, 0, 0.22 * open, 0);
  P.r(B.jawR, 0, -0.22 * open, 0);
  for (let i = 0; i < legs.length; i++) {
    const L = legs[i];
    const ph = (f.phase + ((L.i + (L.k > 0 ? 0 : 1)) % 2 ? 0.5 : 0)) * TAU;
    let sw = Math.sin(ph) * 0.5 * m;
    let lift = Math.max(0, Math.cos(ph)) * 0.36 * m - d.bob / 1.0 + 0.1 * crash;
    if (L.i === 0 && L.k === d.pawSide) {
      // it paws the ground with one fore leg
      sw += 0.55 * paw * Math.sin(t * 15);
      lift += 0.3 * paw * Math.max(0, Math.cos(t * 15));
    }
    P.r(B[L.leg], -L.dz * lift, -L.k * sw, L.dx * lift);
  }
}

// ---- what they do ----------------------------------------------------------------------------------------------------
const _a = new THREE.Vector3();
const OUT = { x: 0, z: 0 };
const BOUNCE = { stick: false, bounce: true };
const STICK = { stick: true };
const SPARK = { n: 9, color: '#fff2c0', color2: '#ffb040', speed: 3.2, up: 1.6, life: 0.35, gravity: 6, glow: 1.6 };
const GLINT = [hexToLinear('#e8ecf4'), hexToLinear('#8f98a8')];
const E = { trophy: null };

/** the two of them wake together */
function wakePair(sk, K, why = 'call') {
  const d = sk.data, b = d.beetle;
  if (!sk.alive || d.up) return false;
  d.up = true;
  sk.awake = true;
  sk.go('hunt');
  sk.play('alert', 0.8);
  sk.cool = 1.2;
  if (b && b.alive) {
    b.awake = true;
    b.go('stalk');
    b.cool = 0.9;
  }
  K.emit('wake', sk, why);
  K.boss('skarn', 'wake', sk, d.hp, SKARN.hpMax);
  return true;
}
function toss(f, h, K) {
  const d = f.data;
  d.hitHero = true;
  if (!h.hurt(BEETLE.dmg, f) || h.dead) return;
  // thrown up and on, the way it runs and a little aside
  const m = h.mover;
  const side = (h.pos.x - f.pos.x) * d.dirZ - (h.pos.z - f.pos.z) * d.dirX > 0 ? 1 : -1;
  if (m) {
    m.air = { fall: true };
    m.airT = 0;
    m.vy = BEETLE.tossUp;
    m.vel.x = d.dirX * BEETLE.toss + d.dirZ * side * 2.2;
    m.vel.z = d.dirZ * BEETLE.toss - d.dirX * side * 2.2;
  }
  K.emit('toss', f);
}

const beetleStates = {
  idle(f, dt) {
    f.stand(dt);
  },
  alert(f, dt, K) {
    // (the kit's own wake put it here: a noise): its rider wakes with it
    const sk = f.data.rider;
    if (sk && sk.alive) wakePair(sk, K, 'noise');
    else f.go('idle');
  },
  stalk(f, dt, K, h) {
    const d = f.data;
    if (!h) return f.stand(dt);
    const dx = h.pos.x - f.pos.x, dz = h.pos.z - f.pos.z;
    const dist = Math.hypot(dx, dz) || 1e-3;
    const off = f.turn(Math.atan2(dx, dz), dt, BEETLE.turn);
    if (dist > BEETLE.keep && off < 0.7) f.walk(Math.sin(f.facing), Math.cos(f.facing), BEETLE.walk, dt, false);
    else f.stand(dt);
    if (f.cool > 0 || off > BEETLE.aim || dist > BEETLE.reach || dist < 2.4 || Math.abs(h.pos.y - f.pos.y) > 2.5 || !K.sight(f, h)) return;
    d.pawSide = Math.random() < 0.5 ? 1 : -1;
    f.go('paw');
    K.emit('paw', f);
  },
  paw(f, dt, K, h) {
    const d = f.data;
    f.stand(dt);
    if (h && f.t < BEETLE.paw * 0.7) f.faceTo(h.pos.x, h.pos.z, dt, BEETLE.turn * 0.5);
    d.dustT -= dt;
    if (d.dustT <= 0) {
      d.dustT = 0.16;
      K.fx?.dust?.(f.pos.x + Math.sin(f.facing) * 1.7, f.pos.y + 0.05, f.pos.z + Math.cos(f.facing) * 1.7, 3, 0.3);
    }
    if (f.t < BEETLE.paw) return;
    d.dirX = Math.sin(f.facing);
    d.dirZ = Math.cos(f.facing);
    const dist = h ? Math.hypot(h.pos.x - f.pos.x, h.pos.z - f.pos.z) : BEETLE.runMin;
    d.run = 0;
    d.runFor = clamp(dist + BEETLE.over, BEETLE.runMin, BEETLE.runMax);
    d.hitHero = false;
    // after the horn it charges in pairs: `more` says another run follows this one (his guard stays up through it)
    const sk = d.rider;
    d.more = !!(sk && sk.alive && sk.data.horn) && !d.second;
    d.second = d.more;
    d.balk = d.braced = false;
    f.go('charge');
    K.emit('charge', f);
  },
  charge(f, dt, K, h) {
    const d = f.data, w = K.world;
    const step = BEETLE.speed * dt;
    const x = f.pos.x, z = f.pos.z;
    const nx = x + d.dirX * step, nz = z + d.dirZ * step;
    f.moveNear(x, z, nx, nz, f.radius, OUT);
    // (the archer never stops it: it runs through where she stands)
    if (h && Math.hypot(h.pos.x - nx, h.pos.z - nz) < f.radius + 0.8) {
      OUT.x = nx;
      OUT.z = nz;
    }
    const moved = Math.hypot(OUT.x - x, OUT.z - z);
    // it stops dead on anything big (a house stem, a rock, a wall): a crash, and it is stunned. Where the ground ends
    // (a ledge, a step it cannot take) it only pulls up, with no stun: the run is over. If it pulled up short of her
    // (she stands below a ledge it cannot take) his guard stays up as well. (Dec 8: an edge counted as a crash, so from
    // a ledge below the road every charge was a free shot at him)
    const solid = K.los.at(nx + d.dirX * 1.6, f.pos.y + 0.6, nz + d.dirZ * 1.6, 0.2);
    if (!solid && (moved < step * 0.6 || !f.ground(OUT.x, OUT.z))) {
      f.vel.set(0, 0, 0);
      if (h && (h.pos.x - x) * d.dirX + (h.pos.z - z) * d.dirZ > 0) {
        d.balk = true;
        if (d.rider?.alive) d.rider.data.openT = 0;
        K.emit('balk', f);
      }
      f.go('recover');
      return;
    }
    if (solid) {
      f.vel.set(0, 0, 0);
      d.crashT = 0;
      // (a crash on the last run: it is stunned and he is open. On the first run of a pair he keeps his blade up
      // through the stun, and the next run is the last)
      d.braced = d.more;
      d.more = false;
      f.go('crash');
      K.fx?.dust?.(x + d.dirX * 2.2, f.pos.y + 0.3, z + d.dirZ * 2.2, 10, 0.5);
      K.emit('crash', f);
      K.world.emit('noise', { x, z, r: 10, what: 'beetle' });
      return;
    }
    f.pos.x = OUT.x;
    f.pos.z = OUT.z;
    f.gy = w.standHeight(OUT.x, OUT.z, f.gy);
    f.vel.set(d.dirX * BEETLE.speed, 0, d.dirZ * BEETLE.speed);
    if (f.col) {
      f.col.x = OUT.x;
      f.col.z = OUT.z;
    }
    d.run += moved;
    f.phase = (f.phase + moved * 0.28) % 1;
    d.dustT -= dt;
    if (d.dustT <= 0) {
      d.dustT = 0.07;
      K.fx?.dust?.(x - d.dirX * 1.3, f.pos.y + 0.05, z - d.dirZ * 1.3, 2, 0.5);
    }
    if (h && !d.hitHero && Math.abs(h.pos.y - f.pos.y) < 2) {
      // the jaws and the head: a line from its middle to their points
      const ex = h.pos.x - f.pos.x, ez = h.pos.z - f.pos.z;
      const along = clamp(ex * d.dirX + ez * d.dirZ, 0, 3.8);
      const px = ex - d.dirX * along, pz = ez - d.dirZ * along;
      if (px * px + pz * pz < BEETLE.hitR * BEETLE.hitR) toss(f, h, K);
    }
    if (d.run >= d.runFor) f.go('recover');
  },
  recover(f, dt) {
    // it slides to a stop
    const d = f.data;
    const k = 1 - sstep(0, 0.5, f.t);
    if (k > 0.02) f.walk(d.dirX, d.dirZ, BEETLE.speed * 0.6 * k, dt, false);
    else f.stand(dt);
    if (f.t >= BEETLE.recover) {
      f.cool = d.more ? BEETLE.again : BEETLE.cool * (0.8 + Math.random() * 0.4);
      f.go('stalk');
    }
  },
  crash(f, dt) {
    f.data.crashT = f.t / BEETLE.crash;
    f.stand(dt);
    if (f.t >= BEETLE.crash) {
      f.cool = 0.6;
      f.go('stalk');
    }
  },
  stagger(f, dt) {
    f.stand(dt);
    if (f.t >= BEETLE.stagger) f.go('stalk');
  },
  /** its rider is dead: it runs from her and is gone */
  bolt(f, dt, K, h) {
    const d = f.data;
    if (f.t < 0.25) {
      // it rears round, away from her
      if (h) f.turn(Math.atan2(f.pos.x - h.pos.x, f.pos.z - h.pos.z), dt, 9);
      f.stand(dt);
      d.dirX = Math.sin(f.facing);
      d.dirZ = Math.cos(f.facing);
      return;
    }
    const x = f.pos.x, z = f.pos.z;
    f.walk(d.dirX, d.dirZ, BEETLE.bolt, dt, true);
    const ahead = K.world.walkable(x + d.dirX * 2, z + d.dirZ * 2);
    const far = h ? Math.hypot(h.pos.x - x, h.pos.z - z) > 26 : false;
    if (!ahead || f.t > BEETLE.boltFor || (far && !K.inView(x, z, 1)) || (f.t > 1.2 && f.stuck > 0.25)) {
      if (!ahead || f.t > 3) {
        K.fx?.dust?.(x, f.pos.y + 0.3, z, 12, 0.7);
        K.emit('gone', f);
        K.remove(f);
      } else {
        // something is in its way: it turns along it and runs on
        const a = f.facing + (Math.random() < 0.5 ? 1.2 : -1.2);
        d.dirX = Math.sin(a);
        d.dirZ = Math.cos(a);
        f.stuck = 0;
      }
    }
  },
};

const beetle = {
  kind: 'beetle', family: 'beast', boss: true, noAim: true, materials: beetleMaterials, build: buildBeetle, pose: beetlePose, states: beetleStates,
  scale: BEETLE.scale, hp: 999, radius: 1.5, reach: 4.9, speed: BEETLE.walk, turn: BEETLE.turn, solid: true, stride: 0.28, eyeY: 0.9, view: 8,
  center: [0, 0.8, 0.5], bounds: 2.6, pool: [1.0, 1.5],
  make(f, K) {
    f.wake = (why = 'call') => {
      const sk = f.data.rider;
      return !!sk && sk.alive && wakePair(sk, K, why);
    };
  },
  init(f, o) {
    const d = f.data;
    d.rider = o.rider || null;
    d.dirX = 0; d.dirZ = 1;
    d.run = 0; d.runFor = 0;
    d.hitHero = false;
    d.lowK = d.pawK = d.runK = d.crashK = d.stagK = 0;
    d.crashT = 0;
    d.bob = 0;
    d.pawSide = 1;
    d.dustT = 0;
    d.stagCool = 0;
    d.more = d.second = false;
    d.balk = d.braced = false;
  },
  /** its shell turns every arrow: a spark, a clang, and (not in a charge) a brief stagger */
  hit(f, I, K) {
    const d = f.data, sk = d.rider;
    if (sk && sk.alive && !sk.data.up) wakePair(sk, K, 'arrow');
    K.fx?.sparks?.(I.x, I.y, I.z, SPARK);
    K.emit('clang', f);
    if (f.state === 'stalk' && d.stagCool <= 0) {
      d.stagCool = BEETLE.staggerCool;
      f.go('stagger');
    }
    return BOUNCE;
  },
  tick(f, dt) {
    const d = f.data, st = f.state, k = 1 - Math.exp(-dt * 12);
    d.stagCool = Math.max(0, d.stagCool - dt);
    let low = 0, paw = 0, run = 0, crash = 0, stag = 0;
    if (st === 'paw') low = paw = 1;
    else if (st === 'charge') low = run = 1;
    else if (st === 'recover') run = 1 - sstep(0, 0.5, f.t);
    else if (st === 'crash') crash = 1;
    else if (st === 'stagger') stag = 1;
    else if (st === 'bolt') run = 1;
    else if (st === 'pose') {
      const n = f.act.name;
      if (n === 'attack') low = run = 1;
      else if (n === 'alert') low = paw = 1;
    }
    d.lowK += (low - d.lowK) * k;
    d.pawK += (paw - d.pawK) * k;
    d.runK += (run - d.runK) * k;
    d.crashK += (crash - d.crashK) * k;
    d.stagK += (stag - d.stagK) * k;
    if (st === 'pose' && run) f.phase = (f.phase + dt * 2) % 1;
  },
};

// ---- Skarn -------------------------------------------------------------------------------------------------------------
function tint(g, light, blend = 0) {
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
/** the iron half jaw as it lies on the ground: the plate, its tusk, rivets (about 1 across). (dress2, Dec 7: the tusk
 * is pale bone and long, the rivets bright, so the trophy reads at play zoom as iron with a pale point) */
function jawGeometry() {
  const plate = warp(ellipsoid(0.34, 0.3, 0.52, 0, 0.16, 0, 8, 6), (v) => {
    if (v.x > 0.06) v.x = 0.06;
    if (v.y < 0) v.y *= 0.3;
  });
  const parts = [
    tint(plate, 0.1),
    tint(cylinder([-0.1, 0.2, 0.4], [-0.24, 0.9, 0.62], 0.16, 0.02, 6), 0.32, 1),
    tint(cylinder([-0.04, 0.18, 0.46], [0.02, 0.42, 0.56], 0.07, 0.012, 5), 0.24, 1),
  ];
  for (const [x, y, z] of [[-0.3, 0.2, 0.1], [-0.26, 0.26, -0.2], [-0.24, 0.14, 0.34], [-0.28, 0.24, -0.38], [-0.32, 0.12, -0.02]]) parts.push(tint(ellipsoid(0.065, 0.065, 0.065, x, y, z, 4, 3), 0.42));
  return mergeGeometries(parts, false);
}
/** (dress2) his banner, fallen over him where he lies: a hide cloth draped over the body with the Ashmaw sign daubed
 * on it in old red (an antler, one side broken), its pole on the ground beside him. Local: +z his head, about 2 m. */
function bannerGeometry() {
  const nx = 26, nz = 18, W = 1.9, L = 1.7;
  const g = new THREE.PlaneGeometry(W, L, nx, nz);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, n = p.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), z = p.getZ(i);
    // draped over him: a hump along his length, the hem lying flat, a ragged fold
    // half of it over him (local x < 0), the other half flat on the ground where the sign shows
    const hx = x + 0.45;
    const hump = 0.55 * Math.exp(-(hx * hx) / 0.1) * (1 - 0.4 * Math.max(0, (Math.abs(z) - 0.55) / 0.3));
    const fold = 0.04 * Math.sin(x * 9 + z * 4) * (1 - Math.exp(-(hx * hx) / 0.1));
    p.setY(i, 0.04 + Math.max(0, hump) + fold);
    // the sign: a stem up the middle, tines out on the left, a broken stub on the right
    const ax = x - 0.42, az = z + 0.1;
    let sign = Math.abs(ax) < 0.06 && Math.abs(az) < 0.55;
    for (const t of [-0.3, 0.0, 0.3]) if (ax < 0 && ax > -0.38 && Math.abs(az - (t + 0.22 * (-ax))) < 0.05) sign = true;
    if (ax > 0 && ax < 0.2 && Math.abs(az - (0.15 + 0.2 * ax)) < 0.05) sign = true;
    const rag = (Math.abs(x) > W / 2 - 0.08 || Math.abs(z) > L / 2 - 0.08) && Math.sin(x * 31 + z * 17) > 0.2;
    c[i * 3] = 0.5 + (sign ? 0.5 : 0.14) + 0.06 * Math.sin(x * 13 + z * 7) - (rag ? 0.2 : 0);
    c[i * 3 + 1] = sign ? 1 : 0;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  const cloth = g.toNonIndexed();
  cloth.translate(0, 0, -0.1);
  // the pole lies across the ground, snapped, its crossbar still lashed to the cloth's head
  const pole = cylinder([-1.05, 0.06, 0.95], [0.9, 0.06, 0.55], 0.045, 0.04, 5);
  const bar = cylinder([-0.8, 0.1, 0.78], [0.8, 0.1, 0.78], 0.03, 0.03, 5);
  const butt = cylinder([0.95, 0.05, 0.45], [1.6, 0.04, -0.2], 0.04, 0.035, 5);
  const tip = cylinder([-1.05, 0.06, 0.95], [-1.3, 0.08, 1.02], 0.04, 0.004, 4);
  return mergeGeometries([cloth, tint(pole, -0.05), tint(bar, -0.05), tint(butt, -0.08), tint(tip, 0.3, 1)], false);
}
/** (dress2) an orc war horn: a curved pale horn, an iron band at the mouth. a, b: mouth and tip, up: which way it bows */
function hornParts(R, Mt, bone, tag, a, b, bow) {
  const N = 6;
  let prev = a;
  for (let i = 1; i <= N; i++) {
    const t = i / N, k = Math.sin(Math.PI * t) * bow;
    const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + k, a[2] + (b[2] - a[2]) * t];
    const r0 = 0.07 * (1 - (i - 1) / N) + 0.012, r1 = 0.07 * (1 - t) + 0.012;
    R.add(cylinder(prev, p, r0, r1, 6), Mt.iron, bone, { tag, blend: 1, light: 0.24 - 0.1 * t });
    prev = p;
  }
  R.add(cylinder([a[0] - (b[0] - a[0]) * 0.04, a[1], a[2] - (b[2] - a[2]) * 0.04], [a[0] + (b[0] - a[0]) * 0.06, a[1], a[2] + (b[2] - a[2]) * 0.06], 0.09, 0.085, 7), Mt.iron, bone, { tag, light: 0.2 });
}
function buildSkarn(Mt) {
  const built = buildOrc(Mt, { name: 'skarn', bulk: 1.25, sh: 1.5, lt: 1.3, al: 1.05, hs: 1.0, weapon: 'hook', hunch: 1, cap: 'horned', fur: 1.4, chief: true });
  built.ride = true;
  // in the saddle he sits upright: the spheres are where the ride pose puts him (no legs: they are astride the shell)
  built.spheres = [
    // (the chest's sphere stops short of the head's: an arrow at his head is not caught by his chest on the way)
    { bone: 'chest', x: 0, y: 0.77, z: 0.02, r: 0.27 },
    { bone: 'hips', x: 0, y: 0.56, z: 0.02, r: 0.2, part: 'legs' },
    { bone: 'head', x: 0, y: 1.02, z: 0.18, r: 0.19, weak: true, part: 'head' },
  ];
  // (dress2) his war horn: on his belt at the left hip, in his left hand at his mouth while he sounds it
  const R = built.R, D = built.D, sx = D.shoulderX;
  hornParts(R, Mt, 'hips', 'hornBelt', [0.36, 0.66, 0.12], [0.4, 0.5, -0.32], 0.1);
  const wr = [sx * 1.08, D.wristY - 0.055, 0];
  hornParts(R, Mt, 'handL', 'hornHand', [wr[0] - 0.02, wr[1] + 0.06, wr[2] + 0.12], [wr[0] + 0.06, wr[1] + 0.02, wr[2] - 0.42], 0.12);
  return built;
}
/** (dress2) while he sounds the horn he lifts it: the left arm up and in, the fist at his jaw */
function skarnPose(f, P, B) {
  orcPose(f, P, B);
  const d = f.data;
  if (!f.alive) return;
  // his guard: the hooked blade held across him, his head down behind it; lower still when he ducks from a hit
  const g = d.guardK || 0, du = d.duckK || 0;
  if (g > 0.01 && f.act.name !== 'attack') {
    P.r(B.armR, -0.95 * g, 0, 0.95 * g);
    P.r(B.foreR, -0.55 * g, 0, 0);
    P.r(B.chest, 0.2 * g + 0.3 * du, 0, 0);
    P.r(B.head, 0.18 * g + 0.25 * du, 0, 0);
  }
  if (!(d.hornT > 0)) return;
  const w = clamp(d.hornT / 0.25, 0, 1) * clamp((HORN_SHOW - d.hornT) / 0.25, 0, 1);
  P.r(B.armL, -1.7 * w, 0, -0.45 * w);
  P.r(B.foreL, -1.5 * w, 0, 0);
  P.r(B.head, -0.35 * w, 0, 0);
}
const HORN_SHOW = 1.6;
function horn(f, K) {
  const d = f.data;
  d.horn = true;
  d.hornT = HORN_SHOW;
  f.rig.show('hornBelt', false);
  f.rig.show('hornHand', true);
  f.play('alert', 1.2);
  let n = 0;
  for (let i = 0; i < K.list.length; i++) {
    const o = K.list[i];
    if (o === f || !o.alive || o.awake || o.family !== 'orc') continue;
    const dx = o.pos.x - f.pos.x, dz = o.pos.z - f.pos.z;
    if (dx * dx + dz * dz < SKARN.hornR * SKARN.hornR && o.wake('horn')) n++;
  }
  K.emit('horn', f, n);
  K.world.emit('noise', { x: f.pos.x, z: f.pos.z, r: 8, what: 'horn' });
  K.boss('skarn', 'horn', f, d.hp, SKARN.hpMax);
}
/** he sits where the saddle is */
function mount(f) {
  const b = f.data.beetle;
  if (!b || !b.live) return;
  const c = Math.cos(b.facing), s = Math.sin(b.facing);
  const bs = BEETLE.scale;
  f.pos.set(b.pos.x + SADDLE.z * bs * s, b.pos.y + (SADDLE.y + (b.data.bob || 0)) * bs - SEAT * SKARN.scale, b.pos.z + SADDLE.z * bs * c);
  f.gy = f.pos.y;
  f.facing = b.facing;
  if (f.col) f.col.enabled = false;
}

/** his blade is up (the tell): arrows from the front glance off, and from every side while he ducks */
function guardUp(f) {
  const d = f.data, b = d.beetle;
  if (!f.alive || !d.up) return false;
  if (d.duckT > 0) return true;
  return !(d.openT > 0) && f.act.name !== 'attack';
}
/** an arrow on its way to his head that his back or shoulder caught first (he is shot from behind once the charge has
 * passed, and from there his chest stands in front of his head): it counts as the head, as the aim promised */
function toHead(f, I) {
  if (I.part !== 'body') return false;
  const hs = f.spheres?.find((q) => q.part === 'head');
  if (!hs) return false;
  const dx = I.dx ?? 0, dy = I.dy ?? 0, dz = I.dz ?? 0, n = Math.hypot(dx, dy, dz);
  if (n < 1e-4) return false;
  const vx = hs.x - I.x, vy = hs.y - I.y, vz = hs.z - I.z;
  const t = (vx * dx + vy * dy + vz * dz) / n;
  return t > 0 && vx * vx + vy * vy + vz * vz - t * t < hs.r * hs.r;
}
/** does his iron turn this arrow? (a blast, the log trap, never) */
function turned(f, I) {
  const d = f.data;
  if (I.blast || !guardUp(f)) return false;
  if (d.duckT > 0) return true;
  // from the front: the arrow flies against the way he faces
  const dx = I.dx ?? 0, dz = I.dz ?? 0, n = Math.hypot(dx, dz);
  if (n < 1e-4) return true;
  return -(dx * Math.sin(f.facing) + dz * Math.cos(f.facing)) / n > Math.cos(SKARN.guard.arc);
}

const skarnStates = {
  idle(f, dt, K, h) {
    if (h && f.sees(h)) wakePair(f, K, 'sight');
  },
  alert(f, dt, K) {
    f.data.up = false;
    wakePair(f, K, 'noise');
  },
  hurt(f) {
    f.go('hunt');
  },
  hunt(f, dt, K, h) {
    const d = f.data, b = d.beetle, Sl = SKARN.slash;
    if (!h || !b) return;
    const dist = Math.hypot(h.pos.x - f.pos.x, h.pos.z - f.pos.z);
    if (f.act.name === 'attack') {
      if (!f.struck && f.act.t >= Sl.wind) {
        f.struck = true;
        if (dist < Sl.range + 0.4) h.hurt(Sl.dmg, f);
        K.emit('attack', f);
      }
      return;
    }
    // she stands at the beetle's side: he cuts down at her
    if (f.cool <= 0 && !f.act.name && dist < Sl.range && b.state !== 'charge' && b.state !== 'paw') {
      f.play('attack', Sl.dur);
      f.struck = false;
      f.cool = Sl.cool;
    }
  },
};

const skarn = {
  ...orc,
  kind: 'skarn', boss: true, build: buildSkarn, states: skarnStates, pose: skarnPose,
  tagsOff: [...(orc.tagsOff || []), 'hornHand'],
  scale: SKARN.scale, hp: SKARN.hpMax, radius: 0.5, reach: 1.7, speed: 0, turn: 3, runK: 0, stride: 0.4, sight: SKARN.sight, cone: 1.3, near: 4, eyeY: 1.0, view: 7,
  attack: SKARN.slash,
  gait: { stride: 0.6, arms: 0.3, armR: 'hold' },
  center: [0, 0.8, 0.2], bounds: 2.0,
  make(f, K) {
    const d = f.data;
    f.wake = (why = 'call') => wakePair(f, K, why);
    // the trophy: his iron jaw, lying where it fell (one mesh, shown when he is dead)
    d.jaw = new THREE.Mesh(jawGeometry(), orcMaterials().iron);
    d.jaw.name = 'tw:foe:skarn:jaw';
    d.jaw.visible = false;
    d.jaw.scale.setScalar(0.62);
    K.scene.add(d.jaw);
    // (dress2) his banner, fallen over him once he lies still
    d.banner = new THREE.Mesh(bannerGeometry(), orcMaterials().fur);
    d.banner.name = 'tw:foe:skarn:banner';
    d.banner.visible = false;
    K.scene.add(d.banner);
    d.trophy = { x: 0, y: 0, z: 0, on: false };
    d.from = new THREE.Vector3();
  },
  init(f, o, K) {
    orc.init(f);
    const d = f.data;
    d.hp = SKARN.hpMax;
    d.up = false;
    d.horn = false;
    d.pooled = false;
    d.tvx = d.tvz = 0;
    d.jaw.visible = false;
    d.banner.visible = false;
    d.hornT = 0;
    d.openT = d.duckT = 0;
    d.shut = false;
    d.guardK = d.duckK = 0;
    d.guardSaid = -1e9;
    d.guard = false;
    d.trophy.on = false;
    f.air = 1; // (in the saddle: the kit leaves his height alone)
    // his mount comes with him (never kept by itself: it is his)
    d.beetle = K.api.spawn('beetle', f.pos.x, f.pos.z, { keep: false, facing: f.facing, rider: f });
    mount(f);
  },
  free(f, K) {
    const d = f.data, b = d.beetle;
    d.jaw.visible = false;
    d.banner.visible = false;
    d.trophy.on = false;
    if (b && b.live && b.data.rider === f) K.remove(b);
    d.beetle = null;
  },
  /** every arrow in him counts: the head most */
  hit(f, I, K) {
    const d = f.data;
    if (!d.up) wakePair(f, K, 'arrow'); // (an arrow that finds him asleep lands: his guard is not up yet)
    else if (turned(f, I)) {
      K.fx?.sparks?.(I.x, I.y, I.z, SPARK);
      K.emit('guard', f);
      if (K.world.time - d.guardSaid >= SKARN.guard.tell) {
        d.guardSaid = K.world.time;
        K.boss('skarn', 'guard', f, d.hp, SKARN.hpMax);
      }
      return BOUNCE;
    }
    const head = (I.part === 'head' || toHead(f, I)) && (I.power ?? 1) >= FOE.weakPower && !I.blast;
    const dmg = head ? SKARN.head + (I.lit ? 1 : 0) : I.dmg ?? 1;
    d.hp = Math.max(0, d.hp - dmg);
    f.hp = d.hp;
    K.gore.spray('orc', I.x, I.y, I.z, I.dx ?? 0, I.dy ?? 0, I.dz ?? 0, head ? 18 : 9, head ? 3.6 : 3);
    K.emit('hit', f, head ? 'head' : null);
    if (d.hp <= 0) {
      f.die(head ? 'head' : 'body', I);
      return STICK;
    }
    if (f.act.name !== 'attack') f.play('hurt', 0.3);
    // he ducks under his cap, and his guard stays up until the beetle charges again: one arrow a pass
    if (!I.blast) {
      d.duckT = SKARN.guard.duck;
      d.shut = true;
    }
    K.boss('skarn', 'hit', f, d.hp, SKARN.hpMax);
    if (!d.horn && d.hp <= SKARN.hpMax * SKARN.hornAt) horn(f, K);
    return STICK;
  },
  die(f, how, K, I) {
    const d = f.data, b = d.beetle, w = K.world;
    f.air = 0;
    d.hp = 0;
    d.bk = 1;
    if (f.roster) f.roster.done = true; // (dead is dead: no reset of the fight brings him back)
    // thrown from the saddle: to the side the arrow drove him, never the way the beetle will run
    const c = Math.cos(f.facing), s = Math.sin(f.facing);
    const side = (I?.dx ?? 1) * c - (I?.dz ?? 0) * s >= 0 ? 1 : -1;
    d.tvx = (c * side - s * 0.5) * SKARN.throw;
    d.tvz = (-s * side - c * 0.5) * SKARN.throw;
    // his iron jaw comes off and lands a little way on: the trophy
    f.rig.show('ironjaw', false);
    const T = d.trophy;
    let tx = f.pos.x + d.tvx * 0.75, tz = f.pos.z + d.tvz * 0.75;
    if (!w.walkable(tx, tz)) {
      tx = f.pos.x;
      tz = f.pos.z;
    }
    T.x = tx;
    T.z = tz;
    T.y = w.standHeight(tx, tz, f.pos.y);
    T.on = true;
    d.from.set(f.pos.x, f.pos.y + 1.0 * SKARN.scale, f.pos.z);
    f.pos.y += 0.3; // (clear of the shell as it bolts from under him)
    d.jaw.visible = true;
    d.jaw.rotation.set(0, Math.random() * TAU, 0);
    K.gore.spray('orc', d.from.x, d.from.y, d.from.z, d.tvx * 0.3, 1.2, d.tvz * 0.3, 26, 3.8);
    if (b && b.alive) {
      b.go('bolt');
      K.emit('bolt', b);
    }
    E.trophy = { x: T.x, y: T.y, z: T.z };
    K.boss('skarn', 'death', f, 0, SKARN.hpMax, E);
  },
  tick(f, dt, K) {
    const d = f.data;
    if (d.hornT > 0) {
      d.hornT -= dt;
      if (d.hornT <= 0 || !f.alive) {
        d.hornT = 0;
        f.rig.show('hornHand', false);
        f.rig.show('hornBelt', true);
      }
    }
    if (f.alive) {
      mount(f);
      // his guard is down from the start of a charge (the last of a pair) until a moment after the beetle stops
      const b = d.beetle, bs = b && b.alive ? b.state : null;
      // (an arrow that hurt him shut it for this pass: it opens again with the next charge)
      if (bs === 'paw') d.shut = false;
      if (d.shut) d.openT = 0;
      else if ((bs === 'crash' && !b.data.braced) || ((bs === 'charge' || bs === 'recover') && !b.data.more && !b.data.balk)) d.openT = SKARN.guard.open;
      else d.openT = Math.max(0, d.openT - dt);
      d.duckT = Math.max(0, d.duckT - dt);
      d.guard = guardUp(f);
      const k = 1 - Math.exp(-dt * 10);
      d.guardK += ((d.guard ? 1 : 0) - d.guardK) * k;
      d.duckK += ((d.duckT > 0 ? 1 : 0) - d.duckK) * k;
      return;
    }
    // thrown: he flies a little way and lies there; a pool spreads from under him
    if (f.dead < 0.8) {
      const k = 1 - f.dead / 0.8;
      const nx = f.pos.x + d.tvx * k * dt, nz = f.pos.z + d.tvz * k * dt;
      if (K.world.walkable(nx, nz) && !K.los.at(nx, f.pos.y + 0.4, nz, 0.3)) {
        f.pos.x = nx;
        f.pos.z = nz;
      }
    } else if (!d.pooled) {
      d.pooled = true;
      K.gore.pool('orc', f.pos.x, f.pos.z, 1.15, 7, f.pos.y);
      // his banner comes down over him: laid along him, its head at his head (he lies on his back, head behind)
      const bn = d.banner, sc = SKARN.scale, fs = Math.sin(f.facing), fc = Math.cos(f.facing);
      const bx = f.pos.x - fs * 0.45 * sc, bz = f.pos.z - fc * 0.45 * sc;
      bn.position.set(bx, K.world.standHeight(bx, bz, f.pos.y), bz);
      bn.rotation.set(0, f.facing + Math.PI, 0);
      bn.scale.setScalar(sc * 0.85);
      bn.visible = true;
    }
  },
  draw(f, K) {
    const d = f.data, T = d.trophy;
    if (f.alive && d.guardK > 0.6) {
      // the guard's tell: a glint runs along the blade held across him
      const t = K.world.time, g = 0.5 + 0.5 * Math.sin(t * 4.2);
      if (g > 0.7) {
        const sc = SKARN.scale, fs = Math.sin(f.facing), fc = Math.cos(f.facing);
        K.dot(f.pos.x + fs * 0.42 * sc, f.pos.y + (0.86 + 0.1 * g) * sc, f.pos.z + fc * 0.42 * sc, 1, 2, GLINT[g > 0.9 ? 0 : 1], 0.4 + 0.8 * g);
      }
    }
    if (!T.on) return;
    // the jaw's flight (half a second), then it lies and glints
    const u = clamp(f.dead / 0.55, 0, 1);
    const j = d.jaw;
    j.position.set(d.from.x + (T.x - d.from.x) * u, d.from.y + (T.y + 0.02 - d.from.y) * u + 1.6 * u * (1 - u), d.from.z + (T.z - d.from.z) * u);
    if (u < 1) j.rotation.x = u * 9;
    else {
      j.rotation.x = 0;
      const t = K.world.time;
      const g = 0.5 + 0.5 * Math.sin(t * 2.4);
      K.dot(T.x, T.y + 0.3 + 0.05 * g, T.z, g > 0.8 ? 2 : 1, 2, GLINT[g > 0.5 ? 0 : 1], 0.5 + 0.9 * g);
    }
  },
};

export const chiefs = {
  kinds: [skarn, beetle],
  /** the handle foes.js gives out: it finds the live chief each time, so it holds through a reset of the fight */
  handle(K) {
    const find = () => {
      let dead = null;
      for (let i = 0; i < K.list.length; i++) {
        const f = K.list[i];
        if (f.kind !== 'skarn' || !f.live) continue;
        if (f.alive) return f;
        dead = f;
      }
      return dead;
    };
    return {
      get foe() {
        return find();
      },
      get beetle() {
        const b = find()?.data.beetle;
        return b && b.live ? b : null;
      },
      get hp() {
        return find()?.data.hp ?? 0;
      },
      hpMax: SKARN.hpMax,
      get dead() {
        const f = find();
        return !!f && !f.alive;
      },
      get awake() {
        return !!find()?.data.up;
      },
      /** his blade is up: an arrow from the front will glance off */
      get guard() {
        return !!find()?.data.guard;
      },
      /** where his iron jaw lies once he is dead: { x, y, z }, else null */
      get trophy() {
        const t = find()?.data.trophy;
        return t && t.on ? { x: t.x, y: t.y, z: t.z } : null;
      },
      wake(why = 'call') {
        const f = find();
        return !!f && wakePair(f, K, why);
      },
    };
  },
};
