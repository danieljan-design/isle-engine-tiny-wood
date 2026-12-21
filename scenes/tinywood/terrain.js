import * as THREE from 'three';
import { makeMaterial, makeVaryingMaterial, U } from '../../engine/material.js';
import { Rng, fbm, smoothstep, clamp, lerp } from '../../engine/noise.js';
import './terrain-ramps.js';
import * as L from './layout.js';
import { buildSurface, GROUND_RAMPS, GROUND_SKY, groundWeights, groundKind, lobeWeights } from './terrain-surface.js';
import { buildWall, buildWallDressing, buildBallRoots, buildCliffRoots, TIP_Y, TIP } from './terrain-edge.js';
import { buildRocks, pebbleShapes } from './terrain-rocks.js';
import { buildStumpRoots, buildRiftRoots } from './terrain-roots.js';
import { buildJoins } from './terrain-joins.js';

// Terrain (Tiny Wood, world four): the moss carpet that is the ground (cushions in three close greens, packed-soil
// mouse trails, the anthill's sand, bare soil patches, the leaf-litter tint), the rim (the moss rolling over a lip
// into a deep soil cross-section with roots, buried pebbles, worm burrows and a buried acorn), the root ball hanging
// into the cloud sea with long roots dangling, the rift's walls and roots, the stump's big surface roots and the
// pebble boulders. docs/tinywood/terrain.md.
//
// Returns (ctx.modules.terrain):
//   heightAt(x, z)     the drawn ground (the plan's height plus the moss relief); world.heightAt is this
//   relief(x, z)       the moss relief alone (metres over L.height, about -0.06..+0.08)
//   groundKind(x, z)   'moss' | 'olive' | 'lime' | 'trail' | 'sand' | 'bare' | 'litter' | 'rift'
//   groundWeights(x, z)
//   rim: { cols: [{ a, x, y, z, nx, nz }], at(angle) -> column, offsetAt(angle, depth) }   (the soil wall's face)
//   underside: { tipY, tip: [x, y, z] }
//   pebbles: [{ x, y, z, r, top, kind }]   (the boulders; their colliders and tops are registered)
//   anchors: { burrow: { x, y, z, nx, nz, r }, acorn: { x, y, z } }   (in the rim's soil)

export const GROUND_OPTS = {
  splat: GROUND_RAMPS.slice(0, 4),
  splat2: GROUND_RAMPS.slice(4, 8),
  splatDither: 0.3,
  splatRag: 0.5,
  splatRagScale: 3.2,
  grain: 0.34,
  mottle: 1.0,
  mottleScale: 0.5,
  ditherW: 1.2,
  ditherNoise: 1.0,
  speckle: 1.3,
  outline: 0.16,
  wrap: 0.25,
  sunK: 0.46,
  lampK: 1.15,
  skyK: GROUND_SKY.skyK,
  lift: GROUND_SKY.lift,
};
/**
 * the moss: the ground's rules plus cushion cells (the engine's leaf cells, flat on the ground: each a small dome
 * with a dark crevice along its lower rim, a few with a bright star-moss flank from ramp2)
 */
export const MOSS_OPTS = {
  ...GROUND_OPTS,
  ramp2: 'twterrain.mossLime',
  leafCells: { size: 0.38, tilt: 1.1, line: 0.2, var: 0.06, mix: 0.08, lime: 0.22, capLift: 0.02 },
};
/** worn soil, the rift's walls and the anthill's sand: small crumbly cells, no moss flecks */
export const SOIL_OPTS = {
  ...GROUND_OPTS,
  ramp2: 'twterrain.bare',
  leafCells: { size: 0.24, tilt: 0.9, line: 0.18, var: 0.08, mix: 0, lime: 0, capLift: 0 },
};
/** stones: speckled, a soft outline, lichen through ramp2 */
const STONE = { grain: 0.55, mottle: 0.45, mottleScale: 2.4, outline: 0.6, sunK: 0.56, skyK: 0.24, lift: 0.02, ditherW: 0.3, ditherNoise: 0.6, speckle: 1.1, wrap: 0.2, snow: 0.6 };

export async function build(ctx) {
  const { scene, world } = ctx;
  const t0 = performance.now();
  const M = {
    ground: makeVaryingMaterial(GROUND_OPTS),
    moss: makeVaryingMaterial(MOSS_OPTS),
    soil: makeVaryingMaterial(SOIL_OPTS),
    // the moss lip and the moss on stones: the moss with a light outline, so its rolled edge reads against the soil
    lip: makeVaryingMaterial({ ...MOSS_OPTS, outline: 0.42 }),
    mossy: makeVaryingMaterial({ ...MOSS_OPTS, outline: 0.55, lift: GROUND_SKY.lift + 0.03 }),
    // the soil cross-section: four bands, crumbly cells (dark undersides to every crumb), a soft outline
    wall: makeVaryingMaterial({
      splat: ['twterrain.humus', 'twterrain.topsoil', 'twterrain.loam', 'twterrain.clay'], splatDither: 0.55, splatRag: 0.5, splatRagScale: 5.5,
      grain: 0.36, mottle: 0.5, mottleScale: 1.1, ditherW: 0.4, ditherNoise: 0.6, speckle: 0.8,
      leafCells: { size: 0.3, tilt: 1.0, line: 0.24, var: 0.1, mix: 0, lime: 0, capLift: 0 },
      snow: 0.2, outline: 0.5, sunK: 0.56, skyK: 0.3, lift: 0.1, wrap: 0.25,
    }),
    ball: makeVaryingMaterial({
      splat: ['twterrain.under', 'twterrain.under', 'twterrain.topsoil', 'twterrain.loam'], splatDither: 0.5, splatRag: 0.4, splatRagScale: 3,
      grain: 0.34, mottle: 0.5, mottleScale: 0.5, ditherW: 0.35, speckle: 0.6,
      leafCells: { size: 0.55, tilt: 1.0, line: 0.22, var: 0.1, mix: 0, lime: 0, capLift: 0 },
      snow: 0, outline: 0.5, sunK: 0.5, skyK: 0.3, lift: 0.06,
    }),
    // roots: the stump's big ones in grey-brown bark with moss on their backs; thin ones paler
    bark: makeVaryingMaterial({ ramp: 'twterrain.root', ramp2: 'twterrain.mossCap', grain: 0.36, mottle: 0.45, mottleScale: 1.3, outline: 0.75, sunK: 0.52, skyK: 0.24, lift: 0.02, ditherW: 0.3, speckle: 0.9, wrap: 0.2, snow: 0.6 }),
    root: makeVaryingMaterial({ ramp: 'twterrain.root', grain: 0.32, mottle: 0.3, mottleScale: 1.6, outline: 0.65, sunK: 0.5, skyK: 0.26, lift: 0.03, ditherW: 0.3, speckle: 0.8, snow: 0.3 }),
    // the roots threading the soil wall and wrapping the root ball: between the bark and the pale rootlets
    wallRoot: makeVaryingMaterial({ ramp: 'twterrain.wallRoot', grain: 0.3, mottle: 0.3, mottleScale: 1.6, outline: 0.6, sunK: 0.52, skyK: 0.28, lift: 0.05, ditherW: 0.3, speckle: 0.8, snow: 0.2 }),
    rootlet: makeVaryingMaterial({ ramp: 'twterrain.rootlet', grain: 0.25, outline: 0.5, sunK: 0.5, skyK: 0.28, lift: 0.04, ditherW: 0.3, speckle: 0.6, snow: 0 }),
    dangle: makeMaterial({ ramp: 'twterrain.wallRoot', grain: 0.25, outline: 0.55, sunK: 0.5, skyK: 0.3, lift: 0.04, ditherW: 0.3, speckle: 0.6, snow: 0, wind: 0.55, windHeight: -9 }),
    // granite speckled per pixel (black mica and pale feldspar), quartz milky and calm, flint smooth
    granite: makeVaryingMaterial({ ramp: 'twterrain.granite', ramp2: 'twterrain.lichen', ...STONE, grain: 0.95, speckle: 1.4 }),
    quartz: makeVaryingMaterial({ ramp: 'twterrain.quartz', ramp2: 'twterrain.lichen', ...STONE, grain: 0.4, speckle: 0.8 }),
    flint: makeVaryingMaterial({ ramp: 'twterrain.flint', ramp2: 'twterrain.lichen', ...STONE, grain: 0.6 }),
    grain: makeVaryingMaterial({ ramp: 'twterrain.grain', ramp2: 'twterrain.quartz', grain: 0.2, outline: 0.25, sunK: 0.5, skyK: 0.24, lift: -0.02, ditherW: 0.2, speckle: 0.5 }),
    burrow: makeVaryingMaterial({ ramp: 'twterrain.burrow', grain: 0.2, outline: 0.3, sunK: 0.15, skyK: 0.2, lift: -0.04, ditherW: 0.3, speckle: 0, snow: 0 }),
    crumb: makeVaryingMaterial({ ramp: 'twterrain.loam', grain: 0.4, mottle: 0.3, outline: 0.45, sunK: 0.55, skyK: 0.3, lift: 0.06, ditherW: 0.3, speckle: 0.8, snow: 0.2 }),
    worm: makeVaryingMaterial({ ramp: 'twterrain.worm', grain: 0.12, outline: 0.65, sunK: 0.55, skyK: 0.26, lift: 0.04, ditherW: 0.2, speckle: 0.4, wet: 1, snow: 0 }),
    acorn: makeMaterial({ ramp: 'twterrain.acorn', grain: 0.15, mottle: 0.2, outline: 0.8, sunK: 0.6, skyK: 0.24, lift: 0.04, ditherW: 0.2, speckle: 0.5, snow: 0 }),
    // (expansion) Mossrock's stone (the steep faces of the boulder), the log's rotten inside and its broken ends, the
    // shelf fungi, the cave's vault
    rock: makeVaryingMaterial({ ramp: 'twterrain.rock', ramp2: 'twterrain.mossCap', ...STONE, grain: 0.75, speckle: 1.2, mottle: 0.6, mottleScale: 1.6, outline: 0.45 }),
    rotten: makeVaryingMaterial({ ramp: 'twterrain.rotten', grain: 0.4, mottle: 0.4, mottleScale: 1.2, outline: 0.45, sunK: 0.45, skyK: 0.3, lift: 0.04, ditherW: 0.35, speckle: 0.8, snow: 0 }),
    endGrain: makeVaryingMaterial({ ramp: 'twterrain.endgrain', grain: 0.45, mottle: 0.3, outline: 0.7, sunK: 0.56, skyK: 0.26, lift: 0.03, ditherW: 0.3, speckle: 0.6, snow: 0.3 }),
    shelf: makeVaryingMaterial({ ramp: 'twterrain.shelf', grain: 0.3, outline: 0.75, sunK: 0.58, skyK: 0.24, lift: 0.04, ditherW: 0.25, speckle: 0.5, snow: 0.4 }),
    cave: makeVaryingMaterial({
      splat: ['twterrain.cave', 'twterrain.cave', 'twterrain.under', 'twterrain.humus'], splatDither: 0.5, grain: 0.35, mottle: 0.5, ditherW: 0.35, speckle: 0.5,
      leafCells: { size: 0.3, tilt: 1.0, line: 0.22, var: 0.1, mix: 0, lime: 0, capLift: 0 }, snow: 0, outline: 0.4, sunK: 0.3, skyK: 0.2, lift: -0.02,
    }),
    acornCup: makeMaterial({ ramp: 'twterrain.acornCup', pattern: 'tiles', patternSize: [0.06, 0.045], patternAmt: 0.7, grain: 0.3, outline: 0.8, sunK: 0.55, skyK: 0.24, lift: 0.02, ditherW: 0.25, speckle: 0.6, snow: 0 }),
  };

  // ---- the plan's own colliders and surfaces first (the boulders and roots; the ground's ao darkens round them) ----
  const stumpRoots = buildStumpRoots(M);
  scene.add(stumpRoots.mesh);
  for (const c of stumpRoots.colliders) world.addCollider(c);
  world.addSurface(L.rootTopAt, 'wood');

  // ---- ground: one surface per sheet (the main landmass, Glowcap's shelf), fine tiles near and a coarse one far ----
  const SH = (x, z) => L.sheetHeight('main', x, z);
  const heartAo = (x, z, y, w, cu) => {
    let ao = 0;
    // hollows darker, crests a touch lighter (the plan's own rolls and hummocks)
    let avg = 0;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      avg += SH(x + Math.cos(a) * 1.4, z + Math.sin(a) * 1.4);
    }
    const cav = avg / 6 - SH(x, z);
    ao -= clamp(cav * 0.2, 0, 0.1);
    ao += clamp(-cav * 0.05, 0, 0.03);
    // the cushions: crevices a tone down, the cushion tops a little up, each cushion its own light
    const mossy = w.moss + w.olive + w.lime;
    ao -= cu.edge * 0.09 * mossy;
    ao += (cu.h - 0.5) * 0.03 * mossy + (cu.id - 0.5) * 0.05 * mossy;
    // worn trail edges
    const p = L.pathAt(x, z);
    if (p.d < p.w + 0.6) ao -= 0.04 * (1 - smoothstep(0.1, 0.45, Math.abs(p.d - p.w)));
    // the rift: walls darker the deeper they go, the floor nearly black; its lip a tone lighter
    const rq = L.riftAt(x, z);
    if (w.rift > 0) ao -= w.rift * (0.08 + 0.3 * rq.cut);
    if (rq.hw > 0.1 && rq.d > rq.hw - 0.1 && rq.d < rq.hw + 0.9) ao += 0.06 * (1 - smoothstep(0.1, 0.9, Math.abs(rq.d - rq.hw - 0.3))) * smoothstep(0.1, 0.5, rq.hw);
    // the anthill: a crease of shade round its foot, a lighter crown, a lit and a shaded flank
    {
      const A = L.SITES.anthill;
      const d = Math.hypot(x - A.x, z - A.z);
      if (d < A.r + 1.2) {
        ao -= 0.07 * smoothstep(A.r - 1.6, A.r - 0.3, d) * (1 - smoothstep(A.r + 0.1, A.r + 1.1, d));
        ao += 0.05 * (1 - smoothstep(0.4, A.r * 0.6, d));
        if (d > 0.3) {
          const side = ((x - A.x) + (z - A.z)) / (Math.SQRT2 * d);
          ao -= 0.05 * side * smoothstep(0.3, 1.6, d) * (1 - smoothstep(A.r - 0.2, A.r + 0.6, d));
        }
      }
    }
    if (L.waterDepthAt(x, z) > 0.02) ao -= 0.08;
    for (const P of L.PEBBLES) {
      const d = Math.hypot(x - P.x, z - P.z) - P.r;
      if (d < 0.9) ao -= 0.1 * (1 - smoothstep(-0.2, 0.9, d));
    }
    if (Math.hypot(x - L.STUMP.x, z - L.STUMP.z) < 21) {
      const rd = L.rootDist(x, z);
      if (rd < 0.8) ao -= 0.08 * (1 - smoothstep(-0.2, 0.8, rd));
    }
    {
      const ds = Math.hypot(x - L.STUMP.x, z - L.STUMP.z) - L.STUMP.r;
      if (ds < 2.5) ao -= 0.07 * (1 - smoothstep(0, 2.5, ds));
    }
    ao += (fbm(x * 0.07 + 11, z * 0.07 - 4, 3, 371) - 0.5) * 0.12;
    return ao;
  };
  /** (expansion) the new ground's light: hollows, cushions, cliffs' feet, the ravine, the shelf under the heart's cliff */
  const areaAo = (x, z, y, w, cu, sheet) => {
    const H = (a, b) => L.sheetHeight(sheet, a, b);
    let ao = 0;
    let avg = 0;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      avg += H(x + Math.cos(a) * 1.4, z + Math.sin(a) * 1.4);
    }
    const cav = avg / 6 - H(x, z);
    ao -= clamp(cav * 0.12, 0, 0.12);
    ao += clamp(-cav * 0.04, 0, 0.04);
    const mossy = w.moss + w.olive + w.lime;
    ao -= cu.edge * 0.09 * mossy;
    ao += (cu.h - 0.5) * 0.03 * mossy + (cu.id - 0.5) * 0.05 * mossy;
    const p = L.pathAt(x, z);
    if (p.d < p.w + 0.6) ao -= 0.04 * (1 - smoothstep(0.1, 0.45, Math.abs(p.d - p.w)));
    if (w.rock) ao += (fbm(x * 0.4, z * 0.4 + y * 0.3, 2, 377) - 0.5) * 0.12 * w.rock;
    if (sheet === 'main') {
      const r = L.ravineAt(x, z);
      if (r.hw > 0.1 && r.d < r.hw + 1) ao -= 0.06 + 0.3 * r.cut * smoothstep(-2, -7, y);
      // the log lies in shade under its belly
      const q = L.LOG.local(x, z);
      if (q.s > -1 && q.s < L.LOG.len + 1 && Math.abs(q.lat) < L.LOG.R + 2) ao -= 0.08 * (1 - smoothstep(L.LOG.R - 1, L.LOG.R + 2, Math.abs(q.lat)));
    } else if (sheet === 'glow') {
      // the shelf and the dell lie in their cliffs' shade near them, the cave's floor dark
      ao -= 0.1 * (1 - smoothstep(0.5, 8, -L.mainEdge(x, z)));
      ao -= 0.32 * L.caveCut(x, z);
    }
    ao += (fbm(x * 0.07 + 11, z * 0.07 - 4, 3, 371) - 0.5) * 0.12;
    return ao;
  };
  const aoAt = (x, z, y, w, cu, sheet) => {
    let ao;
    if (sheet === 'main') {
      const he = L.heartEdge(x, z), oe = Math.max(L.LOBES.mossrock.edge(x, z), L.LOBES.hollowLog.edge(x, z));
      const k = smoothstep(-3, 3, oe - he);
      ao = k <= 0 ? heartAo(x, z, y, w, cu) : k >= 1 ? areaAo(x, z, y, w, cu, sheet) : lerp(heartAo(x, z, y, w, cu), areaAo(x, z, y, w, cu, sheet), k);
      if (k <= 0 && L.ravineAt(x, z).hw > 0.1) ao = lerp(ao, areaAo(x, z, y, w, cu, sheet), 1 - smoothstep(0, 3, L.ravineAt(x, z).d - L.ravineAt(x, z).hw));
    } else ao = areaAo(x, z, y, w, cu, sheet);
    return clamp(ao, -0.36, 0.05);
  };
  const mats = [M.ground, M.moss, M.soil, M.rock];
  const TILE = +(ctx.params?.get?.('ttile') || 180);
  // (perf, Dec 7) 60 m tiles (180 steps of 1/3 m; was 30 m): the same triangles in a quarter of the draws a pass
  const surfMain = buildSurface(mats, { sheet: 'main', aoAt, name: 'terrain:top', tile: TILE });
  const surfGlow = buildSurface(mats, { sheet: 'glow', aoAt, name: 'terrain:top', tile: TILE });
  const farMain = buildSurface(mats, { sheet: 'main', aoAt, step: 1, tile: 4000, name: 'terrain:far', relief: false });
  const farGlow = buildSurface(mats, { sheet: 'glow', aoAt, step: 1, tile: 4000, name: 'terrain:far', relief: false });
  const near = new THREE.Group(), far = new THREE.Group();
  near.name = 'terrain:near';
  far.name = 'terrain:farLod';
  near.add(surfMain.group, surfGlow.group);
  far.add(farMain.group, farGlow.group);
  far.visible = false;
  scene.add(near, far);
  /** the drawn ground: the owning sheet's fine surface (the plan's height off the ground) */
  const meshHeight = (x, z) => {
    const sh = L.sheetAt(x, z);
    if (sh === 'main') return surfMain.meshHeight(x, z);
    if (sh === 'glow') return surfGlow.meshHeight(x, z);
    return L.height(x, z);
  };
  const surf = { meshHeight, relief: (x, z) => meshHeight(x, z) - L.height(x, z), tris: surfMain.tris + surfGlow.tris };
  world.heightAt = meshHeight;
  const tSurf = performance.now();

  // ---- rims, root balls: the heart's (as before) and the three new pieces' ----
  const rng = new Rng(4242);
  const stones = pebbleShapes(2, 3, 41);
  const S = L.STAIRS.glowcap;
  const stairNotch = (x, z) => [S, L.STAIRS.dell].some((T) => Math.hypot(x - T.top.x, z - T.top.z) < 4.5 || T.flights.some((f) => f.heightAt(x, z) !== null));
  const wallWeights = (sheet) => (x, z, w) => (sheet === 'glow' ? lobeWeights('glow', x, z, w, null, 0) : groundWeights(x, z, w));
  const walls = [];
  const edgeGroup = new THREE.Group();
  edgeGroup.name = 'terrain:edges';
  let edgeTris = 0;
  for (const [piece, cols, sheet] of [[null, 900, 'main'], [L.LOBES.hollowLog, 520, 'main'], [L.LOBES.mossrock, 520, 'main'], [L.LOBES.glowcap, 480, 'glow'], [L.LOBES.dell, 440, 'glow']]) {
    const wall = buildWall(M, { columns: cols, meshHeight: sheet === 'glow' ? surfGlow.meshHeight : surfMain.meshHeight, piece, notchAt: stairNotch, weightsAt: piece ? (x, z, w) => lobeWeights(piece.id === 'dell' ? 'dell' : sheet === 'glow' ? 'glow' : piece.id === 'mossrock' ? 'moss' : 'east', x, z, w, null, 0) : null });
    void wallWeights;
    edgeGroup.add(wall.group);
    // the heart's soil keeps its own dressing (its burrows, the worm, the acorn); the new pieces' get roots and stones
    const dressing = buildWallDressing(wall, M, stones, piece ? new Rng(4242 + cols + (piece.seed || 0)) : rng);
    edgeGroup.add(dressing.group);
    const ballRoots = buildBallRoots(wall, M, piece ? new Rng(5151 + (piece.seed || 0)) : rng, piece ? { strandsN: 24, dangleN: 52, tipN: 3 } : undefined);
    edgeGroup.add(ballRoots.group);
    walls.push({ wall, dressing });
    edgeTris += wall.tris + dressing.tris + ballRoots.tris;
  }
  // (the gloom, Nov 30) roots hanging down the heart's cliff over Glowcap Hollow (not the dell's stretch, not the stair)
  {
    const overGlowcap = (c) => {
      const ox = c.x + c.nx * 2.5, oz = c.z + c.nz * 2.5;
      return L.glowEdge(ox, oz) > 0 && L.LOBES.glowcap.edge(ox, oz) > L.LOBES.dell.edge(ox, oz);
    };
    const cr = buildCliffRoots(walls[0].wall, M, new Rng(6161), overGlowcap);
    edgeGroup.add(cr.group);
    edgeTris += cr.tris;
  }
  scene.add(edgeGroup);
  const wall = walls[0].wall, dressing = walls[0].dressing;
  const tEdge = performance.now();

  // ---- the rift's roots, the boulders, the expansion's joins ----
  const rift = buildRiftRoots(M);
  scene.add(rift.group);
  const rocks = buildRocks(M, { heightAt: meshHeight });
  scene.add(rocks.group);
  for (const c of rocks.colliders) world.addCollider(c);
  world.addSurface(L.pebbleTopAt, 'stone');
  const joins = buildJoins(M);
  scene.add(joins.group);
  for (const c of joins.colliders) world.addCollider(c);
  const tRocks = performance.now();

  // the worm wiggles in its burrow (its mesh turns about the burrow's mouth)
  const worm = dressing.worm;
  if (worm) {
    const b = dressing.anchors.burrow;
    worm.geometry.translate(-b.x, -b.y, -b.z);
    worm.position.set(b.x, b.y, b.z);
  }

  const tris = surf.tris + edgeTris + rift.tris + rocks.tris + stumpRoots.tris + joins.tris;
  console.info(`[terrain] surface ${Math.round(tSurf - t0)} ms, edges ${Math.round(tEdge - tSurf)} ms, rocks and joins ${Math.round(tRocks - tEdge)} ms, total ${Math.round(performance.now() - t0)} ms; ${L.PEBBLES.length} boulders, ${L.ROOTS.length} surface roots, about ${Math.round(tris / 1000)}k triangles (far ground ${Math.round((farMain.tris + farGlow.tris) / 1000)}k)`);

  // (expansion, performance) far away (the overview, ppu under about 8) the ground draws from its coarse 1 m surface
  // and the small things go; near, the 1/3 m tiles (culled by the frustum, 30 m each)
  const LOD_PPU = 7.5;
  return {
    heightAt: meshHeight,
    relief: surf.relief,
    groundKind,
    groundWeights: (x, z) => groundWeights(x, z),
    rim: {
      cols: wall.cols.map((c) => ({ a: c.a, x: c.x, y: c.y, z: c.z, nx: c.nx, nz: c.nz })),
      at: (a) => wall.cols[((Math.round((a / (Math.PI * 2)) * wall.cols.length) % wall.cols.length) + wall.cols.length) % wall.cols.length],
      offsetAt: wall.offsetAt,
    },
    /** (expansion) every piece's rim wall: [{ id, cols, offsetAt(angle, depth) }] (the heart's first) */
    rims: walls.map(({ wall: w }) => ({ id: w.pc.P.id, cols: w.cols.map((c) => ({ a: c.a, x: c.x, y: c.y, z: c.z, nx: c.nx, nz: c.nz, skip: !!c.skip })), offsetAt: w.offsetAt })),
    underside: { tipY: TIP_Y, tip: [TIP.x, TIP_Y, TIP.z] },
    pebbles: rocks.list,
    anchors: dressing.anchors,
    lod: { near, far, ppu: LOD_PPU },
    update(dt, t) {
      // small things vanish when zoomed far out; the ground swaps to its coarse surface
      const ppu = U.uPPU.value;
      rocks.small.visible = ppu > 7;
      rocks.grains.visible = ppu > 9;
      const isFar = ppu < LOD_PPU;
      near.visible = !isFar;
      far.visible = isFar;
      if (worm) {
        worm.rotation.y = Math.sin(t * 1.3) * 0.18 + Math.sin(t * 3.1) * 0.05;
        worm.rotation.z = Math.sin(t * 0.9 + 1) * 0.08;
      }
    },
  };
}
