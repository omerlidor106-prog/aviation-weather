// All tunable settings: stations, runways, levels, thresholds, URLs and labels.

// Runway headings are TRUE headings (the model's wind direction is true), from OurAirports.
// LLER has no published true heading there; 14° is an estimate from its 01/19 designation.
export const STATIONS = [
  { id: 'LLKS', he: 'קריית שמונה', lat: 33.218, lon: 35.597, rwy: [['03/21', 33]] },
  { id: 'LLIB', he: 'ראש פינה', lat: 32.981, lon: 35.572, rwy: [['15/33', 150]] },
  { id: 'LLHA', he: 'חיפה', lat: 32.809, lon: 35.043, rwy: [['15/33', 159]] },
  { id: 'LLBG', he: 'נתב"ג', lat: 32.011, lon: 34.887, rwy: [['03/21', 29], ['08/26', 80], ['12/30', 121.4]] },
  { id: 'JRS', he: 'ירושלים', lat: 31.778, lon: 35.235, rwy: [] },
  { id: 'LLHS', he: 'חצור', lat: 31.762, lon: 34.727, rwy: [['05/23', 53], ['11/29', 111.6]] },
  { id: 'LLBS', he: 'באר שבע', lat: 31.287, lon: 34.723, rwy: [['14/32', 136.5]] },
  { id: 'LLNV', he: 'נבטים', lat: 31.208, lon: 35.012, rwy: [['08/26', 77], ['15/33', 146.9]] },
  { id: 'LLMZ', he: 'בר יהודה (מצדה)', lat: 31.328, lon: 35.388, rwy: [['01/19', 9.6]] },
  { id: 'LLRM', he: 'רמון (בסיס)', lat: 30.776, lon: 34.667, rwy: [['07/25', 66.7]] },
  { id: 'LLOV', he: 'עובדה', lat: 29.940, lon: 34.936, rwy: [['02/20', 22]] },
  { id: 'LLER', he: 'נמל תעופה רמון', lat: 29.724, lon: 35.011, rwy: [['01/19', 14]] },
];

// Pressure levels (hPa). Cloud cover, height, temperature and wind are requested at all of them;
// the upper-wind table shows TABLE_LEVELS.
export const LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200];
export const TABLE_LEVELS = [925, 850, 700, 500, 300, 250];

// Surface variables requested for each station.
export const SURFACE_VARS = ['temperature_2m', 'dew_point_2m', 'relative_humidity_2m', 'wind_speed_10m', 'wind_direction_10m',
  'wind_gusts_10m', 'visibility', 'weather_code', 'cape', 'precipitation', 'freezing_level_height', 'pressure_msl'];
export const DAILY_VARS = ['sunrise', 'sunset'];

// Models compared for the selected station (how sure the forecast is).
// ECMWF and ICON give no visibility; only GFS does.
export const MODELS = [
  { id: 'ecmwf_ifs025', name: 'ECMWF' },
  { id: 'gfs_seamless', name: 'GFS' },
  { id: 'icon_seamless', name: 'ICON' },
];
export const MODEL_VARS = ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'wind_speed_10m', 'wind_direction_10m',
  'wind_gusts_10m', 'precipitation', 'weather_code', 'cape', 'visibility'];

// Forecast grid for the map, prepared four times a day by .github/workflows/grid.yml
// (tools/fetch-grid.mjs uses the same numbers). Points from the south-west corner, row by row.
export const GRIDX = { lat0: 29.0, lon0: 33.25, step: 0.25, ny: 20, nx: 15 }; // 29.0–33.75 N, 33.25–36.75 E
export const GRID_LEVELS = [925, 850, 700, 600, 500, 400, 300, 250];
// Cloud cover only, at levels between the ones above: finer cloud bases below 10,000 ft.
export const GRID_CLOUD_LEVELS = [950, 900, 800];
export const GRID_SURFACE = ['cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'visibility', 'precipitation',
  'weather_code', 'cape', 'freezing_level_height', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
  'pressure_msl', 'temperature_2m', 'dew_point_2m'];
// If grid.json is not there, the browser fetches every second point itself (0.5°).
export const GRID_FALLBACK_EVERY = 2;

// The altitude tape: pressure level and the height it stands for (ft, standard atmosphere).
export const ALTS = [
  { p: 0, ft: 0, he: 'קרקע' }, { p: 925, ft: 2500, he: '2,500' }, { p: 850, ft: 5000, he: '5,000' },
  { p: 700, ft: 10000, he: '10,000' }, { p: 600, ft: 14000, he: 'FL140' }, { p: 500, ft: 18000, he: 'FL180' },
  { p: 400, ft: 24000, he: 'FL240' }, { p: 300, ft: 30000, he: 'FL300' }, { p: 250, ft: 34000, he: 'FL340' },
];

// Basemap: own terrain images (assets/terrain-*.jpg, Natural Earth + Mapzen terrain tiles)
// and an elevation grid for route profiles (assets/elev.bin, int16 metres, rows from the south).
export const BASEMAP = {
  terrainBounds: [[28.2, 31.6], [35.0, 38.0]],
  elev: { lat0: 28.2, lon0: 31.6, step: 0.02, ny: 341, nx: 321 },
  view: [[29.45, 33.7], [33.35, 36.0]],
};

// Places for the search box (fields are added from STATIONS).
export const PLACES = [
  ['תל אביב', 32.08, 34.78], ['ירושלים', 31.78, 35.21], ['חיפה', 32.80, 35.0], ['באר שבע', 31.25, 34.79],
  ['אילת', 29.56, 34.95], ['טבריה', 32.79, 35.53], ['דימונה', 31.07, 35.03], ['מצפה רמון', 30.61, 34.80],
  ['נתניה', 32.33, 34.86], ['אשדוד', 31.80, 34.65], ['עכו', 32.93, 35.08], ['ים המלח', 31.50, 35.47],
];
// Country names, large, so both sides of a border are clear.
export const COUNTRIES = [['לבנון', 33.62, 35.75], ['סוריה', 33.2, 36.45], ['ירדן', 31.2, 36.25], ['מצרים', 30.2, 33.85], ['ישראל', 30.85, 34.62]];
// City names shown on the map.
export const CITIES = [['ירושלים', 31.78, 35.21], ['תל אביב', 32.08, 34.78], ['טבריה', 32.79, 35.53], ['דימונה', 31.07, 35.03], ['עמאן', 31.95, 35.93]];

// Route tool defaults.
export const ROUTE = { tasKt: 120, altFt: 6000, sampleNm: 1.5, topFt: 16000, climbFpm: 500, topAlt: 40000 };

// Limits of the aircraft and pilot for the route tool: each has a switch, some have a value.
// k, name, unit, smallest, largest, step, starting value, on at start. The pilot sets their own.
export const CRAFT = [
  ['vfr', 'טיסת ראייה, בלי כניסה לענן', '', 0, 0, 0, null, true],
  ['ice', 'אין הגנה מקרח', '', 0, 0, 0, null, true],
  ['ts', 'להתרחק מסופות רעמים', '', 0, 0, 0, null, true],
  ['turb', 'להימנע ממערבולות בינוניות ומעלה', '', 0, 0, 0, null, true],
  ['night', 'אין טיסת לילה', '', 0, 0, 0, null, true],
  ['vis', 'ראות, לפחות', 'מטר', 500, 10000, 500, 5000, true],
  ['ceil', 'תקרה ביציאה ובנחיתה, לפחות', 'רגל', 200, 10000, 100, 1500, true],
  ['wind', 'רוח או משבים בקרקע, עד', 'קשר', 5, 80, 1, 25, true],
  ['xw', 'רוח צד, עד', 'קשר', 2, 40, 1, 12, true],
  ['clear', 'מרווח מהקרקע בדרך, לפחות', 'רגל', 300, 5000, 100, 1000, true],
  ['top', 'גובה מרבי של המטוס', 'רגל', 2000, 45000, 500, 14000, true],
  ['oxy', 'אין חמצן, גובה עד', 'רגל', 5000, 25000, 500, 10000, true],
  ['fuel', 'זמן באוויר עם רזרבה, עד', 'שעות', 0.5, 15, 0.5, 4, false],
];

// Cloud areas on the map: cover (%) where a patch starts, how far from the chosen altitude a
// cloud may be and still be the one shown, smallest patch (square degrees), labels per patch.
export const CLOUDMAP = { minCover: 20, nearFt: 2500, minArea: 0.04, maxLabels: 8,
  cover: [[20, 'מעט', 0.2], [31, 'מפוזר', 0.36], [56, 'שבור', 0.55], [94, 'מעונן', 0.74]], // from %, name, strength
};

// Personal minimums: starting points the pilot edits ("when to fly"). ceil ft, vis m, wind/gust/xw kt.
export const PRESETS = {
  student: { he: 'תלמיד', ceil: 3000, vis: 8000, wind: 12, gust: 18, xw: 8, night: false },
  vfr: { he: 'פרטי, ראייה', ceil: 1500, vis: 5000, wind: 20, gust: 28, xw: 12, night: false },
  ifr: { he: 'מכשירים', ceil: 500, vis: 1600, wind: 30, gust: 40, xw: 20, night: true },
};
// Within this share of a limit the hour is marked "close to the limit".
export const EDGE = { low: 1.3, high: 0.85 };

// Regions of the written briefing.
export const REGIONS = [
  { he: 'הצפון', ids: ['LLKS', 'LLIB', 'LLHA'] },
  { he: 'המרכז', ids: ['LLBG', 'JRS', 'LLHS'] },
  { he: 'הנגב וים המלח', ids: ['LLBS', 'LLNV', 'LLMZ', 'LLRM'] },
  { he: 'הערבה ואילת', ids: ['LLOV', 'LLER'] },
];

// 3D view: height of the box (km), vertical exaggeration, layers of the cloud volume.
export const SCENE = { topKm: 12, exag: 13, nz: 48 };

export const API = {
  forecast: 'https://api.open-meteo.com/v1/forecast',
  airQuality: 'https://air-quality-api.open-meteo.com/v1/air-quality',
  // Real METAR/TAF/SIGMET, published by .github/workflows/obs.yml (irregular: GitHub delays it).
  obs: 'https://raw.githubusercontent.com/omerlidor106-prog/aviation-weather/obs-data/obs.json',
  grid: 'https://raw.githubusercontent.com/omerlidor106-prog/aviation-weather/grid-data/grid.json',
  // The newest METAR of every Israeli airfield, minutes old (Iowa Environmental Mesonet, open to browsers).
  iem: 'https://mesonet.agron.iastate.edu/api/1/currents.json?network=IL__ASOS',
  radar: 'https://api.rainviewer.com/public/weather-maps.json',
  metarPage: id => `https://aviationweather.gov/data/metar/?ids=${encodeURIComponent(id)}&hours=0&include_taf=yes`,
  sigmetPage: 'https://aviationweather.gov/gfa/#sigmet',
  forecastDays: 3,
};

// Tracking one aircraft (js/aircraft.js, js/tracker.js). relay: address of the relay in relay/, empty
// until it is set up (docs/RELAY.md); the tracking networks can not be read by a browser directly.
export const TRACK = {
  relay: '',
  pollMs: 10000,               // how often to ask
  lateS: 60, staleS: 300,      // position age: dimmed after the first, "no longer current" after the second
  manualS: 1800,               // a position typed by hand asks for an update after this
  maxKt: 250,                  // fastest the aircraft can go, unless the pilot types another speed
  jumpFactor: 1.3, jumpNm: 1.5, // a jump: faster than maxKt x this, and at least this far off
  estimateMaxS: 3 * 3600,      // an estimated position is not carried on for longer than this
  trail: 400, keepS: 12 * 3600, // points kept behind the aircraft, and how long after a reload
  aheadNm: 60,                 // how far ahead to look for storms
};

export const HOURS = 48;                  // length of the time slider
export const REFRESH_MS = 60 * 60 * 1000; // forecast refresh
export const OBS_REFRESH_MS = 5 * 60 * 1000; // real reports refresh
export const PLAY_MS = 900;               // animation step

export const MAP = { maxZoom: 11, minZoom: 6 };

export const FT = 3.28084; // feet per metre

export const THRESH = {
  levelClearanceM: 20, firstLevelM: 300,             // ignore levels at or below station elevation + this
  oktaPct: 12.5,                   // cloud cover % per okta
  maxLayers: 4,
  ceilingOktas: 5,                 // BKN or more
  gustDeltaKt: 10,                 // show gust when gust - mean >= this
  cb: { wcMin: 95, capeMin: 800, precipMin: 0.3, maxBaseFt: 8000 },
  tcu: { wcMin: 80, wcMax: 82, capeMin: 300, precipMin: 0.2 },
  st: { maxBaseFt: 1500, minOktas: 6, maxLevels: 2, capeMax: 100 },
  cu: { capeMin: 150 },
  lowMaxFt: 6500, midMaxFt: 20000, thickOktas: 6,
  cat: { lifrCeil: 500, lifrVis: 1600, ifrCeil: 1000, ifrVis: 5000, mvfrCeil: 3000, mvfrVis: 8000 },
  icing: { minHpa: 500, minCover: 60, tMax: 0, tMin: -15 },
  lclFtPerC: 400,                  // convective cloud base ≈ (T - Td) × this
  tsGridWc: 95,                    // red ring on the map
  // Turbulence from vertical wind shear between pressure levels (kt per 1000 ft).
  // Rule of thumb: 6 = moderate, 9 = severe. Levels are far apart, so real peaks are sharper.
  turb: { modKtPer1000: 6, sevKtPer1000: 9, minAglFt: 3000 },
  // Low-level wind shear: vector difference between the 10 m wind and any level up to 2000 ft AGL.
  llws: { kt: 25, maxAglFt: 2000 },
  xwindKt: 15,                     // crosswind on the best runway that is flagged
  tailwindKt: 5,
  fogSpreadC: 2,                   // T - Td at or below this, with light wind, at night: fog risk
  events: { hours: 24, ceilFt: 1000, visM: 5000, gustKt: 25, windKt: 20, precipMm: 4, dust: 300, hailWc: 96 },
  // Model agreement for the selected hour (low-cloud spread % and gust spread kt).
  agree: { cloudHigh: 25, cloudLow: 50, gustHigh: 8, gustLow: 15 },
};

export const CATS = ['VFR', 'MVFR', 'IFR', 'LIFR'];

export const EVT = {
  ts: 'סופות רעמים / CB', ceil: 'תקרה נמוכה', vis: 'ראות נמוכה', fog: 'סיכון ערפל', wind: 'רוח חזקה',
  xwind: 'רוח צד', turb: 'מערבולות', llws: 'גזירת רוח נמוכה', rain: 'משקעים חזקים', ice: 'סיכון התקרחות', dust: 'אבק / אובך',
};

export const STORAGE_PREFIX = 'avwx-';
