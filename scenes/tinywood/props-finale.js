import * as THREE from 'three';
import { makeMaterial, makeVaryingMaterial } from '../../engine/material.js';
import { vary } from '../../engine/geo.js';
import { Rng, vnoise, smoothstep, clamp } from '../../engine/noise.js';
import { PBuilder, propMats } from './props-mat.js';
import { A, lathe, shade, addCup, addFeather, seedGeo } from './props-shapes.js';
import { Silk } from './props-silk.js';

// The finale's props (DESIGN section 7), made on demand and hidden until the story shows them: each maker returns a
// new THREE.Group (not yet in the scene; the story adds, places and moves it). Origins sit where the thing rests.
//
//   makeEgg()        the robin's egg: about 1.2 m tall, a clear sky blue lit like a real egg (a soft sheen on its
//                    shoulder, a gentle wrap into the shade), fine dark speckles thickest round the broad end; it
//                    stands on its broad end. userData { h, r }
//   makeBasket()     an acorn-cup basket about 1.9 m across with a braided silk rope round its rim and four silk
//                    lines up to a tie ring over it (the balloon's seed bunches tie there). userData { r, rimY, tie,
//                    seat (where the egg's base sits) }
//   makeSeedBunch()  a bunch of about 14 dandelion parachutes tied together: brown seeds at the bottom, their beaks
//                    fanning up, each a white starburst of fine filaments (silk lines). userData { h, tie, top }
//   makeFeather()    a blue speckled robin's feather about 1.8 m long, lying flat (its quill at the origin, along +x).
//                    userData { len }
// Each group's `userData.dispose()` frees its geometries.

let mats = null;
function finaleMats() {
  if (mats) return mats;
  const M = propMats();
  mats = {
    M,
    egg: makeMaterial({ ramp: 'tprops.egg', grain: 0.12, mottle: 0.12, mottleScale: 5, ditherW: 0.55, speckle: 0.35, wrap: 0.32, sunK: 0.62, skyK: 0.34, lift: 0.02, outline: 0.85, snow: 0, wet: 0.6 }),
    speck: makeMaterial({ ramp: 'tprops.speck', grain: 0.2, sunK: 0.45, skyK: 0.22, outline: 0, speckle: 0, snow: 0 }),
    robin: makeVaryingMaterial({ ramp: 'tprops.robin', ramp2: 'tprops.robinDark', grain: 0.3, mottle: 0.25, mottleScale: 4, wrap: 0.3, doubleSide: true, sunK: 0.55, skyK: 0.28, outline: 0.6, snow: 0 }),
    rope: makeVaryingMaterial({ ramp: 'tprops.silk', ramp2: 'tprops.straw', grain: 0.3, wrap: 0.2, sunK: 0.55, skyK: 0.3, outline: 0.6, snow: 0 }),
  };
  return mats;
}

const disposer = (g) => () => g.traverse((o) => o.geometry?.dispose?.());

/** the robin's egg (see above) */
export function makeEgg(o = {}) {
  const F = finaleMats();
  const H = o.h ?? 1.2, R = o.r ?? 0.43;
  const rng = new Rng(o.seed ?? 7001);
  // the egg's outline: broad end down, the narrow end up (a real egg's curve: widest a bit under the middle)
  const prof = [];
  const n = 28;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = t * Math.PI;
    const r = R * Math.sin(a) * (1 + 0.1 * Math.cos(a));
    prof.push([Math.max(0.0005, r), (H / 2) * (1 - Math.cos(a))]);
  }
  prof[0][0] = 0;
  prof[n][0] = 0;
  const g = lathe(prof, 36);
  g.computeVertexNormals();
  const b = new PBuilder();
  b.add(g, F.egg);
  // speckles: small dark flecks on the shell (more and bigger round the broad end), a few streaked
  const pos = g.attributes.position, nr = g.attributes.normal;
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  let placed = 0;
  for (let k = 0; k < 900 && placed < (o.speckles ?? 150); k++) {
    const i = Math.floor(rng.next() * pos.count);
    P.fromBufferAttribute(pos, i);
    N.fromBufferAttribute(nr, i).normalize();
    const t = P.y / H;
    if (rng.next() > 0.25 + 0.75 * (1 - smoothstep(0.15, 0.75, t))) continue;
    const s = rng.float(0.012, 0.03) * (1.25 - t * 0.6);
    const d = new THREE.CircleGeometry(s, 6).scale(rng.next() < 0.25 ? 2.2 : 1, 1, 1).rotateZ(rng.float(0, Math.PI));
    d.applyMatrix4(new THREE.Matrix4().lookAt(new THREE.Vector3(), N.clone().negate(), new THREE.Vector3(0, 1, 0)));
    d.translate(P.x + N.x * 0.004, P.y + N.y * 0.004, P.z + N.z * 0.004);
    b.add(d, F.speck);
    placed++;
  }
  const grp = b.build({ name: 'tprops:finale:egg' });
  grp.userData = { h: H, r: R, kind: 'egg' };
  grp.userData.dispose = disposer(grp);
  return grp;
}

/** the acorn-cup basket (see above) */
export function makeBasket(o = {}) {
  const F = finaleMats();
  const M = F.M;
  const r = o.r ?? 0.95, d = o.d ?? 0.78;
  const rng = new Rng(o.seed ?? 7011);
  const b = new PBuilder();
  addCup(b, M, null, r, d, 7013, false);
  // the braided silk rope round the rim: two twisted strands
  const rimY = d + 0.02;
  for (const ph of [0, Math.PI]) {
    const pts = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const tw = a * 14 + ph;
      pts.push(new THREE.Vector3(Math.cos(a) * (r * 1.0 + 0.035 * Math.cos(tw)), rimY + 0.035 * Math.sin(tw), Math.sin(a) * (r * 1.0 + 0.035 * Math.cos(tw))));
    }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, 0.034, 5, true);
    b.add(shade(tube, (x, y, z) => [Math.sin(Math.atan2(z, x) * 28 + ph) * 0.06, 0]), F.rope);
  }
  // four loops of rope where the lines tie on, and the tie ring over the basket
  const tieY = d + (o.lines ?? 2.4);
  const ties = [];
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    b.add(vary(new THREE.TorusGeometry(0.07, 0.025, 4, 8), 0.04), F.rope, A(null, x, rimY + 0.06, z, -a, 1, 0, 0));
    ties.push([x, rimY + 0.1, z]);
  }
  b.add(vary(new THREE.TorusGeometry(0.12, 0.035, 5, 12).rotateX(Math.PI / 2), 0.06), F.rope, A(null, 0, tieY, 0));
  const grp = b.build({ name: 'tprops:finale:basket' });
  // the lines: silk, one pixel, from each tie loop up to the ring
  const silk = new Silk({ name: 'basket', base: '#d6d0c4', glint: 1.2, lamp: 1.2, body: 1.6, cap: 64 });
  for (const t of ties) silk.sag(t, [t[0] * 0.1, tieY - 0.04, t[2] * 0.1], 0.03, 6, { k: 1.2 });
  silk.build(grp);
  grp.userData = { kind: 'basket', r, rimY, tie: [0, tieY, 0], seat: [0, d * 0.25, 0], ties, silk };
  grp.userData.dispose = disposer(grp);
  return grp;
}

/** a bunch of dandelion parachutes tied together (see above) */
export function makeSeedBunch(o = {}) {
  const F = finaleMats();
  const M = F.M;
  const rng = new Rng(o.seed ?? 7021);
  const n = o.n ?? 14;
  const b = new PBuilder();
  const silk = new Silk({ name: 'seedbunch', base: '#efece4', glint: 0.8, lamp: 1.4, body: 2.6, cap: 1200 });
  const tie = [0, 0, 0];
  let top = 0;
  // the silk tie round the gathered beaks
  b.add(vary(new THREE.SphereGeometry(0.075, 6, 5).scale(1, 1.6, 1), 0.05), F.rope, A(null, 0, 0.02, 0));
  for (let i = 0; i < n; i++) {
    // each parachute: its beak fans out and up from the tie, the seed low on it, the pappus at its top
    const a = i * 2.39996 + rng.float(-0.2, 0.2);
    const spread = 0.12 + 0.5 * Math.sqrt((i + 0.5) / n);
    const h = rng.float(1.05, 1.45) * (1 - spread * 0.25);
    const tx = Math.cos(a) * spread, tz = Math.sin(a) * spread;
    const tip = [tx, h, tz];
    top = Math.max(top, h);
    const seedAt = [tx * 0.12, 0.12, tz * 0.12];
    // the seed (achene): a small brown spindle, pointing along the beak
    const dir = new THREE.Vector3(tip[0] - seedAt[0], tip[1] - seedAt[1], tip[2] - seedAt[2]).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    b.add(seedGeo('spindle', 0.5, i), M.seedDark, new THREE.Matrix4().compose(new THREE.Vector3(...seedAt).addScaledVector(dir, 0.06), q, new THREE.Vector3(1, 1, 1)));
    // the beak (a pale fine stalk) as a silk line from the tie to the pappus
    silk.seg(tie, seedAt, { k: 0.8 });
    silk.seg(seedAt, tip, { k: 0.9 });
    // the pappus: a starburst of filaments, an umbrella opening upwards
    const rays = 14;
    const rr = rng.float(0.26, 0.34);
    for (let k = 0; k < rays; k++) {
      const b2 = (k / rays) * Math.PI * 2 + rng.float(-0.1, 0.1);
      const e = [tip[0] + Math.cos(b2) * rr, tip[1] + rr * 0.42 + rng.float(-0.03, 0.03), tip[2] + Math.sin(b2) * rr];
      silk.seg(tip, e, { k: 1.0 });
    }
    // a tiny pale knot where the rays meet
    b.add(vary(new THREE.IcosahedronGeometry(0.03, 0), 0.2, 1), F.rope, A(null, tip[0], tip[1], tip[2]));
  }
  const grp = b.build({ name: 'tprops:finale:seedbunch' });
  silk.build(grp);
  grp.userData = { kind: 'seedBunch', h: top + 0.15, top: [0, top + 0.15, 0], tie, silk };
  grp.userData.dispose = disposer(grp);
  return grp;
}

/** the robin's blue speckled feather (see above) */
export function makeFeather(o = {}) {
  const F = finaleMats();
  const M = F.M;
  const len = o.len ?? 1.8;
  const b = new PBuilder();
  const blend = (u, v) => (vnoise(u * 34 + 3, v * 11, 7031) > 0.74 && v > 0.12 && u > 0.25 ? 1 : 0);
  addFeather(b, M, null, len, { seed: o.seed ?? 7033, mat: F.robin, speckle: true, blend, curve: 0.8, rachisBlend: 0, wide: 1.35 });
  const grp = b.build({ name: 'tprops:finale:feather' });
  grp.userData = { kind: 'feather', len };
  grp.userData.dispose = disposer(grp);
  return grp;
}
