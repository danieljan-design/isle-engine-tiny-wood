import * as THREE from 'three';
import * as kit from '../crypt/hero-kit.js';

// Tiny Wood's controls (app.js uses them instead of its plain free camera; the HUD reads mode, setMode, player and
// nearest). Adapted from the Crypt's (scenes/crypt/index.js makeControls) for the trio, with the Monastery's follow
// camera (characters-controls.js there). docs/tinywood/heroes.md has the hero side of it.
//   1  the archer        4  free camera        Tab  the archer or the free camera
// (the dark rework, Dec 4: the archer is the only playable character. The frog and the bee are no longer heroes, so
// 2, 3 and G do nothing. Their files stay on disk.)
//   WASD / arrows  move (screen relative), pan in camera mode        Shift  run (pan faster)
//   E  use what is in front (an interactable whose `who` list lets you), else the hero's own interact
//   Space  the hero's signature move (held: the hero sees the key held)     Q  the second move
//   [ ]  turn the view through 45, 135, 225, 315        wheel, + -  zoom        camera mode: drag pans, a click uses things

export const HERO_SLOTS = ['elf'];
// older names for a slot (Nov 30: the mouse hero became the wood-elf): setMode('mouse'), controls.heroes.mouse and
// ?mode=mouse still reach the elf, so the story, the eggs, life and sound that ask for 'mouse' keep working
export const SLOT_ALIAS = { mouse: 'elf' };
// the play zooms (polish 1, Nov 24: were 19, 20 and 16; at those the trio were 20 to 25 px figures lost in the moss).
// Each hero sets its own playPpu from this; the wheel still changes it per hero. Picked from 24 to 30 in play (Nov 29):
// the mouse 26 (the stump's whole top still fits round him), the frog 28 (1.0 m, the smallest), the bee 24 (22 left
// her a speck; still the widest of the three, so you see where you fly)
export const PLAY = { elf: 26, mouse: 26, frog: 28, bee: 24 };
export const PLAY_PPU = 26;
const DEG = Math.PI / 180;
const MOVE_KEYS = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const ACTION_KEYS = { KeyE: 'interact', Space: 'signature', KeyQ: 'second' };
const TURNS = [45, 135, 225, 315];
// the follow camera's look-ahead (art pixels at walking speed, `at` m/s; up to `max` times that as the hero speeds up)
const LEAD = { px: 58, py: 40, at: 2.4, max: 1.5, rate: 1.3 };
// where a called hero stands, in order of preference: [across the screen (x your side), behind on screen (x gap), + m]
const CALL_SPOTS = [[1, 0, 0.25], [-1, 0, 0.25], [0, 1, 0], [0.7, -0.7, 0], [-0.7, -0.7, 0], [0, -1, 0]];
const _slot = { x: 0, z: 0 };

function typing(e) {
  const t = e.target;
  return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
}

/** the slot word a hero answers to (interactables' `who` lists, the HUD's tiles): its own, or the slot it stands in for */
export const whoOf = (h) => h?.who || h?.standsFor || h?.kind || null;

/**
 * How E ranks an interactable in reach (lower wins): the one the hero is nearest to and faces. dc: ground distance to
 * its centre, r: its radius, cos: the hero's facing towards it (1 straight ahead). A radius says how far off it can be
 * used; for the ranking it counts up to RANK_R only, so a wide one (a character's talk round its pebble or its web's
 * foot) doesn't win over a small thing right in front of the hero; and turning to face something (FACE_K a step of
 * facing) picks it over one at the hero's side. The bee's own pick uses it too.
 */
export const RANK_R = 1.0;
export const FACE_K = 0.9;
// (final round, Dec 7, CRITIC-final finding 16) E and its prompt reach a thing only when its centre is within this
// many metres of her, however wide its radius (a wide talk round a far pebble showed its prompt across the screen)
export const PROMPT_MAX = 3;
// (final round, finding 2c) a boss fight: the follow camera holds the boss and her in one frame. `k` how far towards
// the middle of the two it leans (1 the middle), `reach` the farthest boss it frames (m), `hold` seconds it keeps the
// body in frame after the death, `margin` metres of room round the pair before it zooms out, `rate` the ease
const BOSS_CAM = { k: 0.85, reach: 30, hold: 4, margin: 5, rate: 1.6, minPpu: 12 };
export const interactRank = (dc, r, cos) => dc - Math.min(r ?? 0, RANK_R) + (1 - cos) * FACE_K;

/**
 * makeControls(ctx, heroes, { failed, retireHook }) -> controls. heroes are adopted (guarded) kit heroes in slot order;
 * `failed` is the list the guards push heroes that threw onto (controls.retire() takes them out of play).
 */
export function makeControls(ctx, heroes, opts = {}) {
  const { engine, rig, world, params } = ctx;
  const failed = opts.failed || [];
  const byKind = Object.fromEntries(heroes.map((h) => [h.kind, h]));
  // the old slot names, as getters that are not listed (Object.keys / values see each hero once)
  for (const [old, k] of Object.entries(SLOT_ALIAS)) {
    if (byKind[old]) continue;
    Object.defineProperty(byKind, old, { get: () => byKind[k] || heroes.find((h) => h.standsFor === k) || null, enumerable: false, configurable: true });
  }
  const slots = HERO_SLOTS.map((k) => byKind[k] || heroes.find((h) => h.standsFor === k) || null);
  const modes = [...slots.filter(Boolean).map((h) => h.kind), ...heroes.filter((h) => !slots.includes(h)).map((h) => h.kind), 'camera'];
  const keys = new Set();
  const listeners = new Set();
  const zoom = { camera: null };
  for (const h of heroes) zoom[h.kind] = h.playPpu ?? PLAY_PPU;
  const lead = new THREE.Vector3();
  const goalLead = new THREE.Vector3();
  const camY = { v: 0 };
  const heads = new Map(heroes.map((h) => [h, new THREE.Vector3()]));
  // the heroes are in each other's way (soft obstacles; see update)
  const cols = new Map(heroes.map((h) => [h, world.addCollider({ x: h.pos.x, z: h.pos.z, r: Math.max(0.16, h.size.radius * 0.9), kind: 'hero', hero: h.kind })]));
  // G: the heroes walking over to you
  const calls = new Map(heroes.map((h) => [h, new kit.Follow(h, { stop: 0.25, runFrom: 3.5 })]));
  const callSlot = new Map();
  const callPick = new Map();
  let app = null;
  let scripted = null;
  const steers = new Map();
  let auto = null;
  const queue = [];
  let callNow = false;
  let drag = null;
  // (final round, finding 2c) the boss the camera frames with her: kept from the world's 'boss' events (the foes and
  // the story raise them), so no boss file needs a hook. until: the clock time it lets go (a few seconds after the death)
  const bossCam = { id: null, x: 0, z: 0, t: 0, until: -1, w: 0, zoomed: false };
  world.on?.((type, d) => {
    if (type === 'boss' && d) {
      bossCam.id = d.foe ?? d.id;
      if (Number.isFinite(d.x)) bossCam.x = d.x;
      if (Number.isFinite(d.z)) bossCam.z = d.z;
      bossCam.until = d.what === 'death' || d.what === 'burst' ? bossCam.t + BOSS_CAM.hold : Infinity;
    } else if (type === 'respawn') bossCam.until = -1;
  });

  const slotHero = (i) => slots[i] || null;

  const controls = {
    mode: heroes[0]?.kind || 'camera',
    player: heroes[0] || null,
    nearest: null,
    heroes: byKind,
    list: heroes,
    slots,
    start: slotHero(0) || heroes[0] || null,
    followers: [],
    camHold: false,

    setMode(name) {
      if (SLOT_ALIAS[name] && !Object.prototype.propertyIsEnumerable.call(byKind, name)) name = SLOT_ALIAS[name];
      let h = null;
      if (byKind[name]) h = byKind[name];
      else if (HERO_SLOTS.includes(name)) {
        h = slotHero(HERO_SLOTS.indexOf(name));
        if (!h) return;
      } else if (name === 'hero' || name === 'player' || name === 'farmer') h = controls.start;
      else if (name !== 'camera') return;
      const next = h ? h.kind : 'camera';
      const prev = controls.mode;
      controls.mode = next;
      controls.player = h;
      world.actor = h;
      for (const o of heroes) {
        o.setActive?.(o === h);
        o.input(0, 0, false);
        for (const l of o.lights) l.priority = o === h ? 2 : 1;
      }
      calls.get(h)?.cancel();
      scripted = null;
      steers.clear();
      auto = null;
      queue.length = 0;
      for (const f of controls.followers) f.setLeader?.(h);
      if (h) {
        if (zoom[next]) rig.goal.ppu = zoom[next];
        lead.set(0, 0, 0);
        camY.v = h.pos.y;
        rig.goal.target.set(h.pos.x, camY.v + h.size.focus, h.pos.z);
        rig.ease.target = 4.5; // the camera glides over to them
      } else {
        if (zoom.camera && prev !== next) rig.goal.ppu = zoom.camera;
        rig.ease.target = 6;
      }
      if (prev !== next) {
        for (const fn of listeners) fn(next, prev);
        world.emit('mode', { mode: next, prev, who: whoOf(h) });
      }
    },
    onModeChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    addFollower(f) {
      controls.followers.push(f);
      f.setLeader?.(controls.player);
      return f;
    },
    eachFollower(name, dt, leader) {
      const list = controls.followers;
      for (let i = list.length - 1; i >= 0; i--) {
        const f = list[i];
        try {
          f[name]?.(dt, leader);
        } catch (e) {
          console.error(`[tinywood] follower "${f.kind}" threw in ${name}() and was dropped:`, e);
          list.splice(i, 1);
          if (f.group) f.group.visible = false;
        }
      }
    },
    /** take heroes that threw out of play (hidden, lights off, out of the slots, Tab and G) */
    retire() {
      while (failed.length) {
        const o = failed.pop();
        const i = heroes.indexOf(o);
        if (i < 0) continue;
        heroes.splice(i, 1);
        const m = modes.indexOf(o.kind);
        if (m >= 0) modes.splice(m, 1);
        if (byKind[o.kind] === o) delete byKind[o.kind];
        for (let k = 0; k < slots.length; k++) if (slots[k] === o) slots[k] = null;
        if (controls.start === o) controls.start = slots.find(Boolean) || heroes[0] || null;
        const c = cols.get(o);
        if (c) c.enabled = false;
        try {
          o.show?.(false);
        } catch {
          // already broken: hide it by hand below
        }
        if (o.group) o.group.visible = false;
        for (const l of o.lights || []) {
          l.wanted = false;
          l.on = false;
        }
        if (controls.player === o) controls.setMode(controls.start?.kind || 'camera');
      }
    },

    init(a) {
      app = a;
      const canvas = engine.canvas;
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', () => {
        for (const code of keys) if (ACTION_KEYS[code]) queue.push([ACTION_KEYS[code], false]);
        keys.clear();
        app.keys?.clear?.();
      });
      canvas.addEventListener('wheel', onWheel, { passive: false });
      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointercancel', () => (drag = null));
      const p = params || new URLSearchParams(location.search);
      if (p.has('pace')) {
        const v = parseFloat(p.get('pace'));
        if (v > 0) kit.PACE.k = v;
      }
      if (p.has('ppu')) {
        const v = parseFloat(p.get('ppu'));
        for (const h of heroes) zoom[h.kind] = v;
      }
      const m = p.get('mode');
      if (m && (byKind[m] || m === 'camera' || HERO_SLOTS.includes(m) || SLOT_ALIAS[m])) controls.setMode(m);
      else if (p.has('x') || p.has('z')) controls.setMode('camera');
      else controls.setMode(controls.start?.kind || 'camera');
      if (controls.mode !== 'camera') rig.cut();
    },

    update(dt) {
      controls.retire();
      bossCam.t += dt;
      const a = rig.azimuth * DEG;
      const fx = -Math.sin(a), fz = -Math.cos(a); // screen-up on the ground
      const rx = Math.cos(a), rz = -Math.sin(a); // screen-right on the ground
      let ix = 0, iy = 0;
      for (const k of keys) {
        const d = MOVE_KEYS[k];
        if (d) {
          ix += d[0];
          iy += d[1];
        }
      }
      ix = Math.sign(ix);
      iy = Math.sign(iy);
      const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
      let wx = fx * iy + rx * ix;
      let wz = fz * iy + rz * ix;
      let run = shift;
      const l = Math.hypot(wx, wz);
      if (l > 1) {
        wx /= l;
        wz /= l;
      }
      const h = controls.player;
      if (l > 0) auto = null;
      if (scripted) {
        const s = Math.hypot(scripted.dx, scripted.dz) || 1;
        wx = (scripted.dx / s) * Math.min(1, s);
        wz = (scripted.dz / s) * Math.min(1, s);
        run = scripted.run;
        scripted.t -= dt;
        if (scripted.t <= 0) scripted = null;
      } else if (auto && h && auto.h === h) {
        const dx = auto.x - h.pos.x, dz = auto.z - h.pos.z;
        const d = Math.hypot(dx, dz);
        auto.t -= dt;
        if (d <= auto.stop || auto.t <= 0) {
          const f = auto.then;
          auto = null;
          f?.();
          wx = wz = 0;
        } else {
          const k = Math.min(1, (d - auto.stop) / 0.25 + 0.35);
          wx = (dx / d) * k;
          wz = (dz / d) * k;
          run = false;
        }
      }
      if (h) h.input(wx, wz, run);
      if (callNow) callOthers();
      callNow = false;
      for (const o of heroes) {
        if (o === h) continue;
        const f = calls.get(o);
        const sw = steers.get(o);
        if (sw) {
          f.cancel();
          o.input(sw.dx, sw.dz, sw.run);
          sw.t -= dt;
          if (sw.t <= 0) {
            steers.delete(o);
            o.input(0, 0, false);
          }
          continue;
        }
        if (f.state === 'going' && h) {
          const sl = slotFor(o, h);
          const rounding = roundYou(o, h, sl, f, dt);
          f.to(sl.x, sl.z);
          const dh = Math.hypot(o.pos.x - h.pos.x, o.pos.z - h.pos.z);
          if (!rounding && f.since > 0.5 && dh < gapFor(o, h) + 0.45 && dh > o.size.radius + h.size.radius + 0.3) {
            f.cancel();
            f.state = 'arrived';
          }
        }
        const st = f.update(dt);
        if (st === 'idle') {
          if (!o.selfMoving) o.input(0, 0, false);
        } else if (st === 'arrived' || st === 'stuck') {
          if (h) o.face(h.pos.x, h.pos.z);
          if (st === 'stuck') o.setAction('wave');
          f.state = 'idle';
        }
      }
      for (const [name, down] of queue) press(h, name, down);
      queue.length = 0;

      for (const o of heroes) o.update(dt);
      controls.eachFollower('update', dt, h);

      // who looks at what: the hero you play glances at what it could use, the others watch it
      controls.nearest = h ? pick(h) : null;
      for (const o of heroes) heads.get(o).set(o.pos.x, o.pos.y + (o.size.height ?? 1.3) * 0.85, o.pos.z);
      for (const o of heroes) {
        if (o.lookAt) {
          if (o === h) o.lookAt(controls.nearest ? controls.nearest.pos : null);
          else o.lookAt(h ? heads.get(h) : null);
        }
        // every hero is a soft obstacle to the others, the ones you are not playing only on your level
        const c = cols.get(o);
        c.x = o.pos.x;
        c.z = o.pos.z;
        c.enabled = o.shown !== false && (o === h || !h || Math.abs(o.pos.y - h.pos.y) < 0.4);
      }

      // camera: follow the hero (or what it says to watch), looking ahead of the walk by the same share of the frame
      // at any zoom; its height eases (stairs, hops), and holds in the air unless the hero asks to be followed (camY)
      if (h && controls.camHold) {
        // a locked-off shot
      } else if (h) {
        const watch = h.camAt?.() || null;
        const p = watch || h.pos;
        leadFor(h, fx, fz, rx, rz, dt);
        lead.lerp(goalLead, 1 - Math.exp(-dt * LEAD.rate));
        const air = h.mover?.air && !h.camY;
        const standY = watch ? watch.y - h.size.focus * 0.5 : air ? camY.v + (h.pos.y - camY.v) * (h.camAirK ?? 0) : h.pos.y;
        camY.v += (standY - camY.v) * (1 - Math.exp(-dt * (h.camYRate ?? 3.5)));
        let tx = p.x + lead.x, tz = p.z + lead.z;
        // a boss in the fight: lean towards the middle of the two (and zoom out if they would not fit)
        if (!watch && bossFrame(h, dt, fx, fz, rx, rz) > 0.001) {
          const k = bossCam.w * BOSS_CAM.k;
          tx += ((p.x + bossCam.x) * 0.5 - tx) * k;
          tz += ((p.z + bossCam.z) * 0.5 - tz) * k;
        }
        rig.goal.target.set(tx, camY.v + h.size.focus, tz);
      } else if (ix || iy) {
        const sp = (60 / rig.ppu) * dt * (shift ? 2.5 : 1);
        const g = rig.goal.target;
        g.x += (fx * iy + rx * ix) * sp;
        g.z += (fz * iy + rz * ix) * sp;
        const b = world.bounds;
        g.x = Math.min(b.x1, Math.max(b.x0, g.x));
        g.z = Math.min(b.z1, Math.max(b.z0, g.z));
        g.y += ((ctx.layout?.viewHeightAt || world.heightAt)(g.x, g.z) - g.y) * (1 - Math.exp(-dt * 3));
      }
    },

    /** line the heroes up side by side, facing the camera (or o.yaw), at o.x, o.z (default the spawn) */
    lineup(o = {}) {
      const az = (o.az ?? rig.goal.azimuth ?? 45) * DEG;
      const rx = Math.cos(az), rz = -Math.sin(az);
      const sp0 = ctx.layout?.SITES?.spawn || { x: 0, z: 0 };
      const cx = o.x ?? sp0.x, cz = o.z ?? sp0.z;
      const sp = o.spacing ?? 1.7;
      const list = o.heroes ? heroes.filter((h) => o.heroes.includes(h.kind)) : heroes;
      const n = list.length;
      list.forEach((h, i) => {
        const k = i - (n - 1) / 2;
        h.release?.();
        h.setAction('idle');
        calls.get(h)?.cancel();
        h.place(cx + rx * k * sp, cz + rz * k * sp, o.yaw ?? az);
      });
      return list.map((h) => h.kind);
    },
    /** G is gone with the trio (the archer is alone): kept as a hook that does nothing */
    call() {
      return false;
    },
    key(name, down = true) {
      queue.push([name, !!down]);
      return true;
    },
    debugWalk(dx, dz, seconds = 1, run = false) {
      scripted = { dx, dz, t: seconds, run };
      return true;
    },
    steer(kind, dx, dz, seconds = 1, run = false) {
      const o = byKind[kind];
      if (!o || o === controls.player) return false;
      const l = Math.hypot(dx, dz);
      if (!(seconds > 0) || l < 1e-6) {
        if (steers.delete(o)) o.input(0, 0, false);
        return true;
      }
      const k = l > 1 ? 1 / l : 1;
      steers.set(o, { dx: dx * k, dz: dz * k, t: seconds, run: !!run });
      return true;
    },
    /** walk the played hero to (x, z), then call then() */
    approach(x, z, stop = 0.3, then = null, t = 2.5) {
      auto = { h: controls.player, x, z, stop, then, t };
      return true;
    },
    teleport(x, z, kind = controls.mode, yaw) {
      const h = byKind[SLOT_ALIAS[kind] || kind] || byKind[kind];
      if (!h) return false;
      h.place(x, z, yaw ?? h.facing);
      if (h === controls.player) controls.recentre();
      return true;
    },
    /** the follow camera straight onto the played hero (after a placement) */
    recentre() {
      const h = controls.player;
      if (!h) return false;
      camY.v = h.pos.y;
      lead.set(0, 0, 0);
      rig.goal.target.set(h.pos.x, camY.v + h.size.focus, h.pos.z);
      rig.cut();
      return true;
    },
    use: () => press(controls.player, 'interact', true),
    /** the default E for a hero (heroes.md section 3): a hero's onKey may call it with the target it was handed */
    useTarget: (h, target) => useTarget(h, target),
    /** may this hero use this interactable (enabled, and its `who` list, if any, holds the hero) */
    canUse,
    zoomOf: (kind) => zoom[kind] ?? zoom[SLOT_ALIAS[kind]],
  };

  /**
   * The follow camera's look-ahead (polish 1): a share of the frame in the way the hero is going, set in art pixels
   * (so it is the same share at any zoom, and the screen-up share isn't halved by the 30 degree view), growing with
   * the hero's speed (smoothed, so the frog's hop-and-sit doesn't pump it). The way is the keys' (steady while held),
   * else the hero's own motion (the glide's drift, a hero walking over after G).
   */
  const spd = new Map();
  function leadFor(h, fx, fz, rx, rz, dt) {
    const v = h.vel || h.mover?.vel;
    const vx = v?.x ?? 0, vz = v?.z ?? 0;
    const s0 = Math.hypot(vx, vz);
    const s = (spd.get(h) ?? 0) + (s0 - (spd.get(h) ?? 0)) * (1 - Math.exp(-dt * 2.5));
    spd.set(h, s);
    const inp = h.mover?.input;
    let dx = inp?.x ?? 0, dz = inp?.y ?? 0;
    let l = Math.hypot(dx, dz);
    if (l < 0.1 || h.carried) {
      dx = vx;
      dz = vz;
      l = s0;
    }
    const k = l > 1e-3 && !h.carried ? Math.min(LEAD.max, s / LEAD.at) : 0;
    if (k < 0.02) {
      goalLead.set(0, 0, 0);
      return;
    }
    dx /= l;
    dz /= l;
    const ppu = Math.max(8, rig.ppu);
    const sinE = Math.max(0.3, Math.sin((rig.elevation ?? 30) * DEG));
    const right = (dx * rx + dz * rz) * LEAD.px * k / ppu; // metres across the screen
    const up = (dx * fx + dz * fz) * LEAD.py * k / (ppu * sinE); // metres of ground up the screen
    goalLead.set(rx * right + fx * up, 0, rz * right + fz * up);
  }

  /**
   * (final round, finding 2c) how much the camera frames the boss with her (0..1, eased; bossCam.w). On while a boss
   * is awake within BOSS_CAM.reach of her and until BOSS_CAM.hold seconds after its death (the burst plays in frame).
   * The live boss is read from world.foes by id (no allocation); a boss gone from the list keeps its last place. When
   * the pair would not fit at her zoom, the zoom eases out just enough (never under minPpu) and back after.
   */
  function bossFrame(h, dt, fx, fz, rx, rz) {
    const B = bossCam;
    let want = 0;
    if (B.id !== null && B.t < B.until && !h.dead) {
      const list = world.foes;
      if (list) {
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          if (f.id === B.id && f.pos) {
            B.x = f.pos.x;
            B.z = f.pos.z;
            break;
          }
        }
      }
      if (Math.hypot(B.x - h.pos.x, B.z - h.pos.z) < BOSS_CAM.reach) want = 1;
    }
    B.w += (want - B.w) * (1 - Math.exp(-dt * BOSS_CAM.rate));
    if (B.w < 0.002 && want === 0) B.w = 0;
    const mine = zoom[h.kind] ?? rig.goal.ppu;
    if (B.w > 0) {
      const dx = B.x - h.pos.x, dz = B.z - h.pos.z;
      const across = Math.abs(dx * rx + dz * rz), up = Math.abs(dx * fx + dz * fz);
      const sinE = Math.max(0.3, Math.sin((rig.elevation ?? 30) * DEG));
      const lw = engine.low?.w || 804, lh = engine.low?.h || 454;
      const need = Math.min(lw / (across + BOSS_CAM.margin * 2), lh / ((up + BOSS_CAM.margin * 2) * sinE));
      const fit = Math.max(BOSS_CAM.minPpu, Math.min(mine, need));
      rig.goal.ppu = mine + (fit - mine) * B.w;
      B.zoomed = true;
    } else if (B.zoomed) {
      rig.goal.ppu = mine;
      B.zoomed = false;
    }
    return B.w;
  }

  // where a called hero should stand (the Crypt's): beside you, one on each side across the screen
  const gapFor = (o, h) => 0.75 + h.size.radius + o.size.radius;
  function spotFree(o, x, z) {
    if (!world.walkable(x, z)) return false;
    const own = cols.get(o), r = o.size.radius;
    for (const c of world.colliders) if (c.enabled !== false && c !== own && kit.insideCollider(c, x, z, r)) return false;
    return true;
  }
  function slotFor(o, h) {
    const side = (callSlot.get(o) ?? 0) === 0 ? 1 : -1;
    const az = rig.azimuth * DEG;
    const rx = Math.cos(az), rz = -Math.sin(az);
    const ux = -Math.sin(az), uz = -Math.cos(az);
    const gap = gapFor(o, h);
    let k = callPick.get(o) ?? 0;
    for (let n = 0; n < CALL_SPOTS.length; n++) {
      const j = (k + n) % CALL_SPOTS.length;
      const [a, b, c] = CALL_SPOTS[j];
      const sx = a * side * gap, sb = b * gap + c;
      _slot.x = h.pos.x + rx * sx + ux * sb;
      _slot.z = h.pos.z + rz * sx + uz * sb;
      if (spotFree(o, _slot.x, _slot.z)) {
        k = j;
        break;
      }
      if (n === CALL_SPOTS.length - 1) {
        _slot.x = h.pos.x + rx * side * gap + ux * 0.25;
        _slot.z = h.pos.z + rz * side * gap + uz * 0.25;
      }
    }
    callPick.set(o, k);
    return _slot;
  }
  const rounds = new Map(heroes.map((o) => [o, { best: Infinity, since: 0, dir: 0, flips: 0 }]));
  function roundYou(o, h, sl, f, dt) {
    const px = o.pos.x - h.pos.x, pz = o.pos.z - h.pos.z;
    const qx = sl.x - h.pos.x, qz = sl.z - h.pos.z;
    const ang = Math.atan2(px * qz - pz * qx, px * qx + pz * qz);
    const r = rounds.get(o);
    if (!r || Math.abs(ang) < 0.95 || r.flips > 1) return false;
    if (!r.dir) r.dir = Math.sign(ang) || 1;
    if (r.since > 1.5) {
      r.dir = -r.dir;
      r.flips++;
      r.best = Infinity;
      r.since = 0;
      if (r.flips > 1) return false;
    }
    const rr = Math.hypot(qx, qz);
    const arc = r.dir === Math.sign(ang) ? Math.abs(ang) : Math.PI * 2 - Math.abs(ang);
    const rem = Math.max(0, Math.hypot(px, pz) - rr) + rr * arc;
    if (rem < r.best - 0.1) {
      r.best = rem;
      r.since = 0;
    } else r.since += dt;
    const a0 = Math.atan2(pz, px) + r.dir * 0.8;
    sl.x = h.pos.x + Math.cos(a0) * rr;
    sl.z = h.pos.z + Math.sin(a0) * rr;
    f.best = Infinity;
    return true;
  }
  function callOthers() {
    const h = controls.player;
    if (!h) return;
    const az = rig.azimuth * DEG, rx = Math.cos(az), rz = -Math.sin(az);
    const list = heroes.filter((o) => o !== h && o.shown !== false && o.callable !== false);
    list.sort((a, b) => (b.pos.x - a.pos.x) * rx + (b.pos.z - a.pos.z) * rz);
    list.forEach((o, i) => {
      callSlot.set(o, i);
      callPick.set(o, 0);
      const r = rounds.get(o);
      if (r) {
        r.best = Infinity;
        r.since = 0;
        r.dir = 0;
        r.flips = 0;
      }
      o.release?.();
      if (o.onCall?.(h) === true) return; // it comes its own way (the bee flies over)
      const sl = slotFor(o, h);
      calls.get(o).to(sl.x, sl.z);
    });
    world.emit('call', { kind: h.kind, who: whoOf(h) });
  }

  // ---- E: what is in front, who may use it ----
  function canUse(h, it) {
    if (!it || it.enabled === false) return false;
    if (it.who && it.who.length && !it.who.includes(whoOf(h)) && !it.who.includes(h.kind)) return false;
    return true;
  }
  function pickFront(h) {
    const p = h.pos, f = h.facing, fx0 = Math.sin(f), fz0 = Math.cos(f);
    const reach = 0.95 + h.size.radius * 2;
    let best = null, bs = Infinity;
    for (const o of world.interactables) {
      if (!canUse(h, o) || o.lightable) continue;
      const dx = o.pos.x - p.x, dz = o.pos.z - p.z;
      const dc = Math.hypot(dx, dz);
      const d = dc - (o.r ?? 0);
      if (d > reach || dc > PROMPT_MAX) continue; // (final round, finding 16) never a prompt for a thing across the screen
      if (o.pos.y !== undefined && Math.abs(o.pos.y - p.y) > (o.reachUp ?? 3)) continue;
      const cos = dc > 1e-3 ? (dx * fx0 + dz * fz0) / dc : 1;
      if (cos < -0.25 && d > 0.25) continue; // behind
      const score = interactRank(dc, o.r, cos);
      if (score < bs) {
        bs = score;
        best = o;
      }
    }
    return best;
  }
  function pick(h) {
    const own = h.pick?.();
    if (own === false) return null;
    if (own) return canUse(h, own) ? own : null;
    return pickFront(h);
  }

  function emitInteract(h, target, self) {
    world.emit('interact', { kind: h.kind, who: whoOf(h), id: target?.id ?? null, target: target || null, x: h.pos.x, z: h.pos.z, self: !!self });
  }
  function useTarget(h, target) {
    if (!h || !target) return false;
    h.face(target.pos.x, target.pos.z);
    if (!target.selfGesture) {
      const g = typeof target.gesture === 'function' ? target.gesture(h) : target.gesture;
      if (g && h.actions?.[g]) h.setAction(g, { target: target.id });
      else h.setAction('interact', { target: target.id });
    }
    try {
      target.onInteract?.(h, world);
    } catch (e) {
      console.error(`[tinywood] interactable "${target.id}" failed:`, e);
    }
    emitInteract(h, target, false);
    return true;
  }

  /** a key reaches the hero: its own handling first (onKey), else the default for that key */
  function press(h, name, down) {
    if (!h) return;
    const target = name === 'interact' && down ? pick(h) : null;
    if (h.key(name, down, target) === true) {
      if (name === 'interact' && down) emitInteract(h, null, true);
      return;
    }
    if (!down) return;
    if (name !== 'interact') {
      h.setAction(name);
      return;
    }
    if (!target) {
      h.setAction('interact');
      emitInteract(h, null, false);
      return;
    }
    useTarget(h, target);
  }

  // ---- input ----
  function onKeyDown(e) {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const had = keys.has(e.code);
    keys.add(e.code);
    app?.keys?.add?.(e.code);
    const slot = { Digit1: 0, Numpad1: 0 }[e.code];
    if (slot !== undefined) {
      const h = slotHero(slot);
      if (h) controls.setMode(h.kind);
      return;
    }
    const act = ACTION_KEYS[e.code];
    if (act) {
      if (e.code === 'Space') e.preventDefault();
      if (!e.repeat && !had) queue.push([act, true]);
      return;
    }
    switch (e.code) {
      case 'Digit4':
      case 'Numpad4':
        controls.setMode('camera');
        break;
      case 'Tab':
        e.preventDefault();
        controls.setMode(modes[(modes.indexOf(controls.mode) + 1) % modes.length]);
        break;
      case 'BracketLeft':
      case 'BracketRight': {
        const a = ((rig.goal.azimuth % 360) + 360) % 360;
        const dist = (t) => Math.min(Math.abs(a - t), 360 - Math.abs(a - t));
        const here = TURNS.reduce((b, t) => (dist(t) < dist(b) ? t : b), TURNS[0]);
        const step = e.code === 'BracketRight' ? 1 : TURNS.length - 1;
        rig.goal.azimuth = dist(here) > 1 ? here : TURNS[(TURNS.indexOf(here) + step) % TURNS.length];
        break;
      }
      case 'Equal':
      case 'NumpadAdd':
        zoomBy(1.15);
        break;
      case 'Minus':
      case 'NumpadSubtract':
        zoomBy(1 / 1.15);
        break;
      default:
        if (e.code.startsWith('Arrow')) e.preventDefault();
    }
  }
  function onKeyUp(e) {
    keys.delete(e.code);
    app?.keys?.delete?.(e.code);
    const act = ACTION_KEYS[e.code];
    if (act) queue.push([act, false]);
  }
  function zoomBy(k) {
    const min = controls.mode === 'camera' ? 3 : 8;
    // (while the boss framing holds the zoom out, the wheel changes her own zoom, which the framing eases from)
    if (bossCam.zoomed && zoom[controls.mode] != null) zoom[controls.mode] = Math.min(46, Math.max(min, zoom[controls.mode] * k));
    else {
      rig.goal.ppu = Math.min(46, Math.max(min, rig.goal.ppu * k));
      zoom[controls.mode] = rig.goal.ppu;
    }
  }
  function onWheel(e) {
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY * 0.0015));
  }
  function onPointerDown(e) {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: false };
    try {
      engine.canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // synthetic or released pointers can't be captured; dragging still works
    }
  }
  function onPointerMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 5) drag.moved = true;
    if (controls.mode !== 'camera' || !drag.moved) return;
    const k = engine.look.pixelSize / rig.ppu;
    const s = Math.sin(rig.elevation * DEG);
    const a = rig.azimuth * DEG;
    const g = rig.goal.target;
    g.x += -dx * k * Math.cos(a) + ((dy * k) / s) * -Math.sin(a);
    g.z += -dx * k * -Math.sin(a) + ((dy * k) / s) * -Math.cos(a);
    rig.target.x = g.x;
    rig.target.z = g.z;
  }
  function onPointerUp(e) {
    const d = drag;
    drag = null;
    if (!d || d.moved || performance.now() - d.t > 600) return;
    if (controls.mode === 'camera') clickPick(e.clientX, e.clientY);
  }
  /** free camera: click something to use it (anything nobody's `who` keeps from the camera) */
  function clickPick(cx, cy) {
    const r = engine.canvas.getBoundingClientRect();
    const x = cx - r.left, y = cy - r.top;
    let best = null, bd = Infinity;
    for (const it of world.interactables) {
      if (it.enabled === false || (it.who && it.who.length && !it.who.includes('camera'))) continue;
      const p = engine.project(it.pos, rig);
      if (p.z > 1 || p.z < -1) continue;
      const lim = Math.max(26, (it.r ?? 1) * rig.ppu * engine.look.pixelSize * 0.8);
      const d = Math.hypot(p.x - x, p.y - y) / lim;
      if (d < 1 && d < bd) {
        bd = d;
        best = it;
      }
    }
    if (!best) return;
    try {
      best.onInteract?.({ kind: 'camera', pos: best.pos.clone() }, world);
    } catch (err) {
      console.error(`[tinywood] interactable "${best.id}" failed:`, err);
    }
    world.emit('interact', { kind: 'camera', who: 'camera', id: best.id, target: best, x: best.pos.x, z: best.pos.z, self: false });
  }

  return controls;
}
