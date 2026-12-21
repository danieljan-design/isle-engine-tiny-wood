import * as THREE from 'three';
import { RigDef, Pose, TAU, clamp, lerp, smooth, angDiff, turnTo, wob, RAMP, segPart, insectLegs, poseLegs } from './life-kit.js';

// The bluebottle (the story's pest, DESIGN section 7 step 3): a fat, metallic blue-green blowfly about a metre long,
// buzzing in loops round L.SITES.flyLoop in front of the dew web and crashing into the web now and then (it bounces
// off, tumbles, shakes itself and goes back to its loops; the web tears when the props module can: props.web.tear).
// Big dark-red eyes, a grey striped thorax, a round shiny abdomen with bristles, smoky veined wings blurring, six
// bristly legs dangling. When the frog is near it teases him: swoops down round his head, within his tongue's reach.
//
// It is a frog tongue target (world.addTongueTarget, id 'bluebottle'): caught, it is held at the tongue's tip (the
// frog's hero.tongueTip when he has one, else his mouth), then let go: it shakes itself, then buzzes off grumpily
// out over the nearest rim and away over the cloud sea, for good. API (life.bluebottle): pos, state, gone, reset(),
// grab(hero) (what the tongue calls), away() (gone at once, no flight: a story's restore). World events:
// 'bluebottle' { what: 'crash' | 'caught' | 'released' | 'gone' | 'reset' }, and 'bug' { kind: 'bluebottle', what }
// for sound; a moving sound zone { kind: 'buzz' } follows it.

function flyRig(bank) {
  const def = new RigDef();
  const blue = bank.ref('cast', RAMP('flyBlue'));
  const grey = bank.ref('cast', RAMP('flyGrey'));
  const eye = bank.ref('cast', RAMP('flyEye'));
  const ink = bank.ref('cast', RAMP('ink'));
  const cream = bank.ref('cast', RAMP('cream'));
  const inkSeg = bank.ref('cast', RAMP('ink'), 'seg');
  const wing = bank.ref('cast', RAMP('wing'), 'plate');
  const blur = bank.ref('cast', RAMP('blur'), 'plate');
  def.bone('body', null, [0, 0, 0]);
  // thorax: grey with three dark stripes down its back
  def.part('body', grey, [0, 0, 0.1], [0.2, 0.19, 0.22]);
  for (const x of [-0.075, 0, 0.075]) def.part('body', ink, [x, 0.165, 0.1], [0.026, 0.03, 0.16], [0.12, 0, 0], null, 0.06);
  // the abdomen: a fat round metallic ball with dark bristles
  def.part('body', blue, [0, -0.02, -0.25], [0.27, 0.24, 0.3], [0.12, 0, 0]);
  def.part('body', blue, [0, -0.04, -0.47], [0.15, 0.13, 0.12], [0.2, 0, 0], null, -0.1);
  const BR = [[0.12, 0.17, -0.2], [-0.13, 0.15, -0.28], [0.02, 0.22, -0.32], [0.2, 0.05, -0.34], [-0.21, 0.07, -0.18], [0.08, 0.13, -0.44], [-0.07, 0.12, -0.42]];
  for (const p of BR) def.part('body', ink, p, [0.022, 0.022, 0.022]);
  // halteres, two little cream knobs behind the wings
  for (const side of [1, -1]) def.part('body', cream, [0.14 * side, 0.06, -0.05], [0.03, 0.03, 0.03], [0, 0, 0], null, -0.1);
  // the head: two big dark-red eyes nearly meeting on top, a silvery face, a short proboscis with its pad
  def.bone('head', 'body', [0, 0, 0.28]);
  def.part('head', grey, [0, -0.01, 0.37], [0.15, 0.15, 0.1]);
  for (const side of [1, -1]) def.part('head', eye, [0.095 * side, 0.03, 0.39], [0.105, 0.125, 0.1], [0, 0.2 * side, 0]);
  def.part('head', cream, [0, -0.05, 0.46], [0.06, 0.08, 0.04], [0, 0, 0], null, -0.25);
  segPart(def, 'head', inkSeg, [0, -0.1, 0.45], [0, -0.2, 0.5], 0.022);
  def.part('head', ink, [0, -0.215, 0.51], [0.04, 0.025, 0.035]);
  for (const side of [1, -1]) segPart(def, 'head', inkSeg, [0.03 * side, 0.02, 0.47], [0.06 * side, -0.02, 0.53], 0.014);
  // wings: veined glass, folded back over the abdomen in a V at rest, beating (with their blur) in flight
  for (const side of [1, -1]) {
    const w = side > 0 ? 'wL' : 'wR';
    def.bone(w, 'body', [0.08 * side, 0.15, 0.12]);
    def.bone(`${w}b`, 'body', [0.08 * side, 0.15, 0.12]);
    const r = side > 0 ? [0, 0, 0] : [0, Math.PI, 0];
    def.part(w, wing, [0.08 * side, 0.15, 0.12], [0.66, 1, 0.3], r);
    def.part(`${w}b`, blur, [0.08 * side, 0.15, 0.12], [0.64, 1, 0.34], r, 'blur');
  }
  // six bristly legs (they dangle in flight)
  const legs = insectLegs(def, {
    ref: inkSeg,
    legs: [
      { c: [0.08, -0.12, 0.2], k: [0.24, -0.06, 0.34], f: [0.32, -0.36, 0.42], t: [0.36, -0.42, 0.46] },
      { c: [0.1, -0.13, 0.08], k: [0.3, -0.05, 0.1], f: [0.42, -0.36, 0.08], t: [0.47, -0.42, 0.08] },
      { c: [0.09, -0.12, -0.02], k: [0.26, -0.05, -0.18], f: [0.36, -0.36, -0.3], t: [0.4, -0.42, -0.34] },
    ],
    rf: 0.03,
    rt: 0.024,
    rs: 0.018,
  });
  return { def, legs };
}

const _v = new THREE.Vector3();

export function buildBluebottle(K) {
  const { L, world, rng, cond, bank, heroes, rig } = K;
  const S = L.SITES;
  const loop = S.flyLoop;
  const web = S.web;
  const gy = (x, z) => world.heightAt(x, z);
  const { def, legs } = flyRig(bank);
  const pose = new Pose(def);
  const pos = new THREE.Vector3(loop.x, gy(loop.x, loop.z) + 3, loop.z);

  // the web's plane: its centre and size from the props module when it gives them, else the plan's
  const webInfo = () => {
    const A = K.modules.props?.web?.anchors;
    const c = A?.centre || A?.hub;
    if (c && Number.isFinite(c[0])) {
      const g0 = gy(web.x, web.z);
      return { x: c[0], y: c[1], z: c[2], r: A.radius ?? web.w / 2, ry: web.ry, g0 };
    }
    return { x: web.x, y: gy(web.x, web.z) + 5, z: web.z, r: web.w / 2, ry: web.ry, g0: gy(web.x, web.z) };
  };

  const f = {
    state: 'loop',
    t: 0,
    th: rng.float(0, TAU), // the loop's phase
    x: pos.x, y: pos.y, z: pos.z,
    vx: 0, vy: 0, vz: 0,
    h: 0,
    roll: 0,
    pitch: 0,
    spin: 0,
    next: rng.float(9, 16), // seconds to the next crash
    teaseIn: rng.float(4, 8),
    gone: false,
    hero: null,
    ax: 0, ay: 0, az: 0, // a dart's start
    bx: 0, by: 0, bz: 0, // its end
    blend: 1, // back into the loop after a crash (0..1)
    beat: 0,
    shake: 0,
  };

  // the loop: a wandering figure round the fly loop's centre, low enough now and then for the frog's tongue
  const loopAt = (th, out) => {
    const R = loop.r;
    const gx = loop.x + Math.cos(th) * R + Math.sin(th * 2.3) * 0.9;
    const gz = loop.z + Math.sin(th) * R * 0.72 + Math.cos(th * 1.7) * 0.6;
    // never through the web: keep at least 1.6 m on its south-east side
    const nx = Math.sin(web.ry), nz = Math.cos(web.ry);
    const sd = (gx - web.x) * nx + (gz - web.z) * nz;
    let ox = gx, oz = gz;
    if (sd < 1.6) {
      ox += nx * (1.6 - sd);
      oz += nz * (1.6 - sd);
    }
    const g0 = gy(ox, oz);
    out.x = ox;
    out.z = oz;
    out.y = g0 + 2.6 + Math.sin(th * 1.6 + 0.4) * 1.2 + Math.sin(th * 3.1) * 0.25 - (cond.night ? 0.6 : 0);
    return out;
  };
  const _lp = { x: 0, y: 0, z: 0 };
  const emit = (what) => {
    world.emit('bluebottle', { what, x: f.x, y: f.y, z: f.z, source: 'life' });
    K.emit('bluebottle', what, f.x, f.y, f.z);
  };
  const toState = (s) => {
    f.state = s;
    f.t = 0;
  };

  function startCrash() {
    const w = webInfo();
    // a point on the web: within its middle, on its plane
    const lx = rng.float(-w.r * 0.5, w.r * 0.5), ly = rng.float(-w.r * 0.6, w.r * 0.2);
    const c = Math.cos(w.ry), s = Math.sin(w.ry);
    f.bx = w.x + lx * c;
    f.bz = w.z - lx * s;
    f.by = Math.max(w.g0 + 1.6, w.y + ly);
    f.ax = f.x;
    f.ay = f.y;
    f.az = f.z;
    toState('dart');
  }
  function startTease(fr) {
    // round the frog's head, about two metres off, in front of him if we know where he faces
    const hh = fr.hero?.mover?.facing ?? rng.float(0, TAU);
    const a = (Number.isFinite(hh) ? hh : 0) + rng.float(-0.8, 0.8);
    f.bx = fr.x + Math.sin(a) * 2.2;
    f.bz = fr.z + Math.cos(a) * 2.2;
    f.by = fr.y + rng.float(1.3, 1.9);
    f.ax = f.x;
    f.ay = f.y;
    f.az = f.z;
    f.hero = fr.hero;
    toState('tease');
  }

  // the frog's tongue
  const target = { id: 'bluebottle', kind: 'bluebottle', pos, r: 0.7, enabled: true, onGrab: (hero) => grab(hero) };
  const reg = () => {
    if (world.addTongueTarget && !(world.tongueTargets || []).includes(target)) world.addTongueTarget(target);
  };
  reg();
  function grab(hero) {
    if (f.gone || f.state === 'caught' || f.state === 'leave') return false;
    f.hero = hero || heroes.frog.hero || null;
    toState('caught');
    emit('caught');
    return true;
  }
  const facing = (hero) => hero?.mover?.facing ?? hero?.facing ?? hero?.heading ?? hero?.yaw ?? 0;
  const mouthOf = (hero, out) => {
    // the tongue's tip while it reels back in (the frog's own state), else his mouth
    const T = hero?.frog?.state?.tongue;
    if (T && T.on && T.root && T.dir) return out.copy(T.root).addScaledVector(T.dir, T.ext);
    const tip = hero?.tongueTip;
    if (tip && Number.isFinite(tip.x)) return out.set(tip.x, tip.y, tip.z);
    const p = hero?.pos || { x: f.x, y: f.y - 1, z: f.z };
    const hh = facing(hero);
    return out.set(p.x + Math.sin(hh) * 0.6, (p.y ?? gy(p.x, p.z)) + 0.62, p.z + Math.cos(hh) * 0.6);
  };
  // where it leaves: the rim point nearest it, then well past it, high
  const exitFrom = (x, z) => {
    let best = null, bd = Infinity;
    for (let i = 0; i < 72; i++) {
      const [rx, rz] = L.rimPoint((i / 72) * TAU);
      const d = Math.hypot(rx - x, rz - z);
      if (d < bd) {
        bd = d;
        best = [rx, rz];
      }
    }
    const dx = best[0] - L.CENTRE.x, dz = best[1] - L.CENTRE.z, l = Math.hypot(dx, dz) || 1;
    return [best[0] + (dx / l) * 26, best[1] + (dz / l) * 26];
  };

  const zone = world.addZone({ kind: 'buzz', pos, r: 11, gain: 1 });
  /** off the world for good: not drawn, no tongue target, no buzz */
  function gone() {
    f.gone = true;
    f.hero = null;
    target.enabled = false;
    const i = (world.tongueTargets || []).indexOf(target);
    if (i >= 0) world.tongueTargets.splice(i, 1);
    zone.gain = 0;
  }

  function update(dt, time) {
    if (f.gone) {
      zone.gain = 0;
      return;
    }
    f.t += dt;
    const px = f.x, py = f.y, pz = f.z;
    const fr = heroes.frog;
    switch (f.state) {
      case 'loop': {
        const sp = (cond.night ? 2.8 : 4.0) + wob(time * 0.3, 3) * 0.6;
        f.th += (sp / loop.r) * dt;
        loopAt(f.th, _lp);
        f.blend = Math.min(1, f.blend + dt * 0.7);
        const k = smooth(f.blend);
        f.x = lerp(f.x, _lp.x, k < 1 ? 0.06 + 0.94 * k : 1);
        f.y = lerp(f.y, _lp.y, k < 1 ? 0.06 + 0.94 * k : 1);
        f.z = lerp(f.z, _lp.z, k < 1 ? 0.06 + 0.94 * k : 1);
        f.next -= dt;
        f.teaseIn -= dt;
        if (fr.has && f.teaseIn < 0 && Math.hypot(fr.x - loop.x, fr.z - loop.z) < 10) {
          f.teaseIn = rng.float(6, 11);
          startTease(fr);
        } else if (f.next < 0) {
          f.next = rng.float(10, 22);
          startCrash();
        }
        break;
      }
      case 'dart': {
        // straight at the web, faster and faster
        const d = Math.hypot(f.bx - f.ax, f.by - f.ay, f.bz - f.az);
        const u = clamp(f.t / Math.max(0.4, d / 6));
        const e = u * u;
        f.x = lerp(f.ax, f.bx, e);
        f.y = lerp(f.ay, f.by, e);
        f.z = lerp(f.az, f.bz, e);
        if (u >= 1) {
          // smack: the web gives (when the props module can tear it), the fly bounces off and tumbles
          const W = K.modules.props?.web;
          try {
            // a fresh hole, or a shake of the one it already made
            if (W?.torn && W.wobble) W.wobble(1);
            else if (W?.tear) W.tear(rng.float(0.35, 0.7), [f.x, f.y, f.z]);
          } catch (e2) {
            if (!f.warned) console.warn('[life] props.web.tear threw:', e2);
            f.warned = true;
          }
          emit('crash');
          const w = webInfo();
          const nx = Math.sin(w.ry), nz = Math.cos(w.ry);
          f.vx = nx * 2.6 + rng.float(-0.6, 0.6);
          f.vz = nz * 2.6 + rng.float(-0.6, 0.6);
          f.vy = 0.8;
          toState('tumble');
        }
        break;
      }
      case 'tumble': {
        f.vy -= 4.5 * dt;
        f.vx *= Math.exp(-dt * 1.5);
        f.vz *= Math.exp(-dt * 1.5);
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.z += f.vz * dt;
        const g0 = gy(f.x, f.z) + 0.8;
        if (f.y < g0) {
          f.y = g0;
          f.vy = Math.abs(f.vy) * 0.3;
        }
        f.spin += dt * 14 * (1 - f.t / 1.0);
        if (f.t > 0.95) {
          toState('shake');
          f.spin = 0;
        }
        break;
      }
      case 'shake': {
        // hangs in the air shaking itself, grumbling, then off again
        f.x += Math.sin(time * 37) * 0.012;
        f.y += Math.sin(time * 29) * 0.01 + 0.15 * dt;
        f.shake = 1;
        if (f.t > 1.3) {
          f.shake = 0;
          f.blend = 0;
          toState('loop');
        }
        break;
      }
      case 'tease': {
        // zip down to the frog and buzz round his head a while, low enough for his tongue
        const u = smooth(clamp(f.t / 1.1));
        const orbit = f.t > 1.1 ? (f.t - 1.1) * 2.2 : 0;
        const fx = fr.has ? fr.x : f.bx, fz = fr.has ? fr.z : f.bz;
        const ox = f.bx - fx, oz = f.bz - fz;
        const c = Math.cos(orbit), s = Math.sin(orbit);
        const tx = fx + ox * c - oz * s, tz = fz + ox * s + oz * c;
        f.x = lerp(f.ax, tx, u) + Math.sin(time * 6.1) * 0.15;
        f.z = lerp(f.az, tz, u) + Math.cos(time * 5.3) * 0.15;
        f.y = lerp(f.ay, f.by, u) + Math.sin(time * 4.4) * 0.2;
        if (f.t > 4.6 || !fr.has) {
          f.blend = 0;
          toState('loop');
        }
        break;
      }
      case 'caught': {
        // held at the tongue's tip (or the frog's mouth), legs kicking
        mouthOf(f.hero, _v);
        const k = Math.min(1, dt * 12);
        f.x += (_v.x - f.x) * k;
        f.y += (_v.y - f.y) * k;
        f.z += (_v.z - f.z) * k;
        if (f.t > 1.5) {
          // let go: a little pop forward, a shake, then off
          const hh = facing(f.hero);
          f.vx = Math.sin(hh) * 1.6;
          f.vz = Math.cos(hh) * 1.6;
          f.vy = 1.2;
          emit('released');
          toState('dazed');
        }
        break;
      }
      case 'dazed': {
        f.vy -= 2.5 * dt;
        f.vx *= Math.exp(-dt * 2);
        f.vz *= Math.exp(-dt * 2);
        f.vy *= Math.exp(-dt * 1.5);
        f.x += f.vx * dt;
        f.y = Math.max(gy(f.x, f.z) + 0.9, f.y + f.vy * dt);
        f.z += f.vz * dt;
        f.spin += dt * 9 * Math.max(0, 1 - f.t);
        f.shake = f.t > 0.6 ? 1 : 0;
        if (f.t > 1.6) {
          f.spin = 0;
          f.shake = 0;
          const [ex, ez] = exitFrom(f.x, f.z);
          f.ax = f.x;
          f.ay = f.y;
          f.az = f.z;
          f.bx = ex;
          f.bz = ez;
          f.by = f.y + 14;
          toState('leave');
        }
        break;
      }
      case 'leave': {
        // grumpily off, in a wobbling line out over the rim and away
        const d = Math.hypot(f.bx - f.ax, f.bz - f.az);
        const u = clamp(f.t / (d / 4.2));
        f.x = lerp(f.ax, f.bx, u) + wob(time * 1.3, 7) * 0.8 * Math.sin(u * Math.PI);
        f.z = lerp(f.az, f.bz, u) + wob(time * 1.1, 9) * 0.8 * Math.sin(u * Math.PI);
        f.y = lerp(f.ay, f.by, u * u) + Math.sin(time * 5) * 0.2;
        if (u >= 1) {
          gone();
          emit('gone');
        }
        break;
      }
    }
    // heading along its flight, banking into turns (not while held or shaking)
    const vx = (f.x - px) / Math.max(dt, 1e-4), vz = (f.z - pz) / Math.max(dt, 1e-4), vy = (f.y - py) / Math.max(dt, 1e-4);
    const sp = Math.hypot(vx, vz);
    if (sp > 0.4 && f.state !== 'caught' && f.state !== 'shake') {
      const goal = Math.atan2(vx, vz);
      const dh = angDiff(f.h, goal);
      f.h = turnTo(f.h, goal, dt * 9);
      f.roll += (clamp(dh * 3, -0.7, 0.7) - f.roll) * Math.min(1, dt * 6);
      f.pitch += (clamp(-vy * 0.12, -0.4, 0.4) - f.pitch) * Math.min(1, dt * 5);
    } else {
      f.roll *= 0.9;
      f.pitch *= 0.9;
      if (f.state === 'caught' && f.hero?.pos) f.h = turnTo(f.h, Math.atan2(f.hero.pos.x - f.x, f.hero.pos.z - f.z) + Math.PI, dt * 6);
    }
    pos.set(f.x, f.y, f.z);
    zone.gain = f.state === 'leave' ? 1 - clamp(f.t / 6) : 1;
  }

  function draw(time) {
    if (f.gone) return;
    pose.reset();
    pose.setRoot(f.x, f.y, f.z, f.h, f.pitch, f.roll + (f.spin ? Math.sin(f.spin) * 1.2 : 0), 1);
    const flying = f.state !== 'caught';
    f.beat += 0.47;
    const sb = Math.sin(f.beat * TAU);
    for (const side of [1, -1]) {
      const w = pose.b(side > 0 ? 'wL' : 'wR'), wb = pose.b(side > 0 ? 'wLb' : 'wRb');
      if (flying) {
        // out to the sides and beating, the blur fanned round the stroke
        pose.ry[w] = pose.ry[wb] = 0.25 * side;
        pose.rz[w] = (0.2 + 0.7 * sb) * side;
        pose.rz[wb] = (0.2 - 0.7 * sb) * side;
      } else {
        // held: wings folded back over the abdomen in a V, twitching
        pose.ry[w] = pose.ry[wb] = 1.25 * side + Math.sin(time * 30) * 0.05;
        pose.rz[w] = pose.rz[wb] = 0.12 * side;
      }
    }
    pose.show('blur', flying);
    // legs dangle in flight, kick when held
    const kick = f.state === 'caught' ? Math.sin(time * 18) : 0;
    poseLegs(pose, legs, time * (f.state === 'caught' ? 3 : 0.4), 0.15 + 0.25 * Math.abs(kick), 0.2, flying ? 0.35 : 0);
    // a grumpy head shake
    pose.ry[pose.b('head')] = f.shake ? Math.sin(time * 40) * 0.25 : wob(time * 0.8, 2) * 0.12;
    pose.emit(0, 0);
    const G = K.glints;
    G.add(pose, 'body', [0, -0.02, -0.25], [0.27, 0.24, 0.3], 0.04);
    G.add(pose, 'head', [0.095, 0.03, 0.39], [0.105, 0.125, 0.1], 0.03, -1);
    G.add(pose, 'head', [-0.095, 0.03, 0.39], [0.105, 0.125, 0.1], 0.03, -1);
    // its shadow on the ground below
    const g0 = gy(f.x, f.z);
    const up = f.y - g0;
    if (up < 9) K.shadows.add(f.x, g0, f.z, 0.3, 0.4, f.h, 0.75 * (1 - up / 9));
  }

  const api = {
    pos,
    get state() {
      return f.gone ? 'gone' : f.state;
    },
    get gone() {
      return f.gone;
    },
    /** what the frog's tongue calls (also the tongue target's onGrab) */
    grab,
    /**
     * gone at once, wherever it is, no flight off (a story restoring a save where it was caught long ago): world
     * 'bluebottle' { what: 'gone', away: true } (no 'bug' sound); reset() brings it back
     */
    away() {
      if (f.gone) return false;
      gone();
      f.spin = f.shake = 0;
      toState('loop');
      world.emit('bluebottle', { what: 'gone', away: true, x: f.x, y: f.y, z: f.z, source: 'life' });
      return true;
    },
    /** back to its loops by the web (the story's "start again") */
    reset() {
      f.gone = false;
      f.spin = f.shake = 0;
      f.blend = 1;
      f.th = rng.float(0, TAU);
      loopAt(f.th, _lp);
      f.x = _lp.x;
      f.y = _lp.y;
      f.z = _lp.z;
      f.next = rng.float(8, 14);
      target.enabled = true;
      reg();
      toState('loop');
      pos.set(f.x, f.y, f.z);
      world.emit('bluebottle', { what: 'reset', source: 'life' });
    },
    target,
  };
  return {
    update,
    draw,
    api,
    creatures: () => (f.gone ? [] : [{ id: 'bluebottle', kind: 'bluebottle', pos, state: f.state }]),
  };
}
