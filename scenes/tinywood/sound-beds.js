// Tiny Wood's ambience, the dark wood (sound.js runs it ten times a second). A wood that is dead quiet: wind in the
// canopy that comes and goes (low and slow, more up high and in storms), a thin hiss of dead leaves, and far apart,
// things: a howl, a branch giving way, legs crossing overhead, a trunk groaning, an Ashmaw drum while Skarn lives, a
// crow, an owl. Webs creak under their own weight (most near the Shroud and the lair). Fires crackle by distance (the
// Ashmaw camp fire is the big one; it is silent once Skarn is dead or it is out). The lair: drips, a low breath of
// cold air, and Old Mother Silk breathing while she sleeps. Rain, thunder, the mere's lapping, the trickle and the
// bluebottles over the carrion are as they were. Sorrel's own: her heart when she is nearly dead, the air under her
// glide. By day (free play, or after the dawn) a few birds far up, a chorus at the true dawn; never in the long night.
//
// Sound zones (world.zones, { kind, pos, r, gain }): 'pond' and 'river' (water) and 'buzz' (life, the bluebottle).
// Each is heard at its gain inside r, half at r, gone by 1.8 r.
import * as calls from './sound-calls.js';

const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const zoneK = (d, r) => (d < r ? 1 - 0.5 * sm(d / r) : 0.5 * (1 - sm((d - r) / (r * 0.8))));
/** where the webs hang thickest, and the lair (lowlands-lair.js's arena) */
export const LAIR = { x: 10, z: 79, r: 16 };

export function makeBeds(S, ctx, { listener, hero = () => null, dark = null }) {
  const { ac } = S;
  const { world, env } = ctx;
  const L = ctx.layout;
  const now = () => ac.currentTime;
  const set = (p, v, tc = 0.4) => p.setTargetAtTime(v, now(), tc);
  const M = () => ctx.modules || {};

  // ---- noise beds ----
  const windLow = S.bed({ f: 300, q: 0.5, type: 'lowpass', wet: 0 });
  const windMid = S.bed({ f: 620, q: 0.9, wet: 0.1, flicker: { rate: 0.35, depth: 1, base: 0.25 } });
  const rustle = S.bed({ f: 2700, q: 0.8, usePink: false, flicker: { rate: 5, depth: 1, base: 0.1 } });
  const rainHiss = S.bed({ f: 2900, q: 0.5 });
  const nightBed = S.bed({ f: 150, q: 0.5, type: 'lowpass' });
  const pond = S.bed({ f: 380, q: 0.6, type: 'lowpass', flicker: { rate: 1.1, depth: 1, base: 0.2 }, wet: 0.15 });
  const river = S.bed({ f: 2300, q: 1.1, usePink: false, flicker: { rate: 13, depth: 1, base: 0.1 }, wet: 0.1 });
  const glide = S.bed({ f: 520, q: 0.9, bus: 'fx', flicker: { rate: 5, depth: 0.6, base: 0.6 } });
  const fireRoar = S.bed({ f: 420, q: 0.6, type: 'lowpass', flicker: { rate: 9, depth: 1, base: 0.35 }, wet: 0.1 });
  const lairAir = S.bed({ f: 210, q: 1.6, flicker: { rate: 0.25, depth: 1, base: 0.3 }, wet: 0.5 });

  // ---- looped buffers: the rain's patter, a fire's crackle ----
  const loop = (buf, rate = 1) => {
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = rate;
    src.start(0, S.rnd() * buf.duration);
    return src;
  };
  const patterG = S.gainNode(0);
  loop(calls.patterLoop(ac)).connect(patterG);
  S.send(patterG, { bus: 'amb', wet: 0.15 });
  const fireG = S.gainNode(0);
  const firePan = ac.createStereoPanner ? ac.createStereoPanner() : null;
  loop(calls.crackleLoop(ac)).connect(fireG);
  if (firePan) {
    fireG.connect(firePan);
    S.send(firePan, { bus: 'amb', wet: 0.12 });
  } else S.send(fireG, { bus: 'amb', wet: 0.12 });

  // ---- the bluebottle: an oscillator voice that veers ----
  function buzzer({ f = 240, lp = 1600, peak = 900, bus = 'amb', wet = 0.08, sub = 0.15, flick = { rate: 16, depth: 0.5, base: 0.7 } }) {
    const o1 = ac.createOscillator(), o2 = ac.createOscillator(), o3 = ac.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'square';
    o3.type = 'sine';
    const g2 = S.gainNode(0.22), g3 = S.gainNode(sub);
    const lpF = ac.createBiquadFilter();
    lpF.type = 'lowpass';
    lpF.frequency.value = lp;
    lpF.Q.value = 0.7;
    const pk = ac.createBiquadFilter();
    pk.type = 'peaking';
    pk.frequency.value = peak;
    pk.Q.value = 1;
    pk.gain.value = 4;
    o1.connect(lpF);
    o2.connect(g2);
    g2.connect(lpF);
    o3.connect(g3);
    g3.connect(lpF);
    lpF.connect(pk);
    const am = S.gainNode(flick.base);
    S.flutter(am, flick);
    pk.connect(am);
    const g = S.gainNode(0);
    am.connect(g);
    const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    if (pan) {
      g.connect(pan);
      S.send(pan, { bus, wet });
    } else S.send(g, { bus, wet });
    const setF = (hz, tc = 0.08) => {
      set(o1.frequency, hz, tc);
      set(o2.frequency, hz * 1.004, tc);
      set(o3.frequency, hz * 0.5, tc);
    };
    o1.frequency.value = f;
    o2.frequency.value = f * 1.004;
    o3.frequency.value = f * 0.5;
    for (const o of [o1, o2, o3]) o.start();
    return { g, lp: lpF, pan, setF };
  }
  const fly = buzzer({});

  // ---- state ----
  const st = {
    t: 0, hush: 1, hushUntil: 0, birdsOff: 0, finale: 0, fight: 0,
    flyAngry: 0, flyNext: 0, flyF: 240, lapNext: 0, riverNext: 0, owlNext: 30, farNext: 9, crowNext: 20, creakNext: 6,
    dripNext: 1, breathNext: 3, heartNext: 0, levels: {},
  };
  const fair = () => {
    const w = env.weights || {};
    return 1 - Math.min(1, (w.rain || 0) * 0.85 + (w.storm || 0) + (w.snow || 0) * 0.6 + (w.fog || 0) * 0.3);
  };
  /** how much of the long night is on her: 1 until the dawn (the story holds it), the hour's own in free play */
  const gloam = () => (dark ? dark() : env.night ?? 0);
  const skarnDead = () => !!M().foes?.skarn?.dead;
  const motherDead = () => !!M().foes?.mother?.dead;
  /** every fire that is lit now: [{ x, z, big }] (the dark dressing's and the fight's registries) */
  function fires() {
    const out = [];
    const seen = new Set();
    const add = (f, big) => {
      if (!f || seen.has(f) || !Number.isFinite(f.x) || !Number.isFinite(f.z)) return;
      seen.add(f);
      let lit = false;
      try {
        lit = typeof f.lit === 'function' ? !!f.lit() : world.flames?.isLit ? !!world.flames.isLit(f) : !!f.lit;
      } catch { /* a flame that cannot say: not lit */ }
      if (lit) out.push({ x: f.x, z: f.z, big });
    };
    const camp = (M().dark?.flames || []).find?.((f) => f.id === 'campfire');
    if (camp && !skarnDead()) add(camp, true);
    else if (camp) seen.add(camp);
    for (const f of M().dark?.flames || []) add(f, false);
    for (const f of world.flames?.list || []) add(f, false);
    return out;
  }

  let live = () => true;
  const offEnv = env.on?.((type) => {
    if (type !== 'lightning' || !live()) return;
    calls.thunder(S, { at: 0.35 + S.rnd() * 2.2, dist: S.rnd() });
  });

  function update(dt) {
    st.t += dt;
    const q = listener();
    const w = world.wind;
    const W = env.weights || {};
    const rain = Math.min(1.4, (W.rain || 0) + 1.4 * (W.storm || 0));
    const storm = W.storm || 0;
    const night = Math.max(0, Math.min(1, gloam()));
    const day = 1 - sm(night);
    const hour = env.hour ?? 12;
    const winter = env.year ? env.year.winter : env.season === 3 ? 1 : 0;
    // the crow's shadow and the finale hold the wood's breath; a fight pushes it back a little
    if (st.t > st.hushUntil) st.hush += (1 - st.hush) * Math.min(1, dt / 1.5);
    set(S.ambDuck.gain, st.hush * (1 - 0.4 * st.finale) * (1 - 0.25 * st.fight), 0.25);

    // ---- the lair: under the bank the wind dies ----
    const lairD = q ? Math.hypot(q.x - LAIR.x, q.z - LAIR.z) : 1e9;
    const lairK = zoneK(lairD, LAIR.r) * (lairD < LAIR.r * 1.8 ? 1 : 0);
    const webSite = L?.SITES?.web;
    const shroudK = q && webSite ? zoneK(Math.hypot(q.x - webSite.x, q.z - webSite.z), (webSite.r || 7) + 8) : 0;

    // ---- wind in the canopy: slow swells, louder by the rim, in gusts and in storms ----
    const y = q ? q.y : 1;
    const base = w?.strength ? w.strength(y) : env.windStrength ?? 0.32;
    const gust = w?.gust ?? 0;
    const rim = q && L?.edgeDist ? 1 - sm(L.edgeDist(q.x, q.z) / 10) : 0;
    const swell = 0.55 + 0.3 * Math.sin(st.t * 0.11) + 0.15 * Math.sin(st.t * 0.047 + 1.3);
    const k = Math.min(2.2, (0.2 + 0.8 * base) * (0.45 + 0.75 * swell) + 0.6 * storm + 0.4 * gust);
    const open = 1 - 0.75 * lairK;
    set(windLow.g.gain, 0.05 * k * (1 + 1.1 * rim) * open, 1.2);
    set(windLow.f.frequency, S.nyq(220 + 260 * Math.min(1.5, k) + 200 * rim), 1.5);
    set(windMid.g.gain, 0.034 * k * (0.6 + 0.6 * rim) * open, 1.2);
    set(windMid.f.frequency, S.nyq(480 + 360 * Math.min(1.5, k)), 2);
    set(rustle.g.gain, 0.014 * k * (1 - winter * 0.5) * open, 0.8);
    set(rustle.f.frequency, S.nyq(2300 + 1200 * Math.min(1, k * 0.6) + 500 * gust), 0.8);
    set(nightBed.g.gain, 0.02 * night * open, 2);

    // ---- rain: the hiss and the patter, and the big drops round the listener ----
    set(rainHiss.g.gain, 0.035 * rain * open, 1.2);
    set(patterG.gain, 0.11 * rain * open, 1.2);
    const plinks = rain * 7 * dt * open;
    let n = Math.floor(plinks) + (S.rnd() < plinks % 1 ? 1 : 0);
    const nearWater = q && L?.PUDDLE ? Math.hypot((q.x - L.PUDDLE.x) / (L.PUDDLE.rx + 6), (q.z - L.PUDDLE.z) / (L.PUDDLE.rz + 6)) < 1 : false;
    while (n-- > 0) {
      const r = S.rnd();
      const kind = nearWater && r < 0.45 ? 'water' : r < 0.7 ? 'leaf' : 'moss';
      calls.drop(S, { at: S.rnd() * dt, kind, pan: S.rnd() * 1.6 - 0.8, gain: (0.4 + 0.6 * S.rnd()) * (0.7 + 0.3 * Math.min(1, rain)) });
    }
    const wet = env.wetness ?? 0;
    if (rain < 0.15 && wet > 0.2 && S.rnd() < wet * 0.9 * dt) calls.drop(S, { kind: nearWater && S.rnd() < 0.5 ? 'water' : 'leaf', pan: S.rnd() * 1.4 - 0.7, gain: 0.45 * wet });

    // ---- by day only: a few birds far up, a chorus at the true dawn ----
    const dawn = sm((hour - 4.6) / 1.2) * (1 - sm((hour - 7) / 1.6));
    const quiet = st.t > st.birdsOff ? 1 : 0;
    const rate = (0.05 + 0.4 * dawn) * day * fair() * (1 - 0.75 * winter) * quiet * (1 - st.finale) * (1 - lairK);
    if (S.rnd() < rate * dt) calls.birdsong(S, { gain: 0.7 + 0.4 * S.rnd() });

    // ---- the night's far things ----
    const calm = (1 - st.finale) * quiet * (rain < 0.6 ? 1 : 0.4);
    st.owlNext -= dt;
    if (st.owlNext < 0) {
      st.owlNext = 40 + S.rnd() * 60;
      if (night > 0.7 && calm > 0.5 && lairK < 0.3) calls.owl(S, { pan: S.rnd() * 1.4 - 0.7 });
    }
    st.farNext -= dt;
    if (st.farNext < 0) {
      st.farNext = (14 + S.rnd() * 22) * (1 + st.fight);
      if (night > 0.6 && calm > 0.5 && lairK < 0.5) {
        const r = S.rnd(), pan = S.rnd() * 1.6 - 0.8;
        if (r < 0.2) calls.howl(S, { pan });
        else if (r < 0.42) calls.branch(S, { pan });
        else if (r < 0.64) calls.skitter(S, { bus: 'amb', wet: 0.6, n: 10 + Math.floor(S.rnd() * 8), gap: 0.06, f: 2200, gain: 0.5, pan, sweep: (S.rnd() < 0.5 ? -1 : 1) * 1.2 });
        else if (r < 0.84) calls.creak(S, { kind: 'wood', pan, gain: 1.2 });
        else if (!skarnDead()) calls.farDrum(S, { pan });
        else calls.branch(S, { pan });
      }
    }
    st.crowNext -= dt;
    if (st.crowNext < 0) {
      st.crowNext = 30 + S.rnd() * 55;
      if (calm > 0.5 && lairK < 0.3 && rain < 0.5) calls.caw(S, { far: true, pan: S.rnd() * 1.6 - 0.8, gain: 0.7 + 0.5 * day });
    }
    // webs under their own weight: all through the night wood, most at the Shroud and in the lair
    const webK = night * Math.max(0.12, shroudK, lairK);
    st.creakNext -= dt;
    if (st.creakNext < 0) {
      st.creakNext = (4 + S.rnd() * 9) / (0.35 + 1.6 * webK);
      if (webK > 0.05 && calm > 0.3) calls.creak(S, { kind: 'web', pan: S.rnd() * 1.6 - 0.8, gain: 0.8 + 1.6 * Math.max(shroudK, lairK), wet: 0.4 + 0.4 * lairK });
    }

    // ---- the lair: cold air, drips, her breath while she sleeps ----
    set(lairAir.g.gain, 0.05 * lairK, 1.5);
    st.dripNext -= dt;
    if (lairK > 0.15 && st.dripNext < 0) {
      st.dripNext = 0.5 + S.rnd() * 2.2;
      const f = 700 + S.rnd() * 1300;
      S.path({ bus: 'amb', wet: 0.9, dry: 0.6, pan: S.rnd() * 1.6 - 0.8, gain: 0.022 * lairK, pts: [[0, f], [0.03, f * 1.5]], env: [[0, 0], [0.004, 1], [0.06, 0]] });
    }
    const mom = M().foes?.mother;
    st.breathNext -= dt;
    if (st.breathNext < 0) {
      st.breathNext = 5.2;
      if (lairK > 0.2 && mom && !mom.dead && !mom.awake && !(mom.phase > 0)) {
        S.burst({ bus: 'amb', wet: 0.6, type: 'lowpass', f: 260, f1: 520, q: 0.9, dur: 2.2, attack: 1.3, gain: 0.07 * lairK, pink: true });
        S.burst({ bus: 'amb', wet: 0.6, at: 2.4, type: 'lowpass', f: 460, f1: 220, q: 0.9, dur: 2.5, attack: 0.5, gain: 0.055 * lairK, pink: true });
      }
    }

    // ---- fires: the nearest ones crackle; the Ashmaw camp fire roars ----
    let fireK = 0, roarK = 0, firePos = null;
    if (q) for (const f of fires()) {
      const d = Math.hypot(f.x - q.x, f.z - q.z);
      const kf = (f.big ? 1 : 0.6) / (1 + (d / (f.big ? 7 : 3.5)) ** 2) * (d < (f.big ? 45 : 22) ? 1 : 0);
      if (kf > fireK) { fireK = kf; firePos = f; }
      if (f.big) roarK = Math.max(roarK, kf);
    }
    set(fireG.gain, 0.2 * fireK, 0.3);
    set(fireRoar.g.gain, 0.12 * roarK + 0.03 * fireK, 0.4);
    if (firePan && firePos) set(firePan.pan, S.panOf(firePos) * 0.8, 0.2);

    // ---- zones: water, the bluebottle ----
    let pondK = 0, riverK = 0, flyK = 0, flyZ = null;
    if (q) for (const z of world.zones || []) {
      if (!z?.pos || !(z.gain > 0)) continue;
      const d = Math.hypot(z.pos.x - q.x, z.pos.z - q.z);
      const kz = z.gain * zoneK(d, z.r || 8);
      if (kz <= 0) continue;
      if (z.kind === 'pond') pondK = Math.max(pondK, kz);
      else if (z.kind === 'river' || z.kind === 'waterfall') riverK = Math.max(riverK, kz);
      else if (z.kind === 'buzz' && kz > flyK) { flyK = kz; flyZ = z; }
    }
    set(pond.g.gain, 0.1 * pondK * (1 + 0.5 * rain), 0.6);
    st.lapNext -= dt;
    if (pondK > 0.12 && st.lapNext < 0) {
      st.lapNext = 1.2 + S.rnd() * 2.6;
      calls.lap(S, { gain: pondK * 1.2, pan: S.rnd() * 1.2 - 0.6 });
    }
    set(river.g.gain, 0.12 * riverK * (1 + 0.6 * rain), 0.6);
    st.riverNext -= dt;
    if (riverK > 0.06 && st.riverNext < 0) {
      st.riverNext = 0.12 + S.rnd() * 0.5;
      const f = 1100 + S.rnd() * 1300;
      S.path({ bus: 'amb', wet: 0.2, gain: 0.03 * riverK / 0.18, pts: [[0, f], [0.03, f * 1.3]], env: [[0, 0], [0.004, 1], [0.05, 0]], pan: S.rnd() - 0.5 });
    }
    st.flyAngry = Math.max(0, st.flyAngry - dt / 3);
    st.flyNext -= dt;
    if (st.flyNext < 0) {
      st.flyNext = 0.12 + S.rnd() * 0.3;
      st.flyF = 215 + S.rnd() * 60 + 45 * st.flyAngry;
      fly.setF(st.flyF, 0.06);
    }
    set(fly.g.gain, 0.03 * flyK * (1 + 0.8 * st.flyAngry), 0.12);
    set(fly.lp.frequency, 1500 + 900 * st.flyAngry, 0.1);
    if (fly.pan && flyZ) set(fly.pan.pan, S.panOf(flyZ.pos), 0.1);

    // ---- Sorrel's own: her heart when she is nearly gone, the air under her glide ----
    const h = hero();
    const hearts = h && !h.dead && Number.isFinite(h.hearts) ? h.hearts : 9;
    const low = hearts <= 1 ? (hearts <= 0.5 ? 1 : 0.6) : 0;
    st.heartNext -= dt;
    if (low && st.heartNext < 0) {
      st.heartNext = low > 0.9 ? 0.62 : 0.86;
      calls.heart(S, { bus: 'chime', gain: 0.55 + 0.45 * low });
    }
    const gl = h?.gliding ? 1 : 0;
    set(glide.g.gain, 0.06 * gl, gl ? 0.15 : 0.3);

    st.levels = {
      wind: +(0.05 * k * open).toFixed(3), rain: +rain.toFixed(2), night: +night.toFixed(2), dawn: +dawn.toFixed(2), birdRate: +rate.toFixed(2),
      pondK: +pondK.toFixed(2), riverK: +riverK.toFixed(2), flyK: +flyK.toFixed(2), fireK: +fireK.toFixed(2), campFire: +roarK.toFixed(2),
      lairK: +lairK.toFixed(2), webK: +webK.toFixed(2), heart: low, fight: +st.fight.toFixed(2),
    };
  }

  return {
    update,
    st,
    fly,
    set live(fn) { live = fn; },
    /** hold the wood's breath for `sec` seconds (the crow's shadow): the ambience down, the far things stop */
    hush(sec = 3, depth = 0.35) {
      st.hush = Math.min(st.hush, depth);
      st.hushUntil = st.t + sec;
      st.birdsOff = st.t + sec + 2;
    },
    /** the finale: 0..1 eases the ambience down and the far things away */
    finale(k) { st.finale = k; },
    /** a fight near her, 0..1 (sound-music.js's combat level): the far things thin out */
    fight(k) { st.fight = k; },
    angryFly() { st.flyAngry = 1; },
    dispose() { offEnv?.(); },
  };
}
