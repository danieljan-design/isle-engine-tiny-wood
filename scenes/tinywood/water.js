import * as THREE from 'three';
import { U } from '../../engine/material.js';
import { smoothstep, clamp } from '../../engine/noise.js';
import { buildPuddle, gridSample, planShore, buildRim, makePuddleMaterial, MAX_RIPS, MAX_FLOAT, MAX_CAST, MAX_UNDER } from './water-puddle.js';
import { makePebble, buildPebble, planDocks, buildDocks } from './water-pebble.js';
import { makeRaft, LEAF } from './water-raft.js';
import { buildBits } from './water-bits.js';
import { makeDrops } from './water-drops.js';
import { buildTrickle } from './water-trickle.js';

// Tiny Wood's water (docs/tinywood/DESIGN.md sections 3, 6; notes: docs/tinywood/water.md):
//   water-puddle.js   the Puddle: a rain puddle that is a lake at mouse size (muddy teal and brown, dithered, sky
//                     glints, silt clouds, sandy shallows, reflections of what stands on its far shore, wind ripples,
//                     rings round everything in it, rain rings), and its muddy rim where the moss meets it
//   water-pebble.js   Old Toad's pebble (its top meets the toad clock; the frog climbs out onto it) and the two docks
//   water-raft.js     the leaf raft (E at either dock rides it across)
//   water-bits.js     fallen bits afloat: duckweed specks, a petal, a winged seed (autumn: small leaves)
//   water-drops.js    dew at dawn, drips after rain, rain crowns on the Puddle, splashes
//   water-trickle.js  the overflow: a runnel to the south rim and a thread of drops falling into the cloud sea
//   water-ramps.js    every ramp (prefix twater.)
//
// The API (ctx.modules.water, also window.__tinywoodWater.api):
//   level, puddle { x, z, rx, rz, ry, level }
//   levelAt(x, z) -> y | null     the water surface there (open water only: not on the pebble, not on the bank)
//   depthAt(x, z), isWater(x, z), sample(x, z) -> { level, depth, shore, ground } | null
//   ripple(x, z, size = 1)        rings spreading on the water (size about 0.3 a drip .. 1 a kick .. 2 a big jump)
//   splash(x, z, size = 1)        a crown of droplets and rings (a dive, a jump in, a big raindrop)
//   swimmer(id, { x, z, rx, rz, ry, k } | null)   contact rings round something floating or swimming (the frog)
//   diver(id, { x, z, r, depth } | null)          the water dithers over something under it (depth 0..1)
//   track(obj, { r, h, kind })    rings, wake and dither for anything with a live .pos (heroes, Old Toad) by itself
//   toadRock { x, z, r, top, seat { x, y, z, ry }, clock { x, y, z }, perch { x, y, z }, heightAt(x, z) }
//   docks { east, west }: { x, z, deckY, board { x, y, z }, raft { x, z, ry } }
//   raft { ride(hero), call(dock), at, pos, moving, rider, yaw, state }
//   trickle { x, y, z, nx, nz, foot { x, y, z } }   the overflow's lip and where its thread frays into drops
//   addDripRim({ x, y, z, r })    drops fall from this rim after rain (mushroom caps)
//   dew -> 0..1 how much dew there is now
// Heroes standing in the water ring it on their own ('step' events on water), a 'land' in the water splashes.

const WEATHER_SHIFT = { cloudy: 0.5, rain: 1.5, storm: 2, fog: 0, snow: 0 };
const TAU = Math.PI * 2;

export async function build(ctx) {
  const { scene, layout: L, env, world, rig } = ctx;
  const t0 = performance.now();
  if (!L?.PUDDLE) throw new Error('[water] needs the plan (ctx.layout with PUDDLE)');
  const T = ctx.modules?.terrain;
  const H = T?.heightAt || L.height;
  const level = L.PUDDLE.level;

  // ---- the pebble and the docks first: they stand in the water, the water's shore wraps them ----
  const peb = makePebble(L);
  const docks = planDocks(L, H, null, LEAF.half);
  const dockB = buildDocks(docks, H);
  // the shore: mud flats breaking the basin's smooth outline (clear of the docks and the raft's way in)
  const clear = docks.map((d) => ({ a: (Math.atan2(d.site.z - L.PUDDLE.z, d.site.x - L.PUDDLE.x) + TAU) % TAU, w: 0.2 }));
  const shore = planShore(L, H, clear);
  const solid = (x, z) => {
    let y = peb.solidAt(x, z);
    const b = dockB.solidAt(x, z);
    if (b !== null && (y === null || b > y)) y = b;
    const f = shore.flatsAt(x, z);
    if (f !== null && (y === null || f > y)) y = f;
    return y;
  };
  const pud = buildPuddle(L, H, solid);
  const grid = pud.grid;
  const sample = (x, z) => gridSample(grid, x, z);
  const mat = makePuddleMaterial(level);
  const UN = mat.uniforms;
  const surf = new THREE.Mesh(pud.geometry, mat);
  surf.name = 'water:puddle';
  scene.add(surf);
  const rim = buildRim(L, H, shore);
  scene.add(rim.mesh);
  const pebB = buildPebble(peb);
  scene.add(pebB.mesh);
  scene.add(dockB.group);
  world.addSurface(peb.heightAt, 'stone');
  world.addSurface(shore.flatsAt, 'soil');
  for (const f of dockB.surfaces) world.addSurface(f, 'wood');
  const tSurf = performance.now();

  // ---- queries ----
  const levelAt = (x, z) => (sample(x, z) ? level : null);
  const depthAt = (x, z) => sample(x, z)?.depth ?? 0;

  // ---- ripples: a ring buffer ----
  let ripN = 0;
  let now = 0;
  function ripple(x, z, size = 1) {
    if (!sample(x, z)) return false;
    UN.uRip.value[ripN % MAX_RIPS].set(x, z, now, clamp(size, 0.15, 3));
    ripN++;
    UN.uRipCount.value = Math.min(MAX_RIPS, ripN);
    return true;
  }

  // ---- floating and swimming things: contact rings and slow rings (slots) ----
  const floats = [];
  function addFloat(o = {}) {
    const i = floats.length;
    if (i >= MAX_FLOAT) return { set() {}, remove() {}, off: true };
    const h = {
      i,
      on: true,
      set(x, z, ry = 0, k = 0.8, rx = null, rz = null) {
        const A = UN.uFloatA.value[i], B = UN.uFloatB.value[i];
        A.set(x, z, rx ?? A.z, rz ?? A.w);
        B.set(Math.cos(ry), Math.sin(ry), h.on ? k : 0, B.w);
        return h;
      },
      remove() {
        h.on = false;
        UN.uFloatB.value[i].z = 0;
      },
    };
    floats.push(h);
    UN.uFloatA.value[i].set(o.x ?? 0, o.z ?? 0, o.rx ?? 0.5, o.rz ?? 0.4);
    UN.uFloatB.value[i].set(Math.cos(o.ry ?? 0), Math.sin(o.ry ?? 0), o.k ?? 0.8, (i * 0.37) % 1);
    UN.uFloatCount.value = floats.length;
    return h;
  }
  // by id (the frog's hooks): swimmer(id, state | null)
  const swimmers = new Map();
  function swimmer(id, s) {
    let h = swimmers.get(id);
    if (!s) {
      if (h) h.set(0, 0, 0, 0);
      return;
    }
    if (!h) {
      h = addFloat({ x: s.x, z: s.z, rx: s.rx ?? 0.5, rz: s.rz ?? 0.4, ry: s.ry ?? 0, k: s.k ?? 0.8 });
      swimmers.set(id, h);
    }
    h.set(s.x, s.z, s.ry ?? 0, s.k ?? 0.8, s.rx ?? 0.5, s.rz ?? 0.4);
  }
  // divers: the water dithers over them
  const unders = new Map();
  function diver(id, s) {
    if (!s) unders.delete(id);
    else unders.set(id, { x: s.x, z: s.z, r: s.r ?? 0.7, depth: clamp(s.depth ?? 1) });
  }
  function pushUnders() {
    let n = 0;
    for (const u of unders.values()) {
      if (n >= MAX_UNDER) break;
      UN.uUnder.value[n++].set(u.x, u.z, u.r, u.depth);
    }
    UN.uUnderCount.value = n;
  }

  // ---- the raft ----
  const heroes = () => {
    const c = ctx.modules?.characters;
    const out = [];
    const add = (h) => {
      if (h?.pos && !out.includes(h)) out.push(h);
    };
    if (c) {
      if (Array.isArray(c.heroes)) c.heroes.forEach(add);
      else if (c.heroes && typeof c.heroes === 'object') Object.values(c.heroes).forEach(add);
      for (const k of ['mouse', 'frog', 'bee']) add(c[k]);
    }
    return out;
  };
  const api = {};
  const raft = makeRaft({ ctx, L, docks, water: { ripple, addFloat }, heroes });

  // ---- the bits afloat ----
  const bits = buildBits({ scene, grid, sample, water: { addFloat }, level, env });

  // ---- drops: dew, drips, rain crowns, splashes ----
  const drops = makeDrops({ ctx, L, H, sampleWater: sample, water: { ripple } });

  // ---- the overflow ----
  let trickle = null;
  try {
    trickle = buildTrickle({ L, H, scene, world });
  } catch (e) {
    console.error('[water] trickle failed:', e);
  }

  // ---- tracked things (heroes, Old Toad): contact rings, a wake while they move, the dither when under ----
  const tracked = [];
  function track(obj, o = {}) {
    if (!obj?.pos || tracked.some((t) => t.obj === obj)) return null;
    const t = { obj, r: o.r ?? 0.45, h: o.h ?? 1.2, kind: o.kind ?? 0, id: o.id ?? `track${tracked.length}`, lastX: obj.pos.x, lastZ: obj.pos.z, wake: 0, idle: 0, slot: null };
    tracked.push(t);
    return {
      remove() {
        const i = tracked.indexOf(t);
        if (i >= 0) tracked.splice(i, 1);
        swimmer(t.id, null);
        diver(t.id, null);
      },
    };
  }
  let trackedOnce = false;
  function autoTrack() {
    trackedOnce = true;
    for (const h of heroes()) {
      // the frog drives his own rings and dither through swimmer() / diver(); the others are tracked
      if (h.kind === 'frog' && (ctx.modules?.characters?.frogWaterHooks || h.waterHooks)) continue;
      track(h, { r: h.size?.radius ? h.size.radius * 1.6 : 0.45, h: h.size?.height ?? 1.2, id: `hero:${h.kind}` });
    }
    const toad = ctx.modules?.npcs?.toad || ctx.modules?.npcs?.oldToad;
    const tp = toad?.pos || (toad?.st && { get x() { return toad.st.x; }, get y() { return toad.st.y; }, get z() { return toad.st.z; } });
    if (tp) track({ pos: tp }, { r: 1.3, h: 1.6, id: 'npc:toad' });
  }
  function updateTracked(dt, t) {
    for (const tr of tracked) {
      const p = tr.obj.pos;
      const s = sample(p.x, p.z);
      const sp = Math.hypot(p.x - tr.lastX, p.z - tr.lastZ) / Math.max(dt, 1e-4);
      tr.lastX = p.x;
      tr.lastZ = p.z;
      const y = p.y ?? level;
      const inWater = !!s && y < level + 0.3 && y > level - 3;
      if (!inWater) {
        if (tr.on) {
          swimmer(tr.id, null);
          diver(tr.id, null);
          tr.on = false;
        }
        continue;
      }
      tr.on = true;
      const under = y < level - 0.2;
      const ry = tr.obj.facing ?? 0;
      if (under) {
        swimmer(tr.id, null);
        diver(tr.id, { x: p.x, z: p.z, r: tr.r * 1.5, depth: clamp((level - y) / 0.5, 0.4, 1) });
      } else {
        diver(tr.id, null);
        swimmer(tr.id, { x: p.x, z: p.z, rx: tr.r * 0.75, rz: tr.r, ry, k: 0.8 });
      }
      // a wake while it moves, slow rings while it stays
      tr.wake -= dt;
      if (sp > 0.25 && tr.wake <= 0) {
        tr.wake = 0.32;
        ripple(p.x, p.z, clamp(0.35 + sp * 0.2, 0.35, 1));
      } else if (sp <= 0.25 && tr.wake <= -1.6) {
        tr.wake = 0;
        ripple(p.x + Math.sin(t) * 0.1, p.z + Math.cos(t * 1.3) * 0.1, 0.45);
      }
    }
  }
  // footfalls in the water ring it; a landing in the water splashes
  world.on?.((type, d) => {
    if (!d || !Number.isFinite(d.x)) return;
    if (type === 'step' && (d.surface === 'water' || sample(d.x, d.z))) ripple(d.x, d.z, d.run ? 0.8 : 0.55);
    if (type === 'land' && sample(d.x, d.z)) drops.splash(d.x, d.z, clamp(0.5 + (d.speed ?? 2) * 0.12, 0.5, 1.6));
  });

  // ---- reflections: what stands on the far shore (scanned once every module has built; re-picked per view) ----
  const casters = []; // { x, z, r, h, y0, taper, lx, lz, kind }
  const dynCast = []; // live slots: heroes near the water, Old Toad on his pebble
  let castAz = null;
  function scanCasters() {
    const M = new THREE.Matrix4(), v = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3();
    const geoInfo = new Map();
    const info = (g) => {
      let r = geoInfo.get(g);
      if (r) return r;
      const p = g.attributes.position;
      let y0 = Infinity, y1 = -Infinity, top = 0;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (y < y0) y0 = y;
        if (y > y1) {
          y1 = y;
          top = i;
        }
      }
      const h = y1 - y0;
      let rb = 0, rt = 0;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), rr = Math.hypot(p.getX(i), p.getZ(i));
        if (y < y0 + h * 0.2) rb = Math.max(rb, rr);
        if (y > y0 + h * 0.75) rt = Math.max(rt, Math.hypot(p.getX(i) - p.getX(top), p.getZ(i) - p.getZ(top)));
      }
      r = { y0, h, rb: Math.max(0.04, rb), rt, tx: p.getX(top), tz: p.getZ(top) };
      geoInfo.set(g, r);
      return r;
    };
    const kindOf = (m) => {
      const n = `${m?.userData?.isle?.ramp || ''} ${m?.userData?.isle?.ramp2 || ''} ${m?.name || ''}`.toLowerCase();
      if (/pebble|stone|rock|flat/.test(n)) return 1;
      if (/bark|wood|twig|chip|stump|stalk/.test(n)) return 2;
      if (/agaric|red|cap/.test(n)) return 3;
      return 0;
    };
    const near = (x, z, r) => {
      // a thing whose foot is within a few metres of open water
      for (const [dx, dz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [3.5, 0], [-3.5, 0], [0, 3.5], [0, -3.5]]) if (sample(x + dx, z + dz)) return true;
      return false;
    };
    const bbX0 = L.PUDDLE.x - 22, bbX1 = L.PUDDLE.x + 22, bbZ0 = L.PUDDLE.z - 20, bbZ1 = L.PUDDLE.z + 20;
    scene.updateMatrixWorld(true);
    // movers are not scanned (heroes and Old Toad get live slots): anything under a group marked as a character
    const moving = (o) => {
      for (let p = o; p; p = p.parent) if (p.userData?.npcs || p.userData?.tinyLife || /^(npcs|life|characters|hero)/.test(p.name || '')) return true;
      return false;
    };
    scene.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (/^(water|terrain|sky|life|characters|hero|npcs)/.test(o.name || '') || moving(o)) return;
      const g = o.geometry;
      if (!g?.attributes?.position) return;
      const k = kindOf(o.material);
      if (o.isInstancedMesh) {
        const gi = info(g);
        if (gi.h < 0.6) return;
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, M);
          M.premultiply(o.matrixWorld);
          b.set(0, gi.y0, 0).applyMatrix4(M);
          if (b.x < bbX0 || b.x > bbX1 || b.z < bbZ0 || b.z > bbZ1) continue;
          if (sample(b.x, b.z) || !near(b.x, b.z)) continue;
          v.set(gi.tx, gi.y0 + gi.h, gi.tz).applyMatrix4(M);
          const s = Math.cbrt(Math.abs(M.determinant())) || 1;
          casters.push({ x: b.x, z: b.z, r: gi.rb * s * 0.9, h: v.y - level, y0: b.y - level, taper: clamp(gi.rt / gi.rb, 0.15, 1), lx: v.x - b.x, lz: v.z - b.z, kind: k });
        }
      } else {
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox.clone().applyMatrix4(o.matrixWorld);
        const sx = bb.max.x - bb.min.x, sz = bb.max.z - bb.min.z, sy = bb.max.y - bb.min.y;
        if (sx > 6 || sz > 6 || sy < 0.6) return;
        const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
        if (cx < bbX0 || cx > bbX1 || cz < bbZ0 || cz > bbZ1) return;
        if (!near(cx, cz)) return;
        q.set(cx, bb.min.y, cz);
        casters.push({ x: cx, z: cz, r: -Math.min(sx, sz) * 0.42, h: bb.max.y - level, y0: bb.min.y - level, taper: 0.8, lx: 0, lz: 0, kind: k });
      }
    });
    // the pebble itself
    casters.push({ x: peb.x, z: peb.z, r: -peb.r * 0.97, h: peb.top - level, y0: 0, taper: 0.2, lx: 0, lz: 0, kind: 1, always: true });
  }
  function pickCasters() {
    castAz = rig.azimuth;
    const F = new THREE.Vector2(U.uCamDir.value.x, U.uCamDir.value.z);
    if (F.lengthSq() < 1e-6) F.set(-0.7, -0.7);
    F.normalize();
    const tanE = Math.tan(((rig.elevation ?? 30) * Math.PI) / 180);
    UN.uTanE.value = tanE;
    const scored = [];
    for (const c of casters) {
      // the reflection lies towards the camera from the foot: is some of it on open water?
      let on = 0;
      for (const f of [0.15, 0.35, 0.55, 0.8]) {
        const along = (c.y0 + (c.h - c.y0) * f) / tanE;
        if (sample(c.x - F.x * along, c.z - F.y * along)) on++;
      }
      if (!on && !c.always) continue;
      scored.push({ c, s: (c.always ? 1e3 : 0) + on * (c.h - c.y0) * Math.max(0.1, Math.abs(c.r)) });
    }
    scored.sort((a, b) => b.s - a.s);
    const n = Math.min(scored.length, MAX_CAST - dynCast.length);
    for (let i = 0; i < n; i++) {
      const c = scored[i].c;
      UN.uCast.value[i].set(c.x, c.z, c.r, c.h);
      UN.uCastB.value[i].set(c.y0, c.kind * 2 + c.taper, c.lx, c.lz);
    }
    staticCast = n;
    UN.uCastCount.value = n;
  }
  let staticCast = 0;
  // live reflections: heroes on the docks, the raft or the bank, Old Toad on his pebble
  function updateDynCast() {
    let n = staticCast;
    const put = (x, z, r, h, y0, kind) => {
      if (n >= MAX_CAST) return;
      UN.uCast.value[n].set(x, z, -r, h);
      UN.uCastB.value[n].set(y0, kind * 2 + 0.8, 0, 0);
      n++;
    };
    for (const hr of heroes()) {
      const p = hr.pos;
      if (Math.hypot(p.x - L.PUDDLE.x, p.z - L.PUDDLE.z) > 18) continue;
      if (p.y > level + 3 || p.y < level - 0.1) continue;
      const hh = hr.size?.height ?? 1.2;
      put(p.x, p.z, (hr.size?.radius ?? 0.25) * 1.1, p.y - level + hh * (hr.kind === 'bee' ? 0.5 : 0.95), p.y - level + (hr.kind === 'bee' ? hh * 0.1 : 0), 0);
    }
    const toad = ctx.modules?.npcs?.toad;
    const ts = toad?.pos || toad?.st;
    if (ts && Number.isFinite(ts.x) && Number.isFinite(ts.y)) put(ts.x, ts.z, 1.25, ts.y - level + 1.7, Math.max(0, ts.y - level - 0.05), 0);
    UN.uCastCount.value = n;
  }

  // ---- sound zones ----
  const zones = [world.addZone?.({ kind: 'pond', pos: new THREE.Vector3(L.PUDDLE.x, level, L.PUDDLE.z), r: 15, gain: 0.5 })].filter(Boolean);

  const K = { night: 0, flow: 1, windX: 0, windZ: 0 };
  let first = true;
  console.info(`[water] puddle ${Math.round(tSurf - t0)} ms; ${pud.tris} water tris, rim ${rim.tris}, pebble ${pebB.tris}, docks ${dockB.tris}, raft ${raft.tris}; trickle ${trickle ? trickle.tris : 'none'}`);

  Object.assign(api, {
    level,
    puddle: { x: L.PUDDLE.x, z: L.PUDDLE.z, rx: L.PUDDLE.rx, rz: L.PUDDLE.rz, ry: L.PUDDLE.ry, level },
    levelAt,
    depthAt,
    isWater: (x, z) => !!sample(x, z),
    sample,
    ripple,
    splash: (x, z, size = 1) => drops.splash(x, z, size),
    swimmer,
    diver,
    track,
    addFloat,
    addDripRim: drops.addDripRim,
    toadRock: { x: peb.x, z: peb.z, r: peb.r, top: peb.top, seat: peb.seat, clock: peb.clock, perch: peb.perch, heightAt: peb.heightAt },
    docks: Object.fromEntries(docks.map((d) => [d.name, { x: d.site.x, z: d.site.z, deckY: d.deckY, board: { ...d.board }, raft: { ...d.raft }, end: d.at(d.end) }])),
    raft: {
      ride: (hero) => raft.ride(hero),
      call: (dock) => raft.call(dock),
      get at() {
        return raft.at;
      },
      pos: raft.pos,
      get moving() {
        return raft.moving;
      },
      get rider() {
        return raft.rider;
      },
      get yaw() {
        return raft.yaw;
      },
      state: raft.state,
      jump: raft.jump,
      hold: raft.hold,
    },
    trickle: trickle?.anchor || null,
    get dew() {
      return drops.dewK;
    },
    zones,
    meshes() {
      const out = [];
      scene.traverse((o) => {
        if ((o.isMesh || o.isPoints) && /^water:/.test(o.name)) out.push(o);
      });
      return out;
    },
    stats() {
      let tris = 0, calls = 0;
      for (const o of api.meshes()) {
        let vis = o.visible;
        for (let p = o.parent; p && vis; p = p.parent) vis = p.visible;
        if (!vis) continue;
        if (o.isPoints) {
          if (o.geometry.drawRange.count > 0) calls++;
          continue;
        }
        if (o.isInstancedMesh && o.count === 0) continue;
        calls++;
        const g = o.geometry;
        const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
        tris += o.isInstancedMesh ? n * o.count : n;
      }
      return { calls, tris: Math.round(tris), casters: UN.uCastCount.value, ...drops.stats(), bits: bits.count() };
    },
    update(dt, t) {
      now = t;
      if (first) {
        first = false;
        scanCasters();
        pickCasters();
      }
      if (!trackedOnce) autoTrack();
      if (castAz === null || Math.abs(((rig.azimuth - castAz + 540) % 360) - 180) > 4) pickCasters();
      // night by the clock, the grey weathers whole tones down, rain rings, flakes melting, a rim of ice in winter
      const h = env.hour;
      const night = clamp(1 - smoothstep(4.9, 6.4, h) + smoothstep(19.0, 20.5, h));
      UN.uNightK.value = night;
      const w = env.weights;
      const storm = env.stormy ?? w.storm;
      UN.uWeatherShift.value = WEATHER_SHIFT.rain * w.rain + WEATHER_SHIFT.storm * storm + WEATHER_SHIFT.cloudy * w.cloudy;
      const winter = env.seasonWeight(3);
      const freeze = smoothstep(0.15, 0.85, winter);
      UN.uFreeze.value = freeze * 1.3;
      UN.uRainK.value = clamp(U.uRain.value * (1 + 0.6 * storm)) * (1 - freeze * 0.7);
      UN.uFlakes.value = w.snow * smoothstep(8, 12, U.uPPU.value) * (1 - freeze * 0.5);
      // reflections follow the view (live slots for heroes and the toad)
      updateDynCast();
      updateTracked(dt, t);
      pushUnders();
      raft.update(dt, t);
      bits.update(dt, t);
      drops.update(dt, t);
      if (trickle) {
        K.night = night;
        K.flow = clamp(0.75 + 1.1 * (U.uWet.value ?? 0) + 0.6 * U.uRain.value - 0.9 * freeze, 0.1, 2);
        K.windX = env.wind.x * env.windStrength;
        K.windZ = env.wind.y * env.windStrength;
        trickle.update(dt, t, K);
      }
    },
  });

  if (typeof window !== 'undefined') {
    window.__tinywoodWater = {
      api,
      raft,
      peb,
      docks,
      grid,
      material: mat,
      casters,
      drops,
      bits,
      trickle,
      ripple,
      splash: api.splash,
      stats: () => api.stats(),
      ride: (kind = 'mouse') => {
        const h = heroes().find((x) => x.kind === kind) || heroes()[0];
        return h ? raft.ride(h) : false;
      },
    };
  }
  return api;
}
