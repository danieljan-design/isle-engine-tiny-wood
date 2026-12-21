import * as THREE from 'three';
import { SPEAKER } from './story-lines.js';
import { makeOverlay } from './story-props.js';

// The story's runtime (story.js makes one and hangs it on R; docs/tinywood/story.md): timers and tweens on the story's
// clock, the talk (chains the player steps through, captions the story times, a queue for the rest), the cutscene
// runner (generator scenes, skip), holding her still, and the story's camera.
//
//   R.later(s, fn, tag) / R.tween(dur, fn, tag) / R.dropTag(tag)
//   R.chat(cards) -> Promise    R.say(key, line, secs)    R.sayAs(key, line, secs)    R.hush()    R.next(key, pool)
//   R.play(name, gen, end, o)   R.beat(name)   R.skip()   R.cut()   R.dip(fn)   R.freeze(on)   R.cam.{on,aim,follow,shake,off}

export function makeRuntime(R) {
  const { rig, hud, controls } = R;
  const refreshQuest = (force) => R.refreshQuest?.(force);
  // timers and tweens on the story's clock (deterministic on the capture tool's virtual clock); tag: who owns it
  const timers = [];
  R.later = (s, fn, tag = null) => {
    const t = { at: R.clock + s, fn, tag };
    timers.push(t);
    return t;
  };
  const tweens = [];
  R.tween = (dur, fn, tag = null) => {
    const t = { t0: R.clock, dur: Math.max(1e-3, dur), fn, tag, done: null };
    t.promise = new Promise((r) => (t.done = r));
    tweens.push(t);
    fn(0);
    return t;
  };
  R.dropTag = (tag) => {
    for (let i = timers.length - 1; i >= 0; i--) if (timers[i].tag === tag) timers.splice(i, 1);
    for (let i = tweens.length - 1; i >= 0; i--)
      if (tweens[i].tag === tag) {
        const t = tweens.splice(i, 1)[0];
        t.done?.();
      }
  };

  // ---- talk: chains the player steps through (E), captions the story times itself, and a queue for the rest ----------
  let talkGen = 0;
  const card = (key, line) => ({ ...(SPEAKER[key] || { who: key }), line });
  /** a chain of cards [{ who, name, line }] the player steps through; stops if one is closed, walked off or replaced */
  R.chat = async (cards) => {
    const h = hud();
    if (!h?.talk || !cards?.length) return 'none';
    const my = ++talkGen;
    capTok = null;
    for (const c of cards) {
      if (my !== talkGen) return 'replaced';
      const how = await h.talk({ who: c.who, name: c.name, line: c.line, stay: c.stay });
      if (how !== 'next') return how;
    }
    return 'next';
  };
  /** a caption now: shown for secs (stays up wherever she walks), then closed unless something else replaced it */
  let capTok = null, capUntil = -1;
  R.say = (key, line, secs = 3, o = {}) => {
    const h = hud();
    if (!h?.talk || !line) return;
    talkGen++;
    const tok = {};
    capTok = tok;
    capUntil = R.clock + secs;
    const sp = SPEAKER[key] || { who: key };
    h.talk({ who: sp.who, name: o.name ?? sp.name, line, stay: true });
    R.later(secs, () => {
      if (capTok === tok && h.state?.talk) h.talk(null);
      if (capTok === tok) capTok = null;
    }, o.tag ?? 'cut');
  };
  /** a caption in its turn: waits for whatever is on the card now (a talk, another caption), never in a cutscene */
  const queue = [];
  R.sayAs = (key, line, secs = 3) => {
    if (!line || !hud()?.talk) return;
    if (queue.length > 3) queue.shift();
    queue.push({ key, line, secs, at: R.clock });
  };
  function queueStep() {
    if (!queue.length || cut) return;
    if (hud()?.state?.talk || R.clock < capUntil + 0.25) return;
    const q = queue.shift();
    if (R.clock - q.at > 14) return; // (stale: the moment has gone)
    R.say(q.key, q.line, q.secs, { tag: 'say' });
  }
  R.hush = () => {
    capTok = null;
    capUntil = -1;
    queue.length = 0;
    const h = hud();
    if (h?.state?.talk) h.talk(null);
  };
  // rotating pools: each call takes the next line of that pool
  const rot = new Map();
  R.next = (key, list) => {
    if (!list?.length) return null;
    const i = rot.get(key) ?? 0;
    rot.set(key, i + 1);
    return list[i % list.length];
  };

  // ---- the cutscene runner ----------------------------------------------------------------------------------------
  // A scene is a generator stepped on the story's clock (no promises, so a capture's one long __isle.advance plays it
  // through exactly as play does). It yields what it waits for: seconds (a number), a test (a function, checked every
  // step, at most 120 s), or { test, max, hold }. Esc skips: it closes the generator and its end(skipped) puts the
  // world in the scene's end state either way. E steps (R.stepCut): the caption closes and a timed wait ends now, so
  // the scene goes on to its next line; a wait marked hold (the arrow's flight, the dawn) is watched to its end.
  let cut = null;
  let lastCut = null;
  R.cut = () => cut;
  R.beat = (name) => {
    if (!cut) return;
    cut.beat = name;
    cut.beats[name] = +(R.clock - cut.t0).toFixed(2);
    R.emit(name, { scene: cut.name });
  };
  const overlay = makeOverlay();
  R.overlay = overlay;
  /** a dip to dark around fn (play only: captures and shots cut straight); use as yield* R.dip(fn) */
  R.dip = function* (fn) {
    if (!R.live) {
      fn?.();
      return;
    }
    overlay.dip(true, 300);
    yield 0.34;
    fn?.();
    yield 0.05;
    overlay.dip(false, 420);
  };
  const waitOf = (v) => {
    if (typeof v === 'number') return { at: R.clock + v };
    if (typeof v === 'function') return { at: R.clock + 120, test: v };
    if (v && typeof v === 'object') return { at: R.clock + (v.max ?? 120), test: v.test, hold: !!v.hold };
    return { at: R.clock };
  };
  const met = (w) => {
    if (!w || R.clock >= w.at) return true;
    if (!w.test) return false;
    try {
      return !!w.test();
    } catch {
      return true;
    }
  };
  function stepCut(c) {
    let guard = 0;
    while (cut === c && guard++ < 64) {
      if (c.wait && !met(c.wait)) return;
      let r;
      try {
        r = c.it.next();
      } catch (e) {
        console.error(`[story] scene "${c.name}" failed:`, e);
        return finishCut(c);
      }
      if (cut !== c) return; // (it started another scene, or was skipped from inside)
      if (r.done) return finishCut(c);
      c.wait = waitOf(r.value);
    }
  }
  function finishCut(c) {
    if (c.finished) return;
    c.finished = true;
    if (cut === c) cut = null;
    R.dropTag('cut');
    try {
      c.end?.(c.skipped, c);
    } catch (e) {
      console.error(`[story] scene "${c.name}" end failed:`, e);
    }
    if (!cut) {
      R.hush();
      R.cam.off(c.o.camBack);
      R.freeze(false);
      overlay.skip(false);
      if (R.live) overlay.dip(false, 200);
      hud()?.cinema?.(false);
    }
    R.emit('scene', { scene: c.name, phase: 'end', skipped: c.skipped });
    refreshQuest(true);
  }
  /** play a scene: gen(c) a generator function, end(skipped, c) its end state. She holds still, the camera is the story's */
  R.play = (name, gen, end, o = {}) => {
    if (cut) {
      cut.skippable = true;
      R.skip();
    }
    const c = { name, t0: R.clock, wait: null, skipped: false, finished: false, beat: null, beats: {}, skippable: o.skippable !== false, end, o };
    cut = c;
    lastCut = c;
    R.hush();
    R.freeze(true);
    R.cam.on();
    hud()?.quest?.(null);
    hud()?.cinema?.(true);
    if (R.live && c.skippable) overlay.skip(true);
    R.emit('scene', { scene: name, phase: 'start' });
    c.it = gen(c);
    stepCut(c);
    return c;
  };
  /** E in a scene: the caption closes and the scene goes on to its next line (never past a held wait or a test) */
  R.stepCut = () => {
    const c = cut;
    if (!c || c.skipped) return false;
    const had = !!capTok;
    if (had) {
      capTok = null;
      capUntil = -1;
      const h = hud();
      if (h?.state?.talk) h.talk(null);
    }
    if (c.wait && !c.wait.test && !c.wait.hold && c.wait.at > R.clock) {
      c.wait.at = R.clock;
      c.steps = (c.steps || 0) + 1;
      R.emit('step', { scene: c.name });
      return true;
    }
    return had;
  };
  R.skip = () => {
    const c = cut;
    if (!c || c.skipped || !c.skippable) return false;
    c.skipped = true;
    try {
      c.it.return();
    } catch (e) {
      console.error(`[story] scene "${c.name}" skip failed:`, e);
    }
    finishCut(c);
    return true;
  };

  // ---- holding her still, and the camera (the controls' camHold: the story frames the action at az 45) --------------
  R.freeze = (on) => {
    const c = controls();
    if (!c) return;
    if (on) c.debugWalk?.(0, 0, 1e6);
    else c.debugWalk?.(0, 0, 0);
  };
  const camS = { on: false, prev: null, follow: null, followK: 2.2, shake: null };
  R.camS = camS;
  R.cam = {
    on() {
      const c = controls();
      if (!camS.on) camS.prev = { ppu: rig.goal.ppu, az: rig.goal.azimuth, ease: { ...rig.ease } };
      camS.on = true;
      camS.follow = null;
      if (c) c.camHold = true;
      rig.goal.azimuth = 45;
    },
    /** aim at (x, y, z) at ppu; o.cut jumps there, o.ease / o.zoom / o.turn set the glide rates, o.az turns the view */
    aim(x, y, z, ppu, o = {}) {
      camS.follow = null;
      rig.goal.target.set(x, y, z);
      if (ppu) rig.goal.ppu = ppu;
      rig.goal.azimuth = o.az ?? 45;
      rig.ease.target = o.ease ?? 2.4;
      rig.ease.ppu = o.zoom ?? o.ease ?? 2.0;
      if (o.turn) rig.ease.azimuth = o.turn;
      if (o.cut) rig.cut();
    },
    /** keep aiming at fn() (a point, re-read every step), softly */
    follow(fn, ppu, o = {}) {
      camS.follow = fn;
      camS.followK = o.k ?? 2.2;
      if (ppu) rig.goal.ppu = ppu;
      rig.ease.target = o.ease ?? 3;
      rig.ease.ppu = o.zoom ?? 1.6;
      if (o.az !== undefined) rig.goal.azimuth = o.az;
      if (o.turn) rig.ease.azimuth = o.turn;
      if (o.cut) {
        const p = fn();
        if (p) rig.goal.target.set(p.x, p.y, p.z);
        rig.cut();
      }
    },
    shake(k = 0.22, secs = 0.5) {
      camS.shake = { t0: R.clock, k, secs };
    },
    off(back) {
      const c = controls();
      if (!camS.on) return;
      camS.on = false;
      camS.follow = null;
      if (c) c.camHold = false;
      const pv = camS.prev || {};
      rig.goal.azimuth = pv.az ?? 45;
      rig.goal.ppu = (c?.player && c.zoomOf?.(c.mode)) || pv.ppu || 19;
      rig.ease.target = back?.ease ?? 2.2;
      rig.ease.ppu = back?.ease ?? 2.2;
      rig.ease.azimuth = back?.turn ?? 1.8;
      c?.recentre?.();
      R.later(3, () => {
        if (!camS.on && pv.ease) Object.assign(rig.ease, pv.ease);
      });
    },
    get active() {
      return camS.on;
    },
  };
  const shakeOff = new THREE.Vector3();
  R.card = card;
  R.lastCut = () => lastCut;
  R.caption = () => !!capTok;
  R.rot = rot;
  /** drop the playing scene without its end state (a new game over a cutscene) */
  R.dropCut = () => {
    if (!cut) return;
    const c = cut;
    c.end = null;
    c.skippable = true;
    R.skip();
    cut = null;
  };

  /** one step of the story's clock: the shake's offset off the rig, timers, tweens, the scene, the camera's follow */
  function step(dt) {
    if (shakeOff.lengthSq()) {
      rig.target.sub(shakeOff);
      shakeOff.set(0, 0, 0);
    }
    for (let i = timers.length - 1; i >= 0; i--) {
      const t = timers[i];
      if (R.clock >= t.at) {
        timers.splice(i, 1);
        try {
          t.fn();
        } catch (e) {
          console.error('[story] timer failed', e);
        }
      }
    }
    for (let i = tweens.length - 1; i >= 0; i--) {
      const t = tweens[i];
      const k = Math.min(1, (R.clock - t.t0) / t.dur);
      try {
        t.fn(k);
      } catch (e) {
        console.error('[story] tween failed', e);
        tweens.splice(i, 1);
        continue;
      }
      if (k >= 1) {
        tweens.splice(i, 1);
        t.done?.();
      }
    }
    if (cut) stepCut(cut);
    if (camS.on && camS.follow) {
      const p = camS.follow();
      if (p) {
        const k = 1 - Math.exp(-dt * camS.followK);
        rig.goal.target.x += (p.x - rig.goal.target.x) * k;
        rig.goal.target.y += (p.y - rig.goal.target.y) * k;
        rig.goal.target.z += (p.z - rig.goal.target.z) * k;
      }
    }
  }
  /** after the rig has eased: this frame's shake */
  function post() {
    const sk = camS.shake;
    if (!sk) return;
    const u = (R.clock - sk.t0) / sk.secs;
    if (u >= 1) camS.shake = null;
    else {
      if (shakeOff.lengthSq()) rig.target.sub(shakeOff);
      const a = sk.k * Math.pow(1 - u, 2);
      const tt = R.clock * 47;
      shakeOff.set(Math.sin(tt) * a, Math.sin(tt * 1.37 + 1) * a * 0.6, Math.cos(tt * 0.83 + 2) * a);
      rig.target.add(shakeOff);
    }
  }
  return { step, post, queueStep, stats: () => ({ timers: timers.length, tweens: tweens.length, scene: cut?.name || null }) };
}
