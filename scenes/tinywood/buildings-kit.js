import * as THREE from 'three';
import { makeMaterial, makeVaryingMaterial, U } from '../../engine/material.js';
import { defineRamp } from '../../engine/palette.js';
import { Builder, at, boxC, vary } from '../../engine/geo.js';
import { vnoise, clamp } from '../../engine/noise.js';
import * as L from './layout.js';

// Tiny Wood's buildings kit (the mushroom houses and the Old Stump): colour ramps (all `tbld.`), materials, a
// transform-stack Part (Homestead's, copied), a parametric surface builder (stems, caps, gills, shelves), and the
// small things every house shares: round plank doors in deep frames, round windows with frames and sills, lantern
// hooks with glow-worm lanterns, pebble steps, mats, flower boxes, twig chimneys, autumn leaves.
//
// Frames: a house is built in its own frame (ground at its foot, y up, no turn); a feature on a stem is placed at a
// world angle `th` (three.js rotation.y: local +z faces (sin th, cos th)), so its local +z is outward from the stem's
// axis and local x runs along the stem's surface.

// ---------------------------------------------------------------------------------------------
// colour ramps (dark and cool to light and warm; no near-black or pure white)

const R = (name, def) => defineRamp(`tbld.${name}`, def);

// (final round, Dec 7, cozy leftover 1) the home is a dark elven house now, not a red toadstool: a cool slate-grey cap
// with a paler weathered margin (the ramp names stay, so nothing that reads them breaks)
R('agaric', ['#15171c', '#1c1f26', '#242830', '#2d323b', '#373d47', '#424853', '#4d5460', '#58606c']);
R('agaricRim', ['#262a31', '#323740', '#40464f', '#4f5660', '#5f6671', '#6f7782', '#7e8691']);
// (final round) the home's carved silver-grey trim: its door frame, the bulb's carved rings (the cap's cream warts went)
R('wart', ['#3a3f47', '#4e545d', '#646b75', '#7b838d', '#929aa4', '#a7aeb7', '#b6bdc5']);
// gills: pale cream plates with deep shade between
R('gill', ['#3a332d', '#4c443b', '#625849', '#7a6f5b', '#93876e', '#aa9e82', '#bdb193', '#cbbfa0']);
// the agaric's white stem: cream with warm shadows
R('stemWhite', ['#4b463f', '#615a51', '#7a7266', '#948b7b', '#ada390', '#c1b7a2', '#cfc5ae', '#d9cfb8']);
// the penny bun: a baked brown cap with a pale rim, a spongy olive-cream underside, a fat buff stem with a net
R('bun', ['#22150f', '#2f1d14', '#3f2719', '#51321e', '#643e25', '#764a2c', '#875734', '#96643e']);
R('bunRim', ['#60472c', '#785a38', '#927246', '#aa8856', '#be9c66', '#cfae74']);
R('sponge', ['#45422b', '#5a5636', '#716b43', '#8a8351', '#a19a62', '#b6ae73', '#c6bd84']);
R('bunStem', ['#4a4034', '#5f5444', '#786b57', '#91836b', '#a99a80', '#bcae93', '#cabca1']);
// the parasol: cream-tan cap, brown scales and a dark centre, a pale stem banded in snakeskin brown
R('parasol', ['#4f402e', '#67543c', '#826b4d', '#9c825e', '#b59a71', '#cab083', '#d8bf90', '#e3ca9a']);
R('scale', ['#271a14', '#35241a', '#463020', '#583d27', '#6b4b30', '#7d5a39']);
R('parasolStem', ['#4b4338', '#625849', '#7c705d', '#958871', '#ad9f86', '#c0b298', '#cdc0a6']);
// honey fungus: honey-gold caps with a dark centre, pale yellow-buff stems darkening to the foot
R('honey', ['#36230f', '#4c3112', '#644215', '#7d551a', '#946821', '#a77a2a', '#b78b35', '#c29a40']);
R('honeyDark', ['#261a0f', '#352413', '#463017', '#5a3d1c', '#6e4b22', '#825a29']);
R('honeyStem', ['#4a3f2c', '#605338', '#7a6a47', '#948257', '#ab9868', '#bfab79', '#ccba87']);
// the puffball: knobbly cream, tan in the creases (the gloom, Nov 30: the creams warmer, so the parasol's and the
// puffball's caps and the bun's rim stay cream in the cool shade instead of reading flat grey)
R('puff', ['#554b35', '#6e6145', '#887956', '#a39269', '#bcab7b', '#d0be8b', '#decb98', '#e8d5a2']);
R('puffDark', ['#3f3423', '#53462e', '#67593b', '#7d6d48', '#928056']);
// wood: plank doors (warm weathered brown), twigs (grey-brown bark), and painted doors
R('plank', ['#2b211c', '#3a2c22', '#4b3828', '#5d4530', '#705337', '#835f40', '#946d4a']);
R('twig', ['#221b17', '#2e241d', '#3b2f25', '#4a3a2d', '#5a4736', '#6a5440', '#79614a']);
// (final round) the home's door, once a round green one: dark grey-blue boards under a tall pointed arch
R('doorGreen', ['#13161b', '#191d23', '#20252c', '#282e36', '#313841', '#3a424c', '#444d58']);
R('doorBlue', ['#18222a', '#1f2d37', '#283946', '#324756', '#3d5666', '#4a6676', '#587585']);
R('doorRed', ['#2a1514', '#3a1c1a', '#4c2520', '#5f2f27', '#723a2e', '#844636']);
R('doorOchre', ['#33240f', '#473214', '#5d421a', '#745320', '#8a6428', '#9d7532']);
R('iron', ['#17181b', '#202126', '#2b2d33', '#383b42', '#464a52']);
// a sunflower-seed knob: near-black with a cream stripe (ramp2)
R('seed', ['#16130f', '#1f1a15', '#2a231c', '#362d24', '#43392e']);
R('seedStripe', ['#5c5546', '#7a7260', '#978e78', '#b0a68e']);
// window glass: dark by day, warm at night
R('glass', ['#14161c', '#1c1f27', '#272a33', '#343844', '#424755']);
// glow-worm lantern beads: a soft green-gold
R('lamp', ['#3a4220', '#56602a', '#757f33', '#969e3e', '#b6b84e', '#cfcd63']);
// the Elder's room, the armchair
R('room', ['#2e2219', '#3e2e21', '#523c2a', '#664b33', '#7a5b3d', '#8b6a47']);
R('cloth', ['#26131a', '#36191f', '#4a2126', '#5e2b2d', '#723734', '#85443c']);
R('clothPale', ['#4c4238', '#655849', '#80715c', '#998970', '#ae9e83']);
// pebbles, straw mats, flowers
R('pebble', ['#2c2d2b', '#3a3b38', '#4a4b46', '#5c5c56', '#6f6e66', '#817f75', '#918e83']);
R('straw', ['#3a2f20', '#4e4029', '#655234', '#7c663f', '#92784a', '#a68a56', '#b49860']);
R('petalRed', ['#4a1418', '#68191c', '#862420', '#a3322a', '#bb4434']);
R('petalYel', ['#5a4512', '#7a5e16', '#9c7a1c', '#bb9526', '#d0ab34']);
R('petalWht', ['#5e5b56', '#7c7870', '#9b958a', '#b6ae9f', '#c9c1b0']);
R('leafGreen', ['#16241a', '#1d311e', '#264024', '#30502a', '#3c6131', '#4a7238']);
// fallen leaves caught on the caps in autumn (shown in autumn only)
R('leaf', ['#3a1a0f', '#532410', '#6e3213', '#8a4316', '#a2561b', '#b86a23', '#c87e2e']);
R('leafGold', ['#4a3110', '#664314', '#855a19', '#a2721f', '#ba8827', '#cc9d33']);
// the Old Stump: grey-brown bark plates over near-black furrows, the cut top (weathered sapwood, red heartwood),
// growth-ring lines and cracks, moss cushions, the bracket fungi (banded browns, a cream growing margin, pale pores)
R('bark', ['#1b1613', '#251e19', '#30271f', '#3d3127', '#4b3d30', '#5a4939', '#695644', '#77624e']);
R('barkLight', ['#2a231d', '#372d25', '#463a2f', '#56483a', '#665647', '#766554', '#857361']);
R('furrow', ['#0f0c0b', '#151110', '#1b1614', '#221c18', '#2a221d']);
R('wood', ['#3a3128', '#4b4034', '#5e5142', '#726452', '#877763', '#9a8a74', '#ab9b84', '#b9a992']);
R('heart', ['#382920', '#483327', '#583e2e', '#694a36', '#79563f', '#876148', '#936b51']);
R('ringLine', ['#2b2119', '#382b21', '#46372b', '#554335', '#634f3f', '#6f5a49']);
R('crack', ['#0e0b0a', '#141010', '#1a1513', '#211a17']);
R('moss', {
  spring: ['#1a2c1b', '#243f20', '#305624', '#3e6e28', '#50882d', '#67a034', '#82b544', '#9cc65a'],
  summer: ['#192819', '#22371e', '#2d4a22', '#3a5d26', '#4a712b', '#5e8532', '#76993d', '#8ea94f'],
  autumn: ['#232618', '#30351c', '#414720', '#535a24', '#676d29', '#7d812f', '#93943b', '#a6a54d'],
  winter: ['#283132', '#343f3e', '#43504b', '#556259', '#687569', '#7d897c', '#949f91', '#aab3a6'],
});
R('mossLime', {
  spring: ['#1d2e1b', '#29441f', '#375e23', '#477a27', '#5b952c', '#75ad35', '#91c247', '#abd160'],
  summer: ['#1c2b1a', '#273d1e', '#345222', '#436826', '#557d2b', '#6b9132', '#85a540', '#9db554'],
  autumn: ['#272819', '#35381c', '#484b20', '#5d5f24', '#737329', '#8a8730', '#a19b3e', '#b4ad52'],
  winter: ['#2b3333', '#38423f', '#47534d', '#59665b', '#6c786b', '#828c7e', '#98a293', '#adb6a8'],
});
R('bracket', ['#22140e', '#311b11', '#432414', '#572f18', '#6b3b1d', '#7f4924', '#91582d', '#a36838']);
R('bracketRust', ['#24100b', '#36170e', '#4b1f11', '#622814', '#7a3418', '#91411d', '#a65024', '#b8612e']);
R('bracketTan', ['#2a2014', '#3b2d1b', '#4f3d24', '#664f2e', '#7d6239', '#937544', '#a88951', '#ba9c62']);
R('bracketRim', ['#6a5a40', '#857256', '#a08c6c', '#b9a582', '#cdb995', '#dacaa6']);
R('pore', ['#4a4336', '#5f5645', '#776d57', '#90856b', '#a79c80', '#b9ae91']);
R('rootBark', ['#1d1714', '#28201b', '#342a22', '#42352b', '#504135', '#5f4d3f', '#6c5848']);

// ---------------------------------------------------------------------------------------------
// materials

const NIGHT = [];
export function makeKit() {
  const M = {};
  const mk = (k, o) => (M[k] = makeMaterial(o));
  const mv = (k, o) => (M[k] = makeVaryingMaterial(o));
  // caps: soft round light (a little wrap), a firm outline
  mv('agaric', { ramp: 'tbld.agaric', ramp2: 'tbld.agaricRim', grain: 0.32, mottle: 0.4, mottleScale: 1.1, sunK: 0.56, skyK: 0.3, wrap: 0.12, lift: 0.0 });
  mv('wart', { ramp: 'tbld.wart', grain: 0.3, mottle: 0.2, sunK: 0.6, skyK: 0.32, lift: 0.06, outline: 0.75, speckle: 0.8 });
  mv('gill', { ramp: 'tbld.gill', grain: 0.22, sunK: 0.25, skyK: 0.2, lift: 0.12, wrap: 0.2, snow: 0, outline: 0.8, speckle: 0.6 });
  mv('stemWhite', { ramp: 'tbld.stemWhite', grain: 0.3, mottle: 0.3, mottleScale: 1.6, pattern: 'streaks', patternSize: [0.9, 1.0], patternAmt: 0.32, sunK: 0.55, skyK: 0.25, lift: 0.0 });
  mv('bun', { ramp: 'tbld.bun', ramp2: 'tbld.bunRim', grain: 0.34, mottle: 0.5, mottleScale: 1.3, sunK: 0.58, skyK: 0.3, wrap: 0.1, lift: 0.02 });
  mv('sponge', { ramp: 'tbld.sponge', grain: 0.3, pattern: 'stones', patternSize: [0.17, 0.17], patternAmt: 0.55, sunK: 0.3, skyK: 0.2, lift: 0.14, wrap: 0.2, snow: 0, outline: 0.8 });
  mv('bunStem', { ramp: 'tbld.bunStem', grain: 0.32, mottle: 0.35, mottleScale: 1.5, pattern: 'streaks', patternSize: [1.1, 1.2], patternAmt: 0.25, sunK: 0.55, skyK: 0.25 });
  mv('bunNet', { ramp: 'tbld.bunStem', grain: 0.3, mottle: 0.3, mottleScale: 1.5, pattern: 'stones', patternSize: [0.3, 0.3], patternAmt: 0.42, sunK: 0.55, skyK: 0.25, lift: 0.02 });
  mv('parasol', { ramp: 'tbld.parasol', ramp2: 'tbld.scale', grain: 0.32, mottle: 0.35, mottleScale: 1.4, sunK: 0.56, skyK: 0.3, wrap: 0.1 });
  mv('scale', { ramp: 'tbld.scale', grain: 0.3, sunK: 0.6, skyK: 0.3, lift: 0.04, outline: 0.7, speckle: 0.7 });
  mv('parasolStem', { ramp: 'tbld.parasolStem', ramp2: 'tbld.scale', grain: 0.3, mottle: 0.25, pattern: 'streaks', patternSize: [0.8, 1.0], patternAmt: 0.25, sunK: 0.55, skyK: 0.25 });
  mv('honey', { ramp: 'tbld.honey', ramp2: 'tbld.honeyDark', grain: 0.32, mottle: 0.4, mottleScale: 1.3, sunK: 0.56, skyK: 0.3, wrap: 0.12 });
  mv('honeyStem', { ramp: 'tbld.honeyStem', ramp2: 'tbld.honeyDark', grain: 0.3, mottle: 0.3, pattern: 'streaks', patternSize: [0.8, 1.0], patternAmt: 0.3, sunK: 0.55, skyK: 0.25 });
  mv('puff', { ramp: 'tbld.puff', ramp2: 'tbld.puffDark', grain: 0.4, mottle: 0.4, mottleScale: 2.2, sunK: 0.58, skyK: 0.3, wrap: 0.1, lift: -0.02 });
  mv('plank', { ramp: 'tbld.plank', grain: 0.3, mottle: 0.25, pattern: 'streaks', patternSize: [0.5, 1.2], patternAmt: 0.25, sunK: 0.5, skyK: 0.22, lift: 0.04 });
  mv('twig', { ramp: 'tbld.twig', grain: 0.35, mottle: 0.3, pattern: 'streaks', patternSize: [0.6, 0.9], patternAmt: 0.3, sunK: 0.55, skyK: 0.25, lift: 0.04 });
  for (const c of ['Green', 'Blue', 'Red', 'Ochre']) mv(`door${c}`, { ramp: `tbld.door${c}`, grain: 0.3, mottle: 0.3, pattern: 'streaks', patternSize: [0.5, 1.4], patternAmt: 0.22, sunK: 0.5, skyK: 0.22, lift: 0.05 });
  mk('iron', { ramp: 'tbld.iron', grain: 0.2, sunK: 0.55, skyK: 0.25, outline: 0.9, speckle: 0.5 });
  mv('seed', { ramp: 'tbld.seed', ramp2: 'tbld.seedStripe', grain: 0.2, sunK: 0.7, skyK: 0.3, lift: 0.08, outline: 0.9, speckle: 0.4 });
  // window glass: dark by day, warm at night (the light on the stems and the moss comes from engine.addLight)
  mk('glass', { ramp: 'tbld.glass', grain: 0.12, emissive: [1.05, 0.66, 0.3], emissiveDay: 0.14, emissiveNight: 0.9, glow: 0.14, snow: 0, wet: 0, sunK: 0.3, skyK: 0.35, speckle: 0, outline: 0.6 });
  mk('glassDark', { ramp: 'tbld.glass', grain: 0.12, snow: 0, wet: 0, sunK: 0.3, skyK: 0.35, speckle: 0, outline: 0.6, lift: 0.03 });
  // glow-worm lanterns: a green-gold bead, softly lit by day, glowing at night
  mk('lamp', { ramp: 'tbld.lamp', grain: 0.1, emissive: [0.95, 1.0, 0.42], emissiveDay: 0.12, emissiveNight: 1.25, glow: 0.45, snow: 0, wet: 0, sunK: 0.4, skyK: 0.4, lift: 0.18, speckle: 0, outline: 0.6 });
  // the Elder's room: warm walls that glow a little at night, the armchair
  mv('room', { ramp: 'tbld.room', grain: 0.3, mottle: 0.3, emissive: [0.5, 0.3, 0.14], emissiveDay: 0.0, emissiveNight: 0.55, glow: 0.02, snow: 0, wet: 0, sunK: 0.2, skyK: 0.1, lift: 0.05, outline: 0.6, shadowRecv: 0.5 });
  mv('cloth', { ramp: 'tbld.cloth', ramp2: 'tbld.clothPale', grain: 0.3, mottle: 0.2, emissive: [0.42, 0.2, 0.12], emissiveNight: 0.35, snow: 0, wet: 0, sunK: 0.3, skyK: 0.15, lift: 0.08, outline: 0.7 });
  mv('pebble', { ramp: 'tbld.pebble', grain: 0.4, mottle: 0.45, mottleScale: 2.4, sunK: 0.55, skyK: 0.28, lift: 0.02, outline: 0.8 });
  mv('straw', { ramp: 'tbld.straw', grain: 0.35, pattern: 'planks', patternSize: [0.35, 0.09], patternAmt: 0.45, sunK: 0.5, skyK: 0.3, lift: 0.04, outline: 0.6 });
  mk('petalRed', { ramp: 'tbld.petalRed', grain: 0.25, sunK: 0.6, skyK: 0.3, lift: 0.08, outline: 0.6 });
  mk('petalYel', { ramp: 'tbld.petalYel', grain: 0.25, sunK: 0.6, skyK: 0.3, lift: 0.08, outline: 0.6 });
  mk('petalWht', { ramp: 'tbld.petalWht', grain: 0.25, sunK: 0.6, skyK: 0.3, lift: 0.08, outline: 0.6 });
  mv('leafGreen', { ramp: 'tbld.leafGreen', grain: 0.35, sunK: 0.55, skyK: 0.3, wrap: 0.2, lift: 0.04, outline: 0.6 });
  mv('leaf', { ramp: 'tbld.leaf', ramp2: 'tbld.leafGold', grain: 0.35, mottle: 0.4, mottleScale: 2.2, sunK: 0.55, skyK: 0.3, wrap: 0.15, lift: 0.02, outline: 0.65, doubleSide: true, snow: 0 });
  // the stump
  mv('bark', { ramp: 'tbld.bark', ramp2: 'tbld.barkLight', grain: 0.38, mottle: 0.35, mottleScale: 0.9, pattern: 'streaks', patternSize: [0.75, 1.5], patternAmt: 0.42, sunK: 0.56, skyK: 0.24, lift: 0.0 });
  mv('furrow', { ramp: 'tbld.furrow', grain: 0.3, sunK: 0.3, skyK: 0.15, lift: 0.0, outline: 0.8, snow: 0.3 });
  mv('wood', { ramp: 'tbld.wood', ramp2: 'tbld.heart', grain: 0.36, mottle: 0.35, mottleScale: 0.8, pattern: 'streaks', patternSize: [1.6, 0.7], patternAmt: 0.12, sunK: 0.5, skyK: 0.3, lift: 0.0 });
  mk('ringLine', { ramp: 'tbld.ringLine', grain: 0.2, sunK: 0.45, skyK: 0.3, lift: 0.0, outline: 0, speckle: 0.6 });
  mk('crack', { ramp: 'tbld.crack', grain: 0.1, sunK: 0.2, skyK: 0.1, outline: 0, speckle: 0 });
  mv('moss', { ramp: 'tbld.moss', ramp2: 'tbld.mossLime', grain: 0.4, mottle: 0.5, mottleScale: 2.6, sunK: 0.5, skyK: 0.3, wrap: 0.25, lift: -0.07, outline: 0.55, leafCells: { size: 0.17, tilt: 1.3, line: 0.3, var: 0.1, mix: 0.3 } });
  mv('bracket', { ramp: 'tbld.bracket', ramp2: 'tbld.bracketRim', grain: 0.3, mottle: 0.3, mottleScale: 1.6, sunK: 0.56, skyK: 0.3, wrap: 0.08, lift: 0.02 });
  // (polish 1) two more bracket colours so the stair is not one zebra spring: a rust and an ochre tan
  mv('bracketRust', { ramp: 'tbld.bracketRust', ramp2: 'tbld.bracketRim', grain: 0.3, mottle: 0.3, mottleScale: 1.6, sunK: 0.56, skyK: 0.3, wrap: 0.08, lift: 0.02 });
  mv('bracketTan', { ramp: 'tbld.bracketTan', ramp2: 'tbld.bracketRim', grain: 0.3, mottle: 0.35, mottleScale: 1.4, sunK: 0.56, skyK: 0.3, wrap: 0.08, lift: 0.03 });
  mv('pore', { ramp: 'tbld.pore', grain: 0.35, pattern: 'stones', patternSize: [0.14, 0.14], patternAmt: 0.4, sunK: 0.3, skyK: 0.2, lift: 0.12, snow: 0, outline: 0.8 });
  mv('rootBark', { ramp: 'tbld.rootBark', ramp2: 'tbld.barkLight', grain: 0.36, mottle: 0.35, pattern: 'streaks', patternSize: [0.5, 1.6], patternAmt: 0.4, sunK: 0.56, skyK: 0.26, lift: 0.02 });
  NIGHT.length = 0;
  return M;
}

/** 0 by day .. 1 at night, eased over dusk and dawn like the engine's light keys */
export function nightAmount(h) {
  const s = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return h >= 12 ? s(19.0, 20.4, h) : 1 - s(4.6, 5.8, h);
}

// ---------------------------------------------------------------------------------------------
// Part: a transform-stack wrapper around Builder (Homestead's, copied, plus oriented adds and coloured geometry)

const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

export class Part {
  constructor(name = 'part') {
    this.name = name;
    this.b = new Builder();
    this.m = new THREE.Matrix4();
    this.st = [];
  }
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    this.st.push(this.m.clone());
    this.m.multiply(at(x, y, z, ry, s, rx, rz));
    return this;
  }
  pop() {
    this.m = this.st.pop();
    return this;
  }
  add(g, mat, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    this.b.add(g, mat, this.m.clone().multiply(at(x, y, z, ry, s, rx, rz)));
    return this;
  }
  /** add with a local matrix */
  addM(g, mat, m) {
    this.b.add(g, mat, this.m.clone().multiply(m));
    return this;
  }
  /** a geometry stood on a surface: its +y turned to `n`, a spin about it, scale [sx, sy, sz] (all in the frame) */
  addOn(g, mat, pos, n, spin = 0, s = 1) {
    _q.setFromUnitVectors(_up, _v.set(n[0], n[1], n[2]).normalize());
    const qs = new THREE.Quaternion().setFromAxisAngle(_up, spin);
    _q.multiply(qs);
    if (typeof s === 'number') _s.set(s, s, s);
    else _s.set(s[0], s[1], s[2]);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(pos[0], pos[1], pos[2]), _q, _s);
    return this.addM(g, mat, m);
  }
  /** axis-aligned box between two corners (current frame); light = tone shift for varying materials */
  cube(mat, x0, y0, z0, x1, y1, z1, light) {
    let g = boxC(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    if (light !== undefined) g = vary(g, light);
    return this.add(g, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  }
  /** a round rod from a to b (radius r, n sides); light = tone shift */
  rod(mat, a, b, r = 0.06, n = 5, light, r2 = r) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    let g = new THREE.CylinderGeometry(r2, r, len, n, 1);
    if (light !== undefined) g = vary(g, light);
    _q.setFromUnitVectors(_up, _v.set(dx / len, dy / len, dz / len));
    const m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _s.set(1, 1, 1));
    return this.addM(g, mat, m);
  }
  world(x, y, z) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.m);
  }
  dir(x, y, z) {
    return new THREE.Vector3(x, y, z).transformDirection(this.m);
  }
  build(opts = {}) {
    return this.b.build({ name: this.name, ...opts });
  }
}

// ---------------------------------------------------------------------------------------------
// geometry

/**
 * A parametric surface: fn(u, v) -> [x, y, z] for u in 0..1 (nu steps) and v in 0..1 (nv steps, wrapping when
 * `wrap`). The surface faces (dP/dv x dP/du): a stem with u going up and v going round (sin, cos) faces out. Options:
 *   vfn(u, v, p, i, j) -> [light, blend]   per-vertex variation (or per face with faceColor: i, j the quad)
 *   skip(u, v, p) -> true                  drop the quad (holes for doors)
 *   flip                                    reverse the facing
 * Returns an indexed geometry with smooth normals (non-indexed when faceColor).
 */
export function paramSurface(nu, nv, fn, { wrap = true, vfn = null, skip = null, flip = false, faceColor = false } = {}) {
  const cols = wrap ? nv : nv + 1;
  const pos = new Float32Array((nu + 1) * cols * 3);
  for (let i = 0; i <= nu; i++) for (let j = 0; j < cols; j++) pos.set(fn(i / nu, j / nv), (i * cols + j) * 3);
  const k = (i, j) => i * cols + (wrap ? j % nv : j);
  const idx = [];
  const quads = [];
  const P = (q) => [pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]];
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = k(i, j), b = k(i + 1, j), c = k(i + 1, j + 1), d = k(i, j + 1);
      if (skip) {
        const pa = P(a), pc = P(c);
        const mid = [(pa[0] + pc[0]) / 2, (pa[1] + pc[1]) / 2, (pa[2] + pc[2]) / 2];
        if (skip((i + 0.5) / nu, (j + 0.5) / nv, mid)) continue;
      }
      if (flip) idx.push(a, b, c, a, c, d);
      else idx.push(a, c, b, a, d, c);
      quads.push(i, j);
    }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (vfn && !faceColor) {
    const c = new Float32Array((nu + 1) * cols * 3);
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j < cols; j++) {
        const q = i * cols + j;
        const [l, bl = 0] = vfn(i / nu, j / nv, P(q), i, j);
        c[q * 3] = 0.5 + l;
        c[q * 3 + 1] = bl;
      }
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  } else if (vfn && faceColor) {
    g = g.toNonIndexed();
    const p = g.attributes.position;
    const c = new Float32Array(p.count * 3);
    for (let f = 0; f < p.count / 6; f++) {
      const i = quads[f * 2], j = quads[f * 2 + 1];
      const mid = [0, 0, 0];
      for (let t = 0; t < 6; t++) {
        mid[0] += p.getX(f * 6 + t) / 6;
        mid[1] += p.getY(f * 6 + t) / 6;
        mid[2] += p.getZ(f * 6 + t) / 6;
      }
      const [l, bl = 0] = vfn((i + 0.5) / nu, (j + 0.5) / nv, mid, i, j);
      for (let t = 0; t < 6; t++) {
        c[(f * 6 + t) * 3] = 0.5 + l;
        c[(f * 6 + t) * 3 + 1] = bl;
      }
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  }
  return g;
}

/** a surface of revolution: profile(u) -> [r, y] (u 0..1), seg round; opts as paramSurface (v is the turn 0..1) */
export function revolve(profile, nu, seg, opts = {}) {
  const prof = [];
  for (let i = 0; i <= nu; i++) prof.push(profile(i / nu));
  const rf = opts.radial; // (u, v, r, y) -> r multiplier
  return paramSurface(
    nu,
    seg,
    (u, v) => {
      const i = Math.round(u * nu);
      let [r, y] = prof[i];
      if (rf) r *= rf(u, v, r, y);
      const a = v * Math.PI * 2;
      return [r * Math.sin(a), y, r * Math.cos(a)];
    },
    opts,
  );
}

/** a flat-shaded geometry from triangle corners */
export function triGeom(tris) {
  const pos = new Float32Array(tris.length * 3);
  tris.forEach((p, i) => pos.set(p, i * 3));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** reverse every triangle of a geometry (index or position order) */
export function flipFaces(g) {
  if (g.index) {
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]];
    g.index.needsUpdate = true;
  } else {
    for (const k of Object.keys(g.attributes)) {
      const at2 = g.attributes[k], n = at2.itemSize, arr = at2.array;
      for (let i = 0; i < at2.count; i += 3) {
        for (let c = 0; c < n; c++) {
          const t = arr[(i + 1) * n + c];
          arr[(i + 1) * n + c] = arr[(i + 2) * n + c];
          arr[(i + 2) * n + c] = t;
        }
      }
    }
  }
  g.computeVertexNormals();
  return g;
}

/** tone a geometry per vertex from its own position and normal: fn(x, y, z, nx, ny, nz) -> [light, blend] */
export function tone(g, fn) {
  const n = g.index ? g.toNonIndexed() : g;
  if (!n.attributes.normal) n.computeVertexNormals();
  const p = n.attributes.position, q = n.attributes.normal;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const r = fn(p.getX(i), p.getY(i), p.getZ(i), q.getX(i), q.getY(i), q.getZ(i));
    const l = typeof r === 'number' ? r : r[0];
    c[i * 3] = 0.5 + l;
    c[i * 3 + 1] = typeof r === 'number' ? 0 : r[1] || 0;
  }
  n.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return n;
}

/** make a surface face `want` (on average): flips it if its mean normal points the other way */
export function orient(g, want) {
  const n = g.attributes.normal;
  let d = 0;
  for (let i = 0; i < n.count; i++) d += n.getX(i) * want[0] + n.getY(i) * want[1] + n.getZ(i) * want[2];
  if (d < 0) flipFaces(g);
  return g;
}

/** a periodic noise round a circle (v 0..1), 0..1 */
export const ringNoise = (v, f, seed) => vnoise(Math.cos(v * Math.PI * 2) * f + 3.1, Math.sin(v * Math.PI * 2) * f - 1.7, seed);

/** a small lumpy blob (icosahedron, detail 0 or 1), squashed in y; smooth normals */
export function lump(r, { detail = 0, squash = 1, seed = 0, amt = 0.25 } = {}) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const k = 1 + (vnoise(n.x * 2.1 + seed, n.z * 2.1 + n.y * 1.6, 17) - 0.5) * 2 * amt;
    v.copy(n).multiplyScalar(r * k);
    v.y *= squash;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const m = mergeV(g);
  m.computeVertexNormals();
  return m;
}
function mergeV(g) {
  // weld by position (icosahedron seams)
  const p = g.attributes.position;
  const map = new Map();
  const verts = [];
  const idx = [];
  const src = g.index ? g.index.array : [...Array(p.count).keys()];
  for (const i of src) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    let k = map.get(key);
    if (k === undefined) {
      k = verts.length / 3;
      map.set(key, k);
      verts.push(p.getX(i), p.getY(i), p.getZ(i));
    }
    idx.push(k);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  o.setIndex(idx);
  return o;
}

// ---------------------------------------------------------------------------------------------
// stems: a round stem's surface and holes in it

/**
 * A stem: prof is [[y, r], ...] from the foot up (sampled smoothly). Returns { r(y), geom(opts) } where r(y) is the
 * radius at a height and geom builds the surface (holes: a list of { th, cy, R, y0 } door or window openings).
 */
export function stem(prof, { seg = 40, nu = 22, vfn = null, holes = [], radial = null } = {}) {
  const ys = prof.map((p) => p[0]);
  const y0 = ys[0], y1 = ys[ys.length - 1];
  const r = (y) => {
    if (y <= y0) return prof[0][1];
    if (y >= y1) return prof[prof.length - 1][1];
    let i = 0;
    while (i < prof.length - 2 && prof[i + 1][0] < y) i++;
    // Catmull-Rom through the profile
    const p0 = prof[Math.max(0, i - 1)], p1 = prof[i], p2 = prof[i + 1], p3 = prof[Math.min(prof.length - 1, i + 2)];
    const t = (y - p1[0]) / (p2[0] - p1[0] || 1);
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  };
  const skip = holes.length
    ? (u, v, p) => {
        for (const h of holes) {
          // the quad's centre in the opening's frame (x along the surface, y up)
          const a = Math.atan2(p[0], p[2]) - h.th;
          const ca = Math.cos(a);
          if (ca < 0.2) continue;
          const rr = Math.hypot(p[0], p[2]);
          const x = rr * Math.sin(a);
          if (inOpening(h, x, p[1], 0.05)) return true;
        }
        return false;
      }
    : null;
  const geom = (o = {}) => {
    const a = o.from ?? y0, b = o.to ?? y1;
    return revolve((u) => {
      const y = a + (b - a) * u;
      return [o.rAt ? o.rAt(y) : r(y), y];
    }, o.nu ?? nu, o.seg ?? seg, { vfn: o.vfn ?? vfn, skip, radial: o.radial ?? radial, faceColor: o.faceColor });
  };
  return { r, y0, y1, geom };
}

/** is (x, y) inside an opening (round: R about cy, cut flat at y0; arched: half width R, straight to cy, round above) */
export function inOpening(h, x, y, m = 0) {
  if (y < (h.y0 ?? -1e9) - 0.3) return false;
  if (h.arch) {
    if (Math.abs(x) > h.R + m) return false;
    if (y <= h.cy) return y >= (h.y0 ?? -1e9) - 0.3;
    return Math.hypot(x, (y - h.cy) / (h.ry ?? 1)) < h.R + m;
  }
  return Math.hypot(x, y - h.cy) < h.R + m;
}

// ---------------------------------------------------------------------------------------------
// openings: a deep frame band round a door or window, set into a stem's surface

/** the stem surface's depth (z in the opening's frame) at (x, y): sqrt(r(y)^2 - x^2) */
export const surfZ = (rFn, x, y) => Math.sqrt(Math.max(0.01, rFn(y) ** 2 - x * x));

/**
 * A frame band round an opening (round or arched), in the opening's frame (z outward): inner edge on the opening,
 * outer edge `w` wider; its front `proud` in front of the surface, its back at `back(x, y)` (the door's plane, or a
 * little under the surface). Returns the geometry (faces: front, the reveal inside the opening, the outer side).
 */
export function frameBand(h, rFn, { w = 0.16, proud = 0.07, back = null, n = 28, light = 0, rough = 0.02, seed = 0 } = {}) {
  const pts = outline(h, n);
  const tris = [];
  const O = [];
  for (let k = 0; k < pts.length; k++) {
    const [x, y, nx, ny] = pts[k];
    const jit = (vnoise(k * 0.7 + seed, seed * 1.3, 29) - 0.5) * 2 * rough;
    const xo = x + nx * (w + jit), yo = Math.max(h.y0 ?? -1e9, y + ny * (w + jit)) - (ny < -0.5 ? 0 : 0);
    const zf = Math.max(surfZ(rFn, x, y), surfZ(rFn, xo, yo)) + proud;
    const zb = back ? back(x, y) : surfZ(rFn, x, y) - 0.06;
    const zo = surfZ(rFn, xo, yo) - 0.08;
    O.push({ i: [x, y], o: [xo, yo], zf, zb, zo });
  }
  for (let k = 0; k < O.length - 1; k++) {
    const A = O[k], B = O[k + 1];
    const fiA = [A.i[0], A.i[1], A.zf], fiB = [B.i[0], B.i[1], B.zf], foA = [A.o[0], A.o[1], A.zf], foB = [B.o[0], B.o[1], B.zf];
    // the front (facing +z)
    quadTo(tris, fiA, foA, foB, fiB, [0, 0, 1]);
    // the reveal: from the front down to the back, facing in (towards the opening's centre)
    const cx = 0, cy = h.cy;
    const inA = [cx - A.i[0], cy - A.i[1], 0];
    quadTo(tris, fiA, fiB, [B.i[0], B.i[1], B.zb], [A.i[0], A.i[1], A.zb], inA);
    // the outer side: front down into the stem
    const outA = [A.o[0] - cx, A.o[1] - cy, 0];
    quadTo(tris, foA, foB, [B.o[0], B.o[1], B.zo], [A.o[0], A.o[1], A.zo], outA);
  }
  // flat feet where the band meets the ground (a door's)
  const g = triGeom(tris);
  return light ? vary(g, light) : g;
}
/** an opening's outline as [x, y, nx, ny] (outward normal in the plane), from one foot round to the other */
export function outline(h, n = 28) {
  const out = [];
  if (h.arch) {
    const ry = h.ry ?? 1;
    const y0 = h.y0 ?? 0;
    // up the left side, over the arch, down the right side
    const side = Math.max(2, Math.round(((h.cy - y0) / (h.R * Math.PI)) * n));
    for (let k = 0; k <= side; k++) out.push([-h.R, y0 + ((h.cy - y0) * k) / side, -1, 0]);
    for (let k = 1; k < n; k++) {
      const a = Math.PI - (Math.PI * k) / n;
      const nx = Math.cos(a) / 1, ny = Math.sin(a) / ry;
      const l = Math.hypot(nx, ny);
      out.push([h.R * Math.cos(a), h.cy + h.R * ry * Math.sin(a), nx / l, ny / l]);
    }
    for (let k = 0; k <= side; k++) out.push([h.R, h.cy + ((y0 - h.cy) * k) / side, 1, 0]);
    return out;
  }
  // a circle cut flat at y0 (if the cut crosses it), else a full ring
  const y0 = h.y0 ?? -1e9;
  let a0 = -Math.PI / 2, a1 = Math.PI * 1.5;
  if (h.cy - h.R < y0) {
    const s = Math.asin(clamp((y0 - h.cy) / h.R, -1, 1));
    a0 = Math.PI - s; // the left foot, going over the top to the right foot
    a1 = s + 2 * Math.PI;
    for (let k = 0; k <= n; k++) {
      const a = a0 - ((a0 - (s)) * k) / n;
      out.push([h.R * Math.cos(a), h.cy + h.R * Math.sin(a), Math.cos(a), Math.sin(a)]);
    }
    return out;
  }
  for (let k = 0; k <= n; k++) {
    const a = a0 + ((a1 - a0) * k) / n;
    out.push([h.R * Math.cos(a), h.cy + h.R * Math.sin(a), Math.cos(a), Math.sin(a)]);
  }
  return out;
}
/** push a quad (two triangles) facing roughly `out` */
export function quadTo(tris, a, b, c, d, out) {
  polyTo(tris, [a, b, c, d], out);
}
export function polyTo(tris, pts, out) {
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[0], b = pts[i], c = pts[i + 1];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.hypot(nx, ny, nz) < 1e-9) continue;
    if (nx * out[0] + ny * out[1] + nz * out[2] < 0) tris.push(a, c, b);
    else tris.push(a, b, c);
  }
}

/** a flat disc in the opening's plane conforming to the stem (glass, a door's backing): z = surf + dz */
export function conformDisc(h, rFn, dz, { n = 24, rings = 3, flat = null } = {}) {
  const pts = outline(h, n);
  const tris = [];
  const cx = 0, cy = h.arch ? (h.cy + (h.y0 ?? 0)) / 2 : h.cy;
  const Z = (x, y) => (flat !== null ? flat : surfZ(rFn, x, y) + dz);
  const closed = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-4;
  if (!closed) pts.push(pts[0]);
  for (let k = 0; k < pts.length - 1; k++) {
    let prevA = [cx, cy, Z(cx, cy)], prevB = prevA;
    for (let r = 1; r <= rings; r++) {
      const t = r / rings;
      const ax = cx + (pts[k][0] - cx) * t, ay = cy + (pts[k][1] - cy) * t;
      const bx = cx + (pts[k + 1][0] - cx) * t, by = cy + (pts[k + 1][1] - cy) * t;
      const A = [ax, ay, Z(ax, ay)], B = [bx, by, Z(bx, by)];
      polyTo(tris, [prevA, A, B, prevB], [0, 0, 1]);
      prevA = A;
      prevB = B;
    }
  }
  return triGeom(tris);
}

// ---------------------------------------------------------------------------------------------
// doors, windows and the small things by them (all in an opening's frame: x along the stem, y up, z out)

/**
 * A round plank door set deep in its frame. h = { R, cy, y0 } (round, flat foot) or { arch: true, R, cy, ry, y0 }.
 * Returns { z (the door's plane), knob, out (a point just outside, on the ground) }.
 */
export function plankDoor(p, M, h, rFn, { mat = M.plank, frame = M.twig, boards = 5, rng, knob = true, straps = true, peep = false, frameW = 0.17 } = {}) {
  const pts = outline(h, 24);
  let minS = Infinity;
  for (const [x, y] of pts) minS = Math.min(minS, surfZ(rFn, x, y));
  const zDoor = minS - 0.12;
  // the boards: vertical planks clipped to the outline
  const top = (x) => {
    if (h.arch) return Math.abs(x) >= h.R ? h.cy : h.cy + (h.ry ?? 1) * Math.sqrt(Math.max(0, h.R * h.R - x * x));
    return h.cy + Math.sqrt(Math.max(0, h.R * h.R - x * x));
  };
  const foot = (x) => (h.arch ? h.y0 : Math.max(h.y0 ?? -1e9, h.cy - Math.sqrt(Math.max(0, h.R * h.R - x * x))));
  const W = h.R * 2;
  const base = h.y0 !== undefined && h.y0 > -1e8 ? h.y0 : h.cy - h.R;
  for (let i = 0; i < boards; i++) {
    const x0 = -h.R + (W * i) / boards + 0.012, x1 = -h.R + (W * (i + 1)) / boards - 0.012;
    const xm = (x0 + x1) / 2;
    const xt = Math.abs(x0) > Math.abs(x1) ? x0 : x1;
    const yt = (top(xm) + top(xt)) / 2 - 0.01;
    const yb = Math.max(foot(xm), foot(xt));
    p.cube(mat, x0, yb, zDoor, x1, yt, zDoor + 0.07, (rng ? rng.float(-0.06, 0.06) : 0) + (i % 2 ? -0.03 : 0.03));
  }
  // a backing disc so no gap shows between the boards
  p.add(vary(conformDisc(h, rFn, 0, { flat: zDoor - 0.01 }), -0.2), mat);
  // straps (dark twig battens) and hinges
  if (straps) {
    for (const fy of h.arch ? [0.28, 0.72] : [0.32, 0.7]) {
      const yy = base + ((h.arch ? top(0) : h.cy + h.R) - base) * fy;
      let half = h.R;
      if (!h.arch || yy > h.cy) half = Math.sqrt(Math.max(0.01, h.R * h.R - ((yy - h.cy) / (h.arch ? h.ry ?? 1 : 1)) ** 2));
      p.cube(M.iron, -half + 0.05, yy - 0.045, zDoor + 0.07, half * 0.55, yy + 0.045, zDoor + 0.1, 0);
      p.add(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 6).rotateX(Math.PI / 2), M.iron, -half + 0.1, yy, zDoor + 0.11);
    }
  }
  // the frame
  p.add(frameBand(h, rFn, { w: frameW, proud: 0.08, back: () => zDoor + 0.02, light: -0.02, seed: h.R * 7 }), frame);
  // the seed knob: a sunflower seed, pointing up
  let kn = null;
  if (knob) {
    const kx = h.R * 0.55, ky = base + Math.min(0.78, (h.arch ? top(0) : h.cy + h.R) - base - 0.3);
    const s = new THREE.SphereGeometry(0.075, 6, 4).scale(0.75, 1.35, 0.55);
    p.add(tone(s, (x, y) => [0.05, Math.abs(x - kx) < 0.016 ? 1 : 0]), M.seed, kx, ky, zDoor + 0.13);
    kn = p.world(kx, ky, zDoor + 0.13);
  }
  if (peep) {
    // a little round peep window in the door
    const ph = { R: 0.16, cy: peep, y0: -1e9 };
    p.add(conformDisc(ph, () => 99, 0, { flat: zDoor + 0.075, n: 10, rings: 1 }), M.glass);
    p.add(new THREE.TorusGeometry(0.17, 0.035, 4, 12), M.twig, 0, peep, zDoor + 0.09);
  }
  return { z: zDoor, top: h.arch ? top(0) : h.cy + h.R };
}

/** a round window with a frame, a cross of glazing bars, a sill; returns { glass centre, sill top } in the frame */
export function roundWindow(p, M, h, rFn, { lit = true, bars = true, sill = true, frame = M.twig, sillMat = M.plank, open = false } = {}) {
  if (!open) p.add(conformDisc(h, rFn, 0.012, { n: 20, rings: 2 }), lit ? M.glass : M.glassDark);
  p.add(frameBand(h, rFn, { w: Math.max(0.09, h.R * 0.24), proud: 0.08, light: 0.02, seed: h.cy * 5 + h.R }), frame);
  const zc = surfZ(rFn, 0, h.cy);
  if (bars && !open) {
    p.cube(frame, -h.R, h.cy - 0.025, zc + 0.01, h.R, h.cy + 0.025, zc + 0.05, -0.04);
    p.cube(frame, -0.025, h.cy - h.R, zc + 0.01, 0.025, h.cy + h.R, zc + 0.05, -0.04);
  }
  let s = null;
  if (sill) {
    const sw = h.R * 0.85 + 0.12;
    const yS = h.cy - h.R - 0.06;
    const zs = surfZ(rFn, 0, yS);
    p.cube(sillMat, -sw, yS - 0.09, zs - 0.12, sw, yS, zs + 0.2, 0.06);
    s = { y: yS, z: zs + 0.04, w: sw * 2 };
  }
  return { z: zc, sill: s };
}

/** a flower box on a sill (in the frame), its top at y, centred at z: plank box, leaves, little flower heads */
export function flowerBox(p, M, { y, z, w = 0.8, rng, kinds = ['petalRed', 'petalYel', 'petalWht'] }) {
  p.cube(M.plank, -w / 2, y, z - 0.1, w / 2, y + 0.18, z + 0.12, -0.04);
  const n = Math.round(w / 0.13);
  const gem = new THREE.OctahedronGeometry(0.075, 0);
  const lf = new THREE.TetrahedronGeometry(0.1, 0);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.07 + ((w - 0.14) * i) / Math.max(1, n - 1);
    p.add(vary(lf.clone(), rng.float(-0.1, 0.1)), M.leafGreen, x + rng.float(-0.03, 0.03), y + 0.2, z + rng.float(-0.04, 0.04), rng.float(0, 6));
    if (i % 2 === 0 || rng.chance(0.4)) p.add(gem, M[rng.pick(kinds)], x + rng.float(-0.03, 0.03), y + 0.29 + rng.float(0, 0.06), z + rng.float(-0.05, 0.05), rng.float(0, 3));
  }
  return { x: 0, y: y + 0.3, z };
}

/**
 * a lantern hook by a door (in the frame, its foot on the stem surface at (x, y)): a bent twig bracket and a glow-worm
 * lantern hanging from it. Returns the bead's centre in the frame.
 */
export function lanternHook(p, M, rFn, { x, y, out = 0.48 }) {
  const z0 = surfZ(rFn, x, y) - 0.04;
  p.rod(M.twig, [x, y - 0.18, z0], [x, y + 0.08, z0 + 0.05], 0.045, 5, 0.02);
  p.rod(M.twig, [x, y + 0.06, z0 + 0.02], [x, y + 0.02, z0 + out], 0.04, 5, 0.04);
  p.rod(M.twig, [x, y + 0.02, z0 + out], [x, y - 0.06, z0 + out + 0.04], 0.03, 4, 0.0);
  // the lantern: a little cage of twig ribs round a glass bead, a cap on top
  const cy = y - 0.3, cz = z0 + out + 0.02;
  p.rod(M.iron, [x, y - 0.06, cz], [x, cy + 0.17, cz], 0.012, 3);
  p.add(new THREE.ConeGeometry(0.13, 0.09, 6), M.twig, x, cy + 0.17, cz);
  // the bead hangs bare under its cap (cage ribs read as two dark eyes on the glow at play zoom); it is drawn apart
  // from the house (buildings.js: one instanced draw, or props' lanterns once they take the door lanterns over, so the
  // lamplighter can light and snuff each one)
  p.add(new THREE.CylinderGeometry(0.07, 0.04, 0.05, 6), M.twig, x, cy - 0.15, cz);
  return [x, cy, cz];
}

/** a step of flat pebbles and a straw mat in front of a door (frame: the door's plane at zDoor, ground at gy) */
export function doorstep(p, M, rng, { zFront, w = 1.2, gy = 0, mat = true, stones = 3 }) {
  for (let i = 0; i < stones; i++) {
    const r = rng.float(0.32, 0.5) * (w / 1.2);
    const g = pebbleGeom(r, rng.int(1, 900), 0.28);
    const x = (i - (stones - 1) / 2) * w * 0.52 + rng.float(-0.08, 0.08);
    p.add(vary(g, rng.float(-0.08, 0.08)), M.pebble, x, gy - 0.02, zFront + 0.42 + rng.float(-0.06, 0.12) + Math.abs(x) * -0.15, rng.float(0, 6));
  }
  if (mat) {
    const g = new THREE.BoxGeometry(w * 0.78, 0.035, 0.55);
    p.add(vary(g, rng.float(-0.04, 0.04)), M.straw, 0, gy + 0.11, zFront + 0.38, rng.float(-0.06, 0.06));
  }
}

/** a flat rounded pebble */
export function pebbleGeom(r, seed, squash = 0.35) {
  return lump(r, { detail: 1, squash, seed, amt: 0.18 });
}

/**
 * A twig chimney through a cap: a hollow twig from below the cap surface up past it at a little lean, a node ring,
 * an open dark top. (base: a point under the cap surface, in the frame.) Returns the smoke point (frame).
 */
export function twigChimney(p, M, base, { h = 1.4, r = 0.2, lean = [0.08, 0.05], rng }) {
  const top = [base[0] + lean[0] * h, base[1] + h, base[2] + lean[1] * h];
  p.rod(M.twig, base, top, r, 7, 0.02, r * 0.92);
  // a node ring and a rim
  const mid = [base[0] + (top[0] - base[0]) * 0.62, base[1] + (top[1] - base[1]) * 0.62, base[2] + (top[2] - base[2]) * 0.62];
  p.add(new THREE.TorusGeometry(r * 0.98, 0.04, 4, 8).rotateX(Math.PI / 2), M.twig, mid[0], mid[1], mid[2]);
  p.add(new THREE.TorusGeometry(r * 0.92, 0.05, 4, 8).rotateX(Math.PI / 2), M.twig, top[0], top[1] - 0.02, top[2]);
  p.add(new THREE.CircleGeometry(r * 0.85, 7).rotateX(-Math.PI / 2), M.furrow, top[0], top[1] - 0.04, top[2]);
  // a little bud on the side
  if (rng) p.rod(M.twig, mid, [mid[0] + 0.25, mid[1] + 0.18, mid[2] + 0.05], 0.05, 4, 0.05, 0.02);
  return [top[0], top[1] + 0.05, top[2]];
}

/**
 * A fallen leaf (beech or oak), 1.1 to 1.6 m: a grid along the midrib, laid on a surface by place(lx, ly) -> {p, n}
 * (lx metres along the leaf from its stalk, ly across). Returns the geometry (coloured: the midrib a touch darker).
 */
export function leafGeom(len, wid, kind, place, { curl = 0.12, seed = 0, gold = 0 } = {}) {
  const nu = 8, nv = 4;
  const tris = [];
  const col = [];
  const P = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    let w = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.04)), 0.75) * wid * 0.5;
    if (kind === 'oak') w *= 0.78 + 0.32 * Math.abs(Math.sin(u * Math.PI * 4.5));
    const row = [];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv * 2 - 1;
      const lx = u * len, ly = v * w;
      const s = place(lx, ly);
      const lift = curl * v * v + 0.03 + 0.04 * Math.sin(u * 7 + seed);
      row.push([s.p[0] + s.n[0] * lift, s.p[1] + s.n[1] * lift, s.p[2] + s.n[2] * lift, Math.abs(v)]);
    }
    P.push(row);
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = P[i][j], b = P[i + 1][j], c = P[i + 1][j + 1], d = P[i][j + 1];
      tris.push(a.slice(0, 3), b.slice(0, 3), c.slice(0, 3), a.slice(0, 3), c.slice(0, 3), d.slice(0, 3));
      for (const q of [a, b, c, a, c, d]) col.push(q[3] < 0.3 ? -0.1 : 0.04 * Math.sin(i + j), gold);
    }
  }
  const g = triGeom(tris);
  const c = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < col.length / 2; i++) {
    c[i * 3] = 0.5 + col[i * 2];
    c[i * 3 + 1] = col[i * 2 + 1];
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

/** a twig bench: a split-twig seat on two stub legs (frame: centred, seat along x) */
export function bench(p, M, { w = 1.5, h = 0.48 } = {}) {
  p.rod(M.twig, [-w / 2, h, 0], [w / 2, h, 0], 0.12, 6, 0.04);
  p.cube(M.plank, -w / 2 + 0.05, h + 0.06, -0.12, w / 2 - 0.05, h + 0.12, 0.12, 0.06);
  for (const x of [-w / 2 + 0.22, w / 2 - 0.22]) {
    p.rod(M.twig, [x - 0.08, -0.05, -0.12], [x, h - 0.04, 0], 0.06, 5, -0.04);
    p.rod(M.twig, [x + 0.08, -0.05, 0.12], [x, h - 0.04, 0], 0.06, 5, -0.06);
  }
}

/** the ground under a point (world) */
export const groundY = (x, z) => L.height(x, z);

export { U, clamp };
