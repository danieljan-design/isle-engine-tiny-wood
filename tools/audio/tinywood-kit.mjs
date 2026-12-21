// Tiny Wood's instruments (docs/tinywood/sound.md), played on top of the Crypt's session (tools/audio/crypt-kit.mjs:
// the same mix, reverb and master, so the four worlds sound like one family). All synthesised from a fixed seed, no
// samples. woodKit (the first, cozy score; its plucked string and flute are still used): a Karplus-Strong string (a
// harp), a music box, a soft flute, a clarinet, a bassoon, a seed-pod shaker, a wood tock.
// gloamKit (the dark score, Dec 8): bowed low strings from wavetables (sections, staccato, tremolo), a lone wordless
// voice, a low horn, a pedal drone whose every partial fits the loop exactly (so the seam is the same sound), war
// drums, an iron clank and dry ticks.
//
//   const k = session({ duration, seed }); const w = woodKit(k); const g = gloamKit(k);
//   w.pluck(buf, t, midi, gain, pan, { bright, t60, pos, damp });   w.flute(buf, t, seconds, midi, gain, pan, o)
//   g.bowed(buf, t0, t1, midi, gain, pan, { atk, rel, cut, voices, vib, trem, swell })
//   g.solo(buf, [[t, seconds, midi], ...], gain, pan, { vowel, port })   g.horn(buf, t0, t1, midi, gain, pan, o)
//   g.pedal(buf, [[midi, gain], ...], env, { loop })   g.drum(buf, t, gain, { size })   g.iron(buf, t, gain, pan, f)
//   g.tick(buf, t, gain, pan, f)
import { SR, hz, smooth, bump, AH } from './crypt-kit.mjs';

const TAU = Math.PI * 2;
const pan = (p) => [Math.cos((p + 1) * Math.PI / 4), Math.sin((p + 1) * Math.PI / 4)];

// A music box tine: a clear fundamental, a whisper of the octave, and the comb's two high inharmonic modes that give
// the tinkle and die almost at once. [ratio, level, seconds to fall to 1/e]
export const BOX = [[1, 1, 1.45], [2, 0.07, 0.7], [3, 0.025, 0.35], [6.27, 0.11, 0.13], [17.55, 0.03, 0.03]];
// a soft flute (recorder-like: strong fundamental, few harmonics), a clarinet (odd harmonics), a bassoon (the second
// harmonic strongest, like the Monastery's yeti reed)
export const FLUTE = [[1, 1], [2, 0.3], [3, 0.11], [4, 0.045], [5, 0.018]];
export const CLAR = [[1, 1], [2, 0.03], [3, 0.4], [4, 0.03], [5, 0.19], [6, 0.02], [7, 0.085], [9, 0.035], [11, 0.012]];
export const BASSOON = [[1, 0.6], [2, 1], [3, 0.6], [4, 0.36], [5, 0.2], [6, 0.09], [7, 0.04]];
const TOCK = [[1, 1, 0.045], [2.53, 0.4, 0.022], [4.6, 0.16, 0.011]];

export function woodKit(k) {
  const { N, rnd } = k;

  // a biquad band-pass over white noise (for breath), written into one channel pair with an envelope
  function breath(buf, t0, t1, fc, q, gAt, p = 0) {
    const [l, r] = buf;
    const [gl, gr] = pan(p);
    const w0 = TAU * Math.min(fc, SR * 0.45) / SR, al = Math.sin(w0) / (2 * q);
    const b0 = al / (1 + al), b2 = -al / (1 + al), a1 = -2 * Math.cos(w0) / (1 + al), a2 = (1 - al) / (1 + al);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = Math.max(0, Math.floor(t0 * SR)); i < Math.min(N, Math.ceil(t1 * SR)); i++) {
      const x = rnd() * 2 - 1;
      const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      const s = y * gAt(i / SR);
      l[i] += s * gl; r[i] += s * gr;
    }
  }

  /**
   * A plucked string (Karplus-Strong): a burst of noise, shaped by where it is plucked, circulating in a delay line one
   * period long that loses its highs a little every trip. bright 0..1 (the pick), t60 seconds to die away, pos the
   * pluck point (0.1 near the bridge, twangier; 0.3 rounder), damp 0.5 (nylon, dark) .. 0.2 (harp, ringing).
   */
  function pluck(buf, t0, m, gain, p = 0, { bright = 0.45, t60 = 2.6, pos = 0.2, damp = 0.5 } = {}) {
    const [l, r] = buf;
    const [gl, gr] = pan(p);
    const i0 = Math.max(0, Math.floor(t0 * SR));
    if (i0 >= N) return;
    const f = hz(m);
    // the loop: the oldest sample and the one after it, weighed by damp, so the filter takes `damp` samples off the
    // line's length; an allpass adds the fraction back (kept 0.1..1.1, where it is smooth)
    const D = SR / f + damp;
    const L = Math.max(2, Math.floor(D - 0.1)), frac = D - L;
    const C = (1 - frac) / (1 + frac); // a first-order allpass makes up the fraction (the string stays in tune)
    const rho = Math.pow(0.001, 1 / (f * t60));
    const line = new Float64Array(L);
    // the excitation: noise through a one-pole low-pass (the pick), less the same delayed by the pluck point (a comb)
    let lp = 0, mean = 0;
    const a = 0.08 + 0.85 * bright * bright;
    for (let i = 0; i < L; i++) { lp += a * ((rnd() * 2 - 1) - lp); line[i] = lp; mean += lp; }
    mean /= L;
    const P = Math.max(1, Math.round(pos * L));
    const ex = line.map((v) => v - mean);
    for (let i = 0; i < L; i++) line[i] = ex[i] - (i >= P ? ex[i - P] : 0);
    let pk = 0;
    for (let i = 0; i < L; i++) pk = Math.max(pk, Math.abs(line[i]));
    for (let i = 0; i < L; i++) line[i] /= pk || 1;
    let ptr = 0, apx = 0, apy = 0, out1 = 0;
    const len = Math.min(N - i0, Math.ceil(t60 * 1.15 * SR));
    const tail = Math.min(len, Math.round(0.05 * SR));
    // a gentle body: a one-pole low-pass on the output, darker for low notes
    const bodyA = 1 - Math.exp(-TAU * Math.min(9000, 1400 + 5200 * bright + f * 2) / SR);
    for (let n = 0; n < len; n++) {
      const cur = line[ptr];
      const nxt = line[ptr + 1 < L ? ptr + 1 : 0];
      const v = rho * ((1 - damp) * cur + damp * nxt);
      const ap = C * v + apx - C * apy;
      apx = v; apy = ap;
      line[ptr] = ap;
      ptr = ptr + 1 < L ? ptr + 1 : 0;
      out1 += bodyA * (cur - out1);
      let env = Math.min(1, n / 24);
      if (n > len - tail) env *= (len - n) / tail;
      const s = gain * out1 * env;
      l[i0 + n] += s * gl; r[i0 + n] += s * gr;
    }
  }

  /** a music box note: the tine, a faint pin click */
  function box(buf, t, m, gain, p = 0, ring = 1) {
    k.struck(buf, t, hz(m), BOX, gain, p, 0.22, ring);
    k.swish(buf, t, { dur: 0.01, atk: 0.0006, lo: 3500, hi: 9500, gain: gain * 0.08, p });
  }

  /** a breathy wind instrument: harmonics, a vibrato that comes in after the note does, breath noise, a soft chiff */
  function wind(buf, t0, dur, m, gain, p, harm, { atk = 0.07, rel = 0.2, vib = 0.0045, vibF = 5.0, air = 0.16, chiff = 0.25, scoop = 0.15 } = {}) {
    const f = hz(m);
    const t1 = t0 + dur;
    const vp = rnd() * TAU;
    const fAt = (t) => {
      const v = vib * smooth((t - t0 - 0.2) / 0.5) * Math.sin(TAU * vibF * t + vp);
      return f * (1 + v) * 2 ** (-scoop / 12 * (1 - smooth((t - t0) / 0.07)));
    };
    const gAt = (t) => gain * bump(t, t0, t1, atk, rel);
    k.glide(buf, t0, t1 + rel + 0.02, fAt, gAt, { harm, p, vib: [0, 0] });
    if (air > 0) breath(buf, t0, t1 + rel, f * 1.5, 1.6, (t) => gain * air * bump(t, t0, t1, atk * 0.8, rel), p);
    if (chiff > 0) breath(buf, t0, t0 + 0.09, f * 3, 2.2, (t) => gain * chiff * Math.exp(-(t - t0) / 0.02) * smooth((t - t0) / 0.004), p);
  }
  const flute = (buf, t0, dur, m, gain, p = 0, o = {}) => wind(buf, t0, dur, m, gain, p, FLUTE, o);
  const clarinet = (buf, t0, dur, m, gain, p = 0, o = {}) => wind(buf, t0, dur, m, gain, p, CLAR, { atk: 0.06, vib: 0.0022, vibF: 4.6, air: 0.07, chiff: 0.1, scoop: 0.1, ...o });
  const bassoon = (buf, t0, dur, m, gain, p = 0, o = {}) => wind(buf, t0, dur, m, gain, p, BASSOON, { atk: 0.04, rel: 0.12, vib: 0.002, air: 0.05, chiff: 0.08, scoop: 0.35, ...o });

  /** a dry seed pod shaken once */
  const shaker = (buf, t, gain, p = 0) => k.swish(buf, t, { dur: 0.055, atk: 0.01, lo: 4200, hi: 10500, gain, p });
  /** a soft hollow tock (a hazelnut shell, a twig) */
  const tock = (buf, t, gain, p = 0, f = 820) => k.struck(buf, t, f, TOCK, gain, p, 0, 1);

  return { pluck, box, flute, clarinet, bassoon, shaker, tock, breath };
}

// ---- the dark score's instruments ----
const TABLE = 2048;
/** one cycle of a tone made of harmonics: amp(h, hz) for every harmonic under `top` Hz (so nothing aliases) */
function cycle(f, top, amp, rnd) {
  const t = new Float64Array(TABLE + 1);
  let e = 0;
  for (let h = 1; h * f < top; h++) {
    const a = amp(h, h * f);
    if (a < 1e-4) continue;
    const ph = rnd() * TAU;
    for (let i = 0; i < TABLE; i++) t[i] += a * Math.sin(TAU * h * i / TABLE + ph);
    e += a * a / 2;
  }
  const n = 1 / Math.sqrt(e || 1);
  for (let i = 0; i < TABLE; i++) t[i] *= n;
  t[TABLE] = t[0];
  return t;
}
// a bowed string's body: two soft bumps (the wood) over a saw that loses its highs
const BODY = (x) => 1 + 0.8 * Math.exp(-(((x - 280) / 120) ** 2)) + 0.5 * Math.exp(-(((x - 520) / 180) ** 2));

export function gloamKit(k) {
  const { N, rnd } = k;
  const read = (tab, ph) => {
    const x = (ph - Math.floor(ph)) * TABLE, i = x | 0;
    return tab[i] + (tab[i + 1] - tab[i]) * (x - i);
  };

  /**
   * Bowed strings, a few players on one note: each a little out of tune and to one side, a slow vibrato that comes in
   * late. cut is where the highs fall away (dark celli 1400, violas 2600), trem = [Hz, depth] a bowed tremolo,
   * swell(t) an extra loudness curve. Short notes (atk 0.02, rel 0.1) are a staccato.
   */
  function bowed(buf, t0, t1, m, gain, p = 0, { atk = 0.6, rel = 0.9, cut = 1800, voices = 3, vib = 0.0035, vibF = 5.1, trem = null, swell = null, spread = 0.3, detune = 0.004, tilt = 1 } = {}) {
    const [l, r] = buf;
    const f0 = hz(m);
    const i0 = Math.max(0, Math.floor(t0 * SR)), i1 = Math.min(N, Math.ceil((t1 + rel) * SR));
    if (i1 <= i0) return;
    const tab = cycle(f0, Math.min(9000, cut * 3.2), (h, x) => BODY(x) / h ** tilt / (1 + (x / cut) ** 2), rnd);
    const g = gain / Math.sqrt(voices);
    for (let v = 0; v < voices; v++) {
      const f = f0 * (1 + (rnd() * 2 - 1) * detune);
      const [gl, gr] = pan(Math.max(-1, Math.min(1, p + (voices > 1 ? (v / (voices - 1) - 0.5) * 2 * spread : 0))));
      const vF = vibF * (0.9 + rnd() * 0.2), vP = rnd() * TAU, tP = rnd() * TAU;
      let ph = rnd();
      for (let i = i0; i < i1; i++) {
        const t = i / SR;
        const vi = vib * smooth((t - t0 - 0.35) / 0.7);
        ph += f * (1 + vi * Math.sin(TAU * vF * t + vP)) / SR;
        let e = smooth((t - t0) / atk) * (1 - smooth((t - t1) / rel));
        if (trem) e *= 1 - trem[1] * (0.5 + 0.5 * Math.sin(TAU * trem[0] * t + tP));
        if (swell) e *= swell(t);
        const s = g * e * read(tab, ph);
        l[i] += s * gl; r[i] += s * gr;
      }
    }
  }

  /**
   * A lone wordless voice: notes = [[t, seconds, midi], ...] sung in one breath when they touch (the pitch slides
   * from the last note over `port` seconds), each a set of harmonics weighed by a vowel, a vibrato that comes late.
   */
  function solo(buf, notes, gain, p = 0, { vowel = AH, vib = 0.0055, vibF = 5.2, port = 0.11, atk = 0.22, rel = 0.45, breath = 0.035, top = 3400 } = {}) {
    const [l, r] = buf;
    const [gl, gr] = pan(p);
    let last = null;
    for (const [t0, dur, m] of notes) {
      const f = hz(m), t1 = t0 + dur;
      const tied = last && Math.abs(last.t1 - t0) < 0.06;
      const from = tied ? last.f : f * 2 ** (-0.4 / 12);
      const a = tied ? 0.09 : atk, re = rel;
      const hs = [];
      for (let h = 1; h * f < top; h++) hs.push([h, vowel(h * f) / h ** 0.9]);
      const norm = 1 / Math.sqrt(hs.reduce((s, x) => s + x[1] * x[1], 0));
      const vP = rnd() * TAU;
      let ph = rnd() * TAU, lp1 = 0, lp2 = 0;
      const i0 = Math.max(0, Math.floor(t0 * SR)), i1 = Math.min(N, Math.ceil((t1 + re) * SR));
      const a1 = 1 - Math.exp(-TAU * 2600 / SR), a2 = 1 - Math.exp(-TAU * 700 / SR);
      for (let i = i0; i < i1; i++) {
        const t = i / SR;
        const sl = smooth((t - t0) / port);
        const fNow = from + (f - from) * sl;
        const vi = vib * smooth((t - t0 - (tied ? 0.1 : 0.45)) / 0.6);
        ph += TAU * fNow * (1 + vi * Math.sin(TAU * vibF * t + vP)) / SR;
        let s = 0;
        for (const [h, am] of hs) s += am * Math.sin(h * ph);
        const e = smooth((t - t0) / a) * (1 - smooth((t - (tied ? t1 - 0.02 : t1)) / re));
        const n = rnd() * 2 - 1;
        lp1 += a1 * (n - lp1); lp2 += a2 * (lp1 - lp2);
        s = gain * e * (s * norm + breath * 6 * (lp1 - lp2));
        l[i] += s * gl; r[i] += s * gr;
      }
      last = { t1, f };
    }
  }

  /** a low horn: dark at the start of the note, brassier as it swells (two wavetables, crossed by loudness) */
  function horn(buf, t0, t1, m, gain, p = 0, { atk = 0.35, rel = 0.5, bright = 0.6, growl = 0, vib = 0.002 } = {}) {
    const [l, r] = buf;
    const [gl, gr] = pan(p);
    const f = hz(m);
    const dark = cycle(f, 1500, (h, x) => 1 / h ** 1.5 / (1 + (x / 420) ** 2), rnd);
    const brass = cycle(f, 4200, (h, x) => 1 / h ** 0.75 / (1 + (x / 1500) ** 3), rnd);
    let ph = rnd();
    const vP = rnd() * TAU;
    const i0 = Math.max(0, Math.floor(t0 * SR)), i1 = Math.min(N, Math.ceil((t1 + rel) * SR));
    for (let i = i0; i < i1; i++) {
      const t = i / SR;
      const e = smooth((t - t0) / atk) * (1 - smooth((t - t1) / rel));
      ph += f * (1 + vib * smooth((t - t0 - 0.3) / 0.5) * Math.sin(TAU * 4.6 * t + vP)) * 2 ** (-0.25 / 12 * (1 - smooth((t - t0) / 0.08))) / SR;
      const b = Math.min(1, bright * e * e);
      let s = (1 - b) * read(dark, ph) + b * read(brass, ph);
      if (growl) s *= 1 - growl * (0.5 + 0.5 * Math.sin(TAU * 27 * t));
      s *= gain * e;
      l[i] += s * gl; r[i] += s * gr;
    }
  }

  /**
   * The pedal: low voices that never stop. With `loop` (seconds) every partial and every slow swell is moved to the
   * nearest whole number of cycles in the loop, so the sound at t and at t + loop is the same sample for sample and a
   * linear crossfade over the seam changes nothing. env(t) is its loudness.
   */
  function pedal(buf, voices, env, { loop = 0, top = 520, cut = 200, spread = 0.6 } = {}) {
    const [l, r] = buf;
    const q = (f) => (loop ? Math.max(1, Math.round(f * loop)) / loop : f);
    for (const [m, g] of voices) {
      for (const det of [-0.0021, 0.0005, 0.0026]) {
        const f = hz(m) * (1 + det);
        const [gl, gr] = pan((rnd() * 2 - 1) * spread);
        const lfoF = q(0.06 + rnd() * 0.07), lfoP = rnd() * TAU;
        const hs = [];
        for (let h = 1; h * f < top; h++) hs.push([q(h * f), (1 / h) / (1 + (h * f / cut) ** 2), rnd() * TAU]);
        for (let i = 0; i < N; i++) {
          const t = i / SR;
          const e = env(t);
          if (e <= 0) continue;
          let s = 0;
          for (const [fh, a, ph] of hs) s += a * Math.sin(TAU * fh * t + ph);
          s *= g * e * (0.76 + 0.24 * Math.sin(TAU * lfoF * t + lfoP));
          l[i] += s * gl; r[i] += s * gr;
        }
      }
    }
  }

  /** a war drum: size 1 the great drum (low, long), 0.5 a hide tom, 0.2 a small frame drum (the Crypt's boom, placed) */
  function drum(buf, t0, gain, { size = 1, p = 0 } = {}) {
    const [l, r] = buf;
    const [gl, gr] = pan(p);
    const f1 = 44 + 70 * (1 - size), f0 = f1 * (1.9 + 0.5 * size);
    const drop = 0.035 + 0.04 * size, tau = 0.16 + 0.42 * size, noise = 0.22 + 0.2 * (1 - size), noiseTau = 0.05 + 0.08 * size;
    const a = 1 - Math.exp(-TAU * (500 + 900 * (1 - size)) / SR);
    const i0 = Math.max(0, Math.floor(t0 * SR));
    if (i0 >= N) return;
    let ph = 0, lp = 0, lp2 = 0;
    const len = Math.min(N - i0, Math.ceil(tau * 7 * SR));
    for (let n = 0; n < len; n++) {
      const t = n / SR;
      ph += TAU * (f1 + (f0 - f1) * Math.exp(-t / drop)) / SR;
      lp += a * ((rnd() * 2 - 1) - lp); lp2 += a * (lp - lp2);
      const s = gain * Math.SQRT2 * Math.min(1, t / 0.004) * (Math.sin(ph) * Math.exp(-t / tau) + noise * 3 * lp2 * Math.exp(-t / noiseTau));
      l[i0 + n] += s * gl; r[i0 + n] += s * gr;
    }
  }
  /** a blow on cold iron (a jaw, a blade's flat): partials that do not line up, short */
  const IRON = [[1, 1, 0.22], [1.52, 0.7, 0.16], [2.41, 0.6, 0.12], [3.77, 0.35, 0.07], [5.9, 0.2, 0.04]];
  const iron = (buf, t, gain, p = 0, f = 620) => k.struck(buf, t, f, IRON, gain, p, 2.5, 1);
  /** a dry tick (a leg on bark, the wood of a bow on a string) */
  const TICK = [[1, 1, 0.012], [2.3, 0.5, 0.007], [4.1, 0.25, 0.004]];
  const tick = (buf, t, gain, p = 0, f = 2400) => k.struck(buf, t, f, TICK, gain, p, 0, 1);

  return { bowed, solo, horn, pedal, drum, iron, tick };
}
