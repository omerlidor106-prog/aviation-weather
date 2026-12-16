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
// Variables requested for each cloud-grid point.
export const GRID_VARS = ['cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'weather_code'];

// Models compared for the selected station (how sure the forecast is).
// ECMWF and ICON give no visibility; only GFS does.
export const MODELS = [
  { id: 'ecmwf_ifs025', name: 'ECMWF' },
  { id: 'gfs_seamless', name: 'GFS' },
  { id: 'icon_seamless', name: 'ICON' },
];
export const MODEL_VARS = ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'wind_speed_10m', 'wind_direction_10m',
  'wind_gusts_10m', 'precipitation', 'weather_code', 'cape', 'visibility'];

// Cloud grid over Israel (degrees). End values are slightly past the last point on purpose.
// Starts over the sea (33.9°E) so clouds coming in from the west are visible.
export const GRID = { lat0: 29.4, lat1: 33.46, lon0: 33.9, lon1: 35.95, step: 0.25 };

export const API = {
  forecast: 'https://api.open-meteo.com/v1/forecast',
  airQuality: 'https://air-quality-api.open-meteo.com/v1/air-quality',
  // Real METAR/TAF/SIGMET, published every 15 minutes by .github/workflows/obs.yml.
  obs: 'https://raw.githubusercontent.com/omerlidor106-prog/aviation-weather/obs-data/obs.json',
  // Direct source, tried as a second option (browsers usually block it).
  metar: 'https://aviationweather.gov/api/data/metar',
  taf: 'https://aviationweather.gov/api/data/taf',
  metarPage: id => `https://aviationweather.gov/data/metar/?ids=${encodeURIComponent(id)}&hours=0&include_taf=yes`,
  sigmetPage: 'https://aviationweather.gov/gfa/#sigmet',
  forecastDays: 3,
};

export const HOURS = 48;                  // length of the time slider
export const REFRESH_MS = 60 * 60 * 1000; // forecast refresh
export const OBS_REFRESH_MS = 10 * 60 * 1000; // real reports refresh
export const PLAY_MS = 900;               // animation step

export const MAP = {
  bounds: [[29.35, 33.95], [33.45, 36.05]],
  // OpenStreetMap standard tiles (no key). Darkened in CSS with --map-filter.
  tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  maxZoom: 12,
  detailZoom: 8,          // at this zoom and above, station plots show more
  cloudPx: 24,            // cloud image pixels per grid step (smooth field)
};

export const FT = 3.28084; // feet per metre

export const THRESH = {
  levelClearanceM: 20,             // ignore levels at or below station elevation + this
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
