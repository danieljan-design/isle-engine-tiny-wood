import * as THREE from 'three';
import { makeMaterial, makeVaryingMaterial, U, flickerSeed, flickerAt } from '../../engine/material.js';
import { defineRamp, hasRamp } from '../../engine/palette.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { Particles } from '../../engine/particles.js';
import { Rng, smoothstep } from '../../engine/noise.js';
import { lin } from './props-mat.js';
import { A } from './props-shapes.js';
import { vary, merge } from '../../engine/geo.js';
import { hallMats, addSilverPost, addLanternCap, teardropGeo, addBrazier, HALL } from './hall-dress.js';
import { SILVER } from './hall-plan.js';

/**
 * (dress2, Dec 7) what makes an unlit beacon read on dark moss at night as a thing to light: a pale carved stone
 * plinth under the stand (a slab and a ring of kerbs, below the legs' feet, so the bowl and the flame keep their
 * height) and a bright silver rim round the black bowl. Into builder b at P (the brazier's own frame), size s.
 * Used by the five clock beacons here and by Mossrock's (mossrock.js).
 */
export function beaconMarks(b, HM, P, s = 1) {
  const TAU = Math.PI * 2;
  b.add(vary(new THREE.CylinderGeometry(0.62 * s, 0.7 * s, 0.16 * s, 8).translate(0, -0.03 * s, 0), 0.22, 0), HM.pale, P);
  b.add(vary(new THREE.CylinderGeometry(0.42 * s, 0.5 * s, 0.07 * s, 8).translate(0, 0.08 * s, 0), 0.3, 0), HM.pale, P);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    b.add(vary(new THREE.BoxGeometry(0.26 * s, 0.14 * s, 0.14 * s).rotateY(-a).translate(Math.cos(a) * 0.8 * s, 0.0, Math.sin(a) * 0.8 * s), 0.12 + 0.08 * Math.sin(i * 2.1), 0), HM.pale, P);
  }
  // the bowl's rim (addBrazier's bowl tops out at 1.33 s, radius 0.45 s): a bright silver band, and a thinner one under the coals
  b.add(vary(new THREE.TorusGeometry(0.44 * s, 0.035 * s, 4, 14).rotateX(Math.PI / 2).translate(0, 1.33 * s, 0), 0.35, 1), HM.silver, P);
  b.add(vary(new THREE.TorusGeometry(0.39 * s, 0.022 * s, 4, 12).rotateX(Math.PI / 2).translate(0, 1.17 * s, 0), 0.25, 1), HM.silver, P);
}

// (fixer D, Dec 7: CRITIC-final 13) the silver fire. The beacon flame was one smooth teardrop under a flat emissive
// that burnt it to a white blob. Now it is tongues of faceted cones: six blue-grey outer ones leaning out, three pale
// silver ones inside whose feet are the hot core (ramp2), and one small white core. The vertex colour steps each tongue
// from light at its foot to dark at its tip, so the ramp's dither draws stepped bands. The emissive is low and the lamps
// do not light it (lampK 0), so the tones show; its glow is 0.55 (was 1.13). One mesh, one material, as before.
function flameTongue(r, h, x, z, lean, a, light, fall, blend, blendFall) {
  const g = new THREE.ConeGeometry(r, h, 4, 2).translate(0, h / 2, 0).rotateY(a);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h;
    p.setX(i, p.getX(i) + x + Math.cos(a) * lean * t * t);
    p.setZ(i, p.getZ(i) + z + Math.sin(a) * lean * t * t);
  }
  const n = g.toNonIndexed();
  n.computeVertexNormals();
  const np = n.attributes.position, c = new Float32Array(np.count * 3);
  for (let i = 0; i < np.count; i++) {
    const t = Math.min(1, Math.max(0, np.getY(i) / h));
    c[i * 3] = 0.5 + light + fall * (0.5 - t);
    c[i * 3 + 1] = Math.min(1, Math.max(0, blend - blendFall * t));
  }
  n.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return n;
}
/** the silver fire's shape, its foot at y 0 (about 0.8 m tall at s 1, as the old teardrop) */
export function silverFlameGeo(s = 1) {
  const parts = [];
  for (const [a, h, r] of [[0, 0.82, 0.17], [2.1, 0.64, 0.15], [4.2, 0.7, 0.16], [1.0, 0.52, 0.14], [3.2, 0.58, 0.14], [5.3, 0.48, 0.13]]) {
    parts.push(flameTongue(r * s, h * s, Math.cos(a) * 0.12 * s, Math.sin(a) * 0.12 * s, 0.08 * s, a, -0.12, 0.3, 0, 0));
  }
  for (const [a, h, r] of [[0.5, 0.62, 0.12], [2.6, 0.5, 0.11], [4.7, 0.55, 0.11]]) {
    parts.push(flameTongue(r * s, h * s, Math.cos(a) * 0.05 * s, Math.sin(a) * 0.05 * s, 0.04 * s, a + 0.4, 0.08, 0.3, 1.2, 2.4));
  }
  parts.push(flameTongue(0.08 * s, 0.38 * s, 0, 0, 0, 0.7, 0.3, 0, 1, 0));
  return merge(parts, true);
}
/** the silver fire's material (shared: one per page) */
export function silverFlameMat() {
  if (!hasRamp('tlight.fire')) {
    defineRamp('tlight.fire', ['#46525f', '#5f6e7e', '#8293a4', '#a9b8c6', '#ced8e1', '#eef2f5']);
    defineRamp('tlight.core', ['#dfeefa', '#eef7fd', '#f8fcff', '#ffffff']);
  }
  return makeVaryingMaterial({ ramp: 'tlight.fire', ramp2: 'tlight.core', grain: 0.1, mottle: 0, speckle: 0, ditherW: 0.2, sunK: 0.1, skyK: 0.1, lift: 0.35, outline: 0, snow: 0, wet: 0, shadowRecv: 0, lampK: 0, flat: true, emissive: [0.24, 0.26, 0.3], emissiveDay: 0.5, emissiveNight: 0.6, glow: 0.55, emissiveFlicker: { kind: 'brazier', amt: 0.3 } });
}

// (the dark rework, Dec 5; docs/tinywood/hall.md) Lanternhall's silver lanterns: a teardrop of glass with a cold
// silver light in it, hung on a silk thread from a carved pale post that bows over like a fern's tip, a little silver
// cap on it. A cool blue-white night light with a slow pulse (each its own phase: the glass's emissive and its light
// breathe together, engine 'breath' flicker). They were glow-worm lanterns on twig posts (green-gold, '#d8e486',
// emissive [0.66, 0.86, 0.22]); the list, the ids and the api are the same.
//
// The five beside the dandelion clocks are now the BEACONS: an iron bowl of coals on a carved stand (hall-dress.js
// addBrazier). A beacon is out until it is lit (set('clock.<id>', true)): then a silver-white flame stands in the
// bowl and throws a strong pool. 'auto' and false both mean out. Each is a flame in world.flames (it lights arrows
// when lit) and a 'beacon' target in world.targets (a lit arrow lights it). set() raises world 'beacon' { id, clock,
// on } when a beacon changes.
//
// States: 'auto' (lit at dusk, out at dawn: the engine's night lights; the default), true (lit at any hour: a faint
// glow ring by day, the full light at night), false (out). The lamplighter can drive them by id; the five beside the
// dandelion clocks start out (false) and carry `clock: id`: the story lights each when its clock is blown.
//
//   lanterns.list                  [{ id, x, y, z, bead: [x, y, z], hook: [x, y, z], clock, area, state, lit, lamp }]
//   lanterns.set(id, on)           true | false | 'auto'; lighting an unlit one throws a little flare of sparks
//   lanterns.all(on)               every lantern (true | false | 'auto'); all('auto') gives the clock lanterns back to
//                                  the night too, so the story re-darkens unblown ones itself
//   lanterns.get(id)

const BEAD_R = 0.13;
const TIP = BEAD_R * 1.9; // the teardrop's point over its belly
const LAMP = { radius: 3.7, color: SILVER.hex, intensity: 3.0, flickerAmt: 0.28 };
// (final round, Dec 7, finding 8) the beacons' lamp fill has its own tone, 'beacon' (LAMP_FILL.kinds.beacon in
// sky-keys.js), so a lit one lays a wide silver pool the whole-land view can see. fillOff is the share an unlit one keeps:
// 0.039 of the beacon tone is the 0.25 of the old silver tone, so the unlit wood is exactly as dark as before.
const BEACON = { radius: 8.5, color: SILVER.flameHex, intensity: 5.2, flickerAmt: 0.3, fillOff: 0.039, tone: 'beacon' };
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _fm = new THREE.Matrix4(), _fs = new THREE.Vector3(); // (fixer D) the flicker's scratch

export class Lanterns {
  constructor(ctx, M, kit, silk) {
    this.ctx = ctx;
    this.M = M;
    this.kit = kit;
    this.silk = silk;
    this.list = [];
    this.byId = new Map();
    this.dirty = true;
    this.now = 0;
    this.rng = new Rng(5351);
    this.HM = hallMats();
    this.beacons = [];
    const glass = { ramp: 'thall.glass', grain: 0.1, mottle: 0.2, mottleScale: 9, sunK: 0.72, skyK: 0.36, wrap: 0.1, outline: 0.5, speckle: 0.2, snow: 0, wet: 0 };
    const flick = { kind: 'breath', amt: LAMP.flickerAmt };
    this.mats = {
      dark: makeMaterial({ ...glass, lift: -0.02 }),
      night: makeMaterial({ ...glass, lift: 0.06, emissive: [0.62, 0.8, 1.0], emissiveDay: 0.0, emissiveNight: 1, glow: 1.0, emissiveFlicker: flick }),
      lit: makeMaterial({ ...glass, lift: 0.1, emissive: [0.62, 0.8, 1.0], emissiveDay: 0.4, emissiveNight: 1, glow: 1.0, emissiveFlicker: flick }),
      // a beacon's flame: silver-white, brighter than any lantern
      // (fixer D) the silver fire (silverFlameMat above; fixer B had pulled the old white teardrop's glow 1.7 to 1.13)
      flame: silverFlameMat(),
    };
    this.flare = new Particles({ capacity: 160, lit: 0, name: 'tprops:lanterns:flare' });
    ctx.scene.add(this.flare.points);
    this.C = { spark: lin('#eaf6ff'), spark2: lin('#8fc0ea') };
  }

  /**
   * a lantern hung on something else (the buildings' door lanterns, adopted at build): no post, no thread, no hat;
   * o: { id, bead: [x, y, z], light: [x, y, z] (where its light sits), stand: { x, y, z } (where someone stands to
   * reach it), radius, intensity, color, scale, area, state }
   */
  adopt(o) {
    const { engine } = this.ctx;
    const st = o.stand || { x: o.bead[0], y: o.bead[1] - 1.6, z: o.bead[2] };
    const lan = {
      id: o.id || `lantern.${this.list.length}`, x: st.x, y: st.y, z: st.z, ry: 0, bead: o.bead.slice(), hook: o.bead.slice(), clock: null,
      area: o.area || 'door', state: o.state ?? 'auto', lamp: null, index: this.list.length, litAt: -1e9, scale: o.scale ?? 0.8, adopted: true,
    };
    const lp = o.light || o.bead;
    lan.lamp = engine.addLight({ pos: lp, radius: o.radius ?? LAMP.radius, color: o.color ?? LAMP.color, intensity: o.intensity ?? LAMP.intensity, flicker: 'breath', flickerAmt: LAMP.flickerAmt * 0.6, seed: flickerSeed(lp[0], lp[2]) });
    Object.defineProperty(lan, 'lit', { get: () => lan.state !== false });
    this.list.push(lan);
    this.byId.set(lan.id, lan);
    return lan;
  }

  /** a lantern at (x, z) (y: the ground, or what it stands on); o: { id, y, ry, h, state, clock, area, light } */
  add(o) {
    const { engine } = this.ctx;
    const kit = this.kit;
    let [x, z] = [o.x, o.z];
    const y = o.y ?? kit.H(x, z);
    const ry = o.ry ?? this.rng.float(0, Math.PI * 2);
    const h = o.h ?? 1.8;
    const b = kit.b(x, z);
    const P = A(null, x, y, z, ry);
    const hk = addSilverPost(b, this.HM, P, h, 300 + this.list.length);
    const c = Math.cos(ry), s = Math.sin(ry);
    const hook = [x + hk.x * c + hk.z * s, y + hk.y, z - hk.x * s + hk.z * c];
    const drop = 0.24;
    const bead = [hook[0], hook[1] - drop - TIP, hook[2]];
    // the thread and the little silver cap on the teardrop's point
    this.silk.seg(hook, [bead[0], bead[1] + TIP + 0.06, bead[2]], { k: 0.9 });
    addLanternCap(b, this.HM, A(null, bead[0], bead[1] + TIP - 0.05, bead[2], ry), BEAD_R);
    kit.collide({ x, z, r: 0.12 });
    kit.pool({ x, z, rx: 0.22, rz: 0.22, strength: 0.6 });
    const lan = {
      id: o.id || `lantern.${this.list.length}`, x, y, z, ry, bead, hook, clock: o.clock || null, area: o.area || null,
      state: o.state ?? 'auto', lamp: null, index: this.list.length, litAt: -1e9,
    };
    if (o.light !== false) {
      const l = engine.addLight({ pos: bead, radius: LAMP.radius, color: LAMP.color, intensity: LAMP.intensity, flicker: 'breath', flickerAmt: LAMP.flickerAmt, seed: flickerSeed(bead[0], bead[2]) });
      lan.lamp = l;
    }
    Object.defineProperty(lan, 'lit', { get: () => lan.state !== false });
    this.list.push(lan);
    this.byId.set(lan.id, lan);
    return lan;
  }

  /**
   * (the gloom, Nov 30) a lantern hung on a long silk thread from something overhead (a cliff's lip, a log's mouth): no
   * post; o: { id, hook: [x, y, z], drop (metres of thread), area, state, stand: { x, y, z } }
   */
  hang(o) {
    const { engine } = this.ctx;
    const kit = this.kit;
    const hook = o.hook.slice();
    const ry = o.ry ?? this.rng.float(0, Math.PI * 2);
    const sc = o.scale ?? 1;
    const bead = [hook[0], hook[1] - o.drop - TIP * sc, hook[2]];
    this.silk.seg(hook, [bead[0], bead[1] + TIP * sc + 0.06, bead[2]], { k: 0.9 });
    addLanternCap(kit.b(bead[0], bead[2]), this.HM, A(null, bead[0], bead[1] + (TIP - 0.05) * sc, bead[2], ry), BEAD_R * sc);
    const st = o.stand || { x: bead[0], y: kit.H(bead[0], bead[2]), z: bead[2] };
    const lan = {
      id: o.id || `lantern.${this.list.length}`, x: st.x, y: st.y, z: st.z, ry, bead, hook, clock: null, area: o.area || 'hang',
      state: o.state ?? 'auto', lamp: null, index: this.list.length, litAt: -1e9, scale: o.scale ?? 1,
    };
    lan.lamp = engine.addLight({ pos: bead, radius: o.radius ?? LAMP.radius, color: LAMP.color, intensity: LAMP.intensity, flicker: 'breath', flickerAmt: LAMP.flickerAmt, seed: flickerSeed(bead[0], bead[2]) });
    Object.defineProperty(lan, 'lit', { get: () => lan.state !== false });
    this.list.push(lan);
    this.byId.set(lan.id, lan);
    return lan;
  }

  /**
   * a beacon brazier at (x, z) (the story's five; they were the dandelion clocks' lanterns): an iron bowl on a carved
   * stand, out until lit. o: { id, x, z, y, clock, area, s (size) }
   */
  addBeacon(o) {
    const { engine, world } = this.ctx;
    const kit = this.kit;
    const [x, z] = [o.x, o.z];
    const y = o.y ?? kit.H(x, z);
    const s = o.s ?? 1;
    const f = addBrazier(kit.b(x, z), this.HM, A(null, x, y - 0.04, z, o.ry ?? 0), s);
    beaconMarks(kit.b(x, z), this.HM, A(null, x, y - 0.04, z, o.ry ?? 0), s); // (dress2: the pale plinth, the silver rim)
    const bead = [x + f[0], y + f[1] + 0.02, z + f[2]];
    kit.collide({ x, z, r: 0.34 * s });
    kit.pool({ x, z, rx: 0.5 * s, rz: 0.5 * s, strength: 0.7 });
    const lan = {
      id: o.id || `beacon.${this.list.length}`, x, y, z, ry: 0, bead, hook: bead.slice(), clock: o.clock || null, area: o.area || 'clock',
      state: false, lamp: null, index: this.list.length, litAt: -1e9, beacon: true, scale: s,
    };
    lan.lamp = engine.addLight({ pos: [bead[0], bead[1] + 0.35, bead[2]], radius: BEACON.radius, color: BEACON.color, intensity: BEACON.intensity, flicker: 'brazier', flickerAmt: BEACON.flickerAmt, seed: flickerSeed(bead[0], bead[2]), on: false });
    lan.lamp.fillOff = BEACON.fillOff; // (look fixer 2) out, it keeps a faint cold ring in the lamp fill (sky-warm.js)
    lan.lamp.tone = BEACON.tone; // (final round) its own share of the fill, a wide silver pool when lit
    Object.defineProperty(lan, 'lit', { get: () => lan.state === true });
    // the fight's registries: a lit beacon lights arrows; a lit arrow lights a beacon
    lan.flame = world.flames?.add({ x: bead[0], y: bead[1] + 0.2, z: bead[2], lit: () => lan.state === true }) || null;
    lan.target = world.targets?.add({
      id: lan.id, kind: 'beacon', x: bead[0], y: bead[1] + 0.1, z: bead[2], r: 0.5 * s,
      onHit: (arrow) => {
        if (arrow?.lit && lan.state !== true) this.set(lan, true, 'arrow');
      },
    }) || null;
    this.list.push(lan);
    this.byId.set(lan.id, lan);
    this.beacons.push(lan);
    return lan;
  }

  build(scene) {
    const n = Math.max(1, this.list.length);
    const geo = teardropGeo(BEAD_R);
    this.meshes = ['dark', 'night', 'lit'].map((k) => {
      const m = new THREE.InstancedMesh(geo, this.mats[k], n);
      m.name = `tprops:lanterns:${k}`;
      m.layers.enable(LAYER_SHADOW);
      scene.add(m);
      return m;
    });
    this.mtx = this.list.map((l) => new THREE.Matrix4().makeTranslation(l.bead[0], l.bead[1], l.bead[2]).scale(new THREE.Vector3(l.scale ?? 1, l.scale ?? 1, l.scale ?? 1)));
    // the beacons' flames: one instanced mesh, a flame shown only while its beacon burns
    this.flames = new THREE.InstancedMesh(silverFlameGeo(1), this.mats.flame, Math.max(1, this.beacons.length));
    this.flames.name = 'tprops:lanterns:flame';
    this.flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage); // (fixer D) it flickers each frame: a mover, not culled by cell (perf-cull.js)
    this.flameMtx = this.beacons.map((l) => new THREE.Matrix4().makeTranslation(l.bead[0], l.bead[1] - 0.08, l.bead[2]).scale(new THREE.Vector3(l.scale, l.scale, l.scale)));
    for (let i = 0; i < Math.max(1, this.beacons.length); i++) this.flames.setMatrixAt(i, this.flameMtx[i] || ZERO);
    this.flames.computeBoundingSphere();
    if (this.flames.boundingSphere) this.flames.boundingSphere.radius += 2;
    scene.add(this.flames);
    for (const m of this.meshes) {
      for (let i = 0; i < this.list.length; i++) m.setMatrixAt(i, this.mtx[i]);
      m.computeBoundingSphere();
      if (m.boundingSphere) m.boundingSphere.radius += 1;
    }
    this.dirty = true;
    this.sync();
    this.meshes.push(this.flames);
    return this.meshes;
  }

  sync() {
    if (!this.dirty || !this.meshes) return;
    this.dirty = false;
    const [dark, night, lit] = this.meshes;
    this.list.forEach((l, i) => {
      const s = l.state;
      if (l.beacon) {
        // a beacon has no glass: its flame stands in the bowl while it burns ('auto' is out too)
        dark.setMatrixAt(i, ZERO);
        night.setMatrixAt(i, ZERO);
        lit.setMatrixAt(i, ZERO);
        l.lamp.on = s === true;
        return;
      }
      dark.setMatrixAt(i, s === false ? this.mtx[i] : ZERO);
      night.setMatrixAt(i, s === 'auto' ? this.mtx[i] : ZERO);
      lit.setMatrixAt(i, s === true ? this.mtx[i] : ZERO);
      if (l.lamp) l.lamp.on = s !== false;
    });
    this.beacons.forEach((l, i) => this.flames.setMatrixAt(i, l.state === true ? this.flameMtx[i] : ZERO));
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  /** (fixer D) a lit beacon's fire licks: its height and width breathe with the same flicker as its glow and its light */
  flicker() {
    if (!this.flames) return;
    let any = false;
    this.beacons.forEach((l, i) => {
      if (l.state !== true) return;
      if (l.flickSeed === undefined) l.flickSeed = flickerSeed(l.bead[0], l.bead[2]);
      const t = this.now, k = flickerAt('brazier', t, l.flickSeed, 0.3);
      const w = 0.94 + 0.1 * k, h = 0.8 + 0.28 * k + 0.05 * Math.sin(t * 11 + l.flickSeed);
      _fm.makeRotationY(t * 0.9 + l.flickSeed).scale(_fs.set(w, h, w));
      this.flames.setMatrixAt(i, _fm.premultiply(this.flameMtx[i]));
      any = true;
    });
    if (any) this.flames.instanceMatrix.needsUpdate = true;
  }

  get(id) {
    return this.byId.get(id) || null;
  }

  set(id, on = true, by = null) {
    const l = typeof id === 'object' ? id : this.byId.get(id);
    if (!l) return null;
    const was = l.state;
    l.state = on === 'auto' ? 'auto' : !!on;
    if (l.beacon) {
      const lit = l.state === true;
      if (lit !== (was === true)) {
        if (lit) this.burst(l, 30, 1.8);
        this.ctx.world.emit('beacon', { source: 'props', id: l.id, clock: l.clock, on: lit, by, x: l.bead[0], y: l.bead[1], z: l.bead[2] });
      }
      this.dirty = true;
      return l.state;
    }
    // a flare when it lights from out (or from a dark daytime 'auto')
    const shownBefore = was === true || (was === 'auto' && U.uLamps.value > 0.3);
    if (l.state !== false && !shownBefore) this.burst(l);
    this.dirty = true;
    return l.state;
  }

  all(on = true) {
    for (const l of this.list) this.set(l, on);
    return on;
  }

  burst(l, n = 14, k = 1) {
    l.litAt = this.now;
    const r = this.rng;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r.float(-0.2, 0.2);
      const sp = r.float(0.7, 1.2) * k;
      this.flare.emit({
        x: l.bead[0], y: l.bead[1], z: l.bead[2],
        vx: Math.cos(a) * sp, vy: r.float(0.2, 0.9), vz: Math.sin(a) * sp,
        life: r.float(0.35, 0.6), size: 1, color: this.C.spark, glow: 2.2, gravity: 0.6, drag: 2.5,
      });
    }
  }

  update(dt) {
    this.now += dt;
    this.sync();
    this.flicker();
    this.flare.update(dt, (p) => {
      if (p.age / p.life > 0.5) p.color(this.C.spark2);
    });
  }
}

/**
 * Where the lanterns go: round the hamlet's green and its houses, along the trails (every 11 m or so, at a trail's
 * edge, alternating sides), and one beside each dandelion clock (unlit). Returns the Lanterns.
 */
export function buildLanterns(ctx, M, kit, silk, extra = {}) {
  const { layout: L } = ctx;
  const lan = new Lanterns(ctx, M, kit, silk);
  const S = L.SITES;
  const okAt = (x, z, r = 0.4) => L.edgeDist(x, z) > 2 && L.waterDepthAt(x, z) <= 0 && L.puddleE(x, z) > 1.1 && !L.houseAt?.(x, z, 0.5) && kit.gap(x, z) > 0.25;
  const place = (x, z, o = {}) => {
    // keep off the trails (a lantern stands beside one, never on it), out of houses and clear of other props
    for (let it = 0; it < 6; it++) {
      [x, z] = kit.clear(x, z, o.clear ?? 0.45);
      let moved = false;
      for (const c of kit.solids) {
        const rr = (c.r !== undefined ? c.r : Math.hypot(c.hw, c.hd)) + 0.45;
        const d = Math.hypot(x - c.x, z - c.z);
        if (d < rr) {
          const k = (rr - d + 0.05) / (d || 1);
          x += (x - c.x) * k;
          z += (z - c.z) * k;
          moved = true;
        }
      }
      if (!moved) break;
    }
    if (!okAt(x, z)) return null;
    return lan.add({ x, z, ...o });
  };

  // ---- the hamlet: round the green and by the doors (ry: the crook leans over the path side) ----
  const hamlet = [
    [11.8, 11.6, 'green.nw'], [19.6, 11.9, 'green.ne'], [18.9, 17.1, 'green.se'], [10.4, 14.6, 'green.w'],
    [16.4, 20.4, 'spawn'], [24.1, 13.3, 'market.e'], [18.2, 16.2, 'market.w'], [9.7, 20.6, 'home'],
    [24.2, 6.4, 'hall'], [5.4, 12.6, 'honey'],
  ];
  for (const [x, z, id] of hamlet) place(x, z, { id: `hamlet.${id}`, area: 'hamlet', ry: Math.atan2(S.green.x - x, S.green.z - z) - Math.PI / 2 });

  // (the dark rework) one hung under the point of each arch over the paths into the green
  for (const a of HALL.current?.arches || []) {
    lan.hang({ id: `hamlet.arch.${a.id}`, hook: a.apex, drop: 0.3, area: 'hamlet', scale: 1.5, stand: { x: a.x, y: a.y, z: a.z } });
  }

  // ---- along the trails ----
  let k = 0;
  for (const p of L.PATHS) {
    const pts = p.line || p.pts;
    let acc = 0, next = 7.5, side = k % 2 ? 1 : -1;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const l = Math.hypot(bx - ax, bz - az);
      while (acc + l >= next) {
        const t = (next - acc) / l;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        next += 11.5;
        // skip the hamlet's middle (it has its own) and the bridge's ends
        if (Math.hypot(x - S.green.x, z - S.green.z) < 10) continue;
        if (Math.hypot(x - L.BRIDGE.a.x, z - L.BRIDGE.a.z) < 2.5 || Math.hypot(x - L.BRIDGE.b.x, z - L.BRIDGE.b.z) < 2.5) continue;
        const dx = (bx - ax) / l, dz = (bz - az) / l;
        const off = (p.w ?? 0.9) + 0.75;
        let px = x - dz * off * side, pz = z + dx * off * side;
        {
          // (dress2, Dec 7) none stands inside the Ashmaw camp's stake wall (dark-camp.js: its circle is the anthill
          // + (-1.7, 0.4), r 7): one that would is moved out past the wall, its id kept
          const cc = [S.anthill.x - 1.7, S.anthill.z + 0.4], dc = Math.hypot(px - cc[0], pz - cc[1]);
          if (dc < 8.2) (px = cc[0] + ((px - cc[0]) / (dc || 1)) * 8.4), (pz = cc[1] + ((pz - cc[1]) / (dc || 1)) * 8.4);
        }
        if (L.reserved(px, pz, 0) && !(kit.gap(px, pz) > 0.2 && kit.gap(px, pz) < 1.6)) {
          side = -side;
          continue;
        }
        const r = place(px, pz, { id: `trail.${p.name}.${k}`, area: 'trail', ry: Math.atan2(-dz * side, dx * side) + Math.PI / 2, clear: 0.5 });
        if (r) k++;
        side = -side;
      }
      acc += l;
    }
  }

  // ---- (the gloom, Nov 30) more along the darker trails of the new ground: Glowcap Hollow, the east land, Leafdown
  // Dell's stair and terraces (posts beside the trail, nudged off the walk lines), and hung on long silk threads in
  // the log's two mouths and down the heart's cliff over Glowcap. The engine keeps only the nearest lights (they
  // fade in and out at the edge), so these cost nothing far away ----
  {
    const near = (x, z, r) => lan.list.some((q) => Math.hypot(q.x - x, q.z - z) < r);
    const post = (x, z, id) => {
      // off the reserved ground (the stair flights, the log, the hedgehog's hollow...): try a small ring round the spot
      for (let k = 0; k < 9; k++) {
        const a = k * 2.4, d = k ? 0.8 + k * 0.35 : 0;
        const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        if (L.reserved(px, pz, 0.3) || near(px, pz, 4)) continue;
        const r = place(px, pz, { id: `gloom.${id}`, area: 'trail', clear: 0.6 });
        if (r) return r;
      }
      return null;
    };
    const D = L.DELL, SD = L.STAIRS.dell, SG = L.STAIRS.glowcap;
    const across = (u, a) => [D.a.x + D.dir.x * D.len * u + D.dir.z * a, D.a.z + D.dir.z * D.len * u - D.dir.x * a];
    const spots = [
      // Glowcap Hollow: the glowing ring, the cave's mouth, the root stair's foot
      [S.gcGlowRing.x + 4.2, S.gcGlowRing.z - 2.4, 'glowcap.ring'],
      [S.caveMouth.x + 3.4, S.caveMouth.z - 2.6, 'glowcap.cave'],
      [SG.foot.x + 2.6, SG.foot.z + 1.4, 'glowcap.stair'],
      // the east land: the rotting stump and the bracken
      [S.rottenStump.x - 4.2, S.rottenStump.z + 3.4, 'east.stump'],
      [S.bracken.x - 3.5, S.bracken.z + 5.5, 'east.bracken'],
      // Leafdown Dell: the stair's top and foot, two terraces' lips
      [SD.top.x - 2.2, SD.top.z + 1.2, 'dell.stairTop'],
      [SD.foot.x + 2.0, SD.foot.z - 1.2, 'dell.stairFoot'],
      [...across(D.terraces[0][0] - 0.02, 7.5), 'dell.terrace1'],
      [...across(D.terraces[1][0] - 0.02, -7.5), 'dell.terrace2'],
    ];
    for (const [x, z, id] of spots) if (Number.isFinite(x) && Number.isFinite(z)) post(x, z, id);
    // the log's mouths: a bead a little inside each, off the tunnel's middle, about 3 m over its floor
    const G = L.LOG;
    for (const [s, id] of [[0.7, 'log.west'], [G.len - 0.7, 'log.east']]) {
      const lat = 1.5;
      const x = G.a.x + G.dir.x * s - G.dir.z * lat, z = G.a.z + G.dir.z * s + G.dir.x * lat;
      const axis = G.axisAt(s / G.len);
      const top = axis + Math.sqrt(G.inner * G.inner - lat * lat) - 0.05;
      const floor = G.floorAt(s / G.len);
      lan.hang({ id: `gloom.${id}`, hook: [x, top, z], drop: Math.max(1.2, top - floor - 3.1), area: 'hang', stand: { x, y: floor, z } });
    }
    // down the heart's cliff over Glowcap: two beads on threads from the moss lip, against the soil face
    for (const [deg, id] of [[67, 'cliff.east'], [97, 'cliff.west']]) {
      const a = (deg * Math.PI) / 180;
      const [rx, rz] = L.rimPoint(a);
      const ox = Math.cos(a), oz = Math.sin(a);
      const lip = L.height(rx - ox * 0.6, rz - oz * 0.6);
      const x = rx + ox * 0.7, z = rz + oz * 0.7;
      lan.hang({ id: `gloom.${id}`, hook: [x, lip - 0.15, z], drop: 2.4, area: 'hang', stand: { x: x + ox * 1.5, y: kit.H(x + ox * 1.5, z + oz * 1.5), z: z + oz * 1.5 } });
    }
  }

  // ---- one beside each dandelion clock, unlit until its clock is blown ----
  const clockSpot = {
    green: [1.5, 0.6], stump: [1.25, 0.9], pinecone: [0.95, -0.55], toad: [-0.85, -0.7], web: [1.3, 0.8],
  };
  for (const D of L.DANDELIONS) {
    const o = clockSpot[D.id] || [1.3, 0.8];
    let x = D.x + o[0], z = D.z + o[1];
    let y;
    if (D.id === 'stump') y = L.STUMP.top;
    else if (D.id === 'pinecone') {
      const pc = extra.pinecone;
      y = pc ? ctx.world.standHeight(x, z, 99) : D.y;
    } else if (D.id === 'toad') {
      const tr = ctx.modules?.water?.toadRock;
      y = tr?.heightAt ? tr.heightAt(x, z) : D.y;
      if (!Number.isFinite(y)) y = D.y;
    } else y = kit.H(x, z);
    // (the dark rework) a beacon brazier, out until the story lights it
    lan.addBeacon({ id: `clock.${D.id}`, x, z, y, clock: D.id, area: 'clock' });
  }
  return lan;
}
