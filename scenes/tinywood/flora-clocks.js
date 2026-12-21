import * as THREE from 'three';
import { U } from '../../engine/material.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { Rng, clamp } from '../../engine/noise.js';
import { dandelionClock, flyingSeed } from './flora-plants.js';
import { compose } from './flora-place.js';

// The five dandelion clocks (DESIGN section 7, L.DANDELIONS): a stem 4 to 5 m with a head about 1.6 m across of 150
// parachute seeds. blow(id, hero) swaps the head for its bald receptacle and lets every seed go: they lift off in a
// burst (the side away from the blower first), turn upright under their parachutes and drift up and away on the
// wind, then fade. The head stays bald until reset(). setBlown(id, on) (or blow(id, hero, { quiet: true })) makes a
// head bald (or full) at once with nothing flying, for restoring a saved story. seedBurst(x, y, z, n) flies loose seeds from anywhere (the
// finale's blizzard, a glide). Seeds are real instanced geometry, lit like the heads.

const TAU = Math.PI * 2;
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _e = new THREE.Euler();

/**
 * Build the clocks. o: { scene, world, L, H (ground height), M: { stem, head, seed } materials, sway: { wind,
 * windHeight } (the materials' sway, to place flying seeds exactly where the swaying head is drawn), fx (Particles) }.
 * Returns the clocks' API (see flora.js and docs/tinywood/flora.md).
 */
export function buildClocks({ scene, world, L, H, M, sway, fx, perched = {} }) {
  const model = dandelionClock(4111, { H: 4.5, R: 0.95, N: 150, leaves: true });
  const geo = {
    stem: model.stem.build(),
    leaves: model.rosette.build(),
    head: model.head.build(),
    bald: model.bald.build(),
  };
  const seedGeo = flyingSeed(model.R).build();
  const rng = new Rng(4127);
  const clocks = L.DANDELIONS.map((D0, i) => {
    // the foot: on the moss the lowest ground under it; on the stump its top; on the pine cone and the pebble the
    // plan's perch height (their owners make the cone's top and the pebble meet it), or what they report
    const p0 = perched[D0.id];
    const D = p0 && typeof p0 === 'object' ? { ...D0, x: p0.x ?? D0.x, z: p0.z ?? D0.z } : D0;
    const p = p0 && typeof p0 === 'object' ? p0.y : p0;
    let y;
    if (D.on === 'moss') {
      y = Math.min(H(D.x, D.z), H(D.x + 0.3, D.z), H(D.x - 0.3, D.z), H(D.x, D.z + 0.3), H(D.x, D.z - 0.3)) - 0.06;
    } else if (D.on === 'stump') y = (L.STUMP?.top ?? D.y) - 0.04;
    else y = (p ?? D.y) - 0.06;
    // (polish 1, the critic's M1: the clocks are the story's objects, so they are the clod's landmarks: 1.5 to 1.75x
    // taller, their white heads standing clear over the grass on the skyline; the stump's and the pine cone's already
    // stand on something tall. The foot stays where it was: the story's interactables and reach are at the foot)
    const s = ([1.0, 1.04, 0.92, 0.88, 0.98][i] ?? 1) * (D.on === 'stump' || D.on === 'pinecone' ? 1.5 : 1.75);
    const ry = rng.float(0, TAU);
    const item = { x: D.x, y, z: D.z, ry, s };
    // the head's centre in the world (at rest)
    const hc = model.headC.clone().multiplyScalar(s).applyAxisAngle(_up, ry);
    return {
      id: D.id, on: D.on, x: D.x, y, z: D.z, ry, s, item,
      head: { x: D.x + hc.x, y: y + hc.y, z: D.z + hc.z },
      top: y + hc.y + model.R * 0.85 * s,
      r: model.R * 0.85 * s,
      leaves: D.on === 'moss' || D.on === 'stump',
      blown: false,
      flight: null,
    };
  });

  const mk = (g, mat, list, name, castShadow = true) => {
    const mesh = new THREE.InstancedMesh(g, mat, Math.max(1, list.length));
    mesh.name = `flora:clocks:${name}`;
    list.forEach((c, i) => mesh.setMatrixAt(i, compose(c.item)));
    mesh.count = list.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.frustumCulled = false;
    if (castShadow) mesh.layers.enable(LAYER_SHADOW);
    scene.add(mesh);
    return mesh;
  };
  const stems = mk(geo.stem, M.stem, clocks, 'stem');
  const withLeaves = clocks.filter((c) => c.leaves);
  const leaves = mk(geo.leaves, M.stem, withLeaves, 'leaves', false);
  const heads = mk(geo.head, M.head, clocks, 'head');
  const balds = mk(geo.bald, M.head, clocks, 'bald');
  // (final round, Dec 7, CRITIC-final cozy leftover 3) the five clocks stood at the beacon sites (the green, the watch
  // top, the Shroud ...): white puffballs over a dark elven beacon. They are not drawn any more. Their places, the API
  // and the flying seeds (the finale's seedBurst) stay, so nothing that reads them changes.
  for (const m of [stems, leaves, heads, balds]) m.visible = false;
  // the bald heads start hidden
  const setInst = (mesh, i, c, k) => {
    mesh.setMatrixAt(i, compose(c.item, k, k, k));
    mesh.instanceMatrix.needsUpdate = true;
  };
  clocks.forEach((c, i) => setInst(balds, i, c, 0));
  for (const c of clocks) world.addCollider?.({ x: c.x, z: c.z, r: 0.24, kind: 'clock' });

  // ---- the flying seeds ----
  const N = model.seeds.length;
  const CAP = N * clocks.length + 480;
  const flyMesh = new THREE.InstancedMesh(seedGeo, M.seed, CAP);
  flyMesh.name = 'flora:clocks:seeds';
  flyMesh.count = 0;
  flyMesh.frustumCulled = false;
  flyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flyMesh.layers.enable(LAYER_SHADOW);
  scene.add(flyMesh);
  const fly = []; // live seeds: { x, y, z, vx, vy, vz, q (Quaternion), t, delay, life, s, ph, lift, src }
  const free = [];

  /** the sway offset the materials give a point h metres over a foot at (rx, rz), now (the shader's formula) */
  function swayAt(rx, rz, h, out) {
    const w = U.uWind.value, t = U.uTime.value;
    const hh = clamp(h / sway.windHeight, 0, 1.5);
    const ph = rx * 0.37 + rz * 0.61;
    const gust = 0.55 + 0.45 * Math.sin(t * 0.63 + ph * 0.11) * Math.sin(t * 0.27 + ph * 0.047 + 1.3);
    const wave = Math.sin(t * 1.9 + ph) * 0.55 + Math.sin(t * 3.3 + ph * 1.7) * 0.25;
    const bend = (M.head.uniforms.uWindAmt?.value ?? sway.wind) * hh * hh * w.z * (gust + wave * 0.4);
    const l = Math.hypot(w.x, w.y) || 1;
    out.set((w.x / l) * bend, -Math.abs(bend) * 0.2 * hh, (w.y / l) * bend);
    return out;
  }

  const windNow = () => world.wind || null;
  /** the air's velocity at height y: the wind's drift and a gentle rise (seeds ride the warm air up) */
  function air(y, out, ph, t) {
    const w = U.uWind.value;
    const l = Math.hypot(w.x, w.y) || 1;
    const ww = windNow();
    const str = ww?.strength ? ww.strength(y) : w.z;
    const sp = 1.3 + 2.6 * clamp(str, 0, 1.6);
    // each seed rides its own eddy: a slow swirl round the drift, and warm air lifting them (more at first)
    out.set((w.x / l) * sp + Math.sin(t * 0.7 + ph) * 0.8, 0.75 + 0.35 * Math.sin(t * 0.9 + ph * 1.7), (w.y / l) * sp + Math.cos(t * 0.6 + ph * 1.3) * 0.8);
    return out;
  }

  const fluffCol = [[0.82, 0.8, 0.74], [0.68, 0.67, 0.64], [0.9, 0.88, 0.82]];
  function fluff(x, y, z, n, spread) {
    if (!fx) return;
    for (let i = 0; i < n; i++) {
      const a = rng.float(0, TAU), b = rng.float(-0.6, 0.9);
      fx.emit({ x: x + Math.cos(a) * spread, y: y + b * spread, z: z + Math.sin(a) * spread, vx: Math.cos(a) * rng.float(0.3, 1.2), vy: rng.float(0.2, 1.0), vz: Math.sin(a) * rng.float(0.3, 1.2), life: rng.float(0.6, 1.4), size: 1, color: fluffCol[i % 3], gravity: -0.2, drag: 1.4, shape: i % 4 === 0 ? 2 : 0 });
    }
  }

  function spawn(x, y, z, dir, scale, delay, vel, src) {
    if (fly.length >= CAP) return null;
    const f = free.pop() || { q: new THREE.Quaternion() };
    f.x = x; f.y = y; f.z = z;
    f.vx = vel.x; f.vy = vel.y; f.vz = vel.z;
    f.q.setFromUnitVectors(_up, dir);
    f.t = 0;
    f.delay = delay;
    f.life = rng.float(7.5, 11.5);
    f.s = scale;
    f.ph = rng.float(0, TAU);
    f.spin = rng.float(-1.2, 1.2);
    f.src = src;
    fly.push(f);
    return f;
  }

  const _w = new THREE.Vector3();
  const _a = new THREE.Vector3();
  const _blow = new THREE.Vector3();
  const _vel = new THREE.Vector3();
  const _d = new THREE.Vector3();

  const clockOf = (id) => (typeof id === 'number' ? clocks[id] : clocks.find((k) => k.id === id));
  /**
   * a head bald (on) or full again (off) at once: no seeds fly, no 'flora' event (a story restoring a saved state).
   * Seeds already in the air from an earlier blow keep drifting off. Returns false for an unknown id.
   */
  function setBlown(id, on = true) {
    const c = clockOf(id);
    if (!c) return false;
    const i = clocks.indexOf(c);
    c.blown = !!on;
    setInst(heads, i, c, on ? 0 : 1);
    setInst(balds, i, c, on ? 1 : 0);
    if (!on && c.flight) {
      c.flight.resolve(true);
      c.flight = null;
    }
    return true;
  }

  /**
   * blow the clock `id` (or its index): the seeds go, the head stays bald; resolves when the puff is done.
   * o.quiet: bald at once with nothing flying (setBlown)
   */
  function blow(id, hero = null, o = {}) {
    const c = clockOf(id);
    if (!c) return Promise.resolve(false);
    if (o.quiet) {
      if (!c.blown) setBlown(id, true);
      return c.flight?.promise ?? Promise.resolve(true);
    }
    if (c.blown) return c.flight?.promise ?? Promise.resolve(true);
    const i = clocks.indexOf(c);
    c.blown = true;
    setInst(heads, i, c, 0);
    setInst(balds, i, c, 1);
    // the breath: from the hero to the head (else down the wind), a little upwards
    const hp = hero?.pos || hero?.position || hero;
    if (hp && Number.isFinite(hp.x)) _blow.set(c.head.x - hp.x, 0, c.head.z - hp.z);
    else _blow.set(U.uWind.value.x, 0, U.uWind.value.y);
    if (_blow.lengthSq() < 1e-6) _blow.set(1, 0, 0);
    _blow.normalize();
    swayAt(c.x, c.z, c.head.y - c.y, _w);
    const flight = { n: 0, done: 0, resolve: null, promise: null };
    flight.promise = new Promise((res) => (flight.resolve = res));
    c.flight = flight;
    for (const sd of model.seeds) {
      _d.copy(sd.d).applyAxisAngle(_up, c.ry);
      _a.copy(sd.c).multiplyScalar(c.s).applyAxisAngle(_up, c.ry);
      const x = c.x + _a.x + _w.x, y = c.y + _a.y + _w.y, z = c.z + _a.z + _w.z;
      // the far side from the breath lets go first
      const facing = _d.x * _blow.x + _d.z * _blow.z;
      const delay = clamp(0.45 * (1 - facing) * 0.5 + rng.float(0, 0.18), 0, 0.6);
      const out = rng.float(1.2, 3.0), push = rng.float(1.6, 3.4) * (0.55 + 0.45 * clamp(facing + 0.6, 0, 1.4));
      _vel.set(_d.x * out + _blow.x * push, _d.y * out * 0.7 + rng.float(0.8, 1.8), _d.z * out + _blow.z * push);
      const f = spawn(x, y, z, _d, c.s, delay, _vel, flight);
      if (f) flight.n++;
    }
    fluff(c.head.x + _w.x, c.head.y, c.head.z + _w.z, 26, c.r * 0.7);
    world.emit?.('flora', { what: 'blow', id: c.id, x: c.head.x, y: c.head.y, z: c.head.z, hero: hero?.kind ?? null, source: 'flora' });
    if (!flight.n) flight.resolve(true);
    return flight.promise;
  }

  /** loose seeds from anywhere (the finale's blizzard, a glide): n seeds round (x, y, z) within r, drifting off */
  function seedBurst(x, y, z, n = 20, { r = 1.2, up = 1, scale = 0.9 } = {}) {
    const flight = { n: 0, done: 0, resolve: null, promise: null };
    flight.promise = new Promise((res) => (flight.resolve = res));
    for (let i = 0; i < n; i++) {
      const a = rng.float(0, TAU), d = Math.sqrt(rng.next()) * r;
      _d.set(rng.float(-0.4, 0.4), 1, rng.float(-0.4, 0.4)).normalize();
      _vel.set(Math.cos(a) * rng.float(0.2, 0.8), rng.float(0.4, 1.2) * up, Math.sin(a) * rng.float(0.2, 0.8));
      const f = spawn(x + Math.cos(a) * d, y + rng.float(-0.3, 0.3), z + Math.sin(a) * d, _d, scale * rng.float(0.85, 1.1), rng.float(0, 0.8), _vel, flight);
      if (f) flight.n++;
    }
    if (!flight.n) flight.resolve(true);
    return flight.promise;
  }

  /** every head back, every seed in the air gone */
  function reset() {
    clocks.forEach((c, i) => {
      c.blown = false;
      setInst(heads, i, c, 1);
      setInst(balds, i, c, 0);
      if (c.flight) c.flight.resolve(true);
      c.flight = null;
    });
    for (const f of fly) {
      if (f.src && ++f.src.done >= f.src.n) f.src.resolve(true);
      free.push(f);
    }
    fly.length = 0;
    flyMesh.count = 0;
    flyMesh.instanceMatrix.needsUpdate = true;
  }

  const isBlown = (id) => !!clockOf(id)?.blown;

  /** per frame: fly the seeds */
  function update(dt) {
    if (!fly.length) {
      if (flyMesh.count) { flyMesh.count = 0; flyMesh.instanceMatrix.needsUpdate = true; }
      return;
    }
    dt = Math.min(dt, 0.05);
    let n = 0;
    for (let k = 0; k < fly.length; k++) {
      const f = fly[k];
      f.t += dt;
      if (f.t > f.delay) {
        const ft = f.t - f.delay;
        air(f.y, _a, f.ph, ft + f.ph);
        // first the burst's own push, then the air takes them
        const kAir = Math.min(1, dt * (0.35 + Math.min(1.0, ft * 0.35)));
        f.vx += (_a.x - f.vx) * kAir;
        f.vy += (_a.y - f.vy) * kAir;
        f.vz += (_a.z - f.vz) * kAir;
        f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
        // they turn upright under the parachute, rocking a little, spinning slowly
        _e.set(Math.sin(ft * 2.1 + f.ph) * 0.22, f.spin * ft, Math.cos(ft * 1.7 + f.ph) * 0.22, 'YXZ');
        _q2.setFromEuler(_e);
        f.q.slerp(_q2, Math.min(1, dt * 1.6));
      }
      const age = f.t - f.delay;
      if (age > f.life) {
        if (f.src && ++f.src.done >= f.src.n) f.src.resolve(true);
        free.push(f);
        fly[k] = fly[fly.length - 1];
        fly.pop();
        k--;
        continue;
      }
      const fade = age > f.life - 1.1 ? Math.max(0, (f.life - age) / 1.1) : 1;
      // once free they grow to a stylised size (like the heads), so a seed in the air reads at play zoom
      const sc = f.s * fade * (1 + 0.45 * Math.min(1, Math.max(0, age) / 1.2));
      _s.set(sc, sc, sc);
      _v.set(f.x, f.y, f.z);
      _m.compose(_v, f.q, _s);
      flyMesh.setMatrixAt(n++, _m);
    }
    flyMesh.count = n;
    flyMesh.instanceMatrix.needsUpdate = true;
  }

  const meshes = [stems, leaves, heads, balds, flyMesh];
  const pub = clocks.map((c) => ({ id: c.id, on: c.on, x: c.x, y: c.y, z: c.z, head: c.head, top: c.top, r: c.r, get blown() { return c.blown; } }));
  return { clocks: pub, list: clocks, blow, setBlown, isBlown, reset, seedBurst, update, meshes, seedCount: N, flying: () => fly.length };
}
