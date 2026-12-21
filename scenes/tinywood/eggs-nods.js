import * as THREE from 'three';
import { BELL_NOTES } from '../monastery/sound-notes.js';
import { V3, TAU, DEG, ease, easeOut, back, clamp, smoothstep, lerp, paint, meshOf, mergeList, mergeColored, Glows, lin, freeSpot } from './eggs-kit.js';

// The three nods to the other worlds: Homestead's cat (a giant ginger eye rises over the east rim at dusk, looks at you,
// blinks slowly and purrs), the Crypt's fish key (half buried in the south rim's soil; turn it and old crypt coins
// tumble out into the clouds), the Monastery's brass bell (lost in the ferns; ring it and the Monastery's chord rolls
// through the wood).

const smooth = (a, b, t) => smoothstep(a, b, t);

// ======================================================================================================================
// 1. the giant eye: Homestead's cat peeks at the wood

/** a ring-by-ring grid (nu rings x nv around, closed round) from f(i, j, o) -> o.{x, y, z, light, blend} */
function ringGrid(nu, nv, f) {
  const pos = [], col = [], idx = [];
  const o = { x: 0, y: 0, z: 0, light: 0, blend: 0 };
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j < nv; j++) {
      o.light = 0;
      o.blend = 0;
      f(i, j, o);
      pos.push(o.x, o.y, o.z);
      col.push(0.5 + o.light, o.blend, 0);
    }
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * nv + j, b = i * nv + ((j + 1) % nv), c = (i + 1) * nv + ((j + 1) % nv), d = (i + 1) * nv + j;
      idx.push(a, d, b, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** a sphere band in its own frame: polar angle th0..th1 from +y, all the way round, radius r; tone from f(th, ph) */
function shell(r, th0, th1, nth, nph, f = null) {
  return ringGrid(nth, nph, (i, j, o) => {
    const th = lerp(th0, th1, i / nth), ph = (j / nph) * TAU;
    o.x = r * Math.sin(th) * Math.sin(ph);
    o.y = r * Math.cos(th);
    o.z = r * Math.sin(th) * Math.cos(ph);
    if (f) f(th, ph, o);
  });
}

export function giantEye(K) {
  const { scene, world, L, M, fx, rig, engine } = K;
  // ---- the model (local: +z towards the viewer, +y up, origin the eye's centre) ----
  const A = 5.4, B = 4.0, TILT = 0.16; // the eye's opening: half width, half height, outer corner up
  const RE = 6.3; // the eyeball
  const ZE = 0.2; // the eyeball's centre (its front bulges about 2 m out of the fur)
  const almond = (ph, s = 1) => {
    // an almond: round above and below, a little pointed at the corners, the outer (+x) corner raised
    const c = Math.cos(ph), sn = Math.sin(ph);
    const pinch = 1 - 0.1 * Math.pow(Math.abs(c), 6);
    let x = A * c * s, y = B * sn * pinch * s;
    const ct = Math.cos(TILT), st = Math.sin(TILT);
    return [x * ct - y * st, x * st + y * ct];
  };
  // the fur's surface: a broad dome round a centre below and to the nose side (-x) of the eye
  // the head: its middle off to the nose side (-x) and a little down; the whole head is rolled (a curious head tilt)
  // so the other eye and the muzzle sit low, behind the clod, and one ear points up past this eye
  const FC = { x: -7.5, y: -2.5, rx: 17, ry: 15, h: 12, z0: -8.6 };
  const ROLL = 0.9;
  const furZ = (x, y) => {
    const u = (x - FC.x) / FC.rx, v = (y - FC.y) / FC.ry;
    return FC.h * Math.sqrt(Math.max(0, 1 - u * u - v * v)) + FC.z0 + 0.25 * Math.sin(x * 1.3 + y * 0.7) * Math.sin(y * 1.1);
  };
  const ballZ = (x, y) => ZE + Math.sqrt(Math.max(0, RE * RE - x * x - y * y));
  const outer = (ph) => {
    // where the ray from the eye at angle ph meets the fur's outline ellipse (solve |(t d - c) / r| = 1)
    const dx = Math.cos(ph), dy = Math.sin(ph);
    const ax = dx / FC.rx, ay = dy / FC.ry, cx = -FC.x / FC.rx, cy = -FC.y / FC.ry;
    const qa = ax * ax + ay * ay, qb = 2 * (ax * cx + ay * cy), qc = cx * cx + cy * cy - 1;
    const t = (-qb + Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc))) / (2 * qa);
    return [dx * t * 0.985, dy * t * 0.985];
  };
  const NV = 96, NU = 22;
  const furGeo = ringGrid(NU, NV, (i, j, o) => {
    const ph = (j / NV) * TAU;
    const [ix, iy] = almond(ph);
    let x, y, z;
    if (i < 2) {
      // (under the lid's rim: the rim mesh draws these)
      [x, y] = almond(ph, 1.1);
      z = ballZ(ix, iy) + 0.2;
      o.light = -0.1;
    } else if (i === 2) {
      [x, y] = almond(ph, 1.16);
      z = Math.max(furZ(x, y) + 0.45, ballZ(ix, iy) + 0.18);
      o.light = -0.06;
      o.blend = 0.55;
    } else if (i < NU) {
      const w = Math.pow((i - 2) / (NU - 3), 1.45);
      const [ox, oy] = outer(ph);
      const [ax, ay] = almond(ph, 1.16);
      x = lerp(ax, ox, w);
      y = lerp(ay, oy, w);
      z = furZ(x, y) + (i === 3 ? 0.3 : 0);
      // pale fur round the eye, the cream cheek and muzzle below, tabby stripes over the brow and back from the corner
      // (the brow's stripes run up the forehead, the cheek's back from the outer corner)
      const ring = clamp(1 - w * 7);
      const cheek = smooth(-5.0, -9.0, y + 1.3 * Math.sin(x * 0.55) + 0.6 * Math.sin(x * 1.7)) * (1 - smooth(1, 7, x));
      o.blend = Math.max(ring * 0.42, cheek * 0.6);
      const brow = smooth(B * 0.7, B * 1.6, y);
      const side = smooth(A * 0.9, A * 1.5, x) * (1 - brow);
      const sb = Math.sin(x * 0.95 + Math.sin(y * 0.35) * 1.4), sc = Math.sin(y * 1.05 - x * 0.12 + 0.6);
      if ((brow > 0.3 && sb > 0.38) || (side > 0.3 && sc > 0.4)) o.light -= 0.2 * (1 - o.blend);
      o.light += 0.05 * Math.sin(x * 2.1) * Math.sin(y * 1.7) + 0.04 * Math.sin(ph * 41);
    } else {
      // the outline rolls back (no hard edge from any side the camera turns to)
      const [ox, oy] = outer(ph);
      x = ox * 0.93 + FC.x * 0.07;
      y = oy * 0.93 + FC.y * 0.07;
      z = FC.z0 - 3.4;
      o.light = -0.12;
    }
    o.x = x;
    o.y = y;
    o.z = z;
  });
  // the lid's rim: a dark margin on the eyeball, a rounded lid fold, then into the fur (its own dark material)
  const rimGeo = ringGrid(3, NV, (i, j, o) => {
    const ph = (j / NV) * TAU;
    const [ix, iy] = almond(ph);
    let x, y, z;
    if (i === 0) {
      x = ix;
      y = iy;
      z = ballZ(x, y) + 0.04;
      o.light = -0.1;
    } else if (i === 1) {
      [x, y] = almond(ph, 1.05);
      z = ballZ(ix, iy) + 0.34;
      o.light = 0.05;
    } else if (i === 2) {
      [x, y] = almond(ph, 1.11);
      z = ballZ(ix, iy) + 0.42;
      o.light = 0.1;
      o.blend = 0.5;
    } else {
      [x, y] = almond(ph, 1.16);
      z = Math.max(furZ(x, y) + 0.45, ballZ(ix, iy) + 0.18);
      o.blend = 1;
      o.light = -0.1;
    }
    o.x = x;
    o.y = y;
    o.z = z;
  });
  const root = new THREE.Group();
  root.name = 'eggs:eye';
  root.visible = false;
  scene.add(root);
  const head = new THREE.Group();
  head.rotation.z = ROLL;
  root.add(head);
  head.add(meshOf(furGeo, M.fur, 'eggs:eye:fur', false));
  head.add(meshOf(rimGeo, M.lid, 'eggs:eye:rim', false));
  // whiskers: three from the muzzle (down and to the nose side), two long brow hairs over the eye
  {
    const W = [];
    const hair = (pts, r) => {
      const c = new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p)));
      W.push(new THREE.TubeGeometry(c, 18, r, 3, false));
    };
    for (let k = 0; k < 3; k++) {
      const y0 = -9.5 - k * 1.2, x0 = -8.5 - k * 0.5;
      const z0 = furZ(x0, y0) + 0.1;
      hair([[x0, y0, z0], [x0 - 6, y0 - 0.8 - k, z0 + 2.2], [x0 - 12, y0 - 3 - k * 2.4, z0 + 1.6]], 0.09);
    }
    for (let k = 0; k < 2; k++) {
      const x0 = -1.2 + k * 2.6, y0 = 6.2 + k * 0.4;
      const z0 = furZ(x0, y0) + 0.1;
      hair([[x0, y0, z0], [x0 + 2.5 + k, y0 + 5, z0 + 2.6], [x0 + 6.5 + k * 2, y0 + 8.5, z0 + 1.2]], 0.08);
    }
    const geo = paint(mergeList(W), (x, y, z, nx, ny, nz, o) => {
      o.light = 0.22;
      o.blend = 1;
    });
    head.add(meshOf(geo, M.fur, 'eggs:eye:whiskers', false));
  }
  // two ears on the head's crown, each a flattened cone pointing out from the head's middle, pale pink-cream inside
  for (const ang of [62 * DEG, 122 * DEG]) {
    const ox = Math.cos(ang), oy = Math.sin(ang);
    const base = new V3(FC.x + FC.rx * ox * 0.8, FC.y + FC.ry * oy * 0.8, 0);
    base.z = furZ(base.x, base.y) - 1.6;
    const g = paint(new THREE.ConeGeometry(4.4, 9.5, 8, 3).scale(1, 1, 0.42).translate(0, 4.75, 0), (x, y, z, nx, ny, nz, o) => {
      const inner = nz > 0.3 && Math.abs(x) < 4.4 * (1 - y / 9.5) * 0.7 && y > 0.8;
      o.blend = inner ? 0.95 : 0;
      o.light = inner ? 0.04 - 0.12 * (y / 9.5) : -0.05 + 0.05 * Math.sin(y * 2.3) - (y > 7.5 ? 0.06 : 0);
    });
    const ear = meshOf(g, M.fur, 'eggs:eye:ear', false);
    ear.position.copy(base);
    // the cone's +y along the way out from the head's middle, leaning back a little, its inside to the viewer
    ear.rotation.set(-0.35, 0, ang - Math.PI / 2, 'ZYX');
    head.add(ear);
  }
  // the eyeball (all iris: a cat's eye shows little white), darker round its rim, fine radial streaks
  const eye = new THREE.Group();
  eye.position.set(0, 0, ZE);
  head.add(eye);
  const ballGeo = paint(shell(RE, 0.001, Math.PI * 0.62, 18, 48).rotateX(Math.PI / 2), (x, y, z, nx, ny, nz, o) => {
    const fwd = clamp(z / RE);
    const ang = Math.atan2(y, x);
    // a dark limbal ring at the edge, fine radial streaks, an amber sunburst round the middle
    o.light = 0.06 * smooth(0.6, 0.95, fwd) - 0.34 * (1 - smooth(0.5, 0.8, fwd)) + 0.07 * Math.sin(ang * 29) * smooth(0.6, 0.85, fwd);
    o.blend = 0.85 * smooth(0.9, 0.975, fwd) * (0.75 + 0.25 * Math.sin(ang * 13));
  });
  const ball = meshOf(ballGeo, M.iris, 'eggs:eye:iris', false);
  eye.add(ball);
  // the pupil: a patch lying on the eyeball (rebuilt as it widens, so it hugs the curve)
  const gaze = new THREE.Group();
  eye.add(gaze);
  const PU = 9, PV = 14;
  const pupilGeo = new THREE.BufferGeometry();
  const pupilPos = new Float32Array((PU + 1) * (PV + 1) * 3);
  pupilGeo.setAttribute('position', new THREE.BufferAttribute(pupilPos, 3));
  {
    const idx = [];
    for (let i = 0; i < PU; i++) for (let j = 0; j < PV; j++) {
      const a = i * (PV + 1) + j, b = a + 1, c = a + PV + 2, d = a + PV + 1;
      idx.push(a, d, b, b, d, c);
    }
    pupilGeo.setIndex(idx);
  }
  let pupilW = -1;
  const setPupil = (w) => {
    if (Math.abs(w - pupilW) < 0.004) return;
    pupilW = w;
    const H = 4.1, R = RE + 0.05;
    let k = 0;
    for (let i = 0; i <= PU; i++) {
      const u = (i / PU) * 2 - 1;
      for (let j = 0; j <= PV; j++) {
        const v = (j / PV) * 2 - 1;
        // a slit that rounds out as it widens: half width w at the middle, pointed ends when narrow
        const kw = clamp(w / 2.2);
        const y = v * H * (0.8 + 0.2 * kw);
        const half = w * Math.pow(Math.max(0, 1 - v * v), 0.5 + 0.35 * (1 - kw));
        const x = u * half;
        const z = Math.sqrt(Math.max(0.01, R * R - x * x - y * y));
        pupilPos[k++] = x;
        pupilPos[k++] = y;
        pupilPos[k++] = z;
      }
    }
    pupilGeo.attributes.position.needsUpdate = true;
    pupilGeo.computeVertexNormals();
    pupilGeo.computeBoundingSphere();
  };
  setPupil(0.7);
  const pupil = meshOf(pupilGeo, M.pupil, 'eggs:eye:pupil', false);
  gaze.add(pupil);
  // two catch-lights (fixed: the sky's reflection, not the pupil's)
  for (const [dx, dy, s] of [[-0.4, 0.42, 0.62], [0.34, -0.38, 0.28]]) {
    const d = new V3(dx, dy, 1).normalize();
    const g = new THREE.SphereGeometry(1, 8, 6).scale(s, s * 0.8, 0.06);
    const m = meshOf(g, M.shine, 'eggs:eye:shine', false);
    m.position.copy(d.multiplyScalar(RE + 0.09));
    m.lookAt(0, 0, 0);
    m.rotateY(Math.PI);
    eye.add(m);
  }
  // the lids: shells a little bigger than the eyeball that swing down (upper) and up (lower) to blink
  const lidTone = (edgeTh) => (th, ph, o) => {
    const e = Math.abs(th - edgeTh);
    o.light = e < 0.12 ? -0.4 : 0.02 * Math.sin(ph * 7);
    o.blend = 0.25;
  };
  const upperGeo = shell(RE + 0.14, 0.05, Math.PI / 2, 12, 40, lidTone(Math.PI / 2));
  const lowerGeo = shell(RE + 0.1, Math.PI / 2, Math.PI - 0.05, 10, 40, lidTone(Math.PI / 2));
  const upper = new THREE.Group(), lower = new THREE.Group();
  upper.add(meshOf(upperGeo, M.fur, 'eggs:eye:lidU', false));
  lower.add(meshOf(lowerGeo, M.fur, 'eggs:eye:lidL', false));
  eye.add(upper, lower);
  // open: the upper lid's edge sits above the opening, the lower one's below; shut: they meet a little low
  const LID = { upOpen: -Math.asin((B + 0.5) / (RE + 0.14)), upShut: Math.asin(0.85 / (RE + 0.14)), loOpen: Math.asin((B + 0.5) / (RE + 0.1)), loShut: Math.asin(0.85 / (RE + 0.1)) };
  const setLids = (shut) => {
    upper.rotation.x = lerp(LID.upOpen, LID.upShut, shut);
    lower.rotation.x = lerp(LID.loOpen, LID.loShut, Math.pow(shut, 1.4));
  };
  setLids(0);

  // ---- where it rises: beyond the east half of the rim, wherever the view sees it best ----
  const SINK = 34; // how far below its risen height it starts
  const D = 16; // beyond the rim (the default)
  const DS = [9, 12.5, 16]; // the distances beyond the rim it tries (nearer fits a closer view)
  const st = { phase: 'idle', t: 0, day: -1, wait: 0, scan: 0, pick: null, seen: false, dil: 0.4, shut: 0, purred: false };
  const _p = new V3(), _q = new V3(), _h = new V3(), _c = new V3(), _s = { x: 0, y: 0, z: 0 }, _s2 = { x: 0, y: 0, z: 0 };
  /** the best spot for the eye in the view now (or null): { a, x, y, z, yaw, pitch } */
  function choose(log = null, all = false) {
    const W = engine.out.cssW, H = engine.out.cssH;
    const toCam = K.toCam(_c);
    const hero = K.actor;
    let hs = null;
    if (hero) {
      const s = K.project(_h.set(hero.pos.x, hero.pos.y + 0.8, hero.pos.z), _s2);
      hs = { x: s.x, y: s.y };
    }
    let best = null, bs = Infinity;
    const px = rig.ppu * 2; // CSS px per metre on screen
    for (let k = 0; k <= (all ? 64 : 36); k++) {
      // -100 (a little west of north) to +98 (a little west of south) through east; all: the whole rim (for renders)
      const a = (all ? -180 + k * 5.625 : -100 + k * 5.5) * DEG;
      const r = L.rimRadius(a);
      const nx = Math.cos(a), nz = Math.sin(a);
      const rx = L.CENTRE.x + nx * r, rz = L.CENTRE.z + nz * r;
      // f > 0: beyond the far rim (the clod hides its face below); f near 0: beside the clod; f < 0: the near rim
      const f = -(nx * toCam.x + nz * toCam.z);
      if (f < 0.35) continue; // only beyond the far rim: the clod hides its muzzle and the other eye
      const ry0 = L.height(rx - nx * 2, rz - nz * 2);
      for (const D of DS) {
        // high enough that the eye clears the rim on screen by a metre and a half
        const yUp = ry0 + Math.max(1.5, (B + 1.5 - D * 0.5 * f) / 0.866);
        _p.set(rx + nx * D, yUp, rz + nz * D);
        const s = K.project(_p, _s);
        const sx = s.x, sy = s.y;
        const why = (w) => log && log.push({ a: Math.round(a / DEG), D, f: +f.toFixed(2), sx: Math.round(sx), sy: Math.round(sy), y: +yUp.toFixed(1), w });
        if (!(s.z > -1 && s.z < 1)) {
          why('depth');
          continue;
        }
        if (sx < W * 0.14 || sx > W * 0.86 || sy < H * 0.12 || sy > H * 0.7) {
          why('frame');
          continue;
        }
        // over the rim: the rim point below it on screen
        const sr = K.project(_q.set(rx, ry0, rz), _s2);
        if (sr.y < sy + (B + 0.5) * px * 0.8) {
          why(`rim ${Math.round(sr.y)}`);
          continue;
        }
        // its face below the eye must be out of sight: behind the clod (far side) or off the screen (beside it)
        const sb = K.project(_q.set(_p.x, _p.y - 19, _p.z), _s2);
        const hidden = f > 0.35 || sb.y > H * 1.02 || sb.x > W * 1.02;
        if (!hidden) {
          why(`face ${Math.round(sb.y)}`);
          continue;
        }
        // and it must not sit on the friend you are playing
        if (hs && Math.hypot(sx - hs.x, sy - hs.y) < Math.min((A + 2) * px, W * 0.3)) {
          why('hero');
          continue;
        }
        why('ok');
        const tx = W * 0.72, ty = f > 0.35 ? H * 0.3 : H * 0.36;
        const sc = Math.hypot(sx - tx, sy - ty) + D * 4;
        if (sc < bs) {
          bs = sc;
          // face the viewer, a little turned towards the wood, tipped back to the camera's 30 degrees
          const fx = toCam.x * 0.75 - nx * 0.25, fz = toCam.z * 0.75 - nz * 0.25;
          best = { a, x: _p.x, y: yUp, z: _p.z, yaw: Math.atan2(fx, fz), pitch: -0.42, far: f > 0.35 };
        }
      }
    }
    return best;
  }
  function place(pk, rise) {
    root.position.set(pk.x, pk.y - SINK * (1 - rise), pk.z);
    root.rotation.set(pk.pitch, pk.yaw, 0, 'YXZ');
  }
  const TL = { rise: 6.5, look: 8.2, blink1: 9.6, blink2: 12.6, purr: 14.6, purrEnd: 19.5, sink: 20.5, gone: 27 };
  function start(pk) {
    st.pick = pk;
    st.phase = 'on';
    st.t = 0;
    st.seen = false;
    st.purred = false;
    st.dil = 0.5;
    root.visible = true;
    place(pk, 0);
    K.moment('eye', 'rise', pk);
  }
  const blinkAt = (t, t0, dur = 1.9) => {
    const k = (t - t0) / dur;
    if (k <= 0 || k >= 1) return 0;
    // close slowly, hold, open slower (a cat's slow blink)
    return k < 0.35 ? ease(k / 0.35) : k < 0.55 ? 1 : 1 - ease((k - 0.55) / 0.45);
  };
  function look(dt) {
    // the pupil follows the played hero (or the view's middle)
    let hero = K.actor;
    if (!hero) {
      // the free camera: the friend nearest the view's middle, else the middle itself
      let bd = 40;
      for (const h of K.controls?.list || []) {
        const d = Math.hypot(h.pos.x - rig.target.x, h.pos.z - rig.target.z);
        if (d < bd) {
          bd = d;
          hero = h;
        }
      }
    }
    const tgt = hero ? _h.set(hero.pos.x, hero.pos.y + 0.7, hero.pos.z) : _h.copy(rig.target);
    root.updateMatrixWorld(true);
    eye.worldToLocal(_q.copy(tgt));
    const yaw = clamp(Math.atan2(_q.x, Math.max(0.1, _q.z)), -0.32, 0.32);
    const pitch = clamp(Math.atan2(_q.y, Math.hypot(_q.x, _q.z)), -0.26, 0.22);
    gaze.rotation.y += (yaw - gaze.rotation.y) * Math.min(1, dt * 2.2);
    gaze.rotation.x += (-pitch - gaze.rotation.x) * Math.min(1, dt * 2.2);
  }
  function update(dt, t) {
    if (st.phase === 'idle') {
      // at dusk, once a day, when the view sees the east rim: the first time surely, after that now and then
      const ok = K.isDusk() && !K.rainy() && st.day !== K.day && rig.ppu > 3.5;
      if (!ok) {
        st.wait = 0;
        return;
      }
      st.scan -= dt;
      if (st.scan > 0) return;
      st.scan = 0.5;
      const pk = choose();
      if (!pk) {
        st.wait = 0;
        return;
      }
      st.wait += 0.5;
      if (st.wait < 4) return;
      st.day = K.day;
      if (K.isFound('eye') && K.rng.next() > 0.4) return; // rarely, once it is found
      start(pk);
      return;
    }
    st.t += dt;
    const T = st.t;
    const rise = T < TL.rise ? easeOut(T / TL.rise) : T < TL.sink ? 1 : 1 - ease(clamp((T - TL.sink) / (TL.gone - TL.sink)));
    place(st.pick, rise);
    // the purr: a fine shiver, and the wood's grass quivers with it
    if (T > TL.purr && T < TL.purrEnd) {
      const k = Math.sin(((T - TL.purr) / (TL.purrEnd - TL.purr)) * Math.PI);
      head.position.set(Math.sin(t * 61) * 0.035 * k, Math.sin(t * 47 + 1) * 0.03 * k, 0);
      if (!st.purred) {
        st.purred = true;
        K.moment('eye', 'purr', root.position, { seconds: TL.purrEnd - TL.purr });
        const fl = K.modules.flora;
        if (fl?.nod) {
          const a = st.pick.a, r = L.rimRadius(a) - 8;
          fl.nod(L.CENTRE.x + Math.cos(a) * r, L.CENTRE.z + Math.sin(a) * r, 16, 0.7);
        }
      }
    } else head.position.set(0, 0, 0);
    // the pupil: narrow as it rises, wide and round when it sees you, softer as it blinks and purrs
    const dilGoal = T < TL.rise - 1 ? 0.55 : T < TL.blink1 ? 2.0 : T < TL.purr ? 1.35 : 1.0;
    st.dil += (dilGoal - st.dil) * Math.min(1, dt * 1.6);
    setPupil(st.dil);
    // slow blinks (I love you, in cat), then a contented squint while it purrs
    const squint = T > TL.purr - 0.5 && T < TL.purrEnd + 0.8 ? 0.42 * smooth(TL.purr - 0.5, TL.purr + 0.8, T) * (1 - smooth(TL.purrEnd, TL.purrEnd + 0.8, T)) : 0;
    const shut = Math.max(blinkAt(T, TL.blink1), blinkAt(T, TL.blink2, 2.3), squint, T < 1.2 ? 1 - T / 1.2 : 0);
    setLids(shut);
    look(dt);
    if (T > TL.blink1 && T < TL.blink1 + dt * 1.5) K.moment('eye', 'blink', root.position);
    if (!st.seen && T > TL.look && K.onScreen(root.position, 0.96, 0.96)) {
      st.seen = true;
      K.found('eye');
      fx.burst(root.position.x, root.position.y + 1, root.position.z, 18, { speed: 3, up: 0.6, life: 1.6, size: 2, glow: 1.2, colors: ['#e8e48a', '#fff4c8', '#b8d860'], flat: true });
    }
    if (T >= TL.gone) {
      st.phase = 'idle';
      root.visible = false;
      K.moment('eye', 'gone', root.position);
    }
  }

  return {
    id: 'eye',
    name: 'the giant eye',
    hint: 'At sunset someone very big sometimes peeks at the wood over its east rim. Be out east as the light turns gold.',
    where: 'beyond the east half of the rim (north-east round to south-east), placed where the view sees it',
    how: 'At dusk (17:12 to 19:48, not in rain), with the view on the east rim for 4 s, once a day (the first time surely, then 40%): the eye rises, looks at the hero, blinks slowly twice and purrs. Found once it is up on screen.',
    update,
    /** rise now, wherever the view sees it best (else beyond the north-east rim) */
    trigger(o = {}) {
      const pk = choose() || choose(null, true) || (() => {
        const a = -55 * DEG, r = L.rimRadius(a);
        const nx = Math.cos(a), nz = Math.sin(a);
        const toCam = K.toCam(_c);
        return { a, x: L.CENTRE.x + nx * (r + D), y: 4.5, z: L.CENTRE.z + nz * (r + D), yaw: Math.atan2(toCam.x * 0.75 - nx * 0.25, toCam.z * 0.75 - nz * 0.25), pitch: -0.42, far: true };
      })();
      st.day = K.day;
      start(pk);
      if (o.at) {
        st.t = o.at;
        update(0.001, 0);
      }
    },
    stage(o = {}) {
      K.env.setHour?.(18.2);
      const tw = window.__tinywood;
      tw?.place?.('mouse', 30, -27, 30);
      tw?.play?.('mouse');
      tw?.cam?.({ x: 34, z: -32, ppu: o.ppu ?? 9, az: 45 });
    },
    reset() {
      st.phase = 'idle';
      st.day = -1;
      root.visible = false;
    },
    anchor: root,
    st,
    scan() {
      const log = [];
      const pk = choose(log);
      return { pk, log, W: engine.out.cssW, H: engine.out.cssH, ppu: rig.ppu };
    },
  };
}

// ======================================================================================================================
// 2. the fish key: the Crypt's, half buried in the south rim's soil

/** the fish: a bow shaped like the Crypt's key's (body, forked tail, a fin, a round eye hole), in the xy plane */
function fishShape(len) {
  const s = new THREE.Shape();
  const L = len, Hh = len * 0.34;
  // nose at +x (the shaft leaves from the tail end at -x)
  s.moveTo(L * 0.5, 0);
  s.bezierCurveTo(L * 0.46, Hh * 0.75, L * 0.12, Hh * 1.05, -L * 0.14, Hh * 0.62);
  s.lineTo(-L * 0.28, Hh * 0.2);
  s.lineTo(-L * 0.5, Hh * 0.92); // the tail's upper fork
  s.lineTo(-L * 0.42, 0);
  s.lineTo(-L * 0.5, -Hh * 0.92);
  s.lineTo(-L * 0.28, -Hh * 0.2);
  s.lineTo(-L * 0.14, -Hh * 0.62);
  s.bezierCurveTo(L * 0.12, -Hh * 1.05, L * 0.46, -Hh * 0.75, L * 0.5, 0);
  const hole = new THREE.Path();
  hole.absarc(L * 0.22, Hh * 0.12, Hh * 0.24, 0, TAU, true);
  s.holes.push(hole);
  return s;
}

export function fishKey(K) {
  const { scene, world, L, M, fx } = K;
  const T = K.modules.terrain;
  if (!T?.rim?.at) return null;
  const A0 = 104 * DEG; // the south rim, a little west of due south (the face the default camera sees, in the sun)
  const at = T.rim.at(A0);
  const n = new V3(at.nx, 0, at.nz).normalize();
  const DEPTH = 2.3;
  const off = T.rim.offsetAt(A0, DEPTH);
  const wall = new V3(at.x + n.x * off, at.y - DEPTH, at.z + n.z * off);
  // the key: local +x along the shaft out of the soil (towards the bow), the bow's flat side facing local +z
  const root = new THREE.Group();
  root.name = 'eggs:key';
  scene.add(root);
  const spin = new THREE.Group(); // turns about the shaft
  root.add(spin);
  const LEN = 2.2; // the fish's length
  const SH = 3.6; // the shaft (half of it in the soil)
  {
    const parts = [];
    const fish = new THREE.ExtrudeGeometry(fishShape(LEN), { depth: 0.2, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 10 });
    fish.translate(0, 0, -0.1);
    fish.translate(LEN * 0.5 + 0.55, 0, 0); // its tail end meets the shaft's collar
    parts.push([fish, 0]);
    // the shaft with a collar and two rings by the bow
    const shaft = new THREE.CylinderGeometry(0.17, 0.17, SH, 10, 1).rotateZ(Math.PI / 2).translate(-SH / 2 + 0.6, 0, 0);
    parts.push([shaft, 0]);
    for (const [x, r, w] of [[0.5, 0.3, 0.16], [0.18, 0.24, 0.1], [-0.08, 0.22, 0.08]]) parts.push([new THREE.CylinderGeometry(r, r, w, 12, 1).rotateZ(Math.PI / 2).translate(x, 0, 0), 0.04]);
    // the bit (in the soil): a plate with three teeth
    parts.push([new THREE.BoxGeometry(0.5, 0.9, 0.16).translate(-SH + 0.9, -0.45, 0), -0.05]);
    for (let k = 0; k < 3; k++) parts.push([new THREE.BoxGeometry(0.12, 0.32 + (k % 2) * 0.18, 0.16).translate(-SH + 0.72 + k * 0.17, -0.98 - (k % 2) * 0.09, 0), -0.05]);
    const geos = parts.map(([g, l]) => paint(g, (x, y, z, nx, ny, nz, o) => {
      // gilt worn bright on the fish's raised parts, rust and soil in the hollows and on the buried end
      o.light = l + 0.06 * Math.sin(x * 9.1) * Math.sin(y * 7.3);
      const buried = smooth(0.2, -0.9, x);
      const spot = Math.sin(x * 5.3 + y * 3.1) * Math.sin(y * 6.7 - x * 2.2);
      o.blend = clamp(buried * 0.9 + (spot > 0.55 ? 0.6 : 0) + (Math.abs(nz) < 0.3 ? 0.15 : 0));
    }));
    const g = mergeColored(geos);
    spin.add(meshOf(g, M.gilt, 'eggs:key:gilt'));
  }
  // soil heaped round where it goes in, a few crumbs and a root hair over it
  {
    const geos = [];
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU;
      const g = new THREE.IcosahedronGeometry(0.22 + (k % 3) * 0.06, 0);
      g.scale(0.9, 1, 1).translate(-0.12, Math.cos(a) * 0.3, Math.sin(a) * 0.3);
      geos.push(g);
    }
    const g = paint(mergeList(geos), (x, y, z, nx, ny, nz, o) => {
      o.light = -0.05 + 0.08 * Math.sin(y * 13 + z * 7);
      o.blend = 0.2;
    });
    root.add(meshOf(g, M.soil, 'eggs:key:soil'));
  }
  // orient: the shaft runs out of the wall along its normal, tipped a little down and to the side; the bow's flat side
  // is half turned to the default camera (south-east, from above)
  // (the shaft runs 45 degrees across the view, so the fish's face turns to the camera; it turns between two rolls
  // that each show it at about 0.7)
  const yaw = Math.atan2(-n.z, n.x) - 0.785;
  root.rotation.set(0, yaw, 0.15, 'YXZ');
  // out along its own shaft, so the collar and a metre of the shaft show before it goes into the soil
  const shaftDir = new V3(1, 0, 0).applyEuler(root.rotation);
  root.position.copy(wall).addScaledVector(shaftDir, 1.1);
  const ROLL0 = -0.26, ROLL1 = 1.31;
  spin.rotation.x = ROLL0;

  // E from the rim's top right over it
  const topIn = 1.25;
  const itPos = new V3(at.x - n.x * topIn, 0, at.z - n.z * topIn);
  itPos.y = world.heightAt(itPos.x, itPos.z) + 0.4;
  const st = { phase: 'idle', t: 0, turned: false, glint: 2 + K.rng.float(0, 3), coins: [] };
  // coins: a few gold discs that pop out of the soil and tumble down into the clouds
  const coinGeo = paint(new THREE.CylinderGeometry(0.3, 0.3, 0.07, 12, 1), (x, y, z, nx, ny, nz, o) => {
    o.light = Math.abs(ny) > 0.7 ? 0.12 + 0.08 * Math.sin(x * 20) : -0.1;
    o.blend = 0.08;
  });
  const coinMeshes = [];
  for (let k = 0; k < 4; k++) {
    const m = meshOf(coinGeo, M.gilt, 'eggs:key:coin');
    m.visible = false;
    scene.add(m);
    coinMeshes.push(m);
  }
  const keyBow = new V3();
  const bowAt = () => {
    root.updateMatrixWorld(true);
    return keyBow.set(LEN * 0.6 + 0.55, 0.1, 0.12).applyMatrix4(spin.matrixWorld);
  };
  function turn(hero) {
    if (st.phase !== 'idle') return;
    st.phase = 'wiggle';
    st.t = 0;
    hero?.gesture?.('reach');
    K.moment('key', 'wiggle', wall);
  }
  const it = K.interact({
    id: 'eggs:key',
    pos: itPos,
    r: 1.3,
    label: 'Turn the old key',
    labels: { bee: 'Push the old key' },
    onUse: (h) => turn(h),
    when: () => st.phase === 'idle',
  });
  function finishTurn(found = true) {
    st.turned = !st.turned;
    K.keep('key', st.turned ? 1 : null);
    if (found) K.found('key');
  }
  function update(dt) {
    // a glint now and then on the gilt fish (by day and in the lantern light), so a sharp eye spots it
    st.glint -= dt;
    if (st.glint <= 0) {
      st.glint = 3 + K.rng.float(0, 5);
      const p = bowAt();
      fx.spark(p.x + K.rng.float(-0.5, 0.5), p.y + K.rng.float(-0.3, 0.3), p.z, { size: 2, glow: 1.1, life: 0.7, color: '#fff2b0' });
    }
    if (st.phase === 'idle') return;
    st.t += dt;
    const t = st.t;
    const base = st.turned ? ROLL1 : ROLL0;
    const goal = st.turned ? ROLL0 : ROLL1;
    if (st.phase === 'wiggle') {
      // it won't come out: a few stiff wiggles, soil crumbling off the wall
      spin.rotation.x = base + Math.sin(t * 22) * 0.06 * (1 - t / 1.4);
      if (K.rng.next() < dt * 14) fx.spark(wall.x + K.rng.float(-0.6, 0.6), wall.y + K.rng.float(-0.3, 0.3), wall.z + n.z * 0.3, { vx: n.x * 0.3, vy: 0.4, vz: n.z * 0.3, gravity: -7, life: 1.4, size: 1, glow: 0, color: '#5a3c26', shape: 0 }, true);
      if (t > 1.4) {
        st.phase = 'turn';
        st.t = 0;
      }
    } else if (st.phase === 'turn') {
      // then it turns a quarter, like in a lock: a clunk, and the fish's eye catches the light
      const k = back(clamp(t / 0.7));
      spin.rotation.x = lerp(base, goal, k);
      if (t > 0.7) {
        st.phase = 'coins';
        st.t = 0;
        finishTurn();
        K.moment('key', 'clunk', wall);
        const p = bowAt();
        fx.burst(p.x, p.y, p.z, 16, { speed: 2.2, up: 0.5, life: 1.0, size: 2, glow: 1.3, colors: ['#fff2b0', '#f0c860', '#ffffff'] });
        // the old coins come loose
        coinMeshes.forEach((m, i) => {
          m.visible = true;
          m.position.copy(wall).addScaledVector(n, 0.4).add(new V3(K.rng.float(-1.2, 1.2), K.rng.float(-0.8, 0.4), 0));
          st.coins[i] = { v: new V3(n.x * K.rng.float(1.2, 2.4) + K.rng.float(-0.6, 0.6), K.rng.float(1.5, 3.2), n.z * K.rng.float(1.2, 2.4)), w: new V3(K.rng.float(-9, 9), K.rng.float(-9, 9), K.rng.float(-9, 9)), d: i * 0.22 };
        });
        K.moment('key', 'coins', wall, { n: coinMeshes.length });
      }
    } else if (st.phase === 'coins') {
      let live = 0;
      coinMeshes.forEach((m, i) => {
        const c = st.coins[i];
        if (!c || !m.visible) return;
        if (t < c.d) {
          live++;
          return;
        }
        c.v.y -= 9.8 * dt;
        m.position.addScaledVector(c.v, dt);
        m.rotation.x += c.w.x * dt;
        m.rotation.y += c.w.y * dt;
        m.rotation.z += c.w.z * dt;
        if (K.rng.next() < dt * 6) fx.spark(m.position.x, m.position.y, m.position.z, { size: 2, glow: 1.2, life: 0.5, color: '#fff2b0' });
        if (m.position.y < wall.y - 26) m.visible = false;
        else live++;
      });
      if (!live || t > 6) {
        for (const m of coinMeshes) m.visible = false;
        st.phase = 'idle';
      }
    }
  }
  return {
    id: 'key',
    name: 'the fish key',
    hint: 'Something golden from a deep, dark crypt is stuck in the soil under the south rim. Walk the edge and look down.',
    where: `the south rim's soil, a little west of due south (${wall.x.toFixed(1)}, ${wall.z.toFixed(1)}), 2.3 m under the moss`,
    how: 'Any friend at the rim right over it presses E (Turn the old key): it wiggles, turns a quarter with a clunk, and old crypt coins tumble out into the clouds. Found on the turn. Turns back the next time.',
    update,
    restore() {
      if (K.keep('key')) {
        st.turned = true;
        spin.rotation.x = ROLL1;
      }
    },
    trigger() {
      st.phase = 'idle';
      turn(null);
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 10.5);
      const tw = window.__tinywood;
      tw?.place?.('mouse', itPos.x, itPos.z, (Math.atan2(n.x, n.z) * 180) / Math.PI);
      tw?.play?.('mouse');
      tw?.cam?.({ x: wall.x - 0.5, z: wall.z - 3, y: wall.y + 1.2, ppu: o.ppu ?? 24, az: 45 });
    },
    reset() {
      st.turned = false;
      st.phase = 'idle';
      spin.rotation.x = ROLL0;
      for (const m of coinMeshes) m.visible = false;
    },
    anchor: wall,
    interactable: it,
  };
}

// ======================================================================================================================
// 3. the brass bell: the Monastery's, lost among the ferns

/** the Monastery's small bell's profile (props-shapes.js bellBody), as [r, y] from the crown (0) down to the mouth */
// (polish 1, S11: it read as a cup on its side) a bell's own silhouette: a round crown dome, a shoulder, a waist drawn
// in, then a long flare out to a thick lip (the sound bow); inside, a thinner wall back up to the crown
const BELL_PROF = [
  [0.0, 0.0], [0.05, -0.005], [0.086, -0.018], [0.109, -0.038], [0.121, -0.062], [0.124, -0.09], [0.121, -0.13], [0.118, -0.18],
  [0.124, -0.235], [0.138, -0.29], [0.162, -0.34], [0.192, -0.383], [0.214, -0.407], [0.222, -0.42], [0.218, -0.428],
  [0.2, -0.428], [0.184, -0.41], [0.158, -0.372], [0.132, -0.322], [0.11, -0.25], [0.102, -0.15], [0.09, -0.075], [0.0, -0.055],
];

export function brassBell(K) {
  const { scene, world, L, M, fx } = K;
  const S = 5.4; // 0.42 m at the Monastery's scale -> about 2.3 m here
  const H = 0.42 * S;
  // a spot in the moss at the fern edge's foot, off the trail, where the default camera sees it
  const spot = freeSpot(K, -39.4, -3.9, { room: 0.9, reach: 5, trails: false, test: (x, z) => L.edgeDist(x, z) > 4 });
  const gy = world.heightAt(spot.x, spot.z);
  const root = new THREE.Group();
  root.name = 'eggs:bell';
  root.position.set(spot.x, gy, spot.z);
  scene.add(root);
  // lying on its side: the bell's axis along local x (crown at -x), the mouth turned to the default camera
  const rock = new THREE.Group(); // rocks about the lying axis when rung
  rock.position.y = 0.66; // (polish 1) resting on its lip and its shoulder
  root.add(rock);
  const body = new THREE.Group();
  body.rotation.z = Math.PI / 2 + 0.22; // crown to -x, mouth to +x; it rests on its lip and its shoulder, so the mouth sits up
  body.position.x = -H * 0.5;
  rock.add(body);
  {
    const pts = BELL_PROF.slice().reverse().map(([r, y]) => new THREE.Vector2(r * S, y * S));
    const geos = [];
    geos.push(new THREE.LatheGeometry(pts, 26));
    // two raised bands: one at the shoulder, one above the lip's flare
    geos.push(new THREE.CylinderGeometry(0.127 * S, 0.127 * S, 0.022 * S, 26, 1, true).translate(0, -0.1 * S, 0));
    geos.push(new THREE.CylinderGeometry(0.17 * S, 0.17 * S, 0.02 * S, 26, 1, true).translate(0, -0.35 * S, 0));
    // the crown: a short neck and a big loop to hang it by
    geos.push(new THREE.CylinderGeometry(0.03 * S, 0.04 * S, 0.03 * S, 10).translate(0, 0.012 * S, 0));
    geos.push(new THREE.TorusGeometry(0.052 * S, 0.017 * S, 7, 14).translate(0, 0.07 * S, 0));
    const painted = geos.map((g) => paint(g, (x, y, z, nx, ny, nz, o) => {
      // verdigris blooms on the shoulder and in the bands' shade; worn bright on the lip
      const lip = smooth(-0.36 * S, -0.41 * S, y);
      const bloom = Math.sin(x * 2.3 + z * 1.7) * Math.sin(y * 3.1 - x) + 0.25 * Math.sin(z * 5.1);
      o.blend = clamp((bloom > 0.62 ? 0.6 : 0) + smooth(-0.05 * S, -0.2 * S, y) * 0.12) * (1 - lip);
      o.light = lip * 0.1 + 0.04 * Math.sin(y * 9);
    }));
    body.add(meshOf(mergeColored(painted), M.brass, 'eggs:bell:brass'));
    // the iron clapper inside, hanging (in the bell's frame) a little off the axis as it lies
    // (polish 1) long enough that its ball shows at the mouth, resting on the low side of the lip
    const clap = [new THREE.CylinderGeometry(0.013 * S, 0.013 * S, 0.34 * S, 6).translate(0, -0.21 * S, 0)];
    const cg = mergeColored(clap.map((g) => paint(g, (x, y, z, nx, ny, nz, o) => {
      o.light = -0.05;
      o.blend = 0.4;
    })));
    const clapper = meshOf(cg, M.iron, 'eggs:bell:clapper');
    clapper.position.set(-0.03 * S, -0.03 * S, 0); // hung from the crown, swung down towards the ground as it lies
    clapper.rotation.z = -0.2;
    body.add(clapper);
    // its ball in worn brass, so it shows in the dark of the mouth
    const ball = meshOf(paint(new THREE.SphereGeometry(0.052 * S, 10, 8).translate(0, -0.4 * S, 0), (x, y, z, nx, ny, nz, o) => {
      o.light = 0.08 * nx;
    }), M.brass, 'eggs:bell:clapper-ball');
    clapper.add(ball);
  }
  // moss creeping up its foot and two tufts against it; a fallen leaf on its shoulder
  {
    const geos = [];
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI - Math.PI / 2;
      const g = new THREE.IcosahedronGeometry(0.24 + (k % 3) * 0.07, 1);
      g.scale(1.3, 0.55, 1.1).translate(-H * 0.5 + (k / 8) * H * 1.05, 0.06, Math.sin(a) * 0.95 * (k % 2 ? 1 : -1));
      geos.push(g);
    }
    const g = paint(mergeList(geos), (x, y, z, nx, ny, nz, o) => {
      o.light = 0.06 * Math.sin(x * 11 + z * 7) + (ny > 0.5 ? 0.05 : -0.05);
      o.blend = Math.sin(x * 3 + z * 5) > 0.4 ? 1 : 0;
    });
    const mossMat = K.modules.flora?.M?.moss || M.soil;
    root.add(meshOf(g, mossMat, 'eggs:bell:moss'));
  }
  // turn it so its mouth faces the default camera and the bell lies across the view
  root.rotation.y = 0.42; // lying across the default view (crown to the left), its mouth turned a little to the camera
  world.addCollider({ x: spot.x, z: spot.z, r: 1.25, top: 2.2, kind: 'egg' });

  const mouth = new V3();
  const mouthAt = () => {
    root.updateMatrixWorld(true);
    return mouth.set(0, -H * 0.9, 0).applyMatrix4(body.matrixWorld);
  };
  // the chord's rings: five expanding circles of golden motes, one per note, rolling out through the ferns
  const rings = new Glows(scene, 5 * 40, 'eggs:bell:rings');
  const cGold = lin('#f4dc8c'), cPale = lin('#fff6d4');
  const st = { t: -1, rang: 0, swing: 0, glint: 4 };
  function ring(hero) {
    st.t = 0;
    st.rang++;
    hero?.gesture?.('pat');
    const p = mouthAt();
    K.moment('bell', 'ring', p, { notes: BELL_NOTES.slice(), chord: 'monastery' });
    fx.burst(p.x, p.y, p.z, 14, { speed: 1.4, up: 0.8, life: 1.2, size: 1, glow: 1, colors: ['#f4dc8c', '#fff6d4'] });
    const fl = K.modules.flora;
    fl?.nod?.(spot.x, spot.z, 11, 1.2);
    if (!K.isFound('bell')) K.found('bell');
  }
  const it = K.interact({
    id: 'eggs:bell',
    pos: new V3(spot.x, gy + 0.9, spot.z),
    r: 1.6,
    label: 'Ring the bell',
    labels: { bee: 'Buzz the bell' },
    gesture: 'pat',
    onUse: (h) => ring(h),
  });
  // the bee's buzz near it sets it ringing too
  world.addBuzzTarget?.({ id: 'eggs:bell', pos: new V3(spot.x, gy + 1, spot.z), r: 2.2, onBuzz: (h) => ring(null) });
  function update(dt) {
    st.glint -= dt;
    if (st.glint <= 0) {
      st.glint = 4 + K.rng.float(0, 6);
      if (!K.isNight()) {
        root.updateMatrixWorld(true);
        const p = new V3(K.rng.float(-0.4, 0.2) * H, -0.15 * S, 0.08 * S).applyMatrix4(body.matrixWorld);
        fx.spark(p.x, p.y + 0.5, p.z, { size: 2, glow: 0.9, life: 0.6, color: '#fff2c0' });
      }
    }
    rings.begin();
    if (st.t >= 0) {
      st.t += dt;
      const t = st.t;
      // it rocks on its side, the swing dying away
      rock.rotation.x = Math.sin(t * 6.5) * 0.2 * Math.exp(-t * 0.9);
      const p = mouthAt();
      for (let r = 0; r < 5; r++) {
        const k = (t - r * 0.22) / 2.2;
        if (k <= 0 || k >= 1) continue;
        const rad = 0.8 + easeOut(k) * (5.5 + r * 0.9);
        const a0 = r * 0.5 + t * 0.2;
        const g = (1 - k) * (1 - k);
        for (let i = 0; i < 40; i++) {
          if ((i + r) % 2 && k > 0.5) continue;
          const a = a0 + (i / 40) * TAU;
          const x = p.x + Math.cos(a) * rad, z = p.z + Math.sin(a) * rad;
          const y = Math.max(world.heightAt(x, z) + 0.3, p.y + 0.3 + r * 0.25 + Math.sin(a * 3 + t * 4) * 0.12);
          // (polish 1) brighter, every third mote a size up, so the chord's rings read at play zoom
          rings.add(x, y, z, i % 3 ? 1 : 2, 1.8 * g, i % 3 ? cGold : cPale, 0);
        }
      }
      if (t > 4) {
        st.t = -1;
        rock.rotation.x = 0;
      }
    }
    rings.end();
  }
  return {
    id: 'bell',
    name: 'the brass bell',
    hint: 'A bell from a snowy mountain lies lost among the ferns on the west side. Find it and ring it.',
    where: `in the moss at the foot of the Fern Edge (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)})`,
    how: 'Any friend presses E by it (the bee can also buzz at it): it rocks and rings the Monastery\'s chord (D5 E5 F#5 A5 B5), golden rings roll out and the ferns nod. Found on the first ring.',
    update,
    trigger() {
      ring(null);
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 9.5);
      const tw = window.__tinywood;
      tw?.place?.('mouse', spot.x + 2.0, spot.z + 1.2, -120);
      tw?.play?.('mouse');
      tw?.cam?.({ x: spot.x + 0.4, z: spot.z + 0.4, ppu: o.ppu ?? 22, az: 45 });
    },
    reset() {
      st.t = -1;
      rock.rotation.x = 0;
    },
    anchor: root.position,
    interactable: it,
  };
}
