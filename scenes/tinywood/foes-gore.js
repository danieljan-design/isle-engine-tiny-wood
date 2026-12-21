import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeVaryingMaterial } from '../../engine/material.js';
import { Particles } from '../../engine/particles.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { hexToLinear, defineRamp } from '../../engine/palette.js';
import { ellipsoid, capsule, cylinder, warp, clamp } from '../crypt/hero-kit.js';
import { RAMP, defineFoeRamps } from './foes-kit.js';

// The gore (the dark rework, Dec 4; docs/tinywood/fight.md), level C of the tone sketch. Orcs bleed red, spiders a
// yellow-green ichor. A hit sprays; the drops leave specks where they land; a kill leaves a pool that spreads and
// stays; a burst throws lumps; a leg, an arm or a head can come off and lies where it fell.
//
// Cheap: one particle layer for the drops, one instanced mesh for every pool and speck (one draw call), one for the
// lumps, one for the limbs, one for heads, and one sheet for the flood (Old Mother Silk's end: ichor over the whole
// arena floor, hugging the ground). Everything is pooled: nothing is allocated after the build.
//   GORE.pools pools (the oldest dries up and goes), GORE.specks specks, GORE.chunks lumps, GORE.limbs, GORE.heads.
// World event 'gore' { type: 'spray' | 'pool' | 'pop' | 'burst' | 'limb' | 'head' | 'blast' | 'flood', family, x, y, z }.

// (fixer B, Dec 7: CRITIC-final 18, "pushed") the gore read as mud at play zoom. Pools half again as wide and darker
// with a wet red sheen, specks and drops bigger, more drops per hit, lumps and limbs fatter with a pale bone end, a
// hatchling's pop leaves a splat, a boss's end throws more and floods its ground. More kept, slower to go. Same meshes
// and draw calls: only the capacities and the sizes went up.
export const GORE = {
  pools: 96, // spreading pools kept (the oldest shrinks away)
  specks: 320, // small landed drops (the oldest is replaced)
  chunks: 64,
  limbs: 30,
  heads: 8,
  drops: 1100, // particles in the air at once
  grow: 7, // seconds a pool takes to spread to its full size
  dry: 3.0, // seconds the oldest pool takes to go
  poolK: 1.5, // every pool's radius, times
  speckK: 1.7, // every speck's radius, times
  sprayK: 1.6, // drops per hit, times
  chunkK: 1.5, // a thrown lump's size, times (not the pinned stumps)
  limbK: 1.3, // a thrown limb's size, times
  settle: -0.05, // a pool's light once spread (darker than fresh)
  fresh: 0.07, // a pool's light as it spreads
};
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const FAM = { orc: 0, elf: 0, spider: 1 }; // the blend towards the ichor ramp

function tint(g, light, blend = 0) {
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    c[i * 3] = 0.5 + (typeof light === 'function' ? light(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)) : light);
    c[i * 3 + 1] = blend;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}

/** a pool seen from above: a ragged blob of radius about 1 lying on y = 0, a wet lighter patch off its middle, drops round it */
function poolGeometry() {
  const fan = (cx, cz, r, n, rag, y, lightRim, lightMid, seed) => {
    const pos = [], col = [];
    const R = [];
    for (let i = 0; i < n; i++) R.push(r * (1 - rag + rag * (0.5 + 0.5 * Math.sin(i * 2.4 + seed) * Math.cos(i * 1.3 + seed * 2.1)) + (i % 3 === 0 ? rag * 0.35 : 0)));
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU;
      const r0 = R[i], r1 = R[(i + 1) % n];
      pos.push(cx, y, cz, cx + Math.sin(a0) * r0, y, cz + Math.cos(a0) * r0, cx + Math.sin(a1) * r1, y, cz + Math.cos(a1) * r1);
      col.push(0.5 + lightMid, 0, 0, 0.5 + lightRim, 0, 0, 0.5 + lightRim, 0, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
    const nrm = new Float32Array(pos.length);
    for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    return g;
  };
  const parts = [fan(0, 0, 1, 16, 0.3, 0, -0.26, -0.02, 1.7), fan(-0.18, 0.12, 0.42, 9, 0.25, 0.004, 0.14, 0.34, 4.2)];
  for (const [a, d, r] of [[0.6, 1.22, 0.14], [2.3, 1.3, 0.1], [3.9, 1.18, 0.16], [5.2, 1.36, 0.08], [1.4, 1.5, 0.07], [4.6, 1.42, 0.11]]) parts.push(fan(Math.sin(a) * d, Math.cos(a) * d, r, 6, 0.2, 0, -0.14, 0.04, a));
  return mergeGeometries(parts, false);
}
function chunkGeometry() {
  const g = warp(ellipsoid(1, 0.72, 0.85, 0, 0, 0, 7, 5), (v) => {
    const k = 1 + 0.28 * Math.sin(v.x * 5.1 + v.y * 3.3) * Math.cos(v.z * 4.7);
    v.multiplyScalar(k);
  });
  return tint(g, (x, y) => 0.1 * clamp(y, -1, 1));
}
/** a leg or an arm: two segments with a bend, about 1 long, lying along +z. (fixer B) fatter, and the torn end is a
 *  wet dark ring with a pale knob of bone through it (the top two tones of tw.gore.limb are bone) */
function limbGeometry() {
  return mergeGeometries([
    tint(capsule([0, 0, -0.46], [0, 0.16, 0], 0.13, 5, 1), -0.08),
    tint(capsule([0, 0.16, 0], [0, 0, 0.5], 0.1, 5, 1), -0.1),
    tint(ellipsoid(0.15, 0.13, 0.07, 0, 0, -0.5, 6, 4), 0.1, 1), // the torn end: wet
    tint(ellipsoid(0.07, 0.07, 0.1, 0, 0.01, -0.6, 5, 3), 0.62), // the bone
  ], false);
}
/** an orc's head, cap on, about 1 across (ramp skin, ramp2 iron) */
function headGeometry() {
  const cap = new THREE.SphereGeometry(0.56, 8, 4, 0, TAU, 0, Math.PI * 0.5).translate(0, 0.12, 0);
  return mergeGeometries([
    tint(ellipsoid(0.5, 0.46, 0.52, 0, 0, 0, 8, 6), (x, y) => 0.06 * y),
    tint(ellipsoid(0.44, 0.26, 0.42, 0, -0.26, 0.14, 7, 5), -0.05),
    tint(cap, 0.04, 1),
    tint(cylinder([0.24, -0.2, 0.44], [0.27, 0.1, 0.5], 0.07, 0.01, 4), 0.5, 1),
    tint(cylinder([-0.24, -0.2, 0.44], [-0.27, 0.1, 0.5], 0.07, 0.01, 4), 0.5, 1),
  ], false);
}

export function makeGore(K) {
  defineFoeRamps();
  const { scene, world } = K;
  const WET = { grain: 0.1, mottle: 0, speckle: 0.2, ditherW: 0.2, sunK: 0.45, skyK: 0.4, wrap: 0.2, lift: 0.1, snow: 0, wet: 0, lampK: 0.8, outline: 0.5 };
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _e = new THREE.Euler();
  const UP = new THREE.Vector3(0, 1, 0);
  const _c = new THREE.Color();

  function instanced(name, geo, mat, cap, shadow = false) {
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < cap; i++) {
      mesh.setMatrixAt(i, ZERO);
      mesh.setColorAt(i, _c.setRGB(0.5, 0, 0));
    }
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    if (shadow) mesh.layers.enable(LAYER_SHADOW);
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  }

  // ---- the drops ---------------------------------------------------------------------------------------------------
  const drops = new Particles({ capacity: GORE.drops, lit: 0.45, name: 'tw:gore:drops' });
  scene.add(drops.points);
  const COL = [
    [hexToLinear('#c8141a'), hexToLinear('#8e0c12'), hexToLinear('#e8342a')],
    [hexToLinear('#a8cc20'), hexToLinear('#6e8c10'), hexToLinear('#d4ee4c')],
  ];
  const E = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 1, color: COL[0][0], glow: 0, gravity: 9, drag: 0, shape: 0 };
  // specks that are still in the air: they land when their drop does
  const Q = 96;
  const qT = new Float32Array(Q), qX = new Float32Array(Q), qY = new Float32Array(Q), qZ = new Float32Array(Q), qR = new Float32Array(Q), qF = new Uint8Array(Q);
  let qHead = 0;
  let time = 0;

  // ---- pools and specks: one instanced mesh ------------------------------------------------------------------------
  const NP = GORE.pools, NS = GORE.specks;
  const poolMat = makeVaryingMaterial({ ...WET, ramp: RAMP.blood, ramp2: RAMP.ichor, outline: 0.35, owner: 'tw-gore-pool' });
  poolMat.polygonOffset = true;
  poolMat.polygonOffsetFactor = -2;
  poolMat.polygonOffsetUnits = -2;
  const pools = instanced('tw:gore:pools', poolGeometry(), poolMat, NP + NS);
  // a pool: where, how it lies, how big it is and will be
  const pOn = new Uint8Array(NP), pX = new Float32Array(NP), pY = new Float32Array(NP), pZ = new Float32Array(NP), pR = new Float32Array(NP), pR1 = new Float32Array(NP), pYaw = new Float32Array(NP), pT = new Float32Array(NP), pGrow = new Float32Array(NP), pBorn = new Float64Array(NP), pDry = new Float32Array(NP), pSq = new Float32Array(NP);
  const pQ = new Float32Array(NP * 4);
  let stamp = 0, speckAt = 0, nPools = 0, nSpecks = 0;
  let poolsDirty = false;

  /** how the ground lies at (x, z) near height y: its height, and its normal in _n */
  function groundAt(x, z, y) {
    const hg = world.heightAt(x, z);
    const hs = world.standHeight(x, z, y ?? hg);
    if (Math.abs(hs - hg) > 0.04) {
      _n.set(0, 1, 0); // on a stump, a cap, a plank: flat
      return hs;
    }
    const e = 0.25;
    _n.set(world.heightAt(x - e, z) - world.heightAt(x + e, z), 2 * e, world.heightAt(x, z - e) - world.heightAt(x, z + e)).normalize();
    if (_n.y < 0.6) _n.set(0, 1, 0);
    return hg;
  }
  function writePool(slot, x, y, z, r, yaw, sq, fam, light) {
    _q.setFromUnitVectors(UP, _n);
    _q2.setFromAxisAngle(UP, yaw);
    _q.multiply(_q2);
    _m.compose(_p.set(x, y + 0.02, z), _q, _s.set(r * sq, 1, r / sq));
    pools.setMatrixAt(slot, _m);
    pools.setColorAt(slot, _c.setRGB(0.5 + light, fam, 0));
    poolsDirty = true;
    pools.visible = true;
  }
  function freePool() {
    let old = -1;
    for (let i = 0; i < NP; i++) {
      if (!pOn[i]) return i;
      if (old < 0 || pBorn[i] < pBorn[old]) old = i;
    }
    return old;
  }

  // ---- the flood: one wide sheet that follows the ground, ragged at its edge, spreading from its middle --------------
  const FA = 36, FR = 10; // spokes and rings
  const fN = 1 + FA * FR;
  const fPos = new Float32Array(fN * 3), fCol = new Float32Array(fN * 3), fNrm = new Float32Array(fN * 3);
  const fRag = new Float32Array(FA);
  for (let i = 0; i < FA; i++) fRag[i] = 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(i * 2.4 + 1.3) * Math.cos(i * 1.1 + 0.4)) - (i % 5 === 0 ? 0.08 : 0);
  for (let i = 0; i < fN; i++) fNrm[i * 3 + 1] = 1;
  const fIdx = [];
  for (let i = 0; i < FA; i++) {
    const j = (i + 1) % FA;
    fIdx.push(0, 1 + i * FR, 1 + j * FR);
    for (let r = 0; r < FR - 1; r++) fIdx.push(1 + i * FR + r, 1 + i * FR + r + 1, 1 + j * FR + r, 1 + j * FR + r, 1 + i * FR + r + 1, 1 + j * FR + r + 1);
  }
  const floodGeo = new THREE.BufferGeometry();
  floodGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3).setUsage(THREE.DynamicDrawUsage));
  floodGeo.setAttribute('color', new THREE.BufferAttribute(fCol, 3).setUsage(THREE.DynamicDrawUsage));
  floodGeo.setAttribute('normal', new THREE.BufferAttribute(fNrm, 3));
  floodGeo.setIndex(fIdx);
  // (look fixer 2, Dec 7) Old Mother Silk's flood is a dark wet ichor, not the pools' bright lawn green: a near-black
  // olive with a sick yellow-green sheen on its wet streaks, darker than the arena's moss so it reads as a stain
  defineRamp('tw.gore.ichor.flood', ['#040506', '#080b0a', '#0d130e', '#141d10', '#1e2a14', '#33421c', '#6d7c4a']);
  const floodMat = makeVaryingMaterial({ ...WET, ramp: RAMP.blood, ramp2: 'tw.gore.ichor.flood', outline: 0.35, owner: 'tw-gore-flood' });
  // (over the kill's own pools, so the bright pools under her do not show through the stain)
  floodMat.polygonOffset = true;
  floodMat.polygonOffsetFactor = -4;
  floodMat.polygonOffsetUnits = -4;
  const floodMesh = new THREE.Mesh(floodGeo, floodMat);
  floodMesh.name = 'tw:gore:flood';
  floodMesh.frustumCulled = false;
  floodMesh.visible = false;
  scene.add(floodMesh);
  const FL = { on: false, x: 0, z: 0, r: 0, r1: 0, t: 0, grow: 1, fam: 1 };
  function writeFlood(r) {
    FL.r = r;
    fPos[0] = FL.x;
    fPos[1] = world.heightAt(FL.x, FL.z) + 0.05;
    fPos[2] = FL.z;
    fCol[0] = 0.42;
    fCol[1] = FL.fam;
    for (let i = 0; i < FA; i++) {
      const a = (i / FA) * TAU, sa = Math.sin(a), ca = Math.cos(a);
      for (let j = 0; j < FR; j++) {
        const u = (j + 1) / FR;
        const rr = r * u * (1 + (fRag[i] - 1) * u * u);
        const o = (1 + i * FR + j) * 3;
        const x = FL.x + sa * rr, z = FL.z + ca * rr;
        fPos[o] = x;
        fPos[o + 1] = world.heightAt(x, z) + 0.05 - (j === FR - 1 ? 0.03 : 0);
        fPos[o + 2] = z;
        // wet and lighter in streaks near the middle, dark at the edge; (look fixer 2) a few bright wet streaks on the
        // dark stain, its sheen, so it reads on the arena floor at night
        const sw = Math.sin(i * 1.9 + j * 1.3) * Math.cos(i * 0.7 - j * 2.1);
        fCol[o] = 0.5 + (j === FR - 1 ? -0.3 : -0.18 + 0.07 * sw + 0.05 * (1 - u) + (sw > 0.3 ? 0.36 : 0));
        fCol[o + 1] = FL.fam;
      }
    }
    floodGeo.attributes.position.needsUpdate = true;
    floodGeo.attributes.color.needsUpdate = true;
  }

  // ---- lumps, limbs, heads: thrown, then lying ---------------------------------------------------------------------
  function makeBits(name, geo, mat, cap) {
    const mesh = instanced(name, geo, mat, cap, true);
    return {
      mesh, cap, n: 0, at: 0, dirty: false,
      on: new Uint8Array(cap), x: new Float32Array(cap), y: new Float32Array(cap), z: new Float32Array(cap),
      vx: new Float32Array(cap), vy: new Float32Array(cap), vz: new Float32Array(cap),
      size: new Float32Array(cap), yaw: new Float32Array(cap), roll: new Float32Array(cap), spin: new Float32Array(cap),
      fam: new Uint8Array(cap), light: new Float32Array(cap), rest: new Float32Array(cap), drip: new Float32Array(cap),
    };
  }
  const chunks = makeBits('tw:gore:chunks', chunkGeometry(), makeVaryingMaterial({ ...WET, ramp: RAMP.blood, ramp2: RAMP.ichor, lift: 0.14 }), GORE.chunks);
  // the orc's sallow skin in its five low tones, bone in its top two (only the torn end's knob reaches them)
  defineRamp('tw.gore.limb', ['#171b13', '#252b1e', '#363f2b', '#4a5438', '#5f6a47', '#b4ab8c', '#e2dbc0']);
  const limbs = makeBits('tw:gore:limbs', limbGeometry(), makeVaryingMaterial({ ...WET, ramp: 'tw.gore.limb', ramp2: RAMP.chitin, lift: 0.2, outline: 0.9 }), GORE.limbs);
  const heads = makeBits('tw:gore:heads', headGeometry(), makeVaryingMaterial({ ...WET, ramp: RAMP.skin, ramp2: RAMP.iron, lift: 0.18, outline: 1 }), GORE.heads);

  function throwBit(B, x, y, z, vx, vy, vz, size, fam, light = 0, rest = 0.4) {
    // a free slot, else the oldest (round and round)
    let i = -1;
    for (let k = 0; k < B.cap; k++) {
      if (!B.on[k]) {
        i = k;
        break;
      }
    }
    if (i < 0) {
      i = B.at;
      B.at = (B.at + 1) % B.cap;
    }
    B.on[i] = 1;
    B.x[i] = x; B.y[i] = y; B.z[i] = z;
    B.vx[i] = vx; B.vy[i] = vy; B.vz[i] = vz;
    B.size[i] = size;
    B.yaw[i] = Math.random() * TAU;
    B.roll[i] = Math.random() * TAU;
    B.spin[i] = rnd(6, 14) * (Math.random() < 0.5 ? -1 : 1);
    B.fam[i] = fam;
    B.light[i] = light;
    B.rest[i] = rest;
    B.drip[i] = 0;
    B.mesh.setColorAt(i, _c.setRGB(0.5 + light, fam, 0));
    B.mesh.instanceColor.needsUpdate = true;
    B.mesh.visible = true;
    B.dirty = true;
    return i;
  }
  function stepBits(B, dt, bleeds) {
    for (let i = 0; i < B.cap; i++) {
      if (B.on[i] !== 1) continue;
      B.vy[i] -= 13 * dt;
      B.x[i] += B.vx[i] * dt;
      B.y[i] += B.vy[i] * dt;
      B.z[i] += B.vz[i] * dt;
      B.roll[i] += B.spin[i] * dt;
      const floor = world.standHeight(B.x[i], B.z[i], B.y[i] + 0.3) + B.size[i] * B.rest[i];
      if (B.y[i] <= floor) {
        B.y[i] = floor;
        if (B.vy[i] < -2.2) {
          // one bounce, wet
          B.vy[i] *= -0.3;
          B.vx[i] *= 0.5;
          B.vz[i] *= 0.5;
          B.spin[i] *= 0.5;
          if (bleeds) api.speck(B.fam[i], B.x[i], B.z[i], B.size[i] * 1.2, B.y[i]);
        } else {
          B.on[i] = 2; // lying
          B.roll[i] = 0;
          if (bleeds) api.speck(B.fam[i], B.x[i], B.z[i], B.size[i] * 1.6, B.y[i]);
        }
      } else if (bleeds) {
        B.drip[i] += dt;
        if (B.drip[i] > 0.05) {
          B.drip[i] = 0;
          drop(B.fam[i], B.x[i], B.y[i], B.z[i], rnd(-0.4, 0.4), rnd(-0.2, 0.5), rnd(-0.4, 0.4), false);
        }
      }
      B.dirty = true;
    }
  }
  function drawBits(B) {
    if (!B.dirty) return;
    B.dirty = false;
    for (let i = 0; i < B.cap; i++) {
      if (!B.on[i]) continue;
      _e.set(B.roll[i], B.yaw[i], B.on[i] === 2 ? 0 : B.roll[i] * 0.6, 'YXZ');
      _m.compose(_p.set(B.x[i], B.y[i], B.z[i]), _q.setFromEuler(_e), _s.setScalar(B.size[i]));
      B.mesh.setMatrixAt(i, _m);
      if (B.on[i] === 2) B.on[i] = 3; // written at rest: never again
    }
    B.mesh.instanceMatrix.needsUpdate = true;
  }
  function clearBits(B) {
    B.on.fill(0);
    for (let i = 0; i < B.cap; i++) B.mesh.setMatrixAt(i, ZERO);
    B.mesh.instanceMatrix.needsUpdate = true;
    B.mesh.visible = false;
    B.dirty = false;
  }

  /** one drop in the air. It dies as it lands; with `mark` it leaves a speck there. */
  function drop(fam, x, y, z, vx, vy, vz, mark) {
    const g = 9;
    const floor = world.heightAt(x + vx * 0.3, z + vz * 0.3);
    const h = Math.max(0.02, y - floor);
    const T = Math.min(1.6, (vy + Math.sqrt(vy * vy + 2 * g * h)) / g);
    const pal = COL[fam];
    E.x = x; E.y = y; E.z = z;
    E.vx = vx; E.vy = vy; E.vz = vz;
    E.life = T;
    E.size = Math.random() < 0.3 ? 3 : 2;
    E.color = pal[(Math.random() * 3) | 0];
    E.glow = fam ? 0.25 : 0.12; // a little of its own light, so it reads in the dark
    drops.emit(E);
    if (mark) {
      const i = qHead;
      qHead = (qHead + 1) % Q;
      qT[i] = time + T;
      qX[i] = x + vx * T;
      qZ[i] = z + vz * T;
      qY[i] = y;
      qR[i] = rnd(0.06, 0.15);
      qF[i] = fam + 1;
    }
  }
  const emit = (type, family, x, y, z) => world.emit('gore', { type, family, x, y, z });

  const api = {
    drops, pools, chunks, limbs, heads,
    /** a hit: n drops thrown along (dx, dy, dz) from (x, y, z), some of them marking the ground */
    spray(family, x, y, z, dx = 0, dy = 0, dz = 0, n = 8, speed = 3.2) {
      const fam = FAM[family] ?? 0;
      n = Math.round(n * GORE.sprayK);
      for (let i = 0; i < n; i++) {
        const s = speed * rnd(0.25, 1.15);
        drop(fam, x + rnd(-0.05, 0.05), y + rnd(-0.05, 0.05), z + rnd(-0.05, 0.05), dx * s + rnd(-1.3, 1.3), dy * s + rnd(0.4, 2.8), dz * s + rnd(-1.3, 1.3), i % 2 === 0);
      }
      emit('spray', family, x, y, z);
    },
    /** a small mark on the ground, there at once */
    speck(fam, x, z, r = 0.1, y) {
      if (typeof fam === 'string') fam = FAM[fam] ?? 0;
      const slot = NP + speckAt;
      speckAt = (speckAt + 1) % NS;
      nSpecks = Math.min(NS, nSpecks + 1);
      const gy = groundAt(x, z, y);
      writePool(slot, x, gy, z, r * GORE.speckK, Math.random() * TAU, rnd(0.7, 1.4), fam, rnd(-0.02, 0.1));
    },
    /** a pool that spreads from almost nothing to r over `grow` seconds and stays */
    pool(family, x, z, r = 0.6, grow = GORE.grow, y) {
      const fam = FAM[family] ?? 0;
      r *= GORE.poolK;
      const i = freePool();
      if (pOn[i] && !pDry[i]) nPools--;
      pOn[i] = 1;
      pX[i] = x;
      pZ[i] = z;
      pY[i] = groundAt(x, z, y);
      pQ[i * 4] = _n.x; pQ[i * 4 + 1] = _n.y; pQ[i * 4 + 2] = _n.z;
      pR[i] = r * 0.22;
      pR1[i] = r;
      pYaw[i] = Math.random() * TAU;
      pSq[i] = rnd(0.8, 1.25);
      pT[i] = 0;
      pGrow[i] = Math.max(0.05, grow);
      pBorn[i] = ++stamp;
      pDry[i] = 0;
      pQ[i * 4 + 3] = fam;
      nPools++;
      if (nPools > NP - 6) {
        // nearly full: the oldest pool starts to dry up
        let old = -1;
        for (let k = 0; k < NP; k++) if (pOn[k] && !pDry[k] && (old < 0 || pBorn[k] < pBorn[old])) old = k;
        if (old >= 0 && old !== i) {
          pDry[old] = 1e-3;
          nPools--;
        }
      }
      writePool(i, x, pY[i], z, pR[i], pYaw[i], pSq[i], fam, GORE.fresh);
      emit('pool', family, x, pY[i], z);
      return i;
    },
    /** a lump of meat or gunk, thrown */
    chunk(family, x, y, z, vx, vy, vz, size = 0.1) {
      return throwBit(chunks, x, y, z, vx, vy, vz, size * GORE.chunkK, FAM[family] ?? 0, rnd(-0.08, 0.08), 0.45);
    },
    /** a lump that stays where it is put (a neck's stump, a torn waist) */
    pin(family, x, y, z, size = 0.1) {
      const i = throwBit(chunks, x, y, z, 0, 0, 0, size, FAM[family] ?? 0, 0.05, 0);
      chunks.on[i] = 2;
      return i;
    },
    movePin(i, x, y, z) {
      if (i < 0 || !chunks.on[i]) return;
      chunks.x[i] = x; chunks.y[i] = y; chunks.z[i] = z;
      chunks.on[i] = 2;
      chunks.dirty = true;
    },
    /** a leg (a spider's: dark) or an arm (an orc's: its skin), thrown, with a trail */
    limb(family, x, y, z, vx, vy, vz, size = 0.5) {
      const fam = FAM[family] ?? 0;
      throwBit(limbs, x, y, z, vx, vy, vz, size * GORE.limbK, fam, 0, 0.16);
      api.spray(family, x, y, z, vx * 0.3, 0.5, vz * 0.3, 7, 2.4);
      emit('limb', family, x, y, z);
    },
    /** an orc's head, off */
    head(x, y, z, vx, vy, vz, size = 0.3) {
      throwBit(heads, x, y, z, vx, vy, vz, size, 0, 0, 0.42);
      emit('head', 'orc', x, y, z);
    },
    /** a hatchling pops: a burst of ichor, a splat, little legs */
    pop(family, x, y, z, k = 1) {
      const fam = FAM[family] ?? 1;
      for (let i = 0; i < 40; i++) {
        const a = Math.random() * TAU, s = rnd(0.8, 3.8);
        drop(fam, x, y + 0.1, z, Math.cos(a) * s, rnd(0.8, 4.2), Math.sin(a) * s, i % 2 === 0);
      }
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * TAU, s = rnd(1.2, 2.8);
        if (i < 3) throwBit(limbs, x, y + 0.12, z, Math.cos(a) * s, rnd(2, 3.6), Math.sin(a) * s, 0.3 * k, 1, 0, 0.16);
        throwBit(chunks, x, y + 0.12, z, Math.sin(a) * s, rnd(1.6, 3.2), Math.cos(a) * s, rnd(0.08, 0.13) * k, fam, 0, 0.45);
      }
      // the splat: a pool there at once that stays, and a star of specks round it
      api.pool(family, x, z, 0.44 * k, 0.25, y);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + rnd(-0.2, 0.2), d = rnd(0.55, 1.2) * k;
        api.speck(fam, x + Math.sin(a) * d, z + Math.cos(a) * d, rnd(0.06, 0.12), y);
      }
      emit('pop', family, x, y, z);
    },
    /** something bursts (an abdomen): many drops, lumps, a wide pool that spreads fast */
    burst(family, x, y, z, k = 1, dx = 0, dz = 0) {
      const fam = FAM[family] ?? 0;
      const big = Math.max(1, Math.min(3, k));
      for (let i = 0, n = Math.round(64 * big); i < n; i++) {
        const a = Math.random() * TAU, s = rnd(0.8, 4.6) * Math.sqrt(big);
        drop(fam, x, y, z, Math.cos(a) * s + dx * 2, rnd(0.6, 5), Math.sin(a) * s + dz * 2, i % 2 === 0);
      }
      for (let i = 0, n = Math.round(8 * big); i < n; i++) {
        const a = Math.random() * TAU, s = rnd(1.4, 3.8);
        throwBit(chunks, x, y, z, Math.cos(a) * s + dx * 1.5, rnd(2, 4.6), Math.sin(a) * s + dz * 1.5, rnd(0.07, 0.15) * k * GORE.chunkK, fam, rnd(-0.08, 0.08), 0.45);
      }
      api.pool(family, x, z, 0.78 * k, 1.6, y);
      emit('burst', family, x, y, z);
    },
    /** a flood: one sheet of it that spreads over the ground to r metres in `grow` seconds (0: there at once) and stays */
    flood(family, x, z, r = 6, grow = 5, y) {
      FL.on = true;
      FL.x = x;
      FL.z = z;
      FL.r1 = r;
      FL.t = 0;
      FL.grow = Math.max(0, grow);
      FL.fam = FAM[family] ?? 0;
      floodMesh.visible = true;
      writeFlood(grow > 0 ? r * 0.1 : r);
      emit('flood', family, x, y ?? world.heightAt(x, z), z);
    },
    update(dt) {
      time += dt;
      drops.update(dt);
      if (FL.on && FL.t < FL.grow) {
        FL.t = Math.min(FL.grow, FL.t + dt);
        const u = FL.t / FL.grow;
        const r = FL.r1 * (0.1 + 0.9 * (1 - (1 - u) * (1 - u)));
        if (r - FL.r > 0.05 || u >= 1) writeFlood(r);
      }
      // drops that marked the ground land now
      for (let i = 0; i < Q; i++) {
        if (qF[i] && qT[i] <= time) {
          api.speck(qF[i] - 1, qX[i], qZ[i], qR[i], qY[i]);
          qF[i] = 0;
        }
      }
      // pools spread; the oldest past the cap dries up
      for (let i = 0; i < NP; i++) {
        if (!pOn[i]) continue;
        if (pDry[i] > 0) {
          pDry[i] += dt;
          const k = 1 - pDry[i] / GORE.dry;
          if (k <= 0) {
            pOn[i] = 0;
            pDry[i] = 0;
            pools.setMatrixAt(i, ZERO);
            poolsDirty = true;
            continue;
          }
          _n.set(pQ[i * 4], pQ[i * 4 + 1], pQ[i * 4 + 2]);
          writePool(i, pX[i], pY[i], pZ[i], pR[i] * k, pYaw[i], pSq[i], pQ[i * 4 + 3], GORE.settle);
          continue;
        }
        if (pT[i] < pGrow[i]) {
          pT[i] = Math.min(pGrow[i], pT[i] + dt);
          const u = pT[i] / pGrow[i];
          const r = pR1[i] * (0.22 + 0.78 * (1 - (1 - u) * (1 - u)));
          // in whole steps of about a pixel, so it creeps like pixel art and not like a zoom
          if (Math.abs(r - pR[i]) > 0.035 || u >= 1) {
            pR[i] = r;
            _n.set(pQ[i * 4], pQ[i * 4 + 1], pQ[i * 4 + 2]);
            writePool(i, pX[i], pY[i], pZ[i], r, pYaw[i], pSq[i], pQ[i * 4 + 3], GORE.fresh + (GORE.settle - GORE.fresh) * u);
          }
        }
      }
      stepBits(chunks, dt, true);
      stepBits(limbs, dt, true);
      stepBits(heads, dt, true);
    },
    /** every drawn frame */
    draw() {
      if (poolsDirty) {
        pools.instanceMatrix.needsUpdate = true;
        pools.instanceColor.needsUpdate = true;
        poolsDirty = false;
      }
      drawBits(chunks);
      drawBits(limbs);
      drawBits(heads);
    },
    /** everything gone (the fight is reset) */
    clear() {
      drops.clear();
      pOn.fill(0);
      pDry.fill(0);
      qF.fill(0);
      for (let i = 0; i < NP + NS; i++) pools.setMatrixAt(i, ZERO);
      pools.instanceMatrix.needsUpdate = true;
      pools.visible = false;
      nPools = nSpecks = speckAt = 0;
      FL.on = false;
      floodMesh.visible = false;
      clearBits(chunks);
      clearBits(limbs);
      clearBits(heads);
    },
    stats() {
      const count = (B) => {
        let n = 0;
        for (let i = 0; i < B.cap; i++) if (B.on[i]) n++;
        return n;
      };
      let p = 0;
      for (let i = 0; i < NP; i++) if (pOn[i]) p++;
      return { flood: FL.on ? +FL.r.toFixed(2) : 0, pools: p, specks: nSpecks, chunks: count(chunks), limbs: count(limbs), heads: count(heads), drops: drops.count };
    },
  };
  // a boss's end (Skarn's death, Old Mother Silk's burst): the ground round it soaked, lumps thrown wide
  world.on?.((type, d) => {
    if (type !== 'boss' || !d || !(d.what === 'burst' || (d.id === 'skarn' && d.what === 'death'))) return;
    const fam = d.id === 'skarn' ? 'orc' : 'spider';
    const y = d.y ?? world.heightAt(d.x, d.z);
    api.pool(fam, d.x, d.z, 1.3, 3.5, y);
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * TAU, r = rnd(1.2, 2.6);
      api.pool(fam, d.x + Math.sin(a) * r, d.z + Math.cos(a) * r, rnd(0.25, 0.5), rnd(1, 3), y);
    }
    for (let i = 0; i < 36; i++) {
      const a = Math.random() * TAU, r = rnd(0.8, 4.2);
      api.speck(FAM[fam], d.x + Math.sin(a) * r, d.z + Math.cos(a) * r, rnd(0.05, 0.14), y);
    }
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * TAU, s = rnd(2, 5.5);
      throwBit(chunks, d.x, y + 1, d.z, Math.sin(a) * s, rnd(3, 6), Math.cos(a) * s, rnd(0.12, 0.22), FAM[fam], rnd(-0.08, 0.06), 0.45);
    }
    api.spray(fam, d.x, y + 1, d.z, 0, 1.2, 0, 24, 4.2);
  });
  return api;
}
