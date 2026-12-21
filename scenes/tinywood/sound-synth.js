// Tiny Wood's synth (sound.js builds one on the live AudioContext; sound-check.js builds one on an OfflineAudioContext
// to meter what it plays): the buses, a reverb for the wood at night, the noise every burst is cut from, and the
// voices every sound effect is made of. Everything is made on the spot from oscillators and noise, no files.
//
//   master <- music (loops, cue) | ambience (duck, tone) | effects (tone) | the reverb's return
//   S.burst(o)  filtered noise: { at, dur, f, f1, q, type, gain, attack, wet, pan, bus }
//   S.tone(o)   an oscillator:  { at, dur, f, f1, glide, wave, gain, attack, hold, wet, pan, bus, vib: [Hz, depth], lp }
//   S.path(o)   a tone along a pitch path: { at, pts: [[t, Hz], ...], gain, env: [[t, 0..1], ...], wave, lp, wet, pan, bus }
//   S.box(f, gain, at, o)   a music box note       S.ring(f, gain, dur, at, ratios, o)  a struck bit of metal or glass
//   S.pluck(f, gain, at, o) a soft plucked note    S.near(e) 0..1 by distance from the ear    S.panOf(e) -1..1
// `bus` is 'fx' (the default), 'amb' (birds, rain, thunder: ducked with the ambience, muffled under water) or 'chime'
// (the big moments: a boss's roar, the horn, a beacon's bell, the story's and the eggs': never ducked or muffled).
//
// withTrim(S, get) is the same synth with every voice's loudness scaled by get() (sound-fx.js sets the scale per
// event from its level table, so the mix is set in one place, by the meters).
export function withTrim(S, get) {
  return {
    ...S,
    burst: (o) => S.burst({ ...o, gain: (o.gain ?? 0.2) * get() }),
    tone: (o) => S.tone({ ...o, gain: (o.gain ?? 0.1) * get() }),
    path: (o) => S.path({ ...o, gain: (o.gain ?? 0.05) * get() }),
    ring: (f, g, ...rest) => S.ring(f, g * get(), ...rest),
    box: (f, g, ...rest) => S.box(f, g * get(), ...rest),
    pluck: (f, g, ...rest) => S.pluck(f, g * get(), ...rest),
  };
}
export function makeSynth(ac, { seed = 20261124 } = {}) {
  const SR = ac.sampleRate;
  const nyq = (f) => Math.min(Math.max(f, 10), SR / 2 - 200);
  let s = seed;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  const gainNode = (v, to) => {
    const g = ac.createGain();
    g.gain.value = v;
    if (to) g.connect(to);
    return g;
  };

  // ---- the buses ----
  const out = gainNode(0);
  // a safety ceiling only: everything is mixed well under it (sound-check.js meters it)
  const limit = ac.createDynamicsCompressor();
  limit.threshold.value = -3;
  limit.knee.value = 2;
  limit.ratio.value = 12;
  limit.attack.value = 0.002;
  limit.release.value = 0.2;
  out.connect(limit);
  // (the ceiling adds its own make-up gain, about 1.3 dB: taken off again here, so the worst case keeps its headroom)
  const top = ac.createGain();
  top.gain.value = 0.86;
  limit.connect(top);
  top.connect(ac.destination);
  const music = gainNode(0.5, out);
  const musicDuck = gainNode(1, music);
  const loops = gainNode(1, musicDuck);
  const cue = gainNode(1, musicDuck);
  const ambTone = ac.createBiquadFilter();
  ambTone.type = 'lowpass';
  ambTone.frequency.value = nyq(20000);
  ambTone.Q.value = 0.5;
  ambTone.connect(out);
  const ambDuck = gainNode(1, ambTone);
  const amb = gainNode(0.8, ambDuck);
  const fxTone = ac.createBiquadFilter();
  fxTone.type = 'lowpass';
  fxTone.frequency.value = nyq(20000);
  fxTone.Q.value = 0.5;
  fxTone.connect(out);
  const fx = gainNode(0.8, fxTone);
  // the big moments: never ducked or muffled
  const chime = gainNode(0.8, out);

  // ---- noise: white for bursts, pink-ish for the beds ----
  const noise = ac.createBuffer(1, SR * 2, SR);
  const pink = ac.createBuffer(1, SR * 4, SR);
  {
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    const p = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, pk = 0;
    for (let i = 0; i < p.length; i++) {
      const w = rnd() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      p[i] = b0 + b1 + b2 + w * 0.1848;
      pk = Math.max(pk, Math.abs(p[i]));
    }
    // a seamless loop: cross the last 50 ms into the first
    const x = Math.round(SR * 0.05);
    for (let i = 0; i < x; i++) {
      const k = i / x;
      p[i] = p[i] * k + p[p.length - x + i] * (1 - k);
    }
    for (let i = 0; i < p.length; i++) p[i] /= pk;
  }

  // ---- the reverb: the wood at night, a soft tail that darkens as it dies, a few early trunks ----
  const tail = ac.createBuffer(2, Math.round(SR * 2.2), SR);
  for (let c = 0; c < 2; c++) {
    const t = tail.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < t.length; i++) {
      const sec = i / SR;
      const a = 0.85 * Math.exp(-sec / 0.55) + 0.06; // darker as it goes
      lp += a * (rnd() * 2 - 1 - lp);
      t[i] = lp * Math.exp(-sec / 0.42) * (sec < 0.012 ? 0 : 1);
    }
    for (let e = 0; e < 7; e++) {
      const i = Math.round(SR * (0.013 + rnd() * 0.07));
      t[i] += (rnd() < 0.5 ? -1 : 1) * (0.5 - e * 0.05);
    }
  }
  const conv = ac.createConvolver();
  conv.buffer = tail;
  const wetIn = gainNode(1);
  wetIn.connect(conv);
  const wetOut = gainNode(0.55, out);
  conv.connect(wetOut);
  // the ambience's own send, so the duck and the underwater muffle reach its tail too
  const ambWetIn = gainNode(1);
  const ambConv = ac.createConvolver();
  ambConv.buffer = tail;
  ambWetIn.connect(ambConv);
  ambConv.connect(gainNode(0.6, ambDuck));

  const ear = { x: 0, z: 0, rx: 1, rz: 0, scale: 11, far: 55 };
  /** how loud an event at (x, z) is here: 1 beside the ear, half at `scale` m, 0 past `far`; 1 if it has no place */
  function near(e, scale = ear.scale, far = ear.far) {
    if (!(e && Number.isFinite(e.x) && Number.isFinite(e.z))) return 1;
    const d = Math.hypot(e.x - ear.x, e.z - ear.z);
    return d > far ? 0 : 1 / (1 + (d / scale) ** 2);
  }
  /** left and right on the screen: -1 .. 1 */
  function panOf(e, spread = 14) {
    if (!(e && Number.isFinite(e.x) && Number.isFinite(e.z))) return 0;
    const v = ((e.x - ear.x) * ear.rx + (e.z - ear.z) * ear.rz) / spread;
    return Math.max(-0.85, Math.min(0.85, v));
  }

  /** route a voice: dry to its bus (through a panner), a share to the reverb */
  function send(node, o) {
    const bus = o.bus === 'amb' ? amb : o.bus === 'chime' ? chime : o.bus === 'music' ? cue : fx;
    let head = node;
    if (o.pan && ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, o.pan));
      node.connect(p);
      head = p;
    }
    if (o.dry !== 0) {
      if (o.dry !== undefined && o.dry !== 1) head.connect(gainNode(o.dry, bus));
      else head.connect(bus);
    }
    const wet = o.wet ?? 0.15;
    if (wet > 0) head.connect(gainNode(wet, o.bus === 'amb' ? ambWetIn : wetIn));
  }
  const T = (o) => ac.currentTime + (o.at || 0);

  function burst(o) {
    const t = T(o), dur = o.dur || 0.1;
    const src = ac.createBufferSource();
    src.buffer = o.pink ? pink : noise;
    src.loop = true;
    const fl = ac.createBiquadFilter();
    fl.type = o.type || 'bandpass';
    fl.frequency.setValueAtTime(nyq(o.f || 1000), t);
    if (o.f1) fl.frequency.exponentialRampToValueAtTime(nyq(o.f1), t + (o.glide || dur));
    fl.Q.value = o.q ?? 1;
    const g = ac.createGain();
    const atk = o.attack ?? 0.004;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.gain ?? 0.2, t + atk);
    if (o.hold) g.gain.setValueAtTime(o.gain ?? 0.2, t + atk + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0003, t + dur);
    src.connect(fl);
    if (o.am) {
      // a flutter (a hiss, a whirr of wings): the loudness shivers at am[0] Hz by am[1]
      const lfo = ac.createOscillator();
      lfo.frequency.value = o.am[0];
      const amG = gainNode(1 - o.am[1] / 2);
      const d = gainNode(o.am[1] / 2);
      lfo.connect(d);
      d.connect(amG.gain);
      fl.connect(amG);
      amG.connect(g);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    } else fl.connect(g);
    send(g, o);
    src.start(t, rnd() * 1.5);
    src.stop(t + dur + 0.05);
    return g;
  }
  function tone(o) {
    const t = T(o), dur = o.dur || 0.2;
    const osc = ac.createOscillator();
    osc.type = o.wave || 'sine';
    osc.frequency.setValueAtTime(nyq(o.f), t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(nyq(o.f1), t + (o.glide || dur));
    let head = osc;
    if (o.vib) {
      const lfo = ac.createOscillator();
      lfo.frequency.value = o.vib[0];
      const d = gainNode(o.f * o.vib[1]);
      lfo.connect(d);
      d.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    if (o.lp) {
      const fl = ac.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = nyq(o.lp);
      fl.Q.value = o.lpQ ?? 0.7;
      osc.connect(fl);
      head = fl;
    }
    const g = ac.createGain();
    const atk = o.attack ?? 0.004;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.gain ?? 0.1, t + atk);
    if (o.hold) g.gain.setValueAtTime(o.gain ?? 0.1, t + atk + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0003, t + dur);
    head.connect(g);
    send(g, o);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    return g;
  }
  /** a tone that follows a pitch path and a loudness path (voices, creaks, the horn) */
  function path(o) {
    const t = T(o);
    const pts = o.pts;
    const end = Math.max(pts[pts.length - 1][0], o.env ? o.env[o.env.length - 1][0] : 0);
    const osc = ac.createOscillator();
    osc.type = o.wave || 'sine';
    osc.frequency.setValueAtTime(nyq(pts[0][1]), t);
    for (let i = 1; i < pts.length; i++) osc.frequency.linearRampToValueAtTime(nyq(pts[i][1]), t + pts[i][0]);
    let head = osc;
    if (o.lp) {
      const fl = ac.createBiquadFilter();
      fl.type = o.lpType || 'lowpass';
      fl.frequency.value = nyq(o.lp);
      fl.Q.value = o.lpQ ?? 0.7;
      osc.connect(fl);
      head = fl;
    }
    const g = ac.createGain();
    const env = o.env || [[0, 0], [0.01, 1], [end, 0]];
    g.gain.setValueAtTime(0, t);
    for (const [et, v] of env) g.gain.linearRampToValueAtTime((o.gain ?? 0.05) * v, t + Math.max(0.001, et));
    if (o.am) {
      // a flutter: the loudness shivers at am[0] Hz by am[1]
      const lfo = ac.createOscillator();
      lfo.frequency.value = o.am[0];
      const amG = gainNode(1 - o.am[1] / 2);
      const d = gainNode(o.am[1] / 2);
      lfo.connect(d);
      d.connect(amG.gain);
      head.connect(amG);
      head = amG;
      lfo.start(t);
      lfo.stop(t + end + 0.05);
    }
    head.connect(g);
    send(g, o);
    osc.start(t);
    osc.stop(t + end + 0.05);
    return g;
  }
  /** a struck bit of metal or glass: partials that do not line up */
  function ring(f, gain, dur, at = 0, ratios = [1, 2.76, 5.4, 8.9], o = {}) {
    ratios.forEach((r, i) => tone({ ...o, at, f: nyq(f * r), dur: dur / (1 + i * 0.7), gain: gain / (1 + i * 1.3), wet: o.wet ?? 0.4 }));
  }
  /** a small struck chime: the fundamental and its tinkle */
  function box(f, gain, at = 0, o = {}) {
    tone({ ...o, at, f, dur: o.dur ?? 1.6, gain, wet: o.wet ?? 0.35 });
    tone({ ...o, at, f: nyq(f * 6.27), dur: 0.16, gain: gain * 0.14, wet: o.wet ?? 0.35 });
  }
  /** a soft plucked note (a seed pod, a strand): a triangle through a closing low-pass */
  function pluck(f, gain, at = 0, o = {}) {
    const t = ac.currentTime + at, dur = o.dur ?? 0.7;
    const osc = ac.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = nyq(f);
    const fl = ac.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.setValueAtTime(nyq(f * 6), t);
    fl.frequency.exponentialRampToValueAtTime(nyq(f * 1.2), t + dur * 0.6);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0003, t + dur);
    osc.connect(fl);
    fl.connect(g);
    send(g, { wet: 0.3, ...o });
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
  /** a looping bed of noise through a filter, its gain at 0 (the caller drives g.gain) */
  function bed({ f = 800, q = 0.7, type = 'bandpass', bus = 'amb', usePink = true, wet = 0, pan = 0, flicker = null } = {}) {
    const src = ac.createBufferSource();
    src.buffer = usePink ? pink : noise;
    src.loop = true;
    const fl = ac.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = nyq(f);
    fl.Q.value = q;
    const g = gainNode(0);
    src.connect(fl);
    if (flicker) {
      // leaves and water: the bed's loudness flutters (flicker = { rate, depth, base })
      const am = gainNode(flicker.base ?? 0.3);
      flutter(am, flicker);
      fl.connect(am);
      am.connect(g);
    } else fl.connect(g);
    send(g, { bus, wet, pan });
    src.start(0, rnd() * 3);
    return { src, f: fl, g };
  }
  /** an amplitude that flutters like leaves or water: noise through a low-pass, rectified, into a gain's gain */
  function flutter(target, { rate = 7, depth = 1, base = 0.3 } = {}) {
    const src = ac.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const fl = ac.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = rate;
    fl.Q.value = 0.6;
    const sh = ac.createWaveShaper();
    const n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) curve[i] = Math.abs((i / (n - 1)) * 2 - 1);
    sh.curve = curve;
    // white noise low-passed to a few hertz is small: lift it to about 0.5 RMS before the rectifier
    const lift = gainNode(0.87 * Math.sqrt(SR / (Math.PI * rate)));
    const d = gainNode(depth);
    target.gain.value = base;
    src.connect(fl);
    fl.connect(lift);
    lift.connect(sh);
    sh.connect(d);
    d.connect(target.gain);
    src.start(0, rnd() * 1.5);
    return d;
  }

  return {
    ac, SR, rnd, nyq, ear, near, panOf, send, burst, tone, path, ring, box, pluck, bed, flutter, gainNode,
    out, limit, top, music, musicDuck, loops, cue, amb, ambDuck, ambTone, fx, fxTone, chime, wetIn, wetOut, noise, pink,
  };
}
