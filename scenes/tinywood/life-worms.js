import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, wob, RAMP, pushPart, pushPartQ } from './life-kit.js';

// Worms (5): earthworms about 2.1 m long that come up through the moss when it rains and lie out on it for a while
// after, then slowly go back down. Sixteen ringed segments (a pink-brown back, an orange saddle a third of the way
// down), a blunt probing head that lifts and sways, a peristaltic wave running down the body. Each has a hole in the
// moss with a little heap of casts beside it. An alarm sends them back down quick.

const N = 16;
const GAP = 0.135; // metres between segment centres
const _q = new THREE.Quaternion();
const _t = new THREE.Vector3();
const _Z = new THREE.Vector3(0, 0, 1);

export function buildWorms(K) {
  const { L, world, rng, cond, bank } = K;
  const S = L.SITES;
  const gy = (x, z) => world.heightAt(x, z);
  const body = bank.ref('cast', RAMP('worm'), 'ell', { cap: 128 });
  const saddle = bank.ref('cast', RAMP('wormSaddle'), 'ell', { cap: 32 });
  const hole = bank.ref('flat', RAMP('soil'), 'disc', { cap: 16 });
  const cast = bank.ref('flat', RAMP('soil'), 'lump', { cap: 48 });

  // where they live: open moss you can see, near the hamlet, the fairy ring, the puddle's shore and the meadow
  const okMoss = (x, z) =>
    L.edgeDist(x, z) > 4 && L.waterDepthAt(x, z) < 0.01 && L.slopeAt(x, z) < 16 && !L.reserved(x, z, 0.6) && (L.surfaceAt(x, z) === 'moss' || L.surfaceAt(x, z) === 'leaf') && world.walkable(x, z);
  const centres = [
    [S.hamlet.x - 4, S.hamlet.z + 2, 9],
    [S.fairyRing.x, S.fairyRing.z, 8],
    [S.puddle.x + 9, S.puddle.z - 8, 7],
    [S.meadow.x - 7, S.meadow.z + 8, 8],
    [S.hamlet.x + 6, S.hamlet.z - 9, 7],
  ];
  const worms = [];
  for (const [cx, cz, r] of centres) {
    for (let k = 0; k < 120; k++) {
      const a = rng.next() * TAU, d = Math.sqrt(rng.next()) * r;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (!okMoss(x, z)) continue;
      // its path out of the hole: a gentle curve over the moss
      const h0 = rng.float(0, TAU), bend = rng.float(-0.7, 0.7);
      const pts = [];
      let px = x, pz = z, ph = h0, ok = true;
      for (let i = 0; i <= 30; i++) {
        pts.push([px, pz]);
        ph += (bend / 30) * 1.6 + Math.sin(i * 0.4 + a) * 0.02;
        px += Math.sin(ph) * 0.1;
        pz += Math.cos(ph) * 0.1;
        if (i % 5 === 0 && !okMoss(px, pz)) ok = false;
      }
      if (!ok) continue;
      if (worms.some((w) => Math.hypot(w.x - x, w.z - z) < 5)) continue;
      const casts = [];
      for (let c = 0; c < 4; c++) {
        const ca = h0 + Math.PI + rng.float(-1.2, 1.2), cd = rng.float(0.22, 0.42);
        casts.push([x + Math.sin(ca) * cd, z + Math.cos(ca) * cd, rng.float(0.06, 0.11), rng.float(0, TAU)]);
      }
      worms.push({
        i: worms.length,
        x, z,
        pts,
        casts,
        head: -0.4, // arc length of the head along the path (under 0: below the moss)
        goal: rng.float(1.3, 1.9),
        state: 'down',
        t: rng.float(0, 8), // a stagger, so they don't all come up at once
        dur: rng.float(2, 14),
        probe: 0,
        seed: rng.float(0, 70),
        light: rng.float(-0.04, 0.04),
        show: 0, // the hole and casts (0..1)
        pos: new THREE.Vector3(x, gy(x, z), z),
      });
      break;
    }
  }

  const at = (w, s, out) => {
    // a point on the worm's path at arc length s (under 0: down the hole)
    if (s <= 0) {
      out.x = w.x;
      out.z = w.z;
      out.y = gy(w.x, w.z) + s * 0.95;
      out.dx = 0;
      out.dy = 1;
      out.dz = 0;
      return out;
    }
    const f = s / 0.1;
    const i = Math.min(w.pts.length - 2, Math.floor(f)), u = Math.min(1, f - i);
    const a = w.pts[i], b = w.pts[i + 1];
    out.x = lerp(a[0], b[0], u);
    out.z = lerp(a[1], b[1], u);
    out.y = gy(out.x, out.z);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    out.dx = -(b[0] - a[0]) / l; // towards the tail (the hole)
    out.dy = 0;
    out.dz = -(b[1] - a[1]) / l;
    return out;
  };
  const toState = (w, s, dur) => {
    w.state = s;
    w.t = 0;
    w.dur = dur;
  };
  const snap = () => {
    for (const w of worms) {
      if (cond.wormy) {
        w.head = w.goal;
        toState(w, 'up', rng.float(20, 70));
        w.show = 1;
      } else {
        w.head = -0.4;
        toState(w, 'down', rng.float(2, 10));
        w.show = 0;
      }
    }
  };

  function update(dt, time) {
    if (cond.jump) snap();
    for (const w of worms) {
      w.t += dt;
      switch (w.state) {
        case 'down':
          if (cond.wormy && w.t > w.dur) {
            toState(w, 'emerge', 0);
            K.emit('worm', 'up', w.x, gy(w.x, w.z), w.z);
          }
          break;
        case 'emerge':
          w.head = Math.min(w.goal, w.head + dt * 0.22);
          if (w.head >= w.goal) toState(w, 'up', rng.float(25, 70));
          break;
        case 'up':
          // lie out on the moss, inching a little forward and back
          w.head = w.goal + Math.sin(w.t * 0.25 + w.seed) * 0.12;
          if (!cond.wormy || (w.t > w.dur && cond.rain < 0.3 && rng.next() < 0.002)) toState(w, 'retreat', 0);
          break;
        case 'retreat':
        case 'flee': {
          const v = w.state === 'flee' ? 0.9 : 0.11;
          w.head -= dt * v;
          if (w.head < -0.4) {
            w.head = -0.4;
            toState(w, 'down', cond.wormy ? rng.float(25, 60) : rng.float(4, 12));
            K.emit('worm', 'down', w.x, gy(w.x, w.z), w.z);
          }
          break;
        }
      }
      // probing: the head lifts and sways while it is out and not going back
      const probing = w.state === 'emerge' || w.state === 'up' ? 1 : 0;
      w.probe += (probing - w.probe) * Math.min(1, dt * 2);
      // the hole and the casts show while it is wet and while the worm is about
      const show = cond.wormy || w.state !== 'down' ? 1 : 0;
      w.show += (show - w.show) * Math.min(1, dt * 0.3);
      at(w, Math.max(0, w.head), _p);
      w.pos.set(_p.x, _p.y, _p.z);
    }
  }
  const _p = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
  const _p2 = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };

  function draw(time) {
    for (const w of worms) {
      if (w.show > 0.05) {
        const g = gy(w.x, w.z);
        pushPart(hole, w.x, g + 0.012, w.z, 0, 0, 0, 0.15, 1, 0.13);
        if (w.show > 0.4) for (const [cx, cz, r, ry] of w.casts) pushPart(cast, cx, gy(cx, cz) + r * 0.35, cz, 0, ry, 0, r * 1.2, r * 0.7, r);
      }
      if (w.head < -0.3) continue;
      const tt = time + w.seed;
      for (let i = 0; i < N; i++) {
        const s = w.head - i * GAP * (1 + 0.06 * Math.sin(tt * 2.2 - i * 0.7) * w.probe);
        if (s < -0.25) break;
        at(w, s, _p);
        // the radius: a blunt head, a swollen saddle, a tapering tail; a peristaltic wave
        const u = i / (N - 1);
        let r = 0.118 * (u < 0.12 ? 0.75 + u * 2.1 : 1 - Math.pow(Math.max(0, u - 0.45) / 0.55, 1.6) * 0.42);
        const sad = i >= 4 && i <= 6;
        if (sad) r *= 1.12;
        r *= 1 + 0.07 * Math.sin(tt * 2.2 - i * 0.7) * (w.state === 'down' ? 0 : 1);
        let y = s <= 0 ? _p.y : _p.y + r * 0.78;
        let x = _p.x, z = _p.z;
        // the head end lifts and sways as it feels about
        if (i < 4 && s > 0) {
          const k = (1 - i / 4) * w.probe;
          const lift = (0.5 + 0.5 * Math.sin(tt * 0.9)) * 0.32 * k;
          const sway = wob(tt * 0.7, w.seed) * 0.22 * k;
          y += lift;
          x += -_p.dz * sway;
          z += _p.dx * sway;
        }
        // orientation along the body (from this segment to the next one down)
        at(w, s - GAP, _p2);
        const y2 = s - GAP <= 0 ? _p2.y : _p2.y + r * 0.78;
        _t.set(x - _p2.x, y - y2, z - _p2.z);
        if (_t.lengthSq() < 1e-6) _t.set(0, 1, 0);
        _t.normalize();
        _q.setFromUnitVectors(_Z, _t);
        pushPartQ(sad ? saddle : body, x, y, z, _q, r, r * 0.92, GAP * 0.78, w.light + (i % 2 ? -0.035 : 0.02) + (i === 0 ? 0.04 : 0));
      }
      // a small pool under the part that is out
      if (w.head > 0.3) {
        at(w, w.head * 0.5, _p);
        K.shadows.add(_p.x, _p.y, _p.z, 0.16, Math.min(1, w.head * 0.5), Math.atan2(-_p.dx, -_p.dz), 0.55);
      }
    }
  }

  return {
    update,
    draw,
    alarm(x, z, r) {
      for (const w of worms) {
        if (w.head > -0.3 && Math.hypot(w.x - x, w.z - z) < r) {
          w.state = 'flee';
          w.t = 0;
        }
      }
    },
    creatures: () => worms.filter((w) => w.head > -0.3).map((w) => ({ id: `worm${w.i}`, kind: 'worm', pos: w.pos, state: w.state })),
    list: worms,
  };
}
