/* ---------- ملف العملاء: one permanent file per client ----------
   A client is a single record with stable ids and section records inside it, shaped the
   way it will be stored in Drive: { id, name, phone, address, location, createdAt,
   updatedAt, sections:{ paints:[], carpets:[], fabrics:[], devices:[], electrical:[],
   carpentry:[], work:[], photos:[], payments:[] }, custom:[], notes }.
   Moving it to Drive later is a storage swap: same records, same ids, one document. */

const Clients = {
  sections: [
    { key:'paints',     title:'الدهانات',  icon:'edit',    fields:['code','room','surface','hex'] },
    { key:'carpets',    title:'السجاد',    icon:'layers',  fields:['room','size','model'] },
    { key:'fabrics',    title:'القماش',    icon:'pin',     fields:['code','use','hex'] },
    { key:'devices',    title:'الأجهزة',   icon:'video',   fields:['type','model','room','password','note'] },
    { key:'electrical', title:'الكهرباء',  icon:'sparkle', fields:['item','brand','note'] },
    { key:'carpentry',  title:'النجارة',   icon:'plan',    fields:['item','size','note'] },
  ],
  labels: {
    room:'الأوضة', surface:'الجزء', code:'الكود', hex:'اللون',
    size:'المقاس', model:'الموديل', kind:'النوع', type:'النوع', password:'الباسورد', use:'الاستخدام',
    note:'ملاحظة', item:'البند', brand:'الماركة', date:'التاريخ', what:'اللي اتعمل',
    who:'الصنايعي', label:'الاسم', url:'الرابط', amount:'المبلغ'
  },
  types: { hex:'color', password:'text', date:'date', amount:'number', url:'text' },

  all(){ if (!Array.isArray(DB.clients)) DB.clients = []; return DB.clients; },
  find(id){ return Clients.all().find(c => c.id === id) || null; },
  live(){ return Clients.all().filter(c => !c.deletedAt); },
  blank(name){
    const now = Date.now();
    return { id: uid('c'), v:1, name: name || '', phone:'', address:'', location:'',
      createdAt: now, updatedAt: now, sections: Clients.emptySections(), custom: [], notes:'' };
  },
  emptySections(){ const o = {}; Clients.sections.forEach(s => { o[s.key] = []; }); return o; },
  touch(c){ c.updatedAt = Date.now(); DBREV++; try { save(); } catch(e){} },
  sec(c, key){ if (!c.sections) c.sections = Clients.emptySections(); if (!Array.isArray(c.sections[key])) c.sections[key] = []; return c.sections[key]; },

  /* a password is stored like any other field and stays visible in the app, but it never
     leaves: not in the PDF he sends a client, not in the search index, not in a backup */
  SECRET: { password: true },
  isSecret(f){ return !!Clients.SECRET[f]; },
  /* every value a search can land on, flattened once per client */
  haystack(c){
    const bits = [c.name, c.phone, c.address, c.location, c.notes];
    Object.keys(c.sections || {}).forEach(k => (c.sections[k] || []).forEach(r => {
      Object.keys(r).forEach(f => { if (f !== 'id' && !Clients.isSecret(f)) bits.push(r[f]); });
    }));
    (c.custom || []).forEach(s => { bits.push(s.title); (s.items || []).forEach(i => bits.push(i.text)); });
    return bits.filter(Boolean).join(' ').toLowerCase();
  },
  hits(q){
    const t = String(q || '').trim().toLowerCase();
    if (!t) return [];
    const out = [];
    Clients.live().forEach(c => {
      const rows = [];
      Object.keys(c.sections || {}).forEach(k => (c.sections[k] || []).forEach(r => {
        const line = Clients.rowText(k, r, true);   /* never match on a password */
        if (line.toLowerCase().includes(t)) rows.push({ section:k, line });
      }));
      (c.custom || []).forEach(s => (s.items || []).forEach(i => {
        if (String(i.text || '').toLowerCase().includes(t)) rows.push({ section:s.title, line:i.text });
      }));
      if ([c.name, c.phone, c.address, c.location].some(v => String(v || '').toLowerCase().includes(t))) rows.unshift({ section:'بيانات العميل', line:[c.name, c.phone, c.address].filter(Boolean).join(' · ') });
      if (rows.length) out.push({ client:c, rows: rows.slice(0, 4), count: rows.length });
    });
    return out;
  },
  rowText(key, r, forExport){
    const s = Clients.sections.find(x => x.key === key);
    let fields = s ? s.fields.filter(f => f !== 'photo' && f !== 'hex') : Object.keys(r).filter(f => f !== 'id');
    if (forExport) fields = fields.filter(f => !Clients.isSecret(f));
    return fields.map(f => r[f]).filter(Boolean).join(' · ');
  },
  stripSecrets(db){
    const copy = JSON.parse(JSON.stringify(db || {}));
    (copy.clients || []).forEach(c => {
      Object.keys(c.sections || {}).forEach(k => (c.sections[k] || []).forEach(r => { delete r.password; }));
    });
    return copy;
  },
  count(c){
    let n = 0;
    Object.keys(c.sections || {}).forEach(k => { n += (c.sections[k] || []).length; });
    (c.custom || []).forEach(s => { n += (s.items || []).length; });
    return n;
  }
};

/* ---------- the tab ---------- */
function viewClients(){
  const q = Clients._q || '';
  const list = Clients.live();
  const head = `<div class="ttl"><h1>ملف العملاء</h1><div class="eyebrow">${list.length} عميل · ملف دائم لكل واحد</div></div>
    <div class="csearch">${icon('search',17)}<input id="cq" type="search" placeholder="دور على كود، مقاس، موديل، تليفون" value="${esc(q)}" oninput="A.clientsSearch(this.value)"></div>`;
  if (q && q.trim()){
    const res = Clients.hits(q);
    const rows = res.length ? res.map(r => `
      <a class="cres" href="#/client/${r.client.id}">
        <b>${esc(r.client.name || 'بدون اسم')}</b>
        <small>${r.count} نتيجة</small>
        ${r.rows.map(x => `<div class="cl"><span>${esc(x.section)}</span>${esc(x.line)}</div>`).join('')}
      </a>`).join('') : `<div class="cempty">مفيش حاجة بالاسم ده</div>`;
    return `<div class="cwrap">${head}<div class="clist">${rows}</div></div>`;
  }
  const tiles = list.map(c => {
    const n = Clients.count(c);
    return `<a class="cfolder" href="#/client/${c.id}">
      <div class="cico">${icon('folder',22)}</div>
      <div class="cname">${esc(c.name || 'بدون اسم')}</div>
      <div class="cnum">${n}</div>
    </a>`;
  }).join('');
  return `<div class="cwrap">${head}
    <div class="cgrid">${tiles}<button class="cfolder add" onclick="A.clientNew()"><div class="cico">${icon('plus',22)}</div><div class="cname">عميل جديد</div></button></div>
  </div>`;
}

function viewClient(id){
  try { setTimeout(() => { ClientsUI.hydrate(); }, 40); } catch(e){}
  const c = Clients.find(id);
  if (!c) return `<div class="cwrap"><div class="ttl"><h1>العميل مش موجود</h1></div><a class="btn" href="#/clients">رجوع</a></div>`;
  const info = `<div class="ccard">
    <div class="chead"><b>بيانات العميل</b><button class="iconbtn plain" aria-label="تعديل بيانات العميل" onclick="A.clientEdit('${c.id}')">${icon('edit',17)}</button></div>
    <div class="crow"><span>الاسم</span><b>${esc(c.name || '—')}</b></div>
    <div class="crow"><span>التليفون</span><b dir="ltr">${esc(c.phone || '—')}</b></div>
    <div class="crow"><span>العنوان</span><b>${esc(c.address || '—')}</b></div>
    <div class="crow"><span>الموقع</span><b>${esc(c.location || '—')}</b></div>
  </div>`;
  /* a section with nothing in it is one small chip in a row, not a whole card saying «لسه فاضي» */
  const emptyS = Clients.sections.filter(s => !Clients.sec(c, s.key).length);
  const emptyRow = emptyS.length ? `<div class="ccard"><div class="chead"><b>ضيف في قسم</b></div>
    <div class="emptysects">${emptyS.map(s => `<button onclick="A.clientAdd('${c.id}','${s.key}')">${icon('plus',14)} ${s.title}</button>`).join('')}</div></div>` : '';
  const blocks = Clients.sections.filter(s => Clients.sec(c, s.key).length).map(s => {
    const rows = Clients.sec(c, s.key);
    const body = rows.length ? rows.map(r => `
      <button class="crow tap" onclick="A.clientRow('${c.id}','${s.key}','${r.id}')">
        <span>${esc(Clients.rowText(s.key, r) || '—')}</span>
        ${s.fields.includes('hex') && r.hex ? `<i class="sw" style="background:${esc(r.hex)}"></i>` : ''}
      </button>`).join('') : `<div class="cempty small">لسه فاضي</div>`;
    return `<div class="ccard">
      <div class="chead"><b>${s.title}</b><span class="cn">${rows.length || ''}</span>
        <button class="iconbtn plain" aria-label="ضيف سطر" onclick="A.clientAdd('${c.id}','${s.key}')">${icon('plus',17)}</button></div>
      ${body}
    </div>`;
  }).join('');
  const custom = (c.custom || []).map(s => `
    <div class="ccard">
      <div class="chead"><b>${esc(s.title)}</b><span class="cn">${(s.items || []).length || ''}</span>
        <button class="iconbtn plain" aria-label="ضيف في القسم" onclick="A.clientCustomAdd('${c.id}','${s.id}')">${icon('plus',17)}</button>
        <button class="iconbtn plain" aria-label="امسح القسم" onclick="A.clientCustomDel('${c.id}','${s.id}')">${icon('trash',15)}</button></div>
      ${(s.items || []).map(i => `<div class="crow"><span>${esc(i.text)}</span>
        <button class="iconbtn plain" aria-label="امسح السطر" onclick="A.clientCustomItemDel('${c.id}','${s.id}','${i.id}')">${icon('close',13)}</button></div>`).join('') || `<div class="cempty small">لسه فاضي</div>`}
    </div>`).join('');
  return `<div class="cwrap">
    <div class="ctop"><a class="iconbtn plain" aria-label="رجوع" href="#/clients">${icon('back',20)}</a>
      <div class="ttl"><h1>${esc(c.name || 'بدون اسم')}</h1><div class="eyebrow">${Clients.count(c)} سطر · اتعدل ${whenShort(c.updatedAt)}</div></div>
      <button class="iconbtn plain" aria-label="خيارات العميل" title="خيارات" onclick="A.clientMenu('${c.id}')">${icon('dots',20)}</button></div>
    ${info}${blocks}${custom}${emptyRow}
    <div class="cacts">
      <button class="iconbtn" onclick="A.clientCustomNew('${c.id}')" aria-label="قسم جديد" title="قسم جديد">${icon('plus',19)}</button>
      <button class="btn" onclick="A.clientCopyFrom('${c.id}')">${icon('folder',16)} استورد قسم</button>
      <button class="iconbtn" onclick="A.clientPdf('${c.id}')" aria-label="نزّل PDF" title="PDF">${icon('download',19)}</button>
    </div>
  </div>`;
}

function whenShort(ts){
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleDateString('ar-EG', { day:'numeric', month:'short' });
}

/* ---------- sheets: add and edit ---------- */
const ClientsUI = {
  fieldInput(f, val, prefix){
    const id = (prefix || 'f_') + f;
    const label = Clients.labels[f] || f;
    const type = Clients.types[f] || 'text';
    if (type === 'color') return `<label class="cf"><span>${label}</span>
      <input id="${id}" type="color" value="${esc(val || '#cccccc')}"></label>`;
    if (type === 'number') return `<label class="cf"><span>${label}</span>
      <input id="${id}" type="number" inputmode="decimal" value="${esc(val || '')}"></label>`;
    if (type === 'date') return `<label class="cf"><span>${label}</span>
      <input id="${id}" type="date" value="${esc(val || '')}"></label>`;
    return `<label class="cf"><span>${label}</span>
      <input id="${id}" type="text" value="${esc(val || '')}" ${f === 'password' ? 'dir="ltr"' : ''}></label>`;
  },
  async hydrate(){
    const nodes = [...document.querySelectorAll('img[data-ph]')];
    for (const img of nodes){
      const k = img.getAttribute('data-ph');
      if (!k || img.dataset.done) continue;
      img.dataset.done = '1';
      try {
        const blob = await Orig.get(k);
        if (blob) img.src = URL.createObjectURL(blob);
      } catch(e){}
    }
  },
  read(fields, prefix){
    const out = {};
    fields.forEach(f => { const el = document.getElementById(prefix + f); if (el) out[f] = el.value.trim(); });
    return out;
  }
};

/* ---------- A handlers ---------- */
/* ---------- the client sheet as a real PDF ----------
   Each A4 page is drawn on a canvas with the app's own font, so Arabic shaping and RTL come
   from the browser instead of hand-written glyph runs; the pages are then wrapped in a PDF
   and the file goes to the share sheet. A password never reaches this code path. */
const ClientPDF = {
  W: 595.28, H: 841.89, M: 42, SCALE: 2.6, LH: 15.5,
  /* one type scale for the whole file, bigger than the 11px body it used to set: A4 read on a
     phone needs a body a thumb can follow, and one block per detail rather than a packed list */
  T: { body:13, bodyLH:19.5, label:9.5, sec:15.5, title:19, date:9.5, rowPad:8, secTop:22, secGap:9 },
  ink: '#1c1c18', soft: '#6c6f63', faint: '#9a9a90', line: '#e6e6dd',
  olive: '#aab96b', oliveDp: '#7f8f4a', head: '#4d5044',
  face(w, s){ return w + ' ' + s + 'px \'PlexAr\',\'IBM Plex Sans Arabic\',system-ui,sans-serif'; },
  async ready(){
    try { await Promise.all([400, 600, 700].map(w => document.fonts.load(this.face(w, 14)).catch(() => null))); } catch(e){}
    try { await document.fonts.ready; } catch(e){}
  },
  rr(ctx, x, y, w, h, r){
    const k = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + k, y);
    ctx.lineTo(x + w - k, y); ctx.arcTo(x + w, y, x + w, y + k, k);
    ctx.lineTo(x + w, y + h - k); ctx.arcTo(x + w, y + h, x + w - k, y + h, k);
    ctx.lineTo(x + k, y + h); ctx.arcTo(x, y + h, x, y + h - k, k);
    ctx.lineTo(x, y + k); ctx.arcTo(x, y, x + k, y, k);
    ctx.closePath();
  },
  wrap(ctx, text, maxW){
    const words = String(text == null ? '' : text).split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines = []; let cur = '';
    words.forEach(w => {
      const t = cur ? cur + ' ' + w : w;
      if (!cur || ctx.measureText(t).width <= maxW) cur = t;
      else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    return lines;
  },
  blocks(c){
    const out = [];
    const kv = (k, v) => { if (v && String(v).trim()) out.push({ t:'kv', k, v:String(v).trim() }); };
    kv('التليفون', c.phone); kv('العنوان', c.address); kv('الموقع', c.location);
    Clients.sections.forEach(s => {
      const rows = Clients.sec(c, s.key);
      if (!rows.length) return;
      out.push({ t:'sec', title:s.title });
      const hexCol = s.fields.includes('hex');
      rows.forEach(r => out.push({ t:'row', hexCol, hex:r.hex || '', text:Clients.rowText(s.key, r, true) }));
    });
    (c.custom || []).forEach(s => {
      const items = s.items || [];
      if (!items.length) return;
      out.push({ t:'sec', title:s.title || 'قسم' });
      items.forEach(i => out.push({ t:'row', hexCol:false, hex:'', text:i.text || '' }));
    });
    if (c.notes && String(c.notes).trim()){
      out.push({ t:'sec', title:'ملاحظات' });
      out.push({ t:'row', hexCol:false, hex:'', text:String(c.notes).trim() });
    }
    return out;
  },
  page(){
    const cv = document.createElement('canvas');
    cv.width = Math.round(this.W * this.SCALE);
    cv.height = Math.round(this.H * this.SCALE);
    const ctx = cv.getContext('2d');
    ctx.setTransform(this.SCALE, 0, 0, this.SCALE, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, this.W, this.H);
    ctx.textBaseline = 'alphabetic';
    try { ctx.direction = 'rtl'; } catch(e){}
    return { cv, ctx };
  },
  dateLine(){
    const MON = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    const d = new Date();
    const num = n => String(n).replace(/[0-9]/g, x => '٠١٢٣٤٥٦٧٨٩'[+x]);
    return num(d.getDate()) + ' ' + MON[d.getMonth()] + ' ' + num(d.getFullYear());
  },
  /* The header is the studio PDF's own: the same lifted black band, the same three fields and
     the same gold rule, so every file that leaves the app looks like one brand. The client's
     name, address and the apartment area sit in the band; the title and the date sit under it. */
  headOf(c){
    let area = '';
    try { area = (Studio.headFields ? Studio.headFields().area : '') || ''; } catch(e){}
    return { client: String(c.name || '').trim(), address: String(c.address || '').trim(), area };
  },
  /* his own lifted band, then the three fields he asked the header to carry. The studio PDF
     puts them in fixed boxes sized for short values; a client's address is longer than that, so
     here the boxes are measured from their own text and grow downward instead of clipping. */
  async brandBand(ctx, c){
    const head = this.headOf(c);
    const L = Studio.headLayout(ctx, this.W, head);
    const F = L.F, PW = this.W;
    const usable = PW - F.pad * 2 - F.gap * 2;
    const vFont = this.face(500, 12), lFont = this.face(500, 8.5);
    const wanted = [
      { label:'CLIENT',  value: head.client || '',  share: 0.36 },
      { label:'ADDRESS', value: head.address || '', share: 0.40 },
      { label:'AREA',    value: head.area ? ('= ' + head.area + ' m²') : '', share: 0.24 }
    ].filter(it => String(it.value).trim());
    if (!wanted.length) wanted.push({ label:'CLIENT', value:'—', share: 1 });
    const totalShare = wanted.reduce((n, it) => n + it.share, 0);
    const items = wanted.map(it => ({ label:it.label, value:it.value, share: it.share / totalShare }));
    ctx.font = vFont;
    items.forEach(it => { it.w = Math.round(usable * it.share); it.lines = this.wrap(ctx, it.value, it.w - 18); });
    const maxLines = Math.max.apply(null, items.map(i => i.lines.length));
    const boxH = Math.max(F.boxH, 24 + maxLines * 15);
    const stripH = F.padV * 2 + boxH;
    const Hh = L.topH + stripH + L.ruleH;
    ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, PW, Hh);
    const bandTop = await loadImg('/band-top.png');
    if (bandTop){ try { ctx.drawImage(bandTop, 0, 0, PW, L.topH); } catch(e){} }
    let x = PW - F.pad;
    items.forEach(it => {
      const bx = x - it.w;
      const by = L.topH + F.padV;
      ctx.fillStyle = '#141412';
      rrPath(ctx, bx, by, it.w, boxH, F.radius); ctx.fill();
      ctx.strokeStyle = '#3c3a31'; ctx.lineWidth = F.hair;
      rrPath(ctx, bx + F.hair / 2, by + F.hair / 2, it.w - F.hair, boxH - F.hair, F.radius); ctx.stroke();
      ctx.direction = 'ltr'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#8f8a7e'; ctx.font = lFont;
      ctx.fillText(it.label, bx + 9, by + 13);
      ctx.fillStyle = '#f2efe6'; ctx.font = vFont;
      it.lines.forEach((ln, i) => ctx.fillText(ln, bx + 9, by + 29 + i * 15));
      x = bx - F.gap;
    });
    const rule = await loadImg('/band-rule.png');
    if (rule){ try { ctx.drawImage(rule, 0, L.topH + stripH, PW, L.ruleH); } catch(e){} }
    try { ctx.direction = 'rtl'; } catch(e){}
    return Hh;
  },
  title(ctx, c, y){
    const R = this.W - this.M;
    ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    try { ctx.direction = 'rtl'; } catch(e){}
    ctx.fillStyle = this.head; ctx.font = this.face(700, this.T.title);
    ctx.fillText('ملف العميل', R, y + this.T.title);
    ctx.textAlign = 'left';
    ctx.fillStyle = this.faint; ctx.font = this.face(400, this.T.date);
    ctx.fillText(this.dateLine(), this.M, y + this.T.title);
    try { ctx.direction = 'rtl'; } catch(e){}
    ctx.strokeStyle = this.olive; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(this.M, y + this.T.title + 9); ctx.lineTo(R, y + this.T.title + 9); ctx.stroke();
    return y + this.T.title + 9 + this.T.secTop;
  },
  runningHead(ctx, c, y){
    const R = this.W - this.M;
    ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    try { ctx.direction = 'rtl'; } catch(e){}
    ctx.fillStyle = this.soft; ctx.font = this.face(600, 10.5);
    ctx.fillText('ملف العميل · ' + (c.name || ''), R, y + 10);
    ctx.strokeStyle = this.line; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(this.M, y + 18); ctx.lineTo(R, y + 18); ctx.stroke();
    return y + 30;
  },
  async build(c){
    await this.ready();
    const blocks = this.blocks(c);
    const T = this.T;
    const pages = [];
    let pg = this.page();
    let ctx = pg.ctx;
    const head = this.headOf(c);
    let y = 0;
    try {
      const Hh = await this.brandBand(ctx, c);
      y = this.title(ctx, c, Hh + 16);
    } catch(e){
      /* the band is decoration, not the file: if it cannot be drawn the details still are */
      ctx.textAlign = 'right'; ctx.fillStyle = this.ink; ctx.font = this.face(700, T.title);
      ctx.fillText(c.name || 'عميل', this.W - this.M, this.M + 18);
      y = this.M + 44;
    }
    const bottom = this.H - this.M - 18;
    const turn = () => {
      pages.push(pg); pg = this.page(); ctx = pg.ctx;
      y = this.runningHead(ctx, c, this.M - 12);
    };
    blocks.forEach((b, bi) => {
      if (b.t === 'kv'){
        ctx.font = this.face(500, T.body);
        const lines = this.wrap(ctx, b.v, this.W - 2 * this.M - 74);
        const h = Math.max(T.bodyLH, lines.length * T.bodyLH) + T.rowPad * 2;
        if (y + h > bottom) turn();
        ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
        try { ctx.direction = 'rtl'; } catch(e){}
        ctx.font = this.face(400, T.label); ctx.fillStyle = this.faint;
        ctx.fillText(b.k, this.W - this.M, y + T.rowPad + 10);
        ctx.font = this.face(600, T.body); ctx.fillStyle = this.ink;
        lines.forEach((ln, i) => ctx.fillText(ln, this.W - this.M - 74, y + T.rowPad + 10 + i * T.bodyLH));
        y += h;
        ctx.strokeStyle = this.line; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(this.M, y); ctx.lineTo(this.W - this.M, y); ctx.stroke();
        return;
      }
      if (b.t === 'sec'){
        /* a section never starts at the foot of a page: it takes its title and one row with it */
        let need = T.secTop + T.sec + 14;
        const nx = blocks[bi + 1];
        if (nx && nx.t === 'row'){
          ctx.font = this.face(500, T.body);
          need += this.wrap(ctx, nx.text || '—', this.W - 2 * this.M - 24).length * T.bodyLH + T.rowPad * 2;
        }
        if (y + need > bottom) turn();
        ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
        try { ctx.direction = 'rtl'; } catch(e){}
        ctx.fillStyle = this.head; ctx.font = this.face(700, T.sec);
        ctx.fillText(b.title, this.W - this.M - 12, y + T.secTop + T.sec);
        ctx.fillStyle = this.olive;
        this.rr(ctx, this.W - this.M - 4, y + T.secTop + 3, 4, T.sec - 2, 2); ctx.fill();
        y += T.secTop + T.sec + 8;
        ctx.strokeStyle = this.line; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(this.M, y); ctx.lineTo(this.W - this.M, y); ctx.stroke();
        y += T.secGap;
        return;
      }
      /* one detail per block: its own line height, its own padding, a hairline under it */
      const gut = b.hexCol ? 24 : 0;
      const right = this.W - this.M - gut;
      ctx.font = this.face(500, T.body);
      const lines = this.wrap(ctx, b.text || '—', right - this.M);
      const h = lines.length * T.bodyLH + T.rowPad * 2;
      if (y + h > bottom) turn();
      if (b.hex){
        const sx = this.W - this.M - 15;
        ctx.fillStyle = b.hex;
        this.rr(ctx, sx, y + T.rowPad + 1, 15, 15, 4); ctx.fill();
        ctx.strokeStyle = '#c9c9be'; ctx.lineWidth = 0.8;
        this.rr(ctx, sx, y + T.rowPad + 1, 15, 15, 4); ctx.stroke();
      }
      ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = this.ink;
      ctx.font = this.face(500, T.body);
      try { ctx.direction = 'rtl'; } catch(e){}
      lines.forEach((ln, i) => ctx.fillText(ln, right, y + T.rowPad + 12 + i * T.bodyLH));
      y += h;
      ctx.strokeStyle = this.line; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(this.M, y); ctx.lineTo(this.W - this.M, y); ctx.stroke();
    });
    pages.push(pg);
    pages.forEach((p, i) => {
      const k = p.ctx;
      k.textAlign = 'center'; k.fillStyle = this.faint; k.font = this.face(400, 9);
      try { k.direction = 'rtl'; } catch(e){}
      k.fillText('ArtDar · ملف العميل', this.W / 2, this.H - this.M + 6);
      k.textAlign = 'left';
      try { k.direction = 'ltr'; } catch(e){}
      k.fillText((i + 1) + ' / ' + pages.length, this.M, this.H - this.M + 6);
      try { k.direction = 'rtl'; } catch(e){}
    });
    const jp = pages.map(p => ({ w: p.cv.width, h: p.cv.height, jpeg: this.jpeg(p.cv) }));
    const safe = String(c.name || 'عميل').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 60) || 'عميل';
    return { bytes: this.pdf(jp), name: 'ملف العميل - ' + safe + '.pdf', pages: pages.length };
  },
  jpeg(cv){
    const url = cv.toDataURL('image/jpeg', 0.9);
    const b64 = url.slice(url.indexOf(',') + 1);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  },
  pdf(pages){
    const enc = new TextEncoder();
    const parts = []; let len = 0;
    const put = b => { const u = typeof b === 'string' ? enc.encode(b) : b; parts.push(u); len += u.length; };
    const off = [];
    put('%PDF-1.4\n');
    put(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
    const n = pages.length;
    const kids = pages.map((p, i) => (3 + i * 3) + ' 0 R').join(' ');
    off[1] = len; put('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    off[2] = len; put('2 0 obj\n<< /Type /Pages /Count ' + n + ' /Kids [' + kids + '] >>\nendobj\n');
    pages.forEach((p, i) => {
      const po = 3 + i * 3, io = 4 + i * 3, co = 5 + i * 3;
      off[po] = len;
      put(po + ' 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + this.W.toFixed(2) + ' ' + this.H.toFixed(2) + '] /Resources << /XObject << /Im0 ' + io + ' 0 R >> >> /Contents ' + co + ' 0 R >>\nendobj\n');
      off[io] = len;
      put(io + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.length + ' >>\nstream\n');
      put(p.jpeg);
      put('\nendstream\nendobj\n');
      const s = 'q ' + this.W.toFixed(2) + ' 0 0 ' + this.H.toFixed(2) + ' 0 0 cm /Im0 Do Q\n';
      off[co] = len;
      put(co + ' 0 obj\n<< /Length ' + s.length + ' >>\nstream\n' + s + 'endstream\nendobj\n');
    });
    const size = 3 + n * 3;
    const start = len;
    let xr = 'xref\n0 ' + size + '\n0000000000 65535 f \n';
    for (let i = 1; i < size; i++) xr += ('0000000000' + (off[i] || 0)).slice(-10) + ' 00000 n \n';
    put(xr);
    put('trailer\n<< /Size ' + size + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n');
    const out = new Uint8Array(len);
    let at = 0;
    parts.forEach(p => { out.set(p, at); at += p.length; });
    return out;
  }
};

Object.assign(A, {
  clientsSearch(v){ Clients._q = v; const box = document.getElementById('view'); const el = document.getElementById('cq');
    /* keep the caret where it is: re-render the results under the input, not the input */
    render(); const again = document.getElementById('cq'); if (again){ again.focus(); again.setSelectionRange(v.length, v.length); } },

  clientNew(){
    openSheet(`<div class="sheethead"><div><h3>عميل جديد</h3><p class="hint">الاسم بس، والباقي يتزود بعدين</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="cform">
        <label class="cf"><span>الاسم</span><input id="cn" type="text" autofocus></label>
        <label class="cf"><span>التليفون</span><input id="cp" type="tel" dir="ltr"></label>
        <label class="cf"><span>العنوان</span><input id="ca" type="text"></label>
        <label class="cf"><span>الموقع</span><input id="cl" type="text"></label>
      </div>
      <button class="btn block" onclick="A.clientCreate()">احفظ العميل</button>`);
  },
  clientCreate(){
    const name = (document.getElementById('cn').value || '').trim();
    if (!name){ toast('اكتب اسم العميل'); return; }
    const c = Clients.blank(name);
    c.phone = (document.getElementById('cp').value || '').trim();
    c.address = (document.getElementById('ca').value || '').trim();
    c.location = (document.getElementById('cl').value || '').trim();
    Clients.all().push(c); Clients.touch(c);
    closeSheet(); toast('العميل اتضاف'); location.hash = '#/client/' + c.id;
  },
  clientEdit(id){
    const c = Clients.find(id); if (!c) return;
    openSheet(`<div class="sheethead"><div><h3>بيانات العميل</h3></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="cform">
        <label class="cf"><span>الاسم</span><input id="cn" type="text" value="${esc(c.name)}"></label>
        <label class="cf"><span>التليفون</span><input id="cp" type="tel" dir="ltr" value="${esc(c.phone)}"></label>
        <label class="cf"><span>العنوان</span><input id="ca" type="text" value="${esc(c.address)}"></label>
        <label class="cf"><span>الموقع</span><input id="cl" type="text" value="${esc(c.location)}"></label>
      </div>
      <button class="btn block" onclick="A.clientSaveInfo('${id}')">احفظ</button>`);
  },
  clientSaveInfo(id){
    const c = Clients.find(id); if (!c) return;
    c.name = (document.getElementById('cn').value || '').trim() || c.name;
    c.phone = (document.getElementById('cp').value || '').trim();
    c.address = (document.getElementById('ca').value || '').trim();
    c.location = (document.getElementById('cl').value || '').trim();
    Clients.touch(c); closeSheet(); render(); toast('اتحفظ');
  },

  /* A returning client's file is makeable in seconds: pick an older client, pick a section,
     and its rows come across as new rows here instead of being retyped. Ids are minted fresh
     so the two files never share a row, and a device password stays with the client it
     belongs to: the row comes across, the password does not. */
  clientCopyFrom(toId){
    const others = Clients.live().filter(c => c.id !== toId);
    if (!others.length){ toast('مفيش عميل تاني في الملفات'); return; }
    openSheet(`<div class="sheethead"><div><h3>استورد قسم من عميل قديم</h3>
        <p class="hint">اختار العميل اللي عنده الشغل</p></div>
      <p class="hint" style="margin-top:10px">الباسوردات مش بتطلع في الـPDF، موجودة في النسخة الاحتياطية بس.</p>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      ${others.map(c => `<button class="btn ghost block" style="margin-top:8px;justify-content:space-between"
        onclick="A.clientCopyPick('${toId}','${c.id}')"><span>${esc(c.name || 'بدون اسم')}</span>
        <span class="hint">${Clients.count(c)} بند</span></button>`).join('')}`);
  },
  clientCopyPick(toId, fromId){
    const from = Clients.find(fromId); if (!from) return;
    const rows = [];
    Clients.sections.forEach(s => { const n = Clients.sec(from, s.key).length; if (n) rows.push([s.key, s.title, n]); });
    (from.custom || []).forEach(cs => { const n = (cs.items || []).length; if (n) rows.push(['s:' + cs.id, cs.title || 'قسم', n]); });
    if (!rows.length){ toast('العميل ده مفيهوش بنود'); return; }
    openSheet(`<div class="sheethead"><div><h3>${esc(from.name || '')}</h3>
        <p class="hint">اختار القسم اللي هينزل في الملف ده</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      ${rows.map(([k, t, n]) => `<button class="btn ghost block" style="margin-top:8px;justify-content:space-between"
        onclick="A.clientCopySection('${toId}','${fromId}','${k}')"><span>${esc(t)}</span>
        <span class="hint">${n} بند</span></button>`).join('')}`);
  },
  clientCopySection(toId, fromId, key){
    const to = Clients.find(toId), from = Clients.find(fromId);
    if (!to || !from) return;
    let n = 0;
    if (key.indexOf('s:') === 0){
      const src = (from.custom || []).find(x => x.id === key.slice(2)); if (!src) return;
      if (!Array.isArray(to.custom)) to.custom = [];
      let dst = to.custom.find(x => (x.title || '') === (src.title || ''));
      if (!dst){ dst = { id: uid('s'), title: src.title || 'قسم', items: [] }; to.custom.push(dst); }
      dst.items = dst.items || [];
      (src.items || []).forEach(it => { dst.items.push({ id: uid('i'), text: it.text || '', at: Date.now() }); n++; });
    } else {
      const dst = Clients.sec(to, key);
      Clients.sec(from, key).forEach(r => {
        const copy = Object.assign({}, r);
        copy.id = uid('r'); copy.at = Date.now();
        delete copy.password;
        dst.push(copy); n++;
      });
    }
    if (!n){ toast('القسم فاضي'); return; }
    Clients.touch(to); closeSheet();
    try { render(); } catch(e){}
    toast(n + ' بند اتنقل');
  },
  clientAdd(id, key){
    const c = Clients.find(id); const s = Clients.sections.find(x => x.key === key); if (!c || !s) return;
    const fields = s.fields.filter(f => f !== 'photo');
    openSheet(`<div class="sheethead"><div><h3>${s.title}</h3><p class="hint">سطر جديد</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="cform">${fields.map(f => ClientsUI.fieldInput(f, '', 'f_')).join('')}
      </div>
      <button class="btn block" onclick="A.clientSaveRow('${id}','${key}')">احفظ</button>`);
  },
  clientRow(id, key, rid){
    const c = Clients.find(id); if (!c) return;
    const r = Clients.sec(c, key).find(x => x.id === rid); if (!r) return;
    const s = Clients.sections.find(x => x.key === key);
    openSheet(`<div class="sheethead"><div><h3>${s.title}</h3><p class="hint">تعديل</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="cform">${s.fields.filter(f => f !== 'photo').map(f => ClientsUI.fieldInput(f, r[f], 'f_')).join('')}
      </div>
      <button class="btn block" onclick="A.clientSaveRow('${id}','${key}','${rid}')">احفظ</button>
      <button class="btn ghost block cdanger" onclick="A.clientRowDel('${id}','${key}','${rid}')">امسح السطر</button>`);
  },
  clientSaveRow(id, key, rid){
    const c = Clients.find(id); if (!c) return;
    const s = Clients.sections.find(x => x.key === key);
    const vals = ClientsUI.read(s.fields, 'f_');
    const list = Clients.sec(c, key);
    if (rid){
      const r = list.find(x => x.id === rid); if (r) Object.assign(r, vals, { at: Date.now() });
    } else {
      vals.id = uid('r'); vals.at = Date.now(); list.push(vals);
    }
    Clients.touch(c); closeSheet(); render(); toast('اتحفظ');
  },
  clientRowDel(id, key, rid){
    const c = Clients.find(id); if (!c) return;
    c.sections[key] = Clients.sec(c, key).filter(x => x.id !== rid);
    Clients.touch(c); closeSheet(); render(); toast('اتمسح');
  },
  clientCustomNew(id){
    openSheet(`<div class="sheethead"><div><h3>قسم جديد</h3><p class="hint">أي حاجة مش من الأقسام الجاهزة</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="cform"><label class="cf"><span>اسم القسم</span><input id="ctitle" type="text" autofocus></label></div>
      <button class="btn block" onclick="A.clientCustomCreate('${id}')">اعمل القسم</button>`);
  },
  clientCustomCreate(id){
    const c = Clients.find(id); if (!c) return;
    const title = (document.getElementById('ctitle').value || '').trim();
    if (!title){ toast('اكتب اسم القسم'); return; }
    c.custom = c.custom || []; c.custom.push({ id: uid('s'), title, items: [] });
    Clients.touch(c); closeSheet(); render(); toast('القسم اتضاف');
  },
  clientCustomAdd(id, sid){
    const c = Clients.find(id); if (!c) return;
    const s = (c.custom || []).find(x => x.id === sid); if (!s) return;
    openSheet(`<div class="sheethead"><div><h3>${esc(s.title)}</h3><p class="hint">سطر جديد</p></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="cform"><label class="cf"><span>السطر</span><input id="citem" type="text" autofocus></label></div>
      <button class="btn block" onclick="A.clientCustomItemAdd('${id}','${sid}')">احفظ</button>`);
  },
  clientCustomItemAdd(id, sid){
    const c = Clients.find(id); if (!c) return;
    const s = (c.custom || []).find(x => x.id === sid); if (!s) return;
    const text = (document.getElementById('citem').value || '').trim();
    if (!text){ toast('اكتب حاجة'); return; }
    s.items = s.items || []; s.items.push({ id: uid('i'), text, at: Date.now() });
    Clients.touch(c); closeSheet(); render(); toast('اتحفظ');
  },
  clientCustomItemDel(id, sid, iid){
    const c = Clients.find(id); if (!c) return;
    const s = (c.custom || []).find(x => x.id === sid); if (!s) return;
    s.items = (s.items || []).filter(i => i.id !== iid);
    Clients.touch(c); render();
  },
  clientCustomDel(id, sid){
    const c = Clients.find(id); if (!c) return;
    confirmSheet('مسح القسم', 'هيتشال القسم وكل اللي جواه.', 'امسح', () => {
      const cc = Clients.find(id); if (!cc) return;
      cc.custom = (cc.custom || []).filter(x => x.id !== sid);
      Clients.touch(cc); render(); toast('القسم اتمسح');
    });
  },
  clientMenu(id){
    openSheet(`<div class="sheethead"><div><h3>خيارات العميل</h3></div>
      <button class="iconbtn plain" aria-label="اقفل" onclick="A.closeSheet()">${icon('close',20)}</button></div>
      <div class="list">
        <button class="lrow" onclick="A.closeSheet();A.clientEdit('${id}')"><span class="ico">${icon('edit',18)}</span><span class="grow"><b>عدّل بيانات العميل</b></span></button>
        <button class="lrow" onclick="A.closeSheet();A.clientPdf('${id}')"><span class="ico">${icon('download',18)}</span><span class="grow"><b>نزّل PDF</b></span></button>
        <button class="lrow" onclick="A.clientDelete('${id}')"><span class="ico" style="color:var(--danger)">${icon('trash',18)}</span><span class="grow"><b style="color:var(--danger)">امسح العميل</b></span></button>
      </div>`);
  },
  clientDelete(id){
    const c = Clients.find(id); if (!c) return;
    confirmSheet('مسح العميل', 'هيتشال ملف «' + (c.name || 'العميل') + '» بكل اللي جواه.', 'امسح', () => {
      const cc = Clients.find(id); if (!cc) return;
      cc.deletedAt = Date.now(); cc.updatedAt = Date.now();
      if (!DB.tombstones) DB.tombstones = { projects:{}, posts:{}, carousels:{} };
      Clients.touch(cc); toast('اتمسح'); location.hash = '#/clients';
    });
  },

  /* the client sheet as a real PDF file he can send: built here, no print dialog */
  async clientPdf(id){
    const c = Clients.find(id); if (!c) return;
    toast('بيجهّز الـPDF…');
    let out = null;
    try { out = await ClientPDF.build(c); }
    catch(e){ toast('مقدرتش أجهّز الملف'); return; }
    const blob = new Blob([out.bytes], { type:'application/pdf' });
    const file = new File([blob], out.name, { type:'application/pdf' });
    try {
      if (navigator.canShare && navigator.canShare({ files:[file] })){
        await navigator.share({ files:[file], title: out.name });
        return;
      }
    } catch(e){ if (e && e.name === 'AbortError') return; }
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = out.name; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast('الملف اتحفظ');
    } catch(e){ toast('مقدرتش أحفظ الملف'); }
  }
});

/* ---------- styles: injected once, so the rest of the app is untouched ---------- */
function clientsCSS(){
  if (document.getElementById('clients-css')) return;
  const st = document.createElement('style');
  st.id = 'clients-css';
  st.textContent = `
  .cwrap{padding:14px 14px 96px}
  .nav .tab span{white-space:nowrap}
  .nav .tab{padding-inline:6px}
  .nav .tab span{font-size:11px}
  .csearch{display:flex;align-items:center;gap:8px;background:#fff;border:1px solid #e3e3da;border-radius:16px;padding:10px 12px;margin:10px 0 12px}
  .csearch input{border:0;outline:0;background:transparent;font:inherit;color:inherit;width:100%}
  .cgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:8px}
  .cfolder{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;aspect-ratio:1/1;
    background:#fff;border:1px solid #e6e6dd;border-radius:18px;text-decoration:none;color:inherit;padding:6px}
  .cfolder.add{border-style:dashed;color:#8a8a7c}
  .cico{color:#aab96b}
  .cname{font-size:12.5px;line-height:1.2;text-align:center;max-width:100%;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
  .cnum{font-size:11px;color:#9a9a8c}
  .ctop{display:flex;align-items:center;gap:6px;margin-bottom:10px}
  .ctop .ttl{flex:1;text-align:right}
  .ctop .ttl h1{font-size:21px;margin:0}
  .ctop .ttl .eyebrow{font-size:11.5px;margin-top:2px}
  .ccard{background:#fff;border:1px solid #e6e6dd;border-radius:18px;padding:8px 12px;margin-bottom:10px}
  .ccard .crow b{flex:1;text-align:right;font-size:13.5px}
  .chead{display:flex;align-items:center;gap:8px;padding:4px 0}
  .chead b{flex:1;font-size:14.5px}
  .cn{font-size:12px;color:#9a9a8c}
  .crow{display:flex;align-items:center;gap:8px;width:100%;background:transparent;border:0;border-top:1px solid #f0f0e8;
    padding:9px 0;font:inherit;color:inherit;text-align:right}
  .crow.tap{cursor:pointer}
  .crow span{flex:1;font-size:13.5px}
  .crow span:first-child{color:#8a8a7c;font-size:12.5px;flex:0 0 auto;min-width:64px}
  .sw{width:18px;height:18px;border-radius:6px;border:1px solid rgba(0,0,0,.12);display:inline-block}
  .ph{color:#aab96b}
  .cempty{color:#9a9a8c;font-size:13px;padding:10px 0;text-align:center}
  .cempty.small{padding:8px 0;font-size:12.5px}
  .cform{padding:4px 0 8px}
  .cf{display:block;margin-bottom:10px}
  .cf span{display:block;font-size:12.5px;color:#8a8a7c;margin-bottom:4px}
  .cf input{width:100%;border:1px solid #e3e3da;border-radius:14px;padding:11px 12px;font:inherit;background:#fff;color:inherit}
  .cacts{display:flex;gap:8px;margin:12px 0 8px}
  .cacts .btn{flex:1}
  .cdanger{color:#b4462f;border-color:#e8c9c1;margin-top:6px}
  .clist{display:flex;flex-direction:column;gap:8px}
  .cres{display:block;background:#fff;border:1px solid #e6e6dd;border-radius:16px;padding:10px 12px;text-decoration:none;color:inherit}
  .cres b{font-size:14px}
  .cres small{color:#9a9a8c;font-size:11.5px;margin-inline-start:6px}
  .cl{font-size:12.5px;color:#5d5d52;padding-top:4px}
  .cl span{color:#aab96b;margin-inline-end:6px;font-size:11.5px}
  .cthumb{width:34px;height:34px;border-radius:9px;object-fit:cover;border:1px solid #e6e6dd}
  .cprev{margin-top:6px}
  .cprev img{width:72px;height:72px;border-radius:12px;object-fit:cover}
  #printdoc .pphoto{width:44px;height:44px;border-radius:6px;object-fit:cover}
  #printhost{display:none}
  @media print{
    body.printing > *:not(#printhost){display:none !important}
    body.printing{background:#fff;margin:0;padding:0;min-height:0}
    html{background:#fff !important}
    body.printing #printhost{display:block !important;width:100%}
    #printdoc{padding:18px;font-family:'IBM Plex Sans Arabic',system-ui,sans-serif;color:#111}
    #printdoc .phead{border-bottom:2px solid #aab96b;padding-bottom:8px;margin-bottom:10px}
    #printdoc h1{font-size:20px;margin:2px 0}
    #printdoc .plogo{font-size:11px;letter-spacing:.14em;color:#7f8f4a}
    #printdoc .pdate{font-size:11px;color:#666}
    #printdoc h3{font-size:13px;margin:12px 0 4px;color:#5d5d52;border-bottom:1px solid #e6e6dd;padding-bottom:3px}
    #printdoc .prow{display:flex;gap:8px;font-size:12px;padding:3px 0;align-items:center}
    #printdoc .prow span{color:#777;min-width:70px}
    #printdoc .psw{width:11px;height:11px;border-radius:3px;display:inline-block;border:1px solid #ccc}
    #printdoc .pfoot{margin-top:16px;font-size:10px;color:#999;text-align:center}
  }`;
  document.head.appendChild(st);
}
clientsCSS();
