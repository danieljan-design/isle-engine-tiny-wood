import * as THREE from 'three';
import { RigDef, Pose, TAU, clamp, lerp, smooth, angDiff, turnTo, wob, RAMP, segPart, insectLegs, poseLegs, Hop, clearOfColliders, crowding, stepAround, CANOPY_U, canopyLit, U } from './life-kit.js';

// The beetles (3): round, shiny, muted green-bronze chafers about 1.9 m long, grazing the clover meadow like
// Homestead's sheep: a loose herd that wanders, nibbles and rests. Real anatomy at mouse size: two domed wing cases
// with a seam, a pronotum shield, a small head with round eyes, mandibles and palps that nibble, elbowed antennae
// with fanned clubs, six jointed legs in a tripod gait, and smoky hind wings that unfold under the opened wing
// cases for a short hop when something alarms them. They turn to look at the mouse's raised lantern, rest at night,
// slow down in the rain and are gone in winter (dug in under the moss).

const LEN = 1; // rig units are metres at scale 1 (1.5 m long); each beetle is shown at about 1.25x (1.9 m long, 1.05 m tall)

function beetleRig(bank) {
  const def = new RigDef();
  const shell = bank.ref('cast', RAMP('beetle'));
  const dark = bank.ref('cast', RAMP('beetleDark'));
  const legRef = bank.ref('cast', RAMP('beetleDark'), 'seg');
  const shellSeg = bank.ref('cast', RAMP('beetle'), 'seg');
  const ink = bank.ref('cast', RAMP('ink'));
  const wing = bank.ref('cast', RAMP('wing'), 'plate');
  const blur = bank.ref('cast', RAMP('blur'), 'plate');

  def.bone('body', null, [0, 0.42, 0]);
  // the underside: a dark belly and chest under the shell
  def.part('body', dark, [0, 0.33, -0.1], [0.36, 0.16, 0.5]);
  def.part('body', dark, [0, 0.34, 0.3], [0.25, 0.14, 0.2]);
  // the pronotum (the shield behind the head) with a darker rim
  def.part('body', shell, [0, 0.54, 0.38], [0.33, 0.21, 0.21], [0.14, 0, 0], null, 0.03);
  def.part('body', shell, [0, 0.47, 0.44], [0.34, 0.12, 0.16], [0.2, 0, 0], null, -0.16);
  // the wing cases: two halves that overlap past the midline, so closed they read as one dome with a seam down the
  // middle; each is hinged at the front by the midline and swings up and out to fly
  for (const side of [1, -1]) {
    const n = side > 0 ? 'eL' : 'eR';
    def.bone(n, 'body', [0.04 * side, 0.76, 0.3]);
    def.part(n, shell, [0.13 * side, 0.5, -0.13], [0.34, 0.32, 0.56]);
    // a darker rim along the outer edge (the epipleuron) so the dome reads as a shell, not a ball
    def.part(n, shell, [0.3 * side, 0.36, -0.14], [0.16, 0.1, 0.5], [0, 0, 0], null, -0.2);
    // the hind wings, folded away until it flies: the wing itself and its paler blur
    const w = side > 0 ? 'wL' : 'wR';
    def.bone(w, 'body', [0.1 * side, 0.7, 0.18]);
    def.bone(`${w}b`, 'body', [0.1 * side, 0.7, 0.18]);
    const r = side > 0 ? [0, 0.35, 0] : [0, Math.PI - 0.35, 0];
    def.part(w, wing, [0.1 * side, 0.7, 0.18], [0.95, 1, 0.42], r, 'wings');
    def.part(`${w}b`, blur, [0.1 * side, 0.7, 0.18], [0.92, 1, 0.4], r, 'wings');
  }
  // the head: a dark-bronze capsule poking out under the shield, a clypeus, round eyes, mandibles and palps
  def.bone('head', 'body', [0, 0.46, 0.5]);
  def.part('head', shell, [0, 0.45, 0.63], [0.2, 0.15, 0.15], [0.2, 0, 0], null, -0.1);
  def.part('head', shell, [0, 0.42, 0.76], [0.12, 0.065, 0.075], [0.3, 0, 0], null, -0.06);
  for (const side of [1, -1]) {
    def.part('head', ink, [0.16 * side, 0.48, 0.67], [0.065, 0.075, 0.07]);
    const m = side > 0 ? 'mL' : 'mR';
    def.bone(m, 'head', [0.06 * side, 0.38, 0.78]);
    def.part(m, dark, [0.065 * side, 0.375, 0.83], [0.04, 0.034, 0.08], [0, -0.45 * side, 0]);
    segPart(def, 'head', dark, [0.05 * side, 0.37, 0.8], [0.08 * side, 0.33, 0.9], 0.024);
  }
  // elbowed antennae: a long scape, a short funicle, a fanned club of three leaves
  for (const side of [1, -1]) {
    const a = side > 0 ? 'aL' : 'aR';
    def.bone(a, 'head', [0.1 * side, 0.5, 0.74]);
    def.bone(`${a}2`, a, [0.21 * side, 0.58, 0.85]);
    segPart(def, a, shellSeg, [0.1 * side, 0.5, 0.74], [0.21 * side, 0.58, 0.85], 0.036, null, -0.1);
    segPart(def, `${a}2`, shellSeg, [0.21 * side, 0.58, 0.85], [0.27 * side, 0.65, 0.98], 0.03, null, -0.15);
    for (let k = 0; k < 3; k++) def.part(`${a}2`, dark, [(0.285 + 0.014 * k) * side, 0.68 + 0.012 * (k - 1), 1.03 + 0.014 * k], [0.026, 0.06, 0.085], [0.2, 0.3 * side * (k - 1), 0.25 * side * (k - 1)], null, 0.08);
  }
  // six jointed legs
  const legs = insectLegs(def, {
    ref: shellSeg,
    joint: shell,
    legs: [
      { c: [0.2, 0.32, 0.36], k: [0.38, 0.36, 0.52], f: [0.44, 0.03, 0.68], t: [0.48, 0.0, 0.8] },
      { c: [0.24, 0.3, 0.08], k: [0.46, 0.36, 0.1], f: [0.58, 0.03, 0.13], t: [0.68, 0.0, 0.17] },
      { c: [0.22, 0.28, -0.18], k: [0.42, 0.34, -0.34], f: [0.5, 0.03, -0.56], t: [0.55, 0.0, -0.67] },
    ],
    rf: 0.078,
    rt: 0.062,
    rs: 0.042,
  });
  return { def, legs };
}

const _mv = { x: 0, z: 0 };

export function buildBeetles(K) {
  const { L, world, rng, cond, bank, heroes } = K;
  const S = L.SITES;
  const site = S.meadow;
  const gy = (x, z) => world.heightAt(x, z);
  // spot tests are memoised on a half-metre grid (the ground, the plan and the plants don't move)
  const spotMemo = new Map();
  const okSpot = (x, z) => {
    if (Math.hypot(x - site.x, z - site.z) >= site.r) return false;
    const k = Math.round(x * 2) * 100000 + Math.round(z * 2);
    let v = spotMemo.get(k);
    if (v === undefined) {
      v = L.edgeDist(x, z) > 4 && L.waterDepthAt(x, z) < 0.01 && L.slopeAt(x, z) < 22 && !L.reserved(x, z, 0.4) && world.walkable(x, z) && clearOfColliders(world, x, z, 1.1);
      if (spotMemo.size > 20000) spotMemo.clear();
      spotMemo.set(k, v);
    }
    return v;
  };
  const okGraze = (x, z) => okSpot(x, z) && L.zones.clover(x, z) > 0.2;
  const { def, legs } = beetleRig(bank);

  // the herd's centre drifts round the meadow, like the sheep's
  const herd = { x: site.x, z: site.z };
  // the herd's next grazing ground: open clover where the canopy lets the sun through (shells shine in it), with room
  // round it (few tufts and stems in the way of the view)
  const openness = (x, z) => crowding(world, x, z, 3.5);
  const herdGoal = () => {
    let best = null, bs = -Infinity;
    for (let i = 0, n = 0; i < 200 && n < 28; i++) {
      const a = rng.next() * TAU, r = Math.sqrt(rng.next()) * site.r * 0.8;
      const x = site.x + Math.cos(a) * r, z = site.z + Math.sin(a) * r;
      if (!okGraze(x, z)) continue;
      n++;
      const lit = CANOPY_U.uCanopy.value.x > 0.3 ? canopyLit(x, 0.6, z, U.uSunDir.value) : 1;
      const sc = lit * 2 - openness(x, z) * 0.35 + L.zones.clover(x, z) + rng.next() * 0.8 - Math.hypot(x - herd.x, z - herd.z) * 0.02;
      if (sc > bs) {
        bs = sc;
        best = [x, z];
      }
    }
    if (best) {
      herd.x = best[0];
      herd.z = best[1];
    }
  };
  herdGoal();
  let herdT = rng.float(40, 80);
  const spotNear = (cx, cz, r0, r1) => {
    for (let i = 0; i < 40; i++) {
      const a = rng.next() * TAU, r = rng.float(r0, r1);
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (i < 30 ? okGraze(x, z) : okSpot(x, z)) return [x, z];
    }
    return null;
  };

  const bs = [0, 1, 2].map((i) => {
    const p = spotNear(herd.x, herd.z, 1.5, 5) || [herd.x + i * 2, herd.z];
    return {
      i,
      x: p[0],
      z: p[1],
      y: gy(p[0], p[1]),
      h: rng.float(0, TAU),
      pose: new Pose(def),
      pos: new THREE.Vector3(p[0], gy(p[0], p[1]), p[1]),
      state: 'graze',
      t: 0,
      dur: rng.float(3, 9),
      tx: p[0],
      tz: p[1],
      phase: rng.float(0, 1),
      walk: 0,
      head: 0, // head down (graze) 0..1
      look: 0, // looking up at the lantern 0..1
      tuck: 0, // legs tucked (rest, hunker) 0..1
      low: 0, // body lowered 0..1
      hop: new Hop(),
      open: 0,
      wings: 0,
      pitch: 0,
      roll: 0,
      bodyPitch: 0,
      seed: rng.float(0, 50),
      light: rng.float(-0.05, 0.04),
      scale: rng.float(1.18, 1.32),
      alarmT: 0,
      beat: rng.float(0, 10),
      faceX: 0,
      faceZ: 0,
    };
  });

  // spread them out at the start (a loose herd, never in a heap)
  for (let it = 0; it < 30; it++) {
    for (const b of bs) {
      for (const o of bs) {
        if (o === b) continue;
        const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz) || 1e-3;
        if (d < 3) {
          const nx = b.x + (dx / d) * 0.3, nz = b.z + (dz / d) * 0.3;
          if (okSpot(nx, nz)) {
            b.x = nx;
            b.z = nz;
          }
        }
      }
    }
  }
  for (const b of bs) b.y = gy(b.x, b.z);

  const toState = (b, s, dur) => {
    b.state = s;
    b.t = 0;
    b.dur = dur;
  };
  const startHop = (b, fromX, fromZ, minD = 4, maxD = 8) => {
    // away from (fromX, fromZ) if given, else anywhere near the herd
    let best = null;
    for (let i = 0; i < 30 && !best; i++) {
      const away = fromX !== null ? Math.atan2(b.z - fromZ, b.x - fromX) : rng.next() * TAU;
      const a = away + rng.float(-0.9, 0.9);
      const d = rng.float(minD, maxD);
      const x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d;
      if (okSpot(x, z) || (i > 20 && L.edgeDist(x, z) > 4 && world.walkable(x, z))) best = [x, z];
    }
    if (!best) return false;
    b.hop.start(b.x, b.y, b.z, best[0], gy(best[0], best[1]), best[1], rng.float(1.6, 2.6), rng.float(2.0, 2.6));
    toState(b, 'fly', 99);
    K.emit('beetle', 'takeoff', b.x, b.y, b.z);
    return true;
  };

  // snap everything into place for the hour (first frame, a jump of the clock)
  const snap = () => {
    // a jump of the clock: the herd gathers on a fresh sunny patch (the canopy has moved on)
    herdGoal();
    const placed = [];
    for (const b of bs) {
      for (let k = 0; k < 12; k++) {
        const p = spotNear(herd.x, herd.z, 1.2, 5);
        if (p && !placed.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 2.8)) {
          b.x = p[0];
          b.z = p[1];
          placed.push(p);
          break;
        }
      }
      b.y = gy(b.x, b.z);
      b.h = rng.float(0, TAU);
    }
    for (const b of bs) {
      if (b.state === 'fly') {
        b.hop.on = false;
        b.x = b.hop.bx;
        b.z = b.hop.bz;
      }
      const night = cond.night;
      toState(b, night ? 'rest' : 'graze', night ? 999 : rng.float(2, 8));
      b.tuck = night ? 1 : 0;
      b.low = night ? 1 : 0;
      b.open = b.wings = 0;
    }
  };

  const present = () => !cond.winter;

  function update(dt, time) {
    if (cond.jump) snap();
    if (!present()) return;
    herdT -= dt;
    if (herdT < 0) {
      herdT = rng.float(35, 60);
      herdGoal();
    }
    const m = heroes.mouse;
    for (const b of bs) {
      b.t += dt;
      b.alarmT = Math.max(0, b.alarmT - dt);
      // the mouse's raised lantern: stop and look (not while flying or hunkered from an alarm)
      const lanternNear = m.has && m.lantern && Math.hypot(m.x - b.x, m.z - b.z) < 10;
      if (lanternNear && b.state !== 'fly' && b.state !== 'hunker' && b.state !== 'look') {
        toState(b, 'look', 999);
      }
      let speed = 0;
      switch (b.state) {
        case 'graze': {
          if (cond.night) toState(b, 'rest', 999);
          else if (b.t > b.dur) {
            // a few steps on to the next clover; now and then a short flight for the joy of it
            if (cond.lively > 0.7 && rng.next() < 0.04) startHop(b, null, null, 3, 6);
            else {
              const p = spotNear(herd.x, herd.z, 1, 5.5) || spotNear(b.x, b.z, 1.5, 4);
              if (p) {
                b.tx = p[0];
                b.tz = p[1];
                toState(b, 'walk', 30);
              } else toState(b, 'graze', rng.float(3, 6));
            }
          }
          break;
        }
        case 'walk': {
          const dx = b.tx - b.x, dz = b.tz - b.z;
          const d = Math.hypot(dx, dz);
          const goal = Math.atan2(dx, dz);
          b.h = turnTo(b.h, goal, dt * 1.3);
          const facing = Math.abs(angDiff(b.h, goal)) < 0.6;
          const v = (cond.rain > 0.5 ? 0.22 : 0.34) * (facing ? 1 : 0.25);
          if (d < 0.25 || b.t > b.dur) toState(b, cond.night ? 'rest' : 'graze', rng.float(4, 12));
          else {
            const nx = b.x + Math.sin(b.h) * v * dt, nz = b.z + Math.cos(b.h) * v * dt;
            // a light step round the tufts and stems; the full world.move (walls, ground) every half second
            b.mv = (b.mv || 0) + dt;
            if (b.mv > 0.5) {
              b.mv = 0;
              world.move(b.x, b.z, nx, nz, 0.75, _mv);
            } else stepAround(world, b.x, b.z, nx, nz, 0.75, _mv);
            speed = Math.hypot(_mv.x - b.x, _mv.z - b.z) / Math.max(dt, 1e-4);
            b.x = _mv.x;
            b.z = _mv.z;
          }
          break;
        }
        case 'rest': {
          if (!cond.night && b.t > 3) toState(b, 'graze', rng.float(3, 8));
          break;
        }
        case 'look': {
          if (!lanternNear) {
            if (b.t > 1.5 || !m.has) toState(b, cond.night ? 'rest' : 'graze', rng.float(2, 5));
            else b.t = Math.max(b.t, 0);
          } else {
            b.t = 0;
            b.h = turnTo(b.h, Math.atan2(m.x - b.x, m.z - b.z), dt * 0.9);
            // shuffle the feet while turning
            speed = 0.12;
          }
          break;
        }
        case 'hunker': {
          if (b.t > b.dur) toState(b, cond.night ? 'rest' : 'graze', rng.float(3, 7));
          break;
        }
        case 'fly': {
          b.hop.update(dt);
          b.x = b.hop.x;
          b.z = b.hop.z;
          if (b.hop.air) b.h = turnTo(b.h, b.hop.heading, dt * 3);
          if (b.hop.done) {
            K.emit('beetle', 'land', b.x, b.y, b.z);
            toState(b, cond.night ? 'rest' : 'graze', rng.float(3, 6));
          }
          break;
        }
      }
      // keep apart
      for (const o of bs) {
        if (o === b || o.state === 'fly' || b.state === 'fly') continue;
        const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz);
        if (d < 2.7 && d > 1e-3) {
          const push = (2.7 - d) * 0.5 * Math.min(1, dt * 4);
          stepAround(world, b.x, b.z, b.x + (dx / d) * push, b.z + (dz / d) * push, 0.75, _mv);
          b.x = _mv.x;
          b.z = _mv.z;
        }
      }
      // the gait and the eased pose weights
      b.walk += (Math.min(1, speed / 0.3) - b.walk) * Math.min(1, dt * 6);
      b.phase += (speed * dt) / 0.46;
      const k = Math.min(1, dt * 3);
      const grazing = b.state === 'graze' ? 1 : 0;
      b.head += (grazing - b.head) * k;
      b.look += ((b.state === 'look' ? 1 : 0) - b.look) * k;
      const tuckGoal = b.state === 'rest' ? 0.75 : b.state === 'hunker' ? 1 : b.state === 'fly' && b.hop.air ? 0.85 : 0;
      b.tuck += (tuckGoal - b.tuck) * Math.min(1, dt * (b.state === 'hunker' ? 8 : 2.5));
      const lowGoal = b.state === 'rest' ? 1 : b.state === 'hunker' ? 0.8 : 0;
      b.low += (lowGoal - b.low) * Math.min(1, dt * (b.state === 'hunker' ? 8 : 2));
      if (b.state === 'fly') {
        b.open = b.hop.open;
        b.wings = b.hop.wings;
        b.y = b.hop.air ? b.hop.y : gy(b.x, b.z);
      } else {
        b.open += (0 - b.open) * Math.min(1, dt * 5);
        b.wings += (0 - b.wings) * Math.min(1, dt * 6);
        b.y = gy(b.x, b.z);
      }
      // sit on the slope: pitch and roll from the ground under the feet
      if (!(b.state === 'fly' && b.hop.air)) {
        const sh = Math.sin(b.h), ch = Math.cos(b.h);
        const f = gy(b.x + sh * 0.6, b.z + ch * 0.6), bk = gy(b.x - sh * 0.6, b.z - ch * 0.6);
        const l = gy(b.x + ch * 0.6, b.z - sh * 0.6), r = gy(b.x - ch * 0.6, b.z + sh * 0.6);
        b.pitch = Math.atan2(bk - f, 1.2);
        b.roll = Math.atan2(l - r, 1.2) * 0.8;
        b.y = Math.max(b.y, (f + bk + l + r) / 4);
      } else {
        b.pitch = b.hop.pitch;
        b.roll *= 0.9;
      }
      b.pos.set(b.x, b.y, b.z);
    }
  }

  function draw(time) {
    if (!present()) return;
    for (const b of bs) {
      const P = b.pose;
      P.reset();
      const s = b.seed;
      const tt = time + s;
      const nib = b.head * (0.5 + 0.5 * Math.sin(tt * 7.3)) * (Math.sin(tt * 0.9) > -0.2 ? 1 : 0);
      const pitch = b.pitch + (b.state === 'fly' ? 0 : 0);
      P.setRoot(b.x, b.y - 0.06, b.z, b.h, pitch, b.roll, b.scale * LEN);
      const body = P.b('body');
      // breathing, the body bob in the gait, lowered when resting or hunkered
      P.oy[body] = -0.13 * b.low + Math.sin(b.phase * TAU * 2) * 0.012 * b.walk + Math.sin(tt * 1.4) * 0.004;
      P.rx[body] = 0.04 * b.head - 0.05 * b.look;
      // the head: down to graze, nibbling; up to look at the lantern
      const hd = P.b('head');
      P.rx[hd] = 0.32 * b.head + nib * 0.08 - 0.28 * b.look + 0.05 * b.low;
      P.ry[hd] = wob(tt * 0.35, s) * 0.18 * (1 - b.look) * (1 - b.low * 0.7);
      P.oy[hd] = -0.13 * b.low;
      const mo = 0.18 + nib * 0.35;
      P.ry[P.b('mL')] = -mo;
      P.ry[P.b('mR')] = mo;
      // antennae: wave while grazing, up and spread to look, folded back to rest and hunker
      const fold = Math.max(b.tuck, b.low) * (1 - b.look);
      for (const side of [1, -1]) {
        const a = P.b(side > 0 ? 'aL' : 'aR'), a2 = P.b(side > 0 ? 'aL2' : 'aR2');
        const w = wob(tt * 1.1 + side * 2, s + side) * 0.22 * (1 - fold);
        P.ry[a] = (0.15 + w * 0.6 + 0.25 * b.look - 0.45 * fold) * side;
        P.rx[a] = -0.1 - 0.3 * b.look + 0.55 * fold + w * 0.3;
        P.rx[a2] = 0.2 * fold - 0.15 * b.look + Math.sin(tt * 2.3 + side) * 0.08 * (1 - fold);
        P.ry[a2] = (0.15 * b.look - 0.2 * fold) * side;
        // the club fans open when it looks
      }
      // wing cases open up and out, the hind wings beat beneath them
      const op = b.open;
      for (const side of [1, -1]) {
        const e = P.b(side > 0 ? 'eL' : 'eR');
        P.rz[e] = 0.9 * op * side;
        P.ry[e] = 0.3 * op * side;
        P.rx[e] = -0.32 * op;
      }
      const wv = b.wings;
      P.show('wings', wv > 0.05);
      if (wv > 0.05) {
        b.beat += 0.37;
        const sb = Math.sin(b.beat * TAU);
        for (const side of [1, -1]) {
          const w = P.b(side > 0 ? 'wL' : 'wR'), wb = P.b(side > 0 ? 'wLb' : 'wRb');
          // folded back along the body when wv is 0, out to the side when 1
          P.ry[w] = P.ry[wb] = (1 - wv) * 1.25 * side;
          P.rz[w] = (0.25 + 0.75 * sb * wv) * side;
          P.rz[wb] = (0.25 - 0.75 * sb * wv) * side;
          P.sx[w] = P.sx[wb] = 0.3 + 0.7 * wv;
        }
      }
      poseLegs(P, legs, b.phase, 0.3 * b.walk, 0.32 * b.walk, b.tuck, 0);
      P.emit(b.light, 0);
      // the sun's glints on the wing cases, the pronotum and the eyes
      const G = K.glints;
      G.add(P, 'eL', [0.13, 0.5, -0.13], [0.34, 0.32, 0.56], 0.036);
      G.add(P, 'eR', [-0.13, 0.5, -0.13], [0.34, 0.32, 0.56], 0.036);
      G.add(P, 'body', [0, 0.54, 0.38], [0.33, 0.21, 0.21], 0.028);
      G.add(P, 'head', [0.16, 0.48, 0.67], [0.065, 0.075, 0.07], 0.02, -1);
      G.add(P, 'head', [-0.16, 0.48, 0.67], [0.065, 0.075, 0.07], 0.02, -1);
      // a contact pool under it (on the ground below while it flies, fainter the higher it is)
      const gyy = gy(b.x, b.z);
      const up = Math.max(0, b.y - gyy);
      K.shadows.add(b.x, gyy, b.z, 0.62 * b.scale * (1 + up * 0.1), 0.82 * b.scale, b.h, (1 - Math.min(1, up / 4)) * 0.95);
    }
  }

  return {
    update,
    draw,
    alarm(x, z, r) {
      for (const b of bs) {
        if (b.state === 'fly' || Math.hypot(b.x - x, b.z - z) > r) continue;
        b.alarmT = 6;
        // by day most hop away; at night, or now and then, they hunker down in the moss
        if (!cond.night && rng.next() < 0.75 && startHop(b, x, z, 4.5, 8.5)) continue;
        toState(b, 'hunker', rng.float(4, 7));
      }
    },
    creatures: () => (!present() ? [] : bs).map((b) => ({ id: `beetle${b.i}`, kind: 'beetle', pos: b.pos, state: b.state })),
    list: bs,
    herd,
  };
}
