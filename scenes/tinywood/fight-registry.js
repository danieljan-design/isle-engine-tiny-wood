// The fight's shared registries (the dark rework, Dec 4; docs/tinywood/fight.md). index.js makes them before any
// module builds, so every module can fill them at build and the bow can read them.
//
//   world.flames    things that burn. Within FLAME_REACH of a lit one the archer's next arrow is lit.
//     world.flames.add({ x, y, z, lit })     lit: true, false or () => bool. Keep the object and move its x, y, z
//                                            for a flame that travels (an orc's torch). Returns the object.
//     world.flames.remove(f)                 world.flames.near(x, y, z, r) -> the nearest lit flame in r, or null
//
//   world.targets   things in the world an arrow can hit, with a callback.
//     world.targets.add({ id, x, y, z, r, kind, onHit(arrow) })
//       kind: 'anchor' (a web's anchor), 'thread' (a cocoon's thread), 'beacon', 'bell', 'rope', or your own word.
//       onHit(arrow): arrow = { lit, power, x, y, z, dx, dy, dz, hero, target }. arrow.lit is true or false.
//       What the arrow does next: the target's `after` ('stick' | 'pass' | 'bounce'), or what onHit returns if it
//       returns one of those words. Defaults by kind are in AFTER below.
//       Optional: enabled (false: skipped), aim (false: never auto-aimed at, still hit by an arrow that passes;
//       'lit': only auto-aimed at with a lit arrow; 'plain': only with one that is not lit), cut (true: its job is
//       done, it is not auto-aimed at again),
//       weight (the aim's liking for it: under 1 it wins over other things at the same range; default 1).
//       A 'beacon' is aimed at only with a lit arrow, and only while no lit flame burns in it. A 'thread' (a cocoon
//       hangs from it) is aimed at only with a plain arrow: fire is bad for who is inside. A lit arrow that meets a
//       thread on its way still burns it.
//     world.targets.remove(t)
//
//   world.foes      the foe kit's live foes (foes-kit.js fills it; the bow aims at them and tests its arrows on them)
//
// The dark dressing (dark.js, and the far areas that use its kit) lists its own anchors and flames and hands them
// over with wire(world). foes.js calls every module's wire() once all of them have built (wireAll below). The kit's
// kinds are 'web', 'thread', 'rope', 'totem', 'target' and 'puffball'.

export const FLAME_REACH = 2;
/** what an arrow does after it hits a target of a kind (a target's own `after`, or onHit's return, wins) */
export const AFTER = { anchor: 'pass', web: 'pass', thread: 'pass', rope: 'pass', totem: 'pass', puffball: 'pass', bell: 'bounce', beacon: 'stick', target: 'stick' };
/** the aim's liking for a web that blocks the way: a curtain's anchors, the gate (see `weight` above) */
export const CURTAIN_WEIGHT = 0.5;
/** how a kind is auto-aimed at when the target does not say (see `aim` above) */
export const AIM = { beacon: 'lit', thread: 'plain' };

export function makeFlames() {
  const list = [];
  const isLit = (f) => (typeof f.lit === 'function' ? !!f.lit() : f.lit !== false);
  return {
    list,
    add(f) {
      list.push(f);
      return f;
    },
    remove(f) {
      const i = list.indexOf(f);
      if (i >= 0) list.splice(i, 1);
    },
    isLit,
    /** the nearest lit flame within r metres of (x, y, z), or null */
    near(x, y, z, r = FLAME_REACH) {
      let best = null, bd = r;
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        const d = Math.hypot(f.x - x, (f.y ?? y) - y, f.z - z);
        if (d < bd && isLit(f)) {
          bd = d;
          best = f;
        }
      }
      return best;
    },
  };
}

export function makeTargets() {
  const list = [];
  return {
    list,
    add(t) {
      if (t.r === undefined) t.r = 0.3;
      list.push(t);
      return t;
    },
    remove(t) {
      const i = list.indexOf(t);
      if (i >= 0) list.splice(i, 1);
    },
  };
}

/**
 * Hand every module's own list of shootable things and flames to the registries: each module that has a wire(world)
 * (dark.js, the far areas) is asked once. Safe to call again after something new was built (wire() skips what it
 * already gave). A web that only fire opens (the Shroud's gate) is aimed at only with a lit arrow.
 * Returns how many targets and flames there are now.
 */
export function wireAll(ctx) {
  const { world } = ctx;
  for (const name in ctx.modules) {
    const m = ctx.modules[name];
    if (!m || typeof m.wire !== 'function') continue;
    try {
      m.wire(world);
    } catch (e) {
      console.error(`[tinywood] ${name}.wire failed:`, e);
    }
  }
  const ts = world.targets.list;
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    if (!t.of) continue;
    if (t.aim === undefined && t.of.kind === 'gate') t.aim = 'lit';
    // a web that blocks the way (a curtain's anchors, the gate): it wins over the threads and trophies behind it
    if (t.weight === undefined && (t.of.kind === 'curtain' || t.of.kind === 'gate')) t.weight = CURTAIN_WEIGHT;
  }
  return { targets: ts.length, flames: world.flames.list.length };
}
