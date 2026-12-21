import * as THREE from 'three';
import { LAYER_SHADOW } from '../../engine/core.js';
import { merge } from '../../engine/geo.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng, vnoise, smoothstep, clamp, lerp } from '../../engine/noise.js';
import * as L from './layout.js';
import { rootTube } from './terrain-edge.js';

// The stump's big surface roots (the plan's ROOTS: seven roots and two forks fanning out over the moss from the
// trunk's foot, the root ramp itself is the buildings module's) and the roots threading the rift's walls.
//
// A surface root leaves the bark as a tall buttress (an upright oval), runs out over the moss and dives into it at
// its tip. Bark in deep furrows along the root, moss on its back in patches (more towards the tip, where it lies in
// the moss). Its back is a walking surface (L.rootTopAt, registered by terrain.js); where it stands taller than a
// step it is a row of colliders with `top`, so a hero on top walks along it and a walker on the moss goes round.

const TAU = Math.PI * 2;

/** merge non-indexed geometries keeping every attribute (geo.js's merge keeps only position, normal, uv, colour) */
export function mergeKeep(list) {
  return mergeGeometries(list.filter((g) => g.attributes.position.count > 0), false);
}

/** a root along [[x, z, y, r], ...]: rings of `sides` vertices, the cross-section `fat(s)` times taller than wide */
function surfaceRootGeo(R, rng) {
  const pts = R.pts.map(([x, z, y]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(pts);
  const len = curve.getLength();
  const n = Math.max(8, Math.round(len / 0.2));
  const sides = 16;
  const P = curve.getSpacedPoints(n);
  const radAt = (t) => {
    const f = t * (R.pts.length - 1);
    const i = Math.min(R.pts.length - 2, Math.floor(f));
    return lerp(R.pts[i][3], R.pts[i + 1][3], f - i);
  };
  const pos = [], col = [], idx = [];
  const t3 = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const seed = rng.float(0, 100);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    t3.copy(P[Math.min(n, i + 1)]).sub(P[Math.max(0, i - 1)]).normalize();
    side.crossVectors(t3, up).normalize();
    const vup = new THREE.Vector3().crossVectors(side, t3).normalize();
    const s = t * len;
    const fat = lerp(R.fat, 1, smoothstep(0, 3, s));
    const r = radAt(t);
    // the buttress flares where it meets the trunk
    const flare = 1 + 0.35 * (1 - smoothstep(0, 1.2, s));
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      // bark ridges: the radius ripples a little round the root, the ripple running along it
      // (noise round the root through cos and sin, so the ring closes without a step)
      const rip = 1 + Math.sin(a * 6 + seed + s * 0.35) * 0.05 + (vnoise(ca * 0.9 + seed, sa * 0.9 + s * 0.8, 961) - 0.5) * 0.08;
      const rx = r * rip * flare, ry = r * rip * fat;
      pos.push(P[i].x + side.x * ca * rx + vup.x * sa * ry, P[i].y + side.y * ca * rx + vup.y * sa * ry, P[i].z + side.z * ca * rx + vup.z * sa * ry);
      // furrows (dark between the ridges), moss on the back in patches, more along the outer half
      const furrow = Math.sin(a * 6 + seed + s * 0.35) + (vnoise(ca * 1.4 + seed, sa * 1.4 + s * 2.2, 965) - 0.5) * 0.8;
      const mossN = vnoise(s * 0.9 + seed, a * 1.3, 963);
      const moss = smoothstep(0.35, 0.8, sa) * smoothstep(0.45 - t * 0.3, 0.6 - t * 0.3, mossN) * smoothstep(0.4, 1.6, s);
      void moss;
      col.push(0.5 + furrow * 0.07 - (furrow < -0.5 ? 0.09 : 0) + sa * 0.03, 0, 0);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) {
    const A = i * (sides + 1) + k, B = A + 1, C = A + sides + 1, D = C + 1;
    idx.push(A, C, B, B, C, D);
  }
  // caps at both ends (the bark end is inside the trunk; closed, so no edge of the open tube ever shows)
  for (const [ring, flip] of [[0, false], [n, true]]) {
    const c0 = pos.length / 3;
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < sides; k++) {
      const v = (ring * (sides + 1) + k) * 3;
      cx += pos[v] / sides; cy += pos[v + 1] / sides; cz += pos[v + 2] / sides;
    }
    pos.push(cx, cy, cz);
    col.push(0.42, 0, 0);
    for (let k = 0; k < sides; k++) {
      const a = ring * (sides + 1) + k, b = a + 1;
      if (flip) idx.push(c0, a, b);
      else idx.push(c0, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  seamNormals(g, n + 1, sides + 1);
  return g.toNonIndexed();
}

/** a tube's ring seam (its first and last vertex of each ring share a place): average their normals, so no crease */
export function seamNormals(g, rings, per) {
  const nn = g.attributes.normal;
  for (let i = 0; i < rings; i++) {
    const a = i * per, b = a + per - 1;
    const x = nn.getX(a) + nn.getX(b), y = nn.getY(a) + nn.getY(b), z = nn.getZ(a) + nn.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    nn.setXYZ(a, x / l, y / l, z / l);
    nn.setXYZ(b, x / l, y / l, z / l);
  }
}

/**
 * Moss on a root's back: a thin shell over its top in patches (wide where the moss is thick, narrowing to nothing
 * between), in the ground's own moss with its cushion cells. More of it towards the tip, where the root lies in the
 * moss; none on the first metre off the bark.
 */
function mossStripGeo(R, seed) {
  const pts = R.pts.map(([x, z, y]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(pts);
  const len = curve.getLength();
  const n = Math.max(8, Math.round(len / 0.2));
  const P = curve.getSpacedPoints(n);
  const radAt = (t) => {
    const f = t * (R.pts.length - 1);
    const i = Math.min(R.pts.length - 2, Math.floor(f));
    return lerp(R.pts[i][3], R.pts[i + 1][3], f - i);
  };
  const W = 6; // vertices across the strip
  const pos = [], idx = [];
  const halves = [];
  const t3 = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = t * len;
    t3.copy(P[Math.min(n, i + 1)]).sub(P[Math.max(0, i - 1)]).normalize();
    side.crossVectors(t3, up).normalize();
    const vup = new THREE.Vector3().crossVectors(side, t3).normalize();
    const fat = lerp(R.fat, 1, smoothstep(0, 3, s));
    const r = radAt(t) * 1.05 + 0.03;
    const cover = smoothstep(0.5 - t * 0.2, 0.64 - t * 0.2, vnoise(s * 0.55 + seed, seed * 0.3, 971)) * smoothstep(1.2, 2.2, s);
    const half = cover * (0.55 + 0.3 * vnoise(s * 1.7 + seed, 7.7, 979)); // radians either side of the top
    halves.push(half);
    const tilt = (vnoise(s * 0.5 + seed, 3.3, 973) - 0.5) * 0.5;
    for (let k = 0; k < W; k++) {
      const a = Math.PI / 2 + tilt + (k / (W - 1) - 0.5) * 2 * half;
      const lump = 1 + (vnoise(s * 3.1 + k, seed, 975) - 0.5) * 0.12;
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(P[i].x + side.x * ca * r * lump + vup.x * sa * r * fat * lump, P[i].y + side.y * ca * r * lump + vup.y * sa * r * fat * lump, P[i].z + side.z * ca * r * lump + vup.z * sa * r * fat * lump);
    }
  }
  // only where the patch is wide enough on both rings (a thin sliver of moss read as a dark line along the root)
  for (let i = 0; i < n; i++) {
    if (halves[i] < 0.22 || halves[i + 1] < 0.22) continue;
    for (let k = 0; k < W - 1; k++) {
      const A = i * W + k, B = A + 1, C = A + W, D = C + 1;
      idx.push(A, C, B, B, C, D);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const ng = g.toNonIndexed();
  const c = ng.attributes.position.count;
  const s1 = new Float32Array(c * 4), s2 = new Float32Array(c * 4), col = new Float32Array(c * 3);
  for (let v = 0; v < c; v++) {
    // the lime star moss on the roots' backs (in the sun on the bark it reads brighter than the carpet), some olive
    const ol = vnoise(ng.attributes.position.getX(v) * 0.6, ng.attributes.position.getZ(v) * 0.6, 977) > 0.62 ? 1 : 0;
    s1.set([0, ol, 1 - ol, 0], v * 4);
    col[v * 3] = 0.5 + (ng.attributes.normal.getY(v) - 0.7) * 0.05;
  }
  ng.setAttribute('aSplat', new THREE.BufferAttribute(s1, 4));
  ng.setAttribute('aSplat2', new THREE.BufferAttribute(s2, 4));
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return ng;
}

/**
 * The stump's surface roots. Returns { mesh, colliders, tris }.
 */
export function buildStumpRoots(M, { seed = 61 } = {}) {
  const rng = new Rng(seed);
  const parts = L.ROOTS.map((R) => surfaceRootGeo(R, rng));
  const mesh = new THREE.Group();
  mesh.name = 'terrain:stumpRoots';
  const bark = new THREE.Mesh(merge(parts, true), M.bark);
  bark.name = 'terrain:stumpRoots:bark';
  bark.layers.enable(LAYER_SHADOW);
  mesh.add(bark);
  // the moss on their backs (merged by hand: the moss material needs its splat attributes kept)
  const strips = L.ROOTS.map((R, i) => mossStripGeo(R, 13 + i * 7));
  const mg = mergeKeep(strips);
  const moss = new THREE.Mesh(mg, M.mossy);
  moss.name = 'terrain:stumpRoots:moss';
  moss.layers.enable(LAYER_SHADOW);
  mesh.add(moss);
  // colliders where a root's back stands taller than a step over the moss
  const colliders = [];
  for (const R of L.ROOTS) {
    let s = 0;
    for (let i = 0; i < R.pts.length; i++) {
      const [x, z, y, r] = R.pts[i];
      if (i > 0) s += Math.hypot(x - R.pts[i - 1][0], z - R.pts[i - 1][1]);
      const fat = lerp(R.fat, 1, smoothstep(0, 3, s));
      const top = y + r * fat;
      if (top - L.height(x, z) < 0.45) continue;
      if (Math.hypot(x - L.STUMP.x, z - L.STUMP.z) < L.STUMP.r - 0.2) continue; // inside the trunk's own collider
      colliders.push({ x, z, r: r * 0.82, top, kind: 'root' });
    }
  }
  return { mesh, colliders, tris: (bark.geometry.attributes.position.count + mg.attributes.position.count) / 3 };
}

/**
 * Roots in the rift: thick ones running along both walls, half in the soil, and three crossing the gap below the
 * twig bridge (not walkable), with rootlets hanging from them. Returns { group, tris }.
 */
export function buildRiftRoots(M, { seed = 83 } = {}) {
  const rng = new Rng(seed);
  const parts = [];
  const thin = [];
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const line = L.RIFT.pts;
  const len = L.RIFT.len;
  const along = (s) => {
    let acc = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const l = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
      if (acc + l >= s || i === line.length - 2) {
        const t = clamp((s - acc) / l);
        const dx = (line[i + 1][0] - line[i][0]) / l, dz = (line[i + 1][1] - line[i][1]) / l;
        return { x: lerp(line[i][0], line[i + 1][0], t), z: lerp(line[i][1], line[i + 1][1], t), dx, dz };
      }
      acc += l;
    }
    return { x: line[0][0], z: line[0][1], dx: 0, dz: 1 };
  };
  const half = (s) => L.RIFT.hw * (1 - smoothstep(len * 0.72, len, s));
  // the wall's surface on side sd at line position s and depth fraction f (0 the lip, 1 the floor)
  const wallPt = (s, sd, f) => {
    const p = along(s);
    const w = half(s);
    const d = lerp(w + 0.3, w * 0.6, f);
    const x = p.x - p.dz * d * sd, z = p.z + p.dx * d * sd;
    return v3(x, L.height(x, z), z);
  };
  const s0 = 0;
  // along the walls
  for (let k = 0; k < 14; k++) {
    const sd = k % 2 ? 1 : -1;
    const sa = rng.float(s0 + 5, len * 0.8);
    const run = rng.float(2.5, 6);
    const f0 = rng.float(0.15, 0.7);
    const r0 = rng.float(0.08, 0.24);
    const pts = [];
    const steps = Math.max(4, Math.round(run / 0.5));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const f = clamp(f0 + Math.sin(t * Math.PI * rng.float(0.8, 1.6)) * 0.12 + (t - 0.5) * rng.float(-0.2, 0.2), 0.08, 0.92);
      const p = wallPt(sa + t * run, sd, f);
      // in at both ends, proud in the middle
      const p0 = along(sa + t * run);
      const out = -r0 * 0.6 + Math.sin(t * Math.PI) * r0 * 1.3;
      p.x += p0.dz * sd * out;
      p.z -= p0.dx * sd * out;
      pts.push(p);
    }
    parts.push(rootTube(pts, (t) => r0 * (1 - t * 0.3), 5, { furrows: 4, seed: k }));
    if (rng.chance(0.6)) {
      const p0 = pts[Math.floor(pts.length / 2)].clone();
      const l = rng.float(0.6, 1.6);
      thin.push(rootTube([p0, p0.clone().add(v3(rng.float(-0.1, 0.1), -l * 0.5, rng.float(-0.1, 0.1))), p0.clone().add(v3(rng.float(-0.2, 0.2), -l, rng.float(-0.2, 0.2)))], (t) => r0 * 0.3 * (1 - t * 0.8) + 0.01, 3));
    }
  }
  // across the gap, away from the bridge (the bridge crosses at about s 21)
  for (const [s, f0, f1, r0] of [[12.5, 0.35, 0.5, 0.2], [17.0, 0.55, 0.42, 0.15], [27.0, 0.3, 0.62, 0.17]]) {
    const a = wallPt(s, -1, f0), b = wallPt(s + rng.float(-0.8, 0.8), 1, f1);
    const m = a.clone().lerp(b, 0.5);
    m.y -= 0.35 + rng.float(0, 0.3);
    const ea = a.clone().lerp(m, -0.25), eb = b.clone().lerp(m, -0.25); // the ends go into the walls
    ea.y -= 0.1;
    eb.y -= 0.1;
    parts.push(rootTube([ea, a, m, b, eb], (t) => r0 * (1 - Math.abs(t - 0.5) * 0.4), 6, { furrows: 4, seed: s }));
    for (let h = 0; h < 2; h++) {
      const p0 = a.clone().lerp(b, rng.float(0.3, 0.7));
      p0.y -= 0.2;
      const l = rng.float(0.8, 2.0);
      thin.push(rootTube([p0, p0.clone().add(v3(0.05, -l * 0.5, 0.05)), p0.clone().add(v3(rng.float(-0.15, 0.15), -l, rng.float(-0.15, 0.15)))], (t) => 0.05 * (1 - t * 0.8) + 0.01, 3));
    }
  }
  const group = new THREE.Group();
  group.name = 'terrain:riftRoots';
  const m = new THREE.Mesh(merge(parts, true), M.root);
  m.name = 'terrain:riftRoots:thick';
  m.layers.enable(LAYER_SHADOW);
  group.add(m);
  const mt = new THREE.Mesh(merge(thin, true), M.rootlet);
  mt.name = 'terrain:riftRoots:thin';
  group.add(mt);
  return { group, tris: (m.geometry.attributes.position.count + mt.geometry.attributes.position.count) / 3 };
}
