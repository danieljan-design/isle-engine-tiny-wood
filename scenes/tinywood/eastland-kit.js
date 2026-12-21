import * as THREE from 'three';
import { vary, cyl, cone, blob, flat, merge } from '../../engine/geo.js';
import { LAYER_SHADOW } from '../../engine/core.js';

// The east land's helpers (the dark rework, Dec 5 2026; docs/tinywood/east.md): the hollow log's frame and the
// orcs' log trap. (This file was a cozy kit from a stopped builder; that theme is gone and so is its code. Its log
// frame is kept.)
//
//   logAt(L, s, lat)             the point on the tunnel's floor s metres in from the west mouth, lat to the south
//   makeTrap(ctx, K, S, o)       the log trap: a heavy spiked log hung on two ropes from two gibbets over a path,
//                                pulled up to one side on a trip line. -> trap (see below)
//
// trap: { id, x, z, y, dropped, landed, anchors: [rope a, rope b], drop(), zone: { x, y, z, hw, hd, ry }, group }
//   drop(): the trip line goes, the log swings down across the path (body height at the bottom), up the far side, the
//   worn ropes part at the top of the swing and it falls and rolls to rest beside the path, where it stays (a
//   collider). Events (world 'dark'): { id, what: 'drop' }, { what: 'swing' } as it passes the bottom, { what: 'land' }.
//   Nothing is allocated per frame.

const TAU = Math.PI * 2;

/** the tunnel's floor: s metres along the log from its west end, lat metres to its south side -> [x, y, z] */
export function logAt(L, s, lat = 0) {
  const G = L.LOG;
  const x = G.a.x + G.dir.x * s - G.dir.z * lat, z = G.a.z + G.dir.z * s + G.dir.x * lat;
  const y = G.tunnelAt?.(x, z) ?? G.floorAt(Math.min(1, Math.max(0, s / G.len)));
  return [x, y, z];
}

/**
 * o: { id, x, z (the path's point under the pivot), dx, dz (the path's direction), side (+1: the gibbets on the
 * left of the direction), along (the gibbets' half spread along the path, 1.85), lean (how far the log is pulled up,
 * radians, 1.25) }
 */
export function makeTrap(ctx, K, S, o) {
  const { world } = ctx;
  const { M, H } = K;
  const id = o.id || 'trap';
  const pl = Math.hypot(o.dx, o.dz), pd = [o.dx / pl, o.dz / pl];
  const sd = o.side ?? 1;
  const nN = [pd[1] * sd, -pd[0] * sd]; // towards the gibbets
  const AL = o.along ?? 1.85, LAT = 1.85;
  const ryArm = Math.atan2(-nN[0], -nN[1]);
  const tips = [];
  for (const f of [-1, 1]) {
    const px = o.x + pd[0] * AL * f + nN[0] * LAT, pz = o.z + pd[1] * AL * f + nN[1] * LAT;
    const g = S.gibbet(px, pz, { h: 4.3, arm: 1.85, ry: ryArm });
    tips.push(g.tip);
  }
  const pivot = new THREE.Vector3((tips[0][0] + tips[1][0]) / 2, (tips[0][1] + tips[1][1]) / 2 - 0.05, (tips[0][2] + tips[1][2]) / 2);
  const gy = H(o.x, o.z);
  const R = 0.36, LEN = 3.1, HIT = 1.25; // the log's radius and length, its centre's height over the path at the bottom
  const Lr = pivot.y - (gy + HIT);
  const half = Math.hypot(tips[1][0] - tips[0][0], tips[1][2] - tips[0][2]) / 2;

  // the swing: local +z along the path, local +x towards the gibbets; rotation.z swings the log (+ towards them)
  const swing = new THREE.Group();
  swing.name = `tdark:${id}`;
  swing.position.copy(pivot);
  swing.rotation.y = Math.atan2(pd[0], pd[1]);
  const lean = o.lean ?? 1.25;
  swing.rotation.z = lean;

  // the log: bark, two lashings, sharpened stakes driven through it (both ways), old blood on the points
  const lg = new THREE.Group();
  {
    const parts = [];
    const add = (g, m) => {
      g.applyMatrix4(m);
      parts.push(g);
    };
    const T = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    add(vary(new THREE.CylinderGeometry(R, R * 1.08, LEN, 9, 3).rotateX(Math.PI / 2), 0.02, 0.25), T(0, 0, 0));
    for (const e of [-1, 1]) add(vary(new THREE.CircleGeometry(R * 0.98, 9).rotateY(e > 0 ? 0 : Math.PI), 0.18, 0), T(0, 0, e * LEN / 2 * 1.001));
    for (const z of [-0.9, 0.9]) add(vary(new THREE.TorusGeometry(R * 1.04, 0.035, 4, 10), -0.18, 0.6), T(0, 0, z));
    // (dress2, Dec 7: the stakes are fresh-cut pale wood, longer, a mesh of their own in the bone ramp, so the log
    // reads on the dark moss set or dropped; the cut ends of the log pale too)
    const pl = [];
    let k = 0;
    for (const z of [-1.15, -0.55, 0.05, 0.6, 1.2]) {
      for (const e of [-1, 1]) {
        const a = e * Math.PI / 2 + Math.sin(++k * 2.3) * 0.35;
        const g = vary(cone(0.075, 0.8, 5), -0.02 + 0.05 * Math.sin(k * 1.9), 0);
        g.applyMatrix4(T(Math.cos(a) * R * 0.7, Math.sin(a) * R * 0.7, z, 0, 0, a - Math.PI / 2));
        pl.push(g);
      }
    }
    for (const e of [-1, 1]) {
      const g = vary(new THREE.CircleGeometry(R * 0.9, 9).rotateY(e > 0 ? 0 : Math.PI), -0.1, 0);
      g.applyMatrix4(T(0, 0, e * LEN / 2 * 1.004));
      pl.push(g);
    }
    const mesh = new THREE.Mesh(mergeList(parts), M.wood);
    mesh.layers.enable(LAYER_SHADOW);
    mesh.name = `tdark:${id}:log`;
    lg.add(mesh);
    const stakes = new THREE.Mesh(mergeList(pl), M.pale);
    stakes.layers.enable(LAYER_SHADOW);
    stakes.name = `tdark:${id}:stakes`;
    lg.add(stakes);
    // blood on the stakes' points and the bark where it struck, and the orcs' red daubed round its middle in two bands
    const bl = [];
    for (const z of [-0.55, 0.6]) bl.push(vary(new THREE.BoxGeometry(0.05, 0.4, 0.03).translate(-R - 0.18, 0, z), -0.1, 0.95));
    bl.push(vary(new THREE.BoxGeometry(0.03, 0.26, 0.5).translate(-R * 1.02, -0.1, -0.2), -0.05, 0.95));
    for (const z of [-0.3, 0.3]) bl.push(vary(new THREE.CylinderGeometry(R * 1.05, R * 1.05, 0.2, 9).rotateX(Math.PI / 2).translate(0, 0, z), 0.22, 0.92));
    bl.push(vary(new THREE.BoxGeometry(0.14, 0.62, 0.03).translate(R * 0.2, -R - 0.28, 0.0), 0.18, 0.92)); // a rag tail
    const bm = new THREE.Mesh(mergeList(bl), M.pale);
    bm.name = `tdark:${id}:blood`;
    lg.add(bm);
  }
  lg.position.set(0, -Lr, 0);
  swing.add(lg);
  // the two ropes, from the arms' ends to the log's ends (part of the swing)
  const rp = [];
  for (const f of [-1, 1]) {
    const a = new THREE.Vector3(0, 0, f * half), c = new THREE.Vector3(0, -Lr + R * 0.8, f * 1.2);
    const l = a.distanceTo(c);
    const g = vary(new THREE.CylinderGeometry(0.04, 0.04, l, 4).translate(0, -l / 2, 0), -0.12, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), c.clone().sub(a).normalize());
    g.applyMatrix4(new THREE.Matrix4().compose(a, q, new THREE.Vector3(1, 1, 1)));
    rp.push(g);
  }
  const ropes = new THREE.Mesh(mergeList(rp), M.pale); // (dress2: pale hemp, not black hide: they read)
  ropes.name = `tdark:${id}:ropes`;
  swing.add(ropes);
  S.group.add(swing);

  // the trip line from the raised log down to a stake past the gibbets
  swing.updateMatrixWorld(true);
  const under = lg.localToWorld(new THREE.Vector3(0, -R, 0));
  const sx = o.x + nN[0] * 3.9, sz = o.z + nN[1] * 3.9, sy = H(sx, sz);
  S.b.add(vary(cyl(0.05, 0.07, 0.75, 5), 0.1), M.wood, new THREE.Matrix4().makeRotationX(-0.25).setPosition(sx, sy - 0.15, sz));
  // (dress2) a red rag tied on the trip stake's head: the orcs' own mark for where not to walk
  S.b.add(vary(new THREE.BoxGeometry(0.16, 0.12, 0.16), 0.25, 0.92), M.pale, new THREE.Matrix4().makeRotationX(-0.25).setPosition(sx, sy + 0.5, sz));
  S.b.add(vary(new THREE.BoxGeometry(0.12, 0.42, 0.02).translate(0.06, -0.21, 0), 0.2, 0.92), M.pale, new THREE.Matrix4().makeRotationZ(0.25).setPosition(sx + 0.06, sy + 0.5, sz));
  const trip = (() => {
    const a = under, c = new THREE.Vector3(sx, sy + 0.55, sz);
    const l = a.distanceTo(c);
    const g = vary(new THREE.CylinderGeometry(0.03, 0.03, l, 4).translate(0, l / 2, 0), -0.05, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize());
    g.applyMatrix4(new THREE.Matrix4().compose(a, q, new THREE.Vector3(1, 1, 1)));
    const m = new THREE.Mesh(g, M.pale); // (dress2: pale, taut: it reads as set)
    m.name = `tdark:${id}:trip`;
    S.group.add(m);
    return m;
  })();
  world.addCollider({ x: sx, z: sz, r: 0.12, kind: 'stake' });

  // where it lands: beside the path on the far side (pre-made colliders, switched on when it lands)
  const lands = [-1, 0, 1].map((f) => world.addCollider({ x: 0, z: 0, r: R + 0.04, top: gy + R * 2, kind: 'log', enabled: false }));

  const tr = {
    id, x: o.x, z: o.z, y: gy + HIT, dropped: false, landed: false, group: swing, log: lg,
    zone: { x: o.x, y: gy + HIT, z: o.z, hw: LEN / 2, hd: R + 0.25, ry: Math.atan2(pd[0], pd[1]) },
    anchors: [],
    drop() {
      if (tr.dropped) return false;
      tr.dropped = true;
      for (const a of tr.anchors) a.enabled = false;
      trip.visible = false;
      K.burst(under.x, under.y, under.z, 6, { color: K.COL.ash, speed: 0.8, up: 1, life: 0.6, gravity: 6 });
      K.emit(id, 'drop', { x: o.x, z: o.z });
      let phi = lean, om = 0, phase = 0, vy = 0, rollT = 0, settle = 0, passed = false;
      const g = 9.8 / Lr;
      const P = new THREE.Vector3();
      K.run((dt) => {
        dt = Math.min(dt, 1 / 30);
        if (phase === 0) {
          // the swing (two sub-steps a frame: it is quick at the bottom)
          for (let i = 0; i < 2; i++) {
            const h = dt / 2;
            om += (-g * Math.sin(phi) - 0.12 * om) * h;
            phi += om * h;
          }
          swing.rotation.z = phi;
          if (!passed && phi < 0) {
            passed = true;
            K.emit(id, 'swing', { x: o.x, y: gy + HIT, z: o.z });
          }
          if (passed && om >= 0) {
            // the top of the far swing: the worn ropes part
            phase = 1;
            swing.updateMatrixWorld(true);
            S.group.attach(lg);
            ropes.scale.y = 0.3;
            lg.getWorldPosition(P);
            K.burst(P.x, P.y + 0.3, P.z, 8, { color: K.COL.ash, speed: 1.2, up: 1.2, life: 0.6, gravity: 7 });
          }
          return true;
        }
        // the ropes' stubs sway back to hanging
        swing.rotation.z *= Math.max(0, 1 - dt * 3);
        if (phase === 1) {
          vy -= 14 * dt;
          lg.position.y += vy * dt;
          lg.rotateZ(dt * 0.8);
          const floor = H(lg.position.x, lg.position.z) + R;
          if (lg.position.y <= floor) {
            lg.position.y = floor;
            if (vy < -3) {
              vy = -vy * 0.22;
              K.burst(lg.position.x, floor - R, lg.position.z, 14, { color: K.COL.ash, speed: 1.6, up: 1.4, life: 0.9, gravity: 6, spread: 0.8 });
            } else {
              phase = 2;
              vy = 0;
            }
          }
          return true;
        }
        if (phase === 2) {
          // it rolls on a little away from the gibbets, then lies still
          rollT += dt;
          const v = 0.9 * Math.max(0, 1 - rollT / 0.9);
          lg.position.x -= nN[0] * v * dt;
          lg.position.z -= nN[1] * v * dt;
          lg.position.y = H(lg.position.x, lg.position.z) + R;
          lg.rotateZ(-(v * dt) / R);
          if (rollT > 0.9) {
            phase = 3;
            for (let i = 0; i < 3; i++) {
              const f = i - 1;
              lands[i].x = lg.position.x + pd[0] * f * (LEN / 2 - R);
              lands[i].z = lg.position.z + pd[1] * f * (LEN / 2 - R);
              lands[i].enabled = true;
            }
            tr.landed = true;
            K.emit(id, 'land', { x: lg.position.x, z: lg.position.z });
          }
          return true;
        }
        settle += dt;
        return settle < 2; // the stubs finish swaying
      });
      return true;
    },
  };
  // the rope anchors: the middles of the two ropes as they hang now
  for (const f of [-1, 1]) {
    const m = swing.localToWorld(new THREE.Vector3(0, -Lr * 0.5, f * (half + 1.2) / 2));
    const a = { id: `${id}.${f < 0 ? 'a' : 'b'}`, x: m.x, y: m.y, z: m.z, r: 0.35, kind: 'rope', of: tr, enabled: true, hit: () => tr.drop() };
    K.anchors.push(a);
    tr.anchors.push(a);
  }
  K.solids.push({ x: o.x + nN[0] * LAT, z: o.z + nN[1] * LAT, r: 2.4 });
  return tr;
}

const mergeList = (list) => {
  const g = merge(list, true);
  g.computeBoundingSphere();
  return g;
};

export { TAU, blob, flat };
