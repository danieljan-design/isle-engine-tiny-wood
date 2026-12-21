import * as THREE from 'three';
import { Particles } from '../../engine/particles.js';
import { rampLinear } from '../../engine/palette.js';
import { U } from '../../engine/material.js';
import { Rng, hash2, smoothstep, clamp } from '../../engine/noise.js';
import './water-ramps.js';

// Drops of every size (docs/tinywood/water.md): dew, drips, rain on the Puddle, splashes.
//
//   dew      at dawn (about 5 to 8.5 h) beads of dew on the moss, on grass blades and leaves near the camera wink in
//            the low light (a pale pixel, now and then a little sparkle cross with a glow ring), gone by mid-morning
//   drips    for a while after rain (and through it) drops swell at leaf tips and cap rims and fall; on the ground a
//            pixel of splash, on the water a ring
//   rain     crowns of droplets jump where the big drops hit the Puddle near the camera (the rings are the shader's)
//   splash   water.splash(x, z, size): a crown of droplets thrown out and up, a jet for a big one, rings
//
// Sources: the moss everywhere (beads made lazily per 4 m cell, world-locked, seeded), the flora's instanced plants
// (scanned once after every module has built: a point part way up each blade or stem, and its tip), and drip rims
// other modules add (water.addDripRim({ x, y, z, r }): a mushroom cap's rim, a leaf's tip).

const CELL = 4;
const TAU = Math.PI * 2;

export function makeDrops({ ctx, L, H, sampleWater, water }) {
  const { scene, world, env, rig } = ctx;
  const dew = new Particles({ capacity: 900, lit: 0.35, name: 'water:dew' });
  const drops = new Particles({ capacity: 900, lit: 0.55, name: 'water:drops' });
  scene.add(dew.points, drops.points);
  const C = {
    dew: rampLinear('twater.foam', 3),
    dewDim: rampLinear('twater.foam', 1),
    dewMid: rampLinear('twater.foam', 2),
    drop: rampLinear('twater.foam', 2),
    dropDim: rampLinear('twater.foam', 0),
    splash: rampLinear('twater.foam', 3),
  };
  const rng = new Rng(9433);

  // ---- sources in a spatial hash of 4 m cells: moss beads (made when first needed) and plant points ----
  const cells = new Map();
  const key = (i, j) => i * 4096 + j;
  function cell(i, j) {
    const k = key(i, j);
    let c = cells.get(k);
    if (c) return c;
    c = { moss: [], plants: [], tips: [] };
    // beads on the moss: about one and a half a square metre, on the ground or whatever walkable surface is there
    for (let n = 0; n < 22; n++) {
      const x = (i + hash2(i * 7 + n, j, 901)) * CELL, z = (j + hash2(i, j * 7 + n, 903)) * CELL;
      if (L.edgeDist(x, z) < 0.8) continue;
      if (sampleWater(x, z)) continue;
      if (L.houseAt?.(x, z, 0.2)) continue;
      const y = (world.onSurface(x, z) ? world.standHeight(x, z) : H(x, z)) + 0.14;
      c.moss.push(x, y, z, hash2(n, i * 31 + j, 905) * TAU, 0.6 + hash2(n, i + j * 17, 907) * 1.4);
    }
    cells.set(k, c);
    return c;
  }
  let scanned = false;
  let plantCount = 0;
  /** once every module has built: a dew point part way up every plant the flora (and props) planted, and its tip */
  function scanPlants() {
    scanned = true;
    const M = new THREE.Matrix4(), v = new THREE.Vector3(), w = new THREE.Vector3();
    const geoInfo = new Map();
    const info = (g) => {
      let r = geoInfo.get(g);
      if (r) return r;
      const p = g.attributes.position;
      let top = 0, ty = -Infinity, y0 = Infinity;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (y > ty) {
          ty = y;
          top = i;
        }
        if (y < y0) y0 = y;
      }
      r = { tx: p.getX(top), ty, tz: p.getZ(top), y0, h: ty - y0 };
      geoInfo.set(g, r);
      return r;
    };
    scene.traverse((o) => {
      if (!o.isInstancedMesh || !/^(flora|props)/.test(o.name || '')) return;
      const g = o.geometry;
      if (!g?.attributes?.position) return;
      const gi = info(g);
      if (gi.h < 0.25 || gi.h > 16) return;
      o.updateMatrixWorld(true);
      const n = Math.min(o.count, 40000);
      for (let i = 0; i < n; i++) {
        o.getMatrixAt(i, M);
        M.premultiply(o.matrixWorld);
        // the tip, and a point a little under half way up (where the blade moves least in the wind)
        v.set(gi.tx, gi.ty, gi.tz).applyMatrix4(M);
        w.set(gi.tx * 0.35, gi.y0 + gi.h * 0.42, gi.tz * 0.35).applyMatrix4(M);
        const c = cell(Math.floor(w.x / CELL), Math.floor(w.z / CELL));
        const s = hash2(i, plantCount, 909);
        // (a bead on about half the plants; every tip may drip)
        if (s < 0.5) c.plants.push(w.x, w.y, w.z, s * 2 * TAU, 0.5 + s * 3);
        c.tips.push(v.x, v.y, v.z, gi.h);
        plantCount++;
      }
    });
  }
  // drip rims (mushroom caps): drops fall from a point on the rim
  const rims = [];
  function addDripRim(o) {
    const r = { x: o.x, y: o.y, z: o.z, r: o.r ?? 1, rate: o.rate ?? 1 };
    rims.push(r);
    return r;
  }

  // ---- splashes ----
  const EM = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, gravity: 9, drag: 0.4, life: 0.4, size: 1, color: C.drop, shape: 3, glow: 0, data: null };
  function crown(x, y, z, size, n) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + rng.float(-0.3, 0.3);
      const sp = rng.float(0.6, 1.2) * (0.8 + size * 0.8);
      EM.x = x + Math.cos(a) * 0.05 * size;
      EM.y = y + 0.02;
      EM.z = z + Math.sin(a) * 0.05 * size;
      EM.vx = Math.cos(a) * sp * 0.55;
      EM.vz = Math.sin(a) * sp * 0.55;
      EM.vy = sp * rng.float(1.0, 1.6);
      EM.gravity = 11;
      EM.drag = 0.6;
      EM.life = rng.float(0.28, 0.5) * (0.8 + size * 0.3);
      EM.size = size > 0.8 && rng.chance(0.45) ? 2 : 1;
      EM.shape = 0;
      EM.color = rng.chance(0.5) ? C.splash : C.drop;
      EM.glow = 0;
      EM.data = null;
      drops.emit(EM);
    }
  }
  /** a splash of droplets and a ring at (x, z), size about 0.3 (a drip) .. 1 (a frog's dive) .. 2 (a big jump) */
  function splash(x, z, size = 1) {
    const s = sampleWater(x, z);
    const y = s ? s.level : H(x, z);
    crown(x, y, z, size, Math.round(5 + size * 10));
    if (size > 0.7) {
      // a jet: a few drops straight up from the middle
      for (let k = 0; k < Math.round(size * 2); k++) {
        EM.x = x; EM.y = y + 0.05; EM.z = z;
        EM.vx = rng.float(-0.1, 0.1); EM.vz = rng.float(-0.1, 0.1);
        EM.vy = rng.float(2.0, 3.2) * Math.sqrt(size);
        EM.gravity = 11; EM.drag = 0.3; EM.life = rng.float(0.45, 0.7);
        EM.size = 2; EM.shape = 1; EM.color = C.splash; EM.glow = 0;
        drops.emit(EM);
      }
    }
    if (s) {
      water.ripple(x, z, size);
      if (size > 0.9) water.ripple(x + 0.1, z - 0.1, size * 0.6);
    }
    world.emit?.('splash', { x, z, size, water: !!s });
    return !!s;
  }

  // ---- the frame ----
  const hourK = { dew: 0 };
  let dripAcc = 0, rainAcc = 0, rainMem = 0;
  const falling = []; // drips swelling on a tip: { x, y, z, t, dur }
  function update(dt, t) {
    if (!scanned) scanPlants();
    const h = env.hour;
    const w = env.weights;
    // dew: dawn, gone by mid-morning; heavier after a clear night, none while it rains or snows
    const dewK = smoothstep(4.7, 5.6, h) * (1 - smoothstep(7.4, 8.6, h)) * clamp(1 - w.rain - w.storm - w.snow * 0.7) * (1 - 0.6 * (env.snowCover ?? 0));
    hourK.dew = dewK;
    const tx = rig.target.x, tz = rig.target.z;
    const ppu = rig.ppu || 15;
    // near the camera: about 20 m round the view's centre at play zoom, less zoomed out (and none below ppu 7)
    const R = clamp(320 / ppu, 10, 24);
    const i0 = Math.floor((tx - R) / CELL), i1 = Math.floor((tx + R) / CELL);
    const j0 = Math.floor((tz - R) / CELL), j1 = Math.floor((tz + R) / CELL);
    let n = 0;
    if (dewK > 0.01 && ppu >= 7) {
      const cap = dew.capacity;
      for (let i = i0; i <= i1 && n < cap; i++) {
        for (let j = j0; j <= j1 && n < cap; j++) {
          const c = cell(i, j);
          for (const list of [c.moss, c.plants]) {
            for (let k = 0; k < list.length && n < cap; k += 5) {
              const x = list[k], y = list[k + 1], z = list[k + 2], ph = list[k + 3], rate = list[k + 4];
              const dd = Math.hypot(x - tx, z - tz);
              if (dd > R) continue;
              // a bead shows while it catches the light (a slow wink: about a third of them at once, fewer towards the
              // edge of the area); a few at the top of their wink flash a little cross with a glow ring
              const wink = Math.sin(t * rate * 0.7 + ph) * 0.5 + 0.5;
              const showK = dewK * (1 - smoothstep(R * 0.6, R, dd));
              if (wink < 1 - 0.42 * showK) continue;
              const peak = wink > 0.995 && hash2(Math.floor(t * rate * 0.11 + ph), k, 911) > 0.5;
              const bright = wink > 0.93;
              const col = peak || bright ? C.dew : C.dewMid;
              dew.write(n++, x, y, z, peak ? 3 : 1, peak ? 2 : 0, col[0], col[1], col[2], (peak ? 0.55 : bright ? 0.22 : 0) * dewK);
            }
          }
        }
      }
    }
    // drips: while wet, more just after the rain stops; drops swell on a tip, then fall
    const rain = U.uRain.value;
    // (the leaves keep dripping a good while after the rain: wetness, or our own slower memory of the rain)
    rainMem = rain > 0.25 ? 1 : rainMem * Math.exp(-dt / 50);
    const wet = Math.max(clamp(U.uWet.value ?? 0), rainMem * 0.8);
    const dripK = clamp(wet * 1.2 - 0.1) * (1 - 0.5 * w.snow) * (ppu >= 8 ? 1 : 0) * (1 - (env.snowCover ?? 0));
    dripAcc += dripK * dt * (14 + 22 * (1 - rain));
    while (dripAcc > 1) {
      dripAcc -= 1;
      // a random tip near the camera (or a rim)
      let x, y, z;
      if (rims.length && rng.chance(0.3)) {
        const r = rims[rng.int(0, rims.length - 1)];
        if (Math.hypot(r.x - tx, r.z - tz) > R) continue;
        const a = rng.float(0, TAU);
        x = r.x + Math.cos(a) * r.r;
        y = r.y;
        z = r.z + Math.sin(a) * r.r;
      } else {
        let c = null;
        for (let tries = 0; tries < 4 && !(c && c.tips.length); tries++) c = cells.get(key(rng.int(i0, i1), rng.int(j0, j1)));
        if (!c || !c.tips.length) continue;
        const k = rng.int(0, c.tips.length / 4 - 1) * 4;
        x = c.tips[k];
        y = c.tips[k + 1] - 0.05;
        z = c.tips[k + 2];
        if (Math.hypot(x - tx, z - tz) > R) continue;
      }
      if (falling.length < 60) falling.push({ x, y, z, t: 0, dur: rng.float(0.5, 1.4) });
    }
    // the swelling beads: a pixel at the tip, then off it falls
    let m = 0;
    for (let k = 0; k < falling.length; k++) {
      const f = falling[k];
      f.t += dt;
      if (f.t >= f.dur) {
        EM.x = f.x; EM.y = f.y; EM.z = f.z;
        EM.vx = 0; EM.vz = 0; EM.vy = -0.2;
        EM.gravity = 14; EM.drag = 0; EM.life = 3;
        EM.size = 2; EM.shape = 1; EM.color = C.drop; EM.glow = 0;
        EM.data = 'drip';
        drops.emit(EM);
        continue;
      }
      falling[m++] = f;
      // the bead swelling at the tip: one pixel
      if (n < dew.capacity) dew.write(n++, f.x, f.y, f.z, 1, 0, C.drop[0], C.drop[1], C.drop[2], 0);
    }
    falling.length = m;
    dew.setCount(n);
    // rain on the Puddle: crowns where the big drops hit, around the camera
    if (rain > 0.02 && ppu >= 7) {
      rainAcc += rain * dt * 70 * (1 + w.storm);
      while (rainAcc > 1) {
        rainAcc -= 1;
        const a = rng.float(0, TAU), d = Math.sqrt(rng.next()) * R;
        const x = tx + Math.cos(a) * d, z = tz + Math.sin(a) * d;
        const s = sampleWater(x, z);
        if (!s || s.depth < 0.04) continue;
        crown(x, s.level, z, rng.float(0.35, 0.7), rng.int(3, 6));
      }
    }
    drops.update(dt, (p) => {
      if (p.data !== 'drip') return true;
      // a falling drip: on the water a ring, on the ground a pixel of splash
      const s = sampleWater(p.x, p.z);
      const floor = s ? s.level : H(p.x, p.z);
      if (p.y > floor) return true;
      if (s) water.ripple(p.x, p.z, 0.3);
      else {
        EM.x = p.x; EM.y = floor + 0.03; EM.z = p.z;
        for (let q = 0; q < 2; q++) {
          EM.vx = rng.float(-0.5, 0.5); EM.vz = rng.float(-0.5, 0.5); EM.vy = rng.float(0.5, 0.9);
          EM.gravity = 9; EM.drag = 0.5; EM.life = 0.22; EM.size = 1; EM.shape = 0; EM.color = C.dropDim; EM.data = null;
          drops.emit(EM);
        }
      }
      return false;
    });
  }
  return {
    update,
    splash,
    addDripRim,
    dew,
    drops,
    get dewK() {
      return hourK.dew;
    },
    stats: () => ({ dew: dew.count, drops: drops.count, plants: plantCount, cells: cells.size }),
  };
}
