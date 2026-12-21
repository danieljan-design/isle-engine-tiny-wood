import * as THREE from 'three';
import { RigDef, Pose, TAU, clamp, lerp, smooth, wob, RAMP, segPart, U } from './life-kit.js';

// Moths at night, circling the hamlet's lanterns (and its lit windows): soft buff moths about 0.5 m long, wings a
// metre across, a furry body, feathery antennae, darker marks on the forewings. Two to a light, for the three lights
// nearest the view (they flutter over when the view moves on), looping round the light at a wobbling radius and now
// and then bumping into it. Out from dusk to dawn while the lamps are lit, not in the rain or the cold.

function mothRig(bank) {
  const def = new RigDef();
  const fur = bank.ref('cast', RAMP('moth'));
  const dark = bank.ref('cast', RAMP('mothDark'));
  const darkSeg = bank.ref('cast', RAMP('mothDark'), 'seg');
  const fore = bank.ref('cast', RAMP('moth'), 'fore');
  const hind = bank.ref('cast', RAMP('moth'), 'hind');
  const mark = bank.ref('cast', RAMP('mothDark'), 'dot2');
  def.bone('body', null, [0, 0, 0]);
  def.part('body', fur, [0, 0, 0.04], [0.1, 0.09, 0.13]);
  def.part('body', fur, [0, -0.01, -0.17], [0.075, 0.07, 0.17], [0.1, 0, 0], null, -0.05);
  def.part('body', fur, [0, 0.0, 0.17], [0.07, 0.065, 0.06], [0, 0, 0], null, 0.04);
  for (const side of [1, -1]) {
    def.part('body', dark, [0.045 * side, 0.01, 0.2], [0.032, 0.036, 0.032]);
    // feathery antennae: a stem with a flattened plume
    segPart(def, 'body', darkSeg, [0.03 * side, 0.04, 0.21], [0.12 * side, 0.1, 0.38], 0.014);
    def.part('body', fur, [0.09 * side, 0.08, 0.32], [0.05, 0.012, 0.1], [0, 0.45 * side, 0], null, -0.08);
  }
  for (const side of [1, -1]) {
    const w = side > 0 ? 'wL' : 'wR';
    def.bone(w, 'body', [0.05 * side, 0.03, 0.05]);
    const r = side > 0 ? [0, 0.15, 0] : [0, -0.15, Math.PI];
    def.part(w, fore, [0.05 * side, 0.03, 0.08], [0.56, 1, 0.5], r);
    def.part(w, hind, [0.05 * side, 0.025, -0.02], [0.42, 1, 0.42], r, null, 0.04);
    // a dark kidney mark and a band on the forewing
    def.part(w, mark, [(0.05 + 0.3) * side, 0.036, 0.16], [0.05, 1, 0.035], r);
    def.part(w, mark, [(0.05 + 0.44) * side, 0.036, 0.1], [0.025, 1, 0.12], [r[0], r[1] + 0.5 * side, r[2]]);
  }
  return def;
}

export function buildMoths(K) {
  const { L, world, rng, cond, bank, rig, ctx } = K;
  const S = L.SITES;
  const def = mothRig(bank);
  const NM = 6;
  const moths = Array.from({ length: NM }, (_, i) => ({
    i,
    pose: new Pose(def),
    x: S.hamlet.x, y: 2, z: S.hamlet.z,
    lx: S.hamlet.x, ly: 2, lz: S.hamlet.z, // the light it circles
    tl: null,
    a: rng.float(0, TAU),
    w: rng.float(2, 3.4) * (i % 2 ? 1 : -1),
    rad: rng.float(0.6, 1.1),
    bump: 0,
    next: rng.float(3, 9),
    flap: rng.float(0, 1),
    seed: rng.float(0, 60),
    h: 0,
    pos: new THREE.Vector3(),
    travel: 0,
  }));

  // the lights: the props' lanterns when it lists them, else the engine's night lights round the hamlet
  const lanternList = () => {
    const P = K.modules.props;
    // props' glow-worm lanterns (lanterns.list: { x, y, z, bead: [x, y, z], lit }), the lit ones
    const raw = Array.isArray(P?.lanterns?.list) ? P.lanterns.list : Array.isArray(P?.lanterns) ? P.lanterns : null;
    if (raw && raw.length) {
      const out = [];
      for (const l of raw) {
        if (l.lit === false) continue;
        const b = Array.isArray(l.bead) ? { x: l.bead[0], y: l.bead[1], z: l.bead[2] } : l.lamp?.pos || l.light?.pos || l.pos || l;
        if (b && Number.isFinite(b.x)) out.push({ x: b.x, y: b.y ?? world.heightAt(b.x, b.z) + 1.5, z: b.z, light: l.lamp || null });
      }
      return out;
    }
    const out = [];
    for (const l of ctx.engine.lights || []) {
      if (!l.night || !l.pos || l.radius > 7) continue;
      if (Math.hypot(l.pos.x - S.hamlet.x, l.pos.z - S.hamlet.z) > S.hamlet.r + 6) continue;
      if (l.pos.y < world.heightAt(l.pos.x, l.pos.z) + 0.6) continue;
      out.push({ x: l.pos.x, y: l.pos.y, z: l.pos.z, light: l });
    }
    return out;
  };
  let lamps = [];
  let pickT = 0;
  const assign = (instant) => {
    lamps = lanternList();
    if (!lamps.length) return;
    const cx = rig.target.x, cz = rig.target.z;
    const near = lamps.map((l) => [Math.hypot(l.x - cx, l.z - cz), l]).sort((a, b) => a[0] - b[0]).slice(0, 3).map((e) => e[1]);
    moths.forEach((m, i) => {
      // two to a light; with fewer lights, fewer moths
      const l = near[Math.floor(i / 2)] || null;
      if (!l) {
        m.tl = null;
        return;
      }
      if (m.tl === l) return;
      m.tl = l;
      if (instant) {
        m.lx = l.x;
        m.ly = l.y;
        m.lz = l.z;
        m.travel = 0;
      } else m.travel = 1;
    });
  };
  const on = () => cond.lamps > 0.5 && cond.night && !cond.cold && cond.rain < 0.5;

  function update(dt, time) {
    if (!on()) return;
    pickT -= dt;
    if (pickT < 0 || cond.jump) {
      pickT = 3;
      assign(cond.jump || !moths[0].tl);
    }
    for (const m of moths) {
      if (!m.tl) continue;
      // fly over to a new light, else circle this one
      const k = m.travel > 0 ? Math.min(1, dt * 0.8) : 1;
      m.lx += (m.tl.x - m.lx) * k;
      m.ly += (m.tl.y - m.ly) * k;
      m.lz += (m.tl.z - m.lz) * k;
      if (m.travel > 0 && Math.hypot(m.tl.x - m.lx, m.tl.z - m.lz) < 0.3) m.travel = 0;
      m.a += m.w * dt * (1 + 0.4 * wob(time * 0.6, m.seed));
      m.next -= dt;
      if (m.next < 0 && m.bump <= 0) {
        m.bump = 1;
        m.next = rng.float(4, 11);
      }
      let rad = m.rad * (1 + 0.35 * wob(time * 0.5, m.seed + 2));
      if (m.bump > 0) {
        // a dart in to the light and a tumble back out
        m.bump -= dt * 1.6;
        const u = 1 - m.bump;
        rad *= u < 0.4 ? 1 - smooth(u / 0.4) * 0.85 : 0.15 + smooth((u - 0.4) / 0.6) * 0.85;
        if (u > 0.38 && u < 0.42) K.emit('moth', 'bump', m.lx, m.ly, m.lz);
      }
      const px = m.x, pz = m.z;
      m.x = m.lx + Math.cos(m.a) * rad;
      m.z = m.lz + Math.sin(m.a) * rad;
      m.y = m.ly + wob(time * 0.9, m.seed + 5) * 0.45 + Math.sin(time * 7 + m.seed) * 0.05;
      if (Math.hypot(m.x - px, m.z - pz) > 1e-4) m.h = Math.atan2(m.x - px, m.z - pz);
      m.pos.set(m.x, m.y, m.z);
    }
  }
  function draw(time) {
    if (!on()) return;
    for (const m of moths) {
      if (!m.tl) continue;
      const P = m.pose;
      P.reset();
      m.flap += 0.31;
      const s = Math.sin(m.flap * TAU);
      P.setRoot(m.x, m.y, m.z, m.h, -0.1, Math.sin(m.a * 2) * 0.2, 1);
      P.rz[P.b('wL')] = 0.35 + 0.75 * s;
      P.rz[P.b('wR')] = -(0.35 + 0.75 * s);
      P.emit(0, 0);
    }
  }

  return {
    update,
    draw,
    creatures: () => (on() ? moths.filter((m) => m.tl).map((m) => ({ id: `moth${m.i}`, kind: 'moth', pos: m.pos, state: m.bump > 0 ? 'bump' : 'circle' })) : []),
    list: moths,
    get lamps() {
      return lamps;
    },
  };
}
