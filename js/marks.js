// "Marking mode": numbered badges on every part of the screen, so changes can be
// requested by number ("in part 14, ..."). Turned on only by opening the site with ?marks=1.
// Keep the numbers stable: add new parts at the end, and never reuse a removed number.
// The same list is in docs/PARTS.md.

// Parts 1–45 belonged to the earlier layout (kept in classic/) and are not reused.
export const PARTS = [
  // כותרת וכלים
  { n: 46, sel: '.brand', name: 'כותרת האתר' },
  { n: 47, sel: '#meta', name: 'זמני העדכון (דיווחים ותחזית)' },
  { n: 48, sel: '#tools', name: 'סרגל הכלים (כולו)' },
  { n: 49, sel: '.search', name: 'חיפוש שדה או מקום' },
  { n: 50, sel: '#tRoute', name: 'כפתור "נתיב טיסה"' },
  { n: 51, sel: '#tBoard', name: 'כפתור "טבלת שדות"' },
  { n: 52, sel: '#tEvents', name: 'כפתור "אזהרות ותופעות"' },
  { n: 53, sel: '#tTheme', name: 'כפתור ערכת צבעים (יום/לילה)' },
  { n: 54, sel: '#tInfo', name: 'כפתור מידע' },
  // שכבות
  { n: 55, sel: '#layers', left: true, name: 'חלונית השכבות (כולה)' },
  { n: 56, sel: '#layers .lr', name: 'שורת שכבה עם מתג' },
  { n: 57, sel: '#layers .seg', name: 'בחירת אפשרות בתוך שכבה' },
  { n: 58, sel: '#layers .lg', name: 'מקרא צבעים של שכבה' },
  { n: 59, sel: '#layers .op', name: 'מחוון שקיפות' },
  // גובה וזמן
  { n: 60, sel: '#tape', name: 'סרגל הגובה' },
  { n: 61, sel: '#tread', name: 'הגובה הנבחר' },
  { n: 62, sel: '#time', left: true, name: 'סרגל הזמן (כולו)' },
  { n: 63, sel: '#tlabel', name: 'השעה הנבחרת' },
  { n: 64, sel: '#ovstrip', name: 'פס קטגוריות הטיסה לכל שעה' },
  { n: 65, sel: '#nights', name: 'סימון שעות הלילה' },
  { n: 66, sel: '#time .ctrl', name: 'כפתורי הזמן (קודם, הפעלה, הבא, עכשיו)' },
  // המפה
  { n: 67, sel: '#map', left: true, name: 'המפה (כולה)' },
  { n: 68, sel: '.wx-img', name: 'שכבת צבע על המפה (למשל עננים)' },
  { n: 69, sel: '.ty-lbl', name: 'תווית גבהים בתוך גוש ענן' },
  { n: 70, sel: '.sw-lbl', name: 'אזור סופות רעמים (CB)' },
  { n: 71, sel: '.barb', name: 'חץ רוח' },
  { n: 72, sel: '.fm i', name: 'סימון שדה תעופה' },
  { n: 73, sel: '.sig-lbl', name: 'אזהרת SIGMET על המפה' },
  { n: 74, sel: '.city', name: 'שם עיר' },
  { n: 75, sel: '.leaflet-control-attribution', name: 'קרדיט המפה' },
  // השמיים מעל נקודה
  { n: 76, sel: '#col', left: true, name: 'חלונית "השמיים מעל" (כולה)' },
  { n: 77, sel: '#col .obs', name: 'דיווח אמיתי ותחזית שדה (METAR, TAF)' },
  { n: 78, sel: '#col .kv', name: 'ערכים עיקריים (תקרה, ראות, רוח, מפלס האפס)' },
  { n: 79, sel: '#col .cl', name: 'טבלת שכבות העננים' },
  { n: 80, sel: '#col .agree', name: 'הסכמה בין המודלים' },
  { n: 81, sel: '#mg', name: 'גרף 48 השעות (גובה מול זמן)' },
  // נתיב ותצוגות צד
  { n: 82, sel: '#xs', left: true, name: 'חלונית הנתיב (כולה)' },
  { n: 83, sel: '#xs .sum', name: 'סיכום הנתיב' },
  { n: 84, sel: '#xsv', name: 'חתך הגובה לאורך הנתיב' },
  { n: 85, sel: '#sheet', left: true, name: 'חלונית צד: טבלת שדות, אזהרות או מידע' },
  // טלפון
  { n: 86, sel: '#lchips', name: 'שורת השכבות בטלפון' },
  { n: 87, sel: '#lsheet', name: 'חלונית השכבות בטלפון' },
  { n: 88, sel: '.mbtns', name: 'כפתורי הכותרת בטלפון' },
  { n: 89, sel: '#status', name: 'הודעת מצב (טעינה או תקלה)' },
  // תדריך, מתי לטוס, נתיב, תלת־ממד
  { n: 90, sel: '#tBrief', name: 'כפתור "תדריך"' },
  { n: 91, sel: '#tFly', name: 'כפתור "מתי לטוס"' },
  { n: 92, sel: '#tScene', name: 'כפתור "תלת־ממד"' },
  { n: 93, sel: '#tShare', name: 'כפתור שיתוף' },
  { n: 94, sel: '#brief', name: 'התדריך הכתוב' },
  { n: 95, sel: '#fly .mins', name: 'המינימום האישי' },
  { n: 96, sel: '#fly .fgrid', name: 'לוח השעות של "מתי לטוס"' },
  { n: 97, sel: '#fly .fwin', name: 'החלון הארוך ביותר בכל שדה' },
  { n: 98, sel: '#xs .dep', name: 'שעות יציאה בנתיב' },
  { n: 99, sel: '#xs .altc', name: 'השוואת גבהים בנתיב' },
  { n: 100, sel: '#scenecv', name: 'תצוגת התלת־ממד' },
  { n: 101, sel: '#scenebar', name: 'כפתורי התלת־ממד' },
  { n: 102, sel: '.flow', name: 'רוח זורמת על המפה' },
  { n: 103, sel: '#col .tafhe', name: 'תחזית השדה במילים' },
  // נתיב: זמנים, גבהים ומגבלות; מדריך
  { n: 104, sel: '#layers [data-c2]', name: 'צבע העננים (כיסוי, גובה בסיס, גובה צמרות)' },
  { n: 105, sel: '#xs .rctl', name: 'שעות, גובה ומהירות בנתיב' },
  { n: 106, sel: '#xs .legs', name: 'הזמן בכל נקודה והגובה בכל קטע' },
  { n: 107, sel: '#xs .verdict', name: 'ההמלצה אם לטוס' },
  { n: 108, sel: '#craft', name: 'מגבלות המטוס והטייס' },
  { n: 109, sel: '#tGuide', name: 'כפתור "מדריך למשתמש"' },
  { n: 110, sel: '#tour .tcard', name: 'כרטיס המדריך' },
  // מעקב מטוס
  { n: 111, sel: '#tTrack', name: 'כפתור "מעקב מטוס"' },
  { n: 112, sel: '#track', name: 'חלונית המעקב (כולה)' },
  { n: 113, sel: '.ac', name: 'המטוס על המפה' },
  { n: 114, sel: '#tkbar', name: 'שורת המצב וההתראות של המעקב' },
  { n: 115, sel: '#tkman', name: 'הזנת מיקום ידני' },
  { n: 116, sel: '#ckey', name: 'מקרא העננים וכפתור הצבע שעל המפה' },
  { n: 117, sel: '#colMore', name: 'כפתור כל הפרטים בחלונית השמיים מעל' },
];

export const marksRequested = () => new URLSearchParams(location.search).has('marks');

export function initMarks() {
  const layer = document.createElement('div');
  layer.id = 'marks-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  const badges = PARTS.map(p => {
    const b = document.createElement('span');
    b.className = 'mark';
    b.textContent = p.n;
    b.title = p.name;
    layer.appendChild(b);
    return b;
  });

  const box = document.createElement('div');
  box.id = 'marks-box';
  box.innerHTML = `<div class="mb-hd"><b>מצב סימון</b><button type="button" id="mb-list">רשימה</button><a href="${location.pathname}">יציאה</a></div>
    <ol id="mb-items" hidden>${PARTS.map(p => `<li value="${p.n}">${p.name}</li>`).join('')}</ol>`;
  document.body.appendChild(box);
  box.querySelector('#mb-list').onclick = () => { const l = box.querySelector('#mb-items'); l.hidden = !l.hidden; };

  // Badges sit at the top-right corner of each part (the start corner in Hebrew).
  const place = () => {
    PARTS.forEach((p, k) => {
      const el = typeof p.sel === 'function' ? p.sel() : document.querySelector(p.sel), b = badges[k];
      const r = el && el.getBoundingClientRect();
      if (!r || (!r.width && !r.height)) { b.hidden = true; return; }
      // Inside the map or the scrolling panel, show the badge only while its corner is in view there.
      const box = el.closest && el.closest('#col, #sheet, #layers, #lsheet, #map');
      let top = r.top, right = p.left ? r.left + 16 : r.right; // whole areas: badge on the left corner
      if (box && box !== el) {
        const c = box.getBoundingClientRect();
        if (r.bottom < c.top || r.top > c.bottom - 10 || r.right < c.left || r.left > c.right) { b.hidden = true; return; }
        top = Math.max(top, c.top); right = Math.min(right, c.right);
      }
      if (box === el) { top = Math.max(top, 0);
      }
      b.hidden = false;
      b.style.top = Math.max(0, top + scrollY - 6) + 'px';
      b.style.left = Math.max(2, Math.min(right, document.documentElement.clientWidth - 12) + scrollX - 16) + 'px';
    });
  };
  let queued = false;
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; place(); }); } };
  addEventListener('scroll', later, { passive: true, capture: true }); // also catches the panel and map scrolling
  addEventListener('resize', later);
  new MutationObserver(ms => { if (ms.some(m => !layer.contains(m.target) && !box.contains(m.target))) later(); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
  later();
}
