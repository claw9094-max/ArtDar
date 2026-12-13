import json, os, time, shutil
base=os.environ.get('SRC') or os.path.dirname(os.path.abspath(__file__))
WORK=os.environ.get('WORK') or '/tmp/artdar-build'
stamp=str(int(time.time()))
import re, base64
def extract_fonts(css_text, prefix, outdir):
    os.makedirs(outdir, exist_ok=True)
    n=[0]
    def repl(m):
        block=m.group(1)
        fm=re.search(r'font-family:\s*["\']?([^"\';]+)["\']?;', block)
        wm=re.search(r"font-weight:(\d+)", block)
        sm=re.search(r"font-style:([a-z]+)", block)
        um=re.search(r"url\(\s*['\"]?data:font/woff2;base64,([A-Za-z0-9+/=]+)['\"]?\s*\)", block)
        if not (fm and wm and um): return m.group(0)
        n[0]+=1
        name=f"{prefix}-{fm.group(1).replace(' ','')}-{wm.group(1)}-{(sm.group(1) if sm else 'normal')}-{n[0]}.woff2"
        open(os.path.join(outdir,name),'wb').write(base64.b64decode(um.group(1)))
        return '@font-face{'+block.replace(um.group(0), f"url(fonts/{name})")+'}'
    return re.sub(r"@font-face\{([^}]*)\}", repl, css_text)
_fdir=WORK+'/_fonts_tmp'
shutil.rmtree(_fdir, ignore_errors=True)
css=extract_fonts(open(f'{base}/styles.css',encoding='utf-8').read(),'a',_fdir)+'\n'+extract_fonts(open(f'{base}/fonts-src.css',encoding='utf-8').read(),'p',_fdir)
# default build = the three tabs only, no gate, no clients module.
# GATE=1 ships the sign-in gate; CLIENTS=1 adds the clients tab (kept out of deploys).
gate = os.environ.get('GATE','0') == '1'
clients = os.environ.get('CLIENTS','0') == '1'
# PREVIEW=1 builds the test deployment: the gate plus a hostname-bound sign-in bypass that
# exists in this tree and nowhere else. A production build never reads preview.js at all.
preview = os.environ.get('PREVIEW','0') == '1'
js=((open(f'{base}/nogate.js').read()+'\n' if not gate else '')+open(f'{base}/imgcache.js').read()+'\n'+open(f'{base}/app.js').read()+'\n'+open(f'{base}/app2.js').read()+'\n'+open(f'{base}/sync.js').read()+'\n'+open(f'{base}/session.js').read()+'\n'+open(f'{base}/app3.js').read()+(('\n'+open(f'{base}/clients.js').read()) if clients else ''))
# the flag that skips the sign-in gate exists for local work only. In a build that ships the
# gate the hook is compiled out entirely: every read of it becomes the constant it would have
# had, so the served file holds no switch anyone could type into the console.
if gate:
    js = js.replace('window.__NOGATE', 'false')
if preview:
    js = js + '\n' + open(f'{base}/preview.js').read()
tpl=open(f'{base}/index.tpl.html').read()
asset=f'a/{stamp}/'
html=(tpl.replace('__ASSET_BASE__',asset).replace('__BUILD__',stamp))
# The stylesheet ships inside the page. A phone once sat with the app open and no styles at
# all while /a/<build>/app.css answered 200 to every client we could measure: the sheet was
# reachable, the page simply never applied it. Inlining removes the request, the relative
# path, the cache entry and the worker from that failure entirely - if the HTML arrives, the
# app is styled. The versioned file is still written for anything that asks for it.
_html_link='<link rel="stylesheet" href="'+asset+'app.css" onerror="window.__cssFail&&window.__cssFail()">'
if os.environ.get('INLINE','0')=='0':
    pass  # INLINE=0 keeps the external stylesheet, for isolating the inlining change only
elif _html_link in html:
    html=html.replace(_html_link, '<style>\n'+css+'\n</style>')
else:
    raise SystemExit('inline css: stylesheet link not found in index')

def put(path, data, binary=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path,'wb' if binary else 'w', **({} if binary else {'encoding':'utf-8'})) as fh:
        fh.write(data)

# local (file:// testing) tree
put(f'{WORK}/{asset}app.css', css); put(f'{WORK}/{asset}app.js', js)
put(WORK+'/bashmohandes.html', html)
for f in os.listdir(_fdir):
    put(f'{WORK}/{asset}fonts/'+f, open(_fdir+'/'+f,'rb').read(), True)
# one master logo in the repo; every icon and mark below is derived from it here,
# so the next logo change is one file (app/logo/master.jpg)
from PIL import Image
_master = Image.open(f'{base}/logo/master.jpg').convert('RGB')
_W = max(_master.size)
_sq = Image.new('RGB', (_W, _W), (0, 0, 0))
_sq.paste(_master, ((_W - _master.size[0]) // 2, (_W - _master.size[1]) // 2))
DERIVED = [('logo-1024.png',1024),('logo-512.png',512),('logo-256.png',256),('logo-192.png',192),
           ('apple-touch.png',180),('logo-160.png',160),('favicon.png',64)]
_made = {}
def _maskable(_sq, _size):
    inner = int(_size * 0.8)
    plate = Image.new('RGB', (_size, _size), (0, 0, 0))
    plate.paste(_sq.resize((inner, inner), Image.LANCZOS), ((_size - inner) // 2, (_size - inner) // 2))
    return plate

for _name,_size in DERIVED:
    _buf = __import__('io').BytesIO()
    _sq.resize((_size,_size), Image.LANCZOS).save(_buf, format='PNG', optimize=True)
    _made[_name] = _buf.getvalue()
_buf = __import__('io').BytesIO()
_maskable(_sq, 512).save(_buf, format='PNG', optimize=True)
_made['logo-512-maskable.png'] = _buf.getvalue()

# the carousel frame draws its mark from this master too: same emblem, cropped to its own
# pixels and turned into a transparent mark, so a 2880-5120 px export never upscales a badge
def _emblem(img):
    rgb = img.convert('RGB')
    w, h = rgb.size
    px = rgb.load()
    out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    o = out.load()
    minx, miny, maxx, maxy = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            a = max(r, g, b)
            # one colour on the black band: every stroke white, the gold word and chair
            # included; the dark grey shading under the roof falls away
            al = int((a - 45) * 2.4)
            if al <= 8:
                continue
            o[x, y] = (255, 255, 255, min(255, al))
            if x < minx: minx = x
            if y < miny: miny = y
            if x > maxx: maxx = x
            if y > maxy: maxy = y
    if maxx <= minx or maxy <= miny:
        return rgb.convert('RGBA')
    pad = max(2, int(min(w, h) * 0.012))
    return out.crop((max(0, minx - pad), max(0, miny - pad), min(w, maxx + 1 + pad), min(h, maxy + 1 + pad)))

_emb = _emblem(_master)
_buf = __import__('io').BytesIO()
_emb.save(_buf, format='PNG', optimize=True)
_emblem_png = _buf.getvalue()

manifest={
 "name":"ArtDar Robot","short_name":"ArtDar","description":"مخزن مشاريع ومخطط محتوى ArtDar",
 "lang":"ar","dir":"rtl","start_url":"/","scope":"/","display":"standalone","orientation":"portrait",
 "background_color":"#f1f1ec","theme_color":"#f1f1ec",
 "icons":[
   {"src":"icons/logo-192.png","sizes":"192x192","type":"image/png","purpose":"any"},
   {"src":"icons/logo-512.png","sizes":"512x512","type":"image/png","purpose":"any"},
   {"src":"icons/logo-512-maskable.png","sizes":"512x512","type":"image/png","purpose":"maskable"}
 ]
}
put(WORK+'/manifest.webmanifest', json.dumps(manifest, ensure_ascii=False, indent=1))

# deploy tree
dep=os.environ.get('OUT') or (WORK+'/preview' if preview else WORK+'/deploy')
put(f'{dep}/{asset}app.css', css); put(f'{dep}/{asset}app.js', js)
put(dep+'/index.html', html)
for f in os.listdir(_fdir):
    put(f'{dep}/{asset}fonts/'+f, open(_fdir+'/'+f,'rb').read(), True)
for _name,_data in _made.items():
    put(dep+'/icons/'+_name, _data, True)
put(dep+'/logo/artdar-logo.jpg', open(f'{base}/logo/master.jpg','rb').read(), True)
put(dep+'/logo/emblem.png', _emblem_png, True)
print('emblem', _emb.size, len(_emblem_png))
put(dep+'/manifest.webmanifest', json.dumps(manifest, ensure_ascii=False, indent=1))
put(dep+'/_headers', """/a/*
  Cache-Control: public, max-age=31536000, immutable
/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/icons/*
  Cache-Control: public, max-age=31536000, immutable
/logo/*
  Cache-Control: public, max-age=3600, must-revalidate
/manifest.webmanifest
  Cache-Control: no-cache, max-age=0, must-revalidate
/index.html
  Cache-Control: public, max-age=0, must-revalidate
/sw.js
  Cache-Control: no-cache
/version.txt
  Cache-Control: no-store
""")
put(dep+'/ping.html', 'ok build:'+stamp+'\n')
put(dep+'/version.txt', 'ok build:'+stamp+'\n')

sw = r'''const V='__V__';
const CORE=['/','/manifest.webmanifest'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open('shell-'+V).then(c => c.addAll(CORE).catch(()=>{})).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== 'shell-'+V).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
/* A missing path under /a/ answers 200 with the app's HTML (Pages fallback), so caching
   any ok response as app.css leaves a phone unstyled until it clears site data. A response
   is stored only when its type matches the file it claims to be, and a wrong entry is
   dropped instead of served again. Cached assets also refresh in the background, so a
   poisoned entry heals on the next load by itself. */
const TYPES={css:/text\/css/,js:/javascript/,mjs:/javascript/,json:/application\/json/,webmanifest:/application\/(manifest|json)/,png:/image\//,jpg:/image\//,jpeg:/image\//,webp:/image\//,svg:/image\/svg/,gif:/image\//,ico:/image\//,woff2:/font\//,woff:/font\//,ttf:/font\//};
function wantType(p){const m=/\.([a-z0-9]+)$/i.exec(p);return m?(TYPES[m[1].toLowerCase()]||null):null;}
function rightType(req,res){const w=wantType(new URL(req.url).pathname);if(!w)return true;return w.test(res.headers.get('content-type')||'');}
function keep(req,res){
  if(!res||!res.ok||!rightType(req,res))return Promise.resolve();
  /* store only a body that has been read to the end: a response cut off mid-stream gets
     stored as a truncated file and every later read of it fails */
  return res.clone().arrayBuffer().then(buf=>caches.open('shell-'+V).then(c=>c.put(req,new Response(buf,{status:res.status,statusText:res.statusText,headers:res.headers})))).catch(()=>{});
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => {
      if (r && r.ok && /text\/html/.test(r.headers.get('content-type')||'')) { const cp = r.clone(); caches.open('shell-'+V).then(c => c.put('/', cp)).catch(()=>{}); }
      return r;
    }).catch(() => caches.match('/').then(hit => hit || caches.match('/index.html'))));
    return;
  }
  if (/^\/(a|icons)\//.test(url.pathname)) {
    e.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit && rightType(req, hit)) return hit;
      if (hit) { const c = await caches.open('shell-'+V); await c.delete(req).catch(()=>{}); }
      const r = await fetch(req);
      if (r && r.ok && rightType(req, r)) e.waitUntil(keep(req, r));
      return r;
    })());
  }
});
'''.replace('__V__', stamp)
put(dep+'/sw.js', sw)

# clean old asset folders
for root in [WORK+'/a', dep+'/a']:
    if os.path.isdir(root):
        for d in os.listdir(root):
            if d != stamp: shutil.rmtree(os.path.join(root,d), ignore_errors=True)

html_kb=len(html.encode())/1024
js_kb=len(js.encode())/1024
print(f'build {stamp} | html {html_kb:.0f}KB | css {len(css.encode())/1024:.0f}KB | js {js_kb:.0f}KB | asset {asset}')
