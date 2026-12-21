import * as THREE from 'three';
import { LAYER_SHADOW } from '../../engine/core.js';
import { makeMaterial } from '../../engine/material.js';
import { Particles } from '../../engine/particles.js';
import { hexToLinear } from '../../engine/palette.js';
import { TAU } from '../crypt/hero-kit.js';
import { RAMP } from './hero-frog-model.js';

// The frog's own effects (docs/tinywood/frog.md): the tongue (a pink line with a sticky tip, rebuilt every drawn
// frame between the mouth and the tip), the gnat he catches when idle, bubbles under water, splash droplets and the
// hooks into the water module (ripple rings, the contact rings of a swimmer, the dither over a diver). Everything
// here costs nothing while it is not in use (the tongue and the gnat are hidden, no particles are written).

const lin = (hex) => hexToLinear(hex);

// ---- the tongue ----------------------------------------------------------------------------------------------------

const SIDES = 6;
const BLOB_W = 8, BLOB_H = 5;

/** a pink tongue from a root to a tip: tongue.set(root, tip, k) every drawn frame while it is out, tongue.hide() */
export function makeTongue(ctx) {
  const mat = makeMaterial({ ramp: RAMP.pink, grain: 0.04, mottle: 0, speckle: 0.4, sunK: 0.5, skyK: 0.26, wrap: 0.35, lift: 0.09, snow: 0, wet: 0.7, outline: 0.85, lampK: 1.1 });
  // the shaft: two rings of SIDES (root, tip); the tip: a small ball
  const unit = new THREE.SphereGeometry(1, BLOB_W, BLOB_H).toNonIndexed();
  const nb = unit.attributes.position.count;
  const ns = SIDES * 6;
  const pos = new Float32Array((ns + nb) * 3);
  const nrm = new Float32Array((ns + nb) * 3);
  const geo = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const na = new THREE.BufferAttribute(nrm, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pa);
  geo.setAttribute('normal', na);
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((ns + nb) * 2), 2));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  // the ball's unit vertices (its normals are the same vectors)
  const UB = unit.attributes.position.array.slice();
  for (let i = 0; i < nb * 3; i++) nrm[ns * 3 + i] = UB[i];
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'frog:tongue';
  mesh.frustumCulled = false;
  mesh.layers.enable(LAYER_SHADOW);
  mesh.visible = false;
  ctx.scene.add(mesh);

  const d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const ring = new Float32Array(SIDES * 6); // per side: cos, sin (precomputed)
  for (let k = 0; k < SIDES; k++) {
    ring[k * 2] = Math.cos((k / SIDES) * TAU);
    ring[k * 2 + 1] = Math.sin((k / SIDES) * TAU);
  }
  return {
    mesh,
    /** draw the tongue from root to tip; r0, r1 the shaft's radius at each end, rb the tip's ball */
    set(root, tip, r0 = 0.046, r1 = 0.04, rb = 0.082) {
      d.subVectors(tip, root);
      const len = d.length();
      if (len < 0.02) {
        mesh.visible = false;
        return;
      }
      d.multiplyScalar(1 / len);
      u.crossVectors(d, Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize();
      v.crossVectors(u, d).normalize();
      let o = 0;
      const put = (k, end) => {
        const c = ring[(k % SIDES) * 2], s = ring[(k % SIDES) * 2 + 1];
        const P = end ? tip : root, r = end ? r1 : r0;
        const nx = u.x * c + v.x * s, ny = u.y * c + v.y * s, nz = u.z * c + v.z * s;
        pos[o] = P.x + nx * r;
        pos[o + 1] = P.y + ny * r;
        pos[o + 2] = P.z + nz * r;
        nrm[o] = nx;
        nrm[o + 1] = ny;
        nrm[o + 2] = nz;
        o += 3;
      };
      // wound counter-clockwise seen from outside (the engine draws front faces only)
      for (let k = 0; k < SIDES; k++) {
        put(k, 0); put(k + 1, 1); put(k + 1, 0);
        put(k, 0); put(k, 1); put(k + 1, 1);
      }
      for (let i = 0; i < nb; i++) {
        pos[o] = tip.x + UB[i * 3] * rb;
        pos[o + 1] = tip.y + UB[i * 3 + 1] * rb * 0.85;
        pos[o + 2] = tip.z + UB[i * 3 + 2] * rb;
        o += 3;
      }
      pa.needsUpdate = true;
      na.needsUpdate = true;
      mesh.visible = true;
    },
    hide() {
      mesh.visible = false;
    },
    dispose() {
      ctx.scene.remove(mesh);
      geo.dispose();
    },
  };
}

// ---- the gnat (the idle catch) and the little particles ---------------------------------------------------------------

const GNAT = lin('#3a3b30');
const GNAT_WING = lin('#e4e6cf');
const BUBBLE = lin('#a7c4bd');
const BUBBLE2 = lin('#c8dad3');
const DROP = [lin('#8fb0a8'), lin('#b3cbc4'), lin('#6f918b')];

export function makeFrogFx(ctx) {
  const dots = new Particles({ capacity: 6, lit: 1, name: 'frog:gnat' });
  ctx.scene.add(dots.points);
  const shared = ctx.fx || null; // Tiny Wood's hero effects (characters-fx.js), when the controls installed them
  const rnd = (a, b) => a + Math.random() * (b - a);
  return {
    dots,
    /** the gnat at (x, y, z): a dark speck with a pale wing glint now and then (n: how many to draw, 0 hides it) */
    gnat(x, y, z, t, on = true) {
      if (!on) {
        dots.setCount(0);
        return;
      }
      // a pale mote that catches the light (its wings), a dark speck beside it now and then: the way gnats read
      // dancing in a sunbeam
      dots.write(0, x, y, z, 1, 0, GNAT_WING[0], GNAT_WING[1], GNAT_WING[2], 0.9);
      const body = Math.sin(t * 23) > 0.2;
      if (body) dots.write(1, x, y - 0.04, z, 1, 0, GNAT[0], GNAT[1], GNAT[2], 0);
      dots.setCount(body ? 2 : 1);
    },
    /** a bubble rising from (x, y, z) to the surface at `top` */
    bubble(fxk, x, y, z, top) {
      const life = Math.max(0.25, (top - y) / 0.55);
      fxk.lit.emit({ x: x + rnd(-0.03, 0.03), y, z: z + rnd(-0.03, 0.03), vx: rnd(-0.05, 0.05), vy: 0.55, vz: rnd(-0.05, 0.05), gravity: -0.2, drag: 0.6, life, size: 1, color: Math.random() < 0.5 ? BUBBLE : BUBBLE2 });
    },
    /** droplets where he goes in or comes out (k 0..1.5: how hard) */
    splash(fxk, x, y, z, k = 1) {
      if (shared?.splash) {
        shared.splash(x, y, z, Math.round(4 + 8 * k), k);
        return;
      }
      const n = Math.round(4 + 9 * k);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, r = rnd(0.4, 1.3) * (0.6 + 0.5 * k);
        fxk.lit.emit({ x: x + Math.cos(a) * 0.12, y: y + 0.03, z: z + Math.sin(a) * 0.12, vx: Math.cos(a) * r, vy: rnd(1.4, 2.8) * (0.55 + 0.45 * k), vz: Math.sin(a) * r, gravity: 9, drag: 0.6, life: rnd(0.3, 0.55), size: 1, color: DROP[i % 3] });
      }
    },
    /** a few drips falling off him as he climbs out */
    drips(fxk, x, y, z, n = 3) {
      for (let i = 0; i < n; i++) fxk.lit.emit({ x: x + rnd(-0.2, 0.2), y: y + rnd(0.1, 0.4), z: z + rnd(-0.2, 0.2), vx: 0, vy: -0.2, vz: 0, gravity: 7, drag: 0.2, life: rnd(0.2, 0.4), size: 1, color: DROP[i % 3] });
    },
    dispose() {
      ctx.scene.remove(dots.points);
    },
  };
}

// ---- the water module's hooks -----------------------------------------------------------------------------------------

/**
 * What the frog asks of the water module (ctx.modules.water), whichever of these it offers; each is a no-op when it
 * does not. Looked up at call time, so a water module that loads or changes later is picked up.
 *   ripple(x, z, k)            a ring where he kicks, lands or a bubble pops
 *   splash(x, z, k)            a splash where he goes in (else a big ripple)
 *   swimmer(id, state | null)  the contact rings round him while he floats: { x, z, rx, rz, ry, k }
 *   diver(id, state | null)    the dither over him while he is under: { x, z, r, depth (0..1) }
 */
export function waterHooks(ctx) {
  const W = () => ctx.modules?.water || null;
  const call = (names, ...args) => {
    const w = W();
    if (!w) return undefined;
    for (const n of names) if (typeof w[n] === 'function') return w[n](...args);
    return undefined;
  };
  return {
    get on() {
      return !!W();
    },
    ripple: (x, z, k = 1) => call(['ripple', 'ring'], x, z, k),
    splash: (x, z, k = 1) => {
      const w = W();
      if (!w) return;
      if (typeof w.splash === 'function') w.splash(x, z, k);
      else if (typeof w.ripple === 'function') w.ripple(x, z, k * 1.6);
    },
    swimmer: (id, st) => call(['swimmer', 'float', 'floater'], id, st),
    diver: (id, st) => call(['diver', 'under'], id, st),
  };
}
