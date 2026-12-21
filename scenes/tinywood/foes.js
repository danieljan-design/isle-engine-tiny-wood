import { Particles } from '../../engine/particles.js';
import { groundFor } from '../../engine/ground.js';
import { hexToLinear } from '../../engine/palette.js';
import { Foe, FOE, ENTER, defineFoeRamps, foeNight } from './foes-kit.js';
import { makeGore, GORE } from './foes-gore.js';
import { spiders, LEAP, GLOB, CURL } from './foes-spider.js';
import { orcs, BLAST, TORCH } from './foes-orc.js';
import { mothers, MOTHER } from './foes-mother.js';
import { chiefs, SKARN, BEETLE } from './foes-skarn.js';
import { losFor, LOS } from './foes-los.js';
import { makeFightHud } from './hud-fight.js';
import { ARROW } from './hero-elf-bow.js';
import { wireAll } from './fight-registry.js';

// The foes (the dark rework, Dec 4; docs/tinywood/fight.md). The module index.js loads after the characters: it makes
// the foe kit's shared object, keeps the list of foes (world.foes: the archer's bow aims at it and tests its arrows on
// it), steps and draws them, resets the fight when she wakes at a checkpoint, and installs window.__tinywoodFoes.
//
//   api.spawn(kind, x, z, opts) -> foe      opts: { facing (radians), awake, hp, sight (metres, its own),
//                                           keep (false: not brought back when
//                                           the fight resets), boss, enter ('climb' | 'drop' | 'rise' | 'burrow':
//                                           an arrival in view, see ENTER in foes-kit.js), enterFrom, enterDur, enterUp }
//   api.kill(id, how)   api.clear()   api.wakeAll()   api.list   api.stats()   api.kinds
//   api.register(def)                       add a kind (a boss plugs in here: see the doc)
//   api.wire()                              hand every module's shootable things and flames to the bow (wireAll in
//                                           fight-registry.js). Called here at build; call it again after building more
//
// Kinds: spider hatchling, hunter, spinner (foes-spider.js); orc sneak, brute, torch (foes-orc.js); the bosses
// mother (foes-mother.js: Old Mother Silk) and skarn with his beetle (foes-skarn.js).
//   api.mother, api.skarn                   the bosses' handles: { foe, dead, phase, hp, hpMax, wake(), ... }. They
//                                           find the live boss each time, so they hold through a reset of the fight
// Line of sight: K.los (foes-los.js), K.sight(f, h).
// World events: 'foe' { phase: 'spawn' | 'wake' | 'attack' | 'leap' | 'silk' | 'silked' | 'alarm' | 'hit' | 'die' |
// 'reset' | 'clang' | 'charge' | 'horn', id, kind, family, how, x, y, z }, the gore's 'gore' (foes-gore.js), and
// 'boss' { id: 'mother' | 'skarn', what, hp, hpMax, x, y, z, ... } (see the two boss files).
// ?foes=demo puts one of each kind round the hamlet green.

export async function build(ctx) {
  const { world, scene, rig, engine, params } = ctx;
  defineFoeRamps();
  const chars = ctx.modules.characters;
  const elf = chars?.elf || chars?.list?.find?.((h) => h.kind === 'elf') || null;
  const list = world.foes || (world.foes = []);
  const KINDS = {};
  const pool = {}; // rigs waiting to be used again, by kind
  const roster = []; // what the fight is made of: brought back when she falls
  let ids = 0, deaths = 0, failed = false;

  // things drawn fresh every frame as glowing pixels: torch flames, silk in the air
  const dots = new Particles({ capacity: 200, lit: 0, name: 'tw:foes:dots' });
  scene.add(dots.points);
  let nd = 0;

  const K = {
    ctx, world, scene, rig, engine, L: ctx.layout, list,
    fx: ctx.fx || null,
    ground: groundFor(ctx),
    arrows: elf?.arrows || null,
    gore: null,
    calm: 0, // seconds left in which no foe wakes by sight (after she wakes at a checkpoint; FOE.calm)
    los: losFor(world),
    /** nothing big stands between a foe's eyes and her */
    sight(f, h) {
      return !K.los.hit(f.pos.x, f.pos.y + (f.def.eyeY ?? 0.75) * (f.def.scale || 1), f.pos.z, h.pos.x, h.pos.y + LOS.hero, h.pos.z);
    },
    /** a boss tells the world (the HUD's bar, the story): what it did and how much of it is left */
    boss(id, what, f, hp, hpMax, extra = null) {
      world.emit('boss', { id, what, foe: f.id, hp, hpMax, x: f.pos.x, y: f.pos.y, z: f.pos.z, ...extra });
    },
    /** the archer, while she lives (null: nothing to hunt) */
    hero: () => (elf && !elf.dead ? elf : null),
    inView(x, z, margin = 6) {
      const r = (engine.low.w / Math.max(2, rig.ppu)) * 0.62 + margin;
      return Math.abs(x - rig.target.x) < r && Math.abs(z - rig.target.z) < r;
    },
    dot(x, y, z, size, shape, c, glow = 0) {
      if (nd < dots.capacity) dots.write(nd++, x, y, z, size, shape, c[0], c[1], c[2], glow);
    },
    emit(phase, f, how = null) {
      world.emit('foe', { phase, id: f.id, kind: f.kind, family: f.family, how, x: f.pos.x, y: f.pos.y, z: f.pos.z });
    },
    /** every sleeping foe within r of (x, z) wakes */
    wakeNear(x, z, r, why = 'noise') {
      let n = 0;
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        if (!f.alive || f.awake) continue;
        const dx = f.pos.x - x, dz = f.pos.z - z;
        if (dx * dx + dz * dz < r * r && f.wake(why)) n++;
      }
      return n;
    },
    /** take a foe out of the world now (the list is tidied at the end of the step) */
    remove(f) {
      f.free();
    },
    /** a blast at (x, y, z): fire, and everything near is hurt. B: { r, dmg, hero, heroR } */
    blast(x, y, z, B, from) {
      K.fx?.sparks?.(x, y, z, FIRE_A);
      K.fx?.sparks?.(x, y + 0.3, z, FIRE_B);
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        if (f === from || !f.alive) continue;
        const dx = f.pos.x - x, dz = f.pos.z - z;
        const d = Math.hypot(dx, dz);
        if (d > B.r + f.radius) continue;
        HURT.dmg = B.dmg;
        HURT.x = f.pos.x;
        HURT.y = f.pos.y + 0.5 * (f.def.scale || 1);
        HURT.z = f.pos.z;
        HURT.dx = dx / (d || 1);
        HURT.dz = dz / (d || 1);
        f.hit(HURT);
      }
      const h = K.hero();
      if (h && Math.hypot(h.pos.x - x, h.pos.z - z) < B.heroR) h.hurt(B.hero, from);
      world.emit('gore', { type: 'blast', family: from?.family ?? null, x, y, z });
      world.emit('noise', { x, z, r: 14, what: 'blast' });
    },
    rnd: Math.random,
  };
  const HURT = { dmg: 1, weak: false, part: 'body', x: 0, y: 0, z: 0, dx: 0, dy: 0.4, dz: 0, lit: true, blast: true };
  const FIRE_A = { n: 40, color: '#ffd060', color2: '#f0541c', speed: 4.2, up: 2.6, life: 0.8, gravity: 2.2, glow: 1.8, size: 2 };
  const FIRE_B = { n: 22, color: '#fff0a8', color2: '#ffb040', speed: 1.8, up: 4.2, life: 1.1, gravity: 0.6, glow: 1.6 };
  K.gore = makeGore(K);
  const families = [spiders, orcs, mothers, chiefs];
  for (const F of families) for (const def of F.kinds) KINDS[def.kind] = def;
  if (K.arrows) K.arrows.external = true; // this module draws the arrows, after the bodies are posed

  /**
   * an entrance nobody asked for: Old Mother Silk's brood (foes-mother.js calls spawn with no `enter`) climbs in over the
   * rim of her arena, from outside it. A hatchling off the roster spawned near a living mother while she calls is hers.
   */
  function autoEnter(kind, x, z, o) {
    if (kind !== 'hatchling' || o.keep !== false) return null;
    for (const f of list) {
      if (f.kind !== 'mother' || !f.alive || f.state !== 'call') continue;
      if (Math.hypot(f.post.x - x, f.post.z - z) < (MOTHER.brood?.rim ?? 8) + 1.5) return 'climb';
    }
    return null;
  }

  const api = {
    K, list, KINDS, roster,
    mother: null, skarn: null, // the bosses' handles (set below)
    get kinds() {
      return Object.keys(KINDS);
    },
    /** add a kind (see foes-kit.js for the record). A boss is a kind with its own states and a big hp. */
    register(def, family = null) {
      KINDS[def.kind] = def;
      if (family && !families.includes(family)) families.push(family);
      return def;
    },
    spawn(kind, x, z, o = {}) {
      const def = KINDS[kind];
      if (!def) {
        console.warn(`[tinywood] foes: no kind "${kind}"`);
        return null;
      }
      const f = pool[kind]?.pop() || new Foe(K, def);
      if (o.enter === undefined) {
        const how = autoEnter(kind, x, z, o);
        if (how) o = { ...o, enter: how };
      }
      let entry = null;
      if (o.keep !== false && !o.roster) {
        entry = { kind, x, z, o: { ...o }, done: false, dead: false, foe: null };
        roster.push(entry);
      } else if (o.roster) entry = o.roster;
      if (entry) entry.dead = false;
      f.init(++ids, x, z, { ...o, roster: entry });
      if (entry) entry.foe = f;
      list.push(f);
      K.emit('spawn', f);
      return f;
    },
    get(id) {
      for (const f of list) if (f.id === id) return f;
      return null;
    },
    /** how: 'body' | 'weak' | 'blast' (default 'body') */
    kill(id, how = 'body') {
      const f = api.get(id);
      if (!f || !f.alive) return false;
      f.die(how, null);
      return true;
    },
    /** every foe, body and stain gone, the roster forgotten */
    clear() {
      for (const f of list) f.free();
      tidy();
      roster.length = 0;
      K.calm = 0;
      K.gore.clear();
      for (const F of families) F.reset?.(K);
    },
    /** the dressing's anchors, threads, ropes, totems and flames into the bow's registries (see fight-registry.js) */
    wire: () => wireAll(ctx),
    wakeAll() {
      let n = 0;
      for (const f of list) if (f.wake('call')) n++;
      return n;
    },
    /** the fight starts over: every foe she had not put behind her at the last checkpoint is back at its post */
    reset() {
      for (const f of list) if (!f.roster || !f.roster.done) f.free();
      tidy();
      K.gore.clear();
      for (const F of families) F.reset?.(K);
      // (back at its post as it was: no entrance a second time)
      for (const e of roster) if (!e.done) api.spawn(e.kind, e.x, e.z, { ...e.o, enter: null, roster: e });
      K.calm = FOE.calm;
      world.emit('foe', { phase: 'reset', id: null, kind: null, family: null, how: null, x: 0, y: 0, z: 0 });
    },
    stats() {
      let alive = 0, awake = 0, bodies = 0;
      const by = {};
      for (const f of list) {
        if (f.alive) {
          alive++;
          if (f.awake) awake++;
          by[f.kind] = (by[f.kind] || 0) + 1;
        } else if (!f.gone) bodies++;
      }
      return { alive, awake, bodies, byKind: by, gore: K.gore.stats(), roster: roster.filter((e) => !e.done).length, flames: world.flames.list.length, targets: world.targets.list.length };
    },
    update(dt) {
      if (failed) return;
      try {
        if (K.calm > 0 && K.hero()) K.calm -= dt; // (it runs from the moment she is up)
        foeNight(); // (look fixer 2) foe bodies lifted at night, so they read as shapes away from a fire
        separate();
        for (let i = 0; i < list.length; i++) list[i].update(dt);
        for (const F of families) F.update?.(dt, K);
        K.gore.update(dt);
        tidy();
      } catch (e) {
        failed = true;
        console.error('[tinywood] foes failed:', e);
      }
    },
    post() {
      if (failed) return;
      nd = 0;
      for (let i = 0; i < list.length; i++) list[i].draw();
      for (const F of families) F.draw?.(K);
      for (const t of tests) if (t.enabled !== false) K.dot(t.x, t.y, t.z, 2, 2, t.litUp ? LIT : PALE, t.litUp ? 1.4 : 0.4);
      dots.setCount(nd);
      K.gore.draw();
      K.arrows?.draw();
    },
  };
  const PALE = hexToLinear('#d8dcd0'), LIT = hexToLinear('#ffb040');

  /** foes that are awake keep a little apart (a push each step, taken by their walk) */
  function separate() {
    for (let i = 0; i < list.length; i++) list[i].sx = list[i].sz = 0;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.alive || a.air) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.alive || b.air) continue;
        const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z;
        const min = a.radius + b.radius + 0.08;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 0.01;
        const k = ((min - d) / d) * 3;
        // the light one gives way to the heavy one
        const wa = b.radius / (a.radius + b.radius), wb = 1 - wa;
        if (a.awake) {
          a.sx += dx * k * wa;
          a.sz += dz * k * wa;
        }
        if (b.awake) {
          b.sx -= dx * k * wb;
          b.sz -= dz * k * wb;
        }
      }
    }
  }
  /** drop what left the world from the list (its rig goes back to the pool); fade the oldest body past the cap */
  function tidy() {
    let bodies = 0, oldest = null;
    for (let i = list.length - 1; i >= 0; i--) {
      const f = list[i];
      if (f.gone || !f.live) {
        list.splice(i, 1);
        (pool[f.kind] ||= []).push(f);
        continue;
      }
      if (!f.alive) {
        if (!f.stamp || f.stampId !== f.id) {
          f.stamp = ++deaths;
          f.stampId = f.id;
        }
        if (!f.fade && !f.boss) {
          bodies++;
          if (!oldest || f.stamp < oldest.stamp) oldest = f;
        }
      }
    }
    if (bodies > FOE.bodies && oldest) {
      oldest.fade = 0.01;
      K.arrows?.release(oldest);
    }
  }

  // what the world tells the foes
  world.on((type, d) => {
    if (type === 'arrow') {
      if (d.phase === 'hit' && d.surface !== 'foe') K.wakeNear(d.x, d.z, FOE.hitNoise, 'noise');
    } else if (type === 'noise') K.wakeNear(d.x, d.z, d.r ?? 6, 'noise');
    else if (type === 'respawn') api.reset();
    else if (type === 'checkpoint') {
      // (the entry's own flag, not its foe's: a body that faded is back in the pool and may be another foe by now)
      for (const e of roster) if (e.dead) e.done = true;
    } else if (type === 'hurt' && d.kind === 'elf') K.gore.spray('elf', d.x, d.y + 0.8, d.z, 0, 0.6, 0, 7, 2);
  });

  // ---- test targets and flames (the registries' test: one target of each kind) ----------------------------------------
  const tests = [];
  const testFlames = [];
  function testTargets(x, z, o = {}) {
    for (const t of tests) world.targets.remove(t);
    tests.length = 0;
    const kinds = ['anchor', 'thread', 'beacon', 'bell', 'rope'];
    const out = [];
    kinds.forEach((kind, i) => {
      const tx = x + (o.dx ?? 1.6) * (i - 2), tz = z + (o.dz ?? 0) * (i - 2);
      const t = world.targets.add({
        id: `test:${kind}`, kind, x: tx, y: world.standHeight(tx, tz) + (o.h ?? 1.1), z: tz, r: o.r ?? 0.4, hits: 0, litHits: 0, litUp: false, last: null,
        onHit(a) {
          t.hits++;
          if (a.lit) {
            t.litHits++;
            if (kind === 'beacon') t.litUp = true;
          }
          t.last = { lit: a.lit, power: +a.power.toFixed(2) };
        },
      });
      tests.push(t);
      out.push(t.id);
    });
    return out;
  }

  K.api = api;
  api.mother = mothers.handle(K);
  api.skarn = chiefs.handle(K);

  if (typeof window !== 'undefined') {
    const info = (f) => ({ id: f.id, kind: f.kind, family: f.family, state: f.state, alive: f.alive, awake: f.awake, hp: f.hp, how: f.how, x: +f.pos.x.toFixed(2), y: +f.pos.y.toFixed(2), z: +f.pos.z.toFixed(2), facing: +f.facing.toFixed(2), enter: f.enter?.how ?? null });
    window.__tinywoodFoes = {
      api, K, FOE, ENTER, GORE, LEAP, GLOB, BLAST, TORCH, ARROW, CURL, MOTHER, SKARN, BEETLE, LOS,
      /** the bosses: { dead, phase, eyes, hp, hpMax, wake(), ... } (Old Mother Silk), { dead, hp, hpMax, trophy, wake(), ... } (Skarn) */
      mother: api.mother,
      skarn: api.skarn,
      /** is there a clear line between two points (no big solid): los(x0, y0, z0, x1, y1, z1) */
      los: (x0, y0, z0, x1, y1, z1) => !K.los.hit(x0, y0, z0, x1, y1, z1),
      kinds: () => api.kinds,
      /** spawn(kind, x, z, opts) -> id (opts.facingDeg, opts.awake, opts.keep) */
      spawn(kind, x, z, o = {}) {
        const f = api.spawn(kind, x, z, { ...o, facing: o.facingDeg !== undefined ? (o.facingDeg * Math.PI) / 180 : o.facing });
        return f ? f.id : null;
      },
      /** spawn one `dist` metres in front of the archer, facing her (o.side: metres to her left) */
      front(kind, dist = 6, o = {}) {
        if (!elf) return null;
        const f = elf.facing, s = o.side || 0;
        const x = elf.pos.x + Math.sin(f) * dist + Math.cos(f) * s, z = elf.pos.z + Math.cos(f) * dist - Math.sin(f) * s;
        const foe = api.spawn(kind, x, z, { ...o, facing: o.facing ?? Math.atan2(elf.pos.x - x, elf.pos.z - z) });
        return foe ? foe.id : null;
      },
      list: () => list.map(info),
      get: (id) => {
        const f = api.get(id);
        return f ? info(f) : null;
      },
      kill: (id, how) => api.kill(id, how),
      clear: () => api.clear(),
      reset: () => api.reset(),
      stats: () => api.stats(),
      wakeAll: () => api.wakeAll(),
      /** hand the dressing's shootable things to the bow again (after building more) */
      wire: () => api.wire(),
      /** one shootable target of each kind in a row centred on (x, z); returns their ids */
      targets: (x, z, o) => testTargets(x, z, o),
      targetHits: () => tests.map((t) => ({ id: t.id, kind: t.kind, hits: t.hits, litHits: t.litHits, litUp: t.litUp, last: t.last, x: t.x, y: t.y, z: t.z })),
      /** a test flame at (x, y, z) (lit unless on === false); returns how many flames there are */
      flame(x, y, z, on = true) {
        const fl = world.flames.add({ x, y, z, lit: on, test: true });
        testFlames.push(fl);
        return world.flames.list.length;
      },
      clearTests() {
        for (const t of tests) world.targets.remove(t);
        for (const fl of testFlames) world.flames.remove(fl);
        tests.length = testFlames.length = 0;
      },
      /** hold a foe in a pose for a still: name 'alert' | 'attack' | 'hurt' | 'crouch' | 'leap' | 'spit' | null, k 0..1 through it, lift (metres off the ground) */
      pose(id, name = null, k = 0.5, lift = 0) {
        const f = api.get(id);
        if (!f || !f.alive) return false;
        f.awake = true;
        f.state = 'pose';
        f.act.name = name;
        f.act.dur = 1;
        f.act.t = k;
        f.moveK = 0;
        f.pos.y = f.gy + lift;
        return true;
      },
      demo,
    };
  }

  /** one of each kind round a point (default: the hamlet green), asleep */
  function demo(x, z) {
    const g = ctx.layout?.SITES?.green || { x: 15.5, z: 14 };
    const cx = x ?? g.x, cz = z ?? g.z;
    const spots = [['hunter', -2.5, -2], ['spinner', 3, -3], ['brute', 0, -4.2], ['torch', -3.6, 1.2], ['sneak', 3.6, 0.6], ['hatchling', 1, 2.2], ['hatchling', 1.7, 2.6], ['hatchling', 0.6, 3]];
    return spots.map(([k, dx, dz]) => api.spawn(k, cx + dx, cz + dz, { facing: Math.atan2(-dx, -dz) + Math.PI })?.id);
  }
  if (params?.get('foes') === 'demo') demo();
  // every module that lists things an arrow can cut, ring or burn (dark.js, the far areas) hands them over now
  const wired = api.wire();
  console.info(`[tinywood] foes: ${wired.targets} things an arrow can hit, ${wired.flames} flames`);
  // the hearts and the quiver (hud-fight.js): made once the interface is up
  api.hud = null;
  const hudUp = () => (api.hud ||= makeFightHud(ctx, elf));
  if (typeof window !== 'undefined') setTimeout(hudUp, 0);
  api.hudUp = hudUp;

  return api;
}
