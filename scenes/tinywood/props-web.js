import * as THREE from 'three';
import { U } from '../../engine/material.js';
import { Particles } from '../../engine/particles.js';
import { Rng, smoothstep, clamp, lerp } from '../../engine/noise.js';
import { PBuilder, lin } from './props-mat.js';
import { A, addStalk } from './props-shapes.js';
import { Silk } from './props-silk.js';

// The Dew Web (DESIGN sections 3 and 6, `L.SITES.web`): the weaver's home. Two tall grass stalks (bending a little,
// seed heads nodding) hold a big orb web about 9 m across, its face to the south-east (the default camera looks
// straight at it). Frame threads round it, a bridge line across the top between the stalks, anchor lines down to the
// moss (on the side away from the web clock's corner, which stays clear), 30 radials, a hub of tight turns, a free
// zone, and the sticky spiral: every thread a crisp one art pixel line (props-silk.js) that reads by the light it
// catches. Dew beads sit along the spiral: all of them at dawn, sparkling (a slow twinkle, the brightest as little
// stars), most gone by noon, back at dusk; at night they and the threads catch the moon and any lantern close by; in
// rain the web is full of drops again.
//
// API (ctx.modules.props.web):
//   tear(k = 1, at = null)   the bluebottle crashes through: a hole of radius 0.7 + 1.5 k m opens (at a world point
//                            [x, y, z] on the web, default low on the right of the hub), the cut threads hang loose and
//                            sway, the dew in it falls, the whole web wobbles. Returns the hole { x, y, z, r }.
//   mend(seconds = 4)        the weaver repairs it: the hole closes over that time, then the web is whole again.
//   torn                     true while there is a hole; hole: { x, y, z, r } or null
//   wobble(k = 1)            a shake (a landing, a gust, a buzz)
//   anchors                  { hub, corners: [6 frame corners], frame, stalks: [{ base, top }], bridge: [a, b],
//                            ground: [anchor points], retreat, normal, right, up, centre, radius, clock }
//   toWeb(x, y, z) / toWorld(u, v)  the web's own plane coordinates (u right, v up, metres from the hub)

const TAU = Math.PI * 2;

export function buildWeb(ctx, M, kit) {
  const { scene, world, layout: L, env } = ctx;
  const S = L.SITES.web;
  const rng = new Rng(5341);
  const ry = S.ry;
  const right = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
  const normal = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
  const up = new THREE.Vector3(0, 1, 0);
  const g0 = kit.H(S.x, S.z);
  // the web's plane: origin on the ground under the hub, u along `right`, v up
  const hubUV = [0.25, 6.15]; // scaled to the stalks below
  const toWorld = (u, v, out = new THREE.Vector3()) => out.set(S.x + right.x * u, g0 + v, S.z + right.z * u);
  const toWeb = (x, y, z) => [(x - S.x) * right.x + (z - S.z) * right.z, y - g0];

  // ---- the two grass stalks: flora's (`flora.stalks.webW / webE`, its tall stems) when it has them, else our own ----
  const b = new PBuilder();
  const stalks = [];
  const FS = ctx.modules?.flora?.stalks;
  if (FS?.webW && FS?.webE) {
    // flora's stem: an axis from its foot to its tip, bending as t^2 (flora-grass.js tallStem), radius r (1 - 0.45 t)
    for (const f of [FS.webW, FS.webE]) {
      const tip = new THREE.Vector3(...f.tip);
      const base = new THREE.Vector3(f.x, f.y, f.z);
      stalks.push({
        base,
        top: tip,
        r: f.r,
        pointAt: (t) => new THREE.Vector3(base.x + (tip.x - base.x) * t * t, base.y - 0.2 + (tip.y - base.y + 0.2) * t, base.z + (tip.z - base.z) * t * t),
        radius: (t) => f.r * (1 - 0.45 * t),
      });
    }
    // the west one first (local -u)
    stalks.sort((p, q) => toWeb(p.base.x, 0, p.base.z)[0] - toWeb(q.base.x, 0, q.base.z)[0]);
  } else {
    const half0 = (S.w ?? 9) / 2 + 0.7;
    for (const [sx, h, bend, seed] of [[-1, 12.2, [-0.75, -0.3], 61], [1, 13.4, [0.55, 0.15], 63]]) {
      const bx = S.x + right.x * sx * half0 + normal.x * 0.15 * sx, bz = S.z + right.z * sx * half0 + normal.z * 0.15 * sx;
      const y = kit.H(bx, bz);
      const P = A(null, bx, y, bz, ry);
      const st = addStalk(b, M, P, h, { bend, seed, r: 0.19, blades: 3 });
      st.base = new THREE.Vector3(bx, y, bz);
      st.radius = (t) => 0.19 * (1 - 0.62 * t);
      stalks.push(st);
      kit.collide({ x: bx, z: bz, r: 0.3 });
      kit.pool({ x: bx, z: bz, rx: 0.45, rz: 0.45, strength: 0.6 });
    }
  }
  const half = Math.max(...stalks.map((s) => Math.abs(toWeb(s.base.x, 0, s.base.z)[0])));
  // the web's size follows the stalks: its design is for stems about 12.2 m tall
  const Hs = Math.min(...stalks.map((s) => s.top.y)) - g0;
  const f = clamp(Hs / 12.2, 0.6, 1.2);
  hubUV[1] *= f;
  /** the point on a stalk's axis at height v (web coordinates), nudged onto the bark's web side */
  const onStalk = (st, v) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2;
      if (st.pointAt(m).y - g0 < v) lo = m;
      else hi = m;
    }
    const t = (lo + hi) / 2;
    const p = st.pointAt(t);
    const rr = st.radius(t);
    const [u] = toWeb(p.x, p.y, p.z);
    return toWeb(p.x - right.x * Math.sign(u) * rr, p.y, p.z - right.z * Math.sign(u) * rr);
  };
  const group = b.build({ name: 'tprops:web:stalks' });
  scene.add(group);

  // ---- the web's design in plane coordinates ----
  // (polish 1) the frame no longer runs up the stalks as two vertical bars (it read as a cage): it floats between
  // them, an uneven heptagon whose corners are moored to the stalks, the bridge line and the moss by threads that
  // run out diagonally, the way a garden spider hangs her orb
  const [lS, rS] = stalks;
  const uL = onStalk(lS, 7.0 * f)[0], uR = onStalk(rS, 7.0 * f)[0];
  const bridgeA = onStalk(lS, 11.3 * f), bridgeB = onStalk(rS, 11.75 * f);
  const T = [0.3, 10.55 * f], Bt = [0.55, 1.7 * f];
  const TL = [uL * 0.7, 9.35 * f], TR = [uR * 0.72, 9.75 * f], Rm = [uR * 0.84, 6.1 * f], BR = [uR * 0.58, 2.65 * f], Lm = [uL * 0.82, 4.6 * f];
  const frame = [TL, T, TR, Rm, BR, Bt, Lm];
  const groundA = [-0.9, kit.H(...xz(-0.9)) - g0];
  const groundB = [2.4, kit.H(...xz(2.4)) - g0];
  function xz(u) {
    return [S.x + right.x * u, S.z + right.z * u];
  }
  const hub = hubUV;
  /** where a ray from the hub at angle a meets the frame: distance */
  const frameDist = (a) => {
    const dx = Math.cos(a), dy = Math.sin(a);
    let best = 99;
    for (let i = 0; i < frame.length; i++) {
      const p = frame[i], q = frame[(i + 1) % frame.length];
      const ex = q[0] - p[0], ey = q[1] - p[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((p[0] - hub[0]) * ey - (p[1] - hub[1]) * ex) / den;
      const s = ((p[0] - hub[0]) * dy - (p[1] - hub[1]) * dx) / den;
      if (t > 0 && s >= -0.001 && s <= 1.001) best = Math.min(best, t);
    }
    return best;
  };
  // the radials: about 28, unevenly spaced (a real orb's are), a few pairs close together
  const NR = 28;
  const radA = [];
  for (let k = 0; k < NR; k++) radA.push((k / NR) * TAU + rng.float(-0.07, 0.07) + 0.04 * Math.sin(k * 2.3));
  const radD = radA.map(frameDist);
  // the billow: the web bellies a little towards the camera, most at the hub
  const belly = (u, v) => {
    const d = Math.hypot(u - hub[0], v - hub[1]);
    return 0.16 * Math.max(0, 1 - (d / 5.2) ** 2);
  };
  const wobW = (u, v) => Math.max(0, 1 - (Math.hypot(u - hub[0], v - hub[1]) / 5.4) ** 1.6);
  const P3 = (u, v) => {
    const p = toWorld(u, v);
    return p.addScaledVector(normal, belly(u, v)).toArray();
  };
  const nArr = normal.toArray();

  // the threads as plane segments: { a: [u, v], b: [u, v], kind, rank, turn }
  const threads = [];
  const add = (a, bb, kind, rank = 0, extra = {}) => threads.push({ a, b: bb, kind, rank, ...extra });
  // the bridge line across the top (sagging), the frame's top corner hung from it, the frame, its moorings
  const sagPts = (a, bb, sag, n) => {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out.push([lerp(a[0], bb[0], t), lerp(a[1], bb[1], t) - sag * 4 * t * (1 - t)]);
    }
    return out;
  };
  const line = (a, bb, kind, sag = 0.04, n = 4, rank = 0) => {
    const pts = sagPts(a, bb, sag, n);
    for (let k = 0; k < pts.length - 1; k++) add(pts[k], pts[k + 1], kind, rank);
  };
  const bridgePts = sagPts(bridgeA, bridgeB, 0.35, 10);
  for (let i = 0; i < bridgePts.length - 1; i++) add(bridgePts[i], bridgePts[i + 1], 'bridge');
  add(T, [T[0] + 0.05, bridgePts[5][1] - 0.02], 'frame');
  for (let i = 0; i < frame.length; i++) line(frame[i], frame[(i + 1) % frame.length], 'frame', 0.06, 4);
  // moorings: each side corner tied to its stalk by two threads that part in a V, the top corners to the bridge
  // line too, the bottom ones down to the moss
  const moor = (c, st, vs) => {
    for (const v of vs) line(c, onStalk(st, v * f), 'anchor', 0.05, 3);
  };
  moor(TL, lS, [10.6, 8.3]);
  moor(Lm, lS, [5.9, 3.1]);
  moor(TR, rS, [11.0, 8.7]);
  moor(Rm, rS, [7.3, 4.9]);
  moor(BR, rS, [1.9]);
  line(TL, bridgePts[2], 'anchor', 0.02, 2);
  line(TR, bridgePts[8], 'anchor', 0.02, 2);
  add(Bt, groundA, 'anchor');
  add(Bt, groundB, 'anchor');
  add(BR, [groundB[0] + 1.4, kit.H(...xz(groundB[0] + 1.4)) - g0], 'anchor');
  // radials
  for (let k = 0; k < NR; k++) {
    const a = radA[k], d = radD[k];
    const e = [hub[0] + Math.cos(a) * d, hub[1] + Math.sin(a) * d];
    add([hub[0] + Math.cos(a) * 0.08, hub[1] + Math.sin(a) * 0.08], e, 'radial', 0, { k });
  }
  // the hub: a few tight turns
  {
    const steps = Math.round(2.0 * NR);
    let prev = null;
    for (let i = 0; i <= steps; i++) {
      const k = i % NR, a = radA[k];
      const r = lerp(0.16, 0.48, i / steps);
      const p = [hub[0] + Math.cos(a) * r, hub[1] + Math.sin(a) * r];
      if (prev) add(prev, p, 'hub', 2);
      prev = p;
    }
  }
  // the sticky spiral: a true spiral (its radius grows a little every radial, the turns widening outwards and
  // uneven), not rings that follow the frame; where it meets the frame it turns back (the outer turns are arcs), and
  // every stretch between two radials sags in towards the hub (the scallops of a real orb)
  {
    const r0 = 0.95;
    let r = r0, turn = 0;
    let prev = null;
    for (let i = 0; turn < 40; i++) {
      const k = i % NR;
      if (k === 0 && i > 0) turn++;
      const a = radA[k];
      const gap = (0.2 + 0.13 * clamp((r - r0) / 4, 0, 1)) * (1 + 0.22 * Math.sin(turn * 1.7 + 0.6) + 0.12 * Math.sin(i * 0.37));
      r += gap / NR;
      if (r > 6.5) break;
      const lim = radD[k] * 0.93;
      const p = r < lim ? [hub[0] + Math.cos(a) * r, hub[1] + Math.sin(a) * r] : null;
      if (prev && p) {
        const mid = [(prev[0] + p[0]) / 2, (prev[1] + p[1]) / 2];
        const dl = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        const toHub = [hub[0] - mid[0], hub[1] - mid[1]];
        const th = Math.hypot(...toHub) || 1;
        const sag = 0.09 * dl;
        const m = [mid[0] + (toHub[0] / th) * sag, mid[1] + (toHub[1] / th) * sag - 0.02 * dl];
        const rank = turn % 2 ? 2 : 1;
        add(prev, m, 'spiral', rank, { turn });
        add(m, p, 'spiral', rank, { turn });
      }
      prev = p;
    }
  }

  // ---- the silk: one line set, rebuilt on a tear and while mending ----
  // (polish 1) faint: laid over the moss and the sky at a third of full, full only where the light catches a thread
  const silk = new Silk({ name: 'web', base: '#d6d8d0', glint: 1.5, lamp: 1.3, body: 1, cap: threads.length * 2 + 400, faint: 0.26, faintGain: 3.2 });
  let hole = null; // { u, v, r }
  const inHole = (p, m = 0) => hole && Math.hypot(p[0] - hole.u, p[1] - hole.v) < hole.r + m;
  // (Nov 29) the radials and frame were the brightest lines (they caught the sun as spokes): all of them a step fainter
  const kOf = (kind) => (kind === 'spiral' ? 0.7 : kind === 'radial' ? 0.58 : kind === 'hub' ? 0.62 : kind === 'frame' ? 0.72 : 0.66);
  const emit = () => {
    silk.reset();
    const loose = [];
    for (const t of threads) {
      const w0 = wobW(...t.a), w1 = wobW(...t.b);
      if (hole && t.kind !== 'bridge' && t.kind !== 'anchor') {
        const ia = inHole(t.a), ib = inHole(t.b);
        if (ia && ib) continue;
        if (ia || ib) {
          // cut where it crosses the hole's rim; the outer part stays, its cut end hangs loose
          const out = ia ? t.b : t.a, inn = ia ? t.a : t.b;
          let lo = 0, hi = 1;
          for (let i = 0; i < 12; i++) {
            const m = (lo + hi) / 2;
            const p = [lerp(out[0], inn[0], m), lerp(out[1], inn[1], m)];
            if (inHole(p)) hi = m;
            else lo = m;
          }
          const c = [lerp(out[0], inn[0], lo), lerp(out[1], inn[1], lo)];
          silk.seg(P3(...out), P3(...c), { n: nArr, w: wobW(...out), wb: wobW(...c), rank: t.rank, k: kOf(t.kind) });
          if (t.kind === 'radial' || (t.turn ?? 0) % 3 === 0) loose.push({ c, len: Math.hypot(inn[0] - c[0], inn[1] - c[1]) * (t.kind === 'radial' ? 0.75 : 0.5), kind: t.kind });
          continue;
        }
      }
      silk.seg(P3(...t.a), P3(...t.b), { n: nArr, w: w0, wb: w1, rank: t.rank, k: kOf(t.kind), dph: 0.4 });
    }
    // loose ends: short threads hanging down from the cut, curling, swaying in the air
    for (const l of loose) {
      const n = 4;
      const len = clamp(l.len, 0.25, 1.4);
      let prev = P3(...l.c);
      const side = Math.sign(l.c[0] - hole.u) || 1;
      for (let i = 1; i <= n; i++) {
        const f = i / n;
        const p = toWorld(l.c[0] + side * Math.sin(f * 2.2) * 0.12 * len, l.c[1] - f * len).addScaledVector(normal, belly(...l.c) + f * 0.12).toArray();
        silk.seg(prev, p, { n: nArr, w: wobW(...l.c), loose: (i - 1) / n, looseB: f, rank: 0, k: 0.95 });
        prev = p;
      }
    }
    silk.rebuild();
  };
  emit();
  silk.build(scene);
  silk.sway.set(normal.x, normal.z, 0.18, 0.05);

  // ---- dew beads along the spiral (and a few on the radials and the frame) ----
  const beads = [];
  for (const t of threads) {
    if (t.kind === 'bridge' || t.kind === 'anchor') continue;
    const l = Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1]);
    const step = t.kind === 'spiral' ? 0.3 : 0.7;
    const n = Math.floor(l / step);
    for (let i = 0; i < n; i++) {
      if (t.kind !== 'spiral' && rng.next() < 0.5) continue;
      const f = (i + rng.float(0.2, 0.8)) / Math.max(1, n);
      const u = lerp(t.a[0], t.b[0], f), v = lerp(t.a[1], t.b[1], f);
      const big = rng.next() < 0.14;
      beads.push({ u, v, p: P3(u, v), w: wobW(u, v), ph: rng.float(0, TAU), rate: rng.float(0.5, 1.4), big, keep: rng.next(), rank: t.rank });
    }
  }
  const dew = new Particles({ capacity: beads.length + 16, lit: 0, name: 'tprops:web:dew' });
  scene.add(dew.points);
  const C = { day: lin('#eef3ef'), shade: lin('#a6b3ba'), warm: lin('#fff1c8'), night: lin('#6f8798'), lamp: lin('#e8f0a0') };

  // ---- colliders: a thin wall along the web for flyers and walkers (anyone above its top is not stopped) ----
  const topV = Math.max(TL[1], TR[1], T[1]);
  kit.collide({ x: S.x + right.x * hub[0], z: S.z + right.z * hub[0], hw: half - 0.4, hd: 0.2, ry: -ry, top: g0 + topV + 0.3, kind: 'web' });

  // ---- wobble and the tear's state ----
  const st = { amp: 0, mend: null, t: 0, last: -1 };
  const W = (u, v) => toWorld(u, v).addScaledVector(normal, belly(u, v));
  const anchors = {
    hub: W(...hub).toArray(),
    corners: frame.map((p) => W(...p).toArray()),
    frame: frame.map((p) => W(...p).toArray()),
    stalks: stalks.map((s) => ({ base: s.base.toArray(), top: s.top.toArray() })),
    ownStalks: !(FS?.webW && FS?.webE),
    bridge: [W(...bridgeA).toArray(), W(...bridgeB).toArray()],
    ground: [W(...groundA).toArray(), W(...groundB).toArray()],
    retreat: W(...onStalk(lS, 3.6 * f)).toArray(),
    normal: normal.toArray(), right: right.toArray(), up: [0, 1, 0],
    centre: W(...hub).toArray(), radius: Math.max(...radD),
    clock: (() => {
      const D = L.DANDELIONS.find((d) => d.id === 'web');
      return D ? [D.x, D.y, D.z] : null;
    })(),
  };

  const api = {
    anchors,
    silk,
    dew,
    group,
    get torn() {
      return !!hole;
    },
    get hole() {
      if (!hole) return null;
      const p = W(hole.u, hole.v);
      return { x: p.x, y: p.y, z: p.z, r: hole.r };
    },
    toWeb,
    toWorld: (u, v) => W(u, v).toArray(),
    wobble(k = 1) {
      st.amp = Math.max(st.amp, 0.12 * k);
    },
    tear(k = 1, at = null) {
      let u = hub[0] + 1.7, v = hub[1] - 1.3;
      if (at) [u, v] = toWeb(at[0], at[1], at[2]);
      const r = 0.7 + 1.5 * clamp(k, 0, 1.5);
      hole = { u, v, r, r0: r };
      st.mend = null;
      st.amp = Math.max(st.amp, 0.22 + 0.15 * k);
      emit();
      world.emit?.('props', { id: 'web', what: 'tear', k });
      return api.hole;
    },
    mend(seconds = 4) {
      if (!hole) return false;
      st.mend = { t: 0, dur: Math.max(0.05, seconds) };
      return true;
    },
    update(dt) {
      st.t += dt;
      // the wobble eases out; a little breathing in the wind always
      st.amp *= Math.exp(-dt * 1.3);
      const wind = (world.wind?.strength ? world.wind.strength(6) : env.windStrength ?? 0.3) || 0;
      silk.wob.set(st.amp, 6.5, 0.025 + 0.04 * Math.min(1.5, wind), 0);
      // (integrate) zoomed out, the threads lie a pixel apart or closer and their lantern catch and glints added up to
      // a solid white panel at night: ease the catch, the glint and the body down below play zoom
      const zk = 0.3 + 0.7 * smoothstep(6, 14, U.uPPU.value);
      silk.look.set(1.4 * zk, 0, 1.3 * zk * zk, 0.6 + 0.4 * zk);
      if (st.mend && hole) {
        st.mend.t += dt;
        const f = st.mend.t / st.mend.dur;
        if (f >= 1) {
          hole = null;
          st.mend = null;
          emit();
          world.emit?.('props', { id: 'web', what: 'mended' });
        } else if (st.t - st.last > 0.08) {
          st.last = st.t;
          hole.r = hole.r0 * (1 - smoothstep(0, 1, f));
          emit();
        }
      }
      drawDew(st.t);
    },
    stats: () => ({ threads: threads.length, segments: silk.n, beads: beads.length }),
  };

  // ---- the dew: amount by the hour and the weather, a twinkle at dawn, moon and lantern catch at night ----
  const lamp = [0, 0, 0];
  function drawDew(t) {
    const ppu = U.uPPU.value;
    if (ppu < 7) {
      if (dew.count) dew.setCount(0);
      return;
    }
    const h = env.hour;
    const wet = Math.max(U.uWet.value || 0, U.uRain.value || 0);
    // how much dew: full from night to mid-morning, burning off by noon, back from late afternoon
    const amt = Math.max(wet, h < 12 ? 1 - smoothstep(8.6, 11.5, h) : smoothstep(17.0, 20.5, h), 0.12);
    const dawn = smoothstep(5.0, 6.3, h) * (1 - smoothstep(8.2, 10.0, h));
    const night = U.uNight.value;
    const sun = U.uSunAmt.value;
    const amp = st.amp, wob = silk.wob.z;
    let n = 0;
    // (integrate) zoomed out the beads lie a pixel apart and merged into a white panel at night: fewer of them
    const share = amt * (0.15 + 0.85 * smoothstep(7, 14, ppu));
    for (const bd of beads) {
      if (bd.keep > share) continue;
      if (hole && Math.hypot(bd.u - hole.u, bd.v - hole.v) < hole.r + 0.05) continue;
      if (bd.rank > 1 && ppu < 9) continue;
      const tw = Math.max(0, Math.sin(t * bd.rate + bd.ph));
      const twk = tw ** 10;
      // the bead's place, moving with the web's wobble
      const d = bd.w * (amp * Math.sin(t * 6.5 + bd.u * 1.3 + bd.v * 2.1 + bd.p[1] * 0.7) + wob * Math.sin(t * 1.31 + (bd.u * 1.3 + bd.v * 2.1) * 0.7));
      const x = bd.p[0] + normal.x * d, y = bd.p[1], z = bd.p[2] + normal.z * d;
      // the light it catches
      let r, g, bb, glow = 0, size = 1, shape = 0;
      const k = 0.55 + 0.45 * sun;
      r = lerp(C.shade[0], C.day[0], k) * (1 - night * 0.55);
      g = lerp(C.shade[1], C.day[1], k) * (1 - night * 0.55);
      bb = lerp(C.shade[2], C.day[2], k) * (1 - night * 0.5);
      if (night > 0.3) {
        r = lerp(r, C.night[0], night * 0.6);
        g = lerp(g, C.night[1], night * 0.6);
        bb = lerp(bb, C.night[2], night * 0.6);
      }
      // dawn: the sparkle (a slow twinkle; the big ones flash as little stars)
      const sp = twk * (0.25 + dawn * 1.4) * sun + twk * 0.5 * night;
      if (sp > 0.05) {
        r = lerp(r, C.warm[0] * 1.6, Math.min(1, sp));
        g = lerp(g, C.warm[1] * 1.6, Math.min(1, sp));
        bb = lerp(bb, C.warm[2] * 1.6, Math.min(1, sp));
        glow = sp * 1.2;
        if (bd.big && sp > 0.55 && ppu >= 12) {
          size = 3;
          shape = 2;
        }
      }
      // lanterns close by (the engine's lights)
      lampAt(x, y, z, lamp);
      if (lamp[0] + lamp[1] + lamp[2] > 0.01) {
        r += lamp[0] * (0.6 + tw);
        g += lamp[1] * (0.6 + tw);
        bb += lamp[2] * (0.6 + tw);
        glow += Math.min(0.8, (lamp[0] + lamp[1]) * 0.4 * tw);
      }
      if (bd.big && ppu >= 18 && size === 1) size = 2;
      const zd = 0.45 + 0.55 * smoothstep(7, 14, ppu);
      dew.write(n++, x, y, z, size, shape, r * zd, g * zd, bb * zd, glow * zd);
    }
    dew.setCount(n);
  }
  const LP = U.uLightPos.value, LC = U.uLightCol.value;
  function lampAt(x, y, z, out) {
    out[0] = out[1] = out[2] = 0;
    const n = U.uLightCount.value;
    for (let i = 0; i < n; i++) {
      const p = LP[i], c = LC[i];
      const dx = p.x - x, dy = p.y - y, dz = p.z - z;
      const dd = dx * dx + dy * dy + dz * dz;
      if (dd >= p.w * p.w) continue;
      let a = 1 - Math.sqrt(dd) / p.w;
      a *= a * c.w * 0.5;
      out[0] += c.x * a;
      out[1] += c.y * a;
      out[2] += c.z * a;
    }
  }
  return api;
}
