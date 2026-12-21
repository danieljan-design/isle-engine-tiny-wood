import { NAMES, SPEAKER, QUEST, BRIEFING, BRIEFING_ANSWER, BRIEFING_LAST, ALDER_COUNT, ALDER_HINT, LINES, BEATS as SAY, TOAD_ANSWERS } from './story-lines.js';
import { makeBrazier, makeCache, makeMarker } from './story-props.js';
import { makeRuntime } from './story-run.js';
import { makeBeats, BEAT_IDS, BEACONS, BEACON_BEAT, PLACES } from './story-beats.js';
import { makeScenes } from './story-scenes.js';

// Tiny Wood's story, dark (docs/tinywood/STORY-gloam.md; notes in docs/tinywood/story.md). Builds after the foes
// (index.js MODULES). It owns the story's state and save, the quest line, every line of talk (story-lines.js), the E
// prompts on the beacons and the great lantern, the cutscene runner and its camera; who stands where and what ends a
// beat is story-beats.js; the opening, the finale and the test `goto` are story-scenes.js. What it moves belongs to
// the owners (props' lanterns and beacons, the hall's great lantern, dark's webs, cocoons, cage and stones, the folk,
// the foes).
//
// Nine beats: wake, hall, stump, mere, tower, shroud, camp, lair, lantern; then 'after'. The night is held until the
// finale, then the dawn.
//
// API (ctx.modules.story): passed(beatId), beacons() (0..5 lit; seeds() is the old name), beat / step, done(),
// ownsSky() (true until the dawn: the HUD hides its time, weather and season controls), flipHour(),
// reset(o) (the HUD's "Start the story again"), skip(), state, toad (who Old Toad answers: toad.answers, toad.add),
// names (NAMES). World events out: 'story' { what, beat, source: 'story', ... } (the list is in the doc), 'seeds'
// { n, id } when a beacon lights (the HUD re-reads its marks).
// Saved in localStorage 'tinywood.story' v 2 (?save=0 neither reads nor writes; shots never write unless ?save=1).
// A shot or a capture with no save loads quietly: nothing in the world is touched and passed() answers true.
// Test hooks: window.__tinywoodStory (goto, beat, skip, state, muster, R).

const KEY = 'tinywood.story';
const NIGHT = 22; // the hour the story holds until the finale
const idx = (b) => BEAT_IDS.indexOf(b);
const ALIAS = { elder: 'alder', lamplighter: 'wick', baker: 'bramble', kid: 'pip' };

const fresh = () => ({ v: 2, beat: 'wake', lit: [0, 0, 0, 0, 0], f: {}, w: {}, g: {}, saved: 0, cp: null, jawAt: null });

export async function build(ctx) {
  const t0 = performance.now();
  const { world, env, rig, engine, params, scene } = ctx;
  const L = ctx.layout;
  const M = ctx.modules || {};
  const P = (k) => params?.get?.(k) ?? null;
  const shot = !!P('shot') || (typeof window !== 'undefined' && !!window.__isleCapture);
  const saveOff = P('save') === '0' || (shot && P('save') !== '1');
  const props = M.props || null, npcs = M.npcs || null, dark = M.dark || null;
  const lanterns = props?.lanterns || null;
  const hall = props?.hamlet?.hall || null;
  const GL = hall?.greatLantern || props?.hamlet?.greatLantern || null;
  const sky = () => ctx.modules.sky || null;
  const controls = () => ctx.controls || ctx.modules.characters?.controls || null;
  const hud = () => ctx.app?.hud || null;

  // ---- the state, saved --------------------------------------------------------------------------------------------
  let st = fresh();
  let running = false; // the story drives the world (false: a quiet load in a shot, nothing is touched)
  const store = {
    load() {
      if (P('save') === '0') return null;
      try {
        const s = JSON.parse(window.localStorage.getItem(KEY) || 'null');
        return s && s.v === 2 && Array.isArray(s.lit) && BEAT_IDS.includes(s.beat) ? s : null;
      } catch {
        return null;
      }
    },
    save() {
      if (saveOff) return;
      try {
        window.localStorage.setItem(KEY, JSON.stringify(st));
      } catch {
        /* storage blocked: the story still plays, it just forgets */
      }
    },
    clear() {
      if (saveOff) return;
      try {
        window.localStorage.removeItem(KEY);
      } catch {
        /* nothing to clear */
      }
    },
  };
  const litCount = () => st.lit.reduce((n, b) => n + (b ? 1 : 0), 0);
  /** the five beacons lit: the story's count, or (a quiet load) the braziers burning in the world */
  const beacons = () => {
    if (running) return litCount();
    let k = 0;
    for (const id of BEACONS) if (lanterns?.get?.(`clock.${id}`)?.state === true) k++;
    return k;
  };
  /** is that beat behind her (true for all of them while the story is not running: free play locks nothing) */
  const passed = (id) => (!running ? true : idx(id) >= 0 ? idx(st.beat) > idx(id) : false);

  // ---- the runtime the beats and the scenes share (R) --------------------------------------------------------------
  const R = {
    ctx, world, env, rig, engine, scene, L, M, shot, props, npcs, dark, lanterns, hall, GL, sky, controls, hud,
    clock: 0,
    restoring: false,
    get st() {
      return st;
    },
    running: () => running,
    beacons,
    passed,
    save: () => store.save(),
    emit(what, d = {}) {
      world.emit('story', { what, beat: st.beat, step: st.beat, source: 'story', ...d });
    },
  };
  R.sorrel = () => controls()?.heroes?.elf || M.characters?.elf || controls()?.list?.find?.((h) => h.kind === 'elf') || controls()?.player || null;
  R.played = () => controls()?.player || null;
  const H = (x, z) => (world.standHeight ? world.standHeight(x, z) : world.heightAt(x, z));
  R.H = H;
  R.setFlag = (k, v = 1) => {
    if (st.f[k] === v) return;
    st.f[k] = v;
    store.save();
    R.emit('flag', { flag: k });
    refreshQuest();
  };
  /** where she wakes if she falls (saved: a reload starts there too) */
  R.checkpoint = (x, z, yawDeg = 0, level = null) => {
    const h = R.sorrel();
    // she wakes on the highest surface there (hero.place): under a roof that is the roof. If the top surface is not
    // the level she stands on (or the level asked for), take the nearest spot where it is; none: keep the old one.
    const want = level ?? (h && Math.hypot(h.pos.x - x, h.pos.z - z) < 0.5 ? h.pos.y : world.heightAt(x, z));
    if (Math.abs(H(x, z) - want) > 0.7) {
      let got = null;
      for (let i = 1; i <= 60 && !got; i++) {
        const a = i * 2.4, r = 0.4 + i * 0.12;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if ((!world.walkable || world.walkable(px, pz)) && Math.abs(H(px, pz) - want) < 0.5) got = [px, pz];
      }
      if (!got) return R.emit('checkpoint', { x, z, kept: true });
      [x, z] = got;
    }
    R.beats?.noteCleared?.();
    h?.setCheckpoint?.(x, z, (yawDeg * Math.PI) / 180);
    st.cp = [+x.toFixed(2), +z.toFixed(2), Math.round(yawDeg)];
    store.save();
    R.emit('checkpoint', { x, z });
  };

  // ---- the runtime: timers, talk, the cutscene runner and its camera (story-run.js) -----------------------------------
  const RT = makeRuntime(R);
  const card = R.card;
  const overlay = R.overlay;

  // ---- the props the story places: two braziers, two quiver caches, the jaw's marker ---------------------------------
  const B = makeBeats(R);
  R.beats = B;
  const things = { braziers: {}, caches: {}, doors: {} };
  function placeBrazier(key, x0, z0, lit, size = 0.9) {
    const [x, z] = B.clear(x0, z0, 0.6);
    const y = world.heightAt(x, z);
    const k = size / 0.9;
    const b = makeBrazier(size);
    b.group.position.set(x, y, z);
    scene.add(b.group);
    world.addCollider?.({ x, z, r: 0.32 * k, kind: 'brazier' });
    const light = engine.addLight?.({ pos: [x, y + 1.6 * k, z], radius: 7.5 * (0.4 + 0.6 * k), color: '#cde7ff', intensity: 3.6 * (0.4 + 0.6 * k), flicker: 'brazier', flickerAmt: 0.3, on: false });
    const flame = world.flames?.add({ id: `story:brazier:${key}`, x, y: y + 1.4 * k, z, lit: () => b.flame.visible });
    const o = {
      x, y, z, b, light, flame,
      get lit() {
        return b.flame.visible;
      },
      set(on, flare = false) {
        const was = b.flame.visible;
        b.set(on);
        if (light) light.on = !!on;
        if (on && !was && flare) ctx.fx?.sparks?.(x, y + 1.5 * k, z, { n: 16, color: '#dff1ff', up: 1.4, speed: 1.2 });
      },
    };
    o.set(!!lit);
    things.braziers[key] = o;
    return o;
  }
  function placeCache(key, x0, z0) {
    const [x, z] = B.clear(x0, z0, 0.7);
    const y = world.heightAt(x, z);
    const g = makeCache();
    g.position.set(x, y, z);
    g.rotation.y = 0.8;
    g.visible = false;
    scene.add(g);
    things.caches[key] = { x, y, z, group: g };
    return things.caches[key];
  }
  // the arena doors: the checkpoint's own spot, a cache beside it, and (the lair) a brazier on the arena's rim
  {
    const d1 = B.clear(PLACES.skarnDoor.x, PLACES.skarnDoor.z, 0.6);
    things.doors.skarn = d1;
    placeCache('skarn', d1[0] - 1.2, d1[1] + 1.3);
    const d2 = B.clear(PLACES.lairDoor.x, PLACES.lairDoor.z, 0.6);
    things.doors.mother = d2;
    placeCache('lair', d2[0] + 1.3, d2[1] - 1.2);
    // the lair's brazier stands on the rim of her floor, on the door's side: fire for a lit arrow has to be inside the
    // silk (an arrow loosed from farther than 9 m from her post bounces: foes-mother.js MOTHER.ward)
    {
      const A = M.lowlands?.arena || { x: 10, z: 79, r: 7 };
      const dx = d2[0] - A.x, dz = d2[1] - A.z, dl = Math.hypot(dx, dz) || 1;
      const rr = (A.r ?? 7) + 1.0;
      placeBrazier('lair', A.x + (dx / dl) * rr, A.z + (dz / dl) * rr, false);
      // (the final round) a small one at the nursery's mouth, round the far side of her floor: fire for the egg
      // sacs, which no arrow reaches from the door's side. The way to it runs round her rim, outside her 7 m
      placeBrazier('nursery', 1.8, 80.4, false, 0.55);
    }
    // the old watch brazier at the tower's foot: it catches when the torch bearer's oil goes up
    placeBrazier('tower', 26.4, -27.4, false);
  }
  R.doorAt = (which) => things.doors[which];
  R.things = things;
  const marker = makeMarker();
  scene.add(marker);
  const markLight = engine.addLight?.({ pos: [0, 0, 0], radius: 5, color: '#cde7ff', intensity: 2.2, flicker: 0.1, on: false });
  // the crow keeps out of the lair (npcs-robin.js: a list of places it will not land)
  {
    const A = M.lowlands?.arena || { x: 10, z: 79 };
    const crow = npcs?.crow || npcs?.robin;
    if (crow?.noLand) crow.noLand.push({ x: A.x, z: A.z, r: 26, by: 'story' });
  }

  // ---- the interactables --------------------------------------------------------------------------------------------
  const beaconIts = BEACONS.map((id) => {
    const l = lanterns?.get?.(`clock.${id}`);
    if (!l) return null;
    return world.addInteractable({
      id: `story:beacon:${id}`,
      pos: [l.x, l.y + 0.9, l.z],
      r: 0.95,
      label: 'Light the beacon',
      icon: 'beacon',
      reachUp: 3,
      promptY: l.y + 2.1,
      gesture: 'reach',
      enabled: false,
      onInteract: () => {
        if (R.cut()) return;
        R.later(0.45, () => lanterns.set(`clock.${id}`, true, 'hand'), 'story');
      },
    });
  });
  const greatIt = GL
    ? world.addInteractable({
        id: 'story:great',
        pos: [GL.x, GL.y + 0.9, GL.z],
        r: 1.0,
        label: 'Look at the great lantern',
        icon: 'beacon',
        enabled: false,
        onInteract: () => R.sayAs('sorrel', st.beat === 'lantern' ? SAY.greatWants : SAY.greatDead, 3.4),
      })
    : null;
  const shore = dark?.stones?.shore || [-15.2, 28.3];
  const shoreIt = world.addInteractable({
    id: 'story:toad:shore',
    pos: [shore[0], world.heightAt(shore[0], shore[1]) + 0.6, shore[1] + 0.6],
    r: 1.7,
    label: `Call to ${NAMES.toad}`,
    icon: 'hand',
    gesture: 'wave',
    enabled: false,
    onInteract: () => callToad(),
  });
  const cacheIts = Object.entries(things.caches).map(([key, c]) =>
    world.addInteractable({
      id: `story:cache:${key}`,
      pos: [c.x, c.y + 0.5, c.z],
      r: 0.9,
      label: 'Take arrows',
      icon: 'bow',
      gesture: 'reach',
      enabled: false,
      onInteract: (h) => {
        (h || R.sorrel())?.refill?.();
        R.emit('refill', { by: 'cache', key });
      },
    }),
  );
  const jawIt = world.addInteractable({
    id: 'story:jaw',
    pos: [0, 0, 0],
    r: 1.0,
    label: 'Take the iron jaw',
    icon: 'hand',
    gesture: 'reach',
    enabled: false,
    onInteract: () => {
      R.setFlag('jaw');
      R.emit('jaw');
      R.sayAs('sorrel', SAY.jaw, 3.4);
    },
  });
  const wardenIts = (npcs?.wardens?.list || []).map((g, i) =>
    world.addInteractable({
      id: `story:warden:${i}`,
      pos: [g.pos.x, g.pos.y + 0.8, g.pos.z],
      r: 1.0,
      label: 'Talk',
      icon: 'talk',
      enabled: false,
      onInteract: (h) => {
        g.body?.face?.(h?.pos?.x ?? g.pos.x, h?.pos?.z ?? g.pos.z);
        g.gesture?.('nod');
        const line = R.next(`warden.${stage()}`, LINES.warden[stage()] || LINES.warden.siege);
        if (line) R.chat([card('warden', line)]);
      },
    }),
  );
  R.its = { beacons: beaconIts, great: greatIt, shore: shoreIt, caches: cacheIts, jaw: jawIt, wardens: wardenIts };
  function syncIts() {
    const on = running && !R.cut();
    BEACONS.forEach((id, i) => {
      if (beaconIts[i]) beaconIts[i].enabled = on && !st.lit[i] && B.mayLight(id);
    });
    if (greatIt) greatIt.enabled = on && st.beat !== 'after';
    shoreIt.enabled = on && st.beat === 'mere' && !st.f.stones;
    const at = idx(st.beat);
    const show = { skarn: running && ((st.beat === 'camp' && !!st.f.cage) || at > idx('camp')), lair: running && at >= idx('lair') };
    Object.keys(things.caches).forEach((key, i) => {
      things.caches[key].group.visible = show[key];
      cacheIts[i].enabled = on && show[key];
    });
    const jaw = running && !!st.f.skarn && !st.f.jaw && !!st.jawAt;
    jawIt.enabled = on && jaw;
    marker.visible = jaw;
    if (markLight) markLight.on = jaw;
    if (jaw) {
      const y = H(st.jawAt[0], st.jawAt[1]);
      jawIt.pos.set(st.jawAt[0], y + 0.4, st.jawAt[1]);
      marker.position.set(st.jawAt[0], y + Math.sin(R.clock * 2.2) * 0.08, st.jawAt[1]);
      marker.userData.shard.rotation.y = R.clock * 1.6;
      markLight?.pos.set(st.jawAt[0], y + 1.3, st.jawAt[1]);
    }
    // the two braziers catch as their moment comes (the torch bearer's oil, the lair's door)
    const tb = things.braziers.tower, lb = things.braziers.lair;
    // (a quiet load, a still with no story running: the wood as free play has it, both burning)
    const towerOn = !running || !!st.f.torch || st.beat === 'after';
    if (tb && towerOn !== tb.lit) tb.set(towerOn, running);
    const lairOn = !running || !!st.f.door2 || at > idx('lair');
    if (lb && lairOn !== lb.lit) lb.set(lairOn, running);
    const nb = things.braziers.nursery;
    if (nb && lairOn !== nb.lit) nb.set(lairOn, false);
    const ws = npcs?.wardens;
    wardenIts.forEach((it, i) => {
      const g = ws.list[i];
      it.enabled = on && i < (ws.shown || 0) && !g.st?.hidden;
      it.pos.set(g.pos.x, g.pos.y + 0.8, g.pos.z);
    });
  }

  // ---- the scenes (story-scenes.js) --------------------------------------------------------------------------------
  const S = makeScenes(R);
  R.scenes = S;

  // ---- beats ----------------------------------------------------------------------------------------------------------
  R.setBeat = (beat) => {
    if (!BEAT_IDS.includes(beat) || st.beat === beat) return;
    const from = st.beat;
    st.beat = beat;
    st.g = {};
    store.save();
    R.emit('beat', { from, to: beat });
    onBeat(beat);
    hud()?.vigils?.();
    refreshQuest(true);
  };
  function onBeat(beat) {
    if (GL) GL.armed = beat === 'lantern';
    if (npcs?.wick) npcs.wick.relights = beat === 'after';
    hall?.cover?.(beat === 'after'); // the dead on the green under pale shrouds after the dawn
    if (beat === 'hall') {
      R.checkpoint(PLACES.wake.x, PLACES.wake.z, PLACES.wake.yaw);
      npcs?.alder?.hold?.(false);
    }
    if (beat === 'lantern') S.gather(true);
  }
  /** Mother Alder's briefing (the wake beat's end) */
  async function brief() {
    if (briefing) return;
    briefing = true;
    const cards = [...BRIEFING.map((l) => card('alder', l)), card('sorrel', BRIEFING_ANSWER), card('alder', BRIEFING_LAST)];
    const how = await R.chat(cards);
    briefing = false;
    if (how !== 'next' || st.beat !== 'wake') return;
    R.emit('briefed');
    R.setBeat('hall');
  }
  let briefing = false;

  // ---- Old Toad --------------------------------------------------------------------------------------------------------
  // who he answers: a list anyone may add to (story.toad.add). Each is asked in turn when she talks to him; the first
  // that returns cards has the talk. The story's own two are first.
  const toadAnswers = [
    { id: 'story:toll', answer: () => (st.beat === 'mere' && st.f.stones && !st.lit[2] ? [card('toad', SAY.toadRock)] : null) },
    {
      id: 'story:trophy',
      answer: () => {
        if (!st.f.jaw || st.f.jawGiven) return null;
        R.setFlag('jawGiven');
        npcs?.toad?.snap?.();
        return SAY.toadJaw.map((l) => card('toad', l));
      },
    },
  ];
  const toadApi = {
    names: TOAD_ANSWERS,
    answers: toadAnswers,
    /** add({ id, answer(hero, state) -> [{ who, name, line }] | null }) : asked after the story's own */
    add(a) {
      if (a && typeof a.answer === 'function') toadAnswers.push(a);
      return a;
    },
    list: () => toadAnswers.map((a) => a.id),
  };
  /** E on the south shore: the toll, then the stones */
  async function callToad() {
    if (R.cut() || st.beat !== 'mere') return;
    const toad = npcs?.toad;
    const h = R.sorrel();
    if (h && toad?.lookAt) toad.lookAt(h.pos);
    toad?.croak?.();
    if (!st.f.asked) {
      const how = await R.chat(SAY.toadAsk.map((l) => card('toad', l)));
      if (how !== 'next') return;
      R.setFlag('asked');
      R.emit('toll', { what: 'asked' });
    } else if (!st.f.eye) R.chat([card('toad', SAY.toadWait)]);
    else if (!st.f.stones) {
      toad?.snap?.();
      const how = await R.chat(SAY.toadPaid.map((l) => card('toad', l)));
      if (how === 'replaced') return;
      R.setFlag('stones');
      dark?.stones?.set?.(true);
      R.emit('toll', { what: 'paid' });
      R.emit('stones');
    }
  }

  // ---- talking ----------------------------------------------------------------------------------------------------
  const stage = () => (st.beat === 'after' ? 'after' : st.beat === 'lantern' ? 'lantern' : st.beat === 'wake' ? 'wake' : idx(st.beat) >= idx('camp') ? 'hunt' : 'siege');
  const usual = (who) => {
    const sg = stage();
    const pool = LINES[who]?.[sg] || LINES[who]?.siege || null;
    const line = R.next(`${who}.${sg}`, pool);
    return line ? [card(who, line)] : null;
  };
  function onTalk(d) {
    if (R.cut() || !running) return;
    const who = ALIAS[d.who] || d.name || d.who;
    const h = d.actor || R.sorrel();
    let cards = null;
    switch (who) {
      case 'alder': {
        if (st.beat === 'wake') {
          brief();
          return;
        }
        if (st.beat === 'after') cards = usual('alder');
        else {
          cards = [card('alder', ALDER_COUNT[litCount()])];
          if (ALDER_HINT[st.beat]) cards.push(card('alder', ALDER_HINT[st.beat]));
        }
        break;
      }
      case 'bramble': {
        // she heals on E
        if (h && h.hearts < (h.maxHearts ?? 5)) {
          h.heal?.(h.maxHearts ?? 5);
          npcs?.bramble?.gesture?.('tend');
          R.emit('heal', { by: 'bramble' });
          R.say('bramble', R.next('bramble.heal', SAY.heal), 2.6, { tag: 'say' });
          return;
        }
        cards = usual('bramble') || [card('bramble', SAY.healFull)];
        break;
      }
      case 'pip': {
        // he fills the quiver on E (a caption, not a chain: his own game with the berry may follow at once)
        const q = h?.arrows?.quiver || h?.quiver;
        if (q && q.n < q.max) {
          h.refill?.();
          R.emit('refill', { by: 'pip' });
          R.say('pip', R.next('pip.refill', SAY.refill), 2.4, { tag: 'say' });
        } else {
          const line = R.next(`pip.${stage()}`, LINES.pip[stage()]) || SAY.refillFull;
          R.say('pip', line, 2.6, { tag: 'say' });
        }
        return;
      }
      case 'toad': {
        for (const a of toadAnswers) {
          let got = null;
          try {
            got = a.answer(h, api.state);
          } catch (e) {
            console.error(`[story] Old Toad's answer "${a.id}" failed:`, e);
          }
          if (got?.length) {
            cards = got;
            break;
          }
        }
        if (!cards) cards = usual('toad');
        break;
      }
      default:
        if (LINES[who]) cards = usual(who);
    }
    if (cards?.length) R.chat(cards).then(() => refreshQuest());
  }

  // ---- the quest line ---------------------------------------------------------------------------------------------
  function questText() {
    if (!running) return null;
    const f = st.f;
    switch (st.beat) {
      case 'wake':
        return QUEST.wake;
      case 'hall':
        return f.swarm ? QUEST.hallBeacon : QUEST.hallFight;
      case 'stump':
        return st.lit[1] ? QUEST.stumpWarden : f.c0 ? QUEST.stumpBeacon : QUEST.stump;
      case 'mere':
        return f.stones ? QUEST.mereCross : f.eye ? QUEST.merePay : f.asked ? QUEST.mereEye : QUEST.mereAsk;
      case 'tower':
        return f.torch ? QUEST.towerBeacon : QUEST.towerTorch;
      case 'shroud':
        if (!st.lit[4]) return QUEST.shroudBeacon;
        if (!f.gate) return QUEST.shroudGate;
        return QUEST.shroudCut((f.c1 ? 1 : 0) + (f.c2 ? 1 : 0) + (f.c3 ? 1 : 0));
      case 'camp':
        return !f.cage ? QUEST.campCage : !f.door ? QUEST.campRoad : QUEST.campSkarn;
      case 'lair':
        return f.door2 ? QUEST.lairKill : QUEST.lairGo;
      case 'lantern':
        return QUEST.lantern;
      default:
        return QUEST.after;
    }
  }
  let lastQuest = undefined;
  function refreshQuest(force = false) {
    const h = hud();
    if (!h?.quest || R.cut()) return;
    const q = questText();
    if (q !== lastQuest || force) {
      lastQuest = q;
      h.quest(q);
    }
  }
  R.refreshQuest = refreshQuest;
  R.questText = questText;

  // ---- world events ------------------------------------------------------------------------------------------------
  const onTop = (h) => !!h && h.pos.y > PLACES.stumpTopY && Math.hypot(h.pos.x - L.STUMP.x, h.pos.z - L.STUMP.z) < L.STUMP.r;
  R.onTop = onTop;
  world.on((type, d) => {
    if (!d || d.source === 'story') return;
    // (the npcs' 'talk' has no line: the HUD opens nothing for it, the story's answer is the card)
    if (type === 'talk' && !d.line && d.source !== 'eggs') {
      try {
        onTalk(d);
      } catch (e) {
        console.error('[story] talk failed', e);
      }
    } else if (type === 'arrow' && d.phase === 'loose' && d.lit && running && st.beat === 'lantern' && !R.cut()) {
      // the last stand: a lit arrow loosed from the watch's top
      if (onTop(R.sorrel())) S.finale({});
    } else if (type === 'beacon' && d.source === 'hall' && d.id === 'great' && d.on && running && st.beat === 'lantern' && !R.cut() && !R.restoring) {
      // (or she lit it straight: a lit arrow into the glass from wherever she found fire)
      S.finale({ hit: true });
    }
  });

  // ---- the story owns the sky until the dawn (final critic, finding 1) -----------------------------------------------
  // The night is the story's: the hour, the weather, the season and "let the day run" are held from the opening to the
  // dawn. T does one thing, it flips 22:00 and midnight (two eggs want midnight); L, F, Y and the hour nudges do
  // nothing. In free play (no story running) and after the dawn the HUD's keys work as they always did. The HUD asks
  // story.ownsSky() before it shows its own time, weather and season controls.
  const SKY = { hour: NIGHT, weather: null, season: null, free: false };
  const SKY_KEYS = new Set(['KeyT', 'KeyL', 'KeyF', 'KeyY', 'Comma', 'Period']);
  const ownsSky = () => running && st.beat !== 'after' && !SKY.free;
  R.skyHold = SKY;
  /** T while the story owns the sky: 22:00 to midnight and back */
  function flipHour() {
    SKY.hour = SKY.hour === NIGHT ? 0 : NIGHT;
    env.running = false;
    env.setHour(SKY.hour);
    hud()?.toast?.(SKY.hour === 0 ? '<b>Midnight</b>' : '<b>Late evening</b>', { ms: 1700, tag: SKY.hour === 0 ? '00:00' : '22:00' });
    R.emit('hour', { hour: SKY.hour });
    return SKY.hour;
  }
  /** every step of play: whatever moved the sky (a button, a panel, the drifting weather), it goes back */
  function holdSky() {
    if (SKY.weather === null) {
      SKY.weather = env.weather;
      SKY.season = env.season;
    }
    if (!ownsSky() || !R.live || R.cut()) return;
    if (env.running) env.running = false;
    if (!params?.has?.('hour')) {
      const goal = env.hourTween ? env.hourTween.to : env.hour;
      if (Math.abs(goal - SKY.hour) > 0.02 || (env.hourTween && SKY.hour !== goal)) env.setHour(SKY.hour);
    }
    if (env.weather !== SKY.weather) env.setWeather(SKY.weather);
    if (env.season !== SKY.season) env.setSeason(SKY.season, true);
  }

  // ---- keys: Esc skips a cutscene, E steps it (E goes to the talk card first while one is up) -----------------------
  const BLOCK = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyQ', 'KeyG', 'Tab', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'BracketLeft', 'BracketRight', 'KeyT', 'Comma', 'Period', 'KeyL', 'KeyF', 'KeyY', 'KeyO']);
  let talkClosedAt = -99;
  world.on((type) => {
    if (type === 'talk:close' || type === 'talk:next') talkClosedAt = R.clock;
  });
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
    if (!R.cut()) {
      // out of a scene: only the sky's keys are the story's, and only until the dawn
      if (!ownsSky() || !SKY_KEYS.has(e.code)) return;
      e.stopPropagation();
      e.preventDefault();
      if (e.code === 'KeyT' && !e.repeat) flipHour();
      return;
    }
    const talkUp = !!hud()?.state?.talk && !R.caption();
    if (e.code === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      if (hud()?.state?.card) hud().card(null);
      R.skip();
      return;
    }
    if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (talkUp) return; // the HUD steps the card
      e.stopPropagation();
      e.preventDefault();
      if (!e.repeat && R.clock - talkClosedAt > 0.45) {
        // the closing card: E closes it (its scene ends with it). A caption: E steps to the next line, never skips
        if (hud()?.state?.card) hud().card(null);
        else R.stepCut();
      }
      return;
    }
    if (BLOCK.has(e.code)) {
      e.stopPropagation();
      e.preventDefault();
    }
  };
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKey, true);

  // ---- the world as the state says (load, goto, reset) ---------------------------------------------------------------
  /** put everything the story touches into the state st (no cutscenes). o.hero: put her at the checkpoint too */
  function apply(o = {}) {
    if (!running) return;
    R.restoring = true;
    try {
      const at = idx(st.beat);
      B.lampsApply();
      if (GL) {
        if (GL.lit !== (st.beat === 'after')) GL.light(st.beat === 'after');
        GL.armed = st.beat === 'lantern';
      }
      if (npcs?.wick) npcs.wick.relights = st.beat === 'after';
      hall?.cover?.(st.beat === 'after');
      // the stepping stones: under until Old Toad tells
      const stonesUp = at > idx('mere') || (st.beat === 'mere' && !!st.f.stones);
      if (dark?.stones && dark.stones.shown !== stonesUp) dark.stones.set(stonesUp, 0.01);
      // what the bow did to the dressing before the save
      for (const c of dark?.curtains || []) if (st.w[c.id] && !c.fallen) c.fall();
      for (const c of dark?.cocoons || []) if (st.w[c.id] && !c.isCut) c.cut();
      if (st.w.gate && dark?.gate && !dark.gate.burnt) dark.gate.burn();
      if (st.w.cage && dark?.cage && !dark.cage.dropped) {
        dark.cage.drop();
        dark.cage.open?.();
      }
      const trap = ctx.modules.eastland?.trap;
      if (st.w.trap && trap && !trap.dropped) trap.drop();
      if (st.f.skarn) {
        if (dark?.banner && !dark.banner.fallen) dark.banner.fall();
        const eb = ctx.modules.eastland?.banner;
        if (eb && !eb.fallen) eb.fall();
      }
      B.wardensApply();
      things.braziers.tower?.set(!!st.f.torch);
      things.braziers.lair?.set(!!st.f.door2 || at > idx('lair'));
      things.braziers.nursery?.set(!!st.f.door2 || at > idx('lair'));
      // the folk: Mother Alder waits at the hall door until she has spoken; all of them on the green for the last stand
      const alder = npcs?.alder;
      if (alder) {
        if (st.beat === 'wake') {
          alder.place?.(PLACES.alder.x, PLACES.alder.z, Math.atan2(PLACES.wake.x - PLACES.alder.x, PLACES.wake.z - PLACES.alder.z));
          alder.hold?.(true);
        } else if (st.beat !== 'lantern') alder.hold?.(false);
      }
      S.gather(st.beat === 'lantern');
      // her checkpoint, and (a load) her
      const h = R.sorrel();
      const cp = st.cp || [PLACES.wake.x, PLACES.wake.z, PLACES.wake.yaw];
      h?.setCheckpoint?.(cp[0], cp[1], ((cp[2] || 0) * Math.PI) / 180);
      if (o.hero && h) {
        h.place?.(cp[0], cp[1], ((cp[2] || 0) * Math.PI) / 180);
        controls()?.recentre?.();
      }
    } finally {
      R.restoring = false;
    }
    syncIts();
    world.emit('seeds', { n: litCount(), source: 'story' });
    hud()?.vigils?.();
    lastQuest = undefined;
    refreshQuest();
  }
  R.apply = apply;
  /** the story holds the night (only when it may set the clock: never over an hour given in the address) */
  R.night = (force = false) => {
    SKY.hour = NIGHT;
    if (!force && params?.has?.('hour')) return;
    env.setHour(st.beat === 'after' ? S.DAWN.after : NIGHT);
  };

  /**
   * A new game. In play the page loads again with the save cleared (the webs, cocoons and the cage have no way back
   * up otherwise); o.soft or a shot starts over in place (the dressing stays as it is: fine in a fresh page, which is
   * how the test uses it). o.intro: play the opening even in a shot; o.quiet: no opening.
   */
  function reset(o = {}) {
    if (R.live && !o.soft && typeof location !== 'undefined' && (running || store.load())) {
      store.clear();
      R.emit('reset');
      location.reload();
      return true;
    }
    R.dropCut();
    R.dropTag('cut');
    R.dropTag('say');
    R.dropTag('story');
    R.hush();
    R.cam.off();
    R.freeze(false);
    overlay.skip(false);
    hud()?.card?.(null);
    ctx.modules.foes?.clear?.();
    B.forget();
    st = fresh();
    R.rot.clear();
    store.clear();
    running = true;
    const intro = (R.live && !o.quiet) || !!o.intro;
    if (!o.keepHour) R.night(true);
    apply({ hero: true });
    const h = R.sorrel();
    h?.heal?.(h.maxHearts ?? 5);
    h?.refill?.();
    if (intro) S.wake();
    store.save();
    R.emit('reset');
    refreshQuest(true);
    return true;
  }

  // ---- load --------------------------------------------------------------------------------------------------------
  // play (not a shot or a capture): a new game begins with the opening; a saved story picks up at its last checkpoint
  R.live = !shot && P('story-intro') !== '0';
  const saved = store.load();
  let intro = false;
  if (saved) {
    st = { ...fresh(), ...saved, f: { ...(saved.f || {}) }, w: { ...(saved.w || {}) }, g: { ...(saved.g || {}) }, lit: saved.lit.slice(0, 5) };
    running = true;
  } else if (R.live) {
    running = true;
    intro = true;
  }
  if (running) {
    R.night();
    apply();
  } else for (const k in things.braziers) things.braziers[k].set(true); // (a quiet load: free play's wood, both burning)

  // ---- update and post ---------------------------------------------------------------------------------------------
  let started = false;
  let questT = 0;
  function update(dt) {
    R.clock += dt;
    if (!started) {
      started = true;
      // the first step: the controls have their hero. A new game's opening starts here; a save puts her at her checkpoint
      if (intro) S.wake();
      else if (saved && running) apply({ hero: true });
    }
    RT.step(dt);
    S.update(dt);
    holdSky();
    if (running) {
      B.update(dt);
      RT.queueStep();
      syncIts();
      questT -= dt;
      if (questT <= 0) {
        questT = 1;
        refreshQuest();
      }
    }
  }
  const post = () => RT.post();

  // ---- the api and the test hooks ---------------------------------------------------------------------------------
  const api = {
    passed,
    beacons,
    seeds: beacons,
    reset: (o) => reset(o),
    done: () => running && st.beat === 'after',
    get running() {
      return running;
    },
    get beat() {
      return st.beat;
    },
    get step() {
      return st.beat;
    },
    get state() {
      const cut = R.cut(), lastCut = R.lastCut();
      return { ...st, lit: st.lit.slice(), f: { ...st.f }, w: { ...st.w }, g: { ...st.g }, running, beacons: beacons(), seeds: beacons(), scene: cut?.name || null, sceneBeat: cut?.beat || null, T: cut ? +(R.clock - cut.t0).toFixed(2) : null, beats: lastCut?.beats || {}, quest: questText(), clock: +R.clock.toFixed(2) };
    },
    names: NAMES,
    toad: toadApi,
    /** does the story hold the hour, the weather and the season now (true from a new game to the dawn) */
    ownsSky,
    /** T's one job while it does: flip 22:00 and midnight; returns the hour */
    flipHour: () => (ownsSky() ? flipHour() : null),
    skip: () => R.skip(),
    update,
    post,
    stats: () => ({ ...RT.stats(), groups: [...B.live.keys()] }),
  };
  const hooks = {
    /** the world at the start of a beat: 'new' (the opening plays) | a beat id | 'finale' (plays); o.at: seconds or a scene beat */
    goto: (name, o = {}) => S.goto(name, o),
    /** advance the playing scene until it reaches a beat (max seconds); returns the beat's T */
    beat: (name, max = 150) => S.advanceTo(name, max),
    skip: () => R.skip(),
    get state() {
      return api.state;
    },
    beacons,
    passed,
    /** spawn every group of the beat now (stills, the test) */
    muster: (beat, only) => B.muster(beat, only),
    reset: (o) => reset(o),
    R,
    B,
    PLACES,
  };
  if (typeof window !== 'undefined') window.__tinywoodStory = hooks;
  console.info(`[story] built in ${Math.round(performance.now() - t0)} ms: ${running ? `${st.beat}, ${litCount()} of 5 beacons` : 'quiet (a shot, no save)'}${saved ? ' (saved)' : ''}`);
  return api;
}
