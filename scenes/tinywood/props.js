import { U } from '../../engine/material.js';
import { propMats, Regions } from './props-mat.js';
import { makeKit } from './props-kit.js';
import { buildBridge } from './props-bridge.js';
import { buildPinecone } from './props-cone.js';
import { buildWeb } from './props-web.js';
import { buildLanterns } from './props-lights.js';
import { Silk } from './props-silk.js';
import { buildHamlet } from './props-hamlet.js';
import { buildScatter } from './props-scatter.js';
import { makeBasket, makeSeedBunch, makeFeather, makeEgg } from './props-finale.js';

// Props (Tiny Wood, world four; DESIGN sections 3, 6 and 7; notes in docs/tinywood/props.md). At mouse scale: the
// twig bridge over the rift, the giant pine cone on the knoll (the pinecone clock's perch), the Dew Web between two
// grass stalks (dew that sparkles at dawn; tear and mend for the story), glow-worm lanterns on twig posts (night
// lights with a slow pulse), the hamlet's things (the thimble water butt, the acorn-cup market, the laundry line,
// twig benches, a woodpile, acorns, seed piles, the walnut-shell wheelbarrow), scattered twigs, acorns, seeds,
// feathers, beech husks and an old snail shell, and the finale's props made on demand. Sub-builders in props-*.js:
//   props-mat.js (ramps tprops.*, paired materials, regions)   props-kit.js (heights, colliders, pools, clearances)
//   props-shapes.js (every shape)   props-silk.js (one-pixel silk threads)   props-bridge.js   props-cone.js
//   props-web.js   props-lights.js   props-hamlet.js   props-scatter.js   props-finale.js
//
// Returns (ctx.modules.props):
//   bridge     { anchors: { a, b, fork, leaf, tips, ends }, topAt(t), meshes }
//   pinecone   { top: { x, y, z } (the clock's perch), ridge(t), axis, colliders }
//   web        { tear(k, at), mend(seconds), wobble(k), torn, hole, anchors: { hub, corners, frame, stalks, bridge,
//                ground, retreat, normal, right, up, centre, radius, clock }, toWeb(x, y, z), toWorld(u, v) }
//   lanterns   { list, set(id, on), all(on), get(id) }   (ids: hamlet.*, trail.*, clock.<dandelion id>)
//   hamlet     { anchors: { thimble, market, laundry, benches, woodpile, wheelbarrow, acornHeap, seedPiles } }
//   seats      [{ x, y, z, ry, at }]   bench seats (E on a bench sits the actor)
//   scatter    { counts, finds: { feathers, husks, shell }, twigs }
//   makeBasket(), makeSeedBunch(), makeFeather(), makeEgg()   the finale's props (also under `finale`)
//   stats()    { triangles, draws, lanterns, lights, ... }
// Interactables: props.thimble (Drink), props.bench.N (Sit); they emit world events 'props' { id, actor }. The web
// emits 'props' { id: 'web', what: 'tear' | 'mended' }. Hooks: window.__tinywoodProps.

export async function build(ctx) {
  const t0 = performance.now();
  const { scene } = ctx;
  const M = propMats();
  const R = new Regions();
  const kit = makeKit(ctx, M, R);
  const run = (name, fn) => {
    try {
      return fn();
    } catch (e) {
      console.error(`[props] ${name} failed:`, e);
      return null;
    }
  };
  const bridge = run('bridge', () => buildBridge(ctx, M, kit));
  const pinecone = run('pinecone', () => buildPinecone(ctx, M, kit));
  const web = run('web', () => buildWeb(ctx, M, kit));
  // fine silk threads shared by the lanterns and the laundry line (one line draw)
  const silk = new Silk({ name: 'misc', base: '#c8c4ba', glint: 1.1, lamp: 1.2, body: 1.4 });
  const hamlet = run('hamlet', () => buildHamlet(ctx, M, kit, silk));
  const lanterns = run('lanterns', () => buildLanterns(ctx, M, kit, silk, { pinecone }));
  // the buildings' door lanterns join ours (ids hamlet.door.<house>, door.stump, door.parasolDeck): one list, one
  // switch per lantern for the lamplighter and the story
  run('door lanterns', () => {
    const B = ctx.modules?.buildings?.lamps;
    if (!lanterns || !B?.handOver) return;
    for (const d of B.handOver()) lanterns.adopt({ id: d.id, bead: d.bead, light: d.pos, stand: d.stand, radius: d.radius, intensity: d.intensity * 1.2, color: d.color, area: d.id.startsWith('hamlet') ? 'hamlet' : 'door' });
  });
  const scatter = run('scatter', () => buildScatter(ctx, M, kit));
  let regions = {};
  run('regions', () => (regions = R.build(scene)));
  run('lantern beads', () => lanterns?.build(scene));
  run('silk', () => silk.build(scene));

  // flora planted its ground cover before we stood here: clear it inside our solid things
  run('clear', () => {
    const solid = kit.solids.filter((c) => (c.r !== undefined ? c.r >= 0.2 : Math.min(c.hw, c.hd) >= 0.15) && c.kind !== 'web');
    if (!solid.length || !ctx.modules?.flora?.clearGround) return;
    const inside = (c, x, z) => {
      if (c.r !== undefined) return (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r;
      const cs = Math.cos(-(c.ry || 0)), sn = Math.sin(-(c.ry || 0));
      const lx = (x - c.x) * cs - (z - c.z) * sn, lz = (x - c.x) * sn + (z - c.z) * cs;
      return Math.abs(lx) < c.hw && Math.abs(lz) < c.hd;
    };
    const reach = solid.map((c) => (c.r !== undefined ? c.r : Math.hypot(c.hw, c.hd)));
    ctx.modules.flora.clearGround((x, z) => solid.some((c, i) => Math.abs(x - c.x) < reach[i] && Math.abs(z - c.z) < reach[i] && inside(c, x, z)));
  });

  // small things vanish when zoomed far out (sub-pixel specks would only flicker)
  const detail = [...Object.values(regions), ...(lanterns?.meshes || []), ...(scatter?.meshes || []), ...(hamlet?.laundry?.meshes || []), silk.mesh].filter(Boolean);
  let far = null;

  const api = {
    bridge,
    pinecone,
    web,
    hamlet,
    scatter,
    anchors: hamlet?.anchors || {},
    seats: hamlet?.seats || [],
    lanterns: lanterns
      ? { list: lanterns.list, set: (id, on) => lanterns.set(id, on), all: (on) => lanterns.all(on), get: (id) => lanterns.get(id) }
      : null,
    // the finale's props, made on demand (each a new hidden-until-added THREE.Group; props-finale.js)
    finale: { makeBasket, makeSeedBunch, makeFeather, makeEgg },
    makeBasket,
    makeSeedBunch,
    makeFeather,
    makeEgg,
    stats: () => stats({ regions, bridge, pinecone, web, lanterns, scatter, hamlet, silk }),
    update(dt) {
      const isFar = U.uPPU.value < 4.5;
      if (isFar !== far) {
        far = isFar;
        for (const o of detail) o.visible = !far;
      }
      web?.update(dt);
      lanterns?.update(dt);
    },
  };
  installHooks(ctx, api, kit);
  const st = api.stats();
  console.info(`[props] built in ${Math.round(performance.now() - t0)} ms: ${st.draws} draws, ${Math.round(st.triangles / 1000)}k triangles, ${st.lanterns} lanterns (${st.lights} lights), web ${st.web?.segments ?? 0} threads`);
  return api;
}

// ---- stats and hooks -----------------------------------------------------------------------------------------------

function triCount(o) {
  let n = 0, d = 0;
  o?.traverse?.((m) => {
    if (!(m.isMesh || m.isLineSegments || m.isPoints) || !m.geometry) return;
    const g = m.geometry;
    d++;
    if (!m.isMesh) return;
    const t = (g.index ? g.index.count : g.attributes.position.count) / 3;
    n += t * (m.isInstancedMesh ? m.count : 1);
  });
  return { n, d };
}

function stats(P) {
  let tris = 0, draws = 0;
  const add = (o) => {
    if (!o) return;
    const s = triCount(o);
    tris += s.n;
    draws += s.d;
  };
  for (const g of Object.values(P.regions)) add(g);
  add(P.bridge?.group);
  for (const m of P.pinecone?.meshes || []) add(m);
  add(P.web?.group);
  add(P.web?.silk?.mesh);
  add(P.web?.dew?.points);
  for (const m of P.lanterns?.meshes || []) add(m);
  add(P.lanterns?.flare?.points);
  for (const m of P.scatter?.meshes || []) add(m);
  for (const m of P.hamlet?.laundry?.meshes || []) add(m);
  add(P.silk?.mesh);
  return {
    triangles: Math.round(tris),
    draws,
    lanterns: P.lanterns?.list.length || 0,
    lights: P.lanterns?.list.filter((l) => l.lamp).length || 0,
    web: P.web?.stats?.() || null,
    scatter: P.scatter?.counts || null,
  };
}

// window.__tinywoodProps (beside __isle):
//   .api                     the module's return value
//   .showcase(x, z)          lay the finale's props out at (x, z) for a look (review only)
//   .lanterns(on)            every lantern true | false | 'auto'
//   .lantern(id, on)         one lantern
//   .tear(k, at) / .mend(s)  the web
//   .stats()
function installHooks(ctx, api, kit) {
  if (typeof window === 'undefined') return;
  window.__tinywoodProps = {
    api,
    showcase(x = 14, z = 22) {
      const H = (px, pz) => kit.H(px, pz);
      const egg = makeEgg(), basket = makeBasket(), bunch = makeSeedBunch(), feather = makeFeather();
      egg.position.set(x, H(x, z), z);
      basket.position.set(x + 2.6, H(x + 2.6, z - 0.4), z - 0.4);
      bunch.position.set(x - 2.4, H(x - 2.4, z + 0.3), z + 0.3);
      feather.position.set(x + 0.6, H(x + 0.6, z + 2.0) + 0.05, z + 2.0);
      feather.rotation.y = 0.5;
      for (const g of [egg, basket, bunch, feather]) ctx.scene.add(g);
      return { egg, basket, bunch, feather };
    },
    lanterns: (on = true) => api.lanterns?.all(on),
    lantern: (id, on = true) => api.lanterns?.set(id, on),
    tear: (k = 1, at = null) => api.web?.tear(k, at),
    mend: (s = 4) => api.web?.mend(s),
    stats: () => api.stats(),
  };
}
