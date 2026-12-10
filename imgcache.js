/* ---------- one picture per id, held for the life of the page ----------
   His rule: an image the app has already shown is never fetched again while the page is
   open; only a full page load starts over. The bytes live as a blob URL keyed by media id,
   so every repaint reuses the same decoded picture instead of asking the Worker again.

   Budgets (stated to him, in these words): 96 MB / 60 full-size pictures and
   24 MB / 200 thumbnails. Past a budget the oldest picture that is not the one just shown
   is dropped and its blob URL revoked; if it is shown again it is fetched again.
   Everything inside the budget is fetched exactly once. */
/* while the phone's own thumbnails are being read at boot, a cover asks the device first and
   the network only afterwards: without this the first paint fired a request for every cover
   and the back navigation refetched what the device already held. */
window.__thumbsGate = true;
try { setTimeout(function(){ window.__thumbsGate = false; }, 1500); } catch(e){}
const ImgMem = (function(){
  const FULL_BYTES = 96 * 1024 * 1024, FULL_ITEMS = 60;
  const THUMB_BYTES = 24 * 1024 * 1024, THUMB_ITEMS = 200;
  const COOL_MS = 20000;                       /* a failed id waits this long before a retry */
  const store = new Map();                     /* key -> {url, bytes, at, full} */
  const asked = new Set();                     /* requested in this page life */
  const cool = new Map();                      /* key -> retry-after timestamp */
  const inflight = new Map();                  /* key -> Promise */
  const stat = { fetched: 0, hits: 0, bytesFull: 0, bytesThumb: 0, nFull: 0, nThumb: 0, evicted: 0, failed: 0 };
  let paintTimer = null;
  let warmQueue = [], warming = 0, warmTimer = null;

  function idOf(m){ return (m && (m.driveId || m.id)) || ''; }
  function keyOf(m, full){ return (full ? 'f:' : 't:') + (typeof m === 'string' ? m : idOf(m)); }

  /* a sheet is painted outside render(), so a picture that arrives while one is open fills
     its own loading box instead of waiting for a repaint that will never touch it */
  function fillHolds(){
    const nodes = document.querySelectorAll('.imghold[data-mid]');
    for (let i = 0; i < nodes.length; i++){
      const el = nodes[i], id = el.getAttribute('data-mid');
      let m = null;
      try { (DB.projects || []).forEach(function(p){ (p.media || []).forEach(function(x){ if (x.id === id) m = x; }); }); } catch(e){}
      if (!m) continue;
      const url = src(m, false);
      if (!url) continue;
      const img = document.createElement('img');
      img.src = url; img.alt = ''; img.decoding = 'async';
      try { el.replaceWith(img); } catch(e){}
    }
  }
  /* a record the Worker cannot answer for must not sit under a spinner for ever */
  function failHolds(m){
    const id = m && m.id;
    if (!id) return;
    const nodes = document.querySelectorAll('.imghold[data-mid="' + id + '"]');
    for (let i = 0; i < nodes.length; i++){
      const el = nodes[i];
      el.classList.remove('imghold');
      el.removeAttribute('data-mid');
      /* an empty grey box tells him nothing. A record the Worker has no bytes for now says
         so, and the sheet it sits in keeps the tile so it can be replaced later. */
      el.classList.add('noimg');
      el.setAttribute('title', 'الصورة مش على السيرفر — ارفعها تاني');
      if (!el.textContent) el.textContent = 'مفيش صورة';
    }
  }
  function repaint(){
    if (paintTimer) return;
    paintTimer = setTimeout(function(){
      paintTimer = null;
      try { fillHolds(); } catch(e){}
      try { if (typeof render === 'function') render(); } catch(e){}
      try {
        if (typeof A !== 'undefined' && A.studioRerender && String(location.hash || '').indexOf('#/studio') === 0) A.studioRerender();
      } catch(e){}
    }, 90);
  }

  function trim(full){
    const capB = full ? FULL_BYTES : THUMB_BYTES, capN = full ? FULL_ITEMS : THUMB_ITEMS;
    const rows = [];
    let bytes = 0;
    store.forEach(function(v, k){ if (v.full === full){ rows.push([k, v]); bytes += v.bytes; } });
    if (bytes <= capB && rows.length <= capN) return;
    rows.sort(function(a, b){ return a[1].at - b[1].at; });
    for (let i = 0; i < rows.length; i++){
      if (bytes <= capB && rows.length - i <= capN) break;
      const k = rows[i][0], v = rows[i][1];
      try { URL.revokeObjectURL(v.url); } catch(e){}
      store.delete(k);
      asked.delete(k);
      bytes -= v.bytes;
      stat.evicted++;
      if (full) stat.nFull = Math.max(0, stat.nFull - 1); else stat.nThumb = Math.max(0, stat.nThumb - 1);
    }
  }

  function put(k, blob, full){
    gen++;
    const u = URL.createObjectURL(blob);
    store.set(k, { url: u, bytes: blob.size, at: Date.now(), full: !!full });
    stat.fetched++;
    if (full){ stat.nFull++; stat.bytesFull += blob.size; } else { stat.nThumb++; stat.bytesThumb += blob.size; }
    trim(!!full);
    return u;
  }

  function ensure(m, url, full){
    const k = keyOf(m, full);
    const hit = store.get(k);
    if (hit){ hit.at = Date.now(); return Promise.resolve(hit.url); }
    if (inflight.has(k)) return inflight.get(k);
    if (!url) return Promise.resolve('');
    const c = cool.get(k);
    if (c && c > Date.now()) return Promise.resolve('');
    if (asked.has(k)) return Promise.resolve('');
    asked.add(k);
    const p = fetch(url, { credentials: 'same-origin' })
      .then(function(r){ last = String(r.status); if (!r.ok) throw new Error('http ' + r.status); return r.blob(); })
      .then(function(b){
        if (!b || !b.size) throw new Error('empty');
        const u = put(k, b, full);
        cool.delete(k);
        /* keep the thumbnail on the phone: the next page load paints it from the device with
           no request, which is what makes going back to the list instant */
        if (!full && m && typeof Orig !== 'undefined'){
          try { const tid = (m.thumbId || m.id); if (tid) Orig.put('thumb:' + tid, b); } catch(e){}
        }
        repaint();
        return u;
      })
      .catch(function(){
        if (last === '—') last = 'ERR';
        gen++;
        stat.failed++;
        asked.delete(k);
        cool.set(k, Date.now() + COOL_MS);
        try { failHolds(m); } catch(e){}
        /* the Worker has nothing for this record: repaint so the tile shows the picture it
           can still get, instead of staying an empty frame until something else renders */
        try { repaint(); } catch(e){}
        return '';
      })
      .then(function(u){ inflight.delete(k); return u; });
    inflight.set(k, p);
    return p;
  }

  /* the src for a picture, synchronously: the held blob URL when it is already in memory,
     otherwise '' while the one request for it runs (the tile shows a quiet loading box) */
  function src(m, full){
    const id = idOf(m);
    if (!id) return '';
    const hit = store.get(keyOf(m, full));
    if (hit){ hit.at = Date.now(); stat.hits++; return hit.url; }
    let url = '';
    try { url = full ? serverMediaSrc(m) : serverMediaThumbSrc(m); } catch(e){ url = ''; }
    if (!full && window.__thumbsGate) return '';
    if (url) ensure(m, url, full);
    /* a record the Worker has no row for and the phone has no copy of can never paint:
       leaving its loading box up is what made «Gg» look like a broken screen instead of an
       empty record */
    else { try { failHolds(m); } catch(e){} }
    return '';
  }

  function has(m, full){ return !!store.get(keyOf(m, full)); }
  function isWanted(m, full){ return !!(idOf(m) && (store.get(keyOf(m, full)) || inflight.has(keyOf(m, full)) || asked.has(keyOf(m, full)))); }

  /* idle warm-up: the full-size files of the projects, two at a time, only when the browser
     says it is idle. Nothing here blocks a tap or a paint. */
  function idle(fn){
    try {
      if (typeof requestIdleCallback === 'function') return requestIdleCallback(fn, { timeout: 2500 });
    } catch(e){}
    return setTimeout(fn, 400);
  }
  function pump(){
    if (warming >= 2 || !warmQueue.length) return;
    const m = warmQueue.shift();
    if (!m || !idOf(m) || isWanted(m, true)) { if (warmQueue.length) idle(pump); return; }
    warming++;
    ensure(m, serverMediaSrc(m), true).then(function(){ warming--; if (warmQueue.length) idle(pump); });
  }
  function warm(list){
    try {
      (list || []).forEach(function(m){ if (m && idOf(m) && !isWanted(m, true)) warmQueue.push(m); });
    } catch(e){}
    if (warmQueue.length && !warmTimer) { warmTimer = idle(function(){ warmTimer = null; pump(); }); }
  }
  /* the status of the most recent media request, so the settings screen can show it */
  let last = '—';
  /* bumped every time a picture enters or fails to enter memory: the view cache keys on it */
  let gen = 0;
  function generation(){ return gen; }
  function stats(){
    return { fetched: stat.fetched, hits: stat.hits, failed: stat.failed, evicted: stat.evicted,
             full: stat.nFull, fullBytes: stat.bytesFull, thumb: stat.nThumb, thumbBytes: stat.bytesThumb,
             held: store.size, queued: warmQueue.length };
  }
  return { src: src, ensure: ensure, has: has, warm: warm, stats: stats, generation: generation, lastStatus: function(){ return last; }, fails: function(){ return stat.failed || 0; }, keyOf: keyOf, idOf: idOf, fillHolds: fillHolds, _store: store };
})();

function imgGen(){ try { return ImgMem.generation(); } catch(e){ return 0; } }
/* the picture for a media record: memory first, one request otherwise */
function memSrc(m, full){
  try { return ImgMem.src(m, full); } catch(e){ return ''; }
}
/* every image of every project, warmed in the background after the screen is painted */
function warmProjectImages(){
  try {
    const list = [];
    (DB.projects || []).forEach(function(p){ (p.media || []).forEach(function(m){ if (m && isImage(m)) list.push(m); }); });
    ImgMem.warm(list);
  } catch(e){}
}
