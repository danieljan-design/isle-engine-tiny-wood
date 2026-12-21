import * as THREE from 'three';
import { blob, vary } from '../../engine/geo.js';
import { Rng, smoothstep, lerp, clamp } from '../../engine/noise.js';
import { PBuilder } from './props-mat.js';
import { A, addTwig, twigGeo, budGeo, lenticels, addLeaf, frameAlong, shade } from './props-shapes.js';

// The twig bridge (DESIGN section 3, `L.BRIDGE`): a real fallen twig lying across the rift, its top the walking
// deck index.js registers (`L.BRIDGE.heightAt`, from a to b with a slight bow). Read from the plan at build, so it
// follows if the ends move.
//
// - The twig: a smooth young bark (warm grey-brown) with lichen patches, lenticels (small pale dashes across it),
//   node swellings with lateral buds; the thick end (west) snapped off its branch, splinters and a pale torn face;
//   the thin end (east) forks: the main tip and a side prong that runs off north-east and rests on the moss, each
//   ending in a pointed bud. A dry beech leaf still hangs off the fork on the camera's side. Moss cushions and
//   rosettes of lichen on its flanks (never on the walking line).
// - Its two ends dip into the moss beyond the deck, so the top runs down to about 0.14 m over the ground: both ends
//   are registered as walkable surfaces here (a gentle ramp onto the deck, under the hero kit's 0.5 m step).
// - Built in a frame whose local +y runs along the bridge, so the bark's streaks follow the twig.
// API: { meshes, anchors: { a, b, fork, leaf, tips }, topAt(t), stats() }

export function buildBridge(ctx, M, kit) {
  const { scene, world, layout: L } = ctx;
  const Bp = L.BRIDGE;
  const rng = new Rng(5321);
  const ax = Bp.a.x, az = Bp.a.z, bx = Bp.b.x, bz = Bp.b.z;
  const len = Math.hypot(bx - ax, bz - az);
  const dir = [(bx - ax) / len, (bz - az) / len];
  const north = [dir[1], -dir[0]]; // the left side going a -> b (north)
  const P = (t) => [ax + (bx - ax) * t, az + (bz - az) * t];
  // (polish 2, LOOK round 2 S6) the twig rides RAISE over the plan's deck, so it lies on the banks (its upper half above
  // the moss) and spans the rift rim to rim instead of sinking to a sliver; walkers stand on its top (the surface below,
  // within the deck's rails: characters keep to the plan's deck within 0.3 m)
  // (it steps aside by itself once the plan's deck stands about 0.65 m over its banks: then the plan's top is the twig's)
  const RAISE = clamp(0.65 - Math.min(Bp.ya - kit.H(ax, az), Bp.yb - kit.H(bx, bz)), 0, 0.2);
  const deck = (t) => lerp(Bp.ya, Bp.yb, t) + 0.06 * Math.sin(Math.PI * clamp(t, 0, 1)) + RAISE;
  // the twig's ends: the thick end runs on straight past the west bank onto the moss (its snapped face shows), the
  // thin end dips its tip into the east bank (the trail runs on from there)
  const T0 = -0.34, T1 = 1.08;
  const endTop = (t) => {
    const [x, z] = P(t);
    return kit.H(x, z) + 0.12;
  };
  const top1 = endTop(T1);
  const slope = (Bp.yb - Bp.ya) * 0.5;
  /** the twig's top along it (t: 0 at a, 1 at b; the deck between, straight on past a, down into the moss past b) */
  const topAt = (t) => {
    if (t >= 0 && t <= 1) return deck(t);
    // past a the thick end lifts a little off the moss (a broken side stub props it), so its snapped face shows
    if (t < 0) return Bp.ya + RAISE + slope * t + 0.62 * smoothstep(0.12, 1, t / T0);
    return lerp(Bp.yb + RAISE, Math.min(Bp.yb, top1), smoothstep(0, 1, (t - 1) / (T1 - 1)));
  };
  const top0 = topAt(T0);
  // (polish 1) a touch thicker (it read as a short grey plank at play zoom); its top is still the deck
  const radius = (t) => lerp(0.58, 0.44, clamp((t - T0) / (T1 - T0), 0, 1));

  // the frame: local +y along the bridge (bark streaks), the geometry built in world space and brought into it
  const yA = deck(0) - radius(0), yB = deck(1) - radius(1);
  const F = frameAlong([ax, yA, az], [bx, yB, bz]);
  const Fi = F.clone().invert();
  const W = (m) => Fi.clone().multiply(m); // a world matrix -> the frame's
  const b = new PBuilder();

  // ---- the main stem ----
  const pts = [];
  const N = 26;
  for (let i = 0; i <= N; i++) {
    const t = lerp(T0, T1, i / N);
    const [x, z] = P(t);
    // a twig is never quite straight: a slight sideways wander
    const wob = Math.sin(t * 5.1 + 0.7) * 0.05;
    pts.push(new THREE.Vector3(x + north[0] * wob, topAt(t) - radius(t) * 0.99, z + north[1] * wob));
  }
  const knots = [0.3, 0.62, 0.86].map((t) => (t - T0) / (T1 - T0));
  const stem = twigGeo(pts, { r: (u) => radius(lerp(T0, T1, u)), seg: 14, step: 0.13, seed: 41, lichen: 0.26, knots, ends: ['snap', 'tip'], bumps: 0.045 });
  // (polish 2) its own warm brown bark with deep plates (polish 1 lifted the grey ramp a tone: it read as a pale stub)
  const MB = M.barkBridge || M.bark;
  b.add(stem.bark, MB, Fi);
  for (const g of stem.barkCaps) b.add(g, MB, Fi);
  for (const g of stem.wood) b.add(g, M.wood, Fi);
  const above = (x, y, z) => y > kit.H(x, z) + 0.03;
  for (const g of lenticels(stem, 120, 43, above)) b.add(g, M.wood, Fi);
  // the torn face at the snapped end: a few long splinters and a curl of peeled bark
  {
    const c = stem.curve.getPointAt(0);
    const tg = stem.curve.getTangentAt(0).multiplyScalar(-1);
    const r0 = radius(T0);
    for (let i = 0; i < 7; i++) {
      const a = rng.float(0, Math.PI * 2), rr = rng.float(0.1, 0.8) * r0;
      const up = new THREE.Vector3(0, 1, 0);
      const side = new THREE.Vector3().crossVectors(tg, up).normalize();
      const off = side.clone().multiplyScalar(Math.cos(a) * rr).addScaledVector(up, Math.sin(a) * rr * 0.9);
      const l = rng.float(0.18, 0.5);
      const g = new THREE.ConeGeometry(rng.float(0.04, 0.08), l, 4, 1).translate(0, l / 2, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tg.clone().add(new THREE.Vector3(rng.float(-0.2, 0.2), rng.float(-0.1, 0.2), rng.float(-0.2, 0.2))).normalize());
      const m = new THREE.Matrix4().compose(new THREE.Vector3(c.x + off.x, c.y + off.y, c.z + off.z), q, new THREE.Vector3(1, 1, 1));
      b.add(vary(g, rng.float(0.0, 0.12)), M.wood, W(m));
    }
    // peeled bark: a curled strip lifting off the top near the end
    const pc = stem.curve.getPointAt(0.05);
    const strip = new THREE.CylinderGeometry(r0 * 1.04, r0 * 1.04, 0.9, 8, 1, true, -0.4, 1.1);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), stem.curve.getTangentAt(0.05));
    b.add(vary(strip, 0.04), M.bark, W(new THREE.Matrix4().compose(pc, q, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeRotationZ(-0.08))));
  }

  // the broken side stub under the thick end that props it off the moss (towards the camera, its end in the moss)
  {
    const ts = -0.25;
    const u = (ts - T0) / (T1 - T0);
    const c = stem.curve.getPointAt(u);
    const sx = c.x - north[0] * 0.75 - dir[0] * 0.25, sz = c.z - north[1] * 0.75 - dir[1] * 0.25;
    const spts = [new THREE.Vector3(c.x, c.y, c.z), new THREE.Vector3((c.x + sx) / 2, c.y - 0.3, (c.z + sz) / 2), new THREE.Vector3(sx, kit.H(sx, sz) - 0.15, sz)];
    addTwig(b, M.bark, M.wood, Fi, spts, { r: [0.21, 0.17], seg: 8, step: 0.12, seed: 45, lichen: 0.3, ends: ['none', 'snap'], bumps: 0.05 });
  }

  // ---- the fork: a side prong off the thin end, running north-east down onto the moss ----
  const tf = 0.86;
  const [fx, fz] = P(tf);
  const fy = topAt(tf) - radius(tf);
  const ang = 0.6; // radians off the main stem, to the north
  const pd = [dir[0] * Math.cos(ang) + north[0] * Math.sin(ang), dir[1] * Math.cos(ang) + north[1] * Math.sin(ang)];
  const prongLen = 3.3;
  const ppts = [];
  for (let i = 0; i <= 6; i++) {
    const u = i / 6;
    const x = fx + north[0] * 0.12 + pd[0] * prongLen * u, z = fz + north[1] * 0.12 + pd[1] * prongLen * u;
    const g = kit.H(x, z) + 0.17;
    const y = lerp(fy + 0.04, g, smoothstep(0, 0.85, u)) + Math.sin(u * Math.PI) * 0.1;
    ppts.push(new THREE.Vector3(x, y, z));
  }
  const prong = twigGeo(ppts, { r: [0.3, 0.17], seg: 10, step: 0.14, seed: 47, lichen: 0.2, knots: [0.55], ends: ['none', 'tip'], bumps: 0.05 });
  b.add(prong.bark, MB, Fi);
  for (const g of prong.barkCaps) b.add(g, MB, Fi);
  for (const g of lenticels(prong, 30, 49, above)) b.add(g, M.wood, Fi);

  // ---- buds: lateral buds at the nodes, terminal buds on both tips (pointing along the twig towards its tip) ----
  const bud = (pt, tangent, sideV, s = 1, lean = 0.6) => {
    const d = tangent.clone().multiplyScalar(Math.cos(lean)).addScaledVector(sideV, Math.sin(lean)).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    const m = new THREE.Matrix4().compose(pt, q, new THREE.Vector3(s, s, s));
    b.add(budGeo(0.46, 0.13), M.bark, W(m));
  };
  const sideAt = (curve, u, a) => {
    const tg = curve.getTangentAt(u);
    const up = new THREE.Vector3(0, 1, 0);
    const sd = new THREE.Vector3().crossVectors(tg, up).normalize();
    return { tg, v: sd.multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)).normalize() };
  };
  const tips = [];
  for (const [t, a] of [[0.3, -0.35], [0.62, Math.PI + 0.3]]) {
    const u = (t - T0) / (T1 - T0);
    const c = stem.curve.getPointAt(u);
    const { tg, v } = sideAt(stem.curve, u, a);
    const r = radius(t) * 1.1;
    bud(c.clone().addScaledVector(v, r * 0.85), tg, v, 1, 0.75);
  }
  for (const [tw, s] of [[stem, 1.15], [prong, 0.9]]) {
    const c = tw.curve.getPointAt(1);
    const tg = tw.curve.getTangentAt(1);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tg);
    b.add(budGeo(0.62, 0.17), M.bark, W(new THREE.Matrix4().compose(c.clone().addScaledVector(tg, -0.12), q, new THREE.Vector3(s, s, s))));
    tips.push([c.x, c.y, c.z]);
  }

  // ---- the dry leaf: a beech leaf still on its stalk at the fork, hanging over the camera's side ----
  const ul = (0.93 - T0) / (T1 - T0);
  const lc = stem.curve.getPointAt(ul);
  const south = new THREE.Vector3(-north[0], 0, -north[1]);
  const leafRoot = lc.clone().addScaledVector(south, radius(0.93) * 0.92).add(new THREE.Vector3(0, -0.05, 0));
  {
    // the leaf frame: its stalk end at the root, the blade running out south-east and down, curled
    const ry = Math.atan2(south.x * 0.8 + dir[0] * 0.6, south.z * 0.8 + dir[1] * 0.6);
    const m = new THREE.Matrix4().compose(leafRoot, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.62, ry, 0.35, 'YXZ')), new THREE.Vector3(1, 1, 1));
    addLeaf(b, M, W(m), { kind: 'beech', len: 1.7, w: 0.95, curl: 0.55, droop: 0.35, cup: 0.12, twist: 0.25, dry: 1, seed: 53, stalk: 0.28 });
  }

  // ---- moss cushions and lichen rosettes on the flanks (never on the walking line, never over the rift's middle) ----
  for (let i = 0; i < 26; i++) {
    const t = rng.float(T0 + 0.02, T1 - 0.05);
    const [x, z] = P(t);
    const ground = kit.H(x, z);
    if (t > 0.18 && t < 0.78 && ground < deck(t) - 1.2) continue; // the twig is over the rift here: dry bark
    const u = (t - T0) / (T1 - T0);
    const c = stem.curve.getPointAt(u);
    const side = rng.next() < 0.6 ? -1 : 1; // more on the camera's (south) side
    const a = side * rng.float(0.15, 0.7);
    const { v } = sideAt(stem.curve, u, side > 0 ? Math.PI - Math.abs(a) : Math.abs(a));
    const r = radius(t);
    const p = c.clone().addScaledVector(v, r * 0.92);
    if (i % 3 === 0) {
      // a flat lichen rosette
      const g = blob(rng.float(0.1, 0.16), { detail: 0, seed: i, squash: 0.25 });
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      b.add(vary(g, rng.float(0.05, 0.15), 1), M.lichen, W(new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1))));
    } else {
      const g = blob(rng.float(0.12, 0.24), { detail: 1, lump: 0.25, seed: i + 50, squash: 0.55 });
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      b.add(vary(g, rng.float(-0.05, 0.1)), M.mossTuft, W(new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1))));
    }
  }

  // moss climbing onto the twig where it lies in the banks: cushions along the seam with the ground, both sides
  for (let t = T0 + 0.02; t < T1 - 0.01; t += 0.032) {
    const [x, z] = P(t);
    const r = radius(t);
    const cy = topAt(t) - r;
    for (const sd of [-1, 1]) {
      if (rng.next() < 0.25) continue;
      // where the ground meets the twig's side
      let hw = r * 0.92;
      const g0 = kit.H(x + north[0] * sd * hw, z + north[1] * sd * hw);
      const dy = g0 - cy;
      if (dy < -r * 0.95 || dy > r * 0.98) continue;
      hw = Math.sqrt(Math.max(0, r * r - dy * dy));
      const px = x + north[0] * sd * (hw + 0.05), pz = z + north[1] * sd * (hw + 0.05);
      const g = kit.H(px, pz);
      const rr = rng.float(0.16, 0.3);
      b.add(vary(blob(rr, { detail: 1, lump: 0.3, seed: Math.floor(t * 900) + sd, squash: 0.62 }), rng.float(-0.08, 0.08)), M.mossTuft, W(new THREE.Matrix4().makeTranslation(px, g + rr * 0.15, pz)));
    }
  }

  const group = b.build({ name: 'tprops:bridge' });
  group.matrixAutoUpdate = false;
  group.matrix.copy(F);
  group.updateMatrixWorld(true);
  scene.add(group);

  // ---- walking: the twig's top, the ends' ramps and (polish 2) the deck between, RAISE over the plan's ----
  const hw = Bp.hw;
  world.addSurface((x, z) => {
    const dx = x - ax, dz = z - az;
    const t = (dx * dir[0] + dz * dir[1]) / len;
    if (t < T0 + 0.01 || t > T1 - 0.01) return null;
    const lat = Math.abs(dx * north[0] + dz * north[1]);
    if (lat > hw) return null;
    return topAt(t);
  }, 'wood');

  // ---- contact pools where the twig lies on the moss (not over the rift), and under the prong ----
  for (let t = T0 + 0.05; t < T1; t += 0.1) {
    const [x, z] = P(t);
    if (kit.H(x, z) < topAt(t) - 1.2) continue;
    kit.pool({ x, z, rx: 0.75, rz: 0.75, lean: 0.25, strength: 0.55 });
  }
  for (const p of [0.35, 0.75]) {
    const q = prong.curve.getPointAt(p);
    kit.pool({ x: q.x, z: q.z, rx: 0.45, rz: 0.45, lean: 0.2, strength: 0.45 });
  }
  // flora's tufts: clear them off the twig's footprint and the prong's
  for (let t = T0; t <= T1; t += 0.05) {
    const [x, z] = P(t);
    kit.footprint({ x, z, r: radius(t) + 0.1 });
  }
  for (let u = 0; u <= 1; u += 0.15) {
    const q = prong.curve.getPointAt(u);
    kit.footprint({ x: q.x, z: q.z, r: 0.35 });
  }

  const meshes = [];
  group.traverse((o) => o.isMesh && meshes.push(o));
  const fork = stem.curve.getPointAt((tf - T0) / (T1 - T0));
  return {
    meshes,
    group,
    topAt,
    anchors: {
      a: { x: ax, y: Bp.ya, z: az }, b: { x: bx, y: Bp.yb, z: bz },
      fork: { x: fork.x, y: fork.y + radius(tf), z: fork.z },
      leaf: { x: leafRoot.x, y: leafRoot.y, z: leafRoot.z },
      tips,
      ends: { west: [...P(T0), top0], east: [...P(T1), top1] },
    },
  };
}
