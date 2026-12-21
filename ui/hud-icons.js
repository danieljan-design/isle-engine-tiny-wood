// Line icons for the HUD: smooth round-capped strokes on a 24 x 24 grid, drawn for the Isle Engine.
// icon(name, size) returns inline SVG that takes its colour from CSS (currentColor).

const D = {
  // ---- who you play ---------------------------------------------------------------------------
  farmer:
    '<path d="M7.6 13.2c0-2.6.4-5 1.6-5.9.9-.7 1.8-.4 2.8-.4s1.9-.3 2.8.4c1.2.9 1.6 3.3 1.6 5.9"/><path d="M7.7 11.5c1.4.4 2.8.6 4.3.6s2.9-.2 4.3-.6"/>' +
    '<path d="M7.6 12.6c-3.1.4-5.1 1.2-5.1 2.1 0 1.4 4.3 2.6 9.5 2.6s9.5-1.2 9.5-2.6c0-.9-2-1.7-5.1-2.1"/>',
  cat:
    '<path d="M5.3 10.2 4.8 4.6l4.4 2.6a8.4 8.4 0 0 1 5.6 0l4.4-2.6-.5 5.6c.6 1 .9 2.1.9 3.3 0 3.8-3.5 6.7-7.6 6.7s-7.6-2.9-7.6-6.7c0-1.2.3-2.3.9-3.3Z"/>' +
    '<path d="M9.3 12.9v.8M14.7 12.9v.8"/><path d="M11.2 15.8h1.6l-.8.9Z"/>',
  camera:
    '<path d="M4 8.6V6.2C4 5 5 4 6.2 4h2.4M15.4 4h2.4C19 4 20 5 20 6.2v2.4M20 15.4v2.4c0 1.2-1 2.2-2.2 2.2h-2.4M8.6 20H6.2C5 20 4 19 4 17.8v-2.4"/>' +
    '<circle cx="12" cy="12" r="3.1"/>',
  // the Crypt's three (scenes/crypt/hud.js): the skeleton's round skull with its candle stub, the wizard's floppy
  // hat with his moth, the knight's open helm with the visor up and a short plume
  skeleton:
    '<path d="M8.2 18.5c-1.9-1-3.1-2.8-3.1-4.9 0-3.3 3.1-5.8 6.9-5.8s6.9 2.5 6.9 5.8c0 2.1-1.2 3.9-3.1 4.9v1.7c0 .7-.6 1.3-1.3 1.3H9.5c-.7 0-1.3-.6-1.3-1.3Z"/>' +
    '<path d="M9.4 12.6a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2ZM14.6 12.6a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2Z" fill="currentColor"/>' +
    '<path d="M10.9 19.1v2.4M13.1 19.1v2.4"/><path d="M10.6 7.8V5.9c0-.3.3-.6.6-.6h1.6c.3 0 .6.3.6.6v1.9"/>' +
    '<path d="M12 1.4c.8.9 1.2 1.6 1.2 2.2 0 .6-.5 1.1-1.2 1.1s-1.2-.5-1.2-1.1c0-.6.4-1.3 1.2-2.2Z"/>',
  wizard:
    '<path d="M3.2 18.4c0-1.1 3.9-2 8.8-2s8.8.9 8.8 2-3.9 1.8-8.8 1.8-8.8-.7-8.8-1.8Z"/>' +
    '<path d="M7.3 16.9c.9-4.4 2.4-8.6 4.9-11.6 1.3-1.6 3.4-1.8 4.8-.6.9.8 1.3 1.9 1.3 3.1"/><path d="M16.6 16.9c-.4-3.4-1-6.6-1.9-9.4"/>' +
    '<path d="M7.6 14.6c2.9.7 5.9.7 8.8 0"/>' +
    '<path d="M5.2 7 2.4 5.3c-.4-.2-.9.1-.9.5l.3 2c.1.4.5.7.9.6ZM5.2 7l2.8-1.7c.4-.2.9.1.9.5l-.3 2c-.1.4-.5.7-.9.6Z" fill="currentColor" stroke-width="1"/>' +
    '<path d="M4.6 4.6 3.9 3.4M5.8 4.6l.7-1.2" stroke-width="1.2"/>',
  knight:
    '<path d="M5.6 12.2C5.6 8.6 8.5 5.8 12 5.8s6.4 2.8 6.4 6.4"/>' +
    '<path d="M5 11.6h14c.5 0 .8.4.8.8v.7c0 .5-.4.8-.8.8H5c-.5 0-.8-.4-.8-.8v-.7c0-.5.4-.8.8-.8Z"/>' +
    '<path d="M5.9 14v3.4c0 1.6 1 3 2.5 3.6.5.2 1-.2 1-.7V14M18.1 14v3.4c0 1.6-1 3-2.5 3.6-.5.2-1-.2-1-.7V14"/>' +
    '<path d="M12 5.8c-.2-2 .9-3.6 3.4-4.2-.1 1.2.2 2.2.9 3"/>',

  // ---- sky --------------------------------------------------------------------------------------
  sun:
    '<circle cx="12" cy="12" r="3.9"/>' +
    '<path d="M12 2.9v2M12 19.1v2M2.9 12h2M19.1 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  moon: '<path d="M19.2 14.9A7.6 7.6 0 0 1 9.1 4.8a7.6 7.6 0 1 0 10.1 10.1Z"/><path d="M17.3 3.6v2.6M16 4.9h2.6"/>',
  dawn:
    '<path d="M3 18.2h18"/><path d="M7.6 18.2a4.4 4.4 0 0 1 8.8 0"/>' +
    '<path d="M12 10.1v1.6M6.4 12.6l1.1 1.1M17.6 12.6l-1.1 1.1"/><path d="M10.2 5.6 12 3.8l1.8 1.8"/>',
  dusk:
    '<path d="M3 18.2h18"/><path d="M7.6 18.2a4.4 4.4 0 0 1 8.8 0"/>' +
    '<path d="M12 10.1v1.6M6.4 12.6l1.1 1.1M17.6 12.6l-1.1 1.1"/><path d="M10.2 4 12 5.8 13.8 4"/>',
  cloud: '<path d="M7.3 18.4h9.5a4.1 4.1 0 0 0 .4-8.2 5.5 5.5 0 0 0-10.6 1.4 3.4 3.4 0 0 0 .7 6.8Z"/>',
  rain:
    '<path d="M7.3 15.2h9.5a3.8 3.8 0 0 0 .4-7.6 5.3 5.3 0 0 0-10.2 1.3 3.2 3.2 0 0 0 .3 6.3Z"/>' +
    '<path d="M8.6 18.2 7.8 20M12.4 18.2l-.8 1.8M16.2 18.2l-.8 1.8"/>',
  storm:
    '<path d="M7.3 15.2h9.5a3.8 3.8 0 0 0 .4-7.6 5.3 5.3 0 0 0-10.2 1.3 3.2 3.2 0 0 0 .3 6.3Z"/>' +
    '<path d="m12.6 16.4-1.9 2.6h2.6l-1.9 2.6"/>',
  fog: '<path d="M4 8.5h11M8 12h12M4 15.5h9.5M15.5 15.5H20M6 19h8"/>',
  snow:
    '<path d="M12 3.2v17.6M4.4 7.6l15.2 8.8M4.4 16.4l15.2-8.8"/>' +
    '<path d="M9.9 4.6 12 6.3l2.1-1.7M9.9 19.4l2.1-1.7 2.1 1.7M4.6 10.3l2.6-.4-.9-2.5M19.4 13.7l-2.6.4.9 2.5M6.3 16.6l.9-2.5-2.6-.4M17.7 7.4l-.9 2.5 2.6.4"/>',

  // ---- seasons ----------------------------------------------------------------------------------
  spring:
    '<path d="M12 20.4v-7.2"/><path d="M12 14c0-3.5-2.4-5.6-6.3-5.6 0 3.5 2.4 5.6 6.3 5.6Z"/>' +
    '<path d="M12 12.2c0-3.3 2.2-5.4 6.2-5.4 0 3.3-2.2 5.4-6.2 5.4Z"/><path d="M8 20.4h8"/>',
  summer:
    '<circle cx="12" cy="9.7" r="5.4"/><path d="M12 15.1v5.3M12 17.3l2.1-1.9M8.4 20.4h7.2"/>',
  autumn:
    '<path d="M18.9 5.1C12.6 4.5 6.9 7.3 6 13.2c-.4 2.3.3 4.1 1.5 5.3 1.2 1.2 3 1.9 5.3 1.5 5.9-.9 8.7-6.6 6.1-14.9Z"/>' +
    '<path d="M4.6 19.4 14.9 9.1M10.4 13.6l-.4-3M12.7 11.3l2.8.3"/>',
  winter:
    '<path d="M12 3.2v17.6M4.4 7.6l15.2 8.8M4.4 16.4l15.2-8.8"/>' +
    '<path d="M9.9 4.6 12 6.3l2.1-1.7M9.9 19.4l2.1-1.7 2.1 1.7M4.6 10.3l2.6-.4-.9-2.5M19.4 13.7l-2.6.4.9 2.5M6.3 16.6l.9-2.5-2.6-.4M17.7 7.4l-.9 2.5 2.6.4"/>',

  // ---- tools ------------------------------------------------------------------------------------
  soundOn:
    '<path d="M4.6 9.4h2.9l4.4-3.7v12.6l-4.4-3.7H4.6c-.6 0-1.1-.5-1.1-1.1V10.5c0-.6.5-1.1 1.1-1.1Z"/>' +
    '<path d="M15.4 9.3a3.9 3.9 0 0 1 0 5.4M17.9 6.9a7.3 7.3 0 0 1 0 10.2"/>',
  soundOff:
    '<path d="M4.6 9.4h2.9l4.4-3.7v12.6l-4.4-3.7H4.6c-.6 0-1.1-.5-1.1-1.1V10.5c0-.6.5-1.1 1.1-1.1Z"/>' +
    '<path d="m15.8 9.9 4.2 4.2M20 9.9l-4.2 4.2"/>',
  more: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="2.6"/>',
  picture: '<rect x="3.5" y="5" width="17" height="14" rx="2.6"/><path d="m3.9 16.8 4.5-4.5 3.4 3.4 2.6-2.6 5.6 5.6"/><circle cx="15.5" cy="9.3" r="1.4"/>',
  keys:
    '<rect x="2.9" y="6.4" width="18.2" height="11.2" rx="2.4"/>' +
    '<path d="M6.6 9.9h.01M9.5 9.9h.01M12.4 9.9h.01M15.3 9.9h.01M17.6 9.9h.01M6.6 12.4h.01M17.6 12.4h.01" stroke-width="2"/><path d="M9 14.3h6"/>',
  hide:
    '<path d="M3 12s3.3-5.8 9-5.8c1.4 0 2.6.3 3.7.8M21 12s-3.3 5.8-9 5.8c-1.4 0-2.6-.3-3.7-.8"/>' +
    '<path d="M9.9 14.1a3 3 0 0 1 4.2-4.2"/><path d="m4.6 19.4 14.8-14.8"/>',
  show: '<path d="M3 12s3.3-5.8 9-5.8 9 5.8 9 5.8-3.3 5.8-9 5.8S3 12 3 12Z"/><circle cx="12" cy="12" r="2.9"/>',
  egg:
    '<path d="M12 3.2c-3 0-5.8 5-5.8 9.3 0 3.9 2.6 7.1 5.8 7.1s5.8-3.2 5.8-7.1c0-4.3-2.8-9.3-5.8-9.3Z"/><path d="m6.4 11.6 1.9 1.5 1.9-1.5 1.8 1.5 1.9-1.5 1.9 1.5 1.8-1.5"/>',
  // the Crypt's More items: what the crypt shows (all lit, as you left it, all dark) and the whole crypt from afar
  allLit:
    '<path d="M9.8 20.6v-7.4c0-.6.4-1 1-1h2.4c.6 0 1 .4 1 1v7.4"/><path d="M7.4 20.6h9.2"/>' +
    '<path d="M12 4.6c1.2 1.3 1.8 2.4 1.8 3.3 0 1-.8 1.8-1.8 1.8s-1.8-.8-1.8-1.8c0-.9.6-2 1.8-3.3Z"/>' +
    '<path d="M5.8 8.2h1.6M16.6 8.2h1.6M7.4 3.9l1.1 1.1M16.6 3.9l-1.1 1.1"/>',
  asLeft:
    '<path d="M9.8 20.6v-7.4c0-.6.4-1 1-1h2.4c.6 0 1 .4 1 1v7.4"/><path d="M7.4 20.6h9.2"/>' +
    '<path d="M12 4.6c1.2 1.3 1.8 2.4 1.8 3.3 0 1-.8 1.8-1.8 1.8s-1.8-.8-1.8-1.8c0-.9.6-2 1.8-3.3Z"/>',
  allDark:
    '<path d="M9.8 20.6v-7.4c0-.6.4-1 1-1h2.4c.6 0 1 .4 1 1v7.4"/><path d="M7.4 20.6h9.2"/>' +
    '<path d="M12 10.2c-1.1-.8-1.1-1.9 0-2.7s1.1-1.9 0-2.7"/>',
  whole:
    '<path d="M12 10.4 19.4 14.4 12 18.4 4.6 14.4Z"/><path d="M4.6 14.4 12 21.2l7.4-6.8"/>' +
    '<path d="M12 10.4V3M6.6 13.3 9.2 3.4M17.4 13.3 14.8 3.4"/>',
  // a vigil flame (beside the Crypt's egg pill: filled while that vigil burns)
  flame: '<path d="M12 2.6c3.4 3.6 5.2 6.8 5.2 9.6 0 3.3-2.3 5.9-5.2 5.9s-5.2-2.6-5.2-5.9c0-2.8 1.8-6 5.2-9.6Z"/>',
  // (added Nov 14 for the Snow Monastery, scenes/monastery/hud.js; nothing else uses them) a small temple bell with its
  // clapper (the five-bell pill, filled once rung; More's Reset the bells), and the mountaineer's knitted hat
  bell:
    '<path d="M12 3.4c.9 0 1.6.7 1.6 1.6v.6c2.4.8 3.8 3 3.8 5.8v3.1c0 1 .6 1.9 1.6 2.4v1H5v-1c1-.5 1.6-1.4 1.6-2.4v-3.1c0-2.8 1.4-5 3.8-5.8V5c0-.9.7-1.6 1.6-1.6Z"/>' +
    '<path d="M10.1 19.6a1.9 1.9 0 0 0 3.8 0Z"/>',
  // (Nov 15, the Snow Monastery's Heavy blizzard) wind lines curling off with snow driving between them
  blizzard:
    '<path d="M3 8.4h10.6a2.6 2.6 0 1 0-2.6-2.6"/><path d="M3 12.4h14.4a2.6 2.6 0 1 1-2.6 2.6"/><path d="M3 16.4h6.2"/>' +
    '<path d="M6.2 20.2h.01M12 19.6h.01M18.6 8.8h.01M20.6 12.4h.01M15.8 20.6h.01" stroke-width="2.2"/>',
  mountaineer:
    '<path d="M6.2 13.4c0-4 2.6-7 5.8-7s5.8 3 5.8 7"/><circle cx="12" cy="4.4" r="1.8"/>' +
    '<path d="M5.4 13.4h13.2c.4 0 .7.3.7.7v1.5c0 .4-.3.7-.7.7H5.4c-.4 0-.7-.3-.7-.7v-1.5c0-.4.3-.7.7-.7Z"/>' +
    '<path d="M6.6 16.3v2.6c0 .6.5 1.1 1.1 1.1M17.4 16.3v2.6c0 .6-.5 1.1-1.1 1.1"/>',

  // ---- Tiny Wood (Nov 24, scenes/tinywood/hud.js; nothing else uses them) ----------------------------
  // the three friends: the mouse's face with its big round ears and whiskers, the frog's face with its eyes on top,
  // the round bumblebee with its wings up
  mouse:
    '<path d="M12 8.1c3 0 5.2 2.1 5.2 4.9 0 2.9-2.5 5.4-5.2 6.3-2.7-.9-5.2-3.4-5.2-6.3 0-2.8 2.2-4.9 5.2-4.9Z"/>' +
    '<path d="M7.6 10.25A3.5 3.5 0 1 1 9.5 8.3M16.4 10.25A3.5 3.5 0 1 0 14.5 8.3"/>' +
    '<path d="M10 12.6h.01M14 12.6h.01" stroke-width="2.2"/><path d="M12 17h.01" stroke-width="2.4"/>' +
    '<path d="M9.3 16.1 5.4 15.4M9.4 17.2l-3.7.9M14.7 16.1l3.9-.7M14.6 17.2l3.7.9" stroke-width="1"/>',
  // the wood-elf (Nov 30, the first hero): a pointed hood, a face in it, the long ears out through its sides
  elf:
    '<path d="M6.6 20.4c-.4-4.6.2-9.4 2.4-12.6 1.6-2.4 4-4.4 6.6-5.4-.6 1.6-.4 3 .6 4.2 2 2.6 2.8 6.6 2.2 13.8"/>' +
    '<path d="M9.4 13.4c0-2.2 1.2-3.6 2.8-3.6s2.8 1.4 2.8 3.6c0 2.6-1.4 4.6-2.8 4.6s-2.8-2-2.8-4.6Z"/>' +
    '<path d="M8.8 12.6 3.2 9.6l5.2 5.2M15.6 12.6l5.6-3-5.2 5.2"/><path d="M11 13.6h.01M13.4 13.6h.01" stroke-width="2"/>',
  frog:
    '<path d="M3.4 14c0-3.4 3.9-5.6 8.6-5.6s8.6 2.2 8.6 5.6c0 3.1-3.8 5.2-8.6 5.2S3.4 17.1 3.4 14Z"/>' +
    '<path d="M5.7 10.2A2.8 2.8 0 1 1 10.15 8.47M18.3 10.2A2.8 2.8 0 1 0 13.85 8.47"/>' +
    '<path d="M7.4 7.9h.01M16.6 7.9h.01" stroke-width="2.4"/>' +
    '<path d="M7.4 14.6c2.7 1.7 6.5 1.7 9.2 0"/><path d="M11 11.7h.01M13 11.7h.01" stroke-width="1.5"/>',
  bee:
    '<path d="M7.4 14.6c0-3 2.7-5.2 6.1-5.2s6.1 2.2 6.1 5.2-2.7 5.2-6.1 5.2-6.1-2.2-6.1-5.2Z"/><circle cx="5.2" cy="14" r="2.1"/>' +
    '<path d="M11.6 9.8c.9 1.4 1.3 3 1.3 4.8s-.4 3.4-1.3 4.8M15.4 9.8c.9 1.4 1.3 3 1.3 4.8s-.4 3.4-1.3 4.8"/>' +
    '<path d="M12.2 9.5C10.3 8.6 9.4 6.5 10.4 5.2c1-1.2 3-.6 3.7 1.9.3 1 .3 1.6.1 2.3M14.6 9.6c.6-2.5 2.6-3.9 4.1-3.2 1.4.7 1.1 2.7-.9 4"/>' +
    '<path d="M4.4 12.1c-.6-1.3-.6-2.6.1-3.7M6 12c0-1.2.4-2.2 1.2-2.9" stroke-width="1.1"/><path d="M19.6 14.6h1.5"/>',
  // the E prompt's (promptIcons): a round speech bubble with three dots (talk), an open paw-hand (use, pick up, sit)
  talk:
    '<path d="M5.2 5.6h13.6a2 2 0 0 1 2 2v7.2a2 2 0 0 1-2 2h-7.1l-4.3 3.4v-3.4H5.2a2 2 0 0 1-2-2V7.6a2 2 0 0 1 2-2Z"/>' +
    '<path d="M8.4 11.2h.01M12 11.2h.01M15.6 11.2h.01" stroke-width="2.3"/>',
  hand:
    '<path d="M8.2 12.6V6.9a1.35 1.35 0 0 1 2.7 0v4.6M10.9 11.2V5.5a1.35 1.35 0 0 1 2.7 0v5.7M13.6 11.2V6.6a1.35 1.35 0 0 1 2.7 0v5"/>' +
    '<path d="M16.3 11.6V9.5a1.35 1.35 0 0 1 2.7 0v4.4a6.3 6.3 0 0 1-6.3 6.3h-.8a5.9 5.9 0 0 1-4.8-2.5l-2.4-3.4a1.35 1.35 0 0 1 2.1-1.7l1.4 1.6"/>',
  // the six weathers: the sun with dots between its rays, a lumpy cloud, one giant raindrop, the storm's cloud with
  // a bolt and a drop, mist curling over the grass, a snowflake with round tips
  woodSun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6"/><path d="M5.9 5.9h.01M18.1 5.9h.01M5.9 18.1h.01M18.1 18.1h.01" stroke-width="2.3"/>',
  woodCloud:
    '<path d="M6.6 18.4h11a3.5 3.5 0 0 0 .5-6.96A4.6 4.6 0 0 0 9.6 10.1a3.3 3.3 0 0 0-4.4 2.7 2.9 2.9 0 0 0 1.4 5.6Z"/>' +
    '<path d="M13.6 6.9a3.6 3.6 0 0 1 6.6 2.1"/>',
  raindrop: '<path d="M12 3.2c3 3.7 5.5 7.1 5.5 10.4a5.5 5.5 0 0 1-11 0c0-3.3 2.5-6.7 5.5-10.4Z"/><path d="M9.4 14.4a2.8 2.8 0 0 0 2.2 2.6"/>',
  woodStorm:
    '<path d="M7.1 14.6h9.8a3.3 3.3 0 0 0 .4-6.6 4.4 4.4 0 0 0-8.3.7 3 3 0 0 0-1.9 5.9Z"/>' +
    '<path d="m12.6 15.6-1.9 2.6h2.6l-1.9 2.6"/><path d="M17.3 17.2c.9 1 1.4 1.8 1.4 2.5a1.4 1.4 0 0 1-2.8 0c0-.7.5-1.5 1.4-2.5Z"/><path d="m7.4 17.4-.8 1.8"/>',
  mist:
    '<path d="M3.5 7.8c1.6-1 3.2-1 4.8 0s3.2 1 4.8 0 3.2-1 4.8 0"/><path d="M6.4 12c1.6-1 3.2-1 4.8 0s3.2 1 4.8 0 2.4-.8 4-.4"/>' +
    '<path d="M3.5 16.2c1.6-1 3.2-1 4.8 0s3.2 1 4.8 0"/><path d="M17.4 20.8c0-1.7.4-3 1.3-4.1M19.2 20.8c.1-1 .4-1.8 1-2.4M15.8 20.8c-.1-1-.4-1.8-1-2.4"/>',
  flake:
    '<path d="M12 4.6v14.8M5.6 8.3l12.8 7.4M5.6 15.7l12.8-7.4"/>' +
    '<path d="M12 2.9h.01M12 21.1h.01M4.1 7.4h.01M19.9 16.6h.01M4.1 16.6h.01M19.9 7.4h.01" stroke-width="2.3"/><circle cx="12" cy="12" r="1.9"/>',
  // the hours: dawn and dusk with a grass tuft on the horizon, the night's moon with two fireflies
  woodDawn:
    '<path d="M3 18.2h18"/><path d="M7.6 18.2a4.4 4.4 0 0 1 8.8 0"/><path d="M12 10.1v1.6M6.4 12.6l1.1 1.1M17.6 12.6l-1.1 1.1"/>' +
    '<path d="M10.2 5.6 12 3.8l1.8 1.8"/><path d="M18.8 18.2c0-1.9.5-3.4 1.6-4.6M17.4 18.2c-.1-1.2-.5-2.2-1.2-2.9"/>',
  woodDusk:
    '<path d="M3 18.2h18"/><path d="M7.6 18.2a4.4 4.4 0 0 1 8.8 0"/><path d="M12 10.1v1.6M6.4 12.6l1.1 1.1M17.6 12.6l-1.1 1.1"/>' +
    '<path d="M10.2 4 12 5.8 13.8 4"/><path d="M5.2 18.2c0-1.9-.5-3.4-1.6-4.6M6.6 18.2c.1-1.2.5-2.2 1.2-2.9"/>',
  woodMoon: '<path d="M18.8 15.3A7.4 7.4 0 0 1 8.7 5.2a7.4 7.4 0 1 0 10.1 10.1Z"/><path d="M16.9 4.3h.01M20.3 8.6h.01" stroke-width="2.3"/>',
  // the year: a blossom, a mushroom house (summer, the hamlet), an acorn, a snowflake
  blossom:
    '<circle cx="12" cy="12" r="1.8"/>' +
    '<path d="M12 10.2c-1.7-1.1-2.3-3.1-1.4-4.6.6-.9 2.2-.9 2.8 0 .9 1.5.3 3.5-1.4 4.6Z"/>' +
    '<path d="M12 10.2c-1.7-1.1-2.3-3.1-1.4-4.6.6-.9 2.2-.9 2.8 0 .9 1.5.3 3.5-1.4 4.6Z" transform="rotate(72 12 12)"/>' +
    '<path d="M12 10.2c-1.7-1.1-2.3-3.1-1.4-4.6.6-.9 2.2-.9 2.8 0 .9 1.5.3 3.5-1.4 4.6Z" transform="rotate(144 12 12)"/>' +
    '<path d="M12 10.2c-1.7-1.1-2.3-3.1-1.4-4.6.6-.9 2.2-.9 2.8 0 .9 1.5.3 3.5-1.4 4.6Z" transform="rotate(216 12 12)"/>' +
    '<path d="M12 10.2c-1.7-1.1-2.3-3.1-1.4-4.6.6-.9 2.2-.9 2.8 0 .9 1.5.3 3.5-1.4 4.6Z" transform="rotate(288 12 12)"/>',
  mushroom:
    '<path d="M3.6 11.8c0-4.4 3.8-7.6 8.4-7.6s8.4 3.2 8.4 7.6c0 .6-.4 1-1 1H4.6c-.6 0-1-.4-1-1Z"/>' +
    '<path d="M8.9 12.8c-.4 2.4-.6 4.6-.4 6.6.1.6.5 1 1.1 1h4.8c.6 0 1-.4 1.1-1 .2-2 0-4.2-.4-6.6"/><path d="M11 20.4v-1.9a1 1 0 0 1 2 0v1.9"/>' +
    '<path d="M8.6 8.4h.01M13.6 7.2h.01M16.6 10.2h.01M11.4 10.6h.01" stroke-width="2.2"/>',
  acorn:
    '<path d="M5.4 10.6c0-3 2.9-5.2 6.6-5.2s6.6 2.2 6.6 5.2c0 .5-.4.8-.8.8H6.2c-.4 0-.8-.3-.8-.8Z"/><path d="M12 5.4c0-1.3.5-2.2 1.6-2.8"/>' +
    '<path d="M6.5 11.4c.2 4.6 2.6 8.2 5.5 9.3 2.9-1.1 5.3-4.7 5.5-9.3"/><path d="M8.8 8.4h.01M12 7.6h.01M15.2 8.4h.01" stroke-width="1.9"/>',
  // the seed marks (a dandelion seed: its fluff, the stalk and the seed, filled once you have that clock), the
  // speckled robin's egg (the Easter egg pill), a leaf (the goal), a sprig (the panels' flourish), the story again (a
  // loop round the egg) and the whole wood (the clod with a mushroom and a dandelion, roots below)
  seed:
    '<path d="M5.4 9.4a6.6 6.6 0 0 1 13.2 0" stroke-width="1.1"/><path d="M12 11 5.8 7.1M12 11 8.2 4M12 11V2.8M12 11l3.8-7M12 11l6.2-3.9" stroke-width="1"/>' +
    '<path d="M12 11v4.6"/><path class="hud-fill" d="M12 15.4c1 .9 1.5 2.1 1.5 3.2 0 1.1-.7 1.9-1.5 1.9s-1.5-.8-1.5-1.9c0-1.1.5-2.3 1.5-3.2Z"/>',
  robinEgg:
    '<path d="M12 3.2c-3.1 0-5.8 5-5.8 9.3 0 3.9 2.6 7.1 5.8 7.1s5.8-3.2 5.8-7.1c0-4.3-2.7-9.3-5.8-9.3Z"/>' +
    '<path d="M10.1 9.4h.01M13.7 8.3h.01M14.7 12.4h.01M9.4 14.3h.01M12.4 15.9h.01" stroke-width="1.9"/>',
  leaf:
    '<path d="M19.4 4.6C11.6 4 5.4 7.8 4.8 14.2c-.2 2.2.4 3.8 1.6 5 4.8-.2 10.6-3.2 13-14.6Z"/>' +
    '<path d="M4.6 19.6c3.4-3.6 6.6-7 10.4-10.4M9.4 14.6l-.5-3.1M12.3 11.8l3.1.3"/>',
  sprig:
    '<path d="M4.4 19.6c3.8-2 7.4-6 11-11.8"/><path d="M8.2 15.6c-2.4-.6-3.4-2.8-3-5.2 2.4.6 3.4 2.8 3 5.2Z"/>' +
    '<path d="M11.6 12c1.4-2 3.6-2.6 5.6-1.6-1.4 2-3.6 2.6-5.6 1.6Z"/><path d="M15.4 7.8c.4-2.4 2-3.8 4.2-3.8-.4 2.4-2 3.8-4.2 3.8Z"/>',
  storyAgain:
    '<path d="M19.4 12a7.4 7.4 0 1 1-2.2-5.3"/><path d="M17.6 2.9v3.9h-3.9"/>' +
    '<path d="M12 7.9c-1.7 0-3 2.5-3 4.6 0 1.9 1.3 3.3 3 3.3s3-1.4 3-3.3c0-2.1-1.3-4.6-3-4.6Z"/>',
  clod:
    '<path d="M2.8 11.8h18.4"/><path d="M3.4 11.8c1 2.8 3.8 4.8 6.6 5.8l2 3.2 2-3.2c2.8-1 5.6-3 6.6-5.8"/><path d="M7.6 15.8c-.2 1.4-.8 2.5-1.7 3.2"/>' +
    '<path d="M4.6 9.4c0-1.8 1.2-3 2.6-3s2.6 1.2 2.6 3Z"/><path d="M7.2 9.4v2.4"/><path d="M11.2 11.8c0-1.5.4-2.7 1.2-3.6M12.8 11.8c0-.8-.2-1.5-.6-2"/>' +
    '<path d="M14.6 11.8V7.6M20.2 11.8V7.6"/><ellipse cx="17.4" cy="7.6" rx="2.8" ry="1.1"/>',

  // ---- Tiny Wood, dark (Dec 7, scenes/tinywood/hud.js; nothing else uses them) -------------------------------
  // the hours: dawn over two spires, the day's sun with leaf rays, dusk sinking into the cloud, the night's moon and stars
  gDawn:
    '<path d="M3 17.6h18"/><path d="M7.4 17.6a4.6 4.6 0 0 1 9.2 0"/><path d="M12 8.6v2.2M6.3 11.2l1.4 1.4M17.7 11.2l-1.4 1.4"/>' +
    '<path d="m3.6 17.6 1.5-4.4 1.5 4.4M17.6 17.6l1.4-3.8 1.4 3.8"/>',
  gDay:
    '<circle cx="12" cy="12" r="3.4"/>' +
    '<path d="M12 2.6c1 1.4 1 3 0 4.4-1-1.4-1-3 0-4.4ZM12 17c1 1.4 1 3 0 4.4-1-1.4-1-3 0-4.4ZM2.6 12c1.4-1 3-1 4.4 0-1.4 1-3 1-4.4 0ZM17 12c1.4-1 3-1 4.4 0-1.4 1-3 1-4.4 0Z"/>' +
    '<path d="M5.8 5.8h.01M18.2 5.8h.01M5.8 18.2h.01M18.2 18.2h.01" stroke-width="2"/>',
  gDusk:
    '<path d="M3 14.6h18"/><path d="M7.4 14.6a4.6 4.6 0 0 1 9.2 0"/><path d="M5 18h6.4M13.8 18H19M8.4 21.2h7.2"/>' +
    '<path d="M16.6 6.6c.6-1 1.6-1.4 2.6-1.2-.4.6-.4 1.2 0 1.8-1 .2-2-.1-2.6-.6ZM16.6 6.6c-.6-1-1.6-1.4-2.6-1.2.4.6.4 1.2 0 1.8 1 .2 2-.1 2.6-.6Z"/>',
  gNight:
    '<path d="M16.4 16A6.8 6.8 0 0 1 8 7.6a6.8 6.8 0 1 0 8.4 8.4Z"/><path d="M17.4 3.4v3.2M15.8 5h3.2"/>' +
    '<path d="M20.6 10h.01M13.2 3.4h.01" stroke-width="2.2"/>',
  // the six weathers: an elven star (clear), a cloud over a long line, rain on the slant, the storm's bolt, mist round
  // a pine's tip, a six-armed frost star with its branches
  gClear: '<path d="m12 2.8 1.7 6.6 6.5 1.7-6.5 1.7L12 21.2l-1.7-8.4-6.5-1.7 6.5-1.7Z"/><path d="M5.2 4.6h.01M19 18.6h.01" stroke-width="2.1"/>',
  gCloud: '<path d="M6.4 16.6h11.2a3.4 3.4 0 0 0 .3-6.8 4.8 4.8 0 0 0-9.3.4 3.2 3.2 0 0 0-2.2 6.4Z"/><path d="M3.6 20h10.6M16.6 20h3.8"/>',
  gRain:
    '<path d="M6.6 12.6h10.6a3.1 3.1 0 0 0 .2-6.2 4.4 4.4 0 0 0-8.5.4 2.9 2.9 0 0 0-2.3 5.8Z"/>' +
    '<path d="m8.6 15.2-1.2 2.8M12.4 15.2l-1.2 2.8M16.2 15.2 15 18M10.4 19.4l-.7 1.6M14.2 19.4l-.7 1.6"/>',
  gStorm: '<path d="M6.6 12.6h10.6a3.1 3.1 0 0 0 .2-6.2 4.4 4.4 0 0 0-8.5.4 2.9 2.9 0 0 0-2.3 5.8Z"/><path d="m13.2 13-2.8 4h3.2l-2.6 4.4"/>',
  gFog: '<path d="M3.4 10.6h10.4M6.2 14h14.4M3.4 17.4h11.6M8 20.8h8.6"/><path d="M18.2 10.6V3.6M15.8 7.2l2.4-3.4 2.4 3.4"/>',
  gSnow:
    '<path d="M12 3.4v17.2M4.6 7.7l14.8 8.6M4.6 16.3l14.8-8.6"/>' +
    '<path d="M10.2 4.9 12 6.7l1.8-1.8M10.2 19.1l1.8-1.8 1.8 1.8M4.3 10.3l2.5-.7-.7-2.5M19.7 13.7l-2.5.7.7 2.5M4.3 13.7l2.5.7-.7 2.5M19.7 10.3l-2.5-.7.7-2.5"/>',
  // the year: a sprout, a long elven leaf, a falling leaf, a bare branch with frost
  gSpring:
    '<path d="M12 20.6v-8"/><path d="M12 13.6c-3.6.2-6-1.8-6.4-5.2 3.6-.2 6 1.8 6.4 5.2Z"/><path d="M12 11.6c.4-3.4 2.8-5.4 6.4-5.2-.4 3.4-2.8 5.4-6.4 5.2Z"/>' +
    '<path d="M8.2 20.6h7.6"/>',
  gSummer:
    '<path d="M12 2.8c4.4 4 5.6 9 3.6 13.4-.9 2-2.2 3.4-3.6 4.4-1.4-1-2.7-2.4-3.6-4.4C6.4 11.8 7.6 6.8 12 2.8Z"/>' +
    '<path d="M12 6.4v15M12 10.4l2.4-1.8M12 13.6l-2.6-2M12 16.6l2.6-2"/>',
  gAutumn:
    '<path d="M18.6 4.2c-6.4-.6-11.4 3-12.2 8.6-.2 1.6.2 2.8 1 3.8 4-.2 8.8-2.8 11.2-12.4Z"/><path d="M7.4 16.6c2.6-3.4 5.4-6.2 8.4-8.6"/>' +
    '<path d="M4.2 19.4h.01M6.8 21.2h.01M3 16.6h.01" stroke-width="2.1"/>',
  gWinter:
    '<path d="M12 21V3.6"/><path d="M12 9.4 8 6.2M12 13.2l4.4-3.4M12 17l-3.6-2.6M8 6.2 6.6 3.8M16.4 9.8l1.2-2.6"/>' +
    '<path d="M5.6 12.4h.01M18.6 14.6h.01M15.4 4.6h.01" stroke-width="2.1"/>',
  // the five beacons (an iron brazier, its flame filled once it burns), the secrets (a moth), a hunter's eye, the bow,
  // a skull (the boss bar), the whole wood (two pines over the ground)
  beacon:
    '<path d="M5.8 12.6h12.4l-1.8 3.4H7.6Z"/><path d="M12 16v4.4M8.4 20.4h7.2M7.2 12.6 6 10.8M16.8 12.6l1.2-1.8"/>' +
    '<path class="hud-fill" d="M12 3.2c2.2 2.4 3.2 4.3 3.2 5.8 0 1.6-1.4 2.8-3.2 2.8s-3.2-1.2-3.2-2.8c0-1.5 1-3.4 3.2-5.8Z"/>',
  moth:
    '<path d="M12 7.6v10.6"/>' +
    '<path d="M12 9.2C10.4 6 7 4.4 4.2 5.6c-.6 3.2 1.2 5.8 5 6.4-2.4.8-3.8 2.8-3.4 5.2 2.4.6 4.8-.8 6.2-3.6 1.4 2.8 3.8 4.2 6.2 3.6.4-2.4-1-4.4-3.4-5.2 3.8-.6 5.6-3.2 5-6.4-2.8-1.2-6.2.4-7.8 3.6Z"/>' +
    '<path d="M11.2 7.4 9.6 4.6M12.8 7.4l1.6-2.8"/>',
  eye:
    '<path d="M2.8 12c2.4-4 5.6-6 9.2-6s6.8 2 9.2 6c-2.4 4-5.6 6-9.2 6s-6.8-2-9.2-6Z"/>' +
    '<path d="M12 8.4c1 1.1 1.4 2.3 1.4 3.6s-.4 2.5-1.4 3.6c-1-1.1-1.4-2.3-1.4-3.6s.4-2.5 1.4-3.6Z" fill="currentColor"/>',
  bow: '<path d="M7 3.2c5.8 2.8 8.6 5.8 8.6 8.8s-2.8 6-8.6 8.8"/><path d="M7 3.2v17.6"/><path d="M3.6 12h16.2M17.6 9.8 20 12l-2.4 2.2M5 10.6 3.6 12 5 13.4"/>',
  skull:
    '<path d="M6.4 15.6c-1.4-1.2-2.2-3-2.2-5 0-4 3.4-7 7.8-7s7.8 3 7.8 7c0 2-.8 3.8-2.2 5v2.6c0 .8-.6 1.4-1.4 1.4H7.8c-.8 0-1.4-.6-1.4-1.4Z"/>' +
    '<path d="M8.6 10.2a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4ZM15.4 10.2a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4Z" fill="currentColor"/><path d="M10.4 19.6v-2M13.6 19.6v-2"/>',
  pines:
    '<path d="M2.8 20h18.4"/><path d="M7.4 20v-4.4M7.4 4.4l-3.8 6.2h2.2l-2.6 5h8.4l-2.6-5h2.2Z"/><path d="M16.4 20v-3.4M16.4 7.6l-3 4.8h1.6l-2 3.8h6.8l-2-3.8h1.6Z"/>',

  // ---- small parts ------------------------------------------------------------------------------
  close: '<path d="m6.6 6.6 10.8 10.8M17.4 6.6 6.6 17.4"/>',
  prev: '<path d="M14.4 6.2 8.6 12l5.8 5.8"/>',
  next: '<path d="M9.6 6.2 15.4 12l-5.8 5.8"/>',
  down: '<path d="M6.6 9.6 12 15l5.4-5.4"/>',
  up: '<path d="M6.6 14.4 12 9l5.4 5.4"/>',
  check: '<path d="m5.6 12.6 4.1 4.1 8.7-9.3"/>',
  play: '<path d="M8.4 6v12l9.4-6Z"/>',
  pause: '<path d="M9 6.4v11.2M15 6.4v11.2"/>',
};

export const ICON_NAMES = Object.keys(D);

const cache = new Map();

/** inline SVG for a named icon, `size` CSS px square (stroke scales with it) */
export function icon(name, size = 20, stroke = 1.6) {
  const key = `${name}:${size}:${stroke}`;
  if (cache.has(key)) return cache.get(key);
  const body = D[name];
  if (!body) return '';
  const svg =
    `<svg class="hud-ico hud-ico-${name}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" ` +
    `stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
  cache.set(key, svg);
  return svg;
}

/** a key cap chip for text: kbd('E') */
export function kbd(k, cls = '') {
  return `<span class="hud-kbd ${cls}">${k}</span>`;
}
