import * as THREE from 'three';
import { hexToLinear } from '../../engine/palette.js';
import { makeHero, heroFx, Spring, clamp, clamp01, sstep, TAU, wrapAngle } from '../crypt/hero-kit.js';
import { beeModel, KIND } from './hero-bee-model.js';
import { Flight, FLY } from './hero-bee-flight.js';
import { WingBlur } from './hero-bee-wings.js';
import { interactRank, PLAY } from './characters-controls.js';

// The bumblebee, the air hero of Tiny Wood's trio (docs/tinywood/DESIGN.md section 4; notes: docs/tinywood/bee.md).
// Built on the Crypt's hero kit (makeHero), with a flight of her own (hero-bee-flight.js) in place of the kit's
// walk, the body in hero-bee-model.js and the wing blur in hero-bee-wings.js.
//
// Keys (the controls route them): WASD steers (momentum, banking), Shift a dash, Space climbs while held (landed:
// takes off), E uses what is in reach (an interactable), else lands on the nearest perch (world.perches) or the
// floor below, and takes off again; Q a happy buzz (a puff of pollen, onBuzz on world.buzzTargets in reach).
// Events: 'buzz' { kind, who, hero, x, y, z, landed, perch, ids }, 'land' { kind, surface, hero, x, y, z, perch },
// 'takeoff' { kind, hero, x, y, z, perch }, 'bump' { kind, hero, x, y, z, what, speed } (plus the kit's 'hero').
//
// The hero object adds to the kit's: flight (the Flight), flying, landed, perch, playPpu (PLAY.bee), camY true,
// onCall(leader) (G: she flies over herself), landOn(x, y, z, perch?), perchOn(perch), takeOff(), buzz(),
// air ({ x, y, z, r, k }: her downdraught, for plants that sway as she passes; k 0..1).

const TMP = new THREE.Vector3();
const POOL_DEEP = 0.7; // how much darker her pool is in the air (the moss's cushions swallow a soft one)
const CAM_WIDE = 0.16; // the follow camera's widening at her ceiling (a share of the zoom)
const CAM_CLIMB = 0.5; // the share of her height over cruise the camera does not follow (she rises in the frame)
const PROXY_POS = () => new THREE.Vector3();
const POLLEN_C = [hexToLinear('#f2c23a'), hexToLinear('#ffe07e'), hexToLinear('#e39a26')];
// one reused emit record for the buzz's pollen (nothing allocated per puff)
const POLLEN_E = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 1, color: POLLEN_C[0], glow: 0.3, gravity: 0.22, drag: 2.3, shape: 0 };

/** a perch's position as numbers (perches may give a Vector3 or [x, y, z]) */
function perchXYZ(p, out) {
  const q = p.pos;
  if (Array.isArray(q)) return out.set(q[0], q[1], q[2]);
  return out.set(q.x, q.y, q.z);
}

export async function build(ctx) {
  const { world, rig } = ctx;
  const { R, M, tris } = beeModel();
  const B = R.index;
  const fx = ctx.fx || heroFx(ctx);
  let blur = null;
  let flight = null;
  let hero = null;
  const u = {}; // filled after makeHero (s.user)

  // ---- E's own targets (reused objects: pick runs every step) ----
  const proxy = {
    land: { id: 'bee:land', beeProxy: 'perch', pos: PROXY_POS(), r: 0, label: 'Land', icon: 'hand', perch: null },
    ground: { id: 'bee:land', beeProxy: 'ground', pos: PROXY_POS(), r: 0, label: 'Land', icon: 'hand' },
    takeoff: { id: 'bee:takeoff', beeProxy: 'takeoff', pos: PROXY_POS(), r: 0, label: 'Take off', icon: 'hand' },
  };

  const who = () => hero?.who || KIND;
  const allowed = (it) => !it.who || (Array.isArray(it.who) ? it.who.includes(who()) : it.who === who());

  function pickInteractable() {
    const p = hero.pos, by = flight.bodyY;
    const fx0 = Math.sin(hero.facing), fz0 = Math.cos(hero.facing);
    const reach = 0.95 + FLY.radius * 2;
    let best = null, bd = Infinity;
    for (const it of world.interactables) {
      if (it.enabled === false || !allowed(it)) continue;
      const dx = it.pos.x - p.x, dz = it.pos.z - p.z;
      const dh = Math.hypot(dx, dz);
      const d = dh - (it.r ?? 0);
      if (d > reach) continue;
      const dy = it.pos.y - by;
      if (dy < -3.4 || dy > 2.6) continue;
      // in front of her or close (she turns to it); the nearest she faces wins (the controls' ranking)
      const cos = dh > 1e-3 ? (dx * fx0 + dz * fz0) / dh : 1;
      if (dh > 0.6 && cos < -0.35) continue;
      const score = interactRank(dh, it.r, cos) + Math.abs(dy) * 0.15;
      if (score < bd) {
        bd = score;
        best = it;
      }
    }
    return best;
  }

  function pickPerch() {
    const p = hero.pos, feet = flight.bodyY - FLY.bodyY;
    let best = null, bd = Infinity;
    for (const q of world.perches) {
      if (q.enabled === false) continue;
      perchXYZ(q, TMP);
      const dh = Math.hypot(TMP.x - p.x, TMP.z - p.z) - (q.r ?? 0.5);
      if (dh > 1.7) continue;
      const dy = TMP.y - feet;
      if (dy > 1.2 || dy < -8) continue;
      const score = Math.max(0, dh) + Math.abs(dy) * 0.08;
      if (score < bd) {
        bd = score;
        best = q;
      }
    }
    return best;
  }

  /** the floor below her as a landing spot (null over water, over the cloud sea, or somewhere she can't stand) */
  function groundSpot(out) {
    const x = hero.pos.x, z = hero.pos.z;
    const L = ctx.layout;
    if (L?.edgeDist && L.edgeDist(x, z) < 0.6) return null;
    const y = flight.floorAt(x, z, flight.bodyY);
    const lev = L?.waterLevelAt?.(x, z);
    if (lev !== null && lev !== undefined && lev >= y - 0.02) return null;
    if (!world.onSurface(x, z) && !world.walkable(x, z) && Math.abs(y - world.heightAt(x, z)) < 0.05) return null;
    return out.set(x, y, z);
  }

  function pick() {
    if (!flight) return false;
    const it = pickInteractable();
    if (flight.mode === 'landed') {
      if (it) return it;
      proxy.takeoff.pos.copy(hero.pos);
      return proxy.takeoff;
    }
    if (flight.mode !== 'fly') return it || false;
    const pr = pickPerch();
    if (it && (!pr || Math.hypot(it.pos.x - hero.pos.x, it.pos.z - hero.pos.z) - (it.r ?? 0) < 1.2)) return it;
    if (pr) {
      proxy.land.perch = pr;
      perchXYZ(pr, proxy.land.pos);
      return proxy.land;
    }
    if (it) return it;
    if (groundSpot(proxy.ground.pos)) return proxy.ground;
    return false;
  }

  // ---- the actions ----

  function ev(type, extra) {
    world.emit(type, { kind: KIND, who: who(), hero, x: hero.pos.x, y: flight.bodyY, z: hero.pos.z, ...extra });
  }

  function doBuzz() {
    if (hero.state.act?.name === 'buzz') return false;
    hero.play('buzz');
    return true;
  }

  function buzzNow() {
    const x = hero.pos.x, y = flight.bodyY, z = hero.pos.z;
    // a puff of pollen: a ring bursting out of her fur, then drifting down (and the shared drifting specks)
    // (polish 1: a wider, fuller ring, 30 specks in two rings, an inner slower one, was 16 in a small cluster)
    const sz = rig.ppu >= 22 ? 2 : 1;
    const P = fx.glow || fx.lit;
    for (let i = 0; i < 30; i++) {
      const outer = i < 20;
      const a = (i / (outer ? 20 : 10)) * TAU + Math.random() * 0.3, r = outer ? 2.2 + Math.random() * 0.9 : 1.0 + Math.random() * 0.5;
      const e = POLLEN_E;
      e.x = x + Math.cos(a) * 0.3; e.y = y - 0.05 + Math.random() * 0.15; e.z = z + Math.sin(a) * 0.3;
      e.vx = Math.cos(a) * r; e.vy = (outer ? 0.05 : 0.2) + Math.random() * 0.45; e.vz = Math.sin(a) * r;
      e.life = (outer ? 1.3 : 1.6) + Math.random() * 0.8;
      e.size = sz;
      e.color = POLLEN_C[i % 3];
      P.emit(e);
    }
    fx.pollen?.(x, y - 0.1, z, 10);
    // shake what is in reach
    const ids = [];
    for (const b of world.buzzTargets) {
      if (b.enabled === false) continue;
      perchXYZ(b, TMP);
      const d = Math.hypot(TMP.x - x, (TMP.y - y) * 0.7, TMP.z - z);
      if (d > (b.r ?? 1) + 2.6) continue;
      try {
        b.onBuzz?.(hero);
      } catch (e) {
        console.error(`[tinywood] buzz target "${b.id}" failed:`, e);
      }
      ids.push(b.id);
    }
    ev('buzz', { landed: flight.mode === 'landed', perch: flight.perch?.id ?? null, ids });
  }

  function landOn(x, y, z, perch = null) {
    if (!flight.landOn(x, y, z, perch)) return false;
    hero.state.idleT = 0;
    if (hero.state.act && hero.state.act.def.cancelOnMove) hero.state.act.t = hero.state.act.dur;
    return true;
  }

  function takeOff() {
    if (!flight.takeOff()) return false;
    hero.play('takeoff');
    return true;
  }

  // the legs' rest pose when flying: tucked under (front), folded (middle), hanging back (hind)
  function flyLegs(P, w) {
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      P.r(B['legF' + S], -0.55 * w, 0, -s * 0.55 * w);
      P.r(B['shinF' + S], -0.9 * w, 0, 0);
      P.r(B['legM' + S], 0.15 * w, 0, -s * 0.6 * w);
      P.r(B['shinM' + S], -0.6 * w, 0, 0);
      P.r(B['legH' + S], 0.4 * w, 0, -s * 0.42 * w);
      P.r(B['shinH' + S], 0.15 * w, 0, 0);
    }
  }
  // front legs up to the face (the rub, the groom): k 0..1 how far, a stroke offset per leg
  function frontLegsUp(P, k, strokeL, strokeR, toAnt = 0) {
    for (const [S, s, st] of [['L', 1, strokeL], ['R', -1, strokeR]]) {
      P.r(B['legF' + S], (-1.55 - 0.35 * toAnt + st * 0.35) * k, s * 0.1 * k, -s * (0.55 + 0.1 * st) * k);
      P.r(B['shinF' + S], (-0.6 - 0.25 * toAnt) * k, 0, s * 0.2 * k);
    }
  }

  const actions = {
    // E with a target and no gesture of its own: a little reach with the front legs and a nod
    interact: {
      dur: 0.8, freeze: 0.4, in: 0.15, out: 0.3,
      pose(P, Bn, a) {
        const w = a.w;
        for (const [S, s] of [['L', 1], ['R', -1]]) {
          P.r(B['legF' + S], -1.05 * w, 0, -s * 0.2 * w);
          P.r(B['shinF' + S], -0.35 * w, 0, 0);
        }
        P.r(B.head, 0.18 * Math.sin(Math.PI * a.k) * w, 0, 0);
        P.r(B.body, 0.08 * w, 0, 0);
      },
    },
    // Q: a happy buzz: a wiggle, a loud blur, a puff of pollen
    buzz: {
      dur: 1.0, freeze: 0, in: 0.1, out: 0.3,
      start() {
        u.buzzT = 1.0;
        buzzNow();
      },
      pose(P, Bn, a, s) {
        const w = a.w, t = a.t;
        P.r(B.body, 0.05 * Math.sin(t * 19) * w, 0.16 * Math.sin(t * 23) * w, 0.12 * Math.sin(t * 17) * w);
        P.r(B.abd, 0.1 * Math.sin(t * 15) * w, 0.22 * Math.sin(t * 21 + 1) * w, 0);
        P.s(B.body, 1 + 0.05 * w * Math.sin(Math.PI * a.k), 1 + 0.05 * w * Math.sin(Math.PI * a.k), 1 + 0.05 * w * Math.sin(Math.PI * a.k));
        P.r(B.head, -0.1 * w, 0, 0.15 * Math.sin(t * 9) * w);
        for (const [S, s] of [['L', 1], ['R', -1]]) P.r(B['ant' + S], -0.35 * w, 0, s * 0.25 * Math.sin(t * 25) * w);
      },
    },
    // a dandelion clock (interactables' gesture 'blow'): she leans in and fans it with a burst of wing
    blow: {
      dur: 1.3, freeze: 0.9, in: 0.25, out: 0.35,
      start() {
        u.buzzT = 1.1;
      },
      pose(P, Bn, a) {
        const w = a.w;
        P.r(B.body, 0.22 * w, 0, 0.06 * Math.sin(a.t * 18) * w);
        P.r(B.head, -0.12 * w, 0, 0);
        for (const [S, s] of [['L', 1], ['R', -1]]) P.r(B['ant' + S], -0.4 * w, 0, 0);
      },
    },
    // talking to someone: a bob, the antennae wag, the head tilts
    talk: {
      dur: 1.8, freeze: 0.8, in: 0.25, out: 0.35, keepLook: true,
      pose(P, Bn, a) {
        const w = a.w, t = a.t;
        P.t(B.body, 0, 0.04 * Math.abs(Math.sin(t * 6)) * w, 0);
        P.r(B.head, 0.08 * Math.sin(t * 5) * w, 0, 0.2 * Math.sin(t * 2.6) * w);
        for (const [S, s] of [['L', 1], ['R', -1]]) P.r(B['ant' + S], 0.25 * Math.sin(t * 8 + s) * w, 0, s * 0.15 * w);
        frontLegsUp(P, 0.45 * w, Math.sin(t * 7), Math.sin(t * 7 + 2));
      },
    },
    nod: {
      dur: 0.7, freeze: 0.3, in: 0.15, out: 0.2,
      pose(P, Bn, a) {
        P.r(B.head, 0.3 * Math.sin(a.k * TAU) * a.w, 0, 0);
      },
    },
    // a wave with one front leg (G when she can't get there, or a hello)
    wave: {
      dur: 1.5, freeze: 0.6, in: 0.25, out: 0.35,
      pose(P, Bn, a) {
        const w = a.w;
        P.r(B.legFR, -1.9 * w, 0, 0.9 * w + 0.35 * Math.sin(a.t * 12) * w);
        P.r(B.shinFR, -0.4 * w, 0, 0);
        P.r(B.head, -0.05 * w, -0.15 * w, 0.12 * w);
      },
    },
    // E over water, or anywhere she can't land: a shake of the head and a wobble
    nope: {
      dur: 0.9, freeze: 0.3, in: 0.1, out: 0.3,
      start() {
        flight.wob.rv += 2.2;
      },
      pose(P, Bn, a) {
        P.r(B.head, 0, 0.35 * Math.sin(a.t * 16) * a.w, 0);
      },
    },
    // idle: rubbing her face with her front legs (hovering or landed)
    rub: {
      dur: 2.6, cancelOnMove: true, in: 0.35, out: 0.4,
      pose(P, Bn, a) {
        const w = a.w, t = a.t;
        frontLegsUp(P, w, Math.sin(t * 9), Math.sin(t * 9 + Math.PI));
        P.r(B.head, 0.16 * w, 0.18 * Math.sin(t * 4.5) * w, 0.12 * Math.sin(t * 4.5) * w);
        for (const [S, s] of [['L', 1], ['R', -1]]) P.r(B['ant' + S], 0.3 * w, 0, s * 0.2 * w);
      },
    },
    // idle: a little loop-the-loop in flight; landed, grooming her antennae instead
    loop: {
      dur: 1.6, cancelOnMove: true, in: 0.05, out: 0.1,
      start(a) {
        a.data.alt = flight.mode !== 'fly';
        if (a.data.alt) a.dur = 2.4;
      },
      pose(P, Bn, a) {
        if (a.data.alt) {
          const w = envK(a, 0.35, 0.4), t = a.t;
          frontLegsUp(P, w, Math.sin(t * 8), Math.sin(t * 8 + 1.2), 1);
          P.r(B.head, 0.3 * w, 0, 0.2 * Math.sin(t * 2) * w);
          P.r(B.antL, (0.5 + 0.2 * Math.sin(t * 8)) * w, 0, 0);
          P.r(B.antR, (0.5 + 0.2 * Math.sin(t * 8 + 1.2)) * w, 0, 0);
          return;
        }
        const k = sstep(0.05, 0.95, a.k);
        const ph = k * TAU, Rl = 0.55;
        P.t(B.body, 0, Rl * (1 - Math.cos(ph)), Rl * Math.sin(ph) * 0.9);
        P.r(B.body, -ph, 0, 0);
        P.r(B.head, -0.2 * Math.sin(ph * 0.5), 0, 0);
      },
    },
    // idle: landed, a flick of the wings; flying, a happy twirl
    flex: {
      dur: 1.2, cancelOnMove: true, in: 0.1, out: 0.2,
      start(a) {
        a.data.alt = flight.mode === 'fly';
      },
      pose(P, Bn, a, s) {
        if (a.data.alt) {
          s.yaw = TAU * sstep(0.1, 0.9, a.k);
          P.r(B.body, 0, 0, 0.25 * Math.sin(Math.PI * a.k));
          return;
        }
        const w = a.w;
        const f = Math.sin(Math.PI * sstep(0.1, 0.6, a.k)) * w;
        P.r(B.wingL, 0.55 * f, -0.45 * f, 0.25 * f);
        P.r(B.wingR, 0.55 * f, 0.45 * f, -0.25 * f);
        P.t(B.body, 0, 0.012 * Math.sin(a.t * 40) * f, 0);
      },
      end(a, s) {
        s.yaw = 0;
      },
    },
    // after a landing: the wings fold down onto her back, a settle and a step forward
    touchdown: {
      dur: 1.0, freeze: 0.7, in: 0, out: 0.25,
      pose(P, Bn, a) {
        const k = a.k;
        const open = 1 - sstep(0.05, 0.6, k);
        P.r(B.wingL, 0.9 * open, -0.7 * open, 0.35 * open);
        P.r(B.wingR, 0.9 * open, 0.7 * open, -0.35 * open);
        P.t(B.body, 0, -0.035 * Math.sin(Math.PI * sstep(0, 0.35, k)), 0.07 * sstep(0.4, 0.9, k));
        // the step: middle and front legs shuffle
        const st = Math.sin(Math.PI * sstep(0.4, 0.9, k));
        for (const [S, s] of [['L', 1], ['R', -1]]) {
          P.r(B['legF' + S], -0.25 * st, -s * 0.2 * st, s * 0.15 * st);
          P.r(B['legM' + S], 0, s * 0.25 * st, 0);
        }
      },
    },
    // taking off: the wings lift, a crouch and a spring
    takeoff: {
      dur: 0.55, freeze: 0, in: 0, out: 0.2,
      pose(P, Bn, a) {
        const k = a.k;
        const open = sstep(0, 0.5, k);
        P.r(B.wingL, 0.9 * open, -0.7 * open, 0.35 * open);
        P.r(B.wingR, 0.9 * open, 0.7 * open, -0.35 * open);
        P.t(B.body, 0, -0.03 * Math.sin(Math.PI * sstep(0, 0.3, k)), 0);
      },
    },
  };

  actions.reach = actions.interact;
  actions.pat = actions.interact;

  /** an envelope with other in and out times than the def's */
  function envK(a, i, o) {
    return sstep(0, i, a.t) * (1 - sstep(a.dur - o, a.dur, a.t));
  }

  // ---- the pose: everything, every drawn frame (no base pose: she is not a biped) ----
  function pose(P, Bn, s) {
    R.show('lids', s.blinking);
    const t = s.time;
    const fk = u.flyK;
    const sk = clamp01(hero.mover.speed / FLY.speed);
    const hov = fk * (1 - sk);
    const W = flight.wob;
    // body: the hover's bob, nose up when hovering, level and a touch nose down at speed; the bank and the wobble
    const bob = (0.045 * Math.sin(t * 4.3) + 0.012 * Math.sin(t * 13.1)) * fk * (1 - 0.5 * sk);
    P.t(B.body, 0, bob, 0);
    P.r(B.body, -0.26 * hov - 0.03 * fk + flight.tilt * fk + W.p, 0.05 * Math.sin(t * 1.7) * hov, flight.bank * fk + W.r);
    // the abdomen hangs a little when hovering, streams out at speed, and breathes
    const br = Math.sin(t * (2.2 + fk));
    P.r(B.abd, -0.14 * hov + 0.08 * fk * sk - 0.02 * (1 - fk), -0.2 * flight.bank * fk, 0);
    P.s(B.abd, 1 + 0.018 * br, 1 + 0.03 * br, 1 + 0.014 * br);
    // the head keeps the face level and looks into turns; the kit's look on top
    const turnLook = clamp(hero.mover.turnVel * 0.12, -0.45, 0.45) * fk;
    P.r(B.head, 0.2 * hov + s.look.pitch * 0.7, s.look.yaw * 0.8 + turnLook, s.look.tilt + 0.25 * flight.bank * fk);
    // antennae: a spring that lags behind speeding up, climbing and bumps
    for (const [S, sd] of [['L', 1], ['R', -1]]) {
      P.r(B['ant' + S], u.ant.x + 0.06 * Math.sin(t * 2.1 + sd), 0, sd * (0.04 * Math.sin(t * 1.3) + u.antS.x));
      P.r(B['antT' + S], u.ant.x * 0.6, 0, 0);
    }
    // legs: tucked in flight; standing (and walking a tripod gait) when landed
    flyLegs(P, fk);
    const lk = 1 - fk;
    if (lk > 0.01) {
      const wk = clamp01(hero.mover.speed / 0.25) * lk;
      if (wk > 0.01) {
        const ph = (flight.walked / 0.16) * Math.PI;
        for (const [S, s] of [['L', 1], ['R', -1]]) {
          for (const [k, tri] of [['F', s > 0 ? 0 : 1], ['M', s > 0 ? 1 : 0], ['H', s > 0 ? 0 : 1]]) {
            const p = ph + tri * Math.PI;
            const sw = Math.sin(p), lift = Math.max(0, Math.cos(p));
            P.r(B['leg' + k + S], -0.12 * lift * wk, -s * 0.3 * sw * wk, s * 0.2 * lift * wk);
          }
        }
        P.t(B.body, 0, 0.01 * Math.abs(Math.sin(ph)) * wk, 0);
      }
    }
    // wings: crisp and folded when landed (the blur takes over in flight)
    R.show('wings', u.wingK < 0.5);
  }

  function update(dt, s) {
    // landed, holding a direction for a moment takes her up again (after a step or two)
    if (flight.mode === 'landed' && s.active && Math.hypot(hero.mover.input.x, hero.mover.input.y) > 0.5 && hero.mover.frozen <= 0) {
      u.walkT += dt;
      if (u.walkT > 0.75) {
        u.walkT = 0;
        takeOff();
      }
    } else u.walkT = 0;
    // Space held: climb (while you play her and she flies)
    flight.climbing = !!(s.active && s.keys.signature && flight.mode === 'fly') || (flight.auto?.climbT > 0);
    if (flight.auto?.climbT > 0) flight.auto.climbT -= dt;
    const flyGoal = flight.mode === 'landed' || (flight.mode === 'landing' && flight.land?.phase === 'settle' && flight.land.t > 0.35) ? 0 : 1;
    u.flyK += (flyGoal - u.flyK) * (1 - Math.exp(-dt * (flyGoal ? 7 : 5)));
    u.buzzT = Math.max(0, u.buzzT - dt);
    const wingGoal = flight.mode === 'landed' ? (u.buzzT > 0 ? 1 : 0) : flight.mode === 'takeoff' ? (flight.lift.t > 0.2 ? 1 : 0) : flight.mode === 'landing' && flight.land?.phase === 'settle' ? (flight.land.t < 0.45 ? 1 : 0) : 1;
    u.wingK += (wingGoal - u.wingK) * (1 - Math.exp(-dt * 14));
    u.beatT += dt * (u.buzzT > 0 ? 30 : 22);
    // antennae springs: lag behind acceleration and climbing, kicked by wobbles
    u.ant.step(dt, 0, -s.acc * 0.35 + flight.vy * 1.2 - flight.wob.pv * 2);
    u.antS.step(dt, 0, flight.wob.rv * 2.5);
    // the follow camera widens a little as she climbs (up to CAM_WIDE at the ceiling), and comes back at cruise height:
    // the controls keep their own zoom for her (playPpu, the wheel); this scales whatever it is now
    if (s.active && !s.frozen && !ctx.controls?.camHold && ctx.controls?.player === hero) {
      const alt = clamp01((flight.bodyY - flight.floorY - FLY.cruise) / (FLY.ceiling - FLY.cruise));
      const goal = 1 - CAM_WIDE * alt * alt * (3 - 2 * alt);
      const base = rig.goal.ppu / u.camF;
      u.camF += (goal - u.camF) * (1 - Math.exp(-dt * 1.2));
      rig.goal.ppu = base * u.camF;
    }
    // climbing, the camera follows half of her height over cruise (polish 1: it rode up with her and the climb didn't
    // read), so she rises in the frame and her pool drops away below her; the controls add the look-ahead
    const above = flight.bodyY - flight.floorY - FLY.cruise;
    const ck = flight.mode === 'fly' ? sstep(0.1, 1.2, above) : 0;
    if (ck > 0.01) s.cam = u.camPt.set(hero.pos.x, flight.bodyY - 0.235 - ck * CAM_CLIMB * above, hero.pos.z);
    else s.cam = null;
    // her downdraught (plants may read hero.air to sway as she passes)
    hero.air.x = hero.pos.x;
    hero.air.y = flight.floorY;
    hero.air.z = hero.pos.z;
    hero.air.k = u.wingK * clamp01(1.2 - (flight.bodyY - flight.floorY - 0.5) / 3.5);
  }

  function draw(s) {
    const x = hero.pos.x, z = hero.pos.z;
    // the wing blur
    blur.draw(rig, u.wingK * (s.frozen && u.frozenWings !== undefined ? u.frozenWings : 1), s.time, Math.floor(u.beatT), 1);
    // the pool: always under her, on what is below (smaller and lighter the higher she is), never over the sea
    const pool = hero.pool;
    const h = Math.max(0, flight.bodyY - flight.floorY - FLY.bodyY);
    const hk = clamp01(h / 10);
    const L = ctx.layout;
    const sea = L?.edgeDist ? clamp01((L.edgeDist(x, z) + 0.3) / 0.8) : 1;
    // a crisp, darker pool in the air (the moss's cushions would swallow a soft one), the kit's soft one landed
    const air = clamp01(h / 0.6);
    // (polish 1: from cruise up it shrinks and fades as she climbs, so the height reads)
    const hc = clamp01((flight.bodyY - flight.floorY - FLY.cruise) / 8);
    const shrink = 1 - 0.42 * hc;
    pool.rx = (0.46 + 0.14 * air) * shrink;
    pool.rz = (0.38 + 0.12 * air) * shrink;
    pool.lean = 0.04;
    pool.solid = 0.6 * air * (1 - 0.5 * hc);
    pool.depth = 1 + POOL_DEEP * air - 0.15 * hk - 0.3 * hc;
    pool.move(x, z, hero.facing, flight.floorY + 0.02, (1 - 0.12 * hk) * (1 - 0.35 * hc) * sea * (hero.shown ? 1 : 0));
  }

  hero = makeHero(ctx, {
    kind: KIND,
    label: 'Bee',
    rig: R,
    scale: 1,
    size: { height: 0.86, radius: FLY.radius, focus: 0.47 },
    basePose: false,
    gait: { cycle: 1e6, runCycle: 1e6, breathPeriod: 2.8 },
    move: { radius: FLY.radius, walk: 0.75, run: FLY.speed },
    pool: { rx: 0.46, rz: 0.38, strength: 1 },
    actions,
    idles: [['rub', 3], ['look', 2], ['loop', 1.4], ['flex', 1.3]],
    pose,
    update,
    draw,
    pick: () => pick(),
    onKey(name, down, s, h, target) {
      if (name === 'signature') {
        // Space: climb while held in flight (update reads s.keys); landed, a press takes off
        if (down && flight.mode === 'landed') takeOff();
        return true;
      }
      if (name === 'second') {
        if (down) doBuzz();
        return true;
      }
      if (name === 'interact') {
        if (!down) return true;
        if (target && !target.beeProxy) return false; // an interactable: the controls' default use
        if (flight.mode === 'landed') {
          takeOff();
          return true;
        }
        if (flight.mode !== 'fly') return true;
        if (target?.beeProxy === 'perch' && target.perch) {
          perchXYZ(target.perch, TMP);
          landOn(TMP.x, TMP.y, TMP.z, target.perch);
          return true;
        }
        const g = groundSpot(TMP);
        if (g) landOn(g.x, g.y, g.z, null);
        else hero.play('nope');
        return true;
      }
      return false;
    },
    onActive(on) {
      if (on && flight) flight.auto = null;
      // the controls set her zoom as they switch to her: start the widening from there
      u.camF = 1;
    },
  });

  // the flight drives the kit's mover
  const mover = hero.mover;
  flight = new Flight(ctx, mover, {
    onLand(perch, x, y, z) {
      hero.play('touchdown');
      // turned away from the view, she turns round on her perch to a three-quarter view (you see her face)
      const toCam = (rig.azimuth * Math.PI) / 180;
      const off = wrapAngle(hero.facing - toCam);
      if (Math.cos(off) < 0.35) mover.faceGoal = toCam + (off >= 0 ? 0.55 : -0.55);
      ev('land', { surface: perch ? perch.kind || 'perch' : world.surfaceAt(x, z), perch: perch?.id ?? null, y });
    },
    onTakeoff(perch) {
      ev('takeoff', { perch: perch?.id ?? null });
    },
    onBump(solid, speed) {
      ev('bump', { what: solid?.kind || (solid?.cap ? 'cap' : 'solid'), id: solid?.id ?? solid?.c?.id ?? null, speed: Math.round(speed * 100) / 100 });
    },
  });
  mover.update = (dt) => flight.update(dt);
  mover.place = (x, z, yaw) => flight.place(x, z, yaw);
  blur = new WingBlur(ctx, R);

  Object.assign(hero.state.user, { flyK: 1, wingK: 1, buzzT: 0, beatT: 0, camF: 1, camPt: new THREE.Vector3(), walkT: 0, ant: new Spring(140, 9, -0.6, 0.6), antS: new Spring(120, 8, -0.5, 0.5) });
  Object.assign(u, hero.state.user);
  hero.state.user = u;
  R.show('lids', false);

  // the hero's extras (docs/tinywood/heroes.md: optional fields the controls read)
  hero.flight = flight;
  hero.playPpu = PLAY.bee; // (polish 1: 24, was 16; a little wider than the walkers, so you see where you fly)
  hero.camY = true;
  hero.callable = true;
  hero.air = { x: 0, y: 0, z: 0, r: 2.2, k: 0 };
  hero.tris = tris;
  Object.defineProperty(hero, 'flying', { get: () => flight.mode !== 'landed' });
  Object.defineProperty(hero, 'landed', { get: () => flight.mode === 'landed' });
  Object.defineProperty(hero, 'perch', { get: () => (flight.mode === 'landed' ? flight.perch : null) });
  hero.landOn = landOn;
  hero.perchOn = (p) => {
    perchXYZ(p, TMP);
    return landOn(TMP.x, TMP.y, TMP.z, p);
  };
  /** stand her on a spot at once (tests, the story): feet at (x, y, z) */
  hero.standOn = (x, y, z, yaw, perch = null) => {
    flight.placeOn(x, y, z, yaw, perch);
    u.flyK = 0;
    u.wingK = 0;
    hero.state.moveK = 0;
  };
  hero.takeOff = takeOff;
  hero.buzz = doBuzz;
  /** G: she flies over to whoever called, and hovers beside them */
  hero.onCall = (leader) => {
    if (!leader?.pos) return false;
    if (flight.mode === 'landed') takeOff();
    const dx = hero.pos.x - leader.pos.x, dz = hero.pos.z - leader.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const gap = 1.7 + (leader.size?.radius ?? 0.3);
    flight.auto = { x: leader.pos.x + (dx / d) * gap, z: leader.pos.z + (dz / d) * gap, stop: 0.35, t: 14, face: leader.pos, climbT: 0 };
    return true;
  };
  const place0 = hero.place;
  hero.place = (x, z, yaw) => {
    place0(x, z, yaw);
    u.flyK = 1;
    u.wingK = 1;
  };
  // hidden: the blur goes too
  const show0 = hero.show;
  hero.show = (on) => {
    show0(on);
    if (!on) blur.hide();
  };
  flight.refreshSolids();
  return hero;
}

