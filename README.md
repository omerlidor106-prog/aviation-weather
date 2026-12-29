# Aviation Weather – Israel

אתר מזג אוויר לטיסה בישראל: מפה מלאה עם שכבות מידע על השמיים, דיווחים אמיתיים ותחזית מודל.

Live site: https://omerlidor106-prog.github.io/aviation-weather/
(The earlier layout is kept at `classic/`.)

> **Disclaimer.** Model-derived data (Open-Meteo) and automatic reports. Not an official forecast
> and not a substitute for a briefing, NOTAM or the Israel Meteorological Service.

## What it shows
- **A full-screen map with layers** you switch on and off (right panel; chips and a sheet on phones):
  - Sky: clouds at the selected altitude or low/mid/high/all, coloured by cover, base or top height.
  - Precipitation and storms: model precipitation, observed radar (RainViewer, current hour only),
    thunderstorm areas drawn as scalloped CB outlines with top/base.
  - Wind and temperature: wind barbs (or speed colours) at altitude, temperature with isotherms,
    freezing-level contours, sea-level pressure isobars.
  - Hazards: turbulence (vertical wind shear) and icing at altitude, low-level wind shear,
    visibility and fog, dust, SIGMET polygons valid at the selected hour.
  - Aviation: airfields coloured by observed (or model) flight category, model flight-category field.
- **Clouds**: low, middle and high layers have different fillings, so overlapping layers are both seen; coloured by
  cover or by height of the base, with a key on the map; labels list every layer (type, base to top, cover).
- **Altitude tape** (surface to FL340): layers marked "at altitude" follow it. Keys ↑/↓.
- **Time bar**: 48 hours, worst category per hour, night bars, thunderstorm marks. Keys ←/→, space, Home.
- **The sky above any point**: tap anywhere. Real METAR/TAF at airfields, ceiling, visibility,
  best runway and crosswind, freezing level, every cloud layer (type, cover, base–top), hazards,
  agreement between ECMWF, GFS and ICON, and a 48-hour height–time chart.
- **Route tool**: click points; departure or landing time, altitude per leg, aircraft and pilot limits with
  switches and a go / no-go line, better hours and altitudes; cross-section along the route with
  terrain, clouds, freezing level and icing, wind component, time in cloud and flight time
  (the hour advances with the flight).
- **Route advice**: every departure hour in the next 48 hours rated, and cruise altitudes compared.
- **Briefing**: a written Hebrew summary built from rules (no AI service), ready to send.
- **When to fly**: every airfield by hour against the pilot's own minimums.
- **3D view**: forecast clouds standing above the terrain (WebGL2, loaded on first use).
- **Aircraft tracking**: one aircraft with its trail and the weather around it, from this phone's GPS, a position
  typed by hand, or a tracking network (needs the relay in `relay/`, see `docs/RELAY.md`); warns about old positions
  and impossible jumps. For awareness only, not navigation or separation.
- **User guide** on top of the real screen, step by step or by part.
- **Animated wind** and **shareable links** (hour, altitude, layers, point, route).
- **Side sheets**: airfield table, SIGMETs and significant weather in the next 24 hours, information.
- Day and night colours follow the sun (or choose). Installable as an app; weather is never cached.

## Data sources (free, no API key)
- Forecast: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, non-commercial). The map grid
  (0.25°, 29–33.75 N, 33.25–36.75 E, 8 pressure levels) is fetched four times a day by
  `.github/workflows/grid.yml` and published as `grid.json` on the `grid-data` branch; if it is
  missing, the browser fetches a coarser grid itself. Points and airfields are fetched directly.
- Dust: Open-Meteo Air Quality API (CAMS).
- Observations: [aviationweather.gov](https://aviationweather.gov/) (METAR, TAF, SIGMET), published
  by `.github/workflows/obs.yml` as `obs.json` on the `obs-data` branch (scheduled every 15 minutes, but
  GitHub often runs it only every few hours). The newest METARs are also read directly by the browser
  from the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/).
- Accuracy archive: once a day `tools/archive-day.mjs` saves the forecast at four airfields and their METARs
  on the `history-data` branch (`.github/workflows/archive.yml`).
- Radar: [RainViewer](https://www.rainviewer.com/api.html), when available.
- Map: Natural Earth (land, borders, lakes) and Mapzen/AWS Terrain Tiles (hillshade and the
  elevation grid for route profiles), prepared once and stored in `assets/`. Leaflet 1.9.4 in `vendor/`.
- Runway headings: [OurAirports](https://ourairports.com/data/) (public domain).

## Project layout
See `CLAUDE.md` for the map of files. Plain ES modules, no build step, nothing to install.

## Run locally
```
npm run serve     # or: python3 -m http.server 8000
npm test
```
Then open http://localhost:8000/ (`?marks=1` shows the numbered screen parts, see `docs/PARTS.md`).

## Publishing
GitHub Pages serves the `main` branch from the repository root. `.nojekyll` makes Pages serve the
files as they are.
