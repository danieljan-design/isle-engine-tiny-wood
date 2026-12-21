import * as THREE from 'three';
import { makeMaterial, makeVaryingMaterial } from '../../engine/material.js';
import { defineRamp } from '../../engine/palette.js';
import { vary } from '../../engine/geo.js';
import { hallMats } from './hall-dress.js';
import { silverFlameMat } from './props-lights.js';

// The far areas' shared helpers (the dark rework, Dec 5 2026; docs/tinywood/east.md). Used by mossrock.js and
// eastland.js. The kit itself (dark-kit.js) does the dressing; this file keeps what the two far areas share:
//
//   claim(K)                 -> mark(): call before building, then take() returns what the kit listed since, and
//                               takes it out of the kit's shared lists (anchors, flames, cocoons, totems), so the heart
//                               module's lists and its five-totem count stay its own
//   wireList(world, anchors, flames)   registers them in the fight's registries, the way dark.js wire() does
//   clearUnder(ctx, solids)  flora's ground cover cleared from under our things
//   frame(x, z, ry)          a local frame: P(lx, lz) -> [x, z], the local axes
//   eastMats()               two materials of our own: the silver beacon flame, hacked plant stalks
//   hackedStalk(b, M, x, y, z, o)   a plant stem hacked off near the ground, the cut face pale and fresh
//
// Nothing here allocates per frame.

/** take what the kit listed while one area was built out of the kit's shared lists */
export function claim(K) {
  const keys = ['anchors', 'flames', 'cocoons', 'totems'];
  let at = null;
  return {
    mark() {
      at = Object.fromEntries(keys.map((k) => [k, K[k].length]));
      at.solids = K.solids.length;
    },
    take() {
      const out = {};
      for (const k of keys) out[k] = K[k].splice(at[k], K[k].length - at[k]);
      out.solids = K.solids.slice(at.solids);
      return out;
    },
  };
}

/** register anchors and flames in the fight's registries (fight-registry.js), as dark.js wire() does */
export function wireList(world, anchors, flames) {
  for (const a of anchors) {
    if (a.wired) continue;
    a.wired = true;
    a.onHit = (arrow) => {
      a.hit(arrow);
    };
    world.targets?.add(a);
  }
  for (const f of flames) {
    if (f.wired) continue;
    f.wired = true;
    world.flames?.add(f);
  }
  return { targets: anchors.length, flames: flames.length };
}

/** clear flora's ground cover from under the given footprints [{ x, z, r }] */
export function clearUnder(ctx, solids, extra = null) {
  const F = ctx.modules?.flora;
  if (!F?.clearGround || !solids.length) return 0;
  return F.clearGround((x, z) => {
    for (let i = 0; i < solids.length; i++) {
      const c = solids[i];
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < c.r * c.r) return true;
    }
    return extra ? extra(x, z) : false;
  });
}

/** a local frame at (x, z) turned ry: local +z runs along (sin ry, cos ry), local +x along (cos ry, -sin ry) */
export function frame(x, z, ry) {
  const s = Math.sin(ry), c = Math.cos(ry);
  return {
    x, z, ry, fwd: [s, c], side: [c, -s],
    P: (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c],
  };
}

let mats = null;
export function eastMats() {
  if (mats) return mats;
  hallMats(); // the silver flame's ramp ('thall.flame')
  // a hacked stalk: the stem's dull green going brown (ramp), the cut's pale wet pith (ramp2)
  defineRamp('teast.stalk', ['#141a10', '#1c2414', '#26301a', '#323c20', '#3f4a27', '#4d582f']);
  defineRamp('teast.pith', ['#3c3e2c', '#5a5c40', '#7a7a56', '#99976c', '#b4b084', '#c8c39a']);
  mats = {
    // the beacon's flame: silver-white, brighter than any lantern (as props-lights.js's beacons)
    // (fixer D, Dec 7: CRITIC-final 13) the five beacons' silver fire (props-lights.js), glow 0.55 (fixer B had 1.13 here)
    flame: silverFlameMat(),
    stalk: makeVaryingMaterial({ ramp: 'teast.stalk', ramp2: 'teast.pith', grain: 0.4, mottle: 0.3, mottleScale: 3, pattern: 'streaks', patternSize: [0.2, 1.4], patternAmt: 0.5, sunK: 0.52, skyK: 0.26, outline: 0.85, snow: 0 }),
  };
  return mats;
}

/**
 * a plant stem hacked off near the ground: a thick fibrous stub, the cut slanted and pale, a split strip of rind,
 * the top lying beside it, wilted. o: r (the stem's radius), h (the stub's height), ry, seed, top (false: no top)
 */
export function hackedStalk(b, M, x, y, z, o = {}) {
  const r = o.r ?? 0.16, h = o.h ?? 0.45, ry = o.ry ?? 0, sd = o.seed ?? 1;
  const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y - 0.08, z);
  // the stub: a cylinder whose top is cut on a slant (the high side away from the blow)
  const g = new THREE.CylinderGeometry(r * 0.92, r, h, 7, 2).translate(0, h / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > h - 0.01) p.setY(i, h - 0.22 * r * 2 + (p.getX(i) / r) * 0.22 * r * 2 * 0.9);
  }
  g.computeVertexNormals();
  const n = g.toNonIndexed();
  const c = new Float32Array(n.attributes.position.count * 3);
  const np = n.attributes.position;
  for (let i = 0; i < np.count; i++) {
    const top = np.getY(i) > h * 0.55 && n.attributes.normal.getY(i) > 0.6;
    c[i * 3] = 0.5 + (top ? 0.18 : 0.02 * Math.sin(i + sd));
    c[i * 3 + 1] = top ? 1 : 0;
  }
  n.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  b.add(n, M.stalk, m);
  // a split strip of rind peeled down
  b.add(vary(new THREE.BoxGeometry(r * 0.5, h * 0.7, 0.02).translate(0, -h * 0.3, 0), -0.05, 0.3), M.stalk, m.clone().multiply(new THREE.Matrix4().makeTranslation(-r, h * 0.9, 0)).multiply(new THREE.Matrix4().makeRotationZ(0.5)));
  if (o.top !== false) {
    // the cut-off top, lying wilted beside it
    const l = h * 3.2;
    const tm = new THREE.Matrix4().makeRotationY(ry + 1.2 + Math.sin(sd) * 0.4).setPosition(x + Math.cos(ry) * r * 2.2, y + r * 0.5, z - Math.sin(ry) * r * 2.2);
    b.add(vary(new THREE.CylinderGeometry(r * 0.6, r * 0.85, l, 6).rotateZ(Math.PI / 2).translate(l / 2, 0, 0), -0.08, 0.05), M.stalk, tm);
    b.add(vary(new THREE.CircleGeometry(r * 0.85, 7).rotateY(-Math.PI / 2), 0.15, 1), M.stalk, tm);
  }
}
