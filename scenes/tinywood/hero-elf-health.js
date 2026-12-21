import { sstep, clamp } from '../crypt/hero-kit.js';

// The archer's hearts (the dark rework, Dec 4; docs/tinywood/fight.md). hero-elf.js makes one and puts its calls on
// the hero: hearts, maxHearts, hurt(n, from), heal(n), setCheckpoint(x, z), slow(seconds, k), dead, god.
//
// Five hearts in half-heart steps. A hit takes hearts, knocks her back a step, plays a short flinch and gives a
// moment in which nothing can hit her. At zero she falls, the screen dips to black, and she wakes at the checkpoint
// with full hearts. World events (kind 'elf'):
//   'hurt' { n, hearts, max, from, id, x, y, z }     'heal' { n, hearts, max }
//   'death' { from, id, x, y, z }                   'respawn' { x, z }     (the foe kit resets the fight on this)
//   'checkpoint' { x, z }                           'slow' { on, seconds }

export const HEALTH = {
  hearts: 5,
  noHit: 1.1, // seconds nothing can hit her after a hit
  flinch: 0.34, // the flinch's length (she can't move for it)
  knock: 3.4, // the push away from what hit her (metres a second, fading)
  fall: 1.25, // death: seconds until the screen starts to dip
  dark: 0.7, // the dip to black
  hold: 0.5, // black held (she is moved to the checkpoint here)
  wake: 1.0, // the screen comes back as she gets up
  wakeNoHit: 1.6,
  slowK: 0.45, // silk: her speed while slowed
  minArrows: 8, // she wakes with at least this many arrows
};

/** lying on her back, weighted k (the death and the waking) */
export function downPose(P, B, k) {
  if (k < 0.001) return;
  P.r(B.hips, -1.48 * k, 0, 0.12 * k);
  P.t(B.hips, 0, -0.6 * k, -0.2 * k);
  P.r(B.chest, 0.1 * k, 0, 0);
  P.r(B.head, 0.25 * k, 0.5 * k, 0);
  P.r(B.armL, 0.3 * k, 0, 1.15 * k);
  P.r(B.armR, 0.2 * k, 0, -0.95 * k);
  P.r(B.foreR, -0.5 * k, 0, 0);
  P.r(B.thighL, 0.12 * k, 0, 0.14 * k);
  P.r(B.thighR, -0.35 * k, 0, -0.1 * k);
  P.r(B.shinR, 0.75 * k, 0, 0);
}

/** the three actions the hearts need, in the kit's action format */
export const HEALTH_ACTIONS = {
  flinch: {
    dur: HEALTH.flinch, in: 0.04, out: 0.16,
    pose(P, B, a) {
      const w = a.w;
      P.r(B.chest, -0.38 * w, 0.2 * w, 0);
      P.r(B.head, -0.3 * w, -0.2 * w, 0.1 * w);
      P.r(B.armR, -0.5 * w, 0, -0.7 * w);
      P.r(B.armL, -0.3 * w, 0, 0.5 * w);
      P.r(B.thighL, 0.25 * w, 0, 0);
      P.r(B.shinL, 0.3 * w, 0, 0);
      P.t(B.hips, 0, -0.04 * w, -0.05 * w);
    },
  },
  // she falls: knees first, then onto her back (cut short by the waking)
  die: {
    dur: 30, in: 0.05, out: 0.05,
    pose(P, B, a) {
      const k = sstep(0.05, 0.8, a.t);
      const kneel = sstep(0, 0.3, a.t) * (1 - sstep(0.35, 0.7, a.t));
      P.t(B.hips, 0, -0.22 * kneel, 0);
      P.r(B.thighL, -0.5 * kneel, 0, 0);
      P.r(B.thighR, -0.3 * kneel, 0, 0);
      P.r(B.shinL, 1.0 * kneel, 0, 0);
      P.r(B.shinR, 0.9 * kneel, 0, 0);
      P.r(B.chest, 0.3 * kneel, 0, 0);
      downPose(P, B, k);
    },
  },
  rise: {
    dur: HEALTH.wake, in: 0.02, out: 0.25,
    pose(P, B, a) {
      downPose(P, B, 1 - sstep(0.15, 0.8, a.k));
    },
  },
};

export function makeHealth(ctx, hero, kind = 'elf') {
  const { world } = ctx;
  const mover = hero.mover;
  const st = {
    hearts: HEALTH.hearts, max: HEALTH.hearts,
    noHit: 0, dead: null, god: false,
    check: { x: mover.pos.x, z: mover.pos.z, ry: mover.facing, set: false },
    slowT: 0, walk: mover.walk, run: mover.run,
    knock: { x: 0, z: 0 },
    fade: 0,
  };
  // the dip to black: a plain sheet over the canvas and under the interface, driven by the world's own time (so a
  // held capture shows it too)
  let sheet = null;
  function setFade(k) {
    k = clamp(k, 0, 1);
    if (k === st.fade) return;
    st.fade = k;
    if (typeof document === 'undefined') return;
    if (!sheet) {
      sheet = document.createElement('div');
      sheet.id = 'tw-fade';
      sheet.style.cssText = 'position:fixed;inset:0;background:#04050a;opacity:0;pointer-events:none;z-index:2;display:none';
      const ui = document.getElementById('ui');
      if (ui?.parentNode) ui.parentNode.insertBefore(sheet, ui);
      else document.body.appendChild(sheet);
    }
    sheet.style.display = k > 0.001 ? 'block' : 'none';
    sheet.style.opacity = String(Math.round(k * 16) / 16); // in steps, as a pixel fade would be
  }
  const fromWord = (f) => (typeof f === 'string' ? f : f?.kind || null);
  const round = (v) => Math.round(v * 2) / 2;

  const api = {
    st,
    get hearts() {
      return st.hearts;
    },
    get max() {
      return st.max;
    },
    get dead() {
      return !!st.dead;
    },
    get noHit() {
      return st.noHit > 0;
    },
    get slowed() {
      return st.slowT > 0;
    },
    /** take n hearts (half steps) from `from` (a foe, a word, or nothing). False when it did not land. */
    hurt(n = 0.5, from = null) {
      if (st.dead || st.noHit > 0 || st.god || !(n > 0)) return false;
      st.hearts = Math.max(0, round(st.hearts - n));
      st.noHit = HEALTH.noHit;
      const p = mover.pos;
      // a step back from what hit her
      const fx = from?.pos?.x ?? from?.x, fz = from?.pos?.z ?? from?.z;
      if (Number.isFinite(fx) && Number.isFinite(fz)) {
        const dx = p.x - fx, dz = p.z - fz, l = Math.hypot(dx, dz) || 1;
        st.knock.x = (dx / l) * HEALTH.knock;
        st.knock.z = (dz / l) * HEALTH.knock;
      }
      world.emit('hurt', { kind, n, hearts: st.hearts, max: st.max, from: fromWord(from), id: from?.id ?? null, x: p.x, y: p.y, z: p.z });
      if (st.hearts <= 0) {
        st.dead = { t: 0, moved: false, rose: false };
        mover.frozen = 0;
        hero.play('die');
        mover.frozen = 30;
        world.emit('death', { kind, from: fromWord(from), id: from?.id ?? null, x: p.x, y: p.y, z: p.z });
      } else {
        hero.play('flinch');
        mover.frozen = Math.max(mover.frozen, HEALTH.flinch);
      }
      return true;
    },
    heal(n = st.max) {
      if (st.dead) return st.hearts;
      const was = st.hearts;
      st.hearts = Math.min(st.max, round(st.hearts + n));
      if (st.hearts !== was) world.emit('heal', { kind, n: st.hearts - was, hearts: st.hearts, max: st.max });
      return st.hearts;
    },
    /** where she wakes after she falls */
    setCheckpoint(x, z, ry) {
      st.check.x = x;
      st.check.z = z;
      if (ry !== undefined) st.check.ry = ry;
      st.check.set = true;
      world.emit('checkpoint', { kind, x, z });
      return st.check;
    },
    /** silk: she walks and runs at k of her speed for a while */
    slow(seconds = 3, k = HEALTH.slowK) {
      if (st.dead || st.god) return false;
      const was = st.slowT > 0;
      st.slowT = Math.max(st.slowT, seconds);
      mover.walk = st.walk * k;
      mover.run = st.run * k;
      if (!was) world.emit('slow', { kind, on: true, seconds });
      return true;
    },
    update(dt) {
      if (st.noHit > 0) st.noHit = Math.max(0, st.noHit - dt);
      if (st.slowT > 0) {
        st.slowT -= dt;
        if (st.slowT <= 0) {
          st.slowT = 0;
          mover.walk = st.walk;
          mover.run = st.run;
          world.emit('slow', { kind, on: false, seconds: 0 });
        }
      }
      // the knock: a push that fades (the mover takes it as its own speed)
      const kn = st.knock;
      if (kn.x || kn.z) {
        if (!mover.air) {
          mover.vel.x = kn.x;
          mover.vel.z = kn.z;
        }
        const f = Math.exp(-dt * 9);
        kn.x *= f;
        kn.z *= f;
        if (Math.hypot(kn.x, kn.z) < 0.25) kn.x = kn.z = 0;
      }
      const d = st.dead;
      if (!d) return;
      d.t += dt;
      const t1 = HEALTH.fall, t2 = t1 + HEALTH.dark, t3 = t2 + HEALTH.hold, t4 = t3 + HEALTH.wake;
      if (d.t < t2) setFade((d.t - t1) / HEALTH.dark);
      else if (d.t < t3) setFade(1);
      else setFade(1 - (d.t - t3) / HEALTH.wake);
      if (!d.moved && d.t >= t2 + HEALTH.hold * 0.5) {
        // in the dark: back to the checkpoint, whole again, the fight reset
        d.moved = true;
        const c = st.check;
        st.hearts = st.max;
        st.slowT = 0;
        mover.walk = st.walk;
        mover.run = st.run;
        kn.x = kn.z = 0;
        hero.place(c.x, c.z, c.ry);
        hero.arrows?.clear?.();
        const q = hero.arrows?.quiver;
        if (q && q.n < HEALTH.minArrows) hero.arrows.refill(HEALTH.minArrows - q.n);
        ctx.controls?.recentre?.();
        world.emit('respawn', { kind, x: c.x, z: c.z });
      }
      if (d.moved && !d.rose && d.t >= t3) {
        d.rose = true;
        mover.frozen = 0;
        hero.play('rise');
        mover.frozen = HEALTH.wake * 0.8;
      }
      if (d.t >= t4) {
        st.dead = null;
        st.noHit = HEALTH.wakeNoHit;
        setFade(0);
      }
    },
    /** the blink while nothing can hit her: is she drawn this frame */
    get blinkOn() {
      if (st.dead || st.noHit <= 0) return true;
      return (Math.floor(world.time * 14) & 1) === 0;
    },
  };
  return api;
}
