// Tiny Wood's fight sounds (sound-fx.js folds these into its table; docs/tinywood/sound.md lists every event): the
// bow (the draw's creak, the loose, the arrow's flight, what it hits), Sorrel hurt, dying and waking, the brood (the
// skitter, the hiss, a drop on silk, a burst), the Ashmaw (grunts, blades, the horn, their deaths), the foes' ways
// in, the two bosses' stings and roars, the gore (wet and heavy), cocoons cut open, webs and egg sacs burning,
// beacons and fires lighting. All of it made on the spot from the synth's noise and tones (sound-synth.js) and the
// voices in sound-calls.js; quieter with distance from her, placed left or right on screen.
//
// The big moments (a boss's roar, the horn, a beacon's bell, her death) play on the 'chime' bus, which nothing ducks.
import * as calls from './sound-calls.js';
import { PENTA_HZ, MOTIF, hz } from './sound-notes.js';

const SPIDER = { hatchling: 0.45, hunter: 1, spinner: 1.25, mother: 3 };
const ORC = { sneak: 150, torch: 118, brute: 80, skarn: 66 };
const BELL = [0.5, 1, 1.19, 1.5, 2, 2.5, 3];
const SOFT = new Set(['moss', 'soil', 'leaf', 'sand', 'fungus']);
const THREAD = new Set(['web', 'anchor', 'thread', 'rope']);

export function makeFight(S, { every, v, at }) {
  const sizeOf = (kind) => SPIDER[kind] ?? 1;
  const pitchOf = (kind) => ORC[kind] ?? 110;
  const familyOf = (e) => e.family || (e.foe in SPIDER || e.kind in SPIDER ? 'spider' : e.foe in ORC || e.kind in ORC ? 'orc' : e.foe === 'beetle' || e.kind === 'beetle' ? 'beetle' : null);

  // ---- parts ----
  /** a fire catching: a whoomph and its first crackle, size 0.5 (a lantern) .. 3 (the great web) */
  function ignite(o = {}) {
    const sz = o.size ?? 1, g = 0.06 * (o.gain ?? 1) * Math.min(2.2, 0.6 + 0.45 * sz), t = o.at || 0;
    const opt = { bus: o.bus, pan: o.pan, wet: o.wet ?? 0.25 };
    S.burst({ ...opt, at: t, type: 'lowpass', f: 260, f1: 1500 + 300 * sz, q: 0.8, dur: 0.5 + 0.35 * sz, attack: 0.07 + 0.05 * sz, gain: g, pink: true });
    S.burst({ ...opt, at: t + 0.05, f: 900, f1: 2400, q: 0.7, dur: 0.4 + 0.3 * sz, attack: 0.1, gain: g * 0.35, am: [23, 0.7] });
    const n = Math.round(4 + 5 * sz);
    for (let i = 0; i < n; i++) S.burst({ ...opt, at: t + 0.15 + S.rnd() * (0.6 + 0.6 * sz), f: 1800 + S.rnd() * 2200, q: 4, dur: 0.012 + S.rnd() * 0.02, gain: g * (0.25 + 0.5 * S.rnd()) });
  }
  /** a fire going out: the hiss and the last puff */
  function snuff(o = {}) {
    const g = 0.05 * (o.gain ?? 1), opt = { bus: o.bus, pan: o.pan, wet: 0.2, at: o.at };
    S.burst({ ...opt, f: 3600, f1: 900, q: 0.8, dur: 0.7, attack: 0.02, gain: g });
    S.burst({ ...opt, type: 'lowpass', f: 500, f1: 180, q: 0.7, dur: 0.5, attack: 0.05, gain: g * 0.8, pink: true });
  }
  /** something heavy landing: size 0.4 (a hatchling's body) .. 3 (a beetle into a wall) */
  function thud(o = {}) {
    const sz = o.size ?? 1, g = 0.1 * (o.gain ?? 1) * Math.min(2.4, 0.5 + 0.5 * sz);
    const opt = { bus: o.bus, pan: o.pan, wet: o.wet ?? 0.15, at: o.at };
    S.tone({ ...opt, f: 120 / (0.6 + 0.4 * sz), f1: 42, dur: 0.14 + 0.12 * sz, gain: g });
    S.burst({ ...opt, type: 'lowpass', f: 700 / (0.7 + 0.3 * sz), f1: 160, q: 0.7, dur: 0.1 + 0.1 * sz, gain: g * 0.7, pink: true });
  }
  /** iron struck: a blade on a blade, an arrow off a helm (f the pitch, dur the ring) */
  function clang(o = {}) {
    const g = 0.035 * (o.gain ?? 1), f = (o.f ?? 1150) * v(0.06);
    S.ring(f, g, o.dur ?? 0.7, o.at || 0, [1, 1.51, 2.32, 3.46, 4.9], { bus: o.bus, pan: o.pan, wet: 0.35 });
    S.burst({ bus: o.bus, pan: o.pan, at: o.at, f: 3400, q: 2.5, dur: 0.03, gain: g * 2.2, wet: 0.2 });
  }
  /** a taut line letting go: the twang of a bowstring (f 190) or a strand of web (f 700) */
  function twang(o = {}) {
    const f = (o.f ?? 190) * v(0.05), g = 0.06 * (o.gain ?? 1);
    S.path({ bus: o.bus, pan: o.pan, at: o.at, wet: o.wet ?? 0.12, gain: g, wave: 'triangle', lp: f * 7, pts: [[0, f * 1.12], [0.03, f], [o.dur ?? 0.3, f * 0.97]], env: [[0, 0], [0.003, 1], [0.05, 0.4], [o.dur ?? 0.3, 0]] });
  }
  /** the war horn: a low note and the fifth above it, rough at the edges (about 2.8 s; o.far for one over the trees) */
  function horn(o = {}) {
    const g = 0.085 * (o.gain ?? 1), t = o.at || 0, k = o.pitch ?? 1, far = !!o.far;
    const opt = { bus: o.bus || 'chime', pan: o.pan, wet: far ? 0.9 : 0.55, dry: far ? 0.4 : 1 };
    const lo = 98 * k, hi = 146.83 * k;
    const pts = [[0, lo * 0.94], [0.18, lo], [1.0, lo], [1.12, hi], [2.5, hi], [2.8, hi * 0.96]];
    const env = [[0, 0], [0.22, 0.8], [0.95, 0.7], [1.2, 1], [2.3, 0.9], [2.8, 0]];
    S.path({ ...opt, at: t, gain: g, wave: 'sawtooth', lp: far ? 520 : 780, lpQ: 1.2, am: [29, 0.22], pts, env });
    S.path({ ...opt, at: t, gain: g * 0.45, wave: 'sawtooth', lp: far ? 700 : 1300, lpQ: 0.9, pts: pts.map(([a, f]) => [a, f * 2.003]), env });
    S.path({ ...opt, at: t, gain: g * 0.5, wave: 'square', lp: 420, pts: pts.map(([a, f]) => [a, f * 0.5]), env });
    if (!far) S.burst({ ...opt, at: t, f: 700, q: 0.8, dur: 2.7, attack: 0.3, gain: g * 0.16 });
  }
  /** Old Mother Silk's voice: a shriek with a great low body under it and the hiss of her breath */
  function motherRoar(o = {}) {
    const d = o.dur ?? 1.6, g = o.gain ?? 1, opt = { bus: 'chime', pan: o.pan, at: o.at };
    calls.shriek(S, { ...opt, size: 3, dur: d, gain: 1.5 * g, fall: 0.6, wet: 0.45 });
    calls.shriek(S, { ...opt, size: 1.6, dur: d * 0.85, gain: 0.8 * g, fall: 0.5, wet: 0.45 });
    calls.hiss(S, { ...opt, size: 3, dur: d * 1.2, gain: 1.4 * g, wet: 0.4 });
    S.tone({ ...opt, f: 58, f1: 36, dur: d, gain: 0.11 * g, attack: 0.08, hold: d * 0.4, wet: 0.3 });
  }
  /** Skarn's (or a brute's) roar */
  function orcRoar(o = {}) {
    const g = o.gain ?? 1, opt = { bus: o.bus || 'chime', pan: o.pan, at: o.at };
    calls.grunt(S, { ...opt, f: o.f ?? 66, shape: 'roar', dur: o.dur ?? 1.5, gain: 1.9 * g, wet: 0.4 });
    S.tone({ ...opt, f: 52, f1: 40, dur: o.dur ?? 1.5, gain: 0.07 * g, attack: 0.15, hold: 0.6, wet: 0.3 });
  }
  /** a beetle's wing cases and feet: a dry rattle, o.dur seconds */
  function rattle(o = {}) {
    const d = o.dur ?? 0.6, g = 0.05 * (o.gain ?? 1), n = Math.round(d * 26);
    for (let i = 0; i < n; i++) S.burst({ bus: o.bus, pan: o.pan, wet: 0.1, at: (o.at || 0) + (i / n) * d * v(0.2), f: (o.f ?? 1300) * v(0.3), q: 4, dur: 0.018, gain: g * v(0.4) });
  }
  /** dry bones: a few hollow knocks */
  function bones(o = {}) {
    const g = 0.04 * (o.gain ?? 1);
    for (let i = 0; i < (o.n ?? 5); i++) S.tone({ bus: o.bus, pan: o.pan, wet: 0.2, at: (o.at || 0) + i * 0.07 * v(0.5), f: (520 + S.rnd() * 700), f1: 400, dur: 0.05, gain: g * v(0.4), wave: 'triangle' });
  }
  /** a silver bell (the beacons'): f the note, with the bell's own partials */
  function bell(f, g, dur, t = 0, o = {}) {
    S.ring(f, g, dur, t, BELL, { bus: 'chime', wet: 0.5, ...o });
  }

  // ---- the bow ----
  let quiverN = null;
  function arrowHit(e) {
    const { k, pan } = at(e, 14, 60);
    if (k < 0.02) return;
    const pw = 0.6 + 0.4 * Math.min(1, e.power ?? 1);
    const o = { pan, gain: k * pw };
    const fam = e.surface === 'foe' ? familyOf(e) : null;
    if (e.lit) S.burst({ pan, wet: 0.2, f: 1400, f1: 500, q: 0.8, dur: 0.3, attack: 0.01, gain: 0.03 * k, am: [26, 0.6] });
    if (fam === 'beetle') {
      // it glances off the shell: a clack, a ring, the shaft tumbling away
      S.burst({ pan, f: 2900, q: 3, dur: 0.025, gain: 0.16 * k * pw });
      S.tone({ pan, wet: 0.2, f: 860 * v(0.08), f1: 780, dur: 0.16, gain: 0.05 * k * pw, wave: 'triangle' });
      S.path({ pan, wet: 0.3, at: 0.03, gain: 0.012 * k, pts: [[0, 2200], [0.25, 3400]], env: [[0, 0], [0.01, 1], [0.25, 0]] });
      return;
    }
    if (fam === 'spider') {
      // chitin: a crack, a hollow knock, what is inside it
      const sz = sizeOf(e.foe);
      S.burst({ pan, f: 2500 / (0.8 + 0.2 * sz), q: 3, dur: 0.03, gain: 0.17 * k * pw });
      S.tone({ pan, wet: 0.1, f: 430 / (0.7 + 0.3 * sz) * v(0.08), f1: 250 / (0.7 + 0.3 * sz), dur: 0.08, gain: 0.07 * k * pw, wave: 'triangle' });
      calls.splat(S, { ...o, size: e.weak ? 0.9 : 0.4, gain: k * pw * (e.weak ? 1 : 0.7), at: 0.015 });
      if (e.weak) S.burst({ pan, at: 0.01, f: 1500, q: 2, dur: 0.06, gain: 0.12 * k });
      return;
    }
    if (fam === 'orc' || e.surface === 'foe') {
      // flesh: the thump of it going in, wet
      S.tone({ pan, wet: 0.08, f: 170 * v(0.08), f1: 68, dur: 0.11, gain: 0.11 * k * pw });
      S.burst({ pan, type: 'lowpass', f: 1300, f1: 400, q: 0.9, dur: 0.07, gain: 0.12 * k * pw, pink: true });
      calls.splat(S, { ...o, size: e.weak ? 1 : 0.5, gain: k * pw * (e.weak ? 1.1 : 0.8), at: 0.01 });
      if (e.weak) S.burst({ pan, at: 0.005, f: 1900, q: 2.5, dur: 0.035, gain: 0.13 * k }); // bone
      return;
    }
    const tk = e.target;
    if (e.surface === 'target') {
      if (THREAD.has(tk)) {
        twang({ pan, f: tk === 'rope' ? 330 : 700 + S.rnd() * 300, gain: 0.8 * k, dur: 0.4, wet: 0.3 });
        return void S.burst({ pan, f: 3200, q: 4, dur: 0.02, gain: 0.07 * k });
      }
      if (tk === 'beacon' || tk === 'lantern' || tk === 'bell') {
        return void S.ring((tk === 'bell' ? 880 : 1568) * v(0.03), 0.022 * k, tk === 'bell' ? 1.6 : 0.6, 0, [1, 2.4, 3.9, 5.6], { pan, wet: 0.4 });
      }
      if (tk === 'sac') return void calls.splat(S, { ...o, size: 0.9, gain: k });
      if (tk === 'puffball') return void S.burst({ pan, type: 'lowpass', f: 700, f1: 250, q: 0.7, dur: 0.25, attack: 0.01, gain: 0.09 * k, pink: true });
      if (tk === 'target') {
        S.tone({ pan, wet: 0.1, f: 150, f1: 90, dur: 0.1, gain: 0.08 * k * pw });
        return void S.burst({ pan, f: 1900, q: 1.2, dur: 0.05, gain: 0.07 * k });
      }
    }
    const sf = e.surface === 'target' ? 'wood' : e.surface;
    if (sf === 'stone') {
      // it skips off: a clack and the shaft clattering down
      S.burst({ pan, f: 3300 * v(), q: 4, dur: 0.02, gain: 0.2 * k * pw });
      S.tone({ pan, f: 1700 * v(), dur: 0.025, gain: 0.025 * k });
      for (let i = 0; i < 3; i++) S.tone({ pan, at: 0.09 + i * 0.07 * v(0.3), f: 900 * v(0.2), f1: 700, dur: 0.03, gain: 0.02 * k / (1 + i), wave: 'triangle' });
    } else if (sf === 'water') {
      S.burst({ pan, wet: 0.2, f: 800, f1: 2200, q: 0.8, dur: 0.2, attack: 0.01, gain: 0.07 * k });
      S.path({ pan, wet: 0.25, at: 0.08, gain: 0.015 * k, pts: [[0, 600], [0.04, 1100]], env: [[0, 0], [0.005, 1], [0.05, 0]] });
    } else if (SOFT.has(sf)) {
      S.burst({ pan, type: 'lowpass', f: 900, f1: 300, q: 0.7, dur: 0.07, gain: 0.14 * k * pw, pink: true });
      S.tone({ pan, f: 130, f1: 80, dur: 0.06, gain: 0.04 * k });
    } else {
      // wood, bark: it sticks and sings a moment
      S.tone({ pan, wet: 0.12, f: 210 * v(0.08), f1: 150, dur: 0.09, gain: 0.1 * k * pw, wave: 'triangle' });
      S.burst({ pan, f: 1500 * v(), q: 2.5, dur: 0.03, gain: 0.15 * k * pw });
      S.tone({ pan, wet: 0.2, at: 0.02, f: 96 * v(0.1), dur: 0.4, gain: 0.03 * k * pw, vib: [38, 0.05], wave: 'triangle' });
    }
  }

  const FX = {
    arrow(e) {
      const ph = e.phase;
      if (ph === 'hit') return arrowHit(e);
      const { k, pan } = at(e, 12, 50);
      if (ph === 'draw') {
        // the bow bending: a dry creak that climbs, the string's hum under it
        S.path({ pan, wet: 0.08, gain: 0.032 * k, wave: 'sawtooth', lp: 900, lpType: 'bandpass', lpQ: 2.5, am: [21, 0.8], pts: [[0, 170], [0.45, 250], [0.7, 262]], env: [[0, 0], [0.08, 1], [0.5, 0.8], [0.72, 0]] });
        S.burst({ pan, f: 1900, q: 3, dur: 0.05, attack: 0.01, gain: 0.02 * k });
      } else if (ph === 'loose') {
        const pw = 0.55 + 0.45 * Math.min(1, e.power ?? 1);
        twang({ pan, f: 185, gain: 1.1 * k * pw, dur: 0.28 });
        S.burst({ pan, f: 2600, f1: 900, q: 1.2, dur: 0.09, gain: 0.11 * k * pw });
        // its flight: a thin whistle that falls away
        S.burst({ pan, wet: 0.25, at: 0.03, f: 3400, f1: 1700, q: 2.2, dur: 0.45, attack: 0.04, gain: 0.035 * k * pw });
        if (e.lit) S.burst({ pan, wet: 0.2, at: 0.02, f: 800, f1: 1600, q: 0.8, dur: 0.5, attack: 0.03, gain: 0.04 * k, am: [31, 0.7] });
      } else if (ph === 'pickup') {
        if (!every('arrow:pickup', 0.08)) return;
        S.burst({ pan, f: 2300 * v(), q: 3, dur: 0.02, gain: 0.07 * k });
        S.tone({ pan, at: 0.02, f: 620 * v(0.1), f1: 760, dur: 0.05, gain: 0.02 * k, wave: 'triangle' });
      } else if (ph === 'empty') {
        if (!every('arrow:empty', 0.3)) return;
        S.burst({ pan, f: 1300, q: 3, dur: 0.025, gain: 0.09 * k });
        S.tone({ pan, f: 150, f1: 110, dur: 0.06, gain: 0.03 * k });
      }
    },
    quiver(e) {
      const n = e.n ?? 0, was = quiverN;
      if (!e.refill) quiverN = n;
      if (!e.refill && (was === null || n <= was)) return;
      if (!every('quiver', 0.5)) return;
      // shafts going back in: a wooden rattle
      for (let i = 0; i < (e.refill ? 5 : Math.min(5, n - was + 1)); i++) S.tone({ at: i * 0.05 * v(0.3), f: 700 * v(0.25), f1: 560, dur: 0.04, gain: 0.02, wave: 'triangle', wet: 0.1 });
    },
    hurt(e) {
      const n = e.n ?? 0.5, hard = n >= 1;
      thud({ size: hard ? 1.1 : 0.7, gain: hard ? 1 : 0.8 });
      S.burst({ f: 1500, q: 1.2, dur: 0.05, gain: 0.08 });
      calls.breath(S, { shape: hard ? 'cry' : 'gasp', gain: 1.2, at: 0.03 });
      if ((e.hearts ?? 9) <= 1 && (e.hearts ?? 9) > 0) calls.heart(S, { at: 0.35, gain: 0.45, bus: 'chime' });
    },
    heal(e) {
      if (!every('heal', 1)) return;
      // a breath let out, two warm low notes
      S.burst({ bus: 'chime', f: 900, f1: 500, q: 0.8, dur: 0.6, attack: 0.2, gain: 0.02, wet: 0.3 });
      [[62, 0], [69, 0.16]].forEach(([m, t]) => S.pluck(hz(m), 0.04, t, { bus: 'chime', dur: 1.3, wet: 0.45 }));
    },
    death() {
      // she falls: the last breath, her body on the moss, the night closing over it
      calls.breath(S, { shape: 'fall', gain: 1.5, bus: 'chime' });
      thud({ size: 1.4, at: 0.55, bus: 'chime' });
      S.tone({ bus: 'chime', at: 0.5, f: 73.4, dur: 4.5, attack: 0.9, hold: 1.5, gain: 0.05, wet: 0.5 });
      S.tone({ bus: 'chime', at: 0.5, f: 77.8, dur: 4.5, attack: 1.4, hold: 1.2, gain: 0.03, wet: 0.5 });
      S.burst({ bus: 'chime', at: 0.4, type: 'lowpass', f: 300, f1: 90, q: 0.7, dur: 3.5, attack: 0.8, gain: 0.05, pink: true, wet: 0.4 });
    },
    respawn() {
      // she wakes at a beacon: a long breath in, the beacon's note, far and soft
      calls.breath(S, { shape: 'wake', gain: 1.1, bus: 'chime' });
      bell(hz(74), 0.014, 3, 0.5);
      S.pluck(hz(62), 0.03, 0.9, { bus: 'chime', dur: 1.6, wet: 0.5 });
    },
    checkpoint(e) {
      if (e.kept || !every('checkpoint', 3)) return;
      bell(hz(69), 0.012, 2.4, 0);
      bell(hz(74), 0.01, 2.4, 0.22);
    },
    slow(e) {
      if (e.on) {
        // silk on her: it stretches and holds
        calls.creak(S, { kind: 'web', gain: 1.6, bus: 'fx', pitch: 0.8 });
        S.burst({ type: 'lowpass', f: 900, f1: 350, q: 1.2, dur: 0.3, attack: 0.03, gain: 0.07, pink: true });
      } else twang({ f: 520, gain: 0.5, dur: 0.2 });
    },
    foe(e) {
      const ph = e.phase;
      if (!ph || ph === 'reset' || ph === 'spawn') return;
      const { k, pan } = at(e, 13, 55);
      if (k < 0.03) return;
      const fam = familyOf(e), kind = e.kind;
      const sz = sizeOf(kind), f0 = pitchOf(kind);
      const key = `foe:${ph}:${fam}`;
      const o = { pan, gain: k };
      if (kind === 'mother' && ph !== 'silk' && ph !== 'silked' && ph !== 'leap') return; // her own events ('boss') carry her
      switch (ph) {
        case 'enter': {
          if (!every(`${key}:${e.how}`, 0.12)) return;
          if (e.how === 'drop') {
            // down a line of silk: the thread's thin zip, then its feet
            S.path({ pan, wet: 0.3, gain: 0.02 * k, wave: 'triangle', lp: 3000, pts: [[0, 2100], [0.5, 760]], env: [[0, 0], [0.04, 1], [0.42, 0.7], [0.5, 0]] });
            calls.skitter(S, { ...o, n: 4, at: 0.5, f: 3000 / (0.8 + 0.2 * sz) });
          } else if (e.how === 'climb') {
            calls.skitter(S, { ...o, n: 12, gap: 0.07, f: 2600 / (0.8 + 0.2 * sz) });
            calls.creak(S, { kind: 'wood', bus: 'fx', pan, gain: 0.8 * k });
          } else if (e.how === 'burrow') {
            S.burst({ pan, type: 'lowpass', f: 500, f1: 900, q: 0.8, dur: 0.7, attack: 0.15, gain: 0.09 * k, pink: true, am: [14, 0.7] });
            calls.skitter(S, { ...o, n: 6, at: 0.45, gap: 0.05 });
          } else {
            // it rises (out of ash, water, the ground)
            S.burst({ pan, type: 'lowpass', f: 380, f1: 800, q: 0.8, dur: 0.6, attack: 0.2, gain: 0.09 * k, pink: true });
            if (fam === 'orc') calls.grunt(S, { ...o, f: f0, shape: 'grunt', gain: 0.8 * k, at: 0.35 });
            else calls.skitter(S, { ...o, n: 5, at: 0.4 });
          }
          return;
        }
        case 'arrive':
          if (!every(key, 0.1)) return;
          if (fam === 'spider') return void calls.skitter(S, { ...o, n: 3, gap: 0.03, f: 2400 / (0.8 + 0.2 * sz) });
          return void thud({ pan, size: fam === 'beetle' ? 1.8 : 0.8, gain: 0.7 * k });
        case 'wake':
          if (!every(key, 0.3)) return;
          if (fam === 'spider') {
            calls.hiss(S, { ...o, size: sz, dur: 0.5, gain: 1.1 * k });
            return void calls.skitter(S, { ...o, n: 5, at: 0.1, f: 2800 / (0.8 + 0.2 * sz) });
          }
          if (fam === 'beetle') return void rattle({ pan, gain: k, dur: 0.5 });
          return void calls.grunt(S, { ...o, f: f0, shape: 'bark', gain: 1.1 * k });
        case 'alarm':
          if (!every(key, 0.8)) return;
          if (fam === 'spider') return void calls.shriek(S, { ...o, size: sz, dur: 0.5, fall: 1.1, gain: 1.2 * k });
          calls.grunt(S, { ...o, f: f0 * 1.15, shape: 'roar', dur: 0.8, gain: 1.3 * k });
          return;
        case 'attack':
          if (!every(`${key}:${kind}`, 0.1)) return;
          if (fam === 'spider') {
            calls.shriek(S, { ...o, size: sz, dur: 0.16, gain: 0.8 * k });
            return void calls.whoosh(S, { ...o, f: 2200 / (0.8 + 0.2 * sz), dur: 0.14 });
          }
          if (fam === 'beetle') return void calls.whoosh(S, { ...o, f: 500, dur: 0.3, gain: 1.6 * k });
          // a blade through the air, the grunt behind it (a knife, a torch, a cleaver)
          calls.grunt(S, { ...o, f: f0, shape: 'bark', gain: 0.9 * k });
          calls.whoosh(S, { ...o, at: 0.06, f: kind === 'sneak' ? 2600 : kind === 'torch' ? 1500 : 1100, dur: kind === 'sneak' ? 0.13 : 0.24, gain: 1.4 * k });
          if (kind === 'torch') S.burst({ pan, at: 0.06, f: 900, f1: 1700, q: 0.8, dur: 0.3, attack: 0.04, gain: 0.05 * k, am: [27, 0.7] });
          else S.ring(1900 * v(0.1), 0.006 * k, 0.25, 0.07, [1, 1.51, 2.32], { pan, wet: 0.3 });
          return;
        case 'leap':
          if (!every(key, 0.1)) return;
          calls.whoosh(S, { ...o, f: 1700 / (0.8 + 0.2 * sz), dur: 0.3, gain: (kind === 'mother' ? 2 : 1.1) * k });
          return void calls.skitter(S, { ...o, n: 3, gap: 0.02 });
        case 'silk':
          if (!every(key, 0.1)) return;
          // it spits a line: a short wet hiss, the thread paying out
          S.burst({ pan, f: 2600, f1: 5200, q: 1.4, dur: 0.14, attack: 0.01, gain: 0.07 * k });
          return void S.path({ pan, wet: 0.3, at: 0.03, gain: 0.012 * k, wave: 'triangle', pts: [[0, 1300], [0.3, 2300]], env: [[0, 0], [0.03, 1], [0.3, 0]] });
        case 'silked':
          if (!every(key, 0.15)) return;
          calls.splat(S, { ...o, size: 0.5, gain: 0.8 * k, drops: 0 });
          return void calls.creak(S, { kind: 'web', bus: 'fx', pan, gain: 1.2 * k });
        case 'hit':
          if (!every(`${key}:${kind}`, 0.08)) return;
          if (fam === 'spider') calls.shriek(S, { ...o, size: sz, dur: 0.22, gain: k });
          else if (fam === 'beetle') rattle({ pan, gain: 0.7 * k, dur: 0.25 });
          else calls.grunt(S, { ...o, f: f0, shape: 'pain', gain: 1.2 * k });
          if (e.how === 'head') S.burst({ pan, f: 1800, q: 2.5, dur: 0.04, gain: 0.12 * k });
          return;
        case 'die':
          if (!every(`${key}:${kind}`, 0.1)) return;
          if (fam === 'spider') {
            // a shriek that falls away, the legs curling in
            calls.shriek(S, { ...o, size: sz, dur: 0.5 + 0.2 * sz, fall: 0.35, gain: 1.3 * k });
            for (let i = 0; i < 7; i++) S.burst({ pan, wet: 0.1, at: 0.35 + i * (0.05 + 0.02 * i), f: 2600 / (0.8 + 0.2 * sz) * v(0.2), q: 5, dur: 0.014, gain: 0.04 * k });
            return void thud({ pan, size: 0.5 * sz, gain: 0.6 * k, at: 0.3 });
          }
          if (fam === 'beetle') {
            rattle({ pan, gain: k, dur: 0.9 });
            return void thud({ pan, size: 2.4, gain: k, at: 0.5 });
          }
          calls.grunt(S, { ...o, f: f0, shape: 'die', gain: 1.4 * k });
          thud({ pan, size: kind === 'brute' ? 1.6 : 1, gain: 0.9 * k, at: 0.7 });
          return void clang({ pan, f: 900, gain: 0.35 * k, at: 0.82, dur: 0.4 });
        case 'paw':
          // the beetle paws the ground before it comes
          S.burst({ pan, type: 'lowpass', f: 600, f1: 250, q: 0.9, dur: 0.3, attack: 0.03, gain: 0.1 * k, pink: true });
          return void S.tone({ pan, f: 70, f1: 50, dur: 0.2, gain: 0.07 * k });
        case 'charge':
          S.tone({ pan, f: 52, f1: 70, dur: 1.1, attack: 0.3, hold: 0.5, gain: 0.09 * k, wet: 0.2 });
          rattle({ pan, gain: 1.1 * k, dur: 1.0, f: 1100 });
          return void calls.grunt(S, { ...o, f: 66, shape: 'bark', gain: k, at: 0.05 });
        case 'crash':
          // it hits something that does not move
          thud({ pan, size: 3, gain: 1.5 * k, bus: 'chime' });
          S.burst({ bus: 'chime', pan, wet: 0.3, f: 1300, f1: 500, q: 1.5, dur: 0.12, gain: 0.16 * k });
          for (let i = 0; i < 6; i++) S.tone({ bus: 'chime', pan, wet: 0.25, at: 0.05 + S.rnd() * 0.3, f: 300 + S.rnd() * 500, f1: 200, dur: 0.05, gain: 0.03 * k, wave: 'triangle' });
          return void rattle({ pan, gain: 0.7 * k, dur: 0.5, at: 0.15 });
        case 'toss':
          calls.whoosh(S, { ...o, f: 600, dur: 0.4, gain: 1.6 * k });
          return void thud({ pan, size: 1.6, gain: k });
        case 'clang':
          // an arrow off iron
          if (!every(key, 0.06)) return;
          return void clang({ pan, gain: 1.1 * k });
        case 'guard':
          if (!every(key, 0.3)) return;
          clang({ pan, f: 620, gain: 0.6 * k, dur: 0.5 });
          return void S.burst({ pan, f: 1700, f1: 2600, q: 2, dur: 0.18, attack: 0.03, gain: 0.05 * k });
        case 'horn':
          if (every('horn', 4)) horn({ pan: pan * 0.5, gain: Math.max(0.6, k) });
          return;
        case 'bolt':
          if (!every(key, 0.1)) return;
          calls.whoosh(S, { ...o, f: 1400, dur: 0.3, gain: 1.3 * k });
          return void S.burst({ pan, f: 900, f1: 1700, q: 0.8, dur: 0.35, attack: 0.03, gain: 0.05 * k, am: [29, 0.7] });
        case 'gone':
          if (!every(key, 0.3)) return;
          if (fam === 'spider') calls.skitter(S, { ...o, n: 8, gap: 0.05, gain: 0.6 * k });
          return;
      }
    },
    boss(e) {
      const w = e.what;
      if (!w || w === 'reset') return;
      const { k: k0, pan: p0 } = at(e, 20, 90);
      const k = Math.max(0.55, k0), pan = p0 * 0.6;
      if (e.id === 'mother') {
        if (w === 'wake') {
          if (!every('mother:wake', 5)) return;
          motherRoar({ pan, dur: 2, gain: 1.2 * k, at: 0.1 });
          calls.skitter(S, { bus: 'chime', n: 24, gap: 0.05, f: 1500, gain: 1.6, pan, sweep: 0.9, wet: 0.3 });
          S.tone({ bus: 'chime', f: 49, f1: 31, dur: 2.2, gain: 0.13, attack: 0.02, hold: 0.5, wet: 0.35 });
        } else if (w === 'phase') {
          if (!every('mother:phase', 3)) return;
          motherRoar({ pan, dur: 1.4, gain: 1.1 * k });
          calls.skitter(S, { bus: 'chime', n: 14, gap: 0.04, f: 1600, gain: 1.3, pan, sweep: -0.9 });
        } else if (w === 'eye') {
          calls.splat(S, { bus: 'chime', pan, size: 1, gain: 1.2 * k });
          S.path({ bus: 'chime', pan, gain: 0.03 * k, pts: [[0, 320], [0.05, 900]], env: [[0, 0], [0.005, 1], [0.07, 0]] });
          calls.shriek(S, { bus: 'chime', pan, size: 2.6, dur: 0.6, gain: 1.3 * k, at: 0.04 });
        } else if (w === 'rear') {
          // she rears: a long breath in before she comes down
          const d = Math.max(0.5, Math.min(2.5, e.seconds ?? 1.1));
          calls.hiss(S, { bus: 'chime', pan, size: 3, dur: d, gain: 1.3 * k });
          S.tone({ bus: 'chime', pan, f: 44, f1: 62, dur: d, attack: d * 0.6, gain: 0.07 * k, wet: 0.2 });
        } else if (w === 'belly') {
          if (e.lit) ignite({ bus: 'chime', pan, size: 1.6, gain: k });
          calls.shriek(S, { bus: 'chime', pan, size: 2.4, dur: 0.9, gain: 1.2 * k, fall: 0.8 });
        } else if (w === 'hit') {
          if (!every('mother:hit', 0.25)) return;
          calls.shriek(S, { bus: 'chime', pan, size: 2.8, dur: 0.3, gain: k });
        } else if (w === 'brood') {
          // her young pour out
          const n = Math.max(2, Math.min(8, e.n ?? 4));
          for (let i = 0; i < n; i++) {
            calls.skitter(S, { n: 6, at: i * 0.12, f: 3400, pan: pan + (S.rnd() - 0.5), gain: 0.9 * k });
            calls.shriek(S, { size: 0.45, dur: 0.14, at: 0.1 + i * 0.12, pan: pan + (S.rnd() - 0.5), gain: 0.5 * k });
          }
          calls.splat(S, { pan, size: 1.2, gain: 0.9 * k });
        } else if (w === 'death') {
          if (!every('mother:death', 5)) return;
          // the long way down: her voice falling apart, her legs folding one after another, her weight
          calls.shriek(S, { bus: 'chime', pan, size: 3, dur: 2.6, fall: 0.3, gain: 1.6 * k, wet: 0.5 });
          calls.shriek(S, { bus: 'chime', pan, size: 1.8, dur: 2.0, fall: 0.25, gain: 0.8 * k, wet: 0.5, at: 0.1 });
          for (let i = 0; i < 8; i++) S.burst({ bus: 'chime', pan: pan + (i % 2 ? 0.4 : -0.4), wet: 0.2, at: 1.2 + i * (0.16 + 0.03 * i), f: 1300 * v(0.2), q: 4, dur: 0.03, gain: 0.07 * k });
          thud({ bus: 'chime', pan, size: 3, gain: 1.4 * k, at: 2.7, wet: 0.35 });
        } else if (w === 'burst') calls.splat(S, { bus: 'chime', pan, size: 3, gain: 1.3 * k, drops: 12 });
        return;
      }
      if (e.id === 'skarn') {
        if (w === 'wake') {
          if (!every('skarn:wake', 5)) return;
          orcRoar({ pan, gain: 1.1 * k, dur: 1.7, at: 0.1 });
          rattle({ bus: 'chime', pan, gain: 1.2, dur: 1.2, at: 0.3 });
          S.tone({ bus: 'chime', f: 49, f1: 33, dur: 1.8, gain: 0.12, hold: 0.4, wet: 0.3 });
        } else if (w === 'hit') {
          if (!every('skarn:hit', 0.25)) return;
          calls.grunt(S, { bus: 'chime', pan, f: 66, shape: 'pain', gain: 1.4 * k });
        } else if (w === 'horn') {
          // at half his health he sounds the horn: the moment
          if (every('horn', 4)) horn({ pan, gain: 1.15 });
        } else if (w === 'guard') {
          if (!every('skarn:guard', 0.4)) return;
          clang({ bus: 'chime', pan, f: 560, gain: 0.8 * k, dur: 0.6 });
        } else if (w === 'death') {
          if (!every('skarn:death', 5)) return;
          calls.grunt(S, { bus: 'chime', pan, f: 64, shape: 'die', dur: 1.8, gain: 2 * k, wet: 0.45 });
          thud({ bus: 'chime', pan, size: 2.2, gain: 1.2 * k, at: 1.5, wet: 0.3 });
          clang({ bus: 'chime', pan, f: 520, gain: 0.9 * k, at: 1.62, dur: 1.1 });
          clang({ bus: 'chime', pan, f: 780, gain: 0.5 * k, at: 1.9, dur: 0.6 });
        }
      }
    },
    gore(e) {
      const { k, pan } = at(e, 12, 50);
      if (k < 0.03 || !every(`gore:${e.type}`, 0.05)) return;
      const o = { pan, gain: k };
      const spider = e.family === 'spider';
      switch (e.type) {
        case 'spray':
          return void calls.splat(S, { ...o, size: 0.6, gain: 0.9 * k });
        case 'pool':
          // it runs out slowly
          if (!every('gore:pool:slow', 0.5)) return;
          S.burst({ pan, type: 'lowpass', f: 700, f1: 300, q: 1.2, dur: 0.6, attack: 0.15, gain: 0.05 * k, pink: true, am: [9, 0.6] });
          return void calls.splat(S, { ...o, size: 0.3, gain: 0.5 * k, drops: 4, at: 0.1 });
        case 'limb':
          // torn off: a wet rip, and it lands a moment later
          S.burst({ pan, type: 'lowpass', f: 1800, f1: 500, q: 1.4, dur: 0.22, attack: 0.01, gain: 0.13 * k, pink: true, am: [47, 0.8] });
          if (spider) S.burst({ pan, f: 2300, q: 3, dur: 0.03, gain: 0.12 * k });
          calls.splat(S, { ...o, size: 0.8, at: 0.02 });
          return void thud({ pan, size: 0.5, gain: 0.6 * k, at: 0.4 });
        case 'head':
          S.burst({ pan, f: 1700, q: 2.5, dur: 0.045, gain: 0.16 * k }); // bone
          calls.splat(S, { ...o, size: 1.3, gain: 1.1 * k, at: 0.01 });
          thud({ pan, size: 0.7, gain: 0.7 * k, at: 0.45 });
          return void thud({ pan, size: 0.5, gain: 0.4 * k, at: 0.7 });
        case 'pop':
          S.path({ pan, gain: 0.03 * k, pts: [[0, 300], [0.04, 850]], env: [[0, 0], [0.004, 1], [0.06, 0]] });
          return void calls.splat(S, { ...o, size: 0.8 });
        case 'burst':
          // a body bursting: the shell or the ribs going, then everything in it
          S.burst({ pan, f: spider ? 2100 : 1500, q: 2, dur: 0.06, gain: 0.17 * k });
          calls.splat(S, { ...o, size: 2.2, gain: 1.2 * k, drops: 9 });
          return void calls.splat(S, { ...o, size: 1, gain: 0.7 * k, at: 0.12, pan: pan + 0.2 });
        case 'blast':
          // a fire sac or a keg going up
          S.tone({ bus: 'chime', pan, f: 64, f1: 30, dur: 0.9, gain: 0.2 * Math.max(0.3, k), wet: 0.3 });
          S.burst({ bus: 'chime', pan, type: 'lowpass', f: 2200, f1: 180, q: 0.7, dur: 1.1, gain: 0.2 * Math.max(0.3, k), pink: true, wet: 0.35 });
          for (let i = 0; i < 8; i++) S.burst({ pan: pan + (S.rnd() - 0.5) * 0.8, at: 0.2 + S.rnd() * 0.7, f: 1500 + S.rnd() * 2000, q: 4, dur: 0.02, gain: 0.05 * k });
          return void calls.splat(S, { ...o, size: 1.6, at: 0.1, drops: 8 });
        case 'flood':
          // what was in her, all at once
          S.burst({ bus: 'chime', pan, type: 'lowpass', f: 900, f1: 240, q: 1, dur: 2.4, attack: 0.08, gain: 0.14 * Math.max(0.4, k), pink: true, am: [11, 0.5], wet: 0.3 });
          calls.splat(S, { bus: 'chime', pan, size: 3, gain: 1.2 * Math.max(0.4, k), drops: 14 });
          return void calls.splat(S, { bus: 'chime', pan: pan - 0.3, size: 1.6, gain: 0.8 * k, at: 0.5, drops: 8 });
      }
    },
    ward(e) {
      // the warning at her door: she sleeps, and something in there breathes
      if (!e.asleep || !every('ward', 6)) return;
      const { pan } = at(e, 20, 90);
      S.burst({ bus: 'chime', pan, type: 'lowpass', f: 300, f1: 520, q: 0.8, dur: 2.2, attack: 1.2, gain: 0.05, pink: true, wet: 0.5 });
      S.burst({ bus: 'chime', pan, at: 2.4, type: 'lowpass', f: 480, f1: 240, q: 0.8, dur: 2.4, attack: 0.5, gain: 0.04, pink: true, wet: 0.5 });
      calls.heart(S, { bus: 'chime', at: 1.2, gain: 0.7 });
    },
    dark(e) {
      const id = String(e.id ?? ''), w = e.what;
      const { k, pan } = at(e, 14, 60);
      if (k < 0.03) return;
      const o = { pan, gain: k };
      if (/^sac\d/.test(id)) {
        // an egg sac burning: it catches, and what is in it pops
        if (w === 'burn' && every(`sac:${id}`, 1)) {
          ignite({ pan, size: 0.9, gain: k });
          for (let i = 0; i < 7; i++) {
            calls.splat(S, { ...o, size: 0.35, gain: 0.6 * k, at: 0.3 + S.rnd() * 1.4, drops: 1, pan: pan + (S.rnd() - 0.5) * 0.4 });
            if (i % 2) calls.shriek(S, { ...o, size: 0.4, dur: 0.12, gain: 0.45 * k, at: 0.3 + S.rnd() * 1.2 });
          }
        }
        return;
      }
      if (id === 'stones') {
        // the stepping stones grinding up out of the mere (or back down)
        if (!every('stones', 1)) return;
        S.burst({ pan, type: 'lowpass', f: 420, f1: w === 'sink' ? 200 : 620, q: 1, dur: 1.8, attack: 0.3, gain: 0.1 * k, pink: true, am: [13, 0.7], wet: 0.3 });
        S.tone({ pan, f: 55, f1: w === 'sink' ? 42 : 64, dur: 1.6, attack: 0.3, hold: 0.8, gain: 0.07 * k });
        return void S.burst({ pan, wet: 0.2, at: 0.3, f: 700, f1: 2000, q: 0.8, dur: 0.6, attack: 0.1, gain: 0.04 * k });
      }
      switch (w) {
        case 'cut':
          // a cocoon cut down: the silk tearing, the line letting go
          if (!every(`cut:${id}`, 0.3)) return;
          S.burst({ pan, f: 3000, f1: 1200, q: 1.3, dur: 0.35, attack: 0.01, gain: 0.09 * k, am: [43, 0.85] });
          return void twang({ pan, f: 620, gain: 0.7 * k, dur: 0.35, wet: 0.3 });
        case 'split': {
          // and split open on the ground: what it held
          if (!every(`split:${id}`, 0.3)) return;
          thud({ pan, size: 1.1, gain: 0.9 * k });
          S.burst({ pan, f: 2400, f1: 900, q: 1.2, dur: 0.25, gain: 0.08 * k, am: [37, 0.8], at: 0.03 });
          if (e.holds === 'living') {
            calls.splat(S, { ...o, size: 0.7, at: 0.05 });
            return void calls.breath(S, { shape: 'wake', gain: 0.9 * k, pan, at: 0.3 });
          }
          if (e.holds === 'husk') {
            calls.splat(S, { ...o, size: 1.1, at: 0.05, drops: 6 });
            return void bones({ pan, gain: 0.8 * k, at: 0.12, n: 4 });
          }
          bones({ pan, gain: k, at: 0.08, n: 7 });
          return void S.burst({ pan, type: 'lowpass', f: 800, q: 0.7, dur: 0.5, attack: 0.05, gain: 0.04 * k });
        }
        case 'fall':
          // a web sheet coming down
          if (!every(`fall:${id}`, 0.3)) return;
          return void S.burst({ pan, wet: 0.25, f: 1400, f1: 500, q: 0.7, dur: 0.9, attack: 0.1, gain: 0.06 * k, am: [8, 0.5] });
        case 'sag':
          return void (every('sag', 0.4) && calls.creak(S, { kind: 'web', bus: 'fx', pan, gain: 1.5 * k }));
        case 'burn': {
          // silk burning: it goes up fast. The great web at the Shroud is the big one
          if (!every(`burn:${id}`, 0.6)) return;
          const big = id === 'gate';
          ignite({ pan, size: big ? 3 : 1.2, gain: (big ? 1.3 : 1) * k, bus: big ? 'chime' : 'fx' });
          if (big) {
            S.burst({ bus: 'chime', pan, type: 'lowpass', f: 500, f1: 1800, q: 0.7, dur: 4.5, attack: 1.2, gain: 0.1, pink: true, am: [17, 0.5], wet: 0.4 });
            for (let i = 0; i < 14; i++) twang({ bus: 'chime', pan: pan + (S.rnd() - 0.5), at: 0.4 + S.rnd() * 3.5, f: 500 + S.rnd() * 900, gain: 0.35, dur: 0.25, wet: 0.4 });
          }
          return;
        }
        case 'burnt':
          if (!every(`burnt:${id}`, 0.6)) return;
          for (let i = 0; i < 5; i++) S.burst({ pan, at: S.rnd() * 0.8, f: 1800 + S.rnd() * 1500, q: 4, dur: 0.015, gain: 0.04 * k });
          return void S.burst({ pan, type: 'lowpass', f: 500, f1: 200, q: 0.7, dur: 0.8, attack: 0.1, gain: 0.04 * k, pink: true });
        case 'lit':
          return void (every(`lit:${id}`, 0.5) && ignite({ pan, size: 1.4, gain: k }));
        case 'out':
          return void (every(`out:${id}`, 0.5) && snuff({ pan, gain: 1.3 * k }));
        case 'knock':
          // a totem's skull knocked off its post
          if (!every(`knock:${id}`, 0.2)) return;
          S.tone({ pan, f: 320 * v(0.08), f1: 240, dur: 0.07, gain: 0.09 * k, wave: 'triangle', wet: 0.2 });
          S.burst({ pan, f: 1500, q: 2.5, dur: 0.03, gain: 0.12 * k });
          return void bones({ pan, gain: 0.9 * k, at: 0.3, n: 4 });
        case 'totems':
          // all eight down: something old lets go
          [50, 45, 38].forEach((m, i) => bell(hz(m), 0.03, 4, i * 0.45, { wet: 0.6 }));
          return;
        case 'open':
          // the cage door: iron that has not moved in a long time
          S.path({ pan, wet: 0.3, gain: 0.03 * k, wave: 'sawtooth', lp: 1500, lpType: 'bandpass', lpQ: 3, am: [24, 0.8], pts: [[0, 820], [0.5, 1250], [0.7, 1180]], env: [[0, 0], [0.08, 1], [0.55, 0.8], [0.72, 0]] });
          return void clang({ pan, f: 700, gain: 0.5 * k, at: 0.7, dur: 0.4 });
        case 'drop':
          twang({ pan, f: 300, gain: 0.9 * k, dur: 0.35 });
          return void calls.whoosh(S, { ...o, f: 700, dur: 0.5, at: 0.05, gain: 1.2 * k });
        case 'land':
          thud({ pan, size: 2, gain: 1.1 * k });
          clang({ pan, f: 380, gain: 0.9 * k, dur: 1 });
          return void clang({ pan, f: 610, gain: 0.5 * k, at: 0.12, dur: 0.6 });
        case 'burst':
          // the puffball: a soft cough and the spores' long hiss
          S.burst({ pan, type: 'lowpass', f: 600, f1: 220, q: 0.8, dur: 0.4, attack: 0.01, gain: 0.12 * k, pink: true });
          return void S.burst({ pan, wet: 0.4, at: 0.08, f: 4600, q: 0.7, dur: 1.8, attack: 0.3, gain: 0.02 * k });
        case 'hit':
          return; // the arrow's own hit carries the target
        case 'swing':
          return void (every('swing', 0.5) && calls.creak(S, { kind: 'wood', bus: 'fx', pan, gain: 1.2 * k, pitch: 1.6 }));
        case 'rise':
        case 'sink':
          return void FX.dark({ ...e, id: 'stones' });
      }
    },
    beacon(e) {
      if (e.source === 'story') return; // (never: the story's own count comes as 'story' { what: 'beacon' })
      const { k, pan } = at(e, 18, 90);
      const g = Math.max(0.5, k);
      if (e.id === 'great' || e.source === 'hall') {
        if (!e.on || !every('great', 6)) return;
        // the great lantern takes: a deep silver bell, the fire going up, light running out
        ignite({ bus: 'chime', pan, size: 2.6, gain: 1.1 });
        bell(hz(50), 0.06, 7, 0.05);
        bell(hz(62), 0.04, 6, 0.08);
        return void [0, 2, 3, 5, 7].forEach((i, j) => S.box(PENTA_HZ[i], 0.012, 0.5 + j * 0.16, { bus: 'chime', wet: 0.6, pan: (j - 2) * 0.25 }));
      }
      if (e.on) {
        if (!every(`beacon:${e.id}`, 2)) return;
        // a beacon catches: silver fire, its bell, a little light climbing
        ignite({ bus: 'chime', pan, size: 1.5, gain: g });
        bell(hz(62), 0.045 * g, 5, 0.12, { pan });
        bell(hz(69), 0.02 * g, 4, 0.16, { pan });
        [3, 5, 7].forEach((i, j) => S.box(PENTA_HZ[i], 0.011 * g, 0.6 + j * 0.2, { bus: 'chime', wet: 0.6, pan }));
      } else if (every(`beacon:${e.id}`, 1)) {
        snuff({ bus: 'chime', pan, gain: 1.3 * g });
        S.tone({ bus: 'chime', pan, f: hz(62), f1: hz(57), dur: 1.6, attack: 0.02, gain: 0.02 * g, wet: 0.5 });
      }
    },
    hall(e) {
      if (e.what !== 'greatLanternHit' || (e.lit && e.armed)) return; // (lit and armed: it takes, and 'beacon' carries it)
      // an arrow off the great lantern's glass: it only rings
      S.ring(784 * v(0.02), 0.03, 1.4, 0, [1, 2.4, 3.9, 5.6], { bus: 'chime', wet: 0.5 });
      S.burst({ bus: 'chime', f: 3200, q: 3, dur: 0.02, gain: 0.07 });
    },
    carry(e) {
      if (e.what !== 'eye') return;
      if (e.on) calls.splat(S, { size: 0.4, gain: 0.7, drops: 1 });
    },
  };
  /** a beacon counted: n soft strokes up the key; the fifth adds the wood's call */
  function count(n) {
    [n - 1, n + 1, n + 3].forEach((i, j) => S.box(PENTA_HZ[Math.max(0, Math.min(PENTA_HZ.length - 1, i))] / 2, 0.02, j * 0.11, { bus: 'chime', wet: 0.5 }));
    if (n >= 5) MOTIF.forEach((m, j) => S.pluck(hz(m), 0.035, 0.7 + j * 0.34, { bus: 'chime', dur: 1.6, wet: 0.5 }));
  }
  return { FX, ignite, snuff, thud, clang, twang, horn, motherRoar, orcRoar, rattle, bones, bell, count };
}
