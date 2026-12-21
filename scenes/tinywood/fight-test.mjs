#!/usr/bin/env node
// Tiny Wood's fight test (the dark rework, Dec 4; docs/tinywood/fight.md). In headless Chrome, with the world held
// and stepped by hand: it puts each kind of foe in front of the archer and has her shoot (the same call Q makes)
// until it dies, tries the weak spots, the lit arrow, the shootable targets, the quiver, the real Q key (a tap and a
// hold), then lets hunters at her until she falls and checks she wakes at the checkpoint with the fight reset. Then
// the world's own things: a plain arrow cuts a web curtain down, a lit arrow lights a beacon and burns the Shroud's
// great web. Then (Dec 7) line of sight through a house, and the two bosses: each killed the intended way, and each
// reset when she dies. Prints pass or fail per check.
//
//   node scenes/tinywood/fight-test.mjs                 (dev server on 5193: python3 tools/serve.py)
//   node scenes/tinywood/fight-test.mjs --port 5301 --q "hour=22"
//   node scenes/tinywood/fight-test.mjs --only boss      (just line of sight and the bosses)
//
// Writes exports/review/tinywood/fight-test.json. Exit code 1 when a check fails.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../tools/cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const PORT = opt('port', process.env.ISLE_PORT || '5193');
const Q = opt('q', 'hour=22');
const ONLY = opt('only', null); // --only boss: just line of sight and the bosses; --only left: the entrances and the bow's rules

// what runs in the page: one function per check, each returns a plain record
const PAGE = `(() => {
  const T = __tinywood, F = __tinywoodFoes, app = __isle.app, world = app.world;
  const elf = T.hero('elf');
  const SPOT = { x: 24.2, z: -3.2, yaw: 163 }; // open ground on the meadow trail
  const ev = [];
  let resetSnap = null, wakeSnap = null, lastPower = null;
  world.on((t, d) => {
    if (t === 'arrow' && d.phase === 'loose') lastPower = d.power;
    if (t === 'respawn') wakeSnap = { hearts: T.hearts(), quiver: T.quiver().n, x: d.x, z: d.z };
    if (t === 'foe' && d.phase === 'reset') resetSnap = { foes: F.list().map((f) => f.kind + ':' + f.state + ':' + (f.awake ? 'awake' : 'asleep')), st: F.stats() };
    if (t === 'foe' || t === 'gore' || t === 'hurt' || t === 'death' || t === 'respawn' || t === 'arrow' || t === 'slow') ev.push({ t, phase: d.phase || d.type || null, how: d.how ?? null, id: d.id ?? null, lit: d.lit ?? null, weak: d.weak ?? null, on: d.on ?? null });
  });
  const step = (s) => __isle.advance(s);
  function fresh(god = true) {
    F.clear();
    F.clearTests();
    elf.arrows.clear();
    T.refill();
    T.god(false);
    T.heal(9);
    T.god(god);
    T.place('elf', SPOT.x, SPOT.z, SPOT.yaw);
    T.checkpoint(SPOT.x, SPOT.z, SPOT.yaw);
    ev.length = 0;
    step(0.2);
  }
  const died = (id) => ev.find((e) => e.t === 'foe' && e.phase === 'die' && e.id === id) || null;
  /** she shoots (power: how far she draws; undefined a snap shot) until the foe dies or max arrows are gone */
  function shootDead(id, max, power) {
    let shots = 0;
    while (shots < max && !died(id)) {
      const f = F.api.get(id);
      if (f) elf.mover.facing = Math.atan2(f.pos.x - elf.pos.x, f.pos.z - elf.pos.z);
      T.shoot(power === undefined ? undefined : { power });
      shots++;
      step(power === undefined ? 1.0 : 1.7);
    }
    step(0.6);
    return shots;
  }
  window.__tfight = {
    boot() {
      return { modules: (app.sceneApi.modules || []).map((m) => m.name), kinds: F.kinds(), heroes: T.heroes(), hearts: T.hearts(), quiver: T.quiver() };
    },
    /** one kind in front of her; she shoots snap shots at its body until it dies */
    kill(kind, dist, max) {
      fresh(true);
      const id = F.front(kind, dist);
      const q0 = T.quiver().n;
      const shots = shootDead(id, max);
      const d = died(id);
      const st = F.stats();
      return { kind, id, dead: !!d, how: d?.how ?? null, shots, quiver: [q0, T.quiver().n], hits: ev.filter((e) => e.t === 'arrow' && e.phase === 'hit' && e.id === id).length, bodies: st.bodies, gore: st.gore, spent: T.spent(), stuck: elf.arrows.list.filter((a) => a.on && a.foe).length, back: ev.filter((e) => e.t === 'arrow' && e.phase === 'pickup').length };
    },
    /** a full draw is aimed at the weak spot: one arrow */
    weak(kind, dist) {
      fresh(true);
      const id = F.front(kind, dist);
      const shots = shootDead(id, 3, 1);
      const d = died(id);
      step(1.5);
      const st = F.stats();
      return { kind, dead: !!d, how: d?.how ?? null, shots, gore: st.gore, types: [...new Set(ev.filter((e) => e.t === 'gore').map((e) => e.phase))] };
    },
    /** walking over a spent arrow takes it back; refill fills the quiver */
    quiver() {
      fresh(true);
      const q0 = T.quiver().n;
      T.shoot();
      step(2.5);
      const q1 = T.quiver().n;
      const a = elf.arrows.list.find((x) => x.on && x.state !== 'fly');
      let q2 = q1, at = null;
      if (a) {
        at = [+a.pos.x.toFixed(2), +a.pos.z.toFixed(2), a.state];
        T.place('elf', a.pos.x, a.pos.z, 0);
        step(0.8);
        q2 = T.quiver().n;
      }
      for (let i = 0; i < 3; i++) {
        T.shoot();
        step(1.0);
      }
      const q3 = T.quiver().n;
      const q4 = T.refill();
      return { q0, q1, q2, q3, q4, at, pickup: ev.some((e) => e.t === 'arrow' && e.phase === 'pickup') };
    },
    /** within 2 m of a lit flame her arrow is lit; a lit arrow lights the test beacon; every target kind takes a hit */
    targets() {
      fresh(true);
      const f = elf.facing;
      const cx = elf.pos.x + Math.sin(f) * 6, cz = elf.pos.z + Math.cos(f) * 6;
      const ids = F.targets(cx, cz, { dx: Math.cos(f) * 1.5, dz: -Math.sin(f) * 1.5 });
      const mine = world.targets.list.filter((t) => String(t.id).startsWith('test:'));
      const others = world.targets.list.filter((t) => !mine.includes(t) && t.enabled !== false);
      for (const t of others) t.enabled = false;
      // unlit first: no flame near
      const out = {};
      for (const t of mine) {
        for (const o of mine) o.enabled = o === t;
        elf.mover.facing = Math.atan2(t.x - elf.pos.x, t.z - elf.pos.z);
        T.shoot({ power: 0.6 });
        step(1.6);
      }
      const cold = F.targetHits().map((t) => [t.kind, t.hits, t.litHits]);
      // now by a flame
      F.flame(elf.pos.x + 0.5, elf.pos.y + 1, elf.pos.z);
      const beacon = mine.find((t) => t.kind === 'beacon');
      for (const o of mine) o.enabled = o === beacon;
      elf.mover.facing = Math.atan2(beacon.x - elf.pos.x, beacon.z - elf.pos.z);
      T.shoot({ power: 1 });
      step(2.2);
      const litLoose = ev.some((e) => e.t === 'arrow' && e.phase === 'loose' && e.lit);
      out.cold = cold;
      out.after = F.targetHits().map((t) => [t.kind, t.hits, t.litHits, t.litUp]);
      out.litLoose = litLoose;
      out.beaconLit = !!beacon.litUp;
      for (const t of others) delete t.enabled;
      F.clearTests();
      return out;
    },
    /** an orc's torch is a flame: beside it her arrow is lit */
    torchFlame() {
      fresh(true);
      const id = F.front('torch', 1.6);
      F.pose(id);
      step(0.3);
      const near = !!elf.arrows.flameNear(elf.pos.x, elf.pos.y + 0.9, elf.pos.z);
      const flames = world.flames.list.filter((x) => x.foe).length;
      return { near, flames };
    },
    /** a hunter comes at her and she does nothing: she is hurt, she falls, she wakes at the checkpoint, the fight is back */
    death() {
      fresh(false);
      const ids = [F.front('hunter', 7), F.front('hunter', 8, { side: 2 }), F.front('hatchling', 6, { side: -2 })];
      F.wakeAll();
      let t = 0, firstHurt = null, leap = false;
      while (t < 12 && T.hearts() >= 5) {
        step(0.25);
        t += 0.25;
      }
      if (T.hearts() < 5) firstHurt = { t, hearts: T.hearts(), from: ev.find((e) => e.t === 'hurt') };
      leap = ev.some((e) => e.t === 'foe' && e.phase === 'leap');
      while (t < 90 && !ev.some((e) => e.t === 'death')) {
        step(0.25);
        t += 0.25;
      }
      const deathAt = t;
      const dead = ev.some((e) => e.t === 'death');
      const awayFrom = Math.hypot(elf.pos.x - SPOT.x, elf.pos.z - SPOT.z);
      step(2.05);
      const fade = +(document.getElementById('tw-fade')?.style.opacity || 0);
      // until she is up again, then the calm after it (no foe wakes by sight for FOE.calm seconds)
      let up = 0;
      while (up < 6 && elf.dead) {
        step(0.05);
        up += 0.05;
      }
      const upHearts = T.hearts(), upAt = +Math.hypot(elf.pos.x - SPOT.x, elf.pos.z - SPOT.z).toFixed(2);
      step(F.FOE.calm - 0.3);
      const calm = { hearts: T.hearts(), awake: F.stats().awake };
      step(4);
      const later = { hearts: T.hearts(), awake: F.stats().awake };
      const st = resetSnap?.st || F.stats();
      const list = resetSnap?.foes || [];
      return {
        firstHurt, leap, dead, deathAt, awayFrom: +awayFrom.toFixed(2), fadeMid: fade, respawn: ev.some((e) => e.t === 'respawn'), reset: ev.some((e) => e.t === 'foe' && e.phase === 'reset'),
        hearts: upHearts, wake: wakeSnap, calm, later, fromSpot: upAt, isDead: elf.dead,
        foes: list, alive: st.alive, gore: st.gore,
        fadeEnd: document.getElementById('tw-fade')?.style.display,
      };
    },
    /** the spinner's silk slows her for about 3 s */
    silk() {
      fresh(false);
      const id = F.front('spinner', 7);
      F.wakeAll();
      let t = 0;
      while (t < 8 && !ev.some((e) => e.t === 'slow' && e.on)) {
        step(0.1);
        t += 0.1;
      }
      const slowed = elf.health.slowed, t0 = t;
      F.kill(id);
      while (t < 16 && elf.health.slowed) {
        step(0.1);
        t += 0.1;
      }
      return { slowed, after: +t0.toFixed(1), lasted: +(t - t0).toFixed(1) };
    },
    /** a sneak runs to wake a sleeping brute before it fights */
    alarm() {
      fresh(true);
      const f = elf.facing;
      const sneak = F.front('sneak', 8);
      const brute = F.api.spawn('brute', elf.pos.x + Math.sin(f) * 8 + Math.cos(f) * 7, elf.pos.z + Math.cos(f) * 8 - Math.sin(f) * 7, { facing: f });
      const before = brute.awake;
      F.api.get(sneak).wake('test');
      let t = 0;
      while (t < 8 && !brute.awake) {
        step(0.2);
        t += 0.2;
      }
      return { before, woke: brute.awake, t: +t.toFixed(1), alarm: ev.some((e) => e.t === 'foe' && e.phase === 'alarm') };
    },
    /** many deaths: the bodies and the pools stay under their caps, and every foe is on land */
    caps() {
      fresh(true);
      const f = elf.facing;
      let offLand = 0;
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2, r = 3 + (i % 5);
        const x = elf.pos.x + Math.sin(a) * r, z = elf.pos.z + Math.cos(a) * r;
        if (!world.walkable(x, z)) continue;
        const foe = F.api.spawn(i % 2 ? 'sneak' : 'hunter', x, z, { keep: false, awake: true });
        step(0.1);
        if (!world.walkable(foe.pos.x, foe.pos.z)) offLand++;
        foe.die(i % 3 ? 'body' : 'weak', null);
      }
      step(3);
      const st = F.stats();
      return { bodies: st.bodies, gore: st.gore, offLand, caps: { bodies: F.FOE.bodies, pools: F.GORE.pools } };
    },
    /** a chase: foes hunt her round the hamlet for a while; none ends up off the land or inside a building */
    chase() {
      fresh(true);
      T.place('elf', 15, 16, 180);
      const ids = ['hatchling', 'hatchling', 'hunter', 'sneak', 'brute', 'torch'].map((k, i) => F.front(k, 6 + i, { side: (i - 2.5) * 1.5 }));
      F.wakeAll();
      let off = 0, inside = 0;
      const who = {};
      const pts = [[11, 20], [18, 22], [20, 12], [12, 10]];
      for (let n = 0; n < 16; n++) {
        const p = pts[n % pts.length];
        T.place('elf', p[0], p[1], 0);
        for (let k = 0; k < 8; k++) {
          step(0.25);
          for (const f of F.api.list) {
            if (!f.alive || f.air) continue;
            if (!world.walkable(f.pos.x, f.pos.z)) off++;
            for (const c of world.colliders) {
              if (c.enabled === false || c.kind === 'hero' || c.kind === 'foe' || c.r === undefined) continue;
              if (c.top !== undefined && c.top < f.pos.y) continue;
              if (Math.hypot(f.pos.x - c.x, f.pos.z - c.z) < c.r - 0.25) {
                inside++;
                who[f.kind + ':' + f.state + ':' + (c.kind || '?')] = (who[f.kind + ':' + f.state + ':' + (c.kind || '?')] || 0) + 1;
              }
            }
          }
        }
      }
      const st = F.stats();
      F.clear();
      return { alive: st.alive, off, inside, who };
    },
    /** the real key: a tap of Q is a snap shot, Q held a second and more is a full draw */
    keys() {
      fresh(true);
      // (perf pass, Dec 7) from SPOT at yaw 163 the full draw stopped on a lantern post (28.3, -16.5) after 14 m. A clear
      // 30 m line instead: from (16, -6) at yaw 98 every yaw from 90 to 106 carries 29 to 31 m on open ground
      T.place('elf', 16, -6, 98);
      step(0.2);
      const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyQ', key: 'q', bubbles: true }));
      const looses = () => ev.filter((e) => e.t === 'arrow' && e.phase === 'loose');
      const reach = () => {
        // how far the last arrow lies from her
        const a = elf.arrows.list.filter((x) => x.on).sort((p, q) => q.born - p.born)[0];
        return a ? +Math.hypot(a.pos.x - elf.pos.x, a.pos.z - elf.pos.z).toFixed(1) : 0;
      };
      key('keydown');
      step(0.1);
      key('keyup');
      step(3);
      const tap = { n: looses().length, power: +(lastPower ?? -1).toFixed(2), reach: reach() };
      key('keydown');
      step(0.9);
      const midDraw = +elf.shot.power.toFixed(2);
      step(0.6);
      const stillHeld = looses().length === tap.n;
      key('keyup');
      step(3.5);
      const hold = { n: looses().length - tap.n, power: +(lastPower ?? -1).toFixed(2), reach: reach() };
      return { tap, hold, midDraw, stillHeld, quiver: T.quiver().n };
    },
    /** a foe she killed before a checkpoint stays dead when the fight resets; one she did not comes back */
    roster() {
      fresh(true);
      const a = F.front('hatchling', 5);
      F.kill(a);
      step(0.5);
      const b = F.front('hatchling', 6, { side: 1 }); // (takes the dead one's body from the pool)
      const c = F.front('hunter', 9, { side: -2 });
      F.kill(c);
      step(0.5);
      T.checkpoint(SPOT.x, SPOT.z, SPOT.yaw);
      F.kill(b);
      step(0.5);
      F.reset();
      step(0.2);
      const st = F.stats();
      return { alive: st.alive, byKind: st.byKind, bodies: st.bodies, roster: st.roster };
    },
    /** she takes fire from a flame and her lit arrow lights the green's beacon; a lit beacon is a flame itself */
    beacon() {
      fresh(true);
      const lan = app.sceneApi.modules.find((m) => m.name === 'props').lanterns;
      const b = lan.get('clock.green');
      lan.set('clock.green', false);
      const tg = b.target;
      // open ground 6 m from the bowl
      let at = null;
      for (let k = 0; k < 16 && !at; k++) {
        const a = (k / 16) * Math.PI * 2, x = tg.x + Math.sin(a) * 6, z = tg.z + Math.cos(a) * 6;
        let ok = world.walkable(x, z);
        for (let s = 1; s < 6 && ok; s++) ok = !world.colliders.some((c) => c.enabled !== false && c.r > 0.6 && c !== b.collider && Math.hypot(c.x - (x + (tg.x - x) * s / 6), c.z - (z + (tg.z - z) * s / 6)) < c.r);
        if (ok) at = [x, z];
      }
      if (!at) return { ok: false, why: 'no open ground by the beacon' };
      T.place('elf', at[0], at[1], Math.atan2(tg.x - at[0], tg.z - at[1]) * 180 / Math.PI);
      step(0.2);
      const beacons = [];
      const offB = world.on((t, d) => { if (t === 'beacon') beacons.push({ id: d.id, on: d.on, by: d.by ?? null }); });
      // a plain arrow first: it must not light it
      T.shoot({ power: 1 });
      step(2.4);
      const cold = b.state === true;
      F.flame(elf.pos.x + 0.4, elf.pos.y + 1, elf.pos.z);
      T.shoot({ power: 1 });
      step(2.4);
      const lit = b.state === true;
      const litLoose = ev.some((e) => e.t === 'arrow' && e.phase === 'loose' && e.lit);
      const hit = ev.filter((e) => e.t === 'arrow' && e.phase === 'hit').map((e) => e.id);
      F.clearTests();
      // by the lit beacon her next arrow is lit with no other flame about
      T.place('elf', tg.x + (at[0] - tg.x) / 6 * 1.3, tg.z + (at[1] - tg.z) / 6 * 1.3, 0);
      step(0.2);
      const takesFire = !!elf.arrows.flameNear(elf.pos.x, elf.pos.y + 0.9, elf.pos.z);
      if (typeof offB === 'function') offB();
      lan.set('clock.green', false);
      return { ok: true, cold, lit, litLoose, hit, by: beacons.find((e) => e.on)?.by ?? null, takesFire, at };
    },
    /** a plain arrow in each anchor of a web curtain: it sags, then it falls and the way is open */
    curtain(id) {
      fresh(true);
      const D = window.__tinywoodDark?.api;
      const C = D?.curtains.find((k) => k.id === id);
      if (!C) return { ok: false, why: 'no curtain ' + id };
      if (C.fallen) return { ok: false, why: 'already down (?dark=open)' };
      const col = C.collider, A = C.anchors;
      const dx = A[1].x - A[0].x, dz = A[1].z - A[0].z, l = Math.hypot(dx, dz);
      const mx = (A[0].x + A[1].x) / 2, mz = (A[0].z + A[1].z) / 2;
      // stand on the path, 5 m back from the curtain's middle (whichever side is open ground)
      let at = null;
      for (const sgn of [1, -1]) {
        const x = mx + (-dz / l) * 5 * sgn, z = mz + (dx / l) * 5 * sgn;
        if (world.walkable(x, z) && !at) at = [x, z, sgn];
      }
      if (!at) return { ok: false, why: 'no ground in front of it' };
      T.place('elf', at[0], at[1], Math.atan2(mx - at[0], mz - at[1]) * 180 / Math.PI);
      step(0.2);
      const blockedBefore = !!(col && col.enabled !== false);
      const O = { x: 0, z: 0 };
      const cross = () => {
        // a walker stepped through its middle, 5 cm at a time: does it get to the far side
        const nx = (-dz / l) * at[2], nz = (dx / l) * at[2];
        let x = mx + nx * 1.2, z = mz + nz * 1.2;
        for (let i = 0; i < 48; i++) {
          world.move(x, z, x - nx * 0.05, z - nz * 0.05, 0.25, O);
          x = O.x;
          z = O.z;
        }
        return (x - mx) * nx + (z - mz) * nz < -0.9;
      };
      const walkBefore = cross();
      const dark = [];
      const off = world.on((t, d) => { if (t === 'dark') dark.push(d.id + ':' + d.what); });
      let shots = 0;
      const hits = [];
      const yaw = Math.atan2(mx - at[0], mz - at[1]);
      while (shots < 5 && !C.fallen) {
        const n0 = ev.length;
        elf.mover.facing = yaw; // (she faces the web's middle each time, as a player does with the stick)
        T.shoot();
        shots++;
        step(1.2);
        hits.push(ev.slice(n0).filter((e) => e.t === 'arrow' && e.phase === 'hit').map((e) => e.id ?? 'ground').join('+') || 'none');
      }
      step(1.5);
      if (typeof off === 'function') off();
      return { ok: true, id, shots, hits, fallen: C.fallen, burnt: !!C.burnt, cuts: C.cuts, floor: C.floor ?? null, blockedBefore, walkBefore, blockedAfter: !!(col && col.enabled !== false), walkAfter: cross(), dark, quiver: T.quiver().n };
    },
    /** the Shroud's great web: plain arrows do nothing to it; by the lit beacon her arrow is lit and burns it */
    gate() {
      fresh(true);
      const D = window.__tinywoodDark?.api;
      const G = D?.gate;
      if (!G) return { ok: false, why: 'no gate' };
      const lan = app.sceneApi.modules.find((m) => m.name === 'props').lanterns;
      const b = lan.get('clock.web');
      const g = G.anchor;
      // 1.3 m from the Shroud's beacon, beside it (the bowl is not in the line of fire), facing the web
      const ux = b.target.x - g.x, uz = b.target.z - g.z, ul = Math.hypot(ux, uz);
      let at = null;
      for (const r of [1.3, 1.6, 1.0]) {
        for (const turn of [1.5, -1.5, 1.1, -1.1, 2.0, -2.0]) {
          const c0 = Math.cos(turn), s0 = Math.sin(turn);
          const x = b.target.x + ((ux * c0 - uz * s0) / ul) * r, z = b.target.z + ((ux * s0 + uz * c0) / ul) * r;
          if (!at && world.walkable(x, z)) at = [x, z];
        }
      }
      if (!at) return { ok: false, why: 'no ground by the beacon' };
      const yaw = Math.atan2(g.x - at[0], g.z - at[1]) * 180 / Math.PI;
      T.place('elf', at[0], at[1], yaw);
      step(0.2);
      const dist = +Math.hypot(g.x - at[0], g.z - at[1]).toFixed(1);
      const dark = [];
      const off = world.on((t, d) => { if (t === 'dark') dark.push(d.id + ':' + d.what); });
      const face = () => { elf.mover.facing = yaw * Math.PI / 180; };
      // plain arrows, the beacon dark: nothing burns
      lan.set('clock.web', false);
      face();
      T.shoot({ power: 1 });
      step(2.4);
      const plainBurnt = G.burnt;
      const plainHits = ev.filter((e) => e.t === 'arrow' && e.phase === 'hit').map((e) => e.id ?? 'ground');
      // the beacon lit (as the story lights it): her arrows are lit now
      lan.set('clock.web', true);
      step(0.3);
      let shots = 0;
      const hits = [];
      while (shots < 3 && !G.burnt) {
        const n0 = ev.length;
        face();
        T.shoot({ power: 1 });
        shots++;
        step(2.4);
        hits.push(ev.slice(n0).filter((e) => e.t === 'arrow' && (e.phase === 'hit' || e.phase === 'loose')).map((e) => e.phase === 'loose' ? (e.lit ? 'lit' : 'plain') : (e.id ?? 'ground')).join('>'));
      }
      step(4.5);
      if (typeof off === 'function') off();
      lan.set('clock.web', false);
      return { ok: true, dist, plainBurnt, plainHits, shots, hits, burnt: G.burnt, gone: G.collider ? G.collider.enabled === false : null, dark };
    },
    /** line of sight: a house between her and a foe. It does not see her, and her arrow sticks in the house. */
    los() {
      fresh(true);
      const L = F.K.los;
      L.count;
      const houses = L.solids.filter((c) => c.kind === 'house' && c.r !== undefined).sort((a, b) => b.r - a.r);
      const others = world.targets.list.filter((t) => t.enabled !== false);
      for (const t of others) t.enabled = false;
      let out = { ok: false, why: 'no house with open ground on both sides' };
      for (const c of houses) {
        for (let k = 0; k < 16 && !out.ok; k++) {
          const a = (k / 16) * Math.PI * 2, sx = Math.sin(a), cz = Math.cos(a);
          const hx = c.x + sx * (c.r + 4.5), hz = c.z + cz * (c.r + 4.5), fx = c.x - sx * (c.r + 2.6), fz = c.z - cz * (c.r + 2.6);
          if (!world.walkable(hx, hz) || !world.walkable(fx, fz)) continue;
          const hy = world.standHeight(hx, hz), fy = world.standHeight(fx, fz);
          if (Math.abs(hy - fy) > 0.8) continue;
          const hit = L.hit(hx, hy + 1, hz, fx, fy + 0.8, fz);
          if (hit !== c) continue;
          F.clear();
          elf.arrows.clear();
          T.place('elf', hx, hz, (Math.atan2(fx - hx, fz - hz) * 180) / Math.PI);
          const id = F.spawn('brute', fx, fz, { facing: Math.atan2(hx - fx, hz - fz) });
          step(0.3);
          const f = F.api.get(id);
          const d0 = Math.hypot(f.pos.x - elf.pos.x, f.pos.z - elf.pos.z);
          const sees = f.sees(elf);
          step(1.5);
          const awake = f.awake;
          ev.length = 0;
          elf.mover.facing = Math.atan2(f.pos.x - elf.pos.x, f.pos.z - elf.pos.z);
          T.shoot({ power: 1 });
          step(2.2);
          const hits = ev.filter((e) => e.t === 'arrow' && e.phase === 'hit');
          const a1 = elf.arrows.list.find((x) => x.on && x.state !== 'fly');
          const inHouse = a1 ? Math.hypot(a1.pos.x - c.x, a1.pos.z - c.z) < c.r + 0.3 : false;
          const hp = f.hp, alive = f.alive;
          // the same two on open ground: it sees her, and the arrow lands
          F.clear();
          elf.arrows.clear();
          T.place('elf', SPOT.x, SPOT.z, SPOT.yaw);
          step(0.2);
          const id2 = F.front('brute', d0);
          step(0.1);
          const f2 = F.api.get(id2);
          const sees2 = f2.sees(elf);
          ev.length = 0;
          T.shoot({ power: 1 });
          step(2.2);
          out = { ok: true, house: [+c.x.toFixed(1), +c.z.toFixed(1), +c.r.toFixed(2)], dist: +d0.toFixed(1), sees, awake, hook: F.los(hx, hy + 1, hz, fx, fy + 0.8, fz), hits: hits.map((e) => e.id ?? 'world'), foeHits: hits.filter((e) => e.id === id).length, inHouse, hp, alive, sees2, openHit: ev.some((e) => e.t === 'arrow' && e.phase === 'hit' && e.id === id2), solids: L.count };
        }
        if (out.ok) break;
      }
      for (const t of others) t.enabled = true;
      return out;
    },
    /** Old Mother Silk, the intended way: an arrow wakes her, full draws shut her eyes, then her belly when she rears */
    mother() {
      fresh(true);
      const A = { x: 10, z: 79 };
      T.place('elf', A.x + 6.2, A.z + 6.2, 225);
      T.checkpoint(A.x + 6.2, A.z + 6.2, 225);
      const boss = [];
      const off = world.on((t, d) => {
        if (t === 'boss') boss.push(d.what + (d.what === 'eye' ? d.eye : '') + ':' + d.hp);
      });
      const id = F.spawn('mother', A.x, A.z, { facingDeg: 45 });
      step(0.4);
      const f = F.api.get(id);
      const asleep = { phase: F.mother.phase, eyes: F.mother.eyes, awake: f.awake, state: f.state };
      const face = (t) => (elf.mover.facing = Math.atan2(t.pos.x - elf.pos.x, t.pos.z - elf.pos.z));
      face(f);
      T.shoot();
      step(1.2);
      const woke = { phase: F.mother.phase, state: f.state };
      step(2.2);
      let shots = 1, refills = 0, eyeShots = 0, bellyShots = 0, broodShots = 0, rears = 0;
      while (shots < 70 && !F.mother.dead) {
        // the brood first when it is on her (snap shots), then the mother (a full draw at what is open: an eye, or the belly)
        let near = null, nd = 6;
        for (const o of F.api.list) {
          if (!o.alive || o.kind !== 'hatchling') continue;
          const d = Math.hypot(o.pos.x - elf.pos.x, o.pos.z - elf.pos.z);
          if (d < nd) {
            nd = d;
            near = o;
          }
        }
        face(near || f);
        if (T.quiver().n < 2) {
          T.refill();
          refills++;
        }
        const e0 = F.mother.eyes, b0 = F.mother.belly;
        T.shoot(near ? undefined : { power: 1 });
        shots++;
        step(near ? 0.9 : 1.6);
        if (near) broodShots++;
        else if (F.mother.eyes < e0) eyeShots++;
        else if (F.mother.belly > b0 || F.mother.dead) bellyShots++;
      }
      const eyesLeft = F.mother.eyes, belly = F.mother.belly;
      step(4);
      const st = F.stats();
      const brood = boss.filter((b) => b.startsWith('brood')).length;
      rears = boss.filter((b) => b.startsWith('rear')).length;
      // dead is dead: a reset of the fight does not bring her back, and her flood is still there
      F.reset();
      step(0.3);
      const st2 = F.stats();
      const after = { dead: F.mother.dead, alive: st2.alive, bodies: st2.bodies, flood: st2.gore.flood };
      if (typeof off === 'function') off();
      return { asleep, woke, dead: F.mother.dead, phase: F.mother.phase, shots, eyeShots, bellyShots, broodShots, refills, eyesLeft, belly, brood, rears, boss, flood: st.gore.flood, bodies: st.bodies, alive: st.alive, after };
    },
    /** she walks into the arena and the mother wakes; she dies there and the fight is reset: the mother whole and asleep */
    motherReset() {
      fresh(false);
      const A = { x: 10, z: 79 };
      T.god(true);
      T.place('elf', A.x + 9.5, A.z + 9.5, 225);
      T.checkpoint(A.x + 9.5, A.z + 9.5, 225);
      const id = F.spawn('mother', A.x, A.z, { facingDeg: 45 });
      step(1.0);
      const far = { phase: F.mother.phase };
      T.place('elf', A.x + 4.6, A.z + 4.6, 225);
      step(2.6);
      const near = { phase: F.mother.phase, state: F.api.get(id)?.state };
      const shut = F.mother.test.shut(3);
      step(6);
      const mid = { eyes: F.mother.eyes, hp: F.mother.hp, brood: F.stats().byKind.hatchling || 0 };
      T.god(false);
      wakeSnap = null;
      let hurtBy = null;
      const off = world.on((t, d) => {
        if (t === 'hurt' && !hurtBy) hurtBy = d.from;
      });
      // she stands under the fangs until she falls
      let t = 0;
      while (!elf.dead && t < 30) {
        T.place('elf', A.x + 2.6, A.z + 2.6, 225);
        step(0.5);
        t += 0.5;
      }
      const died = !!elf.dead;
      for (let i = 0; i < 80 && !wakeSnap; i++) step(0.25);
      step(1.0);
      const m = F.mother.foe;
      const st = F.stats();
      if (typeof off === 'function') off();
      T.god(true);
      return { far, near, shut, mid, died, after: t, hurtBy, respawn: !!wakeSnap, back: m ? { alive: m.alive, awake: m.awake, state: m.state, phase: F.mother.phase, eyes: F.mother.eyes, hp: F.mother.hp, at: [+m.pos.x.toFixed(1), +m.pos.z.toFixed(1)] } : null, hatchlings: st.byKind.hatchling || 0, flood: st.gore.flood };
    },
    /** Skarn on his beetle, the intended way: full draws at his head when his guard is down (the beetle has run past
     * or is stunned). The shell turns arrows, his blade turns one from the front, the horn wakes an orc. */
    skarn() {
      fresh(true);
      const boss = [], foe = [];
      const off = world.on((t, d) => {
        if (t === 'boss') boss.push(d.what + ':' + d.hp + (d.trophy ? ':trophy' : ''));
        if (t === 'foe' && ['paw', 'charge', 'clang', 'crash', 'toss', 'horn', 'bolt', 'gone'].includes(d.phase)) foe.push(d.phase);
      });
      const f0 = elf.facing;
      const id = F.front('skarn', 13);
      const far = F.front('brute', 3, { side: 17, facing: f0 }); // (asleep, its back to her, out of its sight)
      step(0.3);
      const sk = F.api.get(id), b = F.skarn.beetle;
      const start = { kinds: F.list().map((x) => x.kind).join(','), hp: F.skarn.hp, rides: +(sk.pos.y - b.pos.y).toFixed(2) };
      step(1.2);
      const awake = F.skarn.awake;
      // an arrow at the shell glances off
      const bounce = b.hit({ part: 'shell', weak: false, power: 1, dmg: 1.5, x: b.pos.x, y: b.pos.y + 1, z: b.pos.z, dx: 0, dy: 0, dz: 1 });
      // (the final round) his guard: with the blade up an arrow from the front glances off and takes nothing
      for (let i = 0; i < 40 && !F.skarn.guard; i++) step(0.1);
      const g0 = F.skarn.hp, fs = Math.sin(sk.facing), fc = Math.cos(sk.facing);
      const guardUp = F.skarn.guard;
      const turned = sk.hit({ part: 'head', weak: true, power: 1, dmg: 1.5, x: sk.pos.x, y: sk.pos.y + 1.5, z: sk.pos.z, dx: -fs, dy: 0, dz: -fc });
      const guard = { up: guardUp, bounce: !!turned?.bounce, kept: F.skarn.hp === g0, said: boss.some((x) => x.startsWith('guard')) };
      let shots = 0, heads = 0, hornAt = null, pairs = 0, lastCharge = -9;
      const offC = world.on((t, d) => {
        if (t !== 'foe' || d.phase !== 'charge') return;
        if (F.skarn.hp <= F.skarn.hpMax / 2 && world.time - lastCharge < 7) pairs++;
        lastCharge = world.time;
      });
      while (shots < 20 && !F.skarn.dead) {
        // she waits for his guard to drop (the beetle has run past, or it has hit something), then draws
        for (let i = 0; i < 220 && (F.skarn.guard || b.state === 'charge'); i++) step(0.1);
        elf.mover.facing = Math.atan2(sk.pos.x - elf.pos.x, sk.pos.z - elf.pos.z);
        const h0 = F.skarn.hp;
        T.shoot({ power: 1 });
        shots++;
        step(1.2);
        if (h0 - F.skarn.hp >= 2) heads++;
        if (hornAt === null && foe.includes('horn')) hornAt = F.skarn.hp;
      }
      if (typeof offC === 'function') offC();
      const bruteAwake = !!F.api.get(far)?.awake;
      const trophy = F.skarn.trophy;
      step(10);
      const st = F.stats();
      const beetleLeft = F.list().filter((x) => x.kind === 'beetle').length;
      F.reset();
      step(0.3);
      const after = { dead: F.skarn.dead, trophy: !!F.skarn.trophy, beetles: F.list().filter((x) => x.kind === 'beetle').length, skarns: F.list().filter((x) => x.kind === 'skarn' && x.alive).length };
      if (typeof off === 'function') off();
      return { start, awake, guard, pairs, bounce: !!bounce?.bounce && bounce.stick === false, shots, heads, hornAt, bruteAwake, dead: F.skarn.dead, trophy, trophyOk: trophy ? world.walkable(trophy.x, trophy.z) : false, beetleLeft, bodies: st.bodies, boss, foe: [...new Set(foe)], after };
    },
    /** the beetle's charge: it warns, runs straight, and tosses her for two hearts; she dies and the fight is reset */
    charge() {
      fresh(false);
      T.god(false);
      T.heal(9);
      const foe = [];
      let hurt = null, tossed = 0;
      const off = world.on((t, d) => {
        if (t === 'foe' && ['paw', 'charge', 'toss', 'crash'].includes(d.phase)) foe.push(d.phase + '@' + world.time.toFixed(2));
        if (t === 'hurt' && !hurt) hurt = { n: d.n, from: d.from, hearts: d.hearts };
      });
      const id = F.front('skarn', 11);
      step(0.2);
      const sk = F.api.get(id);
      F.skarn.wake();
      let t = 0, top = 0;
      while (!hurt && t < 12) {
        step(0.1);
        t += 0.1;
      }
      for (let i = 0; i < 12; i++) {
        step(0.05);
        top = Math.max(top, elf.pos.y - world.standHeight(elf.pos.x, elf.pos.z));
      }
      const paw = foe.find((x) => x.startsWith('paw')), run = foe.find((x) => x.startsWith('charge'));
      const warn = paw && run ? +(parseFloat(run.split('@')[1]) - parseFloat(paw.split('@')[1])).toFixed(2) : null;
      // one arrow in him, then she falls: he is back at his post, whole, on his beetle
      sk.hit({ part: 'body', weak: false, power: 0.4, dmg: 1, x: sk.pos.x, y: sk.pos.y + 1, z: sk.pos.z, dx: 0, dy: 0, dz: 1 });
      const hpMid = F.skarn.hp;
      wakeSnap = null;
      T.hurt(9);
      for (let i = 0; i < 80 && !wakeSnap; i++) step(0.25);
      step(0.5);
      const s2 = F.skarn.foe, b2 = F.skarn.beetle;
      if (typeof off === 'function') off();
      T.god(true);
      return { hurt, warn, foe: foe.map((x) => x.split('@')[0]), top: +top.toFixed(2), hpMid, respawn: !!wakeSnap, back: s2 ? { alive: s2.alive, up: F.skarn.awake, hp: F.skarn.hp, beetle: b2 ? b2.state : null, post: +Math.hypot(s2.post.x - sk.post.x, s2.post.z - sk.post.z).toFixed(2), n: F.list().length } : null };
    },
    /** (Dec 7, the leftovers) a foe that arrives (enter): not hittable, not aimed at, harmless until it has arrived */
    entrance(kind, how, dist) {
      fresh(false);
      const id = F.front(kind, dist, { enter: how, awake: true });
      const f0 = F.get(id);
      const hearts0 = T.hearts();
      const pick0 = elf.arrows.pick(elf.pos, elf.facing, 1, false);
      const aimed = !!(pick0 && pick0.how === 'foe' && pick0.t.id === id);
      const hp0 = f0.hp;
      T.shoot(); // a snap shot: loosed at once, straight through where it is coming in
      step(0.5);
      const mid = F.get(id);
      const hitMid = ev.filter((e) => e.t === 'arrow' && e.phase === 'hit' && e.id === id).length;
      const dur = F.ENTER[how].dur;
      for (let t = 0.5; t < dur + 0.1; t += 0.25) step(0.25);
      const hearts1 = T.hearts();
      const end = F.get(id);
      const arrived = ev.some((e) => e.t === 'foe' && e.phase === 'arrive' && e.id === id);
      const entered = ev.some((e) => e.t === 'foe' && e.phase === 'enter' && e.id === id);
      T.god(true);
      const shots = shootDead(id, 4, 1);
      const r = { kind, how, entering: f0.enter, state0: f0.state, aimed, hpMid: mid ? mid.hp : null, hp0, hitMid, midEnter: mid ? mid.enter : null, hearts: [hearts0, hearts1], entered, arrived, after: end ? end.state : null, afterEnter: end ? end.enter : 'gone', dead: !!died(id), shots };
      fresh(true);
      return r;
    },
    /** (Dec 7) the bow's per-target rules on test targets in front of her */
    bowRules() {
      fresh(true);
      const f = elf.facing, sx = Math.sin(f), cz = Math.cos(f);
      const at = (d, y = 1.0) => { const x = elf.pos.x + sx * d, z = elf.pos.z + cz * d; return { x, y: world.heightAt(x, z) + y, z }; };
      const tg = [];
      const add = (o) => { const t = world.targets.add({ test: true, hits: 0, onHit() { t.hits++; }, ...o }); tg.push(t); return t; };
      const pick = (power = 1, lit = false) => { const p = elf.arrows.pick(elf.pos, elf.facing, power, lit); return p && p.how === 'target' ? p.t.id : p ? p.how : null; };
      const out = {};
      // aimReach: a totem 20 m off is not aimed at; at 10 m it is
      const tot = add({ id: 't:aimReach', kind: 'test', r: 0.4, aimReach: 14, ...at(20) });
      out.aimReachFar = pick();
      Object.assign(tot, at(10));
      out.aimReachNear = pick();
      world.targets.remove(tot);
      // reach / reachIf / farWeight: a far mark 60 m off is aimed at only when reachIf says yes
      let yes = false;
      const far = add({ id: 't:far', kind: 'test', r: 0.8, reach: 120, farWeight: 0.02, reachIf: (from) => yes && from.power >= 0.97, ...at(60, 2) });
      out.farNo = pick();
      yes = true;
      out.farYes = pick();
      out.farWeak = pick(0.5);
      world.targets.remove(far);
      // face: a disc facing her takes the arrow on its front only (and the hit point is on the face)
      const p = at(9, 1.2);
      const face = add({ id: 't:face', kind: 'test', r: 0.7, face: [-sx, 0, -cz], ...p });
      let fd = null;
      face.onHit = (I) => { face.hits++; fd = +(((I.x - p.x) * sx + (I.z - p.z) * cz)).toFixed(3); };
      T.shoot({ power: 1 });
      step(2);
      out.faceHits = face.hits;
      out.faceDepth = fd;
      face.face = [sx, 0, cz]; // turned away: the arrow passes its back
      face.hits = 0;
      T.shoot({ power: 1 });
      step(2);
      out.backHits = face.hits;
      world.targets.remove(face);
      // the lowlands' kinds: a sac lets a lit arrow through and turns a plain one; a lantern turns it
      const after = (kind, lit) => {
        const t = add({ id: 't:' + kind, kind, r: 0.5, ...at(7, 1.0) });
        if (lit) F.flame(elf.pos.x, elf.pos.y + 1, elf.pos.z);
        ev.length = 0;
        T.shoot({ power: 1 });
        step(2.2);
        const a = elf.arrows.list.filter((x) => x.on).pop();
        const r = { hits: t.hits, lit: ev.some((e) => e.t === 'arrow' && e.phase === 'loose' && e.lit), dist: a ? +Math.hypot(a.pos.x - elf.pos.x, a.pos.z - elf.pos.z).toFixed(2) : null };
        world.targets.remove(t);
        F.clearTests();
        elf.arrows.clear();
        T.refill();
        return r;
      };
      out.sacPlain = after('sac', false);
      out.sacLit = after('sac', true);
      out.lantern = after('lantern', false);
      for (const t of tg) world.targets.remove(t);
      fresh(true);
      return out;
    },
    done() {
      fresh(false);
      T.god(false);
      return true;
    },
  };
  return 'ok';
})()`;

const c = await launch({ width: 1280, height: 720 });
const report = { when: new Date().toISOString(), port: PORT, q: Q, checks: [] };
let fails = 0;
const check = (name, ok, detail = '') => {
  report.checks.push({ name, ok: !!ok, detail });
  if (!ok) fails++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};
const run = async (expr, ms = 240000) => JSON.parse(await c.evaluate(`JSON.stringify(__tfight.${expr})`, ms));
try {
  await c.goto(`http://localhost:${PORT}/?shot=1&scene=tinywood${Q ? '&' + Q : ''}`, 200);
  await c.evaluate(`new Promise((res, rej) => { const t = Date.now(); (function poll() { if (window.__isle && window.__isle.app.sceneApi) return window.__isle.ready().then(res); if (Date.now() - t > 90000) return rej(new Error('no scene after 90 s')); setTimeout(poll, 50); })(); })`, 120000);
  await c.evaluate(`__isle.hold(true)`);
  await c.evaluate(PAGE, 60000);

  if (ONLY !== 'boss' && ONLY !== 'left') {
  const boot = await run('boot()');
  report.boot = boot;
  check('the game loads with the foes module', boot.modules.includes('foes') && boot.modules.includes('characters'), boot.modules.join(', '));
  check('the archer is the only hero', boot.heroes.length === 1 && boot.heroes[0] === 'elf', boot.heroes.join(', '));
  check('six kinds of foe and the bosses', ['hatchling', 'hunter', 'spinner', 'sneak', 'brute', 'torch', 'mother', 'skarn', 'beetle'].every((k) => boot.kinds.includes(k)), boot.kinds.join(', '));
  check('five hearts and 24 arrows at the start', boot.hearts === 5 && boot.quiver.n === 24 && boot.quiver.max === 24, `${boot.hearts} hearts, ${boot.quiver.n}/${boot.quiver.max}`);

  // she shoots each kind until it dies: [kind, metres away, the most arrows it may take]
  const KILL = [['hatchling', 5, 3], ['hunter', 7, 5], ['spinner', 7, 3], ['sneak', 7, 5], ['brute', 7, 6], ['torch', 7, 6]];
  report.kills = [];
  for (const [kind, dist, max] of KILL) {
    const r = await run(`kill(${JSON.stringify(kind)}, ${dist}, ${max})`);
    report.kills.push(r);
    check(`${kind}: she shoots it dead`, r.dead, `${r.shots} arrows, ${r.hits} hits, died by ${r.how}, quiver ${r.quiver[0]} to ${r.quiver[1]}`);
    if (kind === 'hatchling') check('hatchling: it pops and leaves no body', r.dead && r.bodies === 0 && r.gore.pools >= 1, `bodies ${r.bodies}, pools ${r.gore.pools}`);
    else check(`${kind}: the body stays, with a pool and her arrows in it`, r.dead && r.bodies === 1 && r.gore.pools >= 1 && r.stuck + r.back >= 1, `bodies ${r.bodies}, pools ${r.gore.pools}, arrows in the body ${r.stuck}, pulled back out at her feet ${r.back}`);
  }
  const brute = report.kills.find((k) => k.kind === 'brute');
  check('brute: it takes several body arrows', brute.dead && brute.hits >= 3, `${brute.hits} hits`);

  report.weak = [];
  for (const [kind, dist, how, need] of [['hunter', 9, 'weak', 'burst'], ['brute', 8, 'weak', 'head'], ['torch', 8, 'blast', 'blast']]) {
    const r = await run(`weak(${JSON.stringify(kind)}, ${dist})`);
    report.weak.push(r);
    check(`${kind}: one full draw in the weak spot kills it (${need})`, r.dead && r.shots === 1 && r.how === how && r.types.includes(need), `${r.shots} arrows, died by ${r.how}, gore: ${r.types.join(' ')}`);
  }
  const head = report.weak.find((k) => k.kind === 'brute');
  check('brute: the head comes off', head.gore.heads >= 1, `heads ${head.gore.heads}`);

  const q = await run('quiver()');
  report.quiver = q;
  check('the quiver: a shot takes an arrow', q.q1 === q.q0 - 1, `${q.q0} to ${q.q1}`);
  check('the quiver: walking over a spent arrow takes it back', q.pickup && q.q2 === q.q1 + 1, `${q.q1} to ${q.q2} at ${JSON.stringify(q.at)}`);
  check('the quiver: refill() fills it', q.q4 === 24 && q.q3 < 24, `${q.q3} to ${q.q4}`);

  const tg = await run('targets()');
  report.targets = tg;
  check('targets: one of each kind takes an arrow', tg.cold.length === 5 && tg.cold.every((t) => t[1] >= 1), tg.cold.map((t) => `${t[0]} ${t[1]}`).join(', '));
  check('targets: no flame near, the arrows are not lit', tg.cold.every((t) => t[2] === 0));
  check('a flame within 2 m lights her arrow', tg.litLoose);
  check('a lit arrow lights the beacon (arrow.lit reaches onHit)', tg.beaconLit, JSON.stringify(tg.after.find((t) => t[0] === 'beacon')));

  const tf = await run('torchFlame()');
  report.torchFlame = tf;
  check("an orc's torch counts as a flame", tf.near && tf.flames === 1, `flames ${tf.flames}`);

  const sk = await run('silk()');
  report.silk = sk;
  check("the spinner's silk slows her for about 3 s", sk.slowed && sk.lasted > 2 && sk.lasted < 4.5, `hit after ${sk.after} s, slowed ${sk.lasted} s`);

  const al = await run('alarm()');
  report.alarm = al;
  check('a sneak runs to wake a sleeping brute', !al.before && al.woke && al.alarm, `after ${al.t} s`);

  const d = await run('death()');
  report.death = d;
  check('a hunter leaps at her and hurts her', !!d.firstHurt && d.leap, d.firstHurt ? `after ${d.firstHurt.t} s, ${d.firstHurt.hearts} hearts left` : 'never hurt');
  check('she dies when the hearts run out', d.dead, `after ${d.deathAt} s, ${d.awayFrom} m from the checkpoint`);
  check('the screen dips to black', d.fadeMid >= 0.9 && d.fadeEnd === 'none', `fade ${d.fadeMid} in the dark, ${d.fadeEnd} after`);
  check('she wakes at the checkpoint with full hearts', d.respawn && d.hearts === 5 && d.fromSpot < 0.6 && !d.isDead, `${d.hearts} hearts, ${d.fromSpot} m from the checkpoint`);
  check('the fight is reset', d.reset && d.alive === 3 && d.foes.every((f) => /:idle:asleep$/.test(f)) && d.gore.pools === 0, d.foes.join(' '));
  check('a calm after she wakes: no foe sees her at once, then they do', d.calm.hearts === 5 && d.calm.awake === 0 && d.later.awake >= 1, `in the calm ${d.calm.awake} awake and ${d.calm.hearts} hearts, 4 s later ${d.later.awake} awake and ${d.later.hearts} hearts`);

  const ro = await run('roster()');
  report.roster = ro;
  check('a checkpoint puts the dead behind her: only what she had not killed comes back', ro.alive === 1 && ro.byKind.hatchling === 1 && ro.bodies === 1, `alive ${ro.alive} ${JSON.stringify(ro.byKind)}, bodies kept ${ro.bodies}`);

  const ky = await run('keys()');
  report.keys = ky;
  check('Q tapped: a snap shot', ky.tap.n === 1 && ky.tap.power > 0.2 && ky.tap.power < 0.6, `power ${ky.tap.power}, it lies ${ky.tap.reach} m off`);
  check('Q held 1.5 s: a full draw, loosed on release, and it carries about 30 m', ky.stillHeld && ky.hold.n === 1 && ky.hold.power >= 0.99 && ky.hold.reach > 25 && ky.hold.reach < 36 && ky.hold.reach > ky.tap.reach + 6, `drawn ${ky.midDraw} after 0.9 s, loosed at power ${ky.hold.power}, it lies ${ky.hold.reach} m off`);

  const cp = await run('caps()');
  report.caps = cp;
  check('bodies and pools stay under their caps', cp.bodies <= cp.caps.bodies && cp.gore.pools <= cp.caps.pools && cp.bodies > 20, `bodies ${cp.bodies}/${cp.caps.bodies}, pools ${cp.gore.pools}/${cp.caps.pools}`);

  const ch = await run('chase()');
  report.chase = ch;
  check('a chase round the hamlet: no foe off the land or inside a building', ch.off === 0 && ch.inside === 0, `off land ${ch.off}, inside ${ch.inside} ${JSON.stringify(ch.who)}, alive ${ch.alive}`);

  // ---- the world's own things (the hall's beacons; the dark dressing through dark.wire) ----
  const wired = JSON.parse(await c.evaluate(`JSON.stringify((() => { const w = __isle.app.world; const by = {}; for (const t of w.targets.list) by[t.kind] = (by[t.kind] || 0) + 1; return { by, flames: w.flames.list.length, dark: !!window.__tinywoodDark }; })())`));
  report.wired = wired;
  check('the dressing is wired to the bow', wired.dark && (wired.by.web || 0) >= 11 && (wired.by.thread || 0) >= 8 && (wired.by.beacon || 0) >= 6 && wired.flames >= 7, `${Object.entries(wired.by).map(([k, n]) => `${k} ${n}`).join(', ')}; ${wired.flames} flames`);

  const be = await run('beacon()');
  report.beacon = be;
  check('a plain arrow does not light a beacon', be.ok && !be.cold, be.why || '');
  check('a lit arrow lights the green\'s beacon', be.ok && be.litLoose && be.lit && be.by === 'arrow', be.ok ? `hits: ${be.hit.join(', ')}; lit by ${be.by}` : be.why);
  check('a lit beacon lights her arrows', be.ok && be.takesFire);

  report.curtains = [];
  for (const id of ['k1', 'k2', 'w1']) {
    const cu = await run(`curtain(${JSON.stringify(id)})`);
    report.curtains.push(cu);
    // (w1 hangs over the stump's root ramp: it stops only who is up on the ramp, so from the ground it is not tried)
    if (cu.ok && cu.floor === null) check(`web curtain ${id}: it blocks the way`, cu.blockedBefore && !cu.walkBefore);
    check(`web curtain ${id}: a plain arrow in each anchor and it falls`, cu.ok && cu.fallen && !cu.burnt && cu.cuts === 2 && cu.shots === 2, cu.ok ? `${cu.shots} arrows (${cu.hits.join(', ')}); ${cu.dark.join(' ')}` : cu.why);
    check(`web curtain ${id}: the way is open`, cu.ok && !cu.blockedAfter && cu.walkAfter);
  }

  const ga = await run('gate()');
  report.gate = ga;
  check('the great web: a plain arrow does nothing to it', ga.ok && !ga.plainBurnt, ga.ok ? `from ${ga.dist} m; it hit: ${ga.plainHits.join(', ') || 'nothing'}` : ga.why);
  check('the great web: one lit arrow burns it', ga.ok && ga.burnt && ga.shots === 1 && ga.dark.includes('gate:burn'), ga.ok ? `${ga.shots} lit arrows (${ga.hits.join(' | ')}); ${ga.dark.join(' ')}` : ga.why);
  check('the great web: it burns away and the way through is open', ga.ok && ga.dark.includes('gate:burnt') && ga.gone !== false, ga.ok ? `collider gone: ${ga.gone}` : ga.why);
  }

  // ---- the entrances and the bow's per-target rules (Dec 7, the leftovers) ----
  if (ONLY === null || ONLY === 'left') {
  for (const [kind, how, d] of [['hatchling', 'climb', 2.2], ['hunter', 'drop', 2.6], ['hatchling', 'rise', 2.2], ['hunter', 'burrow', 2.6]]) {
    const en = await run(`entrance(${JSON.stringify(kind)}, ${JSON.stringify(how)}, ${d})`);
    (report.entrances = report.entrances || []).push(en);
    check(`entrance ${how} (${kind}): while it arrives it is not aimed at, not hurt and does not hurt her`, en.entering === how && en.state0 === 'enter' && !en.aimed && en.hitMid === 0 && en.hpMid === en.hp0 && en.hearts[1] === en.hearts[0], `aimed ${en.aimed}, arrow hits ${en.hitMid}, hp ${en.hp0} to ${en.hpMid}, hearts ${en.hearts.join(' to ')}`);
    check(`entrance ${how} (${kind}): it arrives awake and can then be killed`, en.entered && en.arrived && en.afterEnter === null && en.dead && en.shots >= 1, `after: ${en.after}, killed in ${en.shots}`);
  }
  const br = await run('bowRules()');
  report.bowRules = br;
  check('bow rule aimReach: a totem past it is not aimed at, inside it is', br.aimReachFar !== 't:aimReach' && br.aimReachNear === 't:aimReach', `${br.aimReachFar} / ${br.aimReachNear}`);
  check('bow rule reach and reachIf: the far mark is aimed at only when reachIf says yes, at a full draw', br.farNo !== 't:far' && br.farYes === 't:far' && br.farWeak !== 't:far', `${br.farNo} / ${br.farYes} / ${br.farWeak}`);
  check('bow rule face: a carved face takes the arrow on its front, on the face, and not from behind', br.faceHits === 1 && Math.abs(br.faceDepth) < 0.05 && br.backHits === 0, `front ${br.faceHits} at ${br.faceDepth} m off the face, back ${br.backHits}`);
  check('arrow rule sac: a plain arrow is turned, a lit one goes through', br.sacPlain.hits === 1 && br.sacLit.hits === 1 && br.sacLit.lit && br.sacLit.dist > br.sacPlain.dist + 3, `plain lies at ${br.sacPlain.dist} m, lit at ${br.sacLit.dist} m`);
  check('arrow rule lantern: it turns the arrow', br.lantern.hits === 1 && br.lantern.dist < 8, `lies at ${br.lantern.dist} m`);
  }

  if (ONLY !== 'left') {
  // ---- line of sight and the two bosses (Dec 7) ----
  const lo = await run('los()');
  report.los = lo;
  check('line of sight: a foe behind a house does not see her', lo.ok && lo.sees === false && lo.awake === false && lo.hook === false, lo.ok ? `house at ${lo.house.join(', ')}, ${lo.dist} m apart, ${lo.solids} solids` : lo.why);
  check('line of sight: her arrow stops in the house', lo.ok && lo.foeHits === 0 && lo.inHouse && lo.alive, lo.ok ? `it hit: ${lo.hits.join(', ') || 'nothing'}; stuck in the stem: ${lo.inHouse}` : lo.why);
  check('line of sight: on open ground at the same range it sees her and the arrow lands', lo.ok && lo.sees2 && lo.openHit);

  const mo = await run('mother()');
  report.mother = mo;
  check('Old Mother Silk sleeps until an arrow wakes her', mo.asleep.phase === 0 && !mo.asleep.awake && mo.woke.phase === 1, `asleep: phase ${mo.asleep.phase}, ${mo.asleep.eyes} eyes; after an arrow: ${mo.woke.state}`);
  check('Old Mother Silk: full draws shut her eyes, then she rears and her belly takes the kill', mo.dead && mo.eyeShots >= 4 && mo.bellyShots >= 1 && mo.rears >= 1 && mo.boss.some((b) => b.startsWith('death')), `${mo.shots} arrows: ${mo.eyeShots} eyes, ${mo.bellyShots} belly, ${mo.broodShots} at the brood, ${mo.refills} refills; ${mo.eyesLeft} eyes left; ${mo.rears} rears, ${mo.brood} brood calls`);
  check('Old Mother Silk: her abdomen bursts and floods the arena, the body stays', mo.dead && mo.boss.some((b) => b.startsWith('burst')) && mo.flood > 5 && mo.bodies === 1 && mo.alive === 0, `flood ${mo.flood} m, bodies ${mo.bodies}, alive ${mo.alive}`);
  check('Old Mother Silk: dead is dead when the fight resets', mo.after.dead && mo.after.alive === 0 && mo.after.bodies === 1 && mo.after.flood > 5, JSON.stringify(mo.after));
  const mr = await run('motherReset()');
  report.motherReset = mr;
  check('Old Mother Silk wakes when the archer steps into the arena', mr.far.phase === 0 && mr.near.phase >= 1, `outside: phase ${mr.far.phase}; inside: ${mr.near.state}`);
  check('the archer dies under her fangs', mr.died && mr.respawn, `after ${mr.after} s, first hurt by ${mr.hurtBy}`);
  check('the archer dying resets Old Mother Silk: whole, asleep, on her post, the brood gone', !!mr.back && mr.back.alive && !mr.back.awake && mr.back.phase === 0 && mr.back.eyes === 8 && mr.back.hp === 22 && mr.hatchlings === 0 && mr.mid.eyes === 5, mr.back ? `before: ${mr.mid.eyes} eyes, hp ${mr.mid.hp}, brood ${mr.mid.brood}; after: ${mr.back.state}, ${mr.back.eyes} eyes, hp ${mr.back.hp}` : 'no mother');

  const sn = await run('skarn()');
  report.skarn = sn;
  check('Skarn comes on his beetle and sees her', sn.start.kinds.includes('skarn') && sn.start.kinds.includes('beetle') && sn.start.rides > 1 && sn.awake, `${sn.start.kinds}; he sits ${sn.start.rides} m up`);
  check("the beetle's shell turns an arrow", sn.bounce && sn.foe.includes('clang'));
  check("Skarn's guard: with his blade up an arrow from the front glances off and takes nothing", sn.guard.up && sn.guard.bounce && sn.guard.kept && sn.guard.said, JSON.stringify(sn.guard));
  check('Skarn: full draws at his head when his guard is down kill him', sn.dead && sn.heads >= 2 && sn.shots <= 16 && sn.boss.some((b) => b.startsWith('death:0:trophy')), `${sn.shots} arrows, ${sn.heads} in the head; ${sn.boss.join(' ')}`);
  check('Skarn: at six tenths of his health his horn wakes a sleeping orc nearby (reach 30 m)', sn.foe.includes('horn') && sn.bruteAwake && sn.hornAt !== null && sn.hornAt <= 8.4, `horn at hp ${sn.hornAt}`);
  check('Skarn: his iron jaw is left, the beetle bolts and is gone', !!sn.trophy && sn.trophyOk && sn.beetleLeft === 0 && sn.foe.includes('bolt') && sn.bodies >= 1, sn.trophy ? `trophy at ${sn.trophy.x.toFixed(1)}, ${sn.trophy.z.toFixed(1)}; beetles left ${sn.beetleLeft}` : 'no trophy');
  check('Skarn: dead is dead when the fight resets', sn.after.dead && sn.after.trophy && sn.after.beetles === 0 && sn.after.skarns === 0, JSON.stringify(sn.after));
  const cg = await run('charge()');
  report.charge = cg;
  check('the beetle warns, then charges and tosses her for two hearts', !!cg.hurt && cg.hurt.n === 2 && cg.foe.includes('toss') && cg.warn >= 0.75 && cg.warn <= 0.9 && cg.top > 0.5, cg.hurt ? `warned ${cg.warn} s, ${cg.hurt.n} hearts, thrown ${cg.top} m up` : `never hurt (${cg.foe.join(' ')})`);
  check('the archer dying resets Skarn: whole, at his post, on his beetle', cg.respawn && !!cg.back && cg.back.alive && !cg.back.up && cg.back.hp === 14 && cg.back.beetle === 'idle' && cg.back.post < 0.1 && cg.hpMid === 13, cg.back ? `before: hp ${cg.hpMid}; after: hp ${cg.back.hp}, beetle ${cg.back.beetle}, ${cg.back.n} foes` : 'no Skarn');

  }

  await run('done()');
} catch (e) {
  console.error('FIGHT TEST FAILED:', e.message);
  fails++;
} finally {
  const bad = c.logs.filter((l) => /error|exception/i.test(l) && !/favicon/i.test(l));
  report.console = bad;
  check('console clean through the fights', bad.length === 0, bad.slice(0, 6).join(' | '));
  report.fails = fails;
  console.log(fails ? `${fails} of ${report.checks.length} checks FAILED` : `all ${report.checks.length} checks pass`);
  mkdirSync(path.join(ROOT, 'exports/review/tinywood'), { recursive: true });
  writeFileSync(path.join(ROOT, 'exports/review/tinywood/fight-test.json'), JSON.stringify(report, null, 1));
  await c.close();
  if (fails) process.exitCode = 1;
}
