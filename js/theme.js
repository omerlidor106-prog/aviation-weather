// Day and night colours. "auto" follows the sun at Ben Gurion (from the forecast's sunrise and
// sunset), so the map is light in daylight and dark at night.
import { st } from './state.js';
import { store } from './util.js';
import { isNight } from './analysis.js';

export function resolveTheme() {
  if (st.theme !== 'auto') return st.theme;
  const ref = st.S.find(s => s.id === 'LLBG');
  const now = Date.now() / 1000;
  const n = ref ? isNight(ref, now) : null;
  if (n != null) return n ? 'night' : 'day';
  const h = new Date().getHours();
  return h >= 6 && h < 18 ? 'day' : 'night';
}

// Returns true when the colours on screen changed.
export function applyTheme() {
  const t = resolveTheme(), changed = t !== st.shown || document.documentElement.dataset.t !== t;
  st.shown = t;
  document.documentElement.dataset.t = t;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = t === 'day' ? '#C9DFEA' : '#0B151D';
  return changed;
}

export function nextTheme() {
  st.theme = { auto: 'day', day: 'night', night: 'auto' }[st.theme] || 'auto';
  store.set('theme', st.theme);
}
