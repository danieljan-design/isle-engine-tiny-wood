// Meters Tiny Wood's sound in headless Chrome (scenes/tinywood/sound-check.js renders it all offline through the
// game's own synth and buses), since nobody building it can listen: every effect, the ambience scenes, the music
// and the worst-case mixes.
//   node tools/audio/tinywood-meter.mjs              everything (fx, beds, music)
//   node tools/audio/tinywood-meter.mjs fx arrow     only the effects whose name has "arrow"
//   node tools/audio/tinywood-meter.mjs beds | music
//   node tools/audio/tinywood-meter.mjs music mix    only the mixes
//   node tools/audio/tinywood-meter.mjs live         the real wood (free play), sound on: it starts, the music loads,
//       every effect fires once without a fault, the hall and the combat levels move, a boss's loop takes the stage
//       and leaves it, the dawn cue plays and the loop returns, and the buses' live meters (AnalyserNodes: an
//       estimate; the offline numbers above are the exact ones)
// The dev server's port is ISLE_PORT (5193). dBFS: peak; loud, the loudest 400 ms (a momentary meter); rms over the
// whole render; len, seconds within 30 dB; pre, the peak before the ceiling (the ceiling is at -3).
import { launch } from '../cdp.mjs';

const args = process.argv.slice(2);
const what = ['fx', 'beds', 'music', 'live'].filter((w) => (!args.length && w !== 'live') || args[0] === w);
const only = args.slice(1);
const port = process.env.ISLE_PORT || 5193;
const c = await launch({ width: 400, height: 300 });
try {
  if (what.includes('live')) {
    await live(c);
    what.length = 0;
  } else await c.goto(`http://localhost:${port}/tools/blank.html`);
  for (const w of what) {
    const res = await c.evaluate(`import('/scenes/tinywood/sound-check.js').then((m) => m.${w}(${only.length ? JSON.stringify(only) : ''}))`, 900000);
    console.log(`\n== ${w}`);
    for (const [name, m] of Object.entries(res)) {
      if (typeof m !== 'object') { console.log(`  ${name}: ${m}`); continue; }
      const extra = Object.entries(m).filter(([k]) => !['peak', 'loud', 'rms', 'len'].includes(k)).map(([k, v]) => `${k} ${v}`).join('  ');
      console.log(`  ${name.padEnd(44)} peak ${String(m.peak).padStart(6)}  loud ${String(m.loud).padStart(6)}  rms ${String(m.rms).padStart(6)}  len ${String(m.len).padStart(5)}  ${extra}`);
    }
  }
  const bad = c.logs.filter((l) => /error|exception|warn|did not/i.test(l) && !/favicon/.test(l));
  if (bad.length) console.log('\nconsole:\n' + bad.join('\n'));
} finally {
  await c.close();
}

async function live(c) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await c.goto(`http://localhost:${port}/?scene=tinywood&story=0`);
  await c.evaluate(`new Promise((res, rej) => { const t = Date.now(); (function w() { if (window.__isle) return window.__isle.ready().then(res); if (Date.now() - t > 90000) return rej(new Error('no __isle')); setTimeout(w, 200); })(); })`, 120000);
  const ev = (x) => c.evaluate(x, 120000);
  const snd = (x) => ev(`(() => { const s = __tinywoodSound.state(); return JSON.stringify(${x}); })()`);
  console.log('ready; sound module:', await ev(`!!window.__tinywoodSound`), ' before any click:', await snd(`{ context: s.context, loaded: s.loaded }`));
  await ev(`__tinywoodSound.start()`);
  await sleep(8000);
  console.log('started', await snd(`{ playing: s.playing, music: s.music, faults: s.faults }`));
  // every effect, once (through the module's own event path)
  const cases = JSON.parse(await ev(`import('/scenes/tinywood/sound-check.js').then((m) => JSON.stringify(m.FX_CASES.map(([n, t, e]) => [t, e])))`));
  // (not the ones that move the music's own state: a boss waking or dying, the finale's dawn; those are checked below)
  const quiet = cases.filter(([t, e]) => !(t === 'boss' && (e.what === 'wake' || e.what === 'death')) && !(t === 'story' && e.scene === 'finale' && e.what === 'dawn'));
  await ev(`(${JSON.stringify(quiet)}).forEach(([t, e], i) => setTimeout(() => __tinywoodSound.play(t, e), i * 40)); true`);
  await sleep(quiet.length * 40 + 3000);
  console.log(`every effect fired once (${quiet.length}):`, await snd(`{ faults: s.faults, kinds: Object.keys(s.heard).length }`));
  const meters = async (label, ms = 6000) => {
    await ev(`__tinywoodSound.meters(true)`);
    await sleep(ms);
    const m = await ev(`__tinywoodSound.meters(true)`);
    console.log(`  ${label.padEnd(40)} ` + ['out', 'music', 'amb', 'fx', 'chime'].map((k) => `${k} ${m[k]?.rms ?? '-'}/${m[k]?.peak ?? '-'}`).join('  ') + '\n' + ''.padEnd(44) + (await snd(`{ m: (({ mode, boss, hall, combat, foes, cue, wood, bossAt }) => ({ mode, boss, hall, combat, foes, cue, wood, bossAt }))(s.music), beds: s.beds }`)));
  };
  console.log('live meters, rms/peak dBFS (the analysers sample about 40% of the time):');
  await meters('free play, where she stands');
  // a boss's loop by hand: it takes the stage, then leaves it and the wood's loop returns from its first bar
  await ev(`__tinywoodSound.boss('skarn', true); true`);
  await sleep(4000);
  await meters("Skarn's loop (by hand)", 5000);
  await ev(`__tinywoodSound.play('boss', { id: 'skarn', what: 'horn', x: 0, z: 0 }); true`);
  await meters('his horn', 4000);
  await ev(`__tinywoodSound.boss('skarn', false); true`);
  await sleep(6000);
  console.log('after the boss', await snd(`(({ mode, boss, wood, passes }) => ({ mode, boss, wood, passes }))(s.music)`));
  await ev(`__tinywoodSound.boss('mother', true); true`);
  await sleep(4000);
  await meters("Old Mother Silk's loop (by hand)", 5000);
  await ev(`__tinywoodSound.boss('mother', false); true`);
  await sleep(5000);
  // the dawn cue from the great lantern on (so the check is short): it plays, and the loop comes back under its end
  await ev(`__tinywoodSound.cue(26); true`);
  await sleep(3000);
  await meters('the dawn cue, the arrival', 5000);
  await sleep(16000);
  console.log('after the dawn cue', await snd(`(({ mode, cue, wood, passes, loaded }) => ({ mode, cue, wood, passes, loaded }))(s.music)`));
  // muted: the world plays on, nothing throws
  await ev(`__tinywoodSound.play('mute', { muted: true }); __tinywoodSound.play('arrow', { phase: 'loose' }); true`);
  await sleep(600);
  await ev(`__tinywoodSound.play('mute', { muted: false }); true`);
  console.log('end', await snd(`{ faults: s.faults, context: s.context }`));
  const bad = c.logs.filter((l) => /error|exception|did not/i.test(l) && !/favicon/.test(l));
  console.log(bad.length ? 'console:\n' + bad.join('\n') : 'console clean');
}
