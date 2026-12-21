import { lerp } from '../../engine/noise.js';

// The Shroud (the Dew Web, dark; STORY-gloam section 4 and beat 5): the spiders' nest. The great web between the
// two tall stems is the nest's gate. Dead stems stand round it with sheets of web between them, bands of web cross
// overhead with cocoons hanging from them, three curtains close the paths that lead in, bones and blood lie under
// the cocoons, egg sacs sit at the stems' feet.
//
// Coordinates here are the web's own: u along the web (screen right from the default camera), d out of its face
// towards the camera, both in metres from the web's centre.
//
// The six cocoons (the story cuts three: two alive, one not):
//   c1, c2   wardens, alive ('living')       c3   a warden, too late ('husk')
//   c4, c5, c6   old kills ('old'): c4 hangs torn open already

export function buildShroud(ctx, K, S) {
  const { world, layout: L } = ctx;
  const H = K.H;
  const W = L.SITES.web;
  const P = ctx.modules?.props;
  const right = [Math.cos(W.ry), -Math.sin(W.ry)], normal = [Math.sin(W.ry), Math.cos(W.ry)];
  const xz = (u, d) => [W.x + right[0] * u + normal[0] * d, W.z + right[1] * u + normal[1] * d];
  const at = (u, d, y) => {
    const [x, z] = xz(u, d);
    return [x, y, z];
  };

  // ---- the two tall stems the old web hangs between (flora's, by way of props; else where the plan puts them) ----
  const sa = P?.web?.anchors?.stalks;
  const half = (W.w ?? 9) / 2 + 0.25;
  const stalks = (sa && sa.length === 2 ? sa : [-1, 1].map((s) => ({ base: at(s * half, 0, H(...xz(s * half, 0))), top: at(s * half, 0, 10.2) }))).map((s) => ({
    base: s.base,
    top: s.top,
    /** the point on the stem at height y above its foot, pushed d metres out of the web's face */
    at: (y, d = 0) => {
      const t = Math.min(1, y / (s.top[1] - s.base[1]));
      return [lerp(s.base[0], s.top[0], t) + normal[0] * d, s.base[1] + y, lerp(s.base[2], s.top[2], t) + normal[1] * d];
    },
  }));
  const [sW, sE] = stalks;
  const g0 = H(W.x, W.z);

  // ---- dead stems round the nest ----
  const stem = (u, d, h, bend) => {
    let [x, z] = K.clear(...xz(u, d), 1.3);
    // keep them on the land
    for (let i = 0; i < 12 && L.edgeDist(x, z) < 2.2; i++) {
      x += (W.x - x) * 0.12;
      z += (W.z - z) * 0.12;
    }
    return S.deadStem(x, z, { h, bend });
  };
  const A = stem(-8.6, 1.2, 8, [-0.5, 0.2]);
  const B = stem(-8.0, 7.0, 6.6, [0.3, 0.5]);
  const C = stem(8.4, 0.8, 8.5, [0.5, 0.1]);
  const D = stem(7.4, 6.2, 6.6, [-0.2, 0.5]);
  const E = stem(-6.2, -5.0, 9, [-0.3, -0.4]);
  const F = stem(0.3, -7.2, 10, [0.1, -0.5]);
  const Gs = stem(6.4, -5.4, 9, [0.4, -0.3]);

  // ---- the gate: a great orb in front of the old web, from stem to stem ----
  const gTop = 9.5, gFoot = 0.7;
  const ga = sW.at(gTop, 0.14), gb = sE.at(gTop + 0.25, 0.14);
  const gw = Math.hypot(gb[0] - ga[0], gb[2] - ga[2]);
  const oldWall = world.colliders.find((c) => c.kind === 'web');
  const gate = S.gate({
    id: 'gate', a: ga, b: gb, drop: gTop - gFoot, hub: [gw / 2 + 0.25, gTop - 5.1], size: 4.9, collider: oldWall || null,
    onGone() {
      // the old Dew Web under it goes with it
      const w = P?.web;
      if (w?.silk?.mesh) w.silk.mesh.visible = false;
      if (w?.dew?.points) w.dew.points.visible = false;
    },
  });
  // the gate's own cables: the bridge line over it, moorings to the moss
  S.cable(sW.at(gTop + 0.3, 0.1), sE.at(gTop + 0.5, 0.1), { sag: 0.35, band: 0.5 });
  S.strand(sW.at(6), at(-6.4, 2.2, H(...xz(-6.4, 2.2)) + 0.05), { sag: 0.3 });
  S.strand(sE.at(6.5), at(6.6, 2.0, H(...xz(6.6, 2.0)) + 0.05), { sag: 0.3 });

  // ---- sheets all round: the back wall, the sides, the wings beside the gate ----
  S.sheet(E.pointAt(0.92), F.pointAt(0.86), { drop: 7.2, hem: 0.55, thick: 1.1, belly: 0.5, dim: 0.8 });
  S.sheet(F.pointAt(0.86), Gs.pointAt(0.92), { drop: 7.2, hem: 0.55, thick: 1.1, belly: 0.5, dim: 0.8 });
  S.sheet(A.pointAt(0.9), E.pointAt(0.8), { drop: 5.6, hem: 0.5, thick: 1.1, belly: 0.4, dim: 0.45 });
  S.sheet(Gs.pointAt(0.8), C.pointAt(0.9), { drop: 5.6, hem: 0.5, thick: 1.1, belly: 0.4, dim: 0.45 });
  S.sheet(A.pointAt(0.85), sW.at(7.6), { drop: 4.6, hem: 0.45, thick: 1.2 });
  S.sheet(sE.at(7.9), C.pointAt(0.85), { drop: 4.8, hem: 0.45, thick: 1.2 });
  // low orbs strung in the corners
  S.orb(B.pointAt(0.62), A.pointAt(0.5), { drop: 3.2, seed: 2.3 });
  S.orb(C.pointAt(0.45), D.pointAt(0.6), { drop: 3.0, seed: 4.1 });
  // skirts of old web at every foot
  for (const st of [A, B, C, D, E, F, Gs]) {
    const a = S.rng.float(0, 6.28);
    const p1 = [st.x + Math.cos(a) * 1.5, 0, st.z + Math.sin(a) * 1.5], p2 = [st.x + Math.cos(a + 1.9) * 1.3, 0, st.z + Math.sin(a + 1.9) * 1.3];
    p1[1] = H(p1[0], p1[2]) + 0.04;
    p2[1] = H(p2[0], p2[2]) + 0.04;
    S.fan(st.pointAt(0.3), p1, p2, { thick: 1.5 });
  }
  for (const s of [sW, sE]) {
    const b = s.base;
    S.fan(s.at(2.6, 0.1), [b[0] + 1.2, H(b[0] + 1.2, b[2] + 1.0) + 0.04, b[2] + 1.0], [b[0] - 0.9, H(b[0] - 0.9, b[2] + 1.4) + 0.04, b[2] + 1.4], { thick: 1.5 });
  }

  // ---- bands overhead, crossing in front of the gate: the cocoons hang from them ----
  const band1 = S.cable(sW.at(9.0, 0.3), D.pointAt(0.97), { sag: 0.9 });
  const band2 = S.cable(sE.at(9.3, 0.3), B.pointAt(0.97), { sag: 0.9 });
  S.cable(F.pointAt(0.97), sW.at(9.9), { sag: 0.6, band: 0.6 });
  S.cable(F.pointAt(0.97), sE.at(10.0), { sag: 0.6, band: 0.6 });
  const wingW = (t) => {
    const p = A.pointAt(0.85), q = sW.at(7.6);
    return [lerp(p[0], q[0], t) + normal[0] * 0.35, lerp(p[1], q[1], t) - 0.4, lerp(p[2], q[2], t) + normal[1] * 0.35];
  };
  const hang = (id, from, thread, kind, holds, len = 1.8) => S.cocoon({ id, from, thread, len, kind, holds });
  const cocoons = [
    hang('c1', band1(0.36), 3.3, 'fresh', 'living'),
    hang('c2', band2(0.42), 3.6, 'fresh', 'living', 1.9),
    hang('c3', band1(0.7), 2.5, 'bloody', 'husk'),
    hang('c4', wingW(0.45), 2.4, 'torn', 'old', 1.7),
    hang('c5', band2(0.78), 2.2, 'bloody', 'old', 1.6),
    hang('c6', sE.at(gTop + 0.3, 0.7).map((v, i) => v + (i === 0 ? -right[0] * 2.6 : i === 2 ? -right[1] * 2.6 : 0)), 4.4, 'bloody', 'old', 2.0),
  ];

  // ---- what lies under them ----
  for (const c of cocoons) {
    const x = c.pos.x, z = c.pos.z;
    if (c.holds === 'living') {
      // nothing dead under the living yet: a dropped helm, a bow hand's spear
      S.helm(x + 0.5, z + 0.3, { kind: 'warden', rust: 0.1 });
      continue;
    }
    S.bonePile(x + 0.2, z + 0.1, { r: 0.8, n: 7, skulls: c.id === 'c4' ? 2 : 1, ribs: 1, bloody: 0.4 });
    if (c.kind !== 'fresh') S.bloodPool(x, z, c.id === 'c4' ? 0.8 : 0.55);
  }
  // the fight at the path's end: where they were taken, and the way they were dragged in
  const [px, pz] = xz(0.2, 5.6);
  S.bloodPool(px, pz, 0.75);
  S.spear(px + 0.8, pz - 0.3, { broken: true });
  S.spear(px - 1.1, pz + 0.4, {});
  S.helm(px - 0.5, pz + 0.7, { kind: 'warden', rust: 0.15 });
  S.dragMark(px, pz, ...xz(-1.6, 1.0), 0.45);
  S.dragMark(...xz(-1.6, 1.0), cocoons[2].pos.x, cocoons[2].pos.z, 0.4);
  S.dragMark(...xz(2.6, 4.4), ...xz(2.4, 0.9), 0.4);
  // older dead, scattered through the court and behind the gate
  S.bonePile(...xz(-4.6, 3.4), { r: 1.0, n: 9, skulls: 2, ribs: 1 });
  S.bonePile(...xz(4.9, 2.2), { r: 0.9, n: 8, skulls: 1, ribs: 2 });
  S.bonePile(...xz(-1.2, -3.2), { r: 1.4, n: 14, skulls: 3, ribs: 2, bloody: 0.3 });
  S.bonePile(...xz(3.4, -4.0), { r: 1.1, n: 10, skulls: 2, ribs: 1 });
  S.ribCage(...xz(1.6, 2.4), { s: 1.3, rz: 0.4, bloody: 1 });
  S.skull(...xz(-2.8, 5.2), { s: 1.2, rz: 0.5 });
  S.helm(...xz(5.6, 4.0), { kind: 'orc' });

  // ---- egg sacs: at the stems' feet behind the gate, and through the nest ----
  S.eggSacs(...xz(-3.9, -1.3), { n: 4, r: 0.36 });
  S.eggSacs(...xz(3.8, -1.5), { n: 5, r: 0.34 });
  S.eggSacs(...xz(0.4, -5.2), { n: 6, r: 0.4 });
  S.eggSacs(...xz(-6.6, -2.4), { n: 3, r: 0.3 });
  S.eggSacs(...xz(-6.8, 3.6), { n: 3, r: 0.3 });

  // ---- dead thorn at the edges ----
  for (const [u, d, s] of [[-10.4, 4.2, 1.2], [10.2, 3.4, 1.3], [-9.6, -3.2, 1.1], [9.4, -3.0, 1.0], [-4.2, 9.6, 0.9], [5.2, 9.2, 1.0]]) {
    const [x, z] = K.clear(...xz(u, d), 1.4);
    if (L.edgeDist(x, z) > 2) S.thorn(x, z, { s });
  }

  // ---- three curtains over the paths that lead in ----
  const curtains = [
    pathCurtain(ctx, K, S, 'k1', 'stump-ferns-web', -3.6, { h: 4.4 }),
    pathCurtain(ctx, K, S, 'k2', 'stump-ferns-web', 13.0, { h: 4.2 }),
    pathCurtain(ctx, K, S, 'k3', 'dock-ferns', -5.0, { h: 4.2 }),
  ];

  return { gate, cocoons, curtains, stems: { A, B, C, D, E, F, G: Gs }, stalks, centre: [W.x, g0, W.z], normal, right };
}

/**
 * a web curtain across a trail: two dead stems either side of it, the curtain between them. s: metres along the
 * trail from its start (negative: from its end). Exported for the builders of the far areas.
 */
export function pathCurtain(ctx, K, S, id, pathName, s, o = {}) {
  const L = ctx.layout;
  const path = (L.PATHS || []).concat(L.NEW_PATHS || []).find((p) => p.name === pathName);
  if (!path) return null;
  const pts = path.pts;
  let total = 0;
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segs.push(l);
    total += l;
  }
  let want = s < 0 ? total + s : s, i = 0;
  while (i < segs.length - 1 && want > segs[i]) want -= segs[i++];
  const t = want / segs[i];
  const x = lerp(pts[i][0], pts[i + 1][0], t), z = lerp(pts[i][1], pts[i + 1][1], t);
  const dx = (pts[i + 1][0] - pts[i][0]) / segs[i], dz = (pts[i + 1][1] - pts[i][1]) / segs[i];
  const half = (o.half ?? path.w + 1.0), h = o.h ?? 4.2;
  const stems = [-1, 1].map((sd) => S.deadStem(x - dz * sd * (half + 0.2), z + dx * sd * (half + 0.2), { h: h + 0.9, bend: [dz * sd * -0.25, dx * sd * 0.25] }));
  const an = stems.map((st) => st.pointAt(h / (h + 0.9)));
  const c = S.curtain({ id, a: an[0], b: an[1], seed: o.seed, blocks: o.blocks });
  c.path = pathName;
  c.at = [x, z];
  return c;
}
