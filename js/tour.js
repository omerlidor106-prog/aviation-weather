// The user guide that runs on top of the real screen: each step lights up one part, explains it,
// and can be skipped or jumped to from a list. Steps open the panes they talk about, and the
// screen goes back to how it was at the end.
import { STATIONS, ROUTE } from './config.js';
import { st, actions } from './state.js';
import { $, store } from './util.js';
import { openRoute } from './route.js';

const mobile = () => innerWidth <= 700;
const sheet = n => () => { if (st.sheet !== n) actions.openSheet(n); };
const phoneLayers = () => { if (mobile() && !$('lsheet').classList.contains('open')) $('chipAll')?.click(); };
const point = () => { const k = STATIONS.findIndex(s => s.id === 'LLBG'); if (st.point?.k !== k) actions.openPoint(STATIONS[k].lat, STATIONS[k].lon, k, { full: true }); };
let demo = false; // the route on screen is only the guide's example
async function route() {
  if (st.route?.pts.length > 1) return;
  const at = id => { const s = STATIONS.find(x => x.id === id); return [s.lat, s.lon, id]; };
  demo = !st.route;
  await openRoute({ pts: [at('LLHA'), at('LLBS')], tas: ROUTE.tasKt, alt: ROUTE.altFt });
}

// [part on a computer, part on a phone (or null: not there), title, text, what to open]
const STEPS = [
  ['#map', '#map', 'המפה', 'לחיצה על כל נקודה פותחת חלונית קטנה עם השמיים שמעליה, וכפתור בתוכה מציג את כל הפרטים. אפשר לגרור ולהגדיל. עיגול כפול ליד שדה תעופה אומר שיש ממנו דיווח אמיתי מהשעה האחרונה.'],
  ['#meta', '#meta', 'כמה המידע טרי', 'כאן רואים לפני כמה זמן הגיע הדיווח האחרון ומאיזו שעה התחזית. נקודה כתומה מסמנת דיווחים ישנים.'],
  ['#layers', '#lsheet', 'השכבות', 'כאן בוחרים מה לראות: עננים, סופות, רוח, קרח, ראות ועוד. כל מתג מוסיף שכבה למפה, ומתחתיו מופיעות האפשרויות שלה.', phoneLayers],
  ['.sub[data-sub=clouds]', '.sub[data-sub=clouds]', 'תצוגת העננים', 'בשורה הראשונה בוחרים אילו עננים להציג. בשורה השנייה בוחרים מה הצבע מראה: כמה שמיים מכוסים, או כמה נמוך הבסיס. עננים נמוכים מצוירים במילוי מלא, בינוניים בקווים וגבוהים בנקודות, ולכן רואים גם שתי שכבות זו מעל זו. התווית מפרטת כל שכבה: סוג, בסיס עד צמרות וכיסוי.', () => { if (!st.on.has('clouds')) { st.on.add('clouds'); actions.renderLayers(); actions.drawMap(); } phoneLayers(); }],
  ['#tape', '#tape', 'סרגל הגובה', 'הגובה שנבחר כאן קובע מה רואים בשכבות שתלויות בגובה, כמו עננים, רוח וקרח. אפשר גם עם החצים למעלה ולמטה במקלדת.'],
  ['#time', '#time', 'סרגל הזמן', 'גוררים כדי לעבור על 48 השעות הקרובות. הצבעים מראים את תנאי הטיסה בכל שעה: ירוק טוב, כחול בינוני, אדום וסגול גרוע. כפתור ההפעלה מריץ את התחזית.'],
  ['#col', '#col', 'השמיים מעל נקודה', 'כאן מופיעים שכבות העננים בנקודה, תקרה, ראות ורוח, הדיווח האמיתי אם יש, עד כמה המודלים מסכימים, וגרף של 48 שעות.', point],
  ['#xs .rctl', '#xs .rctl', 'נתיב טיסה: שעות וגובה', 'לוחצים על המפה כדי להוסיף נקודות. כאן קובעים יום ושעת יציאה, או שעת נחיתה והיציאה מחושבת לפיה, וגם גובה ומהירות.', route],
  ['#xs .legs', '#xs .legs', 'גובה לכל קטע', 'ליד כל נקודה מופיעה שעת ההגעה אליה, ובין הנקודות אפשר לקבוע גובה אחר לכל קטע.', route],
  ['#xs .verdict', '#xs .verdict', 'לטוס או לא', 'ההמלצה משווה את התחזית לאורך הדרך למגבלות שסימנת, ומסבירה מה חורג. ההחלטה עצמה תמיד של הטייס.', route],
  ['#craft', '#craft', 'מגבלות המטוס והטייס', 'לכל מגבלה יש מתג: מדליקים רק מה שרלוונטי למטוס ולרישיון שלך, וקובעים את הערך. ההגדרות נשמרות במכשיר הזה.', async () => { await route(); if ($('craft')) $('craft').open = true; }],
  ['#xsv', '#xsv', 'חתך לאורך הדרך', 'הקו הוא מסלול הטיסה, כולל טיפוס והנמכה. מסביבו רואים את העננים, הקרקע, מפלס האפס ואזורי קרח.', route],
  ['#sheet', '#sheet', 'מעקב מטוס', 'מטוס אחד על המפה ומזג האוויר סביבו. המיקום מגיע מהטלפון, מהזנה ידנית או מרשת מעקב. כשהמיקום ישן או קופץ בצורה לא הגיונית מופיעה התראה.', sheet('track')],
  ['#sheet', '#sheet', 'תדריך', 'סיכום כתוב של היממה הקרובה, שאפשר גם לשלוח בהודעה.', sheet('brief')],
  ['#sheet', '#sheet', 'מתי לטוס', 'קובעים מינימום אישי, ורואים באילו שעות כל שדה עומד בו.', sheet('fly')],
  ['#sheet', '#sheet', 'טבלת שדות', 'כל שדות התעופה זה מתחת לזה בשעה שנבחרה. לחיצה על שורה פותחת את השדה במפה.', sheet('board')],
  ['#sheet', '#sheet', 'אזהרות', 'אזהרות רשמיות לטייסים שבתוקף, ותופעות משמעותיות שהמודל צופה.', sheet('events')],
  ['#tScene', '[data-m=scene]', 'תלת־ממד', 'העננים עומדים מעל הקרקע בגובה החזוי שלהם, ואפשר לסובב ולהגדיל.', () => { if (mobile()) sheet('more')(); }],
  ['#tShare', '[data-m=share]', 'שיתוף', 'שולח קישור שפותח בדיוק את מה שרואים עכשיו: שעה, גובה, שכבות ונתיב.', () => { if (mobile()) sheet('more')(); }],
  ['#tGuide', '[data-m=guide]', 'המדריך תמיד כאן', 'אפשר לחזור למדריך בכל רגע מהכפתור הזה.', () => { if (mobile()) sheet('more')(); }],
];

let at = -1, box = null, before = null, turn = 0;
export const tourOpen = () => at >= 0;

export function startTour(n = 0) {
  if (tourOpen() || !st.loaded) return;
  $('offer')?.remove();
  store.set('toured', true);
  if (st.scene) actions.toggleScene();
  before = { focus: document.activeElement, clouds: st.on.has('clouds') };
  if (st.sheet) actions.openSheet(null);
  box = document.createElement('div');
  box.id = 'tour';
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'ttitle');
  box.innerHTML = `<div class="spot"></div><div class="tcard"><h3 id="ttitle"></h3><p id="ttext"></p>
    <div class="tnav"><button type="button" class="btn pri" id="tnext"></button><button type="button" class="btn" id="tprev">הקודם</button><button type="button" class="x" id="tend">סיום</button></div>
    <select id="tjump" aria-label="מעבר לחלק מסוים">${STEPS.map((s, k) => `<option value="${k}">שלב ${k + 1} מתוך ${STEPS.length}: ${s[2]}</option>`).join('')}</select></div>`;
  document.body.appendChild(box);
  $('tnext').onclick = () => go(at + 1);
  $('tprev').onclick = () => go(at - 1);
  $('tend').onclick = endTour;
  $('tjump').onchange = e => go(+e.target.value);
  document.addEventListener('keydown', keys, true);
  addEventListener('resize', place);
  go(n).then(() => $('tnext')?.focus());
}

function keys(e) {
  if (e.key === 'Escape') endTour();
  else if (e.key === 'Tab') {
    // Focus stays inside the guide.
    const f = [...box.querySelectorAll('button:not(:disabled),select')], i = f.indexOf(document.activeElement);
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  } else if (e.target.id !== 'tjump' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) go(at + (e.key === 'ArrowLeft' ? 1 : -1));
  else return;
  e.preventDefault(); e.stopPropagation();
}

const isRoute = s => s[1].startsWith('#xs') || s[1] === '#craft';
// Closes what the last step opened and this one does not need.
function tidy(s) {
  if (!isRoute(s) && demo && st.route) { demo = false; actions.toggleRoute(); }
  if (s[1] !== '#col' && st.point) actions.closePoint();
  if (s[1] !== '#sheet' && !(mobile() && s[1].startsWith('[data-m')) && st.sheet) actions.openSheet(null);
  if (s[1] !== '#lsheet' && s[1] !== '.sub[data-sub=clouds]') $('lsheet').classList.remove('open');
}

async function go(n) {
  if (n >= STEPS.length) { endTour(); return; }
  if (n < 0) return;
  at = n;
  const mine = ++turn, s = STEPS[n];
  tidy(s);
  await s[4]?.();
  if (mine !== turn || !tourOpen()) return;
  $('ttitle').textContent = s[2]; $('ttext').textContent = s[3];
  $('tnext').textContent = n === STEPS.length - 1 ? 'סיום' : 'הבא'; $('tprev').disabled = n === 0; $('tjump').value = n;
  part()?.scrollIntoView({ block: 'nearest' });
  place();
  setTimeout(() => { if (mine === turn && tourOpen()) place(); }, 450); // panes that fill in late
}

// The visible element this step is about (the phone and computer panes both hold a layers list).
const part = () => [...document.querySelectorAll(STEPS[at][mobile() ? 1 : 0])].find(e => e.getClientRects().length);

function place() {
  const el = part(), spot = box.querySelector('.spot'), card = box.querySelector('.tcard'), W = innerWidth, H = innerHeight, m = 10;
  const r = el?.getBoundingClientRect(), whole = !r || (r.width > W * 0.9 && r.height > H * 0.9);
  const b = whole ? { l: m, t: m, r: W - m, b: H - m } : { l: Math.max(4, r.left - 6), t: Math.max(4, r.top - 6), r: Math.min(W - 4, r.right + 6), b: Math.min(H - 4, r.bottom + 6) };
  Object.assign(spot.style, { left: b.l + 'px', top: b.t + 'px', width: b.r - b.l + 'px', height: b.b - b.t + 'px' });
  const w = card.offsetWidth, h = card.offsetHeight, cx = Math.max(m, Math.min(W - w - m, (b.l + b.r - w) / 2)), cy = Math.max(m, Math.min(H - h - m, (b.t + b.b - h) / 2));
  // Beside the part where there is room: below, above, left, right; otherwise over its emptier end.
  const [x, y] = whole ? [(W - w) / 2, (H - h) / 2] : b.b + h + 2 * m < H ? [cx, b.b + m] : b.t - h - m > m ? [cx, b.t - h - m] : b.l - w - m > m ? [b.l - w - m, cy] : b.r + w + 2 * m < W ? [b.r + m, cy] : [cx, H - h - m];
  card.style.left = x + 'px'; card.style.top = y + 'px';
}

function endTour() {
  if (!tourOpen()) return;
  tidy(['', '']);
  if (!before.clouds && st.on.delete('clouds')) { actions.renderLayers(); actions.drawMap(); }
  at = -1; turn++;
  document.removeEventListener('keydown', keys, true);
  removeEventListener('resize', place);
  box.remove(); box = null;
  (before.focus?.isConnected ? before.focus : $('tGuide'))?.focus?.();
}

// Once, on the first visit: a small line that offers the guide.
export function offerTour() {
  if (store.get('toured', false) || $('offer')) return;
  const o = document.createElement('div');
  o.id = 'offer'; o.className = 'pane offer';
  o.innerHTML = '<span>פעם ראשונה כאן? מדריך קצר עובר על כל חלקי המסך.</span><button type="button" class="btn pri">התחלה</button><button type="button" class="btn">לא עכשיו</button>';
  document.body.appendChild(o);
  const [yes, no] = o.querySelectorAll('button');
  yes.onclick = () => startTour();
  no.onclick = () => { store.set('toured', true); o.remove(); };
}
