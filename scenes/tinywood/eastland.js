import * as THREE from 'three';
import { vary, cyl } from '../../engine/geo.js';
import { darkKit } from './dark-kit.js';
import { claim, wireList, clearUnder, eastMats, hackedStalk } from './mossrock-kit.js';
import { logAt, makeTrap } from './eastland-kit.js';
import { afterSkarn } from './dark-camp.js';

// The Hollow Log and the east land, the orc road (the dark rework, Dec 5 2026; docs/tinywood/east.md; STORY-gloam
// section 4). The log is the Ashmaw's way into the wood: a crude barricade of stakes at each mouth with a gap to walk
// through, cart ruts through the tunnel and on out to a small orc outpost on the east land (a fire with a spit,
// bedrolls, a skull pike, a banner, the chopping block, loot sacks, a broken cart, a hanged kill), gnawed bones in the
// tunnel, a log trap past the east mouth, an orc totem, scorch and the plants hacked down to clear the road. Static
// dressing; nothing wired to the bow.
//
// ctx.modules.eastland:
//   anchors   [{ id, x, y, z, r, kind, hit(arrow) }]   the trap's two ropes ('rope'), the totem ('totem')
//   flames    [{ id, x, y, z, lit() }]                 the outpost's fire
//   fire      { set(on), lit(), light }                 the outpost's fire (lit)
//   trap      { id, drop(), dropped, landed, anchors, zone, x, y, z }   (eastland-kit.js)
//   totems    [{ id, knock(arrow), down }]             one: 'totem.east'
//   banner    { fall(), fallen }                        the outpost's banner
//   beacon    null (the far beacon is Mossrock's)
//   posts     [{ x, z, y, kind: 'spider' | 'orc', note }]   open spots for foes to stand
//   wire(world), stats()
// Hooks: window.__tinywoodEast: .drop(), .fire(on), .knock(), .banner(), .api

export async function build(ctx) {
  const t0 = performance.now();
  const { world, layout: L } = ctx;
  const K = darkKit(ctx);
  const H = K.H;
  const EM = eastMats();
  const own = claim(K);
  own.mark();
  const G = L.LOG;
  const d = [G.dir.x, G.dir.z], n = [-G.dir.z, G.dir.x]; // along the log (west to east), its south side
  const at = (base, al, lat) => [base.x + d[0] * al + n[0] * lat, base.z + d[1] * al + n[1] * lat];

  // two batches, so a close view culls the other: the log (its mouths, the tunnel, the trap) and the east land
  const SL = K.site('eastlog'), SE = K.site('eastland');
  const rngL = SL.rng, rngE = SE.rng;

  // ---- the barricades: a crude wall of stakes across each mouth, a gap where the road goes through ----
  const wall = (base, out) => {
    const P = (lat, al) => at(base, al * out, lat);
    const pts = [P(-3.9, 0.35), P(-2.6, 0.55), P(-1.2, 0.75), P(1.2, 0.75), P(2.6, 0.55), P(3.9, 0.35)];
    const gap = P(0, 0.7);
    const inside = at(base, -3 * out, 0);
    // tall and close set, so it reads against the log's dark mouth at play zoom
    SL.stakeWall(pts, { h: 2.7, step: 0.32, lean: 0.3, centre: inside, gaps: [[gap[0], gap[1], 1.3]], pale: true, rags: 4 }); // (dress2: pale points, rope, red rags)
    // the gap's toll: old blood and a heap of bones just outside, where the road comes in
    const [tx, tz] = P(0.4, 2.2);
    SL.bloodPool(tx, tz, 0.55, { light: -0.12 });
    const [hx, hz] = P(-2.4, 1.6);
    SL.bonePile(hx, hz, { r: 0.45, n: 5, skulls: 1, ribs: 0, bloody: 0.4 });
    // a skull on a pike each side of the gap, facing out
    for (const s of [-1, 1]) {
      const [px, pz] = P(s * 1.75, 1.35);
      SL.skullPike(px, pz, { h: 2.6, ry: Math.atan2(d[0] * out, d[1] * out), horns: s > 0 });
      world.addCollider({ x: px, z: pz, r: 0.1, kind: 'pike' });
    }
    return gap;
  };
  const gapW = wall(G.a, -1);
  const gapE = wall(G.b, 1);

  // ---- the tunnel: ruts worn in its floor, gnawed bones and a skull along its walls, a dropped sack ----
  const rut = (S, x0, y0, z0, x1, y1, z1, w = 0.13) => {
    const a = new THREE.Vector3(x0, y0 + 0.025, z0), c = new THREE.Vector3(x1, y1 + 0.025, z1);
    const l = a.distanceTo(c);
    const g = vary(new THREE.BoxGeometry(w, 0.02, l), -0.22, 1);
    const m = new THREE.Matrix4().lookAt(a, c, new THREE.Vector3(0, 1, 0)).setPosition(a.clone().lerp(c, 0.5));
    S.b.add(g, K.M.wood, m);
  };
  for (const lat of [-0.62, 0.62]) {
    for (let s = 0.6; s < G.len - 1; s += 1.6) {
      const a = logAt(L, s, lat + Math.sin(s * 0.7) * 0.04), c = logAt(L, Math.min(G.len - 0.6, s + 1.6), lat + Math.sin((s + 1.6) * 0.7) * 0.04);
      rut(SL, ...a, ...c);
    }
  }
  const gnawed = [[3.5, 1.25], [5.2, -1.3], [9.0, 1.3], [12.5, -1.2], [14.2, 1.35], [18.6, -1.3], [22.0, 1.2], [25.5, -1.35], [28.2, 1.3]];
  for (const [s, lat] of gnawed) {
    const [x, y, z] = logAt(L, s, lat);
    SL.bone(x, z, { y: y - 0.03, bloody: rngL.next() < 0.4 });
    SL.bone(x + 0.25, z - 0.18, { y: y - 0.03, l: 0.3 });
  }
  for (const [s, lat, k] of [[7.0, -1.25, 'skull'], [16.0, 1.3, 'ribs'], [20.5, 1.25, 'skull'], [26.8, -1.25, 'ribs']]) {
    const [x, y, z] = logAt(L, s, lat);
    if (k === 'skull') SL.skull(x, z, { y: y + 0.02, rz: 0.5 });
    else SL.ribCage(x, z, { y: y + 0.02, rz: 0.7, bloody: true });
  }
  {
    const [x, y, z] = logAt(L, G.len - 4.5, -1.15);
    SL.lootSack(x, z, { y, s: 0.9 });
    const [x2, y2, z2] = logAt(L, 10.5, 1.2);
    SL.helm(x2, z2, { y: y2, kind: 'warden', rust: 0.2 });
  }

  // ---- the road outside the mouths: ruts (worn, the moss gone), scorch, hacked plants ----
  const groundRut = (S, pts, off = 0.62) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
      for (let s = 0; s < l - 0.1; s += 1.0) {
        const e = Math.min(l, s + 1.0);
        for (const sd of [-1, 1]) {
          const x0 = ax + ux * s - uz * off * sd, z0 = az + uz * s + ux * off * sd;
          const x1 = ax + ux * e - uz * off * sd, z1 = az + uz * e + ux * off * sd;
          rut(S, x0, H(x0, z0), z0, x1, H(x1, z1), z1, 0.16);
          K.solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: 0.35 });
        }
      }
    }
  };
  const C = [72.2, -27.8]; // the outpost
  groundRut(SL, [[37.6, -8.85], [41.0, -9.6], at(G.a, -1.6, 0)]);
  groundRut(SE, [at(G.b, 1.4, 0), [80.6, -17.3], [77.6, -21.6], [74.6, -25.4]]);

  // ---- the log trap: on the road north out of the junction past the east mouth (clear of the east branch, which
  // stands over the mouth itself from the play view), the gibbets on its west side ----
  const pe = L.NEW_PATHS.find((p) => p.name === 'east-mossrock');
  const [ax, az] = pe.pts[0], [bx, bz] = pe.pts[1];
  const pl = Math.hypot(bx - ax, bz - az), pdx = (bx - ax) / pl, pdz = (bz - az) / pl;
  const trap = makeTrap(ctx, K, SE, { id: 'trap.east', x: ax + pdx * 5.6, z: az + pdz * 5.6, dx: pdx, dz: pdz, side: 1, along: 1.75 });

  // ---- (dress2, Dec 7) the road's signs of orcs, where the play camera sees them (the east mouth itself is under the
  // big branch): spiked frames out on the road's verge past the mouth, pikes with trophies along it, a gibbet with
  // its warden at the junction. Everything stands off the trails (K.clear) and leaves the road open.
  const road2 = { pikes: 0, frames: 0, gibbet: null };
  {
    const MW = K.M.wood, MP = K.M.pale, MH = K.M.hide;
    const M4 = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
    // a spiked frame (a beam on the ground, pairs of crossed stakes through it, pale cut points, a red rag)
    const frame = (x0, z0, ry, len) => {
      const [x, z] = K.clear(x0, z0, 1.2);
      if (L.edgeDist(x, z) < 1.2) return;
      const y = H(x, z);
      SE.b.add(vary(new THREE.CylinderGeometry(0.1, 0.11, len, 6).rotateZ(Math.PI / 2), 0.04, 0.2), MW, M4(x, y + 0.45, z, ry));
      const n = Math.max(2, Math.round(len / 0.75));
      for (let i = 0; i < n; i++) {
        const u = (i / (n - 1) - 0.5) * (len - 0.3);
        const px = x + Math.cos(ry) * u, pz = z - Math.sin(ry) * u;
        for (const e of [-1, 1]) {
          const m = M4(px, y + 0.45, pz, ry, e * 0.8, 0);
          SE.b.add(vary(new THREE.CylinderGeometry(0.05, 0.06, 1.5, 5).translate(0, 0, 0), 0.06), MW, m);
          SE.b.add(vary(new THREE.ConeGeometry(0.055, 0.34, 5).translate(0, 0.92, 0), -0.04), MP, m);
          SE.b.add(vary(new THREE.ConeGeometry(0.055, 0.3, 5).rotateX(Math.PI).translate(0, -0.9, 0), -0.08), MP, m);
        }
        if (i === 1) SE.b.add(vary(new THREE.BoxGeometry(0.2, 0.5, 0.02).translate(0, -0.25, 0), 0.24, 1), MH, M4(px, y + 1.0, pz, ry + 0.4, 0, 0.15)); // a red rag
        world.addCollider({ x: px, z: pz, r: 0.32, top: y + 1.0, kind: 'stakes' });
      }
      K.solids.push({ x, z, r: len * 0.6 });
      road2.frames++;
    };
    // a pike with a trophy: a skull (horned or not) or a warden's helm, a red rag under it
    const pike = (x0, z0, kind, h = 2.5) => {
      const [x, z] = K.clear(x0, z0, 0.7);
      if (L.edgeDist(x, z) < 1) return;
      if (kind === 'helm') {
        const y = H(x, z), lean = rngE.float(-0.12, 0.12);
        SE.b.add(vary(new THREE.CylinderGeometry(0.035, 0.05, h, 5).translate(0, h / 2, 0), 0.03), MW, M4(x, y - 0.1, z, 0, lean, 0));
        SE.helm(x + Math.sin(lean) * 0, z + Math.sin(lean) * (h - 0.2), { y: y + h - 0.32, kind: 'warden', rust: 0.15, rx: 0.15, rz: 0.1, lift: 0 });
        SE.skull(x, z + Math.sin(lean) * (h - 0.4), { y: y + h - 0.52, s: 0.95, rx: 0.1 });
      } else SE.skullPike(x, z, { h, horns: kind === 'horns' });
      SE.b.add(vary(new THREE.BoxGeometry(0.18, 0.55, 0.02).translate(0, -0.27, 0), 0.24, 1), MH, M4(x, H(x, z) + h - 0.5, z, rngE.float(0, 6), 0, 0.12));
      SE.bloodPool(x, z, 0.3, { splats: 1, light: -0.15 });
      world.addCollider({ x, z, r: 0.1, kind: 'pike' });
      road2.pikes++;
    };
    // the verge past the east mouth: a frame each side of the road out of the branch's shadow, pikes on to the junction
    const ex = G.b.x, ez = G.b.z, jx = 85.6, jz = -17.6;
    const ux = (jx - ex) / Math.hypot(jx - ex, jz - ez), uz = (jz - ez) / Math.hypot(jx - ex, jz - ez);
    const nx = -uz, nz = ux;
    const R = (along, lat) => [ex + ux * along + nx * lat, ez + uz * along + nz * lat];
    frame(...R(2.6, 2.4), Math.atan2(-uz, ux) + 0.2, 2.4);
    frame(...R(2.2, -2.5), Math.atan2(-uz, ux) - 0.25, 2.2);
    pike(...R(4.2, 1.7), 'helm');
    pike(...R(4.6, -1.8), 'horns', 2.8);
    // and along the road north to the trap and Mossrock, and the cart track to the outpost
    pike(83.6, -20.0, 'skull', 2.3);
    pike(80.4, -25.6, 'helm', 2.4);
    pike(78.6, -27.6, 'horns', 2.7);
    pike(79.0, -18.6, 'skull', 2.2);
    // the gibbet at the junction: a warden hung up as a warning, facing the road in
    {
      const [x, z] = K.clear(88.2, -16.2, 1.4);
      if (L.edgeDist(x, z) > 1.2) {
        SE.hanged(x, z, { ry: Math.atan2(ex - x, ez - z), h: 3.9, l: 1.3 });
        SE.helm(x + 0.6, z + 0.5, { kind: 'warden', rust: 0.2 });
        SE.b.add(vary(new THREE.BoxGeometry(0.2, 0.7, 0.02).translate(0, -0.35, 0), 0.24, 1), MH, M4(x, H(x, z) + 3.2, z, 0.5, 0, 0.1));
        road2.gibbet = [+x.toFixed(2), +z.toFixed(2)];
      }
    }
  }

  // ---- the outpost on the east land, by the ravine's lip ----
  const P = (dx, dz) => [C[0] + dx, C[1] + dz];
  SE.ashFloor(C[0], C[1], 3.8, { light: -0.05 });
  const fire = SE.fire({ id: 'fire.east', x: C[0], z: C[1], r: 0.55, spit: true, spitRy: 0.35, light: { radius: 10, intensity: 1.9 } });
  for (const [dx, dz, ry] of [[-2.5, 1.0, 1.2], [-0.9, -2.6, 0.2], [2.2, -1.9, -0.7]]) SE.bedroll(...P(dx, dz), { ry });
  SE.choppingBlock(...P(2.5, 1.3), { ry: 0.9 });
  SE.bloodPool(...P(2.85, 1.85), 0.6, { light: -0.1 });
  SE.bonePile(...P(3.4, 0.2), { r: 0.5, n: 6, skulls: 1, ribs: 1, bloody: 0.6 });
  for (const [dx, dz, h] of [[3.6, -1.3, 2.4], [-3.3, -1.4, 2.2]]) {
    const [x, z] = P(dx, dz);
    SE.skullPike(x, z, { h, horns: dx > 0 });
    world.addCollider({ x, z, r: 0.1, kind: 'pike' });
  }
  const banner = SE.banner({ id: 'banner.east', x: P(-1.3, 3.0)[0], z: P(-1.3, 3.0)[1], h: 4.2, ry: 0.6 });
  afterSkarn(ctx, K, [fire], [banner]); // (fixer C) out and down once Skarn is dead (dark-camp.js)
  SE.hanged(...P(-3.9, 1.6), { ry: 2.3, h: 3.3 });
  for (const [dx, dz, spill] of [[-3.1, -2.6, true], [1.0, 3.3, false], [1.6, 3.6, false], [-2.0, -3.6, false]]) SE.lootSack(...P(dx, dz), { spill });
  SE.helm(...P(0.6, -1.4), { kind: 'warden', rust: 0.1 });
  SE.spear(...P(-2.0, 2.4), { lean: 0.3 });
  SE.dragMark(...P(-0.2, 3.6), ...P(1.4, 7.0), 0.45);

  // a cart on the road's edge, a wheel off, its load spilt
  {
    const [cx, cz] = [77.2, -23.4];
    const ry = Math.atan2(-0.6, -0.8), y = H(cx, cz);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(cx, y + 0.42, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0.22, 'YXZ')), new THREE.Vector3(1, 1, 1));
    const W = K.M.wood;
    SE.b.add(vary(new THREE.BoxGeometry(1.3, 0.1, 2.0), 0.08), W, m);
    for (const s of [-1, 1]) {
      SE.b.add(vary(new THREE.BoxGeometry(0.08, 0.4, 2.0).translate(s * 0.62, 0.22, 0), 0.04), W, m);
      SE.b.add(vary(new THREE.BoxGeometry(1.3, 0.4, 0.08).translate(0, 0.22, s * 0.98), 0.02), W, m);
      SE.b.add(vary(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 5).rotateX(Math.PI / 2).translate(s * 0.35, -0.05, 1.7), 0.1), W, m); // the shafts
    }
    // one wheel on its axle, one lying in the moss
    SE.b.add(vary(new THREE.CylinderGeometry(0.45, 0.45, 0.12, 9).rotateZ(Math.PI / 2).translate(0.72, -0.05, 0.2), 0.05, 0.4), W, m);
    const lw = new THREE.Matrix4().compose(new THREE.Vector3(cx - 1.4, H(cx - 1.4, cz + 0.6) + 0.07, cz + 0.6), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    SE.b.add(vary(new THREE.CylinderGeometry(0.45, 0.45, 0.12, 9), 0.0, 0.5), W, lw);
    SE.lootSack(cx - 0.4, cz - 1.4, { spill: true, s: 0.85 });
    SE.lootSack(cx + 0.9, cz - 0.9, { s: 0.7 });
    world.addCollider({ x: cx, z: cz, r: 1.05, top: y + 0.8, kind: 'cart' });
    K.solids.push({ x: cx, z: cz, r: 1.6 });
  }

  // the totem, north-east of the junction where the road splits
  const totem = SE.totem({ id: 'totem.east', x: 89.4, z: -13.8, ry: -2.3, h: 2.8 });
  SE.bloodPool(89.9, -13.0, 0.4, { splats: 2, light: -0.12 });
  SE.skull(88.8, -13.1, { s: 1.1 });

  // scorch along the road, hacked stalks where the orcs cut the plants back
  for (const [x, z, r] of [[78.2, -19.6, 0.9], [74.8, -31.6, 1.1], [69.4, -24.6, 0.9], [88.2, -20.6, 0.7]]) SE.scorch(x, z, r);
  for (const [x, z] of [[81.6, -19.6], [86.8, -27.4], [79.4, -28.4]]) SE.charLump([x, H(x, z) + 0.06, z], 0.28, x);
  const stalks = [[68.6, -30.6], [69.2, -25.0], [75.6, -30.9], [76.3, -26.2], [70.6, -32.2], [74.0, -23.9], [78.4, -13.2], [83.9, -14.0], [86.6, -21.2], [87.8, -15.8], [43.2, -13.4], [41.2, -7.2]];
  let k = 0;
  for (const [x, z] of stalks) {
    const q = K.clear(x, z, 0.6);
    hackedStalk(SE.b, EM, q[0], H(q[0], q[1]), q[1], { r: 0.13 + 0.06 * Math.sin(k * 1.7), h: 0.35 + 0.2 * Math.abs(Math.sin(k * 2.3)), ry: k * 1.9, seed: k + 1, top: k % 3 !== 2 });
    world.addCollider({ x: q[0], z: q[1], r: 0.18, top: H(q[0], q[1]) + 0.4, kind: 'stalk' });
    K.solids.push({ x: q[0], z: q[1], r: 0.7 });
    k++;
  }
  // a few dead thorns at the outpost's back, against the ravine
  for (const [x, z, s] of [[67.6, -29.0, 1.1], [67.9, -26.2, 0.9], [68.4, -32.8, 1.2]]) SE.thorn(x, z, { s });

  // ---- build ----
  SL.build();
  SE.build();
  const mine = own.take();
  clearUnder(ctx, mine.solids, (x, z) => (x - C[0]) ** 2 + (z - C[1]) ** 2 < 3.4 * 3.4);

  // ---- open spots for foes ----
  const post = (x, z, kind, note, y = null) => ({ x: +x.toFixed(2), z: +z.toFixed(2), y: +(y ?? H(x, z)).toFixed(2), kind, note });
  const inLog = (s, note) => {
    const [x, y, z] = logAt(L, s, 0);
    return post(x, z, 'orc', note, y);
  };
  const posts = [
    post(39.6, -9.3, 'orc', 'the road before the west barricade'),
    inLog(4.5, 'the tunnel, inside the west mouth'),
    inLog(G.len * 0.5, 'the tunnel, over the ravine'),
    inLog(G.len - 4.5, 'the tunnel, inside the east mouth'),
    post(85.6, -17.6, 'orc', 'the junction past the trap, where the roads split'),
    post(...P(0.4, 2.2), 'orc', 'the outpost, by the fire (south)'),
    post(...P(-2.3, -0.6), 'orc', 'the outpost, between the bedrolls (west)'),
    post(...P(1.2, -2.0), 'orc', 'the outpost, by the pikes (north)'),
    post(75.8, -24.6, 'orc', 'the cart track, by the cart'),
    post(80.6, -30.4, 'orc', 'the road north to Mossrock'),
    post(91.4, -23.6, 'spider', 'the road east to the rotting stump'),
    post(77.6, -42.0, 'spider', 'the road north, under the rise'),
  ];

  const api = {
    anchors: mine.anchors,
    flames: mine.flames,
    totems: mine.totems,
    fire,
    trap,
    banner,
    beacon: null,
    posts,
    gaps: { west: gapW, east: gapE },
    wire: (w = world) => wireList(w, mine.anchors, mine.flames),
    stats() {
      let tris = 0, draws = 0;
      for (const S of [SL, SE]) {
        S.group.traverse((m) => {
          if (!(m.isMesh || m.isLineSegments || m.isPoints) || !m.visible) return;
          draws++;
          if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
        });
      }
      return { draws, triangles: Math.round(tris), anchors: mine.anchors.length, posts: posts.length };
    },
    update(dt, t) {
      K.update(dt, t);
    },
  };
  if (typeof window !== 'undefined') {
    window.__tinywoodEast = {
      api,
      drop: () => trap.drop(),
      fire: (on = true) => fire.set(on),
      knock: () => totem.knock(),
      banner: () => banner.fall(),
      stats: () => api.stats(),
    };
  }
  const st = api.stats();
  console.info(`[eastland] built in ${Math.round(performance.now() - t0)} ms: ${st.draws} draws, ${Math.round(st.triangles / 1000)}k triangles, ${mine.anchors.length} anchors, ${posts.length} posts`);
  return api;
}
