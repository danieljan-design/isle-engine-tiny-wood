import * as THREE from 'three';
import * as L from './layout.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { makeMaterial } from '../../engine/material.js';
import { groundFor } from '../../engine/ground.js';
import { Rng } from '../../engine/noise.js';
import { Smoke } from '../homestead/buildings-fx.js';
import { makeKit, Part, nightAmount } from './buildings-kit.js';
import { buildHome, buildHall, buildParasol, buildHoney, buildPuffball } from './buildings-houses.js';
import { buildStump } from './buildings-stump.js';

// Buildings (Tiny Wood, DESIGN.md section 6): the Mushroom Hamlet's five houses (buildings-houses.js: the fly
// agaric home, the penny bun hall with the Elder's window, the parasol lookout, the three honey-fungus cottages, the
// puffball storehouse) and the Old Stump (buildings-stump.js: bark, the cut top, the rail, the root door, the root
// ramp, the bracket-fungus stair). Kit and ramps: buildings-kit.js; caps: buildings-caps.js.
//
// Static parts merge per material in two clusters (the hamlet and the stump), so each costs one draw call per
// material in view; autumn leaves on the caps and the stump's top are a third (shown in autumn only). Chimney smoke
// is Homestead's (tinted by the hour). Night: warm windows (emissive) and night lights at the doors' glow-worm
// lanterns and in front of the lit windows. Snow on the caps is the engine's snow cover.
//
// Returns { anchors, ...anchors, update } (docs/tinywood/buildings.md lists them). Also registers colliders (the
// stems, the stump's rail), walkable surfaces (the caps' tops, the parasol's balcony, the puffball's top) and
// perches (world.addPerch: the caps' crowns, flower boxes, the balcony rail, rail posts, moss and brackets on the stump).
//
// ?bground=1 (preview only, when the terrain module is not loaded): a plain moss ground under the hamlet and the stump.

// (the dark rework, Dec 5) the door lanterns are Lanternhall's silver ones now: a cool blue-white, linear about
// [0.62, 0.8, 1.0] (hall-plan.js SILVER). It was the glow-worm green-gold '#e4dc7c'.
const LANTERN = '#cee7ff';
const WINDOW = '#ffc978';

export async function build(ctx) {
  const { engine, scene, world, env, params } = ctx;
  const t0 = performance.now();
  const S = L.SITES;
  const M = makeKit();
  const pools = groundFor(ctx);
  const rng = new Rng(4703);

  // ---- the collector ------------------------------------------------------------------------------
  const leaves = new Part('buildings:autumn');
  const yawOf = (p) => {
    const n = p.dir(0, 0, 1);
    return Math.atan2(n.x, n.z);
  };
  const r3 = (v) => +v.toFixed(3);
  const arr = (q) => [r3(q.x), r3(q.y), r3(q.z)];
  const D = { doors: {}, windows: [], sills: [], caps: {}, chimneys: [], lamps: [], glows: [], perches: [], colliders: [], solids: [], pools: [], surfaces: [], anchors: {} };
  const C = {
    D,
    cap(house, o) {
      D.caps[house] = { x: r3(o.x), y: r3(o.y), z: r3(o.z), r: o.r, yRim: r3(o.yRim), yLow: r3(o.yLow) };
    },
    leaf(p, g) {
      leaves.b.add(g, M.leaf, p.m.clone());
    },
    lamp(p, q, { radius = 3.2, intensity = 2.2, color = LANTERN } = {}) {
      const bead = p.world(q[0], q[1], q[2]);
      const out = p.dir(0, 0, 1);
      D.lamps.push({ bead, pos: bead.clone().addScaledVector(out, 0.35).add(new THREE.Vector3(0, -0.25, 0)), radius, intensity, color, flicker: 0.04 });
    },
    glow(p, q, { radius = 3.0, intensity = 1.5, color = WINDOW } = {}) {
      D.glows.push({ pos: p.world(q[0], q[1], q[2]), radius, intensity, color, flicker: 0.02 });
    },
    door(p, key, x, y, z, o = {}) {
      const q = p.world(x, y, z);
      D.doors[key] = { x: r3(q.x), y: r3(q.y), z: r3(q.z), ry: r3(yawOf(p)), ...o };
    },
    win(p, house, w, r) {
      const q = p.world(0, w.cy, r.z);
      const ry = r3(yawOf(p));
      D.windows.push({ house, x: r3(q.x), y: r3(q.y), z: r3(q.z), ry, r: w.R, lit: r.lit !== false, elder: !!w.elder });
      if (r.sill) {
        const s = p.world(0, r.sill.y, r.sill.z);
        D.sills.push({ house, x: r3(s.x), y: r3(s.y), z: r3(s.z), ry, w: r3(r.sill.w) });
      }
    },
    perch(p, id, q, kind) {
      D.perches.push({ id, pos: arr(p.world(q[0], q[1], q[2])), kind });
    },
    perchAbs(id, pos, kind) {
      D.perches.push({ id, pos, kind });
    },
    chimney(p, house, q) {
      const w = p.world(q[0], q[1], q[2]);
      D.chimneys.push({ house, x: r3(w.x), y: r3(w.y), z: r3(w.z) });
    },
    solid(p, o) {
      const w = p.world(o.x, 0, o.z);
      D.solids.push({ ...o, x: r3(w.x), z: r3(w.z), y0: r3(w.y + o.y0), y1: r3(w.y + o.y1) });
    },
    solidAbs(o) {
      D.solids.push(o);
    },
    collider(p, o) {
      const w = p.world(o.x, 0, o.z);
      const c = { x: r3(w.x), z: r3(w.z), r: o.r, kind: 'house' };
      if (o.top !== undefined) c.top = r3(w.y + o.top);
      D.colliders.push(c);
    },
    colliderAbs(o) {
      D.colliders.push(o);
    },
    pool(p, o) {
      const w = p.world(o.x, 0, o.z);
      D.pools.push({ ...o, x: w.x, z: w.z });
    },
    poolAbs(o) {
      D.pools.push(o);
    },
    surface(fn, kind = 'wood') {
      fn.kind = kind;
      D.surfaces.push(fn);
    },
    /** a cap's gentle middle is walkable (a glider lands on it, the bee cruises over it): a radial height table */
    capSurface(p, cap, house) {
      const c = p.world(0, 0, 0);
      const R = cap.o.R * 0.72;
      const n = 14;
      const tab = [];
      for (let i = 0; i <= n; i++) {
        const f = (i / n) * 0.72;
        let y = 0;
        for (let k = 0; k < 6; k++) y += cap.at(f, k / 6).p[1] / 6;
        tab.push(y);
      }
      const y0 = c.y;
      const capFn = (x, z) => {
        const dx = x - c.x, dz = z - c.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > R * R) return null;
        const f = (Math.sqrt(d2) / R) * n;
        const i = Math.min(n - 1, Math.floor(f));
        return y0 + tab[i] + (tab[i + 1] - tab[i]) * (f - i);
      };
      capFn.kind = 'fungus';
      D.surfaces.push(capFn);
      D.anchors[`${house}Cap`] = { x: r3(c.x), z: r3(c.z), r: r3(R) };
    },
    anchor(p, key, x, y, z, o = {}) {
      const q = p.world(x, y, z);
      const extra = {};
      for (const [k, v] of Object.entries(o)) extra[k] = v && v.isVector3 ? arr(v) : v;
      D.anchors[key] = { x: r3(q.x), y: r3(q.y), z: r3(q.z), ry: r3(yawOf(p)), ...extra };
    },
  };

  // ---- the hamlet ---------------------------------------------------------------------------------
  const hamlet = new Part('buildings:hamlet');
  const site = (s, fn) => {
    hamlet.push(s.x, L.height(s.x, s.z), s.z, 0);
    const r = fn(hamlet, M, C, rng, s);
    hamlet.pop();
    return r;
  };
  const steps = [['home', buildHome], ['hall', buildHall], ['parasol', buildParasol], ['honey', buildHoney], ['puffball', buildPuffball]];
  for (const [k, fn] of steps) {
    try {
      site(S[k], fn);
    } catch (e) {
      console.error(`[buildings] ${k} failed:`, e);
    }
  }

  // ---- the stump ------------------------------------------------------------------------------------
  const stumpPart = new Part('buildings:stump');
  stumpPart.push(L.STUMP.x, 0, L.STUMP.z, 0);
  let stump = null;
  try {
    stump = buildStump(stumpPart, M, C, rng);
  } catch (e) {
    console.error('[buildings] stump failed:', e);
  }
  stumpPart.pop();

  // ---- build: glass and lamps cast no shadows; the autumn leaves are kept for the season toggle ---------
  const NO_SHADOW = /glass|lamp|room/;
  let tris = 0, draws = 0;
  const addPart = (part) => {
    const grp = part.build({ name: part.name });
    grp.traverse((o) => {
      if (!o.isMesh) return;
      const r = o.material?.userData?.isle?.ramp || '';
      if (NO_SHADOW.test(r)) o.layers.disable(LAYER_SHADOW);
      tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      draws++;
    });
    scene.add(grp);
    return grp;
  };
  addPart(hamlet);
  addPart(stumpPart);
  const autumn = addPart(leaves);
  autumn.visible = false;

  // ---- colliders, pools, surfaces, perches ---------------------------------------------------------------
  for (const c of D.colliders) world.addCollider(c);
  for (const o of D.pools) pools.add(o);
  for (const fn of D.surfaces) world.addSurface(fn);
  const perches = [];
  for (const [house, c] of Object.entries(D.caps)) perches.push({ id: `${house}:cap`, pos: [c.x, r3(c.y + 0.04), c.z], r: Math.min(1.2, c.r * 0.45), kind: 'cap', house });
  for (const q of D.perches) perches.push({ r: 0.6, ...q });
  if (world.addPerch) for (const q of perches) world.addPerch(q);

  // ---- night lights: the door lanterns and the lit windows --------------------------------------------------
  const lights = [];
  let seed = 5;
  for (const q of [...D.lamps, ...D.glows]) {
    const l = engine.addLight({ pos: q.pos, radius: q.radius, color: q.color, intensity: q.intensity, flicker: q.flicker, night: true, seed: seed++ * 5.71 });
    lights.push({ l, I: q.intensity, R: q.radius });
    q.light = l;
  }
  // the door lanterns' beads: one instanced draw. Each lantern gets an id from its door ('hamlet.door.home', ...,
  // 'door.stump'); props takes them over (lamps.handOver()) into its own lanterns, so they light and go out one by
  // one like the hamlet's (props.lanterns.set(id, on)) and the lamplighter tends them too
  const doorList = Object.entries(D.doors);
  const seen = new Map();
  for (const q of D.lamps) {
    let best = null, bd = Infinity;
    for (const [name, d] of doorList) {
      const dd = Math.hypot(d.x - q.bead.x, d.z - q.bead.z) + Math.abs((d.y ?? 0) - q.bead.y) * 2;
      if (dd < bd) {
        bd = dd;
        best = name;
      }
    }
    const n = (seen.get(best) || 0) + 1;
    seen.set(best, n);
    const name = n > 1 ? `${best}${n}` : best;
    // (the stump's door and the parasol's balcony are out of the lamplighter's reach: they keep the night's own)
    q.id = best === 'stump' || best === 'parasolDeck' ? `door.${name}` : `hamlet.door.${name}`;
    q.house = best;
    // where someone stands to reach it: on the ground (or the deck) under the bead, a little out from the wall
    const d = D.doors[best];
    q.stand = { x: r3(q.pos.x), z: r3(q.pos.z), y: d?.y ?? L.height(q.pos.x, q.pos.z) };
  }
  const beadGeo = new THREE.SphereGeometry(0.12, 8, 6).scale(1, 1.15, 1);
  const beads = new THREE.InstancedMesh(beadGeo, M.lamp, Math.max(1, D.lamps.length));
  beads.name = 'buildings:lanternBeads';
  D.lamps.forEach((q, i) => beads.setMatrixAt(i, new THREE.Matrix4().makeTranslation(q.bead.x, q.bead.y, q.bead.z)));
  beads.count = D.lamps.length;
  beads.computeBoundingSphere();
  scene.add(beads);
  let handed = false;
  const lamps = {
    list: D.lamps.map((q) => ({ id: q.id, house: q.house, bead: arr(q.bead), pos: arr(q.pos), stand: q.stand, radius: q.radius, intensity: q.intensity, color: q.color })),
    /** props' lanterns take the door lanterns over: our beads and lights go, props draws and lights them by state */
    handOver() {
      if (handed) return [];
      handed = true;
      beads.visible = false;
      for (const q of D.lamps) {
        if (q.light) engine.removeLight(q.light);
        q.light = null;
      }
      return lamps.list;
    },
    get handed() {
      return handed;
    },
  };

  // ---- drips off the caps' rims after rain (the water module's drops), and off the stump's weathered edge ----------
  const water = ctx.modules?.water;
  if (water?.addDripRim) {
    for (const [house, c] of Object.entries(D.caps)) {
      if (house === 'puffball') continue;
      water.addDripRim({ x: c.x, y: r3(c.yLow + (c.yRim - c.yLow) * 0.3), z: c.z, r: r3(c.r * 0.95) });
    }
    if (stump) water.addDripRim({ x: L.STUMP.x, y: 10.14, z: L.STUMP.z, r: 8.56 });
  }

  // ---- chimney smoke -------------------------------------------------------------------------------------------
  const smoke = D.chimneys.length ? new Smoke(scene, D.chimneys.map((c) => new THREE.Vector3(c.x, c.y, c.z))) : null;
  if (smoke) smoke.warm(env, 7);

  // ---- a plain ground for previews without the terrain module ----------------------------------------------------
  if (params?.get('bground') && !ctx.modules?.terrain) scene.add(debugGround());

  // ---- anchors --------------------------------------------------------------------------------------------------
  const elderWin = D.windows.find((w) => w.elder) || null;
  const anchors = {
    doors: D.doors,
    windows: D.windows,
    sills: D.sills,
    caps: D.caps,
    chimneys: D.chimneys,
    perches,
    solids: D.solids,
    lights: [...D.lamps.map((q) => ({ kind: 'lantern', pos: arr(q.pos), bead: arr(q.bead), radius: q.radius })), ...D.glows.map((q) => ({ kind: 'window', pos: arr(q.pos), radius: q.radius }))],
    elderChair: D.anchors.elderChair || null,
    elderWindow: elderWin,
    hallBench: D.anchors.hallBench || null,
    parasolLadder: D.anchors.parasolLadder || null,
    parasolDeck: D.anchors.parasolDeck || null,
    hoist: D.anchors.hoist || null,
    capSurfaces: Object.fromEntries(Object.entries(D.anchors).filter(([k]) => k.endsWith('Cap'))),
    stump: stump,
  };

  const ms = Math.round(performance.now() - t0);
  console.info(`[buildings] ${ms} ms; ${draws} meshes, about ${Math.round(tris / 1000)}k triangles; ${lights.length} night lights, ${D.windows.length} windows, ${perches.length} perches`);

  let lastAut = -1;
  return {
    anchors,
    ...anchors,
    lamps,
    stats: { tris: Math.round(tris), meshes: draws, lights: lights.length },
    update(dt) {
      const aut = env.seasonWeight ? env.seasonWeight(2) : 0;
      const show = aut > 0.5 && (env.snowCover || 0) < 0.4;
      if (show !== lastAut) {
        lastAut = show;
        autumn.visible = show;
      }
      if (smoke) smoke.update(dt, env);
      void nightAmount;
    },
  };
}

/** a plain moss heightfield from the plan (preview only) */
function debugGround() {
  const x0 = -36, x1 = 40, z0 = -42, z1 = 34, st = 0.5;
  const nx = Math.round((x1 - x0) / st), nz = Math.round((z1 - z0) / st);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + i * st, z = z0 + j * st;
    pos.set([x, L.height(x, z), z], (j * (nx + 1) + i) * 3);
  }
  const idx = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, makeMaterial({ ramp: 'tbld.moss', grain: 0.5, mottle: 0.5, mottleScale: 1.2, outline: 0, sunK: 0.5, skyK: 0.3 }));
  m.layers.enable(LAYER_SHADOW);
  m.name = 'buildings:debugGround';
  return m;
}
