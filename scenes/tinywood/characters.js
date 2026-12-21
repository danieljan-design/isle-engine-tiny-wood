import { groundFor } from '../../engine/ground.js';
import * as kit from '../crypt/hero-kit.js';
import { makeFx } from './characters-fx.js';
import { makeControls, HERO_SLOTS, SLOT_ALIAS, PLAY_PPU, PLAY, whoOf } from './characters-controls.js';

// characters: Tiny Wood's playable trio (docs/tinywood/DESIGN.md section 4) and the controls that drive them. app.js
// uses these controls instead of its plain free camera; the HUD reads controls.mode, setMode, player and nearest.
// Built on the Crypt's hero kit (scenes/crypt/hero-kit.js, read only). The hero interface, keys, E and the test hooks
// are in docs/tinywood/heroes.md.
//
//   build(ctx) -> { controls, heroes, elf, mouse (the elf, the slot's old name), hud, update, post, stats }
//
// Heroes: hero-elf.js (this module's; the wood-elf took the mouse's slot on Nov 30, hero-mouse.js is no longer
// loaded), hero-frog.js and hero-bee.js (two other builders) each export build(ctx) -> a kit hero of that kind. A missing or failing one is logged and a wooden mannequin stands in for it (?standins=0
// leaves the slot empty), so switching and G always work. A build that throws is taken back out of the scene
// (meshes, lights, pools, colliders, interactables, updaters, surfaces, zones, listeners); a hero that throws later
// is logged once and taken out of play. ?heroes=elf,bee loads only those ('mouse' still names the elf's slot);
// ?mode=frog starts as the frog.
//
// Test hooks: window.__tinywood (installHooks below; heroes.md section 7).

const DEG = Math.PI / 180;
const START_LEFT = 1.0;
// sample mice for __tinywood.wardrobe() (a check of mouse-model.js's outfits; the real villagers are npcs*.js)
const WARDROBE = [
  { kind: 'w.elder', fur: 'grey', wear: ['dress', 'shawl'], cloth: 'oat', cloth2: 'lavender', spectacles: true, hold: 'stick', size: 0.94 },
  { kind: 'w.baker', fur: 'fawn', wear: ['dress', 'apron'], cloth: 'flour', cloth2: 'rose', hat: 'cap', hatTone: 'cloth', hold: 'loaf', girth: 1.25 },
  { kind: 'w.lamplighter', fur: 'dusk', wear: ['coat', 'scarf'], cloth: 'teal', cloth2: 'mustard', hat: 'tall', hatTone: 'cloth', hold: 'taper', girth: 0.82, size: 1.08 },
  { kind: 'w.kid', fur: 'russet', wear: ['smock', 'scarf'], cloth: 'mustard', cloth2: 'sky', size: 0.7 },
];

/** which hero modules exist: the dev server lists the folder (index.js already read it: ctx.files) */
function heroFiles(ctx) {
  const f = ctx.files;
  if (!f) return HERO_SLOTS.slice();
  return HERO_SLOTS.filter((k) => f.has(`hero-${k}.js`));
}

/** what a hero's build adds to the world, so a build that throws can be taken back out (the Crypt's rollback) */
function snapshot(ctx) {
  const { scene, engine, world } = ctx;
  return {
    kids: scene.children.length,
    lights: engine.lights.length,
    pools: groundFor(ctx).pools.length,
    colliders: world.colliders.length,
    interactables: world.interactables.length,
    updaters: world.updaters.length,
    surfaces: world.surfaces.length,
    zones: world.zones.length,
    tongue: world.tongueTargets?.length ?? 0,
    perches: world.perches?.length ?? 0,
    buzz: world.buzzTargets?.length ?? 0,
    events: new Set(world.events),
  };
}
function rollback(ctx, m) {
  const { scene, engine, world } = ctx;
  for (const o of scene.children.slice(m.kids)) scene.remove(o);
  for (const l of engine.lights.slice(m.lights)) engine.removeLight(l);
  const pools = groundFor(ctx).pools;
  while (pools.length > m.pools) pools[pools.length - 1].remove();
  world.colliders.length = Math.min(world.colliders.length, m.colliders);
  world.interactables.length = Math.min(world.interactables.length, m.interactables);
  world.updaters.length = Math.min(world.updaters.length, m.updaters);
  world.surfaces.length = Math.min(world.surfaces.length, m.surfaces);
  world.zones.length = Math.min(world.zones.length, m.zones);
  if (world.tongueTargets) world.tongueTargets.length = Math.min(world.tongueTargets.length, m.tongue);
  if (world.perches) world.perches.length = Math.min(world.perches.length, m.perches);
  if (world.buzzTargets) world.buzzTargets.length = Math.min(world.buzzTargets.length, m.buzz);
  for (const f of [...world.events]) if (!m.events.has(f)) world.events.delete(f);
}

// a hero that throws while it plays is logged once and taken out of play (controls.retire), so one hero's bug never
// stops the frame loop for the other two
const GUARDED = ['update', 'draw', 'input', 'key', 'setAction', 'gesture', 'pick', 'setActive', 'lookAt', 'face', 'place', 'release', 'pose'];
const FALLBACK = { key: true, pick: false, setAction: false, gesture: false, pose: false };
const failed = [];
function fail(h, where, e) {
  if (h.failed) return;
  h.failed = true;
  console.error(`[tinywood] hero "${h.kind}" threw in ${where}() and is out of play until the page reloads:`, e);
  failed.push(h);
}
function guard(h) {
  for (const name of GUARDED) {
    const fn = h[name];
    if (typeof fn !== 'function') continue;
    const fb = FALLBACK[name];
    h[name] = function guarded(a, b, c, d) {
      if (h.failed) return fb;
      try {
        return fn.call(h, a, b, c, d);
      } catch (e) {
        fail(h, name, e);
        return fb;
      }
    };
  }
  return h;
}
/** check a hero and fill in what the controls drive (for a hero that doesn't use makeHero), then guard it */
function adopt(h, kind) {
  if (!h || typeof h !== 'object') throw new Error('build(ctx) returned no hero');
  if (!h.group || !h.pos || typeof h.update !== 'function') throw new Error('a hero needs group, pos and update(dt)');
  h.kind ||= kind;
  if (h.kind !== kind) throw new Error(`hero-${kind}.js built a hero of kind "${h.kind}" (expected "${kind}")`);
  h.size ||= { height: 1.3, radius: 0.24 };
  h.size.focus ??= (h.size.height ?? 1.3) * 0.55;
  h.size.radius ??= 0.24;
  h.lights ||= [];
  h.facing ??= 0;
  h.setAction ||= () => false;
  h.key ||= () => false;
  h.input ||= (x, z, run) => {
    h.mover?.input?.set?.(x, z);
    if (h.mover) h.mover.running = !!run;
  };
  h.place ||= (x, z, yaw) => {
    if (h.mover?.place) h.mover.place(x, z, yaw);
    else {
      h.pos.set(x, ctx0?.world.standHeight(x, z) ?? 0, z);
      h.facing = yaw;
    }
  };
  h.face ||= (x, z) => {
    if (h.mover) h.mover.faceGoal = Math.atan2(x - h.pos.x, z - h.pos.z);
  };
  h.gesture ||= (name, o) => h.setAction(name, o);
  addCarry(h);
  return guard(h);
}

/**
 * The twig bridge over the rift: a walker on its deck never steps off a side where the moss is far below (the kit's
 * rail snap only nudges 0.12 m, and a diagonal key held at the deck's edge snagged there): the step is put back on
 * the deck, along it. Off the ends, or over the banks where the drop is small, it walks off as anywhere.
 */
function keepToDeck(ctx, h, B) {
  const m = h.mover;
  if (typeof m._collide !== 'function') return;
  const base = m._collide.bind(m);
  const ax = B.a.x, az = B.a.z, dx = B.b.x - ax, dz = B.b.z - az;
  const len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  const hw = B.hw - 0.05;
  // where (x, z) is along the deck (t 0..1) and across it (metres from its line)
  const along = (x, z) => ((x - ax) * ux + (z - az) * uz) / len;
  const across = (x, z) => (x - ax) * -uz + (z - az) * ux;
  m._collide = function collide(x, z, nx, nz) {
    if (m.air) return base(x, z, nx, nz);
    // on the deck now (a hair past its edge counts: the kit's snap can leave a walker there at the deck's height)
    const t0 = along(x, z);
    if (t0 <= 0 || t0 >= 1 || Math.abs(across(x, z)) > B.hw + 0.2) return base(x, z, nx, nz);
    const yd = B.ya + (B.yb - B.ya) * t0;
    if (Math.abs(yd - m.y) > 0.35) return base(x, z, nx, nz);
    // the step's goal kept within the deck's width wherever the moss is far below it (over the rift)
    const t = along(nx, nz), lat = across(nx, nz);
    if (t > 0.02 && t < 0.98 && Math.abs(lat) > hw && ctx.world.heightAt(nx, nz) < m.y - 0.6) {
      const l = Math.max(-hw, Math.min(hw, lat));
      nx = ax + ux * t * len - uz * l;
      nz = az + uz * t * len + ux * l;
    }
    return base(x, z, nx, nz);
  };
}

/**
 * hero.carry(fn | null), as the Monastery's mountaineer (the cable lift): while carried, fn(out) returns
 * { x, y, z, ry? } each fixed step (the feet; ry the facing, optional) and the hero rides there, input ignored, no
 * gravity, no collisions (the raft, a ride on the snail, the balloon's cutscene). carry(null) lets go: the hero stands
 * on what is under it, or falls (the elf opens a seed off a high drop). hero.carried says whether it is.
 * Events 'carry' { kind, who, on }. A hero with its own carry keeps it.
 */
function addCarry(h) {
  if (typeof h.carry === 'function' || !h.mover) return;
  const m = h.mover;
  const world = ctx0?.world;
  const out = { x: 0, y: 0, z: 0, ry: undefined };
  let fn = null;
  const base = m.update.bind(m);
  m.update = function update(dt) {
    if (!fn) return base(dt);
    out.ry = undefined;
    const p = fn(out);
    if (p) {
      const px = m.pos.x, pz = m.pos.z;
      m.pos.set(p.x, p.y, p.z);
      m.y = p.y;
      const jump = Math.hypot(p.x - px, p.z - pz) > 3;
      m.vel.set(jump ? 0 : (p.x - px) / dt, 0, jump ? 0 : (p.z - pz) / dt);
      if (p.ry !== undefined && p.ry !== null) m.facing = p.ry;
      if (h.flight) {
        // the bee rides landed: her flight's heights follow (her body over her feet)
        h.flight.floorY = p.y;
        h.flight.bodyY = p.y + 0.47;
      }
    }
    m.speed = 0;
    m.air = null;
    m.vy = 0;
    m.input.set(0, 0);
    m.faceGoal = null;
    m.frozen = Math.max(0, (m.frozen || 0) - dt);
  };
  h.carry = function carry(f) {
    if (f) {
      if (!fn) {
        m.vel.set(0, 0, 0);
        m.input.set(0, 0);
        m.air = null;
        h.release?.();
        if (h.flight && h.standOn) h.standOn(m.pos.x, m.pos.y, m.pos.z, m.facing);
      }
      fn = f;
      world?.emit('carry', { kind: h.kind, who: whoOf(h), on: true });
    } else if (fn) {
      fn = null;
      m.vel.set(0, 0, 0);
      if (h.flight) {
        // the bee stands where she was set down, landed; she takes off when you ask
        h.standOn?.(m.pos.x, m.pos.y, m.pos.z, m.facing);
      } else if (world) {
        const y = world.standHeight(m.pos.x, m.pos.z, m.pos.y + 0.3);
        if (y < m.pos.y - 0.34) {
          m.air = { fall: true };
          m.airT = 0;
          m.vy = 0;
          m.y = m.pos.y;
        } else {
          m.y = y;
          m.pos.y = y;
        }
      }
      world?.emit('carry', { kind: h.kind, who: whoOf(h), on: false });
    }
    return true;
  };
  Object.defineProperty(h, 'carried', { get: () => !!fn, enumerable: true, configurable: true });
}
let ctx0 = null;

/** where the trio starts: the plan's spawn by the home door, the elf there and the other two beside */
function spawnPoint(L) {
  const s = L?.SITES?.spawn;
  if (s && Number.isFinite(s.x)) return { x: s.x, z: s.z, ry: s.ry ?? Math.PI / 4 };
  return { x: 0, z: 0, ry: Math.PI / 4 };
}

/**
 * the start: the elf on the spawn by the door, the frog and the bee a step either side across the screen
 * (each on the nearest free spot: out of colliders, on walkable ground), all three facing the camera
 */
function startPlaces(ctx, heroes, sp) {
  const { world } = ctx;
  const az = 45 * DEG, rx = Math.cos(az), rz = -Math.sin(az), yaw = az;
  const free = (h, x, z) => {
    if (!world.walkable(x, z)) return false;
    for (const c of world.colliders) if (c.enabled !== false && c.kind !== 'hero' && kit.insideCollider(c, x, z, h.size.radius + 0.1)) return false;
    return true;
  };
  const slot = (h) => HERO_SLOTS.indexOf(h.standsFor || h.kind);
  // (the spawn's spot sits at the puffball storehouse's left edge from az 45: the trio stands a metre left of it)
  const cx = sp.x - rx * START_LEFT, cz = sp.z - rz * START_LEFT;
  for (const h of heroes) {
    const i = slot(h);
    const side = i === 1 ? -1 : i === 2 ? 1 : 0;
    let x = cx + rx * side * 1.9, z = cz + rz * side * 1.9;
    for (let k = 0; k < 24 && !free(h, x, z); k++) {
      const a = k * 2.4, r = 0.4 + k * 0.18;
      x = cx + rx * side * 1.9 + Math.cos(a) * r;
      z = cz + rz * side * 1.9 + Math.sin(a) * r;
    }
    h.place(x, z, yaw);
  }
}

export async function build(ctx) {
  const { rig, world, params } = ctx;
  ctx0 = ctx;
  const t0 = performance.now();
  // the heroes' shared effects exist before any hero builds (the kit's heroFx returns these), so a build that fails
  // can't take them out with it
  ctx.fx = makeFx(ctx);
  ctx.kit = kit;
  ctx.playPpu = PLAY_PPU;

  // ---- heroes ----
  const want = params?.get('heroes')?.split(',').map((s) => SLOT_ALIAS[s.trim()] || s.trim()).filter(Boolean) || null;
  const files = heroFiles(ctx);
  const heroes = [];
  const stats = {};
  for (const kind of HERO_SLOTS) {
    if (want && !want.includes(kind)) continue;
    if (!files.includes(kind)) {
      console.info(`[tinywood] hero "${kind}" not written yet, a stand-in takes the slot`);
      continue;
    }
    const t1 = performance.now();
    const mark = snapshot(ctx);
    try {
      const mod = await import(`./hero-${kind}.js`);
      if (typeof mod.build !== 'function') throw new Error(`hero-${kind}.js has no build(ctx) export`);
      const h = adopt(await mod.build(ctx), kind);
      heroes.push(h);
      stats[kind] = { ms: Math.round(performance.now() - t1), ...triCount(h) };
      console.info(`[tinywood] hero ${kind}: ${stats[kind].ms} ms, ${stats[kind].triangles} triangles, ${stats[kind].meshes} meshes`);
    } catch (e) {
      rollback(ctx, mark);
      console.error(`[tinywood] hero "${kind}" failed and was skipped:`, e);
    }
  }
  if (params?.get('standins') !== '0') {
    // a mannequin in every slot still empty (switching and G work before all three exist)
    HERO_SLOTS.forEach((k, i) => {
      if (want && !want.includes(k)) return;
      if (heroes.some((h) => h.kind === k)) return;
      const label = { elf: 'Sorrel' }[k] || k;
      const m = adopt(kit.buildMannequin(ctx, { kind: `mannequin${i + 1}`, label: `${label} (stand-in)` }), `mannequin${i + 1}`);
      m.standsFor = k;
      m.who = k === 'elf' ? 'mouse' : k; // (the world's who lists still name the first slot 'mouse')
      m.playPpu = PLAY[k] ?? PLAY_PPU;
      heroes.push(m);
    });
  }
  if (!heroes.length) heroes.push(adopt(kit.buildMannequin(ctx), 'mannequin'));
  const order = (h) => {
    const i = HERO_SLOTS.indexOf(h.standsFor || h.kind);
    return i < 0 ? HERO_SLOTS.length : i;
  };
  heroes.sort((a, b) => order(a) - order(b));
  // walkers keep to the twig bridge's deck (the kit's rail snap: it runs 7.6 degrees off east, 0.62 m either side, and
  // eight key headings walked them off it at the rift); and their contact pools read on the moss's cushions (the
  // kit's soft pool vanished in the crevices; the bee has her own crisp one)
  for (const h of heroes) {
    if (h.flight) continue;
    if (h.mover && Array.isArray(h.mover.rails) && ctx.layout?.BRIDGE?.heightAt) {
      h.mover.rails.push(ctx.layout.BRIDGE.heightAt);
      keepToDeck(ctx, h, ctx.layout.BRIDGE);
    }
    // (expansion, the map builder) the hollow log's crown and tunnel floor and the two branches onto it are rails too
    // (they run off the key headings: eight of them walked the hero off a branch and into the tunnel's wall)
    const XL = ctx.layout;
    if (h.mover && Array.isArray(h.mover.rails) && XL?.LOG?.topAt) {
      h.mover.rails.push(XL.LOG.topAt, XL.LOG.tunnelAt, ...(XL.BEAMS || []).map((B) => B.heightAt));
      // and kept to them over the ravine, as on the twig bridge's deck
      const G = XL.LOG;
      keepToDeck(ctx, h, { a: G.a, b: G.b, hw: G.topHw, ya: G.ya + G.R, yb: G.yb + G.R });
      keepToDeck(ctx, h, { a: G.a, b: G.b, hw: G.floorHw, ya: G.floorAt(0), yb: G.floorAt(1) });
      for (const B of XL.BEAMS || []) keepToDeck(ctx, h, { a: B.a, b: B.b, hw: B.hw, ya: B.a.y, yb: B.b.y });
    }
    h.pool?.set?.({ solid: 0.5, depth: 1.2 }); // (polish 1: was 1.45, a hole under the frog seen between his legs)
  }

  const controls = makeControls(ctx, heroes, { failed });
  ctx.controls = controls;
  // the trio at the spawn: the elf at the door, the frog and the bee a step either side, facing the camera
  const sp = spawnPoint(ctx.layout);
  controls.lineup({ x: sp.x, z: sp.z, spacing: 1.8, az: 45 });
  startPlaces(ctx, heroes, sp);
  // (the dark rework) the archer's first checkpoint: where she starts, on the hamlet green
  for (const h of heroes) h.setCheckpoint?.(h.pos.x, h.pos.z, h.facing);
  const first = controls.start || heroes[0];
  rig.goal.target.set(first.pos.x, first.pos.y + first.size.focus, first.pos.z);
  rig.goal.ppu = first.playPpu ?? PLAY_PPU;
  rig.goal.azimuth = 45;
  rig.cut();
  const samples = [];
  installHooks(ctx, heroes, controls, stats, samples);
  console.info(`[tinywood] characters: ${Math.round(performance.now() - t0)} ms (${heroes.map((h) => h.kind).join(', ')})`);

  // skin only what can be seen (or cast a shadow into view), as on the island
  return {
    controls,
    heroes: controls.heroes,
    list: heroes,
    elf: controls.heroes.elf || null,
    mouse: controls.heroes.elf || null, // (the slot's old name)
    fx: ctx.fx,
    // a stopgap HUD config (index.js uses it until the lead's hud.js exists)
    hud: hudConfig(ctx.layout),
    update() {},
    post() {
      const t = rig.target;
      const r = (ctx.engine.low.w / rig.ppu) * 0.75 + 12;
      for (const h of heroes) if (Math.hypot(h.pos.x - t.x, h.pos.z - t.z) < r) h.draw?.();
      for (const m of samples) m.draw();
      controls.eachFollower('draw');
      controls.retire();
    },
    stats: () => Object.fromEntries(heroes.map((h) => [h.kind, triCount(h)])),
    whoOf,
  };
}

function triCount(h) {
  const ms = h.rig?.meshes || [];
  const tris = ms.reduce((n, m) => n + (m.mesh.geometry.index ? m.mesh.geometry.index.count / 3 : m.mesh.geometry.attributes.position.count / 3), 0);
  return { triangles: Math.round(tris), meshes: ms.length };
}

/** the HUD's modes and help rows for the trio (ui/hud-config.js lays them over the island's); the lead's hud.js replaces it */
function hudConfig(L) {
  return {
    modes: {
      title: 'Explore as',
      tip: 'Explore as {1}{4}',
      foot: '{W}{A}{S}{D} to move, {Shift} to run, {E} to use things, {Q} the bow.',
      list: [
        { id: 'elf', label: 'Sorrel', icon: 'leaf', key: '1', line: 'The last warden', moves: '{Shift} Run · {Space} Leap · {Q} Bow' },
        { id: 'camera', label: 'Free camera', icon: 'camera', key: '4', line: 'Fly anywhere', who: 'free camera', moves: 'Drag to pan, click to use things' },
      ],
    },
    help: {
      explore: [
        { keys: '{W}{A}{S}{D}', text: 'Move or pan, arrows too' },
        { keys: '{Shift}', text: 'Run' },
        { keys: '{E}', text: 'Use what is in front of you', modes: true },
        { keys: '{Space}', text: 'Leap', modes: true },
        { keys: '{Q}', text: 'The bow. Hold to draw harder', modes: true },
        { keys: '{1}{4}', text: 'Sorrel, free camera', modes: true },
        { keys: '{[}{]}', text: 'Turn the view' },
        { keys: '{+}{&minus;}', text: 'Zoom, or the mouse wheel' },
      ],
    },
    place: { at: (x, z) => L?.placeAt?.(x, z) ?? null, far: 'Tiny Wood' },
    quiet: ['KeyQ'],
  };
}

// ---- test hooks (heroes.md section 7) ----------------------------------------------------------------------------

function installHooks(ctx, heroes, controls, stats, samples) {
  const { rig, env } = ctx;
  const get = (k) => controls.heroes[k] || heroes.find((h) => h.standsFor === k) || null;
  const frame = (o) => {
    rig.goal.target.set(o.x, o.y, o.z);
    if (o.ppu !== undefined) rig.goal.ppu = o.ppu;
    if (o.az !== undefined) rig.goal.azimuth = o.az;
    rig.cut();
    env.settle?.();
  };
  const T = (window.__tinywood = window.__tinywood || {});
  Object.assign(T, {
    controls,
    kit,
    heroes: () => heroes.map((h) => h.kind),
    hero: get,
    play(mode) {
      controls.setMode(mode);
      return controls.mode;
    },
    /** put a hero at (x, z) facing yawDeg (0 faces +z, south; the played one: the camera cuts there) */
    place(kind, x, z, yawDeg) {
      const h = get(kind);
      if (!h) return false;
      h.place(x, z, yawDeg === undefined ? h.facing : yawDeg * DEG);
      if (h === controls.player) controls.recentre();
      return true;
    },
    teleport(x, z, yawDeg, kind = controls.mode) {
      return T.place(kind, x, z, yawDeg);
    },
    cam(o = {}) {
      if (o.on) {
        const h = get(o.on);
        if (!h) return false;
        if (o.follow) {
          const ppu = o.ppu ?? rig.goal.ppu;
          controls.setMode(h.kind);
          rig.goal.ppu = ppu;
        } else controls.setMode('camera');
        if (o.az !== undefined) rig.goal.azimuth = o.az;
        frame({ x: h.pos.x + (o.dx ?? 0), y: h.pos.y + h.size.focus + (o.dy ?? 0), z: h.pos.z + (o.dz ?? 0), ppu: o.ppu, az: o.az });
        return true;
      }
      if (o.x !== undefined || o.z !== undefined) controls.setMode('camera');
      const t = rig.goal.target;
      frame({ x: o.x ?? t.x, y: o.y ?? t.y, z: o.z ?? t.z, ppu: o.ppu, az: o.az });
      return true;
    },
    lineup(o = {}) {
      if (o.az !== undefined) rig.goal.azimuth = o.az;
      const kinds = controls.lineup(o);
      if (o.frame !== false) {
        controls.setMode('camera');
        const list = heroes.filter((h) => kinds.includes(h.kind));
        const cx = list.reduce((s, h) => s + h.pos.x, 0) / Math.max(1, list.length);
        const cz = list.reduce((s, h) => s + h.pos.z, 0) / Math.max(1, list.length);
        const cy = list.reduce((s, h) => s + h.pos.y, 0) / Math.max(1, list.length);
        frame({ x: cx, y: cy + 0.65, z: cz, ppu: o.ppu ?? 18, az: o.az });
      }
      return kinds;
    },
    pose(kind, name = 'idle', phase = 0, opts = {}) {
      const h = get(kind);
      return h?.pose ? h.pose(name, phase, opts) : false;
    },
    poseAll(name = 'idle', phase = 0, opts = {}) {
      return heroes.map((h) => (h.pose ? h.pose(name, phase, opts) : false));
    },
    release(kind) {
      for (const h of heroes) if (!kind || h.kind === kind || h.standsFor === kind) h.release?.();
      return true;
    },
    act(kind, name, opts = {}) {
      const h = get(kind);
      return h ? h.setAction(name, opts) : false;
    },
    key(name, down = true) {
      return controls.key(name, down);
    },
    /** the played hero walks in a world direction (dx, dz) for `seconds` of simulation time (keeps the zoom you set) */
    input(dx, dz, seconds = 1, run = false) {
      return controls.debugWalk(dx, dz, seconds, run);
    },
    walk(dx, dz, seconds = 1, run = false) {
      return controls.debugWalk(dx, dz, seconds, run);
    },
    steer(kind, dx, dz, seconds = 1, run = false) {
      const h = get(kind);
      return h ? controls.steer(h.kind, dx, dz, seconds, run) : false;
    },
    call() {
      return controls.call();
    },
    turn(kind, deg = 0) {
      const h = get(kind);
      if (!h) return false;
      h.facing = (rig.goal.azimuth + deg) * DEG;
      if (h.mover) h.mover.faceGoal = null;
      return true;
    },
    camHold(on = true) {
      controls.camHold = !!on;
      return controls.camHold;
    },
    pace(k) {
      if (k > 0) kit.PACE.k = +k;
      return kit.PACE.k;
    },
    stats() {
      return Object.fromEntries(heroes.map((h) => [h.kind, { ...(stats[h.kind] || {}), ...triCount(h) }]));
    },
    // ---- the archer's hearts and quiver (docs/tinywood/fight.md) ----
    /** her hearts now (0 to 5, half steps) */
    hearts: () => get('elf')?.hearts ?? null,
    hurt: (n = 0.5, from = null) => get('elf')?.hurt?.(n, from) ?? false,
    heal: (n) => get('elf')?.heal?.(n) ?? null,
    /** true: nothing hurts her (tests) */
    god(on = true) {
      const h = get('elf');
      if (h?.health) h.health.st.god = !!on;
      return !!on;
    },
    checkpoint: (x, z, yawDeg) => (x === undefined ? get('elf')?.checkpoint : get('elf')?.setCheckpoint?.(x, z, yawDeg === undefined ? undefined : yawDeg * DEG)) ?? null,
    /** the quiver: { n, max } */
    quiver: () => ({ ...(get('elf')?.quiver || { n: 0, max: 0 }) }),
    refill: (n) => get('elf')?.refill?.(n) ?? null,
    /** Q from a script: shoot() a snap shot, shoot({ power: 1 }) a full draw */
    shoot: (o) => get('elf')?.shoot?.(o) ?? false,
    /** spent arrows lying about or stuck in things */
    spent: () => get('elf')?.arrows?.spent?.() ?? 0,
    /**
     * a check of mouse-model.js's outfits: the Elder, the baker, the lamplighter and the kid as sample mice in a row
     * at (x, z) facing the camera (they idle; wardrobe(null) takes them away). Returns the bodies.
     */
    async wardrobe(o = {}) {
      for (const m of samples.splice(0)) m.dispose();
      if (o === null) return [];
      const { buildMouseBody } = await import('./mouse-model.js');
      const sp = ctx.layout?.SITES?.spawn || { x: 0, z: 0 };
      const az = (rig.goal.azimuth ?? 45) * DEG, rx = Math.cos(az), rz = -Math.sin(az);
      const x0 = o.x ?? sp.x, z0 = o.z ?? sp.z, gap = o.spacing ?? 1.5;
      (o.list || WARDROBE).forEach((w, i) => {
        const m = buildMouseBody(ctx, w);
        const k = i - ((o.list || WARDROBE).length - 1) / 2;
        m.place(x0 + rx * k * gap, z0 + rz * k * gap, az);
        if (w.hold === 'taper') m.lit(true);
        samples.push(m);
        ctx.world.onUpdate((dt) => samples.includes(m) && m.update(dt));
      });
      return samples;
    },
  });
}
