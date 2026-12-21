// The talk card's portraits (docs/tinywood/hud.md): a small pixel-art bust of each speaker on a dappled round
// ground, drawn on a 32 x 32 grid and shown at 2 CSS px an art pixel, like the wood behind the HUD. Ramps of 3 to 4
// tones lit from the upper left, dithered where they meet, a soft dark (never black) outline round the figure.
//
//   import { portrait, PORTRAITS } from './hud-portraits.js';
//   portrait('elder')   -> a fresh 32 x 32 canvas (null for a name it does not know)
//
// Who: the Elder, the lamplighter, the baker, the kid, Old Toad, the weaver, the snail, the ant foreman, the robin,
// and the three friends (the elf, who speaks as `mouse`, the frog, the bee). Plain canvas 2D, no three.js, nothing from ui/.

const N = 32;
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bay = (x, y) => BAYER4[(x & 3) + (y & 3) * 4];

/** a 32 x 32 grid of colours (null: empty) with a few drawing helpers */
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
  /** a filled ellipse in one colour */
  ell(cx, cy, rx, ry, col) {
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x, y, col);
      }
  }
  /**
   * a lit ellipse: ramp dark to light (3 to 5 tones), lit from the upper left like the wood, dithered between
   * tones. bias pushes it lighter (+) or darker (-).
   */
  ball(cx, cy, rx, ry, ramp, bias = 0, clip = null) {
    const n = ramp.length;
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        const d = dx * dx + dy * dy;
        if (d > 1 || (clip && !clip(x, y))) continue;
        const nz = Math.sqrt(1 - d);
        const l = -0.5 * dx - 0.62 * dy + 0.6 * nz; // about -0.8 .. 1.0
        const v = Math.max(0, Math.min(0.999, (l + 0.55) / 1.45 + bias)) * (n - 1);
        const i = Math.min(n - 1, Math.floor(v) + (v - Math.floor(v) > bay(x, y) ? 1 : 0));
        this.set(x, y, ramp[i]);
      }
  }
  rect(x0, y0, w, h, col) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, col);
  }
  line(x0, y0, x1, y1, col) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let s = 0; s <= n; s++) this.set(Math.round(x0 + ((x1 - x0) * s) / n), Math.round(y0 + ((y1 - y0) * s) / n), col);
  }
  dots(list, col) {
    for (const [x, y] of list) this.set(x, y, col);
  }
  /** a soft outline: every empty pixel beside the figure takes `col` */
  outline(col) {
    const add = [];
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (this.get(x, y)) continue;
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) add.push([x, y]);
      }
    for (const [x, y] of add) this.set(x, y, col);
  }
  /** lay another grid over this one */
  over(o) {
    for (let k = 0; k < N * N; k++) if (o.c[k]) this.c[k] = o.c[k];
  }
}

/** the round ground behind the bust: a dithered top-to-bottom ramp with a few dapples of light */
function ground(ramp, seed = 1) {
  const g = new Pix();
  let s = seed * 9301 + 49297;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const dapples = Array.from({ length: 4 }, () => [4 + r() * 24, 3 + r() * 14, 2 + r() * 2.6]);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = x + 0.5 - 16;
      const dy = y + 0.5 - 16;
      if (dx * dx + dy * dy > 16 * 16) continue;
      let v = 1.75 - (y / N) * 1.9; // light top, darker bottom
      for (const [px, py, pr] of dapples) if (Math.hypot(x + 0.5 - px, y + 0.5 - py) < pr) v += 0.55;
      v = Math.max(0, Math.min(ramp.length - 1.001, v));
      const i = Math.floor(v) + (v - Math.floor(v) > bay(x, y) ? 1 : 0);
      g.set(x, y, ramp[Math.min(ramp.length - 1, i)]);
    }
  return g;
}

/** the figure inside the round frame (anything outside the circle is dropped) */
function framed(bg, fig) {
  const out = ground(bg.ramp, bg.seed);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = x + 0.5 - 16;
      const dy = y + 0.5 - 16;
      const c = fig.get(x, y);
      if (c && dx * dx + dy * dy <= 16 * 16) out.set(x, y, c);
    }
  return out;
}

// ---- shared parts ------------------------------------------------------------------------------------
const OUT = '#2b1f18'; // the soft dark outline (warm, not black)
const EYE = '#1c1612';
const SHINE = '#fbf6e6';

/** a mouse's head: big round ears, a lit head, a cream muzzle, the nose, two bright eyes, whiskers */
function mouseHead(p, o) {
  const { fur, inner, muzzle, cx = 16, cy = 15, rx = 7.6, ry = 6.8, ear = 4.6, earDy = -6, earDx = 7.4, eyeDx = 3.4, eyeY = 14, big = false } = o;
  // ears behind the head
  p.ball(cx - earDx, cy + earDy, ear, ear, fur, 0.05);
  p.ball(cx + earDx, cy + earDy, ear, ear, fur, 0.05);
  p.ell(cx - earDx + 0.4, cy + earDy + 0.6, ear * 0.58, ear * 0.58, inner[0]);
  p.ell(cx + earDx - 0.4, cy + earDy + 0.6, ear * 0.58, ear * 0.58, inner[0]);
  p.ell(cx - earDx + 0.1, cy + earDy + 0.2, ear * 0.36, ear * 0.36, inner[1]);
  p.ell(cx + earDx - 0.6, cy + earDy + 0.2, ear * 0.36, ear * 0.36, inner[1]);
  // the head and the muzzle
  p.ball(cx, cy, rx, ry, fur);
  p.ball(cx, cy + ry * 0.55, rx * 0.56, ry * 0.42, muzzle, 0.1);
  // eyes (with a shine), the nose
  const ex0 = Math.round(cx - eyeDx - 1);
  const ex1 = Math.round(cx + eyeDx - 1);
  const ey = Math.round(eyeY);
  for (const ex of [ex0, ex1]) {
    p.rect(ex, ey, 2, big ? 3 : 2, EYE);
    if (big) p.set(ex + 2, ey + 1, EYE);
    p.set(ex, ey, SHINE);
  }
  const ny = Math.round(cy + ry * 0.32);
  p.rect(Math.round(cx) - 1, ny, 2, 1, '#cf6e78');
  p.set(Math.round(cx) - 1, ny + 1, '#9c4a54');
  p.set(Math.round(cx), ny + 1, '#9c4a54');
  return { ny };
}
/** whiskers: thin pale lines out from the muzzle (drawn after the outline so they cross it) */
function whiskers(p, cx, y, col = 'rgba(250, 242, 222, 0.85)') {
  p.line(cx - 4, y, cx - 9, y - 1, col);
  p.line(cx - 4, y + 1, cx - 9, y + 3, col);
  p.line(cx + 3, y, cx + 8, y - 1, col);
  p.line(cx + 3, y + 1, cx + 8, y + 3, col);
}

/** the night's ground behind the dark rework's busts: slate blue-grey, lit from above */
const NIGHT = (seed) => ({ ramp: ['#141921', '#1c232d', '#262f3b', '#33404f'], seed });
const SKIN_ELF = ['#a99488', '#cab3a6', '#e4d2c3', '#f3e8dc'];
/**
 * a wood elf's bust: shoulders in a cloak, a hood (or the hair loose), the long pointed ears, a pale face with a
 * pointed chin, a fringe, almond eyes, a small mouth. o: { hood, cloak, hair, skin, long, young }
 */
function elfBust(p, o) {
  const { hood = null, cloak, hair, skin, long = false, young = false, gaunt = false } = o;
  p.ball(16, 32, young ? 12 : 14, 9, cloak);
  if (hood) {
    p.ball(16, 15.5, 9.4, 11, hood, 0.05);
    p.ball(18.5, 5.6, 3, 3, hood, 0.1);
  } else p.ball(16, 14.4, 7.4, 8.2, hair, 0.05);
  const ey = young ? 1 : 0;
  p.line(6, 12 + ey, 9, 16 + ey, skin[1]);
  p.line(5, 11 + ey, 8, 15 + ey, skin[2]);
  p.line(26, 12 + ey, 23, 16 + ey, skin[1]);
  p.line(27, 11 + ey, 24, 15 + ey, skin[2]);
  // (final round, Dec 7, cozy leftover 8) gaunt: a long narrow face, hollow cheeks (Wick, who has not slept)
  p.ball(16, 17.5 + ey * 0.5, young ? 5 : gaunt ? 4.4 : 5.4, young ? 6 : gaunt ? 7.2 : 6.6, skin.slice(1), gaunt ? -0.06 : 0.05);
  p.dots([[14, 24], [15, 24], [16, 24], [17, 24], [15, 25], [16, 25]], skin[1]);
  if (gaunt) p.dots([[12, 18], [12, 19], [13, 20], [13, 21], [20, 18], [20, 19], [19, 20], [19, 21], [14, 23], [17, 23]], skin[0]);
  p.ball(16, 12.2, 5.6, 2.6, hair, 0.1);
  if (long || hood) for (const x of [10, 11, 21, 22]) for (let y = 14; y < (long ? 31 : 22); y++) p.set(x, y, hair[(x + y) % 3 === 0 ? 1 : x === 10 || x === 21 ? 2 : 3]);
  p.outline('#0b0d11');
  p.dots([[13, 17], [14, 17], [18, 17], [19, 17]], EYE);
  p.dots([[14, 16], [18, 16]], '#2e2c2c');
  p.dots([[12, 15], [13, 15], [19, 15], [20, 15]], hair[0]);
  p.dots([[15, 21], [16, 21]], '#9a6e66');
  if (gaunt) {
    // dark under the eyes, a thin hard mouth, soot on the cheek
    p.dots([[13, 18], [14, 18], [18, 18], [19, 18]], '#6a5552');
    p.dots([[15, 21], [16, 21], [17, 21]], '#5e4440');
    p.dots([[19, 20], [20, 21], [18, 21]], '#3a3432');
  }
}

// ---- the cast ----------------------------------------------------------------------------------------
const FUR_BROWN = ['#5e3c25', '#7f5434', '#9e6c43', '#ba8656'];
const FUR_GREY = ['#56534e', '#75716a', '#948f85', '#b0ab9f'];
const PINK = ['#c98381', '#e3a6a1'];
const CREAM = ['#cdb48e', '#e2cba5', '#f1e2c4'];

const CAST = {
  /** the wood-elf (the first hero; it speaks as `mouse`, the slot's old word): a deep green hood with pointed ears
   *  through it, a pale face, long pale hair, the cloak over the shoulders, a silver leaf clasp, the bow over a shoulder */
  mouse: {
    bg: NIGHT(3),
    draw(p) {
      const HOOD = ['#16291f', '#1f3a2b', '#2a4b35', '#386041'];
      const HAIR = ['#b0a788', '#d0c8a8', '#e6e0c6', '#f4f0de'];
      const SKIN = ['#cab3a6', '#e4d2c3', '#f3e8dc'];
      // the bow's upper limb behind the left shoulder, its string
      p.line(25, 31, 29, 14, '#a3845f');
      p.line(26, 31, 30, 15, '#c3a77e');
      p.line(29, 14, 27, 31, '#979285');
      // the cloak over the shoulders, the hood (its point swept back a little to the right)
      p.ball(16, 32, 14, 9, ['#1f3a2b', '#2a4b35', '#386041', '#4b764d']);
      p.ball(16, 15.5, 9.4, 11, HOOD, 0.05);
      p.ball(19.5, 5.4, 3, 3, HOOD, 0.1);
      // the ears, long and pointed, out through the hood
      p.line(6, 12, 9, 16, SKIN[0]);
      p.line(5, 11, 8, 15, SKIN[1]);
      p.line(26, 12, 23, 16, SKIN[0]);
      p.line(27, 11, 24, 15, SKIN[1]);
      // the pale face in the hood's opening, a pointed chin
      p.ball(16, 17.5, 5.4, 6.6, SKIN, 0.05);
      p.dots([[14, 24], [15, 24], [16, 24], [17, 24], [15, 25], [16, 25]], SKIN[0]);
      // the fringe and the two long locks down the front
      p.ball(16, 12.2, 5.6, 2.6, HAIR, 0.1);
      for (const x of [10, 11, 21, 22]) for (let y = 14; y < 31; y++) p.set(x, y, HAIR[(x + y) % 3 === 0 ? 1 : x === 10 || x === 21 ? 2 : 3]);
      // the hood's lit rim round the face
      p.dots([[10, 11], [11, 9], [12, 8], [20, 8], [21, 9], [22, 11]], '#4b764d');
      p.outline(OUT);
      // almond eyes, brows, a small mouth
      p.dots([[13, 17], [14, 17], [18, 17], [19, 17]], EYE);
      p.dots([[14, 16], [18, 16]], '#3a3530');
      p.dots([[12, 15], [13, 15], [19, 15], [20, 15]], '#b0a788');
      p.dots([[15, 21], [16, 21]], '#a8786e');
      // the silver leaf clasp at the throat
      p.dots([[15, 27], [16, 27], [16, 26], [17, 26], [15, 28]], '#dde2e7');
      p.dots([[16, 28], [17, 27]], '#8b939c');
    },
  },
  /** the frog: leaf green, a cream throat, gold eyes on top, his acorn-cap hat */
  frog: {
    bg: { ramp: ['#4f7f78', '#62948a', '#78aa9c', '#92c0ae'], seed: 5 },
    draw(p) {
      const G = ['#33592a', '#45752f', '#5a933a', '#76ae49'];
      p.ball(16, 31, 13, 8, G); // shoulders
      p.ball(16, 18, 12.5, 8.2, G); // the wide head
      p.ball(16, 23.4, 8.5, 3.6, ['#b9b47e', '#d3cd96', '#e7e2b2'], 0.1); // the throat
      // eye bulges, gold eyes with a dark band, the eye stripe
      for (const ex of [9, 23]) {
        p.ball(ex, 11.5, 4.6, 4.4, G, 0.05);
        p.ball(ex, 11.6, 3, 3, ['#a87a1e', '#cf9e2e', '#e8c04c']);
        p.rect(ex - 2, 11, 4, 2, EYE);
        p.set(ex - 1, 10, SHINE);
      }
      p.line(5, 14, 9, 16, '#2a4423');
      p.line(27, 14, 23, 16, '#2a4423');
      // the acorn-cap hat between the eyes, tipped a little
      p.ball(16, 8.2, 4.4, 2.6, ['#5a3a1e', '#7a5028', '#98683a']);
      p.dots([[14, 7], [16, 7], [18, 8], [15, 9], [17, 9]], '#4a2e17');
      p.set(17, 4, '#5a3a1e');
      p.set(17, 5, '#7a5028');
      p.outline('#1f2b18');
      // the smile, nostrils
      p.line(10, 20, 13, 21, '#2a4423');
      p.line(13, 21, 19, 21, '#2a4423');
      p.line(19, 21, 22, 20, '#2a4423');
      p.dots([[14, 17], [18, 17]], '#2a4423');
    },
  },
  /** the bee: round and fuzzy, amber and black bands, big dark eyes, smoky wings */
  bee: {
    bg: { ramp: ['#b38f3c', '#c9a650', '#dcbd67', '#ecd486'], seed: 7 },
    draw(p) {
      const A = ['#8f5e14', '#b47a1e', '#d49a2a', '#eab94a'];
      const K = ['#16110d', '#241c16', '#352a20'];
      // the wings behind
      p.ball(7.4, 10.4, 5, 3.6, ['#a8b4b2', '#c6d0ce', '#e2e9e7'], 0.2);
      p.ball(24.6, 10.4, 5, 3.6, ['#a8b4b2', '#c6d0ce', '#e2e9e7'], 0.2);
      // body below, head
      p.ball(16, 31, 12, 8, A);
      p.ball(16, 28.6, 12.2, 2, K); // a black band
      p.ball(16, 32.6, 12.2, 1.6, K);
      p.ball(16, 17, 9.4, 8.6, A);
      // fuzz on the rim
      p.dots([[8, 11], [24, 11], [7, 15], [25, 15], [10, 9], [22, 9]], '#eab94a');
      // big dark eyes, a small smile
      for (const ex of [11, 21]) {
        p.ball(ex, 16, 2.6, 3.4, K, 0.2);
        p.set(ex - 1, 14, SHINE);
        p.set(ex - 1, 15, '#8d8a80');
      }
      p.dots([[14, 20], [15, 21], [16, 21], [17, 21], [18, 20]], '#5a3a10');
      // antennae
      p.line(13, 9, 11, 4, K[1]);
      p.line(19, 9, 21, 4, K[1]);
      p.dots([[10, 3], [11, 3], [21, 3], [22, 3]], K[1]);
      p.outline(OUT);
    },
  },
  /** the Elder: an old grey mouse, dew-drop spectacles, a patched shawl */
  // (the dark rework, Dec 7) Lanternhall's folk are wood elves now: a bust in a hood or with the hair loose, pale
  // skin, the long ears, on the night's slate ground. Same order as before (elder, lamplighter, baker, kid).
  /** Mother Alder: long silver hair, a circlet, a grey-green mantle with a dark wine lining at the throat */
  elder: {
    bg: NIGHT(11),
    draw(p) {
      elfBust(p, { cloak: ['#232b2a', '#323d3a', '#44524d', '#5a6a63'], hair: ['#8f949a', '#b4b8bd', '#d3d6da', '#eceef0'], skin: SKIN_ELF, long: true });
      p.dots([[11, 11], [12, 10], [13, 10], [14, 9], [15, 9], [16, 9], [17, 9], [18, 10], [19, 10], [20, 11]], '#c9d1d8');
      p.set(16, 8, '#eef2f6');
      p.dots([[14, 27], [15, 27], [16, 27], [17, 27], [15, 28], [16, 28]], '#5a1820');
      p.dots([[13, 19], [19, 19]], '#b39a8c');
    },
  },
  /** Wick, the lantern keeper: a slate-blue hood, dark hair, the glow of a lantern bead under his chin */
  lamplighter: {
    bg: NIGHT(4),
    draw(p) {
      elfBust(p, { hood: ['#161d27', '#1f2936', '#2b3848', '#3c4b5e'], cloak: ['#1b222b', '#262f3a', '#33404e', '#455466'], hair: ['#2c2622', '#3e352f', '#52473e', '#665a4e'], skin: SKIN_ELF, gaunt: true });
      p.ball(24, 27, 2.4, 2.4, ['#7fa86a', '#b4dc8e', '#e2f6c8']);
      p.dots([[24, 24], [24, 23]], '#a7b0ba');
    },
  },
  /** Bramble, the herb-wife: auburn hair tied back, a moss shawl, a sprig at her shoulder */
  baker: {
    bg: NIGHT(7),
    draw(p) {
      elfBust(p, { cloak: ['#1f2a1c', '#2c3a27', '#3b4c33', '#4f6343'], hair: ['#4a2618', '#6a3a22', '#8a4e2e', '#a8673c'], skin: SKIN_ELF });
      p.ball(16, 8.6, 3, 2.4, ['#4a2618', '#6a3a22', '#8a4e2e']);
      p.line(23, 28, 27, 22, '#55703f');
      p.dots([[26, 23], [25, 25], [27, 21]], '#8fae6a');
    },
  },
  /** Pip, the squire: young, short fair hair every which way, a leather jerkin, no hood */
  kid: {
    bg: NIGHT(9),
    draw(p) {
      elfBust(p, { cloak: ['#2a1f17', '#3b2c20', '#4f3b2b', '#654c37'], hair: ['#8a7a52', '#b0a06c', '#cfc08a', '#e6dba8'], skin: SKIN_ELF, young: true });
      p.dots([[10, 10], [12, 8], [14, 7], [18, 7], [20, 8], [22, 10]], '#e6dba8');
      p.dots([[14, 22], [18, 22]], '#d6a896');
    },
  },
  /** Old Toad, the oracle in the mere: old and unkind. Grey-olive hide thick with warts, one hard gold eye under a low
   *  lid, the other milk-pale and blind with a scar through it, mere weed hanging off his brow and his jaw. */
  toad: {
    bg: { ramp: ['#0c1012', '#121a1b', '#1a2424', '#232f2c'], seed: 23 },
    draw(p) {
      const T = ['#25261a', '#34351f', '#464527', '#5a5730'];
      p.ball(16, 31, 15.5, 9, T);
      p.ball(16, 19.5, 14.5, 8.4, T, -0.04);
      p.ball(16, 25.5, 10, 3.4, ['#6d6848', '#857f58', '#9c9567'], -0.05); // the old throat, yellowed
      // the good eye (left): hard gold, a flat slit, the lid low over it in a glare
      p.ball(8, 12, 5, 4.6, T, 0.04);
      p.ball(8, 12.8, 3.2, 2.8, ['#7a5410', '#a27418', '#c6922a']);
      p.rect(6, 13, 4, 1, EYE);
      p.ball(8, 10.4, 3.9, 2.5, T, 0.08);
      p.line(4, 11, 11, 12, '#1a1a10'); // the lid's hard edge, slanting down to the nose
      p.set(9, 14, '#e0b552');
      // the blind eye (right): milk pale, no pupil, a scar across it
      p.ball(24, 12, 5, 4.6, T, 0.04);
      p.ball(24, 12.6, 3.3, 3.1, ['#8e9a9c', '#b3bdbc', '#d4dad5'], 0.05);
      p.dots([[23, 12], [24, 13]], '#c4ccc8');
      p.line(21, 9, 27, 16, '#3a2c22');
      p.line(22, 9, 27, 15, '#5b4636');
      p.ball(24, 10.2, 3.8, 1.6, T, 0.05);
      // warts: raised lumps, lit on top, a shadow under
      const W = [[12, 15], [20, 14.5], [5.5, 18.5], [26.5, 18], [10, 19.5], [22.5, 20], [15, 13.5], [18.5, 17.5], [3.5, 22], [28, 22], [13.5, 19], [7, 26], [25, 26.5], [16, 29], [11, 28]];
      for (const [x, y] of W) {
        p.set(x, y, '#6a6638');
        p.set(x + 1, y, '#55522c');
        p.set(x, y - 1, '#7f7a45');
        p.set(x, y + 1, '#1c1d12');
      }
      p.outline('#121309');
      // the long mouth, corners turned down, nostrils
      p.line(3, 23, 8, 22, '#14140b');
      p.line(8, 22, 24, 22, '#14140b');
      p.line(24, 22, 29, 23, '#14140b');
      p.dots([[3, 24], [29, 24]], '#14140b');
      p.dots([[14, 17], [18, 17]], '#14140b');
      // mere weed: draped over the brow between the eyes, and a strand off the jaw
      const G = ['#1d2a18', '#2c3d20', '#41552a'];
      p.line(13, 9, 14, 13, G[1]);
      p.line(14, 9, 16, 15, G[2]);
      p.line(17, 9, 17, 14, G[1]);
      p.line(19, 10, 18, 13, G[0]);
      p.line(12, 9, 20, 10, G[2]);
      p.dots([[16, 16], [14, 14]], G[0]);
      p.line(27, 22, 28, 29, G[1]);
      p.line(28, 22, 30, 27, G[2]);
      p.line(5, 23, 4, 28, G[0]);
      p.dots([[29, 30], [4, 29]], G[0]);
    },
  },
  /** the weaver: a round fuzzy jumping spider, two huge shiny eyes, a cream band, tufts */
  weaver: {
    bg: { ramp: ['#7b8f94', '#90a4a8', '#a7babd', '#c0d1d2'], seed: 29 },
    draw(p) {
      const B = ['#3f2a1b', '#5a3d27', '#775235', '#926844'];
      p.ball(16, 32, 13, 8, B); // body below
      p.ball(16, 17, 11.5, 10, B); // the round head
      p.ball(16, 9.6, 8, 2.4, ['#bfae84', '#d8c79c', '#ebdcb4'], 0.1); // the cream band
      // tufts
      p.dots([[9, 6], [10, 5], [22, 5], [23, 6], [6, 10], [26, 10]], '#775235');
      // the two big front eyes (dark, glossy) and the small ones
      for (const ex of [11.5, 20.5]) {
        p.ball(ex, 17, 3.9, 3.9, ['#0d0a08', '#1c1511', '#33281f'], -0.15);
        const fx = Math.floor(ex);
        p.dots([[fx - 2, 16], [fx - 2, 15], [fx - 1, 14]], '#f4f1ea');
        p.set(fx - 1, 15, '#b9b4aa');
        p.set(fx + 1, 19, '#6f6a62');
      }
      p.dots([[6, 13], [26, 13], [8, 11], [24, 11]], '#1a1410');
      // pedipalps, fuzzy pale bulbs
      p.ball(12.6, 24.8, 1.7, 1.6, ['#8a6c4a', '#a58660', '#c4a47a']);
      p.ball(19.4, 24.8, 1.7, 1.6, ['#8a6c4a', '#a58660', '#c4a47a']);
      p.outline(OUT);
    },
  },
  /** the snail: a swirled amber shell, a soft grey body, eye stalks */
  snail: {
    bg: { ramp: ['#6e8656', '#839b68', '#99b07c', '#b2c695'], seed: 31 },
    draw(p) {
      const S = ['#7c4e22', '#a06a30', '#c38a44', '#deac62', '#efc988'];
      const G = ['#5e6260', '#787c79', '#949894', '#aeb2ad'];
      // body along the bottom, head up at the left
      p.ball(15, 30, 14, 4.5, G);
      p.ball(8.5, 22, 4.6, 6.6, G);
      // the shell
      p.ball(19.5, 18, 9.4, 9.4, S);
      // the swirl
      for (let a = 0.4; a < 3.05 * Math.PI; a += 0.05) {
        const r = 0.9 + a * 0.82;
        p.set(19.5 + Math.cos(a) * r, 18 + Math.sin(a) * r, '#6b4119');
        if (a > 2.2 && a < 2.9 * Math.PI) p.set(19.5 + Math.cos(a) * (r + 1.05), 18 + Math.sin(a) * (r + 1.05), '#efc988');
      }
      // eye stalks with dark bulbs
      p.line(7, 16, 5, 8, G[1]);
      p.line(10, 16, 11, 8, G[1]);
      p.dots([[4, 7], [5, 7], [4, 6], [11, 7], [12, 7], [11, 6]], '#2b2a28');
      p.outline(OUT);
      p.dots([[6, 23], [7, 24], [8, 24], [9, 23]], '#3d3f3d'); // a smile
      p.set(4, 6, '#d8d6cf');
      p.set(11, 6, '#d8d6cf');
    },
  },
  /** the ant foreman: red-brown, a yellow seed-husk hard hat, antennae, a twig */
  ant: {
    bg: { ramp: ['#a58a5e', '#bb9f72', '#cfb588', '#e0c9a0'], seed: 37 },
    draw(p) {
      const R = ['#33160f', '#4c2217', '#682f20', '#84402c'];
      p.ball(16, 32, 9, 6, R); // the thorax below
      p.ball(16, 18, 8, 7.4, R); // the head
      // the hard hat
      p.ball(16, 11.6, 7.4, 3.6, ['#8f6c22', '#b38a2e', '#d1a83e', '#e6c25a']);
      p.rect(8, 13, 16, 1, '#8f6c22');
      // antennae, elbowed
      p.line(11, 10, 7, 6, R[1]);
      p.line(7, 6, 4, 8, R[1]);
      p.line(21, 10, 25, 6, R[1]);
      p.line(25, 6, 28, 8, R[1]);
      // eyes, mandibles
      for (const ex of [11, 20]) {
        p.rect(ex, 16, 2, 2, EYE);
        p.set(ex, 16, SHINE);
      }
      p.dots([[13, 24], [14, 25], [18, 25], [19, 24]], R[0]);
      // the twig
      p.line(20, 31, 30, 22, '#7d5a34');
      p.line(26, 25, 28, 28, '#7d5a34');
      p.set(29, 22, '#8aa24a');
      p.outline(OUT);
    },
  },
  /** the robin: olive-brown, the warm orange breast, a bright dark eye */
  /** the carrion crow (the old robin's slot): a black head in profile, a heavy grey beak, a pale eye */
  robin: {
    bg: NIGHT(2),
    draw(p) {
      const F = ['#0e0f12', '#17191d', '#22252b', '#2f333b'];
      p.ball(15, 31, 12, 8, F);
      p.ball(14, 17, 8.6, 8, F, 0.05);
      // the beak: long, deep, down-curved at the tip
      for (let k = 0; k < 9; k++) {
        const x = 21 + k, h = 3.2 - k * 0.3;
        for (let y = Math.round(16 - h * 0.4); y <= Math.round(16 + h * 0.6 + (k > 6 ? 1 : 0)); y++) p.set(x, y, k < 3 ? '#3b3e44' : y < 16 ? '#5a5e66' : '#44484f');
      }
      p.outline('#07080a');
      p.dots([[17, 14], [18, 14]], '#c9ccd2');
      p.set(17, 14, '#0a0a0c');
      p.dots([[10, 12], [11, 11], [12, 11]], '#3a4050');
    },
  },
};

const cache = new Map();

/** the portrait grid for `who` (cached) */
function grid(who) {
  if (cache.has(who)) return cache.get(who);
  const c = CAST[who === 'elf' ? 'mouse' : who]; // (the elf is the first slot, `mouse`)
  if (!c) return null;
  const fig = new Pix();
  c.draw(fig);
  const g = framed(c.bg, fig);
  cache.set(who, g);
  return g;
}

/** who has a portrait */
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
