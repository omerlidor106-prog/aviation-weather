// The map underneath the weather: Leaflet set-up, land and sea, hillshaded terrain for the day
// or night theme, lakes, borders and city names. Everything comes from the site's own files.
import { BASEMAP, CITIES, MAP } from './config.js';
import { cssVar } from './util.js';

let map, geo = null, land, lakes, terrain, cityLayer, baseR, topR;

export function initMap() {
  if (!window.L) return null;
  map = L.map('map', { zoomControl: false, zoomSnap: 0.25, minZoom: MAP.minZoom, maxZoom: MAP.maxZoom, attributionControl: true, worldCopyJump: false });
  map.createPane('base').style.zIndex = 200;   // land
  map.createPane('terrain').style.zIndex = 210; // hillshaded terrain image
  map.createPane('wx').style.zIndex = 300;     // weather images
  map.createPane('lines').style.zIndex = 420;  // borders, contours
  map.createPane('labels').style.zIndex = 640; // labels above markers
  map.createPane('aircraft').style.zIndex = 650; // the followed aircraft, above every label
  baseR = L.svg({ pane: 'base' }); topR = L.svg({ pane: 'lines' });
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
  [land, lakes, terrain, cityLayer].forEach(l => l && l.remove());
  land = L.geoJSON(geo, { interactive: false, renderer: baseR, filter: f => f.properties.k === 'land', style: { stroke: false, fillColor: cssVar('--land'), fillOpacity: 1 } }).addTo(map);
  terrain = L.imageOverlay(`assets/terrain-${theme}.jpg`, BASEMAP.terrainBounds, { pane: 'terrain', interactive: false, className: 'terrain' }).addTo(map);
  lakes = L.geoJSON(geo, { interactive: false, renderer: topR, filter: f => f.properties.k !== 'land',
    style: f => f.properties.k === 'lake' ? { stroke: false, fillColor: cssVar('--lake'), fillOpacity: 1 } : { color: cssVar('--border'), weight: 1, dashArray: '4 3', fill: false } }).addTo(map);
  cityLayer = L.layerGroup(CITIES.map(([n, la, lo]) => L.marker([la, lo], { interactive: false, pane: 'labels',
    icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="city">${n}</div>` }) }))).addTo(map);
}
