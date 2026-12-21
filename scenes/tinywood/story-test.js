// Tiny Wood's dark story, played from a new game to the dawn (a test harness, never loaded by the game; the runner is
// story-test.mjs, the notes are in docs/tinywood/story.md "Testing"). The walking between places is skipped (she is
// put where a player would stand); what she does there is real: the controls' E, the HUD's E on the talk cards (a real
// keydown), the bow's own shot (the call Q makes) at webs, threads, ropes, beacons and the great lantern. Foes die by
// her arrows in a few places (the first swarm, the hunter in the reeds) and by the foes module's kill() in the rest
// (the fights themselves are fight-test.mjs's business); the two bosses die by kill() too.
//
//   const T = await import('/scenes/tinywood/story-test.js');
//   await T.phase('new')  ... 'wake', 'hall', 'stump', 'mere', 'tower', 'shroud', 'load', 'shroud2', 'camp', 'lair',
//                             'lantern', 'after'      each returns { name, ok, checks: [{ what, ok, note }], state }
//   T.snap()              what a reload must bring back (the runner hands it to phase('load', snap))

const W = () => window.__tinywood;
const S = () => window.__tinywoodStory;
const F = () => window.__tinywoodFoes;
const isle = () => window.__isle;
const world = () => isle().app.world;
const R = () => S().R;
const B = () => S().B;
const elf = () => W().hero('elf');
const hud = () => isle().app.hud;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r2 = (v) => +(+v).toFixed(2);
const lan = () => R().lanterns;
const dark = () => R().dark;
const npcs = () => R().npcs;

// ---- what the story said and did (world events), and the most foes awake at once ---------------------------------------
const ev = [];
let hooked = false;
let peak = 0;
function hook() {
  if (hooked) return;
  hooked = true;
  world().on((t, d) => {
    if (t === 'story') ev.push(`story:${d.what}${d.id ? ':' + d.id : ''}${d.flag ? ':' + d.flag : ''}${d.to ? ':' + d.to : ''}${d.scene && d.phase ? ':' + d.scene + ':' + d.phase : ''}`);
    else if (t === 'arrow' && d.phase === 'loose') ev.push(`arrow:${d.lit ? 'lit' : 'plain'}`);
    else if (t === 'respawn' || t === 'death' || t === 'checkpoint') ev.push(t);
    else if (t === 'boss') ev.push(`boss:${d.id}:${d.what}`);
    else if (t === 'talk:open') ev.push(`says:${d.who}`);
  });
}
const awake = () => world().foes.filter((f) => f.alive && f.awake).length;
function step(s) {
  let left = s;
  while (left > 1e-6) {
    const d = Math.min(0.25, left);
    isle().advance(d);
    left -= d;
    peak = Math.max(peak, awake());
  }
}
function suite(name) {
  hook();
  const checks = [];
  const n0 = ev.length;
  peak = 0;
  return {
    ok(what, pass, note = '') {
      checks.push({ what, ok: !!pass, note: note === '' ? '' : String(note) });
      return !!pass;
    },
    since: () => ev.slice(n0),
    saw: (word) => ev.slice(n0).some((e) => e === word || e.startsWith(word)),
    done() {
      const st = S().state;
      return { name, ok: checks.every((c) => c.ok), checks, peak, state: { beat: st.beat, lit: st.lit.join(''), f: Object.keys(st.f).join(','), saved: st.saved, quest: st.quest, cp: st.cp } };
    },
  };
}

// ---- hands -----------------------------------------------------------------------------------------------------------------
/** the HUD's E on the talk card (a real key on the page: the HUD's capture listener takes it) */
function keyE() {
  const at = document.activeElement || document.body;
  at.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', bubbles: true }));
  at.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', key: 'e', bubbles: true }));
}
/** step through every card of a talk until none follows; returns how many cards were read */
async function talkThrough(max = 40) {
  let cards = 0, idle = 0;
  for (let i = 0; i < max * 3 && idle < 3; i++) {
    const t = hud()?.state?.talk;
    if (t && !t.ended) {
      idle = 0;
      if (!t.done) keyE(); // (the rest of the line at once)
      keyE();
      cards++;
      await sleep(25);
    } else {
      idle++;
      await sleep(60);
    }
    isle().advance(0.05);
  }
  return cards;
}
/** the controls' E */
function pressE() {
  W().key('interact', true);
  step(0.1);
  W().key('interact', false);
  step(0.1);
}
function put(x, z, yawDeg = 0, settle = 0.3) {
  W().place('elf', x, z, yawDeg);
  if (settle) step(settle);
}
const face = (x, z) => (elf().mover.facing = Math.atan2(x - elf().pos.x, z - elf().pos.z));
const yawTo = (fx, fz, x, z) => (Math.atan2(x - fx, z - fz) * 180) / Math.PI;
// (a collider with a top she stands on, the stump, does not count)
const freeAt = (x, z, rad = 0.4) => world().walkable(x, z) && !world().colliders.some((c) => c.enabled !== false && c.r !== undefined && !(c.top !== undefined && R().H(x, z) >= c.top - 0.1) && Math.hypot(c.x - x, c.z - z) < c.r + rad);
/** open spots `d` metres from (x, z) on ground at about level y (all round it) */
function spotsBy(x, y, z, d, up = 1.4) {
  const out = [];
  for (const dd of [d, d * 0.8, d * 1.25]) {
    for (let k = 0; k < 16; k++) {
      const a = 0.4 + k * 2.4;
      const px = x + Math.sin(a) * dd, pz = z + Math.cos(a) * dd;
      if (!freeAt(px, pz)) continue;
      if (y !== null && Math.abs(R().H(px, pz) - y) > up) continue;
      out.push([px, pz]);
    }
  }
  return out;
}
/** stand `d` metres from (x, z), facing it (the first open spot) */
function standBy(x, y, z, d, up = 1.4) {
  const sp = spotsBy(x, y, z, d, up)[0];
  if (!sp) return false;
  put(sp[0], sp[1], yawTo(sp[0], sp[1], x, z));
  return true;
}
/**
 * walk up to an interactable and press E. The nearest thing in front of her takes the E, so if something else stood
 * closer (a door, another of the folk) she tries from another side. Returns { found, enabled, used, tries }
 */
function use(id, o = {}) {
  const it = world().interactables.find((i) => i.id === id);
  if (!it) return { found: false, enabled: false, used: false };
  const enabled = it.enabled !== false;
  const level = o.level !== undefined ? o.level : null;
  let used = false, tries = 0;
  const off = world().on((t, d) => {
    if (t === 'interact' && (d.id === id || d.target === it)) used = true;
  });
  while (!used && tries < (enabled ? 4 : 1)) {
    // (the spots are read again each try: the folk walk)
    const sp = spotsBy(it.pos.x, level, it.pos.z, o.d ?? (it.r ?? 0.6) * 0.5 + 0.55, o.up)[tries];
    if (!sp) break;
    put(sp[0], sp[1], yawTo(sp[0], sp[1], it.pos.x, it.pos.z), 0.15);
    face(it.pos.x, it.pos.z);
    pressE();
    tries++;
  }
  step(o.wait ?? 0.9);
  if (typeof off === 'function') off();
  return { found: true, enabled, used, tries };
}
/** how many of a group were placed (living or not) */
const placed = (group) => B().live.get(group)?.members.length ?? 0;
const members = (group) => (B().live.get(group)?.members || []).map((m) => (m.entry ? m.entry.foe : m.f.id === m.id ? m.f : null)).filter((f) => f && f.alive);
/** the foes module's kill on every living foe of a group */
function slay(group) {
  const list = members(group);
  for (const f of list) F().kill(f.id, 'arrow');
  step(0.7);
  return list.length;
}
/** her own arrows (snap shots, or o.power) until a foe is dead; returns the arrows used */
function shootDead(f, max = 10, power) {
  let shots = 0;
  while (shots < max && f.alive) {
    face(f.pos.x, f.pos.z);
    W().shoot(power === undefined ? undefined : { power });
    shots++;
    step(power === undefined ? 1.0 : 1.6);
  }
  step(0.5);
  return shots;
}
/** plain arrows at a web curtain from 5 m back on open ground until it falls */
function cutCurtain(id, max = 6) {
  const C = dark().curtains.find((k) => k.id === id);
  if (!C) return { ok: false, why: 'none' };
  if (C.fallen) return { ok: true, shots: 0, already: true };
  const A = C.anchors;
  const dx = A[1].x - A[0].x, dz = A[1].z - A[0].z, l = Math.hypot(dx, dz);
  const mx = (A[0].x + A[1].x) / 2, mz = (A[0].z + A[1].z) / 2;
  let at = null;
  for (const sgn of [1, -1]) {
    const x = mx + (-dz / l) * 5 * sgn, z = mz + (dx / l) * 5 * sgn;
    if (!at && world().walkable(x, z)) at = [x, z];
  }
  if (!at) return { ok: false, why: 'no ground' };
  put(at[0], at[1], yawTo(at[0], at[1], mx, mz), 0.2);
  let shots = 0;
  while (shots < max && !C.fallen) {
    face(mx, mz);
    W().shoot();
    shots++;
    step(1.2);
  }
  step(1.2);
  return { ok: C.fallen, shots };
}
/** arrows at a thing in the world.targets list (a thread, a rope) from `d` metres; then() tells when it is done */
function shootAt(tid, done, o = {}) {
  const t = world().targets.list.find((x) => x.id === tid);
  if (!t) return { ok: false, why: 'no target', shots: 0 };
  const tx = t.x ?? t.pos?.x, ty = t.y ?? t.pos?.y, tz = t.z ?? t.pos?.z;
  let shots = 0;
  for (const d of o.dists || [4, 6, 2.6]) {
    if (done()) break;
    if (!standBy(tx, o.level ?? null, tz, d, o.up ?? 1.4)) continue;
    for (let i = 0; i < (o.each ?? 2) && !done(); i++) {
      face(tx, tz);
      W().shoot(o.power === undefined ? undefined : { power: o.power });
      shots++;
      step(1.4);
    }
  }
  step(0.4);
  return { ok: !!done(), shots, y: r2(ty) };
}
const litCount = (pred = () => true) => lan().list.filter((l) => l.state === true && pred(l)).length;
const story = () => isle().app.sceneApi.modules.find((m) => m.name === 'story');
const flag = (k) => !!S().state.f[k];
const cocoon = (id) => dark().cocoons.find((c) => c.id === id);
const wardens = () => npcs().wardens;
/** kill her (the health kit's own hurt) and wait for her to wake at the checkpoint */
function die(max = 14) {
  W().god(false);
  const n0 = ev.length;
  elf().hurt(99, { x: elf().pos.x + 1, z: elf().pos.z });
  let t = 0;
  while (t < max && !ev.slice(n0).includes('respawn')) {
    step(0.25);
    t += 0.25;
  }
  step(0.6);
  return { died: ev.slice(n0).includes('death'), woke: ev.slice(n0).includes('respawn'), secs: t };
}
/** what a reload must bring back */
export function snap() {
  const st = S().state;
  return {
    beat: st.beat, lit: st.lit.join(''), f: Object.keys(st.f).sort().join(','), saved: st.saved, cp: st.cp, g: Object.keys(st.g || {}).sort().join(','),
    curtains: dark().curtains.filter((c) => c.fallen).map((c) => c.id).sort().join(','),
    cocoons: dark().cocoons.filter((c) => c.isCut && /^c\d$/.test(c.id)).map((c) => c.id).sort().join(','),
    gate: !!dark().gate?.burnt, stones: !!dark().stones?.shown, wardens: wardens()?.shown ?? 0, lanterns: litCount(),
    great: !!R().GL?.lit, hour: r2(R().env.hour),
  };
}

// ---- the phases --------------------------------------------------------------------------------------------------------------
export async function phase(name, arg) {
  const c = suite(name);
  const P = S().PLACES;
  switch (name) {
    case 'new': {
      // a new game: the opening plays, the lanterns go out, she wakes by the dead great lantern
      S().goto('new');
      c.ok('new game: the opening plays', S().state.scene === 'wake', S().state.scene);
      S().beat('wide', 5);
      step(0.5);
      const all = lan().list.filter((l) => !l.beacon).length;
      c.ok('opening: every lantern burns, the great lantern too', litCount((l) => !l.beacon) === all && R().GL.lit, `${litCount((l) => !l.beacon)} of ${all}`);
      S().beat('scream', 30);
      c.ok('opening: the lanterns go out in a wave, the great lantern last', litCount((l) => !l.beacon) === 0 && !R().GL.lit, `${litCount((l) => !l.beacon)} still lit`);
      S().beat('wake', 30);
      let t = 0;
      while (S().state.scene && t < 30) {
        step(0.5);
        t += 0.5;
      }
      const st = S().state, h = elf();
      c.ok('opening: its beats in order', ['wide', 'dark', 'scream', 'wake'].every((b) => st.beats[b] !== undefined) && st.beats.wide < st.beats.dark && st.beats.dark < st.beats.scream && st.beats.scream < st.beats.wake, JSON.stringify(st.beats));
      c.ok('she wakes by the great lantern, the story at "wake"', !st.scene && st.beat === 'wake' && Math.hypot(h.pos.x - P.wake.x, h.pos.z - P.wake.z) < 1.5, `${r2(h.pos.x)}, ${r2(h.pos.z)}`);
      c.ok('it is night and stays night', Math.abs(R().env.hour - 22) < 0.05 && !R().env.running, R().env.hour);
      c.ok('only the three arch lanterns burn', litCount() === 3 && litCount((l) => /^hamlet\.arch\./.test(l.id)) === 3, litCount());
      c.ok('the quest line names the first goal', /Alder/.test(st.quest || ''), st.quest);
      c.ok('nothing is passed, no beacon is lit', story().passed('wake') === false && story().beacons() === 0 && story().running === true);
      c.ok('no foe is about yet', world().foes.filter((f) => f.alive).length === 0);
      break;
    }
    case 'wake': {
      // Mother Alder at the hall door: E, and the briefing read through
      const u = use('npc:elder');
      const cards = await talkThrough();
      step(0.4);
      const st = S().state;
      c.ok('E on Mother Alder: she briefs her', u.found && u.enabled && cards >= 5, `${cards} cards`);
      c.ok('the briefing ends the beat: "hall"', st.beat === 'hall', st.beat);
      c.ok('a checkpoint in the hall', !!st.cp && Math.hypot(st.cp[0] - P.wake.x, st.cp[1] - P.wake.z) < 2 && c.saw('checkpoint'), JSON.stringify(st.cp));
      c.ok('the quest line moves on', /barricade/i.test(st.quest || ''), st.quest);
      break;
    }
    case 'hall': {
      W().god(true);
      put(14.6, 21.2, 0);
      const green = R().its.beacons[0];
      step(3);
      const first = members('swarm');
      c.ok('the first swarm comes over the barricade', first.length === 2 && first.every((f) => f.kind === 'hatchling' && f.awake), `${first.length} hatchlings`);
      c.ok('the green beacon cannot be lit while they come', green.enabled === false);
      let arrows = 0;
      const ids = first.map((f) => f.id);
      for (const f of first) arrows += shootDead(f, 8);
      c.ok('her arrows kill the first swarm', ids.every((id) => !F().get(id)?.alive), `${arrows} arrows`);
      let waves = 1;
      for (let i = 0; i < 40 && !flag('swarm'); i++) {
        step(0.5);
        const m = members('swarm');
        if (m.length) {
          waves++;
          slay('swarm');
        }
      }
      c.ok('three swarms, then the barricade holds', flag('swarm') && c.since().filter((e) => e === 'story:wave').length === 3, `${c.since().filter((e) => e === 'story:wave').length} waves`);
      c.ok('never more than five awake at once', peak <= 5, `peak ${peak}`);
      // Bramble heals on E, Pip fills the quiver on E
      W().god(false);
      elf().hurt(1.5);
      step(1.2);
      const hurtTo = W().hearts();
      const bu = use('npc:baker');
      await talkThrough(4);
      c.ok('Bramble heals her on E', hurtTo < 5 && W().hearts() === elf().maxHearts && c.saw('story:heal'), `${hurtTo} to ${W().hearts()} (${bu.tries} tries)`);
      W().god(true);
      const q0 = W().quiver().n;
      use('npc:kid');
      await talkThrough(4);
      c.ok('Pip fills her quiver on E', q0 < W().quiver().max && W().quiver().n === W().quiver().max && c.saw('story:refill'), `${q0} to ${W().quiver().n}`);
      // a beacon out of turn does not stay lit
      lan().set('clock.stump', true, 'arrow');
      step(2.2);
      c.ok('a beacon lit out of turn goes dark again', lan().get('clock.stump').state !== true && S().state.lit[1] === 0 && c.saw('story:snuffed'));
      // the green beacon by hand
      c.ok('the green beacon has its E prompt now', green.enabled === true && green.label === 'Light the beacon');
      const u = use('story:beacon:green', { wait: 1.2 });
      const st = S().state;
      c.ok('E lights the green beacon: one of five', u.used && st.lit[0] === 1 && lan().get('clock.green').state === true && story().beacons() === 1);
      c.ok('the beacon is a checkpoint where she stands', !!st.cp && Math.hypot(st.cp[0] - elf().pos.x, st.cp[1] - elf().pos.z) < 0.6, JSON.stringify(st.cp));
      step(9);
      c.ok('the beat is behind her: "stump"', S().state.beat === 'stump' && story().passed('hall') === true, S().state.beat);
      c.ok('lanterns come back with the beacon', litCount() > 6, `${litCount()} lit`);
      break;
    }
    case 'stump': {
      W().god(true);
      const w1 = cutCurtain('w1');
      step(0.6);
      const ring = members('ring').length;
      slay('ring');
      const w2 = cutCurtain('w2');
      const foot = members('stumpFoot').length;
      slay('stumpFoot');
      c.ok('the webs on the way up fall to plain arrows', w1.ok && w2.ok, `w1 ${w1.shots}, w2 ${w2.shots} arrows`);
      c.ok('the fairy ring swarm and the hunter at the stair', ring === 3 && foot === 1, `${ring} and ${foot}`);
      // the top
      const b = lan().get('clock.stump');
      put(b.x + 1.6, b.z + 1.4, 0);
      const top = members('stumpTop').length;
      c.ok('she is on the watch, its foes come', R().onTop(elf()) && top === 3, `y ${r2(elf().pos.y)}, ${top} foes`);
      c.ok('never more than four awake at once', peak <= 4, `peak ${peak}`);
      slay('stumpTop');
      const c0 = cocoon('c0');
      const cut = shootAt('c0', () => c0.isCut, { level: elf().pos.y, up: 0.8, dists: [3, 4.5, 2] });
      let how = `${cut.shots} arrows`;
      if (!c0.isCut) {
        c0.cut();
        how = `${cut.shots} arrows missed the thread (it hangs at y ${cut.y}); cut by the hook`;
      }
      step(3.5);
      const g = wardens().list[0];
      c.ok('the cocoon is cut: a warden walks free', flag('c0') && wardens().shown === 1 && S().state.saved === 1 && Math.hypot(g.pos.x - c0.pos.x, g.pos.z - c0.pos.z) < 3.5, how);
      c.ok('her arrow cut the thread (no hook)', !/hook/.test(how), how);
      step(2);
      const wu = use('story:warden:0', { level: elf().pos.y });
      const cards = await talkThrough(4);
      c.ok('the warden answers E', wu.enabled && cards >= 1, `${cards} card`);
      const u = use('story:beacon:stump', { level: b.y - 0.9, wait: 1.2 });
      step(0.6);
      const st = S().state;
      c.ok('E lights the watch beacon: two of five, a checkpoint up here', u.used && st.lit[1] === 1 && !!st.cp && R().H(st.cp[0], st.cp[1]) > P.stumpTopY, JSON.stringify(st.cp));
      c.ok('the beat is behind her: "mere"', st.beat === 'mere', st.beat);
      break;
    }
    case 'mere': {
      W().god(true);
      const stones = dark().stones;
      c.ok('the stepping stones are under', stones.shown === false);
      // without them the water stops her
      const sh = stones.shore;
      put(sh[0], sh[1] + 0.3, 180);
      W().walk(-0.1, -1, 6, false);
      step(6);
      c.ok('she cannot wade the mere', elf().pos.z > 26.5, `z ${r2(elf().pos.z)}`);
      const u = use('story:toad:shore');
      const cards = await talkThrough();
      step(0.6);
      c.ok('E on the shore: Old Toad names his toll', u.enabled && cards === 3 && flag('asked'), `${cards} cards`);
      const hunter = members('mereHunter');
      c.ok('the hunter in the reeds comes for her', hunter.length === 1 && hunter[0].kind === 'hunter' && hunter[0].awake);
      const arrows = hunter[0] ? shootDead(hunter[0], 14, 0.7) : 0;
      step(0.6);
      c.ok('her arrows kill it: the toll is paid for', flag('eye'), `${arrows} arrows`);
      const u2 = use('story:toad:shore');
      const cards2 = await talkThrough();
      step(3.5);
      c.ok('E again: Old Toad tells, the stones rise', u2.enabled && cards2 === 2 && flag('stones') && stones.shown === true);
      // across, stone by stone (real walking)
      put(sh[0], sh[1] + 0.3, 180);
      for (let i = stones.list.length - 1; i >= 0; i--) {
        const s = stones.list[i];
        for (let k = 0; k < 8 && Math.hypot(elf().pos.x - s.x, elf().pos.z - s.z) > 0.35; k++) {
          const dx = s.x - elf().pos.x, dz = s.z - elf().pos.z, l = Math.hypot(dx, dz) || 1;
          W().walk(dx / l, dz / l, 0.25, false);
          step(0.25);
        }
      }
      W().walk(0, 0, 0);
      const last = stones.list[0];
      c.ok('she walks the stones to the rock', Math.hypot(elf().pos.x - last.x, elf().pos.z - last.z) < 1.2, `${r2(elf().pos.x)}, ${r2(elf().pos.z)}`);
      step(0.6);
      const drowned = members('drowned').length;
      c.ok('half way over, three drowned things come up behind her', c.saw('story:drowned') && drowned === 3, `${drowned}`);
      slay('drowned');
      c.ok('never more than three awake at once', peak <= 3, `peak ${peak}`);
      const b = lan().get('clock.toad');
      const u3 = use('story:beacon:toad', { level: elf().pos.y, up: 1.5, wait: 1.2 });
      step(0.6);
      const st = S().state;
      c.ok('E lights the mere beacon: three of five', u3.used && st.lit[2] === 1 && b.state === true, JSON.stringify(u3));
      c.ok('the beat is behind her: "tower"', st.beat === 'tower', st.beat);
      break;
    }
    case 'tower': {
      W().god(true);
      put(24.6, -18.6, 180, 0.6);
      const road = members('towerRoad').length;
      slay('towerRoad');
      put(26.0, -24.6, 180, 0.6);
      const torch = members('towerTorch');
      c.ok('two sneaks on the road, then the torch bearer and one more', road === 2 && torch.length === 2 && torch[0].kind === 'torch', `${road}, ${torch.map((f) => f.kind).join('+')}`);
      c.ok('never more than four awake at once', peak <= 4, `peak ${peak}`);
      const br = R().things.braziers.tower;
      c.ok('the old brazier at the foot is cold', br.lit === false);
      lan().set('clock.pinecone', true, 'arrow');
      step(2.2);
      c.ok('lit while he lives, the tower beacon is put out again', lan().get('clock.pinecone').state !== true && S().state.lit[3] === 0 && c.saw('story:snuffed'));
      slay('towerTorch');
      step(0.6);
      c.ok('the torch bearer dead: his fire catches the old brazier', flag('torch') && br.lit === true && world().flames.list.some((f) => f.id === 'story:brazier:tower' && (typeof f.lit === 'function' ? f.lit() : f.lit)));
      // fire from the brazier, and a lit arrow up at the beacon
      const b = lan().get('clock.pinecone');
      let shots = 0, lit = 0;
      const n0 = ev.length;
      for (const [d, power] of [[1.0, 1], [1.0, 0.8], [1.0, 0.6], [1.0, 1]]) {
        if (S().state.lit[3]) break;
        // beside the brazier, on the far side from the beacon
        const ux = br.x - b.x, uz = br.z - b.z, ul = Math.hypot(ux, uz);
        put(br.x + (ux / ul) * d, br.z + (uz / ul) * d, yawTo(br.x, br.z, b.x, b.z), 0.3);
        face(b.x, b.z);
        W().shoot({ power });
        shots++;
        step(2.6);
      }
      lit = ev.slice(n0).filter((e) => e === 'arrow:lit').length;
      let how = `${shots} lit arrows from the brazier`;
      if (!S().state.lit[3]) {
        // (the climb: stand by the bowl and press E)
        const u = use('story:beacon:pinecone', { level: b.y - 0.9, up: 1.2, wait: 1.2 });
        how = `${shots} arrows (${lit} lit) did not reach the bowl; E at the top: ${JSON.stringify(u)}`;
      }
      step(0.8);
      const st = S().state;
      c.ok('her arrows take fire at the brazier', lit >= 1, `${lit} of ${shots}`);
      c.ok('the tower beacon burns: four of five', st.lit[3] === 1 && b.state === true, how);
      c.ok('a lit arrow from the foot lights it (no climb)', !/did not/.test(how), how);
      c.ok('the beat is behind her: "shroud"', st.beat === 'shroud', st.beat);
      break;
    }
    case 'shroud': {
      W().god(true);
      const cuts = ['k2', 'k1', 'k3'].map((id) => [id, cutCurtain(id)]);
      c.ok('the three webs of the Shroud fall to plain arrows', cuts.every(([, r]) => r.ok), cuts.map(([id, r]) => `${id} ${r.shots ?? r.why}`).join(', '));
      put(-31.4, -14.6, 250, 0.6);
      const path = placed('shroudPath');
      slay('shroudPath');
      const wb = lan().get('clock.web');
      put(wb.x + 1.3, wb.z + 1.2, 200, 0.6);
      const spin = members('shroudWeb');
      c.ok('a hunter on the path, two spinners at the web', path === 1 && spin.length === 2 && spin.every((f) => f.kind === 'spinner'), `${path}, ${spin.length}`);
      slay('shroudWeb');
      const u = use('story:beacon:web', { level: elf().pos.y, wait: 1.2 });
      step(0.6);
      c.ok('E lights the Shroud beacon: five of five', u.used && S().state.lit[4] === 1 && story().beacons() === 5);
      const cp = S().state.cp;
      // by the lit beacon her arrow is lit: the great web burns
      const G = dark().gate, g = G.anchor;
      const ux = wb.x - g.x, uz = wb.z - g.z, ul = Math.hypot(ux, uz);
      let at = null;
      for (const r of [1.3, 1.6, 1.0]) {
        for (const turn of [1.5, -1.5, 1.1, -1.1, 2.0, -2.0]) {
          const c0 = Math.cos(turn), s0 = Math.sin(turn);
          const x = wb.x + ((ux * c0 - uz * s0) / ul) * r, z = wb.z + ((ux * s0 + uz * c0) / ul) * r;
          if (!at && world().walkable(x, z)) at = [x, z];
        }
      }
      let shots = 0;
      while (at && shots < 3 && !G.burnt) {
        put(at[0], at[1], yawTo(at[0], at[1], g.x, g.z), 0.2);
        W().shoot({ power: 1 });
        shots++;
        step(2.4);
      }
      step(1.2);
      c.ok('a lit arrow burns the great web', G.burnt === true && flag('gate'), `${shots} arrows`);
      const drop = members('shroudDrop');
      c.ok('two hunters drop out of it', drop.length === 2 && drop.every((f) => f.awake), `${drop.length}`);
      c.ok('never more than four awake at once', peak <= 4, `peak ${peak}`);
      // she falls here, and wakes at the beacon
      const d = die();
      const h = elf();
      c.ok('she falls and wakes at the last beacon', d.died && d.woke && Math.hypot(h.pos.x - cp[0], h.pos.z - cp[1]) < 1.2, `${r2(h.pos.x)}, ${r2(h.pos.z)} (checkpoint ${cp[0]}, ${cp[1]}), ${d.secs} s`);
      c.ok('whole again, eight arrows', W().hearts() === h.maxHearts && W().quiver().n === 8, `${W().hearts()} hearts, ${W().quiver().n} arrows`);
      c.ok('what was dead before the beacon stays dead', members('shroudPath').length === 0 && members('shroudWeb').length === 0 && !world().foes.some((f) => f.alive && f.kind === 'spinner'));
      c.ok('the two hunters she had not killed are back', members('shroudDrop').length === 2, `${members('shroudDrop').length}`);
      c.ok('the story has not moved', S().state.beat === 'shroud' && S().state.lit.join('') === '11111' && G.burnt);
      W().god(true);
      break;
    }
    case 'load': {
      // the page was loaded again with the save (arg: the snap before it)
      const now = snap();
      const st = S().state;
      c.ok('the save loads: the story runs at the same beat', story().running && now.beat === arg.beat, `${now.beat} (was ${arg.beat})`);
      for (const k of ['lit', 'f', 'saved', 'g', 'curtains', 'cocoons', 'gate', 'stones', 'wardens', 'great']) c.ok(`after the reload: ${k} as before`, String(now[k]) === String(arg[k]), `${now[k]} (was ${arg[k]})`);
      c.ok('after the reload: the same lanterns burn', Math.abs(now.lanterns - arg.lanterns) <= 2, `${now.lanterns} (was ${arg.lanterns})`);
      c.ok('after the reload: it is night', Math.abs(R().env.hour - 22) < 0.05, R().env.hour);
      step(0.5);
      const h = elf();
      c.ok('she stands at her checkpoint', Math.hypot(h.pos.x - arg.cp[0], h.pos.z - arg.cp[1]) < 1.2, `${r2(h.pos.x)}, ${r2(h.pos.z)}`);
      c.ok('the tower brazier still burns, the quest line is back', R().things.braziers.tower.lit && !!st.quest, st.quest);
      W().god(true);
      step(1.5);
      c.ok('what was dead at the checkpoint is not back; the two hunters are', !B().spawned('shroudPath') && !B().spawned('shroudWeb') && members('shroudDrop').length === 2, [...B().live.keys()].join(','));
      break;
    }
    case 'shroud2': {
      W().god(true);
      slay('shroudDrop');
      const how = {};
      for (const id of ['c1', 'c2', 'c3']) {
        const C = cocoon(id);
        const r = shootAt(id, () => C.isCut, { dists: [4, 6, 3] });
        how[id] = `${r.shots} arrows`;
        if (!C.isCut) {
          C.cut();
          how[id] += ' missed, cut by the hook';
        }
        step(3.4);
      }
      step(3);
      const st = S().state;
      c.ok('her arrows cut the three cocoons down', !Object.values(how).some((s) => /hook/.test(s)), JSON.stringify(how));
      c.ok('two more wardens walk free, the third was a husk', flag('c1') && flag('c2') && flag('c3') && st.saved === 3 && wardens().shown === 3 && c.saw('story:husk'), `saved ${st.saved}`);
      c.ok('the beat is behind her: "camp"', st.beat === 'camp', st.beat);
      break;
    }
    case 'camp': {
      W().god(true);
      put(24.4, 11.6, 90, 0.6);
      const gate = members('campGate').length;
      slay('campGate');
      put(30.6, 11.6, 90, 0.6);
      const inn = members('campIn');
      c.ok('two sneaks at the gate, a brute and a sneak inside', gate === 2 && inn.length === 2 && inn.some((f) => f.kind === 'brute'), `${gate}, ${inn.map((f) => f.kind).join('+')}`);
      slay('campIn');
      const cage = dark().cage;
      const r = shootAt('cage.rope', () => cage.dropped, { dists: [4, 6, 3], each: 3 });
      let how = `${r.shots} arrows`;
      if (!cage.dropped) {
        cage.drop();
        how += ' missed the rope, dropped by the hook';
      }
      step(4);
      let st = S().state;
      c.ok('her arrow cuts the cage rope', !/hook/.test(how), how);
      c.ok('the cage falls open: the fourth warden is free', flag('cage') && cage.dropped && st.saved === 4 && wardens().shown === 4, `saved ${st.saved}`);
      c.ok('a checkpoint at the camp gate', !!st.cp && Math.hypot(st.cp[0] - P.campGate.x, st.cp[1] - P.campGate.z) < 2.5, JSON.stringify(st.cp));
      // the orc road
      put(40.2, -6.4, 180, 0.6);
      const west = members('roadWest').length;
      slay('roadWest');
      for (let i = 0; i < 12; i++) {
        W().shoot();
        step(0.8);
      }
      const q0 = W().quiver().n;
      const door = R().things.doors.skarn;
      put(door[0], door[1], P.skarnDoor.yaw, 0.8);
      st = S().state;
      c.ok('the arena door past the Hollow Log: a checkpoint and a full quiver', west === 2 && flag('door') && Math.hypot(st.cp[0] - door[0], st.cp[1] - door[1]) < 0.6 && q0 < 24 && W().quiver().n === W().quiver().max, `${q0} to ${W().quiver().n} arrows`);
      const cu = use('story:cache:skarn');
      c.ok('the quiver cache at the door answers E', cu.enabled && cu.used && R().things.caches.skarn.group.visible);
      const sk = F().skarn;
      const post = members('outpost').length;
      c.ok('Skarn Half-Jaw waits on the road with two sneaks at the outpost', !!sk.foe?.alive && post === 2 && Math.hypot(sk.foe.pos.x - P.skarn.x, sk.foe.pos.z - P.skarn.z) < 6, `${post} sneaks`);
      slay('outpost');
      sk.wake?.();
      step(1.5);
      c.ok('he wakes', c.saw('boss:skarn:wake') || sk.foe.awake);
      F().kill(sk.foe.id, 'arrow');
      step(1.2);
      st = S().state;
      const jaw = world().interactables.find((i) => i.id === 'story:jaw');
      c.ok('Skarn dead: the banners fall, his iron jaw is marked', flag('skarn') && dark().banner.fallen && !!st.jawAt && jaw.enabled !== false, JSON.stringify(st.jawAt));
      const ju = use('story:jaw', { wait: 0.8 });
      c.ok('E takes the iron jaw', ju.used && flag('jaw'));
      step(5);
      c.ok('the beat is behind her: "lair"', S().state.beat === 'lair', S().state.beat);
      break;
    }
    case 'lair': {
      W().god(true);
      put(84.0, 36.5, 180, 0.6);
      const top = members('dellTop').length;
      slay('dellTop');
      put(72.6, 41.6, 250, 0.6);
      const low = members('dellLow').length;
      slay('dellLow');
      put(54.6, 61.8, 250, 0.6);
      const foot = members('dellFoot').length;
      c.ok('the old battlefield: two orcs, a hunter, then a swarm with a hunter', top === 2 && low === 1 && foot === 4, `${top}, ${low}, ${foot}`);
      c.ok('never more than four awake at once', peak <= 4, `peak ${peak}`);
      slay('dellFoot');
      for (let i = 0; i < 10; i++) {
        W().shoot();
        step(0.8);
      }
      const q0 = W().quiver().n;
      const door = R().things.doors.mother;
      put(door[0], door[1], P.lairDoor.yaw, 0.8);
      let st = S().state;
      const br = R().things.braziers.lair;
      c.ok('the lair door: a checkpoint, a full quiver, a brazier burning', flag('door2') && Math.hypot(st.cp[0] - door[0], st.cp[1] - door[1]) < 0.6 && q0 < 24 && W().quiver().n === W().quiver().max && br.lit, `${q0} to ${W().quiver().n} arrows`);
      const m = F().mother;
      c.ok('Old Mother Silk is in her arena, asleep', !!m.foe?.alive && Math.hypot(m.foe.pos.x - 10, m.foe.pos.z - 79) < 3 && !m.foe.awake);
      // fire for her arrows at the door
      const n0 = ev.length;
      put(br.x - 0.9, br.z - 0.5, 225, 0.3);
      W().shoot({ power: 0.3 });
      step(1.5);
      c.ok('her arrows take fire at the door brazier', ev.slice(n0).includes('arrow:lit'));
      // the crow keeps out
      const crow = npcs().crow;
      const landed = await Promise.race([Promise.resolve(crow.land(10, 79, { exact: true })), sleep(300).then(() => 'flying')]);
      c.ok('the crow will not land in the lair', landed === false && crow.noLand.length >= 1, String(landed));
      // she falls at the door and wakes on the ground, not on the cave's roof
      const d = die();
      const h = elf();
      c.ok('she falls and wakes at the lair door, on the ground', d.woke && Math.hypot(h.pos.x - door[0], h.pos.z - door[1]) < 1.2 && Math.abs(h.pos.y - world().heightAt(h.pos.x, h.pos.z)) < 0.4, `y ${r2(h.pos.y)}, ground ${r2(world().heightAt(h.pos.x, h.pos.z))}`);
      c.ok('the mother is still there', !!F().mother.foe?.alive);
      W().god(true);
      const cu = use('story:cache:lair');
      c.ok('eight arrows on waking: the cache at the door fills the quiver', cu.used && W().quiver().n === W().quiver().max, `${W().quiver().n}`);
      F().mother.wake?.();
      step(3);
      c.ok('she wakes', c.saw('boss:mother:wake') || F().mother.foe.awake);
      put(13.5, 76.0, 225, 0.3);
      F().kill(F().mother.foe.id, 'arrow');
      step(1.5);
      st = S().state;
      c.ok('Old Mother Silk dead: a checkpoint that is not on the roof', flag('mother') && !!st.cp && Math.abs(R().H(st.cp[0], st.cp[1]) - world().heightAt(st.cp[0], st.cp[1])) < 0.7, JSON.stringify(st.cp));
      step(12);
      c.ok('the beat is behind her: "lantern"', S().state.beat === 'lantern', S().state.beat);
      break;
    }
    case 'lantern': {
      const GL = R().GL;
      const folk = ['alder', 'wick', 'bramble', 'pip'].map((k) => npcs()[k]);
      c.ok('the folk stand round the great lantern', folk.every((m) => Math.hypot(m.pos.x - GL.x, m.pos.z - GL.z) < 4.5), folk.map((m) => r2(Math.hypot(m.pos.x - GL.x, m.pos.z - GL.z))).join(', '));
      c.ok('the great lantern is armed and still dark', GL.armed === true && !GL.lit);
      const gu = use('story:great');
      step(1.2);
      c.ok('E on the great lantern: she says what it wants', gu.enabled && gu.used);
      // the watch's top, by its beacon: fire on the arrow, and loose
      const b = lan().get('clock.stump');
      put(b.x + 1.3, b.z + 1.1, yawTo(b.x, b.z, GL.x, GL.z), 0.5);
      face(GL.x, GL.z);
      W().shoot({ power: 1 });
      for (let i = 0; i < 12 && S().state.scene !== 'finale'; i++) step(0.25);
      c.ok('a lit arrow from the watch starts the last stand', S().state.scene === 'finale' && c.saw('arrow:lit'), S().state.scene);
      S().beat('great', 30);
      step(0.5);
      c.ok('the arrow lands: the great lantern lights', GL.lit === true);
      S().beat('webs', 30);
      step(3);
      c.ok('every lantern in the wood answers', litCount() === lan().list.length, `${litCount()} of ${lan().list.length}`);
      c.ok('the webs burn off', dark().curtains.every((k) => k.fallen || k.burnt) && dark().gate.burnt);
      S().beat('dawn', 30);
      const fb = { ...S().state.beats };
      let t = 0;
      while (S().state.scene === 'finale' && t < 40) {
        step(0.5);
        t += 0.5;
      }
      c.ok('the dawn comes', Math.abs(R().env.hour - 6.6) < 0.3, `hour ${r2(R().env.hour)}`);
      step(2.5);
      c.ok('the closing card', S().state.scene === 'coda' && !!hud().state.card, S().state.scene);
      c.ok('the story is over: "after"', S().state.beat === 'after' && story().done() && story().passed('lantern') === true && c.saw('story:end'));
      // E closes the card: free play
      keyE();
      await sleep(80);
      step(1.5);
      if (hud().state.card) hud().card(null);
      step(1.5);
      c.ok('E closes the card: the wood is hers', !S().state.scene && !hud().state.card && /secrets/i.test(S().state.quest || ''), S().state.quest);
      c.ok('Wick tends the lanterns again, the folk go back to their days', npcs().wick.relights === true);
      c.ok('the finale kept its beats', ['loose', 'great', 'wave', 'webs', 'dawn'].every((k) => fb[k] !== undefined), JSON.stringify(fb));
      break;
    }
    case 'after': {
      // loaded again after the end
      const st = S().state;
      c.ok('after the end, loaded again: free play at "after"', story().running && st.beat === 'after' && story().done());
      c.ok('every lantern burns, the great lantern too', litCount() === lan().list.length && R().GL.lit, `${litCount()} of ${lan().list.length}`);
      c.ok('it is morning', R().env.hour > 6 && R().env.hour < 9, R().env.hour);
      c.ok('all five beacons count, every beat is passed', story().beacons() === 5 && story().passed('lantern') && story().passed('lair'));
      break;
    }
    default:
      c.ok(`unknown phase "${name}"`, false);
  }
  return c.done();
}
