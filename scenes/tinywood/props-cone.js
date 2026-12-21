import * as THREE from 'three';
import { blob, vary, flat } from '../../engine/geo.js';
import { Rng, vnoise, smoothstep, lerp, clamp } from '../../engine/noise.js';
import { PBuilder } from './props-mat.js';
import { shade, lathe } from './props-shapes.js';

// The giant pine cone (DESIGN sections 3 and 6, `L.SITES.pinecone`): about 7 m long, lying on its side across the
// knoll's top. Woody scales in the cone's two spiral families (the golden angle), open, each a tapering plate with a
// weathered grey-buff tip (the apophysis, a diamond with a keel and a dark prickle in its middle), dark gaps down to
// the core between them, a short stalk at the base, a few amber resin beads that catch the sun. One scale-top on the
// ridge is flattened into the perch the pinecone dandelion clock stands on: its top is exactly the clock's y in
// L.DANDELIONS (flora plants the clock there).
//
// Its axis turns 0.45 rad from the plan's ry (0.1 instead of 0.55), so the default camera sees it three-quarters on,
// not end-on; the footprint stays on the knoll's top, round the same centre.
//
// API: { top: { x, y, z } (the perch, the clock's base), ridge(t) -> { x, y, z } along its top, axis: { a, b },
//   meshes, colliders }

const TAU = Math.PI * 2;
const GOLD = Math.PI * (3 - Math.sqrt(5));

export function buildPinecone(ctx, M, kit) {
  const { scene, world, layout: L } = ctx;
  const S = L.SITES.pinecone;
  const D = L.DANDELIONS.find((d) => d.id === 'pinecone');
  const rng = new Rng(5331);
  const ry = 0.1;
  const len = S.len ?? 7;
  const ax = [Math.sin(ry), Math.cos(ry)]; // the apex end's direction (south, towards the camera)
  const side = [Math.cos(ry), -Math.sin(ry)]; // local +x
  // the profile: u 0 at the base (north), 1 at the apex; widest a third of the way
  const prof = (u) => (u <= 0.36 ? 0.56 + 0.44 * Math.sin((u / 0.36) * (Math.PI / 2)) : 1 - 0.84 * Math.pow((u - 0.36) / 0.64, 1.55));
  const xzAt = (u, lat = 0) => {
    const z = (u - 0.5) * len;
    return [S.x + ax[0] * z + side[0] * lat, S.z + ax[1] * z + side[1] * lat];
  };
  // the clock in the cone's frame
  const cdx = D.x - S.x, cdz = D.z - S.z;
  const cu = 0.5 + (cdx * ax[0] + cdz * ax[1]) / len;
  const clat = cdx * side[0] + cdz * side[1];
  const PERCH = 0.12; // the flattened scale-top's thickness over the scales round it

  // fit: the axis rests on the scales underneath (the lowest scales sink 10% into the moss) and the ridge at the
  // clock meets the clock's y: solve for the size (Rmax) and the axis line (y0 at the base, y1 at the apex)
  let Rmax = S.r ?? 2.5, y0 = 0, y1 = 0;
  for (let it = 0; it < 8; it++) {
    let m0 = -1e9, m1 = -1e9;
    for (let u = 0.02; u <= 0.98; u += 0.04) {
      const r = prof(u) * Rmax;
      let g = -1e9;
      for (const l of [-0.5, 0, 0.5]) {
        const [x, z] = xzAt(u, l * r);
        g = Math.max(g, kit.H(x, z) + Math.sqrt(Math.max(0, r * r - (l * r) ** 2)) * 0.9);
      }
      if (u < 0.5) m0 = Math.max(m0, g);
      else m1 = Math.max(m1, g);
    }
    // the axis line through the two halves' resting heights (at u 0.25 and 0.75)
    const s = (m1 - m0) / 0.5;
    y0 = m0 - s * 0.25;
    y1 = y0 + s;
    const yc = lerp(y0, y1, cu);
    const rc = prof(cu) * Rmax;
    const top = yc + Math.sqrt(Math.max(0, rc * rc - clat * clat)) * 0.97; // the scales' tips run a little under the outline
    const want = D.y - PERCH;
    Rmax *= 1 + ((want - top) / Math.max(1, 2 * rc)) * 0.9;
    Rmax = clamp(Rmax, 1.6, 3.2);
  }
  const yAx = (u) => lerp(y0, y1, u);
  const R = (u) => prof(u) * Rmax;
  const core = (u) => R(u) * 0.3 + 0.12;

  // the cone's frame: local z along the axis (base -z, apex +z), local y up-ish, origin at the axis' middle
  const pitch = Math.atan2(y1 - y0, len);
  const F = new THREE.Matrix4().compose(
    new THREE.Vector3(S.x, (y0 + y1) / 2, S.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, ry, 0, 'YXZ')),
    new THREE.Vector3(1, 1, 1),
  );
  const b = new PBuilder();
  const zOf = (u) => (u - 0.5) * len;

  // ---- the core: a dark spindle the scales grow from (seen in the gaps) ----
  const coreProf = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    coreProf.push([core(u) * (i === 0 || i === 12 ? 0.4 : 1), zOf(u)]);
  }
  b.add(shade(lathe(coreProf, 10).rotateX(Math.PI / 2), () => [-0.3, 0]), M.cone, F);

  // ---- the scales ----
  const N = 116;
  const scale = (u, th, k = 1, o = {}) => {
    const r = R(u);
    const rc = core(u);
    // opening: closed and steep at the base and the apex, wide open round the middle
    const open = (0.42 + 0.7 * Math.sin(Math.PI * clamp((u - 0.02) / 0.96, 0, 1))) * (o.open ?? 1);
    const rh = new THREE.Vector3(Math.cos(th), Math.sin(th), 0);
    const d = rh.clone().multiplyScalar(Math.sin(open)).add(new THREE.Vector3(0, 0, Math.cos(open))).normalize();
    const Ls = Math.max(0.3, (r - rc) / Math.max(0.35, Math.sin(open)));
    const n = rh.clone().multiplyScalar(Math.cos(open)).add(new THREE.Vector3(0, 0, -Math.sin(open))).normalize(); // its outer face
    const xv = new THREE.Vector3().crossVectors(d, n).normalize();
    const w = Math.max(0.28, 0.78 * r * (0.85 + 0.15 * Math.sin(th * 3 + u * 7))) * k;
    const tt = 0.2 + 0.12 * (r / Rmax);
    // the body: a loft of hexagonal sections from the core out to the tip (warm brown, darker deep in)
    const st = [
      [0.0, 0.34, 0.08],
      [0.55, 0.8, 0.13],
      [0.96, 0.95, tt * 0.8],
    ];
    const pos = [], col = [];
    const sec = st.map(([fy, fw, t]) => {
      const W = (w * fw) / 2, T = t / 2;
      return [[-W, 0], [-W * 0.45, T], [W * 0.45, T], [W, 0], [W * 0.45, -T], [-W * 0.45, -T]].map(([x, z]) => [x, fy * Ls, z]);
    });
    const P = (p) => {
      const v = new THREE.Vector3().addScaledVector(xv, p[0]).addScaledVector(d, p[1]).addScaledVector(n, p[2]);
      return [rc * rh.x + v.x, rc * rh.y + v.y, zOf(u) + v.z];
    };
    const tri = (a, bb, c, light, blend, raw = false) => {
      for (const p of [a, bb, c]) {
        pos.push(...(raw ? p : P(p)));
        col.push(0.5 + light, blend, 0);
      }
    };
    for (let si = 0; si < sec.length - 1; si++) {
      const A0 = sec[si], A1 = sec[si + 1];
      for (let j = 0; j < 6; j++) {
        const j1 = (j + 1) % 6;
        const top = j <= 2;
        const l = (si === 0 ? -0.2 : -0.04) + (top ? 0.04 : -0.08) + (o.light ?? 0);
        tri(A0[j], A1[j], A1[j1], l, 0);
        tri(A0[j], A1[j1], A0[j1], l, 0);
      }
    }
    // the apophysis: a thick diamond knob on the scale's end, facing out (and a little back towards the base), its
    // four top facets weathered grey-buff round a dark prickle, its sides the warm brown
    const tipC = new THREE.Vector3(...P([0, Ls * 0.97, 0]));
    const n2 = rh.clone().multiplyScalar(0.86).add(new THREE.Vector3(0, 0, -0.5)).normalize();
    const t1 = new THREE.Vector3(-Math.sin(th), Math.cos(th), 0);
    const t2 = new THREE.Vector3().crossVectors(n2, t1).normalize();
    const hwA = w * 0.5, hdA = w * 0.3, hA = 0.13 + 0.05 * k, thick = tt * 0.7;
    const at3 = (a, bb, c) => tipC.clone().addScaledVector(t1, a).addScaledVector(t2, bb).addScaledVector(n2, c).toArray();
    const ring = [at3(-hwA, 0, 0), at3(0, hdA, 0), at3(hwA, 0, 0), at3(0, -hdA, 0)];
    const ringB = [at3(-hwA * 0.85, 0, -thick), at3(0, hdA * 0.85, -thick), at3(hwA * 0.85, 0, -thick), at3(0, -hdA * 0.85, -thick)];
    const apex = at3(0, -hdA * 0.08, hA);
    for (let j = 0; j < 4; j++) {
      const j1 = (j + 1) % 4;
      tri(ring[j], ring[j1], apex, 0.05 + (o.light ?? 0) + (j % 2 ? 0.03 : -0.02), 1, true);
      tri(ringB[j], ringB[j1], ring[j1], -0.06, 0, true);
      tri(ringB[j], ring[j1], ring[j], -0.06, 0, true);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    // keep every face outward (the loft's winding depends on the frame): flip any triangle facing the axis
    {
      const pa = g.attributes.position;
      const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N1 = new THREE.Vector3(), M1 = new THREE.Vector3();
      for (let q = 0; q < pa.count; q += 3) {
        A.fromBufferAttribute(pa, q);
        B.fromBufferAttribute(pa, q + 1);
        C.fromBufferAttribute(pa, q + 2);
        N1.subVectors(B, A).cross(M1.subVectors(C, A));
        const mid = A.clone().add(B).add(C).multiplyScalar(1 / 3);
        const ref = q < pos.length / 3 - 36 ? new THREE.Vector3(...P([0, mid.clone().sub(new THREE.Vector3(rc * rh.x, rc * rh.y, zOf(u))).dot(d), 0])) : tipC.clone().addScaledVector(n2, -thick * 0.5);
        if (N1.dot(mid.sub(ref)) < 0) {
          pa.setXYZ(q + 1, C.x, C.y, C.z);
          pa.setXYZ(q + 2, B.x, B.y, B.z);
        }
      }
    }
    g.computeVertexNormals();
    b.add(g, M.cone, F);
    // the prickle (umbo): a small dark point at the knob's peak
    const ug = new THREE.ConeGeometry(0.05 + 0.02 * k, 0.12, 4);
    const m = new THREE.Matrix4().makeBasis(t1, n2, t2).setPosition(apex[0], apex[1], apex[2]);
    b.add(vary(ug, -0.34), M.cone, F.clone().multiply(m));
    return { tip: P([0, Ls, 0]), d, n, Ls, u, th };
  };
  const tips = [];
  for (let k = 0; k < N; k++) {
    const u = 0.03 + 0.94 * Math.pow(k / (N - 1), 0.96);
    const th = k * GOLD;
    // the scale under the clock's perch is replaced by the flattened one below
    tips.push(scale(u, th, 1, { light: rng.float(-0.05, 0.05) }));
  }
  // the base: a ring of small closed scales round the stalk, and the stalk
  for (let k = 0; k < 9; k++) scale(0.01, k * (TAU / 9) + 0.2, 0.7, { open: 0.5, light: -0.06 });
  for (let k = 0; k < 10; k++) scale(0.045, k * (TAU / 10) + 0.5, 0.85, { open: 0.75, light: -0.03 });
  const stalk = new THREE.CylinderGeometry(0.22, 0.3, 1.0, 7).rotateX(Math.PI / 2).translate(0, 0, zOf(0) - 0.45);
  b.add(shade(stalk, (x, y, z) => [(vnoise(x * 6, z * 6, 951) - 0.5) * 0.2 - 0.06, 0]), M.cone, F);
  b.add(vary(new THREE.CircleGeometry(0.22, 7).rotateY(Math.PI).translate(0, 0, zOf(0) - 0.95), 0.06, 1), M.cone, F);

  // ---- the perch: one scale-top on the ridge flattened (a worn, level pad), its top exactly the clock's y ----
  const cy = yAx(cu);
  const perch = { x: D.x, y: D.y, z: D.z };
  {
    const pad = new PBuilder();
    // a rhombic plate (the apophysis' outline) with a flat top and bevelled sides, along the cone's axis
    const w = 1.1, l = 1.3, h = 0.45;
    const shape = [[0, -l / 2], [w / 2, -l * 0.08], [w * 0.32, l / 2], [-w * 0.32, l / 2], [-w / 2, -l * 0.08]];
    const pos = [], col = [];
    const push = (p, light, blend) => {
      pos.push(...p);
      col.push(0.5 + light, blend, 0);
    };
    const n = shape.length;
    const topY = 0, botY = -h;
    for (let i = 1; i < n - 1; i++) {
      push([shape[0][0], topY, shape[0][1]], -0.04, 1);
      push([shape[i + 1][0], topY, shape[i + 1][1]], -0.04, 1);
      push([shape[i][0], topY, shape[i][1]], -0.04, 1);
    }
    for (let i = 0; i < n; i++) {
      const p = shape[i], q = shape[(i + 1) % n];
      const a = [p[0], topY, p[1]], bb = [q[0], topY, q[1]], c = [q[0] * 0.8, botY, q[1] * 0.8], e = [p[0] * 0.8, botY, p[1] * 0.8];
      push(a, -0.02, 1); push(bb, -0.02, 1); push(c, -0.1, 0);
      push(a, -0.02, 1); push(c, -0.1, 0); push(e, -0.1, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    b.add(g, M.cone, new THREE.Matrix4().compose(new THREE.Vector3(D.x, D.y, D.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1)));
  }

  // ---- resin: amber beads and a drip on the camera's side, catching the sun ----
  const sunSide = tips.filter((t) => t.u > 0.3 && t.u < 0.8 && Math.sin(t.th) > 0.1 && Math.cos(t.th) > -0.2);
  for (let i = 0; i < 4 && sunSide.length; i++) {
    const t = sunSide[Math.floor(rng.next() * sunSide.length)];
    const p = new THREE.Vector3(...t.tip).addScaledVector(t.n, 0.12);
    const s = rng.float(0.06, 0.1);
    b.add(blob(s, { detail: 1, seed: i, squash: 0.8 }), M.resin, F.clone().multiply(new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
    if (i === 0) {
      // a drip running down the scale's face
      for (let k = 1; k <= 3; k++) {
        const q = p.clone().addScaledVector(t.d, -0.14 * k);
        b.add(blob(s * (1 - k * 0.2), { detail: 0, seed: i + k, squash: 0.7 }), M.resin, F.clone().multiply(new THREE.Matrix4().makeTranslation(q.x, q.y, q.z)));
      }
    }
  }

  const group = b.build({ name: 'tprops:pinecone' });
  scene.add(group);

  // ---- colliders (ground walkers bump it; anyone above its top is not stopped), a surface on its back ----
  const colliders = [];
  for (const u of [0.1, 0.28, 0.46, 0.64, 0.82]) {
    const [x, z] = xzAt(u);
    const r = R(u) * 0.95;
    colliders.push(kit.collide({ x, z, r, top: yAx(u) + R(u), kind: 'pinecone' }));
  }
  world.addSurface((x, z) => {
    const dx = x - S.x, dz = z - S.z;
    const u = 0.5 + (dx * ax[0] + dz * ax[1]) / len;
    if (u < 0.08 || u > 0.92) return null;
    const lat = dx * side[0] + dz * side[1];
    const r = R(u);
    if (Math.abs(lat) > r * 0.55) return null;
    if (Math.hypot(x - D.x, z - D.z) < 0.7) return D.y;
    return yAx(u) + Math.sqrt(r * r - lat * lat) * 0.97;
  }, 'wood');
  // the bee can land on its back beside the clock
  const ridge = (t) => {
    const [x, z] = xzAt(t);
    return { x, y: yAx(t) + R(t) * 0.97, z };
  };
  const pr = ridge(clamp(cu + 0.18, 0.1, 0.9));
  world.addPerch?.({ id: 'pinecone.ridge', pos: [pr.x, pr.y, pr.z], r: 1.0, kind: 'pinecone' });
  // the contact pool under it
  kit.pool({ x: S.x, z: S.z, rx: Rmax * 0.95, rz: len * 0.5, ry, box: false, lean: 0.3, strength: 0.8, solid: 0.5 });

  const meshes = [];
  group.traverse((o) => o.isMesh && meshes.push(o));
  const [bx0, bz0] = xzAt(0), [bx1, bz1] = xzAt(1);
  return {
    top: perch,
    ridge,
    axis: { a: { x: bx0, y: y0, z: bz0 }, b: { x: bx1, y: y1, z: bz1 }, ry, len, Rmax },
    meshes,
    colliders,
  };
}
