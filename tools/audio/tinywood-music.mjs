// Renders Tiny Wood's music (tools/audio/tinywood-scores.mjs, the dark score) into the scene's audio folder, with
// level meters, since nobody here can listen: peak and RMS, the RMS of every four bars, how the energy splits by band
// (lows, mids, presence, air), and for the loops a seam check (the file laid over itself the way sound.js plays it:
// the RMS of each second from 8 s before the join to 8 s after, and the biggest step between two of those seconds).
//   node tools/audio/tinywood-music.mjs                 all six, then the mixes
//   node tools/audio/tinywood-music.mjs mother          some of them (any part of the name)
//   node tools/audio/tinywood-music.mjs gloam --stems   each instrument's level too
//   node tools/audio/tinywood-music.mjs --wav DIR       keep the WAVs in DIR as well
// Out: scenes/tinywood/audio/<name>.m4a (AAC 128 kbps, afconvert). The mixes (tinywood-combat-mix: the combat stem
// over the main theme at the game's levels, MIX in scenes/tinywood/sound-notes.js) are for the ear only; the game
// never loads them. They are made whenever both of their files were rendered in the same run.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync, statSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { session, SR } from './crypt-kit.mjs';
import { SCORES, MIXES } from './tinywood-scores.mjs';
import { MIX } from '../../scenes/tinywood/sound-notes.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const keepDir = flags.has('--wav') ? args[args.indexOf('--wav') + 1] : null;
const wanted = args.filter((a) => !a.startsWith('--') && a !== keepDir);
const names = Object.keys(SCORES).filter((n) => !wanted.length || wanted.some((w) => n.includes(w)));
const dbs = (x) => (20 * Math.log10(Math.max(x, 1e-9))).toFixed(1);
const BITRATE = '128000';

function readWav(path) {
  const b = readFileSync(path);
  const n = (b.length - 44) / 6;
  const l = new Float32Array(n), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { l[i] = b.readIntLE(44 + i * 6, 3) / 8388607; r[i] = b.readIntLE(47 + i * 6, 3) / 8388607; }
  return [l, r];
}
function writeWav(path, [l, r]) {
  const n = l.length;
  const data = Buffer.alloc(n * 6);
  for (let i = 0; i < n; i++) {
    data.writeIntLE(Math.round(Math.max(-1, Math.min(1, l[i])) * 8388607), i * 6, 3);
    data.writeIntLE(Math.round(Math.max(-1, Math.min(1, r[i])) * 8388607), i * 6 + 3, 3);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 6, 28);
  head.writeUInt16LE(6, 32); head.writeUInt16LE(24, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([head, data]));
}
function meters([l, r], loop, bar) {
  const n = l.length;
  let pk = 0, e = 0;
  for (let i = 0; i < n; i++) { pk = Math.max(pk, Math.abs(l[i]), Math.abs(r[i])); e += (l[i] ** 2 + r[i] ** 2) / 2; }
  // bands: one-pole splits at 250 Hz, 2 kHz and 6 kHz on the mid signal
  const cut = (f) => 1 - Math.exp(-2 * Math.PI * f / SR);
  const a1 = cut(250), a2 = cut(2000), a3 = cut(6000);
  let p1 = 0, p2 = 0, p3 = 0;
  const band = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const m = (l[i] + r[i]) / 2;
    p1 += a1 * (m - p1); p2 += a2 * (m - p2); p3 += a3 * (m - p3);
    band[0] += p1 * p1; band[1] += (p2 - p1) ** 2; band[2] += (p3 - p2) ** 2; band[3] += (m - p3) ** 2;
  }
  const tot = band.reduce((a, x) => a + x, 0);
  // four bars at a time, and the loudest 400 ms
  const blocks = [];
  const bl = Math.round(4 * bar * SR);
  for (let s = 0; s < n; s += bl) {
    let q = 0, c = 0;
    for (let i = s; i < Math.min(n, s + bl); i++, c++) q += (l[i] ** 2 + r[i] ** 2) / 2;
    blocks.push(dbs(Math.sqrt(q / c)));
  }
  const w = Math.round(0.4 * SR);
  let best = 0;
  for (let s = 0; s + w <= n; s += w / 4) {
    let q = 0;
    for (let i = s; i < s + w; i += 4) q += (l[i] ** 2 + r[i] ** 2) / 2;
    best = Math.max(best, Math.sqrt(q / (w / 4)));
  }
  const out = { peak: dbs(pk), rms: dbs(Math.sqrt(e / n)), loud: dbs(best), blocks, bands: band.map((x) => `${(100 * x / tot).toFixed(0)}%`) };
  if (loop) {
    // the seam: pass two starts at `loop` while pass one's tail fades; RMS per second across it
    const off = Math.round(loop * SR);
    const sec = [];
    for (let s = loop - 8; s < loop + 8; s++) {
      let q = 0, c = 0;
      for (let i = s * SR; i < (s + 1) * SR; i++, c++) {
        const a = i < n ? (l[i] + r[i]) / 2 : 0;
        const b = i - off >= 0 && i - off < n ? (l[i - off] + r[i - off]) / 2 : 0;
        q += (a + b) ** 2;
      }
      sec.push(20 * Math.log10(Math.max(Math.sqrt(q / c), 1e-9)));
    }
    out.seam = sec.map((x) => x.toFixed(1));
    // the step over the join itself (the second before it to the second after), beside the biggest step anywhere
    // else in these sixteen seconds: a seam that is no rougher than the music round it cannot be picked out
    const steps = sec.slice(1).map((x, i) => Math.abs(x - sec[i]));
    out.seamStep = steps[7].toFixed(1);
    out.seamElse = Math.max(...steps.filter((_, i) => i !== 7)).toFixed(1);
  }
  return out;
}

const dest = join(root, 'scenes/tinywood/audio');
mkdirSync(dest, { recursive: true });
const wavs = {};
const encode = (wav, name) => {
  const m4a = join(dest, `${name}.m4a`);
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', BITRATE, '-q', '127', wav, m4a]);
  if (keepDir) { mkdirSync(keepDir, { recursive: true }); copyFileSync(wav, join(keepDir, `${name}.wav`)); }
  console.log(`    -> scenes/tinywood/audio/${name}.m4a  ${(statSync(m4a).size / 1e6).toFixed(2)} MB`);
};
const report = (name, sec, m, took) => {
  console.log(`${name}  ${sec} s  peak ${m.peak} dBFS  rms ${m.rms} dBFS  loudest 400 ms ${m.loud}${took ? `  (${took} s)` : ''}`);
  console.log(`    every 4 bars: ${m.blocks.join(' ')}`);
  console.log(`    bands (<250 Hz, 250-2k, 2k-6k, >6k): ${m.bands.join(' ')}`);
  if (m.seam) console.log(`    seam, 8 s each side of the join: ${m.seam.join(' ')}\n    step over the join ${m.seamStep} dB (the biggest step elsewhere ${m.seamElse} dB)`);
};
for (const name of names) {
  const s = SCORES[name];
  const t0 = Date.now();
  const k = session({ duration: s.duration, seed: s.seed });
  s.score(k);
  const wav = join(tmpdir(), `${name}.wav`);
  k.render(wav, { trim: s.trim ?? 0, fadeOut: s.fadeOut ?? 0.8, stems: flags.has('--stems'), rt60: s.rt60 ?? 3.4, wet: s.wet ?? 0.5 });
  const pcm = readWav(wav);
  wavs[name] = pcm;
  report(name, s.duration, meters(pcm, s.loop, s.bar || 4), ((Date.now() - t0) / 1000).toFixed(1));
  encode(wav, name);
  rmSync(wav);
}
for (const [name, parts] of MIXES) {
  if (!parts.every(([f]) => wavs[f])) continue;
  const n = Math.max(...parts.map(([f]) => wavs[f][0].length));
  const l = new Float32Array(n), r = new Float32Array(n);
  for (const [f, g0] of parts) {
    const g = (typeof g0 === 'string' ? MIX[g0] : g0) * MIX.music;
    const [a, b] = wavs[f];
    for (let i = 0; i < a.length; i++) { l[i] += a[i] * g; r[i] += b[i] * g; }
  }
  const wav = join(tmpdir(), `${name}.wav`);
  writeWav(wav, [l, r]);
  report(`${name} (as the game plays it: the music bus at ${MIX.music})`, (n / SR).toFixed(0), meters([l, r], SCORES[parts[0][0]].loop, SCORES[parts[0][0]].bar || 4));
  encode(wav, name);
  rmSync(wav);
}
