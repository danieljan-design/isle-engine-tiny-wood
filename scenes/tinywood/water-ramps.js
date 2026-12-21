import { defineRamp } from '../../engine/palette.js';

// Tiny Wood's water colours (docs/tinywood/water.md), prefix `twater.`. Every ramp runs dark and cool to light and
// warm, muted like the island's water, nothing near white. The Puddle is rain water standing on the woodland floor:
// a muddy teal over a brown bed, tea-brown where silt clouds drift, the canopy's light caught in it as pale glints.

// the open water: a muddy grey teal (8 tones; open water draws tone 4.75: tone 5 with a 25 % lattice of tone 4 dots)
defineRamp('twater.pool', {
  spring: ['#1b2a29', '#223430', '#2b4039', '#364d43', '#435a4d', '#536a59', '#6b806b', '#879a82'],
  summer: ['#1a2828', '#22342f', '#2c4039', '#384f45', '#465d4f', '#566d5b', '#6c826c', '#879a82'],
  autumn: ['#1c2826', '#24322d', '#2e3d35', '#3a4a3f', '#475748', '#576653', '#6e7c65', '#89967c'],
  winter: ['#1d2a30', '#25353c', '#2f4249', '#3b5056', '#4a5f64', '#5b7174', '#748a8b', '#90a4a3'],
});
// silt: tea-brown clouds of stirred mud drifting in the water (tone for tone with the pool, warmer and browner)
defineRamp('twater.silt', {
  summer: ['#1e2622', '#28322b', '#333e34', '#404b3e', '#4e5947', '#5d6853', '#737b62', '#8c9177'],
  autumn: ['#222420', '#2c2e28', '#383830', '#454439', '#545143', '#65604e', '#7c7660', '#968e76'],
  winter: ['#22292b', '#2b3335', '#363f40', '#434c4c', '#525a58', '#636a66', '#7a807b', '#959a93'],
});
// the sky caught in the water: the canopy's light far above, a pale grey green-blue at about the value of the dots
defineRamp('twater.sky', {
  summer: ['#1d2a31', '#26363d', '#30434b', '#3c5159', '#4b6168', '#5d7378', '#768b8d', '#94a6a6'],
  winter: ['#1f2c37', '#283845', '#334655', '#405566', '#4f6573', '#617783', '#7a8e98', '#98aab2'],
});
// the shallows: the bed seen through a few centimetres of water, sandy mud tinted by the water over it
defineRamp('twater.shallow', {
  summer: ['#262620', '#302f27', '#3c3a2f', '#4a4738', '#595542', '#6a654f', '#807a62', '#9a9379'],
  winter: ['#282b2a', '#333634', '#3f423f', '#4d504b', '#5d5f59', '#6e7069', '#85867d', '#9e9e93'],
});
// reflections: what stands on the far shore, mirrored dark in the water (tone for tone with the pool); grass and
// leaves (a deep olive green), stone (a grey), wood and bark (a brown), red caps (a dull wine)
defineRamp('twater.reflGreen', {
  summer: ['#141f19', '#18251d', '#1d2d22', '#243628', '#2c402f', '#364b37', '#455a43', '#566b51'],
  autumn: ['#1d1f16', '#23261a', '#2b2e1f', '#343724', '#3e412a', '#4a4c31', '#5a5b3c', '#6c6c49'],
  winter: ['#1a2224', '#1f292b', '#253133', '#2c3a3c', '#344446', '#3e4f50', '#4d5e5e', '#5f6f6e'],
});
defineRamp('twater.reflStone', ['#1a2124', '#20282b', '#283134', '#313b3d', '#3b4647', '#465253', '#566262', '#687373']);
defineRamp('twater.reflWood', ['#1d1c18', '#24221c', '#2c2921', '#353127', '#3f3a2e', '#4a4436', '#595241', '#6a614e']);
defineRamp('twater.reflRed', ['#221a1a', '#2a1f1e', '#332523', '#3d2c29', '#47332e', '#523b35', '#634840', '#75574d']);
// night: a flat dark slate sheet (the night canopy in the water); tone 2 the sheet, 1 the ripples, 3-4 lamp light
defineRamp('twater.night', ['#1e272c', '#252f36', '#2f3c43', '#485150', '#666252']);
// foam, glints, splash crowns and ring crests: pale grey teal, never white
defineRamp('twater.foam', ['#7d9a93', '#94aea7', '#aac1ba', '#bfd2cb']);
// thin rim ice (winter): grey blue glass, a step under the snow
defineRamp('twater.ice', ['#566a76', '#6c8390', '#859ba7', '#a0b3bd', '#bbcbd2', '#d3dfe3']);

// the shore: wet dark mud at the waterline drying to a pale sandy mud where the moss starts
defineRamp('twater.mud', {
  spring: ['#241e19', '#30281f', '#3d3226', '#4c3e2e', '#5c4b37', '#6c5941'],
  summer: ['#251e18', '#31281f', '#3e3226', '#4d3d2d', '#5d4a36', '#6e5840'],
  autumn: ['#261d17', '#33271e', '#403125', '#4f3c2c', '#5f4935', '#70573f'],
  winter: ['#2a2826', '#36332f', '#433f39', '#524d45', '#625c52', '#736c60'],
});
defineRamp('twater.sand', {
  summer: ['#3b3426', '#4b4330', '#5c533a', '#6d6445', '#7e7451', '#8f845e', '#9f936c'],
  autumn: ['#3f3326', '#504230', '#63523b', '#776447', '#8b7654', '#9e8863', '#af9974'],
  winter: ['#45413b', '#57524a', '#6a645a', '#7e776b', '#928a7c', '#a59d8e', '#b5ad9f'],
});

// the toad's pebble: a big rounded granite-ish pebble, warm grey with flecks (the grain and speckle do the flecks)
defineRamp('twater.pebble', ['#292725', '#383430', '#48433c', '#5a544a', '#6c655a', '#7f776a', '#91887a', '#a19889']);
// its moss cap: a cushion of fresh green (muted, like the clod's moss)
defineRamp('twater.moss', {
  spring: ['#1f2c18', '#2a3b1d', '#374b22', '#465d28', '#56702f', '#688338', '#7d9644'],
  summer: ['#1d2a18', '#28381c', '#344721', '#425827', '#51692d', '#627b35', '#768d40'],
  autumn: ['#2a2b18', '#373a1d', '#454822', '#555828', '#65682f', '#777837', '#8a8841'],
  winter: ['#283231', '#33403e', '#40504c', '#4f605a', '#5e7068', '#6f8077', '#819187'],
});
// flat stepping pebbles of the west jetty: cooler, smoother river pebbles
defineRamp('twater.flat', ['#272a2a', '#353838', '#444847', '#555957', '#676b67', '#7a7e78', '#8c9089', '#9da19a']);
// bark chips of the east landing: the furrowed outer bark (dark) and the pale inner face
defineRamp('twater.bark', ['#221a16', '#2d221c', '#3a2b22', '#49362a', '#5a4332', '#6c513c', '#7e6048']);
defineRamp('twater.chip', ['#3d2e22', '#4f3c2c', '#634c38', '#775d45', '#8b6f54', '#9d8164', '#ad9274']);

// the leaf raft: a fallen oak leaf gone a warm olive tan (a little green left along the veins in summer), its veins
// a paler straw, its stalk a dark brown
defineRamp('twater.leaf', {
  spring: ['#2c2a17', '#3b381d', '#4c4824', '#5f592c', '#726a35', '#867c40', '#998e4c'],
  summer: ['#2e2716', '#3e341c', '#504222', '#63522a', '#776233', '#8a733e', '#9b844b'],
  autumn: ['#33200f', '#462b13', '#5a3818', '#70461e', '#865524', '#9b652c', '#ad7638'],
  winter: ['#2c2520', '#3a3029', '#4a3d33', '#5a4b3f', '#6b5a4b', '#7c6a59', '#8c7a68'],
});
defineRamp('twater.vein', {
  summer: ['#4a4228', '#5e5432', '#73663d', '#887949', '#9c8c57', '#ad9d67', '#bbad79'],
  autumn: ['#57391c', '#6d4823', '#83582b', '#996934', '#ac7b40', '#bd8d4f', '#c99e62'],
  winter: ['#4c4238', '#5e5245', '#706253', '#827363', '#938474', '#a39585', '#b1a596'],
});
defineRamp('twater.stalk', ['#241a12', '#2f2117', '#3c2a1c', '#4b3522', '#5b412a']);

// floating bits: duckweed (a fresh lime green), a petal (blush), a seed (a warm brown with a pale wing)
defineRamp('twater.duck', {
  spring: ['#2d4320', '#3b5627', '#4a6a2e', '#5b7e36', '#6e9140', '#82a24c'],
  summer: ['#2b3f1f', '#384f25', '#47622c', '#577434', '#69863d', '#7c9748'],
  autumn: ['#3a3e1f', '#4a4f25', '#5c602c', '#6f7134', '#82823d', '#959248'],
  winter: ['#33403a', '#404f47', '#4e5f55', '#5d6f63', '#6d7f72', '#7e8f82'],
});
defineRamp('twater.petal', ['#5a4249', '#725459', '#8a676b', '#a17b7c', '#b48f8d', '#c3a29e', '#cdb2ad']);
defineRamp('twater.seed', ['#2e2118', '#3e2c1f', '#503927', '#634730', '#77573b', '#8b6847', '#9d7a57']);
defineRamp('twater.wing', ['#4a4335', '#5e5543', '#736852', '#887b62', '#9b8e73', '#ab9f85', '#b8ae96']);

// the overflow's trickle down the rim's soil: wet dark soil with pale grey teal water threads
defineRamp('twater.trickle', ['#1f2a2c', '#2b3a3c', '#3a4c4d', '#4d6261', '#647a77', '#7d938e', '#97aca5', '#afc2bb']);
