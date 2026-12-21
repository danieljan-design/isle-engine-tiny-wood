import * as THREE from 'three';
import * as L from './layout.js';

// The frog's test harness (docs/tinywood/frog.md): not part of the game. Until the controls (characters.js) load the
// frog, shot.mjs mounts him into the running scene by hand (or finds the characters module's frog):
//
//   await (await import('/scenes/tinywood/hero-frog-test.js')).mount();
//   __frog.at(x, z, yawDeg)            put him there (the camera cuts to him)
//   __frog.go(dx, dz, seconds, run)    hold a direction (a world direction) for that long
//   __frog.key('signature' | 'second' | 'interact', down)   press (and release) a key as the controls would
//   __frog.cam({ ppu, az, follow, dx, dz, dy }) / __frog.pose(name, phase) / __frog.release() / __frog.state()
//   __frog.target(x, y, z)             a test tongue target there (logs its grabs in __frog.events)
//
// It steers him with the calls the controls make (input, key, pick, update, draw) and follows him with a camera like
// the Crypt's (look-ahead, height eased). Step with __isle.advance(seconds).

const DEG = Math.PI / 180;

export async function mount(o = {}) {
  if (window.__frog) return window.__frog;
  const app = window.__app;
  const { engine, rig, env, world, scene } = app;
  const api = app.sceneApi || {};
  const mods = {};
  for (const m of api.modules || []) mods[m.name] = m;
  let hero = mods.characters?.heroes?.frog || mods.characters?.controls?.heroes?.frog || null;
  let own = false;
  const ctx = { engine, rig, env, world, scene, app, params: new URLSearchParams(location.search), layout: L, modules: mods };
  if (!hero) {
    const m = await import('./hero-frog.js');
    hero = await m.build(ctx);
    own = true;
  }
  const controls = mods.characters?.controls || null;
  if (!own && controls) controls.setMode?.('frog');
  hero.setActive?.(true);
  world.actor = hero;
  const lead = new THREE.Vector3(), goalLead = new THREE.Vector3();
  const camY = { v: hero.pos.y };
  let follow = true;
  let steer = null;
  const queue = [];
  const events = [];
  world.on((type, data) => {
    if (['step', 'hop', 'swim', 'splash', 'dive', 'tongue', 'croak', 'gulp', 'paddle', 'interact', 'hero', 'grab'].includes(type) && (data?.kind === 'frog' || type === 'grab')) {
      events.push([type, Math.round(world.time * 100) / 100, data?.hop ?? data?.surface ?? data?.phase ?? data?.action ?? data?.id ?? data?.on ?? '']);
    }
  });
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
        const air = hero.mover?.air;
        const standY = watch ? watch.y : air ? camY.v : hero.pos.y;
        camY.v += (standY - camY.v) * (1 - Math.exp(-dt * 3.5));
        rig.goal.target.set(p.x + lead.x, camY.v + hero.size.focus, p.z + lead.z);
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
    if (!target.selfGesture) hero.setAction(hero.actions[target.gesture] ? target.gesture : 'interact', { target: target.id });
    target.onInteract?.(hero, world);
    world.emit('interact', { kind: hero.kind, who: 'frog', id: target.id });
  }
  function pick() {
    const p = hero.pick?.();
    if (p === false) return null;
    if (p) return p;
    return world.nearestInteractable(hero.pos, 0.9 + hero.size.radius * 2);
  }
  const frog = {
    hero,
    own,
    events,
    at(x, z, yawDeg) {
      if (!own && controls?.teleport) controls.teleport(x, z, 'frog', yawDeg === undefined ? undefined : yawDeg * DEG);
      else hero.place(x, z, yawDeg === undefined ? hero.facing : yawDeg * DEG);
      camY.v = hero.pos.y;
      rig.goal.target.set(x, hero.pos.y + hero.size.focus, z);
      rig.cut();
      return [+hero.pos.x.toFixed(2), +hero.pos.y.toFixed(2), +hero.pos.z.toFixed(2)];
    },
    /** hold a world direction for t seconds (Shift with run) */
    go(dx, dz, t = 1, run = false) {
      if (!own && controls?.debugWalk) return controls.debugWalk(dx, dz, t, run);
      steer = { dx, dz, t, run: !!run };
      return true;
    },
    key(name, down = true) {
      if (!own && controls?.key) return controls.key(name, down);
      queue.push([name, down]);
      return true;
    },
    cam(o = {}) {
      if (o.follow !== undefined) follow = !!o.follow;
      if (o.ppu !== undefined) rig.goal.ppu = o.ppu;
      if (o.az !== undefined) rig.goal.azimuth = o.az;
      if (o.x !== undefined) rig.goal.target.set(o.x, o.y ?? rig.goal.target.y, o.z);
      else rig.goal.target.set(hero.pos.x + (o.dx || 0), hero.pos.y + hero.size.focus + (o.dy || 0), hero.pos.z + (o.dz || 0));
      rig.cut();
      return true;
    },
    pose(name, phase = 0, opts) {
      return hero.pose(name, phase, opts);
    },
    release() {
      return hero.release();
    },
    /** a test tongue target (a pale bead on a stalk is not drawn: it is only a point) */
    target(x, y, z, id = 'test') {
      return world.addTongueTarget({ id, pos: new THREE.Vector3(x, y, z), r: 0.25, onGrab: (h) => world.emit('grab', { id, by: h.kind }) });
    },
    state() {
      const f = hero.frog?.state;
      return {
        x: +hero.pos.x.toFixed(2), y: +hero.pos.y.toFixed(2), z: +hero.pos.z.toFixed(2), facing: Math.round((hero.facing / DEG) * 10) / 10,
        mode: f?.mode, hop: f?.hop?.kind ?? null, phase: f?.hop?.phase ?? null, air: !!hero.mover.air, dive: f?.dive.on, depth: f ? +f.dive.depth.toFixed(2) : 0,
        tongue: f?.tongue.on, action: hero.action, speed: +hero.mover.speed.toFixed(2),
      };
    },
  };
  window.__frog = frog;
  return frog;
}
