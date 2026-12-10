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
      if (cur.driveId) blob = await driveBlob(cur.driveId);
      else if (cur.src) blob = blobOf(cur.src, cur.mime);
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

/* one zoom path for photos and PDF pages: CSS width for photos, re-render for PDF */
function lbSetZoom(i, z, focus, rerender){
  const slide = lbSlideEl(i); if (!slide) return;
  const view = slide.querySelector('.lbview'); if (!view) return;
  const media = lbMediaEl(view);
  z = Math.max(1, Math.min(4, z || 1));
  const prev = lbZ.get(i) || 1;
  let base = view._baseW;
  if (!base && media){
    base = Math.round(media.getBoundingClientRect().width / (prev > 1.02 ? prev : 1)) || view.clientWidth;
  }
  base = base || view.clientWidth || 320;
  view._baseW = base;
  lbZ.set(i, z);
  const zoomed = z > 1.02;
  if (media && media.tagName !== 'CANVAS'){
    media.style.width = zoomed ? Math.round(base * z) + 'px' : '';
    media.style.height = 'auto';
  }
  view.classList.toggle('z', zoomed);
  const sw = lbSwipeEl();
  if (sw) sw.classList.toggle('zoomed', zoomed);
  if (!zoomed){
    view.scrollLeft = 0; view.scrollTop = 0;
  } else if (focus){
    const r = view.getBoundingClientRect();
    const fx = (focus.x - r.left) / Math.max(1, r.width);
    const fy = (focus.y - r.top) / Math.max(1, r.height);
    requestAnimationFrame(() => {
      view.scrollLeft = Math.max(0, base * z * fx - r.width / 2);
      view.scrollTop = Math.max(0, base * z * fy - r.height / 2);
    });
  }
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
    view.innerHTML = '';
    view.appendChild(cv);
    view._baseW = cssW;
    lbZ.set(i, zz);
    view.classList.toggle('z', zz > 1.02);
    const sw = lbSwipeEl();
    if (sw) sw.classList.toggle('zoomed', zz > 1.02);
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
  const i = lbCurrentIndex();
  lbIdx = i;
  const t = lbTitleFor(i);
  const b = document.querySelector('.lbtitle b');
  const sp = document.querySelector('.lbtitle span');
  if (b) b.textContent = t.title;
  if (sp) sp.textContent = t.sub;
  document.querySelectorAll('.lbdots i').forEach((d, k) => d.classList.toggle('on', k === i));
  const prev = document.querySelector('.lbnav .prev'), next = document.querySelector('.lbnav .next');
  if (prev) prev.disabled = i <= 0;
  if (next) next.disabled = i >= lbPages.length - 1;
  const sw = lbSwipeEl();
  if (sw) sw.classList.remove('zoomed');
  const view = lbSlideEl(i) && lbSlideEl(i).querySelector('.lbview');
  if (view) view.classList.toggle('z', (lbZ.get(i) || 1) > 1.02);
  lbHydrateNear(i);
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
    return `<div class="lbview"><video src="${m.src && !m.posterOnly ? m.src : ''}"${m.poster ? ` poster="${m.poster}"` : ''} controls playsinline style="max-width:100%;max-height:100%;border-radius:20px"></video></div>
      ${m.driveId ? `<div class="drvhint">${icon('cloud',13)} الأصلي من الدرايف${m.posterOnly ? ' — بيتم تحميله دلوقتي…' : ''}</div>` : ''}`;
  }
  if (isImage(m)){
    return `<div class="lbview"><img src="${m.src || m.thumb || ''}" alt="${esc(m.label)}"></div>
      ${m.driveId ? `<div class="drvhint">${icon('cloud',13)} الأصلي بجودة كاملة من الدرايف</div>` : ''}`;
  }
  return `<div class="lbfile"><span class="fi">${icon('plan',30)}</span><b>${esc(m.label)}</b><span class="muted">${esc(fmtSize(m.size))}</span>
    <div class="row" style="gap:8px;margin-top:16px"><button class="btn primary sm" onclick="A.openFile('${lbPid}','${m.id}')">افتح الملف</button>
    <button class="btn tonal sm" onclick="A.shareFile('${lbPid}','${m.id}')">شارك</button></div></div>`;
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
      <div class="lbtitle"><b>${esc(t.title)}</b><span>${esc(t.sub)}</span></div>
      <button class="iconbtn plain" onclick="A.deleteMedia('${lbPid}','${m.id}')" aria-label="امسح" style="color:var(--danger)">${icon('trash',19)}</button>
    </div>
    <div class="lbstage" id="lbstage"><div class="lbswipe" id="lbswipe">${slides}</div></div>
    ${multi ? `<div class="lbnav"><button class="iconbtn prev" onclick="A.lbPrev()" ${lbIdx===0?'disabled style="opacity:.35"':''} aria-label="اللي قبله">${icon('back')}</button>
      <span class="lbdots">${lbPages.map((_,i)=>`<i class="${i===lbIdx?'on':''}" onclick="A.lbGo(${i})"></i>`).join('')}</span>
      <button class="iconbtn next" onclick="A.lbNext()" ${lbIdx===lbPages.length-1?'disabled style="opacity:.35"':''} aria-label="اللي بعده">${icon('fwd')}</button></div>` : ''}
    <div class="lbbot">
      <button class="btn tonal" onclick="A.closeLightbox()">${icon('back',17)} رجوع</button>
      ${isPdf ? `<button class="btn primary" onclick="A.openInReader('${lbPid}','${m.id}')">${icon('upload',17)} افتح في قارئ PDF</button>`
        : isVideo(m) || (!isImage(m) && !isVideo(m)) ? `<button class="btn tonal" onclick="A.shareFile('${lbPid}','${m.id}')">${icon('upload',17)} شارك</button>`
        : `<button class="btn primary" onclick="A.setCover('${lbPid}','${m.id}')">${icon('check',17)} خليه الغلاف</button>`}
    </div>`;
  const sw = lbSwipeEl();
  if (sw){
    sw.scrollLeft = 0;
    const target = sw.children[lbIdx];
    if (target){
      const box = sw.getBoundingClientRect();
      const r = target.getBoundingClientRect();
      sw.scrollLeft += (r.left - box.left);
    }
    sw.addEventListener('scroll', () => {
      clearTimeout(sw._t);
      sw._t = setTimeout(lbSyncChrome, 70);
    }, { passive: true });
  }
  attachGestures();
  lbHydrateNear(lbIdx);
}

function attachGestures(){
  const stage = document.getElementById('lbstage');
  if (!stage || stage._g) return;
  stage._g = true;
  let sx = 0, sy = 0, pinch0 = 0, z0 = 1, lastTap = 0, tapX = 0, tapY = 0, pinchLive = false;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  function toggleZoom(i, x, y){
    const z = lbZ.get(i) || 1;
    const slide = lbSlideEl(i);
    const isPdf = !!(slide && slide.querySelector('canvas'));
    const next = z > 1.2 ? 1 : 2.4;
    lbSetZoom(i, next, next > 1 ? { x, y } : null, isPdf);
  }

  stage.addEventListener('touchstart', e => {
    const i = lbCurrentIndex();
    if (e.touches.length === 2){
      pinchLive = true;
      pinch0 = dist(e.touches);
      z0 = lbZ.get(i) || 1;
      return;
    }
    if (e.touches.length !== 1) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    const now = Date.now();
    if (now - lastTap < 340 && Math.hypot(sx - tapX, sy - tapY) < 44){
      lastTap = 0;
      e.preventDefault();
      toggleZoom(i, sx, sy);
      return;
    }
    lastTap = now; tapX = sx; tapY = sy;
  }, { passive: false });

  stage.addEventListener('touchmove', e => {
    if (!pinchLive || e.touches.length !== 2 || !pinch0) return;
    const i = lbCurrentIndex();
    const z = Math.max(1, Math.min(4, z0 * (dist(e.touches) / pinch0)));
    lbSetZoom(i, z, null, false);
  }, { passive: true });

  stage.addEventListener('touchend', e => {
    if (!pinchLive) return;
    if (e.touches.length >= 2) return;
    pinchLive = false;
    const i = lbCurrentIndex();
    const z = lbZ.get(i) || 1;
    const slide = lbSlideEl(i);
    const isPdf = !!(slide && slide.querySelector('canvas'));
    if (isPdf) paintPdfPage(i, z);
    else if (z < 1.05) lbSetZoom(i, 1, null, false);
  }, { passive: true });

  stage.addEventListener('dblclick', e => {
    toggleZoom(lbCurrentIndex(), e.clientX, e.clientY);
  });
}

