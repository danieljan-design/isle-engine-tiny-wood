// Tiny Wood's music, the dark score (sound.js owns one of these; the files are made by tools/audio/tinywood-music.mjs
// from tools/audio/tinywood-scores.mjs; docs/tinywood/sound.md).
//
// Three files play in lockstep, bar for bar on one chart, and only their levels move (equal power, a second or two):
//   gloam    the wood at night, the main theme
//   hall     Lanternhall: in the hamlet once it is safe, in the opening before the lights go out, and by day
//   combat   a stem over either: up while foes that are awake are near her, down a few seconds after the last dies
// Each pass starts as the last one's 4 s tail begins (LOOP in sound-notes.js). The bosses have loops of their own
// ('boss' events: wake to death or reset): the wood's loop fades out under the boss's sting, and comes back from its
// first bar when the boss is dead. Skarn's horn ('boss' horn) pulls the music down under the horn and lets it back
// harder. The dawn cue plays over everything on the finale's own clock ('story' loose, great, dawn, stand; a skipped
// finale jumps to the arrival), and the loop returns under its last seconds.
//
// Nothing is fetched before sound.js starts this on the first click or key: gloam first, hall and combat a few
// seconds later (they join in step), each boss's loop and the dawn cue when their beat of the story is near (in free
// play, when she is within reach of them). A fight whose loop has not arrived yet is carried by the combat stem.
import { LOOP, BOSS_LOOP, DAWN, MIX } from './sound-notes.js';

const FILES = {
  gloam: new URL('./audio/tinywood-gloam.m4a', import.meta.url),
  hall: new URL('./audio/tinywood-hall.m4a', import.meta.url),
  combat: new URL('./audio/tinywood-combat.m4a', import.meta.url),
  mother: new URL('./audio/tinywood-mother.m4a', import.meta.url),
  skarn: new URL('./audio/tinywood-skarn.m4a', import.meta.url),
  dawn: new URL('./audio/tinywood-dawn.m4a', import.meta.url),
};
const WOOD = ['gloam', 'hall', 'combat'];
const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** where the bosses wait (story-beats.js's groups), for free play's loading */
const DENS = { skarn: { x: 92, z: -30 }, mother: { x: 10, z: 79 } };

export function makeMusic(S, ctx, { live = () => true, hero = () => null, dark = null } = {}) {
  const { ac } = S;
  const L = ctx.layout;
  const story = () => ctx.modules?.story || null;
  const now = () => ac.currentTime;
  const bufs = {}, lead = {}, loading = {}, failed = {};
  const st = {
    mode: 'wood', // 'wood' | 'boss' (a boss's loop has the stage) | 'cue' (the dawn)
    boss: null, pending: null, hallK: 0, combat: 0, combatHold: 0, opening: 0, lift: 1, foes: 0,
    cueT0: 0, cueEnd: 0, resumeAt: 0, woodAt: 0, t: 0, gone: {}, cueWant: null,
  };

  // ---- files ----
  /** where the music starts in a decoded file (an AAC decoder may keep its priming silence): seconds */
  function leadOf(buf) {
    const d0 = buf.getChannelData(0), d1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : d0;
    const n = Math.min(d0.length, Math.round(buf.sampleRate * 0.25));
    for (let i = 0; i < n; i++) if (Math.abs(d0[i]) > 3e-4 || Math.abs(d1[i]) > 3e-4) return Math.max(0, i / buf.sampleRate - 0.003);
    return 0;
  }
  function load(name) {
    if (bufs[name] || loading[name] || failed[name] || !FILES[name]) return loading[name] || Promise.resolve();
    loading[name] = (async () => {
      try {
        const data = await (await fetch(FILES[name])).arrayBuffer();
        const b = await ac.decodeAudioData(data);
        lead[name] = name === 'dawn' ? 0 : leadOf(b); // the loops must start on the beat; the cue keeps the scene's clock
        bufs[name] = b;
        if (WOOD.includes(name)) wood.join(name);
        else if (name === st.pending) bossBegin(name);
      } catch (e) {
        failed[name] = true;
        console.log(`[tinywood] the music "${name}" did not load (${e?.name || 'no file'}); playing on without it`);
      }
      delete loading[name];
    })();
    return loading[name];
  }

  // ---- loops: passes of one or more files in step, each starting as the last one's tail begins ----
  function looper(names, period, out) {
    const passes = [];
    const gains = Object.fromEntries(names.map((n) => [n, S.gainNode(0, out)]));
    const lp = { passes, gains, on: false, nextAt: 0 };
    function startTrack(pass, name, t) {
      const b = bufs[name];
      if (!b || pass.srcs[name]) return;
      const off = Math.max(0, t - pass.at);
      if (off > b.duration - lead[name] - 0.1) return;
      const src = ac.createBufferSource();
      src.buffer = b;
      src.connect(gains[name]);
      src.start(Math.max(t, pass.at), lead[name] + off);
      pass.srcs[name] = src;
    }
    /** a file that loaded late joins the passes already under way, in step */
    lp.join = (name) => {
      const t = now() + 0.05;
      for (const pass of passes) startTrack(pass, name, Math.max(t, pass.at));
      lp.schedule();
    };
    lp.schedule = () => {
      const t = now();
      while (passes.length && passes[0].at + period + 6 < t) passes.shift();
      if (!lp.on || !names.some((n) => bufs[n])) return;
      if (lp.nextAt < t) lp.nextAt = t + 0.05;
      while (lp.nextAt < t + 3) {
        const pass = { at: lp.nextAt, srcs: {} };
        passes.push(pass);
        for (const n of names) startTrack(pass, n, lp.nextAt);
        lp.nextAt += period;
      }
    };
    /** from its first bar at `at` (seconds on the context's clock) */
    lp.start = (at = now() + 0.05) => {
      lp.on = true;
      lp.nextAt = at;
      lp.schedule();
    };
    /** stop every pass `after` seconds from now (the caller fades its bus first) */
    lp.stop = (after = 0) => {
      lp.on = false;
      const t = now() + after;
      for (const pass of passes) for (const src of Object.values(pass.srcs)) try { src.stop(t); } catch { /* already stopped */ }
      passes.length = 0;
    };
    /** seconds into the current pass (for the meters) */
    lp.pos = () => {
      const t = now();
      let at = null;
      for (const pass of passes) if (pass.at <= t) at = pass.at;
      return at === null ? null : +(t - at).toFixed(2);
    };
    return lp;
  }
  const woodBus = S.gainNode(1, S.loops);
  const wood = looper(WOOD, LOOP, woodBus);
  const bossBus = { mother: S.gainNode(0, S.loops), skarn: S.gainNode(0, S.loops) };
  const bossLoop = { mother: looper(['mother'], BOSS_LOOP.mother, bossBus.mother), skarn: looper(['skarn'], BOSS_LOOP.skarn, bossBus.skarn) };
  bossLoop.mother.gains.mother.gain.value = MIX.mother;
  bossLoop.skarn.gains.skarn.gain.value = MIX.skarn;
  const ramp = (p, to, sec, at = now()) => {
    p.cancelScheduledValues(at);
    p.setValueAtTime(p.value, at);
    p.linearRampToValueAtTime(to, at + Math.max(0.02, sec));
  };

  /** dip the music to `to` for `sec` seconds (a big moment, an Easter egg's own tune), then back */
  function duck(to = 0.4, sec = 5, back = 2.5) {
    const g = S.musicDuck.gain, t = now();
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(to, t + 0.4);
    g.setValueAtTime(to, t + Math.max(0.5, sec));
    g.linearRampToValueAtTime(1, t + Math.max(0.5, sec) + back);
  }

  // ---- the bosses ----
  function bossBegin(id) {
    if (st.mode === 'cue' || !bufs[id]) return;
    st.pending = null;
    if (st.boss && st.boss !== id) bossEnd(st.boss, 1);
    st.boss = id;
    st.mode = 'boss';
    st.lift = 1;
    const t = now();
    // the wood's loop goes out under the boss's sting
    ramp(woodBus.gain, 0, 1.2, t);
    wood.stop(1.3);
    bossLoop[id].stop(0);
    ramp(bossBus[id].gain, 1, 0.5, t + 0.1);
    bossLoop[id].start(t + 0.15);
  }
  function bossWake(id) {
    if (!bossLoop[id] || st.boss === id || st.mode === 'cue') return;
    st.pending = id;
    if (bufs[id]) bossBegin(id);
    else load(id); // (the combat stem carries the fight until it arrives)
  }
  /** the boss's loop ends (dead: slowly, under its death; reset: she died or left) and the wood's returns from bar 1 */
  function bossEnd(id, fade = 3) {
    if (st.pending === id) st.pending = null;
    if (st.boss !== id) return;
    st.boss = null;
    const t = now();
    ramp(bossBus[id].gain, 0, fade, t);
    bossLoop[id].stop(fade + 0.1);
    if (st.mode !== 'boss') return;
    st.mode = 'wood';
    woodReturn(t + fade * 0.7, 2.5);
  }
  /** the wood's loop again from its first bar at `at`, fading in. keep: a fade out is still running, leave it be */
  function woodReturn(at, fadeIn = 2, keep = false) {
    const t = now();
    if (!keep) {
      ramp(woodBus.gain, 0, 0.15, t);
      wood.stop(0.17);
      at = Math.max(at, t + 0.25);
    }
    woodBus.gain.setValueAtTime(0, at);
    woodBus.gain.linearRampToValueAtTime(1, at + fadeIn);
    wood.start(at);
    st.woodAt = at;
  }

  // ---- the dawn cue ----
  let cueSrc = null, cueG = null;
  function cuePos() {
    return cueSrc ? now() - st.cueT0 : -1;
  }
  /** play the cue from `off` seconds in (on the finale's clock); a cue already playing is moved there */
  function cueStart(off = 0) {
    const b = bufs.dawn;
    if (!b) {
      // not here yet: fetch it and come in where the scene has got to by then
      const asked = now();
      st.cueWant = { off, asked };
      load('dawn').then(() => {
        const w = st.cueWant;
        if (w && bufs.dawn && live() && now() - w.asked < DAWN.stand) cueStart(w.off + (now() - w.asked));
      });
      return false;
    }
    st.cueWant = null;
    const t = now();
    off = Math.max(0, Math.min(off, b.duration - lead.dawn - 1));
    const moved = !!cueSrc;
    if (cueSrc) {
      // moved: the old one out in a quarter second
      const g = cueG;
      ramp(g.gain, 0, 0.25, t);
      try { cueSrc.stop(t + 0.3); } catch { /* already stopped */ }
    } else {
      // everything else leaves the stage
      ramp(woodBus.gain, 0, 2, t);
      wood.stop(2.1);
      for (const id of Object.keys(bossLoop)) {
        ramp(bossBus[id].gain, 0, 1.5, t);
        bossLoop[id].stop(1.6);
      }
      st.boss = st.pending = null;
      S.musicDuck.gain.cancelScheduledValues(t);
      S.musicDuck.gain.setTargetAtTime(1, t, 0.4);
    }
    st.mode = 'cue';
    const src = ac.createBufferSource();
    const g = S.gainNode(0, S.cue);
    src.buffer = b;
    src.connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(MIX.dawn, t + (off > 0.05 ? 0.25 : 0.02));
    const t0 = t + 0.03;
    src.start(t0, lead.dawn + off);
    cueSrc = src;
    cueG = g;
    st.cueT0 = t0 - off;
    st.cueEnd = st.cueT0 + b.duration - lead.dawn;
    // the loop's first bars (soft) come in under the cue's last four seconds
    st.resumeAt = Math.max(t + 2.2, st.cueEnd - 4);
    woodReturn(st.resumeAt, 2.5, !moved);
    src.onended = () => {
      if (cueSrc !== src) return;
      cueSrc = cueG = null;
      if (st.mode === 'cue') st.mode = 'wood';
    };
    return true;
  }
  /** the finale's beats: start it, or pull it back in step if the scene and the cue have drifted apart */
  function cueSync(at, slack = 0.7) {
    if (!cueSrc) return cueStart(at);
    if (Math.abs(cuePos() - at) > slack) cueStart(at);
    return true;
  }
  function cueStop(fade = 1.5) {
    st.cueWant = null;
    if (!cueSrc) return;
    const t = now();
    ramp(cueG.gain, 0, fade, t);
    try { cueSrc.stop(t + fade + 0.05); } catch { /* already stopped */ }
    cueSrc = cueG = null;
    st.mode = 'wood';
    woodReturn(t + fade * 0.6, 2);
  }

  // ---- what the world says ----
  function on(type, e) {
    if (type === 'boss') {
      const id = e?.id;
      if (!bossLoop[id]) return;
      if (e.what === 'wake') bossWake(id);
      else if (e.what === 'death') {
        duck(0.45, 2.2, 2);
        bossEnd(id, 3.5);
      } else if (e.what === 'reset') bossEnd(id, 1.5);
      else if (e.what === 'horn' && id === 'skarn') {
        // the horn has the air; then the fight is on in earnest
        duck(0.22, 2.7, 0.6);
        st.lift = MIX.hornLift;
        ramp(bossLoop.skarn.gains.skarn.gain, MIX.skarn * st.lift, 0.5, now() + 2.6);
      }
      return;
    }
    if (type === 'death') return void duck(0.3, 4, 3);
    if (type === 'beacon' && e?.on && e.source !== 'hall') return void duck(0.6, 2.5, 2);
    if (type === 'foe' && e?.phase === 'reset') {
      // the fight was reset under her (she died, a new game): no boss is awake now
      for (const id of Object.keys(bossLoop)) bossEnd(id, 1.5);
      st.pending = null;
      return;
    }
    if (type !== 'story' || !e) return;
    const w = e.what;
    if (w === 'scene') {
      if (e.scene === 'finale') {
        if (e.phase === 'start') load('dawn');
        else if (e.skipped && (cueSrc || st.cueWant) && cuePos() < DAWN.stand - 1) cueStart(DAWN.stand - 0.4);
      }
    } else if (e.scene === 'finale' || e.scene === undefined) {
      if (w === 'loose' && e.scene === 'finale') cueSync(0, 1.2);
      else if (w === 'great' && e.scene === 'finale') cueSync(DAWN.great);
      else if (w === 'dawn' && e.scene === 'finale') cueSync(DAWN.dawn);
      else if (w === 'stand' && e.scene === 'finale') cueSync(DAWN.stand, 0.5);
      else if (w === 'reset' || w === 'new') cueStop(1);
    }
  }

  // ---- ten times a second: the three levels, and what to fetch next ----
  let lazyT = 0, started = false;
  function update(dt) {
    st.t += dt;
    const q = hero()?.pos || null;
    const sy = story();
    const running = !!sy?.running;
    // Lanternhall: in the hamlet once it is safe, before the lights go out, and wherever it is day
    const H = L?.SITES?.hamlet;
    const d = q && H ? Math.hypot(q.x - H.x, q.z - H.z) : 1e9;
    const inHall = 1 - sm((d - 13) / 8);
    const safe = !running || (sy.passed?.('hall') ?? true);
    const night = Math.max(0, Math.min(1, dark ? dark() : ctx.env?.night ?? 0));
    // the opening: the hall as it was, until the lights go out (read from the scene itself, so a sound that starts
    // late, or an event that never came, is still right)
    const scn = running ? sy.state : null;
    st.opening = scn && scn.scene === 'wake' && (!scn.sceneBeat || scn.sceneBeat === 'wide') ? 1 : 0;
    let hallT = Math.max(safe ? inHall : 0, 1 - sm(night * 1.2), st.opening);
    // the fight: foes that are awake, alive and near her
    let n = 0;
    const h = hero();
    if (q && h && !h.dead) for (const f of ctx.world?.foes || []) {
      if (!f || !f.alive || !f.awake || !f.pos) continue;
      if (Math.hypot(f.pos.x - q.x, f.pos.z - q.z) < 28) n++;
    }
    st.foes = n;
    const carried = st.pending ? 1 : 0; // a boss whose loop is not here yet
    const want = st.mode === 'wood' ? Math.max(carried, n ? Math.min(1, 0.6 + 0.2 * (n - 1)) : 0) : 0;
    if (want >= st.combat) {
      st.combat += (want - st.combat) * Math.min(1, dt / 0.5);
      if (want > 0) st.combatHold = 2.5;
    } else if ((st.combatHold -= dt) <= 0) st.combat += (want - st.combat) * Math.min(1, dt / 1.6);
    if (st.combat < 0.004) st.combat = 0;
    hallT *= 1 - sm(st.combat * 1.5);
    st.hallK += (hallT - st.hallK) * Math.min(1, dt / 1.5);
    const t = now();
    const hk = bufs.hall ? st.hallK : 0;
    wood.gains.gloam.gain.setTargetAtTime(MIX.gloam * Math.cos((hk * Math.PI) / 2), t, 0.4);
    wood.gains.hall.gain.setTargetAtTime(MIX.hall * Math.sin((hk * Math.PI) / 2), t, 0.4);
    wood.gains.combat.gain.setTargetAtTime(MIX.combat * Math.sin((st.combat * Math.PI) / 2), t, 0.25);

    // the bosses by their own handles too (a fight that began while the sound was off, an event that never came)
    for (const id of Object.keys(bossLoop)) {
      const hd = ctx.modules?.foes?.[id];
      const up = !!hd && !hd.dead && !!hd.foe?.alive && !!hd.foe?.awake && !!h && !h.dead;
      if (up && st.mode === 'wood' && st.boss !== id && st.pending !== id) bossWake(id);
      st.gone[id] = st.boss === id && st.hand !== id && hd && !up ? (st.gone[id] || 0) + dt : 0;
      if (st.gone[id] > 4) bossEnd(id, 2);
    }

    // what to fetch next: a boss's loop when its beat (or, in free play, its den) is near; the dawn at the last beat
    lazyT -= dt;
    if (started && lazyT <= 0) {
      lazyT = 2;
      const beat = running ? sy.beat : null;
      const nearDen = (id, r) => !!q && Math.hypot(q.x - DENS[id].x, q.z - DENS[id].z) < r;
      if (!bufs.skarn && (beat === 'camp' || (!running && nearDen('skarn', 45)))) load('skarn');
      if (!bufs.mother && (beat === 'lair' || (!running && nearDen('mother', 45)))) load('mother');
      if (!bufs.dawn && beat === 'lantern') load('dawn');
    }
  }

  /** the first click or key: the main theme now, the hall and the combat stem a few seconds later */
  async function start() {
    if (started) return;
    started = true;
    await load('gloam');
    wood.start();
    setTimeout(() => load('hall'), 3000);
    setTimeout(() => load('combat'), 5000);
  }
  function schedule() {
    if (ac.state !== 'running') return;
    wood.schedule();
    for (const lp of Object.values(bossLoop)) lp.schedule();
  }

  return {
    start, schedule, update, on, duck, load, st,
    cue: (off = 0) => cueStart(off),
    /** a boss's loop by hand (the meters): held until it is switched off here, whatever the foes say */
    boss(id, onOff = true) {
      st.hand = onOff ? id : null;
      return onOff ? bossWake(id) : bossEnd(id, 2);
    },
    state: () => ({
      mode: st.mode, boss: st.boss, pending: st.pending, hall: +st.hallK.toFixed(2), combat: +st.combat.toFixed(2), foes: st.foes,
      opening: st.opening, lift: st.lift, cue: cueSrc ? +cuePos().toFixed(2) : null, wood: wood.pos(),
      bossAt: st.boss ? bossLoop[st.boss].pos() : null, passes: wood.passes.length,
      loaded: Object.fromEntries(Object.keys(FILES).map((k) => [k, bufs[k] ? +bufs[k].duration.toFixed(2) : 0])),
      lead: { ...lead },
    }),
    files: FILES,
    dispose() {
      wood.stop(0);
      for (const lp of Object.values(bossLoop)) lp.stop(0);
      try { cueSrc?.stop(); } catch { /* not started */ }
    },
  };
}
