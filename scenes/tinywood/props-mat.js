import * as THREE from 'three';
import { makeMaterial, makeVaryingMaterial } from '../../engine/material.js';
import { defineRamp } from '../../engine/palette.js';
import { Builder, merge, instances } from '../../engine/geo.js';

// Props (Tiny Wood): colour ramps, materials and the merging helpers the props-*.js builders share. Ramps are named
// `tprops.*`. Most materials come in pairs (two ramps with the same light rules in one varying material, the vertex
// colour's blend picks one per vertex), so the merged regions stay at a handful of draw calls each. Every ramp runs
// dark and cool to light and warm, no near-black and no pure white (the engine's core ramps run about lum 0.11 to 0.87).

let defined = false;
export function defineRamps() {
  if (defined) return;
  defined = true;
  // ---- wood: twig bark (a warm grey-brown with lenticels), a paler grey twig, the pale inner wood, lichen ----
  defineRamp('tprops.bark', ['#211e1b', '#2d2925', '#3c3630', '#4d453c', '#5f5649', '#716756', '#847a67']);
  // (polish 2) the twig bridge's own bark: a warm mid brown (it read as a pale grey stub over the dark rift)
  defineRamp('tprops.barkBrown', ['#1f150e', '#2c1e14', '#3b291b', '#4c3623', '#5e442c', '#715336', '#856341']);
  defineRamp('tprops.barkGrey', ['#26241f', '#34312b', '#454038', '#575146', '#6a6355', '#7e7665', '#918a77']);
  defineRamp('tprops.wood', ['#4a3624', '#614731', '#7a5c40', '#937351', '#ab8b63', '#c0a279', '#cfb58f']);
  defineRamp('tprops.lichen', ['#33392b', '#434b38', '#566047', '#6a7457', '#7f8868', '#949c7b', '#a7ae8e']);
  // moss on the tops of fallen twigs (the crypt's cover option): close to the moss ground, a touch yellower
  defineRamp('tprops.moss', ['#1b2a16', '#24381b', '#2f4820', '#3c5a26', '#4b6c2d', '#5c7f36', '#6f9241']);
  // ---- the pine cone: warm brown scales with weathered grey-buff tips (the umbo), resin ----
  defineRamp('tprops.cone', ['#1f130c', '#2e1c11', '#412817', '#55341d', '#6a4325', '#80542f', '#94663b', '#a6784a']);
  defineRamp('tprops.coneTip', ['#2b231d', '#3c3128', '#514335', '#665543', '#7b6853', '#8f7b64', '#a08d75']);
  defineRamp('tprops.resin', ['#3a240c', '#5a3812', '#7d5219', '#a06e24', '#bf8b34', '#d6a74e']);
  // ---- grass stalks (the web's and the laundry line's): a muted green culm drying to straw ----
  defineRamp('tprops.stalk', ['#18261a', '#20321f', '#2a4125', '#35512b', '#426233', '#51743c', '#618646']);
  defineRamp('tprops.straw', ['#352d18', '#4a3f22', '#61542e', '#796a3b', '#90804a', '#a5955b', '#b7a96e']);
  // ---- metal and water: the thimble (an old brass one), the water in it ----
  defineRamp('tprops.brass', ['#261a0f', '#3b2915', '#56391b', '#735022', '#90682c', '#ab8139', '#c29b4d', '#d3b46a']);
  defineRamp('tprops.pewter', ['#22232a', '#2f3038', '#3e3f47', '#4e4f57', '#5f6068', '#71727a', '#85868c']);
  defineRamp('tprops.water', ['#17282e', '#1e343a', '#264248', '#305158', '#3c6168', '#4b7379', '#5e868a']);
  // ---- leaves: a fresh green leaf (the awnings), a dry brown leaf (the bridge's, the litter) ----
  defineRamp('tprops.leaf', ['#16241a', '#1d321f', '#264226', '#30532e', '#3c6537', '#4a7841', '#5a8a4c']);
  defineRamp('tprops.leafDry', ['#2a1810', '#3e2415', '#55331b', '#6d4422', '#86572c', '#9c6a37', '#ad7d47']);
  // ---- acorns, cups, seeds, berries, a nutshell, a beech husk ----
  defineRamp('tprops.acorn', ['#272010', '#3a2e16', '#4f3f1d', '#665226', '#7c6431', '#91773e', '#a38a50']);
  defineRamp('tprops.cup', ['#261f17', '#362c20', '#483b2b', '#5b4c37', '#6f5f45', '#837354', '#958666']);
  defineRamp('tprops.seed', ['#352a1c', '#4c3d28', '#645236', '#7c6745', '#937d56', '#a99369', '#baa77d']);
  defineRamp('tprops.seedDark', ['#1c1916', '#28231e', '#363028', '#463e33', '#574d40', '#695e4f']);
  defineRamp('tprops.berry', ['#280e18', '#3d1324', '#561a31', '#712440', '#8b3150', '#a14460']);
  defineRamp('tprops.berryBlue', ['#14172a', '#1c213a', '#262d4c', '#323b5e', '#424c70', '#566182']);
  defineRamp('tprops.walnut', ['#2b1d13', '#3f2c1c', '#564027', '#6e5434', '#856843', '#9a7c54', '#ab8f66']);
  // ---- cloth: burlap sacks, petal cloth for the laundry (pink, cream, buttercup, lilac), the bread ----
  defineRamp('tprops.sack', ['#352a1d', '#4a3c29', '#625036', '#7a6545', '#917a56', '#a58f69', '#b6a27c']);
  defineRamp('tprops.petalPink', ['#4d1c2e', '#6a263f', '#893453', '#a74567', '#bd5a7c', '#cc7090', '#d585a0']);
  defineRamp('tprops.petalCream', ['#4f4c4c', '#686462', '#83807a', '#9d9991', '#b3aea3', '#c4bfb2', '#d0ccbf']);
  defineRamp('tprops.petalYellow', ['#4a360c', '#674c12', '#876619', '#a68022', '#bd982e', '#cdac3f', '#d6bb55']);
  defineRamp('tprops.petalLilac', ['#2c2546', '#3d335f', '#504478', '#65578f', '#7b6ca4', '#9183b5', '#a49ac3']);
  defineRamp('tprops.crust', ['#381d0d', '#552d12', '#77441a', '#985d25', '#b47634', '#c88f48', '#d6a35e']);
  defineRamp('tprops.crumb', ['#6b5a44', '#83704f', '#9c8763', '#b19c77', '#c2af8b', '#cfbe9d']);
  // ---- small finds: an old empty snail shell (chalky cream with faded brown bands), grey and brown feathers ----
  defineRamp('tprops.shell', ['#3a332e', '#504740', '#685d53', '#817467', '#998b7b', '#ada08e', '#bdb29f']);
  defineRamp('tprops.shellBand', ['#2b1e17', '#3d2a1f', '#523829', '#684733', '#7d583f', '#906a4e']);
  defineRamp('tprops.feather', ['#28292e', '#36373d', '#47474d', '#5a595f', '#6d6b70', '#817e82', '#939093']);
  defineRamp('tprops.featherBrown', ['#2a2018', '#3b2d21', '#4f3d2c', '#644e38', '#796146', '#8d7457', '#9e8668']);
  // ---- glow-worm lanterns: a green-gold glass bead (dim by day; the emissive lights it at night) ----
  defineRamp('tprops.bead', ['#263428', '#344a36', '#4a6446', '#668054', '#879c64', '#a9b67a', '#c8cf98']);
  // ---- the finale: the robin's egg (a clear sky blue with a soft sheen), its speckles, a blue robin's feather,
  //      silk rope (a pale cream that never reaches white) ----
  defineRamp('tprops.egg', ['#2c4652', '#36596a', '#43707f', '#558697', '#6c9cab', '#84b0ba', '#9cc3c7', '#b2d2d1']);
  defineRamp('tprops.speck', ['#22191b', '#2e2224', '#3c2c2c', '#4b3833', '#5b463c', '#6b5547']);
  defineRamp('tprops.robin', ['#1b2536', '#24324a', '#2f415f', '#3c5276', '#4c648b', '#60789e', '#778daf']);
  defineRamp('tprops.robinDark', ['#141a26', '#1a2232', '#212c40', '#2a374f', '#34435f', '#3f506f']);
  defineRamp('tprops.silk', ['#4f4d4d', '#66635f', '#7e7a74', '#97928a', '#ada79c', '#bfb9ad', '#ccc6ba']);
}

let mats = null;
/** All prop materials (cached; identical option objects share one material). */
export function propMats() {
  if (mats) return mats;
  defineRamps();
  const P2 = (o) => makeVaryingMaterial(o);
  // moss on the top of anything lying in the wood (the crypt's cover: a ragged world-noise share of the upward faces)
  const moss = { ramp: 'tprops.moss', amount: 0.42, frostAmount: 0.5, up: [0.55, 0.85], scale: 1.4, cracks: 0.4, light: 0.03, edge: 0.18 };
  const pairs = {
    // twig bark with lichen patches (blend), the inner wood its own pair
    bark: P2({ ramp: 'tprops.bark', ramp2: 'tprops.lichen', grain: 0.45, mottle: 0.35, mottleScale: 2.2, pattern: 'streaks', patternSize: [0.35, 1.2], patternAmt: 0.75, sunK: 0.52, skyK: 0.22, outline: 0.9 }),
    barkMoss: P2({ ramp: 'tprops.bark', ramp2: 'tprops.lichen', grain: 0.45, mottle: 0.35, mottleScale: 2.2, pattern: 'streaks', patternSize: [0.5, 1.4], patternAmt: 0.42, sunK: 0.52, skyK: 0.22, outline: 0.9, cover: moss }),
    barkBridge: P2({ ramp: 'tprops.barkBrown', ramp2: 'tprops.lichen', grain: 0.5, mottle: 0.4, mottleScale: 1.8, pattern: 'streaks', patternSize: [0.5, 0.8], patternAmt: 0.95, sunK: 0.56, skyK: 0.2, outline: 1 }),
    barkGrey: P2({ ramp: 'tprops.barkGrey', ramp2: 'tprops.lichen', grain: 0.45, mottle: 0.3, mottleScale: 2.4, pattern: 'streaks', patternSize: [0.4, 1.2], patternAmt: 0.36, sunK: 0.52, skyK: 0.22, outline: 0.9 }),
    wood: P2({ ramp: 'tprops.wood', ramp2: 'tprops.leafDry', grain: 0.4, mottle: 0.2, mottleScale: 3, sunK: 0.55, skyK: 0.24, outline: 0.9 }),
    stalk: P2({ ramp: 'tprops.stalk', ramp2: 'tprops.straw', grain: 0.4, mottle: 0.25, mottleScale: 1.5, pattern: 'streaks', patternSize: [0.25, 2.0], patternAmt: 0.3, wrap: 0.2, sunK: 0.5, skyK: 0.24, outline: 0.7 }),
    leaf: P2({ ramp: 'tprops.leaf', ramp2: 'tprops.leafDry', grain: 0.4, mottle: 0.3, mottleScale: 2, wrap: 0.25, doubleSide: true, sunK: 0.5, skyK: 0.24, outline: 0.7 }),
    nut: P2({ ramp: 'tprops.acorn', ramp2: 'tprops.cup', grain: 0.35, mottle: 0.25, mottleScale: 4, sunK: 0.58, skyK: 0.22, outline: 0.85 }),
    seed: P2({ ramp: 'tprops.seed', ramp2: 'tprops.seedDark', grain: 0.4, mottle: 0.2, mottleScale: 5, sunK: 0.55, skyK: 0.22, outline: 0.75 }),
    berry: P2({ ramp: 'tprops.berry', ramp2: 'tprops.berryBlue', grain: 0.25, sunK: 0.62, skyK: 0.2, wrap: 0.15, outline: 0.75 }),
    shell: P2({ ramp: 'tprops.walnut', ramp2: 'tprops.shellBand', grain: 0.45, mottle: 0.35, mottleScale: 4, sunK: 0.55, skyK: 0.22, outline: 0.9 }),
    snail: P2({ ramp: 'tprops.shell', ramp2: 'tprops.shellBand', grain: 0.4, mottle: 0.35, mottleScale: 3, sunK: 0.55, skyK: 0.24, wrap: 0.1, outline: 0.85 }),
    sack: P2({ ramp: 'tprops.sack', ramp2: 'tprops.straw', grain: 0.6, mottle: 0.3, mottleScale: 5, wrap: 0.15, sunK: 0.5, skyK: 0.22, outline: 0.75 }),
    bread: P2({ ramp: 'tprops.crust', ramp2: 'tprops.crumb', grain: 0.55, mottle: 0.35, mottleScale: 4, wrap: 0.1, sunK: 0.55, skyK: 0.22, outline: 0.8 }),
    metal: P2({ ramp: 'tprops.brass', ramp2: 'tprops.pewter', grain: 0.25, mottle: 0.3, mottleScale: 3, sunK: 0.66, skyK: 0.2, outline: 0.95 }),
    cone: P2({ ramp: 'tprops.cone', ramp2: 'tprops.coneTip', grain: 0.4, mottle: 0.3, mottleScale: 1.6, sunK: 0.56, skyK: 0.22, outline: 0.9, flat: true }),
    feather: P2({ ramp: 'tprops.feather', ramp2: 'tprops.featherBrown', grain: 0.35, mottle: 0.25, mottleScale: 3, wrap: 0.3, doubleSide: true, sunK: 0.5, skyK: 0.26, outline: 0.6 }),
  };
  const V = (real, blend, light = 0) => ({ isVirtual: true, real, blend, light, userData: real.userData });
  mats = {
    bark: V(pairs.bark, 0), lichen: V(pairs.bark, 1),
    barkMoss: V(pairs.barkMoss, 0), lichenMoss: V(pairs.barkMoss, 1),
    barkGrey: V(pairs.barkGrey, 0), lichenGrey: V(pairs.barkGrey, 1),
    barkBridge: V(pairs.barkBridge, 0), lichenBridge: V(pairs.barkBridge, 1),
    wood: V(pairs.wood, 0), woodDry: V(pairs.wood, 1),
    stalk: V(pairs.stalk, 0), straw: V(pairs.stalk, 1),
    leaf: V(pairs.leaf, 0), leafDry: V(pairs.leaf, 1),
    acorn: V(pairs.nut, 0), cup: V(pairs.nut, 1),
    seed: V(pairs.seed, 0), seedDark: V(pairs.seed, 1),
    berry: V(pairs.berry, 0), berryBlue: V(pairs.berry, 1),
    walnut: V(pairs.shell, 0), shellBand: V(pairs.shell, 1),
    snail: V(pairs.snail, 0), snailBand: V(pairs.snail, 1),
    sack: V(pairs.sack, 0), sackStraw: V(pairs.sack, 1),
    crust: V(pairs.bread, 0), crumb: V(pairs.bread, 1),
    brass: V(pairs.metal, 0), pewter: V(pairs.metal, 1),
    cone: V(pairs.cone, 0), coneTip: V(pairs.cone, 1),
    feather: V(pairs.feather, 0), featherBrown: V(pairs.feather, 1),
    // moss cushions on twigs and stones (soft: a light outline)
    mossTuft: makeMaterial({ ramp: 'tprops.moss', grain: 0.6, mottle: 0.3, mottleScale: 3, wrap: 0.25, sunK: 0.5, skyK: 0.26, outline: 0.55 }),
    // the resin bead on the pine cone: a warm glint that catches the sun (a little glow by day)
    resin: makeMaterial({ ramp: 'tprops.resin', grain: 0.15, mottle: 0.2, mottleScale: 8, sunK: 0.7, skyK: 0.3, lift: 0.0, outline: 0.6, speckle: 0.4, emissive: [0.4, 0.22, 0.04], emissiveDay: 0.1, emissiveNight: 0.02, glow: 0.2, snow: 0 }),
    // water standing in the thimble: flat, dark teal, the water flag (no outline, the water's fog rule)
    water: makeMaterial({ ramp: 'tprops.water', grain: 0.2, mottle: 0.5, mottleScale: 3, ditherW: 0.8, sunK: 0.35, skyK: 0.5, outline: -1, speckle: 0, snow: 0, wet: 0, shadowRecv: 0.7 }),
    // petal cloth on the laundry line: double sided, flutters in the wind, no snow
    petalPC: P2({ ramp: 'tprops.petalPink', ramp2: 'tprops.petalCream', grain: 0.35, mottle: 0.25, mottleScale: 4, wrap: 0.3, doubleSide: true, snow: 0, outline: 0.5, sunK: 0.52, skyK: 0.24, flutter: 0.06, windHeight: -0.6 }),
    petalYL: P2({ ramp: 'tprops.petalYellow', ramp2: 'tprops.petalLilac', grain: 0.35, mottle: 0.25, mottleScale: 4, wrap: 0.3, doubleSide: true, snow: 0, outline: 0.5, sunK: 0.52, skyK: 0.24, flutter: 0.06, windHeight: -0.6 }),
  };
  mats.pairs = pairs;
  return mats;
}

/** a Builder that understands the virtual (paired) materials above */
export class PBuilder extends Builder {
  add(geom, material, matrix = null) {
    if (material && material.isVirtual) {
      const g = geom.index ? geom.toNonIndexed() : geom.clone();
      const n = g.attributes.position.count;
      const src = g.attributes.color;
      const c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        c[i * 3] = (src ? src.getX(i) : 0.5) + material.light;
        // a part's own blend (vary(g, light, 1)) keeps its ramp2 even under the first ramp's virtual material
        c[i * 3 + 1] = Math.max(material.blend, src ? src.getY(i) : 0);
        c[i * 3 + 2] = src ? src.getZ(i) : 0;
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      return super.add(g, material.real, matrix);
    }
    return super.add(geom, material, matrix);
  }
}

/**
 * Static props merged per material into one mesh set per area of the clod (so a close view culls the rest): the
 * hamlet (south-east), the north (the bridge's ends, the knoll), the west (the web, the ferns), the south-west (the
 * puddle's shores) and the middle.
 */
export class Regions {
  constructor() {
    this.map = new Map();
  }
  get(name) {
    if (!this.map.has(name)) this.map.set(name, new PBuilder());
    return this.map.get(name);
  }
  /** the region for a world position */
  at(x, z) {
    if (x > 2 && z > 0) return 'hamlet';
    if (z < -18 && x > -6) return 'north';
    if (x < -20 && z < 4) return 'west';
    if (z > 4) return 'south';
    return 'mid';
  }
  build(scene) {
    const out = {};
    for (const [name, b] of this.map) {
      const g = b.build({ name: `tprops:${name}` });
      scene.add(g);
      out[name] = g;
    }
    return out;
  }
}

/** Collect parts with a builder, then merge per material into a Map(material -> geometry) for instancing. */
export function proto(fn) {
  const b = new PBuilder();
  fn(b);
  const out = new Map();
  for (const [mat, list] of b.parts) out.set(mat, merge(list, mat.vertexColors));
  return out;
}

/** Instanced copies of a multi-material proto. items: [{ x, y, z, ry, s, rx, rz, light }] */
export function placeProto(parent, pr, items, { name = 'proto', castShadow = true } = {}) {
  const meshes = [];
  if (!items.length) return meshes;
  for (const [mat, geo] of pr) {
    const m = instances(geo, mat, items, { castShadow, name: `${name}:${mat.userData.isle?.ramp || 'mat'}` });
    parent.add(m);
    meshes.push(m);
  }
  return meshes;
}

/** Linear colour from a hex (particles and the silk shader; precompute, no per-frame allocation) */
export function lin(hex) {
  const v = parseInt(hex.replace('#', ''), 16);
  const f = (c) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return [f((v >> 16) & 255), f((v >> 8) & 255), f(v & 255)];
}
