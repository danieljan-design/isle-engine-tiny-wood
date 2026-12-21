import * as THREE from 'three';
import { instances, blob, vary } from '../../engine/geo.js';
import { Rng, clamp, lerp } from '../../engine/noise.js';
import { PBuilder } from './props-mat.js';
import {
  A, addThimble, addLadle, addBench, addWoodpile, addWheelbarrow, addBowl, addLoaf, addSack, addAcorn, addCup, addLeaf,
  addTwig, addStalk, seedGeo,
} from './props-shapes.js';
import { buildHall } from './hall-dress.js';

// The Mushroom Hamlet's things (DESIGN section 6): the thimble water butt on the green (an old dimpled brass thimble,
// water standing in it, a twig ladle on its rim), the acorn-cup market (two stalls: bark counters on twig legs,
// leaf awnings on twig poles, acorn-cup bowls of seeds, berries and acorns, seed sacks, the baker's crumb loaf), the
// laundry line (a silk thread between two grass stems, petal-cloth patches pegged on it, flapping), twig benches round
// the green (E: sit), a woodpile of matchstick-like twigs, a heap of acorns and caps, seed piles, a wheelbarrow made
// from half a walnut shell, acorn-cup stools.
//
// (the dark rework, Dec 5) Also `hall` (hall-dress.js: greatLantern, arches, barricade, spots) and `greatLantern`.
//
// Returns { seats, anchors: { thimble, ladle, market: { stalls: [{ x, y, z, ry, counter }] }, laundry, woodpile,
//   wheelbarrow, acornHeap, seedPiles, benches }, laundry: { meshes, update } }

const TAU = Math.PI * 2;
// (final round, Dec 7, cozy leftover 2) the laundry's pastel petal cloths and the basket of washing: off
const PASTEL = false;

export function buildHamlet(ctx, M, kit, silk) {
  const { scene, world, layout: L } = ctx;
  const S = L.SITES;
  const rng = new Rng(5361);
  const anchors = {};
  const seats = [];

  /** the nearest free spot to (x, z) for something of radius r (a widening spiral), or null */
  const near = (x, z, r = 0.5, reach = 4, o = {}) => {
    for (let k = 0; k < 90; k++) {
      const a = k * 2.39996, d = (Math.sqrt(k) / Math.sqrt(90)) * reach;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (o.ok && !o.ok(px, pz)) continue;
      if (kit.free(px, pz, r, o.margin ?? 0.25)) return [px, pz];
    }
    return null;
  };

  // ---- (the dark rework, Dec 5) Lanternhall's dressing first, so the benches and heaps below keep clear of it: the
  // arches, the barricade, the great lantern, the dead, the wounded (hall-dress.js; docs/tinywood/hall.md) ----
  let hall = null;
  try {
    hall = buildHall(ctx, M, kit);
  } catch (e) {
    console.error('[props] hall dressing failed:', e);
  }

  // ---- the thimble water butt on the green ----
  {
    const T = S.butt;
    const y = kit.H(T.x, T.z) - 0.08;
    const b = kit.b(T.x, T.z);
    const P = A(null, T.x, y, T.z, 0.3);
    addThimble(b, M, P, T.r, T.h, 4);
    // the ladle: its bowl hooked over the rim on the camera's side, the handle leaning out
    const lp = A(null, T.x + 0.38, y + T.h - 0.25, T.z + 0.38, -Math.PI / 4, 1, -0.55, 0);
    addLadle(b, M, lp, 1.25);
    kit.collide({ x: T.x, z: T.z, r: T.r + 0.05 });
    kit.pool({ x: T.x, z: T.z, rx: T.r + 0.3, rz: T.r + 0.3, lean: 0.25, strength: 0.75, solid: 0.4 });
    anchors.thimble = { x: T.x, y, z: T.z, r: T.r, top: y + T.h, water: y + T.h - 0.17 };
    world.addInteractable?.({
      // (final round, cozy leftover 6) not a cosy drink: she washes the blood off at the water butt
      id: 'props.thimble', pos: [T.x, y + 1.0, T.z], r: 1.4, label: 'Wash', icon: 'hand',
      onInteract(actor, w) {
        actor?.gesture?.('reach');
        w.emit?.('props', { id: 'thimble', actor });
      },
    });
  }

  // ---- the acorn-cup market: two stalls side by side along the market's length, fronts to the green ----
  {
    // the plan's market faces the green with its length towards the camera (one stall would hide the other): the
    // stalls stand side by side across the view instead, fronts to the south (three-quarters to the camera), on the
    // market's spot, a little west so the anthill trail's start stays clear
    const Mk = { x: S.market.x - 0.2, z: S.market.z + 0.35, ry: 0.2 };
    const stalls = [];
    const c = Math.cos(Mk.ry), s = Math.sin(Mk.ry);
    const toW = (lx, lz) => [Mk.x + lx * c + lz * s, Mk.z - lx * s + lz * c];
    for (const [i, lx] of [[0, -1.3], [1, 1.3]]) {
      const [x, z] = toW(lx, 0);
      const y = kit.H(x, z);
      const b = kit.b(x, z);
      const P = A(null, x, y, z, Mk.ry);
      const W = 1.95, D = 0.82, Hc = 0.78;
      // the counter: a slab of bark (pale inner face up, the bark's grey outside along its front edge)
      b.add(vary(new THREE.BoxGeometry(W, 0.1, D).translate(0, Hc, 0.05), 0.04), M.wood, P);
      b.add(vary(new THREE.CylinderGeometry(0.09, 0.09, W, 6, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(0, Hc - 0.02, 0.48), -0.02), M.barkGrey, P);
      // a skirt of bark hanging from the counter's front
      b.add(vary(new THREE.BoxGeometry(W - 0.1, 0.5, 0.06).translate(0, Hc - 0.32, 0.44), -0.04), M.bark, P);
      // twig legs
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        addTwig(b, M.bark, M.wood, A(P, sx * (W / 2 - 0.12), 0, 0.05 + sz * (D / 2 - 0.1)), [new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0.01, Hc * 0.5, 0), new THREE.Vector3(0, Hc - 0.04, 0)], { r: [0.05, 0.045], seg: 5, step: 0.25, ends: ['none', 'cut'], lichen: 0.1, seed: 70 + i * 4 + sx + sz * 2 });
      }
      // the awning: four twig poles, two fresh leaves laid over them like shingles, sloping down to the front
      const hb = 2.5, hf = 1.8;
      for (const [px, pz, h] of [[-W / 2 + 0.05, -0.36, hb], [W / 2 - 0.05, -0.36, hb], [-W / 2 + 0.05, 0.5, hf], [W / 2 - 0.05, 0.5, hf]]) {
        addTwig(b, M.bark, M.wood, A(P, px, 0, pz), [new THREE.Vector3(0, -0.12, 0), new THREE.Vector3(0.02, h * 0.5, 0), new THREE.Vector3(0, h + 0.06, 0)], { r: [0.055, 0.045], seg: 5, step: 0.3, ends: ['none', 'cut'], lichen: 0.15, seed: 80 + i * 5 + px * 3 });
      }
      // a cross twig along the back and the front holding the leaves
      for (const [pz, h] of [[-0.36, hb], [0.5, hf]]) addTwig(b, M.barkGrey, M.wood, P, [new THREE.Vector3(-W / 2 - 0.1, h, pz), new THREE.Vector3(0, h + 0.03, pz), new THREE.Vector3(W / 2 + 0.1, h, pz)], { r: [0.045, 0.04], seg: 5, step: 0.3, ends: ['cut', 'cut'], lichen: 0, seed: 85 + i });
      const slope = Math.atan2(hb - hf, 0.86);
      for (const [k, lx2] of [[0, -0.5], [1, 0.48]]) {
        addLeaf(b, M, A(P, lx2, hb + 0.08 + k * 0.03, -0.62, rng.float(-0.06, 0.06), 1, slope, 0), { kind: (i + k) % 2 ? 'oak' : 'beech', len: 2.15, w: 1.22, curl: -0.12, cup: 0.1, droop: 0.12, seed: 91 + i * 2 + k, stalk: 0.32 });
      }
      // the wares: three acorn-cup bowls on the counter (seeds, berries, acorns), the baker's loaf on the second
      const ware = i === 0 ? ['seeds', 'berries', 'acorns'] : ['berries', 'seeds'];
      ware.forEach((f, k) => {
        const bx = -W / 2 + 0.38 + k * (i === 0 ? 0.6 : 0.58);
        addBowl(b, M, A(P, bx, Hc + 0.05, 0.12 + (k % 2) * 0.12, k), 0.22 + (k === 1 ? 0.03 : 0), f, 100 + i * 7 + k);
      });
      if (i === 1) addLoaf(b, M, A(P, 0.42, Hc + 0.05, 0.05, 0.4), 0.75, 107, true);
      // seed sacks at the stall's side (one open, full of seeds) and an acorn-cup stool in front
      const sx = (i === 0 ? -1 : 1) * (W / 2 + 0.42);
      addSack(b, M, A(P, sx, 0, -0.1, rng.float(0, TAU)), 1.0, 110 + i);
      const mouth = addSack(b, M, A(P, sx * 1.02, 0, 0.62, rng.float(0, TAU)), 0.9, 112 + i, true);
      b.add(vary(blob(0.22, { detail: 1, lump: 0.1, seed: 5 + i, squash: 0.45 }), -0.05), M.seed, A(P, sx * 1.02, mouth - 0.02, 0.62));
      for (let q = 0; q < 6; q++) b.add(seedGeo('spindle', 0.8, q), M.seed, A(P, sx * 1.02 + rng.float(-0.15, 0.15), mouth + 0.06, 0.62 + rng.float(-0.15, 0.15), rng.float(0, TAU), 1, 0, rng.float(-0.3, 0.3)));
      addCup(b, M, A(P, (i === 0 ? 0.3 : -0.3), 0.36, 1.2, 0, 1, Math.PI, 0), 0.27, 0.36, 120 + i, true);
      // colliders: the counter (a box), the sacks
      kit.collide({ x, z, hw: W / 2 + 0.05, hd: D / 2 + 0.08, ry: -Mk.ry });
      const [sw, sz2] = toW(lx + sx, 0.25);
      kit.collide({ x: sw, z: sz2, r: 0.42 });
      kit.pool({ x, z, rx: W / 2 + 0.3, rz: D / 2 + 0.3, ry: Mk.ry, box: true, lean: 0.3, strength: 0.75 });
      kit.pool({ x: sw, z: sz2, rx: 0.45, rz: 0.55, ry: Mk.ry, strength: 0.6 });
      const [fx, fz] = toW(lx, 0.95);
      stalls.push({ x, y, z, ry: Mk.ry, counter: [x, y + Hc + 0.05, z], front: [fx, y, fz], keeper: toW(lx, -0.85) });
    }
    anchors.market = { stalls };
  }

  // ---- the laundry line: flora's two grass stems when it has them, else our own ----
  const laundry = (() => {
    const FS = ctx.modules?.flora?.stalks;
    const la = S.laundry;
    let A0, B0, tops;
    if (FS?.laundryA && FS?.laundryB) {
      const axis = (f, t) => [f.x + (f.tip[0] - f.x) * t * t, f.y - 0.2 + (f.tip[1] - f.y + 0.2) * t, f.z + (f.tip[2] - f.z) * t * t];
      const hy = 3.35;
      const ta = (hy - (FS.laundryA.y - 0.2)) / (FS.laundryA.tip[1] - FS.laundryA.y + 0.2), tb = (hy + 0.15 - (FS.laundryB.y - 0.2)) / (FS.laundryB.tip[1] - FS.laundryB.y + 0.2);
      A0 = axis(FS.laundryA, clamp(ta, 0.1, 0.9));
      B0 = axis(FS.laundryB, clamp(tb, 0.1, 0.9));
      A0[1] = FS.laundryA.y + hy;
      B0[1] = FS.laundryB.y + hy + 0.15;
      tops = 'flora';
    } else {
      const b = kit.b(la.a.x, la.a.z);
      const st = [];
      for (const [p, seed, h] of [[la.a, 71, 6.8], [la.b, 73, 7.4]]) {
        const y = kit.H(p.x, p.z);
        st.push(addStalk(b, M, A(null, p.x, y, p.z, 0.3), h, { seed, r: 0.15, bend: [0.3, 0.2], blades: 2 }));
        kit.collide({ x: p.x, z: p.z, r: 0.24 });
      }
      A0 = [la.a.x, kit.H(la.a.x, la.a.z) + 3.35, la.a.z];
      B0 = [la.b.x, kit.H(la.b.x, la.b.z) + 3.5, la.b.z];
      tops = 'own';
    }
    // nudge the ends onto the stems' bark (the stems are 0.15 m round), the line between
    const dx = B0[0] - A0[0], dz = B0[2] - A0[2], dl = Math.hypot(dx, dz);
    A0[0] += (dx / dl) * 0.15;
    A0[2] += (dz / dl) * 0.15;
    B0[0] -= (dx / dl) * 0.15;
    B0[2] -= (dz / dl) * 0.15;
    const sag = 0.42;
    const at = (t) => [lerp(A0[0], B0[0], t), lerp(A0[1], B0[1], t) - sag * 4 * t * (1 - t), lerp(A0[2], B0[2], t)];
    silk.sag(A0, B0, sag, 14, { k: 1.15 });
    // a turn of silk round each stem where the line is tied
    for (const p of [A0, B0]) {
      for (let k = 0; k < 4; k++) {
        const a0 = (k / 4) * TAU, a1 = ((k + 1) / 4) * TAU;
        silk.seg([p[0] + Math.cos(a0) * 0.17, p[1] + k * 0.02, p[2] + Math.sin(a0) * 0.17], [p[0] + Math.cos(a1) * 0.17, p[1] + (k + 1) * 0.02, p[2] + Math.sin(a1) * 0.17], { k: 1.1 });
      }
    }
    // the petal cloths: pegged along the line, each a soft rounded-bottom patch (a petal) hanging under it
    const ry = Math.atan2(dx, dz) + Math.PI / 2; // the cloth's plane holds the line
    const geo = new THREE.PlaneGeometry(1, 1, 3, 4).translate(0, -0.5, 0);
    {
      // round the bottom corners into a petal's tip, and give it a slight belly
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        const lo = Math.max(0, -y - 0.55) / 0.45; // 0 .. 1 over the lower part
        p.setX(i, x * (1 - 0.55 * lo * lo));
        p.setY(i, y - 0.08 * Math.cos(x * Math.PI) * lo);
        p.setZ(i, 0.04 * Math.sin(-y * Math.PI) * Math.cos(x * Math.PI * 0.5));
      }
      geo.computeVertexNormals();
    }
    const items = { PC: [], YL: [] };
    const pegs = [];
    const n = 7;
    for (let i = 0; i < n; i++) {
      const t = 0.1 + (i / (n - 1)) * 0.8 + rng.float(-0.03, 0.03);
      const [x, y, z] = at(t);
      const w = rng.float(0.55, 0.85), h = rng.float(0.6, 0.95);
      const kind = i % 4;
      const item = { x, y: y - 0.02, z, ry: ry + rng.float(-0.08, 0.08), s: [w, h, 1], blend: kind % 2, light: rng.float(-0.04, 0.05) };
      // (final round, Dec 7, cozy leftover 2) the pastel petal cloths and their pegs are gone: the bare silk line stays,
      // a strand between two stems like the wood's other threads (the draws above still run, so the seeded hamlet
      // round it is the same)
      if (!PASTEL) continue;
      (kind < 2 ? items.PC : items.YL).push(item);
      // two little twig pegs at the cloth's top corners
      const ux = Math.cos(ry), uz = -Math.sin(ry);
      for (const sd of [-1, 1]) pegs.push([x + ux * sd * w * 0.38, y + 0.02, z + uz * sd * w * 0.38]);
    }
    const meshes = [];
    for (const [k, list] of Object.entries(items)) {
      if (!list.length) continue;
      const m = instances(geo, k === 'PC' ? M.petalPC : M.petalYL, list, { name: `tprops:laundry:${k}`, castShadow: true });
      scene.add(m);
      meshes.push(m);
    }
    const b = kit.b(A0[0], A0[2]);
    for (const p of pegs) b.add(vary(new THREE.CylinderGeometry(0.03, 0.035, 0.2, 5).translate(0, -0.05, 0), 0.06), M.wood, A(null, p[0], p[1], p[2], rng.float(0, TAU), 1, 0, rng.float(-0.2, 0.2)));
    // a basket of clean washing under the line (an acorn cup with a folded petal cloth in it)
    const [bx, , bz] = at(0.62);
    const sp = PASTEL ? near(bx + 0.9, bz, 0.4, 2.0, { margin: 0.1 }) : null; // (final round: no basket of washing)
    if (sp) {
      const yb = kit.H(sp[0], sp[1]);
      addCup(b, M, A(null, sp[0], yb, sp[1], 0.4), 0.38, 0.34, 131, false);
      b.add(vary(blob(0.3, { detail: 1, lump: 0.15, seed: 9, squash: 0.45 }), 0.06, 1), M.sackStraw, A(null, sp[0], yb + 0.36, sp[1]));
      kit.collide({ x: sp[0], z: sp[1], r: 0.42 });
      kit.pool({ x: sp[0], z: sp[1], rx: 0.45, rz: 0.45, strength: 0.6 });
    }
    return { a: A0, b: B0, sag, meshes, stems: tops, at };
  })();
  anchors.laundry = { a: laundry.a, b: laundry.b, sag: laundry.sag, stems: laundry.stems };

  // ---- benches round the green (E: sit), facing it ----
  {
    const G = S.green;
    const benches = [];
    const tries = [205, 150, 330, 255, 100, 20, 60, 290];
    // a bench may stand on the green's soil ring: off the trails, out of the houses, clear of the story's spots and
    // of everything already standing
    const okBench = (x, z) => {
      if (kit.gap(x, z) < 0.5) return false;
      if (L.houseAt?.(x, z, 1.0)) return false;
      for (const k of ['eggNest', 'elder', 'spawn', 'butt']) if (Math.hypot(x - S[k].x, z - S[k].z) < (S[k].r ?? 0.6) + 1.6) return false;
      for (const c of kit.solids) if (Math.hypot(x - c.x, z - c.z) < (c.r !== undefined ? c.r : Math.hypot(c.hw, c.hd)) + 1.3) return false;
      if (benches.some((bb) => Math.hypot(x - bb.x, z - bb.z) < 3.2)) return false;
      return L.edgeDist(x, z) > 3 && L.waterDepthAt(x, z) <= 0;
    };
    for (const deg of tries) {
      if (benches.length >= 3) break;
      const a = (deg * Math.PI) / 180;
      let sp = null;
      for (const rr of [G.r + 0.9, G.r + 1.5, G.r + 2.2, G.r + 0.4]) {
        for (const da of [0, 0.12, -0.12, 0.24, -0.24]) {
          const x = G.x + Math.cos(a + da) * rr, z = G.z + Math.sin(a + da) * rr;
          if (okBench(x, z)) {
            sp = [x, z];
            break;
          }
        }
        if (sp) break;
      }
      if (!sp) continue;
      const [x, z] = sp;
      const ry = Math.atan2(G.x - x, G.z - z); // the sitter faces the green
      const y = kit.H(x, z);
      const b = kit.b(x, z);
      // the bench's long side runs across the facing direction
      addBench(b, M, A(null, x, y, z, ry), 1.9, 0.46, 140 + benches.length);
      kit.collide({ x, z, hw: 1.0, hd: 0.28, ry: -ry });
      kit.pool({ x, z, rx: 1.1, rz: 0.4, ry, box: true, lean: 0.25, strength: 0.6 });
      const n = benches.length;
      const ss = [-0.5, 0.5].map((o) => ({ x: x + Math.cos(ry) * o, y: y + 0.46, z: z - Math.sin(ry) * o, ry, at: `bench.${n}` }));
      seats.push(...ss);
      world.addInteractable?.({
        id: `props.bench.${n}`, pos: [x, y + 0.5, z], r: 1.3, label: 'Rest', icon: 'hand', // (final round: was 'Sit')
        onInteract(actor, w) {
          if (actor?.sitAt) {
            if (actor.sitting) actor.sitAt(null);
            else {
              const s = ss.reduce((p, q) => (Math.hypot(p.x - actor.pos.x, p.z - actor.pos.z) <= Math.hypot(q.x - actor.pos.x, q.z - actor.pos.z) ? p : q));
              actor.sitAt({ x: s.x, y: s.y, z: s.z, ry: s.ry });
            }
          } else actor?.sit?.();
          w.emit?.('props', { id: 'bench', actor });
        },
      });
      benches.push({ x, y, z, ry, seats: ss });
    }
    anchors.benches = benches;
  }

  // ---- the woodpile by the honey cottages, the acorn heap and the wheelbarrow by the market, seed piles ----
  {
    const sp = near(12.0, 8.4, 1.1, 3.5);
    if (sp) {
      const [x, z] = sp;
      const y = kit.H(x, z);
      const ry = Math.atan2(S.honey.x - x, S.honey.z - z) + Math.PI / 2 + 0.3;
      addWoodpile(kit.b(x, z), M, A(null, x, y, z, ry), 1.6, 4, 150);
      kit.collide({ x, z, hw: 0.9, hd: 0.5, ry: -ry });
      kit.pool({ x, z, rx: 1.0, rz: 0.6, ry, box: true, lean: 0.25, strength: 0.7 });
      anchors.woodpile = { x, y, z, ry };
    }
  }
  {
    const sp = near(24.6, 15.0, 1.3, 3);
    if (sp) {
      const [x, z] = sp;
      const y = kit.H(x, z);
      const ry = -2.2;
      addWheelbarrow(kit.b(x, z), M, A(null, x, y, z, ry), 160);
      kit.collide({ x, z, hw: 1.15, hd: 0.55, ry: -ry });
      kit.pool({ x, z, rx: 1.2, rz: 0.6, ry, box: true, lean: 0.25, strength: 0.65 });
      anchors.wheelbarrow = { x, y, z, ry };
    }
  }
  {
    const sp = near(23.4, 10.0, 1.0, 3);
    if (sp) {
      const [x, z] = sp;
      const y = kit.H(x, z);
      const b = kit.b(x, z);
      // a heap of acorns with loose caps round it
      let k = 0;
      for (const [r, n, hy] of [[0.55, 7, 0], [0.32, 4, 0.32], [0.0, 1, 0.6]]) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + r * 3;
          addAcorn(b, M, A(null, x + Math.cos(a) * r, y + hy - 0.05, z + Math.sin(a) * r, rng.float(0, TAU), 1, rng.float(-0.9, 0.9) * (hy > 0 ? 1 : 0.4), rng.float(-0.9, 0.9)), 0.5, 170 + k++, { cup: rng.next() < 0.6 });
        }
      }
      for (let i = 0; i < 5; i++) {
        const a = rng.float(0, TAU), r = rng.float(0.8, 1.2);
        const flip = rng.next() < 0.5;
        addCup(b, M, A(null, x + Math.cos(a) * r, y + (flip ? 0.17 : 0), z + Math.sin(a) * r, rng.float(0, TAU), 1, flip ? Math.PI : 0.3, 0), 0.18, 0.17, 180 + i, flip);
      }
      kit.collide({ x, z, r: 0.75 });
      kit.pool({ x, z, rx: 0.9, rz: 0.9, lean: 0.2, strength: 0.6 });
      anchors.acornHeap = { x, y, z };
    }
  }
  {
    anchors.seedPiles = [];
    for (const [x0, z0] of [[16.2, 24.4], [20.3, 21.0]]) {
      const sp = near(x0, z0, 0.6, 2.5);
      if (!sp) continue;
      const [x, z] = sp;
      const y = kit.H(x, z);
      const b = kit.b(x, z);
      b.add(vary(blob(0.48, { detail: 1, lump: 0.12, seed: x0, squash: 0.42 }), -0.04), M.seed, A(null, x, y + 0.02, z));
      for (let i = 0; i < 14; i++) {
        const a = rng.float(0, TAU), r = Math.sqrt(rng.next()) * 0.55;
        const hy = 0.2 * (1 - (r / 0.55) ** 2);
        b.add(seedGeo(i % 3 ? 'spindle' : 'flat', rng.float(0.8, 1.1), i), i % 5 ? M.seed : M.seedDark, A(null, x + Math.cos(a) * r, y + hy + 0.03, z + Math.sin(a) * r, rng.float(0, TAU), 1, 0, rng.float(-0.4, 0.4)));
      }
      addSack(b, M, A(null, x + 0.75, y, z - 0.3, rng.float(0, TAU)), 0.95, 190 + anchors.seedPiles.length);
      kit.footprint({ x, z, r: 0.6 });
      kit.collide({ x: x + 0.75, z: z - 0.3, r: 0.35 });
      kit.pool({ x, z, rx: 0.65, rz: 0.65, strength: 0.45 });
      anchors.seedPiles.push({ x, y, z });
    }
  }
  // a couple of acorn-cup stools by the benches
  for (const bb of anchors.benches || []) {
    const sp = near(bb.x + Math.cos(bb.ry) * 1.6, bb.z - Math.sin(bb.ry) * 1.6, 0.35, 1.2, { margin: 0.05 });
    if (!sp) continue;
    const y = kit.H(sp[0], sp[1]);
    addCup(kit.b(sp[0], sp[1]), M, A(null, sp[0], y + 0.32, sp[1], rng.float(0, TAU), 1, Math.PI, 0), 0.26, 0.32, 200 + seats.length, true);
    kit.collide({ x: sp[0], z: sp[1], r: 0.28 });
    kit.pool({ x: sp[0], z: sp[1], rx: 0.32, rz: 0.32, strength: 0.6 });
    break;
  }

  return { seats, anchors, laundry: { meshes: laundry.meshes }, hall, greatLantern: hall?.greatLantern || null };
}
