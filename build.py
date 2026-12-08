import json, os, time, shutil, sys
# paths derive from this file so the tree builds wherever it is unpacked.
here=os.path.dirname(os.path.abspath(__file__))
base=here
outdir=os.path.abspath(os.environ.get('OUT', os.path.join(here,'..','build')))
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
_fdir=os.path.abspath(os.path.join(outdir,'..','_fonts_tmp'))
shutil.rmtree(_fdir, ignore_errors=True)
css=extract_fonts(open(f'{base}/styles.css',encoding='utf-8').read(),'a',_fdir)+'\n'+extract_fonts(open(f'{base}/fonts-src.css',encoding='utf-8').read(),'p',_fdir)
# GATE=1 ships the sign-in gate and is the only supported build in this source drop.
# CLIENTS=1 adds the clients tab.
if os.environ.get('GATE','0') != '1':
    raise SystemExit('GATE=1 is required: this drop builds the shipped configuration only.')
gate = True
clients = os.environ.get('CLIENTS','0') == '1'
js=(open(f'{base}/app.js').read()+'\n'+open(f'{base}/app2.js').read()+'\n'+open(f'{base}/sync.js').read()+'\n'+open(f'{base}/session.js').read()+'\n'+open(f'{base}/app3.js').read()+(('\n'+open(f'{base}/clients.js').read()) if clients else ''))
# the local dev flag that skipped the gate is not part of this drop. Every read of it is
# compiled out, so the served file holds no switch anyone could type into the console.
js = js.replace('window.__NOGATE', 'false')
tpl=open(f'{base}/index.tpl.html').read()
asset=f'a/{stamp}/'
html=(tpl.replace('__ASSET_BASE__',asset).replace('__BUILD__',stamp))

def put(path, data, binary=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path,'wb' if binary else 'w', **({} if binary else {'encoding':'utf-8'})) as fh:
        fh.write(data)

# local (file:// testing) tree
put(f'{outdir}/{asset}app.css', css); put(f'{outdir}/{asset}app.js', js)
put(outdir+'/index.html', html)
for f in os.listdir(_fdir):
    put(f'{outdir}/{asset}fonts/'+f, open(_fdir+'/'+f,'rb').read(), True)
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
            if a <= 12:
                continue
            o[x, y] = (r, g, b, min(255, int(a * 1.25)))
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
put(outdir+'/manifest.webmanifest', json.dumps(manifest, ensure_ascii=False, indent=1))

# deploy tree
dep=outdir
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

sw = '''const V='__V__';
const CORE=['/','/manifest.webmanifest'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open('shell-'+V).then(c => c.addAll(CORE).catch(()=>{})).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== 'shell-'+V).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => {
      const cp = r.clone();
      caches.open('shell-'+V).then(c => c.put('/', cp)).catch(()=>{});
      return r;
    }).catch(() => caches.match('/').then(hit => hit || caches.match('/index.html'))));
    return;
  }
  if (/^\/(a|icons)\//.test(url.pathname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r && r.ok) { const cp = r.clone(); caches.open('shell-'+V).then(c => c.put(req, cp)).catch(()=>{}); }
      return r;
    })));
  }
});
'''.replace('__V__', stamp)
put(dep+'/sw.js', sw)

# clean old asset folders
for root in [outdir+'/a']:
    if os.path.isdir(root):
        for d in os.listdir(root):
            if d != stamp: shutil.rmtree(os.path.join(root,d), ignore_errors=True)

html_kb=len(html.encode())/1024
js_kb=len(js.encode())/1024
print(f'build {stamp} | html {html_kb:.0f}KB | css {len(css.encode())/1024:.0f}KB | js {js_kb:.0f}KB | asset {asset}')
