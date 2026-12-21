// Tiny Wood's music, the dark score (docs/tinywood/sound.md; Dec 8), played on tools/audio/tinywood-kit.mjs over the
// Crypt's session. Old, dark, brooding woodland: a low pedal, slow bowed strings, a lone wordless voice, a harp, far
// drums. All of it written here, note by note: no tune, motif, chord hook or orchestration from any other score.
// Render with node tools/audio/tinywood-music.mjs.
//
// D minor, six slow beats to a bar at 90 (a bar is four seconds). One chart of 24 bars (96 s, then a 4 s tail) is
// played three ways, bar for bar, so sound.js runs them in lockstep and only moves their levels:
//   tinywood-gloam    the wood at night (the main theme): the pedal, low strings, the voice, a sparse harp, a far drum
//   tinywood-hall     Lanternhall: the same chords warmed (ninths, sevenths), a rolling harp, a wood flute, a hum
//   tinywood-combat   the fight, a stem laid over either: war drums, a low string ostinato, horns, a high tremolo
// Their own loops (48 s, then a 4 s tail), fetched when their fight is near:
//   tinywood-mother   Old Mother Silk: five beats to a bar, a heartbeat drum, legs ticking, a choir cluster
//   tinywood-skarn    Skarn Half-Jaw: a gallop in G minor, iron on the back beats, a horn call
// And a cue: tinywood-dawn, the finale (48 s, on story-scenes.js's clock: the arrow's flight, the great lantern, the
// wave of light, the webs burning, the dawn, the day standing), the voice's tune turned to D major.
//
// Notes are MIDI: D2 38, A2 45, D3 50, F3 53, A3 57, D4 62, F4 65, A4 69, B flat 4 70, C5 72, D5 74, F5 77.
import { hz, smooth, bump, CHIME, BELL, OO, AH } from './crypt-kit.mjs';
import { woodKit, gloamKit } from './tinywood-kit.mjs';
import { BEAT, BAR, LOOP, PENTA, BOSS_LOOP, DAWN } from '../../scenes/tinywood/sound-notes.js';

const at = (bar, beat = 0) => (bar - 1) * BAR + beat * BEAT;
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
/** a little humanity: timing within a few milliseconds, loudness within a tenth */
const hum = (k, ms = 8) => (k.rnd() * 2 - 1) * ms / 1000;
const vel = (k, d = 0.1) => 1 + (k.rnd() * 2 - 1) * d;

// every chord: the bass, the celli above it, the violas, the harp's notes low to high, the hall's warm voicing
const CH = {
  Dm: { bass: 38, low: [45, 50], mid: [53, 57, 62], harp: [50, 57, 62, 65, 69, 74], warm: [53, 57, 62, 64] },
  Bb: { bass: 34, low: [41, 46], mid: [53, 58, 62], harp: [46, 53, 58, 62, 65, 70], warm: [53, 57, 58, 62] },
  Gm: { bass: 31, low: [38, 43], mid: [50, 55, 58], harp: [43, 50, 55, 58, 62, 67], warm: [53, 55, 58, 62] },
  A5: { bass: 33, low: [40, 45], mid: [52, 57, 62], harp: [45, 52, 57, 62, 64, 69], warm: [52, 57, 62, 64] }, // no third: open, the D hung over it
  F: { bass: 41, low: [48, 53], mid: [53, 57, 60], harp: [41, 48, 53, 57, 60, 65], warm: [53, 55, 57, 60] },
  C: { bass: 36, low: [43, 48], mid: [52, 55, 60], harp: [48, 55, 60, 64, 67, 72], warm: [52, 55, 60, 62] },
};
// the chart, one chord a bar: the wood alone, the voice's two phrases, the harp's lift, the climb, the turn home
const CHART = [
  'Dm', 'Dm', 'Dm', 'Dm', //       1-4    the pedal, low strings, a few harp notes
  'Dm', 'Bb', 'Gm', 'A5', //       5-8    A1: the voice
  'Dm', 'Bb', 'Gm', 'A5', //       9-12   A2: the voice again, a step further
  'F', 'C', 'Gm', 'Dm', //         13-16  B: the harp has it, a little light
  'Bb', 'C', 'Dm', 'A5', //        17-20  B2: the voice climbs to its highest note and comes down
  'Dm', 'Dm', 'Gm', 'A5', //       21-24  the turn: an echo, a question that bar 1 answers
];

// the voice, [bar, beat, midi, beats]. Its call: A, the D below, up a sixth to B flat, back to A
const VOICE_A1 = [
  [5, 0, 69, 2.5], [5, 2.5, 62, 1], [5, 3.5, 70, 2.5],
  [6, 0, 69, 2], [6, 2, 65, 1], [6, 3, 67, 2.6],
  [7, 0, 70, 1.5], [7, 1.5, 69, 1.5], [7, 3, 67, 1], [7, 4, 62, 2],
  [8, 0, 64, 4.4],
];
const VOICE_A2 = [
  [9, 0, 69, 2.5], [9, 2.5, 62, 1], [9, 3.5, 70, 1.5], [9, 5, 72, 1],
  [10, 0, 74, 3], [10, 3, 72, 1], [10, 4, 70, 2],
  [11, 0, 69, 1.5], [11, 1.5, 67, 1.5], [11, 3, 70, 2.6],
  [12, 0, 69, 4.6],
];
const VOICE_B2 = [
  [17, 0, 65, 2], [17, 2, 67, 1], [17, 3, 70, 3],
  [18, 0, 72, 2], [18, 2, 74, 1], [18, 3, 76, 3],
  [19, 0, 77, 3], [19, 3, 76, 1], [19, 4, 74, 2],
  [20, 0, 72, 1.5], [20, 1.5, 69, 3.8],
];
const VOICE_TURN = [[21, 0, 69, 2.5], [21, 2.5, 62, 3]];
// the harp: a few notes in the dark, an answer after each of the voice's phrases, the tune of B, the question
const HARP_INTRO = [[1, 0, 50], [1, 3, 57], [2, 2, 62], [3, 0, 50], [3, 3, 57], [3, 4.5, 65], [4, 1.5, 64], [4, 3, 62]];
const HARP_A = [
  [5, 0, 38], [6, 0, 46], [7, 0, 43], [8, 0, 45], [8, 4.5, 57], [8, 5.25, 62],
  [9, 0, 38], [10, 0, 46], [11, 0, 43], [12, 0, 45], [12, 3, 64], [12, 4, 69], [12, 5, 74],
];
const HARP_B = [
  [13, 0, 77], [13, 1.5, 72], [13, 3, 69], [13, 4.5, 65],
  [14, 0, 79], [14, 1.5, 76], [14, 3, 72], [14, 4.5, 67],
  [15, 0, 74], [15, 1.5, 70], [15, 3, 67], [15, 4.5, 62],
  [16, 0, 65], [16, 2, 64], [16, 4, 62],
  [13, 0, 41], [14, 0, 36], [15, 0, 43], [16, 0, 38],
];
const HARP_B2 = [17, 18, 19, 20].flatMap((b) => [0, 2, 4].map((be, i) => [b, be, CH[CHART[b - 1]].harp[[0, 2, 3][i]]]));
const HARP_TURN = [[21, 3, 50], [22, 0, 57], [22, 3, 62], [23, 0, 55], [23, 3, 58], [24, 0, 57], [24, 2, 62], [24, 4, 64]];

/** runs of the same chord: [[bar0, bars, chord], ...] (a run is bowed as one long note) */
function runs(chart, from = 1, to = chart.length) {
  const out = [];
  for (let b = from; b <= to; b++) {
    const c = chart[b - 1], last = out[out.length - 1];
    if (last && last[2] === c) last[1]++;
    else out.push([b, 1, c]);
  }
  return out;
}

// ---- the parts ----
/** basses and celli: one slow bow to a chord, breathing with the bar */
function lows(k, g, buf, level = 1, { bars = [1, 24], lift = 0, cut = 1250 } = {}) {
  for (const [b0, n, name] of runs(CHART, bars[0], bars[1])) {
    const c = CH[name];
    const t0 = Math.max(0, at(b0) - 0.3), t1 = at(b0 + n) - 0.7;
    const swell = (t) => 0.82 + 0.18 * Math.sin(Math.PI * (((t - at(b0)) / BAR) % 1));
    g.bowed(buf, t0, t1, c.bass + lift, 0.46 * level, -0.12, { atk: 1.3, rel: 1.5, cut, voices: 3, swell });
    if (c.bass + lift < 36) g.bowed(buf, t0, t1, c.bass + lift + 12, 0.2 * level, -0.05, { atk: 1.4, rel: 1.5, cut, voices: 2, swell });
    for (const m of c.low) g.bowed(buf, t0 + 0.15, t1, m + lift, 0.27 * level, 0.22, { atk: 1.6, rel: 1.5, cut: cut * 1.3, voices: 3, swell });
  }
}
/** violas: the chord's middle, softly */
function mids(k, g, buf, bars, level = 1, { trem = null, lift = 0 } = {}) {
  for (const [b0, n, name] of runs(CHART, bars[0], bars[1])) {
    const t0 = Math.max(0, at(b0) - 0.2), t1 = at(b0 + n) - 0.6;
    CH[name].mid.forEach((m, i) => g.bowed(buf, t0 + i * 0.12, t1, m + lift, 0.2 * level, -0.3 + i * 0.3, { atk: 1.6, rel: 1.6, cut: 2100, voices: 2, trem }));
  }
}
const sing = (k, g, buf, notes, gain, p = 0, o = {}) => g.solo(buf, notes.map(([b, be, m, d]) => [at(b, be), d * BEAT, m + (o.lift || 0)]), gain, p, o);
const harpNotes = (k, w, buf, notes, gain = 1, o = {}) => {
  for (const [b, be, m] of notes) w.pluck(buf, at(b, be) + hum(k), m, 0.3 * gain * vel(k, 0.12) * (m < 48 ? 1.25 : 1), (m - 60) / 40, { bright: 0.42, t60: m < 48 ? 5.5 : 4.2, pos: 0.24, damp: 0.28, ...o });
};

function gloam(k, w, g, K = 1) {
  const ped = k.stereo();
  g.pedal(ped, [[26, 0.5], [38, 0.46], [45, 0.13]], (t) => smooth(t / 4), { loop: LOOP });
  k.add(ped, 0.16 * K, 0.08 * K, 'pedal');
  const lo = k.stereo();
  lows(k, g, lo, 1);
  k.add(lo, 0.32 * K, 0.26 * K, 'low strings');
  const mid = k.stereo();
  mids(k, g, mid, [9, 12], 0.7);
  mids(k, g, mid, [17, 20], 1, { trem: [9.5, 0.35] });
  k.add(mid, 0.6 * K, 0.6 * K, 'violas');
  const vo = k.stereo();
  sing(k, g, vo, VOICE_A1, 0.2);
  sing(k, g, vo, VOICE_A2, 0.22);
  sing(k, g, vo, VOICE_B2, 0.25);
  sing(k, g, vo, VOICE_TURN, 0.13);
  k.add(vo, 1.1 * K, 1.5 * K, 'voice');
  const hp = k.stereo();
  harpNotes(k, w, hp, HARP_INTRO, 0.8);
  harpNotes(k, w, hp, HARP_A, 0.9);
  harpNotes(k, w, hp, HARP_B, 1);
  harpNotes(k, w, hp, HARP_B2, 0.7);
  harpNotes(k, w, hp, HARP_TURN, 0.8);
  k.add(hp, 2.4 * K, 1.6 * K, 'harp');
  const dr = k.stereo();
  for (const [b, be, gn] of [[5, 0, 0.5], [9, 0, 0.6], [13, 0, 0.4], [17, 0, 0.6], [19, 0, 0.9], [19, 0.75, 0.5], [21, 0, 0.6]]) g.drum(dr, at(b, be), 0.5 * gn, { size: 1 });
  k.add(dr, 1.3 * K, 1.1 * K, 'far drum');
}

// the hall's own tune on a wood flute, [bar, beat, midi, beats]: it stays near home and always steps down to rest
const FLUTE_A1 = [
  [5, 0, 74, 2], [5, 2, 72, 1], [5, 3, 69, 3],
  [6, 0, 70, 2], [6, 2, 69, 1], [6, 3, 65, 3],
  [7, 0, 67, 2], [7, 2, 70, 1], [7, 3, 74, 3],
  [8, 0, 76, 1.5], [8, 1.5, 74, 3.5],
];
const FLUTE_A2 = [
  [9, 0, 74, 2], [9, 2, 76, 1], [9, 3, 77, 3],
  [10, 0, 74, 2], [10, 2, 72, 1], [10, 3, 70, 3],
  [11, 0, 67, 2], [11, 2, 69, 1], [11, 3, 70, 2], [11, 5, 67, 1],
  [12, 0, 69, 5],
];
const FLUTE_B2 = [
  [17, 0, 77, 3], [17, 3, 74, 3],
  [18, 0, 76, 3], [18, 3, 79, 3],
  [19, 0, 77, 2], [19, 2, 74, 1], [19, 3, 69, 3],
  [20, 0, 69, 2], [20, 2, 64, 3.5],
];
function hall(k, w, g, K = 1) {
  const ped = k.stereo();
  g.pedal(ped, [[38, 0.3], [50, 0.24]], (t) => smooth(t / 4), { loop: LOOP, top: 700, cut: 320 });
  k.add(ped, 0.14 * K, 0.08 * K, 'pedal');
  const pad = k.stereo();
  for (const [b0, n, name] of runs(CHART)) {
    const c = CH[name];
    const t0 = Math.max(0, at(b0) - 0.3), t1 = at(b0 + n) - 0.7;
    g.bowed(pad, t0, t1, Math.max(41, c.bass + 12), 0.3, -0.1, { atk: 1.6, rel: 1.6, cut: 800, voices: 2 });
    c.warm.forEach((m, i) => g.bowed(pad, t0 + 0.1 * i, t1, m, 0.2, -0.35 + i * 0.23, { atk: 1.8, rel: 1.7, cut: 1500, voices: 2 }));
  }
  k.add(pad, 0.2 * K, 0.2 * K, 'warm strings');
  const humB = k.stereo();
  for (const [b0, n, name] of runs(CHART, 5, 20)) k.choir(humB, CH[name].warm.slice(1, 3), at(b0), at(b0 + n) - 0.8, 1.6, 1.8, 0.1, { vowel: OO });
  k.add(humB, 1.0 * K, 1.3 * K, 'hum');
  const hp = k.stereo();
  for (let b = 1; b <= 24; b++) {
    const c = CH[CHART[b - 1]].harp;
    const thin = b <= 2 || b >= 23;
    const order = thin ? [[0, 0], [2, 2], [4, 3]] : [[0, 0], [1, 2], [2, 3], [3, 4], [4, 3], [5, 2]];
    for (const [be, i] of order) w.pluck(hp, at(b, be) + hum(k), c[i] + (b >= 13 && b <= 16 && i > 1 ? 12 : 0), 0.26 * vel(k, 0.15) * (be === 0 ? 1.2 : 0.85), (i - 2.5) / 6, { bright: 0.38, t60: 4, pos: 0.26, damp: 0.3 });
  }
  k.add(hp, 2.6 * K, 1.6 * K, 'harp');
  const fl = k.stereo();
  for (const [notes, gn] of [[FLUTE_A1, 0.075], [FLUTE_A2, 0.08], [FLUTE_B2, 0.085]]) {
    for (const [b, be, m, d] of notes) w.flute(fl, at(b, be) + hum(k, 5), d * BEAT * 0.94, m, gn * vel(k, 0.08), 0.18, { atk: 0.1, rel: 0.28, air: 0.2, vib: 0.004 });
  }
  k.add(fl, 2.6 * K, 1.8 * K, 'flute');
  // the lanterns: a glint now and then, high in the key
  const gl = k.stereo();
  for (const [b, be, i] of [[3, 4, 3], [6, 5, 5], [9, 4.5, 4], [13, 2.5, 6], [14, 4, 7], [15, 2.5, 5], [16, 5, 3], [19, 5, 6], [22, 2, 4], [24, 5, 2]]) k.note(gl, at(b, be), PENTA[i], CHIME, 0.07, (i - 4) / 6, 1.2);
  k.add(gl, 2.5 * K, 2.5 * K, 'glints');
}

function combat(k, w, g, K = 1) {
  const dr = k.stereo();
  for (let b = 1; b <= 24; b++) {
    const alt = b % 4 === 2, end = b % 4 === 0;
    for (const be of alt ? [0, 2.5, 3] : [0, 3]) g.drum(dr, at(b, be) + hum(k, 4), 0.62 * vel(k, 0.06) * (be === 0 ? 1 : 0.86), { size: 1 });
    for (const [be, gn] of [[1.5, 0.6], [2, 0.75], [4.5, 0.6], [5, 0.7], [5.5, 0.85]]) g.drum(dr, at(b, be) + hum(k, 5), 0.34 * gn * vel(k, 0.1), { size: 0.5, p: be < 3 ? -0.3 : 0.3 });
    for (const be of [0.5, 1, 2.5, 3.5, 4]) g.drum(dr, at(b, be) + hum(k, 5), 0.13 * vel(k, 0.2), { size: 0.2, p: 0.4 });
    if (end) for (let i = 0; i < 8; i++) g.drum(dr, at(b, 4 + i * 0.25), 0.2 + 0.035 * i, { size: 0.5, p: -0.4 + i * 0.1 });
  }
  k.add(dr, 0.7 * K, 0.28 * K, 'war drums');
  const os = k.stereo();
  const ACC = [1, 0, 0.55, 0.6, 1, 0, 0.55, 0.6, 1, 0.6, 0.7, 0.8];
  for (let b = 1; b <= 24; b++) {
    const c = CH[CHART[b - 1]];
    ACC.forEach((a, i) => {
      if (!a) return;
      const t = at(b, i * 0.5) + hum(k, 4);
      g.bowed(os, t, t + 0.13, c.bass + 12, 0.42 * a * vel(k, 0.08), -0.15, { atk: 0.018, rel: 0.12, cut: 2400, voices: 2, vib: 0 });
      if (a === 1) g.bowed(os, t, t + 0.15, c.low[0] + 12, 0.3, 0.15, { atk: 0.018, rel: 0.14, cut: 2600, voices: 2, vib: 0 });
    });
  }
  k.add(os, 0.9 * K, 0.36 * K, 'ostinato');
  const hn = k.stereo();
  for (let b = 1; b <= 24; b++) {
    const c = CH[CHART[b - 1]];
    g.horn(hn, at(b), at(b, 5), c.bass + 12, 0.2, -0.25, { atk: 1.4, rel: 0.5, bright: 0.75, growl: 0.18 });
    if (b % 2 === 0) g.horn(hn, at(b, 2), at(b, 5.2), c.low[0] + 12, 0.14, 0.3, { atk: 1.2, rel: 0.5, bright: 0.7 });
    g.horn(hn, at(b), at(b, 0.5), c.bass + 12, 0.16, 0, { atk: 0.03, rel: 0.3, bright: 1 });
  }
  k.add(hn, 1.2 * K, 0.85 * K, 'horns');
  const tr = k.stereo();
  for (const [b0, n, name] of runs(CHART)) {
    const c = CH[name];
    for (const [m, p] of [[c.mid[1] + 12, -0.4], [c.mid[2] + 12, 0.4]]) g.bowed(tr, at(b0), at(b0 + n) - 0.3, m, 0.11, p, { atk: 0.5, rel: 0.5, cut: 2600, voices: 2, trem: [11.5, 0.75], vib: 0 });
  }
  k.add(tr, 1.2 * K, 1.0 * K, 'tremolo');
}

// ---- Old Mother Silk: five beats to a bar at 100 (a bar is three seconds), 16 bars ----
const MB = 0.6;
const mt = (bar, beat = 0) => (bar - 1) * 5 * MB + beat * MB;
// the low strings' figure, a bar each: [beat, beats, midi] (three and two; it leans on the E flat and the A flat)
const M_FIG = [
  [[0, 1.2, 38], [1.5, 1.2, 38], [3, 0.9, 39], [4, 0.9, 38]],
  [[0, 1.2, 38], [1.5, 1.2, 38], [3, 0.9, 41], [4, 0.9, 39]],
  [[0, 1.2, 38], [1.5, 1.2, 38], [3, 0.9, 44], [4, 0.9, 43]],
  [[0, 1.4, 39], [3, 1.8, 38]],
];
function mother(k, w, g) {
  const L = BOSS_LOOP.mother;
  const ped = k.stereo();
  g.pedal(ped, [[26, 0.5], [38, 0.4], [39, 0.17]], (t) => smooth(t / 4), { loop: L, top: 480 });
  k.add(ped, 0.2, 0.1, 'pedal');
  const dr = k.stereo();
  for (let b = 1; b <= 16; b++) {
    g.drum(dr, mt(b, 0), 0.5, { size: 1 });
    g.drum(dr, mt(b, 0.45), 0.36, { size: 0.85 });
    if (b > 8) g.drum(dr, mt(b, 3), 0.4, { size: 0.6, p: 0.2 });
    if (b % 4 === 0) for (let i = 0; i < 5; i++) g.drum(dr, mt(b, 4 + i * 0.2), 0.16 + 0.05 * i, { size: 0.5, p: -0.3 });
  }
  k.add(dr, 0.85, 0.35, 'heart drum');
  // her legs: runs of eight ticks that walk across from one side to the other
  const tk = k.stereo();
  for (let b = 1; b <= 16; b++) {
    const n = b > 8 ? 3 : 2;
    for (let r = 0; r < n; r++) {
      const t0 = mt(b, [1, 2.5, 3.75][r] + (k.rnd() - 0.5) * 0.3), dir = k.rnd() < 0.5 ? -1 : 1, f0 = 1700 + k.rnd() * 1500;
      for (let i = 0; i < 8; i++) g.tick(tk, t0 + i * 0.075 + hum(k, 6), 0.09 * vel(k, 0.3), dir * (-0.8 + i * 0.22), f0 * (1 + 0.03 * i));
    }
  }
  k.add(tk, 2.5, 1.4, 'legs');
  const lo = k.stereo();
  for (let b = 1; b <= 16; b++) {
    for (const [be, d, m] of M_FIG[(b - 1) % 4]) {
      g.bowed(lo, mt(b, be), mt(b, be + d) - 0.12, m, b < 5 ? 0.46 : 0.5, -0.1, { atk: 0.07, rel: 0.25, cut: b < 5 ? 1400 : 1600, voices: 3 });
      if (b < 5) g.bowed(lo, mt(b, be), mt(b, be + d) - 0.12, m + 12, 0.2, 0.2, { atk: 0.07, rel: 0.25, cut: 1800, voices: 2 });
      if (b > 8) g.bowed(lo, mt(b, be), mt(b, be + d) - 0.12, m + 12, 0.36, 0.2, { atk: 0.07, rel: 0.25, cut: 2200, voices: 3 });
    }
  }
  k.add(lo, 0.5, 0.3, 'low strings');
  const ch = k.stereo();
  for (const [b, notes, gn] of [[1, [62, 63], 0.07], [3, [62, 63], 0.08], [5, [62, 63, 69], 0.07], [7, [62, 63, 68], 0.08], [9, [62, 63, 69], 0.1], [11, [62, 63, 68], 0.12], [13, [62, 65, 68, 75], 0.12], [15, [63, 66, 69, 75], 0.13]]) k.choir(ch, notes, mt(b), mt(b + 2) - 1.2, 2.2, 1.6, gn, { vowel: AH, trem: [6.2, 0.5] });
  k.add(ch, 1.4, 2.0, 'choir');
  const hi = k.stereo();
  for (const [b0, b1, gn] of [[1, 4, 0.04], [5, 8, 0.07], [13, 16, 0.08]]) for (const [m, p] of [[81, -0.5], [82, 0.5]]) g.bowed(hi, mt(b0), mt(b1 + 1) - 0.4, m, gn, p, { atk: 2.5, rel: 0.6, cut: 3000, voices: 2, trem: [12.5, 0.8], vib: 0 });
  k.add(hi, 2.0, 2.2, 'high tremolo');
  const hn = k.stereo();
  [50, 53, 56, 57].forEach((m, i) => g.horn(hn, mt(13 + i), mt(14 + i) - 0.3, m, 0.16 + 0.03 * i, -0.2, { atk: 1.6, rel: 0.4, bright: 0.6 + 0.1 * i, growl: 0.2 }));
  k.add(hn, 1.6, 1.2, 'horns');
  const hp = k.stereo();
  for (const b of [4, 8, 12]) [86, 84, 82, 80, 78].forEach((m, i) => w.pluck(hp, mt(b, 3.4 + i * 0.3), m, 0.2, 0.6 - i * 0.3, { bright: 0.6, t60: 2.4, pos: 0.12, damp: 0.25 }));
  k.add(hp, 4, 4, 'web harp');
}

// ---- Skarn Half-Jaw: a gallop, four beats of three to a bar (a bar is 2.4 s), 20 bars, G minor ----
const st = (bar, beat = 0, sub = 0) => (bar - 1) * 2.4 + beat * 0.6 + sub * 0.2;
const SK = { Gm: [43, 50], Eb: [39, 46], F: [41, 48], Cm: [36, 43], D5: [38, 45] };
const SK_CHART = [...Array(4).fill(['Gm', 'Gm', 'Eb', 'F']).flat(), 'Gm', 'Gm', 'Cm', 'D5'];
// the horn's call over four bars, [bar in the phrase, beat, beats, midi]
const CALL = [
  [0, 0, 1.5, 55], [0, 1.5, 0.5, 58], [0, 2, 2, 62],
  [1, 0, 1, 62], [1, 1, 1, 60], [1, 2, 2, 58],
  [2, 0, 2, 55], [2, 2, 1, 58], [2, 3, 1, 63],
  [3, 0, 1.5, 62], [3, 1.5, 0.5, 60], [3, 2, 2, 57],
];
function skarn(k, w, g) {
  const L = BOSS_LOOP.skarn;
  const ped = k.stereo();
  g.pedal(ped, [[31, 0.5], [43, 0.4]], (t) => smooth(t / 4), { loop: L, top: 480 });
  k.add(ped, 0.1, 0.05, 'pedal');
  const dr = k.stereo();
  for (let b = 1; b <= 20; b++) {
    const sec = Math.floor((b - 1) / 4);
    for (let be = 0; be < 4; be++) {
      g.drum(dr, st(b, be) + hum(k, 3), (be % 2 ? 0.4 : 0.64) * vel(k, 0.06), { size: be % 2 ? 0.6 : 1, p: be % 2 ? 0.25 : 0 });
      g.drum(dr, st(b, be, 1) + hum(k, 4), 0.17 * vel(k, 0.15), { size: 0.45, p: -0.3 });
      g.drum(dr, st(b, be, 2) + hum(k, 4), 0.25 * vel(k, 0.15), { size: 0.5, p: -0.15 });
    }
    if (sec === 4 && b >= 19) for (let i = 0; i < 12; i++) g.drum(dr, st(b, 0, i), 0.14 + 0.02 * i + (b - 19) * 0.12, { size: 0.4, p: 0.4 });
  }
  k.add(dr, 0.6, 0.22, 'gallop drums');
  const ir = k.stereo();
  for (let b = 5; b <= 20; b++) for (const be of [1, 3]) g.iron(ir, st(b, be), 0.22 * vel(k, 0.1), be === 1 ? -0.4 : 0.4, be === 1 ? 520 : 640);
  k.add(ir, 2.2, 1.6, 'iron');
  const os = k.stereo();
  for (let b = 1; b <= 20; b++) {
    const [root, fifth] = SK[SK_CHART[b - 1]];
    for (let be = 0; be < 4; be++) for (let s = 0; s < 3; s++) {
      const a = s === 0 ? 1 : s === 1 ? 0.5 : 0.7;
      const t = st(b, be, s) + hum(k, 3);
      g.bowed(os, t, t + 0.1, root, 0.42 * a * vel(k, 0.08), -0.12, { atk: 0.015, rel: 0.09, cut: 2200, voices: 2, vib: 0 });
      if (s === 0) g.bowed(os, t, t + 0.12, fifth, 0.28, 0.15, { atk: 0.015, rel: 0.1, cut: 2400, voices: 2, vib: 0 });
    }
  }
  k.add(os, 0.7, 0.3, 'ostinato');
  const hn = k.stereo();
  const call = (b0, lift, gn) => {
    for (const [db, be, d, m] of CALL) g.horn(hn, st(b0 + db, be), st(b0 + db, be + d) - 0.1, m + lift, gn, lift ? 0.25 : -0.2, { atk: 0.1, rel: 0.25, bright: 0.85, growl: 0.12 });
  };
  call(5, 0, 0.2);
  call(9, 0, 0.19);
  call(9, 12, 0.13);
  call(13, 0, 0.2);
  g.horn(hn, st(17), st(19) - 0.2, 43, 0.17, -0.2, { atk: 1.2, rel: 0.4, bright: 0.6, growl: 0.2 });
  g.horn(hn, st(19), st(21) - 0.25, 50, 0.21, 0, { atk: 2.6, rel: 0.25, bright: 0.95, growl: 0.25 });
  k.add(hn, 1.5, 1.1, 'horn call');
  const tr = k.stereo();
  for (let b = 9; b <= 16; b++) {
    const [root] = SK[SK_CHART[b - 1]];
    for (const [m, p] of [[root + 24, -0.45], [root + 31, 0.45]]) g.bowed(tr, st(b), st(b + 1) - 0.1, m, b < 13 ? 0.1 : 0.07, p, { atk: 0.3, rel: 0.3, cut: 2600, voices: 2, trem: [12, 0.75], vib: 0 });
  }
  k.add(tr, 2, 1.8, 'tremolo');
}

// ---- the dawn (the finale's cue), on the scene's own clock ----
// the voice's call in D major over the dawn's four chords and its arrival: [chord bar, beat, beats, midi]
const DAWN_TUNE = [
  [0, 0, 2.5, 69], [0, 2.5, 1, 62], [0, 3.5, 2.5, 71],
  [1, 0, 2, 69], [1, 2, 1, 67], [1, 3, 3, 71],
  [2, 0, 2, 74], [2, 2, 1, 73], [2, 3, 1.5, 71], [2, 4.5, 1.5, 66],
  [3, 0, 2, 69], [3, 2, 4, 76],
];
function dawn(k, w, g) {
  const T = DAWN;
  const DB = (T.stand - T.dawn) / 4; // a bar of the dawn (3.5 s)
  const dt = (bar, beat = 0) => T.dawn + bar * DB + beat * DB / 6;
  // the arrow's flight: a held breath
  const hi = k.stereo();
  g.bowed(hi, 0, T.great - 0.2, 81, 0.07, 0.2, { atk: 2.5, rel: 0.5, cut: 3000, voices: 2, trem: [11, 0.7], vib: 0 });
  g.bowed(hi, 0.5, T.great - 0.2, 74, 0.06, -0.3, { atk: 2.5, rel: 0.5, cut: 2600, voices: 2, trem: [10, 0.7], vib: 0 });
  g.bowed(hi, T.webs, T.dawn + 0.3, 83, 0.1, 0.4, { atk: 1.5, rel: 0.8, cut: 3000, voices: 2, trem: [12, 0.7], vib: 0 });
  g.bowed(hi, T.webs, T.dawn + 0.3, 86, 0.09, -0.4, { atk: 1.8, rel: 0.8, cut: 3000, voices: 2, trem: [12.5, 0.7], vib: 0 });
  k.add(hi, 2.4, 2.4, 'tremolo');
  const hp = k.stereo();
  [[0.4, 50], [1.6, 57], [2.8, 62]].forEach(([t, m]) => w.pluck(hp, t, m, 0.26, 0, { bright: 0.4, t60: 4, damp: 0.28 }));
  // the wave of light: runs up D major (the ninth in it), each a little higher and further out to the sides
  const RUN = [50, 57, 62, 66, 69, 74, 76, 78, 81, 86];
  for (let r = 0; r < 6; r++) {
    const t0 = T.wave + r * 0.72;
    for (let i = 0; i < 7; i++) w.pluck(hp, t0 + i * 0.1, RUN[Math.min(RUN.length - 1, i + Math.floor(r / 2))], 0.2 + 0.015 * r, (r % 2 ? -1 : 1) * (0.15 + 0.12 * r) * (i / 6), { bright: 0.5, t60: 3.4, damp: 0.26 });
  }
  // the dawn: a rolling harp under the tune, then the arrival's spread chord
  const DCH = [[38, 45, 50, 54, 57, 62], [43, 50, 55, 59, 62, 67], [35, 47, 54, 59, 62, 66], [45, 52, 57, 62, 64, 69], [38, 50, 57, 62, 66, 69]];
  for (let b = 0; b < 4; b++) [0, 2, 3, 4, 3, 2].forEach((i, be) => w.pluck(hp, dt(b, be) + hum(k), DCH[b][i], 0.24 * vel(k, 0.1), (i - 2.5) / 6, { bright: 0.42, t60: 4, damp: 0.28 }));
  [38, 50, 57, 62, 66, 69, 74, 78, 81].forEach((m, i) => w.pluck(hp, T.stand + i * 0.06, m, 0.3, (i - 4) / 6, { bright: 0.5, t60: 6, damp: 0.24 }));
  k.add(hp, 3, 2, 'harp');
  // the great lantern takes: a bell, three glints, and the first major chord of the night
  const bl = k.stereo();
  k.note(bl, T.great, 62, BELL, 0.3, 0, 1);
  [[0, 74], [0.3, 81], [0.6, 78]].forEach(([d, m]) => k.note(bl, T.great + d, m, CHIME, 0.14, (m - 78) / 8, 1.3));
  k.note(bl, T.stand, 62, BELL, 0.34, -0.2, 1.1);
  k.note(bl, T.stand + 0.05, 69, BELL, 0.2, 0.25, 1);
  for (let i = 0; i < 16; i++) {
    const t = T.stand + 0.8 + 9.5 * k.rnd();
    k.note(bl, t, [74, 78, 81, 86, 90, 93][Math.floor(k.rnd() * 6)], CHIME, 0.05 + 0.04 * k.rnd(), k.rnd() * 1.6 - 0.8, 1.2);
  }
  k.add(bl, 1.5, 1.4, 'bell and glints');
  const lo = k.stereo();
  const chord = (t0, t1, notes, gn, o = {}) => notes.forEach((m, i) => g.bowed(lo, t0 + 0.08 * i, t1, m, gn * (i ? 0.62 : 1), -0.25 + i * 0.17, { atk: 1.2, rel: 1.4, cut: m < 48 ? 950 : 1700, voices: 3, ...o }));
  chord(T.great, T.webs - 0.5, [38, 45, 50, 54], 0.36, { atk: 2.2 });
  chord(T.webs - 0.2, T.dawn - 0.4, [43, 50, 55, 59], 0.42, { atk: 1.6, swell: (t) => 0.6 + 0.4 * smooth((t - T.webs) / 3.2) });
  chord(dt(0) - 0.2, dt(1) - 0.5, [38, 45, 54, 57, 62], 0.42);
  chord(dt(1) - 0.2, dt(2) - 0.5, [43, 50, 55, 59, 62], 0.44);
  chord(dt(2) - 0.2, dt(3) - 0.5, [35, 47, 54, 59, 62], 0.46);
  chord(dt(3) - 0.2, dt(4) - 0.4, [33, 45, 52, 57], 0.48, { swell: (t) => 0.75 + 0.25 * smooth((t - dt(3)) / 3) });
  chord(dt(3) - 0.2, dt(3, 3) - 0.3, [62], 0.3, { rel: 0.7 }); // the fourth hung over the A
  chord(dt(3, 3) - 0.1, dt(4) - 0.4, [61], 0.3, { atk: 0.6 }); // falls to its third
  chord(T.stand - 0.15, T.hold, [26, 38, 45, 50, 54, 57, 62, 66], 0.5, { atk: 0.5, rel: 4.5 });
  k.add(lo, 0.3, 0.24, 'strings');
  const ch = k.stereo();
  k.choir(ch, [62, 66, 69], T.wave, T.webs - 0.3, 2.4, 1.8, 0.1, { vowel: OO });
  k.choir(ch, [62, 67, 71], T.webs, T.dawn - 0.2, 1.6, 1.4, 0.12, { vowel: OO });
  k.choir(ch, [57, 62, 66, 69], dt(0), dt(4) - 0.3, 2, 1.4, 0.1, { vowel: OO });
  k.choir(ch, [62, 66, 69, 74], T.stand, T.hold - 1, 0.7, 4.5, 0.17, { vowel: AH });
  k.add(ch, 0.7, 1.0, 'choir');
  const vo = k.stereo();
  g.solo(vo, DAWN_TUNE.map(([b, be, d, m]) => [dt(b, be), d * DB / 6, m]), 0.24, 0.05);
  g.solo(vo, [[T.stand, 6.5, 74]], 0.26, 0.05, { atk: 0.4, rel: 3 });
  k.add(vo, 1.3, 1.8, 'voice');
  const hn = k.stereo();
  g.horn(hn, T.webs, T.dawn - 0.2, 55, 0.16, -0.2, { atk: 2.4, rel: 0.6, bright: 0.5 });
  g.horn(hn, dt(3), dt(4) - 0.3, 57, 0.17, 0.2, { atk: 2.2, rel: 0.5, bright: 0.6 });
  g.horn(hn, T.stand, T.hold - 2, 50, 0.2, -0.15, { atk: 0.4, rel: 3.5, bright: 0.7 });
  g.horn(hn, T.stand, T.hold - 2, 57, 0.15, 0.2, { atk: 0.5, rel: 3.5, bright: 0.6 });
  k.add(hn, 1.1, 0.9, 'horns');
  const dr = k.stereo();
  g.drum(dr, T.great, 0.5, { size: 1 });
  for (let i = 0; i < 10; i++) g.drum(dr, T.stand - 1.5 + i * 0.15, 0.1 + 0.03 * i, { size: 0.6 });
  g.drum(dr, T.stand, 0.7, { size: 1 });
  k.add(dr, 1.2, 0.9, 'drum');
}

const both = (f) => (k) => f(k, woodKit(k), gloamKit(k));
export const SCORES = {
  'tinywood-gloam': { duration: LOOP + 4, seed: 4108, trim: 0, fadeOut: 4, loop: LOOP, bar: BAR, score: both(gloam) },
  'tinywood-hall': { duration: LOOP + 4, seed: 4109, trim: 0, fadeOut: 4, loop: LOOP, bar: BAR, score: both(hall) },
  'tinywood-combat': { duration: LOOP + 4, seed: 4110, trim: 0, fadeOut: 4, loop: LOOP, bar: BAR, score: both(combat) },
  'tinywood-mother': { duration: BOSS_LOOP.mother + 4, seed: 4111, trim: 0, fadeOut: 4, loop: BOSS_LOOP.mother, bar: 3, score: both(mother) },
  'tinywood-skarn': { duration: BOSS_LOOP.skarn + 4, seed: 4112, trim: 0, fadeOut: 4, loop: BOSS_LOOP.skarn, bar: 2.4, score: both(skarn) },
  'tinywood-dawn': { duration: DAWN.length, seed: 4113, trim: 0, fadeOut: 7, bar: 4, score: both(dawn) },
};
/** mixes for the ear only (never loaded by the game): [name, [[file, gain], ...]] laid over each other as sound.js does */
export const MIXES = [['tinywood-combat-mix', [['tinywood-gloam', 1], ['tinywood-combat', 'combat']]]];
export { hz, bump };
