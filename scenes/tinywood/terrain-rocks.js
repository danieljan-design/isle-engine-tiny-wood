import * as THREE from 'three';
import { LAYER_SHADOW } from '../../engine/core.js';
import { instances, at } from '../../engine/geo.js';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng, vnoise, hash2, smoothstep, clamp } from '../../engine/noise.js';
import * as L from './layout.js';

// Pebbles as boulders (Tiny Wood): the plan's PEBBLES drawn as smooth, rounded stones (water-worn, a little lumpy)
// of speckled granite, milky quartz and blue-grey flint, with pale lichen spots, some half sunk, moss climbing their
// shaded feet (a moss collar in the ground's own moss, a cushion on a few tops), small loose pebbles round them and
// along the trails, and the anthill's sand grains.

const TAU = Math.PI * 2;

/**
 * Pebble shapes: unit-radius rounded stones (detail 3 icospheres, gently lumpy, squashed a little, the base flattened).
 * Each vertex's colour carries a light shift (the upper side a touch lighter, a few darker pits) and the lichen blend
 * (spots, more on the top). Returns an array of geometries.
 */
export function pebbleShapes(detail = 3, count = 6, seed = 5) {
  const out = [];
  for (let k = 0; k < count; k++) {
    let g = new THREE.IcosahedronGeometry(1, detail);
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    g = mergeVertices(g);
    const p = g.attributes.position;
    const sq = 0.62 + hash2(k, 1, seed) * 0.3; // how flat
    const ex = 0.85 + hash2(k, 2, seed) * 0.35; // how long
    const v = new THREE.Vector3();
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const n1 = vnoise(v.x * 1.6 + k * 3.1, v.z * 1.6 + v.y * 1.3, 901 + k) - 0.5;
      const n2 = vnoise(v.x * 4.1 + k, v.y * 4.1 - v.z * 2.0, 911 + k) - 0.5;
      const r = 1 + n1 * 0.16 + n2 * 0.05;
      let x = v.x * r * ex, y = v.y * r * sq, z = v.z * r;
      if (y < -sq * 0.55) y = -sq * 0.55 - (y + sq * 0.55) * 0.15; // a flattish base
      p.setXYZ(i, x, y, z);
      // lichen: spots round a few points, mostly on the upper half
      const lich = smoothstep(0.7, 0.75, vnoise(v.x * 9 + k * 7, v.z * 9 + v.y * 8.3, 921 + k)) * smoothstep(-0.1, 0.5, v.y);
      col[i * 3] = 0.5 + v.y * 0.03 - (n2 < -0.32 ? 0.05 : 0);
      col[i * 3 + 1] = lich;
      col[i * 3 + 2] = 0;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    out.push(g.toNonIndexed());
  }
  return out;
}

/**
 * Moss climbing a stone (a skirt): the stone's own triangles under a wavy moss line, pushed out 3 cm along their normals
 * and drawn in the ground's moss. The line stands a third to a half of the way up the part that shows, higher on the
 * stone's north (shaded, wetter) side, ragged at the scale of the triangles. item: the stone's instance (x, y, z, ry,
 * rx, rz, s); y0 its ground; P the plan's pebble.
 */
function mossSkirt(shape, item, y0, P, rng) {
  const m = at(item.x, item.y, item.z, item.ry, item.s, item.rx, item.rz);
  const g = shape.clone().applyMatrix4(m);
  g.deleteAttribute('color');
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  const top = y0 + P.h;
  const k0 = rng.float(0.28, 0.42), kN = rng.float(0.2, 0.35), ph = rng.float(0, TAU);
  const lineAt = (x, z) => {
    const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz) || 1;
    const north = Math.max(0, -dz / d); // 1 on the stone's north side
    const wob = Math.sin(Math.atan2(dz, dx) * 3 + ph) * 0.08 + (vnoise(x * 2.3, z * 2.3, 951) - 0.5) * 0.14;
    return y0 + (top - y0) * clamp(k0 + kN * north + wob, 0.1, 0.85);
  };
  const out = [];
  for (let v = 0; v < p.count; v += 3) {
    let under = true;
    for (let k = 0; k < 3; k++) if (p.getY(v + k) > lineAt(p.getX(v + k), p.getZ(v + k))) under = false;
    if (!under) continue;
    // and not wholly under the ground
    let above = false;
    for (let k = 0; k < 3; k++) if (p.getY(v + k) > y0 - 0.05) above = true;
    if (!above) continue;
    for (let k = 0; k < 3; k++) out.push(p.getX(v + k) + n.getX(v + k) * 0.035, p.getY(v + k) + n.getY(v + k) * 0.035, p.getZ(v + k) + n.getZ(v + k) * 0.035);
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  r.computeVertexNormals();
  return r;
}

/** a moss cushion cap for a stone's top: a flattened lumpy dome */
function capGeo(seed) {
  let g = new THREE.IcosahedronGeometry(1, 2);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const l = 1 + (vnoise(v.x * 2.5 + seed, v.z * 2.5, 941) - 0.5) * 0.4;
    p.setXYZ(i, v.x * l, Math.max(v.y, -0.2) * 0.32 * l, v.z * l);
  }
  g.computeVertexNormals();
  return mossPaint(g.toNonIndexed());
}

/** splat attributes for the moss material: all moss, a share olive (by seed) */
function mossPaint(g, olive = 0) {
  const n = g.attributes.position.count;
  const s1 = new Float32Array(n * 4), s2 = new Float32Array(n * 4), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    s1.set([1 - olive, olive, 0, 0], i * 4);
    col[i * 3] = 0.5 + (g.attributes.normal.getY(i) - 0.8) * 0.06;
  }
  g.setAttribute('aSplat', new THREE.BufferAttribute(s1, 4));
  g.setAttribute('aSplat2', new THREE.BufferAttribute(s2, 4));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** a sand grain: a small octahedron, a little squashed */
/** the grain shape (for the doorways' lips) */
function g0Grain() {
  return grainGeo();
}
function grainGeo() {
  const g = new THREE.OctahedronGeometry(1, 0);
  g.scale(1, 0.7, 1);
  g.computeVertexNormals();
  // a colour attribute (light 0, no blend): without one the varying material reads white and blends to ramp2
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col[i * 3] = 0.5 + (g.attributes.normal.getY(i) > 0.3 ? 0.04 : -0.04);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * Build the boulders, their moss, the small pebbles and the anthill's grains.
 * Returns { group, small (hidden far out), grains (hidden far out), colliders, tris, list }.
 */
export function buildRocks(M, { heightAt = L.height, seed = 77 } = {}) {
  const rng = new Rng(seed);
  const group = new THREE.Group();
  group.name = 'terrain:rocks';
  const shapes = pebbleShapes(3, 4, 5);
  const topY = shapes.map((g) => {
    g.computeBoundingBox();
    return g.boundingBox.max.y;
  });
  const by = { granite: [], quartz: [], flint: [] };
  const skirts = [];
  const caps = [[], []];
  const colliders = [];
  const list = [];
  for (const P of L.PEBBLES) {
    const shape = rng.int(0, shapes.length - 1);
    // the stone's half height: from the shape (unit radius, squashed) scaled to the pebble's radius
    const sy = P.r * 0.95;
    const y0 = Math.min(heightAt(P.x, P.z), L.height(P.x, P.z));
    const cy = y0 + P.h - sy * topY[shape]; // the stone's top at the plan's height over the ground
    const item = { x: P.x, y: cy, z: P.z, ry: P.ry, rx: P.lean, rz: P.lean * 0.5, s: [P.r, sy, P.r * 0.95], light: rng.float(-0.04, 0.03) };
    by[P.kind].push({ ...item, shape });
    // moss climbs the foot of most, all round on some, and a cushion sits on a few tops
    if (rng.chance(0.85)) skirts.push(mossSkirt(shapes[shape], item, y0, P, rng));
    if (P.r > 0.75 && rng.chance(0.35)) {
      const cs = P.r * rng.float(0.5, 0.68);
      caps[rng.int(0, 1)].push({ x: P.x + rng.float(-0.12, 0.12) * P.r, y: y0 + P.h - 0.04 - cs * 0.06, z: P.z + rng.float(-0.12, 0.12) * P.r, ry: rng.float(0, TAU), s: [cs, cs * 0.8, cs] });
    }
    colliders.push({ x: P.x, z: P.z, r: P.r * 0.88, top: y0 + P.h, kind: 'pebble' });
    list.push({ x: P.x, y: y0, z: P.z, r: P.r, top: y0 + P.h, kind: P.kind });
  }
  let tris = 0;
  for (const kind of Object.keys(by)) {
    for (let s = 0; s < shapes.length; s++) {
      const items = by[kind].filter((it) => it.shape === s);
      if (!items.length) continue;
      group.add(instances(shapes[s], M[kind], items, { name: `terrain:pebble:${kind}${s}` }));
      tris += (shapes[s].attributes.position.count / 3) * items.length;
    }
  }
  if (skirts.length) {
    const g = mossPaint(mergeGeometries(skirts.filter((k) => k.attributes.position.count), false), 0);
    const m = new THREE.Mesh(g, M.mossy);
    m.name = 'terrain:pebbleMoss';
    m.layers.enable(LAYER_SHADOW);
    group.add(m);
    tris += g.attributes.position.count / 3;
  }
  const capG = [capGeo(3), capGeo(9)];
  caps.forEach((items, k) => {
    if (!items.length) return;
    group.add(instances(capG[k], M.mossy, items, { name: `terrain:mossCap${k}` }));
    tris += (capG[k].attributes.position.count / 3) * items.length;
  });

  // ---- small loose pebbles: round the boulders, along the trails' edges and the rim, by the puddle ----
  const small = new THREE.Group();
  small.name = 'terrain:smallPebbles';
  {
    const sShapes = pebbleShapes(1, 2, 15);
    const items = { granite: [[], []], quartz: [[], []], flint: [[], []] };
    const put = (x, z, r) => {
      if (L.edgeDist(x, z) < 1.0 || L.waterDepthAt(x, z) > 0.05) return;
      if (L.STUMP.surfaceAt(x, z) !== null || L.rootDist(x, z) < 0.2) return;
      for (const P of L.PEBBLES) if (Math.hypot(x - P.x, z - P.z) < P.r + r) return;
      const kind = rng.float() < 0.55 ? 'granite' : rng.float() < 0.55 ? 'flint' : 'quartz';
      items[kind][rng.int(0, 1)].push({ x, y: heightAt(x, z) + r * 0.15, z, ry: rng.float(0, TAU), rx: rng.float(-0.3, 0.3), s: [r, r * 0.9, r], light: rng.float(-0.05, 0.05) });
    };
    for (const P of L.PEBBLES) {
      const n = rng.int(2, 6);
      for (let k = 0; k < n; k++) {
        const a = rng.float(0, TAU), d = P.r * rng.float(1.15, 2.4);
        put(P.x + Math.cos(a) * d, P.z + Math.sin(a) * d, rng.float(0.08, 0.26));
      }
    }
    for (const p of L.PATHS) {
      for (let k = 0; k < p.line.length; k += 3) {
        if (!rng.chance(0.28)) continue;
        const [x, z] = p.line[k];
        const q = p.line[Math.min(p.line.length - 1, k + 1)];
        const dx = q[0] - x, dz = q[1] - z, dl = Math.hypot(dx, dz) || 1;
        const side = rng.chance(0.5) ? 1 : -1;
        const off = p.w + rng.float(-0.2, 0.35);
        put(x - (dz / dl) * off * side, z + (dx / dl) * off * side, rng.float(0.07, 0.2));
      }
    }
    for (let k = 0; k < 140; k++) {
      const a = rng.float(0, TAU);
      const [rx, rz] = L.rimPoint(a);
      const inset = rng.float(1.2, 5);
      put(rx - Math.cos(a) * inset, rz - Math.sin(a) * inset, rng.float(0.08, 0.3));
    }
    for (const kind of Object.keys(items)) items[kind].forEach((list2, s) => {
      if (!list2.length) return;
      small.add(instances(sShapes[s], M[kind], list2, { name: `terrain:smallPebble:${kind}${s}` }));
      tris += (sShapes[s].attributes.position.count / 3) * list2.length;
    });
  }
  group.add(small);

  // ---- the anthill's sand grains ----
  const grains = new THREE.Group();
  grains.name = 'terrain:grains';
  {
    const A = L.SITES.anthill;
    const g = grainGeo();
    const items = [];
    for (let k = 0; k < 1500; k++) {
      const a = rng.float(0, TAU);
      const d = Math.sqrt(rng.float()) * (A.r + 1.0);
      const x = A.x + Math.cos(a) * d, z = A.z + Math.sin(a) * d;
      if (d > A.r + 0.2 && !rng.chance(0.35)) continue; // a thinner skirt of spilled grains
      const r = rng.float(0.05, 0.13) * (rng.chance(0.08) ? 1.8 : 1);
      items.push({ x, y: heightAt(x, z) + r * 0.25, z, ry: rng.float(0, TAU), rx: rng.float(-0.6, 0.6), s: r, light: rng.float(-0.12, 0.06), blend: rng.chance(0.04) ? 1 : 0 });
    }
    grains.add(instances(g, M.grain, items, { name: 'terrain:grain', castShadow: false }));
    tris += 8 * items.length;
  }
  group.add(grains);

  // ---- (polish 1, Nov 29) the anthill reads as a mound, not a dirt patch: a thatch of fallen needles and twig bits
  // over its flanks (denser up top, each laid on the slope, casting little shadows so the lit and shaded sides show),
  // a dark crater at the top with a lip of grains, and two doorways at the foot (one where the ants' trail arrives
  // on the west, one facing the default camera on the south-east) ----
  {
    const A = L.SITES.anthill;
    const nrm = (x, z, out) => {
      const e = 0.25;
      const hx = heightAt(x + e, z) - heightAt(x - e, z), hz = heightAt(x, z + e) - heightAt(x, z - e);
      return out.set(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
    };
    const colGeo = (g, top = 0.04) => {
      const n = g.attributes.position.count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col[i * 3] = 0.5 + (g.attributes.normal.getY(i) > 0.3 ? top : -top);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    };
    const needleG = colGeo(new THREE.BoxGeometry(1, 1, 1).toNonIndexed());
    const N = new THREE.Vector3(), T = new THREE.Vector3(), Bv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const m4 = new THREE.Matrix4(), basis = new THREE.Matrix4(), sc = new THREE.Matrix4();
    const mats = [];
    const tones = [];
    const addLaid = (x, z, len, w, h, ang, lift, tone, blend = 0) => {
      nrm(x, z, N);
      // a tangent at angle ang round the normal
      T.set(Math.cos(ang), 0, Math.sin(ang));
      T.addScaledVector(N, -T.dot(N)).normalize();
      Bv.crossVectors(N, T).normalize();
      basis.makeBasis(Bv, N, T);
      sc.makeScale(w, h, len);
      m4.multiplyMatrices(basis, sc);
      m4.setPosition(x, heightAt(x, z) + lift, z);
      mats.push(m4.clone());
      tones.push([tone, blend]);
    };
    for (let k = 0; k < 900; k++) {
      const a = rng.float(0, TAU);
      const d = Math.pow(rng.float(), 0.8) * (A.r + 0.6);
      const x = A.x + Math.cos(a) * d, z = A.z + Math.sin(a) * d;
      if (d < 0.45) continue; // the crater
      const twig = rng.chance(0.06);
      const len = twig ? rng.float(0.7, 1.3) : rng.float(0.45, 0.85);
      // mostly laid across the slope and down it in a loose thatch
      const ang = a + (rng.chance(0.5) ? Math.PI / 2 : 0) + rng.float(-0.6, 0.6);
      addLaid(x, z, len, twig ? 0.09 : 0.045, twig ? 0.07 : 0.035, ang, 0.03, twig ? rng.float(-0.06, 0.02) : rng.float(-0.1, 0.12), 0);
    }
    const needles = new THREE.InstancedMesh(needleG, M.grain, mats.length);
    needles.name = 'terrain:anthill:needles';
    mats.forEach((m, i) => {
      needles.setMatrixAt(i, m);
      needles.setColorAt(i, new THREE.Color(0.5 + tones[i][0], tones[i][1], 0));
    });
    needles.instanceMatrix.needsUpdate = true;
    needles.instanceColor.needsUpdate = true;
    needles.computeBoundingSphere();
    needles.layers.enable(LAYER_SHADOW);
    grains.add(needles);
    tris += 12 * mats.length;
    // the doorways: a dark mouth pressed into the slope (a flattened dark dome sunk into it), with a lip of grains
    const mouth = colGeo(new THREE.SphereGeometry(1, 12, 8, 0, TAU, 0, Math.PI / 2), 0);
    const holeItems = [];
    const lip = [];
    const door = (x, z, rx, rz, ang) => {
      nrm(x, z, N);
      T.set(Math.cos(ang), 0, Math.sin(ang));
      T.addScaledVector(N, -T.dot(N)).normalize();
      Bv.crossVectors(N, T).normalize();
      basis.makeBasis(Bv, N, T);
      sc.makeScale(rx, 0.06, rz);
      m4.multiplyMatrices(basis, sc);
      m4.setPosition(x, heightAt(x, z) + 0.01, z);
      holeItems.push(m4.clone());
      for (let i = 0; i < 16; i++) {
        const q = (i / 16) * TAU + rng.float(-0.1, 0.1);
        const px = x + (Bv.x * Math.cos(q) * rx + T.x * Math.sin(q) * rz) * 1.15, pz = z + (Bv.z * Math.cos(q) * rx + T.z * Math.sin(q) * rz) * 1.15;
        const r = rng.float(0.09, 0.16);
        lip.push({ x: px, y: heightAt(px, pz) + r * 0.3, z: pz, ry: rng.float(0, TAU), rx: rng.float(-0.5, 0.5), s: r, light: rng.float(-0.04, 0.1) });
      }
    };
    door(A.x, A.z, 0.42, 0.42, 0);
    const foot = (deg, d) => {
      const a = (deg * Math.PI) / 180;
      return [A.x + Math.cos(a) * d, A.z + Math.sin(a) * d, a];
    };
    for (const [deg, d] of [[183, 3.1], [45, 2.7]]) {
      const [x, z, a] = foot(deg, d);
      door(x, z, 0.36, 0.26, a);
    }
    const holes = new THREE.InstancedMesh(mouth, M.burrow, holeItems.length);
    holes.name = 'terrain:anthill:doors';
    holeItems.forEach((m, i) => holes.setMatrixAt(i, m));
    holes.instanceMatrix.needsUpdate = true;
    holes.computeBoundingSphere();
    grains.add(holes);
    grains.add(instances(g0Grain(), M.grain, lip, { name: 'terrain:anthill:lip', castShadow: false }));
    tris += 8 * lip.length + 96 * holeItems.length;
  }
  return { group, small, grains, colliders, tris, list };
}
