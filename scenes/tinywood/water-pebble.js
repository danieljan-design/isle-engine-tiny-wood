import * as THREE from 'three';
import { makeVaryingMaterial } from '../../engine/material.js';
import { LAYER_SHADOW } from '../../engine/core.js';
import { vnoise, hash2, smoothstep, clamp, lerp, Rng } from '../../engine/noise.js';
import './water-ramps.js';

// Old Toad's pebble and the raft's two docks (docs/tinywood/water.md).
//
//   makePebble(L)       the shape of the toad's pebble: a big rounded pebble standing out of the Puddle, broad and a
//                       little flat on top (Old Toad sits on it, his dandelion clock grows on its south-east shoulder),
//                       its top at the clock meeting the plan's clock height exactly. heightAt(x, z) is the walking
//                       surface (the frog climbs out onto it); solidAt(x, z) its height for the water's shore
//   buildPebble(peb)    its mesh: speckled warm grey, darker and wet at the waterline, a cushion of moss on top
//   planDocks(L, H)     the two landings: from each dock's site out along its facing until the water is deep enough
//                       to float the leaf; the deck, the raft's waiting pose, the interactable point
//   buildDocks(...)     the east landing (flat bark chips laid over pebble piers) and the west one (a jetty of flat
//                       stepping pebbles), each with its walking surface and its solids (piers in the water)

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------------------------
// the toad's pebble

export function makePebble(L) {
  const S = L.SITES.toadRock;
  const level = L.PUDDLE.level;
  const clock = L.DANDELIONS.find((d) => d.id === 'toad') || { x: S.x + 0.8, z: S.z + 1.1, y: level + S.h };
  const ax = Math.PI / 4; // elongated a little along the south-east to north-west line
  const R0 = S.r;
  const Rof = (a) => R0 * (1 + 0.085 * Math.cos(2 * (a - ax))) + (vnoise(Math.cos(a) * 1.8 + 3, Math.sin(a) * 1.8 - 1, 801) - 0.5) * 0.22;
  const P = 3.0, Q = 2.2, A = -0.42;
  const f = (s) => (s >= 1 ? 0 : Math.pow(1 - Math.pow(s, P), 1 / Q));
  const lump = (x, z) => (vnoise(x * 1.15 + 7, z * 1.15 - 2, 803) - 0.5) * 0.09 + (vnoise(x * 3.1, z * 3.1, 805) - 0.5) * 0.025;
  // B so that the surface at the clock is exactly the plan's clock height
  const ac = Math.atan2(clock.z - S.z, clock.x - S.x);
  const sc = Math.hypot(clock.x - S.x, clock.z - S.z) / Rof(ac);
  const B = (clock.y - level - A - lump(clock.x, clock.z) * smoothstep(0.98, 0.6, sc)) / f(sc);
  // moss: a cushion on the north-west half of the top (Old Toad's seat), a few tufts elsewhere
  const mossAt = (x, z, s) => {
    const back = -((x - S.x) + (z - S.z)) / (R0 * 1.414); // + towards the north-west
    const n = vnoise(x * 1.6 + 11, z * 1.6 + 4, 807);
    return clamp(smoothstep(0.82, 0.55, s) * smoothstep(-0.15, 0.25, back + (n - 0.5) * 0.7) + (n > 0.78 ? smoothstep(0.85, 0.7, s) : 0));
  };
  /** the pebble's height at (x, z) (s: its normalised radius there), or null outside it */
  const shapeAt = (x, z) => {
    const dx = x - S.x, dz = z - S.z;
    const a = Math.atan2(dz, dx);
    const s = Math.hypot(dx, dz) / Rof(a);
    if (s > 1.12) return null;
    let y = s < 1 ? level + A + B * f(s) : level + A - (s - 1) * 4;
    y += lump(x, z) * smoothstep(0.98, 0.6, s);
    y += mossAt(x, z, s) * 0.05;
    return { y, s, a };
  };
  // the top: where the surface is no higher than the waterline the frog is still swimming
  const top = shapeAt(S.x, S.z).y;
  const peb = {
    x: S.x, z: S.z, r: R0, level, top,
    clock: { x: clock.x, y: shapeAt(clock.x, clock.z).y, z: clock.z },
    Rof, shapeAt, mossAt,
    /** the walking surface (the frog climbs out onto it), or null */
    heightAt(x, z) {
      const h = shapeAt(x, z);
      if (!h || h.s > 1) return null;
      return h.y > level + 0.02 ? h.y : null;
    },
    /** what the water sees standing in it (for its shore and rings) */
    solidAt(x, z) {
      const h = shapeAt(x, z);
      return h ? h.y : null;
    },
  };
  // Old Toad's seat: on the moss cushion north-west of the middle, facing the default camera (south-east)
  {
    const sx = S.x - 0.55, sz = S.z - 0.45; // (npcs-toad.js SIT_OFF)
    peb.seat = { x: sx, y: peb.heightAt(sx, sz), z: sz, ry: Math.PI / 4 };
  }
  // where the frog lands climbing out (the south-west shoulder, beside the toad, clear of the clock)
  {
    const fx = S.x - 0.55, fz = S.z + 0.85;
    peb.perch = { x: fx, y: peb.heightAt(fx, fz), z: fz };
  }
  return peb;
}

export function buildPebble(peb) {
  const NA = 56, NS = 22;
  const pos = [], col = [], idx = [];
  // rings: dense near the rounded edge, down under the water to the bed
  const ss = [];
  for (let i = 0; i <= NS; i++) {
    const u = i / NS;
    ss.push(1.1 * (1 - Math.pow(1 - u, 1.7)));
  }
  pos.push(peb.x, peb.top, peb.z);
  col.push(0.5, peb.mossAt(peb.x, peb.z, 0), 0);
  for (let i = 1; i <= NS; i++) {
    for (let k = 0; k < NA; k++) {
      const a = (k / NA) * TAU;
      const r = ss[i] * peb.Rof(a);
      const x = peb.x + Math.cos(a) * r, z = peb.z + Math.sin(a) * r;
      const h = peb.shapeAt(x, z);
      const y = h ? h.y : peb.level - 1;
      pos.push(x, y, z);
      // wet and darker at the waterline (a band), a lighter dry crown, flecks, the moss cushion (ramp2)
      const above = y - peb.level;
      const n = vnoise(x * 2.3, z * 2.3 + y, 809);
      let light = (n - 0.5) * 0.2 + smoothstep(0.1, 0.9, above) * 0.08;
      if (above < 0.16) light -= 0.24 * (1 - smoothstep(0.06, 0.16, above));
      if (above < 0) light -= 0.15;
      if (hash2(i, k, 811) > 0.93) light += 0.14;
      // a pale quartz vein round it, and a fainter second one
      {
        const vx = x - peb.x, vy = y - peb.level - 0.5, vz = z - peb.z;
        const d1 = vx * 0.42 + vy * 0.8 + vz * -0.43 - 0.1;
        const d2 = vx * -0.6 + vy * 0.55 + vz * 0.58 + 0.45;
        const wob = (vnoise(x * 3, z * 3, 813) - 0.5) * 0.05;
        if (Math.abs(d1 + wob) < 0.05) light += 0.26;
        else if (Math.abs(d2 + wob) < 0.035) light += 0.14;
      }
      const moss = h ? peb.mossAt(x, z, h.s) : 0;
      col.push(0.5 + light, moss > 0.5 ? 1 : moss > 0.25 ? 0.55 : 0, 0);
    }
  }
  for (let k = 0; k < NA; k++) idx.push(0, 1 + ((k + 1) % NA), 1 + k);
  for (let i = 1; i < NS; i++) {
    for (let k = 0; k < NA; k++) {
      const a = 1 + (i - 1) * NA + k, b = 1 + (i - 1) * NA + ((k + 1) % NA);
      const c = a + NA, d = b + NA;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = makeVaryingMaterial({ ramp: 'twater.pebble', ramp2: 'twater.moss', grain: 1.1, mottle: 1.1, mottleScale: 5.0, ditherW: 0.25, speckle: 1.4, outline: 0.85, sunK: 0.55, skyK: 0.25, lift: 0.02 });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'water:pebble';
  mesh.layers.enable(LAYER_SHADOW);
  return { mesh, tris: idx.length / 3 };
}

// ---------------------------------------------------------------------------------------------
// the docks

/**
 * Each dock: from its site out along its facing (local +z, towards the water) until the water is deep enough to float
 * the leaf. Returns [{ name, site, ry, fx, fz (facing), shore (m along to the waterline), end (m along: the deck's
 * end), deckY, raft: { x, z, ry } (the leaf's waiting pose), board: { x, y, z } (where the rider steps on and off),
 * it: { x, y, z } (the E point) }]
 */
export function planDocks(L, H, sampleWater, raftHalf) {
  const level = L.PUDDLE.level;
  const out = [];
  for (const [name, site] of [['east', L.SITES.dockE], ['west', L.SITES.dockW]]) {
    const fx = Math.sin(site.ry), fz = Math.cos(site.ry);
    const at = (s) => [site.x + fx * s, site.z + fz * s];
    let shore = 0;
    for (let s = -2; s < 8; s += 0.02) {
      const [x, z] = at(s);
      if (H(x, z) < level) {
        shore = s;
        break;
      }
    }
    // the deck reaches out over the water until it is about 0.3 m deep (at least 1.5 m past the waterline)
    let end = shore + 1.5;
    for (let s = shore + 1.5; s < shore + 4; s += 0.05) {
      const [x, z] = at(s);
      end = s;
      if (level - H(x, z) > 0.3) break;
    }
    // it starts where the trail to it ends (a trail end within 4 m behind the site), else a metre up the bank
    let start = shore - 1.0;
    for (const pth of L.PATHS || []) {
      for (const q of [pth.pts[0], pth.pts[pth.pts.length - 1]]) {
        const s = (q[0] - site.x) * fx + (q[1] - site.z) * fz;
        const lat = Math.abs((q[0] - site.x) * -fz + (q[1] - site.z) * fx);
        if (lat < 1.2 && s < shore - 0.6 && s > shore - 5) start = Math.min(start, s + 0.15);
      }
    }
    const deckY = level + 0.21;
    const [rx, rz] = at(end + raftHalf + 0.12);
    const [bx, bz] = at(end - 0.35);
    out.push({
      name, site, ry: site.ry, fx, fz, shore, start, end, deckY, at,
      raft: { x: rx, z: rz, ry: Math.atan2(-fx, -fz) }, // waiting with its tip towards the dock (it came in that way)
      board: { x: bx, y: deckY, z: bz },
      it: { x: bx, y: deckY, z: bz },
      sampleWater,
    });
  }
  return out;
}

/** the east landing: flat bark chips over two piers of stacked flat pebbles */
function barkLanding(d, H, rng, add) {
  const { at, fx, fz } = d;
  const px = -fz, pz = fx; // the dock's local +x in the world
  const chips = [];
  const n = Math.max(3, Math.round((d.end - d.start) / 0.62));
  for (let i = 0; i < n; i++) {
    const s = lerp(d.start + 0.42, d.end - 0.36, n > 1 ? i / (n - 1) : 0.5);
    const side = (i % 2 ? 1 : -1) * rng.float(0.05, 0.16);
    const [cx, cz] = at(s);
    const x = cx + px * side, z = cz + pz * side;
    // over the water at the deck's height; on the bank it lies on the moss
    // (laid like shingles: each a little over the one before, a lighter and a darker one by turns)
    chips.push({ x, z, len: rng.float(0.8, 1.0), w: rng.float(1.15, 1.45), rot: rng.float(-0.3, 0.3), y: Math.max(d.deckY + (i % 2 ? 0.035 : -0.01) + rng.float(-0.012, 0.012), H(x, z) + 0.09), seed: rng.int(0, 999), tone: (i % 2 ? 0.08 : -0.12) + rng.float(-0.05, 0.05) });
  }
  // the piers: two short stacks of flat pebbles under the deck's water end
  const piers = [];
  for (const sd of [-0.42, 0.44]) {
    const [cx, cz] = at(d.end - 0.42);
    piers.push({ x: cx + px * sd, z: cz + pz * sd, r: 0.3 });
  }
  for (const c of chips) {
    // a chip: an irregular slab, its top the pale inner face (planed by the weather), its rim and underside the bark
    const yaw = Math.atan2(fx, fz) + c.rot;
    add.chip(c, yaw);
  }
  for (const p of piers) add.pier(p, d.deckY - 0.1);
  // two twig posts at the deck's water end, the leaf's mooring
  for (const sd of [-0.62, 0.6]) {
    const [cx, cz] = at(d.end - 0.12);
    add.post(cx + px * sd, cz + pz * sd, d.deckY - 0.9, d.deckY + (sd < 0 ? 0.62 : 0.46), 0.075, sd * 0.06);
  }
  const surf = (x, z) => {
    let best = null;
    for (const c of chips) {
      const yaw = Math.atan2(fx, fz) + c.rot;
      const dx = x - c.x, dz = z - c.z;
      const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw), lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      if (Math.abs(lx) < c.w * 0.5 - 0.06 && Math.abs(lz) < c.len * 0.5 + 0.04 && (best === null || c.y > best)) best = c.y + 0.012;
    }
    return best;
  };
  return { chips, piers, surf };
}

/** the west jetty: flat stepping pebbles from the moss out over the water, the last one the broadest */
function pebbleJetty(d, H, rng, add) {
  const { at, fx, fz } = d;
  const px = -fz, pz = fx;
  const stones = [];
  const len = d.end - d.start;
  // stepping stones about a metre apart (each one its own, a hand's width between), the last the broadest
  const n = Math.max(3, Math.round((len - 0.4) / 1.0) + 1);
  let s = d.start + 0.45;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1;
    const rz = last ? rng.float(0.62, 0.7) : rng.float(0.44, 0.5);
    const rx = last ? rng.float(0.78, 0.86) : rng.float(0.56, 0.66);
    if (i > 0) s += rz + 0.06;
    if (last) s = Math.max(s, d.end - rz - 0.05);
    const [cx, cz] = at(s);
    const side = (rng.next() - 0.5) * 0.3;
    const x = cx + px * side, z = cz + pz * side;
    stones.push({ x, z, rx, rz, ry: Math.atan2(fx, fz) + rng.float(-0.25, 0.25), y: Math.max(d.deckY + rng.float(-0.03, 0.01) - (last ? 0 : 0.015), H(x, z) + 0.1), seed: rng.int(0, 999), tone: rng.float(-0.1, 0.06), warm: rng.chance(0.5) });
    s += rz;
  }
  for (const s of stones) add.flat(s, H);
  // a little cairn of pebbles on the last stone, the jetty's marker
  {
    const l = stones[stones.length - 1];
    const cx = l.x + px * 0.42 - fx * 0.12, cz = l.z + pz * 0.42 - fz * 0.12;
    add.cairn(cx, cz, l.y + 0.02);
  }
  const surf = (x, z) => {
    let best = null;
    for (const s of stones) {
      const dx = x - s.x, dz = z - s.z;
      const lx = dx * Math.cos(s.ry) - dz * Math.sin(s.ry), lz = dx * Math.sin(s.ry) + dz * Math.cos(s.ry);
      const e = Math.hypot(lx / (s.rx + 0.08), lz / (s.rz + 0.14));
      if (e < 1) {
        const y = s.y + 0.02 * (1 - e * e);
        if (best === null || y > best) best = y;
      }
    }
    return best;
  };
  return { stones, surf };
}

/** both docks' meshes, surfaces and solids. Returns { group, surfaces: [fn], solidAt(x, z), tris } */
export function buildDocks(docks, H) {
  const rng = new Rng(8123);
  const chipPos = [], chipCol = [], chipIdx = [];
  const stonePos = [], stoneCol = [], stoneIdx = [];
  const solids = []; // { x, z, r, top }
  const push = (P, C, I, verts, cols, tris) => {
    const o = P.length / 3;
    for (const v of verts) P.push(v[0], v[1], v[2]);
    for (const c of cols) C.push(c[0], c[1], c[2]);
    for (const t of tris) I.push(o + t[0], o + t[1], o + t[2]);
  };
  // an irregular closed outline (n points) round (0, 0) with half sizes hx, hz
  const outline = (n, hx, hz, seed, jag) => {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const k = 1 + (vnoise(Math.cos(a) * 1.6 + seed, Math.sin(a) * 1.6, 821) - 0.5) * jag;
      // a squarish slab (superellipse) for chips, an oval for pebbles
      const c = Math.cos(a), s = Math.sin(a);
      const pw = jag > 0.3 ? 0.45 : 1;
      pts.push([Math.sign(c) * Math.pow(Math.abs(c), pw) * hx * k, Math.sign(s) * Math.pow(Math.abs(s), pw) * hz * k]);
    }
    return pts;
  };
  /** a slab: top face at y, thickness th (sides and bottom), rotated by yaw at (x, z); light per part */
  const slab = (P, C, I, x, z, y, yaw, pts, th, topLight, sideLight, topBlend, sideBlend, dome = 0, seed = 0) => {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const W = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
    const n = pts.length;
    const verts = [], cols = [], tris = [];
    // top: a fan from the centre (domed a little), with grain light in streaks along the chip
    const [cx, cz] = W(0, 0);
    verts.push([cx, y + dome, cz]);
    cols.push([0.5 + topLight, topBlend, 0]);
    for (let i = 0; i < n; i++) {
      const [lx, lz] = pts[i];
      const [wx, wz] = W(lx, lz);
      verts.push([wx, y - 0.01 + (hash2(i, seed, 823) - 0.5) * 0.02, wz]);
      cols.push([0.5 + topLight - 0.05 + (hash2(i, seed + 1, 825) - 0.5) * 0.12, topBlend, 0]);
    }
    for (let i = 0; i < n; i++) tris.push([0, 1 + ((i + 1) % n), 1 + i]);
    // sides: down to the bottom ring, a little drawn in (rounded edge)
    const b0 = verts.length;
    for (let i = 0; i < n; i++) {
      const [lx, lz] = pts[i];
      const [wx, wz] = W(lx, lz);
      verts.push([wx, y - 0.01, wz]);
      cols.push([0.5 + sideLight, sideBlend, 0]);
      const [bx, bz] = W(lx * 0.9, lz * 0.9);
      verts.push([bx, y - th, bz]);
      cols.push([0.5 + sideLight - 0.1, sideBlend, 0]);
    }
    for (let i = 0; i < n; i++) {
      const a = b0 + i * 2, b = b0 + ((i + 1) % n) * 2;
      tris.push([a, b, a + 1], [b, b + 1, a + 1]);
    }
    push(P, C, I, verts, cols, tris);
  };
  const add = {
    chip(c, yaw) {
      const pts = outline(14, c.w * 0.5, c.len * 0.5, c.seed, 0.4);
      // the chip's top: the pale inner face (ramp twater.chip); its edge: the furrowed outer bark (ramp2 twater.bark)
      slab(chipPos, chipCol, chipIdx, c.x, c.z, c.y, yaw, pts, 0.13, c.tone ?? 0, -0.05, 0, 1, 0.025, c.seed);
    },
    pier(p, topY) {
      // two flat pebbles stacked, the lower one wider, down into the water
      for (let k = 0; k < 2; k++) {
        const r = p.r * (k ? 1.25 : 1);
        const y = topY - k * 0.24;
        const pts = outline(12, r, r * 0.85, p.x * 3 + k, 0.2);
        slab(stonePos, stoneCol, stoneIdx, p.x, p.z, y, rng.float(0, TAU), pts, 0.26, 0.02 - k * 0.12, -0.12 - k * 0.1, 0, 0, 0.03, k);
      }
      solids.push({ x: p.x, z: p.z, r: p.r * 1.2, top: topY });
    },
    post(x, z, y0, y1, r, lean) {
      // a twig stuck upright in the mud: six-sided, tapering, a cut top a shade paler, leaning a little
      const n = 6, segs = 4;
      const verts = [], cols = [], tris = [];
      for (let k = 0; k <= segs; k++) {
        const f = k / segs;
        const y = lerp(y0, y1, f);
        const rr = r * (1 - 0.25 * f);
        const ox = lean * f, oz = lean * 0.5 * f;
        for (let j = 0; j < n; j++) {
          const a = (j / n) * TAU + k * 0.2;
          verts.push([x + ox + Math.cos(a) * rr, y, z + oz + Math.sin(a) * rr]);
          cols.push([0.5 - 0.04 + (hash2(j, k, 827) - 0.5) * 0.12, 1, 0]);
        }
      }
      for (let k = 0; k < segs; k++) {
        for (let j = 0; j < n; j++) {
          const a0 = k * n + j, b0 = k * n + ((j + 1) % n);
          tris.push([a0, b0, a0 + n], [b0, b0 + n, a0 + n]);
        }
      }
      const c0 = verts.length;
      verts.push([x + lean, y1 + 0.02, z + lean * 0.5]);
      cols.push([0.5 + 0.12, 0, 0]);
      for (let j = 0; j < n; j++) tris.push([c0, segs * n + ((j + 1) % n), segs * n + j]);
      push(chipPos, chipCol, chipIdx, verts, cols, tris);
    },
    cairn(x, z, y) {
      // three pebbles stacked, smaller up
      let yy = y;
      for (let k = 0; k < 3; k++) {
        const r = 0.2 - k * 0.05;
        const pts = outline(10, r, r * 0.8, x * 5 + k, 0.2);
        slab(stonePos, stoneCol, stoneIdx, x + (k - 1) * 0.02, z, yy + r * 0.7, k * 1.3, pts, r * 0.7, 0.06 - k * 0.04, -0.08, k === 1 ? 1 : 0, k === 1 ? 1 : 0, r * 0.25, k);
        yy += r * 0.65;
      }
    },
    flat(s, Hf) {
      const pts = outline(18, s.rx, s.rz, s.seed, 0.14);
      // flat pebbles: a domed top, thick enough to reach down into the shallows or the moss
      const ground = Hf(s.x, s.z);
      const th = Math.max(0.28, s.y - ground + 0.2);
      slab(stonePos, stoneCol, stoneIdx, s.x, s.z, s.y + 0.02, s.ry, pts, th, -0.04 + (s.tone ?? 0), -0.16, s.warm ? 0.6 : 0, s.warm ? 0.6 : 0, 0.05, s.seed);
      solids.push({ x: s.x, z: s.z, r: Math.min(s.rx, s.rz) * 0.95, top: s.y });
    },
  };
  const parts = [];
  for (const d of docks) {
    if (d.name === 'east') parts.push({ d, ...barkLanding(d, H, rng, add) });
    else parts.push({ d, ...pebbleJetty(d, H, rng, add) });
  }
  const group = new THREE.Group();
  group.name = 'water:docks';
  const mk = (P, C, I, mat, name) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.layers.enable(LAYER_SHADOW);
    group.add(m);
    return I.length / 3;
  };
  const chipMat = makeVaryingMaterial({ ramp: 'twater.chip', ramp2: 'twater.bark', grain: 0.8, mottle: 0.4, pattern: 'streaks', patternSize: [0.22, 0.9], patternAmt: 0.6, speckle: 1.1, outline: 0.8, sunK: 0.55, skyK: 0.25 });
  const stoneMat = makeVaryingMaterial({ ramp: 'twater.flat', ramp2: 'twater.pebble', grain: 0.9, mottle: 0.55, mottleScale: 2.6, speckle: 1.3, outline: 0.8, sunK: 0.55, skyK: 0.25, lift: 0.02 });
  let tris = 0;
  tris += mk(chipPos, chipCol, chipIdx, chipMat, 'water:dockChips');
  tris += mk(stonePos, stoneCol, stoneIdx, stoneMat, 'water:dockStones');
  const solidAt = (x, z) => {
    let best = null;
    for (const s of solids) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < s.r) best = Math.max(best ?? -Infinity, s.top);
    }
    return best;
  };
  return { group, parts, surfaces: parts.map((p) => p.surf), solids, solidAt, tris };
}
