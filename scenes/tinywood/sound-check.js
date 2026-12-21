// Tiny Wood's sound check (never loaded by the game): renders the sound effects, the ambience and the music on an
// OfflineAudioContext through the same synth, buses and ceiling the game uses (sound-synth.js), and meters each one,
// since nobody building this can listen. tools/audio/tinywood-meter.mjs runs it in headless Chrome.
//
//   const m = await import('/scenes/tinywood/sound-check.js');
//   await m.fx()      every effect: { name: { peak, loud, rms, len } }   (dBFS; loud = the loudest 400 ms)
//   await m.beds()    the ambience scenes (10 s each, measured over the last 7)
//   await m.music()   the six music files at the game's levels, each loop's seam as the game plays it (the AAC file,
//                     its lead skipped), and the mixes: a fight in the wood, and the worst cases (a boss fight with
//                     gore, the horn and the music up), with the peak before the ceiling (pre) and after it (peak)
import { makeSynth } from './sound-synth.js';
import { makeBeds, LAIR } from './sound-beds.js';
import { makeFx } from './sound-fx.js';
import { LOOP, BOSS_LOOP, MIX, DAWN } from './sound-notes.js';
import * as calls from './sound-calls.js';
import * as L from './layout.js';

const SR = 48000;
const db = (x) => +(20 * Math.log10(Math.max(x, 1e-7))).toFixed(1);

function measure(buf, from = 0, to = buf.duration, ch = 0) {
  const l = buf.getChannelData(ch), r = buf.getChannelData(ch + 1);
  const i0 = Math.floor(from * SR), i1 = Math.min(l.length, Math.floor(to * SR));
  let pk = 0, e = 0;
  for (let i = i0; i < i1; i++) {
    pk = Math.max(pk, Math.abs(l[i]), Math.abs(r[i]));
    e += (l[i] * l[i] + r[i] * r[i]) / 2;
  }
  // the loudest 400 ms (a momentary meter), and how long the sound is within 30 dB of it
  const w = Math.round(0.4 * SR), hop = Math.round(0.05 * SR);
  let best = 0;
  const wins = [];
  for (let s = i0; s + w <= i1; s += hop) {
    let q = 0;
    for (let i = s; i < s + w; i += 4) q += (l[i] * l[i] + r[i] * r[i]) / 2;
    const v = Math.sqrt(q / (w / 4));
    wins.push(v);
    best = Math.max(best, v);
  }
  const len = wins.filter((v) => v > best * 0.0316).length * 0.05;
  return { peak: db(pk), loud: db(best), rms: db(Math.sqrt(e / Math.max(1, i1 - i0))), len: +len.toFixed(2) };
}

const pos = (x, z, y = 0) => ({ x, y, z });
function stubCtx(o = {}) {
  const zones = o.zones || [];
  const W = { clear: 1, cloudy: 0, rain: 0, storm: 0, fog: 0, snow: 0, ...(o.weights || {}) };
  const wind = { base: o.wind ?? 0.32, gust: o.gust ?? 0, strength: () => o.wind ?? 0.32 };
  return {
    world: { wind, zones, foes: o.foes || [], flames: { list: o.flames || [], isLit: (f) => !!f.on }, addZone: (z) => (zones.push(z), z) },
    env: { weights: W, night: o.night ?? 1, hour: o.hour ?? 23, wetness: o.wetness ?? 0, year: { winter: 0 }, windStrength: wind.base, on: () => () => {} },
    layout: L,
    modules: { props: {}, npcs: {}, foes: { skarn: o.skarn || null, mother: o.mother || null }, dark: { flames: o.camp || [] } },
  };
}
const stubHero = (o = {}) => {
  const h = { kind: 'elf', pos: o.ear || pos(0, 0), hearts: o.hearts ?? 3, maxHearts: 3, dead: false, gliding: !!o.glide };
  return () => h;
};

/** render `sec` seconds on an offline context: setup(S, ac) plays; tick(S, t) runs every 0.1 s (via suspend).
 *  The render has four channels: the mix after the ceiling in 0 and 1, the same before it in 2 and 3. */
async function render(sec, setup, tick = null) {
  const ac = new OfflineAudioContext(4, Math.round(SR * sec), SR);
  const S = makeSynth(ac, { seed: 424242 });
  S.out.gain.value = 1;
  const split = ac.createChannelSplitter(2), merge = ac.createChannelMerger(4);
  S.out.connect(split);
  split.connect(merge, 0, 2);
  split.connect(merge, 1, 3);
  merge.connect(ac.destination);
  const r = await setup(S, ac);
  if (tick) for (let t = 0.1; t < sec - 0.05; t += 0.1) ac.suspend(+t.toFixed(3)).then(() => { tick(S, t, r); ac.resume(); });
  return ac.startRendering();
}

// every effect, as the world raises it, a metre or two from the ear (or on the ear)
const NEAR = { x: 1.5, z: 0.5 };
const AT = { x: 5, z: 2 };
const arrow = (phase, o = {}) => ['arrow ' + phase + (o.surface ? ' ' + (o.foe || o.target || o.surface) : '') + (o.weak ? ' weak' : '') + (o.lit ? ' lit' : ''), 'arrow', { kind: 'elf', phase, power: 1, ...AT, ...o }];
const foe = (phase, kind, family, how) => [`foe ${phase} ${kind}${how ? ' ' + how : ''}`, 'foe', { phase, kind, family, how, id: 'f1', ...AT }];
const boss = (id, what, o = {}) => [`boss ${id} ${what}`, 'boss', { id, what, hp: 10, hpMax: 20, x: 6, z: 2, ...o }];
const gore = (type, family = 'orc') => [`gore ${type} ${family}`, 'gore', { type, family, ...AT }];
const dark = (id, what, o = {}) => [`dark ${id} ${what}${o.holds ? ' ' + o.holds : ''}`, 'dark', { id, what, ...AT, ...o }];
const story = (what, o = {}) => [`story ${what}${o.n ? ' n' : ''}`, 'story', { what, source: 'story', ...o }];
export const FX_CASES = [
  ...['moss', 'soil', 'sand', 'wood', 'fungus', 'stone', 'leaf', 'water'].map((s) => [`step elf ${s}`, 'step', { kind: 'elf', surface: s }]),
  ['step villager (3 m)', 'step', { kind: 'alder', surface: 'moss', x: 3, z: 0 }], ['land', 'land', { kind: 'elf', surface: 'moss' }],
  ['hop', 'hop', { kind: 'elf' }], ['vault', 'hop', { kind: 'elf', vault: true }], ['glide on', 'glide', { kind: 'elf', on: true }],
  ['blow', 'blow', { kind: 'elf' }], ['call', 'call', { kind: 'elf' }], ['mode', 'mode', { mode: 'camera' }], ['interact', 'interact', { kind: 'elf', id: 'x' }],
  arrow('draw'), arrow('loose'), arrow('loose', { lit: true }), arrow('pickup'), arrow('empty'),
  arrow('hit', { surface: 'foe', foe: 'brute' }), arrow('hit', { surface: 'foe', foe: 'brute', weak: true }), arrow('hit', { surface: 'foe', foe: 'hunter' }),
  arrow('hit', { surface: 'foe', foe: 'hunter', weak: true }), arrow('hit', { surface: 'foe', foe: 'hatchling' }), arrow('hit', { surface: 'foe', foe: 'mother' }),
  arrow('hit', { surface: 'foe', foe: 'beetle' }), arrow('hit', { surface: 'foe', foe: 'skarn', lit: true }),
  ...['web', 'rope', 'totem', 'beacon', 'bell', 'sac', 'puffball', 'target', 'lantern'].map((t) => arrow('hit', { surface: 'target', target: t })),
  ...['wood', 'stone', 'moss', 'soil', 'leaf', 'water'].map((s) => arrow('hit', { surface: s })),
  ['quiver refill', 'quiver', { n: 12, max: 12 }],
  ['hurt half', 'hurt', { n: 0.5, hearts: 2.5, max: 3 }], ['hurt hard, last heart', 'hurt', { n: 1, hearts: 1, max: 3 }], ['heal', 'heal', { n: 1, hearts: 3 }],
  ['death', 'death', {}], ['respawn', 'respawn', { x: 0, z: 0 }], ['checkpoint', 'checkpoint', { x: 0, z: 0 }], ['slow on', 'slow', { on: true, seconds: 2 }], ['slow off', 'slow', { on: false }],
  ...['climb', 'drop', 'rise', 'burrow'].map((how) => foe('enter', 'hunter', 'spider', how)), foe('enter', 'sneak', 'orc', 'rise'),
  ...['arrive', 'wake', 'alarm', 'attack', 'leap', 'silk', 'silked', 'hit', 'die', 'gone'].map((ph) => foe(ph, 'hunter', 'spider')),
  ...['wake', 'attack', 'hit', 'die'].map((ph) => foe(ph, 'hatchling', 'spider')), foe('die', 'spinner', 'spider'),
  ...['arrive', 'wake', 'alarm', 'attack', 'hit', 'die'].map((ph) => foe(ph, 'brute', 'orc')),
  ...['wake', 'attack', 'hit', 'die'].map((ph) => foe(ph, 'sneak', 'orc')), foe('attack', 'torch', 'orc'), foe('bolt', 'torch', 'orc'),
  ['foe hit head', 'foe', { phase: 'hit', kind: 'brute', family: 'orc', how: 'head', ...AT }],
  ...['paw', 'charge', 'crash', 'toss', 'wake', 'hit', 'die'].map((ph) => foe(ph, 'beetle', 'beetle')),
  ...['clang', 'guard', 'horn'].map((ph) => foe(ph, 'skarn', 'orc')),
  boss('mother', 'wake'), boss('mother', 'eye'), boss('mother', 'phase'), boss('mother', 'rear', { seconds: 1.2 }), boss('mother', 'belly', { lit: true }),
  boss('mother', 'hit'), boss('mother', 'brood', { n: 5 }), boss('mother', 'death'), boss('mother', 'burst'),
  boss('skarn', 'wake'), boss('skarn', 'hit'), boss('skarn', 'horn'), boss('skarn', 'guard'), boss('skarn', 'death'),
  ...['spray', 'pool', 'limb', 'head', 'pop', 'burst', 'blast', 'flood'].map((t) => gore(t)), gore('limb', 'spider'), gore('burst', 'spider'),
  ['ward (she sleeps)', 'ward', { id: 'mother', asleep: true, x: 8, z: 0 }],
  dark('c1', 'cut', { holds: 'living' }), dark('c1', 'split', { holds: 'living' }), dark('c2', 'split', { holds: 'husk' }), dark('c3', 'split', { holds: 'old' }),
  dark('w1', 'fall'), dark('w1', 'sag'), dark('w1', 'burn'), dark('w1', 'burnt'), dark('gate', 'burn'), dark('campfire', 'lit'), dark('campfire', 'out'),
  dark('totem1', 'knock'), dark('totems', 'totems'), dark('cage', 'open'), dark('cage', 'drop'), dark('cage', 'land'), dark('puff', 'burst'),
  dark('last', 'swing'), dark('stones', 'rise'), dark('stones', 'sink'), dark('sac1', 'burn'),
  ['beacon lit', 'beacon', { source: 'props', id: 'b1', on: true, x: 4, z: 0 }], ['beacon snuffed', 'beacon', { source: 'props', id: 'b2', on: false, x: 4, z: 0 }],
  ['the great lantern', 'beacon', { source: 'hall', id: 'great', on: true, x: 4, z: 0 }], ['great lantern, a plain arrow', 'hall', { what: 'greatLanternHit', lit: false, armed: false }],
  ['lantern lit', 'lantern:lit', { x: 2, z: 0 }], ['lantern out', 'lantern', { on: false, x: 2, z: 0 }], ['carry eye', 'carry', { what: 'eye', on: true }],
  ['seeds 1', 'seeds', { n: 1 }], ['seeds 5', 'seeds', { n: 5 }], ['egg found', 'egg', { id: 'x' }], ['quest', 'quest', 'Light the beacons'],
  ...['sorrel', 'alder', 'wick', 'bramble', 'pip', 'toad', 'warden', 'skarn', 'tale', 'snail'].map((who) => [`talk ${who}`, 'talk:open', { who }]), ['talk next', 'talk:next', { who: 'alder' }],
  ['crow call', 'robin', { what: 'call', x: 10, z: 0 }], ['crow song (three caws)', 'robin', { what: 'song', x: 10, z: 0 }], ['crow shadow', 'robin', { what: 'shadow' }],
  ['crow landed (8 m)', 'robin', { what: 'landed', x: 8, z: 0 }], ['crow feeds', 'robin', { what: 'worm', x: 4, z: 0 }], ['crow take', 'robin', { what: 'take', x: 4, z: 0 }], ['crow gone', 'robin', { what: 'gone', x: 8, z: 0 }],
  ['toad croak (6 m)', 'croak', { who: 'toad', x: 6, z: 0 }], ['toad snap', 'toad', { what: 'snap', x: 6, z: 0 }], ['toad splash', 'toad', { what: 'splash', x: 6, z: 0 }],
  ['snail munch', 'snail', { what: 'munch', ...NEAR }], ['snail top', 'snail', { what: 'top', ...NEAR }], ['splash', 'splash', { size: 0.8, ...NEAR }],
  ['beetle takeoff', 'bug', { kind: 'beetle', what: 'takeoff', ...NEAR }], ['dragonfly', 'bug', { kind: 'dragonfly', what: 'dart', ...NEAR }], ['moth', 'bug', { kind: 'moth', what: 'bump', ...NEAR }],
  ['bluebottle crash', 'bluebottle', { what: 'crash', ...NEAR }], ['gust', 'gust', 0.7], ['berry bounce', 'flora', { what: 'berry', state: 'bounce', ...NEAR }], ['web tear', 'props', { id: 'web', what: 'tear' }],
  story('dark'), story('lanterns-out', { secs: 4.5 }), story('scream', { x: 20, z: 5 }), story('wake'), story('wave', { n: 2, of: 4 }), story('swarm-done'),
  story('beacon', { n: 3 }), story('snuffed'), story('refill', { by: 'pip' }), story('warden', { alive: true }), story('husk'), story('eye'), story('paid'), story('stones'),
  story('drowned'), story('cage'), story('door', { boss: 'skarn' }), story('trap', { hit: true }), story('banner'), story('jaw'),
  story('flight', { secs: 4.4, scene: 'finale' }), story('wave', { scene: 'finale' }), story('webs', { scene: 'finale' }), story('dawn', { scene: 'finale' }), story('card'),
  ...[['call', 'ring', { n: 3 }], ['call', 'answer'], ['mark', 'bullseye'], ['mark', 'volley'], ['longshot', 'loose'], ['longshot', 'lit'], ['sneak', 'cut'], ['sneak', 'land'],
    ['sneak', 'shed'], ['sneak', 'kill'], ['puffball', 'spores'], ['holdstill', 'ready'], ['holdstill', 'cheer'], ['holdstill', 'hat'], ['nursery', 'hiss'], ['totems', 'knock'],
    ['totems', 'banner'], ['crown', 'rise'], ['crown', 'sink'], ['last', 'swing'], ['last', 'bow'], ['toll', 'eye'], ['toll', 'take'], ['toll', 'verse'], ['ring', 'rise'], ['ring', 'wait'],
    ['ring', 'dig'], ['ring', 'quiver'], ['crow', 'land'], ['crow', 'rise'], ['crow', 'perch'], ['crow', 'take']]
    .map(([id, what, x]) => [`egg ${id} ${what}`, 'egg-moment', { id, what, x: 3, z: 1, ...(x || {}) }]),
];
const LONG = /boss|death|respawn|story|egg |gate|horn|ward|great|flood|totems|scream|charge|sac1|seeds 5/;

export async function fx(only = null) {
  const out = {};
  for (const [name, type, e] of FX_CASES) {
    if (only && !only.some((o) => name.includes(o))) continue;
    const buf = await render(LONG.test(name) ? 9 : 3.5, (S) => {
      const beds = { angryFly() {}, hush() {} };
      const { FX } = makeFx(S, { beds, ctx: stubCtx(), hero: stubHero(), music: { duck() {} } });
      if (type === 'quiver') FX.quiver({ n: 0, max: 12 }); // (the first count she hears is where she starts: silent)
      FX[type](e);
    });
    out[name] = measure(buf);
  }
  return out;
}

// the ambience: [name, ctx options, hero options]
const FOE = (dead, awake = false) => ({ dead, awake, phase: awake ? 1 : 0, foe: { alive: !dead, awake } });
const CAMP = [{ id: 'campfire', x: 33.6, y: 0, z: 15.2, lit: () => true }];
export const BED_CASES = [
  ['the night wood, still', {}, { ear: pos(-2, -6) }],
  ['the night wood, a wind up', { wind: 0.7, gust: 0.5 }, { ear: pos(-2, -6) }],
  ['by the rim, wind', { wind: 0.6 }, { ear: pos(4, 46) }],
  ['the Shroud (webs)', {}, { ear: pos(-38.5, -23.5) }],
  ['the lair, she sleeps', { mother: FOE(false) }, { ear: pos(LAIR.x, LAIR.z) }],
  ['the lair, she is dead', { mother: FOE(true) }, { ear: pos(LAIR.x, LAIR.z) }],
  ['the Ashmaw camp fire, 3 m', { camp: CAMP, skarn: FOE(false) }, { ear: pos(36, 15.2) }],
  ['the camp fire, 12 m', { camp: CAMP, skarn: FOE(false) }, { ear: pos(45.6, 15.2) }],
  ['the camp, Skarn dead (no fire)', { camp: CAMP, skarn: FOE(true) }, { ear: pos(36, 15.2) }],
  ['a brazier, 2 m', { flames: [{ x: 2, z: 0, on: true }] }, { ear: pos(0, 0) }],
  ['rain at night', { wind: 0.65, weights: { clear: 0, rain: 1 }, wetness: 1 }, { ear: pos(16, 14) }],
  ['thunderstorm', { wind: 1, gust: 0.7, weights: { clear: 0, storm: 1 }, wetness: 1 }, { ear: pos(0, 0) }],
  ['the mere shore', { zones: [{ kind: 'pond', pos: pos(-14, 18), r: 15, gain: 0.5 }] }, { ear: pos(-1, 18) }],
  ['the trickle', { zones: [{ kind: 'river', pos: pos(-20, 30), r: 5, gain: 0.18 }] }, { ear: pos(-20, 31) }],
  ['bluebottles near', { zones: [{ kind: 'buzz', pos: pos(1, 0), r: 11, gain: 1 }] }, { ear: pos(0, 0) }],
  ['her last half heart', {}, { ear: pos(0, 0), hearts: 0.5 }],
  ['gliding', {}, { ear: pos(0, 0), glide: true }],
  ['day, after the dawn', { night: 0, hour: 11 }, { ear: pos(16, 14) }],
  ['the true dawn (06:00)', { night: 0.15, hour: 6 }, { ear: pos(16, 14) }],
];
export async function beds(only = null, sec = 10) {
  const out = {};
  for (const [name, co, ho] of BED_CASES) {
    if (only && !only.some((o) => name.includes(o))) continue;
    const ctx = stubCtx(co);
    const hero = stubHero(ho);
    const buf = await render(sec, (S) => {
      S.ear.x = ho.ear.x;
      S.ear.z = ho.ear.z;
      const b = makeBeds(S, ctx, { listener: () => ho.ear, hero });
      if (name === 'thunderstorm') calls.thunder(S, { at: 4, dist: 0.3 });
      return b;
    }, (S, t, b) => b.update(0.1));
    out[name] = measure(buf, 3, sec);
  }
  return out;
}

async function decode(name) {
  const data = await (await fetch(new URL(`./audio/tinywood-${name}.m4a`, import.meta.url))).arrayBuffer();
  const tmp = new OfflineAudioContext(2, SR, SR);
  const size = data.byteLength;
  const b = await tmp.decodeAudioData(data);
  b.bytes = size;
  return b;
}
function leadOf(b) {
  const d = b.getChannelData(0);
  for (let i = 0; i < Math.min(d.length, SR / 4); i++) if (Math.abs(d[i]) > 3e-4) return Math.max(0, i / SR - 0.003);
  return 0;
}
/** the seam as the game plays it: the decoded file over itself `loop` seconds on, RMS per second round the join */
function seam(b, loop, lead) {
  const l = b.getChannelData(0), r = b.getChannelData(1), n = l.length;
  const i0 = Math.round(lead * SR), off = Math.round(loop * SR);
  const sec = [];
  for (let s = loop - 8; s < loop + 8; s++) {
    let q = 0, c = 0;
    for (let i = i0 + s * SR; i < i0 + (s + 1) * SR; i += 2, c++) {
      const a = i < n ? (l[i] + r[i]) / 2 : 0;
      const j = i - off;
      const p = j >= i0 && j < n ? (l[j] + r[j]) / 2 : 0;
      q += (a + p) ** 2;
    }
    sec.push(20 * Math.log10(Math.max(Math.sqrt(q / c), 1e-9)));
  }
  const steps = sec.slice(1).map((x, i) => Math.abs(x - sec[i]));
  return { seam: +steps[7].toFixed(1), elsewhere: +Math.max(...steps.filter((_, i) => i !== 7)).toFixed(1) };
}
const play = (S, ac, b, gain, at = 0, off = 0, to = S.loops) => {
  const src = ac.createBufferSource();
  src.buffer = b;
  const g = S.gainNode(gain, to);
  src.connect(g);
  src.start(at, off);
  return g;
};
/** where a file is loudest: the start of its loudest `win` seconds */
function loudest(b, win) {
  const l = b.getChannelData(0), w = Math.round(win * SR), hop = SR;
  let best = 0, at = 0;
  for (let s = 0; s + w <= l.length; s += hop) {
    let q = 0;
    for (let i = s; i < s + w; i += 16) q += l[i] * l[i];
    if (q > best) { best = q; at = s; }
  }
  return at / SR;
}

/** the music at the game's levels, the seams, and the mixes */
export async function music(only = null) {
  const out = {};
  const B = {};
  const loops = { gloam: LOOP, hall: LOOP, combat: LOOP, mother: BOSS_LOOP.mother, skarn: BOSS_LOOP.skarn };
  let bytes = 0;
  for (const name of ['gloam', 'hall', 'combat', 'mother', 'skarn', 'dawn']) {
    const b = (B[name] = await decode(name));
    const size = b.bytes;
    bytes += size;
    if (only && !only.some((o) => name.includes(o))) continue;
    const buf = await render(b.duration, (S, ac) => void play(S, ac, b, MIX[name]));
    const lead = leadOf(b);
    out[`tinywood-${name}`] = { ...measure(buf), seconds: +b.duration.toFixed(2), lead: +lead.toFixed(4), MB: +(size / 1e6).toFixed(2), ...(loops[name] ? seam(b, loops[name], lead) : {}) };
  }
  out['total download, MB'] = +(bytes / 1e6).toFixed(2);
  if (only && !only.some((o) => 'mix'.includes(o))) return out;
  const both = (buf, from, to) => ({ ...measure(buf, from, to), pre: measure(buf, from, to, 2).peak });

  // a fight in the wood: the main theme with the combat stem full up, the night's ambience, arrows and three foes
  {
    const ear = pos(-2, -6);
    const ctx = stubCtx({ wind: 0.5 });
    const t0 = loudest(B.gloam, 24);
    const buf = await render(24, (S, ac) => {
      play(S, ac, B.gloam, MIX.gloam, 0, t0);
      play(S, ac, B.combat, MIX.combat, 0, t0);
      const b = makeBeds(S, ctx, { listener: () => ear, hero: stubHero({ ear, hearts: 1 }) });
      const { FX } = makeFx(S, { beds: b, ctx, hero: stubHero({ ear }), music: { duck() {} } });
      return { b, FX };
    }, (S, t, r) => {
      r.b.update(0.1);
      const i = Math.round(t * 10);
      const at = { x: -2 + 4 * Math.sin(i), z: -6 + 4 * Math.cos(i * 1.3) };
      if (i % 2 === 0) r.FX.step({ kind: 'elf', surface: 'leaf', run: true });
      if (i % 12 === 0) r.FX.arrow({ phase: 'draw' });
      if (i % 12 === 6) r.FX.arrow({ phase: 'loose', power: 1 });
      if (i % 12 === 9) { r.FX.arrow({ phase: 'hit', surface: 'foe', foe: i % 24 === 9 ? 'hunter' : 'brute', weak: i % 36 === 9, power: 1, ...at }); r.FX.foe({ phase: 'hit', kind: 'hunter', family: 'spider', ...at }); }
      if (i % 17 === 3) r.FX.foe({ phase: 'attack', kind: i % 2 ? 'brute' : 'hunter', family: i % 2 ? 'orc' : 'spider', ...at });
      if (i % 40 === 20) { r.FX.foe({ phase: 'die', kind: 'brute', family: 'orc', ...at }); r.FX.gore({ type: 'burst', family: 'orc', ...at }); r.FX.gore({ type: 'head', family: 'orc', ...at }); }
      if (i === 100) r.FX.hurt({ n: 1, hearts: 1, max: 3 });
    });
    out['mix: a fight in the wood (theme + combat stem, 3 foes, gore, low health)'] = both(buf, 2, 24);
  }
  // the worst cases: a boss's loop at its loudest, everything the fight has at once. `duck` as the game plays the
  // horn (the music pulled down under it); without, nothing gives way
  const bossMix = async (id, duck) => {
    const ear = id === 'skarn' ? pos(90, -28) : pos(LAIR.x, LAIR.z + 4);
    const ctx = stubCtx({ wind: 0.6, gust: 0.4, camp: [{ id: 'campfire', x: ear.x + 3, y: 0, z: ear.z, lit: () => true }], skarn: FOE(false, true), mother: FOE(false, true) });
    const t0 = loudest(B[id], 20);
    const lift = id === 'skarn' ? MIX.hornLift : 1;
    const buf = await render(20, (S, ac) => {
      play(S, ac, B[id], MIX[id] * lift, 0, Math.min(t0, B[id].duration - 21));
      const b = makeBeds(S, ctx, { listener: () => ear, hero: stubHero({ ear, hearts: 0.5 }) });
      b.fight(1);
      const { FX } = makeFx(S, { beds: b, ctx, hero: stubHero({ ear }), music: { duck() {} } });
      S.ear.x = ear.x;
      S.ear.z = ear.z;
      return { b, FX };
    }, (S, t, r) => {
      r.b.update(0.1);
      const i = Math.round(t * 10);
      const at = { x: ear.x + 3 * Math.sin(i), z: ear.z + 3 * Math.cos(i * 1.3) };
      if (i % 2 === 0) r.FX.step({ kind: 'elf', surface: 'soil', run: true });
      if (i % 10 === 0) r.FX.arrow({ phase: 'draw' });
      if (i % 10 === 5) r.FX.arrow({ phase: 'loose', power: 1, lit: true });
      if (i % 10 === 8) { r.FX.arrow({ phase: 'hit', surface: 'foe', foe: id, weak: true, lit: true, power: 1, ...at }); r.FX.boss({ id, what: 'hit', ...at }); }
      if (i === 5) r.FX.boss({ id, what: 'wake', ...at });
      if (i % 23 === 11) { r.FX.gore({ type: 'burst', family: id === 'skarn' ? 'orc' : 'spider', ...at }); r.FX.gore({ type: 'spray', ...at }); r.FX.gore({ type: 'limb', ...at }); }
      if (i === 40) r.FX.hurt({ n: 1, hearts: 0.5, max: 3 });
      if (id === 'skarn') {
        if (i === 30 || i === 150) { r.FX.foe({ phase: 'charge', kind: 'beetle', family: 'beetle', ...at }); }
        if (i === 42 || i === 162) { r.FX.foe({ phase: 'crash', kind: 'beetle', family: 'beetle', ...at }); r.FX.gore({ type: 'blast', ...at }); }
        if (i === 80) {
          r.FX.boss({ id, what: 'horn', ...at });
          r.FX.gore({ type: 'head', ...at });
          if (duck) {
            const g = S.musicDuck.gain, now = S.ac.currentTime;
            g.setValueAtTime(1, now); g.linearRampToValueAtTime(0.22, now + 0.4); g.setValueAtTime(0.22, now + 2.7); g.linearRampToValueAtTime(1, now + 3.3);
          }
        }
        if (i % 30 === 15) r.FX.foe({ phase: 'clang', kind: 'skarn', family: 'orc', ...at });
        if (i === 120) { r.FX.foe({ phase: 'die', kind: 'brute', family: 'orc', ...at }); r.FX.gore({ type: 'flood', ...at }); }
      } else {
        if (i === 40) r.FX.boss({ id, what: 'rear', seconds: 1.2, ...at });
        if (i === 60) { r.FX.boss({ id, what: 'eye', ...at }); r.FX.gore({ type: 'pop', family: 'spider', ...at }); }
        if (i === 80) { r.FX.boss({ id, what: 'phase', ...at }); r.FX.boss({ id, what: 'brood', n: 6, ...at }); }
        if (i === 110) r.FX.boss({ id, what: 'belly', lit: true, ...at });
        if (i === 130) { r.FX.gore({ type: 'flood', family: 'spider', ...at }); r.FX.gore({ type: 'blast', family: 'spider', ...at }); }
        if (i % 15 === 7) { r.FX.foe({ phase: 'attack', kind: 'hatchling', family: 'spider', ...at }); r.FX.foe({ phase: 'die', kind: 'hatchling', family: 'spider', ...at }); }
      }
    });
    return both(buf, 0.5, 20);
  };
  out['WORST: Skarn, the music up, gore, the beetle, the horn (nothing ducked)'] = await bossMix('skarn', false);
  out['Skarn as the game plays it (the music ducks under the horn)'] = await bossMix('skarn', true);
  out['WORST: Old Mother Silk, the music up, her roars, the brood, the flood'] = await bossMix('mother', false);
  // the dawn: the cue with the great lantern, the wave and the webs burning over it
  {
    const buf = await render(DAWN.length, (S, ac) => {
      play(S, ac, B.dawn, MIX.dawn, 0, 0, S.cue);
      const ctx = stubCtx({});
      const b = makeBeds(S, ctx, { listener: () => pos(20, 8), hero: stubHero({ ear: pos(20, 8) }) });
      b.finale(0.7);
      const { FX } = makeFx(S, { beds: b, ctx, hero: stubHero({ ear: pos(20, 8) }), music: { duck() {} } });
      return { b, FX };
    }, (S, t, r) => {
      r.b.update(0.1);
      const near = (x) => Math.abs(t - x) < 0.05;
      if (near(0.1)) { r.FX.arrow({ phase: 'loose', power: 1, lit: true }); r.FX.story({ what: 'flight', secs: DAWN.great, scene: 'finale' }); }
      if (near(DAWN.great)) r.FX.beacon({ source: 'hall', id: 'great', on: true, x: 20.5, z: 8 });
      if (near(DAWN.wave)) r.FX.story({ what: 'wave', scene: 'finale' });
      if (near(DAWN.webs)) r.FX.story({ what: 'webs', scene: 'finale' });
      if (near(DAWN.dawn)) r.FX.story({ what: 'dawn', scene: 'finale' });
    });
    out['mix: the finale (the dawn cue, the great lantern, the webs burning)'] = both(buf, 0, DAWN.length);
  }
  return out;
}
