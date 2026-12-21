import * as THREE from 'three';
import { makeMaterial } from '../../engine/material.js';
import { RAMP } from './life-kit.js';

// A stand-in ground for checking the small life on its own (?only=life or ?only=life,...) while the terrain and the
// water are not loaded: the plan's heights as a plain moss sheet and the puddle as a flat teal plane. Built only when
// those modules are missing, so it never shows in the real wood.

export function buildLabGround(K) {
  const { L, scene, ctx } = K;
  const out = [];
  if (!ctx.modules.terrain) {
    const B = L.BOUNDS;
    const step = 0.5;
    const nx = Math.round((B.x1 - B.x0) / step), nz = Math.round((B.z1 - B.z0) / step);
    const g = new THREE.PlaneGeometry(B.x1 - B.x0, B.z1 - B.z0, nx, nz).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + cx, z = p.getZ(i) + cz;
      const e = L.edgeDist(x, z);
      p.setXYZ(i, x, e < -0.5 ? -8 : L.height(x, z), z);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, makeMaterial({ ramp: RAMP('labMoss'), grain: 0.5, mottle: 0.5, mottleScale: 0.35, outline: 0, sunK: 0.5, skyK: 0.3 }));
    m.name = 'life:lab:ground';
    scene.add(m);
    out.push(m);
  }
  if (!ctx.modules.water) {
    const P = L.PUDDLE;
    const g = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, makeMaterial({ ramp: RAMP('labWater'), grain: 0.2, outline: -1, speckle: 0, sunK: 0.2, skyK: 0.4, shadowRecv: 0.6 }));
    m.scale.set(P.rx * 1.02, 1, P.rz * 1.02);
    m.rotation.y = P.ry;
    m.position.set(P.x, P.level, P.z);
    m.name = 'life:lab:water';
    scene.add(m);
    out.push(m);
  }
  return out;
}
