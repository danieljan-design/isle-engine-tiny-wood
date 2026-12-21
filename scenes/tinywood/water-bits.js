import * as THREE from 'three';
import { makeVaryingMaterial } from '../../engine/material.js';
import { Rng, vnoise, clamp, lerp } from '../../engine/noise.js';
import './water-ramps.js';

// Fallen bits afloat on the Puddle (docs/tinywood/water.md): duckweed-like specks in little rafts of two to four
// fronds along the banks, a pink-white petal, a winged seed (in spring more petals, in autumn a few small leaves, in
// winter only the seed). All lie flat on the water (outline -1, the water flag) and drift slowly on looping paths
// that stay on open water; the petal and the seed ring the water round them. One draw call per kind.

const TAU = Math.PI * 2;

function geo(pos, col, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** a small raft of duckweed: three or four lens-shaped fronds round a point (one geometry, varied per instance) */
function duckGeo() {
  const pos = [], col = [], idx = [];
  const frond = (cx, cz, a, r, light) => {
    const o = pos.length / 3;
    pos.push(cx, 0.012, cz);
    col.push(0.5 + light + 0.08, 0, 0);
    const n = 7;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU;
      const lx = Math.cos(t) * r, lz = Math.sin(t) * r * 0.68;
      pos.push(cx + lx * Math.cos(a) - lz * Math.sin(a), 0.004, cz + lx * Math.sin(a) + lz * Math.cos(a));
      col.push(0.5 + light - 0.06, 0, 0);
    }
    for (let i = 0; i < n; i++) idx.push(o, o + 1 + ((i + 1) % n), o + 1 + i);
  };
  frond(0, 0, 0.3, 0.1, 0.05);
  frond(0.13, 0.06, 1.2, 0.08, -0.04);
  frond(-0.09, 0.1, 2.4, 0.075, 0.1);
  frond(0.02, -0.12, 4.0, 0.07, -0.08);
  return geo(pos, col, idx);
}

/** a petal: a cupped oval, paler at its tip */
function petalGeo() {
  const pos = [], col = [], idx = [];
  const NU = 6, NV = 5;
  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    const w = Math.sin(Math.PI * Math.pow(u, 0.8)) * 0.17 + 0.02;
    for (let j = 0; j <= NV; j++) {
      const v = (j / NV) * 2 - 1;
      pos.push(v * w, 0.01 + 0.05 * v * v + 0.03 * u, (u - 0.45) * 0.5);
      col.push(0.5 - 0.08 + u * 0.22 - Math.abs(v) * 0.05, 0, 0);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = i * (NV + 1) + j, b = a + 1, c = a + NV + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return geo(pos, col, idx);
}

/** a winged seed (a maple key): a plump nut and a veined wing fanning from it (ramp2 for the wing) */
function seedGeo() {
  const pos = [], col = [], idx = [];
  // the nut: a little dome
  const o = 0;
  pos.push(0, 0.075, 0);
  col.push(0.5 + 0.12, 0, 0);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    pos.push(Math.cos(t) * 0.11, 0.01, Math.sin(t) * 0.085);
    col.push(0.5 - 0.1, 0, 0);
  }
  for (let i = 0; i < n; i++) idx.push(o, o + 1 + ((i + 1) % n), o + 1 + i);
  // the wing: a flat paddle out to one side, broad at its end, a dark vein along its leading edge
  const NU = 7;
  const w0 = pos.length / 3;
  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    const x = 0.06 + u * 0.62;
    const lead = -0.06 - 0.02 * Math.sin(u * Math.PI);
    const trail = 0.03 + 0.17 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.95)), 0.7);
    pos.push(x, 0.012 + 0.02 * u, lead, x, 0.008, trail);
    col.push(0.5 - 0.16, 1, 0, 0.5 + 0.06 - u * 0.04, 1, 0);
  }
  for (let i = 0; i < NU; i++) {
    const a = w0 + i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  return geo(pos, col, idx);
}

/** a small fallen leaf (autumn): an oval with a pointed tip and a midrib line */
function smallLeafGeo() {
  const pos = [], col = [], idx = [];
  const NU = 7, NV = 4;
  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    const w = Math.pow(Math.sin(Math.PI * u), 0.8) * 0.26;
    for (let j = 0; j <= NV; j++) {
      const v = (j / NV) * 2 - 1;
      pos.push(v * w, 0.012 + 0.05 * v * v, (u - 0.5) * 0.8);
      col.push(0.5 + (Math.abs(v) < 0.3 ? 0.1 : -0.04) - Math.abs(v) * 0.08, 0, 0);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = i * (NV + 1) + j, b = a + 1, c = a + NV + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return geo(pos, col, idx);
}

export function buildBits({ scene, grid, sample, water, level, env }) {
  const rng = new Rng(9311);
  // looping drift paths over open water: a centre, two radii and a speed; every point of the loop on open water at
  // the wanted distance from the shore
  const loops = [];
  const pick = (minShore, maxShore, rMin, rMax, tries = 400) => {
    for (let k = 0; k < tries; k++) {
      const x = lerp(grid.x0, grid.x0 + grid.nx * 0.25, rng.next());
      const z = lerp(grid.z0, grid.z0 + grid.nz * 0.25, rng.next());
      const s = sample(x, z);
      if (!s || s.shore < minShore || s.shore > maxShore) continue;
      const rx = rng.float(rMin, rMax), rz = rng.float(rMin, rMax);
      let ok = true;
      for (let i = 0; i < 12 && ok; i++) {
        const a = (i / 12) * TAU;
        const q = sample(x + Math.cos(a) * rx, z + Math.sin(a) * rz);
        if (!q || q.shore < minShore * 0.7) ok = false;
      }
      if (!ok) continue;
      if (loops.some((l) => Math.hypot(l.x - x, l.z - z) < 0.9)) continue;
      const loop = { x, z, rx, rz, w: rng.float(0.012, 0.03) * (rng.chance(0.5) ? 1 : -1), ph: rng.float(0, TAU), spin: rng.float(-0.06, 0.06), ry: rng.float(0, TAU) };
      loops.push(loop);
      return loop;
    }
    return null;
  };
  const kinds = [];
  const mk = (name, g, mat, n) => {
    const m = new THREE.InstancedMesh(g, mat, Math.max(1, n));
    m.name = name;
    m.count = 0;
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const flatOpts = { grain: 0.5, mottle: 0.3, speckle: 0.8, outline: -1, sunK: 0.55, skyK: 0.3, snow: 0, wet: 0 };
  const duck = { mesh: mk('water:duckweed', duckGeo(), makeVaryingMaterial({ ramp: 'twater.duck', ...flatOpts }), 64), items: [] };
  const petal = { mesh: mk('water:petals', petalGeo(), makeVaryingMaterial({ ramp: 'twater.petal', ...flatOpts }), 8), items: [] };
  const seed = { mesh: mk('water:seed', seedGeo(), makeVaryingMaterial({ ramp: 'twater.seed', ramp2: 'twater.wing', ...flatOpts }), 2), items: [] };
  const leaf = { mesh: mk('water:leaves', smallLeafGeo(), makeVaryingMaterial({ ramp: 'twater.leaf', ...flatOpts, grain: 0.7 }), 8), items: [] };
  kinds.push(duck, petal, seed, leaf);
  // duckweed: rafts along the banks (in the lee, a few further out); each loop carries a little cluster
  for (let i = 0; i < 16; i++) {
    const l = pick(0.25, 1.8, 0.2, 0.7);
    if (!l) continue;
    const n = rng.int(2, 4);
    for (let k = 0; k < n; k++) duck.items.push({ l, ox: rng.float(-0.35, 0.35), oz: rng.float(-0.35, 0.35), ry: rng.float(0, TAU), s: rng.float(0.8, 1.25), season: [0, 1, 2] });
  }
  for (let i = 0; i < 6; i++) {
    const l = pick(0.4, 6, 0.4, 2.2);
    if (l) duck.items.push({ l, ox: 0, oz: 0, ry: rng.float(0, TAU), s: rng.float(0.8, 1.1), season: [1] });
  }
  // a petal (more in spring), the seed, small leaves in autumn
  for (let i = 0; i < 5; i++) {
    const l = pick(0.8, 6, 0.8, 3.2);
    if (l) petal.items.push({ l, ox: 0, oz: 0, ry: rng.float(0, TAU), s: rng.float(0.85, 1.1), season: i === 0 ? [0, 1] : [0], ring: i === 0 });
  }
  {
    const l = pick(1.2, 6, 1.2, 3.5);
    if (l) seed.items.push({ l, ox: 0, oz: 0, ry: rng.float(0, TAU), s: 1, season: [0, 1, 2, 3], ring: true });
  }
  for (let i = 0; i < 6; i++) {
    const l = pick(0.6, 6, 0.6, 3);
    if (l) leaf.items.push({ l, ox: 0, oz: 0, ry: rng.float(0, TAU), s: rng.float(0.8, 1.15), season: [2] });
  }
  const rings = [...petal.items, ...seed.items].filter((it) => it.ring).map((it) => ({ it, h: water.addFloat({ x: it.l.x, z: it.l.z, rx: 0.3, rz: 0.24, ry: 0, k: 0.5 }) }));

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Pv = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  let seasonNow = -1;
  function place(it, t) {
    const l = it.l;
    const a = l.ph + t * l.w;
    const wob = vnoise(t * 0.05 + l.x, l.z, 851) - 0.5;
    const x = l.x + Math.cos(a) * l.rx + it.ox + wob * 0.2;
    const z = l.z + Math.sin(a) * l.rz + it.oz;
    it.x = x;
    it.z = z;
    it.yaw = l.ry + it.ry + t * l.spin;
    return it;
  }
  function update(dt, t) {
    const season = Math.round(env.seasonValue ?? env.season ?? 1) % 4;
    if (season !== seasonNow) seasonNow = season;
    for (const k of kinds) {
      let n = 0;
      for (const it of k.items) {
        if (!it.season.includes(seasonNow)) continue;
        place(it, t);
        Pv.set(it.x, level + 0.004 + Math.sin(t * 1.3 + it.l.ph) * 0.004, it.z);
        Q.setFromAxisAngle(Y, it.yaw);
        S.setScalar(it.s);
        M.compose(Pv, Q, S);
        k.mesh.setMatrixAt(n++, M);
      }
      k.mesh.count = n;
      k.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const r of rings) {
      const on = r.it.season.includes(seasonNow);
      r.h.set(r.it.x ?? r.it.l.x, r.it.z ?? r.it.l.z, r.it.yaw ?? 0, on ? 0.45 : 0);
    }
  }
  update(0, 0);
  const count = () => kinds.reduce((a, k) => a + k.mesh.count, 0);
  return { update, kinds, count, calls: () => kinds.filter((k) => k.mesh.count > 0).length };
}
