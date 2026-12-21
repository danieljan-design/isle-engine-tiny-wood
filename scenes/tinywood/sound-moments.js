// Tiny Wood's Easter egg moments, the dark wood's thirteen (sound-fx.js voices 'egg-moment' { id, what, x, y, z }
// through these; docs/tinywood/eggs.md): eggs.js raises one for each step of an egg and each step is voiced. With no
// `what` (a test, or an egg that sends just one) the egg's main sound plays. An id that is not here plays the small
// "found" chime once, and nothing for its steps.
import * as calls from './sound-calls.js';
import { PENTA_HZ, MOTIF, hz } from './sound-notes.js';

export function makeMoments(S, { music, every, v, fight }) {
  const pan = (e, spread) => S.panOf(e, spread);
  const low = (i, g, t = 0, o = {}) => S.box(PENTA_HZ[Math.max(0, Math.min(PENTA_HZ.length - 1, i))] / 2, g, t, { bus: 'chime', wet: 0.5, ...o });
  const MOMENT = {
    call(e) {
      // the old call: the cracked bell on the stump top, and the wood's lanterns answering from far off
      if (e.what === 'answer') {
        music.duck(0.5, 7);
        [[57, 0], [62, 0.9], [65, 1.7], [62, 3.1]].forEach(([m, t], i) => fight.bell(hz(m), 0.022 - 0.003 * i, 5, t, { wet: 0.9, dry: 0.5, pan: i % 2 ? 0.5 : -0.5 }));
        return void S.burst({ bus: 'chime', type: 'lowpass', f: 300, f1: 900, q: 0.7, dur: 5, attack: 2.2, gain: 0.03, pink: true, wet: 0.5 });
      }
      const n = Math.max(1, Math.min(3, e.n ?? 1));
      fight.bell(hz(62) * 0.985, 0.03 + 0.012 * n, 3.6, 0, { pan: pan(e) });
      S.tone({ bus: 'chime', f: hz(62) * 1.41, dur: 0.5, gain: 0.012, wave: 'triangle', wet: 0.4 }); // the crack in it
    },
    mark(e) {
      // the wardens' mark: the bullseye, then six dead archers loose a volley nobody can hear, quite
      if (e.what === 'bullseye') {
        fight.thud({ bus: 'chime', pan: pan(e), size: 0.8 });
        return void fight.bell(hz(50), 0.03, 4, 0.05);
      }
      music.duck(0.5, 6);
      for (let i = 0; i < 6; i++) S.burst({ bus: 'chime', wet: 0.7, pan: -0.75 + i * 0.3, at: i * 0.07, f: 2800, f1: 1500, q: 2, dur: 0.7, attack: 0.08, gain: 0.014 });
      [62, 69, 74].forEach((m, i) => S.tone({ bus: 'chime', f: hz(m), dur: 4, attack: 1.2, gain: 0.008, wet: 0.8, vib: [4.5, 0.004], at: i * 0.2 }));
    },
    longshot(e) {
      // the long shot: the arrow's whistle the whole way across the wood, and the far beacon catching
      if (e.what === 'lit') {
        fight.ignite({ bus: 'chime', size: 1.6, gain: 0.6, wet: 0.7 });
        return void fight.bell(hz(69), 0.03, 5, 0.3, { wet: 0.9, dry: 0.5 });
      }
      music.duck(0.5, 6);
      S.burst({ bus: 'chime', wet: 0.3, f: 3300, f1: 2300, q: 2.4, dur: 5, attack: 0.3, hold: 3, gain: 0.03, am: [7, 0.3] });
      S.burst({ bus: 'chime', wet: 0.2, type: 'lowpass', f: 500, f1: 900, q: 0.7, dur: 5, attack: 1, hold: 2.5, gain: 0.04, pink: true });
    },
    sneak(e) {
      // the hanged sneak: cut down he drops, tears the web off and runs; shot, he only swings
      const p = pan(e);
      if (e.what === 'cut') return void fight.twang({ bus: 'chime', pan: p, f: 310, gain: 0.9, dur: 0.4 });
      if (e.what === 'land') {
        fight.thud({ bus: 'chime', pan: p, size: 1 });
        return void calls.grunt(S, { bus: 'chime', pan: p, f: 150, shape: 'pain', at: 0.08 });
      }
      if (e.what === 'shed') {
        S.burst({ bus: 'chime', pan: p, f: 2800, f1: 1100, q: 1.3, dur: 0.5, gain: 0.07, am: [41, 0.85] });
        return void calls.skitter(S, { bus: 'chime', pan: p, n: 9, gap: 0.09, f: 900, at: 0.5, sweep: 0.8 });
      }
      calls.splat(S, { bus: 'chime', pan: p, size: 0.8 });
      calls.creak(S, { bus: 'chime', pan: p, kind: 'wood', pitch: 1.5, gain: 1.4, at: 0.3 });
    },
    puffball(e) {
      // the spores drifting out over every web in the wood
      S.burst({ bus: 'chime', pan: pan(e), wet: 0.6, f: 4200, f1: 2600, q: 0.7, dur: 6, attack: 1.2, hold: 2, gain: 0.014 });
      [8, 6, 5, 3, 2].forEach((i, j) => low(i, 0.014, 0.6 + j * 0.7, { pan: Math.sin(j * 1.7) * 0.5, wet: 0.7 }));
    },
    holdstill(e) {
      // Pip with a berry on his head
      const p = pan(e);
      if (e.what === 'ready') return void S.tone({ bus: 'chime', pan: p, f: 660, f1: 620, dur: 0.5, attack: 0.1, gain: 0.012, wave: 'triangle', wet: 0.2 });
      if (e.what === 'hat') {
        S.burst({ bus: 'chime', pan: p, f: 1500, f1: 700, q: 1, dur: 0.15, gain: 0.06 });
        return void [1.26, 1].forEach((r, i) => S.tone({ bus: 'chime', pan: p, at: 0.25 + i * 0.13, f: 700 * r, dur: 0.1, gain: 0.02, wave: 'triangle', lp: 1800 }));
      }
      calls.splat(S, { bus: 'chime', pan: p, size: 0.4, drops: 3 });
      [1, 1.19, 1.5, 1.33, 1.5].forEach((r, i) => S.tone({ bus: 'chime', pan: p, at: 0.3 + i * 0.09, f: 720 * r * v(0.03), dur: 0.07, gain: 0.02, wave: 'triangle', lp: 1900 }));
    },
    nursery(e) {
      // all seven sacs burnt: one long hiss, the lair's own glow going out
      music.duck(0.45, 6);
      calls.hiss(S, { bus: 'chime', pan: pan(e), size: 3, dur: 3.5, gain: 1.4, wet: 0.5 });
      S.tone({ bus: 'chime', f: 110, f1: 55, dur: 4, attack: 0.4, hold: 1, gain: 0.05, wet: 0.5 });
      for (let i = 0; i < 10; i++) S.burst({ bus: 'chime', pan: S.rnd() - 0.5, at: 0.5 + S.rnd() * 3, f: 2000 + S.rnd() * 1500, q: 4, dur: 0.015, gain: 0.03 });
    },
    totems(e) {
      // the eighth totem down: the Ashmaw banner at the camp tears and falls, and a horn answers from nowhere
      if (e.what === 'knock') return;
      for (let i = 0; i < 4; i++) S.burst({ bus: 'chime', pan: pan(e), at: i * 0.22, type: 'lowpass', f: 900, f1: 400, q: 0.8, dur: 0.2, attack: 0.03, gain: 0.05 });
      fight.thud({ bus: 'chime', pan: pan(e), size: 1.2, at: 1 });
      fight.horn({ far: true, gain: 0.5, at: 1.8, pitch: 0.94 });
    },
    crown(e) {
      // the drowned crown: it comes up out of the Black Mere, looks at her, and goes back
      const p = pan(e);
      if (e.what === 'sink') {
        for (let i = 0; i < 7; i++) S.path({ bus: 'chime', pan: p, wet: 0.4, at: i * 0.16 * v(0.3), gain: 0.02, pts: [[0, 300 + S.rnd() * 300], [0.06, 700]], env: [[0, 0], [0.006, 1], [0.08, 0]] });
        return void S.tone({ bus: 'chime', pan: p, f: hz(57), f1: hz(50), dur: 3, attack: 0.3, gain: 0.02, wet: 0.7 });
      }
      music.duck(0.4, 8);
      S.burst({ bus: 'chime', pan: p, wet: 0.3, f: 500, f1: 1700, q: 0.8, dur: 1.4, attack: 0.5, gain: 0.06 });
      fight.bell(hz(50), 0.04, 6, 0.8, { wet: 0.7 });
      S.tone({ bus: 'chime', f: hz(86), dur: 5, attack: 1.5, hold: 1.5, gain: 0.006, vib: [5, 0.005], wet: 0.8, at: 1 });
      S.tone({ bus: 'chime', f: hz(87), dur: 5, attack: 2, hold: 1.2, gain: 0.004, wet: 0.8, at: 1.2 });
    },
    last(e) {
      // the last lantern: it only swings. She lowers the bow, and the wood's call is played once, very softly
      if (e.what === 'swing') {
        S.ring(1568, 0.016, 1.2, 0, [1, 2.4, 3.9], { bus: 'chime', pan: pan(e), wet: 0.6 });
        return void calls.creak(S, { bus: 'chime', kind: 'wood', pitch: 2.2, gain: 0.8, at: 0.3, pan: pan(e) });
      }
      music.duck(0.3, 7);
      MOTIF.forEach((m, j) => S.pluck(hz(m), 0.045, 0.3 + j * 0.9, { bus: 'chime', dur: 2.4, wet: 0.6 }));
    },
    toll(e) {
      // Old Toad's toll: the eye, his tongue, and a verse in four slow croaks
      const p = pan(e, 20) * 0.5;
      if (e.what === 'eye') return void calls.splat(S, { bus: 'chime', pan: p, size: 0.5, drops: 2 });
      if (e.what === 'take') {
        S.path({ bus: 'chime', pan: p, gain: 0.03, wave: 'triangle', pts: [[0, 300], [0.08, 800]], env: [[0, 0], [0.006, 1], [0.08, 0]] });
        return void S.tone({ bus: 'chime', pan: p, at: 0.1, f: 170, f1: 80, dur: 0.16, gain: 0.07 });
      }
      music.duck(0.4, 7);
      [[38, 0, 0.9], [41, 1.2, 0.9], [36, 2.4, 0.9], [33, 3.6, 1.6]].forEach(([m, t, d]) => calls.toadCroak(S, { bus: 'chime', m, at: t, dur: d, pan: p, gain: 1.2 }));
    },
    ring(e) {
      // the Moon Ring at midnight: four lights rise from the wardens' graves and walk to a cache; a white quiver
      const p = pan(e);
      if (e.what === 'rise') {
        music.duck(0.4, 9);
        return void [62, 69, 65, 74].forEach((m, i) => fight.bell(hz(m), 0.018, 5, i * 0.8, { wet: 0.8, pan: (i - 1.5) * 0.4 }));
      }
      if (e.what === 'wait') return void S.tone({ bus: 'chime', f: hz(50), dur: 4, attack: 1.5, hold: 1, gain: 0.014, wet: 0.7, vib: [3, 0.003] });
      if (e.what === 'dig') {
        for (let i = 0; i < 3; i++) S.burst({ bus: 'chime', pan: p, at: i * 0.45, type: 'lowpass', f: 700, f1: 1400, q: 1, dur: 0.25, attack: 0.05, gain: 0.08, pink: true });
        return;
      }
      S.ring(hz(86), 0.02, 3, 0, [1, 2.4, 3.9, 5.6], { bus: 'chime', wet: 0.7 });
      [3, 5, 7, 9].forEach((i, j) => low(i, 0.018, 0.25 + j * 0.16, { wet: 0.6 }));
    },
    crow(e) {
      // the crow's gift: it feeds, flies to the fallen warden and waits; the white arrow
      const p = pan(e, 20);
      if (e.what === 'land') {
        calls.bigWings(S, { n: 2, gain: 0.5, pan: p, bus: 'chime' });
        return void calls.caw(S, { bus: 'chime', pan: p, n: 1, at: 1 });
      }
      if (e.what === 'rise') return void calls.bigWings(S, { n: 4, gap: 0.4, fade: true, gain: 0.5, pan: p, bus: 'chime' });
      if (e.what === 'perch') return void calls.caw(S, { bus: 'chime', pan: p, n: 2 });
      S.ring(hz(81), 0.02, 2.4, 0, [1, 2.4, 3.9, 5.6], { bus: 'chime', wet: 0.7 });
      calls.bigWings(S, { n: 3, gap: 0.45, fade: true, gain: 0.4, pan: p, bus: 'chime', at: 0.6 });
    },
    found() {
      if (!every('found', 1.5)) return;
      [5, 3, 0].forEach((i, j) => low(i, 0.022, j * 0.14, { wet: 0.6 }));
    },
  };
  return MOMENT;
}
