import * as THREE from 'three';
import { defineRamp } from '../../engine/palette.js';
import { makeMaterial, makeVaryingMaterial } from '../../engine/material.js';
import { Rng, clamp, smoothstep, lerp } from '../../engine/noise.js';
import { Fx as HFx, Glows as HGlows, EBuilder, lin, setShadow, ease, easeOut, back, TAU, DEG } from '../homestead/eggs-kit.js';
import './flora-ramps.js';
import { ARROW } from './hero-elf-bow.js';

const ARROW_G = ARROW.gravity;

// Shared kit for Tiny Wood's Easter eggs (eggs.js): the eggs' own ramps ('teggs.*'), materials, the sparkles and
// glows (Homestead's Fx and Glows, read only), time tests for the wood's hours, the heroes as the eggs see them,
// interactables that know which friend may use them, the found list and what the eggs leave behind (saved in
// localStorage 'tinywood.eggs'; ?save=0 neither reads nor writes), and the 'egg-moment' world event for sound.

export { EBuilder, lin, setShadow, ease, easeOut, back, TAU, DEG, clamp, smoothstep, lerp };

/** Homestead's glow dots, drawn only while they hold any (an empty set costs no draw call) */
export class Glows extends HGlows {
  end() {
    super.end();
    this.p.points.visible = this.n > 0;
  }
}
/** Homestead's one-shot sparkles, the same: hidden while empty */
export class Fx extends HFx {
  update(dt) {
    super.update(dt);
    this.glow.points.visible = this.glow.count > 0;
    this.lit.points.visible = this.lit.count > 0;
  }
}
export const V3 = THREE.Vector3;

// ---- ramps (dark and cool to light and warm, 4 to 8 tones) ---------------------------------------------------------
let rampsDone = false;
export function defineEggRamps() {
  if (rampsDone) return;
  rampsDone = true;
  // the Homestead cat's ginger fur and cream, and its green-gold eyes (characters-cat.js), at the giant eye's size
  defineRamp('teggs.catFur', ['#3a1a16', '#5e2c1a', '#86401e', '#ad5a25', '#cc7832', '#e2984a', '#eeb067']);
  defineRamp('teggs.catCream', ['#6e5444', '#987a62', '#bc9e80', '#d6bc9c', '#e8d4b4']);
  defineRamp('teggs.catIris', ['#1c2610', '#2c3e16', '#42581c', '#5c7424', '#7a8e2c', '#9ca638', '#c0bc52']);
  defineRamp('teggs.amber', ['#3a220c', '#623a12', '#8c5618', '#b47624', '#d49a38', '#e8bc5c']);
  defineRamp('teggs.catLid', ['#1a1210', '#2a1c16', '#3e2a1e', '#56382a']);
  defineRamp('teggs.ink', ['#101214', '#181a1e', '#22252a', '#2e3238']);
  // the Crypt's fish key: tarnished gilt with rust and soil in its hollows
  defineRamp('teggs.gilt', ['#2a1e0c', '#463312', '#6a4c18', '#906a22', '#b88c32', '#d8b250', '#ecd286']);
  defineRamp('teggs.rust', ['#26160e', '#402414', '#5e341a', '#7c4622', '#9a5c2e']);
  // the Monastery's bell: brass with a verdigris bloom
  defineRamp('teggs.brass', ['#2c2010', '#4a3616', '#70521e', '#987028', '#bf9236', '#dcb454', '#eed284']);
  defineRamp('teggs.verdigris', ['#1c302c', '#284840', '#386254', '#4e7e6a', '#6e9a84', '#92b6a0']);
  // the marble: teal-blue glass with a cream and amber swirl
  defineRamp('teggs.marble', ['#0c1e2a', '#123248', '#1a4866', '#266486', '#3e84a6', '#68aac4', '#a4d2dc']);
  defineRamp('teggs.swirl', ['#4a2a14', '#784420', '#a46230', '#c88446', '#e0aa6a', '#f0cc98']);
  // (polish 1) the swirl's own ribbon inside the glass: cream with amber edges, warm when it glows
  defineRamp('teggs.swirlCream', ['#6a4a2a', '#9a7244', '#c49c66', '#e2c48e', '#f2dfb4', '#fbf1d8']);
  // the acorn, its cup, the oak sprout, dug soil
  defineRamp('teggs.acorn', ['#2e1c0e', '#4a2e14', '#6c461e', '#8e6229', '#b0803a', '#c89c54']);
  defineRamp('teggs.cup', ['#2a2014', '#3e2f1c', '#574326', '#715a34', '#8b7346', '#a28c5c']);
  defineRamp('teggs.oak', ['#0f2018', '#16301c', '#1f4222', '#2b5528', '#3a6a2e', '#4c7e36', '#629242']);
  // young oak leaves come out bronze-pink; the stem a red-brown
  defineRamp('teggs.oakStem', ['#2e1a14', '#4a261a', '#683822', '#864c2c', '#a2643a', '#b8804e']);
  defineRamp('teggs.soil', ['#1a110b', '#2a1b11', '#3c2818', '#523620', '#684629', '#7c5834']);
  // the robin's chick: speckled brown down, an apricot blush, the yellow gape
  defineRamp('teggs.chick', ['#2a1c14', '#45301f', '#634529', '#825f38', '#a07c4c', '#ba9866', '#d0b484']);
  defineRamp('teggs.blush', ['#5e2410', '#8c3818', '#b84e20', '#d8672c', '#ec8a46', '#f4ac6c']);
  defineRamp('teggs.gape', ['#4e3a10', '#7c6216', '#ae8e22', '#d6b43a', '#ecd46c']);
  // the wildflowers round the green: petals (cream, butter, rose) on one splat
  defineRamp('teggs.petalCream', ['#5e5a58', '#867f78', '#aba293', '#cbc2ad', '#e2dac4', '#efe9d6']);
  defineRamp('teggs.petalButter', ['#5a4510', '#86681a', '#b28e22', '#d6b232', '#ead050', '#f4e284']);
  defineRamp('teggs.petalRose', ['#4c2032', '#723044', '#9a4a5c', '#bc6a78', '#d48e98', '#e6b2b6']);
  defineRamp('teggs.stem', ['#16261a', '#1f381f', '#2b4c26', '#3a622e', '#4c7838']);
}

// ---- materials ----------------------------------------------------------------------------------------------------
const SOLID = { grain: 0.32, sunK: 0.54, skyK: 0.26, wrap: 0.2, outline: 1 };
let mats = null;
/** the eggs' materials (shared, cached by the engine on their options) */
export function eggMats() {
  if (mats) return mats;
  defineEggRamps();
  const V = (o) => makeVaryingMaterial({ ...SOLID, ...o });
  mats = {
    fur: V({ ramp: 'teggs.catFur', ramp2: 'teggs.catCream', grain: 0.42, mottle: 0.2, mottleScale: 1.6, wrap: 0.35, sunK: 0.5, skyK: 0.32, outline: 0.7, snow: 0, wet: 0, doubleSide: true, pattern: 'streaks', patternSize: [1.1, 2.6], patternAmt: 0.55 }),
    lid: V({ ramp: 'teggs.catLid', ramp2: 'teggs.catFur', grain: 0.3, wrap: 0.3, sunK: 0.45, outline: 0.6, snow: 0, wet: 0, doubleSide: true }),
    iris: V({ ramp: 'teggs.catIris', ramp2: 'teggs.amber', grain: 0.18, sunK: 0.5, skyK: 0.22, wrap: 0.25, lift: 0.06, outline: 0.4, snow: 0, wet: 0, speckle: 0.5, emissive: [0.22, 0.28, 0.06], emissiveDay: 0.12, emissiveNight: 0.6, glow: 0.4 }),
    pupil: makeMaterial({ ramp: 'teggs.ink', grain: 0.1, sunK: 0.1, skyK: 0.05, outline: 0, snow: 0, wet: 0, speckle: 0, shadowRecv: 0 }),
    shine: makeMaterial({ ramp: 'teggs.catCream', grain: 0, sunK: 0, skyK: 0, lift: 0.6, outline: 0, snow: 0, wet: 0, speckle: 0, shadowRecv: 0, emissive: [0.7, 0.7, 0.62], emissiveDay: 0.5, emissiveNight: 0.8, glow: 0.35 }),
    gilt: V({ ramp: 'teggs.gilt', ramp2: 'teggs.rust', grain: 0.3, sunK: 0.68, skyK: 0.26, wrap: 0.1, flat: true, snow: 0.4, emissive: [0.34, 0.22, 0.05], emissiveDay: 0.32, emissiveNight: 0.3, glow: 0.3 }),
    brass: V({ ramp: 'teggs.brass', ramp2: 'teggs.verdigris', grain: 0.28, sunK: 0.66, skyK: 0.28, wrap: 0.12, snow: 0.6, wet: 0.6, emissive: [0.2, 0.14, 0.04], emissiveDay: 0.16, emissiveNight: 0.12, glow: 0.15 }),
    iron: V({ ramp: 'teggs.ink', ramp2: 'teggs.rust', grain: 0.3, sunK: 0.5, skyK: 0.2, snow: 0.4 }),
    marble: V({ ramp: 'teggs.marble', ramp2: 'teggs.swirl', grain: 0.1, sunK: 0.6, skyK: 0.3, wrap: 0.25, lift: 0.05, outline: 0.5, speckle: 0.4, snow: 0, wet: 0, emissive: [0.12, 0.3, 0.42], emissiveDay: 0.15, emissiveNight: 0.6, glow: 0.3, __egg: 'marble' }),
    // (polish 1) the swirl ribbon in the marble: it carries the soft inner glow (the glass stays teal round it)
    marbleSwirl: V({ ramp: 'teggs.swirlCream', ramp2: 'teggs.swirl', grain: 0.08, sunK: 0.5, skyK: 0.25, wrap: 0.3, lift: 0.08, outline: 0, speckle: 0.2, snow: 0, wet: 0, emissive: [0.42, 0.3, 0.14], emissiveDay: 0.06, emissiveNight: 0.25, glow: 0.12, __egg: 'marbleSwirl' }),
    acorn: V({ ramp: 'teggs.acorn', ramp2: 'teggs.cup', grain: 0.3, sunK: 0.62, skyK: 0.24, wrap: 0.15, snow: 0.3 }),
    oak: V({ ramp: 'teggs.oak', ramp2: 'teggs.oakStem', grain: 0.3, mottle: 0.12, sunK: 0.56, skyK: 0.3, wrap: 0.4, doubleSide: true, outline: 0.6, snow: 0.6, wind: 0.25, windHeight: 2.2 }),
    soil: V({ ramp: 'teggs.soil', ramp2: 'teggs.cup', grain: 0.6, sunK: 0.45, skyK: 0.24, outline: 0.35, flat: true, snow: 0.8, wet: 0.8 }),
    chick: V({ ramp: 'teggs.chick', ramp2: 'teggs.blush', grain: 0.45, mottle: 0.18, mottleScale: 0.5, sunK: 0.52, skyK: 0.3, wrap: 0.35, outline: 0.85, snow: 0 }),
    gape: V({ ramp: 'teggs.gape', ramp2: 'teggs.ink', grain: 0.15, sunK: 0.5, skyK: 0.3, wrap: 0.2, outline: 0.7, snow: 0 }),
    flower: V({ splat: ['teggs.stem', 'teggs.petalCream', 'teggs.petalButter', 'teggs.petalRose'], doubleSide: true, wrap: 0.4, sunK: 0.58, skyK: 0.3, grain: 0.25, outline: 0.55, shadowRecv: 0.85, snow: 0.3, lift: 0.06, wind: 0.3, windHeight: 2.3 }),
  };
  // the giant cat is not under the wood's canopy (it is out in the open sky): no dappled leaf shade on it
  for (const k of ['fur', 'lid', 'iris', 'pupil', 'shine']) {
    const m = mats[k];
    if (m?.uniforms?.uCanopy) m.uniforms.uCanopy = { value: new THREE.Vector4(0, 0, 0, 0) };
  }
  return mats;
}

/** per-vertex tone (light) and blend for a plain geometry, from a function of its position and normal */
export function paint(g, fn) {
  const n = g.index ? g.toNonIndexed() : g;
  if (!n.attributes.normal) n.computeVertexNormals();
  const p = n.attributes.position, nr = n.attributes.normal;
  const c = new Float32Array(p.count * 3);
  const o = { light: 0, blend: 0 };
  for (let i = 0; i < p.count; i++) {
    o.light = 0;
    o.blend = 0;
    fn(p.getX(i), p.getY(i), p.getZ(i), nr.getX(i), nr.getY(i), nr.getZ(i), o);
    c[i * 3] = 0.5 + o.light;
    c[i * 3 + 1] = o.blend;
  }
  n.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return n;
}

/** a mesh from a geometry and material (shadows on unless asked), named */
export function meshOf(g, m, name, shadow = true) {
  const mesh = new THREE.Mesh(g, m);
  mesh.name = name;
  if (shadow) setShadow(mesh, true);
  return mesh;
}

// ---- the kit ---------------------------------------------------------------------------------------------------------
const STORE = 'tinywood.eggs'; // { v: 1, found: [ids in the order found], keep: { id: value } }

export function makeKit(ctx) {
  const { engine, rig, env, world, scene, layout: L, params } = ctx;
  // (like the story: ?save=0 neither reads nor writes; renders (?shot=1, capture) never write unless ?save=1)
  const P = (k) => params?.get?.(k) ?? null;
  const shot = !!P('shot') || (typeof window !== 'undefined' && !!window.__isleCapture);
  const save = P('save') !== '0';
  const writeOn = save && (!shot || P('save') === '1');
  const fx = new Fx(scene);
  const M = eggMats();
  const rng = new Rng(20261124);
  const tmpP = { x: 0, y: 0, z: 0 };

  let saved = { v: 1, found: [], keep: {} };
  if (save) {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (s && Array.isArray(s.found)) saved = { v: 1, found: s.found.filter((x) => typeof x === 'string'), keep: s.keep && typeof s.keep === 'object' ? s.keep : {} };
    } catch {
      // unreadable: start fresh
    }
  }
  const write = () => {
    if (!writeOn) return;
    try {
      localStorage.setItem(STORE, JSON.stringify(saved));
    } catch {
      // private mode or storage full: the counter just won't survive a reload
    }
  };

  const its = [];
  const subs = [];
  const looseFns = [];
  const hitFns = [];
  // one listener for the archer's arrows: the newest arrow in flight is the one just loosed (the bow emits 'loose'
  // right after it set the arrow up, so a handler can still steer it)
  world.on((type, d) => {
    if (type !== 'arrow' || (d.kind && d.kind !== 'elf')) return;
    if (d.phase === 'loose') {
      if (!looseFns.length) return;
      const list = K.elf?.arrows?.list;
      if (!list) return;
      let a = null;
      for (let i = 0; i < list.length; i++) {
        const x = list[i];
        if (x.on && x.state === 'fly' && (!a || x.born > a.born)) a = x;
      }
      if (!a) return;
      for (let i = 0; i < looseFns.length; i++) {
        try {
          if (looseFns[i](a, d) === true) break;
        } catch (e) {
          console.error('[eggs] an arrow handler failed:', e);
        }
      }
    } else if (d.phase === 'hit') {
      for (let i = 0; i < hitFns.length; i++) {
        try {
          hitFns[i](d);
        } catch (e) {
          console.error('[eggs] a hit handler failed:', e);
        }
      }
    }
  });
  const K = {
    ctx, engine, rig, env, world, scene, L, fx, M, rng,
    day: 0,
    time: 0,
    get modules() {
      return ctx.modules || {};
    },
    get controls() {
      return ctx.modules?.characters?.controls || ctx.app?.controls || null;
    },
    /** 'elf' | 'camera' (the archer's slot word is still 'mouse': K.who() reads it as such) */
    get mode() {
      return this.controls?.mode || 'camera';
    },
    /** the hero being played (or null in the free camera) */
    get actor() {
      return world.actor || null;
    },
    hero(kind) {
      return this.controls?.heroes?.[kind] || null;
    },
    /** the word a hero answers to in `who` lists */
    who(h) {
      return h?.who || h?.kind || 'camera';
    },

    // ---- hours (the wood's: dawn 5 to 7.5, dusk 17.2 to 19.8, night 20 to 4.9, midnight 22.5 to 1.5) ----
    hour: () => env.hour,
    isDawn: () => env.hour >= 5.0 && env.hour < 7.6,
    isDusk: () => env.hour >= 17.2 && env.hour < 19.8,
    isNight: () => env.hour >= 20.0 || env.hour < 4.9,
    isMidnight: () => env.hour >= 22.5 || env.hour < 1.5,
    rainy: () => (env.weights?.rain ?? 0) + (env.weights?.storm ?? 0) > 0.35,
    winter: () => (env.seasonValue ?? 1) > 2.5,

    // ---- found, and what the eggs leave behind ----
    /** mark an egg found: the HUD toasts it once; remembered across reloads */
    found(id) {
      const first = world.findEgg(id);
      if (!saved.found.includes(id)) saved.found.push(id);
      write();
      return first;
    },
    isFound: (id) => !!world.eggs.get(id)?.found,
    /** something an egg leaves in the wood (the oak sprout, the flowers round the green...), saved */
    keep(id, v) {
      if (v === undefined) return saved.keep[id];
      if (v === null) delete saved.keep[id];
      else saved.keep[id] = v;
      write();
      return v;
    },
    /** restore what was found before a reload, quietly (no toast) */
    restore() {
      for (const id of saved.found) {
        const e = world.eggs.get(id);
        if (e) e.found = true;
      }
    },
    resetSaved() {
      saved = { v: 1, found: [], keep: {} };
      write();
      for (const e of world.eggs.values()) e.found = false;
    },
    savedList: () => saved.found.slice(),

    /** the world event the sound module listens to: 'egg-moment' { id, what, x, y, z, ... } */
    moment(id, what, p, extra = null) {
      world.emit('egg-moment', { id, what, x: p?.x ?? 0, y: p?.y ?? 0, z: p?.z ?? 0, ...(extra || {}), source: 'eggs' });
    },
    /** listen to world events (kept, so reset can drop nothing by accident) */
    on(fn) {
      const off = world.on(fn);
      subs.push(off);
      return off;
    },

    // ---- the view ----
    /** screen position of p in CSS px ({ x, y, z } with z the clip depth) */
    project(p, out = tmpP) {
      return engine.project(p, rig, out);
    },
    /** is p on screen, inside the central fx / fy share of the canvas (1 = the whole canvas) */
    onScreen(p, fx2 = 1, fy2 = 1) {
      const s = engine.project(p, rig, tmpP);
      if (!(s.z > -1 && s.z < 1)) return false;
      const W = engine.out.cssW, H = engine.out.cssH;
      return Math.abs(s.x - W / 2) < (W / 2) * fx2 && Math.abs(s.y - H / 2) < (H / 2) * fy2;
    },
    /** the camera's ground direction towards the viewer (unit, y 0), from its azimuth */
    toCam(out = new V3()) {
      const a = rig.azimuth * DEG;
      return out.set(Math.sin(a), 0, Math.cos(a));
    },
    /** ground distance from the played hero to (x, z) (Infinity in the free camera) */
    near(x, z) {
      const a = world.actor;
      return a ? Math.hypot(a.pos.x - x, a.pos.z - z) : Infinity;
    },
    /** a hero's speed on the ground (m/s) */
    speedOf(h) {
      const v = h?.mover?.vel;
      return v ? Math.hypot(v.x, v.z) : h?.mover?.speed ?? 0;
    },
    /** ground height with the walkable surfaces (the stump's top, caps, docks) */
    standY(x, z, fromY = Infinity) {
      return world.standHeight ? world.standHeight(x, z, fromY) : world.heightAt(x, z);
    },

    /**
     * An interactable that knows which friend may use it and when:
     *   { id, pos, r, label, labels: { mouse }, who: ['mouse', 'elf'], when(), onUse(hero, kind),
     *     gesture, selfGesture, promptH }
     */
    interact(o) {
      const who = o.who || ['mouse', 'elf']; // (the dark rework: the archer alone; her slot word is 'mouse')
      const it = world.addInteractable({
        id: o.id,
        pos: o.pos,
        r: o.r ?? 0.8,
        label: o.label || 'Look',
        icon: o.icon || 'hand',
        who,
        promptH: o.promptH,
        gesture: o.gesture,
        selfGesture: o.selfGesture,
        onInteract(actor) {
          const kind = K.who(actor);
          if (!who.includes(kind)) return;
          if (o.when && !o.when(actor)) return;
          o.onUse?.(actor, kind);
        },
      });
      it._eggs = { who, labels: o.labels || null, base: o.label || 'Look', when: o.when || null };
      its.push(it);
      return it;
    },

    /** a point light that starts off; set .on / .intensity as you go */
    light(o) {
      return engine.addLight({ radius: 3, color: '#ffd27a', intensity: 1, flicker: 0, night: false, on: false, ...o });
    },

    // ---- (the dark rework, Dec 7) the archer, her bow and the hall ----------------------------------------------
    /** the archer (her hero object), played or not */
    get elf() {
      return this.controls?.heroes?.elf || this.controls?.heroes?.mouse || null;
    },
    /** is the archer the one being played */
    get playing() {
      const a = world.actor;
      return !!a && (a.kind === 'elf' || a.who === 'mouse');
    },
    /** between 23:00 and 01:00 */
    isWitching: () => env.hour >= 23 || env.hour < 1,
    /** the HUD (once it is up) */
    get hud() {
      return ctx.app?.hud || null;
    },
    toast(html, o) {
      try {
        ctx.app?.hud?.toast?.(html, o);
      } catch {
        // no HUD in a render: fine
      }
    },
    /** the story module, only if it is there (free play has none) */
    get story() {
      return ctx.modules?.story || null;
    },
    /**
     * a handler for every arrow she looses: fn(arrow, event). arrow is the bow's own record (hero-elf-bow.js), set up
     * and about to fly; the handler may steer it (K.steer). Handlers run in the order added; one that returns true
     * stops the rest.
     */
    onLoose(fn) {
      looseFns.push(fn);
    },
    /** handlers for arrow hits: fn(event) with the bow's 'arrow' hit event */
    onHit(fn) {
      hitFns.push(fn);
    },
    /**
     * send a flying arrow to (x, y, z) exactly (the bow's own ballistic solve, at the arrow's speed), as an aimed shot
     * at `target` (a world target, or null: it flies on through the point). o.reach: metres before it drops.
     */
    steer(a, x, y, z, target = null, o = null) {
      const g = ARROW_G;
      const speed = o?.speed ?? Math.max(4, Math.hypot(a.vel.x, a.vel.y, a.vel.z));
      const dx = x - a.pos.x, dy = y - a.pos.y, dz = z - a.pos.z;
      const T = Math.max(0.06, Math.hypot(dx, dy, dz) / speed);
      a.vel.set(dx / T, (dy + 0.5 * g * T * T) / T, dz / T);
      a.dir.copy(a.vel).normalize();
      a.aim.set(x, y, z);
      a.max = target ? T : T + 0.02;
      a.target = target;
      a.how = target ? 'target' : null;
      if (o?.reach) a.reach = o.reach;
      a.moved = true;
      return T;
    },
    /** frame the camera (the characters' test hook: { x, y, z, ppu, az } or { on: kind, follow }) */
    cam(o) {
      const tw = typeof window !== 'undefined' ? window.__tinywood : null;
      return tw?.cam?.(o) ?? false;
    },
    /** put the archer at (x, z) facing yawDeg and play her */
    place(x, z, yawDeg) {
      const tw = typeof window !== 'undefined' ? window.__tinywood : null;
      if (!tw) return false;
      tw.place('elf', x, z, yawDeg);
      tw.play('elf');
      return true;
    },
    /** every step, before the eggs update */
    tick(dt) {
      K.time += dt;
      const h = K.actor;
      const kind = K.who(h);
      for (const it of its) {
        const e = it._eggs;
        let ok = e.who.includes(kind);
        if (ok && e.when) ok = !!e.when(h);
        it.enabled = ok;
        if (ok && e.labels) {
          const l = e.labels[kind] || e.base;
          if (l !== it.label) it.label = l;
        }
      }
      fx.update(dt);
    },
  };
  return K;
}

/** world point of a local frame: origin o, yaw theta (three.js rotation.y) */
export function framePoint(o, theta, lx, ly, lz, out = new THREE.Vector3()) {
  const c = Math.cos(theta), s = Math.sin(theta);
  return out.set(o.x + lx * c + lz * s, o.y + ly, o.z - lx * s + lz * c);
}

/** a free spot near (x, z): walkable, off the trails if asked, clear of colliders by `room` */
export function freeSpot(K, x, z, { room = 0.8, reach = 6, trails = true, test = null, steps = 60 } = {}) {
  const { world, L } = K;
  let best = null, bs = Infinity;
  for (let i = 0; i < steps; i++) {
    const a = i * 2.39996, r = i === 0 ? 0 : Math.sqrt(i / steps) * reach;
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (!world.walkable(px, pz)) continue;
    if (!trails) {
      const p = L.pathAt(px, pz);
      if (p && p.d < p.w + 0.4) continue;
    }
    if (test && !test(px, pz)) continue;
    let ok = true;
    for (const c of world.colliders) {
      if (c.enabled === false || c.kind === 'hero') continue;
      if (c.r !== undefined) {
        if (Math.hypot(px - c.x, pz - c.z) < c.r + room) {
          ok = false;
          break;
        }
      } else if (Math.hypot(px - c.x, pz - c.z) < Math.max(c.hw, c.hd) + room) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    if (r < bs) {
      bs = r;
      best = { x: px, z: pz };
      break;
    }
  }
  return best || { x, z };
}

/** merge geometries (normals kept) */
export function mergeList(list) {
  const geos = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (!n.attributes.normal) n.computeVertexNormals();
    return n;
  });
  let n = 0;
  for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let k = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, k);
    nor.set(g.attributes.normal.array, k);
    k += g.attributes.position.array.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

/** merge geometries that carry per-vertex tone (color) */
export function mergeColored(list) {
  const geos = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (!n.attributes.normal) n.computeVertexNormals();
    return n;
  });
  let n = 0;
  for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let k = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, k);
    nor.set(g.attributes.normal.array, k);
    if (g.attributes.color) col.set(g.attributes.color.array, k);
    else for (let i = 0; i < g.attributes.position.count; i++) col[k + i * 3] = 0.5;
    k += g.attributes.position.array.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

// ---- (the dark rework, Dec 7) the thirteen eggs' own ramps and materials ------------------------------------------
let darkDone = null;
/** the dark eggs' materials: ghosts, the hanged orc, silk, bone, the bell's brass, a warden's cloak, a berry, a crown */
export function darkEggMats() {
  if (darkDone) return darkDone;
  defineEggRamps();
  // the ghosts: pale silver-blue, lit from inside
  defineRamp('teggs.ghost', ['#2c3644', '#4a5a6c', '#6e8296', '#98acc0', '#c4d4e2', '#e8f0f6']);
  defineRamp('teggs.ghostDeep', ['#18202c', '#263242', '#3a4a5e', '#566a80']);
  // the Ashmaw's grey-green skin, their black hides
  defineRamp('teggs.orcSkin', ['#1b2117', '#283121', '#37422b', '#485535', '#5b6942', '#707e52']);
  defineRamp('teggs.orcHide', ['#0f0d0e', '#181415', '#221d1c', '#2e2725', '#3b322e', '#4a3f38']);
  // web wrap and old bone, both with blood on them
  defineRamp('teggs.silk', ['#38383c', '#525256', '#727274', '#959592', '#b8b6ae', '#d4d1c6']);
  defineRamp('teggs.bone', ['#3a372f', '#575146', '#776f61', '#988f7f', '#b8af9b', '#d2cab4']);
  defineRamp('teggs.blood', ['#1a0507', '#2e070b', '#47090e', '#621015', '#7e161b', '#9a2024']);
  // a warden's grey-green cloak and her pale face
  defineRamp('teggs.cloak', ['#131a16', '#1d2820', '#29382d', '#37493b', '#485b4b', '#5c705e']);
  defineRamp('teggs.face', ['#4a3c36', '#6e5a50', '#927a6c', '#b49c8a', '#cfb9a4', '#e2d0bc']);
  // a red berry, a leaf cap, cloth
  defineRamp('teggs.berry', ['#3a0a10', '#5e1018', '#8a1a22', '#b42a2c', '#d6463a', '#ee7456']);
  defineRamp('teggs.leafcap', ['#18230f', '#253618', '#354b21', '#47612b', '#5b7836']);
  defineRamp('teggs.cloth', ['#26211d', '#3d352e', '#574c41', '#726455', '#8c7d6b']);
  // pale birch for bows and arrows
  defineRamp('teggs.birch', ['#3c3832', '#5c564c', '#7e766a', '#a0978a', '#c2baaa', '#dcd5c6']);
  const V = (o) => makeVaryingMaterial({ ...SOLID, snow: 0, wet: 0, ...o });
  darkDone = {
    // (its own: the egg fades it in and out through uFadeY, a dither dissolve)
    ghost: V({ ramp: 'teggs.ghost', ramp2: 'teggs.ghostDeep', grain: 0.12, sunK: 0.2, skyK: 0.3, wrap: 0.5, lift: 0.25, outline: 0, speckle: 0, shadowRecv: 0, emissive: [0.42, 0.56, 0.74], emissiveDay: 0.4, emissiveNight: 0.85, glow: 0.55, fadeY: [-1e5, -1e5 - 1], __egg: 'ghost' }),
    // the same for the ghost wardens of the mark, who fade in and out (their own uFadeY)
    wraith: V({ ramp: 'teggs.ghost', ramp2: 'teggs.ghostDeep', grain: 0.12, sunK: 0.3, skyK: 0.35, wrap: 0.4, lift: 0.1, outline: 0.6, speckle: 0, shadowRecv: 0, emissive: [0.2, 0.28, 0.4], emissiveDay: 0.15, emissiveNight: 0.3, glow: 0.06, fadeY: [1e5 + 1, 1e5], __egg: 'wraith' }),
    orc: V({ ramp: 'teggs.orcSkin', ramp2: 'teggs.orcHide', grain: 0.4, mottle: 0.25, mottleScale: 3, wrap: 0.2, outline: 0.9 }),
    silk: V({ ramp: 'teggs.silk', ramp2: 'teggs.blood', grain: 0.45, mottle: 0.35, mottleScale: 4, wrap: 0.25, outline: 0.85 }),
    bone: V({ ramp: 'teggs.bone', ramp2: 'teggs.blood', grain: 0.4, mottle: 0.3, mottleScale: 3, wrap: 0.15, outline: 0.9 }),
    brass: V({ ramp: 'teggs.brass', ramp2: 'teggs.verdigris', grain: 0.28, sunK: 0.66, skyK: 0.28, wrap: 0.12, emissive: [0.2, 0.14, 0.04], emissiveDay: 0.1, emissiveNight: 0.16, glow: 0.12 }),
    iron: V({ ramp: 'teggs.ink', ramp2: 'teggs.rust', grain: 0.35, sunK: 0.5, skyK: 0.2, outline: 0.9 }),
    cloak: V({ ramp: 'teggs.cloak', ramp2: 'teggs.face', grain: 0.42, mottle: 0.2, mottleScale: 3, wrap: 0.25, outline: 0.9 }),
    birch: V({ ramp: 'teggs.birch', ramp2: 'teggs.ink', grain: 0.3, wrap: 0.15, outline: 0.8 }),
    berry: V({ ramp: 'teggs.berry', ramp2: 'teggs.leafcap', grain: 0.2, wrap: 0.3, lift: 0.05, outline: 0.8, emissive: [0.3, 0.04, 0.04], emissiveDay: 0, emissiveNight: 0.12, glow: 0.1 }),
    cloth: V({ ramp: 'teggs.cloth', ramp2: 'teggs.blood', grain: 0.45, mottle: 0.3, mottleScale: 4, wrap: 0.3, outline: 0.85 }),
    crown: V({ ramp: 'teggs.gilt', ramp2: 'teggs.verdigris', grain: 0.3, sunK: 0.6, skyK: 0.3, wrap: 0.1, flat: true, emissive: [0.36, 0.3, 0.12], emissiveDay: 0.1, emissiveNight: 0.4, glow: 0.3 }),
    // a hunter's eye: red, lit by itself
    eye: V({ ramp: 'teggs.berry', ramp2: 'teggs.blood', grain: 0.1, sunK: 0.3, skyK: 0.2, outline: 0.5, emissive: [0.9, 0.12, 0.08], emissiveDay: 0.5, emissiveNight: 1.0, glow: 0.8 }),
  };
  return darkDone;
}

/** per-vertex tone (0.5 + light) and blend on a geometry, non-indexed, ready to merge with mergeColored */
export function tint(g, light = 0, blend = 0) {
  const n = g.index ? g.toNonIndexed() : g;
  if (!n.attributes.normal) n.computeVertexNormals();
  const c = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < n.attributes.position.count; i++) {
    c[i * 3] = 0.5 + (typeof light === 'function' ? light(n.attributes.position.getX(i), n.attributes.position.getY(i), n.attributes.position.getZ(i)) : light);
    c[i * 3 + 1] = blend;
  }
  n.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  if (n.attributes.uv) n.deleteAttribute('uv');
  return n;
}

/** is hour h inside [a, b) on the 24 h clock (wrapping midnight) */
export function inHours(h, a, b) {
  return a <= b ? h >= a && h < b : h >= a || h < b;
}
