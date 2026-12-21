// The Ashmaw camp (the anthill, dark; STORY-gloam section 4 and beat 6). The mound is the camp's floor and its
// high seat: the banner stands on its top, the rib cage hangs from a gibbet on its flank. Round it a wall of
// sharpened stakes with one gate where the trail comes in (the far side is the clod's rim: no wall is needed there).
// Inside: the fire and its spit, the chopping block, bedrolls, loot, skull pikes, hanged things.

const TAU = Math.PI * 2;

export function buildCamp(ctx, K, S) {
  const { layout: L } = ctx;
  const H = K.H;
  const A = L.SITES.anthill;
  const C = [A.x - 1.7, A.z + 0.4], R = 7.0; // the wall's circle

  // ---- the gate: where the trail from the hamlet crosses the wall ----
  const trail = L.PATHS.find((p) => p.name === 'hamlet-anthill');
  let gate = [C[0] - R, C[1]];
  if (trail) {
    let best = 1e9;
    for (let i = 0; i < trail.pts.length - 1; i++) {
      for (let k = 0; k <= 20; k++) {
        const x = trail.pts[i][0] + ((trail.pts[i + 1][0] - trail.pts[i][0]) * k) / 20, z = trail.pts[i][1] + ((trail.pts[i + 1][1] - trail.pts[i][1]) * k) / 20;
        const e = Math.abs(Math.hypot(x - C[0], z - C[1]) - R);
        if (e < best) (best = e), (gate = [x, z]);
      }
    }
  }
  const ring = [];
  for (let i = 0; i <= 72; i++) ring.push([C[0] + Math.cos((i / 72) * TAU) * R, C[1] + Math.sin((i / 72) * TAU) * R]);
  S.stakeWall(ring, { h: 2.1, centre: C, gaps: [[gate[0], gate[1], 1.55]] });
  // the gate's posts: two tall stakes with skulls, a bar of bones between them overhead
  const ga = Math.atan2(gate[1] - C[1], gate[0] - C[0]);
  const gp = [-1, 1].map((s) => [C[0] + Math.cos(ga + (s * 1.75) / R) * R, C[1] + Math.sin(ga + (s * 1.75) / R) * R]);
  for (const [x, z] of gp) S.skullPike(x, z, { h: 3.1, horns: true, s: 1.25 });

  // ---- the floor: trampled and ashy ----
  S.ashFloor(C[0] - 1.6, C[1] + 0.9, 4.9, { sx: 1, sz: 0.92 });
  S.ashFloor(gate[0] + 0.6, gate[1], 1.9, { light: -0.05 });

  // ---- the fire, with a kill on the spit: the hottest thing in the picture ----
  const fire = S.fire({ id: 'campfire', x: A.x - 4.4, z: A.z + 3.2, r: 0.6, spit: true, spitRy: 0.75, light: { radius: 11, intensity: 2.2 } });

  // ---- the chopping block, and what it is for ----
  const bx = A.x - 6.3, bz = A.z + 1.9;
  S.choppingBlock(bx, bz, { ry: 0.5 });
  S.bloodPool(bx + 0.2, bz + 0.3, 0.95);
  S.bonePile(bx - 0.9, bz + 1.1, { r: 0.7, n: 8, skulls: 2, ribs: 1, bloody: 0.7 });
  S.dragMark(gate[0] + 1.2, gate[1] + 0.5, bx + 0.6, bz - 0.4, 0.5);
  S.carcass(bx + 1.0, bz - 0.2, { y: H(bx + 1.0, bz - 0.2) + 0.32, rz: Math.PI / 2 - 0.1, ry: 0.4, l: 0.9 });

  // ---- bedrolls round the fire, loot by the mound's foot ----
  S.bedroll(A.x - 5.7, A.z + 5.3, { ry: 0.9 });
  S.bedroll(A.x - 3.2, A.z + 5.6, { ry: -0.3 });
  S.bedroll(A.x - 1.9, A.z + 4.2, { ry: -1.1 });
  S.lootSack(A.x - 2.9, A.z - 3.2);
  S.lootSack(A.x - 2.1, A.z - 3.8, { s: 1.2 });
  S.lootSack(A.x - 3.6, A.z - 4.0, { spill: true });
  S.helm(A.x - 4.4, A.z - 3.3, { kind: 'warden', rust: 0.1 });
  S.spear(A.x - 1.6, A.z - 4.4, { lean: 0.5 });
  S.spear(A.x - 1.3, A.z - 4.2, { lean: 0.42, ry: 0.4 });

  // ---- skull pikes: along the wall inside, and up the mound ----
  for (const [dx, dz, o] of [[-5.2, -5.2, {}], [0.6, -5.6, { horns: true }], [-7.6, 4.6, {}], [1.5, 1.5, { h: 2.0 }], [-1.2, 1.9, { h: 1.9, horns: true }]]) S.skullPike(A.x + dx, A.z + dz, o);

  // ---- the banner on the mound's top ----
  const banner = S.banner({ id: 'banner', x: A.x + 0.2, z: A.z - 0.3, h: 4.8, ry: Math.PI / 4 });

  // ---- the rib cage, hung from a gibbet on the mound's flank over the camp floor ----
  const gx = A.x - 1.1, gz = A.z + 1.7;
  const gib = S.gibbet(gx, gz, { h: 4.3, arm: 2.0, ry: -1.15 });
  const cage = S.cage({ id: 'cage', from: gib.tip, rope: 1.0, ry: 2.4 });
  const under = cage.group.position;
  S.bonePile(under.x + 0.3, under.z + 0.5, { r: 0.6, n: 5, skulls: 1, ribs: 0 });

  // ---- hanged things, by the wall ----
  S.hanged(A.x + 2.6, A.z - 3.6, { ry: -2.2, h: 3.5 });
  S.hanged(A.x - 6.6, A.z - 3.4, { ry: 0.9, h: 3.2, l: 1.0 });

  // ---- dead thorn and old bones outside the wall ----
  for (const [dx, dz, s] of [[-10.4, 2.6, 1.1], [-9.6, -4.0, 1.3], [-4.2, -8.4, 1.0], [-6.0, 8.8, 1.2]]) {
    const [x, z] = K.clear(A.x + dx, A.z + dz, 1.3);
    if (L.edgeDist(x, z) > 2) S.thorn(x, z, { s });
  }
  S.bonePile(...K.clear(gate[0] - 2.2, gate[1] + 2.0, 1.0), { r: 0.7, n: 6, skulls: 1, ribs: 1 });

  afterSkarn(ctx, K, [fire], [banner]);
  return { fire, banner, cage, gate, centre: C, radius: R };
}

/**
 * (fixer C, critic finding 15) Once Skarn is dead the Ashmaw fires go out (a few faint embers, no flame, no light) and
 * their banners are down. Only while the story runs: free play and a quiet load keep them burning. Holds after a load
 * (story.passed('camp'), or his flag while the camp beat is still on), and a new game (the story's 'reset') lights
 * them again and stands the banners up. Used by the camp here and by the outpost on the east land (eastland.js).
 */
export function afterSkarn(ctx, K, fires, banners) {
  fires = fires.filter(Boolean);
  banners = banners.filter(Boolean);
  for (const b of banners) {
    // where the cloth hangs, so a new game can stand it up again
    const c = b.cloth;
    if (!c || b.raise) continue;
    const p = c.position.clone(), r = c.rotation.clone();
    b.raise = () => {
      if (!b.fallen) return false;
      b.fallen = false;
      c.position.copy(p);
      c.rotation.copy(r);
      return true;
    };
  }
  const story = () => ctx.modules?.story || null;
  const S = { out: false, felled: [], poll: 0, ember: 0 };
  const EMBER = { color: K.COL.ember, speed: 0.08, up: 0.35, life: 1.1, gravity: -0.2, glow: 0.35, spread: 0.3, drag: 0.4 };
  const douse = () => {
    if (S.out) return;
    S.out = true;
    for (const f of fires) {
      if (!f.lit()) continue;
      f.set(false);
      f.dousedAfterSkarn = true;
      K.burst(f.x, f.y, f.z, 10, { color: K.COL.ash, speed: 0.5, up: 1.4, life: 1.6, gravity: -0.4, spread: 0.35 });
    }
    for (const b of banners) {
      if (b.fallen) continue;
      b.fall();
      S.felled.push(b);
    }
  };
  const relight = () => {
    if (!S.out) return;
    S.out = false;
    for (const f of fires) {
      if (!f.dousedAfterSkarn) continue;
      f.dousedAfterSkarn = false;
      f.set(true);
    }
    // the banners Skarn's death brought down (the story's own fall included) stand again
    for (const b of banners) if (b.fallen && (S.felled.includes(b) || S.storyFelled)) b.raise?.();
    S.felled.length = 0;
    S.storyFelled = false;
  };
  const skarnDown = () => {
    const s = story();
    if (!s?.running) return false;
    if (s.passed('camp')) return true;
    return s.beat === 'camp' && !!s.state?.f?.skarn;
  };
  ctx.world.on((type, d) => {
    if (!d) return;
    const s = story();
    if (type === 'story' && d.what === 'reset') relight();
    else if (!s?.running) return;
    else if ((type === 'boss' && d.id === 'skarn' && d.what === 'death') || (type === 'story' && d.what === 'banner')) {
      S.storyFelled = true;
      douse();
    }
  });
  K.dyn.push({
    update(dt) {
      S.poll -= dt;
      if (S.poll <= 0) {
        S.poll = 1;
        if (!S.out && skarnDown()) {
          S.storyFelled = true;
          douse();
        }
      }
      // a few embers still breathe in the ash
      if (!S.out) return;
      S.ember -= dt;
      if (S.ember > 0) return;
      S.ember = 0.5 + K.rnd() * 0.7;
      for (const f of fires) if (f.dousedAfterSkarn) K.burst(f.x, f.y - 0.42, f.z, 1, EMBER);
    },
  });
  return S;
}
