import { defineRamp } from '../../engine/palette.js';

// Tiny Wood's sky colours (dark + cool to light + warm). The clouds keep Homestead's six-tone layout (0-1 underside and
// rim, 2 shade, 3 body, 4 lit dots, 5 sunlit tops), so they blend between day, grey, storm and night without their
// shading moving, recoloured warmer and softer than Homestead's: a cream and peach sea with lilac shade, a little under
// the moss's lit tones so the clod still reads against it.

// (the gloom, Nov 30) the sea is a misty cool grey-green under a muted sky, a little under the old
// cream and peach, so the dark wood is the richest thing in a wide frame and never sits on a bright cream bed; dusk
// still warms the tops (the clouds' own sunset tint)
defineRamp('wood.sky.cloud', {
  spring: ['#4d5759', '#626d6d', '#7b8784', '#95a09b', '#afb8b1', '#c4cbc3'],
  summer: ['#4b5457', '#5f6a6b', '#788381', '#919b97', '#abb3ad', '#c1c7c0'],
  autumn: ['#52545a', '#67696d', '#808280', '#9a9a95', '#b4b2aa', '#c9c6bd'],
  winter: ['#585e73', '#6f768b', '#8d93a6', '#acb1c0', '#cbced8', '#dfe1e8'],
});
// the clouds that drift past at the clod's level: about a tone and a half under the far ones
defineRamp('wood.sky.cloudLow', ['#3f4748', '#4a5454', '#5d6866', '#727d7a', '#88928d', '#9aa39e']);
defineRamp('wood.sky.cloudGrey', ['#3e4347', '#50565a', '#666c6f', '#7f8486', '#989c9d', '#afb2b2']);
// the thunderstorm's clouds: slate with a violet cast, lit lobes a step up
defineRamp('wood.sky.cloudStorm', ['#22222d', '#2d2d3a', '#3a3a48', '#494857', '#666474', '#7e7b8b']);
// moonlit: a deep blue (look round 3 fixer 3, Dec 7: it was a teal-slate '#0f1a22' .. '#526a73', the same tone as
// the wood at night); the body sinks to a blue-black far down, the moonlit tops a cold blue-silver, so the dark land
// reads against it by hue and by its edge
defineRamp('wood.sky.cloudNight', ['#0d121d', '#141b2b', '#1d273b', '#28344c', '#3f4f6d', '#5c6d8c']);

// rain at mouse size: big drops, a dark rim and a pale glint
defineRamp('wood.sky.rain', ['#4c5f72', '#6f879c', '#9fb7c9', '#d3e1ea']);
// big soft snowflakes
defineRamp('wood.sky.flake', ['#a6b2c5', '#cbd5e2', '#e6ecf3', '#f6f8fb']);
// motes in the beams (pollen and dust catching the sun)
defineRamp('wood.sky.mote', ['#b39a62', '#d2bd84', '#ead9a6', '#f7eccb']);
// dandelion seeds: the pappus, its stalk, the seed
defineRamp('wood.sky.seed', ['#6e5a44', '#a89882', '#dcd6c8', '#f3f0e8']);
// falling leaves (big oak and beech leaves): autumn's russet, amber and gold; a few green-gold in summer
defineRamp('wood.sky.leaf', {
  spring: ['#3e4a22', '#56662c', '#728238', '#93a048', '#b4b966', '#cfcd88'],
  summer: ['#3f4721', '#59612b', '#787f36', '#9b9a44', '#bcb15c', '#d4c77c'],
  autumn: ['#4a2416', '#73361d', '#9c4f24', '#c0702d', '#d9993c', '#e8bf5e'],
  winter: ['#3e2a20', '#5a3d2a', '#765338', '#926c4a', '#ac875f', '#c2a07a'],
});
defineRamp('wood.sky.leafB', {
  spring: ['#3a4524', '#4f5e2f', '#6a7a3b', '#88964c', '#a8b068', '#c4c68a'],
  summer: ['#3b4323', '#545b2d', '#717738', '#928f46', '#b2a65d', '#cbbd7d'],
  autumn: ['#3f2a17', '#5f3d1e', '#835524', '#a7732e', '#c69540', '#dbb562'],
  winter: ['#3a2b22', '#53402f', '#6d563e', '#886f50', '#a18966', '#b8a17f'],
});
// the rainbow (muted, never neon: red, orange, yellow, green, blue, violet, outer to inner)
defineRamp('wood.sky.rainbow', ['#d4766a', '#e0a462', '#e6d27e', '#90bd82', '#78a0cc', '#9785c2']);
