// "Marking mode": numbered badges on every part of the screen, so changes can be
// requested by number ("in part 14, ..."). Turned on only by opening the site with ?marks=1.
// Keep the numbers stable: add new parts at the end, and never reuse a removed number.
// The same list is in docs/PARTS.md.

export const PARTS = [
  // header
  { n: 1, sel: 'header h1', name: 'כותרת האתר' },
  { n: 2, sel: '#meta', name: 'שעת העדכון' },
  { n: 3, sel: '#reload', name: 'כפתור "רענון עכשיו"' },
  { n: 4, sel: '.disc', name: 'פס האזהרה' },
  // time bar
  { n: 5, sel: '.timebar', left: true, name: 'סרגל הזמן (כולו)' },
  { n: 6, sel: '#tlabel', name: 'תצוגת השעה והתאריך' },
  { n: 7, sel: '#prev', name: 'כפתור שעה קודמת' },
  { n: 8, sel: '#slider', name: 'מחוון הזמן' },
  { n: 9, sel: '#next', name: 'כפתור שעה הבאה' },
  { n: 10, sel: '#play', name: 'כפתור "הפעלה"' },
  { n: 11, sel: '#nowb', name: 'כפתור "עכשיו"' },
  // map
  { n: 12, sel: '#mapwrap', left: true, name: 'המפה (כולה)' },
  { n: 13, sel: '.leaflet-control-zoom', name: 'כפתורי הגדלה והקטנה' },
  { n: 14, sel: '.mapctl [data-m=all]', name: 'כפתור "כל השכבות"' },
  { n: 15, sel: '.mapctl [data-m=low]', name: 'כפתור "עננים נמוכים"' },
  { n: 16, sel: '.mapctl [data-m=mid]', name: 'כפתור "בינוניים"' },
  { n: 17, sel: '.mapctl [data-m=high]', name: 'כפתור "גבוהים"' },
  { n: 18, sel: '#labels', name: 'כפתור "שמות שדות"' },
  { n: 19, sel: '.legend', name: 'המקרא' },
  { n: 20, sel: '.cloud-ov', name: 'שטח העננים על המפה' },
  { n: 21, sel: '.stw', name: 'סימון שדה תעופה על המפה' },
  { n: 22, sel: '.leaflet-control-attribution', name: 'קרדיט המפה' },
  // station panel
  { n: 23, sel: '#panel', left: true, name: 'חלונית השדה (כולה)' },
  { n: 24, sel: '#stpick', name: 'שם השדה (ובחירת שדה)' },
  { n: 25, sel: '#panel .pill', name: 'קטגוריית הטיסה' },
  { n: 26, sel: '#panel .model-metar', name: 'מחרוזת METAR מחושבת מהמודל' },
  { n: 27, sel: '#prof', name: 'פרופיל העננים (הגרף)' },
  { n: 28, sel: '#panel .facts', name: 'משבצות הנתונים' },
  { n: 29, sel: '#panel table', name: 'טבלת רוחות בגובה' },
  { n: 30, sel: '#strip', name: 'פס קטגוריות 48 שעות' },
  { n: 31, sel: '#panel .h-obs', name: 'דיווח אמיתי עכשיו (METAR)' },
  // significant weather
  { n: 32, sel: '#events h2', name: 'כותרת האזהרות והתופעות' },
  { n: 33, sel: '#chips', name: 'תגיות הסינון' },
  { n: 34, sel: '#evlist', name: 'רשימת התופעות' },
  { n: 35, sel: '#evlist .ev', name: 'שורת תופעה' },
  { n: 36, sel: 'footer', name: 'הכיתוב בתחתית הדף' },
  // added in the overhaul
  { n: 37, sel: '#board', left: true, name: 'לוח שדות (כולו)' },
  { n: 38, sel: '#boardtbl tbody tr', name: 'שורת שדה בלוח' },
  { n: 39, sel: '#ovstrip', name: 'פס סקירת 48 שעות (מתחת למחוון)' },
  { n: 40, sel: '#panel .rwy', name: 'מסלול מיטבי ורוח צד' },
  { n: 41, sel: '#panel .taf', name: 'תחזית TAF' },
  { n: 42, sel: '#panel .h-model', name: 'כותרת תחזית המודל לשעה' },
  { n: 43, sel: '#panel .agree', name: 'השוואת מודלים' },
  { n: 44, sel: '#panel .mrow', name: 'פסי עננות לפי מודל' },
  { n: 45, sel: '#sigmets', name: 'SIGMET פעילים' },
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
      const box = el.closest && el.closest('#panel, #mapwrap');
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
