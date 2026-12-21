import * as THREE from 'three';
import { Rng, clamp, smoothstep } from '../../engine/noise.js';
import { proto, placeProto } from './props-mat.js';
import { A, addTwig, budGeo, addAcorn, addCup, addFeather, addHusk, addSnailShell, seedGeo } from './props-shapes.js';

// Scattered finds across the wood (DESIGN section 6): fallen twigs and sticks lying in the moss as logs (moss on
// their tops, lichen, buds, a side shoot or a fork, snapped ends), acorns and loose cups, little drifts of seeds by
// the trails, two feathers (a grey one and a brown one, never blue: the blue one is the robin's, the finale's), beech
// nut husks under the stump, and an old empty snail shell at the fern edge. The twigs and acorns are instanced
// (their bark streaks follow each twig: built along local +y); the one-off finds merge into the regions.
//
// Returns { counts, meshes, finds: { feathers, husks, shell } }

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildScatter(ctx, M, kit) {
  const { scene, layout: L } = ctx;
  const S = L.SITES;
  const rng = new Rng(5371);
  const tufts = ctx.modules?.flora?.tufts || [];
  const clearOfTufts = (x, z, r) => tufts.every((t) => Math.hypot(x - t.x, z - t.z) > r + (t.reach ?? 1) * 0.55);

  // ---- the twig prototypes (along local +y from the origin; bends and side shoots in local x) ----
  const kinds = {
    stick: { len: 3.2, r: [0.13, 0.085], n: 16, ends: ['snap', 'tip'] },
    bent: { len: 2.3, r: [0.09, 0.06], n: 12, ends: ['cut', 'tip'] },
    branch: { len: 5.4, r: [0.25, 0.14], n: 7, ends: ['snap', 'tip'], fork: true },
    log: { len: 4.2, r: [0.42, 0.38], n: 3, ends: ['snap', 'cut'], moss: true },
  };
  const protos = {};
  for (const [name, k] of Object.entries(kinds)) {
    protos[name] = proto((b) => {
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        const bend = name === 'bent' ? Math.sin(t * 5) * 0.12 : Math.sin(t * 2.6 + 0.4) * 0.06 * k.len * 0.2;
        pts.push(V(bend, t * k.len, 0));
      }
      const bark = k.moss ? M.barkMoss : name === 'bent' ? M.barkGrey : M.bark;
      const tw = addTwig(b, bark, M.wood, null, pts, { r: k.r, seg: name === 'log' ? 11 : 7, step: 0.18, ends: k.ends, lichen: 0.3, knots: [0.35, 0.7], seed: 900 + name.length * 7, bumps: 0.06 });
      // a side shoot (the branch forks, the stick has a short stub)
      const u = name === 'branch' ? 0.62 : 0.45;
      const p0 = tw.curve.getPointAt(u);
      if (name === 'branch') {
        addTwig(b, bark, M.wood, null, [p0.clone().add(V(0.05, 0, 0)), p0.clone().add(V(0.7, 0.6, 0.02)), p0.clone().add(V(1.45, 1.6, 0.04))], { r: [0.12, 0.07], seg: 6, step: 0.16, ends: ['none', 'tip'], lichen: 0.25, seed: 931 });
      } else if (name === 'stick') {
        addTwig(b, bark, M.wood, null, [p0.clone(), p0.clone().add(V(-0.22, 0.18, 0)), p0.clone().add(V(-0.42, 0.32, 0))], { r: [0.06, 0.05], seg: 5, step: 0.12, ends: ['none', 'snap'], lichen: 0.2, seed: 933 });
      }
      // buds near the tips (pointing along the twig)
      if (name !== 'log') {
        const tp = tw.curve.getPointAt(0.97), tg = tw.curve.getTangentAt(0.97);
        const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), tg);
        b.add(budGeo(0.22 * (k.r[1] / 0.1), 0.06 * (k.r[1] / 0.1)), bark, new THREE.Matrix4().compose(tp, q, V(1, 1, 1)));
        const sp = tw.curve.getPointAt(0.72);
        const sq = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(0.6, 0.8, 0).normalize());
        b.add(budGeo(0.16 * (k.r[1] / 0.1), 0.045 * (k.r[1] / 0.1)), bark, new THREE.Matrix4().compose(sp.clone().add(V(k.r[1] * 0.8, 0, 0)), sq, V(1, 1, 1)));
      }
    });
  }

  // ---- where they lie: more at the back of the view (north and west), under the stump, the fern edge, the knoll ----
  const back = (x, z) => smoothstep(-40, 20, -(x + z) * 0.7071);
  const want = (x, z) => {
    const lit = L.zones?.litter ? L.zones.litter(x, z) : 0;
    const fern = L.zones?.fern ? L.zones.fern(x, z) : 0;
    const knoll = Math.max(0, 1 - Math.hypot(x - S.knoll.x, z - S.knoll.z) / 14);
    const stump = Math.max(0, 1 - Math.hypot(x - S.stump.x, z - S.stump.z) / 20);
    const front = smoothstep(4, 12, L.edgeDist(x, z));
    return clamp((0.06 + back(x, z) * 0.5 + lit * 0.4 + fern * 0.25 + knoll * 0.35 + stump * 0.45) * front);
  };
  const B = L.BOUNDS;
  const items = { stick: [], bent: [], branch: [], log: [] };
  const counts = {};
  for (const [name, k] of Object.entries(kinds)) {
    let tries = 0;
    while (items[name].length < k.n && tries++ < 900) {
      const x = rng.float(B.x0 + 4, B.x1 - 4), z = rng.float(B.z0 + 4, B.z1 - 4);
      if (rng.next() > want(x, z)) continue;
      const ry = rng.float(0, TAU);
      const dx = Math.sin(ry), dz = Math.cos(ry);
      const r = k.r[0];
      // every point along it free (off the trails, clear of the plan's places and other props), and on fairly level moss
      let ok = true;
      const g = [];
      for (let t = 0; t <= 1.001; t += 0.25) {
        const px = x + dx * k.len * t, pz = z + dz * k.len * t;
        if (!kit.free(px, pz, r + 0.15, 0.25) || !clearOfTufts(px, pz, r)) {
          ok = false;
          break;
        }
        g.push(kit.H(px, pz));
      }
      if (!ok) continue;
      if (Math.max(...g) - Math.min(...g) > 0.35 + k.len * 0.06) continue;
      // rest it on the moss: its line through the higher ground at either half (the cushions would swallow it)
      const h0 = Math.max(g[0], g[1]), h1 = Math.max(g[3], g[4]);
      const pitch = Math.atan2((h0 - h1) * 1.33, k.len);
      const lift = name === 'log' ? 0.55 : 0.72;
      const y = h0 + (h0 - h1) * 0.33 + r * lift - 0.04;
      items[name].push({ x, y, z, ry, rx: Math.PI / 2 + pitch, rz: rng.float(-0.4, 0.4), s: rng.float(0.85, 1.15), light: rng.float(-0.05, 0.05) });
      // a footprint for flora's clearing; a collider for the big ones (walkers bump the logs, step over the sticks)
      for (let t = 0.15; t <= 0.9; t += 0.25) {
        const px = x + dx * k.len * t, pz = z + dz * k.len * t;
        if (name === 'log' || name === 'branch') {
          kit.collide({ x: px, z: pz, r: r * 0.95 });
          kit.pool({ x: px, z: pz, rx: r + 0.35, rz: r + 0.35, lean: 0.2, strength: 0.55 });
        } else kit.footprint({ x: px, z: pz, r: r + 0.05 });
      }
    }
    counts[name] = items[name].length;
  }
  const meshes = [];
  for (const [name, list] of Object.entries(items)) meshes.push(...placeProto(scene, protos[name], list, { name: `tprops:scatter:${name}` }));

  // ---- acorns (some standing in their cups, most lying on their sides) and loose cups ----
  const acornP = proto((b) => addAcorn(b, M, null, 0.5, 951));
  const nutP = proto((b) => addAcorn(b, M, null, 0.5, 953, { cup: false }));
  const capP = proto((b) => addCup(b, M, null, 0.18, 0.17, 955, true));
  const acorns = [], nuts = [], caps = [];
  const oakish = (x, z) => clamp(0.15 + Math.max(0, 1 - Math.hypot(x - S.stump.x, z - S.stump.z) / 26) * 0.7 + Math.max(0, 1 - Math.hypot(x - S.hamlet.x, z - S.hamlet.z) / 16) * 0.35 + back(x, z) * 0.2);
  let tries = 0;
  while (acorns.length + nuts.length + caps.length < 46 && tries++ < 1500) {
    const x = rng.float(B.x0 + 4, B.x1 - 4), z = rng.float(B.z0 + 4, B.z1 - 4);
    if (rng.next() > oakish(x, z)) continue;
    if (!kit.free(x, z, 0.35, 0.2)) continue;
    const y = kit.H(x, z);
    const roll = rng.next();
    if (roll < 0.25) acorns.push({ x, y: y - 0.04, z, ry: rng.float(0, TAU), rx: rng.float(-0.25, 0.25), s: rng.float(0.85, 1.15), light: rng.float(-0.05, 0.05) });
    else if (roll < 0.7) nuts.push({ x, y: y + 0.1, z, ry: rng.float(0, TAU), rz: Math.PI / 2 + rng.float(-0.15, 0.15), s: rng.float(0.85, 1.15), light: rng.float(-0.05, 0.05) });
    else {
      const flip = rng.next() < 0.5;
      caps.push({ x, y: y + (flip ? 0.16 : -0.02), z, ry: rng.float(0, TAU), rx: flip ? Math.PI : rng.float(-0.4, 0.4), s: rng.float(0.85, 1.2), light: rng.float(-0.05, 0.05) });
    }
    // a lying acorn now and then has a second beside it
    if (roll > 0.25 && roll < 0.4) {
      const a = rng.float(0, TAU);
      nuts.push({ x: x + Math.cos(a) * 0.45, y: y + 0.1, z: z + Math.sin(a) * 0.45, ry: rng.float(0, TAU), rz: Math.PI / 2, s: 0.9, light: -0.03 });
    }
  }
  meshes.push(...placeProto(scene, acornP, acorns, { name: 'tprops:scatter:acorn' }));
  meshes.push(...placeProto(scene, nutP, nuts, { name: 'tprops:scatter:nut' }));
  meshes.push(...placeProto(scene, capP, caps, { name: 'tprops:scatter:cap' }));
  counts.acorns = acorns.length + nuts.length;
  counts.caps = caps.length;

  // ---- little drifts of seeds along the ants' trail and the trails into the hamlet ----
  const seedP = proto((b) => {
    const r = new Rng(957);
    for (let i = 0; i < 7; i++) {
      const a = r.float(0, TAU), d = Math.sqrt(r.next()) * 0.32;
      b.add(seedGeo(i % 3 ? 'spindle' : 'flat', r.float(0.8, 1.1), i), i % 4 ? M.seed : M.seedDark, A(null, Math.cos(a) * d, 0.035, Math.sin(a) * d, r.float(0, TAU), 1, 0, r.float(-0.25, 0.25)));
    }
  });
  const seeds = [];
  for (const p of L.PATHS) {
    if (!/hamlet|anthill|meadow/.test(p.name)) continue;
    const pts = p.line || p.pts;
    for (let i = 2; i < pts.length - 1; i += 5) {
      if (rng.next() < 0.45) continue;
      const [x0, z0] = pts[i];
      const a = rng.float(0, TAU);
      const x = x0 + Math.cos(a) * ((p.w ?? 0.9) + 0.3), z = z0 + Math.sin(a) * ((p.w ?? 0.9) + 0.3);
      if (L.waterDepthAt(x, z) > 0 || L.houseAt?.(x, z, 0.3)) continue;
      seeds.push({ x, y: kit.H(x, z), z, ry: rng.float(0, TAU), s: rng.float(0.8, 1.2) });
    }
  }
  meshes.push(...placeProto(scene, seedP, seeds, { name: 'tprops:scatter:seeds', castShadow: false }));
  counts.seedDrifts = seeds.length;

  // ---- the one-off finds: two feathers, beech nut husks under the stump, an old snail shell at the fern edge ----
  const finds = { feathers: [], husks: [], shell: null };
  const findSpot = (x0, z0, r, reach = 5) => {
    for (let k = 0; k < 80; k++) {
      const a = k * 2.39996, d = (Math.sqrt(k) / Math.sqrt(80)) * reach;
      const x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d;
      if (kit.free(x, z, r, 0.25) && clearOfTufts(x, z, r * 0.6)) return [x, z];
    }
    return null;
  };
  for (const [x0, z0, mat, len, seed] of [[30.5, -19.5, M.feather, 2.0, 961], [3.5, 25.5, M.featherBrown, 1.6, 963]]) {
    const sp = findSpot(x0, z0, len * 0.5);
    if (!sp) continue;
    const [x, z] = sp;
    const y = kit.H(x, z);
    const ry = rng.float(0, TAU);
    addFeather(kit.b(x, z), M, A(null, x, y + 0.04, z, ry, 1, 0, rng.float(-0.06, 0.06)), len, { seed, mat, droop: 0.05 });
    kit.footprint({ x: x + Math.cos(ry) * len * 0.4, z: z - Math.sin(ry) * len * 0.4, r: len * 0.35 });
    finds.feathers.push({ x, y, z, ry, len });
  }
  for (const [x0, z0] of [[-6.8, -21.0], [-11.5, -12.6], [-24.4, -27.0]]) {
    const sp = findSpot(x0, z0, 0.5);
    if (!sp) continue;
    const [x, z] = sp;
    const y = kit.H(x, z);
    addHusk(kit.b(x, z), M, A(null, x, y, z, rng.float(0, TAU)), 1.6, 971 + finds.husks.length);
    kit.footprint({ x, z, r: 0.55 });
    kit.pool({ x, z, rx: 0.5, rz: 0.5, strength: 0.45 });
    finds.husks.push({ x, y, z });
  }
  {
    const sp = findSpot(-44.5, -17.5, 0.9, 6);
    if (sp) {
      const [x, z] = sp;
      const y = kit.H(x, z);
      const ry = Math.atan2(1, 1) + 0.4; // its mouth to the south-east (the camera)
      addSnailShell(kit.b(x, z), M, A(null, x, y + 0.42, z, ry, 1, 0.15, Math.PI / 2 - 0.25), 1.35, 981);
      kit.collide({ x, z, r: 0.6 });
      kit.pool({ x, z, rx: 0.75, rz: 0.75, lean: 0.2, strength: 0.6 });
      finds.shell = { x, y, z };
    }
  }
  const twigs = Object.fromEntries(Object.entries(items).map(([k, l]) => [k, l.map((it) => ({ x: it.x, y: it.y, z: it.z, ry: it.ry, len: kinds[k].len * it.s }))]));
  return { counts, meshes, finds, twigs };
}
