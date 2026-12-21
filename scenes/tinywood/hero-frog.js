import * as THREE from 'three';
import { makeHero, PACE, TAU, clamp, clamp01, sstep, lerp, wrapAngle, insideCollider, Spring } from '../crypt/hero-kit.js';
import { frogModel, KIND, LEG, MOUTH } from './hero-frog-model.js';
import { makeTongue, makeFrogFx, waterHooks } from './hero-frog-fx.js';
import { PLAY } from './characters-controls.js';

// The frog, Tiny Wood's water hero (docs/tinywood/DESIGN.md section 4, notes in docs/tinywood/frog.md): Old Toad's
// grandson, a young leaf-green frog in an acorn-cap hat. Built on the Crypt's hero kit (scenes/crypt/hero-kit.js,
// read only); the body is hero-frog-model.js, the tongue and the little effects hero-frog-fx.js. characters.js
// loads this file: build(ctx) returns the hero (kind 'frog').
//
//   WASD   a run of short hops (each a real jump: crouch, the hind legs kick, he flies with them trailing, lands on
//          his hands and folds them back); Shift long leaps. In the Puddle (L.waterDepthAt) he swims on top with
//          frog kicks, low in the water, rings round him; pushing at the toad's pebble or a dock he climbs out
//   Space  a big jump, up to about 2.2 m, onto whatever surface (world.addSurface) is in reach ahead: caps,
//          pebbles, logs; nothing there: a high hop on the spot. Swimming: he dives (the water dithers over him,
//          bubbles) and comes up when Space is let go, or after a few seconds
//   Q      the tongue: a pink line out to 4.5 m at the nearest world.tongueTargets entry in front of him (or straight
//          ahead), it calls the target's onGrab(hero) and snaps back
//   E      the controls' interact (his front hand reaches; 'talk', 'blow', 'pat', 'reach', 'wave' gestures too)
//   idle   slow blinks, the throat's flutter, a gnat caught, a stretch and a yawn, a croak, a little turn-hop
//
// World events (all with kind 'frog'): 'step' { surface, x, z, run, side: 0 } on every landing, 'land' (the kit's),
// 'hop' { hop, x, z }, 'swim' { on }, 'paddle' { x, z }, 'splash' { x, z, k }, 'dive' { phase: 'down' | 'up', x, z },
// 'tongue' { hit, id, x, y, z }, 'croak' { x, z }, 'gulp' { x, z }.
//
// The hero object adds `frog` (hero.frog: the state and the moves, for the story, the eggs and tests): swimming,
// diving, tongue(target?), jump(), dive(), surface(), croak(), plan.

const SCALE = 1.06; // modelled at 1:1 (0.9 m to the eye tops), shown a touch bigger
const HEIGHT = 0.95; // shown metres to the eye tops (the hat's stalk about 1.0)
const RADIUS = 0.3;
const FOCUS = 0.5;
/** he floats this far under the water level (his feet's reference: the body is posed up into the surface) */
export const SINK = 0.28;
/** the tongue: reach (metres from the mouth), the cone in front (radians either side), the near ring (any side) */
export const TONGUE = { reach: 4.5, cone: 0.8, near: 0.9 };
// hops at play pace (PACE.k 2): length, height of the arc, highest step up, crouch and recovery (seconds)
export const HOPS = {
  // (polish 1: the walking hops and the leaps a touch higher, 0.34 and 0.6 m, were 0.26 and 0.5: tiny at play zoom)
  short: { len: 1.05, H: 0.34, maxUp: 0.65, crouch: 0.05, recover: 0.08, kk: 0, ext: 1 },
  long: { len: 2.45, H: 0.6, maxUp: 0.8, crouch: 0.08, recover: 0.13, kk: 1, ext: 1 },
  big: { len: 1.6, H: 1.0, maxUp: 2.2, crouch: 0.17, recover: 0.28, kk: 1, ext: 1, search: 3.4 },
  pivot: { len: 0.14, H: 0.11, maxUp: 0.3, crouch: 0.03, recover: 0.06, kk: 0, ext: 0.3 },
  climb: { len: 1.0, H: 0.3, maxUp: 1.7, crouch: 0.07, recover: 0.14, kk: 0.5, ext: 0.85 },
  bump: { len: 0, H: 0.07, maxUp: 0.1, crouch: 0.03, recover: 0.2, kk: 0, ext: 0.15 },
};
const GRAV = 24; // the hops' gravity at play pace (snappy)
// swimming: speeds at pace 1 (the kit multiplies by PACE.k), the kick (seconds a cycle; power share; glide push)
export const SWIM = { walk: 1.55, run: 2.2, accel: 7.5, coast: 1.2, period: 0.62, periodRun: 0.46, power: 0.3, glide: 0.42 };
export const DIVE = { depth: 0.8, min: 0.9, max: 4.2, ease: 4.5, needs: 0.42 };
const SIT_SPLAY = 0.72; // the hind legs' turn out in the sit (radians)
const TRAIL_SPLAY = -0.16; // straight back behind him, a little apart
// the root's pitch pivot (bind): near the front feet, so tipping forward lifts the rump over the hands
const HIPJ = [0, 0.27, -0.27];
const PIV = [0, 0.05, 0.3];

const IDLES = [['look', 1.1], ['blink', 2.0], ['gnat', 1.5], ['stretch', 0.9], ['croak', 1.3], ['turn', 0.8]];
const WATER_IDLES = new Set(['look', 'blink', 'croak']);

// ---- the pose record: every number the pose writes, mixed between the sit, hops, swimming and actions ----------
const REC_KEYS = ['rp', 'rr', 'ry', 'rdy', 'rdz', 'cp', 'cy', 'hp', 'hy', 'ht', 'jaw', 'sac', 'aLp', 'aRp', 'aLo', 'aRo', 'fL', 'fR', 'hL', 'hR', 'eL', 'eR', 'sL', 'sR', 'oL', 'oR', 'tL', 'tR', 'dL', 'dR', 'lid', 'eyeDown', 'sq'];
function newRec() {
  const r = {};
  for (const k of REC_KEYS) r[k] = 0;
  return sitRec(r);
}
/** the sit: hind legs folded and turned out, front legs straight down, everything else at rest */
function sitRec(r) {
  for (const k of REC_KEYS) r[k] = 0;
  r.sq = 1;
  r.sL = r.sR = SIT_SPLAY;
  r.oL = r.oR = 0.1;
  return r;
}
function copyRec(a, b) {
  for (const k of REC_KEYS) a[k] = b[k];
  return a;
}
function mixRec(a, b, w) {
  if (w <= 0) return a;
  if (w >= 1) return copyRec(a, b);
  for (const k of REC_KEYS) a[k] += (b[k] - a[k]) * w;
  return a;
}

/**
 * A hop at q: -1..0 the crouch, 0..1 in the air (the share of the flight), 1..2 the recovery after landing.
 * kk 0 a short hop, 1 a long leap or the big jump (the legs reach further, the body stretches more).
 */
function hopRec(r, q, kk = 0, vert = 0, extK = 1) {
  const reachK = (0.78 + 0.22 * kk) * extK;
  const m = 0.35 + 0.65 * extK; // a little hop tips and reaches less
  if (q < 0) {
    const c = sstep(-1, -0.25, q);
    r.rdy = -0.045 * c * (1 + kk * 0.8);
    r.rp = 0.09 * c;
    r.fL = r.fR = -0.22 * c;
    r.hp = -0.06 * c;
    r.eL = r.eR = -0.05 * c;
    r.sq = 1 - 0.07 * c * (1 + kk);
  } else if (q <= 1) {
    const s = q;
    const ext = sstep(0, 0.2, s) * (1 - 0.86 * sstep(0.58, 0.94, s)) * reachK;
    r.eL = r.eR = ext;
    r.sL = r.sR = lerp(SIT_SPLAY, TRAIL_SPLAY, clamp01(ext / reachK));
    r.oL = r.oR = 0.1 * (1 - ext);
    r.tL = r.tR = 0.3 * ext;
    r.rp = (0.4 * sstep(0, 0.25, s) + 0.2 * sstep(0.55, 1, s) - 0.14 * (1 - sstep(0, 0.12, s))) * m;
    r.cp = 0.14 * ext;
    r.hp = (-0.34 * sstep(0, 0.3, s) + 0.14 * sstep(0.6, 1, s)) * m;
    r.aLp = r.aRp = -1.05 * sstep(0.04, 0.38, s) * (1 - 0.42 * sstep(0.6, 1, s)) * m;
    r.aLo = r.aRo = 0.12;
    r.fL = r.fR = 0.32 * sstep(0.5, 1, s) * m;
    r.sq = 1 + 0.06 * sstep(0, 0.15, s) * (1 - sstep(0.3, 0.6, s)); // a stretch off the ground
    if (vert > 0) {
      // straight up (the big jump on the spot): nose up and legs hanging down behind him, then levelling to land
      r.rp = lerp(r.rp, -0.75 * sstep(0, 0.15, s) * (1 - sstep(0.4, 0.85, s)) + 0.35 * sstep(0.7, 1, s), vert);
      r.aLp = r.aRp = lerp(r.aLp, -0.5 - 0.6 * sstep(0.5, 1, s), vert);
      r.aLo = r.aRo = lerp(r.aLo, 0.45 * (1 - sstep(0.5, 1, s)), vert);
    }
  } else {
    const k = sstep(1, 2, q);
    const fold = 1 - sstep(1, 1.55, q);
    r.rp = 0.6 * m * (1 - sstep(1, 1.75, q));
    r.hp = -0.2 * m * (1 - k);
    r.aLp = r.aRp = -0.61 * m * fold;
    r.aLo = r.aRo = 0.12 * fold;
    r.fL = r.fR = 0.32 * m * (1 - k);
    r.eL = r.eR = 0.12 * reachK * fold;
    r.sL = r.sR = lerp(SIT_SPLAY, TRAIL_SPLAY, 0.12 * fold);
  }
  return r;
}

/**
 * Swimming at kick phase ph (0..1: 0-0.3 the power stroke, the legs kick back and close; then the glide with them
 * trailing; from 0.55 they draw up, knees wide). stroke 0..1: how much he kicks (0 floats, legs hanging, paddling
 * now and then); under 0..1 how far into a dive (the body levels out lower, the arms tuck in).
 */
function swimRec(r, ph, stroke, t, under = 0) {
  const ext = ph < 0.3 ? sstep(0, 0.3, ph) : ph < 0.55 ? 1 : 1 - 0.78 * sstep(0.55, 1, ph);
  const splay = ph < 0.3 ? lerp(1.15, -0.12, sstep(0, 0.3, ph)) : ph < 0.55 ? -0.12 : lerp(-0.12, 1.15, sstep(0.55, 0.92, ph));
  const drift = Math.sin(t * 1.3);
  r.rp = 0.5 + 0.06 * stroke * Math.sin(ph * TAU) + 0.04 * under;
  r.rdy = -0.2 - 0.012 * drift * (1 - stroke);
  r.cp = 0.12;
  r.hp = -0.34 + 0.05 * under;
  r.eL = r.eR = lerp(0.46 + 0.05 * drift, ext, stroke);
  r.sL = lerp(0.78 + 0.08 * drift, splay, stroke);
  r.sR = lerp(0.78 - 0.08 * drift, splay, stroke);
  r.oL = r.oR = lerp(0.3, 0.06, stroke);
  r.tL = r.tR = 0.22 * r.eL;
  r.dL = r.dR = 0.5 * r.eL; // the kick stays under the surface: the legs trail a little down
  r.aLp = r.aRp = lerp(0.45 + 0.1 * Math.sin(t * 1.9), 1.15, Math.max(stroke, under));
  r.aLo = r.aRo = 0.28;
  r.fL = r.fR = -0.45;
  return r;
}

/** the joints of one hind leg from ext (0 the sit fold, 1 straight back), splay (turned out), roll, toes */
function leg(P, B, S, sd, ext, splay, roll, toes, dip) {
  P.r(B['leg' + S], 0, sd * splay, sd * roll);
  P.r(B['thigh' + S], LEG.thigh * ext - dip, 0, 0);
  P.r(B['shin' + S], LEG.shin * ext, 0, 0);
  P.r(B['foot' + S], LEG.foot * ext, 0, 0);
  P.r(B['toes' + S], LEG.toes * ext + toes, 0, 0);
}
function writeRec(P, B, r) {
  const a = r.rp;
  const qy = PIV[1] - HIPJ[1], qz = PIV[2] - HIPJ[2];
  const c = Math.cos(a), sn = Math.sin(a);
  const sq = 1 - r.sq; // + squashed, - stretched
  P.r(B.hips, a, r.ry, r.rr);
  P.t(B.hips, 0, qy - (qy * c - qz * sn) + r.rdy - sq * 0.27, qz - (qy * sn + qz * c) + r.rdz);
  P.s(B.hips, 1 + sq * 0.55, r.sq, 1 + sq * 0.32);
  P.r(B.chest, r.cp, r.cy, 0);
  P.r(B.head, r.hp, r.hy, r.ht);
  P.r(B.jaw, r.jaw * 0.62, 0, 0);
  const sac = Math.max(0, r.sac);
  P.s(B.throat, 1 + 0.95 * sac, 1 + 1.1 * sac, 1 + 0.8 * sac);
  P.t(B.throat, 0, -0.035 * sac, 0.05 * sac);
  P.r(B.armL, r.aLp, 0, r.aLo);
  P.r(B.armR, r.aRp, 0, -r.aRo);
  P.r(B.foreL, r.fL, 0, 0);
  P.r(B.foreR, r.fR, 0, 0);
  P.r(B.handL, r.hL, 0, 0);
  P.r(B.handR, r.hR, 0, 0);
  leg(P, B, 'L', 1, r.eL, r.sL, r.oL, r.tL, r.dL);
  leg(P, B, 'R', -1, r.eR, r.sR, r.oR, r.tR, r.dR);
  P.r(B.lidL, r.lid * 1.32, 0, 0);
  P.r(B.lidR, r.lid * 1.32, 0, 0);
  P.t(B.eyeL, 0, -0.05 * r.eyeDown, -0.012 * r.eyeDown);
  P.t(B.eyeR, 0, -0.05 * r.eyeDown, -0.012 * r.eyeDown);
}

const bump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)));
const easeOut = (k) => 1 - (1 - k) * (1 - k);
const easeIn = (k) => k * k;

// ---- the hero ------------------------------------------------------------------------------------------------

export async function build(ctx) {
  const { world, env } = ctx;
  const L = ctx.layout;
  const { R, M, tris } = frogModel();
  const B = R.index;
  const tongue = makeTongue(ctx);
  const ffx = makeFrogFx(ctx);
  const W = waterHooks(ctx);
  const pk = () => Math.sqrt((PACE.k || 2) / 2); // hops scale with the pace: lengths up, times down by its root

  // ---- the frog's state ----
  const F = {
    moving: false, // true while his own step runs (the swim surface below exists only for him)
    inp: new THREE.Vector2(),
    run: false,
    mode: 'land', // 'land' | 'swim'
    swimK: 0,
    hop: null, // { kind, phase: 'crouch' | 'air' | 'land', t, yaw, yaw0, plan, target, crouchT, recoverT, kk }
    bigReq: false,
    turnReq: null,
    blockedT: 0,
    kick: { ph: 0, on: false, n: 0 },
    floatT: 1,
    dive: { on: false, t: 0, held: false, depth: 0, goal: 0, up: false, bubbleT: 0 },
    tongue: { on: false, t: 0, phase: 0, target: null, aim: new THREE.Vector3(), root: new THREE.Vector3(), tip: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), len: 0, ext: 0, outT: 0.1, holdT: 0.05, backT: 0.12, hit: false, reel: null, gulp: false, fake: false },
    gnat: { on: false, pos: new THREE.Vector3(), caught: false, a0: 0 },
    mouth: new THREE.Vector3(),
    mouthT: -1,
    sq: new Spring(240, 12, -0.3, 0.35),
    hatX: new Spring(150, 8, -0.5, 0.5),
    hatZ: new Spring(150, 8, -0.4, 0.4),
    prevY: 0,
    prevVy: 0,
    cam: new THREE.Vector3(),
    level: null,
  };
  const rec = newRec();
  const tmpRec = newRec();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();

  // ---- the swim surface: while his own step runs, deep water is a floor at the level minus SINK (minus the dive) ----
  // open water: the water module's own (not over the pebble, the docks' piers or the bank), else the plan's
  const levelAt = (x, z) => {
    const w = ctx.modules?.water;
    return w?.levelAt ? w.levelAt(x, z) : L?.waterLevelAt?.(x, z) ?? null;
  };
  const swimSurface = (x, z) => {
    if (!F.moving || !L) return null;
    const lev = levelAt(x, z);
    if (lev === null || lev === undefined) return null;
    const bed = world.heightAt(x, z);
    if (lev - bed < 0.06) return null;
    let y = lev - SINK - F.dive.depth;
    if (F.dive.depth > 0.001 && y < bed + 0.12) y = bed + 0.12; // under: he skims the bed in the shallows
    if (y <= bed + 0.015) return null;
    return y;
  };
  world.addSurface(swimSurface, 'water');

  /** water depth and level where he is (null when dry) */
  const waterAt = (x, z) => {
    const lev = levelAt(x, z);
    if (lev === null || lev === undefined) return null;
    const d = lev - world.heightAt(x, z);
    return d > 0 ? { lev, d } : null;
  };

  // ---- where a hop may land: walkable, not inside anything (a surface on top of a collider is fine) ----
  // the colliders he stands in now (his own soft one from the controls, a stem he sits over): never in his way
  const under = [];
  function fillUnder() {
    under.length = 0;
    for (const c of world.colliders) if (c.enabled !== false && insideCollider(c, hero.pos.x, hero.pos.z, -0.02)) under.push(c);
  }
  function blockedAt(x, z, h) {
    const ground = world.heightAt(x, z);
    for (const c of world.colliders) {
      if (c.enabled === false || under.includes(c)) continue;
      if (!insideCollider(c, x, z, RADIUS * 0.7)) continue;
      if (c.top !== undefined && h >= c.top - 0.15) continue; // standing on its top
      if (h > ground + 0.3) continue; // a surface over it (a cap over its stem, the pebble's top)
      return true;
    }
    return false;
  }
  function landable(x, z, h) {
    const b = world.bounds;
    if (b && (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1)) return false;
    if (!world.walkable(x, z)) return false;
    return !blockedAt(x, z, h);
  }

  /** the arc for a hop from here to (x1, y1, z1), launched at least as hard as a hop of height Hb */
  function arc(x1, y1, z1, Hb, clear = 0.22) {
    const m = hero.mover;
    const g = GRAV * (PACE.k / 2);
    const x0 = m.pos.x, z0 = m.pos.z, y0 = m.y;
    const r = y1 - y0;
    let vy = Math.sqrt(2 * g * Hb);
    if (r > 0) vy = Math.max(vy, Math.sqrt(2 * g * (r + clear)));
    const T = (vy + Math.sqrt(Math.max(0, vy * vy - 2 * g * r))) / g;
    const H = (g * T * T) / 8;
    const dist = Math.hypot(x1 - x0, z1 - z0);
    return { x0, z0, y0, x1, z1, y1, H, T, dist, rise: r };
  }

  /** plan an ordinary hop of `kind` along yaw: the furthest free spot up to its length, never through a wall */
  function planHop(kind, yaw) {
    const K = HOPS[kind];
    const m = hero.mover;
    const len = K.len * pk();
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const x0 = m.pos.x, z0 = m.pos.z, y0 = m.y;
    fillUnder();
    const samples = [];
    for (let d = 0.1; d <= len + 1e-6; d += 0.09) {
      const x = x0 + dx * d, z = z0 + dz * d;
      const h = world.standHeight(x, z, y0 + K.maxUp - 0.6);
      if (h > y0 + K.maxUp + 0.01) break; // a wall, or a step too high for this hop
      const ok = landable(x, z, h);
      if (!ok && (blockedAt(x, z, h) || !world.walkable(x, z))) break;
      samples.push({ d, x, z, h, ok });
    }
    let best = null;
    for (let i = samples.length - 1; i >= 0; i--) if (samples[i].ok) { best = samples[i]; break; }
    if (!best) return null;
    let p = arc(best.x, best.h, best.z, K.H);
    // nothing in between may stand above the arc: land on top of it (or just before it)
    for (let i = 0; i < samples.length && samples[i] !== best; i++) {
      const sm = samples[i];
      const s = sm.d / Math.max(1e-3, best.d);
      const y = p.y0 + p.rise * s + 4 * p.H * s * (1 - s);
      if (sm.h > y - 0.04) {
        const j = sm.ok ? i : i - 1;
        if (j < 0) return null;
        p = arc(samples[j].x, samples[j].h, samples[j].z, K.H);
        break;
      }
    }
    return p;
  }

  /** the big jump: the nearest surface up to 2.2 m above him within reach ahead (a few rays), else straight up */
  function planBig(yaw, forward) {
    const K = HOPS.big;
    const m = hero.mover;
    const x0 = m.pos.x, z0 = m.pos.z, y0 = m.y;
    fillUnder();
    const reach = K.search * pk();
    let best = null, bs = Infinity;
    for (const off of [0, 0.2, -0.2, 0.42, -0.42]) {
      const a = yaw + off, dx = Math.sin(a), dz = Math.cos(a);
      for (let d = 0.3; d <= reach + 1e-6; d += 0.1) {
        const x = x0 + dx * d, z = z0 + dz * d;
        const h = world.standHeight(x, z, y0 + K.maxUp - 0.6);
        if (h > y0 + K.maxUp + 0.01) break; // too high a wall: nothing beyond it
        if (h < y0 + 0.3) continue; // not up on anything
        if (h < world.heightAt(x, z) + 0.15 && h < y0 + 0.9) continue; // only a rise of the moss: a hop will do
        if (!landable(x, z, h)) continue;
        // a little way onto it if there is room at the same height (not on the very edge)
        let tx = x, tz = z, th = h;
        const ix = x + dx * 0.28, iz = z + dz * 0.28, ih = world.standHeight(ix, iz, y0 + K.maxUp - 0.6);
        if (Math.abs(ih - h) < 0.08 && landable(ix, iz, ih)) {
          tx = ix;
          tz = iz;
          th = ih;
        }
        const sc = Math.abs(off) * 2.4 + d * 0.25 - (h - y0) * 0.05;
        if (sc < bs) {
          bs = sc;
          best = { x: tx, z: tz, y: th };
        }
        break;
      }
    }
    if (best) return arc(best.x, best.y, best.z, 0.6, 0.5); // up and over onto it, high enough to read as a big jump
    if (forward) {
      const p = planHop('big', yaw);
      if (p) {
        const q = arc(p.x1, p.y1, p.z1, K.H);
        return q;
      }
    }
    return arc(x0, world.standHeight(x0, z0, y0 + 0.1), z0, K.H);
  }

  /** climbing out of the water: a ledge (a pebble, a dock) close ahead along yaw, low enough to hop up onto */
  function planClimb(yaw) {
    const m = hero.mover;
    const y0 = m.y;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    fillUnder();
    // only from open water (nothing overhead here)
    const here = world.standHeight(m.pos.x, m.pos.z, y0 + 1.1);
    if (here > y0 + 0.2) return null;
    for (const d of [0.45, 0.7, 0.95]) {
      const x = m.pos.x + dx * d, z = m.pos.z + dz * d;
      const h = world.standHeight(x, z, y0 + HOPS.climb.maxUp - 0.6);
      if (h <= y0 + 0.3 || h > y0 + HOPS.climb.maxUp) continue;
      if (!landable(x, z, h)) continue;
      const ix = x + dx * 0.3, iz = z + dz * 0.3, ih = world.standHeight(ix, iz, y0 + HOPS.climb.maxUp - 0.6);
      const ok = Math.abs(ih - h) < 0.1 && landable(ix, iz, ih);
      return arc(ok ? ix : x, ok ? ih : h, ok ? iz : z, HOPS.climb.H, 0.25);
    }
    return null;
  }

  function startHop(kind, yaw, plan = null) {
    const K = HOPS[kind];
    const tk = 1 / pk();
    F.hop = { kind, phase: 'crouch', t: 0, yaw, yaw0: hero.mover.facing, plan, crouchT: K.crouch * tk, recoverT: K.recover * tk, kk: K.kk, T: 0.3 };
    const a = hero.state.act;
    if (a && a.def.cancelOnMove) a.t = Math.max(a.t, a.dur - 0.2);
  }

  function launch(h) {
    const m = hero.mover;
    let p = h.plan;
    if (p && h.kind === 'climb') p = arc(p.x1, p.y1, p.z1, HOPS.climb.H, 0.25); // from where he is now
    if (!p) {
      if (h.kind === 'big') p = planBig(h.yaw, F.inp.lengthSq() > 0.04);
      else if (h.kind === 'bump') p = arc(m.pos.x, m.y, m.pos.z, HOPS.bump.H);
      else p = planHop(h.kind, h.yaw);
    }
    if (!p || (h.kind !== 'big' && h.kind !== 'pivot' && h.kind !== 'bump' && p.dist < 0.05 && Math.abs(p.rise) < 0.05)) {
      // nowhere to go (a wall, the rim, deep water for the others' sake...): a little bump in place, then a pause
      F.blockedT = 0.35;
      h.kind = 'bump';
      p = arc(m.pos.x, m.y, m.pos.z, HOPS.bump.H);
      h.kk = 0;
      h.recoverT = HOPS.bump.recover;
    }
    h.yaw0 = m.facing;
    m.jump(p);
    m.facing = h.yaw0; // the kit's jump snaps him round: he turns over the first part of the flight instead
    h.plan = p;
    h.T = p.T;
    h.vert = h.kind === 'big' ? clamp01(1 - p.dist / Math.max(0.5, 1.4 * p.H)) : 0;
    h.phase = 'air';
    h.t = 0;
    F.hatX.v -= 2.2 + 2.2 * h.kk;
    world.emit('hop', { kind: KIND, hop: h.kind, x: m.pos.x, z: m.pos.z });
  }

  // ---- the tongue -------------------------------------------------------------------------------------------------
  const tp = (t, out) => {
    const p = typeof t.getPos === 'function' ? t.getPos() : t.pos;
    if (!p) return out.set(0, -999, 0);
    if (Array.isArray(p)) return out.set(p[0], p[1], p[2]);
    return out.copy(p);
  };
  /** where the mouth is this step (from the last drawn frame when fresh, else from his feet and facing) */
  function mouthNow(out) {
    if (F.mouthT >= 0 && hero.state.time - F.mouthT < 0.1) return out.copy(F.mouth);
    const m = hero.mover, f = m.facing;
    return out.set(m.pos.x + Math.sin(f) * 0.52, m.pos.y + 0.58, m.pos.z + Math.cos(f) * 0.52);
  }
  function pickTongue() {
    const root = mouthNow(v1);
    const f = hero.mover.facing;
    let best = null, bs = Infinity;
    for (const t of world.tongueTargets || []) {
      if (!t || t.enabled === false) continue;
      if (t.who && !t.who.includes(KIND)) continue;
      tp(t, v2);
      const dx = v2.x - root.x, dy = v2.y - root.y, dz = v2.z - root.z;
      const dh = Math.hypot(dx, dz);
      const d = Math.hypot(dh, dy) - (t.r ?? 0.3);
      if (d > TONGUE.reach) continue;
      const ang = dh < 1e-3 ? 0 : Math.abs(wrapAngle(Math.atan2(dx, dz) - f));
      if (ang > TONGUE.cone && !(dh < TONGUE.near && ang < 2.2)) continue;
      const sc = Math.max(0, d) * (1 + ang * 0.8);
      if (sc < bs) {
        bs = sc;
        best = t;
      }
    }
    return best;
  }
  /** fire the tongue: at a target (an entry like world.tongueTargets'), null straight ahead, undefined the nearest */
  function fireTongue(target = undefined) {
    const T = F.tongue;
    if (T.on || F.dive.depth > 0.25) return false;
    if (target === undefined) target = pickTongue();
    const root = mouthNow(T.root);
    const f = hero.mover.facing;
    if (target) tp(target, T.aim);
    else {
      // straight ahead, a little up, stopped by the first thing in the way
      let d = TONGUE.reach;
      const dx = Math.sin(f), dz = Math.cos(f);
      fillUnder();
      for (let s = 0.3; s < TONGUE.reach; s += 0.15) {
        const x = root.x + dx * s, z = root.z + dz * s, y = root.y + s * 0.12;
        let hit = false;
        for (const c of world.colliders) {
          if (c.enabled === false || under.includes(c)) continue;
          if ((c.top === undefined || c.top > y) && insideCollider(c, x, z, 0)) {
            hit = true;
            break;
          }
        }
        if (hit || world.standHeight(x, z, y) > y) {
          d = s;
          break;
        }
      }
      T.aim.set(root.x + dx * d, root.y + d * 0.12, root.z + dz * d);
    }
    T.on = true;
    T.t = 0;
    T.phase = 0;
    T.target = target || null;
    T.fake = !!target?.fake;
    T.hit = false;
    T.reel = null;
    T.gulp = !!target?.gulp;
    T.len = Math.min(TONGUE.reach + (target?.r ?? 0), T.aim.distanceTo(root));
    T.outT = 0.06 + T.len * 0.02;
    T.holdT = 0.05;
    T.backT = 0.08 + T.len * 0.024;
    T.dir.subVectors(T.aim, root).normalize();
    // turn to it (on the ground)
    if (target && !hero.mover.air && F.mode === 'land') hero.mover.faceGoal = Math.atan2(T.aim.x - hero.pos.x, T.aim.z - hero.pos.z);
    return true;
  }
  function stepTongue(dt) {
    const T = F.tongue;
    if (!T.on) return;
    T.t += dt;
    const root = mouthNow(T.root);
    if (T.phase === 0) {
      if (T.target) tp(T.target, T.aim); // it homes in on a moving target (the bluebottle)
      T.len = Math.min(TONGUE.reach + (T.target?.r ?? 0) + 0.3, T.aim.distanceTo(root));
      T.ext = T.len * easeOut(clamp01(T.t / T.outT));
      if (T.t >= T.outT) {
        T.phase = 1;
        T.t = 0;
        let res;
        if (T.target) {
          T.hit = true;
          try {
            res = T.target.onGrab?.(hero, { x: T.aim.x, y: T.aim.y, z: T.aim.z });
          } catch (e) {
            console.error(`[tinywood] tongue target "${T.target.id}" failed:`, e);
          }
          if (res && res.isObject3D) T.reel = res;
          else if (res?.reel?.isObject3D) T.reel = res.reel;
          if (res?.gulp) T.gulp = true;
        }
        if (!T.fake) world.emit('tongue', { kind: KIND, hit: T.hit, id: T.target?.id ?? null, x: T.aim.x, y: T.aim.y, z: T.aim.z });
      }
    } else if (T.phase === 1) {
      T.ext = T.len;
      if (T.t >= T.holdT) {
        T.phase = 2;
        T.t = 0;
      }
    } else {
      T.ext = T.len * (1 - easeIn(clamp01(T.t / T.backT)));
      if (T.t >= T.backT) {
        T.on = false;
        T.ext = 0;
        if (T.reel) T.target?.onCaught?.(hero);
        T.reel = null;
        if (T.gulp && (!hero.state.act || hero.state.act.name === 'gnat' || hero.state.act.def.cancelOnMove)) hero.play('gulp');
        T.target = null;
      }
    }
    T.dir.subVectors(T.aim, root).normalize();
  }

  // ---- diving ---------------------------------------------------------------------------------------------------
  function startDive() {
    const m = hero.mover;
    const w = waterAt(m.pos.x, m.pos.z);
    if (!w || w.d < SINK + DIVE.needs) return false;
    const D = F.dive;
    D.on = true;
    D.t = 0;
    D.held = true;
    D.up = false;
    D.goal = Math.min(DIVE.depth, w.d - SINK - 0.16);
    D.bubbleT = 0.3;
    ffx.splash(hero.fx, m.pos.x, w.lev, m.pos.z, 0.45);
    W.splash(m.pos.x, m.pos.z, 0.5);
    world.emit('splash', { kind: KIND, x: m.pos.x, z: m.pos.z, k: 0.5 });
    world.emit('dive', { kind: KIND, phase: 'down', x: m.pos.x, z: m.pos.z });
    return true;
  }
  function stepDive(dt) {
    const D = F.dive;
    if (!D.on) {
      D.depth = Math.max(0, D.depth - dt * 2);
      return;
    }
    const m = hero.mover;
    D.t += dt;
    if (!hero.state.keys.signature) D.held = false;
    if (!D.up && ((!D.held && D.t > DIVE.min) || D.t > DIVE.max || F.mode !== 'swim')) {
      D.up = true;
      D.goal = 0;
    }
    D.depth += (D.goal - D.depth) * (1 - Math.exp(-dt * DIVE.ease));
    if (D.up && D.depth < 0.012) {
      D.depth = 0;
      D.on = false;
      const w = waterAt(m.pos.x, m.pos.z);
      if (w) {
        ffx.splash(hero.fx, m.pos.x, w.lev, m.pos.z, 0.3);
        W.ripple(m.pos.x, m.pos.z, 0.8);
      }
      world.emit('dive', { kind: KIND, phase: 'up', x: m.pos.x, z: m.pos.z });
      W.diver(KIND, null);
      return;
    }
    // bubbles from his nostrils, up to the surface (a ring where they pop)
    const w = waterAt(m.pos.x, m.pos.z);
    if (w && D.depth > 0.15) {
      D.bubbleT -= dt;
      if (D.bubbleT <= 0) {
        D.bubbleT = 0.3 + Math.random() * 0.45;
        mouthNow(v1);
        ffx.bubble(hero.fx, v1.x, v1.y + 0.06, v1.z, w.lev);
        if (Math.random() < 0.4) W.ripple(v1.x, v1.z, 0.18);
      }
      // the patch where the view meets him through the surface: seen from 30 degrees up, something d under the
      // water shows d / tan(30) nearer the camera than the point above it
      const sh = 1.73 * Math.max(0, w.lev - (m.pos.y + 0.22));
      const az = (ctx.rig.azimuth * Math.PI) / 180;
      W.diver(KIND, { x: m.pos.x + Math.sin(az) * sh + Math.sin(m.facing) * 0.15, z: m.pos.z + Math.cos(az) * sh + Math.cos(m.facing) * 0.15, r: 0.85, depth: clamp01(D.depth / (DIVE.depth * 0.7)) });
    }
  }

  // ---- landings ----------------------------------------------------------------------------------------------------
  function landed(e) {
    const m = hero.mover;
    const x = m.pos.x, z = m.pos.z;
    const surface = world.surfaceAt(x, z);
    const sp = e.speed || 0;
    const h = F.hop;
    const kind = h?.kind || 'fall';
    m.vel.set(0, 0, 0);
    // the squash: a short hop a little, the big jump a lot
    F.sq.v += Math.min(3.4, 0.35 + sp * 0.32) * (kind === 'big' ? 1.6 : kind === 'pivot' || kind === 'bump' ? 0.3 : 1);
    F.hatX.v += Math.min(4, sp * 0.6);
    const w = waterAt(x, z);
    const inWater = w && w.d > SINK + 0.015 && m.y < w.lev - 0.1;
    if (kind !== 'bump') world.emit('step', { kind: KIND, surface, x, z, run: kind === 'long' || kind === 'big', side: 0, land: true, hop: kind });
    if (inWater) {
      const k = clamp(sp / 5, 0.4, 1.5);
      ffx.splash(hero.fx, x, w.lev, z, k);
      W.splash(x, z, k);
      world.emit('splash', { kind: KIND, x, z, k });
    } else if (w) {
      // shallow water: a little splash and a ring
      ffx.splash(hero.fx, x, w.lev, z, 0.25);
      W.ripple(x, z, 0.6);
    } else if (kind !== 'bump') {
      // a ring of flecks round him on every landing (polish 1), bigger for the leaps and the big jump
      const big = kind === 'long' || kind === 'big' || kind === 'fall';
      const sf = m.y > world.heightAt(x, z) + 0.3 ? (surface === 'fungus' ? 'fungus' : 'wood') : surface;
      if (kind !== 'pivot' && hero.fx.ring) hero.fx.ring(sf, x, m.y, z, big ? 9 : 6, big ? 1 : 0.75);
      else hero.fx.step?.(surface, x, m.y, z, big ? 1 : 0.3, null);
    }
    if (h) {
      h.phase = 'land';
      h.t = 0;
    }
  }

  // ---- the actions: gestures, idles and the moves' stills (rec: what they add to the pose record) -----------------
  const ACT = {
    interact: {
      dur: 0.8, freeze: 0.45, in: 0.15, out: 0.3,
      rec(r, a) {
        const w = a.w;
        r.aRp += -1.05 * w;
        r.fR += -0.35 * w;
        r.hR += 0.3 * w;
        r.rp += -0.08 * w;
        r.hp += 0.08 * w;
      },
    },
    reach: null, // = interact (below)
    pat: {
      dur: 1.0, freeze: 0.6, in: 0.15, out: 0.25,
      rec(r, a) {
        const w = a.w;
        const tap = Math.max(0, Math.sin(a.t * 14)) * sstep(0.2, 0.3, a.t) * (1 - sstep(0.7, 0.8, a.t));
        r.aRp += (-0.8 + 0.25 * tap) * w;
        r.fR += -0.2 * w;
        r.rp += 0.04 * w;
        r.hp += 0.1 * w;
      },
    },
    talk: {
      dur: 2.2, freeze: 0, in: 0.2, out: 0.3,
      rec(r, a) {
        const w = a.w;
        r.jaw += 0.32 * Math.max(0, Math.sin(a.t * 11)) * w;
        r.hp += (-0.08 + 0.05 * Math.sin(a.t * 5.5)) * w;
        r.ht += 0.08 * Math.sin(a.t * 2.3) * w;
        r.sac += 0.15 * Math.max(0, Math.sin(a.t * 11 + 1)) * w;
      },
    },
    blow: {
      // a deep breath (the vocal sac swells) and a puff (the mouth opens and it empties): a dandelion clock
      dur: 1.7, freeze: 1.2, in: 0.15, out: 0.3,
      rec(r, a) {
        const t = a.t;
        const fill = sstep(0.1, 0.8, t) * (1 - sstep(0.85, 1.05, t));
        r.sac += 0.85 * fill;
        r.jaw += 0.35 * bump(t, 0.85, 1.35);
        r.hp += -0.22 * sstep(0.1, 0.8, t) * (1 - sstep(1.2, 1.6, t)) + 0.08 * bump(t, 0.85, 1.3);
        r.rp += -0.06 * fill;
        r.lid += 0.5 * fill;
      },
    },
    wave: {
      dur: 1.6, freeze: 0.9, in: 0.3, out: 0.35,
      rec(r, a) {
        const w = a.w;
        const wv = Math.sin(a.t * 11) * sstep(0.25, 0.4, a.t);
        r.aRp += -2.2 * w;
        r.aRo += 0.55 * w;
        r.fR += (-0.5 + 0.35 * wv) * w;
        r.rp += -0.12 * w;
        r.rr += -0.06 * w;
        r.hp += -0.1 * w;
      },
    },
    nod: {
      dur: 0.7, freeze: 0.4, in: 0.15, out: 0.2,
      rec(r, a) {
        r.hp += 0.28 * Math.sin(a.k * TAU) * a.w;
      },
    },
    shrug: {
      dur: 1.1, freeze: 0.6, in: 0.2, out: 0.35,
      rec(r, a) {
        const w = a.w;
        r.aLo += 0.45 * w;
        r.aRo += 0.45 * w;
        r.aLp += -0.3 * w;
        r.aRp += -0.3 * w;
        r.ht += 0.2 * w;
        r.jaw += 0.12 * w;
      },
    },
    bow: {
      dur: 1.5, freeze: true, in: 0.35, out: 0.45,
      rec(r, a) {
        const w = a.w;
        r.rp += 0.28 * w;
        r.hp += 0.3 * w;
        r.lid += 0.6 * w;
      },
    },
    look: undefined, // the kit's (the head turns: s.look, applied in the pose)
    blink: {
      // a slow, contented blink: the lids roll down, hold, roll up
      dur: 1.4, cancelOnMove: true, in: 0.05, out: 0.05,
      rec(r, a) {
        r.lid = Math.max(r.lid, sstep(0.05, 0.45, a.t) * (1 - sstep(0.8, 1.3, a.t)));
        r.eyeDown += 0.35 * bump(a.t, 0.2, 1.1);
      },
    },
    gulp: {
      // swallowing: frogs press their eyes down into the head to push food down
      dur: 0.7, freeze: 0, in: 0.05, out: 0.15,
      start() {
        world.emit('gulp', { kind: KIND, x: hero.pos.x, z: hero.pos.z });
      },
      rec(r, a) {
        const k = bump(a.t, 0.0, 0.5);
        r.eyeDown += k;
        r.lid = Math.max(r.lid, 0.8 * k);
        r.sac += 0.2 * bump(a.t, 0.25, 0.65);
        r.hp += 0.06 * k;
      },
    },
    croak: {
      // ribbit-ribbit: the vocal sac balloons twice under his chin
      dur: 1.8, cancelOnMove: true, in: 0.1, out: 0.2,
      start(a) {
        a.data.said = false;
      },
      update(dt, a) {
        if (!a.data.said && a.t > 0.2) {
          a.data.said = true;
          world.emit('croak', { kind: KIND, x: hero.pos.x, z: hero.pos.z });
        }
      },
      rec(r, a) {
        const t = a.t;
        const p = Math.pow(bump(t, 0.15, 0.7), 0.7) + Math.pow(bump(t, 0.85, 1.45), 0.7);
        r.sac += 1.0 * p;
        r.cp += -0.04 * p;
        r.hp += -0.12 * sstep(0.05, 0.25, t) * (1 - sstep(1.5, 1.8, t));
        r.lid = Math.max(r.lid, 0.4 * sstep(0.05, 0.3, t) * (1 - sstep(1.4, 1.75, t)));
        r.rdy += 0.008 * p;
      },
    },
    stretch: {
      // one hind leg out behind him, toes spread, held; back in; then a yawn
      dur: 3.0, cancelOnMove: true, in: 0.1, out: 0.2,
      start(a) {
        a.data.side = Math.random() < 0.5 ? 1 : -1;
      },
      rec(r, a) {
        const t = a.t;
        const out = sstep(0.1, 0.7, t) * (1 - sstep(1.5, 1.95, t));
        if (a.data.side > 0) {
          r.eL += 0.82 * out;
          r.sL += (0.1 - SIT_SPLAY) * 0.6 * out;
          r.tL += 0.5 * out;
          r.rr += -0.07 * out;
        } else {
          r.eR += 0.82 * out;
          r.sR += (0.1 - SIT_SPLAY) * 0.6 * out;
          r.tR += 0.5 * out;
          r.rr += 0.07 * out;
        }
        r.rp += 0.1 * out;
        const yawn = bump(t, 2.0, 2.9);
        r.jaw += 0.75 * yawn;
        r.hp += -0.25 * yawn;
        r.lid = Math.max(r.lid, 0.75 * yawn);
      },
    },
    gnat: {
      // a gnat dances in; he watches it, his head following; the tongue flicks; a gulp
      dur: 3.4, cancelOnMove: true, in: 0.2, out: 0.3,
      start(a, s) {
        if (F.mode !== 'land' || F.tongue.on) {
          a.t = a.dur;
          return;
        }
        F.gnat.on = true;
        F.gnat.caught = false;
        F.gnat.a0 = (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.4);
        a.data.fired = false;
      },
      update(dt, a) {
        if (!F.gnat.on) return;
        gnatAt(a.t, F.gnat.pos);
        if (!a.data.fired && a.t > 2.05) {
          a.data.fired = true;
          fireTongue({ id: 'gnat', fake: true, gulp: true, r: 0.02, pos: F.gnat.pos, onGrab: () => (F.gnat.caught = true) });
        }
      },
      end() {
        F.gnat.on = false;
      },
      rec(r, a, s) {
        if (!F.gnat.on) return;
        // the head (and a little of the body) turns after the gnat
        const m = hero.mover;
        const dx = F.gnat.pos.x - m.pos.x, dz = F.gnat.pos.z - m.pos.z;
        const yaw = clamp(wrapAngle(Math.atan2(dx, dz) - m.facing), -0.9, 0.9);
        const pitch = -clamp(Math.atan2(F.gnat.pos.y - (m.pos.y + 0.6), Math.hypot(dx, dz)), -0.4, 0.6);
        r.hy += yaw * 0.55 * a.w;
        r.ry += yaw * 0.22 * a.w;
        r.hp += pitch * 0.55 * a.w;
      },
    },
    turn: {
      dur: 0.5, cancelOnMove: true, in: 0.05, out: 0.05,
      start(a) {
        if (F.mode !== 'land') {
          a.t = a.dur;
          return;
        }
        F.turnReq = wrapAngle(hero.mover.facing + (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.7));
      },
    },
    // ---- the moves as stills (hero.pose(name, phase); live they run from the state machine, not as actions) ----
    hop: { dur: 0.45, rec: (r, a, s) => stillHop(r, a.k, 0, HOPS.short.H) },
    leap: { dur: 0.65, rec: (r, a, s) => stillHop(r, a.k, 1, HOPS.long.H) },
    jump: { dur: 1.0, rec: (r, a, s) => stillHop(r, a.k, 1, 1.2, 0.6) },
    swim: { dur: 0.64, rec: (r, a, s) => (swimRec(r, a.k, 1, s.time), (s.user.stillWater = 1)) },
    float: { dur: 3, rec: (r, a, s) => (swimRec(r, 0.2, 0, s.time), (s.user.stillWater = 1)) },
    dive: { dur: 1, rec: (r, a, s) => (swimRec(r, (a.k * 1.6) % 1, 0.7, s.time, 1), (r.rp += 0.35 * Math.sin(a.k * Math.PI)), (s.user.stillWater = 1), (s.lift = -0.6 * Math.sin(a.k * Math.PI))) },
    tongue: {
      dur: 0.5, in: 0.02, out: 0.08,
      start(a, s) {
        if (!s.frozen) fireTongue();
      },
    },
  };
  ACT.reach = ACT.interact;
  ACT.signature = ACT.jump;
  ACT.second = ACT.tongue;
  delete ACT.look;
  /** a hop still: phase k 0..1 over the crouch, the flight and the recovery, lifted by the arc */
  function stillHop(r, k, kk, H, vert = 0) {
    const q = k * 3 - 1;
    hopRec(r, q, kk, vert);
    hero.state.lift = q > 0 && q < 1 ? 4 * H * q * (1 - q) : 0;
  }
  /** the gnat's path at time t of the idle: in from the side in loops, to just in front of his nose */
  function gnatAt(t, out) {
    const m = hero.mover;
    const f = m.facing + F.gnat.a0 * (1 - sstep(0, 2.0, t)) * 1.2;
    const d = lerp(2.2, 0.95, sstep(0, 2.0, t));
    const lx = Math.sin(t * 7.3) * 0.18 + Math.sin(t * 3.1) * 0.12;
    const ly = Math.sin(t * 5.7) * 0.1;
    out.set(m.pos.x + Math.sin(f) * d + Math.cos(f) * lx, m.pos.y + lerp(1.5, 0.82, sstep(0, 2.0, t)) + ly, m.pos.z + Math.cos(f) * d - Math.sin(f) * lx);
    return out;
  }

  let hero = null;
  hero = makeHero(ctx, {
    kind: KIND,
    label: 'Frog',
    rig: R,
    scale: SCALE,
    size: { height: HEIGHT, radius: RADIUS },
    focus: FOCUS,
    basePose: false,
    // the kit's footsteps count stride cycles; the frog's are his landings (see landed), so its cycle never turns
    gait: { cycle: 1e9, runCycle: 1e9, breathPeriod: 3.2 },
    move: { walk: SWIM.walk, run: SWIM.run, accel: 9, turnRate: 10, radius: RADIUS, maxStep: 0.45, maxWade: 99 },
    pool: { rx: 0.56, rz: 0.44, strength: 1 },
    actions: ACT,
    idles: IDLES,
    onKey(name, down, s, h) {
      if (name === 'signature') {
        if (!down) {
          F.dive.held = false;
          return true;
        }
        if (F.mode === 'swim' && !h.mover.air && !F.hop) {
          if (!F.dive.on) startDive();
        } else if (!F.dive.on && !h.mover.air && (!F.hop || F.hop.phase === 'land')) F.bigReq = true;
        return true;
      }
      if (name === 'second') {
        if (down) fireTongue();
        return true;
      }
      return false;
    },
    onActive(on) {
      if (!on) {
        F.inp.set(0, 0);
        F.run = false;
        F.dive.held = false;
      }
    },
    update(dt, s, h) {
      frogStep(dt, s, h);
    },
    pose(P, Bn, s, h) {
      framePose(P, s, h);
    },
    draw(s, h) {
      frameDraw(s, h);
    },
  });

  // his own input: kept for the state machine (hops and kicks), never handed to the kit's walk
  hero.input = (x, z, run = false) => {
    if (hero.state.frozen) return;
    F.inp.set(x, z);
    if (F.inp.lengthSq() > 1) F.inp.normalize();
    F.run = !!run;
    if (x || z) hero.state.treadmill = null;
  };
  // his step: the swim surface exists while it runs; the mover gets his kicks in the water and nothing on land
  const kitUpdate = hero.update;
  hero.update = function frogUpdate(dt) {
    F.moving = true;
    try {
      driveMover();
      kitUpdate(dt);
    } finally {
      F.moving = false;
    }
  };
  const kitPlace = hero.place;
  hero.place = function frogPlace(x, z, yaw) {
    F.moving = true;
    try {
      F.hop = null;
      F.dive.on = false;
      F.dive.depth = 0;
      F.bigReq = false;
      kitPlace(x, z, yaw);
      const w = waterAt(x, z);
      F.mode = w && w.d > SINK + 0.015 ? 'swim' : 'land';
      F.swimK = F.mode === 'swim' ? 1 : 0;
    } finally {
      F.moving = false;
    }
  };

  function driveMover() {
    const m = hero.mover;
    const s = hero.state;
    if (s.frozen) return;
    const want = F.inp.lengthSq() > 0.04;
    if (F.mode === 'swim' && !m.air && !F.hop) {
      const ph = F.kick.ph % 1;
      const gate = want ? (ph < SWIM.power ? 1 : SWIM.glide) : 0;
      const k = F.dive.on ? 0.7 : 1;
      m.walk = SWIM.walk * k;
      m.run = SWIM.run * k;
      m.accel = want ? SWIM.accel : SWIM.coast;
      const l = F.inp.length() || 1;
      m.input.set((F.inp.x / l) * gate, (F.inp.y / l) * gate);
      m.running = F.run;
    } else {
      m.input.set(0, 0);
      m.running = false;
      m.accel = 9;
    }
  }

  // ---- every step -----------------------------------------------------------------------------------------------
  function frogStep(dt, s, h) {
    const m = h.mover;
    if (s.frozen) return;
    // landings this step
    for (const e of m.events) if (e.type === 'land') landed(e);
    // land or water
    const w = waterAt(m.pos.x, m.pos.z);
    F.level = w ? w.lev : null;
    const swimming = !m.air && !!w && w.d > SINK + 0.015 && m.y < w.lev - 0.1;
    const mode = swimming ? 'swim' : 'land';
    if (mode !== F.mode && !m.air) {
      F.mode = mode;
      world.emit('swim', { kind: KIND, on: mode === 'swim' });
      if (mode === 'land' && w) ffx.drips(h.fx, m.pos.x, m.pos.y, m.pos.z, 4);
      if (mode === 'land') {
        W.swimmer(KIND, null);
        W.diver(KIND, null);
      }
    }
    F.swimK += ((F.mode === 'swim' ? 1 : 0) - F.swimK) * (1 - Math.exp(-dt * (F.mode === 'swim' ? 9 : 12)));
    F.blockedT = Math.max(0, F.blockedT - dt);
    const want = F.inp.lengthSq() > 0.04;
    const yawIn = want ? Math.atan2(F.inp.x, F.inp.y) : m.facing;
    const free = m.frozen <= 0;

    // ---- hops ----
    const H = F.hop;
    if (H) {
      H.t += dt;
      if (H.phase === 'crouch') {
        if (H.kind !== 'climb' && H.kind !== 'big' && want) H.yaw = yawIn;
        if (H.t >= H.crouchT) launch(H);
      } else if (H.phase === 'air') {
        if (m.air?.plan) {
          const k = sstep(0, 0.45, m.airT / Math.max(0.05, H.T));
          m.facing = wrapAngle(H.yaw0 + wrapAngle(H.yaw - H.yaw0) * k);
        } else if (!m.air) {
          // landed without an event (placed, or the kit cut it short)
          H.phase = 'land';
          H.t = 0;
        }
      } else if (H.phase === 'land') {
        if (H.t >= H.recoverT) F.hop = null;
        else if (want && free && F.mode === 'land' && H.t >= H.recoverT * 0.55 && H.kind !== 'bump') {
          // a run of hops: the next one starts as this one settles
          F.hop = null;
        }
      }
    }
    if (!F.hop && !m.air && free && F.mode === 'land') {
      if (F.bigReq) {
        F.bigReq = false;
        startHop('big', want ? yawIn : m.facing);
      } else if (F.turnReq !== null && !want) {
        startHop('pivot', F.turnReq);
        F.turnReq = null;
      } else if (want && F.blockedT <= 0) {
        const err = Math.abs(wrapAngle(yawIn - m.facing));
        if (err < 0.55) startHop(F.run ? 'long' : 'short', yawIn);
        else if (err > 1.5) startHop('pivot', yawIn);
        else m.faceGoal = yawIn;
      }
    }
    if (F.mode === 'land') F.bigReq = F.bigReq && !m.air;

    // ---- swimming: the kick cycle, rings, climbing out ----
    if (F.mode === 'swim' && !m.air) {
      const period = (F.run ? SWIM.periodRun : SWIM.period) / pk();
      if (want || F.kick.on) {
        const before = F.kick.ph;
        F.kick.ph += dt / period;
        F.kick.on = true;
        if (Math.floor(F.kick.ph) > Math.floor(before)) {
          if (!want) {
            F.kick.on = false;
            F.kick.ph = Math.floor(F.kick.ph);
          } else {
            F.kick.n++;
            const f = m.facing;
            const bx = m.pos.x - Math.sin(f) * 0.6, bz = m.pos.z - Math.cos(f) * 0.6;
            if ((!F.dive.on || F.dive.depth < 0.1) && F.kick.n % 2) W.ripple(bx, bz, F.run ? 0.6 : 0.45);
            world.emit('paddle', { kind: KIND, x: bx, z: bz });
          }
        }
      }
      // the float: a slow ring now and then
      F.floatT -= dt;
      if (F.floatT <= 0) {
        F.floatT = 2.2 + Math.random() * 1.2;
        if (!F.dive.on && w && !want) W.ripple(m.pos.x, m.pos.z, 0.3);
      }
      if (want && !F.dive.on && free && !F.hop) {
        const p = planClimb(yawIn);
        if (p) startHop('climb', Math.atan2(p.x1 - p.x0, p.z1 - p.z0), p);
      }
      // the contact rings round him on the surface
      if (!F.dive.on || F.dive.depth < 0.2) {
        W.swimmer(KIND, { x: m.pos.x, z: m.pos.z, rx: 0.42, rz: 0.62, ry: m.facing, k: F.swimK });
        if (!F.dive.on) W.diver(KIND, null);
      } else W.swimmer(KIND, null);
    } else F.kick.on = false;
    if (F.mode !== 'swim' && F.dive.on) {
      F.dive.on = false;
      F.dive.up = true;
      W.diver(KIND, null);
    }
    stepDive(dt);
    hero.callable = !F.dive.on;
    s.cam = F.dive.on && F.level !== null ? F.cam.set(m.pos.x, F.level - SINK, m.pos.z) : null;

    // ---- the tongue, the gnat, springs ----
    stepTongue(dt);
    if (F.gnat.on && s.act?.name !== 'gnat') F.gnat.on = false;
    F.sq.step(dt, 0);
    const vy = (m.pos.y - F.prevY) / Math.max(dt, 1e-4);
    const ay = clamp((vy - F.prevVy) / Math.max(dt, 1e-4), -60, 60);
    F.prevY = m.pos.y;
    F.prevVy = vy;
    F.hatX.step(dt, 0, -ay * 0.035 + clamp(s.acc, -10, 10) * 0.2);
    F.hatZ.step(dt, 0, clamp(s.turn * 0.6, -6, 6));
    // idles that don't suit the water stop at once
    if (F.mode === 'swim' && s.act && !s.frozen && IDLE_NAME.has(s.act.name) && !WATER_IDLES.has(s.act.name)) s.act.t = s.act.dur;
  }
  const IDLE_NAME = new Set(IDLES.map(([n]) => n));

  // ---- every drawn frame: the pose ----------------------------------------------------------------------------------
  function framePose(P, s, h) {
    const m = h.mover;
    const t = s.time;
    sitRec(rec);
    s.user.stillWater = 0;
    s.lift = 0;
    const fr = s.frozen;
    if (fr && (fr.name === 'walk' || fr.name === 'run')) {
      stillHop(rec, ((fr.phase % 1) + 1) % 1, fr.name === 'run' ? 1 : 0, fr.name === 'run' ? HOPS.long.H : HOPS.short.H);
    } else if (!fr) {
      // the move under way: a hop, then the water over it
      const H = F.hop;
      if (H) {
        let q;
        if (H.phase === 'crouch') q = -1 + clamp01(H.t / Math.max(0.01, H.crouchT));
        else if (H.phase === 'air') q = m.air?.plan ? clamp01(m.airT / Math.max(0.05, H.T)) : 1;
        else q = 1 + clamp01(H.t / Math.max(0.01, H.recoverT));
        hopRec(rec, q, H.kk, H.vert || 0, HOPS[H.kind]?.ext ?? 1);
      } else if (m.air) hopRec(rec, 0.5, 0); // falling off something
      if (F.swimK > 0.001) {
        const under = clamp01(F.dive.depth / DIVE.depth);
        const stroke = F.kick.on ? 1 : 0;
        copyRec(tmpRec, rec);
        swimRec(tmpRec, F.kick.ph % 1, stroke, t, under);
        // diving: the nose goes down on the way under and up on the way back
        if (F.dive.on) tmpRec.rp += F.dive.up ? -0.25 * sstep(0, 0.3, F.dive.depth) : 0.5 * (1 - sstep(0.4, 0.9, F.dive.t)) * sstep(0, 0.15, F.dive.t);
        mixRec(rec, tmpRec, F.swimK);
        if (F.kick.on && !F.dive.on) s.lift = 0;
        else if (!F.dive.on) s.lift = 0.012 * Math.sin(t * 2.1) * F.swimK; // bobbing on the water
      }
    }
    // the action (gestures, idles, stills)
    const a = s.act;
    if (a?.def.rec) a.def.rec(rec, a, s, h);
    if (fr && s.user.stillWater) {
      // a swimming still on dry ground: lowered as he would float
      s.lift += -0.02;
    }
    // ---- overlays: the look, the throat, blinks, the tongue, the squash, the hat ----
    const lk = a && !a.def.keepLook ? 1 - a.w : 1;
    rec.hy += s.look.yaw * 0.6 * lk;
    rec.hp += s.look.pitch * 0.45 * lk;
    rec.ry += s.look.yaw * 0.18 * lk;
    rec.ht += s.look.tilt * lk;
    // the throat's flutter (frogs breathe with it) and the chest's slow breath
    rec.sac += 0.05 + 0.045 * Math.sin(t * 6.4) * (1 - 0.6 * F.swimK);
    // the kit's quick blink: the lids roll down and up
    if (s.blinkLeft > 0) rec.lid = Math.max(rec.lid, Math.sin(Math.PI * clamp01(s.blinkLeft / 0.12)));
    // the tongue: the jaw drops and the head aims along it
    const T = F.tongue;
    let tongueK = 0;
    if (T.on) {
      tongueK = T.phase === 0 ? sstep(0, 0.5, T.t / T.outT) : T.phase === 1 ? 1 : 1 - sstep(0.4, 1, T.t / T.backT);
      rec.jaw = Math.max(rec.jaw, 0.42 * tongueK);
      const yaw = clamp(wrapAngle(Math.atan2(T.dir.x, T.dir.z) - m.facing), -0.5, 0.5);
      const pitch = -clamp(Math.asin(clamp(T.dir.y, -1, 1)), -0.5, 0.7);
      rec.hy += yaw * 0.7 * tongueK;
      rec.hp += (pitch * 0.6 - 0.05) * tongueK;
      rec.ry += yaw * 0.2 * tongueK;
    } else if (fr && a?.name === 'tongue') {
      tongueK = Math.sin(Math.PI * clamp01(a.k * 1.15));
      rec.jaw = Math.max(rec.jaw, 0.42 * tongueK);
    }
    rec.sq += -clamp(F.sq.x, -0.25, 0.32);
    R.show('iris', rec.lid < 0.82);
    writeRec(P, B, rec);
    P.r(B.hat, F.hatX.x * 0.5, 0, F.hatZ.x * 0.4);
    s.user.tongueK = tongueK;
  }

  // ---- every drawn frame: after he is placed (the tongue's line, the gnat, the pool on the water) ----------------------
  const tipV = new THREE.Vector3();
  function frameDraw(s, h) {
    const T = F.tongue;
    R.worldPoint(B.jaw, MOUTH[0], MOUTH[1], MOUTH[2], F.mouth);
    F.mouthT = s.time;
    if (T.on && T.ext > 0.03) {
      T.root.copy(F.mouth);
      tipV.copy(T.dir).multiplyScalar(T.ext).add(F.mouth);
      tongue.set(F.mouth, tipV);
      if (T.reel && T.phase === 2) {
        if (T.reel.parent) T.reel.parent.worldToLocal(T.reel.position.copy(tipV));
        else T.reel.position.copy(tipV);
      }
      if (T.target?.id === 'gnat') F.gnat.pos.copy(tipV);
    } else if (s.frozen && s.act?.name === 'tongue') {
      const k = Math.sin(Math.PI * clamp01(s.act.k * 1.15));
      const f = h.mover.facing;
      tipV.set(Math.sin(f) * 3.2 * k, 0.4 * k, Math.cos(f) * 3.2 * k).add(F.mouth);
      if (k > 0.02) tongue.set(F.mouth, tipV);
      else tongue.hide();
    } else tongue.hide();
    // the gnat
    if (F.gnat.on && !F.gnat.caught) ffx.gnat(F.gnat.pos.x, F.gnat.pos.y, F.gnat.pos.z, s.time);
    else if (F.gnat.on && F.gnat.caught && T.on) ffx.gnat(F.gnat.pos.x, F.gnat.pos.y, F.gnat.pos.z, s.time);
    else ffx.gnat(0, 0, 0, 0, false);
    // no contact pool under the water: the water draws his rings
    if (F.swimK > 0.4 || (s.frozen && s.user.stillWater)) h.pool.move(h.pos.x, h.pos.z, h.mover.facing, undefined, 0);
  }

  // ---- the frog's API ----
  hero.playPpu = PLAY.frog; // (polish 1: 28, was 20; at 1.0 m he needs the closest play zoom of the three)
  hero.who = KIND;
  hero.waterHooks = true; // the water module leaves his rings and dither to him (swimmer, diver)
  hero.callable = true;
  hero.tris = tris;
  hero.frog = {
    state: F,
    fx: ffx,
    get swimming() {
      return F.mode === 'swim';
    },
    get diving() {
      return F.dive.on;
    },
    get hopping() {
      return !!F.hop;
    },
    /** fire the tongue (a tongue target, null straight ahead, nothing: the nearest in front) */
    tongue: (t) => fireTongue(t),
    /** the big jump (as Space on land) */
    jump: () => ((F.bigReq = F.mode === 'land'), F.bigReq),
    /** dive (as Space in the water); surface() brings him up */
    dive: () => startDive(),
    surface: () => ((F.dive.held = false), (F.dive.t = Math.max(F.dive.t, DIVE.min)), true),
    croak: () => hero.play('croak'),
    /** where a big jump would land now (for tests): { x1, y1, z1, T, H } */
    plan: (kind = 'big') => {
      F.moving = true;
      try {
        return kind === 'big' ? planBig(hero.mover.facing, false) : planHop(kind, hero.mover.facing);
      } finally {
        F.moving = false;
      }
    },
    SINK,
  };
  const kitDispose = hero.dispose;
  hero.dispose = () => {
    kitDispose();
    tongue.dispose();
    ffx.dispose();
    W.swimmer(KIND, null);
    W.diver(KIND, null);
  };
  hero.place(L?.SITES?.puddle ? L.SITES.dockE.x + 2 : 0, L?.SITES?.puddle ? L.SITES.dockE.z + 1 : 0, Math.PI * 1.25);
  return hero;
}
