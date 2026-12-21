import { Rng, smoothstep } from '../../engine/noise.js';
import { Silk } from './props-silk.js';

// The gloom's dressing (Daniel, Nov 30, DESIGN section 14: the gloom's mood): cobwebby corners and hanging strands in
// the old wood. All silk (props-silk.js, read only: crisp one art pixel threads that read by the light they catch), laid
// faint over the scene, so a web is a grey whisper in the shade and lights up where a fleck or a beam crosses it.
//
//   - sheet webs (a funnel weaver's hammock, about 2 to 4 m across at mouse size): an irregular sagging sheet slung
//     between two grass tufts a little off the ground, a dense tangle of chords across it, a funnel retreat at one side
//     dropping into the moss, and guy lines up into the blades and down to the ground. In the corners of the heart:
//     between tufts at the clearings' far sides, the fern edge, round the stump's foot, never over a trail or a place.
//   - hanging strands: loose single threads drifting down from the grass tops (gossamer), a few per web and a few on
//     their own, swaying a little.
//
// buildGloom({ scene, L, F, H, tufts, seed }) -> { webs: [{ x, y, z, r }], strands, silk, stats() }
// F: flora's fields (isRes, distSight); H(x, z): the ground; tufts: flora's grass tufts ({ x, y, z, top, reach }).

const TAU = Math.PI * 2;

export function buildGloom({ scene, L, F, H, tufts, seed = 9907, count = 30 }) {
  const rng = new Rng(seed);
  const silk = new Silk({ name: 'cobwebs', base: '#d4d8d0', glint: 1.3, lamp: 1.2, body: 1, cap: 9000, faint: 0.45, faintGain: 3.0 });
  const webs = [];
  const P = (x, y, z) => [x, y, z];

  // where a web may hang: between two tufts 3 to 8 m apart, its middle off the trails and the places (and off the ground
  // that must stay in sight), not too near another web, preferring the heart's corners: away from the heart's middle
  // (the hamlet's green, the fairy ring) and near the rim, the ferns and the stump
  const st = L.SITES || {};
  const corners = [st.ferns, st.stump, st.web, st.knoll, st.bramble, st.snailHome].filter(Boolean);
  const free = (x, z, m) => F && !F.isRes(x, z) && F.distSight(x, z) > m && (!L.pathAt || (L.pathAt(x, z)?.d ?? 9) > (L.pathAt(x, z)?.w ?? 1) + m);
  const cand = [];
  const T = tufts.filter((t) => Number.isFinite(t.x) && t.top - t.y > 3);
  for (let i = 0; i < T.length; i++) {
    for (let j = i + 1; j < T.length; j++) {
      const a = T[i], b = T[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < 3 || d > 9) continue;
      const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
      if (!free(x, z, 1.6)) continue;
      let pref = 0;
      for (const c of corners) pref = Math.max(pref, 1 - smoothstep(6, 24, Math.hypot(x - c.x, z - c.z)));
      const edge = L.edgeDist ? 1 - smoothstep(3, 16, L.edgeDist(x, z)) : 0;
      cand.push({ a, b, x, z, d, w: 0.3 + pref + 0.8 * edge + rng.float(0, 0.6) });
    }
  }
  cand.sort((p, q) => q.w - p.w);
  for (const c of cand) {
    if (webs.length >= count) break;
    if (webs.some((w) => Math.hypot(w.x - c.x, w.z - c.z) < 8)) continue;
    webs.push(sheetWeb(c));
  }

  /** one sheet web between tufts a and b */
  function sheetWeb({ a, b, x, z, d }) {
    const gy = H(x, z);
    const h = rng.float(0.9, 2.2); // the sheet's height over the moss
    const r = Math.min(d * 0.5, rng.float(1.5, 2.7));
    // the rim: 6 to 8 points round an irregular ring, stretched towards the two tufts
    const ax = (b.x - a.x) / d, az = (b.z - a.z) / d;
    const n = rng.int(6, 8);
    const rim = [];
    for (let k = 0; k < n; k++) {
      const t = (k / n) * TAU + rng.float(-0.25, 0.25);
      const along = Math.cos(t) * r * 1.25, across = Math.sin(t) * r * rng.float(0.7, 1.0);
      const px = x + ax * along - az * across, pz = z + az * along + ax * across;
      rim.push(P(px, Math.max(gy, H(px, pz)) + h + rng.float(-0.25, 0.35), pz));
    }
    const cy = gy + h - rng.float(0.25, 0.45); // the sheet sags in the middle
    const mid = P(x + rng.float(-0.3, 0.3), cy, z + rng.float(-0.3, 0.3));
    const sagK = 0.12;
    // the rim's own threads
    for (let k = 0; k < n; k++) silk.sag(rim[k], rim[(k + 1) % n], rng.float(0.05, 0.15), 4, { rank: 1, k: 1, w: 0.2, n: [0, 1, 0] });
    // radials to the sagging middle
    for (let k = 0; k < n; k++) silk.sag(rim[k], mid, sagK, 4, { rank: 1, k: 0.9 });
    // the tangle across the sheet: chords between points on the radials (the sheet's dense weave)
    const onRad = (k, t) => [rim[k][0] + (mid[0] - rim[k][0]) * t, rim[k][1] + (mid[1] - rim[k][1]) * t - sagK * 4 * t * (1 - t), rim[k][2] + (mid[2] - rim[k][2]) * t];
    const chords = rng.int(34, 52);
    for (let c = 0; c < chords; c++) {
      const k1 = rng.int(0, n - 1), k2 = (k1 + rng.int(1, Math.max(1, Math.floor(n / 2)))) % n;
      silk.sag(onRad(k1, rng.float(0.15, 0.95)), onRad(k2, rng.float(0.15, 0.95)), rng.float(0.02, 0.08), 3, { rank: 2, k: rng.float(0.55, 0.95) });
    }
    // the funnel: from one rim side down into the moss
    const fk = rng.int(0, n - 1);
    const f0 = onRad(fk, 0.35), f1 = onRad((fk + 1) % n, 0.35);
    const fx = (rim[fk][0] + rim[(fk + 1) % n][0]) / 2, fz = (rim[fk][2] + rim[(fk + 1) % n][2]) / 2;
    const fd = P(fx + (fx - x) * 0.25, H(fx, fz) + 0.08, fz + (fz - z) * 0.25);
    for (let s = 0; s < 6; s++) {
      const t = s / 5;
      const p = [f0[0] + (f1[0] - f0[0]) * t, f0[1] + (f1[1] - f0[1]) * t, f0[2] + (f1[2] - f0[2]) * t];
      silk.sag(p, fd, 0.05, 3, { rank: 2, k: 0.8 });
    }
    // guy lines: up into the two tufts' blades and out to more blades, and down to the moss
    for (const t of [a, b]) {
      for (let g = 0; g < 3; g++) {
        const k = rng.int(0, n - 1);
        const up = P(t.x + rng.float(-0.6, 0.6), t.y + (t.top - t.y) * rng.float(0.35, 0.7), t.z + rng.float(-0.6, 0.6));
        silk.sag(rim[k], up, 0.05, 4, { rank: 1, k: 1, w: 0.3, n: [ax, 0, az] });
      }
    }
    for (let g = 0; g < 4; g++) {
      const k = rng.int(0, n - 1);
      const ox = rim[k][0] + (rim[k][0] - x) * rng.float(0.2, 0.7), oz = rim[k][2] + (rim[k][2] - z) * rng.float(0.2, 0.7);
      silk.seg(rim[k], P(ox, H(ox, oz) + 0.05, oz), { rank: 2, k: 0.8 });
    }
    // gossamer drifting down from the tufts' tops nearby
    for (let g = rng.int(1, 3); g > 0; g--) {
      const t = rng.chance(0.5) ? a : b;
      strand(t.x + rng.float(-0.8, 0.8), t.top - rng.float(0.5, 2.5), t.z + rng.float(-0.8, 0.8), rng.float(1.2, 3.2));
    }
    return { x, y: gy + h, z, r: r * 1.25 };
  }

  /** a loose thread hanging from (x, y, z), len metres, swaying */
  function strand(x, y, z, len) {
    const steps = 5;
    let prev = P(x, y, z);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const p = P(x + 0.12 * Math.sin(t * 3 + x), y - len * t, z + 0.12 * Math.cos(t * 2.4 + z));
      silk.seg(prev, p, { rank: 2, k: 0.9 - 0.3 * t, loose: t * 0.8, looseB: Math.min(1, t + 1 / steps) * 0.8 });
      prev = p;
    }
  }

  // a few more strands on their own, from tall tufts in the corners
  let strands = 0;
  for (const t of T) {
    if (strands >= 26) break;
    let pref = 0;
    for (const c of corners) pref = Math.max(pref, 1 - smoothstep(8, 26, Math.hypot(t.x - c.x, t.z - c.z)));
    if (rng.float(0, 1) > 0.12 + 0.5 * pref) continue;
    strand(t.x + rng.float(-0.5, 0.5), t.top - rng.float(0.3, 1.5), t.z + rng.float(-0.5, 0.5), rng.float(1.5, 4));
    strands++;
  }

  silk.sway.set(0.5, 0.35, 0.18, 0.05);
  const mesh = silk.build(scene);
  mesh.renderOrder = 3;
  return {
    webs,
    strands,
    silk,
    mesh,
    stats: () => ({ webs: webs.length, strands, segments: silk.n }),
  };
}
