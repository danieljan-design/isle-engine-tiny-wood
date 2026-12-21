// The Black Mere (the puddle, dark; STORY-gloam section 4 and beat 3): stepping stones from the shore out to Old
// Toad's pebble (walkable; the story may keep them under until he tells: stones.set(false)), drowned helms, bones and
// spears in the shallows, dead black reeds along the shore, and the husk of a warden on the pebble (c7, lying).

const TAU = Math.PI * 2;

export function buildMere(ctx, K, S) {
  const { world, layout: L } = ctx;
  const H = K.H;
  const PD = L.PUDDLE, TR = L.SITES.toadRock;
  const depth = (x, z) => L.waterDepthAt(x, z);
  const rng = S.rng;

  // ---- the stepping stones: from the pebble to the nearest shore on the camera's side (south and east) ----
  let best = null;
  for (let deg = -20; deg <= 160; deg += 4) {
    const dx = Math.cos((deg * Math.PI) / 180), dz = Math.sin((deg * Math.PI) / 180);
    for (let r = TR.r; r < 16; r += 0.15) {
      const x = TR.x + dx * r, z = TR.z + dz * r;
      if (depth(x, z) <= 0.02 && L.walkable(x, z)) {
        if (!best || r < best.r) best = { r, dx, dz };
        break;
      }
    }
  }
  const stones = [];
  // (final critic 9: 6 cm lower. At 0.17 over the water the step back up from the shallows was 0.48 m and her most
  // is 0.45, so a slip off the first stones meant wading back to the shore. The stone at the pebble's foot stays a
  // step higher (top0), or the lower stones would leave 0.45 m up onto the pebble's rim)
  const top = PD.level + 0.11, top0 = top + 0.22;
  if (best) {
    const r0 = TR.r - 0.55, r1 = best.r + 0.35, n = Math.ceil((r1 - r0) / 0.98);
    const px = -best.dz, pz = best.dx;
    for (let i = 0; i <= n; i++) {
      const r = r0 + ((r1 - r0) * i) / n;
      // a little off the line, each to its own side, never so far that a step misses
      const j = i === 0 || i === n ? 0 : (i % 2 ? 1 : -1) * rng.float(0.08, 0.2);
      stones.push({ x: TR.x + best.dx * r + px * j, z: TR.z + best.dz * r + pz * j, r: rng.float(0.6, 0.7), top: i === 0 ? top0 : top });
    }
  }
  // the stones are a site of their own, so they can go under and come up
  const SS = K.site('mere-stones');
  for (const s of stones) SS.stone(s.x, s.z, { r: s.r * 1.1, top: s.top + 0.02, light: -0.1 - (stones.indexOf(s) % 3) * 0.05 });
  SS.build();
  const st = {
    list: stones, shown: true, top, shore: best ? [TR.x + best.dx * (best.r + 0.4), TR.z + best.dz * (best.r + 0.4)] : null,
    /** up (true) or under (false): under, they cannot be walked on. Returns the state. */
    set(on, seconds = 2.2) {
      on = !!on;
      if (on === st.shown) return on;
      st.shown = on;
      const g = SS.group;
      const from = g.position.y, to = on ? 0 : -0.75;
      let t = 0;
      g.visible = true;
      K.run((dt) => {
        t += dt / Math.max(0.01, seconds);
        const e = Math.min(1, t);
        g.position.y = from + (to - from) * e * e * (3 - 2 * e);
        if (e >= 1 && !on) g.visible = false;
        return e < 1;
      });
      if (on) for (const s of stones) K.burst(s.x, top, s.z, 5, { color: K.COL.silk, speed: 0.9, up: 1.2, life: 0.7, gravity: 6 });
      K.emit('stones', on ? 'rise' : 'sink', {});
      return on;
    },
  };
  const surface = (x, z) => {
    if (!st.shown) return null;
    // (the final round) each stone has a skirt just under the water, 0.2 m below its top and 0.22 m wide: she wades
    // to 0.4 m deep, so from the deepest shallows the top alone is still 0.51 m up; by the skirt it is two easy steps
    let skirt = null;
    for (let i = 0; i < stones.length; i++) {
      const s = stones[i];
      const dx = x - s.x, dz = z - s.z, d2 = dx * dx + dz * dz;
      if (d2 < (s.r + 0.08) * (s.r + 0.08)) return s.top;
      if (d2 < (s.r + 0.3) * (s.r + 0.3) && (skirt === null || s.top - 0.2 > skirt)) skirt = s.top - 0.2;
    }
    return skirt;
  };
  world.addSurface(surface, 'stone');

  // ---- the drowned: helms, ribs, skulls and spears in the shallows, most near where the stones leave the shore ----
  const shallows = [];
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * TAU;
    // march in from the bank until the water is a hand deep
    for (let k = 1.25; k > 0.6; k -= 0.01) {
      const lx = Math.cos(a) * PD.rx * k, lz = Math.sin(a) * PD.rz * k;
      const x = PD.x + lx * Math.cos(PD.ry) + lz * Math.sin(PD.ry), z = PD.z - lx * Math.sin(PD.ry) + lz * Math.cos(PD.ry);
      const d = depth(x, z);
      if (d > 0.07) {
        if (d < 0.3 && L.edgeDist(x, z) > 3) shallows.push({ x, z, d, a });
        break;
      }
    }
  }
  const near = (p) => (st.shore ? Math.hypot(p.x - st.shore[0], p.z - st.shore[1]) : 99);
  // not in the docks' way, not on the stones
  const clear = shallows.filter((p) => Math.hypot(p.x - L.SITES.dockE.x, p.z - L.SITES.dockE.z) > 3.2 && Math.hypot(p.x - L.SITES.dockW.x, p.z - L.SITES.dockW.z) > 3.2 && near(p) > 1.6);
  const pick = clear.filter((p, i) => near(p) < 9 || i % 4 === 0);
  let n = 0;
  for (const p of pick) {
    // resting in the shallows, the top of each out of the water
    const y = Math.max(H(p.x, p.z), PD.level - 0.14);
    const kind = n % 5;
    if (kind === 0) S.helm(p.x, p.z, { y: y + 0.04, kind: n % 2 ? 'orc' : 'warden', rust: 0.7, s: 1.6 });
    else if (kind === 1) S.ribCage(p.x, p.z, { y: y + 0.02, s: 1.7, rz: rng.float(-0.5, 0.5) });
    else if (kind === 2) S.spear(p.x, p.z, { y, lean: rng.float(0.2, 0.6), broken: n % 2 === 0, rust: 0.9 });
    else if (kind === 3) S.skull(p.x, p.z, { y: y + 0.02, s: 1.6, rz: rng.float(-0.6, 0.6) });
    else S.bone(p.x, p.z, { y: y + 0.06, l: 0.8, r: 0.05 });
    n++;
  }

  // ---- dead reeds, black, in clumps along the bank ----
  let reeds = 0;
  for (let i = 0; i < clear.length; i += 3) {
    const p = clear[i];
    if (near(p) < 2.4) continue;
    S.deadReeds(p.x, p.z, { n: 6 + (i % 4), h: 2.4, r: 0.55 });
    reeds++;
  }

  // ---- the husk on the pebble: a warden, too late ----
  const hx = TR.x + 0.9, hz = TR.z - 0.7;
  const py = world.standHeight ? world.standHeight(hx, hz, 5) : H(hx, hz);
  const c7 = S.cocoon({ id: 'c7', from: [hx, py, hz], len: 1.8, kind: 'bloody', holds: 'husk', lying: true, ry: 2.2, onStructure: true });

  // bones where the stones meet the shore, a drag mark down into the water
  if (st.shore) {
    S.bonePile(...K.clear(st.shore[0] + best.dx * 1.6 + 1.0, st.shore[1] + best.dz * 1.6, 0.8), { r: 0.7, n: 6, skulls: 1, ribs: 1 });
    S.dragMark(st.shore[0] + best.dx * 3.2 - 1.2, st.shore[1] + best.dz * 3.2, st.shore[0] - 0.9, st.shore[1] - 0.2, 0.4);
  }

  return { stones: st, c7, drowned: n, reeds };
}
