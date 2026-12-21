import * as THREE from 'three';
import { makeMaterial, makeVaryingMaterial } from '../../engine/material.js';
import { defineRamp } from '../../engine/palette.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { tube, vary, Builder } from '../../engine/geo.js';
import { Rng, vnoise } from '../../engine/noise.js';
import { A, shade, lathe } from './props-shapes.js';
import { SILVER, ARCHES, ARCH, BARRICADE, GREAT, BODIES, PALLETS, CRATE, DRAGS } from './hall-plan.js';

// Lanternhall's dressing (the dark rework, Dec 5; docs/tinywood/hall.md, STORY-gloam.md sections 4 and 6): the
// hamlet and its green as a wood-elf hall under siege. Pale carved pointed arches over the three open paths, moth
// banners (our own sign: a silver moth on deep green), the barricade of sharpened stakes across the south path with
// orc arrows stuck in it, the great lantern on the green (dead until the story's end), the dead under their cloaks,
// blood pools and drag marks, the wounded on pallets on the green, boarded windows on two houses. Also the shapes the
// silver lanterns and the beacon braziers are made of (props-lights.js).
//
// Everything static merges into the props' region builders (kit.b) on five paired materials, so the whole dressing
// costs a handful of draw calls. Original designs: nothing from any book or film.
//
//   hallMats()                         the materials (cached)
//   buildHall(ctx, M, kit)             -> the hall api (also HALL.current and window.__hall)
//   addSilverPost / addLanternCap / teardropGeo / addBrazier / flameGeo     the lanterns' and beacons' shapes
//
// The hall api: { greatLantern: { x, y, z, glass: [x, y, z], lit, armed, light(on) }, arches: [{ id, x, z, apex }],
//   barricade: { z, runs, gap }, spots: { pallets, crate, bodies }, stats() }

const TAU = Math.PI * 2;
const V3 = THREE.Vector3;
export const HALL = { current: null };

let mats = null;
export function hallMats() {
  if (mats) return mats;
  // pale carved wood (a bone-grey birch), silver, the banner's deep green and the moth's pale silver, the dead's
  // cloaks, blood, black iron and ash, skin and linen. Dark and cool to light and warm, as every ramp here.
  defineRamp('thall.pale', ['#343a3c', '#4c5354', '#687070', '#888f8c', '#a8aea8', '#c6cabf', '#dddfd2']);
  defineRamp('thall.silver', ['#30373f', '#4a535d', '#6b7680', '#909ba4', '#b6c0c7', '#d6dee3', '#eef2f4']);
  defineRamp('thall.banner', ['#0c1c16', '#11281e', '#183627', '#204632', '#2a583e', '#366b4b']);
  defineRamp('thall.moth', ['#4c5560', '#6d7883', '#909ba5', '#b2bcc4', '#d0d8dd', '#e9eef0']);
  defineRamp('thall.shroud', ['#191e1f', '#252c2d', '#333c3c', '#434e4d', '#55615f', '#697673']);
  defineRamp('thall.blood', ['#110304', '#1e0506', '#2e0709', '#40090c', '#540c10', '#6a1114']);
  defineRamp('thall.iron', ['#101216', '#181b21', '#22262d', '#2e333b', '#3c424b', '#4d545e']);
  defineRamp('thall.ash', ['#2c2c2e', '#3e3e40', '#535354', '#6a6a69', '#838280', '#9d9b97']);
  defineRamp('thall.skin', ['#4d3d3c', '#7b6661', '#a68f85', '#cab3a6', '#e4d2c3']);
  defineRamp('thall.linen', ['#565248', '#777262', '#989380', '#b6b19c', '#cfcbb6', '#e4e1cf']);
  defineRamp('thall.glass', ['#2a3540', '#3d4c5a', '#566979', '#748999', '#96abb9', '#bccdd7', '#dfeaf0']);
  defineRamp('thall.flame', ['#5d7f9c', '#86aecb', '#aed3ea', '#d0eaf8', '#eaf7fd', '#fbfeff']);
  const P2 = (o) => makeVaryingMaterial(o);
  const pairs = {
    pale: P2({ ramp: 'thall.pale', ramp2: 'thall.silver', grain: 0.3, mottle: 0.25, mottleScale: 3, pattern: 'streaks', patternSize: [0.3, 1.6], patternAmt: 0.3, sunK: 0.56, skyK: 0.26, outline: 0.9, lift: 0.03 }),
    banner: P2({ ramp: 'thall.banner', ramp2: 'thall.moth', grain: 0.3, mottle: 0.2, mottleScale: 4, wrap: 0.3, doubleSide: true, snow: 0, outline: 0.6, sunK: 0.52, skyK: 0.26, flutter: 0.05, windHeight: -0.6, lift: 0.04 }),
    shroud: P2({ ramp: 'thall.shroud', ramp2: 'thall.blood', grain: 0.45, mottle: 0.3, mottleScale: 5, wrap: 0.2, sunK: 0.5, skyK: 0.24, outline: 0.85 }),
    iron: P2({ ramp: 'thall.iron', ramp2: 'thall.ash', grain: 0.3, mottle: 0.3, mottleScale: 4, sunK: 0.62, skyK: 0.22, outline: 0.95 }),
    flesh: P2({ ramp: 'thall.skin', ramp2: 'thall.linen', grain: 0.2, mottle: 0.15, mottleScale: 5, wrap: 0.2, sunK: 0.54, skyK: 0.24, outline: 0.85 }),
  };
  const V = (real, blend, light = 0) => ({ isVirtual: true, real, blend, light, userData: real.userData });
  mats = {
    pale: V(pairs.pale, 0), silver: V(pairs.pale, 1),
    banner: V(pairs.banner, 0), moth: V(pairs.banner, 1),
    shroud: V(pairs.shroud, 0), blood: V(pairs.shroud, 1),
    iron: V(pairs.iron, 0), ash: V(pairs.iron, 1),
    skin: V(pairs.flesh, 0), linen: V(pairs.flesh, 1),
    // blood on the ground: flat, wet, no outline
    gore: makeMaterial({ ramp: 'thall.blood', grain: 0.35, mottle: 0.6, mottleScale: 6, ditherW: 0.45, sunK: 0.4, skyK: 0.3, outline: 0, speckle: 0, snow: 0, wet: 0.6, lift: -0.02, lampK: 0.7 }),
    pairs,
  };
  return mats;
}

// ---------------------------------------------------------------------------------------------
// the silver lanterns' and the beacons' shapes (props-lights.js)

/** a carved pale post that bows over like a fern's tip; returns the hook's local position */
export function addSilverPost(b, HM, P, h = 1.8, seed = 1) {
  const rng = new Rng(seed);
  const lean = rng.float(-0.04, 0.04);
  const hook = new V3(0.44, h + 0.04, 0);
  const pts = [new V3(0, -0.15, 0), new V3(lean, h * 0.5, 0), new V3(0.01, h - 0.05, 0), new V3(0.16, h + 0.2, 0), new V3(0.36, h + 0.2, 0), new V3(hook.x, hook.y, 0)];
  b.add(shade(tube(pts, (t) => 0.062 - 0.036 * t, 6), (x, y) => [0.05 * Math.sin(y * 9) + (y < 0.12 ? -0.1 : 0), 0]), HM.pale, P);
  // a leaf curl at the tip, two silver bands
  b.add(vary(new THREE.SphereGeometry(0.05, 6, 4).scale(1.5, 0.5, 0.8), 0.1, 0), HM.pale, A(P, hook.x + 0.03, hook.y + 0.02, 0, 0, 1, 0, -0.5));
  for (const t of [0.28, 0.82]) b.add(vary(new THREE.TorusGeometry(0.058 - 0.014 * t, 0.016, 4, 8).rotateX(Math.PI / 2), 0.06, 1), HM.pale, A(P, lean * t * 1.4, h * t, 0));
  return hook;
}

/** the little silver cap and ring a teardrop lantern hangs by (P: the glass's top) */
export function addLanternCap(b, HM, P, r = 0.15) {
  b.add(vary(new THREE.ConeGeometry(r * 0.5, r * 0.6, 6).translate(0, r * 0.2, 0), 0.08, 1), HM.pale, P);
  b.add(vary(new THREE.TorusGeometry(r * 0.2, r * 0.07, 3, 6).translate(0, r * 0.62, 0), 0.12, 1), HM.pale, P);
}

/** a teardrop of glass, its point up, centred on its belly (radius r) */
export function teardropGeo(r = 0.15) {
  const pts = [[0, -1.0], [0.5, -0.9], [0.86, -0.55], [1.0, -0.1], [0.92, 0.35], [0.66, 0.8], [0.36, 1.25], [0.14, 1.65], [0, 1.9]].map(([x, y]) => [x * r, y * r]);
  return lathe(pts, 10);
}

/** a beacon brazier: an iron bowl of coals on a carved pale stand; returns the flame's local position [x, y, z] */
export function addBrazier(b, HM, P, s = 1) {
  // three legs that cross and flare into a cradle
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.3, c = Math.cos(a), sn = Math.sin(a);
    const pts = [new V3(c * 0.4, -0.1, sn * 0.4), new V3(c * 0.16, 0.45, sn * 0.16), new V3(-c * 0.04, 0.8, -sn * 0.04), new V3(c * 0.2, 1.08, sn * 0.2), new V3(c * 0.36, 1.2, sn * 0.36)].map((p) => p.multiplyScalar(s));
    b.add(shade(tube(pts, (t) => (0.055 - 0.02 * t) * s, 5), (x, y) => [0.05 * Math.sin(y * 12), 0]), HM.pale, P);
    b.add(vary(new THREE.SphereGeometry(0.045 * s, 5, 4).scale(1, 1.6, 1), 0.1, 1), HM.pale, A(P, c * 0.37 * s, 1.24 * s, sn * 0.37 * s));
  }
  b.add(vary(new THREE.TorusGeometry(0.1 * s, 0.03 * s, 4, 8).rotateX(Math.PI / 2), 0.06, 1), HM.pale, A(P, 0, 0.72 * s, 0));
  // the bowl (black iron, a hammered rim) and its coals
  const bowl = lathe([[0.06, 1.0], [0.22, 1.02], [0.36, 1.1], [0.43, 1.22], [0.45, 1.33], [0.41, 1.33], [0.36, 1.24], [0.2, 1.16], [0, 1.15]].map(([r, y]) => [r * s, y * s]), 12);
  b.add(shade(bowl, (x, y, z) => [0.06 * Math.sin(Math.atan2(z, x) * 6) + (y > 1.3 * s ? 0.12 : 0), 0]), HM.iron, P);
  b.add(shade(new THREE.SphereGeometry(0.36 * s, 8, 4, 0, TAU, 0, Math.PI / 2).scale(1, 0.3, 1).translate(0, 1.24 * s, 0), (x, y, z) => [(vnoise(x * 30, z * 30, 71) - 0.5) * 0.4, 1]), HM.iron, P);
  return [0, 1.33 * s, 0];
}

/** a beacon's flame: a tall teardrop with a lick to one side, its foot at y 0 (about 0.75 m tall at s 1) */
export function flameGeo(s = 1) {
  const g = lathe([[0, 0], [0.2, 0.04], [0.3, 0.16], [0.28, 0.32], [0.18, 0.5], [0.08, 0.66], [0, 0.78]].map(([r, y]) => [r * s, y * s]), 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / s;
    p.setX(i, p.getX(i) + 0.06 * s * Math.sin(y * 5) * y);
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------------------------
// the hall

export function buildHall(ctx, M, kit) {
  const { scene, engine, world, layout: L } = ctx;
  const HM = hallMats();
  const rng = new Rng(7717);
  const H = (x, z) => kit.H(x, z);

  // ---- moth banners: a long leaf-tailed cloth on a silver rod, a silver moth on deep green (both faces) ----
  function addBanner(b, P, w = 0.56, h = 1.45) {
    const g = new THREE.PlaneGeometry(w, h, 4, 6).translate(0, -h / 2, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      // a swallow tail cut like a leaf's two points
      const x = p.getX(i), y = p.getY(i);
      if (y < -h + 0.01) p.setY(i, y + (1 - Math.abs(x) / (w / 2)) * 0.3);
    }
    b.add(shade(g, (x, y) => [0.04 * Math.sin(y * 9) - (Math.abs(x) > w * 0.42 ? -0.12 : 0), Math.abs(x) > w * 0.42 ? 0.6 : 0]), HM.banner, P);
    for (const f of [1, -1]) {
      const z = 0.012 * f;
      // the moth: a slim body, two upper wings swept up and out, two small lower wings, two feelers
      b.add(vary(new THREE.CircleGeometry(1, 6).scale(0.028, 0.15, 1).translate(0, -h * 0.4, z), 0.1, 1), HM.banner, P);
      for (const sd of [1, -1]) {
        b.add(vary(new THREE.CircleGeometry(1, 7).scale(0.16, 0.085, 1).rotateZ(sd * 0.55).translate(sd * 0.13, -h * 0.4 + 0.1, z), 0.06, 1), HM.banner, P);
        b.add(vary(new THREE.CircleGeometry(1, 6).scale(0.095, 0.06, 1).rotateZ(-sd * 0.5).translate(sd * 0.09, -h * 0.4 - 0.08, z), -0.04, 1), HM.banner, P);
        b.add(vary(new THREE.PlaneGeometry(0.014, 0.12).rotateZ(-sd * 0.5).translate(sd * 0.04, -h * 0.4 + 0.2, z), 0.1, 1), HM.banner, P);
      }
    }
    // the rod and its two leaf ends
    b.add(vary(new THREE.CylinderGeometry(0.02, 0.02, w + 0.16, 5).rotateZ(Math.PI / 2), 0.08, 1), HM.pale, P);
    for (const sd of [1, -1]) b.add(vary(new THREE.SphereGeometry(0.035, 5, 4).scale(1.6, 0.8, 0.8), 0.14, 1), HM.pale, A(P, sd * (w / 2 + 0.1), 0, 0));
  }

  // ---- the pointed arches over the paths ----
  const arches = [];
  for (const a of ARCHES) {
    const l = Math.hypot(a.dx, a.dz), px = -a.dz / l, pz = a.dx / l;
    const ry = Math.atan2(-pz, px);
    const y = Math.min(H(a.x + px * ARCH.half, a.z + pz * ARCH.half), H(a.x - px * ARCH.half, a.z - pz * ARCH.half)) - 0.05;
    const b = kit.b(a.x, a.z);
    const P = A(null, a.x, y, a.z, ry);
    const W = ARCH.half, AP = ARCH.apex, SH = ARCH.shoulder;
    for (const sd of [1, -1]) {
      // the leg and its curve to the point (an ogive: the two arcs meet in a point)
      const pts = [[W, -0.25], [W, 1.2], [W, SH], [W * 0.9, SH + 0.75], [W * 0.62, SH + 1.4], [W * 0.26, AP - 0.24], [0, AP]].map(([x, yy]) => new V3(sd * x, yy, 0));
      b.add(shade(tube(pts, (t) => 0.13 - 0.06 * t, 7), (x, yy) => [0.06 * Math.sin(yy * 7 + 0.6) + (yy < 0.2 ? -0.1 : 0), 0]), HM.pale, P);
      // a thinner inner rib (tracery) a hand inside the big one, joined by three leaf struts
      const rib = [[W - 0.3, 1.5], [W - 0.3, SH], [W * 0.68, SH + 0.72], [W * 0.42, SH + 1.2], [0.0, AP - 0.62]].map(([x, yy]) => new V3(sd * x, yy, 0));
      b.add(vary(tube(rib, 0.04, 5), 0.08, 0), HM.pale, P);
      // the foot: a carved plinth and a silver band
      b.add(shade(new THREE.CylinderGeometry(0.15, 0.24, 0.5, 8).translate(0, 0.1, 0), (x, yy, z) => [0.07 * Math.sin(Math.atan2(z, x) * 5), 0]), HM.pale, A(P, sd * W, 0, 0));
      b.add(vary(new THREE.TorusGeometry(0.135, 0.026, 4, 9).rotateX(Math.PI / 2), 0.08, 1), HM.pale, A(P, sd * W, 1.25, 0));
      // leaf buds up the outside of the curve (crockets)
      for (const [x, yy, rz] of [[W * 0.98, SH + 0.5, 0.5], [W * 0.78, SH + 1.2, 0.9], [W * 0.46, SH + 1.72, 1.2]]) {
        b.add(vary(new THREE.SphereGeometry(0.09, 6, 4).scale(0.55, 1.5, 0.5), 0.1, 0), HM.pale, A(P, sd * (x + 0.1), yy + 0.06, 0, 0, 1, 0, -sd * rz * 0.6));
      }
      const [wx, wz] = [a.x + px * sd * W, a.z + pz * sd * W];
      kit.collide({ x: wx, z: wz, r: 0.2 });
      kit.pool({ x: wx, z: wz, rx: 0.34, rz: 0.34, strength: 0.7 });
    }
    // the point: a tall leaf finial, a silver moth under it on both faces
    b.add(vary(new THREE.SphereGeometry(0.12, 6, 5).scale(0.6, 2.4, 0.45), 0.12, 0), HM.pale, A(P, 0, AP + 0.2, 0));
    for (const f of [1, -1]) for (const sd of [1, -1]) {
      b.add(vary(new THREE.SphereGeometry(0.1, 6, 4).scale(1.7, 0.8, 0.25), 0.16, 1), HM.pale, A(P, sd * 0.15, AP - 0.3, f * 0.07, 0, 1, 0, sd * 0.5));
    }
    // a moth banner on the right leg, facing out along the path
    addBanner(b, A(P, W - 0.02, SH + 0.35, 0.16), 0.5, 1.3);
    addBanner(b, A(P, -W + 0.02, SH + 0.35, -0.16, Math.PI), 0.5, 1.3);
    arches.push({ id: a.id, x: a.x, z: a.z, y, ry, apex: [a.x, y + AP - 0.62, a.z] });
  }

  // ---- the barricade of sharpened stakes across the south path ----
  const colliders = [];
  {
    const z0 = BARRICADE.z;
    const arrow = (b, x, y, z, ry, rx, len = 0.62) => {
      // an orc arrow: a black shaft, ragged red fletching
      const P = A(null, x, y, z, ry, 1, rx, 0);
      b.add(vary(new THREE.CylinderGeometry(0.013, 0.013, len, 4).translate(0, len / 2, 0), -0.1, 0), HM.iron, P);
      for (let k = 0; k < 3; k++) b.add(vary(new THREE.PlaneGeometry(0.07, 0.17).translate(0.04, len - 0.1, 0).rotateY((k / 3) * TAU), 0.1, 1), HM.shroud, P);
    };
    BARRICADE.runs.forEach(([x0, x1], ri) => {
      const cx = (x0 + x1) / 2, len = x1 - x0;
      const b = kit.b(cx, z0);
      const y = H(cx, z0);
      // the rail: a rough log on crossed legs
      const railY = 0.78;
      b.add(shade(new THREE.CylinderGeometry(0.11, 0.12, len + 0.3, 7).rotateZ(Math.PI / 2), (x, yy, z) => [(vnoise(x * 5, z * 9 + yy * 9, 31) - 0.5) * 0.2, 0]), M.bark, A(null, cx, y + railY, z0));
      for (const ex of [x0 + 0.12, x1 - 0.12]) {
        for (const sg of [1, -1]) b.add(vary(new THREE.CylinderGeometry(0.07, 0.09, 1.5, 6).translate(0, 0.62, 0), -0.04, 0), M.bark, A(null, ex, H(ex, z0), z0 - sg * 0.02, 0, 1, sg * 0.62, 0));
      }
      // the stakes: through the rail, their sharpened ends out and up to the south, every one a little different
      const n = Math.round(len / 0.36);
      for (let i = 0; i < n; i++) {
        const x = x0 + 0.22 + (i / Math.max(1, n - 1)) * (len - 0.44) + rng.float(-0.05, 0.05);
        const tilt = (i % 2 ? 0.95 : 0.62) + rng.float(-0.1, 0.1);
        const sl = 2.0 + rng.float(-0.25, 0.3);
        const P = A(null, x, H(x, z0) + railY - Math.cos(tilt) * sl * 0.45, z0 - Math.sin(tilt) * sl * 0.45, rng.float(-0.12, 0.12), 1, tilt, 0);
        b.add(shade(new THREE.CylinderGeometry(0.06, 0.075, sl - 0.36, 6).translate(0, (sl - 0.36) / 2, 0), (xx, yy, zz) => [(vnoise(yy * 6 + i, zz * 20, 33) - 0.5) * 0.16, 0]), M.bark, P);
        // the cut point: pale wood, the tip darkened in a fire
        b.add(shade(new THREE.ConeGeometry(0.06, 0.36, 6).translate(0, sl - 0.18, 0), (xx, yy) => [yy > sl - 0.1 ? -0.3 : 0.06, 0]), M.wood, P);
      }
      // lashings on the rail
      for (let i = 0; i < 3; i++) b.add(vary(new THREE.TorusGeometry(0.125, 0.025, 4, 8).rotateY(Math.PI / 2), 0.06, 1), M.sack, A(null, x0 + (len * (i + 0.5)) / 3, y + railY, z0));
      // orc arrows stuck in the rail and the stakes (shot from the south), and a few short in the moss
      const na = ri === 0 ? 7 : 2;
      for (let i = 0; i < na; i++) {
        const x = x0 + 0.3 + rng.float(0, len - 0.6);
        arrow(b, x, H(x, z0) + railY + rng.float(-0.05, 0.3), z0 + 0.12 + rng.float(0, 0.5), rng.float(-0.3, 0.3), 1.15 + rng.float(-0.25, 0.3));
      }
      for (let i = 0; i < (ri === 0 ? 6 : 1); i++) {
        const x = x0 + rng.float(0, len), z = z0 + rng.float(1.0, 2.6);
        arrow(b, x, H(x, z) - 0.12, z, rng.float(-0.4, 0.4), 0.35 + rng.float(-0.15, 0.25));
      }
      const c = { x: cx, z: z0 + 0.25, hw: len / 2 + 0.05, hd: 0.5, ry: 0, kind: 'barricade' };
      kit.collide(c);
      colliders.push(c);
      kit.pool({ x: cx, z: z0 + 0.3, rx: len / 2 + 0.3, rz: 0.9, box: true, strength: 0.7 });
    });
    // two arrows in the gap's posts and a dropped orc shield? no: a black cleaver left in the rail's end
    const gx = BARRICADE.gap[0] - 0.2;
    const b = kit.b(gx, z0);
    b.add(vary(new THREE.BoxGeometry(0.05, 0.5, 0.26).translate(0, 0.25, 0), 0.04, 0), HM.iron, A(null, gx, H(gx, z0) + 0.86, z0 + 0.05, 0.4, 1, 0.5, 0.3));
    b.add(vary(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 5).translate(0, 0.66, 0), 0, 0), M.bark, A(null, gx, H(gx, z0) + 0.86, z0 + 0.05, 0.4, 1, 0.5, 0.3));
  }

  // ---- blood: pools and drag marks (flat on the moss), with the ground cover cleared under the big ones ----
  const goreB = kit.b(GREAT.x, GREAT.z);
  function pool(x, z, r, seed = 1, stretch = 1, ry = 0) {
    const seg = 22;
    const g = new THREE.CircleGeometry(1, seg).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const c = Math.cos(ry), s = Math.sin(ry);
    for (let i = 0; i < p.count; i++) {
      let lx = p.getX(i), lz = p.getZ(i);
      const a = Math.atan2(lz, lx);
      const k = i === 0 ? 0 : r * (0.7 + 0.55 * vnoise(Math.cos(a) * 1.6 + seed * 3.1, Math.sin(a) * 1.6 - seed, 57));
      lx = Math.cos(a) * k * stretch;
      lz = Math.sin(a) * k;
      const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
      p.setXYZ(i, wx, H(wx, wz) + 0.035, wz);
    }
    g.computeVertexNormals();
    goreB.add(shade(g, (xx, yy, zz) => [(vnoise(xx * 7, zz * 7, 59) - 0.5) * 0.3 - 0.05, 0]), HM.gore, null);
    if (r > 0.3) kit.footprint({ x, z, r: r * 0.8 });
  }
  for (const d of DRAGS) {
    const [ax, az] = d.from, [bx, bz] = d.to;
    const len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(-(bz - az), bx - ax);
    const n = Math.ceil(len / 0.42);
    pool(ax, az, 0.62, ax * 3 + az, 1.2, ry); // where they fell
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (rng.chance(0.14)) continue; // the smear breaks
      const wob = (vnoise(t * 5 + ax, az, 61) - 0.5) * 0.5;
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      const x = ax + (bx - ax) * t + nx * wob, z = az + (bz - az) * t + nz * wob;
      pool(x, z, d.w * (1 - 0.45 * t) * rng.float(0.75, 1.15), i * 7 + ax, 2.1, ry);
      // heel scuffs and spatter either side
      if (rng.chance(0.5)) pool(x + nx * rng.float(0.3, 0.55) * (rng.chance(0.5) ? 1 : -1), z + nz * rng.float(0.3, 0.55), 0.09 + rng.float(0, 0.08), i * 13, 1.4, ry);
    }
  }

  // ---- the dead under their cloaks ----
  const CLOAK = [0, -0.14, 0.12];
  function addBody(x, z, ry, len, tone, seed) {
    const b = kit.b(x, z);
    const y = H(x, z);
    const P = A(null, x, y, z, ry);
    const L = 1.3 * len; // an elf lying down
    const sx = rng.float(-0.06, 0.06), sz = rng.float(-0.1, 0.25) * L; // where the blood has come through
    // a body lying along z under a cloak: sections from the feet (-z) to the head (+z), [t, half width, height]
    const KEYS = [[0, 0.08, 0.05], [0.04, 0.12, 0.13], [0.12, 0.13, 0.1], [0.34, 0.17, 0.13], [0.48, 0.22, 0.16], [0.68, 0.27, 0.2],
      [0.78, 0.24, 0.17], [0.85, 0.14, 0.12], [0.92, 0.13, 0.17], [0.98, 0.09, 0.1], [1, 0.03, 0.03]];
    const NS = 26, NA = 7, pos = [], idx = [];
    for (let i = 0; i <= NS; i++) {
      const t = i / NS;
      let k = 0;
      while (k < KEYS.length - 2 && KEYS[k + 1][0] < t) k++;
      const f = THREE.MathUtils.smoothstep(t, KEYS[k][0], KEYS[k + 1][0]);
      const w = len * (KEYS[k][1] + (KEYS[k + 1][1] - KEYS[k][1]) * f), h = len * (KEYS[k][2] + (KEYS[k + 1][2] - KEYS[k][2]) * f);
      const pz = (t - 0.5) * L;
      const hem = w * 1.3 + 0.07 + 0.06 * vnoise(pz * 4 + seed, 3, 65); // the cloak pools out flat round the body
      pos.push(-hem, 0.012, pz);
      for (let a = 0; a <= NA; a++) {
        const an = Math.PI * (1 - a / NA);
        pos.push(w * Math.cos(an), 0.02 + h * Math.max(0, Math.sin(an)) ** 0.75 + 0.012 * vnoise(pz * 9 + seed, a * 1.7, 63), pz);
      }
      pos.push(hem, 0.012, pz);
    }
    const NC = NA + 3;
    for (let i = 0; i < NS; i++) for (let a = 0; a < NC - 1; a++) {
      const q = i * NC + a;
      idx.push(q, q + NC, q + 1, q + 1, q + NC, q + NC + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    b.add(shade(g, (px, py, pz) => {
      const d = Math.hypot(px - sx, (pz - sz) * 0.8);
      const bl = 1 - THREE.MathUtils.smoothstep(d, 0.05, 0.17 + 0.08 * vnoise(px * 9 + seed, pz * 9, 67));
      return [CLOAK[tone % 3] + 0.06 * Math.sin(px * 26 + pz * 5) - 0.1 * (py < 0.03 ? 1 : 0) - 0.12 * bl, bl];
    }), HM.shroud, P);
    // boots out from under the hem, a pale hand out at one side
    for (const sd of [1, -1]) b.add(vary(new THREE.SphereGeometry(0.06, 6, 5).scale(0.8, 0.9, 1.7), -0.05, 0), M.bark, A(P, sd * 0.07 * len, 0.06, -0.52 * L, sd * 0.25));
    if (seed % 2) {
      b.add(vary(new THREE.SphereGeometry(0.045, 6, 4).scale(1.5, 0.5, 1), 0.02, 0), HM.skin, A(P, 0.4 * len, 0.035, 0.1 * L, 0.5));
      b.add(vary(new THREE.CylinderGeometry(0.026, 0.03, 0.18, 5).rotateZ(Math.PI / 2), -0.02, 0), HM.skin, A(P, 0.3 * len, 0.04, 0.09 * L));
    }
    // a lock of hair out at the head's end
    if (seed % 3 === 0) b.add(vary(new THREE.SphereGeometry(0.09, 6, 4).scale(1.2, 0.3, 1.3), -0.1, 0), M.seedDark, A(P, 0.03, 0.03, 0.52 * L));
    const c = Math.cos(ry), s = Math.sin(ry);
    pool(x + (sx + 0.3) * c + sz * s, z - (sx + 0.3) * s + sz * c, 0.3 + rng.float(0, 0.18), seed * 5, 1.3, ry + 0.4);
    kit.footprint({ x, z, r: 0.6 * L });
    kit.pool({ x, z, rx: 0.45, rz: 0.6 * L, ry, strength: 0.7 });
  }
  BODIES.forEach(([x, z, ry, len, tone], i) => addBody(x, z, ry, len, tone, i + 1));
  // (the leftovers, Dec 7) after the dawn the dead are laid under pale linen shrouds (cover(true), the story's 'after').
  // One sheet per body, draped over its shape to the ground, folds along its length; hidden until then.
  const shrouds = (() => {
    const sb = new Builder();
    BODIES.forEach(([x, z, ry, len], i) => {
      const L = 1.3 * len, W = 0.5 * len + 0.16, D = L + 0.3;
      const g = new THREE.PlaneGeometry(W, D, 12, 20).rotateX(-Math.PI / 2);
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const px = p.getX(k), pz = p.getZ(k);
        const u = Math.abs(px) / (W / 2), v = pz / (D / 2); // v: -1 the feet, 1 the head
        // a rounded body under it, the chest highest, the head a separate lump, the feet a pair of points, the hem on
        // the ground, folds running down the length (narrow, so three laid side by side read as three)
        const along = Math.max(0, 1 - Math.pow(Math.abs(v * 1.06), 5));
        const chest = 0.7 + 0.3 * Math.sin((v + 0.25) * 2.4);
        const round = Math.sqrt(Math.max(0, 1 - u * u));
        let h = (0.07 + 0.19 * chest * len) * round * along;
        const hv = (v - 0.8) / 0.16, head = Math.max(0, 1 - hv * hv - u * u * 2.2);
        h = Math.max(h * (v > 0.66 ? 0.55 : 1), 0.2 * len * Math.sqrt(head));
        const fv = (v + 0.86) / 0.1, feet = Math.max(0, 1 - fv * fv - Math.pow((u - 0.42) / 0.3, 2));
        h += 0.07 * feet;
        p.setY(k, 0.012 + h + 0.022 * Math.sin(px * 24 + i * 1.7 + v * 2) * round * along);
      }
      g.computeVertexNormals();
      const y = H(x, z);
      sb.add(vary(g, -0.2 + 0.05 * (i % 3), 1), HM.pairs.flesh, A(null, x, y, z, ry)); // (the real material: linen is its second ramp; held down a tone so the dawn does not blow it white)
    });
    const group = sb.build({ name: 'hall:shrouds' });
    group.visible = false;
    scene.add(group);
    return group;
  })();
  // what they dropped: a leaf helm on its side, a snapped spear, a bow
  {
    const b = kit.b(GREAT.x, GREAT.z);
    const hx = 15.1, hz = 16.9;
    b.add(vary(new THREE.SphereGeometry(0.16, 8, 5, 0, TAU, 0, Math.PI / 2).scale(1, 1.1, 1.15), 0.08, 1), HM.pale, A(null, hx, H(hx, hz) + 0.1, hz, 0.7, 1, 1.3, 0.3));
    b.add(vary(new THREE.SphereGeometry(0.05, 5, 4).scale(0.5, 2.6, 1.2), 0.16, 1), HM.pale, A(null, hx + 0.12, H(hx, hz) + 0.16, hz + 0.1, 0.7, 1, 1.3, 0.3));
    for (const [sx, sz, sry, sl] of [[13.4, 13.3, 0.4, 0.9], [13.9, 13.75, 2.2, 0.7], [16.0, 20.6, 1.3, 1.5]]) {
      const yy = H(sx, sz) + 0.04;
      b.add(vary(new THREE.CylinderGeometry(0.02, 0.02, sl, 5).rotateZ(Math.PI / 2), 0.05, 0), HM.pale, A(null, sx, yy, sz, sry));
    }
    b.add(vary(new THREE.SphereGeometry(0.03, 4, 5).scale(1, 0.6, 5), 0.14, 1), HM.pale, A(null, 16.0 + Math.cos(1.3) * 0.85, H(16.0, 20.6) + 0.05, 20.6 - Math.sin(1.3) * 0.85, 1.3 + Math.PI / 2));
    pool(13.6, 13.5, 0.4, 91, 1.3, 0.3);
  }

  // ---- the wounded on pallets on the green, and the arrow crate ----
  const near = (x, z, r) => {
    for (let k = 0; k < 60; k++) {
      const a = k * 2.39996, d = (Math.sqrt(k) / Math.sqrt(60)) * 2.6;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (kit.free(px, pz, r, 0.1)) return [px, pz];
    }
    return [x, z];
  };
  const pallets = [];
  PALLETS.forEach(([x0, z0, ry], i) => {
    const [x, z] = near(x0, z0, 0.7);
    const b = kit.b(x, z);
    const y = H(x, z);
    const P = A(null, x, y, z, ry);
    // a straw pallet, a linen sheet, a rolled cloak for a pillow
    b.add(shade(new THREE.BoxGeometry(0.78, 0.12, 1.9, 3, 1, 5).translate(0, 0.06, 0), (px, py, pz) => [(vnoise(px * 12, pz * 12, 73) - 0.5) * 0.2, 1]), M.sack, P);
    b.add(vary(new THREE.CylinderGeometry(0.11, 0.11, 0.56, 7).rotateZ(Math.PI / 2), -0.05, 0), HM.shroud, A(P, 0, 0.2, 0.76));
    // the one lying on it: a blanket over the body, the head out, a bandage round the brow, blood through the linen
    const g = new THREE.SphereGeometry(1, 10, 6).scale(0.3, 0.17, 0.74).translate(0, 0.2, -0.12);
    b.add(shade(g, (px, py, pz) => {
      const d = Math.hypot(px - 0.08, pz - 0.1 - i * 0.2);
      const bl = 1 - THREE.MathUtils.smoothstep(d, 0.06, 0.22);
      return [0.04 * Math.sin(pz * 16) - 0.1 * bl, 1];
    }), HM.skin, P);
    b.add(vary(new THREE.SphereGeometry(0.1, 8, 6).scale(0.95, 0.85, 1.1), 0.02, 0), HM.skin, A(P, 0, 0.3, 0.72));
    b.add(vary(new THREE.TorusGeometry(0.094, 0.028, 4, 8).rotateX(Math.PI / 2 - 0.3), 0.1, 1), HM.skin, A(P, 0, 0.33, 0.74));
    b.add(vary(new THREE.SphereGeometry(0.1, 7, 4).scale(1.1, 0.5, 1.2), -0.06, 0), i ? M.seedDark : M.straw, A(P, 0, 0.3, 0.82));
    // the blood that came through the blanket (the shroud's second ramp), and a bowl of red water beside the pallet
    b.add(vary(new THREE.SphereGeometry(0.11, 7, 4).scale(1.2, 0.3, 1.4), 0, 1), HM.shroud, A(P, 0.08, 0.36, -0.02 - i * 0.2));
    b.add(vary(new THREE.CylinderGeometry(0.14, 0.1, 0.09, 8), 0.04, 0), M.wood, A(P, 0.62, 0.05, 0.3));
    b.add(vary(new THREE.CircleGeometry(0.12, 8).rotateX(-Math.PI / 2), 0.05, 1), HM.shroud, A(P, 0.62, 0.1, 0.3));
    kit.footprint({ x, z, r: 0.9 });
    kit.pool({ x, z, rx: 0.6, rz: 1.1, ry, box: true, strength: 0.7 });
    // where Bramble kneels: at the pallet's side, facing it
    const c = Math.cos(ry), s = Math.sin(ry);
    pallets.push({ x, z, ry, side: { x: x - 0.82 * c, z: z + 0.82 * s }, y });
  });
  let crate;
  {
    const [x, z] = near(CRATE.x, CRATE.z, 0.5);
    const b = kit.b(x, z);
    const y = H(x, z);
    const P = A(null, x, y, z, 0.5);
    // an open pale chest of arrows, the fletchings up, and two full quivers leaning on it
    b.add(shade(new THREE.BoxGeometry(0.8, 0.5, 0.52).translate(0, 0.25, 0), (px, py) => [0.05 * Math.sin(py * 26), 0]), HM.pale, P);
    for (const yy of [0.1, 0.42]) b.add(vary(new THREE.BoxGeometry(0.84, 0.05, 0.56), 0.1, 1), HM.pale, A(P, 0, yy, 0));
    for (let i = 0; i < 14; i++) {
      const ax = rng.float(-0.3, 0.3), az = rng.float(-0.18, 0.18);
      const AP = A(P, ax, 0.4, az, rng.float(0, TAU), 1, rng.float(-0.12, 0.12), rng.float(-0.12, 0.12));
      b.add(vary(new THREE.CylinderGeometry(0.01, 0.01, 0.4, 4).translate(0, 0.2, 0), 0.06, 0), HM.pale, AP);
      b.add(vary(new THREE.SphereGeometry(0.03, 4, 4).scale(0.7, 2.2, 0.7), 0.2, 1), HM.skin, A(AP, 0, 0.36, 0));
    }
    for (const sd of [1, -1]) {
      const QP = A(P, sd * 0.56, 0, 0.1, 0, 1, 0, -sd * 0.28);
      b.add(vary(new THREE.CylinderGeometry(0.09, 0.075, 0.7, 7).translate(0, 0.35, 0), 0, 0), M.bark, QP);
      b.add(vary(new THREE.SphereGeometry(0.07, 5, 4).scale(1, 1.6, 1), 0.2, 1), HM.skin, A(QP, 0, 0.78, 0));
    }
    kit.collide({ x, z, r: 0.5 });
    kit.pool({ x, z, rx: 0.75, rz: 0.6, strength: 0.7 });
    crate = { x, y, z, stand: { x: x - 0.75, z: z + 0.7 } };
  }

  // ---- boarded windows on two houses (the home and the honey cottages) ----
  let boarded = 0;
  {
    const wins = ctx.modules?.buildings?.windows || [];
    for (const w of wins) {
      if (w.house !== 'home' && w.house !== 'honey') continue;
      if (w.elder) continue;
      const b = kit.b(w.x, w.z);
      const r = w.r || 0.3;
      const P = A(null, w.x, w.y, w.z, w.ry);
      const k = boarded % 2 ? -1 : 1;
      for (const [yy, rz, lw] of [[0.42, 0.2 * k, 2.5], [-0.05, -0.14 * k, 2.7], [-0.5, 0.1 * k, 2.4]]) {
        b.add(shade(new THREE.BoxGeometry(r * lw, r * 0.4, 0.06), (px) => [0.05 * Math.sin(px * 30) - 0.02, 0]), yy > 0 ? M.woodDry : M.wood, A(P, 0, yy * r, 0.09, 0, 1, 0, rz));
        for (const sd of [1, -1]) b.add(vary(new THREE.SphereGeometry(0.025, 4, 3), 0, 0), HM.iron, A(P, sd * r * lw * 0.42 * Math.cos(rz), yy * r + sd * r * lw * 0.42 * Math.sin(rz), 0.13));
      }
      boarded++;
    }
  }

  // ---- the great lantern on the green: a tall carved post, a great teardrop of glass in a silver cradle. Dead and
  // dark until the story's end (greatLantern.light(true)) ----
  const greatLantern = (() => {
    const x = GREAT.x, z = GREAT.z;
    const y = H(x, z) - 0.05;
    const b = kit.b(x, z);
    const P = A(null, x, y, z, 0.4);
    const ph = GREAT.post;
    // the post: a thick pale trunk carved in a slow spiral, three roots at its foot, silver collars
    b.add(shade(tube([new V3(0, -0.3, 0), new V3(0.03, ph * 0.4, 0), new V3(-0.02, ph * 0.8, 0), new V3(0, ph, 0)], (t) => 0.24 - 0.11 * t, 9), (px, py, pz) => [0.08 * Math.sin(py * 5 + Math.atan2(pz, px) * 2), 0]), HM.pale, P);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5, c = Math.cos(a), s = Math.sin(a);
      b.add(vary(tube([new V3(c * 0.95, -0.15, s * 0.95), new V3(c * 0.5, 0.12, s * 0.5), new V3(c * 0.2, 0.7, s * 0.2)], (t) => 0.1 + 0.07 * t, 6), -0.03, 0), HM.pale, P);
    }
    for (const [yy, rr] of [[1.3, 0.225], [3.3, 0.18]]) b.add(vary(new THREE.TorusGeometry(rr, 0.04, 4, 10).rotateX(Math.PI / 2), 0.08, 1), HM.pale, A(P, 0, yy, 0));
    // a crossbar with two moth banners
    b.add(vary(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 5).rotateZ(Math.PI / 2), 0.04, 0), HM.pale, A(P, 0, 3.55, 0));
    addBanner(b, A(P, 0.66, 3.5, 0.02), 0.52, 1.5);
    addBanner(b, A(P, -0.66, 3.5, 0.02), 0.52, 1.5);
    // the cradle: three leaf arms that open round the glass and close in a point over it
    const gy = GREAT.glass;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU, c = Math.cos(a), s = Math.sin(a);
      const pts = [[0.05, ph - 0.1], [0.5, ph + 0.18], [0.72, gy - 0.1], [0.66, gy + 0.5], [0.36, gy + 1.0], [0.06, gy + 1.34]].map(([r, yy]) => new V3(c * r, yy, s * r));
      b.add(vary(tube(pts, (t) => 0.06 - 0.03 * t, 5), 0.1, 1), HM.pale, P);
    }
    b.add(vary(new THREE.SphereGeometry(0.1, 6, 5).scale(0.6, 2.6, 0.6), 0.16, 1), HM.pale, A(P, 0, gy + 1.55, 0));
    b.add(vary(new THREE.CylinderGeometry(0.34, 0.16, 0.22, 8), 0.02, 1), HM.pale, A(P, 0, gy - 0.58, 0));
    kit.collide({ x, z, r: 0.34 });
    kit.pool({ x, z, rx: 0.8, rz: 0.8, strength: 0.8 });
    // the glass: two meshes, the dead one and the lit one (only one shows)
    const geo = teardropGeo(0.52).translate(0, gy, 0).applyMatrix4(P);
    const glass = { ramp: 'thall.glass', grain: 0.1, mottle: 0.25, mottleScale: 6, sunK: 0.7, skyK: 0.36, wrap: 0.1, outline: 0.6, speckle: 0.2, snow: 0, wet: 0 };
    const dead = new THREE.Mesh(geo, makeMaterial({ ...glass, lift: -0.06 }));
    const lit = new THREE.Mesh(geo, makeMaterial({ ...glass, lift: 0.1, emissive: [0.62 * 1.25, 0.8 * 1.25, 1.0 * 1.25], emissiveDay: 0.7, emissiveNight: 1, glow: 1.15 }));
    dead.name = 'thall:greatLantern:dead';
    lit.name = 'thall:greatLantern:lit';
    for (const m of [dead, lit]) {
      m.layers.enable(LAYER_SHADOW);
      scene.add(m);
    }
    lit.visible = false;
    const gp = new V3(0, gy, 0).applyMatrix4(P);
    const lamp = engine.addLight({ pos: [gp.x, gp.y - 0.4, gp.z], radius: 14, color: SILVER.hex, intensity: 4.2, flicker: 'breath', flickerAmt: 0.12, on: false });
    const state = { on: false };
    const api = {
      x, y, z, glass: [gp.x, gp.y, gp.z], lamp, meshes: [dead, lit],
      /** true once the story lets a lit arrow light it (the finale) */
      armed: false,
      get lit() {
        return state.on;
      },
      /** light it (the story's finale) or put it out */
      light(on = true) {
        on = !!on;
        if (on === state.on) return on;
        state.on = on;
        lit.visible = on;
        dead.visible = !on;
        lamp.on = on;
        world.emit('beacon', { source: 'hall', id: 'great', on, x: gp.x, y: gp.y, z: gp.z });
        return on;
      },
    };
    world.flames?.add({ x: gp.x, y: gp.y, z: gp.z, lit: () => state.on });
    api.target = world.targets?.add({
      id: 'hall.greatLantern', kind: 'beacon', x: gp.x, y: gp.y, z: gp.z, r: 0.7, aim: false,
      onHit(arrow) {
        world.emit('hall', { what: 'greatLanternHit', lit: !!arrow?.lit, armed: api.armed });
        if (arrow?.lit && api.armed) api.light(true);
        return 'bounce';
      },
    });
    return api;
  })();

  const api = {
    greatLantern,
    arches,
    barricade: { z: BARRICADE.z, runs: BARRICADE.runs, gap: BARRICADE.gap, colliders },
    spots: { pallets, crate, bodies: BODIES },
    /** the dead on the green under pale shrouds (true) or as they fell (false) */
    cover(on = true) {
      shrouds.visible = !!on;
      return shrouds.visible;
    },
    shrouds,
    boarded,
    mats: HM,
    stats: () => ({ boarded, arches: arches.length, bodies: BODIES.length, pallets: pallets.length }),
  };
  HALL.current = api;
  if (typeof window !== 'undefined') window.__hall = api;
  return api;
}
