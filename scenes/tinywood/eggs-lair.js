import { Glows, lin, smoothstep } from './eggs-kit.js';
import { lowMats } from './lowlands-kit.js';

// Two of the thirteen eggs (the dark rework, Dec 7; docs/tinywood/eggs.md), down in the lair, both with the bow:
//   nursery    the nursery: all seven egg sacs burnt. The lair's glow dies, a hiss, ash goes up
//   last       the last lantern: the one glow-worm lantern that never went out. Shot, it only swings; she bows her head

const ASH = '#8a8478';
const EMBER = '#e07a3a';
const GLOW = lin('#b8e890');
const PALE = lin('#e8f4d8');

// ---- 7. the nursery -----------------------------------------------------------------------------------------------
export function nursery(K) {
  const low = K.modules.lowlands;
  const lair = low?.places?.lair;
  if (!low?.sacs?.length) return null;
  const lights = (lair?.lights || []).filter((l) => l && l !== low.last?.light);
  const base = new Float32Array(lights.length);
  const bead = lowMats().bead;
  const bead0 = { day: bead.uniforms.uEmissiveDay.value, night: bead.uniforms.uEmissiveNight.value };
  const st = { t: -1, x: 0, y: 0, z: 0 };
  const AO = { vx: 0, vy: 0, vz: 0, life: 3, size: 1, color: ASH, glow: 0, shape: 3, gravity: -0.6, drag: 0.4 };
  const EO = { vx: 0, vy: 0, vz: 0, life: 1.6, size: 1, color: EMBER, glow: 1.4, shape: 2, gravity: -1, drag: 0.6 };
  K.on((type, d) => {
    if (type !== 'dark' || d.id !== 'nursery' || d.what !== 'sacs') return;
    start();
  });
  function start() {
    if (st.t >= 0) return;
    st.t = 0;
    for (let i = 0; i < lights.length; i++) base[i] = lights[i].intensity;
    const s = low.sacs[low.sacs.length - 1];
    st.x = s?.x ?? 0;
    st.y = s?.y ?? 0;
    st.z = s?.z ?? 0;
    K.moment('nursery', 'hiss', st);
    K.found('nursery');
  }
  function restoreLight() {
    for (let i = 0; i < lights.length; i++) if (base[i]) lights[i].intensity = base[i];
    bead.uniforms.uEmissiveDay.value = bead0.day;
    bead.uniforms.uEmissiveNight.value = bead0.night;
  }
  return {
    id: 'nursery',
    name: 'The nursery',
    hint: 'Seven egg sacs hang in the lair. Fire takes them, and a small flame burns at their door. Go round her, not past her, and burn every one before she wakes.',
    where: 'the lair, under Glowcap Hollow',
    how: 'burn all seven egg sacs with lit arrows (the small brazier at the nursery mouth, by the ledge behind the north rocks)',
    update(dt) {
      if (st.t < 0) return;
      st.t += dt;
      const T = st.t;
      // the lair's own glow dies over five seconds and stays low a minute, then the worms take heart again
      const k = 1 - 0.8 * smoothstep(0.5, 5, T) * (1 - smoothstep(60, 70, T));
      for (let i = 0; i < lights.length; i++) lights[i].intensity = base[i] * k;
      bead.uniforms.uEmissiveDay.value = bead0.day * k;
      bead.uniforms.uEmissiveNight.value = bead0.night * k;
      // ash and the last embers go up from the sacs
      if (T < 9) {
        const s = low.sacs[(Math.floor(T * 7) % low.sacs.length)];
        if (s && Math.random() < 0.7) {
          AO.vx = (Math.random() - 0.5) * 0.3;
          AO.vz = (Math.random() - 0.5) * 0.3;
          K.fx.spark(s.x + (Math.random() - 0.5) * 0.5, s.y, s.z + (Math.random() - 0.5) * 0.5, AO, true);
          if (Math.random() < 0.3) K.fx.spark(s.x, s.y, s.z, EO);
        }
      }
      if (T > 70) {
        restoreLight();
        st.t = -1;
      }
    },
    trigger() {
      start();
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 22);
      const s = low.sacs[3] || low.sacs[0];
      K.cam({ x: s.x, y: s.y, z: s.z, ppu: o.ppu ?? 40 });
    },
    reset() {
      if (st.t >= 0) restoreLight();
      st.t = -1;
    },
    at(s) {
      if (st.t >= 0) st.t = s;
    },
  };
}

// ---- 10. the last lantern -----------------------------------------------------------------------------------------
export function lastLantern(K) {
  const low = K.modules.lowlands;
  const L0 = low?.last;
  if (!L0) return null;
  const glows = new Glows(K.scene, 40, 'eggs:last:motes');
  const st = { t: -1, bowed: false };
  K.on((type, d) => {
    if (type !== 'dark' || d.id !== 'last' || d.what !== 'swing') return;
    start();
  });
  function start() {
    st.t = 0;
    st.bowed = false;
    K.moment('last', 'swing', L0);
    K.found('last');
  }
  return {
    id: 'last',
    name: 'The last lantern',
    hint: 'Deep in the cave one glow-worm lantern still burns. Nothing you do will put it out.',
    where: 'the back of the cave',
    how: 'an arrow at the last lantern',
    update(dt, t) {
      if (st.t < 0) return;
      st.t += dt;
      const T = st.t;
      // she lowers the bow and bows her head to it
      if (!st.bowed && T > 0.9) {
        st.bowed = true;
        const h = K.elf;
        if (h && K.playing && K.near(L0.x, L0.z) < 30) {
          h.lookAt?.(L0);
          h.play?.('bow', { dur: 2.6 });
          K.moment('last', 'bow', h.pos);
        }
      }
      glows.begin();
      const k = smoothstep(0, 0.6, T) * (1 - smoothstep(5, 7, T));
      for (let i = 0; i < 14; i++) {
        const ph = i * 1.7;
        const r = 0.2 + 0.5 * ((T * 0.3 + i * 0.13) % 1);
        const y = L0.y - 0.3 + ((T * 0.35 + i * 0.21) % 1.6);
        glows.add(L0.x + Math.cos(ph + T * 0.6) * r, y, L0.z + Math.sin(ph + T * 0.6) * r, 1, 1.4 * k, i % 3 ? GLOW : PALE, 2);
      }
      glows.end();
      if (T > 7.2) {
        st.t = -1;
        glows.begin();
        glows.end();
      }
    },
    trigger() {
      L0.swing?.(null);
      if (st.t < 0) start();
    },
    stage(o = {}) {
      K.env.setHour?.(o.hour ?? 22);
      K.cam({ x: L0.x, y: L0.y - 0.6, z: L0.z, ppu: o.ppu ?? 56 });
    },
    reset() {
      st.t = -1;
    },
  };
}
