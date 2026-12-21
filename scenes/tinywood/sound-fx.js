// Tiny Wood's sound effects, the dark wood (sound.js calls FX[type](e) for every world event it hears; the list is
// in docs/tinywood/sound.md). Each is a few bursts of filtered noise and tones through the synth (sound-synth.js) or
// a voice from sound-calls.js, quieter with distance from the ear (Sorrel), placed left or right on screen.
// Here: her footsteps and small moves, the talk card, lanterns, the crow, Old Toad, the small life, the story's
// beats. The fight (the bow, the foes, the bosses, the gore, fire and web) is sound-fight.js, folded into the same
// table; the Easter eggs' moments are sound-moments.js.
import * as calls from './sound-calls.js';
import { PENTA_HZ, MOTIF, hz } from './sound-notes.js';
import { makeMoments } from './sound-moments.js';
import { makeFight } from './sound-fight.js';
import { withTrim } from './sound-synth.js';

// ---- the levels: how loud each event plays, as a scale on what its handler was written at (set by the meters:
// tools/audio/tinywood-meter.mjs fx; the numbers are in docs/tinywood/sound.md). A number, or a function of the event.
const SPIDER_PH = { arrive: 5, wake: 2.8, alarm: 4.3, attack: 4, leap: 2.5, silk: 6, silked: 7, hit: 5.4, die: 2.4, gone: 4 };
const ORC_PH = { arrive: 2.7, wake: 2, alarm: 2, attack: 2, hit: 1.8, die: 1.5, clang: 3.5, guard: 4, bolt: 2.5, horn: 1.4 };
const BEETLE_PH = { arrive: 2, paw: 2.7, charge: 1.7, crash: 2, toss: 3, wake: 6, hit: 7.5, die: 1, attack: 2.5 };
const MOTHER = { wake: 1, eye: 2.6, phase: 1.5, rear: 1.6, belly: 2.5, hit: 3.2, brood: 3.5, death: 1, burst: 3.2 };
const SKARN = { wake: 1, hit: 2, horn: 1.7, guard: 3.8, death: 1.5 };
const GORE = { spray: 5.4, pool: 3.3, limb: 2.5, head: 2.1, pop: 4.5, burst: 2.5, blast: 1.4, flood: 2.4 };
const DARK = { cut: 3.2, split: 2.3, fall: 2.7, sag: 4, burn: 3, burnt: 2.2, lit: 2.7, out: 2.2, knock: 2.2, open: 2, drop: 3, land: 2.2, burst: 3.2, swing: 2 };
const STORY = { 'lanterns-out': 1.9, scream: 2.8, wave: 2.6, trap: 0.6, flight: 2, webs: 2, dawn: 2.4, cage: 2, stones: 1 };
const TRIM = {
  step: 1.4, hop: 2.8, glide: 1.8, blow: 1.5, splash: 1.6, lantern: 2.2, 'lantern:lit': 2.2, robin: 1.6, checkpoint: 1.5, slow: 3, quiver: 2.2, carry: 2.5, interact: 5, bug: 2, bluebottle: 2.5,
  arrow: (e) => (e.phase === 'hit' ? (e.surface === 'foe' ? (e.foe === 'beetle' ? 8 : 6) : e.surface === 'stone' ? 6 : 5) : 3.6),
  hurt: 2.2,
  foe: (e) => (e.phase === 'enter' ? 2.6 : (e.family === 'spider' ? SPIDER_PH : e.family === 'beetle' || e.kind === 'beetle' ? BEETLE_PH : ORC_PH)[e.phase] ?? 2),
  boss: (e) => (e.id === 'mother' ? MOTHER : SKARN)[e.what] ?? 1,
  gore: (e) => GORE[e.type] ?? 2,
  dark: (e) => (/^sac/.test(String(e.id)) ? 3.5 : e.id === 'gate' && e.what === 'burn' ? 2.4 : e.id === 'stones' || e.id === 'totems' ? 1 : DARK[e.what] ?? 2),
  beacon: (e) => (e.on ? 1.9 : 2.3),
  story: (e) => STORY[e.what] ?? 1,
};

export function makeFx(S0, { beds = {}, ctx, hero = () => null, music = { duck() {} } }) {
  let lv = 1;
  const S = withTrim(S0, () => lv);
  const v = (d = 0.1) => 1 + (S.rnd() * 2 - 1) * d;
  const at = (e, scale, far) => ({ k: S.near(e, scale, far), pan: S.panOf(e) });
  const last = new Map();
  /** at most one of `key` every `gap` seconds */
  const every = (key, gap) => {
    const t = S.ac.currentTime, l = last.get(key) ?? -1e9;
    if (t - l < gap) return false;
    last.set(key, t);
    return true;
  };
  const tick = (o) => S.burst({ f: 2400, q: 4, dur: 0.025, gain: 0.05, wet: 0.05, ...o });
  const fight = makeFight(S, { every, v, at });
  const MOMENT = makeMoments(S, { music, every, v, fight });

  // ---- footsteps: soft boots, by what is under them ----
  function patter(surface, g, pan, run) {
    const o = { pan, wet: 0.06 };
    switch (surface) {
      case 'soil':
        S.burst({ ...o, type: 'lowpass', f: 520 * v(), q: 0.8, dur: 0.06, gain: 0.26 * g, pink: true });
        S.burst({ ...o, at: 0.012, f: 1700 * v(), q: 2.5, dur: 0.02, gain: 0.1 * g });
        break;
      case 'sand':
        for (let i = 0; i < 3; i++) S.burst({ ...o, at: i * 0.011 * v(0.3), f: 2900 * v(0.2), q: 3, dur: 0.02, gain: 0.12 * g });
        break;
      case 'wood':
        S.tone({ ...o, f: 190 * v(0.08), f1: 140, dur: 0.07, gain: 0.1 * g, wave: 'triangle' });
        S.burst({ ...o, f: 1200 * v(), q: 3, dur: 0.02, gain: 0.11 * g });
        break;
      case 'fungus':
        S.tone({ ...o, f: 170 * v(0.1), f1: 120, dur: 0.07, gain: 0.1 * g });
        S.burst({ ...o, type: 'lowpass', f: 800, q: 0.7, dur: 0.03, gain: 0.09 * g });
        break;
      case 'stone':
        S.burst({ ...o, f: 2200 * v(), q: 4, dur: 0.018, gain: 0.2 * g });
        S.tone({ ...o, f: 240 * v(), f1: 180, dur: 0.03, gain: 0.03 * g });
        break;
      case 'leaf':
        // dead leaves: dry, two crackles
        S.burst({ ...o, f: 3300 * v(0.15), q: 1.5, dur: 0.03, gain: 0.17 * g });
        S.burst({ ...o, at: 0.014, f: 2700 * v(0.15), q: 1.5, dur: 0.03, gain: 0.13 * g });
        S.burst({ ...o, f: 800, q: 1, dur: 0.04, gain: 0.1 * g });
        break;
      case 'water':
        S.burst({ ...o, f: 800 * v(), f1: 2000, q: 0.8, dur: 0.13, gain: 0.28 * g, attack: 0.01 });
        S.burst({ ...o, f: 320 * v(), q: 1.2, dur: 0.08, gain: 0.22 * g });
        break;
      default: // moss: a soft muffled pat, now and then a twig
        S.burst({ ...o, type: 'lowpass', f: 560 * v(0.15), q: 0.7, dur: 0.05, gain: 0.33 * g * (run ? 1.1 : 1), pink: true });
        if (S.rnd() < 0.12) S.burst({ ...o, f: 1700 * v(), q: 3, dur: 0.02, gain: 0.09 * g });
    }
  }
  function splash(size, g, pan) {
    S.burst({ pan, wet: 0.2, f: 600 * v(), f1: 2200, q: 0.7, dur: 0.25 + 0.2 * size, gain: (0.05 + 0.04 * size) * g, attack: 0.01 });
    S.tone({ pan, wet: 0.15, f: 180 * v(), f1: 75, dur: 0.15, gain: 0.045 * size * g });
    const n = 2 + Math.round(3 * size);
    for (let i = 0; i < n; i++) {
      const f = 420 + S.rnd() * 700;
      S.path({ pan: pan + (S.rnd() - 0.5) * 0.4, wet: 0.25, at: 0.08 + S.rnd() * 0.35, gain: 0.012 * g, pts: [[0, f * 0.8], [0.025, f * 1.2]], env: [[0, 0], [0.004, 1], [0.04, 0]] });
    }
  }

  // ---- the talk card: soft, short murmurs in each speaker's voice (low: nobody here speaks up) ----
  const VOICE = {
    sorrel: { f: 392, wave: 'triangle', step: 0.085 },
    alder: { f: 196, wave: 'triangle', step: 0.11, fall: 0.92 },
    wick: { f: 294, wave: 'triangle', step: 0.09 },
    bramble: { f: 247, wave: 'triangle', step: 0.1 },
    pip: { f: 587, wave: 'sine', step: 0.07 },
    toad: { f: 98, wave: 'square', step: 0.15, lp: 520, fall: 0.9 },
    warden: { f: 165, wave: 'triangle', step: 0.13, lp: 900, fall: 0.9 },
    skarn: { f: 82, wave: 'sawtooth', step: 0.13, lp: 600, fall: 0.85 },
    tale: { f: 220, wave: 'sine', step: 0.12, fall: 0.94 },
    snail: { f: 262, wave: 'sine', step: 0.17, fall: 0.9 },
  };
  const STEPS = [1, 16 / 15, 6 / 5, 4 / 3, 3 / 2];
  function blips(who, n) {
    const vo = VOICE[who] || { f: 294, wave: 'triangle', step: 0.09 };
    for (let i = 0; i < n; i++) {
      const r = i === n - 1 ? (vo.fall ?? 0.94) : STEPS[Math.floor(S.rnd() * STEPS.length)];
      S.tone({ bus: 'chime', at: i * vo.step * v(0.15), f: vo.f * r, dur: 0.06, gain: 0.024 * (i ? 0.85 : 1), attack: 0.008, wave: vo.wave, lp: vo.lp ?? 1500, wet: 0.1 });
    }
  }

  /** a lantern catching: a small breath of flame and a glint */
  function lanternLit(e, g = 1) {
    const { k, pan } = at(e, 10, 45);
    if (k < 0.04 || !every('lantern', 0.12)) return;
    S.burst({ pan, wet: 0.2, type: 'lowpass', f: 420, f1: 1200, q: 0.8, dur: 0.45, attack: 0.06, gain: 0.035 * k * g });
    S.box(PENTA_HZ[3 + Math.floor(S.rnd() * 3)] / 2, 0.01 * k * g, 0.05, { pan, wet: 0.5 });
  }
  /** someone crying out, a long way off in the wood */
  function scream(e) {
    const pan = S.panOf(e, 30) * 0.7;
    const o = { bus: 'chime', pan, wet: 0.9, dry: 0.45 };
    S.path({ ...o, gain: 0.05, wave: 'sawtooth', lp: 1500, lpType: 'bandpass', lpQ: 1.4, am: [9, 0.25], pts: [[0, 520], [0.18, 880], [0.8, 830], [1.5, 500]], env: [[0, 0], [0.06, 1], [0.9, 0.8], [1.55, 0]] });
    S.path({ ...o, gain: 0.025, wave: 'triangle', lp: 2600, pts: [[0, 1040], [0.18, 1760], [0.8, 1660], [1.5, 1000]], env: [[0, 0], [0.06, 1], [0.7, 0.6], [1.4, 0]] });
    S.burst({ ...o, f: 1700, q: 0.9, dur: 1.4, attack: 0.05, gain: 0.02 });
    // and everything with wings leaves
    calls.bigWings(S, { n: 5, gap: 0.22, fade: true, gain: 0.5, at: 1.5, pan: -pan });
    calls.caw(S, { far: true, n: 3, at: 1.8, pan: -pan, gain: 1.4 });
  }

  const FX = {
    ...fight.FX,
    step(e) {
      if (!e.kind) return;
      const h = hero();
      const played = !!h && e.kind === h.kind;
      const { k, pan } = at(e, 9, 40);
      const g = (played ? 1 : 0.6 * k) * (e.run ? 1.1 : 1);
      if (g < 0.03 || !every(`step:${e.kind}`, 0.035)) return;
      patter(e.surface || 'moss', g, played ? 0 : pan, e.run);
    },
    land(e) {
      const { k, pan } = at(e, 9, 40);
      S.tone({ pan, wet: 0.08, f: 120, f1: 62, dur: 0.13, gain: 0.08 * k });
      patter(e.surface || 'moss', k * 1.2, pan);
    },
    hop(e) {
      // a jump or a vault: cloth, and the breath that goes with it
      const { k, pan } = at(e, 9, 40);
      S.burst({ pan, f: 1000, f1: 1700, q: 0.8, dur: e.vault ? 0.16 : 0.1, attack: 0.02, gain: 0.06 * k });
      if (e.vault) S.burst({ pan, type: 'lowpass', f: 600, q: 0.8, dur: 0.12, gain: 0.05 * k, at: 0.08 });
    },
    glide(e) {
      if (!e.on) return;
      const { k, pan } = at(e, 9, 40);
      S.burst({ pan, wet: 0.15, type: 'lowpass', f: 800, q: 0.7, dur: 0.3, attack: 0.02, gain: 0.07 * k, pink: true });
    },
    blow(e) {
      const { k, pan } = at(e, 9, 40);
      S.burst({ pan, f: 1300, q: 0.7, dur: 0.35, attack: 0.06, gain: 0.024 * k });
    },
    call(e) {
      // her call: two low notes whistled through her hands, the first two of the wood's own
      const { k, pan } = at(e, 12, 60);
      [[MOTIF[0], 0, 0.3], [MOTIF[1], 0.34, 0.5]].forEach(([m, t, d]) => S.path({ pan, wet: 0.5, at: t, gain: 0.03 * Math.max(0.4, k), lp: 2400, pts: [[0, hz(m + 12) * 0.97], [0.05, hz(m + 12)], [d, hz(m + 12) * 0.985]], env: [[0, 0], [0.04, 1], [d * 0.7, 0.8], [d, 0]] }));
      S.burst({ pan, f: 1500, q: 1.5, dur: 0.8, attack: 0.05, gain: 0.006 * k });
    },
    mode() {
      S.tone({ bus: 'chime', f: 293.66, dur: 0.12, gain: 0.02, wave: 'triangle', wet: 0.2 });
      S.tone({ bus: 'chime', at: 0.06, f: 440, dur: 0.14, gain: 0.014, wave: 'triangle', wet: 0.25 });
    },
    interact(e) {
      if (e.self || (typeof e.id === 'string' && e.id.startsWith('npc:'))) return;
      tick({ bus: 'chime', f: 1500, gain: 0.04 });
    },
    splash(e) {
      const { k, pan } = at(e, 10, 45);
      const size = Math.min(1.5, e.size ?? e.k ?? 0.6);
      if (k < 0.03 || size < 0.05 || !every('splash', 0.08)) return;
      if (e.water === false) return void S.burst({ pan, type: 'lowpass', f: 1200, q: 0.7, dur: 0.08, gain: 0.035 * size * k });
      splash(size * 0.7, k, pan);
    },
    flora(e) {
      const { k, pan } = at(e, 10, 45);
      if (e.what === 'blow') {
        S.burst({ pan, wet: 0.25, f: 1400, q: 0.6, dur: 0.9, attack: 0.12, gain: 0.04 * k });
        return void S.burst({ pan, wet: 0.2, type: 'lowpass', f: 480, q: 0.7, dur: 0.5, attack: 0.05, gain: 0.03 * k });
      }
      if (e.what !== 'berry') return;
      if (e.state === 'falling') S.burst({ pan, f: 2200, q: 3, dur: 0.03, gain: 0.03 * k });
      else if (e.state === 'bounce' || e.state === 'ground') {
        S.tone({ pan, f: e.state === 'bounce' ? 140 : 120, f1: 95, dur: 0.09, gain: (e.state === 'bounce' ? 0.05 : 0.035) * k });
        S.burst({ pan, f: 700, q: 1, dur: 0.06, gain: 0.02 * k });
      }
    },
    props(e) {
      const { k, pan } = at(e.actor?.pos || e, 9, 40);
      if (typeof e.id === 'string' && e.id.startsWith('bench')) calls.creak(S, { kind: 'wood', bus: 'fx', pan, gain: 0.8 * k, pitch: 1.6 });
      else if (e.id === 'web' && e.what === 'tear') fight.twang({ pan, f: 760, gain: 0.7 * k, dur: 0.3, wet: 0.3 });
    },
    bug(e) {
      const { k, pan } = at(e, 6, 28);
      if (k < 0.05 || !every(`bug:${e.kind}`, e.kind === 'strider' ? 0.3 : 0.1)) return;
      const w = e.kind, what = e.what;
      if (w === 'beetle' && what === 'takeoff') calls.whirr(S, { gain: k, pan, size: 1 });
      else if (w === 'beetle' && what === 'land') {
        S.burst({ pan, f: 2200, q: 3, dur: 0.02, gain: 0.12 * k });
        S.tone({ pan, f: 600, dur: 0.02, gain: 0.04 * k });
      } else if (w === 'ladybird') calls.whirr(S, { gain: k * 0.8, pan, size: 0.55 });
      else if (w === 'moth') S.burst({ pan, f: 3200, q: 5, dur: 0.012, gain: 0.12 * k });
      else if (w === 'dragonfly') calls.dart(S, { gain: k, pan });
      else if (w === 'strider') S.path({ pan, gain: 0.03 * k, pts: [[0, 1800], [0.02, 2600]], env: [[0, 0], [0.003, 1], [0.03, 0]] });
      else if (w === 'worm') S.burst({ pan, f: 500, f1: 300, q: 1.5, dur: 0.15, attack: 0.02, gain: 0.1 * k });
    },
    bluebottle(e) {
      const { k, pan } = at(e, 10, 45);
      if (e.what === 'crash') {
        beds.angryFly?.();
        S.burst({ pan, type: 'lowpass', f: 900, q: 0.7, dur: 0.12, gain: 0.11 * k });
      } else if (e.what === 'caught') S.path({ pan, gain: 0.028 * k, wave: 'sawtooth', lp: 600, am: [16, 0.6], pts: [[0, 230], [0.5, 210]], env: [[0, 0], [0.04, 1], [0.4, 0.7], [0.5, 0]] });
      else if (e.what === 'released') S.path({ pan, gain: 0.04 * k, wave: 'sawtooth', lp: 1500, am: [16, 0.5], pts: [[0, 290], [1.2, 200]], env: [[0, 0], [0.05, 1], [0.6, 0.6], [1.2, 0]] });
    },
    'talk:open'(e) {
      blips(e.who, 4);
    },
    'talk:next'(e) {
      blips(e.who, 3);
    },
    // the bird over the wood is a carrion crow now (the world still calls its events 'robin')
    robin(e) {
      const far = { k: Math.max(0.45, S.near(e, 25, 140)), pan: S.panOf(e, 30) };
      if (e.what === 'call') return void (every('crow:call', 1.5) && calls.caw(S, { gain: far.k, pan: far.pan, n: 1 + Math.floor(S.rnd() * 2) }));
      if (e.what === 'song') return void (every('crow:song', 4) && calls.caw(S, { gain: far.k * 1.1, pan: far.pan, n: 3 }));
      if (e.what === 'shadow') {
        if (!every('crow:shadow', 6)) return;
        beds.hush?.(3.2, 0.4);
        return void calls.bigWings(S, { n: 3, gap: 0.5, gain: 0.5, pan: far.pan });
      }
      const { k, pan } = at(e, 14, 70);
      if (e.what === 'landed') {
        calls.bigWings(S, { n: 2, gain: 0.7 * Math.max(0.3, k), pan });
        fight.thud({ pan, size: 0.9, gain: 0.5 * k, at: 0.8 });
      } else if (e.what === 'worm') {
        // it feeds
        S.burst({ pan, type: 'lowpass', f: 1500, f1: 600, q: 1.4, dur: 0.14, gain: 0.07 * k, pink: true, am: [41, 0.8] });
        calls.splat(S, { pan, size: 0.3, gain: 0.6 * k, at: 0.1, drops: 1 });
      } else if (e.what === 'take' && every('crow:take', 2)) calls.bigWings(S, { n: 2, gain: Math.max(0.4, k), pan });
      else if (e.what === 'gone') calls.bigWings(S, { n: 5, gap: 0.45, fade: true, gain: Math.max(0.3, k), pan });
    },
    croak(e) {
      if (e.who !== 'toad' && e.source !== 'npcs') return;
      const { k, pan } = at(e, 14, 70);
      if (k > 0.03) calls.toadCroak(S, { gain: k, pan });
    },
    toad(e) {
      const { k, pan } = at(e, 14, 70);
      if (k < 0.03) return;
      if (e.what === 'snap') {
        S.path({ pan, gain: 0.03 * k, wave: 'triangle', pts: [[0, 300], [0.08, 800]], env: [[0, 0], [0.006, 1], [0.08, 0]] });
        S.tone({ pan, at: 0.08, f: 180, f1: 110, dur: 0.09, gain: 0.05 * k });
      } else if (e.what === 'splash') splash(1.2, k, pan);
    },
    snail(e) {
      const { k, pan } = at(e, 9, 40);
      if (e.what === 'munch' && every('munch', 0.8)) {
        for (let i = 0; i < 3; i++) S.burst({ pan, at: i * 0.16 * v(0.2), f: 900 * v(), q: 2, dur: 0.06, gain: 0.06 * k });
        S.burst({ pan, at: 0.05, type: 'lowpass', f: 500, q: 0.7, dur: 0.3, gain: 0.04 * k });
      } else if (e.what === 'top' && every('snail:top', 3)) S.burst({ pan, f: 700, f1: 350, q: 0.8, dur: 1.2, attack: 0.25, gain: 0.025 * Math.max(0.4, k) });
    },
    weaver(e) {
      const { k, pan } = at(e, 7, 30);
      if (k < 0.05) return;
      if (e.what === 'weave' || e.what === 'hop') calls.skitter(S, { pan, gain: 0.7 * k, n: e.what === 'hop' ? 3 : 8, gap: e.what === 'hop' ? 0.03 : 0.14 });
    },
    'weaver:hop'(e) {
      FX.weaver({ ...e, what: 'hop' });
    },
    'weaver:land'() {},
    ants(e) {
      const { k, pan } = at(e, 8, 35);
      if (e.what === 'arrived' && k > 0.05) calls.skitter(S, { pan, gain: 0.6 * k, n: 6, gap: 0.08, f: 3400 });
    },
    lantern(e) {
      if (e.on === true || e.on === 'on') lanternLit(e);
      else if (e.on === false && every('lantern:out', 0.15)) {
        const { k, pan } = at(e, 10, 45);
        if (k > 0.04) S.burst({ pan, f: 3000, f1: 900, q: 0.9, dur: 0.25, gain: 0.02 * k });
      }
    },
    'lantern:lit'(e) {
      lanternLit(e);
    },
    gust() {
      S.burst({ bus: 'amb', pink: true, f: 380, f1: 1100, q: 0.6, dur: 2.6, attack: 0.9, gain: 0.07, wet: 0 });
      S.burst({ bus: 'amb', f: 2600, q: 0.7, dur: 1.8, attack: 0.6, gain: 0.02, wet: 0 });
      if (S.rnd() < 0.5) calls.creak(S, { kind: 'wood', at: 0.8, gain: 1.3, pan: S.rnd() - 0.5 });
    },
    seeds(e) {
      const n = Math.max(1, Math.min(5, e?.n ?? e?.count ?? 1));
      if (every('count', 2)) fight.count(n);
    },
    egg() {
      MOMENT.found();
    },
    'egg-moment'(e) {
      const f = MOMENT[e.id];
      if (f) f(e);
      else if (!e.what) MOMENT.found();
    },
    quest() {
      if (!every('quest', 1)) return;
      S.pluck(hz(50), 0.03, 0, { bus: 'chime', dur: 1.1, wet: 0.4 });
      S.pluck(hz(57), 0.025, 0.14, { bus: 'chime', dur: 1.1, wet: 0.4 });
    },
    story(e) {
      // story.js's 'story' { what } events: its beats and its cutscenes' (docs/tinywood/story.md). The music's part
      // in them (the opening, the bosses' doors, the dawn) is sound-music.js's
      switch (e?.what) {
        case 'dark':
          // the opening: the light goes out of the wood
          if (!every('story:dark', 5)) return;
          S.tone({ bus: 'chime', f: 110, f1: 55, dur: 4.5, attack: 0.6, hold: 1.2, gain: 0.05, wet: 0.5 });
          return void S.burst({ bus: 'chime', type: 'lowpass', f: 900, f1: 200, q: 0.7, dur: 4, attack: 0.8, gain: 0.05, pink: true, wet: 0.4 });
        case 'lanterns-out': {
          // the hamlet's lanterns go out one after another
          const secs = Math.max(1, e.secs ?? 4.5);
          for (let i = 0; i < 9; i++) S.burst({ bus: 'chime', pan: S.rnd() * 1.4 - 0.7, at: (i / 9) * secs * v(0.15), f: 3000, f1: 900, q: 0.9, dur: 0.3, gain: 0.02 + 0.002 * i, wet: 0.4 });
          return;
        }
        case 'scream':
          return void (every('scream', 5) && scream(e));
        case 'wake':
          return void (every('story:wake', 5) && calls.breath(S, { bus: 'chime', shape: 'wake', gain: 1.2 }));
        case 'wave':
          if (e.n !== undefined) {
            // the swarm's next wave: a drum out in the dark, legs on bark
            if (!every('story:wave', 2)) return;
            calls.farDrum(S, { n: 2, gain: 1.6, pan: S.rnd() - 0.5 });
            return void calls.skitter(S, { bus: 'amb', n: 16, gap: 0.06, gain: 0.8, wet: 0.5, sweep: 1.2 });
          }
          // the finale: the wave of light running out from the great lantern
          if (!every('finale:wave', 5)) return;
          return void S.burst({ bus: 'chime', f: 500, f1: 2600, q: 0.6, dur: 3.6, attack: 1.4, gain: 0.035, wet: 0.5 });
        case 'swarm-done':
          return void [[50, 0], [57, 0.25]].forEach(([m, t]) => S.pluck(hz(m), 0.035, t, { bus: 'chime', dur: 1.8, wet: 0.5 }));
        case 'beacon':
          return void (every('count', 2) && fight.count(Math.max(1, Math.min(5, e.n ?? 1))));
        case 'snuffed':
          return void (every('snuffed', 1) && fight.snuff({ bus: 'chime', gain: 1.4 }));
        case 'refill':
          return void FX.quiver({ n: 99, refill: true });
        case 'warden':
          // a warden found (alive, or what is left): one low bell
          return void (every('warden', 2) && fight.bell(hz(e.alive ? 57 : 50), 0.02, 3.5, 0, { wet: 0.7 }));
        case 'husk':
          return void fight.bones({ bus: 'chime', n: 5, gain: 0.9 });
        case 'asked':
          return;
        case 'eye':
          return void calls.splat(S, { bus: 'chime', size: 0.5, drops: 2 });
        case 'paid':
          return void S.tone({ bus: 'chime', f: 170, f1: 80, dur: 0.16, gain: 0.06 });
        case 'stones':
          return void FX.dark({ id: 'stones', what: 'rise', x: e.x, z: e.z });
        case 'drowned':
          // the thing in the mere goes under
          for (let i = 0; i < 6; i++) S.path({ bus: 'chime', wet: 0.4, at: i * 0.18 * v(0.3), gain: 0.02, pts: [[0, 280 + S.rnd() * 260], [0.06, 640]], env: [[0, 0], [0.006, 1], [0.08, 0]] });
          return void S.tone({ bus: 'chime', f: 82, f1: 48, dur: 2.2, attack: 0.3, gain: 0.04, wet: 0.5 });
        case 'cage':
          return void FX.dark({ id: 'cage', what: 'open', x: e.x, z: e.z });
        case 'door':
          // a boss's door: the way in shuts behind her
          if (!every('door', 3)) return;
          fight.thud({ bus: 'chime', size: 2.6, wet: 0.4 });
          return void S.tone({ bus: 'chime', f: 46, f1: 32, dur: 2.4, attack: 0.05, hold: 0.6, gain: 0.08, wet: 0.4 });
        case 'trap':
          // the snare: the line goes, the weight comes down (or misses)
          fight.twang({ bus: 'chime', f: 260, gain: 1, dur: 0.4 });
          return void (e.hit ? fight.thud({ bus: 'chime', size: 1.8, at: 0.25 }) : calls.whoosh(S, { bus: 'chime', f: 700, dur: 0.4, at: 0.1 }));
        case 'banner':
          for (let i = 0; i < 3; i++) S.burst({ bus: 'chime', at: i * 0.2, type: 'lowpass', f: 900, f1: 400, q: 0.8, dur: 0.2, attack: 0.03, gain: 0.05 });
          return void fight.thud({ bus: 'chime', size: 1, at: 0.7 });
        case 'jaw':
          // his jaw, taken
          fight.bones({ bus: 'chime', n: 3, gain: 1.2 });
          return void fight.bell(hz(43), 0.03, 4, 0.2, { wet: 0.6 });
        case 'flight': {
          // the last arrow's flight to the great lantern: one long thin whistle
          if (!every('flight', 5)) return;
          const d = Math.max(1.5, Math.min(8, e.secs ?? 4.4));
          S.burst({ bus: 'chime', wet: 0.3, f: 3400, f1: 2500, q: 2.4, dur: d, attack: 0.25, hold: d * 0.7, gain: 0.03, am: [6, 0.3] });
          return void S.burst({ bus: 'chime', wet: 0.2, f: 900, f1: 1500, q: 0.8, dur: d, attack: 0.2, hold: d * 0.7, gain: 0.03, am: [29, 0.6] });
        }
        case 'webs':
          // every web in the wood burning at once
          if (!every('finale:webs', 5)) return;
          fight.ignite({ bus: 'chime', size: 3, gain: 0.9 });
          S.burst({ bus: 'chime', type: 'lowpass', f: 500, f1: 2000, q: 0.7, dur: 3.6, attack: 1, gain: 0.07, pink: true, am: [17, 0.5], wet: 0.4 });
          for (let i = 0; i < 12; i++) fight.twang({ bus: 'chime', pan: S.rnd() * 1.6 - 0.8, at: 0.3 + S.rnd() * 2.8, f: 500 + S.rnd() * 900, gain: 0.3, dur: 0.25, wet: 0.4 });
          return;
        case 'dawn':
          // the first bird of the day
          return void (every('finale:dawn', 5) && calls.birdsong(S, { kind: 'blackbird', at: 2.5, gain: 0.8 }));
        case 'card':
          if (!every('card', 3)) return;
          return void [62, 66, 69, 74].forEach((m, j) => S.pluck(hz(m), 0.03, j * 0.16, { bus: 'chime', dur: 1.8, wet: 0.5 }));
      }
    },
  };
  // every handler plays at its level from the table
  for (const [type, fn] of Object.entries(FX)) {
    FX[type] = (e) => {
      const was = lv, tr = TRIM[type];
      lv = typeof tr === 'function' ? tr(e || {}) : tr ?? 1;
      try {
        return fn(e);
      } finally {
        lv = was;
      }
    };
  }
  return { FX, MOMENT, fight, blips, lanternLit, TRIM };
}
