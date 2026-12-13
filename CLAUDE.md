# Aviation Weather – Israel (map for Claude)

Read this first, then open only the files the task needs. Owner: Omer (not a programmer, writes
Hebrew). Talk to him in plain Hebrew, without technical words.

## What it is
A static site (plain ES modules, no build step, nothing to install) that shows model weather for
Israeli airfields: cloud layers, winds aloft, flight categories, real METAR/TAF, SIGMET and
significant weather on a Leaflet map with a 48-hour time slider. Live: GitHub Pages from `main`.
Data: Open-Meteo (forecast, model comparison, dust), aviationweather.gov (reports).

## Run and test
- Run: `npm run serve` (or `python3 -m http.server 8000`), open http://localhost:8000/.
  `?marks=1` shows numbered badges on every screen part (list in `docs/PARTS.md`).
- Tests: `npm test` (Node 18+, no installs). They cover the weather logic (`js/analysis.js`),
  the METAR/TAF decoder (`js/metar.js`), that every file in `sw.js`'s offline list exists, and
  that the part numbers in `js/marks.js` match `docs/PARTS.md`. Run them before every save.

## Map
- `index.html` — page markup. `css/styles.css` — all styles; colours/sizes are CSS variables in `:root`.
- `js/config.js` — every tunable value: stations and runway headings, pressure levels, thresholds
  (`THRESH`), API URLs, labels. Change numbers here, not in the logic files.
- `js/analysis.js` — pure logic, no DOM: cloud layers, ceiling, flight category, runway and
  crosswind, density altitude, shear/turbulence, icing, fog, model agreement, significant events.
  `snap(s, i)` = everything the screen needs for one station at one hour (cached).
- `js/metar.js` — loads real reports (first `obs.json` from the `obs-data` branch, then the API
  directly) and decodes METAR (`parseMetar`) and TAF (`tafLines`).
- `js/data.js` — fetches and aligns Open-Meteo data for stations, the cloud grid and models.
- `js/state.js` — shared state `st` and the `actions` that modules call on each other.
- `js/main.js` — start-up, time slider, keyboard, auto refresh; `render()` redraws every part.
- `js/map.js` (map, cloud field, station plots, SIGMET), `js/board.js` (all-stations table),
  `js/panel.js` (selected station panel), `js/timeline.js` (48-hour strip), `js/events.js`
  (significant weather + filter chips + SIGMET list), `js/marks.js` (numbered parts mode),
  `js/util.js` (DOM, escaping, storage, time formats in Asia/Jerusalem).
- `sw.js` — offline copy of the app files only (never weather data). Add new files to `SHELL`
  and bump `CACHE` when files change.
- `tools/fetch-obs.mjs` + `.github/workflows/obs.yml` — job every 15 minutes that writes
  `obs.json` to the `obs-data` branch (browsers cannot read aviationweather.gov directly).
- `concepts/` — stand-alone design concepts (`map-first`, `map-first-v2`), each a single
  `index.html` with its own copies of Leaflet, fonts and map images. Not part of the live app.
- `docs/PARTS.md` — numbered screen parts in Hebrew, same numbers as `js/marks.js`.
- `tests/` — `npm test` files.

## Conventions
- One responsibility per file, a short comment at the top of each file saying what it does.
- Keep logic that can be tested out of the DOM (as in `analysis.js`); UI files only draw.
- Screen part numbers never change and are never reused; new parts get the next number, in both
  `js/marks.js` and `docs/PARTS.md`.
- Save to GitHub (`main`) after every task; the live site updates from `main`.

## Worth tidying later (not done)
- `concepts/map-first-v2/index.html` (~470 lines) holds markup, styles and script in one file.
