# Aviation Weather – Israel

אתר סקירת מזג אוויר לתעופה בישראל, מבוסס נתוני מודל: עננים בשכבות, רוחות בגובה, קטגוריות טיסה ותופעות משמעותיות.

Live site: https://omerlidor106-prog.github.io/aviation-weather/

> **Disclaimer.** Model-derived data (Open-Meteo). Not an official forecast and not a substitute for a
> briefing, METAR/TAF or the Israel Meteorological Service. Not for operational use.

## What it shows
- **Real observations first.** Latest METAR (raw + decoded, age, stale warning) and TAF for the
  selected field, compared with the model for the same hour. Observed category rings on the map.
- **Station board.** All 12 fields in one table: category, wind, visibility, clouds/ceiling,
  best runway with crosswind, hazard flags (turbulence, wind shear, icing, fog) and observed category.
- **Map** of Israel with a smooth cloud-cover field (total/low/mid/high), thunderstorm rings,
  SIGMET polygons valid at the selected hour, and station dots or full plots ("שמות שדות").
- **Time bar** with a 48-hour overview strip (worst category per hour, night shading, thunder),
  play, local and Zulu time. Keyboard: ←/→ hour, space play, Home now.
- **Station panel:** best runway with head/crosswind and tailwind, model METAR-style string,
  layers, visibility, wind, T/Td/RH, QNH, density altitude, freezing level, cloud base (LCL),
  CAPE, precipitation, icing, turbulence from vertical wind shear, low-level wind shear, fog risk,
  dust, sunrise/sunset, cloud profile, upper winds with shear, and a 48-hour category strip.
- **Model agreement:** ECMWF, GFS and ICON side by side for the hour, an agreement rating
  (high/partial/low) and 48-hour cloud strips per model.
- **Significant weather** in the next 24 hours, merged into time windows, with filter chips
  (saved in the browser), plus active SIGMETs for the Tel Aviv FIR.
- Installable as an app (manifest + service worker). Weather data is never cached.

## Data sources (free, no API key)
- Forecast: [Open-Meteo](https://open-meteo.com/) Forecast API, "best match" model plus
  ECMWF IFS 0.25°, GFS and ICON for comparison — CC BY 4.0, non-commercial use.
- Dust: Open-Meteo Air Quality API (CAMS).
- Observations: [aviationweather.gov](https://aviationweather.gov/) data API (METAR, TAF,
  international SIGMET). Browsers cannot read it directly (CORS), so the site first reads
  `obs.json` from the `obs-data` branch of this repository (written by a scheduled job, when
  enabled), then tries the API directly, and otherwise shows a link.
- Runway headings: [OurAirports](https://ourairports.com/data/) (public domain).
- Map: © OpenStreetMap contributors (darkened with a CSS filter), drawn with Leaflet 1.9.4 (cdnjs).

## Project layout
```
index.html            page markup
manifest.webmanifest  app manifest; icons/ holds the app icons
sw.js                 service worker: caches the app shell only, never weather data or tiles
css/styles.css        all styles; colours, fonts and sizes are CSS variables in :root
js/config.js          stations (with runways), levels, models, thresholds, API URLs, labels
js/data.js            fetching and aligning forecast and model-comparison data
js/metar.js           fetching and decoding METAR/TAF/SIGMET
js/analysis.js        layers, ceiling, category, runway/crosswind, density altitude, shear,
                      turbulence, icing, fog, model agreement, significant events
js/map.js             Leaflet map, cloud field, station plots, SIGMET polygons
js/board.js           all-stations board
js/timeline.js        48-hour overview strip under the time slider
js/panel.js           station panel, cloud profile, model comparison
js/events.js          significant-weather list, filters, SIGMET list
js/state.js           shared state
js/util.js            small helpers (escaping, time formats, storage)
js/main.js            start-up, time controls, keyboard, auto refresh
js/marks.js           marking mode (?marks=1): numbered badges on every part of the screen
docs/PARTS.md         the numbered list of screen parts (Hebrew)
```
Plain ES modules, no build step, no dependencies to install.

## Run locally
ES modules do not load from `file://`, so serve the folder:
```
python3 -m http.server 8000
```
Then open http://localhost:8000/ in a browser.

## Publishing
GitHub Pages serves the `main` branch from the repository root. `.nojekyll` makes Pages serve the
files as they are.
