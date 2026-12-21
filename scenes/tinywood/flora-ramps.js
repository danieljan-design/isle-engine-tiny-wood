import { defineRamp } from '../../engine/palette.js';

// Colour ramps for Tiny Wood's plants (flora module), named `tflora.*` so they never clash with Homestead's `flora.*`
// or the Monastery's `mflora.*`. Dark and cool to light and warm, one list per season where the season shows:
// spring fresh lime, summer (the default) green with straw, autumn gold and russet, winter frosted grey-green.
// No near-black or pure white tones (the composite's tone curve does the rest).

const R = (name, def) => defineRamp(`tflora.${name}`, def);

// ---- grass: the forest of this world --------------------------------------------------------------------------
// blades: teal-green in the shade to a light khaki-lime edge; gold in autumn, frosted in winter
R('blade', {
  spring: ['#15271d', '#1e3825', '#2a4d2b', '#386530', '#4b7d35', '#65973d', '#86ad4f', '#a4c06a'],
  summer: ['#14241c', '#1c3224', '#27432a', '#34562e', '#456a33', '#5b7f3a', '#78944b', '#96a763'],
  autumn: ['#262418', '#38331d', '#4f4622', '#6a5b28', '#85712f', '#9e8738', '#b69d4b', '#c9b266'],
  winter: ['#3a4345', '#4a5453', '#5d6762', '#727b73', '#879085', '#9ba398', '#aeb4a9', '#c0c4b8'],
});
// a bluer, greyer grass (a fescue) for a share of the tufts
R('bladeBlue', {
  spring: ['#152622', '#1d3529', '#28482f', '#365e35', '#46753b', '#5c8c45', '#79a259', '#97b674'],
  summer: ['#13221f', '#1a3027', '#24402d', '#305231', '#3f6537', '#537a42', '#6d8e54', '#8aa26d'],
  autumn: ['#24241b', '#343320', '#494526', '#61592c', '#7b6e34', '#94843f', '#ab9a52', '#bfae6b'],
  winter: ['#394246', '#495356', '#5c6766', '#717c79', '#86908c', '#9aa39e', '#adb5b0', '#bfc5c0'],
});
// the dark mid-rib (ramp2 on the blades): about one and a half tones under the blade
R('bladeRib', {
  spring: ['#122118', '#182d1d', '#203b22', '#2a4d27', '#36612c', '#457632', '#568a3b', '#69994a'],
  summer: ['#111e17', '#172a1d', '#1f3822', '#294826', '#355a2b', '#436c30', '#54803b', '#668e48'],
  autumn: ['#201e15', '#2d2a19', '#3e381d', '#514822', '#655a27', '#7a6c2e', '#8f7f3a', '#a3924b'],
  winter: ['#2e3638', '#3b4545', '#4c5752', '#5f6a63', '#737d74', '#878f85', '#9aa197', '#acb2a8'],
});
// seed heads (summer: green-purple florets going to straw; autumn: golden brown)
R('seed', {
  spring: ['#1e2a1d', '#2c3c24', '#3d512b', '#506733', '#657d3c', '#7b9248', '#92a658'],
  summer: ['#2a2a24', '#3a3a2f', '#4e4c3a', '#636046', '#797552', '#8e8a62', '#a29e76'],
  autumn: ['#2d2419', '#40321e', '#584424', '#72582b', '#8c6d33', '#a4843f', '#ba9b52'],
  winter: ['#33302d', '#45403b', '#59534b', '#6e685d', '#847d70', '#999283', '#aca695'],
});
// the culms (stalks) of the seed heads and the web's and laundry's stems
R('culm', {
  spring: ['#1a2a1c', '#253a22', '#324d29', '#41612f', '#527536', '#66893f'],
  summer: ['#1e2a1d', '#2a3a23', '#384b29', '#495d2f', '#5b6f36', '#6f8141'],
  autumn: ['#2a2619', '#3c351e', '#524724', '#6a5a2a', '#826e32', '#99833d'],
  winter: ['#2e3332', '#3d4442', '#4f5753', '#636b65', '#787f77', '#8d938a'],
});

// ---- moss and the little things on it --------------------------------------------------------------------------
// cushion moss: bright cushions with dark gaps (leaf cells make the bobbly texture)
R('moss', {
  spring: ['#1a2c1b', '#243f20', '#305624', '#3e6e28', '#50882d', '#67a034', '#82b544', '#9cc65a'],
  summer: ['#192819', '#22371e', '#2d4a22', '#3a5d26', '#4a712b', '#5e8532', '#76993d', '#8ea94f'],
  autumn: ['#232618', '#30351c', '#414720', '#535a24', '#676d29', '#7d812f', '#93943b', '#a6a54d'],
  winter: ['#283132', '#343f3e', '#43504b', '#556259', '#687569', '#7d897c', '#949f91', '#aab3a6'],
});
// a share of the cushions: a lime-yellow one (spring brighter still)
R('mossLime', {
  spring: ['#1d2e1b', '#29441f', '#375e23', '#477a27', '#5b952c', '#75ad35', '#91c247', '#abd160'],
  summer: ['#1c2b1a', '#273d1e', '#345222', '#436826', '#557d2b', '#6b9132', '#85a540', '#9db554'],
  autumn: ['#272819', '#35381c', '#484b20', '#5d5f24', '#737329', '#8a8730', '#a19b3e', '#b4ad52'],
  winter: ['#2b3333', '#38423f', '#47534d', '#59665b', '#6c786b', '#828c7e', '#98a293', '#adb6a8'],
});
// star moss (hair-cap): dark saturated rosettes
R('starMoss', {
  spring: ['#13231a', '#1b331e', '#254623', '#305a28', '#3e6e2e', '#4f8236', '#649640'],
  summer: ['#12211a', '#192e1e', '#223f23', '#2d5128', '#3a632d', '#4a7534', '#5d873d'],
  autumn: ['#1f2218', '#2a2f1b', '#373f1f', '#465023', '#566127', '#68722d', '#7b8336'],
  winter: ['#263032', '#323e3d', '#404e49', '#526055', '#667264', '#7b8677', '#919b8b'],
});
// moss sporophytes: red-brown setae, golden capsules
R('spore', ['#241a19', '#31221e', '#402b24', '#50352b', '#613f31', '#714a38']);
R('capsule', {
  spring: ['#2e3020', '#43462a', '#5a5e33', '#72753d', '#8a8c4a', '#a0a15b'],
  summer: ['#3a2e1f', '#544128', '#6e5631', '#896d3b', '#a38648', '#b99c59'],
  autumn: ['#3c2b1c', '#573c23', '#72502b', '#8d6634', '#a57e41', '#ba9452'],
  winter: ['#3c3a36', '#53504a', '#6a665e', '#827d73', '#9a9487', '#aea898'],
});
// seedlings and sprouts: fresh green with pale stems
R('sprout', {
  spring: ['#1b2e1d', '#274425', '#355d2b', '#467831', '#5b9238', '#75aa42', '#93be57'],
  summer: ['#1a2b1d', '#253f24', '#33562a', '#436e30', '#568637', '#6d9c41', '#89b055'],
  autumn: ['#2a2a1a', '#3c3b1f', '#535126', '#6b682d', '#848035', '#9c9640', '#b0aa52'],
  winter: ['#2c3433', '#3a4441', '#4b5650', '#5e695f', '#737d71', '#899284', '#9ea697'],
});
// lichen: pale grey-mint crusts and cups, and a yellow-orange one (Xanthoria)
R('lichen', ['#323b36', '#424e46', '#566458', '#6b796a', '#7f8c7b', '#929e8c', '#a3ad9b']);
R('lichenGold', ['#463616', '#664e1d', '#896a25', '#a9852f', '#c39e3d', '#d4b354']);

// ---- clover ----------------------------------------------------------------------------------------------------
// leaves: a blue-green with a pale chevron (ramp2)
R('clover', {
  spring: ['#13241e', '#1a3424', '#23462a', '#2e5a2f', '#3c6e35', '#4e823d', '#669649', '#82a95c'],
  summer: ['#122219', '#183022', '#204128', '#2a532d', '#366633', '#46793a', '#5b8c45', '#739d56'],
  autumn: ['#1e2219', '#29301d', '#364022', '#455227', '#56632d', '#697534', '#7e873f', '#93984f'],
  winter: ['#263032', '#313d3d', '#3f4c49', '#4f5d56', '#626f66', '#778277', '#8d9689', '#a3aa9c'],
});
R('cloverMark', {
  spring: ['#24362b', '#34493a', '#486048', '#5e7759', '#768e6b', '#8fa47f', '#a8b895', '#bdc9a9'],
  summer: ['#223328', '#314536', '#435a44', '#577054', '#6d8565', '#859b78', '#9daf8d', '#b3c1a2'],
  autumn: ['#2a2e24', '#3a4130', '#4e563d', '#636b4b', '#79805b', '#8f956d', '#a5a982', '#b9bb97'],
  winter: ['#2f393b', '#3e4a4a', '#505d5a', '#64716c', '#79857f', '#8f9993', '#a5aea7', '#bbc2bb'],
});
// clover flower heads: white florets with a pink base, browning below
R('cloverFlower', ['#5a4b52', '#76656c', '#958389', '#b3a2a4', '#cbbcbb', '#d9ccc7', '#e2d8d1']);
R('cloverPink', ['#563846', '#74495c', '#946076', '#b07b8e', '#c697a5', '#d6b0b9']);
R('cloverBrown', ['#3a2a24', '#523a2f', '#6b4c3b', '#836049', '#9a7459']);

// ---- flowers ---------------------------------------------------------------------------------------------------
R('stem', {
  spring: ['#16271b', '#1f3722', '#2a4929', '#375c30', '#456f37', '#568240', '#6a944b'],
  summer: ['#15251b', '#1d3422', '#284528', '#33572e', '#416934', '#517b3c', '#648d47'],
  autumn: ['#22251a', '#2e341e', '#3d4523', '#4d5628', '#5f672e', '#727835', '#868a40'],
  winter: ['#283031', '#343e3c', '#434e49', '#545f56', '#677064', '#7b8374', '#8f9685'],
});
// daisy: cream-white rays, pink tips (spring), a golden disc
// (final round, Dec 7, CRITIC-final cozy leftover 7) the meadow's daisies and star flowers muted toward the wood: a
// grey bone white, a dusk mauve, a dull ochre (were a clean cream, a pink and a bright gold)
R('petalWhite', ['#45474a', '#56585a', '#686a6a', '#797b79', '#888985', '#93938e', '#9c9b95']);
R('petalPink', ['#3f353b', '#4f4249', '#5f5058', '#6f5f66', '#7c6c72', '#86777c']);
R('disc', ['#2f2514', '#3f3118', '#503e1d', '#614b23', '#70572a', '#7c6232', '#866c3b']);
// buttercup: glossy yellow (the top tone is the gloss)
R('buttercup', ['#2f2714', '#3e3318', '#4e401d', '#5e4d23', '#6c5829', '#786331', '#826c3a', '#8b7646']);
// dandelion flower: golden yellow-orange
R('dandelion', ['#5a4212', '#7f5f18', '#a37e1f', '#c49d28', '#dcb934', '#e9cd4c', '#f1dc72']);
R('bract', ['#18261b', '#213522', '#2c4628', '#38582e', '#466a35', '#567c3d']);

// ---- the dandelion clocks --------------------------------------------------------------------------------------
// the pappus (parachutes): cream-white, lit as one soft ball; the beaks and achenes a warm grey-brown; the bald
// receptacle a pale green-tan, pitted
R('pappus', ['#5b5e69', '#787b85', '#9a9ca2', '#b8b8b7', '#cdcac3', '#dbd7cd', '#e5e0d4']);
R('beak', ['#3e3a37', '#544d46', '#6c6256', '#857866', '#9c8e77', '#b0a28b']);
R('receptacle', ['#3b3a2a', '#545135', '#6e6a42', '#888350', '#a09a62', '#b4ad77']);
R('clockStem', {
  spring: ['#1b2a1d', '#263a24', '#334d2b', '#426131', '#537539', '#678943'],
  summer: ['#1d2a1e', '#283925', '#364b2c', '#465e32', '#57713a', '#6b8444'],
  autumn: ['#272a1d', '#363a23', '#484c29', '#5c5f30', '#717238', '#868542'],
  winter: ['#2c3332', '#3a4340', '#4b5550', '#5e6861', '#727b73', '#878f85'],
});

// ---- ferns -----------------------------------------------------------------------------------------------------
R('fern', {
  spring: ['#13241b', '#1a3321', '#244527', '#30592c', '#3d6d32', '#4f823a', '#659545', '#7fa656'],
  summer: ['#11201a', '#172c1f', '#1f3c24', '#294d28', '#355f2d', '#437033', '#55813c', '#6a8f4a'],
  autumn: ['#2a2018', '#3c2c1d', '#523a22', '#6a4b28', '#825d2f', '#997038', '#ae8446', '#c09858'],
  winter: ['#2b2523', '#3a302b', '#4a3c33', '#5a493c', '#6b5746', '#7b6551', '#8b745e', '#9b836c'],
});
R('fernDeep', {
  spring: ['#11201a', '#182d1f', '#203e24', '#2a5029', '#36632e', '#447535', '#56883f', '#6d994f'],
  summer: ['#101e19', '#162a1e', '#1e3922', '#274a27', '#325c2b', '#3f6d31', '#507f3a', '#658f49'],
  autumn: ['#251c16', '#35271b', '#48331f', '#5d4124', '#73502a', '#896031', '#9d723c', '#b0854c'],
  winter: ['#28221f', '#352c27', '#44372f', '#534338', '#635041', '#725d4b', '#816a57', '#907864'],
});
R('rachis', {
  spring: ['#1b2519', '#26331e', '#334425', '#41562b', '#516833', '#627a3d'],
  summer: ['#1b2318', '#26301d', '#323f23', '#405029', '#4f6130', '#5f7239'],
  autumn: ['#2b2117', '#3c2d1c', '#513b21', '#674b27', '#7c5b2e', '#906b37'],
  winter: ['#2c2522', '#3a302a', '#4a3c33', '#5a493c', '#6a5646', '#7a6350'],
});
// fiddleheads: green coils furred with brown scales
R('fiddle', {
  spring: ['#1c2a1a', '#283b20', '#365027', '#46662e', '#587c36', '#6d9141'],
  summer: ['#1f2a1b', '#2c3a21', '#3a4c27', '#4b5f2e', '#5d7236', '#718540'],
  autumn: ['#2c2318', '#3e301d', '#553f23', '#6d5029', '#856130', '#9b7239'],
  winter: ['#2d2622', '#3c322b', '#4c3e34', '#5d4b3d', '#6e5947', '#7e6651'],
});
R('scale', ['#2b1d17', '#3d291e', '#543624', '#6b452b', '#825533', '#97663d']);

// ---- the blackberry bramble ------------------------------------------------------------------------------------
// canes: wine-red brown on the sun side over green (ramp2)
R('cane', {
  spring: ['#1f1a19', '#2b2120', '#3a2a26', '#4c352d', '#5f4134', '#734e3c'],
  summer: ['#1f1618', '#2c1c1e', '#3c2425', '#4f2e2b', '#633a32', '#77473a'],
  autumn: ['#22161a', '#311b1f', '#432226', '#572b2b', '#6c3532', '#80423a'],
  winter: ['#2a1f22', '#382728', '#48312f', '#593c37', '#6b4840', '#7c554a'],
});
R('caneGreen', ['#1b2419', '#253220', '#304127', '#3d512d', '#4b6234', '#5a733d']);
R('thorn', ['#3a2420', '#553228', '#714332', '#8c573e', '#a46c4c', '#b8835e']);
// leaves: deep green, paler and greyer underneath; purple-red in late autumn and winter
R('bramLeaf', {
  spring: ['#121f17', '#1a2c1c', '#233c22', '#2e4e28', '#3b612e', '#4b7435', '#5f873f', '#77984f'],
  summer: ['#101c16', '#17281b', '#1f3720', '#294826', '#355a2b', '#436c31', '#557d3a', '#6a8d48'],
  autumn: ['#1e1618', '#2c1c1e', '#3d2425', '#512d2a', '#653830', '#794538', '#8c5643', '#9d6a52'],
  winter: ['#261b1e', '#342326', '#452c2e', '#573736', '#69433f', '#7a5049', '#8a5e55', '#996c62'],
});
R('bramLeafVein', {
  spring: ['#0f1a14', '#152518', '#1c321d', '#244122', '#2f5227', '#3c632d', '#4d7535', '#608442'],
  summer: ['#0e1813', '#142218', '#1a2f1c', '#223d21', '#2c4d26', '#385e2c', '#486f34', '#5a7e40'],
  autumn: ['#1a1315', '#26181a', '#351f20', '#462725', '#58312b', '#6b3d33', '#7e4c3d', '#8f5d4b'],
  winter: ['#221819', '#2e1f21', '#3d2728', '#4e3130', '#5f3c38', '#704842', '#80554d', '#8f635a'],
});
// berries: ripe ones glossy black-purple (the top tone is the gloss), unripe red, the young ones green
R('berryBlack', ['#141019', '#1b1421', '#24192b', '#301f37', '#3f2846', '#56385a', '#7a5b7c', '#a08aa2']);
R('berryRed', ['#2c0f13', '#46141a', '#651b20', '#872625', '#a8352b', '#c34c36', '#d8704f', '#e69a7c']);
R('berryGreen', ['#1c2818', '#2a3b1d', '#3a4f23', '#4c642a', '#607833', '#768c40', '#8c9e52']);
R('bramFlower', ['#6a5a60', '#8c787d', '#ad999b', '#c8b5b4', '#d9c9c5', '#e3d6d1']);

// ---- fallen leaves and needles ---------------------------------------------------------------------------------
// summer: last year's leaves, brown and tan; autumn: fresh yellow, russet and orange-brown; winter: dark and wet
R('leafA', {
  spring: ['#2a1f19', '#3b2b20', '#4f3a28', '#654a31', '#7a5b3b', '#8e6c47', '#a07e55'],
  summer: ['#2a1e18', '#3b2a1f', '#503826', '#66482e', '#7c5937', '#916b42', '#a37d50'],
  autumn: ['#3a2b14', '#55401a', '#765a20', '#977528', '#b38f32', '#c9a640', '#d8b955'],
  winter: ['#2a2220', '#382c27', '#47372f', '#574337', '#674f40', '#765c4a', '#846955'],
});
R('leafB', {
  spring: ['#261b17', '#35251d', '#473124', '#5a3e2b', '#6e4c33', '#81593c', '#926848'],
  summer: ['#261a16', '#36241c', '#4a3023', '#5e3d2a', '#734a31', '#87583a', '#986845'],
  autumn: ['#2e1614', '#4a1f18', '#69291d', '#8a3723', '#a8482b', '#bd5c36', '#cc7146'],
  winter: ['#27201e', '#342a26', '#43342e', '#523f36', '#614a3f', '#6f5648', '#7d6252'],
});
R('leafC', {
  spring: ['#2d2419', '#3f3221', '#54422a', '#6a5433', '#80663d', '#947849', '#a58958'],
  summer: ['#2d2318', '#40311f', '#554127', '#6b522f', '#816439', '#957644', '#a68752'],
  autumn: ['#33200f', '#4f2e13', '#6f4017', '#90551d', '#ad6a25', '#c47f31', '#d39443'],
  winter: ['#2b2421', '#392f2a', '#483a32', '#58463b', '#675245', '#755e4f', '#836b5b'],
});
R('leafD', {
  spring: ['#24231a', '#323020', '#434027', '#56512f', '#696238', '#7b7342', '#8c834f'],
  summer: ['#272319', '#36301f', '#484027', '#5b5030', '#6f6139', '#827143', '#938150'],
  autumn: ['#2f2a13', '#474017', '#64591b', '#82741f', '#9e8e27', '#b5a434', '#c6b648'],
  winter: ['#28241f', '#353029', '#443c33', '#54493d', '#635547', '#716251', '#7f6f5d'],
});
R('needle', {
  spring: ['#2a1d18', '#3a281f', '#4c3426', '#5e412e', '#6f4f37', '#7f5d41', '#8e6b4c'],
  summer: ['#2b1d18', '#3b281f', '#4e3526', '#60422d', '#715036', '#815e40', '#906c4b'],
  autumn: ['#2c1d17', '#3e291e', '#523625', '#65442c', '#775335', '#88613f', '#977049'],
  winter: ['#2a211e', '#382b26', '#46362f', '#554238', '#634e42', '#715a4c', '#7e6757'],
});
// spring blossom petals fallen from the canopy far above
R('blossom', ['#7a6670', '#9e8890', '#bfa6ab', '#d4bcbd', '#e0cecb']);

// ---- small mushrooms -------------------------------------------------------------------------------------------
R('mushTan', ['#2b1f19', '#3f2d22', '#57402e', '#70533a', '#8a6848', '#a17d58', '#b49069']);
R('mushBrown', ['#24160f', '#361f14', '#4d2c1a', '#653a21', '#7c4a2a', '#925b34', '#a46c42']);
R('mushGill', ['#3e352e', '#574b40', '#726352', '#8d7c67', '#a6957d', '#bcab92', '#ccbca3']);
R('mushStem', ['#4a4238', '#665b4e', '#837665', '#9f917c', '#b8aa93', '#cbbea7', '#d8ccb6']);
// (final round, cozy leftover 7) the chanterelles a dull dark ochre, not a bright orange
R('chanterelle', ['#2c1f14', '#3b2918', '#4b341d', '#5b3f23', '#6a4a29', '#765431', '#805d39']);
R('waxcap', ['#36110f', '#541815', '#77211b', '#9a2e22', '#b6402b', '#cb5737', '#d97149']);
// (polish 1) a warm cream bell from its inky rim (the low end) through tan scales to a near-white body
R('inkcap', ['#1f1b1f', '#3b3232', '#5f5249', '#86776a', '#ab9c8a', '#c9bca6', '#ddd2bd', '#e8e0cd']);
// russulas: the frog's stepping caps, wine red and olive-ochre over white stems and gills
// (final round, cozy leftover 9) the big hop caps on the way to the watch: a dusky grey plum, not a pink and purple
R('russulaRed', ['#1c1619', '#251d21', '#2f252a', '#392d32', '#43363b', '#4d3f44', '#57494d']);
// (polish 1: the olive-ochre read as a flat yellow disc on the moss) a warm buff-brown
R('russulaOlive', ['#2a1d15', '#3d2a1c', '#553a24', '#6d4b2c', '#855d36', '#9a6f42', '#ab8152']);
// the fairy ring: pale cream caps that glow teal at night (fox fire, through the emissive)
R('fairyCap', ['#4b4a44', '#67665c', '#858275', '#a29e8e', '#bcb8a5', '#cfcbb8', '#dbd8c6']);
R('fairyGlow', ['#2e4a4a', '#3f6464', '#54807c', '#6c9b94', '#86b4aa', '#a2c9bd']);

// ---- the skyline's giants (polish 1) ---------------------------------------------------------------------------
// the big curled leaf's veins (ramp2): a darker brown under the leaf's own
R('leafVein', ['#1f140e', '#2c1c12', '#3b2617', '#4b311d', '#5c3d24', '#6d4a2c', '#7d5735']);
// the canopy tree's trunk far off in the haze: grey-brown bark plates, lifted and cooled by the distance, and its
// furrows a little darker and bluer
R('giantBark', ['#3c3639', '#4b4446', '#5b5353', '#6b6261', '#7b716e', '#8b807b', '#998e87', '#a69b93']);
R('giantFurrow', ['#2b272d', '#353037', '#403a41', '#4c454c', '#585057', '#645c62', '#70686d']);
