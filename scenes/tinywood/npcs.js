import * as THREE from 'three';
import { makeKit, RAMP } from './npcs-kit.js';
import { makeMaterial } from '../../engine/material.js';
import { defineRamp } from '../../engine/palette.js';

// Tiny Wood's supporting characters (DESIGN.md section 5, docs/tinywood/npcs.md): Old Toad on his pebble, the
// weaver (a jumping spider) on the Dew Web, the snail of the fern edge, the ant crew on their trail, the robin (the
// giant), and the hamlet's mice (the Elder, the lamplighter, the baker and the kid) on the mouse builder's body.
//
// Each character lives in its own file (npcs-<who>.js) and is loaded in a try, so one broken character never takes
// the others down. The simulation steps in update() (fixed steps); every skinned rig is posed once per drawn frame
// in post(), and only when it is near the view.
//
// API (ctx.modules.npcs): toad, weaver, snail, ants, robin, elder, lamplighter, baker, kid. Every talking character
// has gesture(name) ('nod' | 'wave' | 'point' | 'shrug' | 'laugh'), lookAt(point | null), talkTo(hero), pos, and an
// interactable 'npc:<who>' that on E turns it to the hero, gestures and raises world 'talk' { who, id, hero, actor }.
// window.__npcs is the same object (for tests and stills).

// (the dark rework, Dec 5; STORY-gloam.md section 2, docs/tinywood/hall.md) The friendly weaver and the ants are
// switched off (their files stay; put their lines back here to bring them home). The robin is a carrion crow (the
// `robin` name stays, `crow` is the same object). The hamlet's mice are Lanternhall's wood elves (elf-folk-npcs.js on
// elf-folk-model.js; npcs-mice.js stays on disk): `elder`, `lamplighter`, `baker`, `kid` and `mice` still work, and
// `alder`, `wick`, `bramble`, `pip`, `folk` and `wardens` (wardens.show(n), 0 to 4) are new.
const CAST = [
  ['toad', './npcs-toad.js', 'buildToad'],
  // ['weaver', './npcs-weaver.js', 'buildWeaver'],
  ['snail', './npcs-snail.js', 'buildSnail'],
  // ['ants', './npcs-ants.js', 'buildAnts'],
  ['robin', './npcs-robin.js', 'buildRobin'],
  ['mice', './elf-folk-npcs.js', 'buildFolk'],
];

export async function build(ctx) {
  const t0 = performance.now();
  const K = makeKit(ctx);
  if (ctx.params?.get?.('npcfloor') === '1' && !ctx.modules?.terrain) devFloor(ctx);
  const files = ctx.files;
  const systems = [];
  const api = { K, systems };
  for (const [name, file, fn] of CAST) {
    if (files && !files.has(file.slice(2))) continue;
    try {
      const m = await import(file);
      const s = await m[fn](K, api);
      if (!s) continue;
      s.name = name;
      systems.push(s);
      if (s.cast) Object.assign(api, s.cast);
      else api[name] = s;
      if (name === 'robin') api.crow = s;
    } catch (e) {
      console.error(`[npcs] ${name} failed:`, e?.stack || e);
    }
  }
  let time = 0;
  const timing = { update: 0, draw: 0, frames: 0, steps: 0 };
  Object.assign(api, {
    update(dt) {
      const a = performance.now();
      time += dt;
      K.time = time;
      K.cond.update(dt);
      K.heroes.update(dt);
      K.fx.update(dt);
      for (const s of systems) {
        if (!s.update) continue;
        try {
          s.update(dt, time);
        } catch (e) {
          console.error(`[npcs] ${s.name} update failed:`, e);
          s.update = null;
        }
      }
      timing.update += performance.now() - a;
      timing.steps++;
    },
    post() {
      const a = performance.now();
      K.frame++;
      K.fx.begin();
      for (const s of systems) {
        if (!s.draw) continue;
        try {
          s.draw(time);
        } catch (e) {
          console.error(`[npcs] ${s.name} draw failed:`, e);
          s.draw = null;
        }
      }
      K.fx.end();
      timing.draw += performance.now() - a;
      timing.frames++;
    },
    /** cost: visible meshes, triangles and draw calls of the module, its CPU time per step and per frame */
    stats() {
      let meshes = 0, tris = 0;
      ctx.scene.traverse((o) => {
        if (!o.visible || !(o.isMesh || o.isPoints)) return;
        if (!o.userData.npcs && !/^npc|^tinywood-npc/.test(o.name) && !isOurs(o)) return;
        meshes++;
        const g = o.geometry;
        const n = g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
        tris += o.isInstancedMesh ? n * o.count : o.isPoints ? 0 : n;
      });
      const r = { meshes, tris: Math.round(tris), updateMs: timing.update / Math.max(1, timing.steps), drawMs: timing.draw / Math.max(1, timing.frames) };
      timing.update = timing.draw = timing.frames = timing.steps = 0;
      return r;
    },
  });
  function isOurs(o) {
    for (let p = o; p; p = p.parent) if (p.userData?.npcs) return true;
    return false;
  }
  if (typeof window !== 'undefined') window.__npcs = api;
  console.info(`[npcs] built in ${Math.round(performance.now() - t0)} ms (${systems.map((s) => s.name).join(', ')})`);
  return api;
}

/** ?npcfloor=1 with no terrain module: a plain moss ground from the plan, the puddle and a pebble (for reviews only) */
function devFloor(ctx) {
  const L = ctx.layout;
  defineRamp(RAMP('devMoss'), ['#2c3a1c', '#3a4a22', '#4a5c2a', '#5b6e32', '#6d803c', '#809248']);
  defineRamp(RAMP('devWater'), ['#1f3b3a', '#284846', '#315452', '#3b605c']);
  defineRamp(RAMP('devStone'), ['#3a3a36', '#4e4d47', '#64625a', '#7a776d', '#908c80']);
  const n = 120, s = 1;
  const g = new THREE.PlaneGeometry(n * s, n * s, n, n).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, L.height(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, makeMaterial({ ramp: RAMP('devMoss'), grain: 0.3, mottle: 0.4, outline: 0 }));
  m.name = 'npc-devfloor';
  ctx.scene.add(m);
  const w = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), makeMaterial({ ramp: RAMP('devWater'), grain: 0.2, outline: -1, speckle: 0 }));
  w.scale.set(L.PUDDLE.rx, 1, L.PUDDLE.rz);
  w.rotation.y = L.PUDDLE.ry;
  w.position.set(L.PUDDLE.x, L.PUDDLE.level, L.PUDDLE.z);
  ctx.scene.add(w);
  const T = L.SITES.toadRock;
  const r = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), makeMaterial({ ramp: RAMP('devStone'), grain: 0.3, outline: 0.9 }));
  r.scale.set(T.r, 1.1, T.r * 0.9);
  r.position.set(T.x, L.PUDDLE.level + T.h - 1.1, T.z);
  ctx.scene.add(r);
  const st = new THREE.Mesh(new THREE.CylinderGeometry(L.STUMP.r, L.STUMP.r * 1.08, L.STUMP.top, 40), makeMaterial({ ramp: RAMP('devStone'), grain: 0.3, outline: 0.9 }));
  st.position.set(L.STUMP.x, L.STUMP.top / 2, L.STUMP.z);
  ctx.scene.add(st);
}
