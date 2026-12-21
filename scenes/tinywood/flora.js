import * as THREE from 'three';
import { makeVaryingMaterial, U } from '../../engine/material.js';
import { Rng, clamp, smoothstep, lerp } from '../../engine/noise.js';
import { Particles } from '../../engine/particles.js';
import { groundFor } from '../../engine/ground.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import './flora-ramps.js';
import { grassTuft, seedStalks, tallStem, mossPatch, starColony, sproutPatch, lichenPatch, needlePatch, petalPatch, seedCrumbs } from './flora-grass.js';
import { cloverPlant, daisy, buttercup, dandelionFlower, fernPlant, bramble, ripeBerry, fallenLeaf, mushroomCluster, mushroomInto } from './flora-plants.js';
import { Geo } from '../homestead/flora-geo.js';
import { makeFields, planFlora, Batch, compose, baseHeight } from './flora-place.js';
import { buildClocks } from './flora-clocks.js';
import { crownTuft, placeGiants } from './flora-giants.js';
import { buildGloom } from './flora-gloom.js';

// Tiny Wood's plants (flora module, docs/tinywood/DESIGN.md sections 2, 6 and 8; notes in docs/tinywood/flora.md).
// Everything grows at mouse scale, so these plants are this world's trees and landmarks: grass tufts 5 to 9 m tall
// (the forest), clover umbrellas, daisies, buttercups and dandelions with real petals, the five dandelion clocks,
// ferns along the west rim, the blackberry bramble with berries the size of beach balls, big fallen oak and beech
// leaves, pine needles on the knoll, small mushrooms (and the fairy ring), and on the moss cushions, star moss,
// seedlings, lichen and seeds. All instanced. The grass and ferns sway in the wind (more in storms), part round the
// played hero when they would hide her, and lie flattened and frosted in winter. The bee's buzz makes flowers nod.
//
// Returns (ctx.modules.flora), besides update():
//   clocks: [{ id, on, x, y, z, head: { x, y, z }, top, r, blown }]   the five dandelion clocks (L.DANDELIONS order)
//   blow(id | index, hero?, { quiet }) -> Promise    the seeds lift off and drift away; resolves when the puff is
//                                         done (quiet: bald at once, nothing flies, no event: a story's restore)
//   setBlown(id | index, on = true)       a head bald or full at once (no seeds, no event)
//   isBlown(id), reset()                  is that head bald; every head back
//   seedBurst(x, y, z, n, { r, up, scale }) -> Promise    loose parachute seeds flying off from anywhere
//   berry: { pos, r, state, pluck(), carry(holder), drop(), eat(), reset(), autoPickup }   the ripest blackberry
//   stalks: { webW, webE, laundryA, laundryB: { x, y, z, top, r } }   the grass stems the web and the laundry hang on
//   fairyRing: { x, y, z, r }; hop: [{ x, z, top, r }] (caps the frog can hop onto); perches (the bee's, registered)
//   tufts: [{ x, y, z, top, reach }], ferns: [{ x, y, z, top, reach }], bramble: { x, y, z, r }
//   nod(x, z, r?, k?), bloomAt(x, z, r?)  make the flowers there nod (the 'buzz' world event does this by itself)
//   clearGround(test(x, z)) -> n          hide the plants on that ground (a prop built later stands there)
//   stats()                               counts, meshes, draw calls, triangles, update ms
//   plan                                  where everything grows (plan.clover, plan.fairy, ...: the eggs read it)
//   M                                     the materials by name (M.moss, M.clover, M.daisy, ...: the eggs share them)
// window.__tinyFlora: the same plus the builders' internals (a test hook).

const TAU = Math.PI * 2;
const mv = (o) => makeVaryingMaterial(o);
// (final round, Dec 7) the Moon Ring caps' night glow (0.85 before: a neon ring all night)
const FAIRY_NIGHT = 0.32;

export async function build(ctx) {
  const { scene, world, env, layout: L, params, rig } = ctx;
  const t0 = performance.now();
  const T = ctx.modules?.terrain || null;
  const H = T?.heightAt || L.height;
  if (params?.get('floraground') === '1' && !T) debugGround(scene, L);

  // ---- materials ----------------------------------------------------------------------------------------------
  // the grass and its seed heads share one sway (same wind and windHeight), so the heads stay on their culms
  const grassSway = { wind: 1.25, windHeight: 7 };
  const fernSway = { wind: 0.55, windHeight: 6 };
  const clockSway = { wind: 0.32, windHeight: 7.6 }; // (polish 1: the clocks stand 1.5 to 1.75x taller)
  const flowerSway = { wind: 0.3, windHeight: 2.3 };
  const bramSway = { wind: 0.07, windHeight: 5 };
  // (polish 1) the grass, ferns, bramble and clover drop out round the played hero when they stand in front of her
  // (the engine's hero window, U.uHeroWin; off in the free camera)
  const HW = { heroWindow: true };
  const bladeO = { ...HW, ramp: 'tflora.blade', ramp2: 'tflora.bladeBlue', doubleSide: true, wrap: 0.42, sunK: 0.56, skyK: 0.3, grain: 0.3, mottle: 0.14, mottleScale: 0.5, ditherW: 0.16, outline: 0.62, shadowRecv: 0.8, snow: 0.7, wet: 0.5 };
  const seedO = { ...HW, splat: ['tflora.culm', 'tflora.seed', 'tflora.capsule', 'tflora.culm'], doubleSide: true, wrap: 0.4, sunK: 0.55, skyK: 0.3, grain: 0.4, outline: 0.55, snow: 0.3 };
  const flowerO = { doubleSide: true, wrap: 0.4, sunK: 0.56, skyK: 0.3, grain: 0.25, outline: 0.55, shadowRecv: 0.85, snow: 0.3, ...flowerSway };
  const headO = { ramp: 'tflora.pappus', ramp2: 'tflora.beak', wrap: 0.28, sunK: 0.62, skyK: 0.32, lift: 0.05, grain: 0.35, ditherW: 0.3, outline: 0.45, shadowRecv: 0.6, snow: 0 };
  const M = {
    blade: mv({ ...bladeO, ...grassSway }),
    seed: mv({ ...seedO, ...grassSway }),
    stalkBlade: mv({ ...bladeO, wind: 0.12, windHeight: 10 }),
    stalk: mv({ ...seedO, wind: 0.12, windHeight: 10, outline: 0.7 }),
    moss: mv({ ramp: 'tflora.moss', ramp2: 'tflora.mossLime', wrap: 0.3, sunK: 0.5, skyK: 0.3, lift: -0.04, grain: 0.3, mottle: 0.15, outline: 0.3, snow: 1, wet: 0.8, leafCells: { size: 0.19, tilt: 1.1, line: 0.32, var: 0.12, mix: 0.12, capLift: 0.06 } }),
    fine: mv({ splat: ['tflora.starMoss', 'tflora.spore', 'tflora.capsule', 'tflora.sprout'], doubleSide: true, wrap: 0.35, sunK: 0.5, skyK: 0.3, grain: 0.3, outline: 0, snow: 0.6, wind: 0.15, windHeight: 0.8 }),
    lichen: mv({ splat: ['tflora.lichen', 'tflora.lichenGold', 'tflora.lichen', 'tflora.lichen'], doubleSide: true, wrap: 0.3, sunK: 0.5, skyK: 0.32, grain: 0.35, outline: 0.2, snow: 0.8 }),
    clover: mv({ ...HW, ramp: 'tflora.clover', ramp2: 'tflora.cloverMark', doubleSide: true, wrap: 0.4, sunK: 0.55, skyK: 0.32, grain: 0.28, mottle: 0.1, outline: 0.55, shadowRecv: 0.85, snow: 0.8, ...flowerSway }),
    cloverFlower: mv({ splat: ['tflora.stem', 'tflora.cloverFlower', 'tflora.cloverPink', 'tflora.cloverBrown'], ...flowerO, lift: 0.06 }),
    daisy: mv({ splat: ['tflora.stem', 'tflora.petalWhite', 'tflora.petalPink', 'tflora.disc'], ...flowerO, lift: 0.1, sunK: 0.62 }),
    buttercup: mv({ splat: ['tflora.stem', 'tflora.buttercup', 'tflora.disc', 'tflora.bract'], ...flowerO, sunK: 0.64, wrap: 0.3, lift: 0.06 }),
    dandelion: mv({ splat: ['tflora.stem', 'tflora.dandelion', 'tflora.bract', 'tflora.stem'], ...flowerO, lift: 0.08 }),
    clockStem: mv({ ramp: 'tflora.clockStem', doubleSide: true, wrap: 0.35, sunK: 0.55, skyK: 0.3, grain: 0.3, outline: 0.65, snow: 0.5, ...clockSway }),
    clockHead: mv({ ...headO, ...clockSway }),
    clockSeed: mv({ ...headO, doubleSide: true, lift: 0.1, outline: 0.55 }),
    fern: mv({ ...HW, ramp: 'tflora.fern', ramp2: 'tflora.fernDeep', doubleSide: true, wrap: 0.36, sunK: 0.52, skyK: 0.26, lift: -0.03, grain: 0.32, mottle: 0.18, mottleScale: 0.7, outline: 0.62, shadowRecv: 0.85, snow: 0.8, ...fernSway }),
    rachis: mv({ ...HW, ramp: 'tflora.rachis', wrap: 0.3, sunK: 0.5, skyK: 0.25, grain: 0.3, outline: 0.6, snow: 0.5, ...fernSway }),
    fiddle: mv({ ...HW, ramp: 'tflora.fiddle', ramp2: 'tflora.scale', wrap: 0.3, sunK: 0.5, skyK: 0.25, grain: 0.4, outline: 0.6, snow: 0.5, ...fernSway }),
    cane: mv({ ...HW, ramp: 'tflora.cane', ramp2: 'tflora.caneGreen', wrap: 0.25, sunK: 0.55, skyK: 0.25, grain: 0.35, outline: 0.75, snow: 0.6, ...bramSway }),
    bits: mv({ ...HW, splat: ['tflora.berryBlack', 'tflora.berryRed', 'tflora.berryGreen', 'tflora.thorn'], wrap: 0.1, sunK: 0.75, skyK: 0.22, grain: 0.2, outline: 0.7, snow: 0.2, ...bramSway }),
    bramLeaf: mv({ ...HW, ramp: 'tflora.bramLeaf', ramp2: 'tflora.bramLeafVein', doubleSide: true, wrap: 0.4, sunK: 0.55, skyK: 0.3, grain: 0.3, mottle: 0.12, outline: 0.6, snow: 0.8, ...bramSway }),
    bramFlower: mv({ splat: ['tflora.bract', 'tflora.bramFlower', 'tflora.bramFlower', 'tflora.disc'], ...flowerO, ...bramSway }),
    berry: mv({ splat: ['tflora.berryBlack', 'tflora.berryRed', 'tflora.berryGreen', 'tflora.thorn'], wrap: 0.1, sunK: 0.75, skyK: 0.22, grain: 0.2, outline: 0.75, snow: 0 }),
    leaf: mv({ ramp: 'tflora.leafA', ramp2: 'tflora.leafB', doubleSide: true, wrap: 0.3, sunK: 0.5, skyK: 0.3, grain: 0.35, mottle: 0.12, outline: 0.25, snow: 1, wet: 1 }),
    leaf2: mv({ ramp: 'tflora.leafC', ramp2: 'tflora.leafD', doubleSide: true, wrap: 0.3, sunK: 0.5, skyK: 0.3, grain: 0.35, mottle: 0.12, outline: 0.25, snow: 1, wet: 1 }),
    needle: mv({ ramp: 'tflora.needle', doubleSide: true, wrap: 0.3, sunK: 0.5, skyK: 0.3, grain: 0.3, outline: 0.15, snow: 1 }),
    petal: mv({ ramp: 'tflora.blossom', doubleSide: true, wrap: 0.3, sunK: 0.5, skyK: 0.3, grain: 0.25, outline: 0, snow: 0.5 }),
    mushA: mv({ splat: ['tflora.mushStem', 'tflora.mushTan', 'tflora.mushBrown', 'tflora.mushGill'], wrap: 0.3, sunK: 0.55, skyK: 0.3, grain: 0.3, outline: 0.65, snow: 0.8 }),
    mushB: mv({ splat: ['tflora.mushStem', 'tflora.chanterelle', 'tflora.waxcap', 'tflora.inkcap'], wrap: 0.3, sunK: 0.55, skyK: 0.3, grain: 0.3, outline: 0.65, snow: 0.8 }),
    hop: mv({ splat: ['tflora.mushStem', 'tflora.russulaRed', 'tflora.russulaOlive', 'tflora.mushStem'], wrap: 0.3, sunK: 0.55, skyK: 0.3, grain: 0.3, mottle: 0.2, outline: 0.7, snow: 0.8 }),
    // (final round, Dec 7, cozy leftover 4) the Moon Ring's caps: a dim cold glow (was a neon teal, 0.85 and glow 0.55)
    fairy: mv({ splat: ['tflora.mushStem', 'tflora.fairyCap', 'tflora.fairyCap', 'tflora.mushGill'], wrap: 0.3, sunK: 0.55, skyK: 0.3, grain: 0.3, outline: 0.55, snow: 0.6, emissive: [0.36, 0.48, 0.66], emissiveDay: 0, emissiveNight: FAIRY_NIGHT, glow: 0.16 }),
    // (polish 1) the skyline's giants: the big curled leaf, and the canopy tree's trunk far off in the haze (lifted
    // and less grainy: out of focus)
    giantLeaf: mv({ ramp: 'tflora.leafB', ramp2: 'tflora.leafVein', doubleSide: true, wrap: 0.35, sunK: 0.55, skyK: 0.3, grain: 0.3, mottle: 0.2, mottleScale: 1.6, outline: 0.55, snow: 1, wet: 1 }),
    giantBark: mv({ ramp: 'tflora.giantBark', ramp2: 'tflora.giantFurrow', doubleSide: true, wrap: 0.2, sunK: 0.62, skyK: 0.3, lift: 0.0, grain: 0.18, mottle: 0.3, mottleScale: 4, pattern: 'streaks', patternSize: [2.2, 9], patternAmt: 0.35, outline: 0.3, shadowRecv: 0.4, snow: 0.3 }),
  };

  // ---- models -------------------------------------------------------------------------------------------------
  const tm0 = performance.now();
  const TUFT_SPECS = [
    { L: 5.0, w: 0.34, n: 7, spread: 0.34 }, { L: 5.3, w: 0.36, n: 8, spread: 0.4, droop: 1.15 },
    { L: 6.5, w: 0.38, n: 8, spread: 0.42 }, { L: 6.8, w: 0.4, n: 9, spread: 0.46, droop: 1.1 },
    { L: 8.0, w: 0.42, n: 9, spread: 0.48 }, { L: 8.3, w: 0.44, n: 9, spread: 0.52, droop: 1.08 },
    { L: 9.4, w: 0.46, n: 10, spread: 0.55 }, { L: 9.8, w: 0.48, n: 10, spread: 0.58, droop: 1.04 },
  ];
  const tufts = TUFT_SPECS.map((sp, v) => {
    const t = grassTuft(211 + v * 17, sp);
    return { geo: t.geo.build(), seeds: seedStalks(611 + v * 13, t.top, v % 3 === 2 ? 2 : 1).build(), top: t.top, reach: t.reach, tris: t.geo.tris };
  });
  const ferns = [{ L: 10, n: 6 }, { L: 12, n: 7 }, { L: 13.5, n: 8 }].map((sp, v) => {
    const f = fernPlant(1301 + v * 29, { ...sp, fiddles: 2 + (v === 2 ? 1 : 0) });
    return { frond: f.frond.build(), rachis: f.rachis.build(), fiddle: f.fiddle.build(), top: f.top, reach: f.reach, tris: f.frond.tris + f.rachis.tris + f.fiddle.tris };
  });
  const clovers = [{ leaves: 1 }, { leaves: 2, flower: true }, { leaves: 3 }, { leaves: 2, flower: true, H: 2.25 }].map((o, v) => {
    const c = cloverPlant(1501 + v * 7, o);
    return { leaf: c.leaf.build(), flower: o.flower ? c.flower.build() : null, tops: c.tops, head: c.head };
  });
  const flowerModels = {
    daisy: [daisy(1601, { H: 1.8 }), daisy(1607, { H: 2.2, R: 0.64 }), daisy(1613, { H: 1.6, R: 0.54, pink: true })],
    buttercup: [buttercup(1701, { H: 1.8, R: 0.5 }), buttercup(1709, { H: 2.1, R: 0.55 })],
    dandelion: [dandelionFlower(1801, { H: 2.4 }), dandelionFlower(1811, { H: 2.0, R: 0.46 })],
  };
  const flowerGeo = {};
  for (const k of Object.keys(flowerModels)) flowerGeo[k] = flowerModels[k].map((f) => f.geo.build());
  const mossGeo = [0, 1, 2, 3].map((v) => mossPatch(2101 + v * 5, [0.9, 1.1, 1.3, 1.0][v], [3, 4, 5, 6][v]).build());
  const remap = (g, map) => {
    if (!g.s) g.ramp(0);
    for (let k = 0; k < g.s.length; k += 4) {
      const o = [g.s[k], g.s[k + 1], g.s[k + 2], g.s[k + 3]];
      for (let j = 0; j < 4; j++) g.s[k + j] = 0;
      for (let j = 0; j < 4; j++) if (o[j] > 0.5) g.s[k + map[j]] = 1;
    }
    return g;
  };
  const fineGeo = {
    star: [0, 1].map((v) => starColony(2201 + v * 7, 0.7 + v * 0.25, 8 + v * 4, 0.3 + v * 0.2).build()),
    sprout: [0, 1].map((v) => remap(sproutPatch(2301 + v * 7, 2 + v * 2), [3, 3, 2, 3]).build()),
    lichen: [0, 1].map((v) => lichenPatch(2401 + v * 7, 0.45 + v * 0.2).build()),
    crumbs: [remap(seedCrumbs(2501, 6), [2, 2, 2, 2]).build()],
  };
  const leafGeo = [fallenLeaf(2601, 'oak', 2.3), fallenLeaf(2607, 'oak', 2.0), fallenLeaf(2613, 'beech', 1.8), fallenLeaf(2619, 'beech', 1.6)].map((g) => g.build());
  const needleGeo = [needlePatch(2701, 8), needlePatch(2707, 11, 1.6)].map((g) => g.build());
  const petalGeo = [petalPatch(2801, 7)].map((g) => g.build());
  const SA = { stem: 0, cap: 1, gill: 3 }, SA2 = { stem: 0, cap: 2, gill: 3 }, SB1 = { stem: 0, cap: 1, gill: 0 }, SB2 = { stem: 0, cap: 2, gill: 0 }, SB3 = { stem: 0, cap: 3, gill: 0 };
  const mushModels = [
    { ...mushroomCluster(2901, 'bonnet', 7, 0.7, 1, SA), mat: M.mushA },
    { ...mushroomCluster(2907, 'brown', 3, 0.9, 0.7, SA2), mat: M.mushA },
    { ...mushroomCluster(2913, 'chanterelle', 4, 0.8, 1, SB1), mat: M.mushB },
    { ...mushroomCluster(2919, 'waxcap', 3, 0.6, 1, SB2), mat: M.mushB },
    { ...mushroomCluster(2923, 'inkcap', 4, 0.6, 1, SB3), mat: M.mushB },
    { ...mushroomCluster(2929, 'bonnet', 4, 0.5, 0.8, SA), mat: M.mushA },
    { ...mushroomCluster(2933, 'brown', 2, 0.7, 0.55, SA), mat: M.mushA },
    { ...mushroomCluster(2939, 'chanterelle', 2, 0.5, 0.8, SB1), mat: M.mushB },
  ].map((m) => ({ geo: m.geo.build(), caps: m.caps, mat: m.mat }));
  // the frog's stepping caps: a big russula with a couple of small ones at its foot
  const hopModels = [0, 1, 2].map((v) => {
    const rng = new Rng(3001 + v * 11);
    const g = new Geo();
    const slots = { stem: 0, cap: v === 1 ? 2 : 1, gill: 3 };
    const cap = mushroomInto(g, 0, 0, 'russula', 1.0 + v * 0.12, rng, slots);
    for (let k = 0; k < 2 + (v % 2); k++) {
      const a = rng.float(0, TAU), d = rng.float(1.3, 1.9);
      mushroomInto(g, Math.cos(a) * d, Math.sin(a) * d, 'russula', rng.float(0.32, 0.48), rng, { stem: 0, cap: rng.chance(0.5) ? 1 : 2, gill: 3 });
    }
    return { geo: g.build(), cap };
  });
  const fairyModels = [0, 1].map((v) => {
    const m = mushroomCluster(3101 + v * 7, 'fairy', v + 1, 0.35, 1, { stem: 0, cap: 1, gill: 3 });
    return { geo: m.geo.build(), caps: m.caps };
  });
  const stalkModels = { web: tallStem(3201, 10.5, 0.2), laundry: tallStem(3209, 7.2, 0.16) };
  const stalkGeo = { web: { geo: stalkModels.web.geo.build(), blades: stalkModels.web.blades.build() }, laundry: { geo: stalkModels.laundry.geo.build(), blades: stalkModels.laundry.blades.build() } };
  const tm1 = performance.now();

  // ---- the plan -----------------------------------------------------------------------------------------------
  const F = makeFields(L);
  const tf = performance.now();
  const order = tufts.map((t, v) => ({ v, top: t.top, reach: t.reach })).sort((a, b) => a.top - b.top);
  const plan = planFlora(L, F, H, { tufts: order.map((o) => ({ top: o.top, reach: o.reach })), ferns: ferns.map((f) => ({ top: f.top, reach: f.reach })) });
  for (const t of plan.tufts) t.v = order[t.v].v; // the plan picked by size: back to the model index
  if (params?.get('flora') === 'lab') labPlan(plan, L, tufts, ferns);
  const tp = performance.now();

  // ---- instancing ---------------------------------------------------------------------------------------------
  // one InstancedMesh per model over the whole clod (integrate, Nov 24: square regions, ?floraregion=30,40, let the
  // frustum culling drop 15 to 20% of the triangles at play zoom but added 100 to 250 draw calls a pass; no faster
  // on this machine, so one region it stays. ?floraregion=big,small (metres, 0 = one region) to try again)
  const REG = params?.has('floraregion') ? params.get('floraregion').split(',').map(Number) : [0, 0];
  const big = new Batch('big', REG[0] || 0);
  const small = new Batch('small', REG[1] || 0);
  const ground = groundFor(ctx);
  const rot = (x, z, ry) => [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
  const out = { tufts: [], ferns: [], stalks: {}, hop: [], fairyRing: null, bramble: null };
  const tuftE = []; // the grass and ferns as movers: { recs, x, z, y, top, reach, k (parting), dir, wry }
  const SEASON = { spring: 0, summer: 1, autumn: 2, winter: 3 };

  // grass tufts
  for (const t of plan.tufts) {
    const md = tufts[t.v];
    const y = baseHeight(H, t.x, t.z, 0.45 * t.s) - 0.04;
    const item = { x: t.x, y, z: t.z, ry: t.ry, s: t.s, light: t.light, blend: t.blend };
    const recs = [big.add(md.geo, M.blade, item, { tag: 'grass' })];
    if (t.seeds) recs.push(big.add(md.seeds, M.seed, item, { tag: 'seeds' }));
    const col = world.addCollider({ x: t.x, z: t.z, r: 0.32 + 0.45 * TUFT_SPECS[t.v].spread * t.s, kind: 'grass' });
    ground.add({ x: t.x, z: t.z, rx: 0.9 * t.s, rz: 0.75 * t.s, strength: 0.4, lean: 0.25 });
    const e = { recs, col, x: t.x, z: t.z, y, top: t.top, reach: t.reach, k: 0, kShown: 0, side: 1, flat: 0, wa: (t.ry * 7.3) % TAU, kind: 'grass' };
    tuftE.push(e);
    out.tufts.push({ x: t.x, y, z: t.z, top: y + t.top, reach: t.reach });
  }
  // the rim's crown of very tall grass (polish 1): three models by height, each clump turned to arch out of the clod
  const crownM = [10.5, 12.5, 14.5].map((Lc, v) => {
    const t = crownTuft(5011 + v * 23, { L: Lc, w: 0.52 + v * 0.04, n: 10 + v });
    return { geo: t.geo.build(), top: t.top, reach: t.reach, seeds: seedStalks(5101 + v * 7, t.top * 0.92, 1).build() };
  });
  for (const c of plan.crown || []) {
    const v = c.H > 12.6 ? 2 : c.H > 10.6 ? 1 : 0;
    const md = crownM[v];
    const sc = c.H / md.top;
    const y = baseHeight(H, c.x, c.z, 0.5) - 0.05;
    const item = { x: c.x, y, z: c.z, ry: c.ry, s: sc, light: c.light, blend: c.blend };
    const recs = [big.add(md.geo, M.blade, item, { tag: 'grass' })];
    if (c.blend) recs.push(big.add(md.seeds, M.seed, item, { tag: 'seeds' }));
    const col = world.addCollider({ x: c.x, z: c.z, r: 0.6, kind: 'grass' });
    ground.add({ x: c.x, z: c.z, rx: 1.0, rz: 0.85, strength: 0.4, lean: 0.25 });
    tuftE.push({ recs, col, x: c.x, z: c.z, y, top: c.H, reach: md.reach * sc, k: 0, kShown: 0, side: 1, flat: 0, wa: (c.ry * 7.3) % TAU, kind: 'grass' });
    out.tufts.push({ x: c.x, y, z: c.z, top: y + c.H, reach: md.reach * sc });
  }
  // ferns
  for (const f of plan.ferns) {
    const md = ferns[f.v];
    const y = baseHeight(H, f.x, f.z, 0.6 * f.s) - 0.05;
    const item = { x: f.x, y, z: f.z, ry: f.ry, s: f.s, light: f.light };
    const recs = [big.add(md.frond, M.fern, item, { tag: 'fern' }), big.add(md.rachis, M.rachis, item, { tag: 'fern' }), big.add(md.fiddle, M.fiddle, item, { tag: 'fiddle' })];
    const col = world.addCollider({ x: f.x, z: f.z, r: 0.75 * f.s, kind: 'fern' });
    ground.add({ x: f.x, z: f.z, rx: 2.2 * f.s, rz: 1.9 * f.s, strength: 0.35, lean: 0.3 });
    tuftE.push({ recs, col, x: f.x, z: f.z, y, top: f.top, reach: f.reach, k: 0, kShown: 0, side: 1, flat: 0, wa: (f.ry * 5.1) % TAU, kind: 'fern', flatK: 0.7 });
    out.ferns.push({ x: f.x, y, z: f.z, top: y + f.top, reach: f.reach });
  }
  // the web's and the laundry's grass stems
  for (const st of plan.stalks) {
    const md = st.id.startsWith('web') ? stalkGeo.web : stalkGeo.laundry;
    const sm = st.id.startsWith('web') ? stalkModels.web : stalkModels.laundry;
    const y = baseHeight(H, st.x, st.z, 0.3) - 0.05;
    const item = { x: st.x, y, z: st.z, ry: 0, s: 1 };
    big.add(md.geo, M.stalk, item, { tag: 'stalk' });
    big.add(md.blades, M.stalkBlade, item, { tag: 'stalk' });
    world.addCollider({ x: st.x, z: st.z, r: st.r + 0.15, kind: 'stalk' });
    out.stalks[st.id] = { x: st.x, y, z: st.z, top: y + sm.top, tip: [st.x + sm.tip[0], y + sm.tip[1], st.z + sm.tip[2]], r: st.r };
  }
  // clover
  const nodders = [];
  const perchCand = [];
  for (const c of plan.clover) {
    const md = clovers[c.v % clovers.length];
    const y = H(c.x, c.z) - 0.06;
    const item = { x: c.x, y, z: c.z, ry: c.ry, s: c.s, light: c.light };
    const recs = [small.add(md.leaf, M.clover, item, { tag: 'clover' })];
    if (md.flower) recs.push(small.add(md.flower, M.cloverFlower, item, { tag: 'cloverFlower' }));
    const e = { recs, x: c.x, z: c.z, heads: [], kind: 'clover' };
    for (const tp2 of md.tops) {
      const [dx, dz] = rot(tp2.x * c.s, tp2.z * c.s, c.ry);
      perchCand.push({ x: c.x + dx, y: y + tp2.y * c.s, z: c.z + dz, r: tp2.r * c.s * 0.8, kind: 'clover', e, when: 'clover' });
    }
    if (md.head) {
      const [dx, dz] = rot(md.head.x * c.s, md.head.z * c.s, c.ry);
      e.heads.push({ x: c.x + dx, y: y + md.head.y * c.s, z: c.z + dz, col: 'white' });
    }
    nodders.push(e);
  }
  // flowers (spring's extras are in the same meshes, shown only in spring)
  for (const f of plan.flowers) {
    const list = flowerModels[f.kind];
    const md = list[f.v % list.length];
    const geo = flowerGeo[f.kind][f.v % list.length];
    const y = H(f.x, f.z) - 0.06;
    const item = { x: f.x, y, z: f.z, ry: f.ry, s: f.s, light: f.light };
    const rec = small.add(geo, M[f.kind], item, { tag: f.spring ? 'flowersSpring' : 'flowers' });
    const [dx, dz] = rot(md.head.x * f.s, md.head.z * f.s, f.ry);
    const head = { x: f.x + dx, y: y + md.head.y * f.s, z: f.z + dz, col: f.kind === 'daisy' ? 'white' : 'gold' };
    const e = { recs: [rec], x: f.x, z: f.z, heads: [head], kind: f.kind };
    nodders.push(e);
    if (!f.spring) perchCand.push({ ...head, r: 0.45 * f.s, kind: f.kind, e, when: 'flowers' });
  }
  // the moss and the little things on it
  for (const m of plan.moss) small.add(mossGeo[m.v % mossGeo.length], M.moss, { x: m.x, y: H(m.x, m.z) - 0.02, z: m.z, ry: m.ry, s: m.s, light: m.light }, { tag: 'moss', castShadow: false });
  for (const m of plan.fine) {
    const list = fineGeo[m.kind];
    const mat = m.kind === 'lichen' ? M.lichen : M.fine;
    small.add(list[m.v % list.length], mat, { x: m.x, y: H(m.x, m.z) - 0.03, z: m.z, ry: m.ry, s: m.s, light: m.light }, { tag: m.kind === 'sprout' ? 'sprout' : 'fine', castShadow: false });
  }
  // fallen leaves (autumn's extra fall in the same meshes, shown in autumn), needles, petals
  for (const l of plan.leaves) small.add(leafGeo[l.v % leafGeo.length], l.v % 2 ? M.leaf2 : M.leaf, { x: l.x, y: H(l.x, l.z) - 0.02, z: l.z, ry: l.ry, s: l.s, light: l.light, blend: l.blend }, { tag: 'leaves', castShadow: false });
  for (const l of plan.autumnLeaves) small.add(leafGeo[l.v % leafGeo.length], l.v % 2 ? M.leaf2 : M.leaf, { x: l.x, y: H(l.x, l.z) - 0.02, z: l.z, ry: l.ry, s: l.s, light: l.light, blend: l.blend }, { tag: 'leavesAutumn', castShadow: false });
  for (const n of plan.needles) small.add(needleGeo[n.v % needleGeo.length], M.needle, { x: n.x, y: H(n.x, n.z) - 0.02, z: n.z, ry: n.ry, s: n.s, light: n.light }, { tag: 'needles', castShadow: false });
  for (const p of plan.petals) small.add(petalGeo[0], M.petal, { x: p.x, y: H(p.x, p.z) - 0.02, z: p.z, ry: p.ry, s: p.s, light: p.light }, { tag: 'petals', castShadow: false });
  // small mushrooms (autumn's extra clusters in the same meshes)
  for (const m of plan.mush) {
    const md = mushModels[m.v % mushModels.length];
    small.add(md.geo, md.mat, { x: m.x, y: H(m.x, m.z) - 0.04, z: m.z, ry: m.ry, s: m.s, light: m.light }, { tag: m.autumn ? 'mushAutumn' : 'mush' });
  }
  // caps the frog can hop onto (and the bee can land on): walkable surfaces, short colliders with a top
  for (const h of plan.hop) {
    const md = hopModels[h.v % hopModels.length];
    const y = baseHeight(H, h.x, h.z, 0.4) - 0.05;
    small.add(md.geo, M.hop, { x: h.x, y, z: h.z, ry: h.ry, s: h.s }, { tag: 'hop' });
    const top = y + md.cap.top * h.s, r = md.cap.r * h.s;
    const [dx, dz] = rot(md.cap.x * h.s, md.cap.z * h.s, h.ry);
    const cap = { x: h.x + dx, z: h.z + dz, y, top, r };
    out.hop.push(cap);
    world.addCollider({ x: cap.x, z: cap.z, r: Math.max(0.35, r * 0.45), top, kind: 'mushroom' });
    ground.add({ x: cap.x, z: cap.z, rx: r * 0.9, rz: r * 0.8, strength: 0.45 });
    perchCand.push({ x: cap.x, y: top, z: cap.z, r: r * 0.8, kind: 'mushroom', always: true });
  }
  if (out.hop.length) world.addSurface((x, z) => {
    for (const c of out.hop) {
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < c.r * c.r * 0.72) return c.top;
    }
    return null;
  }, 'fungus');
  // the fairy ring: pale caps that glow teal at night, and a soft teal light over the clearing
  {
    const fr = L.SITES.fairyRing;
    // (final round, Dec 7: plus the rims of tiny caps round the four warden graves, plan.fairyGraves)
    for (const f of [...plan.fairy, ...(plan.fairyGraves || [])]) {
      const md = fairyModels[f.v % fairyModels.length];
      small.add(md.geo, M.fairy, { x: f.x, y: H(f.x, f.z) - 0.04, z: f.z, ry: f.ry, s: f.s }, { tag: 'fairy' });
    }
    out.fairyRing = { x: fr.x, y: H(fr.x, fr.z), z: fr.z, r: fr.r };
    // (final round, cozy leftover 4) the light over the Moon Ring: no more neon teal, a dim cold moonlight that reaches
    // the graves (the same one light, wider and weaker)
    ctx.engine?.addLight?.({ pos: [fr.x, H(fr.x, fr.z) + 1.6, fr.z], radius: fr.r + 4.4, color: '#a4b8d4', intensity: 0.75, night: true, seed: 3.7 });
  }

  // the bramble (one of a kind) and its ripest berry
  const bc = L.SITES.bramble, bp = L.SITES.berries;
  const by = H(bc.x, bc.z);
  const berryGround = H(bp.x, bp.z);
  const berryY = Math.max(bp.y ?? 3.4, berryGround + 2.4);
  const bram = bramble(3301, { r: bc.r * 1.2, ripe: [bp.x - bc.x, berryY - by, bp.z - bc.z], avoid: (x, z) => F.distSight(bc.x + x, bc.z + z) < 0.6 });
  {
    const item = { x: bc.x, y: by - 0.1, z: bc.z, ry: 0, s: 1 };
    big.add(bram.cane.build(), M.cane, item, { tag: 'bramble' });
    big.add(bram.bits.build(), M.bits, item, { tag: 'berries' });
    big.add(bram.leaves.build(), M.bramLeaf, item, { tag: 'bramble' });
    big.add(bram.flowers.build(), M.bramFlower, item, { tag: 'bramFlowers' });
    for (const c of bram.colliders) world.addCollider({ x: bc.x + c.x, z: bc.z + c.z, r: c.r, kind: 'bramble' });
    ground.add({ x: bc.x, z: bc.z, rx: bc.r * 0.95, rz: bc.r * 0.85, strength: 0.5, solid: 0.4 });
    out.bramble = { x: bc.x, y: by, z: bc.z, r: bc.r };
  }

  big.build(scene);

  // ---- the skyline's giants (polish 1, the critic's M1) -------------------------------------------------------------
  // a big curled oak leaf lying over the rim's edge (its tip curling over the clouds), and the canopy tree's trunk
  // standing in the cloud sea beyond the clod, each shown while it stands behind or beside the clod from the camera
  const giants = placeGiants({ scene, world, L, F, H, M, rig });
  out.giants = giants.list;
  // ---- the gloom's dressing (Nov 30): cobwebs slung in the heart's corners, gossamer hanging from the grass -----------
  let gloom = null;
  try {
    gloom = buildGloom({ scene, L, F, H, tufts: out.tufts });
  } catch (e) {
    console.warn('[flora] cobwebs failed', e);
  }
  small.build(scene);
  // instances that only show in one season start hidden when it is not theirs (season() below keeps them right)
  const tagged = (tag) => [...big.items(tag), ...small.items(tag)];

  // ---- the ripest berry ----------------------------------------------------------------------------------------
  // (the bramble is drawn 0.1 m sunk; its lateral ends 0.62 m over the berry's point, the berry's stalk stub reaches
  // 0.57 m over its middle: so it hangs with its stub in the cane's end)
  const berry = makeBerry({ scene, world, H, M, x: bp.x, y: berryY - 0.05, z: bp.z, emit: (d) => world.emit?.('flora', d) });

  // ---- the clocks ---------------------------------------------------------------------------------------------
  const fx = new Particles({ capacity: 500, lit: 1, name: 'flora:fx' });
  fx.points.renderOrder = 2;
  scene.add(fx.points);
  const W = ctx.modules?.water;
  // the toad's clock stands where the water builder's pebble says (toadRock.clock), else on its top
  const tc = W?.toadRock?.clock;
  const perched = { toad: tc && Number.isFinite(tc.y) ? { x: tc.x, y: tc.y, z: tc.z } : W?.toadRock?.top ?? null };
  const clocks = buildClocks({ scene, world, L, H, M: { stem: M.clockStem, head: M.clockHead, seed: M.clockSeed }, sway: clockSway, fx, perched });

  // ---- the bee's perches: flower heads, clover tops and the caps, spread out (a sensible number) ----------------
  const perches = [];
  {
    const picked = [];
    const cand = perchCand.slice();
    for (const c of cand.filter((c) => c.always)) picked.push(c);
    const rest = cand.filter((c) => !c.always);
    // farthest-point picks, so they spread over the meadow, the hamlet and the rest
    while (picked.length < 46 && rest.length) {
      let bi = 0, bd = -1;
      for (let i = 0; i < rest.length; i++) {
        let d = Infinity;
        for (const p of picked) d = Math.min(d, Math.hypot(p.x - rest[i].x, p.z - rest[i].z));
        if (!picked.length) d = rest[i].kind === 'clover' ? 1 : 0;
        if (d > bd) { bd = d; bi = i; }
      }
      picked.push(rest.splice(bi, 1)[0]);
    }
    picked.forEach((c, i) => {
      const p = world.addPerch?.({ id: `flora:${c.kind}:${i}`, pos: new THREE.Vector3(c.x, c.y, c.z), r: c.r, kind: c.kind === 'clover' ? 'clover' : c.kind === 'mushroom' ? 'mushroom' : 'flower', when: c.when || null, source: 'flora' });
      if (p) perches.push(p);
    });
  }

  // ---- seasons, snow, zoom: what shows ---------------------------------------------------------------------------
  const meshesOf = (...tags) => [...big.byTag(...tags), ...small.byTag(...tags)];
  const vis = {
    seeds: meshesOf('seeds'),
    fine: meshesOf('fine'),
    sprout: meshesOf('sprout'),
    moss: meshesOf('moss'),
    clover: meshesOf('clover'),
    cloverFlower: meshesOf('cloverFlower'),
    flowers: meshesOf('flowers'),
    flowersSpring: meshesOf('flowersSpring'),
    leavesAutumn: meshesOf('leavesAutumn'),
    mushAutumn: meshesOf('mushAutumn'),
    fiddle: meshesOf('fiddle'),
    berries: meshesOf('berries'),
    bramFlowers: meshesOf('bramFlowers'),
    leaves: meshesOf('leaves'),
    needles: meshesOf('needles'),
    petals: meshesOf('petals'),
    mush: meshesOf('mush'),
  };
  const setVis = (list, v) => { for (const m of list) m.visible = v; };
  const W4 = [0, 0, 0, 0];
  const show = { spring: false, autumn: false, flowers: true, mush: true, clover: true };
  let lastKey = '';
  let winterShown = -1;

  function poseTuft(e) {
    // winter: flattened and leaning; parting: leaning aside out of the hero's way and lower
    const f = e.flat, k = e.k;
    const sy = (1 - (1 - (e.flatK ?? 0.52)) * f) * (1 - 0.6 * k);
    const lean = f * 0.32 + k * 1.0;
    const ax = Math.cos(k > 0.01 ? e.side : e.wa), az = Math.sin(k > 0.01 ? e.side : e.wa);
    // tilt the top towards (ax, az): about x by +az, about z by -ax
    for (const r of e.recs) big.setMatrix(r, 1, sy, 1, az * lean, -ax * lean);
    e.kShown = k;
  }

  function season() {
    for (let s = 0; s < 4; s++) W4[s] = env.seasonWeight(s);
    const snow = env.snowCover ?? 0;
    const ppu = U.uPPU.value;
    const [sp, su, au, wi] = W4;
    const key = [sp > 0.5, su + au > 0.5, au > 0.4, wi > 0.5, sp + su > 0.5, snow > 0.5, ppu >= 9, ppu >= 6, wi < 0.6 && snow < 0.6, au < 0.6 && wi < 0.5].join();
    // winter flattening (eased with the season)
    const wk = Math.round(clamp(wi * 1.2 - 0.1) * 10) / 10;
    if (wk !== winterShown) {
      winterShown = wk;
      for (const e of tuftE) {
        e.flat = wk;
        poseTuft(e);
      }
    }
    if (key === lastKey) return;
    lastKey = key;
    show.spring = sp > 0.5;
    show.autumn = au > 0.4 && snow < 0.5;
    show.flowers = au < 0.6 && wi < 0.5 && snow < 0.5;
    show.mush = wi < 0.5 && snow < 0.6;
    show.clover = wi < 0.6 && snow < 0.6;
    setVis(vis.seeds, su + au > 0.5 && snow < 0.5);
    setVis(vis.fine, ppu >= 9);
    setVis(vis.sprout, ppu >= 9 && sp + su > 0.5 && snow < 0.5);
    setVis(vis.moss, ppu >= 6);
    setVis(vis.clover, show.clover);
    setVis(vis.cloverFlower, sp + su > 0.5 && snow < 0.5);
    setVis(vis.flowers, show.flowers);
    setVis(vis.flowersSpring, show.spring && snow < 0.5);
    setVis(vis.fiddle, sp + su > 0.5);
    setVis(vis.berries, su + au > 0.5);
    setVis(vis.bramFlowers, sp > 0.4);
    setVis(vis.leaves, ppu >= 6);
    setVis(vis.leavesAutumn, show.autumn && ppu >= 6);
    setVis(vis.needles, ppu >= 6);
    setVis(vis.petals, sp > 0.5 && snow < 0.5);
    setVis(vis.mush, show.mush);
    setVis(vis.mushAutumn, show.autumn);
    // the bee's perches follow what shows
    for (const p of perches) {
      if (p.when === 'flowers') p.enabled = show.flowers;
      else if (p.when === 'clover') p.enabled = show.clover;
    }
  }
  season();

  // ---- the bee's buzz: flowers nearby nod and open; pollen shakes loose -----------------------------------------
  const nodGrid = new Map();
  const ng = (x, z) => `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
  for (const e of nodders) {
    const k = ng(e.x, e.z);
    if (!nodGrid.has(k)) nodGrid.set(k, []);
    nodGrid.get(k).push(e);
  }
  const nodding = new Set();
  const POLLEN = [[0.93, 0.78, 0.3], [0.85, 0.66, 0.22], [0.95, 0.88, 0.5]];
  const prng = new Rng(3911);
  function nod(x, z, r = 6.5, k = 1) {
    const gx = Math.floor(x / 6), gz = Math.floor(z / 6), gr = Math.ceil(r / 6);
    let n = 0;
    for (let j = gz - gr; j <= gz + gr; j++) for (let i = gx - gr; i <= gx + gr; i++) {
      const list = nodGrid.get(`${i},${j}`);
      if (!list) continue;
      for (const e of list) {
        if (e.recs[0].cleared || !e.recs[0]._mesh?.visible) continue;
        const d = Math.hypot(e.x - x, e.z - z);
        if (d > r) continue;
        const dl = d || 1;
        e.nt = -prng.float(0, 0.25) - (d / r) * 0.3; // the wave spreads out from the bee
        e.amp = (0.16 + 0.2 * (1 - d / r)) * k;
        e.dx = (e.x - x) / dl;
        e.dz = (e.z - z) / dl;
        if (d < 0.01) { e.dx = 1; e.dz = 0; }
        e.pollen = true;
        nodding.add(e);
        n++;
      }
    }
    return n;
  }
  const bloomAt = (x, z, r = 9) => nod(x, z, r, 1.3);
  world.on?.((type, data) => {
    if (type === 'buzz' && data && Number.isFinite(data.x)) nod(data.x, data.z, data.r ?? 6.5, data.k ?? 1);
  });
  function updateNods(dt) {
    for (const e of nodding) {
      e.nt += dt;
      const t = Math.max(0, e.nt);
      if (e.nt > 0 && e.pollen) {
        e.pollen = false;
        for (const h of e.heads) {
          if (!fx) break;
          for (let i = 0; i < 4; i++) fx.emit({ x: h.x + prng.float(-0.3, 0.3), y: h.y + prng.float(0, 0.2), z: h.z + prng.float(-0.3, 0.3), vx: prng.float(-0.4, 0.4) + e.dx * 0.4, vy: prng.float(0.2, 0.7), vz: prng.float(-0.4, 0.4) + e.dz * 0.4, life: prng.float(0.8, 1.6), size: 1, color: POLLEN[i % 3], gravity: 0.15, drag: 1.2, glow: 0.15 });
        }
      }
      const ang = e.amp * Math.sin(t * 6.2) * Math.exp(-t * 1.5);
      const open = 1 + 0.13 * (1 - Math.exp(-t * 5)) * Math.exp(-t * 0.8);
      if (t > 3.6) {
        for (const r of e.recs) small.setMatrix(r);
        nodding.delete(e);
        e.pkShown = -1; // a parted flower leans aside again
        continue;
      }
      for (const r of e.recs) small.setMatrix(r, open, open, open, e.dz * ang, -e.dx * ang);
    }
  }

  // ---- parting: the grass and ferns between the camera and the played hero lean aside ---------------------------
  const tuftGrid = new Map();
  for (const e of tuftE) {
    const k = ng(e.x, e.z);
    if (!tuftGrid.has(k)) tuftGrid.set(k, []);
    tuftGrid.get(k).push(e);
  }
  const parting = new Set();
  const partingFl = new Set();
  function poseFlower(e) {
    e.pkShown = e.pk;
    if (nodding.has(e)) return; // the buzz's nod owns it for now
    const k = e.pk, lean = k * 0.95;
    const ax = Math.cos(e.pside ?? 0), az = Math.sin(e.pside ?? 0);
    for (const r of e.recs) small.setMatrix(r, 1, 1 - 0.3 * k, 1, az * lean, -ax * lean);
  }
  const heroPos = () => {
    const ctl = ctx.controls || ctx.modules?.characters?.controls || null;
    if (ctl?.mode === 'camera') return null; // the free camera: nobody to keep in sight
    const pl = ctl?.player || ctx.modules?.characters?.player || null;
    const p = pl?.pos || pl?.position || null;
    return p && Number.isFinite(p.x) ? p : null;
  };
  function updateParting(dt) {
    const hp = heroPos();
    const az = ((rig?.azimuth ?? 45) * Math.PI) / 180;
    const fx_ = -Math.sin(az), fz_ = -Math.cos(az), rx = Math.cos(az), rz = -Math.sin(az);
    if (hp) {
      // the tufts on the camera's side of the hero, up to 17 m towards the camera
      const reachS = 17;
      const cx = hp.x - fx_ * reachS * 0.5, cz = hp.z - fz_ * reachS * 0.5;
      const gx = Math.floor(cx / 6), gz = Math.floor(cz / 6);
      for (let j = gz - 2; j <= gz + 2; j++) for (let i = gx - 2; i <= gx + 2; i++) {
        const list = tuftGrid.get(`${i},${j}`);
        if (!list) continue;
        for (const e of list) {
          const dx = e.x - hp.x, dz = e.z - hp.z;
          const d = -(dx * fx_ + dz * fz_); // metres in front of the hero, towards the camera
          const lat = dx * rx + dz * rz;
          let goal = 0;
          if (d > -0.6 && d < 1.8 * (e.top + 0.5) && Math.abs(lat) < e.reach * 0.55 + 0.7) {
            const los = 1.1 + (hp.y - e.y) + Math.max(0, d) / 1.732; // the sightline's height over the tuft's foot
            if (e.top > los) goal = clamp((e.top - los) / Math.max(1, e.top) * 1.6 + 0.25);
          }
          if (goal > 0) {
            // lean away from the hero's screen column and down towards the camera (pressed aside as she passes)
            if (!e.goal) {
              const sg = Math.sign(lat || 1);
              e.side = Math.atan2(-fz_ * 0.75 + rz * sg * 0.65, -fx_ * 0.75 + rx * sg * 0.65);
            }
            e.goal = goal;
            parting.add(e);
          } else e.goal = 0;
        }
      }
      // (integrate) the clover and the flowers just in front of a hero on the ground lean aside and dip too: at 1.5
      // to 2.4 m they stood taller than the frog and the mouse and hid them from the play camera in the meadow
      // (their heads lean towards the camera: what hides the hero is the head, up to 5 m in front of the hero)
      const fx0 = Math.floor((hp.x - fx_ * 2.5) / 6), fz0 = Math.floor((hp.z - fz_ * 2.5) / 6);
      for (let j = fz0 - 1; j <= fz0 + 1; j++) for (let i = fx0 - 1; i <= fx0 + 1; i++) {
        const list = nodGrid.get(`${i},${j}`);
        if (!list) continue;
        for (const e of list) {
          const hd = e.heads[0];
          const foot = e.recs[0].y ?? 0;
          const px = hd ? hd.x : e.x, pz = hd ? hd.z : e.z;
          const top = (hd ? hd.y : foot + 2.0) + 0.45;
          const dx = px - hp.x, dz = pz - hp.z;
          const d = -(dx * fx_ + dz * fz_);
          const lat = dx * rx + dz * rz;
          const los = hp.y + 0.6 + Math.max(0, d) / 1.732; // the sightline's height over the hero's middle
          let goal = 0;
          if (d > -0.9 && top > los && Math.abs(lat) < 1.7 && hp.y - foot < 1.3) {
            goal = clamp((top - los) / 0.8 + 0.3) * clamp(1.25 - Math.abs(lat) / 1.7);
          }
          if (goal > 0) {
            if (!e.pgoal) {
              const sg = Math.sign(lat || 1);
              e.pside = Math.atan2(-fz_ * 0.55 + rz * sg * 0.8, -fx_ * 0.55 + rx * sg * 0.8);
            }
            e.pgoal = goal;
            partingFl.add(e);
          } else e.pgoal = 0;
        }
      }
    }
    for (const e of partingFl) {
      if (!hp) e.pgoal = 0;
      e.pk = (e.pk || 0) + ((e.pgoal || 0) - (e.pk || 0)) * Math.min(1, dt * 6);
      if (Math.abs(e.pk - (e.pkShown ?? 0)) > 0.008) poseFlower(e);
      if (!e.pgoal && e.pk < 0.01) {
        e.pk = 0;
        poseFlower(e);
        partingFl.delete(e);
      }
      e.pgoal = 0;
    }
    for (const e of parting) {
      if (!hp) e.goal = 0;
      e.k += ((e.goal || 0) - e.k) * Math.min(1, dt * 5);
      if (Math.abs(e.k - e.kShown) > 0.008) poseTuft(e);
      if (!e.goal && e.k < 0.01) {
        e.k = 0;
        poseTuft(e);
        parting.delete(e);
      }
      e.goal = 0; // recomputed each frame for the tufts in range
    }
  }

  // ---- the hero window (polish 1): the engine's ordered-dither hole through the grass, ferns, bramble and clover
  // round the played hero (U.uHeroWin; materials made with heroWindow). Off in the free camera; eased in and out
  const hwin = { k: 0 };
  function updateHeroWindow(dt) {
    const hp = heroPos();
    const goal = hp && !api.heroWindowOff ? 1 : 0;
    hwin.k += (goal - hwin.k) * Math.min(1, dt * 6);
    const Wn = U.uHeroWin.value;
    // (the gloom, Nov 30) the hero lift: the played hero a touch lighter with a rim of light on her silhouette, so she
    // reads in the deep shade (engine/material.js uHeroLift; flora.heroLiftOff or sky.off.gloom turn it off)
    const Hl = U.uHeroLift.value;
    const gloomOn = !(ctx.modules?.sky?.off?.gloom);
    if (hp && gloomOn && !api.heroLiftOff) {
      const pl = (ctx.controls || ctx.modules?.characters?.controls || null)?.player;
      Hl.set(hp.x, hp.y, hp.z, clamp((pl?.size?.radius ?? 0.3) + 0.45, 0.6, 1.2));
      U.uHeroLiftK.value.z = Math.max(1.2, (pl?.size?.height ?? 1.4) + 0.45);
    } else Hl.w = 0;
    if (hwin.k < 0.01 && !hp) {
      Wn.w = 0;
      return;
    }
    if (hp) {
      const ctl = ctx.controls || ctx.modules?.characters?.controls || null;
      const pl = ctl?.player;
      const mid = Math.max(0.5, (pl?.size?.focus ?? pl?.size?.h ?? 1.3) * 0.6);
      Wn.x = hp.x; Wn.y = hp.y + mid; Wn.z = hp.z;
    }
    // about 2 m round her at play zoom, wider as the view widens (she is smaller on screen)
    const ppu = rig?.ppu ?? 20;
    Wn.w = clamp(54 / ppu, 2.0, 3.8);
    U.uHeroWinK.value.set(0.9, clamp(30 / ppu, 0.9, 2.2), 1.65, hwin.k);
  }

  // ---- clearGround -----------------------------------------------------------------------------------------------
  const GROUND_TAGS = ['grass', 'seeds', 'moss', 'fine', 'sprout', 'clover', 'cloverFlower', 'flowers', 'flowersSpring', 'leaves', 'leavesAutumn', 'needles', 'petals', 'mush', 'mushAutumn', 'fern', 'fiddle', 'stalk'];
  const tuftOf = new Map();
  for (const e of tuftE) for (const r of e.recs) tuftOf.set(r, e);
  function clearGround(test) {
    let n = 0;
    for (const b of [big, small]) {
      for (const tag of GROUND_TAGS) {
        for (const r of b.items(tag)) {
          if (r.cleared || !test(r.x, r.z)) continue;
          r.cleared = true;
          r.hidden = true;
          b.setMatrix(r, 0, 0, 0);
          const e = tuftOf.get(r);
          if (e) {
            e.cleared = true;
            if (e.col) e.col.enabled = false;
            tuftE.splice(tuftE.indexOf(e), 1);
            parting.delete(e);
          }
          n++;
        }
      }
    }
    for (const p of perches) if (p.when && test(p.pos.x, p.pos.z)) { p.enabled = false; p.when = 'cleared'; }
    return n;
  }

  // ---- per frame ---------------------------------------------------------------------------------------------------
  const windMats = [M.blade, M.seed, M.fern, M.rachis, M.fiddle];
  const windBase = new Map([...windMats, M.clover, M.cloverFlower, M.daisy, M.buttercup, M.dandelion, M.clockStem, M.clockHead].map((m) => [m, m.uniforms.uWindAmt?.value ?? 0]));
  const timing = { ms: 0, n: 0 };
  let seasonT = 0;
  function update(dt) {
    const tA = performance.now();
    dt = Math.min(dt, 0.1);
    seasonT -= dt;
    if (seasonT <= 0) {
      seasonT = 0.25;
      season();
    }
    // the sway: the shared wind's gusts and storms on top of the engine's wind (U.uWind); the grass bends most
    const w = world.wind || ctx.modules?.sky?.wind || null;
    const gk = 1 + 0.55 * (w?.gust ?? 0) + 0.35 * (w?.storm ?? 0);
    for (const [m, base] of windBase) if (m.uniforms.uWindAmt) m.uniforms.uWindAmt.value = base * (windMats.includes(m) ? gk : 1 + 0.3 * (w?.gust ?? 0));
    if (nodding.size) updateNods(dt);
    updateParting(dt);
    updateHeroWindow(dt);
    // (the gloom) the fairy ring's fox fire keeps a soft glow by day under the canopy (the windows' and lanterns' day
    // lamps light it too), full only at night
    if (M.fairy?.uniforms?.uEmissiveNight) M.fairy.uniforms.uEmissiveNight.value = FAIRY_NIGHT * (0.45 + 0.55 * U.uNight.value);
    giants.update();
    clocks.update(dt);
    berry.update(dt);
    fx.update(dt);
    timing.ms += performance.now() - tA;
    timing.n++;
  }

  const stats = () => {
    let tris = 0, inst = 0, draws = 0;
    const meshes = [...big.meshes, ...small.meshes, ...clocks.meshes, berry.mesh];
    for (const m of meshes) {
      const n = m.geometry.index ? m.geometry.index.count / 3 : m.geometry.attributes.position.count / 3;
      const c = m.isInstancedMesh ? m.count : 1;
      tris += n * c;
      inst += c;
      if (m.visible && c > 0) draws++;
    }
    return {
      tufts: plan.tufts.length, ferns: plan.ferns.length, clover: plan.clover.length, flowers: plan.flowers.length, moss: plan.moss.length, fine: plan.fine.length,
      leaves: plan.leaves.length + plan.autumnLeaves.length, needles: plan.needles.length, mush: plan.mush.length, hop: plan.hop.length, fairy: plan.fairy.length, perches: perches.length,
      instances: inst, meshes: meshes.length, drawCalls: draws + 1, tris: Math.round(tris), tuftTris: tufts.map((t) => t.tris), fernTris: ferns.map((f) => f.tris),
      updateMs: +(timing.ms / Math.max(1, timing.n)).toFixed(3),
    };
  };
  const st0 = stats();
  console.info(`[flora] ${st0.tufts} tufts, ${st0.ferns} ferns, ${st0.clover} clover, ${st0.flowers} flowers, ${st0.moss + st0.fine} moss bits, ${st0.leaves} leaves, ${st0.mush} mushroom clusters, ${st0.perches} perches; ${st0.instances} instances, ${st0.meshes} meshes, ${Math.round(st0.tris / 1000)}k tris; models ${Math.round(tm1 - tm0)} ms, fields ${Math.round(tf - tm1)} ms, plan ${Math.round(tp - tf)} ms, total ${Math.round(performance.now() - t0)} ms`);

  const api = {
    clocks: clocks.clocks,
    blow: clocks.blow,
    setBlown: clocks.setBlown,
    isBlown: clocks.isBlown,
    reset: clocks.reset,
    seedBurst: clocks.seedBurst,
    berry: berry.api,
    stalks: out.stalks,
    fairyRing: out.fairyRing,
    hop: out.hop,
    perches,
    tufts: out.tufts,
    ferns: out.ferns,
    bramble: out.bramble,
    /** (polish 1) the skyline's giants: [{ kind: 'leaf' | 'trunk', x, y, z, ... }] */
    giants: out.giants,
    /** (polish 1) true turns the hero window off (the engine's dithered hole round the played hero) */
    heroWindowOff: false,
    /** (the gloom) true turns the hero lift off (the played hero a touch lighter, rimmed, in the deep shade) */
    heroLiftOff: false,
    /** (the gloom) the cobwebs: { webs: [{ x, y, z, r }], strands, mesh, stats() } */
    gloom,
    nod,
    bloomAt,
    clearGround,
    stats,
    update,
    plan,
    M,
  };
  if (typeof window !== 'undefined') window.__tinyFlora = { ...api, F, big, small, tuftE, partingFl, nodders, clockList: clocks.list, materials: M };
  return api;
}

/**
 * The look-development row (?flora=lab): the plan is cleared over the open moss south of the hamlet (x -2 to 36,
 * z 24 to 41) and one of every small model stands there in rows: clover, daisies, buttercups, dandelions; the
 * mushroom clusters; leaves, needles, petals and the hop caps; moss, star moss, seedlings, lichen and seeds.
 */
function labPlan(plan, L, tufts, ferns) {
  const inLab = (o) => o.x > -4 && o.x < 38 && o.z > 22 && o.z < 43;
  for (const k of Object.keys(plan)) if (Array.isArray(plan[k])) plan[k] = plan[k].filter((o) => !inLab(o));
  const P = (x, z, o = {}) => ({ x, z, ry: Math.PI * 0.25, s: 1, v: 0, light: 0, ...o });
  [0, 1, 2, 3].forEach((v) => plan.clover.push(P(0 + v * 3, 27, { v })));
  [0, 1, 2].forEach((v) => plan.flowers.push(P(12 + v * 2.6, 27, { kind: 'daisy', v, spring: false })));
  [0, 1].forEach((v) => plan.flowers.push(P(20 + v * 2.6, 27, { kind: 'buttercup', v, spring: false })));
  [0, 1].forEach((v) => plan.flowers.push(P(26 + v * 3, 27, { kind: 'dandelion', v, spring: false })));
  for (let v = 0; v < 8; v++) plan.mush.push(P(0 + v * 3.6, 31.5, { v, autumn: false }));
  [0, 1, 2, 3].forEach((v) => plan.leaves.push(P(0 + v * 3.4, 35, { v, blend: v % 2 })));
  [0, 1].forEach((v) => plan.needles.push(P(15 + v * 3.4, 35, { v })));
  plan.petals.push(P(22, 35));
  [0, 1, 2].forEach((v) => plan.hop.push(P(26 + v * 3.6, 35, { v })));
  [0, 1, 2, 3].forEach((v) => plan.moss.push(P(0 + v * 2.8, 39, { v })));
  [0, 1].forEach((v) => plan.fine.push(P(12 + v * 2.4, 39, { kind: 'star', v })));
  [0, 1].forEach((v) => plan.fine.push(P(17 + v * 2.4, 39, { kind: 'sprout', v })));
  [0, 1].forEach((v) => plan.fine.push(P(22 + v * 2.4, 39, { kind: 'lichen', v })));
  plan.fine.push(P(27, 39, { kind: 'crumbs' }));
}

// ---- the ripest blackberry -----------------------------------------------------------------------------------------

/**
 * The berry that hangs at L.SITES.berries: the frog's tongue (or the bee's buzz) knocks it down; it falls, bounces
 * and rolls to rest; then it can be carried (carry(holder): it rides over the holder's head) and put down, or eaten.
 */
function makeBerry({ scene, world, H, M, x, y, z, emit }) {
  const R = 0.42;
  const geo = ripeBerry(3401, R).build();
  const mesh = new THREE.Mesh(geo, M.berry);
  mesh.name = 'flora:berry';
  mesh.layers.enable(LAYER_SHADOW);
  scene.add(mesh);
  const home = new THREE.Vector3(x, y, z);
  const pos = new THREE.Vector3().copy(home);
  const vel = new THREE.Vector3();
  let state = 'hanging';
  let holder = null;
  let rest = 0;
  const spin = new THREE.Euler();
  const place = () => {
    mesh.position.copy(pos);
    mesh.rotation.copy(spin);
    mesh.updateMatrix();
  };
  place();
  const api = {
    pos,
    r: R,
    autoPickup: true,
    get state() { return state; },
    /** knock it down: it drops to the ground */
    pluck() {
      if (state !== 'hanging') return false;
      state = 'falling';
      vel.set(0.3, -0.5, -0.4);
      tongue.enabled = false;
      buzz.enabled = false;
      emit?.({ what: 'berry', state, x: pos.x, y: pos.y, z: pos.z, source: 'flora' });
      return true;
    },
    /** carry it: holder has pos (a Vector3); it rides over the holder's head (height: holder.height ?? 1.3) */
    carry(h) {
      if (state === 'eaten' || state === 'hanging' || !h) return false;
      holder = h;
      state = 'carried';
      pick.enabled = false;
      emit?.({ what: 'berry', state, holder: h.kind ?? null, source: 'flora' });
      return true;
    },
    /** put it down (where it is now) */
    drop() {
      if (state !== 'carried') return false;
      holder = null;
      state = 'falling';
      vel.set(0, 0.5, 0);
      emit?.({ what: 'berry', state, source: 'flora' });
      return true;
    },
    /** eaten (the snail): gone until reset() */
    eat() {
      state = 'eaten';
      holder = null;
      mesh.visible = false;
      pick.enabled = false;
      emit?.({ what: 'berry', state, source: 'flora' });
    },
    /** back on the bramble */
    reset() {
      state = 'hanging';
      holder = null;
      pos.copy(home);
      vel.set(0, 0, 0);
      spin.set(0, 0, 0);
      mesh.visible = true;
      tongue.enabled = true;
      buzz.enabled = true;
      pick.enabled = false;
      place();
    },
  };
  const tongue = world.addTongueTarget?.({ id: 'flora:berry', pos, r: R + 0.25, kind: 'berry', onGrab: () => api.pluck() }) || {};
  const buzz = world.addBuzzTarget?.({ id: 'flora:berry', pos, r: 3.2, kind: 'berry', onBuzz: () => api.pluck() }) || {};
  const pick = world.addInteractable?.({ id: 'flora:berry', pos, r: 0.9, label: 'Pick up', icon: 'hand', enabled: false, onInteract: (actor) => api.carry(actor?.pos ? actor : world.actor || actor) }) || {};
  // (the interactable keeps its own Vector3; follow it with the berry each frame)
  const update = (dt) => {
    if (state === 'falling') {
      vel.y -= 14 * dt;
      pos.addScaledVector(vel, dt);
      const g = H(pos.x, pos.z) + R * 0.92;
      spin.x += vel.z * dt * 2.2;
      spin.z -= vel.x * dt * 2.2;
      if (pos.y < g) {
        pos.y = g;
        if (Math.abs(vel.y) > 1.2) {
          vel.y = -vel.y * 0.32;
          vel.x *= 0.6;
          vel.z *= 0.6;
          emit?.({ what: 'berry', state: 'bounce', x: pos.x, y: pos.y, z: pos.z, source: 'flora' });
        } else {
          vel.set(0, 0, 0);
          state = 'ground';
          rest = 0;
          pick.enabled = api.autoPickup;
          emit?.({ what: 'berry', state, x: pos.x, y: pos.y, z: pos.z, source: 'flora' });
        }
      }
      place();
    } else if (state === 'carried' && holder) {
      const hp = holder.pos || holder.position || holder;
      pos.set(hp.x, hp.y + (holder.height ?? 1.3) + R * 0.85, hp.z);
      spin.y += dt * 0.6;
      place();
    } else if (state === 'hanging') {
      // a slow sway on its stalk
      rest += dt;
      mesh.position.set(home.x + Math.sin(rest * 0.9) * 0.04, home.y, home.z + Math.cos(rest * 0.7) * 0.03);
      mesh.updateMatrix();
    }
    if (pick.pos && pick.pos !== pos) pick.pos.copy(pos);
  };
  return { api, mesh, update };
}

// ---- look-dev only: a plain moss ground when the terrain module is not there (?floraground=1) -------------------------
function debugGround(scene, L) {
  const B = L.BOUNDS;
  const n = 120;
  const geo = new THREE.PlaneGeometry(B.x1 - B.x0, B.z1 - B.z0, n, n);
  geo.rotateX(-Math.PI / 2);
  geo.translate((B.x0 + B.x1) / 2, 0, (B.z0 + B.z1) / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, L.edgeDist(x, z) < -1 ? -6 : L.height(x, z));
  }
  geo.computeVertexNormals();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) col[i * 3] = 0.42;
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = makeVaryingMaterial({ ramp: 'tflora.moss', grain: 0.5, mottle: 0.4, outline: 0, sunK: 0.5, skyK: 0.3 });
  const m = new THREE.Mesh(geo, mat);
  m.name = 'flora:debugGround';
  scene.add(m);
}
