import * as THREE from 'three';
import { RigDef, Pose, TAU, clamp, lerp, smooth, angDiff, turnTo, wob, RAMP, segPart, insectLegs, poseLegs, Hop, eulerFromDir, worldPerches } from './life-kit.js';

// The ladybirds (2), dark: carrion beetles about 0.75 m long, sitting on the clover and grass tops. A near black dome
// of two wing cases with a dull dried-blood sheen and seven black spots (the front one split across the seam, lost in
// the dark shell), a black pronotum with dull patches at its corners, a small black head with two dull cheek marks
// (fixer C: was lacquer red with cream; same shapes, colour only), short clubbed antennae and six short legs.
// They potter about on their leaf, now and then open up and fly (wing cases up, smoky wings blurring) to another top,
// and lift off when the bee buzzes near. Asleep at night, tucked in the rain, gone in winter.

function ladyRig(bank) {
  const def = new RigDef();
  const red = bank.ref('cast', RAMP('ladyRed'));
  const ink = bank.ref('cast', RAMP('ink'));
  const dull = red; // (fixer C) the old cream patches and cheeks, now the shell's dull dark red
  const inkSeg = bank.ref('cast', RAMP('ink'), 'seg');
  const wing = bank.ref('cast', RAMP('wing'), 'plate');
  const blur = bank.ref('cast', RAMP('blur'), 'plate');

  def.bone('body', null, [0, 0.16, 0]);
  def.part('body', ink, [0, 0.14, -0.02], [0.22, 0.09, 0.28]);
  // the pronotum: black, with dull patches at the front corners
  def.part('body', ink, [0, 0.21, 0.22], [0.2, 0.12, 0.11], [0.15, 0, 0]);
  for (const side of [1, -1]) def.part('body', dull, [0.125 * side, 0.215, 0.255], [0.07, 0.065, 0.055], [0.15, 0, 0]);
  // the wing cases: two halves that overlap past the midline (one dome with a seam), each with its spots
  const E = { c: [0.085, 0.17, -0.05], s: [0.215, 0.21, 0.29] };
  for (const side of [1, -1]) {
    const n = side > 0 ? 'eL' : 'eR';
    def.bone(n, 'body', [0.03 * side, 0.36, 0.17]);
    def.part(n, red, [E.c[0] * side, E.c[1], E.c[2]], E.s);
    // spots: on the shell's surface (a squashed ball laid along the surface normal)
    const spots = [
      [0.36, 0.86, 0.36, 0.06], // front
      [0.86, 0.5, -0.05, 0.065], // side
      [0.38, 0.8, -0.48, 0.06], // back
      [-0.38, 0.72, 0.62, 0.05], // half of the shared front spot, by the seam
    ];
    for (const [nx, ny, nz, r] of spots) {
      const l = Math.hypot(nx, ny, nz);
      const ux = (nx / l) * side, uy = ny / l, uz = nz / l;
      const p = [E.c[0] * side + E.s[0] * ux, E.c[1] + E.s[1] * uy, E.c[2] + E.s[2] * uz];
      const N = [ux / E.s[0], uy / E.s[1], uz / E.s[2]];
      def.part(n, ink, p, [r, 0.018, r * 1.05], eulerFromDir(N[0], N[1], N[2]));
    }
    const w = side > 0 ? 'wL' : 'wR';
    def.bone(w, 'body', [0.06 * side, 0.3, 0.1]);
    def.bone(`${w}b`, 'body', [0.06 * side, 0.3, 0.1]);
    const r = side > 0 ? [0, 0.3, 0] : [0, Math.PI - 0.3, 0];
    def.part(w, wing, [0.06 * side, 0.3, 0.1], [0.62, 1, 0.24], r, 'wings');
    def.part(`${w}b`, blur, [0.06 * side, 0.3, 0.1], [0.6, 1, 0.23], r, 'wings');
  }
  // the head with its dull cheek marks, and short clubbed antennae
  def.bone('head', 'body', [0, 0.17, 0.28]);
  def.part('head', ink, [0, 0.16, 0.33], [0.1, 0.075, 0.07], [0.2, 0, 0]);
  for (const side of [1, -1]) {
    def.part('head', dull, [0.058 * side, 0.18, 0.37], [0.032, 0.03, 0.022], [0.2, 0, 0]);
    const a = side > 0 ? 'aL' : 'aR';
    def.bone(a, 'head', [0.05 * side, 0.19, 0.37]);
    segPart(def, a, inkSeg, [0.05 * side, 0.19, 0.37], [0.1 * side, 0.24, 0.45], 0.02);
    def.part(a, ink, [0.105 * side, 0.245, 0.465], [0.026, 0.022, 0.034]);
  }
  const legs = insectLegs(def, {
    ref: inkSeg,
    legs: [
      { c: [0.1, 0.12, 0.16], k: [0.2, 0.13, 0.24], f: [0.25, 0.01, 0.32], t: [0.28, 0.0, 0.37] },
      { c: [0.12, 0.11, 0.02], k: [0.24, 0.13, 0.03], f: [0.31, 0.01, 0.04], t: [0.36, 0.0, 0.05] },
      { c: [0.11, 0.1, -0.1], k: [0.22, 0.12, -0.17], f: [0.27, 0.01, -0.26], t: [0.3, 0.0, -0.32] },
    ],
    rf: 0.034,
    rt: 0.028,
    rs: 0.022,
  });
  return { def, legs, E };
}

export function buildLadybirds(K) {
  const { L, world, rng, cond, bank, heroes } = K;
  const S = L.SITES;
  const gy = (x, z) => world.heightAt(x, z);
  const { def, legs, E } = ladyRig(bank);

  // where they sit: the clover and grass tops the flora module registers as perches (the bee's), near the meadow
  // and the hamlet; without flora, spots on the clover in the meadow
  const near = (x, z) => Math.hypot(x - S.meadow.x, z - S.meadow.z) < S.meadow.r + 6 || Math.hypot(x - S.hamlet.x, z - S.hamlet.z) < S.hamlet.r + 4;
  const KINDS = /clover|leaf|grass|blade|daisy|buttercup|flower|bud|stem/i;
  let perches = [];
  const gather = () => {
    const w = worldPerches(world, (p) => KINDS.test(p.kind) && near(p.x, p.z) && p.y - gy(p.x, p.z) < 6);
    if (w.length >= 4) {
      perches = w;
      return;
    }
    perches = [];
    for (let i = 0; i < 400 && perches.length < 24; i++) {
      const a = rng.next() * TAU, r = Math.sqrt(rng.next()) * S.meadow.r;
      const x = S.meadow.x + Math.cos(a) * r, z = S.meadow.z + Math.sin(a) * r;
      if (L.zones.clover(x, z) > 0.3 && !L.reserved(x, z, 0.3) && L.edgeDist(x, z) > 4) perches.push({ x, y: gy(x, z), z, kind: 'ground', r: 0.6 });
    }
  };
  gather();
  let gathered = 0;
  const pickPerch = (fx, fz, minD, maxD, notP = null) => {
    let best = null, bd = Infinity;
    for (let i = 0; i < 24; i++) {
      const p = perches[Math.floor(rng.next() * perches.length)];
      if (!p || p === notP) continue;
      const d = Math.hypot(p.x - fx, p.z - fz);
      if (d < minD || d > maxD) continue;
      const score = Math.abs(d - (minD + maxD) / 2) + rng.next() * 2;
      if (score < bd) {
        bd = score;
        best = p;
      }
    }
    return best;
  };

  const lbs = [0, 1].map((i) => {
    const p = perches[(i * 7 + 3) % Math.max(1, perches.length)] || { x: S.meadow.x + i * 3, y: gy(S.meadow.x, S.meadow.z), z: S.meadow.z };
    return {
      i,
      perch: p,
      x: p.x,
      y: p.y,
      z: p.z,
      ox: 0, // offset on the leaf
      oz: 0,
      h: rng.float(0, TAU),
      pose: new Pose(def),
      pos: new THREE.Vector3(p.x, p.y, p.z),
      state: 'sit',
      t: 0,
      dur: rng.float(18, 45),
      hop: new Hop(),
      tuck: 0,
      walk: 0,
      phase: 0,
      open: 0,
      wings: 0,
      pitch: 0,
      beat: rng.float(0, 9),
      seed: rng.float(0, 60),
      light: rng.float(-0.03, 0.03),
      scale: rng.float(0.95, 1.05),
      wander: rng.float(0, TAU),
    };
  });
  const toState = (b, s, dur) => {
    b.state = s;
    b.t = 0;
    b.dur = dur;
  };
  const fly = (b, minD, maxD) => {
    const p = pickPerch(b.x, b.z, minD, maxD, b.perch) || pickPerch(b.x, b.z, 1, 30, b.perch);
    if (!p) return false;
    b.hop.start(b.x, b.y, b.z, p.x, p.y, p.z, rng.float(1.0, 2.0), rng.float(1.4, 1.9), 0.55, 0.6);
    b.perch = p;
    b.ox = b.oz = 0;
    toState(b, 'fly', 99);
    K.emit('ladybird', 'takeoff', b.x, b.y, b.z);
    return true;
  };
  const snap = () => {
    for (const b of lbs) {
      if (b.state === 'fly') {
        b.hop.on = false;
        b.x = b.perch.x;
        b.y = b.perch.y;
        b.z = b.perch.z;
      }
      const sleepy = cond.night || cond.rain > 0.4;
      toState(b, sleepy ? 'sleep' : 'sit', sleepy ? 999 : rng.float(10, 30));
      b.tuck = sleepy ? 1 : 0;
      b.open = b.wings = 0;
    }
  };
  const present = () => !cond.winter;

  function update(dt, time) {
    if (cond.jump) snap();
    if (gathered < 2 && time > 0.5 * (gathered + 1)) {
      gathered++;
      const was = perches.length;
      gather();
      if (perches.length !== was) for (const b of lbs) if (b.state !== 'fly') {
        const p = perches[(b.i * 7 + 3) % perches.length];
        b.perch = p;
        b.x = p.x;
        b.y = p.y;
        b.z = p.z;
      }
    }
    if (!present()) return;
    // the bee's buzz nearby: off they go
    for (const z of K.buzzes || []) {
      for (const b of lbs) {
        if (b.state !== 'fly' && Math.hypot(b.x - z.x, b.z - z.z) < Math.max(5, z.r)) fly(b, 5, 14);
      }
    }
    for (const b of lbs) {
      b.t += dt;
      let speed = 0;
      switch (b.state) {
        case 'sit': {
          if (cond.night || cond.rain > 0.5) toState(b, 'sleep', 999);
          else if (b.t > b.dur && cond.lively > 0.5) {
            if (!fly(b, 3, 12)) toState(b, 'sit', rng.float(10, 20));
          } else {
            // potter about on the leaf: a slow wandering circle round the perch point
            b.wander += dt * wob(time * 0.2, b.seed) * 0.9;
            const goal = b.wander;
            const r = Math.min(0.28, (b.perch.r ?? 0.6) * 0.45);
            const tx = Math.sin(goal) * r, tz = Math.cos(goal) * r;
            const dx = tx - b.ox, dz = tz - b.oz, d = Math.hypot(dx, dz);
            const walking = Math.sin(time * 0.31 + b.seed) > -0.1;
            if (walking && d > 0.02) {
              b.h = turnTo(b.h, Math.atan2(dx, dz), dt * 2);
              const v = 0.09;
              b.ox += Math.sin(b.h) * v * dt;
              b.oz += Math.cos(b.h) * v * dt;
              speed = v;
            }
            b.x = b.perch.x + b.ox;
            b.z = b.perch.z + b.oz;
            b.y = b.perch.kind === 'ground' ? gy(b.x, b.z) : b.perch.y;
          }
          break;
        }
        case 'sleep': {
          if (!cond.night && cond.rain < 0.3 && b.t > 2) toState(b, 'sit', rng.float(8, 25));
          break;
        }
        case 'clam': {
          if (b.t > b.dur) toState(b, cond.night ? 'sleep' : 'sit', rng.float(8, 20));
          break;
        }
        case 'fly': {
          b.hop.update(dt);
          b.x = b.hop.x;
          b.y = b.hop.y;
          b.z = b.hop.z;
          if (b.hop.air) b.h = turnTo(b.h, b.hop.heading, dt * 3);
          if (b.hop.done) toState(b, cond.night ? 'sleep' : 'sit', rng.float(18, 50));
          break;
        }
      }
      b.walk += (Math.min(1, speed / 0.08) - b.walk) * Math.min(1, dt * 6);
      b.phase += (speed * dt) / 0.16;
      const tuckGoal = b.state === 'sleep' || b.state === 'clam' ? 1 : b.state === 'fly' && b.hop.air ? 0.9 : 0;
      b.tuck += (tuckGoal - b.tuck) * Math.min(1, dt * (b.state === 'clam' ? 9 : 2.5));
      if (b.state === 'fly') {
        b.open = b.hop.open;
        b.wings = b.hop.wings;
        b.pitch = b.hop.pitch;
      } else {
        b.open += -b.open * Math.min(1, dt * 5);
        b.wings += -b.wings * Math.min(1, dt * 6);
        b.pitch *= 0.9;
      }
      b.pos.set(b.x, b.y, b.z);
    }
  }

  function draw(time) {
    if (!present()) return;
    for (const b of lbs) {
      const P = b.pose;
      P.reset();
      const tt = time + b.seed;
      // a bumbling flight: a little side-to-side wobble and a roll
      const wobX = b.state === 'fly' && b.hop.air ? Math.sin(tt * 5.3) * 0.12 : 0;
      const roll = b.state === 'fly' && b.hop.air ? Math.sin(tt * 4.1) * 0.25 : 0;
      P.setRoot(b.x + Math.cos(b.h) * wobX, b.y, b.z - Math.sin(b.h) * wobX, b.h, b.pitch, roll, b.scale);
      const body = P.b('body');
      P.oy[body] = -0.04 * b.tuck + Math.sin(tt * 1.7) * 0.003;
      const hd = P.b('head');
      P.rx[hd] = 0.25 * b.tuck + Math.sin(tt * 0.7) * 0.06 * (1 - b.tuck);
      P.oz[hd] = -0.04 * b.tuck;
      for (const side of [1, -1]) {
        const a = P.b(side > 0 ? 'aL' : 'aR');
        const tw = (1 - b.tuck) * (Math.sin(tt * 3.1 + side) > 0.6 ? Math.sin(tt * 19 + side) * 0.25 : 0);
        P.rx[a] = 0.5 * b.tuck + tw;
        P.ry[a] = (0.1 + tw * 0.5 - 0.3 * b.tuck) * side;
        const e = P.b(side > 0 ? 'eL' : 'eR');
        P.rz[e] = 0.95 * b.open * side;
        P.ry[e] = 0.25 * b.open * side;
        P.rx[e] = -0.3 * b.open;
      }
      P.show('wings', b.wings > 0.05);
      if (b.wings > 0.05) {
        b.beat += 0.41;
        const sb = Math.sin(b.beat * TAU);
        for (const side of [1, -1]) {
          const w = P.b(side > 0 ? 'wL' : 'wR'), wb = P.b(side > 0 ? 'wLb' : 'wRb');
          P.ry[w] = P.ry[wb] = (1 - b.wings) * 1.2 * side;
          P.rz[w] = (0.3 + 0.8 * sb * b.wings) * side;
          P.rz[wb] = (0.3 - 0.8 * sb * b.wings) * side;
          P.sx[w] = P.sx[wb] = 0.3 + 0.7 * b.wings;
        }
      }
      poseLegs(P, legs, b.phase, 0.35 * b.walk, 0.3 * b.walk, b.tuck);
      P.emit(b.light, 0);
      const G = K.glints;
      G.add(P, 'eL', [E.c[0], E.c[1], E.c[2]], E.s, 0.016); // (fixer C) a dull shell: a smaller glint (was 0.028)
      G.add(P, 'eR', [-E.c[0], E.c[1], E.c[2]], E.s, 0.016);
      // a pool under it on the ground (not on a leaf: there is no ground under a pool up there)
      const g0 = gy(b.x, b.z);
      const up = b.y - g0;
      if (b.state === 'fly' && b.hop.air) K.shadows.add(b.x, g0, b.z, 0.26, 0.3, b.h, 0.7 * (1 - Math.min(1, up / 4)));
      else if (up < 0.15) K.shadows.add(b.x, g0, b.z, 0.26, 0.32, b.h, 0.9);
    }
  }

  return {
    update,
    draw,
    alarm(x, z, r) {
      for (const b of lbs) {
        if (b.state === 'fly' || Math.hypot(b.x - x, b.z - z) > r) continue;
        if (!cond.night && rng.next() < 0.5) fly(b, 6, 14);
        else toState(b, 'clam', rng.float(5, 9));
      }
    },
    creatures: () => (!present() ? [] : lbs).map((b) => ({ id: `ladybird${b.i}`, kind: 'ladybird', pos: b.pos, state: b.state })),
    list: lbs,
    get perches() {
      return perches;
    },
  };
}
