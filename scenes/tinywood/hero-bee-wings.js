import * as THREE from 'three';
import { Particles } from '../../engine/particles.js';
import { hexToLinear } from '../../engine/palette.js';

// The bee's wing blur (docs/tinywood/bee.md): while she flies, each wing is a dithered, slightly glinting disc
// instead of a blade. Drawn as pixel particles (one draw call for both wings), rasterised on the camera's art-pixel
// grid: the fan of the wing's stroke is sampled finely in its own plane (the plane rides the body's bank and
// pitch), every sample is snapped to the centre of the art pixel it lands in, and an ordered dither picks which
// pixels show (denser at the stroke's ends and on the rim, thinner in the middle, like a real wing's blur), so the
// disc is a clean pixel-art checker at any zoom, depth-tested against the body (the far wing hides behind her).
// The checker's phase steps every wing beat (a shimmer); a few pixels on the leading rim glint.
//
//   const blur = new WingBlur(ctx, R)          // R: the bee's SkinRig (the wing roots ride its 'body' bone)
//   blur.draw(rig, k, t, beat)                 // every drawn frame after the rig is posed: k 0..1 visibility

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const SHIFT = [[0, 0], [2, 2], [2, 0], [0, 2], [1, 1], [3, 3], [3, 1], [1, 3]];

// the stroke fan in bind space, for the left wing (the right mirrors x): root, span (outward) and sweep (forward)
const ROOT = [0.1, 0.75, 0.04];
const SPAN = new THREE.Vector3(1, 0.5, -0.2).normalize();
const SWEEP = new THREE.Vector3(-0.15, 0.25, 1).normalize();
const RMAX = 0.56; // wing length
const TH0 = -1.15, TH1 = 1.0; // the stroke from back (-) to front (+), radians round the span

export class WingBlur {
  constructor(ctx, R) {
    this.R = R;
    this.bone = R.index.body;
    this.dots = new Particles({ capacity: 1400, lit: 1, name: 'tw:bee:wings' });
    ctx.scene.add(this.dots.points);
    this.c = {
      root: hexToLinear('#8e97ab'),
      mid: hexToLinear('#b6bfcd'),
      rim: hexToLinear('#d4dae3'),
      glint: hexToLinear('#f4f6f8'),
    };
    // scratch
    this.w0 = new THREE.Vector3();
    this.w1 = new THREE.Vector3();
    this.w2 = new THREE.Vector3();
    this.e1 = new THREE.Vector3();
    this.e2 = new THREE.Vector3();
    this.fwd = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.up = new THREE.Vector3();
    this.p = new THREE.Vector3();
    this.grid = new Int32Array(64 * 64); // per wing: which sample owns each pixel of its box (-1 none)
    this.gx = new Float32Array(64 * 64 * 4); // the owner's world point and its fan coords
    this.n = 0;
    this.k = 0;
  }

  hide() {
    this.dots.setCount(0);
  }

  /** k: 0..1 how much blur shows; t: seconds; beat: the beat counter (the checker's phase) */
  draw(rig, k, t, beat, glintK = 1) {
    const D = this.dots;
    this.n = 0;
    if (k <= 0.02) {
      D.setCount(0);
      return;
    }
    // the camera's basis (as CameraRig and snapToPixels)
    const a = (rig.azimuth * Math.PI) / 180, e = (rig.elevation * Math.PI) / 180;
    this.fwd.set(-Math.sin(a) * Math.cos(e), -Math.sin(e), -Math.cos(a) * Math.cos(e));
    this.right.crossVectors(this.fwd, UP).normalize();
    this.up.crossVectors(this.right, this.fwd).normalize();
    const texel = 1 / rig.ppu;
    for (const side of [1, -1]) this._wing(side, texel, k, t, beat, glintK);
    D.setCount(this.n);
  }

  _wing(side, texel, k, t, beat, glintK) {
    const R = this.R, b = this.bone;
    R.worldPoint(b, side * ROOT[0], ROOT[1], ROOT[2], this.w0);
    R.worldPoint(b, side * (ROOT[0] + SPAN.x), ROOT[1] + SPAN.y, ROOT[2] + SPAN.z, this.w1);
    R.worldPoint(b, side * (ROOT[0] + SWEEP.x), ROOT[1] + SWEEP.y, ROOT[2] + SWEEP.z, this.w2);
    const e1 = this.e1.subVectors(this.w1, this.w0);
    const e2 = this.e2.subVectors(this.w2, this.w0);
    const rt = this.right, up = this.up;
    // the root's pixel coordinates and the box of the fan on screen
    const r0x = this.w0.dot(rt) / texel, r0y = this.w0.dot(up) / texel;
    const e1x = e1.dot(rt) / texel, e1y = e1.dot(up) / texel;
    const e2x = e2.dot(rt) / texel, e2y = e2.dot(up) / texel;
    const span = RMAX / texel; // pixels of wing length
    let x0 = r0x, x1 = r0x, y0 = r0y, y1 = r0y;
    for (let i = 0; i <= 8; i++) {
      const th = TH0 + ((TH1 - TH0) * i) / 8;
      const c = Math.cos(th) * RMAX, s = Math.sin(th) * RMAX;
      const px = r0x + (e1x * c + e2x * s), py = r0y + (e1y * c + e2y * s);
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    const bx = Math.floor(x0) - 1, by = Math.floor(y0) - 1;
    const W = Math.min(64, Math.ceil(x1) - bx + 2), H = Math.min(64, Math.ceil(y1) - by + 2);
    const grid = this.grid, gx = this.gx;
    grid.fill(-1, 0, W * H);
    // sample the fan finely (about two samples a pixel) and keep, per pixel, the sample nearest the camera
    const nr = Math.max(4, Math.ceil(span * 1.8));
    const fdx = this.fwd.x, fdy = this.fwd.y, fdz = this.fwd.z;
    let id = 0;
    for (let ir = 1; ir <= nr; ir++) {
      const rho = (ir / nr) * RMAX;
      // the outline: the tip is round, the root narrow (the fan is a little shorter at the stroke's ends)
      const na = Math.max(3, Math.ceil((TH1 - TH0) * (rho / texel) * 1.8));
      for (let ia = 0; ia <= na; ia++) {
        const th = TH0 + ((TH1 - TH0) * ia) / na;
        const u = (th - TH0) / (TH1 - TH0); // 0 back .. 1 front
        const lim = RMAX * (0.86 + 0.14 * Math.sin(Math.PI * u));
        if (rho > lim) continue;
        const c = Math.cos(th) * rho, s = Math.sin(th) * rho;
        const wx = this.w0.x + e1.x * c + e2.x * s;
        const wy = this.w0.y + e1.y * c + e2.y * s;
        const wz = this.w0.z + e1.z * c + e2.z * s;
        const sx = r0x + e1x * c + e2x * s, sy = r0y + e1y * c + e2y * s;
        const cx = Math.round(sx) - bx, cy = Math.round(sy) - by;
        if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
        const gi = cy * W + cx;
        const depth = wx * fdx + wy * fdy + wz * fdz; // further along the view = further away
        const o = grid[gi];
        if (o >= 0 && gx[o * 4 + 3] <= depth) continue;
        // store: world point (snapped later), and (rho share, u) packed
        const slot = gi;
        grid[gi] = slot;
        gx[slot * 4] = wx; gx[slot * 4 + 1] = wy; gx[slot * 4 + 2] = wz; gx[slot * 4 + 3] = depth;
        // fan coordinates in a parallel array (reuse the grid index)
        this._fr[slot] = rho / lim;
        this._fu[slot] = u;
        id++;
      }
    }
    // the dither: which pixels show
    const D = this.dots;
    const C = this.c;
    const [shx, shy] = SHIFT[beat & 7];
    const gseed = Math.floor(t * 9);
    for (let cy = 0; cy < H; cy++) {
      for (let cx = 0; cx < W; cx++) {
        const gi = cy * W + cx;
        if (grid[gi] < 0) continue;
        const fr = this._fr[gi], u = this._fu[gi];
        const ends = Math.max(0, 1 - Math.min(u, 1 - u) / 0.16); // the stroke's ends: denser
        const rim = fr > 0.86 ? 1 : 0;
        // a sparse veil inside, a firmer rim and stroke ends, a denser base by the root
        let dens = 0.13 + 0.34 * ends * ends + 0.42 * rim + 0.2 * Math.max(0, 1 - fr / 0.3);
        dens *= k;
        const ix = cx + bx, iy = cy + by;
        const th = BAYER[(((iy + shy) & 3) << 2) | ((ix + shx) & 3)];
        if (th > dens) continue;
        // snap the dot to the centre of its pixel (in the view plane), so it lands exactly there
        const wx = gx[gi * 4], wy = gx[gi * 4 + 1], wz = gx[gi * 4 + 2];
        const px = (wx * rt.x + wy * rt.y + wz * rt.z) / texel, py = (wx * up.x + wy * up.y + wz * up.z) / texel;
        const ox = (ix - px) * texel, oy = (iy - py) * texel;
        const X = wx + rt.x * ox + up.x * oy, Y = wy + rt.y * ox + up.y * oy, Z = wz + rt.z * ox + up.z * oy;
        // colour: darker at the root, pale on the rim; a few glints on the leading rim
        let col = fr < 0.35 ? C.root : rim ? C.rim : C.mid;
        let glow = 0;
        if (glintK > 0 && rim && u > 0.72 && hashI(ix * 7 + iy * 13 + gseed * 31) < 0.28 * glintK) {
          col = C.glint;
          glow = 0.35;
        }
        if (this.n < D.capacity) D.write(this.n++, X, Y, Z, 1, 0, col[0], col[1], col[2], glow);
      }
    }
  }
}

const UP = new THREE.Vector3(0, 1, 0);
function hashI(n) {
  const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
}
// fan coordinate scratch (per grid cell)
WingBlur.prototype._fr = new Float32Array(64 * 64);
WingBlur.prototype._fu = new Float32Array(64 * 64);
