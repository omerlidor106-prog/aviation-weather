// METAR and TAF in plain Hebrew. Pure text building from the decoder in metar.js.
import { parseMetar, tafLines, obsTime } from './metar.js';
import { visHe } from './analysis.js';
import { hm, dayWord } from './util.js';

const COV = { FEW: 'מעט עננים', SCT: 'עננים מפוזרים', BKN: 'עננות שבורה', OVC: 'מעונן לגמרי' };
const WX = { TS: 'סופת רעמים', RA: 'גשם', DZ: 'טפטוף', SN: 'שלג', GR: 'ברד', GS: 'ברד קטן', FG: 'ערפל', BR: 'אד', HZ: 'אובך', DU: 'אבק', SA: 'חול', FU: 'עשן', SQ: 'פרצי רוח', SS: 'סופת חול', DS: 'סופת אבק', PL: 'כדורי קרח', PO: 'שדוני אבק', VA: 'אפר געשי', FC: 'נד מים או טורנדו' };

export function wxHe(g) {
  if (g === 'NSW') return 'סוף התופעות';
  const m = g.match(/^(\+|-|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?((?:[A-Z]{2})*)$/);
  if (!m) return g;
  const parts = (m[3].match(/../g) || []).map(c => WX[c] || c);
  let t = m[2] === 'TS' ? ['סופת רעמים', ...parts].join(' עם ') : parts.join(' ו');
  if (m[2] === 'SH') t = 'ממטרי ' + t;
  if (m[2] === 'FZ') t += ' קופא';
  if (m[2] === 'MI' || m[2] === 'BC' || m[2] === 'PR') t += m[2] === 'MI' ? ' רדוד' : ' חלקי';
  if (m[2] === 'BL' || m[2] === 'DR') t += ' ברוח';
  return t + (m[1] === '+' ? ' בעוצמה חזקה' : m[1] === '-' ? ' בעוצמה קלה' : m[1] === 'VC' ? ' בסביבה' : '');
}

const windHe = w => !w ? '' : w.spd === 0 ? 'רוח שקטה' : `רוח ${w.spd} קשר ${w.dir == null ? 'מכיוון משתנה' : `מכיוון ${String(w.dir).padStart(3, '0')}°`}${w.gust ? `, משבים ${w.gust} קשר` : ''}`;
const cloudHe = c => `${COV[c.cov]} ב-${c.baseFt.toLocaleString('en')} רגל${c.type ? ` (${c.type})` : ''}`;

// One sentence for a decoded report (or one TAF group).
export function reportHe(o, { temp = true } = {}) {
  const p = [windHe(o.wind)];
  if (o.cavok) p.push('ראות מעל 10 ק"מ, בלי עננים נמוכים ובלי תופעות');
  else {
    if (o.visM != null) p.push(`ראות ${visHe(o.visM)}`);
    p.push(...o.wx.map(wxHe), ...o.clouds.map(cloudHe));
    if (o.vvFt != null) p.push(`שמיים מוסתרים, ראות אנכית ${o.vvFt.toLocaleString('en')} רגל`);
  }
  if (temp && o.t != null) p.push(`טמפרטורה ${o.t}°`);
  return p.filter(Boolean).join(', ');
}

// TAF -> [{ kind, from, to, when, txt, o }], one entry per change group.
export function tafHe(raw) {
  return tafLines(raw).map(line => {
    const fm = line.match(/^FM(\d{2})(\d{2})(\d{2})/), per = line.match(/\b(\d{2})(\d{2})\/(\d{2})(\d{2})\b/), prob = line.match(/^PROB(\d{2})/);
    const from = fm ? obsTime(fm[1], fm[2], fm[3]) : per ? obsTime(per[1], per[2], 0) : null, to = per ? obsTime(per[3], per[4], 0) : null;
    const tempo = /^(PROB\d{2} )?TEMPO/.test(line), becmg = line.startsWith('BECMG');
    const body = line.replace(/^(TAF( AMD| COR)?|TEMPO|BECMG|PROB\d{2}( TEMPO)?|FM\d{6})\b/, '').replace(/\b\d{4}\/\d{4}\b/, ' ').replace(/\b\d{6}Z\b/, ' ');
    const o = parseMetar(body);
    const kind = fm ? 'החל' : becmg ? 'משתנה' : tempo ? 'לפרקים' : 'בסיס';
    const when = from == null ? '' : to == null ? `${dayWord(from)} ${hm(from)}` : `${dayWord(from)} ${hm(from)}–${hm(to)}`;
    return { kind: prob ? `סיכוי ${prob[1]}%${tempo ? ', לפרקים' : ''}` : kind, from, to, when, txt: reportHe(o, { temp: false }), o };
  }).filter(g => g.txt);
}
