import * as THREE from 'three';
import { U } from '../../engine/material.js';
import { ramp, rampLinear } from '../../engine/palette.js';
import { Particles } from '../../engine/particles.js';
import { Rng, vnoise, smoothstep, clamp, lerp } from '../../engine/noise.js';
import { SHARED_UNIFORMS, SHADER_COMMON } from '../homestead/water-surface.js';
import './water-ramps.js';

// The overflow (docs/tinywood/water.md): where the Puddle would spill over, a thin wet runnel creeps through the moss
// to the south rim and a thread of water drops off the lip, fraying into drops that fall all the way into the cloud
// sea. It swells after rain and thins to the odd drip in a hard frost.
//
// The spot is the rim point nearest the Puddle's southern shore (L.rimPoint), so it reads as the Puddle's own
// overflow from the default camera (the south rim faces it).

const TAU = Math.PI * 2;

const VERT = /* glsl */ `
in vec4 aT; // x: across (-1..1), y: metres along the flow, z: kind (0 the runnel on the moss, 1 the falling thread), w: fray start (m)
out vec3 vWorld;
out vec4 vT;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vT = aT;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
precision highp float;
precision highp int;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oNormal;
${SHARED_UNIFORMS}
uniform float uRampT;
uniform float uRampMud;
uniform float uFlow;    // 0 dry (frozen) .. 1 .. 2 (after rain)
uniform float uNightK;
in vec3 vWorld;
in vec4 vT;
${SHADER_COMMON}
void main() {
  if (uPass > 0.5) discard;
  ivec2 pix = ivec2(gl_FragCoord.xy) + ivec2(uPixOrigin);
  float bay = bayer4(pix);
  float t = uTime;
  float season = floor(mod(uSeason, 4.0));
  float across = vT.x, s = vT.y;
  bool thread = vT.z > 0.5;
  // the live water: a thin thread down the middle (wandering a little), wider after rain; the wet banks stay
  float wan = thread ? 0.0 : (iNoise2(vec2(s * 1.3, 2.7)) - 0.5) * 0.5;
  float liveW = clamp(0.16 + 0.2 * uFlow, 0.0, 1.0) * (thread ? 2.2 : 1.0);
  bool live = abs(across - wan) < liveW;
  float tone;
  vec3 col;
  if (!thread) {
    // the runnel: wet dark mud banks, a thin film of water down the middle with light dashes moving downhill
    if (!live) {
      // wet dark mud, a ragged edge into the moss (the moss's own colour shows past the band's teeth)
      if (abs(across) > 0.72 + 0.25 * iNoise2(vec2(s * 4.0, across * 2.0))) discard;
      col = pal(uRampMud, 1.0 + step(0.6, abs(across)) + step(bay, 0.25), season);
    } else {
      float dash = step(0.6, iNoise(vec3(across * 3.0, s * 3.2 - t * 1.4, t * 0.2)));
      tone = 2.0 + dash * 2.5 + step(bay, 0.25);
      col = pal(uRampT, tone, season);
    }
  } else {
    // the thread: pale grey cyan streaks running down, darker gaps; it frays into drops below its fray point
    if (!live && uFlow < 0.6) discard;
    float fray = smoothstep(vT.w, vT.w + 2.2, s);
    float col0 = floor(float(pix.x) * 0.5);
    float n = iNoise(vec3(col0 * 0.7, s * 2.2 - t * 4.2, col0 * 0.13 + t * 0.1));
    if (n < fray * 0.85) discard;
    tone = 4.0 + 2.0 * step(0.55, n) + step(bay, 0.2) - step(n, 0.3);
    col = pal(uRampT, clamp(tone, 0.0, 7.0), season);
  }
  vec3 tint = mix(uShadeTint, uSunTint, 0.6);
  col *= tint;
  col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), uWeatherGrey * 0.45);
  if (uNightK > 0.001) col = mix(col, pal(uRampT, thread ? 2.0 : 1.0, season) * mix(tint, vec3(0.9), 0.4), uNightK * 0.8);
  vec3 N = thread ? normalize(vec3(cameraPosition.x - vWorld.x, 0.0, cameraPosition.z - vWorld.z)) : vec3(0.0, 1.0, 0.0);
  vec3 vn = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  oColor = vec4(col, 0.0);
  oNormal = vec4(vn * 0.5 + 0.5, thread ? 0.3 : -1.0);
}
`;

export function buildTrickle({ L, H, scene, world }) {
  const P = L.PUDDLE;
  // the rim point nearest the Puddle's southern shore
  const [sx, sz] = L.toWorld(P, 0, P.rz);
  let best = null;
  for (let a = (60 * Math.PI) / 180; a < (150 * Math.PI) / 180; a += 0.004) {
    const [x, z] = L.rimPoint(a);
    const d = Math.hypot(x - sx, z - sz);
    if (!best || d < best.d) best = { a, d, x, z };
  }
  const a = best.a;
  // the rim's outward normal there (the gradient of edgeDist)
  const e = 0.2;
  let nx = -(L.edgeDist(best.x + e, best.z) - L.edgeDist(best.x - e, best.z));
  let nz = -(L.edgeDist(best.x, best.z + e) - L.edgeDist(best.x, best.z - e));
  const nl = Math.hypot(nx, nz) || 1;
  nx /= nl;
  nz /= nl;
  const px = -nz, pz = nx;
  // the lip: just inside the rim where the ground starts to roll over
  const lip = { x: best.x - nx * 0.08, z: best.z - nz * 0.08 };
  lip.y = H(lip.x, lip.z);

  const pos = [], att = [], idx = [];
  // ---- the runnel: from 3 m inside, winding a little, down to the lip ----
  const RL = 3.2, NR = 26, hw = 0.16;
  const pts = [];
  for (let k = 0; k <= NR; k++) {
    const f = k / NR;
    const back = (1 - f) * RL;
    const wig = Math.sin(f * 5.3 + 1.1) * 0.22 * (1 - f) + (vnoise(f * 4, 3.3, 951) - 0.5) * 0.2;
    const x = lip.x - nx * back + px * wig, z = lip.z - nz * back + pz * wig;
    pts.push([x, z, f * RL]);
  }
  for (let k = 0; k <= NR; k++) {
    const [x, z, s] = pts[k];
    const [x2, z2] = pts[Math.min(NR, k + 1)];
    const [x1, z1] = pts[Math.max(0, k - 1)];
    let tx = x2 - x1, tz = z2 - z1;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const w = hw * (0.8 + 0.4 * vnoise(s * 2.1, 7.7, 953));
    for (const side of [-1, 1]) {
      const qx = x - tz * w * side, qz = z + tx * w * side;
      pos.push(qx, H(qx, qz) + 0.025, qz);
      att.push(side, s, 0, 0);
    }
  }
  for (let k = 0; k < NR; k++) {
    const o = k * 2;
    idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
  }
  // ---- the thread: a thin five-sided tube from just over the lip, falling (a slight outward curve at the top) ----
  const T0 = pos.length / 3;
  const NT = 30, ring = 5, len = 7.5, fray = 2.4;
  const top = { x: lip.x + nx * 0.18, y: lip.y - 0.02, z: lip.z + nz * 0.18 };
  for (let k = 0; k <= NT; k++) {
    const f = k / NT;
    const s = f * len;
    const out = 0.22 * Math.sqrt(f) + 0.05;
    const cx = top.x + nx * out, cz = top.z + nz * out, y = top.y - s;
    const r = lerp(0.1, 0.06, f);
    for (let j = 0; j < ring; j++) {
      const t = (j / ring) * TAU;
      const ox = Math.cos(t) * r, oz = Math.sin(t) * r;
      pos.push(cx + ox, y, cz + oz);
      att.push(Math.cos(t), s, 1, fray);
    }
  }
  for (let k = 0; k < NT; k++) {
    for (let j = 0; j < ring; j++) {
      const a0 = T0 + k * ring + j, b0 = T0 + k * ring + ((j + 1) % ring);
      idx.push(a0, b0, a0 + ring, b0, b0 + ring, a0 + ring);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(att, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { ...U, uRampT: { value: ramp('twater.trickle') }, uRampMud: { value: ramp('twater.mud') }, uFlow: { value: 1 }, uNightK: { value: 0 } },
    side: THREE.DoubleSide,
  });
  mat.name = 'water:trickle';
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'water:trickle';
  scene.add(mesh);

  // ---- drops: off the thread's frayed end, all the way down into the cloud sea ----
  const ps = new Particles({ capacity: 120, lit: 0.6, name: 'water:trickleDrops' });
  scene.add(ps.points);
  const rng = new Rng(9561);
  const cA = rampLinear('twater.trickle', 6), cB = rampLinear('twater.trickle', 5);
  const EM = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, gravity: 14, drag: 0.05, life: 2.6, size: 2, color: cA, shape: 1, glow: 0 };
  let acc = 0;
  const foot = { x: top.x + nx * 0.27, y: top.y - len, z: top.z + nz * 0.27 };
  function update(dt, t, K) {
    const flow = K.flow;
    mat.uniforms.uFlow.value = flow;
    mat.uniforms.uNightK.value = K.night;
    acc += dt * (1.2 + 6 * flow);
    while (acc > 1) {
      acc -= 1;
      const yStart = rng.chance(0.25) ? top.y - rng.float(1.5, 4.5) : foot.y + rng.float(0, 1.2);
      EM.x = foot.x + rng.float(-0.06, 0.06);
      EM.z = foot.z + rng.float(-0.06, 0.06);
      EM.y = yStart;
      EM.vx = nx * rng.float(0.05, 0.25) + (K.windX ?? 0) * 0.3;
      EM.vz = nz * rng.float(0.05, 0.25) + (K.windZ ?? 0) * 0.3;
      EM.vy = -rng.float(1.5, 3.0);
      EM.life = rng.float(1.8, 2.7);
      EM.size = rng.chance(0.4) ? 3 : 2;
      EM.color = rng.chance(0.5) ? cA : cB;
      ps.emit(EM);
    }
    ps.update(dt);
  }
  const zone = world.addZone?.({ kind: 'river', pos: new THREE.Vector3(lip.x, lip.y - 1, lip.z), r: 5, gain: 0.18 });
  return { mesh, ps, lip, top, foot, a, update, zone, tris: idx.length / 3, anchor: { x: lip.x, y: lip.y, z: lip.z, nx, nz, foot } };
}
