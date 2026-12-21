import * as THREE from 'three';
import { makeVaryingMaterial } from '../../engine/material.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { Rng, clamp, smoothstep } from '../../engine/noise.js';
import './sky-ramps.js';

// Big leaves drifting down from the unseen canopy: oak (about 2.2 m at mouse size, lobed) and beech (about 1.6 m,
// smooth with a pointed tip), each with a midrib fold so its two halves catch the light apart. They come down all day
// in autumn (a few in the other seasons, none in winter's snow) in the pendulum glide of a real falling leaf: swinging
// side to side, slowing at each end of the swing, now and then tumbling over, carried by the wind; on the ground they
// lie a while, then sink away. Real meshes (two instanced draws), so they take the canopy's dapples as they fall.

function leafGeometry(kind) {
  const pos = [], col = [], idx = [];
  const N = 18;
  const len = kind === 'oak' ? 2.2 : 1.6;
  const half = (t) => {
    if (kind === 'oak') {
      // deep round lobes along the blade (four a side), narrow at the stalk and the tip
      const env = Math.sin(Math.pow(t, 0.8) * Math.PI) * 0.9 + 0.1;
      const lobes = 0.38 + 0.62 * Math.pow(Math.abs(Math.sin(t * Math.PI * 4.0 + 0.5)), 0.6);
      return 0.46 * env * lobes;
    }
    // beech: an oval with a pointed tip and a faint serration
    const env = Math.pow(Math.sin(Math.pow(t, 0.9) * Math.PI), 0.85);
    return 0.4 * env * (1 + 0.06 * Math.sin(t * Math.PI * 14));
  };
  const fold = 0.1; // the midrib's V
  // per-vertex light (makeVaryingMaterial: x 0.5 none): the rim a little dark, a dark vein along the midrib
  const put = (x, y, z, l) => {
    pos.push(x, y, z);
    col.push(0.5 + l, 0, 0);
  };
  // a stalk
  const st = 0.26;
  put(-0.03, 0, -st, -0.2); put(0.03, 0, -st, -0.2); put(0.03, 0, 0, -0.2); put(-0.03, 0, 0, -0.2);
  idx.push(0, 2, 1, 0, 3, 2);
  // five across: rim, half-way, the vein's edge, the midrib, the other side (seven with the near-midrib pair)
  const xs = [-1, -0.55, -0.1, 0, 0.1, 0.55, 1];
  const ls = [-0.16, 0.04, 0.02, -0.3, 0.02, 0.04, -0.16];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const z = t * len;
    const w = half(t) * len;
    const curl = 0.14 * Math.pow(t, 3) * len;
    for (let k = 0; k < 7; k++) {
      const a = Math.abs(xs[k]);
      put(xs[k] * w, fold * a * w + curl, z, ls[k]);
    }
  }
  for (let i = 0; i < N; i++) {
    const a = 4 + i * 7, b = a + 7;
    for (let k = 0; k < 6; k++) idx.push(a + k, a + k + 1, b + k + 1, a + k, b + k + 1, b + k);
  }
  const g = new THREE.BufferGeometry();
  // centre it (the leaf turns about its middle)
  for (let k = 2; k < pos.length; k += 3) pos[k] -= len * 0.45;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

const MAX = 64;

export class FallingLeaves {
  constructor({ scene, G, L, seed = 61 }) {
    this.G = G;
    this.L = L;
    this.rng = new Rng(seed);
    const mat = makeVaryingMaterial({ ramp: 'wood.sky.leaf', ramp2: 'wood.sky.leafB', doubleSide: true, outline: 0.55, sunK: 0.5, skyK: 0.2, wrap: 0.25, lift: 0, grain: 0.18, mottle: 0.35, mottleScale: 1.4, ditherW: 0.14, snow: 0 });
    this.meshes = ['oak', 'beech'].map((kind) => {
      const m = new THREE.InstancedMesh(leafGeometry(kind), mat, MAX);
      m.name = `sky:leaves-${kind}`;
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.layers.enable(LAYER_SHADOW);
      for (let i = 0; i < MAX; i++) m.setColorAt(i, new THREE.Color(0.5, 0, 0));
      scene.add(m);
      return m;
    });
    this.leaves = [];
    this.n = 0;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._ax = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this.tops = null; // set by sky.js (the particles' SkyTops), else the ground
  }

  groundAt(x, z) {
    return this.tops ? this.tops.at(x, z) : this.G.surfaceAt(x, z);
  }

  spawn(l, view, prewarm) {
    const r = this.rng;
    const { T, right, fg, HW, HH, sinE, cosE } = view;
    l.kind = r.chance(0.55) ? 0 : 1;
    l.s = r.float(0.8, 1.15);
    // from far above: anywhere over the view's ground, high enough to fall through the whole frame
    const sx = r.float(-HW - 3, HW + 3);
    const h = prewarm ? r.float(0.5, 16) : r.float(14, 20);
    const D = r.float((-HH - cosE * h) / sinE, (HH - cosE * h) / sinE + 4);
    l.x = T.x + right.x * sx + fg.x * D;
    l.z = T.z + right.z * sx + fg.z * D;
    const gy = this.groundAt(l.x, l.z);
    l.y = (gy < -40 ? T.y : gy) + h;
    l.ph = r.float(0, 6.28);
    l.rate = r.float(1.4, 2.3); // the swing's pace (rad/s)
    l.glide = r.float(0, 6.28); // the swing's heading, turning slowly
    l.turn = r.float(-0.25, 0.25);
    l.yaw = r.float(0, 6.28);
    l.spin = r.float(-0.6, 0.6);
    l.tumble = r.chance(0.3) ? r.float(1.8, 3.2) * (r.chance(0.5) ? 1 : -1) : 0;
    l.roll = 0;
    l.landed = false;
    l.rest = 0;
    l.sink = 0;
    l.light = r.float(-0.12, 0.12);
    l.blend = r.chance(0.4) ? 1 : 0;
    l.alive = true;
  }

  update(dt, { view, wind, env, W, cut, ppu }) {
    const r = this.rng;
    // how many: all day in autumn, a few in spring and summer, none in winter or snowfall; thinner far out
    const area = (view.HW * view.HH) / (26.7 * 15);
    const season = 0.12 * env.seasonWeight(0) + 0.12 * env.seasonWeight(1) + 1.0 * env.seasonWeight(2);
    const want = Math.min(MAX * 2, Math.round(season * 28 * clamp(area, 0.3, 2.5) * (1 - W.snow) * (1 + 0.5 * W.storm) * smoothstep(3.5, 8, ppu)));
    const L = this.leaves;
    while (L.length < want) {
      const l = {};
      this.spawn(l, view, true);
      L.push(l);
    }
    if (cut) for (const l of L) this.spawn(l, view, true);
    const fallK = 1 + 0.6 * (W.rain + W.storm);
    const ws = wind.strength(6);
    const w = this._w;
    for (let i = L.length - 1; i >= 0; i--) {
      const l = L[i];
      if (i >= want && (l.landed || !this.inView(view, l.x, l.y, l.z, 2))) {
        L.splice(i, 1);
        continue;
      }
      if (l.landed) {
        l.rest -= dt;
        if (l.rest < 0) l.sink += dt / 1.6;
        if (l.sink >= 1 || !this.inView(view, l.x, l.y, l.z, 6)) this.spawn(l, view, false);
        continue;
      }
      l.ph += dt * l.rate;
      l.glide += dt * l.turn;
      const sw = Math.sin(l.ph);
      // the pendulum glide: fast through the middle of the swing, slow at its ends (where it drops a little faster)
      const gs = Math.cos(l.ph) * 1.25;
      wind.at(l.x, l.y, l.z, w);
      l.x += (Math.cos(l.glide) * gs + w.x * 2.2) * dt;
      l.z += (Math.sin(l.glide) * gs + w.z * 2.2) * dt;
      l.y -= (0.55 + 0.55 * Math.abs(sw)) * fallK * (1 + 0.3 * ws) * dt;
      l.yaw += dt * (l.spin + 0.5 * w.x);
      l.roll += dt * l.tumble;
      const gy = this.groundAt(l.x, l.z);
      if (l.y <= gy + 0.06) {
        if (gy < -40) {
          // over the rim: gone into the cloud sea
          this.spawn(l, view, false);
          continue;
        }
        l.y = gy + 0.06;
        l.landed = true;
        l.rest = r.float(6, 18);
        l.sink = 0;
        l.ph = r.float(-0.15, 0.15);
        l.roll = r.chance(0.5) ? 0 : Math.PI;
      } else if (!this.inView(view, l.x, l.y, l.z, 8)) this.spawn(l, view, false);
    }
    // write the instances
    const counts = [0, 0];
    const m = this._m, q = this._q, q2 = this._q2, e = this._e, p = this._p, s = this._s, ax = this._ax;
    for (const l of L) {
      const mesh = this.meshes[l.kind];
      const k = counts[l.kind];
      if (k >= MAX) continue;
      const sw = Math.sin(l.ph);
      // rocking about the swing's axis, a slow yaw, and for some a tumble over the long axis
      const rock = l.landed ? l.ph : sw * 0.75;
      e.set(rock, l.yaw, l.landed ? 0 : 0.35 * Math.cos(l.ph * 0.5), 'YXZ');
      q.setFromEuler(e);
      if (l.roll) q.multiply(q2.setFromAxisAngle(ax.set(0, 0, 1), l.roll));
      const sink = l.landed ? l.sink : 0;
      p.set(l.x, l.y - sink * 0.25, l.z);
      s.setScalar(l.s * (1 - sink));
      m.compose(p, q, s);
      mesh.setMatrixAt(k, m);
      mesh.instanceColor.setXYZ(k, 0.5 + l.light, l.blend, 0);
      counts[l.kind] = k + 1;
    }
    for (let j = 0; j < 2; j++) {
      const mesh = this.meshes[j];
      mesh.count = counts[j];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
    this.n = counts[0] + counts[1];
  }

  inView(view, x, y, z, m) {
    const { T, right, fg, HW, HH, sinE, cosE } = view;
    const dx = x - T.x, dz = z - T.z;
    const sx = dx * right.x + dz * right.z;
    const sy = sinE * (dx * fg.x + dz * fg.z) + cosE * (y - T.y);
    return Math.abs(sx) < HW + m && sy < HH + m + 20 && sy > -HH - m;
  }
}
