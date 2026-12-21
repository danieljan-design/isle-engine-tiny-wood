import * as THREE from 'three';
import { V3, TAU, DEG, ease, easeOut, back, clamp, smoothstep, lerp, paint, meshOf, mergeColored, Glows, lin } from './eggs-kit.js';

// The wood's folk: the snail race (walk beside the snail as the mouse and race her to her next stop: she somehow wins,
// whooshing past on her own slime with her eyes tucked in), someone at home (knock three times on the old stump's root
// door: a light comes on behind the peep window, someone knocks back, two sleepy eyes look out and a smoke ring puffs
// out of the window) and the robin's thank-you (once the egg is home, sit on top of the old stump at dawn: the robin
// and her chick land beside you).

// ======================================================================================================================
// 7. the snail race

export function snailRace(K) {
  const { scene, world, fx } = K;
  const snail = K.modules.npcs?.snail;
  if (!snail?.heading || !snail.whoosh || !snail.stops?.length) return null;
  // her loop's stops (home, the bramble's south-east edge, the puddle's west shore)
  const STOPS = snail.stops;
  const st = { side: 0, race: null, slide: null, cool: 0, lay: 0 };
  const _p = new V3(), _f = new V3();
  // the glistening streak she leaves as she whooshes (fades over a few seconds)
  const shine = new Glows(scene, 320, 'eggs:race');
  const streak = [];
  const cSlime = lin('#e8f0f4'), cSlime2 = lin('#b8d0d8');
  function begin(goal, mouse) {
    st.race = { goal, t: 0 };
    snail.lookAt?.(mouse ? { x: mouse.pos.x, y: mouse.pos.y + 0.8, z: mouse.pos.z } : null);
    snail.gesture?.('nod');
    K.moment('race', 'start', snail.pos, { to: goal.what });
    st.lookT = 1.8;
  }
  function startSlide() {
    const g = st.race.goal;
    const p = snail.pos;
    st.slide = { x: p.x, z: p.z, v: 0, t: 0, h: Math.atan2(g.x - p.x, g.z - p.z) };
    snail.whoosh(p.x, p.z, st.slide.h); // eyes tucked in, held: we slide her
    K.moment('race', 'whoosh', snail.pos);
  }
  function win() {
    const g = st.race.goal;
    if (st.slide) snail.whoosh(g.x + Math.sin(st.slide.h) * 0.1, g.z + Math.cos(st.slide.h) * 0.1, st.slide.h);
    snail.whoosh(null);
    snail.gesture?.('laugh');
    const p = snail.pos;
    fx.burst(p.x, p.y + 2.2, p.z, 18, { speed: 1.6, up: 1.2, life: 1.4, size: 1, glow: 1.1, colors: ['#fff4c8', '#e8f0ff', '#f8e0a0'] });
    K.moment('race', 'win', p);
    const m = K.hero('mouse');
    if (m && Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < 9) m.gesture?.('shrug');
    K.found('race');
    st.race = null;
    st.slide = null;
    st.cool = 25;
  }
  function drawStreak(dt) {
    shine.begin();
    for (let i = streak.length - 1; i >= 0; i--) {
      const q = streak[i];
      q.t += dt;
      if (q.t > 4.5) {
        streak.splice(i, 1);
        continue;
      }
      // a shimmer that runs along the streak: most of it pale and wet, a few points catching the light
      const tw = 0.5 + 0.5 * Math.sin(q.t * 5 + q.x * 3.1 + q.z * 2.3);
      const g = (1 - q.t / 4.5) * (0.35 + 0.5 * tw);
      shine.add(q.x, q.y, q.z, tw > 0.92 ? 2 : 1, g, tw > 0.7 ? cSlime : cSlime2, 0);
    }
    shine.end();
  }
  function update(dt) {
    drawStreak(dt);
    if (st.cool > 0) st.cool -= dt;
    if (st.lookT > 0 && (st.lookT -= dt) <= 0) snail.lookAt?.(null);
    const s = snail.pos;
    const mouse = K.hero('mouse');
    const played = K.actor && K.actor === mouse;
    if (!st.race) {
      // the challenge: the mouse walking beside her, the same way she is going, while she is on her way somewhere
      const hd = snail.heading();
      if (!played || st.cool > 0 || !hd?.going) {
        st.side = 0;
        return;
      }
      const goal = STOPS[hd.stop];
      if (!goal) return;
      const d = Math.hypot(mouse.pos.x - s.x, mouse.pos.z - s.z);
      const toGoal = Math.hypot(goal.x - s.x, goal.z - s.z);
      const v = mouse.mover?.vel;
      const sp = v ? Math.hypot(v.x, v.z) : 0;
      const along = sp > 0.6 ? (v.x * (goal.x - s.x) + v.z * (goal.z - s.z)) / (sp * toGoal) : 0;
      st.side = d < 4.8 && along > 0.45 && toGoal > 9 ? st.side + dt : Math.max(0, st.side - dt * 0.5);
      if (st.side > 1.0) begin(goal, mouse);
      return;
    }
    const r = st.race;
    r.t += dt;
    const g = r.goal;
    if (st.slide) {
      // the whoosh: tucked in, gliding fast on her own slime, a glistening streak behind her
      const sl = st.slide;
      sl.t += dt;
      const dS = Math.hypot(g.x - sl.x, g.z - sl.z);
      const dM = Math.hypot(g.x - mouse.pos.x, g.z - mouse.pos.z);
      const msp = Math.max(2.4, K.speedOf(mouse));
      const want = clamp((dS / Math.max(0.35, dM / msp)) * 1.3, 8, 24);
      sl.v += (want - sl.v) * Math.min(1, dt * (sl.t < 0.4 ? 4 : 8));
      const step = Math.min(dS, sl.v * dt);
      sl.h = Math.atan2(g.x - sl.x, g.z - sl.z);
      sl.x += Math.sin(sl.h) * step;
      sl.z += Math.cos(sl.h) * step;
      snail.whoosh(sl.x, sl.z, sl.h); // (she lays her own trail under her)
      // a few glints flying off it
      _p.set(sl.x - Math.sin(sl.h) * 0.9, world.heightAt(sl.x, sl.z) + 0.02, sl.z - Math.cos(sl.h) * 0.9);
      _f.set(Math.sin(sl.h), 0, Math.cos(sl.h));
      st.lay -= dt;
      if (st.lay <= 0) {
        st.lay = 0.05;
        for (const sd of [-0.38, 0.38]) streak.push({ x: _p.x + _f.z * sd, y: _p.y + 0.04, z: _p.z - _f.x * sd, t: 0, k: sd === 0 ? 1 : 0 });
        if (streak.length > 300) streak.splice(0, streak.length - 300);
      }
      if (K.rng.next() < dt * 30) fx.spark(_p.x + K.rng.float(-0.5, 0.5), _p.y + 0.15, _p.z + K.rng.float(-0.5, 0.5), { vy: 0.6, life: 0.5, size: 1, glow: 0.9, color: '#eef4ff' });
      // speed streaks off her shell and a spray of slime glints behind
      if (K.rng.next() < dt * 40) {
        const up = K.rng.float(0.6, 2.6), sd = K.rng.float(-1.2, 1.2);
        fx.spark(sl.x - _f.x * 1.6 + _f.z * sd, world.heightAt(sl.x, sl.z) + up, sl.z - _f.z * 1.6 - _f.x * sd, { vx: -_f.x * 6, vz: -_f.z * 6, life: 0.28, size: 2, glow: 0.7, color: '#f4f8ff', shape: 1 });
      }
      if (dS < 0.15) win();
      return;
    }
    // racing: she keeps gliding her way (slowly); if the mouse is about to get there first, she whooshes past
    const dS = Math.hypot(g.x - s.x, g.z - s.z);
    const dM = Math.hypot(g.x - mouse.pos.x, g.z - mouse.pos.z);
    const hd = snail.heading();
    if (hd && !hd.going && dS < 0.6) {
      // she got there by herself
      st.slide = null;
      win();
      return;
    }
    if (dM < dS && dM < 7.5) startSlide();
    else if (r.t > 90 || (Math.hypot(mouse.pos.x - s.x, mouse.pos.z - s.z) > 26 && dM > 26) || !played) {
      st.race = null;
      K.moment('race', 'off', snail.pos);
    }
  }
  return {
    id: 'race',
    name: 'the snail race',
    hint: 'The snail never hurries. Walk beside her as the mouse while she is on her way somewhere, then race her there.',
    where: "the snail's loop: her home under the ferns, the bramble's edge, the puddle's west shore",
    how: "As the mouse, walk beside the snail (within about 5 m, the way she is going) while she glides to her next stop, for about a second: she nods, the race is on. Run for her stop: just before the mouse gets there she tucks her eyes in and whooshes past on her own slime, and wins by a nose (if the mouse dawdles she simply gets there first). Found when she wins.",
    update,
    trigger() {
      // a race to her next stop from where she is, the whoosh at once (for renders)
      const hd = snail.heading() || { stop: 0, going: false };
      const goal = hd.going ? STOPS[hd.stop] : STOPS[(hd.stop + 1) % STOPS.length];
      st.race = { goal, t: 0 };
      startSlide();
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 11);
      // the leg from the bramble to the puddle's west shore (open ground): her 11 m short of the shore stop, the mouse
      // 5 m short of it, a step to the camera's side of her line
      const goal = STOPS[2], from = STOPS[1];
      const az = (o.az ?? 45) * DEG;
      const cx = Math.sin(az), cz = Math.cos(az);
      const len = Math.hypot(goal.x - from.x, goal.z - from.z);
      const ux = (goal.x - from.x) / len, uz = (goal.z - from.z) / len;
      const sideK = uz * cx - ux * cz > 0 ? 1 : -1;
      snail.release?.();
      snail.resume?.();
      snail.place(goal.x - ux * 11, goal.z - uz * 11, Math.atan2(ux, uz));
      snail.heading(2);
      const tw = window.__tinywood;
      tw?.play?.('mouse');
      const mx = goal.x - ux * 5 + uz * 1.6 * sideK, mz = goal.z - uz * 5 - ux * 1.6 * sideK;
      tw?.place?.('mouse', mx, mz, (Math.atan2(ux, uz) * 180) / Math.PI);
      tw?.cam?.({ x: goal.x - ux * 4, z: goal.z - uz * 4, ppu: o.ppu ?? 24, az: o.az ?? 45 });
    },
    reset() {
      if (st.slide) snail.whoosh(null);
      st.race = null;
      st.slide = null;
      st.cool = 0;
    },
    anchor: STOPS[0],
    st,
  };
}

// ======================================================================================================================
// 11. someone at home (the old stump's root door)

export function rootDoor(K) {
  const { scene, world, L, fx } = K;
  const ST = L.STUMP;
  const door = ST.door;
  if (!door) return null;
  const A = door.a * DEG;
  const out = new V3(Math.cos(A), 0, Math.sin(A));
  const gy = L.height(ST.x + out.x * (ST.r + 0.6), ST.z + out.z * (ST.r + 0.6));
  const front = new V3(ST.x + out.x * (ST.r + 0.75), gy, ST.z + out.z * (ST.r + 0.75));
  const peep = new V3(ST.x + out.x * 8.5, gy + 1.95, ST.z + out.z * 8.5);
  const side = new V3(-out.z, 0, out.x);
  const glows = new Glows(scene, 160, 'eggs:door');
  // the door's outline (local: x across, y up from the ground), just proud of the door's face: light leaks round it
  const rim = [];
  {
    const R = 1.0, cy = 1.62, r = 8.5;
    for (let i = 0; i <= 10; i++) rim.push([-R - 0.04, 0.08 + (i / 10) * (cy - 0.08)]);
    for (let i = 1; i < 18; i++) {
      const a = Math.PI - (i / 18) * Math.PI;
      rim.push([Math.cos(a) * (R + 0.04), cy + Math.sin(a) * (R + 0.04)]);
    }
    for (let i = 10; i >= 0; i--) rim.push([R + 0.04, 0.08 + (i / 10) * (cy - 0.08)]);
    for (let i = 1; i < 9; i++) rim.push([-R + (i / 9) * 2 * R, 0.05]);
    for (const q of rim) q.push(r);
  }
  const cWarm = lin('#ffd890'), cWarm2 = lin('#ffb860'), cEye = lin('#fff6d8'), cSmoke = lin('#d8d4cc');
  // the light spilling out of the door's cracks onto the step
  const light = K.light({ pos: new V3(ST.x + out.x * 9.2, gy + 1.3, ST.z + out.z * 9.2), radius: 3.4, color: '#ffc070', intensity: 0, night: false });
  const st = { knocks: [], on: false, t: 0, lit: 0, smoke: [] };
  function knock(hero) {
    const now = K.time;
    st.knocks = st.knocks.filter((k) => now - k < 6);
    st.knocks.push(now);
    hero?.gesture?.('pat');
    fx.burst(front.x - out.x * 0.5, gy + 1.3, front.z - out.z * 0.5, 4, { speed: 0.4, up: 0.2, life: 0.8, size: 1, glow: 0, colors: ['#7a6450', '#9a8468'], gravity: -2 }, true);
    K.moment('knock', 'knock', front, { n: st.knocks.length });
    if (st.knocks.length >= 3 && !st.on) {
      st.knocks.length = 0;
      st.on = true;
      st.t = -1.4; // a pause: someone is getting up
    }
  }
  const it = K.interact({
    id: 'eggs:door',
    pos: front.clone().add(new V3(0, 1.1, 0)),
    r: 1.2,
    label: 'Knock',
    gesture: 'pat',
    onUse: (h) => knock(h),
  });
  const KNOCK_BACK = [0.9, 1.3, 1.7];
  function update(dt, t) {
    if (st.on) {
      const prev = st.t;
      st.t += dt;
      const T = st.t;
      if (prev < 0 && T >= 0) K.moment('knock', 'light', peep);
      for (let i = 0; i < 3; i++) {
        if (prev < KNOCK_BACK[i] && T >= KNOCK_BACK[i]) {
          K.moment('knock', 'answer', peep, { i });
          // dust shaken off the frame with each knock from inside
          const s = (i - 1) * 0.6;
          fx.burst(peep.x + side.x * s, gy + 2.6, peep.z + side.z * s, 5, { speed: 0.5, up: 0.1, life: 1.0, size: 1, glow: 0, colors: ['#8a7458', '#a89070'], gravity: -3 }, true);
          if (i === 0) K.found('knock');
        }
      }
      if (prev < 4.2 && T >= 4.2) {
        // a smoke ring from the peep window (someone in there has a pipe)
        st.smoke.push({ t: 0 });
        K.moment('knock', 'smoke', peep);
      }
      if (prev < 5.3 && T >= 5.3) st.smoke.push({ t: 0, small: true });
      if (T > 9) st.on = false;
    }
    const want = st.on && st.t >= 0 && st.t < 7.5 ? 1 : 0;
    st.lit += (want - st.lit) * Math.min(1, dt * (want ? 3 : 1.2));
    light.on = st.lit > 0.02;
    light.intensity = 2.4 * st.lit * (0.92 + 0.08 * Math.sin(t * 9));
    glows.begin();
    if (st.lit > 0.02) {
      // the peep window glows warm (a little square of light), and two sleepy eyes look out a moment
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const x = peep.x + side.x * i * 0.07 + out.x * 0.02, z = peep.z + side.z * i * 0.07 + out.z * 0.02;
        glows.add(x, peep.y + j * 0.07, z, 1, 1.1 * st.lit, (i + j) % 2 ? cWarm2 : cWarm, 0);
      }
      // light leaking round the door's edge and under it
      for (let i = 0; i < rim.length; i++) {
        const [lx, ly, rr] = rim[i];
        const x = ST.x + out.x * rr + side.x * lx, z = ST.z + out.z * rr + side.z * lx;
        const f = 0.75 + 0.25 * Math.sin(t * 7 + i * 1.3);
        glows.add(x, gy + ly, z, i % 2 ? 2 : 1, 1.25 * st.lit * f, i % 3 ? cWarm : cWarm2, 0);
      }
      const T = st.on ? st.t : 99;
      if (T > 2.4 && T < 6.6) {
        const blink = (T > 3.5 && T < 3.65) || (T > 5.2 && T < 5.35);
        if (!blink) for (const s of [-1, 1]) glows.add(peep.x + side.x * s * 0.11 + out.x * 0.08, peep.y + 0.02, peep.z + side.z * s * 0.11 + out.z * 0.08, 2, 1.6, cEye, 0);
      }
    }
    for (let i = st.smoke.length - 1; i >= 0; i--) {
      const sm = st.smoke[i];
      sm.t += dt;
      if (sm.t > 5) {
        st.smoke.splice(i, 1);
        continue;
      }
      const k = sm.t / 5;
      const rr = (sm.small ? 0.2 : 0.3) + easeOut(k) * (sm.small ? 0.6 : 1.0);
      const c = peep.clone().addScaledVector(out, 0.2 + sm.t * 0.35);
      c.y += sm.t * 0.55 + 0.1;
      const n = 18;
      for (let q = 0; q < n; q++) {
        const a = (q / n) * TAU;
        // the ring stands up, facing out of the door, and slowly tips back as it rises
        const x = c.x + side.x * Math.cos(a) * rr + out.x * Math.sin(a) * rr * k * 0.6;
        const y = c.y + Math.sin(a) * rr * (1 - k * 0.6);
        const z = c.z + side.z * Math.cos(a) * rr + out.z * Math.sin(a) * rr * k * 0.6;
        const g = (1 - k) * 0.9;
        if ((q + Math.floor(sm.t * 4)) % 5 !== 0) glows.add(x, y, z, k < 0.35 ? 2 : 1, 0.6 * g, cSmoke, 0);
      }
    }
    glows.end();
  }
  return {
    id: 'knock',
    name: 'someone at home',
    hint: "The old stump's round root door is never opened. Knock on it three times and wait.",
    where: "the Old Stump's root door, on its south side",
    how: 'Any friend presses E at the root door (Knock) three times within 6 s. After a pause a warm light comes on behind the peep window, three knocks answer from inside, two sleepy eyes look out and blink, and a smoke ring (then a little one) puffs out of the window. Found on the first knock back.',
    update,
    trigger() {
      st.on = true;
      st.t = -0.3;
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 21.8);
      const tw = window.__tinywood;
      tw?.play?.('mouse');
      // on the step, to the door's left on the screen, turned to it
      const sx = -Math.cos(45 * DEG), sz = Math.sin(45 * DEG);
      const mx = front.x + out.x * 0.5 + sx * 1.5, mz = front.z + out.z * 0.5 + sz * 1.5;
      tw?.place?.('mouse', mx, mz, (Math.atan2(peep.x - mx, peep.z - mz) * 180) / Math.PI);
      tw?.cam?.({ x: peep.x + out.x * 1.2, z: peep.z + out.z * 1.2, y: gy + 1.4, ppu: o.ppu ?? 30, az: 45 });
    },
    reset() {
      st.on = false;
      st.knocks.length = 0;
      st.smoke.length = 0;
    },
    anchor: peep,
    interactable: it,
  };
}

// ======================================================================================================================
// 12. the robin's thank-you

/** the robin's chick: a fluffy speckled fledgling about 1.6 m tall, an apricot blush, the yellow gape at its beak */
function buildChick(K) {
  const { M } = K;
  const root = new THREE.Group();
  root.name = 'eggs:chick';
  const body = new THREE.Group();
  root.add(body);
  const fluff = (r, detail, seed) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const p = g.attributes.position;
    const v = new V3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = v.clone().normalize();
      const k = 1 + 0.07 * Math.sin(n.x * 13 + seed) * Math.sin(n.y * 11 - seed) * Math.sin(n.z * 9 + seed * 2);
      v.copy(n).multiplyScalar(r * k);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  };
  const speck = (x, y, z) => (Math.sin(x * 31 + y * 17) * Math.sin(z * 27 - y * 13) > 0.55 ? -0.16 : 0);
  // the body: a round ball of down, the blush on the breast
  const torso = paint(fluff(0.62, 2, 1).scale(1, 0.95, 1.05).translate(0, 0.78, 0), (x, y, z, nx, ny, nz, o) => {
    o.blend = clamp(smoothstep(0.1, 0.6, nz) * smoothstep(1.15, 0.6, y) * 1.3);
    o.light = speck(x, y, z) * (1 - o.blend * 0.6) + 0.06 * ny;
  });
  body.add(meshOf(torso, M.chick, 'eggs:chick:body'));
  // the head, a tuft of down on top
  const head = new THREE.Group();
  head.position.set(0, 1.42, 0.12);
  body.add(head);
  const hd = paint(mergeColored([
    fluff(0.47, 2, 3),
    ...[0, 1, 2].map((k) => new THREE.ConeGeometry(0.06, 0.24, 4).rotateZ((k - 1) * 0.5).translate((k - 1) * 0.07, 0.43, -0.04)),
  ]), (x, y, z, nx, ny, nz, o) => {
    o.blend = clamp(smoothstep(0.15, 0.6, nz) * smoothstep(0.05, -0.25, y));
    o.light = speck(x, y + 3, z) * 0.8 + 0.05 * ny;
  });
  head.add(meshOf(hd, M.chick, 'eggs:chick:head'));
  // eyes and their glints
  for (const s of [-1, 1]) {
    const e = meshOf(new THREE.SphereGeometry(0.105, 10, 8), M.pupil, 'eggs:chick:eye');
    e.position.set(s * 0.22, 0.07, 0.36);
    head.add(e);
    const gl = meshOf(new THREE.SphereGeometry(0.035, 6, 4), M.shine, 'eggs:chick:glint', false);
    gl.position.set(s * 0.22 - 0.03, 0.11, 0.45);
    head.add(gl);
  }
  // the beak: two halves (the lower one opens to peep), yellow gape flanges at the corners
  const beakU = new THREE.Group(), beakL = new THREE.Group();
  beakU.position.set(0, -0.04, 0.44);
  beakL.position.set(0, -0.08, 0.44);
  head.add(beakU, beakL);
  const bU = paint(new THREE.ConeGeometry(0.08, 0.2, 5).rotateX(Math.PI / 2).translate(0, 0.01, 0.09), (x, y, z, nx, ny, nz, o) => {
    o.blend = 1;
    o.light = 0.02;
  });
  beakU.add(meshOf(bU, M.gape, 'eggs:chick:beak'));
  const bL = paint(new THREE.ConeGeometry(0.065, 0.16, 5).rotateX(Math.PI / 2).scale(1, 0.6, 1).translate(0, 0, 0.07), (x, y, z, nx, ny, nz, o) => {
    o.blend = 0.8;
    o.light = 0.05;
  });
  beakL.add(meshOf(bL, M.gape, 'eggs:chick:beakL'));
  for (const s of [-1, 1]) {
    const f = paint(new THREE.SphereGeometry(0.05, 6, 4).scale(1, 0.7, 1), (x, y, z, nx, ny, nz, o) => {
      o.light = 0.1;
    });
    const m = meshOf(f, M.gape, 'eggs:chick:gape');
    m.position.set(s * 0.09, -0.06, 0.46);
    head.add(m);
  }
  // stubby wings (pivot at the shoulder), a little tail, two thin legs with toes
  const wings = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group();
    w.position.set(s * 0.52, 0.98, -0.05);
    body.add(w);
    const g = paint(new THREE.SphereGeometry(0.3, 10, 7).scale(0.38, 0.85, 1).translate(s * 0.04, -0.18, -0.04), (x, y, z, nx, ny, nz, o) => {
      o.light = speck(x * 2, y, z) - 0.06 + (y < -0.35 ? -0.08 : 0);
    });
    w.add(meshOf(g, M.chick, 'eggs:chick:wing'));
    wings.push({ g: w, s });
  }
  const tail = paint(new THREE.ConeGeometry(0.18, 0.4, 5).rotateX(-Math.PI / 2 - 0.5).translate(0, 0.62, -0.62), (x, y, z, nx, ny, nz, o) => {
    o.light = -0.08;
  });
  body.add(meshOf(tail, M.chick, 'eggs:chick:tail'));
  for (const s of [-1, 1]) {
    const leg = paint(mergeColored([
      new THREE.CylinderGeometry(0.035, 0.035, 0.36, 5).translate(s * 0.2, 0.18, 0.04),
      new THREE.BoxGeometry(0.06, 0.04, 0.26).translate(s * 0.2, 0.02, 0.12),
      new THREE.BoxGeometry(0.2, 0.04, 0.05).rotateY(s * 0.4).translate(s * 0.2, 0.02, 0.06),
    ].map((g) => paint(g, () => {}))), (x, y, z, nx, ny, nz, o) => {
      o.blend = 0.6;
      o.light = -0.12;
    });
    root.add(meshOf(leg, M.gape, 'eggs:chick:leg'));
  }
  return { root, body, head, beakL, wings };
}

export function robinThanks(K) {
  const { scene, world, L, fx, rig } = K;
  const robin = K.modules.npcs?.robin;
  if (!robin?.land) return null;
  const ST = L.STUMP;
  const chick = buildChick(K);
  chick.root.scale.setScalar(1.3);
  chick.root.visible = false;
  scene.add(chick.root);
  let storyEnd = false;
  K.on((type, d) => {
    if (type === 'story' && d && (d.step === 'after' || d.what === 'end' || d.what === 'after' || d.what === 'done')) storyEnd = true;
  });
  const storyDone = () => {
    const s = K.modules.story;
    try {
      if (typeof s?.done === 'function' && s.done()) return true;
    } catch (e) {
      // (a story without done(): rely on the event)
    }
    return storyEnd;
  };
  const st = { still: 0, day: -1, phase: 'idle', t: 0, spot: null, ch: null, flyovers: true, hops: [] };
  const onTop = (h) => {
    if (!h) return false;
    if (Math.hypot(h.pos.x - ST.x, h.pos.z - ST.z) > ST.r - 0.6) return false;
    if (h.pos.y < ST.top - 0.6 || h.pos.y > ST.top + 1.5) return false;
    if (h.kind === 'bee' && h.landed === false) return false;
    return true;
  };
  const _p = new V3();
  function begin(hero) {
    st.phase = 'land';
    st.t = 0;
    st.day = K.day;
    st.flyovers = robin.auto.flyovers;
    robin.auto.flyovers = false;
    // where she lands: a couple of metres from the friend, towards the middle of the top
    const hx = hero ? hero.pos.x : ST.x + 2, hz = hero ? hero.pos.z : ST.z + 2;
    let dx = ST.x - hx, dz = ST.z - hz;
    let d = Math.hypot(dx, dz);
    if (d < 1.5) {
      dx = -Math.SQRT1_2;
      dz = Math.SQRT1_2;
      d = 1;
    }
    const sx = hx + (dx / d) * 2.9, sz = hz + (dz / d) * 2.9;
    st.spot = { x: sx, z: sz, hx, hz };
    try {
      robin.land(sx, sz, { exact: true });
    } catch (e) {
      // (the phase moves on by time)
    }
    K.modules.sky?.beams?.(0.8, 4);
    K.moment('robin', 'coming', { x: sx, y: ST.top, z: sz });
  }
  function chickAt(x, y, z, yaw) {
    chick.root.position.set(x, y, z);
    chick.root.rotation.y = yaw;
  }
  function update(dt, t) {
    if (st.phase === 'idle') {
      const h = K.actor;
      const ok = storyDone() && K.isDawn() && !K.rainy() && st.day !== K.day && onTop(h) && K.speedOf(h) < 0.3 && robin.state === 'away';
      st.still = ok ? st.still + dt : 0;
      if (st.still > 3) begin(h);
      return;
    }
    st.t += dt;
    const sp = st.spot;
    const top = ST.top + 0.02;
    // the chick looks at the friend, turned half to the camera
    const faceHero = (x, z) => {
      const a = Math.atan2(sp.hx - x, sp.hz - z), c = rig.azimuth * DEG;
      let d = c - a;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      return a + d * 0.5;
    };
    // while they visit she stays on her spot (she may hop on it and turn, but not wander off the top)
    if ((st.phase === 'chick' || st.phase === 'visit') && robin.state === 'ground') {
      robin.pos.x = sp.x;
      robin.pos.z = sp.z;
    }
    if (st.phase === 'land') {
      if (robin.state === 'ground' || st.t > 12) {
        st.phase = 'chick';
        st.t = 0;
        if (robin.st) robin.st.h = Math.atan2(sp.hx - sp.x, sp.hz - sp.z);
        K.moment('robin', 'landed', { x: sp.x, y: top, z: sp.z });
      }
    } else if (st.phase === 'chick') {
      // down out of the light, flapping its little wings hard, wobbling
      const rx = Math.cos(rig.azimuth * DEG), rz = -Math.sin(rig.azimuth * DEG);
      const ax = sp.x + rx * 2.2, az = sp.z + rz * 2.2;
      st.ch = st.ch || { x: ax, z: az };
      const k = clamp(st.t / 3.4);
      const e = 1 - Math.pow(1 - k, 2);
      chick.root.visible = true;
      chickAt(st.ch.x + Math.sin(st.t * 3) * 0.6 * (1 - k), top + 14 * (1 - e), st.ch.z + Math.cos(st.t * 2.3) * 0.4 * (1 - k), faceHero(st.ch.x, st.ch.z));
      const flap = k < 1 ? Math.sin(t * 34) : 0;
      for (const w of chick.wings) w.g.rotation.z = w.s * (0.25 + 0.9 * (0.5 + 0.5 * flap)) * (1 - k * 0.3);
      chick.body.rotation.x = -0.25 * (1 - k);
      if (k >= 1) {
        st.phase = 'visit';
        st.t = 0;
        for (const w of chick.wings) w.g.rotation.z = 0;
        chick.body.rotation.x = 0;
        fx.burst(st.ch.x, top + 0.1, st.ch.z, 8, { speed: 0.6, up: 0.4, life: 1, size: 1, glow: 0, colors: ['#8a7058', '#b09070'] }, true);
        K.moment('robin', 'chick', { x: st.ch.x, y: top, z: st.ch.z });
        K.found('robin');
        // two hops towards the friend
        // to the friend's side (the screen's right of them at the default camera), about 1.5 m off
        const rx = Math.cos(rig.azimuth * DEG), rz = -Math.sin(rig.azimuth * DEG);
        const tx = sp.hx + rx * 1.5 + (st.ch.x - sp.hx) * 0.2, tz = sp.hz + rz * 1.5 + (st.ch.z - sp.hz) * 0.2;
        st.hops = [{ x0: st.ch.x, z0: st.ch.z, x1: lerp(st.ch.x, tx, 0.5), z1: lerp(st.ch.z, tz, 0.5), t0: 1.0 }, { x0: lerp(st.ch.x, tx, 0.5), z0: lerp(st.ch.z, tz, 0.5), x1: tx, z1: tz, t0: 1.7 }];
      }
    } else if (st.phase === 'visit') {
      const T = st.t;
      let x = st.ch.x, z = st.ch.z, y = top;
      for (const hp of st.hops) {
        const k = clamp((T - hp.t0) / 0.45);
        if (k > 0) {
          x = lerp(hp.x0, hp.x1, k);
          z = lerp(hp.z0, hp.z1, k);
          y = top + Math.sin(k * Math.PI) * 0.35;
        }
      }
      chickAt(x, y, z, faceHero(x, z));
      // peeps (the beak opens, the head tilts up), the robin sings, a snuggle
      const peeps = [3.0, 3.6, 4.3, 9.5, 10.1];
      let open = 0;
      for (const p of peeps) {
        const k = (T - p) / 0.35;
        if (k > 0 && k < 1) open = Math.sin(k * Math.PI);
        if (T - dt < p && T >= p) K.moment('robin', 'peep', { x, y: y + 1.4, z });
      }
      chick.beakL.rotation.x = open * 0.55;
      chick.head.rotation.x = -0.25 * open - 0.12;
      chick.head.rotation.z = 0.18 * Math.sin(T * 0.9) * smoothstep(5, 6, T);
      chick.body.rotation.z = -0.12 * smoothstep(11, 12.5, T) * (1 - smoothstep(16, 17, T));
      if (T - dt < 6 && T >= 6) {
        K.moment('robin', 'song', { x: sp.x, y: top + 3, z: sp.z });
        world.emit('robin', { what: 'song', x: sp.x, y: top + 3, z: sp.z, source: 'eggs' });
        robin.gesture?.('nod');
        fx.burst(sp.x, top + 3, sp.z, 10, { speed: 0.8, up: 1.0, life: 1.6, size: 1, glow: 0.9, colors: ['#fff0c8', '#ffd8a0'] });
      }
      if (T > 18) {
        st.phase = 'leave';
        st.t = 0;
        try {
          robin.leave?.();
        } catch (e) {
          // (she goes her own way)
        }
        st.ch = { x, z };
        K.moment('robin', 'leave', { x: sp.x, y: top, z: sp.z });
      }
    } else if (st.phase === 'leave') {
      const T = st.t - 0.8;
      if (T > 0) {
        const k = clamp(T / 4);
        const dx = -0.6, dz = -0.8;
        chickAt(st.ch.x + dx * k * 22, top + easeOut(k) * 26, st.ch.z + dz * k * 22, Math.atan2(dx, dz));
        const flap = Math.sin(t * 34);
        for (const w of chick.wings) w.g.rotation.z = w.s * (0.25 + 0.9 * (0.5 + 0.5 * flap));
        chick.body.rotation.x = -0.4;
        if (k >= 1) {
          chick.root.visible = false;
          chick.body.rotation.x = 0;
          for (const w of chick.wings) w.g.rotation.z = 0;
          st.phase = 'idle';
          st.still = 0;
          robin.auto.flyovers = st.flyovers;
          K.modules.sky?.beams?.(0, 6);
        }
      }
    }
  }
  return {
    id: 'robin',
    name: "the robin's thank-you",
    hint: 'Once the egg is safely home, sit on top of the old stump at dawn. Someone would like to say thank you.',
    where: "the Old Stump's top",
    how: "After the story's end, at dawn (05:00 to 07:36, not in rain), any friend stays still on the stump's top for 3 s (the bee landed): the robin glides down and lands beside you, her chick flutters down after her, hops over and peeps, she sings, and after a while they fly off together. Once a day. Found when the chick lands.",
    update,
    trigger() {
      const h = K.actor || K.hero('mouse');
      st.phase = 'idle';
      begin(onTop(h) ? h : null);
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 6.3);
      const tw = window.__tinywood;
      tw?.play?.('mouse');
      const x = ST.x + 2.6, z = ST.z + 2.2;
      tw?.place?.('mouse', x, z, -45);
      tw?.cam?.({ x: x - 1.4, z: z - 1.2, y: ST.top + 1, ppu: o.ppu ?? 17, az: 45 });
    },
    reset() {
      if (st.phase !== 'idle') {
        robin.auto.flyovers = st.flyovers;
        chick.root.visible = false;
      }
      st.phase = 'idle';
      st.day = -1;
    },
    anchor: { x: ST.x, y: ST.top, z: ST.z },
    chick,
  };
}
