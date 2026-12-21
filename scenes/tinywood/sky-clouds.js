import { ramp } from '../../engine/palette.js';
import { SkyGround } from '../monastery/sky-ground.js';
import { PeakClouds, peakSea, CLOUD_U } from '../monastery/sky-clouds.js';
import './sky-ramps.js';

// Tiny Wood's clouds: the cloud sea under the clod and the clouds that drift past beside it at its own level. They are
// Homestead's sphere-impostor clouds and seamless sea tile, drawn with the Monastery's lumpy dithered heaps
// (scenes/monastery/sky-clouds.js and sky-cloudfrag.js, imported read only), recoloured warm and soft (sky-ramps.js:
// cream and peach with lilac shade) and fitted to the clod: the sea's billows top out about y -46.5, well under the
// root ball's tip (about y -30) and its dangling roots; the ring clouds drift from about y -24 up to the clod's level,
// kept out past the rim and steered round it. No low clouds over the clod: it lies under the canopy.

export { CLOUD_U, SkyGround };

const RAMPS = () => [ramp('wood.sky.cloud'), ramp('wood.sky.cloudGrey'), ramp('wood.sky.cloudStorm'), ramp('wood.sky.cloudNight')];

function recolour(material) {
  material.uniforms.uRamps.value.set(...RAMPS());
  material.uniforms.uRampLow.value = ramp('wood.sky.cloudLow');
}

/** the ring clouds beside the clod (G: a SkyGround of the plan) */
export function woodClouds({ scene, G }) {
  const clouds = new PeakClouds({ scene, G, seed: 47 });
  recolour(clouds.material);
  return clouds;
}

/** the cloud sea under and round the clod; anchors: [{ x, z }] heaps that stay put (under the rim's trickle) */
export function woodSea({ scene, anchors = [], y = -53 }) {
  const sea = peakSea({ scene, anchors, y });
  recolour(sea.material);
  return sea;
}
