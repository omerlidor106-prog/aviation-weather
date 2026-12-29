// Relay between the site and the open tracking networks, which do not let a web page read them
// directly. Runs on a small free server (docs/RELAY.md). Answers GET ?reg=4X-ABC or ?hex=738a1b with
// { now, ac: [...] }. It asks only for one aircraft, only for our own sites, and keeps nothing.
const SITES = ['https://omerlidor106-prog.github.io'];
const NETS = ['https://opendata.adsb.fi/api/v2', 'https://api.adsb.lol/v2'];
const SECOND_MS = 180000; // the second network allows few requests a day, so it is a rare fallback
const KEEP = ['hex', 'r', 'flight', 't', 'type', 'lat', 'lon', 'alt_baro', 'alt_geom', 'gs', 'track', 'baro_rate', 'seen', 'seen_pos', 'nic', 'gpsOkBefore', 'lastPosition'];
let secondAt = -Infinity;

const siteOk = o => SITES.includes(o) || /^http:\/\/localhost(:\d+)?$/.test(o);

export async function relay(req, get = fetch, now = Date.now()) {
  const origin = req.headers.get('origin') || '', q = new URL(req.url).searchParams, reg = (q.get('reg') || '').toUpperCase(), hex = (q.get('hex') || '').toLowerCase();
  const say = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': status === 200 ? 'public, s-maxage=5' : 'no-store', vary: 'Origin', ...(siteOk(origin) ? { 'access-control-allow-origin': origin } : {}) } });
  if (!siteOk(origin)) return say(403, { error: 'site not allowed' });
  const path = /^[0-9a-f]{6}$/.test(hex) ? `hex/${hex}` : /^[A-Z0-9][A-Z0-9-]{2,9}$/.test(reg) ? `registration/${reg}` : null;
  if (!path) return say(400, { error: 'which aircraft?' });
  const ask = async base => {
    const r = await get(`${base}/${path}`, { headers: { accept: 'application/json', 'user-agent': 'aviation-weather-relay' }, signal: AbortSignal.timeout(6000) });
    if (r.status === 404) return { now, ac: [] };
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    return { now: j.now ?? now, ac: (j.ac || j.aircraft || []).map(a => Object.fromEntries(KEEP.filter(k => a[k] != null).map(k => [k, a[k]]))) };
  };
  let best = null;
  try { best = await ask(NETS[0]); } catch (e) { console.warn('first network', e.message); }
  if (!best?.ac.length && now - secondAt >= SECOND_MS) {
    secondAt = now;
    try { const b = await ask(NETS[1]); if (!best || b.ac.length) best = b; } catch (e) { console.warn('second network', e.message); }
  }
  return best ? say(200, best) : say(502, { error: 'networks not available' });
}

export const GET = req => relay(req);
