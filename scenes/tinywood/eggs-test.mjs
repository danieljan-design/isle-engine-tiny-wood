#!/usr/bin/env node
// Tiny Wood's egg test (the dark rework, Dec 7; docs/tinywood/eggs.md). In headless Chrome, with the world held and
// stepped by hand, it finds each of the thirteen eggs the real way where it can: the archer is put in place and
// shoots (the same call Q makes), walks over things, and presses E (the controls' own use()). Where the real way
// needs a long fight (seven sacs burnt, eight totems knocked) it uses the owners' hooks, which raise the same world
// events. Then it checks the counter reads 13, and that found eggs come back after a reload (?save=1).
//
//   node scenes/tinywood/eggs-test.mjs                 (dev server on 5193: python3 tools/serve.py)
//   node scenes/tinywood/eggs-test.mjs --port 5301
//   node scenes/tinywood/eggs-test.mjs --only crow,toll   (some checks only, and the save check)
//
// Writes exports/review/tinywood/eggs-test.json. Exit code 1 when a check fails.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../tools/cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const PORT = opt('port', process.env.ISLE_PORT || '5193');

// what runs in the page: one function per egg, each returns a plain record with ok
const PAGE = `(() => {
  const T = __tinywood, E = __tinywoodEggs, app = __isle.app, world = app.world, F = window.__tinywoodFoes;
  const elf = T.hero('elf');
  const ctl = E.K.controls;
  const step = (s) => { for (let i = 0; i < Math.ceil(s / 0.5); i++) __isle.advance(Math.min(0.5, s - i * 0.5)); };
  const found = (id) => E.state().find((e) => e.id === id)?.found === true;
  const ev = [];
  world.on((t, d) => {
    if (t === 'egg-moment' || t === 'egg') ev.push(t + ':' + (d.id || '') + ':' + (d.what || ''));
  });
  function fresh(x, z, yawDeg, hour = 22) {
    F?.clear?.();
    elf.arrows.clear();
    T.refill();
    T.god(true);
    app.env.setHour(hour);
    T.place('elf', x, z, yawDeg);
    T.play('elf');
    step(0.4);
  }
  const face = (x, z) => { elf.mover.facing = Math.atan2(x - elf.pos.x, z - elf.pos.z); };
  const yawTo = (fx, fz, x, z) => (Math.atan2(x - fx, z - fz) * 180) / Math.PI;
  /** a lit arrow: a flame at her side while she draws */
  function litShot(power) {
    const f = world.flames.add({ x: elf.pos.x, y: elf.pos.y + 1.2, z: elf.pos.z, lit: true });
    T.shoot({ power });
    step(1.4);
    world.flames.remove(f);
  }
  window.__teggs = {
    boot() {
      E.reset();
      const pill = document.querySelector('.hud-eggs');
      return { ok: E.list().length === 13 && world.eggs.size === 13, eggs: E.list().map((e) => e.id), counter: pill ? pill.textContent.replace(/\\s+/g, ' ').trim() : null };
    },
    call() {
      const t = E.egg('call').target;
      const cx = -16, cz = -22, dx = t.x - cx, dz = t.z - cz, d = Math.hypot(dx, dz);
      fresh(t.x - (dx / d) * 4, t.z - (dz / d) * 4, yawTo(cx, cz, t.x, t.z));
      for (let i = 0; i < 3; i++) { T.shoot({ power: 0.4 }); step(1.1); }
      return { ok: found('call'), moments: ev.filter((e) => e.includes(':call:')).length };
    },
    mark() {
      fresh(-12.4, -2.6, 190);
      T.shoot({ power: 0.5 });
      step(2.2);
      const half = found('mark');
      T.shoot({ power: 1 });
      step(2.6);
      return { ok: !half && found('mark'), half };
    },
    longshot() {
      const cx = -16, cz = -22, a = Math.atan2(48.38 - cx, -88.53 - cz);
      fresh(cx + Math.sin(a) * 6, cz + Math.cos(a) * 6, (a * 180) / Math.PI);
      litShot(1);
      step(4);
      return { ok: found('longshot'), lit: !!E.K.modules?.mossrock?.beacon?.lit };
    },
    sneak() {
      const th = world.targets.list.find((t) => t.id === 'eggs:sneak:thread');
      fresh(th.x + 5, th.z + 3, yawTo(th.x + 5, th.z + 3, th.x, th.z));
      T.shoot({ power: 0.6 });
      step(6);
      const cut = { found: found('sneak'), keep: E.K.keep('sneak'), state: E.egg('sneak').state };
      E.egg('sneak').reset();
      const b = world.targets.list.find((t) => t.id === 'eggs:sneak:body');
      fresh(b.x + 4, b.z + 4, yawTo(b.x + 4, b.z + 4, b.x, b.z));
      litShot(0.6);
      step(1);
      const kill = { keep: E.K.keep('sneak'), state: E.egg('sneak').state };
      return { ok: cut.found && cut.keep === 'spared' && kill.keep === 'killed' && kill.state === 'dead', cut, kill };
    },
    puffball() {
      const pb = world.targets.list.find((t) => t.kind === 'puffball');
      fresh(pb.x + 5, pb.z + 2, yawTo(pb.x + 5, pb.z + 2, pb.x, pb.z));
      T.shoot({ power: 0.5 });
      step(2);
      return { ok: found('puffball') };
    },
    holdstill() {
      const pip = E.K.modules.npcs.pip;
      pip.hold(true);
      const px = pip.pos.x + 1.0, pz = pip.pos.z + 1.0;
      fresh(px, pz, yawTo(px, pz, pip.pos.x, pip.pos.z));
      ctl.use();
      step(2.4);
      const s0 = E.egg('holdstill').state;
      // a step back, a short draw: it takes his hat
      T.place('elf', pip.pos.x + 4, pip.pos.z + 4, yawTo(pip.pos.x + 4, pip.pos.z + 4, pip.pos.x, pip.pos.z));
      step(0.3);
      T.shoot({ power: 0.5 });
      step(1.6);
      const s1 = E.egg('holdstill').state;
      const miss = found('holdstill');
      step(10);
      T.place('elf', pip.pos.x + 1, pip.pos.z + 1, yawTo(pip.pos.x + 1, pip.pos.z + 1, pip.pos.x, pip.pos.z));
      step(0.3);
      ctl.use();
      step(2.4);
      T.place('elf', pip.pos.x + 4, pip.pos.z + 4, yawTo(pip.pos.x + 4, pip.pos.z + 4, pip.pos.x, pip.pos.z));
      step(0.3);
      const s2 = E.egg('holdstill').state;
      const hits = [];
      const off = world.on((t, d) => { if (t === 'arrow' && d.phase !== 'draw') hits.push(d.phase + ':' + (d.id || d.surface)); });
      T.shoot({ power: 1 });
      step(2.2);
      off?.();
      pip.hold(false);
      return { ok: s0 === 'ready' && s1 === 'hat' && !miss && s2 === 'ready' && found('holdstill'), s0, s1, s2, miss, hits };
    },
    nursery() {
      const low = window.__tinywoodLow;
      low.burnAll();
      step(8);
      return { ok: found('nursery') };
    },
    totems() {
      // (the final round: all eight count, the three out past the heart too, which other modules own)
      for (const t of E.K.world.targets.list) if (t.kind === 'totem') t.of?.knock?.();
      step(2);
      return { ok: found('totems'), banner: !!E.K.modules.dark.banner.fallen };
    },
    crown() {
      fresh(-7.2, 13.4, yawTo(-7.2, 13.4, -10.6, 16.6), 22);
      T.shoot({ power: 1 });
      step(2);
      const early = found('crown');
      fresh(-7.2, 13.4, yawTo(-7.2, 13.4, -10.6, 16.6), 23.6);
      T.shoot({ power: 1 });
      step(2);
      return { ok: !early && found('crown'), early };
    },
    last() {
      const L0 = E.K.modules.lowlands.last;
      fresh(L0.x + 3, L0.z + 3, yawTo(L0.x + 3, L0.z + 3, L0.x, L0.z));
      window.__tinywoodLow.swing();
      step(1.2);
      return { ok: found('last'), act: elf.state?.act?.name ?? null };
    },
    toll() {
      fresh(24.2, -3.2, 163);
      const id = F.front('hunter', 7);
      let shots = 0;
      while (shots < 6 && F.list().some((f) => f.id === id && f.state !== 'dead')) {
        const f = F.api.get(id);
        if (f) face(f.pos.x, f.pos.z);
        T.shoot({ power: 1 });
        step(1.8);
        shots++;
      }
      step(1);
      const egg = E.egg('toll');
      const eye = app.scene.getObjectByName('eggs:toll:eye');
      const dropped = !!eye?.visible || egg.carrying;
      if (dropped) { T.place('elf', eye.position.x, eye.position.z, 0); step(0.4); }
      const carrying = egg.carrying;
      const toad = E.K.modules.npcs.toad;
      fresh(toad.pos.x + 1.6, toad.pos.z + 1.6, yawTo(toad.pos.x + 1.6, toad.pos.z + 1.6, toad.pos.x, toad.pos.z));
      ctl.use();
      step(1);
      const talk = document.querySelector('.hud-talk.is-open .hud-talk-line')?.textContent || null;
      return { ok: dropped && carrying && found('toll'), shots, dropped, carrying, talk };
    },
    ring() {
      const R = app.layout?.SITES?.fairyRing || { x: -2, z: -6 };
      fresh(R.x, R.z, 135, 23.5);
      step(3.6);
      const s0 = E.egg('ring').state;
      step(16);
      const s1 = E.egg('ring').state;
      const C = E.egg('ring').cache;
      T.place('elf', C.x + 1.0, C.z + 1.0, yawTo(C.x + 1, C.z + 1, C.x, C.z));
      step(0.3);
      ctl.use();
      step(3.6);
      return { ok: s0 === 'walk' && s1 === 'wait' && found('ring') && E.K.keep('ring') === true, s0, s1 };
    },
    crow() {
      E.egg('crow').reset();
      fresh(24.2, -3.2, 163, 20.5);
      const crow = E.K.modules.npcs.crow;
      crow.release?.();
      const id = F.front('sneak', 6);
      let n = 0;
      while (n < 8 && F.list().some((f) => f.id === id && f.state !== 'dead')) { const f = F.api.get(id); if (f) face(f.pos.x, f.pos.z); T.shoot({ power: 1 }); step(1.8); n++; }
      const egg = E.egg('crow');
      const s0 = egg.state;
      // she follows: a few metres behind the bird, every half second
      let t = 0;
      while (t < 90 && egg.state !== 'arrived') {
        const p = crow.pos;
        if (egg.state === 'guide') {
          const W = egg.warden;
          const dx = W.x - p.x, dz = W.z - p.z, d = Math.hypot(dx, dz) || 1;
          T.place('elf', p.x - (dx / d) * 4, p.z - (dz / d) * 4, 0);
        }
        step(0.5);
        t += 0.5;
      }
      const s1 = egg.state;
      const W = egg.warden;
      T.place('elf', W.x + 1.2, W.z + 1.2, yawTo(W.x + 1.2, W.z + 1.2, W.x, W.z));
      step(0.3);
      ctl.use();
      step(1);
      return { ok: s1 === 'arrived' && found('crow'), s0, s1, t };
    },
    counter() {
      const pill = document.querySelector('.hud-eggs');
      const txt = pill ? pill.textContent.replace(/\\s+/g, ' ').trim() : '';
      const n = E.state().filter((e) => e.found).length;
      return { ok: new RegExp('\\\\b' + n + '\\\\s*of 13').test(txt), txt, n };
    },
    stats() {
      return E.stats();
    },
  };
  return true;
})()`;

const ONLY = opt('only', null); // --only holdstill,crow
const ALL = ['boot', 'call', 'mark', 'longshot', 'sneak', 'puffball', 'holdstill', 'nursery', 'totems', 'crown', 'last', 'toll', 'ring', 'crow', 'counter', 'stats'];
const CHECKS = ONLY ? ['boot', ...ONLY.split(',').filter((x) => x !== 'boot')] : ALL;

async function open(c, q) {
  await c.goto(`http://localhost:${PORT}/?shot=1&scene=tinywood&${q}`, 200);
  await c.evaluate(`new Promise((res, rej) => { const t = Date.now(); (function poll() { if (window.__isle && window.__isle.app.sceneApi && window.__tinywoodEggs) return window.__isle.ready().then(res); if (Date.now() - t > 90000) return rej(new Error('no scene after 90 s')); setTimeout(poll, 50); })(); })`, 120000);
  await c.evaluate(`__isle.hold(true)`);
}

const c = await launch({ width: 1280, height: 720 });
const out = { when: new Date().toISOString(), checks: {}, save: null, errors: [] };
let fail = 0;
try {
  await open(c, 'save=0&dark=open&hour=22');
  await c.evaluate(PAGE);
  for (const name of CHECKS) {
    let r;
    try {
      r = JSON.parse(await c.evaluate(`JSON.stringify(__teggs.${name}())`, 240000));
    } catch (e) {
      r = { ok: false, error: e.message };
    }
    out.checks[name] = r;
    const ok = name === 'stats' ? true : r.ok;
    if (!ok) fail++;
    console.log(`${ok ? 'pass' : 'FAIL'}  ${name.padEnd(10)} ${JSON.stringify(r)}`);
  }
  // saving: find two eggs with saving on, reload, they are still found (and the counter says so)
  await open(c, 'save=1&hour=22');
  await c.evaluate(`(localStorage.removeItem('tinywood.eggs'), __tinywoodEggs.reset(), __tinywoodEggs.trigger('call'), __tinywoodEggs.trigger('ring'), [1, 1, 1, 1, 1, 1, 1, 1].forEach(() => __isle.advance(0.5)), true)`);
  await open(c, 'save=1&hour=22');
  const s = JSON.parse(await c.evaluate(`JSON.stringify({ found: __tinywoodEggs.state().filter((e) => e.found).map((e) => e.id), keep: __tinywoodEggs.K.keep('ring'), counter: document.querySelector('.hud-eggs')?.textContent.replace(/\\s+/g, ' ').trim() })`));
  await c.evaluate(`(localStorage.removeItem('tinywood.eggs'), true)`);
  out.save = { ...s, ok: s.found.includes('call') && s.found.includes('ring') && s.keep === true };
  if (!out.save.ok) fail++;
  console.log(`${out.save.ok ? 'pass' : 'FAIL'}  save       ${JSON.stringify(s)}`);
  out.errors = c.logs.filter((l) => /^\[(error|exception)\]/.test(l) && !/favicon/.test(l));
  if (out.errors.length) {
    fail++;
    console.log('FAIL  console', JSON.stringify(out.errors.slice(0, 12), null, 1));
  } else console.log('pass  console    clean');
} catch (e) {
  fail++;
  console.log('FAIL', e.message);
}
await c.close();
mkdirSync(path.join(ROOT, 'exports/review/tinywood'), { recursive: true });
writeFileSync(path.join(ROOT, 'exports/review/tinywood/eggs-test.json'), JSON.stringify(out, null, 1));
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
