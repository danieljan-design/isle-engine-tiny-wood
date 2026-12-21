import * as THREE from 'three';
import { RigDef, Pose, TAU, clamp, lerp, smooth, angDiff, turnTo, wob, RAMP, segPart, worldPerches } from './life-kit.js';

// The butterflies (2): a brimstone (soft lemon) and a peacock (rust red with blue-black eye spots), wings about 2.4 m
// across. A furry body (thorax, long abdomen), a round head with big eyes, long clubbed antennae, legs folded under.
// Each wing is a top plate in the species' colour over a slightly bigger under plate (a dark margin from above, the
// darker underside when the wings close). Slow flaps on a wandering course, landing on flowers to bask (wings
// opening and closing slowly). Roost at night and in the rain (wings shut), gone in winter, lift away from an alarm.

const SPECIES = [
  { name: 'brimstone', top: RAMP('brimstone'), under: RAMP('brimstone'), underLight: -0.22, span: 1.12, spots: 'brim' },
  { name: 'peacock', top: RAMP('peacock'), under: RAMP('peacock'), underLight: -0.42, span: 1.18, spots: 'peacock' },
];

function bfRig(bank, sp) {
  const def = new RigDef();
  const fur = bank.ref('cast', RAMP('bfBody'));
  const furSeg = bank.ref('cast', RAMP('bfBody'), 'seg');
  const top = (p) => bank.ref('cast', sp.top, p);
  const under = (p) => bank.ref('cast', sp.under, p);
  const ring = bank.ref('cast', RAMP('eyeRing'), 'dot2');
  const blue = bank.ref('cast', RAMP('eyeBlue'), 'dot2');
  const orange = bank.ref('cast', RAMP('peacock'), 'dot2');
  def.bone('body', null, [0, 0, 0]);
  // the body: a furry thorax, a long abdomen, a round head with big eyes and a coiled tongue
  def.part('body', fur, [0, 0, 0.04], [0.1, 0.095, 0.15]);
  def.part('body', fur, [0, -0.01, -0.27], [0.07, 0.068, 0.25], [0.08, 0, 0], null, 0.06);
  def.part('body', fur, [0, 0.005, 0.22], [0.075, 0.07, 0.065]);
  for (const side of [1, -1]) def.part('body', fur, [0.055 * side, 0.02, 0.245], [0.042, 0.048, 0.042], [0, 0, 0], null, -0.12);
  def.part('body', fur, [0, -0.06, 0.27], [0.025, 0.03, 0.025], [0, 0, 0], null, 0.1);
  // long antennae with clubs
  for (const side of [1, -1]) {
    const a = side > 0 ? 'aL' : 'aR';
    def.bone(a, 'body', [0.03 * side, 0.05, 0.27]);
    segPart(def, a, furSeg, [0.03 * side, 0.05, 0.27], [0.15 * side, 0.2, 0.62], 0.017);
    def.part(a, fur, [0.155 * side, 0.205, 0.64], [0.03, 0.03, 0.055], [0, 0, 0], null, -0.05);
  }
  // legs folded under the thorax
  for (const side of [1, -1]) {
    for (let i = 0; i < 3; i++) {
      const z = 0.12 - i * 0.09;
      segPart(def, 'body', furSeg, [0.05 * side, -0.06, z], [0.12 * side, -0.09, z + 0.05], 0.016);
      segPart(def, 'body', furSeg, [0.12 * side, -0.09, z + 0.05], [0.13 * side, -0.15, z + 0.0], 0.014);
    }
  }
  // the wings: fore and hind on one bone per side (they beat together)
  const S = sp.span;
  for (const side of [1, -1]) {
    const w = side > 0 ? 'wL' : 'wR';
    def.bone(w, 'body', [0.05 * side, 0.02, 0.06]);
    const r = side > 0 ? [0, -0.08, 0] : [0, 0.08, Math.PI];
    const F = [0.05 * side, 0.02, 0.12], H = [0.05 * side, 0.016, -0.02];
    def.part(w, top('fore'), F, [S, 1, S * 0.95], r);
    def.part(w, under('fore'), [F[0], F[1] - 0.006, F[2]], [S * 1.035, 1, S * 0.99], r, null, sp.underLight);
    def.part(w, top('hind'), H, [S * 0.9, 1, S * 0.9], r);
    def.part(w, under('hind'), [H[0], H[1] - 0.006, H[2]], [S * 0.93, 1, S * 0.94], r, null, sp.underLight);
    // the patterns (just over the top plate)
    const at = (x, z, dy = 0.005) => [(0.05 + x) * side, 0.02 + dy, z];
    if (sp.spots === 'peacock') {
      // forewing: the eye near the tip (cream ring, blue, a black pupil), a dark bar on the leading edge
      def.part(w, ring, at(0.82 * S, 0.47), [0.17, 1, 0.15], r);
      def.part(w, blue, at(0.82 * S, 0.47, 0.009), [0.11, 1, 0.1], r);
      def.part(w, blue, at(0.84 * S, 0.47, 0.012), [0.05, 1, 0.045], r, null, -0.45);
      def.part(w, orange, at(0.52 * S, 0.47, 0.007), [0.12, 1, 0.05], [r[0], r[1] + 0.3 * side, r[2]], null, -0.45);
      def.part(w, ring, at(0.55 * S, 0.4, 0.009), [0.07, 1, 0.04], [r[0], r[1] + 0.3 * side, r[2]]);
      // hindwing: a big black eye with blue scales
      def.part(w, orange, at(0.5 * S, -0.42 * S), [0.19, 1, 0.17], r, null, -0.5);
      def.part(w, blue, at(0.5 * S, -0.42 * S, 0.009), [0.12, 1, 0.1], r);
      def.part(w, ring, at(0.47 * S, -0.39 * S, 0.012), [0.04, 1, 0.035], r);
    } else {
      // brimstone: one small orange dot in the middle of each wing
      def.part(w, orange, at(0.48 * S, 0.12), [0.05, 1, 0.045], r);
      def.part(w, orange, at(0.38 * S, -0.3 * S), [0.055, 1, 0.05], r);
    }
  }
  return def;
}

const _w = { x: 0, y: 0, z: 0 };

export function buildButterflies(K) {
  const { L, world, rng, cond, bank } = K;
  const S = L.SITES;
  const gy = (x, z) => world.heightAt(x, z);
  const defs = SPECIES.map((sp) => bfRig(bank, sp));

  // flowers to land on: the flora's perches (daisies, buttercups, dandelions, clover flowers), else spots in the
  // flower zones at about a daisy's height
  const KINDS = /daisy|buttercup|flower|dandelion|clover|bloom|blossom|bramble|berry/i;
  let flowers = [];
  const gather = () => {
    const w = worldPerches(world, (p) => KINDS.test(p.kind) && L.edgeDist(p.x, p.z) > 4 && p.y - gy(p.x, p.z) < 8);
    if (w.length >= 6) {
      flowers = w;
      return;
    }
    flowers = [];
    for (let i = 0; i < 2000 && flowers.length < 40; i++) {
      const x = rng.float(-40, 45), z = rng.float(-40, 40);
      if (L.zones.flowers(x, z) > 0.4 && !L.reserved(x, z, 0.4) && L.edgeDist(x, z) > 5) flowers.push({ x, y: gy(x, z) + 1.9, z, kind: 'flower', r: 0.6 });
    }
    if (!flowers.length) flowers.push({ x: S.meadow.x, y: gy(S.meadow.x, S.meadow.z) + 1.9, z: S.meadow.z, kind: 'flower' });
  };
  gather();
  let gathered = 0;
  const homes = [S.meadow, S.hamlet];
  const pickFlower = (b, maxD = 14) => {
    let best = null, bd = Infinity;
    for (let i = 0; i < 30; i++) {
      const f = flowers[Math.floor(rng.next() * flowers.length)];
      if (!f || f === b.flower) continue;
      const d = Math.hypot(f.x - b.x, f.z - b.z);
      const home = Math.hypot(f.x - b.home.x, f.z - b.home.z);
      const sc = (d > maxD ? 50 : 0) + home * 0.4 + Math.abs(d - 6) * 0.3 + rng.next() * 3;
      if (sc < bd) {
        bd = sc;
        best = f;
      }
    }
    return best || flowers[0];
  };

  const bfs = SPECIES.map((sp, i) => {
    const home = homes[i % homes.length];
    const b = {
      i,
      sp,
      home,
      pose: new Pose(defs[i]),
      x: home.x + rng.float(-4, 4),
      y: 0,
      z: home.z + rng.float(-4, 4),
      vx: 0,
      vy: 0,
      vz: 0,
      h: rng.float(0, TAU),
      pos: new THREE.Vector3(),
      state: 'fly',
      t: 0,
      dur: 0,
      flower: null,
      flap: rng.float(0, 1),
      bank: 0,
      wing: 0.4, // wing angle (rad, 0 flat, 1.5 shut up)
      seed: rng.float(0, 80),
      light: 0,
      hasty: 0,
    };
    b.y = gy(b.x, b.z) + 2.5;
    b.flower = pickFlower(b);
    return b;
  });
  const toState = (b, s, dur) => {
    b.state = s;
    b.t = 0;
    b.dur = dur;
  };
  const snap = () => {
    for (const b of bfs) {
      const f = pickFlower(b, 30);
      b.flower = f;
      const sit = cond.night || cond.rain > 0.4 || rng.next() < 0.5;
      if (sit) {
        b.x = f.x;
        b.y = f.y;
        b.z = f.z;
        toState(b, cond.night || cond.rain > 0.4 ? 'roost' : 'bask', rng.float(6, 14));
      } else toState(b, 'fly', 0);
      b.wing = cond.night || cond.rain > 0.4 ? 1.45 : 0.4;
    }
  };
  const present = () => !cond.winter && !cond.cold;

  function update(dt, time) {
    if (cond.jump) snap();
    if (gathered < 2 && time > 0.5 * (gathered + 1)) {
      gathered++;
      gather();
      for (const b of bfs) if (!flowers.includes(b.flower)) b.flower = pickFlower(b, 30);
    }
    if (!present()) return;
    for (const b of bfs) {
      b.t += dt;
      b.hasty = Math.max(0, b.hasty - dt * 0.2);
      const wantRoost = cond.night || cond.rain > 0.45;
      if (b.state === 'fly') {
        const f = b.flower;
        const dx = f.x - b.x, dz = f.z - b.z, d = Math.hypot(dx, dz);
        // cruise over the plants, drop onto the flower at the end
        const g0 = gy(b.x, b.z);
        const cruise = Math.max(g0 + 2.6 + wob(time * 0.2, b.seed) * 0.8 + b.hasty * 3, f.y + 0.4);
        const ty = d < 2.5 ? lerp(f.y + 0.1, cruise, smooth(d / 2.5)) : cruise;
        const sp = (1.15 + b.hasty * 1.5) * (d < 2 ? 0.6 : 1);
        // steer with a lazy wander across the course
        const goal = Math.atan2(dx, dz) + wob(time * 0.5, b.seed + 3) * 0.6 * smooth(d / 3);
        b.h = turnTo(b.h, goal, dt * 1.6);
        b.vx += (Math.sin(b.h) * sp - b.vx) * Math.min(1, dt * 2);
        b.vz += (Math.cos(b.h) * sp - b.vz) * Math.min(1, dt * 2);
        b.vy += ((ty - b.y) * 1.4 - b.vy) * Math.min(1, dt * 2);
        // the wind carries them a little off their course
        K.wind(b.x, b.y - g0, b.z, _w);
        b.x += (b.vx + _w.x * 0.35) * dt;
        b.z += (b.vz + _w.z * 0.35) * dt;
        b.y += b.vy * dt;
        b.y = Math.max(b.y, g0 + 0.6);
        if (d < 0.25 && Math.abs(b.y - f.y) < 0.25) {
          b.x = f.x;
          b.z = f.z;
          b.y = f.y;
          toState(b, wantRoost ? 'roost' : 'bask', rng.float(6, 18));
        }
      } else {
        // sitting on a flower: bask (wings open and shut slowly), roost (wings shut)
        if (b.state === 'bask' && wantRoost) toState(b, 'roost', 999);
        if (b.state === 'roost' && !wantRoost && b.t > 3) toState(b, 'bask', rng.float(4, 10));
        if (b.state === 'bask' && b.t > b.dur && cond.lively > 0.4) {
          b.flower = pickFlower(b);
          toState(b, 'fly', 0);
          b.vy = 1.2;
          K.emit('butterfly', 'takeoff', b.x, b.y, b.z);
        }
        if (b.state === 'roost' && wantRoost && b.t > 4 && b.flower.y - gy(b.x, b.z) > 3) {
          // too high and exposed: no, stay (shelter is the flora's business)
        }
      }
      b.pos.set(b.x, b.y, b.z);
    }
  }

  function draw(time) {
    if (!present()) return;
    for (const b of bfs) {
      const P = b.pose;
      P.reset();
      const tt = time + b.seed;
      let wing, bob = 0, pitch = 0, roll = 0;
      if (b.state === 'fly') {
        // slow flaps (about 1.6 a second), quicker when hurried; the body bobs up on each downstroke
        b.flap += (1 / 60) * (1.6 + b.hasty * 1.4);
        const s = Math.sin(b.flap * TAU);
        wing = lerp(-0.3, 1.25, 0.5 + 0.5 * s);
        bob = -Math.cos(b.flap * TAU) * 0.06;
        pitch = -0.18 + 0.1 * s;
        roll = clamp(angDiff(b.h, Math.atan2(b.vx, b.vz)) * 2, -0.4, 0.4);
      } else if (b.state === 'bask') {
        // basking: mostly open in the sun, a slow close now and then
        const k = 0.5 + 0.5 * Math.sin(tt * 0.9);
        wing = lerp(0.05, 1.42, Math.pow(k, 3));
      } else {
        wing = 1.45 + Math.sin(tt * 0.4) * 0.02;
      }
      b.wing += (wing - b.wing) * (b.state === 'fly' ? 1 : 0.15);
      P.setRoot(b.x, b.y + bob + 0.16, b.z, b.h, pitch, roll, 1);
      const w = b.wing;
      P.rz[P.b('wL')] = w;
      P.rz[P.b('wR')] = -w;
      for (const side of [1, -1]) {
        const a = P.b(side > 0 ? 'aL' : 'aR');
        P.rx[a] = Math.sin(tt * 1.3 + side) * 0.05;
      }
      P.emit(b.light, 0);
      // its shadow on the ground below, wide when the wings are open
      const g0 = gy(b.x, b.z);
      const up = b.y - g0;
      const open = Math.cos(Math.min(1.5, Math.max(0, w)));
      if (b.state === 'fly') K.shadows.add(b.x, g0, b.z, 0.25 + 0.75 * open * b.sp.span, 0.45, b.h, 0.55 * (1 - Math.min(1, up / 6)));
    }
  }

  return {
    update,
    draw,
    alarm(x, z, r) {
      for (const b of bfs) {
        if (Math.hypot(b.x - x, b.z - z) > r) continue;
        // up and away, quick
        b.hasty = 1;
        let best = null, bd = -1;
        for (let i = 0; i < 12; i++) {
          const f = flowers[Math.floor(rng.next() * flowers.length)];
          const d = Math.hypot(f.x - x, f.z - z);
          if (d > bd && d < r + 18) {
            bd = d;
            best = f;
          }
        }
        if (best) b.flower = best;
        if (b.state !== 'fly') {
          toState(b, 'fly', 0);
          b.vy = 2;
        }
      }
    },
    creatures: () => (!present() ? [] : bfs).map((b) => ({ id: `butterfly${b.i}`, kind: 'butterfly', species: b.sp.name, pos: b.pos, state: b.state })),
    list: bfs,
    get flowers() {
      return flowers;
    },
  };
}
