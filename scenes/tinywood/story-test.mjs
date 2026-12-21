#!/usr/bin/env node
// Tiny Wood's story test (the dark story, Dec 7; docs/tinywood/story.md "Testing"). In headless Chrome, with the world
// held and stepped by hand, it plays the story from a new game to the dawn through story-test.js's phases: the
// opening, Mother Alder's briefing, the five beacons, the cocoons, the cage, the two bosses, the last arrow. On the
// way she falls once at the Shroud (and wakes at its beacon) and once at the lair door (and wakes on the ground, not
// on the cave's roof); the page is loaded again mid-way with the save, and once more after the end. Last, a real
// load with no save (not a shot): the opening starts by itself and Esc skips it.
//
//   node scenes/tinywood/story-test.mjs                  (dev server on 5193: python3 tools/serve.py)
//   node scenes/tinywood/story-test.mjs --port 5301
//   node scenes/tinywood/story-test.mjs --until tower    (stop after that phase)
//
// Writes exports/review/tinywood/story-test.json. Exit code 1 when a check fails.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../tools/cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const PORT = opt('port', process.env.ISLE_PORT || '5193');
const UNTIL = opt('until', null);
const Q = 'save=1'; // (no hour: the story holds the night itself)

async function open(c, q, shot = true) {
  await c.goto(`http://localhost:${PORT}/?${shot ? 'shot=1&' : ''}scene=tinywood&${q}`, 200);
  await c.evaluate(`new Promise((res, rej) => { const t = Date.now(); (function poll() { if (window.__isle && window.__isle.app.sceneApi && window.__tinywoodStory) return window.__isle.ready().then(res); if (Date.now() - t > 90000) return rej(new Error('no scene after 90 s')); setTimeout(poll, 50); })(); })`, 120000);
  await c.evaluate(`__isle.hold(true)`);
  await c.evaluate(`import('/scenes/tinywood/story-test.js').then((m) => { window.__T = m; return true; })`, 30000);
}

const c = await launch({ width: 1280, height: 720 });
const out = { when: new Date().toISOString(), phases: [], errors: [] };
let fail = 0, total = 0, stopped = false;
async function phase(name, arg) {
  if (stopped) return null;
  let r;
  try {
    r = JSON.parse(await c.evaluate(`__T.phase(${JSON.stringify(name)}, ${JSON.stringify(arg ?? null)}).then((r) => JSON.stringify(r))`, 600000));
  } catch (e) {
    r = { name, ok: false, checks: [{ what: `phase "${name}" ran`, ok: false, note: e.message }], state: null };
  }
  out.phases.push(r);
  console.log(`\n${name}${r.state ? `  (beat ${r.state.beat}, beacons ${r.state.lit}, most awake ${r.peak})` : ''}`);
  for (const k of r.checks) {
    total++;
    if (!k.ok) fail++;
    console.log(`  ${k.ok ? 'pass' : 'FAIL'}  ${k.what}${k.note ? `  [${k.note}]` : ''}`);
  }
  if (UNTIL === name) stopped = true;
  return r;
}
try {
  await open(c, Q);
  await c.evaluate(`(localStorage.removeItem('tinywood.story'), true)`);
  for (const name of ['new', 'wake', 'hall', 'stump', 'mere', 'tower', 'shroud']) await phase(name);
  if (!stopped) {
    // mid-way: the page again, with the save
    const snap = JSON.parse(await c.evaluate(`JSON.stringify(__T.snap())`));
    await open(c, Q);
    await phase('load', snap);
    for (const name of ['shroud2', 'camp', 'lair', 'lantern']) await phase(name);
  }
  if (!stopped) {
    await open(c, Q);
    await phase('after');
    await c.evaluate(`(localStorage.removeItem('tinywood.story'), true)`);
    // a real load (not a shot), no save: the opening starts by itself; Esc skips it to the wake beat
    await open(c, 'save=0', false);
    await c.evaluate(`__isle.advance(1.5)`);
    const live = JSON.parse(await c.evaluate(`(() => { const S = __tinywoodStory; const a = S.state.scene; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true })); __isle.advance(1); const s = S.state; return JSON.stringify({ a, scene: s.scene, beat: s.beat, quest: s.quest, hour: __isle.app.env.hour }); })()`));
    const ok = live.a === 'wake' && !live.scene && live.beat === 'wake' && !!live.quest && Math.abs(live.hour - 22) < 0.05;
    total++;
    if (!ok) fail++;
    console.log(`\nlive\n  ${ok ? 'pass' : 'FAIL'}  a real new game opens with the cutscene; Esc skips it to the first goal  [${JSON.stringify(live)}]`);
    out.live = { ...live, ok };
  }
  out.errors = c.logs.filter((l) => /^\[(error|exception)\]/.test(l) && !/favicon/.test(l));
  total++;
  if (out.errors.length) {
    fail++;
    console.log('\nFAIL  console', JSON.stringify(out.errors.slice(0, 12), null, 1));
  } else console.log('\npass  console clean');
} catch (e) {
  fail++;
  console.log('FAIL', e.message);
  console.log(c.logs.slice(-12).join('\n'));
}
await c.close();
out.total = total;
out.failed = fail;
mkdirSync(path.join(ROOT, 'exports/review/tinywood'), { recursive: true });
writeFileSync(path.join(ROOT, 'exports/review/tinywood/story-test.json'), JSON.stringify(out, null, 1));
console.log(fail ? `\n${fail} of ${total} failed` : `\nall ${total} passed`);
process.exit(fail ? 1 : 0);
