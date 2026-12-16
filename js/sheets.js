// Side sheets opened from the toolbar: the airfield table, warnings and significant weather,
// and information (sources, keys, disclaimer).
import { st, actions } from './state.js';
import { $ } from './util.js';
import { renderBoard } from './board.js';
import { renderEvents } from './events.js';

const TITLES = { board: 'טבלת שדות', events: 'אזהרות ותופעות משמעותיות', info: 'על האתר' };

const INFO = `
  <p class="disc-b">המידע מבוסס על מודלים ממוחשבים ועל דיווחים אוטומטיים. הוא לא תחליף לתדריך מטאורולוגי רשמי, ל-NOTAM ולשיקול הדעת של הטייס.</p>
  <h4>איך משתמשים</h4>
  <ul>
    <li>לחיצה בכל מקום במפה פותחת את "השמיים מעל הנקודה": שכבות העננים, רוח, ראות ותחזית ל-48 שעות.</li>
    <li>בצד ימין בוחרים שכבות. שכבות שמסומנות "בגובה" עוקבות אחרי סרגל הגובה.</li>
    <li>מקלדת: חצים ימינה ושמאלה מחליפים שעה, חצים למעלה ולמטה מחליפים גובה, רווח מפעיל, Home חוזר לעכשיו, Esc סוגר.</li>
  </ul>
  <h4>מקורות</h4>
  <ul>
    <li>תחזית: Open-Meteo (CC BY 4.0), שילוב מודלים כמו ECMWF, GFS ו-ICON. רשת של 0.25° מתעדכנת ארבע פעמים ביום.</li>
    <li>אבק: CAMS דרך Open-Meteo.</li>
    <li>דיווחי METAR ו-TAF ואזהרות SIGMET: aviationweather.gov, מתעדכנים כל רבע שעה.</li>
    <li>מכ"ם: RainViewer, כשהשירות זמין.</li>
    <li>מפה: Natural Earth, נתוני גובה Mapzen (Terrarium). כיווני מסלולים: OurAirports.</li>
  </ul>
  <h4>מה חשוב לדעת על הדיוק</h4>
  <ul>
    <li>גובה הבסיס והצמרות מחושב מהלחות ברמות הלחץ של המודל, ולכן מדויק בערך לרמה אחת (כמה מאות עד אלף רגל). בשדות עם דיווח, הבסיס הנמדד מוצג לצדו.</li>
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
    : INFO;
  el.innerHTML = `<div class="hd"><h3>${TITLES[n]}</h3><button type="button" class="x" id="shx" aria-label="סגירה">×</button></div>${body}`;
  $('shx').onclick = () => actions.openSheet(null);
  refreshSheet();
}

// Called on every render: keeps the open sheet in step with the selected hour.
export function refreshSheet() {
  if (!st.loaded) return;
  if (st.sheet === 'board') renderBoard();
  if (st.sheet === 'events') renderEvents();
}
