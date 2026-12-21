import { THREE, npcPlainMat, addTalk, TAU, clamp, lerp, smooth, sstep, angDiff, turnTo, headingTo, wob, lin } from './npcs-kit.js';
import { PartSet, RigDef, Pose, prim } from '../homestead/life-kit.js';
import { Rng } from '../../engine/noise.js';
import { nearestOnPolyline } from './layout.js';

// The ant crew (DESIGN.md section 5): ten glossy red-brown ants and their foreman (bigger, with a twig he points and
// waves like a baton), on a trail between the anthill and the hamlet's market. Each carries a seed or a crumb home
// and comes back empty for another; when two meet they stop and touch antennae. Night or rain, everyone goes in; at
// first light they come out again. For the finale they carry the acorn-cup basket up the stump's root ramp and
// fungus stair to the top: ants.march(path, obj).
//
// Ants are small (about 0.65 m, the foreman 0.85): instanced rigid parts (the island's life kit: RigDef, Pose,
// PartSet, read only), two draw calls (the ants; what they carry and the twig), no shadow-map shadows (they are under
// the engine's depth bias), soft pools under each instead.
//
// api: who ('ants'), pos (the foreman), ants (their states), foreman, gesture(name), lookAt(p), talkTo(hero),
// march(path, obj?, o?) -> Promise (path: [[x, z] | [x, z, y], ...]; obj: an Object3D carried over the crew and set
// down at the end, then let go: the march never moves it again), setDown() (the load down now, let go),
// stumpPath() (the market to the stump's top by the trail, the root ramp and the fungus stair), home(), pose(name)

const N = 10;
const V = 0.95; // m/s on the trail
const V_MARCH = 0.62;
const LANE = 0.32;

// ---- the ant rig (bind: facing +z, feet at y 0)
function antDef(sets) {
  const D = new RigDef();
  D.bone('root', null, [0, 0.2, 0]);
  D.bone('head', 'root', [0, 0.21, 0.16]);
  D.bone('gaster', 'root', [0, 0.2, -0.08]);
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    D.bone('ant' + s, 'head', [k * 0.035, 0.27, 0.26]);
    D.bone('ant2' + s, 'ant' + s, [k * 0.05, 0.38, 0.3]);
    D.bone('mand' + s, 'head', [k * 0.03, 0.17, 0.3]);
  }
  const body = sets.body, dark = { set: sets.body.set, blend: 1 };
  // head, eyes, mandibles
  D.part('head', body, [0, 0.21, 0.23], [0.088, 0.078, 0.09]);
  for (const k of [1, -1]) D.part('head', dark, [k * 0.072, 0.235, 0.245], [0.024, 0.03, 0.03], [0, 0, 0], null, -0.1);
  for (const [s, k] of [['L', 1], ['R', -1]]) D.part('mand' + s, dark, [k * 0.035, 0.165, 0.32], [0.022, 0.018, 0.045], [0, k * -0.4, 0], null, 0.05);
  // the elbowed antennae: the scape up and out, the funiculus forward
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    seg(D, 'ant' + s, dark, [k * 0.035, 0.27, 0.26], [k * 0.05, 0.38, 0.3], 0.014);
    seg(D, 'ant2' + s, dark, [k * 0.05, 0.38, 0.3], [k * 0.08, 0.36, 0.46], 0.016);
    D.part('ant2' + s, dark, [k * 0.08, 0.355, 0.465], [0.022, 0.022, 0.026]);
  }
  // the thorax, the waist node, the gaster
  D.part('root', body, [0, 0.21, 0.06], [0.058, 0.062, 0.1], [-0.25, 0, 0]);
  D.part('root', body, [0, 0.2, -0.05], [0.034, 0.048, 0.03]);
  D.part('gaster', body, [0, 0.22, -0.19], [0.1, 0.092, 0.13], [0.2, 0, 0], null, 0.03);
  // six legs: femur up and out to the knee, tibia down and out to the foot
  const legs = [];
  const Z = [0.11, 0.06, 0.0], A = [0.55, 1.5, 2.45];
  for (let i = 0; i < 3; i++)
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      const hip = [k * 0.045, 0.18, Z[i]];
      const dx = Math.sin(A[i]) * k, dz = Math.cos(A[i]);
      const knee = [hip[0] + dx * 0.14, 0.27, hip[2] + dz * 0.14];
      const foot = [hip[0] + dx * 0.29, 0.0, hip[2] + dz * 0.29];
      D.bone(`leg${i}${s}`, 'root', hip);
      D.bone(`shin${i}${s}`, `leg${i}${s}`, knee);
      seg(D, `leg${i}${s}`, dark, hip, knee, 0.018);
      seg(D, `shin${i}${s}`, dark, knee, foot, 0.015);
      legs.push({ i, s, k });
    }
  D.legs = legs;
  return D;
}
/** a thin ellipsoid along a segment a -> b on bone, radius r */
const _A = new THREE.Vector3(), _Bv = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
function seg(D, bone, ref, a, b, r) {
  _A.set(...a);
  _Bv.set(...b);
  const len = _A.distanceTo(_Bv);
  const dir = _Bv.clone().sub(_A).normalize();
  _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  _e.setFromQuaternion(_q, 'YXZ');
  D.part(bone, ref, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [r, len / 2, r], [_e.x, _e.y, _e.z]);
}

export function buildAnts(K) {
  const { world, L, cond } = K;
  const S = L.SITES;
  const scene = K.scene;
  const matAnt = npcPlainMat('ant', 'antLeg', { grain: 0.1, speckle: 0.35, sunK: 0.62, skyK: 0.24, wrap: 0.1, lift: 0.06, outline: 0.82 });
  const matItem = npcPlainMat('seed', 'twig', { grain: 0.2, speckle: 0.5, sunK: 0.55, wrap: 0.2, lift: 0.04, outline: 0.8 });
  const antSet = new PartSet(scene, prim('ell'), matAnt, 32 * (N + 1) + 8, { shadow: false, name: 'npc-ants', color: true });
  const itemSet = new PartSet(scene, prim('ell'), matItem, 64, { shadow: false, name: 'npc-ants-items', color: true });
  antSet.mesh.userData.npcs = itemSet.mesh.userData.npcs = true;
  const D = antDef({ body: { set: antSet, blend: 0 } });
  const rng = new Rng(8080);

  // ---- the trail: the anthill's top down its west side to the market's east side
  const AH = S.anthill;
  // (the plan's 'hamlet-anthill' trail when it has one, from its anthill end, up to the hill's top)
  const planTrail = L.PATHS.find((q) => q.name === 'hamlet-anthill');
  const trailPts = planTrail
    ? [[AH.x - 0.3, AH.z + 0.05], [AH.x - 2.0, AH.z - 0.05], ...planTrail.pts.slice().reverse().map((q) => [q[0], q[1]])]
    : [[AH.x - 0.2, AH.z + 0.1], [AH.x - 2.2, AH.z + 0.5], [AH.x - 4.4, AH.z + 1.0], [31.0, 13.6], [27.6, 13.1], [24.6, 13.7], [23.2, 14.5]];
  const track = [];
  {
    let s = 0;
    for (let i = 0; i < trailPts.length; i++) {
      if (i) s += Math.hypot(trailPts[i][0] - trailPts[i - 1][0], trailPts[i][1] - trailPts[i - 1][1]);
      track.push({ x: trailPts[i][0], z: trailPts[i][1], s });
    }
  }
  const TLEN = track[track.length - 1].s;
  function trailAt(s, lane, out) {
    s = clamp(s, 0, TLEN);
    let i = 1;
    while (i < track.length - 1 && track[i].s < s) i++;
    const a = track[i - 1], b = track[i];
    const t = (s - a.s) / (b.s - a.s || 1);
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    // the lane: to the right of the way towards the market
    out.x = lerp(a.x, b.x, t) + (-dz / l) * lane;
    out.z = lerp(a.z, b.z, t) + (dx / l) * lane;
    out.h = headingTo(dx, dz);
    return out;
  }
  // (on the trail the plan's ground is enough and cheap; the march's stair and stump top need the walking surfaces)
  const groundY = (x, z, from) => (from !== undefined && world.standHeight ? world.standHeight(x, z, from) : L.height(x, z));

  // ---- the crew
  const ants = [];
  for (let i = 0; i < N; i++) {
    const dir = i % 2 ? 1 : -1; // +1 towards the market (empty), -1 home to the anthill (carrying)
    ants.push({
      i, P: new Pose(D), dir, s: (i / N) * TLEN + rng.float(-0.4, 0.4),
      x: 0, y: 0, z: 0, h: 0, pitch: 0, phase: rng.float(0, 1), move: 0, sp: V * rng.float(0.88, 1.12),
      carry: dir < 0 ? (rng.chance(0.5) ? 'seed' : 'crumb') : null,
      pause: 0, greet: null, greetCool: 0, out: 1, // out: 1 on the trail, 0 inside the anthill
      look: 0, ant: 0, seed: rng.float(0, 100), slot: null, pool: null,
    });
  }
  const foreman = { i: N, P: new Pose(D), x: 0, y: 0, z: 0, h: 0, pitch: 0, phase: 0, move: 0, act: null, look: 0, out: 1, seed: 7, foreman: true };
  // the foreman keeps the market end of the trail, a little off it
  const fmHome = (() => {
    const p = trailAt(TLEN - 1.4, 0, {});
    return { x: p.x + 0.9, z: p.z + 1.1 };
  })();
  foreman.x = fmHome.x;
  foreman.z = fmHome.z;
  foreman.y = groundY(foreman.x, foreman.z);
  foreman.h = Math.PI / 4;
  const pools = [];
  for (let i = 0; i <= N; i++) pools.push(K.ground.add({ x: 0, z: 0, rx: 0.22, rz: 0.3, strength: 0, lean: 0.05, solid: 0.4 }));
  const _p = {}, _v = new THREE.Vector3();

  const st = { mode: 'trail', time: 0, home: 1, march: null, talk: null, lookAt: null, held: null };
  const _m4 = new THREE.Matrix4(), _q4 = new THREE.Quaternion(), _s4 = new THREE.Vector3(), _p4 = new THREE.Vector3(), _e4 = new THREE.Euler();

  // ---- the routine
  function trailUpdate(dt) {
    const away = cond.night || cond.rain > 0.4;
    st.home += ((away ? 0 : 1) - st.home) * Math.min(1, dt * 0.2);
    for (const a of ants) {
      a.greetCool = Math.max(0, a.greetCool - dt);
      if (a.greet) {
        a.greet.t += dt;
        a.move *= 1 - Math.min(1, dt * 8);
        if (a.greet.t > a.greet.dur) a.greet = null;
        continue;
      }
      if (a.pause > 0) {
        a.pause -= dt;
        a.move *= 1 - Math.min(1, dt * 8);
        continue;
      }
      // night and rain: everyone home (they walk to the anthill and in), out again with the light
      let dir = a.dir;
      if (away) dir = -1;
      a.s += dir * a.sp * dt;
      a.move = Math.min(1, a.move + dt * 4);
      a.phase += (a.sp * dt) / 0.34;
      if (a.s <= 0) {
        a.s = 0;
        if (away) {
          a.out = Math.max(0, a.out - dt * 1.5);
        } else {
          a.out = 1;
          a.dir = 1;
          a.carry = null;
          a.pause = rng.float(0.6, 1.8);
        }
      } else if (!away) a.out = Math.min(1, a.out + dt * 1.5);
      if (a.s >= TLEN) {
        a.s = TLEN;
        a.dir = -1;
        a.carry = rng.chance(0.55) ? 'seed' : 'crumb';
        a.pause = rng.float(1.2, 2.6);
      }
    }
    // antennae touching: two ants on opposite ways meeting
    for (let i = 0; i < ants.length; i++)
      for (let j = i + 1; j < ants.length; j++) {
        const a = ants[i], b = ants[j];
        if (a.dir === b.dir || a.greet || b.greet || a.greetCool > 0 || b.greetCool > 0 || a.pause > 0 || b.pause > 0) continue;
        if (Math.abs(a.s - b.s) < 0.45 && a.out > 0.9 && b.out > 0.9 && !cond.night) {
          const dur = rng.float(0.9, 1.5);
          a.greet = { t: 0, dur, other: b };
          b.greet = { t: 0, dur, other: a };
          a.greetCool = b.greetCool = rng.float(8, 14);
        }
      }
    for (const a of ants) {
      const lane = a.dir > 0 ? LANE : -LANE;
      trailAt(a.s, lane + 0.06 * Math.sin(a.seed + a.s * 1.3), _p);
      a.x = _p.x;
      a.z = _p.z;
      const want = a.dir > 0 ? _p.h : _p.h + Math.PI;
      a.h = turnTo(a.h || want, want, dt * 6);
      if (a.greet) {
        const o = a.greet.other;
        a.h = turnTo(a.h, headingTo(o.x - a.x, o.z - a.z), dt * 5);
      }
      a.y = groundY(a.x, a.z);
      slopePitch(a);
    }
    // the foreman: paces a little by his spot, watches the crew, waves the twig now and then
    const f = foreman;
    f.out = st.home;
    if (!st.talk && !f.act && rng.chance(dt * 0.1)) f.act = { name: rng.chance(0.5) ? 'wave' : 'point', t: 0, dur: 2.0 };
    const goal = st.talk ? null : fmHome;
    if (goal) {
      const d = Math.hypot(goal.x - f.x, goal.z - f.z);
      if (d > 0.2) {
        f.h = turnTo(f.h, headingTo(goal.x - f.x, goal.z - f.z), dt * 4);
        f.x += Math.sin(f.h) * Math.min(d, V * 0.8 * dt);
        f.z += Math.cos(f.h) * Math.min(d, V * 0.8 * dt);
        f.move = 1;
        f.phase += dt * 2.5;
      } else {
        f.move *= 0.9;
        // face down the trail towards the anthill, keeping an eye on the crew
        const t0 = trailAt(TLEN * 0.5, 0, _p);
        f.h = turnTo(f.h, headingTo(t0.x - f.x, t0.z - f.z) + 0.6 * wob(st.time * 0.2, 4), dt * 1.5);
      }
    }
    f.y = groundY(f.x, f.z);
  }
  function slopePitch(a) {
    const fx = Math.sin(a.h) * 0.3, fz = Math.cos(a.h) * 0.3;
    const y1 = groundY(a.x + fx, a.z + fz, a.y), y0 = groundY(a.x - fx, a.z - fz, a.y);
    a.pitch = clamp(-Math.atan2(y1 - y0, 0.6), -0.7, 0.7);
  }

  // ---- the march (the finale): carriers under the object, the rest round them, the foreman ahead
  const SLOTS = [
    [-0.42, 0.45], [0.42, 0.45], [-0.48, 0], [0.48, 0], [-0.42, -0.45], [0.42, -0.45], // the carriers
    [0, 1.5], [-0.75, 1.1], [0.75, -1.1], [0, -1.5], // the escort
  ];
  function march(path, obj = null, o = {}) {
    return new Promise((resolve) => {
      const pts = path.map((p) => (Array.isArray(p) ? { x: p[0], z: p[1], y: p[2] } : { x: p.x, z: p.z, y: p.y }));
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
      st.mode = 'march';
      st.march = { pts, cum, len: cum[cum.length - 1], s: 0, phase: 'gather', t: 0, obj, carryY: o.carryY ?? 0.42, resolve, v: o.speed ?? V_MARCH };
      for (const a of ants) {
        a.greet = null;
        a.pause = 0;
        a.carry = null;
        a.out = 1;
      }
      if (obj) {
        if (!obj.parent) scene.add(obj);
        frameAt(0, _p);
        obj.position.set(_p.x, _p.y + st.march.carryY, _p.z);
      }
    });
  }
  /** the march's centre at arc length s: x, z, y (the path's own height, else the walking surface), h */
  function frameAt(s, out) {
    const m = st.march;
    const pts = m.pts, cum = m.cum;
    s = clamp(s, 0, m.len);
    let i = 1;
    while (i < pts.length - 1 && cum[i] < s) i++;
    const a = pts[i - 1], b = pts[i];
    const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    out.x = lerp(a.x, b.x, t);
    out.z = lerp(a.z, b.z, t);
    out.y = a.y !== undefined && b.y !== undefined ? lerp(a.y, b.y, t) : groundY(out.x, out.z);
    out.h = headingTo(b.x - a.x, b.z - a.z);
    return out;
  }
  function slotWorld(k, f, out) {
    const [lx, lz] = SLOTS[k];
    const c = Math.cos(f.h), s = Math.sin(f.h);
    out.x = f.x + lx * c + lz * s;
    out.z = f.z - lx * s + lz * c;
    return out;
  }
  const _f = {}, _w = {};
  function marchUpdate(dt) {
    const m = st.march;
    m.t += dt;
    frameAt(m.s, _f);
    let allThere = true;
    for (const a of ants) {
      slotWorld(a.i, _f, _w);
      const ty = groundY(_w.x, _w.z, _f.y + 0.5);
      if (m.phase === 'gather') {
        const d = Math.hypot(_w.x - a.x, _w.z - a.z);
        if (d > 0.08) {
          allThere = false;
          a.h = turnTo(a.h, headingTo(_w.x - a.x, _w.z - a.z), dt * 6);
          const v = Math.min(d, V * 1.2 * dt);
          a.x += Math.sin(a.h) * v;
          a.z += Math.cos(a.h) * v;
          a.move = 1;
          a.phase += v / 0.34;
        } else {
          a.h = turnTo(a.h, _f.h, dt * 5);
          a.move *= 0.85;
        }
        a.y = groundY(a.x, a.z, a.y + 0.5);
      } else {
        a.x = _w.x;
        a.z = _w.z;
        a.y = ty;
        a.h = turnTo(a.h, _f.h, dt * 6);
        a.move = m.phase === 'carry' ? 1 : a.move * 0.9;
        if (m.phase === 'carry') a.phase += (m.v * dt) / 0.3;
      }
      a.out = 1;
      slopePitch(a);
    }
    // the foreman leads, twig up
    const f = foreman;
    const lead = {};
    frameAt(Math.min(m.len, m.s + 2.4), lead);
    if (m.phase === 'gather') {
      const d = Math.hypot(lead.x - f.x, lead.z - f.z);
      if (d > 0.1) {
        f.h = turnTo(f.h, headingTo(lead.x - f.x, lead.z - f.z), dt * 5);
        const v = Math.min(d, V * dt);
        f.x += Math.sin(f.h) * v;
        f.z += Math.cos(f.h) * v;
        f.move = 1;
        f.phase += v / 0.42;
        allThere = false;
      } else f.move *= 0.85;
    } else {
      f.x = lead.x;
      f.z = lead.z;
      f.h = turnTo(f.h, lead.h, dt * 5);
      f.move = m.phase === 'carry' ? 1 : f.move * 0.9;
      if (m.phase === 'carry') f.phase += (m.v * dt) / 0.4;
    }
    f.y = groundY(f.x, f.z, (lead.y ?? f.y) + 0.5);
    f.out = 1;
    if (!f.act && m.phase === 'carry' && rng.chance(dt * 0.25)) f.act = { name: 'wave', t: 0, dur: 1.6 };
    if (m.phase === 'gather' && allThere && m.t > 0.5) {
      m.phase = 'lift';
      m.t = 0;
    } else if (m.phase === 'lift' && m.t > 1.2) {
      m.phase = 'carry';
      m.t = 0;
    } else if (m.phase === 'carry') {
      m.s += m.v * dt;
      if (m.s >= m.len) {
        m.s = m.len;
        m.phase = 'down';
        m.t = 0;
      }
    } else if (m.phase === 'down' && m.t > 1.2) {
      m.phase = 'done';
      K.emit('ants', { what: 'arrived', x: _f.x, y: _f.y, z: _f.z });
      m.resolve?.();
      m.resolve = null;
    }
    if (m.obj) {
      frameAt(m.s, _f);
      const lift = m.phase === 'gather' ? 0 : m.phase === 'lift' ? sstep(0, 1.2, m.t) : m.phase === 'carry' ? 1 : m.phase === 'down' ? 1 - sstep(0, 1.2, m.t) : 0;
      const base = groundY(_f.x, _f.z, _f.y + 0.5);
      m.obj.position.set(_f.x, base + lift * m.carryY + (m.phase === 'carry' ? 0.02 * Math.sin(st.time * 9) : 0), _f.z);
      m.obj.rotation.y = _f.h;
      m.obj.updateMatrixWorld(true);
      // set down for good: the march lets go of it (whoever owns it moves it from here)
      if (m.phase === 'done') m.obj = null;
    }
  }

  function update(dt) {
    st.time += dt;
    if (st.held) return;
    const f = foreman;
    if (f.act) {
      f.act.t += dt;
      if (f.act.t >= f.act.dur) f.act = null;
    }
    if (st.talk) {
      st.talk.t += dt;
      const hp = st.talk.hero?.pos;
      if (hp) f.h = turnTo(f.h, headingTo(hp.x - f.x, hp.z - f.z), dt * 4);
      if (st.talk.t > 12 || !hp || Math.hypot(hp.x - f.x, hp.z - f.z) > 9) st.talk = null;
    }
    if (st.mode === 'march') marchUpdate(dt);
    else {
      // off the view the trail steps a quarter as often
      st.acc = (st.acc || 0) + dt;
      const near = K.inView((trailPts[0][0] + trailPts[trailPts.length - 1][0]) / 2, (trailPts[0][1] + trailPts[trailPts.length - 1][1]) / 2, 16);
      if (near || st.acc > 0.066) {
        trailUpdate(st.acc);
        st.acc = 0;
      }
    }
  }

  // ---- drawing: each ant's parts into the two sets
  const _itm = new THREE.Matrix4(), _r = new THREE.Matrix4();
  function poseAnt(a, scale = 1) {
    const P = a.P;
    P.reset();
    const t = st.time;
    const b = (n) => D.names[n];
    // the tripod gait: legs 0L, 1R, 2L together, then the others
    for (const L of D.legs) {
      const tri = (L.i + (L.k > 0 ? 0 : 1)) % 2;
      const ph = a.phase * TAU + tri * Math.PI;
      const sw = Math.sin(ph) * a.move;
      const lift = Math.max(0, Math.cos(ph)) * a.move;
      P.ry[b(`leg${L.i}${L.s}`)] = 0.38 * sw * L.k;
      P.rz[b(`leg${L.i}${L.s}`)] = -0.25 * lift * L.k;
      P.rx[b(`shin${L.i}${L.s}`)] = 0.1 * lift;
    }
    // antennae: sweeping as they walk; tapping when they greet; the head turned to the other
    const g = a.greet;
    const tap = g ? Math.sin(g.t * 16) : 0;
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      P.rx[b('ant' + s)] = -0.15 + 0.25 * Math.sin(t * 5 + a.seed + k) * (g ? 0.2 : 1) + (g ? 0.25 * tap : 0);
      P.ry[b('ant' + s)] = 0.2 * Math.sin(t * 3.1 + a.seed * 2 + k * 1.3) * k;
      P.rx[b('ant2' + s)] = (g ? -0.35 + 0.35 * tap : 0.15 * Math.sin(t * 4.3 + k));
      P.ry[b('mand' + s)] = a.carry ? 0 : 0.15 * Math.sin(t * 3 + a.seed) * k;
    }
    P.rx[b('head')] = a.carry ? -0.25 : g ? 0.12 : 0.05 * Math.sin(t * 2 + a.seed);
    P.rx[b('gaster')] = 0.06 * Math.sin(a.phase * TAU * 2) * a.move;
    // the march: carriers hold their heads up under the load
    if (st.mode === 'march' && a.i < 6) P.rx[b('head')] = -0.35;
    const out = a.out;
    P.setRoot(a.x, a.y + (1 - out) * -0.4, a.z, a.h, a.pitch, 0, scale * (0.25 + 0.75 * out));
    P.emit(a.foreman ? 0.04 : 0);
    // what it carries: held up in its mandibles
    if (a.carry && out > 0.3) {
      const hm = P.mats[b('head')];
      _itm.copy(hm);
      if (a.carry === 'seed') {
        _r.compose(_p4.set(0, 0.27, 0.42), _q4.setFromEuler(_e4.set(0.5, 0.3, 0, 'YXZ')), _s4.set(0.07, 0.055, 0.12));
        itemSet.push(_itm.multiply(_r), 0.02 * Math.sin(a.seed), 0);
      } else {
        _r.compose(_p4.set(0, 0.28, 0.4), _q4.setFromEuler(_e4.set(0.3, a.seed, 0.4, 'YXZ')), _s4.set(0.09, 0.07, 0.085));
        itemSet.push(_itm.multiply(_r), 0.18, 0);
      }
    }
  }
  function draw() {
    antSet.begin();
    itemSet.begin();
    const c = ants[0];
    const vis = K.inView((track[0].x + track[track.length - 1].x) / 2, (track[0].z + track[track.length - 1].z) / 2, 14) || st.mode === 'march';
    if (vis) {
      for (const a of ants) if (a.out > 0.02 && K.inView(a.x, a.z, 3)) poseAnt(a, 1);
      const f = foreman;
      if (f.out > 0.02 && K.inView(f.x, f.z, 3)) {
        const P = f.P;
        // the foreman: bigger, walks upright-ish, his twig in his mandibles (raised when he waves or points)
        f.carry = null;
        poseAnt(f, 1.32);
        const hm = P.mats[D.names.head];
        const a = f.act;
        let raise = 0.2, swing = 0;
        if (a) {
          const w = sstep(0, 0.3, a.t) * (1 - sstep(a.dur - 0.4, a.dur, a.t));
          if (a.name === 'wave') {
            raise = 0.2 + 0.7 * w;
            swing = 0.6 * Math.sin(a.t * 7) * w;
          } else if (a.name === 'point') {
            raise = 0.2 - 0.25 * w;
            swing = 0;
          } else if (a.name === 'nod') raise = 0.2 + 0.3 * Math.sin(a.t * 8) * w;
          else if (a.name === 'shrug') swing = 0.4 * Math.sin(a.t * 3) * w;
          else if (a.name === 'laugh') raise = 0.4 + 0.2 * Math.sin(a.t * 14) * w;
        }
        if (st.mode === 'march') raise = Math.max(raise, 0.8);
        _itm.copy(hm);
        _r.compose(_p4.set(0, 0.2, 0.36), _q4.setFromEuler(_e4.set(-raise - 0.2, swing, 0, 'YXZ')), _s4.set(1, 1, 1));
        _itm.multiply(_r);
        // the twig: a long thin stick forward from the mandibles, a bud near the end
        _r.compose(_p4.set(0, 0, 0.42), _q4.identity(), _s4.set(0.022, 0.022, 0.46));
        itemSet.push(_m4.copy(_itm).multiply(_r), -0.05, 1);
        _r.compose(_p4.set(0, 0.02, 0.78), _q4.identity(), _s4.set(0.035, 0.035, 0.05));
        itemSet.push(_m4.copy(_itm).multiply(_r), 0.05, 1);
      }
    }
    antSet.end();
    itemSet.end();
    // pools
    for (let i = 0; i <= N; i++) {
      const a = i < N ? ants[i] : foreman;
      const k = vis && a.out > 0.3 && K.inView(a.x, a.z, 3) ? 0.7 : 0;
      const sc = i === N ? 1.3 : 1;
      pools[i].rx = 0.2 * sc;
      pools[i].rz = 0.32 * sc;
      pools[i].move(a.x, a.z, a.h, a.y + 0.02, k);
    }
    if (talk) talk.pos.set(foreman.x, foreman.y + 0.4, foreman.z);
  }

  const api = {
    who: 'ants',
    get pos() {
      return _v.set(foreman.x, foreman.y, foreman.z);
    },
    get state() {
      return st.mode === 'march' ? `march:${st.march.phase}` : st.home > 0.5 ? 'trail' : 'home';
    },
    ants,
    foreman,
    trail: trailPts,
    update,
    draw,
    gesture(name) {
      foreman.act = { name, t: 0, dur: name === 'nod' ? 1.2 : 2.0 };
      return true;
    },
    lookAt(p) {
      st.lookAt = p;
      if (p) foreman.h = headingTo(p.x - foreman.x, p.z - foreman.z);
      return api;
    },
    talkTo(hero) {
      st.talk = { hero, t: 0 };
      api.gesture('wave');
      K.emit('talk', { who: 'ants', id: 'npc:ants', hero: hero?.kind, actor: hero, x: foreman.x, y: foreman.y + 0.5, z: foreman.z });
      return api;
    },
    march,
    /** the march's load set down where it is now and let go (a story that can't wait for the march to end); true if
     * there was one */
    setDown() {
      const m = st.march;
      if (!m?.obj) return false;
      const o = m.obj;
      m.obj = null;
      o.position.y = groundY(o.position.x, o.position.z, o.position.y + 0.5);
      o.updateMatrixWorld(true);
      return true;
    },
    /** the way from the market to the stump's top: the trail to the stump, the root ramp, the fungus stair, the top */
    stumpPath() {
      // the market, the trails to the fairy ring and on to the root ramp's foot (the plan's 'hamlet-ring' and
      // 'ring-stump', else the plan's ROUTES 'stump-climb' alone), then the ramp and the treads (with their heights)
      const P = [[S.market.x - 1.2, S.market.z - 1.8]];
      const named = (n) => L.PATHS.find((q) => q.name === n);
      const a = named('hamlet-ring'), b = named('ring-stump');
      if (a && b) {
        for (const q of a.pts) P.push([q[0], q[1]]);
        const k = b.pts.findIndex((q) => Math.hypot(q[0] - L.STUMP.stair[0][0], q[1] - L.STUMP.stair[0][1]) < 2.5);
        for (const q of b.pts.slice(1, k >= 0 ? k + 1 : 4)) P.push([q[0], q[1]]);
      }
      for (const q of L.STUMP.stair) P.push([q[0], q[1], q[2]]);
      P.push([L.SITES.launch.x + 2.2, L.SITES.launch.z - 1.2, L.STUMP.top]);
      return P;
    },
    /** back to the trail */
    home() {
      st.mode = 'trail';
      st.march = null;
      for (const a of ants) {
        a.s = nearestOnPolyline(trailPts, a.x, a.z).s;
      }
      return api;
    },
    /** stills: 'trail' (the crew spread out on the trail), 'greet' (two ants touching antennae), 'march' (phase: along the stump path) */
    pose(name = 'trail', phase = 0.5) {
      st.held = null;
      if (name === 'greet') {
        const a = ants[0], b = ants[1];
        a.s = b.s = TLEN * 0.5;
        a.dir = -1;
        b.dir = 1;
        a.greet = { t: 0.3, dur: 1.2, other: b };
        b.greet = { t: 0.3, dur: 1.2, other: a };
      }
      update(0.016);
      st.held = { name, phase };
      return api;
    },
    release() {
      st.held = null;
      return api;
    },
    st,
  };
  const talk = addTalk(K, api, { pos: new THREE.Vector3(foreman.x, foreman.y + 0.4, foreman.z), r: 1.6 });
  return api;
}
