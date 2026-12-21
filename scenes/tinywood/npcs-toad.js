import { THREE, SkinRig, npcMat, Body, addTalk, TAU, clamp, lerp, smooth, sstep, angDiff, turnTo, headingTo, keys, env, lookAngles, lin } from './npcs-kit.js';
import { ellipsoid, capsule, tubeThrough, warp, flatBottom } from '../crypt/hero-kit.js';
import { fbm, Rng } from '../../engine/noise.js';

// Old Toad (DESIGN.md section 5): the puddle's keeper and the frog's grandad. Huge and warty (about 3.6 m long),
// olive and brown with darker blotches, a cream throat, heavy-lidded gold eyes with flat dark pupils, a wide
// downturned mouth. He sits on his pebble in the puddle: slow blinks (his eyes sink as he swallows), a pulsing
// throat, a gnat now and then snapped out of the air with his tongue; at dusk and through the night he croaks with
// a ballooning throat sac; when the rain starts he slides in and swims a slow lap round the pebble, then climbs back.
// Only the frog (swimming up) or the bee (flying) can talk to him.
//
// One SkinRig, three materials (skin and belly on one ramp pair; the eyes and the ink; the pink mouth and the eye
// glints): three draw calls and their shadows.
//
// api: who, pos, state, gesture(name), lookAt(p | null), talkTo(hero), croak(), snap(), swim(), place(x, z, h),
// sitSpot, pose(name, phase) / release() for stills ('sit' | 'croak' | 'snap' | 'blink' | 'swim' | 'laugh' ...)

// (polish 2, LOOK round 2 M1) from the pebble's centre: he sits on its north-east crown, his front feet at the water,
// so his dandelion clock (on the pebble's south-east shoulder) stands clear beside his left shoulder from az 45
// instead of growing through his chest; facing the default camera, the clock and the frog's landing on his right hand
const SIT_OFF = [1.4, -1.1];
const SIT_H = 0.75;
const SWIM_R = 4.4; // the lap's radius round the pebble
const SWIM_V = 0.55; // m/s
const SWIM_SINK = 1.42; // his origin under the water's surface while he swims (eyes and the top of his back show)

function skinTone(x, y, z, nx, ny, nz) {
  // lit top, darker flanks and underside, darker brown blotches over the back
  let f = 0.06 * sstep(0.9, 1.7, y) - 0.1 * sstep(0.7, 0.2, y) - 0.05 * clamp(-ny);
  const b = fbm(x * 1.25 + 5.3, z * 1.25 + y * 0.7, 2, 77);
  if (ny > -0.2) f -= 0.2 * sstep(0.55, 0.62, b);
  return f;
}
function bellyBlend(x, y, z, nx, ny) {
  return ny < -0.45 && y < 1.0 ? 1 : 0;
}

function buildModel(M) {
  const R = new SkinRig('npc-toad');
  const rng = new Rng(2031);
  R.bone('body', null, 0, 0.8, -0.3);
  R.bone('head', 'body', 0, 1.05, 0.6);
  R.bone('jaw', 'head', 0, 1.02, 0.55);
  R.bone('throat', 'jaw', 0, 0.84, 1.0);
  R.bone('sac', 'jaw', 0, 0.9, 1.32);
  R.bone('tongue', 'jaw', 0, 1.0, 1.8);
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    R.bone('eye' + s, 'head', k * 0.55, 1.8, 1.16);
    R.bone('lid' + s, 'head', k * 0.55, 1.8, 1.16);
    R.bone('arm' + s, 'body', k * 0.76, 0.7, 0.98);
    R.bone('fore' + s, 'arm' + s, k * 1.02, 0.38, 1.22);
    R.bone('hand' + s, 'fore' + s, k * 1.08, 0.08, 1.45);
    R.bone('thigh' + s, 'body', k * 0.72, 0.62, -0.85);
    R.bone('shin' + s, 'thigh' + s, k * 1.36, 0.34, -0.25);
    R.bone('foot' + s, 'shin' + s, k * 1.3, 0.1, -1.2);
  }
  const skin = (g, bone, o = {}) => R.add(g, M.skin, bone, { light: (x, y, z, nx, ny, nz) => skinTone(x, y, z, nx, ny, nz) + (o.light || 0), blend: o.blend ?? bellyBlend, bone2: o.bone2, weight: o.weight, tag: o.tag });

  // ---- the body: a broad pear, the front raised, the rump wide and low
  const TOR = { rx: 1.32, ry: 0.78, rz: 1.5, x: 0, y: 0.86, z: -0.35 };
  const torWarp = (v) => {
    v.y += (v.z + 0.35) * 0.1;
    v.x *= 1 + 0.12 * sstep(-0.2, -1.7, v.z);
    // a soft hump over the back
    v.y += 0.07 * Math.exp(-((v.z + 0.5) ** 2) / 0.6) * sstep(1.1, 1.6, v.y);
  };
  const tor = warp(ellipsoid(TOR.rx, TOR.ry, TOR.rz, TOR.x, TOR.y, TOR.z, 24, 16), torWarp);
  flatBottom(tor, 0.1);
  skin(tor, 'body', { bone2: 'head', weight: (x, y, z) => 1 - sstep(0.45, 1.05, z) });

  // ---- the head: a wide flat skull over a jaw whose lip stands out a touch (the mouth line)
  const skull = warp(ellipsoid(1.06, 0.54, 0.95, 0, 1.28, 1.0, 22, 14), (v) => {
    v.y -= 0.12 * sstep(1.3, 1.95, v.z);
    if (v.y > 1.64) v.y = 1.64 + (v.y - 1.64) * 0.45;
  });
  skin(skull, 'head', { blend: 0 });
  const jaw = ellipsoid(1.05, 0.34, 0.92, 0, 0.94, 0.98, 22, 12);
  skin(jaw, 'jaw', { blend: (x, y, z, nx, ny) => (ny < -0.35 ? 1 : 0), light: 0.02 });
  // the mouth's inside (shows when the jaw drops to snap)
  R.add(ellipsoid(0.92, 0.08, 0.78, 0, 1.03, 1.02, 16, 6), M.pink, 'jaw', { light: -0.12 });
  // the mouth line: a long, slightly downturned ink line round the lip
  {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const th = ((i / 16) * 2 - 1) * (104 * Math.PI) / 180;
      const e = Math.abs(th) / ((104 * Math.PI) / 180);
      pts.push([Math.sin(th) * 1.045, 1.05 - 0.07 * e * e * e, 0.98 + Math.cos(th) * 0.9]);
    }
    R.add(tubeThrough(pts, 0.032, 4, 40), M.eye, 'jaw', { blend: 1 });
  }
  // nostrils
  for (const k of [1, -1]) R.add(ellipsoid(0.05, 0.03, 0.04, k * 0.17, 1.52, 1.86, 6, 4), M.eye, 'head', { blend: 1 });

  // ---- eyes: a mound, a gold ball with a flat dark pupil and a glint, a heavy upper lid
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    skin(ellipsoid(0.38, 0.36, 0.4, k * 0.52, 1.6, 1.1, 12, 10), 'head', { blend: 0, light: 0.02 });
    const c = new THREE.Vector3(k * 0.55, 1.8, 1.16);
    R.add(ellipsoid(0.29, 0.29, 0.29, c.x, c.y, c.z, 14, 10), M.eye, 'eye' + s, {
      light: (x, y, z) => 0.1 * sstep(1.7, 1.95, y) - 0.08 * sstep(1.75, 1.6, y) + 0.04 * Math.sin((x * 31 + z * 17)),
    });
    // the pupil: a flat bar on the front of the eye, looking out and ahead
    const d = new THREE.Vector3(k * 0.42, 0.18, 0.89).normalize();
    const t = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), d).normalize();
    const b = new THREE.Vector3().crossVectors(d, t).normalize();
    const pu = ellipsoid(0.16, 0.06, 0.05, 0, 0, 0, 10, 6);
    pu.applyMatrix4(new THREE.Matrix4().makeBasis(t, b, d));
    pu.translate(c.x + d.x * 0.27, c.y + d.y * 0.27, c.z + d.z * 0.27);
    R.add(pu, M.eye, 'eye' + s, { blend: 1 });
    const gd = new THREE.Vector3(k * 0.2, 0.62, 0.76).normalize();
    R.add(ellipsoid(0.055, 0.05, 0.04, c.x + gd.x * 0.285, c.y + gd.y * 0.285, c.z + gd.z * 0.285, 6, 4), M.pink, 'eye' + s, { blend: 1 });
    // the lid: an upper cap a little bigger than the eye, rolled back over its top (sleepy) or down over it (a blink)
    const lid = new THREE.SphereGeometry(0.315, 14, 8, 0, TAU, 0, Math.PI * 0.56);
    lid.translate(c.x, c.y, c.z);
    skin(lid, 'lid' + s, { blend: 0, light: 0.04 });
    // the paratoid gland behind the eye
    const par = ellipsoid(0.32, 0.2, 0.56, 0, 0, 0, 12, 8);
    par.rotateY(k * 0.35);
    par.translate(k * 0.84, 1.42, 0.4);
    skin(par, 'head', { blend: 0, light: 0.03, bone2: 'body', weight: (x, y, z) => sstep(-0.1, 0.5, z) });
  }

  // ---- the throat (pulses) and the croaking sac (balloons out under the chin)
  skin(ellipsoid(0.82, 0.3, 0.6, 0, 0.8, 1.02, 16, 8), 'throat', { blend: 1, light: 0.03 });
  skin(ellipsoid(0.58, 0.5, 0.56, 0, 0.74, 1.5, 16, 12), 'sac', { blend: 1, light: (x, y, z, nx, ny, nz) => 0.12 + 0.14 * clamp(ny + nz * 0.5) });

  // ---- the tongue (out only when he snaps)
  R.add(capsule([0, 1.0, 1.8], [0, 1.0, 2.75], 0.1, 6, 2), M.pink, 'tongue', { tag: 'tongue', light: 0.05 });
  R.add(ellipsoid(0.17, 0.13, 0.17, 0, 1.0, 2.82, 8, 6), M.pink, 'tongue', { tag: 'tongue', light: 0.1 });

  // ---- front legs: stout arms, splayed fingers with pale tips
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    skin(capsule([k * 0.76, 0.7, 0.98], [k * 1.02, 0.38, 1.22], 0.27, 8, 2), 'arm' + s, { blend: 0 });
    skin(capsule([k * 1.02, 0.38, 1.22], [k * 1.08, 0.12, 1.45], 0.21, 8, 2), 'fore' + s, { blend: 0 });
    skin(ellipsoid(0.25, 0.08, 0.21, k * 1.1, 0.08, 1.5, 10, 6), 'hand' + s, { blend: 0 });
    const fa = [-38, -8, 22, 56], fl = [0.3, 0.38, 0.36, 0.28];
    for (let i = 0; i < 4; i++) {
      const a = (fa[i] * Math.PI) / 180;
      const dx = Math.sin(a) * k, dz = Math.cos(a);
      const x0 = k * 1.1 + dx * 0.1, z0 = 1.5 + dz * 0.1;
      const x1 = k * 1.1 + dx * (0.1 + fl[i]), z1 = 1.5 + dz * (0.1 + fl[i]);
      skin(capsule([x0, 0.07, z0], [x1, 0.05, z1], 0.055, 5, 1), 'hand' + s, { blend: 0 });
      skin(ellipsoid(0.075, 0.055, 0.075, x1, 0.055, z1, 6, 4), 'hand' + s, { blend: 0, light: 0.1 });
    }
  }
  // ---- back legs: big haunches at the sides, the shins folded under, long toes splayed forward
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const th = ellipsoid(0.54, 0.5, 0.84, 0, 0, 0, 14, 10);
    th.rotateY(k * 0.25);
    th.translate(k * 1.02, 0.6, -0.72);
    flatBottom(th, 0.12);
    skin(th, 'thigh' + s, { bone2: 'body', weight: (x) => sstep(0.55, 0.95, Math.abs(x)) });
    skin(capsule([k * 1.38, 0.32, -0.25], [k * 1.32, 0.16, -1.22], 0.2, 8, 2), 'shin' + s, { blend: 0 });
    skin(ellipsoid(0.2, 0.07, 0.46, k * 1.46, 0.07, -0.86, 8, 6), 'foot' + s, { blend: 0 });
    const ta = [-24, -4, 14, 32, 52], tl = [0.34, 0.44, 0.5, 0.44, 0.34];
    for (let i = 0; i < 5; i++) {
      const a = (ta[i] * Math.PI) / 180;
      const dx = Math.sin(a) * k, dz = Math.cos(a);
      const x0 = k * 1.5, z0 = -0.5;
      const x1 = x0 + dx * tl[i], z1 = z0 + dz * tl[i];
      skin(capsule([x0, 0.06, z0], [x1, 0.05, z1], 0.05, 5, 1), 'foot' + s, { blend: 0 });
      skin(ellipsoid(0.065, 0.05, 0.065, x1, 0.05, z1, 6, 4), 'foot' + s, { blend: 0, light: 0.1 });
    }
  }

  // ---- warts: bumps over the back, the head, the glands and the haunches (lighter caps, a few dark)
  const wart = (cx, cy, cz, rx, ry, rz, n, bone, o = {}) => {
    for (let i = 0; i < n; i++) {
      const u = rng.float(o.u0 ?? 0.1, o.u1 ?? 0.95);
      const a = rng.float(o.a0 ?? 0, o.a1 ?? TAU);
      const r = Math.sqrt(1 - u * u);
      const p = new THREE.Vector3(Math.sin(a) * r * rx + cx, u * ry + cy, Math.cos(a) * r * rz + cz);
      const nrm = new THREE.Vector3((p.x - cx) / (rx * rx), (p.y - cy) / (ry * ry), (p.z - cz) / (rz * rz)).normalize();
      if (o.warp) o.warp(p);
      if (o.skip && o.skip(p)) continue;
      const s = rng.float(0.05, 0.13) * (o.s ?? 1);
      const g = ellipsoid(s, s * 0.55, s, 0, 0, 0, 6, 4);
      g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(nrm, new THREE.Vector3(0, 0, 1)).normalize(), nrm, new THREE.Vector3().crossVectors(new THREE.Vector3().crossVectors(nrm, new THREE.Vector3(0, 0, 1)).normalize(), nrm)));
      g.translate(p.x + nrm.x * s * 0.15, p.y + nrm.y * s * 0.15, p.z + nrm.z * s * 0.15);
      const dark = rng.chance(0.22);
      R.add(g, M.skin, bone, { light: (x, y, z, nx, ny) => (dark ? -0.1 : 0.05) + 0.07 * clamp(ny) + skinTone(x, y, z, nx, ny, 0) * 0.4, blend: 0, bone2: o.bone2, weight: o.weight });
    }
  };
  wart(TOR.x, TOR.y, TOR.z, TOR.rx, TOR.ry, TOR.rz, 58, 'body', { warp: torWarp, u0: 0.05, bone2: 'head', weight: (x, y, z) => 1 - sstep(0.45, 1.05, z) });
  wart(0, 1.28, 1.0, 1.06, 0.54, 0.95, 26, 'head', {
    u0: 0.35,
    warp: (v) => {
      v.y -= 0.12 * sstep(1.3, 1.95, v.z);
      if (v.y > 1.64) v.y = 1.64 + (v.y - 1.64) * 0.45;
    },
    skip: (p) => Math.hypot(Math.abs(p.x) - 0.55, p.z - 1.16) < 0.44 || p.z > 1.75,
    s: 0.8,
  });
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    wart(k * 1.02, 0.6, -0.72, 0.54, 0.5, 0.84, 12, 'thigh' + s, { u0: 0.1 });
    wart(k * 0.84, 1.42, 0.4, 0.32, 0.2, 0.56, 6, 'head', { u0: 0.2, s: 0.85 });
  }
  return R;
}

// ---------------------------------------------------------------------------------------------

export function buildToad(K) {
  const { world, L, cond } = K;
  const M = {
    skin: npcMat('toad', 'toadBelly', { grain: 0.16, speckle: 0.7, sunK: 0.64, wrap: 0.08, skyK: 0.22 }),
    eye: npcMat('toadEye', 'ink', { grain: 0.06, speckle: 0.2, sunK: 0.4, skyK: 0.3, lift: 0.08, wrap: 0.3, emissive: [0.5, 0.36, 0.05], emissiveDay: 0, emissiveNight: 0.5, glow: 0 }),
    pink: npcMat('pink', 'glint', { grain: 0.08, speckle: 0.2, lift: 0.06, sunK: 0.45 }),
  };
  const R = buildModel(M);
  const body = new Body(K, R, { center: [0, 1, 0.2], radius: 3.4, pool: [1.7, 1.9], solid: 0.6, depth: 1.1, lean: 0.2, cull: 8 });
  R.group.userData.npcs = true;
  const B = body.B, P = body.P;

  const rock = L.SITES.toadRock;
  const rockTop = () => {
    const t = K.modules.water?.toadRock?.top;
    if (typeof t === 'number') return t;
    if (t && typeof t.y === 'number') return t.y;
    return L.PUDDLE.level + rock.h; // about 0.85
  };
  const waterY = () => {
    const w = K.modules.water;
    const v = w?.levelAt?.(rock.x, rock.z) ?? w?.level;
    return typeof v === 'number' ? v : L.PUDDLE.level;
  };
  // his seat: the water builder's (water.toadRock.seat { x, y, z, ry }) when there, else on the plan's pebble
  const seat = K.modules.water?.toadRock?.seat;
  // (polish 2: his own spot off the pebble's centre, SIT_OFF, not the water's north-west seat: from there the clock's
  // stem crossed his chest at az 45; the seat's height is still the fallback for his feet)
  const sit = { x: rock.x + SIT_OFF[0], z: rock.z + SIT_OFF[1], h: SIT_H };
  // his feet's height: the pebble's own surface there (water.toadRock.heightAt), else the seat's, else the plan's top
  sit.y = () => {
    const hAt = K.modules.water?.toadRock?.heightAt;
    if (hAt) {
      const v = hAt(sit.x, sit.z);
      if (Number.isFinite(v)) return v;
    }
    return seat && Number.isFinite(seat.y) ? seat.y : rockTop() - 0.06;
  };
  const rng = new Rng(77);
  let talk = null; // his talk interactable (npcs-kit addTalk), following him
  const st = {
    state: 'sit', t: 0, time: 0,
    x: sit.x, y: sit.y(), z: sit.z, h: sit.h, hGoal: sit.h,
    pitch: 0, roll: 0,
    look: { yaw: 0, pitch: 0 }, lookGoal: { yaw: 0, pitch: 0 }, lookAt: null, glanceT: 4,
    blink: 0, blinkT: 3, blinkDur: 1.5, gulp: 0,
    croak: null, croakT: 8, croakRun: 0,
    snap: null, fly: null, flyT: 6,
    swimA: 0, swimLeft: 0, kick: 0, restT: 0,
    slide: null,
    act: null,
    talk: null,
    held: null,
    shuffle: 0,
  };

  // ---- the gnat he snaps (a dark dot buzzing in loops in front of him)
  function spawnFly() {
    st.fly = { a: rng.float(0, TAU), s: rng.float(0.7, 1.2), seed: rng.float(0, 100), t: 0, life: rng.float(8, 18), stuck: false };
  }
  const _fp = new THREE.Vector3(), _mouth = new THREE.Vector3(), _tmp = new THREE.Vector3();
  function flyPos(out) {
    const f = st.fly;
    // loops round a point ahead of and above his face
    const fx = Math.sin(st.h), fz = Math.cos(st.h);
    const cx = st.x + fx * 2.6, cz = st.z + fz * 2.6, cy = st.y + 2.1;
    const t = f.t * f.s;
    out.set(cx + Math.sin(t * 2.1 + f.seed) * 1.2 + Math.sin(t * 5.3) * 0.25, cy + Math.sin(t * 3.1 + f.seed * 2) * 0.45, cz + Math.cos(t * 1.7 + f.seed) * 1.0 + Math.cos(t * 4.9) * 0.2);
    return out;
  }

  // ---- gestures (head and arm moves while talking)
  const GEST = {
    nod: { dur: 1.6 },
    wave: { dur: 2.4 },
    point: { dur: 2.2 },
    shrug: { dur: 1.8 },
    laugh: { dur: 2.4 },
  };
  function gesture(name, o = {}) {
    const g = GEST[name];
    if (!g) return false;
    st.act = { name, t: 0, dur: o.dur || g.dur, data: o };
    return true;
  }

  // ---- the routine
  function setState(s) {
    st.state = s;
    st.t = 0;
  }
  const raining = () => cond.rain > 0.35;
  function update(dt) {
    st.time += dt;
    st.t += dt;
    // his talk point is where he is (on his pebble or out on his swim): E by his clock takes the clock
    if (talk) talk.pos.set(st.x, st.y + 0.6, st.z);
    if (st.held) return;
    const night = cond.night, dusk = K.between(18.4, 21.2) || K.between(4.6, 5.8);
    // eyes: slow blinks (heavier at night)
    st.blinkT -= dt;
    if (st.blink > 0) {
      st.blink += dt / st.blinkDur;
      if (st.blink >= 1) st.blink = 0;
    } else if (st.blinkT <= 0) {
      st.blink = 1e-4;
      st.blinkDur = rng.float(1.3, 1.9);
      st.blinkT = rng.float(4, 9) * (night ? 0.7 : 1);
    }
    if (st.gulp > 0) st.gulp = Math.max(0, st.gulp - dt / 1.4);
    // where he looks: a talking hero, a gnat, a glance round, or ahead
    st.glanceT -= dt;
    if (st.glanceT <= 0) {
      st.glanceT = rng.float(4, 10);
      st.lookGoal.yaw = rng.chance(0.4) ? 0 : rng.float(-0.6, 0.6);
      st.lookGoal.pitch = rng.float(-0.12, 0.08);
    }
    const head = _tmp.set(st.x, st.y + 1.7, st.z);
    let target = st.lookAt;
    if (st.talk) {
      st.talk.t += dt;
      const hp = st.talk.hero?.pos;
      if (hp) target = _fp.set(hp.x, (hp.y ?? 0) + 0.8, hp.z);
      const far = hp ? Math.hypot(hp.x - st.x, hp.z - st.z) > 9 : true;
      if (st.talk.t > 14 || (far && st.talk.t > 3)) {
        st.talk = null;
        if (st.state === 'sit') st.hGoal = sit.h;
      }
    }
    if (!target && st.fly && st.snap === null && st.fly.t > 1) target = flyPos(_fp);
    if (target) lookAngles(head.x, head.y, head.z, st.h, target, 0.9, 0.5, st.lookGoal);
    const lk = dt * (target ? 2.2 : 1.1);
    st.look.yaw += (st.lookGoal.yaw - st.look.yaw) * Math.min(1, lk);
    st.look.pitch += (st.lookGoal.pitch - st.look.pitch) * Math.min(1, lk);
    // turning on the spot (slow shuffles)
    const dh = angDiff(st.h, st.hGoal);
    if (Math.abs(dh) > 0.02 && (st.state === 'sit')) {
      const step = Math.sign(dh) * Math.min(Math.abs(dh), dt * 0.7);
      st.h += step;
      st.shuffle += Math.abs(step) * 6;
    }
    if (st.act) {
      st.act.t += dt;
      if (st.act.t >= st.act.dur) st.act = null;
    }

    if (st.state === 'sit') sitUpdate(dt, night, dusk);
    else if (st.state === 'slide' || st.state === 'climb') slideUpdate(dt);
    else if (st.state === 'swim') swimUpdate(dt);
  }

  function sitUpdate(dt, night, dusk) {
    st.x = sit.x;
    st.z = sit.z;
    st.y = sit.y();
    st.restT += dt;
    // the gnat: by day, fair weather
    if (!st.fly) {
      st.flyT -= dt;
      if (st.flyT <= 0 && cond.day > 0.5 && !raining()) spawnFly();
    } else {
      const f = st.fly;
      if (!f.stuck) f.t += dt;
      if (!st.snap && !st.croak && !st.talk && f.t > 3.5 && (f.t > f.life || rng.chance(dt * 0.12))) startSnap();
      if (!st.snap && (f.t > f.life + 6 || cond.day < 0.3)) {
        st.fly = null;
        st.flyT = rng.float(10, 25);
      }
    }
    if (st.snap) snapUpdate(dt);
    // croaks: runs of two or three at dusk, now and then through the night
    if (!st.croak) {
      st.croakT -= dt;
      const want = dusk ? 1 : night ? 0.45 : 0;
      if (st.croakT <= 0 && want > 0 && !st.snap && !raining()) {
        croak();
        st.croakRun = st.croakRun > 0 ? st.croakRun - 1 : rng.int(1, 3);
        st.croakT = st.croakRun > 0 ? rng.float(1.6, 2.6) : rng.float(7, 16) / want;
      }
    } else {
      st.croak.t += dt;
      if (st.croak.t >= st.croak.dur) st.croak = null;
    }
    // the rain: he slides in for a lap (and again now and then while it lasts)
    if (raining() && !st.snap && !st.talk && (st.restT > 3 || st.t > 3)) {
      if (st.swimLeft === 0 && (st.restT > 40 || st.t < 0.1 || st.firstRain !== false)) {
        st.firstRain = false;
        swim();
      }
    } else if (!raining()) st.firstRain = true;
  }

  function croak() {
    if (st.state !== 'sit') return false;
    st.croak = { t: 0, dur: 1.9 };
    K.emit('croak', { who: 'toad', x: st.x, y: st.y + 1, z: st.z });
    return true;
  }

  function startSnap() {
    st.snap = { t: 0, hit: false };
  }
  function snapUpdate(dt) {
    const s = st.snap;
    s.t += dt;
    const f = st.fly;
    if (f && !s.hit && s.t > 0.12) {
      s.hit = true;
      f.stuck = true;
      K.emit('toad', { what: 'snap', x: st.x, y: st.y + 1.5, z: st.z });
    }
    if (s.t > 0.36 && f) {
      st.fly = null;
      st.flyT = rng.float(12, 30);
      st.gulp = 1; // the eyes sink as he swallows
    }
    if (s.t > 0.5) st.snap = null;
  }

  // the water builder's splashes and rings (water.splash / water.ripple), else a few drops of our own
  const splash = (x, z, size, n) => {
    const w = K.modules.water;
    if (w?.splash) w.splash(x, z, size);
    else K.fx.splash(x, waterY(), z, n, 0.8 * size, 1.4 * size);
  };
  const ripple = (x, z, size) => {
    const w = K.modules.water;
    if (w?.ripple) w.ripple(x, z, size);
    else K.fx.splash(x, waterY(), z, 4, 0.5, 0.7);
  };

  // ---- into the water and back
  const entryA = (3 * Math.PI) / 4; // he slides off the pebble's south-west side (seen side-on from the default camera)
  function entry(out = {}) {
    out.x = rock.x + Math.cos(entryA) * (rock.r + 0.4);
    out.z = rock.z + Math.sin(entryA) * (rock.r + 0.4);
    out.y = waterY() - SWIM_SINK;
    return out;
  }
  function swim() {
    if (st.state !== 'sit') return false;
    st.croak = null;
    st.snap = null;
    st.fly = null;
    st.swimLeft = 1;
    const e = entry();
    // turn to face the slide, then go
    st.slide = { from: { x: sit.x, y: sit.y(), z: sit.z }, to: e, h0: st.h, h1: headingTo(e.x - sit.x, e.z - sit.z) };
    setState('slide');
    return true;
  }
  function slideUpdate(dt) {
    const s = st.slide;
    const turnT = 1.4, moveT = 2.4;
    const into = st.state === 'slide';
    const T = turnT + moveT;
    if (into) {
      const k = clamp(st.t / turnT);
      st.h = s.h0 + angDiff(s.h0, s.h1) * smooth(k);
      st.shuffle += dt * 2 * (k < 1 ? 1 : 0);
      const m = smooth(clamp((st.t - turnT) / moveT));
      st.x = lerp(s.from.x, s.to.x, m);
      st.z = lerp(s.from.z, s.to.z, m);
      // over the pebble's shoulder then down the side, nose first
      st.y = lerp(s.from.y, s.to.y, m * m) + Math.sin(m * Math.PI) * 0.15;
      st.pitch = 0.42 * Math.sin(m * Math.PI) * (m < 0.9 ? 1 : 0.5);
      if (st.t >= turnT + moveT * 0.72 && !s.splashed) {
        s.splashed = true;
        splash(st.x, st.z, 1.6, 16);
        K.emit('toad', { what: 'splash', x: st.x, y: waterY(), z: st.z });
      }
      if (st.t >= T) {
        st.pitch = 0;
        st.swimA = entryA;
        st.lap = 0;
        setState('swim');
      }
    } else {
      // climbing back: from the water at the entry onto the pebble, then turn to sit facing the clearing
      const m = smooth(clamp(st.t / moveT));
      st.x = lerp(s.to.x, s.from.x, m);
      st.z = lerp(s.to.z, s.from.z, m);
      st.y = lerp(s.to.y, s.from.y, Math.sqrt(m)) + Math.sin(m * Math.PI) * 0.1;
      st.pitch = -0.38 * Math.sin(m * Math.PI);
      st.h = s.h1 + Math.PI;
      if (st.t > 0.25 && !s.drip) {
        s.drip = true;
        splash(st.x, st.z, 0.9, 10);
      }
      if (st.t >= moveT) {
        const k = clamp((st.t - moveT) / turnT);
        st.h = s.h1 + Math.PI + angDiff(s.h1 + Math.PI, sit.h) * smooth(k);
        st.shuffle += dt * 2;
      }
      if (st.t >= T) {
        st.h = sit.h;
        st.hGoal = sit.h;
        st.pitch = 0;
        st.swimLeft = 0;
        st.restT = 0;
        setState('sit');
      }
    }
  }
  function swimUpdate(dt) {
    // a slow lap round the pebble, anticlockwise seen from above, kicking
    const w = SWIM_V / SWIM_R;
    const lead = Math.min(1, st.t / 2);
    st.swimA -= w * dt * lead;
    const r = lerp(rock.r + 0.4, SWIM_R, smooth(clamp(st.t / 4)));
    const nx = rock.x + Math.cos(st.swimA) * r, nz = rock.z + Math.sin(st.swimA) * r;
    const hh = headingTo(nx - st.x, nz - st.z);
    if (Math.hypot(nx - st.x, nz - st.z) > 1e-4) st.h = turnTo(st.h, hh, dt * 1.5);
    st.x = nx;
    st.z = nz;
    st.y = waterY() - SWIM_SINK + 0.03 * Math.sin(st.time * 2.4);
    st.kick += dt / 1.6;
    // ripples behind him now and then
    if (Math.floor(st.kick * 2) !== Math.floor((st.kick - dt / 1.6) * 2) && K.inView(st.x, st.z)) ripple(st.x - Math.sin(st.h) * 1.4, st.z - Math.cos(st.h) * 1.4, 1);
    const done = -(st.swimA - entryA) >= TAU - 0.05;
    if (done) {
      const e = entry();
      st.slide = { from: { x: sit.x, y: sit.y(), z: sit.z }, to: e, h0: st.h, h1: headingTo(e.x - sit.x, e.z - sit.z) };
      st.x = e.x;
      st.z = e.z;
      setState('climb');
    }
  }

  // ---- the pose
  function buildPose() {
    P.clear();
    const t = st.time;
    const swimK = st.state === 'swim' ? smooth(clamp(st.t / 1.2)) : st.state === 'slide' ? smooth(clamp((st.t - 2.6) / 1.2)) : st.state === 'climb' ? 1 - smooth(clamp(st.t / 1.6)) : 0;
    // breathing and the throat's flutter
    const br = Math.sin((t * TAU) / 4.2);
    // the head rests low, the throat near the stone (the bind pose holds it up for modelling)
    P.t(B.head, 0, -0.2, -0.04);
    P.r(B.head, 0.06, 0, 0);
    P.s(B.body, 1 + 0.008 * br, 1 + 0.014 * br, 1 + 0.008 * br);
    const flutter = Math.pow(Math.max(0, Math.sin(t * TAU * 1.5)), 2) * (1 - swimK);
    // the croak: the sac balloons, the body lifts a little, the head tips back
    let sac = 0.24, sacWob = 0;
    const c = st.croak;
    if (c) {
      const k = c.t;
      const up = sstep(0.05, 0.42, k) * (1 - sstep(1.2, 1.75, k));
      sac = lerp(0.24, 1.45, up);
      sacWob = up * 0.05 * Math.sin(k * 38);
      P.t(B.body, 0, 0.04 * up, 0);
      P.r(B.head, -0.08 * up, 0, 0);
    }
    P.s(B.throat, 1, 1 + 0.12 * flutter, 1 + 0.06 * flutter);
    P.s(B.sac, sac + sacWob, sac - sacWob * 0.5, sac + sacWob);
    // the snap: the jaw drops, the tongue shoots out to the gnat and back
    const s = st.snap;
    let tongue = 0;
    if (s) {
      const k = s.t;
      const jaw = sstep(0.0, 0.06, k) * (1 - sstep(0.3, 0.42, k));
      P.r(B.jaw, 0.32 * jaw, 0, 0);
      tongue = keys(k, [0, 0, 0.12, 1, 0.3, 0]);
      if (st.fly) {
        flyPos(_fp);
        // aim from the mouth (world) to the gnat, in the head's frame
        body.world(B.tongue, 0, 1.0, 1.8, _mouth);
        const dx = _fp.x - _mouth.x, dy = _fp.y - _mouth.y, dz = _fp.z - _mouth.z;
        const d = Math.hypot(dx, dy, dz);
        const yaw = clamp(angDiff(st.h + st.look.yaw * 0.67, headingTo(dx, dz)), -0.8, 0.8);
        const pitch = clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -1.1, 0.6);
        // (the tongue hangs off the head and the open jaw: take their pitch back out)
        P.r(B.tongue, pitch - 0.06 - st.look.pitch * 0.7 - 0.32 * jaw, yaw, 0);
        P.s(B.tongue, 1, 1, Math.max(0.02, (d / 1.02) * tongue));
        s.d = d;
      } else P.s(B.tongue, 1, 1, Math.max(0.02, (s.d || 2) / 1.02 * tongue));
    } else P.s(B.tongue, 1, 1, 0.02);
    R.show('tongue', tongue > 0.02);
    // the eyes: heavy lids, a slow blink, a gulp (the eyes sink into the head)
    const night = K.cond.night;
    let lid = night ? -0.62 : -0.86; // rolled back over the eye's top: sleepy
    if (st.talk) lid -= 0.12; // a little wider when you talk to him
    if (st.blink > 0) lid = lerp(lid, 0.42, keys(st.blink, [0, 0, 0.35, 1, 0.55, 1, 1, 0]));
    if (st.gulp > 0) lid = lerp(lid, 0.42, keys(1 - st.gulp, [0, 0, 0.15, 1, 0.75, 1, 1, 0]));
    const a = st.act;
    let laughK = 0;
    if (a && a.name === 'laugh') {
      laughK = env(a, 0.3, 0.5);
      lid = lerp(lid, 0.2, laughK);
    }
    const sink = st.gulp > 0 ? 0.13 * keys(1 - st.gulp, [0, 0, 0.15, 1, 0.75, 1, 1, 0]) : st.blink > 0 ? 0.04 * keys(st.blink, [0, 0, 0.35, 1, 0.55, 1, 1, 0]) : 0;
    for (const sd of ['L', 'R']) {
      P.r(B['lid' + sd], lid, 0, 0);
      P.t(B['eye' + sd], 0, -sink, 0);
      P.t(B['lid' + sd], 0, -sink, 0);
    }
    // the look
    P.r(B.head, st.look.pitch * 0.7, st.look.yaw * 0.55, 0);
    P.r(B.body, 0, st.look.yaw * 0.12, 0);
    // shuffling round on the spot: the front feet lift in turn
    const sh = st.shuffle;
    if (st.state === 'sit' || st.state === 'slide' || st.state === 'climb') {
      const lift = Math.max(0, Math.sin(sh * Math.PI)) * clamp(Math.abs(angDiff(st.h, st.hGoal)) * 4 + (st.state !== 'sit' ? 1 : 0));
      const side = Math.floor(sh) % 2 ? 1 : -1;
      P.r(side > 0 ? B.armL : B.armR, -0.3 * lift, 0, 0);
      P.r(side > 0 ? B.foreL : B.foreR, -0.25 * lift, 0, 0);
    }
    // swimming: arms back along the body, the legs kick together and draw up again
    if (swimK > 0) {
      const ph = (st.kick % 1) * TAU;
      const kick = Math.pow(Math.max(0, Math.sin(ph)), 0.6);
      for (const [sd, k] of [['L', 1], ['R', -1]]) {
        P.r(B['arm' + sd], 0.9 * swimK, 0, 0);
        P.r(B['fore' + sd], 0.4 * swimK, 0, 0);
        P.r(B['thigh' + sd], (-0.2 + 0.85 * kick) * swimK, k * 0.25 * kick * swimK, 0);
        P.r(B['shin' + sd], (-0.3 + 0.9 * kick) * swimK, 0, 0);
        P.r(B['foot' + sd], 0.4 * kick * swimK, 0, 0);
      }
      P.r(B.body, -0.08 * swimK, 0, 0);
      P.r(B.head, -0.14 * swimK, 0, 0);
      P.t(B.body, 0, 0, 0.12 * kick * swimK);
    }
    // gestures
    if (a) {
      const w = env(a, 0.35, 0.45);
      const k = a.t;
      if (a.name === 'nod') {
        P.r(B.head, 0.16 * Math.sin(Math.min(k / 1.3, 1) * TAU) * w + 0.06 * w, 0, 0);
      } else if (a.name === 'wave') {
        P.r(B.armL, -1.0 * w, 0.2 * w, 0.35 * w);
        P.r(B.foreL, -0.6 * w, 0, 0.25 * Math.sin(k * 7) * w);
        P.r(B.handL, 0, 0, 0.3 * Math.sin(k * 7 + 1) * w);
        P.r(B.body, 0, 0, -0.05 * w);
      } else if (a.name === 'point') {
        P.r(B.armR, -0.95 * w, -0.3 * w, -0.2 * w);
        P.r(B.foreR, -0.5 * w, 0, 0);
        P.r(B.head, 0, -0.3 * w, 0);
      } else if (a.name === 'shrug') {
        P.r(B.armL, -0.35 * w, 0, 0.35 * w);
        P.r(B.armR, -0.35 * w, 0, -0.35 * w);
        P.t(B.body, 0, 0.05 * w, 0);
        P.r(B.head, 0, 0, 0.12 * w * Math.sin(k * 3));
      } else if (a.name === 'laugh') {
        P.r(B.jaw, 0.12 * laughK * (0.6 + 0.4 * Math.sin(k * 24)), 0, 0);
        P.t(B.body, 0, 0.03 * Math.abs(Math.sin(k * 12)) * laughK, 0);
        P.s(B.throat, 1, 1 + 0.15 * Math.abs(Math.sin(k * 12)) * laughK, 1);
        P.r(B.head, -0.08 * laughK, 0, 0);
      }
    }
  }

  const api = {
    who: 'toad',
    get pos() {
      return body.pos;
    },
    get state() {
      return st.state;
    },
    sitSpot: sit,
    body,
    update,
    draw() {
      buildPose();
      body.pos.set(st.x, st.y, st.z);
      body.h = st.h;
      body.pitch = st.pitch;
      body.poolK = st.state === 'swim' ? 0 : st.state === 'sit' ? 1 : 0.6;
      body.poolY = st.state === 'sit' ? st.y + 0.02 : undefined;
      const shown = body.draw();
      // the gnat
      if (st.fly && shown) {
        flyPos(_fp);
        if (st.fly.stuck) body.world(B.tongue, 0, 1.0, 2.82, _fp);
        const blink = Math.sin(st.time * 60) > 0;
        K.fx.dot(_fp.x, _fp.y, _fp.z, 1, 0, blink ? FLY_A : FLY_B);
      }
    },
    gesture,
    lookAt(p) {
      st.lookAt = p ? new THREE.Vector3(p.x, p.y ?? st.y + 1.5, p.z) : null;
      return api;
    },
    talkTo(hero) {
      st.talk = { hero, t: 0 };
      if (hero?.pos && st.state === 'sit') st.hGoal = st.h + clamp(angDiff(st.h, headingTo(hero.pos.x - st.x, hero.pos.z - st.z)), -0.9, 0.9);
      st.snap = null;
      if (!st.act) gesture('nod');
      K.emit('talk', { who: 'toad', id: 'npc:toad', hero: hero?.kind, actor: hero, x: st.x, y: st.y + 1.5, z: st.z });
      return api;
    },
    croak,
    snap() {
      if (!st.fly) spawnFly();
      st.fly.t = 4;
      startSnap();
      return api;
    },
    swim,
    /** put him back on his pebble (h: facing) */
    place(x = sit.x, z = sit.z, h = sit.h) {
      sit.x = x;
      sit.z = z;
      sit.h = h;
      st.x = x;
      st.z = z;
      st.h = st.hGoal = h;
      st.y = sit.y();
      setState('sit');
      return api;
    },
    /** stills: hold a pose ('sit', 'croak', 'snap', 'blink', 'gulp', 'swim', 'slide', 'laugh', 'wave', 'nod') at phase 0..1 */
    pose(name, phase = 0.5) {
      st.held = null;
      st.croak = st.snap = null;
      st.blink = st.gulp = 0;
      st.act = null;
      if (name === 'croak') st.croak = { t: phase * 1.9, dur: 1.9 };
      else if (name === 'snap') {
        if (!st.fly) spawnFly();
        st.fly.t = 4;
        st.snap = { t: phase * 0.3, hit: phase > 0.4 };
      } else if (name === 'blink') st.blink = phase;
      else if (name === 'gulp') st.gulp = 1 - phase;
      else if (name === 'swim') {
        setState('swim');
        st.t = 5;
        st.swimA = entryA - phase * TAU;
        st.x = rock.x + Math.cos(st.swimA) * SWIM_R;
        st.z = rock.z + Math.sin(st.swimA) * SWIM_R;
        st.h = headingTo(-Math.sin(st.swimA), Math.cos(st.swimA)) + Math.PI;
        st.y = waterY() - SWIM_SINK;
        st.kick = phase * 3;
      } else if (name === 'slide') {
        swim();
        st.t = 1.4 + phase * 2.4;
        slideUpdate(0);
      } else if (GEST[name]) {
        st.act = { name, t: phase * GEST[name].dur, dur: GEST[name].dur, data: {} };
      } else if (name === 'sit') api.place();
      buildPose();
      st.held = { name, phase };
      return api;
    },
    release() {
      st.held = null;
      return api;
    },
    st,
  };
  // (r 2.6: he can be talked to from anywhere on his pebble; the controls rank by distance to him and facing, so a
  // thing nearer and in front, his clock, wins E over him)
  talk = addTalk(K, api, { pos: new THREE.Vector3(st.x, st.y + 0.6, st.z), r: 2.6, who: ['frog', 'bee'] });
  return api;
}

const FLY_A = lin('#1c1e26');
const FLY_B = lin('#3a4048');
