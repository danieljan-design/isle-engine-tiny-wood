import * as THREE from 'three';
import * as L from './layout.js';

// The bee's test harness (docs/tinywood/bee.md): not part of the game. Until the controls (characters.js) load the
// bee, shot.mjs can mount her into the running scene by hand:
//
//   await (await import('/scenes/tinywood/hero-bee-test.js')).mount();          // builds her (or finds the
//                                                                                 // characters module's bee)
//   __bee.at(x, z) / __bee.fly(dx, dz, seconds, { climb, run }) / __bee.key('interact' | 'signature' | 'second')
//   __bee.cam({ ppu, az, follow }) / __bee.pose(name, phase) / __bee.release() / __bee.hero
//
// The harness steers her with the same calls the controls make (input, key, pick, update, draw) and follows her
// with a camera like the Crypt's (look-ahead, height eased).

const DEG = Math.PI / 180;

export async function mount(o = {}) {
  const app = window.__app;
  if (window.__bee) return window.__bee;
  const { engine, rig, env, world, scene } = app;
  const api = app.sceneApi || {};
  const mods = {};
  for (const m of api.modules || []) mods[m.name] = m;
  // the controls' own bee, when characters.js has one
  let hero = mods.characters?.heroes?.bee || mods.characters?.controls?.heroes?.bee || null;
  let own = false;
  const ctx = { engine, rig, env, world, scene, app, params: new URLSearchParams(location.search), layout: L, modules: mods };
  if (!hero) {
    const m = await import('./hero-bee.js');
    hero = await m.build(ctx);
    own = true;
  }
  // a stand-in moss floor when the terrain module is not built (tests only)
  if (!mods.terrain && !scene.getObjectByName('bee-test-ground')) {
    const { makeMaterial } = await import('../../engine/material.js');
    const g = new THREE.PlaneGeometry(120, 116, 240, 232);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, L.edgeDist(p.getX(i), p.getZ(i)) < 0 ? -30 : L.height(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, makeMaterial({ ramp: 'grass', grain: 0.5, mottle: 0.5, outline: 0 }));
    mesh.name = 'bee-test-ground';
    scene.add(mesh);
  }
  const s = L.SITES.spawn;
  if (own) hero.place(s.x + 2, s.z - 2, 45 * DEG);
  hero.setActive?.(true);
  world.actor = hero;
  const lead = new THREE.Vector3(), goalLead = new THREE.Vector3();
  const camY = { v: hero.pos.y };
  let follow = true;
  let steer = null; // { dx, dz, t, run }
  const queue = [];
  if (own) {
    world.onUpdate((dt) => {
      let wx = 0, wz = 0, run = false;
      if (steer) {
        const l = Math.hypot(steer.dx, steer.dz) || 1;
        wx = steer.dx / l;
        wz = steer.dz / l;
        run = steer.run;
        steer.t -= dt;
        if (steer.t <= 0) steer = null;
      }
      hero.input(wx, wz, run);
      for (const [name, down] of queue) press(name, down);
      queue.length = 0;
      hero.update(dt);
      if (follow) {
        const watch = hero.camAt?.() || null;
        const p = watch || hero.pos;
        const zk = 20 / Math.max(8, rig.ppu);
        goalLead.set(hero.vel?.x ?? 0, 0, hero.vel?.z ?? 0).multiplyScalar(0.42 * zk);
        if (goalLead.length() > 1.4 * zk) goalLead.setLength(1.4 * zk);
        lead.lerp(goalLead, 1 - Math.exp(-dt * 1.4));
        const standY = watch ? watch.y - hero.size.focus : hero.pos.y;
        camY.v += (standY - camY.v) * (1 - Math.exp(-dt * 3.5));
        rig.goal.target.set(p.x + lead.x, camY.v + hero.size.focus, p.z + lead.z);
        if (hero.camPpu && bee.autoZoom) rig.goal.ppu = hero.camPpu;
      }
    });
    const post0 = api.post?.bind(api);
    api.post = (post, envr) => {
      post0?.(post, envr);
      hero.draw();
    };
  }
  function press(name, down) {
    const target = name === 'interact' && down ? pick() : null;
    if (hero.key(name, down, target) === true || !down) return;
    if (name !== 'interact') return hero.setAction(name);
    if (!target) return hero.setAction('interact');
    hero.face(target.pos.x, target.pos.z);
    if (!target.selfGesture) hero.setAction('interact', { target: target.id });
    target.onInteract?.(hero, world);
    world.emit('interact', { kind: hero.kind, id: target.id });
  }
  function pick() {
    const p = hero.pick?.();
    if (p === false) return null;
    if (p) return p;
    return world.nearestInteractable(hero.pos, 0.9 + hero.size.radius * 2);
  }
  const events = [];
  world.on((type, data) => {
    if (['buzz', 'land', 'takeoff', 'bump', 'interact', 'hero'].includes(type)) events.push([type, Math.round(world.time * 100) / 100, data?.perch ?? data?.action ?? data?.what ?? '']);
  });
  const bee = {
    hero,
    own,
    events,
    autoZoom: true,
    at(x, z, yaw) {
      hero.place(x, z, yaw ?? hero.facing);
      camY.v = hero.pos.y;
      rig.goal.target.set(x, hero.pos.y + hero.size.focus, z);
      rig.cut();
      return [hero.pos.x, hero.pos.y, hero.pos.z];
    },
    /** steer her (a world direction) for t seconds; opts.climb holds Space, opts.run holds Shift */
    fly(dx, dz, t = 1, opts = {}) {
      steer = { dx, dz, t, run: !!opts.run };
      if (opts.climb !== undefined) bee.key('signature', !!opts.climb);
      return true;
    },
    key(name, down = true) {
      queue.push([name, down]);
      if (down && name !== 'signature') queue.push([name, false]);
      return true;
    },
    cam(o = {}) {
      if (o.follow !== undefined) follow = !!o.follow;
      if (o.ppu !== undefined) {
        rig.goal.ppu = o.ppu;
        bee.autoZoom = false;
      }
      if (o.az !== undefined) rig.goal.azimuth = o.az;
      if (o.x !== undefined) rig.goal.target.set(o.x, o.y ?? rig.goal.target.y, o.z);
      if (o.on) rig.goal.target.set(hero.pos.x + (o.dx || 0), hero.pos.y + hero.size.focus + (o.dy || 0), hero.pos.z + (o.dz || 0));
      rig.cut();
      return true;
    },
    pose(name, phase = 0, opts) {
      return hero.pose(name, phase, opts);
    },
    release() {
      return hero.release();
    },
    state() {
      const f = hero.flight;
      return { x: +hero.pos.x.toFixed(2), y: +hero.pos.y.toFixed(2), z: +hero.pos.z.toFixed(2), mode: f?.mode, bodyY: f ? +f.bodyY.toFixed(2) : null, floor: f ? +f.floorY.toFixed(2) : null, speed: +hero.mover.speed.toFixed(2), action: hero.action };
    },
  };
  window.__bee = bee;
  return bee;
}
