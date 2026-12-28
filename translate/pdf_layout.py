"""Read-only PDF text geometry for the local reader. SPDX-License-Identifier: AGPL-3.0-only

No OCR, site calls, JavaScript execution, output files or full-page rasterization.
Coordinates are points in the *displayed* page with a top-left origin.
"""
import sys
sys.dont_write_bytecode=True
import collections, json, math, os, re, statistics
from pathlib import Path

if __name__=='__main__':
    # Keep the protocol separate from messages emitted by native libraries.
    protocol=os.fdopen(os.dup(sys.stdout.fileno()),'wb')
    os.dup2(sys.stderr.fileno(),sys.stdout.fileno())
try:
    import pymupdf as fitz
    fitz.TOOLS.mupdf_display_errors(False)
    fitz.TOOLS.mupdf_display_warnings(False)
except Exception:
    fitz=None

class UserError(ValueError):pass
WORDS=re.compile(r"[a-zA-Z]{2,}")
TITLE=re.compile(r"^(?:(?:[A-Z]|\d+)(?:\.\d+)*[.)]?\s+)?(?:abstract|summary|highlights|introduction|background|methodology|methods?|study area|results?|conclusions?|discussion|references|bibliography|supplementary materials?|data availability|acknowledge?ments?|materials and methods|keywords?|appendi(?:x|ces)|notes?|abbreviations)\b",re.I)
CAP=re.compile(r"^(?:(?:supplementary|extended data)\s+)?(?:fig(?:ure)?\.?|table|scheme|plate|box|algorithm)\s*[A-Z]?\s*\d+(?:[a-z]?\s*[:.|\-–—]|[A-Za-z]?\s+(?-i:[A-Z(]))",re.I)
REF=re.compile(r"^(?:(?:\d+\.?)\s+)?(?:references(?: and notes)?|bibliography|literature cited|works cited|reference list)\s*[.:]?$",re.I)
APP=re.compile(r"^(?:appendi(?:x|ces)|supplementary (?:material|information|methods)|supporting information|extended data)\b",re.I)
START=re.compile(r"^(?:[•●▪◦–—]\s*|(?:\(?\d{1,2}|[a-z])[.)]\s+)")
META=re.compile(r"^(?:received|accepted|published(?: online)?|revised|available online|correspond(?:ence|ing)|editor(?:s|ial)?|copyright|©|arXiv:|preprint|conflict of interest|declaration of competing interest|https?://|www\.|doi\b|author contributions?|author information|funding:|publisher.s note|ORCID|journal homepage|review statement|creative commons)\b",re.I)
MATHFONT=re.compile(r"^(?:CMMI|CMR\d|CMSY|CMEX|MSAM|MSBM|MTSY|MTMI|MTEX|STIX.+Math|Math|Symbol|CambriaMath|Euler|TeXMath)",re.I)
MATH=re.compile(r"[∫∂≤≥±≈∼≠∞∇∝∑∏√∈⊂⊆→⇔×÷∧∨=∗⊗⌈⌊α-ωΑ-Ω]")
SECT=re.compile(r"^(?:[A-Z]\.?\d*|\d+(?:\.\d+)*[.)]?)\s+[A-Z][a-zA-Z]")
KEEP=re.compile(r"(?:\b(?:well|high|low|large|small|long|short|multi|semi|cross|sub|non|near|real|model|data|site|physics|machine|self|water|time|field|land|climate|groundwater|surface|basin|two|three|steady|fine|post|pre|soil|mid|co|one|double|state|scale|case|world|open|super|flow|depth|process|first|second|third|daily|human|monthly|rainfall)|[A-Z]{2,}|\d+)-$")
SUB=str.maketrans('0123456789+-=()aeioxhklmnpst','₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑᵢₒₓₕₖₗₘₙₚₛₜ')
SUP=str.maketrans('0123456789+-=()','⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾')
EXPAND=str.maketrans({'ﬃ':'ffi','ﬄ':'ffl','ﬀ':'ff','ﬁ':'fi','ﬂ':'fl','ﬅ':'st','ﬆ':'st','\ufeff':'','\u200b':'','\u2060':'','\ufffd':' ','\u2010':'-','\u00ad':'-'})
def norm(s):
    return ' '.join(re.sub(r'[\x00-\x1f\ue000-\uf8ff]',' ',s.translate(EXPAND)).split())
def sig(t):
    return re.sub(r'\W+','',re.sub(r'\d+','',t.lower()))[:130]
def join(a,b):
    if not a:return b
    if not b:return a
    if a.endswith('-') and b[0].isalpha():
        if KEEP.search(a) or KEEP.search(a.lower()) or b[0].isupper():return a+b
        if re.search(r'[a-zA-Z]{2}-$',a):return a[:-1]+b
    if a[-1] in '(/–' or b[0] in '.,;:)]':return a+b
    return a+' '+b
def mostly(group,attr):
    c=collections.Counter()
    for r in group:c[round(r[attr]*2)/2]+=max(1,len(r['t']))
    return c.most_common(1)[0][0] if c else 10
def bbox(g):
    return min(r['x'] for r in g),min(r['y'] for r in g),max(r['r'] for r in g),max(r['b'] for r in g)
def compact(g):
    x,y,r,b=bbox(g)
    return [round(v,2) for v in (x,y,r-x,b-y)]
def piece(spans,group,w,h):
    spans=[s for s in spans if s['text']]
    if not spans:return
    main=max(spans,key=lambda s:len(s['text'].strip())*s['size'])
    size=main['size']
    if size<2 or size>96:return
    base=main['origin'][1]
    x,y,r,b=[fn(s['bbox'][k] for s in spans) for k,fn in enumerate((min,min,max,max))]
    x=max(0,x);r=min(w,r);y=max(0,y,base-1.14*size);b=min(h,b,base+.49*size)
    if r-x<.15 or b-y<1 or not all(map(math.isfinite,[x,y,r,b,base,size])):return
    text='';prev=None;mathwords=bold=code=total=0;space=False
    for s in spans:
        st=s['text'].strip()
        if not st:space=True;continue
        wt=len(st);total+=wt
        font=s['font'].split('+')[-1]
        if MATHFONT.search(font):mathwords+=wt
        if s['flags']&16 or 'bold' in font.lower():bold+=wt
        if s['flags']&8 or re.search('Courier|Mono|Consolas|CMTT',font,re.I):code+=wt
        offset=s['origin'][1]-base
        small=s['size']<.88*size and len(st)<=5
        if small and offset>size*.1:st=st.translate(SUB)
        elif small and offset<-size*.12:st=st.translate(SUP)
        if prev:
            gap=s['bbox'][0]-prev['bbox'][2]
            if gap>size*.13 or (space or s['text'][0].isspace() or prev['text'][-1].isspace()) and not small:text+=' '
        text+=st
        prev=s;space=False
    return dict(x=x,y=y,r=r,b=b,t=norm(text),base=base,size=size,src=group,bold=bold/max(1,total),math=mathwords/max(1,total),code=code/max(1,total))

def read(page):
    w,h=page.rect.width,page.rect.height
    if not (0<w<50000 and 0<h<50000):raise UserError('PDF 页面尺寸异常。')
    matrix=page.rotation_matrix
    flags=fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES & ~fitz.TEXT_PRESERVE_LIGATURES
    blocks=page.get_text('dict',flags=flags)['blocks']
    if len(blocks)>25000:raise UserError('单页排版过于复杂，请先拆分 PDF。')
    atoms=[]
    for i,block in enumerate(blocks):
        for line in block.get('lines',()):
            dx,dy=line['dir']
            if dx*matrix.a+dy*matrix.c<.985:continue
            spans=line['spans']
            if page.rotation:
                for s in spans:
                    s['bbox']=tuple(fitz.Rect(s['bbox'])*matrix)
                    s['origin']=tuple(fitz.Point(s['origin'])*matrix)
            p=piece(spans,i,w,h)
            if p and p['t']:atoms.append(p)
    if len(atoms)>12000:raise UserError('单页文字过密，请截取正文页后再试。')
    body=mostly([a for a in atoms if len(a['t'])>25 and a['math']<.35],'size')
    # Identify whole-page scans separately. A small legend inside a plot
    # must never cause an opaque translation rectangle over the figure.
    images=[];backdrops={}
    try:info=page.get_image_info()
    except Exception:info=[]
    for i in info:
        if not i.get('bbox'):continue
        box=tuple(fitz.Rect(i['bbox'])*matrix)
        x,y,r,b=box
        area=(r-x)*(b-y)/(w*h)
        if r-x<=40 or b-y<=18 or not 0<area<.69:continue
        images.append(box)
        if area>=.07 and y<h*.72 and b>h*.28:
            # Geometry + intrinsic size without decompressing entire scanned pages.
            key=(i['width'],i['height'],i['bpc'],*(round(t*80) for t in (x/w,y/h,r/w,b/h)))
            backdrops[box]=(key,i['number']==0)
        if len(images)>=300:break
    # Rule-based table detection handles the common three-line scientific table
    # without running an image model or loading table-layout dependencies.
    rules=[]
    if atoms and any(re.search(r'^(Table|Tab\.)\s*\w',a['t'],re.I) for a in atoms):
        try:
            # Word often exports the top/bottom border as a strip per cell.
            strips=collections.defaultdict(list)
            for path in page.get_cdrawings():
                if 'rect' not in path:continue
                x,y,r,b=fitz.Rect(path['rect'])*matrix
                if r-x>4 and b-y<2.2:strips[round(y+b)/2].append((x,r))
            for y,parts in sorted(strips.items()):
                spans=[]
                for x,r in sorted(parts):
                    if spans and x<spans[-1][1]+1.25:spans[-1][1]=max(spans[-1][1],r)
                    else:spans.append([x,r])
                rules.extend((x,y,r) for x,r in spans if r-x>max(70,w*.18))
                if len(rules)>240:break
        except Exception:pass
    return {'w':w,'h':h,'atoms':atoms,'body':body,'images':images,'backdrops':backdrops,'rules':rules}

def separate_backgrounds(data,body):
    # A journal watermark can sit directly underneath most of the body.
    # Repeated geometry alone is insufficient: require actual flowing prose.
    appearances=collections.Counter()
    supported=set()
    for pd in data:
        candidates=pd.pop('backdrops')
        if not candidates:continue
        appearances.update({key for key,_ in candidates.values()})
        lines=[a for a in pd['atoms'] if .86*body<=a['size']<=1.16*body
               and a['code']<.25 and a['math']<.25 and a['r']-a['x']>.23*pd['w']
               and len(re.findall(r'\b[A-Za-z][a-z]{2,}\b',a['t']))>=5]
        for box,(key,first) in candidates.items():
            x,y,r,b=box
            inside=[a for a in lines if y<a['base']<b and x<(a['x']+a['r'])/2<r]
            if len(inside)<3:continue
            # Count separate baselines; labels in a chart are not prose lines.
            dense=len({round(a['base']/body) for a in inside})
            wide=sum(a['x']<=x+body and a['r']>=r-body for a in inside)
            if dense>=3:supported.add(key)
            if first and dense>=5 and wide>=4 and b-y>pd['h']*.28:
                pd['images'].remove(box)
        pd['background_keys']={box:key for box,(key,_) in candidates.items()}
    for pd in data:
        keys=pd.pop('background_keys',{})
        pd['images']=[box for box in pd['images'] if not (
            keys.get(box) in supported and appearances[keys[box]]>=max(2,len(data)*.25))]
        pd['watermark']=any(box not in pd['images'] for box in keys)

def merge(a,c):
    s=a['size'];gap=c['x']-a['r'];z=c['t']
    # Inline stacked fractions often arrive as a pair of overlapping fragments.
    if gap < -.35*s and re.search(r'[A-Za-zΑ-ω][a-zₐ-ₜ₀-₉]*$',a['t']) and re.match(r'^[A-Za-zΑ-ω][,.;)\s]',z):pad='/'
    elif gap>.13*s and not z.startswith((',',')','.',':',';')):pad=' '
    else:pad=''
    weights=[len(a['t']),len(z)]
    for attr in ('math','bold','code'):
        a[attr]=(a[attr]*weights[0]+c[attr]*weights[1])/max(1,sum(weights))
    if weights[1]>weights[0] and c['size']>=.92*s:
        a['base']=c['base'];a['size']=c['size'];a['src']=c['src']
    a['t']+=pad+z;a['x'],a['y'],a['r'],a['b']=bbox([a,c])

def rows_of(pd):
    groups=[]
    # Cluster by baseline first. This rejoins fragments separated by a change
    # of font, math scripts, or the separate number of a section heading.
    for p in sorted(pd['atoms'],key=lambda q:q['base']):
        if groups and p['base']-groups[-1][0]['base'] < .34*max(p['size'],groups[-1][0]['size']):groups[-1].append(p)
        else:groups.append([p])
    rows=[]
    for group in groups:
        parts=[]
        for p in sorted(group,key=lambda q:q['x']):
            if parts:
                a=parts[-1];gap=p['x']-a['r'];sz=max(p['size'],a['size'])
                numbered=re.fullmatch(r'(?:[A-Z]|\d+)(?:\.\d+)*[.)]?|[•–]',a['t']) and (p['bold']>.45 or a['src']==p['src'])
                leadin=a['bold']>.6 and p['bold']<.3 and p['r']-p['x']>12*sz
                if gap<(2.5 if numbered else 1.48 if leadin else .98)*sz and gap> -1.9*sz and (gap>=0 or a['math'] or p['math'] or p['src']==a['src'] or len(a['t'])>3):
                    merge(a,p);continue
            parts.append(p.copy())
        rows.append(parts)
    return rows

def table_boxes(pd,rows):
    out=[]
    rules=sorted(pd['rules'],key=lambda u:u[1])
    for i,(x,y,r) in enumerate(rules):
        peers=[(u,v,t)for u,v,t in rules[i+1:] if v>y+4 and abs(u-x)<4 and abs(t-r)<4]
        if not peers:continue
        ys=[v for _,v,_ in peers]
        limit=ys[0]
        # Adjacent horizontal rules enclosing a multi-cell row.
        def inside(line):
            return x-4<=line['x'] and line['r']<=r+4 and y<line['base']<limit+1
        candidate=[sum(1 for line in group if inside(line))for group in rows if group]
        if max(candidate,default=0)<2:continue
        if limit-y<42 and len(ys)>1:limit=ys[1]
        out.append((x-5,y-1,r+5,limit+1))
    return out

def select(pd,body,index,heads):
    rows=rows_of(pd)
    allrows=[a for row in rows for a in row]
    w,h=pd['w'],pd['h']
    boxes=table_boxes(pd,rows)+pd['images']
    for row in rows:
        for a in row:a['cells']=len(row)
    if index==0:
        opts=[a for a in allrows if a['size']>body*1.14 and a['y']<.58*h and len(WORDS.findall(a['t']))>=2 and not META.search(a['t']) and a['code']<.45]
        title=max(opts,key=lambda a:a['size']+(1 if a['bold']>.6 else 0),default=None)
        if title:
            titleparts=[a for a in allrows if abs(a['base']-title['base'])<title['size']*3.8 and a['size']>=title['size']*.94]
            miny=min(a['y'] for a in titleparts)
            maxy=max(a['b'] for a in titleparts)
            starts=[a['y'] for a in allrows if a['y']>=maxy and re.match(r'^(?:abstract|summary|keywords?|highlights|(?:1[.)]?\s*)?introduction|article\s+info)\b',a['t'],re.I)]
            if not starts:starts=[a['y']for a in allrows if a['y']>=maxy and len(WORDS.findall(a['t']))>=7 and a['bold']<.3 and '@' not in a['t'] and not re.search(r'University|Department|Institute|School|College|Address|Received|Published',a['t'],re.I)]
            begin=min(starts,default=maxy)
            for a in allrows:
                if a in titleparts:a['title']=True
                elif a['base']<begin:a['ignore']=True
    # Drop only non-prose itself. A formula embedded inside a prose line is
    # retained as Unicode text, unlike a centered display equation.
    for a in allrows:
        t=a['t'];fs=a['size'];x=a['x'];y=a['y'];r=a['r'];b=a['b']
        words=WORDS.findall(t);letters=sum(map(len,words));count=len(words)
        heading=a['bold']>.57 or fs>1.12*body or TITLE.search(t) and len(t)<54 or SECT.search(t) and len(t)<60
        cap=bool(CAP.search(t)) and not re.match(r"^(?:Fig(?:ure)?\.?|Table)\s+\d+[a-z]?\s+(?:shows?|illustrates?|gives?|offers?|provides?|presents?|depicts?|reports?)\b",t,re.I)
        a['cap']=cap;a['head']=bool(heading and not cap);a['words']=count
        if a.get('title'):continue
        if b<h*.026 or y>h*.964 or (y<h*.115 or b>h*.9) and (sig(t) in heads or not sig(t)):a['ignore']=True
        if (b>h*.925 or y<h*.075) and (re.search(r"(?:doi\.org/|et al\.:|PUBLISHED|©|creativecommons|conference on|Hydrol\. Earth|Published by|Copyright|https?://|^arXiv)",t,re.I) or len(t)<3):a['ignore']=True
        if META.search(t) or '@' in t and len(t)<130 or re.fullmatch(r"\s*[(\[]?\d+[a-z]?[)\]]?\s*",t):a['ignore']=True
        if any(X<=.5*(x+r)<=R and Y<.5*(y+b)<B for X,Y,R,B in boxes):a['ignore']=True
        if not cap and not heading and count<=5 and any(X-4<=(x+r)*.5<=R+4 and abs(b-Y)<1.5*fs for X,Y,R,B in pd['images']):a['ignore']=True
        if a['cells']>=3 and not cap and (count<7 or r-x<w*.28):a['ignore']=True
        if a['code']>.51 or fs<.69*body or (fs<.87*body and count<3 and not cap):a['ignore']=True
        if re.search(r"^(?:def |import |from \S+ import |return\b|class \w+[:(]|#include|if\s*\(|for\s*\(|[{}]|//|function \w+\()",t):a['ignore']=True
        if (a['math']>.54 and count<5 or a['math']>.72 or count<3 and (len(MATH.findall(t))>=2 or '=' in t) or count<2 and len(t)>9 and letters/len(t)<.28):a['ignore']=True
        prose=sum(len(word) for word in words if len(word)>2 and not word.isupper())
        if (a['math']>.47 and prose<13) or ('=' in t and (prose<9 or re.search(r'\(\d+[a-z]?\)\s*$',t) and prose<15)):a['ignore']=True
        if index==0 and y>h*.65 and fs<body*.94 and re.match(r'^[∗†‡*¹²³⁴⁵⁶⁷⁸⁹]|^Work performed',t):a['ignore']=True
        if not cap and not a['head'] and count<2 and len(t)<24 and len(allrows)>52 and fs<.87*body:a['ignore']=True
    omitted={a['src'] for a in allrows if (a.get('ignore') and (re.match(r'^(?:author contributions?|review statement|received|correspondence|published by|∗|†|‡)',a['t'],re.I)))}
    for a in allrows:
        if a['src'] in omitted:a['ignore']=True
    return allrows

def ordered(lines,w,body):
    typical=[a for a in lines if not a.get('ignore') and a['words']>=3 and not a.get('title')]
    middle=w*.5
    left=[a for a in typical if a['x']<.28*w and .37*w<a['r']<.525*w]
    right=[a for a in typical if .48*w<a['x']<.68*w and a['r']>.73*w]
    if not left or not right or (len(left)+len(right)<5 and len(typical)>5):
        for a in lines:a['lane']=0
        return sorted(lines,key=lambda a:(a['base'],a['x']))
    middle=(statistics.median(a['r']for a in left)+statistics.median(a['x']for a in right))/2
    wide={a['src'] for a in lines if a['x']<middle-body*2 and a['r']>middle+body*2 and not a.get('ignore')}
    for a in lines:
        a['lane']=0 if a.get('title') or a['src'] in wide else (1 if a['x']<middle-body else 2)
    # A spanning caption or heading defines the boundary between column sets.
    result=[];lane1=[];lane2=[]
    for a in sorted(lines,key=lambda a:(a['base'],a['x'])):
        if a['lane']==0 and not a.get('ignore'):
            result.extend(lane1);result.extend(lane2);lane1=[];lane2=[]
            result.append(a)
        elif a['lane']==1:lane1.append(a)
        else:lane2.append(a)
    return result+lane1+lane2

def flows(g,a):
    prev=g[-1];s=max(a['size'],prev['size']);dy=a['base']-prev['base']
    if a['lane']!=prev['lane'] or dy<=.48*s or dy>(2.06 if g[0]['cap'] or a['src']==prev['src'] and prev['math'] else 1.69)*s:return False
    if a.get('title') or prev.get('title'):return a.get('title')==prev.get('title')
    if abs(a['size']-prev['size'])>.17*s:return False
    if a['cap'] or START.search(a['t']):return False
    if g[0]['cap'] and abs(a['x']-g[0]['x'])<s and not a['head'] and not re.search(r'[.!?]$',prev['t']):return True
    if a['head']!=prev['head'] and (a['bold']>.5 or prev['bold']>.5 or a['src']!=prev['src']):return False
    if a['head'] and prev['head'] and a['src']!=prev['src']:return False
    if a['head'] and prev['head'] and a['src']==prev['src'] and abs(a['x']-prev['x'])<4*s:return True
    x=min(t['x'] for t in g);r=max(t['r'] for t in g)
    # A first-line indent of three em is common in single-column journals.
    indent=len(g)==1 and prev['src']==a['src'] and 0<x-a['x']<=4*s and prev['r']-x>12*s and not prev['head']
    if (not indent and abs(a['x']-x)>2.55*s) or a['x']>r or a['r']<x:return False
    terminal=bool(re.search(r'[.!?:][\]"’”)]?$',prev['t']))
    if a['x']-x>.65*s and terminal and not START.match(g[0]['t']):return False
    if START.match(g[0]['t']) and not terminal and not a['head'] and abs(a['x']-x)<2*s and dy<1.55*s:return True
    if a['src']!=prev['src']:
        if terminal or dy>1.46*s and not g[0]['cap'] or a['x']-x>.78*s and not START.match(g[0]['t']):return False
        if len(g)>1 and prev['r']<r-2*s:return False
        if abs(a['x']-prev['x'])>1.8*s:return False
    return True

def emit(g,w,h,body):
    if not g:return
    t=''
    for a in g:t=join(t,a['t'])
    count=len(WORDS.findall(t));a=g[0];size=mostly(g,'size')
    if not count:return
    if len(g)==1 and not (a.get('title')or a['cap'] or a['head']):
        if count<3 or (len(t)<22 and count<4) or (size<.83*body and count<5):return
    if len(g)==1 and not (a['cap'] or a.get('title') or TITLE.match(t)) and count==1 and len(t)<7:return
    if len(t)>100 and sum(1 for s in t if s.isalpha())<.33*len(t):return
    if re.search(r"^(?:https?://|doi:)",t):return
    x,y,width,height=compact(g)
    if width<=0 or height<=0:return
    return dict(x=x,y=y,w=width,h=height,text=t,size=round(size,2),bold=sum(len(a['t'])*a['bold'] for a in g)>sum(len(a['t']) for a in g)*.5,
                lines=[compact([a])for a in g])

def separate(blocks):
    # Font ascenders and subscripts can extend into a neighbouring rectangle.
    # Keep adjacent masks disjoint without expanding over any unused margin.
    for lo,hi in zip(blocks,blocks[1:]):
        overlap=lo['y']+lo['h']-hi['y']
        if (overlap<=0 or overlap>min(lo['size'],hi['size'])*.46 or
                min(lo['x']+lo['w'],hi['x']+hi['w'])<=max(lo['x'],hi['x'])):continue
        seam=round(hi['y']+overlap/2,2)
        if seam<=lo['y'] or seam>=hi['y']+hi['h']:continue
        lo['h']=round(seam-lo['y'],2)
        hi['h']=round(hi['y']+hi['h']-seam,2)
        hi['y']=seam
        last=lo['lines'][-1];first=hi['lines'][0]
        last[3]=round(min(last[3],seam-last[1]),2)
        if first[1]<seam:
            first[3]=round(first[1]+first[3]-seam,2)
            first[1]=seam

def extract(path):
    if not fitz:raise UserError('未能加载本地 PDF 组件。')
    if not path or path.startswith(('//','\\\\')) or '://' in path:raise UserError('仅支持本机 PDF 文件。')
    p=Path(path)
    if not p.is_file():raise UserError('未找到 PDF，可能已被移动。')
    if p.stat().st_size>300*1024**2:raise UserError('PDF 超过 300 MB，请先拆分。')
    with fitz.open(str(p),filetype='pdf') as doc:
        if not doc.is_pdf:raise UserError('未识别到 PDF 文件。')
        if doc.needs_pass:raise UserError('PDF 需要密码，请使用已解锁的文件。')
        if not len(doc):raise UserError('PDF 中没有可显示的页面。')
        if len(doc)>512:raise UserError('文档超过 512 页，请先拆分后再翻译。')
        data=[];heads=collections.Counter();total=0
        for page in doc:
            pd=read(page);data.append(pd)
            total+=sum(len(a['t'])+40 for a in pd['atoms'])
            if total>14_000_000:raise UserError('文档文字量过大，请拆分后再试。')
            heads.update({sig(a['t'])for a in pd['atoms'] if a['y']<pd['h']*.115 or a['b']>pd['h']*.9})
    repeated={k for k,v in heads.items() if k and v>=2 and (v>=len(data)*.16 or len(k)>26)}
    body=statistics.median([d['body'] for d in data if d['atoms']]or[10])
    separate_backgrounds(data,body)
    pages=[];refs=False
    for i,pd in enumerate(data):
        w,h=pd['w'],pd['h']
        seq=ordered(select(pd,body,i,repeated),w,body)
        blocks=[];g=[]
        for a in seq+[None]:
            if a is not None:
                if APP.search(a['t']) or a['cap'] and refs and len(a['t'])>15:refs=False
                if REF.match(a['t']):refs=True
            include=a is not None and not refs and not a.get('ignore')
            if g and (not include or not flows(g,a)):
                block=emit(g,w,h,body)
                if block:blocks.append(block)
                g=[]
            if include:g.append(a)
        separate(blocks)
        pages.append({'w':round(w,3),'h':round(h,3),'blocks':blocks,'watermark':pd['watermark']})
    if not any(page['blocks'] for page in pages):raise UserError('没有可识别的英文正文。扫描件需先做文字识别。')
    return {'ok':True,'pages':pages}

def pack(r):return json.dumps(r,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode('utf-8')
if __name__=='__main__':
    try:
        if len(sys.argv)!=2:raise UserError('请指定一份本机 PDF。')
        line=pack(extract(sys.argv[1]))
        if len(line)>16*1024**2:raise UserError('排版结果过长，请拆分后再试。')
    except UserError as e:line=pack({'ok':False,'error':str(e)})
    except Exception:line=pack({'ok':False,'error':'PDF 读取失败，请检查文件是否完整或尝试另一份文件。'})
    protocol.write(line+b'\n')
    protocol.close()
