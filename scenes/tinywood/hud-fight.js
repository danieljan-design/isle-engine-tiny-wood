// The fight's corner of the HUD (the dark rework, Dec 4 and Dec 7; docs/tinywood/fight.md, docs/tinywood/hud.md): the
// archer's hearts, her quiver, what she carries, and the boss bar. Small dark panels in #ui, in the Tiny Wood theme (the
// rules are at the end of ui/hud-theme-tinywood.css). It listens to the world's events and touches the page only when a
// number changes.
//
//   #tw-fight                     the pill
//   #tw-hearts  .tw-heart[data-fill="full" | "half" | "empty"]     five pixel hearts
//   #tw-quiver  #tw-quiver-n      the arrow and the count (class low at 5 or fewer, empty at none)
//   #tw-quiver.lit, #tw-fight.lit while the arrow on the string burns (read from hero.shot five times a second)
//   #tw-carry                     what she carries (world 'carry' { what: 'eye', on }); hidden when nothing
//   #tw-fight.hit                 for a moment after a hit
//   #tw-boss                      the boss bar (world 'boss' { id, what, hp, hpMax }): the name and what is left of it,
//                                 shown while a boss is awake, gone a few seconds after it dies (or when she dies)
//   #tw-boss-name  #tw-boss-fill  #tw-boss.dead

const HEART = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];
function heartSvg() {
  let rects = '';
  HEART.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '1') rects += `<rect x="${x}" y="${y}" width="1.04" height="1.04"/>`;
  });
  return `<svg viewBox="0 0 7 6" shape-rendering="crispEdges" aria-hidden="true"><g class="tw-heart-bg">${rects}</g><g class="tw-heart-fg">${rects}<rect class="tw-heart-shine" x="1" y="1" width="1" height="1"/></g></svg>`;
}
const ARROW = '<svg viewBox="0 0 11 11" shape-rendering="crispEdges" aria-hidden="true"><path d="M8 0h3v3h-1v-1h-1v1h-1v1h-1v1h-1v1h-1v1h-1v1h-1v1h-1v-1h1v-1h1v-1h1v-1h1v-1h1v-1h1v-1h1v-1h-1z"/><path class="tw-fletch" d="M0 8h1v1h1v1h1v1h-3z"/><path class="tw-flame" d="M9 0h1v-1h1v1h1v2h-1v1h-2z"/></svg>';
const EYE = '<svg viewBox="0 0 11 7" shape-rendering="crispEdges" aria-hidden="true"><path class="tw-eye-white" d="M3 1h5v1h2v1h1v1h-1v1h-2v1h-5v-1h-2v-1h-1v-1h1v-1h2z"/><path class="tw-eye-iris" d="M4 2h3v3h-3z"/><path class="tw-eye-pupil" d="M5 3h1v1h-1z"/></svg>';

/** the bosses' names on the bar (STORY-gloam) */
export const BOSS_NAMES = { mother: 'Old Mother Silk', skarn: 'Skarn Half-Jaw' };
const GONE = { death: 1, burst: 1 };

/**
 * The top right corner, Tiny Wood only. The theme CSS anchors the egg pill and the beacon marks to the right edge
 * (the shared HUD places them by a left offset read from the width, which goes wrong when it lays out at width 0 and
 * throws them over the place name). The beacons sit left of the egg pill, so the pill's width goes to --tw-eggs-w.
 * Also puts a real space between the count and "of 13" (a whitespace node between flex items draws nothing).
 */
function corner(ui, tries = 0) {
  const eggs = ui.querySelector(':scope > .hud-eggs');
  if (!eggs) {
    if (tries < 20) setTimeout(() => corner(ui, tries + 1), 250); // the shared HUD may build after the fight pill
    return;
  }
  if (eggs.dataset.twCorner) return;
  eggs.dataset.twCorner = '1';
  const n = eggs.querySelector('.hud-eggs-n');
  if (n && n.nextSibling?.nodeType !== 3) n.after(document.createTextNode(' '));
  const sync = () => ui.style.setProperty('--tw-eggs-w', eggs.hidden ? '0px' : `${Math.ceil(eggs.offsetWidth) + 8}px`);
  sync();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(sync).observe(eggs);
  // (final round, finding 6) the talk card's height in --tw-talk-h: while a card is up (#ui.hud-talking) the boss bar
  // stands on top of it instead of on its name (ui/hud-theme-tinywood.css)
  const talk = ui.querySelector(':scope > .hud-talk');
  if (talk) {
    const th = () => ui.style.setProperty('--tw-talk-h', `${Math.ceil(talk.offsetHeight)}px`);
    th();
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(th).observe(talk);
  }
  if (typeof MutationObserver !== 'undefined') new MutationObserver(sync).observe(eggs, { attributes: true, attributeFilter: ['hidden'] });
}

export function makeFightHud(ctx, hero) {
  if (typeof document === 'undefined' || !hero) return null;
  const ui = document.getElementById('ui');
  if (!ui) return null;
  document.getElementById('tw-fight')?.remove();
  document.getElementById('tw-boss')?.remove();
  const el = document.createElement('div');
  el.id = 'tw-fight';
  el.className = 'tw-fight hud-glass';
  el.setAttribute('role', 'status');
  const max = hero.maxHearts ?? 5;
  let hearts = '';
  for (let i = 0; i < max; i++) hearts += `<span class="tw-heart" data-fill="full">${heartSvg()}</span>`;
  el.innerHTML =
    `<span id="tw-hearts" class="tw-hearts">${hearts}</span><span class="tw-fight-sep"></span>` +
    `<span id="tw-quiver" class="tw-quiver">${ARROW}<b id="tw-quiver-n">0</b></span>` +
    `<span id="tw-carry" class="tw-carry" hidden>${EYE}</span>`;
  ui.appendChild(el);

  const boss = document.createElement('div');
  boss.id = 'tw-boss';
  boss.className = 'tw-boss';
  boss.hidden = true;
  boss.setAttribute('role', 'status');
  boss.innerHTML = '<b id="tw-boss-name" class="tw-boss-name"></b><span class="tw-boss-track"><i id="tw-boss-fill" class="tw-boss-fill"></i><i class="tw-boss-ticks"></i></span>';
  ui.appendChild(boss);
  corner(ui);
  const bName =boss.querySelector('#tw-boss-name'), bFill = boss.querySelector('#tw-boss-fill');

  const hs = [...el.querySelectorAll('.tw-heart')];
  const qEl = el.querySelector('#tw-quiver'), qN = el.querySelector('#tw-quiver-n'), hEl = el.querySelector('#tw-hearts');
  const cEl = el.querySelector('#tw-carry');
  let lastH = -1, lastQ = -1, hitT = 0, lit = false, bossId = null, bossK = -1, bossT = 0;

  function setHearts(v) {
    if (v === lastH) return;
    lastH = v;
    for (let i = 0; i < hs.length; i++) hs[i].dataset.fill = v >= i + 1 ? 'full' : v >= i + 0.5 ? 'half' : 'empty';
    hEl.setAttribute('aria-label', `Hearts: ${v} of ${hs.length}`);
    el.classList.toggle('low', v > 0 && v <= 1);
  }
  function setQuiver(n) {
    if (n === lastQ) return;
    lastQ = n;
    qN.textContent = String(n);
    qEl.setAttribute('aria-label', `Arrows: ${n}`);
    qEl.classList.toggle('low', n > 0 && n <= 5);
    qEl.classList.toggle('empty', n <= 0);
  }
  function setLit(on) {
    if (on === lit) return;
    lit = on;
    el.classList.toggle('lit', on);
    qEl.classList.toggle('lit', on);
  }
  function setCarry(what, on) {
    cEl.hidden = !on;
    cEl.dataset.what = on ? what : '';
    cEl.setAttribute('aria-label', on ? `Carrying: ${what === 'eye' ? "a hunter's eye" : what}` : '');
  }
  function hideBoss() {
    clearTimeout(bossT);
    bossT = 0;
    boss.hidden = true;
    boss.classList.remove('dead');
    bossId = null;
    bossK = -1;
  }
  function onBoss(d) {
    const name = BOSS_NAMES[d.id] || d.name || d.id;
    if (bossId !== d.id) {
      bossId = d.id;
      bName.textContent = name;
      boss.dataset.id = d.id;
      boss.classList.remove('dead');
      clearTimeout(bossT);
      bossT = 0;
    }
    boss.hidden = false;
    const k = d.hpMax > 0 ? Math.max(0, Math.min(1, (GONE[d.what] ? 0 : d.hp) / d.hpMax)) : 0;
    if (k !== bossK) {
      bossK = k;
      bFill.style.transform = `scaleX(${k.toFixed(3)})`;
      boss.setAttribute('aria-label', `${name}: ${Math.round(k * 100)} percent`);
    }
    if (GONE[d.what] && !bossT) {
      boss.classList.add('dead');
      bossT = setTimeout(hideBoss, 3500);
    }
  }
  function sync() {
    setHearts(hero.hearts ?? max);
    setQuiver(hero.quiver?.n ?? 0);
  }
  sync();
  // the burning arrow on the string: a cheap read five times a second (no per-frame work, nothing made)
  setInterval(() => {
    const s = hero.shot;
    setLit(!!(s && ((s.lit && hero.drawing) || s.poseLit))); // (poseLit: a still's aim pose with a lit arrow)
  }, 200);
  ctx.world.on((type, d) => {
    if (type === 'quiver') setQuiver(d.n);
    else if (type === 'hurt' && d.kind === hero.kind) {
      setHearts(d.hearts);
      el.classList.add('hit');
      clearTimeout(hitT);
      hitT = setTimeout(() => el.classList.remove('hit'), 320);
    } else if (type === 'heal') sync();
    else if (type === 'respawn') {
      sync();
      hideBoss();
    } else if (type === 'carry') setCarry(d.what, !!d.on);
    else if (type === 'boss' && d) onBoss(d);
  });
  return { el, boss, sync, setLit, setCarry, hideBoss };
}
