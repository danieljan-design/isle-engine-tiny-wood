import { BEATS as SAY } from './story-lines.js';
import { BARRICADE as HALL_BAR } from './hall-plan.js';

// The dark story's beats: who stands where, and what moves the story on (story.js runs it; docs/tinywood/story.md).
//
// Foes are placed in groups. A group belongs to a beat and is spawned the first time she comes near it while that
// beat is the story's (so the wood is empty ahead of her and behind her, and seven are never awake at once). Roster
// foes (the default) come back when she falls and stay dead once a checkpoint is behind them (docs/tinywood/fight.md);
// a `wave` group is not on the roster: the story sends it again itself (the hall's three swarms).
//
//   { id, beat, at: [x, z], r, when: 'flag' | fn, awake, wave, enter, sight, foes: [[kind, x, z, opts?], ...] }
// enter: how the group arrives in view ('climb' | 'drop' | 'rise' | 'burrow', foes-kit.js ENTER); a foe's own opts
// ({ enter, from: [x, z], sight }) win over the group's. sight (metres): how far its foes see her (the kind's own when
// left out). The old battlefield's hunters see 9 m, not 12: they were biting before they were on the screen.
//
// The beat machine (poll, five times a second): reads what the bow did to the world (cocoons cut, the gate burnt, the
// cage down, who is dead) and sets the beat's flags; a beat ends when its flags are all there. Checkpoints: every
// beacon as it lights, the hall at the briefing, the camp's gate once the cage is open, and the door of each boss's
// arena (with a full quiver; the lair's door has a brazier for lit arrows).

export const BEAT_IDS = ['wake', 'hall', 'stump', 'mere', 'tower', 'shroud', 'camp', 'lair', 'lantern', 'after'];
/** the five beacons in the story's order, and the beat that lights each */
export const BEACONS = ['green', 'stump', 'toad', 'pinecone', 'web'];
export const BEACON_BEAT = { green: 'hall', stump: 'stump', toad: 'mere', pinecone: 'tower', web: 'shroud' };

/** the places the story stages things at (plain numbers: change them here) */
export const PLACES = {
  wake: { x: 15.9, z: 17.4, yaw: 215 }, // where she wakes, by the dead great lantern
  alder: { x: 18.6, z: 11.2 }, // Mother Alder at the hall door
  hallWaves: [[14.5, 24.2], [15.0, 25.3], [14.2, 26.0], [15.3, 26.6], [13.6, 25.2]], // where the swarms come over
  campGate: { x: 27.2, z: 11.6, yaw: 90 }, // the checkpoint once the cage is open
  skarnDoor: { x: 81.8, z: -16.6, yaw: 125 }, // outside the Hollow Log's east mouth
  skarn: { x: 92, z: -30 },
  lairDoor: { x: 19.2, z: 71.0, yaw: 225 }, // on the arena's rim, the dell's side
  lairNear: 16, // she is "at the door" inside this many metres of the arena's centre
  stumpTopY: 9.6, // above this on the stump she is on the watch's top
};

export const GROUPS = [
  // 2. the watch
  { id: 'ring', beat: 'stump', at: [-3.4, -3.2], r: 24, foes: [['hatchling', -3.4, -2.4], ['hatchling', -4.8, -3.6], ['hatchling', -2.4, -4.2]] },
  { id: 'stumpFoot', beat: 'stump', at: [-9.6, -6.4], r: 22, foes: [['hunter', -10.4, -6.0]] },
  { id: 'stumpTop', beat: 'stump', at: [-16, -22], r: 15, foes: [['hunter', -15.2, -20.4], ['hatchling', -19.4, -19.6], ['hatchling', -13.6, -25.2]] },
  // 3. the Black Mere
  { id: 'mereHunter', beat: 'mere', at: [-15.2, 28.3], r: 60, when: 'asked', awake: true, foes: [['hunter', -9.4, 32.6]] },
  { id: 'drowned', beat: 'mere', enter: 'rise', at: [-15.2, 28.3], r: 60, when: 'onStones', awake: true, foes: [['hatchling', -12.9, 29.9], ['hatchling', -17.6, 29.6], ['hatchling', -15.0, 31.0]] },
  // 4. the fallen tower
  { id: 'towerRoad', beat: 'tower', at: [25.5, -23], r: 26, foes: [['sneak', 26.6, -22.6], ['sneak', 23.8, -24.8]] },
  { id: 'towerTorch', beat: 'tower', at: [27.5, -30], r: 24, foes: [['torch', 27.2, -28.9], ['sneak', 31.6, -30.6]] },
  // 5. the Shroud
  { id: 'shroudPath', beat: 'shroud', at: [-32.5, -13.5], r: 24, foes: [['hunter', -33.2, -13.6]] },
  { id: 'shroudWeb', beat: 'shroud', at: [-38.5, -23.5], r: 22, foes: [['spinner', -40.6, -21.8], ['spinner', -36.0, -26.4]] },
  { id: 'shroudDrop', beat: 'shroud', enter: 'drop', at: [-38.5, -23.5], r: 60, when: 'gate', awake: true, foes: [['hunter', -39.6, -19.4], ['hunter', -34.8, -24.6]] },
  // 6. the camp, then the orc road
  { id: 'campGate', beat: 'camp', at: [28, 11.5], r: 24, foes: [['sneak', 27.6, 12.8], ['sneak', 28.3, 10.2]] },
  { id: 'campIn', beat: 'camp', at: [35, 11], r: 20, foes: [['brute', 36.2, 8.8], ['sneak', 33.0, 11.4]] },
  { id: 'roadWest', beat: 'camp', at: [40.5, -10], r: 26, when: 'cage', foes: [['brute', 40.4, -8.8], ['sneak', 42.0, -11.6]] },
  { id: 'outpost', beat: 'camp', at: [72, -27], r: 40, when: 'cage', foes: [['sneak', 72.6, -25.6], ['sneak', 69.9, -28.4]] },
  { id: 'skarn', beat: 'camp', at: [92, -30], r: 46, when: 'cage', boss: 'skarn', foes: [['skarn', 92, -30]] },
  // 7. the old battlefield, then the lair
  { id: 'dellTop', beat: 'lair', at: [82.5, 38], r: 28, foes: [['sneak', 83.2, 32.6], ['brute', 81.8, 43.7]] },
  // (the hunter stood under the ledge at 70.8, 40.8 where no arrow from the path above could reach it: it waits on the open floor past the ramp)
  { id: 'dellLow', beat: 'lair', at: [66.5, 54.5], r: 20, foes: [['hunter', 66.5, 54.5, { sight: 9 }]] },
  { id: 'dellFoot', beat: 'lair', at: [52.2, 63.5], r: 24, foes: [['hatchling', 52.0, 61.5], ['hatchling', 53.2, 62.4], ['hatchling', 51.2, 62.8], ['hunter', 52.4, 65.6, { sight: 9 }]] },
  { id: 'mother', beat: 'lair', at: [10, 79], r: 60, boss: 'mother', foes: [['mother', 10, 79]] },
  // after the story: a few strays in the far corners (never on the roster)
  { id: 'strays', beat: 'after', enter: 'burrow', at: [66.5, -58.5], r: 40, wave: true, foes: [['hatchling', 66.5, -58.5], ['hatchling', 58.0, -51.0]] },
  { id: 'strays2', beat: 'after', enter: 'burrow', at: [88, -38], r: 34, wave: true, foes: [['hunter', 88, -38]] },
];

/** the hall's three swarms (hatchlings each), how long after the last one thins, how many may still live for the next */
// (final critic 4: 2, 3, 3. With 3, 4, 4 the first fight of the game took nine tenths of her life)
const WAVES = { sizes: [2, 3, 3], gap: 1.6, first: 2.4, left: 1 };
/** living cocoons the story saves, and the two it is too late for */
const LIVING = { c0: 'stump', c1: 'shroud', c2: 'shroud' };
const HUSKS = { c3: 'shroud', c7: 'mere' };

export function makeBeats(R) {
  const { world, M } = R;
  const foes = () => R.ctx.modules.foes || null;
  const dark = M.dark || null;
  const east = () => R.ctx.modules.eastland || null;
  const lanterns = M.props?.lanterns || null;
  const npcs = M.npcs || null;
  const st = () => R.st;
  const flag = (k) => !!st().f[k];
  const cocoon = (id) => dark?.cocoons?.find((c) => c.id === id) || null;
  const hero = () => R.sorrel();

  // ---- the groups ---------------------------------------------------------------------------------------------------
  const live = new Map(); // group id -> { members: [{ f, id, entry }], n }
  /** a walkable spot at or near (x, z) clear of colliders (the plan moves; a post must never be inside a stem) */
  function clear(x, z, rad = 0.45) {
    const ok = (px, pz) => {
      if (world.walkable && !world.walkable(px, pz)) return false;
      const y = world.standHeight ? world.standHeight(px, pz) : world.heightAt(px, pz);
      for (const c of world.colliders) {
        if (c.enabled === false || c.r === undefined) continue;
        if (c.top !== undefined && y >= c.top - 0.1) continue; // (she stands on it: the stump's top)
        if (Math.hypot(c.x - px, c.z - pz) < c.r + rad) return false;
      }
      return true;
    };
    if (ok(x, z)) return [x, z];
    for (let i = 1; i <= 40; i++) {
      const a = i * 2.4, r = 0.25 + i * 0.12;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (ok(px, pz)) return [px, pz];
    }
    return [x, z];
  }
  R.clearSpot = clear;
  function spawnGroup(g, list = g.foes) {
    const F = foes();
    if (!F) return null;
    const h = hero();
    const rec = live.get(g.id) || { members: [], n: 0 };
    for (const [kind, x0, z0, own] of list) {
      if (g.boss) {
        const handle = F[g.boss];
        if (handle?.foe?.alive) {
          rec.members.push({ f: handle.foe, id: handle.foe.id, entry: handle.foe.roster });
          continue;
        }
      }
      const [x, z] = g.boss ? [x0, z0] : clear(x0, z0);
      const facing = h ? Math.atan2(h.pos.x - x, h.pos.z - z) : 0;
      const enter = own?.enter ?? g.enter;
      const f = F.spawn(kind, x, z, { facing, awake: !!g.awake, keep: g.wave ? false : undefined, enter, enterFrom: own?.from, sight: own?.sight ?? g.sight });
      if (f) rec.members.push({ f, id: f.id, entry: f.roster || null });
    }
    rec.n++;
    live.set(g.id, rec);
    R.emit('foes', { group: g.id, n: rec.members.length });
    return rec;
  }
  const memberAlive = (m) => (m.entry ? !m.entry.dead : m.f.id === m.id && m.f.alive);
  /** how many of a group still live (0 if it never came) */
  const alive = (id) => (live.get(id)?.members || []).reduce((n, m) => n + (memberAlive(m) ? 1 : 0), 0);
  const spawned = (id) => live.has(id);
  /** it came and none of it lives */
  const cleared = (id) => spawned(id) && alive(id) === 0;
  const whenOk = (g) => (!g.when ? true : typeof g.when === 'function' ? g.when(st()) : flag(g.when) || !!soft[g.when]);
  const soft = {}; // flags that are not saved (where she stands right now)

  function groupsStep() {
    const h = hero();
    if (!h || h.dead) return;
    const beat = st().beat;
    for (const g of GROUPS) {
      if (g.beat !== beat || live.has(g.id) || st().g?.[g.id] || !whenOk(g)) continue;
      if (g.boss && (foes()?.[g.boss]?.dead || flag(g.boss))) continue;
      if (Math.hypot(h.pos.x - g.at[0], h.pos.z - g.at[1]) > g.r) continue;
      spawnGroup(g);
    }
  }

  // ---- the hall's swarms ----------------------------------------------------------------------------------------------
  const wave = { i: 0, at: 0, on: false };
  const OVER_X = [13.3, 15.75, 12.3, 11.3]; // along the stakes, either side of the gap
  const HALL = { id: 'swarm', wave: true, awake: true, enter: 'climb' };
  /** a swarm comes over the stakes, not through the gap: it lands inside the barricade from a spot outside it */
  const over = (x, z) => {
    const bz = HALL_BAR.z;
    const gx = x > HALL_BAR.gap[0] - 0.3 && x < HALL_BAR.gap[1] + 0.3 ? (x < (HALL_BAR.gap[0] + HALL_BAR.gap[1]) / 2 ? HALL_BAR.gap[0] - 0.6 : HALL_BAR.gap[1] + 0.5) : x;
    return [gx, bz - 0.9, { from: [gx, Math.max(z, bz + 1.2)] }];
  };
  function wavesStep() {
    if (st().beat !== 'hall' || flag('swarm')) return;
    if (!wave.on) {
      wave.on = true;
      wave.i = 0;
      wave.at = R.clock + WAVES.first;
      live.delete('swarm');
    }
    const h = hero();
    if (!h || h.dead) return;
    const left = alive('swarm');
    if (wave.i < WAVES.sizes.length) {
      if (left <= (wave.i === 0 ? 0 : WAVES.left) && R.clock >= wave.at) {
        const n = WAVES.sizes[wave.i];
        const list = [];
        for (let k = 0; k < n; k++) {
          const p = PLACES.hallWaves[(k + wave.i * 2) % PLACES.hallWaves.length];
          list.push(['hatchling', ...over(OVER_X[(k + wave.i) % OVER_X.length], p[1])]);
        }
        spawnGroup(HALL, list);
        R.say('alder', SAY.swarm[wave.i], 2.6);
        R.emit('wave', { n: wave.i + 1, of: WAVES.sizes.length });
        wave.i++;
        wave.at = R.clock + 1e9; // (set when this one thins)
      } else if (left <= WAVES.left && wave.at > R.clock + 1e6) wave.at = R.clock + WAVES.gap;
    } else if (left === 0) {
      R.setFlag('swarm');
      R.say('wick', SAY.swarmDone, 3.4);
      R.emit('swarm-done');
    }
  }

  // ---- the wardens ---------------------------------------------------------------------------------------------------
  const W = npcs?.wardens || null;
  const homes = W ? W.list.map((g) => ({ ...g.post })) : [];
  const away = []; // wardens standing where they were freed: { i, x, z, at, walking }
  const HOME = { wait: 5.5, offView: 26 }; // seconds she stands and speaks before she walks home; metres off = out of view
  /**
   * a warden is free at (x, z): she stands there and says her line, then walks home to her post at the hall (her own
   * routine walks her there). If the way is long she is put at her post once she is out of Sorrel's view, never in it.
   */
  function freeWarden(id, x, z, quiet = false) {
    const s = st();
    s.saved = Math.min(4, (s.saved || 0) + 1);
    const i = s.saved - 1;
    if (W && !quiet) {
      const [px, pz] = clear(x, z, 0.5);
      W.post(i, px, pz, homes[i]?.ry);
      W.show(s.saved);
      const g = W.list[i];
      g?.place?.(px, pz, 0);
      g?.hold?.(true);
      const h = hero();
      if (h && g?.body?.face) g.body.face(h.pos.x, h.pos.z);
      away.push({ i, x: px, z: pz, at: R.clock, walking: false });
      R.later(1.2, () => R.sayAs('warden', SAY.freed[id], 3.6), 'story');
    } else if (W) W.show(s.saved);
    R.emit('warden', { id, alive: true, n: s.saved });
  }
  const FK = () => foes()?.K || null;
  /** is (x, z) on the screen now (the foes kit's own test), or near her when there is none */
  const seen = (x, z) => {
    const K = FK();
    if (K?.inView) return K.inView(x, z, 2);
    const h = hero();
    return !!h && Math.hypot(h.pos.x - x, h.pos.z - z) < HOME.offView;
  };
  function wardensHome(force = false) {
    for (let k = away.length - 1; k >= 0; k--) {
      const a = away[k];
      const g = W.list[a.i], home = homes[a.i];
      if (force) {
        W.post(a.i, home.x, home.z, home.ry);
        g?.place?.(home.x, home.z, home.ry);
        g?.hold?.(false);
        away.splice(k, 1);
        continue;
      }
      if (!a.walking) {
        if (R.clock < a.at + HOME.wait) continue;
        // her line said: she sets off home (her routine walks to her post)
        a.walking = true;
        W.post(a.i, home.x, home.z, home.ry);
        g?.hold?.(false);
        continue;
      }
      const p = g?.body?.pos || g?.pos;
      if (!p || Math.hypot(p.x - home.x, p.z - home.z) < 0.6) {
        away.splice(k, 1);
        continue;
      }
      // a long way through the wood: once nobody sees her she is home
      if (!seen(p.x, p.z) && !seen(home.x, home.z)) {
        g?.place?.(home.x, home.z, home.ry);
        away.splice(k, 1);
      }
    }
  }
  /** the wardens as the save says (load, goto): n saved stand at their posts */
  function wardensApply() {
    wardensHome(true);
    if (!W) return;
    homes.forEach((p, i) => W.post(i, p.x, p.z, p.ry));
    W.show(0);
    W.show(Math.min(4, st().saved || 0));
  }

  // ---- lanterns: each beacon brings back the lanterns round it and a share of the hall's ----------------------------
  const isHall = (l) => !l.beacon && (l.area === 'hamlet' || (l.area === 'door' && Math.hypot(l.x - 16, l.z - 14) < 16));
  const hallList = () => (lanterns?.list || []).filter(isHall);
  const beaconAt = (id) => lanterns?.get?.(`clock.${id}`) || null;
  /** should lantern l burn, by the state (the beacons lit so far) */
  function wantLit(l, hl, lit) {
    if (/^hamlet\.arch\./.test(l.id)) return true; // (the three arch lanterns never went out: the hall is seen by them)
    const n = lit.reduce((a, b) => a + (b ? 1 : 0), 0);
    if (isHall(l)) return hl.indexOf(l) < Math.ceil((n / 5) * hl.length);
    for (let i = 0; i < BEACONS.length; i++) {
      if (!lit[i]) continue;
      const b = beaconAt(BEACONS[i]);
      if (b && Math.hypot(l.x - b.x, l.z - b.z) < 24) return true;
    }
    return false;
  }
  /** every lantern as the state says, at once (load, goto, the end of the opening) */
  function lampsApply() {
    if (!lanterns) return;
    const s = st();
    if (s.beat === 'after') {
      lanterns.all(true);
      return;
    }
    const hl = hallList();
    for (const l of lanterns.list) {
      if (l.beacon) {
        const i = BEACONS.indexOf(l.clock);
        if (i >= 0) lanterns.set(l, !!s.lit[i], 'story');
        continue;
      }
      lanterns.set(l, wantLit(l, hl, s.lit));
    }
  }
  /** a beacon just lit: the lanterns it brings back come on in a wave out from it; Wick walks to the hall's */
  function lampsWave(id) {
    if (!lanterns) return;
    const b = beaconAt(id), s = st(), hl = hallList();
    const mine = [];
    for (const l of lanterns.list) {
      if (l.beacon || l.state === true || !wantLit(l, hl, s.lit)) continue;
      if (isHall(l)) mine.push(l.id);
      else R.later(0.4 + (b ? Math.hypot(l.x - b.x, l.z - b.z) / 12 : 0), () => lanterns.set(l, true), 'story');
    }
    const wick = npcs?.wick;
    if (mine.length && wick?.relight && R.live) {
      // he walks to them; whatever he has not reached in a minute lights itself (he may be stuck behind a fight)
      Promise.resolve(wick.relight(mine)).catch(() => {});
      R.later(60, () => mine.forEach((lid) => lanterns.get(lid)?.state !== true && st().beat !== 'wake' && lanterns.set(lid, true)), 'story');
    } else mine.forEach((lid, k) => R.later(0.6 + k * 0.25, () => lanterns.set(lid, true), 'story'));
  }

  // ---- beacons ---------------------------------------------------------------------------------------------------------
  /** may this beacon be lit now */
  function mayLight(id) {
    const s = st();
    if (s.beat !== BEACON_BEAT[id]) return false;
    if (id === 'green') return flag('swarm');
    if (id === 'pinecone') return flag('torch');
    return true;
  }
  /** a beacon burns (props says so: E, a lit arrow, anyone's call) */
  function onBeacon(id, on) {
    if (R.restoring || !R.running()) return;
    const i = BEACONS.indexOf(id);
    if (i < 0) return;
    const s = st();
    if (!on) {
      // (somebody put a lit one out, the torch bearer or a test: the story's count is the truth, light it again)
      if (s.lit[i] && !snuffing) R.later(0.1, () => lanterns?.set?.(`clock.${id}`, true, 'story'), 'story');
      return;
    }
    if (s.lit[i]) return;
    if (!mayLight(id)) {
      snuffing = true;
      R.later(1.4, () => {
        lanterns?.set?.(`clock.${id}`, false, 'story');
        snuffing = false;
        R.sayAs('sorrel', id === 'pinecone' && s.beat === 'tower' ? SAY.towerSnuff : SAY.notYet, 3);
        R.emit('snuffed', { id });
      }, 'story');
      return;
    }
    s.lit[i] = 1;
    const n = R.beacons();
    const h = hero();
    if (h) R.checkpoint(h.pos.x, h.pos.z, (h.facing * 180) / Math.PI);
    lampsWave(id);
    R.save();
    world.emit('seeds', { n, id, source: 'story' });
    R.emit('beacon', { id, n, x: beaconAt(id)?.x, z: beaconAt(id)?.z });
    R.hud()?.vigils?.();
    R.later(1.1, () => R.sayAs('sorrel', SAY.lit[id], 3.2), 'story');
    if (id === 'green') R.later(5, () => R.sayAs('sorrel', SAY.fire, 3.4), 'story');
    R.refreshQuest();
  }
  let snuffing = false;

  // ---- the doors of the two arenas --------------------------------------------------------------------------------------
  function door(which) {
    const p = which === 'skarn' ? PLACES.skarnDoor : PLACES.lairDoor;
    const [x, z] = R.doorAt?.(which) || [p.x, p.z];
    R.checkpoint(x, z, p.yaw);
    hero()?.refill?.();
    R.setFlag(which === 'skarn' ? 'door' : 'door2');
    R.emit('door', { boss: which, x, z });
    R.sayAs('sorrel', which === 'skarn' ? SAY.door : SAY.lairDoor, 3.4);
  }

  // ---- the beat machine ------------------------------------------------------------------------------------------------
  /** note what the bow has done to the dressing (saved, so a reload puts it back) */
  function noteWorld() {
    const s = st();
    let dirty = false;
    const note = (k) => {
      if (!s.w[k]) {
        s.w[k] = 1;
        dirty = true;
      }
    };
    for (const c of dark?.curtains || []) if (c.fallen) note(c.id);
    for (const c of dark?.cocoons || []) if (c.isCut && /^c\d$/.test(c.id)) note(c.id);
    if (dark?.gate?.burnt) note('gate');
    if (dark?.cage?.dropped) note('cage');
    if (east()?.trap?.dropped) note('trap');
    if (dirty) R.save();
  }
  let lastTrap = false;
  function poll() {
    const s = st();
    const h = hero();
    if (!h) return;
    noteWorld();
    wardensHome();
    const F = foes();
    // cocoons: the living walk free, the husks get a word
    for (const id in LIVING) {
      const c = cocoon(id);
      if (c?.isCut && !flag(id) && BEAT_IDS.indexOf(s.beat) >= BEAT_IDS.indexOf(LIVING[id])) {
        R.setFlag(id);
        R.later(1.5, () => freeWarden(id, c.pos.x, c.pos.z), 'story');
      }
    }
    for (const id in HUSKS) {
      const c = cocoon(id);
      if (c?.isCut && !flag(id)) {
        R.setFlag(id);
        R.emit('husk', { id });
        R.later(1.6, () => R.sayAs('sorrel', SAY.husk[id], 3), 'story');
      }
    }
    switch (s.beat) {
      case 'hall':
        wavesStep();
        if (s.lit[0]) R.setBeat('stump');
        break;
      case 'stump':
        if (s.lit[1] && flag('c0')) R.setBeat('mere');
        break;
      case 'mere': {
        if (flag('asked') && !flag('eye') && cleared('mereHunter')) {
          R.setFlag('eye');
          R.emit('toll', { what: 'eye' });
        }
        // out on the stones: the drowned come up behind her
        const stones = dark?.stones;
        if (flag('stones') && stones?.list?.length && !soft.onStones) {
          const mid = stones.list[Math.min(3, stones.list.length - 1)];
          if (Math.hypot(h.pos.x - mid.x, h.pos.z - mid.z) < 1.6) {
            soft.onStones = true;
            R.sayAs('sorrel', SAY.drowned, 3);
            R.emit('drowned');
          }
        }
        if (s.lit[2]) R.setBeat('tower');
        break;
      }
      case 'tower': {
        if (!flag('torch') && spawned('towerTorch')) {
          const t = live.get('towerTorch').members[0];
          if (!flag('seen') && Math.hypot(h.pos.x - 27.2, h.pos.z + 28.9) < 16) {
            soft.seen = true;
            s.f.seen = 1;
            R.sayAs('sorrel', SAY.towerSee, 3);
          }
          if (t && !memberAlive(t)) {
            R.setFlag('torch');
            R.sayAs('sorrel', SAY.towerClear, 3.2);
          }
        }
        if (s.lit[3] && flag('torch')) R.setBeat('shroud');
        break;
      }
      case 'shroud': {
        if (dark?.gate?.burnt && !flag('gate')) {
          R.setFlag('gate');
          R.sayAs('sorrel', SAY.gate, 2.6);
          R.later(2.4, () => R.sayAs('sorrel', SAY.drop, 2.8), 'story');
        }
        if (s.lit[4] && flag('gate') && flag('c1') && flag('c2') && flag('c3')) {
          R.setBeat('camp');
        }
        break;
      }
      case 'camp': {
        const cage = dark?.cage;
        if (cage?.dropped && !flag('cage')) {
          R.setFlag('cage');
          cage.open?.();
          const seat = cage.seat || [35, 0, 14.5];
          R.later(1.6, () => freeWarden('cage', seat[0] + 1.0, seat[2] + 0.9), 'story');
          R.later(6.5, () => R.sayAs('sorrel', SAY.campDone, 3.6), 'story');
          R.checkpoint(PLACES.campGate.x, PLACES.campGate.z, PLACES.campGate.yaw);
          R.emit('cage');
        }
        if (flag('cage') && !flag('door')) {
          const [dx, dz] = R.doorAt?.('skarn') || [PLACES.skarnDoor.x, PLACES.skarnDoor.z];
          if (Math.hypot(h.pos.x - dx, h.pos.z - dz) < 4.5) door('skarn');
        }
        // the log trap: dropped on the beetle, it takes a good piece of Skarn
        const trap = east()?.trap;
        if (trap?.dropped && !lastTrap) {
          const b = F?.skarn?.beetle || F?.skarn?.foe;
          const sk = F?.skarn?.foe;
          if (b && sk?.alive && Math.hypot(b.pos.x - trap.x, b.pos.z - trap.z) < 4.6) {
            sk.hit({ part: 'body', dmg: 4, power: 1, blast: true, x: sk.pos.x, y: sk.pos.y + 1.6, z: sk.pos.z, dx: 0, dy: 1, dz: 0 });
            R.emit('trap', { hit: true });
          } else R.emit('trap', { hit: false });
        }
        lastTrap = !!trap?.dropped;
        if (F?.skarn?.dead && !flag('skarn')) skarnDead();
        if (flag('skarn') && R.clock >= (soft.skarnT || 0)) R.setBeat('lair');
        break;
      }
      case 'lair': {
        const A = M.lowlands?.arena || { x: 10, z: 79 };
        if (!flag('door2') && Math.hypot(h.pos.x - A.x, h.pos.z - A.z) < PLACES.lairNear) door('mother');
        if (F?.mother?.dead && !flag('mother')) motherDead();
        if (flag('mother') && R.clock >= (soft.motherT || 0)) {
          R.setBeat('lantern');
          R.sayAs('alder', SAY.lanternCall, 4);
        }
        break;
      }
      default:
    }
    groupsStep();
  }
  function skarnDead() {
    R.setFlag('skarn');
    dark?.banner?.fall?.();
    east()?.banner?.fall?.();
    const t = foes()?.skarn?.trophy || null;
    if (t) st().jawAt = [+t.x.toFixed(2), +t.z.toFixed(2)];
    const h = hero();
    if (h) R.checkpoint(h.pos.x, h.pos.z, (h.facing * 180) / Math.PI);
    R.emit('banner');
    R.later(2.6, () => R.sayAs('sorrel', SAY.skarnDead, 3), 'story');
    soft.skarnT = R.clock + 4;
  }
  function motherDead() {
    R.setFlag('mother');
    const h = hero();
    if (h) R.checkpoint(h.pos.x, h.pos.z, (h.facing * 180) / Math.PI);
    R.later(7, () => R.sayAs('sorrel', SAY.motherDead, 3.4), 'story');
    soft.motherT = R.clock + 11;
  }

  // ---- what the world tells the story -----------------------------------------------------------------------------------
  world.on((type, d) => {
    if (!d || d.source === 'story') return;
    if (type === 'beacon' && d.source === 'props' && d.clock) onBeacon(d.clock, !!d.on);
    else if (type === 'respawn') {
      // the fight starts over: the waves come again, the things that only happen once she is somewhere wait again
      for (const g of GROUPS) if (g.wave) live.delete(g.id);
      live.delete('swarm');
      wave.on = false;
      soft.onStones = false;
      R.emit('respawn');
    } else if (type === 'boss' && R.running()) {
      if (d.id === 'skarn' && d.what === 'wake') R.sayAs('skarn', SAY.skarnWake, 3);
      else if (d.id === 'skarn' && d.what === 'guard') {
        // his iron turned an arrow: Sorrel says when to shoot, not every time
        if (R.clock >= (soft.guardT || 0)) {
          soft.guardT = R.clock + 18;
          R.sayAs('sorrel', SAY.skarnGuard, 3);
        }
      }
      else if (d.id === 'mother' && d.what === 'wake') R.later(2, () => R.sayAs('sorrel', SAY.motherWake, 3.2), 'story');
      else if (d.id === 'mother' && d.what === 'phase' && d.phase === 2) R.sayAs('sorrel', SAY.motherRear, 2.8);
      else if (d.id === 'mother' && d.what === 'guard') R.sayAs('sorrel', SAY.motherGuard, 2.8);
    } else if (type === 'ward' && d.id === 'mother' && R.running()) {
      // the silk over her hollow turned an arrow (loosed from too far): Sorrel says why, not every time
      if (R.clock >= (soft.wardT || 0)) {
        soft.wardT = R.clock + 9;
        R.sayAs('sorrel', SAY.motherWard, 2.8);
      }
      R.emit('ward', { from: d.from, asleep: d.asleep });
    } else if (type === 'dark' && d.what === 'cut' && d.lit && d.holds === 'living' && R.running()) R.later(0.4, () => R.sayAs('sorrel', SAY.burnt, 3), 'story');
  });

  let pollT = 0;
  return {
    GROUPS, PLACES, live, soft,
    update(dt) {
      pollT -= dt;
      if (pollT > 0) return;
      pollT = 0.2;
      if (R.running() && !R.cut()) poll();
    },
    poll,
    alive, spawned, cleared, clear,
    /** a checkpoint is behind her: the groups of this beat that are all dead stay dead over a reload too (saved) */
    noteCleared() {
      const s = st();
      s.g = s.g || {};
      for (const g of GROUPS) if (g.beat === s.beat && !g.wave && !g.boss && cleared(g.id)) s.g[g.id] = 1;
    },
    mayLight,
    freeWarden, wardensApply, wardensHome,
    lampsApply, lampsWave,
    /** forget every group (a new game, a goto): the foes module is cleared by the caller */
    forget() {
      live.clear();
      wave.on = false;
      for (const k in soft) delete soft[k];
      away.length = 0;
      snuffing = false;
      lastTrap = !!east()?.trap?.dropped;
    },
    /** spawn every group of the beat now, wherever she is (stills, the test) */
    muster(beat = st().beat, only = null) {
      const out = [];
      for (const g of GROUPS) {
        if (g.beat !== beat || live.has(g.id) || (only && !only.includes(g.id))) continue;
        if (g.boss && foes()?.[g.boss]?.dead) continue;
        spawnGroup(g);
        out.push(g.id);
      }
      return out;
    },
  };
}
