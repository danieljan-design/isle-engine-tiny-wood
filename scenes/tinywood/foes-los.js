// Line of sight (the bosses and foes pass, Dec 7; docs/tinywood/fight.md). The big solids of the wood, read from the
// colliders the world already has: house stems, the stump, the log's walls, the pine cone, rocks, stake walls. A foe
// does not see through one, a hunter does not leap through one, silk does not fly through one, and an arrow sticks in
// one that stands between her and what she aimed at.
//
//   const los = losFor(world);            one per world (kept on world.los)
//   los.hit(x0, y0, z0, x1, y1, z1, skip, skip2) -> the first solid the segment passes through (below its top), or null
//   los.at(x, y, z, margin, skip, skip2)  -> the solid (x, y, z) is inside, or null
//   los.surface(c)                        -> 'stone' | 'wood': what an arrow sticks in
//   los.count                             how many solids there are
//
// A solid is a collider with a known top (`top`, a world height) that stands at least LOS.minH over its own ground and
// is a box, a circle of LOS.minR or more, or one of the kinds in ALWAYS. A house with no top is taken as LOS.houseH
// tall. Thin things (grass, stems, thorn, poles, pikes), webs and curtains, the hero and the foes are not solids.
// Cheap: the list is read again only when the world's collider count changes. Nothing is allocated in a test.

export const LOS = {
  minR: 0.55, // a circle this wide or wider is a solid
  minH: 0.9, // and it must stand this high over its own ground
  houseH: 3, // a house whose collider has no top
  hero: 1.0, // where a foe looks at her (metres over her feet)
};
const SKIP = { hero: 1, foe: 1, curtain: 1, web: 1, thorn: 1, grass: 1, fern: 1, bramble: 1, leaf: 1, stalk: 1, stem: 1, fire: 1 };
const ALWAYS = { stakes: 1, house: 1, stump: 1, pinecone: 1 };
const STONE = { pebble: 1, cairn: 1, rock: 1 };

export function losFor(world) {
  if (world.los) return world.los;
  const S = []; // the solids (the world's own collider objects)
  let T = new Float32Array(64); // their tops
  let seen = -1;

  function read() {
    const cs = world.colliders;
    seen = cs.length;
    S.length = 0;
    if (T.length < cs.length) T = new Float32Array(cs.length + 64);
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (SKIP[c.kind]) continue;
      const g = world.heightAt(c.x, c.z);
      let top = c.top;
      if (top === undefined) {
        if (c.kind !== 'house') continue;
        top = g + LOS.houseH;
      }
      if (top - g < LOS.minH) continue;
      if (c.r !== undefined && c.r < LOS.minR && !ALWAYS[c.kind]) continue;
      T[S.length] = top;
      S.push(c);
    }
  }

  const api = {
    get count() {
      if (seen !== world.colliders.length) read();
      return S.length;
    },
    solids: S,
    /** the first solid the segment passes through below its top, or null */
    hit(x0, y0, z0, x1, y1, z1, skip = null, skip2 = null) {
      if (seen !== world.colliders.length) read();
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
      for (let i = 0; i < S.length; i++) {
        const c = S[i];
        if (c.enabled === false || c === skip || c === skip2) continue;
        let t0, t1;
        if (c.r !== undefined) {
          const fx = x0 - c.x, fz = z0 - c.z;
          const a = dx * dx + dz * dz;
          const cc = fx * fx + fz * fz - c.r * c.r;
          if (a < 1e-9) {
            if (cc > 0) continue;
            t0 = 0;
            t1 = 1;
          } else {
            const b = fx * dx + fz * dz;
            const disc = b * b - a * cc;
            if (disc <= 0) continue;
            const s = Math.sqrt(disc);
            t0 = (-b - s) / a;
            t1 = (-b + s) / a;
          }
        } else {
          // an oriented box: the segment in the box's own frame, clipped by its two slabs
          const ry = c.ry || 0, co = Math.cos(ry), si = Math.sin(ry);
          const lx = (x0 - c.x) * co + (z0 - c.z) * si, lz = -(x0 - c.x) * si + (z0 - c.z) * co;
          const ex = dx * co + dz * si, ez = -dx * si + dz * co;
          t0 = 0;
          t1 = 1;
          if (Math.abs(ex) < 1e-9) {
            if (Math.abs(lx) > c.hw) continue;
          } else {
            let a = (-c.hw - lx) / ex, b = (c.hw - lx) / ex;
            if (a > b) {
              const k = a;
              a = b;
              b = k;
            }
            if (a > t0) t0 = a;
            if (b < t1) t1 = b;
          }
          if (Math.abs(ez) < 1e-9) {
            if (Math.abs(lz) > c.hd) continue;
          } else {
            let a = (-c.hd - lz) / ez, b = (c.hd - lz) / ez;
            if (a > b) {
              const k = a;
              a = b;
              b = k;
            }
            if (a > t0) t0 = a;
            if (b < t1) t1 = b;
          }
        }
        if (t0 < 0) t0 = 0;
        if (t1 > 1) t1 = 1;
        if (t0 >= t1) continue;
        // inside its outline from t0 to t1: is the segment under its top anywhere there
        const ya = y0 + dy * t0, yb = y0 + dy * t1;
        if ((ya < yb ? ya : yb) < T[i]) return c;
      }
      return null;
    },
    /** the solid (x, y, z) is inside (within `margin` of its outline, under its top), or null */
    at(x, y, z, margin = 0, skip = null, skip2 = null) {
      if (seen !== world.colliders.length) read();
      for (let i = 0; i < S.length; i++) {
        const c = S[i];
        if (c.enabled === false || c === skip || c === skip2 || y >= T[i]) continue;
        if (c.r !== undefined) {
          const ex = x - c.x, ez = z - c.z, r = c.r + margin;
          if (ex * ex + ez * ez < r * r) return c;
        } else {
          const ry = c.ry || 0, co = Math.cos(ry), si = Math.sin(ry);
          const lx = (x - c.x) * co + (z - c.z) * si, lz = -(x - c.x) * si + (z - c.z) * co;
          if (Math.abs(lx) < c.hw + margin && Math.abs(lz) < c.hd + margin) return c;
        }
      }
      return null;
    },
    surface: (c) => (STONE[c?.kind] ? 'stone' : 'wood'),
    refresh: read,
  };
  world.los = api;
  return api;
}
