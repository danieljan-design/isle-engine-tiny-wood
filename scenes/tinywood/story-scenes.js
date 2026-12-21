import * as THREE from 'three';
import { BEATS as SAY, CARD } from './story-lines.js';
import { makeFireArrow, snapshot } from './story-props.js';
import { BEAT_IDS, PLACES } from './story-beats.js';

// The dark story's cutscenes (story.js runs them; docs/tinywood/story.md has the beats and their times). Each scene is
// a generator on the story's clock: it yields seconds or a test, and the story steps it (R.play). The camera is the
// story's while one plays (az 45); Esc skips to the scene's end state, E steps to the scene's next line.
//
//   wake     a new game: the wide wood with every lantern lit, they go out in a wave from the edges in, the brood comes
//            down, and she wakes by the dead great lantern
//   finale   the last stand: her lit arrow flies from the watch to the great lantern, it lights, every lantern answers
//            in a wave, the webs burn off, the dawn comes
//   coda     the closing card (a picture of the dawn, a title and a line); then free play
// and the test hooks' goto(name) (the world at the start of any beat).

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
/** the whole wood from afar (the opening and the lanterns' wave) */
const WIDE = { x: -3, y: 2, z: -5, ppu: 6 };
/** the dawn: the hour it comes to and how long the light takes; the hour free play settles at after the card.
 *  The wood's night keys are one picture from 20:24 to 04:36, so the clock runs through the rest of the night in
 *  `night` seconds (to `first`) and the light itself has the rest of `secs` to come up; then the dawn stands for
 *  `stand` seconds before the card (final critic 19: the flip to day is seen, and it is the card's picture) */
const DAWN = { hour: 6.6, secs: 14, after: 7.6, first: 4.5, night: 3, stand: 3.2 };
/** the finale's arrow: seconds in the air, how high its arc goes over the straight line, the zoom; az turns the view
 *  side on to the flight (at the play view's 45 it flies straight at the camera and reads as a ball of fire) */
const FLIGHT = { secs: 4.4, arc: 9, ppu: 13, az: 135, turn: 1.4 };

/** what is behind her at the start of each beat (for goto): flags, world notes, beacons (index), wardens saved */
const DONE = {
  hall: { f: ['swarm'], lit: 0 },
  stump: { f: ['c0'], lit: 1, w: ['w1', 'w2', 'c0'], saved: 1 },
  mere: { f: ['asked', 'eye', 'stones'], lit: 2 },
  tower: { f: ['seen', 'torch'], lit: 3 },
  shroud: { f: ['gate', 'c1', 'c2', 'c3'], lit: 4, w: ['k1', 'k2', 'k3', 'gate', 'c1', 'c2', 'c3'], saved: 2 },
  camp: { f: ['cage', 'door', 'skarn'], w: ['cage'], saved: 1 },
  lair: { f: ['door2', 'mother'] },
};
/** where she stands when a goto starts a beat: where the beat before it ended */
const START = {
  wake: [PLACES.wake.x, PLACES.wake.z, PLACES.wake.yaw],
  hall: [PLACES.wake.x, PLACES.wake.z, PLACES.wake.yaw],
  stump: [9.8, 23.9, 300],
  mere: [-9.6, -5.2, 200],
  tower: [-13.4, 30.4, 60],
  shroud: [27.0, -23.0, 250],
  camp: [-30.6, -17.2, 90],
  lair: [88, -24, 180],
  lantern: [PLACES.lairDoor.x, PLACES.lairDoor.z, 45],
  after: [PLACES.wake.x, PLACES.wake.z, PLACES.wake.yaw],
};

export function makeScenes(R) {
  const { world, env, engine, scene, npcs, dark, lanterns, GL } = R;
  const hud = () => R.hud();
  const fx = () => R.ctx.fx || null;
  const hero = () => R.sorrel();
  const story = () => R.ctx.modules.story;
  const folk = () => ['alder', 'wick', 'bramble', 'pip'].map((k) => npcs?.[k]).filter(Boolean);

  // ---- the opening ---------------------------------------------------------------------------------------------------
  function wake() {
    const W = PLACES.wake;
    return R.play('wake', function* () {
      const h = hero();
      // the wood as it was: every lantern burning, the great lantern over the green
      R.restoring = true;
      for (const l of lanterns?.list || []) if (!l.beacon) lanterns.set(l, true);
      GL?.light?.(true);
      R.restoring = false;
      h?.place?.(W.x, W.z, (W.yaw * Math.PI) / 180);
      R.cam.aim(WIDE.x, WIDE.y, WIDE.z, WIDE.ppu, { cut: true });
      R.beat('wide');
      R.say('tale', SAY.intro[0], 4.4);
      yield 4.8;
      // they go out, from the wood's edges in to the hall; the great lantern last
      R.beat('dark');
      const g = { x: GL?.x ?? 15, z: GL?.z ?? 16 };
      let far = 1;
      for (const l of lanterns?.list || []) far = Math.max(far, Math.hypot(l.x - g.x, l.z - g.z));
      for (const l of lanterns?.list || []) {
        if (l.beacon) continue;
        const d = Math.hypot(l.x - g.x, l.z - g.z);
        R.later((1 - d / far) * 4.2, () => lanterns.set(l, false), 'cut');
      }
      R.later(4.5, () => GL?.light?.(false), 'cut');
      R.emit('lanterns-out', { secs: 4.5 });
      R.cam.aim(g.x - 6, 1.5, g.z - 6, 8.5, { ease: 0.35, zoom: 0.3 });
      yield 2.2;
      R.say('tale', SAY.intro[1], 3);
      yield 3.4;
      R.beat('scream');
      R.emit('scream', { x: g.x, z: g.z });
      R.cam.shake(0.12, 0.6);
      R.say('tale', SAY.intro[2], 4.2);
      yield 4.6;
      // she wakes among the dead
      yield* R.dip(() => {
        R.cam.aim(W.x, R.H(W.x, W.z) + 0.8, W.z, 26, { cut: true });
        h?.play?.('rise');
      });
      R.beat('wake');
      R.emit('wake', { x: W.x, z: W.z });
      yield 1.6;
      R.say('sorrel', SAY.introWake, 3);
      yield 3.4;
    }, () => {
      const h = hero();
      h?.place?.(W.x, W.z, (W.yaw * Math.PI) / 180);
      R.apply();
      R.save();
    });
  }

  // ---- the last stand --------------------------------------------------------------------------------------------------
  let arrow = null, arrowLight = null, pic = null;
  const gathered = { on: false };
  /** the folk and the saved wardens round the great lantern for the last stand (off: back to their days) */
  function gather(on) {
    if (!!on === gathered.on) return;
    gathered.on = !!on;
    const g = { x: GL?.x ?? 15, z: GL?.z ?? 16 };
    const spots = [[-1.3, -1.9], [1.5, -1.7], [-2.3, -0.3], [2.1, -0.5]];
    folk().forEach((m, i) => {
      if (on) {
        const [x, z] = R.clearSpot(g.x + spots[i][0], g.z + spots[i][1], 0.4);
        m.place?.(x, z, Math.atan2(g.x - x, g.z - z));
        m.hold?.(true);
      } else m.hold?.(false);
    });
    const Wd = npcs?.wardens;
    if (Wd && on) {
      const ws = [[-2.6, 1.6], [2.7, 1.4], [-3.4, -1.6], [3.3, -1.9]];
      Wd.list.forEach((w, i) => {
        if (i >= (R.st.saved || 0)) return;
        const [x, z] = R.clearSpot(g.x + ws[i][0], g.z + ws[i][1], 0.4);
        Wd.post(i, x, z, Math.atan2(g.x - x, g.z - z));
        w.place?.(x, z, Math.atan2(g.x - x, g.z - z));
      });
    } else if (Wd) R.beats.wardensApply();
  }
  /** every lantern lit in a wave out from the great lantern (instant: all at once) */
  function lightsOn(instant) {
    const g = { x: GL?.x ?? 15, z: GL?.z ?? 16 };
    R.restoring = true;
    for (const l of lanterns?.list || []) {
      const d = Math.hypot(l.x - g.x, l.z - g.z);
      if (instant || l.state === true) lanterns.set(l, true);
      else R.later(0.3 + d / 16, () => lanterns.set(l, true), 'fin');
    }
    R.restoring = false;
  }
  function websBurn() {
    for (const c of dark?.curtains || []) if (!c.fallen) c.burn?.();
    if (dark?.gate && !dark.gate.burnt) dark.gate.burn?.();
    R.emit('webs');
  }
  function finale(o = {}) {
    if (R.st.beat !== 'lantern') return null;
    pic = null;
    return R.play('finale', function* () {
      const h = hero();
      const glass = GL?.glass || [GL?.x ?? 15, (GL?.y ?? 0) + 3, GL?.z ?? 16];
      if (!o.hit) {
        // her arrow, lit, across the wood from the watch
        R.beat('loose');
        if (!arrow) {
          arrow = makeFireArrow();
          arrow.scale.setScalar(2.8); // (seen from across the wood at the cutscene's zoom)
          scene.add(arrow);
          arrowLight = engine.addLight?.({ pos: [0, 0, 0], radius: 9, color: '#ffb35c', intensity: 3.2, flicker: 'torch', on: false }) || null;
        }
        const a = new THREE.Vector3(h?.pos.x ?? -16, (h?.pos.y ?? 10.5) + 1.4, h?.pos.z ?? -22);
        const b = new THREE.Vector3(glass[0], glass[1], glass[2]);
        const p = new THREE.Vector3(), q = new THREE.Vector3();
        const at = (k, out) => out.lerpVectors(a, b, k).setY(lerp(a.y, b.y, k) + Math.sin(Math.PI * k) * FLIGHT.arc);
        arrow.visible = true;
        if (arrowLight) arrowLight.on = true;
        R.say('sorrel', SAY.finale.loose, 2.4);
        R.cam.follow(() => arrow.position, FLIGHT.ppu, { k: 5, zoom: 0.8, az: FLIGHT.az, turn: FLIGHT.turn });
        R.tween(FLIGHT.secs, (k0) => {
          const k = k0 * (0.6 + 0.4 * k0); // (it gathers speed on the way down)
          at(k, p);
          at(Math.min(1, k + 0.01), q);
          arrow.position.copy(p);
          arrow.lookAt(q);
          arrowLight?.pos.copy(p);
          if (Math.random() < 0.5) fx()?.sparks?.(p.x, p.y, p.z, { n: 1, color: '#ffb040', up: 0.2, speed: 0.4 });
        }, 'cut');
        R.emit('flight', { secs: FLIGHT.secs });
        yield { max: FLIGHT.secs, hold: true }; // (E steps a caption, never the flight)
        arrow.visible = false;
        if (arrowLight) arrowLight.on = false;
      }
      // the great lantern takes
      R.beat('great');
      if (GL && !GL.lit) GL.light(true);
      fx()?.sparks?.(glass[0], glass[1], glass[2], { n: 40, color: '#dff1ff', up: 1.6, speed: 2.4 });
      R.cam.shake(0.16, 0.7);
      R.cam.aim(glass[0], glass[1] - 1.2, glass[2], 22, { ease: 1.6, cut: !o.hit });
      for (const m of folk()) m.gesture?.('wave');
      R.say('alder', SAY.finale.great, 3);
      yield 3.4;
      // every lantern in the wood answers
      R.beat('wave');
      lightsOn(false);
      R.cam.aim(WIDE.x, WIDE.y, WIDE.z, WIDE.ppu, { ease: 0.5, zoom: 0.45 });
      R.say('wick', SAY.finale.wave, 3.2);
      yield 4.4;
      // the webs burn off
      R.beat('webs');
      websBurn();
      yield 3.6;
      // and the dawn
      R.beat('dawn');
      R.emit('dawn', { secs: DAWN.secs });
      env.goHour(DAWN.first, DAWN.night);
      yield { max: DAWN.night, hold: true };
      env.goHour(DAWN.hour, DAWN.secs - DAWN.night);
      R.sky()?.beams?.(1, 8);
      R.say('tale', SAY.finale.dawn, 5.5);
      yield { max: DAWN.secs - DAWN.night, hold: true };
      // the dawn stands: the card waits for it, and the card's picture is the dawn, not the night before it
      R.beat('stand');
      yield { max: DAWN.stand, hold: true };
      pic = snapshot(engine, 0.72);
      yield 0.4;
    }, (skipped) => finishFinale(skipped));
  }
  /** the end of the finale, played or skipped: the end state, then the closing card */
  function finishFinale(skipped) {
    R.dropTag('fin');
    if (arrow) arrow.visible = false;
    if (arrowLight) arrowLight.on = false;
    if (GL && !GL.lit) GL.light(true);
    lightsOn(true);
    websBurn();
    if (skipped || Math.abs(env.hourGoal - DAWN.hour) > 0.2) env.setHour(DAWN.hour);
    R.setBeat('after');
    R.emit('end', { skipped });
    coda(skipped);
  }
  /** the closing card: a picture of the wood at dawn, a title and a line; closing it gives her the wood */
  function coda(fromSkip) {
    return R.play('coda', function* () {
      if (fromSkip || !pic) {
        // (skipped: the dawn is set at once; it stands a moment in the wide view before the card takes its picture)
        R.cam.aim(WIDE.x, WIDE.y, WIDE.z, WIDE.ppu, { cut: true });
        yield { max: R.live ? 2.2 : 1.2, hold: true };
      } else yield 0.6;
      R.beat('card');
      const h = hud();
      if (!h?.card) return;
      const image = (!fromSkip && pic) || snapshot(engine, 0.72);
      pic = null;
      h.card({ image, alt: CARD.alt, title: CARD.title, line: CARD.line });
      R.emit('card');
      yield { test: () => !hud()?.state?.card, max: R.live ? 900 : 12 };
    }, () => {
      if (hud()?.state?.card) hud().card(null);
      epilogue();
    }, { camBack: { ease: 1.4 } });
  }
  /** after the end: the folk back at their work, the wardens at their posts, a grey-green morning */
  function epilogue() {
    gather(false);
    R.later(4, () => R.sky()?.beams?.(0, 10), 'story');
    if (R.live && !R.ctx.params?.has?.('hour')) R.later(2, () => env.goHour(DAWN.after, 24), 'story');
    R.refreshQuest(true);
    R.save();
  }

  // ---- the test hooks ---------------------------------------------------------------------------------------------------
  /** the world at the start of a beat: 'new' (the opening plays), any beat id, or 'finale' (plays from the watch's top) */
  function goto(name, o = {}) {
    if (name === 'new') {
      story()?.reset?.({ soft: true, intro: true, keepHour: !!o.keepHour });
      return api.at(o);
    }
    const beat = name === 'finale' ? 'lantern' : name;
    if (!BEAT_IDS.includes(beat)) return `unknown beat "${name}" (new, ${BEAT_IDS.join(', ')}, finale)`;
    story()?.reset?.({ soft: true, quiet: true, keepHour: !!o.keepHour });
    const s = R.st;
    for (const b of BEAT_IDS) {
      if (b === beat) break;
      const d = DONE[b];
      if (!d) continue;
      for (const k of d.f || []) s.f[k] = 1;
      for (const k of d.w || []) s.w[k] = 1;
      s.saved += d.saved || 0;
      if (d.lit !== undefined) s.lit[d.lit] = 1;
    }
    s.beat = beat;
    const p = START[beat];
    const [x, z] = R.clearSpot(p[0], p[1], 0.5);
    s.cp = [x, z, p[2]];
    if (!o.keepHour) R.night(true);
    R.apply({ hero: true });
    if (GL) GL.armed = beat === 'lantern';
    if (name === 'finale') {
      const b = lanterns?.get?.('clock.stump');
      const h = hero();
      if (b && h) h.place?.(b.x + 1.3, b.z + 1.1, Math.atan2((GL?.x ?? 15) - b.x, (GL?.z ?? 16) - b.z));
      R.controls()?.recentre?.();
      finale({});
    }
    R.save();
    R.refreshQuest(true);
    return api.at(o);
  }
  /** advance the world (on __isle's clock) until the scene playing reaches a beat; returns its T */
  function advanceTo(beat, max = 150) {
    const isle = typeof window !== 'undefined' ? window.__isle : null;
    if (!isle?.advance) return null;
    let t = 0;
    while (t < max) {
      const c = R.cut();
      if (c && c.beats[beat] !== undefined) return c.beats[beat];
      if (!c && R.st.beat === 'after' && beat === 'end') return t;
      isle.advance(0.05);
      t += 0.05;
    }
    return null;
  }

  const api = {
    DAWN, WIDE, START,
    wake,
    finale,
    coda,
    gather,
    lightsOn,
    update() {},
    goto,
    advanceTo,
    /** after a goto: o.at a scene beat's name or seconds to advance */
    at(o) {
      if (o.at === null || o.at === undefined) return story()?.state;
      if (typeof o.at === 'number') window.__isle?.advance?.(o.at);
      else advanceTo(o.at, o.max ?? 150);
      return story()?.state;
    },
  };
  return api;
}
