import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { makeVaryingMaterial } from '../../engine/material.js';
import { defineRamp } from '../../engine/palette.js';
import { HERO_MAT, snapToPixels, ellipsoid, cylinder, tubeThrough, sstep, clamp } from '../crypt/hero-kit.js';

// The elf's dandelion seed (hero-elf.js; first made for the mouse): a parachute the elf pops open from the belt pouch off any drop over about 1.5 m
// and floats down under, steering; on landing the elf lets go and it drifts off on the air. One small static mesh (no
// skinning): held, it rides the raised right hand each drawn frame; let go, it floats up and away and shrinks out. Its
// shadow falls on the ground below (a round dappled ring of fluff).
//
//   const seed = buildSeed(ctx);   seed.hold(open 0..1, x, y, z, tiltX, tiltZ, yaw)   seed.release(vx, vz)
//   seed.update(dt) (every step)   seed.hide()   seed.state: 'hidden' | 'held' | 'free'

defineRamp('tw.hero.elf.fluff', ['#8b877c', '#b8b4a8', '#d8d4c9', '#ebe8de']);

const N_OUT = 22; // filaments in the outer ring
const N_IN = 9;

function colour(g, light, blend) {
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    c[i * 3] = 0.5 + (typeof light === 'function' ? light(g.attributes.position.getY(i)) : light);
    c[i * 3 + 1] = blend;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}

/** the seed in its own frame: the grip (the achene's middle) at the origin, the crown about 0.85 m up */
function seedGeometry() {
  const parts = [];
  // the seed itself (a little ribbed spindle, brown), held in the paw
  parts.push(colour(ellipsoid(0.03, 0.09, 0.03, 0, -0.02, 0, 6, 6), -0.04, 1));
  // the beak: a fine stalk up to the crown
  parts.push(colour(cylinder([0, 0.06, 0], [0, 1.1, 0], 0.012, 0.01, 4), 0.02, 0));
  const top = 1.12;
  // the pappus: fine filaments in a shallow dome, each ending in a tuft of fluff
  const ring = (n, len, e0, e1, a0, tuft) => {
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI * 2;
      const e = e0 + (e1 - e0) * ((i * 7) % n) / n;
      const ce = Math.cos(e), se = Math.sin(e);
      const mid = [Math.cos(a) * ce * len * 0.55, top + se * len * 0.55 + 0.03, Math.sin(a) * ce * len * 0.55];
      const end = [Math.cos(a) * ce * len, top + se * len, Math.sin(a) * ce * len];
      parts.push(colour(tubeThrough([[0, top, 0], mid, end], 0.014, 3, 4), (y) => 0.04 * sstep(top, top + 0.3, y), 0));
      parts.push(colour(ellipsoid(tuft, tuft * 0.8, tuft, end[0], end[1] + 0.01, end[2], 5, 4), 0.06, 0));
    }
  };
  ring(N_OUT, 0.6, 0.18, 0.42, 0, 0.045);
  ring(N_IN, 0.36, 0.62, 0.95, 0.35, 0.036);
  parts.push(colour(ellipsoid(0.05, 0.04, 0.05, 0, top + 0.01, 0, 6, 4), 0.02, 0));
  return mergeGeometries(parts, false);
}

export function buildSeed(ctx) {
  const { scene, rig, env } = ctx;
  const mat = makeVaryingMaterial({ ramp: 'tw.hero.elf.fluff', ramp2: 'tw.hero.elf.wood', ...HERO_MAT, outline: 0.4, speckle: 0, grain: 0.04, lift: 0.1, snow: 0, wet: 0, wrap: 0.4 });
  const geo = seedGeometry();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'tw:elf:seed';
  mesh.layers.enable(LAYER_SHADOW);
  const group = new THREE.Group();
  group.name = 'tw:elf:seedGroup';
  group.add(mesh);
  group.visible = false;
  scene.add(group);
  const pos = new THREE.Vector3();
  const snapped = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const st = { state: 'hidden', t: 0, open: 0, tx: 0, tz: 0, yaw: 0, spin: 0 };

  function place(open, tx, tz, yaw) {
    snapToPixels(rig, pos, snapped);
    group.position.copy(snapped);
    group.rotation.set(tx, yaw, tz, 'YXZ');
    // opening: the crown fans out from a closed tuft
    const o = clamp(open, 0.001, 1);
    mesh.scale.set(0.25 + 0.75 * o, 0.55 + 0.45 * o, 0.25 + 0.75 * o);
    group.visible = open > 0.01;
  }

  const seed = {
    group,
    mesh,
    get state() {
      return st.state;
    },
    /** held in the hand: the grip at (x, y, z), open 0..1, tilted (radians) */
    hold(open, x, y, z, tx = 0, tz = 0, yaw = 0) {
      st.state = 'held';
      st.open = open;
      st.tx = tx;
      st.tz = tz;
      st.yaw = yaw;
      pos.set(x, y, z);
      place(open, tx, tz, yaw);
    },
    /** let go: it floats up and away on the air with the elf's speed and the wind */
    release(vx = 0, vz = 0) {
      if (st.state !== 'held') return;
      st.state = 'free';
      st.t = 0;
      const w = env.wind || { x: 0.8, y: 0.55 };
      vel.set(vx * 0.5 + w.x * 0.6, 0.55, vz * 0.5 + w.y * 0.6);
      st.spin = (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.5);
    },
    hide() {
      st.state = 'hidden';
      group.visible = false;
    },
    update(dt) {
      if (st.state !== 'free') return;
      st.t += dt;
      pos.addScaledVector(vel, dt);
      vel.y += (0.75 - vel.y) * (1 - Math.exp(-dt * 0.8));
      st.yaw += st.spin * dt;
      st.tx = 0.12 * Math.sin(st.t * 1.7);
      st.tz = 0.1 * Math.sin(st.t * 1.3 + 1);
      // up and away over about five seconds, shrinking out at the end
      const k = 1 - sstep(3.6, 5.2, st.t);
      if (k <= 0.001) {
        seed.hide();
        return;
      }
      place(k, st.tx, st.tz, st.yaw);
    },
  };
  return seed;
}
