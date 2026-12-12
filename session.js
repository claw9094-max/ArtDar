/* ---------- الجلسة: البوابة ----------
   The app does not work without a Google session. This module is the only place that
   knows how a token is obtained; every other part of the app asks Session.token() and
   never learns how the token arrived. Swapping the GIS tap for a Worker-backed
   authorization-code + PKCE flow later means rewriting token() and nothing else.

   States: signedout (gate), signing, ready (token in hand, writes allowed),
   expired (token could not be renewed: gate with one line), readonly (the first upload
   pass did not finish: library visible, writes shut). */
const Session = {
  state: 'booting',      /* nothing is painted until boot() knows whether a session exists */
  refused: false,
  lastError: '',
  internal: 0,          /* boot maintenance may touch the cache before anyone signs in */
  onExpired: null,
  tokenTimeout: 60000,   /* ms; a re-ask that never answers must surface as a refusal */

  signedIn(){ if (window.__NOGATE) return true; return this.state === 'ready' || this.state === 'readonly' || this.state === 'expired'; },
  canSee(){ if (window.__NOGATE) return true; return this.state === 'ready' || this.state === 'readonly'; },
  canWrite(){
    /* a pass that has overrun its own deadline is not a reason to keep the app read-only:
       the uploads that are stuck are reported as errors, the library stays editable */
    const pass = typeof FirstPass !== 'undefined' && FirstPass.running && !FirstPass.stuck();
    if (window.__NOGATE) return !pass;
    return this.state === 'ready' && !pass;
  },

  /* the session id the proxy gave us; the refresh token never reaches this file */
  sid(){ try { return localStorage.getItem('artdar.sid') || ''; } catch(e){ return ''; } },
  setSid(v){ try { v ? localStorage.setItem('artdar.sid', v) : localStorage.removeItem('artdar.sid'); } catch(e){} },
  /* a server session is the real condition: with a session the Worker holds storage, so the
     absence of a Google client id no longer means "local only" */
  serverAuth(){ return !window.__AUTH_STUB && (!Drive.mock() || !!this.sid()); },

  /* boot: finish a returning sign-in, then bring a known session back without a tap */
  async boot(){
    try {
      await this._boot();
    } catch(e){
      if (this.state === 'booting') this.state = 'signedout';
      try { render(); } catch(e2){}
    }
  },
  async _boot(){
    if (window.__NOGATE){ this.state = 'ready'; render(); return; }
    if (Drive.mock()){ this.state = 'signedout'; render(); return; }
    const q = new URLSearchParams(location.search);
    const auth = q.get('auth');
    if (auth){
      try { history.replaceState(null, '', location.pathname + location.hash); } catch(e){}
      if (auth === 'ok'){
        try {
          const r = await fetch('/api/session');
          const j = await r.json().catch(() => ({}));
          if (j && j.signedIn && j.sid) this.setSid(j.sid);
        } catch(e){}
      } else {
        this.refused = true; this.lastError = 'auth_' + auth;
      }
    }
    if (!this.sid()){
      try {
        const r = await fetch('/api/auth/me', { credentials:'same-origin' });
        const j = await r.json().catch(() => ({}));
        if (j && j.signedIn && j.sid) this.setSid(j.sid);
      } catch(e){}
    }
    if (!this.sid()){ this.state = 'signedout'; render(); return; }
    /* Storage is the Worker's owner token, not a per-user Drive token. A valid user session is
       enough to be ready, so the render path never waits on the network: the app paints what it
       already has, and the sync runs afterwards. A per-user token is only needed for legacy
       Google file ids, so it is fetched lazily where one is actually used, never here. */
    this.state = 'ready'; this.localOnly = false;
    if (this.sid()) DB.drive = Object.assign({}, DB.drive, { connected:true, at:Date.now() });
    try { save(true); } catch(e){}
    render(); FirstPass.begin();
    this.verify();
  },

  /* A stored sid is only a hint: the server may have ended that session (signed out on
     another device, expired). Ask once in the background; a clear "not signed in" sends the
     app back to the gate instead of leaving it on screens that can never load. */
  async verify(){
    try {
      const r = await fetch('/api/auth/me', { credentials:'same-origin', cache:'no-store' });
      if (!r.ok) return;
      const j = await r.json().catch(() => null);
      if (j && j.signedIn === false) this.lost();
      else if (j && j.signedIn){
        if (j.sid && j.sid !== this.sid()) this.setSid(j.sid);
        /* who is signed in, for the settings line: the email is his own, kept on his device */
        if (j.user && j.user.email){
          const was = this.who();
          try { localStorage.setItem('artdar.who', JSON.stringify({ email: j.user.email, name: j.user.name || '' })); } catch(e){}
          if (was.email !== j.user.email){ try { render(); } catch(e){} }
        }
      }
    } catch(e){}
  },

  who(){ try { return JSON.parse(localStorage.getItem('artdar.who') || '{}') || {}; } catch(e){ return {}; } },

  /* the server refused this session: drop the stale sid, keep the device copy, show the gate */
  lost(){
    if (window.__NOGATE || this._losing) return;
    if (!(this.state === 'ready' || this.state === 'readonly' || this.state === 'expired')) return;
    this._losing = true;
    this.setSid('');
    try { localStorage.removeItem('artdar.who'); } catch(e){}
    Drive.token = null; Drive.exp = 0;
    try { DB.drive = { connected:false, account:'', folderId:'' }; } catch(e){}
    try { if (typeof Sync !== 'undefined'){ Sync.apiError = ''; } if (typeof ApiRead !== 'undefined') ApiRead.showStrip(); } catch(e){}
    try { if (typeof Up !== 'undefined'){ Up.queue.length = 0; Up.failed.clear(); Up.total = 0; Up.sent = 0; } } catch(e){}
    try { if (typeof A !== 'undefined' && A.closeLightbox && document.body.classList.contains('lbopen')) A.closeLightbox(); } catch(e){}
    try { if (typeof A !== 'undefined' && A.closeSheet) A.closeSheet(); } catch(e){}
    this.state = 'signedout';
    try { render(); } catch(e){}
    try { if (typeof upBar === 'function') upBar(); } catch(e){}
    toast('الدخول انتهى — ادخل تاني بحسابك. شغلك اللي على الجهاز زي ما هو');
    setTimeout(() => { this._losing = false; }, 3000);
  },

  /* the one call that yields a usable token */
  async token(){
    if (Drive.mock()) return 'mock';
    if (Drive.token && Date.now() < Drive.exp) return Drive.token;
    /* a refused token is not retried on every paint: sign-in is identity only, so the per-user
       Google token normally does not exist, and asking for it once per picture put 170 POSTs
       into one page life. One attempt a minute is enough to notice a real change. */
    if (this.refused && Date.now() < (this.refusedUntil || 0)) return null;
    if (this.serverAuth() && this.sid()){
      try {
        const r = await fetch('/api/token', { method:'POST', headers:{ 'x-artdar-user': this.sid() } });
        const j = await r.json().catch(() => ({}));
        if (r.status === 401) throw new Error((j && j.error) || 'invalid_grant');
        if (!r.ok || !j || !j.access_token) throw new Error((j && j.error) || 'no-token');
        Drive.token = j.access_token;
        Drive.exp = Date.now() + Math.max(60, (j.expires_in || 3600) - 60) * 1000;
        this.refused = false; this.refusedUntil = 0; this.lastError = '';
        return Drive.token;
      } catch(e){
        Drive.token = null; Drive.exp = 0;
        this.refused = true; this.refusedUntil = Date.now() + 60000;
        this.lastError = String((e && e.message) || e);
        /* A missing per-user Google token is normal here: sign-in is identity only, and the
           Worker holds the owner token that does the storing. Only the legacy Google path needs
           one, so this must never sign the app out or drop a valid session. */
        if (!this.serverAuth() && !this.localOnly && (this.state === 'ready' || this.state === 'readonly')) this.state = 'expired';
        try { if (this.onExpired) this.onExpired(); } catch(_){}
        return null;
      }
    }
    try {
      await Drive.loadGis();
      /* a GIS that never answers must not hang the gate: the promise below is raced
         against a clock, and a timeout is treated exactly like a refusal */
      const res = await Promise.race([new Promise((resolve, reject) => {
        let cli;
        try {
          cli = google.accounts.oauth2.initTokenClient({
            client_id: GD.clientId, scope: GD.scope, prompt: '',
            callback: r => (r && r.error) ? reject(new Error(r.error)) : resolve(r),
            /* GIS reports a blocked popup or a refused silent re-ask here and nowhere
               else: without this the promise never settles and the gate waits forever */
            error_callback: e => reject(new Error((e && (e.type || e.message)) || 'gis-error'))
          });
          cli.requestAccessToken();
        } catch(e){ reject(e); }
      }), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), this.tokenTimeout))]);
      if (!res || !res.access_token) throw new Error('no-token');
      Drive.token = res.access_token;
      Drive.exp = Date.now() + Math.max(60, (res.expires_in || 3600) - 60) * 1000;
      this.refused = false; this.lastError = '';
      return Drive.token;
    } catch(e){
      Drive.token = null; Drive.exp = 0;
      this.refused = true;
      this.lastError = String((e && e.message) || e);
      if (!this.localOnly && (this.state === 'ready' || this.state === 'readonly')) this.state = 'expired';
      try { if (this.onExpired) this.onExpired(); } catch(_){}
      return null;
    }
  },

  /* one tap, the GIS flow, then the library comes up */
  async signIn(){
    if (this.state === 'signing') return;
    const back = this.state;
    this.state = 'signing'; this.refused = false; this.lastError = '';
    try { render(); } catch(e){}
    if (this.serverAuth()){
      try {
        const r = await fetch('/api/auth/start');
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j || !j.url) throw new Error((j && j.error) || 'start_failed');
        location.assign(j.url);
        return;
      } catch(e){
        this.state = back === 'expired' ? 'expired' : 'signedout';
        this.refused = true; this.lastError = String((e && e.message) || e);
        try { render(); } catch(_){}
        return;
      }
    }
    try {
      const r = await Drive.connect();
      if (r === 'off'){ this.state = back === 'expired' ? 'expired' : 'signedout'; render(); return; }
      if (!Drive.token && !Drive.mock()) throw new Error('no-token');
      DB.drive = Object.assign({}, DB.drive, { connected: true, at: Date.now() });
      this.state = 'ready';
      try { save(true); } catch(e){}
      render();
      FirstPass.begin();
    } catch(e){
      this.state = back === 'expired' ? 'expired' : 'signedout';
      this.refused = true;
      this.lastError = String((e && e.message) || e);
      render();
    }
  },

  /* sign out wipes the cache only when Drive is confirmed to hold everything */
  async signOut(){
    let pending = 0;
    try { pending = FirstPass.pending().length; } catch(e){ pending = 0; }
    const lastSync = (DB.sync && DB.sync.lastSyncAt) || 0;
    if (pending > 0 || !lastSync){
      const why = pending
        ? 'فيه ' + pending + ' مرفق لسه ما اترفعوش على درايف'
        : 'لسه ما اتعملتش مزامنة كاملة';
      openSheet(`<div class="sheethead"><div><h3>مش هينفع تخرج دلوقتي</h3></div>
          <button class="iconbtn plain" onclick="A.closeSheet()">${icon('close',20)}</button></div>
        <p class="hint" style="margin:0 0 12px">${esc(why)}. لو خرجت دلوقتي الحاجات دي مش هتوصل لحسابك، وهتفضل على الجهاز ده بس.</p>
        <div class="row" style="gap:8px">
          <button class="btn tonal grow" onclick="A.closeSheet()">رجوع</button>
          <button class="btn primary grow" onclick="A.closeSheet();Session.retryPass()">جرّب تاني</button>
        </div>
        <button class="btn ghost block" style="margin-top:10px" onclick="A.closeSheet();Session.signOutAnyway()">اخرج على أي حال</button>
        <p class="hint" style="margin-top:8px">«اخرج على أي حال» بيسيب كل حاجة على الجهاز ده زي ما هي، ومش بيمسح حاجة.</p>`);
      return;
    }
    return this._finishSignOut();
  },

  /* the guard is there so a sign-out cannot lose an upload; it must not become a locked
     door. This is the same sign-out, with the device copy left exactly as it is. */
  async signOutAnyway(){ return this._finishSignOut(); },

  async _finishSignOut(){
    try {
      if (this.serverAuth() && this.sid()){
        await fetch('/api/logout', { method:'POST', headers:{ 'x-artdar-user': this.sid() } });
      }
    } catch(e){}
    this.setSid('');
    try { localStorage.removeItem('artdar.who'); } catch(e){}
    /* the device copy stays. A sign-out must never be the thing that loses a project that
       had not reached the server yet, and the cached media blobs are the only copy of those
       pictures a signed-out device can still show. */
    try { if (!DB.settings) DB.settings = { seeded:true, onboarded:true }; } catch(e){}
    try { DB.drive = { connected:false, account:'', folderId:'' }; } catch(e){}
    Drive.token = null; Drive.exp = 0;
    this.state = 'signedout';
    try { render(); } catch(e){}
    toast('خرجت. شغلك اللي على الجهاز ده زي ما هو');
  },

  async retryPass(){
    if (this.state === 'readonly') this.state = 'ready';
    try { FirstPass.begin(); } catch(e){}
    /* the button used to close the sheet and re-run nothing he could see, so the same
       warning came back with no reason. Now it waits for the pass and reports what is left */
    await new Promise(r => setTimeout(r, 1500));
    let pending = 0; try { pending = FirstPass.pending().length; } catch(e){}
    toast(pending ? ('لسه فيه ' + pending + ' مرفق مش عارف يرفع — الأصل مش على التليفون') : 'كل حاجة اترفعت');
    try { render(); } catch(e){}
  }
  ,
  /* Is there a network we can actually use? navigator.onLine only says a radio is up, and the
     case that hurts him is a phone that reports a network and reaches nothing. So the gate asks
     the server once, with a short deadline, and treats a failure or a timeout as offline. */
  net: 'checking',
  probeNet(){
    const finish = v => {
      if (this.net === v) return;
      this.net = v;
      try { if (!this.canSee()) render(); } catch(e){}
    };
    try { if (typeof navigator !== 'undefined' && navigator.onLine === false){ this.net = 'offline'; return; } } catch(e){}
    this.net = 'checking';
    let done = false;
    const settle = v => { if (done) return; done = true; try { clearTimeout(timer); } catch(e){} finish(v); };
    const timer = setTimeout(() => settle('offline'), 3500);
    try {
      /* the query string is deliberate: the service worker caches the shell and would answer a
         cached 200 for this path, which would call a dead connection online */
      fetch('/api/config?ping=' + Date.now(), { cache:'no-store', method:'GET' }).then(r => settle(r && r.ok ? 'online' : 'offline')).catch(() => settle('offline'));
    } catch(e){ settle('offline'); }
  }
};

/* ask once at startup, then again whenever the radio changes: the gate's local entry
   depends on this answer, and a phone that reports a network it cannot use must count as offline */
try {
  Session.probeNet();
  addEventListener('offline', function(){ Session.net = 'offline'; try { if (!Session.canSee()) render(); } catch(e){} });
  addEventListener('online', function(){ try { Session.probeNet(); } catch(e){} });
} catch(e){}

/* the one gate: nothing is written to the cache without a session */
function sessionAllowsWrite(){ return Session.canWrite() || Session.state === 'signing' || Session.internal > 0; }
function needSignIn(){
  try {
    if (Session.state === 'booting') return;
    if (Session.state === 'ready' || Session.state === 'signing') return;
    if (Session.state !== 'expired') Session.state = Session.state === 'readonly' ? 'readonly' : 'signedout';
    render();
  } catch(e){}
}

/* ---------- شاشة الدخول ---------- */
/* the shell that shows while the session is still being established: no sign-in words,
   no button, nothing that disappears a moment later */
function viewBooting(){
  return `${brandHead()}
  <div class="pad">
    <div class="section">
      <div class="card cardpad" style="min-height:200px"></div>
    </div>
  </div>`;
}
/* does this device hold work of his? the gate's words depend on it, and so does the
   local read-only entry: an empty device gets the Drive sentence, a device with work gets
   the truth about where that work is */
function deviceHasWork(){
  try {
    return ((DB.projects || []).length + (DB.posts || []).length + (DB.carousels || []).length
      + ((DB.clients || []).length)) > 0;
  } catch(e){ return false; }
}
function viewSignIn(){
  const expired = Session.state === 'expired';
  const hasWork = deviceHasWork();
  /* his rule: the local entry exists for the no-network case only. While the reachability
     check is still running the card shows the sign-in button alone, then redraws itself if
     the check comes back offline. */
  const offline = Session.net === 'offline';
  let title, msg;
  if (hasWork){
    title = expired ? 'الجلسة انتهت، وشغلك موجود' : 'شغلك اللي على الجهاز ده موجود';
    msg = expired
      ? 'اللي على التليفون ده محفوظ زي ما هو. ادخل تاني وكل حاجة ترجع زي ما كانت، واللي مستني يترفع هيكمّل لوحده.'
      : 'اللي عملته على التليفون ده محفوظ زي ما هو. أول ما تدخل بحسابك بيتضم لشغلك اللي في الدرايف، ومش بيتشال ولا بيتستبدل.';
    if (offline) msg = 'مفيش نت دلوقتي، وشغلك اللي على الجهاز موجود ومقروء. الرفع والمزامنة هيستنوا لما النت يرجع.';
  } else {
    title = 'ادخل بجوجل عشان تشوف شغلك';
    msg = 'شغلك كله في درايف حسابك. ادخل عشان تشوفه.';
  }
  return `${brandHead()}
  <div class="pad">
    <div class="section">
      <div class="card cardpad" style="text-align:center">
        <span style="display:inline-grid;place-items:center;width:56px;height:56px;border-radius:20px;margin:6px auto 14px;
          background:var(--olive-soft);border:1px solid var(--olive-line);color:var(--olive-dp)">${icon('cloud',26)}</span>
        <p class="gatetitle">${esc(title)}</p>
        <p class="hint" style="margin:0 0 16px">${esc(msg)}</p>
        <button class="btn primary block" onclick="A.signIn()">دخول بجوجل</button>
        ${hasWork && offline ? '<button class="gatelink" type="button" onclick="A.openLocal()">افتح شغلي من غير ما أدخل</button>' : ''}
        ${Session.state === 'signing' ? '<p class="hint" style="margin-top:12px">بيفتح جوجل…</p>' : ''}
      </div>
    </div>
  </div>`;
}

/* the read-only path: the library that is already on this device, with no server session.
   It creates no session, reaches no Drive and writes nothing; every write still refuses. */
function showReadBar(){
  try {
    let el = document.getElementById('readbar');
    if (!el){
      el = document.createElement('div');
      el.id = 'readbar';
      el.setAttribute('role','status');
      document.body.appendChild(el);
      document.body.classList.add('has-readbar');
    }
    el.innerHTML = '<span>مقفول للقراءة. شغلك محفوظ على الجهاز، والرفع والمزامنة محتاجين دخول.</span>'
      + '<button id="readbar-in" type="button">دخول بجوجل</button>';
    const b = el.querySelector('#readbar-in');
    if (b) b.onclick = function(){ try { A.signIn(); } catch(e){} };
    const h = el.offsetHeight || 46;
    document.body.style.setProperty('--readbar-h', h + 'px');
  } catch(e){}
}
function hideReadBar(){
  try {
    const el = document.getElementById('readbar');
    if (el) el.remove();
    document.body.classList.remove('has-readbar');
    document.body.style.removeProperty('--readbar-h');
  } catch(e){}
}
A.openLocal = function(){
  /* reading only: no session, no Drive, no writes. The bar says so and offers the way in. */
  Session.localOnly = true;
  Session.state = 'readonly';
  try { render(); } catch(e){}
  try { showReadBar(); } catch(e){}
};
A.signIn = function(){ Session.signIn(); };
A.signOut = function(){ Session.signOut(); };

/* ---------- أول رفعة: شغله اللي على التليفون ----------
   Runs once, after the first successful sign-in. It never deletes or moves anything on
   the phone: an item is only marked done when Drive has returned an id for it, so the
   pass resumes by construction (the state is the id on the record) and a failure simply
   stays in the list for the next open. */
const FirstPass = {
  running: false,
  startedAt: 0,
  total: 0,
  done: 0,
  failed: 0,
  /* one upload may not hang the whole pass, and the pass may not hang the app: a request
     that never answers used to leave running=true for ever, which kept canWrite() false and
     the app read-only with a red bar and no way out */
  ITEM_MS: 90000,
  PASS_MS: 600000,
  stuck(){ return !!(this.running && this.startedAt && (Date.now() - this.startedAt) > this.PASS_MS); },

  pending(){
    const out = [];
    (DB.projects || []).forEach(p => (p.media || []).forEach(m => { if (m && !m.sample && !m.driveId) out.push({ p, m }); }));
    (DB.carousels || []).forEach(c => (c.items || []).forEach(m => { if (m && !m.sample && !m.driveId) out.push({ p:{ id:'studio', name:'الورشة', driveFolderId:DB.drive && DB.drive.studioFolderId }, m }); }));
    return out;
  },

  paint(){
    let el = document.getElementById('firstpass');
    if (!this.running){
      if (el) el.remove();
      try { document.body.classList.remove('has-fp'); } catch(e){}
      return;
    }
    if (!el){
      el = document.createElement('div');
      el.id = 'firstpass';
      document.body.appendChild(el);
      try { document.body.classList.add('has-fp'); } catch(e){}
    }
    el.textContent = 'برفع شغلك على درايف · ' + this.done + ' من ' + this.total;
  },

  async begin(){
    if (this.running) return;
    if (!Session.signedIn() || Session.state === 'signing') return;
    this.running = true;
    this.startedAt = Date.now();
    this.done = 0; this.failed = 0;
    try {
      /* the document first, so his library appears even while media is still going up */
      try { await Sync.run(); } catch(e){}
      try { render(); } catch(e){}
      const todo = this.pending();
      this.total = todo.length;
      this.paint();
      if (this.total){
        let i = 0;
        const worker = async () => {
          while (i < todo.length){
            const job = todo[i++];
            try {
              await Promise.race([
                Drive.uploadMedia(job.p.id, job.m.id),
                new Promise((_, rej) => setTimeout(() => rej(new Error('upload-timeout')), this.ITEM_MS))
              ]);
              if (job.m.driveId) this.done++;
              else this.failed++;
            } catch(e){
              job.m.driveState = 'error';
              job.m.driveError = String((e && e.message) || e);
              this.failed++;
            }
            this.paint();
            try { save(true); } catch(e){}
          }
        };
        await Promise.all([worker(), worker(), worker()]);
      }
    } catch(e){
      this.failed++;
    } finally {
      this.running = false;
      this.startedAt = 0;
      const todo = this.pending();
      if (todo.length){
        /* the pass stopped with work left: it must never be reported as a finished sync, and
           every leftover item stays visible as an error instead of a silent tail */
        const noCopy = todo.filter(j => (j.m.driveError || '') === 'no-local-copy').length;
        const reason = noCopy
          ? (noCopy + ' مرفق مفيش له نسخة على التليفون')
          : (this.failed ? ('الرفع وقف عند ' + this.failed + ' مرفق') : 'الرفع اتقطع قبل ما يخلص');
        this.lastStop = { left: todo.length, reason, at: Date.now() };
        todo.forEach(j => { j.m.driveState = 'error'; if (!j.m.driveError) j.m.driveError = 'stopped-early'; });
        try { save(true); } catch(e){}
        if (Session.state === 'readonly') Session.state = 'ready';
        try { render(); } catch(e){}
        toast('فاضل ' + todo.length + ' مرفق ما اترفعوش — ' + reason);
      } else {
        this.lastStop = null;
        if (Session.state === 'readonly') Session.state = 'ready';
        try { render(); } catch(e){}
        toast(this.failed ? 'خلص الرفع' : 'شغلك بقى على درايف');
      }
      this.paint();
    }
  }
};
