// Small shared helpers: DOM, escaping, number padding, storage, time formats.
import { STORAGE_PREFIX } from './config.js';

export const $ = id => document.getElementById(id);

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const pad = (n, w) => String(Math.round(n)).padStart(w, '0');

export const arr = x => Array.isArray(x) ? x : [x];

export const store = {
  get(k, d) { try { const v = localStorage.getItem(STORAGE_PREFIX + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(STORAGE_PREFIX + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
};

// Reads a colour or other value from the CSS variables in :root.
export const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const TZ = 'Asia/Jerusalem';
export const fLocal = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export const fHour = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
export const fDay = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short' });

// Unix seconds -> "DDHH00Z" and "HHZ".
export const zt = t => { const d = new Date(t * 1000); return pad(d.getUTCDate(), 2) + pad(d.getUTCHours(), 2) + '00Z'; };
export const zh = t => pad(new Date(t * 1000).getUTCHours(), 2) + 'Z';
