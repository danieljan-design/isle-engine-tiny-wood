import { THREE, addTalk, TAU, clamp, lerp, smooth, sstep, angDiff, headingTo, wob } from './npcs-kit.js';
import { Follow } from '../crypt/hero-kit.js';
import { Rng } from '../../engine/noise.js';

// The hamlet's mice (DESIGN.md section 5): the Elder and three villagers, all on the mouse builder's shared body
// (mouse-model.js buildMouseBody, docs/tinywood/heroes.md section 8), each with its own clothes, size and day:
//
//   the Elder        an old grey mouse in a patched shawl and skirt, dew-drop spectacles, a walking stick. By day by
//                    the hall's door (now and then a sit on the hall's bench), at dusk by the green's thimble, at night
//                    asleep in her armchair in the hall's window (buildings' elderChair).
//   the lamplighter  tall and thin, a felt coat and a little top hat, a long taper. At dusk he walks the lanterns and
//                    lights each one (his taper's flame lit), at dawn he walks them again and snuffs them; by day he
//                    sits on his stoop by the honey cottages; at night he is home.
//   the baker        round, a floury apron and cap. By day he carries seed loaves from the hall to the market stall and
//                    goes back for the next; in the evening and at night he is in the hall.
//   the kid          a little russet mouse in a scarf. Runs about the green, chases the beetles (life's alarm makes
//                    them hop), follows a hero about for a bit when one comes by; at dusk plays by the Elder; home at
//                    night.
//
// Each is a kit hero (makeHero) driven like an NPC: a Follow walks it, play() gestures, face() and lookAt() turn it.
// Talking (E): it stops, turns to the hero, gestures and raises world 'talk' { who, id, hero, actor }.
//
// api per mouse: who, body (the kit hero), pos, state, gesture(name), lookAt(p), talkTo(hero), goTo(x, z) -> Promise,
// hold(on) (the story holds it where it is: the routine waits), place(x, z, yaw), sit(on, o), wake() (up out of a
// sit or the Elder's armchair, where it is)

// (the clothes are the lead's WARDROBE in characters.js; the walks and idles are theirs)
const OUTFITS = {
  elder: { kind: 'elder', fur: 'grey', wear: ['dress', 'shawl'], cloth: 'oat', cloth2: 'lavender', spectacles: true, hold: 'stick', size: 0.94, walk: 0.5, run: 0.9, idles: [['look', 2], ['wash', 0.6], ['sniff', 0.8], ['nod', 0.6]] },
  lamplighter: { kind: 'lamplighter', fur: 'dusk', wear: ['coat', 'scarf'], cloth: 'teal', cloth2: 'mustard', hat: 'tall', hatTone: 'cloth', hold: 'taper', girth: 0.82, size: 1.08, walk: 0.75, idles: [['look', 2], ['scratch', 0.8], ['yawn', 0.6]] },
  baker: { kind: 'baker', fur: 'fawn', wear: ['dress', 'apron'], cloth: 'flour', cloth2: 'rose', hat: 'cap', hatTone: 'cloth', hold: 'loaf', girth: 1.25, walk: 0.65, idles: [['look', 2], ['sniff', 1]] },
  kid: { kind: 'kid', fur: 'russet', wear: ['smock', 'scarf'], cloth: 'mustard', cloth2: 'sky', size: 0.7, walk: 0.95, run: 1.9, idles: [['look', 2], ['scratch', 1], ['wash', 1], ['sniff', 1]] },
};

export async function buildMice(K) {
  const { world, L, cond, rig } = K;
  const ctx = K.ctx;
  let model;
  try {
    model = await import('./mouse-model.js');
  } catch (e) {
    console.warn('[npcs] mice: mouse-model.js is not there yet');
    return null;
  }
  const S = L.SITES;
  const rng = new Rng(3131);
  const _v = new THREE.Vector3(), _w = new THREE.Vector3();
  const bld = () => K.modules.buildings || {};
  const gY = (x, z) => K.groundY(x, z);

  // ---- places
  const doorOf = (house) => {
    const d = bld().doors?.[house] || (Array.isArray(bld().doors) ? bld().doors.find((q) => q.house === house) : null);
    if (d && typeof d.x === 'number') return { x: d.x + Math.sin(d.ry || 0) * 0.7, z: d.z + Math.cos(d.ry || 0) * 0.7, ry: d.ry || 0 };
    const s = S[house];
    const ry = s.ry ?? Math.PI / 4;
    return { x: s.x + Math.sin(ry) * (s.r + 0.6), z: s.z + Math.cos(ry) * (s.r + 0.6), ry };
  };
  const SE = Math.PI / 4;
  const marketFront = (() => {
    const m = S.market;
    const [x, z] = L.toWorld(m, 0.4, m.d / 2 + 1.2);
    return { x, z, ry: m.ry + Math.PI };
  })();

  // ---- one villager: the body, its follow, its talk point, its routine
  function make(who, routine) {
    const body = model.buildMouseBody(ctx, OUTFITS[who], {
      kind: who,
      pose: (P, B, s, h) => v.pose?.(P, B, s, h),
    });
    body.setActive?.(false);
    body.group.userData.npcs = true;
    const follow = new Follow(body, { stop: 0.25, runFrom: who === 'kid' ? 2.5 : 999, patience: 1.4 });
    const v = {
      who,
      body,
      follow,
      st: { mode: 'idle', t: 0, hidden: false, talk: null, hold: false, goal: null, data: {} },
      get pos() {
        return body.pos;
      },
      get state() {
        return v.st.talk ? 'talk' : v.st.hidden ? 'indoors' : v.st.mode;
      },
      gesture(name, o = {}) {
        if (name === 'shrug' && !body.actions?.shrug) name = 'nod';
        return body.play(name, o);
      },
      lookAt(p) {
        body.lookAt(p ? new THREE.Vector3(p.x, p.y ?? body.pos.y + 0.9, p.z) : null);
        return v;
      },
      talkTo(hero) {
        v.st.talk = { hero, t: 0 };
        follow.cancel();
        body.input(0, 0, false);
        if (body.sitting && !v.st.data.chair) body.sit(false);
        if (hero?.pos) {
          body.face(hero.pos.x, hero.pos.z);
          body.lookAt(_v.set(hero.pos.x, (hero.pos.y ?? 0) + 0.8, hero.pos.z).clone());
        }
        body.play(rng.chance(0.5) ? 'wave' : 'talk', { dur: 2.2 });
        K.emit('talk', { who, id: `npc:${who}`, hero: hero?.kind, actor: hero, x: body.pos.x, y: body.pos.y + 1, z: body.pos.z });
        return v;
      },
      /** walk to (x, z); resolves on arrival (or when stuck) */
      goTo(x, z, o = {}) {
        return new Promise((resolve) => {
          v.st.hold = true;
          show(true);
          v.st.goal = { x, z, resolve, face: o.face };
          follow.to(x, z);
        });
      },
      /** the story holds it (true: the routine waits; it stays where it is) or lets it go back to its day */
      hold(on = true) {
        v.st.hold = !!on;
        if (!on) v.st.goal = null;
        return v;
      },
      place(x, z, yaw = body.facing) {
        body.place(x, z, yaw);
        return v;
      },
      sit(on, o) {
        return body.sit(on, o);
      },
      /** up on her feet where she is: out of a sit, out of the Elder's armchair (unpinned from its floor); the
       * routine (once not held) takes her on from there */
      wake() {
        v.st.data.chair = false;
        v.pin = null;
        if (body.sitting) body.sit(false);
        return v;
      },
      routine,
    };
    function show(on) {
      if (v.st.hidden === !on) return;
      v.st.hidden = !on;
      body.show(on);
    }
    v.show = show;
    v.talkIt = addTalk(K, v, { pos: new THREE.Vector3(body.pos.x, body.pos.y + 0.6, body.pos.z), r: 0.9 });
    return v;
  }

  /** walk somewhere as part of a routine: true once there */
  function walk(v, x, z, run = false) {
    const g = v.st.walk;
    if (!g || Math.abs(g.x - x) > 0.01 || Math.abs(g.z - z) > 0.01) {
      v.st.walk = { x, z };
      v.follow.runFrom = run ? 0.8 : v.who === 'kid' ? 2.5 : 999;
      v.follow.to(x, z);
    }
    const s = v.follow.update(K.dt || 1 / 60);
    if (s === 'arrived' || s === 'stuck' || Math.hypot(v.body.pos.x - x, v.body.pos.z - z) < 0.3) {
      v.follow.cancel();
      v.st.walk = null;
      return true;
    }
    return false;
  }
  /** go in at a door: walk there, then vanish */
  function goIn(v, door) {
    if (v.st.hidden) return true;
    if (walk(v, door.x, door.z)) {
      v.show(false);
      return true;
    }
    return false;
  }
  /** come out at a door (placed there, shown) */
  function comeOut(v, door) {
    if (!v.st.hidden) return;
    v.body.place(door.x, door.z, door.ry);
    v.show(true);
  }

  // ---- the Elder
  // her day spot: by the hall, in front of its bench on the east side (the plan's SITES.elder and the hall's door sit
  // behind the parasol lookout from the default camera, so she waits where you can see her); SITES.elder without one
  function elderDaySpot() {
    const bench = bld().hallBench;
    if (bench) {
      const ry = bench.ry ?? 0;
      const fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry);
      return { x: bench.x + fx * 1.1 - rx * 0.6, z: bench.z + fz * 1.1 - rz * 0.6, ry: SE };
    }
    return { x: S.elder.x, z: S.elder.z, ry: S.elder.ry ?? SE };
  }
  const elder = make('elder', function (v, dt, h) {
    const st = v.st, body = v.body;
    const chair = bld().elderChair;
    const bench = bld().hallBench;
    const door = doorOf('hall');
    const night = h >= 21.3 || h < 6.2;
    const dusk = h >= 18.4 && h < 21.3;
    if (night) {
      // to the hall's door, in, and into her armchair in the window, asleep
      if (!st.data.chair) {
        if (body.sitting) body.sit(false);
        if (goIn(v, door) && chair) {
          // into the armchair in the window: her feet pinned to the little room's floor (the cap above is a surface
          // the bee lands on, so the ground lookup would put her on the roof)
          st.data.chair = true;
          const floor = (chair.y ?? gY(chair.x, chair.z) + 0.55) - 0.55;
          body.place(chair.x, chair.z, chair.ry ?? SE);
          v.pin = { y: floor };
          body.sit(true, { seat: 0.5, sleep: true });
          v.show(true);
        }
      }
      st.mode = 'night';
      return;
    }
    if (st.data.chair) {
      // morning: up out of the chair and out of the door
      st.data.chair = false;
      v.pin = null;
      body.sit(false);
      v.show(false);
      comeOut(v, door);
    }
    comeOut(v, door);
    if (dusk) {
      const b = S.butt;
      const spot = { x: b.x + 1.1, z: b.z + 0.9 };
      if (body.sitting) body.sit(false);
      if (walk(v, spot.x, spot.z)) body.face(b.x + 4, b.z + 4);
      st.mode = 'dusk';
      return;
    }
    // day: her spot by the hall's door, a sit on the bench now and then
    st.data.benchT = (st.data.benchT ?? rng.float(40, 80)) - dt;
    if (bench && st.data.benchT <= 0) {
      st.data.onBench = !st.data.onBench;
      st.data.benchT = st.data.onBench ? rng.float(50, 90) : rng.float(70, 140);
      if (!st.data.onBench) body.sit(false);
    }
    if (st.data.onBench && bench) {
      const bx = bench.x + Math.sin(bench.ry ?? 0) * 0.35, bz = bench.z + Math.cos(bench.ry ?? 0) * 0.35;
      if (!body.sitting && walk(v, bx, bz)) {
        body.place(bench.x, bench.z, bench.ry ?? SE);
        body.sit(true, { seat: Math.max(0, (bench.y ?? 0) - gY(bench.x, bench.z)) });
      }
      st.mode = 'bench';
      return;
    }
    const e = elderDaySpot();
    if (walk(v, e.x, e.z)) {
      if (Math.abs(angDiff(body.facing, e.ry)) > 0.2 && !body.action) body.face(e.x + Math.sin(e.ry) * 3, e.z + Math.cos(e.ry) * 3);
    }
    st.mode = 'day';
  });

  // ---- the lamplighter
  // props' lanterns (props-lights.js: list [{ id, x, y, z, bead, clock, area, state }], set(id, true | false | 'auto')):
  // he keeps the hamlet's own (ids 'hamlet.*'; the clock lanterns are the story's). At dusk they go out and he lights
  // them one by one (true); at dawn he snuffs them (false); after his rounds, or whenever the clock jumps past one,
  // the ones he touched go back to 'auto' (the engine's night lights), so the hamlet is never left dark.
  const touched = new Set();
  function lanterns() {
    const P = K.modules.props;
    let list = P?.lanterns?.list || null;
    if (list && !Array.isArray(list)) list = Object.values(list);
    if (list && list.length) {
      return list
        .filter((q) => !q.clock && (typeof q.id !== 'string' || q.id.startsWith('hamlet')))
        .map((q) => {
          const b = Array.isArray(q.bead) ? { x: q.bead[0], y: q.bead[1], z: q.bead[2] } : { x: q.x, y: (q.y ?? gY(q.x, q.z)) + 1.6, z: q.z };
          return { id: q.id, x: q.x, z: q.z, y: b.y, bx: b.x, bz: b.z, ref: q };
        })
        .filter((q) => Number.isFinite(q.x) && Number.isFinite(q.z) && Math.hypot(q.x - S.hamlet.x, q.z - S.hamlet.z) < 22);
    }
    const ls = bld().lights;
    if (Array.isArray(ls)) return ls.filter((q) => q.kind === 'lantern').map((q, i) => ({ id: null, x: q.pos[0], z: q.pos[2], y: q.pos[1], bx: q.pos[0], bz: q.pos[2], ref: q }));
    return [];
  }
  function setLantern(l, on) {
    const P = K.modules.props;
    try {
      if (l.id != null && typeof P?.lanterns?.set === 'function') {
        P.lanterns.set(l.id, on);
        if (on === 'auto') touched.delete(l.id);
        else touched.add(l.id);
      }
    } catch (e) {
      console.error('[npcs] lamplighter: lantern failed', e);
    }
    if (on !== 'auto') K.emit('lantern', { id: l.id, on, x: l.x, y: l.y, z: l.z, by: 'lamplighter' });
  }
  function restoreLanterns() {
    const P = K.modules.props;
    if (!touched.size || typeof P?.lanterns?.set !== 'function') return;
    for (const id of [...touched]) {
      try {
        P.lanterns.set(id, 'auto');
      } catch (e) {}
      touched.delete(id);
    }
  }
  const lampHome = (() => {
    const d = doorOf('honey');
    return d;
  })();
  const lamplighter = make('lamplighter', function (v, dt, h) {
    const st = v.st, body = v.body;
    const dusk = h >= 18.9 && h < 22.5;
    const dawn = h >= 5.3 && h < 9;
    // a round: light (dusk) or snuff (dawn), once each (forgotten between the two)
    const want = dusk ? 'light' : dawn ? 'snuff' : null;
    if (!want) st.data.done = null;
    if (want && st.data.done !== want && !st.data.round) {
      const ls = lanterns();
      const pts = ls.length ? ls : [{ x: S.green.x - 3, z: S.green.z - 3, y: 1.6, fake: true }, { x: S.green.x + 3, z: S.green.z - 3, y: 1.6, fake: true }, { x: S.green.x + 3, z: S.green.z + 3, y: 1.6, fake: true }, { x: S.green.x - 3, z: S.green.z + 3, y: 1.6, fake: true }];
      // the nearest-first walk from his door
      const order = [];
      let cx = lampHome.x, cz = lampHome.z;
      const left = pts.slice();
      while (left.length) {
        let bi = 0, bd = Infinity;
        left.forEach((q, i) => {
          const d = Math.hypot(q.x - cx, q.z - cz);
          if (d < bd) {
            bd = d;
            bi = i;
          }
        });
        const q = left.splice(bi, 1)[0];
        order.push(q);
        cx = q.x;
        cz = q.z;
      }
      st.data.round = { kind: want, list: order, i: 0, t: 0, phase: 'walk' };
      // at dusk the hamlet's lanterns wait dark for him
      if (want === 'light') for (const q of order) if (!q.fake) setLantern(q, false);
      comeOut(v, lampHome);
      if (body.sitting) body.sit(false);
      if (want === 'light') body.lit(true);
    }
    const r = st.data.round;
    // a jump of the clock out of the round's hours ends it (his lanterns back to the night's own)
    if (r && !want) {
      st.data.round = null;
      body.lit(false);
      restoreLanterns();
    } else if (!r && !want) restoreLanterns();
    if (st.data.round) {
      st.mode = r.kind;
      if (r.i >= r.list.length) {
        st.data.round = null;
        st.data.done = r.kind;
        body.lit(false);
        return;
      }
      const l = r.list[r.i];
      // stand by the lantern on its near side, face it, raise the taper to the bead
      const dx = body.pos.x - l.x, dz = body.pos.z - l.z, d = Math.hypot(dx, dz) || 1;
      const sx = l.x + (dx / d) * 0.95, sz = l.z + (dz / d) * 0.95;
      if (r.phase === 'walk') {
        if (walk(v, sx, sz)) {
          r.phase = 'reach';
          r.t = 0;
          body.face(l.x, l.z);
          body.play('point', { at: new THREE.Vector3(l.bx, l.y, l.bz), dur: 1.6 });
        }
      } else {
        r.t += dt;
        if (r.t > 0.8 && !r.set) {
          r.set = true;
          if (!l.fake) setLantern(l, r.kind === 'light');
        }
        if (r.t > 1.7) {
          r.i++;
          r.phase = 'walk';
          r.set = false;
        }
      }
      return;
    }
    if (dusk || h >= 22.5 || h < 5.3) {
      // the round is done: home
      goIn(v, lampHome);
      st.mode = 'home';
      return;
    }
    comeOut(v, lampHome);
    // by day: a sit on his stoop, now and then a stroll to the market and back
    st.data.strollT = (st.data.strollT ?? rng.float(60, 120)) - dt;
    if (st.data.strollT <= 0) {
      st.data.strolling = !st.data.strolling;
      st.data.strollT = st.data.strolling ? 40 : rng.float(80, 160);
      if (st.data.strolling) body.sit(false);
    }
    if (st.data.strolling) {
      if (walk(v, marketFront.x - 1.6, marketFront.z + 0.6)) body.face(S.market.x, S.market.z);
      st.mode = 'stroll';
      return;
    }
    const stoop = { x: lampHome.x + Math.sin(lampHome.ry) * 0.5 + Math.cos(lampHome.ry) * 0.9, z: lampHome.z + Math.cos(lampHome.ry) * 0.5 - Math.sin(lampHome.ry) * 0.9 };
    if (!body.sitting && walk(v, stoop.x, stoop.z)) {
      body.place(stoop.x, stoop.z, lampHome.ry);
      body.sit(true, { seat: 0.22 });
    }
    st.mode = 'stoop';
  });

  // ---- the baker
  const baker = make('baker', function (v, dt, h) {
    const st = v.st, body = v.body;
    const door = doorOf('hall');
    const day = h >= 7 && h < 18.6;
    if (!day) {
      if (goIn(v, door)) st.data.loaf = true;
      st.mode = 'hall';
      return;
    }
    comeOut(v, door);
    if (st.data.loaf === undefined) st.data.loaf = true;
    st.data.waitT = (st.data.waitT ?? 0) - dt;
    if (st.data.waitT > 0) return;
    if (st.data.loaf) {
      // to the market with a loaf, set it on the stall
      st.mode = 'carry';
      if (walk(v, marketFront.x, marketFront.z)) {
        body.face(S.market.x, S.market.z);
        body.play('pat', { dur: 1.2 });
        st.data.loaf = false;
        st.data.waitT = rng.float(3, 7);
        K.emit('baker', { what: 'loaf', x: S.market.x, z: S.market.z });
      }
    } else {
      // back to the hall for the next (a short wait inside the door)
      st.mode = 'fetch';
      if (walk(v, door.x, door.z)) {
        st.data.loaf = true;
        st.data.waitT = rng.float(6, 14);
        body.face(door.x + Math.sin(door.ry) * 3, door.z + Math.cos(door.ry) * 3);
      }
    }
  });
  // the loaf shows only while he carries one; empty handed, his arms swing as he walks
  baker.pose = (P, B, s) => {
    if (baker.st.data.loaf !== false) return;
    if (B.item !== undefined) P.s(B.item, 0.001, 0.001, 0.001);
    for (const n of ['armL', 'armR', 'foreL', 'foreR']) P.zero(B[n]);
    const m = s.moveK, c1 = Math.cos(s.phase * TAU);
    P.r(B.armL, 0.34 * c1 * m, 0, 0.12);
    P.r(B.armR, -0.34 * c1 * m, 0, -0.12);
    P.r(B.foreL, -0.2 - 0.25 * Math.max(0, -c1) * m, 0, 0);
    P.r(B.foreR, -0.2 - 0.25 * Math.max(0, c1) * m, 0, 0);
  };

  // ---- the kid
  const kid = make('kid', function (v, dt, h) {
    const st = v.st, body = v.body;
    const door = doorOf('honey');
    const day = h >= 7.5 && h < 19;
    const dusk = h >= 19 && h < 21;
    if (!day && !dusk) {
      goIn(v, door);
      st.mode = 'home';
      return;
    }
    comeOut(v, door);
    const d = st.data;
    d.t = (d.t ?? 0) + dt;
    // a hero walking by: follow them for a bit
    const near = K.heroes.nearest(body.pos.x, body.pos.z, 5);
    if (day && near && K.heroes.speedOf(near.hero) > 0.6 && !d.follow && (d.followCool ?? 0) <= 0 && d.mode !== 'chase') {
      d.follow = { hero: near.hero, t: rng.float(14, 24) };
    }
    d.followCool = Math.max(0, (d.followCool ?? 0) - dt);
    if (d.follow) {
      const hp = d.follow.hero.pos;
      d.follow.t -= dt;
      st.mode = 'follow';
      const dd = Math.hypot(hp.x - body.pos.x, hp.z - body.pos.z);
      if (dd > 1.8) walk(v, hp.x - (hp.x - body.pos.x) / dd * 1.4, hp.z - (hp.z - body.pos.z) / dd * 1.4, dd > 4);
      else {
        v.follow.cancel();
        v.st.walk = null;
        body.face(hp.x, hp.z);
      }
      if (d.follow.t <= 0 || dd > 16) {
        d.follow = null;
        d.followCool = 60;
      }
      return;
    }
    if (dusk) {
      // plays by the Elder at the thimble
      const b = S.butt;
      if (!d.duskPt || walk(v, d.duskPt.x, d.duskPt.z, false)) {
        const a = rng.float(0, TAU);
        d.duskPt = { x: b.x + 1.2 + Math.cos(a) * 2, z: b.z + 1.0 + Math.sin(a) * 2 };
      }
      st.mode = 'dusk';
      return;
    }
    // chase a beetle now and then
    const beetles = K.modules.life?.beetles?.list;
    if (d.mode === 'chase') {
      const b = d.beetle;
      if (!b || d.t > 40 || d.hits >= d.want) {
        d.mode = 'play';
        d.t = 0;
        d.pt = null;
      } else {
        st.mode = 'chase';
        const bp = b.pos || b;
        if (walk(v, bp.x, bp.z, true) || Math.hypot(bp.x - body.pos.x, bp.z - body.pos.z) < 1.8) {
          try {
            K.modules.life?.alarm?.(body.pos.x, body.pos.z, 3);
          } catch (e) {}
          d.hits++;
          v.follow.cancel();
          v.st.walk = null;
          body.play('laugh', { dur: 1.4 });
          d.t = 0;
        }
        return;
      }
    }
    if (d.mode !== 'chase' && beetles?.length && d.t > (d.chaseT ?? (d.chaseT = rng.float(30, 70)))) {
      let best = null, bd = 26;
      for (const b of beetles) {
        const bp = b.pos || b;
        const dd = Math.hypot(bp.x - body.pos.x, bp.z - body.pos.z);
        if (dd < bd && b.state !== 'fly') {
          bd = dd;
          best = b;
        }
      }
      d.chaseT = rng.float(60, 120);
      if (best) {
        d.mode = 'chase';
        d.beetle = best;
        d.hits = 0;
        d.want = rng.int(2, 4);
        d.t = 0;
        return;
      }
    }
    // play on the green: run to a spot, look about, again
    st.mode = 'play';
    d.mode = 'play';
    if (!d.pt) {
      const g = S.green;
      const a = rng.float(0, TAU), r = rng.float(1.5, 5.5);
      d.pt = { x: g.x + Math.cos(a) * r, z: g.z + Math.sin(a) * r, run: rng.chance(0.6) };
      d.wait = 0;
    }
    if (d.wait > 0) {
      d.wait -= dt;
      if (d.wait <= 0) d.pt = null;
    } else if (walk(v, d.pt.x, d.pt.z, d.pt.run)) d.wait = rng.float(1.5, 5);
  });

  const mice = [elder, lamplighter, baker, kid];
  mice.forEach((v, i) => (v.lodSeed = i & 1));
  // starting places (the routine walks them on from there)
  {
    const e = elderDaySpot();
    elder.place(e.x, e.z, e.ry);
    elder.daySpot = e;
  }
  lamplighter.place(lampHome.x + 0.8, lampHome.z + 0.6, lampHome.ry);
  baker.place(marketFront.x - 0.8, marketFront.z - 0.5, SE);
  kid.place(S.green.x + 2, S.green.z + 1.5, SE);

  function update(dt) {
    K.dt = dt;
    const h = K.env.hour;
    for (const v of mice) {
      const st = v.st;
      st.t += dt;
      if (st.talk) {
        st.talk.t += dt;
        const hp = st.talk.hero?.pos;
        if (st.talk.t > 10 || !hp || Math.hypot(hp.x - v.body.pos.x, hp.z - v.body.pos.z) > 6.5) {
          st.talk = null;
          v.body.lookAt(null);
        } else if (st.talk.t > 2.4 && !v.body.action && Math.random() < dt * 0.3) v.body.play('talk', { dur: 2 });
      } else if (st.goal) {
        const s = v.follow.update(dt);
        if (s === 'arrived' || s === 'stuck') {
          const g = st.goal;
          st.goal = null;
          if (g.face) v.body.face(g.face.x, g.face.z);
          g.resolve?.();
        }
      } else if (!st.hold) {
        try {
          v.routine(v, dt, h);
        } catch (e) {
          console.error(`[npcs] ${v.who} routine failed:`, e);
          v.routine = () => {};
        }
      }
      // far off the view and not on the move, a mouse steps a third as often (its routine still runs)
      v.skip = (v.skip || 0) + 1;
      const idle = !v.st.walk && !v.st.goal && !v.st.talk;
      if (!idle || v.skip >= 3 || K.inView(v.body.pos.x, v.body.pos.z, 8)) {
        v.body.update(dt * (idle && !K.inView(v.body.pos.x, v.body.pos.z, 8) ? v.skip : 1));
        v.skip = 0;
      }
      if (v.pin) {
        v.body.mover.y = v.body.pos.y = v.pin.y;
        v.body.mover.vy = 0;
        v.body.mover.air = null;
      }
    }
  }
  function draw() {
    for (const v of mice) {
      const b = v.body;
      if (v.st.hidden) continue;
      const vis = K.inView(b.pos.x, b.pos.z, 4);
      if (vis !== b.shown) b.show(vis);
      // (zoomed out, under ppu 9, each mouse is posed every other frame)
      if (vis && (rig.ppu >= 9 || ((K.frame + v.lodSeed) & 1) === 0 || !v.drawn)) {
        b.draw();
        v.drawn = true;
      }
      v.talkIt.pos.set(b.pos.x, b.pos.y + 0.6, b.pos.z);
      v.talkIt.enabled = !v.st.hidden && !(v.who === 'elder' && v.st.data.chair);
    }
  }
  return {
    cast: { elder, lamplighter, baker, kid, mice },
    update,
    draw,
  };
}
