import * as THREE from 'three';
import { Glows, lin, clamp, smoothstep, darkEggMats, inHours, DEG } from './eggs-kit.js';
import { bellFrame, ghostGeo } from './eggs-figures.js';

// Three of the thirteen eggs (the dark rework, Dec 7; docs/tinywood/eggs.md), all with the bow:
//   call       the old call: three arrows on the watch's alarm bell inside 6 s and every lit lantern answers
//   mark       the wardens' mark: a bullseye on the carved target and the dead wardens line the path and salute
//   longshot   the long shot: a lit arrow at full draw from the stump's top lights Mossrock's beacon
// Each returns { id, name, hint, where, how, update, trigger, stage, reset, restore }.

const PALE = lin('#dfe8f2');
const SILVER = lin('#b8c8da');
const WARM = lin('#ffd27a');
const GOLD = lin('#ffe9b0');

/** a bump 0..1..0 over [a, b] (smooth both ways) */
const bump = (x, a, b) => smoothstep(a, a + (b - a) * 0.3, x) * (1 - smoothstep(a + (b - a) * 0.6, b, x));

// ---- 1. the old call ----------------------------------------------------------------------------------------------
export function oldCall(K) {
  const { world, scene, L } = K;
  const S = L.STUMP;
  if (!S) return null;
  // on the stump's top, near the rim, the crossbar along the rim
  const a = 64 * DEG;
  const x = S.x + Math.cos(a) * 7.3, z = S.z + Math.sin(a) * 7.3;
  const y = K.standY(x, z, S.top + 2);
  const F = bellFrame(0.62, 1.5, 2.2);
  F.group.position.set(x, y, z);
  F.group.rotation.y = -a; // the crossbar runs along the rim (x axis local -> tangent)
  scene.add(F.group);
  world.colliders.push({ x, z, r: 0.35, kind: 'eggs', top: y + 2.4 });
  const mouth = new THREE.Vector3(x, y + F.mouthY + 0.32, z);
  // the swing about the crossbar: a damped pendulum; the clapper lags behind it
  const sw = { a: 0, v: 0, c: 0, cv: 0 };
  const hits = [0, 0, 0];
  let nHit = 0;
  // the wave: every lantern that shows, flared in the order of its distance from the bell
  const lan = K.modules.props?.lanterns?.list || [];
  const dist = new Float32Array(lan.length);
  for (let i = 0; i < lan.length; i++) dist[i] = Math.hypot(lan[i].bead[0] - x, lan[i].bead[2] - z);
  const base = new Float32Array(lan.length);
  const on = new Uint8Array(lan.length);
  const glows = new Glows(scene, Math.max(8, lan.length * 2 + 8), 'eggs:call:wave');
  const wave = { t: -1, far: 0 };
  const SPEED = 26;

  const target = world.targets.add({
    id: 'eggs:bell', kind: 'bell', x: mouth.x, y: mouth.y, z: mouth.z, r: 0.42, weight: 0.9,
    onHit(arrow) {
      ring(arrow);
      return 'bounce';
    },
  });

  function ring(arrow) {
    // the push along the arrow's way, across the crossbar
    const dx = arrow?.dx ?? 0, dz = arrow?.dz ?? 1;
    const across = -Math.sin(-a) * dx + Math.cos(-a) * dz;
    sw.v += (across >= 0 ? 1 : -1) * 2.6;
    sw.cv -= (across >= 0 ? 1 : -1) * 4;
    K.moment('call', 'ring', mouth, { n: nHit + 1 });
    world.emit('noise', { x, z, r: 14, what: 'bell', source: 'eggs' });
    hits[nHit % 3] = K.time;
    nHit++;
    if (nHit >= 3) {
      let first = Infinity;
      for (let i = 0; i < 3; i++) first = Math.min(first, hits[i]);
      if (K.time - first <= 6) start(); // (the final round: 4 s took three perfect snap draws, 3.8 s of it)
    }
  }
  function start() {
    if (wave.t >= 0) return;
    wave.t = 0;
    wave.far = 0;
    const night = K.isNight() || K.isDusk() || K.isDawn();
    for (let i = 0; i < lan.length; i++) {
      const l = lan[i];
      on[i] = l.lit && (l.beacon || l.state === true || night) ? 1 : 0;
      base[i] = l.lamp ? l.lamp.intensity : 0;
      if (on[i]) wave.far = Math.max(wave.far, dist[i]);
    }
    hits[0] = hits[1] = hits[2] = -99;
    K.moment('call', 'answer', mouth, { far: Math.round(wave.far) });
    K.found('call');
  }
  function endWave() {
    for (let i = 0; i < lan.length; i++) if (on[i] && lan[i].lamp) lan[i].lamp.intensity = base[i];
    wave.t = -1;
    glows.begin();
    glows.end();
  }

  return {
    id: 'call',
    name: 'The old call',
    hint: 'The watch still has its bell. Ring it like they used to, three times quick.',
    where: 'the watch, on the stump top',
    how: 'three arrows on the bell inside 6 s',
    target,
    update(dt) {
      // the bell: a pendulum about its crossbar
      sw.v += (-sw.a * 22 - sw.v * 1.6) * dt;
      sw.a += sw.v * dt;
      sw.cv += (-(sw.c - sw.a) * 30 - sw.cv * 3) * dt;
      sw.c += sw.cv * dt;
      F.swing.rotation.x = sw.a * 0.5;
      F.clapper.rotation.x = (sw.c - sw.a) * 0.6;
      if (wave.t < 0) return;
      wave.t += dt;
      const front = wave.t * SPEED;
      glows.begin();
      for (let i = 0; i < lan.length; i++) {
        if (!on[i]) continue;
        const k = bump(front - dist[i], 0, 9);
        if (k <= 0.002) {
          if (lan[i].lamp) lan[i].lamp.intensity = base[i];
          continue;
        }
        const b = lan[i].bead;
        glows.add(b[0], b[1] + 0.05, b[2], 3, 2.4 * k, WARM, 3);
        glows.add(b[0], b[1] + 0.25 + 0.4 * k, b[2], 2, 1.6 * k, GOLD, 2);
        if (lan[i].lamp) lan[i].lamp.intensity = base[i] * (1 + 2.2 * k);
      }
      glows.end();
      if (front > wave.far + 12) endWave();
    },
    trigger() {
      ring({ dx: 0, dz: 1 });
      start();
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 22);
      K.cam({ x, y: y + 1.2, z, ppu: o.ppu ?? 44 });
    },
    reset() {
      if (wave.t >= 0) endWave();
      nHit = 0;
    },
  };
}

// ---- 2. the wardens' mark -----------------------------------------------------------------------------------------
export function wardensMark(K) {
  const { world, scene, L } = K;
  const T = K.modules.dark?.target;
  if (!T) return null;
  const C = new THREE.Vector3(T.x, T.y, T.z);
  const N = new THREE.Vector3(...T.n).normalize();
  const U = new THREE.Vector3().crossVectors(N, new THREE.Vector3(0, 1, 0)).normalize();
  const V = new THREE.Vector3().crossVectors(U, N).normalize();

  // the ghosts: six wardens along the path from the ring towards the stump, both sides, facing the path
  const P = (L.PATHS || []).find((p) => p.name === 'ring-stump')?.pts || [[0.2, -0.6], [-4.6, -1], [-8, -4.2], [-8.75, -7.1], [-12.4, -8.6], [-15.8, -10.4], [-18.64, -12.15]];
  const spots = [];
  {
    // even spacing over the path from its 2nd point to its 6th
    const seg = [];
    let len = 0;
    for (let i = 1; i < Math.min(P.length - 1, 6); i++) {
      const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
      seg.push([P[i], P[i + 1], len, l]);
      len += l;
    }
    for (let k = 0; k < 6; k++) {
      const d = ((k + 0.5) / 6) * len;
      const s = seg.find((q) => d >= q[2] && d <= q[2] + q[3]) || seg[seg.length - 1];
      const f = (d - s[2]) / s[3];
      const px = s[0][0] + (s[1][0] - s[0][0]) * f, pz = s[0][1] + (s[1][1] - s[0][1]) * f;
      const tx = (s[1][0] - s[0][0]) / s[3], tz = (s[1][1] - s[0][1]) / s[3];
      const side = k % 2 ? 1 : -1;
      const gx = px - tz * side * 1.25, gz = pz + tx * side * 1.25;
      spots.push({ x: gx, z: gz, y: K.standY(gx, gz), yaw: Math.atan2(px - gx, pz - gz) });
    }
  }
  const M = darkEggMats();
  // the ghosts' own material: they fade in and out through it (a dither dissolve over every height)
  const ghostM = M.wraith;
  ghostM.uniforms.uFadeY.value.set(1e5 + 1, 1e5, -1e5, -1e5);
  const poses = ['stand', 'salute', 'loose'].map((p) => {
    const m = new THREE.InstancedMesh(ghostGeo(p), ghostM, 6);
    m.name = `eggs:mark:${p}`;
    m.frustumCulled = false;
    m.visible = false;
    const o = new THREE.Object3D();
    spots.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z);
      o.rotation.set(0, s.yaw, 0);
      o.scale.setScalar(1.2);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    scene.add(m);
    return m;
  });
  const glows = new Glows(scene, 48, 'eggs:mark:glow');
  const st = { t: -1 };
  const ST = { o: { vx: 0, vy: 0, vz: 0, life: 1.3, size: 1, color: '#e8f0f6', glow: 1.6, shape: 1, gravity: 0, drag: 0 } };

  /** how whole the ghosts are, 0..1: the dither dissolve over every height */
  function fade(k) {
    const u = ghostM.uniforms.uFadeY.value;
    if (k >= 0.999) u.set(-1e5, -1e5 - 1, -1e5, -1e5);
    else if (k <= 0.001) u.set(1e5 + 1, 1e5, -1e5, -1e5);
    else {
      // smoothstep(y1, y0, y) = k for every y near the ground: a band so wide the height does not matter
      const t = 0.5 - Math.sin(Math.asin(1 - 2 * k) / 3);
      u.set(-1e4 + 1e4 / t, -1e4, -1e5, -1e5);
    }
  }
  function show(pose) {
    for (let i = 0; i < 3; i++) poses[i].visible = i === pose;
  }

  // she looses at the mark: where the arrow lands on its face depends on the draw. A full draw is a bullseye. The bow
  // does it (hero-elf-bow.js per-target rules): it aims where aimAt says and hits where the arrow crosses the face, so
  // the ring is read from where it struck.
  const A = T.anchor;
  if (A) {
    A.face = N.toArray();
    A.aimAt = (pw, lit, out) => {
      let d;
      if (pw >= 0.97) d = Math.random() * 0.12 * T.r;
      else d = clamp((1 - pw) * 1.5, 0.22, 0.96) * T.r * (0.75 + 0.25 * Math.random());
      const ang = Math.random() * Math.PI * 2;
      return out.copy(C).addScaledVector(U, Math.cos(ang) * d).addScaledVector(V, Math.sin(ang) * d).addScaledVector(N, 0.03);
    };
  }
  K.onHit((d) => {
    if (d.id !== 'mark') return;
    const ring = Math.min(4, Math.floor((Math.hypot(d.x - C.x, d.y - C.y, d.z - C.z) / T.r) * 5));
    if (ring === 0) start();
  });

  function start() {
    if (st.t >= 0) return;
    st.t = 0;
    K.moment('mark', 'bullseye', C);
    K.found('mark');
  }
  return {
    id: 'mark',
    name: "The wardens' mark",
    hint: 'High on the stump, the old wardens cut a mark in the bark. They only ever cheered a full draw.',
    where: 'the stump bark above the ring path',
    how: 'a bullseye (full draw) on the carved target',
    update(dt) {
      if (st.t < 0) return;
      st.t += dt;
      const t = st.t;
      // in (0..1.5) standing, the salute (2..4.5), drawn up at the sky (4.8..), the volley (5.4), gone by 8
      const pose = t < 2 ? 0 : t < 4.6 ? 1 : 2;
      show(pose);
      fade(0.82 * smoothstep(0, 1.5, t) * (1 - smoothstep(6.4, 8, t)));
      glows.begin();
      for (let i = 0; i < spots.length; i++) {
        const s = spots[i];
        const k = smoothstep(0, 1.5, t) * (1 - smoothstep(6, 8, t));
        glows.add(s.x, s.y + 0.05, s.z, 4, 0.5 * k, SILVER, 3);
        glows.add(s.x, s.y + 1.75, s.z, 1, 0.35 * k * (0.7 + 0.3 * Math.sin(t * 3 + i)), PALE, 2);
      }
      glows.end();
      if (t >= 5.4 && t - dt < 5.4) {
        for (let i = 0; i < spots.length; i++) {
          const s = spots[i];
          const f = 0.5 * Math.sin(s.yaw) * 0.2;
          for (let k = 0; k < 3; k++) {
            ST.o.vx = Math.sin(s.yaw) * 2 + f + (k - 1) * 0.4;
            ST.o.vz = Math.cos(s.yaw) * 2 + (k - 1) * 0.3;
            ST.o.vy = 15 + k;
            K.fx.spark(s.x + Math.sin(s.yaw) * 0.3, s.y + 2.1, s.z + Math.cos(s.yaw) * 0.3, ST.o);
          }
        }
        K.moment('mark', 'volley', C);
      }
      if (t > 8.2) {
        st.t = -1;
        show(-1);
        fade(0);
        glows.begin();
        glows.end();
      }
    },
    trigger() {
      st.t = -1;
      start();
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 22);
      const s = spots[2];
      K.cam({ x: s.x, y: s.y + 1, z: s.z, ppu: o.ppu ?? 40 });
    },
    reset() {
      st.t = -1;
      show(-1);
      fade(0);
    },
  };
}

// ---- 3. the long shot ---------------------------------------------------------------------------------------------
export function longShot(K) {
  const { world, scene, L, rig } = K;
  const S = L.STUMP;
  const B = K.modules.mossrock?.beacon;
  if (!S || !B) return null;
  const glows = new Glows(scene, 16, 'eggs:longshot:glint');
  const fly = { a: null, born: -1, t: -1, hold: -1, ppu: 0, took: false };
  const BP = new THREE.Vector3(B.x, B.y, B.z);

  const onTop = (h) => h && h.pos.y >= S.top - 0.5 && Math.hypot(h.pos.x - S.x, h.pos.z - S.z) < (S.r ?? 8.5) + 0.4;
  const bearing = (h) => Math.atan2(B.x - h.pos.x, B.z - h.pos.z);

  // the bow takes the shot itself (hero-elf-bow.js per-target rules): from the watch's top, lit and at full draw, the
  // aim reaches the far beacon and the arrow flies the whole way. The egg only rides it with the camera.
  if (B.anchor) {
    B.anchor.reach = 120;
    B.anchor.farWeight = 0.02;
    B.anchor.reachIf = (from) => from.lit && from.power >= 0.97 && onTop(K.elf);
  }
  K.onLoose((a) => {
    const h = K.elf;
    if (!h || B.lit || !a.lit || a.target !== B.anchor || !onTop(h)) return;
    fly.a = a;
    fly.born = a.born;
    fly.t = 0;
    fly.hold = -1;
    const c = K.controls;
    fly.took = !!c && !c.camHold;
    if (fly.took) {
      c.camHold = true;
      fly.ppu = rig.goal.ppu;
    }
    K.moment('longshot', 'loose', h.pos);
    return true;
  });
  K.on((type, d) => {
    if (type !== 'beacon' || d.source !== 'mossrock' || !d.on) return;
    if (fly.t >= 0) {
      fly.hold = 0;
      K.moment('longshot', 'lit', BP);
      K.found('longshot');
    }
  });
  function letGo() {
    if (fly.took) {
      const c = K.controls;
      if (c) c.camHold = false;
      rig.goal.ppu = fly.ppu || rig.goal.ppu;
      c?.recentre?.();
    }
    fly.t = -1;
    fly.hold = -1;
    fly.a = null;
    fly.took = false;
  }
  return {
    id: 'longshot',
    name: 'The long shot',
    hint: 'From the top of the watch you can just see the far beacon on Mossrock. It wants fire and a full draw.',
    where: 'the stump top, facing Mossrock',
    how: 'a lit arrow at full draw from the stump top',
    update(dt) {
      // a glint on the far beacon while she stands up there with fire on the string
      const h = K.elf;
      glows.begin();
      if (!B.lit && h && K.playing && onTop(h) && h.shot?.lit && (K.isNight() || K.isDusk())) {
        const k = 0.6 + 0.4 * Math.sin(K.time * 5);
        glows.add(B.x, B.y + 0.2, B.z, 4, 1.6 * k, PALE, 2);
        glows.add(B.x, B.y + 0.2, B.z, 7, 0.4 * k, SILVER, 3);
      }
      glows.end();
      if (fly.t < 0) return;
      fly.t += dt;
      const a = fly.a;
      if (fly.took) {
        // the camera rides the arrow out across the gap, then holds on the beacon
        const g = rig.goal.target;
        const p = fly.hold >= 0 || !a || a.born !== fly.born || a.state !== 'fly' ? BP : a.pos;
        g.x += (p.x - g.x) * Math.min(1, dt * 6);
        g.y += (p.y - g.y) * Math.min(1, dt * 6);
        g.z += (p.z - g.z) * Math.min(1, dt * 6);
        rig.goal.ppu += (7 - rig.goal.ppu) * Math.min(1, dt * 2);
      }
      if (fly.hold >= 0) {
        fly.hold += dt;
        if (fly.hold > 2.6) letGo();
      } else if (!a || a.born !== fly.born || a.state !== 'fly') {
        // it missed (or struck something on the way): a moment on the miss, then back to her
        if (fly.t > 0.6) fly.hold = 1.2;
      } else if (fly.t > 6) letGo();
    },
    trigger() {
      B.light?.(true, 'eggs');
      K.found('longshot');
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 22);
      K.cam({ x: B.x, y: B.y, z: B.z, ppu: o.ppu ?? 30 });
    },
    reset() {
      if (fly.t >= 0) letGo();
    },
  };
}

export { inHours };
