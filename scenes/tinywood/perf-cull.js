import * as THREE from 'three';
import { LAYER_SHADOW } from '../../engine/core.js';

// (perf pass, Dec 7 2026; docs/tinywood/perf.md) Draw only what can reach the picture. Tiny Wood only: the engine is
// untouched; this hangs on the scene's own onBeforeRender / onAfterRender, which three calls at the start and end of
// every render(scene, camera), after the world matrices are updated and before anything is culled or drawn.
//
// 1. Instanced meshes laid over the whole land (flora's ground cover, grass and ferns, the props' scatter and lanterns,
//    the rim's stones and dangling roots...) were drawn whole in every pass: their one bounding sphere always meets the
//    view. Their instances are binned in 6 m cells; for each pass only the instances in cells that can matter are
//    copied, in their own order, into a buffer of that pass, and the mesh draws that many. The world pass keeps the
//    cells that meet the camera's frustum. The shadow pass keeps the cells that meet the sun's frustum and whose shadow,
//    swept along the light, can fall inside the camera's frustum. Every instance that touches a drawn pixel or a
//    shadow on one is still drawn, in the same order, so the picture is the same.
// 2. Plain meshes in the shadow pass whose shadow cannot reach the camera's frustum are left out of that pass (their
//    shadow layer bit is cleared for the pass and put back after it).
//
// The source buffers are never touched: code that moves an instance (the grass parting, the lanterns, the clocks) keeps
// writing to mesh.instanceMatrix as before; outside the two passes (raycasts, stats, the sky's tops map) every
// property reads as it always did. A changed source (its version) is binned again before the next pass.
//   ?cull=0  off (the old path)

const CELL = 6; // metres
const SWEEP = 320; // how far a shadow is followed along the light (metres)
const SHADOW_MARGIN = 0.6; // the shadow map's filter and bias (metres)
const FAR = new THREE.Sphere(new THREE.Vector3(1e9, 1e9, 1e9), 0);
const SHADOW_BIT = 1 << LAYER_SHADOW;

export function installCull(ctx) {
  const { scene, engine, rig } = ctx;
  const camMain = rig.camera, camShadow = engine.shadowCam;

  // ---- the grid (cells grow to hold whatever lands in them; boxes only ever grow) ----------------------------------
  const cellId = new Map(); // "ix,iz" -> id
  const boxes = []; // per id: [minx, miny, minz, maxx, maxy, maxz]
  const cellOf = (x, z) => {
    const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
    const k = ix * 100003 + iz;
    let id = cellId.get(k);
    if (id === undefined) {
      id = boxes.length;
      cellId.set(k, id);
      boxes.push([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    }
    return id;
  };
  const grow = (id, x, y, z, r) => {
    const b = boxes[id];
    if (x - r < b[0]) b[0] = x - r;
    if (y - r < b[1]) b[1] = y - r;
    if (z - r < b[2]) b[2] = z - r;
    if (x + r > b[3]) b[3] = x + r;
    if (y + r > b[4]) b[4] = y + r;
    if (z + r > b[5]) b[5] = z + r;
  };

  // ---- the instanced meshes it takes over ----------------------------------------------------------------------------
  const managed = [];
  const _m = new THREE.Matrix4(), _c = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion();
  let pass = null; // 'main' | 'shadow' | null (any other render: the sky's tops, nothing changes)

  function eligible(o) {
    if (!o.isInstancedMesh || o.isSkinnedMesh) return false;
    if (o.instanceMatrix.usage === THREE.DynamicDrawUsage) return false; // the movers (life, leaves, gore, arrows)
    if (o.count < 4) return false;
    for (const k in o.geometry.attributes) if (o.geometry.attributes[k].isInstancedBufferAttribute) return false;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (!o.boundingSphere) o.computeBoundingSphere();
    return o.boundingSphere.radius > 2 * CELL;
  }

  function manage(o) {
    const st = {
      o,
      src: o.instanceMatrix,
      srcCol: o.instanceColor,
      count: o.count,
      bs: o.boundingSphere,
      seen: -1, // the source's version last binned
      seenCol: -1,
      seenCount: -1,
      cells: [], // [id, Uint32Array of instance indices, ascending]
      tmp: new Uint32Array(o.instanceMatrix.count),
      slots: {},
      gen: 0, // bumped on every binning
    };
    const slot = () => ({
      mat: new THREE.InstancedBufferAttribute(new Float32Array(st.src.array.length), 16).setUsage(THREE.DynamicDrawUsage),
      col: st.srcCol ? new THREE.InstancedBufferAttribute(new Float32Array(st.srcCol.array.length), st.srcCol.itemSize).setUsage(THREE.DynamicDrawUsage) : null,
      cnt: 0,
      key: -1,
      gen: -1,
    });
    st.slots.main = slot();
    st.slots.shadow = slot();
    const cur = () => (pass ? st.slots[pass] : null);
    Object.defineProperty(o, 'instanceMatrix', { configurable: true, get: () => cur()?.mat ?? st.src, set: (v) => { st.src = v; st.seen = -1; } });
    Object.defineProperty(o, 'instanceColor', { configurable: true, get: () => (st.srcCol ? cur()?.col ?? st.srcCol : st.srcCol), set: (v) => { st.srcCol = v; st.seen = -1; } });
    Object.defineProperty(o, 'count', { configurable: true, get: () => cur()?.cnt ?? st.count, set: (v) => { st.count = v; } });
    Object.defineProperty(o, 'boundingSphere', { configurable: true, get: () => (cur()?.cnt === 0 ? FAR : st.bs), set: (v) => { st.bs = v; } });
    managed.push(st);
    return st;
  }

  function bin(st) {
    const o = st.o, src = st.src, n = Math.min(st.count, src.count);
    const gs = o.geometry.boundingSphere;
    o.updateWorldMatrix(true, false);
    const w = o.matrixWorld;
    const lists = new Map();
    for (let i = 0; i < n; i++) {
      _m.fromArray(src.array, i * 16).premultiply(w);
      _m.decompose(_c, _q, _s);
      const sc = Math.max(Math.abs(_s.x), Math.abs(_s.y), Math.abs(_s.z));
      _c.copy(gs.center).applyMatrix4(_m);
      if (!Number.isFinite(_c.x) || !Number.isFinite(_c.y) || !Number.isFinite(_c.z)) continue; // never drawn anyway
      // room for what the shaders do to it (wind, the parting, the press): a third of its size and half a metre
      const r = gs.radius * sc * 1.33 + 0.5;
      const id = cellOf(_c.x, _c.z);
      grow(id, _c.x, _c.y, _c.z, r);
      let l = lists.get(id);
      if (!l) lists.set(id, (l = []));
      l.push(i);
    }
    st.cells = [...lists].map(([id, l]) => [id, Uint32Array.from(l)]);
    st.seen = src.version;
    st.seenCol = st.srcCol ? st.srcCol.version : -1;
    st.seenCount = st.count;
    st.gen++;
  }

  function fill(st, s, vis) {
    const tmp = st.tmp;
    let n = 0, runs = 0;
    for (const [id, l] of st.cells) {
      if (!vis[id]) continue;
      tmp.set(l, n);
      n += l.length;
      runs++;
    }
    const idx = runs > 1 ? tmp.subarray(0, n).sort() : tmp.subarray(0, n);
    const a = st.src.array, d = s.mat.array;
    for (let k = 0; k < n; k++) {
      const i = idx[k] * 16, j = k * 16;
      for (let e = 0; e < 16; e++) d[j + e] = a[i + e];
    }
    s.mat.clearUpdateRanges();
    s.mat.addUpdateRange(0, Math.max(1, n) * 16);
    s.mat.needsUpdate = true;
    if (s.col) {
      const ca = st.srcCol.array, cd = s.col.array, z = st.srcCol.itemSize;
      for (let k = 0; k < n; k++) for (let e = 0; e < z; e++) cd[k * z + e] = ca[idx[k] * z + e];
      s.col.clearUpdateRanges();
      s.col.addUpdateRange(0, Math.max(1, n) * z);
      s.col.needsUpdate = true;
    }
    s.cnt = n;
  }

  scene.traverse((o) => {
    if (eligible(o)) manage(o);
  });

  // ---- the frusta -------------------------------------------------------------------------------------------------------
  const fMain = new THREE.Frustum(), fShadow = new THREE.Frustum(), _pm = new THREE.Matrix4();
  const dir = new THREE.Vector3(); // the light's travel (the shadow camera's forward)
  const setFrusta = () => {
    _pm.multiplyMatrices(camMain.projectionMatrix, camMain.matrixWorldInverse);
    fMain.setFromProjectionMatrix(_pm);
    _pm.multiplyMatrices(camShadow.projectionMatrix, camShadow.matrixWorldInverse);
    fShadow.setFromProjectionMatrix(_pm);
    const e = camShadow.matrixWorld.elements;
    dir.set(-e[8], -e[9], -e[10]).normalize();
  };
  // the box's greatest signed distance to a plane, optionally swept along dir by SWEEP
  const boxOut = (planes, b, sweep, margin) => {
    const cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2, cz = (b[2] + b[5]) / 2;
    const hx = (b[3] - b[0]) / 2, hy = (b[4] - b[1]) / 2, hz = (b[5] - b[2]) / 2;
    for (const p of planes) {
      const n = p.normal;
      let d = n.x * cx + n.y * cy + n.z * cz + p.constant + Math.abs(n.x) * hx + Math.abs(n.y) * hy + Math.abs(n.z) * hz;
      if (sweep) d += Math.max(0, SWEEP * (n.x * dir.x + n.y * dir.y + n.z * dir.z));
      if (d < -margin) return true;
    }
    return false;
  };
  const sphereOut = (planes, c, r, sweep, margin) => {
    for (const p of planes) {
      const n = p.normal;
      let d = n.x * c.x + n.y * c.y + n.z * c.z + p.constant + r;
      if (sweep) d += Math.max(0, SWEEP * (n.x * dir.x + n.y * dir.y + n.z * dir.z));
      if (d < -margin) return true;
    }
    return false;
  };

  // the visible cells of each pass, and a stamp that moves when the set does
  const vis = { main: new Uint8Array(0), shadow: new Uint8Array(0) };
  const stamp = { main: 0, shadow: 0 };
  const visCells = (kind) => {
    const nc = boxes.length;
    let v = vis[kind];
    let changed = false;
    if (v.length !== nc) {
      const nv = new Uint8Array(nc);
      nv.set(v.subarray(0, Math.min(v.length, nc)));
      vis[kind] = v = nv;
      changed = true;
    }
    for (let id = 0; id < nc; id++) {
      const b = boxes[id];
      let on;
      if (kind === 'main') on = !boxOut(fMain.planes, b, false, 0);
      else on = !boxOut(fShadow.planes, b, false, 0) && !boxOut(fMain.planes, b, true, SHADOW_MARGIN);
      const bit = on ? 1 : 0;
      if (v[id] !== bit) {
        v[id] = bit;
        changed = true;
      }
    }
    if (changed) stamp[kind]++;
    return v;
  };

  // ---- plain shadow casters whose shadow cannot reach the view -----------------------------------------------------------
  const dropped = [];
  const _sph = new THREE.Sphere();
  const shadowCull = () => {
    scene.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.frustumCulled || !(o.layers.mask & SHADOW_BIT)) return;
      const g = o.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      _sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      if (sphereOut(fMain.planes, _sph.center, _sph.radius, true, SHADOW_MARGIN)) {
        o.layers.mask &= ~SHADOW_BIT;
        dropped.push(o);
      }
    });
  };

  const visibleChain = (o) => {
    for (let p = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };

  const stats = { main: 0, shadow: 0, binned: 0, filled: 0, dropped: 0 };
  const prevBefore = scene.onBeforeRender, prevAfter = scene.onAfterRender;
  scene.onBeforeRender = function (renderer, sc, camera, target) {
    prevBefore.call(this, renderer, sc, camera, target);
    pass = !api.enabled ? null : camera === camMain ? 'main' : camera === camShadow ? 'shadow' : null;
    if (!pass) return;
    setFrusta();
    // first bin whatever changed (a cell may grow or be new), then judge the cells, then fill
    const todo = [];
    for (const st of managed) {
      const o = st.o;
      if (!visibleChain(o)) continue;
      if (pass === 'shadow' && !(o.layers.mask & SHADOW_BIT)) continue;
      if (st.src.version !== st.seen || st.count !== st.seenCount || (st.srcCol && st.srcCol.version !== st.seenCol)) {
        bin(st);
        stats.binned++;
      }
      todo.push(st);
    }
    const v = visCells(pass);
    let tris = 0;
    for (const st of todo) {
      const s = st.slots[pass];
      if (s.key !== stamp[pass] || s.gen !== st.gen) {
        fill(st, s, v);
        s.key = stamp[pass];
        s.gen = st.gen;
        stats.filled++;
      }
      tris += s.cnt;
    }
    stats[pass] = tris;
    if (pass === 'shadow') {
      shadowCull();
      stats.dropped = dropped.length;
    }
  };
  scene.onAfterRender = function (renderer, sc, camera, target) {
    for (const o of dropped) o.layers.mask |= SHADOW_BIT;
    dropped.length = 0;
    pass = null;
    prevAfter.call(this, renderer, sc, camera, target);
  };

  console.info(`[tinywood] cull: ${managed.length} instanced meshes in ${boxes.length || 'no'} cells of ${CELL} m`);
  const api = {
    enabled: true,
    managed,
    stats,
    /** instances drawn per managed mesh in each pass (the bench) */
    report: () => managed.map((st) => ({ name: st.o.name, all: st.count, main: st.slots.main.cnt, shadow: st.slots.shadow.cnt })),
  };
  return api;
}
