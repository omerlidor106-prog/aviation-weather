// Shared app state, and the actions UI modules call on each other through main.js.
import { store } from './util.js';

export const st = {
  S: [],          // stations with aligned hourly data
  G: [],          // cloud grid points with aligned hourly data
  times: [],      // unix seconds, one per slider step
  idx: 0,         // selected hour index
  sel: null,      // selected station index
  mode: store.get('mode', 'all'), // cloud layer toggle
  labels: store.get('labels', false), // full station plots on the map (off = dots only)
  obs: {},        // real METAR/TAF by ICAO id
  obsTried: false,
  obsOK: undefined,
  loaded: false,
  updated: null,
  play: null,
};

// Filled in by main.js: select(k, quiet), setIdx(i).
export const actions = {};
