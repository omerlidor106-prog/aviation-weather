# Aviation Weather – Israel (map for Claude)

Read this first, then open only the files the task needs. Owner: Omer (not a programmer, writes
Hebrew). Talk to him in plain Hebrew, without technical words.

## What it is
A static site (plain ES modules, no build step, nothing to install) that shows weather for flying in
Israel on a full-screen map: switchable layers (clouds by altitude and coloured by base or top, outlined cloud patches with their heights,
storms, wind, temperature, freezing level, isobars, turbulence, icing, wind shear, visibility, dust,
SIGMET, airfields), an altitude tape, a 48-hour time bar, "the sky above" any tapped point, and a
route tool (times, altitude per leg, aircraft limits with switches and a go / no-go line, cross-section,
departure and altitude advice), a user guide on top of the screen, a written briefing, personal minimums
("when to fly"), a 3D cloud view, animated wind and shareable links. Live: GitHub Pages from `main`. The previous layout is frozen in `classic/`.
Data: Open-Meteo (grid, points, model comparison, dust), aviationweather.gov (reports, via the
scheduled job) and Iowa Environmental Mesonet (newest METARs, read directly by the browser).

## Run and test
- Run: `npm run serve` (or `python3 -m http.server 8000`), open http://localhost:8000/.
  `?marks=1` shows numbered badges on every screen part (list in `docs/PARTS.md`).
- Tests: `npm test` (Node 18+, no installs). They cover the weather logic (`js/analysis.js`),
  the METAR/TAF decoder (`js/metar.js`), the grid, contours and route numbers (`tests/grid.test.mjs`),
  that every file in `sw.js`'s offline list exists, and that the part numbers in `js/marks.js`
  match `docs/PARTS.md`. Run them before every save.

## Map
- `index.html` — page markup (panes around a full-screen map). `css/styles.css` — all styles;
  day/night colours are CSS variables under `[data-t=night]` and `[data-t=day]`.
- `js/config.js` — every tunable value: stations and runways, grid (`GRIDX`, `GRID_LEVELS`, `GRID_CLOUD_LEVELS`,
  `GRID_SURFACE`), altitude tape (`ALTS`), basemap, places, route defaults, thresholds (`THRESH`),
  API URLs, labels. Change numbers here, not in the logic files.
- Pure logic (no DOM, tested): `js/analysis.js` (layers, ceiling, category, runway, shear, icing,
  fog, agreement, events; `snap(s, i)`), `js/grid.js` (loads/decodes the grid, `field(g, kind, i, alt)`
  for every layer, grid points shaped like airfields, `column()`), `js/contour.js` (marching squares,
  smoothing, scalloped CB outlines), `js/scales.js` (colour scales and legends), `js/routecalc.js`
  (route distance, wind, cloud and icing along the route).
- Pure advice logic (tested in `tests/advice.test.mjs`): `js/minima.js` (hours against the pilot's limits,
  windows), `js/brief.js` (the written briefing, rules only), `js/plain.js` (METAR/TAF in Hebrew),
  `js/volume.js` (cloud volume for 3D); `js/routecalc.js` also rates departures and altitudes.
- `js/limits.js` — aircraft and pilot limits (`CRAFT` in config) against a computed route: `judge()`.
  `js/cloudareas.js` — which cloud layers a view shows at each grid point (`cloudStack`: low, middle, high, drawn solid,
  lines, dots, so layers over the same place are both seen), closed areas (`region`), label spots and rows.
  Both tested in `tests/route-limits.test.mjs`.
- `js/aircraft.js` — following one aircraft, pure and tested (`tests/aircraft.test.mjs`): reading network replies, position age,
  jumps, estimated position, weather around it. `js/tracker.js` — its sheet, map drawing, sources (relay, phone,
  manual, demo) and warning line. `relay/` — small server between the site and the tracking networks, not deployed
  yet: `TRACK.relay` in config is empty until then (`docs/RELAY.md`). The registration never goes in the repo or a link.
- `js/metar.js` — real reports (`obs.json` merged with the newest METARs) and METAR/TAF decoding.
- `js/share.js` — the view in the address (`#t=…&a=…&l=…&p=…&r=…&ra=…&rm=…`), share sheet or clipboard.
- `js/data.js` — Open-Meteo requests for airfields, a single point, and model comparison.
- `js/state.js` — shared state `st` and the `actions` modules call on each other.
- `js/main.js` — start-up, loading, selected hour/altitude, map clicks, keyboard, refresh; `render()`.
- Drawing: `js/basemap.js` (Leaflet panes, land, terrain, coast and borders above the weather, country and city names), `js/raster.js` (field ->
  smooth image), `js/layers.js` (layer list `LAYERS`/`GROUPS` and how each is drawn), `js/ui.js`
  (toolbar, search, layers panel, phone chips/sheet, altitude tape), `js/timeline.js` (time bar),
  `js/column.js` (the sky above a point: opens small, `st.pointFull` shows all, with a 48-hour chart), `js/route.js` (route tool panel), `js/xsection.js` (its cross-section), `js/tour.js` (user guide: `STEPS`),
  `js/sheets.js` (side sheets), `js/briefsheet.js`, `js/flysheet.js`,
  `js/flow.js` (animated wind canvas), `js/scene3d.js` (3D view, plain WebGL2, loaded on first use), `js/board.js` (airfield table), `js/events.js` (SIGMET + events),
  `js/theme.js` (day/night by the sun), `js/icons.js`, `js/marks.js` (numbered parts), `js/util.js`.
- `assets/` — own basemap: `base.geojson` (Natural Earth), `terrain-day.jpg`/`terrain-night.jpg`
  (hillshade, bounds in `BASEMAP`), `elev.bin` (int16 metres, rows from the south). `fonts/` (IBM Plex),
  `vendor/leaflet/`.
- `sw.js` — offline copy of the app files only (never weather data). Add new files to `SHELL`
  and bump `CACHE` when files change.
- Scheduled jobs: `tools/fetch-obs.mjs` + `.github/workflows/obs.yml` (every 15 min -> `obs.json` on
  `obs-data`), `tools/fetch-grid.mjs` + `.github/workflows/grid.yml` (4×/day -> `grid.json` on
  `grid-data`; uses the grid numbers from `js/config.js`).
  `tools/archive-day.mjs` + `.github/workflows/archive.yml` (daily -> `forecast/YYYY-MM-DD.json` and
  `reports/YYYY-MM.txt` on `history-data`, which only grows: never force-push or replace it). It is there to
  measure accuracy and calibrate cloud base, ceiling and visibility once a few weeks are saved.
- `classic/` — the previous layout, kept as is. `concepts/` — design concepts, not part of the app.
- `docs/PARTS.md` — numbered screen parts in Hebrew, same numbers as `js/marks.js` (1–45 retired).
- `tests/` — `npm test` files.

## Conventions
- One responsibility per file, a short comment at the top of each file saying what it does.
- Keep logic that can be tested out of the DOM (as in `analysis.js`); UI files only draw.
- When a screen part is added or moved, update `STEPS` in `js/tour.js` too.
- Screen part numbers never change and are never reused; new parts get the next number, in both
  `js/marks.js` and `docs/PARTS.md`.
- Save to GitHub (`main`) after every task; the live site updates from `main`.

## Worth tidying later (not done)
- `concepts/map-first-v2/index.html` (~470 lines) holds markup, styles and script in one file.
- `js/layers.js` and `js/column.js` are the largest UI files; split further if they grow.
- No free lightning or satellite source is wired in yet.
