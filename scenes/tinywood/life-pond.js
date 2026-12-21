import * as THREE from 'three';
import { RigDef, Pose, TAU, clamp, lerp, smooth, angDiff, turnTo, wob, RAMP, segPart, insectLegs, pushPart } from './life-kit.js';

// The puddle's small life: a dragonfly darting and hovering over the water, and four water striders skating on it.
//
// The dragonfly (about 2.2 m long, wings 2.6 m across): big blue-green eyes, an olive thorax, a long blue abdomen with
// dark rings, four smoky wings with a dark spot near each tip (blurring while it hovers), legs tucked. Hovers, darts,
// hovers; patrols the shore now and then; darts off from the frog and from an alarm. Spring and summer days only.
//
// The water striders (4, about 0.6 m long, legs 2 m across): a slim dark body, a small head with feelers, short front
// legs, long rowing middle legs and trailing hind legs, each foot in a dimple of the surface with a bright meniscus
// ring round it. They skate in strokes (a ripple at each, through the water module's ripple() when it has one), keep
// inside the water and clear of the toad's pebble, the docks and the raft, and scatter when the frog swims near.

function dragonflyRig(bank) {
  const def = new RigDef();
  const blue = bank.ref('cast', RAMP('dfBlue'));
  const green = bank.ref('cast', RAMP('dfGreen'));
  const ink = bank.ref('cast', RAMP('ink'));
  const inkSeg = bank.ref('cast', RAMP('ink'), 'seg');
  const wing = bank.ref('cast', RAMP('wing'), 'plate');
  const blur = bank.ref('cast', RAMP('blur'), 'plate');
  def.bone('body', null, [0, 0, 0]);
  // thorax and a little blue stripe on its side
  def.part('body', green, [0, 0, 0.08], [0.12, 0.14, 0.2], [-0.2, 0, 0]);
  for (const side of [1, -1]) def.part('body', blue, [0.075 * side, 0.02, 0.08], [0.05, 0.1, 0.12], [-0.2, 0, 0], null, 0.06);
  // head: two big round eyes meeting on top, a pale face
  def.bone('head', 'body', [0, 0.02, 0.26]);
  for (const side of [1, -1]) def.part('head', blue, [0.075 * side, 0.05, 0.34], [0.1, 0.1, 0.1], [0, 0, 0], null, 0.12);
  def.part('head', green, [0, -0.02, 0.4], [0.075, 0.065, 0.05], [0, 0, 0], null, 0.1);
  // the long abdomen: six segments with dark rings, on its own bone so it can curl a little
  def.bone('abd', 'body', [0, 0, -0.1]);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const z = -0.2 - i * 0.26;
    const r = lerp(0.068, 0.045, i / (n - 1));
    def.part('abd', blue, [0, 0, z], [r, r, 0.15], [0, 0, 0], null, i % 2 ? -0.04 : 0.02);
    def.part('abd', ink, [0, 0, z - 0.13], [r * 0.95, r * 0.95, 0.03]);
  }
  def.part('abd', ink, [0, 0, -0.2 - n * 0.26 + 0.12], [0.03, 0.03, 0.05]);
  // legs tucked under the thorax
  for (const side of [1, -1]) {
    for (let i = 0; i < 3; i++) {
      const z = 0.16 - i * 0.08;
      segPart(def, 'body', inkSeg, [0.05 * side, -0.1, z], [0.1 * side, -0.16, z + 0.08], 0.018);
    }
  }
  // four wings out flat, each with its blur and a pterostigma near the tip
  const W = [
    { z: 0.14, span: 1.25, chord: 0.24, sweep: -0.08 },
    { z: 0.0, span: 1.2, chord: 0.28, sweep: 0.12 },
  ];
  for (const side of [1, -1]) {
    W.forEach((w, k) => {
      const b = `w${side > 0 ? 'L' : 'R'}${k}`;
      def.bone(b, 'body', [0.05 * side, 0.1, w.z]);
      def.bone(`${b}b`, 'body', [0.05 * side, 0.1, w.z]);
      const r = side > 0 ? [0, w.sweep, 0] : [0, Math.PI - w.sweep, 0];
      def.part(b, wing, [0.05 * side, 0.1, w.z], [w.span, 1, w.chord], r);
      def.part(`${b}b`, blur, [0.05 * side, 0.1, w.z], [w.span * 0.96, 1, w.chord * 1.1], r, 'blur');
    });
  }
  return def;
}

function striderRig(bank) {
  const def = new RigDef();
  const body = bank.ref('cast', RAMP('strider'));
  const pale = bank.ref('cast', RAMP('striderPale'));
  const seg = bank.ref('cast', RAMP('strider'), 'seg');
  def.bone('body', null, [0, 0.12, 0]);
  def.part('body', body, [0, 0.13, -0.04], [0.075, 0.06, 0.3], [0.05, 0, 0]);
  def.part('body', pale, [0, 0.1, -0.04], [0.05, 0.035, 0.26], [0.05, 0, 0]);
  def.part('body', body, [0, 0.15, 0.24], [0.06, 0.05, 0.09], [-0.1, 0, 0], null, 0.04);
  for (const side of [1, -1]) {
    def.part('body', pale, [0.045 * side, 0.165, 0.3], [0.03, 0.03, 0.03], [0, 0, 0], null, 0.1);
    segPart(def, 'body', seg, [0.03 * side, 0.16, 0.33], [0.09 * side, 0.2, 0.46], 0.016);
    segPart(def, 'body', seg, [0.09 * side, 0.2, 0.46], [0.13 * side, 0.19, 0.6], 0.014);
  }
  const legs = insectLegs(def, {
    ref: seg,
    legs: [
      { c: [0.05, 0.1, 0.2], k: [0.14, 0.18, 0.3], f: [0.17, 0.0, 0.44], t: [0.19, 0.0, 0.48], rf: 0.026, rt: 0.022, rs: 0.018 },
      { c: [0.06, 0.1, 0.05], k: [0.4, 0.27, 0.12], f: [1.0, 0.0, 0.3], t: [1.05, 0.0, 0.32] },
      { c: [0.05, 0.1, -0.03], k: [0.33, 0.22, -0.18], f: [0.78, 0.0, -0.72], t: [0.8, 0.0, -0.76] },
    ],
    rf: 0.032,
    rt: 0.026,
    rs: 0.02,
  });
  return { def, legs };
}

const _ring = { x: 0, z: 0 };

export function buildPond(K) {
  const { L, world, rng, cond, bank, heroes, rig } = K;
  const P = L.PUDDLE;
  const S = L.SITES;
  const water = () => K.modules.water;
  const level = (x, z) => water()?.levelAt?.(x, z) ?? L.waterLevelAt(x, z) ?? P.level;
  // open water (the water module knows the mud flats, the pebble and the docks), well inside the ellipse
  const inWater = (x, z, m = 0.86) => L.puddleE(x, z) < m && (water()?.isWater ? water().isWater(x, z) : true);
  const clearOf = (x, z, m = 0) => {
    if (Math.hypot(x - S.toadRock.x, z - S.toadRock.z) < S.toadRock.r + 1.2 + m) return false;
    if (Math.hypot(x - S.dockE.x, z - S.dockE.z) < 3 + m || Math.hypot(x - S.dockW.x, z - S.dockW.z) < 3 + m) return false;
    const raft = water()?.raft?.pos;
    if (raft && Math.hypot(x - raft.x, z - raft.z) < 3.2 + m) return false;
    return true;
  };
  const pondPoint = (m = 0.8) => {
    for (let i = 0; i < 40; i++) {
      const a = rng.next() * TAU, r = Math.sqrt(rng.next()) * m;
      const lx = Math.cos(a) * P.rx * r, lz = Math.sin(a) * P.rz * r;
      const [x, z] = L.toWorld(P, lx, lz);
      if (clearOf(x, z)) return [x, z];
    }
    return [P.x, P.z - 4];
  };

  // ------------------------------------------------------------------ the dragonfly
  const dfDef = dragonflyRig(bank);
  const [dx0, dz0] = pondPoint(0.7);
  const df = {
    pose: new Pose(dfDef),
    x: dx0, y: P.level + 1.4, z: dz0,
    ax: dx0, ay: P.level + 1.4, az: dz0,
    bx: dx0, by: P.level + 1.4, bz: dz0,
    h: rng.float(0, TAU),
    t: 0, dur: 2, dart: false,
    seed: rng.float(0, 50),
    pos: new THREE.Vector3(),
    beat: 0,
    away: false,
    curl: 0,
  };
  const dfOn = () => (cond.spring || cond.summer) && cond.day > 0.75 && cond.fair > 0.45;
  const dfTarget = (fromX = null, fromZ = null) => {
    let best = null, bd = -1;
    for (let i = 0; i < (fromX !== null ? 10 : 1); i++) {
      const p = rng.next() < 0.75 || fromX !== null ? pondPoint(0.95) : [df.x + rng.float(-3, 3), df.z + rng.float(-3, 3)];
      if (fromX === null) return inWater(p[0], p[1], 1.05) ? p : pondPoint(0.9);
      const d = Math.hypot(p[0] - fromX, p[1] - fromZ);
      if (d > bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  };
  function dfDart(fromX = null, fromZ = null) {
    const [x, z] = dfTarget(fromX, fromZ);
    df.ax = df.x; df.ay = df.y; df.az = df.z;
    df.bx = x; df.bz = z; df.by = level(x, z) + rng.float(0.8, 2.4);
    df.t = 0;
    df.dart = true;
    df.dur = clamp(Math.hypot(x - df.x, z - df.z) / 9, 0.3, 0.9);
    K.emit('dragonfly', 'dart', df.x, df.y, df.z);
  }
  function dfUpdate(dt, time) {
    df.t += dt;
    const f = heroes.frog;
    if (!df.dart && f.has && f.swimming && Math.hypot(f.x - df.x, f.z - df.z) < 3.5) dfDart(f.x, f.z);
    if (df.t > df.dur) {
      if (df.dart) {
        df.dart = false;
        df.t = 0;
        df.dur = rng.float(1.2, 4);
        df.ax = df.bx; df.ay = df.by; df.az = df.bz;
      } else dfDart();
    }
    if (df.dart) {
      const u = smooth(df.t / df.dur);
      df.x = lerp(df.ax, df.bx, u);
      df.y = lerp(df.ay, df.by, u) + Math.sin(u * Math.PI) * 0.3;
      df.z = lerp(df.az, df.bz, u);
      df.h = turnTo(df.h, Math.atan2(df.bx - df.ax, df.bz - df.az), dt * 14);
    } else {
      // hovering: a tiny drift, a slow look round
      df.x = df.ax + wob(time * 0.7, df.seed) * 0.05;
      df.z = df.az + wob(time * 0.6, df.seed + 2) * 0.05;
      df.y = df.ay + Math.sin(time * 2.3 + df.seed) * 0.04;
      df.h += wob(time * 0.3, df.seed + 5) * dt * 0.6;
    }
    df.pos.set(df.x, df.y, df.z);
  }
  function dfDraw(time) {
    const Pz = df.pose;
    Pz.reset();
    const tt = time + df.seed;
    const pitch = df.dart ? 0.12 : -0.05 + Math.sin(tt * 1.1) * 0.03;
    Pz.setRoot(df.x, df.y, df.z, df.h, pitch, 0, 1);
    // the abdomen bobs and lifts a little while it hovers
    Pz.rx[Pz.b('abd')] = -0.06 + Math.sin(tt * 1.7) * 0.04;
    Pz.ry[Pz.b('head')] = wob(tt * 0.8, df.seed) * 0.25;
    df.beat += 0.43;
    const sb = Math.sin(df.beat * TAU);
    for (const side of [1, -1]) {
      for (let k = 0; k < 2; k++) {
        const b = Pz.b(`w${side > 0 ? 'L' : 'R'}${k}`), bb = Pz.b(`w${side > 0 ? 'L' : 'R'}${k}b`);
        const ph = k ? 0.5 : 0; // fore and hind wings beat out of step
        Pz.rz[b] = (0.08 + 0.45 * Math.sin((df.beat + ph) * TAU)) * side;
        Pz.rz[bb] = (0.08 - 0.45 * Math.sin((df.beat + ph) * TAU)) * side;
      }
    }
    Pz.emit(0, 0);
    const G = K.glints;
    G.add(Pz, 'head', [0.075, 0.05, 0.34], [0.1, 0.1, 0.1], 0.025);
    G.add(Pz, 'head', [-0.075, 0.05, 0.34], [0.1, 0.1, 0.1], 0.025);
  }

  // ------------------------------------------------------------------ the water striders
  const { def: stDef, legs: stLegs } = striderRig(bank);
  const dimple = bank.ref('flat', RAMP('dimple'), 'disc', { cap: 64 });
  const meniscus = bank.ref('flat', RAMP('ripple'), 'ring', { cap: 64 });
  const rings = []; // my own little stroke rings when the water module has no ripple()
  const sts = [0, 1, 2, 3].map((i) => {
    const [x, z] = pondPoint(0.75);
    return {
      i,
      pose: new Pose(stDef),
      x, z,
      h: rng.float(0, TAU),
      v: 0,
      turn: 0,
      t: rng.float(0, 2),
      next: rng.float(0.6, 2.4),
      stroke: 1, // 0..1 through the last stroke (the legs' sweep)
      flee: 0,
      fx: 0, fz: 0,
      seed: rng.float(0, 40),
      scale: rng.float(0.92, 1.08),
      pos: new THREE.Vector3(x, P.level, z),
    };
  });
  const stOn = () => !cond.winter;
  function stStroke(s, power) {
    s.v = Math.min(3.2, s.v + power);
    s.stroke = 0;
    const w = water();
    const bx = s.x - Math.sin(s.h) * 0.2, bz = s.z - Math.cos(s.h) * 0.2;
    if (w?.ripple) w.ripple(bx, bz, 0.22 + power * 0.06);
    else if (rings.length < 24) rings.push({ x: bx, z: bz, t: 0, s: 0.5 + power * 0.2 });
    if (viewOk(s.x, s.z)) K.emit('strider', 'stroke', s.x, P.level, s.z);
  }
  const viewOk = (x, z) => Math.hypot(x - rig.target.x, z - rig.target.z) < 30;
  function stUpdate(dt, time) {
    const f = heroes.frog;
    for (const s of sts) {
      s.t += dt;
      s.flee = Math.max(0, s.flee - dt);
      // the frog swimming near: scatter
      if (f.has && f.swimming && Math.hypot(f.x - s.x, f.z - s.z) < 4 && s.flee < 0.5) {
        s.flee = 1.8;
        s.fx = f.x;
        s.fz = f.z;
      }
      if (s.t > s.next) {
        s.t = 0;
        if (s.flee > 0) {
          s.h = turnTo(s.h, Math.atan2(s.x - s.fx, s.z - s.fz) + rng.float(-0.4, 0.4), 2.2);
          stStroke(s, 1.7);
          s.next = rng.float(0.22, 0.35);
        } else {
          // turn a little (or back into the water, away from the pebble and the raft), then stroke
          let goal = s.h + rng.float(-1, 1);
          const ahead = (d) => [s.x + Math.sin(goal) * d, s.z + Math.cos(goal) * d];
          for (let k = 0; k < 8; k++) {
            const [ax, az] = ahead(2.2);
            if (inWater(ax, az, 0.84) && clearOf(ax, az)) break;
            goal = k < 4 ? Math.atan2(P.x - s.x, P.z - s.z) + rng.float(-0.8, 0.8) : rng.float(0, TAU);
          }
          s.turn = angDiff(s.h, goal);
          s.h = goal;
          stStroke(s, rng.float(0.8, 1.3) * (cond.night ? 0.6 : 1));
          s.next = rng.float(0.9, 2.8) * (cond.night ? 2 : 1) * (cond.rain > 0.5 ? 0.8 : 1);
        }
      }
      // glide with drag; keep in the water
      s.v *= Math.exp(-dt * 2.2);
      s.stroke = Math.min(1, s.stroke + dt * 3.2);
      let nx = s.x + Math.sin(s.h) * s.v * dt, nz = s.z + Math.cos(s.h) * s.v * dt;
      if (!inWater(nx, nz, 0.9) || !clearOf(nx, nz, -0.6)) {
        s.v *= 0.3;
        nx = s.x;
        nz = s.z;
        s.h += Math.PI * 0.6;
      }
      s.x = nx;
      s.z = nz;
      s.pos.set(s.x, level(s.x, s.z), s.z);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      rings[i].t += dt;
      if (rings[i].t > 1.4) rings.splice(i, 1);
    }
  }
  const _f = new THREE.Vector3();
  function stDraw(time) {
    for (const s of sts) {
      const Pz = s.pose;
      Pz.reset();
      const y = level(s.x, s.z) + 0.005;
      Pz.setRoot(s.x, y, s.z, s.h, 0, 0, s.scale);
      // the stroke: middle legs sweep back fast and come forward slowly, hind legs trail
      const sw = s.stroke < 0.3 ? s.stroke / 0.3 : 1 - (s.stroke - 0.3) / 0.7;
      for (const Lg of stLegs) {
        const fi = Pz.b(Lg.f);
        if (Lg.i === 1) Pz.ry[fi] = lerp(-0.25, 0.45, sw) * Lg.side;
        else if (Lg.i === 2) Pz.ry[fi] = lerp(0, 0.12, sw) * Lg.side;
        else Pz.ry[fi] = Math.sin(time * 1.3 + s.seed) * 0.05 * Lg.side;
      }
      Pz.oy[Pz.b('body')] = Math.sin(time * 2 + s.seed) * 0.005;
      Pz.emit(0, 0);
      // dimples and meniscus rings at the feet (the tarsus tips' world positions)
      for (const Lg of stLegs) {
        const ti = Pz.b(Lg.t);
        const m = Pz.mats[ti];
        // the foot point in rest space (the tibia's end): read back from the leg spec
        const fp = FEET[Lg.i];
        _f.set(fp[0] * Lg.side, 0, fp[2]).applyMatrix4(m);
        const r = Lg.i === 0 ? 0.08 : 0.12;
        pushPart(dimple, _f.x, y + 0.004, _f.z, 0, 0, 0, r * s.scale, 1, r * s.scale);
        pushPart(meniscus, _f.x, y + 0.006, _f.z, 0, 0, 0, r * 1.3 * s.scale, 1, r * 1.3 * s.scale);
      }
      K.shadows.add(s.x, y, s.z, 0.12, 0.3, s.h, 0.6);
    }
    for (const r of rings) {
      const k = r.t / 1.4;
      const rad = lerp(0.2, 1.2, Math.sqrt(k)) * r.s;
      if (k < 0.85) pushPart(meniscus, r.x, level(r.x, r.z) + 0.006, r.z, 0, 0, 0, rad, 1, rad);
    }
  }
  const FEET = [
    [0.17, 0, 0.44],
    [1.0, 0, 0.3],
    [0.78, 0, -0.72],
  ];

  return {
    update(dt, time) {
      if (dfOn()) dfUpdate(dt, time);
      if (stOn()) stUpdate(dt, time);
    },
    draw(time) {
      if (dfOn()) dfDraw(time);
      if (stOn()) stDraw(time);
    },
    alarm(x, z, r) {
      if (Math.hypot(df.x - x, df.z - z) < r + 3) dfDart(x, z);
      for (const s of sts) {
        if (Math.hypot(s.x - x, s.z - z) < r) {
          s.flee = 1.6;
          s.fx = x;
          s.fz = z;
        }
      }
    },
    creatures: () => [
      ...(dfOn() ? [{ id: 'dragonfly', kind: 'dragonfly', pos: df.pos, state: df.dart ? 'dart' : 'hover' }] : []),
      ...(stOn() ? sts.map((s) => ({ id: `strider${s.i}`, kind: 'strider', pos: s.pos, state: s.flee > 0 ? 'flee' : 'skate' })) : []),
    ],
    dragonfly: df,
    striders: sts,
  };
}
