import * as THREE from 'three';
import { vary, tube, cyl } from '../../engine/geo.js';
import { darkKit } from './dark-kit.js';
import { hallMats, addBrazier } from './hall-dress.js';
import { beaconMarks, silverFlameGeo } from './props-lights.js';
import { PBuilder } from './props-mat.js';
import { A, shade } from './props-shapes.js';
import { claim, wireList, clearUnder, frame, eastMats } from './mossrock-kit.js';

// Mossrock, the far watch (the dark rework, Dec 5 2026; docs/tinywood/east.md; STORY-gloam section 4). An elven
// watch post on the whale-back's flat top, overrun: a platform of pale carved wood on four legs that straddles the end
// of the climb, a pointed arch on its front you walk under, a broken rail, a torn moth banner, the dead beacon on its
// deck (the highest thing on the rock: an Easter egg lights it with a long shot from the Old Stump's top), the
// warden's grave at the very tip, bones, a broken spear and old blood, webs creeping up the south-west side with two
// old cocoons, a hanged warden on the climb, an orc totem, dead thorn. Static dressing, nothing wired to the bow.
//
// ctx.modules.mossrock:
//   anchors   [{ id, x, y, z, r, kind, hit(arrow) }]   the beacon ('beacon'), the totem ('totem'), two cocoons ('thread')
//   flames    [{ id, x, y, z, lit() }]                 the beacon (lit only once it burns)
//   beacon    { id, x, y, z, lit, light(on), anchor }  out at the start; light(true) shows the silver flame and its pool
//   totems    [{ id, knock(arrow), down }]             one: 'totem.mossrock'
//   cocoons   [{ id, holds, cut() }]                   'm1', 'm2' (old)
//   trap      null (the trap is the east land's)
//   posts     [{ x, z, y, kind: 'spider' | 'orc', note }]   open spots for foes to stand
//   wire(world)   registers the anchors and flames in the fight's registries. Not called here.
//   stats()
// Hooks: window.__tinywoodMossrock: .beacon(on), .knock(), .cut(id), .api

const TAU = Math.PI * 2;
const V3 = THREE.Vector3;

export async function build(ctx) {
  const t0 = performance.now();
  const { scene, world, engine, layout: L } = ctx;
  const K = darkKit(ctx);
  const H = K.H;
  const HM = hallMats();
  const EM = eastMats();
  const own = claim(K);
  own.mark();
  const S = K.site('mossrock');
  const b = new PBuilder(); // the elves' pale carved wood, the banner, the iron
  const rng = S.rng;

  // ---- the spine's frame ----
  const M = L.MOSSROCK;
  const spineAt = (s, lat = 0) => {
    const pts = M.spine;
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const l = Math.hypot(bx - ax, bz - az);
      if (acc + l >= s || i === pts.length - 2) {
        const t = Math.min(1, Math.max(0, (s - acc) / l));
        const dx = (bx - ax) / l, dz = (bz - az) / l;
        return { x: ax + (bx - ax) * t - dz * lat, z: az + (bz - az) * t + dx * lat, dx, dz, nx: -dz, nz: dx };
      }
      acc += l;
    }
  };

  // ---- the watch post: its frame on the flat top, local +z towards the tip, +x the south-west side ----
  const end = M.spine[M.spine.length - 1], before = M.spine[M.spine.length - 2];
  const ry = Math.atan2(end[0] - before[0], end[1] - before[1]);
  const T = spineAt(M.len - 2.9);
  const F = frame(T.x, T.z, ry);
  const P2 = (lx, lz) => F.P(lx, lz);
  const y0 = H(T.x, T.z);
  const DY = 3.05; // the deck over the top
  const Yd = y0 + DY;
  const HW = 1.75, HD = 1.55; // the legs' half spread across and along
  const legs = [[-HW, -HD], [HW, -HD], [-HW, HD], [HW, HD]];
  const PT = A(null, T.x, y0, T.z, ry); // the post's own matrix (y from the top's height)
  const carved = (x, y) => [0.05 * Math.sin(y * 9) + (y < 0.15 ? -0.12 : 0), 0];

  for (const [lx, lz] of legs) {
    const [wx, wz] = P2(lx, lz);
    const g = H(wx, wz) - y0; // the leg's foot, relative to the top
    const top = DY + (lz < 0 ? 1.15 : 1.05); // the legs run on up as the rail's corner posts
    const lean = lx * 0.02;
    const pts = [new V3(lx + lean, g - 0.25, lz), new V3(lx + lean * 0.5, (g + DY) * 0.5, lz), new V3(lx, top, lz)];
    b.add(shade(tube(pts, (t) => 0.13 - 0.05 * t, 7), carved), HM.pale, PT);
    // a carved plinth, a silver band at the deck and a leaf finial on the post's head
    b.add(shade(new THREE.CylinderGeometry(0.15, 0.24, 0.45, 8).translate(0, 0.05, 0), (x, y, z) => [0.07 * Math.sin(Math.atan2(z, x) * 5) - 0.04, 0]), HM.pale, A(PT, lx, g, lz));
    b.add(vary(new THREE.TorusGeometry(0.115, 0.026, 4, 9).rotateX(Math.PI / 2), 0.08, 1), HM.pale, A(PT, lx, DY - 0.12, lz));
    if (!(lx > 0 && lz < 0)) b.add(vary(new THREE.SphereGeometry(0.1, 6, 5).scale(0.55, 2.0, 0.45), 0.12, 0), HM.pale, A(PT, lx, top + 0.15, lz));
    world.addCollider({ x: wx, z: wz, r: 0.17, kind: 'post' });
    K.solids.push({ x: wx, z: wz, r: 0.45 });
  }
  // the front's pointed arch (an ogive under the deck: the climb passes through it). Its left inner rib is snapped.
  for (const sd of [1, -1]) {
    const W = HW, SH = 1.55, AP = DY - 0.1;
    const pts = [[W, SH - 0.3], [W, SH], [W * 0.9, SH + 0.55], [W * 0.62, SH + 1.0], [W * 0.26, AP - 0.18], [0, AP]].map(([x, y]) => new V3(sd * x, y, -HD));
    b.add(shade(tube(pts, (t) => 0.11 - 0.04 * t, 7), carved), HM.pale, PT);
    const rib = sd > 0
      ? [[W - 0.26, SH - 0.1], [W - 0.26, SH + 0.15], [W * 0.68, SH + 0.62], [W * 0.4, SH + 0.98], [0, AP - 0.5]]
      : [[W - 0.26, SH - 0.1], [W - 0.26, SH + 0.15], [W * 0.74, SH + 0.5]]; // snapped
    b.add(vary(tube(rib.map(([x, y]) => new V3(sd * x, y, -HD - 0.02)), 0.035, 5), 0.08, 0), HM.pale, PT);
    for (const [x, y, rz] of [[W * 0.97, SH + 0.35, 0.5], [W * 0.75, SH + 0.85, 0.9]]) {
      if (sd < 0 && y > SH + 0.6) continue; // a crocket knocked off
      b.add(vary(new THREE.SphereGeometry(0.08, 6, 4).scale(0.55, 1.5, 0.5), 0.1, 0), HM.pale, A(PT, sd * (x + 0.09), y + 0.05, -HD, 0, 1, 0, -sd * rz * 0.6));
    }
  }
  // the snapped rib's end, fallen on the top beside the path
  {
    const [fx, fz] = P2(-2.15, -2.3);
    b.add(vary(tube([new V3(0, 0, 0), new V3(0.45, 0.06, 0.2), new V3(0.95, 0.02, 0.28)], 0.035, 5), 0.0, 0), HM.pale, A(null, fx, H(fx, fz) + 0.04, fz, ry + 0.4));
  }
  // the deck: the joists and the planks (two gone, one snapped and hanging), all pale and weathered
  for (const sd of [1, -1]) {
    b.add(vary(new THREE.BoxGeometry(0.16, 0.2, HD * 2 + 0.5), -0.06, 0), HM.pale, A(PT, sd * HW, DY - 0.18, 0));
    b.add(vary(new THREE.BoxGeometry(HW * 2 + 0.5, 0.2, 0.16), -0.06, 0), HM.pale, A(PT, 0, DY - 0.18, sd * HD));
  }
  const NP = 11, pw = (HD * 2 + 0.36) / NP;
  for (let i = 0; i < NP; i++) {
    const lz = -HD - 0.18 + pw * (i + 0.5);
    if (i === 3 || i === 4) continue; // the hole
    if (i === 5) {
      // snapped: one end still nailed, the rest hangs down through the hole
      b.add(vary(new THREE.BoxGeometry(1.5, 0.07, pw - 0.03).translate(0.75, 0, 0), 0.02, 0), HM.pale, A(PT, -0.4, DY - 0.02, lz, 0, 1, 0, -1.0));
      continue;
    }
    const l = HW * 2 + 0.4 - (i === 2 || i === 6 ? 0.9 : rng.float(0, 0.18));
    b.add(vary(new THREE.BoxGeometry(l, 0.07, pw - 0.03), rng.float(-0.06, 0.08), 0), HM.pale, A(PT, (i === 2 ? -0.45 : i === 6 ? 0.45 : 0) + rng.float(-0.05, 0.05), DY - 0.02, lz, rng.float(-0.015, 0.015)));
  }
  // the braces on the two sides (none across the way)
  for (const sd of [1, -1]) {
    for (const f of [1, -1]) {
      const pts = [new V3(sd * HW, DY * 0.42, f * HD * 0.95), new V3(sd * HW, DY - 0.28, -f * HD * 0.15)];
      if (sd > 0 && f > 0) continue; // torn away on the web side
      b.add(vary(tube(pts, 0.05, 5), -0.02, 0), HM.pale, PT);
    }
  }
  // the rail: three bars a side; the front's left bar snapped and hanging, the back's broken short
  const RY = DY + 0.95;
  const rail = (ax, az, bx, bz, o = {}) => {
    const a = new V3(ax, o.ya ?? RY, az), c = new V3(bx, o.yb ?? RY, bz);
    b.add(vary(tube([a, a.clone().lerp(c, 0.5).add(new V3(0, o.sag ?? 0, 0)), c], 0.045, 5), o.light ?? 0.04, 0), HM.pale, PT);
  };
  rail(HW, -HD, HW, HD); // the web side
  rail(-HW, -HD, -HW, HD);
  rail(-HW, HD, -0.3, HD); // the back, broken short
  rail(HW, HD, 0.55, HD, { yb: RY - 0.15 });
  rail(HW, -HD, 0.1, -HD); // the front: the right bar whole to the middle
  rail(-HW, -HD, -0.55, -HD + 0.25, { yb: RY - 1.05, sag: -0.05 }); // the left bar hangs down
  for (const [lx, lz] of [[0.1, -HD], [-HW, 0], [HW, 0], [0, HD]]) {
    if (lx === 0 && lz === HD) continue;
    b.add(vary(tube([new V3(lx, DY - 0.05, lz), new V3(lx, RY + 0.05, lz)], 0.05, 5), 0.02, 0), HM.pale, PT);
  }
  // orc arrows in the posts and the deck's edge: black shafts, ragged black flights
  const arrowAt = (lx, ly, lz, ry2, rx) => {
    const m = A(PT, lx, ly, lz, ry2, 1, rx, 0);
    S.b.add(vary(cyl(0.012, 0.012, 0.62, 4), -0.2, 0.4), K.M.wood, m);
    S.b.add(vary(new THREE.BoxGeometry(0.004, 0.12, 0.06).translate(0, 0.56, 0), -0.1, 0), K.M.hide, m);
  };
  arrowAt(-HW, 1.9, -HD - 0.05, Math.PI + 0.3, 1.25);
  arrowAt(HW + 0.05, 2.4, -HD, Math.PI - 0.5, 1.1);
  arrowAt(-HW + 0.08, 1.2, -HD, Math.PI + 0.2, 1.4);
  arrowAt(0.6, DY - 0.15, -HD - 0.12, Math.PI, 1.3);
  arrowAt(HW, 0.9, HD * 0.2, Math.PI / 2 + 0.4, 1.2);

  // ---- the torn moth banner on the front rail: deep green, a silver moth, slashed and ragged ----
  {
    const w = 0.66, h = 1.5, cols = 6, rows = 12, cw = w / cols, ch = h / rows;
    const BP = A(PT, 0.85, RY - 0.02, -HD - 0.06, 0, 1, 0.08, 0.04);
    const g = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u = (c + 0.5) / cols, v = (r + 0.5) / rows;
        // a slash from the top right to the lower left, ragged holes, the hem eaten
        if (Math.abs(u - (0.95 - v * 0.7)) < 0.07 && v > 0.25 && v < 0.85) continue;
        if (v > 0.8 && rng.next() < (v - 0.75) * 2.4) continue;
        if (rng.next() < 0.05) continue;
        const q = new THREE.PlaneGeometry(cw * 1.02, ch * 1.02).translate(-w / 2 + cw * (c + 0.5), -ch * (r + 0.5), 0);
        // the cloth curls a little: each cell leans out by its row
        const qq = vary(q, rng.float(-0.06, 0.06) - v * 0.08, 0);
        const p = qq.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, 0.04 * Math.sin(p.getY(i) * 5 + p.getX(i) * 3));
        g.push(qq);
      }
    }
    for (const q of g) b.add(q, HM.banner, BP);
    // the moth (both faces): a slim body, two swept upper wings, two small lower wings, feelers
    const my = -h * 0.36;
    for (const f of [1, -1]) {
      const z = 0.055 * f;
      b.add(vary(new THREE.CircleGeometry(1, 6).scale(0.03, 0.16, 1).translate(-0.05, my, z), 0.12, 1), HM.banner, BP);
      for (const sd of [1, -1]) {
        if (sd > 0 && f > 0) continue; // the slash took one wing on the front face
        b.add(vary(new THREE.CircleGeometry(1, 7).scale(0.17, 0.09, 1).rotateZ(sd * 0.55).translate(-0.05 + sd * 0.14, my + 0.1, z), 0.06, 1), HM.banner, BP);
        b.add(vary(new THREE.CircleGeometry(1, 6).scale(0.1, 0.06, 1).rotateZ(-sd * 0.5).translate(-0.05 + sd * 0.1, my - 0.09, z), -0.04, 1), HM.banner, BP);
        b.add(vary(new THREE.PlaneGeometry(0.015, 0.13).rotateZ(-sd * 0.5).translate(-0.05 + sd * 0.045, my + 0.21, z), 0.1, 1), HM.banner, BP);
      }
    }
    b.add(vary(new THREE.CylinderGeometry(0.02, 0.02, w + 0.16, 5).rotateZ(Math.PI / 2), 0.08, 1), HM.pale, BP);
    // the torn-off corner, lying on the deck's edge... no: down on the top by the front leg, trodden
    const [cx, cz] = P2(1.9, -2.5);
    b.add(vary(new THREE.PlaneGeometry(0.34, 0.5).rotateX(-Math.PI / 2), -0.1, 0), HM.banner, A(null, cx, H(cx, cz) + 0.04, cz, ry + 0.7));
  }

  // ---- the beacon: an iron bowl on a carved stand on the deck's back half, the highest thing on the rock ----
  const BS = 1.4;
  const [bx, bz] = P2(0, 0.55);
  const bp = addBrazier(b, HM, A(null, bx, Yd + 0.03, bz, ry), BS);
  beaconMarks(b, HM, A(null, bx, Yd + 0.03, bz, ry), BS); // (dress2: the pale plinth and the silver rim, as the five)
  const fy = Yd + 0.03 + bp[1];
  // cold ash and a web strand over the dead bowl
  S.strand([bx - 0.5, fy + 0.05, bz], [bx + 0.45, fy + 0.02, bz + 0.3], { sag: 0.06 });
  const flameMesh = new THREE.Mesh(silverFlameGeo(1.25), EM.flame); // (fixer D) the beacons' silver fire
  flameMesh.name = 'tmossrock:beacon.flame';
  flameMesh.position.set(bx, fy - 0.1, bz);
  flameMesh.visible = false;
  scene.add(flameMesh);
  const light = engine.addLight?.({ pos: new V3(bx, fy + 1.0, bz), radius: 14, color: '#cde7ff', intensity: 2.6, flicker: 'brazier', flickerAmt: 0.18, night: false, priority: 1, on: false }) || null;
  if (light) light.fillOff = 0.25; // (look fixer 2) out, a faint cold ring in the lamp fill so the beacon reads (sky-warm.js)
  if (light) light.on = false;
  const SPARK = { color: [1.6, 1.85, 2.1], speed: 1.6, up: 3.2, life: 1.3, gravity: -0.3, glow: 1, spread: 0.3, drag: 0.4 };
  const MOTE = { color: [1.1, 1.35, 1.7], speed: 0.25, up: 1.6, life: 1.6, gravity: -0.6, glow: 1, spread: 0.35, drag: 0.2 };
  const beacon = {
    id: 'beacon.mossrock', x: bx, y: fy, z: bz, lit: false, flame: flameMesh, lamp: light,
    /** light it (true) or put it out (false). Returns false when nothing changed. */
    light(on = true, by = null) {
      on = !!on;
      if (on === beacon.lit) return false;
      beacon.lit = on;
      flameMesh.visible = on;
      if (light) light.on = on;
      if (beacon.anchor) beacon.anchor.enabled = !on;
      if (on) K.burst(bx, fy + 0.4, bz, 40, SPARK);
      K.emit(beacon.id, on ? 'lit' : 'out', { x: bx, y: fy, z: bz });
      world.emit?.('beacon', { source: 'mossrock', id: beacon.id, clock: null, on, by, x: bx, y: fy, z: bz });
      return true;
    },
  };
  beacon.anchor = { id: beacon.id, x: bx, y: fy + 0.35, z: bz, r: 1.5 /* (dress2: was 0.75, small for a 90 m shot) */, kind: 'beacon', of: beacon, enabled: true, hit: (arrow) => (arrow?.lit ? beacon.light(true, 'arrow') : false) };
  K.anchors.push(beacon.anchor);
  K.flames.push({ id: beacon.id, x: bx, y: fy + 0.4, z: bz, lit: () => beacon.lit, of: beacon });
  let acc = 0, seedF = bx * 3.7 + bz;
  K.dyn.push({
    update(dt, t) {
      if (!beacon.lit) return;
      const k = 0.5 + 0.5 * Math.sin(t * 9.3 + seedF) * Math.sin(t * 5.1);
      flameMesh.scale.set(0.92 + 0.14 * k, 0.8 + 0.35 * k, 0.92 + 0.14 * k);
      flameMesh.rotation.y = t * 1.3;
      acc += dt * 6;
      while (acc > 1) {
        acc -= 1;
        K.burst(bx, fy + 0.9, bz, 1, MOTE);
      }
    },
  });

  // ---- the dead on the deck: a warden slumped against the beacon's stand, her bow under her ----
  {
    const [dx, dz] = P2(0.55, -0.15);
    S.ribCage(dx, dz, { y: Yd + 0.12, s: 1.0, rz: 0.4, ry: ry + 2.4, bloody: true });
    S.skull(dx + 0.15, dz - 0.2, { y: Yd + 0.03, rz: 1.2, ry: ry + 0.6 });
    S.bone(dx - 0.4, dz + 0.3, { y: Yd + 0.02, bloody: true });
    S.bone(dx + 0.55, dz + 0.05, { y: Yd + 0.02 });
    S.helm(...P2(-0.9, -0.6), { y: Yd + 0.03, kind: 'warden', rust: 0.15 });
  }

  // ---- the top round the post: blood, bones, a broken spear, helms, the drag down the climb ----
  {
    S.bloodPool(...P2(0.25, -2.6), 0.7, { light: -0.18 });
    S.dragMark(...P2(0, -3.0), ...(() => { const p = spineAt(M.len - 12); return [p.x, p.z]; })(), 0.5);
    S.bonePile(...P2(-2.0, -2.05), { r: 0.45, n: 5, skulls: 1, ribs: 0, bloody: 0.3 });
    S.spear(...P2(2.05, -2.2), { broken: true, lean: 0.5 });
    S.spear(...P2(-1.95, 0.6), { broken: false, lean: 0.35, rust: 0.7 });
    S.helm(...P2(1.6, -3.4), { kind: 'orc', rust: 0.7 });
    S.skull(...P2(-1.75, 1.9), { s: 1.1 });
    S.bone(...P2(1.85, 1.2), { bloody: true });
  }

  // ---- the warden's grave at the very tip, her helm on the stake, her bow against it ----
  {
    const [gx, gz] = P2(-1.45, HD + 1.55);
    S.grave(gx, gz, { ry: ry + Math.PI, s: 1.2, tilt: 0.05 });
  }

  // ---- the webs: up the south-west side of the post and down the rock's face, two old cocoons ----
  {
    const top = (lx, lz, dy = 0) => { const [x, z] = P2(lx, lz); return [x, Yd + dy, z]; };
    const gnd = (lx, lz, dy = 0.05) => { const [x, z] = P2(lx, lz); return [x, H(x, z) + dy, z]; };
    S.sheet(top(HW + 0.05, -HD, 0.95), top(HW + 0.05, HD, 0.9), { drop: DY + 1.2, thick: 1.2, hem: 0.6 });
    S.fan(top(HW + 0.05, HD, 0.9), gnd(HW + 2.4, HD + 0.6), gnd(HW + 1.8, HD + 2.4), { thick: 1.3 });
    S.fan(top(HW + 0.05, -HD, 0.6), gnd(HW + 2.6, -HD - 0.8), gnd(HW + 1.2, -HD - 2.2), { thick: 1.0 });
    S.sheet4(gnd(HW + 0.6, 0.2, 1.4), gnd(HW + 3.2, 1.8, 0.8), gnd(HW + 1.2, 0.2), gnd(HW + 3.8, 1.8), { thick: 1.1 });
    S.orb(top(-HW, HD, 0.95), top(0.2, HD, 0.95), { drop: 0.85, size: 0.8 });
    S.strand(top(HW, -HD, 1.0), top(0, 0.55, 1.6), { sag: 0.1 });
    S.strand(top(HW, HD, 0.95), top(0.3, 0.6, 1.5), { sag: 0.08 });
    for (let i = 0; i < 4; i++) S.strand(top(HW + 0.05, -HD + i * 1.0, 0.3), gnd(HW + 2.2 + i * 0.4, -HD + i * 1.2), { sag: 0.25 });
    S.cocoon({ id: 'm1', from: top(HW + 0.32, -0.35, -0.2), thread: 0.45, len: 1.55, kind: 'torn', holds: 'old', seed: 7.1 });
    S.cocoon({ id: 'm2', from: top(HW + 0.4, 0.9, -0.2), thread: 0.25, len: 1.7, kind: 'bloody', holds: 'old', seed: 12.4 });
    S.eggSacs(...P2(HW + 2.6, 0.5), { n: 3, r: 0.26 });
  }

  // ---- the climb: a hanged warden, the totem, a dropped quiver of the dead, thorn on the flanks ----
  const climb = [];
  {
    const p = spineAt(M.len - 15, 2.05);
    S.hanged(p.x, p.z, { ry: Math.atan2(-p.nx, -p.nz), h: 3.3, l: 1.15 });
    climb.push(p);
  }
  const tp = spineAt(36.5, 1.95);
  const totem = S.totem({ id: 'totem.mossrock', x: tp.x, z: tp.z, ry: Math.atan2(-tp.nx, -tp.nz) + 0.3, h: 2.8 });
  S.skull(...(() => { const q = spineAt(37.4, 1.4); return [q.x, q.z]; })(), { s: 1.0 });
  S.bloodPool(...(() => { const q = spineAt(36, 1.2); return [q.x, q.z]; })(), 0.45, { splats: 2, light: -0.15 });
  for (const [s, lat, kind] of [[22, -1.8, 'warden'], [44, 1.7, 'orc'], [30, -1.6, 'orc']]) {
    const q = spineAt(s, lat);
    S.helm(q.x, q.z, { kind, rust: kind === 'orc' ? 0.7 : 0.2 });
  }
  for (const [s, lat] of [[18, 1.65], [41, -1.7], [53, 1.75]]) {
    const q = spineAt(s, lat);
    S.spear(q.x, q.z, { broken: s !== 41, lean: 0.45 });
    S.bone(q.x + 0.3, q.z - 0.2);
  }
  for (const [s, lat, sc] of [[12, 3.0, 1.0], [20, -3.1, 1.2], [27, 3.2, 0.9], [33, -3.0, 1.1], [46, -3.0, 1.2], [50, 3.0, 1.0], [57, -2.9, 0.9], [8, -2.8, 1.0]]) {
    const q = spineAt(s, lat);
    S.thorn(q.x, q.z, { s: sc });
  }
  // the old web's reach down the climb on the south-west: a sheet between two thorns, strands
  {
    const a = spineAt(M.len - 9, 2.6), c = spineAt(M.len - 6, 2.7);
    S.sheet([a.x, H(a.x, a.z) + 1.4, a.z], [c.x, H(c.x, c.z) + 1.8, c.z], { drop: 2, thick: 1.0 });
  }

  // ---- build ----
  const grp = b.build({ name: 'tmossrock:post' });
  scene.add(grp);
  S.build();
  const mine = own.take();
  clearUnder(ctx, mine.solids);

  // ---- open spots for foes (on the climb's bench and the moss at its foot) ----
  const post = (p, kind, note) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +H(p.x, p.z).toFixed(2), kind, note });
  const posts = [
    post({ x: 66.5, z: -58.5 }, 'orc', 'the moss at the boulder\'s east foot, by the road up from the east land'),
    post({ x: 58.0, z: -51.0 }, 'orc', 'the moss below the climb\'s start'),
    post(spineAt(9), 'orc', 'the climb, low'),
    post(spineAt(17), 'orc', 'the climb, the first turn'),
    post(spineAt(26), 'orc', 'the climb, below the totem'),
    post(spineAt(34.5, 0.3), 'orc', 'the climb, by the totem'),
    post(spineAt(42), 'spider', 'the climb, past the totem'),
    post(spineAt(49.5, -0.3), 'spider', 'the climb, by the hanged warden'),
    post(spineAt(56), 'spider', 'the climb, the last stretch'),
    post(spineAt(M.len - 6.5), 'spider', 'before the arch, in the blood'),
    post(spineAt(M.len - 0.6), 'spider', 'the tip, by the grave (under the platform is too low to stand a big one)'),
  ];

  const api = {
    anchors: mine.anchors,
    flames: mine.flames,
    cocoons: mine.cocoons,
    totems: mine.totems,
    beacon,
    trap: null,
    posts,
    watch: { x: T.x, z: T.z, y: y0, deck: Yd, ry },
    wire: (w = world) => wireList(w, mine.anchors, mine.flames),
    stats() {
      let tris = 0, draws = 0;
      const count = (o) => o.traverse((m) => {
        if (!m.isMesh && !m.isLineSegments && !m.isPoints) return;
        draws++;
        if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
      });
      count(grp);
      count(S.group);
      count(flameMesh);
      return { draws, triangles: Math.round(tris), anchors: mine.anchors.length, posts: posts.length };
    },
    update(dt, t) {
      K.update(dt, t); // (dark.js runs it too; safe twice a frame)
    },
  };
  if (typeof window !== 'undefined') {
    window.__tinywoodMossrock = {
      api,
      beacon: (on = true) => beacon.light(on, 'hook'),
      knock: () => totem.knock(),
      cut: (id) => mine.cocoons.find((c) => c.id === id)?.cut(),
      stats: () => api.stats(),
    };
  }
  const st = api.stats();
  console.info(`[mossrock] built in ${Math.round(performance.now() - t0)} ms: ${st.draws} draws, ${Math.round(st.triangles / 1000)}k triangles, ${mine.anchors.length} anchors, ${posts.length} posts`);
  return api;
}
