import { Particles } from '../../engine/particles.js';
import { hexToLinear } from '../../engine/palette.js';
import { U } from '../../engine/material.js';

// Tiny Wood's hero effects: the crypt hero kit's shared effects object (hero-kit.js heroFx) with the same fields and a
// few for the wood, installed on the scene before any hero builds, so the kit's own footstep puff (fx.step) throws
// moss flecks, soil dust and spores here instead of crypt dust. Every emit reuses one record (no allocation).
//
//   fx.step(surface, x, y, z, run, vel)   a footfall (the kit calls it): moss flecks, soil dust, sand, wood dust,
//                                         fungus spores, water droplets, a leaf's crackle (nothing)
//   fx.splash(x, y, z, n, k)              droplets off the water (k: how hard)
//   fx.pollen(x, y, z, n)                 gold specks that drift (the bee's buzz, a flower shaken)
//   fx.spores(x, y, z, n)                 pale motes off fungus
//   fx.seeds(x, y, z, n, vx, vz)          dandelion fluff drifting off (a clock blown)
//   fx.puff(x, y, z, dx, dz, n)           a breath of air (a mouse blowing): pale specks streaming forward
//   fx.ring(surface, x, y, z, n, k)       a ring of flecks thrown out round a landing or a take-off (polish 1)
//   fx.dust / fx.sparks / fx.lit / fx.glow   as the kit's

const C = {
  moss: [hexToLinear('#4c6a2c'), hexToLinear('#6b8a3a'), hexToLinear('#7d6a45')],
  soil: [hexToLinear('#6a5038'), hexToLinear('#86684a'), hexToLinear('#5a4330')],
  sand: [hexToLinear('#b39a6c'), hexToLinear('#c9b183'), hexToLinear('#9c845a')],
  wood: [hexToLinear('#8a6a4a'), hexToLinear('#a68560')],
  spore: [hexToLinear('#e8e0c8'), hexToLinear('#d8cfb0')],
  water: [hexToLinear('#9fc1c2'), hexToLinear('#d4e8e4'), hexToLinear('#7fa3a8')],
  pollen: [hexToLinear('#f2cf4a'), hexToLinear('#ffe48a'), hexToLinear('#e0a92c')],
  fluff: [hexToLinear('#f2efe6'), hexToLinear('#dcd8cc')],
  air: [hexToLinear('#eef2f0'), hexToLinear('#d9e2e0')],
  dust: [hexToLinear('#7a6a58'), hexToLinear('#96866f')],
  // a landing's ring (polish 1): lighter than the footfall's flecks, so it reads on the moss at play zoom
  ring: {
    moss: [hexToLinear('#8fae4a'), hexToLinear('#b3c66a'), hexToLinear('#7d6a45'), hexToLinear('#a6bd58')],
    soil: [hexToLinear('#9a7b58'), hexToLinear('#b39470'), hexToLinear('#86684a')],
    sand: [hexToLinear('#c9b183'), hexToLinear('#ddc79c'), hexToLinear('#b39a6c')],
    wood: [hexToLinear('#b08d64'), hexToLinear('#c9a77c'), hexToLinear('#8a6a4a')],
    stone: [hexToLinear('#a89a86'), hexToLinear('#c2b6a2')],
  },
};
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
// a speck's size in art pixels at the zoom now: 1 at play zoom, 2 from about ppu 24
const zoomPx = () => Math.max(1, Math.min(2, Math.round((U.uPPU?.value || 15) / 18)));
const E = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 1, color: C.moss[0], glow: 0, gravity: 0, drag: 0, shape: 0 };
function rec(x, y, z, vx, vy, vz, life, color, gravity, drag, size = 1, glow = 0, shape = 0) {
  E.x = x; E.y = y; E.z = z;
  E.vx = vx; E.vy = vy; E.vz = vz;
  E.life = life; E.size = size; E.color = color; E.gravity = gravity; E.drag = drag; E.glow = glow; E.shape = shape;
  return E;
}

export function makeFx(ctx) {
  const sc = ctx.scene;
  if (sc.userData.wickHeroFx?.tinywood) return sc.userData.wickHeroFx;
  const lit = new Particles({ capacity: 700, lit: 1, name: 'tw:hero:lit' });
  const glow = new Particles({ capacity: 260, lit: 0, name: 'tw:hero:glow' });
  const air = new Particles({ capacity: 400, lit: 0, name: 'tw:hero:air' });
  sc.add(lit.points, glow.points, air.points);

  const fx = {
    tinywood: true,
    lit,
    glow,
    air,
    /** a footfall: by the ground underfoot, now and then (more when running) */
    step(surface, x, y, z, run = 0, vel = null) {
      const vx = vel ? vel.x : 0, vz = vel ? vel.z : 0;
      const sz = zoomPx();
      if (surface === 'water') {
        fx.splash(x, y, z, run > 0.5 ? 4 : 2, 0.6 + run * 0.4);
        return;
      }
      if (surface === 'leaf') return;
      const pal = surface === 'soil' ? C.soil : surface === 'sand' ? C.sand : surface === 'wood' ? C.wood : surface === 'fungus' ? C.spore : surface === 'stone' ? C.dust : C.moss;
      const chance = surface === 'soil' || surface === 'sand' ? 0.45 : surface === 'fungus' ? 0.5 : surface === 'wood' ? 0.15 : 0.22;
      const n = run > 0.5 ? (Math.random() < 0.75 ? 2 : 1) : Math.random() < chance ? 1 : 0;
      for (let i = 0; i < n; i++) {
        const c = pal[(Math.random() * pal.length) | 0];
        if (surface === 'fungus') {
          air.emit(rec(x + rnd(-0.08, 0.08), y + 0.05, z + rnd(-0.08, 0.08), rnd(-0.2, 0.2), rnd(0.25, 0.5), rnd(-0.2, 0.2), rnd(0.6, 1.1), c, -0.05, 1.6, sz));
        } else {
          lit.emit(rec(x + rnd(-0.07, 0.07), y + 0.03, z + rnd(-0.07, 0.07), rnd(-0.35, 0.35) - vx * 0.14, rnd(0.35, 0.75), rnd(-0.35, 0.35) - vz * 0.14, rnd(0.3, 0.55), c, 2.6, 2.2, sz));
        }
      }
    },
    /**
     * a ring of flecks thrown out along the ground round a landing or a take-off (polish 1: the hops didn't read at
     * play zoom): moss flecks, soil or sand grains, wood dust, spores off fungus, droplets on water. k: how hard
     */
    ring(surface, x, y, z, n = 8, k = 1) {
      if (surface === 'leaf') return;
      if (surface === 'water') {
        fx.splash(x, y, z, Math.max(2, n >> 1), 0.5 + 0.4 * k);
        return;
      }
      const sz = zoomPx();
      const a0 = Math.random() * TAU;
      if (surface === 'fungus') {
        for (let i = 0; i < n; i++) {
          const a = a0 + (i / n) * TAU + rnd(-0.25, 0.25), r = rnd(0.5, 0.8) * k;
          air.emit(rec(x + Math.cos(a) * 0.15, y + 0.06, z + Math.sin(a) * 0.15, Math.cos(a) * r, rnd(0.2, 0.45), Math.sin(a) * r, rnd(0.7, 1.2), C.spore[i % 2], -0.04, 1.8, sz));
        }
        return;
      }
      const pal = C.ring[surface] || C.ring.moss;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * TAU + rnd(-0.25, 0.25), r = rnd(1.0, 1.6) * k;
        lit.emit(rec(x + Math.cos(a) * 0.16, y + 0.04, z + Math.sin(a) * 0.16, Math.cos(a) * r, rnd(0.7, 1.3) * k, Math.sin(a) * r, rnd(0.32, 0.5), pal[i % pal.length], 4.2, 2.6, sz));
      }
    },
    splash(x, y, z, n = 4, k = 1) {
      const sz = zoomPx();
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, r = rnd(0.4, 1.1) * k;
        air.emit(rec(x + Math.cos(a) * 0.06, y + 0.03, z + Math.sin(a) * 0.06, Math.cos(a) * r, rnd(0.9, 1.8) * k, Math.sin(a) * r, rnd(0.35, 0.6), C.water[i % 3], 6, 0.8, sz));
      }
    },
    pollen(x, y, z, n = 6) {
      const sz = zoomPx();
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, r = rnd(0.1, 0.5);
        glow.emit(rec(x + rnd(-0.1, 0.1), y + rnd(-0.05, 0.1), z + rnd(-0.1, 0.1), Math.cos(a) * r, rnd(0.05, 0.35), Math.sin(a) * r, rnd(1.4, 2.4), C.pollen[i % 3], 0.12, 1.2, sz, 0.35));
      }
    },
    spores(x, y, z, n = 5) {
      const sz = zoomPx();
      for (let i = 0; i < n; i++) air.emit(rec(x + rnd(-0.15, 0.15), y + rnd(0, 0.1), z + rnd(-0.15, 0.15), rnd(-0.15, 0.15), rnd(0.15, 0.45), rnd(-0.15, 0.15), rnd(1.0, 1.8), C.spore[i % 2], -0.04, 1.2, sz));
    },
    seeds(x, y, z, n = 8, vx = 0, vz = 0) {
      const sz = zoomPx();
      for (let i = 0; i < n; i++) air.emit(rec(x + rnd(-0.3, 0.3), y + rnd(-0.2, 0.3), z + rnd(-0.3, 0.3), vx * rnd(0.5, 1) + rnd(-0.3, 0.3), rnd(0.2, 0.6), vz * rnd(0.5, 1) + rnd(-0.3, 0.3), rnd(2.5, 4), C.fluff[i % 2], -0.03, 0.4, sz));
    },
    puff(x, y, z, dx, dz, n = 7) {
      for (let i = 0; i < n; i++) {
        const s = rnd(1.2, 2.2);
        air.emit(rec(x + rnd(-0.03, 0.03), y + rnd(-0.03, 0.03), z + rnd(-0.03, 0.03), dx * s + rnd(-0.25, 0.25), rnd(-0.05, 0.2), dz * s + rnd(-0.25, 0.25), rnd(0.35, 0.6), C.air[i % 2], 0, 2.4, 1));
      }
    },
    dust(x, y, z, n = 4, spread = 0.12) {
      const sz = zoomPx();
      for (let i = 0; i < n; i++) lit.emit(rec(x + rnd(-spread, spread), y + 0.03, z + rnd(-spread, spread), rnd(-0.5, 0.5), rnd(0.2, 0.6), rnd(-0.5, 0.5), rnd(0.4, 0.8), C.soil[i % 3], 1.2, 3, sz));
    },
    /** a burst of glowing sparks; colours are hex or linear arrays (the kit's signature) */
    sparks(x, y, z, o = {}) {
      const n = o.n ?? 8;
      const c1 = typeof o.color === 'string' ? hexToLinear(o.color) : o.color || C.pollen[1];
      const c2 = typeof o.color2 === 'string' ? hexToLinear(o.color2) : o.color2 || c1;
      const sp = o.speed ?? 0.8, up = o.up ?? 0.8;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, r = sp * (0.4 + Math.random() * 0.6);
        glow.emit(rec(x, y, z, Math.cos(a) * r, up * (0.5 + Math.random()), Math.sin(a) * r, (o.life ?? 0.7) * (0.6 + Math.random() * 0.6), i % 2 ? c2 : c1, o.gravity ?? 1.2, o.drag ?? 1.5, o.size ?? 1, o.glow ?? 1.6, o.shape ?? 0));
      }
    },
    update(dt) {
      lit.update(dt);
      glow.update(dt);
      air.update(dt);
    },
  };
  ctx.world.onUpdate((dt) => fx.update(dt));
  sc.userData.wickHeroFx = fx;
  return fx;
}
