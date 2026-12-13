/* ---------- الورشة: صانع الكاروسيل ---------- */
const Studio = {
  items: [],       // {id, name, kind:'image'|'video', url, m}
  ratio: '4:5',
  format: 'carousel',   /* carousel/post sizes or the story size: the format picks the set */
  band: false,          /* only read for a story: the band is always on a carousel */
  frame: 'bar',   // 'bar' (bottom) | 'strip' (left vertical)
  /* the two frame buttons only change which preview is drawn. Re-rendering the whole screen
     rebuilt the page under his finger and the content above the card shrank and grew back,
     which is the jitter he saw. The card's own state is updated in place instead. */
  setFrame(f){
    if (this.frame !== f) this.dropOut('شكل الإطار اتغيّر — جهّز الكاروسيل تاني.');
    if (this.frame === f) return;
    this.frame = f;
    try {
      [...document.querySelectorAll('.fopt')].forEach(function(b){
        const m = /setFrame\('([a-z]+)'\)/.exec(b.getAttribute('onclick') || '');
        if (m) b.classList.toggle('on', m[1] === f);
      });
    } catch(e){}
    try { studioDrawPreviews(); } catch(e){}
    try { save(); } catch(e){}
    try { Studio.persist(); } catch(e){}
  },
  get line(){ return (DB.settings && DB.settings.frameLine) || ''; },
  setLine(v){ DB.settings.frameLine = String(v || '').trim(); DB.settings.frameLineAt = Date.now(); save(); this.dropOut('السطر تحت الاسم اتغيّر — جهّز الكاروسيل تاني.'); A.studioRerender(); },
  out: [],         // {blob, url, name}
  exporting: false, // true while drawing the file: the counter is left out
  busy: false,
  safe: false,
  MAX: 20,
  /* the canvas a picture gets on its own: exactly its proportions, capped at 2160 on the long
     side, and never taller than a 9:16 story — a taller picture gets side bars instead of a
     canvas no platform accepts. One canvas per slide, because each picture has its own shape. */
  /* Instagram's own sizes, and nothing else: a carousel or a post is 4:5, 1:1 or 3:4, a story
     or a reel is 1080x1920. A file at any other size is a file the platforms will crop. */
  allowed(){
    if (this.format === 'story') return [[1080, 1920]];
    return [[1080, 1350], [1080, 1080], [1080, 1440]];
  },
  /* «صورة كاملة» keeps its promise (nothing of his is cut, the rest is the picture's own
     blurred backdrop) without leaving the platform's sizes: the canvas takes the allowed size
     nearest the picture's own proportions. */
  nearestAllowed(iw, ih){
    if (!iw || !ih) return null;
    const r = iw / ih;
    let best = null, bestD = Infinity;
    for (const d of this.allowed()){
      const dist = Math.abs(Math.log((d[0] / d[1]) / r));
      if (dist < bestD){ bestD = dist; best = d; }
    }
    return best;
  },
  setFormat(f){
    const next = f === 'story' ? 'story' : 'carousel';
    if (this.format === next) return;
    this.format = next;
    if (!this.allowed().some(d => (d[0] + 'x' + d[1]) === (Studio.dims()[0] + 'x' + Studio.dims()[1]))){
      const r = (this.RATIOS || []).find(x => x.w === this.allowed()[0][0] && x.h === this.allowed()[0][1]);
      if (r) this.ratio = r.k;
    }
    if (next === 'story') this.ratio = '9:16';
    this.dropOut('الشكل اتغيّر — دوس «جهّز الكاروسيل» تاني.');
    this.clearOut(); A.studioRerender();
  },
  hasVideo(){ return (this.items || []).some(it => it.kind === 'video'); },
  /* the band belongs to the picture, not to a story or a clip: always on a carousel, a choice
     on a story (off until he asks), never on a video, because a video is never re-encoded. */
  bandOn(){ return !this.hasVideo() && (this.format !== 'story' || this.band === true); },
  toggleBand(){ this.band = !this.band; this.dropOut('شريط اللوجو اتغيّر — جهّز الكاروسيل تاني.'); this.clearOut(); A.studioRerender(); },
  fitDimsFor(it){
    const iw = it && it.w, ih = it && it.h;
    if (!iw || !ih) return null;
    const near = this.nearestAllowed(iw, ih);
    if (near) return near;
    let W = iw, H = ih;
    const long = Math.max(W, H), cap = 2160;
    if (long > cap){ const k = cap / long; W = Math.round(W * k); H = Math.round(H * k); }
    const floorW = Math.round(H * 0.5625);
    if (W < floorW) W = floorW;
    return [W, H];
  },
  dims(){
    /* «صورة كاملة» is a frame, not a ratio: the canvas takes the FIRST picture's own
       proportions (the one the frame follows), so the file carries the whole picture with
       nothing cropped and no bands. The old code took the first picture that happened to
       carry a size, which on a real carousel could be a different, portrait picture: that is
       how a landscape render came out on a tall canvas with black above and below it. */
    if (this.fit){
      const first = (this.items || [])[0] || null;
      const sized = (first && first.w && first.h) ? first : ((this.items || []).find(x => x.w && x.h) || null);
      const d = this.fitDimsFor(sized);
      if (d) return d;
      return this.allowed()[0];      /* no measured picture yet: a real platform size, never a guess */
    }
    if (this.ratio === '3:4') return [1080, 1440];
    if (this.ratio === '9:16') return [1080, 1920];
    /* the ratio table below owns every size: one row per chip, so a chip cannot exist on
       screen with a size nobody wrote down, and a new ratio gets its export size with it */
    const r = (Studio.RATIOS || []).find(x => x && x.k === this.ratio);
    if (r && r.w && r.h) return [r.w, r.h];
    return [1080, 1350];            /* 4:5 — the carousel size */
  },
  toggleSafe(){ this.safe = !this.safe; A.studioRerender(); },
  /* what survives once the platform has its way with the frame, computed from the chip:
     - the profile grid shows a 1:1 centre square of every post, so a 4:5 or 3:4 frame keeps
       a square and loses the rest;
     - a story is covered by the app's own UI at the top and the bottom, so 9:16 keeps the
       middle and loses a strip at each end (250 of 1920, the usual allowance);
     - «صورة كاملة» is the picture's own frame, nothing crops it, and a square frame has no
       crop in it either: both get no box at all. */
  safeBox(W, H){
    if (this.fit) return null;
    if (this.ratio === '9:16'){
      const strip = Math.round(H * 0.13);
      const h = H - strip * 2;
      if (h <= 0) return null;
      return { x:0, y:strip, w:W, h };
    }
    const side = Math.min(W, H);
    if (side >= W && side >= H) return null;          /* already square: nothing is cut */
    return { x: Math.round((W - side) / 2), y: Math.round((H - side) / 2), w:side, h:side };
  },
  /* fill the frame (crop) is the default; fit shows the whole picture with a colour behind it.
     Changing either one throws the prepared slides away, otherwise the download, the ZIP and the
     PDF would hand out files drawn with the previous setting. */
  fit: false,
  fitBg: '#000000',
  /* where each picture sits inside its frame: z is a multiplier on the fitted size, fx/fy are
     offsets as a fraction of the canvas. Empty means the fitted default (whole picture, blurred
     backdrop in the leftover space). The exporter reads exactly these numbers. */
  place: {},
  /* every picture carries its own answer to one question: does it fill the frame (crop, he picks
     the part) or stay whole with the blurred backdrop around it. Default is whole, because that
     is what the slides did before and nothing of his work is cut unless he says so. */
  mode: {},
  modeOf(it){ return (it && this.mode[it.id]) === 'crop' ? 'crop' : 'fit'; },
  setMode(it, m){
    if (!it) return;
    if (m === 'crop') this.mode[it.id] = 'crop'; else delete this.mode[it.id];
  },
  placeOf(it){ return (it && this.place[it.id]) || null; },
  resetPlace(it){ if (it) delete this.place[it.id]; },
  clearOut(){
    try { (this.out || []).forEach(o => { try { URL.revokeObjectURL(o.url); } catch(e){} }); } catch(e){}
    this.out = [];
  },
  /* the ready set is only ever the set built with the settings on screen right now. Change a
     setting and it stops being his file: drop it, and keep one line saying why it went, so the
     block never just disappears (he was handed a 1080x1350 render under a 9:16 header). */
  stale: '',
  autoOpened: false,
  dropOut(why){
    if (!(this.out || []).length) return;
    this.clearOut();
    this.stale = why || '';
  },
  /* ONE chip at a time: «صورة كاملة» is the fourth frame, not a switch on top of the other
     three. Picking a ratio drops it, and picking it drops the ratio highlight. */
  setFit(v){
    this.fit = !!v;
    this.dropOut('المقاس اتغيّر — دوس «جهّز الكاروسيل» تاني عشان الصور تطلع بالمقاس الجديد.');
    this.clearOut(); A.studioRerender();
  },
  setFull(){
    this.fit = true;
    this.dropOut('بقى «صورة كاملة» — دوس «جهّز الكاروسيل» تاني عشان الصور تطلع بمقاس الصورة.');
    this.clearOut(); A.studioRerender();
    /* «صورة كاملة» follows the first picture's own pixels, so the size line and the export
       need a real size. A saved carousel and a fresh upload both arrive with none, and the
       line used to announce the leftover ratio (1080x1920) instead of the picture's size. */
    if (!(this.items || []).some(x => x.w && x.h)){
      this.measureFirst().then(it => {
        if (it) A.studioRerender();
        /* the card holds a small copy; the size line must name the size the file comes out
           at, so read the original once and correct the line if it is bigger */
        this.measureOriginal().then(o => { if (o) A.studioRerender(); });
      });
    }
  },
  async measureOriginal(){
    const first = (this.items || [])[0];
    if (!first || typeof studioEl !== 'function') return null;
    try {
      const el = await studioEl(first);
      const w = el && (el.videoWidth || el.naturalWidth || 0);
      const h = el && (el.videoHeight || el.naturalHeight || 0);
      studioRelease(el);
      if (w && h && (w !== first.w || h !== first.h)){ first.w = w; first.h = h; return first; }
    } catch(e){}
    return null;
  },
  /* read the size of the first picture off the picture itself, once, and keep it on the item */
  async measureFirst(){
    const first = (this.items || [])[0];
    if (!first) return null;
    if (first.w && first.h) return first;
    const src = first.url || first.thumb || (first.m && (first.m.src || first.m.poster)) || '';
    if (src){
      const size = await new Promise(res => {
        const im = new Image();
        let done = false;
        const fin = (w, h) => { if (done) return; done = true; res((w && h) ? [w, h] : null); };
        im.onload = () => fin(im.naturalWidth, im.naturalHeight);
        im.onerror = () => fin(0, 0);
        setTimeout(() => fin(0, 0), 5000);
        try { im.src = src; } catch(e){ fin(0, 0); }
      });
      if (size){ first.w = size[0]; first.h = size[1]; return first; }
    }
    /* a record whose picture lives on Drive carries no src of its own, and the card in the
       studio already holds the decoded picture: read the size off that card instead */
    for (let i = 0; i < 20; i++){
      const card = document.querySelectorAll('.stgrid .stcard')[0];
      const im = card && card.querySelector('img');
      if (im && im.naturalWidth && im.naturalHeight){
        first.w = im.naturalWidth; first.h = im.naturalHeight;
        return first;
      }
      await new Promise(r => setTimeout(r, 250));
    }
    return null;
  },
  setFitBg(c){
    const v = String(c || '').trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(v)) return;
    this.fitBg = v.toLowerCase(); this.dropOut('لون الفراغ اتغيّر — جهّز الكاروسيل تاني.'); this.clearOut(); A.studioRerender();
  },
  makeFirst(id){
    const i = this.items.findIndex(x => x.id === id);
    if (i <= 0) return;
    const it = this.items.splice(i, 1)[0];
    this.items.unshift(it);
    A.studioRerender();
    toast('بقى أول صورة في الكاروسيل');
  },
  setRatio(r){
    const changed = (this.ratio !== r) || this.fit;
    this.ratio = r;
    if (this.fit){ this.fit = false; this.clearOut(); }
    if (changed) this.dropOut('المقاس اتغيّر — دوس «جهّز الكاروسيل» تاني عشان الصور تطلع بالمقاس الجديد.');
    A.studioRerender();
  },
  count(){ return this.items.length; },
  async addAny(files){
    const arr = [...(files || [])];
    const ok = arr.filter(f => /^(image|video)\//.test(f.type || ''));
    if (ok.length < arr.length) toast('سيبنا الملفات اللي مش صور أو فيديو');
    if (ok.length) this.addFiles(ok);
  },
  async addFiles(files){
    let arr = [...files];
    if (!arr.length) return;
    const room = this.MAX - this.items.length;
    if (room <= 0){ toast('الحد الأقصى ' + this.MAX + ' صورة في الكاروسيل'); return; }
    if (arr.length > room){ arr = arr.slice(0, room); toast('هيضيف أول ' + room + ' بس — الحد ' + this.MAX); }
    for (const f of arr){
      const kind = (f.type || '').startsWith('video/') ? 'video' : 'image';
      const it = { id: 'st-' + Date.now() + '-' + Math.random().toString(36).slice(2,7), name: f.name || (kind === 'video' ? 'فيديو' : 'صورة'), kind, url: URL.createObjectURL(f), m: null, bytes: f.size || 0 };
      this.items.push(it);
      try { Orig.put(it.id, f); } catch(e){}
    }
    A.studioRerender();
    toast('اتضاف ' + arr.length + ' للورشة — بيترفع لما تحفظ الكاروسيل');
  },
  addMedia(pid, mid){
    if (this.items.length >= this.MAX){ toast('الحد الأقصى ' + this.MAX + ' صورة في الكاروسيل'); return; }
    const p = DB.projects.find(x => x.id === pid);
    const m = p && p.media.find(x => x.id === mid);
    if (!m) return;
    const kind = isVideo(m) ? 'video' : 'image';
    const thumb = kind === 'video' ? (m.poster || '') : (m.src || '');
    this.items.push({ id: 'st-' + Date.now() + '-' + Math.random().toString(36).slice(2,7), name: m.label || mKind(m.kind).label, kind, url: null, thumb, m, pid });
    closeSheet();
    A.studioRerender();
    toast('اتضاف من ' + p.name);
  },
  del(id){ this.items = this.items.filter(i => i.id !== id); this.invalidate(); A.studioRerender(); },
  /* an export is only valid for the set it was built from: after an add, a delete or a
     reorder the old result must not stand in for the new one */
  invalidate(){
    try { (this.out || []).forEach(o => { try { URL.revokeObjectURL(o.url); } catch(e){} }); } catch(e){}
    this.out = [];
  },
  move(id, d){
    const i = this.items.findIndex(x => x.id === id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= this.items.length) return;
    const t = this.items[i]; this.items[i] = this.items[j]; this.items[j] = t;
    A.studioRerender();
  },
  clear(){ this.items = []; this.invalidate(); A.studioRerender(); },
  clearAsk(){ confirmSheet('تفضّي الورشة؟', 'الصور هتتشال من الورشة بس. المشاريع والحاجات المحفوظة مش هتتلمس.', 'فضّي', () => this.clear()); },
  savedSheet(){
    openSheet(`<div class="sheethead"><div><h3>المحفوظ في الورشة</h3></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      ${studioSavedListHTML()}`);
  },
  /* The tile shows the picture and one chip; the order controls live here, in words, so the
     photograph is not covered by four glyph buttons. The number badge still shows the order. */
  actions(id){
    const i = this.items.findIndex(x => x.id === id);
    if (i < 0) return;
    const it = this.items[i], n = this.items.length;
    const off = 'disabled aria-disabled="true" style="opacity:.45;pointer-events:none"';
    openSheet(`<div class="sheethead"><div><h3>الصورة ${i + 1} من ${n}</h3>
        <p class="sub" style="margin-top:4px">${esc(it.name)}</p></div>
        <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <button class="btn tonal block" ${i === 0 ? off : ''} onclick="Studio.makeFirst('${id}');A.closeSheet()">خلّيها الأول</button>
      <button class="btn tonal block" style="margin-top:8px" ${i === 0 ? off : ''} onclick="Studio.move('${id}',-1);A.closeSheet()">طلّعها فوق</button>
      <button class="btn tonal block" style="margin-top:8px" ${i === n - 1 ? off : ''} onclick="Studio.move('${id}',1);A.closeSheet()">نزّلها تحت</button>
      <button class="btn tonal block" style="margin-top:8px" onclick="Studio.del('${id}');A.closeSheet()">شيلها من الكاروسيل</button>`);
  }
};

/* ---------- سحب لإعادة الترتيب: المقبض بس، والترتيب بيتغيّر وهو بيسحب ---------- */
(function studioDrag(){
  let drag = null;
  const cardsIn = () => [...document.querySelectorAll('.stgrid .stcard')];
  /* the DOM is the order: Studio.items follows it, so the export comes out the way it looks */
  const sync = () => {
    const ids = cardsIn().map(c => { const g = c.querySelector('[data-grab]'); return g ? g.getAttribute('data-grab') : ''; }).filter(Boolean);
    const byId = new Map(Studio.items.map(x => [x.id, x]));
    const next = ids.map(id => byId.get(id)).filter(Boolean);
    if (next.length === Studio.items.length){ Studio.items = next; try { Studio.persist(); } catch(e){} }
    cardsIn().forEach((c, k) => { const n = c.querySelector('.stnum'); if (n) n.textContent = String(k + 1); });
  };
  document.addEventListener('pointerdown', e => {
    const g = e.target && e.target.closest ? e.target.closest('.stgrab') : null;
    if (!g) return;
    /* the drag starts only here, so a thumb anywhere else still scrolls the list */
    e.preventDefault();
    drag = { id: g.getAttribute('data-grab') };
    const card = g.closest('.stcard');
    if (card) card.classList.add('dragging');
    const move = ev => {
      if (!drag) return;
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const tc = el && el.closest ? el.closest('.stcard') : null;
      const grid = document.querySelector('.stgrid');
      const mine = document.querySelector('.stcard.dragging');
      if (!tc || !grid || !mine || tc === mine) return;
      const cards = [...grid.querySelectorAll('.stcard')];
      const from = cards.indexOf(mine), to = cards.indexOf(tc);
      if (from < 0 || to < 0 || from === to) return;
      grid.insertBefore(mine, from < to ? tc.nextSibling : tc);
      sync();
    };
    const up = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      document.querySelectorAll('.stcard.dragging').forEach(c => c.classList.remove('dragging'));
      if (drag){
        drag = null;
        sync();
        try { Studio.clearOut(); } catch(e){}
        try { A.studioRerender(); } catch(e){}
      }
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  }, { passive: false });
})();

/* ---------- الورشة: الكاروسيلات المحفوظة ---------- */
Studio.currentId = null;

/* A saved workshop's title: his own name when he gave one, otherwise what the thing is plus
   the first file in it, so a list of seventeen rows does not read «كاروسيل» seventeen times.
   Derived at render, so old records are covered without rewriting them. */
function studioTitleOf(c){
  const nm = String((c && c.name) || '').trim();
  const items = (c && c.items) || [];
  const vids = items.filter(x => x.kind === 'video');
  const pics = items.filter(x => x.kind !== 'video');
  const what = (c && c.format === 'story') ? 'ستوري' : (pics.length > 1 ? 'كاروسيل' : (vids.length ? 'فيديو' : 'صورة'));
  const real = nm && nm !== 'كاروسيل' && nm !== what;
  const first = items[0] || {};
  const tag = String(first.label || first.name || '').replace(/\.[A-Za-z0-9]{2,5}$/, '').trim();
  if (real) return nm;
  return tag ? (what + ' — ' + tag) : what;
}
function studioWhen(c){
  const t = Number((c && c.updatedAt) || (c && c.createdAt) || 0);
  if (!t) return '';
  const d = new Date(t);
  return d.toLocaleDateString('ar-EG', { day:'numeric', month:'numeric' }) + ' · ' + d.toLocaleTimeString('ar-EG', { hour:'2-digit', minute:'2-digit' });
}

async function studioFolder(){
  if (!Drive.connected() || Drive.mock()) return '';
  if (DB.drive.studioFolderId) return DB.drive.studioFolderId;
  if (!DB.drive.folderId) DB.drive.folderId = await Drive.findOrCreateFolder(GD.appFolder, '');
  DB.drive.studioFolderId = await Drive.findOrCreateFolder('الورشة', DB.drive.folderId);
  save();
  return DB.drive.studioFolderId;
}

Studio.itemToRec = async function(it){
  const base = { id:it.recId || ('ci-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), kind:it.kind === 'video' ? 'video' : 'image', name:it.name || '' };
  /* his choice for this picture travels with the picture: crop or whole, and where he put it */
  if (it.mode === 'crop') base.mode = 'crop';
  const pl = Studio.placeOf(it);
  if (pl) base.place = { z: pl.z || 1, fx: pl.fx || 0, fy: pl.fy || 0 };
  if (it.m){
    if (it.m.driveId) base.driveId = it.m.driveId;
    else if (it.m.src) base.src = it.m.src;
    if (it.m.poster) base.poster = it.m.poster;
    base.mime = it.m.mime || (it.kind === 'video' ? 'video/mp4' : 'image/jpeg');
    base.label = it.m.label || it.name || '';
    if (it.kind === 'video'){
      base.dur = Number(it.m.dur || it.dur || 0) || 0;
      base.bytes = Number(it.m.bytes || 0) || 0;
      /* a clip with no file on the server keeps its bytes on the device, under the record id:
         before this, re-saving a clip that had no driveId copied nothing at all and the file
         was gone from every screen. */
      if (!base.driveId){
        let have = null;
        try { have = await Orig.get(base.id) || (it.m.id ? await Orig.get(it.m.id) : null); } catch(e){}
        if (have){
          try { if (it.m.id && it.m.id !== base.id) await Orig.put(base.id, have); } catch(e){}
          base.localOnly = true;
          base.bytes = have.size || base.bytes;
          if (!base.poster){ const meta = await videoMeta(have); base.poster = meta.poster || ''; if (!base.dur) base.dur = meta.dur; }
        }
      }
    }
    return base;
  }
  try {
    const blob = await (await fetch(it.url)).blob();
    const mime = blob.type || (it.kind === 'video' ? 'video/mp4' : 'image/jpeg');
    base.mime = mime; base.label = it.name || '';
    if (it.kind === 'video'){
      /* never re-encoded, never dropped: the still, the length and the size come from the
         clip itself, then it goes to Drive, and if Drive refuses the bytes stay on the phone */
      const file = new File([blob], it.name || 'clip.mp4', { type:mime });
      const meta = await videoMeta(file);
      base.poster = meta.poster || ''; base.dur = meta.dur || 0; base.w = meta.w || 0; base.h = meta.h || 0; base.bytes = blob.size || 0;
      if (Drive.connected() && !Drive.mock()){
        try {
          const folderId = await studioFolder();
          base.driveId = (await Drive.upload({ id:'studio', name:'الورشة', driveFolderId:folderId }, { id:base.id, label:it.name, mime }, file)) || '';
        } catch(e){ base.driveError = String((e && e.message) || e).slice(0, 120); }
      }
      if (!base.driveId){
        base.localOnly = true;
        try { await Orig.put(base.id, blob); } catch(e){}
      }
      return base;
    }
    let uploaded = false;
    if (Drive.connected() && !Drive.mock()){
      try {
        const folderId = await studioFolder();
        const file = new File([blob], it.name || 'slide', { type:mime });
        base.driveId = (await Drive.upload({ id:'studio', name:'الورشة', driveFolderId:folderId }, { id:base.id, label:it.name, mime }, file)) || '';
        uploaded = !!base.driveId;
      } catch(e){ base.driveError = String((e && e.message) || e).slice(0, 120); }
    }
    /* a picture whose upload failed keeps a copy on the phone: the same rule as the clip, so a
       refused upload can never leave a saved workshop holding a name with no picture */
    if (!uploaded){
      base.localOnly = true;
      base.src = await compressImage(new File([blob], it.name || 'slide.jpg', { type:mime }), 1400, 0.82);
      base.mime = 'image/jpeg';
    }
  } catch(e){ base.missing = true; }
  return base;
};

/* Everything that changes the picture, in one string: the planner entry keeps its hash, so an
   entry can tell when the workshop moved under it instead of trusting a stale render. */
Studio.recipeOf = function(c){
  const items = ((c && c.items) || []).map(x => [
    x.id || '', x.kind || 'image', x.mode || 'fill', x.driveId || x.src || '', x.label || '',
    x.place ? [Number(x.place.z || 1).toFixed(2), Number(x.place.fx || 0).toFixed(3), Number(x.place.fy || 0).toFixed(3)].join(',') : ''
  ].join('~'));
  return [(c && c.ratio) || '', c && c.fit ? 'fit' : '', (c && c.frame) || '', (c && c.line) || '', items.join('|')].join('||');
};
Studio.recipeHash = function(c){
  const str = Studio.recipeOf(c); let h = 2166136261;
  for (let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ('0000000' + (h >>> 0).toString(16)).slice(-8);
};

/* One action from the workshop to the planner: the day, the caption and the hashtags now, the
   pictures on the day. The entry points at the workshop; it does not copy a render. */
Studio.toPlanner = async function(){
  if (!Studio.items.length){ toast('ضيف صور أو فيديو الأول'); return; }
  const vids = Studio.items.filter(it => it.kind === 'video');
  const pics = Studio.items.filter(it => it.kind !== 'video');
  /* the workshop's own format decides: a story he built as a story does not land in the
     planner as a reel (that is exactly what happened to «ستوري لبالم هيلز») */
  const guess = Studio.format === 'story' ? 'story' : (vids.length ? (pics.length ? 'story' : 'reel') : (pics.length > 1 ? 'carousel' : 'story'));
  let ratioLine = '';
  if (vids.length){
    const bad = [];
    for (const it of vids){
      try {
        const el = await studioEl(it);
        const w = el.videoWidth || it.w || 0, h = el.videoHeight || it.h || 0;
        studioRelease(el);
        if (w && h){
          const r = w / h, want = 9 / 16;
          if (Math.abs(r - want) / want > 0.04) bad.push(Math.round(r * 1000) / 1000);
        }
      } catch(e){}
    }
    ratioLine = bad.length
      ? '<p class="hint" style="margin:6px 2px 0">نسبة الفيديو ' + bad.join(' / ') + ' مش 9:16 — إنستجرام هيقصه. الفيديو بيترفع زي ما هو، من غير أي معالجة.</p>'
      : '<p class="hint" style="margin:6px 2px 0">الفيديو بيترفع زي ما هو، من غير قص ولا موسيقى ولا كتابة عليه.</p>';
  }
  const d = new Date(); d.setDate(d.getDate() + 1);
  /* the entry carries the project too: a post with «من غير مشروع» cannot be found again by
     the work it belongs to. Guessed from the workshop, the item's own project, then the last
     post he filed, and always changeable here. */
  const cur0 = Studio.currentId ? (DB.carousels || []).find(x => x.id === Studio.currentId) : null;
  const projGuess = (cur0 && cur0.projectId) || ((Studio.items.find(x => x.pid) || {}).pid) || ((DB.posts || []).find(x => x.projectId) || {}).projectId || ((DB.projects || [])[0] || {}).id || '';
  openSheet('<div class="sheethead"><div><h3>ضيف للبلانر</h3>'
      + '<p class="hint" style="margin-top:6px">الكابشن والهاشتاجات هنا، والصور بتتجهز يوم النشر.</p></div>'
      + '<button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">' + icon('close',20) + '</button></div>'
    + '<div class="two">'
      + '<div class="field"><label>اليوم</label><input type="date" id="pd" value="' + iso(d) + '"></div>'
      + '<div class="field"><label>الشكل</label><select id="pfmt">' + FORMATS.map(f => '<option value="' + f.id + '"' + (f.id === guess ? ' selected' : '') + '>' + esc(f.label) + '</option>').join('') + '</select></div>'
    + '</div>'
    + '<div class="field"><label>المشروع</label><select id="pproj"><option value=""' + (projGuess ? '' : ' selected') + '>من غير مشروع</option>'
      + (DB.projects || []).map(x => '<option value="' + x.id + '"' + (x.id === projGuess ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></div>'
    + '<div class="field"><label>الكابشن</label><textarea id="pcap" placeholder="اكتب الكابشن…"></textarea></div>'
    + '<div class="field"><label>هاشتاجات</label><input id="ptag" placeholder="#تصميم_داخلي #ArtDar"></div>'
    + ratioLine
    + '<button class="btn primary block" style="margin-top:10px" onclick="Studio.toPlannerSave()">ضيف للبلانر</button>');
};
Studio.toPlannerSave = function(){
  const date = (($('#pd') || {}).value || '').trim() || todayISO();
  const cap = (($('#pcap') || {}).value || '');
  const tags = (($('#ptag') || {}).value || '').trim();
  const fmt = (($('#pfmt') || {}).value || 'carousel');
  const projId = (($('#pproj') || {}).value || '');
  const c = Studio.currentId ? (DB.carousels || []).find(x => x.id === Studio.currentId) : null;
  if (!c){ closeSheet(); toast('احفظ الورشة الأول، وبعدين ضيفها للبلانر'); return; }
  const f = FORMATS.find(x => x.id === fmt) || FORMATS[1];
  const nm = String(c.name || '').trim();
  const pj = (DB.projects || []).find(x => x.id === projId);
  /* the default workshop name is «كاروسيل»: a title made of it twice («كاروسيل - كاروسيل»)
     says nothing. When there is no real name, the format and the project do. */
  const title = (!nm || nm === 'كاروسيل' || nm === f.label)
    ? (f.label + (pj ? ' — ' + pj.name : ''))
    : (nm + ' - ' + f.label);
  /* the project he picked is written on the workshop record too, so the next entry from the
     same carousel does not have to be told again */
  if (projId && c.projectId !== projId) c.projectId = projId;
  /* the same workshop on the same day is one entry, not two: adding again updates the entry
     he already has instead of putting an identical row next to it */
  const twin = (DB.posts || []).find(x => x && x.carouselId === c.id && String(x.date || '') === String(date || ''));
  if (twin){
    twin.captionAr = cap; twin.tags = tags; twin.format = fmt; twin.projectId = projId || twin.projectId || '';
    twin.recipeHash = Studio.recipeHash(c); twin.updatedAt = Date.now();
    if (!twin.title || twin.title === 'كاروسيل') twin.title = title;
    save(); closeSheet();
    toast('البوست ده كان في البلانر — اتحدّث');
    return;
  }
  const post = { id: uid('t-'), title, projectId: projId, format: fmt,
    status: 'idea', date, time: '19:00', captionAr: cap, captionEn: '', tags, notes: '',
    createdAt: Date.now(), updatedAt: Date.now(), carouselId: c.id, recipeHash: Studio.recipeHash(c), frozen: [] };
  DB.posts.push(post); save(); closeSheet();
  toast('رح للبلانر — ' + arDate(date));
};

/* ---------- the workshop survives a reload ----------
   The set on screen lived in memory only. iPhone Safari reloads a page it has pushed out of
   memory, and the next visit then opened the last SAVED carousel in its place, which can be
   another project's pictures: his eight pictures, their order and crops were gone. The set
   is written to this device on every change and put back first. Phone-picked files are
   already kept in the device store (Orig) under the item id. */
const STUDIO_DRAFT = 'artdar.studio.draft';
Studio.persist = function(){
  try {
    const small = v => (typeof v === 'string' && v.length < 20000) ? v : '';
    const lite = m => m ? { id:m.id, kind:m.kind, label:m.label || '', mime:m.mime || '', driveId:m.driveId || '',
      src: small(m.src), poster: small(m.poster), dur:m.dur || 0, bytes:m.bytes || 0, localOnly:!!m.localOnly } : null;
    const items = (Studio.items || []).map(it => ({ id:it.id, kind:it.kind, name:it.name || '', recId:it.recId || '',
      pid:it.pid || '', bytes:it.bytes || 0, own: !it.m, m: lite(it.m) }));
    const ids = new Set(items.map(x => x.id));
    const pick = o => { const r = {}; Object.keys(o || {}).forEach(k => { if (ids.has(k)) r[k] = o[k]; }); return r; };
    localStorage.setItem(STUDIO_DRAFT, JSON.stringify({ v:1, at:Date.now(), items, mode: pick(Studio.mode), place: pick(Studio.place),
      ratio:Studio.ratio, fit:!!Studio.fit, format:Studio.format, band:!!Studio.band, frame:Studio.frame, currentId:Studio.currentId || null }));
  } catch(e){}
};
Studio.restoreDraft = function(){
  let d = null;
  try { d = JSON.parse(localStorage.getItem(STUDIO_DRAFT) || 'null'); } catch(e){ d = null; }
  if (!d || !Array.isArray(d.items) || !d.items.length) return false;
  const live = (pid, mid) => { const p = (DB.projects || []).find(x => x.id === pid); return p && (p.media || []).find(x => x.id === mid); };
  Studio.items = d.items.map(x => {
    if (x.own) return { id:x.id, name:x.name, kind:x.kind === 'video' ? 'video' : 'image', url:null, m:null, mId:x.id, bytes:x.bytes || 0 };
    const m = (x.pid && x.m && live(x.pid, x.m.id)) || x.m || null;
    const kind = x.kind === 'video' ? 'video' : 'image';
    const it = { id:x.id, name:x.name, kind, url:null, thumb: m ? (kind === 'video' ? (m.poster || '') : (m.src || '')) : '', m };
    if (x.pid) it.pid = x.pid;
    if (x.recId) it.recId = x.recId;
    return it;
  });
  Studio.mode = Object.assign({}, d.mode || {});
  Studio.place = Object.assign({}, d.place || {});
  if (d.ratio) Studio.ratio = d.ratio;
  Studio.fit = !!d.fit;
  Studio.format = d.format === 'story' ? 'story' : 'carousel';
  Studio.band = !!d.band;
  if (d.frame) Studio.frame = d.frame;
  Studio.currentId = (d.currentId && (DB.carousels || []).some(c => c.id === d.currentId)) ? d.currentId : null;
  Studio.out = [];
  /* the phone's own files come back from the device store, then the tiles repaint once */
  (async () => {
    let got = 0;
    for (const it of Studio.items){
      if (!it.mId || it.url) continue;
      try { const b = await Orig.get(it.mId); if (b){ it.url = URL.createObjectURL(b); got++; } } catch(e){}
    }
    try { hydrateStudioVideos(); } catch(e){}
    if (got && String(location.hash || '').indexOf('/studio') >= 0){ try { render(); } catch(e){} }
  })();
  return true;
};

Studio.saveAsk = function(){
  if (!Studio.items.length){ toast('ضيف صور الأول'); return; }
  const cur = Studio.currentId ? (DB.carousels || []).find(c => c.id === Studio.currentId) : null;
  const def = cur ? cur.name : ('كاروسيل ' + new Date().toLocaleDateString('ar-EG', { day:'numeric', month:'long' }));
  openSheet(`<div class="sheethead"><div><h3>حفظ الكاروسيل</h3>
      <p class="hint" style="margin-top:6px">هيتحفظ بالترتيب والإطار والمقاس، وتقدر تفتحه تاني من هنا.</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
    <div class="field"><label>اسم الكاروسيل</label><input id="cname" value="${esc(def)}"></div>
    <button class="btn primary block" onclick="Studio.save()">${cur ? 'احفظ التعديل' : 'احفظ'}</button>`);
};

Studio.save = async function(){
  const nameEl = $('#cname');
  const name = (nameEl && nameEl.value || '').trim() || 'كاروسيل';
  closeSheet();
  toast('بيتحفظ…');
  const items = [];
  for (const it of Studio.items){ items.push(await Studio.itemToRec(it)); }
  const now = Date.now();
  const cur = Studio.currentId ? (DB.carousels || []).find(c => c.id === Studio.currentId) : null;
  if (cur){
    cur.name = name; cur.items = items; cur.ratio = Studio.ratio; cur.fit = !!Studio.fit; cur.frame = Studio.frame; cur.line = Studio.line;
    cur.format = Studio.format; cur.band = !!Studio.band; cur.updatedAt = now;
  } else {
    const rec = { id: uid('c-'), name, projectId:'', ratio:Studio.ratio, fit:!!Studio.fit, frame:Studio.frame, line:Studio.line,
      format:Studio.format, band:!!Studio.band, items, createdAt:now, updatedAt:now };
    DB.carousels.unshift(rec); Studio.currentId = rec.id;
  }
  save(); A.studioRerender();
  toast('اتحفظ «' + name + '»');
};

Studio.openSaved = function(id){
  const c = (DB.carousels || []).find(x => x.id === id);
  if (!c) return;
  Studio.items = (c.items || []).map(it => {
    const nid = 'st-' + Math.random().toString(36).slice(2, 9);
    if (it.mode === 'crop') Studio.mode[nid] = 'crop';
    if (it.place && typeof it.place === 'object') Studio.place[nid] = { z: it.place.z || 1, fx: it.place.fx || 0, fy: it.place.fy || 0 };
    return ({
    id: nid,
    recId: it.id,
    name: it.label || it.name || 'صورة',
    kind: it.kind === 'video' ? 'video' : 'image',
    url: null,
    thumb: it.kind === 'video' ? (it.poster || '') : (it.src || ''),
    m: { id:it.id, kind: it.kind === 'video' ? 'video' : 'render', label: it.label || it.name || '',
         mime: it.mime || (it.kind === 'video' ? 'video/mp4' : 'image/jpeg'),
         src: it.src || '', poster: it.poster || '', driveId: it.driveId || '', addedAt: Date.now(),
         dur: Number(it.dur || 0) || 0, bytes: Number(it.bytes || 0) || 0, localOnly: !!it.localOnly }
  }); });
  try { hydrateStudioVideos(); } catch(e){}
  Studio.ratio = (c.ratio === '1:1' || !c.ratio) ? '4:5' : c.ratio;
  Studio.fit = !!c.fit;
  Studio.format = c.format === 'story' ? 'story' : 'carousel';
  Studio.band = !!c.band;
  Studio.frame = c.frame || 'bar';
  DB.settings.frameLine = c.line || '';
  DB.settings.frameLineAt = Date.now();
  Studio.currentId = c.id;
  Studio.out = [];
  save(); A.studioRerender();
  toast('فتحنا «' + c.name + '»');
};

/* a saved clip gets its bytes and its still back on screen: the device copy first, so the
   tile is the clip he dropped in and not an empty frame with a cloud on it */
async function hydrateStudioVideos(){
  let changed = false;
  for (const it of (Studio.items || [])){
    if (it.kind !== 'video') continue;
    try {
      if (!it.url && it.m && it.m.localOnly){
        const b = await Orig.get(it.m.id);
        if (b){
          it.url = URL.createObjectURL(b);
          changed = true;
          if (!it.m.poster){ const meta = await videoMeta(b); it.m.poster = meta.poster || ''; if (!it.m.dur) it.m.dur = meta.dur; it.thumb = it.m.poster || it.thumb; }
        }
      }
    } catch(e){}
  }
  if (changed){ try { A.studioRerender(); } catch(e){} }
}
/* the play target of a clip, wherever it is: the device copy, or the owner's Drive through the
   Worker. A video is never re-encoded, so this is the file itself. */
A.studioPlay = function(id){
  const it = (Studio.items || []).find(x => x.id === id);
  if (!it) return;
  openSheet(`<div class="sheethead"><div><h3>${esc(it.name || 'فيديو')}</h3>
      <p class="hint" style="margin-top:4px">${esc(fmtDur(it.m && it.m.dur) || 'بيتحمّل…')}</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
    <div id="vplaybox" style="min-height:120px;display:flex;align-items:center;justify-content:center;background:#000;border-radius:14px;overflow:hidden">
      <span style="color:#fff;font-size:12px">بيتحمّل…</span></div>`);
  (async () => {
    let src = it.url;
    try {
      if (!src && it.m){
        if (it.m.localOnly){ const b = await Orig.get(it.m.id); if (b) src = URL.createObjectURL(b); }
        else if (it.m.driveId) src = URL.createObjectURL(await driveBlob(it.m.driveId));
      }
    } catch(e){}
    const box = document.querySelector('#vplaybox');
    if (!box) return;
    box.innerHTML = src
      ? `<video src="${src}" controls playsinline autoplay style="width:100%;display:block;background:#000"></video>`
      : `<span style="color:#fff;font-size:12px;padding:20px;text-align:center">الملف مش موجود على الجهاز ده.</span>`;
  })();
};

Studio.deleteSaved = function(id){
  const c = (DB.carousels || []).find(x => x.id === id);
  if (!c) return;
  confirmSheet('مسح الكاروسيل', 'هيتشال «' + c.name + '» من المحفوظات. الصور الأصلية مش هتتمسح.', 'امسح', () => {
    if (DB.tombstones) DB.tombstones.carousels[id] = Date.now();
    DB.carousels = DB.carousels.filter(x => x.id !== id);
    if (Studio.currentId === id) Studio.currentId = null;
    save(); A.studioRerender(); toast('اتمسح');
  });
};

/* One way in, three sources, nothing else. No file input carries `capture`: on Android that
   attribute is what sends the phone straight into the camera app instead of the gallery. */
A.studioAddSheet = function(){
  openSheet(`<div class="sheethead"><div><h3>أضف صور</h3>
      <p class="hint" style="margin-top:6px">من الجاليري، أو من مشاريعك، أو من ملفات الموبايل</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
    <div class="list">
      <label class="lrow pickrow">${icon('image',20)}<span class="grow"><b>صور من الجاليري</b><small>صور أو فيديو من معرض الموبايل</small></span>
        <input class="filein" type="file" accept="image/*,video/*" multiple onchange="A.studioAddPicked(this)"></label>
      <button class="lrow" onclick="A.closeSheet();A.studioPick()">${icon('layers',20)}<span class="grow"><b>صور من المشاريع</b><small>اختار من صور مشروع محفوظ</small></span></button>
      <label class="lrow pickrow">${icon('folder',20)}<span class="grow"><b>إضافة ملف</b><small>PDF أو مستند أو أي ملف من تطبيق الملفات</small></span>
        <input class="filein" type="file" multiple accept="application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.rtf,.csv,.zip,.epub,.dwg,.dxf,.ai,.indd" onchange="A.studioAddPicked(this)"></label>
    </div>`);
};
A.studioAddPicked = function(inp){
  /* input.files is a live list: clearing the input empties it, so the files are copied
     out first. Reading the list after the reset is what silently added nothing. */
  const files = Array.from((inp && inp.files) || []);
  resetPicker(inp);
  closeSheet();
  if (files.length){ try { Studio.addAny(files); } catch(e){} }
};

/* resolve a slide source to a loaded drawable */
async function studioEl(item){
  let url = item.url, own = '';
  if (!url && item.m){
    if (item.m.driveId) url = own = URL.createObjectURL(await driveBlob(item.m.driveId));
    else {
      const orig = await Orig.get(item.m.id);
      if (orig) url = own = URL.createObjectURL(orig);
      else { url = blobUrlCached(item.m); item.lowRes = true; }
    }
  } else if (!url && item.mId){
    const orig = await Orig.get(item.mId);
    if (orig) url = own = URL.createObjectURL(orig);
  }
  if (own){
    try {
      const el = item.kind === 'video' ? await videoFrameEl(url) : await imageEl(url);
      el.__ownUrl = own;
      return el;
    } catch(e){ try { URL.revokeObjectURL(own); } catch(_){} throw e; }
  }
  /* a slide with no picture behind it: an empty src never fires load or error, which left
     «بجهّز الكاروسيل» on screen with nothing after it */
  if (!url) throw new Error('no_source');
  if (item.kind === 'video') return await videoFrameEl(url);
  return await imageEl(url);
}
/* a decoded phone photo is ~48 MB of memory: let it go as soon as it has been drawn. Eight
   of them held at once (twice over, with their canvases) is what made iPhone Safari reload
   the page mid-export and lose the workshop. */
function studioRelease(el){
  if (!el) return;
  try { if (el.__ownUrl){ URL.revokeObjectURL(el.__ownUrl); el.__ownUrl = ''; } } catch(e){}
  try { if (el.tagName === 'VIDEO'){ el.removeAttribute('src'); el.load(); } else { el.removeAttribute('src'); } } catch(e){}
}
function freeCanvas(cv){ try { if (cv){ cv.width = 0; cv.height = 0; } } catch(e){} }
function imageEl(url){
  return new Promise((res, rej) => {
    if (!url) return rej(new Error('no_source'));
    const i = new Image();
    const tm = setTimeout(() => rej(new Error('img_timeout')), 20000);
    i.onload = () => { clearTimeout(tm); res(i); };
    i.onerror = () => { clearTimeout(tm); rej(new Error('img')); };
    i.src = url;
  });
}
function videoFrameEl(url){
  return new Promise((res, rej) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    let done = false;
    const finish = () => { if (done) return; done = true; res(v); };
    v.onloadeddata = () => {
      const t = Math.min(1, (v.duration || 2) / 3);
      try { v.currentTime = t; } catch(e){ finish(); }
      setTimeout(finish, 1600);
    };
    v.onseeked = finish;
    v.onerror = () => rej(new Error('video'));
  });
}

/* A picture file can carry black bars of its own: a render exported on a black sheet, or a
   phone screenshot. Fitted as it is, those bars land in the slide and read as a broken
   backdrop. Only a uniform near-black border is trimmed, capped at 45% of each side, so a
   dark edge that belongs to his work is never touched. Cached per source. */
const _trimCache = new Map();      /* by source url, so a new <img> of the same file reuses it */
const _trimEl = new WeakMap();     /* by element, so a canvas used for the live previews is
                                      measured once and never re-read on every redraw */
function trimOf(el){
  if (!el) return null;
  const iw = el.videoWidth || el.naturalWidth || el.width || 0;
  const ih = el.videoHeight || el.naturalHeight || el.height || 0;
  if (!iw || !ih) return null;
  if (el.videoWidth) return { sx:0, sy:0, sw:iw, sh:ih };      /* video: never sampled */
  if (_trimEl.has(el)) return _trimEl.get(el);
  const key = el.currentSrc || el.src || '';
  if (key && _trimCache.has(key)) return _trimCache.get(key);
  let out = { sx:0, sy:0, sw:iw, sh:ih };
  try {
    /* sampled at a good width and a tall height separately: the bars are found by row and by
       column, so the sample does not need the source's own proportions, and keeping the height
       tall is what makes the row boundary land within a pixel or two of the real one */
    const w = Math.max(8, Math.min(iw, 400)), h = Math.max(8, Math.min(ih, 1200));
    const kx = iw / w, ky = ih / h;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.imageSmoothingEnabled = false;
    cx.drawImage(el, 0, 0, w, h);
    const d = cx.getImageData(0, 0, w, h).data;
    freeCanvas(cv);
    const dark = (x, y) => { const i = (y * w + x) * 4; return d[i] <= 18 && d[i+1] <= 18 && d[i+2] <= 18; };
    const rowDark = y => { for (let x = 0; x < w; x++) if (!dark(x, y)) return false; return true; };
    const colDark = x => { for (let y = 0; y < h; y++) if (!dark(x, y)) return false; return true; };
    const capY = Math.floor(h * 0.45), capX = Math.floor(w * 0.45);
    let t = 0, b = h - 1, l = 0, r = w - 1;
    while (t < capY && rowDark(t)) t++;
    while (b > h - 1 - capY && rowDark(b)) b--;
    while (l < capX && colDark(l)) l++;
    while (r > w - 1 - capX && colDark(r)) r++;
    if (b > t && r > l){
      /* one pixel in from the boundary, so no sliver of the bar survives the mapping */
      const sx = Math.min(iw - 1, Math.ceil(l * kx) + (l > 0 ? 1 : 0));
      const sy = Math.min(ih - 1, Math.ceil(t * ky) + (t > 0 ? 1 : 0));
      const ex = Math.max(sx + 1, Math.floor((r + 1) * kx) - (r < w - 1 ? 1 : 0));
      const ey = Math.max(sy + 1, Math.floor((b + 1) * ky) - (b < h - 1 ? 1 : 0));
      const sw = Math.min(iw - sx, ex - sx), sh = Math.min(ih - sy, ey - sy);
      /* a frame that is nearly all black is not a picture with bars: leave it alone */
      if (sw >= iw * 0.2 && sh >= ih * 0.2) out = { sx, sy, sw, sh };
    }
  } catch(e){ out = { sx:0, sy:0, sw:iw, sh:ih }; }
  if (key) _trimCache.set(key, out);
  _trimEl.set(el, out);
  return out;
}

/* draw one slide at full output resolution */
function studioDraw(ctx, W, H, el, idx, total, place, mode){
  /* Exactly one backdrop, and it is the picture itself: a blurred, enlarged copy of the same
     picture fills the frame space the picture cannot reach. There is no black fill under it
     any more and no scrim over it, so no draw order can leave a black band on the slide.
     The blur is made by shrinking the picture into a small canvas and drawing that back up,
     never with ctx.filter: that is the one canvas feature that differs between phones, and on
     a phone that ignores it the old code drew a sharp duplicate instead of a blur. */
  let rect = null;
  let drew = false;
  const iw0 = el ? (el.videoWidth || el.naturalWidth || el.width || 0) : 0;
  const ih0 = el ? (el.videoHeight || el.naturalHeight || el.height || 0) : 0;
  if (iw0 && ih0){
    /* the source rectangle: the whole picture, minus any black bars baked into the file */
    const tr = trimOf(el) || { sx:0, sy:0, sw:iw0, sh:ih0 };
    const tw = tr.sw, th = tr.sh;
    /* the whole picture, never cropped: a named size is a frame it is fitted into, and the
       source's own proportions are kept, so nothing is distorted either */
    /* 'crop' fills the frame and he chooses which part shows; 'fit' keeps the whole picture */
    const s0 = (mode === 'crop') ? Math.max(W / tw, H / th) : Math.min(W / tw, H / th);
    const z = Math.max(1, Math.min(4, (place && place.z) || 1));
    const s = s0 * z;
    const dw = Math.round(tw * s), dh = Math.round(th * s);
    /* the pan is clamped to the frame: a picture smaller than the frame stays centred, and one
       larger than the frame can never be dragged off it */
    const mx = Math.max(0, (dw - W) / 2), my = Math.max(0, (dh - H) / 2);
    const px = Math.max(-mx, Math.min(mx, ((place && place.fx) || 0) * W));
    const py = Math.max(-my, Math.min(my, ((place && place.fy) || 0) * H));
    const dx = Math.round((W - dw) / 2 + px), dy = Math.round((H - dh) / 2 + py);
    try {
      const bw = Math.max(12, Math.round(W / 40)), bh = Math.max(12, Math.round(bw * H / W));
      const sc = document.createElement('canvas'); sc.width = bw; sc.height = bh;
      const sctx = sc.getContext('2d');
      sctx.imageSmoothingEnabled = true; sctx.imageSmoothingQuality = 'high';
      const k2 = Math.max(bw / tw, bh / th) * 1.15;     /* covers the small canvas, no edge */
      const sw2 = tw * k2, sh2 = th * k2;
      sctx.drawImage(el, tr.sx, tr.sy, tw, th,
        Math.round((bw - sw2) / 2), Math.round((bh - sh2) / 2), Math.round(sw2), Math.round(sh2));
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sc, 0, 0, bw, bh, 0, 0, W, H);
      ctx.drawImage(el, tr.sx, tr.sy, tw, th, dx, dy, dw, dh);
      /* where the picture actually sits on the canvas: the frame band belongs on the picture's
         own edge, never on a band of background left over beside it */
      rect = { x: dx, y: dy, w: dw, h: dh };
      drew = true;
    } catch(e){
      drew = false;
    }
  }
  if (!drew){
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#dfe2d2'); g.addColorStop(1, '#c2c9a6');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(44,49,19,.35)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '600 ' + Math.round(W * 0.055) + 'px "IBM Plex Sans Arabic", system-ui, sans-serif';
    ctx.fillText('معاينة', W / 2, H / 2);
  }
  /* his 03:19 note: the band belongs to the finished slide, not to the picture inside it. It is
     drawn after the picture, and it is placed on the part of the picture that is actually on
     the slide: when a crop zooms the picture past the frame, the band lands on the slide's own
     edge instead of off-canvas, so no crop and no zoom can take it away. */
  let bandRect = rect;
  if (rect){
    const x0 = Math.max(0, Math.min(W, rect.x));
    const y0 = Math.max(0, Math.min(H, rect.y));
    const x1 = Math.max(x0, Math.min(W, rect.x + rect.w));
    const y1 = Math.max(y0, Math.min(H, rect.y + rect.h));
    if (x1 - x0 > 8 && y1 - y0 > 8) bandRect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  if (Studio.bandOn()){
    if (Studio.frame === 'strip') drawStrip(ctx, W, H, idx, total, bandRect);
    else drawBar(ctx, W, H, idx, total, bandRect);
  }
}

/* one bar geometry for both frames: same thickness, emblem size, font, size and tracking */
/* a thin signature band: 3.4% of the picture's height, the white emblem nearly its full
   height, the name in Montserrat SemiBold */
const BARBAND = { thick: 0.034, fs: 0.48, ls: 0.20, emblem: 0.90, pad: 1.0, optical: 0.03 };

function barFont(fs){ return '600 ' + Math.round(fs) + 'px "ArtDar Bar", system-ui, sans-serif'; }

function frameCounter(ctx, W, H, idx, total){
  if (Studio.exporting) return;   /* on-screen indicator only, never in the file */
  if (total < 2) return;
  const label = (idx + 1) + '/' + total;
  const fs = Math.round(W * 0.024);
  ctx.save();
  ctx.font = '600 ' + fs + 'px "PlexAr", system-ui, sans-serif';
  const cw = Math.round(ctx.measureText(label).width) + Math.round(fs * 1.5);
  const ch = Math.round(fs * 1.9);
  const m = Math.round(W * 0.035);
  roundRect(ctx, W - m - cw, m, cw, ch, Math.round(ch / 2));
  ctx.fillStyle = 'rgba(12,12,10,.62)';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, W - m - cw / 2, m + ch / 2 + 1);
  ctx.restore();
}

function drawBar(ctx, W, H, idx, total, rect){
  /* the band sits on the picture's bottom edge and is as wide as the picture, so a picture
     fitted inside a named size keeps its strip on itself and never on the black beside it */
  const r = (rect && rect.w && rect.h) ? rect : { x: 0, y: 0, w: W, h: H };
  const bh = Math.round(r.h * BARBAND.thick);
  const fs = Math.round(bh * BARBAND.fs);
  const y = r.y + r.h - bh;
  ctx.save();
  ctx.fillStyle = '#0b0b09';
  ctx.fillRect(r.x, y, r.w, bh);
  const em = window.ARTDAR_EMBLEM_EL || null;
  let tx = r.x + Math.round(bh * BARBAND.pad);
  if (em){
    const eh = Math.round(bh * BARBAND.emblem);
    const ew = Math.round(eh * (em.naturalWidth / em.naturalHeight || 1));
    ctx.drawImage(em, tx, y + Math.round((bh - eh) / 2), ew, eh);
    tx += ew + Math.round(bh * 0.45);
  }
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = barFont(fs);
  try { ctx.letterSpacing = Math.round(fs * BARBAND.ls) + 'px'; } catch(e){}
  ctx.fillText('ARTDAR DESIGNS', tx, y + bh / 2 + Math.round(bh * BARBAND.optical));
  try { ctx.letterSpacing = '0px'; } catch(e){}
  if (Studio.line){
    ctx.fillStyle = 'rgba(255,255,255,.60)';
    ctx.font = '500 ' + Math.round(fs * 0.92) + 'px "PlexAr", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(Studio.line, r.x + r.w - Math.round(bh * BARBAND.pad), y + bh / 2);
  }
  ctx.restore();
  frameCounter(ctx, W, H, idx, total);
}

function drawStrip(ctx, W, H, idx, total, rect){
  /* same band as the bottom bar, run down the picture's left edge */
  const r = (rect && rect.w && rect.h) ? rect : { x: 0, y: 0, w: W, h: H };
  const bh = Math.round(r.h * BARBAND.thick);
  const fs = Math.round(bh * BARBAND.fs);
  const pad = Math.round(bh * BARBAND.pad);
  ctx.save();
  ctx.fillStyle = '#0b0b09';
  ctx.fillRect(r.x, r.y, bh, r.h);
  const em = window.ARTDAR_EMBLEM_EL || null;
  if (em){
    const eh = Math.round(bh * BARBAND.emblem);
    const ew = Math.round(eh * (em.naturalWidth / em.naturalHeight || 1));
    ctx.drawImage(em, r.x + Math.round((bh - ew) / 2), r.y + pad, ew, eh);
  }
  ctx.save();
  ctx.translate(r.x + bh / 2, r.y + r.h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = barFont(fs);
  try { ctx.letterSpacing = Math.round(fs * BARBAND.ls) + 'px'; } catch(e){}
  ctx.fillText('ARTDAR DESIGNS', 0, Math.round(bh * BARBAND.optical));
  try { ctx.letterSpacing = '0px'; } catch(e){}
  ctx.restore();
  if (Studio.line){
    ctx.save();
    ctx.translate(bh / 2, H - pad - fs);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,.60)';
    ctx.font = '500 ' + Math.round(fs * 0.92) + 'px "PlexAr", system-ui, sans-serif';
    ctx.fillText(Studio.line, 0, 0);
    ctx.restore();
  }
  ctx.restore();
  frameCounter(ctx, W, H, idx, total);
}

function brandText(ctx, pad, cardY, cardH){
  const logo = window.ARTDAR_LOGO_EL || null;
  let tx = pad + Math.round(cardH * 0.42);
  if (logo){
    const lh = Math.round(cardH * 0.58);
    const lw = Math.round(lh * (logo.naturalWidth / logo.naturalHeight || 1));
    ctx.drawImage(logo, tx, cardY + Math.round((cardH - lh) / 2), lw, lh);
    tx += lw + Math.round(cardH * 0.26);
  }
  const fs = Math.round(cardH * 0.38);
  const line2 = Studio.line;
  ctx.fillStyle = '#2c3113';
  ctx.textBaseline = 'middle';
  ctx.font = '700 ' + fs + 'px "IBM Plex Sans Arabic", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ArtDar Designs', tx, line2 ? cardY + cardH * 0.36 : cardY + cardH * 0.5);
  if (line2){
    ctx.fillStyle = '#6b7150';
    ctx.font = '500 ' + Math.round(fs * 0.60) + 'px "IBM Plex Sans Arabic", system-ui, sans-serif';
    ctx.fillText(line2, tx, cardY + cardH * 0.76);
  }
}

function counter(ctx, W, H, pad, cardH, cardY, idx, total){
  if (total <= 1) return;
  const cw = Math.round(W * 0.14), ch = Math.round(cardH * 0.52);
  const cx = W - pad - cw, cy = cardY + Math.round((cardH - ch) / 2);
  ctx.save();
  roundRect(ctx, cx, cy, cw, ch, Math.round(ch / 2));
  ctx.fillStyle = 'rgba(241,241,236,.94)';
  ctx.fill();
  ctx.fillStyle = '#2c3113';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 ' + Math.round(ch * 0.52) + 'px "IBM Plex Sans Arabic", system-ui, sans-serif';
  ctx.fillText((idx + 1) + '/' + total, cx + cw / 2, cy + ch / 2 + 1);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r){
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* the export canvas follows the source pixels: the biggest item decides, capped at 4096,
   so a 3000px render is never squeezed into a fixed 1080 box */
function studioOutSize(dims){
  const r = Studio.ratio === '3:4' ? 0.75 : Studio.ratio === '9:16' ? 0.5625 : 0.8;   /* W / H */
  let best = 0;
  (dims || []).forEach(d => {
    const iw = d[0], ih = d[1];
    if (!iw || !ih) return;
    const w = Math.min(iw, ih * r);
    if (w > best) best = w;
  });
  if (!best) best = 1080;
  let W = Math.round(best), H = Math.round(W / r);
  const cap = 5120;
  if (Math.max(W, H) > cap){ const k = cap / Math.max(W, H); W = Math.round(W * k); H = Math.round(H * k); }
  return [W, H];
}
/* The size tabs at the top decide the export: there is no second size step. Whatever is
   chosen there is what the preview, the ZIP, the per-image download and the PDF come out as.
   4:5 = 1080x1350 — the carousel size, the one the Instagram app, the scheduling tools and the
   ad system all take. 3:4 = 1080x1440 — taller, in-app posts only, not supported for ads.
   9:16 = 1080x1920 — story. */
Studio.RATIOS = [
  { k:'4:5',  w:1080, h:1350, tab:'إعلان',  full:'إعلان ممول', kicker:'كاروسيل' },
  { k:'9:16', w:1080, h:1920, tab:'ستوري', full:'ستوري',      kicker:'ستوري' },
  { k:'3:4',  w:1080, h:1440, tab:'فيد',   full:'بوست فيد',  kicker:'كاروسيل' },
  { k:'1:1',  w:1080, h:1080, tab:'مربع',  full:'مربع',      kicker:'كاروسيل' }
];
/* what the line above «المقاس» calls the current size. The studio makes carousels and
   stories, and «صورة كاملة» is the whole picture at its own proportions: the line used to
   say «كاروسيل» whatever was chosen, so a story was announced as a carousel. */
function studioSizeName(){
  if (Studio.fit) return 'صورة كاملة';
  const r = (Studio.RATIOS || []).find(x => x && x.k === Studio.ratio);
  return (r && r.kicker) || 'كاروسيل';
}
Studio.exportDims = function(){ return Studio.dims(); };

/* The export size is Instagram's, not the biggest image's. A carousel leaves at 1080x1350
   and a story at 1080x1920 whatever the source is; a smaller source is scaled up to fit,
   and the screen says so instead of quietly following the largest picture. */
Studio.outSize = function(){
  return Studio.exportDims();
};

async function studioBuild(){
  if (Studio.busy){ toast('لسه بجهّز اللي قبله — استنى ثانية'); return; }
  try { await loadMarks(); } catch(e){}
  if (!Studio.items.length) { toast('ضيف صور أو فيديو الأول'); return; }
  if (Studio.items.length > Studio.MAX){ toast('الحد ' + Studio.MAX + ' صورة — شيل شوية'); return; }
  const weak = (Studio.items || []).filter(it => it.lowRes);
  if (weak.length){
    openSheet(`<div class="sheethead"><div><h3>الجودة مش كاملة</h3>
        <p class="hint" style="margin-top:6px">الصور دي موجودة على الموبايل بنسخة مصغّرة، والأصل بتاعها في الدرايف. وصّل النت وافتحها مرة واحدة، وبعدها الكاروسيل يطلع بالدقة الكاملة.</p></div>
        <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="list">${weak.map(it => `<div class="lrow"><span class="ico">${icon('image',20)}</span><span class="grow"><b class="ell">${esc(it.name)}</b><small>نسخة مصغّرة على الموبايل</small></span></div>`).join('')}</div>
      <button class="btn primary block" style="margin-top:12px" onclick="A.closeSheet()">تمام</button>`);
    return;
  }
  Studio.busy = true;
  Studio.exporting = true;
  Studio.stale = '';
  toast('بجهّز الكاروسيل…');
  /* the button says it is working, and how far: it used to look the same (or greyed out)
     for the whole export, so it read as dead */
  const btnSay = (t) => { try { const b = document.getElementById('stbuild'); if (b){ b.textContent = t; b.classList.add('working'); b.setAttribute('aria-busy','true'); } } catch(e){} };
  btnSay('بيجهّز…');
  /* a clip is never a slide: it travels as the file itself. Before this, «جهّز الكاروسيل» on a
     story that held one video drew a still PNG of a frame and called it done. */
  const clips = Studio.items.filter(it => it.kind === 'video');
  const work = Studio.items.filter(it => it.kind !== 'video');
  Studio.videoCards = clips;
  const total = work.length;
  const made = [];
  try {
    /* pass 1: measure every source at its own size, then decide the canvas. A picture the
       worker cannot hand over used to throw out of here and take the whole carousel with it,
       with a raw code in the toast: now it is skipped by name and the rest still exports. */
    const dims = [];
    const skipped = [];
    /* the originals come from Drive one by one, and that wait was most of the 30-45 s: fetch
       them three at a time up front (driveBlob keeps each one), then measure and draw */
    {
      const ids = work.map(it => it.m && !it.url && it.m.driveId).filter(Boolean);
      let next = 0, got = 0;
      const lane = async () => {
        while (next < ids.length){
          const id = ids[next++];
          try { await driveBlob(id); } catch(e){}
          got++; btnSay('بيجيب الصور ' + got + ' من ' + ids.length + '…');
        }
      };
      if (ids.length){ btnSay('بيجيب الصور 0 من ' + ids.length + '…'); await Promise.all([lane(), lane(), lane()]); }
    }
    for (let i = 0; i < total; i++){
      const it = work[i];
      btnSay('بيقيس ' + (i + 1) + ' من ' + total + '…');
      let el = null;
      try {
        el = await studioEl(it);
        const tr = trimOf(el);
        const iw = tr ? tr.sw : (el.videoWidth || el.naturalWidth || 0);
        const ih = tr ? tr.sh : (el.videoHeight || el.naturalHeight || 0);
        if (!iw || !ih) throw new Error('no_size');
        dims.push([iw, ih]);
        it.w = iw; it.h = ih; it.bad = false;
      } catch(e){ it.bad = true; skipped.push(it.name || ('صورة ' + (i + 1))); }
      finally { studioRelease(el); }
    }
    Studio.skipped = skipped;
    /* the chips decide the output, not the biggest picture in the set: a story request must
       come out 1080x1920 even when every source is 4:5. studioOutSize() answers the other
       question (how big the source allows us to draw) and is kept for the zip path. */
    const [OW, OH] = Studio.outSize();
    Studio.lastOut = { w:OW, h:OH, dims };
    /* pass 2: draw each slide on its own canvas and encode losslessly. «صورة كاملة» gives
       every picture a canvas of its own shape; a named size uses one platform canvas for all. */
    for (let i = 0; i < total; i++){
      const item = work[i];
      if (item.bad) continue;
      btnSay('بيرسم ' + (i + 1) + ' من ' + total + '…');
      const el = await studioEl(item);
      const fitD = Studio.fit ? Studio.fitDimsFor(item) : null;
      const W = fitD ? fitD[0] : OW, H = fitD ? fitD[1] : OH;
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      try { studioDraw(ctx, W, H, el, i, total, Studio.placeOf(item), Studio.modeOf(item)); }
      finally { studioRelease(el); }
      let blob = await new Promise(res => cv.toBlob(res, 'image/png'));
      let ext = 'png';
      /* Instagram will not take a photo over its file limit: keep PNG while it fits,
         otherwise fall back to JPEG at 0.96 rather than shrinking the pixels */
      if (blob && blob.size > 7.5 * 1024 * 1024){
        const j = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.96));
        if (j){ blob = j; ext = 'jpg'; }
      }
      freeCanvas(cv);
      const num = String(i + 1).padStart(2, '0');
      made.push({ blob, url: URL.createObjectURL(blob), name: 'artdar-' + num + '.' + ext, w:W, h:H, bytes:blob ? blob.size : 0, src:[item.w, item.h], fmt:ext });
    }
    Studio.out = made;
    Studio.exporting = false;
    Studio.busy = false;
    A.studioRerender();
    /* the finished slides sit below the fold: bring them up instead of leaving him to guess */
    if (made.length) setTimeout(() => { try { const r = document.getElementById('resblock'); if (r) r.scrollIntoView({ behavior:'smooth', block:'start' }); } catch(e){} }, 120);
    const names = (skipped || []).slice(0, 3).map(n => '«' + n + '»').join(' · ');
    const tail = skipped && skipped.length
      ? (skipped.length === 1
          ? ' — الصورة ' + names + ' مش موجودة على الجهاز، افتحها وحددها من تاني'
          : ' — ' + skipped.length + ' صور مش موجودة على الجهاز (' + names + ')، افتحها وحددها من تاني')
      : '';
    toast((made.length
        ? 'جاهز: ' + made.length + ' صورة · ' + isoNums(OW + '×' + OH)
        : (clips.length ? 'الفيديو مش بيتحول لصورة — هيروح للبلانر كملف زي ما هو' : 'مفيش ولا صورة تنفع — السلايدات دي ملهاش صور')) + tail);
  } catch(e){
    /* the old catch swallowed the reason, and a throw before it could leave busy=true for
       the rest of the session: that is what made the button look dead until a reload.
       A raw code is never shown: it names nothing he can act on. */
    const why = String((e && e.message) || e || '');
    const code = /(media|drive|http)[-_ ]?\d{3}/.test(why);
    toast(why === 'media-busy'
      ? 'الخدمة مشغولة لحظة · جرّب التصدير تاني بعد ثانية'
      : code
        ? 'مش قادر أقرأ صور من الورشة — افتح الصورة من الجاليري وحددها من تاني، وبعدين دوس «جهّز الكاروسيل»'
        : 'حصلت مشكلة وأنا بجهّز الكاروسيل — شيل السلايد اللي من غير صورة وجرّب تاني');
    try { console.error('studioBuild', e); } catch(_){}
  } finally {
    Studio.exporting = false;
    Studio.busy = false;
    try { A.studioRerender(); } catch(e){}
  }
}

/* ---------- the zip: story size, ordered names ----------
   His ask: "zip صور بمقاس الستوري وأسماء مرتبة". Every slide is drawn at 1080x1920 whatever
   the on-screen ratio is, named with a zero-padded index so plain text sorting keeps the order
   he set in the app, and packed with the store method (no recompression: the JPEG bytes go in
   exactly as encoded). */
function zipCrcTable(){
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++){ let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
  return t;
}
const ZIP_CRC = zipCrcTable();
function zipCrc32(u8){
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = ZIP_CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function zipStore(files){
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files){
    const data = new Uint8Array(await f.blob.arrayBuffer());
    const name = enc.encode(f.name);
    const crc = zipCrc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, 0, true);
    ch.setUint16(14, 0, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true);
    ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true);
    ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((n, a) => n + a.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(4, 0, true); end.setUint16(6, 0, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true); end.setUint16(20, 0, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
function zipSafeName(txt){
  return String(txt || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28);
}
/* the slides of the size chosen at the top, drawn once and reused: the preview, the ZIP,
   the per-image download and the PDF all read this same set, and none of them needs
   another step first. */
Studio.exportSlides = async function(){
  const dims = Studio.dims(), OW = dims[0], OH = dims[1];
  if ((Studio.out || []).length && Studio.out[0].w === OW && Studio.out[0].h === OH) return Studio.out;
  /* a video is never a slide: it travels to the planner as the file itself. Before this,
     a clip dropped in the workshop came out as a still PNG of one frame and looked like a
     finished reel. */
  const pics = (Studio.items || []).filter(it => it.kind !== 'video');
  const total = pics.length;
  if (!total) return [];
  try { await loadMarks(); } catch(e){}
  const made = [];
  for (let i = 0; i < total; i++){
    const item = pics[i];
    let el;
    try { el = await studioEl(item); } catch(e){ continue; }
    if (!item.w){ item.w = el.videoWidth || el.naturalWidth || 0; item.h = el.videoHeight || el.naturalHeight || 0; }
    const fitD = Studio.fit ? Studio.fitDimsFor(item) : null;
    const W = fitD ? fitD[0] : OW, H = fitD ? fitD[1] : OH;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    try { studioDraw(ctx, W, H, el, i, total, Studio.placeOf(item), Studio.modeOf(item)); }
    finally { studioRelease(el); }
    let blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    let ext = 'png';
    /* Instagram will not take a photo over its file limit: keep PNG while it fits,
       otherwise fall back to JPEG at 0.96 rather than shrinking the pixels */
    if (blob && blob.size > 7.5 * 1024 * 1024){
      const j = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.96));
      if (j){ blob = j; ext = 'jpg'; }
    }
    if (!blob) continue;
    const num = String(i + 1).padStart(2, '0');
    freeCanvas(cv);
    made.push({ blob, url: URL.createObjectURL(blob), name: 'artdar-' + num + '.' + ext, w:W, h:H, bytes:blob.size, fmt:ext, src:[item.w || 0, item.h || 0] });
  }
  if (!made.length) return [];
  /* the previous set is released: keeping both would hold every picture twice */
  try { (Studio.out || []).forEach(o => { try { URL.revokeObjectURL(o.url); } catch(e){} }); } catch(e){}
  Studio.out = made;
  try { A.studioRerender(); } catch(e){}
  return made;
};

Studio.zipExport = async function(){
  if (Studio.busy || !Studio.items.length) return;
  Studio.busy = true; Studio.exporting = true;
  toast('بجهّز الزيب…');
  try {
    const slides = await Studio.exportSlides();
    const [W, H] = Studio.dims();
    const pad = String(slides.length).length < 2 ? 2 : String(slides.length).length;
    const files = slides.map((o, i) => {
      const num = String(i + 1).padStart(pad, '0');
      const label = zipSafeName((Studio.items[i] && Studio.items[i].name) || '');
      return { name: 'artdar-' + num + (label ? '-' + label : '') + '.' + o.fmt, blob: o.blob, w: o.w, h: o.h };
    });
    if (!files.length) throw new Error('none');
    const zip = await zipStore(files);
    const url = URL.createObjectURL(zip);
    const a = document.createElement('a');
    /* every export used to land as artdar-3x4.zip: the size tabs never reached this name.
       The real output size, the slide count and the date are in it now. */
    const [zw, zh] = Studio.dims();
    const zd = new Date();
    const zstamp = zd.getFullYear() + '-' + String(zd.getMonth() + 1).padStart(2, '0') + '-' + String(zd.getDate()).padStart(2, '0');
    a.href = url; a.download = 'artdar-' + zw + 'x' + zh + '-' + files.length + 'slides-' + zstamp + '.zip';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch(e){} }, 60000);
    toast('الزيب جاهز: ' + files.length + ' صورة · ' + isoNums(W + '×' + H));
  } catch(e){
    toast('حصلت مشكلة في الزيب');
  }
  Studio.exporting = false; Studio.busy = false;
};

/* ---------- PDF: one page per slide, page box equal to the image, drawn at 0,0 ----------
   Lossless: each page carries the pixels as Flate-compressed RGB, so nothing is re-encoded
   through a lossy codec. The page MediaBox is exactly the image size and the image covers it,
   which is what he asked for: open the file and see full-size images, not small ones floating
   in empty space. */
async function deflateBytes(u8){
  if (typeof CompressionStream === 'function'){
    const cs = new CompressionStream('deflate');
    const stream = new Blob([u8]).stream().pipeThrough(cs);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return u8;                       /* no compression available: raw bytes still decode */
}
async function pdfFromSlides(pages, W){
  const enc = new TextEncoder();
  const parts = []; let len = 0;
  const put = b => { const u8 = (b instanceof Uint8Array) ? b : enc.encode(b); parts.push(u8); len += u8.length; };
  const offs = [];
  const obj = (n, body) => {
    offs[n] = len;
    put(n + ' 0 obj\n');
    if (Array.isArray(body)) body.forEach(put); else put(body);
    put('\nendobj\n');
  };
  /* every page may carry its own size and its own tappable links */
  let next = 3;
  const metas = pages.map(p => {
    const m = { page: next++, img: next++, content: next++, links: [] };
    for (const l of (p.links || [])) m.links.push({ x: l.x, y: l.y, w: l.w, h: l.h, url: l.url, id: next++ });
    return m;
  });
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + metas.map(m => m.page + ' 0 R').join(' ') + '] >>');
  for (let i = 0; i < pages.length; i++){
    const p = pages[i], m = metas[i];
    const pw = p.w || W, ph = p.h;
    const bmp = await createImageBitmap(p.blob);
    if (p.blob.type === 'image/jpeg'){
      /* his own JPEG bytes, straight into the file: DCTDecode carries them as they are, so the
         page in the PDF is bit-for-bit the image the app handed over */
      const jb = new Uint8Array(await p.blob.arrayBuffer());
      obj(m.img, ['<< /Type /XObject /Subtype /Image /Width ' + pw + ' /Height ' + ph +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jb.length + ' >>\nstream\n', jb, '\nendstream']);
    } else {
      const cv = document.createElement('canvas');
      cv.width = pw; cv.height = ph;
      const ctx = cv.getContext('2d');
      ctx.drawImage(bmp, 0, 0, pw, ph);
      const data = ctx.getImageData(0, 0, pw, ph).data;
      const rgb = new Uint8Array(pw * ph * 3);
      for (let q = 0, r = 0; q < data.length; q += 4, r += 3){ rgb[r] = data[q]; rgb[r+1] = data[q+1]; rgb[r+2] = data[q+2]; }
      const z = await deflateBytes(rgb);
      obj(m.img, ['<< /Type /XObject /Subtype /Image /Width ' + pw + ' /Height ' + ph +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ' + z.length + ' >>\nstream\n', z, '\nendstream']);
    }
    const content = 'q\n' + pw + ' 0 0 ' + ph + ' 0 0 cm\n/Im' + i + ' Do\nQ\n';
    obj(m.content, ['<< /Length ' + enc.encode(content).length + ' >>\nstream\n', enc.encode(content), '\nendstream']);
    for (const l of m.links){
      const y0 = Math.round(ph - (l.y + l.h)), y1 = Math.round(ph - l.y);
      const uri = String(l.url).replace(/[()\\]/g, c => '\\' + c);
      obj(l.id, '<< /Type /Annot /Subtype /Link /Rect [' + Math.round(l.x) + ' ' + y0 + ' ' + Math.round(l.x + l.w) + ' ' + y1 +
        '] /Border [0 0 0] /F 4 /A << /S /URI /URI (' + uri + ') >> >>');
    }
    const annots = m.links.length ? (' /Annots [' + m.links.map(l => l.id + ' 0 R').join(' ') + ']') : '';
    obj(m.page, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im' + i +
      ' ' + m.img + ' 0 R >> >> /Contents ' + m.content + ' 0 R' + annots + ' >>');
  }
  const total = next;
  const xrefAt = len;
  let xref = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
  for (let n = 1; n < total; n++) xref += String(offs[n] || 0).padStart(10, '0') + ' 00000 n \n';
  put(xref);
  put('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xrefAt + '\n%%EOF\n');
  return new Blob(parts, { type: 'application/pdf' });
}

/* ---------- the PDF header: page one only ----------
   A black band at the top of page one: his logo in a circle, the studio name beside it, three
   round contact buttons that are real links inside the file, then a lighter bordered strip with
   the area and the client. Pages after the first are the image alone, full size. Nothing is ever
   truncated: the band is measured and grows, and the image sits under it at full width. */
function loadImg(src){
  return new Promise(res => {
    if (!src) return res(null);
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}
Studio.headFields = function(){
  try {
    const h = (DB.settings && DB.settings.pdfHead) || {};
    return { area: h.area || '', client: h.client || '', address: h.address || '' };
  } catch(e){ return { area:'', client:'', address:'' }; }
};
/* the contact targets live in settings so they can change without a new build; until a target is
   set the button is drawn but carries no link, because a dead button is better than a wrong one */
/* the PDF is the only thing that leaves his hands with the client's name on it: it does not go
   out with a button that does nothing, so the action stays shut until all three links exist */
Studio.pdfReady = function(){
  const s = Studio.socialLinks();
  return !!(s.wa && s.ig && s.fb);
};
Studio.socialLinks = function(){
  let s = {};
  try { s = (DB.settings && DB.settings.social) || {}; } catch(e){}
  /* the exact targets his own quotation PDF carries, pulled from its link annotations */
  return {
    wa: s.wa || 'https://wa.me/201096850303',
    ig: s.ig || 'https://www.instagram.com/artdar_designs',
    fb: s.fb || 'https://www.facebook.com/profile.php?id=100063760645885'
  };
};
function headFonts(W){
  return {
    pad: Math.round(W * 0.055),
    label: Math.round(W * 0.0155),
    value: Math.round(W * 0.019),
    boxH: Math.round(W * 0.050),
    gap: Math.round(W * 0.013),
    padV: Math.round(W * 0.018),
    radius: Math.round(W * 0.016),
    hair: Math.max(1, Math.round(W / 700))
  };
}
/* The band is lifted from his own quotation PDF: a 300dpi raster of that band, drawn across the top
   of page one. Nothing in it is redrawn, so no font can substitute and the spacing is his. The file is
   split into the band itself and its closing gold rule, so the three fields can sit inside the black
   area beneath the contact row, between it and that rule. */
const BAND_TOP_RATIO = 777 / 2481;
const BAND_RULE_RATIO = 6 / 2481;
Studio.headLayout = function(ctx, W, head){
  const F = headFonts(W);
  const topH = Math.round(W * BAND_TOP_RATIO);
  const ruleH = Math.max(2, Math.round(W * BAND_RULE_RATIO));
  const fieldH = F.padV * 2 + F.boxH;
  return { F, topH, ruleH, fieldH, Hh: topH + fieldH + ruleH };
};
function rrPath(ctx, x, y, w, h, r){
  const k = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.lineTo(x + w - k, y); ctx.quadraticCurveTo(x + w, y, x + w, y + k);
  ctx.lineTo(x + w, y + h - k); ctx.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  ctx.lineTo(x + k, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - k);
  ctx.lineTo(x, y + k); ctx.quadraticCurveTo(x, y, x + k, y);
  ctx.closePath();
}
async function drawHead(ctx, PW, L, head){
  const F = L.F;
  const topH = L.topH;
  /* the whole band area is black, so the lifted raster, the field strip and the rule join with no seam */
  ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, PW, L.Hh);
  const bandTop = await loadImg('/band-top.png');
  if (bandTop){ try { ctx.drawImage(bandTop, 0, 0, PW, topH); } catch(e){} }
  /* the contact row's own rectangles, measured from his quotation with pdftotext -bbox and
     converted to fractions of the band, so the three links sit on the glyphs */
  const social = Studio.socialLinks();
  const linkSpec = [
    { f0: 0.235, f1: 0.425, url: social.wa || 'https://wa.me/201096850303' },
    { f0: 0.440, f1: 0.600, url: social.ig || 'https://instagram.com/artdar_designs' },
    { f0: 0.630, f1: 0.790, url: social.fb || '' }
  ];
  const links = [];
  for (const s of linkSpec){
    if (!s.url) continue;
    links.push({ x: Math.round(PW * s.f0), y: Math.round(topH * 0.885), w: Math.round(PW * (s.f1 - s.f0)), h: Math.round(topH * 0.078), url: s.url });
  }
  /* the three fields, inside the black band, small dark boxes with a thin border */
  const fields = [
    { label: 'CLIENT', value: head.client || '' },
    { label: 'ADDRESS', value: head.address || '' },
    { label: 'AREA', value: head.area ? ('= ' + head.area + ' m²') : '= —' }
  ];
  const boxW = Math.round((PW - F.pad * 2 - F.gap * 2) / 3);
  const boxY = topH + F.padV;
  const lFont = '500 ' + F.label + 'px "IBM Plex Sans Arabic", system-ui, sans-serif';
  const vFont = '500 ' + F.value + 'px "IBM Plex Sans Arabic", system-ui, sans-serif';
  const inner = Math.round(F.padV * 0.7);
  fields.forEach((f, i) => {
    const bx = PW - F.pad - boxW - i * (boxW + F.gap);
    ctx.fillStyle = '#141412';
    rrPath(ctx, bx, boxY, boxW, F.boxH, F.radius); ctx.fill();
    ctx.strokeStyle = '#3c3a31'; ctx.lineWidth = F.hair;
    rrPath(ctx, bx + F.hair / 2, boxY + F.hair / 2, boxW - F.hair, F.boxH - F.hair, F.radius); ctx.stroke();
    const mid = boxY + F.boxH / 2;
    /* inside the box the reading order is left to right: label first, then its value */
    ctx.direction = 'ltr'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillStyle = '#8f8a7e'; ctx.font = lFont;
    const lx = bx + inner;
    ctx.fillText(f.label, lx, mid);
    if (f.value){
      const lw = ctx.measureText(f.label).width;
      ctx.fillStyle = '#f2efe6'; ctx.font = vFont;
      ctx.fillText(f.value, lx + lw + Math.round(inner * 0.8), mid);
    }
  });
  const rule = await loadImg('/band-rule.png');
  if (rule){ try { ctx.drawImage(rule, 0, topH + L.fieldH, PW, L.ruleH); } catch(e){} }
  return links;
}

Studio.pdfLayout = function(){
  try { return ((DB.settings && DB.settings.pdfLayout) === 'flow') ? 'flow' : 'page'; } catch(e){ return 'page'; }
};
async function paintPage(files, PW, Hi, head, L, o){
  const cv = document.createElement('canvas');
  cv.width = PW; cv.height = o.pageH;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, PW, o.pageH);
  let links = [];
  if (o.withHead) links = await drawHead(ctx, PW, L, head);
  const top = (o.withHead ? L.Hh : 0) + o.inset;
  for (let i = 0; i < files.length; i++){
    const bmp = await createImageBitmap(files[i]);
    ctx.drawImage(bmp, o.inset, top + i * (Hi + o.gap), PW - o.inset * 2, Hi);
  }
  /* the page is photographic, so it is encoded once as JPEG at 0.95 instead of being expanded to
     PNG: the PDF writer then carries those exact bytes (DCTDecode) with no second encode */
  let out = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.95));
  if (!out) out = await new Promise(res => cv.toBlob(res, 'image/png'));
  return { blob: out, w: PW, h: o.pageH, links };
}
async function composePages(files, W, Hi, head){
  const layout = Studio.pdfLayout();
  const inset = Math.round(W * 0.04);
  const gap = Math.round(Hi * 0.055);
  const PW = W + inset * 2;
  const probe = document.createElement('canvas').getContext('2d');
  const L = Studio.headLayout(probe, PW, head);
  const pages = [];
  if (layout === 'flow'){
    const pageH = L.Hh + inset + files.length * Hi + (files.length - 1) * gap + inset;
    pages.push(await paintPage(files, PW, Hi, head, L, { pageH, withHead: true, inset, gap }));
    return pages;
  }
  for (let i = 0; i < files.length; i++){
    const pageH = (i === 0 ? L.Hh : 0) + inset + Hi + inset;
    pages.push(await paintPage([files[i]], PW, Hi, head, L, { pageH, withHead: i === 0, inset, gap: 0 }));
  }
  return pages;
}
Studio.pdfAsk = async function(){
  if (!Studio.pdfReady()){ toast('الـPDF محتاج روابط التواصل التلاتة الأول'); return; }
  if (!(Studio.items || []).length){ toast('ضيف صور الأول'); return; }
  /* the PDF draws its own slides at the size chosen above: it never waits for the ZIP
     and needs no other preparation step */
  toast('بجهّز الصور للـPDF…');
  let files = [];
  try { files = await Studio.exportSlides(); } catch(e){ files = []; }
  if (!files.length){ toast('مش قادر أجهّز الصور — جرّب تاني'); return; }
  /* nothing is carried forward: a stale client name on a document for another client is the one
     mistake that leaves his hands and cannot be taken back, so every open starts blank */
  const def = 'artdar-carousel-' + new Date().toISOString().slice(0, 10);
  const h = { area:'', client:'', address:'' };
  const field = (id, label, val) => `<label class="lrow" style="margin-top:6px"><span class="grow"><b>${label}</b></span></label>
    <input id="${id}" type="text" value="${esc(val || '')}" style="width:100%;margin:4px 0 10px;padding:12px 14px;border-radius:14px;border:1px solid var(--line);font:inherit;background:var(--surface2)">`;
  openSheet(`<div class="sheethead"><div><h3>حفظ كـPDF</h3>
      <p class="hint" style="margin-top:6px">${files.length} صفحة · ${files[0].w}×${files[0].h} · الرأس في الصفحة الأولى بس: اللوجو واسم الاستوديو وأزرار التواصل والمساحة واسم العميل.</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
    ${field('pdfarea', 'المساحة (m²)', h.area)}
    ${field('pdfclient', 'اسم العميل', h.client)}
    ${field('pdfaddress', 'العنوان', h.address)}
    ${field('pdfname', 'اسم الملف', def)}
    <button class="btn primary block" onclick="A.studioPdfSave()">احفظ الـPDF</button>`);
  setTimeout(() => { const el = document.getElementById('pdfclient'); if (el) el.focus(); }, 120);
};
A.studioPdfSave = async function(){
  /* one build per press: a second tap while the first is still composing drew every page
     twice */
  if (A._pdfBusy){ toast('الـPDF بيتبني…'); return; }
  A._pdfBusy = true;
  const files = Studio.out || [];
  if (!files.length){ A._pdfBusy = false; return; }
  const val = id => { const el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
  const head = { area: val('pdfarea'), client: val('pdfclient'), address: val('pdfaddress') };
  const raw = val('pdfname') || 'artdar-carousel';
  const name = raw.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, '-').slice(0, 60) || 'artdar-carousel';
  const W = files[0].w, Hi = files[0].h;
  closeSheet();
  toast('بجهّز الـPDF…');
  try {
    const pages = await composePages(files.map(f => f.blob), W, Hi, head);
    const blob = await pdfFromSlides(pages, W);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name + '.pdf';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch(e){} }, 60000);
    toast('الـPDF جاهز: ' + pages.length + ' صفحة');
  } catch(e){
    toast('حصلت مشكلة في الـPDF');
  } finally {
    A._pdfBusy = false;
  }
};
/* iOS is the one platform where a plain anchor download of an image is not the path:
   the share sheet is. Kept here because the download path in this file calls it. */
function storyIsIOS(){
  try {
    const ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;  /* iPadOS */
  } catch(e){}
  return false;
}
async function studioShare(){
  if (!Studio.out.length) return;
  const files = Studio.out.map(o => new File([o.blob], o.name, { type: o.blob.type || 'image/png' }));
  try {
    if (navigator.canShare && navigator.canShare({ files })){
      await navigator.share({ files, text: 'ArtDar' });
      return;
    }
  } catch(e){ if (e && e.name === 'AbortError') return; }
  studioSaveOne(0);
  toast('اتنزلت الصور، ارفعها من الاستوري');
}
function studioSaveOne(i){
  const o = Studio.out[i];
  if (!o) return;
  const a = document.createElement('a');
  a.href = o.url; a.download = o.name;
  document.body.appendChild(a); a.click(); a.remove();
}
function isStandaloneApp(){
  try{
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
    if (navigator.standalone === true) return true;
  }catch(e){}
  return false;
}
function canShareOne(file){
  try{ return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [file] })); }catch(e){ return false; }
}
/* Saving one slide. In an installed app an automatic blob download is often dropped on
   the floor, so there the share sheet is the route that actually lands in the gallery;
   in a normal tab the download is the route and share is the fallback. No toast is shown
   unless something really fired. */
async function studioSaveSlide(i){
  const o = (Studio.out || [])[i];
  if (!o) return;
  const file = new File([o.blob], o.name, { type: o.blob.type || 'image/png' });
  const done = (Studio.out || []).length > 1 ? 'نزّلنا الصورة ' + (i + 1) + ' من ' + Studio.out.length : 'نزّلنا الصورة';
  if ((storyIsIOS() || isStandaloneApp()) && canShareOne(file)){
    try{
      await navigator.share({ files: [file], title: 'ArtDar' });
      return;
    }catch(e){
      if (e && e.name === 'AbortError') return;
    }
  }
  if (storyIsIOS()){
    toast('مش قادر أحفظ الصورة من هنا — افتح التطبيق من المتصفح ونزّلها من هناك');
    return;
  }
  try{
    studioSaveOne(i);
    toast(done);
    /* the button itself says it happened, so the feedback does not depend on a toast
       that a busy screen or a slow frame can swallow */
    try {
      const btn = document.querySelectorAll('.slidesave')[i];
      if (btn && !btn.dataset.done){
        const old = btn.innerHTML;
        btn.dataset.done = '1';
        btn.innerHTML = icon('check', 16) + ' اتنزّلت';
        setTimeout(() => { try { btn.innerHTML = old; delete btn.dataset.done; } catch(e){} }, 2400);
      }
    } catch(e){}
  }catch(e){
    if (canShareOne(file)){
      try{ await navigator.share({ files: [file], title: 'ArtDar' }); return; }catch(err){ if (err && err.name === 'AbortError') return; }
    }
    toast('مش قادر أحفظ الصورة هنا');
  }
}

/* ---------- الورشة view ---------- */
/* a size is a left-to-right run. Inside an Arabic sentence the bidi algorithm puts the
   second number to the left of the first, so 1080x1350 is read on screen as 1350x1080.
   isolate it, and it always reads the way it was written. */
function dim(a, b){
  return `<span dir="ltr" style="unicode-bidi:isolate;white-space:nowrap">${a}×${b}</span>`;
}
/* the same isolation for plain text: a toast or a top bar escapes its string, so the
   numbers have to be isolated with characters instead of markup */
function isoNums(t){ return '\u2066' + t + '\u2069'; }

/* the saved carousels open in a sheet from one button, so the workshop starts with the pictures */
function studioSavedListHTML(){
  const saved = (DB.carousels || []).slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return `      <div class="list">
        ${saved.map(c => {
          const its = c.items || [];
          const vids = its.filter(x => x.kind === 'video');
          const pics = its.filter(x => x.kind !== 'video');
          const first = its[0] || {};
          const pv = first.kind === 'video' ? (first.poster || '') : (first.src || '');
          const d0 = vids.length ? fmtDur(vids[0].dur) : '';
          const what = vids.length
            ? ('فيديو' + (pics.length ? ' + ' + pics.length + ' صورة' : '') + (d0 ? ' · ' + d0 : ''))
            : (pics.length + ' صورة');
          const gone = !pv && !first.driveId;
          return `<div class="lrow">
            ${pv ? `<img class="lthumb" src="${imgSrc(pv)}" alt="">` : `<span class="lthumb lthumb-ph">${icon(vids.length ? 'video' : 'image',16)}</span>`}
            <span class="grow"><b class="ell">${esc(studioTitleOf(c))}</b><small>${esc((c.format === 'story' ? 'ستوري' : 'كاروسيل') + ' · ' + what + (gone ? ' · مش على الجهاز' : '') + ' · ' + studioWhen(c))}${c.id === Studio.currentId ? ' · مفتوح دلوقتي' : ''}</small></span>
            <button class="btn sm tonal" onclick="A.closeSheet();Studio.openSaved('${c.id}')">افتح</button>
            <button class="iconbtn plain" onclick="Studio.deleteSaved('${c.id}')" aria-label="امسح">${icon('trash',18)}</button>
          </div>`;
        }).join('')}
      </div>
`;
}
function viewStudio(){
  /* the workshop used to open empty even with carousels saved, so every visit started with
     «لسه مفيش صور». Open the one he touched last, once per app run, and only when it is empty. */
  const lastSaved = (DB.carousels || []).slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  if (!Studio.items.length && !Studio.autoOpened){
    /* what he was working on comes first; the last saved one only when there is nothing */
    if (Studio.restoreDraft()) Studio.autoOpened = true;
    else if (lastSaved){ Studio.autoOpened = true; setTimeout(() => { try { Studio.openSaved(lastSaved.id); } catch(e){} }, 0); }
  }
  const [W, H] = Studio.dims();
  const items = Studio.items;
  const saved = (DB.carousels || []).slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const curRec = Studio.currentId ? saved.find(c => c.id === Studio.currentId) : null;
  const outSize = Studio.items.some(i => i.w) ? Studio.outSize() : null;
  /* the line above «المقاس» follows the chip that is selected right now, not the last thing
     that was built: it kept saying «كاروسيل» with the old size after a story was picked */
  const fitNoPic = Studio.fit && !(Studio.items || []).some(i => i.w && i.h);
  const kicker = studioSizeName() + (fitNoPic ? ' · مقاس أول صورة' : ' ' + isoNums(W + '×' + H));
  return `${topbar('الورشة', kicker)}
  <div class="pad">
    ${typeof driveNoticeHTML === 'function' ? driveNoticeHTML('معاينات الورشة مش ظاهرة لأن الجهاز ده مش موصول بدرايف حسابك') : ''}
    ${saved.length ? `<button class="btn tonal block" style="margin-top:14px;justify-content:space-between" onclick="Studio.savedSheet()">
      <span class="row" style="gap:8px">${icon('layers',17)} المحفوظ في الورشة${curRec ? ' · مفتوح: ' + esc(studioTitleOf(curRec)) : ''}</span><b>${saved.length}</b></button>` : ''}
    <div class="section" id="itemsblock" style="margin-top:14px">
      <div class="sechead"><h2 class="h2"><span class="stepn">1</span>الصور والفيديوهات${items.length ? ` <span class="h2count">${isoNums(String(items.length))}</span>` : ''}</h2></div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn primary grow" onclick="A.studioAddSheet()">${icon('plus',17)} أضف صور أو فيديو</button>
      </div>
      ${items.length ? `<div class="stgrid">${items.map((it, i) => {
        const th = it.kind === 'video'
          ? (it.thumb || (it.m && it.m.poster) || '')
          : (it.url || (it.thumb ? imgSrc(it.thumb) : '') || (it.m ? memSrc(it.m, false) : ''));
        const d0 = it.kind === 'video' ? fmtDur(it.m && it.m.dur) : '';
        const body = it.kind === 'video'
          ? (th
              ? `<img src="${imgSrc(th)}" alt="">`
              : `<div class="stph stvid"></div>`)
          : (th ? `<img src="${th}" alt="" >` : (it.m && it.m.driveId ? `<div class="stph imghold" data-mid="${it.m.id}"></div>` : `<div class="stph">${icon('cloud',18)}</div>`));
        return `
        <div class="stcard" onpointerdown="studioTileStart(event)" onpointerup="studioTileEnd(event,'${it.id}')">
          <div class="stnum">${i + 1}</div>
          ${body}
          ${it.kind === 'video' ? `<button class="stplaybtn" onclick="event.stopPropagation();A.studioPlay('${it.id}')" aria-label="شغّل الفيديو">${icon('video',14)}</button>` : ''}
          <div class="stmeta">${d0 ? `<span class="stdur">${d0}</span>` : ''}<span class="stname">${esc(it.name)}</span></div>
          <div class="stact">
            <button class="iconbtn plain" onclick="Studio.actions('${it.id}')" aria-label="خيارات الصورة">⋯</button>
          </div>
          <button class="stgrab" data-grab="${it.id}" aria-label="اسحب لتغيير الترتيب">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/></svg>
          </button>
        </div>`;}).join('')}</div>` : `<div class="empty">لسه مفيش صور. ضيف من الموبايل أو من صور مشروع محفوظ.</div>`}
    </div>

    <div class="card cardpad" style="margin-top:12px">
      <h2 class="h2"><span class="stepn">2</span>الشكل والمقاس</h2>
      <div class="seg" style="margin-bottom:8px">
        <button class="${Studio.format !== 'story' ? 'on' : ''}" onclick="Studio.setFormat('carousel')">كاروسيل</button>
        <button class="${Studio.format === 'story' ? 'on' : ''}" onclick="Studio.setFormat('story')">ستوري</button>
      </div>
      <div class="seg seg4">
        ${Studio.RATIOS.filter(r => Studio.allowed().some(d => d[0] === r.w && d[1] === r.h)).map(r => { const sel = !Studio.fit && Studio.ratio === r.k; return `<button class="${sel ? 'on' : ''}${(sel && r.k === '4:5') ? ' lead' : ''}" onclick="Studio.setRatio('${r.k}')"><span>${r.k}</span></button>`; }).join('')}
        <button class="full${Studio.fit ? ' on' : ''}" onclick="Studio.setFull()"><span>صورة كاملة</span></button>
      </div>
      ${Studio.fit ? `<p class="hint" style="margin:8px 2px 0">«صورة كاملة» = الصورة كلها من غير قص، وأقرب مقاس مسموح (${Studio.dims()[0]}×${Studio.dims()[1]})، والفراغ بيتغطى بضباب من نفس الصورة.</p>` : ''}
      ${Studio.fit ? `<div class="row" style="gap:8px;margin-top:8px;align-items:center">
        <span class="sub" style="font-size:11px">لون الفراغ لو صورة بمقاس مختلف</span>
        ${['#000000','#ffffff','#f1f1ec','#aab96b'].map(c => `<button onclick="Studio.setFitBg('${c}')" aria-label="لون ${c}" style="width:26px;height:26px;border-radius:50%;padding:0;background:${c};border:2px solid ${Studio.fitBg === c ? 'var(--olive,#aab96b)' : 'var(--line2,#d8d8d0)'}"></button>`).join('')}
        <input type="color" value="${esc(Studio.fitBg)}" onchange="Studio.setFitBg(this.value)" aria-label="لون تاني" style="width:34px;height:26px;border:1px solid var(--line2,#d8d8d0);border-radius:8px;background:none;padding:0">
      </div>` : ''}
    </div>

    <div class="card cardpad" style="margin-top:12px">
      <h2 class="h2">شكل الإطار</h2>
      <div class="frow" style="gap:8px;margin-top:10px">
        <button class="fopt ${Studio.frame !== 'strip' ? 'on' : ''}" onclick="Studio.setFrame('bar')">
          <span class="fprev" data-fprev="bar" style="flex:none;height:132px;width:auto;aspect-ratio:${W}/${H}"></span>
          <b>شريط تحت</b>
        </button>
        <button class="fopt ${Studio.frame === 'strip' ? 'on' : ''}" onclick="Studio.setFrame('strip')">
          <span class="fprev" data-fprev="strip" style="flex:none;height:132px;width:auto;aspect-ratio:${W}/${H}"></span>
          <b>شريط جانبي</b>
        </button>
      </div>
      <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">
        <button class="chip ${Studio.safe ? 'on' : ''}" onclick="Studio.toggleSafe()">${Studio.safe ? '✓ ' : ''}منطقة الأمان</button>
        ${Studio.format === 'story' ? `<button class="chip ${Studio.band ? 'on' : ''}" onclick="Studio.toggleBand()">${Studio.band ? '✓ ' : ''}شريط اللوجو</button>` : ''}
      </div>
      ${Studio.hasVideo() ? `<p class="hint" style="margin:8px 2px 0">الفيديو من غير شريط لوجو — إحنا مش بنعيد ترميز الفيديو، فمفيش حاجة تتطبع عليه.</p>` : ''}
      <div class="field" style="margin-top:12px">
        <label>سطر تاني تحت الاسم (اختياري)</label>
        <input id="frameline" value="${esc(Studio.line)}" placeholder="مثال: تصميم داخلي — الإسكندرية"
          style="width:100%;height:44px;border-radius:14px;border:1.5px solid var(--line2);background:var(--surface);padding:0 14px;font:inherit;color:var(--ink)"
          onchange="Studio.setLine(this.value)">
      </div>
    </div>

    <div class="sechead" style="margin-top:18px"><h2 class="h2"><span class="stepn">3</span>جهّز ونزّل</h2></div>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <button id="stbuild" class="btn primary grow stbuild${Studio.busy ? ' working' : ''}" onclick="A.studioBuild()" ${!items.length ? 'disabled' : ''} ${Studio.busy ? 'aria-busy="true"' : ''}>${Studio.busy ? 'بيجهّز…' : 'جهّز الكاروسيل'}</button>
      ${items.length ? `<button class="iconbtn" onclick="Studio.saveAsk()" aria-label="احفظ في الورشة" title="احفظ في الورشة">${icon('download',18)}</button>` : ''}
      ${items.length ? `<button class="iconbtn" onclick="Studio.toPlanner()" aria-label="ضيف للجدول" title="ضيف للجدول">${icon('calendar',18)}</button>` : ''}
    </div>
    ${items.length ? `<button class="btn ghost sm" style="margin-top:14px;color:var(--danger)" onclick="Studio.clearAsk()">${icon('trash',16)} فضّي الورشة</button>` : ''}
    ${(!Studio.out.length && Studio.stale) ? `<div class="card cardpad" id="staleblock" style="margin-top:12px">
      <p class="sub" style="margin:0">${esc(Studio.stale)}</p>
    </div>` : ''}
    ${Studio.out.length ? `<div class="section" id="resblock">
      <div class="sechead"><h2 class="h2">الكاروسيل جاهز</h2><span class="muted" id="resnum">1/${Studio.out.length}</span></div>
      <p class="sub">${Studio.out.length} صورة · ${dim(Studio.out[0].w, Studio.out[0].h)} · ${Studio.out[0].fmt === 'png' ? 'PNG من غير ضغط' : 'JPEG 0.96'}</p>
      <p class="sub" style="margin-top:4px">الأصل ${dim(Studio.out[0].src[0], Studio.out[0].src[1])} — الناتج ${dim(Studio.out[0].w, Studio.out[0].h)}${Studio.out[0].src[0] < Studio.out[0].w ? ' (الصورة أصغر من المقاس فاتكبّرت)' : ''}</p>
      <div class="rescar" id="rescar" onscroll="studioResScroll(this)">
        ${Studio.out.map((o, i) => `<div class="resslide"><img src="${o.url}" alt="" >
          <button class="slidesave" onclick="studioSaveSlide(${i})">${icon('download',16)} تنزيل</button></div>`).join('')}
      </div>
      <div class="resdots" id="resdots">${Studio.out.map((_, i) => `<i class="${i === 0 ? 'on' : ''}" onclick="studioResGo(${i})"></i>`).join('')}</div>
      <button class="btn primary block" style="margin-top:12px" onclick="studioShareAll()">${icon('upload',17)} مشاركة</button>
      <div class="row" style="gap:8px;margin-top:8px">
        <button class="btn tonal grow" onclick="Studio.zipExport()">ZIP</button>
        ${Studio.pdfReady()
          ? `<button class="btn tonal grow" onclick="Studio.pdfAsk()">PDF</button>`
          : `<button class="btn tonal grow" disabled aria-disabled="true">PDF</button>`}
      </div>
      ${Studio.pdfReady() ? '' : `<p class="hint" style="margin:6px 2px 0">الـPDF بيطلع للعميل بروابط التواصل، فمحتاج الواتساب والإنستجرام والفيسبوك قبل ما يشتغل.</p>`}
      <button class="btn tonal block" style="margin-top:8px" onclick="studioBackToEdit()">${icon('back',17)} رجوع للتعديل</button>
      <button class="btn ghost block" style="margin-top:10px" onclick="studioToggleHelp()">إزاي الكاروسيل يروح إنستجرام؟</button>
      <div id="reshelp" style="display:none;margin-top:10px">
        <div class="card" style="padding:14px 16px">
          <p class="sub" style="margin:0 0 10px">إنستجرام ماعندوش ملف اسمه «كاروسيل». الكاروسيل بيتعمل جوه إنستجرام نفسه: بتختار كذا صورة في منشور واحد.</p>
          <ol class="sub" style="margin:0;padding-inline-start:18px;line-height:1.9">
            <li>اضغط «مشاركة» واختار إنستجرام من القايمة.</li>
            <li>لو فتح صورة واحدة بس: دي نسخة إنستجرام عندك، مش بتاخد أكتر من صورة من برّه.</li>
            <li>ساعتها اضغط «مشاركة» واختار «الصور» أو أي تطبيق تاني — بياخد الصور كلها مرة واحدة.</li>
          </ol>
          <p class="sub" style="margin:10px 0 0">الصور بأسماء مرقّمة (artdar-01، artdar-02) عشان ترتيبها يبان.</p>
        </div>
      </div>
    </div>` : ''}
  </div>`;
}

/* A 220 px frame drawn from a 3600 px render is what made entering الورشة cost ~170 ms.
   Previews draw from the 420 px copy the item already carries (same framing), or from one
   downscaled 700 px copy, and the export still draws from the original pixels. */
const _prevCache = new Map();
async function studioPreviewSource(item){
  const hit = _prevCache.get(item.id);
  if (hit) return hit;
  let out = null;
  const small = item.thumb || (item.m && (item.m.thumb || item.m.poster));
  if (small){ try { out = await imageEl(imgSrc(small)); } catch(e){ out = null; } }
  if (!out){
    const el = await studioEl(item);
    const w = el.videoWidth || el.naturalWidth || 0;
    if (w > 900){
      const k = 700 / w;
      const cv = document.createElement('canvas');
      cv.width = Math.round(w * k);
      cv.height = Math.round((el.videoHeight || el.naturalHeight || w) * k);
      cv.getContext('2d').drawImage(el, 0, 0, cv.width, cv.height);
      studioRelease(el);
      out = cv;
    } else out = el;
  }
  _prevCache.set(item.id, out);
  return out;
}

/* live previews of the two frame styles */
let studioPrevGen = 0;
async function studioDrawPreviews(){
  /* one drawing pass at a time, and only while the workshop is on screen: a tap on the
     tab bar must never wait behind six canvas renders */
  const gen = ++studioPrevGen;
  if (!window.__marksReady){ try { loadMarks(); } catch(e){} return; }
  if (routeOf().indexOf('/studio') !== 0) return;
  const hosts = [...document.querySelectorAll('[data-fprev]')];
  if (!hosts.length) return;
  let src = null;
  const it = Studio.items[0];
  if (it){
    try { src = await studioPreviewSource(it); } catch(e){ src = null; }
  }
  /* the preview is the point of that card now, so it is drawn at the width it is shown at:
     a 220px canvas stretched across the card looked soft */
  const dims = Studio.dims();
  const W = 260, H = Math.round(W * dims[1] / Math.max(1, dims[0]));
  for (const h of hosts){
    if (gen !== studioPrevGen || routeOf().indexOf('/studio') !== 0) return;
    const f = h.dataset.fprev === 'cur' ? Studio.frame : h.dataset.fprev;
    const cv = document.createElement('canvas');
    cv.width = W * 2; cv.height = H * 2;
    const ctx = cv.getContext('2d');
    ctx.scale(2, 2);
    const keep = Studio.frame;
    Studio.frame = f;
    studioDraw(ctx, W, H, src, 0, 1);
    Studio.frame = keep;
    if (Studio.safe){
      const box = Studio.safeBox(W, H);
      if (box){
        const x0 = box.x, y0 = box.y, cw = box.w, ch = box.h;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.45)';
        ctx.fillRect(0, 0, W, y0);
        ctx.fillRect(0, y0 + ch, W, H - y0 - ch);
        ctx.fillRect(0, y0, x0, ch);
        ctx.fillRect(x0 + cw, y0, W - x0 - cw, ch);
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x0 + 0.75, y0 + 0.75, cw - 1.5, ch - 1.5);
        ctx.restore();
      }
    }
    h.innerHTML = '';
    h.appendChild(cv);
    await new Promise(r => setTimeout(r, 0));
  }
}


/* load the ArtDar logo for canvas frames */
(function logoBoot(){
  const wsrc = window.ARTDAR_LOGO_WHITE_SRC;
  if (wsrc){
    const wi = new Image();
    wi.onload = () => { window.ARTDAR_LOGO_WHITE_EL = wi; if (routeOf().startsWith('/studio')) { try { studioDrawPreviews(); } catch(e){} } };
    wi.src = wsrc;
  }
  try { document.fonts.load('40px "ArtDar Display"').then(() => { if (routeOf().startsWith('/studio')) { try { studioDrawPreviews(); } catch(e){} } }); } catch(e){}
})();

/* The frame mark comes from the full-size master, never from the 160 px header copy: the
   export runs to 5120 px and an upscaled badge shows immediately. It is fetched when the
   workshop opens, not at boot, so the library screens do not pay for it. */
function loadMarks(){
  if (window.__marksPromise) return window.__marksPromise;
  const one = src => new Promise(res => {
    if (!src) return res(null);
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = src;
  });
  window.__marksPromise = Promise.all([
    one(window.ARTDAR_EMBLEM_SRC),
    one(window.ARTDAR_LOGO_CANVAS_SRC || window.ARTDAR_LOGO_SRC),
    /* a canvas never asks for a web font by itself: without this the first export after a
       launch drew the band's name in the fallback face */
    (document.fonts && document.fonts.load ? document.fonts.load('600 40px "ArtDar Bar"').catch(() => null) : null)
  ]).then(([em, lg]) => {
    if (em) window.ARTDAR_EMBLEM_EL = em;
    if (lg) window.ARTDAR_LOGO_EL = lg;
    window.__marksReady = true;
    if (routeOf().startsWith('/studio')) { try { studioDrawPreviews(); } catch(e){} }
    return true;
  });
  return window.__marksPromise;
}
window.loadMarks = loadMarks;

/* ---------- result screen helpers ---------- */
function studioResIndex(el){
  const kids = [...el.children];
  if (!kids.length) return 0;
  const box = el.getBoundingClientRect();
  let best = 0, bd = Infinity;
  kids.forEach((k, idx) => {
    const r = k.getBoundingClientRect();
    const d = Math.abs(r.left - box.left);
    if (d < bd){ bd = d; best = idx; }
  });
  return best;
}
function studioResScroll(el){
  const n = Studio.out.length || 1;
  const i = Math.min(n - 1, studioResIndex(el));
  const num = document.getElementById('resnum');
  if (num) num.textContent = (i + 1) + '/' + n;
  document.querySelectorAll('#resdots i').forEach((d, k) => d.classList.toggle('on', k === i));
}
function studioResGo(i){
  const el = document.getElementById('rescar');
  if (!el) return;
  const k = el.children[i];
  if (k) k.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
}
async function studioShareAll(){
  const out = Studio.out || [];
  if (!out.length) return;
  /* Studio.out items carry no name of their own, so the shared files used to arrive nameless:
     name them in order, the same 01/02/03 rule the zip uses */
  const files = out.map((o, i) => new File([o.blob], o.name || (String(i + 1).padStart(2, '0') + '.png'), { type: o.blob.type || 'image/png' }));
  try{
    if (navigator.canShare && navigator.canShare({ files })){
      await navigator.share({ files, title: 'ArtDar' });
      return;
    }
  } catch(e){
    if (e && e.name === 'AbortError') return;
    console.warn('share', e && (e.message || e));
  }
  /* no share sheet in this browser. Fifteen separate downloads was the old fallback: the
     phone keeps one file and buries the rest, so it looked like nothing happened at all.
     One zip, one file, one thing to send. */
  toast('المتصفح ده مش بيفتح قايمة المشاركة — بجهّز الزيب بدالها');
  try { await Studio.zipExport(); return; } catch(e){}
  studioSaveOne(0);
  toast('المتصفح مش بيفتح المشاركة — نزّلنا أول صورة بس، استخدم «حفظ بصيغة ZIP»');
}
/* ---------- the crop preview ----------
   Tapping a generated slide opens THAT slide large: one finger moves the picture, two pinch to
   scale, double-tap returns to the fitted default. Every slide keeps its own placement, and the
   exporter draws from exactly those numbers, so the preview is the file. Back always lands in the
   studio: the preview puts one entry on the history stack and takes it off again, so the phone's
   own back gesture cannot throw him out to the projects list. No new button anywhere. */
let cropPaint = 0, cropTap = null;
/* tapping a picture in the media list opens it large: the preview lives on the source picture,
   not on the generated slide, so the crop he picks there is the picture's own and every picture
   keeps its own answer. A swipe across the list is a scroll, not a tap. */
let tileTap = null;
function studioTileStart(e){ tileTap = { x: e.clientX, y: e.clientY }; }
function studioTileEnd(e, id){
  const s = tileTap; tileTap = null;
  if (!s) return;
  /* the options button and the drag handle keep their own jobs */
  if (e.target && e.target.closest && e.target.closest('.stact,.stgrab')) return;
  if (Math.abs(e.clientX - s.x) + Math.abs(e.clientY - s.y) > 8) return;
  const idx = (Studio.items || []).findIndex(x => x.id === id);
  if (idx >= 0) studioCropOpen(idx);
}
async function studioCropOpen(idx){
  if (!Studio.items.length) return;
  const item = Studio.items[idx] || Studio.items[0];
  if (!item) return;
  const [EW, EH] = Studio.dims();
  const before = JSON.stringify(Studio.placeOf(item) || null);
  const beforeMode = Studio.modeOf(item);
  const host = document.createElement('div');
  host.id = 'cropwrap';
  host.style.cssText = 'position:fixed;inset:0;z-index:90;background:var(--bg,#f1f1ec);display:flex;flex-direction:column';
  host.innerHTML = `
    <div class="topbar">
      <button class="iconbtn plain" aria-label="رجوع" id="cropback">${icon('back',22)}</button>
      <div class="grow" style="text-align:center"><div class="eyebrow">المعاينة ${idx + 1}/${Studio.items.length}</div><b class="ell" style="display:block">${esc(item.name || 'الصورة')}</b></div>
      <span style="width:44px"></span>
    </div>
    <div class="row" id="cropmode" style="gap:8px;padding:10px 16px 0;justify-content:center">
      <button class="btn sm tonal" data-m="fit">كاملة</button>
      <button class="btn sm tonal" data-m="crop">قص</button>
    </div>
    <div id="cropstage" style="flex:1;display:grid;place-items:center;overflow:hidden;touch-action:none;padding:10px">
      <canvas id="cropcv" style="border-radius:14px;box-shadow:0 10px 34px rgba(0,0,0,.14);touch-action:none"></canvas>
    </div>
    <p class="sub" id="crophint" style="text-align:center;margin:0 16px 20px;display:none">اقرّب بإصبعين أو اسحب بإيدك تحدّد اللي يظهر. دوس مرتين ترجع للأصل.</p>`;
  document.body.appendChild(host);
  try { window.__cropOpen = true; } catch(e){}
  const cv = host.querySelector('#cropcv');
  const stage = host.querySelector('#cropstage');
  const hint = host.querySelector('#crophint');
  const cw = Math.max(220, Math.min(stage.clientWidth - 20, 520));
  const ch = Math.round(cw * EH / EW);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  const ctx = cv.getContext('2d');
  const el = await studioEl(item);
  const paint = () => {
    if (cropPaint) return;
    cropPaint = requestAnimationFrame(() => { cropPaint = 0; studioDraw(ctx, cv.width, cv.height, el, idx, Studio.items.length, Studio.placeOf(item), Studio.modeOf(item)); });
  };
  const modeBtns = [...host.querySelectorAll('#cropmode button')];
  const paintMode = () => {
    const m = Studio.modeOf(item);
    modeBtns.forEach(b => {
      const on = b.dataset.m === m;
      b.classList.toggle('primary', on);
      b.classList.toggle('tonal', !on);
    });
    hint.style.display = 'block';
    hint.textContent = (m === 'crop')
      ? 'اقرّب بإصبعين أو اسحب بإيدك تحدّد اللي يظهر. دوس مرتين ترجع للأصل.'
      : 'الصورة كاملة زي ما هي، والفراغ حوالينها بضباب منها. اختار «قص» لو عايز تملأ الإطار.';
  };
  modeBtns.forEach(b => b.addEventListener('click', () => { Studio.setMode(item, b.dataset.m); paintMode(); paint(); }));
  paintMode();
  paint();
  const place = () => (Studio.place[item.id] = Studio.place[item.id] || { z: 1, fx: 0, fy: 0 });
  const coverZ = (item.w && item.h)
    ? Math.max(EW / item.w, EH / item.h) / Math.min(EW / item.w, EH / item.h)
    : 1;
  const pts = new Map();
  let last = null, lastTap = 0, moved = false, multi = false, closed = false;
  /* a pinch is one continuous gesture with its own starting distance and zoom. It is opened
     when the second finger lands and closed when either finger lifts, and while it is open the
     pan is frozen: one finger pans, two fingers scale, and neither leaks into the other. */
  let pinch = null;
  const close = () => {
    if (closed) return;
    closed = true;
    try { window.__cropOpen = false; } catch(e){}
    window.removeEventListener('popstate', onPop);
    host.remove();
    /* the entry this preview put on the history stack is only there so the phone's own back
       gesture has something to close. Once the preview is gone it is marked clean instead of
       being popped: popping it was the one path that could walk out of the app and land on a
       blank page or the projects list. */
    try { if (history.state && history.state.crop) history.replaceState(prevState, ''); } catch(e){}
    const after = JSON.stringify(Studio.placeOf(item) || null);
    /* the slides are files already drawn: a new crop means drawing them again */
    if (after !== before || Studio.modeOf(item) !== beforeMode){ Studio.clearOut(); A.studioBuild(); }
    else A.studioRerender();
  };
  const onPop = () => close();
  window.addEventListener('popstate', onPop);
  /* the router keeps its own route in history.state: remember it, so marking our entry clean
     puts his route back exactly as it was instead of leaving a bare state the router cannot read */
  let prevState = null;
  try { prevState = history.state; } catch(e){}
  try { history.pushState({ crop: 1 }, ''); } catch(e){}
  stage.addEventListener('pointerdown', e => {
    if (Studio.modeOf(item) !== 'crop') return;      /* nothing to move while the whole picture shows */
    try { stage.setPointerCapture(e.pointerId); } catch(err){}
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1){
      moved = false; multi = false; pinch = null;
      last = { x: e.clientX, y: e.clientY };
    } else if (pts.size === 2){
      multi = true;
      const a = [...pts.values()];
      pinch = { dist: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1, z: place().z || 1 };
      last = null;
    }
  });
  stage.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    e.preventDefault();
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = place();
    if (pts.size >= 2){
      /* two fingers scale and nothing else */
      const a = [...pts.values()];
      const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1;
      if (!pinch) pinch = { dist: d, z: p.z || 1 };
      p.z = Math.max(1, Math.min(4, pinch.z * (d / pinch.dist)));
    } else if (last && !pinch){
      /* one finger pans and never touches the zoom: the old code pushed the zoom up to
         «cover» on the first pan, which is the jump he felt between tiny and huge */
      const dxp = e.clientX - last.x, dyp = e.clientY - last.y;
      if (Math.abs(dxp) + Math.abs(dyp) > 1){
        moved = true;
        p.fx = (p.fx || 0) + dxp / cw;
        p.fy = (p.fy || 0) + dyp / ch;
      }
      last = { x: e.clientX, y: e.clientY };
    }
    paint();
  });
  const up = e => {
    pts.delete(e.pointerId);
    /* lifting a finger ends the pinch and keeps the zoom he reached: nothing resets */
    if (pts.size < 2) pinch = null;
    if (pts.size === 1){
      const only = [...pts.values()][0];
      last = { x: only.x, y: only.y };     /* the finger still down pans from where it is */
    } else if (!pts.size){
      last = null;
    }
  };
  stage.addEventListener('pointerup', e => {
    up(e);
    if (multi) return;
    const now = Date.now();
    if (!moved && now - lastTap < 320){ Studio.resetPlace(item); paint(); }
    lastTap = moved ? 0 : now;
  });
  stage.addEventListener('pointercancel', up);
  host.querySelector('#cropback').addEventListener('click', () => {
    /* the chevron closes the preview in place and never touches the history stack: the studio
       is what is underneath it, so there is nothing to go back to. The phone's own back gesture
       still closes it through the popstate entry pushed above. */
    close();
  });
}

function studioToggleHelp(){
  const h = document.getElementById('reshelp');
  if (h) h.style.display = h.style.display === 'none' ? 'block' : 'none';
}
function studioBackToEdit(){
  const el = document.getElementById('itemsblock');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- new-version check ---------- */
(function versionCheck(){
  const mine = window.APP_BUILD || '';
  function showUpdateBar(v){
    if (document.getElementById('updbar')) return;
    const d = document.createElement('div');
    d.id = 'updbar';
    d.innerHTML = '<span>فيه نسخة جديدة من التطبيق</span>' +
      '<button onclick="location.replace(location.pathname + \'?v=' + encodeURIComponent(v) + '\')">حدّث</button>';
    document.body.appendChild(d);
    /* in-flow push: the bar never sits on the header */
    document.body.classList.add('has-updbar');
    document.documentElement.style.setProperty('--upd-h', Math.ceil(d.getBoundingClientRect().height) + 'px');
  }
  async function check(){
    for (const url of ['/version.txt', '/ping.html']){
      try {
        const r = await fetch(url + '?cb=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) continue;
        const t = (await r.text()) || '';
        const m = t.match(/build:(\S+)/);
        const theirs = m ? m[1] : '';
        if (mine && theirs && theirs !== mine){
          /* take the new build by itself when nothing is in flight: no sheet open, nothing
             focused, page visible, and only once per build so it can never loop */
          let safe = false;
          try{
            safe = !document.querySelector('.sheet,.modal,[data-sheet]')
              && !(document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName))
              && document.visibilityState === 'visible'
              && sessionStorage.getItem('updAuto') !== theirs;
          }catch(e){}
          if (safe){
            try{ sessionStorage.setItem('updAuto', theirs); }catch(e){}
            location.replace(location.pathname + '?v=' + encodeURIComponent(theirs));
            return;
          }
          showUpdateBar(theirs);
        }
        return;
      } catch(e){}
    }
  }
  setTimeout(check, 2500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
})();

/* ---------- in-app browser (WebView) notice ---------- */
(function webviewNotice(){
  try{
    const ua = navigator.userAgent || '';
    if (!/Android/i.test(ua)) return;
    const wv = /;\s*wv\)/i.test(ua) || /(Telegram|FBAN|FBAV|Instagram|Line\/)/i.test(ua);
    const samsung = /SamsungBrowser/i.test(ua);
    if (!wv && !samsung) return;
    if (sessionStorage.getItem('wvn') === 'off') return;
    const d = document.createElement('div');
    d.className = 'wvbanner';
    const msg = samsung && !wv
      ? 'انت فاتح التطبيق من Samsung Internet، وقايمة الصور فيه مش فيها «معرض الصور». افتحه من Chrome وكل حاجة هتشتغل.'
      : 'انت فاتح التطبيق جوه متصفح تاني، وقايمة الصور جواه مش فيها «معرض الصور». افتحه في Chrome عشان تختار صور من المعرض.';
    d.innerHTML = '<div class="wvt">' + msg + '</div>' +
      '<button type="button" class="wvb1">افتح في Chrome</button>';
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'wvb2'; x.setAttribute('aria-label','إغلاق'); x.textContent = '×';
    d.appendChild(x);
    document.body.appendChild(d);
    document.body.classList.add('wvn');
    const setH = () => document.documentElement.style.setProperty('--wvh', d.offsetHeight + 'px');
    setH();
    requestAnimationFrame(setH);
    setTimeout(setH, 300);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(setH).catch(()=>{});
    window.addEventListener('resize', setH);
    d.querySelector('.wvb1').addEventListener('click', () => {
      try { location.href = 'intent://artdar.pages.dev#Intent;scheme=https;package=com.android.chrome;end'; }
      catch(e){}
    });
    x.addEventListener('click', () => {
      d.remove(); document.body.classList.remove('wvn');
      sessionStorage.setItem('wvn','off');
    });
  }catch(e){}
})();

/* ---------- service worker (app shell + offline) ---------- */
(function serviceWorker(){
  try{
    if (!('serviceWorker' in navigator)) return;
    const secure = location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    if (!secure) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
        try { reg.update().catch(()=>{}); } catch(e){}
        /* a new worker taking over means a new build is on the server: take it now */
        navigator.serviceWorker.addEventListener('controllerchange', () => { buildCheck(true); });
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) return;
          try { reg.update().catch(()=>{}); } catch(e){}
          buildCheck(false);
        });
      }).catch(() => {});
    });
  }catch(e){}
})();

/* ---------- is this picture the original, or the old 1800px copy? ----------
   Uploads before the original-bytes fix stored a copy capped at 1800px on the long side, so a
   render saved from the app can be softer than the file on his phone. Only provenance proves
   anything: the bytes stored at upload and the flag written with them. Dimensions are a
   suspicion in both directions - a genuine 1200x900 original is small, and a derived copy can
   be 2048px - so they can raise a question and never answer one. Nothing here decides to
   replace a picture; only he can do that. */
function qualityOf(m){
  try{
    if (!m) return 'unknown';
    /* proven: this record was written by an upload that stored the original bytes */
    if (m.full === true && Number(m.origBytes) > 0) return 'original';
    /* measured: the stored file itself was read once and the answer kept with the record */
    const pr = m.probe;
    if (pr && pr.ok === true) return probeVerdict(pr);
    if (pr && pr.ok === false) return 'unknown';
    /* not measured yet: say nothing rather than accuse a picture he uploaded */
    return 'pending';
  }catch(e){ return 'unknown'; }
}
/* what the measured file says. The old cap wrote 1800 on the long side, so a file that lands
   exactly on it is the copy the app used to make; and a real photograph carries weight per
   pixel that a re-encode of it does not. */
function probeVerdict(pr){
  try{
    const px = pr && pr.px;
    if (!px || px.length !== 2) return 'unknown';
    const w = Number(px[0]) || 0, h = Number(px[1]) || 0, bytes = Number(pr.bytes) || 0;
    if (!w || !h) return 'unknown';
    const max = Math.max(w, h);
    if (max >= 1780 && max <= 1820) return 'suspected-copy';
    /* only a genuinely thin file: a flat-colour render exported as PNG is small in bytes for
       its size and is still the original, so the line sits low enough not to accuse it */
    if (bytes / (w * h) < 0.03) return 'suspected-copy';
    return 'measured-original';
  }catch(e){ return 'unknown'; }
}
/* why a file could not be read, in his words, so «مش عارفين» never stands alone */
function probeReason(err){
  const e = String(err || '');
  if (e === 'no_record') return 'مفيش سجل للملف على السيرفر';
  if (e === 'drive_404') return 'الملف مش موجود في الدرايف';
  if (e === 'owner_unavailable') return 'الدرايف مش موصول';
  if (e === 'offline' || e === 'bad_answer') return 'مقدرناش نوصله دلوقتي';
  if (/^drive_/.test(e)) return 'الدرايف رفض الطلب (' + e.slice(6) + ')';
  if (/^http_/.test(e)) return 'السيرفر رد ' + e.slice(5);
  return 'مقدرناش نقرا الملف';
}
/* what the screen may say about a record. Only the two original verdicts claim anything is
   fine, and a record still being measured says nothing at all. */
function qualityLabel(m){
  const q = qualityOf(m);
  if (q === 'original') return { q:q, known:true, quiet:false, text:'الأصل محفوظ', short:'الأصل محفوظ' };
  if (q === 'measured-original') return { q:q, known:true, quiet:false, text:'الأصلي — الملف اللي في المخزن هو اللي اترفع', short:'الأصلي' };
  if (q === 'suspected-copy') return { q:q, known:false, quiet:false, text:'يمكن تكون نسخة مصغّرة', short:'جودة غير مؤكدة' };
  if (q === 'pending') return { q:q, known:false, quiet:true, text:'', short:'' };
  const why = (m && m.probe && m.probe.error) ? probeReason(m.probe.error) : '';
  return { q:q, known:false, quiet:false, text:'مش عارفين' + (why ? ' — ' + why : ''), short:'مش عارفين' };
}
/* ---------- measuring the stored file, once ----------
   These pictures were uploaded before any of this existed, so the app has no proof either way.
   Rather than ask him to vouch for his own work, read the file: one cheap call per record (the
   Worker asks Drive for size and pixel size, and keeps the answer in KV), three at a time, and
   the answer is stored on the record so no screen asks twice. */
const QualityProbe = {
  inflight: new Set(),
  _t: 0,
  queue(pid){
    try{
      const p = findProject(pid); if (!p) return;
      const ids = (p.media || []).filter(m => isImage(m) && !m.supersededBy && !m.qualityAck
        && !(m.full === true && Number(m.origBytes) > 0) && !m.probe).map(m => m.id);
      if (!ids.length) return;
      this.run(pid, ids);
    }catch(e){}
  },
  async run(pid, ids){
    let i = 0;
    const lane = async () => {
      while (i < ids.length){
        const id = ids[i++];
        if (this.inflight.has(id)) continue;
        this.inflight.add(id);
        try { await this.one(pid, id); } catch(e){}
        this.inflight.delete(id);
      }
    };
    await Promise.all([lane(), lane(), lane()]);
  },
  async one(pid, id){
    const p = findProject(pid); if (!p) return;
    const m = (p.media || []).find(x => x.id === id); if (!m || m.probe) return;
    let probe;
    try{
      const r = await fetch('/api/media/' + encodeURIComponent(m.driveId || m.id) + '?probe=1', { credentials: 'same-origin' });
      const j = await r.json().catch(() => null);
      probe = (j && typeof j === 'object' && typeof j.ok === 'boolean') ? j : { ok:false, error:'http_' + r.status };
    }catch(e){ probe = { ok:false, error:'offline' }; }
    probe.at = Date.now();
    m.probe = probe;
    try { save(); } catch(e){}
    try { if (typeof ApiWrite !== 'undefined' && ApiWrite.push) ApiWrite.push(); } catch(e){}
    clearTimeout(this._t);
    this._t = setTimeout(() => { try { render(); } catch(e){} }, 220);
  }
};
window.QualityProbe = QualityProbe;
window.probeVerdict = probeVerdict;
window.probeReason = probeReason;
/* a record may only be replaced by his explicit choice, and the old file is kept until the new
   one is stored and confirmed - a wrong pick must cost him nothing */
function repairGuard(record, picked, confirmed){
  if (!record || !record.id) return { replace:false, reason:'no-record' };
  if (!confirmed) return { replace:false, reason:'needs-his-choice' };
  if (!picked || !picked.size) return { replace:false, reason:'no-file' };
  return { replace:true, keepPrevious:true, sameRecordId:record.id };
}
window.qualityOf = qualityOf;
window.qualityLabel = qualityLabel;
window.repairGuard = repairGuard;

/* ---------- an unstyled page heals itself ----------
   A stylesheet that comes back as HTML (a 200 from the site's fallback for a path that did
   not exist yet, cached by the worker) is silently refused by the browser, and the page
   renders with no styles at all. Nobody should have to clear site data to get out of that:
   check the served type, and if it is wrong throw away the caches and the worker and reload
   once. The flag stops it from ever looping. */
(function styleHeal(){ if (window.__NO_HEAL) return;
  try{
    const link=[...document.querySelectorAll('link[rel=stylesheet]')].find(l=>/\/a\//.test(l.href));
    if(!link) return;
    const applied=()=>{ try{ return [...document.styleSheets].some(s=>s.href===link.href); }catch(e){ return true; } };
    let done=false;
    /* first try the cheap repair: a stylesheet URL the caches have never seen. Nothing is
       cleared, nothing is uninstalled, and the page does not reload. */
    const bust=()=>{
      try{
        const u=new URL(link.getAttribute('href'), location.href);
        u.searchParams.set('r', Date.now());
        const l2=document.createElement('link');
        l2.rel='stylesheet'; l2.href=u.href;
        l2.onload=()=>{ try{ link.remove(); }catch(e){} };
        document.head.appendChild(l2);
        return l2;
      }catch(e){ return null; }
    };
    const heal=async()=>{
      if(done) return; done=true;
      const l2=bust();
      await new Promise(r=>setTimeout(r,2500));
      if(l2 && [...document.styleSheets].some(s=>s.href===l2.href)) return;
      try{ if(sessionStorage.getItem('artdar.healed')==='1') return; sessionStorage.setItem('artdar.healed','1'); }catch(e){}
      try{ if(window.caches){ const ks=await caches.keys(); await Promise.all(ks.map(k=>caches.delete(k).catch(()=>{}))); } }catch(e){}
      try{ if(navigator.serviceWorker){ const rs=await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map(r=>r.unregister().catch(()=>{}))); } }catch(e){}
      location.reload();
    };
    window.__cssFail=heal;
    fetch(link.href,{cache:'no-store'}).then(r=>{
      const ct=r.headers.get('content-type')||'';
      if(r.status!==200||!/text\/css/.test(ct)) heal();
    }).catch(()=>{});
    setTimeout(()=>{ if(!applied()) heal(); },3000);
  }catch(e){}
})();

/* ---------- a stale build is never left running ----------
   An installed app can sit on an old bundle for days: the worker swaps, the page keeps the
   old script, and a fix that is deployed never reaches the phone. The running build is read
   from the bundle's own path and compared with /version.txt on load, when the app comes back
   to the front, and when a new worker takes over. A difference reloads the page once; the
   guard is the build we are moving to, so a server that keeps disagreeing cannot loop. */
function runningBuild(){
  try {
    const el = document.querySelector('script[src*="a/"]');
    if (!el) return '';
    const abs = String(el.src || ''), raw = String(el.getAttribute('src') || '');
    const m = abs.match(/\/a\/(\d+)\//) || raw.match(/^(?:\.\/)?a\/(\d+)\//);
    return m ? m[1] : '';
  } catch(e){ return ''; }
}
let _buildChecking = false;
async function buildCheck(force){
  const running = runningBuild();
  if (!running || _buildChecking) return;
  _buildChecking = true;
  try {
    const r = await fetch('/version.txt', { cache: 'no-store' });
    const t = (await r.text()) || '';
    const m = t.match(/build:(\d+)/);
    const live = m ? m[1] : '';
    if (live && live !== running){
      let moved = '';
      try { moved = sessionStorage.getItem('artdar.moved') || ''; } catch(e){}
      if (moved !== live){
        try { sessionStorage.setItem('artdar.moved', live); } catch(e){}
        location.reload();
        return;
      }
    } else if (force){ /* a new worker but the same build: nothing to do */ }
  } catch(e){}
  _buildChecking = false;
}
setTimeout(() => { try { buildCheck(false); } catch(e){} }, 2200);

/* bytes no record points at any more are swept once per session: a delete on another
   device, or a record lost to a failed save, otherwise leaves the space taken forever */
setTimeout(() => { try { if (typeof sweepOrphanBytes === 'function') sweepOrphanBytes(); } catch(e){} }, 6000);
/* the row that says "needs upload" asks the phone, not a flag a previous build set */
setTimeout(() => { try { if (typeof markStoredBytes === 'function') markStoredBytes(); } catch(e){} }, 1800);
setTimeout(() => { try { if (typeof fillDriveSizes === 'function') fillDriveSizes(); } catch(e){} }, 5200);
/* the build the device is actually running, read from the server, so one screenshot of
   الإعدادات tells us which copy his icon has */
let _buildStamp = '';
try {
  fetch('/version.txt', { cache: 'no-store' }).then(r => r.text()).then(t => {
    const m = /build:(\d+)/.exec(t || '');
    _buildStamp = m ? m[1] : String(t || '').trim().slice(0, 24);
    try { if (routeOf() === '/settings') render(); } catch(e){}
  }).catch(() => {});
} catch(e){}
setTimeout(() => { try { if (typeof refreshStorage === 'function') refreshStorage(); } catch(e){} }, 2600);

/* ---------- install prompt ---------- */
(function installPrompt(){
  try{
    let deferred = null;
    const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const hidden = k => { try { return localStorage.getItem(k) === '1'; } catch(e){ return false; } };
    let pillEl = null;
    /* the hint lives inside the page, at the end of the content, so it never sits on top
       of a card or a button; a re-render rebuilds the page, so it is put back after it */
    function mountPill(el){
      const host = document.querySelector('#view .pad') || document.getElementById('view');
      if (!host) return false;
      try { host.appendChild(el); return true; } catch(e){ return false; }
    }
    function removePill(){ const p = document.getElementById('instpill'); if (p) p.remove(); pillEl = null; try { document.body.classList.remove('has-pill'); } catch(e){} }
    window.__removePill = removePill;
    window.__pillMount = function(){ try { if (pillEl && !document.body.contains(pillEl)) mountPill(pillEl); } catch(e){} };
    /* the real prompt, when Chrome offers one */
    function onbOpen(){
      const ov = document.getElementById('overlay');
      return !!(ov && ov.innerHTML.trim());
    }
    function showPill(){
      if ((typeof Session !== 'undefined' && !Session.canSee()) || standalone() || hidden('instHidden') || document.getElementById('instpill')) return;
      /* the tour owns the screen: its own buttons are the way in, so the pill waits
         until the tour is gone instead of floating over its text */
      if (onbOpen()) return;
      const d = document.createElement('div');
      d.id = 'instpill';
      d.innerHTML = '<button type="button" class="instgo">ثبّت التطبيق</button><button type="button" class="instx" aria-label="إغلاق">×</button>';
      pillEl = d;
      if (!mountPill(d)){ pillEl = null; return; }
      try { document.body.classList.add('has-pill'); } catch(e){}
      d.querySelector('.instgo').addEventListener('click', async () => {
        if (!deferred) return;
        try { deferred.prompt(); await deferred.userChoice; } catch(e){}
        deferred = null; removePill();
      });
      const ov = document.getElementById('overlay');
      if (ov && !ov.__pillWatch){
        ov.__pillWatch = true;
        const mo = new MutationObserver(() => { try { if (!onbOpen()) showPill(); } catch(e){} });
        mo.observe(ov, { childList:true, subtree:true });
      }
      d.querySelector('.instx').addEventListener('click', () => {
        try { localStorage.setItem('instHidden', '1'); } catch(e){}
        removePill();
      });
    }
    /* Chrome offers the prompt once per install; after that it stays silent, so
       give the manual route instead of nothing. Never shown inside the installed app. */
    function showManual(){
      if ((typeof Session !== 'undefined' && !Session.canSee()) || standalone() || deferred || hidden('instHintHidden') || document.getElementById('instpill')) return;
      const lbEl = document.getElementById('lightbox');
      if (lbEl && lbEl.classList.contains('on')) return;      /* never over an open photo */
      const d = document.createElement('div');
      d.id = 'instpill';
      d.className = 'instmanual';
      d.innerHTML = '<div class="imtxt">مش لاقي زرار التثبيت؟ من قائمة كروم (⋮) ← «إضافة إلى الشاشة الرئيسية».</div><button type="button" class="instx" aria-label="إغلاق">×</button>';
      pillEl = d;
      if (!mountPill(d)){ pillEl = null; return; }
      try { document.body.classList.add('has-pill'); } catch(e){}
      const kill = () => { try { localStorage.setItem('instHintHidden', '1'); } catch(e){} removePill(); };
      d.querySelector('.instx').addEventListener('click', kill);
      /* any tap anywhere gets rid of it for good, not just the small × */
      setTimeout(() => document.addEventListener('pointerdown', kill, { once:true, passive:true }), 50);
    }
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; removePill(); showPill(); });
    window.addEventListener('appinstalled', () => { removePill(); try { localStorage.setItem('instHidden','1'); localStorage.setItem('instHintHidden','1'); } catch(e){} });
    if (standalone()){ removePill(); return; }
    setTimeout(showManual, 3500);
  }catch(e){}
})();


/* ---------- repairing a picture he says is a copy ----------
   He is the only one who can decide this: the app asks, he picks the file from his phone, and
   the old record is never deleted. The new file is stored as its own record with provenance
   (bytes, dimensions), the old one is marked superseded so it can be brought back in one tap. */
A.repairPick = function(pid, mid){
  try{
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.style.cssText = 'position:fixed;left:-9999px;top:0';
    inp.onchange = () => {
      const f = inp.files && inp.files[0];
      try { inp.remove(); } catch(e){}
      if (!f) return;
      A.repairMedia(pid, mid, f).catch(() => toast('مقدرناش نحفظ الملف ده'));
    };
    document.body.appendChild(inp);
    inp.click();
  }catch(e){}
};

A.repairMedia = async function(pid, mid, file){
  const p = findProject(pid); if (!p) return { replace:false, reason:'no-record' };
  const rec = (p.media || []).find(m => m.id === mid);
  const g = repairGuard(rec, file, true);
  if (!g.replace){ toast('مش هنغيّر حاجة من غير ما تختار الأصل بنفسك'); return g; }
  const before = (findProject(pid).media || []).map(m => m.id);
  /* saveMedia reads the kind from the upload sheet's marker; a repair starts from the record,
     so the marker is set to that record's own kind before the file is stored */
  try {
    let mk = document.getElementById('mk');
    if (!mk){ mk = document.createElement('input'); mk.type = 'hidden'; mk.id = 'mk'; document.body.appendChild(mk); }
    mk.value = rec.kind || 'photo';
  } catch(e){}
  A._files = { cam:[], camvid:[], lib:[file], file:[] };
  await A.saveMedia(pid);
  const after = (findProject(pid).media || []);
  const fresh = after.find(m => before.indexOf(m.id) < 0);
  const keep = (findProject(pid).media || []).find(m => m.id === mid);
  if (fresh && keep){
    keep.supersededBy = fresh.id;          /* reversible: the old record stays exactly where it was */
    keep.supersededAt = Date.now();
    try { if (keep.driveId && Drive.connected()) { /* leave the old file alone */ } } catch(e){}
    save(); render();
    toast('اتحفظ الأصل، والنسخة القديمة لسه موجودة لو حبيت ترجعها');
    return { replace:true, newId:fresh.id, keptId:keep.id };
  }
  return { replace:false, reason:'upload-failed' };
};

A.undoRepair = function(pid, mid){
  const p = findProject(pid); if (!p) return false;
  const rec = (p.media || []).find(m => m.id === mid);
  if (!rec || !rec.supersededBy) return false;
  delete rec.supersededBy; delete rec.supersededAt;
  save(); render();
  toast('رجّعنا النسخة القديمة');
  return true;
};

/* He says the original is not on his phone. Then the compressed copy stays - nothing is
   deleted to make the list look tidy - and the app records that he was told and answered. */
A.keepAsIs = function(pid, mid){
  const p = findProject(pid); if (!p) return false;
  const rec = (p.media || []).find(m => m.id === mid);
  if (!rec) return false;
  openSheet('الأصل مش على الموبايل', `
    <p class="sub" style="line-height:1.8">النسخة اللي معانا هتفضل زي ما هي، ومش هنمسح حاجة.
    لو لقيت الأصل بعدين، افتح الصورة واضغط «عندي الأصل — ارفعه».</p>
    <button class="btn primary" onclick="A.keepAsIsConfirm('${pid}','${mid}')">تمام، سيبها زي ما هي</button>`);
  return true;
};
A.keepAsIsConfirm = function(pid, mid){
  const p = findProject(pid); if (!p) return false;
  const rec = (p.media || []).find(m => m.id === mid);
  if (!rec) return false;
  rec.qualityAck = Date.now();
  save(); render(); A.closeLightbox(); closeSheet();
  toast('تمام، سيبناها زي ما هي وممسحناش حاجة');
  return true;
};

/* his answer is not a life sentence: one tap puts the question back */
A.askAgain = function(pid, mid){
  const p = findProject(pid); if (!p) return false;
  const rec = (p.media || []).find(m => m.id === mid);
  if (!rec || !rec.qualityAck) return false;
  delete rec.qualityAck;
  save(); render(); A.closeLightbox();
  toast('رجّعنا السؤال، ولسه ممسحناش حاجة');
  return true;
};

/* ---------- the post itself, drawn once for the planner ----------
   The planner shows the slide he made: the same studioDraw that writes the export, at a
   small size, with the carousel's own frame and band, cached on the device per recipe so a
   changed workshop draws a new one and the old picture is swept. */
const _postPrevKey = new Map();
async function previewElOf(rec){
  try {
    if (!rec) return null;
    if (rec.src) return await imageEl(imgSrc(rec.src));
    /* the storage pass moves a picture's bytes off the record and into the device store, and
       clears `src`: a planner that only looked at the record drew nothing on the phone that
       owns the picture. Read the store first, then the server copy. */
    for (const key of [rec.thumbId ? 'thumb:' + rec.thumbId : '', rec.id, rec.thumbId ? 'thumbbig:' + rec.thumbId : '']){
      if (!key) continue;
      try { const b = await Orig.get(key); if (b) return await imageEl(URL.createObjectURL(b)); } catch(e){}
    }
    try { const f = await FileCache.get(rec.id); if (f) return await imageEl(URL.createObjectURL(f)); } catch(e){}
    if (rec.poster) return await imageEl(imgSrc(rec.poster));
    if (rec.driveId) return await imageEl(URL.createObjectURL(await driveBlob(rec.driveId)));
  } catch(e){}
  return null;
}
async function postPreviewUrl(p){
  const c = (DB.carousels || []).find(x => x.id === ((p && p.carouselId) || ''));
  if (!c) return '';
  const hash = Studio.recipeHash(c);
  const key = 'postprev:' + p.id + ':' + hash;
  const hit = _postPrevKey.get(p.id);
  if (hit && hit.key === key) return hit.url;
  try {
    const b = await Orig.get(key);
    if (b){ const u = URL.createObjectURL(b); _postPrevKey.set(p.id, { key, url:u }); return u; }
  } catch(e){}
  const first = (c.items || []).find(x => x.kind !== 'video');
  if (!first) return '';
  const el = await previewElOf(first);
  if (!el) return '';
  /* the band is drawn from the emblem and the wordmark: without them the draw throws and the
     row stays a dark box, which is what a planner opened fresh looked like */
  try { await loadMarks(); } catch(e){}
  const story = postIsStory(p);
  const W = 270, H = story ? 480 : 338;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const keep = { format: Studio.format, band: Studio.band, frame: Studio.frame, exporting: Studio.exporting };
  try {
    Studio.format = story ? 'story' : 'carousel';
    Studio.band = !!c.band;
    Studio.frame = c.frame || 'bar';
    Studio.exporting = true;          /* the same rule as the file: no counter on a preview */
    const place = first.place ? { z: first.place.z || 1, fx: first.place.fx || 0, fy: first.place.fy || 0 } : null;
    studioDraw(ctx, W, H, el, 0, 1, place, first.mode === 'crop' ? 'crop' : 'fit');
  } catch(e){ return ''; }
  finally {
    Studio.format = keep.format; Studio.band = keep.band; Studio.frame = keep.frame; Studio.exporting = keep.exporting;
  }
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82));
  if (!blob) return '';
  try { await Orig.put(key, blob); } catch(e){}
  const url = URL.createObjectURL(blob);
  _postPrevKey.set(p.id, { key, url });
  return url;
}

/* ---------- the post, in full, on its own screen ----------
   His words: the post must be viewable in full, not as one still. A carousel swipes through
   every picture it was built from, a story sits at 9:16, and a clip plays from the original
   file - the same bytes that were uploaded, never a re-encode. The format and the counter are
   pinned on top of the frame, so they stay visible while he swipes. */
const _pvURL = new Map();
const _pvVid = new Map();
function pvItems(c){ return (c && c.items) ? c.items.slice() : []; }

async function pvSlideURL(p, c, i){
  const it = pvItems(c)[i];
  if (!it || it.kind === 'video') return '';
  const key = 'pv:' + p.id + ':' + i + ':' + Studio.recipeHash(c);
  if (_pvURL.has(key)) return _pvURL.get(key);
  const el = await previewElOf(it);
  if (!el) return '';
  try { await loadMarks(); } catch(e){}
  const story = postIsStory(p);
  const W = 720, H = story ? 1280 : 900;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const keep = { format: Studio.format, band: Studio.band, frame: Studio.frame, exporting: Studio.exporting };
  let url = '';
  try {
    Studio.format = story ? 'story' : 'carousel';
    Studio.band = !!c.band;
    Studio.frame = c.frame || 'bar';
    Studio.exporting = true;      /* the counter belongs to the screen, not to the picture */
    const place = it.place ? { z: it.place.z || 1, fx: it.place.fx || 0, fy: it.place.fy || 0 } : null;
    studioDraw(ctx, W, H, el, i, pvItems(c).length, place, it.mode === 'crop' ? 'crop' : 'fit');
    url = cv.toDataURL('image/jpeg', 0.86);
  } catch(e){ url = ''; }
  finally {
    Studio.format = keep.format; Studio.band = keep.band; Studio.frame = keep.frame; Studio.exporting = keep.exporting;
  }
  if (url) _pvURL.set(key, url);
  return url;
}

/* a clip's play target: the device copy when the bytes never reached Drive, otherwise the
   original file from the owner's Drive through the Worker. Never a re-encode. */
async function pvVideoSrc(it){
  if (_pvVid.has(it.id)) return _pvVid.get(it.id);
  /* a workshop record keeps its media at the top level: driveId, poster, localOnly, dur.
     The device copy comes first, then the original file from Drive through the Worker. */
  const driveId = it.driveId || (it.m && it.m.driveId) || '';
  const localOnly = !!it.localOnly || !driveId;
  let src = '';
  try {
    if (localOnly){ const b = await Orig.get(it.id); if (b) src = URL.createObjectURL(b); }
    if (!src && driveId) src = URL.createObjectURL(await driveBlob(driveId));
  } catch(e){ src = ''; }
  if (src) _pvVid.set(it.id, src);
  return src;
}

function postViewerHTML(p){
  const c = postCarousel(p);
  if (!c) return '';
  const items = pvItems(c);
  if (!items.length) return '';
  const story = postIsStory(p);
  const proj = p.projectId ? findProject(p.projectId) : null;
  const slides = items.map((it, i) => {
    const vid = it.kind === 'video';
    return `<div class="pvslide" data-i="${i}" data-kind="${vid ? 'video' : 'image'}">${vid
      ? `<video data-vid="${esc(it.id)}" controls playsinline preload="metadata"${it.poster ? ` poster="${esc(imgSrc(it.poster))}"` : ''}></video><span class="pvnote">بيتحمّل…</span>`
      : `<span class="pvhold">${icon('image', 18)}</span>`}</div>`;
  }).join('');
  return `<div class="section">
    <div class="pview" id="pview" data-post="${esc(p.id)}" data-fmt="${story ? 'story' : 'carousel'}">
      <div class="pvtrack" id="pvtrack">${slides}</div>
      <div class="pvchrome">
        <span class="pvfmt">${esc(fmtOf(p.format).label)}${items.length > 1 ? ' · ' + items.length + ' صور' : ''}</span>
        <span class="pvcnt" id="pvcnt">1 / ${items.length}</span>
      </div>
    </div>
    <p class="sub pvmeta">${esc(fmtOf(p.format).label)} · ${esc(arDate(p.date))}${p.time ? ' · ' + esc(p.time) : ''}${proj ? ' · ' + esc(proj.name) : ''}</p>
  </div>`;
}

async function hydratePostViewer(){
  const box = document.querySelector('#pview');
  if (!box) return;
  const p = findPost(box.getAttribute('data-post'));
  if (!p) return;
  const c = postCarousel(p);
  if (!c) return;
  const items = pvItems(c);
  const track = box.querySelector('#pvtrack');
  const cnt = box.querySelector('#pvcnt');
  if (!track) return;
  const slides = [...box.querySelectorAll('.pvslide')];
  const drawn = new Set();
  let cur = 0;

  const draw = async i => {
    if (i < 0 || i >= slides.length) return;
    const s = slides[i], it = items[i];
    if (!it) return;
    if (it.kind === 'video'){
      if (s.getAttribute('data-ready')) return;
      const v = s.querySelector('video'), note = s.querySelector('.pvnote');
      if (!v) return;
      const src = await pvVideoSrc(it);
      if (src){ v.src = src; s.setAttribute('data-ready', '1'); if (note) note.remove(); }
      else if (note) note.textContent = 'الفيديو مش على الجهاز ده';
      return;
    }
    if (drawn.has(i)) return;
    drawn.add(i);
    const url = await pvSlideURL(p, c, i);
    const hold = s.querySelector('.pvhold');
    if (url){
      const img = document.createElement('img');
      img.src = url; img.alt = '';
      if (hold) hold.replaceWith(img); else s.appendChild(img);
    } else if (hold) hold.innerHTML = '<b style="font-size:10px;color:#cfcfc4">مش على الجهاز</b>';
  };

  const mark = () => {
    const w = track.clientWidth || 1;
    /* RTL: the track starts at its right edge and scrollLeft runs negative, so the slide
       index is the absolute distance from that edge */
    cur = Math.min(slides.length - 1, Math.max(0, Math.round(Math.abs(track.scrollLeft) / w)));
    if (cnt) cnt.textContent = (cur + 1) + ' / ' + slides.length;
    draw(cur); draw(cur + 1); draw(cur - 1);
  };
  track.addEventListener('scroll', () => { clearTimeout(track._t); track._t = setTimeout(mark, 70); }, { passive: true });
  mark();
  await draw(0);
  for (let i = 1; i < Math.min(slides.length, 3); i++) draw(i);
}
