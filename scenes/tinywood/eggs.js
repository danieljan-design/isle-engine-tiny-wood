import { makeKit } from './eggs-kit.js';
import { oldCall, wardensMark, longShot } from './eggs-bow.js';
import { hangedSneak, puffballEgg, fiveTotems, drownedCrown } from './eggs-wood.js';
import { holdStill, toadsToll, crowsGift, moonRing } from './eggs-hall.js';
import { nursery, lastLantern } from './eggs-lair.js';

// Tiny Wood's Easter eggs, dark (the rework of Dec 7; STORY-gloam.md section 5; notes in docs/tinywood/eggs.md).
// Thirteen secrets for the archer alone, ten of them with the bow. Each registers with world.addEgg and calls
// world.findEgg when found (the HUD toasts it and counts it). Found eggs, and what they leave behind (the sneak's
// gift, the white fletching, the hunter's eye she carries), are saved in localStorage 'tinywood.eggs' (?save=0
// neither reads nor writes) and come back quietly on load. Nothing here needs the story: it all works in free play.
//
//   eggs-kit.js      ramps, materials, sparkles and glows, hours, the archer and her arrows, interactables, the save
//   eggs-figures.js  the models: the bell, the ghost wardens, the hanged sneak, the crowned skull, the fallen warden...
//   eggs-bow.js      the old call, the wardens' mark, the long shot
//   eggs-wood.js     the hanged sneak, the puffball, five totems, the drowned crown
//   eggs-hall.js     hold still, Old Toad's toll, the crow's gift, the Moon Ring
//   eggs-lair.js     the nursery, the last lantern
// (eggs-nods.js, eggs-water.js, eggs-meadow.js and eggs-folk.js are the twelve old eggs: on disk, not loaded.)
//
// World event for sound: 'egg-moment' { id, what, x, y, z, ... } (each egg's moments are listed in eggs.md).
// Also: 'carry' { what: 'eye', on } while she carries a hunter's eye (the fight HUD shows it), 'noise' from the bell.
//
// Test hooks, window.__tinywoodEggs (also ctx.modules.eggs.debug):
//   list()            [{ id, name, hint, where, how, found }]
//   trigger(id, o)    play that egg's moment now where it is (and mark it found), for renders
//   stage(id, o)      set the hour, put her there, frame the camera ({ trigger: false } to only set the scene)
//   reset()           nothing found, everything the eggs left behind taken back
//   state()           [{ id, found }];  egg(id) the egg's own object;  saved() the saved found list;  stats()

const BUILDERS = [
  ['call', oldCall],
  ['mark', wardensMark],
  ['longshot', longShot],
  ['sneak', hangedSneak],
  ['puffball', puffballEgg],
  ['holdstill', holdStill],
  ['nursery', nursery],
  ['totems', fiveTotems],
  ['crown', drownedCrown],
  ['last', lastLantern],
  ['toll', toadsToll],
  ['ring', moonRing],
  ['crow', crowsGift],
];

export async function build(ctx) {
  const t0 = performance.now();
  const { world } = ctx;
  const K = makeKit(ctx);
  const list = [];
  for (const [name, fn] of BUILDERS) {
    try {
      const e = fn(K);
      if (!e) {
        console.warn(`[eggs] ${name}: skipped (what it hangs on is missing)`);
        continue;
      }
      list.push(e);
      world.addEgg({ id: e.id, name: e.name, hint: e.hint });
    } catch (err) {
      console.error(`[eggs] ${name} failed:`, err);
    }
  }
  K.restore();
  for (const e of list) {
    try {
      e.restore?.();
    } catch (err) {
      console.error(`[eggs] ${e.id} restore failed:`, err);
    }
  }
  let ms = 0;
  console.info(`[eggs] ${list.length} eggs in ${Math.round(performance.now() - t0)} ms`);

  const egg = (id) => list.find((e) => e.id === id) || null;
  const debug = {
    K,
    list: () => list.map(({ id, name, hint, where, how }) => ({ id, name, hint, where, how, found: K.isFound(id) })),
    state: () => list.map((e) => ({ id: e.id, found: K.isFound(e.id) })),
    egg,
    /** play the egg's moment now (and mark it found) */
    trigger(id, o = {}) {
      const e = egg(id);
      if (!e) return false;
      e.trigger?.(o);
      return true;
    },
    /** set the scene for a render of the egg's moment (hour, the archer, camera), then trigger it */
    stage(id, o = {}) {
      const e = egg(id);
      if (!e) return false;
      e.stage?.(o);
      if (o.trigger !== false) e.trigger?.(o);
      return true;
    },
    reset() {
      K.resetSaved();
      for (const e of list) {
        try {
          e.reset?.();
        } catch (err) {
          console.error(`[eggs] ${e.id} reset failed:`, err);
        }
      }
      return true;
    },
    saved: () => K.savedList(),
    /** what the eggs add to the scene: meshes (and how many show now), triangles, particle sets, update ms */
    stats() {
      let meshes = 0, shown = 0, tris = 0, points = 0;
      K.scene.traverse((o) => {
        if (!/^eggs:/.test(o.name || '')) return;
        if (o.isPoints) {
          points++;
          return;
        }
        if (!o.isMesh) return;
        meshes++;
        let vis = true;
        for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
        const g = o.geometry;
        const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
        const k = o.isInstancedMesh ? o.count : 1;
        if (vis) {
          shown++;
          tris += n * k;
        }
      });
      return { eggs: list.length, meshes, shown, tris: Math.round(tris), points, ms: +ms.toFixed(3) };
    },
  };
  if (typeof window !== 'undefined') window.__tinywoodEggs = debug;

  return {
    eggs: list.map(({ id, name, hint, where, how }) => ({ id, name, hint, where, how })),
    get: egg,
    debug,
    update(dt, t) {
      const u0 = performance.now();
      K.tick(dt);
      for (const e of list) {
        if (!e.update) continue;
        try {
          e.update(dt, t);
        } catch (err) {
          console.error(`[eggs] ${e.id} update failed:`, err);
          e.update = null;
        }
      }
      ms = ms * 0.95 + (performance.now() - u0) * 0.05;
    },
  };
}
