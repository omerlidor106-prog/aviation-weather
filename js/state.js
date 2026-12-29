// Shared app state, and the actions UI modules call on each other through main.js.
import { store } from './util.js';
import { PRESETS } from './config.js';

export const st = {
  S: [],          // airfields with aligned hourly data
  grid: null,     // forecast grid for the map layers (js/grid.js)
  times: [],      // unix seconds, one per time step
  idx: 0,         // selected hour index
  alt: store.get('alt', 2),             // index into ALTS (altitude tape)
  on: new Set(store.get('layers', ['clouds', 'types', 'ts', 'wind', 'sigmet', 'fields'])),
  opt: store.get('opt', { clouds: 'all', wind: 'barb', cv: 2 }),
  opacity: store.get('opacity', {}),    // per layer, 0.2..1
  theme: store.get('theme', 'auto'),    // auto | day | night (auto follows the sun)
  shown: 'night',                       // theme now on screen
  pointFull: false, // the pane of the point shows everything, not only the main lines
  point: null,    // open sky column: { lat, lon, k (airfield index) or null, s (forecast), loading }
  sheet: null,    // open side sheet: 'brief' | 'fly' | 'board' | 'events' | 'info' | 'more' (phone) | null
  scene: false,   // the 3D view is open
  route: null,    // { pts: [[lat, lon, name]], tas, alt, alts (per leg), min (minutes past the hour) } while the route tool is open
  track: null,    // the aircraft being followed (js/tracker.js): { mode, id, maxKt, T, reply, err }
  pick: null,     // set while waiting for one tap on the map: called with (lat, lon) instead of opening the sky
  min: { ceil: PRESETS.vfr.ceil, vis: PRESETS.vfr.vis, wind: PRESETS.vfr.wind, gust: PRESETS.vfr.gust, xw: PRESETS.vfr.xw, night: false, ...store.get('min', {}) }, // personal minimums
  evOff: store.get('evOff', []),
  obs: null, obsErr: false,
  models: {},
  loaded: false,
  updated: null,
  play: null,
};

export const saveLayers = () => { store.set('layers', [...st.on]); store.set('opt', st.opt); store.set('opacity', st.opacity); };

// The former "lowest base" and "tops" layers are now colours of the clouds layer.
export function mergeOldLayers() {
  for (const id of ['tops', 'base']) if (st.on.delete(id)) { st.on.add('clouds'); st.opt.cloudColor = id; if (st.opt.clouds === 'alt') st.opt.clouds = 'all'; }
}
mergeOldLayers();
// Once, for screens saved before clouds were drawn by layer: show all of them.
if (st.opt.cv !== 2) { Object.assign(st.opt, { clouds: 'all', cloudColor: 'cover', cv: 2 }); saveLayers(); }

// Filled in by main.js: setIdx(i), setAlt(a), render(), openPoint(lat, lon, k), openSheet(name), ...
export const actions = {};
