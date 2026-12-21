// Tiny Wood's sound, the dark wood (docs/tinywood/sound.md): the music, the ambience and the sound effects.
//
// Music (sound-music.js): audio/tinywood-gloam.m4a (the wood at night, the main theme), tinywood-hall.m4a
// (Lanternhall) and tinywood-combat.m4a (the fight, a stem) are the same 24 bars in lockstep, their levels moved by
// where she is and what is awake near her; tinywood-mother.m4a and tinywood-skarn.m4a are the bosses' loops
// ('boss' wake to death); tinywood-dawn.m4a is the finale's cue. Made by tools/audio/tinywood-music.mjs from the
// scores in tools/audio/tinywood-scores.mjs.
// Ambience (sound-beds.js): wind in the canopy, the night's far things, webs creaking, crows, fires, the lair, rain,
// thunder, water. Effects (sound-fx.js, sound-fight.js, sound-moments.js): every world event in the doc, made on the
// spot by the synth (sound-synth.js) and the voices in sound-calls.js.
//
// The HUD owns the sound button and M (app.muted and the world event 'mute'). A browser only allows sound after a
// click or a key, so nothing is made before the first one (no AudioContext, no fetch). Off in the tools (?shot) and
// with ?sound=0. Nothing here throws into the game: muted, not started or a file missing, the world plays on.
// window.__tinywoodSound (and ctx.modules.sound): level(0..1) the music, fx(0..1), amb(0..1), play(type, event),
// cue(seconds in), boss(id, on), start(), state(), meters(reset).
import { makeSynth } from './sound-synth.js';
import { makeBeds } from './sound-beds.js';
import { makeFx } from './sound-fx.js';
import { makeMusic } from './sound-music.js';
import { MIX } from './sound-notes.js';

const LEVELS = { music: MIX.music, fx: 0.8, amb: 0.8 };
/** what state().heard counts an event under (for the checks) */
const heardKey = (type, e) => {
  if (!e || typeof e !== 'object') return type;
  if (type === 'step') return `step:${e.kind ?? '?'}`;
  if (type === 'arrow' || type === 'foe') return `${type}:${e.phase ?? '?'}`;
  if (type === 'boss') return `boss:${e.id}:${e.what}`;
  if (type === 'gore') return `gore:${e.type}`;
  if (type === 'story' || type === 'dark') return `${type}:${e.what}`;
  if (type === 'egg-moment') return `egg:${e.id}`;
  return type;
};

export async function build(ctx) {
  const { world, app, env, rig } = ctx;
  const p = ctx.params || new URLSearchParams(location.search);
  const off = p.has('shot') || p.get('sound') === '0' || !(window.AudioContext || window.webkitAudioContext);
  const muted = () => !!app?.muted;
  const controls = () => ctx.modules.characters?.controls || ctx.controls || null;
  /** the archer (null in the free camera) */
  const hero = () => {
    const c = controls();
    return c?.mode === 'camera' ? null : c?.player || c?.heroes?.elf || null;
  };
  const listener = () => hero()?.pos || rig?.goal?.target || null;
  /** how much of the night is on the wood, 0..1 (the story holds the hour until the dawn) */
  const dark = () => Math.max(0, Math.min(1, env?.night ?? 0));

  let ac = null, S = null, beds = null, fx = null, FX = null, music = null, gesture = false, starting = null, timer = 0;
  const levels = { ...LEVELS };
  const faults = [];
  const live = () => !!(ac && S && ac.state === 'running' && !muted());
  /** something of ours failed: say so once, quietly, and never again for that part */
  const fault = (what, e) => {
    const why = String(e?.message || e || '').replace(/error|exception/gi, 'fault').slice(0, 120);
    faults.push(`${what}: ${why}`);
    console.log(`[tinywood] the sound for ${what} did not play: ${why}`);
  };

  // ---- the context, made on the first click or key ----
  async function start() {
    if (off || ac || starting || muted() || !gesture) return starting;
    starting = (async () => {
      try {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        S = makeSynth(ac);
        S.music.gain.value = levels.music;
        S.fx.gain.value = levels.fx;
        S.amb.gain.value = levels.amb;
        music = makeMusic(S, ctx, { live, hero, dark });
        beds = makeBeds(S, ctx, { listener, hero, dark });
        beds.live = live;
        fx = makeFx(S, { beds, ctx, hero, music });
        FX = fx.FX;
        taps();
        if (ac.state === 'suspended') await ac.resume();
        setMuted(muted());
        timer = setInterval(() => {
          try {
            music.schedule();
          } catch (e) {
            clearInterval(timer);
            fault('the music', e);
          }
        }, 1000);
        await music.start();
      } catch (e) {
        fault('the start', e);
      }
    })();
    return starting;
  }
  function setMuted(m) {
    if (!ac) return void (m || start());
    const now = ac.currentTime;
    S.out.gain.cancelScheduledValues(now);
    S.out.gain.setTargetAtTime(m ? 0 : 1, now, m ? 0.15 : 0.6);
    if (!m && ac.state === 'suspended' && !document.hidden) ac.resume().then(() => music?.schedule()).catch(() => {});
  }
  const onGesture = () => {
    gesture = true;
    removeEventListener('pointerdown', onGesture, true);
    removeEventListener('keydown', onGesture, true);
    start();
  };
  const onHide = () => {
    if (!ac) return;
    if (document.hidden) ac.suspend().catch(() => {});
    else if (!muted()) ac.resume().then(() => music?.schedule()).catch(() => {});
  };

  // ---- world events ----
  const heard = {}; // how many of each event were voiced (state().heard, for checks)
  function onWorld(type, e) {
    if (type === 'mute') return setMuted(!!e?.muted);
    if (!S || !FX) return;
    // the music and the ambience follow the story and the fight even while muted (so they are right when it lifts)
    try {
      music.on(type, e);
      if (type === 'story' && e?.scene === 'finale') {
        if (e.what === 'scene') beds.finale(e.phase === 'start' ? 0.7 : 0);
        else if (e.what === 'dawn') beds.finale(0.3);
        else if (e.what === 'stand') beds.finale(0);
      }
    } catch (err) {
      if (!faults.some((f) => f.startsWith('the music'))) fault('the music', err);
    }
    if (!FX[type] || !live()) return;
    const hk = heardKey(type, e);
    heard[hk] = (heard[hk] || 0) + 1;
    try {
      FX[type](e ?? {});
    } catch (err) {
      fault(`"${type}"`, err);
      delete FX[type];
    }
  }

  // ---- meters (AnalyserNodes on the buses), for the check tool and a curious console ----
  let meterNodes = null;
  const meterAcc = {};
  function taps() {
    const tap = (node) => {
      const a = ac.createAnalyser();
      a.fftSize = 2048;
      node.connect(a);
      return a;
    };
    meterNodes = { music: tap(S.musicDuck), amb: tap(S.ambTone), fx: tap(S.fxTone), chime: tap(S.chime), reverb: tap(S.wetOut), out: tap(S.top) };
  }
  const buf2048 = new Float32Array(2048);
  function meterTick() {
    if (!meterNodes) return;
    for (const [k, a] of Object.entries(meterNodes)) {
      a.getFloatTimeDomainData(buf2048);
      let e = 0, pk = 0;
      for (let i = 0; i < buf2048.length; i++) { e += buf2048[i] * buf2048[i]; pk = Math.max(pk, Math.abs(buf2048[i])); }
      const m = (meterAcc[k] ||= { e: 0, n: 0, pk: 0 });
      m.e += e / buf2048.length;
      m.n++;
      m.pk = Math.max(m.pk, pk);
    }
  }
  const dbs = (x) => +(20 * Math.log10(Math.max(x, 1e-6))).toFixed(1);

  // ---- polled: the hamlet's lanterns lighting (props' flare) ----
  const lit = new Map();
  let pollT = 0, bedT = 0, bedsOff = false, musicOff = false;
  function poll() {
    const lan = ctx.modules.props?.lanterns?.list;
    if (lan) for (const l of lan) {
      const was = lit.get(l.id);
      if (was !== undefined && l.litAt > was && live() && FX['lantern:lit']) onWorld('lantern:lit', { x: l.x, y: l.y, z: l.z, id: l.id });
      lit.set(l.id, l.litAt);
    }
  }

  if (!off) {
    addEventListener('pointerdown', onGesture, true);
    addEventListener('keydown', onGesture, true);
    document.addEventListener('visibilitychange', onHide);
    world?.on?.(onWorld);
  }

  const api = {
    update(dt) {
      if (!ac || !FX || ac.state !== 'running') return;
      pollT += dt;
      bedT += dt;
      if (pollT >= 0.1) {
        try {
          poll();
        } catch { /* a list that is not there yet */ }
        meterTick();
        pollT = 0;
      }
      if (bedT < 0.1) return;
      const step = Math.min(0.5, bedT);
      bedT = 0;
      // the ear: the archer (else the view's centre), and the screen's right on the ground
      const q = listener();
      if (q) {
        S.ear.x = q.x;
        S.ear.z = q.z;
      }
      const a = ((rig?.azimuth ?? 45) * Math.PI) / 180;
      S.ear.rx = Math.cos(a);
      S.ear.rz = -Math.sin(a);
      if (!musicOff) try {
        music.update(step);
        beds.fight(Math.max(music.st.combat, music.st.mode === 'boss' ? 1 : 0));
      } catch (e) {
        musicOff = true;
        fault('the music', e);
      }
      if (!bedsOff) try {
        beds.update(step);
      } catch (e) {
        bedsOff = true;
        fault('the ambience', e);
      }
    },
    start() {
      gesture = true;
      return start();
    },
    level(x) {
      if (x >= 0) {
        levels.music = Math.min(1, +x);
        if (S) S.music.gain.setTargetAtTime(levels.music, ac.currentTime, 0.2);
      }
      return levels.music;
    },
    fx(x) {
      if (x >= 0) {
        levels.fx = Math.min(1, +x);
        if (S) S.fx.gain.setTargetAtTime(levels.fx, ac.currentTime, 0.1);
      }
      return levels.fx;
    },
    amb(x) {
      if (x >= 0) {
        levels.amb = Math.min(1, +x);
        if (S) S.amb.gain.setTargetAtTime(levels.amb, ac.currentTime, 0.2);
      }
      return levels.amb;
    },
    play: (type, e) => onWorld(type, e),
    /** the dawn cue from `seconds` in (the finale's clock); the loop comes back as it ends */
    cue: (seconds = 0) => (music && live() ? music.cue(typeof seconds === 'number' ? seconds : 0) : false),
    /** a boss's loop on or off by hand (the game does it by 'boss' events) */
    boss: (id, on = true) => music?.boss(id, on),
    /** running levels per bus since the last reset: { bus: { rms, peak } } in dBFS */
    meters(reset = false) {
      const out = {};
      for (const [k, m] of Object.entries(meterAcc)) out[k] = { rms: dbs(Math.sqrt(m.e / Math.max(1, m.n))), peak: dbs(m.pk) };
      if (reset) for (const k of Object.keys(meterAcc)) delete meterAcc[k];
      return out;
    },
    state: () => ({
      off,
      playing: live(),
      context: ac?.state ?? null,
      levels: { ...levels },
      music: music?.state() || null,
      loaded: music?.state().loaded || {},
      night: +dark().toFixed(2),
      beds: beds?.st?.levels || null,
      heard: { ...heard },
      faults: faults.slice(),
    }),
    get synth() {
      return S;
    },
    dispose() {
      clearInterval(timer);
      removeEventListener('pointerdown', onGesture, true);
      removeEventListener('keydown', onGesture, true);
      document.removeEventListener('visibilitychange', onHide);
      try {
        music?.dispose?.();
        beds?.dispose?.();
        ac?.close?.();
      } catch { /* already closed */ }
      ac = null;
    },
  };
  window.__tinywoodSound = api;
  return api;
}
