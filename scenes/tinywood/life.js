import * as THREE from 'three';
import { Rng } from '../../engine/noise.js';
import { defineTinyLifeRamps, SetBank, Conditions, PoolShadows, Dots, Heroes, Glints, U } from './life-kit.js';

// Tiny Wood's small life (DESIGN.md section 5, the last bullet): at mouse size insects are big animals, built with
// legs, jointed antennae and shells that catch the light. Three beetles grazing the clover meadow like sheep, two
// ladybirds on the clover and grass tops, two butterflies, a dragonfly and four water striders on the puddle, worms
// after rain, fireflies at night, moths at the hamlet's lanterns, gnats in the sunbeams, and the bluebottle (the
// story's pest) looping by the dew web. All seeded, calm, never creepy; they follow the hour, the weather and the
// season and react to the three heroes. Notes and the API: docs/tinywood/life.md.
//
// The simulation runs in update() (fixed steps); everything is posed once per drawn frame in post(). Every creature
// is instanced parts (the island's life kit): a couple of dozen draw calls for the whole lot.
//
// World events sent: 'bug' { kind, what, x, y, z } for sound ('beetle' takeoff | land, 'ladybird' takeoff, 'bluebottle'
// buzz | crash | caught | gone, 'dragonfly' dart, 'strider' stroke, 'worm' up | down, 'moth' bump, 'butterfly' takeoff),
// 'bluebottle' { what: 'caught' | 'released' | 'gone' (away: true when bluebottle.away() took it) | 'crash' | 'reset' }
// for the story. Listened for: 'lamp' /
// 'lantern' { raised } (the mouse), 'buzz' { x, z } (the bee).

export async function build(ctx) {
  const t0 = performance.now();
  defineTinyLifeRamps();
  const { scene, world, env, rig } = ctx;
  const L = ctx.layout;
  const cond = new Conditions(env);
  const bank = new SetBank(scene);
  const K = {
    ctx,
    L,
    scene,
    world,
    env,
    rig,
    cond,
    bank,
    U,
    modules: ctx.modules || {},
    rng: new Rng(4404),
    shadows: new PoolShadows(ctx, 48, { strength: 0.85, lean: 0.06 }),
    glints: new Glints(bank, rig),
    emit: (kind, what, x, y, z, extra) => world.emit('bug', { kind, what, x, y, z, source: 'life', ...extra }),
  };
  K.heroes = new Heroes(K);
  // the one wind (the sky module's world.wind: dir, base, gust, strength(y), at(x, y, z, out)); calm without it
  K.wind = (x, y, z, out) => {
    if (world.wind?.at) return world.wind.at(x, y, z, out);
    out.x = out.y = out.z = 0;
    return out;
  };
  K.dots = new Dots(scene, 720, { lit: 0, name: 'life:dots' }); // (the gloom: +the beams' gnats)
  K.dots.p.points.userData.tinyLife = true;

  // a stand-in ground when the terrain (and water) are not loaded (checking the bugs on their own)
  if (!ctx.modules.terrain || !ctx.modules.water) {
    try {
      (await import('./life-lab.js')).buildLabGround(K);
    } catch (e) {
      console.warn('[life] stand-in ground failed:', e);
    }
  }

  const systems = [];
  const add = async (name, load, file) => {
    if (file && ctx.files && !ctx.files.has(file)) return null; // not written yet
    try {
      const s = await load();
      if (!s) return null;
      s.name = name;
      systems.push(s);
      return s;
    } catch (e) {
      console.error(`[life] ${name} failed:`, e);
      return null;
    }
  };
  const beetles = await add('beetles', async () => (await import('./life-beetles.js')).buildBeetles(K), 'life-beetles.js');
  const ladybirds = await add('ladybirds', async () => (await import('./life-ladybirds.js')).buildLadybirds(K), 'life-ladybirds.js');
  const butterflies = await add('butterflies', async () => (await import('./life-butterflies.js')).buildButterflies(K), 'life-butterflies.js');
  const pond = await add('pond', async () => (await import('./life-pond.js')).buildPond(K), 'life-pond.js');
  const worms = await add('worms', async () => (await import('./life-worms.js')).buildWorms(K), 'life-worms.js');
  const glow = await add('glow', async () => (await import('./life-glow.js')).buildGlow(K), 'life-glow.js');
  const moths = await add('moths', async () => (await import('./life-moths.js')).buildMoths(K), 'life-moths.js');
  const bluebottle = await add('bluebottle', async () => (await import('./life-bluebottle.js')).buildBluebottle(K), 'life-bluebottle.js');

  let time = 0;
  const timing = { update: 0, draw: 0, frames: 0, steps: 0 };
  console.info(`[life] built in ${Math.round(performance.now() - t0)} ms`);

  const fireflies = glow?.fireflies || { rise() {}, dance() { return { stop() {} }; }, stopDance() {}, level: 0 };
  const noBottle = { gone: true, pos: new THREE.Vector3(), reset() {}, away() { return false; }, grab() { return false; }, state: 'none' };

  const api = {
    beetles,
    ladybirds,
    butterflies,
    pond,
    worms,
    glow,
    moths,
    fireflies,
    bluebottle: bluebottle?.api || noBottle,
    events: ['bug', 'bluebottle'],
    /**
     * something big passed (the robin's shadow, her landing): everything within r metres of (x, z) freezes or hides
     * (beetles hunker or hop away, ladybirds clam up or fly, butterflies lift away, worms pull in, striders scatter)
     */
    alarm(x, z, r = 8) {
      for (const s of systems) {
        try {
          s.alarm?.(x, z, r);
        } catch (e) {
          console.error(`[life] ${s.name} alarm failed:`, e);
        }
      }
    },
    /** every creature now: [{ id, kind, pos, state }] */
    creatures() {
      const out = [];
      for (const s of systems) if (s.creatures) out.push(...s.creatures());
      return out;
    },
    update(dt) {
      const a = performance.now();
      time += dt;
      cond.update(dt);
      K.heroes.update(dt);
      K.buzzes = K.heroes.takeBuzzes();
      for (const s of systems) {
        try {
          s.update?.(dt, time);
        } catch (e) {
          console.error(`[life] ${s.name} update failed:`, e);
          s.update = null;
        }
      }
      timing.update += performance.now() - a;
      timing.steps++;
    },
    post() {
      const a = performance.now();
      bank.begin();
      K.dots.begin();
      K.shadows.far = rig.ppu < 6;
      K.shadows.begin();
      // glints only in sunlight (they are the sun's highlight on a shell)
      K.glints.frame(Math.max(0, Math.min(1, (U.uSunAmt.value - 0.45) * 2.2)) * cond.day * (1 - cond.rain * 0.8));
      for (const s of systems) {
        try {
          s.draw?.(time);
        } catch (e) {
          console.error(`[life] ${s.name} draw failed:`, e);
          s.draw = null;
        }
      }
      K.shadows.end();
      K.dots.end();
      bank.end();
      timing.draw += performance.now() - a;
      timing.frames++;
    },
    /** cost: draw calls and triangles of the module's visible meshes, and its own CPU time per step and frame */
    stats() {
      let meshes = 0, tris = 0;
      scene.traverse((o) => {
        if (!o.visible || !o.userData.tinyLife || !(o.isMesh || o.isPoints)) return;
        meshes++;
        const g = o.geometry;
        const n = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
        tris += o.isInstancedMesh ? n * o.count : o.isPoints ? 0 : n;
      });
      return { calls: meshes, tris: Math.round(tris), ms: { step: +(timing.update / Math.max(1, timing.steps)).toFixed(3), frame: +(timing.draw / Math.max(1, timing.frames)).toFixed(3) } };
    },
    resetTiming() {
      timing.update = timing.draw = 0;
      timing.frames = timing.steps = 0;
    },
    debug: { systems, bank, cond, K },
  };
  if (typeof window !== 'undefined') window.__tinyLife = api;
  return api;
}
