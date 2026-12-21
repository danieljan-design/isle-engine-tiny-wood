import { THREE, SkinRig, npcMat, Body, addTalk, TAU, clamp, lerp, smooth, sstep, angDiff, turnTo, headingTo, keys, wob, env, lookAngles, lin, RAMP } from './npcs-kit.js';
import { ellipsoid, capsule, tubeThrough, warp } from '../crypt/hero-kit.js';
import { makeMaterial } from '../../engine/material.js';
import { Rng } from '../../engine/noise.js';

// The weaver (DESIGN.md section 5): a jumping spider, never creepy. Small and round (about 1.4 m), fuzzy warm brown
// with a cream band and spots, two huge glossy front eyes with a glint (and the little side eyes), cream "brows",
// teal-green fangs tucked under her face, two fuzzy palps that wiggle. She hops rather than crawls and tilts her head
// when you talk.
//
// She lives on the Dew Web (props' web when it is there, else the plan's SITES.web): by day at the hub on the web's
// face, turning her big eyes to whatever moves, hopping between her spots; when a hero comes close she lets herself
// down on a dragline to say hello on the moss in front of the web, and climbs back up when they go. After a tear (the
// world 'web' { what: 'tear' } event, or weaver.mend(point)) she hops to it and weaves until it is whole (props'
// web.mend). At night she sleeps at the hub, legs drawn in.
//
// One SkinRig on two materials (the fuzz; the eyes and fangs), two draw calls and their shadows; the dragline one line.
//
// api: who, pos, state, gesture(name), lookAt(p), talkTo(hero), comeDown() / goUp() -> Promise, mend(point?) ->
// Promise, hop(point) -> Promise (a hop to a world point on the web or the ground), weave(seconds) -> Promise (the
// story's silk rope), web (her frame: hub, n, right, up, foot), pose(name, phase), release()

const HUB_H = 4.6; // the hub's height over the moss when props gives none
// her resting spots on the web (metres along right, up from the hub): the right half, which the web's dandelion
// clock (in front of the hub from the default camera) leaves clear
const SPOTS = [[2.1, 0.9], [2.7, 0.2], [1.5, 2.0], [3.1, 1.1]]; // (all above the hub: from the default camera the stump hides the web's lower half)
const NEAR = 7.5; // a hero this close to the web's foot brings her down (by day)

// (polish 1, Nov 24) she was a hairy brown abdomen on eight long stick legs, twice the mouse's size: a tarantula on a
// wire net. Now she is face first, like a plush toy: a big round fuzzy head carrying two huge glossy eyes with bright
// highlights (a third of her face), cream brows, a pale chin and little cream mitten palps; a small round abdomen
// tucked behind with a cream collar band; short thick banded legs folded close under her. About the mouse's height.
const SCALE = 1.18; // the model is built about 1.0 m tall and drawn at this
const SPIN = [0, 0.54, -0.8]; // her spinnerets (the abdomen's tip, bind space): the dragline starts here

function buildModel(M) {
  const R = new SkinRig('npc-weaver');
  R.bone('body', null, 0, 0.45, 0);
  R.bone('ceph', 'body', 0, 0.5, 0.06);
  R.bone('abd', 'body', 0, 0.5, -0.22);
  for (const [s, k] of [['L', 1], ['R', -1]]) R.bone('palp' + s, 'ceph', k * 0.13, 0.44, 0.44);
  // the legs: from hips round the underside of the head, out a little and folded; the knees low beside her, the
  // feet tucked close (no long spokes). The front pair is held forward like little arms either side of the face.
  const LEG = [
    // [hip x, hip z, knee [out, up, fwd], foot [out, fwd], femur r, tibia r]
    // (Nov 29) lower and stubbier: the knees out to the sides at the hips' height, the feet tucked just past them, so
    // she squats like a plush toy instead of standing on stilts
    [0.2, 0.26, [0.4, 0.38, 0.5], [0.34, 0.7], 0.105, 0.095],
    [0.25, 0.12, [0.6, 0.42, 0.3], [0.7, 0.42], 0.1, 0.088],
    [0.25, -0.02, [0.62, 0.41, -0.08], [0.74, -0.14], 0.098, 0.086],
    [0.2, -0.14, [0.52, 0.4, -0.4], [0.62, -0.58], 0.096, 0.084],
  ];
  const legs = [];
  for (let i = 0; i < 4; i++)
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      const [hx, hz, kn, ft, r0, r1] = LEG[i];
      const hip = [k * hx, 0.42, hz];
      const knee = [k * kn[0], kn[1], kn[2]];
      const foot = [k * ft[0], 0.05, ft[1]];
      R.bone(`leg${i}${s}`, 'body', ...hip);
      R.bone(`shin${i}${s}`, `leg${i}${s}`, ...knee);
      legs.push({ i, s, k, hip, knee, foot, r0, r1 });
    }
  // soft fur: a gentle top light, a little shade under, a fine fuzz flicker
  const fuzz = (o = {}) => ({
    light: (x, y, z, nx, ny, nz) => (o.light || 0) + 0.07 * clamp(ny) - 0.07 * clamp(-ny) + 0.04 * Math.sin(x * 37 + y * 23) * Math.sin(z * 31),
    blend: o.blend ?? 0,
    tag: o.tag,
  });

  // ---- the head (cephalothorax): a big soft dome, high at the front, its round face carrying the eyes
  const HC = [0, 0.64, 0.1];
  const ceph = warp(ellipsoid(0.42, 0.36, 0.4, ...HC, 22, 16), (v) => {
    // the face a little flatter and wider, the crown high over the eyes, the back of the head lower
    if (v.z > 0.36) v.z = 0.36 + (v.z - 0.36) * 0.55;
    v.x *= 1 + 0.06 * sstep(0.0, 0.4, v.z);
    v.y += 0.05 * sstep(-0.1, 0.35, v.z) * sstep(0.6, 0.95, v.y);
    v.y -= 0.06 * sstep(0.0, -0.3, v.z) * sstep(0.6, 1.0, v.y);
  });
  // the face: a soft tan disc round the eyes (a teddy bear's muzzle), the rest warm brown
  // (Nov 29) the face a light caramel (it sat in its own shade as a dark disc, and the eyes sank into it), a cream
  // headband over the crown behind the eyes (her fuzzy cream band, seen from the camera's height)
  R.add(ceph, M.fur, 'ceph', fuzz({
    light: (x, y, z, nx, ny, nz) => 0.05 + (nz > 0.45 && y < 0.92 ? 0.34 : nz > 0.15 && y >= 0.92 ? 0.12 : 0),
    blend: (x, y, z, nx, ny, nz) => (nz > 0.45 && y < 0.92 ? 0.55 : Math.abs(z - 0.0) < 0.075 && ny > 0.2 ? 1 : 0),
  }));
  // the eyes: the big front pair (glossy, a dark teal sheen low, each with a big highlight high on the outer side
  // and a small one low on the inner side), the little side pair; no top eyes (they read as a monster's)
  const eye = (r, x, y, z, big) => {
    R.add(ellipsoid(r, r, r * 0.72, x, y, z, 16, 12), M.eye, 'ceph', { light: (px, py, pz, nx, ny, nz) => 0.06 * clamp(ny) + 0.14 * clamp(-ny) * clamp(nz) });
    const sx = Math.sign(x || 1);
    R.add(ellipsoid(r * 0.3, r * 0.3, r * 0.12, x + r * 0.3 * sx, y + r * 0.4, z + r * 0.62, 8, 5), M.eye, 'ceph', { blend: 1, light: 0.35 });
    if (big) R.add(ellipsoid(r * 0.13, r * 0.13, r * 0.08, x - r * 0.32 * sx, y - r * 0.38, z + r * 0.64, 6, 4), M.eye, 'ceph', { blend: 1, light: 0.2 });
  };
  for (const k of [1, -1]) {
    eye(0.172, k * 0.165, 0.64, 0.45, true);
    eye(0.064, k * 0.355, 0.71, 0.33, false);
  }
  // cream brows over the big eyes (soft arches, the inner ends a touch higher: a curious, kind look) and cheek fluff
  for (const k of [1, -1]) {
    R.add(warp(ellipsoid(0.15, 0.05, 0.07, k * 0.17, 0.85, 0.42, 10, 6), (v) => {
      const q = clamp((v.x * k - 0.17) / 0.15, -1, 1);
      v.y += 0.03 * (1 - q * q) - 0.018 * q;
    }), M.fur, 'ceph', fuzz({ blend: 1, light: 0.08 }));
    R.add(ellipsoid(0.09, 0.08, 0.06, k * 0.34, 0.52, 0.36, 8, 6), M.fur, 'ceph', fuzz({ light: 0.1 }));
  }
  // the pale chin (the chelicerae as two soft round lumps) and the cream mitten palps either side of it
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    R.add(ellipsoid(0.085, 0.1, 0.07, k * 0.075, 0.43, 0.43, 10, 8), M.fur, 'ceph', fuzz({ blend: 1, light: 0.05 }));
    R.add(capsule([k * 0.13, 0.44, 0.42], [k * 0.16, 0.33, 0.52], 0.045, 6, 1), M.fur, 'palp' + s, fuzz({ light: -0.02 }));
    R.add(ellipsoid(0.07, 0.07, 0.075, k * 0.165, 0.3, 0.56, 8, 6), M.fur, 'palp' + s, fuzz({ blend: 1, light: 0.06 }));
  }
  // ---- the abdomen: small and round, tucked behind the head; a cream collar band at its front, cream spots and a
  // soft chevron on top, a little point at the spinnerets
  const abd = ellipsoid(0.33, 0.29, 0.36, 0, 0.56, -0.48, 18, 14);
  R.add(abd, M.fur, 'abd', {
    light: (x, y, z, nx, ny, nz) => 0.07 * clamp(ny) - 0.08 * clamp(-ny) + 0.04 * Math.sin(x * 41) * Math.sin(z * 37),
    blend: (x, y, z, nx, ny) => {
      if (z > -0.26 && ny > -0.4) return 1; // the collar band
      const spot = (cx, cz, r) => Math.hypot(Math.abs(x) - cx, z - cz) < r && ny > 0.25;
      if (spot(0.13, -0.5, 0.07) || spot(0.1, -0.68, 0.05)) return 1;
      return Math.abs(Math.abs(x) * 1.4 - (z + 0.78) * -0.9) < 0.035 && ny > 0.5 && z < -0.56 ? 1 : 0; // the chevron
    },
  });
  R.add(ellipsoid(0.07, 0.065, 0.07, SPIN[0], SPIN[1], SPIN[2] + 0.04, 6, 5), M.fur, 'abd', fuzz({ light: -0.05 }));
  // round fuzz tufts on the outline (soft bumps, never spikes): the head's crown and sides, the abdomen's back
  const rng = new Rng(77);
  for (let i = 0; i < 18; i++) {
    const a = rng.float(0, TAU), u = rng.float(-0.1, 0.85);
    const r = Math.sqrt(1 - u * u);
    const x = Math.sin(a) * r * 0.33, y = 0.56 + u * 0.29, z = -0.48 + Math.cos(a) * r * 0.36;
    if (z > -0.3) continue;
    const s = rng.float(0.045, 0.07);
    R.add(ellipsoid(s, s * 0.85, s, x * 1.03, y, z * 1.02 + 0.01, 6, 4), M.fur, 'abd', fuzz({ light: rng.float(-0.03, 0.06) }));
  }
  for (let i = 0; i < 16; i++) {
    const a = rng.float(-1.4, 1.4) + (rng.chance(0.5) ? Math.PI : 0), u = rng.float(0.15, 0.85);
    const r = Math.sqrt(1 - u * u);
    const x = Math.sin(a) * r * 0.41, y = HC[1] + u * 0.36, z = HC[2] + Math.cos(a) * r * 0.36;
    if (z > 0.26) continue;
    const s = rng.float(0.045, 0.065);
    R.add(ellipsoid(s, s * 0.85, s, x, y, z, 6, 4), M.fur, 'ceph', fuzz({ light: rng.float(-0.02, 0.06) }));
  }
  // ---- legs: short, thick and soft, folded close; cream bands at the knee and the ankle, round little feet
  for (const L of legs) {
    // one soft cream band a little below each knee
    const ab = (x, y, z) => {
      const d = Math.hypot(x - L.knee[0], y - L.knee[1], z - L.knee[2]);
      const len = Math.hypot(L.foot[0] - L.knee[0], L.foot[1] - L.knee[1], L.foot[2] - L.knee[2]);
      return d > len * 0.26 && d < len * 0.42 ? 1 : 0;
    };
    R.add(capsule(L.hip, L.knee, L.r0, 7, 2), M.fur, `leg${L.i}${L.s}`, fuzz({ light: -0.02 }));
    R.add(capsule(L.knee, L.foot, L.r1, 7, 2), M.fur, `shin${L.i}${L.s}`, fuzz({ blend: ab, light: -0.05 }));
    // a soft knee and a round foot (the front pair's feet cream: little mittens)
    R.add(ellipsoid(L.r0 * 1.18, L.r0 * 1.1, L.r0 * 1.18, ...L.knee, 7, 5), M.fur, `leg${L.i}${L.s}`, fuzz({ light: 0.05 }));
    R.add(ellipsoid(L.r1 * 1.25, L.r1 * 0.9, L.r1 * 1.4, L.foot[0], L.foot[1] + 0.01, L.foot[2] + L.r1 * 0.3, 7, 5), M.fur, `shin${L.i}${L.s}`, fuzz({ blend: L.i === 0 ? 1 : 0, light: -0.03 }));
  }
  R.legs = legs;
  return R;
}

// ---------------------------------------------------------------------------------------------

export async function buildWeaver(K) {
  const { world, L, cond } = K;
  const M = {
    fur: npcMat('spider', 'spiderCream', { grain: 0.22, speckle: 0.8, sunK: 0.56, wrap: 0.22, skyK: 0.26, lift: 0.05 }),
    eye: npcMat('spiderEye', 'glint', { grain: 0.04, speckle: 0.1, sunK: 0.45, skyK: 0.2, wrap: 0.0, lift: -0.08, outline: 0.95 }),
  };
  const R = buildModel(M);
  const body = new Body(K, R, { center: [0, 0.55, -0.1], radius: 1.2, pool: [0.72 * SCALE, 0.8 * SCALE], solid: 0.5, depth: 1.0, lean: 0.1, cull: 6 });
  R.group.scale.setScalar(SCALE);
  const B = body.B, P = body.P;
  const rng = new Rng(9090);

  // ---- her web's frame (props' web when there, else the plan's)
  const S = L.SITES.web;
  const web = { hub: new THREE.Vector3(), n: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), foot: new THREE.Vector3(), r: S.w / 2 };
  function resolveWeb() {
    const w = K.modules.props?.web;
    const a = w?.anchors || w || {};
    const v3 = (p) => (!p ? null : Array.isArray(p) ? new THREE.Vector3(p[0], p[1], p[2]) : new THREE.Vector3(p.x, p.y ?? 0, p.z));
    const ry = a.ry ?? S.ry;
    web.n.set(Math.sin(ry), 0, Math.cos(ry));
    if (a.normal) web.n.copy(v3(a.normal)).setY(0).normalize();
    web.right.set(web.n.z, 0, -web.n.x);
    const hub = v3(a.hub || a.centre || a.center);
    if (hub) web.hub.copy(hub);
    else web.hub.set(S.x, K.groundY(S.x, S.z) + HUB_H, S.z);
    web.r = a.r ?? a.radius ?? S.w / 2;
    // the moss in front of the web where she comes down to talk
    const fx = web.hub.x + web.right.x * SPOTS[0][0] + web.n.x * 1.9, fz = web.hub.z + web.right.z * SPOTS[0][0] + web.n.z * 1.9;
    web.foot.set(fx, K.groundY(fx, fz), fz);
  }
  resolveWeb();
  /** the retreat (where she sleeps) in web coordinates, or null */
  function retreatUV() {
    const r = K.modules.props?.web?.anchors?.retreat;
    if (!r) return null;
    _a.set(r[0], r[1], r[2]).sub(web.hub);
    return [_a.dot(web.right), _a.y];
  }
  // (polish 1) on the web she perches on the silk's face, turned out to you: her body stands this far in front of the
  // threads (her tucked abdomen and back feet on them), her face up to the camera
  const PERCH = 0.62;
  const onWeb = (u, v, out = new THREE.Vector3(), off = PERCH) => out.copy(web.hub).addScaledVector(web.right, u).addScaledVector(web.up, v).addScaledVector(web.n, off);

  // ---- the dragline (one silk thread from the hub to her spinnerets)
  let silk = null;
  const silkA = [0, 0, 0], silkB = [0, 0, 0];
  try {
    const m = await import('./props-silk.js');
    silk = new m.Silk({ name: 'weaver-dragline', base: '#c4bdb0', glint: 1, cap: 2 });
    silk.seg([0, 0, 0], [0, -1, 0]);
    silk.build(K.scene);
    silk.mesh.userData.npcs = true;
    silk.mesh.frustumCulled = false;
  } catch (e) {
    silk = null;
  }
  function drawLine(a, b, on) {
    if (!silk) return;
    silk.mesh.visible = on;
    if (!on) return;
    silk.reset();
    silkA[0] = a.x; silkA[1] = a.y; silkA[2] = a.z;
    silkB[0] = b.x; silkB[1] = b.y; silkB[2] = b.z;
    silk.seg(silkA, silkB);
    silk.rebuild();
  }

  const st = {
    state: 'web', t: 0, time: 0,
    // her place: on the web (u, v) or the ground (x, z)
    u: 0, v: 0, x: 0, y: 0, z: 0, h: 0,
    on: 'web', // 'web' | 'line' | 'ground'
    spot: 0, spotT: 6,
    hop: null, // { from: Vector3, to: Vector3, t, dur, onto, then }
    look: { yaw: 0, pitch: 0, tilt: 0 }, lookGoal: { yaw: 0, pitch: 0, tilt: 0 }, lookAt: null, tiltT: 3,
    palp: 0,
    act: null, talk: null, held: null,
    down: null, // the dragline: { y0, y1, t, dur, dir }
    mendQ: [], mending: null,
    sleep: 0,
    heroT: 0, awayT: 0,
    weave: null,
  };
  const pos = new THREE.Vector3();
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  function placeOnWeb(u, v) {
    st.on = 'web';
    st.u = u;
    st.v = v;
    onWeb(u, v, pos);
  }
  placeOnWeb(SPOTS[0][0], SPOTS[0][1]);

  // ---- gestures
  const GEST = { nod: { dur: 1.4 }, wave: { dur: 2.2 }, point: { dur: 2.0 }, shrug: { dur: 1.6 }, laugh: { dur: 2.0 }, tilt: { dur: 2.0 }, weave: { dur: 4 } };
  function gesture(name, o = {}) {
    if (!GEST[name]) return false;
    st.act = { name, t: 0, dur: o.dur || GEST[name].dur, data: o };
    return true;
  }

  // ---- hops: an arc from where she is to a point (on the web, or onto the moss)
  function hopTo(to, o = {}) {
    return new Promise((resolve) => {
      const from = pos.clone();
      const d = from.distanceTo(to);
      st.hop = { from, to: to.clone(), t: 0, dur: o.dur ?? clamp(0.35 + d * 0.12, 0.4, 0.9), lift: o.lift ?? clamp(0.35 + d * 0.18, 0.4, 1.2), onto: o.onto || st.on, u: o.u, v: o.v, resolve };
    });
  }

  // ---- coming down to talk and going back up
  function comeDown() {
    if (st.on === 'ground') return Promise.resolve();
    st.mending = null;
    return new Promise((resolve) => {
      st.on = 'line';
      st.down = { y0: pos.y, y1: web.foot.y, t: 0, dur: 3.2, dir: -1, resolve, top: onWeb(st.u, st.v, new THREE.Vector3(), 0.08) };
      K.emit('weaver', { what: 'down', x: pos.x, y: pos.y, z: pos.z });
    });
  }
  function goUp() {
    if (st.on === 'web') return Promise.resolve();
    return new Promise((resolve) => {
      // a hop back onto the line under the hub, then the climb
      const top = onWeb(st.u, st.v, new THREE.Vector3(), 0.08);
      const under = new THREE.Vector3(top.x + web.n.x * PERCH, web.foot.y, top.z + web.n.z * PERCH);
      hopTo(under, { onto: 'ground' }).then(() => {
        st.on = 'line';
        st.down = { y0: web.foot.y, y1: top.y, t: 0, dur: 4.2, dir: 1, resolve, top };
      });
    });
  }

  // ---- mending: tears come as world events or calls; she hops to each and weaves
  // (props' web raises 'props' { id: 'web', what: 'tear' } and keeps the hole in web.hole)
  world.on?.((type, d) => {
    if (!d || d.source === 'npcs') return;
    const tear = (type === 'props' && d.id === 'web' && d.what === 'tear') || (type === 'web' && d.what === 'tear');
    if (!tear) return;
    const hole = K.modules.props?.web?.hole;
    api.mend(hole || d.at || d.point || (d.x !== undefined ? d : null), d.id);
  });

  function update(dt) {
    st.time += dt;
    st.t += dt;
    if (st.held) return;
    if (st.act) {
      st.act.t += dt;
      if (st.act.t >= st.act.dur) st.act = null;
    }
    const night = cond.night && !st.talk;
    st.sleep += ((night && st.on === 'web' && !st.mending && st.mendQ.length === 0 ? 1 : 0) - st.sleep) * Math.min(1, dt * 0.5);
    // the heroes: who is near the web's foot
    const near = K.heroes.nearest(web.foot.x, web.foot.z, NEAR);
    if (near) {
      st.heroT += dt;
      st.awayT = 0;
    } else {
      st.awayT += dt;
      st.heroT = 0;
    }
    // where she looks: a talking hero, the nearest hero, a buzzing thing, or a slow look round
    let target = st.lookAt;
    if (st.talk) {
      st.talk.t += dt;
      const hp = st.talk.hero?.pos;
      if (hp) target = _c.set(hp.x, (hp.y ?? 0) + 0.6, hp.z);
      if (st.talk.t > 14 || !hp || Math.hypot(hp.x - pos.x, hp.z - pos.z) > 10) st.talk = null;
    } else if (!target && near && !st.mending) target = _c.set(near.hero.pos.x, (near.hero.pos.y ?? 0) + 0.6, near.hero.pos.z);
    // the head's swivel: a jumping spider turns her whole front to face you; off the web her whole body turns too
    if (target) {
      if (st.on === 'ground') {
        lookAngles(pos.x, pos.y + 0.6, pos.z, st.h, target, 0.7, 0.5, st.lookGoal);
        if (!st.hop && Math.abs(st.lookGoal.yaw) > 0.45) st.h = turnTo(st.h, headingTo(target.x - pos.x, target.z - pos.z), dt * 3);
      } else {
        // on the web: her face points out of the web; the yaw is across the web, the pitch up and down it
        _a.subVectors(target, pos);
        const across = _a.dot(web.right), outN = Math.max(0.5, _a.dot(web.n)), upv = _a.y;
        st.lookGoal.yaw = clamp(Math.atan2(across, outN), -0.6, 0.6);
        st.lookGoal.pitch = clamp(-Math.atan2(upv, outN) * 0.5, -0.4, 0.4);
      }
    } else {
      st.lookGoal.yaw = 0.25 * wob(st.time * 0.4, 3);
      st.lookGoal.pitch = 0.1 * wob(st.time * 0.3, 5);
    }
    // the head tilt (curious): often while you talk, now and then otherwise
    st.tiltT -= dt;
    if (st.tiltT <= 0) {
      st.tiltT = st.talk ? rng.float(1.2, 2.6) : rng.float(3, 8);
      st.lookGoal.tilt = rng.chance(0.3) ? 0 : rng.float(0.22, 0.38) * (rng.chance(0.5) ? 1 : -1);
    }
    const k = Math.min(1, dt * 5); // spiders turn quickly
    st.look.yaw += (st.lookGoal.yaw - st.look.yaw) * k;
    st.look.pitch += (st.lookGoal.pitch - st.look.pitch) * k;
    st.look.tilt += (st.lookGoal.tilt - st.look.tilt) * Math.min(1, dt * 3);

    // the hop
    if (st.hop) {
      const hp = st.hop;
      hp.t += dt;
      const q = clamp(hp.t / hp.dur);
      pos.lerpVectors(hp.from, hp.to, smooth(q));
      const arc = Math.sin(q * Math.PI) * hp.lift;
      if (st.on === 'web' || hp.onto === 'web') pos.addScaledVector(web.n, arc * 0.6).y += arc * 0.4;
      else pos.y += arc;
      if (q >= 1) {
        st.hop = null;
        st.on = hp.onto;
        if (hp.u !== undefined) {
          st.u = hp.u;
          st.v = hp.v;
        }
        K.fx.puff(pos.x, pos.y, pos.z, 3, '#8f7b5c', 0.3);
        hp.resolve();
      }
      return;
    }
    // the dragline
    if (st.down) {
      const d = st.down;
      d.t += dt;
      const q = clamp(d.t / d.dur);
      const y = lerp(d.y0, d.y1, d.dir < 0 ? smooth(q) : q);
      pos.set(d.top.x + web.n.x * PERCH, y, d.top.z + web.n.z * PERCH);
      if (q >= 1) {
        st.down = null;
        if (d.dir < 0) {
          st.on = 'ground';
          pos.y = web.foot.y;
          st.h = Math.atan2(web.n.x, web.n.z);
          K.fx.puff(pos.x, pos.y, pos.z, 4, '#8f7b5c', 0.4);
          // a little hop out to the foot spot, facing out
          hopTo(web.foot, { onto: 'ground' }).then(() => d.resolve());
        } else {
          placeOnWeb(st.u, st.v);
          d.resolve();
        }
      }
      return;
    }
    // weaving (the story's rope, or a mend)
    if (st.weave) {
      st.weave.t += dt;
      if (st.weave.t >= st.weave.dur) {
        const w = st.weave;
        st.weave = null;
        w.resolve();
      }
      return;
    }
    if (st.mending) {
      const m = st.mending;
      m.t += dt;
      if (m.t > 4.5) {
        st.mending = null;
        K.emit('web', { what: 'mended', id: m.id, x: pos.x, y: pos.y, z: pos.z });
        m.resolve?.();
      }
      return;
    }
    if (st.mendQ.length && !st.talk) {
      const m = st.mendQ.shift();
      const go = () => {
        const [u, v] = m.uv;
        const to = onWeb(u, v);
        hopTo(to, { onto: 'web', u, v }).then(() => {
          st.mending = { t: 0, id: m.id, point: m.point, resolve: m.resolve };
          // the hole closes while she weaves (props' web.mend(seconds))
          try {
            K.modules.props?.web?.mend?.(4.3);
          } catch (e) {
            console.error('[npcs] weaver: web.mend failed', e);
          }
          K.emit('web', { what: 'mending', id: m.id, x: to.x, y: to.y, z: to.z });
        });
      };
      if (st.on === 'web') go();
      else goUp().then(go);
      return;
    }
    // the routine
    if (st.on === 'ground') {
      if (st.talk) return;
      if (st.awayT > 6 || (cond.night && st.awayT > 2)) goUp();
      else if (rng.chance(dt * 0.12) && !st.act) gesture(rng.chance(0.5) ? 'tilt' : 'wave', { dur: 1.6 });
      return;
    }
    if (st.on === 'web') {
      onWeb(st.u, st.v, pos);
      if (!cond.night && st.heroT > 1.2 && !st.mendQ.length) {
        comeDown();
        return;
      }
      // night: to her retreat on the stalk (props' anchors.retreat) to sleep; morning: back to the hub
      const ret = retreatUV();
      if (cond.night && ret && Math.hypot(st.u - ret[0], st.v - ret[1]) > 0.3) {
        hopTo(onWeb(ret[0], ret[1]), { onto: 'web', u: ret[0], v: ret[1], dur: 1.2, lift: 0.8 });
        return;
      }
      if (cond.night || st.sleep > 0.5) return;
      st.spotT -= dt;
      if (st.spotT <= 0) {
        st.spotT = rng.float(7, 16);
        let i = rng.int(0, SPOTS.length - 1);
        if (i === st.spot) i = (i + 1) % SPOTS.length;
        st.spot = i;
        const [u, v] = SPOTS[i];
        hopTo(onWeb(u, v), { onto: 'web', u, v });
      }
    }
  }

  // ---- the pose
  function buildPose() {
    P.clear();
    const t = st.time;
    const sleep = st.sleep;
    // breathing, the palps' wiggle, the head's swivel and tilt
    const br = Math.sin((t * TAU) / 2.6);
    P.s(B.abd, 1 + 0.02 * br, 1 + 0.025 * br, 1 + 0.02 * br);
    const wig = (1 - sleep) * (st.talk ? 1 : 0.6);
    P.r(B.palpL, 0.3 * Math.sin(t * 6.1) * wig, 0, 0.1 * Math.sin(t * 3.3));
    P.r(B.palpR, 0.3 * Math.sin(t * 6.1 + 2.1) * wig, 0, -0.1 * Math.sin(t * 3.7));
    const lk = st.look;
    P.r(B.ceph, lk.pitch * (1 - sleep), lk.yaw * (1 - sleep), lk.tilt * (1 - sleep));
    P.r(B.abd, 0, -lk.yaw * 0.3, -lk.tilt * 0.3);
    // she holds her front up to look at you (a jumping spider's way): on the web the body already leans back on the
    // silk, on the moss the head lifts; asleep it sinks
    const onW = st.on === 'web' || (st.hop && st.hop.onto === 'web' && st.on === 'web');
    if (onW) P.r(B.ceph, -0.12 * (1 - sleep) + 0.2 * sleep, 0, 0);
    else P.r(B.ceph, st.talk ? -0.3 : -0.2, 0, 0);
    // a slow idle shift of the legs
    for (const L of R.legs) {
      const b = B[`leg${L.i}${L.s}`], sb = B[`shin${L.i}${L.s}`];
      const w = Math.sin(t * 0.9 + L.i * 1.7 + (L.k > 0 ? 0 : 2)) * 0.04;
      P.r(b, w, 0, 0);
      // asleep: legs drawn in close round her
      P.r(b, -0.3 * sleep, 0, L.k * 0.25 * sleep);
      P.r(sb, 0.6 * sleep, 0, 0);
    }
    // the hop: legs tuck in the air, a squash on landing
    if (st.hop) {
      const q = clamp(st.hop.t / st.hop.dur);
      const air = Math.sin(q * Math.PI);
      for (const L of R.legs) {
        P.r(B[`leg${L.i}${L.s}`], -0.35 * air * (L.i < 2 ? 1 : -0.6), 0, 0);
        P.r(B[`shin${L.i}${L.s}`], 0.5 * air, 0, 0);
      }
      const sq = q < 0.15 ? 1 - q / 0.15 : q > 0.85 ? (q - 0.85) / 0.15 : 0;
      P.s(B.body, 1 + 0.08 * sq, 1 - 0.12 * sq, 1 + 0.08 * sq);
    }
    // on the dragline: legs gathered, the front pair up holding the thread
    if (st.down) {
      for (const L of R.legs) {
        P.r(B[`leg${L.i}${L.s}`], L.i < 2 ? -0.6 : 0.3, 0, L.k * 0.2);
        P.r(B[`shin${L.i}${L.s}`], 0.5, 0, 0);
      }
    }
    // mending and weaving: the abdomen wags, the back legs pull silk, the front legs tap
    if (st.mending || st.weave) {
      const k = (st.mending || st.weave).t;
      P.r(B.abd, 0.15 * Math.sin(k * 7), 0.25 * Math.sin(k * 3.5), 0);
      for (const L of R.legs) {
        if (L.i === 3) P.r(B[`leg3${L.s}`], 0.35 * Math.sin(k * 7 + (L.k > 0 ? 0 : Math.PI)), 0, 0);
        if (L.i === 0) P.r(B[`leg0${L.s}`], -0.3 - 0.25 * Math.max(0, Math.sin(k * 9 + (L.k > 0 ? 0 : 1.5))), 0, 0);
      }
    }
    // gestures
    const a = st.act;
    if (a) {
      const w = env(a, 0.25, 0.35);
      const k = a.t;
      if (a.name === 'nod') {
        P.r(B.ceph, 0.22 * Math.sin(Math.min(k / 1.1, 1) * TAU * 1.5) * w, 0, 0);
      } else if (a.name === 'wave') {
        // both front legs up, one waving: the jumping spider's hello
        P.r(B.leg0L, -1.2 * w, 0, 0.3 * w);
        P.r(B.shin0L, -0.4 * w + 0.35 * Math.sin(k * 9) * w, 0, 0);
        P.r(B.leg0R, -0.9 * w, 0, -0.2 * w);
        P.r(B.ceph, -0.1 * w, 0, 0);
      } else if (a.name === 'point') {
        P.r(B.leg0R, -0.7 * w, -0.4 * w, -0.2 * w);
        P.r(B.shin0R, -0.6 * w, 0, 0);
      } else if (a.name === 'shrug') {
        P.r(B.palpL, -0.5 * w, 0, 0.3 * w);
        P.r(B.palpR, -0.5 * w, 0, -0.3 * w);
        P.t(B.ceph, 0, 0.04 * w, 0);
        P.r(B.ceph, 0, 0, 0.2 * w * Math.sin(k * 4));
      } else if (a.name === 'laugh') {
        P.t(B.body, 0, 0.06 * Math.abs(Math.sin(k * 11)) * w, 0);
        P.r(B.abd, 0, 0, 0.08 * Math.sin(k * 22) * w);
        P.r(B.ceph, -0.12 * w, 0, 0);
      } else if (a.name === 'tilt') {
        P.r(B.ceph, 0, 0, 0.36 * w * (a.data.side ?? 1));
      }
    }
  }

  const _o = new THREE.Vector3();
  const api = {
    who: 'weaver',
    get pos() {
      return pos;
    },
    get state() {
      return st.hop ? 'hop' : st.down ? (st.down.dir < 0 ? 'down' : 'up') : st.mending ? 'mend' : st.weave ? 'weave' : st.sleep > 0.5 ? 'sleep' : st.on;
    },
    body,
    web,
    update,
    draw() {
      buildPose();
      body.pos.copy(pos);
      // (polish 1) on the web she perches on its face turned out to you, leaning back on the silk with her face up to
      // the camera; on the line she hangs from her spinnerets, head down a little; on the moss she stands
      const line = st.on === 'line' || !!st.down;
      const wall = st.on === 'web' || line || (st.hop && st.hop.onto === 'web');
      if (wall) {
        body.pitch = line ? 0.55 : -0.42 * (1 - st.sleep) - 0.1;
        body.h = Math.atan2(web.n.x, web.n.z);
        body.roll = 0;
      } else {
        body.pitch = 0;
        body.h = st.h;
      }
      body.poolK = st.on === 'ground' && !st.hop ? 1 : 0;
      const shown = body.draw();
      // the dragline from the hub's thread down to her spinnerets while she is off the web
      if (shown && (st.on !== 'web' || st.down)) {
        const top = st.down ? st.down.top : onWeb(st.u, st.v, _a, 0.08);
        body.world(B.abd, SPIN[0], SPIN[1], SPIN[2], _o);
        drawLine(top, _o, true);
      } else drawLine(null, null, false);
      if (talk) talk.pos.copy(web.foot).setY(web.foot.y + 0.5);
    },
    gesture,
    lookAt(p) {
      st.lookAt = p ? new THREE.Vector3(p.x, p.y ?? pos.y, p.z) : null;
      return api;
    },
    talkTo(hero) {
      st.talk = { hero, t: 0 };
      const emit = () => K.emit('talk', { who: 'weaver', id: 'npc:weaver', hero: hero?.kind, actor: hero, x: pos.x, y: pos.y + 0.8, z: pos.z });
      if (st.on === 'web' && !st.mending && !st.weave) {
        comeDown().then(() => gesture('tilt', { side: 1 }));
        emit();
      } else {
        gesture('tilt', { side: rng.chance(0.5) ? 1 : -1 });
        emit();
      }
      return api;
    },
    comeDown,
    goUp,
    /** hop to a world point (on the web if `web` is true: its u, v are worked out) */
    hop(p, o = {}) {
      if (o.web) {
        _a.subVectors(p, web.hub);
        const u = _a.dot(web.right), v = _a.y;
        return hopTo(onWeb(u, v), { onto: 'web', u, v });
      }
      return hopTo(new THREE.Vector3(p.x, p.y ?? K.groundY(p.x, p.z), p.z), { onto: 'ground' });
    },
    /** mend a tear: point (world, or { u, v } on the web) or the hub; resolves when it is whole */
    mend(point = null, id) {
      return new Promise((resolve) => {
        let uv = [0, 0];
        if (point && point.u !== undefined) uv = [point.u, point.v];
        else if (point) {
          const p = Array.isArray(point) ? _a.set(point[0], point[1], point[2]) : _a.set(point.x, point.y, point.z);
          p.sub(web.hub);
          uv = [clamp(p.dot(web.right), -web.r * 0.8, web.r * 0.8), clamp(p.y, -web.r * 0.8, web.r * 0.8)];
        }
        st.mendQ.push({ uv, id, point, resolve });
      });
    },
    /** weave for a while where she is (the story's silk rope) */
    weave(seconds = 5) {
      return new Promise((resolve) => {
        st.weave = { t: 0, dur: seconds, resolve };
        K.emit('weaver', { what: 'weave', x: pos.x, y: pos.y, z: pos.z });
      });
    },
    /** stills: 'web' | 'ground' | 'hop' | 'line' | 'sleep' | 'mend' | a gesture, at phase 0..1 */
    pose(name, phase = 0.5) {
      st.held = null;
      st.act = null;
      st.hop = st.down = st.mending = st.weave = null;
      st.sleep = 0;
      resolveWeb();
      if (name === 'web' || name === 'sleep' || name === 'mend') {
        placeOnWeb(SPOTS[0][0], SPOTS[0][1]);
        if (name === 'sleep') st.sleep = 1;
        if (name === 'mend') st.mending = { t: phase * 4 };
      } else if (name === 'line') {
        st.on = 'line';
        const top = onWeb(0, 0, new THREE.Vector3(), 0.08);
        st.down = { y0: top.y, y1: web.foot.y, t: phase * 3.2, dur: 3.2, dir: -1, top, resolve() {} };
        pos.set(top.x + web.n.x * PERCH, lerp(top.y, web.foot.y, smooth(phase)), top.z + web.n.z * PERCH);
      } else {
        st.on = 'ground';
        pos.copy(web.foot);
        st.h = Math.atan2(web.n.x, web.n.z);
        if (name === 'hop') {
          st.hop = { from: web.foot.clone(), to: web.foot.clone().addScaledVector(web.right, 1.2), t: phase * 0.6, dur: 0.6, lift: 0.6, onto: 'ground', resolve() {} };
          pos.lerpVectors(st.hop.from, st.hop.to, smooth(phase)).y += Math.sin(phase * Math.PI) * 0.6;
        } else if (GEST[name]) st.act = { name, t: phase * GEST[name].dur, dur: GEST[name].dur, data: { side: 1 } };
      }
      st.held = { name, phase };
      return api;
    },
    release() {
      st.held = null;
      st.hop = st.down = null;
      return api;
    },
    st,
  };
  const talk = addTalk(K, api, { pos: web.foot.clone().setY(web.foot.y + 0.5), r: 2.4 });
  return api;
}
