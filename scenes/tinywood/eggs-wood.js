import * as THREE from 'three';
import { Glows, lin, clamp, smoothstep, darkEggMats, meshOf, mergeColored, tint, freeSpot } from './eggs-kit.js';
import { sneakPuppet, shedGeo, knifeGift, crownedSkull } from './eggs-figures.js';
import { cylinder } from '../crypt/hero-kit.js';
import { BARRICADE } from './hall-plan.js';

// Four of the thirteen eggs (the dark rework, Dec 7; docs/tinywood/eggs.md), out in the wood, all with the bow:
//   sneak      the hanged sneak: an orc the spiders strung up alive near the Shroud. Cut him down or shoot him
//   puffball   the puffball: burst it and the spores show every web and trip line for a minute
//   totems     eight totems: knock the skull off all eight and the Ashmaw banner falls
//   crown      the drowned crown: the moon on the Black Mere at midnight, an arrow, a crowned skull

const PALE = lin('#dfe8f2');
const SPORE = lin('#c9d6a0');
const SPORE2 = lin('#e9f0c8');
const MOON = lin('#e6eef8');
const SILVER = lin('#9fb4cc');
const WATER = lin('#bcd0e4');

// ---- 4. the hanged sneak ------------------------------------------------------------------------------------------
export function hangedSneak(K) {
  const { world, scene, L } = K;
  const M = darkEggMats();
  // a dead stem leaning over the path to the Shroud, a branch out over the moss, the silk line down to his neck
  // (the final check, Dec 8) never within 3.2 m of the Shroud's beacon (-32.2, -18.7): the free spot had drifted to
  // 1.5 m from it as the place filled up, and a lit arrow loosed at the great web from beside the beacon hit him first
  const spot = freeSpot(K, -34.2, -15.8, { room: 0.9, reach: 5, trails: false, test: (x, z) => Math.hypot(x + 32.2, z + 18.7) > 3.2 });
  const gx = spot.x, gz = spot.z, gy = K.standY(gx, gz);
  const ARM = 3.9; // the branch's height
  const LINE = 1.35; // the silk from the branch to his neck
  const root = new THREE.Group();
  root.name = 'eggs:sneak:gallows';
  root.position.set(gx, gy, gz);
  scene.add(root);
  {
    const w = [
      tint(cylinder([-0.9, -0.2, 0.2], [-0.5, ARM + 0.9, 0.1], 0.16, 0.08, 7), (x, y) => 0.04 * Math.sin(y * 6), 0.4),
      tint(cylinder([-0.58, ARM + 0.15, 0.1], [0.35, ARM + 0.05, 0.02], 0.07, 0.04, 6), 0, 0.5),
      tint(cylinder([-0.55, ARM + 0.5, 0.1], [-0.95, ARM + 1.3, -0.2], 0.04, 0.015, 5), -0.05, 0.5),
      tint(cylinder([-0.85, 0.4, 0.2], [-1.4, -0.1, 0.5], 0.09, 0.05, 5), -0.05, 0.4),
    ];
    root.add(meshOf(mergeColored(w), M.iron, 'eggs:sneak:stem'));
  }
  world.colliders.push({ x: gx - 0.85, z: gz + 0.2, r: 0.3, kind: 'eggs' });
  const pivot = new THREE.Group();
  pivot.position.set(0, ARM, 0.02);
  root.add(pivot);
  const line = meshOf(mergeColored([tint(cylinder([0, 0, 0], [0, -1, 0], 0.012, 0.012, 4), 0.1, 0)]), M.silk, 'eggs:sneak:line', false);
  line.scale.y = LINE;
  pivot.add(line);
  const P = sneakPuppet();
  P.root.position.y = -LINE;
  pivot.add(P.root);
  // the torn wrap on the moss after he got out, and the knife he leaves at the gate
  const shed = meshOf(shedGeo(), M.silk, 'eggs:sneak:shed');
  shed.visible = false;
  scene.add(shed);
  const gift = knifeGift();
  const gate = { x: (BARRICADE.gap[0] + BARRICADE.gap[1]) / 2, z: BARRICADE.z + 1.1 };
  gift.position.set(gate.x + 0.35, K.standY(gate.x + 0.35, gate.z), gate.z);
  gift.rotation.y = 0.7;
  gift.visible = false;
  scene.add(gift);

  const st = { state: 'hang', t: 0, sx: 0, sz: 0, vx: 0, vz: 0, kick: 0, x: 0, y: 0, z: 0, h: 0, giftT: -1 };
  const neck = new THREE.Vector3();
  const _v = new THREE.Vector3();
  const thread = world.targets.add({
    id: 'eggs:sneak:thread', kind: 'thread', x: gx + 0.0, y: gy + ARM - LINE * 0.45, z: gz, r: 0.2,
    onHit(arrow) {
      if (st.state !== 'hang') return 'pass';
      thread.cut = true;
      thread.enabled = false;
      cut(arrow);
      return 'pass';
    },
  });
  const body = world.targets.add({
    id: 'eggs:sneak:body', kind: 'sneak', x: gx, y: gy + ARM - LINE - 0.45, z: gz, r: 0.34, aim: 'lit', weight: 1.4,
    onHit(arrow) {
      if (st.state !== 'hang') return 'pass';
      kill(arrow);
      return 'stick';
    },
  });

  function cut(arrow) {
    st.state = 'drop';
    st.t = 0;
    P.root.updateMatrixWorld(true);
    P.root.getWorldPosition(neck);
    st.x = neck.x;
    st.y = neck.y;
    st.z = neck.z;
    st.vy = 0;
    // he runs away from her
    const h = K.actor || K.elf;
    st.h = h ? Math.atan2(neck.x - h.pos.x, neck.z - h.pos.z) : 0;
    pivot.remove(P.root);
    scene.add(P.root);
    P.root.position.copy(neck);
    P.root.rotation.set(0, st.h, 0);
    line.scale.y = 0.35;
    body.enabled = false;
    K.moment('sneak', 'cut', neck, { lit: !!arrow?.lit });
    K.found('sneak');
    K.keep('sneak', 'spared');
    st.giftT = 0;
  }
  function kill(arrow) {
    st.state = 'dead';
    st.t = 0;
    thread.enabled = false;
    body.enabled = false;
    P.root.getWorldPosition(neck);
    const g = K.modules.foes?.K?.gore;
    const dx = arrow?.dx ?? 0, dz = arrow?.dz ?? 1;
    g?.spray?.('orc', neck.x, neck.y - 0.35, neck.z, dx, 0.2, dz, 22, 3.6);
    g?.pool?.('orc', neck.x + dx * 0.2, neck.z + dz * 0.2, 0.7);
    st.vx += dx * 1.6;
    st.vz += dz * 1.6;
    K.moment('sneak', 'kill', neck, { lit: !!arrow?.lit });
    K.found('sneak');
    K.keep('sneak', 'killed');
  }
  /** pose the limbs: k 0 hangs limp, 1 kicks */
  function limbs(t, k, run = 0) {
    const s = Math.sin(t * 9), c = Math.sin(t * 9 + 1.7);
    P.legL.rotation.x = k * 0.5 * s + run * 0.9 * Math.sin(t * 11);
    P.legR.rotation.x = -k * 0.5 * c - run * 0.9 * Math.sin(t * 11);
    P.legL.lower.rotation.x = 0.2 + k * 0.4 * Math.max(0, c) + run * 0.6 * Math.max(0, Math.sin(t * 11 + 1));
    P.legR.lower.rotation.x = 0.2 + k * 0.4 * Math.max(0, s) + run * 0.6 * Math.max(0, -Math.sin(t * 11 + 1));
    P.armL.rotation.z = -0.1 - k * 0.15 * c;
    P.armR.rotation.z = 0.1 + k * 0.15 * s;
    P.armL.rotation.x = -run * 0.8 * Math.sin(t * 11);
    P.armR.rotation.x = run * 0.8 * Math.sin(t * 11);
    P.head.rotation.x = 0.15 + k * 0.1 * s;
  }
  function restore() {
    const v = K.keep('sneak');
    if (v === 'spared' || v === 'gift') {
      st.state = 'gone';
      P.root.visible = false;
      thread.enabled = body.enabled = false;
      line.scale.y = 0.35;
      shed.position.set(gx + 0.3, gy, gz + 0.4);
      shed.visible = true;
      gift.visible = v === 'gift';
    } else if (v === 'killed') {
      st.state = 'dead';
      st.t = 99;
      thread.enabled = body.enabled = false;
    }
  }
  function reset() {
    if (P.root.parent !== pivot) {
      scene.remove(P.root);
      pivot.add(P.root);
    }
    P.root.visible = true;
    P.root.position.set(0, -LINE, 0);
    P.root.rotation.set(0, 0, 0);
    P.wrap.visible = true;
    line.scale.y = LINE;
    shed.visible = gift.visible = false;
    thread.enabled = body.enabled = true;
    thread.cut = false;
    st.state = 'hang';
    st.t = 0;
    st.giftT = -1;
  }

  return {
    id: 'sneak',
    name: 'The hanged sneak',
    hint: 'The spiders hung an Ashmaw sneak by the Shroud path, alive. An arrow could cut him down. Or not.',
    where: 'a dead stem by the path to the Shroud',
    how: 'cut his line (he runs, and leaves a gift at the gate later) or shoot him',
    update(dt, t) {
      st.t += dt;
      if (st.state === 'hang' || st.state === 'dead') {
        // he swings on the line: a pendulum; alive he kicks and twists
        const alive = st.state === 'hang';
        if (alive) {
          st.kick -= dt;
          if (st.kick < 0) {
            st.kick = 1.5 + Math.random() * 2.5;
            st.vx += (Math.random() - 0.5) * 0.7;
            st.vz += (Math.random() - 0.5) * 0.7;
          }
        }
        st.vx += (-st.sx * 7 - st.vx * (alive ? 0.4 : 0.25)) * dt;
        st.vz += (-st.sz * 7 - st.vz * (alive ? 0.4 : 0.25)) * dt;
        st.sx += st.vx * dt;
        st.sz += st.vz * dt;
        pivot.rotation.set(st.sz, 0, -st.sx);
        P.root.rotation.y = alive ? Math.sin(t * 0.7) * 0.5 : Math.sin(t * 0.25) * 0.2;
        limbs(t, alive ? 0.4 + 0.6 * Math.max(0, Math.sin(t * 1.3)) : 0, 0);
        if (!alive) {
          P.head.rotation.x = 0.7;
          P.head.rotation.z = 0.3;
        }
        if (alive) {
          // where the targets are: the line's middle and his chest
          pivot.updateMatrixWorld(true);
          _v.set(0, -LINE * 0.45, 0);
          pivot.localToWorld(_v);
          thread.x = _v.x;
          thread.y = _v.y;
          thread.z = _v.z;
          _v.set(0, -LINE - 0.35, 0);
          pivot.localToWorld(_v);
          body.x = _v.x;
          body.y = _v.y;
          body.z = _v.z;
        }
      } else if (st.state === 'drop') {
        st.vy -= 18 * dt;
        st.y += st.vy * dt;
        const floor = K.standY(st.x, st.z) + 1.17;
        if (st.y <= floor) {
          st.y = floor;
          st.state = 'shed';
          st.t = 0;
          K.moment('sneak', 'land', P.root.position);
        }
        P.root.position.set(st.x, st.y, st.z);
        limbs(t, 1, 0);
      } else if (st.state === 'shed') {
        // he thrashes out of the wrap on his knees, then gets up
        const k = st.t;
        P.root.rotation.z = Math.sin(k * 14) * 0.15 * (1 - smoothstep(0.8, 1.3, k));
        limbs(k * 1.6, 1, 0);
        if (k > 1.0 && P.wrap.visible) {
          P.wrap.visible = false;
          shed.position.set(st.x, K.standY(st.x, st.z), st.z);
          shed.rotation.y = st.h;
          shed.visible = true;
          K.moment('sneak', 'shed', P.root.position);
        }
        if (k > 1.5) {
          st.state = 'run';
          st.t = 0;
        }
      } else if (st.state === 'run') {
        const sp = 4.2;
        st.x += Math.sin(st.h) * sp * dt;
        st.z += Math.cos(st.h) * sp * dt;
        st.y = K.standY(st.x, st.z) + 1.17 + Math.abs(Math.sin(st.t * 11)) * 0.06;
        P.root.position.set(st.x, st.y, st.z);
        P.root.rotation.set(0.25, st.h, 0);
        limbs(st.t, 0, 1);
        if (st.t > 4) {
          st.state = 'gone';
          P.root.visible = false;
        }
      }
      // the gift: once she has been away from the gate a while
      if (st.giftT >= 0) {
        st.giftT += dt;
        if (st.giftT > 60 && K.near(gate.x, gate.z) > 20) {
          st.giftT = -1;
          gift.visible = true;
          K.keep('sneak', 'gift');
        }
      }
    },
    trigger(o = {}) {
      if (st.state !== 'hang') reset();
      if (o.kill) kill({ dx: 0, dz: 1 });
      else cut(null);
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 22);
      K.cam({ x: gx, y: gy + 2.4, z: gz, ppu: o.ppu ?? 44 });
    },
    restore,
    reset,
    /** the gift at the gate now (tests and stills) */
    gift() {
      gift.visible = true;
      K.keep('sneak', 'gift');
      st.giftT = -1;
    },
    get state() {
      return st.state;
    },
  };
}

// ---- 5. the puffball ----------------------------------------------------------------------------------------------
export function puffballEgg(K) {
  const { world, scene } = K;
  const D = K.modules.dark;
  const Pb = D?.puffball;
  if (!Pb) return null;
  // (the leftovers) the auto aim takes it only from close: a long draw is not pulled off a foe onto it
  if (Pb.anchor && Pb.anchor.aimReach === undefined) Pb.anchor.aimReach = 14;
  const N = 220;
  const seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    seed[i * 4] = Math.random() * Math.PI * 2;
    seed[i * 4 + 1] = Math.sqrt(Math.random());
    seed[i * 4 + 2] = Math.random();
    seed[i * 4 + 3] = Math.random() * 10;
  }
  const glows = new Glows(scene, N + 420, 'eggs:puffball:spores');
  const st = { t: -1, x: 0, y: 0, z: 0, gy: 0 };
  const DUR = 60;
  const kinds = { web: 1, anchor: 1, thread: 1, rope: 1, sac: 1 };
  const curtains = D.curtains || [];
  K.on((type, d) => {
    if (type !== 'dark' || d.what !== 'burst') return;
    st.t = 0;
    st.x = d.x ?? Pb.anchor?.x ?? 0;
    st.y = d.y ?? Pb.anchor?.y ?? 0;
    st.z = d.z ?? Pb.anchor?.z ?? 0;
    st.gy = world.heightAt(st.x, st.z);
    K.moment('puffball', 'spores', st);
    K.found('puffball');
  });
  return {
    id: 'puffball',
    name: 'The puffball',
    hint: 'Burst the giant puffball by the Moon Ring and watch where the spores settle. They find every line.',
    where: 'the giant puffball by the Moon Ring',
    how: 'an arrow into it',
    update(dt, t) {
      if (st.t < 0) return;
      st.t += dt;
      const T = st.t;
      const k = smoothstep(0, 2, T) * (1 - smoothstep(DUR - 8, DUR, T));
      glows.begin();
      // the cloud: it billows out and drifts on the air for a minute
      const R = 4 + 24 * smoothstep(0, 30, T);
      for (let i = 0; i < N; i++) {
        const a = seed[i * 4] + T * 0.02 * (seed[i * 4 + 2] - 0.5), r = seed[i * 4 + 1] * R, h = seed[i * 4 + 2], ph = seed[i * 4 + 3];
        const x = st.x + Math.cos(a) * r + Math.sin(T * 0.3 + ph) * 0.6 + T * 0.05;
        const z = st.z + Math.sin(a) * r + Math.cos(T * 0.27 + ph) * 0.6;
        glows.add(x, st.gy + 0.3 + h * (1.5 + 3 * (1 - smoothstep(0, 20, T))), z, h > 0.8 ? 2 : 1, 0.45 * k * (0.5 + 0.5 * Math.sin(T * 2 + ph)), h > 0.5 ? SPORE : SPORE2, 3);
      }
      // the webs, threads, ropes and sacs, dusted: a pale dot on each that pulses, the lines between a curtain's anchors
      const ts = world.targets.list;
      const kk = k * (0.6 + 0.4 * Math.sin(T * 3));
      for (let i = 0; i < ts.length; i++) {
        const q = ts[i];
        if (q.enabled === false || q.cut === true || !kinds[q.kind]) continue;
        if (Math.abs(q.x - st.x) > 70 || Math.abs(q.z - st.z) > 70) continue;
        glows.add(q.x, q.y, q.z, 3, 1.1 * kk, SPORE2, 2);
      }
      for (let i = 0; i < curtains.length; i++) {
        const c = curtains[i];
        if (c.fallen || !c.anchors || c.anchors.length < 2) continue;
        const a = c.anchors[0], b = c.anchors[1];
        for (let j = 1; j < 14; j++) {
          const f = j / 14;
          glows.add(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f - Math.sin(f * Math.PI) * 0.3, a.z + (b.z - a.z) * f, 1, 0.9 * kk, SPORE, 3);
        }
      }
      glows.end();
      if (T > DUR) {
        st.t = -1;
        glows.begin();
        glows.end();
      }
    },
    trigger() {
      if (!Pb.isBurst) Pb.burst();
      else {
        st.t = 0;
        st.x = Pb.anchor?.x ?? 0;
        st.y = Pb.anchor?.y ?? 0;
        st.z = Pb.anchor?.z ?? 0;
        st.gy = world.heightAt(st.x, st.z);
        K.found('puffball');
      }
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 22);
      const a = Pb.anchor || { x: -3.6, y: 1, z: -11.5 };
      K.cam({ x: a.x - 3, y: a.y, z: a.z + 3, ppu: o.ppu ?? 30 });
    },
    reset() {
      st.t = -1;
      glows.begin();
      glows.end();
    },
    /** let the cloud run on to `s` seconds (stills) */
    at(s) {
      if (st.t >= 0) st.t = s;
    },
  };
}

// ---- 8. eight totems ------------------------------------------------------------------------------------------------
export function fiveTotems(K) {
  const D = K.modules.dark;
  if (!D?.banner) return null;
  // (the final round) all eight count: the five round the heart and the three out past it (the dell, Mossrock, the
  // east road). Only five counted before, and nothing told the other three apart
  const TOTEMS = ['totem.tower', 'totem.camp', 'totem.mere', 'totem.bridge', 'totem.ferns', 'totem.dell', 'totem.mossrock', 'totem.east'];
  // (the leftovers) the auto aim takes a totem only from close: a long draw is not pulled off a foe onto one
  for (const t of K.world.targets?.list || []) if (t.kind === 'totem' && t.aimReach === undefined) t.aimReach = 14;
  const down = new Set();
  const st = { t: -1 };
  K.on((type, d) => {
    if (type !== 'dark' || d.what !== 'knock' || !TOTEMS.includes(d.id)) return;
    down.add(d.id);
    K.moment('totems', 'knock', d, { down: down.size, of: TOTEMS.length });
    if (down.size === TOTEMS.length && st.t < 0 && !K.isFound('totems')) st.t = 0;
  });
  return {
    id: 'totems',
    name: 'Eight totems',
    hint: 'The Ashmaw raised eight skull totems, five round the wood and three out past it. Take every skull and their banner will not stand.',
    where: 'the tower, the camp, the mere, the bridge, the ferns, the dell, Mossrock, the east road',
    how: 'knock the skull off all eight',
    update(dt) {
      if (st.t < 0) return;
      st.t += dt;
      if (st.t > 1.4) {
        st.t = -1;
        if (!D.banner.fallen) D.banner.fall();
        K.moment('totems', 'banner', D.banner.pos || D.banner, {});
        K.found('totems');
      }
    },
    trigger() {
      for (const id of TOTEMS) down.add(id);
      st.t = 1.4;
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 22);
      const c = K.L.SITES?.anthill || { x: 32, z: 12 };
      K.cam({ x: c.x, y: 1.5, z: c.z, ppu: o.ppu ?? 34 });
    },
    reset() {
      down.clear();
      st.t = -1;
    },
    get down() {
      return down.size;
    },
  };
}

// ---- 9. the drowned crown -----------------------------------------------------------------------------------------
export function drownedCrown(K) {
  const { world, scene } = K;
  const X = -10.6, Z = 16.6, WY = -0.25;
  const glows = new Glows(scene, 64, 'eggs:crown:moon');
  const C = crownedSkull();
  C.group.scale.setScalar(1.6);
  C.group.visible = false;
  scene.add(C.group);
  const st = { t: -1, yaw: 0, yaw0: 0 };
  const DROP = { vx: 0, vy: 0, vz: 0, life: 0.9, size: 1, color: '#bcd0e4', glow: 0.5, shape: 3, gravity: 6, drag: 0 };
  const target = world.targets.add({
    id: 'eggs:crown', kind: 'moon', x: X, y: WY + 0.05, z: Z, r: 0.55, weight: 1.1, enabled: false, after: 'pass',
    onHit() {
      if (st.t >= 0) return 'pass';
      target.enabled = false;
      start();
      return 'pass';
    },
  });
  function start() {
    st.t = 0;
    const h = K.actor || K.elf;
    st.yaw = h ? Math.atan2(h.pos.x - X, h.pos.z - Z) : 0;
    st.yaw0 = st.yaw + 2.4;
    C.group.visible = true;
    K.moment('crown', 'rise', target);
    K.found('crown');
  }
  return {
    id: 'crown',
    name: 'The drowned crown',
    hint: 'Some nights the old moon lies on the Black Mere. At the turn of midnight, shoot it.',
    where: 'the Black Mere, where the moon lies on the water',
    how: 'an arrow into the moon on the water between 23:00 and 01:00',
    update(dt, t) {
      const witching = K.isWitching();
      target.enabled = witching && st.t < 0;
      glows.begin();
      // the moon on the water: a pale disc, a halo, a slow shimmer (brightest at midnight)
      if (K.isNight()) {
        const k = witching ? 1 : 0.45;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + t * 0.05;
          const r = 0.28 + 0.04 * Math.sin(t * 1.3 + i);
          glows.add(X + Math.cos(a) * r, WY + 0.02, Z + Math.sin(a) * r * 0.7, 2, 0.9 * k, MOON, 3);
        }
        glows.add(X, WY + 0.03, Z, 5, 1.4 * k, MOON, 3);
        glows.add(X, WY + 0.02, Z, 9, 0.35 * k, SILVER, 3);
      }
      if (st.t >= 0) {
        st.t += dt;
        const T = st.t;
        // up out of the water (0..3), turns to her (3..4.5), looks (to 7), down again (7..10)
        const up = smoothstep(0, 3, T) * (1 - smoothstep(7, 10, T));
        C.group.position.set(X, WY - 1.7 + up * 1.85, Z);
        const turn = smoothstep(2.6, 4.4, T);
        C.group.rotation.set(0.12 * (1 - up), st.yaw0 + (st.yaw - st.yaw0) * turn, 0.05 * Math.sin(T * 0.8));
        // water off it, rings on the water
        if (up > 0.2 && Math.random() < 0.6) {
          DROP.vx = (Math.random() - 0.5) * 0.4;
          DROP.vz = (Math.random() - 0.5) * 0.4;
          K.fx.spark(X + (Math.random() - 0.5) * 0.8, WY + up * 1.6, Z + (Math.random() - 0.5) * 0.8, DROP);
        }
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const r = 0.8 + ((T * 0.7 + (i % 2) * 0.5) % 1.6);
          glows.add(X + Math.cos(a) * r, WY + 0.02, Z + Math.sin(a) * r, 1, 0.5 * (1 - r / 2.4), WATER, 3);
        }
        if (T > 10.2) {
          st.t = -1;
          C.group.visible = false;
          K.moment('crown', 'sink', target);
        }
      }
      glows.end();
    },
    trigger() {
      if (st.t < 0) start();
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 23.8);
      K.cam({ x: X, y: 0.6, z: Z, ppu: o.ppu ?? 50 });
    },
    reset() {
      st.t = -1;
      C.group.visible = false;
    },
    at(s) {
      if (st.t >= 0) st.t = s;
    },
  };
}

export { clamp };
