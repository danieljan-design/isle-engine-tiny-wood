// Tiny Wood's own light keys (look round 3, Dec 4 2026: docs/tinywood/LOOK-round-3.md).
//
// Daniel asked for a dark fantasy gloom, but with the polish. The gloom is carried by contrast, not by a low, even
// frame: most of the floor stays in a deep shade, and the light that gets through is strong and coloured. Until this
// round the wood used the island's keys (made for an open farm: sun and shade within 10% of each other all day) times
// the gloom's multipliers, so dawn, day and dusk were one picture and the day shade was as dark as the night's.
//
// Each row is one hour's light. The first block is what env reads (engine/env.js setSceneKeys: the final tints, no
// multipliers on top), the second is the wood's own (sampled by woodKey below and used in sky.js):
//   sun, shade   the sun's tint on lit faces and the shade's tint (linear multipliers on the ramp colour)
//   sunAmt, sky  how far the sun and the sky light move a surface up its ramp
//   gain         the land-only gain on sunlit faces (material uLitGain): the flecks, pools and shafts
//   share        how closed the canopy is (1.5 closed: flecks and beams only; under 1 the blotches open and patches of
//                the floor are lit). The low sun at 18 h gets in under the leaves: the one hour the floor opens up
//   flecks, coins  the small flecks' and the sun coins' share
//   sea          the tint the cloud sea takes (its middle: the sea reads the sun's and the shade's tints, and its
//                gain is set so their mean lands here; this keeps it off the land's strong gold and deep shade)
//   warm         how much of the hour's sunrise or sunset colour the sea's tops take
//
// The numbers chosen where Ember Forge's bar fights the gloom (hamlet view x 17, z 11, ppu 15):
//   day mean 0.27 to 0.31 (Ember Forge 0.33 to 0.42), p90 0.50 or more, p10 0.15 or less, lit against shade 3 to 1;
//   golden dusk: a fifth or more of the frame gold, the shade violet-teal; dusk between the two;
//   night 0.17 to 0.20 unlit, a blue moon in flecks, no tone over a third of the frame.
// Change a row here to move an hour. sky.off.keys = true gives the Nov 30 gloom back for an A/B check.
// (look round 3 fixer 3, Dec 7) every row also carries `grade` (env's: an sRGB multiply on the whole frame, the
// hour's hue at thumbnail size) and `deep` (r, g, b, k: the far side of the view and what lies far under it take this
// linear multiply at strength k, the wood composite's uWdDeep), so a wide frame has a near, a far and a deep tone and
// the five hours differ by hue and by where the light falls, not by brightness alone. Night: a blue-black shade (it
// was teal), the moon in cold steel-blue flecks (deeper and more saturated than the lanterns' pale silver), a deep
// blue far distance and sea.
const NIGHT = {
  sun: [0.62, 0.88, 1.9], shade: [0.17, 0.285, 0.58], sunAmt: 0.6, sky: 0.82, stars: 1, lamps: 1, grade: [0.94, 0.98, 1.06], sat: 0.94, toe: '#0b1123', knee: 0.6, ink: 0.6,
  gain: 1.8, share: 0.98, flecks: 1.0, coins: 0.7, sea: [0.42, 0.52, 0.76], warm: 0, deep: [0.52, 0.58, 0.84, 1],
};
export const WOOD_KEYS = [
  { h: 0.0, ...NIGHT },
  { h: 4.6, ...NIGHT },
  // first light: a cold rose-grey shade, a little pale pink sun under the leaves
  { h: 5.6, sun: [1.2, 0.92, 0.86], shade: [0.42, 0.42, 0.62], sunAmt: 0.7, sky: 0.86, lamps: 0.7, grade: [1.0, 0.95, 1.04], sat: 0.94, toe: '#101a24', knee: 0.58, ink: 0.75, gain: 1.2, share: 1.0, flecks: 0.9, coins: 0.55, sea: [0.86, 0.72, 0.74], warm: 0.8, deep: [0.6, 0.56, 0.8, 0.8] },
  // dawn (the HUD's 6.5): the low sun comes in sideways, pale gold on a rose and lilac shade, mist in the grass, the far
  // wood a cool lilac
  { h: 6.6, sun: [1.66, 1.2, 0.9], shade: [0.52, 0.48, 0.7], sunAmt: 0.95, sky: 0.96, lamps: 0.42, grade: [1.05, 0.96, 1.0], sat: 0.98, toe: '#14181f', knee: 0.64, ink: 0.92, gain: 1.35, share: 0.9, flecks: 0.95, coins: 0.6, sea: [1.12, 0.9, 0.86], warm: 0.9, deep: [0.78, 0.68, 0.86, 0.75] },
  // morning: a cool grey-green half-light, lemon flecks, the shafts at their strongest
  { h: 8.6, sun: [1.5, 1.36, 0.9], shade: [0.4, 0.57, 0.58], sunAmt: 1, sky: 0.97, lamps: 0, grade: [0.98, 1.0, 0.99], sat: 1.02, toe: '#10201a', knee: 0.7, ink: 1, gain: 1.7, share: 1.45, flecks: 1.0, coins: 0.66, sea: [0.98, 0.99, 0.94], warm: 0, deep: [0.8, 0.88, 0.9, 0.5] },
  // midday: the canopy closed, the shade a deep grey-green, small hot flecks of gold; the far wood a grey haze
  { h: 12.5, sun: [1.55, 1.32, 0.8], shade: [0.38, 0.55, 0.53], sunAmt: 1, sky: 0.96, lamps: 0, grade: [0.97, 1.0, 0.97], sat: 0.98, toe: '#0e1c18', knee: 0.72, ink: 1, gain: 1.82, share: 1.55, flecks: 1.0, coins: 0.7, sea: [0.92, 0.96, 0.98], warm: 0, deep: [0.8, 0.86, 0.86, 0.55] },
  // afternoon (the HUD's Day, 15.5): the same grey half-light, the flecks a step warmer
  { h: 16.0, sun: [1.66, 1.28, 0.72], shade: [0.39, 0.54, 0.54], sunAmt: 1, sky: 0.96, lamps: 0, grade: [0.97, 1.0, 0.97], sat: 0.98, toe: '#0e1c18', knee: 0.72, ink: 1, gain: 1.9, share: 1.55, flecks: 1.0, coins: 0.7, sea: [0.94, 0.95, 0.94], warm: 0.1, deep: [0.8, 0.86, 0.86, 0.55] },
  // golden dusk: the sun gets in under the leaves; big gold patches on a violet-teal shade, the far wood plum
  { h: 18.0, sun: [1.95, 1.3, 0.5], shade: [0.42, 0.44, 0.74], sunAmt: 1.05, sky: 0.98, lamps: 0.42, grade: [1.07, 0.99, 0.86], sat: 1.1, toe: '#141a24', knee: 0.7, ink: 0.95, gain: 1.5, share: 0.62, flecks: 1.0, coins: 0.7, sea: [1.5, 1.04, 0.66], warm: 1, deep: [0.86, 0.66, 0.8, 0.6] },
  // dusk (the HUD's 19.0): the last embers of it, rose on plum, the lanterns on, the far wood going violet
  { h: 19.3, sun: [1.7, 0.8, 0.6], shade: [0.38, 0.32, 0.64], sunAmt: 0.9, sky: 0.9, stars: 0.2, lamps: 0.85, grade: [1.04, 0.9, 1.06], sat: 1.0, toe: '#16122a', knee: 0.62, ink: 0.8, gain: 1.45, share: 0.86, flecks: 0.9, coins: 0.6, sea: [1.1, 0.7, 0.86], warm: 0.9, deep: [0.6, 0.46, 0.82, 0.8] },
  { h: 20.4, ...NIGHT, stars: 0.85, sea: [0.42, 0.5, 0.74] },
  { h: 24.0, ...NIGHT },
];

const FIELDS = ['gain', 'share', 'flecks', 'coins', 'warm'];
const _out = { gain: 1, share: 1.5, flecks: 0.9, coins: 0.55, warm: 0, sea: [1, 1, 1], sun: [1, 1, 1], shade: [1, 1, 1], deep: [1, 1, 1, 0] };
/** the wood's own fields at hour h (eased between rows as env eases its own); reuses one object */
export function woodKey(h) {
  const K = WOOD_KEYS;
  let i = 0;
  while (i < K.length - 2 && K[i + 1].h <= h) i++;
  const a = K[i], b = K[i + 1];
  const t = Math.min(1, Math.max(0, (h - a.h) / (b.h - a.h)));
  const s = t * t * (3 - 2 * t);
  for (const f of FIELDS) _out[f] = a[f] + (b[f] - a[f]) * s;
  for (let c = 0; c < 3; c++) {
    _out.sea[c] = a.sea[c] + (b.sea[c] - a.sea[c]) * s;
    _out.sun[c] = a.sun[c] + (b.sun[c] - a.sun[c]) * s;
    _out.shade[c] = a.shade[c] + (b.shade[c] - a.shade[c]) * s;
  }
  for (let c = 0; c < 4; c++) _out.deep[c] = (a.deep?.[c] ?? (c < 3 ? 1 : 0)) + ((b.deep?.[c] ?? (c < 3 ? 1 : 0)) - (a.deep?.[c] ?? (c < 3 ? 1 : 0))) * s;
  return _out;
}

// the lamp pools' look (engine/material.js uLampLook, uLampWarmC, uLampTone): the pool's warm fill takes the cool
// light's place, six square-root steps, a softer core. The fill is a honey gold: the glow-worm beads keep their green
// (props-lights.js), the pools they throw read as warm islands in the gloom. A call for Daniel: [0.86, 1.0, 0.42]
// here gives the old glow-worm green pools back.
// (the dark rework, Dec 5) `warm` is the elves' silver now: the pools read a pale blue-white (STORY-gloam.md
// section 6, linear about [0.62, 0.8, 1.0]). The honey gold it was: warm: [1.0, 0.86, 0.36]. An orc fire's own colour
// still adds on top of this fill, so a hot light stays hot at its core.
// (look round 3 fixer 2, Dec 7) `hue`: how much each pool's swap takes its own lights' colour instead of `warm` (1:
// a silver lantern's pool silver, an orc fire's orange, a window's hearth gold, the lair's glow-worms green; 0: every
// pool `warm`, as before).
export const LAMP_LOOK = { look: [1.5, 6, 2.3, 1.55], warm: [0.62, 0.8, 1.0], tone: 1.5, sunFloor: 20, hue: 1 };

// The lamp fill (sky-warm.js; R3-L4): a baked wide weak lamp round every lit source, so a lit place lifts the gloom
// round it. gain the whole fill's strength; spread and add its reach (a light's radius times spread, plus add metres);
// kinds each tone's share (fire the hottest: the orcs' fire is the brightest thing in a wide night frame; glow only
// counts inside the lair); band the height band it lights (full within band[0] m of the lights' height, gone by
// band[1], centred band[2] m under them); size the map's texels a side (over the land's disc, about 1 m each);
// rebuild the least seconds between rebuilds (it rebuilds only when a light turns on or off).
export const LAMP_FILL = {
  gain: 0.12, spread: 1.4, add: 1, size: 200, rebuild: 0.25,
  // (final round, Dec 7, finding 8) beacon: the five story beacons (props-lights.js BEACON.tone). Lit, a pool the
  // whole-land view reads as a landmark beside the orc fires; out, their fillOff keeps the old faint ring (1.4 x 0.25)
  kinds: { silver: 1.4, fire: 4, hearth: 0.8, glow: 1, beacon: 9 },
  // a tone's fill colour (linear; else the light's own). The fire's is a deeper orange than its flame's light, so on
  // green moss its fill reads orange (the light's own gold times the moss's green came out olive) and apart from the
  // windows' hearth gold
  colors: { fire: [1.0, 0.32, 0.06], beacon: [0.66, 0.84, 1.0] },
  band: [2.5, 6.0, 1.0],
};

// What each weather does to the hour's light (blended by env's weather weights; at night `night` of it). Under the
// keys the canopy keeps its shade in every weather (the floor stays in the ramps' deep tones); what changes is how
// much sun gets through the gaps (env's grey: none under Overcast, Rain and the Thunderstorm) and these grades:
//   shade   a multiply on the hour's shade tint       sun    on the light through the gaps (Morning mist keeps some)
//   veil    the share of the engine's flat veil and distance fog that stays (a pale wash took every dark)
//   air     glowing air: linear rgb added to the whole picture (fixer 2 wires it; 0 = none)
// Sunny must stay the brightest dry weather by day: Overcast is the same wood with the gold switched off.
// (look round 3 fixer 3, Dec 7) each weather is its own picture by day and by night (R3-W1):
//   grade, gradeN  an sRGB multiply on the whole frame by day and at night (its hue)
//   sat, satN      the saturation's multiply by day and at night
//   air, airN      the air the veil and the distance fog take (linear; null keeps the hour's): Morning mist a pale
//                  glowing green-gold, at night a pale moonlit blue-grey; the storm a near-black slate
//   flat           how much of the canopy's flecks and coins it takes away (Overcast flattens them: no sun, no moon)
//   deep           a multiply on the hour's far tint strength (the storm closes in, the mist hides the far wood)
export const WOOD_WEATHER = {
  night: 0.7,
  clear: { shade: [1, 1, 1], sun: [1, 1, 1], veil: 1, grade: [1, 1, 1], gradeN: [1, 1, 1], sat: 1, satN: 1, flat: 0, deep: 1 },
  // a flat cool silver: no flecks, no gold, the colour drained a little; at night a grey slate with no moon in it
  cloudy: { shade: [0.98, 1.0, 1.08], sun: [1, 1, 1], veil: 0.6, grade: [0.95, 0.99, 1.04], gradeN: [1.03, 0.99, 0.93], sat: 0.78, satN: 0.55, flat: 0.85, deep: 1.1 },
  // darker and wetter: a blue-green, the streaks pale against it
  rain: { shade: [0.78, 0.88, 1.02], sun: [1, 1, 1], veil: 0.35, grade: [0.88, 0.97, 1.0], gradeN: [0.86, 0.96, 1.02], sat: 0.95, satN: 0.88, flat: 0.6, deep: 1.25, air: [0.07, 0.1, 0.11], airN: [0.012, 0.02, 0.03] },
  // near-black slate with a violet cast: the lightning is the light
  storm: { shade: [0.5, 0.56, 0.78], sun: [1, 1, 1], veil: 0.3, grade: [0.8, 0.8, 0.92], gradeN: [0.74, 0.72, 0.88], sat: 0.72, satN: 0.62, flat: 0.8, deep: 1.6, air: [0.03, 0.03, 0.045], airN: [0.006, 0.006, 0.012] },
  // a pale glowing green-gold that eats the far wood; at night a pale moonlit blue-grey glow
  fog: { shade: [1.2, 1.24, 1.14], sun: [1.0, 1.0, 0.96], veil: 1, grade: [1.03, 1.02, 0.93], gradeN: [0.94, 1.0, 1.06], sat: 0.85, satN: 0.75, flat: 0.3, deep: 0.3, air: [0.36, 0.38, 0.26], airN: [0.07, 0.09, 0.12], veilN: 0.2 },
  snow: { shade: [1.0, 1.04, 1.16], sun: [1, 1, 1], veil: 0.8, grade: [1, 1, 1], gradeN: [1, 1, 1], sat: 1, satN: 1, flat: 0, deep: 1 },
};

// (look round 3 fixer 3) the far and the deep (the wood composite's uWdDeep): the far tint comes in from `start` to
// `start + range` (shares of the view's half depth on the ground, past the focus), and on what lies `drop[0]` to
// `drop[0] + drop[1]` metres under the focus (cliffs, the root ball, the cloud sea). The tint and its strength are
// the hour's (WOOD_KEYS `deep`) times the weather's
export const WOOD_DEPTH = { start: 0.2, range: 1.5, drop: [5, 26] };

// (look round 3 fixer 3) the lair (Glowcap Hollow and the cave, the glowcap lobe in the plan): the one place with
// glow-worm green and the end of the game. Darker than the wood round it (a multiply that keeps more of the green than
// of the red and blue, so the green pools stay green and the rest sinks to a green-black), a little glowing green in
// the air, by day and at night; lit surfaces (the caps' glow, the pool, the lantern) keep their own colour. `edge`:
// the mask comes in from edge[0] to edge[1] metres inside the lobe's edge. LAMP_FILL.kinds.glow is the green pools'
// strength (1.8 washed the whole floor green and the caps no longer stood out).
export const WOOD_LAIR = {
  k: 1, edge: [1, 7],
  day: { mul: [0.5, 0.6, 0.56], air: [0.0, 0.0015, 0.0008] },
  night: { mul: [0.34, 0.5, 0.4], air: [0.0, 0.0012, 0.0006] },
};
