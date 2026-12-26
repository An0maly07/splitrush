# Split Rush

An original kart racer that runs in the browser. Pick a driver and one of six maps, then race seven bots or explore the whole island at your own pace. Spring Hollow is two laps of 5.3 km. The other five are three laps of about 2.5 km, roughly two minutes at 150 horsepower. You can leave the road anywhere: across fields, up mountains and over lakes.

## Play it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run dev
```

Then open the address it prints, usually http://localhost:5173.

## Put it online with Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and import this repository.
2. Leave every setting as it is and press **Deploy**. `vercel.json` already has the right ones.

After that, every push to `main` goes live by itself.

## Controls

| | Keyboard | Gamepad | Phone |
| --- | --- | --- | --- |
| Drive | W or Up | A or right trigger | Automatic |
| Brake, reverse | S or Down | B or left trigger | |
| Steer | A, D or Left, Right | Left stick or D-pad | Left slider |
| Hop, hold to drift, trick in the air | Space or Shift | Right bumper | Drift |
| Use item | E or X | X or left bumper | Tap Item |
| Throw it the other way | F or Z | D-pad up | Flick Item up |
| Look behind | Q or C | Y | |
| Back to the road | R | | |
| Pause, sound | P or Esc, M | Start | Pause button |

Every key can be changed under **Controls** in the menu. The same screen has two driving aids: staying on the road, and automatic gas.

## Where things are

| Folder | What it does |
| --- | --- |
| `src/sim/` | The rules: driving, track, bots, items, laps. No drawing or browser code, so an online race server can run the same files later. |
| `src/render/` | Everything you see: track, scenery, characters, particles, camera. |
| `src/audio/` | The engine mix, sound effects and song choice. Recordings are in `sfx/`, songs in `public/music/`, and `tools/sounds.py` rebuilds both. |
| `src/ui/` | Menus, race display, icons, controls and the rhyming caller. |
| `src/textures/` | Surfaces for the road, land, leaves, props and characters, made by `tools/textures.py`. |
| `test/` | Checks that bots finish, items work, drifting pays off and nobody can skip half a lap. |

Good places to tweak:

- **How driving feels, on the road and off it:** `TUNE` at the top of `src/sim/kart.ts`
- **Track shape, ramps, bridges, bounce pads, boost pads and item boxes:** `SPRING_HOLLOW` at the bottom of `src/sim/track.ts`
- **The other five maps:** `src/sim/maps.ts`, laid out the same way
- **Moving obstacles, geysers, rings, wind and gates:** the `fun` part of each map, and `src/sim/fun.ts` for how they behave
- **Second routes:** `lanes` in the `land` part of each map
- **Shapes that belong to one map:** `src/render/themes.ts`
- **Colours, sky and light of each map:** `src/render/looks.ts`
- **Mountains, lakes, sandy tracks, villages, windmills and jumps out in the fields:** the `land` part of the same block. `src/sim/land.ts` turns it into the ground karts drive on
- **How much of a lap a cut across the fields may save:** `MAX_CUT` in `src/sim/track.ts`
- **Speed at 50, 100, 150 and 200 horsepower:** `PACE` in `src/sim/kart.ts`
- **How well bots drive at each one:** `SKILL` at the top of `src/sim/bots.ts`
- **Item odds:** `FRONT` and `BACK` in `src/sim/items.ts`

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the game locally and reloads as you edit |
| `npm test` | Runs the checks |
| `npm run build` | Makes the website in `dist/` |
| `npm run build:single` | Packs the whole game into one HTML file in `dist-single/` |

`python3 tools/textures.py` makes the textures again. It needs `numpy` and `opencv-python-headless`.

Outside assets and their licences are listed in [CREDITS.md](CREDITS.md).
