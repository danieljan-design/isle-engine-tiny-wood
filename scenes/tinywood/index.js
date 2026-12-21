import * as L from './layout.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { makeFlames, makeTargets } from './fight-registry.js';

// Tiny Wood, world four (docs/tinywood/DESIGN.md): a mossy clod of woodland floor floating above the cloud sea, at
// mouse size. On the main engine's island profile (sun, moon, weather, seasons, the cloud sea). This file only wires
// the modules together; the plan is layout.js.
//
// Each module exports build(ctx) and may return { update(dt, t), post(post, env), ... }. Modules build in MODULES'
// order; a later one reads an earlier one's return value from ctx.modules.<name> (check it exists). Only modules
// whose file exists are loaded (the dev server lists the folder, so a module not written yet costs no 404), and one
// that throws is logged and skipped, so one broken part never takes the wood down.
//
//   ?only=terrain,flora   build only those modules        ?skip=life     build all but those
//   ?season=2             start in that season (summer, 1, is the default here)
//
// characters.js (the archer and the controls; the frog and the bee are no longer heroes) returns { controls, hud? }; app.js uses the controls
// instead of its free camera. The scene's HUD config is hud.js (round 2), else the characters module's, else the
// place card from the plan.
//
// The plan's structures are registered here, so every module and every hero agrees on them from the start: the
// stump's walking surfaces (its flat top, the bracket-fungus treads, the root ramp), the twig bridge's deck, and the
// stump's trunk as a collider with `top` (ground walkers bump into the bark; a hero standing on the top is not
// stopped by it: the hero kit skips colliders below its feet).

export const MODULES = ['terrain', 'water', 'flora', 'buildings', 'props', 'life', 'npcs', 'mossrock', 'eastland', 'lowlands', 'sky', 'characters', 'foes', 'story', 'eggs', 'sound'];
MODULES.splice(MODULES.indexOf('props') + 1, 0, 'dark'); // the heart places, dark (dark.js; after props, before the far areas, which use its kit)

// THE STORY SWITCH. The dark story (story.js, Dec 7; docs/tinywood/story.md) is on: a new game opens with it. Set
// this false (or ?story=0 for one visit) and the story module is not loaded at all: free play as the archer.
export const STORY_ON = true;

const PLAY_PPU = 19;

/** which files exist in this folder: the dev server's folder listing (no 404s); elsewhere null (try them all) */
async function listing() {
  if (typeof location === 'undefined' || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return null;
  try {
    const r = await fetch(new URL('./', import.meta.url), { cache: 'no-store' });
    if (!r.ok) return null;
    const html = await r.text();
    if (!/href="index\.js"/.test(html)) return null;
    return new Set([...html.matchAll(/href="([^"?#/]+\.js)"/g)].map((m) => m[1]));
  } catch {
    return null;
  }
}

export async function build(ctx) {
  const { world, params, rig, env, engine, scene } = ctx;
  const t0 = performance.now();

  // the island profile (set explicitly so nothing left over from a lab carries in), summer by default
  env.setProfile?.('island', { engine });
  if (!params?.has('season')) env.setSeason(1, true);
  // the night has more lights than the island's 24 nearest (props' 35 lanterns, the doors', the windows, the fairy
  // ring, the heroes'): the Crypt's light path (engine.setLightCap, already in the engine) keeps every light whose pool
  // reaches the view and fades one in or out instead of popping it as the camera moves. Set before any module makes a
  // material (the shaders bake the cap; props' silk sizes its arrays from it). ?lightcap=0 keeps the island's path.
  const LIGHT_CAP = params?.has('lightcap') ? +params.get('lightcap') : 40;
  if (LIGHT_CAP > 0) engine.setLightCap?.(LIGHT_CAP);

  ctx.layout = L;
  ctx.files = await listing();
  world.bounds = L.BOUNDS;
  world.heightAt = L.height;
  // a surface may say what it is made of: world.addSurface(fn, kind) (or fn.kind), kind a word ('fungus', 'wood',
  // 'stone', 'soil', 'leaf', 'water') or a function (x, z) -> word; untagged surfaces count as wood. Scene-local (the
  // engine's World.addSurface is untouched).
  const addSurface = world.addSurface.bind(world);
  world.addSurface = (fn, kind) => {
    if (kind && fn && !fn.kind) fn.kind = kind;
    return addSurface(fn);
  };
  // the plan's structures above the ground
  world.addSurface(L.STUMP.surfaceAt, (x, z) => L.surfaceAt(x, z));
  world.addSurface(L.BRIDGE.heightAt, 'wood');
  world.addCollider({ x: L.STUMP.x, z: L.STUMP.z, r: L.STUMP.r - 0.05, top: L.STUMP.top, kind: 'stump' });
  // (expansion) the new joins: the hollow log's top and its tunnel, the branches onto it, the Glowcap root stair, the
  // cave's roof (L.STRUCTURES; the terrain draws them and adds the log's colliders)
  for (const S of L.STRUCTURES || []) world.addSurface(S.heightAt, S.kind);
  // what a walker's feet are on (footsteps, landings): the registered surface nearest their height (the caps are
  // fungus, the stump's top and roots wood, its stair fungus, boulder tops stone), else the plan's ground. The height
  // is the caller's y, else that of the hero standing there, else the ground's (the moss under a cap stays moss).
  const feet = (x, z) => {
    let y, best = 0.8;
    for (const h of ctx.controls?.list || []) {
      const d = Math.hypot(h.pos.x - x, h.pos.z - z);
      if (d < best) {
        best = d;
        y = h.pos.y;
      }
    }
    return y;
  };
  world.surfaceAt = (x, z, y) => {
    const g = world.heightAt(x, z);
    if (y === undefined) y = feet(x, z) ?? g;
    let hit = null, bd = 0.42;
    for (const f of world.surfaces) {
      const h = f(x, z);
      if (h === null || h === undefined || h < g + 0.03) continue;
      const d = Math.abs(h - y);
      if (d < bd) {
        bd = d;
        hit = f;
      }
    }
    if (hit) return (typeof hit.kind === 'function' ? hit.kind(x, z) : hit.kind) || 'wood';
    return L.groundSurfaceAt(x, z);
  };
  world.walkable = (x, z) => world.onSurface(x, z) || L.walkable(x, z);
  // shared registries the three heroes use; any module may register into them at build (they exist before any
  // module builds). Interactables (world.addInteractable) may also carry `who: ['frog']` (or 'mouse', 'bee'): only
  // those heroes can use them (the controls skip them for the others).
  //   world.addTongueTarget({ id, pos: Vector3 | [x, y, z], r, onGrab(hero) })   the frog's tongue (Q) can grab it
  //   world.addPerch({ id, pos: Vector3 | [x, y, z], r, kind })                  the bee can land on it (E)
  //   world.addBuzzTarget({ id, pos, r, onBuzz(hero) })                          the bee's buzz (Q) shakes it
  world.tongueTargets = [];
  world.addTongueTarget = (t) => (world.tongueTargets.push(t), t);
  world.perches = [];
  world.addPerch = (p) => (world.perches.push(p), p);
  world.buzzTargets = [];
  world.addBuzzTarget = (b) => (world.buzzTargets.push(b), b);
  // (the dark rework, Dec 4) the fight's registries (fight-registry.js; docs/tinywood/fight.md): flames that light
  // the archer's arrows, things in the world an arrow can hit, and the foe kit's live foes
  world.flames = makeFlames();
  world.targets = makeTargets();
  world.foes = [];

  const files = ctx.files;
  const only = params?.get('only')?.split(',').map((s) => s.trim()).filter(Boolean);
  const skip = params?.get('skip')?.split(',').map((s) => s.trim()) || [];
  const apis = [];
  ctx.modules = {};
  for (const name of MODULES) {
    if ((only && !only.includes(name)) || skip.includes(name)) continue;
    if (name === 'story' && (!STORY_ON || params?.get('story') === '0')) continue; // (see STORY_ON)
    if (files && !files.has(`${name}.js`)) continue; // not written yet
    const t1 = performance.now();
    const had = new Set(scene.children); // (perf, Dec 7) what this module adds is tagged userData.twModule (tools/bench-tinywood.mjs)
    try {
      const mod = await import(`./${name}.js`);
      if (typeof mod.build !== 'function') throw new Error(`${name}.js has no build(ctx) export`);
      const api = (await mod.build(ctx)) || {};
      for (const o of scene.children) if (!had.has(o)) o.userData.twModule ??= name;
      api.name = name;
      apis.push(api);
      ctx.modules[name] = api;
      console.info(`[tinywood] ${name}: ${Math.round(performance.now() - t1)} ms`);
    } catch (e) {
      console.error(`[tinywood] module "${name}" failed:`, e);
    }
  }

  // the camera at the spawn, at the play zoom, from the south-east (characters takes over when it loads)
  if (!ctx.modules.characters) {
    const s = L.SITES.spawn;
    rig.goal.target.set(s.x, L.height(s.x, s.z) + 0.7, s.z);
    rig.goal.ppu = PLAY_PPU;
    rig.goal.azimuth = 45;
    rig.cut();
  }

  // (integrate, performance) the shadow pass draws every caster again: tiny parts whose shadow falls inside their
  // body's own (whiskers, eyes, glass beads, flames, the lantern beads) stop casting, 15 fewer draw calls a frame
  let uncast = 0;
  scene.traverse((o) => {
    if (!o.isMesh || !(o.layers.mask & (1 << LAYER_SHADOW))) return;
    if (/whisker|\.bead$|\.flame$|[Ee]ye$|\.eye$|^tprops:lanterns:/.test(o.name || '')) {
      o.layers.disable(LAYER_SHADOW);
      uncast++;
    }
  });
  if (uncast) console.info(`[tinywood] ${uncast} small parts no longer cast shadows`);

  // (perf pass, Dec 7) each pass draws only what can reach the picture (perf-cull.js; docs/tinywood/perf.md). ?cull=0 off
  if (params?.get('cull') !== '0') {
    try {
      ctx.cull = (await import('./perf-cull.js')).installCull(ctx);
      if (typeof window !== 'undefined') window.__tinywoodCull = ctx.cull;
    } catch (e) {
      console.error('[tinywood] cull failed:', e);
    }
  }

  const hud = await hudConfig(ctx, files);
  console.info(`[tinywood] built in ${Math.round(performance.now() - t0)} ms (${apis.map((a) => a.name).join(', ') || 'no modules'})`);

  return {
    modules: apis,
    layout: L, // the plan, read only (the HUD's place card can name the areas from L.placeAt)
    controls: ctx.modules.characters?.controls || null,
    hud,
    update(dt, t) {
      for (const a of apis) {
        try {
          a.update?.(dt, t);
        } catch (e) {
          if (!a._failed) console.error(`[tinywood] module "${a.name}" update failed:`, e);
          a._failed = true;
        }
      }
    },
    post(post, envr) {
      for (const a of apis) a.post?.(post, envr);
    },
  };
}

/**
 * The scene's HUD config (ui/hud-config.js lays it over the island's). Hook: hud.js in this folder exporting
 * tinywoodHud(ctx) (or a default export / `hud` object) wins when it exists; else the characters module's `hud`;
 * else the place card from the plan only.
 */
async function hudConfig(ctx, files) {
  if (!files || files.has('hud.js')) {
    try {
      const m = await import('./hud.js');
      const f = m.tinywoodHud || m.default || m.hud;
      const cfg = typeof f === 'function' ? f(ctx) : f;
      if (cfg) return cfg;
    } catch (e) {
      if (files) console.error('[tinywood] hud.js failed:', e);
    }
  }
  if (ctx.modules.characters?.hud) return ctx.modules.characters.hud;
  if (ctx.hud) return ctx.hud;
  return { place: { at: (x, z) => L.placeAt(x, z), far: 'Tiny Wood' } };
}
