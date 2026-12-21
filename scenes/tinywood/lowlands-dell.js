import * as THREE from 'three';
import { at, vary, flat, boxC, cyl, cone, blob, tube } from '../../engine/geo.js';
import { Rng, vnoise } from '../../engine/noise.js';
import { Geo, leaf } from './lowlands-geo.js';
import { hallMats } from './hall-dress.js';
import { lowMats, geoMesh, mistMesh } from './lowlands-kit.js';

// Leafdown Dell, the old battlefield (STORY-gloam section 4; docs/tinywood/lowlands.md). Giant fallen leaves lie
// over the terraces, and under and between them is what is left of an old fight between the hall's wardens and the
// orcs: bones, rusted helms, broken spears and leaf shields, a shattered moth banner on a leaning pole, an orc cleaver
// stuck in a root, old blood long dried, a cairn with a helm on top, one orc totem. A low mist. At the Glowcap end,
// fresh webs and two old cocoons: the spiders are moving in.
//
// buildDell(ctx, K, S) -> { leaves, banner, cairn, totem, cocoons, posts, mist }

const TAU = Math.PI * 2;
const PI = Math.PI;

// the moth: our own sign, 13 by 9 (silver on deep green)
const MOTH = [
  '..#.......#..',
  '...#.....#...',
  '####..#..####',
  '#####.#.#####',
  '.####.#.####.',
  '..###.#.###..',
  '.###..#..###.',
  '.##...#...##.',
  '.....#.#.....',
];

export function buildDell(ctx, K, S) {
  const { world, layout: L, scene } = ctx;
  const H = K.H;
  const D = L.DELL;
  const rng = new Rng(4471);
  const M = K.M;
  const HM = hallMats();
  const LM = lowMats();
  const b = S.b;
  // a point in the dell: u along it (0 its north-east end, 1 at Glowcap), `a` metres to its south-east side
  const dp = (u, a) => [D.a.x + D.dir.x * D.len * u + D.dir.z * a, D.a.z + D.dir.z * D.len * u - D.dir.x * a];
  const onPath = (x, z, m) => {
    const p = L.pathAt(x, z);
    return p.d < p.w + m;
  };
  const off = (x, z, m = 1.0) => K.clear(x, z, m);
  const inDell = (x, z) => L.edgeDist(x, z) > 1.2 && H(x, z) < -6.5;

  // ---- the giant fallen leaves -------------------------------------------------------------------------------
  // [kind, u, across, length, turn (degrees), curl, lift, twist, slot]. Two lie flat over the trail (you walk over
  // them); the rest curl and lift their tips. Slots: 0 brown, 1 rust, 2 near black, 3 dry ochre.
  const LEAVES = [
    ['oak', 0.17, 7.5, 8.5, 200, 0.35, 0.12, 0.05, 0],
    ['beech', 0.2, -4.0, 7.0, 330, 0.25, 0.1, -0.08, 3],
    ['chestnut', 0.26, 3.2, 7.5, 95, 0.05, 0.0, 0.0, 1], // over the trail, flat
    ['oak', 0.31, 12.0, 9.5, 150, 0.3, 0.16, 0.08, 1],
    ['beech', 0.36, -9.0, 8.0, 20, 0.3, 0.14, 0.05, 0],
    ['oak', 0.41, -2.0, 6.0, 260, 0.38, 0.2, -0.1, 3],
    ['chestnut', 0.45, 9.0, 8.0, 300, 0.4, 0.12, 0.1, 0],
    ['oak', 0.53, 2.2, 7.0, 40, 0.06, 0.0, 0.0, 2], // over the trail, flat
    ['beech', 0.57, -10.0, 9.0, 120, 0.28, 0.18, 0.06, 1],
    ['oak', 0.62, 12.5, 8.0, 230, 0.34, 0.14, -0.06, 3],
    ['chestnut', 0.68, -5.5, 7.0, 170, 0.35, 0.16, 0.1, 2],
    ['beech', 0.74, 7.0, 7.5, 280, 0.3, 0.12, 0.04, 0],
    ['oak', 0.8, -8.5, 9.0, 60, 0.32, 0.2, 0.0, 1],
    ['beech', 0.86, 4.5, 6.5, 340, 0.3, 0.1, -0.06, 3],
  ];
  const lg = new Geo();
  const leaves = [];
  for (let i = 0; i < LEAVES.length; i++) {
    const [kind, u, a, len, deg, curl, lift, twist, slot] = LEAVES[i];
    const [x, z] = dp(u, a);
    if (!inDell(x, z)) continue;
    const lf = leaf(lg, { kind, x, z, ry: (deg * PI) / 180, L: len, curl, lift, twist, slot, H, seed: 31 + i * 7, light: rng.float(0.06, 0.16) });
    leaves.push(lf);
  }
  // two leaves lie over the dead: draped over a low hump (a fallen warden, a fallen orc), a hand and a helm showing
  const over = [];
  for (const [u, a, deg, kind, slot, who] of [[0.33, 6.5, 250, 'beech', 0, 'warden'], [0.64, -2.6, 70, 'oak', 1, 'orc']]) {
    const [x, z] = dp(u, a);
    const ry = (deg * PI) / 180;
    // the body lies a third of the way along the leaf, across it
    const bx = x + Math.cos(ry) * 2.2, bz = z + Math.sin(ry) * 2.2;
    const hump = (px, pz) => {
      const dx = px - bx, dz = pz - bz;
      const along = dx * Math.cos(ry) + dz * Math.sin(ry), acr = -dx * Math.sin(ry) + dz * Math.cos(ry);
      return 0.55 * Math.exp(-(along * along) / 0.55 - (acr * acr) / 2.2);
    };
    const lf = leaf(lg, { kind, x, z, ry, L: 6.5, curl: 0.22, lift: 0.08, twist: 0, slot, H: (px, pz) => H(px, pz) + hump(px, pz), seed: 77 + over.length, light: 0.08 });
    leaves.push(lf);
    over.push({ x: bx, z: bz, ry, who });
    // what shows from under it: the helm and a hand's bones at one edge, the feet's at the other
    const ex = -Math.sin(ry), ez = Math.cos(ry);
    const w = lf.W * 0.9;
    S.helm(bx + ex * (w + 0.35), bz + ez * (w + 0.35), { kind: who, rust: 0.8, rx: 0.9 });
    S.bone(bx + ex * (w + 0.2) + Math.cos(ry) * 0.6, bz + ez * (w + 0.2) + Math.sin(ry) * 0.6, { l: 0.4 });
    S.bone(bx - ex * (w + 0.25), bz - ez * (w + 0.25), { l: 0.5 });
    S.bone(bx - ex * (w + 0.3) + Math.cos(ry) * 0.3, bz - ez * (w + 0.3) + Math.sin(ry) * 0.3, { l: 0.45 });
    if (who === 'orc') S.skull(bx + ex * (w + 0.9), bz + ez * (w + 0.9), { s: 1.3, horns: true, rz: 1.2 });
    S.bloodPool(bx + ex * (w + 0.2), bz + ez * (w + 0.2), 0.7, { light: -0.28, splats: 1 });
  }
  const leafMesh = geoMesh(lg, LM.leaf, 'tlow:dell:leaves', true);
  scene.add(leafMesh);
  const underLeaf = (x, z) => leaves.some((l) => l.local(x, z));

  // ---- the remains of the fight ----------------------------------------------------------------------------------
  // a free spot near (u, a): on the dell's ground, off the trail by m, not under a leaf
  const spot = (u, a, m = 0.9) => {
    let [x, z] = dp(u, a);
    [x, z] = off(x, z, m);
    for (let k = 0; k < 6 && underLeaf(x, z); k++) [x, z] = off(x + rng.float(-1.5, 1.5), z + rng.float(-1.5, 1.5), m);
    return inDell(x, z) && !underLeaf(x, z) ? [x, z] : null;
  };
  const scatter = (n, u0, u1, a0, a1, fn, m = 0.8) => {
    for (let i = 0; i < n; i++) {
      const p = spot(rng.float(u0, u1), rng.float(a0, a1), m);
      if (p) fn(p[0], p[1], i);
    }
  };
  // bone heaps where the fight was thickest, more along the trail so they read from it
  scatter(6, 0.22, 0.75, -6, 9, (x, z, i) => S.bonePile(x, z, { r: rng.float(0.7, 1.2), n: rng.int(6, 11), skulls: 1 + (i % 2), ribs: 1 }));
  scatter(10, 0.18, 0.82, -9, 12, (x, z, i) => S.skull(x, z, { s: rng.float(0.9, 1.3), horns: i % 3 === 0, rz: rng.float(-0.8, 0.8), rx: rng.float(-0.3, 0.3) }));
  scatter(22, 0.18, 0.85, -10, 13, (x, z) => S.bone(x, z));
  scatter(4, 0.25, 0.75, -8, 10, (x, z) => S.ribCage(x, z, { s: rng.float(0.9, 1.3), rz: rng.float(-1.2, 1.2) }));
  // helms: the wardens' pale and pointed, the orcs' black iron caps, all of them rusted
  scatter(9, 0.2, 0.8, -8, 11, (x, z) => S.helm(x, z, { kind: 'warden', rust: rng.float(0.5, 0.95) }));
  scatter(6, 0.3, 0.8, -8, 11, (x, z) => S.helm(x, z, { kind: 'orc', rust: rng.float(0.6, 1) }));
  // spears: most broken, a few still stuck in at a slant where they were driven
  scatter(9, 0.2, 0.82, -8, 12, (x, z) => S.spear(x, z, { broken: true, lean: rng.float(0.3, 1.2), rust: 0.9 }));
  scatter(5, 0.25, 0.7, -6, 10, (x, z) => S.spear(x, z, { lean: rng.float(0.25, 0.6), rust: 0.95 }), 1.4);
  // old blood: dark, dry, cracked into patches; two long drag marks towards the Glowcap end
  scatter(8, 0.2, 0.8, -6, 10, (x, z) => S.bloodPool(x, z, rng.float(0.6, 1.3), { light: -0.3, splats: 2 }), 0.3);
  {
    const p0 = spot(0.55, -4, 0.3), p1 = spot(0.66, -7, 0.3);
    if (p0 && p1) S.dragMark(p0[0], p0[1], p1[0], p1[1], 0.5);
    const p2 = spot(0.7, 9, 0.3), p3 = spot(0.82, 6, 0.3);
    if (p2 && p3) S.dragMark(p2[0], p2[1], p3[0], p3[1], 0.45);
  }

  // leaf shields: a pointed leaf of pale wood, a silver rim, a raised midrib; lying face up, face down, one propped
  const shieldGeo = (() => {
    const sh = new THREE.Shape();
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const t = i / n, w = 0.36 * Math.pow(Math.sin(PI * t), 0.8);
      const y = -0.55 + t * 1.1;
      i ? sh.lineTo(w, y) : sh.moveTo(0, y);
    }
    for (let i = n - 1; i > 0; i--) {
      const t = i / n, w = 0.36 * Math.pow(Math.sin(PI * t), 0.8);
      sh.lineTo(-w, -0.55 + t * 1.1);
    }
    const face = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false, curveSegments: 2 });
    return face;
  })();
  const shield = (x, z, o = {}) => {
    const y = H(x, z);
    const m = at(x, y + (o.y ?? 0.06), z, o.ry ?? rng.float(0, TAU), 1, o.rx ?? -PI / 2, o.rz ?? rng.float(-0.15, 0.15));
    b.add(vary(shieldGeo.clone(), rng.float(-0.12, 0.04), 0), HM.pairs.pale, m);
    b.add(vary(shieldGeo.clone().scale(1.1, 1.06, 0.6).translate(0, 0, -0.02), 0.05, 1), HM.pairs.pale, m);
    b.add(vary(boxC(0.05, 0.95, 0.05).translate(0, 0, 0.06), 0.1, 0), HM.pairs.pale, m);
    // a split in it, or an orc's arrow through it
    if (o.split) b.add(vary(boxC(0.03, 0.5, 0.08).translate(0.08, 0.15, 0.03), -0.4, 0), HM.pairs.pale, m);
    K.solids.push({ x, z, r: 0.6 });
  };
  scatter(6, 0.2, 0.8, -7, 10, (x, z, i) => shield(x, z, { split: i % 2 === 0, rx: i % 3 === 2 ? PI / 2 : -PI / 2 }));
  {
    // one propped against a broken spear, as if its warden set it down and did not come back
    const p = spot(0.44, 5.5, 1.2);
    if (p) {
      shield(p[0], p[1], { y: 0.6, rx: -0.35, ry: 0.4, split: true });
      S.spear(p[0] - 0.4, p[1] - 0.5, { broken: true, lean: 0.2 });
    }
  }

  // ---- the shattered moth banner on a leaning pole -------------------------------------------------------------
  let banner = null;
  {
    const p = spot(0.38, 1.0, 1.4) || spot(0.38, -3, 1.4);
    if (p) {
      const [x, z] = p;
      const y = H(x, z);
      const ry = 0.9, lean = 0.42, h = 4.2;
      const pole = at(x, y - 0.25, z, ry, 1, 0, lean);
      b.add(vary(cyl(0.055, 0.075, h, 6), 0.05, 0), HM.pairs.pale, pole);
      // snapped near its top: a jagged stub, the head lying in the leaves
      b.add(vary(cone(0.055, 0.25, 5), 0.1, 0), HM.pairs.pale, pole.clone().multiply(at(0, h, 0, 0, 1, 0.4, 0)));
      const cross = pole.clone().multiply(at(0, h - 0.45, 0));
      b.add(vary(cyl(0.03, 0.03, 1.5, 5).rotateZ(PI / 2).translate(0.62, 0, 0), 0.1, 1), HM.pairs.pale, cross);
      // the cloth: a grid of cells, the moth painted cell by cell; torn through, its lower corner gone
      const cw = 0.105, cols = MOTH[0].length + 2, rows = 19;
      const pos = [], col = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const nn = vnoise(c * 0.6, r * 0.5, 41);
          if (r > 11 && c + (r - 11) * 1.4 > cols - 2) continue; // the torn-away corner
          if (r > 4 && nn > 0.74) continue; // holes
          if (r === rows - 1 && c % 3 !== 1) continue; // ragged hem
          if (c >= 5 && c <= 6 && r >= 7 && r <= 14) continue; // a rip down it
          const silver = r >= 2 && r - 2 < MOTH.length && c >= 1 && c - 1 < MOTH[0].length && MOTH[r - 2][c - 1] === '#';
          const x0 = c * cw, x1 = x0 + cw, y0 = -r * cw, y1 = y0 - cw;
          // it hangs in folds, and sags where it is torn
          const fz = (xx, yy) => 0.06 * Math.sin(xx * 9 + yy * 2) + (yy < -1.1 ? 0.05 * (yy + 1.1) * 3 : 0);
          for (const [px, py] of [[x0, y0], [x0, y1], [x1, y0], [x1, y0], [x0, y1], [x1, y1]]) pos.push(px, py, fz(px, py));
          const li = (silver ? 0.12 : -0.04) + (nn - 0.5) * 0.2 - (r > 13 ? 0.1 : 0);
          for (let k = 0; k < 6; k++) col.push(0.5 + li, silver ? 1 : 0, 0);
        }
      }
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      cg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      cg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
      cg.computeVertexNormals();
      b.add(cg, HM.pairs.banner, cross.clone().multiply(at(0.02, -0.02, 0.04, 0, 1, 0, -lean * 0.8)));
      // the piece torn off it, lying in the leaves at the pole's foot
      const pp = [], pc = [];
      for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
        if (c + r > 8 || vnoise(c, r, 43) > 0.8) continue;
        const x0 = c * cw, x1 = x0 + cw, z0 = r * cw, z1 = z0 + cw;
        for (const [px, pz] of [[x0, z0], [x0, z1], [x1, z0], [x1, z0], [x0, z1], [x1, z1]]) pp.push(px, 0.02 * Math.sin(px * 11 + pz * 7), pz);
        const s = (r + c) % 4 === 1 && r > 1;
        for (let k = 0; k < 6; k++) pc.push(0.42 + (s ? 0.1 : 0), s ? 1 : 0, 0);
      }
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
      pg.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3));
      pg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pp.length / 3) * 2), 2));
      pg.computeVertexNormals();
      const fx = x + Math.cos(ry) * 0.9, fz = z - Math.sin(ry) * 0.9;
      b.add(pg, HM.pairs.banner, at(fx, H(fx, fz) + 0.05, fz, ry + 0.7));
      // the pole's snapped head
      b.add(vary(cyl(0.05, 0.055, 0.8, 5), 0.0, 0), HM.pairs.pale, at(fx + 0.6, H(fx + 0.6, fz) + 0.06, fz + 0.3, 0.3, 1, PI / 2, 0));
      world.addCollider({ x, z, r: 0.18, kind: 'pole' });
      K.solids.push({ x, z, r: 1.0 });
      banner = { x, z, y, ry, lean };
      S.bonePile(x - 0.9, z + 0.8, { r: 0.6, n: 6, skulls: 1, ribs: 1 });
      S.helm(x + 0.5, z - 0.7, { kind: 'warden', rust: 0.7 });
    }
  }

  // ---- an orc cleaver stuck in a root -----------------------------------------------------------------------------
  let cleaver = null;
  {
    // on the second riser (the terrace step at u 0.48), towards the bank side, a root arching out of the leaf litter
    const p = spot(D.terraces[1][0] - 0.015, -3.5, 1.4);
    if (p) {
      const [x, z] = p;
      const ry = Math.atan2(D.dir.z, -D.dir.x) + 0.3;
      const cs = Math.cos(ry), sn = Math.sin(ry);
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8 - 0.5;
        const px = x + cs * t * 3.6, pz = z - sn * t * 3.6;
        pts.push(new THREE.Vector3(px, H(px, pz) + 0.62 * Math.cos(t * PI) - 0.25, pz));
      }
      b.add(vary(tube(pts, 0.17, 7), 0.02, 0.15), M.wood, at());
      // the cleaver: a broad black blade bitten into the root's crown, its handle up, a rag of hide on it
      const top = pts[4];
      const m = at(top.x, top.y + 0.1, top.z, ry + PI / 2, 1, 0.25, 0.15);
      const blade = new THREE.Shape();
      blade.moveTo(-0.3, 0);
      blade.lineTo(0.32, 0);
      blade.lineTo(0.36, 0.22);
      blade.lineTo(0.22, 0.3);
      blade.lineTo(0.05, 0.27);
      blade.lineTo(0.0, 0.31);
      blade.lineTo(-0.12, 0.26);
      blade.lineTo(-0.3, 0.3);
      const bg = new THREE.ExtrudeGeometry(blade, { depth: 0.03, bevelEnabled: false }).translate(0, -0.12, -0.015);
      b.add(vary(bg, 0.05, 0.7), M.metal, m);
      b.add(vary(cyl(0.035, 0.04, 0.6, 5).translate(0, 0.17, 0), 0.05, 0.2), M.wood, m.clone().multiply(at(-0.26, 0, 0, 0, 1, 0, 0.5)));
      b.add(vary(boxC(0.09, 0.18, 0.1), 0.1, 0), M.hide, m.clone().multiply(at(-0.42, 0.45, 0, 0, 1, 0, 0.5)));
      world.addCollider({ x, z, r: 0.45, top: top.y + 0.2, kind: 'root' });
      K.solids.push({ x, z, r: 1.9 });
      cleaver = { x: top.x, y: top.y, z: top.z };
      S.skull(x + sn * 0.9, z + cs * 0.9, { s: 1.4, horns: true, rz: 1.0 });
      S.bloodPool(x + sn * 0.6, z + cs * 0.6, 0.8, { light: -0.32 });
    }
  }

  // ---- a cairn of stones with a helm on top ------------------------------------------------------------------------
  let cairn = null;
  {
    const p = spot(0.3, 7.0, 1.5);
    if (p) {
      const [x, z] = p;
      const y = H(x, z);
      const rings = [[7, 0.75, 0.22], [6, 0.55, 0.2], [4, 0.36, 0.18], [3, 0.18, 0.15]];
      let hh = 0.12;
      for (const [n, rr, sr] of rings) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + hh * 3;
          b.add(vary(flat(blob(sr * rng.float(0.9, 1.25), { detail: 1, lump: 0.18, seed: i + hh * 10, squash: 0.62 })), rng.float(-0.15, 0.05), 0), M.pale, at(x + Math.cos(a) * rr, y + hh, z + Math.sin(a) * rr, a));
        }
        hh += sr * 1.15;
      }
      b.add(vary(flat(blob(0.2, { detail: 1, lump: 0.15, seed: 3, squash: 0.6 })), -0.1, 0), M.pale, at(x, y + hh, z));
      S.helm(x, z, { y: y + hh + 0.08, kind: 'warden', rust: 0.35, rx: 0.05, rz: 0.08, ry: 0.8 });
      // a broken spear leant on it and a ring of small stones round its foot
      S.spear(x + 0.7, z + 0.2, { broken: true, lean: 0.5, ry: 2.4 });
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * TAU;
        b.add(vary(flat(blob(0.1, { detail: 0, lump: 0.2, seed: i, squash: 0.6 })), 0.05, 0), M.pale, at(x + Math.cos(a) * 1.25, H(x + Math.cos(a) * 1.25, z + Math.sin(a) * 1.25) + 0.04, z + Math.sin(a) * 1.25));
      }
      world.addCollider({ x, z, r: 0.85, top: y + hh + 0.4, kind: 'cairn' });
      K.solids.push({ x, z, r: 1.4 });
      cairn = { x, y, z, top: y + hh + 0.4 };
    }
  }

  // ---- one orc totem, where they made their last stand -------------------------------------------------------------
  let totem = null;
  {
    const p = spot(0.6, 6.5, 1.4);
    if (p) {
      totem = S.totem({ id: 'totem.dell', x: p[0], z: p[1], ry: -0.6 });
      S.bonePile(p[0] + 0.9, p[1] + 0.5, { r: 0.7, n: 7, skulls: 2, ribs: 0 });
      S.helm(p[0] - 0.6, p[1] + 0.7, { kind: 'orc', rust: 0.9 });
    }
  }

  // ---- dead thorn on the dell's flanks --------------------------------------------------------------------------
  scatter(4, 0.3, 0.85, -12, -7, (x, z) => S.thorn(x, z, { s: rng.float(1.0, 1.5) }), 2.0);
  scatter(3, 0.3, 0.85, 11, 15, (x, z) => S.thorn(x, z, { s: rng.float(1.0, 1.5) }), 2.0);

  // ---- fresh webs at the Glowcap end: the spiders moving in. Two old cocoons --------------------------------------
  const cocoons = [];
  {
    // three dead stems on the north-west flank of the lowest terrace, webbed between, the cocoons on a cable
    const st = [];
    const cand = [[0.83, -4.5], [0.86, -6.5], [0.9, -4.0], [0.84, -3.0], [0.92, -6.0], [0.88, -2.5], [0.8, -5.5], [0.95, -3.5]];
    for (const [u, a] of cand) {
      if (st.length >= 3) break;
      const p = spot(u, a, 1.8);
      if (!p || st.some((q) => Math.hypot(q.x - p[0], q.z - p[1]) < 3 || Math.hypot(q.x - p[0], q.z - p[1]) > 7)) continue;
      st.push(S.deadStem(p[0], p[1], { h: 6 + st.length * 0.7, bend: [rng.float(-0.4, 0.4), rng.float(-0.4, 0.4)] }));
    }
    if (st.length < 2) console.warn('[lowlands] the dell webs found no room');
    if (st.length >= 2) {
      for (let i = 0; i < st.length; i++) {
        const A = st[i], B = st[(i + 1) % st.length];
        if (st.length === 2 && i === 1) break;
        S.sheet(A.pointAt(0.85), B.pointAt(0.8), { drop: 5, thick: 1.3, hem: 0.6 });
        S.orb(A.pointAt(0.5), B.pointAt(0.45), { drop: 2.2, size: 1.2 });
      }
      const cab = S.cable(st[0].pointAt(0.95), st[1].pointAt(0.95), { sag: 0.6, band: 0.5 });
      cocoons.push(S.cocoon({ id: 'ld.c1', from: cab(0.35), thread: 0.9, len: 1.7, kind: 'torn', holds: 'old' }));
      cocoons.push(S.cocoon({ id: 'ld.c2', from: cab(0.68), thread: 1.4, len: 1.5, kind: 'bloody', holds: 'old' }));
      // the ground under them: a fan of web down onto the leaves, a few bones
      S.fan(st[0].pointAt(0.3), [st[0].top[0] + 2, H(st[0].top[0] + 2, st[0].top[2]) + 0.05, st[0].top[2]], [st[0].top[0], H(st[0].top[0], st[0].top[2] + 2) + 0.05, st[0].top[2] + 2], { thick: 1.4 });
      const mx = (st[0].x + st[1].x) / 2, mz = (st[0].z + st[1].z) / 2;
      S.bonePile(mx, mz, { r: 0.6, n: 5, skulls: 1, ribs: 0 });
      S.eggSacs(st[1].x + 0.8, st[1].z + 0.5, { n: 2, r: 0.25 });
    }
  }

  // ---- the low mist: lying in the dell's terraces, thickest on the lower treads -------------------------------------
  const ex = [D.a.x, D.b.x].sort((p, q) => p - q), ez = [D.a.z, D.b.z].sort((p, q) => p - q);
  const mist = mistMesh('tlow:dell:mist', H, {
    x0: ex[0] - 22, x1: ex[1] + 22, z0: ez[0] - 22, z1: ez[1] + 22, step: 1.6, lift: 0.5,
    fade: (x, z) => {
      if (L.LOBES.dell.edge(x, z) < 0.5 || H(x, z) > -7.5) return 0;
      const u = L.dellU(x, z);
      return Math.min(1, L.LOBES.dell.edge(x, z) / 5) * Math.min(1, Math.max(0, (u - 0.12) * 4)) * (0.55 + 0.45 * Math.min(1, u * 1.4));
    },
    col: '#a3ada7', night: '#26323a', amount: 0.5,
  });
  scene.add(mist);

  // ---- where foes stand (none are spawned here) --------------------------------------------------------------------
  const posts = [];
  const post = (u, a, kind, note) => {
    const p = spot(u, a, 0.2);
    if (p) posts.push({ x: +p[0].toFixed(2), z: +p[1].toFixed(2), kind, note });
  };
  post(0.27, -1.5, 'orc', 'a scavenger at the top terrace, picking over the dead');
  post(0.34, 9.5, 'orc', 'by the cairn, looting the helm');
  post(0.4, 3.8, 'orc', 'at the banner, on the trail');
  post(0.5, 9.0, 'orc', 'under the big oak leaf');
  post(0.58, 4.5, 'orc', 'at the totem, keeping watch up the dell');
  post(0.63, 9.5, 'orc', 'behind the totem');
  post(0.47, -5.5, 'spider', 'a hunter in the leaf litter by the cleaver root');
  post(0.79, -4.5, 'spider', 'a spinner under the new webs');
  post(0.86, -6.0, 'spider', 'hatchlings under the cocoons');
  post(0.9, -3.0, 'spider', 'a hunter at the dell foot, facing the trail');
  post(0.72, 2.5, 'spider', 'a hunter on the third terrace');
  // (dress2, Dec 7) the spinner's own spot sits under a leaf: look round it for the nearest free one (tried last, so
  // the other posts keep the places they had)
  if (!posts.some((p) => p.note === 'a spinner under the new webs')) {
    for (const [u, a] of [[0.79, -3.5], [0.76, -4.5], [0.82, -4.0], [0.79, -5.5], [0.74, -3.5], [0.84, -5.0], [0.7, -4.5], [0.8, -2.5]]) {
      const n = posts.length;
      post(u, a, 'spider', 'a spinner under the new webs');
      if (posts.length > n) {
        const q = posts[n];
        if (posts.slice(0, n).some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 2.5)) posts.pop();
        else break;
      }
    }
  }

  return { leaves, over, banner, cleaver, cairn, totem, cocoons, posts, mist, leafMesh };
}
