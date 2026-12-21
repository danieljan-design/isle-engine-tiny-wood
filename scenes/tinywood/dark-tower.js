// The fallen tower (the pine cone, dark; STORY-gloam section 4 and beat 4): iron spikes hammered into the scales,
// scorch on its back and on the moss round it, two crude orc ladders against its flank, an orc totem by the trail.
// The ladders are dressing: the climb itself is the cone's own walkable back (props-cone.js).
import { at, vary, box, cyl, cone, blob, flat } from '../../engine/geo.js';
import { vnoise } from '../../engine/noise.js';

const TAU = Math.PI * 2;

export function buildTower(ctx, K, S) {
  const { layout: L } = ctx;
  const H = K.H;
  const PC = ctx.modules?.props?.pinecone;
  const site = L.SITES.pinecone;
  // the cone's axis and its radius along it (props' own numbers when it is there)
  const a = PC?.axis?.a || { x: site.x - 0.35, y: H(site.x, site.z) + 2.3, z: site.z - 3.5 };
  const b = PC?.axis?.b || { x: site.x + 0.35, y: H(site.x, site.z) + 1.9, z: site.z + 3.5 };
  const rs = PC?.colliders?.map((c) => c.r) || [1.7, 2.2, 2.15, 1.7, 1.1];
  const ax = [b.x - a.x, b.y - a.y, b.z - a.z];
  const len = Math.hypot(...ax);
  const dir = ax.map((v) => v / len);
  // two unit vectors across the axis: `side` level (towards the east, the camera's side), `up`
  const side = [dir[2], 0, -dir[0]];
  const sl = Math.hypot(side[0], side[2]);
  side[0] /= sl;
  side[2] /= sl;
  if (side[0] < 0) (side[0] = -side[0]), (side[2] = -side[2]);
  const up = [dir[1] * side[2] - dir[2] * side[1], dir[2] * side[0] - dir[0] * side[2], dir[0] * side[1] - dir[1] * side[0]];
  if (up[1] < 0) for (let i = 0; i < 3; i++) up[i] = -up[i];
  const radius = (t) => {
    const f = Math.min(rs.length - 1.001, Math.max(0, t * (rs.length - 1)));
    const i = Math.floor(f);
    return rs[i] + (rs[i + 1] - rs[i]) * (f - i);
  };
  /** the point on the cone's skin at t along the axis, angle phi round it (0 = east, 90 degrees = up), and its outward normal */
  const skin = (t, phi, k = 1) => {
    const r = radius(t) * k, c = Math.cos(phi), s = Math.sin(phi);
    const n = [side[0] * c + up[0] * s, side[1] * c + up[1] * s, side[2] * c + up[2] * s];
    return { p: [a.x + ax[0] * t + n[0] * r, a.y + ax[1] * t + n[1] * r, a.z + ax[2] * t + n[2] * r], n };
  };

  // ---- iron spikes, hammered in all over its back and flanks ----
  const rng = S.rng;
  let spikes = 0;
  for (let i = 0; i < 46; i++) {
    const t = 0.06 + 0.9 * ((i * 0.618034) % 1), phi = -0.35 + ((i * 0.3819) % 1) * 3.85;
    const q = skin(t, phi, 1.0);
    if (q.p[1] < H(q.p[0], q.p[2]) + 0.25) continue;
    // leaning with the scales, towards the cone's tip
    const d = [q.n[0] + dir[0] * 0.35 + rng.float(-0.15, 0.15), q.n[1] + dir[1] * 0.35 + rng.float(-0.1, 0.2), q.n[2] + dir[2] * 0.35 + rng.float(-0.15, 0.15)];
    S.spike(q.p, d, { l: rng.float(1.2, 1.9), r: rng.float(0.1, 0.14), light: 0.3, rust: rng.float(0.1, 0.5) });
    spikes++;
  }

  // ---- two crude ladders against the east flank and the south end ----
  const ladders = [];
  {
    const q = skin(0.38, 0.95, 1.02);
    const foot = [q.p[0] + side[0] * 2.4, 0, q.p[2] + side[2] * 2.4];
    foot[1] = H(foot[0], foot[2]) + 0.02;
    S.ladder(foot, q.p, { w: 0.85 });
    ladders.push({ foot, top: q.p });
  }
  {
    const q = skin(0.8, 0.75, 1.02);
    const foot = [q.p[0] + side[0] * 1.7 + dir[0] * 1.5, 0, q.p[2] + side[2] * 1.7 + dir[2] * 1.5];
    foot[1] = H(foot[0], foot[2]) + 0.02;
    S.ladder(foot, q.p, { w: 0.8 });
    ladders.push({ foot, top: q.p });
  }

  // ---- scorch: the moss burned black round it, charred lumps on its back, burnt-out torches ----
  for (const [t, off, r] of [[0.2, 3.1, 1.3], [0.55, 3.4, 1.6], [0.9, 2.6, 1.2], [0.4, -2.9, 1.1]]) {
    const x = a.x + ax[0] * t + side[0] * off, z = a.z + ax[2] * t + side[2] * off;
    S.scorch(x, z, r);
  }
  for (let i = 0; i < 7; i++) {
    const q = skin(0.14 + i * 0.12, 1.15 + (i % 3) * 0.32, 0.97);
    S.charLump(q.p, 0.5 + (i % 3) * 0.14, i);
  }
  // a torch stuck in the ground, burnt out, and a heap of what they burned
  const tx = a.x + ax[0] * 0.55 + side[0] * 3.3, tz = a.z + ax[2] * 0.55 + side[2] * 3.3;
  S.spear(tx, tz, { broken: true, lean: 0.2, l: 1.2 });
  S.bonePile(tx + 0.5, tz + 0.6, { r: 0.6, n: 5, skulls: 1, ribs: 0 });
  S.helm(tx - 0.9, tz + 0.2, { kind: 'orc' });

  // ---- (dress2, Dec 7) at night it was dark on dark. Now: the moss round it burned to a black ring, the pale broken
  // stones of the old watch it fell on lying in the char, bleached planks and beams of its hoarding, a ring of pale
  // cut stakes, embers still alive in the scorch and in the charred lumps on its back ----
  const r3 = new (rng.constructor)(4417);
  const M = K.M;
  const cx = a.x + ax[0] * 0.5, cz = a.z + ax[2] * 0.5;
  const gy = (x, z) => H(x, z);
  S.floor(cx, cz, len * 0.5 + 3.6, { rag: 0.28, seed: 9.1, sx: 1, sz: 0.62, ry: -Math.atan2(ax[2], ax[0]), lift: 0.08,
    tone: (x, z, u) => [-0.42 + 0.1 * vnoise(x * 0.8, z * 0.8, 3) + 0.14 * u * u, 1] });
  const offTrail = (x, z, m) => {
    const p = L.pathAt(x, z);
    return p.d > p.w + m;
  };
  // pale stone: the old watch's blocks, broken, half sunk in the char on the camera's side and the far side
  let stones = 0;
  for (let i = 0; i < 16; i++) {
    const t = r3.float(0.02, 0.98), sd = i % 3 === 2 ? -1 : 1, off = radius(t) + r3.float(0.6, 2.6);
    const x = a.x + ax[0] * t + side[0] * off * sd, z = a.z + ax[2] * t + side[2] * off * sd;
    if (!offTrail(x, z, 0.4) || L.edgeDist(x, z) < 1) continue;
    const w = r3.float(0.35, 0.75), hgt = r3.float(0.25, 0.55);
    S.b.add(vary(box(w, hgt, w * r3.float(0.6, 1.1)), r3.float(0.12, 0.3), 0), M.pale, at(x, gy(x, z) - 0.12, z, r3.float(0, TAU), 1, r3.float(-0.25, 0.25), r3.float(-0.3, 0.3)));
    if (i % 2) S.b.add(vary(box(w * 0.5, hgt * 0.5, w * 0.4), r3.float(0.05, 0.2), 0), M.pale, at(x + r3.float(-0.6, 0.6), gy(x, z) - 0.05, z + r3.float(-0.6, 0.6), r3.float(0, TAU), 1, 0.4, 0.3)); // a chip off it
    stones++;
  }
  // bleached wood: the hoarding's planks and beams, snapped, thrown down round it and leaning on its flank
  let planks = 0;
  for (let i = 0; i < 12; i++) {
    const t = r3.float(0.05, 0.95), sd = i % 4 === 3 ? -1 : 1, off = radius(t) + r3.float(0.2, 2.2);
    const x = a.x + ax[0] * t + side[0] * off * sd, z = a.z + ax[2] * t + side[2] * off * sd;
    if (!offTrail(x, z, 0.3) || L.edgeDist(x, z) < 1) continue;
    const l = r3.float(1.0, 2.2);
    const lean = i % 3 === 0 ? r3.float(0.7, 1.1) : r3.float(1.35, 1.55);
    S.b.add(vary(box(0.2, l, 0.06), r3.float(0.0, 0.2), i % 5 === 0 ? 0.5 : 0), M.pale, at(x, gy(x, z) - 0.05, z, r3.float(0, TAU), 1, lean, r3.float(-0.2, 0.2)));
    // its broken end: charred
    S.charLump([x, gy(x, z) + 0.05, z], 0.14, i + 40);
    planks++;
  }
  // a ring of pale cut stakes the orcs drove round it, some burnt down to stumps
  let stakes = 0;
  for (let i = 0; i < 22; i++) {
    const t = i / 21, sd = 1;
    const off = radius(t) + 3.0 + Math.sin(i * 1.7) * 0.3;
    const x = a.x + ax[0] * t + side[0] * off * sd, z = a.z + ax[2] * t + side[2] * off * sd;
    if (!offTrail(x, z, 0.5) || L.edgeDist(x, z) < 1) continue;
    const h = i % 4 === 1 ? r3.float(0.35, 0.6) : r3.float(1.1, 1.7);
    const m = at(x, gy(x, z) - 0.1, z, r3.float(0, TAU), 1, r3.float(-0.25, 0.25), r3.float(-0.25, 0.25));
    S.b.add(vary(cyl(0.06, 0.075, h, 5), r3.float(-0.05, 0.1), h < 1 ? 1 : 0), M.wood, m);
    if (h > 1) S.b.add(vary(cone(0.065, 0.32, 5), r3.float(-0.1, 0.05), 0), M.pale, m.clone().multiply(at(0, h - 0.02, 0)));
    else S.b.add(vary(flat(blob(0.07, { detail: 0, lump: 0.3, seed: i, squash: 0.6 })), 0.1, 0), M.ember, m.clone().multiply(at(0, h, 0)));
    stakes++;
  }
  // embers: alive in the scorch and in the charred lumps on its back
  let embers = 0;
  for (let i = 0; i < 46; i++) {
    let p;
    if (i < 18) {
      const q = skin(0.1 + r3.float(0, 0.85), 0.9 + r3.float(0, 1.1), 0.99);
      if (q.p[1] < gy(q.p[0], q.p[2]) + 0.2) continue;
      p = q.p;
    } else {
      const t = r3.float(0, 1), off = radius(t) + r3.float(0.4, 3.4), sd = r3.next() < 0.75 ? 1 : -1;
      const x = a.x + ax[0] * t + side[0] * off * sd, z = a.z + ax[2] * t + side[2] * off * sd;
      if (!offTrail(x, z, 0.1)) continue;
      p = [x, gy(x, z) + 0.06, z];
    }
    const r = r3.float(0.05, 0.13);
    S.b.add(vary(flat(blob(r, { detail: 0, lump: 0.35, seed: i * 1.3, squash: 0.55 })), r3.float(-0.1, 0.2), r3.float(0.3, 0.9)), M.ember, at(p[0], p[1], p[2], r3.float(0, TAU)));
    embers++;
  }

  // ---- the totem, by the trail up the knoll ----
  const [ox, oz] = K.clear(site.x - 4.6, site.z + 4.6, 1.0);
  const totem = S.totem({ id: 'totem.tower', x: ox, z: oz, ry: 0.9 });

  return { totem, ladders, spikes, skin, dress2: { stones, planks, stakes, embers } };
}
