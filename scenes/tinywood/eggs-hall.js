import * as THREE from 'three';
import { defineRamp } from '../../engine/palette.js';
import { Glows, lin, smoothstep, darkEggMats, meshOf, freeSpot } from './eggs-kit.js';
import { berryCap, eyeGeo, fallenWarden, whiteQuiver, moundGeo } from './eggs-figures.js';

// Four of the thirteen eggs (the dark rework, Dec 7; docs/tinywood/eggs.md), round the hall and its friends:
//   holdstill  hold still: Pip puts a berry on his head. Hit it and the hall cheers. Miss and it takes his hat
//   toll       Old Toad's toll: bring him a hunter's eye. A verse, and a light walks to a warden's bones
//   crow       the crow's gift: follow the carrion crow from a fresh kill to the fallen warden, take her white arrow
//   ring       the Moon Ring: stand in it at midnight; the dead wardens' lights walk to a buried quiver

const PALE = lin('#dfe8f2');
const SILVER = lin('#a9bdd4');
const WISP = lin('#cfe0f0');
const JUICE = '#9a1a22';

/** the archer's white fletching (the Moon Ring's gift) */
const WHITE_FLETCH = ['#7c848c', '#a8b0b8', '#ccd3da', '#e6ebf0', '#f8fafc'];
const GREY_FLETCH = ['#5b5d5f', '#898b8b', '#b4b5b2', '#d7d6cf', '#eeede6'];
const fletchWhite = (on = true) => defineRamp('tw.hero.elf.fletch', on ? WHITE_FLETCH : GREY_FLETCH);

/** walk a point along a polyline at distance d: writes out.x, out.z; returns true at the end */
function along(pts, d, out) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= l) {
      out.x = a[0] + ((b[0] - a[0]) * d) / l;
      out.z = a[1] + ((b[1] - a[1]) * d) / l;
      return false;
    }
    d -= l;
  }
  const e = pts[pts.length - 1];
  out.x = e[0];
  out.z = e[1];
  return true;
}

// ---- 6. hold still --------------------------------------------------------------------------------------------------
export function holdStill(K) {
  const { world, scene } = K;
  const pip = K.modules.npcs?.pip;
  if (!pip?.body) return null;
  const B = berryCap();
  B.group.visible = false;
  scene.add(B.group);
  const st = { state: 'idle', t: 0, cool: 0, vx: 0, vy: 0, vz: 0, by: 0, bvy: 0 };
  const top = new THREE.Vector3();
  const HAT = { id: 'eggs:hat', kind: 'hat', x: 0, y: 0, z: 0 };
  const _d = new THREE.Vector3();
  const JUICE_O = { speed: 1.6, up: 1.2, life: 0.7, color: JUICE, colors: [JUICE, '#d6463a', '#5e1018'], gravity: 7, size: 1, shape: 3, glow: 0.2, lit: true };
  const target = world.targets.add({
    id: 'eggs:holdstill', kind: 'berry', x: 0, y: -50, z: 0, r: 0.1, weight: 0.5, enabled: false, after: 'pass',
    onHit() {
      if (st.state !== 'ready') return 'pass';
      hit();
      return 'pass';
    },
  });
  const hallOk = () => {
    const s = K.story;
    return !s || typeof s.passed !== 'function' || s.passed('hall') !== false;
  };
  K.on((type, d) => {
    if (type !== 'talk' || d.source === 'eggs' || !(d.name === 'pip' || d.who === 'kid') || d.line) return;
    if (st.state !== 'idle' || st.cool > 0 || !K.playing || !hallOk()) return;
    st.state = 'set';
    st.t = 0;
  });
  function headTop(out) {
    pip.body.worldPoint('head', out);
    out.y += 0.17;
    return out;
  }
  function begin() {
    pip.hold(true);
    const h = K.actor || K.elf;
    if (h) pip.body.face?.(h.pos.x, h.pos.z);
    B.group.visible = true;
    B.cap.position.set(0, 0, 0);
    B.cap.rotation.set(0, 0, 0);
    B.berry.visible = true;
    B.berry.position.set(0, 0, 0);
    target.enabled = true;
    st.state = 'ready';
    st.t = 0;
    K.toast('Pip sets a berry on his head and shuts his eyes.', { icon: 'bow' });
    K.moment('holdstill', 'ready', pip.pos);
  }
  function end(cool = 6) {
    pip.hold(false);
    target.enabled = false;
    B.group.visible = false;
    B.group.position.y = -50;
    st.state = 'idle';
    st.cool = cool;
  }
  function hit() {
    st.state = 'cheer';
    st.t = 0;
    target.enabled = false;
    B.berry.visible = false;
    K.fx.burst(target.x, target.y, target.z, 18, JUICE_O);
    pip.gesture('laugh', { dur: 2.4 });
    for (const who of ['alder', 'wick', 'bramble']) K.modules.npcs?.[who]?.gesture?.(who === 'alder' ? 'nod' : 'wave', { dur: 2 });
    K.modules.npcs?.wardens?.list?.forEach?.((w) => w.gesture?.('raise', { dur: 2 }));
    K.moment('holdstill', 'cheer', target);
    K.found('holdstill');
  }
  function miss(a) {
    st.state = 'hat';
    st.t = 0;
    target.enabled = false;
    _d.set(a.vel.x, 0, a.vel.z).normalize();
    st.vx = _d.x * 3.2;
    st.vz = _d.z * 3.2;
    st.vy = 2.4;
    st.bvy = 0;
    pip.gesture('flinch', { dur: 1.2 });
    K.moment('holdstill', 'hat', target);
  }
  // a short draw at the berry goes a hair low: it takes his hat. A full one is true. Either way the arrow flies on
  // past him (aimed through his space, so it never stops in him).
  K.onLoose((a) => {
    if (a.target !== target || st.state !== 'ready') return;
    const low = a.power < 0.85;
    const y = low ? target.y - 0.16 : target.y;
    // on through the berry (or just under it) and on 1.6 m past him, along the line from the bow
    _d.set(target.x - a.pos.x, y - a.pos.y, target.z - a.pos.z).normalize();
    HAT.x = target.x + _d.x * 1.6;
    HAT.y = y + _d.y * 1.6;
    HAT.z = target.z + _d.z * 1.6;
    const T = K.steer(a, HAT.x, HAT.y, HAT.z, HAT);
    if (low) {
      st.missAt = K.time + T * (Math.hypot(target.x - a.pos.x, target.z - a.pos.z) / Math.max(0.1, Math.hypot(HAT.x - a.pos.x, HAT.z - a.pos.z)));
      st.missA = a;
    }
    return true;
  });
  return {
    id: 'holdstill',
    name: 'Hold still',
    hint: 'Pip trusts your eye more than you do. Talk to him after the hall, then hold your draw steady.',
    where: 'Lanternhall, with Pip',
    how: 'talk to Pip, then an arrow at the berry on his head (full draw)',
    update(dt) {
      if (st.cool > 0) st.cool -= dt;
      if (st.state === 'idle') return;
      st.t += dt;
      if (st.state === 'set') {
        if (st.t > 1.6) begin();
        return;
      }
      headTop(top);
      if (st.state === 'ready' || st.state === 'cheer') {
        B.group.position.copy(top);
        B.group.rotation.y = pip.body.facing ?? 0;
        target.x = top.x;
        target.y = top.y + 0.11;
        target.z = top.z;
        if (st.missAt && K.time >= st.missAt && st.state === 'ready') {
          st.missAt = 0;
          miss(st.missA);
        }
        if (st.state === 'ready' && (K.near(top.x, top.z) > 24 || st.t > 45 || !K.playing)) end(2);
        if (st.state === 'cheer' && st.t > 3.2) end(10);
      } else if (st.state === 'hat') {
        // the cap flies off with the arrow; the berry drops
        if (st.t < dt * 1.5) B.group.position.copy(top);
        const g = K.standY(B.group.position.x + B.cap.position.x, B.group.position.z + B.cap.position.z);
        if (B.group.position.y + B.cap.position.y > g + 0.02) {
          st.vy -= 9 * dt;
          B.cap.position.x += st.vx * dt;
          B.cap.position.y += st.vy * dt;
          B.cap.position.z += st.vz * dt;
          B.cap.rotation.x += dt * 9;
        }
        st.bvy -= 9 * dt;
        const bg = K.standY(B.group.position.x, B.group.position.z) - B.group.position.y + 0.05;
        B.berry.position.y = Math.max(bg, B.berry.position.y + st.bvy * dt);
        if (st.t > 1.2 && st.t - dt <= 1.2) pip.gesture('laugh', { dur: 1.6 });
        if (st.t > 5) end(4);
      }
    },
    trigger() {
      if (st.state === 'idle' || st.state === 'set') begin();
      hit();
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 21);
      const p = pip.pos;
      K.place(p.x + 4.5, p.z + 4.5, -135);
      K.cam({ x: p.x + 1, y: p.y + 1.2, z: p.z + 1, ppu: o.ppu ?? 56 });
      if (o.ready) begin();
    },
    reset() {
      if (st.state !== 'idle') end(0);
      st.cool = 0;
    },
    get state() {
      return st.state;
    },
    target,
  };
}

// ---- 11. Old Toad's toll --------------------------------------------------------------------------------------------
export function toadsToll(K) {
  const { world, scene } = K;
  const toad = K.modules.npcs?.toad;
  const graves = K.modules.dark?.places?.ring?.graves;
  if (!toad || !graves?.length) return null;
  const eye = eyeGeo();
  eye.visible = false;
  scene.add(eye);
  const glows = new Glows(scene, 24, 'eggs:toll:light');
  const st = { eye: false, carry: !!K.keep('eye'), t: -1, d: 0, drops: 0 };
  const G = graves[0];
  const path = [[toad.pos.x, toad.pos.z], [-6.0, 7.6], [-3.6, 3.0], [0.2, -0.6], [G.x, G.z]];
  const at = { x: 0, z: 0 };
  const VERSE = [
    'Down in the ring where the pale caps grow,',
    'four of your wardens rot below.',
    'The brood took the meat and left the bone.',
    'Go to them, archer. They lie alone.',
  ];
  const carry = (on) => {
    st.carry = on;
    K.keep('eye', on ? true : null);
    world.emit('carry', { what: 'eye', on, source: 'eggs' });
  };
  K.on((type, d) => {
    if (type !== 'foe' || d.phase !== 'die' || d.kind !== 'hunter' || d.how !== 'weak') return;
    if (st.eye || st.carry || K.isFound('toll')) return;
    st.drops++;
    if (st.drops > 1 && Math.random() > 0.35) return;
    eye.position.set(d.x + 0.4, K.standY(d.x + 0.4, d.z), d.z + 0.3);
    eye.rotation.y = Math.random() * 6.28;
    eye.visible = true;
    st.eye = true;
    K.moment('toll', 'eye', eye.position);
  });
  const give0 = K.interact({
    id: 'eggs:toll',
    pos: new THREE.Vector3(toad.pos.x + 0.9, toad.pos.y + 0.5, toad.pos.z + 0.9),
    r: 1.8,
    label: 'Give the eye',
    icon: 'hand',
    when: () => st.carry,
    onUse() {
      give();
    },
  });
  function give() {
    carry(false);
    toad.snap?.();
    toad.croak?.();
    world.emit('talk', { who: 'toad', name: 'Old Toad', line: VERSE, source: 'eggs' });
    st.t = 0;
    st.d = 0;
    K.moment('toll', 'verse', toad.pos);
    K.found('toll');
  }
  return {
    id: 'toll',
    name: "Old Toad's toll",
    hint: 'Old Toad takes his toll in eyes. A hunter spider has plenty. Hit one where it is weak.',
    where: 'Old Toad on his pebble by the Black Mere',
    how: "bring him a hunter's eye (a weak-spot kill drops one)",
    update(dt, t) {
      // (the toad sits down on his pebble after we were built: the prompt and the light's way start where he is)
      give0.pos.set(toad.pos.x + 0.5, toad.pos.y + 0.5, toad.pos.z + 0.5);
      path[0][0] = toad.pos.x;
      path[0][1] = toad.pos.z;
      if (st.eye) {
        const h = K.actor;
        eye.position.y = K.standY(eye.position.x, eye.position.z) + 0.02 * Math.sin(t * 3);
        if (h && K.playing && Math.hypot(h.pos.x - eye.position.x, h.pos.z - eye.position.z) < 0.9) {
          st.eye = false;
          eye.visible = false;
          carry(true);
          K.toast("A hunter's eye. Old Toad might want it.", { icon: 'eye' });
          K.moment('toll', 'take', h.pos);
        }
      }
      glows.begin();
      if (st.t >= 0) {
        // the light walks from his pebble to the grave, then burns there a while
        st.t += dt;
        const delay = 3;
        if (st.t > delay) st.d += dt * 2.6;
        const end = along(path, st.d, at);
        const y = K.standY(at.x, at.z) + 0.7 + 0.12 * Math.sin(t * 2.2);
        const k = smoothstep(0, 1.2, st.t) * (end ? 1 - smoothstep(8, 14, st.end || 0) : 1);
        if (end) st.end = (st.end || 0) + dt;
        glows.add(at.x, y, at.z, 3, 1.8 * k, PALE, 2);
        glows.add(at.x, y, at.z, 6, 0.5 * k, SILVER, 3);
        for (let i = 1; i < 5; i++) {
          along(path, Math.max(0, st.d - i * 0.5), at);
          glows.add(at.x, K.standY(at.x, at.z) + 0.6, at.z, 1, 0.5 * k * (1 - i / 5), WISP, 3);
        }
        if (end && st.end > 14) {
          st.t = -1;
          st.end = 0;
        }
      }
      glows.end();
    },
    trigger() {
      if (!st.carry) carry(true);
      give();
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 22);
      K.place(toad.pos.x + 2.2, toad.pos.z + 2, -135);
      K.cam({ x: toad.pos.x + 1, y: toad.pos.y + 0.8, z: toad.pos.z + 1, ppu: o.ppu ?? 52 });
    },
    restore() {
      if (st.carry) world.emit('carry', { what: 'eye', on: true, source: 'eggs' });
    },
    reset() {
      if (st.carry) carry(false);
      st.eye = false;
      eye.visible = false;
      st.t = -1;
      st.drops = 0;
    },
    /** drop an eye at (x, z) (tests) */
    drop(x, z) {
      eye.position.set(x, K.standY(x, z), z);
      eye.visible = true;
      st.eye = true;
    },
    get carrying() {
      return st.carry;
    },
  };
}

// ---- 13. the crow's gift ------------------------------------------------------------------------------------------
export function crowsGift(K) {
  const { world, scene, L } = K;
  const crow = K.modules.npcs?.crow || K.modules.npcs?.robin;
  if (!crow?.st) return null;
  // the fallen warden: against the stump's first great root, the way the crow keeps coming back to
  const R0 = L.ROOTS?.[0];
  const a0 = R0 ? R0.pts[0] : [-23.0, -18.3, 0, 0], a1 = R0 ? R0.pts[R0.pts.length - 1] : [-31.1, -14.3, 0, 0];
  const mx = a0[0] + (a1[0] - a0[0]) * 0.6, mz = a0[1] + (a1[1] - a0[1]) * 0.6;
  let nx = -(a1[1] - a0[1]), nz = a1[0] - a0[0];
  const nl = Math.hypot(nx, nz);
  nx /= nl;
  nz /= nl;
  // the side away from the stump
  if ((mx + nx - L.STUMP.x) ** 2 + (mz + nz - L.STUMP.z) ** 2 < (mx - L.STUMP.x) ** 2 + (mz - L.STUMP.z) ** 2) {
    nx = -nx;
    nz = -nz;
  }
  const W = { x: mx + nx * 1.1, z: mz + nz * 1.1 };
  W.y = K.standY(W.x, W.z);
  const F = fallenWarden();
  F.group.position.set(W.x, W.y, W.z);
  F.group.rotation.y = Math.atan2(nx, nz);
  F.group.scale.setScalar(1.15);
  scene.add(F.group);
  const PERCH = { x: W.x + nx * 3.4 + nz * 1.2, z: W.z + nz * 3.4 - nx * 1.2 };
  const st = { state: 'idle', t: 0, kills: 0, run: 0 };
  K.on((type, d) => {
    if (type !== 'foe' || d.phase !== 'die') return;
    if (st.state !== 'idle' || K.isFound('crow') || !K.playing) return;
    if (crow.st.held || crow.state !== 'away') return;
    st.kills++;
    if (st.kills > 1 && Math.random() > 0.5) return;
    st.state = 'landing';
    st.t = 0;
    st.kx = d.x;
    st.kz = d.z;
    crow.land(d.x, d.z, { feed: true }); // (it waits for the fight to end and feeds behind the body: npcs-robin.js)
    K.moment('crow', 'land', d);
  });
  K.interact({
    id: 'eggs:crow',
    pos: new THREE.Vector3(W.x, W.y + 0.5, W.z),
    r: 1.6,
    label: 'Take the white arrow',
    icon: 'hand',
    when: () => st.state === 'arrived',
    onUse() {
      take();
    },
  });
  // the crow's own guide (npcs-robin.js): low and slow to the perch by the warden, circling when she falls behind
  function guide() {
    st.state = 'guide';
    st.t = 0;
    const run = ++st.run;
    crow.guide(PERCH.x, PERCH.z, {
      face: W, wait: 12, lose: 28, patience: 10,
      done(ok) {
        if (run !== st.run || st.state !== 'guide') return;
        if (ok) {
          st.state = 'arrived';
          K.moment('crow', 'perch', crow.pos);
        } else st.state = 'idle';
      },
    });
    K.moment('crow', 'rise', crow.pos);
  }
  function perch() {
    const s = crow.st;
    crow.pos.set(PERCH.x, K.standY(PERCH.x, PERCH.z), PERCH.z);
    s.h = Math.atan2(W.x - PERCH.x, W.z - PERCH.z);
    s.state = 'ground';
    s.open = 0;
    s.pitch = s.roll = 0;
    s.bound = 0;
    st.state = 'arrived';
    K.moment('crow', 'perch', crow.pos);
  }
  function free() {
    const s = crow.st;
    s.held = null;
    if (s.state === 'ground') crow.leave?.();
    else crow.release?.();
  }
  function take() {
    F.arrow.visible = false;
    K.keep('crow', true);
    K.moment('crow', 'take', W);
    K.found('crow');
    st.state = 'idle';
    free();
  }
  return {
    id: 'crow',
    name: "The crow's gift",
    hint: 'The carrion crow eats where you kill, then flies low to the one it keeps going back to. Follow it.',
    where: 'a great root on the stump, west side',
    how: 'make a kill, let the crow feed, follow it to the fallen warden',
    update(dt) {
      if (st.state === 'idle' || st.state === 'arrived') return;
      st.t += dt;
      const s = crow.st;
      if (st.state === 'landing') {
        if (crow.state === 'ground' && !s.held) {
          st.state = 'feed';
          st.t = 0;
        } else if (crow.feeding) st.t = 0;
        else if (st.t > 14) st.state = 'idle';
        return;
      }
      if (st.state === 'feed') {
        if (st.t > 3) guide();
        return;
      }
      // (the guide flies itself; she wandering off out of play lets it go)
      if (!K.playing) {
        st.state = 'idle';
        free();
      }
    },
    trigger() {
      if (st.state === 'guide' || st.state === 'arrived') take();
      else {
        crow.st.held = { name: 'guide' };
        perch();
        take();
      }
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 20.5);
      K.place(W.x + nx * 2.6 - nz * 2, W.z + nz * 2.6 + nx * 2, 0);
      K.cam({ x: W.x + nx * 1.5, y: W.y + 1.2, z: W.z + nz * 1.5, ppu: o.ppu ?? 44 });
      if (o.perch) {
        crow.st.held = { name: 'guide' };
        perch();
      }
    },
    restore() {
      if (K.keep('crow')) F.arrow.visible = false;
    },
    reset() {
      if (st.state === 'guide' || st.state === 'arrived') free();
      st.state = 'idle';
      st.kills = 0;
      F.arrow.visible = true;
    },
    get state() {
      return st.state;
    },
    /** start the guide from where the crow is now (tests: no kill needed) */
    guide(x, z) {
      crow.pos.set(x, K.standY(x, z) + 2, z);
      crow.st.held = null;
      crow.st.state = 'flyover'; // (in the air where it is: the guide starts from here)
      guide();
    },
    warden: W,
  };
}

// ---- 12. the Moon Ring ----------------------------------------------------------------------------------------------
export function moonRing(K) {
  const { world, scene, L } = K;
  const graves = K.modules.dark?.places?.ring?.graves;
  const R = L.SITES?.fairyRing;
  if (!graves?.length || !R) return null;
  const spot = freeSpot(K, 4.8, -10.4, { room: 0.6, reach: 3, trails: false });
  const C = { x: spot.x, z: spot.z, y: K.standY(spot.x, spot.z) };
  const M = darkEggMats();
  const mound = meshOf(moundGeo(0.55), M.cloth, 'eggs:ring:mound');
  mound.position.set(C.x, C.y - 0.02, C.z);
  scene.add(mound);
  const Q = whiteQuiver();
  Q.position.set(C.x, C.y - 0.8, C.z);
  Q.visible = false;
  scene.add(Q);
  const glows = new Glows(scene, 48, 'eggs:ring:wisps');
  const paths = graves.slice(0, 4).map((g, i) => [[g.x, g.z], [R.x + Math.cos(i * 1.6) * 0.8, R.z + Math.sin(i * 1.6) * 0.8], [(R.x + C.x) / 2 + 0.6 * (i - 1.5), (R.z + C.z) / 2], [C.x + Math.cos(i * 1.57) * 0.6, C.z + Math.sin(i * 1.57) * 0.6]]);
  const st = { state: 'idle', t: 0, inT: 0, d: 0, dug: false };
  const at = { x: 0, z: 0 };
  K.interact({
    id: 'eggs:ring',
    pos: new THREE.Vector3(C.x, C.y + 0.3, C.z),
    r: 1.3,
    label: 'Dig',
    icon: 'hand',
    when: () => st.state === 'wait',
    onUse() {
      dig();
    },
  });
  function start() {
    st.state = 'walk';
    st.t = 0;
    st.d = 0;
    K.moment('ring', 'rise', R);
  }
  function dig() {
    st.state = 'dig';
    st.t = 0;
    Q.visible = true;
    K.moment('ring', 'dig', C);
  }
  function give() {
    fletchWhite();
    K.elf?.refill?.();
    K.keep('ring', true);
    K.found('ring');
    K.moment('ring', 'quiver', C);
  }
  return {
    id: 'ring',
    name: 'The Moon Ring',
    hint: 'Four wardens lie round the Moon Ring. Stand in it at the turn of midnight and wait. They will show you.',
    where: 'the Moon Ring, then a cache by the bridge path',
    how: 'stand in the ring for 3 s between 23:00 and 01:00, follow the lights, dig',
    update(dt, t) {
      if (st.state === 'idle' || st.state === 'done') {
        if (st.state === 'idle' && !K.isFound('ring') && K.playing && K.isWitching() && K.near(R.x, R.z) < (R.r ?? 3.5)) {
          st.inT += dt;
          if (st.inT > 3) start();
        } else st.inT = 0;
        if (st.state === 'idle') return;
      }
      st.t += dt;
      glows.begin();
      if (st.state === 'walk' || st.state === 'wait') {
        if (st.state === 'walk') st.d += dt * 1.5;
        let ends = 0;
        for (let i = 0; i < paths.length; i++) {
          const e = along(paths[i], Math.max(0, st.d - i * 0.6), at);
          if (e) ends++;
          const y = K.standY(at.x, at.z) + 0.55 + 0.1 * Math.sin(t * 2 + i);
          const k = smoothstep(0, 2, st.t);
          glows.add(at.x, y, at.z, 3, 1.5 * k, PALE, 2);
          glows.add(at.x, y - 0.25, at.z, 5, 0.35 * k, SILVER, 3);
        }
        if (st.state === 'walk' && ends === paths.length) {
          st.state = 'wait';
          K.moment('ring', 'wait', C);
        }
      } else if (st.state === 'dig') {
        // the quiver comes up out of the soil, then she takes it
        const up = smoothstep(0, 1.4, st.t);
        Q.position.y = C.y - 0.8 + up * 1.0;
        Q.rotation.y = st.t * 0.4;
        mound.scale.setScalar(1 - up * 0.6);
        glows.add(C.x, C.y + 0.8 * up + 0.2, C.z, 6, 0.8 * up * (1 - smoothstep(2.2, 3.2, st.t)), PALE, 3);
        if (st.t > 2.2 && st.t - dt <= 2.2) give();
        if (st.t > 3.2) {
          Q.visible = false;
          mound.visible = false;
          st.state = 'done';
        }
      }
      glows.end();
    },
    trigger() {
      if (st.state === 'idle' || st.state === 'done') start();
      st.d = 99;
      dig();
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 23.6);
      K.place(R.x, R.z, 135);
      K.cam({ x: (R.x + C.x) / 2, y: 0.8, z: (R.z + C.z) / 2, ppu: o.ppu ?? 36 });
      if (o.walk) {
        start();
        st.d = o.walk;
      }
    },
    restore() {
      if (K.keep('ring')) {
        fletchWhite();
        mound.visible = false;
        st.state = 'done';
      }
    },
    reset() {
      if (st.state === 'done' || K.keep('ring')) fletchWhite(false);
      st.state = 'idle';
      st.inT = 0;
      mound.visible = true;
      mound.scale.setScalar(1);
      Q.visible = false;
      glows.begin();
      glows.end();
    },
    get state() {
      return st.state;
    },
    cache: C,
  };
}
