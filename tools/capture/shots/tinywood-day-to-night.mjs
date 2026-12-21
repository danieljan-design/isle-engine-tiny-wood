// Example capture shot: Lanternhall, day to night.
// 1:1, 1080 x 1080 at px 2 (art 540 x 540), 30 fps, 12 s, seeded, a fixed view of Lanternhall in free play (?story=0,
// where the HUD's hour control is live), the free camera.
//
//   node tools/capture.mjs tinywood-day-to-night            final -> exports/clips/day-to-night.mp4
//   node tools/capture.mjs tinywood-day-to-night --still    its poster -> exports/clips/day-to-night.png
//   node tools/capture.mjs tinywood-day-to-night --draft    a 6 Mbps test -> exports/clips/work/drafts/
//   add --logs and grep "EVTW01": the take's own clicks, hours and lantern times as JSON
//
// The clip: Lanternhall by day (15:30, the HUD's Day), clear, summer. The HUD rests (place card and counters, the bar
// tucked away). The leaf cursor comes in, the bar wakes under it, it opens "Weather and time" and clicks the hour's
// next arrow twice: Dusk (19:00), then Night (22:00). The HUD eases the clock itself (env.goHour: 1.9 s, then 1.8 s),
// the sky and the light turn, the windows warm up. The silver lanterns catch one after another, from the green
// outwards, from the dusk through the fall of night. The panel is closed, the cursor leaves, the lit hall is held.
//
// The game's own: the world, the HUD and its real clicks, the hour easing, the windows, each lantern's lighting
// (lanterns.set: the glass, the flare of sparks, the lamp and its pool), the folk.
// Staged here, for the clip:
// - The lanterns are held out by day and lit in a staggered order (0.2 s apart, nearest the great lantern first).
//   In the game they are 'auto': they glow faintly by day under the canopy and all come up together with the hour.
// - Each lantern's lamp eases up over 0.8 s (the engine lights a lamp at once), and the wood's lamp fill is rebuilt
//   on every step while they ease (the game rebuilds it four times a second), so nothing stair-steps.
// - No gore in frame: the blood pools and drag marks on the green are hidden, and the dead lie under their linen
//   shrouds (the hall's own cover(), the dressing the story gives the green after the dawn).
// - The sun pool on the green (the canopy's gap over the hamlet, sky.beamSpots[0]) narrows shut between 19:00 and
//   20:00. The game keeps it whole until 20:00 and then cuts it in one frame (engine/canopy.js lights the whole pool
//   while its strength is above zero): a step of about 27 levels on the honey caps, here an ease.
// - The view: the free camera placed by the shot (az 0, ppu 20, 27 m across), so the Ashmaw camp east of the hall is
//   out of frame.

/** the beats, in seconds (the take's own times are printed with --logs, "EVTW01") */
export const T = {
  open: 0.7, // the panel
  dusk: 1.6, // Day -> Dusk, eased by the HUD over 1.9 s
  lamps: 2.9, // the first lantern catches; one every 0.2 s after it (thirty: the last at 8.7, full at 9.5)
  night: 4.5, // Dusk -> Night, eased over 1.8 s
  close: 5.8, // the panel closes
  hide: 6.65, // the cursor is gone; the bar tucks itself away 4.2 s after its last move (about 10.8 s)
  end: 12.0,
};
const NEXT_TIME = { sel: 'hud:time+', dx: 3, dy: 4 };

export default {
  name: 'day-to-night',
  kind: 'video',
  size: 'square-1080',
  px: 2,
  fps: 30,
  seed: 21,
  hud: true,
  cursorStyle: 'tinywood',
  cursorScale: 1,
  outDir: 'exports/clips',
  sheet: 'exports/clips/day-to-night-sheet.png',
  draftDir: 'exports/clips/work/drafts',
  draftSheet: 'exports/clips/work/drafts/day-to-night-sheet.png',
  reviewDir: 'exports/clips/work/check',
  duration: T.end,
  poster: 11.5,
  keyEvery: 6, // key frames at 0 and 6 s (the second under the panel's close), none in the held night
  warmup: 3,
  lead: 0.3,
  url: { scene: 'tinywood', save: '0', story: '0' },
  start: {
    hour: 15.5, // the HUD's own Day slot
    season: 'summer',
    weather: 'clear',
    mode: 'camera',
    hudAway: true,
    camera: { x: 14.3, z: 18.4, ppu: 20, az: 0 },
    cursor: [0.8, 0.58],
    call: (api) => {
      const lan = api.mod.props?.lanterns;
      const H = window.__hall;
      for (const m of ['terrain', 'flora', 'buildings', 'props', 'dark', 'npcs', 'sky', 'characters'])
        if (!api.mod[m]) throw new Error(`tinywood module "${m}" did not load (the dev server dropped a file): render again`);
      // no gore in frame (staged): the flat blood on the green hidden, the dead under their linen
      let gore = 0;
      api.app.scene.traverse((o) => {
        if (o.isMesh && o.material === H.mats.gore) {
          o.visible = false;
          gore++;
        }
      });
      H.cover(true);
      // the lanterns out by day (staged): the timeline lights them one after another
      for (const l of lan.list) if (!l.beacon) lan.set(l, false);
      // the take's own events, for the sound track (printed at the end: --logs, "EVTW01")
      const S = api.state;
      S.t = -99;
      S.log = { gore, clicks: [], hours: [], lamps: [], env: [] };
      S.goal = api.env.hourGoal;
      S.tween = false;
      S.envAt = -99;
      document.addEventListener(
        'mousedown',
        (e) => {
          const b = e.target.closest?.('[data-open],[data-step],[data-act]');
          S.log.clicks.push([+S.t.toFixed(3), b ? (b.dataset.open ? 'open-' + b.dataset.open : b.dataset.act || 'step' + b.dataset.step) : 'elsewhere']);
        },
        true,
      );
    },
  },
  timeline: [
    // the clip's clock, the HUD's own easing of the hour as it starts and lands, and the light ten times a second
    {
      at: -5,
      dur: 40,
      call: (api, t) => {
        const S = api.state, env = api.env;
        S.t = t;
        if (Math.abs(env.hourGoal - S.goal) > 1e-3) {
          S.goal = env.hourGoal;
          S.log.hours.push([+t.toFixed(3), 'goal', S.goal, +env.hour.toFixed(2)]);
        }
        const tw = !!env.hourTween;
        if (tw !== S.tween) {
          S.tween = tw;
          S.log.hours.push([+t.toFixed(3), tw ? 'ease-starts' : 'ease-ends', +env.hour.toFixed(2)]);
        }
        // the sun pool on the green closes with the dusk (staged: see the header)
        const spot = api.mod.sky?.beamSpots?.[0];
        if (spot) {
          S.poolR ??= spot.r;
          const u = Math.min(1, Math.max(0, (env.hour - 19.0) / 0.97));
          spot.r = S.poolR + (0.05 - S.poolR) * u * u * (3 - 2 * u);
        }
        if (t >= 0 && t - S.envAt >= 0.1 - 1e-6) {
          S.envAt = t;
          S.log.env.push([+t.toFixed(3), +env.hour.toFixed(3), +(env.night ?? 0).toFixed(3), +api.app.U.uLamps.value.toFixed(3)]);
        }
      },
    },
    // one unseen draw before frame 0 (the page's last draw was the follow view)
    { at: -0.2, call: (api) => api.isle.render() },
    // the panel: the leaf is already on its way at frame 0, and the bar wakes under it
    { at: 0.0, move: 'hud:sky', dur: 0.58 },
    { at: T.open, click: 'hud:sky' },
    { at: T.open + 0.3, move: NEXT_TIME, dur: 0.5 },
    // the hour: two steps of the next arrow
    { at: T.dusk, click: NEXT_TIME }, // Day -> Dusk
    { at: T.night, click: NEXT_TIME }, // -> Night
    // the lanterns, one after another (staged: the order, the 0.2 s between them and each lamp's 0.8 s ease)
    {
      at: T.lamps,
      dur: T.end - T.lamps - 0.05,
      call: (api, t) => {
        const GAP = 0.2, EASE = 0.8, FULL = 3.0; // FULL: props-lights.js LAMP.intensity
        const S = api.state, lan = api.mod.props.lanterns, fill = api.mod.sky?.fill;
        if (!S.wave) {
          // every lantern whose light can reach the frame, nearest the great lantern first
          const rig = api.rig, c = api.cam, R = rig.right, U = rig.up;
          const hw = api.engine.low.w / 2 / c.ppu + 4, hh = api.engine.low.h / 2 / c.ppu + 4;
          const G = window.__hall.greatLantern, gx = G.x ?? 15, gz = G.z ?? 16;
          const inView = [];
          for (const l of lan.list) {
            if (l.beacon) continue;
            const dx = l.bead[0] - c.x, dy = l.bead[1] - c.y, dz = l.bead[2] - c.z;
            const sx = dx * R.x + dy * R.y + dz * R.z, sy = dx * U.x + dy * U.y + dz * U.z;
            if (Math.abs(sx) < hw && Math.abs(sy) < hh) inView.push({ l, d: Math.hypot(l.x - gx, l.z - gz), seen: Math.abs(sx) < hw - 4 && Math.abs(sy) < hh - 4 });
            else {
              // far out of frame: back to the game's own 'auto', quietly
              l.state = 'auto';
              lan.dirty = true;
            }
          }
          inView.sort((a, b) => a.d - b.d);
          S.wave = inView.map((w, i) => ({ ...w, at: t + i * GAP, lit: false, done: false }));
        }
        let easing = false;
        for (const w of S.wave) {
          if (w.done || t < w.at) continue;
          const lamp = w.l.lamp;
          if (!w.lit) {
            w.lit = true;
            if (lamp) lamp.intensity = 0.02;
            lan.set(w.l, 'auto'); // the game's own lighting: the glass, the flare of sparks
            S.log.lamps.push([+t.toFixed(3), w.l.id, +w.l.bead[0].toFixed(2), +w.l.bead[1].toFixed(2), +w.l.bead[2].toFixed(2), w.seen ? 1 : 0]);
          }
          const u = Math.min(1, (t - w.at) / EASE);
          if (lamp) {
            lamp.intensity = Math.max(0.02, FULL * u * u * (3 - 2 * u));
            lamp._fillChg = 0; // (the fill would drop a light that keeps changing: this one stops in under a second)
          }
          easing = true;
          if (u >= 1) w.done = true;
        }
        if (easing) fill?.rebuild?.();
      },
    },
    // close the panel, the leaf leaves, the lit hall is held
    { at: T.close - 0.62, move: 'hud:close', dur: 0.5 },
    { at: T.close, click: 'hud:close' },
    { at: T.close + 0.25, move: [0.97, 0.8], dur: 0.55 },
    { at: T.hide, cursor: 'hide' },
    { at: T.end - 0.1, call: (api) => console.info('EVTW01 ' + JSON.stringify(api.state.log)) },
  ],
};
