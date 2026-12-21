import * as THREE from 'three';
import { V3, TAU, DEG, ease, easeOut, clamp, smoothstep, lerp, paint, meshOf, Glows, lin } from './eggs-kit.js';

// The puddle's two secrets, both the frog's: the marble moon (a glass marble with a swirl in it lies on the bed in the
// middle of the puddle, glowing faintly like a little planet; at night it shows as a second moon in the water, and
// when the frog dives down to it, it lights up and rises a little off the bed) and Old Toad's lullaby (sit with him on
// his pebble at night and he croaks a slow tune; his grandson croaks the last note back).

// ======================================================================================================================
// 4. the marble moon

export function marbleMoon(K) {
  const { scene, world, L, M, fx, rig, env } = K;
  const W = K.modules.water;
  const level = W?.level ?? L.PUDDLE.level;
  const MX = -11.2, MZ = 16.0;
  const depth = W?.depthAt ? W.depthAt(MX, MZ) : L.waterDepthAt(MX, MZ);
  if (!(depth > 0.6)) return null;
  const bedY = level - depth;
  const R = 0.46;
  // its own material (the glow comes and goes). (polish 1, S10) It read as a white bloom ball: now the glass is clear
  // teal with a lit rim, a cream and amber ribbon twists through it on its own glowing material (the soft inner glow),
  // and a specular highlight sits on its shoulder towards the light; the glow on the water is a small teal halo
  const mat = M.marble; // (its own: only the marble uses it)
  const swirlMat = M.marbleSwirl;
  const base = { day: mat.uniforms.uEmissiveDay.value, night: mat.uniforms.uEmissiveNight.value, glow: mat.uniforms.uGlow.value };
  const baseS = { day: swirlMat.uniforms.uEmissiveDay.value, night: swirlMat.uniforms.uEmissiveNight.value, glow: swirlMat.uniforms.uGlow.value };
  // the swirl's band on the sphere: two twisting ribbons, as in a cat's-eye marble
  const bandAt = (x, y, z, r) => {
    const lon = Math.atan2(z, x), lat = Math.asin(clamp(y / r, -1, 1));
    return Math.sin(lon * 2 + lat * 2.6 + Math.sin(lat * 3.2) * 0.9);
  };
  const geo = paint(new THREE.SphereGeometry(R, 28, 20), (x, y, z, nx, ny, nz, o) => {
    // the glass: a lit top, the swirl's shadow a tone darker round it
    const b = bandAt(x, y, z, R);
    o.blend = 0;
    o.light = 0.1 * ny - (b > 0.55 ? 0.1 : 0) + 0.04 * Math.sin(Math.atan2(z, x) * 5 + y * 9);
  });
  // the ribbon: the sphere's own triangles where the band runs, lifted a hair over the glass
  const ribbon = (() => {
    const g = new THREE.SphereGeometry(R * 1.012, 28, 20).toNonIndexed();
    const p = g.attributes.position;
    const keep = [];
    for (let i = 0; i < p.count; i += 3) {
      const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      if (bandAt(cx, cy, cz, R * 1.012) > 0.72) for (let k = 0; k < 3; k++) keep.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k));
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
    out.computeVertexNormals();
    return paint(out, (x, y, z, nx, ny, nz, o) => {
      // cream in the ribbon's middle, amber at its edges
      const b = bandAt(x, y, z, R * 1.012);
      o.blend = b > 0.86 ? 0 : 1;
      o.light = 0.08 * ny;
    });
  })();
  const root = new THREE.Group();
  root.name = 'eggs:marble';
  root.position.set(MX, bedY + R * 0.92, MZ);
  scene.add(root);
  const ball = meshOf(geo, mat, 'eggs:marble:glass', false);
  ball.rotation.z = 0.4;
  root.add(ball);
  ball.add(meshOf(ribbon, swirlMat, 'eggs:marble:swirl', false));
  // the highlights: a bright fleck on the shoulder towards the light (up and to the left in the default view) and a
  // little one low on the far side, fixed to the root so they stay put while the marble turns
  const fleck = (r, dir, name) => {
    const m = meshOf(new THREE.SphereGeometry(r, 8, 6).scale(1, 0.62, 0.4), M.shine, name, false);
    const at = dir.normalize().multiplyScalar(R * 0.97);
    m.position.copy(at);
    m.lookAt(at.clone().multiplyScalar(2));
    root.add(m);
    return m;
  };
  fleck(R * 0.16, new V3(0.07, 0.64, 0.76), 'eggs:marble:shine');
  fleck(R * 0.07, new V3(0.62, -0.36, 0.7), 'eggs:marble:shine2');
  // a tiny ring of motes round it, tilted (a planet's ring, only while it glows)
  const glows = new Glows(scene, 40, 'eggs:marble:glow');
  const cMoon = lin('#d8f0ee'), cMoon2 = lin('#9cd8dc'), cRing = lin('#f0d8a0'), cBub = lin('#e4f6f4'), cHalo = lin('#5fc4cc');
  const light = K.light({ pos: new V3(MX, level + 0.3, MZ), radius: 4.2, color: '#8ee0e6', intensity: 0 });
  const st = { glow: 0, t: -1, found: false, rise: 0, ripT: 0, bub: 0 };
  const surf = new V3();
  /** where the view ray to the marble meets the water's surface (the water opens its dither there) */
  const surfacePoint = () => {
    const toCam = K.toCam(surf);
    const d = level - root.position.y;
    return surf.set(MX + toCam.x * d * 1.732, level, MZ + toCam.z * d * 1.732);
  };
  function moment() {
    st.t = 0;
    K.moment('marble', 'glow', root.position);
    if (!st.found) {
      st.found = true;
      K.found('marble');
    }
  }
  function update(dt, t) {
    const night = K.isNight() || K.hour() > 19.4;
    // the frog under water near it: it wakes
    const frog = K.hero('frog');
    if (frog && st.t < 0 && frog.frog?.diving && Math.hypot(frog.pos.x - MX, frog.pos.z - MZ) < 2.8) moment();
    const on = st.t >= 0;
    if (on) {
      st.t += dt;
      if (st.t > 14) st.t = -1;
    }
    const k = on ? clamp(st.t / 1.2) * (1 - smoothstep(10, 14, st.t)) : 0;
    st.glow += ((on ? 1 : 0) - st.glow) * Math.min(1, dt * (on ? 2 : 0.4));
    // it lifts a little off the bed and turns (always turning slowly once found)
    st.rise += ((on ? 0.35 : 0) - st.rise) * Math.min(1, dt * 0.8);
    root.position.y = bedY + R * 0.92 + st.rise + (on ? Math.sin(st.t * 1.6) * 0.04 : 0);
    ball.rotation.y += dt * (on ? 0.9 : st.found ? 0.12 : 0.02);
    // (polish 1) the glass only lifts a little; the swirl inside carries the glow (it blew the whole ball out to white)
    const u = mat.uniforms;
    u.uEmissiveDay.value = base.day + st.glow * 0.3;
    u.uEmissiveNight.value = base.night + st.glow * 0.35;
    u.uGlow.value = base.glow + st.glow * 0.1;
    const us = swirlMat.uniforms;
    us.uEmissiveDay.value = baseS.day + st.glow * 0.32;
    us.uEmissiveNight.value = baseS.night + st.glow * 0.36;
    us.uGlow.value = baseS.glow + st.glow * 0.12;
    light.on = st.glow > 0.03 || (night && st.found);
    light.intensity = 1.1 * st.glow + (night && st.found ? 0.3 : 0);
    light.pos.set(MX, level + 0.25, MZ);
    // the water opens over it: a little at night (the second moon), wide while it glows
    const sp = surfacePoint();
    if (W?.diver) {
      if (st.glow > 0.05) W.diver('eggs:marble', { x: sp.x, z: sp.z, r: 1.2 + 0.4 * st.glow, depth: lerp(0.9, 0.35, st.glow) });
      else if (night) W.diver('eggs:marble', { x: sp.x, z: sp.z, r: 0.75, depth: 1 });
      else W.diver('eggs:marble', null);
    }
    // rings of light spreading on the surface while it glows
    if (on && W?.ripple) {
      st.ripT -= dt;
      if (st.ripT <= 0 && st.t < 9) {
        st.ripT = 0.9;
        W.ripple(sp.x, sp.z, 0.9);
      }
    }
    glows.begin();
    // the second moon: a soft round glow on the water at night, with a faint halo
    // (polish 1) a soft teal halo half the size it was (it hid the marble under a white blob), and a thin ring
    const moonK = night ? (st.found ? 0.7 : 0.45) : 0;
    const g = Math.max(moonK, st.glow);
    if (g > 0.02) {
      glows.add(sp.x, level + 0.03, sp.z, 2, 0.38 * g, cHalo, 3);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + t * 0.15;
        const rr = 0.72 + 0.05 * Math.sin(t * 1.3 + i);
        glows.add(sp.x + Math.cos(a) * rr, level + 0.03, sp.z + Math.sin(a) * rr * 0.9, 1, 0.4 * g, i % 3 ? cMoon2 : cMoon, 0);
      }
    }
    // while it glows: a planet's ring of motes round it, and bubbles rising
    if (k > 0.02) {
      const p = root.position;
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU + st.t * 0.6;
        const x = Math.cos(a) * R * 1.9, z = Math.sin(a) * R * 1.9;
        // tilt the ring towards the view so it reads as a ring
        glows.add(p.x + x, p.y + z * 0.38 + x * 0.12, p.z + z, 1, 1.1 * k, cRing, 0);
      }
      st.bub -= dt;
      if (st.bub <= 0) {
        st.bub = 0.12;
        fx.spark(p.x + K.rng.float(-0.3, 0.3), p.y + 0.3, p.z + K.rng.float(-0.3, 0.3), { vy: 0.7, vx: K.rng.float(-0.1, 0.1), life: Math.max(0.3, (level - p.y) / 0.7), size: 1, glow: 0.8, color: '#e4f6f4', shape: 3 });
      }
    }
    glows.end();
  }
  return {
    id: 'marble',
    name: 'the marble moon',
    hint: 'Some nights there are two moons: one in the sky, and one in the middle of the puddle. The frog could dive down and see.',
    where: `on the bed in the middle of the Puddle (${MX}, ${MZ}), about ${depth.toFixed(1)} m down`,
    how: 'As the frog, swim to the middle of the Puddle and dive (Space) within about 2.8 m of it: it lights up, lifts off the bed, a ring of motes turns round it, bubbles rise and rings of light spread on the water. At night it always shows as a soft second moon on the surface.',
    update,
    restore() {
      if (K.isFound('marble')) st.found = true;
    },
    trigger() {
      moment();
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 21.5);
      const tw = window.__tinywood;
      tw?.play?.('frog');
      tw?.place?.('frog', MX + 1.2, MZ + 1.0, 225);
      const fr = K.hero('frog');
      try {
        fr?.frog?.dive?.();
      } catch (e) {
        // (not in the water yet: the moment plays anyway)
      }
      tw?.cam?.({ x: MX + 0.5, z: MZ + 0.6, y: level, ppu: o.ppu ?? 26, az: 45 });
    },
    reset() {
      st.found = false;
      st.t = -1;
      st.glow = 0;
    },
    anchor: root.position,
  };
}

// ======================================================================================================================
// 9. Old Toad's lullaby

// a slow lullaby for a toad's voice (MIDI notes, beats): the sound module plays it from the 'start' moment, or note by
// note from the 'note' moments
const TUNE = [[55, 1], [52, 1], [55, 1], [52, 1], [53, 1], [50, 1], [52, 1.5], [48, 2.5]];
const BEAT = 1.35;

export function lullaby(K) {
  const { scene, world, L, fx } = K;
  const W = K.modules.water;
  const toad = K.modules.npcs?.toad;
  const rock = W?.toadRock || { x: L.SITES.toadRock.x, z: L.SITES.toadRock.z, r: L.SITES.toadRock.r, top: 0.95 };
  if (!toad) return null;
  const level = W?.level ?? L.PUDDLE.level;
  const glows = new Glows(scene, 200, 'eggs:lullaby');
  const cNote = lin('#e8f4b0'), cNote2 = lin('#c8ecd0'), cFly = lin('#f0f0a0');
  const notes = []; // motes that rise from his throat, one little cluster per note, higher for higher notes
  const flies = Array.from({ length: 7 }, (_, i) => ({ a: (i / 7) * TAU, r: 2.6 + (i % 3) * 0.5, h: 1.2 + (i % 4) * 0.45, ph: i * 1.7 }));
  const st = { sit: 0, play: -1, i: 0, cool: 0, gather: 0, ripT: 0, echoed: false, dance: null };
  const moon = K.light({ pos: new V3(rock.x, (rock.top ?? 0.95) + 2.2, rock.z), radius: 4.6, color: '#bfe6ff', intensity: 0 });
  const frogOnRock = () => {
    const f = K.hero('frog');
    if (!f) return null;
    const d = Math.hypot(f.pos.x - rock.x, f.pos.z - rock.z);
    if (d > (rock.r ?? 2.2) + 0.35) return null;
    if (f.pos.y < level + 0.35 || f.frog?.swimming || f.frog?.diving) return null;
    return f;
  };
  function start(f) {
    st.play = 0;
    st.i = 0;
    st.echoed = false;
    // the fireflies come over and circle the pebble while he sings
    try {
      st.dance = K.modules.life?.fireflies?.dance?.(rock.x, rock.z, (rock.r ?? 2.2) + 1.6, { seconds: 18 }) || null;
    } catch (e) {
      st.dance = null;
    }
    toad.lookAt?.(f ? { x: f.pos.x, y: f.pos.y + 0.6, z: f.pos.z } : null);
    K.moment('lullaby', 'start', toad.pos, { notes: TUNE.map(([m, b]) => [m, b]), beat: BEAT });
  }
  function noteAt(i) {
    const [m, b] = TUNE[i];
    toad.croak?.();
    const p = toad.pos;
    K.moment('lullaby', 'note', p, { i, midi: m, beats: b, seconds: b * BEAT });
    // a few soft motes for the note, set higher for a higher note
    const hy = (m - 46) * 0.12;
    const toCam = K.toCam();
    const rx = toCam.z, rz = -toCam.x; // screen right
    for (let k = 0; k < 9; k++) {
      // a short wavy line of motes, the note's height, drifting off to the side and up
      const u = k / 8;
      notes.push({ x: p.x + rx * (0.4 + u * 1.4) + toCam.x * 0.6, y: p.y + 1.5 + hy + Math.sin(u * Math.PI * 2 + i) * 0.18, z: p.z + rz * (0.4 + u * 1.4) + toCam.z * 0.6, vx: rx * 0.25, vz: rz * 0.25, t: -u * 0.35, life: 4.5 + K.rng.float(0, 1.2), ph: K.rng.float(0, TAU), c: (k + i) % 2 });
    }
    // and a soft ring on the water round his pebble
    if (W?.ripple) {
      const a = i * 1.9;
      W.ripple(rock.x + Math.cos(a) * ((rock.r ?? 2.2) + 0.9), rock.z + Math.sin(a) * ((rock.r ?? 2.2) + 0.9), 1.3);
    }
    if (i === 2) K.found('lullaby');
  }
  function update(dt, t) {
    if (st.cool > 0) st.cool -= dt;
    const f = frogOnRock();
    if (st.play < 0) {
      const ok = f && K.isNight() && !K.rainy() && toad.state === 'sit' && st.cool <= 0 && K.speedOf(f) < 0.25;
      st.sit = ok ? st.sit + dt : 0;
      if (st.sit > 2.5) start(f);
    } else {
      const prev = st.play;
      st.play += dt;
      // the notes on the beat (after a breath)
      let at = 1.2;
      for (let i = 0; i < TUNE.length; i++) {
        if (prev < at && st.play >= at) noteAt(i);
        at += TUNE[i][1] * BEAT;
      }
      // his grandson croaks the last note back, softly
      if (!st.echoed && st.play > at + 0.6) {
        st.echoed = true;
        const fr = K.hero('frog');
        try {
          fr?.frog?.croak?.();
        } catch (e) {
          // (no croak: fine)
        }
        K.moment('lullaby', 'echo', fr?.pos || toad.pos);
      }
      if (st.play > at + 3.5) {
        st.play = -1;
        try {
          st.dance?.stop?.();
        } catch (e) {
          // (over by itself)
        }
        st.dance = null;
        st.cool = 60;
        toad.lookAt?.(null);
        toad.gesture?.('nod');
        K.moment('lullaby', 'end', toad.pos);
      }
    }
    // the motes and a few fireflies that come to listen, swaying to the beat
    st.gather += ((st.play >= 0 ? 1 : 0) - st.gather) * Math.min(1, dt * (st.play >= 0 ? 0.6 : 0.3));
    moon.on = st.gather > 0.02;
    moon.intensity = 1.1 * st.gather;
    glows.begin();
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      n.t += dt;
      if (n.t > n.life) {
        notes.splice(i, 1);
        continue;
      }
      if (n.t < 0) continue;
      n.y += dt * 0.32;
      n.x += (n.vx || 0) * dt;
      n.z += (n.vz || 0) * dt;
      const sway = Math.sin(n.t * 1.4 + n.ph) * 0.12;
      const g = Math.sin((n.t / n.life) * Math.PI);
      glows.add(n.x + sway, n.y, n.z + sway * 0.5, n.t < 1.2 ? 2 : 1, 1.6 * g, n.c ? cNote : cNote2, n.t < 1.2 ? 3 : 0);
    }
    if (st.gather > 0.02) {
      const beat = st.play >= 0 ? Math.max(0, Math.sin((st.play / BEAT) * Math.PI)) : 0;
      for (const q of flies) {
        q.a += dt * 0.25;
        const x = rock.x + Math.cos(q.a) * q.r, z = rock.z + Math.sin(q.a) * q.r;
        const y = level + q.h + Math.sin(t * 0.8 + q.ph) * 0.25 + beat * 0.15;
        const b = st.gather * (0.55 + 0.45 * Math.sin(t * 2.2 + q.ph));
        if (b > 0.05) glows.add(x, y, z, b > 0.6 ? 2 : 1, 1.3 * b, cFly, 0);
      }
    }
    glows.end();
  }
  return {
    id: 'lullaby',
    name: "Old Toad's lullaby",
    hint: 'Old Toad knows a song for sleepy grandsons. Sit with him on his pebble as the frog, late at night.',
    where: "Old Toad's pebble in the Puddle",
    how: "As the frog, at night (20:00 to 04:54, not in rain), climb onto Old Toad's pebble and sit still for 2.5 s: he turns to you and croaks a slow eight-note lullaby (motes rise from his throat, rings spread on the water, fireflies gather), and the frog croaks the last note back. Found on the third note. Again after a minute.",
    update,
    trigger() {
      const f = K.hero('frog');
      st.cool = 0;
      start(f);
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 22);
      const tw = window.__tinywood;
      // (polish 2) on the pebble's west shoulder, clear of the clock's stem, facing Old Toad on his north-east seat
      const sx = rock.x - 0.9, sz = rock.z + 0.5;
      tw?.play?.('frog');
      tw?.place?.('frog', sx, sz, 125);
      tw?.cam?.({ x: rock.x + 0.2, z: rock.z + 0.4, y: 1.2, ppu: o.ppu ?? 26, az: 45 });
    },
    reset() {
      st.play = -1;
      st.cool = 0;
    },
    anchor: rock,
  };
}
