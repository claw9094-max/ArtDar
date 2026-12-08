import re, base64, io, os, sys
from fontTools import subset
from fontTools.ttLib import TTFont

SRC='fonts-src.css'
BAK='fonts-src.full.css'
if not os.path.exists(BAK):
    open(BAK,'w',encoding='utf-8').write(open(SRC,encoding='utf-8').read())

# coverage: what the UI can actually render
ranges=[(0x20,0x7E),(0xA0,0xFF),(0x600,0x6FF),(0x200C,0x200F),(0x2010,0x2011),
        (0x2018,0x201D),(0x2026,0x202F),(0x2044,0x2044),(0x2190,0x2193),(0x2212,0x2212),
        (0xD7,0xD7),(0x2039,0x203A),(0xFB56,0xFB59)]
uni=set()
for a,b in ranges: uni.update(range(a,b+1))
# union with every character actually present in the app's own strings
for f in ['app.js','app2.js','app3.js','sync.js','index.tpl.html']:
    for ch in open(f,encoding='utf-8').read():
        uni.add(ord(ch))
uni={c for c in uni if c>0x1F}
print('coverage codepoints', len(uni))

css=open(SRC,encoding='utf-8').read()
tot_before=0; tot_after=0; rows=[]
def repl(m):
    global tot_before, tot_after
    block=m.group(1)
    um=re.search(r"url\(\s*['\"]?data:font/woff2;base64,([A-Za-z0-9+/=]+)['\"]?\s*\)",block)
    if not um: return m.group(0)
    raw=base64.b64decode(um.group(1)); tot_before+=len(raw)
    f=TTFont(io.BytesIO(raw))
    opt=subset.Options(); opt.flavor='woff2'
    opt.layout_features=['*']; opt.name_IDs=['*']; opt.notdef_outline=True
    opt.recalc_bounds=True
    s=subset.Subsetter(options=opt); s.populate(unicodes=uni); s.subset(f)
    out=io.BytesIO(); f.flavor='woff2'; f.save(out); new=out.getvalue(); tot_after+=len(new)
    fam=re.search(r"font-family:\s*['\"]?([^'\";]+)",block).group(1).strip()
    w=re.search(r"font-weight:\s*([0-9]+)",block).group(1)
    rows.append((fam,w,len(raw),len(new)))
    b64=base64.b64encode(new).decode()
    block=block.replace(um.group(1), b64)
    # every face swaps: text paints with the fallback instead of being held back
    if 'font-display' in block:
        block=re.sub(r'font-display:\s*\w+','font-display:swap',block)
    else:
        block=block.rstrip().rstrip(';')+';font-display:swap'
    return '@font-face{'+block+'}'
new_css=re.sub(r"@font-face\{([^}]*)\}", repl, css)
open(SRC,'w',encoding='utf-8').write(new_css)
for r in rows: print('%-8s %s  %6d -> %6d' % (r[0],r[1],r[2],r[3]))
print('total woff2 %d -> %d (%.0f%% cut)' % (tot_before,tot_after,100*(1-tot_after/tot_before)))
print('css bytes %d -> %d' % (len(css.encode()), len(new_css.encode())))
