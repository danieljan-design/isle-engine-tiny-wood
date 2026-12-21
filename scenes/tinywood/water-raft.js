import * as THREE from 'three';
import { makeVaryingMaterial } from '../../engine/material.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { vnoise, hash2, smoothstep, clamp, lerp } from '../../engine/noise.js';
import './water-ramps.js';

// The leaf raft (docs/tinywood/water.md): a big fallen oak leaf afloat on the Puddle, lobed, its edges curled up, a
// pale midrib and side veins, its stalk at the back. It waits at the east dock. E at either dock rides it across
// along the plan's route (L.RAFT.route) to the other: the rider steps on, it turns and drifts over, swaying and turning
// a little, ripples at its edges, and waits at the far dock. E at the dock it is not at calls it over.
//
// makeRaft({ ctx, L, docks, water }) -> raft {
//   group, pos (live centre, Vector3), at ('east' | 'west' | null while moving), state, rider,
//   ride(hero), call(dock), surfaceAt(x, z), update(dt, t), stats
// }
// The rider is carried with hero.carry(fn) when the hero kit has it (the Monastery's lift pattern), else held on the
// leaf through its mover (input held, feet set every step). World events: 'raft' { phase: 'board' | 'depart' |
// 'arrive' | 'alight', dock, rider }.

export const LEAF = { len: 2.7, half: 1.35, w: 0.92 }; // length, half length, half width at the widest

const TAU = Math.PI * 2;
const RIDE = { vmax: 1.7, ramp: 2.8, turn: 1.1, board: 0.75, alight: 0.7, before: 0.6, after: 0.45 };

// ---------------------------------------------------------------------------------------------
// the leaf's shape

/** half width of the leaf at u (0 the stalk end .. 1 the tip), per side (side -1 | 1) */
function halfW(u, side) {
  // obovate: widest about two thirds along, a rounded tip, a narrow wedge base
  const env = Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.82)), 0.75) * (u < 0.12 ? 0.55 + 0.45 * smoothstep(0, 0.12, u) : 1);
  // oak lobes: rounded with narrow sinuses, four and a half a side, each side its own phase
  const ph = side > 0 ? 0.1 : 0.32;
  const lob = 1 - 0.36 * Math.pow(1 - Math.abs(Math.sin(Math.PI * (4.5 * u + ph))), 3.2) * smoothstep(0.08, 0.2, u) * (1 - smoothstep(0.9, 1, u));
  return LEAF.w * env * lob;
}

/** the leaf's surface height at (u, v) (v: -1..1 across): edges curled up, the tip lifted, a groove at the midrib */
function leafY(u, v) {
  const av = Math.abs(v);
  return 0.2 * Math.pow(av, 2.4) + 0.1 * smoothstep(0.82, 1, u) + 0.05 * (1 - smoothstep(0, 0.14, u)) - 0.025 * (1 - smoothstep(0, 0.18, av)) + 0.035 * Math.sin(u * 7.1) * av;
}

function buildLeaf() {
  const NU = 44, NV = 12;
  const pos = [], col = [], idx = [];
  const L = LEAF.len;
  const z = (u) => (u - 0.5) * L;
  const grid = [];
  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    const row = [];
    for (let j = 0; j <= NV; j++) {
      const v = (j / NV) * 2 - 1;
      const w = halfW(u, v < 0 ? -1 : 1);
      const x = v * w;
      const y = leafY(u, v) * (0.4 + 0.6 * w / LEAF.w);
      row.push(pos.length / 3);
      pos.push(x, y, z(u));
      // blotches and a darker, browner rim; lighter between the veins near the middle
      const n = vnoise(x * 2.4 + 3, z(u) * 2.4, 831);
      let light = (n - 0.5) * 0.24 - 0.12 * smoothstep(0.75, 1, Math.abs(v)) + (hash2(i, j, 833) > 0.92 ? -0.12 : 0);
      col.push(0.5 + light, 0, 0);
    }
    grid.push(row);
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j], d = grid[i + 1][j + 1];
      idx.push(a, c, b, b, c, d);
    }
  }
  // veins: thin raised ribbons on the surface (ramp2): the midrib, tapering, and side veins out to each lobe
  const ribbon = (pts, w0, w1, lift = 0.016) => {
    const o = pos.length / 3;
    const n = pts.length;
    for (let k = 0; k < n; k++) {
      const [u, v] = pts[k];
      const [u2, v2] = pts[Math.min(n - 1, k + 1)];
      const [u1, v1] = pts[Math.max(0, k - 1)];
      const wHere = halfW(u, v < 0 ? -1 : 1);
      const x = v * wHere, zz = z(u);
      const tx = v2 * halfW(u2, v2 < 0 ? -1 : 1) - v1 * halfW(u1, v1 < 0 ? -1 : 1), tz = z(u2) - z(u1);
      const tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl, nz = tx / tl;
      const w = lerp(w0, w1, k / (n - 1));
      const y = leafY(u, v) * (0.4 + 0.6 * wHere / LEAF.w) + lift;
      pos.push(x + nx * w, y, zz + nz * w, x - nx * w, y, zz - nz * w);
      const l = 0.04 - 0.1 * (k / (n - 1));
      col.push(0.5 + l, 1, 0, 0.5 + l, 1, 0);
    }
    for (let k = 0; k < n - 1; k++) {
      const a = o + k * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  };
  const mid = [];
  for (let k = 0; k <= 16; k++) mid.push([0.02 + (k / 16) * 0.93, 0]);
  ribbon(mid, 0.05, 0.012, 0.02);
  for (let s = 0; s < 5; s++) {
    for (const side of [-1, 1]) {
      // from the midrib forward and out to a lobe's tip
      const u0 = 0.16 + s * 0.18 + (side > 0 ? 0.02 : 0.05);
      const u1 = Math.min(0.97, u0 + 0.14);
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        pts.push([lerp(u0, u1, Math.pow(t, 0.8)), side * (0.04 + 0.84 * Math.pow(t, 0.9))]);
      }
      ribbon(pts, 0.022, 0.008);
    }
  }
  // the stalk: a short tapered twig from the base, back and a little up
  {
    const o = pos.length / 3;
    const seg = 6, ring = 5;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg;
      const cz = z(0.02) - t * 0.46, cy = 0.02 + t * t * 0.12;
      const r = lerp(0.055, 0.03, t);
      for (let j = 0; j < ring; j++) {
        const a = (j / ring) * TAU;
        pos.push(Math.cos(a) * r, cy + Math.sin(a) * r, cz);
        col.push(0.5 - 0.3, 1, 0);
      }
    }
    for (let k = 0; k < seg; k++) {
      for (let j = 0; j < ring; j++) {
        const a = o + k * ring + j, b = o + k * ring + ((j + 1) % ring);
        idx.push(a, b, a + ring, b, b + ring, a + ring);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** is (lx, lz) (leaf local, z along it) on the leaf? returns the surface height there (local) or null */
function leafHeightLocal(lx, lz, margin = 0.08) {
  const u = lz / LEAF.len + 0.5;
  if (u < 0.04 || u > 0.97) return null;
  const w = halfW(u, lx < 0 ? -1 : 1) - margin;
  if (w <= 0 || Math.abs(lx) > w) return null;
  const v = lx / Math.max(1e-3, halfW(u, lx < 0 ? -1 : 1));
  return leafY(u, v) * (0.4 + 0.6 * halfW(u, 1) / LEAF.w);
}

// ---------------------------------------------------------------------------------------------
// the route

class Path {
  constructor(pts) {
    // a smooth curve through the points, sampled every ~0.2 m
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal', 0.5);
    const n = Math.max(20, Math.ceil(curve.getLength() / 0.2));
    this.p = curve.getSpacedPoints(n).map((v) => [v.x, v.z]);
    this.s = [0];
    for (let i = 1; i < this.p.length; i++) this.s.push(this.s[i - 1] + Math.hypot(this.p[i][0] - this.p[i - 1][0], this.p[i][1] - this.p[i - 1][1]));
    this.length = this.s[this.s.length - 1];
  }
  at(s, out) {
    s = clamp(s, 0, this.length);
    let lo = 0, hi = this.s.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.s[m] <= s) lo = m;
      else hi = m;
    }
    const t = (s - this.s[lo]) / Math.max(1e-6, this.s[hi] - this.s[lo]);
    const a = this.p[lo], b = this.p[hi];
    out.x = a[0] + (b[0] - a[0]) * t;
    out.z = a[1] + (b[1] - a[1]) * t;
    out.dx = b[0] - a[0];
    out.dz = b[1] - a[1];
    const l = Math.hypot(out.dx, out.dz) || 1;
    out.dx /= l;
    out.dz /= l;
    return out;
  }
}

const angleTo = (a, b, k) => {
  const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return a + d * k;
};
const wrapD = (d) => ((((d + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// ---------------------------------------------------------------------------------------------

export function makeRaft({ ctx, L, docks, water, heroes }) {
  const { scene, world } = ctx;
  const level = L.PUDDLE.level;
  const deckY = L.RAFT.deckY;
  const mat = makeVaryingMaterial({ ramp: 'twater.leaf', ramp2: 'twater.vein', grain: 0.7, mottle: 0.6, mottleScale: 2.2, ditherW: 0.25, speckle: 1.1, outline: 0.55, sunK: 0.55, skyK: 0.3, doubleSide: true, wet: 0.6 });
  const geom = buildLeaf();
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = 'water:raft';
  mesh.layers.enable(LAYER_SHADOW);
  const group = new THREE.Group();
  group.name = 'water:raftGroup';
  group.add(mesh);
  scene.add(group);

  // the path: the east dock's waiting pose, the plan's route between, the west dock's
  const E = docks[0], W = docks[1];
  const inner = L.RAFT.route.slice(1, -1);
  const path = new Path([[E.raft.x, E.raft.z], ...inner, [W.raft.x, W.raft.z]]);
  const dockS = [0, path.length];

  const st = {
    phase: 'docked', // 'docked' | 'boarding' | 'leaving' | 'moving' | 'alighting'
    at: 0, // 0 east, 1 west, -1 moving
    dest: 1,
    s: 0, v: 0,
    trip: null,
    yaw: E.raft.ry,
    yawGoal: E.raft.ry,
    hold: 0,
    wait: 0,
    want: -1,
    time: 0,
    riders: [], // [{ hero, mode, ox, oz, face, phase, t, dur, from, to }]
  };
  const pos = new THREE.Vector3(E.raft.x, deckY, E.raft.z);
  const sway = { x: 0, z: 0, roll: 0, pitch: 0, bob: 0 };
  const P = { x: 0, z: 0, dx: 1, dz: 0 };
  const names = ['east', 'west'];

  function emit(phase, dock, rider) {
    world.emit?.('raft', { phase, dock: names[dock] ?? null, rider: rider?.kind ?? null, x: pos.x, z: pos.z });
  }

  // ---- the leaf's walking surface (heroes may step on and off it at a dock; a rider stands on it) ----
  const cy = { c: 1, s: 0 };
  function local(x, z) {
    const dx = x - pos.x, dz = z - pos.z;
    // three.js rotation.y: local = R(-yaw) * world
    return [dx * cy.c - dz * cy.s, dx * cy.s + dz * cy.c];
  }
  function surfaceAt(x, z) {
    if (Math.abs(x - pos.x) > 1.6 || Math.abs(z - pos.z) > 1.6) return null;
    const [lx, lz] = local(x, z);
    const h = leafHeightLocal(lx, lz, 0.12);
    return h === null ? null : pos.y + h + 0.03;
  }
  world.addSurface(surfaceAt, 'leaf');
  /** the world point of leaf local (lx, lz) on its surface */
  function worldOf(lx, lz, out) {
    out.x = pos.x + lx * cy.c + lz * cy.s;
    out.z = pos.z - lx * cy.s + lz * cy.c;
    out.y = pos.y + (leafHeightLocal(lx, lz, 0.0) ?? 0) + 0.03 + sway.pitch * lz * 0.2;
    return out;
  }

  // ---- riders ----
  const carryOut = { x: 0, y: 0, z: 0, ry: 0 };
  const wp = { x: 0, y: 0, z: 0 };
  function riderPose(r, out) {
    if (r.phase === 'in' || r.phase === 'out') {
      const k = ease(r.t / r.dur);
      let ax, ay, az, bx, by, bz;
      if (r.phase === 'in') {
        worldOf(r.ox, r.oz, wp);
        ax = r.from.x; ay = r.from.y; az = r.from.z;
        bx = wp.x; by = wp.y; bz = wp.z;
      } else {
        worldOf(r.ox, r.oz, wp);
        ax = wp.x; ay = wp.y; az = wp.z;
        bx = r.to.x; by = r.to.y; bz = r.to.z;
      }
      out.x = lerp(ax, bx, k);
      out.z = lerp(az, bz, k);
      out.y = lerp(ay, by, k) + Math.sin(Math.PI * k) * 0.28;
    } else {
      worldOf(r.ox, r.oz, wp);
      out.x = wp.x;
      out.y = wp.y;
      out.z = wp.z;
    }
    out.ry = r.face;
    return out;
  }
  function hold(r) {
    // without the hero kit's carry: set its feet every step and hold its input (the controls' keys do nothing)
    const m = r.hero.mover;
    if (!m) return;
    riderPose(r, carryOut);
    m.pos.x = carryOut.x;
    m.pos.z = carryOut.z;
    m.y = carryOut.y;
    m.pos.y = carryOut.y;
    m.vel?.set?.(0, 0, 0);
    m.input?.set?.(0, 0);
    m.air = null;
    m.facing = carryOut.ry;
    m.faceGoal = null;
    m.frozen = Math.max(m.frozen || 0, 0.25);
  }
  function addRider(hero, phase, from) {
    if (!hero || st.riders.some((r) => r.hero === hero)) return null;
    // where on the leaf: a little behind the middle (the mouse stands, looking ahead); a second one beside
    const n = st.riders.length;
    const r = {
      hero, phase, t: 0, dur: phase === 'in' ? RIDE.board : 0,
      ox: n ? 0.32 * (n % 2 ? 1 : -1) : 0, oz: n ? -0.45 : -0.12,
      face: hero.facing ?? st.yaw, goal: st.yaw,
      from: from ? { x: from.x, y: from.y, z: from.z } : { x: hero.pos.x, y: hero.pos.y, z: hero.pos.z },
      to: null,
      mode: typeof hero.carry === 'function' ? 'carry' : 'mover',
      fn: null,
    };
    r.fn = (out) => riderPose(r, out);
    if (r.mode === 'carry') hero.carry(r.fn);
    st.riders.push(r);
    return r;
  }
  function dropRider(r) {
    if (r.mode === 'carry') r.hero.carry?.(null);
    else if (r.hero.mover) r.hero.mover.frozen = 0;
    st.riders = st.riders.filter((q) => q !== r);
  }
  /** heroes standing on the leaf now (they go with it) */
  function onLeaf(h) {
    if (!h?.pos) return false;
    const y = surfaceAt(h.pos.x, h.pos.z);
    return y !== null && Math.abs(h.pos.y - y) < 0.4;
  }

  // ---- the trip ----
  function plan(from, to) {
    const D = Math.abs(to - from);
    const sign = Math.sign(to - from) || 1;
    // an S curve: up to vmax over `ramp` seconds, cruise, and ease in
    const vmax = RIDE.vmax, tr = RIDE.ramp;
    const dRamp = vmax * tr * 0.5;
    let T, vm = vmax;
    if (2 * dRamp >= D) {
      vm = D / tr;
      T = 2 * tr;
    } else T = 2 * tr + (D - 2 * dRamp) / vmax;
    return { from, to, sign, D, T, vm, tau: 0 };
  }
  function along(tr, tau) {
    const r = RIDE.ramp, vm = tr.vm;
    const intK = (x) => x * x * x - 0.5 * x * x * x * x; // the smoothstep's integral over 0..x
    if (tau <= r) return vm * r * intK(tau / r);
    if (tau >= tr.T - r) return tr.D - vm * r * intK(clamp((tr.T - tau) / r, 0, 1));
    return vm * r * 0.5 + vm * (tau - r);
  }
  function depart(to, delay = RIDE.before) {
    st.dest = to;
    st.phase = 'leaving';
    st.hold = delay;
  }
  function board(hero, dockI) {
    if (st.phase !== 'docked' || st.at !== dockI) return false;
    const r = addRider(hero, 'in');
    if (!r) return false;
    emit('board', dockI, hero);
    st.phase = 'boarding';
    return true;
  }
  /** E on dock i */
  function press(i, actor) {
    if (st.riders.length && st.phase !== 'docked') return false;
    if (st.phase === 'docked' && st.at === i) {
      if (!actor) {
        depart(1 - i, 0.2);
        return true;
      }
      return board(actor, i);
    }
    // the raft is over at the other dock (or on its way): call it over, the rider steps on when it comes in
    if (st.phase === 'docked') depart(i, 0.8);
    st.want = i;
    actor?.gesture?.('wave');
    return true;
  }

  // ---- E on either dock ----
  const its = docks.map((d, i) =>
    world.addInteractable({
      id: `water:raft-${d.name}`,
      pos: [d.it.x, d.it.y, d.it.z],
      r: 1.1,
      label: 'Take the raft',
      icon: 'hand',
      who: ['mouse', 'frog'],
      selfGesture: true,
      onInteract: (actor) => press(i, actor),
    }),
  );

  // ---- the pose: on the path, the sway, the bob ----
  const rot = new THREE.Euler(0, 0, 0, 'YXZ');
  function pose(t) {
    path.at(st.s, P);
    // a slow drift across the line and a little wander, more while moving
    const mv = st.phase === 'moving' ? clamp(Math.abs(st.v) / RIDE.vmax, 0, 1) : 0;
    const lat = (vnoise(st.time * 0.13, 1.7, 841) - 0.5) * 0.5 * mv;
    pos.x = P.x - P.dz * lat;
    pos.z = P.z + P.dx * lat;
    sway.bob = Math.sin(t * 1.6) * 0.018 + Math.sin(t * 2.7 + 1.3) * 0.008 + mv * Math.sin(t * 3.1) * 0.01;
    pos.y = deckY + sway.bob - 0.012 * st.riders.length;
    sway.roll = Math.sin(t * 1.1 + 0.4) * 0.025 + mv * Math.sin(t * 1.9) * 0.02;
    sway.pitch = Math.sin(t * 0.9) * 0.015 + mv * 0.02;
    cy.c = Math.cos(st.yaw);
    cy.s = Math.sin(st.yaw);
    group.position.copy(pos);
    rot.set(sway.pitch, st.yaw, sway.roll);
    group.rotation.copy(rot);
  }

  // ---- ripples: at the edges while it moves, slow rings while it waits ----
  let ripT = 0;
  const floatH = water.addFloat({ x: pos.x, z: pos.z, rx: 1.45, rz: 0.92, ry: st.yaw, k: 0.85 });

  function update(dt, t) {
    st.time += dt;
    // a rider let go by someone else: drop it
    for (const r of st.riders.slice()) if (r.mode === 'carry' && r.hero.carried === false && r.phase === 'ride') dropRider(r);
    for (const r of st.riders) {
      r.t += dt;
      r.face = angleTo(r.face, r.goal, 1 - Math.exp(-dt * 4));
    }
    switch (st.phase) {
      case 'boarding': {
        const r = st.riders[st.riders.length - 1];
        if (!r || r.t >= r.dur) {
          if (r) {
            r.phase = 'ride';
            r.t = 0;
          }
          // anyone else standing on the leaf comes along
          for (const h of heroes()) if (h !== r?.hero && onLeaf(h)) addRider(h, 'ride');
          depart(1 - st.at);
        }
        break;
      }
      case 'docked':
        st.wait += dt;
        st.yawGoal = docks[st.at].raft.ry;
        if (st.want === st.at && st.wait > 0.4) {
          st.want = -1;
          // the hero who called it steps on if still on the deck
          const h = ctx.modules?.characters?.controls?.player || world.actor;
          if (h && Math.hypot(h.pos.x - docks[st.at].board.x, h.pos.z - docks[st.at].board.z) < 2.6 && typeof h.kind === 'string' && h.kind !== 'bee') board(h, st.at);
        }
        break;
      case 'leaving':
        st.hold -= dt;
        if (st.hold <= 0) {
          // anyone standing on the leaf now rides along (never left standing on the water)
          for (const h of heroes()) if (onLeaf(h)) addRider(h, 'ride');
          const from = st.at >= 0 ? st.at : 1 - st.dest;
          st.trip = plan(st.s, dockS[st.dest]);
          st.phase = 'moving';
          emit('depart', from, st.riders[0]?.hero);
          st.at = -1;
        }
        break;
      case 'moving': {
        const tr = st.trip;
        tr.tau += dt;
        const d = along(tr, Math.min(tr.tau, tr.T));
        const s0 = st.s;
        st.s = tr.from + tr.sign * d;
        st.v = (st.s - s0) / Math.max(dt, 1e-4);
        // the leaf turns to point its tip the way it goes (it swings round slowly as it leaves a dock)
        path.at(st.s, P);
        st.yawGoal = Math.atan2(P.dx * tr.sign, P.dz * tr.sign) + (vnoise(st.time * 0.21, 4.4, 843) - 0.5) * 0.3;
        if (tr.tau >= tr.T) {
          st.trip = null;
          st.s = dockS[st.dest];
          st.v = 0;
          st.at = st.dest;
          st.phase = 'docked';
          st.wait = 0;
          emit('arrive', st.at, st.riders[0]?.hero);
          for (const r of st.riders) {
            r.phase = 'wait';
            r.t = 0;
          }
          if (st.riders.length) st.phase = 'alighting';
        }
        break;
      }
      case 'alighting': {
        st.yawGoal = docks[st.at].raft.ry;
        let done = true;
        for (const r of st.riders) {
          if (r.phase === 'wait') {
            done = false;
            if (r.t >= RIDE.after) {
              r.phase = 'out';
              r.t = 0;
              r.dur = RIDE.alight;
              const b = docks[st.at].board;
              const k = st.riders.indexOf(r);
              r.to = { x: b.x - docks[st.at].fx * 0.35 * k, y: b.y, z: b.z - docks[st.at].fz * 0.35 * k };
              r.goal = Math.atan2(-docks[st.at].fx, -docks[st.at].fz);
            }
          } else if (r.phase === 'out') {
            if (r.t < r.dur) done = false;
          }
        }
        if (done) {
          for (const r of st.riders.slice()) {
            const h = r.hero;
            dropRider(r);
            h.place?.(r.to.x, r.to.z, r.goal);
            emit('alight', st.at, h);
          }
          st.phase = 'docked';
          st.wait = 0;
        }
        break;
      }
      default:
        break;
    }
    // the yaw eases round (a turn of up to RIDE.turn rad/s)
    const dy = wrapD(st.yawGoal - st.yaw);
    st.yaw += clamp(dy, -RIDE.turn * dt, RIDE.turn * dt) * (st.phase === 'moving' ? 1 : 0.6);
    for (const r of st.riders) if (r.phase === 'ride' || r.phase === 'wait') r.goal = st.yaw;
    pose(t);
    for (const r of st.riders) if (r.mode === 'mover') hold(r);
    // rings round it
    floatH.set(pos.x, pos.z, st.yaw, st.phase === 'moving' ? 0.95 : 0.8);
    ripT -= dt;
    if (st.phase === 'moving' && Math.abs(st.v) > 0.2 && ripT <= 0) {
      ripT = 0.75;
      const bx = pos.x + Math.sin(st.yaw) * LEAF.half * 0.95, bz = pos.z + Math.cos(st.yaw) * LEAF.half * 0.95;
      water.ripple(bx, bz, 0.45);
      const side = (Math.floor(st.time / 0.75) % 2 ? 1 : -1) * LEAF.w * 0.95;
      water.ripple(pos.x + Math.cos(st.yaw) * side - Math.sin(st.yaw) * 0.25, pos.z - Math.sin(st.yaw) * side - Math.cos(st.yaw) * 0.25, 0.3);
    } else if (st.phase !== 'moving' && ripT <= 0) {
      ripT = 2.6 + (Math.sin(t * 0.7) + 1) * 0.6;
      water.ripple(pos.x + Math.sin(st.yaw) * LEAF.half * 0.9, pos.z + Math.cos(st.yaw) * LEAF.half * 0.9, 0.3);
    }
    // the docks' E: ride when it is here, call it when it is at the other; off while it is busy
    for (let i = 0; i < 2; i++) {
      const busy = st.riders.length > 0 || st.phase === 'moving' || st.phase === 'leaving';
      its[i].enabled = !busy;
      its[i].label = st.phase === 'docked' && st.at === i ? 'Take the raft' : 'Call the raft';
    }
  }

  pose(0);
  const api = {
    group,
    mesh,
    pos,
    state: st,
    path,
    docks,
    interactables: its,
    get at() {
      return st.phase === 'docked' || st.phase === 'boarding' || st.phase === 'alighting' ? names[st.at] ?? null : null;
    },
    get moving() {
      return st.phase === 'moving';
    },
    get rider() {
      return st.riders[0]?.hero || null;
    },
    get yaw() {
      return st.yaw;
    },
    /** ride the hero across from the dock the raft is at (it steps on from where it stands) */
    ride(hero) {
      if (st.phase !== 'docked' || !hero) return false;
      return board(hero, st.at);
    },
    /** call it to a dock ('east' | 'west' | 0 | 1); with nobody on board it drifts over by itself */
    call(dock) {
      const i = dock === 'west' || dock === 1 ? 1 : 0;
      if (st.phase === 'docked' && st.at !== i) depart(i, 0.3);
      return true;
    },
    /** put the raft at a dock at once (tests, stills) */
    jump(dock, s = null) {
      const i = dock === 'west' || dock === 1 ? 1 : 0;
      // (anyone aboard steps off onto that dock's deck)
      for (const r of st.riders.slice()) {
        dropRider(r);
        r.hero.place?.(docks[i].board.x, docks[i].board.z, Math.atan2(-docks[i].fx, -docks[i].fz));
      }
      st.phase = 'docked';
      st.at = i;
      st.trip = null;
      st.s = s ?? dockS[i];
      st.v = 0;
      st.yaw = st.yawGoal = docks[i].raft.ry;
      pose(st.time);
    },
    /** stills: hold it somewhere along the route (0 east .. 1 west), turned the way it would go */
    hold(f) {
      for (const r of st.riders.slice()) {
        dropRider(r);
        r.hero.place?.(docks[0].board.x, docks[0].board.z, Math.atan2(-docks[0].fx, -docks[0].fz));
      }
      st.phase = 'docked';
      st.at = f < 0.5 ? 0 : 1;
      st.s = clamp(f, 0, 1) * path.length;
      path.at(st.s, P);
      st.yaw = st.yawGoal = Math.atan2(P.dx, P.dz);
      pose(st.time);
    },
    surfaceAt,
    update,
    tris: geom.index.count / 3,
  };
  return api;
}
