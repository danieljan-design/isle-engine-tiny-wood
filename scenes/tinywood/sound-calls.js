// Tiny Wood's voices, the dark wood (sound.js, sound-beds.js and the effects play them through the synth,
// sound-synth.js): by day a few birds far up in the canopy, at night an owl, the carrion crow's caw and wings, things
// far off (a howl, a drum, a branch), wood and web creaking, the spiders' hiss, skitter and shriek, the orcs' grunts,
// Old Toad's croak, beetle and dragonfly wings, thunder, the raindrops, a lap of water, Sorrel's breath and her
// heart, and the loops the beds play (the rain's patter, a fire's crackle). Every one takes (S, o): o.at (seconds
// from now), o.gain (a scale, 1 as tuned), o.pan, o.bus. Kept below about 5 kHz: harsh where it should be, never
// piercing.
import { PENTA_HZ, MOTIF, hz } from './sound-notes.js';

const pick = (S, a) => a[Math.floor(S.rnd() * a.length) % a.length];
const v = (S, d = 0.08) => 1 + (S.rnd() * 2 - 1) * d;

// ---- the canopy (far above: darker, quieter, mostly the reverb) ----
const FAR = { bus: 'amb', wet: 0.75, dry: 0.4, lp: 4200 };

export const BIRDS = {
  /** a chaffinch's run: a falling, quickening trill and a flourish */
  finch(S, o = {}) {
    const g = 0.022 * (o.gain ?? 1), at = o.at || 0, k = v(S, 0.1);
    let t = 0, f = 3500 * k;
    const n = 7 + Math.floor(S.rnd() * 4);
    for (let i = 0; i < n; i++) {
      S.path({ ...FAR, pan: o.pan, at: at + t, gain: g * (0.7 + 0.3 * i / n), pts: [[0, f * 1.08], [0.035, f * 0.9]], env: [[0, 0], [0.008, 1], [0.04, 0]] });
      t += 0.105 - 0.045 * (i / n);
      f *= 0.965;
    }
    S.path({ ...FAR, pan: o.pan, at: at + t + 0.04, gain: g * 1.1, pts: [[0, 2300 * k], [0.08, 3300 * k], [0.17, 2800 * k]], env: [[0, 0], [0.02, 1], [0.15, 0.8], [0.19, 0]] });
  },
  /** a great tit: tea-cher, tea-cher, tea-cher */
  tit(S, o = {}) {
    const g = 0.02 * (o.gain ?? 1), at = o.at || 0, k = v(S, 0.06);
    const n = 2 + Math.floor(S.rnd() * 3);
    for (let i = 0; i < n; i++) {
      const t = at + i * 0.34;
      S.path({ ...FAR, pan: o.pan, at: t, gain: g, pts: [[0, 3300 * k], [0.08, 3150 * k]], env: [[0, 0], [0.012, 1], [0.07, 0.7], [0.09, 0]] });
      S.path({ ...FAR, pan: o.pan, at: t + 0.13, gain: g * 0.85, pts: [[0, 2650 * k], [0.1, 2500 * k]], env: [[0, 0], [0.015, 1], [0.09, 0.6], [0.11, 0]] });
    }
  },
  /** a wood pigeon, high in the canopy: coo-COO-coo, coo-coo */
  pigeon(S, o = {}) {
    const g = 0.05 * (o.gain ?? 1), at = o.at || 0, k = v(S, 0.04);
    const syl = [[0, 0.34, 1, 0.8], [0.52, 0.5, 1.06, 1], [1.16, 0.28, 1, 0.75], [1.62, 0.3, 1, 0.8], [2.04, 0.36, 0.97, 0.85]];
    for (const [t, d, r, a] of syl) {
      const f = 405 * k * r;
      S.path({ bus: 'amb', wet: 0.7, dry: 0.45, lp: 900, pan: o.pan, at: at + t, gain: g * a, pts: [[0, f * 0.94], [d * 0.35, f * 1.03], [d, f * 0.9]], env: [[0, 0], [d * 0.3, 1], [d * 0.75, 0.7], [d, 0]] });
    }
  },
  /** a blackbird's mellow phrase, a few fluty notes and a soft twitter */
  blackbird(S, o = {}) {
    const g = 0.02 * (o.gain ?? 1), at = o.at || 0, k = v(S, 0.08);
    let t = 0;
    const n = 4 + Math.floor(S.rnd() * 3);
    for (let i = 0; i < n; i++) {
      const f = (1700 + S.rnd() * 1000) * k, d = 0.12 + S.rnd() * 0.14, up = S.rnd() < 0.5 ? 1.12 : 0.9;
      S.path({ ...FAR, pan: o.pan, at: at + t, gain: g * v(S, 0.2), pts: [[0, f], [d * 0.7, f * up], [d, f * up * 0.97]], env: [[0, 0], [0.02, 1], [d * 0.8, 0.8], [d, 0]] });
      t += d + 0.03 + S.rnd() * 0.06;
    }
    for (let i = 0; i < 4; i++) S.path({ ...FAR, pan: o.pan, at: at + t + i * 0.045, gain: g * 0.45, pts: [[0, 3600 * k], [0.03, 3000 * k]], env: [[0, 0], [0.006, 1], [0.035, 0]] });
  },
  /** a warbler's soft trill */
  warbler(S, o = {}) {
    const g = 0.014 * (o.gain ?? 1), at = o.at || 0, k = v(S, 0.06);
    const n = 12 + Math.floor(S.rnd() * 8);
    for (let i = 0; i < n; i++) {
      const f = (i % 2 ? 3050 : 3350) * k * (1 - 0.06 * i / n);
      S.path({ ...FAR, pan: o.pan, at: at + i * 0.052, gain: g * (0.5 + 0.5 * Math.sin(Math.PI * i / n)), pts: [[0, f], [0.03, f * 0.94]], env: [[0, 0], [0.006, 1], [0.04, 0]] });
    }
  },
  /** a woodpecker drumming somewhere up in the trees */
  woodpecker(S, o = {}) {
    const g = 0.06 * (o.gain ?? 1), at = o.at || 0;
    const n = 12 + Math.floor(S.rnd() * 6);
    let t = 0;
    for (let i = 0; i < n; i++) {
      S.burst({ bus: 'amb', wet: 0.7, dry: 0.45, pan: o.pan, at: at + t, f: 1050 * v(S, 0.04), q: 4, dur: 0.035, gain: g * (1 - 0.5 * i / n) });
      t += 0.058 - 0.012 * (i / n);
    }
  },
};
/** a bird somewhere above, by weights (the dawn chorus favours the singers) */
export function birdsong(S, o = {}) {
  const r = S.rnd();
  const kind = o.kind || (r < 0.26 ? 'finch' : r < 0.46 ? 'tit' : r < 0.64 ? 'blackbird' : r < 0.8 ? 'warbler' : r < 0.95 ? 'pigeon' : 'woodpecker');
  BIRDS[kind](S, { pan: o.pan ?? (S.rnd() * 1.6 - 0.8), at: o.at, gain: o.gain });
  return kind;
}

/** a tawny owl at night, far off: hoo ... hoo-hoo-hoooo */
export function owl(S, o = {}) {
  const g = 0.035 * (o.gain ?? 1), at = o.at || 0, k = v(S, 0.04);
  const notes = [[0, 0.5, 1], [1.4, 0.16, 0.95], [1.62, 0.16, 0.96], [1.86, 0.75, 0.98]];
  for (const [t, d, r] of notes) {
    const f = 430 * k * r;
    S.path({ bus: 'amb', wet: 0.8, dry: 0.35, lp: 900, pan: o.pan, at: at + t, gain: g, pts: [[0, f * 0.96], [d * 0.3, f], [d, f * 0.93]], env: [[0, 0], [0.05, 1], [d * 0.7, 0.8], [d, 0]] });
  }
}

// ---- the carrion crow ----
/** its wings, big and soft: n slow whumps of air */
export function bigWings(S, o = {}) {
  const g = 0.12 * (o.gain ?? 1), at = o.at || 0, n = o.n ?? 3, gap = o.gap ?? 0.42, bus = o.bus || 'amb';
  for (let i = 0; i < n; i++) {
    const k = o.fade ? 1 - i / n : 1;
    S.burst({ bus, wet: 0.3, pan: o.pan, at: at + i * gap, f: 260, f1: 520, q: 0.6, dur: 0.38, attack: 0.09, gain: g * k, pink: true });
    S.tone({ bus, wet: 0.1, at: at + i * gap + 0.05, f: 62, f1: 44, dur: 0.3, gain: g * 0.5 * k, attack: 0.05 });
  }
}

// ---- Old Toad ----
/** Old Toad: a deep, slow "brrooap", at pitch m (a MIDI note) when he sings */
export function toadCroak(S, o = {}) {
  const g = 0.055 * (o.gain ?? 1), at = o.at || 0;
  const f = o.m ? hz(o.m) : 72 * v(S, 0.05);
  const d = o.dur ?? 0.62;
  S.path({ pan: o.pan, wet: 0.25, at, gain: g, wave: 'sawtooth', lp: 360, lpType: 'bandpass', lpQ: 1.5, am: [21, 0.9], pts: [[0, f * 0.92], [d * 0.35, f * 1.06], [d, f * 0.88]], env: [[0, 0], [0.06, 1], [d * 0.7, 0.85], [d, 0]] });
  S.path({ pan: o.pan, wet: 0.1, at, gain: g * 0.6, pts: [[0, f], [d, f * 0.85]], env: [[0, 0], [0.08, 1], [d, 0]] }); // the throat's swell
}
// ---- bugs ----
/** a beetle's wings opening: a low whirr that rises and fades (o.size: 1 beetle, 0.6 ladybird, 0.4 fly-past) */
export function whirr(S, o = {}) {
  const sz = o.size ?? 1, g = 0.032 * (o.gain ?? 1), d = 0.25 + 0.4 * sz;
  const f = (90 + 90 * (1 - sz)) * v(S, 0.08);
  S.path({ pan: o.pan, wet: 0.1, at: o.at, gain: g, wave: 'sawtooth', lp: 520 + 500 * (1 - sz), am: [55 + 30 * (1 - sz), 0.7], pts: [[0, f * 0.8], [d * 0.4, f], [d, f * 1.1]], env: [[0, 0], [d * 0.25, 1], [d * 0.7, 0.7], [d, 0]] });
}
/** a dragonfly's dart: a crisp rattle of four wings */
export function dart(S, o = {}) {
  const g = 0.04 * (o.gain ?? 1);
  S.path({ pan: o.pan, wet: 0.1, at: o.at, gain: g, wave: 'sawtooth', lp: 1900, am: [31, 0.95], pts: [[0, 120], [0.28, 140]], env: [[0, 0], [0.03, 1], [0.2, 0.6], [0.3, 0]] });
}

// ---- weather ----
/** thunder, rolling: o.dist 0 (close) .. 1 (far) */
export function thunder(S, o = {}) {
  const d = o.dist ?? 0.6, g = (0.17 - 0.08 * d) * (o.gain ?? 1), at = o.at || 0;
  S.burst({ bus: 'amb', wet: 0.4, at, type: 'lowpass', f: 260 - 120 * d, f1: 60, q: 0.6, dur: 4.5 + 2 * d, attack: 0.08 + 0.25 * d, gain: g, pink: true });
  S.burst({ bus: 'amb', wet: 0.5, at: at + 0.7 + S.rnd() * 0.6, type: 'lowpass', f: 180, f1: 50, q: 0.7, dur: 3.5, attack: 0.3, gain: g * 0.7, pink: true });
  S.tone({ bus: 'amb', wet: 0.2, at, f: 52, f1: 33, dur: 2.4, attack: 0.05 + 0.2 * d, gain: g * 0.5 });
  if (d < 0.35) S.burst({ bus: 'amb', wet: 0.4, at, f: 700, f1: 300, q: 0.6, dur: 0.6, attack: 0.01, gain: g * 0.25 });
}
/** a big raindrop landing, by what it hits: 'leaf' (tap and plink), 'cap' (a rubbery tup), 'water' (a bubble's
 *  bloop), 'moss' (a soft pat); its plink tuned to the key */
export function drop(S, o = {}) {
  const g = 0.05 * (o.gain ?? 1), at = o.at || 0, pan = o.pan;
  const kind = o.kind || 'leaf';
  const f = pick(S, PENTA_HZ.slice(0, 6)) / (kind === 'water' ? 2 : 1.5);
  if (kind === 'cap') {
    S.tone({ bus: 'amb', pan, wet: 0.2, at, f: 230 * v(S, 0.25), f1: 170, dur: 0.09, gain: g * 0.9, wave: 'triangle' });
    S.burst({ bus: 'amb', pan, wet: 0.15, at, f: 900, q: 1.2, dur: 0.03, gain: g * 0.3 });
  } else if (kind === 'water') {
    S.path({ bus: 'amb', pan, wet: 0.3, at, gain: g * 0.8, pts: [[0, f * 0.7], [0.03, f * 1.25]], env: [[0, 0], [0.004, 1], [0.05, 0]] });
    S.burst({ bus: 'amb', pan, wet: 0.15, at, f: 2200, q: 1, dur: 0.04, gain: g * 0.25 });
  } else if (kind === 'moss') {
    S.burst({ bus: 'amb', pan, wet: 0.1, at, type: 'lowpass', f: 700, q: 0.7, dur: 0.05, gain: g * 0.5 });
  } else {
    S.burst({ bus: 'amb', pan, wet: 0.15, at, f: 1500 * v(S, 0.3), q: 1.4, dur: 0.035, gain: g * 0.55 });
    S.path({ bus: 'amb', pan, wet: 0.3, at: at + 0.006, gain: g * 0.45, pts: [[0, f], [0.025, f * 1.2]], env: [[0, 0], [0.003, 1], [0.06, 0]] });
  }
}
/** a lap of puddle water at the shore */
export function lap(S, o = {}) {
  const g = 0.05 * (o.gain ?? 1);
  S.burst({ bus: 'amb', pan: o.pan, wet: 0.2, at: o.at, f: 330 * v(S, 0.15), f1: 560, q: 1.8, dur: 0.42, attack: 0.08, gain: g, pink: true });
  if (S.rnd() < 0.4) S.path({ bus: 'amb', pan: o.pan, wet: 0.25, at: (o.at || 0) + 0.15, gain: g * 0.35, pts: [[0, 600], [0.03, 900]], env: [[0, 0], [0.004, 1], [0.05, 0]] });
}

// ---- loops the beds play (made once, at boot) ----
/** the patter of small drops on leaves all round, stereo, 3 s that loops */
export function patterLoop(ac, { sec = 3, perSecond = 70, seed = 11 } = {}) {
  const SR = ac.sampleRate, n = Math.round(SR * sec);
  const b = ac.createBuffer(2, n, SR);
  let s = seed;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let k = 0; k < perSecond * sec; k++) {
      const i0 = Math.floor(rnd() * n), amp = 0.15 + 0.85 * rnd() ** 2, tau = (0.0015 + rnd() * 0.004) * SR;
      const a = 0.25 + rnd() * 0.5;
      let lp = 0;
      for (let i = 0; i < tau * 6; i++) {
        lp += a * ((rnd() * 2 - 1) - lp);
        d[(i0 + i) % n] += amp * lp * Math.exp(-i / tau);
      }
    }
  }
  return b;
}

/** a fire's crackle: pops and snaps of every size over a soft roar, stereo, 4 s that loops */
export function crackleLoop(ac, { sec = 4, perSecond = 22, seed = 23 } = {}) {
  const SR = ac.sampleRate, n = Math.round(SR * sec);
  const b = ac.createBuffer(2, n, SR);
  let s = seed;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let k = 0; k < perSecond * sec; k++) {
      const i0 = Math.floor(rnd() * n), big = rnd() < 0.12;
      const amp = (big ? 0.7 : 0.12) + 0.3 * rnd() ** 2, tau = (big ? 0.004 : 0.0012 + rnd() * 0.002) * SR;
      const a = big ? 0.2 : 0.35 + rnd() * 0.5;
      let lp = 0;
      for (let i = 0; i < tau * 6; i++) {
        lp += a * ((rnd() * 2 - 1) - lp);
        d[(i0 + i) % n] += amp * lp * Math.exp(-i / tau);
      }
    }
  }
  return b;
}

// ---- the crow ----
/** a carrion crow: n harsh caws ("kraa"), o.far for one somewhere off in the wood */
export function caw(S, o = {}) {
  const far = !!o.far;
  const g = (far ? 0.03 : 0.06) * (o.gain ?? 1), at = o.at || 0;
  const n = o.n ?? 2 + Math.floor(S.rnd() * 2), k = v(S, 0.07) * (o.pitch ?? 1);
  for (let i = 0; i < n; i++) {
    const t = at + i * (0.36 + S.rnd() * 0.1), d = 0.24 + S.rnd() * 0.08;
    const opt = { bus: o.bus || 'amb', wet: far ? 0.85 : 0.4, dry: far ? 0.35 : 1, pan: o.pan, at: t };
    S.path({ ...opt, gain: g, wave: 'sawtooth', lp: 1500, lpType: 'bandpass', lpQ: 1.3, am: [68, 0.85], pts: [[0, 520 * k], [d * 0.3, 470 * k], [d, 400 * k]], env: [[0, 0], [0.02, 1], [d * 0.7, 0.8], [d, 0]] });
    S.burst({ ...opt, f: 1900, q: 1.2, dur: d, attack: 0.02, gain: g * 0.5 });
  }
}

// ---- far things, and wood and web under strain ----
/** something howling a long way off */
export function howl(S, o = {}) {
  const g = 0.02 * (o.gain ?? 1), k = v(S, 0.1);
  S.path({ bus: 'amb', wet: 0.95, dry: 0.3, lp: 900, pan: o.pan, at: o.at, gain: g, pts: [[0, 290 * k], [0.5, 410 * k], [1.5, 395 * k], [2.4, 270 * k]], env: [[0, 0], [0.4, 1], [1.6, 0.8], [2.5, 0]] });
}
/** an Ashmaw drum a long way off: three slow blows */
export function farDrum(S, o = {}) {
  const g = 0.05 * (o.gain ?? 1);
  for (let i = 0; i < (o.n ?? 3); i++) S.tone({ bus: 'amb', wet: 0.8, dry: 0.5, pan: o.pan, at: (o.at || 0) + i * 0.72, f: 74, f1: 48, dur: 0.5, gain: g * (i === 2 ? 1.1 : 0.85) });
}
/** a branch giving way somewhere: a crack and what falls after */
export function branch(S, o = {}) {
  const g = 0.05 * (o.gain ?? 1), at = o.at || 0;
  S.burst({ bus: 'amb', wet: 0.8, dry: 0.5, pan: o.pan, at, f: 1300 * v(S, 0.2), q: 2.5, dur: 0.05, gain: g });
  S.burst({ bus: 'amb', wet: 0.8, dry: 0.4, pan: o.pan, at: at + 0.12, type: 'lowpass', f: 700, q: 0.7, dur: 0.5, attack: 0.05, gain: g * 0.4, pink: true });
}
/** a creak: kind 'wood' (a trunk leaning, low and slow) or 'web' (a taut line taking weight, thin and high) */
export function creak(S, o = {}) {
  const web = o.kind === 'web';
  const g = (web ? 0.022 : 0.03) * (o.gain ?? 1), d = (web ? 0.5 : 0.9) + S.rnd() * (web ? 0.6 : 0.9);
  const f = (web ? 620 + S.rnd() * 500 : 130 + S.rnd() * 110) * (o.pitch ?? 1), up = S.rnd() < 0.6 ? 1.18 : 0.87;
  S.path({ bus: o.bus || 'amb', wet: o.wet ?? 0.5, pan: o.pan, at: o.at, gain: g, wave: web ? 'triangle' : 'sawtooth', lp: web ? 2400 : 700, lpType: 'bandpass', lpQ: web ? 3 : 2, am: [web ? 31 : 17, 0.75], pts: [[0, f], [d * 0.6, f * up], [d, f * up * 1.04]], env: [[0, 0], [d * 0.25, 1], [d * 0.8, 0.7], [d, 0]] });
}

// ---- the brood ----
/** legs on bark or moss: n quick ticks (a spider running; many, a swarm) */
export function skitter(S, o = {}) {
  const g = 0.045 * (o.gain ?? 1), at = o.at || 0, n = o.n ?? 8, gap = o.gap ?? 0.045;
  const p0 = o.pan ?? 0, sweep = o.sweep ?? 0.3 * (S.rnd() < 0.5 ? -1 : 1);
  for (let i = 0; i < n; i++) S.burst({ bus: o.bus, wet: o.wet ?? 0.1, pan: Math.max(-0.9, Math.min(0.9, p0 + sweep * (i / n - 0.5))), at: at + i * gap * v(S, 0.35), f: (o.f ?? 3000) * v(S, 0.25), q: 5, dur: 0.014, gain: g * v(S, 0.3) });
}
/** a spider's hiss: air through its mouthparts, o.dur seconds, o.size 0.4 (a hatchling) .. 3 (Old Mother Silk) */
export function hiss(S, o = {}) {
  const sz = o.size ?? 1, g = 0.04 * (o.gain ?? 1) * (0.7 + 0.3 * sz), d = o.dur ?? 0.45;
  const f = 4200 / (0.75 + 0.25 * sz);
  S.burst({ bus: o.bus, wet: o.wet ?? 0.2, pan: o.pan, at: o.at, type: 'bandpass', f, f1: f * 0.8, q: 0.9, dur: d, attack: d * 0.25, gain: g, am: [34 / (0.7 + 0.3 * sz), 0.5] });
  if (sz > 1.5) S.burst({ bus: o.bus, wet: 0.3, pan: o.pan, at: o.at, type: 'lowpass', f: 420, q: 0.8, dur: d, attack: d * 0.3, gain: g * 1.2, pink: true, am: [19, 0.8] });
}
/** a spider's shriek: a thin, rattling squeal that falls, bigger and lower by size */
export function shriek(S, o = {}) {
  const sz = o.size ?? 1, g = 0.035 * (o.gain ?? 1), d = o.dur ?? 0.4;
  const f = (1900 / (0.6 + 0.4 * sz)) * v(S, 0.08);
  S.path({ bus: o.bus, wet: o.wet ?? 0.25, pan: o.pan, at: o.at, gain: g, wave: 'square', lp: f * 1.6, lpType: 'bandpass', lpQ: 2.2, am: [58 / (0.7 + 0.3 * sz), 0.9], pts: [[0, f], [d * 0.25, f * 1.15], [d, f * (o.fall ?? 0.55)]], env: [[0, 0], [0.015, 1], [d * 0.7, 0.75], [d, 0]] });
  if (sz > 1.5) S.path({ bus: o.bus, wet: 0.3, pan: o.pan, at: o.at, gain: g * 1.3, wave: 'sawtooth', lp: 520, lpType: 'bandpass', lpQ: 1.2, am: [21, 0.85], pts: [[0, 95], [d * 0.3, 120], [d, 62]], env: [[0, 0], [0.05, 1], [d * 0.75, 0.8], [d, 0]] });
}

// ---- the Ashmaw ----
/** an orc's voice: a rough grunt along a pitch path. o.f the pitch (brute 78, sneak 150), o.shape 'grunt' | 'bark' |
 *  'pain' | 'die' | 'roar', o.dur */
export function grunt(S, o = {}) {
  const f = (o.f ?? 105) * v(S, 0.07), g = 0.07 * (o.gain ?? 1);
  const sh = o.shape || 'grunt';
  const d = o.dur ?? { grunt: 0.3, bark: 0.2, pain: 0.34, die: 0.95, roar: 1.3 }[sh];
  const pts = sh === 'bark' ? [[0, f * 1.3], [d * 0.3, f * 1.7], [d, f * 1.2]]
    : sh === 'pain' ? [[0, f * 1.5], [d * 0.2, f * 1.9], [d, f * 1.1]]
    : sh === 'die' ? [[0, f * 1.5], [d * 0.15, f * 1.7], [d * 0.6, f * 0.95], [d, f * 0.55]]
    : sh === 'roar' ? [[0, f * 0.8], [d * 0.25, f * 1.45], [d * 0.7, f * 1.3], [d, f * 0.7]]
    : [[0, f], [d * 0.35, f * 1.25], [d, f * 0.8]];
  const env = sh === 'die' ? [[0, 0], [0.03, 1], [d * 0.5, 0.7], [d, 0]] : sh === 'roar' ? [[0, 0], [d * 0.18, 1], [d * 0.75, 0.85], [d, 0]] : [[0, 0], [0.025, 1], [d * 0.65, 0.75], [d, 0]];
  const opt = { bus: o.bus, wet: o.wet ?? 0.2, pan: o.pan, at: o.at };
  S.path({ ...opt, gain: g, wave: 'sawtooth', lp: 620 + f * 2, lpType: 'bandpass', lpQ: 1.1, am: [23 + f * 0.06, 0.8], pts, env });
  S.path({ ...opt, gain: g * 0.5, wave: 'sawtooth', lp: 1500, lpType: 'bandpass', lpQ: 2.5, am: [31, 0.7], pts, env }); // the throat's second voice
  S.burst({ ...opt, type: 'bandpass', f: 1100, q: 0.8, dur: d, attack: d * 0.15, gain: g * 0.22 });
}

// ---- Sorrel ----
/** her breath: 'gasp' (a hit: sharp, in), 'cry' (a hard hit), 'fall' (the last breath out), 'wake' (a long breath in) */
export function breath(S, o = {}) {
  const sh = o.shape || 'gasp', g = 0.05 * (o.gain ?? 1), at = o.at || 0;
  const opt = { bus: o.bus, wet: o.wet ?? 0.2, pan: o.pan, at };
  if (sh === 'wake') {
    S.burst({ ...opt, f: 900, f1: 2100, q: 0.9, dur: 1.3, attack: 0.9, gain: g * 0.9 });
    return S.burst({ ...opt, at: at + 1.45, f: 1500, f1: 800, q: 0.9, dur: 0.9, attack: 0.15, gain: g * 0.6 });
  }
  const d = sh === 'fall' ? 1.1 : sh === 'cry' ? 0.3 : 0.16;
  const f = sh === 'fall' ? 520 : sh === 'cry' ? 640 : 700;
  const pts = sh === 'fall' ? [[0, f * 1.2], [0.15, f * 1.3], [d, f * 0.55]] : [[0, f], [d * 0.3, f * 1.25], [d, f * 0.9]];
  S.path({ ...opt, gain: g * (sh === 'gasp' ? 0.5 : 0.9), wave: 'triangle', lp: 1250, lpType: 'bandpass', lpQ: 1.6, pts, env: [[0, 0], [0.02, 1], [d * 0.6, 0.7], [d, 0]] });
  S.burst({ ...opt, f: 1700, q: 0.9, dur: d, attack: 0.02, gain: g * (sh === 'gasp' ? 0.9 : 0.6) });
}
/** her heart, once: lub-dub */
export function heart(S, o = {}) {
  const g = 0.11 * (o.gain ?? 1), at = o.at || 0;
  S.tone({ bus: o.bus, wet: 0.05, at, f: 62, f1: 40, dur: 0.16, gain: g });
  S.tone({ bus: o.bus, wet: 0.05, at: at + 0.17, f: 54, f1: 36, dur: 0.2, gain: g * 0.75 });
}

// ---- wet things ----
/** a wet hit: o.size 0.3 (a spatter) .. 3 (a body bursting); o.drops little ones after it */
export function splat(S, o = {}) {
  const sz = o.size ?? 1, g = 0.07 * (o.gain ?? 1) * Math.min(2.2, 0.6 + 0.5 * sz), at = o.at || 0;
  const opt = { bus: o.bus, wet: o.wet ?? 0.15, pan: o.pan };
  S.burst({ ...opt, at, type: 'lowpass', f: 2600 / (0.7 + 0.3 * sz), f1: 420, q: 1.1, dur: 0.07 + 0.09 * sz, gain: g, pink: true });
  S.burst({ ...opt, at: at + 0.012, f: 1500 / (0.8 + 0.2 * sz), f1: 600, q: 1.6, dur: 0.05 + 0.05 * sz, gain: g * 0.7 });
  if (sz >= 1) S.tone({ ...opt, at, f: 150 / (0.6 + 0.4 * sz), f1: 52, dur: 0.1 + 0.07 * sz, gain: g * 0.9 });
  const n = o.drops ?? Math.round(2 + 2 * sz);
  for (let i = 0; i < n; i++) {
    const f = 500 + S.rnd() * 900;
    S.path({ ...opt, pan: (o.pan || 0) + (S.rnd() - 0.5) * 0.5, at: at + 0.08 + S.rnd() * (0.25 + 0.15 * sz), gain: g * 0.16, pts: [[0, f], [0.03, f * 0.6]], env: [[0, 0], [0.004, 1], [0.045, 0]] });
  }
}
/** a blade or a body through the air: o.f where it sits (a knife 2600, a cleaver 1100, a beetle 500), o.dur */
export function whoosh(S, o = {}) {
  const f = o.f ?? 1500, d = o.dur ?? 0.2, g = 0.05 * (o.gain ?? 1);
  S.burst({ bus: o.bus, wet: o.wet ?? 0.1, pan: o.pan, at: o.at, f: f * 0.6, f1: f * 1.5, glide: d * 0.6, q: 1.4, dur: d, attack: d * 0.4, gain: g });
}
export { MOTIF, PENTA_HZ, hz };
