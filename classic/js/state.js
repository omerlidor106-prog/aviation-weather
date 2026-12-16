// Shared app state, and the actions UI modules call on each other through main.js.
import { store } from './util.js';

export const st = {
  S: [],          // stations with aligned hourly data
  G: [],          // cloud grid points with aligned hourly data
  times: [],      // unix seconds, one per slider step
  idx: 0,         // selected hour index
  sel: null,      // selected station index
  mode: store.get('mode', 'all'),     // cloud layer shown on the map
  labels: store.get('labels', false), // full station plots on the map (off = dots only)
  evOff: store.get('evOff', []),      // significant-event types hidden by the filter chips
  obs: null,      // real reports: { source, fetched, stations, sigmets }
  obsErr: false,
  models: {},     // model comparison per station id: { times, data } or { error }
  loaded: false,
  updated: null,
  play: null,
};

// Filled in by main.js: select(k, opts), setIdx(i), render().
export const actions = {};
