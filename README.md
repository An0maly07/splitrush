# Split Rush

An original kart racer that runs in the browser. Pick a driver and race three laps of Spring Hollow against seven bots.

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
| Steer | A, D or Left, Right | Left stick | Left slider |
| Hop, hold to drift | Space or Shift | Right bumper | Drift |
| Use item | E or X | X or left bumper | Item |
| Look behind | C or Q | Y | |
| Back to the road | R | | |
| Pause, sound | P or Esc, M | | Pause button |

## Where things are

| Folder | What it does |
| --- | --- |
| `src/sim/` | The rules: driving, track, bots, items, laps. No drawing or browser code, so an online race server can run the same files later. |
| `src/render/` | Everything you see: track, scenery, characters, particles, camera. |
| `src/audio/` | Sound effects, engine and music, all made in code. |
| `src/ui/` | Menus, race display, icons, controls and the rhyming caller. |
| `test/` | Checks that bots finish, items work and drifting pays off. |

Good places to tweak:

- **How driving feels:** `TUNE` at the top of `src/sim/kart.ts`
- **Track shape, ramps, boost pads and item boxes:** `SPRING_HOLLOW` at the bottom of `src/sim/track.ts`
- **Bot speed:** `SKILL` at the top of `src/sim/bots.ts`
- **Item odds:** `FRONT` and `BACK` in `src/sim/items.ts`

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the game locally and reloads as you edit |
| `npm test` | Runs the checks |
| `npm run build` | Makes the website in `dist/` |
| `npm run build:single` | Packs the whole game into one HTML file in `dist-single/` |

Outside assets and their licences are listed in [CREDITS.md](CREDITS.md).
