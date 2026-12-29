// Side sheets opened from the toolbar: the briefing, when to fly, the airfield table, warnings and significant weather,
// information (sources, keys, disclaimer), and the phone's menu of tools.
import { st, actions } from './state.js';
import { $ } from './util.js';
import { ic } from './icons.js';
import { renderBrief } from './briefsheet.js';
import { renderFly } from './flysheet.js';
import { renderBoard } from './board.js';
import { renderEvents } from './events.js';
import { openTrack } from './tracker.js';

const TITLES = { track: 'מעקב מטוס', brief: 'תדריך', fly: 'מתי לטוס', more: 'כלים', board: 'טבלת שדות', events: 'אזהרות ותופעות משמעותיות', info: 'על האתר' };

// Phone menu: [id, name, icon, what it does].
const MORE = [['track', 'מעקב מטוס', 'plane', () => actions.openSheet('track')], ['guide', 'מדריך למשתמש', 'guide', () => actions.startTour()], ['fly', 'מתי לטוס', 'fly', () => actions.openSheet('fly')], ['scene', 'תלת־ממד', 'cube', () => actions.toggleScene()], ['board', 'טבלת שדות', 'board', () => actions.openSheet('board')],
  ['events', 'אזהרות', 'events', () => actions.openSheet('events')], ['share', 'שיתוף', 'share', () => actions.share()], ['theme', 'צבעי יום ולילה', 'theme', () => actions.cycleTheme()], ['info', 'מידע', 'info', () => actions.openSheet('info')]];

const INFO = `
  <p class="disc-b">המידע מבוסס על מודלים ממוחשבים ועל דיווחים אוטומטיים. הוא לא תחליף לתדריך מטאורולוגי רשמי, ל-NOTAM ולשיקול הדעת של הטייס.</p>
  <p><button type="button" class="btn pri" id="infoguide">מדריך למשתמש על המסך</button></p>
  <h4>איך משתמשים</h4>
  <ul>
    <li>לחיצה בכל מקום במפה פותחת את "השמיים מעל הנקודה": שכבות העננים, רוח, ראות ותחזית ל-48 שעות.</li>
    <li>בצד ימין בוחרים שכבות. שכבות שמסומנות "בגובה" עוקבות אחרי סרגל הגובה.</li>
    <li>ב"תדריך" יש סיכום כתוב של היממה הקרובה, ואפשר לשלוח אותו בהודעה.</li>
    <li>ב"מתי לטוס" קובעים מינימום אישי ורואים אילו שעות עומדות בו בכל שדה.</li>
    <li>ב"נתיב טיסה" לוחצים על המפה קובעים שעות, גובה לכל קטע ומגבלות של המטוס, ומקבלים המלצה אם לטוס, חתך והשוואת גבהים.</li>
    <li>ב"מעקב מטוס" רואים מטוס אחד על המפה ומה מזג האוויר סביבו: לפי הטלפון, לפי מיקום שמזינים ביד, או לפי רשת מעקב כשהיא מחוברת. זה להתמצאות בלבד, לא לניווט ולא לשמירת מרחק ממטוסים אחרים.</li>
    <li>ב"תלת־ממד" העננים עומדים מעל הקרקע בגובה החזוי שלהם. הגבהים מוגדלים כדי שיהיה אפשר לראות אותם.</li>
    <li>כפתור השיתוף שולח קישור שפותח בדיוק את מה שרואים: שעה, גובה, שכבות ונתיב.</li>
    <li>מקלדת: חצים ימינה ושמאלה מחליפים שעה, חצים למעלה ולמטה מחליפים גובה, רווח מפעיל, Home חוזר לעכשיו, Esc סוגר.</li>
  </ul>
  <h4>מקורות</h4>
  <ul>
    <li>תחזית: Open-Meteo (CC BY 4.0), שילוב מודלים כמו ECMWF, GFS ו-ICON. רשת של 0.25° מתעדכנת ארבע פעמים ביום.</li>
    <li>אבק: CAMS דרך Open-Meteo.</li>
    <li>דיווחי METAR ו-TAF ואזהרות SIGMET: aviationweather.gov, כמה פעמים ביום. דיווחי METAR נקראים גם ישירות מ-Iowa Environmental Mesonet, ולכן הם טריים יותר מה-TAF ומהאזהרות.</li>
    <li>מכ"ם: RainViewer, כשהשירות זמין.</li>
    <li>מפה: Natural Earth, נתוני גובה Mapzen (Terrarium). כיווני מסלולים: OurAirports.</li>
  </ul>
  <h4>מה חשוב לדעת על הדיוק</h4>
  <ul>
    <li>גובה הבסיס והצמרות מחושב מהלחות ברמות הלחץ של המודל, ולכן הוא הערכה, עם טעות אפשרית של כאלף רגל ולפעמים יותר. בהשוואה לשנה של דיווחים, דרך החישוב של הבסיס הנמוך הייתה בטווח של 1,000 רגל מהמדידה בכ-70% עד 80% מהמקרים בנתב"ג ובחיפה, ובכמחצית מהם בראש פינה. בשדות עם דיווח, הבסיס הנמדד מוצג לצדו.</li>
    <li>סוג הענן הוא הערכה לפי גובה, כיסוי ואי יציבות.</li>
  </ul>
  <p><a href="classic/">לתצוגה הקודמת של האתר</a></p>`;

export function renderSheet() {
  const el = $('sheet'), n = st.sheet;
  el.classList.toggle('open', !!n);
  el.dataset.s = n || '';
  if (!n) { el.innerHTML = ''; return; }
  const body = n === 'board' ? '<div class="tblwrap"><table id="boardtbl" class="board"></table></div><p class="unit">לחיצה על שורה פותחת את השדה במפה. "נצפה" = הדיווח האמיתי האחרון.</p>'
    : n === 'events' ? '<div id="sigmets"></div><h4>ב-24 השעות הקרובות, לפי המודל</h4><div class="chips2" id="chips"></div><div id="evlist"></div>'
    : n === 'brief' ? '<div id="brief"></div>' : n === 'fly' ? '<div id="fly"></div>' : n === 'track' ? '<div id="track"></div>'
    : n === 'more' ? `<div class="tiles">${MORE.map(([id, he, icon]) => `<button type="button" class="tile" data-m="${id}">${ic(icon)}${he}</button>`).join('')}</div>`
    : INFO;
  el.innerHTML = `<div class="hd"><h3>${TITLES[n]}</h3><button type="button" class="x" id="shx" aria-label="סגירה">×</button></div>${body}`;
  $('shx').onclick = () => actions.openSheet(null);
  if (n === 'more') el.querySelectorAll('[data-m]').forEach(b => { b.onclick = () => MORE.find(m => m[0] === b.dataset.m)[3](); });
  if (n === 'info') $('infoguide').onclick = () => actions.startTour();
  if (n === 'track') openTrack();
  refreshSheet();
}

// Called on every render: keeps the open sheet in step with the selected hour.
export function refreshSheet() {
  if (!st.loaded) return;
  if (st.sheet === 'board') renderBoard();
  if (st.sheet === 'events') renderEvents();
  if (st.sheet === 'brief') renderBrief();
  if (st.sheet === 'fly') renderFly();
}
