import { darkKit } from './dark-kit.js';
import { buildShroud } from './dark-shroud.js';
import { buildWatch } from './dark-watch.js';
import { buildCamp } from './dark-camp.js';
import { buildTower } from './dark-tower.js';
import { buildMere } from './dark-mere.js';
import { buildRing, buildTotems } from './dark-ring.js';

// The heart places, dark (Tiny Wood's dark rework, Dec 5 2026; docs/tinywood/dark.md; STORY-gloam sections 4 and
// 6). Static dressing that turns the heart of the map: the Shroud (the Dew Web), the watch (the Old Stump), the
// Ashmaw camp (the anthill), the fallen tower (the pine cone), the Black Mere (the puddle), the Moon Ring (the fairy
// ring), five orc totems and a giant puffball. Built with the shared kit (dark-kit.js), which the builders of the
// far areas import too.
//
// Nothing here is wired to the bow. What can be shot is listed, each with hit(arrow); what burns is listed too:
//
// ctx.modules.dark:
//   kit        the kit (dark-kit.js): kit.site(name) for more dressing
//   anchors    [{ id, x, y, z, r, kind: 'web' | 'thread' | 'rope' | 'totem' | 'target' | 'puffball', enabled, hit(arrow) }]
//              hit(arrow): arrow as the bow's ({ lit, x, y, z, dx, dy, dz }); returns false when nothing happened
//   flames     [{ id, x, y, z, lit() }]            every fire (the camp's)
//   cocoons    [{ id: 'c0'..'c7', holds: 'living' | 'husk' | 'old', kind, cut(), isCut, split, pos }]
//   curtains   [{ id: 'k1' | 'k2' | 'k3' (the Shroud's paths), 'w1' | 'w2' (the watch's climb), anchors: [a, b],
//                 fall(), burn(at), fallen, collider }]
//   gate       { burn(at), burnt, anchor }           the Shroud's great web
//   cage       { drop(), open(), dropped, seat }     the camp's rib cage
//   banner     { fall(), fallen }                    the Ashmaw banner
//   totems     [{ id, knock(arrow), down }]          five; when the last goes: event 'totems'
//   puffball   { burst(), isBurst }
//   target     { x, y, z, r, n, hit(arrow) -> { ring, bullseye } }   the wardens' mark on the stump
//   fire       { set(on), lit(), light }             the camp fire
//   stones     { list, set(on), shown, shore }       the mere's stepping stones
//   wire(world)   registers the anchors in world.targets and the flames in world.flames (fight-registry.js). Not
//                 called here: the fight's builder calls it, or reads the lists.
//   open()     every curtain down at once (no animation), for tests. Also ?dark=open in the address.
//   stats()
// Events: world.emit('dark', { id, what, ... }) (see dark-kit.js).
// Hooks: window.__tinywoodDark (trigger each thing by hand; see the bottom of this file).

export async function build(ctx) {
  const t0 = performance.now();
  const { world, params } = ctx;
  const K = darkKit(ctx);
  const run = (name, fn) => {
    try {
      return fn();
    } catch (e) {
      console.error(`[dark] ${name} failed:`, e);
      return null;
    }
  };
  // one batch per view, so a close view culls the rest: the west (the Shroud and the watch stand in one picture),
  // the camp, the tower, the mere, and the middle (the Moon Ring, the totems)
  const west = K.site('west'), campS = K.site('camp'), towerS = K.site('tower'), mereS = K.site('mere'), midS = K.site('mid');
  const shroud = run('shroud', () => buildShroud(ctx, K, west));
  const watch = run('watch', () => buildWatch(ctx, K, west));
  const camp = run('camp', () => buildCamp(ctx, K, campS));
  const tower = run('tower', () => buildTower(ctx, K, towerS));
  const mere = run('mere', () => buildMere(ctx, K, mereS));
  const ring = run('ring', () => buildRing(ctx, K, midS));
  run('totems', () => buildTotems(ctx, K, midS));
  for (const S of [west, campS, towerS, mereS, midS]) run(`build ${S.name}`, () => S.build());

  // flora planted before us: clear its ground cover from under our things and off the camp's floor
  run('clear', () => {
    const c = camp?.centre, r2 = camp ? (camp.radius - 0.5) ** 2 : 0;
    K.clearGround(c ? (x, z) => (x - c[0]) ** 2 + (z - c[1]) ** 2 < r2 : null);
  });

  const walkway = K.curtains.filter((c) => c.collider && c.floor !== undefined);
  const hero = () => world.actor?.pos || ctx.modules?.characters?.controls?.player?.pos || ctx.controls?.player?.pos || null;

  const api = {
    kit: K,
    anchors: K.anchors,
    flames: K.flames,
    cocoons: K.cocoons,
    curtains: K.curtains,
    totems: K.totems,
    gate: shroud?.gate || null,
    cage: camp?.cage || null,
    banner: camp?.banner || null,
    fire: camp?.fire || null,
    puffball: ring?.puffball || null,
    target: watch?.target || null,
    stones: mere?.stones || null,
    places: { shroud, watch, camp, tower, mere, ring },
    /** register everything in the fight's registries (fight-registry.js). For the fight's builder; not called here. */
    wire(w = world) {
      for (const a of K.anchors) {
        if (a.wired) continue;
        a.wired = true;
        a.onHit = (arrow) => (a.hit(arrow) === false ? undefined : a.kind === 'target' ? 'stick' : undefined);
        w.targets?.add(a);
      }
      for (const f of K.flames) {
        if (f.wired) continue;
        f.wired = true;
        w.flames?.add(f);
      }
      return { targets: K.anchors.length, flames: K.flames.length };
    },
    /** every curtain down at once, no animation (tests, the walk test) */
    open() {
      for (const c of K.curtains) {
        c.fallen = true;
        c.open();
        west.sheets.st[c.slot].z = 1;
      }
    },
    stats: () => K.stats(),
    update(dt, t) {
      // a curtain over a walkway stops only who is up on it
      if (walkway.length) {
        const p = hero();
        for (let i = 0; i < walkway.length; i++) {
          const c = walkway[i];
          if (!c.fallen) c.collider.enabled = !p || p.y > c.floor - 1.3;
        }
      }
      K.update(dt, t);
    },
  };
  if (params?.get('dark') === 'open') api.open();
  hooks(api, K);
  const st = api.stats();
  console.info(`[dark] built in ${Math.round(performance.now() - t0)} ms: ${st.draws} draws, ${Math.round(st.triangles / 1000)}k triangles, ${K.anchors.length} anchors, ${K.cocoons.length} cocoons, ${K.curtains.length} curtains, ${K.totems.length} totems`);
  return api;
}

// window.__tinywoodDark (beside __isle): trigger each thing by hand.
//   .api                         the module's return value
//   .cut(id)                     a cocoon ('c0'..'c7'); .cutAll()
//   .fall(id)                    a curtain ('k1', 'k2', 'k3', 'w1', 'w2'); .fallAll(); .burnCurtain(id)
//   .burn()                      the Shroud's gate
//   .drop()  .openCage()         the camp's cage
//   .banner()                    the banner falls
//   .knock(id)                   a totem ('totem.tower', 'totem.camp', 'totem.mere', 'totem.bridge', 'totem.ferns'); .knockAll()
//   .burst()                     the puffball
//   .hit(id, arrow)              any anchor by id, as an arrow would ({ lit: true } for a lit one)
//   .fire(on)                    the camp fire on or off
//   .stones(on)                  the mere's stepping stones up or under
//   .open()                      every curtain gone at once
//   .list()                      ids of every anchor, with its kind and whether it is still there
//   .stats()
function hooks(api, K) {
  if (typeof window === 'undefined') return;
  const by = (list, id) => list.find((o) => o.id === id);
  window.__tinywoodDark = {
    api,
    cut: (id) => by(K.cocoons, id)?.cut() ?? false,
    cutAll: () => K.cocoons.map((c) => c.cut()),
    fall: (id) => by(K.curtains, id)?.fall() ?? false,
    fallAll: () => K.curtains.map((c) => c.fall()),
    burnCurtain: (id) => by(K.curtains, id)?.burn() ?? false,
    burn: (at) => api.gate?.burn(at) ?? false,
    drop: () => api.cage?.drop() ?? false,
    openCage: () => api.cage?.open() ?? false,
    banner: () => api.banner?.fall() ?? false,
    knock: (id) => by(K.totems, id)?.knock() ?? false,
    knockAll: () => K.totems.map((t) => t.knock()),
    burst: () => api.puffball?.burst() ?? false,
    hit: (id, arrow = {}) => by(K.anchors, id)?.hit(arrow) ?? false,
    fire: (on = true) => api.fire?.set(on),
    stones: (on = true) => api.stones?.set(on),
    open: () => api.open(),
    list: () => K.anchors.map((a) => ({ id: a.id, kind: a.kind, on: a.enabled !== false, x: +a.x.toFixed(1), y: +a.y.toFixed(1), z: +a.z.toFixed(1), r: +a.r.toFixed(2) })),
    stats: () => api.stats(),
  };
}
