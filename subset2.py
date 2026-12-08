import re, base64, io, os
from fontTools import subset
from fontTools.ttLib import TTFont

SRC='fonts-src.css'
BAK='fonts-src.full.css'
assert os.path.exists(BAK), 'backup missing'
css=open(BAK,encoding='utf-8').read()

SAFE=[(0x20,0x7E),(0xA0,0xFF),(0x600,0x6FF),(0x200C,0x200F),(0x2010,0x2011),
      (0x2018,0x201D),(0x2026,0x202F),(0x2044,0x2044),(0x2190,0x2193),(0x2212,0x2212),
      (0xD7,0xD7),(0x2039,0x203A)]
SAFE_SET=set()
for a,b in SAFE: SAFE_SET.update(range(a,b+1))
USED=set()
for f in ['app.js','app2.js','app3.js','sync.js','index.tpl.html']:
    for ch in open(f,encoding='utf-8').read(): USED.add(ord(ch))

def parse_range(txt):
    out=set()
    for part in txt.split(','):
        part=part.strip().upper().replace('U+','')
        if not part: continue
        if '-' in part:
            a,b=part.split('-'); out.update(range(int(a,16),int(b,16)+1))
        else:
            out.add(int(part,16))
    return out

def keep(cp, is_arabic):
    if cp not in SAFE_SET: return False
    if is_arabic: return 0x600<=cp<=0x6FF or cp in USED
    return cp<=0xFF or cp in USED

tot_before=0; tot_after=0; rows=[]; dropped=[]
def repl(m):
    global tot_before, tot_after
    block=m.group(1)
    um=re.search(r"url\(\s*['\"]?data:font/woff2;base64,([A-Za-z0-9+/=]+)['\"]?\s*\)",block)
    if not um: return m.group(0)
    fam=re.search(r"font-family:\s*['\"]?([^'\";]+)",block).group(1).strip()
    w=re.search(r"font-weight:\s*([0-9]+)",block).group(1)
    raw=base64.b64decode(um.group(1)); tot_before+=len(raw)
    ur=re.search(r"unicode-range:\s*([^;}]+)",block)
    declared=parse_range(ur.group(1)) if ur else None
    is_arabic = bool(declared) and min(declared)>=0x600
    # brand faces (ArtDar *) keep their own declared coverage; body faces get the trimmed set
    if declared and not fam.startswith('PlexAr'):
        uni=declared
    else:
        uni={c for c in (declared or SAFE_SET) if keep(c,is_arabic)}
    if not uni: uni=declared or SAFE_SET
    # weight 600 is dropped for body text: 600 requests resolve to 700
    if fam.startswith('PlexAr') and w=='600':
        dropped.append((fam,w,len(raw)))
        return ''
    f=TTFont(io.BytesIO(raw))
    opt=subset.Options(); opt.flavor='woff2'
    opt.layout_features=['*']; opt.name_IDs=['*']; opt.notdef_outline=True; opt.recalc_bounds=True
    s=subset.Subsetter(options=opt); s.populate(unicodes=uni); s.subset(f)
    out=io.BytesIO(); f.flavor='woff2'; f.save(out); new=out.getvalue(); tot_after+=len(new)
    rows.append((fam,w,len(raw),len(new),len(uni)))
    block=block.replace(um.group(1), base64.b64encode(new).decode())
    block=re.sub(r'font-display:\s*\w+','font-display:swap',block) if 'font-display' in block else block.rstrip().rstrip(';')+';font-display:swap'
    return '@font-face{'+block+'}'

new_css=re.sub(r"@font-face\{([^}]*)\}", repl, css)
new_css=re.sub(r'\n{2,}','\n',new_css)
open(SRC,'w',encoding='utf-8').write(new_css)
for r in rows: print('%-18s %s  %6d -> %6d  (%d cps)' % r)
for d in dropped: print('dropped %s %s %d' % d)
print('total woff2 %d -> %d (%.0f%% cut)' % (tot_before,tot_after,100*(1-tot_after/tot_before)))
print('faces now', new_css.count('@font-face'), 'css bytes', len(new_css.encode()))
