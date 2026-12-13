/* ArtDar Robot — actions, sheets, router */

/* ---------- original bytes on the device ----------
   The compressed copy is what the app shows; the untouched file is kept here until Drive
   has it, so the carousel can always draw from the real pixels, even offline. */
/* a Blob whose bytes are really in memory, not a pointer to a file the browser may drop.
   Very large videos stay as they are: copying them could run the phone out of memory. */
const OWN_BYTES_MAX = 80 * 1024 * 1024;
async function ownBytes(blob){
  if (!blob || !(blob instanceof Blob)) return blob;
  if ((blob.size || 0) > OWN_BYTES_MAX) return blob;
  const buf = await blob.arrayBuffer();
  if ((blob.size || 0) && buf.byteLength !== blob.size) throw new Error('short_read');
  return new Blob([buf], { type: blob.type || '' });
}
const Orig = {
  db: null,
  open(){
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      let r;
      try { r = indexedDB.open('artdar-originals', 1); } catch(e){ rej(e); return; }
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('orig')) r.result.createObjectStore('orig'); };
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async put(id, blob){
    if (!id || !blob) return false;
    /* iPhone Safari keeps a picked File in IndexedDB as a pointer to its temporary copy, and
       deletes that copy a while later: the upload then sent a broken body («not_multipart»)
       and the pictures never left the phone. The bytes themselves are stored instead. */
    try { blob = await ownBytes(blob); } catch(e){ return false; }
    try {
      const db = await this.open();
      return await new Promise((res, rej) => {
        const t = db.transaction('orig', 'readwrite');
        t.objectStore('orig').put(blob, id);
        t.oncomplete = () => res(true); t.onerror = () => rej(t.error);
      });
    } catch(e){ return false; }
  },
  async get(id){
    if (!id) return null;
    try {
      const db = await this.open();
      return await new Promise((res, rej) => {
        const t = db.transaction('orig', 'readonly');
        const q = t.objectStore('orig').get(id);
        q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error);
      });
    } catch(e){ return null; }
  },
  async del(id){
    try {
      const db = await this.open();
      return await new Promise((res) => {
        const t = db.transaction('orig', 'readwrite');
        t.objectStore('orig').delete(id);
        t.oncomplete = () => res(true); t.onerror = () => res(false);
      });
    } catch(e){ return false; }
  },
  async keys(){
    try {
      const db = await this.open();
      return await new Promise((res) => {
        const t = db.transaction('orig', 'readonly');
        const q = t.objectStore('orig').getAllKeys();
        q.onsuccess = () => res(q.result || []); q.onerror = () => res([]);
      });
    } catch(e){ return []; }
  },
  async clearAll(){
    try {
      const db = await this.open();
      return await new Promise((res) => {
        const t = db.transaction('orig', 'readwrite');
        t.objectStore('orig').clear();
        t.oncomplete = () => res(true); t.onerror = () => res(false);
      });
    } catch(e){ return false; }
  }
};

/* ---------- the quiet archive ----------
   A local reset deletes everything on this device. Before it does, the whole dataset and
   every stored original are copied here, in a store no screen reads from, and the copy
   removes itself seven days later. It exists so a reset can be undone if he asks, not to
   be browsed. */
const Archive = {
  db: null,
  open(){
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      let r;
      try { r = indexedDB.open('artdar-archive', 1); } catch(e){ rej(e); return; }
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('snap')) r.result.createObjectStore('snap', { keyPath:'id' }); };
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async put(rec){
    try {
      const db = await this.open();
      return await new Promise((res, rej) => {
        const t = db.transaction('snap', 'readwrite');
        t.objectStore('snap').put(rec);
        t.oncomplete = () => res(true); t.onerror = () => rej(t.error);
      });
    } catch(e){ return false; }
  },
  async all(){
    try {
      const db = await this.open();
      return await new Promise((res) => {
        const t = db.transaction('snap', 'readonly');
        const q = t.objectStore('snap').getAll();
        q.onsuccess = () => res(q.result || []); q.onerror = () => res([]);
      });
    } catch(e){ return []; }
  },
  async del(id){
    try {
      const db = await this.open();
      return await new Promise((res) => {
        const t = db.transaction('snap', 'readwrite');
        t.objectStore('snap').delete(id);
        t.oncomplete = () => res(true); t.onerror = () => res(false);
      });
    } catch(e){ return false; }
  },
  async purgeExpired(){
    try {
      const list = await this.all();
      for (const r of list) if (!r || (r.expiresAt || 0) < Date.now()) await this.del(r.id);
    } catch(e){}
  }
};

/* ---------- media helpers ---------- */
function compressImage(file, max = 1400, quality = 0.84){
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      let { width: w, height: h } = img;
      if (Math.max(w, h) > max) { const k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('img')); };
    img.src = url;
  });
}
/* One read of a clip gives everything a card needs: a still, the length, and its real size.
   The old one waited for `seeked` only, with a 3.5 s ceiling, and a phone clip that never
   seeks came back empty: that is how a saved video ended up with no picture anywhere. */
function videoMeta(file){
  return new Promise(resolve => {
    const out = { poster:'', dur:0, w:0, h:0 };
    let url = '';
    try { url = URL.createObjectURL(file); } catch(e){ resolve(out); return; }
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    let done = false;
    const grab = () => {
      if (out.poster) return true;
      try {
        const w = v.videoWidth || out.w, h = v.videoHeight || out.h;
        if (!w || !h) return false;
        const c = document.createElement('canvas');
        const k = Math.min(1, 900 / Math.max(w, h));
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        const data = c.toDataURL('image/jpeg', 0.8);
        if (data && data.length > 600){ out.poster = data; return true; }
      } catch(e){}
      return false;
    };
    const finish = () => { if (done) return; done = true; try { URL.revokeObjectURL(url); } catch(e){} resolve(out); };
    const meta = () => {
      if (!out.w) out.w = v.videoWidth || 0;
      if (!out.h) out.h = v.videoHeight || 0;
      if (!out.dur){ const d = Number(v.duration || 0); if (isFinite(d) && d > 0) out.dur = d; }
    };
    v.onloadedmetadata = () => { meta(); try { v.currentTime = Math.min(0.4, (out.dur || 1) / 3); } catch(e){} };
    v.onloadeddata = () => { meta(); grab(); if (out.poster && out.dur) finish(); };
    v.onseeked = () => { meta(); grab(); if (out.poster) finish(); };
    /* whatever arrived by now is what the card shows: a still, the length, or the name alone */
    setTimeout(() => { meta(); grab(); finish(); }, 6000);
    v.src = url;
  });
}
function videoPoster(file){ return videoMeta(file).then(m => m.poster || ''); }
/* 0:07 for a card, 1:04 when it runs past a minute */
function fmtDur(sec){
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (!s) return '';
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function readDataUrl(file){
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
}
function guessMime(name){
  const n = (name || '').toLowerCase();
  if (n.endsWith('.pdf')) return 'application/pdf';
  if (/\.(jpe?g|png|webp|heic)$/.test(n)) return 'image/jpeg';
  if (/\.(mp4|mov|m4v)$/.test(n)) return 'video/mp4';
  return 'application/octet-stream';
}

/* the day-of block on a planner entry that came out of the workshop */
function dlBlob(blob, name){
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => { try { URL.revokeObjectURL(u); } catch(e){} }, 4000);
}
function plannerPrepHTML(p){
  const c = (DB.carousels || []).find(x => x.id === p.carouselId);
  if (!c) return '<div class="card cardpad" style="margin-bottom:12px"><p class="sub" style="margin:0">الورشة اللي البوست ده اتبنى منها مش موجودة على الجهاز ده.</p></div>';
  const items = c.items || [];
  const vids = items.filter(x => x.kind === 'video');
  const now = Studio.recipeHash(c);
  const changed = !!p.recipeHash && p.recipeHash !== now;
  const what = vids.length && vids.length === items.length ? 'فيديو' : (items.length + ' صورة');
  return '<div class="card cardpad" style="margin-bottom:12px">'
    + '<div class="sechead"><h2 class="h2">التحضير</h2><span class="muted">' + what + '</span></div>'
    + (changed
        ? '<p class="sub" style="margin:0 0 8px">«الورشة اتغيرت بعد ما ضفت البوست» — اللي هتنزله هيتجهز بالشكل الجديد.</p>'
          + '<button class="btn tonal block" onclick="A.postRefresh(\'' + p.id + '\')">حدّث البوست للشكل الحالي</button>'
        : '<p class="sub" style="margin:0 0 8px">الصور بتتجهز من الورشة وقت التنزيل، مش نسخة قديمة.</p>')
    + '<button class="btn primary block" style="margin-top:8px" onclick="A.postDownload(\'' + p.id + '\')">' + icon('download',16) + ' نزّل ' + (vids.length && vids.length === items.length ? 'الفيديو' : 'الصور') + '</button>'
    + '</div>';
}
function copyText(t){
  try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t); return true; } } catch(e){}
  try {
    const ta = document.createElement('textarea');
    ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch(e){ return false; }
}

/* ---------- caption ---------- */
function suggestCaption(proj, format){
  const f = fmtOf(format);
  const hasRenders = proj && proj.media.some(m => m.kind === 'render');
  const hasPlans   = proj && proj.media.some(m => m.kind === 'plan');
  const hasSite    = proj && proj.media.some(m => m.kind === 'site' || m.kind === 'video');
  const ar = [], en = ['ArtDar Interiors'];
  if (proj) ar.push(proj.name);
  if (hasPlans && hasRenders) { ar.push('البلان الأول… وبعدين البيت اللي بيطلع منه.'); en.push('The plan first, then the home it becomes.'); }
  else if (hasRenders) { ar.push('تفاصيل صغيرة بتفرق في إحساس المكان.'); en.push('Small details that change how a space feels.'); }
  if (hasSite) { ar.push('والحقيقة على الأرض أحلى.'); en.push('And it looks even better on site.'); }
  if (proj && proj.status === 'exec') { ar.push('التنفيذ جارٍ خطوة بخطوة.'); en.push('Execution in progress, step by step.'); }
  if (proj && proj.status === 'done') { ar.push('تم التسليم.'); en.push('Delivered.'); }
  ar.push(f.id === 'reel' ? 'شوف الريل كامل في البروفايل.' : 'لو عايز تعرف تفاصيل أكتر، ابعتلي رسالة.');
  en.push(f.id === 'reel' ? 'Watch the full reel on the profile.' : 'Message me for details.');
  const tags = '#تصميم_داخلي #ديكور #ArtDar #تشطيبات #انترير_ديزاين';
  return { ar: ar.join('\n') + '\n\n' + tags, en: en.join('\n') + '\n\n#interiordesign #interior #ArtDar #fitout #design', tags };
}

/* ---------- state ---------- */
let pFilter = 'all', pQuery = '', mFilter = 'all', draft = null;
let calY = new Date().getFullYear(), calM = new Date().getMonth();
let pendingConfirm = null, lastBackAt = 0, lbOpen = false, sheetOpen = false;

/* ---------- chrome bits ---------- */
function toast(msg){
  $$('.toast').forEach(t => t.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(msg)}</span>`;
  document.body.appendChild(el);
  /* reserve the strip the toast occupies, the way the update bar reserves the top,
     so it can never sit on a card badge or a meta row */
  const th = Math.ceil(el.getBoundingClientRect().height) || 46;
  document.documentElement.style.setProperty('--toast-h', th + 'px');
  document.body.classList.add('has-toast');
  setTimeout(() => {
    el.remove();
    if (!document.querySelector('.toast')) document.body.classList.remove('has-toast');
  }, 1800);
}
function openSheet(html){
  const bd = $('#backdrop'), sh = $('#sheet');
  sh.innerHTML = `<div class="sheetin"><div class="grip"></div>${html}</div>`;
  bd.classList.add('on'); sh.classList.add('on'); sheetOpen = true;
  try { document.body.classList.add('sheetopen'); } catch(e){}
  pushSentinel();
}
function closeSheet(){
  $('#backdrop').classList.remove('on');
  $('#sheet').classList.remove('on');
  sheetOpen = false;
  try { document.body.classList.remove('sheetopen'); } catch(e){}
}
function confirmSheet(title, msg, yesLabel, fn){
  pendingConfirm = fn;
  openSheet(`<div class="sheethead"><div><h3>${esc(title)}</h3>
      <p class="hint" style="margin-top:6px">${esc(msg)}</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
    <div class="btnrow">
      <button class="btn ghost" onclick="A.closeSheet()">إلغاء</button>
      <button class="btn danger" onclick="A.doConfirm()">${esc(yesLabel)}</button>
    </div>`);
}
function helpSheet(){
  openSheet(`<div class="sheethead"><div><h3>إزاي بيشتغل التطبيق</h3>
      <p class="hint" style="margin-top:6px">دقيقة تقرا فيها كل حاجة</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
    <div class="list">
      ${[
        ['folder','المشاريع','كل موقع ليه صفحة: البلانات، الرندرات، صور الموقع، والفيديوهات. من هنا بتبدأ.'],
        ['layers','حالة المشروع','تصميم = بتشتغل على الرندرات · تنفيذ = في الموقع · تسليم = خلص.'],
        ['calendar','الجدول','بوستات الشهر وحالة كل بوست. اضغط على أي يوم تشوف اللي فيه أو تضيف بوست.'],
        ['copy','الكابشن','اكتب عربي وإنجليزي، وفيه زر نسخ جنب كل واحد.'],
        ['eye','معاينة','تشوف البوست شكله في الإنستجرام قبل ما ينزل.'],
      ].map(([ic,t,d]) => `<div class="lrow"><span class="ico">${icon(ic,20)}</span>
        <span class="grow"><b>${t}</b><small style="line-height:1.8">${d}</small></span></div>`).join('')}
    </div>
    <p class="hint" style="margin-top:14px">التطبيق بيشتغل من غير نت. شغلك محفوظ في درايف حسابك، والنسخة الاحتياطية في الإعدادات لو حبيت تحتفظ بنسخة على جهازك.</p>`);
}

/* ---------- actions ---------- */
/* one cached copy of each file, so a second tap never re-downloads */
const FileCache = {
  name: 'artdar-files',
  key(id){ return '/__file/' + id; },
  async entries(){
    try {
      const c = await caches.open(this.name);
      const reqs = await c.keys();
      const out = [];
      for (const r of reqs){ const m = await c.match(r); if (m) out.push({ key: r.url, blob: await m.blob() }); }
      return out;
    } catch(e){ return []; }
  },
  async clearAll(){ try { const c = await caches.open(this.name); const ks = await c.keys(); for (const k of ks) await c.delete(k); return true; } catch(e){ return false; } },
  async get(id){
    try {
      const c = await caches.open(this.name);
      const r = await c.match(this.key(id));
      if (!r) return null;
      return await r.blob();
    } catch(e){ return null; }
  },
  async put(id, blob){
    try {
      const c = await caches.open(this.name);
      await c.put(this.key(id), new Response(blob, { headers: { 'Content-Type': blob.type || 'application/octet-stream' } }));
    } catch(e){}
  },
  async del(id){
    try { const c = await caches.open(this.name); return await c.delete(this.key(id)); } catch(e){ return false; }
  }
};

/* Every reader of a file asks here: the bytes a plan was added with live in the file
   cache, the originals store, or inside the record. One answer, so no screen can say
   "not on the device" while the file is sitting on it. */
async function localBlobOf(m, strict){
  if (!m) return null;
  /* the untouched file is what a viewer, a share or an upload must get: the copy inside the
     record is the app's own re-encode, and asking for it first is how «الأصلي مش متاح» was
     printed while the original sat on the phone */
  try { const b = await Orig.get(m.id); if (b) return b; } catch(e){}
  try { const b = await FileCache.get(m.id); if (b) return b; } catch(e){}
  /* strict = for anything that will be STORED as the original. The copy inside the record
     is the app's own re-encode; a retry that fell back to it wrote a 1800px JPEG into Drive
     as if it were the file he picked, and every later look at it was soft. */
  if (!strict && m.src){ try { return blobOf(m.src, m.mime); } catch(e){} }
  return null;
}

/* one tap at a time: while a heavy add or a file hand-off is preparing, a stray
   second tap must not land on a tile or button that appeared under the finger */
let tapLockUntil = 0;
function lockTaps(ms){ tapLockUntil = Math.max(tapLockUntil, Date.now() + ms); }
document.addEventListener('click', function(e){
  if (Date.now() < tapLockUntil){ e.preventDefault(); e.stopPropagation(); }
}, true);
let readerGen = 0;

const A = {
  closeSheet,
  go(hash){ if (location.hash === hash) render(); else location.hash = hash; },
  doConfirm(){ const fn = pendingConfirm; pendingConfirm = null; closeSheet(); if (fn) fn(); },

  /* onboarding */
  onbNext(){ if (onbStep < ONB.length - 1) { onbStep++; renderOnb(); } else A.finishOnb(); },
  onbPrev(){ if (onbStep > 0) { onbStep--; renderOnb(); } },
  finishOnb(){ DB.settings.onboarded = true; save(); $('#overlay').innerHTML = ''; },
  showOnb(){ onbStep = 0; renderOnb(); },
  help(){ helpSheet(); },

  /* projects */
  openProject(id){ location.hash = '#/p/' + id; },
  filterProjects(f){ pFilter = f; render(); },
  searchProjects(v){
    pQuery = v;
    const box = $('#plist');
    if (!box) { render(); return; }
    box.innerHTML = projectsListHTML();
    /* the header number follows the search instead of sitting on the old total */
    const st = document.getElementById('plistats');
    if (st) st.textContent = projectStatsText();
  },
  newProject(){ A.editProjectSheet('new'); },
  editProjectSheet(id){
    const p = id === 'new' ? { id:'new', name:'', client:'', address:'', status:'design', notes:'' } : findProject(id);
    if (!p) return;
    openSheet(`<div class="sheethead"><div><h3>${id==='new'?'مشروع جديد':'تعديل المشروع'}</h3>
        <p class="hint" style="margin-top:6px">${id==='new'?'اسم الموقع والعميل، وبعدها ارفع صوره':'عدّل بيانات المشروع'}</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="field"><label>اسم المشروع / الموقع</label><input id="pn" value="${esc(p.name)}" placeholder="مثال: دوبلكس - الدورين"></div>
      <div class="two">
        <div class="field"><label>العميل</label><input id="pc" value="${esc(p.client||'')}" placeholder="اسم العميل"></div>
        <div class="field"><label>العنوان</label><input id="pa" value="${esc(p.address||'')}" placeholder="المنطقة"></div>
      </div>
      <div class="field"><label>الحالة</label>
        <div class="seg">${P_STATUS.map(s => `<button class="${p.status===s.id?'on':''}" onclick="A._pickPStatus('${s.id}',this)">${esc(s.label)}</button>`).join('')}</div>
        <input type="hidden" id="ps" value="${p.status}">
      </div>
      <div class="field"><label>ملاحظات</label><textarea id="pno" style="min-height:100px" placeholder="أي تفاصيل تحب تفتكرها">${esc(p.notes||'')}</textarea></div>
      <button class="btn primary block" onclick="A.saveProject('${id}')">${id==='new'?'أضف المشروع':'حفظ'}</button>
      ${id!=='new' ? `<button class="btn ghost block" style="margin-top:10px;color:var(--danger);border-color:var(--dangerline)" onclick="A.deleteProject('${id}')">${icon('trash',17)} امسح المشروع</button>` : ''}`);
  },
  _pickPStatus(v, btn){ $('#ps').value = v; $$('.seg button', btn.parentElement).forEach(b => b.classList.remove('on')); btn.classList.add('on'); },
  saveProject(id){
    const name = ($('#pn').value || '').trim();
    if (!name) { toast('اكتب اسم المشروع'); return; }
    /* a status the form never offered must never be stored as an empty string: the chips
       count by id, so an empty status makes a project invisible to every filter */
    const status = ($('#ps').value || 'design'), notes = $('#pno').value.trim();
    const client = ($('#pc').value || '').trim(), address = ($('#pa').value || '').trim();
    if (id === 'new') {
      const p = { id: uid('p-'), name, client, address, status, notes, cover:'', media:[], createdAt: Date.now(), updatedAt: Date.now(), sample:false };
      DB.projects.unshift(p);
      if (!save()){
        /* refused: put the record back out of memory so the list never shows a project
           that will vanish on the next reload, and let the bar explain it */
        DB.projects = DB.projects.filter(x => x.id !== p.id);
        render(); return;
      }
      closeSheet(); toast('المشروع اتضاف'); A.go('#/p/' + p.id);
    } else {
      const p = findProject(id); if (!p) return;
      p.name = name; p.client = client; p.address = address; p.status = status; p.notes = notes; p.updatedAt = Date.now();
      save(); closeSheet(); toast('اتحفظ'); render();
    }
  },
  setProjectStatus(id, s){ const p = findProject(id); if (!p) return; p.status = s; p.updatedAt = Date.now(); save(); render(); },
  deleteProject(id){
    confirmSheet('مسح المشروع', 'هيتشال المشروع ومرفقاته. البوستات المرتبطة هتفضل موجودة في الجدول.', 'امسح', () => {
      const p = findProject(id);
      const ids = ((p && p.media) || []).map(m => m.id);
      const driveIds = ((p && p.media) || []).map(m => m.driveId).filter(Boolean);
      if (DB.tombstones) DB.tombstones.projects[id] = Date.now();
      DB.projects = DB.projects.filter(x => x.id !== id); save(); toast('اتمسح'); location.hash = '#/';
      /* the records are gone, so their bytes go with them: originals, both thumbnails,
         and the cached copy a PDF reader would have used */
      if (driveIds.length) Drive.queueDelete(driveIds);
      purgeMediaBytes(ids).then(() => sweepOrphanBytes()).catch(() => {});
    });
  },

  /* media */
  filterMedia(k){ mFilter = k; render(); },

  /* Attaching to a project: one sheet, the same three sources as الورشة. The files land on
     the project itself. input.files is a live list, so it is copied out before the reset. */
  addMediaSheet(pid){
    A._mpid = pid;
    openSheet(`<div class="sheethead"><div><h3>ضيف للمشروع</h3>
        <p class="hint" style="margin-top:6px">صور أو فيديو أو ملفات من الموبايل</p></div>
        <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="list">
        <label class="lrow pickrow">${icon('image',20)}<span class="grow"><b>صور وفيديو من الجاليري</b></span>
          <input class="filein" type="file" accept="image/*,video/*" multiple onchange="A.projectAddFiles('${pid}', this)"></label>
        <button class="lrow" onclick="A.closeSheet();A.projectPickCopy('${pid}')">${icon('layers',20)}<span class="grow"><b>صور من مشروع تاني</b></span></button>
        <label class="lrow pickrow">${icon('folder',20)}<span class="grow"><b>PDF أو مستند</b></span>
          <input class="filein" type="file" multiple accept="application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.rtf,.csv,.zip,.epub,.dwg,.dxf,.ai,.indd,.jpg,.jpeg,.png,.webp,.heic,.mp4,.mov" onchange="A.projectAddFiles('${pid}', this)"></label>
      </div>`);
  },
  async projectAddFiles(pid, input){
    const files = Array.from((input && input.files) || []);
    resetPicker(input);
    closeSheet();
    const p = findProject(pid);
    if (!p || !files.length) return;
    let n = 0;
    const added = [], addedFiles = [];
    for (const f of files){
      const mime = f.type || guessMime(f.name);
      const vid = mime.startsWith('video/');
      const img = mime.startsWith('image/');
      const pdf = /pdf/i.test(mime) || /\.pdf$/i.test(f.name || '');
      const id = uid('m-');
      /* the kind is what the project files it under: a plan/PDF is a لوحة تنفيذية, not a render */
      const m = { id, kind: vid ? 'video' : img ? 'render' : 'plan', label: f.name || (vid ? 'فيديو' : img ? 'صورة' : 'ملف'),
                  mime, size: f.size || 0, addedAt: Date.now(), thumbId: img ? id : '' };
      /* every file keeps one copy on the phone: images and video in the originals store,
         plans and documents in the file cache the PDF viewer reads from */
      if (img || vid){
        try { if (await Orig.put(id, f)) m.stored = true; } catch(e){}
      }
      if (!img || pdf){
        try { await FileCache.put(id, f); m.stored = true; } catch(e){}
      }
      if (img){
        try {
          const u = URL.createObjectURL(f);
          const th = await makeThumb(u, 420);
          const big = await makeThumb(u, 1080);
          URL.revokeObjectURL(u);
          await Orig.put('thumb:' + id, await (await fetch(th)).blob());
          if (await Orig.put('thumbbig:' + id, await (await fetch(big)).blob())) m.bigThumb = true;
        } catch(e){ m.thumbId = ''; }
      }
      /* a video added here used to land as an empty beige box: its first frame is taken from
         the file on the phone and kept where a thumbnail is kept, so the tile shows the video
         and the Worker gets that frame as the record's KV thumb */
      if (vid){
        try {
          const pos = await videoPoster(f);
          if (pos){
            const pb = await (await fetch(pos)).blob();
            if (pb && pb.size && await Orig.put('thumb:' + id, pb)) m.thumbId = id;
          }
        } catch(e){}
      }
      p.media = p.media || [];
      p.media.push(m);
      added.push(id);
      addedFiles.push(f);
      n++;
    }
    p.updatedAt = Date.now();
    if (!p.cover && p.media[0]) p.cover = p.media[0].id;
    save();
    render();
    /* the file is on the phone; nothing else ever asked for it to be sent.
       Up.add is the only door into the upload queue, so a picture added here
       stayed local for good. */
    try { if (Drive.connected()) added.forEach((id, i) => Up.add(p.id, id, addedFiles[i])); } catch(e){}
    toast(n ? ('اتضاف ' + n + (n === 1 ? ' مرفق' : ' مرفقات')) : 'مفيش ملفات');
  },
  projectPickCopy(pid){ window.__pickTargetProject = pid; A.studioPick(pid); },
  _files: { cam: [], camvid: [], lib: [], file: [] },
  filePicked(input, which){
    const files = Array.from(input.files || []);
    A._files[which] = (A._files[which] || []).concat(files);
    const wrap = input.closest('label.filebtn');
    const lab = wrap ? wrap.querySelector('.fbl') : null;
    const n = A._files[which].length;
    if (lab) lab.textContent = n ? ('اتختار ' + n + (n === 1 ? ' ملف' : ' ملفات')) : (/video/.test(input.accept || '') ? 'اختار فيديو من المعرض' : which === 'file' ? 'اختار PDF' : 'اختار صور من المعرض');
    if (wrap) wrap.classList.toggle('has', !!n);
    /* the picker already was the decision: add them as soon as he comes back, so the
       sheet does not ask for one more tap on «ضيف المرفقات» */
    if (files.length && A._mediaPid){
      const pid = A._mediaPid;
      setTimeout(() => { try { A.saveMedia(pid); } catch(e){} }, 60);
    }
  },
  _pickKind(v, btn){ $('#mk').value = v; $$('.seg button', btn.parentElement).forEach(b => b.classList.remove('on')); btn.classList.add('on'); },
  async saveMedia(pid){
    const p = findProject(pid); if (!p) return;
    const files = [...(A._files.lib || []), ...(A._files.cam || []), ...(A._files.camvid || []), ...(A._files.file || [])];
    if (!files.length) { toast('اختار ملف الأول'); return; }
    const kind = $('#mk').value;
    closeSheet(); toast('بيضيف…');
    lockTaps(900);
    await new Promise(r => setTimeout(r, 16));
    let tooBig = 0;
    const created = [];
    for (const f of files) {
      const mime = f.type || guessMime(f.name);
      const img = mime.startsWith('image/');
      const vid = mime.startsWith('video/');
      let src = '', poster = '', k = kind, posterOnly = false;
      try {
        if (img) src = await compressImage(f, 1800, 0.88);
        else if (vid) {
          k = 'video';
          poster = await videoPoster(f);
          if (f.size <= 1200000) src = await readDataUrl(f);
          else posterOnly = true;
        } else {
          if (f.size <= 1400000) src = await readDataUrl(f);
          else posterOnly = true;
          if (kind !== 'plan') k = 'plan';
        }
      } catch(e){ src = ''; }
      if (!src && !posterOnly) tooBig++;   /* a plan stored in the file cache is not a failure */
      p.media.unshift({ id: uid('m-'), kind: k, mime, label: f.name.replace(/\.[^.]+$/, '').slice(0, 50),
        src, poster, size: f.size || 0, posterOnly, addedAt: Date.now(), sample: false });
      created.push({ media: p.media[0], file: f });
    }
    if (!p.cover && p.media[0]) p.cover = p.media[0].id;
    for (const c of created){
      if (c.media.src && isImage(c.media)){
        try {
          /* the thumb is drawn from the original bytes, never from the 1800 px copy:
             only covers and list tiles read it, so it should be a reduction of what he
             picked, not a reduction of a reduction */
          const origURL = c.file ? URL.createObjectURL(c.file) : '';
          const thSrc = origURL || c.media.src;
          let th = '';
          try { th = await makeThumb(thSrc); } catch(e){ th = ''; }
          const tb = th ? await (await fetch(th)).blob().catch(() => null) : null;
          if (tb && await Orig.put('thumb:' + c.media.id, tb)) c.media.thumbId = c.media.id;
          else if (th) c.media.thumb = th;
          try {
            const big = await makeThumb(thSrc, 1080);
            if (await Orig.put('thumbbig:' + c.media.id, await (await fetch(big)).blob())) c.media.bigThumb = true;
          } catch(e){}
          if (origURL) setTimeout(() => { try { URL.revokeObjectURL(origURL); } catch(e){} }, 20000);
        } catch(e){}
      }
      /* keep the real file for PDFs and other documents, so the reader hand-off is
         instant and works for files too big to inline as a data URL */
      if (!isImage(c.media) && c.file){
        /* a plan lives in the file cache, which is what the reader and the hand-off read;
           writing it a second time into the originals store doubled the cost of every plan */
        try { await FileCache.put(c.media.id, c.file); c.media.stored = true; } catch(e){}
      }
      /* the untouched pixels stay on the phone until Drive has them */
      if (c.file && (isImage(c.media) || isVideo(c.media))){
        try {
          const kept = await Orig.put(c.media.id, c.file);
          /* the 1800px copy inside the database was the whole reason a library of real
             photos made every save rewrite 25 MB: once the original is in the originals
             store, the small thumbnail is enough for every list and grid */
          if (kept){
            c.media.stored = true;
            /* the record now carries a fact about the file he picked, so any later check of
               "is the stored original really his file" reads this instead of guessing */
            if (isImage(c.media)){
              c.media.origBytes = c.file.size || 0;
              c.media.full = true;
              try {
                const bm = await createImageBitmap(c.file);
                c.media.px = [bm.width, bm.height];
                if (bm.close) bm.close();
              } catch(e){}
            }
            /* the 1800 px copy inside the database was the whole reason a library of real
               photos made every save rewrite megabytes: once the original is on the phone the
               420 thumbnail drives every list and the original drives the viewer */
            if (isImage(c.media) && c.media.thumbId) c.media.src = '';
          }
        } catch(e){}
      }
    }
    p.updatedAt = Date.now();
    A._files = { cam: [], camvid: [], lib: [], file: [] };
    save(); render();
    lockTaps(700);
    toast(tooBig ? `اتضاف ${files.length - tooBig}، و${tooBig} ملف كبير مش اتحفظ محليًا` : 'المرفقات اتضافت');
    if (Drive.connected()) created.forEach(pair => Up.add(pid, pair.media.id));
  },
  holdStart(e, pid, mid){
    try { if (e && e.pointerType === 'mouse' && e.button !== 0) return; } catch(_){}
    A.holdEnd();
    holdRec = { pid, mid, x: e && e.clientX, y: e && e.clientY };
    holdTimer = setTimeout(() => {
      const h = holdRec; holdTimer = null; holdRec = null;
      if (!h) return;
      holdFiredAt = Date.now();
      try { if (navigator.vibrate) navigator.vibrate(12); } catch(_){}
      A.deleteMedia(h.pid, h.mid);
    }, 520);
  },
  holdEnd(e){
    if (e && e.type === 'pointermove' && holdRec){
      const dx = (e.clientX || 0) - (holdRec.x || 0), dy = (e.clientY || 0) - (holdRec.y || 0);
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;   /* a finger resting is not a scroll */
    }
    if (holdTimer){ clearTimeout(holdTimer); holdTimer = null; }
    holdRec = null;
  },
  openMedia(pid, mid){
    /* the tap that ends a long press must not also open the picture */
    if (holdFiredAt && Date.now() - holdFiredAt < 1200){ holdFiredAt = 0; return; }
    const p = findProject(pid); if (!p) return;
    /* the list the viewer walks is exactly the tiles on screen, and the tapped id is
       guaranteed to be in it: no "not found -> index 0" fallback, which used to open a
       different picture than the one he tapped */
    const tapped = (p.media || []).find(m => m.id === mid);
    if (!tapped) return;
    const inView = mFilter === 'all' ? p.media : p.media.filter(m => m.kind === mFilter);
    /* a plan is not a slide in the picture viewer: when a plan is what he tapped, the reader
       opens on that plan alone, and every other tap behaves exactly as before */
    const tiles = inView.filter(m => isImage(m) || isVideo(m) || (isPdfMedia(m) && m.id === mid));
    const ids = tiles.map(m => m.id);
    lbPid = pid;
    lbList = ids.indexOf(mid) >= 0 ? ids : [mid];
    lbIdx = Math.max(0, lbList.indexOf(mid));
    lbZoom = 1; lbPanX = 0; lbPanY = 0;
    lbPages = [];
    try { lbZ.clear(); } catch(e){}
    lb.classList.add('on');
    try { document.body.classList.add('lbopen'); } catch(e){}
    if (!lb.__tapClose){
      lb.__tapClose = true;
      lb.addEventListener('click', e => {
        const t = e.target;
        if (!t) return;
        /* only a tap on the empty stage closes the viewer: the arrows, the dots and the
           file-slide buttons do their own job instead of dismissing it */
        if (t.closest && (t.closest('img') || t.closest('canvas') || t.closest('video') || t.closest('.lbbar') || t.closest('.lbbot') || t.closest('.lbnav') || t.closest('.lbdots') || t.closest('.lbfile') || t.closest('.missbox'))) return;
        if (lbZoom > 1) return;
        A.closeLightbox();
      });
    }
    lbOpen = true;
    readerGen++;
    lb.innerHTML = '<div class="lbbar"><button class="iconbtn plain" aria-label="اقفل" onclick="A.closeLightbox()">' + icon('back') + '</button><div class="lbtitle"><b>بيفتح…</b><span></span></div><div style="width:38px"></div></div><div class="lbstage"><div class="pdfwait">لحظة…</div></div>';
    pushSentinel();
    lbBuildPages().then(() => { if (lbOpen) renderLb(); }).catch(() => { if (lbOpen) renderLb(); });
    const _pm = p.media.find(x => x.id === mid);
    if (_pm && lbIsPdf(_pm)) A.prepReader(pid, mid);
  },
  lbGo(i){
    const sw = lbSwipeEl(); if (!sw) return;
    const k = sw.children[i]; if (!k) return;
    const box = sw.getBoundingClientRect();
    const r = k.getBoundingClientRect();
    sw.scrollTo({ left: sw.scrollLeft + (r.left - box.left), behavior: 'smooth' });
  },
  lbNext(){ this.lbGo(lbCurrentIndex() + 1); },
  lbPrev(){ this.lbGo(lbCurrentIndex() - 1); },
  async openFile(pid, mid){
    const p = findProject(pid); if (!p) return;
    const m = p.media.find(x => x.id === mid); if (!m) return;
    const isPdf = /pdf/i.test(m.mime || '') || /pdf/i.test(m.label || '');
    if (isPdf || isImage(m) || isVideo(m)){ A.openMedia(pid, mid); return; }
    if (!m.src && m.driveId){
      /* the file lives in Drive: fetch it and hand it over instead of telling him it is missing */
      toast('بيفتح من الدرايف…');
      try {
        if (!Drive.connected()) throw new Error('off');
        await Drive.ensureToken();
        const blob = await driveBlob(m.driveId);
        handOverFile(blob, m);
        return;
      } catch(e){
        A.mediaRepairSheet(pid, mid, 'الملف في الدرايف، ومش قادر أوصله من الجهاز ده دلوقتي.');
        return;
      }
    }
    toast('بيفتح…');
    const blob = await localBlobOf(m);
    if (!blob){ A.mediaRepairSheet(pid, mid, 'مفيش نسخة من الملف على الجهاز، ومش موصول بالدرايف.'); return; }
    try { handOverFile(blob, m); } catch(e){ toast('مش عارف أفتح الملف ده'); }
  },
  shareBusy: false,
  /* hand the actual PDF to Android's system chooser, one cached copy.
     The copy is prepared when the PDF's viewer opens, so the tap itself does the
     share. If anything newer happened while we were preparing (the viewer closed,
     another item opened), the hand-off is dropped rather than firing late on top
     of whatever he is doing by then. */
  readerBusy: false,
  async prepReader(pid, mid){
    const p = findProject(pid);
    const m = p && p.media.find(x => x.id === mid);
    if (!m || !lbIsPdf(m)) return;
    try {
      if (await FileCache.get(m.id)) return;
      let blob = await localBlobOf(m);
      if (!blob) { try { blob = await driveBlob(m.driveId || m.id); } catch(e){} }
      if (blob) await FileCache.put(m.id, blob);
    } catch(e){}
  },
  /* «افتح في قارئ PDF» leaves the app: the file goes to whatever app the phone uses for
     PDFs. The preview inside the app above it stays exactly as it is; this button is the
     hand-off, and a share sheet is not a hand-off. */
  async openInReader(pid, mid){
    if (A.readerBusy){ toast('استنى لحظة…'); return; }
    A.readerBusy = true;
    try {
      const p = findProject(pid);
      const m = p && p.media.find(x => x.id === mid);
      if (!m) return;
      let handed = false;
      try {
        const abs = await mediaTicketUrl(m);
        if (isAndroidDevice()){
          const it = pdfIntentUrl(abs);
          if (it){ window.location.href = it; handed = true; }
        } else {
          const w = window.open(abs, '_blank');
          if (w) handed = true;
        }
      } catch(e){ console.warn('hand-off', e && (e.message || e)); }
      if (handed) return;
      /* no ticket (offline, or a record with no stored file): hand him the bytes we have */
      let blob = await FileCache.get(m.id);
      if (!blob) blob = await Orig.get(m.id);
      if (!blob && m.src){ try { blob = blobOf(m.src, m.mime || 'application/pdf'); } catch(e){} }
      if (!blob){ try { blob = await driveBlob(m.driveId || m.id); } catch(e){} }
      if (!blob){ A.mediaRepairSheet(pid, mid, 'مفيش نسخة من الملف، ومش قادر أوصله من الدرايف دلوقتي.'); return; }
      const name = (m.label || 'plan').replace(/[\\/:*?"<>|]+/g, '-');
      A.downloadBlob(blob, /\.[a-z0-9]{2,4}$/i.test(name) ? name : name + '.pdf');
      toast('نزّلنا الملف — افتحه من «التحميلات» وهيظهر في قارئ PDF');
    } finally { A.readerBusy = false; }
  },
  /* the original from Drive, at full quality, straight to the phone's downloads */
  async downloadMedia(pid, mid){
    const p = findProject(pid); if (!p) return;
    const m = p.media.find(x => x.id === mid); if (!m) return;
    toast('بينزّل الصورة الأصلية…');
    let blob = null;
    if (m.driveId || isServerMediaId(m.id)){ try { blob = await driveBlob(m.driveId || m.id); } catch(e){} }
    if (!blob){ try { blob = await localBlobOf(m); } catch(e){} }
    if (!blob){ toast('مش قادر أوصل للصورة الأصلية دلوقتي — جرّب تاني'); return; }
    const rawLabel = m.label || 'artdar';
    const fname = /\.[a-z0-9]{2,4}$/i.test(rawLabel) ? rawLabel : rawLabel + extOf(m.mime || blob.type || '');
    A.downloadBlob(blob, fname);
    toast('اتنزّلت');
  },
  async shareFile(pid, mid){
    const p = findProject(pid); if (!p) return;
    const m = p.media.find(x => x.id === mid); if (!m) return;
    if (A.shareBusy){ toast('استنى لحظة…'); return; }
    A.shareBusy = true;
    try {
      toast('بيجهّز الملف…');
      let blob = await localBlobOf(m);
      if (!blob){ try { blob = await driveBlob(m.driveId || m.id); } catch(e){} }
      if (!blob){ A.mediaRepairSheet(pid, mid, 'مفيش نسخة من الملف على الجهاز، ومش قادر أوصله من الدرايف.'); return; }
      const rawLabel = m.label || 'file';
      const fname = /\.[a-z0-9]{2,4}$/i.test(rawLabel) ? rawLabel : rawLabel + extOf(m.mime || '');
      const type = m.mime || blob.type || 'application/octet-stream';
      let file = null;
      try { file = new File([blob], fname, { type }); } catch(e){}
      if (file && navigator.canShare && navigator.canShare({ files: [file] })){
        try { await navigator.share({ files: [file], title: fname }); return; }
        catch(e){ if (e && e.name === 'AbortError') return; }
      }
      A.downloadBlob(blob, fname);
      toast('المشاركة المباشرة مش متاحة هنا — نزّلنا الملف، ابعته من «الملفات»');
    } catch(e){
      if (!(e && e.name === 'AbortError')) toast('مش عارف أشارك الملف ده — جرّب تنزّله');
    } finally { A.shareBusy = false; }
  },
  /* every record that resolves to nothing ends here: it names the project and the file,
     and offers the two real actions. The record keeps its id and its place. */
  mediaRepairSheet(pid, mid, why){
    const p = findProject(pid); const m = p && p.media.find(x => x.id === mid);
    if (!m){ toast(why || 'مش لاقي الملف'); return; }
    openSheet(`<div class="sheethead"><div><h3>${esc(m.label || 'ملف')}</h3>
        <p class="hint" style="margin-top:6px">${esc(p.name)}${why ? ' — ' + esc(why) : ''}</p></div></div>
      <div class="pad" style="padding:0 0 10px">
        <label class="btn primary block" style="margin-bottom:8px">${icon('upload',17)} حدد الملف من التليفون
          <input type="file" style="display:none" onchange="A.repairPick('${pid}','${mid}',this)">
        </label>
        ${Drive.connected() ? '' : `<button class="btn tonal block" style="margin-bottom:8px" onclick="A.closeSheet();A.driveConnect()">${icon('cloud',17)} سجّل دخول بجوجل درايف</button>`}
        <button class="btn ghost block" onclick="A.closeSheet()">سيبها دلوقتي</button>
      </div>`);
  },
  async repairPick(pid, mid, input){
    const f = input && input.files && input.files[0];
    if (!f) return;
    const p = findProject(pid); const m = p && p.media.find(x => x.id === mid);
    if (!m) return;
    m.label = f.name || m.label;
    m.mime = f.type || m.mime || '';
    m.size = f.size;
    if ((m.mime || '').startsWith('video/')) m.kind = 'video';
    try {
      const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(f); });
      m.src = url;
    } catch(e){ toast('مش قادر أقرا الملف ده'); return; }
    delete m.driveState; delete m.driveError;
    save(); A.closeSheet(); render(); toast('الملف اتربط تاني');
    try { if (Drive.connected()) Drive.uploadMedia(pid, mid, f); } catch(e){}
  },
  downloadBlob(blob, name){
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u; a.download = name || 'artdar-file';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 30000);
  },
  async retryDrive(pid, mid){
    const p = findProject(pid); if (!p) return;
    const m = p.media.find(x => x.id === mid); if (!m) return;
    if (!Drive.connected()){ toast('اربط الدرايف الأول من الإعدادات'); return; }
    const blob = await localBlobOf(m);
    if (!blob){ toast('الأصل مش على التليفون — افتح المرفق وحدده من جديد'); return; }
    m.driveState = ''; delete m.driveError; save(); try { upPaint(mid); } catch(e){}
    toast('بيرفع…');
    try {
      await Drive.ensureToken();
      const file = new File([blob], (m.label || 'file') + extOf(m.mime || ''), { type: m.mime || 'application/octet-stream' });
      await Drive.uploadMedia(pid, mid, file);
      const after = (findProject(pid).media.find(x => x.id === mid) || {});
      toast(after.driveId || after.driveState === 'done' ? 'اترفع على الدرايف' : 'الرفع فشل تاني: ' + (after.driveError || ''));
      try { render(); } catch(e){}
    } catch(e){ toast('الرفع فشل: ' + ((e && e.message) || e)); }
  },
  closeLightbox(){ lb.classList.remove('on'); try { document.body.classList.remove('lbopen'); } catch(e){} lb.innerHTML = ''; lbOpen = false; lbZoom = 1; lbPanX = lbPanY = 0; try { lbZ.clear(); } catch(e){} pdfState.token++; readerGen++; },
  setCover(pid, mid){ const p = findProject(pid); if (!p) return; if (p.cover === mid) { A.closeLightbox(); toast('الصورة دي هي الغلاف بالفعل'); return; } p.cover = mid; p.updatedAt = Date.now(); save(); A.closeLightbox(); render(); toast('الغلاف اتغير'); },
  /* the erase itself, no question asked: one record or a whole category. It never runs
     without a confirm in front of it, and it never deletes permanently: the row gets a
     tombstone (so the next pull cannot bring it back) and the file goes to the Drive bin. */
  _dropMedia(pid, midOrList){
    const proj = findProject(pid); if (!proj) return [];
    const ids = Array.isArray(midOrList) ? midOrList : [midOrList];
    const at = Date.now(), gone = [], driveIds = [];
    DB.tombstones = DB.tombstones || {}; DB.tombstones.media = DB.tombstones.media || {};
    DB.tombstoneRecs = DB.tombstoneRecs || {};
    ids.forEach(mid => {
      const m = proj.media.find(x => x.id === mid);
      if (!m) return;
      gone.push(m);
      proj.media = proj.media.filter(x => x.id !== mid);
      DB.tombstones.media[mid] = at;
      DB.tombstoneRecs['media:' + mid] = m;
      if (typeof isServerMediaId === 'function' && isServerMediaId(mid)){
        try { fetch('/api/media/' + encodeURIComponent(mid), { method:'DELETE' }).catch(() => {}); } catch(e){}
      } else if (m.driveId) driveIds.push(m.driveId);
    });
    if (!gone.length) return gone;
    if (driveIds.length){ try { Drive.queueDelete(driveIds); } catch(e){} }
    /* the cover cannot point at a record that is gone: the first one left takes over */
    if (proj.cover && !proj.media.some(x => x.id === proj.cover)) proj.cover = proj.media[0] ? proj.media[0].id : '';
    proj.updatedAt = at;
    try { purgeMediaBytes(gone.map(m => m.id)).catch(() => {}); } catch(e){}
    return gone;
  },
  deleteMedia(pid, mid){
    const p = findProject(pid); if (!p) return;
    const m = p.media.find(x => x.id === mid);
    if (!m) return;
    /* one tap in the viewer used to erase the picture with no way back, and the only delete
       he could find lived in the viewer's top bar where he never looked */
    confirmSheet('مسح المرفق', 'هيتشال «' + (m.label || 'المرفق') + '» من المشروع. الملف بيروح سلة الدرايف، فتقدر ترجعه من هناك لو غيرت رأيك.', 'امسح', () => {
      const gone = A._dropMedia(pid, mid);
      save(); A.closeLightbox(); render();
      if (gone.length) toast('اتمسح');
      try { ApiWrite.push().catch(() => {}); } catch(e){}
    });
  },
  /* delete everything inside one category of one project: the ask was a delete per tab,
     because «امسح المشروع» in the edit sheet was the only way out and it took everything */
  deleteCategory(pid, kind){
    const p = findProject(pid); if (!p) return;
    const k = M_KINDS.find(x => x.id === kind) || { label:kind };
    const items = p.media.filter(m => m.kind === kind);
    if (!items.length){ toast('مفيش حاجة في القسم ده'); return; }
    confirmSheet('مسح قسم «' + k.label + '»',
      'هيتشال ' + items.length + ' مرفق من قسم «' + k.label + '» في «' + (p.name || 'المشروع') + '». ' +
      'الملفات تروح سلة الدرايف — مش هتتمسح نهائي — والباقي في المشروع مش هيتأثر.',
      'امسح ' + items.length, () => {
        const gone = A._dropMedia(pid, items.map(m => m.id));
        save(); render();
        toast('اتمسح ' + gone.length + ' من قسم «' + k.label + '»');
        try { ApiWrite.push().catch(() => {}); } catch(e){}
      });
  },

  /* drive */
  driveConnect(){
    Drive.connect().then(res => { if (res !== 'skipped'){ toast('الدرايف اتوصل'); try{ render(); }catch(e){} } }).catch(e => {
      const m = String(e && e.message || e);
      toast(m === 'popup_closed' || m === 'access_denied' ? 'تسجيل الدخول ما كملش' : 'مش عارف أوصل لجوجل، جرب تاني');
    });
  },
  driveDisconnect(){ Drive.disconnect(); },
  driveDisconnectAsk(){ confirmSheet('تفصل الدرايف؟', 'الجهاز ده هيبطل يرفع وينزّل من درايف حسابك لحد ما تربطه تاني. شغلك اللي على الدرايف مش هيتمسح.', 'افصل', () => Drive.disconnect()); },
  async driveRetry(pid, mid){
    const p = findProject(pid); if (!p) return;
    const m = p.media.find(x => x.id === mid); if (!m) return;
    /* an upload is the one place the compressed copy must never stand in for the original */
    const blob = await localBlobOf(m, true);
    if (!blob){ toast('الأصل مش موجود على التليفون — افتح المرفق وحدده من تاني'); return; }
    m.driveState = ''; delete m.driveError; save(); try { upPaint(mid); } catch(e){}
    const file = new File([blob], (m.label || 'ملف') + extOf(m.mime || ''), { type: m.mime || 'application/octet-stream' });
    toast('بيحاول يرفع تاني…');
    try { await Drive.uploadMedia(pid, mid, file); } catch(e){}
    const after = (findProject(pid).media.find(x => x.id === mid) || {});
    toast(after.driveId ? 'اترفع على الدرايف' : ('الرفع فشل تاني: ' + (after.driveError || 'السبب مش معروف')));
    try { render(); } catch(e){}
  },

  /* posts */
  openPost(id){ const p = findPost(id); if (!p) return; draft = JSON.parse(JSON.stringify(p)); A.go('#/post/' + id); },
  newPost(pid, status){ draft = { id:'new', title:'', projectId: pid || '', format:'reel', status: status || 'idea', date: todayISO(), time:'19:00', captionAr:'', captionEn:'', tags:'', notes:'' }; A.go('#/post/new'); },
  edit(key, value, reRender){
    if (!draft) return;
    draft[key] = value;
    if (key === 'format' && reRender && draft.projectId) {
      const proj = findProject(draft.projectId);
      if (proj && (!draft.title || / - (ريل|كاروسيل|بوست|ستوري)$/.test(draft.title))) draft.title = `${proj.name} - ${fmtOf(value).label}`;
    }
    if (reRender) render();
  },
  setPostDate(d){ if (!draft) return; draft.date = d; render(); },
  suggest(){
    if (!draft) return;
    const proj = draft.projectId ? findProject(draft.projectId) : null;
    const sug = suggestCaption(proj, draft.format);
    draft.captionAr = sug.ar; draft.captionEn = sug.en; draft.tags = sug.tags;
    render(); toast('كابشن مقترح - عدله زي ما تحب');
  },
  toggleDiag(){ diagOpen = !diagOpen; render(); },
  /* one button for the three things he actually posts together */
  copyAll(){
    if (!draft) return;
    const bits = [draft.captionAr, draft.captionEn, draft.tags].map(x => String(x || '').trim()).filter(Boolean);
    if (!bits.length){ toast('مفيش حاجة تتنسخ'); return; }
    copyText(bits.join('\n\n'));
    toast('اتنسخ الكل');
  },
  copyCaption(kind){
    if (!draft) return;
    const v = kind === 'ar' ? draft.captionAr : kind === 'en' ? draft.captionEn : draft.tags;
    if (!v) { toast('مفيش حاجة تتنسخ'); return; }
    copyText(v); toast('اتنسخ');
  },
  previewPost(){ if (!draft) return; openSheet(`<div class="sheethead"><div><h3>معاينة البوست</h3>
      <p class="hint" style="margin-top:6px">تقريبية زي ما هيظهر على الإنستجرام</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>${previewHTML(draft)}`); },
  savePost(id){
    if (!draft) return;
    const title = ($('#pt').value || '').trim();
    if (!title) { toast('اكتب عنوان للبوست'); return; }
    draft.updatedAt = Date.now();
    if (id === 'new') { draft.id = uid('t-'); draft.createdAt = draft.createdAt || Date.now(); DB.posts.push(draft); }
    else { const i = DB.posts.findIndex(p => p.id === id); if (i > -1) DB.posts[i] = draft; }
    /* «اتنشر» is the one place he says a post went out: the pictures that were posted get
       pinned on Drive right after the save, instead of a second «تم النشر» button */
    const pinId = (draft.status === 'published' && draft.carouselId && !(draft.frozen && draft.frozen.length)) ? draft.id : '';
    draft = null; save(); toast('اتحفظ'); location.hash = '#/plan';
    if (pinId) setTimeout(() => { Promise.resolve(A.postPosted(pinId)).catch(() => toast('ما قدرتش أثبّت الصور اللي اتنشرت — جرّب تاني من البوست')); }, 400);
  },
  copySheet(){
    if (!draft) return;
    const row = (fn, label, v) => `<button class="lrow" onclick="A.closeSheet();${fn}"${v ? '' : ' disabled style="opacity:.45"'}>
        <span class="ico">${icon('copy',18)}</span><span class="grow"><b class="ell">${esc(label)}</b></span></button>`;
    openSheet(`<div class="sheethead"><div><h3>انسخ</h3></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="list">
        ${row('A.copyAll()', 'الكل مع بعض (الكابشن والهاشتاجات)', draft.captionAr || draft.captionEn || draft.tags)}
        ${row("A.copyCaption('ar')", 'الكابشن العربي', draft.captionAr)}
        ${row("A.copyCaption('en')", 'الكابشن الإنجليزي', draft.captionEn)}
        ${row("A.copyCaption('tags')", 'الهاشتاجات', draft.tags)}
      </div>`);
  },
  postMenu(id){
    const p = findPost(id); if (!p) return;
    const n = (p.prev && p.prev.length) || 0;
    openSheet(`<div class="sheethead"><div><h3>خيارات البوست</h3><p class="hint" style="margin-top:6px">${esc(p.title || 'بوست')}</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="list">
        <button class="lrow" onclick="A.closeSheet();A.copySheet()"><span class="ico">${icon('copy',18)}</span><span class="grow"><b>انسخ الكابشن أو الهاشتاجات</b></span></button>
        ${n ? `<button class="lrow" onclick="A.prevSheet('post','${p.id}')"><span class="ico">${icon('reset',18)}</span><span class="grow"><b>النسخ السابقة</b><small>${n} نسخة</small></span></button>` : ''}
        <button class="lrow" onclick="A.deletePost('${p.id}')"><span class="ico" style="color:var(--danger)">${icon('trash',18)}</span><span class="grow"><b style="color:var(--danger)">امسح البوست</b></span></button>
      </div>`);
  },
  deletePost(id){
    confirmSheet('مسح البوست', 'هيتشال من الجدول نهائي.', 'امسح', () => {
      if (DB.tombstones) DB.tombstones.posts[id] = Date.now();
      DB.posts = DB.posts.filter(p => p.id !== id); draft = null; save(); toast('اتمسح'); location.hash = '#/plan';
    });
  },

  retryThumb(id){
    _thumbAsk.delete(id);
    _thumbUrls.delete(id);
    loadThumbById(id);
    setTimeout(() => { if (thumbStillWaiting(id)) thumbFail(id); }, 5000);
  },
  /* the planner entry: the workshop is the source, the entry only points at it */
  postRefresh(id){
    const p = findPost(id); if (!p || !p.carouselId) return;
    const c = (DB.carousels || []).find(x => x.id === p.carouselId);
    if (!c) { toast('الورشة مش موجودة على الجهاز ده'); return; }
    p.recipeHash = Studio.recipeHash(c); p.updatedAt = Date.now(); save(); render();
    toast('البوست بقى على شكل الورشة الحالي');
  },
  async postDownload(id){
    const p = findPost(id); if (!p || !p.carouselId) return;
    const c = (DB.carousels || []).find(x => x.id === p.carouselId);
    if (!c) { toast('الورشة مش موجودة على الجهاز ده'); return; }
    const items = c.items || [];
    const vids = items.filter(x => x.kind === 'video');
    if (vids.length && vids.length === items.length){
      /* the file itself, untouched: a clip is never re-encoded here */
      const v = vids[0];
      if (!v.driveId){ toast('الفيديو مش مرفوع على الدرايف'); return; }
      toast('بجهّز الفيديو…');
      const blob = await driveBlob(v.driveId);
      dlBlob(blob, (v.label || 'artdar') + '.mp4');
      toast('نزّلنا الفيديو');
      return;
    }
    Studio.openSaved(p.carouselId);
    await Studio.zipExport();
  },
  postCopy(id, key){
    const p = findPost(id); if (!p) return;
    const v = String(p[key] || '').trim();
    if (!v) { toast('مفيش حاجة تتنسخ'); return; }
    copyText(v); toast('اتنسخ');
  },
  async postPosted(id){
    const p = findPost(id); if (!p || !p.carouselId) return;
    const c = (DB.carousels || []).find(x => x.id === p.carouselId);
    if (!c) { toast('الورشة مش موجودة على الجهاز ده'); return; }
    if (!Drive.connected() || Drive.mock()){ toast('اربط الدرايف الأول، عشان النسخة اللي اتنشرت تتحفظ'); return; }
    const items = c.items || [];
    const vids = items.filter(x => x.kind === 'video');
    if (vids.length && vids.length === items.length){
      const v = vids[0];
      if (!v.driveId){ toast('الفيديو مش مرفوع على الدرايف'); return; }
      p.frozen = [{ driveId: v.driveId, name: (v.label || 'video') + '.mp4', bytes: 0 }];
    } else {
      Studio.openSaved(p.carouselId);
      const made = await Studio.exportSlides();
      if (!made.length){ toast('مفيش صور تتثبت'); return; }
      toast('بثبّت الصور…');
      const folderId = await studioFolder();
      const frozen = [];
      for (let i = 0; i < made.length; i++){
        const o = made[i];
        const file = new File([o.blob], o.name, { type: o.blob.type || 'image/png' });
        const driveId = await Drive.upload({ id:'studio', name:'الورشة', driveFolderId:folderId }, { id: p.id + '-' + i, label: o.name, mime: file.type }, file);
        frozen.push({ driveId, name: o.name, bytes: (o.blob && o.blob.size) || 0 });
      }
      p.frozen = frozen;
    }
    p.frozenAt = Date.now(); p.status = 'published'; p.recipeHash = Studio.recipeHash(c); p.updatedAt = Date.now();
    save(); render(); toast('اتثبتت النسخة اللي اتنشرت — ' + p.frozen.length);
  },
  /* planner */
  calMove(n){ calM += n; if (calM < 0) { calM = 11; calY--; } if (calM > 11) { calM = 0; calY++; } render(); },
  /* the strip moves a week at a time; the month view moves a month */
  planMove(n){
    if (planMonthView) return A.calMove(n);
    const base = parseISO(planWeekISO || planWeekStartISO());
    base.setDate(base.getDate() + 7 * n);
    planWeekISO = iso(base);
    render();
  },
  planToggleMonth(){ planMonthView = !planMonthView; render(); },
  /* one dot on a row opens the four states; picking one is the only thing it does */
  planStatus(id){
    const p = findPost(id); if (!p) return;
    openSheet(`<div class="sheethead"><div><h3>حالة البوست</h3>
        <p class="hint" style="margin-top:6px">${esc(p.title || 'بوست')}</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="list">${boardColumns().map(s => `<button class="lrow" onclick="A.closeSheet();A.edit('status','${s.id}',true)">
        <span class="ico"><i style="display:block;width:12px;height:12px;border-radius:50%;background:${statusColor(s.id)}"></i></span>
        <span class="grow"><b class="ell">${esc(s.label)}</b></span>
        ${String(p.status||'')===s.id ? icon('check',18) : ''}
      </button>`).join('')}</div>`);
  },
  dayOpen(date){
    const ps = DB.posts.filter(p => p.date === date).sort((a,b)=>a.time.localeCompare(b.time));
    openSheet(`<div class="sheethead"><div><h3>${esc(arDate(date))}</h3>
        <p class="hint" style="margin-top:6px">${ps.length ? ps.length + ' بوست في اليوم ده' : 'مفيش بوستات في اليوم ده'}</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      ${ps.map(p => `<button class="post" style="width:100%" onclick="A.closeSheet();A.openPost('${p.id}')">
        <div class="when"><b>${p.time ? (Number(p.time.split(':')[0]) % 12 || 12) : ''}</b><span>${p.time ? (Number(p.time.split(':')[0]) >= 12 ? 'م' : 'ص') : ''}</span></div>
        <div class="pb"><div class="t">${esc(p.title)}</div>
        <div class="m"><span class="pill ${tStatus(p.status).cls}">${esc(tStatus(p.status).label)}</span><span class="x">${esc(fmtOf(p.format).label)}</span></div></div></button>`).join('')}
      <button class="btn primary block" style="margin-top:10px" onclick="A.closeSheet();A.newPostOn('${date}')">${icon('plus',17)} بوست في اليوم ده</button>`);
  },
  newPostOn(date){ draft = null; A.newPost(); draft.date = date; render(); },
  gotoBoard(status){ location.hash = '#/board'; },

  /* settings */
  exportBackup(fromCard){
    const fname = `artdar-robot-backup-${todayISO()}.json`;
    /* the backup is his own copy, not something he sends a client: passwords stay in it, or a
       restore on a new phone would silently lose them */
    const blob = new Blob([JSON.stringify(DB)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    if (!DB.settings) DB.settings = {};
    DB.settings.lastBackupAt = Date.now();
    try { localStorage.setItem('artdar-backup-at', String(DB.settings.lastBackupAt)); } catch(e){}
    if (fromCard){ DB.settings.backupPromptDone = true; try { localStorage.setItem('artdar-backup-done', '1'); } catch(e){} }
    save();
    toast('نزّلنا ' + fname);
    render();   /* the card must show «آخر نسخة» at once, not after some later re-render */
  },
  snoozeBackup(){
    if (!DB.settings) DB.settings = {};
    DB.settings.backupSnoozeUntil = Date.now() + 30 * 86400000;
    save(); render();
  },
  /* ---------- restore: what the file holds, what it will replace, what it lacks ----------
     A restore replaces everything on the phone, so it has to say the uncomfortable part out
     loud: a kind of record the phone has and the file does not would come back empty. The
     sheet names those before anything is replaced, and the summary after it says what moved. */
  restoreCount(o, k){ return Array.isArray(o && o[k]) ? o[k].length : 0; },
  restoreKinds: [['projects','مشروع'],['posts','بوست'],['clients','عميل'],['carousels','كاروسيل'],['media','مرفق']],
  restoreMissing(file, cur){
    const out = [];
    this.restoreKinds.forEach(([k, label]) => {
      const a = this.restoreCount(cur, k), b = this.restoreCount(file, k);
      if (a > 0 && b === 0) out.push(label + ' (' + a + ')');
    });
    return out;
  },
  restoreDelta(before, after){
    const out = [];
    this.restoreKinds.forEach(([k, label]) => {
      const d = this.restoreCount(after, k) - this.restoreCount(before, k);
      if (d) out.push((d > 0 ? '+' : '-') + Math.abs(d) + ' ' + label);
    });
    return out;
  },
  importBackup(file){
    if (!file) return;
    const fr = new FileReader();
    fr.onerror = () => toast('مش عارف أقرا الملف ده');
    fr.onload = () => {
      let d = null;
      try { d = JSON.parse(fr.result); } catch(e){ d = null; }
      if (!d || !Array.isArray(d.projects) || !Array.isArray(d.posts)) { toast('الملف مش نسخة صالحة'); return; }
      /* Restoring replaces everything on the phone, so it is never a quiet step: the sheet says
         what the file holds and what it will replace, and the current state goes into the quiet
         archive first, so restoring an old file cannot silently eat newer work. */
      const counts = o => A.restoreCount(o, 'projects') + ' مشروع · ' + A.restoreCount(o, 'posts') + ' بوست · ' + A.restoreCount(o, 'clients') + ' عميل';
      const missing = A.restoreMissing(d, DB);
      const missLine = missing.length
        ? ' ومفيش في الملف: ' + missing.join('، ') + ' — يعني هترجع ناقصة، مش زي ما هي دلوقتي.'
        : '';
      confirmSheet('رجّع النسخة',
        'الملف فيه ' + counts(d) + '. اللي على التليفون دلوقتي ' + counts(DB) + ' وهيتشال، ونسخة منه هتتحفظ في الأرشيف.' + missLine,
        'رجّع النسخة', () => A.importBackupApply(d));
    };
    fr.readAsText(file);
  },
  importBackupApply(d){
    if (!d.settings) d.settings = { seeded:true, onboarded:true };
    const prev = DB;
    try { Archive.put({ id: 'pre-restore-' + Date.now(), kind: 'pre-restore', at: Date.now(), db: JSON.stringify(prev) }); } catch(e){}
    DB = d;
    if (save()) {
      /* say what the file did with client passwords instead of leaving him to find out years later */
      let withPass = 0, withoutPass = 0;
      try {
        ((d.clients) || []).forEach(c => Object.keys(c.sections || {}).forEach(k => (c.sections[k] || []).forEach(r => {
          if (r && 'password' in r) { if (String(r.password || '').trim()) withPass++; else withoutPass++; }
        })));
      } catch(e){}
      /* what actually moved, so he can see the restore did what the sheet promised */
      const delta = A.restoreDelta(prev, DB);
      const missing = A.restoreMissing(DB, prev);
      const passLine = withPass ? withPass + ' باسورد رجعوا مع النسخة'
        : (withoutPass ? withoutPass + ' جهاز رجع من غير باسورد' : 'مفيش أجهزة بباسورد في النسخة');
      const ov = $('#overlay'); if (ov) ov.innerHTML = ''; location.hash = '#/'; render();
      openSheet(`<div class="sheethead"><div><h3>النسخة رجعت</h3>
          <p class="hint" style="margin-top:6px">ده اللي اتغير في المكتبة</p></div>
          <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
        <div class="list">
          <div class="lrow"><span class="ico">${icon('layers',20)}</span>
            <span class="grow"><b>الفرق</b><small>${esc(delta.length ? delta.join(' · ') : 'مفيش فرق في العدد، المحتوى اتغير')}</small></span></div>
          <div class="lrow"><span class="ico">${icon('lock',20)}</span>
            <span class="grow"><b>الباسوردات</b><small>${esc(passLine)}</small></span></div>
          ${missing.length ? `<div class="lrow"><span class="ico">${icon('eye',20)}</span>
            <span class="grow"><b>ناقص في النسخة</b><small>${esc(missing.join('، '))} — كانت على التليفون ومش في الملف</small></span></div>` : ''}
          <div class="lrow"><span class="ico">${icon('folder',20)}</span>
            <span class="grow"><b>الأرشيف</b><small>حالة المكتبة قبل الرجوع محفوظة في الأرشيف.</small></span></div>
        </div>
        <div class="btnrow"><button class="btn primary" onclick="A.closeSheet()">تمام</button></div>`);
    } else { DB = prev; save(); toast('مساحة التليفون مش كفاية للنسخة دي'); }
  },
  /* Every project in the account the device is signed in as. The records are tombstoned so the
     server marks them deleted and no other device pulls them back; the files move to the Drive
     trash, where they can be restored for 30 days. Nothing is deleted permanently here. */
  wipeEverything(){
    const mediaIds = [];
    const pushIds = (list) => (list || []).forEach(m => { if (m && m.id && !m.deletedAt) mediaIds.push(m.id); });
    (DB.projects || []).forEach(p => pushIds(p.media));
    (DB.carousels || []).forEach(c => pushIds(c.items));
    const counts = {
      projects: (DB.projects || []).length,
      posts: (DB.posts || []).length,
      carousels: (DB.carousels || []).length,
      clients: (DB.clients || []).length,
      settings: (DB.settings && Object.keys(DB.settings).length) ? 1 : 0
    };
    const totalRecs = counts.projects + counts.posts + counts.carousels + counts.clients + counts.settings;
    if (!totalRecs && !mediaIds.length){ toast('الحساب فاضي أصلاً'); return; }
    const summary = [counts.projects + ' مشروع', counts.posts + ' بوست', counts.carousels + ' ورشة', counts.clients + ' عميل'].join(' · ');
    confirmSheet('امسح كل حاجة',
      'هيتشال ' + summary + ' و' + mediaIds.length + ' ملف من حسابك، من كل التبويبات. الملفات هتتحرك لسلة المهملات في الدرايف، وتقدر ترجعها من هناك ٣٠ يوم. مفيش رجوع من التطبيق.',
      'امسح الكل', () => {
        confirmSheet('متأكد؟', 'ده هيتمسح من حسابك على السيرفر كمان، ومش هينفع ترجع حاجة من جوه التطبيق.', 'أيوة، امسح كل حاجة', async () => {
          window._wipeInFlight = true;
          DB.tombstones = DB.tombstones || {};
          DB.tombstoneRecs = DB.tombstoneRecs || {};
          const at = Date.now();
          ['projects','posts','carousels','clients','settings'].forEach(k => { DB.tombstones[k] = DB.tombstones[k] || {}; });
          const stamp = (kind, key, list) => (list || []).forEach(r => {
            if (!r || !r.id) return;
            DB.tombstones[key][r.id] = at;
            DB.tombstoneRecs[kind + ':' + r.id] = r;
          });
          /* every kind the client persists gets a tombstone, and every tombstone is written
             and pushed before a single Drive call: a phone closed mid-wipe used to keep
             everything, and a kind with no tombstone map came back on the next pull */
          stamp('project', 'projects', DB.projects);
          stamp('post', 'posts', DB.posts);
          stamp('carousel', 'carousels', DB.carousels);
          stamp('client', 'clients', DB.clients);
          if (counts.settings){ DB.tombstones.settings.app = at; DB.tombstoneRecs['setting:app'] = Object.assign({ id:'app' }, DB.settings); }
          /* the media records themselves need tombstones too: emptying DB.projects before the
             push meant the media rows were never sent, so they stayed live on the server */
          DB.tombstones.media = DB.tombstones.media || {};
          mediaIds.forEach(id => { DB.tombstones.media[id] = at; if (!DB.tombstoneRecs['media:' + id]) DB.tombstoneRecs['media:' + id] = { id }; });
          DB.projects = []; DB.posts = []; DB.carousels = []; DB.clients = []; DB.settings = {};
          save(); render();
          let res = null;
          try { res = await ApiWrite.push(); } catch(e){}
          if (res && res.conflicts){ try { res = await ApiWrite.push(); } catch(e){} }
          const left = (res && res.conflicts) || 0;
          const failedPush = !!(res && res.error);
          window._wipeInFlight = false;
          location.hash = '#/';
          render();
          toast('اتمسح ' + totalRecs + ' سجل' + ((left || failedPush) ? ' · السيرفر لسه شايف جزء' : ''));
          let trashed = 0, failed = 0, done = 0;
          for (const id of mediaIds){
            try {
              const ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
              const tm = ctl ? setTimeout(() => ctl.abort(), 8000) : null;
              const r = await fetch('/api/media/' + encodeURIComponent(id), { method:'DELETE', signal: ctl ? ctl.signal : undefined });
              if (tm) clearTimeout(tm);
              if (r.ok) trashed++; else failed++;
            } catch(e){ failed++; }
            done++;
            if (done % 3 === 0 || done === mediaIds.length) toast('بيمسح الملفات ' + done + '/' + mediaIds.length);
          }
          toast('اتمسح ' + totalRecs + ' سجل · ' + trashed + ' ملف للسلة' + (failed ? ' · ' + failed + ' فشل' : '') + ((left || failedPush) ? ' · ' + (left || '؟') + ' لسه على السيرفر' : ''));
        });
      });
  },
  wipeAllProjects(){ return A.wipeEverything(); },
  resetAll(){
    confirmSheet('ابدأ من الأول', 'كل المشاريع والبوستات هتتمسح وترجع البيانات الأولية.', 'امسح كل حاجة', () => {
      try { localStorage.removeItem(DB_KEY); } catch(e){}
      DB = seed(); save(); toast('رجعنا من الأول'); location.hash = '#/'; render();
    });
  },
};

/* ---------- onboarding ---------- */
let onbStep = 0;
const ONB = [
  { ic:'folder', t:'كل موقع في مكان واحد',
    d:'افتح مشروع، وحط فيه البلانات والرندرات وصور الموقع والفيديوهات. كل حاجة متجمعة في صفحة واحدة.' },
  { ic:'layers', t:'عرف حالة كل مشروع',
    d:'تصميم، تنفيذ، تسليم. تعرف في ثانية انت واقف فين في كل موقع.' },
  { ic:'calendar', t:'وخطط المحتوى بعده',
    d:'الجدول لوحده في قسم تاني: كالندر البوستات، الكابشن، والهاشتاجات، ومعاينة قبل النشر.' },
];
function onboardingHTML(){
  const s = ONB[onbStep];
  return `<div class="onb">
    <button class="skip" onclick="A.finishOnb()">تخطي</button>
    <div class="art"><div class="circle">${icon(s.ic)}</div></div>
    <div>
      <div class="eyebrow" style="margin-bottom:8px">ArtDar Robot</div>
      <h2>${esc(s.t)}</h2>
      <p>${esc(s.d)}</p>
      <div class="dots" dir="ltr">${ONB.map((_,i) => `<i class="${i===onbStep?'on':''}"></i>`).join('')}</div>
      <p class="sub" style="text-align:center;margin:6px 0 0;font-size:12px">${onbStep + 1} من ${ONB.length}</p>
      <button class="btn primary block" onclick="A.onbNext()">${onbStep === ONB.length-1 ? 'ابدأ' : 'التالي'}</button>
      ${onbStep > 0 ? `<button class="btn ghost block" style="margin-top:10px" onclick="A.onbPrev()">رجوع</button>` : ''}
    </div>
  </div>`;
}
function renderOnb(){ $('#overlay').innerHTML = onboardingHTML(); }


/* ---------- gallery viewer ---------- */
let lbPid = null, lbList = [], lbIdx = 0, lbZoom = 1, lbPanX = 0, lbPanY = 0, lbPinUntil = 0;
/* press and hold on a tile: the delete that used to sit on the picture */
let holdRec = null, holdTimer = null, holdFiredAt = 0;
const lb = document.getElementById('lightbox');

/* Deleting a record must free the space it took. Every byte a media record can own is
   named here: the original, the 420 thumbnail, the 1080 cover copy, the file cache entry
   and the decoded blob URLs held in memory. */
async function purgeMediaBytes(ids){
  const list = (ids || []).filter(Boolean);
  if (!list.length) return 0;
  let freed = 0;
  for (const id of list){
    try { if (await Orig.get(id)) freed++; } catch(e){}
    try { await Orig.del(id); } catch(e){}
    try { await Orig.del('thumb:' + id); } catch(e){}
    try { await Orig.del('thumbbig:' + id); } catch(e){}
    try { await FileCache.del(id); } catch(e){}
    try { const u = _thumbUrls.get(id); if (u){ URL.revokeObjectURL(u); _thumbUrls.delete(id); } } catch(e){}
    try { const u = _thumbUrls.get('big:' + id); if (u){ URL.revokeObjectURL(u); _thumbUrls.delete('big:' + id); } } catch(e){}
    try { const u = _blobUrls.get(id); if (u){ URL.revokeObjectURL(u); _blobUrls.delete(id); } } catch(e){}
  }
  return freed;
}

/* a record that came down from the document may carry no size at all; the file itself
   knows, so ask Drive once and stop reporting 0 in the totals */
let _sizesRunning = false;
async function fillDriveSizes(){
  if (_sizesRunning) return 0;
  _sizesRunning = true;
  let n = 0;
  try {
    if (typeof Drive === 'undefined' || !Drive.connected()) return 0;
    await Drive.ensureToken();
    /* one round can miss records that a merge replaces while it runs, so keep going until
       nothing is left (bounded, it is a one-time repair) */
    for (let round = 0; round < 3; round++){
    const todo = [];
    (DB.projects || []).forEach(p => (p.media || []).forEach(m => { if (m && m.driveId && !m.size) todo.push(m); }));
    if (!todo.length) break;
    {
      for (const m of todo.slice(0, 300)){
        try {
          const r = await fetch('https://www.googleapis.com/drive/v3/files/' + m.driveId + '?fields=size',
            { headers: { Authorization: 'Bearer ' + Drive.token } });
          if (!r.ok) continue;
          const j = await r.json();
          if (j.size){ m.size = +j.size || 0; n++; }
        } catch(e){}
        await new Promise(r => setTimeout(r, 40));
      }
      if (n){ try { save(true); } catch(e){} }
    }
    }
  } catch(e){}
  finally { _sizesRunning = false; }
  return n;
}

/* "needs upload" is a claim about his phone, so it is answered by the phone, not by a
   flag an older build forgot to set: every media whose bytes are actually in a local
   store is marked stored. Runs once per session, and after the orphan sweep. */
let _storedPassRunning = false;
let _storedFreed = 0;
async function markStoredBytes(){
  if (_storedPassRunning) return 0;
  _storedPassRunning = true;
  let changed = 0, freed = 0;
  try {
    const have = new Set();
    try {
      const keys = await Orig.keys();
      keys.forEach(k => { const s = String(k); if (s.indexOf('thumb:') !== 0 && s.indexOf('thumbbig:') !== 0) have.add(s); });
    } catch(e){}
    try {
      const ents = await FileCache.entries();
      ents.forEach(e => have.add(String(e.key).split('/').pop()));
    } catch(e){}
    if (!have.size) return 0;
    const all = [];
    (DB.projects || []).forEach(p => (p.media || []).forEach(m => all.push(m)));
    (DB.carousels || []).forEach(c => (c.items || []).forEach(m => all.push(m)));
    all.forEach(m => {
      if (!m || !m.id) return;
      if (!m.stored && have.has(m.id)){ m.stored = true; changed++; }
      /* the same cleanup for a library that was built before the add path stopped keeping
         its own 1800 px copy: if the original is on the phone and the thumbnail is too,
         the copy inside the database is dead weight in a five megabyte bucket */
      if (have.has(m.id) && m.src && m.thumbId && isImage(m)){ freed += (m.src || '').length; m.src = ''; changed++; }
    });
    if (changed){
      try { save(); } catch(e){}
      try { render(); } catch(e){}
    }
  } catch(e){}
  finally { _storedPassRunning = false; _storedFreed = freed; }
  return changed;
}

/* ---------- المساحة على التليفون ----------
   One quiet number in الإعدادات, and a sheet that says what is taking it. Everything is
   read from the real stores, never estimated from a count. */
let _storageInfo = null;
/* Best-effort storage is what Android evicts. Ask once at startup and remember the answer
   so the storage screen can say whether this device is protecting the originals. */
let _persistState = 'unknown';
try {
  if (navigator.storage && navigator.storage.persist){
    navigator.storage.persisted().then(had => { if (had){ _persistState = 'granted'; return; }
      return navigator.storage.persist().then(ok => { _persistState = ok ? 'granted' : 'denied'; });
    }).catch(() => { _persistState = 'denied'; });
  }
} catch(e){ _persistState = 'unsupported'; }
async function refreshStorage(){
  const out = { usage:0, quota:0, at:0, orig:0, thumbs:0, files:0, db:0, items:0 };
  try { const e = await navigator.storage.estimate(); out.usage = e.usage || 0; out.quota = e.quota || 0; } catch(e){}
  out.persisted = _persistState;
  /* what the device actually holds, so one screenshot answers where a cover is lost */
  try {
    const recs = [];
    /* tombstoned records stay in the device's stores, so counting everything made the line
       read "3 attachments, 3 on Drive" on an account whose server has no live media */
    const deadMedia = (DB.tombstones || {}).media || {};
    const deadCar = (DB.tombstones || {}).carousels || {};
    const alive = (m, dead) => !!m && !!m.id && !m.deletedAt && !dead[String(m.id)];
    const pRecs = [];
    (DB.projects || []).forEach(p => (p.media || []).forEach(m => { if (alive(m, deadMedia)) pRecs.push(m); }));
    const cRecs = [];
    (DB.carousels || []).forEach(c => {
      if (!c || !c.id || c.deletedAt || deadCar[String(c.id)]) return;
      (c.items || []).forEach(m => { if (alive(m, deadMedia)) cRecs.push(m); });
    });
    pRecs.concat(cRecs).forEach(m => recs.push(m));
    out.records = pRecs.length;
    out.plannerRecs = cRecs.length;
    out.withThumbId = recs.filter(m => m && m.thumbId).length;
    out.withDrive = recs.filter(m => m && m.driveId).length;
    out.withServer = recs.filter(m => m && m.serverId).length;
    const want = [...new Set(recs.filter(m => m && m.thumbId).map(m => m.thumbId))];
    let have = 0;
    if (want.length){
      try {
        const db = await Orig.open();
        have = await new Promise((res, rej) => {
          const tx = db.transaction('orig', 'readonly'); const st = tx.objectStore('orig'); let n = 0;
          want.forEach(id => { const q2 = st.get('thumb:' + id); q2.onsuccess = () => { if (q2.result) n++; }; });
          tx.oncomplete = () => res(n); tx.onerror = () => rej(tx.error);
        });
      } catch(e){ have = -1; }
    }
    out.thumbBlobs = have;
    out.lastMedia = (typeof ImgMem !== 'undefined' && ImgMem.lastStatus) ? ImgMem.lastStatus() : '—';
    out.mediaFails = (typeof ImgMem !== 'undefined' && ImgMem.fails) ? ImgMem.fails() : 0;
    out.projects = (DB.projects || []).length;
    /* what the projects list last showed: measured while it is on screen, not here */
    try {
      const lp = window._listPaint;
      if (lp){ out.painted = lp.painted; out.noCover = lp.noCover; out.listAt = lp.at; }
    } catch(e){}
  } catch(e){}
  try {
    const db = await Orig.open();
    const rows = await new Promise(res => {
      const t = db.transaction('orig', 'readonly'); const st = t.objectStore('orig'); const r = st.openCursor(); const arr = [];
      r.onsuccess = () => { const c = r.result; if (!c) return res(arr); const v = c.value; arr.push({ k:String(c.key), size:(v && v.size) || 0 }); c.continue(); };
      r.onerror = () => res(arr);
    });
    rows.forEach(r => { if (r.k.indexOf('thumb:') === 0 || r.k.indexOf('thumbbig:') === 0) out.thumbs += r.size; else out.orig += r.size; });
  } catch(e){}
  try {
    const c = await caches.open(FileCache.name);
    const ks = await c.keys();
    for (const k of ks){ const m = await c.match(k); out.files += m ? (await m.blob()).size : 0; }
  } catch(e){}
  try { out.db = (localStorage.getItem(DB_KEY) || '').length; } catch(e){}
  try {
    out.items = (DB.projects || []).reduce((n,p) => n + (p.media || []).length, 0)
              + (DB.carousels || []).reduce((n,c) => n + (c.items || []).length, 0);
  } catch(e){}
  out.at = Date.now();
  _storageInfo = out;
  return out;
}
function mbText(n){
  const mb = (n || 0) / 1048576;
  if (mb >= 1024) return (mb / 1024).toFixed(2) + ' جيجا';
  return (mb >= 10 ? Math.round(mb) : mb.toFixed(1)) + ' ميجا';
}
function storageSheetHTML(s){
  const row = (ic, t, v) => `<div class="lrow"><span class="ico">${icon(ic,20)}</span>
    <span class="grow"><b>${t}</b></span><span class="muted">${esc(v)}</span></div>`;
  const saved = (s.orig + s.thumbs + s.files);
  return `<div class="sheethead"><div><h3>كاش التليفون</h3>
      <p class="hint" style="margin-top:6px">شغلك في درايف. ده كاش بس عشان الصور تفتح بسرعة.</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
    <div class="list">
      ${row('folder', 'المستخدم', (s.quota && s.usage > s.quota)
        ? (mbText(s.usage) + ' — أكتر من المساحة المتاحة')
        : (mbText(s.usage) + (s.quota ? ' من ' + mbText(s.quota) : '')))}
      ${row('image', 'الصور والفيديوهات', mbText(s.orig))}
      ${row('camera', 'مصغرات', mbText(s.thumbs))}
      ${row('plan', 'ملفات PDF', mbText(s.files))}
      ${row('copy', 'البيانات', fmtSize(s.db))}
      ${row('layers', 'المرفقات', String(s.items))}
    </div>
    <div class="row" style="gap:8px;margin-top:14px">
      <button class="btn tonal grow" onclick="A.freeSpace(this)">فضّي النسخ الزيادة</button>
    </div>`;
}
A.storageSheet = async function(){
  const s = (_storageInfo && Date.now() - _storageInfo.at < 30000) ? _storageInfo : await refreshStorage();
  openSheet(storageSheetHTML(s));
};
A.freeSpace = async function(btn){
  if (btn){ btn.disabled = true; }
  let freed = 0;
  try { await markStoredBytes(); freed += (_storedFreed || 0); } catch(e){}
  try { await sweepOrphanBytes(); } catch(e){}
  try { await refreshStorage(); } catch(e){}
  try { render(); } catch(e){}
  if (_storageInfo) openSheet(storageSheetHTML(_storageInfo));
  toast(freed ? ('اتفضّى ' + mbText(freed)) : 'مفيش نسخ زيادة');
};

/* Anything in the byte stores that no record points at any more is swept. This is what
   makes the space come back even when a delete happened on another device first. */
async function sweepOrphanBytes(){
  const swept = await sweepOrphanBytesInner();
  try { await markStoredBytes(); } catch(e){}
  return swept;
}
async function sweepOrphanBytesInner(){
  const live = new Set();
  const add = m => { if (!m || !m.id) return; live.add(m.id);
    if (m.thumbId) { live.add('thumb:' + m.thumbId); live.add('thumbbig:' + m.thumbId); }
    /* the first-page poster of a «لوحة تنفيذية» is a byte the record owns: without this the
       sweep treated it as an orphan and deleted it on the next launch */
    if (m.kind === 'plan') live.add('planposter:' + m.id); };
  (DB.projects || []).forEach(p => (p.media || []).forEach(add));
  (DB.carousels || []).forEach(c => (c.items || []).forEach(add));
  /* the workshop set he is still working on: phone files picked into it are kept under the
     item id, and the set comes back after a reload, so its bytes are not orphans */
  try { (Studio.items || []).forEach(it => live.add(it.id)); } catch(e){}
  try { const d = JSON.parse(localStorage.getItem('artdar.studio.draft') || 'null'); ((d && d.items) || []).forEach(x => live.add(x.id)); } catch(e){}
  /* the planner's own pictures are bytes a record owns as well: the slide drawn for a post,
     keyed by the post and the workshop's fingerprint. Without this the sweep deleted them. */
  (DB.posts || []).forEach(p => {
    const c = (DB.carousels || []).find(x => x.id === (p.carouselId || ''));
    if (c) live.add('postprev:' + p.id + ':' + Studio.recipeHash(c));
  });
  let gone = 0;
  try {
    const keys = await Orig.keys();
    for (const k of keys){
      const base = String(k).replace(/^thumb:/, '').replace(/^thumbbig:/, '');
      if (!live.has(base)){ await Orig.del(k); gone++; }
    }
  } catch(e){}
  try {
    const ents = await FileCache.entries();
    for (const e of ents){
      const id = String(e.key).split('/').pop();
      if (!live.has(id)){ await FileCache.del(id); gone++; }
    }
  } catch(e){}
  return gone;
}

/* one name for a Drive file: the label with exactly one extension, never s_living.jpg.jpg
   and never IMG_2041.HEIC.jpg */
function driveNameOf(m){
  const raw = (m && m.label) || 'ملف';
  const ext = extOf((m && m.mime) || '');
  /* strip whatever extension the label already carries (any of the known ones, whatever
     the case), then add the one that matches the bytes: a phone photo labelled .jpeg or
     .HEIC with an image/jpeg mime must land as .jpg, not .jpeg.jpg */
  const bare = String(raw).replace(/\.(jpe?g|jfif|png|webp|heic|heif|gif|bmp|pdf|mp4|mov|m4v|docx?|xlsx?|pptx?|txt|rtf|csv|zip|epub|dwg|dxf|ai|indd)$/i, '');
  if (!ext) return bare || raw;
  return (bare || 'ملف') + ext;
}
function extOf(mime){
  const map = {'application/pdf':'.pdf','image/jpeg':'.jpg','image/png':'.png','video/mp4':'.mp4','video/quicktime':'.mov'};
  return map[mime] || '';
}
function blobOf(dataUrl, mime){
  if (String(dataUrl).indexOf('data:') !== 0) return new Blob([], { type: mime || '' }); /* seed samples are plain files */
  const b64 = String(dataUrl).split(',')[1] || '';
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime || 'application/octet-stream' });
}
function blobUrlOf(dataUrl, mime){ return URL.createObjectURL(blobOf(dataUrl, mime)); }
const _blobUrls = new Map();
function blobUrlCached(m){
  if (_blobUrls.has(m.id)) return _blobUrls.get(m.id);
  const u = blobUrlOf(m.src, m.mime);
  _blobUrls.set(m.id, u);
  return u;
}
/* thumbnails live in the originals store, not in the saved database: 240 photos at 40 KB
   each was still 10 MB of base64 inside the JSON, and every save rewrote it */
const _thumbUrls = new Map();
const _thumbAsk = new Set();
async function loadThumbById(id){
  if (!id || _thumbUrls.has(id) || _thumbAsk.has(id)) return;
  _thumbAsk.add(id);
  try {
    const b = await Orig.get('thumb:' + id);
    if (b){
      const u = URL.createObjectURL(b);
      _thumbUrls.set(id, u);
      paintThumb(id, u);
    } else {
      /* The record carries a thumbId but the device has no blob for it: storage was evicted,
         or the write failed silently. Until now that painted a blank and nothing asked again.
         Fetch the small copy and paint it into whatever is waiting on this id. */
      const rec = mediaByThumb(id);
      if (rec){
        paintThumb(id, picFor(rec));
        setTimeout(() => paintThumb(id, picFor(rec)), 1200);
        setTimeout(() => paintThumb(id, picFor(rec)), 3500);
        /* and if it still is not there, the tile says so and offers a retry: it used to
           shimmer forever, which reads as "still loading" on a picture that will never come */
        setTimeout(() => { if (thumbStillWaiting(id)) thumbFail(id); }, 4400);
      }
    }
  } catch(e){}
  _thumbAsk.delete(id);
}
/* one painter for both kinds of placeholder: an <img> waiting for its source, and the
   shimmering box a record with no copy on this device shows until the small one arrives.
   A src-less <img> painted the browser's broken-image glyph and the file name over a video
   that was simply not loaded yet, which reads as a broken file rather than a loading one. */
function thumbStillWaiting(id){
  return !!document.querySelector('.imghold[data-tid="' + id + '"], .imghold[data-mid="' + id + '"], img[data-tid="' + id + '"]');
}
/* the end of the retry chain: a named failure with one action, instead of a spinner that
   never stops and a picture that never arrives */
function thumbFail(id){
  document.querySelectorAll('.imghold[data-tid="' + id + '"], .imghold[data-mid="' + id + '"]').forEach(el => {
    el.classList.remove('imghold');
    el.removeAttribute('data-tid'); el.removeAttribute('data-mid');
    el.style.animation = 'none';
    el.style.backgroundImage = 'none';
    el.style.background = 'var(--surface2, #ecece4)';
    el.innerHTML = '<button onclick="A.retryThumb(\'' + id + '\')" style="width:100%;height:100%;border:0;background:transparent;font:inherit;font-size:11px;line-height:1.5;color:#8a8a80;padding:6px">الصورة مش موجودة<br>حاول تاني</button>';
  });
  document.querySelectorAll('img[data-tid="' + id + '"]').forEach(el => {
    el.removeAttribute('data-tid');
    const box = el.parentElement;
    if (box) box.innerHTML = '<button onclick="A.retryThumb(\'' + id + '\')" style="width:100%;height:100%;border:0;background:transparent;font:inherit;font-size:11px;line-height:1.5;color:#8a8a80;padding:6px">الصورة مش موجودة<br>حاول تاني</button>';
  });
}
function paintThumb(id, url){
  if (!url) return;
  document.querySelectorAll('img[data-tid="' + id + '"], .imghold[data-tid="' + id + '"], .imghold[data-mid="' + id + '"]').forEach(el => {
    if (el.tagName === 'IMG'){
      el.src = url; el.removeAttribute('data-tid');
    } else {
      el.style.backgroundImage = 'url("' + url + '")';
      el.style.backgroundSize = 'cover';
      el.style.backgroundPosition = 'center';
      el.style.animation = 'none';
      el.removeAttribute('data-tid'); el.removeAttribute('data-mid');
    }
    el.classList.remove('imghold');
  });
}
function mediaByThumb(tid){
  const hit = (list) => (list || []).find(m => m && (m.thumbId === tid || m.id === tid));
  for (const p of (DB.projects || [])){ const m = hit(p.media); if (m) return m; }
  for (const c of (DB.carousels || [])){ const m = hit(c.items); if (m) return m; }
  return null;
}
/* the cover of a project is drawn the full width of the phone: at DPR 3 that is about
   1070 device pixels, so a 420 thumbnail is a 2.5x upscale. One 1080 copy per photo is
   kept beside the small one, and only the cover asks for it. */
const _bigAsk = new Set();
async function loadBigThumb(id){
  if (!id || _thumbUrls.has('big:' + id) || _bigAsk.has(id)) return;
  _bigAsk.add(id);
  try {
    const b = await Orig.get('thumbbig:' + id);
    if (b){
      const u = URL.createObjectURL(b);
      _thumbUrls.set('big:' + id, u);
      document.querySelectorAll('img[data-bigtid="' + id + '"]').forEach(el => { el.src = u; el.removeAttribute('data-bigtid'); });
    }
  } catch(e){}
  _bigAsk.delete(id);
}
/* libraries that were built before the big copy existed get one the first time a
   project is opened, from the original that is already on the phone */
async function ensureBigThumb(m){
  if (!m || !m.thumbId || m.bigThumb) return false;
  try {
    if (await Orig.get('thumbbig:' + m.thumbId)){ m.bigThumb = true; await loadBigThumb(m.thumbId); return true; }
    const blob = await Orig.get(m.id);
    if (!blob) return false;
    const u = URL.createObjectURL(blob);
    let th = '';
    try { th = await makeThumb(u, 1080); } finally { URL.revokeObjectURL(u); }
    if (!th) return false;
    const tb = await (await fetch(th)).blob();
    if (await Orig.put('thumbbig:' + m.thumbId, tb)){
      m.bigThumb = true;
      try { save(); } catch(e){}
      await loadBigThumb(m.thumbId);
      return true;
    }
  } catch(e){}
  return false;
}
function thumbOf(m, big){
  if (!m) return '';
  if (big && m.thumbId && m.bigThumb){
    const k = 'big:' + m.thumbId;
    if (_thumbUrls.has(k)) return _thumbUrls.get(k);
    loadBigThumb(m.thumbId);
  }
  if (m.thumbId && _thumbUrls.has(m.thumbId)) return _thumbUrls.get(m.thumbId);
  if (m.thumb) return imgSrc(m.thumb);
  if (m.src && isImage(m)) return imgSrc(m.src);
  return '';
}
async function hydrateThumbs(){
  const ids = [], seen = new Set();
  /* Every record can have a thumb on the device, not only the ones that arrived with a
     thumbId. A record that came in from the server or from an older build has no thumbId,
     and its small copy is stored under its own id (that is what the fetch writes). Skipping
     those records here meant every cold start fetched each of their covers over the network
     again: the projects list sat empty and took 10-20 seconds to paint. Now the device copy
     is read back for them too, and adopted as their thumbId so the rest of the app treats
     it as held. */
  const scan = list => (list || []).forEach(m => {
    if (!m || !m.id) return;
    const tid = m.thumbId || (typeof isPdfMedia === 'function' && isPdfMedia(m) ? '' : m.id);
    if (!tid) return;
    if (_thumbUrls.has(tid)){
      if (!m.thumbId && _thumbUrls.has(m.id)) m.thumbId = m.id;
      return;
    }
    if (!seen.has(tid)){ seen.add(tid); ids.push(tid); }
  });
  (DB.projects || []).forEach(p => scan(p.media));
  (DB.carousels || []).forEach(c => scan(c.items));
  if (!ids.length) return 0;
  /* one transaction for the whole library: a read per thumbnail took six seconds on a
     cold open with 240 photos, and the home screen sat empty until it finished */
  let blobs = new Map();
  try {
    const db = await Orig.open();
    blobs = await new Promise((res, rej) => {
      const t = db.transaction('orig', 'readonly');
      const st = t.objectStore('orig');
      const out = new Map();
      ids.forEach(id => {
        const q = st.get('thumb:' + id);
        q.onsuccess = () => { if (q.result) out.set(id, q.result); };
      });
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
    });
  } catch(e){ return 0; }
  let n = 0;
  blobs.forEach((b, id) => { _thumbUrls.set(id, URL.createObjectURL(b)); n++; });
  /* adopt the id we read it under, so a record without a thumbId is a record with one now */
  const adopt = list => (list || []).forEach(m => { if (m && m.id && !m.thumbId && _thumbUrls.has(m.id)) m.thumbId = m.id; });
  (DB.projects || []).forEach(p => adopt(p.media));
  (DB.carousels || []).forEach(c => adopt(c.items));
  if (n && typeof render === 'function') { try { render(); } catch(e){} }
  return n;
}
function makeThumb(dataUrl, maxW){
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => {
      try {
        const w = Math.min(maxW || 420, i.naturalWidth || maxW || 420);
        const h = Math.round((i.naturalHeight || 1) * (w / (i.naturalWidth || 1)));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const x = c.getContext('2d');
        x.imageSmoothingQuality = 'high';
        x.drawImage(i, 0, 0, w, h);
        res(c.toDataURL('image/jpeg', 0.72));
      } catch(e){ rej(e); }
    };
    i.onerror = rej;
    i.src = dataUrl;
  });
}
async function backfillThumbs(){
  const need = [];
  for (const p of DB.projects) for (const m of p.media)
    if (m.src && !m.thumb && isImage(m)) need.push(m);
  if (need.length){
    let done = 0;
    for (const m of need.slice(0, 60)){
      try { m.thumb = await makeThumb(m.src); done++; } catch(e){}
      await new Promise(r => setTimeout(r, 0));
    }
    if (done){ save(); render(); }
  }
  try { await compactMedia(); } catch(e){}
}

/* The database used to carry an 1800px copy of every photo as base64, so a library of real
   photos turned the saved blob into tens of megabytes and every save rewrote all of it.
   This moves the full-size copy into the originals store once and keeps only the small
   thumbnail in the database. The original is untouched: the viewer, the carousel export and
   the full-resolution hand-off all read it from the originals store or from Drive. */
async function compactMedia(){
  if (DB.compactedAt) return 0;
  let moved = 0, failed = 0;
  const media = [];
  (DB.projects || []).forEach(p => (p.media || []).forEach(m => { if (isImage(m)) media.push(m); }));
  (DB.carousels || []).forEach(c => (c.items || []).forEach(m => { if (isImage(m)) media.push(m); }));
  for (const m of media){
    if (!m.id) continue;
    try {
      let changed = false;
      if (m.src && m.src.indexOf('data:') === 0){
        let has = await Orig.get(m.id);
        if (!has){ const blob = await (await fetch(m.src)).blob(); has = (await Orig.put(m.id, blob)) ? blob : null; }
        if (!has){ failed++; continue; }
        if (!m.thumb && !m.thumbId) m.thumb = await makeThumb(m.src);
        m.src = ''; changed = true;
      }
      if (m.thumb && m.thumb.indexOf('data:') === 0){
        if (!m.thumbId){
          const tb = await (await fetch(m.thumb)).blob();
          if (await Orig.put('thumb:' + m.id, tb)) m.thumbId = m.id;
        }
        if (m.thumbId){ delete m.thumb; changed = true; }
      }
      if (changed) moved++;
    } catch(e){ failed++; }
    if (moved && moved % 20 === 0){ save(); await new Promise(r => setTimeout(r, 0)); }
  }
  if (moved && !failed) DB.compactedAt = Date.now();
  if (moved) save();
  /* the thumbnails just moved into the store: pull them back as object URLs so the
     lists and covers show pictures instead of empty boxes */
  if (moved){ try { await hydrateThumbs(); } catch(e){} }
  return moved;
}

function fmtSize(b){ if (!b) return ''; if (b < 1024) return b + ' بايت'; if (b < 1048576) return Math.round(b/1024) + ' كيلوبايت'; return (b/1048576).toFixed(1) + ' ميجا'; }
const isImage = m => (m.mime || '').startsWith('image/') || (!m.mime && !!m.src && !m.kind.startsWith('video'));
const isVideo = m => m.kind === 'video' || (m.mime || '').startsWith('video/');

/* ---------- resumable, chunked uploads ----------
   Drive takes a resumable session in 256 KB steps. 8 MB keeps every request short, so a
   locked screen, a tunnel or a killed tab costs one chunk instead of a 1.5 GB clip. The
   session URI and the committed byte are kept per media id, and the untouched file is
   still in Orig, so the next attempt continues from where the server stopped. */
const UP_CHUNK = 8 * 1024 * 1024;
const UPQ = {
  k: 'artdar-upq',
  all(){ try { return JSON.parse(localStorage.getItem(this.k) || '{}'); } catch(e){ return {}; } },
  set(id, rec){ try { const o = this.all(); o[id] = rec; localStorage.setItem(this.k, JSON.stringify(o)); } catch(e){} },
  get(id){ try { return this.all()[id] || null; } catch(e){ return null; } },
  del(id){ try { const o = this.all(); delete o[id]; localStorage.setItem(this.k, JSON.stringify(o)); } catch(e){} }
};
function upText(m){
  if (!m) return '';
  if (m.driveId) return m.reduced ? ' · في الدرايف (نسخة 1080 — الأصل ضاع من التليفون)' : ' · في الدرايف';
  if (m.driveState === 'up') return ' · بيرفع ' + Math.max(0, Math.min(100, Math.round(m.drivePct || 0))) + '%';
  if (m.driveState === 'error') return m.driveError === 'no-local-copy' ? ' · الأصل مش على التليفون'
    : m.driveError === 'too_large' ? ' · أكبر من ٩٥ ميجا'
    : ' · وقف، هيكمّل لوحده';
  return '';
}
function findProjectByMedia(mid){
  for (const p of (DB.projects || [])) if ((p.media || []).some(x => x.id === mid)) return p;
  return null;
}
/* progress lands on the row that is already on screen: a 900 MB upload shows life
   without a full re-render for every chunk */
function upPaint(mid){
  const p = findProjectByMedia(mid);
  const m = p && (p.media || []).find(x => x.id === mid);
  if (!m) return;
  document.querySelectorAll('[data-up="' + mid + '"]').forEach(el => { el.textContent = upText(m); });
}

/* The bar at the top that says, in words, whether the pictures added on this phone have
   reached the account yet. Closing the app while it says «بيرفع» is the one way a picture
   stays on one phone, so it says so until the last one is in. */
function upBar(){
  try {
    const U = (typeof Up !== 'undefined') ? Up : null;
    if (!U) return;
    let el = document.getElementById('upbar');
    if (typeof Session !== 'undefined' && !Session.signedIn()){ if (el) el.remove(); document.body.classList.remove('has-upbar'); return; }
    const left = U.running ? Math.max(0, U.total - U.sent - U.failed.size) : 0;
    const failed = U.failed.size;
    let html = '', cls = '';
    if (U.running && left > 0){
      const pr = U.prog && U.prog.total ? Math.min(99, Math.round(U.prog.loaded / U.prog.total * 100)) : null;
      const pct = pr == null ? '' : (pr >= 99 ? ' · بيتحفظ على الدرايف' : ' · ' + pr + '٪');
      html = `<span>${icon('upload',16)} بيرفع ${left === 1 ? 'صورة' : left + ' صور'}${pct} — سيب التطبيق مفتوح لحد ما يخلص</span>`;
      cls = 'busy';
    } else if (!U.running && failed){
      let why = '';
      try {
        const mid = [...U.failed][0];
        let err = '';
        (DB.projects || []).some(p => (p.media || []).some(m => { if (m.id === mid){ err = String(m.driveError || ''); return true; } return false; }));
        why = /stalled|network|Failed to fetch/i.test(err) ? 'النت وقف وهي بترفع'
          : /storage_not_connected/.test(err) ? 'الدرايف بتاع التطبيق مش متوصل'
          : /too_large/.test(err) ? 'الملف أكبر من 95 ميجا'
          : /storage_failed|drive_/.test(err) ? 'الدرايف رفض الملف'
          : '';
      } catch(e){}
      html = `<span>${failed === 1 ? 'صورة' : failed + ' صور'} ما اترفعتش${why ? ' (' + why + ')' : ''} — هتظهر على الجهاز ده بس لحد ما تترفع</span><button type="button" onclick="Up.pump()">جرّب تاني</button>`;
      cls = 'bad';
    } else if (!U.running && U.sent && Date.now() - U.doneAt < 4000){
      html = `<span>${icon('check',16)} ${U.sent === 1 ? 'الصورة اترفعت — ظاهرة' : U.sent + ' صور اترفعوا — ظاهرين'} على كل أجهزتك</span>`;
      cls = 'ok';
      setTimeout(upBar, 4100);
    }
    if (!html){
      if (el) el.remove();
      document.body.classList.remove('has-upbar');
      return;
    }
    if (!el){
      el = document.createElement('div');
      el.id = 'upbar';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.className = cls;
    el.innerHTML = html;
    document.body.classList.add('has-upbar');
  } catch(e){}
}
/* closing the tab mid-upload: the browser asks first */
window.addEventListener('beforeunload', (e) => {
  try { if (typeof Up !== 'undefined' && Up.running){ e.preventDefault(); e.returnValue = ''; } } catch(x){}
});

/* one file at a time: two big uploads at once would starve the phone and the other tabs */
const Up = {
  running: false,
  queue: [],
  /* the file he just picked is sent as it is, while it is certainly readable, instead of
     being read back from the phone's store later */
  files: new Map(),
  add(pid, mid, file){ if (!sessionAllowsWrite()) return; if (file) this.files.set(mid, file); if (!this.queue.some(x => x.mid === mid)){ this.queue.push({ pid, mid }); if (this.running){ this.total++; upBar(); } } this.run(); },
  /* what this phone is sending right now, for the bar at the top: done of total, and the
     ones that did not make it this round */
  total: 0, sent: 0, failed: new Set(), doneAt: 0,
  async run(){
    if (this.running) return;
    this.running = true;
    this.total = this.queue.length; this.sent = 0; this.failed = new Set();
    upBar();
    try {
      while (this.queue.length){
        /* a session the server ended mid-run: the rest waits for the next sign-in (pump) */
        if (!sessionAllowsWrite()){ this.queue.length = 0; this.failed.clear(); break; }
        const job = this.queue.shift();
        const f = this.files.get(job.mid); this.files.delete(job.mid);
        this.prog = null;
        let res;
        try { res = await Drive.uploadMedia(job.pid, job.mid, f); } catch(e){}
        const p = findProject(job.pid);
        const m = p && (p.media || []).find(x => x.id === job.mid);
        if (res === 'nocopy') this.total = Math.max(0, this.total - 1);
        else if (m && m.driveId) this.sent++;
        /* a picture this phone has no copy of was never this phone's to send */
        else if (m && m.driveState === 'error') this.failed.add(job.mid);
        else this.total = Math.max(0, this.total - 1);
        upBar();
      }
    } finally { this.running = false; this.doneAt = Date.now(); upBar(); }
  },
  /* anything left half-sent when the app closed, or a session the server still knows */
  pump(){
    /* the server path needs no per-user Google client: refusing on Drive.mock()
       kept every queued picture on the phone in a build with no client id */
    if (!sessionAllowsWrite() || !Drive.connected()) return;
    (DB.projects || []).forEach(p => (p.media || []).forEach(m => {
      if (m.sample || m.driveId) return;
      /* a record that failed once stayed failed for good: the queue only knew about
         interrupted uploads, so «جرّب تاني» had nothing to restart */
      if (m.driveState === 'up' || m.driveState === 'error' || UPQ.get(m.id)) Up.add(p.id, m.id);
    }));
  }
};
/* There is no off switch any more. The session decides what may be written, and no URL
   parameter can disable the backend. */

/* ---------- Google Drive ---------- */
const Drive = {
  token: null, exp: 0, client: null, busy: false,
  mock(){ return !GD.clientId; },
  /* Two ways storage can be available: this browser connected its own Drive (the old model),
     or there is a server session and the Worker holds the owner's Drive connection (the model
     he chose). Without the second clause every read and write below refused to run for a
     signed-in user, which is why a photo could never be stored. */
  connected(){ return !!(DB.drive && DB.drive.connected) || (Session.serverAuth() && !!Session.sid()); },
  loadGis(){
    return new Promise((res, rej) => {
      if (window.google && google.accounts && google.accounts.oauth2) return res();
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.defer = true;
      s.onload = () => res();
      s.onerror = () => rej(new Error('gis-load'));
      document.head.appendChild(s);
    });
  },
  async connect(){
    if (!Drive.mock() && !sessionAllowsWrite()){ toast('ادخل بجوجل الأول'); return 'off'; }
    if (Drive.mock()){
      if (!window.__TESTMOCK){ toast('الربط بيتفعّل بعد ما نضيف معرّف التطبيق من جوجل'); return 'skipped'; }
      DB.drive = { connected:true, account:'حساب تجريبي', folderId:'mock-app-folder', at:Date.now(), mock:true };
      save(); render(); toast('اتوصل في الوضع التجريبي');
      return;
    }
    await Drive.loadGis();
    return new Promise((resolve, reject) => {
      Drive.client = google.accounts.oauth2.initTokenClient({
        client_id: GD.clientId,
        scope: GD.scope,
        error_callback: e => reject(new Error((e && (e.type || e.message)) || 'gis-error')),
        callback: async res => {
          if (res.error){ reject(new Error(res.error)); return; }
          Drive.token = res.access_token;
          Drive.exp = Date.now() + Math.max(60, (res.expires_in || 3600) - 60) * 1000;
          DB.drive = { connected:true, account:(DB.drive && DB.drive.account) || '', folderId:'', at:Date.now() };
          save(); render();
          Drive.bootstrap().catch(() => {});
          resolve();
        }
      });
      try { Drive.client.requestAccessToken(); } catch(e){ reject(e); }
    });
  },
  /* a different Google account cannot see folders created by the previous one.
     Drop the cached per-project folder ids so they are recreated in the account
     that is connected now, and stop claiming old files are reachable: the media
     keeps its old id in driveIdPrev and shows as an upload error with a retry. */
  resetForAccountChange(){
    let folders = 0, files = 0;
    (DB.projects || []).forEach(p => {
      if (p.driveFolderId){ delete p.driveFolderId; folders++; }
      (p.media || []).forEach(m => {
        if (m.driveId){ m.driveIdPrev = m.driveId; delete m.driveId; m.driveState = 'error'; m.driveError = 'account-changed'; files++; }
      });
    });
    save();
    return {folders, files};
  },
  async bootstrap(){
    if (!sessionAllowsWrite()) return;
    try {
      if (!DB.drive.folderId) { DB.drive.folderId = await Drive.findOrCreateFolder(GD.appFolder, ''); save(); }
      const about = await Drive.api('about?fields=user,storageQuota');
      if (about && about.user && about.user.emailAddress){
        const next = about.user.emailAddress;
        const prev = DB.drive.account || '';
        if (prev && next && prev.toLowerCase() !== next.toLowerCase()){
          const n = Drive.resetForAccountChange();
          toast('الحساب اتغير — مجلدات الدرايف هتتعمل من جديد' + (n.files ? '، و' + n.files + ' ملف محتاج رفع تاني' : ''));
        }
        DB.drive.account = next; save(); render();
      }
      if (about && about.storageQuota){
        const q = about.storageQuota;
        DB.drive.quota = { usage:Number(q.usage || 0), limit:Number(q.limit || 0), at:Date.now() };
        save();
      }
    } catch(e){}
  },
  tokenWait: null,
  /* the token comes from Session and nowhere else: this is the seam a Worker-backed
     code+PKCE flow replaces without anything below knowing */
  async ensureToken(){
    const t = await Session.token();
    if (!t) throw new Error('no-token');
    return t;
  },
  async api(path, opts = {}){
    await Drive.ensureToken();
    const headers = Object.assign({ Authorization:'Bearer ' + Drive.token }, opts.headers || {});
    if (opts.body) headers['Content-Type'] = 'application/json';
    const r = await fetch('https://www.googleapis.com/drive/v3/' + path, Object.assign({}, opts, { headers }));
    if (!r.ok) throw new Error('drive-' + r.status);
    return r.json();
  },
  async findOrCreateFolder(name, parent){
    if (Drive.mock()) return 'mock-' + String(name).replace(/\s/g, '-');
    /* The search is always scoped to the intended parent. An unscoped name search can answer
       with a same-named folder from anywhere in the drive, and a lagging empty answer is how a
       second folder of the same name used to get created. Several matches already existing is
       not a reason to add another: the oldest by createdTime is the one, for good. */
    const scope = parent ? ` and '${parent}' in parents` : ` and 'root' in parents`;
    const q = `name='${String(name).replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false` + scope;
    const look = async () => {
      const found = await Drive.api('files?q=' + encodeURIComponent(q) + '&fields=files(id,createdTime)&spaces=drive&orderBy=createdTime');
      const list = (found.files || []).slice().sort((a, b) => String(a.createdTime || '').localeCompare(String(b.createdTime || '')));
      return list.length ? list[0].id : '';
    };
    /* Drive's search is eventually consistent: a folder made a moment ago can come back
       empty, and trusting that one empty answer is how a project ended up with two folders
       of the same name. Look again with a short backoff before creating anything. */
    for (let i = 0; i < 4; i++){
      const hit = await look();
      if (hit) return hit;
      if (i < 3) await new Promise(r => setTimeout(r, 400 * (i + 1)));
    }
    const body = { name, mimeType:'application/vnd.google-apps.folder', parents:[parent || 'root'] };
    const made = await Drive.api('files?fields=id', { method:'POST', body: JSON.stringify(body) });
    return made.id;
  },
  async ensureProjectFolder(p){
    if (!Drive.connected()) return '';
    if (p.driveFolderId) return p.driveFolderId;
    if (!DB.drive.folderId){ DB.drive.folderId = await Drive.findOrCreateFolder(GD.appFolder, ''); save(); }
    p.driveFolderId = await Drive.findOrCreateFolder(p.name, DB.drive.folderId);
    save();
    return p.driveFolderId;
  },
  /* the file's own bytes, streamed: the browser asks for ranges, so a 1.5 GB clip
     starts playing without being pulled into memory first */
  mediaURL(id){
    return 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) +
      '?alt=media&access_token=' + encodeURIComponent(Drive.token || '');
  },
  /* a record that came down from another device has no bytes here, so the grid would be a
     wall of cloud badges. Drive hands back a small pre-signed picture for each file id;
     we keep the link on the record and let the <img> load it directly. */
  async thumbLink(id){
    try {
      const r = await Drive.api('files/' + encodeURIComponent(id) + '?fields=thumbnailLink');
      return (r && r.thumbnailLink) || '';
    } catch(e){ return ''; }
  },
  _thumbBusy: false,
  async fetchThumbs(limit){
    if (Drive._thumbBusy || Drive.mock() || !Drive.connected()) return 0;
    const want = [];
    const max = limit || 12;
    const scan = list => (list || []).forEach(m => {
      if (m && m.driveId && !m.thumbLink && isImage(m) && want.length < max) want.push(m);
    });
    (DB.projects || []).forEach(p => scan(p.media));
    (DB.carousels || []).forEach(c => scan(c.items));
    if (!want.length) return 0;
    Drive._thumbBusy = true;
    let n = 0;
    try {
      const worker = async () => {
        while (want.length){
          const m = want.shift();
          const u = await Drive.thumbLink(m.driveId);
          if (u){ m.thumbLink = u; n++; }
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    } finally { Drive._thumbBusy = false; }
    if (n){ try { save(); } catch(e){} try { render(); } catch(e){} }
    return n;
  },
  /* deleting in the app has to reach Drive, or the other device pulls the record back and
     the thing he deleted reappears. Trash first: it is recoverable for 30 days. */
  async del(fileId){
    if (!fileId) return true;
    if (Drive.mock()) return true;
    await Drive.api('files/' + encodeURIComponent(fileId), { method:'PATCH', body: JSON.stringify({ trashed:true }) });
    return true;
  },
  queueDelete(ids){
    const list = (ids || []).filter(Boolean);
    if (!list.length) return;
    DB.drive = DB.drive || {};
    DB.drive.delQueue = (DB.drive.delQueue || []).concat(list);
    try { save(); } catch(e){}
    Drive.flushDeletes().catch(() => {});
  },
  async flushDeletes(){
    if (Drive.mock() || !Drive.connected()) return 0;
    const q = (DB.drive && DB.drive.delQueue) || [];
    if (!q.length) return 0;
    let n = 0;
    while (q.length){
      try { await Drive.del(q[0]); q.shift(); n++; }
      catch(e){ break; }              /* keep it queued and try again next sync */
    }
    DB.drive.delQueue = q;
    try { save(); } catch(e){}
    return n;
  },
  /* has this media already been put in the project's folder by another device? then its id
     comes back from Drive and nothing gets uploaded twice */
  async findExistingMedia(p, m, size){
    if (Drive.mock() || !Drive.connected()) return '';
    let folderId = '';
    try { folderId = await Drive.ensureProjectFolder(p); } catch(e){ folderId = ''; }
    if (!folderId) return '';
    const want = Number(size || m.size || 0);
    const name = driveNameOf(m);
    const list = async q => {
      try {
        const r = await Drive.api('files?q=' + encodeURIComponent(q) + '&fields=files(id,name,size)&spaces=drive');
        return (r && r.files) || [];
      } catch(e){ return []; }
    };
    const notFolder = "mimeType!='application/vnd.google-apps.folder' and trashed=false";
    const same = await list("name='" + String(name).replace(/'/g, "\\'") + "' and '" + folderId + "' in parents and " + notFolder);
    if (want){
      const exact = same.find(f => Number(f.size) === want);
      if (exact) return exact.id;
    } else if (same.length === 1) return same[0].id;
    /* the file may have been uploaded under another label: only an exact size match counts,
       and only when exactly one file in the folder has it */
    if (!want) return '';
    const all = same.length ? same : await list("'" + folderId + "' in parents and " + notFolder);
    const bySize = all.filter(f => Number(f.size) === want);
    if (bySize.length === 1) return bySize[0].id;
    return '';
  },
  async upInit(p, m, file){
    const folderId = await Drive.ensureProjectFolder(p);
    const meta = { name: driveNameOf(m) };
    if (folderId) meta.parents = [folderId];
    const start = () => fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
      method:'POST',
      headers:{ Authorization:'Bearer ' + Drive.token, 'Content-Type':'application/json; charset=UTF-8',
        'X-Upload-Content-Type': m.mime || 'application/octet-stream',
        'X-Upload-Content-Length': String(file.size || 0) },
      body: JSON.stringify(meta)
    });
    let init = await start();
    /* the cached folder belongs to an account this one cannot see: rebuild it in the
       connected account and try once more, instead of failing quietly */
    if (!init.ok && (init.status === 403 || init.status === 404) && p.driveFolderId){
      delete p.driveFolderId; save();
      const fresh = await Drive.ensureProjectFolder(p);
      if (fresh){ meta.parents = [fresh]; init = await start(); }
    }
    if (!init.ok) throw new Error('upload-init-' + init.status);
    const loc = init.headers.get('Location');
    if (!loc) throw new Error('upload-no-location');
    return loc;
  },
  async upChunks(m, file, sess){
    const total = sess.size;
    while (sess.sent < total){
      await Drive.ensureToken();
      const from = sess.sent;
      const end = Math.min(from + UP_CHUNK, total);
      const r = await fetch(sess.uri, {
        method:'PUT',
        headers:{ 'Content-Range': 'bytes ' + from + '-' + (end - 1) + '/' + total },
        body: file.slice(from, end)
      });
      if (r.status === 308){
        let next = end;
        const rg = r.headers.get('Range');
        const mm = rg && /bytes=0-(\d+)/i.exec(rg);
        if (mm) next = Number(mm[1]) + 1;
        if (!(next > from)) throw new Error('upload-stalled');
        sess.sent = next; sess.at = Date.now(); UPQ.set(m.id, sess);
        m.drivePct = Math.round(sess.sent / Math.max(1, total) * 100); upPaint(m.id);
        continue;
      }
      if (!r.ok) throw new Error('upload-put-' + r.status);
      const out = await r.json();
      sess.id = out.id; sess.sent = total; UPQ.set(m.id, sess);
      m.drivePct = 100;
      return out.id;
    }
    if (!sess.id) throw new Error('upload-incomplete');
    return sess.id;
  },
  /* after a drop, ask the server what it already holds instead of sending it twice */
  async upProbe(sess, m, total){
    if (!sess || !sess.uri) return null;
    try {
      await Drive.ensureToken();
      const r = await fetch(sess.uri, { method:'PUT', headers:{ 'Content-Range': 'bytes */' + total } });
      if (r.status === 308){
        const rg = r.headers.get('Range');
        const mm = rg && /bytes=0-(\d+)/i.exec(rg);
        if (mm){ sess.sent = Number(mm[1]) + 1; UPQ.set(m.id, sess); }
        return sess;
      }
      if (r.ok){
        const j = await r.json().catch(() => null);
        if (j && j.id){ sess.id = j.id; sess.sent = total; return sess; }
      }
      if (r.status === 400 || r.status === 404 || r.status === 410){ UPQ.del(m.id); return null; }
      return sess;
    } catch(e){ return sess; }
  },
  async upload(p, m, file){
    await Drive.ensureToken();
    if (Drive.mock()){ await new Promise(r => setTimeout(r, 350)); return 'mock-' + m.id; }
    const total = file.size || 0;
    let sess = UPQ.get(m.id);
    if (sess && sess.size !== total) sess = null;      /* the file was replaced: old session is stale */
    let tries = 0;
    for (;;){
      try {
        if (!sess || !sess.uri){
          sess = { uri: await Drive.upInit(p, m, file), size: total, sent: 0, at: Date.now() };
          UPQ.set(m.id, sess);
        }
        return await Drive.upChunks(m, file, sess);
      } catch(e){
        const msg = String((e && e.message) || e);
        tries++;
        if (/401/.test(msg)){ Drive.exp = 0; await Drive.ensureToken().catch(() => {}); }
        /* a 4xx may only mean this chunk raced the session: probe it before throwing the
           session away, because a fresh init costs the whole prefix again */
        if (/upload-put-400/.test(msg)){
          const probed = await Drive.upProbe(sess, m, total);
          if (probed && probed.uri){ sess = probed; await new Promise(r => setTimeout(r, 400 * tries)); continue; }
        }
        if (/upload-(400|404|410)/.test(msg) || /upload-no-location|upload-stalled/.test(msg)){
          UPQ.del(m.id); sess = null;
          if (tries > 3) throw e;
          continue;
        }
        if (tries >= 5) throw e;
        sess = await Drive.upProbe(sess, m, total);
        await new Promise(r => setTimeout(r, Math.min(15000, 800 * Math.pow(2, tries))));
      }
    }
  },
  async uploadMedia(pid, mid, file){
    const p = findProject(pid); if (!p) return;
    const m = (p.media || []).find(x => x.id === mid); if (!m) return;
    /* the first pass IS the uploader, so its own write gate must not refuse it:
       canWrite() is false while FirstPass.running, which made every item of the
       first pass return here with no error and no driveId, and the pass then
       counted 62 failures and locked the app readonly. */
    const passUpload = FirstPass.running && Session.state === 'ready';
    if (!sessionAllowsWrite() && !passUpload){
      m.driveState = 'error'; m.driveError = 'not-signed-in';
      try { save(); upPaint(m.id); } catch(e){}
      return;
    }
    const viaServer = !!Session.sid() && Session.state === 'ready';
    if (m.driveId) return;
    if (!viaServer && (!Drive.connected() || Drive.mock())) return;
    /* the untouched file lives in Orig until Drive confirms it; that is what gets sent */
    let blob = file || await Orig.get(m.id) || await FileCache.get(m.id);
    /* a picture added on another phone has no copy here, and this phone must not write
       «error» over the record that phone is still uploading */
    if (!blob) return 'nocopy';
    /* a stored copy that can no longer be read (the iPhone dropped the file behind it)
       falls back to the 1080 px copy made when it was picked, so the picture still reaches
       every device instead of staying stuck on one */
    try { blob = await ownBytes(blob); }
    catch(e){
      let big = null;
      try { big = m.thumbId ? await Orig.get('thumbbig:' + m.thumbId) : null; } catch(x){}
      if (big && big.size){ blob = big; m.reduced = true; }
      else { m.driveState = 'error'; m.driveError = 'no-local-copy'; save(); upPaint(m.id); return; }
    }
    m.driveState = 'up'; m.drivePct = m.drivePct || 0; delete m.driveError;
    save(); upPaint(m.id);
    try {
      const sid = viaServer ? await uploadViaServer(p, m, blob) : await Drive.upload(p, m, blob);
      /* the server's own id is the only one it can answer for: it becomes m.serverId, while
         m.id stays the key of the phone's copy and of the picker. driveId is kept equal to it
         so nothing that asks "has this been stored?" starts a second upload. */
      for (const x of liveMedia(pid, mid, m)){
        x.serverId = sid; x.driveId = sid;
        x.driveState = 'done'; x.drivePct = 100; delete x.driveError;
      }
      UPQ.del(m.id);
      try { await Orig.del(m.id); } catch(e){}
      try { const c = await caches.open(FileCache.name); await c.delete(FileCache.key(m.id)); } catch(e){}
    } catch(e){
      for (const x of liveMedia(pid, mid, m)){ x.driveState = 'error'; x.driveError = String((e && e.message) || e); }
    }
    save(); render();
  },
  disconnect(){
    DB.drive = { connected:false, account:'', folderId:'' };
    Drive.token = null; Drive.exp = 0;
    save(); render(); toast('الدرايف اتفصل');
  }
};


/* ---------- Drive originals + in-app PDF ---------- */
const _driveBlobs = new Map();
/* A media id that starts with m- is the Worker's own record (see _lib/db.js uid('m')): the
   bytes live in the owner's Drive and are served by GET /api/media/:id. Anything else is a
   Google file id from the old browser-connected path. */
function isServerMediaId(id){ return /^m-[a-z0-9]+$/i.test(String(id || '')); }

function isAndroidDevice(){ try { return /android/i.test(navigator.userAgent || ''); } catch(e){ return false; } }
/* Android has no PDF viewer of its own: a plain link downloads. An intent asks the system
   for an app that handles application/pdf, and the browser is the fallback if none answers. */
function pdfIntentUrl(absUrl){
  try{
    const u = new URL(absUrl);
    return 'intent://' + u.host + u.pathname + u.search +
      '#Intent;scheme=' + u.protocol.replace(':','') +
      ';type=application/pdf;action=android.intent.action.VIEW' +
      ';S.browser_fallback_url=' + encodeURIComponent(absUrl) + ';end';
  }catch(e){ return ''; }
}
/* the system reader fetches this URL itself and carries none of our cookies, so the Worker
   mints a ten-minute ticket that names this one record */
async function mediaTicketUrl(m){
  const r = await fetch('/api/media/' + encodeURIComponent(m.driveId || m.id) + '?sign=1', { credentials: 'same-origin' });
  const j = await r.json().catch(() => null);
  if (!j || !j.ok || !j.url) throw new Error('no_ticket');
  return new URL(j.url, location.origin).href;
}
window.pdfIntentUrl = pdfIntentUrl;
window.isAndroidDevice = isAndroidDevice;

/* The browser's upload path: multipart to POST /api/media. No Google token, no googleapis.com
   call, and the record that comes back is the id the read path uses. */
/* A file the browser cannot show (Word, Excel, ZIP, DWG, or a damaged file) used to open as
   a blank white tab. Only what a browser can display opens in a tab; anything else is saved
   to the phone's downloads, and an empty file says so instead of opening nothing. */
function handOverFile(blob, m){
  if (!blob || !blob.size){ toast('الملف ده فاضي أو بايظ — ارفعه تاني من الأصل'); return; }
  const t = String(blob.type || (m && m.mime) || '').toLowerCase();
  const name = (m && m.label) || 'artdar-file';
  const viewable = /^(image|video|audio)\//.test(t) || /pdf/.test(t) || t === 'text/plain';
  if (!viewable){ A.downloadBlob(blob, name); toast('الملف اتنزّل — افتحه من التنزيلات بالبرنامج بتاعه'); return; }
  const u = URL.createObjectURL(blob);
  const w = window.open(u, '_blank');
  if (!w) A.downloadBlob(blob, name);
  setTimeout(() => URL.revokeObjectURL(u), 120000);
}
/* A sync that lands while a file is uploading rebuilds DB.projects with new objects, so the
   record held at the start is no longer the one on screen: the result (the server id, or the
   failure) has to be written to the record as it is NOW, or it is lost and the picture stays
   «بيرفع» or uploads twice. */
function liveMedia(pid, mid, held){
  const out = [held];
  try {
    const p = (DB.projects || []).find(x => x.id === pid);
    const cur = p && (p.media || []).find(x => x.id === mid);
    if (cur && cur !== held) out.push(cur);
  } catch(e){}
  return out;
}
/* The upload as XHR, not fetch: fetch cannot say how far a body has gone, so the bar could
   only say «بيرفع» for as long as it took, and a request that stalled said it for ever.
   This reports the bytes sent to the bar, and gives up when nothing has moved for 45 s. */
function upXhr(url, body, ctype, mid){
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    let last = Date.now(), done = false;
    const end = (status, json) => { if (done) return; done = true; clearInterval(watch); resolve({ status, ok: status >= 200 && status < 300, json: json || {} }); };
    const watch = setInterval(() => { if (Date.now() - last > 45000){ try { x.abort(); } catch(e){} end(0, { error: 'stalled' }); } }, 3000);
    x.open('POST', url);
    if (ctype) x.setRequestHeader('content-type', ctype);
    x.upload.onprogress = (e) => {
      last = Date.now();
      try { if (typeof Up !== 'undefined' && e.lengthComputable) { Up.prog = { mid, loaded: e.loaded, total: e.total }; upBar(); } } catch(_){}
    };
    x.upload.onload = () => { last = Date.now(); };
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText || '{}'); } catch(e){} end(x.status, j); };
    x.onerror = () => end(0, { error: 'network' });
    x.onabort = () => end(0, { error: 'stalled' });
    x.ontimeout = () => end(0, { error: 'stalled' });
    try { x.send(body); } catch(e){ end(0, { error: 'network' }); }
  });
}
async function uploadViaServer(p, m, blob){
  const name = (m.label || 'file') + (/jpe?g/i.test(m.mime || '') ? '.jpg' : /png/i.test(m.mime || '') ? '.png' : '');
  const fd = new FormData();
  /* the record id the phone already made is the id the server files the row under and the
     KV thumb under, so there is nothing left to map back */
  if (m && m.id) fd.append('id', m.id);
  fd.append('file', blob, name);
  fd.append('label', m.label || 'ملف');
  fd.append('kind', m.kind || 'file');
  fd.append('projectId', (p && p.id) || '');
  try {
    const tid = (m && (m.thumbId || m.id)) || '';
    if (tid){
      const tb = await Orig.get('thumb:' + tid);
      if (tb && tb.size && tb.size <= 512 * 1024) fd.append('thumb', tb, 'thumb.jpg');
    }
  } catch(e){}
  let r = await upXhr('/api/media', fd, null, m && m.id);
  let j = r.json;
  /* the multipart body did not survive the trip (seen from iPhone Safari): send the file as
     the raw body instead, with the fields in the address. The thumbnail is made by the
     server from Drive in that case. */
  if (r.status === 400 && j && j.error === 'not_multipart'){
    const q = new URLSearchParams({ id: (m && m.id) || '', name, label: m.label || 'ملف', kind: m.kind || 'file', projectId: (p && p.id) || '' });
    r = await upXhr('/api/media?' + q.toString(), blob, m.mime || blob.type || 'application/octet-stream', m && m.id);
    j = r.json;
  }
  if (r.status === 401){ try { Session.lost(); } catch(e){} throw new Error('signed_out'); }
  if (!r.ok || !j || !j.ok || !j.media || !j.media.id) throw new Error((j && j.error) || ('media_' + r.status));
  return j.media.id;
}

/* one download per file however many slots ask for it at the same moment: a post page asked
   for the same three originals nine times over (27 full files, ~7 MB) before the first landed */
const _driveBlobWait = new Map();
function driveBlob(id){
  if (_driveBlobs.has(id)) return Promise.resolve(_driveBlobs.get(id));
  if (_driveBlobWait.has(id)) return _driveBlobWait.get(id);
  const w = _driveBlobFetch(id).finally(() => _driveBlobWait.delete(id));
  _driveBlobWait.set(id, w);
  return w;
}
async function _driveBlobFetch(id){
  let b;
  if (isServerMediaId(id)){
    /* the worker mints the owner token per request; if Google refuses it once the app
       waits a beat and asks again rather than showing him an error he cannot act on */
    let r = await fetch('/api/media/' + encodeURIComponent(id));
    if (r.status === 503){
      await new Promise((res) => setTimeout(res, 900));
      r = await fetch('/api/media/' + encodeURIComponent(id));
    }
    if (!r.ok) throw new Error(r.status === 503 ? 'media-busy' : 'media-' + r.status);
    b = await r.blob();
  } else {
    await Drive.ensureToken();
    const r = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media',
      { headers: { Authorization: 'Bearer ' + Drive.token } });
    if (!r.ok) throw new Error('drive-' + r.status);
    b = await r.blob();
  }
  _driveBlobs.set(id, b);
  return b;
}
let _pdfjs = null;
async function loadPdfJs(){
  if (_pdfjs) return _pdfjs;
  /* the reader's engine ships with the app: a document he owns must not depend on a CDN
     being reachable from his phone. The CDN stays as the second try, never the first. */
  const bases = ['/pdfjs/', 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/'];
  let last = null;
  for (const b of bases){
    try{
      const mod = await import(b + 'pdf.min.mjs');
      mod.GlobalWorkerOptions.workerSrc = b + 'pdf.worker.min.mjs';
      _pdfjs = mod;
      return mod;
    }catch(e){ last = e; }
  }
  throw last || new Error('pdfjs');
}
const pdfState = { doc: null, blob: null, token: 0 };
const lbZ = new Map();          // slide index -> zoom level
let lbPages = [];               // [{mid, page}] : page is 1-based for PDFs, null otherwise

async function loadPdfDoc(blob){
  const pdfjs = await loadPdfJs();
  if (pdfState.doc && pdfState.blob === blob) return pdfState.doc;
  const doc = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
  pdfState.doc = doc; pdfState.blob = blob;
  return doc;
}

function lbSlideEl(i){ return document.querySelector('#lbswipe .lbslide[data-i="' + i + '"]'); }
function lbMediaEl(view){ return view ? view.querySelector('img,canvas,video') : null; }
function lbSwipeEl(){ return document.getElementById('lbswipe'); }

function lbIsPdf(m){ return !!m && (/pdf/i.test(m.mime || '') || /pdf/i.test(m.label || '')); }

/* build the flat page list: a PDF becomes one slide per page */
async function lbBuildPages(){
  const p = findProject(lbPid); if (!p) return;
  const cur = p.media.find(x => x.id === lbList[lbIdx]);
  if (!cur){ lbPages = []; return; }
  if (lbIsPdf(cur)){
    let blob = null;
    try {
      /* cheapest first: this phone, then our own media route (the Worker reaches the owner's
         Drive with its own token, so a signed-in phone reads its own file without any Google
         sign-in), then a browser Drive token if this device happens to hold one */
      if (!blob) blob = await FileCache.get(cur.id);
      if (!blob) blob = await Orig.get(cur.id);
      if (!blob && cur.src) blob = blobOf(cur.src, cur.mime || 'application/pdf');
      if (!blob) { try { blob = await driveBlob(cur.driveId || cur.id); } catch(e){} }
      if (blob && !(await FileCache.get(cur.id))) { try { await FileCache.put(cur.id, blob); } catch(e){} }
      if (!blob) { lbPages = [{ mid: cur.id, page: 1 }]; lbIdx = 0; return; }
      const doc = await loadPdfDoc(blob);
      lbPages = Array.from({ length: doc.numPages }, (_, k) => ({ mid: cur.id, page: k + 1 }));
      lbIdx = 0;
    } catch(e){
      console.warn('pdf open', e && (e.message || e));
      lbPages = [{ mid: cur.id, page: 1 }];
      lbIdx = 0;
    }
    return;
  }
  const list = lbList.map(id => p.media.find(x => x.id === id)).filter(m => m && !lbIsPdf(m));
  lbPages = list.map(m => ({ mid: m.id, page: null }));
  const at = lbPages.findIndex(x => x.mid === cur.id);
  lbIdx = Math.max(0, at);
}

function lbEntry(i){ return lbPages[i]; }
function lbMediaAt(i){
  const e = lbEntry(i); if (!e) return null;
  const p = findProject(lbPid); if (!p) return null;
  return p.media.find(x => x.id === e.mid) || null;
}

/* one zoom path for photos and PDF pages: CSS size for photos, re-render for PDF, pan by translate */
const lbXY = new Map();         // slide index -> {x,y} pan offset in px

function lbRendered(i){
  const slide = lbSlideEl(i); if (!slide) return null;
  const view = slide.querySelector('.lbview'); if (!view) return null;
  const media = lbMediaEl(view); if (!media) return null;
  return { slide, view, media };
}

function lbApplyPan(i){
  const r = lbRendered(i); if (!r) return;
  const xy = lbXY.get(i) || { x: 0, y: 0 };
  const maxX = Math.max(0, (r.media.offsetWidth - r.view.clientWidth) / 2);
  const maxY = Math.max(0, (r.media.offsetHeight - r.view.clientHeight) / 2);
  xy.x = Math.max(-maxX, Math.min(maxX, xy.x));
  xy.y = Math.max(-maxY, Math.min(maxY, xy.y));
  lbXY.set(i, xy);
  r.media.style.transform = 'translate3d(' + Math.round(xy.x) + 'px,' + Math.round(xy.y) + 'px,0)';
}

function lbSetZoom(i, z, focus, rerender){
  const r = lbRendered(i); if (!r) return;
  z = Math.max(1, Math.min(4, z || 1));
  const z0 = lbZ.get(i) || 1;
  const base = r.view._baseW || r.view.clientWidth || 320;
  r.view._baseW = base;
  const xy = lbXY.get(i) || { x: 0, y: 0 };
  if (focus && z !== z0){
    const vr = r.view.getBoundingClientRect();
    const dx = focus.x - (vr.left + vr.width / 2);
    const dy = focus.y - (vr.top + vr.height / 2);
    xy.x = dx - (dx - xy.x) * (z / z0);
    xy.y = dy - (dy - xy.y) * (z / z0);
  }
  if (z <= 1.02){ xy.x = 0; xy.y = 0; }
  lbZ.set(i, z);
  lbXY.set(i, xy);
  const zoomed = z > 1.02;
  if (r.media.tagName !== 'CANVAS'){
    r.media.style.width = zoomed ? Math.round(base * z) + 'px' : '';
    r.media.style.height = 'auto';
  }
  r.media.style.transition = 'none';
  r.view.classList.toggle('z', zoomed);
  const sw = lbSwipeEl();
  if (sw) sw.classList.toggle('zoomed', zoomed);
  lbApplyPan(i);
  if (rerender) paintPdfPage(i, z);
}

async function paintPdfPage(i, z){
  const doc = pdfState.doc; if (!doc) return;
  const e = lbEntry(i); if (!e || !e.page) return;
  const slide = lbSlideEl(i); if (!slide) return;
  const view = slide.querySelector('.lbview'); if (!view) return;
  const stage = document.getElementById('lbstage');
  const cssW = Math.max(240, Math.round((stage ? stage.clientWidth : 360) - 18));
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const zz = Math.max(1, Math.min(4, z || 1));
  const tok = ++pdfState.token;
  try {
    const page = await doc.getPage(e.page);
    if (tok !== pdfState.token) return;
    const base = page.getViewport({ scale: 1 });
    let scale = (cssW / base.width) * dpr * Math.min(zz, 2.6);
    if (base.width * scale > 4600) scale = 4600 / base.width;
    const vp = page.getViewport({ scale });
    const cv = document.createElement('canvas');
    cv.width = Math.floor(vp.width);
    cv.height = Math.floor(vp.height);
    cv.className = 'pdfpage';
    cv.style.width = Math.round(cssW * zz) + 'px';
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    if (tok !== pdfState.token) return;
    /* the first page doubles as the plan's tile in the project grid: drawn once here, kept */
    try {
      if (e.page === 1 && e.mid && typeof _planPoster !== 'undefined' && !_planPoster.has(e.mid)){
        const k = Math.min(1, 420 / Math.max(1, cv.width));
        const small = document.createElement('canvas');
        small.width = Math.max(1, Math.round(cv.width * k));
        small.height = Math.max(1, Math.round(cv.height * k));
        small.getContext('2d').drawImage(cv, 0, 0, small.width, small.height);
        const poster = small.toDataURL('image/jpeg', 0.72);
        _planPoster.set(e.mid, poster);
        /* the same small JPEG goes into the device store the grid already reads, so the tile
           still has its sheet after a reload; one blob per plan, no record and no sync */
        try { Orig.put('planposter:' + e.mid, blobOf(poster, 'image/jpeg')); } catch(err){}
        /* and on the device, where a thumbnail lives, so the grid still shows the sheet after
           a reload without drawing the PDF again */
        small.toBlob(b => { if (b) { try { Orig.put('planposter:' + e.mid, b); } catch(err){} } }, 'image/jpeg', 0.72);
      }
    } catch(err){}
    view.innerHTML = '';
    view.appendChild(cv);
    view._baseW = cssW;
    lbZ.set(i, zz);
    view.classList.toggle('z', zz > 1.02);
    const sw = lbSwipeEl();
    if (sw) sw.classList.toggle('zoomed', zz > 1.02);
    lbApplyPan(i);
  } catch(err){
    console.warn('pdfpage', err && (err.message || err));
    view.innerHTML = '<div class="pdfwait">مش عارف أعرض الصفحة دي</div>';
  }
}

function lbCurrentIndex(){
  const sw = lbSwipeEl(); if (!sw) return lbIdx;
  const box = sw.getBoundingClientRect();
  let best = 0, bd = Infinity;
  [...sw.children].forEach((k, idx) => {
    const r = k.getBoundingClientRect();
    const d = Math.abs(r.left - box.left);
    if (d < bd){ bd = d; best = idx; }
  });
  return best;
}

/* a file name is left-to-right text: inside an RTL line its digits, dots and dashes
   reorder, so «rend1_1080x1350.png-1» came out mangled. An isolate keeps the name as written
   and leaves the Arabic around it alone. */
function bidiName(s){
  const v = String(s == null ? '' : s);
  return /[A-Za-z0-9]/.test(v) ? '\u2066' + v + '\u2069' : v;
}
function lbTitleFor(i){
  const m = lbMediaAt(i); if (!m) return { title: 'مرفق', sub: '' };
  const total = lbPages.length;
  const e = lbEntry(i);
  if (e && e.page){
    return { title: m.label || 'ملف', sub: 'صفحة ' + e.page + ' من ' + total };
  }
  return { title: m.label || 'مرفق', sub: mKind(m.kind).label + (m.sample ? ' · عينة' : '') + (total > 1 ? ' · ' + (i + 1) + '/' + total : '') };
}

function lbSyncChrome(){
  let i = lbCurrentIndex();
  /* while the open jump is still settling, a scroll event from the old position must not
     pull the viewer back to slide one */
  if (Date.now() < lbPinUntil && i !== lbIdx && lbSlideEl(lbIdx)) i = lbIdx;
  lbIdx = i;
  const t = lbTitleFor(i);
  const b = document.querySelector('.lbtitle b');
  const sp = document.querySelector('.lbtitle span');
  if (b) b.textContent = bidiName(t.title);
  if (sp) sp.textContent = t.sub;
  /* the resolution line lives in the header, where nothing can sit on top of it */
  const dimsEl = document.getElementById('lbdims');
  if (dimsEl){
    const h = lbSlideEl(i) && lbSlideEl(i).querySelector('[data-hint]');
    dimsEl.textContent = h ? h.textContent.trim() : '';
  }
  document.querySelectorAll('.lbdots i').forEach((d, k) => d.classList.toggle('on', k === i));
  const prev = document.querySelector('.lbnav .prev'), next = document.querySelector('.lbnav .next');
  if (prev) prev.disabled = i <= 0;
  if (next) next.disabled = i >= lbPages.length - 1;
  const sw = lbSwipeEl();
  if (sw) sw.classList.remove('zoomed');
  const view = lbSlideEl(i) && lbSlideEl(i).querySelector('.lbview');
  if (view) view.classList.toggle('z', (lbZ.get(i) || 1) > 1.02);
  lbHydrateNear(i);
  try { lbLoadOrig(i); } catch(e){}
  /* the neighbour is decoded before the finger gets there, so a swipe lands on real pixels */
  try { const n2 = lbMediaAt(i + 1); if (n2 && isImage(n2)) setTimeout(() => { if (lbOpen && lbMediaAt(i + 1)) lbLoadOrig(i + 1); }, 260); } catch(e){}
}

async function lbHydrateNear(i){
  for (const k of [i, i + 1]){
    const e = lbEntry(k);
    if (!e || !e.page) continue;
    const view = lbSlideEl(k) && lbSlideEl(k).querySelector('.lbview');
    if (view && view.querySelector('canvas')) continue;
    if (view && !view.querySelector('.pdfwait')) view.innerHTML = '<div class="pdfwait">بيفتح الصفحة…</div>';
    await paintPdfPage(k, lbZ.get(k) || 1);
  }
}

function lbSlideHTML(i){
  const e = lbEntry(i); const m = lbMediaAt(i);
  if (!e || !m) return '<div class="lbview"><div class="pdfwait">مفيش حاجة هنا</div></div>';
  if (e.page) return '<div class="lbview"><div class="pdfwait">بيفتح الصفحة…</div></div>';
  if (isVideo(m)){
    const src = m.src && !m.posterOnly ? m.src : '';
    return `<div class="lbview"><video data-mid="${m.id}" src="${src}"${m.poster ? ` poster="${m.poster}"` : ''} controls playsinline preload="metadata" style="max-width:100%;max-height:100%;border-radius:20px"></video></div>
      <div class="drvhint" data-hint="${m.id}"></div>`;
  }
  if (isImage(m)){
    /* the thumbnail is only a placeholder: lbLoadOrig swaps the original bytes in as soon as
       they are decoded. Every element here closes its own tags - an unbalanced slide used to
       swallow the rest of the swipe, so the viewer opened on slide one with a 2/2 counter. */
    const t = thumbOf(m) || m.poster || imgSrc(m.src || '');
    const ph = t ? `src="${t}"` : (m.thumbId ? `data-tid="${m.thumbId}"` : '');
    if (!t && !m.thumbId && !m.driveId) return `<div class="lbview"><div class="missbox">${icon('image', 28)}
        <b>${esc(m.label || 'صورة')}</b>
        <span>الصورة مش على الجهاز</span>
        <button class="btn primary sm" onclick="A.mediaRepairSheet('${lbPid}','${m.id}','')">افتحها أو اربطها</button></div></div>`;
    if (m.thumbId && !t){ try { loadThumbById(m.thumbId); } catch(e){} }
    return `<div class="lbview"><img data-mid="${m.id}" ${ph} alt="${esc(m.label)}"><div class="drvhint" data-hint="${m.id}"></div></div>`;
  }
  return `<div class="lbfile"><span class="fi">${icon('plan',30)}</span><b>${esc(m.label)}</b><span class="muted">${esc(fmtSize(m.size))}</span>
    <div class="row" style="gap:8px;margin-top:16px"><button class="btn primary sm" onclick="A.openFile('${lbPid}','${m.id}')">افتح الملف</button>
    <button class="btn tonal sm" onclick="A.shareFile('${lbPid}','${m.id}')">شارك</button></div></div>`;
}

/* the viewer shows the original, never the copy the app made to save space: Drive first
   (streamed, so a 1.5 GB clip starts without being loaded whole), then the untouched file
   still on the phone, then the compressed copy — and the hint line says which one arrived
   with the pixels the element actually received. */
async function lbLoadOrig(i){
  const m = lbMediaAt(i); if (!m) return;
  const slide = lbSlideEl(i); if (!slide) return;
  const el = slide.querySelector('img,video'); if (!el) return;
  if (el._origState === 'done' || el._origState === 'loading') return;
  const hint = slide.querySelector('[data-hint]');
  const isVid = el.tagName === 'VIDEO';
  const say = t => {
    if (hint) hint.innerHTML = t;
    const dimsEl = document.getElementById('lbdims');
    if (dimsEl && lbCurrentIndex() === i) dimsEl.textContent = (hint ? hint.textContent : '').trim();
  };
  /* the line under the picture is read from the element that is actually on screen, never
     from the record's stored size: if the original has not arrived yet it says so, and if it
     failed it says that and names the size of the copy it is showing */
  say(icon('cloud', 13) + ' بيفتح الأصل…');
  const dims = () => {
    const w = isVid ? el.videoWidth : el.naturalWidth;
    const h = isVid ? el.videoHeight : el.naturalHeight;
    /* left-to-right isolate so 3600×4800 is not reordered inside Arabic text */
    return (w && h) ? '\u2066' + w + '×' + h + '\u2069' : '';
  };
  let touched = false;
  const report = (fromDrive, fromDevice) => {
    const d = dims();
    const tag = fromDrive ? 'الأصلي' : fromDevice ? 'الأصلي من التليفون' : 'نسخة مصغرة';
    say(icon(fromDrive || fromDevice ? 'cloud' : 'image', 13) + ' ' + tag + (d ? ' ' + d : '') +
        (fromDrive || fromDevice ? '' : ' — الأصل مش بيوصل'));
    /* the line stays — it is what tells him he is looking at the full image, not a shrunken
       copy — but the «حدد الأصل» prompt beside it is gone with the rest of that family. */
  };
  const tryURL = url => new Promise(res => {
    el._origState = 'loading'; touched = true;
    const ok = () => { clearTimeout(tm); el._origState = 'done'; res(true); };
    const bad = () => { clearTimeout(tm); el._origState = ''; res(false); };
    /* a source that never fires load must not leave the thumbnail standing as if it were
       the original: after eight seconds the next source gets its turn */
    /* a real phone photo is several megabytes: eight seconds on mobile data gave up and
       dropped to the thumbnail while the original was still coming */
    const tm = setTimeout(() => { if (el._origState === 'loading') bad(); }, 25000);
    el.addEventListener(isVid ? 'loadedmetadata' : 'load', ok, { once: true });
    el.addEventListener('error', bad, { once: true });
    el.src = url;
    if (isVid) el.load();
  });
  /* the server's own copy: every upload since the Worker took over lives in the owner's
     Drive behind /api/media/<id>, and this viewer used to ask for it only on the old
     browser-Drive path — so on a signed-in phone it fell straight through to the compressed
     copy and said «الأصلي مش متاح» over a pixelated image */
  const serverId = [m.driveId, m.serverId, m.id].find(v => typeof v === 'string' && isServerMediaId(v)) || '';
  /* a video is played where it lives. Handing the element the server URL lets the browser
     stream it and seek inside it; pulling the whole file into memory as a blob first is
     what makes a real phone video sit on a black frame. Only a record the server actually
     holds gets that URL: a record still waiting to upload would 404 first. */
  const serverCopy = [m.driveId, m.serverId].find(v => typeof v === 'string' && isServerMediaId(v)) || '';
  if (isVid && serverCopy){
    try { if (await tryURL('/api/media/' + encodeURIComponent(serverCopy))){ report(true, false); return; } } catch(e){}
  }
  if (serverId){
    try {
      const blob = await driveBlob(serverId);
      if (await tryURL(URL.createObjectURL(blob))){ report(true, false); return; }
    } catch(e){}
  }
  if (m.driveId && Drive.connected() && !Drive.mock()){
    try {
      await Drive.ensureToken();
      /* measured on the real account: the ?access_token URL fails to load in an <img>,
         the same request with an Authorization header returns the bytes. So the bytes come
         with the header; only a long clip tries the streaming URL first. */
      const bigClip = isVid && (m.size || 0) > 60 * 1024 * 1024;
      if (bigClip && await tryURL(Drive.mediaURL(m.driveId))){ report(true, false); return; }
      const blob = await driveBlob(m.driveId);
      if (await tryURL(URL.createObjectURL(blob))){ report(true, false); return; }
    } catch(e){}
  }
  try {
    const blob = await Orig.get(m.id);
    if (blob && await tryURL(URL.createObjectURL(blob))){ report(false, true); return; }
  } catch(e){}
  el._origState = 'done';
  if (touched && !isVid && m.src) el.src = imgSrc(m.src || '');
  if (!touched && !m.src && !(m.driveId && Drive.connected())){
    /* nothing here resolves to pixels: say which file it is and let him act */
    A.mediaRepairSheet(lbPid, m.id, m.driveId ? 'الصورة في الدرايف، ومش قادر أوصلها دلوقتي.' : 'الصورة مش على الجهاز.');
    return;
  }
  report(false, false);
}

function renderLb(){
  const p = findProject(lbPid); if (!p) return;
  if (!lbPages.length){ A.closeLightbox(); return; }
  const m = lbMediaAt(lbIdx) || lbMediaAt(0);
  if (!m){ A.closeLightbox(); return; }
  const multi = lbPages.length > 1;
  const t = lbTitleFor(lbIdx);
  const slides = lbPages.map((e, i) => `<div class="lbslide" data-i="${i}">${lbSlideHTML(i)}</div>`).join('');
  const isPdf = lbIsPdf(m);
  lb.innerHTML = `<div class="lbbar">
      <button class="iconbtn plain" onclick="A.closeLightbox()" aria-label="رجوع">${icon('back')}</button>
      <div class="lbtitle"><b dir="auto">${esc(bidiName(t.title))}</b><span>${esc(t.sub)}</span><i class="lbdims" id="lbdims"></i></div>
    </div>
    <div class="lbstage" id="lbstage"><div class="lbswipe" id="lbswipe">${slides}</div></div>
    ${multi ? `<div class="lbnav"><button class="iconbtn prev" onclick="A.lbPrev()" ${lbIdx===0?'disabled style="opacity:.35"':''} aria-label="اللي قبله">${icon('back')}</button>
      <span class="lbdots">${lbPages.map((_,i)=>`<i class="${i===lbIdx?'on':''}" onclick="A.lbGo(${i})"></i>`).join('')}</span>
      <button class="iconbtn next" onclick="A.lbNext()" ${lbIdx===lbPages.length-1?'disabled style="opacity:.35"':''} aria-label="اللي بعده">${icon('fwd')}</button></div>` : ''}
    <div class="lbbot">
      ${isPdf ? `<button class="btn primary" onclick="A.openInReader('${lbPid}','${m.id}')">${icon('upload',17)} افتح في قارئ PDF</button>`
        : isVideo(m) || (!isImage(m) && !isVideo(m)) ? `<button class="btn tonal" onclick="A.shareFile('${lbPid}','${m.id}')" aria-label="شارك">${icon('upload',17)}</button>`
        : `<button class="btn tonal" onclick="A.downloadMedia('${lbPid}','${m.id}')" aria-label="نزّل الصورة بجودتها الكاملة">${icon('download',17)} نزّل</button>`
          + ((findProject(lbPid) || {}).cover === m.id
            ? `<span class="sub" style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px">${icon('check',16)} الغلاف الحالي</span>`
            : `<button class="btn primary" onclick="A.setCover('${lbPid}','${m.id}')">${icon('check',17)} خليه الغلاف</button>`)}
    </div>`;
  const sw = lbSwipeEl();
  if (sw){
    /* the swipe holds slides and nothing else: anything else that ended up inside it is
       moved out, so slide indexes and the page list stay the same list */
    [...sw.children].forEach(k => { if (!k.classList.contains('lbslide')){ try { lb.appendChild(k); } catch(e){} } });
    /* land on the tapped slide and stay there: the jump is repeated across the open frame,
       with snap off while it moves, because a mandatory snap container can pull a scroll
       set in the same task back to where it started */
    lbPinUntil = Date.now() + 500;
    const jump = () => {
      if (!lbOpen || lbSwipeEl() !== sw) return;
      const t = sw.children[lbIdx];
      if (!t){ sw.scrollLeft = 0; return; }
      const box = sw.getBoundingClientRect();
      const want = sw.scrollLeft + (t.getBoundingClientRect().left - box.left);
      const was = sw.style.scrollSnapType;
      sw.style.scrollSnapType = 'none';
      sw.scrollLeft = want;
      void sw.offsetWidth;
      requestAnimationFrame(() => {
        if (!lbOpen || lbSwipeEl() !== sw) return;
        sw.scrollLeft = want;
        requestAnimationFrame(() => { sw.style.scrollSnapType = was || ''; });
      });
    };
    jump();
    setTimeout(jump, 60);
    setTimeout(jump, 240);
    sw.addEventListener('scroll', () => {
      clearTimeout(sw._t);
      sw._t = setTimeout(lbSyncChrome, 70);
    }, { passive: true });
  }
  attachGestures();
  lbHydrateNear(lbIdx);
  try { lbLoadOrig(lbIdx); } catch(e){}
}

function attachGestures(){
  const stage = document.getElementById('lbstage');
  if (!stage || stage._g) return;
  stage._g = true;
  let sx = 0, sy = 0, x0 = 0, y0 = 0, mode = '', lastTap = 0, tapX = 0, tapY = 0;
  let d0 = 0, z0 = 1, mx0 = 0, my0 = 0, lastK = 1, lastXY = { x: 0, y: 0 };
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = t => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });

  stage.addEventListener('touchstart', e => {
    const i = lbCurrentIndex();
    const z = lbZ.get(i) || 1;
    if (e.touches.length === 2){
      mode = 'pinch';
      d0 = dist(e.touches); z0 = z; lastK = 1;
      const m = mid(e.touches);
      const r = lbRendered(i);
      const vr = r ? r.view.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
      mx0 = m.x - (vr.left + vr.width / 2);
      my0 = m.y - (vr.top + vr.height / 2);
      const xy = lbXY.get(i) || { x: 0, y: 0 };
      x0 = xy.x; y0 = xy.y; lastXY = { x: x0, y: y0 };
      return;
    }
    if (e.touches.length !== 1) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    const now = Date.now();
    if (now - lastTap < 340 && Math.hypot(sx - tapX, sy - tapY) < 44){
      lastTap = 0;
      e.preventDefault();
      const sl = lbSlideEl(i);
      const isPdf = !!(sl && sl.querySelector('canvas'));
      const out = z > 1.2;
      lbSetZoom(i, out ? 1 : 2.4, out ? null : { x: sx, y: sy }, isPdf);
      mode = '';
      return;
    }
    lastTap = now; tapX = sx; tapY = sy;
    mode = z > 1.02 ? 'pan' : '';
    const xy = lbXY.get(i) || { x: 0, y: 0 };
    x0 = xy.x; y0 = xy.y;
  }, { passive: false });

  stage.addEventListener('touchmove', e => {
    const i = lbCurrentIndex();
    if (mode === 'pinch' && e.touches.length === 2){
      e.preventDefault();
      const r = lbRendered(i); if (!r) return;
      lastK = Math.max(0.4, Math.min(4 / (z0 || 1), dist(e.touches) / (d0 || 1)));
      const m = mid(e.touches);
      const vr = r.view.getBoundingClientRect();
      const mx = m.x - (vr.left + vr.width / 2), my = m.y - (vr.top + vr.height / 2);
      lastXY = { x: mx - (mx0 - x0) * lastK, y: my - (my0 - y0) * lastK };
      r.media.style.transition = 'none';
      r.media.style.transformOrigin = 'center center';
      r.media.style.transform = 'translate3d(' + Math.round(lastXY.x) + 'px,' + Math.round(lastXY.y) + 'px,0) scale(' + lastK.toFixed(3) + ')';
      return;
    }
    if (mode === 'pan' && e.touches.length === 1){
      e.preventDefault();
      const r = lbRendered(i); if (!r) return;
      lbXY.set(i, { x: x0 + (e.touches[0].clientX - sx), y: y0 + (e.touches[0].clientY - sy) });
      r.media.style.transition = 'none';
      r.media.style.transformOrigin = 'center center';
      r.media.style.transform = 'translate3d(' + Math.round(x0 + (e.touches[0].clientX - sx)) + 'px,' + Math.round(y0 + (e.touches[0].clientY - sy)) + 'px,0)';
    }
  }, { passive: false });

  stage.addEventListener('touchend', e => {
    const i = lbCurrentIndex();
    if (mode === 'pinch'){
      if (e.touches.length >= 2) return;
      const r = lbRendered(i);
      mode = '';
      if (!r) return;
      const z = Math.max(1, Math.min(4, z0 * lastK));
      r.media.style.transform = '';
      lbZ.set(i, z);
      lbXY.set(i, lastXY);
      const sl = lbSlideEl(i);
      const isPdf = !!(sl && sl.querySelector('canvas'));
      lbSetZoom(i, z, null, isPdf);
      return;
    }
    if (mode === 'pan'){ mode = ''; lbApplyPan(i); }
  }, { passive: true });

  stage.addEventListener('dblclick', e => {
    const i = lbCurrentIndex();
    const z = lbZ.get(i) || 1;
    const sl = lbSlideEl(i);
    const isPdf = !!(sl && sl.querySelector('canvas'));
    const out = z > 1.2;
    lbSetZoom(i, out ? 1 : 2.4, out ? null : { x: e.clientX, y: e.clientY }, isPdf);
  });
}

document.addEventListener('keydown', e => {
  if (!lbOpen) return;
  if (e.key === 'ArrowLeft') A.lbNext();
  if (e.key === 'ArrowRight') A.lbPrev();
  if (e.key === 'Escape') A.closeLightbox();
});

/* ---------- router ---------- */
const scrollMem = {};
let curRoute = null;
function routeOf(){ return location.hash.replace(/^#/, '') || '/'; }

const routeCache = new Map();
const USE_ROUTE_CACHE = true;
let hashNav = false;
/* the projects list is NOT cached as DOM any more. It was: coming back from a project
   restored the fragment that had been stored before the covers were in memory, so every
   tile came back empty and nothing asked for the picture again — the covers only reappeared
   after an unrelated repaint. Rebuilding the list is cheap and always reflects what the page
   actually holds. */
const CACHEABLE = h => h !== '/' && h !== '' && (h.indexOf('/studio') === 0 || h.indexOf('/p/') === 0 || h.indexOf('/plan') === 0 || h.indexOf('/settings') === 0 || h.indexOf('/account') === 0 || h.indexOf('/clients') === 0 || h.indexOf('/client/') === 0);
function depthOf(h){
  if (!h || h === '/') return 0;
  if (h.indexOf('/p/') === 0) return 1;
  if (h.indexOf('/studio') === 0) return 1;
  if (h.indexOf('/clients') === 0) return 1;
  if (h.indexOf('/client/') === 0) return 2;
  if (h.indexOf('/plan') === 0) return 1;
  if (h.indexOf('/settings') === 0) return 1;
  if (h.indexOf('/account') === 0) return 2;
  if (h.indexOf('/board') === 0) return 2;
  if (h.indexOf('/post/') === 0) return 3;
  return 1;
}
/* where a screen opens: going deeper (a project from the grid, a post from the planner) always
   starts at the top; only coming back up returns to where he was. Restoring the old offset on
   the way in opened a project he had scrolled before with its back arrow and title cut off. */
function scrollFor(to, from){
  if (depthOf(to) > depthOf(from || '/')) return 0;
  return scrollMem[to] || 0;
}
function animateView(v, from, to){
  if (!v) return;
  const dir = depthOf(to) < depthOf(from) ? 'rt-back' : 'rt-fwd';
  v.classList.remove('rt-fwd','rt-back');
  void v.offsetWidth;
  v.classList.add(dir);
  let tid = 0;
  const done = () => { v.classList.remove('rt-fwd','rt-back'); v.removeEventListener('animationend', done); clearTimeout(tid); };
  v.addEventListener('animationend', done);
  /* animationend never fires if the animation is cancelled (node swapped, tab in the
     background); a transform left on #view would capture the fixed tab bar, so clear it */
  tid = setTimeout(done, 600);
}
function studioSig(){
  try{
    return Studio.items.map(i => i.id).join(',') + '|' + Studio.ratio + '|' + Studio.frame +
      '|' + (Studio.safe ? 1 : 0) + '|' + Studio.out.length + '|' + (Studio.busy ? 1 : 0);
  } catch(e){ return ''; }
}
function cacheKey(h){
  /* the image generation is part of the key: a fragment built while a cover was still
     loading must never be handed back once the picture is held */
  return h + '|' + DBREV + '|' + imgGen() + '|' + pQuery + '|' + mFilter
    + (h.indexOf('/plan') === 0 ? '|' + calY + '-' + calM : '');
}
function render(){
  try { applyPalette(); } catch(e){}
  const bootEl = document.getElementById('boot');
  if (bootEl) bootEl.remove();
  const hash = routeOf();
  /* nothing of his is rendered until the session is up */
  const gated = !(typeof Session !== 'undefined' && Session.canSee());
  /* the read-only bar belongs to the read-only state and nowhere else */
  try { if (!(typeof Session !== 'undefined' && Session.state === 'readonly')) hideReadBar(); } catch(e){}
  const changed = hash !== curRoute;
  /* the scroller is #view, never the document */
  const sc = document.getElementById('view');
  if (curRoute) scrollMem[curRoute] = sc ? sc.scrollTop : 0;
  const v0 = $('#view');
  const key = cacheKey(hash);
  const cached = CACHEABLE(hash) ? routeCache.get(hash) : null;
  if (!gated && USE_ROUTE_CACHE && hashNav && v0 && cached && cached.key === key){
    const frag = document.createDocumentFragment();
    /* the outgoing route is stored under its own cache key; a hand-built key here
       never matched on the way back, so every second hop rebuilt the view */
    while (v0.firstChild) frag.appendChild(v0.firstChild);
    if (curRoute && frag.childNodes.length) routeCache.set(curRoute, { frag, key: cacheKey(curRoute) });
    v0.appendChild(cached.frag);
    routeCache.delete(hash);
    if (!sheetOpen) closeSheet();
    prevPath = hash === '' ? '/' : hash;
    const y = changed ? scrollFor(hash, curRoute) : (v0 ? v0.scrollTop : 0);
    curRoute = hash;
    v0.classList.remove('route');
    if (hash.startsWith('/studio')) requestAnimationFrame(() => { try { studioDrawPreviews(); } catch(e){} });
    if (hash.startsWith('/plan') || hash.startsWith('/board') || hash.startsWith('/post/') || hash.startsWith('/p/')) setTimeout(() => { try { fillPostPreviews(); } catch(e){} try { hydratePostViewer(); } catch(e){} }, 60);
    if (changed) animateView(v0, prevPath, hash);
    try { navPaint(); } catch(e){}
    requestAnimationFrame(() => { if (v0) v0.scrollTop = y; });
    try { if (window.__pillMount) window.__pillMount(); } catch(e){}
    return;
  }
  if (!hashNav) routeCache.clear();
  let html;
  /* a cold load with a valid session must not paint the sign-in screen for a frame and
     then replace it: until the session is known the shell is blank */
  if (gated) html = (typeof Session !== 'undefined' && Session.state === 'booting') ? viewBooting() : viewSignIn();
  else if (hash === '/' || hash === '') html = viewProjects();
  else if (hash.startsWith('/p/')) html = viewProject(hash.slice(3));
  else if (hash.startsWith('/studio')) html = viewStudio();
  else if (hash.startsWith('/clients') && typeof Clients !== 'undefined') html = viewClients();
  else if (hash.startsWith('/client/') && typeof Clients !== 'undefined') html = viewClient(hash.slice(8));
  else if (hash.startsWith('/plan')) html = viewPlan();
  else if (hash.startsWith('/board')) html = viewBoard();
  else if (hash.startsWith('/post/')) html = viewPost(hash.slice(6));
  else if (hash.startsWith('/settings')) html = viewSettings();
  else if (hash.startsWith('/account')) html = viewAccount();
  else html = viewProjects();
  const v = $('#view');
  if (USE_ROUTE_CACHE && v && v.firstChild && curRoute && CACHEABLE(curRoute)){
    const frag = document.createDocumentFragment();
    while (v.firstChild) frag.appendChild(v.firstChild);
    routeCache.set(curRoute, { frag, key: cacheKey(curRoute) });
    while (routeCache.size > 4) routeCache.delete(routeCache.keys().next().value);
  }
  v.innerHTML = html;
  try { if (typeof _snapListPaint === 'function') _snapListPaint(); } catch(e){}
  routeCache.delete(hash);
  if (hash.startsWith('/studio')) requestAnimationFrame(() => { try { studioDrawPreviews(); } catch(e){} });
  if (hash.startsWith('/plan') || hash.startsWith('/board') || hash.startsWith('/post/') || hash.startsWith('/p/')) setTimeout(() => { try { fillPostPreviews(); } catch(e){} try { hydratePostViewer(); } catch(e){} }, 60);
  /* the install hint sits exactly where the post screen's save bar lives */
  if (hash.startsWith('/post/') && window.__removePill) { try { window.__removePill(); } catch(e){} }
  v.classList.remove('route');
  if (changed) animateView(v, curRoute, hash);
  if (!sheetOpen) closeSheet();
  prevPath = hash === '' ? '/' : hash;
  const y = changed ? scrollFor(hash, curRoute) : (v ? v.scrollTop : 0);
  curRoute = hash;
  try { navPaint(); } catch(e){}
  requestAnimationFrame(() => { if (v) v.scrollTop = y; });
  try { if (window.__pillMount) window.__pillMount(); } catch(e){}
}

/* back guard */
let prevPath = '/';
function pushSentinel(){ try { history.pushState({ app:true }, '', location.href); } catch(e){} }
function guardBack(){
  window.addEventListener('popstate', () => {
    /* the studio's crop preview owns its own history entry: its popstate closes the preview
       and must never be forwarded one more step, or back from the preview walks out of the
       studio to whatever route came before it */
    if (window.__cropOpen) return;
    if (lbOpen) { A.closeLightbox(); return; }
    if (sheetOpen) { closeSheet(); return; }
    if (routeOf() !== prevPath) return;
    if (routeOf() !== '/') { try { history.back(); } catch(e){} return; }
    if (Date.now() - lastBackAt < 2200) { try { history.go(-1); } catch(e){} return; }
    lastBackAt = Date.now();
    toast('اضغط رجوع تاني عشان تخرج من التطبيق');
    pushSentinel();
  });
}

window.addEventListener('hashchange', () => { hashNav = true; try { render(); } finally { hashNav = false; } });
/* One full local reset, run once on this device and never again. Everything he made
   locally goes: projects, posts, carousels, media records, the originals store, the PDF
   cache, the upload queue and the tombstones that a later sync could rebuild from. The
   archive copy is written first, so the reset is undoable for seven days. */
async function localResetOnce(){
  if (!DB.settings) DB.settings = {};
  if (DB.settings.localResetV1) return false;
  const at = Date.now();
  const exp = at + 7 * 86400000;
  const meta = { id:'meta-' + at, kind:'meta', at, expiresAt:exp,
    db:JSON.parse(JSON.stringify(DB)), origKeys:[], cached:[], upq:{}, fileCount:0 };
  try { meta.origKeys = await Orig.keys(); } catch(e){ meta.origKeys = []; }
  try { meta.cached = await FileCache.entries(); } catch(e){ meta.cached = []; }
  try { meta.upq = JSON.parse(localStorage.getItem('artdar-upq') || '{}'); } catch(e){ meta.upq = {}; }
  /* The copy is written one item at a time and read back before anything is deleted: a
     phone without room for a second copy keeps its data and the reset waits for later. */
  let copied = 0;
  try {
    await Archive.put(meta);
    for (let i = 0; i < meta.origKeys.length; i++){
      const k = meta.origKeys[i];
      let b = null;
      try { b = await Orig.get(k); } catch(e){ b = null; }
      if (!b) continue;
      await Archive.put({ id:'file-' + at + '-' + i, kind:'file', at, expiresAt:exp, key:k, blob:b });
      copied++;
    }
    const back = (await Archive.all()).filter(r => r && r.at === at && r.kind === 'file');
    if (back.length !== copied) throw new Error('archive short: ' + back.length + '/' + copied);
  } catch(e){
    try {
      const junk = (await Archive.all()).filter(r => r && r.at === at);
      for (const j of junk) await Archive.del(j.id);
    } catch(e2){}
    return false;                       /* nothing deleted: his library is untouched */
  }
  meta.fileCount = copied;
  try { await Archive.put(meta); } catch(e){}
  DB.projects = []; DB.posts = []; DB.carousels = [];
  DB.tombstones = { projects:{}, posts:{}, carousels:{} };
  DB.tombstoneRecs = {}; DB.tombstoneLocalOnly = {};
  DB.sync = { lastSyncAt:0, lastResult:null, pending:false };
  /* the one-time reset must not decide that the intro was already seen: on a fresh install
     that is what made the first-run walk never appear */
  const seenOnb = !!(DB.settings && DB.settings.onboarded);
  DB.settings = { seeded:true, onboarded:seenOnb, demoPurged:1, localResetV1:1, resetAt:at };
  try { localStorage.removeItem('artdar-upq'); } catch(e){}
  save();
  try { await Orig.clearAll(); } catch(e){}
  try { await FileCache.clearAll(); } catch(e){}
  return true;
}

document.addEventListener('DOMContentLoaded', () => {
  try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch(e){}
  const boot = () => {
    render();
    try { storageCatchUp(); } catch(e){}
    setTimeout(() => { try { storageCatchUp(); } catch(e){} }, 400);
    setTimeout(() => { try { storageCatchUp(); } catch(e){} }, 1200);
    /* the intro is for a first run, signed in or not: gating it on a session meant a fresh
       install never saw it and the only route was settings */
    if (!DB.settings.onboarded) renderOnb();
    try { Archive.purgeExpired(); } catch(e){}
  };
  if (DB.settings && DB.settings.localResetV1) boot();
  else localResetOnce().then(boot).catch(boot);
  setTimeout(() => { try { backfillThumbs(); } catch(e){} }, 2500);
  setTimeout(() => { try { hydrateThumbs().then(() => { window.__thumbsGate = false; try { render(); } catch(e){}; }).catch(() => { window.__thumbsGate = false; }); } catch(e){ window.__thumbsGate = false; } }, 120);
  guardBack();
  pushSentinel();
  /* a half-sent upload picks up where it stopped: on boot, when the network comes back,
     and when he comes back to the app */
  setTimeout(() => { try { Up.pump(); } catch(e){} }, 4000);
  /* the storage figures come from the about call, so read them on every boot, not only
     right after a fresh connect */
  setTimeout(() => { try { if (Drive.connected()) Drive.bootstrap().catch(() => {}); } catch(e){} }, 2500);
  /* a device that was signed in before comes back signed out: the token only lives for an
     hour and there is no refresh token yet, so the gate opens and one tap brings it back */
  setTimeout(() => {
    try {
      if (Drive.mock() && Drive.connected()){ Session.state = 'ready'; render(); FirstPass.begin(); }
      else if (typeof Session.boot === 'function'){ Session.boot().catch(() => { Session.state = 'signedout'; render(); }); }
      else { Session.state = window.__NOGATE ? 'ready' : 'signedout'; render(); }
    } catch(e){}
  }, 30);
  window.addEventListener('online', () => { try { Up.pump(); } catch(e){} try { if (ApiWrite.lastError) ApiWrite.push().catch(() => {}); } catch(e){} });
  document.addEventListener('visibilitychange', () => { if (!document.hidden){ try { Up.pump(); } catch(e){} } });
});
window.A = A;

/* ---------- الورشة: helpers ---------- */
A.pdfZoom = function(d){ const i = lbCurrentIndex(); const z = lbZ.get(i) || 1; const sl = lbSlideEl(i); lbSetZoom(i, Math.max(1, Math.min(4, z * (d > 0 ? 1.6 : 1 / 1.6))), null, !!(sl && sl.querySelector('canvas'))); };
A.studioRerender = function(){ try { Studio.persist(); } catch(e){} render(); };
A.studioBuild = function(){ return studioBuild(); };
/* try the pull again from the failure card: the wait has to be able to start over, so the
   flags the skeleton and the card read are cleared first */
A.syncRetry = function(){
  try {
    Sync.pullTimedOut = false; Sync.settled = 0; Sync.done = 0;
    Sync.apiError = ''; Sync.lastError = '';
    if (Sync._watchTimer){ clearTimeout(Sync._watchTimer); Sync._watchTimer = null; }
    const el = document.getElementById('api-strip'); if (el) el.remove();
  } catch(e){}
  try { render(); } catch(e){}
  try { Sync.run().catch(() => {}); } catch(e){}
};
let pickSel = [], pickPid = null, pickAddBusy = false;
A.studioPick = function(pid){
  pickSel = [];
  pickPid = pid || (DB.projects[0] && DB.projects[0].id);
  renderPickSheet();
};
A.pickProject = function(pid){ pickPid = pid; renderPickSheet(); };
A.pickToggle = function(pid, mid){
  const i = pickSel.findIndex(s => s.mid === mid);
  if (i >= 0) pickSel.splice(i, 1); else pickSel.push({ pid, mid });
  renderPickSheet();
};
A.pickAdd = function(){
  const tgt = window.__pickTargetProject;
  if (tgt){
    const p = findProject(tgt);
    window.__pickTargetProject = null;
    if (!p || !pickSel.length){ toast('اختار صورة الأول'); return; }
    let n = 0;
    for (const sel of pickSel){
      const src = DB.projects.find(x => x.id === sel.pid);
      const m = src && (src.media || []).find(x => x.id === sel.mid);
      if (!m) continue;
      p.media = p.media || [];
      if (p.media.some(x => x.id === m.id)) continue;
      p.media.push(Object.assign({}, m));
      n++;
    }
    p.updatedAt = Date.now();
    if (!p.cover && p.media[0]) p.cover = p.media[0].id;
    closeSheet(); save(); render();
    toast(n ? ('اتنسخ ' + n) : 'مفيش جديد');
    return;
  }
  if (!pickSel.length){ toast('اختار صورة أو فيديو الأول'); return; }
  if (pickAddBusy) return;
  pickAddBusy = true;
  lockTaps(800);
  let n = 0;
  for (const sel of pickSel){
    const p = DB.projects.find(x => x.id === sel.pid);
    const m = p && p.media.find(x => x.id === sel.mid);
    if (!m) continue;
    const kind = isVideo(m) ? 'video' : 'image';
    Studio.items.push({
      id: 'st-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      name: m.label || mKind(m.kind).label, kind, url: null,
      thumb: kind === 'video' ? (m.poster || '') : (m.src || ''), m, pid: p.id
    });
    n++;
  }
  closeSheet();
  A.studioRerender();
  pickAddBusy = false;
  toast('اتضاف ' + n);
};
let _pickHydrating = false;
function renderPickSheet(){
  const ps = DB.projects || [];
  if (!ps.length){ openSheet('<div class="sheethead"><div><h3>مفيش مشاريع</h3></div><button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">×</button></div>'); return; }
  const p = ps.find(x => x.id === pickPid) || ps[0];
  pickPid = p.id;
  const ms = p.media.filter(m => !isPdfMedia(m));
  /* a cold sheet has no thumbnail urls yet: fill them and paint once more */
  if (!_pickHydrating && ms.some(m => m.thumbId && !_thumbUrls.has(m.thumbId))){
    _pickHydrating = true;
    hydrateThumbs().then(n => { _pickHydrating = false; if (n) renderPickSheet(); }).catch(() => { _pickHydrating = false; });
  }
  const _prevChips = document.querySelector('#sheet .pchips');
  const _prevScroll = _prevChips ? _prevChips.scrollLeft : 0;
  openSheet(`<div class="sheethead"><div><h3>من مشروع</h3>
      <p class="hint" style="margin-top:6px">دوس على اللي عايزه — تقدر تختار كذا واحد وتنقل بين المشاريع</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
    <div class="pchips">${ps.map(x => `<button class="pchip ${x.id === pickPid ? 'on' : ''}" onclick="A.pickProject('${x.id}')">${esc(x.name)}</button>`).join('')}</div>
    ${ms.length ? `<div class="pgrid">${ms.map(m => {
      const sel = pickSel.some(s => s.mid === m.id);
      /* the same source the projects list uses: a copy in the originals store (thumbId) paints
         first, then the picture this page already holds, then the one request for it. A record
         that lives on the server shows a loading box, never the "no picture" icon. */
      const th = picFor(m);
      const waiting = !th && isImage(m) && !!(m.driveId || m.thumbId);
      return `<button class="ptile ${sel ? 'on' : ''}" onclick="A.pickToggle('${p.id}','${m.id}')">
        ${th ? `<img src="${imgSrc(th)}" alt="" decoding="async">` : waiting ? `<span class="pico imghold" data-mid="${m.id}"></span>` : `<span class="pico">${mKind(m.kind).icon ? icon(mKind(m.kind).icon,20) : ''}</span>`}
        ${isVideo(m) ? `<span class="pvid">${icon('video',13)}</span>` : ''}
        ${sel ? `<span class="ptick">${icon('check',13)}</span>` : ''}
      </button>`;
    }).join('')}</div>` : `<p class="sub pad">مفيش صور أو فيديو في المشروع ده</p>`}
    <div class="btnrow" style="margin-top:12px">
      <button class="btn primary" onclick="A.pickAdd()" ${pickSel.length ? '' : 'disabled style="opacity:.5"'}>إضافة (${pickSel.length})</button>
    </div>`);
  try {
    const _nextChips = document.querySelector('#sheet .pchips');
    if (_nextChips && _prevScroll) _nextChips.scrollLeft = _prevScroll;
  } catch(e){}
}
function isPdfMedia(m){ return (m.mime || '') === 'application/pdf' || m.kind === 'plan'; }
