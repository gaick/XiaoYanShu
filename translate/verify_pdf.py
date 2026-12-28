# SPDX-License-Identifier: AGPL-3.0-only
"""Offline regression tests. Optionally pass a local path to the 22-page 5043.pdf."""
import sys
sys.dont_write_bytecode=True
from pathlib import Path
import argparse,json,subprocess,tempfile,time
HERE=Path(__file__).resolve().parent
RT=HERE/'portable'

def check(path,*,valid=True):
    start=time.perf_counter()
    proc=subprocess.run([str(RT/'python.exe'),'-I','-u','pdf_layout.py',str(path.resolve())],
            cwd=RT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=75)
    assert not proc.returncode and proc.stdout.count(b'\n')==1,(proc.returncode,proc.stderr[:250])
    obj=json.loads(proc.stdout.decode('utf-8'))
    assert obj['ok']==valid, (str(path),obj.get('error'))
    if not valid:
        assert obj['error'] and len(obj['error'])<200
        return
    for p in obj['pages']:
        assert 0<p['w']<50000 and 0<p['h']<50000
        for b in p['blocks']:
            assert b['size']>0 and b['text'] and type(b['bold'])==bool and b['lines']
            assert b['x']>=0 and b['y']>=0 and b['w']>0 and b['h']>0
            assert b['x']+b['w']<p['w']+.03 and b['y']+b['h']<p['h']+.03
            for x,y,w,h in b['lines']:
                assert x>=0 and y>=0 and w>0 and h>0
                assert b['x']-.03<=x and b['y']-.03<=y
                assert x+w<=b['x']+b['w']+.03 and y+h<=b['y']+b['h']+.03
    print(path.name,'pages',len(obj['pages']),'blocks',sum(len(p['blocks']) for p in obj['pages']),
          'bytes',len(proc.stdout),'seconds',round(time.perf_counter()-start,2))
    return obj['pages']

def watermark_test(pdf,folder):
    """A repeated raster backdrop must not hide prose or turn a real plot into prose."""
    sample=folder/'跨页底纹与科学插图.pdf'
    backdrop=pdf.Rect(82,106,518,674)
    diagram=pdf.Rect(122,278,478,411)
    table=pdf.Rect(60,470,540,556)
    equation=pdf.Rect(150,582,450,607)
    references=pdf.Rect(55,655,545,724)
    def raster(base,accent):
        pm=pdf.Pixmap(pdf.csRGB,pdf.IRect(0,0,150,180),False)
        pm.set_rect(pm.irect,base)
        for x in range(15,131,12):
            pm.set_rect(pdf.IRect(x,145-x//2,x+6,160),accent)
        return pm.tobytes('png')
    stamp=raster((252,252,252),(235,239,244))
    plot=raster((190,220,245),(36,97,157))
    paragraphs=[
        ['Water from the uplands moves through permeable layers',
         'before reaching the wells installed along the lower valley.',
         'The winter measurements indicate a rapid recovery.'],
        ['Rainfall during the following season increased storage',
         'within the shallow gravel beds near the river channel.',
         'All instruments recorded the same seasonal response.'],
    ]
    with pdf.open() as doc:
        for idx in range(3):
            p=doc.new_page(width=600,height=800)
            # Both pictures recur at exactly the same size and position. The
            # plot has selectable labels, but no flowing narrative inside.
            p.insert_image(backdrop,stream=stamp,keep_proportion=False)
            p.insert_image(diagram,stream=plot,keep_proportion=False)
            def put(x,y,text,font='Times-Roman'):
                p.insert_text((x,y),text,fontname=font,fontsize=12)
            # Short lines stop well before the right edge of the watermark.
            # This tests repetition across pages, not the wide-line fallback.
            for j,lines in enumerate(paragraphs):
                for k,line in enumerate(lines):
                    put(65+(36 if k==0 else 0),141+54*j+15*k,line)
            put(166,319,'Upper valley observation wells')
            put(166,372,'Lower valley observation wells')
            put(65,434,'Figure 1. Location of monitoring wells.')
            put(65,462,'Table 1. Water levels in the valley.')
            for y in (470,492,556):
                p.draw_line((60,y),(540,y))
            for y,left,right in [
                (487,'Monitoring site name','Seasonal water level'),
                (513,'Northern boundary station','Stable after summer'),
                (537,'Southern boundary station','Declined in winter')]:
                put(66,y,left); put(307,y,right)
            put(214,600,'q(x) = a + b (2)')
            put(65,638,'A continuous record is available for season '+str(idx+1)+'.')
            if idx==2:
                put(65,671,'References','Times-Bold')
                put(65,696,'Example Author. Field observations in a mountain valley.')
        doc.save(str(sample))
    pages=check(sample)
    assert len(pages)==3
    for idx,page in enumerate(pages):
        blocks=page['blocks']
        assert page.get('watermark') is True, ('backdrop missed',idx)
        # Confirm that each three-em first line stays in its own paragraph.
        for lines in paragraphs:
            matches=[b for b in blocks if b['text']==' '.join(lines)]
            assert len(matches)==1,('prose lost or split',idx,lines[0])
            rows=matches[0]['lines']
            assert len(rows)==3 and abs(rows[0][0]-rows[1][0]-36)<.1
            assert abs(rows[1][0]-rows[2][0])<.1
        text=' '.join(b['text'] for b in blocks)
        assert 'Figure 1.' in text and 'Table 1.' in text and 'season '+str(idx+1)+'.' in text
        protected=[diagram,table,equation]+([references] if idx==2 else [])
        for b in blocks:
            for x,y,w,h in b['lines']:
                mask=pdf.Rect(x,y,x+w,y+h)
                assert not any(mask.intersects(area) for area in protected),('protected area covered',idx,mask)
        assert not any(label in text for label in (
            'valley observation wells','Monitoring site name','boundary station',
            'Seasonal water level','q(x)','References','Example Author'))

def verify_5043(path):
    """Read an external local fixture only. No download, bundled article or text dump."""
    pages=check(path)
    assert len(pages)==22,('Unexpected page count',len(pages))
    assert all(p.get('watermark') for p in pages), 'Repeated watermark missing'
    blocks=pages[1]['blocks']
    counts=[len(b['lines']) for b in blocks]
    assert len(blocks)==6 and sum(counts)==37,('Page 2 paragraph / line counts',counts)
    assert counts==[3,3,13,9,1,8],('Page 2 paragraph boundaries',counts)
    assert blocks[4]['bold'] and 'Site descriptions' in blocks[4]['text']
    for n in (1,2,3,5):
        b=blocks[n]
        assert abs(b['lines'][0][0]-b['lines'][1][0]-3*b['size'])<.25,('Page 2 indent',n)
    for n,phrase in [(1,'machine learning (ML)'),(2,'A comprehensive review'),(5,'Bahr Al Najaf')]:
        assert phrase in blocks[n]['text'],('Page 2 missing phrase',n,phrase)
    print('5043 page 2: 37 lines, 6 paragraphs including heading, 4 three-em indents')

def synthetic_tests(pdf,folder):
    watermark_test(pdf,folder)
    sample=folder/'低地 河谷.pdf'
    with pdf.open() as doc:
        page=doc.new_page(width=600,height=770)
        def put(x,y,t,s=10,font='Times-Roman'):
            page.insert_text((x,y),t,fontsize=s,fontname=font)
        put(48,68,'Mapping groundwater recharge across a valley',18,'Times-Bold')
        put(48,90,'Alex Doe and John Doe')
        put(48,110,'Department of Earth Sciences, A University')
        put(48,145,'Abstract',12,'Times-Bold')
        for n in range(6):
            put(48,165+12*n,['Groundwater is supplied by precipitation, infil-','tration and stream recharge. Observations show','a shift in drainage with changing temperature.','Water flow is defined by K = 3 mm per day.','Recharge estimates depend on local field data','and the extent of irrigated land in the region.'][n])
            put(318,165+12*n,'The right column contains a second passage.')
        put(120,255,'f(x) = a + b (2)')
        put(48,282,'Figure 1. Measured values from observation wells.')
        put(48,318,'print("code should not be covered")',10,'Courier')
        put(48,352,'References',12,'Times-Bold')
        put(48,371,'An author and a source that should stay visible.')
        page=doc.new_page(width=600,height=770)
        put(48,67,'Appendix A. Model validation',12,'Times-Bold')
        put(48,90,'The additional observations support the main conclusions.')
        doc.save(str(sample))
        secured=folder/'密码.pdf'
        doc.save(str(secured),encryption=pdf.PDF_ENCRYPT_AES_256,owner_pw='owner',user_pw='user')
    blank=folder/'空白.pdf'
    with pdf.open() as doc:
        doc.new_page()
        doc.save(str(blank))
    pages=check(sample)
    t=' '.join(b['text']for p in pages for b in p['blocks'])
    assert 'infiltration' in t and 'Figure 1.' in t and 'K = 3' in t and 'Appendix A' in t,t
    assert all(x not in t for x in ('Doe','University','print(','An author','f(x)')),t
    assert all(b['w']<272 for b in pages[0]['blocks'] if b['y']>150)
    check(blank,valid=False); check(secured,valid=False); check(folder/'不存在.pdf',valid=False)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('paper',nargs='?',type=Path,metavar='5043.pdf',help='optional local paper supplied separately')
    args=parser.parse_args()
    if args.paper is not None and not args.paper.is_file():
        parser.error('Supply an existing local PDF file.')
    sys.path.insert(0,str(RT/'lib'))
    import pymupdf as pdf
    with tempfile.TemporaryDirectory(prefix='排版 测试 ',dir=HERE) as tmp:
        synthetic_tests(pdf,Path(tmp))
    if args.paper is not None:
        verify_5043(args.paper)
    for sample in [HERE.parent/'desktop'/'build'/'test.pdf', *sorted((HERE/'samples').glob('hess-*.pdf'))]:
        if not sample.is_file():continue
        pages=check(sample)
        text=[' '.join(b['text']for b in p['blocks'])for p in pages]
        if sample.name=='test.pdf' and 'Attention Is All You Need' in text[0]:
            assert 'Vaswani' not in text[0] and 'Abstract' in text[0]
            assert all('Figure '+str(k)+':' in ' '.join(text) for k in range(1,6))
            assert 'MultiHead(' not in text[4] and 'softmax(' not in text[3]
            assert 'Sequential Operations' not in text[5] and 'Table 1' in text[5]
        if sample.name.startswith('hess-28'):
            assert 'A comprehensive framework' in text[0] and 'Manzoni,' not in text[0][:180]
            assert 'Table 1.' in text[12] and 'Parameter estimate' not in text[12]
            assert 'RG + SM' not in text[4] and 'ET−' not in text[4]
            assert len(pages[3]['blocks'])==2 and not text[-1]
        if sample.name.startswith('hess-29'):
            assert 'Mapping groundwater-dependent ecosystems' in text[0]
            assert 'Abstract.' in text[0] and '1 Introduction' in text[0]
            assert all(b['w']<260 for b in pages[1]['blocks'])
            assert 'Groundwater model' in text[3] and 'exp(' not in text[3]
            assert 'Figure 7.' in text[9] and not text[-1]
    print('PDF layout tests passed')
if __name__=='__main__':
    if Path(sys.executable).resolve()!=(RT/'python.exe').resolve():
        raise SystemExit(subprocess.call([str(RT/'python.exe'),'-I','-u',str(Path(__file__).resolve()),*sys.argv[1:]]))
    sys.stdout.reconfigure(encoding='utf-8')
    main()
