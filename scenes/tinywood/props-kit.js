import { groundFor } from '../../engine/ground.js';
import { Rng } from '../../engine/noise.js';

// The props' placing kit: heights (the terrain's drawn ground when it exposes one, else the plan's grid), the region
// builders, colliders, contact pools, path clearances and a record of every solid footprint (so flora's ground cover
// can be cleared out from under them). One per build.

export function makeKit(ctx, M, R) {
  const { world, layout: L } = ctx;
  const pools = groundFor(ctx);
  const T = ctx.modules?.terrain;
  const drawn = typeof T?.heightAt === 'function' ? T.heightAt : null;
  const solids = [];
  const kit = {
    L, M, R,
    rng: new Rng(5305),
    seats: [],
    solids,
    /** the ground's height where things stand (the terrain's drawn surface when it has one) */
    H: (x, z) => {
      if (drawn) {
        const h = drawn(x, z);
        if (Number.isFinite(h)) return h;
      }
      return L.height(x, z);
    },
    /** the region builder for a point */
    b: (x, z) => R.get(R.at(x, z)),
    collide(c) {
      solids.push(c);
      return world.addCollider(c);
    },
    /** a footprint that is solid for flora's clearing but no collider (small things you walk over) */
    footprint(c) {
      solids.push(c);
    },
    pool(o) {
      return pools.add(o);
    },
    /** metres from (x, z) to the nearest path's edge (negative on a path) */
    gap(x, z) {
      const p = L.pathAt(x, z);
      return p.d - p.w;
    },
    /** nudge (x, z) away from the nearest path until it is at least `clear` metres off its edge */
    clear(x, z, clear = 1) {
      for (let i = 0; i < 16; i++) {
        const p = L.pathAt(x, z);
        const g = p.d - p.w;
        if (g >= clear) break;
        const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1;
        x += (dx / d) * (clear - g + 0.02);
        z += (dz / d) * (clear - g + 0.02);
      }
      return [x, z];
    },
    /** may a scattered thing of radius r stand at (x, z)? (inside the rim, dry, off the plan's reserved ground) */
    free(x, z, r = 0.5, margin = 0.3) {
      if (L.edgeDist(x, z) < 2 + r) return false;
      if (L.waterDepthAt(x, z) > 0) return false;
      if (L.puddleE(x, z) < 1.12) return false;
      if (L.reserved(x, z, margin + r)) return false;
      for (const s of solids) {
        const rr = s.r !== undefined ? s.r : Math.hypot(s.hw, s.hd);
        if (Math.hypot(x - s.x, z - s.z) < rr + r + 0.2) return false;
      }
      return true;
    },
  };
  return kit;
}
