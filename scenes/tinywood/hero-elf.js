import * as THREE from 'three';
import { buildElfRig, ELF_ACTIONS, ELF, BOW, elfSit, setWorldTurn, fadeBone } from './hero-elf-model.js';
import { buildSeed } from './hero-elf-seed.js';
import { makeArrows } from './hero-elf-bow.js';
import { makeHealth, HEALTH_ACTIONS } from './hero-elf-health.js';
import { makeHero, TAU, PACE, clamp, clamp01, sstep, lerp, wrapAngle, Spring, Swing, insideCollider } from '../crypt/hero-kit.js';
import { PLAY } from './characters-controls.js';

// The wood-elf, Tiny Wood's first hero (docs/tinywood/DESIGN.md section 14; docs/tinywood/heroes.md section 9): a
// tiny forest archer, slender and light on the feet, at the mouse-world's scale (1.4 m). The body is hero-elf-model.js,
// the arrows hero-elf-bow.js, the dandelion seed hero-elf-seed.js.
//
//   WASD   a quiet, graceful walk (screen relative); Shift a light run, the cloak streaming
//   Space  a nimble leap (a long split leap while running); a low rail in front is vaulted; off any drop over about
//          1.5 m (the stump's top, its stair, Mossrock's ledges, a cap) a dandelion seed pops open from the pouch and
//          the elf floats down under it, steering, the cloak flared like a leaf; on landing it is let go and drifts off
//   Q      the bow (the dark rework, Dec 4: it kills; docs/tinywood/fight.md). A tap is a snap shot at the best target
//          in front (a foe, a world target, a berry, the lost bell) or straight ahead. Held, she draws further: a
//          harder, flatter, longer shot, and a full draw is aimed at the weak spot. 24 arrows; they stick and stay,
//          and she takes them back by walking over them. Near a flame the arrow on the string is lit
//   hearts 5, in half steps: hurt(n, from), heal(n), setCheckpoint(x, z). At zero she falls, the screen dips to
//          black and she wakes at the checkpoint (hero-elf-health.js)
//   E      use what is in front with a gesture (talk, reach, blow, pat, a courtly bow); else a reach
//   idle   a hand at the brow scanning the trees, testing the bowstring, sitting down on the moss for a while
// A warm lantern-bead hangs from the belt: a night light (none at noon), its glass glowing by itself by day.
// The slot word is still 'mouse' (who): the world's `who` lists, the story's lines and the eggs keep working; the
// controls take 'mouse' as another name for 'elf' (setMode, heroes.mouse, ?mode=mouse).
// World events (kind 'elf'): the kit's 'step', 'land', 'hero'; 'hop' { x, z, run, vault? }, 'glide' { on, x, y, z },
// 'arrow' { phase: 'draw' | 'loose' | 'hit' | 'pickup' | 'empty', id, surface, lit, power, x, y, z }, 'quiver' { n, max },
// 'hurt', 'heal', 'death', 'respawn', 'checkpoint', 'slow' (hero-elf-health.js), 'blow' { x, y, z, dx, dz }.

export const KIND = 'elf';
export const WHO = 'mouse';
export const MOVE = { walk: 1.25, run: 3.0, accel: 10, turnRate: 12, maxStep: 0.45 };
// the leap and the glide (metres, seconds; the kit's gravity is 14 m/s/s): 0.85 m standing, a longer lower one running
export const HOP = { vy: 4.9, vyRun: 4.3, carry: 1.05 };
export const VAULT = { max: 1.15, min: 0.2, reach: 1.15, speed: 3.0, clear: 0.4 };
export const GLIDE = { minDrop: 1.5, sink: 1.1, speed: 2.4, steer: 2.6, open: 0.26, wait: 0.08 };
// the lantern-bead: warm, so the elf reads against the green gloom at night
export const LAMP = { radius: 3.6, intensity: 1.6, color: '#ffc874', pulse: 0.08, pulseRate: 1.3 };
// the shot, in seconds from the key: reach for an arrow, nock it, the soonest it can be loosed (a snap shot), the full
// draw (held), the follow through after the loose; `draw` is the string's depth (metres), `turn` how fast she turns
// to her target while she draws (radians a second), `maxHold` how long a full draw can be held before it looses itself
export const SHOT = { reach: 0.14, nock: 0.26, min: 0.42, full: 1.05, follow: 0.3, draw: 0.4, turn: 9, maxHold: 20 };
/** how far the bow is drawn (0..1) t seconds into the shot: quick at first, the last of it slow */
export const drawAt = (t) => {
  const d = clamp01((t - SHOT.nock) / (SHOT.full - SHOT.nock));
  return 1 - (1 - d) * (1 - d);
};
const IDLES = [['look', 1.6], ['scan', 1.4], ['string', 1.0], ['rest', 0.8]];
const GAIT = {
  stride: 1.0, knee: 0.85, bob: 0.5, twist: 0.65, lean: 1.0, arms: 0.75, armL: 0.35, elbows: 0.75, head: 0.45,
  breath: 1.0, breathPeriod: 3.9, sway: 0.65, armOut: 0.07, elbow: 0.14,
  cycle: 1.2, runCycle: 1.95,
};

const _v = new THREE.Vector3();
const _g = new THREE.Vector3();
const _n = new THREE.Vector3();

export function build(ctx) {
  const { world, env } = ctx;
  const L = ctx.layout || null;
  const { R, M, anchors } = buildElfRig(KIND);
  const B = R.index;
  const CHAIN_L = ['hips', 'chest', 'armL', 'foreL', 'handL'].map((n) => B[n]);
  const CHAIN_BEAD = [B.hips];
  const seed = buildSeed(ctx);
  const arrows = makeArrows(ctx, KIND);

  // state the moves share
  const glide = { on: false, t: 0, open: 0, k: 0, wait: 0, swing: new Spring(40, 5, -0.5, 0.5) };
  const hop = { land: 0, split: 0 };
  const shot = { pick: null, loosed: false, at: 1e9, power: 0, lit: false, auto: null, poseLit: false };
  let health = null;
  const carry = { k: 0 };
  const pull = { k: 0, extra: 0 }; // the string's draw (0..1) and a little more (the string test)
  const capeP = new Spring(70, 8, -1.2, 0.35);
  const beadX = new Swing(0.06, 3.0, 0.7);
  const beadZ = new Swing(0.06, 3.0, 0.7);
  const dr = { vx: 0, vz: 0 };
  let hero = null, mover = null, lamp = null, glass = null, glassBase = null;

  const actions = {
    ...ELF_ACTIONS,
    interact: ELF_ACTIONS.reach,
    // still poses for tests and captures: pose('elf', 'glide' | 'leap' | 'aim')
    // a tiny ease, not 0: at phase 0 a zero ease is 0 / 0 in the kit's envelope and the pose turns to NaN
    glide: { dur: 1, in: 1e-4, out: 1e-4 },
    aim: { dur: 1, in: 1e-4, out: 1e-4 },
    leap: {
      dur: 0.9, in: 0.05, out: 0.2,
      update(dt, a) {
        if (a.t > 0.12 && !mover.air) a.t = Math.max(a.t, a.dur - 0.2);
      },
      pose(P, B2, a, s) {
        const w = a.w;
        const up = clamp01(mover.vy / 4);
        const k = mover.air || s.frozen ? 1 : 0;
        const sp = a.data.run ? 1 : 0;
        // standing: knees tucked, arms lifting; running: a long split leap, the front leg reaching
        P.r(B2.thighL, ((-0.85 + 0.3 * up) * (1 - sp) - 1.15 * sp) * w * k, 0, 0);
        P.r(B2.thighR, ((-0.6 + 0.3 * up) * (1 - sp) + 0.75 * sp) * w * k, 0, 0);
        P.r(B2.shinL, (1.25 * (1 - sp) + 0.15 * sp) * w * k, 0, 0);
        P.r(B2.shinR, (1.0 * (1 - sp) + 0.55 * sp) * w * k, 0, 0);
        P.r(B2.footL, 0.35 * w * k, 0, 0);
        P.r(B2.footR, 0.45 * w * k, 0, 0);
        P.r(B2.armR, (-0.6 - 0.5 * up) * w, 0, -0.55 * w);
        P.r(B2.armL, (-0.3 - 0.2 * up) * w, 0, 0.35 * w);
        P.r(B2.chest, (0.12 * sp - 0.06 * up) * w, 0, 0);
        P.r(B2.head, -0.08 * up * w, 0, 0);
        P.r(B2.cape, -0.35 * w * k, 0, 0);
      },
    },
    // Q: reach over the shoulder for an arrow, nock it, raise the bow and draw (as long as the key is held), loose,
    // follow through
    shoot: {
      dur: SHOT.full + SHOT.follow + 0.2, in: 0.1, out: 0.22, keepLook: false,
      start(a) {
        shot.loosed = false;
        shot.at = 1e9;
        shot.power = 0;
        a.dur = SHOT.maxHold + 5; // (held: the loose sets the real end)
      },
      update(dt, a) {
        const t = a.t;
        if (hero.state.frozen) {
          // a still (pose 'shoot'): the arrow on the string, nothing loosed
          R.show('nock', t > SHOT.nock - 0.04 && t < SHOT.full + 0.02);
          return;
        }
        if (shot.loosed) return;
        mover.frozen = Math.max(mover.frozen, 0.12);
        aimStep(dt);
        R.show('nock', t > SHOT.nock - 0.04);
        // a flame in reach lights the arrow on the string
        if (!shot.lit && t > SHOT.reach && arrows.flameNear(mover.pos.x, mover.pos.y + 0.9, mover.pos.z)) shot.lit = true;
        shot.power = drawAt(t);
        const held = shot.auto !== null ? shot.power < shot.auto - 1e-4 : hero.state.keys.second;
        if (t >= SHOT.min && (!held || t > SHOT.maxHold)) {
          loose(t);
          a.dur = t + SHOT.follow;
          mover.frozen = Math.max(mover.frozen, SHOT.follow * 0.55);
        }
      },
      end() {
        R.show('nock', false);
        shot.pick = null;
        shot.auto = null;
        shot.lit = false;
        pull.k = 0;
      },
      pose(P, B2, a) {
        shootPose(P, a.t, a.w, shot.at);
      },
    },
    ...HEALTH_ACTIONS,
  };

  hero = makeHero(ctx, {
    kind: KIND,
    label: 'Elf',
    rig: R,
    scale: 1,
    size: { height: ELF.height, radius: 0.22 },
    focus: 0.82,
    move: MOVE,
    gait: GAIT,
    pool: { rx: 0.36, rz: 0.28, strength: 0.9 },
    actions,
    idles: IDLES,
    lights: [{ name: 'bead', bone: 'bead', at: anchors.bead, radius: LAMP.radius, color: LAMP.color, intensity: LAMP.intensity, flicker: 0 }],
    update(dt, s, h) {
      step(dt, s, h);
    },
    pose(P, B2, s) {
      posePlus(P, B2, s);
    },
    draw(s) {
      drawPlus(s);
    },
    onKey(name, down, s) {
      if (health?.dead) return true; // nothing while she is down
      if (name === 'signature') {
        if (down) signature();
        return true;
      }
      if (name === 'second') {
        if (down) draw();
        return true;
      }
      if (name === 'interact' && down && (glide.on || mover.air)) return true; // nothing to use in mid-air
      return false;
    },
    onActive(on) {
      if (!on) hero.rig.show('nock', false);
    },
  });
  mover = hero.mover;
  hero.who = WHO;
  hero.playPpu = PLAY.elf ?? PLAY.mouse ?? 26;
  hero.materials = M;
  hero.anchors = anchors;
  hero.bowPull = pull;
  hero.arrows = arrows;
  health = makeHealth(ctx, hero, KIND);
  // the lantern-bead: a night light (none at noon), its glass glowing by itself
  lamp = hero.light('bead');
  lamp.night = true;
  glass = M.glow;
  glassBase = glass.uniforms.uEmissive.value.clone();

  // ---- the mover: leap arcs, the glide, out of the trunk, deep water as a wall low over it ----
  const baseUpdate = mover.update.bind(mover);
  const baseDeep = mover._tooDeep.bind(mover);
  mover._tooDeep = (x, z, hh) => {
    if (!baseDeep(x, z, hh)) return false;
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
      const open = glide.open;
      const w = env.wind || { x: 0, y: 0 };
      const tx = ix * GLIDE.speed + w.x * 0.25 * open, tz = iz * GLIDE.speed + w.y * 0.25 * open;
      const k = 1 - Math.exp(-dt * GLIDE.steer * (0.3 + 0.7 * open));
      mover.vel.x += (tx - mover.vel.x) * k;
      mover.vel.z += (tz - mover.vel.z) * k;
      const lev = L?.waterLevelAt?.(mover.pos.x, mover.pos.z);
      const overWater = lev !== null && lev !== undefined && L.waterDepthAt(mover.pos.x, mover.pos.z) > 0.3 && mover.y - lev < 2.2;
      if (overWater) {
        shoreDir(mover.pos.x, mover.pos.z, _g);
        mover.vel.x += _g.x * 3 * dt;
        mover.vel.z += _g.z * 3 * dt;
      }
      const grav = 14 * (1 - open) + 2.5 * open;
      let v = mover.vy - grav * dt;
      const sink = overWater && open > 0.6 ? 0.05 : GLIDE.sink;
      if (v < -sink) v = lerp(v, -sink, 1 - Math.exp(-dt * 6 * open));
      mover.vy = v + 14 * dt;
    } else {
      const sp = (mover.running ? mover.run : mover.walk) * PACE.k;
      const k = 1 - Math.exp(-dt * 1.6);
      if (ix || iz) {
        mover.vel.x += (ix * sp - mover.vel.x) * k * 0.6;
        mover.vel.z += (iz * sp - mover.vel.z) * k * 0.6;
      }
    }
    const sp = Math.hypot(mover.vel.x, mover.vel.z);
    if (sp > 0.35) {
      const d = wrapAngle(Math.atan2(mover.vel.x, mover.vel.z) - mover.facing);
      mover.facing = wrapAngle(mover.facing + Math.sign(d) * Math.min(Math.abs(d), dt * 4.5));
    }
  }
  /** falling inside a trunk with a `top` (walked off the stump's top edge): out to its bark */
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
    hero.camY = true;
    if (hero.state.act?.name === 'leap') hero.setAction('idle');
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
  function shoreDir(x, z, out) {
    const e = 0.8;
    const gx = L.waterDepthAt(x + e, z) - L.waterDepthAt(x - e, z);
    const gz = L.waterDepthAt(x, z + e) - L.waterDepthAt(x, z - e);
    const l = Math.hypot(gx, gz) || 1;
    return out.set(-gx / l, 0, -gz / l);
  }

  /** Space: a leap (a long split leap while running), or a vault over a low rail in front */
  function signature() {
    if (mover.air || hero.state.frozen || mover.frozen > 0.05 || health.dead) return false;
    if (hero.state.act?.name === 'shoot') return false;
    if (vault()) return true;
    const run = hero.state.runK > 0.5 && hero.state.moveK > 0.5;
    mover.air = { fall: true };
    mover.airT = 0;
    mover.vy = run ? HOP.vyRun : HOP.vy;
    if (!run && Math.hypot(mover.input.x, mover.input.y) > 0.1) {
      const sp = mover.walk * PACE.k * HOP.carry;
      mover.vel.x = mover.input.x * sp;
      mover.vel.z = mover.input.y * sp;
    }
    hero.play('leap', { run });
    flecks(run ? 6 : 5, 0.7);
    world.emit('hop', { kind: KIND, x: mover.pos.x, z: mover.pos.z, run });
    return true;
  }
  function flecks(n, k) {
    const x = mover.pos.x, z = mover.pos.z;
    const surface = world.surfaceAt?.(x, z) || 'moss';
    const sf = mover.y > world.heightAt(x, z) + 0.3 ? (surface === 'fungus' ? 'fungus' : 'wood') : surface;
    ctx.fx?.ring?.(sf, x, mover.y, z, n, k);
  }
  /** a low, thin thing with a top in front (the stump's lookout rail): a high leap over it */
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
    hero.play('leap', { run: false });
    flecks(6, 0.8);
    world.emit('hop', { kind: KIND, x: x0, z: z0, run: false, vault: best.kind || true });
    return true;
  }

  // ---- Q: the bow -------------------------------------------------------------------------------------------
  /** where the shot starts (the nocked arrow's tip, from the body when nothing is drawn yet) */
  function nockPoint(out) {
    const f = mover.facing;
    return out.set(mover.pos.x + Math.sin(f) * 0.55, mover.pos.y + 1.12, mover.pos.z + Math.cos(f) * 0.55);
  }
  /**
   * Q: start the shot. From a script: draw() is a snap shot, draw({ power: 1 }) draws to that power (0..1) and looses
   * by itself. From the key the draw lasts as long as Q is held.
   */
  function draw(o = null) {
    if (health.dead || mover.air || glide.on || hero.state.frozen) return false;
    const act = hero.state.act?.name;
    if (act === 'shoot' || act === 'flinch') return false;
    if (arrows.quiver.n <= 0) {
      // an empty quiver: a shrug
      hero.play('shrug');
      world.emit('arrow', { kind: KIND, phase: 'empty', id: null, x: mover.pos.x, y: mover.pos.y, z: mover.pos.z });
      return false;
    }
    shot.auto = o && o.power !== undefined ? clamp01(o.power) : null;
    shot.lit = false;
    mover.vel.set(0, 0, 0);
    mover.faceGoal = null;
    hero.play('shoot');
    aimStep(0, true);
    world.emit('arrow', { kind: KIND, phase: 'draw', id: shot.pick?.id ?? null, x: mover.pos.x, y: mover.pos.y, z: mover.pos.z });
    return true;
  }
  /** while she draws: she turns to the best target in front of the stick (else of her own facing) */
  function aimStep(dt, first = false) {
    nockPoint(_n);
    let f = mover.facing;
    const ix = mover.input.x, iz = mover.input.y;
    const stick = Math.hypot(ix, iz) > 0.3;
    if (stick) f = Math.atan2(ix, iz);
    const pick = arrows.pick(_n, f, 1, shot.lit);
    shot.pick = pick ? pick.t : null;
    if (pick) {
      if (pick.how === 'foe') pick.t.aim(_g, false);
      else {
        const t = pick.t, p = t.pos;
        if (p === undefined) _g.set(t.x, 0, t.z);
        else if (Array.isArray(p)) _g.set(p[0], 0, p[2]);
        else _g.set(p.x, 0, p.z);
      }
      f = Math.atan2(_g.x - mover.pos.x, _g.z - mover.pos.z);
    } else if (!stick) return;
    const d = wrapAngle(f - mover.facing);
    const step = first ? Math.min(Math.abs(d), 0.6) : Math.min(Math.abs(d), SHOT.turn * dt);
    mover.facing = wrapAngle(mover.facing + Math.sign(d) * step);
    mover.faceGoal = null;
  }
  function loose(t) {
    shot.loosed = true;
    shot.at = t;
    R.show('nock', false);
    arrows.nockFire(null);
    pull.k = 0;
    if (!arrows.take()) return;
    nockPoint(_n);
    const pick = arrows.pick(_n, mover.facing, shot.power, shot.lit);
    arrows.loose(_n, mover.facing, pick, hero, shot);
    shot.lit = false;
  }

  // the shot's pose t seconds in (weight w; `lo` the time it was loosed, or a big number): see SHOT
  function shootPose(P, t, w, lo = 1e9) {
    const loosed = t >= lo;
    const reach = sstep(0.0, SHOT.reach, t) * (1 - sstep(SHOT.reach, SHOT.nock, t));
    const raise = sstep(SHOT.reach * 0.7, SHOT.min - 0.04, t) * (1 - sstep(lo + 0.1, lo + SHOT.follow, t));
    const hold = t > SHOT.full && !loosed ? 0.012 * Math.sin(t * 23) : 0; // a full draw held trembles a little
    const drawK = loosed ? 0 : drawAt(t) + hold;
    const follow = loosed ? sstep(lo, lo + 0.05, t) * (1 - sstep(lo + 0.14, lo + SHOT.follow, t)) : 0;
    // the archer's stance: the left shoulder to the target, the feet apart
    const st = raise * w;
    P.r(B.hips, 0, -0.55 * st, 0);
    P.r(B.chest, -0.04 * st, -0.35 * st, 0);
    P.r(B.head, 0.04 * st, 0.85 * st, 0);
    P.r(B.thighL, -0.22 * st, 0, 0.12 * st);
    P.r(B.thighR, 0.18 * st, 0, -0.1 * st);
    P.r(B.shinR, 0.12 * st, 0, 0);
    fadeBone(P, B.armL, st);
    fadeBone(P, B.foreL, st);
    // the bow arm straight out at the target (turned back against the stance)
    P.r(B.armL, -1.52 * st, 0.95 * st, 0.06 * st);
    P.r(B.foreL, -0.06 * st, 0, 0);
    // the string hand: over the shoulder to the quiver, then to the string, drawn back to the cheek
    fadeBone(P, B.armR, w);
    fadeBone(P, B.foreR, w);
    const r = reach * w, d = (raise * (1 - reach)) * w;
    P.r(B.armR, -3.05 * r + (-1.5 + 0.08 * drawK) * d, (0.2 * r + (0.95 - 0.12 * drawK) * d), -0.05 * r);
    P.r(B.foreR, -1.7 * r + (-0.45 - 1.6 * drawK) * d, 0.2 * d, 0);
    P.r(B.head, 0.1 * r, -0.25 * r, 0);
    // after the loose the string hand flies back past the ear
    P.r(B.armR, -0.15 * follow * w, 0.25 * follow * w, 0);
    P.r(B.foreR, 0.5 * follow * w, 0, 0);
    pull.k = clamp01(drawK);
  }

  // ---- every step: the glide's opening, the bead, landings, the cloak --------------------------------------
  let wasAir = false;
  // a flinch ate a draw (final critic 4): with Q still held she draws again as the flinch ends, no second press
  // (whether the flinch ate a draw or Q went down in the flinch, where a press does nothing: a hit every 1.45 s
  // from a sneak at her side otherwise eats every draw she starts, and she dies with a full quiver)
  const redraw = { was: null };
  function redrawStep(s) {
    const act = s.act?.name || null;
    // (the quiver may be empty, she may be in the air: then the held key is spent like any other press)
    if (redraw.was === 'flinch' && act !== 'flinch' && act !== 'shoot' && s.keys?.second && !health.dead && arrows.quiver.n > 0) draw();
    redraw.was = act;
  }
  function step(dt, s) {
    redrawStep(s);
    const fz = s.frozen?.name || null;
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
    if (wasAir && !mover.air) {
      if (!glide.on && glide.k < 0.3 && !fz) flecks(7, 0.85);
      hop.land = Math.max(hop.land, 0.6);
    }
    wasAir = !!mover.air;
    hop.land = Math.max(0, hop.land - dt * 4);
    // the bead's slow glow
    const pulse = 1 + LAMP.pulse * Math.sin(world.time * LAMP.pulseRate * TAU * 0.25);
    lamp.k = pulse;
    glass.uniforms.uEmissive.value.copy(glassBase).multiplyScalar(0.94 + 0.12 * (pulse - 1) / LAMP.pulse * 0.5);
    // the cloak streams out behind with speed, swings with a stop; the bead swings on its thread
    const vx = mover.vel.x, vz = mover.vel.z;
    const f = mover.facing, sf = Math.sin(f), cf = Math.cos(f);
    const ax = clamp((vx - dr.vx) / dt, -30, 30), az = clamp((vz - dr.vz) / dt, -30, 30);
    dr.vx = vx;
    dr.vz = vz;
    const aF = ax * sf + az * cf;
    const aL = ax * cf - az * sf + mover.speed * (mover.turnVel || 0);
    const posed = !!s.frozen;
    capeP.step(dt, -(0.12 * s.moveK + 0.45 * s.runK) * Math.min(1.4, s.speed / 1.25) - (mover.air && !glide.on ? 0.25 : 0), posed ? 0 : aF * 0.8);
    beadX.step(dt, posed ? 0 : (aF / 0.06) * 0.25 + s.bobA * 0.03);
    beadZ.step(dt, posed ? 0 : (-aL / 0.06) * 0.25);
    seed.update(dt);
    if (!glide.on && fz !== 'glide' && seed.state === 'held') seed.release(mover.vel.x, mover.vel.z);
    if (fz && fz !== 'glide' && seed.state !== 'hidden') seed.hide();
    arrows.update(dt);
    health.update(dt);
    // carrying the blackberry over the head (flora's berry rides over its holder): the right hand up under it
    const berry = ctx.modules?.flora?.berry;
    const holding = !!berry && berry.state === 'carried' && Math.hypot(berry.pos.x - mover.pos.x, berry.pos.z - mover.pos.z) < 0.08;
    carry.k += ((holding && !fz ? 1 : 0) - carry.k) * (1 - Math.exp(-dt * 6));
    if (fz === 'aim') {
      R.show('nock', true);
      pull.k = 1;
    }
  }

  // ---- the pose on top of the kit's: the bow carried, the cloak, the glide, a landing --------------------------
  function posePlus(P, B2, s) {
    const t = s.time;
    const m = s.moveK, rk = s.runK;
    const act = s.act?.name;
    const aim = s.frozen?.name === 'aim';
    const shooting = act === 'shoot' || aim;
    if (aim) shootPose(P, SHOT.full, 1);
    if (!shooting) pull.k = 0;
    // the bow arm a little out from the side while it carries the bow
    if (!shooting && act !== 'string') {
      P.r(B.armL, 0.05 * m, 0, 0.07 + 0.05 * rk);
      P.r(B.foreL, -0.15 - 0.35 * rk, 0, 0);
    }
    // the cloak's back
    P.r(B.cape, capeP.x, 0, 0);
    // a carried blackberry: the right hand up under it
    if (carry.k > 0.001 && !shooting) {
      fadeBone(P, B.armR, carry.k);
      fadeBone(P, B.foreR, carry.k);
      P.r(B.armR, -2.85 * carry.k, 0, 0.12 * carry.k);
      P.r(B.foreR, -0.45 * carry.k, 0, 0);
      P.r(B.head, -0.12 * carry.k, 0, 0);
    }
    // the glide: the right hand up holding the seed's stalk, the bow out low at the side, the legs together and
    // trailing, the cloak flared out behind like a leaf
    const g = glide.k;
    if (g > 0.001) {
      for (const b of GLIDE_FADE) fadeBone(P, B[b], g);
      const reach = glide.t < 0.5 ? sstep(0, 0.25, glide.t) : 1;
      const dip = glide.t < 0.5 ? sstep(0, 0.08, glide.t) * (1 - sstep(0.1, 0.24, glide.t)) : 0;
      P.r(B.armR, (-2.95 * reach + 0.7 * dip) * g, 0, (-0.12 - 0.4 * dip) * g);
      P.r(B.foreR, (-0.08 - 0.5 * dip) * g, 0, 0);
      P.r(B.armL, 0.2 * g, 0, 0.55 * g);
      P.r(B.foreL, -0.25 * g, 0, 0);
      const kick = Math.sin(t * 2.6), kick2 = Math.sin(t * 2.6 + 1.4);
      P.r(B.thighL, (-0.12 + 0.1 * kick) * g, 0, 0.03 * g);
      P.r(B.thighR, (0.05 + 0.1 * kick2) * g, 0, -0.03 * g);
      P.r(B.shinL, (0.35 + 0.1 * kick2) * g, 0, 0);
      P.r(B.shinR, (0.55 + 0.1 * kick) * g, 0, 0);
      P.r(B.footL, 0.55 * g, 0, 0);
      P.r(B.footR, 0.6 * g, 0, 0);
      P.r(B.hips, glide.swing.x * g, 0, 0);
      P.r(B.chest, -0.05 * g, 0, 0.05 * Math.sin(t * 1.3) * g);
      P.r(B.head, -0.1 * g, 0, 0);
      P.r(B.cape, (-0.72 + 0.1 * Math.sin(t * 8)) * g, 0, 0.06 * Math.sin(t * 6) * g);
      P.s(B.cape, 1 + 0.18 * g, 1, 1);
    }
    // landing: a soft little give at the knees
    if (hop.land > 0.001) {
      const k = Math.sin(Math.min(1, hop.land) * Math.PI * 0.5);
      P.t(B.hips, 0, -0.05 * k, 0);
      P.r(B.thighL, -0.32 * k, 0, 0);
      P.r(B.thighR, -0.32 * k, 0, 0);
      P.r(B.shinL, 0.6 * k, 0, 0);
      P.r(B.shinR, 0.6 * k, 0, 0);
      P.r(B.footL, -0.28 * k, 0, 0);
      P.r(B.footR, -0.28 * k, 0, 0);
      P.r(B.chest, 0.1 * k, 0, 0);
    }
    // the bow (after every arm turn): carried tilted forward as the elf walks, lower and angled while running, out
    // low in the glide; held up for the string test; upright with a little cant when drawn, the string at the archer
    setWorldTurn(P, B.bow, CHAIN_L, 0.08 + 0.18 * m + 0.3 * rk + 0.05 * Math.sin(s.phase * TAU) * m - 0.3 * g, 0, 0.06 + 0.04 * rk + 0.3 * g);
    if (act === 'string') setWorldTurn(P, B.bow, CHAIN_L, 0.2, 0.15, 1.2, s.act.w);
    if (act === 'sit' || act === 'rest') setWorldTurn(P, B.bow, CHAIN_L, 0.05, 0.25, 1.5, s.act.w);
    if (shooting) {
      const w = aim ? 1 : s.act.w * sstep(SHOT.reach * 0.7, SHOT.min - 0.06, s.act.t);
      setWorldTurn(P, B.bow, CHAIN_L, 0, 0, 0.14, w);
    }
    // the string: drawn back towards the archer along the bow's own -z
    P.t(B.pull, 0, 0, -SHOT.draw * pull.k + pull.extra);
    // the bead hangs straight down from the belt, swinging (last)
    setWorldTurn(P, B.bead, CHAIN_BEAD, beadX.a, 0, beadZ.a);
    // shut eyes (a laugh) hide the open ones (the kit shows them every frame for its blink)
    if (R.shown('shut')) R.show('eyes', false);
  }

  // after it is placed each frame: the seed rides the raised right hand; the arrows
  function drawPlus(s) {
    if (glide.on || s.frozen?.name === 'glide' || (glide.k > 0.05 && seed.state === 'held')) {
      const p = hero.worldPoint('hand', _v);
      const vx = mover.vel.x, vz = mover.vel.z;
      const f = mover.facing;
      const fwd = vx * Math.sin(f) + vz * Math.cos(f), side = vx * Math.cos(f) - vz * Math.sin(f);
      seed.hold(glide.open * glide.k, p.x, p.y + 0.05, p.z, clamp(fwd * 0.05, -0.2, 0.2), clamp(-side * 0.05, -0.2, 0.2), f);
    }
    // the lit arrow on the string: its flame at the arrow's head
    const a = s.act;
    const litNow = (a?.name === 'shoot' && shot.lit && !shot.loosed && a.t > SHOT.nock) || (s.frozen?.name === 'aim' && shot.poseLit);
    arrows.nockFire(litNow ? hero.worldPoint('nock', _v) : null);
    if (!arrows.external) arrows.draw();
    // the blink while nothing can hit her
    R.group.visible = hero.shown && health.blinkOn;
  }

  const _wp = new THREE.Vector3();
  const sitS = { goal: 0, k: 0, seat: 0 };
  const BONE_OF = { tip: 'bow', bead: 'bead', nose: 'head', head: 'head', brow: 'head', hand: 'handR', handL: 'handL', seat: 'hips', nock: 'pull' };
  Object.defineProperties(hero, Object.getOwnPropertyDescriptors({
    seed,
    /** the moves' state, read only (tests and the story) */
    get gliding() {
      return glide.on;
    },
    get drawing() {
      return hero.state.act?.name === 'shoot';
    },
    /** the lantern-bead never goes up like the mouse's lantern (life's moths read this) */
    lanternRaised: false,
    signature,
    /**
     * Q from a script: shoot() is a snap shot, shoot({ power: 1 }) a full draw that looses by itself (at the best
     * target in front: a foe, a world target, a berry, the bell; else straight ahead). False when it can't (in the
     * air, already shooting, an empty quiver).
     */
    shoot: draw,
    /** the shot now: { drawing, power 0..1, lit } */
    get shot() {
      return shot;
    },
    // ---- the hearts and the quiver (hero-elf-health.js, hero-elf-bow.js; docs/tinywood/fight.md) ----
    health,
    get hearts() {
      return health.hearts;
    },
    get maxHearts() {
      return health.max;
    },
    get dead() {
      return health.dead;
    },
    hurt: (n, from) => health.hurt(n, from),
    heal: (n) => health.heal(n),
    setCheckpoint: (x, z, ry) => health.setCheckpoint(x, z, ry),
    get checkpoint() {
      return health.st.check;
    },
    slow: (seconds, k) => health.slow(seconds, k),
    get quiver() {
      return arrows.quiver;
    },
    refill: (n) => arrows.refill(n),
    /** stills: pose('elf', 'aim') with a lit arrow on the string */
    litPose(on = true) {
      shot.poseLit = !!on;
      return true;
    },
    /** a named anchor in the world after the last draw: 'hand', 'handL', 'head', 'nose', 'tip', 'bead', 'seat', 'nock' */
    worldPoint(name, out = _wp) {
      const a = anchors[name] || anchors.head;
      return R.worldPoint(B[BONE_OF[name] || 'head'], a[0], a[1], a[2], out);
    },
    /** the mouse body's sit, for things that call it (benches): a sit on the moss, sit(false) gets up */
    sit(on, o = {}) {
      if (on) hero.play('sit', { seat: o.seat ?? 0, dur: o.dur ?? 4 });
      else if (hero.state.act?.name === 'sit' || hero.state.act?.name === 'rest') hero.setAction('idle');
      sitS.goal = on ? 1 : 0;
      return !!on;
    },
    get sitting() {
      const a = hero.state.act?.name;
      return a === 'sit' || a === 'rest';
    },
    /** tests: drop the elf from a height at (x, z) (y over the ground there), straight into the glide */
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
    stats() {
      const tris = R.meshes.reduce((n, m) => n + m.mesh.geometry.index.count / 3, 0);
      return { triangles: tris, meshes: R.meshes.length, bones: R.bones.length };
    },
    /** how high a carried thing rides over the feet (flora's berry: holder.height) */
    height: 1.5,
    camYRate: 4,
  }));
  void elfSit;
  void BOW;
  return hero;
}

// the bones the glide takes over from the walk
const GLIDE_FADE = ['armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
