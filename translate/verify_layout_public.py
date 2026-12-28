"""Check the PDFium layout protocol without PDF authoring libraries or network.

Run python translate/verify_layout_public.py after building the Windows runtime.
Optionally provide a local copy of the 22-page JUBES paper (DOI 10.29196/jubes.v34i5.7041).
"""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent


def stream(data, attrs=''):
    return f'<<{attrs} /Length {len(data)}>>\nstream\n'.encode() + data + b'\nendstream'


def fixture(path):
    """Two pages with selectable foreground text, a background and an inset image."""
    image = '/Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8'
    items = [
        b'<</Type /Catalog /Pages 2 0 R>>',
        b'<</Type /Pages /Count 2 /Kids [7 0 R 9 0 R]>>',
        b'<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>',
        b'<</Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold>>',
        stream(bytes([255, 239, 243, 255]), image),
        stream(bytes([55, 176, 72, 98]), image)
    ]
    for page in (1, 2):
        body = ['q 440 0 0 520 80 130 cm /Paper Do Q',
                'q 300 0 0 100 150 360 cm /Plot Do Q']
        def line(x, y, value, font='A'):
            body.append(f'BT /{font} 11 Tf {x} {800-y} Td ({value}) Tj ET')
        line(66, 42, f'Repeated running title on page {page}')
        line(66, 170, 'Field measurements', 'B')
        line(99, 198, 'The study area lies between two rivers connected by a broad valley.')
        line(66, 212, 'Several shallow wells were sampled during each survey to measure')
        line(66, 226, 'the response of groundwater levels to changes in rainfall.')
        line(170, 372, 'Ignore the labels inside this plot')
        line(66, 469, 'Figure 2. Seasonal variation in recharge.')
        for y in (490, 516, 542):
            body.append(f'66 {800-y} m 525 {800-y} l S')
        for y in (506, 532):
            line(75, y, 'Ignore the table entries')
            line(354, y, 'Ignore the data cells')
        for y in (578, 592, 606, 620):
            line(66, y, 'The left column describes the aquifer.')
            line(324, y, 'The right column shows the results.')
        line(100, 662, 'q = x + y + z')
        items.append(('<</Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] '
                      '/Resources <</Font <</A 3 0 R /B 4 0 R>> '
                      '/XObject <</Paper 5 0 R /Plot 6 0 R>>>> '
                      f'/Contents {len(items)+2} 0 R>>').encode())
        items.append(stream(('\n'.join(body)+'\n').encode()))
    doc = bytearray(b'%PDF-1.4\n')
    offsets = []
    for i, item in enumerate(items, 1):
        offsets.append(len(doc))
        doc.extend(f'{i} 0 obj\n'.encode()+item+b'\nendobj\n')
    offset = len(doc)
    doc.extend(f'xref\n0 {len(items)+1}\n0000000000 65535 f \n'.encode())
    for n in offsets:
        doc.extend(f'{n:010d} 00000 n \n'.encode())
    doc.extend(f'trailer\n<</Size {len(items)+1} /Root 1 0 R>>\nstartxref\n{offset}\n%%EOF\n'.encode())
    path.write_bytes(doc)


def read(command, path, valid=True):
    data = subprocess.run([*command, str(path.resolve())], capture_output=True, timeout=85, check=True)
    assert data.stdout.count(b'\n') == 1, 'Expected one JSON line'
    answer = json.loads(data.stdout)
    assert answer['ok'] == valid, answer.get('error')
    if not valid:
        assert answer['error']
        return
    for page in answer['pages']:
        for block in page['blocks']:
            assert block['text'] and block['size']>0 and isinstance(block['bold'],bool)
            assert block['lines']
            for x,y,w,h in block['lines']:
                assert 0 <= x < x+w <= page['w']+.04
                assert 0 <= y < y+h <= page['h']+.04
    return answer['pages']


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('article', type=Path, nargs='?')
    args.add_argument('--runtime', type=Path, default=HERE/'portable')
    opts = args.parse_args()
    runtime = opts.runtime.resolve()
    if not (runtime/'python.exe').is_file():
        raise SystemExit('Build the Windows runtime first or specify --runtime.')
    assert (runtime/'lib'/'pypdfium2_raw'/'pdfium.dll').is_file()
    command = [str(runtime/'python.exe'), '-I', '-u', str(runtime/'pdf_layout.py')]
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder)/'论文 排版.pdf'
        fixture(path)
        pages = read(command, path)
        assert len(pages)==2
        for page in pages:
            assert page['watermark'] and (page['w'], page['h']) == (600,800)
            blocks = page['blocks']
            assert len(blocks)==5, [b['text'] for b in blocks]
            assert blocks[0]['bold'] and blocks[0]['text']=='Field measurements'
            assert len(blocks[1]['lines'])==3 and blocks[1]['text'].endswith('changes in rainfall.')
            assert [row[0] for row in blocks[1]['lines']]==[99,66,66]
            assert blocks[2]['text'].startswith('Figure 2.')
            assert blocks[3]['text'].count('left column')==4
            assert blocks[4]['text'].count('right column')==4
            for b in blocks:
                for x,y,w,h in b['lines']:
                    assert y+h<340 or (y>440 and y+h<490) or (y>542 and y+h<650)
        path.write_bytes(b'invalid document')
        read(command, path, valid=False)
    print('PDFium smoke test passed: coordinates, columns, caption, watermark, table and plot protection.')
    if opts.article:
        pages = read(command, opts.article)
        assert len(pages)==22 and all(page['watermark'] for page in pages)
        second = pages[1]['blocks']
        assert [len(b['lines']) for b in second] == [3,3,13,9,1,8]
        assert second[4]['bold'] and 'Site descriptions' in second[4]['text']
        assert second[-1]['text'].endswith('assessing groundwater quality.')
        for i in (1,2,3,5):
            block = second[i]
            assert abs(block['lines'][0][0]-block['lines'][1][0]-3*block['size'])<.25
        print('JUBES regression passed. Block counts:', [len(p['blocks']) for p in pages])


if __name__ == '__main__':
    main()
