import * as THREE from 'three';
import { U } from '../../engine/material.js';
import { LAMP_FILL } from './sky-keys.js';

// The lamp fill (look round 3, fixer 2, Dec 7 2026; docs/tinywood/LOOK-round-3.md R3-L4): a coarse map of light round
// every lit source, so a lit place lifts a wide patch of the gloom round it and not only the small pool of its real
// light. No new lights and no new draw calls: two small textures over the whole land (engine/material.js uWdFill*),
// read by every material at the wood's @wood-fill marker as one wide weak lamp of the sources' own colours, through
// the same dithered steps, tone lift and warm swap as a real pool.
//
// The sources are the engine's own lights (engine.lights). Rebuilt only when one turns on or off, is added or removed,
// or its strength changes (at most every LAMP_FILL.rebuild seconds), never per frame otherwise. A light that moves (a
// torch on an orc, an arrow, a hero's lamp, a firefly) is left out of the map for good: its real light follows it.
//
// Two maps: N the night lamps (engine lights with night: true, times uLamps in the shader, so they fade with the
// hour), D the lights that burn at any hour (the orc fires, the lair's glow, a lit beacon on Mossrock).
//
// Each light has a tone (light.tone, or guessed from its colour): 'silver' (the elves' lanterns and beacons), 'fire'
// (the orcs' fires, torches and braziers), 'hearth' (house windows), 'glow' (glow-worm green: in the fill only inside
// the lair). A light with fillOff (0..1: the beacons) keeps that share of its fill while it is out. LAMP_FILL.kinds
// sets each tone's share of the fill, LAMP_FILL.colors a tone's own fill colour (else the light's colour).
//
//   fill.update(dt)   from the sky's update: checks the lights (no allocation) and rebuilds when something changed
//   fill.rebuild()    now
//   fill.stats        { builds, ms (the last), lights (in the map), skipped (moving) }

const LUMA = [0.2126, 0.7152, 0.0722];
const lum = (c) => c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];

/** a light's tone: its tag, else a guess from its colour (linear rgb) */
export function lightTone(l) {
  if (l.tone) return l.tone;
  const [r, g, b] = l.color;
  if (b >= r * 0.9 && b >= g * 0.8) return 'silver';
  if (r > 0.9 && g < 0.62 && b < 0.3) return g < 0.54 ? 'fire' : 'hearth';
  if (g > r && g > b) return 'glow';
  if (r > 0.9 && g >= 0.62) return 'hearth';
  return 'silver';
}

export function makeFill({ engine, L }) {
  const D = L.WORLD_DISC || { x: 27, z: -6, r: 110 };
  const N = LAMP_FILL.size;
  const size = D.r * 2, x0 = D.x - D.r, z0 = D.z - D.r, cell = size / N;
  // the lair (glow-worm green only here): Glowcap Hollow with the cave
  const lair = L.SITES?.glowcap || { x: 16, z: 72, r: 26 };
  // accumulators and the textures' data, made once
  const acc = [new Float32Array(N * N * 4), new Float32Array(N * N * 4)];
  const half = [new Uint16Array(N * N * 4), new Uint16Array(N * N * 4)];
  const tex = half.map((d) => {
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  });
  U.uWdFillN.value = tex[0];
  U.uWdFillD.value = tex[1];
  U.uWdFillP.value.set(x0, z0, 1 / size, 0);

  const stats = { builds: 0, ms: 0, lights: 0, skipped: 0 };
  let count = -1;
  let dirty = true;
  let wait = 0;
  const toHalf = THREE.DataUtils.toHalfFloat;

  /** is this light in the map now (on, strong enough, never moved) */
  function wants(l) {
    if (l._fillMoved || !(l.on || l.fillOff > 0) || !(l.intensity > 0.01) || l.pos.y < -40) return false;
    const tone = l._fillTone || (l._fillTone = lightTone(l));
    if (tone === 'glow' && Math.hypot(l.pos.x - lair.x, l.pos.z - lair.z) > lair.r + 8) return false;
    return (LAMP_FILL.kinds[tone] ?? 1) > 0;
  }

  function rebuild() {
    const t0 = performance.now();
    acc[0].fill(0);
    acc[1].fill(0);
    let n = 0, skipped = 0;
    const lights = engine.lights;
    for (let li = 0; li < lights.length; li++) {
      const l = lights[li];
      // remember what the map was built with (update() compares against it)
      l._fillX = l.pos.x;
      l._fillY = l.pos.y;
      l._fillZ = l.pos.z;
      l._fillOn = l.on;
      l._fillI = l.intensity;
      if (l._fillMoved) skipped++;
      if (!wants(l)) continue;
      n++;
      const c = LAMP_FILL.colors[l._fillTone] || l.color, cl = Math.max(lum(c), 1e-4);
      const cr = c[0] / cl, cg = c[1] / cl, cb = c[2] / cl;
      // (an unlit beacon keeps a faint cold ring of its fill, light.fillOff of it, so the place reads at night)
      const k0 = l.intensity * (LAMP_FILL.kinds[l._fillTone] ?? 1) * (l.on ? 1 : l.fillOff);
      const R = l.radius * LAMP_FILL.spread + LAMP_FILL.add;
      const A = acc[l.night ? 0 : 1];
      const i0 = Math.max(0, Math.floor((l.pos.x - R - x0) / cell)), i1 = Math.min(N - 1, Math.ceil((l.pos.x + R - x0) / cell));
      const j0 = Math.max(0, Math.floor((l.pos.z - R - z0) / cell)), j1 = Math.min(N - 1, Math.ceil((l.pos.z + R - z0) / cell));
      const py = l.pos.y;
      for (let j = j0; j <= j1; j++) {
        const dz = z0 + (j + 0.5) * cell - l.pos.z;
        for (let i = i0; i <= i1; i++) {
          const dx = x0 + (i + 0.5) * cell - l.pos.x;
          const d = Math.sqrt(dx * dx + dz * dz);
          if (d >= R) continue;
          let a = 1 - d / R;
          a = a * a * k0;
          const q = (j * N + i) * 4;
          A[q] += cr * a;
          A[q + 1] += cg * a;
          A[q + 2] += cb * a;
          A[q + 3] += py * a;
        }
      }
    }
    for (let m = 0; m < 2; m++) {
      const a = acc[m], h = half[m];
      for (let q = 0; q < a.length; q++) h[q] = toHalf(a[q]);
      tex[m].needsUpdate = true;
    }
    count = lights.length;
    dirty = false;
    stats.builds++;
    stats.ms = +(performance.now() - t0).toFixed(2);
    stats.lights = n;
    stats.skipped = skipped;
  }

  function update(dt) {
    const lights = engine.lights;
    if (lights.length !== count) dirty = true;
    else {
      for (let li = 0; li < lights.length; li++) {
        const l = lights[li];
        if (l._fillMoved) continue;
        const p = l.pos;
        if (Math.abs(p.x - l._fillX) + Math.abs(p.y - l._fillY) + Math.abs(p.z - l._fillZ) > 0.05) {
          // a light that moves keeps out of the map (its real light follows it)
          l._fillMoved = true;
          dirty = true;
          continue;
        }
        if (l.on !== l._fillOn || Math.abs(l.intensity - l._fillI) > 0.02 * Math.max(1, l._fillI)) {
          dirty = true;
          // a light whose strength keeps changing (a scripted fade that never ends) leaves the map too
          if ((l._fillChg = (l._fillChg || 0) + 1) > 40) l._fillMoved = true;
        }
      }
    }
    wait = Math.max(0, wait - dt);
    if (dirty && wait <= 0) {
      rebuild();
      wait = LAMP_FILL.rebuild;
    }
  }

  return { update, rebuild, stats, textures: tex, wants };
}
