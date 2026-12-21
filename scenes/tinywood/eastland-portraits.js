// The east land's talk card portraits (eastland*.js): a small pixel-art bust of each of its speakers on a dappled
// round ground, 32 x 32, in the manner of hud-portraits.js (lit from the upper left, dithered, a soft dark outline),
// drawn here because that file has no east land speakers. Plain canvas 2D.
//
//   portrait('woodlouse' | 'stag') -> a fresh 32 x 32 canvas, or null

const N = 32;
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bay = (x, y) => BAYER4[(x & 3) + (y & 3) * 4];
const OUT = '#16110e';

class Pix {
  constructor() {
    this.c = new Array(N * N).fill(null);
  }
  set(x, y, col) {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= N || y >= N || !col) return;
    this.c[y * N + x] = col;
  }
  get(x, y) {
    if (x < 0 || y < 0 || x >= N || y >= N) return null;
    return this.c[y * N + x];
  }
  /** a lit ellipse on a ramp (dark to light), lit from the upper left, dithered between tones */
  ball(cx, cy, rx, ry, ramp, bias = 0, clip = null) {
    const n = ramp.length;
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        const d = dx * dx + dy * dy;
        if (d > 1 || (clip && !clip(x, y))) continue;
        const nz = Math.sqrt(1 - d);
        const l = -0.5 * dx - 0.62 * dy + 0.6 * nz;
        const v = Math.max(0, Math.min(0.999, (l + 0.55) / 1.45 + bias)) * (n - 1);
        const i = Math.min(n - 1, Math.floor(v) + (v - Math.floor(v) > bay(x, y) ? 1 : 0));
        this.set(x, y, ramp[i]);
      }
  }
  rect(x0, y0, w, h, col) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, col);
  }
  dots(list, col) {
    for (const [x, y] of list) this.set(x, y, col);
  }
  line(x0, y0, x1, y1, col) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 + 1;
    for (let i = 0; i <= n; i++) this.set(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, col);
  }
  /** a soft dark outline round everything drawn */
  outline(col) {
    const add = [];
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (this.get(x, y)) continue;
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) add.push([x, y]);
      }
    for (const [x, y] of add) this.set(x, y, col);
  }
}

/** the round dappled ground, the figure over it */
function framed(bg, fig) {
  const out = new Pix();
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = x + 0.5 - 16, dy = y + 0.5 - 16;
      const d = Math.hypot(dx, dy);
      if (d > 15.5) continue;
      const k = Math.max(0, Math.min(bg.length - 1, Math.floor((1 - d / 15.5) * bg.length * 0.6 + ((x * 7 + y * 13) % 5 === 0 ? 1 : 0) + (-dx - dy) / 18)));
      out.set(x, y, bg[k]);
    }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = fig.get(x, y);
      if (c && Math.hypot(x + 0.5 - 16, y + 0.5 - 16) <= 15.6) out.set(x, y, c);
    }
  return out;
}

const CAST = {
  // the mother woodlouse: a slate dome of armour bands seen from the front, a little face under it, feelers up
  woodlouse: {
    bg: ['#22281f', '#2c3527', '#37422f', '#43503a', '#506046'],
    draw(p) {
      const slate = ['#1c1f23', '#2a2e33', '#3a3f44', '#4c5154', '#5f6364', '#727471'];
      const edge = ['#4f4e4a', '#6c695f', '#8a8678', '#a6a190'];
      // the dome of plates
      p.ball(16, 19, 11, 8.5, slate, 0.02, (x, y) => y < 26);
      for (let k = 0; k < 4; k++) {
        const y = 12 + k * 3.2;
        for (let x = 6; x < 27; x++) {
          const dx = (x + 0.5 - 16) / 11;
          const yy = Math.round(y + dx * dx * 3.2);
          if (p.get(x, yy)) p.set(x, yy, (x + k) % 3 ? edge[1] : edge[2]);
        }
      }
      // the pale mottled band
      p.dots([[10, 17], [13, 16], [19, 16], [22, 17], [12, 20], [20, 20], [16, 15]], edge[3]);
      // the head under the dome's lip
      p.ball(16, 25, 5.2, 3.2, ['#2a2e33', '#3a3f44', '#4c5154', '#5f6364'], 0.05);
      p.rect(13, 24, 2, 2, '#0e0f12');
      p.rect(18, 24, 2, 2, '#0e0f12');
      p.set(13, 24, '#c9cbbd');
      p.set(18, 24, '#c9cbbd');
      p.dots([[15, 27], [16, 27], [17, 27]], '#22252a');
      // the feelers, bent at the elbow
      p.line(13, 23, 8, 15, '#3a3f44');
      p.line(8, 15, 5, 9, '#4c5154');
      p.line(19, 23, 24, 15, '#3a3f44');
      p.line(24, 15, 27, 9, '#4c5154');
      p.outline(OUT);
    },
  },
  // the stag beetle knight: the broad black head, the chestnut antlers raised in a salute, a red leaf cloak's collar
  stag: {
    bg: ['#2a1e17', '#382a1f', '#473628', '#574432', '#67533d'],
    draw(p) {
      const chest = ['#1d0e0a', '#2b140d', '#3b1b10', '#4c2414', '#5e2e19', '#71391f', '#874a2a'];
      const dark = ['#141213', '#1c191a', '#252122', '#2f2a2a', '#3a3433'];
      const cloak = ['#3e1410', '#561c13', '#6e2617', '#86321c', '#9b4124'];
      // the cloak's collar
      p.ball(16, 29, 12, 5, cloak, 0.0);
      p.dots([[9, 27], [11, 26], [21, 26], [23, 27]], '#cc9c48');
      // the pronotum
      p.ball(16, 24, 9, 4.5, dark, 0.08);
      // the head
      p.ball(16, 18.5, 7.5, 4.5, dark, 0.1);
      // the antlers: two curved chestnut horns up and out, a tine on each
      for (const sg of [-1, 1]) {
        const pts = [];
        for (let i = 0; i <= 14; i++) {
          const t = i / 14;
          pts.push([16 + sg * (4 + 6 * t + 2 * Math.sin(t * 3)), 16 - 12 * t + 4 * t * t]);
        }
        for (let i = 0; i < pts.length; i++) {
          const [x, y] = pts[i];
          const w = i < 10 ? 1 : 0;
          const tone = chest[Math.min(chest.length - 1, 2 + Math.floor((i / 14) * 4) + (sg < 0 ? 1 : 0))];
          p.rect(Math.round(x) - w, Math.round(y), 1 + w, 2, tone);
        }
        const tin = pts[6];
        p.line(tin[0], tin[1], tin[0] - sg * 2.5, tin[1] - 3, chest[4]);
        // the tip curling in
        const tip = pts[14];
        p.set(tip[0] - sg, tip[1] - 1, chest[5]);
      }
      // the eyes, bright little beads at the sides of the head
      p.rect(9, 18, 2, 2, '#0a090b');
      p.rect(21, 18, 2, 2, '#0a090b');
      p.set(9, 18, '#d0d2c2');
      p.set(21, 18, '#d0d2c2');
      // short feelers
      p.line(11, 20, 8, 22, '#2f2a2a');
      p.line(21, 20, 24, 22, '#2f2a2a');
      p.outline(OUT);
    },
  },
};

const cache = new Map();
function grid(who) {
  if (cache.has(who)) return cache.get(who);
  const c = CAST[who];
  if (!c) return null;
  const fig = new Pix();
  c.draw(fig);
  const g = framed(c.bg, fig);
  cache.set(who, g);
  return g;
}

export const PORTRAITS = Object.keys(CAST);

/** a fresh 32 x 32 canvas of `who`'s portrait (CSS scales it up, pixelated), or null */
export function portrait(who) {
  const g = grid(who);
  if (!g || typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = N;
  cv.height = N;
  const x = cv.getContext('2d');
  for (let y = 0; y < N; y++)
    for (let i = 0; i < N; i++) {
      const col = g.get(i, y);
      if (!col) continue;
      x.fillStyle = col;
      x.fillRect(i, y, 1, 1);
    }
  cv.className = 'hud-portrait-img';
  cv.setAttribute('aria-hidden', 'true');
  return cv;
}

export default portrait;
