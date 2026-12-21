import * as THREE from 'three';
import { Geo, tube, smoothPath } from '../homestead/flora-geo.js';
import { surf, daisy, buttercup } from './flora-plants.js';
import { makeVaryingMaterial } from '../../engine/material.js';
import { Rng } from '../../engine/noise.js';
import { V3, TAU, DEG, ease, easeOut, back, clamp, smoothstep, lerp, paint, meshOf, mergeColored, Glows, lin, freeSpot, setShadow } from './eggs-kit.js';

// The meadow's and the clearing's secrets: the four-leaf clover (one among all the meadow's clover; E on it and a
// faint rainbow arcs over the wood), the fairy dance (stand in the fairy ring at midnight and the fireflies dance a
// circle round you), the waggle dance (as the bee, land on the hamlet's green and buzz three times: a ring of
// wildflowers springs up and opens all round the green) and the little oak (take an acorn from the market as the
// mouse and plant it in the dug soil by the fairy ring: an oak seedling pops up, and stays).

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ======================================================================================================================
// 5. the four-leaf clover

/** one clover leaflet (flora-plants.js's, copied): an obovate fan with a notch and a pale chevron (blend 1) */
function leaflet(g, c, b, L, { droop = 0.16, cup = 0.08, lift = 0.05, light = 0 } = {}) {
  const NR = 5, psiMax = 0.64;
  const dx = Math.cos(b), dz = Math.sin(b), sx = -dz, sz = dx;
  const rows = (q) => {
    const sc = 0.4 + 0.27 * Math.abs(q);
    return [0, 0.18, sc - 0.11, sc - 0.05, sc + 0.05, sc + 0.11, 0.86, 1];
  };
  surf(g, 7, NR - 1, (i, j) => {
    const q = (j / (NR - 1)) * 2 - 1;
    const psi = q * psiMax;
    const rr = L * Math.pow(Math.max(0, Math.cos((q * Math.PI) / 2)), 0.3) * (1 - 0.12 * Math.exp(-((q / 0.22) ** 2)));
    const s = rows(q)[i];
    const r = rr * s;
    const along = Math.cos(psi) * r, across = Math.sin(psi) * r;
    const y = c.y + lift * s * L - droop * L * s * s + cup * L * s * Math.abs(q);
    return [c.x + dx * along + sx * across, y, c.z + dz * along + sz * across];
  }, { light: (i, j) => light + (i >= 6 ? 0.05 : 0) + (j === 2 ? -0.07 : 0) - (i <= 1 ? 0.06 : 0), blend: (i) => (i === 3 || i === 4 ? 1 : 0), bend: 0.25 });
}

function stemTo(g, x, z, top, r0, r1, sides = 4, light = -0.06) {
  const mid = V(x + (top.x - x) * 0.25, top.y * 0.5, z + (top.z - z) * 0.25);
  const pts = smoothPath([V(x, -0.12, z), mid, V(x + (top.x - x) * 0.75, top.y * 0.86, z + (top.z - z) * 0.75), top], 2);
  tube(g, pts, pts.map((_, i) => r0 + (r1 - r0) * (i / (pts.length - 1))), { sides, cap: false, light: (t) => light - 0.06 * (1 - t) + 0.04 * t });
}

/** the lucky one: four leaflets on one stem, a second ordinary umbrella beside it so it hides among the rest */
function fourLeafGeo() {
  const g = new Geo();
  const top = V(0.18, 2.05, 0.1);
  stemTo(g, 0, 0, top, 0.075, 0.055, 4, -0.1);
  for (let k = 0; k < 4; k++) leaflet(g, top, 0.4 + (k * TAU) / 4, 0.98, { droop: 0.15, cup: 0.08, lift: 0.08, light: 0.04 });
  const top2 = V(-0.62, 1.55, -0.38);
  stemTo(g, -0.45, -0.3, top2, 0.07, 0.05, 4, -0.1);
  for (let k = 0; k < 3; k++) leaflet(g, top2, 1.3 + (k * TAU) / 3, 0.86, { droop: 0.18, cup: 0.06, lift: 0.06, light: -0.02 });
  return { geo: g.build(), top, tips: [0, 1, 2, 3].map((k) => V(top.x + Math.cos(0.4 + (k * TAU) / 4) * 0.85, top.y + 0.04, top.z + Math.sin(0.4 + (k * TAU) / 4) * 0.85)) };
}

export function fourLeaf(K) {
  const { scene, world, L, fx } = K;
  const F = K.modules.flora || null; // (its plan and materials)
  const clover = F?.plan?.clover || [];
  const tufts = K.modules.flora?.tufts || [];
  // a spot in the meadow among the clover: on moss, a step off a trail (reachable), clear of the other plants, with no
  // tall grass between it and the default camera
  const S = L.SITES.meadow;
  let best = null, bs = -Infinity;
  for (let i = 0; i < 400; i++) {
    const a = i * 2.39996, r = Math.sqrt(i / 400) * 11;
    const x = S.x - 4 + Math.cos(a) * r, z = S.z + 1 + Math.sin(a) * r;
    if (!world.walkable(x, z) || L.surfaceAt(x, z) !== 'moss') continue;
    const p = L.pathAt(x, z);
    if (!p || p.d < p.w + 0.8 || p.d > p.w + 3.2) continue;
    let near = 0, tooClose = false;
    for (const c of clover) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < 1.7) tooClose = true;
      if (d < 5) near++;
    }
    if (tooClose || near < 2) continue;
    let block = false;
    for (const c of world.colliders) {
      if (c.r === undefined || c.kind === 'hero') continue;
      if (Math.hypot(c.x - x, c.z - z) < c.r + 0.9) block = true;
    }
    for (const t of tufts) {
      const dx = t.x - x, dz = t.z - z;
      const along = (dx + dz) * Math.SQRT1_2, across = Math.abs(dx - dz) * Math.SQRT1_2;
      if (along > 0 && along < 10 && across < 1.6) block = true;
    }
    if (block) continue;
    const sc = near - Math.hypot(x - S.x, z - S.z) * 0.15;
    if (sc > bs) {
      bs = sc;
      best = { x, z };
    }
  }
  if (!best) best = freeSpot(K, S.x, S.z, { room: 1, reach: 8, trails: false });
  const gy = world.heightAt(best.x, best.z);
  const model = fourLeafGeo();
  const mat = F?.M?.clover || makeVaryingMaterial({ ramp: 'tflora.clover', ramp2: 'tflora.cloverMark', doubleSide: true, wrap: 0.4, sunK: 0.55, skyK: 0.32, grain: 0.28, mottle: 0.1, outline: 0.55, shadowRecv: 0.85, snow: 0.8, wind: 0.3, windHeight: 2.3 });
  const mesh = meshOf(model.geo, mat, 'eggs:clover', true);
  mesh.position.set(best.x, gy - 0.04, best.z);
  mesh.rotation.y = 0.3;
  scene.add(mesh);
  mesh.updateMatrixWorld(true);
  const tips = model.tips.map((t) => t.clone().applyMatrix4(mesh.matrixWorld));
  const top = model.top.clone().applyMatrix4(mesh.matrixWorld);
  world.addCollider({ x: best.x, z: best.z, r: 0.22, kind: 'egg' });
  world.addPerch?.({ id: 'eggs:clover', pos: top.clone().add(new V3(0, 0.06, 0)), r: 0.8, kind: 'clover', source: 'eggs' });
  const st = { glint: 3, bow: -1 };
  function lucky(hero) {
    hero?.gesture?.('reach');
    for (const p of tips) fx.burst(p.x, p.y + 0.1, p.z, 7, { speed: 1.1, up: 0.9, life: 1.4, size: 1, glow: 1.2, colors: ['#e8f4a0', '#fff2b0', '#b8e890'] });
    fx.burst(top.x, top.y + 0.3, top.z, 12, { speed: 0.6, up: 1.6, life: 2.0, size: 2, glow: 1.3, colors: ['#fff6c8', '#f4e08c'] });
    const sky = K.modules.sky;
    sky?.rainbow?.(1, 3);
    st.bow = 0;
    K.moment('clover', 'luck', top);
    K.found('clover');
  }
  const it = K.interact({
    id: 'eggs:clover',
    pos: new V3(best.x, gy + 0.6, best.z),
    r: 1.1,
    label: 'Count its leaves',
    gesture: 'reach',
    onUse: (h) => lucky(h),
  });
  function update(dt) {
    // now and then a leaf catches the light: a tiny gold glint, by day (look twice)
    st.glint -= dt;
    if (st.glint <= 0) {
      st.glint = 4 + K.rng.float(0, 5);
      if (!K.isNight() && mesh.visible) {
        const p = tips[K.rng.int(0, 3)];
        fx.spark(p.x, p.y + 0.08, p.z, { size: 2, glow: 1.0, life: 0.6, color: '#fff4b0' });
      }
    }
    if (st.bow >= 0) {
      st.bow += dt;
      if (st.bow > 45) {
        st.bow = -1;
        K.modules.sky?.rainbow?.(0, 6);
      }
    }
    // hidden in winter with the rest of the clover
    mesh.visible = !(K.winter() && (K.env.snowCover ?? 0) > 0.5);
  }
  return {
    id: 'clover',
    name: 'the four-leaf clover',
    hint: 'Among all the clover in the meadow, one has a leaf more than it should. Look for a tiny glint and count.',
    where: `in the Clover Meadow (${best.x.toFixed(1)}, ${best.z.toFixed(1)}), a few steps off the trail`,
    how: 'Any friend presses E by it (Count its leaves): sparkles fly off its four leaves and a faint rainbow arcs over the wood for about 45 s. Found on the first look; it can be done again.',
    update,
    trigger() {
      lucky(null);
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 15);
      K.env.setWeather?.('clear');
      const tw = window.__tinywood;
      tw?.play?.('bee');
      tw?.place?.('bee', best.x + 1.8, best.z + 1.6, 225);
      tw?.cam?.({ x: best.x - 2, z: best.z - 4, ppu: o.ppu ?? 13, az: 45 });
    },
    reset() {
      if (st.bow >= 0) K.modules.sky?.rainbow?.(0, 1);
      st.bow = -1;
    },
    anchor: top,
    interactable: it,
  };
}

// ======================================================================================================================
// 6. the fairy dance

export function fairyDance(K) {
  const { scene, world, L, fx, rig } = K;
  const ring = K.modules.flora?.fairyRing || { x: L.SITES.fairyRing.x, y: L.height(L.SITES.fairyRing.x, L.SITES.fairyRing.z), z: L.SITES.fairyRing.z, r: L.SITES.fairyRing.r };
  const life = () => K.modules.life || null;
  const F = K.modules.flora || null; // (its plan and materials)
  // the ring's caps (flora's plan), for the wave of light that runs round them
  let caps = (F?.plan?.fairy || []).map((f) => ({ x: f.x, z: f.z, y: world.heightAt(f.x, f.z) + 0.55 * (f.s || 1), a: Math.atan2(f.z - ring.z, f.x - ring.x) }));
  if (caps.length < 8) caps = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * TAU;
    const x = ring.x + Math.cos(a) * ring.r, z = ring.z + Math.sin(a) * ring.r;
    return { x, z, y: world.heightAt(x, z) + 0.5, a };
  });
  const glows = new Glows(scene, caps.length * 2 + 60, 'eggs:fairy');
  const cCap = lin('#a8ffe0'), cHi = lin('#f0fff8'), cMote = lin('#d8ffc0'), cMote2 = lin('#a0f0ff');
  const light = K.light({ pos: new V3(ring.x, ring.y + 1.2, ring.z), radius: 5.5, color: '#86ffd2', intensity: 0 });
  const motes = Array.from({ length: 28 }, (_, i) => ({ a: (i / 28) * TAU * 3, r: 0.4 + (i % 7) * 0.32, s: 0.4 + (i % 5) * 0.12, h: (i * 0.37) % 4, ph: i * 1.3 }));
  const st = { inT: 0, on: false, t: 0, level: 0, dance: null, hint: 0, found: false };
  function begin() {
    st.on = true;
    st.t = 0;
    // a tight circle round the friend in the middle (inside the glowing caps, so the two rings read apart)
    const a = K.actor;
    const cx = a && Math.hypot(a.pos.x - ring.x, a.pos.z - ring.z) < ring.r ? a.pos.x : ring.x;
    const cz = a && Math.hypot(a.pos.x - ring.x, a.pos.z - ring.z) < ring.r ? a.pos.z : ring.z;
    try {
      st.dance = life()?.fireflies?.dance?.(cx, cz, 2.2, { seconds: 40 }) || null;
    } catch (e) {
      st.dance = null;
    }
    K.moment('fairy', 'dance', ring);
  }
  function end() {
    st.on = false;
    try {
      st.dance?.stop?.();
    } catch (e) {
      // (already over)
    }
    st.dance = null;
    K.moment('fairy', 'end', ring);
  }
  function update(dt, t) {
    const a = K.actor;
    const inside = !!a && Math.hypot(a.pos.x - ring.x, a.pos.z - ring.z) < ring.r * 0.78 && a.pos.y < ring.y + 3;
    st.inT = inside ? st.inT + dt : 0;
    if (!st.on && inside && st.inT > 1.5 && K.isMidnight() && !K.rainy()) begin();
    if (st.on) {
      st.t += dt;
      if (!st.found && st.t > 2) {
        st.found = true;
        K.found('fairy');
        fx.burst(ring.x, ring.y + 0.6, ring.z, 22, { speed: 1.8, up: 1.2, life: 1.6, size: 1, glow: 1.4, colors: ['#a8ffe0', '#f0fff8', '#d8ffc0'], flat: true });
      }
      // it lasts while someone stays in the ring (and a little after), at most about 40 s
      if ((!inside && st.inT === 0 && st.t > 6 && !st.forced) || st.t > 40) end();
    }
    // by day: a faint green twinkle or two when someone steps in (come back at midnight)
    if (!st.on && inside && !K.isNight()) {
      st.hint -= dt;
      if (st.hint <= 0) {
        st.hint = 0.7 + K.rng.float(0, 1);
        const c = caps[K.rng.int(0, caps.length - 1)];
        fx.spark(c.x, c.y, c.z, { size: 1, glow: 0.8, life: 0.7, vy: 0.3, color: '#c0ffd8' });
      }
    }
    st.level += ((st.on ? 1 : 0) - st.level) * Math.min(1, dt * (st.on ? 1.2 : 0.4));
    light.on = st.level > 0.02;
    light.intensity = 1.0 * st.level * (0.85 + 0.15 * Math.sin(t * 2.1));
    glows.begin();
    if (st.level > 0.01) {
      // a wave of light running round the caps, twice round a breath
      const wave = st.t * 1.4;
      for (const c of caps) {
        const k = 0.5 + 0.5 * Math.cos(c.a * 2 - wave * 2);
        const g = st.level * (0.25 + 0.75 * Math.pow(k, 3));
        if (g > 0.08) glows.add(c.x, c.y, c.z, g > 0.7 ? 2 : 1, 1.5 * g, g > 0.75 ? cHi : cCap, 0);
      }
      // motes spiralling up out of the middle
      for (const m of motes) {
        m.a += dt * m.s;
        m.h += dt * 0.45;
        if (m.h > 5) m.h -= 5;
        const x = ring.x + Math.cos(m.a) * m.r * (1 + m.h * 0.12), z = ring.z + Math.sin(m.a) * m.r * (1 + m.h * 0.12);
        const g = st.level * Math.sin((m.h / 5) * Math.PI) * (0.6 + 0.4 * Math.sin(t * 3 + m.ph));
        if (g > 0.05) glows.add(x, ring.y + 0.3 + m.h, z, 1, 1.2 * g, m.ph % 2 > 1 ? cMote : cMote2, 0);
      }
    }
    glows.end();
  }
  return {
    id: 'fairy',
    name: 'the fairy dance',
    hint: 'Stand in the middle of the fairy ring at midnight.',
    where: 'the Fairy Ring, between the hamlet and the old stump',
    how: 'Around midnight (22:30 to 01:30, not in rain) any friend stands inside the ring for 1.5 s: the caps light in a wave that runs round the ring, motes spiral up and the fireflies dance a circle round you (life.fireflies.dance). Found 2 s in; it lasts while you stay, up to 40 s.',
    update,
    trigger() {
      st.forced = true;
      begin();
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 23.6);
      const tw = window.__tinywood;
      tw?.play?.('mouse');
      tw?.place?.('mouse', ring.x + 0.3, ring.z + 0.4, 45);
      tw?.cam?.({ x: ring.x, z: ring.z, y: ring.y + 1.2, ppu: o.ppu ?? 20, az: 45 });
    },
    reset() {
      if (st.on) end();
      st.found = false;
      st.forced = false;
    },
    anchor: ring,
  };
}

// ======================================================================================================================
// 8. the waggle dance

export function waggleDance(K) {
  const { scene, world, L, fx } = K;
  const G = L.SITES.green;
  const F = K.modules.flora || null; // (its plan and materials)
  // the flowers' spots: round the green's edge, off the trails, the houses, the benches and the thimble
  const spots = [];
  const rng = new Rng(8821);
  for (let i = 0; i < 90 && spots.length < 18; i++) {
    const a = (i / 90) * TAU * 1.0 + rng.float(-0.05, 0.05);
    for (const r of [4.6, 5.4, 6.2]) {
      const x = G.x + Math.cos(a) * (r + rng.float(-0.25, 0.25)), z = G.z + Math.sin(a) * (r + rng.float(-0.25, 0.25));
      if (!world.walkable(x, z)) continue;
      const p = L.pathAt(x, z);
      if (p && p.d < p.w + 0.35) continue;
      if (L.houseAt(x, z, 0.9)) continue;
      let bad = false;
      for (const c of world.colliders) {
        if (c.kind === 'hero') continue;
        const d = c.r !== undefined ? Math.hypot(c.x - x, c.z - z) - c.r : Math.hypot(c.x - x, c.z - z) - Math.max(c.hw, c.hd);
        if (d < 0.45) {
          bad = true;
          break;
        }
      }
      if (bad) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 1.15)) continue;
      spots.push({ x, z, a: Math.atan2(z - G.z, x - G.x), kind: spots.length % 3 === 1 ? 1 : 0, s: rng.float(0.78, 1.05), ry: 45 * DEG + rng.float(-0.5, 0.5) });
      break;
    }
  }
  if (spots.length < 6) return null;
  // two models (a daisy and a buttercup, flora's own, a little smaller), instanced; flora's materials when present
  const models = [
    { geo: daisy(7101, { H: 1.7, R: 0.52, tilt: 0.5 }), mat: F?.M?.daisy },
    { geo: buttercup(7103, { H: 1.6, R: 0.42, tilt: 0.45 }), mat: F?.M?.buttercup },
  ];
  const meshes = models.map((m, k) => {
    const mat = m.mat || makeVaryingMaterial({ splat: k ? ['teggs.stem', 'teggs.petalButter', 'teggs.petalButter', 'teggs.stem'] : ['teggs.stem', 'teggs.petalCream', 'teggs.petalRose', 'teggs.petalButter'], doubleSide: true, wrap: 0.4, sunK: 0.58, skyK: 0.3, grain: 0.25, outline: 0.55, snow: 0.3, wind: 0.3, windHeight: 2.3 });
    const list = spots.filter((s) => s.kind === k);
    const mesh = new THREE.InstancedMesh(m.geo.geo.build(), mat, Math.max(1, list.length));
    mesh.name = `eggs:waggle:${k ? 'buttercup' : 'daisy'}`;
    mesh.frustumCulled = false;
    mesh.count = list.length;
    scene.add(mesh);
    return { mesh, list, head: m.geo.head };
  });
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V3(), _p = new V3(), _y = new V3(0, 1, 0);
  const st = { t: -1, shown: 0, buzz: [], landed: false };
  /** k: 0 hidden .. 1 bloomed, per flower by its delay round the ring */
  function pose(t) {
    for (const md of meshes) {
      md.list.forEach((s, i) => {
        // a wave round the green from the bee's side
        const d = ((s.a - st.a0 + TAU * 2) % TAU) / TAU;
        const k = t === Infinity ? 1 : back(clamp((t - d * 1.6) / 0.75));
        const sc = Math.max(0.0001, k * s.s);
        _p.set(s.x, world.heightAt(s.x, s.z) - 0.05, s.z);
        _q.setFromAxisAngle(_y, s.ry);
        _s.set(sc, sc * (0.7 + 0.3 * clamp(k)), sc);
        _m.compose(_p, _q, _s);
        md.mesh.setMatrixAt(i, _m);
        if (t !== Infinity && !s.popped && k > 0.9) {
          s.popped = true;
          const hx = s.x + Math.sin(s.ry) * md.head.z * s.s, hz = s.z + Math.cos(s.ry) * md.head.z * s.s;
          const hy = _p.y + md.head.y * s.s;
          fx.burst(hx, hy, hz, 6, { speed: 0.9, up: 0.8, life: 1.2, size: 1, glow: 0.5, colors: md === meshes[0] ? ['#f4f0e0', '#f0c8d0', '#ffe890'] : ['#f8e060', '#fff0a0'] }, true);
        }
      });
      md.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  st.a0 = 0;
  pose(0);
  for (const md of meshes) for (const s of md.list) s.popped = false;
  let bloomed = false; // (hidden until they come up: no draw call before)
  function bloom(x, z) {
    st.a0 = Math.atan2((z ?? G.z) - G.z, (x ?? G.x) - G.x);
    st.t = 0;
    for (const md of meshes) for (const s of md.list) s.popped = false;
    K.modules.flora?.bloomAt?.(G.x, G.z, 10);
    K.moment('waggle', 'bloom', { x: G.x, y: world.heightAt(G.x, G.z), z: G.z }, { n: spots.length });
    fx.burst(x ?? G.x, world.heightAt(G.x, G.z) + 1.5, z ?? G.z, 20, { speed: 1.6, up: 1.2, life: 1.6, size: 1, glow: 0.6, colors: ['#ffe070', '#f8c840', '#fff2b0'] }, true);
    bloomed = true;
    K.keep('green', 1);
    K.found('waggle');
  }
  // the bee, landed on the green, buzzing: three buzzes within a few seconds is the dance
  K.on((type, d) => {
    if (type !== 'buzz' || d?.kind !== 'bee' || !d.landed) return;
    if (Math.hypot(d.x - G.x, d.z - G.z) > G.r + 3.2) return;
    const now = K.time;
    st.buzz = st.buzz.filter((b) => now - b < 10);
    st.buzz.push(now);
    K.moment('waggle', 'buzz', d, { n: st.buzz.length });
    if (st.buzz.length >= 3 && st.t < 0) {
      st.buzz.length = 0;
      bloom(d.x, d.z);
    }
  });
  function update(dt) {
    if (st.t >= 0) {
      st.t += dt;
      pose(st.t);
      if (st.t > 4) {
        st.t = -1;
        pose(Infinity);
      }
    }
    for (const md of meshes) md.mesh.visible = bloomed && !(K.winter() && (K.env.snowCover ?? 0) > 0.5);
  }
  return {
    id: 'waggle',
    name: 'the waggle dance',
    hint: "Bees tell each other where the flowers are with a dance. As the bee, land on the hamlet's green and buzz three times.",
    where: "the hamlet's green, round the thimble",
    how: `As the bee, land on the green (E, on the ground or a perch within about ${(G.r + 3.2).toFixed(1)} m of its middle) and buzz (Q) three times within 10 s: ${spots.length} daisies and buttercups spring up all round the green in a wave and open, with petals and pollen flying (they stay). Found on the bloom.`,
    update,
    restore() {
      if (K.keep('green')) {
        bloomed = true;
        pose(Infinity);
      }
    },
    trigger() {
      const b = K.hero('bee');
      bloom(b?.pos?.x, b?.pos?.z);
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 10);
      const tw = window.__tinywood;
      tw?.play?.('bee');
      const bee = K.hero('bee');
      const x = G.x + 1.6, z = G.z + 1.4;
      try {
        bee?.standOn?.(x, world.heightAt(x, z), z, 225 * DEG);
      } catch (e) {
        tw?.place?.('bee', x, z, 225);
      }
      tw?.cam?.({ x: G.x + 0.5, z: G.z + 0.8, ppu: o.ppu ?? 15, az: 45 });
    },
    reset() {
      st.t = -1;
      st.a0 = 0;
      bloomed = false;
      pose(0);
    },
    anchor: G,
  };
}

// ======================================================================================================================
// 10. the little oak

/** a lobed oak leaf from its stalk at c along direction d (unit, xz) with a lift: a grid surface, light veins */
function oakLeaf(g, c, d, L, W, lift = 0.25, light = 0, young = 0) {
  const dx = d.x, dz = d.z, sx = -dz, sz = dx;
  const nu = 12;
  surf(g, nu, 2, (i, j) => {
    const u = i / nu;
    const env = Math.sin(Math.PI * Math.min(1, u * 1.05)) * (0.55 + 0.45 * u);
    const lobe = 1 + 0.32 * Math.cos(u * Math.PI * 8);
    const hw = W * env * lobe * (j === 1 ? 0 : 1) * (j === 0 ? -1 : 1);
    const along = u * L;
    const y = c.y + lift * u * L - 0.18 * L * u * u + (j === 1 ? 0.03 : 0) - Math.abs(hw) * 0.12;
    return [c.x + dx * along + sx * hw, y, c.z + dz * along + sz * hw];
  }, { light: (i, j) => light + (j === 1 ? -0.08 : 0.03) + 0.04 * (i / nu), blend: (i, j) => young * (0.55 + 0.25 * (i / nu)) + (j === 1 && i > 0 ? 0.3 : 0), bend: 0.2 });
}

function sproutGeo() {
  const g = new Geo();
  // the stem: a soft S up to about 1.9 m, a side shoot at about 1.1 m
  const pts = smoothPath([V(0, -0.05, 0), V(0.07, 0.65, 0.02), V(-0.06, 1.25, -0.03), V(0.04, 1.9, 0.02)], 3);
  tube(g, pts, pts.map((_, i) => 0.085 - 0.045 * (i / (pts.length - 1))), { sides: 6, cap: true, light: -0.04, blend: 1 });
  const side = smoothPath([V(-0.05, 1.1, -0.02), V(0.3, 1.3, 0.12), V(0.62, 1.42, 0.24)], 2);
  tube(g, side, side.map((_, i) => 0.045 - 0.02 * (i / (side.length - 1))), { sides: 5, cap: true, light: -0.04, blend: 1 });
  // leaves: a pair low down (the first leaves), three at the top and two on the side shoot, fresh lime
  const leaf = (c, a, L, W, lift, light, young = 0) => oakLeaf(g, c, V(Math.cos(a), 0, Math.sin(a)), L, W, lift, light, young);
  leaf(V(0.06, 0.6, 0.02), 0.6, 0.75, 0.3, 0.3, -0.03);
  leaf(V(0.06, 0.66, 0.02), 3.5, 0.7, 0.28, 0.35, -0.05);
  leaf(V(0.04, 1.9, 0.02), 0.25, 1.25, 0.5, 0.5, 0.06, 0.7);
  leaf(V(0.04, 1.92, 0.02), 2.35, 1.15, 0.46, 0.55, 0.04, 0.6);
  leaf(V(0.04, 1.88, 0.02), 4.3, 1.2, 0.48, 0.45, 0.02, 0.65);
  leaf(V(0.62, 1.42, 0.24), 0.9, 0.95, 0.38, 0.4, 0.05);
  leaf(V(0.6, 1.41, 0.22), 5.6, 0.85, 0.34, 0.45, 0.01);
  return g.build();
}

function acornGeo(s = 1) {
  const parts = [];
  // the nut (an egg, point down... the point up, as it lies in the paw), the cup with its scaly rows, a little stalk
  parts.push(paint(new THREE.SphereGeometry(0.17 * s, 12, 9).scale(1, 1.32, 1).translate(0, -0.02 * s, 0), (x, y, z, nx, ny, nz, o) => {
    o.light = 0.1 * ny + 0.04 * Math.sin(y * 60);
    o.blend = 0;
  }));
  parts.push(paint(new THREE.SphereGeometry(0.19 * s, 12, 6, 0, TAU, 0, Math.PI * 0.5).scale(1, 0.75, 1).translate(0, 0.12 * s, 0), (x, y, z, nx, ny, nz, o) => {
    o.light = (Math.sin(Math.atan2(z, x) * 9 + y * 80) > 0.2 ? 0.06 : -0.08) + 0.05 * ny;
    o.blend = 1;
  }));
  parts.push(paint(new THREE.CylinderGeometry(0.02 * s, 0.025 * s, 0.08 * s, 5).translate(0, 0.27 * s, 0), (x, y, z, nx, ny, nz, o) => {
    o.blend = 1;
    o.light = -0.1;
  }));
  return mergeColored(parts);
}

export function littleOak(K) {
  const { scene, world, L, M, fx } = K;
  const props = K.modules.props;
  const heap = props?.anchors?.acornHeap || { x: 24.86, y: L.height(24.86, 9.32), z: 9.32 };
  const ring = K.modules.flora?.fairyRing || { x: L.SITES.fairyRing.x, z: L.SITES.fairyRing.z, r: L.SITES.fairyRing.r };
  // the dug soil: just outside the ring on the camera's side, off the trails
  const spot = freeSpot(K, ring.x + 3.2, ring.z + 3.0, { room: 0.7, reach: 4, trails: false, test: (x, z) => Math.hypot(x - ring.x, z - ring.z) > ring.r + 0.6 && L.surfaceAt(x, z) === 'moss' });
  const gy = world.heightAt(spot.x, spot.z);
  // the dug patch: a ring of crumbs round a dark hole
  const dug = new THREE.Group();
  dug.position.set(spot.x, gy, spot.z);
  scene.add(dug);
  {
    const geos = [];
    const rng = new Rng(5521);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU + rng.float(-0.15, 0.15), r = 0.42 + rng.float(-0.08, 0.1);
      geos.push(new THREE.IcosahedronGeometry(rng.float(0.09, 0.16), 0).scale(1, 0.7, 1).translate(Math.cos(a) * r, 0.04, Math.sin(a) * r));
    }
    for (let k = 0; k < 6; k++) {
      const a = rng.float(0, TAU), r = rng.float(0.65, 1.0);
      geos.push(new THREE.IcosahedronGeometry(rng.float(0.05, 0.09), 0).translate(Math.cos(a) * r, 0.02, Math.sin(a) * r));
    }
    const crumbs = paint(mergeColored(geos.map((g) => paint(g, () => {}))), (x, y, z, nx, ny, nz, o) => {
      o.light = 0.05 * Math.sin(x * 23 + z * 17) + (ny > 0.5 ? 0.06 : -0.06);
      o.blend = Math.sin(x * 9 - z * 7) > 0.6 ? 0.5 : 0;
    });
    dug.add(meshOf(crumbs, M.soil, 'eggs:oak:crumbs'));
    const hole = paint(new THREE.CircleGeometry(0.36, 14).rotateX(-Math.PI / 2).translate(0, 0.03, 0), (x, y, z, nx, ny, nz, o) => {
      o.light = -0.32 + 0.6 * Math.hypot(x, z);
    });
    dug.add(meshOf(hole, M.soil, 'eggs:oak:hole', false));
  }
  // the acorn the mouse carries, and the sprout
  const acorn = meshOf(acornGeo(1), M.acorn, 'eggs:oak:acorn');
  acorn.visible = false;
  scene.add(acorn);
  const sprout = new THREE.Group();
  sprout.position.set(spot.x, gy - 0.02, spot.z);
  sprout.visible = false;
  scene.add(sprout);
  sprout.add(meshOf(sproutGeo(), M.oak, 'eggs:oak:sprout'));
  {
    // the split acorn at its foot
    const shell = acornGeo(1.05);
    const a = meshOf(shell, M.acorn, 'eggs:oak:shell');
    a.position.set(0.18, 0.12, 0.12);
    a.rotation.set(0.9, 0.4, 1.3);
    sprout.add(a);
  }
  const st = { carry: false, planted: false, t: -1, drop: null };
  const take = K.interact({
    id: 'eggs:acorn',
    pos: new V3(heap.x, (heap.y ?? 0) + 0.4, heap.z),
    r: 1.3,
    label: 'Take an acorn',
    who: ['mouse'],
    gesture: 'reach',
    when: () => !st.carry && !st.planted,
    onUse: (h) => {
      st.carry = true;
      acorn.visible = true;
      K.moment('oak', 'take', heap);
    },
  });
  const plant = K.interact({
    id: 'eggs:plant',
    pos: new V3(spot.x, gy + 0.3, spot.z),
    r: 1.1,
    label: 'Plant the acorn',
    who: ['mouse'],
    gesture: 'pat',
    when: () => st.carry && !st.planted,
    onUse: (h) => plantIt(h),
  });
  const _hand = new V3();
  function plantIt(h) {
    st.carry = false;
    st.planted = true;
    const from = h?.worldPoint ? h.worldPoint('handL', new V3()).clone() : new V3(spot.x, gy + 0.8, spot.z);
    st.drop = { from, t: 0 };
    st.t = 0;
    K.moment('oak', 'plant', { x: spot.x, y: gy, z: spot.z });
  }
  function grown(k) {
    sprout.visible = k > 0.001;
    const s = Math.max(0.0001, k);
    sprout.scale.set(s, s, s);
  }
  function update(dt, t) {
    const mouse = K.hero('mouse');
    if (st.carry && mouse?.worldPoint) {
      mouse.worldPoint('handL', _hand);
      acorn.position.copy(_hand);
      acorn.rotation.set(0.3, t * 0.5, 0.2);
    }
    if (st.drop) {
      const d = st.drop;
      d.t += dt;
      const k = clamp(d.t / 0.55);
      acorn.position.lerpVectors(d.from, new V3(spot.x, gy + 0.05, spot.z), k);
      acorn.position.y += Math.sin(k * Math.PI) * 0.5;
      if (k >= 1) {
        acorn.visible = false;
        st.drop = null;
        fx.burst(spot.x, gy + 0.15, spot.z, 10, { speed: 0.8, up: 0.9, life: 0.9, size: 1, glow: 0, colors: ['#4a3020', '#6a4a30'], gravity: -5 }, true);
      }
    }
    if (st.t >= 0) {
      st.t += dt;
      const tt = st.t - 1.3;
      if (tt > 0) {
        if (!st.popped) {
          st.popped = true;
          K.moment('oak', 'sprout', { x: spot.x, y: gy, z: spot.z });
          fx.burst(spot.x, gy + 0.3, spot.z, 14, { speed: 1.2, up: 1.4, life: 1.2, size: 1, glow: 0, colors: ['#4a3020', '#5a4028'], gravity: -6 }, true);
          K.keep('oak', 1);
          K.found('oak');
        }
        grown(back(clamp(tt / 1.1)));
        if (tt > 0.7 && tt < 0.75) fx.burst(spot.x, gy + 1.8, spot.z, 18, { speed: 1.2, up: 0.8, life: 1.6, size: 1, glow: 1.2, colors: ['#d8f8a0', '#fff6c0', '#b8f0a0'] });
        dug.scale.setScalar(1 - 0.45 * clamp(tt / 1.5));
        if (tt > 2.5) st.t = -1;
      } else grown(0);
    }
  }
  return {
    id: 'oak',
    name: 'the little oak',
    hint: "The market's acorns want to grow up. Take one as the mouse and plant it in the dug soil by the fairy ring.",
    where: `the acorn heap by the market (${heap.x.toFixed(1)}, ${heap.z.toFixed(1)}); the dug soil by the Fairy Ring (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)})`,
    how: 'As the mouse, E at the heap of acorns by the market (Take an acorn): he carries it in his free paw. E at the patch of dug soil just outside the Fairy Ring (Plant the acorn): it drops in, the soil puffs and an oak seedling pops up and opens its leaves. Found on the sprout; the little oak stays.',
    update,
    restore() {
      if (K.keep('oak')) {
        st.planted = true;
        grown(1);
        dug.scale.setScalar(0.55);
      }
    },
    trigger() {
      st.carry = false;
      st.planted = true;
      st.popped = false;
      st.drop = { from: new V3(spot.x + 0.5, gy + 0.9, spot.z + 0.3), t: 0 };
      acorn.visible = true;
      st.t = 0;
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 9);
      const tw = window.__tinywood;
      tw?.play?.('mouse');
      // beside it on the screen's right (not in front of it), facing it
      tw?.place?.('mouse', spot.x + 1.25, spot.z - 0.85, -55);
      tw?.cam?.({ x: spot.x + 0.4, z: spot.z - 0.2, y: gy + 1.0, ppu: o.ppu ?? 30, az: 45 });
    },
    reset() {
      st.carry = false;
      st.planted = false;
      st.popped = false;
      st.t = -1;
      st.drop = null;
      acorn.visible = false;
      grown(0);
      dug.scale.setScalar(1);
    },
    anchor: spot,
    interactables: [take, plant],
  };
}
