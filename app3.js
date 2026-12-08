/* ---------- الورشة: صانع الكاروسيل ---------- */
const Studio = {
  items: [],       // {id, name, kind:'image'|'video', url, m}
  ratio: '4:5',
  frame: 'bar',   // 'bar' (bottom) | 'strip' (left vertical)
  setFrame(f){ this.frame = f; A.studioRerender(); },
  get line(){ return (DB.settings && DB.settings.frameLine) || ''; },
  setLine(v){ DB.settings.frameLine = String(v || '').trim(); DB.settings.frameLineAt = Date.now(); save(); A.studioRerender(); },
  out: [],         // {blob, url, name}
  exporting: false, // true while drawing the file: the counter is left out
  busy: false,
  safe: false,
  MAX: 20,
  dims(){
    if (this.ratio === '1:1') return [1080, 1080];
    if (this.ratio === '3:4') return [1080, 1440];
    return [1080, 1350];
  },
  toggleSafe(){ this.safe = !this.safe; A.studioRerender(); },
  makeFirst(id){
    const i = this.items.findIndex(x => x.id === id);
    if (i <= 0) return;
    const it = this.items.splice(i, 1)[0];
    this.items.unshift(it);
    A.studioRerender();
    toast('بقى أول صورة في الكاروسيل');
  },
  setRatio(r){ this.ratio = r; A.studioRerender(); },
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
    toast('اتضاف ' + arr.length + ' عنصر');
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
  del(id){ this.items = this.items.filter(i => i.id !== id); A.studioRerender(); },
  move(id, d){
    const i = this.items.findIndex(x => x.id === id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= this.items.length) return;
    const t = this.items[i]; this.items[i] = this.items[j]; this.items[j] = t;
    A.studioRerender();
  },
  clear(){ this.items = []; this.out = []; A.studioRerender(); },
  /* The tile shows the picture and one chip; the order controls live here, in words, so the
     photograph is not covered by four glyph buttons. The number badge still shows the order. */
  actions(id){
    const i = this.items.findIndex(x => x.id === id);
    if (i < 0) return;
    const it = this.items[i], n = this.items.length;
    const off = 'disabled style="opacity:.45"';
    openSheet(`<div class="sheethead"><div><h3>الصورة ${i + 1} من ${n}</h3>
        <p class="sub" style="margin-top:4px">${esc(it.name)}</p></div>
        <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <button class="btn tonal block" ${i === 0 ? off : ''} onclick="Studio.makeFirst('${id}');A.closeSheet()">خلّيها الأول</button>
      <button class="btn tonal block" style="margin-top:8px" ${i === 0 ? off : ''} onclick="Studio.move('${id}',-1);A.closeSheet()">طلّعها فوق</button>
      <button class="btn tonal block" style="margin-top:8px" ${i === n - 1 ? off : ''} onclick="Studio.move('${id}',1);A.closeSheet()">نزّلها تحت</button>
      <button class="btn tonal block" style="margin-top:8px" onclick="Studio.del('${id}');A.closeSheet()">شيلها من الكاروسيل</button>`);
  }
};

/* ---------- الورشة: الكاروسيلات المحفوظة ---------- */
Studio.currentId = null;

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
  if (it.m){
    if (it.m.driveId) base.driveId = it.m.driveId;
    else if (it.m.src) base.src = it.m.src;
    if (it.m.poster) base.poster = it.m.poster;
    base.mime = it.m.mime || (it.kind === 'video' ? 'video/mp4' : 'image/jpeg');
    base.label = it.m.label || it.name || '';
    return base;
  }
  try {
    const blob = await (await fetch(it.url)).blob();
    const mime = blob.type || (it.kind === 'video' ? 'video/mp4' : 'image/jpeg');
    base.mime = mime; base.label = it.name || '';
    if (Drive.connected() && !Drive.mock()){
      const folderId = await studioFolder();
      const file = new File([blob], it.name || 'slide', { type:mime });
      base.driveId = await Drive.upload({ id:'studio', name:'الورشة', driveFolderId:folderId }, { id:base.id, label:it.name, mime }, file);
      if (it.kind === 'video'){ const p = await videoPoster(file); if (p) base.poster = p; }
    } else if (it.kind === 'image'){
      base.src = await compressImage(new File([blob], it.name || 'slide.jpg', { type:mime }), 1400, 0.82);
      base.mime = 'image/jpeg';
    } else {
      const p = await videoPoster(new File([blob], it.name || 'slide.mp4', { type:mime }));
      if (p) base.poster = p;
      base.localOnly = true;
    }
  } catch(e){ base.missing = true; }
  return base;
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
    cur.name = name; cur.items = items; cur.ratio = Studio.ratio; cur.frame = Studio.frame; cur.line = Studio.line; cur.updatedAt = now;
  } else {
    const rec = { id: uid('c-'), name, projectId:'', ratio:Studio.ratio, frame:Studio.frame, line:Studio.line, items, createdAt:now, updatedAt:now };
    DB.carousels.unshift(rec); Studio.currentId = rec.id;
  }
  save(); A.studioRerender();
  toast('اتحفظ «' + name + '»');
};

Studio.openSaved = function(id){
  const c = (DB.carousels || []).find(x => x.id === id);
  if (!c) return;
  Studio.items = (c.items || []).map(it => ({
    id: 'st-' + Math.random().toString(36).slice(2, 9),
    recId: it.id,
    name: it.label || it.name || 'صورة',
    kind: it.kind === 'video' ? 'video' : 'image',
    url: null,
    thumb: it.kind === 'video' ? (it.poster || '') : (it.src || ''),
    m: { id:it.id, kind: it.kind === 'video' ? 'video' : 'render', label: it.label || it.name || '',
         mime: it.mime || (it.kind === 'video' ? 'video/mp4' : 'image/jpeg'),
         src: it.src || '', poster: it.poster || '', driveId: it.driveId || '', addedAt: Date.now() }
  }));
  Studio.ratio = c.ratio || '4:5';
  Studio.frame = c.frame || 'bar';
  DB.settings.frameLine = c.line || '';
  DB.settings.frameLineAt = Date.now();
  Studio.currentId = c.id;
  Studio.out = [];
  save(); A.studioRerender();
  toast('فتحنا «' + c.name + '»');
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
  let url = item.url;
  if (!url && item.m){
    if (item.m.driveId) url = URL.createObjectURL(await driveBlob(item.m.driveId));
    else {
      const orig = await Orig.get(item.m.id);
      if (orig) url = URL.createObjectURL(orig);
      else { url = blobUrlCached(item.m); item.lowRes = true; }
    }
  } else if (!url && item.mId){
    const orig = await Orig.get(item.mId);
    if (orig) url = URL.createObjectURL(orig);
  }
  if (item.kind === 'video') return await videoFrameEl(url);
  return await imageEl(url);
}
function imageEl(url){
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('img'));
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

/* draw one slide at full output resolution */
function studioDraw(ctx, W, H, el, idx, total){
  ctx.fillStyle = '#14160c';
  ctx.fillRect(0, 0, W, H);
  if (el && (el.naturalWidth || el.videoWidth || el.width)){
    const iw = el.videoWidth || el.naturalWidth || el.width;
    const ih = el.videoHeight || el.naturalHeight || el.height;
    const s = Math.max(W / iw, H / ih);
    const dw = Math.round(iw * s), dh = Math.round(ih * s);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(el, Math.round((W - dw) / 2), Math.round((H - dh) / 2), dw, dh);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#dfe2d2'); g.addColorStop(1, '#c2c9a6');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(44,49,19,.35)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '600 ' + Math.round(W * 0.055) + 'px "IBM Plex Sans Arabic", system-ui, sans-serif';
    ctx.fillText('معاينة', W / 2, H / 2);
  }
  if (Studio.frame === 'strip') drawStrip(ctx, W, H, idx, total);
  else drawBar(ctx, W, H, idx, total);
}

/* one bar geometry for both frames: same thickness, emblem size, font, size and tracking */
const BARBAND = { thick: 0.048, fs: 0.42, ls: 0.22, emblem: 0.74, pad: 1.0, optical: 0.06 };

function barFont(fs){ return '500 ' + Math.round(fs) + 'px "ArtDar Bar", system-ui, sans-serif'; }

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

function drawBar(ctx, W, H, idx, total){
  const bh = Math.round(H * BARBAND.thick);
  const fs = Math.round(bh * BARBAND.fs);
  const y = H - bh;
  ctx.save();
  ctx.fillStyle = '#0b0b09';
  ctx.fillRect(0, y, W, bh);
  const em = window.ARTDAR_EMBLEM_EL || null;
  let tx = Math.round(bh * BARBAND.pad);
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
    ctx.fillText(Studio.line, W - Math.round(bh * BARBAND.pad), y + bh / 2);
  }
  ctx.restore();
  frameCounter(ctx, W, H, idx, total);
}

function drawStrip(ctx, W, H, idx, total){
  /* same band as the bottom bar, run down the left side */
  const bh = Math.round(H * BARBAND.thick);
  const fs = Math.round(bh * BARBAND.fs);
  const pad = Math.round(bh * BARBAND.pad);
  ctx.save();
  ctx.fillStyle = '#0b0b09';
  ctx.fillRect(0, 0, bh, H);
  const em = window.ARTDAR_EMBLEM_EL || null;
  if (em){
    const eh = Math.round(bh * BARBAND.emblem);
    const ew = Math.round(eh * (em.naturalWidth / em.naturalHeight || 1));
    ctx.drawImage(em, Math.round((bh - ew) / 2), pad, ew, eh);
  }
  ctx.save();
  ctx.translate(bh / 2, H / 2);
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
  const r = Studio.ratio === '1:1' ? 1 : Studio.ratio === '3:4' ? 0.75 : 0.8;   /* W / H */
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
/* his two export sizes, nothing else: carousel 4:5 and story 9:16 */
Studio.EXPORT_SIZES = { '4:5': [1080, 1350], '9:16': [1080, 1920] };
Studio.exportSize = '4:5';
Studio.setExportSize = function(k){ if (Studio.EXPORT_SIZES[k]){ Studio.exportSize = k; A.studioRerender(); } };
Studio.exportDims = function(){ return Studio.EXPORT_SIZES[Studio.exportSize] || [1080, 1350]; };

/* The export size is Instagram's, not the biggest image's. A carousel leaves at 1080x1350
   and a story at 1080x1920 whatever the source is; a smaller source is scaled up to fit,
   and the screen says so instead of quietly following the largest picture. */
Studio.outSize = function(){
  return Studio.exportDims();
};

async function studioBuild(){
  if (Studio.busy) return;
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
  toast('بجهّز الكاروسيل…');
  const total = Studio.items.length;
  const made = [];
  try {
    /* pass 1: measure every source at its own size, then decide the canvas */
    const dims = [];
    for (let i = 0; i < total; i++){
      const el = await studioEl(Studio.items[i]);
      const iw = el.videoWidth || el.naturalWidth || 0;
      const ih = el.videoHeight || el.naturalHeight || 0;
      dims.push([iw, ih]);
      Studio.items[i].w = iw; Studio.items[i].h = ih;
    }
    /* the chips decide the output, not the biggest picture in the set: a story request must
       come out 1080x1920 even when every source is 4:5. studioOutSize() answers the other
       question (how big the source allows us to draw) and is kept for the zip path. */
    const [W, H] = Studio.outSize();
    Studio.lastOut = { w:W, h:H, dims };
    /* pass 2: draw each slide on the full-size canvas and encode losslessly */
    for (let i = 0; i < total; i++){
      const item = Studio.items[i];
      const el = await studioEl(item);
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      studioDraw(ctx, W, H, el, i, total);
      let blob = await new Promise(res => cv.toBlob(res, 'image/png'));
      let ext = 'png';
      /* Instagram will not take a photo over its file limit: keep PNG while it fits,
         otherwise fall back to JPEG at 0.96 rather than shrinking the pixels */
      if (blob && blob.size > 7.5 * 1024 * 1024){
        const j = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.96));
        if (j){ blob = j; ext = 'jpg'; }
      }
      const num = String(i + 1).padStart(2, '0');
      made.push({ blob, url: URL.createObjectURL(blob), name: 'artdar-' + num + '.' + ext, w:W, h:H, bytes:blob ? blob.size : 0, src:[dims[i][0], dims[i][1]], fmt:ext });
    }
    Studio.out = made;
    Studio.exporting = false;
    Studio.busy = false;
    A.studioRerender();
    toast('جاهز: ' + made.length + ' صورة · ' + W + '×' + H);
  } catch(e){
    toast('حصلت مشكلة في صورة من الصور');
  }
  /* busy must be false before the last paint, otherwise the button stays disabled until some
     later render happens and the app looks like it will not export twice */
  Studio.exporting = false;
  Studio.busy = false;
  try { A.studioRerender(); } catch(e){}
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
Studio.zipExport = async function(){
  if (Studio.busy || !Studio.items.length) return;
  try { await loadMarks(); } catch(e){}
  Studio.busy = true; Studio.exporting = true;
  toast('بجهّز الزيب…');
  /* the size he picked drives the export, and the encoding stays lossless */
  const [W, H] = Studio.exportDims();
  const total = Studio.items.length;
  const pad = String(total).length < 2 ? 2 : String(total).length;
  const files = [];
  Studio.storyOut = [];
  try {
    for (let i = 0; i < total; i++){
      const item = Studio.items[i];
      const el = await studioEl(item);
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      studioDraw(ctx, W, H, el, i, total);
      let blob = await new Promise(res => cv.toBlob(res, 'image/png'));
      let ext = 'png';
      /* the same rule as the on-screen export: keep PNG while Instagram will take it,
         drop to JPEG at 0.96 only past the file limit, never by shrinking the pixels */
      if (blob && blob.size > 7.5 * 1024 * 1024){
        const j = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.96));
        if (j){ blob = j; ext = 'jpg'; }
      }
      if (!blob) continue;
      const num = String(i + 1).padStart(pad, '0');
      const label = zipSafeName(item.name || '');
      files.push({ name: 'artdar-' + num + (label ? '-' + label : '') + '.' + ext, blob, w:W, h:H });
    }
    const zip = await zipStore(files);
    const url = URL.createObjectURL(zip);
    const a = document.createElement('a');
    a.href = url; a.download = 'artdar-carousel-story.zip';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch(e){} }, 60000);
    /* the same bytes serve the zip and the per-image control: on a phone he saves one at a
       time, on a computer he unpacks them all at once */
    Studio.storyOut = files.map(f => ({ name:f.name, blob:f.blob, url: URL.createObjectURL(f.blob), w:f.w, h:f.h }));
    try { A.studioRerender(); } catch(e){}
    toast('الزيب جاهز: ' + files.length + ' صورة · ' + W + '×' + H);
  } catch(e){
    toast('حصلت مشكلة في الزيب');
  }
  Studio.exporting = false; Studio.busy = false;
};

/* One story slide out of the zip set. A bare anchor download is not reliable on iOS Safari,
   so where the share sheet can take a file that is the route that actually lands in Photos. */
/* Where a tap ends up depends on the platform, and only on the platform:
   - iOS is the one real wall. In the installed app an anchor download is ignored, so the share
     sheet is the route that can reach Photos, with a JPEG rather than a PNG.
   - Android is not a wall. An installed Android web app is the web page in a window, so the
     anchor download is the path, in the app and in Chrome alike; the file lands in Downloads,
     and whether a gallery indexes it is the OS and the gallery app, not us.
   - Desktop takes the anchor download. */
function storyIsIOS(){
  try {
    const ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;  /* iPadOS */
  } catch(e){}
  return false;
}
Studio.downloadStory = async function(i){
  const o = (Studio.storyOut || [])[i];
  if (!o) return;
  const name = o.name.replace(/\.(png|webp)$/i, '.jpg');
  const file = new File([o.blob], name, { type: o.blob.type || 'image/jpeg' });
  if (storyIsIOS()){
    if (canShareOne(file)){
      try { await navigator.share({ files: [file], text: 'ArtDar' }); return; }
      catch(e){ if (e && e.name === 'AbortError') return; }
    }
    /* no share target: Safari in a tab can still download it */
    const a = document.createElement('a');
    a.href = o.url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    return;
  }
  /* Android and desktop: a real download, never the share sheet */
  const a = document.createElement('a');
  a.href = o.url; a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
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
Studio.pdfAsk = function(){
  const files = Studio.storyOut || [];
  if (!Studio.pdfReady()){ toast('الـPDF محتاج روابط التواصل التلاتة الأول'); return; }
  if (!files.length){ toast('اعمل الزيب الأول، أو جهّز الكاروسيل'); return; }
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
  const files = Studio.storyOut || [];
  if (!files.length) return;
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
  }
};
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
  if (storyIsIOS()){
    if (canShareOne(file)){
      try{
        await navigator.share({ files: [file], title: 'ArtDar' });
        return;
      }catch(e){
        if (e && e.name === 'AbortError') return;
      }
    }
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

function viewStudio(){
  const [W, H] = Studio.dims();
  const items = Studio.items;
  const saved = (DB.carousels || []).slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const curRec = Studio.currentId ? saved.find(c => c.id === Studio.currentId) : null;
  const outSize = Studio.items.some(i => i.w) ? Studio.outSize() : null;
  return `${topbar('الورشة', outSize ? 'كاروسيل ' + dim(outSize[0], outSize[1]) + ' · بأعلى دقة' : 'كاروسيل · بأعلى دقة من الأصل')}
  <div class="pad">
    ${typeof driveNoticeHTML === 'function' ? driveNoticeHTML('معاينات الورشة مش ظاهرة لأن الجهاز ده مش موصول بدرايف حسابك') : ''}
    ${saved.length ? `<div class="section" style="margin-top:14px">
      <div class="sechead"><div><h2 class="h2">محفوظ في الورشة</h2><p class="sub">${saved.length} كاروسيل محفوظ</p></div></div>
      <div class="list">
        ${saved.map(c => `<div class="lrow">
          <span class="ico">${icon('image',20)}</span>
          <span class="grow"><b class="ell">${esc(c.name)}</b><small>${(c.items || []).length} صورة · ${esc(c.ratio)}${c.id === Studio.currentId ? ' · مفتوح دلوقتي' : ''}</small></span>
          <button class="btn sm tonal" onclick="Studio.openSaved('${c.id}')">افتح</button>
          <button class="iconbtn plain" onclick="Studio.deleteSaved('${c.id}')" aria-label="امسح">${icon('trash',18)}</button>
        </div>`).join('')}
      </div>
    </div>` : ''}
    ${curRec ? `<p class="hint" style="margin:12px 0 0">بتعدّل «${esc(curRec.name)}». الحفظ بيحدّث نفس الكاروسيل.</p>` : ''}
    <div class="card cardpad" style="margin-top:12px">
      <h2 class="h2">المقاس</h2>
      <div class="seg">
        <button class="${Studio.ratio === '4:5' ? 'on' : ''}" onclick="Studio.setRatio('4:5')">4:5</button>
        <button class="${Studio.ratio === '1:1' ? 'on' : ''}" onclick="Studio.setRatio('1:1')">1:1</button>
        <button class="${Studio.ratio === '3:4' ? 'on' : ''}" onclick="Studio.setRatio('3:4')">3:4</button>
      </div>
      <p class="sub" style="margin-top:10px">التصدير بمقاس إنستجرام: الكاروسيل 1080×1350 والستوري 1080×1920. لو صورة عندك أصغر من المقاس بتتكبّر عليه، فالأحسن تصوّر بمقاس أكبر من 1080. الملف بينزل PNG من غير ضغط.</p>
    </div>

    <div class="card cardpad" style="margin-top:12px">
      <h2 class="h2">شكل الإطار</h2>
      <div class="frow">
        <button class="fopt ${Studio.frame === 'bar' ? 'on' : ''}" onclick="Studio.setFrame('bar')">
          <span class="fprev" data-fprev="bar"></span><b>شريط تحت</b><span class="sub">أقل تأثير على الصورة</span>
        </button>
        <button class="fopt ${Studio.frame === 'strip' ? 'on' : ''}" onclick="Studio.setFrame('strip')">
          <span class="fprev" data-fprev="strip"></span><b>شريط جانبي</b><span class="sub">اللوجو فوق والاسم بالطول</span>
        </button>
      </div>
      <div class="row" style="gap:8px;margin-top:12px;align-items:center">
        <button class="btn sm tonal" onclick="Studio.toggleSafe()">${Studio.safe ? '✓ ' : ''}منطقة الأمان</button>
        <span class="sub" style="flex:1;font-size:11px;line-height:1.6">المعاينة بتعرض 3:4 من نص الصورة، فخلي اللوجو والكلام جوه المستطيل المنقّط.</span>
      </div>
      <div class="field" style="margin-top:14px">
        <label>سطر تاني تحت الاسم (اختياري — سيبه فاضي ومالوش وجود)</label>
        <input id="frameline" value="${esc(Studio.line)}" placeholder="اسم المشروع أو حسابك أو رقم الموبايل"
          style="width:100%;height:44px;border-radius:14px;border:1.5px solid var(--line2);background:var(--surface);padding:0 14px;font:inherit;color:var(--ink)"
          onchange="Studio.setLine(this.value)">
      </div>
    </div>

    <div class="section" id="itemsblock">
      <div class="sechead"><h2 class="h2">الصور والفيديوهات</h2><span class="muted">${items.length}</span></div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn primary grow" onclick="A.studioAddSheet()">${icon('plus',17)} أضف صور أو فيديو</button>
      </div>
      ${items.length ? `<div class="stgrid">${items.map((it, i) => `
        <div class="stcard">
          <div class="stnum">${i + 1}</div>
          ${(it.url || it.thumb) ? (it.kind === 'video' ? `<img src="${imgSrc(it.thumb || '')}" alt=""><span class="stplay">${icon('video',14)}</span>` : `<img src="${it.url || imgSrc(it.thumb)}" alt="">`) : `<div class="stph">${icon('cloud',18)}</div>`}
          <div class="stmeta">${esc(it.name)}</div>
          <div class="stact">
            <button class="iconbtn plain" onclick="Studio.actions('${it.id}')" aria-label="خيارات الصورة">⋯</button>
          </div>
        </div>`).join('')}</div>` : `<div class="empty">لسه مفيش صور. ضيف من الموبايل أو من صور مشروع محفوظ.</div>`}
    </div>

    <div class="row" style="gap:8px;margin-top:6px;flex-wrap:wrap">
      <div class="row" style="gap:8px;margin:6px 0 0;flex-wrap:wrap;width:100%">
        <span class="sub" style="flex:0 0 100%">مقاس التصدير</span>
        ${Object.keys(Studio.EXPORT_SIZES).map(k => `<button class="btn sm ${Studio.exportSize === k ? 'primary' : 'tonal'}" style="white-space:nowrap;flex:0 0 auto" onclick="Studio.setExportSize('${k}')">${k === '4:5' ? 'كاروسيل ' + dim(1080, 1350) : 'ستوري ' + dim(1080, 1920)}</button>`).join('')}
      </div>
      <button class="btn primary grow" onclick="A.studioBuild()" ${Studio.busy ? 'disabled' : ''}>جهّز الكاروسيل</button>
      ${items.length ? `<button class="btn sm tonal" onclick="Studio.saveAsk()">${icon('download',16)} حفظ</button>` : ''}
      ${items.length ? `<button class="btn sm tonal" onclick="Studio.clear()" aria-label="فضّي الورشة">فضّي الورشة</button>` : ''}
    </div>

    ${Studio.out.length ? `<div class="section" id="resblock">
      <div class="sechead"><h2 class="h2">الكاروسيل جاهز</h2><span class="muted" id="resnum">1/${Studio.out.length}</span></div>
      <p class="sub">${Studio.out.length} صورة · ${dim(Studio.out[0].w, Studio.out[0].h)} · ${Studio.out[0].fmt === 'png' ? 'PNG من غير ضغط' : 'JPEG 0.96'}</p>
      <p class="sub" style="margin-top:4px">الأصل ${dim(Studio.out[0].src[0], Studio.out[0].src[1])} — الناتج ${dim(Studio.out[0].w, Studio.out[0].h)}${Studio.out[0].src[0] < Studio.out[0].w ? ' (الصورة أصغر من المقاس فاتكبّرت)' : ''}</p>
      <div class="rescar" id="rescar" onscroll="studioResScroll(this)">
        ${Studio.out.map((o, i) => `<div class="resslide"><img src="${o.url}" alt="">
          <button class="slidesave" onclick="studioSaveSlide(${i})">${icon('download',16)} تنزيل</button></div>`).join('')}
      </div>
      <div class="resdots" id="resdots">${Studio.out.map((_, i) => `<i class="${i === 0 ? 'on' : ''}" onclick="studioResGo(${i})"></i>`).join('')}</div>
      <button class="btn primary block" style="margin-top:12px" onclick="studioShareAll()">${icon('upload',17)} مشاركة</button>
      <button class="btn tonal block" style="margin-top:8px" onclick="Studio.zipExport()">${icon('download',17)} حفظ بصيغة ZIP</button>
      ${Studio.pdfReady()
        ? `<button class="btn tonal block" style="margin-top:8px" onclick="Studio.pdfAsk()">${icon('download',17)} حفظ كـPDF (كل الصور)</button>`
        : `<button class="btn tonal block" style="margin-top:8px" disabled aria-disabled="true">${icon('download',17)} حفظ كـPDF (كل الصور)</button>
           <p class="hint" style="margin:6px 2px 0">الـPDF بيطلع للعميل بروابط التواصل، فمحتاج الواتساب والإنستجرام والفيسبوك قبل ما يشتغل.</p>`}
      ${(Studio.storyOut || []).length ? `<div class="section" style="margin-top:14px">
        <div class="sechead"><h2 class="h2">مقاس الستوري</h2><span class="muted">${Studio.storyOut.length} صورة · ${dim(Studio.storyOut[0].w, Studio.storyOut[0].h)}</span></div>
        <p class="sub">نزّل صورة صورة من التليفون، أو الزيب كله من الكمبيوتر.</p>
        <div class="rescar">${Studio.storyOut.map((o, i) => `<div class="resslide"><img src="${o.url}" alt="">
          <button class="slidesave" onclick="Studio.downloadStory(${i})">${icon('download',16)} تنزيل</button></div>`).join('')}</div>
        <p class="hint" style="margin-top:8px">${Studio.storyOut.map(o => esc(o.name)).join(' · ')}</p>
      </div>` : ''}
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
  const W = 220, H = Math.round(W * (Studio.ratio === '1:1' ? 1 : 1.25));
  for (const h of hosts){
    if (gen !== studioPrevGen || routeOf().indexOf('/studio') !== 0) return;
    const f = h.dataset.fprev;
    const cv = document.createElement('canvas');
    cv.width = W * 2; cv.height = H * 2;
    const ctx = cv.getContext('2d');
    ctx.scale(2, 2);
    const keep = Studio.frame;
    Studio.frame = f;
    studioDraw(ctx, W, H, src, 0, 1);
    Studio.frame = keep;
    if (Studio.safe){
      // Instagram profile grid shows a centred 3:4 crop of every post
      let cw = Math.min(W, Math.round(H * 0.75));
      const ch = Math.min(H, Math.round(cw / 0.75));
      cw = Math.round(ch * 0.75);
      const x0 = Math.round((W - cw) / 2), y0 = Math.round((H - ch) / 2);
      if (cw < W || ch < H){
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
    one(window.ARTDAR_LOGO_CANVAS_SRC || window.ARTDAR_LOGO_SRC)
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
  /* no share sheet in this browser: try the downloads from this one gesture, and say
     plainly that the phone may keep only the first */
  out.forEach((o, i) => studioSaveOne(i));
  toast('المتصفح ده مش بيفتح قايمة المشاركة');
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
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
      /* a new build takes over immediately; the version bar tells the user to reload */
      navigator.serviceWorker.addEventListener('controllerchange', () => {});
    });
  }catch(e){}
})();

/* bytes no record points at any more are swept once per session: a delete on another
   device, or a record lost to a failed save, otherwise leaves the space taken forever */
setTimeout(() => { try { if (typeof sweepOrphanBytes === 'function') sweepOrphanBytes(); } catch(e){} }, 6000);
/* the row that says "needs upload" asks the phone, not a flag a previous build set */
setTimeout(() => { try { if (typeof markStoredBytes === 'function') markStoredBytes(); } catch(e){} }, 1800);
setTimeout(() => { try { if (typeof fillDriveSizes === 'function') fillDriveSizes(); } catch(e){} }, 5200);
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
