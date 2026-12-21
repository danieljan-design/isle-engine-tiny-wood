import { defineRamp } from '../../engine/palette.js';

// Colour ramps for Tiny Wood's ground, the rim's soil cross-section, the root ball, the roots and the pebbles
// (terrain module, prefix `twterrain.`). Dark and cool to light and warm.
//
// The ground ramps follow Homestead's eight-tone layout by light level (terrain-ramps.js there): tones 6-7 sunlit
// ground, tone 5 the penumbra and slopes turned from the sun, tones 3-4 full shade, tones 2-3 moonlit ground. The
// moss has three sibling ramps at about the same value tone for tone (green, olive and the star moss's bright
// yellow-green), so every cushion takes one of them and the carpet reads as many close greens, a little more
// saturated and yellow than Homestead's lawn. The soils (trail, bare, rift) and the sand are close pairs with one
// real step at tone 5.

// ---- the moss carpet --------------------------------------------------------------------------------------------
// (the gloom, Nov 30) the top two tones (the sun's flecks) a little darker and cooler than polish round 1's, so the
// carpet sits back under the canopy; the trail is one tone lighter and warmer, so it holds in overcast and rain
defineRamp('twterrain.moss', {
  spring: ['#15221b', '#17261c', '#1a2a1d', '#2a4425', '#2d4827', '#425f33', '#49693b', '#53713f'],
  summer: ['#14201a', '#16241b', '#19281c', '#294224', '#2c4626', '#405c32', '#466439', '#506c3d'],
  autumn: ['#1d2219', '#22281b', '#272d1d', '#3c4626', '#414b28', '#5b6334', '#5e6a3c', '#687242'],
  winter: ['#222b2b', '#283232', '#2e3836', '#3a4a42', '#3e4e45', '#536257', '#566963', '#61736c'],
});
defineRamp('twterrain.mossOlive', {
  spring: ['#19221b', '#1c261c', '#1f2a1d', '#364426', '#394828', '#526035', '#56653d', '#5f6c42'],
  summer: ['#18201a', '#1b241b', '#1e281c', '#354124', '#384526', '#4f5a33', '#545f3a', '#5d673e'],
  autumn: ['#24221a', '#2a271c', '#302c1e', '#4b4527', '#504a29', '#6c6436', '#6d693e', '#757144'],
  winter: ['#262b29', '#2c3230', '#323834', '#41493f', '#454d43', '#5b6255', '#5d6861', '#67726b'],
});
defineRamp('twterrain.mossLime', {
  spring: ['#16241a', '#19281b', '#1c2c1c', '#314e25', '#345327', '#4e7033', '#557a3a', '#61833f'],
  summer: ['#15221a', '#18261b', '#1b2a1c', '#2f4924', '#324d26', '#4b6832', '#517039', '#5c793d'],
  autumn: ['#22251a', '#282b1b', '#2e311d', '#4b5127', '#51572a', '#6e7536', '#717c3e', '#7c8744'],
  winter: ['#242d2b', '#2a3431', '#303a36', '#3e4d43', '#425146', '#596658', '#5c6c64', '#66776e'],
});
// the mouse trails: packed soil, warm and a little red, a calm path with a fine grain
defineRamp('twterrain.trail', {
  spring: ['#34231a', '#3f2b1f', '#483123', '#4b3526', '#65472f', '#6c4d33', '#705136', '#7b593a'],
  summer: ['#35231a', '#412c1f', '#493223', '#4c3626', '#674830', '#6e4e34', '#725237', '#7d5a3b'],
  autumn: ['#37261b', '#432e20', '#4b3524', '#4e3826', '#694c32', '#705036', '#745439', '#7f5c3d'],
  winter: ['#3a2e27', '#46392e', '#4d4134', '#504437', '#6a5b48', '#71614d', '#766550', '#806d55'],
});
// the anthill: pale tan sand (its grains are pebbles of their own, terrain-rocks.js)
defineRamp('twterrain.sand', {
  summer: ['#2a2019', '#392c21', '#48382a', '#544231', '#594634', '#725b42', '#7c6448', '#836a4d'],
  winter: ['#2f2d2a', '#3d3a35', '#4a4640', '#55504a', '#59544d', '#736d63', '#7e776c', '#857e72'],
});
// bare soil where the moss has worn through: a darker crumbly humus; also the puddle's muddy bed
defineRamp('twterrain.bare', {
  summer: ['#1e1614', '#291e1a', '#32251e', '#392a22', '#3c2d24', '#513d2f', '#574232', '#5c4635'],
  autumn: ['#201815', '#2b201b', '#35281f', '#3c2d23', '#3f3025', '#554131', '#5b4634', '#604a37'],
  winter: ['#252120', '#312b28', '#3a332f', '#413a35', '#443d37', '#5a524a', '#61584f', '#655c53'],
});
// leaf-litter tint under the stump, by the web and in the north: brown-olive (flora lays the leaves themselves)
defineRamp('twterrain.litter', {
  spring: ['#1c1f17', '#252919', '#2e331d', '#383d22', '#3b4024', '#525630', '#5b5e35', '#606338'],
  summer: ['#1e1e16', '#292819', '#33311e', '#3c3a22', '#403d24', '#575230', '#5f5935', '#655d38'],
  autumn: ['#261c15', '#33251a', '#402e1e', '#493523', '#4d3825', '#694d32', '#725437', '#77583a'],
  winter: ['#27221f', '#332d29', '#3d3631', '#453d37', '#48403a', '#5f564e', '#665c54', '#6a6057'],
});
// the rift's walls and floor: dark crumbly soil
defineRamp('twterrain.rift', ['#120d0c', '#181210', '#1f1714', '#251b17', '#281e19', '#382a21', '#3e2e24', '#423126']);

// ---- the rim's cross-section and the root ball -----------------------------------------------------------------
// bands, top to bottom: black humus under the moss, dark crumbly topsoil, a warmer brown loam with stones, a
// reddish clay band, then the root ball's dark soil
defineRamp('twterrain.humus', ['#130e0d', '#1a1311', '#221815', '#2a1e19', '#32241d', '#3a2a21']);
defineRamp('twterrain.topsoil', ['#1c1512', '#271c16', '#32231b', '#3d2b20', '#483326', '#543c2c']);
defineRamp('twterrain.loam', ['#251b15', '#33251b', '#423022', '#513b2a', '#604633', '#6e513b']);
defineRamp('twterrain.clay', ['#2a1a12', '#3a2418', '#4b2f1e', '#5c3a24', '#6b442a', '#784e31']);
defineRamp('twterrain.under', ['#140f0e', '#1b1412', '#231a16', '#2b201a', '#34271f', '#3d2e24']);

// ---- roots, pebbles, small things --------------------------------------------------------------------------------
// the stump's big roots: grey-brown bark (the stump's own is the buildings module's; these sit close to it)
defineRamp('twterrain.root', ['#1a1513', '#271e1a', '#352922', '#44352b', '#544235', '#634f3f', '#705b48']);
// the roots threading the rim's soil and wrapping the root ball: a warm grey-buff, lighter than the soil round them
defineRamp('twterrain.wallRoot', ['#241a17', '#36291f', '#4a3a2b', '#5f4b38', '#735c46', '#836b52', '#8f765c']);
// the thin roots in the soil and hanging under the clod: paler, a little pink-buff (fresh root skin)
defineRamp('twterrain.rootlet', ['#22191a', '#33251f', '#463428', '#5a4434', '#6e5541', '#80654d']);
// moss on the roots and pebbles (ramp2 of their materials): the moss's own hue, six tones
defineRamp('twterrain.mossCap', {
  spring: ['#17271c', '#21391f', '#2f5126', '#41672e', '#557d36', '#66893c'],
  summer: ['#16251b', '#1f361f', '#2c4b25', '#3d612d', '#4f7234', '#5c7c38'],
  autumn: ['#22261a', '#323a1f', '#45502a', '#5a6434', '#6c723c', '#7a7c43'],
  winter: ['#262e2c', '#323d38', '#3f4c43', '#4f5c51', '#5f6b5f', '#6d796b'],
});
// pebble boulders: speckled granite (warm grey), quartz (milky cream-white), flint (blue-grey)
defineRamp('twterrain.granite', ['#242223', '#322f2f', '#423e3c', '#534e4a', '#655f59', '#766f67', '#847c72']);
defineRamp('twterrain.quartz', ['#33302e', '#48433f', '#5e5852', '#746d65', '#888076', '#999084', '#a59b8e']);
defineRamp('twterrain.flint', ['#1f2223', '#2b2f30', '#393e3e', '#484d4c', '#585d5a', '#686c68', '#757875']);
// lichen patches on the pebbles: grey-green and a little ochre
defineRamp('twterrain.lichen', ['#363a2e', '#4a5039', '#5f6745', '#757d51', '#88905c', '#969c64']);
// the anthill's grains
defineRamp('twterrain.grain', ['#30251b', '#463628', '#5d4834', '#735b42', '#866b4f', '#957a5b']);
// in the soil: the worm burrow's dark mouth and the worm, the buried acorn
defineRamp('twterrain.burrow', ['#0c0908', '#120d0c', '#181210', '#1f1714']);
defineRamp('twterrain.worm', ['#3e2323', '#5c3332', '#7a4542', '#985a53', '#b06e64', '#c18275']);
defineRamp('twterrain.acorn', ['#2a1a10', '#3f2715', '#59381b', '#744a22', '#8c5c2a', '#a06d33']);
defineRamp('twterrain.acornCup', ['#2b2519', '#3e3522', '#52472e', '#665939', '#796a44', '#897a4f']);

export const TW_TERRAIN_RAMPS = true;

// ---- the expansion (Nov 29): Mossrock's stone, the hollow log's rotten inside and its cut ends, shelf fungi, the cave ----
// Mossrock: a warm grey-green granite boulder (the gloom: one tone darker), moss through ramp2 (terrain-surface.js)
defineRamp('twterrain.rock', ['#1c1d18', '#25261f', '#33352c', '#43453a', '#55574a', '#68695a', '#7a7a69', '#8a8975']);
// the log's inside: soft red-brown punky heartwood, dark in its depths
defineRamp('twterrain.rotten', ['#160f0c', '#211611', '#2d1e16', '#3b281c', '#4a3322', '#5a3f2a', '#684a31']);
// the broken ends: pale weathered wood with a darker ring
defineRamp('twterrain.endgrain', ['#2a2119', '#3c3022', '#52422e', '#69563c', '#7e6a4a', '#917c57', '#a08a62']);
// bracket fungi on the log: cream and tan bands
defineRamp('twterrain.shelf', ['#2b2219', '#43352a', '#5f4b39', '#7d664c', '#9a8263', '#b39c79', '#c6b08b']);
// the cave's vault: very dark cool soil, a little warmth on its lit lips
defineRamp('twterrain.cave', ['#0b0909', '#110d0c', '#171211', '#1f1815', '#28201b', '#322820']);
