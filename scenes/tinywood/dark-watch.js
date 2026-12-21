// The watch (the Old Stump, dark; STORY-gloam section 4 and beat 2): two web curtains on the climb (one across the
// root ramp, one across the fungus treads), a warden in a cocoon hung at the lookout rail (c0, alive), and the
// wardens' mark: a weathered archery target carved high on the bark (the Easter egg's; its place is in the return).

const D2R = Math.PI / 180;

export function buildWatch(ctx, K, S) {
  const { layout: L } = ctx;
  const H = K.H;
  const T = L.STUMP;
  const polar = (aDeg, r) => [T.x + Math.cos(aDeg * D2R) * r, T.z + Math.sin(aDeg * D2R) * r];
  const curtains = [];

  // ---- the curtain across the root ramp, half way up: between two dead stems rooted beside the root ----
  {
    const st = T.stair, i = 4;
    const [x, z, y] = st[i];
    const dx = st[i + 1][0] - st[i - 1][0], dz = st[i + 1][1] - st[i - 1][1], l = Math.hypot(dx, dz);
    const nx = -dz / l, nz = dx / l;
    const stems = [-1, 1].map((sd) => {
      const sx = x + nx * sd * 1.75, sz = z + nz * sd * 1.75;
      return S.deadStem(sx, sz, { h: y - H(sx, sz) + 3.6, bend: [-nx * sd * 0.3, -nz * sd * 0.3], collide: false });
    });
    const an = stems.map((s, k) => {
      const p = s.pointAt(0.88);
      // the web hangs to the root's back, not to the moss beside it
      return [x + nx * (k ? 1 : -1) * 1.45, Math.min(p[1], y + 3.0), z + nz * (k ? 1 : -1) * 1.45];
    });
    // the sheet stops at the ramp (floor)
    const c = S.curtain({ id: 'w1', a: an[0], b: an[1], floor: y });
    for (let k = 0; k < 2; k++) S.strand(an[k], stems[k].pointAt(0.95), { sag: 0.05 });
    curtains.push(c);
  }

  // ---- the curtain across the fungus treads, on the east face: from the bark out to a tall dead stem ----
  {
    const a = lerpA(34, T.topA, 10 / 24), y = 3.2 + (T.top - 3.2) * (10 / 24);
    const [ix, iz] = polar(a, T.r + 0.05), [ox, oz] = polar(a, 11.35);
    const stem = S.deadStem(ox, oz, { h: y - H(ox, oz) + 3.4, bend: [(ix - ox) * 0.06, (iz - oz) * 0.06], r: 0.14, collide: false });
    const outer = stem.pointAt(0.9);
    const c = S.curtain({ id: 'w2', a: [ix, y + 3.0, iz], b: [outer[0], Math.min(outer[1], y + 2.8), outer[2]], floor: y });
    S.strand([ix, y + 3.0, iz], [ix - (ox - ix) * 0.1, y + 4.4, iz - (oz - iz) * 0.1], { sag: 0 });
    curtains.push(c);
  }

  // ---- old web on the trunk: sheets slung from the rim, an orb in the rail ----
  for (const [a0, a1, yTop, drop] of [[70, 92, T.top + 0.1, 3.6], [-70, -92, T.top + 0.1, 3.0], [118, 140, T.top - 0.6, 4.2]]) {
    const [x0, z0] = polar(a0, T.r + 0.25), [x1, z1] = polar(a1, T.r + 0.25);
    S.sheet([x0, yTop, z0], [x1, yTop - 0.3, z1], { drop, hem: 0.4, thick: 1.2, belly: 0.3 });
  }
  {
    const [x0, z0] = polar(8, T.r - 0.2), [x1, z1] = polar(-8, T.r - 0.2);
    S.orb([x0, T.top + 2.2, z0], [x1, T.top + 2.2, z1], { drop: 2.1, seed: 6.2, belly: 0.1 });
    S.strand([x0, T.top + 2.2, z0], [x0, T.top + 0.1, z0], { sag: 0 });
    S.strand([x1, T.top + 2.2, z1], [x1, T.top + 0.1, z1], { sag: 0 });
  }

  // ---- the warden at the lookout rail: a gibbet the spiders used, a cocoon just off the boards ----
  const [gx, gz] = polar(38, T.r - 1.1);
  const toC = Math.atan2(T.x - gx, T.z - gz); // the arm points in over the top
  const gib = S.gibbet(gx, gz, { y: T.top, h: 3.4, arm: 1.5, ry: toC + 0.5, collide: false });
  ctx.world.addCollider({ x: gx, z: gz, r: 0.2, kind: 'pole' });
  const c0 = S.cocoon({ id: 'c0', from: gib.tip, thread: 0.8, len: 1.85, kind: 'fresh', holds: 'living', onStructure: true, seed: 3.3 });
  // webbed to the rail
  S.fan(gib.tip, [gx + 0.9, T.top + 0.05, gz - 0.4], [gx - 0.3, T.top + 0.05, gz + 0.9], { thick: 1.4 });
  S.bone(gx + 0.7, gz + 0.5, { y: T.top });
  S.helm(gx - 0.9, gz - 0.2, { y: T.top, kind: 'warden', rust: 0.1 });

  // ---- the wardens' mark: carved high on the bark, facing the path from the south ----
  const ta = 79;
  const [tx, tz] = polar(ta, T.r + 0.16);
  const target = S.target({ id: 'mark', p: [tx, 7.3, tz], n: [Math.cos(ta * D2R), 0.04, Math.sin(ta * D2R)], r: 0.66 });

  // bones at the foot of the climb
  const [fx, fz] = [T.stair[0][0] + 1.6, T.stair[0][1] + 0.4];
  S.bonePile(...K.clear(fx, fz, 0.9), { r: 0.7, n: 6, skulls: 1, ribs: 1 });

  return { curtains, c0, target };
}

const lerpA = (a, b, t) => a + (b - a) * t;

