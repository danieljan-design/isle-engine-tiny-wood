# Tiny Wood

**[Play it in your browser](https://tinywood.noxestudio.com/)**. Best in Chrome or Edge on a computer.

A dark little elven wood, built in the Isle Engine. It is a pixel-art 3D world that runs in the browser: a mossy clod of forest floor floating above a sea of cloud, at mouse size. You play Sorrel, a wood-elf archer. The wood has been taken by spiders and by the Ashmaw orcs, and the story runs from a new game to the dawn.

Made by Daniel Jankulovski at Noxe Studio.

![The whole wood by day](screenshots/whole-wood-day.png)
![Lanternhall at dusk](screenshots/lanternhall-dusk.png)
![The Shroud at night](screenshots/shroud-night.png)

A heads up: this world is dark fantasy and has graphic gore.

## Run it

There is no build step and nothing to install. It is plain JavaScript modules, with three.js loaded from a CDN, so you need an internet connection the first time.

You need Python 3 and a recent Chrome, Edge or Safari.

```bash
python3 tools/serve.py
```

Then open http://localhost:5193 in your browser. To use another port, pass it in:

```bash
python3 tools/serve.py 8080
```

Any static file server works. `tools/serve.py` is there because it turns off browser caching, so edits to the source always show up on reload.

## Controls

| Key | What it does |
| --- | --- |
| W A S D or arrows | Walk |
| Shift | Run |
| Space | Leap, or vault a low rail. Off a high drop she floats down on a dandelion seed |
| Q | The bow. Tap for a snap shot, hold to draw for a harder, longer shot |
| E | Use what is in front of you, and move the story along |
| Tab, 1, 4 | Switch between the archer (1) and the free camera (4) |
| [ and ] | Turn the view |
| Mouse wheel, + and - | Zoom |
| T | Step the time of day |
| , and . | Nudge the hour back and forward |
| L | Run or pause the clock |
| F | Step the weather |
| Y | Step the season |
| O | See the whole wood |
| M | Sound on or off |
| P | Save a PNG of the view |
| U | Hide the HUD |
| H | Help |
| Esc | Close a panel, or skip the opening |

In the free camera, drag to pan and click things to use them. While the story is running it owns the sky, so the time, weather and season keys are locked until free play.

## Handy URL options

Add these after the address, for example `http://localhost:5193/?story=0&hour=21`.

| Option | What it does |
| --- | --- |
| `story=0` | Free play as the archer, no story |
| `save=0` | Do not read or write the saved game |
| `hour=21` | Start at that hour |
| `season=2` | Start in that season (0 to 3, summer is 1) |
| `weather=rain` | Start in that weather |
| `only=terrain,flora` | Build only those parts of the wood |
| `skip=life` | Build everything except those parts |

Your progress is saved in the browser's local storage.

## What is in here

- `index.html`, `app.js`: the page and the frame loop
- `engine/`: the Isle Engine itself (renderer, camera, sky and weather, ground, materials, shaders)
- `scenes/tinywood/`: the world. Terrain, flora, buildings, the archer, the foes, the story, the sound, and the music in `audio/`
- `scenes/crypt/`, `scenes/homestead/`, `scenes/monastery/`: a handful of shared kit files that Tiny Wood borrows from the engine's other worlds
- `ui/`: the HUD
- `tools/`: the dev server, a screenshot tool, a video capture tool and the scripts that compose the music

## Tools

The tools drive headless Chrome, so they need Node 22 or newer and Google Chrome installed. Set the `CHROME` environment variable if Chrome is not in the usual place. Start the dev server first. If it is not on port 5193, set `ISLE_PORT` for the screenshot and capture tools, or pass `--port` to the tests.

```bash
node tools/shot.mjs --q "scene=tinywood&story=0&hour=21" --out exports/night.png
```

```bash
node tools/capture.mjs tinywood-day-to-night
```

```bash
node scenes/tinywood/story-test.mjs
```

The story test plays the whole story from a new game to the dawn. There are also `fight-test.mjs`, `eggs-test.mjs` and `walk-test.mjs` in the same folder.

`tools/audio/tinywood-music.mjs` composes the score from code and writes the files in `scenes/tinywood/audio/`. It uses `afconvert`, so it only runs on a Mac.

## Credits

Tiny Wood and the Isle Engine are by Daniel Jankulovski, Noxe Studio. https://noxestudio.com

Built on [three.js](https://threejs.org) (MIT). The HUD uses Nunito, Outfit and IBM Plex Mono from Google Fonts.

## Licence

MIT. See `LICENSE`.
