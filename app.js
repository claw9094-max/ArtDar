/* ArtDar Robot — v4 · projects-first, posts separate. Offline single-file app. */
'use strict';

const DB_KEY = 'bashmohandes.db.v1';   /* unchanged: data already on his phone keeps working */
const APP_VERSION = '4.1';

/* ---------- Google Drive (Stage 3) ----------
   كل إعدادات جوجل هنا وبس. حط الـ OAuth Client ID جوه clientId
   وباقي التطبيق هيشتغل من غير أي تغيير. لو فاضي، التطبيق بيشتغل
   في وضع تجريبي (بيتظاهر إنه رفع) عشان نقدر نختبر الواجهة. */
const GD = {
  clientId: '122158570686-kddk6jpomfhvdat4jpacvida00of3vq1.apps.googleusercontent.com',
  scope: 'https://www.googleapis.com/auth/drive.file',
  appFolder: 'ArtDar Robot'
};

const P_STATUS = [
  { id:'design', label:'تصميم',  cls:'design', hint:'شغال على التصميم والرندرات' },
  { id:'exec',   label:'تنفيذ',  cls:'exec',   hint:'التنفيذ جارٍ في الموقع' },
  { id:'done',   label:'تسليم',  cls:'done',   hint:'المشروع خلص واتسلم' },
];
const T_STATUS = [
  { id:'idea',      label:'فكرة',   cls:'idea',      hint:'لسه فكرة في دماغك' },
  { id:'shooting',  label:'بيتصور', cls:'shooting',  hint:'بتجمع الصور أو بتصور' },
  { id:'ready',     label:'جاهز',   cls:'ready',     hint:'الكابشن والصور جاهزين' },
  { id:'published', label:'اتنشر',  cls:'published', hint:'نزل على الصفحة' },
  /* «مجدول» was already written into records by older builds and by other devices, and the
     board only knew four stages: those posts landed in no column and no count */
  { id:'scheduled', label:'مجدول',  cls:'scheduled', hint:'محدد له ميعاد ومستني النشر' },
];
const FORMATS = [
  { id:'reel',     label:'ريل',     icon:'video' },
  { id:'carousel', label:'كاروسيل', icon:'image' },
  { id:'post',     label:'بوست',    icon:'image' },
  { id:'story',    label:'ستوري',   icon:'camera' },
];
const M_KINDS = [
  { id:'plan',   label:'لوحات تنفيذية', short:'لوحات', icon:'plan', hint:'مقاسات ورسومات' },
  { id:'render', label:'رندر',      icon:'image',  hint:'تصميم ثلاثي الأبعاد' },
  { id:'site',   label:'صور الموقع', icon:'camera', hint:'تنفيذ وتشطيبات' },
  { id:'video',  label:'فيديو',     icon:'video',  hint:'فيديوهات الموقع' },
];

const ICONS = {
  home:'<path d="M3.5 10.6 12 3.8l8.5 6.8V20a1 1 0 0 1-1 1h-4.6v-6.4H9.1V21H4.5a1 1 0 0 1-1-1z"/>',
  folder:'<path d="M3.5 7.5a2 2 0 0 1 2-2h3.2l1.7 2h7.1a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2z"/>',
  calendar:'<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3.2v3.4M16 3.2v3.4M3.5 10h17"/>',
  settings:'<path d="M4 7h8M16.5 7H20M4 12h3M11 12h9M4 17h8M16.5 17H20"/><circle cx="14" cy="7" r="2.1"/><circle cx="9" cy="12" r="2.1"/><circle cx="14" cy="17" r="2.1"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  back:'<path d="M9 5l7 7-7 7"/>',
  fwd:'<path d="M15 5l-7 7 7 7"/>',
  search:'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.6 4.6"/>',
  image:'<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="8.6" cy="9.6" r="1.5"/><path d="M4.5 17.2l4.7-4.7 3.3 3.3 3-3 4 4"/>',
  plan:'<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M10 9.5v10"/>',
  video:'<rect x="3.5" y="6" width="17" height="12" rx="2.5"/><path d="M10.4 9.9l4.2 2.6-4.2 2.6z"/>',
  camera:'<path d="M4 8.6h3l1.6-2.1h6.8L17 8.6h3v10.4H4z"/><circle cx="12" cy="13.4" r="3.1"/>',
  check:'<path d="M5 12.6l4.5 4.4L19 7.4"/>',
  trash:'<path d="M4.5 7.5h15M9.5 7.5V5.4h5v2.1M6.6 7.5l.8 12.1h9.2l.8-12.1"/>',
  copy:'<rect x="9" y="9" width="11" height="11" rx="2.4"/><path d="M15 9V6.6a2.2 2.2 0 0 0-2.2-2.2H6.6A2.2 2.2 0 0 0 4.4 6.6v6.2A2.2 2.2 0 0 0 6.6 15H9"/>',
  eye:'<path d="M2.6 12S6.2 5.6 12 5.6 21.4 12 21.4 12 17.8 18.4 12 18.4 2.6 12 2.6 12z"/><circle cx="12" cy="12" r="2.9"/>',
  help:'<circle cx="12" cy="12" r="8.6"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.4c-.8.4-1.2 1-1.2 1.8v.4"/><circle cx="12" cy="17.2" r=".9" fill="currentColor" stroke="none"/>',
  close:'<path d="M6 6l12 12M18 6L6 18"/>',
  logout:'<path d="M14 4.5h3.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14"/><path d="M10 8l-4 4 4 4M6 12h9.5"/>',
  sparkle:'<path d="M12 3.6l1.9 5.3 5.3 1.9-5.3 1.9L12 18l-1.9-5.3L4.8 10.8l5.3-1.9z"/>',
  edit:'<path d="M4.5 19.5h4L19 9a2.1 2.1 0 0 0-3-3L5.5 16.5z"/><path d="M14.5 6.5l3 3"/>',
  upload:'<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5"/><path d="M4.5 15v3.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V15"/>',
  download:'<path d="M12 4.5v11M7.5 11l4.5 4.5 4.5-4.5"/><path d="M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/>',
  dots:'<circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  reset:'<path d="M4.5 12a7.5 7.5 0 1 1 2.6 5.7"/><path d="M4 7.5V13h5.4"/>',
  pin:'<path d="M12 21s7-6.2 7-11.2A7 7 0 0 0 5 9.8C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.6" r="2.6"/>',
  layers:'<path d="M12 3.6 21 8l-9 4.4L3 8z"/><path d="M3 12.2 12 16.6l9-4.4M3 16.4 12 20.8l9-4.4"/>',
  cloud:'<path d="M7.6 18.4h9.1a3.5 3.5 0 0 0 .5-7 5.3 5.3 0 0 0-10.1-1.2 4.1 4.1 0 0 0 .5 8.2z"/>',
  link:'<path d="M10.6 13.4a3.6 3.6 0 0 0 5.1 0l2.7-2.7a3.6 3.6 0 0 0-5.1-5.1l-1.3 1.3"/><path d="M13.4 10.6a3.6 3.6 0 0 0-5.1 0l-2.7 2.7a3.6 3.6 0 0 0 5.1 5.1l1.3-1.3"/>',
};
const icon = (n, size) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"${size ? ` style="width:${size}px;height:${size}px"` : ''}>${ICONS[n] || ''}</svg>`;

const uid = (p='x') => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $  = (sel, root=document) => root.querySelector(sel);
const $$ = (sel, root=document) => Array.from(root.querySelectorAll(sel));
const pStatus = id => P_STATUS.find(s => s.id === id) || P_STATUS[0];
const tStatus = id => T_STATUS.find(s => s.id === id) || T_STATUS[0];
/* Every post has to land in exactly one column. The columns are the five stages plus any
   stage a record already carries from an older build or another device, so a post can never
   sit in no column while the header claims a different total. */
const STAGE_LABEL = { scheduled:'مجدول', writing:'بيتكتب', draft:'مسودة', review:'مراجعة', done:'خلص' };
function boardColumns(){
  const cols = T_STATUS.slice();
  const known = new Set(cols.map(c => c.id));
  const extra = [];
  (DB.posts || []).forEach(p => {
    const s = String(p.status || '');
    if (!s) return;
    if (known.has(s) || extra.some(c => c.id === s)) return;
    extra.push({ id:s, label:STAGE_LABEL[s] || s, cls:'idea', hint:'مرحلة موجودة في بوست قديم' });
  });
  if ((DB.posts || []).some(p => !p.status)) extra.push({ id:'', label:'من غير مرحلة', cls:'idea', hint:'بوست مالوش مرحلة' });
  return cols.concat(extra);
}
function postsIn(colId){ return (DB.posts || []).filter(p => String(p.status || '') === colId); }
function sameDay(a, b){
  if (!a || !b) return false;
  const x = parseISO(String(a).slice(0, 10)), y = parseISO(String(b).slice(0, 10));
  return !!(x && y && x.getTime() === y.getTime());
}
const fmtOf  = id => FORMATS.find(f => f.id === id) || FORMATS[0];
const mKind  = id => M_KINDS.find(f => f.id === id) || M_KINDS[0];

/* ---------- dates ---------- */
const AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const AR_MONTHS_S = ['ينا','فبر','مار','أبر','ماي','يون','يول','أغس','سبت','أكت','نوف','ديس'];
const AR_DAYS   = ['السبت','الأحد','الاتنين','التلات','الأربع','الخميس','الجمعة'];
const AR_DAYS_S = ['سبت','أحد','اتن','تلا','أرب','خمي','جمع'];
const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const todayISO = () => iso(new Date());
function parseISO(s){ if(!s) return null; const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); }
function dnum(s){ const d = parseISO(s); return d ? d.getTime() : 0; }
function arDate(s, withDay=true){
  const d = parseISO(s); if(!d) return '';
  return `${withDay ? AR_DAYS[(d.getDay()+1) % 7] + ' ' : ''}${d.getDate()} ${AR_MONTHS[d.getMonth()]}`;
}
function relDay(s){
  const t = todayISO();
  if (s === t) return 'النهاردة';
  const d = parseISO(s), n = parseISO(t);
  const diff = Math.round((d - n) / 86400000);
  if (diff === 1) return 'بكرة';
  if (diff === 2) return 'بعد بكرة';
  if (diff === -1) return 'امبارح';
  if (diff > 2 && diff < 7) return `بعد ${diff} أيام`;
  if (diff < -1 && diff > -7) return `من ${-diff} أيام`;
  return arDate(s, false);
}
function timeLabel(t){
  if(!t) return '';
  const [h,m] = t.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2,'0')} ${h >= 12 ? 'م' : 'ص'}`;
}

/* ---------- storage ---------- */
let DBREV = 0;
/* a refused write leaves a bar on screen until a write succeeds, so no edit can be lost
   quietly and no success toast can paper over it */
function refuseBar(msg){
  let el = document.getElementById('refuse-bar');
  if (!el){
    el = document.createElement('div'); el.id = 'refuse-bar';
    el.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;background:#8a2b2b;color:#fff;' +
      'font:600 13.5px/1.5 inherit;padding:10px 14px;text-align:center;box-shadow:0 2px 10px rgba(0,0,0,.25)';
    document.body.appendChild(el);
  }
  el.textContent = msg; el.style.display = 'block';
}
function clearRefuseBar(){
  const el = document.getElementById('refuse-bar');
  if (el) el.style.display = 'none';
}
function save(force){
  /* the one write gate: no session, no write. Every mutation ends in save(), so this is
     the single chokepoint instead of a check sprinkled through the screens. */
  if (!force && typeof Session !== 'undefined' && !sessionAllowsWrite()){
    /* A refused write is never silent while he can see the library: he has to know his
       change did not stick. With no session there is nothing on screen to edit (the gate
       card already says why he has to sign in), and boot maintenance such as the one-time
       local reset must not accuse him of losing an edit he never made, so that case says
       nothing at all — no bar, no toast, no repaint. */
    let visible = false;
    try { visible = !!(Session.canSee && Session.canSee()); } catch(e){}
    if (visible){
      const why = 'التعديل ما اتحفظش — محتاج تدخل بحسابك عشان يتحفظ';
      try { refuseBar(why); } catch(e){}
      try { toast(why); } catch(e){}
    }
    return false;
  }
  DBREV++;
  /* every real change bumps this, so an idle sync can tell there is nothing to send */
  try { if (typeof Sync !== 'undefined') Sync.localRev = (Sync.localRev || 0) + 1; } catch(e){}
  let ok = true;
  try { localStorage.setItem(DB_KEY, JSON.stringify(DB)); }
  catch(e){ ok = false; toast('المساحة اتملت. امسح صور قديمة أو اعمل نسخة احتياطية من الإعدادات'); }
  try { if (ok) clearRefuseBar(); } catch(e){}
  try { if (ok && typeof Sync !== 'undefined' && !Sync.busy && !Sync.applying) Sync.schedule(); } catch(e){}
  /* the server copy: without this a saved project lives in this browser only */
  try { if (ok && window.ApiWrite) window.ApiWrite.soon(); } catch(e){}
  return ok;
}
function load(){
  try { const raw = localStorage.getItem(DB_KEY); if (raw) { const d = JSON.parse(raw); if (d && d.projects) return d; } } catch(e){}
  return seed();
}

/* A browser can hand the page an empty storage area for the first few hundred
   milliseconds of a new document. When that happens the app would draw an empty
   library over a library that is actually there, so read it once more and redraw. */
function storageCatchUp(){
  try {
    if (DB.projects && DB.projects.length) return false;
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.projects) || !d.projects.length) return false;
    DB = d;
    if (!DB.settings) DB.settings = { seeded:true, onboarded:true };
    try { purgeDemoData(); } catch(e){}
    render();
    return true;
  } catch(e){ return false; }
}
function storageKB(){ try { return Math.round((localStorage.getItem(DB_KEY) || '').length / 1024); } catch(e){ return 0; } }

/* ---------- seed ----------
   A device that has never signed in and never uploaded anything starts empty.
   There is no demo content: nothing of ours is ever shown to a visitor, and
   nothing is ever written into his account by a fresh install. */
function seed(){
  return { v:5, projects:[], posts:[], carousels:[], settings:{ seeded:true, onboarded:false, demoPurged:1 } };
}
/* Devices that installed an earlier build still carry its demo projects. They are
   removed once, and only while they are untouched: anything he edited stays his. */
function purgeDemoData(){
  try {
    if (!DB.settings) DB.settings = {};
    if (DB.settings.demoPurged) return 0;
    const gone = new Set();
    DB.projects = (DB.projects || []).filter(p => {
      const demo = (p.sample || p.seed) && (p.updatedAt || 0) <= (p.createdAt || 0) + 2000;
      if (demo) gone.add(p.id);
      return !demo;
    });
    DB.posts = (DB.posts || []).filter(t => {
      if (t.projectId && gone.has(t.projectId)) return false;
      return !(t.sample && (t.updatedAt || 0) <= (t.createdAt || 0) + 2000);
    });
    DB.projects.forEach(p => { p.media = (p.media || []).filter(m => !m.sample); });
    DB.settings.demoPurged = 1;
    save();
    return gone.size;
  } catch(e){ return 0; }
}

let DB = load();
try { purgeDemoData(); } catch(e){}
if (!DB.settings) DB.settings = { seeded:true, onboarded:true };
if (!DB.drive) DB.drive = { connected:false, account:'', folderId:'' };
if (!DB.sync) DB.sync = { lastSyncAt:0, lastResult:null, pending:false };
if (!DB.tombstones) DB.tombstones = { projects:{}, posts:{}, carousels:{} };
if (!DB.carousels) DB.carousels = [];
/* Plans added by earlier builds were filed as renders, which is why a project showed
   "لوحات تنفيذية 0" while its PDFs sat under رندر. File them where they belong, once. */
try {
  if (!DB.settings.kindFixPdf){
    let moved = 0;
    (DB.projects || []).forEach(p => (p.media || []).forEach(m => {
      if (!m) return;
      const isPlan = /pdf/i.test(m.mime || '') || /\.pdf$/i.test(m.label || '');
      if (isPlan && m.kind !== 'plan'){ m.kind = 'plan'; moved++; }
      /* a plan added by an older build may carry no stored flag at all: the truth pass
         below settles it from the bytes that are actually on the phone */
      if (isPlan && m.stored !== true && !m.src && !m.driveId) m.stored = undefined;
    }));
    DB.settings.kindFixPdf = 1;
    if (moved){ try { save(); } catch(e){} }
  }
} catch(e){}

/* ---------- helpers ---------- */
/* A record from the Drive era carries a Google thumbnail link and a data-URL copy. That link
   is not a copy this page holds, so it was fetched again on every paint: it is what made the
   project covers go blank and reload on the way back from a project. The page store is asked
   first now, and a legacy link is only the last resort. */
function localPic(x){
  if (!x) return '';
  if (x.poster) return x.poster;
  const s = x.src || '';
  if (s && s.indexOf('data:') === 0 && isImage(x)) return imgSrc(s);
  return '';
}
function legacyPic(x){
  if (!x) return '';
  if (x.thumbLink) return x.thumbLink;
  const s = x.src || '';
  return (s && s.indexOf('data:') !== 0 && isImage(x)) ? imgSrc(s) : '';
}
/* the one question every tile asks: what do I draw right now?
   A copy on this device first, then the picture this page holds or is fetching from the
   Worker. While that Worker copy is on its way, and for good if the Worker has nothing for
   this record, the Drive-era link is what the tile paints: a cover is never an empty frame.
   Once the Worker copy lands it is held in the page store, so a repaint after that costs no
   request at all and never touches Google again. */
function picFor(x){
  if (!x) return '';
  const local = thumbOf(x) || localPic(x);
  if (local) return local;
  const held = memSrc(x, false);      /* a miss starts the one request for it */
  if (held) return held;
  return legacyPic(x);
}
function findProject(id){ return DB.projects.find(p => p.id === id); }
function findPost(id){ return DB.posts.find(p => p.id === id); }
/* a record whose file lives on the server is served by the Worker at /api/media/<id>.
   Those ids start with m- and are not Google file ids, so the Google thumbnail route
   answered nothing and the picture stayed an empty frame on every old project. */
function serverMediaSrc(m){
  try {
    if (!m) return '';
    /* ONE id per image: the record id (m.id). The D1 row, the KV thumb key, the request URL
       and the device cache key are all that same id. The serverId/driveId preferences and
       the fallbacks they needed are gone on purpose: three ids for one image is what moved
       the failure around for a whole night. */
    let pick = (typeof m.id === 'string' && m.id) || '';
    /* a studio item carries its own ci- id and points at the stored picture through driveId
       (m-…). Asking the server for the ci- id answered 502 on every device but the one that
       still had the picture cached, so the studio showed empty frames. */
    if (!(typeof isServerMediaId === 'function' && isServerMediaId(pick)) && typeof m.driveId === 'string'
        && typeof isServerMediaId === 'function' && isServerMediaId(m.driveId)) pick = m.driveId;
    if (!pick) return '';
    if (typeof isServerMediaId === 'function' && isServerMediaId(pick)) return '/api/media/' + encodeURIComponent(pick);
    /* a Google file id: the Worker streams it from the owner's Drive, so it paints the same
       way a record of ours does, on any device, with no browser Google token */
    if (/^[A-Za-z0-9_-]{10,200}$/.test(pick)) return '/api/media/' + encodeURIComponent(pick);
  } catch(e){}
  return '';
}
function serverMediaThumbSrc(m){
  const u = serverMediaSrc(m);
  return u ? (u + '?thumb=1') : '';
}
/* the project page draws its cover the full width of the phone, so it asks for the 1080
   copy; the small one stays as the immediate paint while the big one is read */
const _coverRepaint = new Set();
function repaintCovers(key){
  if (_coverRepaint.has(key)) return;
  _coverRepaint.add(key);
  try { render(); } catch(e){}
}
function coverBigSrc(p){
  const usable = x => x && ((x.poster) || (isImage(x) && (x.src || x.thumb || x.thumbId || x.thumbLink || x.driveId)));
  const m = p.media.find(x => x.id === p.cover) || p.media.find(usable);
  if (!m) return { src:'', bigId:'' };
  const tid = m.thumbId || '';
  const bigKey = tid ? 'big:' + tid : '';
  /* the copies are read from the originals store asynchronously. Asking for one and
     returning '' made the cover an empty box until some other render happened to land;
     now whatever is ready paints, the rest arrives and repaints once. */
  if (tid && !_thumbUrls.has(tid)){ try { loadThumbById(tid).then(() => repaintCovers('s:' + tid)); } catch(e){} }
  if (tid && !m.bigThumb){ try { setTimeout(() => { ensureBigThumb(m).then(ok => { if (ok) repaintCovers('e:' + tid); }); }, 60); } catch(e){} }
  if (bigKey && m.bigThumb && !_thumbUrls.has(bigKey)){ try { loadBigThumb(tid).then(() => repaintCovers('l:' + tid)); } catch(e){} }
  const small = picFor(m);
  const big = (bigKey && _thumbUrls.get(bigKey)) || small;
  const bigId = (tid && m.bigThumb) ? tid : '';
  return { src: big, bigId };
}
function coverSrc(p){
  /* a photo may now live in the originals store with only a thumbnail in the database,
     so a cover counts as usable when it has any of the three */
  const usable = x => x && ((x.poster) || (isImage(x) && (x.src || x.thumb || x.thumbId || x.thumbLink || x.driveId)));
  const pick = x => picFor(x);
  const m = p.media.find(x => x.id === p.cover);
  if (usable(m)) return pick(m);
  const first = p.media.find(usable);
  return first ? pick(first) : '';
}
/* ---------- fast image sources: data URL -> cached blob URL (decoded once) ---------- */
const _blobURLs = new Map();
function imgSrc(u){
  if (!u || typeof u !== 'string') return '';
  if (u.indexOf('data:') !== 0) return u;
  const hit = _blobURLs.get(u);
  if (hit) return hit;
  let b;
  try{
    const comma = u.indexOf(',');
    const meta = u.slice(5, comma);
    const bin = atob(u.slice(comma + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    b = URL.createObjectURL(new Blob([bytes], { type: (meta.split(';')[0] || 'image/jpeg') }));
  } catch(e){ return u; }
  if (_blobURLs.size > 48){
    const k = _blobURLs.keys().next().value;
    try{ URL.revokeObjectURL(_blobURLs.get(k)); }catch(e){}
    _blobURLs.delete(k);
  }
  _blobURLs.set(u, b);
  return b;
}
function clearBlobURLs(){
  try{ _blobURLs.forEach(v => URL.revokeObjectURL(v)); }catch(e){}
  _blobURLs.clear();
}
/* ---------- picker hygiene: reset the input after every pick ---------- */
function resetPicker(inp){
  if (!inp) return;
  try { inp.value = ''; } catch(e){}
}
function projectPosts(id){ return DB.posts.filter(t => t.projectId === id); }
function sortedPosts(){ return DB.posts.slice().sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time)); }
function upcomingPosts(n){ const t = todayISO(); return sortedPosts().filter(p => p.status !== 'published' && p.date >= t).slice(0, n); }
function statusColor(id){ return id==='published' ? '#46765a' : id==='scheduled' ? '#3f6f8f' : id==='ready' ? '#aab96b' : id==='shooting' ? '#6a5e8f' : '#8b8d81'; }

/* ---------- chrome ---------- */
function brandHead(){
  return `<div class="top"><div class="brand">
    <div class="logo"><img class="brandlogo" src="${window.ARTDAR_LOGO_SRC || ''}" alt="ArtDar"></div>
    <div class="grow"><h1>ArtDar Robot</h1><p>مخزن المشاريع ومخطط المحتوى</p></div>
    <div class="side"><button class="iconbtn plain" onclick="A.help()" aria-label="مساعدة">${icon('help',20)}</button></div>
  </div></div>`;
}
function topbar(title, sub, opts={}){
  return `<header class="topbar">
    ${opts.back ? `<a class="iconbtn plain" href="${opts.back}" aria-label="رجوع">${icon('back')}</a>` : ''}
    <div class="ttl"><h1>${esc(title)}</h1><div class="eyebrow">${esc(sub)}</div></div>
    ${opts.actions || ''}
  </header>`;
}
function navTab(){
  const path = routeOf();
  return (path.startsWith('/clients') || path.startsWith('/client/')) ? 'clients'
    : path.startsWith('/studio') ? 'studio'
    : (path.startsWith('/plan') || path.startsWith('/board') || path.startsWith('/post/')) ? 'plan'
    : (path.startsWith('/settings') || path.startsWith('/account')) ? 'settings' : 'projects';
}
function nav(){
  const tab = navTab();
  const five = (typeof Clients !== 'undefined');
  const t = (id, href, ic, label) =>
    `<a class="tab ${tab===id?'on':''}" data-tab="${id}" href="${href}"${tab===id?' aria-current="page"':''}>${icon(ic,19)}<span>${label}</span></a>`;
  /* Settings is a fifth labelled tab: an unlabelled gear read as a different, unclear thing */
  return `<nav class="nav${five?' five':''}"><div class="navin">
    ${t('projects','#/','folder','المشاريع')}
    ${t('studio','#/studio','layers','الورشة')}
    ${t('plan','#/plan','calendar','الجدول')}
    ${(typeof Clients !== 'undefined') ? t('clients','#/clients','pin','ملف العملاء') : ''}
    ${t('settings','#/settings','settings','الإعدادات')}
  </div></nav>`;
}
/* The tab bar lives on <body>, outside #view, and is built once. A route change puts a
   transform on #view for its slide-in, and a transform on an ancestor turns a
   position:fixed child into a child of that box: the bar dropped to the bottom of the
   content, shrank to 560px and scrolled away with the page. Mounted once, repainted in
   place, the bar's box cannot move and a press is never thrown away by a re-render. */
function navHost(){
  let host = document.getElementById('navhost');
  if (!host){
    host = document.createElement('div');
    host.id = 'navhost';
    host.innerHTML = nav();
    (document.querySelector('.app') || document.body).appendChild(host);
    /* press feedback at touch-down, not on release */
    host.addEventListener('pointerdown', e => {
      const t = e.target && e.target.closest ? e.target.closest('.tab') : null;
      if (!t) return;
      t.classList.add('press');
      const off = () => {
        t.classList.remove('press');
        host.removeEventListener('pointerup', off);
        host.removeEventListener('pointercancel', off);
        host.removeEventListener('pointerleave', off);
      };
      host.addEventListener('pointerup', off);
      host.addEventListener('pointercancel', off);
      host.addEventListener('pointerleave', off);
      setTimeout(off, 1200);
    }, {passive:true});
    /* pressing the tab you are already on must not navigate. A same-URL anchor still
       makes a history entry, the back guard reads that entry as a back press, and it
       walks him to the projects list: studio → studio → projects. So the press is
       swallowed here and only scrolls the screen he is on back to the top. */
    host.addEventListener('click', e => {
      const t = e.target && e.target.closest ? e.target.closest('.tab') : null;
      if (!t) return;
      const href = t.getAttribute('href') || '';
      const cur = location.hash || '';
      const home = (h) => (h === '' || h === '#' || h === '#/');
      const same = href === cur || (home(href) && home(cur));
      if (!same) return;
      e.preventDefault();
      const v = document.getElementById('view');
      if (v){ try { v.scrollTo({ top: 0, behavior: 'smooth' }); } catch(x){ v.scrollTop = 0; } }
    }, false);
  }
  return host;
}
function navPaint(){
  const host = navHost();
  const tab = navTab();
  const tabs = host.querySelectorAll('.tab');
  for (let i = 0; i < tabs.length; i++){
    const a = tabs[i], on = a.getAttribute('data-tab') === tab;
    if (a.classList.contains('on') !== on) a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
  }
  /* the screen is painted: now, and only now, start warming the full-size project images */
  /* the idle warm-up of full-size files belongs on the screens that show them: running it
     from the list fired eleven full-file requests for one scroll on a phone data plan */
  try { if (routeOf().indexOf('/project/') === 0) warmProjectImages(); } catch(e){}
  return host;
}

/* ---------- views ---------- */
function backupLastAt(){
  /* a sync replaces DB.settings with the document's copy, which wiped this and made the
     settings row say «لسه ماعملتش نسخة» right after a backup. The stamp also lives outside
     the document, so a merge can never take it back. */
  try { const v = localStorage.getItem('artdar-backup-at'); if (v) return +v || 0; } catch(e){}
  return (DB.settings && DB.settings.lastBackupAt) || 0;
}
function backupDone(){ try { if (localStorage.getItem('artdar-backup-done') === '1') return true; } catch(e){} return !!(DB.settings && DB.settings.backupPromptDone); }
function backupDueNow(){
  const st = DB.settings || {};
  if (st.backupSnoozeUntil && Date.now() < st.backupSnoozeUntil) return false;
  const real = (DB.projects || []).filter(p => !p.sample).length;
  const last = backupLastAt();
  // A backup older than a month is worth one more nudge, even after the card was used once.
  if (last && (Date.now() - last) >= 30 * 86400000) return true;
  if (backupDone()) return false;
  if (real >= 3) return true;
  if (last && (Date.now() - last) >= 7 * 86400000) return true;
  return false;
}
function driveLive(){
  /* a pulled or synced library has a live Drive link even when this browser never pressed connect */
  try{
    if (DB.drive && DB.drive.connected) return true;
    const s = DB.sync || {};
    return !!(s.lastSyncAt && (Date.now() - s.lastSyncAt) < 7 * 86400000);
  } catch(e){ return false; }
}
/* the honest state for a screen whose pictures come from Drive: without a Drive session
   in this browser nothing can draw them, so say that once, in place, with the action
   that fixes it. silence here is what looks like lost work. */
function driveNoticeHTML(what){
  try{
    if (typeof Drive === 'undefined' || Drive.connected()) return '';
    const hasMedia = (DB.projects || []).some(p => (p.media || []).length);
    const hasStudio = ((DB.carousels || []).length) || (typeof Studio !== 'undefined' && (Studio.items || []).length);
    if (!hasMedia && !hasStudio) return '';
    return `<div class="card cardpad" style="margin-top:12px;border:1.5px solid var(--olive-line)">
      <b style="font-size:15px;display:block">${esc(what || 'الصور مش ظاهرة لأن الجهاز ده مش موصول بدرايف حسابك')}</b>
      <p class="hint" style="margin-top:6px">شغلك ومشاريعك زي ما هي، مش ناقص حاجة. سجّل دخول بجوجل درايف والصورة ترجع تظهر.</p>
      <button class="btn primary block" style="margin-top:12px" onclick="A.driveConnect()">${icon('cloud',17)} سجّل دخول بجوجل درايف</button>
      <button class="link" style="display:block;margin:10px auto 0;font-size:12.5px" onclick="A.exportBackup()">نزّل نسخة من البيانات على الجهاز</button>
    </div>`;
  }catch(e){ return ''; }
}

/* one line, not two floating cards. The drive state and the backup nudge both sat on top of
   the list, said the same thing twice and pushed the projects down on every visit. One line,
   one action, and a way to put it away. */
function topLineHTML(){
  try{
    const linked = (typeof Drive !== 'undefined' && Drive.connected());
    const hasMedia = (DB.projects || []).some(p => (p.media || []).length);
    if (!linked && hasMedia){
      return `<div class="linebar" id="topline">
        <span class="grow">الصور مش ظاهرة — الجهاز ده مش موصول بدرايف حسابك.</span>
        <button class="link" onclick="A.driveConnect()">وصّل</button>
      </div>`;
    }
    if (backupDueNow()){
      const last = backupLastAt();
      const when = last ? 'آخر نسخة من بياناتك: ' + new Date(last).toLocaleDateString('ar-EG', { day:'numeric', month:'long' })
        : 'لسه ماعملتش نسخة من بياناتك';
      return `<div class="linebar" id="topline">
        <span class="grow">${esc(when)}</span>
        <button class="link" onclick="A.exportBackup(true)">نزّل نسخة</button>
        <button class="iconbtn plain mini" aria-label="مش دلوقتي" title="مش دلوقتي" onclick="A.snoozeBackup()">${icon('close',15)}</button>
      </div>`;
    }
  }catch(e){}
  return '';
}
function backupCardHTML(){
  if (!backupDueNow()) return '';
  /* the drive notice above already carries the sign-in and the backup offer in this state;
     two cards saying the same thing ate half the screen */
  if (typeof Drive !== 'undefined' && !Drive.connected() && (DB.projects || []).some(p => (p.media || []).length)) return '';
  /* the card must say what is actually true: with Drive connected and the library synced,
     telling him it only lives on the phone is a lie on his first screen */
  /* three states, and the card says which one is true: connected, synced-but-this-browser-is-not,
     or never synced. Claiming Drive while this browser has no Drive session is what made the
     screen say his work was safe above a wall of empty thumbnails */
  const linked = Drive.connected();
  const pulled = driveLive();
  const head = linked ? 'شغلك محفوظ على درايف حسابك'
    : (pulled ? 'شغلك على درايف حسابك، والجهاز ده مش موصول بيه' : 'مشاريعك محفوظة على الموبايل بس');
  const sub = linked
    ? 'كل مشروع ومرفق متزامن مع الدرايف. نزّل نسخة زيادة لو حبيت تحتفظ بيها لوحدك.'
    : (pulled
      ? 'الصور مش هتظهر غير لما توصل الجهاز بدرايف حسابك. البيانات نفسها موجودة، والنزول مش بيمسح حاجة.'
      : 'نزّل نسخة تحتفظ بيها — لو الموبايل ضاع أو بيانات المتصفح اتمسحت، النسخة دي هي اللي ترجّع شغلك.');
  return `<div class="bktip" id="bktip">
    <div class="bktxt"><b>${head}</b>
      <span>${sub}</span></div>
    <div class="bkrow">
      <button class="btn primary sm" onclick="A.exportBackup(true)">نزّل نسخة</button>
      <button class="btn tonal sm" onclick="A.snoozeBackup()">مش دلوقتي</button>
    </div>
  </div>`;
}
function backupHintHTML(){
  const last = backupLastAt();
  if (!last) return '<small style="color:#a9803a">لسه ماعملتش نسخة</small>';
  const when = new Date(last).toLocaleDateString('ar-EG', { day:'numeric', month:'long' });
  return '<small>آخر نسخة: ' + esc(when) + '</small>';
}

/* the first screen a brand-new visitor sees: no placeholder projects, just the two
   honest ways to get something in here */
function startCardHTML(){
  const on = !!(DB.drive && DB.drive.connected);
  return `<div class="card cardpad" style="margin-top:14px">
    <b style="font-size:16px">التطبيق فاضي</b>
    <p class="hint" style="margin-top:8px">لسه مفيش مشاريع على الجهاز ده. ضيف أول مشروع من التليفون، أو سجّل دخول بحسابك في جوجل درايف وشغلك اللي هناك هينزل لوحده.</p>
    <button class="btn primary block" style="margin-top:14px" onclick="A.newProject()">${icon('plus',17)} ضيف أول مشروع</button>
    ${on ? `<p class="hint" style="margin-top:12px">متصل بـ${esc((DB.drive && DB.drive.account) || 'جوجل درايف')} — لو مكتبش حاجة، اضغط «زامن دلوقتي».</p>`
         : `<button class="btn tonal block" style="margin-top:8px" onclick="A.driveConnect()">${icon('cloud',17)} سجّل دخول بجوجل درايف</button>`}
  </div>`;
}

/* while the first pull of this page session is still running there is nothing honest to put
   on the library screen: an empty library in that moment reads as "my work is gone" */
function pullingCardHTML(){
  const bar = (w) => `<div style="height:11px;border-radius:8px;background:var(--surface2);width:${w};margin-top:10px"></div>`;
  return `<div class="card cardpad" style="margin-top:14px" id="pullcard">
    <b style="font-size:16px">بينزّل شغلك من درايف…</b>
    <p class="hint" style="margin-top:8px">استنى شوية، مش بنعرض شاشة فاضية قبل ما النزول يخلص.</p>
    <div style="margin-top:14px">${bar('82%')}${bar('64%')}${bar('71%')}</div>
  </div>`;
}

/* the pull ended badly and there is no library to show: say so and give him a button.
   An endless skeleton was a screen that claimed progress that was not happening. */
function pullFailCardHTML(){
  const why = (typeof Sync !== 'undefined' && Sync.pullTimedOut)
    ? 'السيرفر مردش في الوقت'
    : 'حصلت مشكلة في النزول';
  return `<div class="card cardpad" style="margin-top:14px" id="pullfail">
    <b style="font-size:16px">معرفناش ننزّل شغلك</b>
    <p class="hint" style="margin-top:8px">${why}. اللي على التليفون ده زي ما هو، ومفيش حاجة اتشالت.</p>
    <button class="btn primary block" style="margin-top:14px" onclick="A.syncRetry()">${icon('reset',17)} حاول تاني</button>
  </div>`;
}

function viewProjects(){
  const n = DB.projects.length;
  const media = DB.projects.reduce((a,p) => a + p.media.length, 0);
  const pulling = !!(typeof Sync !== 'undefined' && Sync.pulling && Sync.pulling());
  /* a count is only the library when the library could actually be read. Without a Drive
     session this is what is on this device, and saying so beats a smaller number that
     reads as loss. */
  const linked = (typeof Drive !== 'undefined' && Drive.connected());
  const sub = pulling ? 'بينزّل شغلك من درايف…' : projectStatsText();
  return `${brandHead()}
  <div class="pad">
    <div class="section" style="margin-top:18px">
      <div class="sechead">
        <div><h2 class="h2">المشاريع</h2>
          <p class="sub" id="plistats">${sub}</p></div>
        <button class="iconbtn" aria-label="مشروع جديد" title="مشروع جديد" onclick="A.newProject()">${icon('plus',19)}</button>
      </div>
      ${n === 0 ? (pulling ? pullingCardHTML() : ((typeof Sync !== 'undefined' && Sync.failedPull && Sync.failedPull()) ? pullFailCardHTML() : startCardHTML())) : `
      ${topLineHTML()}
      ${(!linked && n) ? `<p class="hint" style="margin:8px 2px 0">الأرقام دي اللي على الجهاز ده. شغلك كله على درايف حسابك، وسجّل دخول عشان يظهر هنا.</p>` : ''}
      <div style="position:relative;margin-top:2px">
        <span style="position:absolute;inset-inline-start:15px;top:15px;color:var(--ink3)">${icon('search',19)}</span>
        <input id="pq" placeholder="دور على مشروع بالاسم" value="${esc(pQuery)}" oninput="A.searchProjects(this.value)" style="padding-inline-start:48px">
      </div>
      ${(new Set(DB.projects.map(p => pStatus(p.status).id)).size > 1 || pFilter !== 'all') ? `<div class="chips" style="margin-top:12px">
        <button class="chip ${pFilter==='all'?'on':''}" onclick="A.filterProjects('all')">الكل ${DB.projects.length}</button>
        ${P_STATUS.map(s => { const c = DB.projects.filter(p=>pStatus(p.status).id===s.id).length; return (c || pFilter === s.id) ? `<button class="chip ${pFilter===s.id?'on':''}" onclick="A.filterProjects('${s.id}')">${esc(s.label)} ${c}</button>` : ''; }).join('')}
      </div>` : ''}
      `}
      ${n ? `<div id="plist" style="margin-top:14px">${projectsListHTML()}</div>` : ''}
    </div>
    <div style="height:8px"></div>
  </div>`;
}

/* the list under the header can be filtered, so the number above it has to be the number
   of what is on screen: «zzz» used to show the empty state under a header that still
   claimed the whole library */
function projectsFiltered(){
  let list = DB.projects.slice();
  if (pFilter !== 'all') list = list.filter(p => p.status === pFilter);
  const q = pQuery.trim();
  if (q) list = list.filter(p => (p.name + ' ' + (p.client || '') + ' ' + (p.address || '') + ' ' + (p.notes || '')).includes(q));
  return list;
}
function projectStatsText(){
  const n = DB.projects.length;
  const media = DB.projects.reduce((s, p) => s + (p.media || []).length, 0);
  const linked = (typeof Drive !== 'undefined' && Drive.connected());
  const shown = projectsFiltered();
  if (shown.length !== n){
    const mf = shown.reduce((s, p) => s + (p.media || []).length, 0);
    return `${shown.length} من ${n} مشروع · ${mf} مرفق من ${media}`;
  }
  return `${n} مشروع · ${media} ${linked ? 'مرفق محفوظ' : 'مرفق على الجهاز ده'}`;
}
function projectsListHTML(){
  let list = DB.projects.slice().sort((a,b) => b.updatedAt - a.updatedAt);
  if (pFilter !== 'all') list = list.filter(p => p.status === pFilter);
  const q = pQuery.trim();
  if (q) list = list.filter(p => (p.name + ' ' + (p.client||'') + ' ' + (p.address||'') + ' ' + (p.notes||'')).includes(q));
  if (!list.length) return `<div class="empty"><span class="em">${icon('folder')}</span>${DB.projects.length ? 'مفيش مشاريع بالفلتر ده.' : 'لسه مفيش مشاريع.<br>ابدأ بأول مشروع من زر «جديد».'}</div>`;
  coversWanted();
  return `<div class="grid2">${list.map(projectTile).join('')}</div>`;
}

/* the grid asks for the small copies the same way a project screen does, and repaints
   once they land: a cover is a Drive thumbnail, and no code path fetched it from here */
function coversWanted(){
  try{
    if (typeof Drive === 'undefined' || !Drive.connected()) return;
    const need = (DB.projects || []).some(p => (p.media || []).some(m => m && m.driveId && !m.thumbLink && isImage(m)));
    if (!need) return;
    setTimeout(() => { try { Drive.fetchThumbs(24).then(n => { if (n && routeOf() === '/') render(); }).catch(() => {}); } catch(e){} }, 150);
  }catch(e){}
}

/* the projects list is the only screen where "painted" and "no cover" mean anything, so the
   numbers are captured while it is on screen and kept for the settings line */
function _snapListPaint(){
  setTimeout(() => {
    try {
      if (routeOf() !== '/') return;
      const tiles = [...document.querySelectorAll('#view .tile')];
      if (!tiles.length) return;
      window._listPaint = {
        painted: tiles.filter(t => { const im = t.querySelector('img'); return im && im.naturalWidth > 0; }).length,
        noCover: tiles.filter(t => !t.querySelector('img') && t.querySelector('.none')).length,
        at: Date.now()
      };
    } catch(e){}
  }, 1500);
}
function projectTile(p){
  const src = coverSrc(p);
  const n = p.media.length;
  return `<button class="tile" onclick="A.openProject('${p.id}')">
    <div class="ph">
      ${src ? `<img src="${imgSrc(src)}" alt="${esc(p.name)}" decoding="async" loading="lazy">` : `<div class="none">${icon('folder')}</div>`}
      ${p.sample ? `<span class="flag">مثال</span>` : ''}
    </div>
    <div class="tb">
      <span class="pill ${pStatus(p.status).cls}"><i class="dot"></i>${esc(pStatus(p.status).label)}</span>
      <b>${esc(p.name)}</b>
      <div class="meta">${n} مرفق${p.client ? ' · ' + esc(p.client) : ''}</div>
    </div>
  </button>`;
}

function viewProject(id){
  const p = findProject(id);
  if (!p) return `${topbar('المشروع','مشروع',{back:'#/'})}<div class="pad"><div class="empty">المشروع مش موجود.</div></div>`;
  const src = coverSrc(p);
  const counts = {}; M_KINDS.forEach(k => counts[k.id] = p.media.filter(m => m.kind === k.id).length);
  const inView = mFilter === 'all' ? p.media : p.media.filter(m => m.kind === mFilter);
  const media = inView.filter(m => isImage(m) || isVideo(m));
  /* a «لوحة تنفيذية» is a PDF, but it belongs to the grid it is counted in: the chip said 1
     over an empty grid because the plan had no tile anywhere. Its first page is drawn on the
     device with the bundled pdf.js and kept, so the tile shows the sheet itself. */
  const plans = inView.filter(m => m.kind === 'plan');
  const filesInView = inView.filter(m => !isImage(m) && !isVideo(m) && m.kind !== 'plan');
  const posts = projectPosts(p.id).sort((a,b)=>dnum(a.date)-dnum(b.date));

  /* records that came from the Drive path carry a file id and no thumbnail at all;
     the worker hands out a small copy for those, and the page repaints when it lands */
  try { if (typeof Drive !== 'undefined' && Drive.connected() && (p.media || []).some(x => x && x.driveId && !x.thumbLink && isImage(x))) { setTimeout(() => { Drive.fetchThumbs(24).catch(() => {}); }, 120); } } catch(e){}
  const coverBig = coverBigSrc(p);
  if (plans.length) setTimeout(() => { try { fillPlanPosters(); } catch(e){} }, 60);
  return `${topbar(p.name, 'مشروع', { back:'#/', actions:
      `<button class="iconbtn" onclick="A.editProjectSheet('${p.id}')" aria-label="تعديل">${icon('edit')}</button>` })}
  <div class="pad">
    <div class="section" style="margin-top:14px">
      <div class="card" style="overflow:hidden;padding:0">
        <div style="position:relative;aspect-ratio:16/10;background:var(--surface2)">
          ${coverBig.src ? `<img src="${imgSrc(coverBig.src)}"${coverBig.bigId ? ` data-bigtid="${coverBig.bigId}"` : ''} alt="${esc(p.name)}" decoding="async" style="width:100%;height:100%;object-fit:cover;display:block">` : `<div style="width:100%;height:100%;display:grid;place-items:center;color:var(--ink3)">${icon('folder',34)}</div>`}
          <span class="pill ${pStatus(p.status).cls}" style="position:absolute;top:12px;inset-inline-start:12px;background:rgba(255,255,255,.94)"><i class="dot"></i>${esc(pStatus(p.status).label)}</span>
        </div>
        <div class="cardpad">
          ${p.client ? `<div class="row" style="gap:8px;margin-bottom:6px"><span style="color:var(--olive-dp)">${icon('folder',17)}</span><span style="font-size:13.5px">${esc(p.client)}</span></div>` : ''}
          ${p.address ? `<div class="row" style="gap:8px"><span style="color:var(--olive-dp)">${icon('pin',17)}</span><span style="font-size:13px;color:var(--ink2)">${esc(p.address)}</span></div>` : ''}
          ${!p.client && !p.address ? `<p class="hint" style="margin:0">ضيف اسم العميل والعنوان من زر التعديل فوق.</p>` : ''}
          <div class="seg" style="margin-top:12px" aria-label="مرحلة المشروع">
            ${P_STATUS.map(s => `<button class="${p.status===s.id?'on':''}" onclick="A.setProjectStatus('${p.id}','${s.id}')">${esc(s.label)}</button>`).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="section">
      <div class="sechead">
        <div><h2 class="h2">محتويات الموقع</h2>
          <p class="sub">${p.media.length} مرفق${(p.media || []).some(m => isImage(m) || isVideo(m)) ? ' · اضغط مطوّل على الصورة تمسحها' : ''}</p></div>
        <div class="row" style="gap:8px">
          ${mFilter !== 'all' && inView.length ? `<button class="iconbtn plain mdel" aria-label="امسح كل اللي في القسم ده (${inView.length})" title="امسح اللي في القسم ده" onclick="A.deleteCategory('${p.id}','${mFilter}')">${icon('trash',18)}</button>` : ''}
          <button class="iconbtn" aria-label="ضيف مرفق" title="ضيف" onclick="A.addMediaSheet('${p.id}')">${icon('plus',19)}</button>
        </div>
      </div>
      ${(() => {
        /* every category keeps its own slot whether or not it holds a file yet. A category
           that disappears when it is empty reads as a category that was removed («ليه شلت
           الفيديو من المشروع؟»), and a stacked row per category ate the top of the screen.
           One compact row, side by side, scrolls sideways if it ever has to. */
        const chip = (target, label, ic, n, on) => `<button class="mchip ${on?'on':''}" role="tab" aria-selected="${on?'true':'false'}" onclick="A.filterMedia('${target}')">${icon(ic,16)}<span>${esc(label)}</span><b>${n}</b></button>`;
        /* a category with nothing in it is not a choice: the row is only the kinds that hold
           a file, plus «الكل». An empty project shows no row at all, not five zeros. */
        const live = M_KINDS.filter(k => counts[k.id] > 0 || mFilter === k.id);
        const n = live.length + 1;
        if (!p.media.length) return '';
        return `<div class="mstrip" role="tablist" style="grid-template-columns:repeat(${n},minmax(0,1fr))">
          ${chip('all', 'الكل', 'layers', p.media.length, mFilter === 'all')}
          ${live.map(k => chip(mFilter === k.id ? 'all' : k.id, k.short || k.label, k.icon, counts[k.id], mFilter === k.id)).join('')}
        </div>`;
      })()}
      <div style="margin-top:14px">
        ${(media.length || plans.length) ? `<div class="mgrid">${media.map(m => mediaTile(p.id, m, p.cover === m.id)).join('')}${plans.map(m => planTile(p.id, m)).join('')}</div>` : ''}
        ${filesInView.length ? `<div class="list" style="margin-top:${(media.length || plans.length)?'12px':'0'}">
          ${filesInView.map(m => `<div class="lrow" role="button" tabindex="0" onclick="A.openFile('${p.id}','${m.id}')">
            <span class="ico">${icon('plan',20)}</span>
            <span class="grow"><b class="ell">${esc(m.label)}</b><small>${esc(fmtSize(m.size))}${m.driveId ? ' · في الدرايف' : `<span data-up="${m.id}">${upText(m)}</span>`}${!m.src && !m.driveId && !m.stored ? ' · محتاج رفع' : ''}</small></span>
            <button class="iconbtn plain mini" aria-label="شارك الملف" title="شارك" onclick="event.stopPropagation();A.shareFile('${p.id}','${m.id}')">${icon('upload',17)}</button>
            <button class="iconbtn plain mini del" aria-label="امسح الملف" title="امسح" onclick="event.stopPropagation();A.deleteMedia('${p.id}','${m.id}')">${icon('trash',17)}</button>
          </div>`).join('')}</div>` : ''}
        ${!media.length && !plans.length && !filesInView.length ? `<div class="empty" style="background:var(--surface);border:1px solid var(--line);border-radius:var(--r)"><span class="em">${icon('image')}</span>${p.media.length ? 'مفيش مرفقات في القسم ده.' : 'لسه مفيش مرفقات.<br>ارفع اللوحات التنفيذية والرندرات من زر «ضيف».'}</div>` : ''}
      </div>
    </div>

    ${p.notes ? `<div class="section"><div class="eyebrow" style="margin-bottom:6px">ملاحظات</div>
      <p style="font-size:13.5px;line-height:1.9;color:var(--ink2);margin:0 2px;white-space:pre-wrap">${esc(p.notes)}</p></div>` : ''}

    <div class="section">
      <div class="sechead"><div><h2 class="h2">بوستات المشروع</h2>
        <p class="sub">${posts.length ? posts.length + ' بوست في الجدول' : ''}</p></div>
        <a class="link" href="#/plan">الجدول ${icon('fwd',14)}</a></div>
      ${posts.length ? posts.map(postRow).join('') : ''}
      <button class="btn tonal block" style="margin-top:4px" onclick="A.newPost('${p.id}')">${icon('plus',17)} بوست جديد من المشروع</button>
    </div>
    <div style="height:8px"></div>
  </div>`;
}

function mediaTile(pid, m, isCover){
  /* three honest states: the picture, a Drive badge, or "needs upload". A record whose
     small copy sits in the originals store asks for it and fills in when it arrives. */
  /* memSrc hands back the picture this page already holds for that id and starts the one
     request for it otherwise: a repaint never asks the Worker for the same file twice */
  const thumb = picFor(m);
  /* a video keeps its first frame in the same place a picture keeps its thumbnail */
  const stored = !thumb && m.thumbId && (isImage(m) || isVideo(m));
  /* a file that lives on the server and has no copy here yet is loading, not missing */
  const remote = !thumb && !stored && m.driveId && isImage(m);
  if (stored) { try { loadThumbById(m.thumbId); } catch(e){} }
  const linked = (typeof Drive !== 'undefined' && Drive.connected());
  /* no picture means say why in one quiet line. It never means a dark badge on top of a
     beige box that looks like a control he can press. */
  const why = m.driveId ? (linked ? 'بيحمّل…' : 'مش موصول بدرايف') : (m.stored === true ? '' : 'محتاج رفع');
  const body = thumb ? `<img src="${imgSrc(thumb)}" alt="${esc(m.label)}" loading="lazy" decoding="async">`
    : stored ? `<div class="imghold" data-tid="${m.thumbId}" role="img" aria-label="بيحمّل"></div>`
    : remote ? `<div class="imghold" data-mid="${m.id}" role="img" aria-label="بيحمّل"></div>`
    : `<div class="miss">${icon(m.driveId ? 'cloud' : mKind(m.kind).icon, 22)}${why ? `<span>${why}</span>` : ''}</div>`;
  /* no quality badge on the tile. He asked for the question to leave the screen: the
     measurement still exists for our own eyes, and nothing of it is shown to him. */
  const qb = '';
  /* the tile itself opens the file; the delete is one small red bin sitting on the tile,
     because a written «امسح» in a row of written buttons is the thing he asked us to stop */
  /* the delete does not sit on the picture: a press and hold opens it. He asked for that in
     so many words — a bin on every tile crowds the picture. */
  return `<div class="mitem${thumb || stored || remote ? '' : ' plain'}" role="button" tabindex="0" aria-label="${esc(m.label)}"
    onclick="A.openMedia('${pid}','${m.id}')"
    onpointerdown="A.holdStart(event,'${pid}','${m.id}')" onpointerup="A.holdEnd(event)"
    onpointercancel="A.holdEnd(event)" onpointermove="A.holdEnd(event)" oncontextmenu="return false">
    ${body}
    ${qb}
    ${m.kind === 'video' ? `<div class="play"><span>${icon('video',18)}</span></div>` : ''}
    ${isCover ? `<span class="cov">الغلاف</span>` : ''}
  </div>`;
}

/* one poster per plan: the first page is drawn by the reader itself the first time he opens
   the plan, and kept here, so the grid shows the sheet without loading a second PDF engine on
   every screen render (that is what took the page down). Until then the tile is a document,
   not a spinner. */
const _planPoster = new Map();
function planTile(pid, m){
  /* the poster is drawn once and kept on the device (see fillPlanPosters), so the grid
     still shows the sheet after a reload without drawing the PDF again */
  const cached = _planPoster.get(m.id) || '';
  const body = cached
    ? `<img src="${cached}" alt="${esc(m.label)}" loading="lazy" decoding="async">`
    : `<div class="imghold" data-planposter="${m.id}" role="img" aria-label="${esc(m.label)}">${icon('plan', 20)}</div>`;
  return `<div class="mitem" role="button" tabindex="0" aria-label="${esc(m.label)}"
    onclick="A.openMedia('${pid}','${m.id}')"
    onpointerdown="A.holdStart(event,'${pid}','${m.id}')" onpointerup="A.holdEnd(event)"
    onpointercancel="A.holdEnd(event)" onpointermove="A.holdEnd(event)" oncontextmenu="return false">
    ${body}
    <div class="play"><span>${icon('plan',18)}</span></div>
  </div>`;
}

/* the poster kept from the last time the plan was opened: read from the device once per id,
   and painted into whatever tile is on screen, so a render that happens while the read is
   still in flight (the first paint before the records arrive) does not lose it */
const _planPosterAsk = new Map();
async function fillPlanPosters(){
  const slots = [...document.querySelectorAll('[data-planposter]')];
  if (!slots.length) return;
  for (const el of slots){
    const mid = el.getAttribute('data-planposter');
    if (!mid) continue;
    let u = _planPoster.get(mid) || '';
    if (!u){
      if (!_planPosterAsk.has(mid)){
        _planPosterAsk.set(mid, (async () => {
          try { const b = await Orig.get('planposter:' + mid); return b ? URL.createObjectURL(b) : ''; }
          catch(e){ return ''; }
        })());
      }
      u = await _planPosterAsk.get(mid);
      if (u) _planPoster.set(mid, u);
    }
    if (!u) continue;
    const now = document.querySelector('[data-planposter="' + mid + '"]');
    if (now && now.parentElement) now.outerHTML = `<img src="${u}" alt="" loading="lazy" decoding="async">`;
  }
}

/* ---------- the post itself, in the planner ----------
   His words: «مفيش بوست فعلي ظاهر بحجمه ونوعه ومحتواه». A planner row now carries the slide at
   the post's own ratio, the format, the day and the caption; a clip carries its still, its
   length and a play target. The picture is drawn once from the workshop and kept on the phone. */
const _postPrev = new Map();
function postIsStory(p){ const f = String((p && p.format) || ''); return f === 'story' || f === 'reel'; }
function postAspect(p){ return postIsStory(p) ? '9 / 16' : '4 / 5'; }
function postCarousel(p){ return (DB.carousels || []).find(x => x.id === ((p && p.carouselId) || '')) || null; }
function postPreviewHTML(p, big){
  const c = postCarousel(p);
  const h = big ? 262 : 62;
  const box = `height:${h}px;width:auto;aspect-ratio:${postAspect(p)};border-radius:${big ? 16 : 10}px;overflow:hidden;flex:none;position:relative;background:#161616;display:block`;
  /* a post with no workshop behind it says so, instead of a black square with a glyph */
  if (!c) return `<span style="${box};background:var(--surface2,#ecece4);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;color:#9a9a8e;text-align:center;padding:4px">${icon('image', big ? 18 : 13)}<b style="font-size:9px;font-weight:600;line-height:1.35">من غير ورشة</b></span>`;
  const items = c.items || [];
  const pics = items.filter(x => x.kind !== 'video');
  const vids = items.filter(x => x.kind === 'video');
  if (!pics.length && vids.length){
    const v = vids[0] || {};
    const d = fmtDur(v.dur);
    return `<span style="${box}${v.poster ? ';background-image:url(' + imgSrc(v.poster) + ');background-size:cover;background-position:center' : ''}">
      <span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">
        <span style="width:${big ? 46 : 26}px;height:${big ? 46 : 26}px;border-radius:50%;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;color:#fff">${icon('video', big ? 20 : 13)}</span></span>
      ${d ? `<span style="position:absolute;inset-inline-start:5px;bottom:5px;background:rgba(0,0,0,.62);color:#fff;font-size:10px;padding:1px 6px;border-radius:999px">${esc(d)}</span>` : ''}
    </span>`;
  }
  const u = _postPrev.get(p.id);
  if (u) return `<img src="${u}" alt="" style="${box};object-fit:cover">`;
  return `<span class="imghold" data-postprev="${p.id}" style="${box};display:flex;align-items:center;justify-content:center;color:#8a8a80">${icon('image', big ? 20 : 14)}</span>`;
}
/* the drawn slide lands in every copy of that post's frame on screen, however many renders
   happened while the picture was still being drawn */
async function fillPostPreviews(){
  const slots = [...document.querySelectorAll('[data-postprev]')];
  if (!slots.length) return;
  for (const el of slots){
    const pid = el.getAttribute('data-postprev');
    const p = findPost(pid);
    if (!p) continue;
    let u = _postPrev.get(pid);
    if (!u){
      try { u = await postPreviewUrl(p); } catch(e){ u = ''; }
      if (!u){
        /* nothing to draw with on this device: words, never a black square. The picture can
           be missing because it lives on another phone, or because its upload never finished. */
        document.querySelectorAll('[data-postprev="' + pid + '"]').forEach(node => {
          const box = document.createElement('span');
          box.setAttribute('role', 'img');
          box.setAttribute('aria-label', 'الصورة مش على الجهاز ده');
          box.style.cssText = node.style.cssText + ';display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;color:#9a9a8e;background:#f0f0e8;text-align:center;padding:4px';
          box.innerHTML = icon('image', 14) + '<b style="font-size:9px;font-weight:600;line-height:1.35">مش على الجهاز</b>';
          node.replaceWith(box);
        });
        continue;
      }
      _postPrev.set(pid, u);
    }
    document.querySelectorAll('[data-postprev="' + pid + '"]').forEach(node => {
      const img = document.createElement('img');
      img.src = u; img.alt = '';
      img.style.cssText = node.style.cssText + ';object-fit:cover';
      node.replaceWith(img);
    });
  }
}

function postRow(p){
  const d = parseISO(p.date);
  const proj = p.projectId ? findProject(p.projectId) : null;
  return `<button class="post" onclick="A.openPost('${p.id}')">
    <div class="when"><b>${d ? d.getDate() : ''}</b><span>${d ? AR_MONTHS_S[d.getMonth()] : ''}</span></div>
    ${postPreviewHTML(p, false)}
    <div class="pb">
      <div class="t ell">${esc(p.title || 'بوست من غير عنوان')}</div>
      <div class="m">
        <span class="pill ${tStatus(p.status).cls}">${esc(tStatus(p.status).label)}</span>
        <span class="x">${icon(fmtOf(p.format).icon,13)} ${esc(fmtOf(p.format).label)}</span>
        <span class="x">${esc(relDay(p.date))}</span>
        ${proj ? `<span class="x ell" style="max-width:110px">${esc(proj.name)}</span>` : ''}
      </div>
    </div>
  </button>`;
}

/* ---------- planner ---------- */
/* ---------- planner: a week strip, one list, one + ----------
   His words: «بفتحه فأحس إني تايه، مش عارف أضغط إيه». The tab used to offer three ways in
   (a + in the header, every day cell, a card list) and every card carried a status pill, a
   format and a sentence. Now: one + in the header, a seven-day strip (the month grid behind
   a «الشهر» toggle), and one «اللي جاي» list. Tapping a row opens the post, which is the only
   screen with details; the status is one dot on the row. */
let planWeekISO = '';     /* the Saturday the strip starts on; empty means this week */
let planMonthView = false;

function planWeekStartISO(){
  const t = new Date(); t.setHours(12, 0, 0, 0);
  const back = (t.getDay() + 1) % 7;            /* Saturday is the first column */
  t.setDate(t.getDate() - back);
  return iso(t);
}
function planWeekDates(){
  const start = parseISO(planWeekISO || planWeekStartISO());
  const out = [];
  for (let i = 0; i < 7; i++){ const d = new Date(start); d.setDate(start.getDate() + i); out.push(iso(d)); }
  return out;
}
function planMonthGrid(t){
  const first = new Date(calY, calM, 1);
  const startOffset = (first.getDay() + 1) % 7;
  const daysInMonth = new Date(calY, calM + 1, 0).getDate();
  const prevDays = new Date(calY, calM, 0).getDate();
  const cells = [];
  for (let i = startOffset - 1; i >= 0; i--) cells.push({ d: prevDays - i, date: iso(new Date(calY, calM - 1, prevDays - i)) });
  for (let d = 1; d <= daysInMonth; d++) cells.push({ d, date: iso(new Date(calY, calM, d)) });
  while (cells.length % 7) cells.push({ d: '', date: '' });
  return `<div class="cal">
    ${AR_DAYS_S.map(d => `<div class="dow">${d}</div>`).join('')}
    ${cells.map(c => {
      if (!c.date) return `<div class="day out"></div>`;
      const ps = DB.posts.filter(p => p.date === c.date);
      return `<button class="day ${c.date===t?'today':''} ${ps.length?'has':''}" onclick="A.dayOpen('${c.date}')">
        <span>${c.d}</span>
        <span class="dots">${ps.slice(0,3).map(p => `<i style="background:${statusColor(p.status)}"></i>`).join('')}</span>
      </button>`;
    }).join('')}
  </div>`;
}

/* one row: the day, the first words of the post, and its status as a single dot */
function postRowLite(p){
  const d = parseISO(p.date);
  /* the caption he wrote is `captionAr`; the row asked for a `caption` field that never
     existed, so it fell back to the title and the planner showed no words of the post */
  const words = String(p.captionAr || p.caption || p.title || 'بوست من غير كلام').replace(/\s+/g, ' ').trim();
  const head = words.length > 46 ? words.slice(0, 46) + '…' : words;
  const f = fmtOf(p.format);
  return `<button class="post" onclick="A.openPost('${p.id}')">
    <div class="when"><b>${d ? d.getDate() : ''}</b><span>${d ? AR_MONTHS_S[d.getMonth()] : ''}</span></div>
    ${postPreviewHTML(p, false)}
    <div class="pb">
      <div class="t ell">${esc(head)}</div>
      <div class="m"><span class="x">${icon(f.icon,13)} ${esc(f.label)}</span><span class="x">${esc(relDay(p.date))}</span></div>
    </div>
    <span role="button" tabindex="0" aria-label="${esc(tStatus(p.status).label)}" title="${esc(tStatus(p.status).label)}"
      onclick="event.stopPropagation();A.planStatus('${p.id}')"
      style="display:inline-flex;align-items:center;gap:5px;flex:none;margin-inline-start:6px">
      <i style="width:9px;height:9px;border-radius:50%;background:${statusColor(p.status)}"></i>
      <b style="font-size:10.5px;font-weight:600;color:var(--ink3)">${esc(tStatus(p.status).label)}</b></span>
  </button>`;
}

function viewPlan(){
  const t = todayISO();
  const soon = sortedPosts().filter(p => p.date >= t).slice(0, 14);
  const strip = planWeekDates();
  return `${brandHead()}
  <div class="pad">
    <div class="section" style="margin-top:18px">
      <div class="sechead">
        <div><h2 class="h2">الجدول</h2><p class="sub">${DB.posts.length} بوست${DB.posts.filter(p=>p.status==='ready').length ? ' · ' + DB.posts.filter(p=>p.status==='ready').length + ' جاهز للنشر' : ''}</p></div>
        <button class="iconbtn" aria-label="بوست جديد" title="بوست جديد" onclick="A.newPost()">${icon('plus',19)}</button>
      </div>
      <div class="card cardpad">
        <div class="calhead">
          <button class="iconbtn plain" onclick="A.planMove(-1)" aria-label="${planMonthView ? 'الشهر اللي فات' : 'الأسبوع اللي فات'}">${icon('back',20)}</button>
          <b>${planMonthView ? AR_MONTHS[calM] + ' ' + calY : 'الأسبوع'}</b>
          <div class="row" style="gap:6px;align-items:center">
            <button class="btn sm ${planMonthView?'tonal':'ghost'}" onclick="A.planToggleMonth()">الشهر</button>
            <button class="iconbtn plain" onclick="A.planMove(1)" aria-label="${planMonthView ? 'الشهر اللي جاي' : 'الأسبوع اللي جاي'}">${icon('fwd',20)}</button>
          </div>
        </div>
        ${planMonthView ? planMonthGrid(t) : `<div class="cal">
          ${strip.map(date => {
            const ps = DB.posts.filter(p => p.date === date);
            const d = parseISO(date);
            return `<button class="day ${date===t?'today':''} ${ps.length?'has':''}" onclick="A.dayOpen('${date}')">
              <span>${d.getDate()}</span>
              <span class="dots">${ps.slice(0,3).map(p => `<i style="background:${statusColor(p.status)}"></i>`).join('')}</span>
            </button>`;
          }).join('')}
        </div>`}
      </div>
    </div>

    <div class="section">
      <div class="sechead"><span class="eyebrow">اللي جاي</span>
        <a class="link" href="#/board">لوحة الحالة ${icon('fwd',14)}</a></div>
      ${soon.length ? soon.map(postRowLite).join('') : `<div class="empty" style="background:var(--surface);border:1px solid var(--line);border-radius:var(--r)"><span class="em">${icon('calendar')}</span>مفيش بوست جاي.<br>اضغط + وابدأ بوست.</div>`}
    </div>
    <div style="height:8px"></div>
  </div>`;
}

function viewBoard(){
  return `${topbar('لوحة المحتوى','الجدول',{back:'#/plan'})}
  <div class="pad">
    <p class="sub" style="margin-top:12px">كل مرحلة لوحدها. دوس على أي بوست تعدله.</p>
    ${boardColumns().map(s => {
      const items = sortedPosts().filter(p => String(p.status || '') === s.id);
      return `<div class="section">
        <div class="sechead">
          <div><span class="pill ${s.cls}"><i class="dot"></i>${esc(s.label)}</span>
            <p class="hint" style="margin-top:6px">${esc(s.hint)}</p></div>
          <span class="muted">${items.length}</span>
        </div>
        ${items.map(postRow).join('') || `<div class="empty" style="padding:16px;background:var(--surface);border:1px solid var(--line);border-radius:var(--r)">مفيش حاجة هنا</div>`}
        <button class="iconbtn plain" style="margin:8px auto 0" aria-label="ضيف في ${esc(s.label)}" title="ضيف في ${esc(s.label)}" onclick="A.newPost(null,'${s.id}')">${icon('plus',17)}</button>
      </div>`;
    }).join('')}
    <div style="height:8px"></div>
  </div>`;
}

function viewPost(id){
  const isNew = id === 'new';
  if (isNew && !draft) draft = { id:'new', title:'', projectId:'', format:'reel', status:'idea', date: todayISO(), time:'19:00', captionAr:'', captionEn:'', tags:'', notes:'' };
  const p = (draft && draft.id === id) ? draft : findPost(id);
  if (!p) return `${topbar('بوست','الجدول',{back:'#/plan'})}<div class="pad"><div class="empty">البوست مش موجود.</div></div>`;
  const proj = p.projectId ? findProject(p.projectId) : null;
  const t = todayISO();
  const d0 = new Date(); const d1 = new Date(); d1.setDate(d1.getDate()+1); const d2 = new Date(); d2.setDate(d2.getDate()+2);
  const quick = [{d:iso(d0),l:'النهاردة'},{d:iso(d1),l:'بكرة'},{d:iso(d2),l:'بعد بكرة'}];

  /* the rarely used actions (old versions, delete) live behind one «⋯» in the top bar, so the
     red delete is never one slip away from «حفظ» */
  const menuBtn = !isNew
    ? `<button class="iconbtn plain" onclick="A.postMenu('${p.id}')" aria-label="خيارات البوست" title="خيارات">${icon('dots',20)}</button>` : '';
  const fold = (k) => (window._postFold && window._postFold[k]) ? ' open' : '';
  const capState = [p.captionAr && 'عربي', p.captionEn && 'English', p.tags && 'هاشتاجات'].filter(Boolean).join(' · ');
  return `${topbar(isNew ? 'بوست جديد' : 'تعديل بوست', 'الجدول', { back:'#/plan', actions:
      `<button class="iconbtn" onclick="A.previewPost()" aria-label="معاينة">${icon('eye')}</button>` + menuBtn })}
  <div class="pad">
    <div class="section" style="margin-top:16px">

      ${(!isNew && p.carouselId) ? postViewerHTML(p) : ''}
      ${p.carouselId ? plannerPrepHTML(p) : ''}
      <div class="field"><label>عنوان البوست</label>
        <input id="pt" value="${esc(p.title)}" placeholder="مثال: ريل الصالون" oninput="A.edit('title',this.value)">
      </div>
      <div class="field"><label>المشروع</label>
        <select onchange="A.edit('projectId',this.value)">
          <option value="">من غير مشروع</option>
          ${DB.projects.map(x => `<option value="${x.id}" ${p.projectId===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>شكل البوست</label>
        <div class="seg">${FORMATS.map(f => `<button class="${p.format===f.id?'on':''}" onclick="A.edit('format','${f.id}',true)">${icon(f.icon,15)} ${esc(f.label)}</button>`).join('')}</div>
      </div>
      <div class="field"><label>المرحلة</label>
        <div class="seg wrap">${boardColumns().map(s => `<button class="${String(p.status||'')===s.id?'on':''}" onclick="A.edit('status','${s.id}',true)">${esc(s.label)}</button>`).join('')}</div>
        ${(p.carouselId && String(p.status||'') === 'published' && !(p.frozen && p.frozen.length)) ? `<p class="hint" style="margin:8px 2px 0">لما تحفظ، الصور اللي اتنشرت هتتثبت على الدرايف عشان تفضل زي ما هي.</p>` : ''}
        ${(p.frozen && p.frozen.length) ? `<p class="hint" style="margin:8px 2px 0">النسخة اللي اتنشرت متثبتة: ${p.frozen.length} ملف على الدرايف</p>` : ''}
      </div>
    </div>

    <div class="section">
      <div class="eyebrow" style="margin-bottom:10px">ميعاد النشر</div>
      <div class="two">
        <div class="field"><label>التاريخ</label><input type="date" value="${esc(p.date)}" onchange="A.edit('date',this.value)"></div>
        <div class="field"><label>الساعة</label><input type="time" value="${esc(p.time)}" onchange="A.edit('time',this.value)"></div>
      </div>
    </div>

    <details class="fold"${fold('cap')} ontoggle="(window._postFold=window._postFold||{}).cap=this.open">
      <summary><span>الكابشن والهاشتاجات <small class="muted" style="font-weight:500">${esc(capState || 'فاضي')}</small></span></summary>
      <div class="foldin">
        <div class="row" style="gap:6px;margin-bottom:10px">
          <button class="btn sm tonal" onclick="A.suggest()">${icon('sparkle',15)} اقترح من بيانات المشروع</button>
          <button class="btn sm tonal" onclick="A.copySheet()">${icon('copy',15)} انسخ</button>
        </div>
        <div class="field"><label>عربي</label>
          <textarea id="car" oninput="A.edit('captionAr',this.value)" placeholder="اكتب الكابشن العربي…">${esc(p.captionAr)}</textarea>
        </div>
        <div class="field"><label>English</label>
          <textarea id="cen" oninput="A.edit('captionEn',this.value)" placeholder="English caption…" style="direction:ltr;text-align:left">${esc(p.captionEn)}</textarea>
        </div>
        <div class="field" style="margin-bottom:0"><label>هاشتاجات</label>
          <input id="ptg" value="${esc(p.tags)}" placeholder="#تصميم_داخلي #ArtDar" oninput="A.edit('tags',this.value)">
        </div>
      </div>
    </details>
    <details class="fold"${fold('notes') || (p.notes ? ' open' : '')} ontoggle="(window._postFold=window._postFold||{}).notes=this.open">
      <summary><span>ملاحظات${p.notes ? '' : ' <small class="muted" style="font-weight:500">فاضي</small>'}</span></summary>
      <div class="foldin">
        <div class="field" style="margin-bottom:0">
          <input value="${esc(p.notes)}" placeholder="مثال: محتاج أصور السلم تاني" oninput="A.edit('notes',this.value)">
        </div>
      </div>
    </details>

    ${proj ? `<div class="section">
      <button class="card cardpad row" style="gap:12px" onclick="A.openProject('${proj.id}')">
        ${coverSrc(proj) ? `<img src="${imgSrc(coverSrc(proj))}" style="width:54px;height:54px;border-radius:17px;object-fit:cover" alt="" decoding="async">` : `<span class="ico" style="width:54px;height:54px;border-radius:17px;background:var(--surface2);display:grid;place-items:center">${icon('folder')}</span>`}
        <span class="grow" style="text-align:right"><b style="font-size:14px">${esc(proj.name)}</b><span class="muted" style="display:block;margin-top:3px">${proj.media.length} مرفق في المشروع</span></span>
        <span class="chev">${icon('fwd')}</span>
      </button>
    </div>` : ''}

    <div style="height:calc(160px + env(safe-area-inset-bottom))"></div>
  </div>
  <div class="savebar" id="savebar"><div class="sbin">
    <button class="btn primary grow" onclick="A.savePost('${isNew?'new':p.id}')">${isNew ? 'احفظ البوست' : 'حفظ التعديل'}</button>
  </div></div>`;
}

/* the save bar is fixed above the tab bar, so the primary action of a long form is always one
   tap away; it steps out of the way while he is typing so it never sits on the keyboard */
/* the build id is a unix time: show it as the date it was published */
function buildDate(b){ const n = Number(b); if (!n || n < 1e9) return String(b); try { return 'تحديث ' + new Date(n * 1000).toLocaleDateString('ar-EG', { day:'numeric', month:'short', year:'numeric' }); } catch(e){ return String(b); } }
/* only a keyboard that actually took the screen hides it: on a phone with a hardware or
   floating keyboard (and on a computer) focus alone used to make «احفظ» vanish */
function kbUp(){ const v = window.visualViewport; return !!(v && v.height < window.innerHeight * 0.78); }
document.addEventListener('focusin', e => {
  const bar = document.getElementById('savebar');
  if (bar && e.target && e.target.matches && e.target.matches('input,textarea,select')) setTimeout(() => { bar.classList.toggle('hide', kbUp()); }, 350);
});
try { if (window.visualViewport) window.visualViewport.addEventListener('resize', () => {
  const bar = document.getElementById('savebar'); if (!bar) return;
  const a = document.activeElement;
  bar.classList.toggle('hide', !!(a && a.matches && a.matches('input,textarea,select')) && kbUp());
}); } catch(e){}
document.addEventListener('focusout', () => {
  const bar = document.getElementById('savebar');
  if (!bar) return;
  setTimeout(() => {
    const a = document.activeElement;
    if (!a || !a.matches || !a.matches('input,textarea,select')) bar.classList.remove('hide');
  }, 140);
});

function previewHTML(p){
  const proj = p.projectId ? findProject(p.projectId) : null;
  const img = proj ? coverSrc(proj) : '';
  const cap = (p.captionAr || 'الكابشن هيتكتب هنا').trim();
  return `<div class="igcard">
    <div class="igh">
      <span class="av">AD</span>
      <span class="grow"><b>artdar</b><small>${esc(proj ? proj.name : 'من غير مشروع')}</small></span>
      <span class="muted">${icon('dots')}</span>
    </div>
    <div class="igimg">${img ? `<img src="${imgSrc(img)}" alt="">` : `<div style="width:100%;height:100%;display:grid;place-items:center;color:var(--ink3)">${icon('image')}</div>`}</div>
    <div class="igbody">${esc(cap)}<div class="igtags">${esc(p.tags || '')}</div></div>
  </div>`;
}

function viewAccount(){
  const d = DB.drive || {};
  const on = !!d.connected;
  const ready = !!GD.clientId;
  /* writing to Drive needs the Google client, a connection, and a session allowed to write.
     This used to be a bare identifier that was never defined anywhere, so this screen threw
     and rendered blank; the value is computed here instead of guessed */
  const canWriteDrive = !!(on && ready && !(typeof Session !== 'undefined' && Session.state === 'readonly'));
  /* one walk and one denominator: carousel slides count too, and the uploaded number can
     never print above the total (it read «25 من 24») */
  const allMedia = [];
  (DB.projects || []).forEach(p => (p.media || []).forEach(m => allMedia.push(m)));
  (DB.carousels || []).forEach(c => (c.items || []).forEach(m => allMedia.push(m)));
  const total = allMedia.length;
  const up = Math.min(total, allMedia.filter(m => m && m.driveId).length);
  const errs = allMedia.filter(m => m && m.driveState === 'error').length;
  return `${topbar('حسابك', 'الإعدادات', { back:'#/settings' })}
  <div class="pad">
    ${Sync.cardHTML()}
    <div class="section" style="margin-top:14px">
      <div class="card cardpad">
        <div class="row" style="gap:13px">
          <span style="width:48px;height:48px;border-radius:17px;display:grid;place-items:center;flex:0 0 auto;
            background:${on?'var(--olive-soft)':'var(--surface2)'};border:1px solid ${on?'var(--olive-line)':'var(--line)'};color:${on?'var(--olive-dp)':'var(--ink3)'}">${icon('cloud',22)}</span>
          <span class="grow"><b style="font-size:15px">${on ? 'داخل بحسابك' : 'مش داخل'}</b>
            <small class="muted" style="display:block;margin-top:3px">${on ? ((Session.who().email || d.account) ? '\u2066' + esc(Session.who().email || d.account) + '\u2069' : 'الحساب متوصل') : 'الدخول بيعرّف التطبيق إن الشغل ده بتاعك'}</small></span>
        </div>
        ${on ? `<p class="hint" style="margin:14px 0 0">مجلد التطبيق: ${esc(GD.appFolder)}${d.folderId && !d.mock ? ` · \u2066${esc(String(d.folderId).slice(0,10))}…\u2069` : ''}</p>` : ''}
        ${on && d.quota && d.quota.limit ? (() => {
          const used = d.quota.usage, total = d.quota.limit, pct = Math.min(100, Math.round(used / total * 100));
          const gb = n => (n >= 1e9 ? (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + ' جيجا' : Math.round(n / 1e6) + ' ميجا');
          return `<div style="margin-top:14px">
            <div class="row" style="justify-content:space-between;align-items:baseline">
              <span class="sub" style="font-size:12.5px">المساحة المستخدمة في درايف ArtDar</span>
              <span class="sub" style="font-size:12.5px">${esc(gb(used))} من ${esc(gb(total))}</span>
            </div>
            <div style="height:6px;border-radius:99px;background:var(--surface2);margin-top:8px;overflow:hidden">
              <i style="display:block;height:100%;width:${pct}%;background:var(--olive);border-radius:99px"></i>
            </div>
          </div>`;
        })() : ''}
        ${on && !canWriteDrive ? `<div class="card" style="margin-top:14px;background:var(--surface2);border-color:var(--line);padding:13px 14px">
                <span style="font-size:12.5px;line-height:1.85;color:var(--ink2)">المزامنة متوقفة مؤقتًا على الجهاز ده. اللي بتعمله متسجل على الجهاز ده، ومش بيظهر على الأجهزة التانية غير لما المزامنة ترجع.</span></div>`
          : on
          ? ''
          : (ready
            ? `<button class="btn primary block" style="margin-top:14px" onclick="A.driveConnect()">${icon('cloud',17)} اربط الدرايف بجوجل</button>`
            : `<div class="card" style="margin-top:14px;background:var(--olive-soft);border-color:var(--olive-line);padding:13px 14px">
                <span style="font-size:12.5px;line-height:1.85;color:var(--olive-dp)">الربط جاهز في التطبيق، وناقص خطوة واحدة من ناحية جوجل: معرّف التطبيق (Client ID). أول ما يتحط، الزرار ده يشتغل.</span></div>`)}
      </div>
    </div>

    <div class="section">
      <div class="list">
        ${(typeof Session !== 'undefined' && Session.signedIn()) ? `<button class="lrow" onclick="A.signOut()"><span class="ico">${icon('logout',20)}</span>
          <span class="grow"><b>خروج</b><small>شغلك بيفضل على الجهاز ده، ومش بيتمسح لما تخرج</small></span><span class="chev">${icon('fwd',18)}</span></button>` : ''}
      </div>
    </div>
    <div class="section" style="margin-top:18px">
      <div class="eyebrow" style="margin-bottom:8px">الاتصال والصور</div>
      <button class="lrow" onclick="A.toggleDiag()"><span class="ico">${icon('cloud',20)}</span>
        <span class="grow"><b>${connProblem() ? 'فيه مشكلة في الاتصال' : 'الاتصال تمام'}</b><small>${connProblem() ? 'الصور ممكن متظهرش لحد ما النت يرجع — دوس تشوف التفاصيل' : 'الصور بتوصل من درايف حسابك'}</small></span><span class="chev">${icon('fwd',18)}</span></button>
      ${diagOpen ? `<p class="hint" id="diagline" style="line-height:1.9;margin-top:8px">الإصدار ${_buildStamp ? esc(_buildStamp) : '—'} · مشاريع ${_diag('projects')} · ظهر منها ${_diag('painted')} · من غير صورة ${_diag('noCover')} · مرفقات المشاريع ${_diag('records')} · مرفقات البلانر ${_diag('plannerRecs')} · عليها Drive ${_diag('withDrive')} · عليها سيرفر ${_diag('withServer')} · عليها معرّف صورة ${_diag('withThumbId')} · موجود على الجهاز ${_diag('thumbBlobs')} · طلبات فشلت ${_diag('mediaFails')} · آخر طلب ${_diag('lastMedia')}</p>` : ''}
    </div>


    <div class="section">
      <div class="sechead"><span class="eyebrow">إيه اللي بيروح الدرايف</span><span class="muted">${up} من ${total}</span></div>
      <div class="list">
        <div class="lrow"><span class="ico">${icon('image',20)}</span><span class="grow"><b>الملف الأصلي بجودة كاملة</b><small>الصورة بترفع زي ما هي، مش النسخة المصغرة</small></span></div>
        <div class="lrow"><span class="ico">${icon('video',20)}</span><span class="grow"><b>الفيديو كامل</b><small>يتفرج عليه كله من الدرايف، أي مدة</small></span></div>
        <div class="lrow"><span class="ico">${icon('plan',20)}</span><span class="grow"><b>الـPDF والملفات</b><small>بتتفتح من الدرايف ببرنامجها الأصلي</small></span></div>
        <div class="lrow"><span class="ico">${icon('folder',20)}</span><span class="grow"><b>مجلد لكل مشروع</b><small>جوه مجلد ${esc(GD.appFolder)} في حسابك</small></span></div>
      </div>
      ${errs ? `<p class="hint" style="color:var(--danger)">${errs} مرفق مش عارف يرفع. افتح المرفق وجرب تاني.</p>` : ''}
    </div>

    <div class="section">
      <div class="card cardpad">
        <p class="hint" style="margin:0">تسجيل الدخول بيحصل على صفحة جوجل نفسها، والتطبيق مش بيشوف كلمة السر ولا بيخزنها. التطبيق بيشوف بس الملفات اللي هو رفعها بنفسه، مش باقي الدرايف.</p>
      </div>
    </div>
    ${on && canWriteDrive ? `<div class="section danger-zone">
      <button class="btn ghost block" style="color:var(--danger);border-color:var(--dangerline)" onclick="A.driveDisconnectAsk()">${icon('link',17)} افصل الدرايف من الجهاز ده</button>
    </div>` : ''}
    <div style="height:8px"></div>
  </div>`;
}

function uaLabel(){
  const ua = navigator.userAgent || '';
  const wv = /;\s*wv\)/i.test(ua) || /(Telegram|FBAN|FBAV|Instagram|Line\/)/i.test(ua);
  const m = ua.match(/SamsungBrowser\/([\d.]+)/) || ua.match(/Chrome\/([\d.]+)/) || ua.match(/Firefox\/([\d.]+)/) || ua.match(/Version\/([\d.]+).*Safari/);
  const a = ua.match(/Android\s+([\d.]+)/);
  const name = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : wv ? 'WebView' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : 'متصفح';
  return [name + (m ? ' ' + m[1].split('.')[0] : ''), a ? 'Android ' + a[1] : ''].filter(Boolean).join(' · ');
}
let _storagePaintKey = '';
function storageLine(){
  const items = (DB.projects || []).reduce((n,p) => n + (p.media || []).length, 0);
  const s = (typeof _storageInfo !== 'undefined') ? _storageInfo : null;
  const n = items + ' مرفق';
  return (s && s.usage) ? (mbText(s.usage) + ' · ' + n) : n;
}

/* the diagnostic line: reads the last storage scan, so one screenshot answers where a cover
   is lost — how many records, how many claim a local thumb, how many really have one, and
   what the last media request returned */
function _diag(k){
  const s = _storageInfo;
  if (!s) return '…';
  if (k === 'records') return s.records == null ? '…' : s.records;
  if (k === 'plannerRecs') return s.plannerRecs == null ? '…' : s.plannerRecs;
  if (k === 'withThumbId') return s.withThumbId == null ? '…' : s.withThumbId;
  if (k === 'thumbBlobs') return s.thumbBlobs == null ? '…' : (s.thumbBlobs < 0 ? '؟' : s.thumbBlobs);
  if (k === 'withDrive') return s.withDrive == null ? '…' : s.withDrive;
  if (k === 'withServer') return s.withServer == null ? '…' : s.withServer;
  if (k === 'projects') return s.projects == null ? '…' : s.projects;
  if (k === 'painted') return s.painted == null ? '…' : s.painted;
  if (k === 'noCover') return s.noCover == null ? '…' : s.noCover;
  if (k === 'mediaFails') return s.mediaFails == null ? '…' : s.mediaFails;
  return s.lastMedia || '—';
}
let diagOpen = false;
/* the only question this screen answers without being asked is whether something is wrong.
   A wall of counters belongs behind a tap, not on the screen he opens to change a setting. */
function connProblem(){
  try{
    const fails = Number(_diag('mediaFails')) || 0;
    if (fails > 0) return true;
    if (typeof Sync !== 'undefined' && Sync.failedPull && Sync.failedPull()) return true;
    if (typeof Drive !== 'undefined' && !Drive.connected() && (DB.projects || []).some(p => (p.media || []).length)) return true;
  }catch(e){}
  return false;
}
/* one action between the two looks: the attribute on <html> does the rest. The choice is kept
   on this device as well, because DB.settings travels through sync and a look is a device
   preference: the phone can stay gold while another device stays olive. */
function palNow(){
  try { const v = localStorage.getItem('artdar.pal'); if (v) return v === 'gold' ? 'gold' : 'olive'; } catch(e){}
  return (DB.settings && DB.settings.palette) === 'gold' ? 'gold' : 'olive';
}
function applyPalette(){
  try { document.documentElement.setAttribute('data-pal', palNow()); } catch(e){}
}
/* the palette stays off the live site: the switch only exists on a preview deployment, so the
   olive look is the only look in production until he asks for the gold. The gold CSS and the
   helpers above stay in the tree, dormant. */
const PAL_UI = (() => { try { const h = location.hostname; return h === 'localhost' || h === '127.0.0.1' || (/(^|\.)pages\.dev$/.test(h) && h !== 'artdar.pages.dev'); } catch(e){ return false; } })();
function setPalette(p){
  const v = (p === 'gold') ? 'gold' : 'olive';
  try { localStorage.setItem('artdar.pal', v); } catch(e){}
  try { DB.settings.palette = v; save(); } catch(e){}
  applyPalette();
  try { render(); } catch(e){}
  try { toast(v === 'gold' ? 'الأسود والأبيض والذهبي' : 'الزيتوني'); } catch(e){}
}
function viewSettings(){
  const kb = storageKB();
  const pct = Math.min(100, Math.round(kb / 5120 * 100));
  const mediaCount = DB.projects.reduce((n,p)=>n+p.media.length,0);
  /* the number comes from the stores themselves; ask once when the page is opened and
     redraw if it arrived while he is still looking at it */
  try {
    /* the row is painted before the numbers are known, so read them again a few times and
       redraw only when something actually changed (the hash here is '#/settings', so the
       guard has to ask the router, not compare the string) */
    if (typeof refreshStorage === 'function'){
      [0, 500, 2000].forEach(d => setTimeout(() => {
        refreshStorage().then(s => {
          try {
            const key = (s.usage || 0) + '|' + (s.items || 0);
            if (routeOf() === '/settings' && key !== _storagePaintKey){ _storagePaintKey = key; render(); }
          } catch(e){}
        }).catch(() => {});
      }, d));
    }
  } catch(e){}
  return `${brandHead()}
  <div class="pad">
    <div class="section">
      <div class="sechead"><span class="eyebrow">النسخ الاحتياطي</span></div>
      <div class="list">
        <button class="lrow" onclick="A.exportBackup()"><span class="ico">${icon('download',20)}</span>
          <span class="grow"><b>نزّل نسخة من البيانات</b>${backupHintHTML()}</span><span class="chev">${icon('fwd',18)}</span></button>
        <label class="lrow" style="cursor:pointer"><span class="ico">${icon('upload',20)}</span>
          <span class="grow"><b>استرجع من نسخة</b><small>اختار الملف اللي نزلته</small></span><span class="chev">${icon('fwd',18)}</span>
          <input type="file" accept="application/json,.json" style="display:none" onchange="A.importBackup(this.files[0])"></label>
      </div>
      <p class="hint">شغلك محفوظ في درايف ArtDar بتاع حسابك، وبيظهر على أي جهاز تدخل منه بنفس الحساب. النسخة دي زيادة للاحتياط، لو حبيت تحتفظ بنسخة على جهازك.</p>
    </div>

    <div class="section" style="margin-top:18px">
      <div class="eyebrow" style="margin-bottom:10px">الحساب</div>
      <div class="list">
        <button class="lrow" onclick="A.go('#/account')"><span class="ico">${icon('cloud',20)}</span>
          <span class="grow"><b>حسابك</b><small>${DB.drive && DB.drive.connected ? ('داخل' + ((Session.who().email || DB.drive.account) ? ' · \u2066' + esc(Session.who().email || DB.drive.account) + '\u2069' : '')) : 'مش داخل · الدخول بيعرّف التطبيق عليك'}</small></span><span class="chev">${icon('fwd',18)}</span></button>
      </div>
    </div>

    <div class="section">
      <div class="eyebrow" style="margin-bottom:10px">مساعدة</div>
      <div class="list">
        <button class="lrow" onclick="A.help()"><span class="ico">${icon('help',20)}</span>
          <span class="grow"><b>إزاي بيشتغل التطبيق</b><small>شرح سريع لكل حاجة</small></span><span class="chev">${icon('fwd',18)}</span></button>
        <button class="lrow" onclick="A.showOnb()"><span class="ico">${icon('sparkle',20)}</span>
          <span class="grow"><b>شوف المقدمة تاني</b><small>الجولة اللي ظهرت أول مرة</small></span><span class="chev">${icon('fwd',18)}</span></button>
      </div>
    </div>

    ${PAL_UI ? `<div class="section">
      <div class="sechead"><span class="eyebrow">الشكل</span></div>
      <div class="card cardpad">
        <div class="row" style="gap:10px">
          <span class="grow"><b style="font-size:14.5px">اللون</b>
            <small class="muted" style="display:block;margin-top:2px">${palNow() === 'gold' ? 'أسود وأبيض وذهبي' : 'زيتوني (الأصلي)'}</small></span>
          <button class="btn sm tonal" onclick="setPalette('${palNow() === 'gold' ? 'olive' : 'gold'}')">${palNow() === 'gold' ? 'رجّع الزيتوني' : 'جرّب الذهبي'}</button>
        </div>
      </div>
    </div>` : ''}

    ${(() => { const n0 = [...(DB.projects || []), ...(DB.posts || []), ...(DB.carousels || [])].reduce((k, r) => k + ((r && r.prev) ? r.prev.length : 0), 0); return n0 ? '' : '<!--'; })()}
    <div class="section">
      <div class="sechead"><span class="eyebrow">المحتوى</span></div>
      <div class="list">
        ${(() => { const n = [...(DB.projects || []), ...(DB.posts || []), ...(DB.carousels || [])].reduce((k, r) => k + ((r && r.prev) ? r.prev.length : 0), 0); return n ? `<button class="lrow" onclick="A.clearAllPrev()"><span class="ico">${icon('reset',20)}</span>
          <span class="grow"><b>نسخ سابقة محفوظة</b><small>${n} نسخة — بيانات مشاريع اتعدلت من جهازين في نفس الوقت. مش صور، ومش واخدة مساحة من الدرايف</small></span><span class="chev">${icon('fwd',18)}</span></button>` : ''; })()}
      </div>
    </div>
    ${(() => { const n0 = [...(DB.projects || []), ...(DB.posts || []), ...(DB.carousels || [])].reduce((k, r) => k + ((r && r.prev) ? r.prev.length : 0), 0); return n0 ? '' : '-->'; })()}

    <div class="section">
      <div class="card cardpad">
        <div class="row" style="gap:13px">
          <img src="${window.ARTDAR_LOGO_SRC || ''}" alt="ArtDar" style="width:48px;height:48px;border-radius:17px;object-fit:cover;display:block;border:1px solid var(--olive-line)">
          <span class="grow"><b style="font-size:15px">ArtDar Robot</b><span class="muted" style="display:block">استوديو محتوى ArtDar</span></span>
          <span class="muted">v${APP_VERSION}${window.APP_BUILD ? ' · ' + esc(buildDate(window.APP_BUILD)) : ''}</span>
        </div>
        <p class="hint" style="margin-top:14px">شغلك كله محفوظ في درايف ArtDar بتاع حسابك، وهو المكان الوحيد اللي بيتحفظ فيه. الدخول بحسابك بيقول للتطبيق شغل مين ده، مش بيحفظ حاجة على حسابك. الصور اللي بتشوفها هنا نسخ صغيرة محفوظة عند السيرفر عشان تفتح بسرعة، والأصل بجودته الكاملة بيتفتح من الدرايف لما تدوس عليه.</p>
        <p class="hint" style="margin-top:8px;opacity:.7">المتصفح: ${esc(uaLabel())}</p>
      </div>
    </div>

    <div class="section danger-zone">
      <div class="eyebrow" style="margin-bottom:10px">منطقة الخطر</div>
      <div class="list">
        <button class="lrow" onclick="A.wipeEverything()"><span class="ico" style="background:var(--dangerbg);color:var(--danger)">${icon('trash',20)}</span>
          <span class="grow"><b style="color:var(--danger)">امسح كل حاجة</b><small>المشاريع والبوستات والورشة والعملاء — وملفاتهم تروح سلة الدرايف</small></span><span class="chev">${icon('fwd',18)}</span></button>
        <button class="lrow" onclick="A.resetAll()"><span class="ico" style="background:var(--dangerbg);color:var(--danger)">${icon('reset',20)}</span>
          <span class="grow"><b style="color:var(--danger)">ابدأ من الأول</b><small>يمسح كل حاجة من الجهاز ده</small></span><span class="chev">${icon('fwd',18)}</span></button>
      </div>
    </div>
    <div style="height:8px"></div>
  </div>`;
}


/* The walk-through: every picture in this project whose quality is not proven, in one place,
   with the one thing he can do about it. A list of questions, not a list of faults. */
function qualitySection(p){
  try{
    /* the answer comes from the file, so ask for it from here: once per record, quietly */
    try { if (window.QualityProbe) QualityProbe.queue(p.id); } catch(e){}
    const asked = (p.media || []).filter(m => isImage(m) && !m.supersededBy && !m.qualityAck);
    /* a record still being measured is not a question for him, so it is not in the list */
    const list = asked.filter(m => { const q = qualityOf(m); return q === 'suspected-copy' || q === 'unknown'; });
    if (!list.length) return '';
    const suspected = list.filter(m => qualityOf(m) === 'suspected-copy').length;
    return `<div class="qsec">
      <div class="qhead"><b>${list.length} صورة محتاجة تتأكد</b>
        <span>${suspected ? `${suspected} منها ممكن تكون نسخة مصغّرة، والباقي مقدرناش نقرا الملف. ` : 'مقدرناش نقرا الملف ده. '}مش بنغيّر أي صورة غير لما تختار الأصل بنفسك.</span></div>
      ${list.map(m => `<div class="qrow" role="button" tabindex="0" onclick="A.openMedia('${p.id}','${m.id}')">
        <span class="qthumb">${picFor(m) ? `<img src="${imgSrc(picFor(m))}" alt="" loading="lazy">` : icon('image',18)}</span>
        <span class="qtext"><b>${esc(m.label || 'صورة')}</b><span>${esc(qualityLabel(m).text)}</span></span>
        <span class="chev">${icon('fwd',18)}</span>
      </div>`).join('')}
    </div>`;
  }catch(e){ return ''; }
}
