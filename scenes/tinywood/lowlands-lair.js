import * as THREE from 'three';
import { Builder, at, vary, flat, boxC, cyl, cone, ball, blob, tube } from '../../engine/geo.js';
import { Rng, vnoise, smoothstep, lerp } from '../../engine/noise.js';
import { Geo, glowcap } from './lowlands-geo.js';
import { hallMats } from './hall-dress.js';
import { lowMats, geoMesh, mistMesh } from './lowlands-kit.js';

// Glowcap Hollow and the cave, the lair (STORY-gloam beat 7 `lair`, section 4; docs/tinywood/lowlands.md). The
// spiders' deepest place and the story's last fight. Glowing caps (the glow-worm green: the only place the green light
// is left, dim and sickly), thick web sheets and a tunnel of web leading into the cave, a floor of husks and bones,
// wrapped carcasses hung up, seven egg sacs (sac1..sac7, each burns), the black pool with pale things in it, glow-worm
// threads from the cave's roof, the last lantern (it never went out), and the open floor where Old Mother Silk stands
// (the arena: no colliders in it), its rim dressed with her leavings.
//
// The cave in the plan (layout.js CAVE) is 5 m wide and 7.6 m deep: too small for a mother the size of a house. So the
// arena is the hollow's floor in front of the cave, the bank's cliff with the cave in it behind her; she comes out of
// the cave to fight.
//
// buildLair(ctx, K, S) -> { sacs, last, arena, cocoons, posts, lights, mist, caps }

const TAU = Math.PI * 2;
const PI = Math.PI;

export function buildLair(ctx, K, S) {
  const { world, layout: L, scene, engine } = ctx;
  const H = K.H;
  const C = L.CAVE;
  const M = K.M;
  const HM = hallMats();
  const LM = lowMats();
  const rng = new Rng(5813);
  const b = S.b;
  const FLOOR = C.floorY;
  // the cave's frame: s along its axis (out of it, 0 at the mouth), t across it
  const Dx = C.dir[0], Dz = C.dir[1], Ax = C.dir[1], Az = -C.dir[0];
  const W = (s, t) => [C.mouth.x + Dx * s + Ax * t, C.mouth.z + Dz * s + Az * t];
  const S0 = 0.1, S1 = -C.len - 0.9;
  /** the vault's ceiling over (s, t) inside the cave (as terrain-joins.js draws it) */
  const ceil = (s, t) => {
    const u = Math.min(1, Math.max(0, (s - S0) / (S1 - S0)));
    const hw = C.hw * (1.02 - 0.12 * u), h = C.h * (1 - 0.16 * u);
    return FLOOR + h * Math.sqrt(Math.max(0, 1 - (t / hw) ** 2));
  };
  const offPath = (x, z, m) => {
    const p = L.pathAt(x, z);
    return p.d > p.w + m;
  };

  // ---- the arena: the open floor before the cave, about 14 m across ------------------------------------------
  const arena = { x: 10, z: 79, r: 7 };
  arena.y = H(arena.x, arena.z);
  const inArena = (x, z, m = 0) => Math.hypot(x - arena.x, z - arena.z) < arena.r + m;
  // a point on the arena's rim at angle a (radians, 0 = +x), m metres out
  const rim = (a, m = 1) => [arena.x + Math.cos(a) * (arena.r + m), arena.z + Math.sin(a) * (arena.r + m)];
  const toCave = Math.atan2(C.mouth.z - arena.z, C.mouth.x - arena.x);
  /** the flattest spot on the rim between angles a0 and a1, m out, wide r: its angle */
  const flatRim = (a0, a1, m, r) => {
    let best = a0, bv = Infinity;
    for (let k = 0; k <= 16; k++) {
      const a = a0 + ((a1 - a0) * k) / 16;
      const [x, z] = rim(a, m);
      if (L.edgeDist(x, z) < r + 0.8) continue;
      let lo = Infinity, hi = -Infinity;
      for (let q = 0; q < 8; q++) {
        const h = H(x + Math.cos(q * 0.785) * r, z + Math.sin(q * 0.785) * r);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      if (hi - lo < bv) (bv = hi - lo), (best = a);
    }
    return best;
  };

  // ---- the glowing caps ------------------------------------------------------------------------------------------
  const gs = new Geo(), gc = new Geo(), gg = new Geo();
  const caps = [];
  const cap = (x, z, kind, s, o = {}) => {
    if (o.free !== false && (inArena(x, z, 0.5) || !offPath(x, z, 0.5 + s * 0.3))) return;
    if (L.edgeDist(x, z) < 0.8) return;
    const y = o.y ?? H(x, z);
    caps.push(glowcap(gs, gc, x, y, z, kind, s, rng, { lean: o.lean ?? 0.14, gills: gg }));
    K.solids.push({ x, z, r: 0.3 + s * 0.3 });
  };
  const clump = (x, z, n, r, s0, s1, kinds = ['bonnet', 'bonnet', 'button', 'parasol']) => {
    for (let i = 0; i < n; i++) {
      const a = rng.float(0, TAU), d = r * Math.sqrt(rng.next());
      cap(x + Math.cos(a) * d, z + Math.sin(a) * d, kinds[rng.int(0, kinds.length - 1)], rng.float(s0, s1));
    }
  };
  // at the cave's mouth, both jambs: the brightest of the hollow, so the way in reads at night
  for (const sd of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const [x, z] = W(rng.float(-0.3, 2.2), sd * rng.float(2.4, 4.2));
      cap(x, z, i % 3 ? 'bonnet' : 'button', rng.float(0.6, 1.5));
    }
  }
  // inside, along the walls (small: the roof is low)
  for (let i = 0; i < 16; i++) {
    const s = rng.float(-7.2, -0.6), sd = i % 2 ? 1 : -1, t = sd * rng.float(1.6, 2.15);
    const [x, z] = W(s, t);
    if (Math.hypot(x - C.pool.x, z - C.pool.z) < C.pool.r + 0.4) continue;
    cap(x, z, i % 3 ? 'button' : 'bonnet', rng.float(0.4, 0.8), { free: false, lean: 0.25 });
  }
  // round the pool's far side, a ring
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.4;
    const x = C.pool.x + Math.cos(a) * (C.pool.r + 0.5), z = C.pool.z + Math.sin(a) * (C.pool.r + 0.5);
    const q = L.caveLocal(x, z);
    if (Math.abs(q.t) > 2.1 || q.s < -7.4) continue;
    cap(x, z, 'button', rng.float(0.35, 0.6), { free: false });
  }
  // along the bank's foot either side of the cave, and big ones out in the hollow
  for (let i = 0; i < 9; i++) {
    const a = PI * 0.15 + (i / 8) * PI * 0.55 + rng.float(-0.05, 0.05);
    const r = GLOWB(L).rNear + rng.float(0.6, 2.4);
    const B = L.GLOWCAP.bank;
    const ang = Math.atan2(C.dir[1], C.dir[0]) + (i % 2 ? 1 : -1) * (0.45 + (i / 9) * 0.9);
    void a;
    cap(B.x + Math.cos(ang) * r, B.z + Math.sin(ang) * r, i % 3 ? 'bonnet' : 'parasol', rng.float(1.0, 2.2));
  }
  clump(L.SITES.gcGlowRing.x, L.SITES.gcGlowRing.z, 9, 3.2, 0.6, 1.8);
  clump(16, 68, 6, 3.0, 0.8, 2.0);
  clump(4, 64, 5, 2.5, 0.8, 1.8);
  clump(-2, 70, 5, 2.0, 0.6, 1.4);
  clump(24, 70, 5, 3.0, 1.0, 2.4);
  // round the arena's rim, on the far side from the cave (her light: a few great sickly parasols)
  for (let i = 0; i < 8; i++) {
    const [x, z] = rim(toCave + PI * 0.55 + (i / 7) * PI * 0.9, rng.float(0.8, 2.6));
    cap(x, z, i % 3 === 1 ? 'parasol' : 'bonnet', rng.float(1.1, 2.1));
  }
  // (the caps' three meshes are made after the second pass below, which adds its own caps to the same Geos)

  // ---- webs: a tunnel of web out from the mouth, thick sheets inside, webs over the bank and round the arena ----
  // (the trail comes in along the cliff's foot from the +t side: on that side the tunnel is only a high valance)
  const fy = (s, t) => H(...W(s, t));
  const lipL = [...W(0.25, -2.55)], lipR = [...W(0.25, 2.55)];
  const lipLy = FLOOR + 3.3, lipRy = FLOOR + 3.3;
  const stA = (() => { const [x, z] = K.clear(...W(5.2, -3.6), 1.0); return S.deadStem(x, z, { h: 6.2, bend: [-0.5 * Dx, -0.5 * Dz] }); })();
  const stB = (() => { const [x, z] = K.clear(...W(9.2, -4.6), 1.0); return S.deadStem(x, z, { h: 7.0, bend: [-0.4 * Dx, -0.4 * Dz] }); })();
  const stC = (() => { const [x, z] = K.clear(...W(3.6, 4.0), 1.2); return S.deadStem(x, z, { h: 6.4, bend: [-0.6 * Dx, -0.6 * Dz] }); })();
  // the left wall: from the mouth's lip out to the stems, down to the ground
  S.sheet([lipL[0], lipLy, lipL[1]], stA.pointAt(0.7), { drop: 6, thick: 1.6, hem: 0.75, belly: 0.4 });
  S.sheet(stA.pointAt(0.72), stB.pointAt(0.66), { drop: 6, thick: 1.3, hem: 0.6 });
  // the roof: from the lip over to the stems (pinned at its corners), and the right side's valance, high
  S.sheet4([lipL[0], lipLy + 0.2, lipL[1]], [lipR[0], lipRy + 0.2, lipR[1]], stA.pointAt(0.92), stC.pointAt(0.92), { thick: 1.4, belly: -0.5, nu: 7, nv: 6 });
  S.sheet([lipR[0], lipRy + 0.1, lipR[1]], stC.pointAt(0.9), { drop: 1.1, thick: 1.5, hem: 0.3 });
  S.sheet(stC.pointAt(0.95), stB.pointAt(0.95), { drop: 1.4, thick: 1.2, hem: 0.3 });
  // the mouth's jambs: a sheet down each side, the way in left open in the middle
  for (const sd of [-1, 1]) {
    const a = W(0.15, sd * 2.5), c = W(0.15, sd * 1.2);
    S.sheet([a[0], FLOOR + 3.0, a[1]], [c[0], FLOOR + 3.4, c[1]], { drop: 4, thick: 1.8, hem: 0.85, belly: 0.15 });
  }
  {
    const a = W(0.15, -1.3), c = W(0.15, 1.3);
    S.sheet([a[0], FLOOR + 3.45, a[1]], [c[0], FLOOR + 3.5, c[1]], { drop: 0.9, thick: 1.6, hem: 0.2 });
  }
  // inside: the corners of the vault filled, the back wall all web, a sheet half across at the pool
  for (const s of [-3.0, -5.5, -7.2]) {
    for (const sd of [-1, 1]) {
      // (left open round the last lantern, so it shows)
      if (sd < 0 && s < -5) continue;
      // (and open over the pool, s -5.4 t 0.9, so it shows from the mouth)
      if (sd > 0 && s === -5.5) continue;
      const a = W(s, sd * 2.2), c = W(s - 1.6, sd * 2.0), up = W(s - 0.8, sd * 0.9);
      S.fan([up[0], ceil(s - 0.8, sd * 0.9) - 0.1, up[1]], [a[0], FLOOR + 0.05, a[1]], [c[0], FLOOR + 0.05, c[1]], { thick: 1.7, hem: 0.7 });
    }
  }
  {
    const a = W(-7.6, -2.0), c = W(-7.6, 2.0);
    S.sheet([a[0], ceil(-7.6, -1.2), a[1]], [c[0], ceil(-7.6, 1.2), c[1]], { drop: 4, thick: 2.2, hem: 0.95 });
    // (Dec 7: the sheet that hung half across in front of the pool hid it from the camera; gone)
  }
  // over the bank's face above the cave, hung from the lip's moss
  for (const [t0, t1] of [[-6, -3], [3.2, 6.4]]) {
    const a = W(-0.6, t0), c = W(-0.6, t1);
    const ya = L.glowBankAt(...a), yc = L.glowBankAt(...c);
    S.sheet([a[0], ya, a[1]], [c[0], yc, c[1]], { drop: 5, thick: 1.4, hem: 0.7, belly: 0.6 });
  }
  // round the arena's rim: tall stems with sheets between them on the side away from the play camera only (Dec 7:
  // on the near side, the side the camera looks from at az 45, 7 m of web stood up over her whole floor), an orb,
  // and a cable with a wrapped kill on it. The near rim gets low ground webs, never over 1 m.
  const rimStems = [];
  for (let i = 0; i < 3; i++) {
    const [x, z] = rim(toCave + 1.25 + i * 0.5, 2.0 + (i % 2) * 0.8);
    if (L.edgeDist(x, z) < 1.2) continue;
    rimStems.push(S.deadStem(x, z, { h: rng.float(6, 8), bend: [(arena.x - x) * 0.06, (arena.z - z) * 0.06] }));
  }
  for (let i = 0; i + 1 < rimStems.length; i++) {
    S.sheet(rimStems[i].pointAt(0.9), rimStems[i + 1].pointAt(0.85), { drop: 6, thick: 1.4, hem: 0.6 });
    if (i === 0) S.orb(rimStems[i].pointAt(0.55), rimStems[i + 1].pointAt(0.5), { drop: 2.8, size: 1.4 });
  }
  for (const da of [PI - 0.7, PI - 0.1, PI + 0.5]) {
    const [x, z] = rim(toCave + da, 1.2);
    if (L.edgeDist(x, z) < 1.2) continue;
    const a = toCave + da;
    const tx = -Math.sin(a), tz = Math.cos(a);
    S.fan([x, H(x, z) + 0.8, z], [x + tx * 1.8 - Math.cos(a) * 0.4, H(x + tx * 1.8, z + tz * 1.8) + 0.04, z + tz * 1.8 - Math.sin(a) * 0.4], [x - tx * 1.8 - Math.cos(a) * 0.4, H(x - tx * 1.8, z - tz * 1.8) + 0.04, z - tz * 1.8 - Math.sin(a) * 0.4], { thick: 1.5, hem: 0.3 });
  }

  // ---- carcasses wrapped and hung --------------------------------------------------------------------------------
  const cocoons = [];
  {
    const [x, z] = W(-1.2, 1.55);
    cocoons.push(S.cocoon({ id: 'lw.c1', from: [x, ceil(-1.2, 1.55), z], thread: 0.35, len: 1.6, kind: 'bloody', holds: 'husk' }));
    const [x2, z2] = W(-3.6, -1.7);
    cocoons.push(S.cocoon({ id: 'lw.c2', from: [x2, ceil(-3.6, -1.7), z2], thread: 0.25, len: 1.3, kind: 'fresh', holds: 'husk' }));
    if (rimStems.length >= 2) {
      const cab = S.cable(rimStems[0].pointAt(0.97), rimStems[1].pointAt(0.97), { sag: 0.7, band: 0.6 });
      cocoons.push(S.cocoon({ id: 'lw.c3', from: cab(0.5), thread: 1.0, len: 2.0, kind: 'bloody', holds: 'husk' }));
      S.bloodPool(cab(0.5)[0], cab(0.5)[2], 0.9, { light: -0.1 });
    }
    // and a carcass on a thread from the web roof of the tunnel: a kill, half eaten
    const tip = stA.pointAt(0.93);
    S.strand(tip, [tip[0] + Dx * 0.6, tip[1] - 2.0, tip[2] + Dz * 0.6], { sag: 0.02 });
    S.carcass(tip[0] + Dx * 0.6, tip[2] + Dz * 0.6, { y: tip[1] - 2.0, l: 1.0, seed: 3 });
    S.bloodPool(tip[0] + Dx * 0.6, tip[2] + Dz * 0.6, 0.6, {});
  }

  // ---- a floor of husks and bones -----------------------------------------------------------------------------
  // a spider's cast skin (dress2, Dec 7: the old husk stood on eight arched legs and passed for a live spider): flat,
  // broken and hollow. The abdomen a collapsed chalky shell split along its back, the black of its empty inside
  // showing; the head shell lying apart on its side; the legs snapped into pieces lying flat in a mess, some gone.
  // Nothing on it stands over a hand's height. Chalky yellow-grey (LM.husk), never the live spiders' near black.
  const husk = (x, z, s, ry, seed = x * 1.7 + z) => {
    const y = H(x, z);
    const m = at(x, y, z, ry, s);
    const hr = new Rng(Math.floor(Math.abs(seed) * 97) + 11);
    // the abdomen: two caved-in halves of shell lying apart, the split between them black
    for (const sd of [-1, 1]) {
      b.add(vary(blob(0.4, { detail: 1, lump: 0.22, seed: seed + sd, squash: 0.32, flatBottom: 0.5 }), 0.06 + hr.float(-0.05, 0.08), 0), LM.husk, m.clone().multiply(at(sd * 0.2, 0.02, -0.42, sd * 0.35, [0.62, 1, 1.25], 0, sd * 0.35)));
    }
    b.add(vary(blob(0.3, { detail: 0, lump: 0.1, seed, squash: 0.2, flatBottom: 0.8 }), -0.35, 1), LM.husk, m.clone().multiply(at(0, 0.03, -0.42, 0, [0.6, 1, 1.4]))); // the empty inside
    for (let k = 0; k < 4; k++) b.add(vary(boxC(0.1, 0.02, 0.16), 0.12, 0), LM.husk, m.clone().multiply(at(hr.float(-0.35, 0.35), 0.03, -0.42 + hr.float(-0.5, 0.5), hr.float(0, TAU), 1, hr.float(-0.4, 0.4), hr.float(-0.4, 0.4)))); // flakes of it
    // the head shell, tipped on its side a little way off, its eye pits dark
    const hm = m.clone().multiply(at(hr.float(-0.25, 0.25), 0.1, 0.42, hr.float(-0.8, 0.8), 1, 0, 1.3));
    b.add(vary(blob(0.2, { detail: 1, lump: 0.1, seed: seed + 5, squash: 0.55, flatBottom: 0.3 }), 0.1, 0), LM.husk, hm);
    b.add(vary(boxC(0.12, 0.05, 0.05), -0.4, 1), LM.husk, hm.clone().multiply(at(0, 0.08, 0.17)));
    // the legs: snapped, lying flat in pieces, pointing every way (five to seven of the eight left)
    const nl = hr.int(5, 7);
    for (let i = 0; i < nl; i++) {
      const a = hr.float(0, TAU), d0 = hr.float(0.05, 0.5);
      const ox = Math.cos(a) * d0, oz = Math.sin(a) * d0 - 0.05;
      let px = ox, pz = oz, dir = a + hr.float(-0.6, 0.6);
      const segs = hr.int(2, 3);
      for (let k = 0; k < segs; k++) {
        const l = hr.float(0.28, 0.48);
        const qx = px + Math.cos(dir) * l, qz = pz + Math.sin(dir) * l;
        const lift = k === 0 ? 0.06 : 0.03;
        b.add(vary(tube([new THREE.Vector3(px, lift, pz), new THREE.Vector3(qx, 0.025, qz)], 0.032 - k * 0.006, 4), 0.02 + k * 0.05, 0), LM.husk, m);
        // the joint broke: the next piece lies off at an angle, sometimes apart
        px = qx + (hr.next() < 0.4 ? hr.float(-0.12, 0.12) : 0);
        pz = qz + (hr.next() < 0.4 ? hr.float(-0.12, 0.12) : 0);
        dir += hr.float(-1.6, 1.6);
      }
    }
    K.solids.push({ x, z, r: 1.0 * s });
  };
  {
    // inside the cave
    for (const [s, t, sc] of [[-2.2, -1.2, 0.9], [-3.4, -1.8, 0.7], [-7.0, -0.6, 0.9], [-0.8, -1.9, 0.6]]) husk(...W(s, t), sc, rng.float(0, TAU));
    // (Dec 7: this heap stood in the pool, which is at s -5.4, t 0.9, r 1.5; now under the last lantern, back left)
    S.bonePile(...W(-6.4, -1.5), { r: 0.75, n: 12, skulls: 2, ribs: 2, bloody: 0.3 });
    S.bonePile(...W(-2.8, 1.0), { r: 0.7, n: 8, skulls: 1, ribs: 1 });
    for (let i = 0; i < 18; i++) {
      const [x, z] = W(rng.float(-7.2, 1.5), rng.float(-2.1, 2.1));
      if (Math.hypot(x - C.pool.x, z - C.pool.z) < C.pool.r + 0.2) continue;
      if (i % 4 === 0) S.skull(x, z, { s: rng.float(0.9, 1.2), rz: rng.float(-1, 1) });
      else S.bone(x, z, { bloody: i % 5 === 0 });
    }
    S.helm(...W(-5.0, -1.4), { kind: 'warden', rust: 0.5 });
    S.dragMark(...W(3.5, 0.6), ...W(-2.5, 0.2), 0.55);
    S.bloodPool(...W(-3.2, -0.2), 0.9, {});
    // out in the hollow: husks and bones round the mouth and on the way to the arena
    for (let i = 0; i < 6; i++) {
      const [x, z] = K.clear(...W(rng.float(1.5, 7), rng.float(-6, 6)), 0.6);
      if (!inArena(x, z, 0.5)) husk(x, z, rng.float(0.6, 1.3), rng.float(0, TAU));
    }
    for (let i = 0; i < 14; i++) {
      const [x, z] = K.clear(...W(rng.float(0.5, 9), rng.float(-7, 9)), 0.4);
      if (inArena(x, z, 0.3) || L.edgeDist(x, z) < 1) continue;
      if (i % 3 === 0) S.skull(x, z, { s: rng.float(0.9, 1.3), horns: i % 2 === 0 });
      else S.bone(x, z);
    }
  }

  // ---- the arena's rim: her leavings --------------------------------------------------------------------------
  let heap = null;
  {
    // the biggest bone heap in the game, on the rim between the arena and the cave
    const [x, z] = rim(flatRim(toCave - 1.4, toCave + 1.0, 1.8, 2.2), 1.8);
    S.bonePile(x, z, { r: 2.0, n: 34, skulls: 7, ribs: 4, bloody: 0.25 });
    S.bonePile(x + 1.3, z - 1.0, { r: 1.0, n: 12, skulls: 2, ribs: 1 });
    S.helm(x - 1.4, z + 0.6, { kind: 'warden', rust: 0.4 });
    S.helm(x + 0.8, z + 1.5, { kind: 'orc', rust: 0.8 });
    S.bloodPool(x, z, 1.4, { light: -0.05 });
    heap = { x, z, r: 2.0 };
    // torn cocoons, emptied, lying where she dropped them
    for (const [da, m, len] of [[-0.6, 1.4, 1.9], [1.3, 1.5, 1.6], [2.4, 1.3, 1.7]]) {
      const [cx, cz] = rim(toCave + da, m);
      if (L.edgeDist(cx, cz) < 1) continue;
      cocoons.push(S.cocoon({ id: `lw.t${cocoons.length}`, from: [cx, H(cx, cz), cz], len, kind: 'torn', holds: 'old', lying: true, ry: rng.float(0, TAU) }));
    }
  }
  // a warden's cloak: deep grey-green, torn, soaked dark at one end, her broken bow and a quiver by it
  let cloak = null;
  {
    const [x, z] = rim(toCave - 0.9, 1.4);
    const ry = toCave + 0.4;
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const nu = 9, nv = 7, cw = 0.2;
    const pos = [], col = [];
    const P = (i, j) => {
      const lx = (i - nu / 2) * cw * (1 + 0.15 * (j / nv)), lz = j * cw;
      const wx = x + lx * cs - lz * sn, wz = z + lx * sn + lz * cs;
      const fold = 0.12 * Math.max(0, Math.sin(i * 1.3 + j * 0.4)) + 0.05 * vnoise(i, j, 71);
      return [wx, H(wx, wz) + 0.05 + fold, wz];
    };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if ((j === nv - 1 && i % 3 !== 1) || vnoise(i * 0.7, j * 0.7, 73) > 0.78) continue;
      const q = [P(i, j), P(i + 1, j), P(i, j + 1), P(i + 1, j + 1)];
      for (const k of [0, 2, 1, 1, 2, 3]) pos.push(...q[k]);
      const blood = j > 3 ? Math.min(1, (j - 3) * 0.35 + vnoise(i, j, 75) * 0.4) : 0;
      for (let k = 0; k < 6; k++) col.push(0.5 + (vnoise(i, j * 2, 77) - 0.5) * 0.2, blood, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    b.add(g, HM.pairs.shroud);
    // the bow, snapped in two
    for (const [ox, oz, rr] of [[0.6, -0.4, 0.3], [0.9, 0.2, 1.9]]) {
      const pts = [];
      for (let i = 0; i <= 4; i++) pts.push(new THREE.Vector3(i * 0.18, 0.05, 0.12 * Math.sin((i / 4) * PI)));
      const px = x + ox * cs - oz * sn, pz = z + ox * sn + oz * cs;
      b.add(vary(tube(pts, 0.025, 4), 0.2, 0), M.wood, at(px, H(px, pz) + 0.03, pz, rr));
    }
    S.helm(x - sn * 0.3 - cs * 0.9, z + cs * 0.3 - sn * 0.9, { kind: 'warden', rust: 0.2 });
    S.bloodPool(x - sn * 1.2, z + cs * 1.2, 0.9, {});
    K.solids.push({ x, z, r: 1.4 });
    cloak = { x, z };
  }
  // her edge: the bones she has swept out of her way lie in a rough ring just outside her floor, so the arena reads
  // from the play camera (a skull, a long bone, a skull...). Static, footprint only, no colliders.
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU + rng.float(-0.05, 0.05);
    const [x, z] = rim(a, rng.float(0.2, 0.7));
    if (L.edgeDist(x, z) < 0.8) continue;
    if (i % 3 === 0) S.skull(x, z, { s: rng.float(0.9, 1.25), horns: i % 2 === 0, rz: rng.float(-1, 1) });
    else S.bone(x, z, { l: rng.float(0.45, 0.8), ry: a + PI / 2 + rng.float(-0.4, 0.4) });
  }
  // her floor: old stains, scraps of silk, no colliders anywhere in it
  for (let i = 0; i < 5; i++) {
    const a = rng.float(0, TAU), d = arena.r * Math.sqrt(rng.next()) * 0.85;
    S.bloodPool(arena.x + Math.cos(a) * d, arena.z + Math.sin(a) * d, rng.float(0.6, 1.4), { light: -0.15, splats: 2 });
  }

  // ---- the seven egg sacs ----------------------------------------------------------------------------------------
  // one mesh for all seven (one draw): each sac owns a run of its vertices; a burn shrinks and blackens its own run
  const SACS = [
    { id: 'sac1', p: W(-6.9, 1.5), r: 0.5, note: 'the back corner, under the back wall web' },
    { id: 'sac2', p: W(-4.9, -1.9), r: 0.45, note: 'by the pool, against the wall' },
    { id: 'sac3', p: W(-3.0, -0.9), r: 0.4, hang: 1.1, note: 'hung from the roof mid-cave' },
    { id: 'sac4', p: W(-1.4, 1.9), r: 0.45, note: 'just inside the mouth' },
    { id: 'sac5', p: W(1.0, -3.4), r: 0.5, note: 'on the left jamb, in the web' },
    { id: 'sac6', p: W(4.2, -2.4), r: 0.45, hang: 1.6, note: 'hung from the tunnel roof' },
    { id: 'sac7', p: null, r: 0.55, note: 'on the arena rim by the bone heap' },
  ];
  SACS[6].p = [heap.x - 1.6, heap.z + 1.6];
  const sb = { pos: [], nrm: [], col: [] };
  const sacs = [];
  for (const sd of SACS) {
    const [x, z] = sd.p;
    let y;
    if (sd.hang) {
      const q = L.caveLocal(x, z);
      const top = q.s < 0.2 ? ceil(q.s, q.t) : stA.pointAt(0.95)[1];
      y = top - sd.hang;
      S.strand([x, top, z], [x, y + sd.r * 0.9, z], { sag: 0.01 });
    } else y = H(x, z) + sd.r * 0.72;
    const v0 = sb.pos.length / 3;
    // the sac: a lumpy pale bag, the dark of the brood showing through in spots, veins of silk round it
    const parts = [vary(blob(sd.r, { detail: 2, lump: 0.14, seed: x * 1.3, squash: 1.12 }), 0.24, 0)];
    for (let k = 0; k < 7; k++) {
      const a = k * 2.39 + x, e = (k / 7 - 0.4) * 1.4;
      parts.push(vary(ball(sd.r * 0.17, 5, 4).translate(Math.cos(a) * Math.cos(e) * sd.r * 0.9, Math.sin(e) * sd.r * 1.0, Math.sin(a) * Math.cos(e) * sd.r * 0.9), -0.28, 0.6));
    }
    for (let k = 0; k < 3; k++) parts.push(vary(new THREE.TorusGeometry(sd.r * 1.0, 0.018, 3, 12).rotateX(PI / 2 + (k - 1) * 0.5).rotateY(k), 0.25, 0));
    for (const g0 of parts) {
      const g = g0.index ? g0.toNonIndexed() : g0;
      const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
      for (let i = 0; i < p.count; i++) {
        sb.pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z);
        sb.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
        sb.col.push(c.getX(i), c.getY(i), 0);
      }
    }
    const v1 = sb.pos.length / 3;
    if (!sd.hang) {
      S.fan([x, y + sd.r * 0.5, z], [x + 1.1, H(x + 1.1, z + 0.3) + 0.04, z + 0.3], [x - 0.8, H(x - 0.8, z + 0.9) + 0.04, z + 0.9], { thick: 1.6, nu: 2, nv: 2 });
      K.solids.push({ x, z, r: sd.r * 2 });
    }
    sacs.push({ id: sd.id, x, y, z, r: sd.r, v0, v1, note: sd.note, burnt: false, burning: false });
  }
  const sg = new THREE.BufferGeometry();
  const sPos = new Float32Array(sb.pos), sCol = new Float32Array(sb.col);
  const sPos0 = sPos.slice(), sCol0 = sCol.slice();
  sg.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sg.setAttribute('normal', new THREE.Float32BufferAttribute(sb.nrm, 3));
  sg.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
  sg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((sPos.length / 3) * 2), 2));
  sg.computeBoundingSphere();
  const sacMesh = new THREE.Mesh(sg, LM.sac); // (dress2: amber-olive, not the skulls' pale)
  sacMesh.name = 'tlow:lair:sacs';
  S.group.add(sacMesh);
  // (made once: a burn allocates nothing per frame)
  const FLASH = { color: [2.4, 1.7, 0.6], speed: 3.2, up: 2.8, life: 0.55, gravity: 0, glow: 1, spread: 0.3, drag: 2, size: 2 };
  const PUFF = { color: K.COL.ash, speed: 0.9, up: 1.6, life: 1.6, gravity: -0.4, glow: 0, spread: 0.3, drag: 0.8, size: 2 };
  const ICHOR = { color: [0.42, 0.5, 0.08], speed: 2.0, up: 2.2, life: 0.9, gravity: 9, glow: 0, spread: 0.2, drag: 0.4 };
  const EMBR = { color: K.COL.ember, speed: 0.6, up: 1.4, life: 1.2, gravity: -0.5, glow: 1, spread: 0.3, drag: 0.3 };
  const sacApi = [];
  for (const sc of sacs) {
    const shape = (k, dark) => {
      // k: how far it has shrunk (1 whole, 0.35 shrivelled); dark: 0..1 how black it has gone
      for (let i = sc.v0; i < sc.v1; i++) {
        const o = i * 3;
        const dx = sPos0[o] - sc.x, dy = sPos0[o + 1] - sc.y, dz = sPos0[o + 2] - sc.z;
        // shrivels down onto its foot, wrinkling
        const w = k * (1 + (1 - k) * 0.25 * Math.sin(dx * 23 + dz * 17));
        sPos[o] = sc.x + dx * w;
        sPos[o + 1] = sc.y - sc.r * (1 - k) * 0.6 + dy * w * (0.6 + 0.4 * k);
        sPos[o + 2] = sc.z + dz * w;
        sCol[o] = sCol0[o] - 0.42 * dark;
        sCol[o + 1] = sCol0[o + 1] + (0.85 - sCol0[o + 1]) * dark; // charred, the blood gone black in it
      }
      sg.attributes.position.needsUpdate = true;
      sg.attributes.color.needsUpdate = true;
    };
    const api = {
      id: sc.id, x: sc.x, y: sc.y, z: sc.z, r: sc.r, note: sc.note, kind: 'sac',
      get burnt() { return sc.burnt; },
      /** it burns: a flash, it shrivels and blackens, a puff of ash. Returns false if it was burnt already. */
      burn() {
        if (sc.burnt || sc.burning) return false;
        sc.burning = true;
        if (api.anchor) api.anchor.enabled = false;
        K.burst(sc.x, sc.y, sc.z, 34, FLASH);
        K.burst(sc.x, sc.y, sc.z, 14, ICHOR);
        let t = 0, acc = 0;
        K.run((dt) => {
          t += dt;
          const e = Math.min(1, t / 1.4);
          shape(1 - 0.5 * e * e * (3 - 2 * e), Math.min(1, e * 1.6));
          acc += dt * 14 * (1 - e);
          while (acc > 1) {
            acc -= 1;
            K.burst(sc.x, sc.y + sc.r * 0.4, sc.z, 1, EMBR);
          }
          if (e >= 1) {
            sc.burning = false;
            sc.burnt = true;
            K.burst(sc.x, sc.y, sc.z, 12, PUFF);
            const n = sacs.filter((q) => q.burnt).length;
            K.emit(sc.id, 'burnt', { x: sc.x, y: sc.y, z: sc.z, burnt: n, of: sacs.length });
            if (n === sacs.length) K.emit('nursery', 'sacs', { burnt: n });
            return false;
          }
          return true;
        });
        K.emit(sc.id, 'burn', { x: sc.x, y: sc.y, z: sc.z });
        return true;
      },
      /** back to whole (tests) */
      reset() {
        sc.burnt = sc.burning = false;
        if (api.anchor) api.anchor.enabled = true;
        shape(1, 0);
      },
    };
    let wob = 0;
    api.anchor = { id: sc.id, x: sc.x, y: sc.y, z: sc.z, r: sc.r + 0.1, kind: 'sac', enabled: true, of: api,
      // a lit arrow burns it; a plain one only makes it twitch and leak
      hit(arrow) {
        if (sc.burnt || sc.burning) return false;
        if (arrow?.lit) return api.burn();
        if (wob <= 0) {
          wob = 0.5;
          K.burst(sc.x, sc.y, sc.z, 6, ICHOR);
          K.run((dt) => {
            wob -= dt;
            shape(1 + 0.08 * Math.sin(wob * 40) * Math.max(0, wob), 0);
            if (wob <= 0) shape(1, 0);
            return wob > 0;
          });
        }
        return false;
      },
    };
    K.anchors.push(api.anchor);
    sacApi.push(api);
  }

  // ---- the black pool, and the pale things in it -----------------------------------------------------------------
  {
    const P = C.pool;
    const g = new THREE.CircleGeometry(P.r + 0.12, 18).rotateX(-PI / 2);
    const pool = new THREE.Mesh(vary(g, -0.1, 0), LM.water);
    pool.name = 'tlow:lair:pool';
    pool.position.set(P.x, P.level, P.z);
    S.group.add(pool);
    // half sunk: two skulls, a rib cage, a long bone, and something pale and swollen just under
    S.skull(P.x + 0.5, P.z - 0.3, { y: P.level - 0.12, s: 1.2, rz: 0.4 });
    S.skull(P.x - 0.7, P.z + 0.5, { y: P.level - 0.18, s: 1.0, rx: 0.6 });
    S.ribCage(P.x - 0.2, P.z - 0.8, { y: P.level - 0.25, s: 1.2, rz: 1.3 });
    S.bone(P.x + 0.2, P.z + 0.7, { y: P.level - 0.06, l: 0.7 });
    b.add(vary(blob(0.42, { detail: 1, lump: 0.2, seed: 9, squash: 0.45 }), 0.18, 0.1), M.pale, at(P.x + 0.1, P.level - 0.05, P.z + 0.05, 0.5, [1.5, 1, 1]));
    for (let k = 0; k < 4; k++) b.add(vary(tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.3, -0.03, 0.1), new THREE.Vector3(0.55, -0.12, 0.05)], 0.04, 4), 0.1, 0), M.pale, at(P.x + 0.3, P.level - 0.03, P.z, k * 1.6 + 0.3));
  }

  // ---- glow-worm threads from the roof: a worm at the top, beaded threads hanging --------------------------------
  const gb = new Builder();
  const worm = (x, top, z, len) => {
    S.strand([x, top, z], [x, top - len, z], { sag: 0.005, steps: 2 });
    gb.add(vary(boxC(0.03, 0.025, 0.1), 0.1, 0), LM.bead, at(x, top - 0.03, z, rng.float(0, TAU))); // (small: a big one read as a leaf)
    const n = Math.max(2, Math.round(len / 0.22));
    for (let k = 1; k <= n; k++) {
      const r = k === n ? 0.04 : 0.018;
      gb.add(vary(ball(r, 4, 3), k === n ? 0.2 : -0.05, 0), LM.bead, at(x, top - (len * k) / n, z));
    }
  };
  for (let i = 0; i < 40; i++) {
    const s = rng.float(-7.6, -0.1), t = rng.float(-1.9, 1.9);
    const [x, z] = W(s, t);
    const top = ceil(s, t) - 0.05;
    worm(x, top, z, rng.float(0.35, 1.5) * (0.5 + 0.5 * (1 - Math.abs(t) / 2)));
  }
  // and over the mouth, under the lintel's lip, a few out under the web roof
  for (let i = 0; i < 8; i++) {
    const t = rng.float(-2.4, 2.4);
    const [x, z] = W(rng.float(0.1, 0.6), t);
    worm(x, FLOOR + 3.3 + rng.float(-0.1, 0.2), z, rng.float(0.5, 1.6));
  }
  // the worms over the pool, doubled in its black water: flat green points on the still surface (so the pool reads as
  // water from the mouth, not as a hole)
  {
    const P = C.pool;
    for (let k = 0; k < 14; k++) {
      const a = rng.float(0, TAU), d = P.r * 0.85 * Math.sqrt(rng.next());
      gb.add(vary(new THREE.CircleGeometry(rng.float(0.025, 0.05), 5).rotateX(-PI / 2), rng.float(-0.25, 0.05), 0), LM.bead, at(P.x + Math.cos(a) * d, P.level + 0.015, P.z + Math.sin(a) * d));
    }
  }
  const beadG = gb.build({ name: 'tlow:lair:glowworms', castShadow: false });
  while (beadG.children.length) S.group.add(beadG.children[0]);

  // ---- the last lantern: deep in the cave, a little glow-worm lantern that never went out -------------------------
  let last = null;
  {
    const s = -6.6, t = -1.35;
    const [x, z] = W(s, t);
    const top = ceil(s, t) - 0.05;
    const len = 1.05;
    const pivot = new THREE.Group();
    pivot.name = 'tlow:last';
    pivot.position.set(x, top, z);
    const lb = new Builder();
    // the thread, a hook, a pale carved teardrop cage of four ribs, a cap like a leaf, the glow-worm inside
    lb.add(vary(cyl(0.01, 0.01, len - 0.68, 3).translate(0, -(len - 0.68), 0), 0.2, 1), HM.pairs.pale);
    const cy = -len + 0.12;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + 0.4;
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const q = i / 6;
        const rr = 0.19 * Math.sin(PI * Math.pow(q, 0.8));
        pts.push(new THREE.Vector3(Math.cos(a) * rr, cy + 0.5 - q * 0.6, Math.sin(a) * rr));
      }
      lb.add(vary(tube(pts, 0.02, 3), 0.15, 1), HM.pairs.pale);
    }
    lb.add(vary(cone(0.13, 0.17, 6).rotateX(PI), 0.05, 1), HM.pairs.pale, at(0, cy + 0.58, 0));
    lb.add(vary(cone(0.045, 0.14, 4).rotateX(PI), 0.1, 1), HM.pairs.pale, at(0, cy - 0.08, 0));
    const lg = lb.build({ name: 'tlow:last:cage', castShadow: false });
    const core = new THREE.Mesh(vary(blob(0.11, { detail: 1, lump: 0.1, seed: 2, squash: 1.5 }), 0.3, 0), LM.bead);
    core.name = 'tlow:last:core';
    core.position.y = cy + 0.2;
    pivot.add(...lg.children, core);
    S.group.add(pivot);
    const lpos = new THREE.Vector3(x, top - len + 0.1, z);
    const light = engine.addLight?.({ pos: lpos, radius: 4.0, color: '#a6e07a', intensity: 1.6, flicker: 'candle', flickerAmt: 0.08, night: false, priority: 2 }) || null;
    let ang = 0, vel = 0, phase = 0;
    const st = { swings: 0 };
    last = {
      id: 'last', x, y: top - len + 0.15, z, kind: 'lantern', pivot, light,
      get swings() { return st.swings; },
      /** it only swings. arrow (optional) gives the push its direction. Returns true. */
      swing(arrow = null) {
        const dxz = Math.hypot(arrow?.dx ?? 0, arrow?.dz ?? 0);
        phase = dxz > 0.01 ? Math.atan2(arrow.dz, arrow.dx) : rng.float(0, TAU);
        vel += 1.9;
        st.swings++;
        K.burst(x, last.y, z, 6, { color: [0.6, 1.2, 0.4], speed: 0.4, up: 0.3, life: 1.4, gravity: 0.6, glow: 1, spread: 0.1 });
        K.emit('last', 'swing', { swings: st.swings });
        return true;
      },
    };
    last.anchor = { id: 'last', x, y: last.y, z, r: 0.28, kind: 'lantern', enabled: true, of: last, hit: (arrow) => last.swing(arrow) };
    K.anchors.push(last.anchor);
    K.dyn.push({
      update(dt, tt) {
        // a damped pendulum (about 2 s a swing), and the faintest drift at rest
        vel += -ang * 9.5 * dt;
        vel *= Math.exp(-dt * 0.45);
        ang += vel * dt;
        const a = ang + 0.02 * Math.sin(tt * 0.7);
        pivot.rotation.set(Math.sin(phase) * a, 0, -Math.cos(phase) * a);
        core.scale.setScalar(1 + 0.06 * Math.sin(tt * 2.3));
        if (light) {
          // its light follows it
          light.pos.set(x + Math.cos(phase) * Math.sin(a) * len, top - Math.cos(a) * len + 0.1, z + Math.sin(phase) * Math.sin(a) * len);
        }
      },
    });
    K.solids.push({ x, z, r: 0.5 });
  }

  // ---- the second pass (dress2, Dec 7): the end of the game -------------------------------------------------------
  // At the wide view the hollow was green moss with a few stains. Now: her floor and the apron to the cave are black
  // with old ichor, ash and rot under a carpet of web; husks, bones and wrapped kills lie on it; drag marks run into
  // the cave; a rim of great glowing caps stands round it; a black seep by the mouth shows the pool's water outside.
  // Nothing here is a collider (the arena stays open and walkable); flora's cover is cleared under it.
  const dress2 = { husks: 0, bones: 0, caps: 0, wraps: 0, webs: 0, floorTris: 0 };
  // (Dec 7, the lead for the look fixer) the hollow's ground and the cave's floor go green-black: one decal sheet a
  // hair over the ground wherever the hollow's floor is (and inside the cave), holes left for the trails so the way
  // still reads. One draw for all of it.
  {
    const G = L.LOBES.glowcap, st = 0.6, x0 = G.x - 42, z0 = G.z - 42, n = Math.ceil(84 / st) + 1;
    const keep = (x, z) => (G.edge(x, z) > 0.3 || L.caveCut(x, z) > 0.03) && H(x, z) < FLOOR + 1.6 && offPath(x, z, 0.25);
    const ok = new Uint8Array(n * n), pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = x0 + i * st, z = z0 + j * st, k = j * n + i;
        ok[k] = keep(x, z) ? 1 : 0;
        pos[k * 3] = x;
        pos[k * 3 + 1] = H(x, z) + 0.02;
        pos[k * 3 + 2] = z;
        const nn = vnoise(x * 0.45, z * 0.45, 61), pp = vnoise(x * 0.16 + 5, z * 0.16, 63);
        col[k * 3] = 0.5 - 0.12 + 0.26 * nn;
        col[k * 3 + 1] = pp > 0.64 ? 0.85 : 0;
      }
    }
    const idx = [];
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i, b2 = a + 1, c = a + n, d = c + 1;
        if (ok[a] && ok[b2] && ok[c]) idx.push(a, c, b2);
        if (ok[b2] && ok[d] && ok[c]) idx.push(b2, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mf = new THREE.Mesh(g, LM.mossFloor);
    mf.name = 'tlow:glowcap:mossFloor';
    S.group.add(mf);
    dress2.floorTris = idx.length / 3;
  }
  {
    const r2 = new Rng(7741);
    const nearA = Math.PI / 4; // the play camera looks from +x +z (az 45): nothing tall on that side of her floor
    const nearSide = (a) => Math.abs(Math.atan2(Math.sin(a - nearA), Math.cos(a - nearA))) < 1.0;
    // the fouled floor: near black, ash and old blood by turns, darkest in the middle
    S.floor(arena.x, arena.z, arena.r + 2.4, {
      rag: 0.2, seed: 3.3, lift: 0.03, step: 0.4, // (under the gore flood at +0.05)
      tone: (x, z, u) => {
        const n = vnoise(x * 0.55, z * 0.55, 41), m = vnoise(x * 0.2 + 3, z * 0.2, 43);
        return m > 0.62 ? [-0.44 + 0.08 * n, 0.15] : [-0.4 + 0.14 * n + 0.12 * u * u, 1];
      },
    });
    // the apron from her floor to the cave's mouth, and a tongue of it into the mouth
    {
      const [ex, ez] = rim(toCave, -0.5);
      const [mx, mz] = W(0.6, 0);
      const cx = (ex + mx) / 2, cz = (ez + mz) / 2, len = Math.hypot(ex - mx, ez - mz);
      const th = Math.atan2(ez - mz, ex - mx);
      S.floor(cx, cz, len * 0.55, { rag: 0.25, seed: 7.1, sx: 1, sz: 0.42, ry: -th, lift: 0.035, tone: (x, z, u) => (vnoise(x * 0.3, z * 0.3, 49) > 0.62 ? [-0.44, 0.15] : [-0.38 + 0.12 * vnoise(x * 0.7, z * 0.7, 47) + 0.1 * u, 1]) });
      // drag marks: three, from her floor through the apron into the dark of the cave
      for (const [t0, t1, w] of [[-1.6, -0.6, 0.55], [1.2, 0.5, 0.45], [0, -0.1, 0.65]]) {
        const [ax, az] = rim(toCave + t0 * 0.12, -2.5 - r2.float(0, 1.5));
        const [bx, bz] = W(-2.2, t1);
        S.dragMark(ax, az, bx, bz, w);
      }
    }
    // the carpet of web over her floor: flat sheets pinned to the ground, a wheel of them, an orb at the hub
    const gy = (x, z) => H(x, z) + 0.05;
    const P3 = (a, d) => {
      const x = arena.x + Math.cos(a) * d, z = arena.z + Math.sin(a) * d;
      return [x, gy(x, z), z];
    };
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU + r2.float(-0.15, 0.15), w = r2.float(0.32, 0.45), ro = arena.r + r2.float(0.4, 1.6), ri = r2.float(1.2, 2.4);
      S.sheet4(P3(a - w, ro), P3(a + w, ro), P3(a - w * 0.5, ri), P3(a + w * 0.5, ri), { thick: 1.25, belly: 0, hem: 0.45, nu: 8, nv: 7, hug: 0.12 });
      dress2.webs++;
    }
    {
      const q = 2.6;
      S.sheet4(P3(PI * 0.75, q), P3(PI * 0.25, q), P3(PI * 1.25, q), P3(PI * 1.75, q), { pattern: 1, thick: 1.4, belly: 0, nu: 7, nv: 7, hug: 0.13 });
      dress2.webs++;
    }
    // husks: broken cast skins over her floor and round her rim
    for (let i = 0; i < 9; i++) {
      const a = r2.float(0, TAU), d = arena.r * Math.sqrt(r2.float(0.08, 0.95));
      husk(arena.x + Math.cos(a) * d, arena.z + Math.sin(a) * d, r2.float(0.8, 1.5), r2.float(0, TAU), 300 + i);
      dress2.husks++;
    }
    for (let i = 0; i < 7; i++) {
      const [x, z] = rim(r2.float(0, TAU), r2.float(0.3, 1.6));
      if (L.edgeDist(x, z) < 1.2 || !offPath(x, z, 0.4)) continue;
      husk(x, z, r2.float(1.0, 1.8), r2.float(0, TAU), 400 + i);
      dress2.husks++;
    }
    // bones strewn over the floor, a few skulls and rib cages (no colliders, no flora clearing needed)
    for (let i = 0; i < 34; i++) {
      const a = r2.float(0, TAU), d = (arena.r + 1.5) * Math.sqrt(r2.next());
      const x = arena.x + Math.cos(a) * d, z = arena.z + Math.sin(a) * d;
      if (L.edgeDist(x, z) < 0.8) continue;
      if (i % 6 === 0) S.skull(x, z, { s: r2.float(0.9, 1.25), rz: r2.float(-1.2, 1.2), horns: i % 12 === 0 });
      else if (i % 11 === 5) S.ribCage(x, z, { s: r2.float(0.9, 1.2), rz: r2.float(-1, 1) });
      else S.bone(x, z, { l: r2.float(0.4, 0.75), bloody: i % 4 === 0 });
      dress2.bones++;
    }
    // wrapped kills she has not finished: long bundles of silk on the floor, soaked through, a limb out of one
    const wrap = (x, z, ry, l) => {
      const y = H(x, z);
      const m = at(x, y + 0.2, z, ry);
      b.add(vary(blob(0.3, { detail: 1, lump: 0.14, seed: x, squash: 0.7, flatBottom: 0.4 }), 0.12, 0), M.pale, m.clone().multiply(at(0, 0, 0, 0, [1, 1, l / 0.6])));
      for (let k = 0; k < 5; k++) b.add(vary(new THREE.TorusGeometry(0.29, 0.025, 3, 10), k % 2 ? 0.2 : 0.02, 0), M.pale, m.clone().multiply(at(0, 0, (k / 4 - 0.5) * l * 0.9, 0, [1, 0.72, 1])));
      b.add(vary(blob(0.27, { detail: 1, lump: 0.2, seed: z, squash: 0.5 }), -0.1, 0.9), M.pale, m.clone().multiply(at(0.05, -0.05, -l * 0.2, 0, [0.95, 0.9, 1.6]))); // soaked through
      b.add(vary(tube([new THREE.Vector3(0.2, 0, l * 0.45), new THREE.Vector3(0.45, -0.12, l * 0.62), new THREE.Vector3(0.6, -0.18, l * 0.6)], 0.045, 4), 0.05, 0.6), M.pale, m); // a limb out of it
      S.bloodPool(x + 0.2, z, 0.8, { light: -0.12, splats: 2 });
      dress2.wraps++;
    };
    for (const [a, m, l] of [[toCave + 0.9, 0.9, 1.6], [toCave + PI * 0.9, 1.1, 1.8], [toCave + PI * 1.35, 0.6, 1.4], [toCave - 0.35, -1.6, 1.5]]) {
      const [x, z] = rim(a, m);
      if (L.edgeDist(x, z) < 1.2 || !offPath(x, z, 0.3)) continue;
      wrap(x, z, a + PI / 2 + r2.float(-0.4, 0.4), l);
    }
    // the rim of great caps: her light. Big parasols and bonnets on the far side, low buttons on the near side
    const cap2 = (x, z, kind, sc, fr) => {
      if (inArena(x, z, 0.4) || !offPath(x, z, 0.4 + sc * 0.3) || L.edgeDist(x, z) < 1.0) return false;
      caps.push(glowcap(gs, gc, x, H(x, z), z, kind, sc, r2, { lean: 0.12, gills: gg, freckles: fr }));
      K.solids.push({ x, z, r: 0.3 + sc * 0.3 });
      dress2.caps++;
      return true;
    };
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * TAU + r2.float(-0.06, 0.06);
      const near = nearSide(a);
      const [x, z] = rim(a, near ? r2.float(0.6, 1.4) : r2.float(1.0, 3.2));
      if (near) cap2(x, z, 'button', r2.float(0.7, 1.15), 2.5);
      else cap2(x, z, i % 3 === 0 ? 'parasol' : 'bonnet', r2.float(1.7, 2.9), 2.2);
      if (!near && i % 2 === 0) {
        const [x2, z2] = rim(a + 0.08, r2.float(0.4, 1.0));
        cap2(x2, z2, 'button', r2.float(0.6, 1.0), 2.5);
      }
    }
    // the seep: the black pool's water come out of the cave, a still black sheet by the mouth off the trail, a
    // chalky scum and husks round its lip, glow-worm points on it (water you can see from the play camera)
    let best = null;
    for (let si = 0; si <= 10; si++) for (let ti = 0; ti <= 10; ti++) {
      const sx = 1.2 + si * 0.55, tt = -2.6 - ti * 0.55;
      const [x, z] = W(sx, tt);
      if (inArena(x, z, 2.0) || !offPath(x, z, 2.0) || L.edgeDist(x, z) < 2.4 || L.caveCut(x, z) > 0.01) continue;
      let lo = Infinity, hi = -Infinity;
      for (let q = 0; q < 10; q++) {
        const h = H(x + Math.cos(q * 0.63) * 1.7, z + Math.sin(q * 0.63) * 1.7);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      const v = hi - lo + Math.abs(tt + 4) * 0.02;
      if (!best || v < best.v) best = { x, z, v, lo, hi };
    }
    if (best && best.v < 0.6) {
      const pr = 1.55, seg = 22;
      const pos = [], idx = [];
      const er = [];
      for (let j = 0; j < seg; j++) er.push(1 + (vnoise(Math.cos((j / seg) * TAU) * 1.5 + 4, Math.sin((j / seg) * TAU) * 1.5, 61) - 0.5) * 0.45);
      pos.push(best.x, H(best.x, best.z) + 0.05, best.z);
      for (let i = 1; i <= 3; i++) for (let j = 0; j < seg; j++) {
        const a = (j / seg) * TAU, rr = pr * (i / 3) * (i === 3 ? er[j] : lerp(1, er[j], i / 3)) * (j % 2 ? 1 : 1.0);
        const x = best.x + Math.cos(a) * rr * 1.25, z = best.z + Math.sin(a) * rr * 0.85;
        pos.push(x, H(x, z) + 0.05, z);
      }
      for (let j = 0; j < seg; j++) idx.push(0, 1 + ((j + 1) % seg), 1 + j);
      for (let i = 1; i < 3; i++) for (let j = 0; j < seg; j++) {
        const r0 = 1 + (i - 1) * seg, r1 = 1 + i * seg, j1 = (j + 1) % seg;
        idx.push(r0 + j, r0 + j1, r1 + j, r0 + j1, r1 + j1, r1 + j);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const n = g.attributes.position.count;
      g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((v, i) => (i % 3 === 0 ? 0.42 : 0)), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
      const seep = new THREE.Mesh(g, LM.water);
      seep.name = 'tlow:lair:seep';
      seep.renderOrder = 1;
      S.group.add(seep);
      // the scum on its lip: chalky flakes, a husk half in it, a skull sunk to the eyes
      for (let j = 0; j < seg; j += 1) {
        if (r2.next() < 0.3) continue;
        const a = (j / seg) * TAU, rr = pr * er[j] * r2.float(0.95, 1.12);
        const x = best.x + Math.cos(a) * rr * 1.25, z = best.z + Math.sin(a) * rr * 0.85;
        b.add(vary(flat(blob(r2.float(0.08, 0.16), { detail: 0, lump: 0.2, seed: j, squash: 0.3 })), r2.float(0.05, 0.25), 0), LM.husk, at(x, H(x, z) + 0.05, z, r2.float(0, TAU), [1.6, 1, 1]));
      }
      husk(best.x + 1.3, best.z + 0.5, 1.1, 0.7, 501);
      S.skull(best.x - 0.4, best.z + 0.2, { y: H(best.x, best.z) - 0.12, s: 1.2, rx: 0.4 });
      S.ribCage(best.x + 0.5, best.z - 0.4, { y: H(best.x, best.z) - 0.2, s: 1.1, rz: 1.2 });
      // the glow-worms over it, doubled in it
      for (let k = 0; k < 9; k++) {
        const a = r2.float(0, TAU), d = r2.float(0, 1.1);
        const x = best.x + Math.cos(a) * d * 1.2, z = best.z + Math.sin(a) * d * 0.8;
        b.add(vary(boxC(0.05, 0.01, 0.05), 0.2, 0), LM.bead, at(x, H(x, z) + 0.07, z));
      }
      K.solids.push({ x: best.x, z: best.z, r: pr * 1.4 });
      dress2.seep = { x: +best.x.toFixed(2), z: +best.z.toFixed(2), r: pr };
    }
  }
  const stems = geoMesh(gs, LM.stem, 'tlow:lair:capStems', true);
  const capMesh = geoMesh(gc, LM.cap, 'tlow:lair:caps', false);
  const gillMesh = geoMesh(gg, LM.gills, 'tlow:lair:gills', false);
  S.group.add(stems, capMesh, gillMesh);

  // ---- the lights: three in the cave (the lantern's above, the pool, the mouth), two out in the hollow -------------
  const lights = [last?.light].filter(Boolean);
  const add = (p, radius, intensity, color, night) => {
    const l = engine.addLight?.({ pos: new THREE.Vector3(...p), radius, color, intensity, flicker: 'candle', flickerAmt: 0.06, night, priority: 1 });
    if (l) lights.push(l);
    return l;
  };
  {
    const P = C.pool;
    add([P.x + 0.4, FLOOR + 0.9, P.z - 0.4], 4.2, 0.9, '#88c862', false);
    const [mx, mz] = W(-0.4, 0);
    add([mx, FLOOR + 1.6, mz], 5.0, 0.85, '#8fd067', false);
    // out in the hollow: the arena's far rim (her great caps) and the ring of caps
    const [ax, az] = rim(toCave + PI, 1.5);
    add([ax, H(ax, az) + 1.6, az], 8.5, 0.8, '#8cc95e', true);
    const R = L.SITES.gcGlowRing;
    add([R.x, H(R.x, R.z) + 1.4, R.z], 6.5, 0.7, '#8cc95e', true);
  }

  // ---- a sickly mist in the hollow, thickest at the cave and over the arena ---------------------------------------
  const mist = mistMesh('tlow:lair:mist', H, {
    x0: -16, x1: 34, z0: 56, z1: 96, step: 1.5, lift: 0.4,
    fade: (x, z) => {
      if (L.LOBES.glowcap.edge(x, z) < 0.5 || H(x, z) > -10.5) return 0;
      const dm = Math.hypot(x - C.mouth.x, z - C.mouth.z), da = Math.hypot(x - arena.x, z - arena.z);
      return Math.min(1, L.LOBES.glowcap.edge(x, z) / 4) * Math.max(1 - smoothstep(4, 14, dm), 1 - smoothstep(arena.r - 2, arena.r + 6, da), 0.35);
    },
    col: '#a4b39c', night: '#24352c', amount: 0.42,
  });
  scene.add(mist);

  // ---- where foes stand ------------------------------------------------------------------------------------------
  const posts = [];
  const post = (x, z, kind, note) => posts.push({ x: +x.toFixed(2), z: +z.toFixed(2), kind, note });
  post(arena.x, arena.z, 'spider', 'Old Mother Silk: the arena centre (she comes out of the cave)');
  post(...W(-5.8, -0.4), 'spider', 'in the cave, by the pool');
  post(...W(-2.4, 0.4), 'spider', 'in the cave, mid-way');
  post(...W(2.8, 0.2), 'spider', 'in the tunnel of web, guarding the mouth');
  post(...W(4.6, -1.6), 'spider', 'a spinner under the tunnel roof');
  post(...rim(toCave + PI * 0.75, 2.6), 'spider', 'a hunter on the arena far rim, among the stems');
  post(...rim(toCave + PI * 1.25, 1.5), 'spider', 'a hunter on the arena rim, cloud side');
  post(...rim(toCave + 1.2, 1.0), 'spider', 'hatchlings on the bone heap');
  post(8.6, 66.0, 'spider', 'a hunter in the caps by the trail');
  post(16.5, 72.5, 'spider', 'a hunter in the hollow, on the way from the dell');
  post(L.SITES.gcGlowRing.x - 1, L.SITES.gcGlowRing.z - 3.5, 'spider', 'a spinner at the ring of caps');

  return { sacs: sacApi, last, arena, heap, cloak, cocoons, posts, lights, mist, caps, inArena, dress2 };
}

const GLOWB = (L) => L.GLOWCAP.bank;
void lerp;
