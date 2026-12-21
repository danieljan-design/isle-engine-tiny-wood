#!/usr/bin/env node
// Tiny Wood's walk test (like scenes/monastery/walk-test.mjs): walks every route of the plan (layout.js ROUTES: every
// trail, the stump climb up the root ramp and the fungus treads onto the top and across it, the twig bridge from bank
// to bank) start to end, then each one back, and reports where the walker snagged (stuck for over a second and a
// half), fell (dropped more than 0.6 m in one step), stepped up too far (over 0.45 m), climbed too steeply (over 34
// degrees measured over a metre), or stood far off the trail's planned level.
//
// The walker is the hero kit's mannequin mover (scenes/crypt/hero-kit.js Mover, the mannequin's radius 0.24: steps up
// 0.5 m, falls off edges, the same collision as the heroes: world.move, world.walkable, world.standHeight and the
// colliders' `top`), driven by its input in simulated time. --mover hero drives the played hero instead (characters.js:
// app.controls.player) with real WASD key events, screen-relative, so only eight headings: on the twig bridge, which
// runs 7.6 degrees off due east, that needs the heroes' movers to keep to the deck (mover.rails, the kit's rail snap).
//
//   node scenes/tinywood/walk-test.mjs                         every route, both ways, every module that exists
//   node scenes/tinywood/walk-test.mjs --routes stump-climb,bridge --mover hero --one-way
//   node scenes/tinywood/walk-test.mjs --q "only=terrain,buildings,props" --port 5301
//   node scenes/tinywood/walk-test.mjs --no-drop                skip the trap case
//
// (Dec 7) The port defaults to 5193 (Tiny Wood's dev server). After the plain runs, the east land's log trap is dropped
// (__tinywoodEast.drop(), docs/tinywood/east.md) and left to land, and every route passing within 8 m of it is walked
// again, both ways, marked "(trap)". The played hero now starts a route marked ground on the ground, as the mannequin
// does (its place() takes the highest surface: under the log's branches or in the cave that was the branch or the lid),
// and after a snag is put back at the height it was walking at, not on whatever stands overhead.
//
// Needs a dev server. Writes exports/review/tinywood/walk-test.json.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../tools/cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const flag = (n) => args.includes(`--${n}`);
const PORT = opt('port', process.env.ISLE_PORT || '5193');
const DROP = !flag('no-drop');
const ONLY = opt('routes', '');
const MOVER = opt('mover', 'kit'); // kit (the hero kit's mannequin mover, the default) | hero (the played hero, keys) | auto (the hero when there is one)
const BOTH = !flag('one-way');
const Q = opt('q', '');

// the in-page walker: one route, one way, returns its findings
const WALKER = `(async () => {
  const app = __isle.app, world = app.world, L = app.sceneApi.layout, rig = app.rig;
  const kit = await import('/scenes/crypt/hero-kit.js');
  const DT = 1 / 30;
  function keyFor(code, down) { window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true })); }
  function hero() {
    const c = app.controls;
    return c && c.player && c.player.pos ? c : null;
  }
  // the mannequin's mover (the kit's Mover with the mannequin's radius), stepped by hand
  const mov = new kit.Mover({ world, layout: L }, { kind: 'mannequin', radius: 0.24 });
  // the played hero put at (x, z) standing at y (its mover keeps its own height)
  function heroAt(c, x, z, y) {
    const p = c.player;
    if (c.teleport) c.teleport(x, z); else { p.pos.x = x; p.pos.z = z; }
    if (p.mover) { p.mover.y = y; if (p.mover.pos) p.mover.pos.y = y; }
    p.pos.y = y;
  }
  window.__twalk = (name, back, useHero, tag = '') => {
    const R = L.ROUTES.find((r) => r.name === name);
    if (!R) return { route: name, error: 'no such route' };
    const pts = back ? R.pts.slice().reverse() : R.pts.slice();
    const out = { route: name + (back ? ' (back)' : '') + tag, mover: useHero ? 'hero' : 'kit', points: pts.length, reached: 0, metres: 0, time: 0, snags: [], falls: [], stepUp: 0, stepDown: 0, ups: [], steep: [], off: [], maxY: -99, done: false };
    const place = (x, z) => L.placeAt(x, z);
    let x = pts[0][0], z = pts[0][1];
    const c = hero();
    if (useHero && c) {
      c.setMode && c.setMode(c.list ? c.list[0] : (c.mode === 'camera' ? (c.modes ? c.modes[0] : 'mouse') : c.mode));
      const p = c.player;
      if (c.teleport) c.teleport(x, z); else { p.pos.x = x; p.pos.z = z; p.pos.y = world.standHeight(x, z); }
      if (R.ground) heroAt(c, x, z, world.standHeight(x, z, world.heightAt(x, z) + 0.3));
      __isle.tick(0.2);
    } else {
      mov.place(x, z, 0);
      // (expansion) a route marked ground starts on the ground, not on a structure overhead (the branches lean over
      // the log's mouths)
      if (R.ground) mov.y = mov.pos.y = world.standHeight(x, z, world.heightAt(x, z) + 0.3);
    }
    let y = useHero && c ? c.player.pos.y : mov.y;
    let target = 1, stall = 0, best = Infinity, held = new Set();
    const hist = [];
    let t = 0;
    while (target < pts.length && t < 400) {
      const [tx, tz] = pts[target];
      const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz);
      // a waypoint counts as reached within 0.45 m, or once the walker is past it along the next leg
      let past = false;
      if (target + 1 < pts.length && d < 1.0) {
        const nx = pts[target + 1][0] - tx, nz = pts[target + 1][1] - tz;
        past = (x - tx) * nx + (z - tz) * nz > 0;
      }
      if (d < 0.45 || past) { target++; out.reached = target - 1; best = Infinity; stall = 0; continue; }
      // look a little ahead along the route so corners are rounded, as a walker would
      let ax = dx / d, az = dz / d;
      if (d < 1.0 && target + 1 < pts.length) {
        const nx = pts[target + 1][0] - tx, nz = pts[target + 1][1] - tz, nl = Math.hypot(nx, nz) || 1;
        const k = (1 - d / 1.0) * 0.45;
        ax = ax * (1 - k) + (nx / nl) * k; az = az * (1 - k) + (nz / nl) * k;
        const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
      }
      let nxp, nzp, ny;
      if (useHero && c) {
        const { fwd, right } = rig.groundAxes();
        const f = ax * fwd.x + az * fwd.z, r = ax * right.x + az * right.z;
        const want = new Set();
        if (f > 0.38) want.add('KeyW'); else if (f < -0.38) want.add('KeyS');
        if (r > 0.38) want.add('KeyD'); else if (r < -0.38) want.add('KeyA');
        for (const k of held) if (!want.has(k)) keyFor(k, false);
        for (const k of want) if (!held.has(k)) keyFor(k, true);
        held = want;
        __isle.tick(DT);
        nxp = c.player.pos.x; nzp = c.player.pos.z; ny = c.player.pos.y;
      } else {
        // slow down into tight waypoints (the stair's turn), as a player would
        const k = d < 0.8 ? 0.6 : 1;
        mov.input.set(ax * k, az * k);
        mov.update(DT);
        world.time += DT;
        nxp = mov.pos.x; nzp = mov.pos.z; ny = mov.y;
      }
      const step = ny - y;
      if (step > out.stepUp) out.stepUp = step;
      if (step < out.stepDown) out.stepDown = step;
      if (step > 0.45) out.ups.push({ x: +nxp.toFixed(2), z: +nzp.toFixed(2), up: +step.toFixed(2), place: place(nxp, nzp) });
      if (step < -0.6) out.falls.push({ x: +nxp.toFixed(2), z: +nzp.toFixed(2), drop: +(-step).toFixed(2), place: place(nxp, nzp) });
      out.metres += Math.hypot(nxp - x, nzp - z);
      x = nxp; z = nzp; y = ny;
      if (y > out.maxY) out.maxY = +y.toFixed(2);
      hist.push([x, z, y]);
      // the climb over the last metre walked
      for (let i = hist.length - 2; i >= 0; i--) {
        const h = hist[i], run = Math.hypot(x - h[0], z - h[1]);
        if (run >= 1.0) {
          const deg = Math.atan2(Math.abs(y - h[2]), run) * 180 / Math.PI;
          if (deg > 34 && (!out.steep.length || Math.hypot(out.steep[out.steep.length - 1].x - x, out.steep[out.steep.length - 1].z - z) > 2)) out.steep.push({ x: +x.toFixed(2), z: +z.toFixed(2), deg: +deg.toFixed(1), place: place(x, z) });
          break;
        }
      }
      if (hist.length > 90) hist.shift();
      // off the planned level (on a trail, the walker stands within 0.55 m of the trail's graded line)
      const p = L.pathAt(x, z);
      if (p.d < p.w * 0.6 && !world.onSurface(x, z) && Math.abs(y - p.y) > 0.55 && out.off.length < 12) out.off.push({ x: +x.toFixed(2), z: +z.toFixed(2), y: +y.toFixed(2), plan: +p.y.toFixed(2), path: p.name });
      // stuck?
      const dn = Math.hypot(tx - x, tz - z);
      if (dn < best - 0.05) { best = dn; stall = 0; } else stall += DT;
      if (stall > 1.5) {
        out.snags.push({ at: target, x: +x.toFixed(2), z: +z.toFixed(2), y: +y.toFixed(2), to: [tx, tz], place: place(x, z) });
        // put the walker on the waypoint and go on
        x = tx; z = tz;
        if (useHero && c) { heroAt(c, x, z, world.standHeight(x, z, y + 0.3)); y = c.player.pos.y; }
        else { const yy = world.standHeight(x, z, y + 0.3); mov.place(x, z); mov.y = mov.pos.y = yy; y = yy; }
        target++; best = Infinity; stall = 0;
      }
      t += DT;
    }
    for (const k of held) keyFor(k, false);
    if (!useHero) mov.input.set(0, 0);
    out.time = +t.toFixed(1);
    out.metres = +out.metres.toFixed(1);
    out.stepUp = +out.stepUp.toFixed(2);
    out.stepDown = +out.stepDown.toFixed(2);
    out.done = target >= pts.length;
    out.reached = Math.min(target, pts.length - 1);
    return out;
  };
  return 'ok';
})()`;

const c = await launch({ width: 1280, height: 720 });
const report = { when: new Date().toISOString(), port: PORT, q: Q, runs: [] };
try {
  await c.goto(`http://localhost:${PORT}/?shot=1&scene=tinywood${Q ? '&' + Q : ''}`, 200);
  await c.evaluate(`new Promise((res, rej) => { const t = Date.now(); (function poll() { if (window.__isle && window.__isle.app.sceneApi) return window.__isle.ready().then(res); if (Date.now() - t > 90000) return rej(new Error('no scene after 90 s')); setTimeout(poll, 50); })(); })`, 120000);
  await c.evaluate(`__isle.hold(true)`);
  await c.evaluate(WALKER, 60000);
  const hasHero = JSON.parse(await c.evaluate(`JSON.stringify(!!(__isle.app.controls && __isle.app.controls.player && __isle.app.controls.player.pos))`));
  const useHero = MOVER === 'hero' || (MOVER === 'auto' && hasHero);
  report.mover = useHero ? 'hero' : 'kit';
  report.modules = JSON.parse(await c.evaluate(`JSON.stringify((__isle.app.sceneApi.modules || []).map((m) => m.name))`));
  const routes = JSON.parse(await c.evaluate(`JSON.stringify(__isle.app.sceneApi.layout.ROUTES.map((r) => r.name))`)).filter((r) => !ONLY || ONLY.split(',').includes(r));
  console.log(`walker: ${report.mover === 'hero' ? 'the hero' : "the hero kit's mannequin mover"}${hasHero ? '' : ' (no hero in the scene)'}; modules: ${report.modules.join(', ')}`);
  // the plain runs, then (the trap case) the routes near the east land's log trap again with the trap dropped and landed
  const runs = routes.map((r) => [r, '']);
  let trapNote = '';
  if (DROP) {
    const near = JSON.parse(await c.evaluate(`JSON.stringify((() => {
      const E = window.__tinywoodEast, tr = E && E.api && E.api.trap;
      if (!tr) return null;
      const L = __isle.app.sceneApi.layout;
      return L.ROUTES.filter((r) => r.pts.some((p, i) => {
        const q = r.pts[i + 1] || p, dx = q[0] - p[0], dz = q[1] - p[1], l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((tr.x - p[0]) * dx + (tr.z - p[1]) * dz) / l2));
        return Math.hypot(p[0] + dx * t - tr.x, p[1] + dz * t - tr.z) < 8;
      })).map((r) => r.name);
    })())`));
    if (near) runs.push(...near.filter((r) => !ONLY || ONLY.split(',').includes(r)).map((r) => [r, ' (trap)']));
    else trapNote = 'no east trap in the scene: the trap case skipped';
  }
  let dropped = false;
  for (const [r, tag] of runs) {
    if (tag && !dropped) {
      dropped = true;
      const st = JSON.parse(await c.evaluate(`(async () => { const tr = __tinywoodEast.api.trap; tr.drop(); for (let i = 0; i < 600 && !tr.landed; i++) __isle.tick(1 / 30); for (let i = 0; i < 90; i++) __isle.tick(1 / 30); return JSON.stringify({ landed: tr.landed, x: +tr.x.toFixed(2), z: +tr.z.toFixed(2) }); })()`, 120000));
      console.log(`the trap dropped (${st.landed ? 'landed' : 'NOT LANDED'}) at (${st.x}, ${st.z}): walking the routes near it again`);
      report.trap = st;
    }
    for (const back of BOTH ? [false, true] : [false]) {
      const res = JSON.parse(await c.evaluate(`JSON.stringify(__twalk(${JSON.stringify(r)}, ${back}, ${useHero}, ${JSON.stringify(tag)}))`, 300000));
      report.runs.push(res);
      console.log(
        `${res.route.padEnd(24)} ${res.done ? 'done    ' : 'NOT DONE'} ${res.reached}/${res.points - 1} pts, ${res.metres} m in ${res.time} s, top y ${res.maxY}` +
          `, snags ${res.snags.length}, falls ${res.falls.length}, steps +${res.stepUp} ${res.stepDown}, too tall ${res.ups.length}, too steep ${res.steep.length}, off ${res.off.length}`,
      );
      for (const s of res.snags) console.log(`    snag at point ${s.at} (${s.x}, ${s.z}) y ${s.y} -> (${s.to}) ${s.place}`);
      for (const f of res.falls) console.log(`    fall ${f.drop} m at (${f.x}, ${f.z}) ${f.place}`);
      for (const u of res.ups.slice(0, 4)) console.log(`    step up ${u.up} m at (${u.x}, ${u.z}) ${u.place}`);
      for (const s of res.steep.slice(0, 4)) console.log(`    steep ${s.deg} deg at (${s.x}, ${s.z}) ${s.place}`);
      for (const o of res.off.slice(0, 3)) console.log(`    off the plan: y ${o.y} vs ${o.plan} at (${o.x}, ${o.z}) on ${o.path}`);
    }
  }
  const bad = report.runs.reduce((n, r) => n + r.snags.length + r.falls.length + r.ups.length + r.steep.length + (r.done ? 0 : 1), 0);
  if (trapNote) console.log(trapNote);
  console.log(bad ? `${bad} problems in ${report.runs.length} runs` : `all ${report.runs.length} runs walk clean`);
  report.problems = bad;
} catch (e) {
  console.error('WALK TEST FAILED:', e.message);
  process.exitCode = 1;
} finally {
  const bad = c.logs.filter((l) => /error|exception/i.test(l) && !/favicon/i.test(l));
  report.console = bad;
  if (bad.length) console.log('console:\n  ' + bad.slice(0, 20).join('\n  '));
  else console.log('console clean');
  mkdirSync(path.join(ROOT, 'exports/review/tinywood'), { recursive: true });
  writeFileSync(path.join(ROOT, 'exports/review/tinywood/walk-test.json'), JSON.stringify(report, null, 1));
  await c.close();
}
