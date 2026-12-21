import { portrait } from './hud-portraits.js';

// Tiny Wood's HUD config (docs/tinywood/hud.md; the fields are ui/hud-config.js's, docs/ARCHITECTURE.md "Per-scene
// HUD config"). index.js loads it after every module has built and returns it as the scene's `hud`; ui/hud.js lays it
// over the island's, so whatever is left out reads as on the island. Plain data and small functions: nothing here
// imports the HUD.
//
//   tinywoodHud(ctx)   ctx: the scene's build context (ctx.layout, ctx.modules, ctx.rig, ctx.world, ctx.app)
//
// (the dark rework, Dec 7) theme 'tinywood' is the Gloam's look now (ui/hud-theme-tinywood.css): silver on near
// black, thin carved borders, leaf and moth marks. The archer is the only hero, so there is no modes button and no
// hero rows in the help (1 and Tab still swap to the free camera and back). The pickers show each option's own
// picture (pickerIcons). The place card names the places as the dark story does (STORY-gloam section 4), "The
// Gloam" from afar. The five marks by the egg pill are the five beacons.
//
// The story's parts (unchanged calls):
//   app.hud.talk({ who, name?, line | [lines], stay? })   the talk card: who's portrait, name and line
//   app.hud.talk(null)                                     closes it
//   app.hud.quest('Relight the five beacons')              the quest line under the place card; quest(null) hides it
//   app.hud.card({ image | src, alt, title?, line? })      the closing card
//   app.hud.vigils()                                       re-read the five beacon marks now (or world.emit('beacon'))
//   the beacon marks read story.beacons() (0 to 5) when the story has it, else story.seeds(), else the five beacon
//   braziers lit in the world; More's "Start the story again" calls story.reset()
// who: 'elder' (Mother Alder), 'lamplighter' (Wick), 'baker' (Bramble), 'kid' (Pip), 'toad', 'robin' (the crow),
// 'mouse' or 'elf' (Sorrel); the new names work too (alder, wick, bramble, pip, crow, sorrel).

const WHOLE = { x: 0, z: -1, ppu: 5 }; // the whole wood over the cloud sea

/** the talk card's names (a talk may also pass its own `name`) */
export const NAMES = {
  elder: 'Mother Alder',
  lamplighter: 'Wick',
  baker: 'Bramble',
  kid: 'Pip',
  toad: 'Old Toad',
  robin: 'The Crow',
  mouse: 'Sorrel', // (the archer speaks as the first slot's old word, `mouse`)
  elf: 'Sorrel',
  weaver: 'The Weaver',
  snail: 'The Snail',
  ant: 'The Ant Foreman',
};
/** other names a module might use for the same speaker */
const ALIAS = {
  alder: 'elder', wick: 'lamplighter', bramble: 'baker', pip: 'kid', crow: 'robin', sorrel: 'elf',
  oldToad: 'toad', 'old-toad': 'toad', foreman: 'ant', ants: 'ant', antForeman: 'ant', spider: 'weaver', child: 'kid', mouseKid: 'kid',
};
const whoOf = (who) => ALIAS[who] || who;

/** the plan's old place names as the dark story calls them (STORY-gloam section 4) */
export const PLACE_NAMES = {
  'Mushroom Hamlet': 'Lanternhall',
  'Old Stump': 'The watch',
  'The Puddle': 'The Black Mere',
  'Fairy Ring': 'The Moon Ring',
  'The Dew Web': 'The Shroud',
  'Fern Edge': 'The Shroud',
  'Pinecone Knoll': 'The fallen tower',
  Mossrock: 'The far watch',
  'The Hollow Log': 'The orc road',
  'Leafdown Dell': 'The old battlefield',
  'Glowcap Hollow': 'The lair',
  'Tiny Wood': 'The Gloam',
  // (final round) the open wood between the tower and the Moon Ring was still "Clover Meadow": it is the Gloam itself
  'Clover Meadow': 'The Gloam',
};
const CAMP = { x: 38, z: 12, r: 11 }; // the anthill, now the Ashmaw camp

export function tinywoodHud(ctx = {}) {
  const L = ctx.layout || null;
  const world = ctx.world || null;
  const app = ctx.app || null;
  const rig = ctx.rig || null;
  const story = () => ctx.modules?.story || null;
  const controls = () => app?.controls || ctx.controls || ctx.modules?.characters?.controls || null;
  const camp = L?.SITES?.anthill ? { x: L.SITES.anthill.x, z: L.SITES.anthill.z, r: (L.SITES.anthill.r ?? 3.6) + 7.5 } : CAMP;

  // a beacon lit (or the story moved on): the marks follow at once, not at the HUD's next half-second read
  world?.on?.((type) => {
    if (type === 'beacon' || type === 'seeds' || type === 'story' || type === 'clock') app?.hud?.vigils?.();
  });

  /** O: the free camera eases out to the whole wood (1 or Tab come back to her) */
  function wholeWood() {
    const c = controls();
    if (!c || !rig) return;
    c.setMode('camera');
    const W = L?.OVERVIEW || WHOLE;
    rig.goal.target.set(W.x, L?.height ? Math.max(0, L.height(W.x, W.z)) : 0, W.z);
    rig.goal.ppu = W.ppu;
  }
  // Start the story again: the first click asks (the row says so for a few seconds), the second starts over
  let armed = 0;
  const storyRow = () => app?.hud?.el?.panels?.more?.querySelector('[data-more-id="story"] span');
  function storyAgain() {
    const s = story();
    const row = storyRow();
    if (!armed) {
      armed = setTimeout(() => {
        armed = 0;
        if (row) row.textContent = 'Start the story again';
      }, 4000);
      if (row) row.textContent = 'Click again to start over';
      return;
    }
    clearTimeout(armed);
    armed = 0;
    if (row) row.textContent = 'Start the story again';
    app?.hud?.open?.(null);
    if (s?.reset) {
      s.reset();
      app?.hud?.vigils?.();
      app?.hud?.toast?.('The story starts <b>again</b>', { icon: 'storyAgain' });
    } else app?.hud?.toast?.('The story is still being written', { icon: 'storyAgain' });
  }
  const more = [];
  if (rig) more.push({ id: 'whole', label: 'See the whole wood', icon: 'pines', key: 'O', code: 'KeyO', close: true, run: wholeWood });
  more.push({ id: 'story', label: 'Start the story again', icon: 'storyAgain', run: storyAgain });

  const sound = !!ctx.modules?.sound;

  // (final round, Dec 7; CRITIC-final finding 1 and cozy 5) the story owns the sky from the opening to the dawn: its
  // own guard when it has one (story.ownsSky), else while it runs and is not done. In free play (?story=0) and after
  // the dawn the HUD's time, weather and season controls are as they always were.
  function skyOwned() {
    const s = story();
    if (!s) return false;
    if (typeof s.ownsSky === 'function') return !!s.ownsSky();
    return !!s.running && !(typeof s.done === 'function' && s.done());
  }
  /** T or the moon button while the story owns the sky: 22:00 to midnight and back (the story's own flip when it has one) */
  function moonFlip() {
    const s = story();
    if (typeof s?.flipHour === 'function') {
      s.flipHour(); // (the story shows its own note)
      return null;
    }
    const env = app?.env;
    if (!env) return null;
    const mid = Math.min(Math.abs(env.hour), Math.abs(24 - env.hour)) < 1;
    env.running = false;
    env.setHour(mid ? 22 : 0);
    return { html: mid ? '<b>Late evening</b>' : '<b>Midnight</b>', icon: 'gNight' };
  }

  /** the five beacons lit: the story's count when it keeps one, else the braziers burning in the world */
  function beacons() {
    const s = story();
    const n = typeof s?.beacons === 'function' ? s.beacons() : typeof s?.seeds === 'function' ? s.seeds() : null;
    if (Number.isFinite(n)) return n;
    const list = ctx.modules?.props?.lanterns?.list;
    if (!list) return 0;
    let k = 0;
    for (let i = 0; i < list.length; i++) if (list[i].beacon && list[i].clock && list[i].state === true) k++;
    return Math.min(5, k);
  }

  return {
    theme: 'tinywood',
    promptIcons: true,
    pickerIcons: true,
    art: { motif: 'gloam', ink: [214, 224, 236], disc: [226, 234, 244] },

    // one hero: no modes button, no hero rows (the controls still own 1, 4 and Tab)
    modes: {
      bar: false,
      tip: 'Explore as {1}{4}',
      foot: '{W}{A}{S}{D} to move, {Shift} to run, {E} to talk or use, {Q} the bow (hold to draw harder).',
      list: [
        { id: 'elf', label: 'Sorrel', icon: 'elf', key: '1', line: 'The last warden', moves: '{Space} Leap, glide off a drop · {Q} The bow, hold to draw' },
        { id: 'camera', label: 'Free camera', icon: 'camera', key: '4', line: 'Fly anywhere', who: 'free camera', moves: 'Drag to pan, click to use things' },
      ],
    },
    // the hours, each with its own picture
    time: {
      list: [
        { id: 'dawn', label: 'Dawn', icon: 'gDawn', hour: 6.5 },
        { id: 'day', label: 'Day', icon: 'gDay', hour: 15.5 },
        { id: 'dusk', label: 'Dusk', icon: 'gDusk', hour: 19.0 },
        { id: 'night', label: 'Night', icon: 'gNight', hour: 22.0 },
      ],
    },
    // env's six weathers
    weather: {
      list: [
        { id: 'clear', label: 'Clear', icon: 'gClear' },
        { id: 'cloudy', label: 'Overcast', icon: 'gCloud' },
        { id: 'rain', label: 'Rain', icon: 'gRain' },
        { id: 'storm', label: 'Storm', icon: 'gStorm' },
        { id: 'fog', label: 'Mist', icon: 'gFog' },
        { id: 'snow', label: 'Snow', icon: 'gSnow' },
      ],
    },
    season: {
      list: [
        { id: '0', label: 'Spring', icon: 'gSpring' },
        { id: '1', label: 'Summer', icon: 'gSummer' },
        { id: '2', label: 'Autumn', icon: 'gAutumn' },
        { id: '3', label: 'Winter', icon: 'gWinter' },
      ],
    },
    // the place card: the plan's places under the dark story's names (with the height you stand at, so the stump's
    // top is the watch); the Ashmaw camp round the old anthill
    place: {
      at: L?.placeAt
        ? (x, z) => {
            const p = controls()?.player?.pos;
            const y = p && Math.abs(p.x - x) < 1e-6 && Math.abs(p.z - z) < 1e-6 ? p.y : null;
            if (Math.hypot(x - camp.x, z - camp.z) < camp.r) return 'The Ashmaw camp';
            const n = L.placeAt(x, z, y);
            return PLACE_NAMES[n] || n;
          }
        : null,
      far: 'The Gloam',
      // (final round, finding 12) the name follows her over a border at once (the shared HUD waits 650 ms and reads
      // every 12 frames, which left the card a place behind on a run)
      hold: 120,
      every: 4,
    },
    // (final round, finding 1) while the story owns the night: no season, day or hour line, no season button, the sky
    // button a small moon (T: midnight and back), the Keys card without T, F, Y and L (ui/hud.js skyLock)
    skyLock: {
      on: skyOwned,
      moon: moonFlip,
      icon: 'gNight',
      label: 'Midnight and back',
      tip: 'Midnight and back {T}',
      help: [{ keys: '{T}', text: 'Midnight, and back to the night' }],
    },
    eggs: { where: 'in the Gloam', clue: 'Try the bow on everything. Some things only wake at midnight.', icon: 'moth', toastIcon: 'moth', toastName: (e) => (e.name || e.id).replace(/^The /, 'the ') },
    sound,
    glass: true,
    quiet: ['KeyQ'], // the bow doesn't wake the bar
    help: {
      explore: [
        { keys: '{W}{A}{S}{D}', text: 'Move or pan, arrows too' },
        { keys: '{Shift}', text: 'Run' },
        { keys: '{Space}', text: 'Leap, glide down off a drop' },
        { keys: '{Q}', text: 'The bow. Hold to draw harder' },
        { keys: '{E}', text: 'Talk, use things' },
        { keys: '{Tab}', text: 'Free camera, and back' },
        { keys: '{[}{]}', text: 'Turn the view' },
        { keys: '{+}{&minus;}', text: 'Zoom, or the mouse wheel' },
        ...(more.some((m) => m.id === 'whole') ? [{ keys: '{O}', text: 'See the whole wood' }] : []),
        { keys: '<em>drag</em><em>or</em><em>click</em>', text: 'Pan the camera, use things' },
      ],
      ...(sound
        ? {}
        : {
            ui: [
              { keys: '{H}', text: 'This help' },
              { keys: '{P}', text: 'Save a PNG' },
              { keys: '{U}', text: 'Hide the interface' },
              { keys: '{Esc}', text: 'Close' },
            ],
          }),
    },
    more,
    // the five beacon marks beside the egg pill
    vigils: beacons,
    vigilsOf: 5,
    vigilsIcon: 'beacon',
    vigilsLabel: (n, of) => `Beacons lit: ${n} of ${of}`,
    cards: true,
    talk: {
      names: { ...NAMES, ...Object.fromEntries(Object.entries(ALIAS).map(([a, w]) => [a, NAMES[w]])) },
      portrait: (who) => portrait(whoOf(who)),
      hint: 'Continue',
      away: 6,
    },
    quest: { icon: 'gSummer' },
  };
}

export default tinywoodHud;
