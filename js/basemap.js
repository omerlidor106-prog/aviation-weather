// The map underneath the weather: Leaflet set-up, land and sea, hillshaded terrain for the day
// or night theme, lakes, borders and city names. Everything comes from the site's own files.
import { BASEMAP, CITIES, COUNTRIES, MAP } from './config.js';
import { cssVar } from './util.js';

let map, geo = null, land, lakes, terrain, cityLayer, geoLines = [], baseR, geoR, topR;

export function initMap() {
  if (!window.L) return null;
  map = L.map('map', { zoomControl: false, zoomSnap: 0.25, minZoom: MAP.minZoom, maxZoom: MAP.maxZoom, attributionControl: true, worldCopyJump: false });
  map.createPane('base').style.zIndex = 200;   // land
  map.createPane('terrain').style.zIndex = 210; // hillshaded terrain image
  map.createPane('wx').style.zIndex = 300;     // weather images
  map.createPane('clouds').style.zIndex = 305; // cloud areas
  map.createPane('wx2').style.zIndex = 310;    // weather images that must stay readable over cloud
  map.createPane('geo').style.zIndex = 410;    // coast, borders and lakes, always above the weather
  map.createPane('lines').style.zIndex = 420;  // contours, route
  map.createPane('labels').style.zIndex = 640; // labels above markers
  map.createPane('aircraft').style.zIndex = 650; // the followed aircraft, above every label
  baseR = L.svg({ pane: 'base' }); geoR = L.svg({ pane: 'geo' }); topR = L.svg({ pane: 'lines' });
  map.attributionControl.setPrefix('').addAttribution('Natural Earth · Mapzen terrain');
  return map;
}

export const getMap = () => map;
export const lineRenderer = () => topR;

export function fitView(pad) {
  map.fitBounds(BASEMAP.view, pad);
}

// Draws (or redraws for a new theme) the base layers.
export async function drawBase(theme) {
  if (!geo) geo = await fetch('assets/base.geojson').then(r => r.json());
  [land, lakes, terrain, cityLayer, ...geoLines].forEach(l => l && l.remove());
  land = L.geoJSON(geo, { interactive: false, renderer: baseR, filter: f => f.properties.k === 'land', style: { stroke: false, fillColor: cssVar('--land'), fillOpacity: 1 } }).addTo(map);
  terrain = L.imageOverlay(`assets/terrain-${theme}.jpg`, BASEMAP.terrainBounds, { pane: 'terrain', interactive: false, className: 'terrain' }).addTo(map);
  lakes = L.geoJSON(geo, { interactive: false, renderer: geoR, filter: f => f.properties.k === 'lake', style: { color: cssVar('--coast'), weight: 1, fillColor: cssVar('--lake'), fillOpacity: 1 } }).addTo(map);
  // Coast (solid) and borders (dash and dot), each over a wider line that separates it from the clouds.
  geoLines = [['land', '--coast', 1.8, null], ['border', '--border', 2, '9 4 2 4']].flatMap(([k, color, weight, dashArray]) =>
    [{ color: cssVar('--casing'), weight: weight + 3, opacity: 0.75 }, { color: cssVar(color), weight, dashArray }].map(style =>
      L.geoJSON(geo, { interactive: false, renderer: geoR, filter: f => f.properties.k === k, style: { ...style, fill: false } }).addTo(map)));
  const name = (cls, [n, la, lo]) => L.marker([la, lo], { interactive: false, keyboard: false, pane: 'labels', icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="${cls}">${n}</div>` }) });
  cityLayer = L.layerGroup([...COUNTRIES.map(c => name('country', c)), ...CITIES.map(c => name('city', c))]).addTo(map);
}
