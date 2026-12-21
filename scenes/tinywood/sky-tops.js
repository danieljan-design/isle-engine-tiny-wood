import * as THREE from 'three';
import { LAYER_SHADOW } from '../../engine/core.js';

// Where rain and snow land in Tiny Wood: the clod's tops seen from straight above. The ground and the puddle come from
// the plan (a 0.5 m grid, the world's walking surfaces on it: the stump's top and stair, the bridge, docks). The rest
// (mushroom caps, the stump, the pine cone, big leaves, pebbles) is found by drawing the scene's shadow casters once
// from above into a small height map (render(), at the sky's build and again a moment after the scene is up), so a
// drop splashes on whatever stands highest under it. Thin things (grass blades, stems, posts) are dropped from the map:
// a drop passes them by and lands on the moss.

const VERT = /* glsl */ `
varying float vY;
void main() {
  vec4 p = vec4(position, 1.0);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
#endif
  vec4 wp = modelMatrix * p;
  vY = wp.y;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const FRAG = /* glsl */ `
varying float vY;
void main() {
  float v = clamp((vY + 20.0) / 60.0, 0.0, 1.0) * 65535.0;
  float hi = floor(v / 256.0);
  gl_FragColor = vec4(hi / 255.0, (v - hi * 256.0) / 255.0, 0.0, 1.0);
}
`;

export class SkyTops {
  constructor({ G, L, world, engine = null, scene = null, n = 320 }) {
    this.L = L;
    this.world = world;
    this.engine = engine;
    this.scene = scene;
    const B = L.BOUNDS || { x0: -60, x1: 60, z0: -58, z1: 56 };
    // the ground grid: the plan's height, the puddle's water, the world's surfaces (0.5 m)
    const g = (this.grid = { x0: B.x0, z0: B.z0, step: 0.5, nx: 0, nz: 0, h: null, water: null });
    g.nx = Math.ceil((B.x1 - B.x0) / g.step) + 1;
    g.nz = Math.ceil((B.z1 - B.z0) / g.step) + 1;
    g.h = new Float32Array(g.nx * g.nz);
    g.water = new Uint8Array(g.nx * g.nz);
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
      const x = g.x0 + i * g.step, z = g.z0 + j * g.step, k = j * g.nx + i;
      if (L.edgeDist(x, z) < 0.3) { g.h[k] = -49; continue; }
      let h = L.height(x, z);
      const w = L.waterLevelAt ? L.waterLevelAt(x, z) : null;
      if (w !== null && w > h + 0.02) { h = w; g.water[k] = 1; }
      if (world?.standHeight) h = Math.max(h, world.standHeight(x, z));
      g.h[k] = h;
    }
    // the tops seen from above (filled by render())
    this.n = n;
    this.top = null;
    this.B = B;
    this.renders = 0;
    this.wait = 1.5;
  }

  /** draw the shadow casters from above into the tops map (needs the engine and the scene) */
  render() {
    const { engine, scene, n, B } = this;
    if (!engine || !scene) return false;
    const r = engine.renderer;
    const rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: true, type: THREE.UnsignedByteType });
    const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
    const hw = (B.x1 - B.x0) / 2, hd = (B.z1 - B.z0) / 2;
    const cam = new THREE.OrthographicCamera(-hw, hw, hd, -hd, 1, 200);
    cam.position.set(cx, 120, cz);
    cam.up.set(0, 0, -1);
    cam.lookAt(cx, 0, cz);
    cam.updateMatrixWorld();
    cam.layers.set(LAYER_SHADOW);
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
    const prevOverride = scene.overrideMaterial;
    const prevRT = r.getRenderTarget();
    const prevClear = new THREE.Color();
    r.getClearColor(prevClear);
    const prevAlpha = r.getClearAlpha();
    const px = new Uint8Array(n * n * 4);
    try {
      scene.overrideMaterial = mat;
      r.setRenderTarget(rt);
      r.setClearColor(0x000000, 1);
      r.clear(true, true, false);
      r.render(scene, cam);
      r.readRenderTargetPixels(rt, 0, 0, n, n, px);
    } finally {
      scene.overrideMaterial = prevOverride;
      r.setRenderTarget(prevRT);
      r.setClearColor(prevClear, prevAlpha);
      rt.dispose();
      mat.dispose();
    }
    // decode (row 0 is the image's bottom: the south), then drop thin spikes: a texel stands only where most of its
    // neighbours are about as high (a cap, a leaf, the stump's top) or it is the ground
    const raw = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 4;
      const v = (px[k] * 256 + px[k + 1]) / 65535;
      raw[j * n + i] = px[k] === 0 && px[k + 1] === 0 ? -60 : v * 60 - 20;
    }
    const top = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const h = raw[j * n + i];
      const [x, z] = this.texelXZ(i, j);
      const gh = this.groundAt(x, z);
      if (h < gh + 0.3) { top[j * n + i] = -60; continue; }
      let same = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (!a && !b) continue;
        const ii = i + a, jj = j + b;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        if (Math.abs(raw[jj * n + ii] - h) < 0.4) same++;
      }
      top[j * n + i] = same >= 6 ? h : -60;
    }
    this.top = top;
    this.renders++;
    return true;
  }

  /** world xz of tops texel (i, j) */
  texelXZ(i, j) {
    const { B, n } = this;
    return [B.x0 + ((i + 0.5) / n) * (B.x1 - B.x0), B.z1 - ((j + 0.5) / n) * (B.z1 - B.z0)];
  }

  /** the ground (or water, or a walking surface) under (x, z); -49 off the clod */
  groundAt(x, z) {
    const g = this.grid;
    const i = Math.round((x - g.x0) / g.step), j = Math.round((z - g.z0) / g.step);
    if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return -49;
    return g.h[j * g.nx + i];
  }
  waterAt(x, z) {
    const g = this.grid;
    const i = Math.round((x - g.x0) / g.step), j = Math.round((z - g.z0) / g.step);
    if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return false;
    return g.water[j * g.nx + i] === 1;
  }
  /** what a drop lands on at (x, z): the highest of the ground and the tops (a cap, a leaf, the stump) */
  at(x, z) {
    const gh = this.groundAt(x, z);
    const t = this.top;
    if (!t) return gh;
    const { B, n } = this;
    const i = Math.floor(((x - B.x0) / (B.x1 - B.x0)) * n), j = Math.floor(((B.z1 - z) / (B.z1 - B.z0)) * n);
    if (i < 0 || j < 0 || i >= n || j >= n) return gh;
    return Math.max(gh, t[j * n + i]);
  }

  /** a moment after the scene is up (every module built, the first frames drawn) the tops are drawn once more */
  update(dt) {
    if (this.renders >= 2 || !this.engine) return;
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 6;
      this.render();
    }
  }
}
