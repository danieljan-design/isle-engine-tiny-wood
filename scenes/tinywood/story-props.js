import * as THREE from 'three';
import { makeMaterial } from '../../engine/material.js';
import { defineRamp } from '../../engine/palette.js';
import { Builder } from '../../engine/geo.js';
import { hallMats } from './hall-dress.js';
import { silverFlameGeo, silverFlameMat } from './props-lights.js';

// The dark story's own small things (story.js, docs/tinywood/story.md):
//   makeBrazier()    a warden's brazier (iron bowl on three pale legs, a silver flame). The one at the lair's door
//                    is in world.flames, so a lit belly shot is possible there.
//   makeCache()      a dead warden's quiver stuck in the moss with a helm: the arrow refill at each boss's door
//   makeMarker()     a slow turning shard of light over a thing to pick up (Skarn's iron jaw)
//   makeFireArrow()  the finale's lit arrow (the story flies it from the watch to the great lantern)
// and two bits of page furniture for the cutscenes, kept from the first story: the skip pill in the HUD's own glass
// and a soft dip to dark for a cut, plus the closing card's picture. Everything else the story moves belongs to
// its owner (props' lanterns and beacons, the hall's great lantern, dark's webs and cocoons, the foes).

const TAU = Math.PI * 2;
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

let mats = null;
function storyMats() {
  if (mats) return mats;
  hallMats(); // (the hall's ramps: pale wood, iron, the silver flame)
  defineRamp('tstory.leather', ['#1d1612', '#2b2119', '#3c2e22', '#4f3d2c', '#644e38', '#7a6146']);
  defineRamp('tstory.fletch', ['#5a6258', '#7b8478', '#9da69a', '#bcc4b8', '#d8ded3', '#eef1ea']);
  defineRamp('tstory.fire', ['#7a2a08', '#b8480c', '#e8781a', '#ffad3a', '#ffd77a', '#fff2c4']);
  defineRamp('tstory.shard', ['#5d7f9c', '#86aecb', '#aed3ea', '#d0eaf8', '#eaf7fd', '#fbfeff']);
  mats = {
    pale: makeMaterial({ ramp: 'thall.pale', grain: 0.3, mottle: 0.25, mottleScale: 3, sunK: 0.56, skyK: 0.26, outline: 0.9, lift: 0.03 }),
    iron: makeMaterial({ ramp: 'thall.iron', grain: 0.3, mottle: 0.3, mottleScale: 4, sunK: 0.62, skyK: 0.22, outline: 0.95 }),
    leather: makeMaterial({ ramp: 'tstory.leather', grain: 0.4, mottle: 0.25, sunK: 0.5, skyK: 0.24, outline: 0.8 }),
    fletch: makeMaterial({ ramp: 'tstory.fletch', grain: 0.2, sunK: 0.55, skyK: 0.26, outline: 0.6, lift: 0.04 }),
    // (fixer D, Dec 7: CRITIC-final 13) the beacons' silver fire (props-lights.js), glow 0.55; it was a white teardrop at glow 1.7
    flame: silverFlameMat(),
    fire: makeMaterial({ ramp: 'tstory.fire', grain: 0.05, mottle: 0, speckle: 0, ditherW: 0.12, sunK: 0.3, skyK: 0.2, lift: 0.2, outline: 0, snow: 0, wet: 0, emissive: [1.7, 0.85, 0.24], emissiveDay: 0.9, emissiveNight: 1, glow: 1.8, emissiveFlicker: { kind: 'torch', amt: 0.35 } }),
    shard: makeMaterial({ ramp: 'tstory.shard', grain: 0, mottle: 0, speckle: 0, ditherW: 0.1, sunK: 0.3, skyK: 0.2, lift: 0.25, outline: 0, snow: 0, wet: 0, emissive: [1.0, 1.25, 1.6], emissiveDay: 0.9, emissiveNight: 1, glow: 1.6 }),
  };
  return mats;
}

/**
 * A warden's brazier: an iron bowl of coals on three pale legs, the hall's own shape made small. Returns
 * { group, flame (a mesh, shown while it burns), top: [x, y, z] (local: where the flame stands), set(on) }.
 */
export function makeBrazier(s = 0.9) {
  const M = storyMats();
  const b = new Builder();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.3, c = Math.cos(a), sn = Math.sin(a);
    const pts = [[0.4, -0.1], [0.16, 0.45], [-0.04, 0.8], [0.2, 1.08], [0.36, 1.2]].map(([r, y]) => new THREE.Vector3(c * r * s, y * s, sn * r * s));
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.045 * s, 5, false), M.pale);
  }
  b.add(new THREE.TorusGeometry(0.1 * s, 0.03 * s, 4, 8).rotateX(Math.PI / 2), M.pale, T(0, 0.72 * s, 0));
  const bowl = new THREE.LatheGeometry([[0.06, 1.0], [0.22, 1.02], [0.36, 1.1], [0.43, 1.22], [0.45, 1.33], [0.41, 1.33], [0.36, 1.24], [0.2, 1.16], [0.001, 1.15]].map(([r, y]) => new THREE.Vector2(r * s, y * s)), 12);
  b.add(bowl, M.iron);
  b.add(new THREE.SphereGeometry(0.36 * s, 8, 4, 0, TAU, 0, Math.PI / 2).scale(1, 0.3, 1), M.iron, T(0, 1.24 * s, 0));
  const group = b.build({ name: 'tstory:brazier' });
  const flame = new THREE.Mesh(silverFlameGeo(s), M.flame);
  flame.name = 'tstory:brazier.flame';
  flame.position.set(0, 1.25 * s, 0);
  flame.visible = false;
  group.add(flame);
  return {
    group, flame, top: [0, 1.33 * s, 0],
    set(on) {
      flame.visible = !!on;
    },
  };
}

/** a dead warden's cache: her quiver stuck upright in the moss, arrows in it, three more in the ground, her helm */
export function makeCache() {
  const M = storyMats();
  const b = new Builder();
  // the quiver, leaning
  const lean = new THREE.Matrix4().makeRotationZ(0.22).setPosition(0, 0, 0);
  b.add(new THREE.CylinderGeometry(0.11, 0.085, 0.62, 7).translate(0, 0.33, 0), M.leather, lean);
  b.add(new THREE.TorusGeometry(0.115, 0.02, 4, 8).rotateX(Math.PI / 2).translate(0, 0.6, 0), M.pale, lean);
  const arrow = (x, z, h, tilt, turn) => {
    const m = new THREE.Matrix4().makeRotationY(turn).multiply(new THREE.Matrix4().makeRotationZ(tilt)).setPosition(x, 0, z);
    b.add(new THREE.CylinderGeometry(0.014, 0.014, h, 4).translate(0, h / 2, 0), M.pale, m);
    b.add(new THREE.ConeGeometry(0.05, 0.16, 4).scale(1, 1, 0.25).translate(0, h - 0.06, 0), M.fletch, m);
  };
  // in the quiver
  for (let i = 0; i < 5; i++) arrow(-0.13 + Math.cos(i * 1.3) * 0.04, Math.sin(i * 1.3) * 0.04, 0.92 + (i % 3) * 0.05, 0.22 + (i - 2) * 0.03, i * 1.3);
  // stuck in the moss beside it
  arrow(0.34, 0.12, 0.62, -0.18, 0.4);
  arrow(0.44, -0.16, 0.58, 0.14, 2.1);
  arrow(0.22, -0.3, 0.6, -0.1, 4.0);
  // her helm, tipped
  const helm = new THREE.Matrix4().makeRotationZ(-0.5).setPosition(-0.42, 0.13, 0.22);
  b.add(new THREE.SphereGeometry(0.17, 8, 5, 0, TAU, 0, Math.PI * 0.6), M.pale, helm);
  b.add(new THREE.ConeGeometry(0.04, 0.2, 4).translate(0, 0.24, 0), M.pale, helm);
  const group = b.build({ name: 'tstory:cache' });
  return group;
}

/** a slow turning shard of light over a thing to pick up, with a thin line of light under it (the story bobs it) */
export function makeMarker() {
  const M = storyMats();
  const group = new THREE.Group();
  group.name = 'tstory:marker';
  const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.16).scale(0.7, 1.5, 0.7), M.shard);
  shard.name = 'tstory:marker.shard';
  shard.position.y = 1.25;
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.85, 4).translate(0, 0.52, 0), M.shard);
  line.name = 'tstory:marker.line';
  group.add(shard, line);
  group.userData.shard = shard;
  group.visible = false;
  return group;
}

/**
 * the finale's arrow, pointing along +z (the story aims and flies it). (the leftovers, Dec 7) It read as a ball of fire:
 * the shaft was thinner than a pixel at the flight's zoom and the flame a round blob over the head. Now a thick pale
 * shaft, a dark iron head, broad grey fletching (two crossed vanes, so it shows from above and from the side), and a
 * thin tongue of flame wrapped round the shaft behind the head, streaming back.
 */
export function makeFireArrow() {
  const M = storyMats();
  const group = new THREE.Group();
  group.name = 'tstory:fire-arrow';
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 1.36, 6).rotateX(Math.PI / 2), M.pale);
  shaft.name = 'tstory:fire-arrow.shaft';
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.2, 4).rotateX(Math.PI / 2).translate(0, 0, 0.78), M.iron);
  head.name = 'tstory:fire-arrow.head';
  const vane = new THREE.BoxGeometry(0.012, 0.17, 0.3).translate(0, 0, -0.5);
  const fletch = new THREE.Mesh(vane, M.fletch);
  const fletch2 = new THREE.Mesh(vane.clone().rotateZ(Math.PI / 2), M.fletch);
  fletch.name = fletch2.name = 'tstory:fire-arrow.fletch';
  // the flame: a narrow tongue from just behind the head back along the shaft, and a lick that stands up off it
  const tongue = new THREE.SphereGeometry(0.075, 7, 5).scale(1, 1, 3.2).translate(0, 0.01, 0.42);
  const fire = new THREE.Mesh(tongue, M.fire);
  const lick = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4).scale(1, 2.0, 1.6).translate(0, 0.09, 0.5), M.fire);
  fire.name = lick.name = 'tstory:fire-arrow.flame';
  group.add(shaft, head, fletch, fletch2, fire, lick);
  group.visible = false;
  return group;
}

// ---- page furniture for the cutscenes ----------------------------------------------------------------------------

/**
 * The skip pill (bottom right, in the HUD's glass, "Skip Esc") and a soft dip to dark for a cut (over the canvas,
 * under the HUD). Both made the first time they are wanted. Returns { skip(on), dip(on, ms) -> Promise, dispose() }.
 */
export function makeOverlay() {
  let pill = null, dark = null;
  const ui = () => document.getElementById('ui');
  // a cutscene (the HUD's cinema class): the hearts, the quiver and a boss bar step aside with the rest
  if (typeof document !== 'undefined' && !document.getElementById('tw-story-style')) {
    const css = document.createElement('style');
    css.id = 'tw-story-style';
    css.textContent = '#ui.hud-cinema #tw-fight, #ui.hud-cinema #tw-boss { opacity: 0; pointer-events: none; transition: opacity .35s ease; }';
    document.head.appendChild(css);
  }
  function skip(on) {
    if (typeof document === 'undefined') return;
    if (!pill && on) {
      const root = ui();
      if (!root) return;
      pill = document.createElement('div');
      pill.className = 'hud-glass tw-story-skip';
      pill.setAttribute('aria-hidden', 'true');
      pill.style.cssText = [
        'position:absolute', 'right:18px', 'bottom:22px', 'height:32px', 'display:flex', 'align-items:center', 'gap:7px',
        'padding:0 14px 0 15px', 'font:400 13px/1 var(--hud-font)', 'color:var(--hud-text-2)',
        'pointer-events:none', 'opacity:0', 'transform:translateY(6px)', 'transition:opacity .45s ease, transform .55s ease', 'z-index:2',
      ].join(';');
      pill.innerHTML = '<span>Skip</span><span class="hud-kbd">Esc</span>';
      root.appendChild(pill);
      void pill.offsetWidth;
    }
    if (!pill) return;
    pill.style.opacity = on ? '0.92' : '0';
    pill.style.transform = on ? 'none' : 'translateY(6px)';
  }
  function dip(on, ms = 380) {
    if (typeof document === 'undefined') return Promise.resolve();
    if (!dark) {
      const stage = document.getElementById('stage');
      if (!stage) return Promise.resolve();
      dark = document.createElement('div');
      dark.className = 'tw-story-dip';
      dark.style.cssText = `position:absolute;inset:0;background:#05080a;opacity:0;pointer-events:none;transition:opacity ${ms}ms ease;`;
      stage.appendChild(dark);
      void dark.offsetWidth;
    }
    dark.style.transition = `opacity ${ms}ms ease`;
    dark.style.opacity = on ? '1' : '0';
    return new Promise((r) => setTimeout(r, ms));
  }
  return {
    skip,
    dip,
    get dark() {
      return dark ? parseFloat(dark.style.opacity) > 0.5 : false;
    },
    dispose() {
      pill?.remove();
      dark?.remove();
      pill = dark = null;
    },
  };
}

/**
 * A picture of the scene for the closing card: a fresh frame drawn, then the middle of the view (frac of it, both
 * ways) read off the canvas at one canvas pixel per art pixel, so it keeps the world's pixels (shown at 1 CSS px each,
 * half the game's size: a postcard). Returns a canvas, or null.
 */
export function snapshot(engine, frac = 0.72) {
  try {
    window.__isle?.render?.();
    const c = engine.canvas;
    const cssW = c.clientWidth || c.width;
    const k = c.width / cssW; // canvas px per CSS px
    const art = Math.max(1, (engine.look?.pixelSize || 2) * k); // canvas px per art pixel
    const sw = Math.round((c.width * frac) / art) * art, sh = Math.round((c.height * frac) / art) * art;
    const out = document.createElement('canvas');
    out.width = Math.round(sw / art);
    out.height = Math.round(sh / art);
    const g = out.getContext('2d');
    g.imageSmoothingEnabled = false;
    const sx = Math.round((c.width - sw) / 2 / art) * art, sy = Math.round((c.height - sh) / 2 / art) * art;
    g.drawImage(c, sx, sy, sw, sh, 0, 0, out.width, out.height);
    out.style.imageRendering = 'pixelated';
    return out;
  } catch (e) {
    console.warn('[story] snapshot failed', e);
    return null;
  }
}
