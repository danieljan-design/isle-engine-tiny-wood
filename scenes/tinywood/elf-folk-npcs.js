import { THREE, addTalk, TAU, angDiff } from './npcs-kit.js';
import { Follow } from '../crypt/hero-kit.js';
import { Rng } from '../../engine/noise.js';
import { buildFolkBody, FOLK_LOOKS } from './elf-folk-model.js';
import { BARRICADE, WARDEN_POSTS, POSTS, GREAT } from './hall-plan.js';

// Lanternhall's folk (the dark rework, Dec 5; STORY-gloam.md section 2, docs/tinywood/hall.md). The four mouse
// villagers are wood elves now, on the archer's humanoid build (elf-folk-model.js; npcs-mice.js and mouse-model.js
// stay on disk, unused). The hall is under siege: nobody strolls to market. They keep behind the barricade, look
// out, and tend the wounded.
//
//   Mother Alder (was the Elder; `elder`, `alder`)       the lady of the hall, a hand to the wound in her side. She
//                    stands by the hall's bench and watches the south path, and rests on the bench now and then.
//   Wick (was the lamplighter; `lamplighter`, `wick`)    the lantern keeper with his long hooked taper. He keeps
//                    by the great lantern and walks the green's lanterns one at a time, raising the taper to each.
//                    wick.relight(ids) walks to the ones that are out and lights them (for the story).
//   Bramble (was the baker; `baker`, `bramble`)          the herb-wife. She goes between the wounded on their
//                    pallets on the green, kneels and works, and looks in on Mother Alder.
//   Pip (was the kid; `kid`, `pip`)                      the squire, a bundle of arrows in his arms. He keeps
//                    watch from behind the barricade, bolts for cover at a fright, fetches arrows from the chest by
//                    the thimble and runs them to the wardens.
//   the wardens (`wardens`)                              guards with spears and leaf shields. Placeholders for the
//                    wardens the story saves: wardens.show(n) shows 0 to 4 (two at the barricade's gap by default, then the west arch and the north arch).
//
// Each is a kit hero (makeHero) driven like an npc: a Follow walks it, play() gestures, face() and lookAt() turn it.
// Talking (E): it stops, turns to the hero, gestures and raises world 'talk' { who, name, id, hero, actor }. `who` is
// the old name ('elder', 'lamplighter', 'baker', 'kid'), so everything that knew the mice still works; `name` is
// the new one.
//
// api per person: who, name, body, pos, state, gesture(name), lookAt(p), talkTo(hero), goTo(x, z) -> Promise,
// hold(on), place(x, z, yaw), sit(on, o), wake(), show(on)

const NAMES = { elder: 'alder', lamplighter: 'wick', baker: 'bramble', kid: 'pip' };

export async function buildFolk(K) {
  const { world, L } = K;
  const ctx = K.ctx;
  const S = L.SITES;
  const rng = new Rng(3131);
  const _v = new THREE.Vector3();
  const bld = () => K.modules.buildings || {};
  const hall = () => K.modules.props?.hamlet?.hall || null;
  const gY = (x, z) => K.groundY(x, z);
  const SOUTH = { x: (BARRICADE.gap[0] + BARRICADE.gap[1]) / 2, z: BARRICADE.z + 4 };
  const SE = Math.PI / 4;

  // ---- one of them: the body, its follow, its talk point, its routine
  function make(who, routine, look = FOLK_LOOKS[NAMES[who]], talk = true) {
    const body = buildFolkBody(ctx, look, { kind: who, pose: (P, B, s, h) => v.pose?.(P, B, s, h) });
    body.setActive?.(false);
    body.group.userData.npcs = true;
    const follow = new Follow(body, { stop: 0.25, runFrom: 999, patience: 1.4 });
    const v = {
      who,
      name: NAMES[who] || who,
      body,
      follow,
      lookV: new THREE.Vector3(),
      st: { mode: 'idle', t: 0, hidden: false, talk: null, hold: false, goal: null, data: {} },
      get pos() {
        return body.pos;
      },
      get state() {
        return v.st.talk ? 'talk' : v.st.hidden ? 'indoors' : v.st.mode;
      },
      gesture(name, o = {}) {
        return body.play(name, o);
      },
      lookAt(p) {
        body.lookAt(p ? new THREE.Vector3(p.x, p.y ?? body.pos.y + 1.2, p.z) : null);
        return v;
      },
      talkTo(hero) {
        v.st.talk = { hero, t: 0 };
        follow.cancel();
        v.st.walk = null;
        body.input(0, 0, false);
        if (body.sitting) body.sit(false);
        if (hero?.pos) {
          body.face(hero.pos.x, hero.pos.z);
          body.lookAt(_v.set(hero.pos.x, (hero.pos.y ?? 0) + 1.2, hero.pos.z).clone());
        }
        body.play(v.name === 'pip' || v.name === 'alder' ? 'nod' : rng.chance(0.5) ? 'wave' : 'talk', { dur: 2.2 });
        K.emit('talk', { who, name: v.name, id: `npc:${who}`, hero: hero?.kind, actor: hero, x: body.pos.x, y: body.pos.y + 1, z: body.pos.z });
        return v;
      },
      /** walk to (x, z); resolves on arrival (or when stuck) */
      goTo(x, z, o = {}) {
        return new Promise((resolve) => {
          v.st.hold = true;
          show(true);
          if (body.sitting) body.sit(false);
          v.st.goal = { x, z, resolve, face: o.face };
          follow.runFrom = o.run ? 0.8 : 999;
          follow.to(x, z);
        });
      },
      /** the story holds it (true: the routine waits; it stays where it is) or lets it go back to its day */
      hold(on = true) {
        v.st.hold = !!on;
        if (!on) v.st.goal = null;
        else if (!v.st.goal) {
          // held mid-walk: stop on the spot (the routine no longer steers, and the last input would walk on)
          follow.cancel();
          v.st.walk = null;
          body.input(0, 0, false);
        }
        return v;
      },
      place(x, z, yaw = body.facing) {
        follow.cancel();
        body.input(0, 0, false);
        body.place(x, z, yaw);
        v.st.walk = null;
        return v;
      },
      sit(on, o) {
        return body.sit(on, o);
      },
      /** up on her feet where she is (kept from the mice: the Elder slept in a chair; nobody sleeps now) */
      wake() {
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
    if (talk) v.talkIt = addTalk(K, v, { pos: new THREE.Vector3(body.pos.x, body.pos.y + 0.8, body.pos.z), r: 1.0 });
    return v;
  }

  /** walk somewhere as part of a routine: true once there */
  function walk(v, x, z, run = false) {
    const g = v.st.walk;
    if (!g || Math.abs(g.x - x) > 0.01 || Math.abs(g.z - z) > 0.01) {
      v.st.walk = { x, z };
      v.follow.runFrom = run ? 0.8 : 999;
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
  /** look at a hero who comes close, else at what they were watching */
  function mind(v, watch) {
    const near = K.heroes.nearest(v.body.pos.x, v.body.pos.z, 3.5);
    if (near) v.body.lookAt(v.lookV.set(near.hero.pos.x, (near.hero.pos.y ?? 0) + 1.2, near.hero.pos.z));
    else if (watch) v.body.lookAt(v.lookV.set(watch.x, gY(watch.x, watch.z) + 1.0, watch.z));
    else v.body.lookAt(null);
  }
  // the nearest live foe to the hall (the foe kit's list; checked twice a second, never per frame)
  const alarm = { t: 0, near: false };
  function foeNear() {
    const foes = world.foes;
    if (!foes || !foes.length) return false;
    for (let i = 0; i < foes.length; i++) {
      const f = foes[i];
      if (!f || f.dead || f.state === 'dead') continue;
      const p = f.pos || f;
      if (Math.hypot(p.x - S.green.x, p.z - S.green.z) < 14) return true;
    }
    return false;
  }

  // ---- Mother Alder: by the hall's bench, where you can see her from the default camera
  let _alderSpot = null;
  function alderSpot() {
    return _alderSpot || (_alderSpot = alderSpot0());
  }
  function alderSpot0() {
    const bench = bld().hallBench;
    if (bench) {
      const ry = bench.ry ?? 0;
      const fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry);
      return { x: bench.x + fx * 1.1 - rx * 0.6, z: bench.z + fz * 1.1 - rz * 0.6, ry: SE };
    }
    return { x: S.elder.x, z: S.elder.z, ry: S.elder.ry ?? SE };
  }
  const elder = make('elder', function (v, dt) {
    const st = v.st, body = v.body, d = st.data;
    const bench = bld().hallBench;
    d.benchT = (d.benchT ?? rng.float(50, 90)) - dt;
    if (bench && d.benchT <= 0 && !alarm.near) {
      d.onBench = !d.onBench;
      d.benchT = d.onBench ? rng.float(40, 70) : rng.float(70, 130);
      if (!d.onBench) body.sit(false);
    }
    if (alarm.near && d.onBench) {
      d.onBench = false;
      body.sit(false);
    }
    if (d.onBench && bench) {
      const bx = bench.x + Math.sin(bench.ry ?? 0) * 0.35, bz = bench.z + Math.cos(bench.ry ?? 0) * 0.35;
      if (!body.sitting && walk(v, bx, bz)) {
        body.place(bench.x, bench.z, bench.ry ?? SE);
        body.sit(true, { seat: Math.max(0, (bench.y ?? 0) - gY(bench.x, bench.z)) });
      }
      st.mode = 'bench';
      return;
    }
    const e = alderSpot();
    if (walk(v, e.x, e.z)) {
      // she watches the south path, where they came from
      const want = Math.atan2(SOUTH.x - e.x, SOUTH.z - e.z);
      if (Math.abs(angDiff(body.facing, want)) > 0.25 && !body.action) body.face(SOUTH.x, SOUTH.z);
      mind(v, null);
    }
    st.mode = 'watch';
  });

  // ---- Wick, the lantern keeper
  // props' lanterns (props-lights.js): he keeps the hall's own (ids 'hamlet.*' within reach of the green). He never
  // puts one out. When one is out he may light it (wick.relights, on by default), or the story calls wick.relight().
  function lanterns() {
    const P = K.modules.props;
    let list = P?.lanterns?.list || null;
    if (!list || !list.length) return [];
    return list
      .filter((q) => !q.clock && !q.beacon && typeof q.id === 'string' && q.id.startsWith('hamlet') && Math.hypot(q.x - S.green.x, q.z - S.green.z) < 11)
      .map((q) => ({ id: q.id, x: q.x, z: q.z, y: q.bead[1], bx: q.bead[0], bz: q.bead[2], ref: q }));
  }
  function light(l) {
    const P = K.modules.props;
    try {
      if (l.ref.state === false) {
        P.lanterns.set(l.id, true);
        K.emit('lantern', { id: l.id, on: true, x: l.x, y: l.y, z: l.z, by: 'lamplighter' });
      }
    } catch (e) {
      console.error('[npcs] wick: lantern failed', e);
    }
  }
  const lamplighter = make('lamplighter', function (v, dt, h) {
    const st = v.st, body = v.body, d = st.data;
    // his taper burns from dusk to dawn
    const dark = h >= 18.5 || h < 6.5;
    if (dark !== body.flameOn) body.lit(dark);
    if (!d.job) {
      d.t = (d.t ?? rng.float(8, 20)) - dt;
      // a queued relight (the story) goes first; else, now and then, the next lantern on his round
      let l = null;
      if (d.queue && d.queue.length) l = d.queue.shift();
      else if (d.queue) {
        const done = d.queueDone;
        d.queue = d.queueDone = null;
        done?.();
      } else if (d.t <= 0) {
        const ls = lanterns();
        if (ls.length) {
          const out = v.relights ? ls.find((q) => q.ref.state === false) : null;
          d.i = ((d.i ?? -1) + 1) % ls.length;
          l = out || ls[d.i];
        }
        d.t = rng.float(35, 70);
      }
      if (l) d.job = { l, phase: 'walk', t: 0, set: false, queued: !!d.queue };
    }
    const j = d.job;
    if (j) {
      const l = j.l;
      st.mode = 'tend';
      if (j.phase === 'walk') {
        // stand by the lantern on the green's side of it
        const dx = S.green.x - l.x, dz = S.green.z - l.z, dd = Math.hypot(dx, dz) || 1;
        if (walk(v, l.x + (dx / dd) * 0.9, l.z + (dz / dd) * 0.9, j.queued)) {
          j.phase = 'reach';
          j.t = 0;
          body.face(l.bx, l.bz);
          body.play('raise', { dur: 1.8 });
        }
      } else {
        j.t += dt;
        if (j.t > 0.8 && !j.set) {
          j.set = true;
          if (j.queued || v.relights) light(l);
        }
        if (j.t > 1.9) d.job = null;
      }
      return;
    }
    // his post beside the great lantern, looking up at it now and then
    if (walk(v, POSTS.wick.x, POSTS.wick.z)) {
      if (!body.action && Math.abs(angDiff(body.facing, Math.atan2(GREAT.x - body.pos.x, GREAT.z - body.pos.z) + 0.9)) > 0.3) body.face(body.pos.x + 2, body.pos.z + 3);
      mind(v, null);
    }
    st.mode = 'post';
  });
  lamplighter.relights = true;
  /** the story: walk to these lanterns (ids; default every hall lantern that is out) and light them; a Promise */
  lamplighter.relight = (ids = null) =>
    new Promise((resolve) => {
      const ls = lanterns().filter((q) => (ids ? ids.includes(q.id) : q.ref.state === false));
      // nearest first from where he stands
      const order = [];
      let cx = lamplighter.body.pos.x, cz = lamplighter.body.pos.z;
      while (ls.length) {
        let bi = 0, bd = Infinity;
        for (let i = 0; i < ls.length; i++) {
          const dd = Math.hypot(ls[i].x - cx, ls[i].z - cz);
          if (dd < bd) {
            bd = dd;
            bi = i;
          }
        }
        const q = ls.splice(bi, 1)[0];
        order.push(q);
        cx = q.x;
        cz = q.z;
      }
      lamplighter.st.data.queue = order;
      lamplighter.st.data.queueDone = resolve;
    });

  // ---- Bramble, the herb-wife: between the wounded and Mother Alder
  const baker = make('baker', function (v, dt) {
    const st = v.st, body = v.body, d = st.data;
    const pallets = hall()?.spots?.pallets || [];
    d.wait = (d.wait ?? 0) - dt;
    if (d.wait > 0) {
      mind(v, d.watch || null);
      return;
    }
    if (d.i === undefined) d.i = 0;
    const stops = pallets.length + 1;
    const k = d.i % stops;
    if (k < pallets.length) {
      const p = pallets[k];
      st.mode = 'tend';
      if (walk(v, p.side.x, p.side.z)) {
        body.face(p.x, p.z);
        body.lookAt(null);
        body.play('tend', { dur: rng.float(4, 6.5) });
        d.wait = rng.float(7, 11);
        d.watch = null;
        d.i++;
      }
    } else {
      // a word with Mother Alder: at her side, a look at the wound
      const e = elder.body.pos;
      st.mode = 'alder';
      if (walk(v, e.x - 0.9, e.z + 0.5)) {
        body.face(e.x, e.z);
        body.play(rng.chance(0.5) ? 'talk' : 'pat', { dur: 2.2 });
        d.wait = rng.float(5, 9);
        d.watch = e;
        d.i++;
      }
    }
  });

  // ---- Pip, the squire: the watch behind the barricade, the arrow run
  const kid = make('kid', function (v, dt) {
    const st = v.st, body = v.body, d = st.data;
    d.wait = (d.wait ?? 0) - dt;
    if (d.step === undefined) d.step = 0;
    // a fright (a foe near the hall, or just his nerves): he bolts for cover behind the stalls
    if (d.mode !== 'hide' && (alarm.near ? !d.hid : d.wait <= 0 && d.mode === 'spook')) {
      d.mode = 'hide';
      d.hid = true;
      body.play('flinch', { dur: 0.9 });
      d.wait = 0.7;
      return;
    }
    if (!alarm.near) d.hid = false;
    if (d.mode === 'hide') {
      st.mode = 'hide';
      if (d.wait > 0) return;
      if (!d.there && walk(v, POSTS.pipHide.x, POSTS.pipHide.z, true)) {
        d.there = true;
        body.face(SOUTH.x, SOUTH.z);
        d.wait = alarm.near ? 3 : rng.float(3, 6);
        return;
      }
      if (d.there && d.wait <= 0 && !alarm.near) {
        d.there = false;
        d.mode = 'back';
      }
      return;
    }
    if (d.wait > 0) {
      mind(v, d.mode === 'watch' || d.mode === 'spook' ? SOUTH : null);
      return;
    }
    if (d.mode === 'fetch') {
      // to the chest of arrows by the thimble, then at a run to the wardens with them
      st.mode = 'fetch';
      const c = hall()?.spots?.crate;
      if (!c || walk(v, c.stand.x, c.stand.z, true)) {
        if (c) body.face(c.x, c.z);
        body.play('nod', { dur: 0.8 });
        d.wait = 1.6;
        d.mode = 'carry';
      }
      return;
    }
    if (d.mode === 'carry') {
      st.mode = 'carry';
      const w = WARDEN_POSTS[d.step % 2];
      if (walk(v, w.x + (d.step % 2 ? 0.7 : -0.7), w.z - 0.75, true)) {
        body.face(w.x, w.z);
        body.play('nod', { dur: 0.8 });
        d.wait = 2.2;
        d.mode = 'back';
      }
      return;
    }
    // his lookout: up on his toes behind the stakes, peering south
    st.mode = 'watch';
    if (walk(v, POSTS.pipLookout.x, POSTS.pipLookout.z, d.mode === 'back')) {
      body.face(SOUTH.x, SOUTH.z);
      if (rng.chance(0.6)) body.play('scan', { dur: 3.2 });
      d.wait = rng.float(8, 15);
      d.step++;
      d.mode = d.step % 3 === 0 ? 'fetch' : rng.chance(0.35) ? 'spook' : 'watch';
    }
  });

  const mice = [elder, lamplighter, baker, kid];
  mice.forEach((v, i) => (v.lodSeed = i & 1));
  // starting places (the routines walk them on from there)
  {
    const e = alderSpot();
    elder.place(e.x, e.z, Math.atan2(SOUTH.x - e.x, SOUTH.z - e.z));
    elder.daySpot = e;
    lamplighter.place(POSTS.wick.x, POSTS.wick.z, SE);
    const p = hall()?.spots?.pallets?.[0];
    if (p) baker.place(p.side.x, p.side.z, Math.atan2(p.x - p.side.x, p.z - p.side.z));
    else baker.place(e.x - 1.5, e.z + 1.2, SE);
    kid.place(POSTS.pipLookout.x, POSTS.pipLookout.z, POSTS.pipLookout.ry);
    kid.st.data.mode = 'watch';
    kid.st.data.wait = 6;
  }

  // ---- the wardens at the barricade (placeholders for the ones the story saves)
  const guards = WARDEN_POSTS.map((p, i) => {
    const v = make(`warden${i + 1}`, function (g, dt) {
      const d = g.st.data;
      d.t = (d.t ?? rng.float(6, 20)) - dt;
      const post = g.post;
      if (Math.hypot(g.body.pos.x - post.x, g.body.pos.z - post.z) > 0.4) {
        walk(g, post.x, post.z);
        return;
      }
      if (d.t <= 0) {
        d.t = rng.float(14, 34);
        // a shift of the feet and a long look down the path
        g.body.face(post.x + Math.sin(post.ry + rng.float(-0.4, 0.4)) * 4, post.z + Math.cos(post.ry + rng.float(-0.4, 0.4)) * 4);
        if (rng.chance(0.5)) g.body.play('scan', { dur: 3.4 });
      }
      mind(g, null);
      g.st.mode = 'guard';
    }, FOLK_LOOKS.warden, false);
    v.name = `warden${i + 1}`;
    v.post = { ...p };
    v.place(p.x, p.z, p.ry);
    v.lodSeed = i & 1;
    return v;
  });
  const wardens = {
    list: guards,
    shown: 0,
    /** show the first n wardens (0 to 4): two at the barricade's gap, then the west arch, then the north arch */
    show(n = 2) {
      n = Math.max(0, Math.min(guards.length, Math.round(n)));
      guards.forEach((g, i) => {
        const on = i < n;
        if (on && g.st.hidden) g.place(g.post.x, g.post.z, g.post.ry);
        g.show(on);
      });
      wardens.shown = n;
      return n;
    },
    /** move warden i's post (the story walks a saved warden home to it) */
    post(i, x, z, ry) {
      const g = guards[i];
      if (!g) return null;
      g.post.x = x;
      g.post.z = z;
      if (ry !== undefined) g.post.ry = ry;
      return g;
    },
  };
  wardens.show(2);

  const all = [...mice, ...guards];
  function update(dt) {
    K.dt = dt;
    const h = K.env.hour;
    alarm.t -= dt;
    if (alarm.t <= 0) {
      alarm.t = 0.5;
      alarm.near = foeNear();
    }
    for (const v of all) {
      const st = v.st;
      if (st.hidden) continue;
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
      // far off the view and not on the move, one of them steps a third as often (its routine still runs)
      v.skip = (v.skip || 0) + 1;
      const idle = !v.st.walk && !v.st.goal && !v.st.talk;
      const inView = K.inView(v.body.pos.x, v.body.pos.z, 8);
      if (!idle || v.skip >= 3 || inView) {
        v.body.update(dt * (idle && !inView ? v.skip : 1));
        v.skip = 0;
      }
    }
  }
  function draw() {
    for (const v of all) {
      const b = v.body;
      if (v.st.hidden) continue;
      const vis = K.inView(b.pos.x, b.pos.z, 4);
      if (vis !== b.shown) b.show(vis);
      // (zoomed out, under ppu 9, each is posed every other frame)
      if (vis && (K.rig.ppu >= 9 || ((K.frame + v.lodSeed) & 1) === 0 || !v.drawn)) {
        b.draw();
        v.drawn = true;
      }
      if (v.talkIt) {
        v.talkIt.pos.set(b.pos.x, b.pos.y + 0.8, b.pos.z);
        v.talkIt.enabled = !v.st.hidden;
      }
    }
  }
  return {
    // the old names (the rest of the world's) and the new
    cast: { elder, lamplighter, baker, kid, mice, alder: elder, wick: lamplighter, bramble: baker, pip: kid, folk: mice, wardens },
    update,
    draw,
  };
}
