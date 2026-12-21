import { Vector3 } from 'three';
import { icon, kbd } from './hud-icons.js';
import { DotArt } from './hud-art.js';
import { makePlaces } from './hud-places.js';
import { hudConfig } from './hud-config.js';

// The on-screen interface: a place card (top left), the Easter egg pill (top right), a small bar of
// round buttons (bottom centre) that opens soft frosted panels, the E prompt, toasts, the help overlay
// and PNG save. It reads app.env, app.controls and app.world and never touches the 3D scene.
// ?shot=1 hides all of it (index.html).
//
// What it says and offers comes from the scene's HUD config (ui/hud-config.js: a scene's build() returns
// `hud`, laid over the island's own, ISLAND): the modes and their tiles, the world panels' wording and
// pickers, the place card's names and second line, the help rows, extra More items, and the Crypt's
// vigil flames and picture cards. Homestead brings none, so it gets ISLAND: the HUD it always had.
//
// Panels: 'modes' (who you play), 'sky' (time and weather), 'season', 'more' (picture, keys, hide, and
// the scene's own items), 'secrets' (the Easter egg list, from the pill). One is open at a time; Esc or
// the X closes it.
//
// Keys the HUD owns (the shared map is in docs/ARCHITECTURE.md):
//   T / Shift+T  next / previous time of day     , .  an hour back / forward     L  let the day run
//   F / Shift+F  next / previous weather         Y / Shift+Y  next / previous season
//   H help   M sound on / off   P save a PNG   U hide the interface   Esc close a panel, the help, or show the interface
// M only where the scene has sound (config sound); a scene's More items can bring a key of their own (the Crypt's O).
//
// Hooks for other modules:
//   app.muted (boolean) and world event 'mute' { muted }   the sound module reads these (the HUD owns M)
//   world event 'chime' { kind: 'egg', id, name }          when an Easter egg is found
//   world event 'ui' { id }                                 when a HUD control is pressed (for soft clicks)
//   world event 'card' { image | src, alt } or null         open or close a picture card (scenes with cards)
//   interactable.promptH (metres above pos, default 1.15) or .promptY (absolute) to place the E prompt
// (Nov 24, Tiny Wood; only for a scene whose config asks for them, docs/tinywood/hud.md):
//   config theme 'tinywood'                                 #ui gets hud-theme-tinywood, ui/hud-theme-tinywood.css loads
//   hud.talk({ who, name?, line | [lines], stay? }) or null the talk card (config talk); a Promise of how it ended
//   world event 'talk' { ... } or null                      the same (one with no line opens nothing: the npcs'
//                                                           "spoken to", the story answers it); emits 'talk:next',
//                                                           'talk:close'
//   hud.quest(text | null), world event 'quest'             the quest line under the place card (config quest)

// keys that should not wake the bar (walking around with the bar tucked away is the calm default)
const QUIET = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyE']);
const AWAY_MS = 4200; // the bar tucks away after this long without the mouse moving
const FIRST_MS = 6500; // ...but stays a little longer right after loading
const PROMPT_LIFT = 1.15; // metres above an interactable where the E prompt points
const GAP = 12; // between the bar and an open panel

const wrap24 = (h) => ((h % 24) + 24) % 24;
const periodOf = (h) => (h >= 4.5 && h < 9 ? 0 : h >= 9 && h < 17.5 ? 1 : h >= 17.5 && h < 20.5 ? 2 : 3);
const timeWord = (h) => (h < 4.5 ? 'Night' : h < 7 ? 'Dawn' : h < 11.5 ? 'Morning' : h < 14 ? 'Midday' : h < 17.5 ? 'Afternoon' : h < 20 ? 'Dusk' : h < 22 ? 'Evening' : 'Night');
const circ = (a, b) => {
  const d = Math.abs(wrap24(a) - wrap24(b));
  return Math.min(d, 24 - d);
};
const clockText = (h) => {
  const m = Math.floor(wrap24(h) * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/** text from the config: {Key} becomes a key cap (kbd), the rest is kept as written */
const chips = (s) => String(s ?? '').replace(/\{([^{}]+)\}/g, (_, k) => kbd(k));
/** a mode's moves ('{Space} Heads up · {Q} Rattle'): each move its own group, spaced apart */
const movesHtml = (s) => (s ? String(s).split(' · ').map((part) => `<span class="hud-move">${chips(part)}</span>`).join('') : '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cap1 = (s) => String(s || '').replace(/^\w/, (c) => c.toUpperCase());
const typing = (e) => {
  const t = e.target;
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
};
const store = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};

function loadCss(href) {
  if (document.querySelector('link[data-hud-css]')) return Promise.resolve();
  return new Promise((res) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    l.dataset.hudCss = '1';
    l.onload = () => res();
    l.onerror = () => {
      console.warn('[hud] stylesheet did not load');
      res();
    };
    document.head.appendChild(l);
    setTimeout(res, 2500);
  });
}

/** a scene's own look over the HUD (config theme): ui/hud-theme-<name>.css, loaded once */
function loadTheme(name) {
  if (!/^[a-z0-9-]+$/.test(name) || document.querySelector(`link[data-hud-theme="${name}"]`)) return Promise.resolve();
  return new Promise((res) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = new URL(`./hud-theme-${name}.css`, import.meta.url).href;
    l.dataset.hudTheme = name;
    l.onload = () => res();
    l.onerror = () => {
      console.warn(`[hud] the ${name} theme did not load`);
      res();
    };
    document.head.appendChild(l);
    setTimeout(res, 2500);
  });
}

// ---- markup ---------------------------------------------------------------------------------------
const closeBtn = (label = 'Close') => `<button type="button" class="hud-close" data-act="close" aria-label="${label}">${icon('close', 20, 1.4)}</button>`;
const head = (title) => `<div class="hud-panel-head"><h2 class="hud-panel-title">${title}</h2>${closeBtn()}</div>`;
const picker = (id, label) => `
  <div class="hud-picker" data-pick="${id}" role="group" aria-label="${label}">
    <button type="button" class="hud-arrow" data-step="-1" aria-label="Previous">${icon('prev', 20, 1.4)}</button>
    <div class="hud-picker-value" aria-live="polite"><span></span></div>
    <button type="button" class="hud-arrow" data-step="1" aria-label="Next">${icon('next', 20, 1.4)}</button>
  </div>`;
const toggle = (id, label) => `
  <div class="hud-toggle-row" data-switch-row="${id}">
    <span class="hud-toggle-label" id="hud-sw-${id}">${label}</span>
    <button type="button" class="hud-switch" role="switch" data-switch="${id}" aria-checked="false" aria-labelledby="hud-sw-${id}"><span class="hud-switch-knob"></span></button>
  </div>`;

function skyPanel(cfg) {
  const { sky, time, weather } = cfg;
  return `
    ${head(sky.title)}
    <div class="hud-cols">
      <section class="hud-col">
        <div class="hud-col-label"><span>${time.label}</span><span class="hud-clock" aria-label="Clock">00:00</span></div>
        <canvas class="hud-art" data-art="time" aria-hidden="true"></canvas>
        ${picker('time', time.picker)}
        ${toggle('run', time.run)}
      </section>
      <div class="hud-col-rule" aria-hidden="true"></div>
      <section class="hud-col">
        <div class="hud-col-label"><span>${weather.label}</span></div>
        <canvas class="hud-art" data-art="sky" aria-hidden="true"></canvas>
        ${picker('weather', weather.picker)}
        ${toggle('drift', weather.drift)}
      </section>
    </div>
    <div class="hud-panel-foot">${chips(sky.foot)}</div>`;
}
function seasonPanel(cfg) {
  const se = cfg.season;
  return `
    ${head(se.title)}
    <canvas class="hud-art" data-art="season" aria-hidden="true"></canvas>
    ${picker('season', se.picker)}
    <div class="hud-panel-foot">${chips(se.foot)}</div>`;
}
function modesPanel(cfg) {
  const M = cfg.modes;
  const tile = (m) => `
    <button type="button" class="hud-tile" data-mode="${m.id}" aria-pressed="false">
      <span class="hud-tile-ico">${icon(m.icon, 30, 1.4)}</span>
      <span class="hud-tile-name">${m.label}</span>
      <span class="hud-tile-line">${m.line}</span>
      ${kbd(m.key, 'hud-tile-key')}
    </button>`;
  // the mode line (a scene whose modes carry moves): the Space and Q of whoever you play, under the tiles
  const line = M.list.some((m) => m.moves) ? `
    <div class="hud-mode-line" aria-live="polite"></div>` : '';
  return `
    ${head(M.title)}
    <div class="hud-tiles">${M.list.map(tile).join('')}</div>${line}
    <div class="hud-panel-foot">${chips(M.foot)}</div>`;
}
function morePanel(cfg) {
  const row = (act, ic, label, key) => `<button type="button" class="hud-menu-row" data-act="${act}">${icon(ic, 20)}<span>${label}</span>${kbd(key)}</button>`;
  let html = row('save', 'picture', 'Save a picture', 'P') + row('help', 'keys', 'Keys and controls', 'H') + row('hide', 'hide', 'Hide the interface', 'U');
  // the scene's own items: a rule above each group (a choice, one of them on) and above each item on its own
  let prev = null;
  (cfg.more || []).forEach((m, i) => {
    const g = m.group ?? `item${i}`;
    if (g !== prev) html += '<div class="hud-menu-rule" role="separator"></div>';
    prev = g;
    const choice = !!m.group;
    const end = m.key ? kbd(m.key) : choice ? `<span class="hud-menu-check">${icon('check', 18)}</span>` : '';
    html += `<button type="button" class="hud-menu-row" data-more="${i}" data-more-id="${m.id}"${choice ? ' role="menuitemradio" aria-checked="false"' : ''}>${icon(m.icon, 20)}<span>${m.label}</span>${end}</button>`;
  });
  return html;
}
function secretsPanel() {
  return `
    ${head('Easter eggs')}
    <div class="hud-panel-sub"></div>
    <div class="hud-secret-list"></div>
    <div class="hud-clue">
      <div class="hud-clue-head"><span>A clue</span><button type="button" class="hud-clue-next" data-act="clue" aria-label="Another clue">${icon('next', 18)}</button></div>
      <p class="hud-clue-text"></p>
    </div>`;
}
/** a list of help rows ({ keys, text, modes? }) as the card's markup */
function helpRows(list, hasModes) {
  const row = (keys, text) => `<div class="hud-help-row"><div class="hud-help-keys">${keys}</div><div class="hud-help-text">${text}</div></div>`;
  return (list || []).map((r) => (r.modes && !hasModes ? '' : row(chips(r.keys), r.text))).join('');
}
function helpHtml(cfg, hasModes) {
  const rows = (list) => helpRows(list, hasModes);
  return `
    <div class="hud-help-card hud-glass">
      <div class="hud-panel-head"><h2 class="hud-panel-title">Keys</h2>${closeBtn()}</div>
      <div class="hud-help-cols">
        <section class="hud-help-col"><h3>Explore</h3>${rows(cfg.help?.explore)}</section>
        <section class="hud-help-col"><h3>World</h3>${rows(cfg.help?.world)}</section>
        <section class="hud-help-col"><h3>Interface</h3>${rows(cfg.help?.ui)}</section>
      </div>${heroesHtml(cfg.help?.heroes, rows)}
      <div class="hud-panel-foot hud-help-foot"><span>Press ${kbd('H')} or ${kbd('Esc')} to close</span><span class="hud-help-eggs"></span></div>
    </div>`;
}
/** (a scene whose help has heroes) a band under the columns: each hero's own keys, a column each */
function heroesHtml(heroes, rows) {
  if (!Array.isArray(heroes) || !heroes.length) return '';
  const col = (h) => `<section class="hud-help-hero"><h3>${h.icon ? icon(h.icon, 20) : ''}<span>${h.name || ''}</span></h3>${rows(h.rows)}</section>`;
  return `
      <div class="hud-help-heroes" style="--hud-heroes: ${heroes.length}">${heroes.map(col).join('')}</div>`;
}
/** the talk card (a scene whose config has talk): the speaker's round portrait, the name, one short line */
function talkHtml(cfg) {
  return `
    <div class="hud-talk-face" aria-hidden="true"><div class="hud-talk-pic"></div></div>
    <div class="hud-talk-body"><div class="hud-talk-name"></div><p class="hud-talk-line"></p></div>
    <div class="hud-talk-next">${kbd('E', 'hud-talk-key')}<span>${cfg.talk.hint || 'Continue'}</span></div>`;
}
/** a picture card (scenes with cards): a wordless picture in a frosted frame, over the world */
function cardHtml() {
  return `<div class="hud-card-frame hud-glass">${closeBtn()}<div class="hud-card-pic"></div></div>`;
}

export async function mountHud(app) {
  const root = document.getElementById('ui');
  if (!root) return null;
  await loadCss(new URL('./hud.css', import.meta.url).href);
  const { env, world, engine, rig } = app;
  // (Dec 7, Tiny Wood dark) a scene with one hero hides the modes button and its rows: modes.bar false (off elsewhere)
  const hasModes = () => typeof app.controls?.setMode === 'function' && cfg?.modes?.bar !== false;
  if (app.muted === undefined) app.muted = store.get('isle.muted') === '1';
  const places = await makePlaces(app).catch(() => ({ island: 'Isle', at: () => 'Isle' }));
  // the scene's HUD config over the island's (ui/hud-config.js)
  const cfg = hudConfig(app);
  // a scene's own look (Tiny Wood): a class on #ui and its stylesheet, before anything is built and measured
  if (cfg.theme) {
    root.classList.add(`hud-theme-${cfg.theme}`);
    await loadTheme(cfg.theme);
  }
  const MODES = cfg.modes.list;
  const TIMES = cfg.time.list;
  const WEATHERS = cfg.weather.list;
  const SEASONS = cfg.season.list;
  const DRIFT = cfg.weather.driftTo;
  const MORE = cfg.more || [];
  const moreKeys = new Map(MORE.filter((m) => m.code).map((m) => [m.code, m]));
  const quiet = new Set([...QUIET, ...(cfg.quiet || [])]);
  // a scene's own function never breaks the HUD: it is logged once and the HUD carries on with the fallback
  const failed = new Set();
  const safe = (tag, fn, fb) => {
    try {
      return fn();
    } catch (e) {
      if (!failed.has(tag)) {
        failed.add(tag);
        console.error(`[hud] the scene's ${tag} failed:`, e);
      }
      return fb;
    }
  };

  const el = (cls, html = '', tag = 'div') => {
    const e = document.createElement(tag);
    e.className = cls;
    e.innerHTML = html;
    root.appendChild(e);
    return e;
  };

  // ---- build ------------------------------------------------------------------------------------
  const place = el('hud-place', '<div class="hud-place-name"><span></span></div><div class="hud-place-line"><span></span></div>');
  const placeName = place.querySelector('.hud-place-name span');
  const placeLine = place.querySelector('.hud-place-line span');

  const eggs = el('hud-eggs hud-glass', `${icon(cfg.eggs.icon || 'egg', 20)}<span class="hud-eggs-n"></span><span class="hud-eggs-of"></span><span class="hud-eggs-chev">${icon('down', 16)}</span>`, 'button');
  eggs.type = 'button';
  eggs.dataset.open = 'secrets';
  eggs.hidden = true;
  // the vigil flames beside the egg pill (a scene whose config has vigils; hidden until it gives a count)
  const vigils = cfg.vigils !== undefined ? el('hud-vigils hud-glass', Array.from({ length: cfg.vigilsOf || 4 }, () => `<span class="hud-vigil">${icon(cfg.vigilsIcon || 'flame', 18)}</span>`).join('')) : null;
  if (vigils) {
    vigils.hidden = true;
    vigils.setAttribute('role', 'img');
  }

  const toastsEl = el('hud-toasts');
  // (a scene whose config sets promptIcons: the interactable's own icon beside its label, Tiny Wood's talk bubble)
  const prompt = el('hud-prompt hud-glass', `${kbd('E', 'hud-prompt-key')}${cfg.promptIcons ? '<span class="hud-prompt-ico"></span>' : ''}<span class="hud-prompt-label"></span>`);
  const promptText = prompt.querySelector('.hud-prompt-label');
  const promptKey = prompt.querySelector('.hud-prompt-key');
  const promptIco = prompt.querySelector('.hud-prompt-ico');
  // the talk card and the quest line (a scene whose config has them: Tiny Wood's story), hidden until used (made before the
  // panels, the help and the picture card, so those open over them)
  const talkEl = cfg.talk ? el('hud-talk hud-glass', talkHtml(cfg)) : null;
  if (talkEl) {
    talkEl.setAttribute('role', 'dialog');
    talkEl.setAttribute('aria-live', 'polite');
    talkEl.inert = true;
  }
  const questEl = cfg.quest ? el('hud-quest hud-glass', `${icon(cfg.quest.icon || 'leaf', 18)}<span class="hud-quest-text"></span>`) : null;
  if (questEl) {
    questEl.setAttribute('role', 'status');
    questEl.hidden = true;
  }

  const panels = {
    modes: el('hud-panel hud-glass hud-panel-modes', modesPanel(cfg)),
    sky: el('hud-panel hud-glass hud-panel-sky', skyPanel(cfg)),
    season: el('hud-panel hud-glass hud-panel-season', seasonPanel(cfg)),
    more: el('hud-panel hud-glass hud-panel-more', morePanel(cfg)),
    secrets: el('hud-panel hud-glass hud-panel-secrets', secretsPanel()),
  };
  for (const [id, p] of Object.entries(panels)) {
    p.dataset.panel = id;
    p.setAttribute('role', id === 'more' ? 'menu' : 'dialog');
    p.setAttribute('aria-label', { modes: cfg.modes.title, sky: cfg.sky.title, season: cfg.season.title, more: 'More', secrets: 'Easter eggs' }[id]);
    p.inert = true;
  }
  // four modes (the Crypt's three heroes and the free camera): a wider panel, the tiles' lines may wrap
  if (MODES.length !== 3) {
    panels.modes.classList.add('hud-modes-wide');
    panels.modes.style.setProperty('--hud-tiles', String(MODES.length));
  }

  const bar = el(
    'hud-bar hud-glass',
    `<button type="button" class="hud-btn" data-open="modes" aria-label="${cfg.modes.title}" aria-expanded="false"></button>` +
      `<button type="button" class="hud-btn" data-open="sky" aria-label="${cfg.sky.title}" aria-expanded="false"></button>` +
      `<button type="button" class="hud-btn" data-open="season" aria-label="${cfg.season.title}" aria-expanded="false"></button>` +
      `<button type="button" class="hud-btn" data-act="sound" aria-pressed="true" aria-label="Sound"></button>` +
      `<button type="button" class="hud-btn" data-open="more" aria-label="More" aria-expanded="false">${icon('more', 22)}</button>`,
  );
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Scene controls');
  const B = {
    modes: bar.querySelector('[data-open="modes"]'),
    sky: bar.querySelector('[data-open="sky"]'),
    season: bar.querySelector('[data-open="season"]'),
    sound: bar.querySelector('[data-act="sound"]'),
    more: bar.querySelector('[data-open="more"]'),
  };
  if (!cfg.sound) B.sound.hidden = true; // a scene with no sound yet (the Crypt): no button, no M
  const tip = el('hud-tip hud-glass');

  const help = el('hud-help', helpHtml(cfg, hasModes()));
  help.setAttribute('role', 'dialog');
  help.setAttribute('aria-modal', 'true');
  help.setAttribute('aria-label', 'Keys');
  help.inert = true;
  const helpEggs = help.querySelector('.hud-help-eggs');
  const flash = el('hud-flash');
  const peek = el('hud-peek hud-glass', `${icon('show', 20)}<span>Show the interface</span>${kbd('U')}`, 'button');
  peek.type = 'button';
  peek.setAttribute('aria-label', 'Show the interface');
  // picture cards (a scene whose config has cards): hidden until one is shown (card(), world event 'card')
  const card = cfg.cards ? el('hud-card', cardHtml()) : null;
  if (card) {
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', 'Picture');
    card.inert = true;
  }

  const sky = panels.sky;
  const Q = (p, s) => p.querySelector(s);
  const ui = {
    clock: Q(sky, '.hud-clock'),
    time: Q(sky, '[data-pick="time"] .hud-picker-value'),
    weather: Q(sky, '[data-pick="weather"] .hud-picker-value'),
    season: Q(panels.season, '[data-pick="season"] .hud-picker-value'),
    run: Q(sky, '[data-switch="run"]'),
    drift: Q(sky, '[data-switch="drift"]'),
    tiles: [...panels.modes.querySelectorAll('.hud-tile')],
    modeLine: Q(panels.modes, '.hud-mode-line'),
    moreRows: MORE.map((m, i) => ({ m, row: Q(panels.more, `[data-more="${i}"]`), on: null })),
    secretsSub: Q(panels.secrets, '.hud-panel-sub'),
    secretsList: Q(panels.secrets, '.hud-secret-list'),
    clue: Q(panels.secrets, '.hud-clue'),
    clueText: Q(panels.secrets, '.hud-clue-text'),
  };
  const arts = [...root.querySelectorAll('canvas.hud-art')].map((cv) => ({ art: cfg.art ? new DotArt(cv, cv.dataset.art, undefined, cfg.art) : new DotArt(cv, cv.dataset.art), panel: cv.closest('.hud-panel').dataset.panel }));

  // ---- state ------------------------------------------------------------------------------------
  const S = {
    away: false,
    hidden: false,
    help: false,
    over: false,
    open: null,
    lastActive: performance.now() + (FIRST_MS - AWAY_MS),
    drift: false,
    driftAt: 0,
    day: 1,
    lastHour: env.hour,
    clue: 0,
    card: false,
    talk: null, // the talk card while it is open: { o, lines, i, done, res, from }
    quest: null,
    cinema: false, // a story's cutscene: the bar, the pills and the prompt stay away (cinema(on); Tiny Wood)
  };
  const cur = { glass: -1, modes: null, mode: null, period: -1, minute: -1, running: null, drift: null, weather: null, season: -1, muted: null, eggF: -1, eggN: -1, skyIcon: '', place: '', line: '', vigils: undefined, locked: false };
  // (Dec 7, Tiny Wood final round) a scene whose story owns the sky for a while: config skyLock { on() (true while it
  // does), moon() (T and the sky button then: the scene's one small change, Tiny Wood's midnight and back; returns
  // { html, icon } for the note), icon (the sky button then), tip, help (the World rows then) }. While on, #ui gets
  // hud-sky-locked, the season button hides, the Sky and Season panels close, F, Y, L, comma and period do nothing.
  // No other scene sets skyLock, so nothing changes for them.
  const lock = cfg.skyLock && typeof cfg.skyLock.on === 'function' ? cfg.skyLock : null;
  const locked = () => !!(lock && safe('skyLock.on()', () => lock.on(), false));
  function moon() {
    const r = safe('skyLock.moon()', () => lock.moon?.(), null);
    if (r?.html) status(r.html, r.icon || lock.icon);
  }
  let uiMode = false; // a mode change the HUD itself asked for (no status toast for those)

  // ---- layout -----------------------------------------------------------------------------------
  const W = () => root.clientWidth;
  const H = () => root.clientHeight;
  const edgeBottom = () => parseFloat(getComputedStyle(root).getPropertyValue('--hud-bottom')) || 32;
  function layoutBar() {
    bar.style.left = `${Math.round((W() - bar.offsetWidth) / 2)}px`;
    peek.style.left = `${Math.round((W() - peek.offsetWidth) / 2)}px`;
  }
  function layoutPanel(id) {
    const p = panels[id];
    if (!p) return;
    const w = p.offsetWidth;
    if (id === 'secrets') {
      const r = eggs.getBoundingClientRect();
      p.style.left = `${Math.round(Math.min(W() - w - 16, r.right - w))}px`;
      p.style.top = `${Math.round(r.bottom + 10)}px`;
      return;
    }
    let x = (W() - w) / 2;
    if (id === 'more') {
      // a small menu: its right edge lines up with the bar's
      const r = bar.getBoundingClientRect();
      x = Math.min(r.right - w, W() - w - 16);
    }
    p.style.left = `${Math.round(Math.max(12, x))}px`;
    p.style.bottom = `${Math.round(edgeBottom() + bar.offsetHeight + GAP)}px`;
  }
  function layoutAll() {
    layoutBar();
    if (S.talk) layoutTalk();
    if (S.open) layoutPanel(S.open);
    layoutToasts();
  }

  // ---- waking and tucking away ------------------------------------------------------------------
  function wake() {
    S.lastActive = Math.max(S.lastActive, performance.now());
    if (S.cinema) return; // (a cutscene: the bar stays away until it ends)
    if (S.away) {
      S.away = false;
      bar.classList.remove('is-away');
    }
  }

  /**
   * A cutscene (Tiny Wood's story): the bar tucks away at once and stays away, the pills and the E prompt fade, panels,
   * the help and tooltips close; the place card and the talk card stay. cinema(false) gives the HUD back (the bar
   * wakes as after a load). Only a scene that calls it gets the class, so no other world's HUD changes.
   */
  function cinema(on) {
    on = !!on;
    if (on === S.cinema) return S.cinema;
    S.cinema = on;
    root.classList.toggle('hud-cinema', on);
    if (on) {
      if (S.open) closePanel(true);
      if (S.help) setHelp(false);
      hideTip();
      S.away = true;
      bar.classList.add('is-away');
    } else {
      S.lastActive = performance.now();
      wake();
    }
    return S.cinema;
  }

  // ---- panels -----------------------------------------------------------------------------------
  function openPanel(id) {
    if (S.open === id) return;
    if (cur.locked && (id === 'sky' || id === 'season')) return; // (skyLock) the story owns the sky
    if (S.open) closePanel(true);
    const p = panels[id];
    if (!p) return;
    if (S.hidden) setHidden(false);
    if (S.help) setHelp(false);
    S.open = id;
    hideTip();
    if (id === 'secrets') fillSecrets();
    p.inert = false;
    layoutPanel(id);
    p.classList.add('is-open');
    root.classList.add('hud-has-panel');
    const opener = id === 'secrets' ? eggs : B[id];
    opener?.setAttribute('aria-expanded', 'true');
    opener?.classList.add('is-open');
    wake();
    sync();
    drawArts(true);
  }
  function closePanel(quick = false) {
    const id = S.open;
    if (!id) return;
    const p = panels[id];
    S.open = null;
    p.classList.remove('is-open');
    p.inert = true;
    root.classList.remove('hud-has-panel');
    const opener = id === 'secrets' ? eggs : B[id];
    opener?.setAttribute('aria-expanded', 'false');
    opener?.classList.remove('is-open');
    if (!quick && p.contains(document.activeElement)) engine.canvas.focus?.({ preventScroll: true });
  }
  function togglePanel(id) {
    if (S.open === id) closePanel();
    else openPanel(id);
  }

  // ---- tooltips on the bar buttons --------------------------------------------------------------
  let tipTimer = 0;
  let tipFor = null;
  function tipText(b) {
    if (b === B.modes) return chips(cfg.modes.tip);
    if (b === B.sky) return chips(cur.locked && lock.tip ? lock.tip : cfg.sky.tip);
    if (b === B.season) return chips(cfg.season.tip);
    if (b === B.sound) return `${app.muted ? 'Sound off' : 'Sound on'} ${kbd('M')}`;
    if (b === B.more) return 'More';
    return '';
  }
  function showTip(b) {
    if (S.open || !b) return;
    tipFor = b;
    tip.innerHTML = tipText(b);
    const r = b.getBoundingClientRect();
    const w = tip.offsetWidth;
    tip.style.left = `${Math.round(Math.max(8, Math.min(W() - w - 8, r.left + r.width / 2 - w / 2)))}px`;
    tip.style.bottom = `${Math.round(H() - r.top + 10)}px`;
    tip.classList.add('is-on');
  }
  function hideTip() {
    clearTimeout(tipTimer);
    tipFor = null;
    tip.classList.remove('is-on');
  }

  // ---- time -------------------------------------------------------------------------------------
  // env.goHour eases the clock (a short, calm time-lapse, the short way round; a script or key that
  // sets the hour directly cancels it). Default length 1.2 s + 0.2 s per hour, at most 3.2 s.
  function goHour(h, dur) {
    if (circ(h, env.hour) < 1e-3) return;
    env.goHour(h, dur);
  }
  const hourGoal = () => env.hourGoal;
  function stepTime(dir) {
    const p = periodOf(hourGoal());
    goHour(TIMES[(p + dir + 4) % 4].hour);
  }
  function nudgeHour(dir) {
    goHour(hourGoal() + dir, 0.7);
  }
  function toggleRun() {
    env.running = !env.running;
  }

  // ---- weather and season -----------------------------------------------------------------------
  let wantWeather = env.weather;
  function setWeather(id, quiet = false) {
    wantWeather = id;
    env.setWeather(id);
    if (!quiet && id === 'rain' && env.weather === 'snow') toast(cfg.weather.winterRain, { icon: 'snow' });
  }
  function stepWeather(dir) {
    const now = env.weather === 'snow' && wantWeather === 'rain' ? 'rain' : env.weather;
    const i = Math.max(0, WEATHERS.findIndex((w) => w.id === now));
    setWeather(WEATHERS[(i + dir + WEATHERS.length) % WEATHERS.length].id);
    S.driftAt = performance.now() + driftWait();
  }
  function stepSeason(dir) {
    env.setSeason((((env.season + dir) % 4) + 4) % 4);
  }
  const driftWait = () => 120000 + Math.random() * 120000; // two to four minutes between changes
  function setDrift(v) {
    S.drift = !!v;
    S.driftAt = performance.now() + driftWait() * 0.5;
  }
  function driftStep() {
    const opts = DRIFT[env.weather] || DRIFT.clear;
    let sum = 0;
    for (const [, w] of opts) sum += w;
    let r = Math.random() * sum;
    for (const [id, w] of opts) {
      r -= w;
      if (r <= 0) {
        if (id !== env.weather) setWeather(id, true);
        break;
      }
    }
    S.driftAt = performance.now() + driftWait();
  }

  // ---- sound, PNG, help, hide -------------------------------------------------------------------
  function setMuted(v) {
    app.muted = !!v;
    store.set('isle.muted', app.muted ? '1' : '0');
    world.emit('mute', { muted: app.muted });
    sync();
  }
  function stamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  }
  function savePng() {
    const canvas = engine.canvas;
    const name = `noxe-isle-${app.sceneName || 'scene'}-${stamp()}.png`;
    // draw a fresh frame and read it in the same task (the WebGL buffer is not preserved)
    try {
      window.__isle?.render?.();
    } catch (e) {
      console.warn('[hud] redraw before saving failed', e);
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        toast('The picture could not be saved', { icon: 'picture' });
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast('Picture saved', { icon: 'picture', tag: esc(name) });
      api.lastSave = { name, size: blob.size };
    }, 'image/png');
    flash.classList.remove('is-on');
    void flash.offsetWidth;
    flash.classList.add('is-on');
  }
  function setHelp(open) {
    S.help = !!open;
    help.classList.toggle('is-open', S.help);
    help.inert = !S.help;
    if (S.help) {
      if (S.hidden) setHidden(false);
      if (S.open) closePanel(true);
      hideTip();
      wake();
      const [f, n] = eggCounts();
      helpEggs.textContent = n ? `Easter eggs found: ${f} of ${n}` : '';
    }
  }
  /** (skyLock) the help's World rows: the scene's own while the story owns the sky, else the usual ones */
  function fillWorldHelp() {
    const col = help.querySelector('.hud-help-col:nth-child(2)');
    if (col) col.innerHTML = `<h3>World</h3>${helpRows(cur.locked && lock?.help ? lock.help : cfg.help?.world, hasModes())}`;
  }
  let hiddenHint = null;
  function setHidden(v) {
    S.hidden = !!v;
    root.classList.toggle('hud-is-hidden', S.hidden);
    if (S.hidden) {
      if (S.help) setHelp(false);
      if (S.open) closePanel(true);
      if (S.card) hideCard();
      hideTip();
      hiddenHint = toast(`Interface hidden. Press ${kbd('U')} to bring it back`, { ms: 2800, icon: 'hide' });
    } else {
      if (hiddenHint) dropToast(hiddenHint);
      hiddenHint = null;
      peek.classList.remove('is-on');
      wake();
    }
  }

  // ---- picture cards (a scene whose config has cards: the Crypt's murals, relief and model) --------
  /**
   * Show a wordless picture over the world: { image (a canvas or img element) | src (an image URL), alt (for screen
   * readers), w, h (CSS px, optional) }. null closes it. Esc, a click beside it or its X close it too.
   */
  function showCard(o) {
    if (!card) return false;
    if (!o) return hideCard();
    let node = o.image || null;
    if (!node && o.src) {
      node = new Image();
      node.src = o.src;
    }
    if (!node) return false;
    node.classList?.add('hud-card-img');
    if (o.w) node.style.width = `${o.w}px`;
    if (o.h) node.style.height = `${o.h}px`;
    card.querySelector('.hud-card-pic').replaceChildren(node);
    card.setAttribute('aria-label', o.alt || 'Picture');
    // (Nov 24) an optional caption under the picture: { title, line } (Tiny Wood's closing card); made when first used
    let cap = card.querySelector('.hud-card-cap');
    if ((o.title || o.line) && !cap) {
      cap = document.createElement('div');
      cap.className = 'hud-card-cap';
      card.querySelector('.hud-card-frame').appendChild(cap);
    }
    if (cap) {
      cap.innerHTML = (o.title ? `<div class="hud-card-title">${chips(o.title)}</div>` : '') + (o.line ? `<div class="hud-card-line">${chips(o.line)}</div>` : '');
      cap.hidden = !(o.title || o.line);
    }
    if (S.open) closePanel(true);
    if (S.help) setHelp(false);
    if (S.hidden) setHidden(false);
    S.card = true;
    card.inert = false;
    card.classList.add('is-open');
    wake();
    return true;
  }
  function hideCard() {
    if (!card || !S.card) return false;
    S.card = false;
    card.classList.remove('is-open');
    card.inert = true;
    engine.canvas.focus?.({ preventScroll: true });
    return true;
  }
  card?.addEventListener('click', (e) => {
    if (e.target !== card && !e.target.closest('[data-act="close"]')) return;
    hideCard();
    ping('card:close');
  });

  // ---- the talk card (a scene whose config has talk: Tiny Wood's story) ------------------------------
  // talk({ who, name?, line, stay?, away? }) shows the speaker's portrait, name and line at the bottom centre (the
  // bar tucks away while it is up). line may be a list: E or a click steps through it. It returns a Promise of how
  // it ended: 'next' (E or a click on the last line), 'closed' (Esc, talk(null)), 'away' (the player walked off),
  // 'replaced' (another talk). After 'next' the card closes by itself unless another talk follows at once, so a
  // story can await a chain of lines.
  const TALK_WORD_MS = 34; // the soft entrance of the line, word by word
  let talkTimer = 0;
  let talkCloseTimer = 0;
  function talkName(o) {
    return o.name || cfg.talk?.names?.[o.who] || cap1(o.who || '');
  }
  function talkLine(text) {
    const lineEl = talkEl.querySelector('.hud-talk-line');
    const words = String(text ?? '').split(/\s+/).filter(Boolean);
    lineEl.innerHTML = words.map((w, i) => `<span class="hud-talk-w" style="animation-delay:${i * TALK_WORD_MS}ms">${esc(w)}</span>`).join(' ');
    talkEl.classList.remove('is-said');
    talkEl.classList.add('is-saying');
    clearTimeout(talkTimer);
    S.talk.done = false;
    talkTimer = setTimeout(() => talkSaid(), words.length * TALK_WORD_MS + 380);
  }
  function talkSaid() {
    if (!S.talk) return;
    clearTimeout(talkTimer);
    S.talk.done = true;
    talkEl.classList.remove('is-saying');
    talkEl.classList.add('is-said');
  }
  function layoutTalk() {
    if (!talkEl) return;
    talkEl.style.left = `${Math.round((W() - talkEl.offsetWidth) / 2)}px`;
  }
  function endTalk(why) {
    const t = S.talk;
    if (!t) return;
    S.talk = null;
    clearTimeout(talkTimer);
    clearTimeout(talkCloseTimer);
    talkEl.classList.remove('is-open', 'is-saying', 'is-said');
    talkEl.inert = true;
    root.classList.remove('hud-talking');
    wake();
    t.res(why);
    world.emit('talk:close', { who: t.o.who, why });
  }
  /** a talk object with something to say (a line, or a list with at least one) */
  const hasLine = (o) => (Array.isArray(o.line) ? o.line.some((x) => x != null && x !== '') : o.line != null && o.line !== '');
  function showTalk(o) {
    if (!talkEl) return Promise.resolve('none');
    if (!o) {
      endTalk('closed');
      return Promise.resolve('closed');
    }
    clearTimeout(talkCloseTimer);
    const lines = (Array.isArray(o.line) ? o.line : [o.line]).map((x) => String(x ?? ''));
    const prev = S.talk;
    if (prev) {
      S.talk = null;
      prev.res('replaced');
    }
    let res;
    const done = new Promise((r) => (res = r));
    const p = app.controls?.player?.pos;
    S.talk = { o, lines, i: 0, done: false, res, from: p ? { x: p.x, z: p.z } : null };
    // the face and the name (only redrawn for a new speaker, so a chain of lines doesn't flicker)
    if (!prev || prev.o.who !== o.who || talkName(prev.o) !== talkName(o)) {
      const pic = talkEl.querySelector('.hud-talk-pic');
      const face = o.who ? safe('talk.portrait()', () => cfg.talk.portrait?.(o.who), null) : null;
      if (face instanceof Node) pic.replaceChildren(face);
      else if (typeof face === 'string') pic.innerHTML = face;
      else pic.replaceChildren();
      talkEl.classList.toggle('no-face', !pic.firstChild);
      talkEl.dataset.who = o.who || '';
      talkEl.querySelector('.hud-talk-name').textContent = talkName(o);
      talkEl.setAttribute('aria-label', talkName(o));
      if (prev) {
        talkEl.classList.remove('is-new');
        void talkEl.offsetWidth;
        talkEl.classList.add('is-new');
      }
    }
    talkLine(lines[0]);
    if (S.open) closePanel(true);
    if (S.help) setHelp(false);
    if (S.hidden) setHidden(false);
    hideTip();
    talkEl.inert = false;
    root.classList.add('hud-talking');
    layoutTalk();
    if (!prev) {
      talkEl.classList.remove('is-new');
      void talkEl.offsetWidth;
    }
    talkEl.classList.add('is-open');
    world.emit('talk:open', { who: o.who });
    return done;
  }
  /** E, Enter or a click: the rest of the line at once, else the next line, else done */
  function talkNext() {
    const t = S.talk;
    if (!t) return;
    if (!t.done) return talkSaid();
    world.emit('talk:next', { who: t.o.who, i: t.i });
    if (t.i < t.lines.length - 1) {
      t.i++;
      talkLine(t.lines[t.i]);
      return;
    }
    // the last line: hand back 'next' and close, unless the story answers with another line at once (the card
    // stays up, ended, for that moment, so a chain of talks doesn't flicker)
    t.ended = true;
    t.res('next');
    talkCloseTimer = setTimeout(() => {
      if (S.talk === t) {
        S.talk = null;
        clearTimeout(talkTimer);
        talkEl.classList.remove('is-open', 'is-saying', 'is-said');
        talkEl.inert = true;
        root.classList.remove('hud-talking');
        wake();
        world.emit('talk:close', { who: t.o.who, why: 'next' });
      }
    }, 90);
  }
  talkEl?.addEventListener('click', (e) => {
    if (!S.talk || S.talk.ended) return;
    talkNext();
    ping('talk:next');
    backToWorld(e);
  });
  if (talkEl) {
    // E and Enter go to the talk card first (capture, before the scene's controls, so E doesn't talk again)
    window.addEventListener(
      'keydown',
      (e) => {
        if (!S.talk || S.talk.ended || e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
        if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'NumpadEnter') {
          e.stopPropagation();
          e.preventDefault();
          if (!e.repeat) {
            talkNext();
            ping('talk:next');
          }
        } else if (e.code === 'Escape') {
          e.stopPropagation();
          endTalk('closed');
        }
      },
      true,
    );
  }
  /** the player walked off: the card closes (stay: true keeps it, as for a call from far off) */
  function talkAway() {
    const t = S.talk;
    if (!t || t.ended || t.o.stay || !t.from) return;
    const far = t.o.away ?? cfg.talk?.away ?? 6;
    const p = app.controls?.player?.pos;
    if (far > 0 && p && Math.hypot(p.x - t.from.x, p.z - t.from.z) > far) endTalk('away');
  }

  // ---- the quest line (a scene whose config has quest: the current goal, under the place card) -------
  let questTimer = 0;
  /** the goal's words, a key in braces as a key cap ("Press {3} to fly as Bee", the HUD's own chips) */
  const questHtml = (t) => chips(esc(t));
  function setQuest(q) {
    if (!questEl) return false;
    const text = q && typeof q === 'object' ? q.text : q;
    const want = text ? String(text) : null;
    if (want === S.quest) return true;
    const had = S.quest;
    S.quest = want;
    clearTimeout(questTimer);
    const span = questEl.querySelector('.hud-quest-text');
    // (polish 1: a swap cut short by the timer above must never leave the text faded out under an empty pill, so
    // every branch that does not start a new swap clears it)
    if (!want) {
      questEl.classList.remove('is-on', 'is-new', 'is-swap');
      questTimer = setTimeout(() => (questEl.hidden = true), 420);
      return true;
    }
    if (had) {
      // the old goal fades out, the new one in, with a soft glow
      questEl.classList.add('is-swap');
      questTimer = setTimeout(() => {
        span.innerHTML = questHtml(want);
        questEl.classList.remove('is-swap', 'is-new');
        void questEl.offsetWidth;
        questEl.classList.add('is-new');
      }, 300);
      return true;
    }
    span.innerHTML = questHtml(want);
    questEl.hidden = false;
    void questEl.offsetWidth;
    questEl.classList.remove('is-new', 'is-swap');
    questEl.classList.add('is-on', 'is-new');
    return true;
  }

  // ---- toasts (top centre): events stack, quick status notes replace each other ------------------
  const toasts = [];
  let statusToast = null;
  function layoutToasts() {
    const w = W();
    let y = 0;
    for (const t of toasts) {
      t.style.left = `${Math.round((w - t.offsetWidth) / 2)}px`;
      t.style.top = `${y}px`;
      y += t.offsetHeight + 8;
    }
  }
  function dropToast(t) {
    const i = toasts.indexOf(t);
    if (i < 0) return;
    toasts.splice(i, 1);
    clearTimeout(t._timer);
    if (t === statusToast) statusToast = null;
    t.classList.remove('is-on');
    setTimeout(() => t.remove(), 450);
    layoutToasts();
  }
  function toastHtml(html, ic, tag) {
    return (ic ? icon(ic, 18) : '') + `<span class="hud-toast-text">${html}</span>` + (tag ? `<span class="hud-toast-tag">${tag}</span>` : '');
  }
  function toast(html, { ms = 3200, icon: ic, tag = '' } = {}) {
    const t = document.createElement('div');
    t.className = 'hud-toast hud-glass';
    t.setAttribute('role', 'status');
    t.innerHTML = toastHtml(html, ic, tag);
    toastsEl.appendChild(t);
    toasts.unshift(t);
    while (toasts.length > 3) dropToast(toasts[toasts.length - 1]);
    layoutToasts();
    void t.offsetWidth;
    t.classList.add('is-on');
    t._timer = setTimeout(() => dropToast(t), ms);
    return t;
  }
  /** a short note for a key press (time, weather, season, mode, sound); a newer one replaces it */
  function status(html, ic, tag = '') {
    if (S.hidden) return;
    if (statusToast && toasts.includes(statusToast)) {
      statusToast.innerHTML = toastHtml(html, ic, tag);
      clearTimeout(statusToast._timer);
      statusToast._timer = setTimeout(() => dropToast(statusToast), 1700);
      layoutToasts();
      return;
    }
    statusToast = toast(html, { ms: 1700, icon: ic, tag });
    statusToast.classList.add('is-status');
  }

  // ---- Easter eggs ------------------------------------------------------------------------------
  function eggCounts() {
    let f = 0;
    let n = 0;
    for (const e of world.eggs.values()) {
      n++;
      if (e.found) f++;
    }
    return [f, n];
  }
  function layoutEggs() {
    layoutVigils();
    if (eggs.hidden) return;
    const edge = parseFloat(getComputedStyle(root).getPropertyValue('--hud-edge')) || 18;
    eggs.style.left = `${Math.round(W() - edge - eggs.offsetWidth)}px`;
    if (S.open === 'secrets') layoutPanel('secrets');
  }
  /** the vigil flames sit just left of the egg pill (or in the corner while there is no pill) */
  function layoutVigils() {
    if (!vigils || vigils.hidden) return;
    const edge = parseFloat(getComputedStyle(root).getPropertyValue('--hud-edge')) || 18;
    const right = eggs.hidden ? W() - edge : W() - edge - eggs.offsetWidth - 8;
    vigils.style.left = `${Math.round(right - vigils.offsetWidth)}px`;
  }
  /** how many vigils burn (the scene's config: vigils() -> 0..vigilsOf, or null while it has none yet) */
  function syncVigils() {
    if (!vigils) return;
    const of = cfg.vigilsOf || 4;
    const v = typeof cfg.vigils === 'function' ? safe('vigils()', () => cfg.vigils(), null) : null;
    const n = v === null || v === undefined || !Number.isFinite(+v) ? null : Math.max(0, Math.min(of, Math.round(+v)));
    if (n === cur.vigils) return;
    cur.vigils = n;
    vigils.hidden = n === null;
    if (n === null) return;
    [...vigils.children].forEach((f, i) => f.classList.toggle('is-lit', i < n));
    vigils.setAttribute('aria-label', typeof cfg.vigilsLabel === 'function' ? safe('vigilsLabel()', () => cfg.vigilsLabel(n, of), `${n} of ${of}`) : `Vigils burning: ${n} of ${of}`);
    layoutVigils();
  }
  function syncEggs() {
    const [f, n] = eggCounts();
    if (f === cur.eggF && n === cur.eggN) return;
    cur.eggF = f;
    cur.eggN = n;
    eggs.hidden = n === 0;
    eggs.querySelector('.hud-eggs-n').textContent = f;
    eggs.querySelector('.hud-eggs-of').textContent = `of ${n}`;
    eggs.setAttribute('aria-label', `Easter eggs found: ${f} of ${n}`);
    layoutEggs();
    if (S.open === 'secrets') fillSecrets();
  }
  function fillSecrets() {
    const all = [...world.eggs.values()];
    const found = all.filter((e) => e.found);
    const left = all.filter((e) => !e.found);
    ui.secretsSub.textContent = !all.length ? '' : left.length ? `${found.length} of ${all.length} found ${cfg.eggs.where}` : `All ${all.length} found. Well done.`;
    ui.secretsList.innerHTML = found.length
      ? found.map((e) => `<div class="hud-secret">${icon('check', 18)}<span>${esc(cap1(e.name || e.id))}</span></div>`).join('')
      : '<div class="hud-secret is-empty"><span>None yet. Keep your eyes open.</span></div>';
    ui.clue.hidden = !left.length;
    if (left.length) ui.clueText.textContent = left[S.clue % left.length].hint || cfg.eggs.clue;
  }
  eggs.addEventListener('animationend', () => eggs.classList.remove('is-pop'));
  world.on((type, e) => {
    if (type === 'card') return showCard(e);
    // (a 'talk' event with no line is a character saying "someone spoke to me" (Tiny Wood's npcs): the scene's story
    // answers it with hud.talk, so no card opens for it here)
    if (type === 'talk' && talkEl) return e && !hasLine(e) ? undefined : showTalk(e);
    if (type === 'quest' && questEl) return setQuest(e);
    if (type !== 'egg' || !e) return;
    syncEggs();
    eggs.classList.remove('is-pop');
    void eggs.offsetWidth;
    eggs.classList.add('is-pop');
    const [f, n] = eggCounts();
    toast(`You found <b>${esc(cfg.eggs.toastName ? cfg.eggs.toastName(e) : e.name || e.id)}</b>`, { icon: cfg.eggs.toastIcon || 'egg', ms: 4200, tag: `${f} of ${n}` });
    world.emit('chime', { kind: 'egg', id: e.id, name: e.name });
  });

  // ---- the place card -----------------------------------------------------------------------------
  let placeTimer = 0;
  let placeWant = '';
  let placeSince = 0;
  function trackDay() {
    // a new day each time the clock passes midnight going forward (and back again going backward)
    const h = env.hour;
    const fwd = wrap24(h - S.lastHour);
    if (fwd > 0 && fwd < 12 && h < S.lastHour) S.day++;
    else if (fwd >= 12 && h > S.lastHour && S.day > 1) S.day--;
    S.lastHour = h;
  }
  // where the card speaks of: the hero you play, else the camera's target
  const placePos = () => app.controls?.player?.pos || rig.target;
  const placeFar = () => rig.ppu < (cfg.place.farPpu ?? 6.5);
  function placeNow() {
    if (placeFar()) return cfg.place.far ?? `${places.island} Isle`;
    const p = placePos();
    return cfg.place.at ? safe('place.at()', () => cfg.place.at(p.x, p.z), places.island) : places.at(p.x, p.z);
  }
  /** the card's second line: the island's season, day and time of day; the Crypt's hour above and depth */
  function placeLineNow() {
    const p = placePos();
    const h = wrap24(env.hour);
    const period = periodOf(h);
    const s = { x: p.x, z: p.z, far: placeFar(), hour: h, period, periodLabel: TIMES[period]?.label || '', timeWord: timeWord(h), season: env.season, seasonLabel: SEASONS[env.season]?.label || '', day: S.day };
    return safe('place.line()', () => String(cfg.place.line(s) ?? ''), '');
  }
  function setPlaceText(name, line) {
    if (name !== cur.place) {
      cur.place = name;
      place.classList.add('is-swap');
      clearTimeout(placeTimer);
      placeTimer = setTimeout(() => {
        placeName.textContent = name;
        place.classList.remove('is-swap');
      }, 260);
    }
    if (line !== cur.line) {
      cur.line = line;
      placeLine.textContent = line;
    }
  }
  function syncPlace(force = false) {
    const name = placeNow();
    const now = performance.now();
    if (name !== placeWant) {
      placeWant = name;
      placeSince = now;
    }
    const line = placeLineNow();
    if (force) {
      cur.place = name;
      placeName.textContent = name;
    }
    // (Dec 7) a scene may shorten the wait before a new name shows (config place.hold, ms; Tiny Wood's names follow her
    // across a border at once)
    setPlaceText(force || now - placeSince > (cfg.place.hold ?? 650) ? name : cur.place || name, line);
  }

  // ---- keep everything in step with the world ----------------------------------------------------
  function swapValue(elv, text, dir, ic = null) {
    const span = elv.firstElementChild;
    // (Dec 7, Tiny Wood dark) pickerIcons: each option shows its own small picture before its name (off elsewhere)
    const pic = cfg.pickerIcons && ic;
    const was = pic ? span.dataset.v || '' : span.textContent;
    if (was === text) return;
    const put = () => {
      if (pic) {
        span.dataset.v = text;
        span.innerHTML = `<i class="hud-picker-pic" aria-hidden="true">${icon(ic, 26, 1.3)}</i><b>${esc(text)}</b>`;
      } else span.textContent = text;
    };
    if (!was || !dir) {
      put();
      return;
    }
    elv.classList.remove('is-next', 'is-prev');
    void elv.offsetWidth;
    put();
    elv.classList.add(dir > 0 ? 'is-next' : 'is-prev');
  }
  const lastDir = { time: 0, weather: 0, season: 0 };
  function sync() {
    const modes = hasModes();
    if (modes !== cur.modes) {
      cur.modes = modes;
      B.modes.hidden = !modes;
      layoutBar();
    }
    if (modes) {
      const m = app.controls.mode;
      if (m !== cur.mode) {
        const first = cur.mode === null;
        cur.mode = m;
        // the tile for the mode, or for the slot a stand-in plays (the Crypt's mannequins, standsFor)
        const hit = MODES.find((x) => x.id === m) || MODES.find((x) => x.id === app.controls.player?.standsFor) || null;
        const M = hit || MODES[0];
        B.modes.innerHTML = icon(M.icon, 22);
        B.modes.setAttribute('aria-label', `${cfg.modes.title}: ${M.label}`);
        for (const t of ui.tiles) t.setAttribute('aria-pressed', String(t.dataset.mode === (hit ? hit.id : m)));
        // the mode line: whoever you play now, their Space and Q (a scene whose modes carry moves)
        if (ui.modeLine) ui.modeLine.innerHTML = movesHtml(M.moves);
        if (!first && !uiMode) status(`Playing as the <b>${M.who || M.label.toLowerCase()}</b>`, M.icon, movesHtml(M.moves));
        uiMode = false;
      }
    }
    const per = periodOf(hourGoal());
    if (per !== cur.period) {
      cur.period = per;
      swapValue(ui.time, TIMES[per].label, lastDir.time, TIMES[per].icon);
    }
    if (lock) {
      const lk = locked();
      if (lk !== cur.locked) {
        cur.locked = lk;
        root.classList.toggle('hud-sky-locked', lk);
        B.season.hidden = lk;
        if (lk && (S.open === 'sky' || S.open === 'season')) closePanel(true);
        B.sky.setAttribute('aria-label', lk ? lock.label || cfg.sky.title : cfg.sky.title);
        B.sky.setAttribute('aria-haspopup', lk ? 'false' : 'true');
        fillWorldHelp();
        if (tipFor === B.sky) tip.innerHTML = tipText(B.sky);
        layoutBar();
      }
    }
    const skyIcon = cur.locked && lock.icon ? lock.icon : TIMES[periodOf(wrap24(env.hour))].icon;
    if (skyIcon !== cur.skyIcon) {
      cur.skyIcon = skyIcon;
      B.sky.innerHTML = icon(skyIcon, 22);
    }
    const minute = Math.floor(wrap24(env.hour) * 60) % 1440;
    if (minute !== cur.minute) {
      cur.minute = minute;
      ui.clock.textContent = clockText(env.hour);
    }
    if (env.running !== cur.running) {
      cur.running = env.running;
      ui.run.setAttribute('aria-checked', String(!!env.running));
    }
    if (S.drift !== cur.drift) {
      cur.drift = S.drift;
      ui.drift.setAttribute('aria-checked', String(S.drift));
    }
    if (env.weather !== cur.weather) {
      cur.weather = env.weather;
      const w = WEATHERS.find((x) => x.id === env.weather);
      swapValue(ui.weather, w?.label || '', lastDir.weather, w?.icon);
    }
    if (env.season !== cur.season) {
      cur.season = env.season;
      const se = SEASONS[env.season] || SEASONS[0];
      swapValue(ui.season, se.label, lastDir.season, se.icon);
      B.season.innerHTML = icon(se.icon, 22);
    }
    if (!!app.muted !== cur.muted) {
      cur.muted = !!app.muted;
      B.sound.innerHTML = icon(cur.muted ? 'soundOff' : 'soundOn', 22);
      B.sound.setAttribute('aria-pressed', String(!cur.muted));
      B.sound.setAttribute('aria-label', cur.muted ? 'Sound off' : 'Sound on');
      if (tipFor === B.sound) tip.innerHTML = tipText(B.sound);
    }
    // how bright the world behind the glass is: snow and fog by day, or the open sky when zoomed out
    const h = wrap24(env.hour);
    const day = Math.min(1, Math.max(0, (h - 5.5) / 2)) * Math.min(1, Math.max(0, (20.5 - h) / 2));
    const far = Math.min(1, Math.max(0, (9 - rig.ppu) / 4));
    const k = cfg.glass === false ? 0 : Math.round(Math.min(1, day * Math.max(env.snowCover || 0, (env.weights?.fog || 0) * 0.9, far * 0.7)) * 10) / 10;
    if (k !== cur.glass) {
      cur.glass = k;
      root.style.setProperty('--hud-k', String(k));
    }
    if (S.open === 'more') syncMore();
    for (const k in lastDir) lastDir[k] = 0;
  }
  /** the scene's choice rows in More (the Crypt's All dark, As you left it, All lit): a check on the one that is on */
  function syncMore() {
    for (const r of ui.moreRows) {
      if (!r.row || !r.m.group || typeof r.m.on !== 'function') continue;
      const on = !!safe(`more ${r.m.id} on()`, () => r.m.on(), false);
      if (on === r.on) continue;
      r.on = on;
      r.row.setAttribute('aria-checked', String(on));
    }
  }
  function runMore(m) {
    safe(`more ${m.id} run()`, () => m.run?.(), null);
    ping(`more:${m.id}`);
    if (m.close) closePanel(true);
    syncMore();
  }

  // ---- panel pictures -----------------------------------------------------------------------------
  let artTick = 0;
  const artState = { hour: 12, weather: 'clear', season: 1 };
  function drawArts(now = false) {
    if (!S.open || (!now && ++artTick % 2)) return;
    artState.hour = env.hour;
    artState.weather = WEATHERS.find((x) => x.id === env.weather)?.art || env.weather;
    artState.season = env.season;
    const t = performance.now() / 1000;
    for (const a of arts) if (a.panel === S.open) a.art.draw(artState, t);
  }

  // ---- the E prompt -----------------------------------------------------------------------------
  const anchor = new Vector3();
  const P = { it: null, label: '', w: 0, h: 0, on: false, x: -1, y: -1 };
  function promptOff() {
    if (P.on) {
      prompt.classList.remove('is-on');
      P.on = false;
    }
    P.it = null;
  }
  function updatePrompt() {
    const ctl = app.controls;
    const player = ctl?.player;
    if (!player || S.hidden || S.help || S.card || S.talk || S.cinema) return promptOff();
    const it = ctl.nearest !== undefined ? ctl.nearest : world.nearestInteractable(player.pos, player.kind === 'cat' ? 1.05 : 1.45);
    if (!it || !it.pos) return promptOff();
    const label = it.label || 'Use';
    if (it !== P.it || label !== P.label) {
      P.it = it;
      P.label = label;
      promptText.textContent = label;
      if (promptIco) promptIco.innerHTML = it.icon ? icon(it.icon, 16) : '';
      P.w = prompt.offsetWidth;
      P.h = prompt.offsetHeight;
    }
    const base = it.promptY ?? Math.max(it.pos.y, world.heightAt(it.pos.x, it.pos.z));
    anchor.set(it.pos.x, base + (it.promptH ?? PROMPT_LIFT), it.pos.z);
    const p = engine.project(anchor, rig);
    if (!(p.z > -1 && p.z < 1)) return promptOff();
    const x = Math.round(Math.min(W() - P.w - 12, Math.max(12, p.x - P.w / 2)));
    const y = Math.round(Math.min(H() - P.h - 12, Math.max(12, p.y - P.h - 6)));
    if (x !== P.x || y !== P.y) {
      P.x = x;
      P.y = y;
      prompt.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    if (!P.on) {
      prompt.classList.add('is-on');
      P.on = true;
    }
  }
  function pressCap() {
    if (!P.on) return;
    promptKey.classList.add('is-down');
    setTimeout(() => promptKey.classList.remove('is-down'), 160);
  }

  // ---- input: the bar and the panels --------------------------------------------------------------
  const ping = (id) => world.emit('ui', { id });
  function backToWorld(e) {
    // mouse clicks hand the keyboard straight back to the world (Space must not re-press a button)
    if (e.detail > 0) engine.canvas.focus?.({ preventScroll: true });
  }
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('.hud-btn');
    if (!b) return;
    hideTip();
    if (b === B.sky && cur.locked) {
      moon(); // (skyLock) the sky button is the scene's one small change, no panel
      ping('tools:moon');
      sync();
    } else if (b.dataset.open) {
      togglePanel(b.dataset.open);
      ping(`panel:${b.dataset.open}`);
    } else if (b.dataset.act === 'sound') {
      setMuted(!app.muted);
      ping('tools:sound');
    }
    backToWorld(e);
  });
  bar.addEventListener('pointerover', (e) => {
    const b = e.target.closest('.hud-btn');
    if (!b || b === tipFor) return;
    clearTimeout(tipTimer);
    if (tip.classList.contains('is-on')) showTip(b);
    else tipTimer = setTimeout(() => showTip(b), 420);
  });
  bar.addEventListener('pointerleave', hideTip);
  for (const p of Object.values(panels)) {
    p.addEventListener('click', (e) => {
      const t = e.target;
      const close = t.closest('[data-act="close"]');
      if (close) {
        closePanel();
        ping('panel:close');
        return backToWorld(e);
      }
      const arrow = t.closest('.hud-arrow');
      if (arrow) {
        const dir = +arrow.dataset.step;
        const pick = arrow.closest('.hud-picker').dataset.pick;
        lastDir[pick] = dir;
        if (pick === 'time') stepTime(dir);
        else if (pick === 'weather') stepWeather(dir);
        else if (pick === 'season') stepSeason(dir);
        sync();
        drawArts(true);
        ping(`${pick}:${pick === 'time' ? TIMES[periodOf(hourGoal())].id : pick === 'weather' ? env.weather : env.season}`);
        return backToWorld(e);
      }
      const row = t.closest('[data-switch-row]');
      if (row) {
        const id = row.dataset.switchRow;
        if (id === 'run') toggleRun();
        else setDrift(!S.drift);
        sync();
        ping(id === 'run' ? 'time:run' : 'weather:drift');
        return backToWorld(e);
      }
      const tile = t.closest('.hud-tile');
      if (tile && hasModes()) {
        uiMode = true;
        app.controls.setMode(tile.dataset.mode);
        sync();
        uiMode = false; // (a mode the scene could not switch to leaves nothing behind)
        ping(`mode:${tile.dataset.mode}`);
        return backToWorld(e);
      }
      const more = t.closest('[data-more]');
      if (more) {
        const m = MORE[+more.dataset.more];
        if (m) runMore(m);
        return backToWorld(e);
      }
      const act = t.closest('[data-act]')?.dataset.act;
      if (act === 'save') {
        closePanel(true);
        // let the panel fade before the picture is taken (the picture is the canvas only, but calm is calm)
        setTimeout(savePng, 60);
        ping('tools:save');
      } else if (act === 'help') {
        setHelp(true);
        ping('tools:help');
      } else if (act === 'hide') {
        setHidden(true);
        ping('tools:hide');
      } else if (act === 'clue') {
        S.clue++;
        fillSecrets();
        ping('tools:clue');
      }
      if (act) backToWorld(e);
    });
  }
  eggs.addEventListener('click', (e) => {
    togglePanel('secrets');
    ping('panel:secrets');
    backToWorld(e);
  });
  for (const x of [bar, eggs, ...Object.values(panels)]) {
    x.addEventListener('pointerenter', () => (S.over = true));
    x.addEventListener('pointerleave', () => (S.over = false));
  }
  help.addEventListener('click', (e) => {
    if (e.target === help || e.target.closest('[data-act="close"]')) setHelp(false);
  });
  // a click out in the world closes an open panel (the world still gets the click)
  window.addEventListener(
    'pointerdown',
    (e) => {
      wake();
      if (!S.open) return;
      const t = e.target;
      if (t.closest?.('.hud-panel, .hud-bar, .hud-eggs')) return;
      closePanel(true);
    },
    { passive: true },
  );

  // ---- input: keys --------------------------------------------------------------------------------
  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
    if (!quiet.has(e.code)) wake();
    if (e.code === 'KeyE') return pressCap();
    if (e.repeat && e.code !== 'Comma' && e.code !== 'Period') return;
    const dir = e.shiftKey ? -1 : 1;
    const skyOpen = S.open === 'sky';
    // the scene's More items with a key (the Crypt's O, the whole crypt)
    const mk = moreKeys.get(e.code);
    if (mk) {
      const was = app.controls?.mode;
      runMore(mk);
      sync(); // a mode it changed gets its own note (the whole crypt: the free camera)
      if (app.controls?.mode === was && S.open !== 'more') status(`<b>${mk.label}</b>`, mk.icon);
      ping(`key:${e.code}`);
      return;
    }
    // (skyLock) the story owns the sky: T is the scene's one small change, F, Y, L, comma and period do nothing
    if (lock && locked()) {
      if (e.code === 'KeyT') {
        moon();
        ping(`key:${e.code}`);
        sync();
        return;
      }
      if (e.code === 'KeyF' || e.code === 'KeyY' || e.code === 'KeyL' || e.code === 'Comma' || e.code === 'Period') return;
    }
    switch (e.code) {
      case 'KeyT':
        lastDir.time = dir;
        stepTime(dir);
        if (!skyOpen) {
          const T = TIMES[periodOf(hourGoal())];
          status(cfg.time.say(T), T.icon, clockText(T.hour));
        }
        break;
      case 'Comma':
      case 'Period':
        nudgeHour(e.code === 'Comma' ? -1 : 1);
        if (!skyOpen) status(`<b>${clockText(hourGoal())}</b>`, TIMES[periodOf(hourGoal())].icon);
        break;
      case 'KeyL':
        toggleRun();
        if (!skyOpen) status(env.running ? cfg.time.running : cfg.time.paused, env.running ? 'play' : 'pause');
        break;
      case 'KeyF': {
        lastDir.weather = dir;
        stepWeather(dir);
        const Wt = WEATHERS.find((x) => x.id === env.weather);
        if (!skyOpen && Wt) status(`<b>${Wt.label}</b>`, Wt.icon);
        break;
      }
      case 'KeyY': {
        lastDir.season = dir;
        stepSeason(dir);
        const Se = SEASONS[env.season];
        if (S.open !== 'season' && Se) status(`<b>${Se.label}</b>`, Se.icon);
        break;
      }
      case 'KeyH':
        setHelp(!S.help);
        break;
      case 'KeyM':
        if (!cfg.sound) return; // no sound in this scene yet
        setMuted(!app.muted);
        status(app.muted ? 'Sound <b>off</b>' : 'Sound <b>on</b>', app.muted ? 'soundOff' : 'soundOn');
        break;
      case 'KeyP':
        savePng();
        break;
      case 'KeyU':
        setHidden(!S.hidden);
        break;
      case 'Escape':
        if (S.card) hideCard();
        else if (S.open) closePanel();
        else if (S.help) setHelp(false);
        else if (S.hidden) setHidden(false);
        break;
      default:
        return;
    }
    ping(`key:${e.code}`);
    sync();
    drawArts(true);
  }
  window.addEventListener('keydown', onKey);
  window.addEventListener(
    'pointermove',
    (e) => {
      wake();
      if (S.hidden) peek.classList.toggle('is-on', e.clientY > H() - 120);
    },
    { passive: true },
  );
  peek.addEventListener('click', (e) => {
    setHidden(false);
    backToWorld(e);
  });
  window.addEventListener('resize', () => {
    layoutAll();
    layoutEggs();
  });
  document.fonts?.ready?.then(() => {
    layoutAll();
    layoutEggs();
  });

  // ---- every frame ------------------------------------------------------------------------------
  let tick = 0;
  function frame() {
    if (document.body.classList.contains('shot')) return;
    trackDay();
    sync();
    updatePrompt();
    drawArts();
    if (++tick % (cfg.place.every ?? 12) === 0) syncPlace();
    if (tick % 30 === 0) {
      syncEggs();
      syncVigils();
    }
    if (S.talk) talkAway();
    if (S.drift && performance.now() > S.driftAt && !cur.locked) driftStep();
    if (!S.away && !S.help && !S.over && !S.open && performance.now() - S.lastActive > AWAY_MS) {
      S.away = true;
      bar.classList.add('is-away');
      hideTip();
    }
  }
  const prevFrame = app.onFrame;
  app.onFrame = prevFrame
    ? (dt) => {
        prevFrame(dt);
        frame(dt);
      }
    : frame;

  sync();
  syncEggs();
  syncVigils();
  syncPlace(true);
  layoutAll();

  const api = {
    el: { place, bar, eggs, prompt, help, toasts: toastsEl, panels, vigils, card },
    /** the HUD config in use (the scene's over the island's; ui/hud-config.js) */
    config: cfg,
    toast,
    savePng,
    setMuted,
    setHelp,
    setHidden,
    wake,
    /** open a panel by id ('modes' | 'sky' | 'season' | 'more' | 'secrets'), or close with null */
    open(id) {
      if (id) openPanel(id);
      else closePanel(true);
    },
    /** a cutscene: cinema(true) keeps the bar, the pills and the prompt away until cinema(false) (Tiny Wood's story) */
    cinema,
    /** tuck the bar away now (tests) */
    away() {
      S.lastActive = -Infinity;
    },
    goHour,
    /** a picture card (scenes with cards): card({ image | src, alt, title?, line? }) shows one, card(null) closes it */
    card: showCard,
    /** the talk card (scenes with talk): talk({ who, name?, line | [lines], stay? }) -> Promise of how it ended; null closes */
    talk: showTalk,
    /** the quest line (scenes with quest): quest(text) shows the goal, quest(null) hides it */
    quest: setQuest,
    /** read the scene's vigil count now (it is also read twice a second) */
    vigils() {
      syncVigils();
      return cur.vigils;
    },
    /** let the weather drift on its own (the Sky panel's second switch) */
    setDrift(v) {
      setDrift(v);
      sync();
    },
    get state() {
      return {
        away: S.away,
        hidden: S.hidden,
        ...(S.cinema ? { cinema: true } : {}),
        help: S.help,
        open: S.open,
        tween: !!env.hourTween,
        prompt: P.on ? P.label : null,
        muted: !!app.muted,
        place: cur.place,
        line: cur.line,
        day: S.day,
        drift: S.drift,
        ...(card ? { card: S.card } : {}),
        ...(talkEl ? { talk: S.talk && !S.talk.ended ? { who: S.talk.o.who, line: S.talk.i, of: S.talk.lines.length, said: S.talk.done } : null } : {}),
        ...(questEl ? { quest: S.quest } : {}),
      };
    },
    lastSave: null,
  };
  return api;
}
