import * as THREE from 'three';
import { buildMouseBody, fadeBone, setWorldTurn, MOUSE_ACTIONS } from './mouse-model.js';
import { buildSeed } from './hero-mouse-seed.js';
import { TAU, PACE, clamp, clamp01, sstep, lerp, wrapAngle, Spring, insideCollider } from '../crypt/hero-kit.js';
import { PLAY } from './characters-controls.js';

// The mouse, Tiny Wood's land hero (docs/tinywood/DESIGN.md section 4; docs/tinywood/heroes.md). The body is
// mouse-model.js (shared with the Elder and the villagers); this file is what makes him the hero:
//
//   WASD   a quick scurry (screen relative); Shift drops him to all fours for a fast bounding scamper
//   Space  a hop (a longer, lower leap while scampering); off any drop over about 1.5 m (the stump's top, its stair,
//          the knoll, a cap) he pops a dandelion seed open from the satchel and floats down under it, steering with
//          WASD, and lands softly; then he lets go and the seed drifts away
//   Q      held: the glow-worm lantern raised high on its staff (a wider, brighter pool); a real night light with a
//          slow pulse, a glow ring on the bead by day
//   E      use what is in front (talk, blow, reach, pat: the interactable's `gesture`), else a reach
//   idle   washes his whiskers, nibbles a seed, sits back on his tail, sniffs the air, glances about
// World events (kind 'mouse'): the kit's 'step' (moss, soil, wood, fungus...), 'land', 'hero'; 'hop' { x, z },
// 'glide' { on, x, y, z }, 'lamp' { raised, x, z }, 'scamper' { on }, 'blow' { x, y, z, dx, dz }.

export const KIND = 'mouse';
export const OUTFIT = { kind: KIND, label: 'Mouse', fur: 'brown', wear: ['cloak'], cloth: 'madder', cloth2: 'leaf', hold: 'staff', satchel: true, walk: 1.2, run: 3.0 };
// the hop and the glide (metres, seconds; the kit's gravity is 14 m/s/s)
// (polish 1: a touch higher, 0.66 m, was 0.54: it didn't read at play zoom; a ring of flecks at take-off and landing)
export const HOP = { vy: 4.3, vyRun: 3.7, carry: 1.0 };
// Space at a low rail (the stump's lookout rail, any thin thing with a `top` up to `max` over his feet, within
// `reach` ahead): a high hop over it at `speed`, clearing it by `clear`; off the stump's top that carries him past the
// edge and into the glide (polish 1: the rail fenced the glide in, but for the launch gap)
export const VAULT = { max: 1.15, min: 0.2, reach: 1.15, speed: 3.0, clear: 0.4 };
export const GLIDE = { minDrop: 1.5, sink: 1.1, speed: 2.4, steer: 2.6, open: 0.26, wait: 0.08 };
export const LAMP = { radius: 4.0, intensity: 1.8, color: '#dcef7a', raisedRadius: 6.2, raisedK: 1.4, pulse: 0.1, pulseRate: 1.55 };
const IDLES = [['look', 2], ['wash', 1.3], ['nibble', 1], ['rest', 0.9], ['sniff', 1.2], ['scratch', 0.5]];

const _v = new THREE.Vector3();
const _g = new THREE.Vector3();

export function build(ctx) {
  const { world, env } = ctx;
  const L = ctx.layout || null;
  const seed = buildSeed(ctx);
  // state the moves share
  const glide = { on: false, t: 0, open: 0, k: 0, sent: false, wait: 0, swing: new Spring(40, 5, -0.5, 0.5), roll: new Spring(40, 5, -0.5, 0.5) };
  const hop = { k: 0, land: 0 };
  const quad = { k: 0, on: false };
  const raise = { want: false, k: 0, minT: 0, sent: false };
  let hero = null, mover = null, lamp = null, glass = null, glassBase = null;
  let B = null, CHAIN_HELD = null;

  const body = buildMouseBody(ctx, OUTFIT, {
    idles: IDLES,
    gait: { runCycle: 1.25, cycle: 0.6 },
    lights: [{ name: 'lantern', bone: 'lantern', at: 'bead', radius: LAMP.radius, color: LAMP.color, intensity: LAMP.intensity, flicker: 0 }],
    actions: {
      interact: MOUSE_ACTIONS.reach,
      // still poses for tests and captures (pose('mouse', 'lamp' | 'glide')); pose('mouse', 'run', phase) is the scamper
      lamp: { dur: 1, in: 0, out: 0 },
      glide: { dur: 1, in: 0, out: 0 },
      // the hop's look: tucked up in the air, a little squash on landing (the mover does the arc)
      hop: {
        dur: 0.9, in: 0.05, out: 0.2,
        update(dt, a) {
          if (a.t > 0.12 && !mover.air) a.t = Math.max(a.t, a.dur - 0.2);
        },
        pose(P, B2, a) {
          const w = a.w;
          const up = clamp01(mover.vy / 3.5);
          const k = mover.air ? 1 : 0;
          P.r(B2.thighL, (-0.75 + 0.3 * up) * w * k, 0, 0);
          P.r(B2.thighR, (-0.55 + 0.3 * up) * w * k, 0, 0);
          P.r(B2.shinL, 1.1 * w * k, 0, 0);
          P.r(B2.shinR, 0.9 * w * k, 0, 0);
          P.r(B2.armL, (-0.5 - 0.6 * up) * w, 0, 0.3 * w);
          P.r(B2.chest, -0.08 * up * w, 0, 0);
          P.r(B2.head, -0.1 * up * w, 0, 0);
        },
      },
    },
    update(dt, s, h) {
      step(dt, s, h);
    },
    pose(P, B2, s, h) {
      posePlus(P, B2, s, h);
    },
    draw(s, h) {
      drawPlus(s, h);
    },
    onKey(name, down, s, h, target) {
      if (name === 'signature') {
        if (down) signature();
        return true;
      }
      if (name === 'second') {
        raise.want = !!down;
        if (down) raise.minT = 0.55;
        return true;
      }
      if (name === 'interact' && down && (glide.on || mover.air)) return true; // nothing to use in mid-air
      return false;
    },
    onStep(side, ev, s) {
      // scampering on all fours: the front paws patter too (two more soft steps a bound)
      if (quad.k > 0.5) world.emit('step', { kind: KIND, surface: ev.surface, x: ev.x, z: ev.z, run: true, side: -side, paws: true });
    },
    onActive(on) {
      if (!on) {
        raise.want = false;
      }
    },
  });
  hero = body;
  mover = hero.mover;
  B = hero.bones;
  CHAIN_HELD = ['hips', 'chest', 'armR', 'foreR', 'handR'].map((n) => B[n]);
  hero.playPpu = PLAY.mouse; // (polish 1: 26, was 19; at 19 he was a 25 px figure lost in the moss)
  // the lantern: on the bead (the model's anchor), a night light (none at noon), the bead's glass glowing by itself
  lamp = hero.light('lantern');
  lamp.night = true;
  glass = hero.materials.glow;
  glassBase = glass.uniforms.uEmissive.value.clone();

  // ---- the mover: hop arcs, the glide, out of the trunk, deep water as a wall low over it ----
  const baseUpdate = mover.update.bind(mover);
  const baseDeep = mover._tooDeep.bind(mover);
  mover._tooDeep = (x, z, h) => {
    if (!baseDeep(x, z, h)) return false;
    // gliding high over the puddle is fine; low over it, deep water is a wall (he drifts to the shallows)
    const lev = L?.waterLevelAt?.(x, z);
    if (glide.on && lev !== null && lev !== undefined && mover.y - lev > 0.9) return false;
    return true;
  };
  mover.update = (dt) => {
    if (mover.air && !mover.air.plan) airControl(dt);
    baseUpdate(dt);
    if (mover.air && !mover.air.plan) {
      outOfTrunks();
      checkGlide(dt);
    }
  };
  function airControl(dt) {
    const ix = mover.input.x, iz = mover.input.y;
    if (glide.on) {
      // the seed: a slow sink (once it is open), steering on the stick, drifting a little with the wind
      const open = glide.open;
      const w = env.wind || { x: 0, y: 0 };
      const tx = ix * GLIDE.speed + w.x * 0.25 * open, tz = iz * GLIDE.speed + w.y * 0.25 * open;
      const k = 1 - Math.exp(-dt * GLIDE.steer * (0.3 + 0.7 * open));
      mover.vel.x += (tx - mover.vel.x) * k;
      mover.vel.z += (tz - mover.vel.z) * k;
      // low over deep water: it hangs on and carries him on towards the shore
      const lev = L?.waterLevelAt?.(mover.pos.x, mover.pos.z);
      const overWater = lev !== null && lev !== undefined && L.waterDepthAt(mover.pos.x, mover.pos.z) > 0.3 && mover.y - lev < 2.2;
      if (overWater) {
        shoreDir(mover.pos.x, mover.pos.z, _g);
        mover.vel.x += _g.x * 3 * dt;
        mover.vel.z += _g.z * 3 * dt;
      }
      // gravity, and once the seed is open its drag down to a slow sink (the kit takes gravity off vy in its own
      // step, so it goes back on first)
      const grav = 14 * (1 - open) + 2.5 * open; // under the open seed gravity is mostly held off
      let v = mover.vy - grav * dt;
      const sink = overWater && open > 0.6 ? 0.05 : GLIDE.sink;
      if (v < -sink) v = lerp(v, -sink, 1 - Math.exp(-dt * 6 * open));
      mover.vy = v + 14 * dt;
    } else {
      // a hop: a little air control
      const sp = (mover.running ? mover.run : mover.walk) * PACE.k;
      const k = 1 - Math.exp(-dt * 1.6);
      if (ix || iz) {
        mover.vel.x += (ix * sp - mover.vel.x) * k * 0.6;
        mover.vel.z += (iz * sp - mover.vel.z) * k * 0.6;
      }
    }
    // turn to the way he drifts
    const sp = Math.hypot(mover.vel.x, mover.vel.z);
    if (sp > 0.35) {
      const d = wrapAngle(Math.atan2(mover.vel.x, mover.vel.z) - mover.facing);
      mover.facing = wrapAngle(mover.facing + Math.sign(d) * Math.min(Math.abs(d), dt * 4.5));
    }
  }
  /** falling inside a trunk with a `top` (the stump: he walked off its top edge): out to its bark */
  function outOfTrunks() {
    for (const c of world.colliders) {
      if (c.top === undefined || c.r === undefined || c.enabled === false) continue;
      if (mover.y > c.top - 0.12) continue;
      const dx = mover.pos.x - c.x, dz = mover.pos.z - c.z;
      const d = Math.hypot(dx, dz);
      const r = c.r + mover.radius + 0.02;
      if (d < r && d > 1e-4) {
        mover.pos.x = c.x + (dx / d) * r;
        mover.pos.z = c.z + (dz / d) * r;
      }
    }
  }
  /** off a drop over GLIDE.minDrop he pops the seed open; landing ends it */
  function checkGlide(dt) {
    if (glide.on) return;
    const below = world.standHeight(mover.pos.x, mover.pos.z, mover.y - 0.62);
    const drop = mover.y - below;
    if (mover.vy < -0.3 && drop > GLIDE.minDrop) {
      glide.wait += dt;
      if (glide.wait >= GLIDE.wait) startGlide();
    } else glide.wait = 0;
  }
  function startGlide() {
    glide.on = true;
    glide.t = 0;
    glide.open = 0;
    glide.wait = 0;
    hero.camY = true; // the follow camera rides down with him
    if (hero.state.act?.name === 'hop') hero.setAction('idle');
    world.emit('glide', { kind: KIND, on: true, x: mover.pos.x, y: mover.y, z: mover.pos.z });
  }
  function endGlide(landed) {
    if (!glide.on) return;
    glide.on = false;
    hero.camY = false;
    seed.release(mover.vel.x, mover.vel.z);
    if (landed) hop.land = 1;
    world.emit('glide', { kind: KIND, on: false, x: mover.pos.x, y: mover.y, z: mover.pos.z });
  }
  /** the way out of the water: down the depth's slope */
  function shoreDir(x, z, out) {
    const e = 0.8;
    const gx = L.waterDepthAt(x + e, z) - L.waterDepthAt(x - e, z);
    const gz = L.waterDepthAt(x, z + e) - L.waterDepthAt(x, z - e);
    const l = Math.hypot(gx, gz) || 1;
    return out.set(-gx / l, 0, -gz / l);
  }

  /** Space: a hop (a long low leap while scampering), or a vault over a low rail in front of him */
  function signature() {
    if (mover.air || hero.state.frozen || hero.sitting || mover.frozen > 0.05) return false;
    if (vault()) return true;
    const run = quad.k > 0.5;
    mover.air = { fall: true };
    mover.airT = 0;
    mover.vy = run ? HOP.vyRun : HOP.vy;
    if (!run && Math.hypot(mover.input.x, mover.input.y) > 0.1) {
      const sp = mover.walk * PACE.k * HOP.carry;
      mover.vel.x = mover.input.x * sp;
      mover.vel.z = mover.input.y * sp;
    }
    hero.play('hop');
    flecks(run ? 6 : 5, 0.7);
    world.emit('hop', { kind: KIND, x: mover.pos.x, z: mover.pos.z, run });
    return true;
  }

  /** a ring of flecks round his feet (take-off, landing), by the ground underfoot */
  function flecks(n, k) {
    const x = mover.pos.x, z = mover.pos.z;
    const surface = world.surfaceAt?.(x, z) || 'moss';
    const sf = mover.y > world.heightAt(x, z) + 0.3 ? (surface === 'fungus' ? 'fungus' : 'wood') : surface;
    ctx.fx?.ring?.(sf, x, mover.y, z, n, k);
  }

  /**
   * The vault (VAULT): the nearest low, thin thing with a top in front of him (the way he is steering, else the way
   * he faces), up to VAULT.max over his feet: a high hop over it, the step carrying him on past it. Off the stump's
   * top the far side is the edge: he sails over it and the seed opens as he falls (checkGlide).
   */
  function vault() {
    let dx = mover.input.x, dz = mover.input.y;
    let l = Math.hypot(dx, dz);
    if (l < 0.2) {
      dx = Math.sin(mover.facing);
      dz = Math.cos(mover.facing);
      l = 1;
    }
    dx /= l;
    dz /= l;
    const x0 = mover.pos.x, z0 = mover.pos.z, y0 = mover.y;
    let best = null, bd = Infinity;
    for (const c of world.colliders) {
      if (c.enabled === false || c.top === undefined || c.kind === 'hero') continue;
      const rise = c.top - y0;
      if (rise < VAULT.min || rise > VAULT.max) continue;
      const thin = c.r !== undefined ? c.r <= 0.4 : Math.min(c.hw ?? 9, c.hd ?? 9) <= 0.3;
      if (!thin) continue;
      for (let d = 0.05; d <= VAULT.reach && d < bd; d += 0.05) {
        if (insideCollider(c, x0 + dx * d, z0 + dz * d, mover.radius * 0.9)) {
          best = c;
          bd = d;
          break;
        }
      }
    }
    if (!best) return false;
    // the far side: past the rail there must be somewhere to go (open air off an edge is fine: he glides)
    const fx0 = x0 + dx * (bd + 0.9), fz0 = z0 + dz * (bd + 0.9);
    const far = world.standHeight(fx0, fz0, y0 + 0.4);
    if (far > y0 + 0.4 || !(world.walkable(fx0, fz0) || world.onSurface?.(fx0, fz0) || far < y0 - GLIDE.minDrop)) return false;
    const rise = best.top - y0 + VAULT.clear;
    mover.air = { fall: true, vault: best.kind || true };
    mover.airT = 0;
    mover.vy = Math.sqrt(2 * 14 * rise);
    mover.vel.set(dx * VAULT.speed, 0, dz * VAULT.speed);
    mover.facing = Math.atan2(dx, dz);
    mover.faceGoal = null;
    hero.play('hop');
    flecks(6, 0.8);
    world.emit('hop', { kind: KIND, x: x0, z: z0, run: false, vault: best.kind || true });
    return true;
  }

  // ---- every step: the glide's opening, the lantern, the scamper layer, landings ----
  let wasAir = false;
  function step(dt, s) {
    const fz = s.frozen?.name || null; // a still (pose()): its layer goes straight to full
    // the glide: opening, then ended by the landing
    if (glide.on) {
      glide.t += dt;
      glide.open = sstep(GLIDE.wait + 0.08, GLIDE.wait + 0.08 + GLIDE.open, glide.t);
      if (!mover.air) endGlide(true);
    }
    glide.k += ((glide.on ? 1 : 0) - glide.k) * (1 - Math.exp(-dt * (glide.on ? 7 : 5)));
    if (fz) {
      glide.k = fz === 'glide' ? 1 : 0;
      glide.open = glide.k;
      glide.t = 1;
      hop.land = 0;
    }
    glide.swing.step(dt, clamp(-mover.vel.length() * 0.06, -0.3, 0.3), 0);
    glide.roll.step(dt, 0, 0);
    // landings: a little squash, and a ring of flecks (none off the glide's soft landing: it lets go of the seed)
    if (wasAir && !mover.air) {
      if (!glide.on && glide.k < 0.3 && !fz) flecks(7, 0.85);
      hop.land = Math.max(hop.land, 0.6);
    }
    wasAir = !!mover.air;
    hop.land = Math.max(0, hop.land - dt * 4);
    // all fours: scampering (Shift and moving fast)
    const qGoal = !mover.air && !s.frozen ? sstep(0.3, 0.85, s.runK) * sstep(0.2, 0.6, s.moveK) : s.frozen?.name === 'run' ? 1 : 0;
    quad.k += (qGoal - quad.k) * (1 - Math.exp(-dt * (qGoal > quad.k ? 8 : 6)));
    if (fz) quad.k = qGoal;
    const qOn = quad.k > 0.5;
    if (qOn !== quad.on) {
      quad.on = qOn;
      world.emit('scamper', { kind: KIND, on: qOn });
    }
    // the lantern: raised while Q is held (and a moment after a tap); its slow pulse
    raise.minT = Math.max(0, raise.minT - dt);
    const up = (raise.want || raise.minT > 0) && !glide.on && !s.frozen ? 1 : s.frozen?.name === 'lamp' ? 1 : 0;
    raise.k += (up - raise.k) * (1 - Math.exp(-dt * (up ? 7 : 5)));
    if (fz) raise.k = up;
    if (!!up !== raise.sent) {
      raise.sent = !!up;
      world.emit('lamp', { kind: KIND, raised: raise.sent, x: mover.pos.x, z: mover.pos.z });
    }
    const pulse = 1 + LAMP.pulse * Math.sin(world.time * LAMP.pulseRate * TAU * 0.25);
    lamp.k = pulse * (1 + (LAMP.raisedK - 1) * raise.k);
    lamp.radius = lerp(LAMP.radius, LAMP.raisedRadius, raise.k);
    glass.uniforms.uEmissive.value.copy(glassBase).multiplyScalar((0.92 + 0.16 * (pulse - 1) / LAMP.pulse * 0.5) * (1 + 0.45 * raise.k));
    // scampering or gliding: the staff swings less, the lantern harder
    seed.update(dt);
    if (!glide.on && fz !== 'glide' && seed.state === 'held') seed.release(mover.vel.x, mover.vel.z);
    if (fz && fz !== 'glide' && seed.state !== 'hidden') seed.hide(); // a still of something else: no seed in it
  }

  // ---- the pose on top of the body's: all fours, the glide, the raised lantern, a landing ----
  function posePlus(P, B2, s) {
    const t = s.time;
    // all fours: a bounding scamper (both hind feet push, both front paws land), the body low and long
    const q = quad.k;
    if (q > 0.001) {
      const ph = s.phase * TAU;
      const sn = Math.sin(ph), cs = Math.cos(ph);
      for (const b of QUAD_FADE) fadeBone(P, B[b], q);
      P.t(B.hips, 0, (-0.13 + 0.03 * Math.max(0, sn)) * q, 0.02 * q);
      P.r(B.hips, (0.62 + 0.12 * sn) * q, 0, 0);
      P.r(B.chest, (0.5 - 0.14 * sn) * q, 0, 0);
      P.r(B.head, (-0.95 + 0.1 * sn) * q, 0, 0);
      // front legs: hang under the shoulders, reach forward as the back pushes
      P.r(B.armL, (1.05 - 0.55 * cs) * q, 0, -0.05 * q);
      P.r(B.armR, (0.75 - 0.35 * cs) * q, 0, 0.12 * q); // (the staff paw: a shorter reach)
      P.r(B.foreL, (-0.35 - 0.3 * Math.max(0, cs)) * q, 0, 0);
      P.r(B.foreR, (-0.5 - 0.2 * Math.max(0, cs)) * q, 0, 0);
      // hind legs: crouched, kicking back together
      P.r(B.thighL, (-1.15 + 0.6 * cs) * q, 0, 0.06 * q);
      P.r(B.thighR, (-1.15 + 0.6 * cs) * q, 0, -0.06 * q);
      P.r(B.shinL, (1.3 - 0.4 * cs) * q, 0, 0);
      P.r(B.shinR, (1.3 - 0.4 * cs) * q, 0, 0);
      P.r(B.footL, (-0.45 + 0.3 * cs) * q, 0, 0);
      P.r(B.footR, (-0.45 + 0.3 * cs) * q, 0, 0);
      // the cloak lies along his back, fluttering
      fadeBone(P, B.cape, q);
      P.r(B.cape, (-0.2 + 0.1 * Math.sin(ph * 2 + 1)) * q, 0, 0);
      // the tail streams out straight behind, the ears lie back
      P.r(B.tail0, -0.55 * q, 0, 0);
      P.r(B.tail1, 0.15 * q, 0, 0);
      P.r(B.earL, -0.45 * q, 0, -0.1 * q);
      P.r(B.earR, -0.45 * q, 0, 0.1 * q);
    }
    // the glide: hanging from the seed by the free paw, the staff paw out to the side, the feet dangling and kicking
    const g = glide.k;
    if (g > 0.001) {
      for (const b of GLIDE_FADE) fadeBone(P, B[b], g);
      const reach = glide.t < 0.5 ? sstep(0, 0.25, glide.t) : 1;
      // first the paw dips to the satchel, then it goes up with the seed
      const dip = glide.t < 0.5 ? sstep(0, 0.08, glide.t) * (1 - sstep(0.1, 0.24, glide.t)) : 0;
      P.r(B.armL, (-2.95 * reach + 0.6 * dip) * g, 0, (0.15 + 0.4 * dip) * g);
      P.r(B.foreL, (-0.08 - 0.6 * dip) * g, 0, 0);
      // the staff paw low at his side, the staff leaning out and back, clear of the seed
      P.r(B.armR, 0.15 * g, 0, -0.3 * g);
      P.r(B.foreR, -0.35 * g, 0, 0);
      const kick = Math.sin(t * 3.1), kick2 = Math.sin(t * 3.1 + 1.6);
      P.r(B.thighL, (-0.25 + 0.18 * kick) * g, 0, 0.05 * g);
      P.r(B.thighR, (-0.25 + 0.18 * kick2) * g, 0, -0.05 * g);
      P.r(B.shinL, (0.45 + 0.2 * kick2) * g, 0, 0);
      P.r(B.shinR, (0.45 + 0.2 * kick) * g, 0, 0);
      P.r(B.footL, 0.4 * g, 0, 0);
      P.r(B.footR, 0.4 * g, 0, 0);
      P.r(B.hips, glide.swing.x * g, 0, 0);
      P.r(B.chest, -0.06 * g, 0, 0.05 * Math.sin(t * 1.3) * g);
      P.r(B.head, 0.18 * g, 0, 0);
      // the tail hangs and sways, the cloak and ears flutter
      P.r(B.tail0, 0.7 * g, 0, 0);
      P.r(B.tail1, 0.35 * g, 0.2 * Math.sin(t * 2.2) * g, 0);
      P.r(B.tail2, 0.2 * g, 0.25 * Math.sin(t * 2.2 - 0.8) * g, 0);
      P.r(B.cape, (-0.55 + 0.12 * Math.sin(t * 9)) * g, 0, 0.05 * Math.sin(t * 7) * g);
      P.r(B.earL, (-0.3 + 0.08 * Math.sin(t * 13)) * g, 0, 0);
      P.r(B.earR, (-0.3 + 0.08 * Math.sin(t * 13 + 1)) * g, 0, 0);
    }
    // the lantern raised high: the staff paw straight up, the staff slid up through it, eyes up to the light
    const r = raise.k * (1 - g);
    if (r > 0.001) {
      fadeBone(P, B.armR, r * 0.8);
      fadeBone(P, B.foreR, r * 0.8);
      P.r(B.armR, -2.55 * r, 0.1 * r, 0.05 * r);
      P.r(B.foreR, -0.25 * r, 0, 0);
      P.r(B.head, -0.22 * r, -0.1 * r, 0);
      P.r(B.chest, -0.06 * r, 0, 0);
      P.t(B.held, 0, -0.25 * r, 0);
    }
    // the staff: upright when raised or gliding (out to the side), carried level ahead of him while he scampers, the
    // lantern leading the way in front of his nose
    if (q > 0.001 || g > 0.001 || r > 0.001) {
      const lev = q * (1 - g);
      setWorldTurn(P, B.held, CHAIN_HELD, 0.02 + 1.12 * lev + 0.06 * Math.sin(s.phase * TAU * 2) * lev - 0.35 * g, 0, 0.03 - 0.55 * g);
    }
    // landing: a little squash
    if (hop.land > 0.001) {
      const k = Math.sin(Math.min(1, hop.land) * Math.PI * 0.5);
      P.t(B.hips, 0, -0.05 * k, 0);
      P.r(B.thighL, -0.3 * k, 0, 0);
      P.r(B.thighR, -0.3 * k, 0, 0);
      P.r(B.shinL, 0.55 * k, 0, 0);
      P.r(B.shinR, 0.55 * k, 0, 0);
      P.r(B.chest, 0.12 * k, 0, 0);
    }
  }

  // after he is placed each frame: the seed rides his raised paw
  function drawPlus(s) {
    if (glide.on || s.frozen?.name === 'glide' || (glide.k > 0.05 && seed.state === 'held')) {
      const p = hero.worldPoint('handL', _v);
      const vx = mover.vel.x, vz = mover.vel.z;
      // the crown leans a little into the way he drifts
      const f = mover.facing;
      const fwd = vx * Math.sin(f) + vz * Math.cos(f), side = vx * Math.cos(f) - vz * Math.sin(f);
      seed.hold(glide.open * glide.k, p.x, p.y + 0.04, p.z, clamp(fwd * 0.05, -0.2, 0.2), clamp(-side * 0.05, -0.2, 0.2), f);
    }
  }

  Object.defineProperties(hero, Object.getOwnPropertyDescriptors({
    seed,
    /** the moves' state, read only (tests and the story) */
    get gliding() {
      return glide.on;
    },
    get scampering() {
      return quad.k > 0.5;
    },
    get raised() {
      return raise.k > 0.5;
    },
    raiseLamp(on) {
      raise.want = !!on;
      if (on) raise.minT = 0.3;
      return raise.want;
    },
    signature,
    /** tests: drop him from a height at (x, z) (y over the ground there), falling straight into the glide */
    drop(x, z, y = 6, vx = 0, vz = 0) {
      hero.release();
      hero.place(x, z, hero.facing);
      const h = world.standHeight(x, z);
      mover.y = mover.pos.y = h + y;
      mover.air = { fall: true };
      mover.airT = 0;
      mover.vy = -0.5;
      mover.vel.set(vx, 0, vz);
      return true;
    },
    camYRate: 4,
  }));
  return hero;
}

// the bones the scamper and the glide take over from the walk
const QUAD_FADE = ['hips', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
const GLIDE_FADE = ['armL', 'foreL', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'tail0', 'tail1', 'tail2'];
