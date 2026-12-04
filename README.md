# Aviation Weather – Israel

אתר סקירת מזג אוויר לתעופה בישראל, מבוסס נתוני מודל: עננים בשכבות, רוחות בגובה, קטגוריות טיסה ותופעות משמעותיות.

Live site: https://omerlidor106-prog.github.io/aviation-weather/

> **Disclaimer.** Model-derived data (Open-Meteo). Not an official forecast and not a substitute for a
> briefing, METAR/TAF or the Israel Meteorological Service. Not for operational use.

## What it shows
- Map of Israel with a smooth cloud-cover field in FEW/SCT/BKN/OVC bands (total, low, mid or
  high), thunderstorm rings and 12 stations (dots, or full plots with the "שמות שדות" button)
  (flight category, wind, lowest cloud layers).
- 48-hour time slider with play, local time (Asia/Jerusalem) and Zulu time.
- Station panel: model METAR-style string, vertical cloud profile, facts (layers, visibility,
  freezing level, CAPE, icing, dust…), upper winds, 48-hour flight-category strip, and real
  METAR/TAF when the browser can fetch them.
- Significant weather in the next 24 hours, merged into time windows.

## Data sources (free, no API key, fetched by the browser)
- Forecast: [Open-Meteo](https://open-meteo.com/) Forecast API, "best match" model — CC BY 4.0,
  non-commercial use, under 10,000 calls/day.
- Dust: Open-Meteo Air Quality API (CAMS).
- Real METAR/TAF: [aviationweather.gov](https://aviationweather.gov/) data API. If the browser
  blocks it, the panel shows a link instead.
- Map: © OpenStreetMap contributors (standard tiles, darkened with a CSS filter), drawn with
  Leaflet 1.9.4 (cdnjs).

## Project layout
```
index.html        page markup
css/styles.css    all styles; colours, fonts and sizes are CSS variables in :root
js/config.js      stations, pressure levels, thresholds, API URLs, labels
js/data.js        fetching and aligning API data
js/analysis.js    cloud layers, coverage, cloud type, ceiling, flight category, icing,
                  wind/visibility strings, METAR-style string, significant events
js/map.js         Leaflet map, cloud masses, station plots
js/panel.js       station side panel and cloud profile
js/events.js      significant-weather list
js/state.js       shared state
js/util.js        small helpers (escaping, time formats, storage)
js/main.js        start-up, time controls, auto refresh
js/marks.js       marking mode (?marks=1): numbered badges on every part of the screen
docs/PARTS.md     the numbered list of screen parts (Hebrew)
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
