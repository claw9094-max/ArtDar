/* ---------- المزامنة على الدرايف ----------
   One document in Drive holds the projects, the posts and the shared settings.
   Originals stay as separate Drive files; the document only carries their ids.
   Merge is per record by id: the newer edit wins and the older one is kept as
   «نسخة سابقة» so nothing is ever dropped. */
const SYNC_FILE = 'artdar-sync.json';
const SYNC_SCHEMA = 1;
const SYNC_PREV_MAX = 5;
const SYNC_DEBOUNCE = 5000;
const SYNC_TOMBSTONE_DAYS = 90;

// >>> API-READ-HELPER
/* One place does every API read. It refuses anything that is not JSON (a deploy window or a
   wrong path can answer the app's HTML with a 200), retries exactly once, and returns a
   result only when the server really answered. Nothing downstream ever writes to the
   library from a response this rejected. */
const ApiRead = {
  on: false,                  /* decided once at boot from /api/config, never guessed */
  lastError: '',
  async boot(){
    this.on = false;
    try {
      const r = await fetch('/api/config', { cache: 'no-store' });
      const ct = r.headers.get('content-type') || '';
      if (!r.ok || ct.indexOf('application/json') < 0) return false;
      const j = await r.json();
      this.on = !!(j && j.readApi === true);
    } catch (e) { this.on = false; }
    return this.on;
  },
  async get(path){
    if (!this.on) return null;              /* switch off: caller keeps its old path */
    let last = '';
    for (let attempt = 0; attempt < 2; attempt++){
      try {
        const r = await fetch(path, { cache: 'no-store', headers: { accept: 'application/json' } });
        const ct = r.headers.get('content-type') || '';
        if (ct.indexOf('application/json') >= 0){
          const j = await r.json();
          if (r.ok) return j;
          last = 'http' + r.status + ':' + ((j && j.error) || '');
        } else {
          last = 'not_json:' + r.status;
        }
      } catch (e) { last = 'network:' + String((e && e.message) || e); }
      if (attempt === 0) await new Promise(res => setTimeout(res, 400));
    }
    this.lastError = last;
    throw new Error('api_unavailable:' + last);
  }
};
/* exposed so the write half and anything else in another block can see the one decision */
window.ApiRead = ApiRead;
/* asked once, in the background, before any sync round can run. A failure leaves it off,
   which is the state that behaves exactly like tonight. */
try { ApiRead.boot().then(on => {  if (on) { try { Sync.apiPull(); } catch(e) {  } } }); } catch(e) {  }
// <<< API-READ-HELPER
// >>> API-READ-MAP
/* Records from the server, mapped into the same document shape the Drive sync already
   merges. Anything unexpected returns null: the caller then keeps its old path instead of
   applying a half-read library. Deleted records are carried with deletedAt so a trash on
   one device does not resurrect on the next. */
ApiRead.docFromRecords = function(payload){
  if (!payload || typeof payload !== 'object') return null;
  const list = payload.records;
  if (!Array.isArray(list)) return null;
  const doc = { projects: [], posts: [], carousels: [], clients: [], media: [], setting: [] };
  const known = { project:'projects', post:'posts', carousel:'carousels', client:'clients', media:'media', setting:'setting', note:'setting' };
  for (const r of list){
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id) return null;
    const bucket = known[r.kind];
    if (!bucket) continue;                       /* a kind this build does not know is ignored, never guessed at */
    if (r.data !== undefined && r.data !== null && typeof r.data !== 'object') return null;
    const rec = Object.assign({}, r.data || {}, { id: r.id, rev: r.rev || 1 });
    if (r.deletedAt) rec.deletedAt = r.deletedAt;
    doc[bucket].push(rec);
  }
  return doc;
};
// <<< API-READ-MAP

/* The failure message is a strip above the content, never a replacement for it: a library
   that is on screen stays on screen, and a device with nothing still gets the honest line
   instead of a screen that looks like lost work. */
ApiRead.showStrip = function(){
  try {
    let el = document.getElementById('api-strip');
    if (!Sync.apiError){ if (el) el.remove(); return; }
    if (!el){
      el = document.createElement('div');
      el.id = 'api-strip';
      el.setAttribute('role','status');
      el.style.cssText = 'position:sticky;top:0;z-index:60;padding:9px 14px;background:#f7ecec;color:#8d2f2f;'
        + 'font:600 13.5px/1.5 "IBM Plex Sans Arabic",system-ui,-apple-system,sans-serif;display:flex;gap:10px;'
        + 'align-items:center;justify-content:space-between;border-radius:0 0 14px 14px;direction:rtl';
      document.body.appendChild(el);
    }
    el.innerHTML = '<span>تعذر التحميل — حاول تاني</span><button id="api-strip-retry" '
      + 'style="border:0;background:#8d2f2f;color:#fff;border-radius:10px;padding:6px 12px;font:inherit;font-weight:600;cursor:pointer">حاول تاني</button>';
    const b = el.querySelector('#api-strip-retry');
    if (b) b.onclick = () => { Sync.apiError = ''; ApiRead.showStrip(); try { Sync.run(); } catch(e){} };
  } catch(e){}
};


const Sync = {
  busy: false, queued: false, timer: null, lastError: '', attempts: 0,
  _running: null, startedAt: 0, localRev: 0,
  _mock: null,

  deviceId(){
    try {
      let d = localStorage.getItem('bashmohandes.device.v1');
      if (!d){
        d = 'dev-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
        localStorage.setItem('bashmohandes.device.v1', d);
      }
      return d;
    } catch(e){ return 'dev-nostore'; }
  },
  state(){
    if (!DB.sync) DB.sync = { lastSyncAt:0, lastResult:null, pending:false };
    return DB.sync;
  },
  /* persist the sync state on its own. save() bumps localRev and schedules another round,
     so writing the state through save() would make the round that just finished start a
     new one; the state write stays out of that path deliberately */
  saveState(){
    try { localStorage.setItem(DB_KEY, JSON.stringify(DB)); return true; } catch(e){ return false; }
  },
  ready(){ return !!(Drive.connected() && !Drive.mock()); },
  /* true while the first pull of this page session is still on its way: the library screen
     has to say it is loading instead of showing the empty state, which reads as "my work is
     gone". A pull that already finished in this session, or a library that already has
     records, means there is nothing to wait for */
  pulling(){
    try{
      if (Sync.busy || Sync.queued) return true;
      if (!Sync.ready()) return false;
      if (typeof Session !== 'undefined' && !Session.signedIn()) return false;
      if ((DB.projects || []).length) return false;
      if (Sync.done) return false;
      return true;
    }catch(e){ return false; }
  },

  /* ---------- records ---------- */
  mediaOut(m){
    const o = { id:m.id, kind:m.kind, label:m.label || '', mime:m.mime || '', size:m.size || 0, addedAt:m.addedAt || 0 };
    if (m.driveId) o.driveId = m.driveId;
    else if (m.src) o.src = m.src;            /* the only copy is still on this phone */
    if (m.poster) o.poster = m.poster;
    if (m.posterOnly) o.posterOnly = true;
    return o;
  },
  mediaIn(m, prev){
    const o = Object.assign({}, m);
    /* a record that carries a file id is used from Drive: this device keeps no base64 copy
       of it and never queues it for upload again */
    if (o.driveId){ delete o.src; delete o.thumb; delete o.remote; }
    /* a record that came down from the document with no file id may still have its bytes
       sitting in the project's Drive folder: mark it so it is relinked, not uploaded twice */
    else if (o.src || o.poster) o.remote = 1;
    const old = (prev || []).find(x => x.id === m.id);
    if (old){
      /* a merge must never lose a file id: if either side uploaded this media, it stays uploaded */
      if (!o.driveId && old.driveId){ o.driveId = old.driveId; delete o.remote; }
      /* the phone's own copy: the flag and the byte source survive the merge too, otherwise
         flushMedia cannot tell an attachment waiting to go up from one with nowhere to go */
      if (old.stored) o.stored = true;
      if (old.thumbId && !o.thumbId) o.thumbId = old.thumbId;
      if (old.bigThumb) o.bigThumb = true;
      if (!o.driveId && !o.src && old.src) o.src = old.src;
      if (old.driveState) o.driveState = old.driveState;
      if (old.driveError) o.driveError = old.driveError;
    }
    if (o.driveId && o.driveState === 'error' && o.driveError === 'account-changed'){ /* keep the error, it is real */ }
    return o;
  },
  projectOut(p){
    const o = {
      id:p.id, name:p.name || '', client:p.client || '', address:p.address || '', status:p.status || 'design',
      notes:p.notes || '', cover:p.cover || '', sample:!!p.sample,
      createdAt:p.createdAt || 0, updatedAt:p.updatedAt || p.createdAt || 0,
      media:(p.media || []).map(m => Sync.mediaOut(m))
    };
    if (p.prev && p.prev.length) o.prev = p.prev;
    if (p.deletedAt) o.deletedAt = p.deletedAt;
    return o;
  },
  projectIn(r, prevLocal){
    const p = {
      id:r.id, name:r.name || '', client:r.client || '', address:r.address || '', status:r.status || 'design',
      notes:r.notes || '', cover:r.cover || '', sample:!!r.sample,
      createdAt:r.createdAt || 0, updatedAt:r.updatedAt || r.createdAt || 0,
      media:(r.media || []).filter(m => !m.sample).map(m => Sync.mediaIn(m, prevLocal ? prevLocal.media : []))
    };
    if (prevLocal && prevLocal.driveFolderId) p.driveFolderId = prevLocal.driveFolderId;
    if (r.prev && r.prev.length) p.prev = r.prev;
    return p;
  },
  postOut(t){
    const o = {
      id:t.id, projectId:t.projectId || '', title:t.title || '', format:t.format || 'post', status:t.status || 'idea',
      date:t.date || '', time:t.time || '', captionAr:t.captionAr || '', captionEn:t.captionEn || '',
      tags:t.tags || '', notes:t.notes || '',
      createdAt:t.createdAt || 0, updatedAt:t.updatedAt || t.createdAt || 0
    };
    if (t.prev && t.prev.length) o.prev = t.prev;
    if (t.deletedAt) o.deletedAt = t.deletedAt;
    return o;
  },
  postIn(r){
    const t = {
      id:r.id, projectId:r.projectId || '', title:r.title || '', format:r.format || 'post', status:r.status || 'idea',
      date:r.date || '', time:r.time || '', captionAr:r.captionAr || '', captionEn:r.captionEn || '',
      tags:r.tags || '', notes:r.notes || '',
      createdAt:r.createdAt || 0, updatedAt:r.updatedAt || r.createdAt || 0
    };
    if (r.prev && r.prev.length) t.prev = r.prev;
    return t;
  },
  carouselOut(c){
    const o = {
      id:c.id, name:c.name || '', projectId:c.projectId || '', ratio:c.ratio || '4:5', frame:c.frame || 'bar',
      line:c.line || '', createdAt:c.createdAt || 0, updatedAt:c.updatedAt || c.createdAt || 0,
      items:(c.items || []).map(m => Sync.mediaOut(m))
    };
    if (c.out) o.out = c.out;
    if (c.prev && c.prev.length) o.prev = c.prev;
    if (c.deletedAt) o.deletedAt = c.deletedAt;
    return o;
  },
  carouselIn(r, prevLocal){
    const c = {
      id:r.id, name:r.name || '', projectId:r.projectId || '', ratio:r.ratio || '4:5', frame:r.frame || 'bar',
      line:r.line || '', createdAt:r.createdAt || 0, updatedAt:r.updatedAt || r.createdAt || 0,
      items:(r.items || []).map(m => Sync.mediaIn(m, prevLocal ? prevLocal.items : []))
    };
    if (r.out) c.out = r.out;
    if (r.prev && r.prev.length) c.prev = r.prev;
    return c;
  },
  /* a client file travels whole, passwords included: his Drive is the storage, and a new
     phone must get the camera password back. Only the client-facing PDF drops them. */
  clientOut(c){
    const o = {
      id:c.id, name:c.name || '', phone:c.phone || '', address:c.address || '', location:c.location || '',
      notes:c.notes || '', createdAt:c.createdAt || 0, updatedAt:c.updatedAt || c.createdAt || 0,
      sections:{}, custom:[]
    };
    Object.keys(c.sections || {}).forEach(k => { o.sections[k] = (c.sections[k] || []).map(r => Object.assign({}, r)); });
    o.custom = (c.custom || []).map(s => ({ id:s.id, title:s.title || '', items:(s.items || []).map(i => Object.assign({}, i)) }));
    if (c.deletedAt) o.deletedAt = c.deletedAt;
    return o;
  },
  clientIn(r, prevLocal){
    const c = { id:r.id, v:1, name:r.name || '', phone:r.phone || '', address:r.address || '', location:r.location || '',
      notes:r.notes || '', createdAt:r.createdAt || 0, updatedAt:r.updatedAt || r.createdAt || 0,
      sections:{}, custom:[] };
    Object.keys(r.sections || {}).forEach(k => { c.sections[k] = (r.sections[k] || []).map(x => Object.assign({}, x)); });
    c.custom = (r.custom || []).map(s => ({ id:s.id, title:s.title || '', items:(s.items || []).map(i => Object.assign({}, i)) }));
    const prev = prevLocal || {};
    Object.keys(c.sections).forEach(k => (c.sections[k] || []).forEach(row => {
      const old = ((prev.sections || {})[k] || []).find(x => x.id === row.id);
      if (old && old.photo && !row.photo) row.photo = old.photo;
    }));
    if (r.deletedAt) c.deletedAt = r.deletedAt;
    return c;
  },
  /* a database that booted before the clients tab existed carries a tombstone map with
     only projects/posts/carousels, so every bucket is made sure of before anything
     writes into it: apply() dies on `delete tm.clients[id]` otherwise */
  tombs(){
    if (!DB.tombstones) DB.tombstones = {};
    const tm = DB.tombstones;
    ['projects','posts','carousels','clients'].forEach(k => { if (!tm[k] || typeof tm[k] !== 'object') tm[k] = {}; });
    return tm;
  },
  /* untouched demo records stay on the device that ships them: they never travel and never
     overwrite real work. Once he edits one it stops being a demo and syncs like anything else. */
  isDemo(r){ return !!(r && (r.sample || r.seed)) && (r.updatedAt || 0) <= (r.createdAt || 0) + 2000; },

  /* local state as a sync document (tombstones included as deleted records) */
  collect(){
    const tm = Sync.tombs();
    const projects = (DB.projects || []).filter(p => !Sync.isDemo(p)).map(p => {
      const out = Sync.projectOut(p);
      out.media = out.media.filter(m => !m.sample);
      return out;
    });
    Object.keys(tm.projects).forEach(id => {
      if (!projects.some(p => p.id === id)) projects.push({ id, deletedAt:tm.projects[id], updatedAt:tm.projects[id], media:[] });
    });
    const posts = (DB.posts || []).filter(t => !Sync.isDemo(t)).map(t => Sync.postOut(t));
    Object.keys(tm.posts).forEach(id => {
      if (!posts.some(t => t.id === id)) posts.push({ id, deletedAt:tm.posts[id], updatedAt:tm.posts[id] });
    });
    const carousels = (DB.carousels || []).map(c => Sync.carouselOut(c));
    Object.keys(tm.carousels || {}).forEach(id => {
      if (!carousels.some(c => c.id === id)) carousels.push({ id, deletedAt:tm.carousels[id], updatedAt:tm.carousels[id], items:[] });
    });
    const clients = (typeof Clients !== 'undefined' ? Clients.all() : []).map(c => Sync.clientOut(c));
    Object.keys(tm.clients || {}).forEach(id => {
      if (!clients.some(c => c.id === id)) clients.push({ id, deletedAt:tm.clients[id], updatedAt:tm.clients[id], sections:{}, custom:[] });
    });
    return {
      schema:SYNC_SCHEMA, app:'artdar-robot', device:Sync.deviceId(), savedAt:Date.now(),
      settings:{ frameLine:(DB.settings && DB.settings.frameLine) || '', updatedAt:(DB.settings && DB.settings.frameLineAt) || 0 },
      projects, posts, carousels, clients
    };
  },

  /* ---------- merge ---------- */
  _strip(r){
    const c = JSON.parse(JSON.stringify(r));
    delete c.prev;
    if (c.media) c.media = c.media.map(m => { const x = Object.assign({}, m); delete x.src; delete x.poster; delete x.remote; return x; });
    return JSON.stringify(c);
  },
  same(a, b){ return Sync._strip(a) === Sync._strip(b); },
  _prevEntry(rec, side){
    const c = JSON.parse(JSON.stringify(rec));
    delete c.prev;
    if (c.media) c.media = c.media.map(m => { const x = Object.assign({}, m); delete x.src; delete x.remote; return x; });
    return { at:Date.now(), device:Sync.deviceId(), side, rec:c };
  },
  mergeList(local, remote, type, stats){
    const map = new Map();
    (local || []).forEach(r => map.set(r.id, { l:r }));
    (remote || []).forEach(r => { const e = map.get(r.id) || {}; e.r = r; map.set(r.id, e); });
    const out = [];
    map.forEach((e, id) => {
      const l = e.l, r = e.r;
      if (l && !r){ out.push(l); stats.keptLocal++; return; }
      if (!l && r){
        /* a record that arrives already deleted is not new work from another device: carry
           the tombstone without counting it as something that came from Drive */
        if (r.deletedAt){ out.push(r); stats.alreadyDeleted = (stats.alreadyDeleted || 0) + 1; return; }
        out.push(r); stats.fromRemote++; stats.newIds.push({ type, id }); return;
      }
      if (l.deletedAt || r.deletedAt){
        const lt = l.deletedAt || 0, rt = r.deletedAt || 0;
        /* both sides already carry the tombstone: the deletion was applied on an earlier
           sync, so counting it again would report a deletion that did not happen now */
        if (lt && rt){ out.push(lt >= rt ? l : r); stats.alreadyDeleted = (stats.alreadyDeleted || 0) + 1; return; }
        /* one side deleted it: the deletion wins unless the other side edited it later */
        const del = lt ? l : r, live = lt ? r : l;
        if ((live.updatedAt || 0) > (del.deletedAt || 0)){ out.push(live); stats.restored++; return; }
        out.push(del); stats.removed++; return;
      }
      if (Sync.same(l, r)){ out.push((l.updatedAt || 0) >= (r.updatedAt || 0) ? l : r); return; }
      const ln = l.updatedAt || 0, rn = r.updatedAt || 0;
      let win, lose;
      if (rn > ln){ win = r; lose = l; stats.remoteWon++; }
      else { win = l; lose = r; stats.localWon++; }
      /* the newer record wins the fields, but the files both sides have are kept: a media
         record that only the losing side carries must not vanish from the merged document,
         or the other device would never see it again */
      if (type === 'project' && Array.isArray(win.media) && Array.isArray(lose.media)){
        const have = new Set(win.media.map(m => m && m.id));
        const extra = lose.media.filter(m => m && m.id && !have.has(m.id));
        if (extra.length) win = Object.assign({}, win, { media: win.media.concat(extra) });
      }
      const prev = (win.prev || []).slice();
      const entry = Sync._prevEntry(lose, win === r ? 'local' : 'remote');
      if (!prev.some(x => x && x.rec && Sync._strip(x.rec) === Sync._strip(entry.rec))){
        prev.unshift(entry);
      }
      win.prev = prev.slice(0, SYNC_PREV_MAX);
      stats.conflicts++;
      stats.conflictIds.push({ type, id, winner: win === l ? 'local' : 'remote' });
      out.push(win);
    });
    return out;
  },
  /* merge what is on this device with the document read from Drive; returns the merged doc + stats */
  mergeWith(remoteDoc){
    const local = Sync.collect();
    const stats = { keptLocal:0, fromRemote:0, localWon:0, remoteWon:0, conflicts:0, removed:0, restored:0, newIds:[], conflictIds:[] };
    const doc = {
      schema:SYNC_SCHEMA, app:'artdar-robot', device:Sync.deviceId(), savedAt:Date.now(),
      settings:{ frameLine:(DB.settings && DB.settings.frameLine) || '', updatedAt:(DB.settings && DB.settings.frameLineAt) || 0 },
      projects:Sync.mergeList(local.projects, (remoteDoc && remoteDoc.projects) || [], 'project', stats),
      posts:Sync.mergeList(local.posts, (remoteDoc && remoteDoc.posts) || [], 'post', stats),
      carousels:Sync.mergeList(local.carousels, (remoteDoc && remoteDoc.carousels) || [], 'carousel', stats),
      clients:Sync.mergeList(local.clients, (remoteDoc && remoteDoc.clients) || [], 'client', stats)
    };
    const rs = (remoteDoc && remoteDoc.settings) || {};
    if ((rs.updatedAt || 0) > (doc.settings.updatedAt || 0)) doc.settings = { frameLine:rs.frameLine || '', updatedAt:rs.updatedAt || 0 };
    stats.changed = stats.fromRemote + stats.removed + stats.restored + stats.conflicts + stats.remoteWon;
    return { doc, stats };
  },
  /* write the merged document back into the local database, keeping device-only bits */
  apply(doc){
    const tm = Sync.tombs();
    const demoProjects = (DB.projects || []).filter(p => Sync.isDemo(p));
    const demoPosts = (DB.posts || []).filter(t => Sync.isDemo(t));
    const demoMedia = new Map();
    (DB.projects || []).forEach(p => {
      const keep = (p.media || []).filter(m => m.sample);
      if (keep.length) demoMedia.set(p.id, keep);
    });
    const prevProjects = new Map((DB.projects || []).map(p => [p.id, p]));
    const keep = [];
    (doc.projects || []).forEach(r => {
      if (r.deletedAt){ tm.projects[r.id] = r.deletedAt; return; }
      /* demo records from an older build never enter a real library */
      if ((r.sample || r.seed) && (r.updatedAt || 0) <= (r.createdAt || 0) + 2000) return;
      delete tm.projects[r.id];
      keep.push(Sync.projectIn(r, prevProjects.get(r.id)));
    });
    /* put the untouched demo material back where it belongs: local only, never synced */
    demoProjects.forEach(p => { if (!keep.some(x => x.id === p.id)) keep.push(p); });
    keep.forEach(p => {
      const extra = demoMedia.get(p.id);
      if (extra && extra.length){
        extra.forEach(m => { if (!(p.media || []).some(x => x.id === m.id)) p.media.push(m); });
      }
    });
    DB.projects = keep;
    const prevPosts = new Map((DB.posts || []).map(t => [t.id, t]));
    const keepT = [];
    (doc.posts || []).forEach(r => {
      if (r.deletedAt){ tm.posts[r.id] = r.deletedAt; return; }
      if (r.sample && (r.updatedAt || 0) <= (r.createdAt || 0) + 2000) return;
      delete tm.posts[r.id];
      const t = Sync.postIn(r), old = prevPosts.get(r.id);
      if (old && old.preview) t.preview = old.preview;
      keepT.push(t);
    });
    demoPosts.forEach(t => { if (!keepT.some(x => x.id === t.id)) keepT.push(t); });
    DB.posts = keepT;
    const prevCar = new Map((DB.carousels || []).map(c => [c.id, c]));
    const keepC = [];
    (doc.carousels || []).forEach(r => {
      if (r.deletedAt){ tm.carousels[r.id] = r.deletedAt; return; }
      delete tm.carousels[r.id];
      keepC.push(Sync.carouselIn(r, prevCar.get(r.id)));
    });
    DB.carousels = keepC;
    if (typeof Clients !== 'undefined'){
      const prevCl = new Map(Clients.all().map(c => [c.id, c]));
      const keepCl = [];
      (doc.clients || []).forEach(r => {
        if (r.deletedAt){ tm.clients[r.id] = r.deletedAt; return; }
        delete tm.clients[r.id];
        keepCl.push(Sync.clientIn(r, prevCl.get(r.id)));
      });
      DB.clients = keepCl;
    }
    const cur = (DB.settings && DB.settings.frameLineAt) || 0;
    const ds = doc.settings || {};
    if ((ds.updatedAt || 0) > cur){
      DB.settings.frameLine = ds.frameLine || '';
      DB.settings.frameLineAt = ds.updatedAt || 0;
    }
    /* forget tombstones older than 90 days */
    const cut = Date.now() - SYNC_TOMBSTONE_DAYS * 86400000;
    Object.keys(tm.projects).forEach(id => { if (tm.projects[id] < cut) delete tm.projects[id]; });
    Object.keys(tm.posts).forEach(id => { if (tm.posts[id] < cut) delete tm.posts[id]; });
    Object.keys(tm.carousels || {}).forEach(id => { if (tm.carousels[id] < cut) delete tm.carousels[id]; });
  },

  /* ---------- Drive ---------- */
  async folderId(){
    if (DB.drive.folderId) return DB.drive.folderId;
    DB.drive.folderId = await Drive.findOrCreateFolder(GD.appFolder, '');
    save();
    return DB.drive.folderId;
  },
  async meta(){
    if (Drive.mock()) return Sync._mockMeta;
    await Drive.ensureToken();
    /* The document is found by name across everything this app can see, not only inside the
       one folder id a lookup happened to return. A duplicated or missed folder used to hide
       the real document, and the app then wrote a second one next to it. With several copies
       already out there the newest by modifiedTime wins, deterministically, and the pick is
       logged with its id and size so a wrong choice is visible instead of silent. */
    const q = `name='${SYNC_FILE}' and trashed=false`;
    const r = await fetch('https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent(q) + '&fields=files(id,name,version,modifiedTime,size)&spaces=drive&orderBy=modifiedTime desc',
      { headers:{ Authorization:'Bearer ' + Drive.token } });
    if (!r.ok) throw new Error('sync-list-' + r.status);
    const j = await r.json();
    const list = (j.files || []).slice().sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')));
    let f = list[0] || null;
    if (!f) return null;
    /* More than one copy means one of them was written by a run that missed the real
       document. Newest is not automatically right: the newest copy is usually the empty one
       that miss created. Read each copy and keep the one that actually holds records, newest
       winning only between copies that hold the same number. */
    if (list.length > 1){
      let best = null;
      for (const cand of list.slice(0, 5)){
        let n = -1;
        try {
          const b = await fetch('https://www.googleapis.com/drive/v3/files/' + cand.id + '?alt=media', { headers:{ Authorization:'Bearer ' + Drive.token } });
          const d = await b.json();
          if (d && d.app === 'artdar-robot'){
            n = (d.projects || []).length + (d.posts || []).length + (d.carousels || []).length + (d.clients || []).length;
          }
        } catch(e){ n = -1; }
        if (!best || n > best.n) best = { f:cand, n };
      }
      if (best && best.f) f = best.f;
      try { console.log('sync doc ' + f.id + ' ' + (f.size || '?') + ' bytes modified ' + (f.modifiedTime || '?') +
        ' — ' + list.length + ' copies exist, picked the one with ' + (best ? best.n : '?') + ' records'); } catch(e){}
    } else {
      try { console.log('sync doc ' + f.id + ' ' + (f.size || '?') + ' bytes modified ' + (f.modifiedTime || '?')); } catch(e){}
    }
    const m = await fetch('https://www.googleapis.com/drive/v3/files/' + f.id + '?fields=id,version', { headers:{ Authorization:'Bearer ' + Drive.token } });
    const etag = m.headers.get('ETag') || m.headers.get('etag') || '';
    return { id:f.id, version:f.version, etag, size:Number(f.size || 0), copies:list.length };
  },
  async readDoc(file){
    if (Drive.mock()) return Sync._mockDoc || null;
    await Drive.ensureToken();
    const r = await fetch('https://www.googleapis.com/drive/v3/files/' + file.id + '?alt=media', { headers:{ Authorization:'Bearer ' + Drive.token } });
    if (!r.ok) throw new Error('sync-get-' + r.status);
    const j = await r.json();
    if (!j || j.app !== 'artdar-robot') throw new Error('sync-bad-doc');
    return j;
  },
  async writeDoc(file, doc, etag){
    const body = JSON.stringify(doc);
    if (Drive.mock()){
      Sync._mockDoc = JSON.parse(body); Sync._mockMeta = { id:'mock-sync', version:(Sync._mockMeta ? Sync._mockMeta.version + 1 : 1), etag:'"v' + (Sync._mockMeta ? Sync._mockMeta.version + 1 : 1) + '"' };
      return Sync._mockMeta;
    }
    await Drive.ensureToken();
    const headers = { Authorization:'Bearer ' + Drive.token, 'Content-Type':'application/json' };
    if (etag) headers['If-Match'] = etag;
    if (file && file.id){
      const r = await fetch('https://www.googleapis.com/upload/drive/v3/files/' + file.id + '?uploadType=media&fields=id,version',
        { method:'PATCH', headers, body });
      if (r.status === 412) throw new Error('sync-conflict');
      if (!r.ok) throw new Error('sync-put-' + r.status);
      const j = await r.json();
      return { id:file.id, version:j.version, etag:'' };
    }
    /* the document is looked up by name too, so the same lag can hide an existing one:
       look again with a short backoff before writing a second document into the folder */
    for (let i = 0; i < 3; i++){
      let again = null;
      try { again = await Sync.meta(); } catch(e){ again = null; }
      if (again && again.id){
        const r2 = await fetch('https://www.googleapis.com/upload/drive/v3/files/' + again.id + '?uploadType=media&fields=id,version',
          { method:'PATCH', headers, body });
        if (r2.status === 412) throw new Error('sync-conflict');
        if (!r2.ok) throw new Error('sync-put-' + r2.status);
        const j2 = await r2.json();
        return { id:again.id, version:j2.version, etag:'' };
      }
      if (i < 2) await new Promise(r => setTimeout(r, 500 * (i + 1)));
    }
    const folder = await Sync.folderId();
    const made = await fetch('https://www.googleapis.com/drive/v3/files?fields=id',
      { method:'POST', headers, body:JSON.stringify({ name:SYNC_FILE, parents:[folder], mimeType:'application/json' }) });
    if (!made.ok) throw new Error('sync-create-' + made.status);
    const f = await made.json();
    const r = await fetch('https://www.googleapis.com/upload/drive/v3/files/' + f.id + '?uploadType=media&fields=id,version',
      { method:'PATCH', headers, body });
    if (!r.ok) throw new Error('sync-put-' + r.status);
    const j = await r.json();
    return { id:f.id, version:j.version, etag:'' };
  },

  /* media that only exists on this phone gets uploaded first, so the document carries
     an id instead of a megabyte of base64 and the original is reachable from anywhere */
  async flushMedia(limit){
    if (!Drive.connected() || Drive.mock()) return 0;
    const cap = limit || 6;
    const todo = [];
    for (const p of (DB.projects || [])){
      for (const m of (p.media || [])){
        if (m.driveId || m.sample) continue;
        /* big clips belong to the resumable queue, which shows progress and survives a lock */
        if (isVideo(m) && (m.size || 0) > 60 * 1024 * 1024) continue;
        /* a record from the project sheet keeps its bytes in the originals store or the
           file cache and has no src: the uploader below reads both, so it belongs here */
        if (!m.src && !m.stored) continue;
        todo.push({ p, m });
      }
    }
    const pick = todo.slice(0, cap);
    let n = 0, relinked = 0;
    const one = async job => {
      const { p, m } = job;
      try {
        /* the untouched file on the phone wins over the compressed copy in m.src; a plan's
           bytes live in the file cache, so that is the second place to ask */
        let blob = await Orig.get(m.id);
        if (!blob){ try { blob = await FileCache.get(m.id); } catch(e){} }
        if (!blob){ if (!m.src) return; blob = await (await fetch(m.src)).blob(); }
        /* this record arrived from another device's document and has no file id: the bytes
           may already be in the project's Drive folder, so adopt that file instead of
           sending a second copy of a photo that is already in his Drive */
        if (m.remote && !m.driveId){
          const hit = await Drive.findExistingMedia(p, m, blob.size || m.size || 0);
          if (hit){
            m.driveId = hit; m.driveState = 'done'; delete m.driveError; delete m.remote; delete m.src;
            n++; relinked++; return;
          }
        }
        const file = new File([blob], m.label || 'file', { type:m.mime || blob.type || 'application/octet-stream' });
        const id = await Drive.upload(p, m, file);
        m.driveId = id; m.driveState = 'done'; delete m.driveError; delete m.remote; n++;
      } catch(e){
        m.driveState = 'error'; m.driveError = String((e && e.message) || e);
      }
    };
    /* three at a time: one small file costs a session POST plus a PUT, and doing them one
       after another is what made a sync feel like ten seconds */
    await Promise.all([0, 1, 2].map(async i => { for (let k = i; k < pick.length; k += 3) await one(pick[k]); }));
    if (n) save();
    if (relinked) Sync._relinked = (Sync._relinked || 0) + relinked;
    return n;
  },

  /* ---------- run ---------- */
  schedule(){
    if (!sessionAllowsWrite() || !Sync.ready()) return;
    Sync.state().pending = true;
    if (Sync.timer) clearTimeout(Sync.timer);
    Sync.timer = setTimeout(() => { Sync.timer = null; Sync.run().catch(() => {}); }, SYNC_DEBOUNCE);
  },
  /* one sync at a time: a request that arrives while one is running waits for it and
     then does its own round, instead of answering «مشغول» and losing the change */
  /* the read switch: the library comes from the server even when this device has no Drive
     connection at all. A failure returns false and leaves the device's own library alone;
     the caller decides what to say, and nothing here ever empties it. */
  async apiPull(){
    if (!ApiRead.on) return false;
    try {
      const payload = await ApiRead.get('/api/data');
      const apiDoc = ApiRead.docFromRecords(payload);
      if (!apiDoc) throw new Error('api_unusable_payload');
      const merged = Sync.mergeWith(apiDoc);
      Sync.applying = true;
      Sync.apply(merged.doc);
      save();
      Sync.applying = false;
      const st = Sync.state();
      st.lastSyncAt = Date.now(); st.lastResult = merged.stats; st.pending = false;
      Sync.apiSource = true;
      Sync.apiError = '';
      try { ApiRead.showStrip(); } catch(e) {}
      Sync.saveState();
      return true;
    } catch (e){
      Sync.apiError = String((e && e.message) || e);
      Sync.apiSource = false;
      /* the failure has to reach the screen even when the first paint already happened */
      try { ApiRead.showStrip(); } catch(e2) {}
      try { if (typeof render === 'function') render(); } catch(e2) {}
      return false;
    }
  },
  async run(){
    /* the API read comes first: it needs the server session, not a Drive connection, and it
       must not be blocked by the client's own gate or by this device having no Drive */
    if (ApiRead.on && await Sync.apiPull()) return { ok:true, source:'api' };
    if (!sessionAllowsWrite()) return { ok:false, why:'no-session' };
    if (!Sync.ready()) return { ok:false, why:'offline', apiError: Sync.apiError || '' };
    try { await Drive.flushDeletes(); } catch(e){}
    if (Sync.busy){
      Sync.queued = true;
      try { await Sync._running; } catch(e){}
      Sync.queued = false;
      if (Sync.busy){ try { await Sync._running; } catch(e){} }
      if (!Sync.ready()) return { ok:false, why:'offline' };
    }
    Sync.busy = true;
    Sync.startedAt = Date.now();
    Sync._running = Sync._round();
    try { return await Sync._running; }
    finally { Sync._running = null; }
  },
  async _round(){
    const st = Sync.state();
    const firstRun = !st.lastSyncAt;
    let result = null;
    try {
      try { await Sync.flushMedia(6); } catch(e){}
      for (let attempt = 1; attempt <= 3; attempt++){
        const file = await Sync.meta();
        /* nothing changed here and nothing changed on Drive: skip the read and the write
           entirely, which is most of the cost of an idle sync */
        if (file && st.lastVersion && st.lastVersion === file.version && Sync.localRev === st.syncedRev){
          st.lastSyncAt = Date.now(); st.pending = false;
          result = { ok:true, skipped:true, stats:{ changed:0, fromRemote:0, removed:0, restored:0, conflicts:0, localWon:0, remoteWon:0, keptLocal:0, newIds:[], conflictIds:[] }, attempt };
          st.lastResult = result.stats;
          Sync.saveState();
          break;
        }
        const remote = file ? await Sync.readDoc(file) : null;
        const { doc, stats } = Sync.mergeWith(remote);
        Sync.applying = true;
        Sync.apply(doc);
        save();
        Sync.applying = false;
        try {
          let body = JSON.stringify(doc);
          if (body.length > 4000000){
            /* keep the document writable: drop the cached copy of any media whose original is
               already in Drive, and leave the rest for the next run */
            let trimmed = 0;
            (doc.projects || []).forEach(p => (p.media || []).forEach(m => {
              if (m.src && m.driveId){ delete m.src; trimmed++; }
            }));
            body = JSON.stringify(doc);
            if (trimmed) stats.trimmed = trimmed;
          }
          const meta = await Sync.writeDoc(file, doc, file ? file.etag : '');
          st.lastSyncAt = Date.now(); st.lastResult = stats; st.pending = false; Sync.lastError = '';
          st.lastVersion = (meta && meta.version) || 0;
          st.syncedRev = Sync.localRev;
          Sync.saveState();
          result = { ok:true, stats, attempt };
          /* the very first sync shows him what happened, so nothing appears out of nowhere */
          if (firstRun && stats.changed){ setTimeout(() => { try { if (typeof openSheet === 'function') A.syncInfo(); } catch(e){} }, 700); }
          break;
        } catch(e){
          if (String(e.message) === 'sync-conflict'){ continue; }   /* another device wrote first: read again and re-merge */
          throw e;
        }
      }
      if (!result) result = { ok:false, why:'conflict' };
    } catch(e){
      Sync.lastError = String((e && e.message) || e);
      st.pending = true;
      Sync.saveState();
      result = { ok:false, why:Sync.lastError };
    } finally {
      Sync.busy = false;
      /* the first round of this page session decides what the empty library screen means:
         once it is over, an empty library is the truth and the empty state may show */
      const firstRound = !Sync.done;
      Sync.done = (Sync.done || 0) + 1;
      /* a pull that changed the library has to show up on screen at once: a phone that just
         got its work back must not sit on an empty home screen until he reloads */
      const pulled = !!(result && result.stats && (result.stats.fromRemote || result.stats.removed || result.stats.restored));
      const lbEl = document.getElementById('lb');
      const uiBusy = (typeof sheetOpen !== 'undefined' && sheetOpen) || (lbEl && lbEl.classList.contains('on'));
      const showIt = location.hash.indexOf('/settings') === 0 || (pulled && !uiBusy) || (firstRound && !uiBusy);
      if (typeof render === 'function' && showIt) { try { render(); } catch(e){} }
      if (Sync.queued){ Sync.queued = false; Sync.schedule(); }
    }
    return result;
  },

  /* ---------- UI ---------- */
  cardHTML(){
    if (!Session.signedIn()) return `<div class="card cardpad" style="margin-top:14px">
      <div class="row" style="gap:10px">
        <span style="width:40px;height:40px;border-radius:14px;display:grid;place-items:center;flex:0 0 auto;
          background:var(--surface2);border:1px solid var(--line);color:var(--ink3)">${icon('reset',20)}</span>
        <span class="grow"><b style="font-size:14.5px">المزامنة متوقفة مؤقتًا</b>
          <small class="muted" style="display:block;margin-top:3px">على الجهاز ده</small></span>
      </div>
      <p class="hint" style="margin:10px 0 0">كل شغلك على الجهاز ده محفوظ زي ما هو. أول ما تدخل بحسابك هيتزامن مع درايف حسابك، ومفيش حاجة بتترفع قبل كده.</p>
    </div>`;
    const on = Drive.connected();
    const st = Sync.state();
    const last = st.lastResult;
    return `<div class="card cardpad" style="margin-top:14px">
      <div class="row" style="gap:10px">
        <span style="width:40px;height:40px;border-radius:14px;display:grid;place-items:center;flex:0 0 auto;
          background:${on?'var(--olive-soft)':'var(--surface2)'};border:1px solid ${on?'var(--olive-line)':'var(--line)'};color:${on?'var(--olive-dp)':'var(--ink3)'}">${icon('reset',20)}</span>
        <span class="grow"><b style="font-size:14.5px">المزامنة</b>
          <small class="muted" style="display:block;margin-top:3px">${esc(Sync.statusText())}</small></span>
        ${on ? `<button class="btn sm tonal" onclick="A.syncNow(this)">زامن دلوقتي</button>` : ''}
      </div>
      <p class="hint" style="margin:10px 0 0">${on
        ? 'المشاريع والبوستات وشغل الورشة بيتحفظوا في الدرايف. لو جهازين عدّلوا نفس الحاجة، الأحدث بيفضل والقديم بيتحفظ كنسخة سابقة.'
        : 'اربط الدرايف عشان شغلك يبان على أي موبايل أو متصفح.'}</p>
      ${last && last.changed ? `<button class="btn sm block" style="margin-top:10px;background:#fff;border:1px solid var(--line);color:var(--ink2)" onclick="A.syncInfo()">اللي حصل في آخر مزامنة</button>` : ''}
    </div>`;
  },
  findAny(type, id){
    if (type === 'project') return findProject(id);
    if (type === 'post') return findPost(id);
    return (DB.carousels || []).find(x => x.id === id);
  },
  chipHTML(type, id){
    const rec = Sync.findAny(type, id);
    if (!rec || !rec.prev || !rec.prev.length) return '';
    return `<button class="btn sm" style="margin-bottom:10px;background:#fff;border:1px solid var(--line);color:var(--ink2)" onclick="A.prevSheet('${type}','${id}')">${icon('reset',16)} نسخة سابقة (${rec.prev.length})</button>`;
  },
  prevSheetHTML(type, id){
    const rec = Sync.findAny(type, id);
    if (!rec) return '';
    const rows = (rec.prev || []).map((v, i) => {
      const when = new Date(v.at || 0);
      const label = when.toLocaleDateString('ar-EG', { day:'numeric', month:'long' }) + ' · ' + String(when.getHours() % 12 || 12) + ':' + String(when.getMinutes()).padStart(2, '0') + (when.getHours() >= 12 ? ' م' : ' ص');
      const title = type === 'post' ? (v.rec && v.rec.title) || '' : (v.rec && v.rec.name) || '';
      const sub = type === 'post' ? ((v.rec && v.rec.captionAr) || '').slice(0, 60) : ((v.rec && v.rec.notes) || '').slice(0, 60);
      return `<div class="lrow"><span class="ico">${icon('reset',20)}</span>
        <span class="grow"><b class="ell">${esc(title)}</b><small>${esc(label)}${sub ? ' · ' + esc(sub) : ''}</small></span>
        <button class="btn sm tonal" onclick="A.restorePrev('${type}','${id}',${i})">رجّعها</button></div>`;
    }).join('');
    return `<div class="sheethead"><div><h3>نسخ سابقة</h3>
        <p class="hint" style="margin-top:6px">كل مرة حد يعدّل نفس الحاجة من جهاز تاني، النسخة القديمة بتتحفظ هنا.</p></div>
      <button class="iconbtn plain" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="list">${rows || '<div class="lrow"><span class="grow">مفيش نسخ سابقة</span></div>'}</div>`;
  },
  summaryHTML(){
    const st = Sync.state();
    const s = st.lastResult || {};
    const line = (n, t) => n ? `<div class="lrow"><span class="grow"><b>${t}</b></span><span class="muted">${n}</span></div>` : '';
    const conflicts = (s.conflictIds || []).map(c => {
      const rec = c.type === 'project' ? findProject(c.id) : c.type === 'post' ? findPost(c.id) : (DB.carousels || []).find(x => x.id === c.id);
      const name = rec ? (rec.name || rec.title) : c.id;
      return `<div class="lrow"><span class="ico">${icon('reset',20)}</span><span class="grow"><b class="ell">${esc(name)}</b>
        <small>اتعدل من جهازين — اللي فاز: ${c.winner === 'local' ? 'التعديل اللي على الموبايل ده' : 'التعديل اللي على الجهاز التاني'}</small></span></div>`;
    }).join('');
    return `<div class="sheethead"><div><h3>اللي حصل في آخر مزامنة</h3>
        <p class="hint" style="margin-top:6px">${esc(Sync.statusText())}</p></div>
      <button class="iconbtn plain" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="list">
        ${line(s.fromRemote, 'حاجات جديدة جت من الدرايف')}
        ${line(s.conflicts, 'حاجات اتعدلت من جهازين واتحلّت')}
        ${line(s.removed, 'حاجات اتمسحت')}
        ${line(s.restored, 'حاجات رجعت')}
        ${line(s.keptLocal, 'حاجات على الموبايل ده بس')}
        ${conflicts}
        ${(!s.fromRemote && !s.conflicts && !s.removed && !s.restored) ? '<div class="lrow"><span class="grow">كل حاجة كانت متزامنة</span></div>' : ''}
      </div>`;
  },
  statusText(){
    if (!Session.signedIn()) return 'مش داخل بحساب';
    /* a pass that ended with items still waiting is not a finished sync: say how many, and why */
    try {
      if (typeof FirstPass !== 'undefined' && !FirstPass.running && FirstPass.pending().length){
        const todo = FirstPass.pending();
        const left = todo.length;
        /* the reason must describe what is actually left now, not what a past pass said */
        const noCopy = todo.filter(j => (j.m.driveError || '') === 'no-local-copy').length;
        const why = (noCopy === left)
          ? (left + ' مرفق مفيش له نسخة على التليفون')
          : ((FirstPass.lastStop && FirstPass.lastStop.reason) || '');
        return 'فاضل ' + left + ' مرفق ما اترفعوش' + (why ? ' — ' + why : '');
      }
    } catch(e){}
    /* when a write is refused, Sync says why it is not running */
    if (!sessionAllowsWrite() && !(typeof FirstPass !== 'undefined' && FirstPass.running))
      return Session.state === 'readonly' ? 'الرفع واقف: التطبيق مقفول للقراءة' : 'الرفع واقف: محتاج تدخل بحسابك تاني';
    const st = Sync.state();
    if (!Drive.connected()) return 'مش متصل بالدرايف';
    /* say how long it has been going, not just that it is going */
    if (Sync.busy){
      const secs = Math.max(0, Math.round((Date.now() - (Sync.startedAt || Date.now())) / 1000));
      return secs >= 1 ? 'بيزامن… من ' + secs + ' ثانية' : 'بيزامن…';
    }
    if (Sync.queued) return 'في مزامنة مستنية دورها';
    if (st.pending && Sync.lastError) return 'آخر مزامنة فشلت — هنجرب تاني';
    if (!st.lastSyncAt) return 'لسه مزامنش';
    const d = new Date(st.lastSyncAt);
    const t = String(d.getHours() % 12 || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + (d.getHours() >= 12 ? ' م' : ' ص');
    return 'آخر مزامنة ' + t;
  }
};


/* ---------- sync actions ---------- */
Object.assign(A, {
  async syncNow(btn){
    if (!Sync.ready()){ toast('اربط الدرايف الأول'); return; }
    if (btn){ btn.disabled = true; btn.textContent = 'بيزامن…'; }
    const r = await Sync.run();
    if (btn){ btn.disabled = false; btn.textContent = 'زامن دلوقتي'; }
    if (!r.ok){
      toast(r.why === 'conflict' ? 'حد تاني كان بيعدّل في نفس اللحظة — جرب تاني' : 'المزامنة مش راضية تكمل، جرب تاني');
      render(); return;
    }
    const s = r.stats, bits = [];
    if (s.fromRemote) bits.push(s.fromRemote + ' جديد');
    if (s.conflicts) bits.push(s.conflicts + ' اتحل');
    if (s.removed) bits.push(s.removed + ' اتمسح');
    toast(bits.length ? 'اتزامن: ' + bits.join(' · ') : 'كله متزامن');
    render();
  },
  syncInfo(){ openSheet(Sync.summaryHTML()); },
  prevSheet(type, id){ openSheet(Sync.prevSheetHTML(type, id)); },
  restorePrev(type, id, i){
    const rec = Sync.findAny(type, id);
    if (!rec || !rec.prev || !rec.prev[i]) return;
    const back = rec.prev[i].rec;
    if (!back) return;
    const rest = rec.prev.filter((_, k) => k !== i);
    const next = Object.assign({}, back, { prev:rest, updatedAt: Date.now() });
    if (type === 'project'){
      const idx = DB.projects.findIndex(p => p.id === id);
      if (idx > -1) DB.projects[idx] = Sync.projectIn(next, DB.projects[idx]);
    } else if (type === 'post'){
      const idx = DB.posts.findIndex(t => t.id === id);
      if (idx > -1) DB.posts[idx] = Sync.postIn(next);
    } else {
      const idx = (DB.carousels || []).findIndex(c => c.id === id);
      if (idx > -1) DB.carousels[idx] = Sync.carouselIn(next, DB.carousels[idx]);
    }
    save(); A.closeSheet(); render(); toast('رجعت النسخة القديمة');
  }
});

// >>> API-WRITE
/* The write half of the server path. POST /api/data takes {changes:[{kind,id,rev,deletedAt,data}]}
   and applies each record when its rev is at least the stored one. Until now the client only ever
   read from it, so a saved project lived in this browser alone: reload it and it was there, open
   the app anywhere else and it was not. This sends what changed after every save. */
window.ApiWrite = {
  on: false, pending: false, timer: null, lastError: '', lastOk: 0,
  boot(readOn){ this.on = !!readOn; },
  changesFromDb(){
    const rev = Math.floor(Date.now() / 1000);
    const out = [];
    const seen = new Set();
    const add = (kind, rec) => {
      if (!rec || !rec.id) return;
      const id = String(rec.id);
      const key = kind + ':' + id;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ kind, id, rev, deletedAt: rec.deletedAt || 0, data: rec });
    };
    (DB.projects || []).forEach(p => {
      add('project', p);
      (p.media || []).forEach(m => add('media', m));
    });
    (DB.posts || []).forEach(p => add('post', p));
    (DB.carousels || []).forEach(c => add('carousel', c));
    (DB.clients || []).forEach(c => add('client', c));
    if (DB.settings) add('setting', Object.assign({ id: 'app' }, DB.settings));
    return out.slice(0, 300);
  },
  /* one push per quiet moment, never one per keystroke */
  soon(){
    if (!(ApiRead && ApiRead.on)) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; this.push().catch(() => {}); }, 900);
  },
  async push(){
    if (!(ApiRead && ApiRead.on) || this.pending) return { skipped: true };
    const changes = this.changesFromDb();
    if (!changes.length) return { skipped: true };
    this.pending = true;
    try {
      const r = await fetch('/api/data', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ changes })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j || !j.ok) throw new Error((j && j.error) || ('http' + r.status));
      this.lastError = '';
      this.lastOk = Date.now();
      this.lastResult = { applied: j.applied || 0, conflicts: j.conflicts || 0, rejected: j.rejected || 0 };
      return this.lastResult;
    } catch (e) {
      this.lastError = String((e && e.message) || e);
      return { error: this.lastError };
    } finally {
      this.pending = false;
    }
  }
};
// <<< API-WRITE
