import * as THREE from 'three';
import { vnoise } from '../../engine/noise.js';
import { vary } from '../../engine/geo.js';
import { stem, surfZ, plankDoor, roundWindow, flowerBox, lanternHook, doorstep, twigChimney, bench, tone, lump, frameBand, paramSurface, ringNoise, polyTo, triGeom } from './buildings-kit.js';
import { Cap, scatterTop, wartGeom, scaleGeom, capLeaves } from './buildings-caps.js';

// The Mushroom Hamlet's five houses (DESIGN.md section 6), each a real species turned into a home:
//   home      the mouse's fly agaric: red cap with raised cream warts, gills under the margin, a white stem with a
//             skirt and a warty bulb, the round green door, two round windows, a twig chimney
//   hall      the penny bun hall: a baked brown cap with a pale rim over a spongy olive underside, a fat buff stem
//             netted near the top, two storeys of windows, the Elder's window (an armchair in a warm little room)
//   parasol   the tall lookout: a scaly tan cap with a dark centre, a snakeskin stem, its ring built out into a
//             balcony with a twig rail, a twig ladder up to it
//   honey     three honey-fungus cottages tufted on one fused foot: honey-gold caps with dark scaly centres
//   puffball  the storehouse: a knobbly cream puffball with a door, a loading hatch and a hoist beam
//
// Each builder works in the house's own frame (the Part is at the site's foot, unturned). A feature at world angle
// `th` is drawn in a frame turned by th (local +z out from the stem). Everything the module needs goes to the
// collector C (lights, doors, windows, sills, caps, chimneys, perches, colliders, solids, anchors).

const TAU = Math.PI * 2;

/** draw fn in the frame of a feature at angle th on the stem */
function at(p, th, fn) {
  p.push(0, 0, 0, th);
  const r = fn();
  p.pop();
  return r;
}

/** a cap's top, its underside and its leaves (autumn), plus the crown as a perch */
function addCap(p, M, C, cap, { house, top, under, topN = [16, 64], underN = 6, topV = null, underV = null, leaves = 2, rng }) {
  p.add(cap.topGeom(topN[0], topN[1], topV), top);
  p.add(cap.underGeom(underN, 64, underV), under);
  const cr = cap.crown();
  const w = p.world(cr[0], cr[1], cr[2]);
  C.cap(house, { x: w.x, y: w.y, z: w.z, r: cap.o.R, yRim: p.world(0, cap.o.yRim, 0).y, yLow: p.world(0, cap.o.yRim - cap.o.cy, 0).y });
  if (leaves) for (const g of capLeaves(cap, rng, leaves)) C.leaf(p, g);
  return w;
}

/** gill / sponge colour: crest columns light, troughs dark (face colours so the lines stay crisp) */
const gillTone = (u, v, p, i, j) => [j % 2 === 0 ? 0.06 + 0.04 * Math.sin(j * 1.7) : -0.16, 0];

// ---------------------------------------------------------------------------------------------
// 1. the home: a fly agaric

export function buildHome(p, M, C, rng, s) {
  const DOOR = 0.85; // towards the spawn and the camera
  // (final round, Dec 7, cozy leftover 1) a tall pointed elven door (an arch stretched up), not the round green one
  const door = { arch: true, R: 0.56, cy: 1.0, ry: 1.6, y0: 0.06 };
  const winL = { th: DOOR - 1.05, R: 0.34, cy: 1.42 };
  const winR = { th: DOOR + 1.0, R: 0.34, cy: 1.42 };
  const winB = [{ th: DOOR + 2.4, R: 0.34, cy: 1.45 }, { th: DOOR - 2.5, R: 0.32, cy: 1.4 }];
  const holes = [{ th: DOOR, ...door }];
  const S = stem([[-0.5, 1.5], [0.1, 1.56], [0.5, 1.44], [1.0, 1.25], [1.6, 1.13], [2.3, 1.07], [2.9, 1.08], [3.35, 1.17]], { seg: 44, nu: 24, holes });
  // the stem: cream with faint fibres, a little greyer low down
  p.add(S.geom({ vfn: (u, v, q) => [(ringNoise(v, 9, 3) - 0.5) * 0.08 + (vnoise(v * 30, q[1] * 1.5, 5) - 0.5) * 0.06 - (q[1] < 0.4 ? 0.06 : 0), 0] }), M.stemWhite);
  // the bulb's warty rings (the volva)
  for (const [y, n, rr] of [[0.26, 30, 0.065], [0.52, 24, 0.05]]) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + rng.float(-0.05, 0.05);
      const r = S.r(y) + 0.02;
      p.add(vary(lump(rr * rng.float(0.8, 1.3), { squash: 0.55, seed: k + y * 10 }), rng.float(-0.08, 0.04)), M.wart, Math.sin(a) * r, y + rng.float(-0.04, 0.04), Math.cos(a) * r);
    }
  }
  // the skirt (annulus): a drooping frill under the cap
  {
    const sk = paramSurface(3, 40, (u, v) => {
      const a = v * TAU;
      const rr = 1.08 + u * 0.3 + (u > 0.9 ? (vnoise(v * 40, 2, 7) - 0.5) * 0.06 : 0);
      const y = 2.32 - u * 0.36 - (u > 0.6 ? (vnoise(v * 30, 4, 9)) * 0.08 : 0);
      return [Math.sin(a) * rr, y, Math.cos(a) * rr];
    }, { vfn: (u) => [0.04 - u * 0.1, 0] });
    p.add(sk, M.stemWhite);
  }
  // the cap
  const cap = new Cap({ R: 2.08, yRim: 3.05, yTop: 4.2, k: 0.92, cr: 0.3, cy: 0.56, a0: 26, lob: 0.035, wob: 0.07, seed: 11, rs: 1.15, ys: 3.32, gills: 72, gillD: 0.07 });
  addCap(p, M, C, cap, {
    house: 'home', top: M.agaric, under: M.gill, rng,
    topV: (u, v, q) => [(ringNoise(v, 5, 21) - 0.5) * 0.1 + (u < 0.25 ? -0.04 : 0), u < 0.22 ? 0.6 : 0],
    underV: gillTone,
    leaves: 2,
  });
  // (final round, cozy leftover 1) no cream warts on the cap any more: a plain grey elven roof
  // the door, the step, the lantern
  const d = at(p, DOOR, () => {
    const r = plankDoor(p, M, door, S.r, { mat: M.doorGreen, frame: M.wart, boards: 4, rng });
    doorstep(p, M, rng, { zFront: surfZ(S.r, 0, 0.3), w: 1.25 });
    const lamp = lanternHook(p, M, S.r, { x: door.R + 0.32, y: 1.62 });
    C.lamp(p, lamp, { radius: 3.3, intensity: 2.3 });
    C.door(p, 'home', 0, 0, surfZ(S.r, 0, 0.3) + 0.55, { w: door.R * 2, h: door.cy + door.R * door.ry - door.y0, house: 'home', knobColor: 'silver' });
    return r;
  });
  // windows: two at the front, two at the back; a flower box under the left one
  for (const [w, k] of [[winL, 0], [winR, 1], ...winB.map((b, i) => [b, 2 + i])]) {
    at(p, w.th, () => {
      const r = roundWindow(p, M, w, S.r, { lit: k !== 3 });
      C.win(p, 'home', w, r);
      // (final round) the flower box under the left window went with the red cap
      if (k === 1) C.glow(p, [0, w.cy - 0.1, surfZ(S.r, 0, w.cy) + 0.9], { radius: 3.0, intensity: 1.5 });
    });
  }
  // the chimney: a hollow twig through the cap's back
  const cv = (DOOR + Math.PI + 0.45) / TAU;
  const cq = cap.at(0.5, cv);
  const top = twigChimney(p, M, [cq.p[0] * 0.92, cq.p[1] - 0.45, cq.p[2] * 0.92], { h: 1.55, r: 0.19, lean: [Math.sin(cv * TAU) * 0.08, 0.04], rng });
  C.chimney(p, 'home', top);
  C.solid(p, { kind: 'stem', house: 'home', x: 0, z: 0, r: 1.5, y0: -0.3, y1: 3.3 });
  C.solid(p, { kind: 'cap', house: 'home', x: 0, z: 0, r: cap.o.R, y0: cap.o.yRim - cap.o.cy, y1: cap.o.yTop });
  C.collider(p, { x: 0, z: 0, r: 1.52, top: cap.o.yRim - cap.o.cy });
  C.pool(p, { x: 0, z: 0, rx: 2.0, rz: 2.0, solid: 0.5, strength: 0.75 });
  C.capSurface(p, cap, 'home');
  return { door: d };
}

// ---------------------------------------------------------------------------------------------
// 2. the hall: a penny bun, two storeys, the Elder's window

export function buildHall(p, M, C, rng, s) {
  const DOOR = -0.2; // a little west of south: by the Elder's spot, still turned to the camera
  const ELDER = 1.1; // the Elder's window looks out to the south-east, at the camera (clear of the parasol from az 45)
  const door = { R: 0.82, cy: 0.93, y0: 0.06 };
  const elder = { R: 0.74, cy: 1.52, th: ELDER };
  const prof = [[-0.5, 2.15], [0.2, 2.26], [0.9, 2.38], [1.6, 2.41], [2.4, 2.31], [3.2, 2.13], [3.9, 1.97], [4.4, 1.9]];
  const holes = [{ th: DOOR, ...door }, { th: ELDER, R: elder.R, cy: elder.cy }];
  const S = stem(prof, { seg: 56, nu: 26, holes });
  const sv = (u, v, q) => [(ringNoise(v, 8, 31) - 0.5) * 0.08 + (vnoise(v * 26, q[1] * 1.3, 33) - 0.5) * 0.06 - (q[1] < 0.35 ? 0.07 : 0), 0];
  p.add(S.geom({ to: 3.15, nu: 19, vfn: sv }), M.bunStem);
  p.add(S.geom({ from: 3.15, nu: 7, vfn: sv }), M.bunNet);
  // the cap: a thick bun with a pale rim, the sponge bulging under it
  const cap = new Cap({ R: 2.98, yRim: 4.42, yTop: 5.6, k: 0.78, cr: 0.34, cy: 0.46, a0: 22, lob: 0.03, wob: 0.06, seed: 23, rs: 1.92, ys: 4.3, bulge: 0.16 });
  addCap(p, M, C, cap, {
    house: 'hall', top: M.bun, under: M.sponge, rng, topN: [18, 72],
    topV: (u, v) => [(ringNoise(v, 4, 41) - 0.5) * 0.1, u < 0.3 ? Math.min(1, (0.3 - u) * 6) : 0],
    underV: (u, v) => [(vnoise(v * 40, u * 6, 43) - 0.5) * 0.08 + (u < 0.5 ? -0.08 : 0), 0],
    leaves: 3,
  });
  // the door (natural planks with straps), a step, a lantern; a bench by the wall
  at(p, DOOR, () => {
    plankDoor(p, M, door, S.r, { mat: M.plank, boards: 6, rng });
    doorstep(p, M, rng, { zFront: surfZ(S.r, 0, 0.3), w: 1.45 });
    const lamp = lanternHook(p, M, S.r, { x: -(door.R + 0.36), y: 1.85 });
    C.lamp(p, lamp, { radius: 3.4, intensity: 2.4 });
    C.door(p, 'hall', 0, 0, surfZ(S.r, 0, 0.3) + 0.6, { w: door.R * 2, h: door.cy + door.R - door.y0, house: 'hall' });
  });
  at(p, 1.68, () => {
    p.push(0, 0, 2.95);
    bench(p, M, { w: 1.5 });
    p.pop();
    C.anchor(p, 'hallBench', 0, 0.62, 2.95, { kind: 'bench' });
  });
  // the Elder's window: open, a warm little room behind it with her armchair
  at(p, ELDER, () => elderRoom(p, M, C, rng, S, elder));
  // the other windows: three more downstairs, six upstairs (flower boxes on two)
  const wins = [
    { th: 2.25, R: 0.46, cy: 1.48 }, { th: -1.25, R: 0.46, cy: 1.48 }, { th: 3.0, R: 0.46, cy: 1.48 }, { th: -2.35, R: 0.44, cy: 1.45 },
    { th: 0.3, R: 0.38, cy: 3.02 }, { th: 1.4, R: 0.38, cy: 3.02 }, { th: -0.72, R: 0.38, cy: 3.02 }, { th: 2.45, R: 0.37, cy: 3.0 }, { th: -1.75, R: 0.37, cy: 3.0 }, { th: 3.45, R: 0.37, cy: 3.0 },
  ];
  wins.forEach((w, i) => {
    at(p, w.th, () => {
      const lit = !(i === 3 || i === 7);
      const r = roundWindow(p, M, w, S.r, { lit });
      C.win(p, 'hall', w, r);
      if (i === 0 || i === 4) {
        const fb = flowerBox(p, M, { y: r.sill.y, z: r.sill.z + 0.05, w: 0.9, rng });
        C.perch(p, `hall:flowers${i}`, [fb.x, fb.y, fb.z], 'flowers');
      }
      if (i === 4) C.glow(p, [0, w.cy - 0.2, surfZ(S.r, 0, w.cy) + 1.0], { radius: 3.0, intensity: 1.3 });
    });
  });
  const cv = (DOOR + Math.PI - 0.3) / TAU;
  const cq = cap.at(0.45, cv);
  C.chimney(p, 'hall', twigChimney(p, M, [cq.p[0] * 0.93, cq.p[1] - 0.5, cq.p[2] * 0.93], { h: 1.75, r: 0.23, lean: [0.05, -0.06], rng }));
  C.solid(p, { kind: 'stem', house: 'hall', x: 0, z: 0, r: 2.4, y0: -0.3, y1: 4.4 });
  C.solid(p, { kind: 'cap', house: 'hall', x: 0, z: 0, r: cap.o.R, y0: cap.o.yRim - cap.o.cy, y1: cap.o.yTop });
  C.collider(p, { x: 0, z: 0, r: 2.42, top: cap.o.yRim - cap.o.cy });
  C.pool(p, { x: 0, z: 0, rx: 2.9, rz: 2.9, solid: 0.5, strength: 0.75 });
  C.capSurface(p, cap, 'hall');
}

/** the Elder's room behind her window: walls, a floor, a rug, the armchair facing out, a side table with a lamp */
function elderRoom(p, M, C, rng, S, w) {
  const zs = surfZ(S.r, 0, w.cy);
  let minS = Infinity;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU;
    minS = Math.min(minS, surfZ(S.r, Math.cos(a) * w.R, w.cy + Math.sin(a) * w.R));
  }
  const zF = minS - 0.12; // the room's open front (the frame's reveal reaches back to here)
  const zB = zs - 1.45; // its back wall
  const hw = 1.0, fy = w.cy - w.R - 0.18, cy2 = w.cy + w.R + 0.25;
  const room = [];
  // walls facing in (floor up, back wall out, sides in, ceiling down)
  const quad = (a, b, c, d, out) => polyTo(room, [a, b, c, d], out);
  quad([-hw, cy2, zB], [hw, cy2, zB], [hw, fy, zB], [-hw, fy, zB], [0, 0, 1]);
  quad([-hw, fy, zB], [hw, fy, zB], [hw, fy, zF], [-hw, fy, zF], [0, 1, 0]);
  quad([-hw, cy2, zB], [hw, cy2, zB], [hw, cy2, zF], [-hw, cy2, zF], [0, -1, 0]);
  quad([-hw, fy, zB], [-hw, cy2, zB], [-hw, cy2, zF], [-hw, fy, zF], [1, 0, 0]);
  quad([hw, fy, zB], [hw, cy2, zB], [hw, cy2, zF], [hw, fy, zF], [-1, 0, 0]);
  p.add(tone(triGeom(room), (x, y, z, nx, ny) => [ny > 0.5 ? -0.12 : ny < -0.5 ? -0.2 : (y - fy) * 0.05, 0]), M.room);
  // floor boards and a round rug
  p.cube(M.plank, -hw + 0.02, fy, zB + 0.02, hw - 0.02, fy + 0.03, zF, -0.08);
  p.add(vary(new THREE.CylinderGeometry(0.55, 0.55, 0.02, 14), 0), M.cloth, -0.1, fy + 0.04, zB + 0.75);
  // the armchair: seat, rounded back, two arms, a cushion (pale), facing out of the window
  const cx = -0.12, cz = zB + 0.5;
  p.push(cx, fy + 0.03, cz);
  p.cube(M.cloth, -0.36, 0.12, -0.3, 0.36, 0.42, 0.28, 0.02);
  p.add(vary(new THREE.CylinderGeometry(0.11, 0.11, 0.76, 8).rotateZ(Math.PI / 2), 0.04), M.cloth, 0, 0.95, -0.26);
  p.cube(M.cloth, -0.36, 0.42, -0.34, 0.36, 0.95, -0.18, -0.03);
  for (const sx of [-1, 1]) p.cube(M.cloth, sx * 0.36 - 0.08, 0.12, -0.3, sx * 0.36 + 0.08, 0.62, 0.3, 0.06);
  p.add(tone(new THREE.BoxGeometry(0.58, 0.1, 0.5), () => [0.08, 1]), M.cloth, 0, 0.47, 0.0);
  for (const [lx, lz] of [[-0.3, -0.25], [0.3, -0.25], [-0.3, 0.24], [0.3, 0.24]]) p.cube(M.plank, lx - 0.04, 0, lz - 0.04, lx + 0.04, 0.13, lz + 0.04, -0.1);
  p.pop();
  C.anchor(p, 'elderChair', cx, fy + 0.03 + 0.52, cz + 0.05, { faces: 'out', seat: true });
  // a side table with a glow-worm lamp, a little shelf with jars on the back wall
  p.add(vary(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 10), 0.06), M.plank, 0.62, fy + 0.62, zB + 0.45);
  p.rod(M.plank, [0.62, fy, zB + 0.45], [0.62, fy + 0.6, zB + 0.45], 0.04, 5, -0.05);
  p.add(new THREE.SphereGeometry(0.09, 8, 6), M.lamp, 0.62, fy + 0.74, zB + 0.45);
  p.cube(M.plank, 0.1, fy + 1.55, zB, 0.9, fy + 1.6, zB + 0.18, 0.04);
  for (let k = 0; k < 4; k++) p.add(vary(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 6), rng.float(-0.1, 0.1)), k % 2 ? M.doorBlue : M.doorOchre, 0.2 + k * 0.2, fy + 1.68, zB + 0.09);
  // the frame band round the open window, its reveal reaching back to the room
  p.add(frameBand(w, S.r, { w: 0.18, proud: 0.09, back: () => zF - 0.04, light: 0.02, seed: 4 }), M.twig);
  // the sill
  const zsl = surfZ(S.r, 0, w.cy - w.R);
  p.cube(M.plank, -0.78, w.cy - w.R - 0.16, zsl - 0.25, 0.78, w.cy - w.R - 0.05, zsl + 0.22, 0.06);
  C.win(p, 'hall', { ...w, elder: true }, { z: zs, sill: { y: w.cy - w.R - 0.05, z: zsl + 0.05, w: 1.56 } });
  // its light: warm, out in front, so the pool lands on the moss and the step under the window
  C.glow(p, [0, w.cy - 0.3, zs + 1.0], { radius: 3.4, intensity: 1.9 });
}

// ---------------------------------------------------------------------------------------------
// 3. the parasol lookout

export function buildParasol(p, M, C, rng, s) {
  const DOOR = s.ry; // the site's own turn (towards the camera)
  const LADDER = DOOR + 0.8;
  const door = { R: 0.55, cy: 0.66, y0: 0.05 };
  const DECK = 3.72; // the balcony, built out on the stem's ring
  const upDoor = { R: 0.4, cy: DECK + 0.48, y0: DECK + 0.06 };
  const UPDOOR = DOOR - 0.45;
  const prof = [[-0.4, 1.16], [0.1, 1.21], [0.5, 1.17], [0.9, 1.02], [1.4, 0.87], [2.2, 0.79], [3.4, 0.75], [4.6, 0.72], [5.8, 0.7], [6.5, 0.73], [6.85, 0.82]];
  const holes = [{ th: DOOR, ...door }, { th: UPDOOR, ...upDoor }];
  const S = stem(prof, { seg: 36, nu: 40, holes });
  // the snakeskin: brown chevron bands up the stem (face colours, crisp)
  p.add(S.geom({
    faceColor: true,
    vfn: (u, v, q) => {
      const y = q[1];
      const band = (y / 0.42 + 0.12 * Math.abs(Math.sin(v * TAU * 5)) + vnoise(v * 12, y, 51) * 0.3) % 1;
      const on = y > 0.9 && y < 6.3 && band < 0.3 ? 0.55 + 0.3 * vnoise(v * 20, y * 2, 53) : 0;
      return [(vnoise(v * 18, y * 1.4, 55) - 0.5) * 0.08 - (y < 0.3 ? 0.06 : 0), on];
    },
  }), M.parasolStem);
  // the cap: a broad scaly umbrella with a dark centre
  const cap = new Cap({ R: 3.02, yRim: 6.3, yTop: 7.6, k: 1.3, umbo: { h: 0.36, r: 0.62 }, cr: 0.17, cy: 0.34, a0: 30, lob: 0.04, wob: 0.09, seed: 37, rs: 0.8, ys: 6.86, gills: 96, gillD: 0.05 });
  addCap(p, M, C, cap, {
    house: 'parasol', top: M.parasol, under: M.gill, rng, topN: [18, 72],
    topV: (u, v) => [(ringNoise(v, 6, 61) - 0.5) * 0.08 + (u > 0.9 ? 0.05 : 0), u > 0.9 ? 0.8 : u > 0.85 ? (u - 0.85) * 12 : 0],
    underV: gillTone,
    leaves: 3,
  });
  // the scales: brown flakes in rough concentric rings, sparser and smaller towards the margin; the centre is smooth
  for (let k = 0; k < 8; k++) {
    const f = 0.2 + k * 0.09 + rng.float(-0.01, 0.01);
    const n = Math.round((TAU * f * cap.o.R) / (0.34 + k * 0.07));
    const off = rng.next();
    for (let m = 0; m < n; m++) {
      if (rng.chance(0.12 + k * 0.05)) continue;
      const v = off + (m + rng.float(-0.25, 0.25)) / n;
      const q = cap.at(f + rng.float(-0.025, 0.025), v);
      const r = (0.15 - k * 0.011) * rng.float(0.8, 1.2);
      p.addOn(vary(scaleGeom(r, rng.int(0, 999)), rng.float(-0.08, 0.06)), M.scale, [q.p[0] - q.n[0] * 0.012, q.p[1] - q.n[1] * 0.012, q.p[2] - q.n[2] * 0.012], q.n, -v * TAU + Math.PI / 2, 1);
    }
  }
  // the ring, built out into the balcony: a thick collar, a plank deck, brackets, a twig rail
  {
    const col = paramSurface(4, 28, (u, v) => {
      const a = v * TAU;
      const t = u * Math.PI;
      const rr = 0.74 + 0.22 * Math.sin(t) + 0.04;
      const y = DECK - 0.04 - 0.3 * u;
      return [Math.sin(a) * rr, y, Math.cos(a) * rr];
    }, { vfn: (u) => [0.04 - u * 0.08, u > 0.7 ? 0.6 : 0] });
    p.add(col, M.parasolStem);
    const n = 22;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * TAU, a1 = ((k + 1) / n) * TAU;
      const r0 = 0.72, r1 = 1.88;
      const pts = [[Math.sin(a0) * r0, DECK, Math.cos(a0) * r0], [Math.sin(a0) * r1, DECK, Math.cos(a0) * r1], [Math.sin(a1) * r1, DECK, Math.cos(a1) * r1], [Math.sin(a1) * r0, DECK, Math.cos(a1) * r0]];
      const tris = [];
      polyTo(tris, pts, [0, 1, 0]);
      const dn = pts.map((q) => [q[0], q[1] - 0.09, q[2]]);
      polyTo(tris, dn, [0, -1, 0]);
      polyTo(tris, [pts[1], pts[2], dn[2], dn[1]], [Math.sin((a0 + a1) / 2), 0, Math.cos((a0 + a1) / 2)]);
      p.add(vary(triGeom(tris), rng.float(-0.08, 0.08) + (k % 2 ? -0.03 : 0.03)), M.plank);
    }
    // brackets under the deck
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + 0.3;
      p.rod(M.twig, [Math.sin(a) * 0.76, DECK - 1.1, Math.cos(a) * 0.76], [Math.sin(a) * 1.6, DECK - 0.06, Math.cos(a) * 1.6], 0.06, 5, -0.04);
    }
    // the rail: posts and a top rail round the deck, open where the ladder arrives and before the upper door
    const posts = [];
    const nP = 14;
    for (let k = 0; k < nP; k++) {
      const a = LADDER + 0.22 + ((TAU - 0.44) * k) / (nP - 1);
      const x = Math.sin(a) * 1.78, z = Math.cos(a) * 1.78;
      p.rod(M.twig, [x, DECK - 0.05, z], [x, DECK + 0.78, z], 0.05, 5, rng.float(-0.06, 0.04));
      posts.push([x, DECK + 0.72, z]);
    }
    for (let k = 0; k < posts.length - 1; k++) {
      p.rod(M.twig, posts[k], posts[k + 1], 0.04, 4, 0.04);
      const m0 = [posts[k][0], posts[k][1] - 0.36, posts[k][2]], m1 = [posts[k + 1][0], posts[k + 1][1] - 0.36, posts[k + 1][2]];
      p.rod(M.twig, m0, m1, 0.03, 4, -0.02);
    }
    const mid = posts[Math.floor(posts.length / 2)];
    C.perch(p, 'parasol:rail', [mid[0], mid[1] + 0.05, mid[2]], 'rail');
    // the deck is walkable (a ring at DECK, round the stem)
    const w0 = p.world(0, 0, 0);
    const yDeck = p.world(0, DECK, 0).y;
    C.surface((x, z) => {
      const d = Math.hypot(x - w0.x, z - w0.z);
      return d > 0.7 && d < 1.82 ? yDeck : null;
    });
    C.anchor(p, 'parasolDeck', 0, DECK, 0, { r0: 0.72, r1: 1.82 });
  }
  // the ladder: two twig rails and rungs, from the moss up to the deck's edge
  at(p, LADDER, () => {
    const foot = 2.75, topR = 1.86, h = DECK + 0.75;
    for (const sx of [-0.32, 0.32]) p.rod(M.twig, [sx, -0.1, foot], [sx * 0.92, h, topR], 0.055, 5, sx > 0 ? -0.04 : 0.02);
    const n = 11;
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const y = -0.1 + (h + 0.1) * t, z = foot + (topR - foot) * t;
      if (y > DECK + 0.1) break;
      p.rod(M.twig, [-0.3, y, z], [0.3, y, z], 0.035, 4, rng.float(-0.06, 0.06));
    }
    C.anchor(p, 'parasolLadder', 0, 0, foot + 0.4, { top: p.world(0, DECK, topR - 0.25), foot: p.world(0, 0, foot + 0.4) });
  });
  // the doors: one in the bulb, one onto the balcony
  at(p, DOOR, () => {
    plankDoor(p, M, door, S.r, { mat: M.doorBlue, boards: 4, rng, straps: false });
    doorstep(p, M, rng, { zFront: surfZ(S.r, 0, 0.3), w: 1.0, stones: 2 });
    const lamp = lanternHook(p, M, S.r, { x: -(door.R + 0.3), y: 1.4, out: 0.42 });
    C.lamp(p, lamp, { radius: 3.0, intensity: 2.2 });
    C.door(p, 'parasol', 0, 0, surfZ(S.r, 0, 0.3) + 0.55, { w: door.R * 2, h: door.cy + door.R - door.y0, house: 'parasol' });
  });
  at(p, UPDOOR, () => {
    plankDoor(p, M, upDoor, S.r, { mat: M.doorBlue, boards: 3, rng, straps: false, frameW: 0.13 });
    C.door(p, 'parasolDeck', 0, DECK, surfZ(S.r, 0, DECK + 0.3) + 0.45, { w: upDoor.R * 2, h: 0.85, house: 'parasol' });
  });
  // windows up the stem
  const wins = [{ th: DOOR - 1.05, R: 0.27, cy: 2.05 }, { th: DOOR + 1.35, R: 0.27, cy: 2.5 }, { th: DOOR + 0.55, R: 0.25, cy: 4.75 }, { th: DOOR + 2.8, R: 0.27, cy: 1.9 }, { th: DOOR - 2.4, R: 0.26, cy: 5.0 }, { th: DOOR + 3.6, R: 0.25, cy: 2.9 }];
  wins.forEach((w, i) => at(p, w.th, () => C.win(p, 'parasol', w, roundWindow(p, M, w, S.r, { lit: i !== 4, sill: w.cy < 3 }))));
  // the balcony lantern, on a bracket under the cap
  at(p, DOOR + 0.25, () => {
    const lamp = lanternHook(p, M, S.r, { x: 0, y: DECK + 1.55, out: 0.62 });
    C.lamp(p, lamp, { radius: 3.0, intensity: 2.0 });
  });
  C.solid(p, { kind: 'stem', house: 'parasol', x: 0, z: 0, r: 1.2, y0: -0.3, y1: 6.8 });
  C.solid(p, { kind: 'cap', house: 'parasol', x: 0, z: 0, r: cap.o.R, y0: cap.o.yRim - cap.o.cy, y1: cap.o.yTop });
  C.collider(p, { x: 0, z: 0, r: 1.22, top: DECK - 0.4 });
  C.pool(p, { x: 0, z: 0, rx: 1.6, rz: 1.6, solid: 0.4, strength: 0.7 });
  C.pool(p, { x: 0, z: 0, rx: 3.0, rz: 3.0, solid: 0.2, strength: 0.35 });
  C.capSurface(p, cap, 'parasol');
}

// ---------------------------------------------------------------------------------------------
// 4. the honey-fungus cluster: three cottages on one fused foot

export function buildHoney(p, M, C, rng, s) {
  // offsets from the site (world, the Part is unturned), heights, caps, door turns
  const H = [
    { key: 'honeyA', dx: -1.2, dz: -0.95, h: 3.75, R: 1.72, rs: 0.9, door: 0.75, lean: [-0.07, -0.05], chim: true, color: 'doorOchre' },
    { key: 'honeyB', dx: 1.55, dz: -0.45, h: 3.2, R: 1.48, rs: 0.8, door: 1.25, lean: [0.08, -0.03], chim: false, color: 'doorRed' },
    { key: 'honeyC', dx: -0.45, dz: 1.65, h: 2.8, R: 1.34, rs: 0.76, door: 0.4, lean: [-0.03, 0.08], chim: true, color: 'doorBlue' },
  ];
  // the fused foot: low lumps joining the three stems, dark honey-brown
  for (let k = 0; k < 9; k++) {
    const a = rng.float(0, TAU), rr = rng.float(0.3, 1.7);
    p.add(tone(lump(rng.float(0.6, 0.95), { detail: 1, squash: 0.5, seed: k * 3 }), (x, y) => [-0.02 + y * 0.12, Math.max(0, 0.45 - y * 0.5)]), M.honeyStem, Math.cos(a) * rr, -0.18, Math.sin(a) * rr);
  }
  H.forEach((c, i) => {
    p.push(c.dx, 0, c.dz, 0, c.lean[1], -c.lean[0]);
    const k = c.h / 3.4;
    const prof = [[-0.4, c.rs * 1.25], [0.15, c.rs * 1.22], [0.6, c.rs * 1.08], [1.2 * k, c.rs * 0.98], [2.0 * k, c.rs * 0.94], [c.h - 1.2, c.rs * 0.96], [c.h - 0.85, c.rs * 1.04]];
    const door = { R: Math.min(0.56, c.rs * 0.66), cy: 0.68, y0: 0.06 };
    const S = stem(prof, { seg: 30, nu: 18, holes: [{ th: c.door, ...door }] });
    p.add(S.geom({ vfn: (u, v, q) => [(vnoise(v * 20, q[1] * 1.4, 71 + i) - 0.5) * 0.08, Math.max(0, 0.85 - q[1] * 0.55)] }), M.honeyStem);
    // the cottony ring high on the stem
    const yr = c.h - 1.32;
    p.add(tone(new THREE.TorusGeometry(S.r(yr) + 0.04, 0.09, 5, 20).rotateX(Math.PI / 2), (x, y, z) => [0.08 + (vnoise(x * 5, z * 5, 7) - 0.5) * 0.1, 0]), M.stemWhite, 0, yr, 0);
    const cap = new Cap({ R: c.R, yRim: c.h - (i === 0 ? 0.66 : 0.8), yTop: c.h, k: i === 0 ? 1.05 : 0.9, umbo: { h: 0.1, r: 0.4 }, cr: 0.2, cy: 0.34, a0: 26, lob: 0.06, wob: 0.06, seed: 80 + i * 7, rs: S.r(c.h - 0.85), ys: c.h - 0.85, gills: Math.round(c.R * 32), gillD: 0.05 });
    addCap(p, M, C, cap, {
      house: c.key, top: M.honey, under: M.gill, rng, topN: [14, 52],
      topV: (u, v, q, ii, j) => [(ringNoise(v, 7, 91 + i) - 0.5) * 0.1 + (u < 0.3 ? (j % 2 ? -0.05 : 0.03) * (1 - u / 0.3) : 0), u > 0.6 ? Math.min(0.85, (u - 0.6) * 2.4) : 0],
      underV: gillTone,
      leaves: i === 0 ? 2 : 1,
    });
    // fine dark scales round the centre
    scatterTop(cap, 22, 0.12, 0.62, rng, (q, n) => {
      p.addOn(vary(scaleGeom(rng.float(0.045, 0.07), rng.int(0, 999)), -0.06), M.scale, [q[0] - n[0] * 0.01, q[1] - n[1] * 0.01, q[2] - n[2] * 0.01], n, rng.float(0, 6), 1);
    }, { minD: 0.22 });
    at(p, c.door, () => {
      plankDoor(p, M, door, S.r, { mat: M[c.color], boards: 4, rng, straps: i === 0 });
      doorstep(p, M, rng, { zFront: surfZ(S.r, 0, 0.3), w: 0.95, stones: 2, mat: i !== 2 });
      const lamp = lanternHook(p, M, S.r, { x: (i === 1 ? -1 : 1) * (door.R + 0.26), y: 1.3, out: 0.4 });
      C.lamp(p, lamp, { radius: 2.9, intensity: 2.0 });
      C.door(p, c.key, 0, 0, surfZ(S.r, 0, 0.3) + 0.5, { w: door.R * 2, h: door.cy + door.R - door.y0, house: c.key });
    });
    const w = { th: c.door + (i === 1 ? -1.15 : 1.15), R: 0.27, cy: 1.45 };
    at(p, w.th, () => C.win(p, c.key, w, roundWindow(p, M, w, S.r, { lit: true })));
    const wb = { th: c.door + Math.PI, R: 0.26, cy: 1.4 };
    at(p, wb.th, () => C.win(p, c.key, wb, roundWindow(p, M, wb, S.r, { lit: i !== 2 })));
    if (c.chim) {
      const cv = (c.door + Math.PI + (i === 0 ? -0.5 : 0.6)) / TAU;
      const cq = cap.at(0.42, cv);
      C.chimney(p, c.key, twigChimney(p, M, [cq.p[0] * 0.9, cq.p[1] - 0.35, cq.p[2] * 0.9], { h: 1.2, r: 0.16, lean: [0.05, 0.03], rng }));
    }
    C.solid(p, { kind: 'stem', house: c.key, x: 0, z: 0, r: c.rs * 1.25, y0: -0.3, y1: c.h - 0.85 });
    C.solid(p, { kind: 'cap', house: c.key, x: 0, z: 0, r: c.R, y0: cap.o.yRim - cap.o.cy, y1: c.h });
    C.collider(p, { x: 0, z: 0, r: c.rs * 1.25, top: cap.o.yRim - cap.o.cy });
    C.capSurface(p, cap, c.key);
    p.pop();
  });
  C.pool(p, { x: 0, z: 0, rx: 2.6, rz: 2.6, solid: 0.45, strength: 0.75 });
}

// ---------------------------------------------------------------------------------------------
// 5. the puffball storehouse

export function buildPuffball(p, M, C, rng, s) {
  // (polish 1, Nov 29) from the default camera two dark round holes (a window and the hatch) over a dark round door
  // on a pale dome read as a skull. Now the face the camera sees has one warm window off to the right with a sill
  // and a flower box, the door off to the left under a little straw awning, the hatch and its hoist round on the side,
  // and the dome is knobblier with tan patches, so it reads as a lumpy storehouse, not a face.
  const FRONT = s.ry;
  const DOOR = FRONT - 0.44;
  const HATCH = FRONT + 1.6;
  const door = { R: 0.6, cy: 0.72, y0: 0.06 };
  const hatch = { R: 0.38, cy: 2.0, y0: -1e9 };
  const prof = [[-0.4, 1.22], [0.0, 1.3], [0.3, 1.42], [0.8, 1.63], [1.4, 1.8], [1.9, 1.84], [2.4, 1.7], [2.8, 1.36], [3.04, 0.86], [3.17, 0.36], [3.2, 0.02]];
  const holes = [{ th: DOOR, ...door }, { th: HATCH, ...hatch }];
  const S = stem(prof, { seg: 52, nu: 26, holes });
  // knobbly: small bumps everywhere, pleats round the foot
  const radial = (u, v, r, y) => {
    let k = 1 + (vnoise(v * 46, y * 5.5, 101) - 0.5) * 0.035 + (vnoise(v * 14, y * 1.8, 109) - 0.5) * 0.06;
    if (y < 0.9) k -= Math.pow(Math.abs(Math.sin(v * TAU * 9 + vnoise(v * 8, y, 103) * 2)), 6) * 0.05 * (1 - y / 0.9);
    return k;
  };
  p.add(S.geom({
    radial,
    vfn: (u, v, q) => {
      const y = q[1];
      const pleat = y < 0.9 ? Math.pow(Math.abs(Math.sin(v * TAU * 9 + vnoise(v * 8, y, 103) * 2)), 6) * (1 - y / 0.9) : 0;
      // tan patches (weathering) and a few darker knob feet, so the dome is never one blank pale face
      const patch = vnoise(v * 9, y * 1.4, 111);
      const tan = patch > 0.58 ? 0.45 : patch > 0.52 ? 0.22 : 0;
      return [(vnoise(v * 30, y * 3, 105) - 0.5) * 0.12 - pleat * 0.12 - tan * 0.08, Math.max(pleat * 0.9, y < 0.25 ? 0.5 : 0, tan)];
    },
  }), M.puff);
  // the spines: little cream cones over the upper body, each with a darker foot
  const cone = new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0);
  let n = 0;
  for (let t = 0; t < 900 && n < 190; t++) {
    const y = 0.7 + rng.next() * 2.45;
    const a = rng.float(0, TAU);
    let skip = false;
    for (const h of holes) {
      const da = Math.atan2(Math.sin(a - h.th), Math.cos(a - h.th));
      if (Math.abs(da) < 0.6 && Math.abs(y - h.cy) < h.R + 0.35) skip = true;
    }
    if (skip) continue;
    const r = S.r(y);
    const dr = (S.r(y + 0.05) - S.r(y - 0.05)) / 0.1;
    const nr = 1 / Math.hypot(1, dr), ny = -dr / Math.hypot(1, dr);
    const nn = [Math.sin(a) * nr, ny, Math.cos(a) * nr];
    const sz = rng.float(0.06, 0.12) * (y > 2.6 ? 0.8 : 1);
    p.addOn(vary(cone, rng.float(-0.04, 0.1)), M.puff, [Math.sin(a) * (r - 0.01), y, Math.cos(a) * (r - 0.01)], nn, 0, [sz, sz * 1.8, sz]);
    n++;
  }
  // the door and the hatch, a hoist beam over the hatch with a pulley and a rope
  at(p, DOOR, () => {
    plankDoor(p, M, door, S.r, { mat: M.plank, boards: 5, rng });
    doorstep(p, M, rng, { zFront: surfZ(S.r, 0, 0.3), w: 1.15 });
    const lamp = lanternHook(p, M, S.r, { x: door.R + 0.3, y: 1.55, out: 0.45 });
    C.lamp(p, lamp, { radius: 3.0, intensity: 2.0 });
    C.door(p, 'puffball', 0, 0, surfZ(S.r, 0, 0.3) + 0.55, { w: door.R * 2, h: door.cy + door.R - door.y0, house: 'puffball' });
  });
  at(p, HATCH, () => {
    plankDoor(p, M, hatch, S.r, { mat: M.plank, boards: 4, rng, knob: false, frameW: 0.12 });
    const z0 = surfZ(S.r, 0, 2.75);
    p.rod(M.twig, [0, 2.78, z0 - 0.3], [0, 2.82, z0 + 0.95], 0.08, 6, 0.04);
    p.add(new THREE.TorusGeometry(0.13, 0.04, 4, 10), M.twig, 0, 2.62, z0 + 0.82);
    p.rod(M.iron, [0, 2.75, z0 + 0.82], [0, 2.62, z0 + 0.82], 0.015, 3);
    p.rod(M.straw, [0.13, 2.62, z0 + 0.82], [0.13, 1.25, z0 + 0.8], 0.018, 3, 0.1);
    p.rod(M.straw, [-0.13, 2.62, z0 + 0.82], [-0.13, 2.25, z0 + 0.8], 0.018, 3, 0.1);
    p.add(new THREE.TorusGeometry(0.06, 0.018, 3, 8), M.iron, 0.13, 1.2, z0 + 0.8);
    C.anchor(p, 'hoist', 0.13, 1.2, z0 + 0.8, { kind: 'hook' });
  });
  // the straw awning over the door: a row of straw bundles from the wall out and down, a twig along the edge, two brackets
  at(p, DOOR, () => {
    const yW = door.cy + door.R + 0.32;
    const zW = surfZ(S.r, 0, yW) - 0.06;
    for (let x = -0.82; x <= 0.83; x += 0.1) {
      const xx = x + rng.float(-0.02, 0.02);
      const zw = surfZ(S.r, xx, yW) - 0.06;
      p.rod(M.straw, [xx, yW, zw], [xx * 1.06, yW - 0.3 + rng.float(-0.03, 0.02), zW + 0.66], 0.05, 4, rng.float(-0.05, 0.06), 0.035);
    }
    p.rod(M.twig, [-0.9, yW - 0.28, zW + 0.66], [0.9, yW - 0.3, zW + 0.66], 0.045, 5, 0.02);
    for (const x of [-0.7, 0.7]) p.rod(M.twig, [x, yW - 0.55, surfZ(S.r, x, yW - 0.55) - 0.04], [x, yW - 0.28, zW + 0.6], 0.035, 4, 0.04);
  });
  // one window on the camera's face, off to the right, with a warm plank frame, a sill and a flower box; one at the back
  const wins = [{ th: FRONT + 0.5, R: 0.36, cy: 1.9, box: true }, { th: FRONT + 2.9, R: 0.3, cy: 1.6 }];
  for (const w of wins)
    at(p, w.th, () => {
      const r = roundWindow(p, M, w, S.r, { lit: true, frame: M.plank });
      C.win(p, 'puffball', w, r);
      if (w.box && r.sill) flowerBox(p, M, { y: r.sill.y, z: r.sill.z + 0.05, w: 0.78, rng });
    });
  const top = p.world(0, 3.2, 0);
  C.cap('puffball', { x: top.x, y: top.y, z: top.z, r: 1.84, yRim: p.world(0, 1.9, 0).y, yLow: p.world(0, 1.9, 0).y });
  C.solid(p, { kind: 'cap', house: 'puffball', x: 0, z: 0, r: 1.84, y0: -0.3, y1: 3.2 });
  C.collider(p, { x: 0, z: 0, r: 1.62 });
  C.pool(p, { x: 0, z: 0, rx: 2.1, rz: 2.1, solid: 0.5, strength: 0.75 });
  // the top is walkable (a cap a glider can land on): the profile inverted, radius -> height
  const w0 = p.world(0, 0, 0);
  const tab = [];
  for (let y = 3.2; y >= 2.55; y -= 0.025) tab.push([S.r(y), y]);
  tab[0][0] = 0;
  C.surface((x, z) => {
    const dx = x - w0.x, dz = z - w0.z;
    if (dx * dx + dz * dz > 1.21) return null;
    const d = Math.sqrt(dx * dx + dz * dz);
    for (let i = 0; i < tab.length - 1; i++) {
      if (d <= tab[i + 1][0]) {
        const t = (d - tab[i][0]) / (tab[i + 1][0] - tab[i][0] || 1);
        return w0.y + tab[i][1] + (tab[i + 1][1] - tab[i][1]) * t;
      }
    }
    return null;
  }, 'fungus');
}
