import * as THREE from 'three';
import { U, enableWood } from '../../engine/material.js';
import { rampLinear } from '../../engine/palette.js';
import { CANOPY_U } from '../../engine/canopy.js';
import { WOOD_U, installWoodComposite } from '../../engine/shaders.js';
import { smoothstep, clamp, lerp, vnoise } from '../../engine/noise.js';
import { Lightning } from '../homestead/sky-fx.js';
import { woodClouds, woodSea, CLOUD_U, SkyGround } from './sky-clouds.js';
import { WoodAir } from './sky-air.js';
import { FallingLeaves } from './sky-leaves.js';
import './sky-ramps.js';
import { WOOD_KEYS, woodKey, LAMP_LOOK, LAMP_FILL, WOOD_WEATHER, WOOD_DEPTH, WOOD_LAIR } from './sky-keys.js';
import { makeFill } from './sky-warm.js';

// Tiny Wood's sky, light and weather (docs/tinywood/DESIGN.md sections 6 and 8; docs/tinywood/sky.md):
//   - the cloud sea under the clod (Homestead's, warm and soft) and clouds drifting past beside it at its level;
//   - the canopy, this world's light: an unseen forest far above, shown as dappled leaf shadow drifting over the whole
//     clod (engine/canopy.js, in every material's sun term): clusters and gaps, warm sun coins in the shade, pools
//     where the canopy opens, and a few big gaps the morning beams come down through;
//   - sunbeams: in the morning, in fog and at the finale (sky.beams(k)), dithered shafts slanting down from the upper
//     left through the haze (the wood composite, engine/shaders.js), with pollen motes glinting in them;
//   - the low mist lying in the grass at dawn and in fog ("Morning mist"), lit where a beam crosses it;
//   - weather at mouse size: big raindrops as long streaks with 0.5 m splashes on the ground, caps and leaves; the
//     thunderstorm's gusts rolling across the grass, its lightning and heavier drops; big slow snowflakes;
//   - big oak and beech leaves tumbling down all autumn (a few in the other seasons), dandelion seeds drifting by;
//   - night: stars, a big soft moon, a deep teal night with the moss still readable;
//   - one wind for everyone: sky.wind (also world.wind), with gust fronts that the grass shows rolling past;
//   - the finale and the eggs: sky.beams(k), sky.seedStorm(k), sky.rainbow(k).
// Everything that falls or drifts spawns round the view, so the cost stays flat wherever the camera goes.

const DEG = Math.PI / 180;
const lin = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return new THREE.Vector3(f(((n >> 16) & 255) / 255), f(((n >> 8) & 255) / 255), f((n & 255) / 255));
};

// ---- the canopy's light (a multiply on env's tints: the whole clod lies under the forest) ----
// by day the sun through the gaps is a warm gold and the shade under the leaves a cool green (the light the leaves let
// through); a little of it at dawn and dusk; at night the moonlight keeps env's teal
const SUN_WARM = new THREE.Vector3(1.13, 1.05, 0.84);
const SHADE_GREEN = new THREE.Vector3(0.9, 0.98, 0.94);
// at night the moonlight leans a deeper teal
const NIGHT_TEAL = new THREE.Vector3(0.86, 1.0, 1.14);
// ---- the gloom (Daniel, Nov 30, DESIGN section 14: the mood of an old dark wood) ----
// An old, dense forest: little light reaches the floor. Most of the ground lies in a deep, cool green shade, and the
// light that does get through comes as a few strong warm shafts on the places that matter (the hamlet's green, the
// stump's top, the fairy ring, Mossrock's lookout) and as small scattered flecks, so the clearings read as precious.
// Gloom with intent, not mud: the shade goes down in the ramps' own darker tones (less sky light, so the tone index
// drops) and a cool tint, while the gaps get a stronger warm sun, and the hamlet's windows and lanterns stay lit by day
// as warm islands. sky.off.gloom = true shows polish round 1's sunny wood (A/B checks).
const GLOOM = {
  // the canopy's blotches' share of the ground by day (polish 1: 0.16, a third; past 1 they close over everything and
  // only the flecks, the coins and the beams' pools let the sun through)
  share: 1.5,
  // the shade under the leaves: darker and cool (a deep green-teal), on top of env's shade
  shade: new THREE.Vector3(0.5, 0.6, 0.64),
  // the sun through the gaps: strong and warm (the beams' pools and the flecks)
  sun: new THREE.Vector3(1.22, 1.08, 0.8),
  // env's sky light (the ambient that lifts the shade's tone)
  sky: 0.92,
  // windows and lanterns by day under the canopy (0 off .. 1 night)
  lampsDay: 0.42,
  // the whole picture's saturation (the greens are muted more, in the wood composite's grade)
  sat: 0.95,
  // the sky over the cloud sea and the sea itself: a greyer, darker, cooler air
  skyGain: new THREE.Vector3(0.58, 0.64, 0.67),
  skyGrey: 0.6,
  cloudGain: new THREE.Vector3(0.7, 0.75, 0.76),
  // how much of the sunrise's and sunset's gold the sea's tops take (polish 1: all)
  sunset: 0.45,
  // at night: the shade a little deeper still
  nightShade: 0.86,
  // the canopy's blotches' size (m; polish 1: 7.5) and the sun coins' share in the deep shade (polish 1: 0.32)
  blotch: 7.5,
  coins: 0.55,
  // the leaf clusters (the flecks between them): their size (m; polish 1: 2.6) and weight in the field (0.26), and
  // how strongly the broad field gathers the flecks into thinner stretches of canopy (0.08)
  leaf: 2.6,
  leafW: 0.26,
  thin: 0.1,
  // the flecks of sun between the leaves (the gloom's own field): their share (0 none .. 1 about half the ground in
  // the thinnest stretches) and size (m)
  flecks: 0.9,
  fleckSize: 1.3,
  // how much more of the flecks fall on the trails (the light finds the paths: they read in the deep shade)
  pathFlecks: 0.12,
  // the shafts' light and their pools' warm lift (times polish 1's)
  beamGain: 1.45,
  poolGain: 1.7,
  // extra mist height per metre the floor lies under the heart (Glowcap Hollow, 12 m down: about 0.8 m more)
  mistPool: 0.04,
  // the mist's colour in the shade (times polish 1's)
  mistDim: 0.72,
  // the green grade (the wood composite): y how far greens turn towards blue-green, z the chroma they keep, w the
  // darkest shade's cool
  grade: new THREE.Vector4(1, 0.24, 0.78, 1),
  // (look round 3 fixer 3) the same at night: the greens turn further to a cold blue-green and lose more chroma, the
  // darkest shade leans to a blue-black (it was a dark teal over half the frame)
  gradeN: new THREE.Vector4(1, 0.6, 0.6, 3),
};
// the beams: one level of light (linear, added: a warm pale gold), at dusk a deeper amber
const BEAM_DAY = lin('#2a2313');
const BEAM_DUSK = lin('#33200d');
// the mist: in the shade a pale cool grey-green, lit by a beam a warm cream; at night a moonlit blue-grey
const MIST_SHADE = lin('#a9b8b6');
const MIST_LIT = lin('#e3d6b2');
const MIST_NIGHT = lin('#3a4b56');
const MIST_NIGHT_LIT = lin('#55666e');
// the moon's face and halo
const MOON_FACE = lin('#efe8d2');
const MOON_HALO = lin('#2a3650');
// gust fronts (the grass, the web, the laundry and the bee): spacing (m), travel (m/s), extra bend, sharpness
const GUSTS = {
  calm: { spacing: 52, speed: 3.2, bend: 0.12, sharp: 2 },
  rain: { spacing: 40, speed: 6, bend: 0.4, sharp: 2.5 },
  storm: { spacing: 32, speed: 10.5, bend: 1.05, sharp: 3.2 },
};

export async function build(ctx) {
  const { scene, rig, env, engine, world, layout: L } = ctx;
  const t0 = performance.now();
  if (!L || typeof L.height !== 'function') throw new Error('[sky] needs the plan (ctx.layout)');

  // the wood's options in every material (the canopy's dapples, the gust fronts) and the wood composite (the beams, the
  // mist in the grass, the big moon, the rainbow)
  enableWood();
  installWoodComposite(engine);
  const G = new SkyGround(L);
  const clouds = woodClouds({ scene, G });
  // the puddle's overflow trickles off the rim (water): a heap of cloud stays put under it
  const anchors = [];
  {
    const w = ctx.modules?.water;
    const tr = w?.trickle || w?.anchors?.trickle;
    const fx = tr?.foot?.x ?? tr?.x, fz = tr?.foot?.z ?? tr?.z;
    if (Number.isFinite(fx) && Number.isFinite(fz)) {
      const a = Math.atan2(fz - G.cz, fx - G.cx);
      const r = G.rimRadius(a) + 6;
      anchors.push({ x: G.cx + Math.cos(a) * r, z: G.cz + Math.sin(a) * r });
    }
  }
  const sea = woodSea({ scene, anchors });
  // (the gloom) a coarse map of the whole landmass (about 1.1 m a cell): R the floor under the mist (each cell the
  // lowest ground round it, softened), so the mist lies on the ground's own height, pools in Glowcap Hollow and leaves
  // the heights clear; G how near a trail, so more of the canopy's flecks fall on the paths and they read in the shade
  {
    const tb = performance.now();
    const D = L.WORLD_DISC || { x: 27, z: -6, r: 110 };
    const N = 200, size = D.r * 2, x0 = D.x - D.r, z0 = D.z - D.r, cell = size / N, base = -24;
    const raw = new Float32Array(N * N).fill(0.1), path = new Float32Array(N * N), zone = new Float32Array(N * N);
    // (look round 3 fixer 3) B: the lair's mask (the glowcap lobe, Glowcap Hollow and the cave): the composite's zone
    const lairEdge = L.LOBES?.glowcap?.edge?.bind(L.LOBES.glowcap);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
      if (Math.hypot(x - D.x, z - D.z) > D.r + 2) continue;
      const y = L.height(x, z);
      raw[j * N + i] = Number.isFinite(y) && y > -30 ? y : 0.1;
      if (lairEdge) zone[j * N + i] = smoothstep(WOOD_LAIR.edge[0], WOOD_LAIR.edge[1], lairEdge(x, z));
      if (L.pathAt) {
        const p = L.pathAt(x, z);
        if (p && Number.isFinite(p.d)) path[j * N + i] = 1 - smoothstep(p.w - 0.4, p.w + 0.9, p.d);
      }
    }
    // the floor: the lowest ground within about 1.5 m, then a 5 x 5 box (about 4 m) to soften it
    const lo = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let m = Infinity;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) m = Math.min(m, raw[Math.min(N - 1, Math.max(0, j + b)) * N + Math.min(N - 1, Math.max(0, i + a))]);
      lo[j * N + i] = m;
    }
    const data = new Uint8Array(N * N * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let sum = 0, n = 0;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
        sum += lo[Math.min(N - 1, Math.max(0, j + b)) * N + Math.min(N - 1, Math.max(0, i + a))];
        n++;
      }
      const k = (j * N + i) * 4;
      data[k] = Math.round(clamp((sum / n - base) / 64) * 255);
      data[k + 1] = Math.round(clamp(path[j * N + i]) * 255);
      data[k + 2] = Math.round(clamp(zone[j * N + i]) * 255);
      data[k + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    WOOD_U.uWdFloor.value = tex;
    WOOD_U.uWdFloorP.value.set(x0, z0, 1 / size, base);
    CANOPY_U.uCanopyMap.value = tex;
    CANOPY_U.uCanopyMapP.value.set(x0, z0, 1 / size, 0);
    console.info(`[sky] ground map ${N} x ${N} in ${Math.round(performance.now() - tb)} ms`);
  }
  // (look round 3 fixer 2) the lamp fill: a baked wide weak lamp round every lit source (sky-warm.js)
  const fill = makeFill({ engine, L });
  const bolt = new Lightning({ scene, engine, L });
  const air = new WoodAir({ scene, G, L, world, engine });
  const leaves = new FallingLeaves({ scene, G, L });
  leaves.tops = air.tops;
  // the tops map now (every module that stands on the clod has built; the heroes come after)
  try {
    air.tops.render();
  } catch (e) {
    console.warn('[sky] tops map failed', e);
  }

  // ---- per-frame view and weather state (reused objects, no allocations per frame) ----
  const view = { T: new THREE.Vector3(), right: new THREE.Vector3(), fg: new THREE.Vector3(), HW: 20, HH: 12, ppu: 15, wind: new THREE.Vector2(1, 0), active: true, sinE: 0.5, cosE: 0.866 };
  const W = { coverage: 0.22, land: 0, grey: 0, scale: 1, clear: 1, cloudy: 0, rain: 0, storm: 0, fog: 0, snow: 0, wet: 0, day: 1, night: 0, dawn: 0, dusk: 0 };

  // ---- the wind: one for everyone (grass, ferns, the web, the laundry, the bee, the leaves and seeds) ----
  const gustNow = { spacing: 52, speed: 3.2, bend: 0.12, sharp: 2 };
  const wind = {
    /** where the wind blows to: a unit vector in xz (y 0); env's wind */
    dir: new THREE.Vector3(1, 0, 0),
    /** env's wind strength now: about 0.12 Morning mist, 0.32 Sunny, 0.42 Snow, 0.5 Overcast, 0.65 Rain, 1 Thunderstorm */
    base: 0.32,
    /** the gust now, 0..1 (slow swells, stronger and more often in the thunderstorm) */
    gust: 0,
    /** the thunderstorm's weight now, 0..1 */
    storm: 0,
    /** how far the gust fronts have travelled downwind (m); see front() */
    travel: 0,
    /** how strong it blows at height y (world metres): about 0.75x the base on the moss, 1.3x at the grass tops and the
     *  stump's top, up to 1.8x in a gust. About 0.1 (still mist) to 2.4 (a storm gust at the top); 1 is strong */
    strength(y = 0) {
      const t = clamp(y / 11);
      return this.base * (0.75 + 0.55 * t * t * (3 - 2 * t)) * (1 + 0.8 * this.gust);
    },
    /** the gust front at (x, z), 0..1: bands of stronger wind rolling downwind across the clod (the grass shows them:
     *  the material's uGustW is the same function) */
    front(x, z) {
      const d = this.dir;
      const a = (x * d.x + z * d.z - this.travel) / gustNow.spacing + 0.12 * Math.sin((-x * d.z + z * d.x) * 0.06);
      return Math.pow(0.5 + 0.5 * Math.sin(a * Math.PI * 2), gustNow.sharp);
    },
    /** the wind at a point as a vector (dir x strength there, the gust fronts and a little unevenness); fills out (a
     *  Vector3 or any { x, y, z }) */
    at(x, y, z, out = new THREE.Vector3()) {
      const k = this.strength(y) * (0.82 + 0.36 * vnoise(x * 0.05 + env.time * 0.4 * this.dir.x, z * 0.05 + env.time * 0.4 * this.dir.z, 17)) * (1 + gustNow.bend * 1.2 * this.front(x, z));
      // (out may be any { x, y, z }: filled field by field, nothing allocated)
      out.x = this.dir.x * k;
      out.y = 0;
      out.z = this.dir.z * k;
      return out;
    },
  };
  if (world) world.wind = wind;
  let gustWas = 0;

  // ---- the canopy, the beams, the mist, the seed storm, the rainbow ----
  const canopy = { drift: 0, k: 1 };
  // the canopy's few big gaps (polish 1, the critic's M4): three to five beams on the whole clod, each landing on a
  // place it lights as a warm pool of sun (irregular sizes; the pool is laid where the key light through the gap meets
  // y 0, worked out every frame from the spot itself, so it stays on the spot whatever the hour and the turn). A sixth
  // slot is the story's: focusBeam(x, y, z, r) eases one onto any spot (the launch), unfocusBeam() lets it go
  const at = (x, z, y) => ({ x, z, y: y ?? (L.height(x, z) || 0) });
  // (the gloom, Nov 30) four shafts, each on a place the light makes precious: the hamlet's green, the fairy ring, the
  // stump's top and Mossrock's lookout (the lizard's warm top). The rest of the wood gets only the scattered flecks
  const mrTop = L.SITES?.mrTop;
  const beamSpots = [
    { ...at(L.SITES?.green?.x ?? 15.5, L.SITES?.green?.z ?? 14), r: 4.3, k: 1 },
    { ...at(L.SITES?.fairyRing?.x ?? -2, L.SITES?.fairyRing?.z ?? -6), r: 3.6, k: 0.95 },
    { ...at(L.SITES?.stump?.x ?? -16, L.SITES?.stump?.z ?? -22, L.STUMP?.top ?? L.SITES?.stump?.top ?? 10.5), r: 3.6, k: 0.95 },
    ...(mrTop ? [{ ...at(mrTop.x, mrTop.z, mrTop.y), r: 3.8, k: 0.9 }] : []),
  ];
  const focus = { x: 0, y: 0, z: 0, r: 3.5, k: 0, goal: 0, rate: 0.5 };
  const beam = { goal: 0, k: 0, rate: 0.5, shown: 0, auto: true };
  const storm = { goal: 0, k: 0, rate: 0.25 };
  const bow = { goal: 0, k: 0, rate: 0.4, auto: 0, rainTime: 0 };
  const ease = (o, dt, cut) => {
    if (cut || !Number.isFinite(o.rate)) o.k = o.goal;
    else o.k += Math.sign(o.goal - o.k) * Math.min(Math.abs(o.goal - o.k), dt * o.rate);
  };

  function readView() {
    const a = rig.azimuth * DEG;
    const e = rig.elevation * DEG;
    view.T.copy(rig.target);
    view.right.set(Math.cos(a), 0, -Math.sin(a));
    view.fg.set(-Math.sin(a), 0, -Math.cos(a));
    view.sinE = Math.sin(e);
    view.cosE = Math.cos(e);
    view.ppu = rig.ppu;
    view.HW = engine.low.w / 2 / rig.ppu;
    view.HH = engine.low.h / 2 / rig.ppu;
    view.active = rig.ppu > 7;
    view.wind.copy(env.wind);
  }

  function readWeather() {
    const w = env.weights;
    W.clear = w.clear; W.cloudy = w.cloudy; W.rain = w.rain; W.storm = w.storm; W.fog = w.fog; W.snow = w.snow;
    // ring clouds beside the clod by coverage; none over it (it lies under the canopy)
    W.coverage = 0.38 * w.clear + 0.6 * w.cloudy + 0.75 * w.rain + 0.9 * w.storm + 0.12 * w.fog + 0.55 * w.snow;
    W.land = 0;
    W.grey = 0.36 * w.cloudy + 1.05 * w.rain + 1.85 * w.storm + 0.45 * w.fog + 0.5 * w.snow;
    W.scale = 1 + 0.06 * w.cloudy + 0.2 * w.rain + 0.3 * w.storm + 0.1 * w.snow;
    W.wet = w.rain + w.storm;
    const h = env.hour;
    W.day = smoothstep(5.6, 7.2, h) * (1 - smoothstep(18.4, 19.8, h));
    W.night = clamp(1 - smoothstep(4.9, 6.5, h) + smoothstep(19.0, 20.6, h));
    W.dawn = smoothstep(4.8, 5.8, h) * (1 - smoothstep(8.6, 10.2, h));
    W.dusk = smoothstep(16.6, 17.6, h) * (1 - smoothstep(19.4, 20.2, h));
  }

  readView();
  readWeather();
  const lastT = new THREE.Vector3().copy(rig.target);
  let lastPPU = rig.ppu, lastAz = rig.azimuth, lastHour = env.hour;
  env.cloudOffsetOwned = true;
  const tmpV = new THREE.Vector3(), wxS = new THREE.Vector3(), wxU = new THREE.Vector3();
  const WX_IDS = ['clear', 'cloudy', 'rain', 'storm', 'fog', 'snow'];
  let wxVeil = 1;
  // (look round 3 fixer 3) the weathers' own pictures (WOOD_WEATHER grade, sat, air, flat, deep), blended by env's
  // weights, by day and at night; filled once a frame by wxMix()
  const WXM = { grade: new THREE.Vector3(1, 1, 1), sat: 1, air: new THREE.Vector3(), airK: 0, flat: 0, deep: 1 };
  function wxMix(night) {
    const WX = WOOD_WEATHER;
    let sum = 0, ak = 0;
    WXM.grade.set(0, 0, 0); WXM.air.set(0, 0, 0);
    WXM.sat = 0; WXM.flat = 0; WXM.deep = 0;
    for (const id of WX_IDS) {
      const w = W[id] || 0;
      if (w <= 0) continue;
      const o = WX[id], g = o.grade || [1, 1, 1], gn = o.gradeN || g;
      WXM.grade.x += lerp(g[0], gn[0], night) * w; WXM.grade.y += lerp(g[1], gn[1], night) * w; WXM.grade.z += lerp(g[2], gn[2], night) * w;
      WXM.sat += lerp(o.sat ?? 1, o.satN ?? o.sat ?? 1, night) * w;
      WXM.flat += (o.flat || 0) * w;
      WXM.deep += (o.deep ?? 1) * w;
      if (o.air) {
        const a = o.air, an = o.airN || a;
        WXM.air.x += lerp(a[0], an[0], night) * w; WXM.air.y += lerp(a[1], an[1], night) * w; WXM.air.z += lerp(a[2], an[2], night) * w;
        ak += w;
      }
      sum += w;
    }
    if (sum > 1e-3) {
      WXM.grade.multiplyScalar(1 / sum);
      WXM.sat /= sum; WXM.flat /= sum; WXM.deep /= sum;
    } else {
      WXM.grade.set(1, 1, 1);
      WXM.sat = 1; WXM.flat = 0; WXM.deep = 1;
    }
    if (ak > 1e-3) WXM.air.multiplyScalar(1 / ak);
    WXM.airK = sum > 1e-3 ? ak / sum : 0;
    return WXM;
  }

  // Is the whole view the clod's top? (Homestead's sea skip, ARCHITECTURE.md "The cloud sea and the fog".)
  const SEA_SLACK = 0.5;
  const seaKey = { x: NaN, z: NaN, y: NaN, ppu: 0, az: 0, w: 0, h: 0, hidden: false, lo: 0, hi: 0 };
  const rayTop = G.hi + 16, rayBot = G.min - 2;
  function rayLands(sx, sy) {
    const { T, right, fg, sinE, cosE } = view;
    for (let y = rayTop; y >= rayBot; y -= 0.75) {
      const D = (sy - cosE * (y - T.y)) / sinE;
      const x = T.x + right.x * sx + fg.x * D, z = T.z + right.z * sx + fg.z * D;
      const gy = G.surfaceAt(x, z);
      if (gy >= y) return gy > -40 && G.inside(x, z) > 1.5;
    }
    return false;
  }
  function seaHidden(clip) {
    clip.set(-1e9, 1e9);
    if (rig.ppu < 7) return false;
    const k = seaKey, T = rig.target;
    const slid = Math.hypot(T.x - k.x, T.y - k.y, T.z - k.z);
    if (!(slid < SEA_SLACK && k.ppu === rig.ppu && k.az === rig.azimuth && k.w === engine.low.w && k.h === engine.low.h)) {
      k.x = T.x; k.z = T.z; k.y = T.y; k.ppu = rig.ppu; k.az = rig.azimuth; k.w = engine.low.w; k.h = engine.low.h;
      const hw = view.HW + 2, hh = view.HH + 2;
      const n = Math.max(8, Math.ceil((2 * hw) / 2));
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i <= n; i++) {
        const sx = -hw + (2 * hw * i) / n;
        if (!rayLands(sx, hh) || !rayLands(sx, -hh)) {
          lo = Math.min(lo, sx);
          hi = sx;
        }
      }
      k.hidden = lo > hi;
      const st = (2 * hw) / n;
      k.lo = lo - st;
      k.hi = hi + st;
    }
    if (k.hidden) return true;
    const dx = (T.x - k.x) * view.right.x + (T.z - k.z) * view.right.z;
    const c = engine.low.w / 2;
    clip.set(c + (k.lo - dx - SEA_SLACK) * rig.ppu - 2, c + (k.hi - dx + SEA_SLACK) * rig.ppu + 2);
    return false;
  }

  // Where the cloud bank's top lies on the screen (0..1 up from the bottom): the highest point of the sea's billows along
  // the view's forward line through the target (the Monastery's bankTop: the billows top out about y -46.5 and sink 40
  // m towards the sea's edge, as its vertex shader does). Recomputed only when the view changes. The moon rises just
  // over it, half behind the billows when there is little sky
  const BANK_Y = -50;
  const bankKey = { x: NaN, z: NaN, y: NaN, ppu: 0, az: 0, h: 0, v: 0.6 };
  function bankTop() {
    const k = bankKey, T = rig.target;
    if (k.x === T.x && k.z === T.z && k.y === T.y && k.ppu === rig.ppu && k.az === rig.azimuth && k.h === engine.low.h) return k.v;
    k.x = T.x; k.z = T.z; k.y = T.y; k.ppu = rig.ppu; k.az = rig.azimuth; k.h = engine.low.h;
    const R = sea.R || 265;
    const { fg, sinE, cosE } = view;
    let best = -Infinity;
    for (let t = -R; t <= 2 * R; t += 4) {
      const x = T.x + fg.x * t, z = T.z + fg.z * t;
      const d = Math.hypot(x, z);
      if (d > R * 0.98) continue;
      const far = smoothstep(R * 0.7, R * 0.98, d);
      const u = t * sinE + (BANK_Y - 40 * far - T.y) * cosE;
      if (u > best) best = u;
    }
    k.v = Number.isFinite(best) ? 0.5 + (best * rig.ppu) / engine.low.h : 0.5;
    return k.v;
  }

  // the storm: env flashes the whole picture, we draw the bolt
  env.on((type) => {
    if (type === 'lightning') bolt.strike(view);
  });

  // the air's settings for the particles (filled every step)
  const AIR = { view, wind, time: 0, area: 1, rain: 0, storm: 0, snow: 0, motes: 0, seeds: 0, seedStorm: 0, day: 1, night: 0, sun: 1, beam: 0, ppu: 15 };

  /** how strong the beams are by themselves: mornings, fog by day, a little at dusk and at noon; none under grey skies */
  function beamAuto() {
    const h = env.hour;
    const g = api.off.gloom ? 0 : 1;
    const morning = smoothstep(5.3, 6.3, h) * (1 - smoothstep(9.2, 10.8, h));
    // (the gloom) the shafts stand all day: the few ways the light gets down to the floor
    const noon = lerp(0.18, 0.78, g) * smoothstep(9.5, 11, h) * (1 - smoothstep(15, 16.5, h));
    const dusk = lerp(0.4, 0.8, g) * smoothstep(lerp(16.4, 14.8, g), lerp(17.4, 16.4, g), h) * (1 - smoothstep(18.9, 19.6, h));
    const sunUp = smoothstep(5.2, 6.0, h) * (1 - smoothstep(19.0, 19.7, h));
    const clearK = clamp(1 - 2.2 * (0.36 * W.cloudy + 1.05 * W.rain + 1.85 * W.storm + 0.5 * W.snow));
    return Math.max(Math.max(morning, noon, dusk) * clearK, W.fog * sunUp * 0.95);
  }
  /** the low mist in the grass: dawn, fog, after rain, a little at night */
  function mistAuto() {
    const h = env.hour;
    const dawn = smoothstep(4.4, 5.6, h) * (1 - smoothstep(7.8, 9.6, h));
    const night = Math.max(smoothstep(19.6, 21.5, h), 1 - smoothstep(3.6, 5.0, h));
    // (the gloom) a thin mist hangs low in the grass all day, thicker at dusk and in the hollows (the composite lays it
    // on the ground's own height, so it pools where the floor is low)
    const g = api.off.gloom ? 0 : 1;
    const day = g * (0.22 + 0.16 * smoothstep(16, 18.5, h)) * (1 - W.rain - W.storm);
    return clamp(Math.max(dawn * 0.75, night * lerp(0.3, 0.42, g), day) + W.fog * 0.95 + W.rain * 0.12 + W.storm * 0.06 + W.snow * 0.1);
  }

  // ---- the wood's own light keys (look round 3, sky-keys.js): on with the gloom; sky.off.keys = true gives the Nov 30
  // gloom back (the island's keys times GLOOM's multipliers) for an A/B check ----
  let keysOn = null;
  function syncKeys() {
    const want = !api.off.gloom && !api.off.keys;
    if (want === keysOn) return want;
    keysOn = want;
    env.setSceneKeys(want ? WOOD_KEYS : null);
    env.sunFloor = want ? LAMP_LOOK.sunFloor : null;
    U.uLampLook.value.set(...(want ? LAMP_LOOK.look : [0, 0, 2.625, 1.35]));
    if (want) U.uLampWarmC.value.set(...LAMP_LOOK.warm);
    U.uLampTone.value = want ? LAMP_LOOK.tone : 2.4;
    if (!want) U.uLitGain.value.set(1, 1);
    return want;
  }

  // the fill and the pools' own colours: on with the keys (sky.off.fill = true turns the fill alone off for an A/B)
  function syncFill() {
    const on = keysOn && !api.off.fill;
    const B = LAMP_FILL.band;
    U.uWdFillP.value.w = on ? LAMP_FILL.gain : 0;
    U.uWdFillK.value.set(keysOn ? LAMP_LOOK.hue : 0, B[0], B[1], B[2]);
  }

  const api = {
    wind,
    ground: G,
    clouds,
    cloudSea: sea,
    particles: air,
    leaves,
    lightning: bolt,
    state: W,
    /** the beams: beams(k, seconds = 3) eases them to at least k (0..1) at any hour (the finale: the balloon rises
     *  through them at dusk); beams() returns the strength now. sky.beamsAuto (true) keeps the morning's and the fog's */
    beams(k, seconds = 3) {
      if (k === undefined) return beam.shown;
      beam.goal = clamp(k);
      beam.rate = seconds > 0 ? 1 / seconds : Infinity;
      return beam.shown;
    },
    beamsAuto: true,
    /** the beams' spots on the clod ({ x, y, z, r, k }: the place each one lights, the pool's radius, its strength) */
    beamSpots,
    /** focusBeam(x, y, z, r = 3.5, seconds = 2): ease a beam onto a spot (the finale: the launch on the stump's top,
     *  the robin coming down through it); unfocusBeam(seconds) lets it go. Pair with beams(k) for the shaft */
    focusBeam(x, y, z, r = 3.5, seconds = 2) {
      focus.x = x; focus.y = y; focus.z = z; focus.r = r;
      focus.goal = 1;
      focus.rate = seconds > 0 ? 1 / seconds : Infinity;
    },
    unfocusBeam(seconds = 2) {
      focus.goal = 0;
      focus.rate = seconds > 0 ? 1 / seconds : Infinity;
    },
    /** the seed storm: seedStorm(k, seconds = 4) eases a slow blizzard of dandelion parachutes lifting off the whole wood
     *  and rising (the finale) to k (0..1); seedStorm() returns the strength now */
    seedStorm(k, seconds = 4) {
      if (k === undefined) return storm.k;
      storm.goal = clamp(k);
      storm.rate = seconds > 0 ? 1 / seconds : Infinity;
      return storm.k;
    },
    /** the rainbow: rainbow(k, seconds = 3) eases a soft dithered arc over the clod to k (0..1; the four-leaf clover's
     *  egg); rainbow() returns the strength now. It also comes by itself for a while when the sun comes out after rain */
    rainbow(k, seconds = 3) {
      if (k === undefined) return Math.max(bow.k, bow.autoK || 0);
      bow.goal = clamp(k);
      bow.rate = seconds > 0 ? 1 / seconds : Infinity;
      return bow.k;
    },
    /** throw a lightning bolt now (eggs, tests) */
    strike() {
      bolt.strike(view);
    },
    /** the canopy's strength now (0..1) and the beams' and mist's, for whoever wants them (sound, life's gnats) */
    light: { canopy: 1, beams: 0, mist: 0 },
    /** skip drawing the cloud sea while the clod covers the whole view (false draws it always, for A/B checks) */
    seaSkip: true,
    /** A/B checks: turn a part off (canopy, beams, mist, warm; gloom: polish round 1's sunny wood) */
    off: { canopy: false, beams: false, mist: false, warm: false, gloom: false, keys: false, fill: false, deep: false, lair: false },
    /** the wood's light keys (sky-keys.js; live) */
    keys: WOOD_KEYS,
    lampLook: LAMP_LOOK,
    /** the lamp fill (sky-warm.js): .stats, .rebuild(); its numbers are LAMP_FILL (sky-keys.js, read live) */
    fill,
    lampFill: LAMP_FILL,
    /** the gloom's settings (read live every frame: tune them in the console) */
    gloom: GLOOM,
    /** GPU-inclusive frame time (ms), averaged over n frames (each frame waits for the GPU) */
    perf(n = 60) {
      const gl = engine.renderer.getContext();
      const px = new Uint8Array(4);
      const draw = () => globalThis.__isle?.render?.();
      draw();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const t = performance.now();
      for (let i = 0; i < n; i++) {
        draw();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      }
      return { ms: (performance.now() - t) / n, calls: engine.stats.calls, tris: engine.stats.tris, particles: air.n, leaves: leaves.n };
    },
    update(dt) {
      readView();
      readWeather();
      // a jump of the camera (a cut, or a settle for a still) snaps the view fades instead of easing
      const moved = Math.hypot(rig.target.x - lastT.x, rig.target.z - lastT.z);
      const cut = moved > view.HW * 0.3 || Math.abs(Math.log(rig.ppu / lastPPU)) > 0.2 || Math.abs(rig.azimuth - lastAz) > 20;
      const hourJump = Math.abs(env.hour - lastHour) > 0.5 && Math.abs(env.hour - lastHour) < 23.5;
      lastT.copy(rig.target);
      lastPPU = rig.ppu;
      lastAz = rig.azimuth;
      lastHour = env.hour;

      // the wind
      wind.dir.set(env.wind.x, 0, env.wind.y);
      wind.base = env.windStrength;
      wind.storm = W.storm;
      const t = env.time;
      const swell = 0.5 + 0.5 * Math.sin(t * 0.41) * Math.sin(t * 0.173 + 1.3) + 0.18 * Math.sin(t * 1.13 + 0.4);
      wind.gust = smoothstep(0.5, 0.95, swell) * (0.35 + 0.65 * W.storm + 0.25 * W.rain);
      if (world?.emit && W.storm > 0.5 && wind.gust > 0.6 && gustWas <= 0.6) world.emit('gust', wind.gust);
      gustWas = wind.gust;
      {
        // the gust fronts: their spacing, speed, bend and sharpness by weather
        const a = GUSTS.calm, b = GUSTS.rain, c = GUSTS.storm;
        const wr = clamp(W.rain + 0.5 * W.cloudy), ws = W.storm;
        for (const key of ['spacing', 'speed', 'bend', 'sharp']) gustNow[key] = lerp(lerp(a[key], b[key], wr), c[key], ws);
        gustNow.bend *= 0.6 + 0.4 * (1 - W.fog);
        wind.travel = (wind.travel + dt * gustNow.speed * (0.7 + 0.6 * wind.gust)) % 100000;
      }

      // the canopy drifts slowly with the wind (its pattern, wrapped far away)
      canopy.drift = (canopy.drift + dt * (0.04 + 0.12 * wind.base) * (1 + wind.gust)) % 20000;

      // the beams, the seed storm, the rainbow (a still being set up snaps them)
      const snap = cut || hourJump;
      const auto = api.beamsAuto ? beamAuto() : 0;
      const g = Math.max(beam.goal, auto);
      if (snap || !Number.isFinite(beam.rate)) beam.k = g;
      else beam.k += Math.sign(g - beam.k) * Math.min(Math.abs(g - beam.k), dt * Math.max(beam.rate, 0.4));
      beam.shown = beam.k;
      ease(storm, dt, snap && storm.goal === 0);
      ease(focus, dt, false);
      ease(bow, dt, snap);
      {
        // after a real shower, when the sun comes back out in the daytime: a rainbow for a while (Homestead's rule)
        const bright = W.clear + W.cloudy;
        if (bow.rainTime > 15 && W.wet < 0.3 && bright > 0.6 && W.day > 0.5) { bow.auto = 70; bow.rainTime = 0; }
        if (W.wet > 0.55) bow.rainTime += dt;
        else if (bright < 0.4) bow.rainTime = Math.max(0, bow.rainTime - dt * 0.5);
        bow.auto = Math.max(0, bow.auto - dt * (bright < 0.3 ? 4 : 1));
        const goal = bow.auto > 0 ? smoothstep(0, 12, bow.auto) * W.day * smoothstep(0.3, 0.7, bright) * 0.8 : 0;
        bow.autoK = snap ? goal : (bow.autoK || 0) + (goal - (bow.autoK || 0)) * (1 - Math.exp(-dt / 1.6));
      }

      clouds.update(dt, { wind: env.wind, windStrength: env.windStrength, view, cut, scale: W.scale, land: 0, viewOn: 0 });
      sea.update(dt, { wind: env.wind, windStrength: env.windStrength });
      bolt.update(dt);
      fill.update(dt);

      // the air: rain, splashes, snow, motes in the beams, dandelion seeds, the seed storm
      AIR.time = env.time;
      AIR.area = (engine.low.w * engine.low.h) / (800 * 450);
      // (fixer 3: rain read thin) more drops: Rain about a third more, the storm's heavier still
      AIR.rain = 1.35 * W.rain + 1.8 * W.storm;
      AIR.storm = W.storm;
      AIR.snow = W.snow;
      AIR.day = W.day;
      AIR.night = W.night;
      AIR.sun = U.uSunAmt.value;
      AIR.beam = beam.shown;
      AIR.ppu = rig.ppu;
      const dry = clamp(1 - AIR.rain - W.snow);
      // motes: in the beams (and a few in every sunny view, glinting when they cross a coin of light)
      AIR.motes = dry * W.day * clamp(beam.shown * 1.4) * smoothstep(7, 12, rig.ppu);
      // dandelion seeds drift past now and then (more in spring and summer, on windy days)
      AIR.seeds = dry * (0.35 + 0.65 * W.day) * (0.5 * env.seasonWeight(0) + env.seasonWeight(1) + 0.4 * env.seasonWeight(2)) * smoothstep(5, 10, rig.ppu);
      AIR.seedStorm = storm.k;
      air.update(dt, AIR);
      leaves.update(dt, { view, wind, env, W, cut, ppu: rig.ppu });
    },
    post(post) {
      readView();
      readWeather();
      const h = env.hour;
      const night = W.night;
      const st = U.uSunTint.value, sh = U.uShadeTint.value;
      const keys = syncKeys();
      syncFill();
      const wk = woodKey(h);
      const wx = wxMix(night);

      // ---- the clouds ----
      CLOUD_U.uNight.value = night;
      CLOUD_U.uNightLift.value = 0.7 * U.uSnow.value;
      CLOUD_U.uSunset.value = Math.max(smoothstep(16.9, 18.3, h) * (1 - smoothstep(19.0, 19.9, h)), smoothstep(5.0, 5.9, h) * (1 - smoothstep(6.8, 7.8, h)));
      // (the gloom) the misty sea takes only a little of the sunrise's and the sunset's gold
      if (!api.off.gloom) CLOUD_U.uSunset.value *= GLOOM.sunset;
      CLOUD_U.uFlash.value = post.flash || 0;
      const dim = 1 - 0.16 * W.storm - 0.05 * W.rain;
      const nd = 1 - 0.2 * night;
      CLOUD_U.uGain.value.set(dim * nd, dim * nd, dim * 1.02 * nd);
      clouds.gain.set(dim * nd, dim * nd, dim * 1.02 * nd);
      // the sea at dawn a little lower, so it stays the backdrop
      CLOUD_U.uSeaGain.value.setScalar(1 - 0.22 * W.dawn * (1 - night));
      clouds.material.uniforms.uShade.value.y = 0.16 + 0.12 * clamp(W.wet + 0.5 * W.cloudy) * (1 - night);
      clouds.material.uniforms.uShade.value.w = 0.1 + 0.08 * clamp(W.wet + 0.5 * W.cloudy) * (1 - night);
      if (post.skyTop) {
        const k = 1 - 0.34 * W.storm - 0.12 * W.rain;
        post.skyTop.multiplyScalar(k * 0.92 + 0.08);
        post.skyMid.multiplyScalar(k);
        post.skyBottom.multiplyScalar(k * 1.02);
      }
      // the gloom: the air over the cloud sea greyer, darker and cooler, the sea a misty grey-green under it (by day;
      // the night keeps its teal), so the wood is the darkest, richest thing in a wide frame and never sits on cream
      if (!api.off.gloom) {
        const dG = 1 - 0.7 * night;
        const sg = GLOOM.skyGain, gy = GLOOM.skyGrey * dG;
        if (post.skyTop) {
          for (const v of [post.skyTop, post.skyMid, post.skyBottom]) {
            const l = (v.x + v.y + v.z) / 3;
            v.set(lerp(v.x, l, gy) * lerp(1, sg.x, dG), lerp(v.y, l, gy) * lerp(1, sg.y, dG), lerp(v.z, l * 1.02, gy) * lerp(1, sg.z, dG));
          }
        }
        const cg = GLOOM.cloudGain;
        // (the clouds take the sun's tint, and the gloom's sun through the gaps is a warmer gold than the open sky's: most
        // of that warmth is taken back off the sea, so it stays a misty grey and never turns khaki)
        const gu = GLOOM.sun, ck = 0.7 * (1 - night) * canopy.k;
        // (the keys) the sea takes its own tint for the hour (wk.sea), not the land's strong gold
        if (keys) tmpV.set((lerp(1, cg.x, dG) * wk.sea[0] * 2) / (wk.sun[0] + wk.shade[0]), (lerp(1, cg.y, dG) * wk.sea[1] * 2) / (wk.sun[1] + wk.shade[1]), (lerp(1, cg.z, dG) * wk.sea[2] * 2) / (wk.sun[2] + wk.shade[2]));
        else tmpV.set(lerp(1, cg.x, dG) * lerp(1, 1 / gu.x, ck), lerp(1, cg.y, dG) * lerp(1, 1 / gu.y, ck), lerp(1, cg.z, dG) * lerp(1, 1 / gu.z, ck));
        CLOUD_U.uGain.value.multiply(tmpV);
        clouds.gain.multiply(tmpV);
        if (post.fogColor) post.fogColor.multiply(tmpV);
        if (post.saturation !== undefined) post.saturation *= lerp(1, GLOOM.sat, dG);
        // windows and lanterns stay lit by day under the canopy: warm islands in the gloom
        const lampK = GLOOM.lampsDay * smoothstep(0.3, 0.9, 1 - night);
        if (U.uLamps.value < lampK) U.uLamps.value = lampK;
        post.lamps = U.uLamps.value;
      }
      // the sea is skipped where the clod covers the whole view, and drawn only in the columns it can show in
      const seaClip = sea.material.uniforms.uSeaClip.value;
      sea.mesh.visible = !(api.seaSkip && seaHidden(seaClip));
      if (!api.seaSkip) seaClip.set(-1e9, 1e9);
      sea.material.uniforms.uSplit.value = smoothstep(6, 10, rig.ppu);
      clouds.sync({ view, coverage: W.coverage, land: 0, grey: W.grey, scale: W.scale, viewOn: 0 });
      sea.setGrey(W.grey * 0.85);
      // (no drifting cloud shadows: the canopy's dapples are this world's shade)
      U.uCloudShadow.value = 0;

      // ---- the canopy ----
      {
        // full by day and under the moon; overcast skies diffuse it (no sun to cast it), fog a little less
        const greyK = clamp(1 - smoothstep(0.12, 0.55, 0.36 * W.cloudy + 1.05 * W.rain + 1.85 * W.storm + 0.5 * W.snow));
        // (the keys) the moon's flecks are as crisp as the sun's: the night's light is in them
        const k = greyK * (1 - 0.35 * W.fog) * (1 - (keys ? 0 : 0.25) * night);
        canopy.k = k;
        api.light.canopy = k;
        const C = CANOPY_U.uCanopy.value;
        // (the keys) the canopy keeps its shade in every weather: under grey skies the gaps' light goes (below), not the shade
        C.set(api.off.canopy ? 0 : keys ? 1 - 0.35 * W.fog : k, 0.05 * W.dawn, 0.26 + 0.3 * wind.base, env.time % 6283.19);
        CANOPY_U.uCanopyW.value.set(wind.dir.x, wind.dir.z, canopy.drift, wind.gust);
        // polish 1 (the critic's M4): mostly sun, a third in blotches. The gloom (Nov 30): the other way round, most of the
        // floor in the leaves' shade, the light in flecks and the beams' pools
        const gl = api.off.gloom ? 0 : 1;
        CANOPY_U.uCanopyH.value.y = keys ? wk.share : lerp(0.16, GLOOM.share, gl);
        // (the gloom) smaller blotches, so the light that gets through comes as many small flecks, and more sun coins
        CANOPY_U.uCanopyH.value.z = lerp(7.5, GLOOM.blotch, gl);
        // (fixer 3) Overcast, rain and the storm flatten the flecks and coins (no sun or moon to make them)
        CANOPY_U.uCanopyS.value.z = keys ? wk.coins * (1 - wx.flat) : lerp(0.32, GLOOM.coins, gl);
        CANOPY_U.uCanopyS.value.y = lerp(2.6, GLOOM.leaf, gl);
        CANOPY_U.uCanopyF.value.set(lerp(0.26, GLOOM.leafW, gl), lerp(0.08, GLOOM.thin, gl), (keys ? wk.flecks * (1 - wx.flat) : GLOOM.flecks) * gl, GLOOM.fleckSize);
        CANOPY_U.uCanopyMapP.value.w = GLOOM.pathFlecks * gl;
        // the beams' pools: where the key light through each gap lands on y 0 (the shaders look a point up there)
        const sd = U.uSunDir.value, sy = Math.max(sd.y, 0.1);
        const B = CANOPY_U.uCanopyB.value;
        const sunUp = smoothstep(4.9, 5.7, h) * (1 - smoothstep(19.3, 20.0, h));
        for (let i = 0; i < B.length; i++) {
          const o = i < beamSpots.length ? beamSpots[i] : i === B.length - 1 ? focus : null;
          const k = o ? (o === focus ? focus.k : o.k) * sunUp : 0;
          if (!o || k <= 0.001) B[i].set(0, 0, 0, 0);
          else B[i].set(o.x - sd.x * (o.y / sy), o.z - sd.z * (o.y / sy), o.r, k);
          WOOD_U.uWdBeamY.value[i] = o ? o.y || 0 : 0;
        }        // the light under the forest: warm sun through the gaps, green-cool shade under the leaves (by day)
        const dayK = api.off.warm || keys ? 0 : (1 - night) * k;
        st.x *= lerp(1, SUN_WARM.x, dayK); st.y *= lerp(1, SUN_WARM.y, dayK); st.z *= lerp(1, SUN_WARM.z, dayK);
        sh.x *= lerp(1, SHADE_GREEN.x, dayK); sh.y *= lerp(1, SHADE_GREEN.y, dayK); sh.z *= lerp(1, SHADE_GREEN.z, dayK);
        const nk = api.off.warm || keys ? 0 : night;
        st.x *= lerp(1, NIGHT_TEAL.x, nk); st.y *= lerp(1, NIGHT_TEAL.y, nk); st.z *= lerp(1, NIGHT_TEAL.z, nk);
        sh.x *= lerp(1, NIGHT_TEAL.x, nk); sh.y *= lerp(1, NIGHT_TEAL.y, nk); sh.z *= lerp(1, NIGHT_TEAL.z, nk);
        // the gloom: the shade deep and cool, the gaps' sun strong and warm; under grey skies (no sun to make gaps) the
        // whole floor takes the shade's dimness; less sky light everywhere, so the shade sits in the ramps' darker tones
        if (keys) {
          // the keys are the hour's light as it should be: nothing on top. Under grey skies no sun gets through, so the
          // whole floor takes the shade's light (a little over it) and the lit gain goes with the canopy's strength
          // (env's own weather maths is the open island's: it lifts the shade towards the sun under grey skies, which
          // made Overcast brighter than Sunny here; the wood's weather grade is WOOD_WEATHER)
          const WX = WOOD_WEATHER, nw = lerp(1, WX.night, night);
          wxS.set(0, 0, 0); wxU.set(0, 0, 0);
          let wSum = 0;
          for (const id of WX_IDS) {
            const w = W[id] || 0;
            if (w <= 0) continue;
            const o = WX[id];
            wxS.x += o.shade[0] * w; wxS.y += o.shade[1] * w; wxS.z += o.shade[2] * w;
            wxU.x += o.sun[0] * w; wxU.y += o.sun[1] * w; wxU.z += o.sun[2] * w;
            wSum += w;
          }
          if (wSum > 1e-3) { wxS.multiplyScalar(1 / wSum); wxU.multiplyScalar(1 / wSum); } else { wxS.set(1, 1, 1); wxU.set(1, 1, 1); }
          sh.set(wk.shade[0] * lerp(1, wxS.x, nw), wk.shade[1] * lerp(1, wxS.y, nw), wk.shade[2] * lerp(1, wxS.z, nw));
          const c = 1 - k;
          st.set(lerp(wk.sun[0] * wxU.x, sh.x * 1.1, c), lerp(wk.sun[1] * wxU.y, sh.y * 1.08, c), lerp(wk.sun[2] * wxU.z, sh.z * 1.05, c));
          // (lying snow is pale already: at the full gain its sunlit flecks clipped, winter day p90 0.92)
          U.uLitGain.value.set(1 + (wk.gain - 1) * k * (1 - U.uSnow.value), 0.5);
          wxVeil = 0;
          for (const id of WX_IDS) wxVeil += (W[id] || 0) * WX[id].veil;
          wxVeil = wSum > 1e-3 ? wxVeil / wSum : 1;
        } else if (gl > 0) {
          const dG = 1 - night;
          const gs = GLOOM.shade, gu = GLOOM.sun;
          const a = dG * (0.55 + 0.45 * k);
          sh.x *= lerp(1, gs.x, a); sh.y *= lerp(1, gs.y, a); sh.z *= lerp(1, gs.z, a);
          const b = dG * k;
          st.x *= lerp(1, gu.x, b); st.y *= lerp(1, gu.y, b); st.z *= lerp(1, gu.z, b);
          const c = dG * (1 - k) * 0.8;
          st.x *= lerp(1, gs.x * 1.12, c); st.y *= lerp(1, gs.y * 1.1, c); st.z *= lerp(1, gs.z * 1.06, c);
          sh.multiplyScalar(lerp(1, GLOOM.nightShade, night));
          U.uSkyAmt.value *= lerp(GLOOM.sky, 0.85, night);
        }
      }

      // ---- the gust fronts in the grass ----
      U.uGustW.value.set(gustNow.bend * (0.6 + 0.6 * wind.gust), gustNow.spacing, wind.travel % (gustNow.spacing * 1000), gustNow.sharp);
      U.uWind.value.z = wind.base * (1 + 0.6 * wind.gust);

      // ---- the beams and the mist (the wood composite) ----
      const T = rig.target;
      // (expansion) the mist and the beams over the whole landmass (the plan's WORLD_DISC), the heart's disc before it
      WOOD_U.uWdClod.value.set(L.WORLD_DISC?.x ?? L.CENTRE?.x ?? 0, L.WORLD_DISC?.z ?? L.CENTRE?.z ?? -1, L.WORLD_DISC?.r ?? 55, 0.1);
      {
        const b = beam.shown;
        api.light.beams = b;
        const sunUp = smoothstep(4.9, 5.7, h) * (1 - smoothstep(19.3, 20.0, h));
        const bk = b * sunUp;
        // (the haze thins out by about 18 m: the shafts stand over their pools instead of crossing the clod as bands)
        WOOD_U.uWdBeam.value.set(api.off.beams ? 0 : bk, 18 + 6 * W.fog, 0.04, 1.4);
        const duskK = smoothstep(15.5, 18, h);
        tmpV.copy(BEAM_DAY).lerp(BEAM_DUSK, duskK);
        tmpV.x *= 0.5 + 0.5 * st.x; tmpV.y *= 0.5 + 0.5 * st.y; tmpV.z *= 0.5 + 0.5 * st.z;
        const gB = api.off.gloom ? 0 : 1;
        WOOD_U.uWdBeamC.value.copy(tmpV).multiplyScalar((1 + 0.4 * W.fog) * lerp(1, GLOOM.beamGain, gB));
        // (z: the pools' warm lift, by day in clear air; the shafts themselves only when the beams are on)
        const poolK = api.off.beams ? 0 : canopy.k * W.day * (1 - night) * lerp(1, GLOOM.poolGain, gB);
        WOOD_U.uWdBeamQ.value.set((0.85 - 0.12 * W.fog) * (1 + 0.35 * beam.goal), 2 + Math.round(clamp((beam.goal - 0.7) * 4)), poolK, 0);
      }
      {
        const gM = api.off.gloom ? 0 : 1;
        const m = mistAuto();
        api.light.mist = m;
        const M = WOOD_U.uWdMist.value;
        M.set(api.off.mist ? 0 : m * (0.55 + 0.45 * smoothstep(5, 10, rig.ppu)), 0.55 + 1.0 * W.fog + 0.35 * W.dawn, 0.55 + 0.45 * W.fog, (M.w + 0.016 * (0.4 + wind.base)) % 10000);
        WOOD_U.uWdMistD.value.set(wind.dir.x, wind.dir.z, 0.35 * W.fog, 0.6);
        // (the gloom) the mist pools in the low ground and thins out up on the heights

        WOOD_U.uWdMistPool.value.set(GLOOM.mistPool * gM, gM ? 6 : 200, gM ? 20 : 400, 0);
        // the green grade: muted, slightly cold greens (a little less at night, whose teal is its own)
        const gr = GLOOM.grade, gn = keys ? GLOOM.gradeN : null;
        if (gn) WOOD_U.uWdGrade.value.set(gM * lerp(gr.x, gn.x, night), lerp(gr.y, gn.y, night), lerp(gr.z, gn.z, night), lerp(gr.w, gn.w, night));
        else WOOD_U.uWdGrade.value.set(gM * lerp(1, 0.6, night), gr.y, gr.z, gr.w);
        // in the hour's light, a little greyer in grey weather; moonlit at night
        const lit = 0.55 + 0.45 * U.uSunAmt.value;
        const mc = WOOD_U.uWdMistC.value, ml = WOOD_U.uWdMistL.value;
        mc.set(MIST_SHADE.x * (0.45 + 0.55 * sh.x) * lit, MIST_SHADE.y * (0.45 + 0.55 * sh.y) * lit, MIST_SHADE.z * (0.45 + 0.55 * sh.z) * lit).lerp(MIST_NIGHT, night);
        // (the gloom) in the deep shade the mist is a dim grey-green breath over the moss, not a pale veil (over the dark
        // floor a pale one printed as a screen of dots); it glows only where a shaft lights it
        mc.multiplyScalar(lerp(1, GLOOM.mistDim, gM * (1 - night)));
        ml.set(MIST_LIT.x * (0.45 + 0.55 * st.x) * lit, MIST_LIT.y * (0.45 + 0.55 * st.y) * lit, MIST_LIT.z * (0.45 + 0.55 * st.z) * lit).lerp(MIST_NIGHT_LIT, night);
      }
      // (look round 3 fixer 3) the far and the deep: the hour's far tint (WOOD_KEYS deep) times the weather's, laid on
      // the far side of the view and on what lies far under the focus (the cliffs, the cloud sea); the lair's zone
      {
        const D = WOOD_DEPTH, dk = keys && !api.off.deep ? clamp(wk.deep[3] * wx.deep, 0, 1.5) : 0;
        const half = view.HH / Math.max(view.sinE, 0.2);
        WOOD_U.uWdDeep.value.set(dk, D.start * half, D.range * half, D.drop[0]);
        WOOD_U.uWdDeepF.value.set(T.x, T.y, T.z, D.drop[1]);
        // (past 1 the tint goes on darkening: the storm closes in)
        const e = Math.max(1, dk);
        WOOD_U.uWdDeepC.value.set(wk.deep[0] ** e, wk.deep[1] ** e, wk.deep[2] ** e);
        const Z = WOOD_LAIR, zn = Z.night, zd = Z.day;
        WOOD_U.uWdZone.value.x = keys && !api.off.lair ? Z.k : 0;
        WOOD_U.uWdZoneC.value.set(lerp(zd.mul[0], zn.mul[0], night), lerp(zd.mul[1], zn.mul[1], night), lerp(zd.mul[2], zn.mul[2], night));
        WOOD_U.uWdZoneA.value.set(lerp(zd.air[0], zn.air[0], night), lerp(zd.air[1], zn.air[1], night), lerp(zd.air[2], zn.air[2], night));
      }
      // the engine's fog weather veils the whole picture flatly: here the mist in the grass carries most of it, so the
      // clod keeps its colour above the mist
      // rain and storm keep their colour (the critic's S9: a flat grey veil took every dark, p10 0.29): half the veil,
      // less of the distance fog, the saturation mostly back, the shade a little deeper; the storm darker and bluer
      // (the lightning does the brightening)
      if (keys) {
        // (the keys) the weather's grade is WOOD_WEATHER (above); here only its share of the engine's flat veil and fog
        post.veil = (post.veil ?? 0) * wxVeil;
        post.fog = (post.fog ?? 0) * lerp(wxVeil, 1, 0.4);
        post.mist = (post.mist ?? 0) * wxVeil;
        if (W.wet > 0.001 && post.saturation !== undefined) post.saturation *= 1 + 0.14 * clamp(W.wet) * (1 - night);
        // (fixer 3) the weather's own picture: its hue over the whole frame, its saturation, the air its veil takes
        if (post.grade) post.grade.multiply(wx.grade);
        if (post.saturation !== undefined) post.saturation *= wx.sat;
        if (post.fogColor && wx.airK > 0) post.fogColor.lerp(wx.air, wx.airK);
      } else if (W.wet > 0.001) {
        const wk = clamp(W.wet), sk = W.storm;
        post.veil = (post.veil ?? 0) * (1 - 0.5 * wk);
        post.fog = (post.fog ?? 0) * (1 - 0.35 * wk);
        post.mist = (post.mist ?? 0) * (1 - 0.5 * wk);
        if (post.saturation !== undefined) post.saturation *= 1 + 0.14 * wk * (1 - night);
        const dk = 1 - 0.16 * wk * (1 - 0.5 * night);
        sh.multiplyScalar(dk);
        st.x *= 1 - 0.1 * sk; st.y *= 1 - 0.06 * sk; st.z *= 1 + 0.04 * sk;
        sh.x *= 1 - 0.12 * sk; sh.y *= 1 - 0.06 * sk; sh.z *= 1 + 0.05 * sk;
      }
      if (W.fog > 0.001) {
        // (fixer 3) at night the mist glows: a thicker pale moonlit veil (WOOD_WEATHER.fog.veilN)
        const fv = keys ? lerp(0.05, WOOD_WEATHER.fog.veilN ?? 0.05, night) : 0.05;
        post.veil = (post.veil ?? 0) + (fv - (post.veil ?? 0)) * W.fog;
        post.fog = (post.fog ?? 0) + (0.3 - (post.fog ?? 0)) * W.fog;
        post.mist = (post.mist ?? 0) * (1 - 0.5 * W.fog);
      }

      // ---- night: the big soft moon (the engine's small disc is off) ----
      {
        const mk = post.moon ?? 0;
        post.moon = 0;
        const pos = post.moonPos || env.moonScreen;
        const r = 0.058;
        const my = Math.min(0.9, Math.max(pos.y, bankTop() + r * 0.55 * (engine.low.w / engine.low.h) * 0 + r * 0.55));
        WOOD_U.uWdMoon.value.set(mk, r, pos.x, my);
        WOOD_U.uWdMoonC.value.copy(MOON_FACE);
        WOOD_U.uWdMoonH.value.copy(MOON_HALO);
      }

      // ---- the rainbow ----
      {
        const k = Math.max(bow.k, bow.autoK || 0) * (1 - 0.6 * night);
        // a standing arc sized to the view, its top near the frame's top: over the whole clod its feet stand a quarter
        // of the way up the frame, behind what the camera looks at, so the clod and the grass stand in front of it (a
        // rainbow keeps its place to the viewer, so it goes where the view goes)
        const cd = U.uCamDir.value, cl = Math.hypot(cd.x, cd.z) || 1;
        // (close in, a wider arc: its feet off the frame's sides, low, so it frames the view instead of standing in it
        // like a little hoop)
        const big = smoothstep(8, 18, rig.ppu);
        const R = (lerp(0.72, 1.6, big) * view.HH) / Math.max(view.cosE, 0.2);
        const D = (lerp(0.94, 0.92, big) * view.HH - R * view.cosE) / Math.max(view.sinE, 0.2);
        WOOD_U.uWdBow.value.set(k, R, R * lerp(0.13, 0.095, big), 0);
        WOOD_U.uWdBowP.value.set(T.x + (cd.x / cl) * D, T.y - 0.3, T.z + (cd.z / cl) * D);
        if (!api._bowSet) {
          api._bowSet = true;
          for (let i = 0; i < 6; i++) WOOD_U.uWdBowC.value[i].set(...rampLinear('wood.sky.rainbow', i, 1));
        }
      }

      // particles take the light, but rain and snow never vanish at night
      // (fixer 3) in the wet the streaks keep more of their value (pale against the dark)
      const wt = 0.22 * clamp(W.wet);
      air.material.uniforms.uTint.value.set(Math.max(0.5 + wt, (st.x + sh.x) * 0.5), Math.max(0.55 + wt, (st.y + sh.y) * 0.5), Math.max(0.66 + wt, (st.z + sh.z) * 0.5));
      air.post(post, { night, beam: beam.shown, T });
    },
  };
  syncKeys();
  if (typeof window !== 'undefined') window.__tinySky = api;
  console.info(`[sky] built in ${Math.round(performance.now() - t0)} ms (${sea.count} sea puffs)`);
  return api;
}
