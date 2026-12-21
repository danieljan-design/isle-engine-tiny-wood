import * as THREE from 'three';
import { Rng, smoothstep, vnoise, hash2 } from '../../engine/noise.js';
import { makeVaryingMaterial } from '../../engine/material.js';
import { defineRamp } from '../../engine/palette.js';
import { LAYER_SHADOW as LAYER_SHADOW_ } from '../../engine/core.js';
import { Geo } from '../homestead/flora-geo.js';
import { grassBlade } from './flora-grass.js';
import { surf } from './flora-plants.js';

// Tiny Wood's skyline of giant ordinary things (polish 1, the critic's M1: from the overview the clod was a flat green
// plate, nothing in the wide frame told the scale). Three things here, each a Geo modelled round (0, 0, 0):
//   - crownTuft: the rim's crown of very tall grass (10 to 14 m), every blade arching out over the clouds, so the clod
//     wears a crown of grass;
//   - curledLeaf: a big fallen oak leaf (8 to 10 m) lying over the rim's edge, its sides rolled up and its tip curling
//     over the cloud sea;
//   - giantTrunk: the foot of the canopy tree's trunk, standing in the cloud sea beyond the clod: a wall of bark
//     ridges and root flares far bigger than the clod's own stump, hazed by the distance.
// Mouse metres (DESIGN section 2); flora.js places them (flora-place.js planCrown, placeGiants).

const TAU = Math.PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/**
 * A crown tuft: n blades up to L long from a clump about 1.2 m across, all leaning and arching out along +x (the
 * instance turns +x to face out of the clod), the outer ones drooping past level over the rim; a few shorter upright
 * ones in the heart. Returns { geo, top, reach }.
 */
export function crownTuft(seed, { L = 12, w = 0.56, n = 11 } = {}) {
  const rng = new Rng(seed);
  const g = new Geo();
  let top = 0, reach = 0;
  for (let i = 0; i < n; i++) {
    const outer = i / Math.max(1, n - 1);
    const a = rng.float(-0.95, 0.95) * (0.35 + 0.65 * outer);
    const bx = rng.float(-0.5, 0.5), bz = rng.float(-0.6, 0.6);
    const len = L * rng.float(0.7, 1.0) * (1 - 0.18 * (1 - outer) * rng.float(0, 1));
    const t0 = 0.06 + 0.32 * outer * rng.float(0.6, 1.2);
    const t1 = Math.min(2.3, t0 + rng.float(0.75, 1.55) * (0.6 + 0.6 * outer));
    const r = grassBlade(g, bx, bz, len, w * rng.float(0.86, 1.12), a, {
      tilt0: t0, tilt1: t1, curve: rng.float(1.4, 2.2), twist: rng.float(-0.6, 0.6), light: rng.float(-0.05, 0.06) - 0.04 * (1 - outer), y: -0.2, segs: 8,
    });
    top = Math.max(top, r.top);
    reach = Math.max(reach, r.reach);
  }
  return { geo: g, top, reach };
}

/**
 * A big curled oak leaf lying along +x from its stalk end at the origin: deeply lobed, its two halves rolled up
 * towards the midrib (a half pipe near the stalk, opening towards the tip), the tip curling up and over, a dark
 * midrib and lateral veins as raised ribs. L long. Plain geometry (one ramp, ramp2 for the veins). Returns a Geo.
 */
export function curledLeaf(seed, L = 9) {
  const rng = new Rng(seed);
  const g = new Geo();
  const W = L * 0.34;
  const lobes = rng.float(4.4, 5.0), ph = rng.float(0, 0.6);
  const hw = (u) => {
    const env = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.02)), 0.6) * (0.62 + 0.38 * Math.min(1, u * 1.6));
    return W * env * (0.58 + 0.42 * Math.pow(Math.abs(Math.sin(Math.PI * lobes * u + ph)), 0.5));
  };
  // the roll: each half turns up about the midrib through `roll(u)` radians at its edge
  const roll = (u) => 1.35 - 0.75 * u;
  // the midline: flat on the ground, then the tip lifts and curls back over
  const mid = (u) => {
    const t = smoothstep(0.62, 1.0, u);
    return [u * L - Math.sin(t * 1.6) * L * 0.06, 0.08 + Math.pow(t, 1.6) * L * 0.2];
  };
  const NU = 22, NV = 8;
  const pt = (u, q) => {
    const [mx, my] = mid(u);
    const half = hw(u);
    const s = Math.abs(q) * half; // arc length out from the midrib
    const ang = roll(u) * Math.abs(q);
    const rr = s / Math.max(ang, 1e-3);
    const lat = ang > 1e-3 ? Math.sin(ang) * rr : s;
    const up = ang > 1e-3 ? (1 - Math.cos(ang)) * rr : 0;
    return [mx, my + up, Math.sign(q) * lat];
  };
  surf(g, NU, NV, (i, j) => {
    const u = Math.min(0.995, i / NU);
    const q = (j - NV / 2) / (NV / 2);
    return pt(u, q);
  }, { light: (i, j) => (j === NV / 2 ? -0.2 : Math.abs(j - NV / 2) === NV / 2 ? 0.06 : 0) + rng.float(-0.03, 0.03) - 0.06 * smoothstep(0.7, 1, i / NU), bend: 0.2 });
  // raised veins: dark ribs from the midrib out towards each lobe
  const nv = 5;
  for (let k = 0; k < nv; k++) {
    const u = (k + 0.5 + ph / Math.PI) / (lobes + 0.3);
    if (u >= 0.92) continue;
    for (const sgn of [-1, 1]) {
      const pts = [];
      for (let m = 0; m <= 4; m++) {
        const uu = u + 0.08 * (m / 4);
        const p = pt(uu, sgn * 0.82 * (m / 4));
        pts.push(V(p[0], p[1] + 0.06, p[2]));
      }
      ribbon(g, pts, 0.09, -0.24);
    }
  }
  // the midrib: a thick ridge along the middle, and the stalk
  {
    const pts = [];
    for (let m = -2; m <= 18; m++) {
      const u = Math.max(0, m / 20);
      const p = m < 0 ? [m * 0.25, 0.1, 0] : pt(u, 0);
      pts.push(V(p[0], p[1] + 0.07, p[2]));
    }
    ribbon(g, pts, 0.16, -0.18);
  }
  return g;
}

/** a flat strip along pts, w wide, facing up (veins and ribs) */
function ribbon(g, pts, w, light) {
  let prev = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x, dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    const sx = (-dz / l) * w * 0.5, sz = (dx / l) * w * 0.5;
    const p = pts[i];
    const L0 = g.v(p.x + sx, p.y, p.z + sz, 0, 1, 0, light, 1);
    const R0 = g.v(p.x - sx, p.y, p.z - sz, 0, 1, 0, light, 1);
    if (prev) g.quad(prev[0], L0, R0, prev[1]);
    prev = [L0, R0];
  }
}

/**
 * The foot of the canopy tree's trunk: a lathed column of radius R from y0 (down in the cloud sea) to y1 (out of any
 * frame), its bark in deep vertical ridges that wander a little, buttress roots flaring out at the foot and diving
 * into the clouds. Plain geometry (bark ramp, ramp2 the furrows). Returns { geo }.
 */
export function giantTrunk(seed, { R = 18, y0 = -70, y1 = 150 } = {}) {
  // (expansion, the critic's round 2 M2) real bark at this size: deep furrows between broad ridges, the ridges broken
  // across into plates every few metres (a dark crack between, each plate its own tone), pale lichen spots on the
  // plates' faces, moss in patches low down (ramp2), and the whole hazing to a paler, flatter value up the trunk
  const rng = new Rng(seed);
  const g = new Geo();
  const NA = 160, NY = 72;
  const ridges = 23;
  const ph = Array.from({ length: 4 }, () => rng.float(0, TAU));
  const buttress = (a) => Math.pow(Math.max(0, Math.sin(a * 3 + ph[0])), 6) * 0.7 + Math.pow(Math.max(0, Math.sin(a * 2 + ph[1])), 8) * 0.5;
  const rows = [];
  for (let iy = 0; iy <= NY; iy++) {
    const t = iy / NY;
    const y = y0 + (y1 - y0) * Math.pow(t, 1.35);
    const flare = 1 + 0.28 * Math.pow(1 - smoothstep(y0, y0 + 70, y), 2);
    const haze = smoothstep(5, 150, y);
    const row = [];
    for (let ia = 0; ia <= NA; ia++) {
      const a0 = (ia / NA) * TAU;
      const a = a0 + 0.05 * Math.sin(y * 0.03 + ph[2]);
      const fr = (a * ridges) / TAU + 0.6 * Math.sin(y * 0.021 + a * 2 + ph[3]);
      const ridge = Math.pow(Math.abs(Math.sin(fr * Math.PI)), 0.55);
      // the plates: each ridge broken across every 3 to 5 m (the breaks staggered from ridge to ridge)
      const col = Math.floor(fr);
      const py = y / (3.4 + hash2(col, 3, seed) * 1.6) + hash2(col, 5, seed) * 7;
      const pf = py - Math.floor(py);
      const crack = 1 - smoothstep(0.0, 0.07, Math.min(pf, 1 - pf));
      const plateTone = (hash2(col, Math.floor(py), seed + 1) - 0.5) * 0.12;
      const r = R * flare * (1 + buttress(a0) * (flare - 1) * 1.1) * (0.86 + 0.14 * ridge * (1 - crack * 0.5));
      const x = Math.cos(a0) * r, z = Math.sin(a0) * r;
      // lichen: pale flecks on the plates' faces; moss: patches on the lower trunk, more where it faces north-west
      const lich = ridge > 0.6 && vnoise(a0 * 9, y * 0.35, seed + 7) > 0.76 ? 0.12 : 0;
      const mossN = vnoise(Math.cos(a0) * 2.2 + 4, y * 0.06 + Math.sin(a0) * 2.2, seed + 9);
      // (the gloom, Nov 30) an old forest's trunk: moss climbing far up it in long patches, thickest low and in the
      // furrows' shoulders
      const moss = smoothstep(0.42, 0.6, mossN + 0.15 * Math.cos(a0 - 1.25 * Math.PI)) * (1 - smoothstep(10, 95, y)) * (0.45 + 0.55 * ridge);
      let lt = -0.26 * (1 - ridge) - 0.2 * crack * ridge + plateTone * ridge + 0.05 * ridge + lich;
      // the haze: up the trunk the contrast falls away and the value rises towards the sky's
      // (the gloom) less lift: the trunk stays dark up into the canopy's shade
      lt = lt * (1 - 0.5 * haze) + 0.1 * haze;
      row.push(g.v(x, y, z, Math.cos(a0), 0, Math.sin(a0), lt, moss * (1 - haze)));
    }
    rows.push(row);
  }
  for (let iy = 0; iy < NY; iy++) for (let ia = 0; ia < NA; ia++) g.quad(rows[iy][ia], rows[iy + 1][ia], rows[iy + 1][ia + 1], rows[iy][ia + 1]);
  return { geo: g };
}

// (expansion) the trunks' own bark: a cool blue-grey at a distance's value, moss in a grey-green ramp
// (the gloom, Nov 30) darker and warmer-black bark, the moss a deep cool green
defineRamp('tflora.giantBark2', ['#141618', '#1a1d1d', '#212522', '#2a2e29', '#333830', '#3e4239', '#4a4d43', '#56584d']);
defineRamp('tflora.giantMoss2', ['#16201a', '#1d2b1f', '#253726', '#2f442c', '#3a5133', '#465e3b']);
let GIANT_BARK = null;
const giantBark = () => (GIANT_BARK ||= makeVaryingMaterial({ ramp: 'tflora.giantBark2', ramp2: 'tflora.giantMoss2', doubleSide: true, wrap: 0.2, sunK: 0.55, skyK: 0.34, lift: -0.02, grain: 0.32, mottle: 0.35, mottleScale: 3, outline: 0.32, shadowRecv: 0.4, snow: 0.3, speckle: 0.6, ditherW: 0.4 }));

/**
 * Place the skyline's giants: the curled leaf over the rim's edge (the first of a few spots round the rim where it
 * keeps off every trail and place) and the canopy tree's trunk in the cloud sea at the north-west, beyond the rim (the
 * back from the default turn). The trunk shows while it stands behind or beside the clod from the camera (a wall in
 * front of the clod at the other turns otherwise) and casts no shadow on it. Returns { list, update() }.
 */
export function placeGiants({ scene, world, L, F, H, M, rig }) {
  const C = L.CENTRE || { x: 0, z: -1 };
  const list = [];
  const meshes = [];
  const add = (geo, mat, x, y, z, ry, s, shadow) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.scale.setScalar(s);
    m.name = 'flora:giant';
    if (shadow) m.layers.enable(LAYER_SHADOW_);
    scene.add(m);
    meshes.push(m);
    return m;
  };
  // the leaf: stalk inward about 6.5 m inside the rim, its tip curling over the edge
  {
    const Lf = 12.5;
    // (the east rim by the meadow first, then round the rim)
    const tries = Array.from({ length: 36 }, (_, i) => -28 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 10);
    for (const deg of tries) {
      const a = (deg * Math.PI) / 180;
      const r0 = L.rimRadius(a);
      const sx = C.x + Math.cos(a) * (r0 - 8.5), sz = C.z + Math.sin(a) * (r0 - 8.5);
      let ok = true;
      for (let t = 0; t <= 8.5 && ok; t += 0.8) {
        const px = sx + Math.cos(a) * t, pz = sz + Math.sin(a) * t;
        for (const l of [-2.2, 0, 2.2]) {
          const qx = px - Math.sin(a) * l, qz = pz + Math.cos(a) * l;
          if (F.distSight(qx, qz) < 1.6 || L.zones.fern(qx, qz) > 0.3) ok = false;
        }
      }
      if (!ok) continue;
      const y = H(sx, sz) - 0.05;
      const geo = curledLeaf(6101, Lf).build();
      add(geo, M.giantLeaf, sx, y, sz, -a, 1, true);
      list.push({ kind: 'leaf', x: sx, y, z: sz, a, L: Lf });
      // walkers keep off its rolled sides (the curl stands about a metre and a half)
      for (const t of [1.8, 4.6, 7.6]) world.addCollider?.({ x: sx + Math.cos(a) * t, z: sz + Math.sin(a) * t, r: 1.7, kind: 'leaf' });
      break;
    }
  }
  // the canopy's trunks: far off round the clod, rising out of the cloud sea and out of every frame; the one behind
  // the clod from the camera shows (the default turn's is the biggest, at the north-west)
  const trunks = [];
  [
    // (expansion, the critic's round 2 M2) narrower and further back, so the sky and the clouds show between them and
    // the wood at play zoom; the north-east and south-east ones stand clear of Mossrock and the east land
    { a: 1.25 * Math.PI, R: 22, gap: 52, seed: 6203, ry: 0.4 },
    { a: 1.75 * Math.PI, R: 17, gap: 78, seed: 6211, ry: 1.3 },
    { a: 0.25 * Math.PI, R: 19, gap: 70, seed: 6217, ry: 2.2 },
    { a: 0.75 * Math.PI, R: 16, gap: 62, seed: 6229, ry: 3.1 },
  ].forEach((t) => {
    const d = L.rimRadius(t.a) + t.gap + t.R;
    const x = C.x + Math.cos(t.a) * d, z = C.z + Math.sin(t.a) * d;
    const geo = giantTrunk(t.seed, { R: t.R, y0: -95, y1: 190 }).geo.build();
    // (the furrows' own normals, so the ridges catch the light)
    geo.computeVertexNormals();
    trunks.push({ a: t.a, mesh: add(geo, giantBark(), x, 0, z, t.ry, 1, false) });
    list.push({ kind: 'trunk', x, y: 0, z, r: t.R });
  });
  const _f = new THREE.Vector3();
  function update() {
    // the camera's forward on the ground from its turn (az 45 looks towards the north-west)
    const az = ((rig?.azimuth ?? 45) * Math.PI) / 180;
    _f.set(-Math.sin(az), 0, -Math.cos(az));
    for (const t of trunks) t.mesh.visible = Math.cos(t.a) * _f.x + Math.sin(t.a) * _f.z > 0.4;
  }
  return { list, meshes, update };
}
