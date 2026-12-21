import * as THREE from 'three';
import { LAYER_SHADOW } from '../../engine/core.js';
import { instances, merge, blob } from '../../engine/geo.js';
import { Rng, fbm, vnoise, ridged, hash2, smoothstep, clamp, lerp } from '../../engine/noise.js';
import * as L from './layout.js';
import { groundWeights, GROUND_SKY } from './terrain-surface.js';

// The clod's edge and what hangs below it (Tiny Wood):
//   - the moss lip: the carpet swells and rolls over the rim, overhanging the soil by a hand or two, its lower edge
//     hanging in ragged tufts
//   - the soil cross-section: black humus under the moss, dark crumbly topsoil, a warmer loam with stones, a reddish
//     clay band, then the root ball's dark soil; crumbly blocks, uneven ledges where a layer stands proud
//   - in the soil: roots threading out and back in (thick ones on the stump's side), buried pebbles, worm burrows
//     (one with a worm's tail), a buried acorn
//   - the root ball: the clod's underside, a lumpy dome of soil tapering to a tip at y -30 under the stump's side,
//     wrapped in root strands, with long roots dangling into the cloud sea and swaying a little

const TAU = Math.PI * 2;
export const TIP_Y = -30;
export const TIP = { x: -7, z: -11 }; // under the stump's side (the old tree's roots go deepest there)

/**
 * Split a ring grid (N columns x K rows, column-major vertex order, closed round the ring) into sector meshes so the
 * camera culls the parts it cannot see. attrs: { name: [array, itemSize] }.
 */
function sectorMeshes(N, K, attrs, material, { sectors = 10, name = 'ring', shadow = true, skip = null } = {}) {
  const out = [];
  const per = Math.ceil(N / sectors);
  for (let s0 = 0; s0 < N; s0 += per) {
    const cols = Math.min(per, N - s0) + 1;
    const g = new THREE.BufferGeometry();
    for (const [key, [arr, size]] of Object.entries(attrs)) {
      const sub = new Float32Array(cols * K * size);
      for (let c = 0; c < cols; c++) {
        const src = ((s0 + c) % N) * K * size;
        sub.set(arr.subarray(src, src + K * size), c * K * size);
      }
      g.setAttribute(key, new THREE.BufferAttribute(sub, size));
    }
    const idx = [];
    for (let c = 0; c < cols - 1; c++) {
      if (skip && skip((s0 + c) % N)) continue;
      for (let k = 0; k < K - 1; k++) {
        const a = c * K + k, b = (c + 1) * K + k, cc = c * K + k + 1, d = (c + 1) * K + k + 1;
        idx.push(a, b, cc, b, d, cc);
      }
    }
    if (!idx.length) continue;
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.name = `${name}:${s0}`;
    if (shadow) m.layers.enable(LAYER_SHADOW);
    out.push(m);
  }
  return out;
}

// ---- the rim ------------------------------------------------------------------------------------------------

/**
 * (expansion) which piece of ground a wall goes round: the heart by default (its rim, its rift, the stump's side), or
 * any of L.PIECES: { P, sheet, heart, tip: { x, z }, tipY, skip(c) (no wall: inside another piece of its sheet),
 * under(c) (the ground a wall stands down to, when a lower sheet lies at its foot: Glowcap under the heart) }
 */
/** the low sheet's ground just outside a rim column, when the low sheet lies there (a cliff stands down to it) */
function underGlow(c) {
  const x = c.x + c.nx * 1.2, z = c.z + c.nz * 1.2;
  return L.glowEdge(x, z) > 0 ? L.sheetHeight('glow', x, z) : null;
}
export function pieceCtx(P = null) {
  if (!P || P.id === 'heart') {
    return {
      P: L.PIECES[0], sheet: 'main', heart: true, tip: TIP, tipY: TIP_Y,
      skip: (c) => L.LOBES.mossrock.edge(c.x, c.z) > 0.45 || L.LOBES.hollowLog.edge(c.x, c.z) > 0.45,
      under: (c) => underGlow(c),
    };
  }
  const glow = P.sheet === 'glow';
  const y0 = glow ? (P.id === 'dell' ? -10 : -12) : P.id === 'mossrock' ? 4 : -1.5;
  return {
    P, sheet: P.sheet, heart: false,
    tip: { x: P.x + (P.focus ? (P.focus.x - P.x) * 0.5 : 0), z: P.z + (P.focus ? (P.focus.z - P.z) * 0.5 : 0) },
    tipY: y0 - (glow ? 20 : 24),
    skip: glow
      ? (c) => L.mainEdge(c.x, c.z) > 0.45 || ['glowcap', 'dell'].some((k) => L.LOBES[k] !== P && L.LOBES[k].edge(c.x, c.z) > 0.45)
      : (c) => {
        let e = L.heartEdge(c.x, c.z);
        for (const k of ['mossrock', 'hollowLog']) if (L.LOBES[k] !== P) e = Math.max(e, L.LOBES[k].edge(c.x, c.z));
        return e > 0.45;
      },
    // the east land stands over Leafdown Dell as a cliff (as the heart over Glowcap)
    under: glow ? () => null : (c) => underGlow(c),
  };
}

/** rim samples: { a, x, z, y, nx, nz (outward), rift (0..1, in the rift's notch), stumpK (0..1, on the stump's side) } */
export function rimSamples(n, pc = pieceCtx()) {
  const cols = [];
  const P = pc.P;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const [x, z] = P.rimPoint(a);
    cols.push({ a, x, z });
  }
  for (let i = 0; i < n; i++) {
    const p = cols[(i - 1 + n) % n], q = cols[(i + 1) % n], c = cols[i];
    const tx = q.x - p.x, tz = q.z - p.z;
    const tl = Math.hypot(tx, tz) || 1;
    // the rim runs anticlockwise seen from above (east, south, west, north): outward is (tz, -tx) turned
    c.nx = tz / tl;
    c.nz = -tx / tl;
    if (c.nx * (c.x - P.x) + c.nz * (c.z - P.z) < 0) { c.nx = -c.nx; c.nz = -c.nz; }
    c.y = L.sheetHeight(pc.sheet, c.x, c.z);
    c.rift = Math.max(pc.heart ? L.riftAt(c.x - c.nx * 0.3, c.z - c.nz * 0.3).cut : 0, pc.sheet === 'main' ? L.ravineAt(c.x - c.nx * 0.3, c.z - c.nz * 0.3).cut : 0);
    const ds = Math.hypot(c.x - L.STUMP.x, c.z - L.STUMP.z);
    c.stumpK = pc.heart ? 1 - smoothstep(25, 45, ds) : P.id === 'mossrock' ? 0.3 : 0.15;
    c.skip = pc.skip(c);
    c.under = c.skip ? null : pc.under(c);
  }
  return cols;
}

// row depths below the rim for the wall: dense in the top soil, then spread down to the root ball
const TOP_ROWS = [0.06, 0.16, 0.28, 0.42, 0.58, 0.76, 0.96, 1.18, 1.42, 1.68, 1.96, 2.26, 2.58, 2.92, 3.28, 3.66, 4.06, 4.48, 4.92, 5.38];
const LOW_ROWS = 10;

function wallBottom(c, pc) {
  // (expansion) over a lower shelf the wall stands down to its ground (a cliff, no root ball showing)
  if (c.under !== null && c.under !== undefined) return Math.min(c.y - 1.5, c.under - 0.6);
  const n1 = fbm(Math.cos(c.a) * 2 + 9, Math.sin(c.a) * 2, 3, 801 + (pc && !pc.heart ? pc.P.seed : 0));
  // about 7 to 9.5 m of soil under the rim (deeper in the rift's notch, so it still meets the root ball)
  if (pc && !pc.heart) return c.y - 7.0 - n1 * 2.6;
  return Math.min(c.y - 6.4 - n1 * 2.6, -7.0 + (n1 - 0.5) * 2.0);
}

/** where the soil's layers lie (metres under the rim at column c): { hum, top, loam, clay } band bottoms */
function bandsAt(c) {
  const ca = Math.cos(c.a), sa = Math.sin(c.a);
  const n = vnoise(ca * 9 + 1, sa * 9, 811), m = vnoise(ca * 23 + 5, sa * 23 - 2, 813);
  const hum = 0.42 + n * 0.22 + (m - 0.5) * 0.1;
  const top = hum + 1.5 + vnoise(ca * 6 + 3, sa * 6, 815) * 0.8;
  const loam = top + 1.6 + vnoise(ca * 5 - 2, sa * 5 + 4, 817) * 1.0;
  const clay = loam + 0.7 + vnoise(ca * 8 + 7, sa * 8 - 1, 819) * 0.5;
  return { hum, top, loam, clay };
}

/** outward offset of the wall surface at column c and depth d (negative = recessed under the moss) */
function wallOffset(c, d, D) {
  const a = c.a;
  const ca = Math.cos(a), sa = Math.sin(a);
  if (d < 0.04) return -0.06;
  const B = c.bands;
  // the soil is tucked a little under the moss lip, then stands in uneven crumbly layers: each band its own step
  let o = -0.14 + (vnoise(ca * 70, sa * 70 + d * 2.6, 821) - 0.5) * 0.12;
  const band = d < B.hum ? 0 : d < B.top ? 1 : d < B.loam ? 2 : d < B.clay ? 3 : 4;
  o += [0, 0.06, 0.16, 0.3, 0.1][band] * (0.6 + vnoise(ca * 11 + band * 3.1, sa * 11, 823) * 0.8);
  // ledges under the harder bands, hollows washed out of the softer ones
  o += (ridged(ca * 9 + 2, sa * 9 + d * 0.35, 3, 825) - 0.45) * 0.38 * smoothstep(1.0, 2.2, d);
  o += (vnoise(ca * 34 + d * 0.9, sa * 34, 827) - 0.5) * 0.26 * smoothstep(0.6, 1.6, d);
  // the bottom tucks in towards the root ball
  o -= smoothstep(D - 2.6, D, d) * 0.9;
  return o;
}

/** wall band weights at column c, depth d: [humus, topsoil, loam, clay] with ragged borders */
function wallBands(c, d, out) {
  const ca = Math.cos(c.a), sa = Math.sin(c.a);
  const B = c.bands;
  const j = (vnoise(ca * 80, sa * 80 + d * 4, 831) - 0.5) * 0.22;
  const dd = d + j;
  let w0 = 1 - smoothstep(B.hum - 0.08, B.hum + 0.08, dd);
  let w3 = smoothstep(B.loam - 0.12, B.loam + 0.12, dd) * (1 - smoothstep(B.clay - 0.15, B.clay + 0.15, dd));
  let w2 = smoothstep(B.top - 0.25, B.top + 0.25, dd) * (1 - w3);
  // under the clay band the soil darkens back to loam and topsoil streaks down into the root ball
  const deep = smoothstep(B.clay, B.clay + 1.2, dd);
  w2 = Math.max(0, w2 - deep * 0.6);
  let w1 = Math.max(0, 1 - w0 - w2 - w3);
  // streaks of humus washed down the face here and there
  const streak = smoothstep(0.72, 0.8, vnoise(ca * 60 + 4, sa * 60, 833)) * smoothstep(B.hum, B.hum + 0.4, d) * (1 - smoothstep(2.5, 4.5, d));
  w0 = Math.max(w0, streak * 0.9);
  const s = w0 + w1 + w2 + w3 || 1;
  out[0] = w0 / s; out[1] = w1 / s; out[2] = w2 / s; out[3] = w3 / s;
  return out;
}

/**
 * The wall, the moss lip and the root ball, as one set of meshes.
 * Returns { group, cols, bottom, offsetAt(angle, depth), under, tris }
 */
export function buildWall(M, { columns = 900, meshHeight, piece = null, weightsAt = null, notchAt = null } = {}) {
  const pc = pieceCtx(piece);
  const cols = rimSamples(columns, pc);
  // (expansion) notches in the moss lip where a structure crosses the rim (the stair's top, the log's belly)
  if (notchAt) for (const c of cols) c.notch = notchAt(c.x, c.z, c.y);
  const N = cols.length;
  const K = TOP_ROWS.length + LOW_ROWS;
  const pos = new Float32Array(N * K * 3);
  const spl = new Float32Array(N * K * 4);
  const shade = new Float32Array(N * K * 3);
  const depthAt = (c, k) => {
    if (k < TOP_ROWS.length) return TOP_ROWS[k];
    const D = c.y - c.yb;
    const t = (k - TOP_ROWS.length + 1) / LOW_ROWS;
    return lerp(TOP_ROWS[TOP_ROWS.length - 1], D, t);
  };
  const bands = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) {
    const c = cols[i];
    c.yb = wallBottom(c, pc);
    c.bands = bandsAt(c);
    const D = c.y - c.yb;
    for (let k = 0; k < K; k++) {
      const d = depthAt(c, k);
      const o = wallOffset(c, d, D);
      const v = (i * K + k) * 3;
      pos[v] = c.x + c.nx * o;
      pos[v + 1] = c.y - d;
      pos[v + 2] = c.z + c.nz * o;
      wallBands(c, d, bands);
      spl.set(bands, (i * K + k) * 4);
      // relief light: proud layers lighter, recesses darker; the top in the moss lip's shade; deeper soil darker
      let lt = clamp((o + 0.05) * 0.32, -0.1, 0.1) + (vnoise(Math.cos(c.a) * 140, Math.sin(c.a) * 140 + d * 3, 839) - 0.5) * 0.06;
      if (d < 0.4) lt -= 0.08 * (1 - d / 0.4);
      lt -= smoothstep(4, 9, d) * 0.05;
      shade[(i * K + k) * 3] = 0.5 + lt;
    }
  }
  // smooth normals from the whole ring grid (so sector seams match), pointing out of the clod
  const nrm = new Float32Array(N * K * 3);
  {
    const P = (i, k) => {
      const v = ((((i % N) + N) % N) * K + k) * 3;
      return [pos[v], pos[v + 1], pos[v + 2]];
    };
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < K; k++) {
        const a = P(i + 1, k), b = P(i - 1, k);
        const c = P(i, Math.max(0, k - 1)), d = P(i, Math.min(K - 1, k + 1));
        const tx = a[0] - b[0], ty = a[1] - b[1], tz = a[2] - b[2];
        const ux = c[0] - d[0], uy = c[1] - d[1], uz = c[2] - d[2];
        let nx = ty * uz - tz * uy, ny = tz * ux - tx * uz, nz = tx * uy - ty * ux;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        const col = cols[i];
        if (nx * col.nx + nz * col.nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const v = (i * K + k) * 3;
        nrm[v] = nx; nrm[v + 1] = ny; nrm[v + 2] = nz;
      }
    }
  }
  const group = new THREE.Group();
  group.name = 'terrain:edge';
  let tris = 0;
  const skipCol = (i) => cols[i].skip || cols[(i + 1) % N].skip;
  for (const m of sectorMeshes(N, K, { position: [pos, 3], normal: [nrm, 3], aSplat: [spl, 4], color: [shade, 3] }, M.wall, { name: `terrain:wall:${pc.P.id}`, skip: skipCol })) {
    group.add(m);
    tris += m.geometry.index.count / 3;
  }

  // ---- the moss lip: the carpet swells over the rim and hangs in ragged tufts ----------------------------------
  {
    const RING = 6;
    const lp = new Float32Array(N * RING * 3);
    for (let i = 0; i < N; i++) {
      const c = cols[i];
      const rough = vnoise(Math.cos(c.a) * 80, Math.sin(c.a) * 80, 841);
      const jag = hash2(i, 7, 843);
      const tuft = vnoise(Math.cos(c.a) * 160, Math.sin(c.a) * 160, 845);
      const inRift = c.rift > 0.25 || c.notch;
      const over = inRift ? 0.02 : 0.4 + rough * 0.3 + smoothstep(0.55, 0.8, tuft) * 0.12;
      const drop = inRift ? 0.1 : 0.48 + rough * 0.26 + (jag > 0.72 ? 0.2 : 0) + smoothstep(0.62, 0.8, tuft) * 0.3 - (jag < 0.12 ? 0.1 : 0);
      c.over = over;
      c.drop = drop;
      const ix = c.x - c.nx * 0.5, iz = c.z - c.nz * 0.5;
      const iy = (meshHeight ? meshHeight(ix, iz) : L.height(ix, iz)) + 0.01;
      // a rolled profile: from the moss inside, up a little over the rim, out and down, under, tucked back
      const ring = [
        [ix, iy, iz, 0],
        [c.x - c.nx * 0.15, c.y + 0.08 + rough * 0.05, c.z - c.nz * 0.15, 0],
        [c.x + c.nx * over * 0.72, c.y + 0.0, c.z + c.nz * over * 0.72, 0],
        [c.x + c.nx * over, c.y - drop * 0.42, c.z + c.nz * over, 0],
        [c.x + c.nx * over * 0.78, c.y - drop, c.z + c.nz * over * 0.78, 0],
        [c.x - c.nx * 0.18, c.y - drop + 0.08, c.z - c.nz * 0.18, 0],
      ];
      for (let r = 0; r < RING; r++) lp.set(ring[r].slice(0, 3), (i * RING + r) * 3);
    }
    const idx = [];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if (cols[i].skip || cols[j].skip) continue;
      for (let r = 0; r < RING - 1; r++) {
        const a = i * RING + r, b = j * RING + r, cc = i * RING + r + 1, d = j * RING + r + 1;
        idx.push(a, b, cc, b, d, cc);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // make the normals point out (the winding above may face either way round the ring)
    {
      const nn = g.attributes.normal;
      for (let i = 0; i < N; i++) {
        const c = cols[i];
        for (let r = 0; r < RING; r++) {
          const v = i * RING + r;
          const ox = lp[v * 3] - (c.x - c.nx * 0.6), oy = lp[v * 3 + 1] - (c.y - 0.25), oz = lp[v * 3 + 2] - (c.z - c.nz * 0.6);
          if (nn.getX(v) * ox + nn.getY(v) * oy + nn.getZ(v) * oz < 0) nn.setXYZ(v, -nn.getX(v), -nn.getY(v), -nn.getZ(v));
        }
      }
    }
    const p = g.attributes.position;
    const s1 = new Float32Array(p.count * 4), s2 = new Float32Array(p.count * 4), col = new Float32Array(p.count * 3);
    const w = {};
    for (let v = 0; v < p.count; v++) {
      const i = Math.floor(v / RING), r = v % RING;
      const c = cols[i];
      // ground weights from just inside the rim, so the lip matches the moss next to it (soil layers fold into moss)
      (weightsAt || groundWeights)(c.x - c.nx * 0.7, c.z - c.nz * 0.7, w);
      w.moss += w.trail + w.sand + w.bare;
      // the face and the underside of the roll in the olive moss: its dark tones are warm (the green moss's darks
      // read teal against the soil)
      if (r >= 3) { w.olive += w.moss + w.lime; w.moss = 0; w.lime = 0; }
      s1.set([w.moss, w.olive, w.lime, 0], v * 4);
      s2.set([0, 0, w.litter, w.rift], v * 4);
      const ny = g.attributes.normal.getY(v);
      // the lip's face and underside sit in its own shade: a dark fringe under a lit roll
      col[v * 3] = 0.5 + (r === 5 ? -0.12 : r === 4 ? 0.0 : r === 3 ? 0.05 : 0.02) + GROUND_SKY.comp * (1 - Math.max(0, ny)) * 1.2;
    }
    g.setAttribute('aSplat', new THREE.BufferAttribute(s1, 4));
    g.setAttribute('aSplat2', new THREE.BufferAttribute(s2, 4));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    const lip = new THREE.Mesh(g, M.lip);
    lip.name = `terrain:lip:${pc.P.id}`;
    lip.layers.enable(LAYER_SHADOW);
    group.add(lip);
    tris += idx.length / 3;
  }

  // ---- the root ball ---------------------------------------------------------------------------------------------
  const bottom = [];
  for (let i = 0; i < N; i++) {
    const v = (i * K + K - 1) * 3;
    bottom.push([pos[v], pos[v + 1], pos[v + 2]]);
  }
  const under = buildRootBall(bottom, cols, M, pc);
  group.add(under.mesh);
  tris += under.tris;

  /** outward offset of the wall at angle a and depth d below the rim (for anything set into or on the wall) */
  const offsetAt = (a, d) => {
    const i = ((Math.round((a / TAU) * N) % N) + N) % N;
    const c = cols[i];
    return wallOffset(c, d, c.y - c.yb);
  };
  return { group, cols, bottom, offsetAt, under, tris, pc };
}

// the root ball's rows: u (0 at the wall's bottom, 1 at the tip)
const BALL_ROWS = 22;

function buildRootBall(bottom, cols, M, pc) {
  const TIP = pc.tip, TIP_Y = pc.tipY;
  const N = bottom.length;
  const R = BALL_ROWS;
  const pos = new Float32Array(N * R * 3);
  const shade = new Float32Array(N * R * 3);
  const spl = new Float32Array(N * R * 4);
  for (let i = 0; i < N; i++) {
    const c = cols[i];
    const ca = Math.cos(c.a), sa = Math.sin(c.a);
    const [bx, by, bz] = bottom[i];
    const lobe = ridged(ca * 2.1 + 4, sa * 2.1 + 1, 3, 851);
    for (let j = 0; j < R; j++) {
      const u = j / (R - 1);
      // a rounded dome: steep under the rim, curving in to a blunt tip (a half ellipsoid, the tip pulled down)
      let s = Math.pow(Math.max(0, 1 - u * u), 0.55);
      let y = lerp(by, TIP_Y, Math.pow(u, 1.15));
      if (j > 0 && j < R - 1) {
        // clods and lobes: the soil bulges in lumps, a few deeper hanging lobes
        s *= 1 + (vnoise(ca * 9 + j * 0.9, sa * 9 - j * 0.4, 853) - 0.5) * 0.12 + (vnoise(ca * 22 + j * 1.7, sa * 22, 855) - 0.5) * 0.06;
        s = Math.min(s, 1 - u * 0.04); // never out past the wall's foot
        y -= (lobe - 0.5) * 3.2 * Math.sin(u * Math.PI);
        y += (vnoise(ca * 15 + j, sa * 15, 857) - 0.5) * 0.5;
      }
      const v = (i * R + j) * 3;
      pos[v] = TIP.x + (bx - TIP.x) * s;
      pos[v + 1] = j === 0 ? by : y;
      pos[v + 2] = TIP.z + (bz - TIP.z) * s;
      // soil bands continue a little under the wall, then the ball's own dark soil
      const w2 = j < 2 ? 0.6 : 0;
      spl.set([0, 1 - w2, w2 * 0.6, w2 * 0.4], (i * R + j) * 4);
      shade[v] = 0.5 - u * 0.06 + (vnoise(ca * 30 + j, sa * 30, 859) - 0.5) * 0.06;
    }
  }
  // normals from the grid
  const nrm = new Float32Array(N * R * 3);
  const P = (i, j) => {
    const v = ((((i % N) + N) % N) * R + clamp(j, 0, R - 1)) * 3;
    return [pos[v], pos[v + 1], pos[v + 2]];
  };
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < R; j++) {
      const a = P(i + 1, j), b = P(i - 1, j), c = P(i, j - 1), d = P(i, j + 1);
      const tx = a[0] - b[0], ty = a[1] - b[1], tz = a[2] - b[2];
      const ux = c[0] - d[0], uy = c[1] - d[1], uz = c[2] - d[2];
      let nx = ty * uz - tz * uy, ny = tz * ux - tx * uz, nz = tx * uy - ty * ux;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const v = (i * R + j) * 3;
      const ox = pos[v] - TIP.x, oz = pos[v + 2] - TIP.z;
      if (nx * ox + nz * oz + ny * -1 < 0 && j < R - 1) { nx = -nx; ny = -ny; nz = -nz; }
      if (j === R - 1) { nx = 0; ny = -1; nz = 0; }
      nrm[v] = nx; nrm[v + 1] = ny; nrm[v + 2] = nz;
    }
  }
  const mesh = new THREE.Group();
  mesh.name = 'terrain:rootball';
  let tris = 0;
  // the ball's own shadow would fall on nothing, so it stays out of the shadow pass
  for (const m of sectorMeshes(N, R, { position: [pos, 3], normal: [nrm, 3], aSplat: [spl, 4], color: [shade, 3] }, M.ball, { name: `terrain:ball:${pc.P.id}`, shadow: false, sectors: 6 })) {
    mesh.add(m);
    tris += m.geometry.index.count / 3;
  }
  return { mesh, tris, tip: TIP, tipY: TIP_Y, at: (i, j) => P(i, j), normalAt: (i, j) => { const v = (((i % N) + N) % N * R + clamp(j, 0, R - 1)) * 3; return [nrm[v], nrm[v + 1], nrm[v + 2]]; }, R, N };
}

// ---- roots, stones, burrows and the acorn in the soil ------------------------------------------------------------

/** a tapering tube along points (Catmull-Rom, few sides): roots. radius(t) for t 0..1; light(t, side) optional */
export function rootTube(points, radius, sides = 5, { furrows = 0, seed = 0 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points);
  const n = Math.max(3, Math.round(curve.getLength() / 0.22), points.length * 2);
  const P = curve.getSpacedPoints(n);
  const pos = [], col = [], idx = [];
  const up = new THREE.Vector3(0, 1, 0), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), x1 = new THREE.Vector3(1, 0, 0);
  let prevA = null;
  for (let i = 0; i <= n; i++) {
    t.copy(P[Math.min(n, i + 1)]).sub(P[Math.max(0, i - 1)]).normalize();
    if (prevA) {
      // parallel transport, so the tube never twists
      a.copy(prevA).sub(t.clone().multiplyScalar(prevA.dot(t))).normalize();
    } else a.crossVectors(t, Math.abs(t.y) > 0.9 ? x1 : up).normalize();
    prevA = a.clone();
    b.crossVectors(t, a).normalize();
    const r = radius(i / n);
    for (let k = 0; k <= sides; k++) {
      const ang = (k / sides) * TAU;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      pos.push(P[i].x + (a.x * ca + b.x * sa) * r, P[i].y + (a.y * ca + b.y * sa) * r, P[i].z + (a.z * ca + b.z * sa) * r);
      col.push(0.5 + (furrows ? Math.sin(ang * furrows + seed + i * 0.05) * 0.035 : 0), 0, 0);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < sides; k++) {
      const A = i * (sides + 1) + k, B = A + 1, C = A + sides + 1, D = C + 1;
      idx.push(A, B, C, B, D, C);
    }
  }
  // close the tip
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the ring seam (first and last vertex of each ring): one normal, so no crease line
  const nn = g.attributes.normal;
  for (let i = 0; i <= n; i++) {
    const a = i * (sides + 1), b = a + sides;
    const x = nn.getX(a) + nn.getX(b), y = nn.getY(a) + nn.getY(b), z = nn.getZ(a) + nn.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    nn.setXYZ(a, x / l, y / l, z / l);
    nn.setXYZ(b, x / l, y / l, z / l);
  }
  return g.toNonIndexed();
}

/**
 * The wall's dressing: roots threading out of the soil and back (thicker and more on the stump's side), stones bedded
 * in the loam and clay, worm burrows, the worm, the buried acorn. Returns { group, tris, anchors }.
 */
export function buildWallDressing(wall, M, shapes, rng) {
  const { cols, offsetAt } = wall;
  const N = cols.length;
  const group = new THREE.Group();
  group.name = 'terrain:wallDressing';
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const rootParts = [];
  const thin = [];
  const stoneItems = { granite: [], quartz: [], flint: [] };
  const P = (c, d, out = 0, lat = 0) => {
    const o = offsetAt(c.a, d) + out;
    const tx = -c.nz, tz = c.nx;
    return v3(c.x + c.nx * o + tx * lat, c.y - d, c.z + c.nz * o + tz * lat);
  };
  const acornCol = ((Math.round((38 / 360) * N) % N) + N) % N;
  const heart = wall.pc ? wall.pc.heart : true;
  for (let i = 0; i < N; i++) {
    const c = cols[i];
    if (c.rift > 0.2 || c.skip) continue;
    const D = c.y - c.yb;
    // roots: a root comes out of the soil, runs along or down the face, dives back in; a few hang free below
    if (rng.chance(0.07 + c.stumpK * 0.1)) {
      const big = rng.chance(0.28 + c.stumpK * 0.4);
      const r0 = big ? rng.float(0.16, 0.34) : rng.float(0.06, 0.13);
      const d0 = rng.float(0.35, big ? 3.2 : 4.5);
      const len = big ? rng.float(2.5, 6) : rng.float(1.2, 3.2);
      const steps = Math.max(4, Math.round(len / 0.45));
      const dirLat = rng.float(-1, 1);
      const dirDown = rng.float(0.15, 0.85);
      const pts = [];
      let d = d0, lat = 0;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        // in at both ends, proud in the middle (by about its own radius plus a bulge)
        const out = -r0 * 1.1 + Math.sin(t * Math.PI) * (r0 * 2.1 + rng.float(0.02, 0.12));
        pts.push(P(c, Math.min(d, D - 0.4), out, lat));
        d += (len / steps) * dirDown + rng.float(-0.05, 0.1);
        lat += (len / steps) * dirLat * 0.8 + rng.float(-0.1, 0.1);
      }
      (big ? rootParts : thin).push(rootTube(pts, (t) => r0 * (1 - t * 0.35), big ? 6 : 5, { furrows: big ? 5 : 0, seed: i }));
      // a rootlet hangs from the middle of a few
      if (rng.chance(big ? 0.6 : 0.3)) {
        const p0 = pts[Math.floor(pts.length / 2)].clone();
        const hang = rng.float(0.5, 1.6);
        const q = [p0, p0.clone().add(v3(c.nx * 0.1, -hang * 0.4, c.nz * 0.1)), p0.clone().add(v3(c.nx * 0.18 + rng.float(-0.1, 0.1), -hang, c.nz * 0.18 + rng.float(-0.1, 0.1)))];
        thin.push(rootTube(q, (t) => r0 * 0.35 * (1 - t * 0.8) + 0.008, 3));
      }
    }
    // stones bedded in the soil: few in the humus, more in the loam and clay (none by the buried acorn)
    if (rng.chance(0.15) && Math.abs(i - acornCol) > 6) {
      const B = c.bands;
      const d = rng.chance(0.7) ? rng.float(B.top, B.clay + 0.6) : rng.float(B.hum + 0.2, D - 1.2);
      const r = rng.float(0.14, 0.5) * (d > B.loam ? 1.3 : 1) * (rng.chance(0.08) ? 1.8 : 1);
      const o = offsetAt(c.a, d);
      const kind = rng.float() < 0.6 ? 'granite' : rng.float() < 0.6 ? 'flint' : 'quartz';
      stoneItems[kind].push({ shape: rng.int(0, shapes.length - 1), x: c.x + c.nx * (o - r * 0.25), y: c.y - d, z: c.z + c.nz * (o - r * 0.25), ry: rng.float(0, TAU), rx: rng.float(-0.5, 0.5), s: [r, r * rng.float(0.55, 0.85), r * rng.float(0.8, 1.1)], light: rng.float(-0.06, 0.04), blend: rng.chance(0.3) ? 0.6 : 0 });
    }
  }
  let tris = 0;
  if (rootParts.length) {
    const m = new THREE.Mesh(merge(rootParts, true), M.wallRoot);
    m.name = 'terrain:wallRoots';
    m.layers.enable(LAYER_SHADOW);
    group.add(m);
    tris += m.geometry.attributes.position.count / 3;
  }
  if (thin.length) {
    const m = new THREE.Mesh(merge(thin, true), M.rootlet);
    m.name = 'terrain:wallRootlets';
    group.add(m);
    tris += m.geometry.attributes.position.count / 3;
  }
  for (const kind of Object.keys(stoneItems)) {
    for (let s = 0; s < shapes.length; s++) {
      const items = stoneItems[kind].filter((it) => it.shape === s);
      if (!items.length) continue;
      group.add(instances(shapes[s], M[kind], items, { name: `terrain:wallStone:${kind}${s}` }));
      tris += (shapes[s].index ? shapes[s].index.count : shapes[s].attributes.position.count) / 3 * items.length;
    }
  }

  // ---- worm burrows (a dark mouth set into the face), the worm's tail in the big one, the buried acorn ----------
  const anchors = {};
  const atA = (deg) => cols[((Math.round((deg / 360) * N) % N) + N) % N];
  const burrowParts = [];
  const crumbs = [];
  const burrows = heart ? [{ a: 63, d: 2.4, r: 0.46, worm: true }, { a: 128, d: 3.1, r: 0.22 }, { a: 22, d: 1.9, r: 0.2 }, { a: 205, d: 2.7, r: 0.26 }, { a: 312, d: 2.2, r: 0.22 }] : [];
  for (const b of burrows) {
    const c = atA(b.a);
    const o = offsetAt(c.a, b.d);
    const ry = Math.atan2(c.nx, c.nz);
    // a short dark tunnel into the soil: a tapered tube from the face inward, plus a crumbly rim
    const cx = c.x + c.nx * o, cy = c.y - b.d, cz = c.z + c.nz * o;
    const pts = [v3(cx + c.nx * 0.08, cy, cz + c.nz * 0.08), v3(cx - c.nx * 0.5, cy - 0.04, cz - c.nz * 0.5), v3(cx - c.nx * 1.1, cy - 0.15, cz - c.nz * 1.1)];
    const tube = rootTube(pts, (t) => b.r * (1 - t * 0.3), 8);
    // flip its faces so the inside shows (a tunnel), dark
    const p = tube.attributes.position;
    for (let v = 0; v < p.count; v += 3) {
      const x1 = p.getX(v + 1), y1 = p.getY(v + 1), z1 = p.getZ(v + 1);
      p.setXYZ(v + 1, p.getX(v + 2), p.getY(v + 2), p.getZ(v + 2));
      p.setXYZ(v + 2, x1, y1, z1);
    }
    tube.computeVertexNormals();
    burrowParts.push(tube);
    // the mouth: a dark disc just proud of the face (the wall is solid behind it)
    burrowParts.push(new THREE.CircleGeometry(b.r, 12).rotateY(ry).translate(cx + c.nx * 0.05, cy, cz + c.nz * 0.05));
    // a crumbly rim of soil round the mouth, heaped more under it (the worm's castings)
    for (let k = 0; k < 9; k++) {
      const ang = (k / 9) * TAU + rng.float(-0.2, 0.2);
      const tx = -c.nz, tz = c.nx;
      const rr = b.r * 1.12;
      const low = Math.sin(ang) < -0.3 ? 1.35 : 1;
      crumbs.push(blob(b.r * rng.float(0.26, 0.38) * low, { detail: 0, lump: 0.3, seed: k + b.a }).translate(cx + tx * Math.cos(ang) * rr + c.nx * 0.06, cy + Math.sin(ang) * rr, cz + tz * Math.cos(ang) * rr + c.nz * 0.06));
    }
    if (b.worm) anchors.burrow = { x: cx, y: cy, z: cz, nx: c.nx, nz: c.nz, r: b.r, ry };
  }
  if (burrowParts.length) {
    const bm = new THREE.Mesh(merge(burrowParts, true), M.burrow);
    bm.name = 'terrain:burrows';
    group.add(bm);
    const cm = new THREE.Mesh(merge(crumbs, true), M.crumb);
    cm.name = 'terrain:burrowCrumbs';
    cm.layers.enable(LAYER_SHADOW);
    group.add(cm);
    tris += (bm.geometry.attributes.position.count + cm.geometry.attributes.position.count) / 3;
  }
  // the worm: its pink tail end poking out of the big burrow, in rings, curled down a little (it wiggles, below)
  let worm = null;
  if (anchors.burrow) {
    const b = anchors.burrow;
    const pts = [];
    // out of the hole, over the lip of castings, down and a little back up at the tip (a curious end)
    const prof = [[-0.5, 0], [0, 0.02], [0.4, 0.06], [0.75, -0.05], [0.95, -0.32], [1.05, -0.58], [1.22, -0.68], [1.36, -0.6]];
    const tx = -b.nz, tz = b.nx;
    prof.forEach(([out, dy], k) => {
      const side = Math.sin(k * 0.9) * 0.12;
      pts.push(v3(b.x + b.nx * out + tx * side, b.y + dy, b.z + b.nz * out + tz * side));
    });
    const g = rootTube(pts, (t) => 0.2 * (1 - Math.pow(t, 3) * 0.5) * (1 + Math.sin(t * 52) * 0.07), 8);
    // rings: alternate light bands
    const p = g.attributes.position;
    const cc = new Float32Array(p.count * 3);
    for (let v = 0; v < p.count; v++) {
      const along = (p.getX(v) - (b.x - b.nx * 0.5)) * b.nx + (p.getZ(v) - (b.z - b.nz * 0.5)) * b.nz - (p.getY(v) - b.y) * 0.8;
      // fine rings, and the saddle (the clitellum) a band of paler pink
      cc[v * 3] = 0.5 + (Math.sin(along * 40) > 0.5 ? 0.05 : -0.02) + (along > 0.8 && along < 1.0 ? 0.1 : 0);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    worm = new THREE.Mesh(g, M.worm);
    worm.name = 'terrain:worm';
    worm.layers.enable(LAYER_SHADOW);
    group.add(worm);
    tris += p.count / 3;
  }
  // the buried acorn: lying on its side in the loam on the south-east face, half out of the soil, its cup on
  if (heart) {
    const c = atA(38);
    const d = c.bands.top + 0.55;
    const o = offsetAt(c.a, d);
    const ax = c.x + c.nx * (o + 0.12), ay = c.y - d, az = c.z + c.nz * (o + 0.12);
    const ry = Math.atan2(c.nx, c.nz) + Math.PI / 2 + 0.35;
    const nut = new THREE.SphereGeometry(0.2, 12, 9);
    {
      // an acorn: long, pointed at the tip
      const p = nut.attributes.position;
      for (let v = 0; v < p.count; v++) {
        const y = p.getY(v) / 0.2;
        const k = y > 0 ? 1 - Math.pow(y, 2.5) * 0.35 : 1;
        p.setXYZ(v, p.getX(v) * k, (y > 0 ? y * 0.34 : y * 0.2) + 0.02, p.getZ(v) * k);
      }
      nut.computeVertexNormals();
    }
    const cup = new THREE.SphereGeometry(0.225, 12, 6, 0, TAU, Math.PI * 0.45, Math.PI * 0.55).translate(0, 0.02, 0);
    const stalk = new THREE.CylinderGeometry(0.025, 0.035, 0.12, 5).translate(0, -0.22, 0);
    // lying along the face, its point down to the right a little, its cupped end to the left: the nut's axis (local
    // +y, the point) along the wall's tangent tilted 22 degrees down, local +x out of the wall
    void ry;
    const tx = -c.nz, tz = c.nx;
    const Y = new THREE.Vector3(tx * Math.cos(0.38), -Math.sin(0.38), tz * Math.cos(0.38)).normalize();
    const X = new THREE.Vector3(c.nx, 0, c.nz);
    const Z = new THREE.Vector3().crossVectors(X, Y).normalize();
    X.crossVectors(Y, Z).normalize();
    const m = new THREE.Matrix4().makeBasis(X, Y, Z).scale(new THREE.Vector3(1.5, 1.5, 1.5)).setPosition(ax, ay, az);
    const nutM = new THREE.Mesh(nut.applyMatrix4(m), M.acorn);
    const cupM = new THREE.Mesh(merge([cup.toNonIndexed(), stalk.toNonIndexed()]).applyMatrix4(m), M.acornCup);
    for (const mm of [nutM, cupM]) {
      mm.layers.enable(LAYER_SHADOW);
      group.add(mm);
    }
    anchors.acorn = { x: ax, y: ay, z: az };
    tris += 200;
  }
  return { group, tris, anchors, worm };
}

// ---- roots on the root ball and dangling under it ----------------------------------------------------------------

/** a dangling root hanging from y 0 down to about -len: a wandering S curve, a few side rootlets, tapering to a hair */
function danglingGeo(seed, len) {
  const rng = new Rng(seed);
  const parts = [];
  const pts = [];
  const n = 12;
  const a1 = rng.float(0, TAU), a2 = rng.float(0, TAU);
  const amp = 0.35 + len * 0.03;
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    // it leaves the soil sideways a little, then hangs, swinging in a slow S
    const sw = Math.sin(t * 4.2 + a1) * amp * t, sw2 = Math.cos(t * 3.1 + a2) * amp * 0.8 * t;
    pts.push(new THREE.Vector3(sw + Math.cos(a1) * 0.4 * Math.min(1, t * 6), 0.25 - t * len, sw2 + Math.sin(a1) * 0.4 * Math.min(1, t * 6)));
  }
  parts.push(rootTube(pts, (t) => 0.15 * Math.pow(1 - t, 0.9) + 0.022, 5));
  const nr = 2 + Math.floor(len / 6);
  for (let s = 0; s < nr; s++) {
    const t0 = rng.float(0.12, 0.75);
    const p0 = pts[Math.round(t0 * n)].clone();
    const l = rng.float(0.8, 2.6);
    const dx = rng.float(-1, 1), dz = rng.float(-1, 1);
    const q = [p0, p0.clone().add(new THREE.Vector3(dx * 0.45, -l * 0.3, dz * 0.45)), p0.clone().add(new THREE.Vector3(dx * 0.7, -l * 0.7, dz * 0.7)), p0.clone().add(new THREE.Vector3(dx * 0.75, -l, dz * 0.75))];
    parts.push(rootTube(q, (t) => 0.05 * (1 - t) + 0.014, 3));
  }
  return merge(parts, true);
}

/**
 * Roots wrapping the root ball (strands from under the wall running down its sides towards the tip, half sunk in
 * the soil) and long roots dangling from its lower half into the cloud sea (instanced, swaying with the wind: their
 * material's sway grows with depth under each one's hanging point). Returns { group, tris }.
 */
export function buildBallRoots(wall, M, rng, { strandsN = 44, dangleN = 96, tipN = 5 } = {}) {
  const under = wall.under;
  const TIP = under.tip, TIP_Y = under.tipY;
  const { N, R } = under;
  const group = new THREE.Group();
  group.name = 'terrain:ballRoots';
  const strands = [];
  for (let s = 0; s < strandsN; s++) {
    let i = rng.int(0, N - 1);
    const pts = [];
    const j0 = rng.int(0, 3), j1 = Math.min(R - 2, j0 + rng.int(6, 14));
    const drift = rng.float(-0.9, 0.9);
    for (let j = j0; j <= j1; j++) {
      const p = under.at(Math.round(i), j);
      const n = under.normalAt(Math.round(i), j);
      pts.push(new THREE.Vector3(p[0] + n[0] * 0.02, p[1] + n[1] * 0.02, p[2] + n[2] * 0.02));
      i += drift;
    }
    if (pts.length < 3) continue;
    const r0 = rng.float(0.08, 0.22);
    strands.push(rootTube(pts, (t) => r0 * (1 - t * 0.7) + 0.03, 7, { furrows: 4, seed: s }));
  }
  let tris = 0;
  {
    const m = new THREE.Mesh(merge(strands, true), M.wallRoot);
    m.name = 'terrain:ballStrands';
    group.add(m);
    tris += m.geometry.attributes.position.count / 3;
  }
  // dangling roots: four lengths, instanced at points on the lower half of the ball
  const geos = [6, 10, 14, 19].map((len, k) => danglingGeo(31 + k * 7, len));
  const items = [[], [], [], []];
  for (let n = 0; n < dangleN; n++) {
    const j = rng.int(Math.round(R * 0.3), R - 2);
    const i = rng.int(0, N - 1);
    const p = under.at(i, j);
    const k = j > R * 0.75 ? rng.int(2, 3) : rng.int(0, 2);
    items[k].push({ x: p[0], y: p[1] + 0.2, z: p[2], ry: rng.float(0, TAU), s: rng.float(0.75, 1.3) });
  }
  // and a few long ones from the very tip
  for (let n = 0; n < tipN; n++) items[3].push({ x: TIP.x + rng.float(-1.5, 1.5), y: TIP_Y + 1.2, z: TIP.z + rng.float(-1.5, 1.5), ry: rng.float(0, TAU), s: rng.float(1.0, 1.4) });
  items.forEach((list, k) => {
    if (!list.length) return;
    const m = instances(geos[k], M.dangle, list, { name: `terrain:dangle${k}`, castShadow: false });
    group.add(m);
    tris += (geos[k].attributes.position.count / 3) * list.length;
  });
  return { group, tris };
}

/**
 * (the gloom, Nov 30) roots hanging from a cliff's face: each leaves the soil a little under the moss lip, runs down
 * the face a hand's width proud of it (following its ledges and hollows) and hangs free for its last stretch, a rootlet
 * or two off it. Only on the columns `test(c)` keeps (the heart's cliff over Glowcap Hollow), never at a notch (the
 * stair). Returns { group, tris }.
 */
export function buildCliffRoots(wall, M, rng, test, { chance = 0.13 } = {}) {
  const { cols, offsetAt } = wall;
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const thick = [];
  const thin = [];
  const P = (c, d, out, lat) => {
    const o = offsetAt(c.a, d) + out;
    return v3(c.x + c.nx * o - c.nz * lat, c.y - d, c.z + c.nz * o + c.nx * lat);
  };
  for (const c of cols) {
    if (c.skip || c.notch || c.rift > 0.2 || !test(c)) continue;
    const D = c.y - c.yb;
    if (D < 5 || !rng.chance(chance)) continue;
    const r0 = rng.float(0.1, 0.2);
    const d0 = rng.float(0.5, 2.2);
    const len = Math.min(D - d0 - 1.2, rng.float(2.8, 6.5));
    const n = Math.max(5, Math.round(len / 0.4));
    const lean = rng.float(-0.25, 0.25);
    const pts = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      // out of the soil, then a hand's width proud of the face, swinging out a little as it hangs free at the end
      const out = -r0 + Math.min(1, t * 5) * (r0 * 2.2 + 0.12) + t * t * 0.35;
      pts.push(P(c, d0 + t * len, out, lean * t * len + Math.sin(t * 5 + c.a * 40) * 0.12));
    }
    thick.push(rootTube(pts, (t) => r0 * (1 - t * 0.75) + 0.016, 5, { furrows: 3, seed: Math.round(c.a * 1000) }));
    const nr = rng.int(1, 2);
    for (let s = 0; s < nr; s++) {
      const p0 = pts[rng.int(Math.round(n * 0.3), Math.round(n * 0.75))].clone();
      const l = rng.float(0.7, 1.8);
      const sx = rng.float(-0.25, 0.25);
      thin.push(rootTube([p0, p0.clone().add(v3(c.nx * 0.12 - c.nz * sx * 0.5, -l * 0.45, c.nz * 0.12 + c.nx * sx * 0.5)), p0.clone().add(v3(c.nx * 0.22 - c.nz * sx, -l, c.nz * 0.22 + c.nx * sx))], (t) => r0 * 0.3 * (1 - t * 0.8) + 0.008, 3));
    }
  }
  const group = new THREE.Group();
  group.name = 'terrain:cliffRoots';
  let tris = 0;
  if (thick.length) {
    const m = new THREE.Mesh(merge(thick, true), M.wallRoot);
    m.name = 'terrain:cliffRoots:thick';
    m.layers.enable(LAYER_SHADOW);
    group.add(m);
    tris += m.geometry.attributes.position.count / 3;
  }
  if (thin.length) {
    const m = new THREE.Mesh(merge(thin, true), M.rootlet);
    m.name = 'terrain:cliffRoots:thin';
    group.add(m);
    tris += m.geometry.attributes.position.count / 3;
  }
  group.userData.count = thick.length;
  return { group, tris };
}
