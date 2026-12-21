// The Moon Ring (the fairy ring, dark; STORY-gloam section 4): four small warden graves round it (a carved stake,
// a helm, a bow). Near it the giant puffball (the Easter egg's: burst() throws a spore cloud). And the four orc
// totems round the heart (the fifth is the fallen tower's): shoot the skull off each.

const TAU = Math.PI * 2;

export function buildRing(ctx, K, S) {
  const { layout: L } = ctx;
  const R = L.SITES.fairyRing;

  // ---- the graves: outside the ring of caps, each facing in ----
  const graves = [];
  [35, 128, 215, 305].forEach((deg, i) => {
    const a = (deg * Math.PI) / 180;
    const [x, z] = K.clear(R.x + Math.cos(a) * (R.r + 1.9), R.z + Math.sin(a) * (R.r + 1.9), 0.9);
    // the stake's face looks at the ring's middle; the mound lies behind it
    const ry = Math.atan2(R.x - x, R.z - z);
    S.grave(x, z, { ry, helm: true, bow: i !== 2, tilt: (i % 2 ? 1 : -1) * 0.06 });
    graves.push({ x, z, ry });
  });

  // ---- the giant puffball, a little way off towards the stump ----
  // (clear of the trails and of the stump's root ramp, which K.clear does not know)
  const [px, pz] = K.clear(R.x - 1.6, R.z - 5.5, 1.8);
  const puffball = S.puffball({ id: 'puffball', x: px, z: pz, r: 1.25 });

  return { graves, puffball };
}

/** the four totems round the heart (ids totem.camp, totem.mere, totem.bridge, totem.ferns) */
export function buildTotems(ctx, K, S) {
  const { layout: L } = ctx;
  const A = L.SITES.anthill;
  const spots = [
    ['totem.camp', A.x - 10.6, A.z - 1.6, 2.2], // on the trail to the camp's gate
    ['totem.mere', 2.6, 14.2, 0.6], // by the mere's east landing
    ['totem.bridge', 3.9, -16.0, 0.9], // on the trail north to the twig bridge
    ['totem.ferns', -27.4, -6.4, 2.6], // on the trail west to the Shroud
  ];
  const out = [];
  for (const [id, x0, z0, ry] of spots) {
    const [x, z] = K.clear(x0, z0, 0.9);
    out.push(S.totem({ id, x, z, ry }));
    S.bone(x + 0.5, z + 0.3);
    S.skull(x - 0.45, z + 0.4, { s: 0.9, rz: 0.6 });
  }
  return out;
}
