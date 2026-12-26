// The "briefing" side sheet: shows js/brief.js as text and sends it as a message.
import { st } from './state.js';
import { $, esc, hm } from './util.js';
import { briefing, briefText } from './brief.js';
import { linkNow, send } from './share.js';

let key = '';
export function renderBrief(force = false) {
  const el = $('brief'), k = [st.updated?.getTime(), st.obs?.newest, st.obs?.fetched, JSON.stringify(st.min)].join('|');
  if (!el || (!force && k === key && el.innerHTML)) return; // the briefing does not depend on the selected hour
  key = k;
  const b = briefing({ S: st.S, times: st.times, obs: st.obs, min: st.min });
  el.innerHTML = `<p class="head h-${b.tone}">${esc(b.headline)}</p>
    <div class="row"><span class="unit">נכתב אוטומטית ב-${hm(Date.now() / 1000)} מהתחזית ומהדיווחים. הסיכום מתייחס ל-24 השעות הקרובות.</span><button type="button" class="btn" id="bsend">שליחה בהודעה</button></div>` +
    b.sections.map(s => `<h4>${esc(s.h)}</h4>${s.lines.map(l => `<p>${esc(l)}</p>`).join('')}`).join('') +
    '<p class="disc-b">התדריך אוטומטי ואינו תחליף לתדריך מטאורולוגי רשמי ול-NOTAM.</p>';
  $('bsend').onclick = async () => {
    const r = await send({ title: 'תדריך מזג אוויר לטיסה', text: briefText(b), url: linkNow() });
    if (r !== 'shared' && $('bsend')) $('bsend').textContent = r === 'copied' ? 'הועתק, אפשר להדביק' : 'ההעתקה נכשלה';
  };
}
