#!/usr/bin/env node
// Tiny Wood's top-down plan (the expansion's map, for the area builders): every piece's ground hill-shaded by height,
// the cloud gaps, the rims, the trails, the joins (the giant root, the log and its boughs, the stairs, the waterfall),
// the trunk's ledges, the areas' names and every site, in headless Chrome (a canvas, labels in Outfit-ish sans).
//
//   node scenes/tinywood/plan-map.mjs [--out exports/review/tinywood/expand/map-plan.png] [--px 4] [--port 5351]
//
// Needs a dev server (it imports layout.js in the page).
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../tools/cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const PX = parseFloat(opt('px', '4'));
const PORT = opt('port', process.env.ISLE_PORT || '5351');
const out = path.resolve(ROOT, opt('out', 'exports/review/tinywood/expand/map-plan.png'));
const labels = !args.includes('--bare');

const PAGE = `(async () => {
  const L = await import('/scenes/tinywood/layout.js?v=' + Date.now());
  const B = L.BOUNDS, PX = ${PX};
  const W = Math.round((B.x1 - B.x0) * PX), H = Math.round((B.z1 - B.z0) * PX);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H + 60;
  document.body.style.margin = '0';
  document.body.appendChild(cv);
  const g = cv.getContext('2d');
  g.fillStyle = '#141823'; g.fillRect(0, 0, cv.width, cv.height);
  const img = g.createImageData(W, H);
  const X = (x) => (x - B.x0) * PX, Z = (z) => (z - B.z0) * PX;
  const hcol = (h) => {
    // the ground by height: deep ledges teal-green, the heart moss green, high ground olive, the tops warm stone
    const stops = [[-14, [46, 92, 86]], [-6, [70, 120, 84]], [0, [96, 140, 70]], [6, [122, 146, 70]], [14, [150, 146, 92]], [24, [176, 160, 120]], [40, [214, 204, 180]]];
    for (let i = 0; i < stops.length - 1; i++) {
      const [h0, c0] = stops[i], [h1, c1] = stops[i + 1];
      if (h <= h1 || i === stops.length - 2) {
        const t = Math.max(0, Math.min(1, (h - h0) / (h1 - h0)));
        return c0.map((v, k) => v + (c1[k] - v) * t);
      }
    }
  };
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = B.x0 + (i + 0.5) / PX, z = B.z0 + (j + 0.5) / PX;
      const k = (j * W + i) * 4;
      let c;
      const sh = L.sheetAt(x, z);
      if (!sh) { c = [28, 32, 46]; if (((i >> 3) + (j >> 3)) % 2) c = [32, 36, 52]; }
      else {
        const h = L.height(x, z);
        const n = L.normalAt(x, z, 0.5);
        const shade = Math.max(0.2, n[0] * -0.5 + n[1] * 0.7 + n[2] * -0.5);
        c = hcol(h).map((v) => v * (0.55 + 0.55 * shade));
        const wl = L.waterLevelAt(x, z);
        if (wl !== null && wl > h + 0.02) c = [60, 110, 140].map((v) => v * (0.85 + 0.1 * shade));
        const s = L.surfaceAt(x, z);
        if (s === 'soil') c = c.map((v, q) => v * 0.6 + [150, 110, 80][q] * 0.4);
        if (s === 'stone') c = c.map((v, q) => v * 0.5 + [170, 168, 160][q] * 0.5);
        // contour lines every 2 m
        const hh = L.height(x, z), hr = L.height(x + 1 / PX, z), hd = L.height(x, z + 1 / PX);
        if (Math.floor(hh / 2) !== Math.floor(hr / 2) || Math.floor(hh / 2) !== Math.floor(hd / 2)) c = c.map((v) => v * 0.72);
      }
      img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // the rims
  g.lineWidth = 1.5;
  for (const P of L.PIECES) {
    g.strokeStyle = P.id === 'heart' ? '#EDEFF2' : '#B08CFF';
    g.beginPath();
    P.rimPolygon(360).forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))));
    g.closePath(); g.stroke();
  }
  // the trunk
  if (L.TRUNK && L.SITES.grTrunk) {
    g.fillStyle = 'rgba(70,52,40,0.95)'; g.strokeStyle = '#EDEFF2'; g.lineWidth = 1;
    g.beginPath(); g.arc(X(L.TRUNK.x), Z(L.TRUNK.z), L.TRUNK.R * PX, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  // trails
  for (const p of L.PATHS) {
    g.strokeStyle = p.heart ? 'rgba(200,150,110,0.95)' : 'rgba(255,190,120,1)';
    g.lineWidth = Math.max(1.5, p.w * 2 * PX * 0.7);
    g.beginPath();
    p.line.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))));
    g.stroke();
  }
  // the joins and the structures (each with a walk line [[x, z, y], ...] and a half width)
  for (const s of L.STRUCTURES || []) {
    g.strokeStyle = s.colour || '#6E2BF0';
    g.lineWidth = Math.max(2, s.hw * 2 * PX);
    g.globalAlpha = 0.85;
    for (const line of s.lines || [s.line]) {
      if (!line) continue;
      g.beginPath();
      line.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))));
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  // routes (thin)
  g.setLineDash([4, 4]);
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  for (const r of L.ROUTES) {
    if (L.PATHS.some((p) => p.name === r.name && p.heart)) continue;
    g.beginPath();
    r.pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))));
    g.stroke();
  }
  g.setLineDash([]);
  if (${labels}) {
    g.font = '600 ' + Math.round(3.2 * PX) + 'px Helvetica, Arial, sans-serif';
    g.textAlign = 'center';
    const tag = (x, z, t, col = '#EDEFF2', size = 1) => {
      g.font = '600 ' + Math.round(2.6 * PX * size) + 'px Helvetica, Arial, sans-serif';
      g.lineWidth = 3; g.strokeStyle = 'rgba(20,24,35,0.85)'; g.strokeText(t, X(x), Z(z)); g.fillStyle = col; g.fillText(t, X(x), Z(z));
    };
    for (const A of L.AREAS || []) tag(A.x, A.z - 6, A.name + '  ' + A.y0 + '..' + A.y1 + ' m', '#FFE08A', 1.5);
    const seen = new Set();
    for (const [k, s] of Object.entries(L.SITES)) {
      if (!s || typeof s.x !== 'number' || !s.area) continue;
      g.fillStyle = '#FFE08A';
      g.beginPath(); g.arc(X(s.x), Z(s.z), 2.2, 0, Math.PI * 2); g.fill();
      tag(s.x, s.z - 1.2, k, '#EDEFF2', 0.55);
    }
    for (const k of ['hamlet', 'puddle', 'fairyRing', 'stump', 'meadow', 'knoll', 'ferns', 'web']) tag(L.SITES[k].x, L.SITES[k].z, L.SITES[k].name, '#EDEFF2', 1);
  }
  // scale bar and north
  g.fillStyle = '#EDEFF2';
  g.fillRect(20, H + 30, 20 * PX, 4);
  g.font = '600 14px Helvetica, Arial, sans-serif'; g.textAlign = 'left';
  g.fillText('20 m   north up, +x east. Lilac: lobe rims; white: the heart; orange: trails (bright: new); violet: the joins; dashed: walk-test routes', 30 + 20 * PX, H + 38);
  return JSON.stringify({ w: cv.width, h: cv.height });
})()`;

const c = await launch({ width: 600, height: 400 });
try {
  await c.goto(`http://localhost:${PORT}/tools/blank.html`, 100);
  const dim = JSON.parse(await c.evaluate(PAGE, 240000));
  await c.send('Emulation.setDeviceMetricsOverride', { width: dim.w, height: dim.h, deviceScaleFactor: 1, mobile: false });
  const png = await c.screenshot();
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(png, 'base64'));
  console.log(`wrote ${path.relative(ROOT, out)} (${dim.w} x ${dim.h})`);
  const bad = c.logs.filter((l) => /error|exception/i.test(l));
  if (bad.length) console.log(bad.slice(0, 10).join('\n'));
} finally {
  await c.close();
}
