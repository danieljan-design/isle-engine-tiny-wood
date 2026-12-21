import { darkKit } from './dark-kit.js';
import { buildDell } from './lowlands-dell.js';
import { buildLair } from './lowlands-lair.js';

// The lowlands, dark (Tiny Wood's dark rework, Dec 5 2026; docs/tinywood/lowlands.md; STORY-gloam beat 7, section 4
// rows "Leafdown Dell" and "Glowcap Hollow and the cave", eggs 7 and 10). Static dressing, no characters:
//   - Leafdown Dell, the old battlefield (lowlands-dell.js)
//   - Glowcap Hollow and the cave, the lair (lowlands-lair.js)
// Built with the shared dark kit (dark-kit.js). Nothing is wired to the bow and no foe is spawned.
//
// ctx.modules.lowlands:
//   anchors   [{ id, x, y, z, r, kind, enabled, hit(arrow) }]   what an arrow can hit here (the kit's shape):
//             'sac' (sac1..sac7: a lit arrow burns it), 'lantern' (last: it swings), 'thread' (cocoons), 'totem'
//   flames    []                                        none here (no fire in the lowlands)
//   sacs      [{ id, x, y, z, r, burn(), burnt, reset(), anchor }]   seven; when the last burns: event 'nursery'
//   last      { id: 'last', x, y, z, swing(arrow), swings, anchor }   the last lantern
//   arena     { x, z, r, y }                            Old Mother Silk's floor: no colliders in it
//   totems    [{ id: 'totem.dell', knock(arrow), down }]
//   cocoons   [...]                                     the kit's cocoons placed here
//   posts     [{ x, z, kind: 'spider' | 'orc', note, area }]   open spots for foes to stand
//   places    { dell, lair }
//   wire(world)   registers the anchors in world.targets (fight-registry.js). Not called here.
//   stats()
// Events (the kit's): world.emit('dark', { id, what }): 'sac1'..'sac7' 'burn' then 'burnt', 'nursery' 'sacs' (all
// seven), 'last' 'swing'. Hooks: window.__tinywoodLow (see the bottom).

export async function build(ctx) {
  const t0 = performance.now();
  const { scene } = ctx;
  const K = darkKit(ctx);
  const run = (name, fn) => {
    try {
      return fn();
    } catch (e) {
      console.error(`[lowlands] ${name} failed:`, e);
      return null;
    }
  };
  const a0 = K.anchors.length, c0 = K.cocoons.length, t0n = K.totems.length;
  const dellS = K.site('dell'), lairS = K.site('lair');
  const dell = run('dell', () => buildDell(ctx, K, dellS));
  const lair = run('lair', () => buildLair(ctx, K, lairS));
  for (const S of [dellS, lairS]) run(`build ${S.name}`, () => S.build());

  // flora's ground cover: off what was built, out of the cave's notch (the plants showed inside it), off the arena
  // (its grass tufts are colliders and the arena must have none)
  const L = ctx.layout;
  run('clear', () => {
    const A = lair?.arena;
    const lv = dell?.leaves || [];
    K.clearGround((x, z) => L.caveCut(x, z) > 0.03 || (A ? Math.hypot(x - A.x, z - A.z) < A.r + 0.6 : false) || lv.some((l) => l.local(x, z)));
  });

  const mine = K.anchors.slice(a0);
  const posts = [...(dell?.posts || []).map((p) => ({ ...p, area: 'dell' })), ...(lair?.posts || []).map((p) => ({ ...p, area: 'glowcap' }))];
  const groups = [dellS.group, lairS.group, dell?.leafMesh, dell?.mist, lair?.mist].filter(Boolean);
  const stats = () => {
    let tris = 0, draws = 0;
    for (const g of groups) {
      g.traverse((m) => {
        if (!(m.isMesh || m.isLineSegments || m.isPoints) || !m.geometry) return;
        draws++;
        if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
      });
    }
    return { draws, triangles: Math.round(tris), anchors: mine.length, lights: lair?.lights?.length || 0, sacs: lair?.sacs?.length || 0, posts: posts.length };
  };
  const api = {
    kit: K,
    anchors: mine,
    flames: [],
    sacs: lair?.sacs || [],
    last: lair?.last || null,
    arena: lair?.arena ? { x: lair.arena.x, z: lair.arena.z, r: lair.arena.r, y: lair.arena.y } : null,
    totems: K.totems.slice(t0n),
    cocoons: K.cocoons.slice(c0),
    posts,
    places: { dell, lair },
    wire(w = ctx.world) {
      for (const a of mine) {
        if (a.wired) continue;
        a.wired = true;
        // as dark.js wires the kit's: the anchor does its own thing, the arrow is the fight's
        a.onHit = (arrow) => {
          a.hit(arrow);
        };
        w.targets?.add(a);
      }
      return { targets: mine.length, flames: 0 };
    },
    stats,
    update(dt, t) {
      // the kit runs our lantern and burns; dark.js updates it every frame, but not if it was skipped (safe twice)
      K.update(dt, t);
    },
  };
  hooks(api);
  void scene;
  const st = stats();
  console.info(`[lowlands] built in ${Math.round(performance.now() - t0)} ms: ${st.draws} draws, ${Math.round(st.triangles / 1000)}k triangles, ${st.anchors} anchors, ${st.lights} lights, ${posts.length} posts`);
  return api;
}

// window.__tinywoodLow: by hand in the console.
//   .burn('sac3')  .burnAll()  .reset()   the egg sacs
//   .swing()                              the last lantern
//   .hit(id, arrow)                       any of our anchors, as an arrow would ({ lit: true } for a lit one)
//   .list()  .stats()  .api
function hooks(api) {
  if (typeof window === 'undefined') return;
  window.__tinywoodLow = {
    api,
    burn: (id) => api.sacs.find((s) => s.id === id)?.burn() ?? false,
    burnAll: () => api.sacs.map((s) => s.burn()),
    reset: () => api.sacs.forEach((s) => s.reset()),
    swing: () => api.last?.swing() ?? false,
    hit: (id, arrow = {}) => api.anchors.find((a) => a.id === id)?.hit(arrow) ?? false,
    list: () => api.anchors.map((a) => `${a.id} ${a.kind}${a.enabled === false ? ' (spent)' : ''}`),
    stats: () => api.stats(),
  };
}
