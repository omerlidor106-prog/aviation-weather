// Airfield table (side sheet): one row per airfield for the selected hour, plus the latest real report.
import { st, actions } from './state.js';
import { $, esc, pad } from './util.js';
import { snap, windTxt, visHe } from './analysis.js';
import { ageMin } from './metar.js';

export function renderBoard() {
  const el = $('boardtbl');
  if (!st.loaded) { el.innerHTML = ''; return; }
  const rows = st.S.map((s, k) => {
    const x = snap(s, st.idx), r = x.rwy;
    const low = x.L[0];
    const o = st.obs && st.obs.stations[s.id] && st.obs.stations[s.id].latest;
    const age = o ? ageMin(o.time || o.obsT) : null;
    const obs = o && age != null && age <= 180
      ? `<span class="pill c-${o.cat.toLowerCase()}">${o.cat}</span><small>${age < 60 ? age + "'" : Math.floor(age / 60) + 'ש'}</small>`
      : '<span class="sub">—</span>';
    const rw = !r ? '—' : r.calm ? 'שקט' : `${esc(r.end)} <small>${r.tail ? 'גב ' + -r.head : 'צד ' + r.cross}${r.gustCross != null && r.gustCross > r.cross ? '/' + r.gustCross : ''}</small>`;
    const flags = [x.shear.turb ? 'TURB' : '', x.shear.llws ? 'WS' : '', x.ice ? 'ICE' : '', x.fog ? 'FG?' : ''].filter(Boolean).join(' ');
    return `<tr class="${st.point && st.point.k === k ? 'on' : ''}" data-k="${k}" tabindex="0" role="button">
      <td><b>${esc(s.he)}</b> <span class="code sub">${esc(s.id)}</span></td>
      <td><span class="pill c-${x.cat.toLowerCase()}">${x.cat}</span>${x.night ? '<span class="moon" title="לילה">☾</span>' : ''}</td>
      <td class="code">${windTxt(x.d, x.sp, x.g)}</td>
      <td class="hide-s">${visHe(x.vis)}</td>
      <td class="code">${x.ceil != null ? 'BKN' + pad(x.ceil / 100, 3) : low ? low.cov + pad(low.baseFt / 100, 3) : 'SKC'}</td>
      <td class="code hide-s">${rw}</td>
      <td class="code hide-s flags">${flags}</td>
      <td class="obs">${obs}</td></tr>`;
  }).join('');
  el.innerHTML = `<thead><tr><th>שדה</th><th>קטגוריה</th><th>רוח</th><th class="hide-s">ראות</th><th>עננים</th><th class="hide-s">מסלול · רוח</th><th class="hide-s">סיכונים</th><th>נצפה</th></tr></thead><tbody>${rows}</tbody>`;
  el.querySelectorAll('tbody tr').forEach(tr => {
    const go = () => { const s = st.S[+tr.dataset.k]; actions.openPoint(s.lat, s.lon, +tr.dataset.k, { fly: true }); };
    tr.onclick = go;
    tr.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
  });
}
