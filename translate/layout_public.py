"""Extract horizontal English paragraphs with PDFium. No OCR or page rendering.

Input: one local PDF path. Output: one JSON record on stdout. Distances are
points from the displayed crop box's upper left corner, after page rotation.
"""
import sys
sys.dont_write_bytecode = True
from collections import Counter
import base64
import ctypes
from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import struct

if __name__ == '__main__':
    output = os.fdopen(os.dup(1), 'wb')
    os.dup2(2, 1)

try:
    import pypdfium2 as pdf
    from pypdfium2 import raw
except (ImportError, OSError):
    pdf = None


class LayoutError(Exception):
    pass


@dataclass
class Row:
    left: float
    right: float
    baseline: float
    size: float
    font: str
    text: str
    origins: bytes

    @property
    def bold(self):
        return bool(re.search('bold|black|heavy|[-,]medi', self.font, re.I))

    @property
    def width(self):
        return self.right - self.left

    def rect(self, height):
        top = max(0, self.baseline - self.size * .91)
        bottom = min(height, self.baseline + self.size * .24)
        return [round(a, 2) for a in (self.left, top, self.width, bottom-top)]


def transform(page):
    left, bottom, right, top = page.get_bbox()
    return {0: lambda x, y: (x-left, top-y),
            90: lambda x, y: (y-bottom, x-left),
            180: lambda x, y: (right-x, y-bottom),
            270: lambda x, y: (top-y, right-x)}[page.get_rotation()]


def artwork(page, project, width, height):
    images, rules = [], []
    for n, obj in enumerate(page.get_objects([raw.FPDF_PAGEOBJ_IMAGE, raw.FPDF_PAGEOBJ_PATH])):
        if n > 60000:
            break
        try:
            box = obj.get_bounds()
            ancestor = obj.container
            while ancestor:
                box = ancestor.get_matrix().on_rect(*box)
                ancestor = ancestor.container
            a, b, c, d = box
            x, y = project(a, b)
            u, v = project(c, d)
            x, u = sorted((x, u))
            y, v = sorted((y, v))
            if obj.type == raw.FPDF_PAGEOBJ_IMAGE and u-x > 30 and v-y > 26:
                if (u-x)*(v-y) < .85*width*height:
                    images.append((x, y, u, v, *obj.get_px_size()))
            elif obj.type == raw.FPDF_PAGEOBJ_PATH and v-y < 3 and u-x > 3:
                rules.append((x, (y+v)/2, u))
        except (pdf.PdfiumError, ValueError):
            continue
    # Word processors often export individual table-cell borders.
    spans = []
    for x, y, u in sorted(rules, key=lambda rule: (round(rule[1], 1), rule[0])):
        if spans and abs(spans[-1][1]-y)<.12 and x <= spans[-1][2]+1.5:
            spans[-1][2] = max(spans[-1][2], u)
        else:
            spans.append([x, y, u])
    return images, [line for line in spans if line[2]-line[0] > width*.30]


# PDFium provides glyph placement but leaves paragraph and column analysis
# to the caller. Accumulate by baseline in content order, allowing raised
# or lowered smaller glyphs to stay within the surrounding text.
def read_rows(tp, project, width, height):
    count = tp.count_chars()
    if count > 130000:
        raise LayoutError('页面文字过密，请先拆分文档。')
    x0, y0 = ctypes.c_double(), ctypes.c_double()
    buf, flags = ctypes.create_string_buffer(256), ctypes.c_int()
    rows = []
    chars = []
    origins = []
    space = False
    right = baseline = left = size = 0
    font = ''
    first = 0
    def save():
        s = ''.join(chars).strip()
        if s and right > left+.05 and 0 < baseline <= height:
            # A bold label such as "Abstract." may open a normal sentence.
            raw.FPDFText_GetFontInfo(tp, first + len(s)//2, buf, len(buf), flags)
            middle = buf.value.decode('latin1')
            # Keep a compact copy of actual glyph positions for right-drag
            # selection. Reuse the coordinates we already read from PDFium.
            scale = 65535 / (right - left)
            starts = [min(65535, max(0, round((x-left)*scale))) for x in origins]
            packed = struct.pack(f'<{len(starts)}H', *starts)
            rows.append(Row(left, right, baseline, size, middle or font, s, packed))
        chars.clear()
        origins.clear()

    for i in range(count):
        code = raw.FPDFText_GetUnicode(tp, i)
        if code == 65534 or (code == 2 and raw.FPDFText_IsHyphen(tp, i)):
            code = 45
        if not 31 < code <= 0x10ffff or 0xd800 <= code <= 0xf8ff or code in (65535, 65533):
            continue
        c = chr(code)
        if c.isspace():
            space = True
            continue
        if not raw.FPDFText_GetCharOrigin(tp, i, x0, y0):
            continue
        x, y = project(x0.value, y0.value)
        z = raw.FPDFText_GetFontSize(tp, i)
        if not (0 <= x < width and 0 < y <= height and 1 <= z < 120):
            continue
        a, b, u, v = tp.get_charbox(i)
        l, r = project(a, b)[0], project(u, v)[0]
        end = min(width, max(l, r, x))
        if chars:
            shifted = abs(y-baseline)
            if (shifted > max(z, size)*(.57 if abs(z-size)>.12*size else .26)
                    or x < right-.8*size or x > right+1.48*size):
                save()
        if not chars:
            first = i
            raw.FPDFText_GetFontInfo(tp, i, buf, len(buf), flags)
            left, baseline, size, font = x, y, z, buf.value.decode('latin1')
        elif space or x-right > .22*size:
            chars.append(' ')
            origins.append(right)
        if z > size*1.15 and len(chars) < 5:
            baseline, size = y, z
        if z < .85*size and c in '0123456789+-':
            if y < baseline-.15*size:
                c = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'['0123456789+-'.index(c)]
            elif y > baseline+.10*size:
                c = '₀₁₂₃₄₅₆₇₈₉₊₋'['0123456789+-'.index(c)]
        chars.append(c)
        origins.append(x)
        right = end
        space = False
    save()
    return rows


def image_key(img):
    return tuple(round(a/2) for a in img)


def margin_key(row):
    return re.sub(r'[^a-z]', '', row.text.lower())[:85]


def scan(page):
    width, height = page.get_size()
    if not (1 < width < 50000 and 1 < height < 50000):
        raise LayoutError('页面尺寸异常。')
    project = transform(page)
    images, rules = artwork(page, project, width, height)
    tp = page.get_textpage()
    try:
        rows = read_rows(tp, project, width, height)
    finally:
        tp.close()
    return width, height, images, rules, rows


def protected(rows, images, rules, repeated, width, height):
    blocked = set()
    mark = False
    for img in images:
        x, y, u, v = img[:4]
        inside = [r for r in rows if y <= r.baseline-r.size*.3 <= v and
                  r.right > x and r.left < u]
        flowing = sum(len(r.text) >= 38 and r.width > width*.3 for r in inside)
        large = (v-y)*(u-x) > width*height*.17
        if large and (repeated[image_key(img)] > 1 or flowing >= 5) and (flowing >= 3 or (u-x)*(v-y) > .38*width*height):
            mark = True
        else:
            blocked.update(map(id, inside))
    # A tabular header is usually bounded by two matching horizontal rules;
    # follow the same span down to its bottom rule, stopping at prose.
    for i, (x, top, u) in enumerate(rules[:300]):
        for a, bot, c in rules[i+1:i+8]:
            if bot-top > 60:
                break
            if not (7 < bot-top and abs(x-a)<4 and abs(u-c)<4):
                continue
            body = [r for r in rows if top<r.baseline<bot and x-2<=r.left<u]
            if len(body)<2 or (len(body)<4 and max(r.width for r in body)>.65*(u-x)):
                continue
            bottom = bot
            for xx, yy, uu in rules[i+2:]:
                if yy-bottom > (height*.55 if bottom == bot else 56):
                    break
                if yy>bottom+5 and abs(xx-x)<4 and abs(uu-u)<4:
                    if any(r.width > .75*(u-x) and bottom<r.baseline<yy and
                           len(letters.findall(r.text))>5 and x-6<=r.left<u for r in rows):
                        break
                    bottom = yy
            blocked.update(id(r) for r in rows if top<r.baseline<bottom and x-3<=r.left<u)
            break
    return blocked, mark


caption = re.compile(r'^(fig(?:ure)?|table|box|plate|scheme)\.?\s*[A-Z]?\d+', re.I)
reference = re.compile(r'^(?:\d+\.?\s*)?(references|bibliography|literature cited|works cited)\s*[:.]?$', re.I)
appendix = re.compile(r'^(appendix|supplement(?:ary)?\b|annex)', re.I)
begin = re.compile(r'^(?:1\.?\s+)?(?:abstract|introduction)\b', re.I)
junk = re.compile(r'@|https?://|www\.|doi[:. ]|©|^arxiv|^received[: ]|^published[: ]|^(vol\.|issn:)', re.I)
letters = re.compile('[A-Za-z]{2,}')


def eligible(r, body):
    if r.size < .72*body or r.width < r.size*2 or junk.search(r.text):
        return False
    if re.search(r'courier|mono|SFTT', r.font, re.I):
        return False
    if re.search(r'[=≤≥∑∫∂]', r.text) and (len(re.findall(r'[+−<>×∫∑]', r.text))>1 or re.search(r'\(\d+\)$',r.text)):
        return False
    if r.bold or caption.match(r.text) or reference.match(r.text):
        return bool(letters.search(r.text))
    words = letters.findall(r.text)
    if len(words)<3 or sum(map(len, words)) < 11:
        return False
    if len(words) < 7 and re.search(r'[=∑∫≤≥∂]', r.text):
        return False
    return True


def sections(rows, width):
    rows = sorted(rows, key=lambda r: (round(r.baseline, 1), r.left))
    mid = width/2
    side = lambda r: 0 if r.right < mid+1 else 1 if r.left > mid-1 else 2
    cnt = Counter(side(r) for r in rows if r.width > width*.22)
    if min(cnt[0],cnt[1]) < 3 or cnt[2] > max(cnt[0],cnt[1]):
        yield rows
        return
    columns = [[], []]
    across = []
    below_right = max((r.baseline for r in rows if side(r)==1 and r.width>width*.22), default=0)
    for r in rows:
        s = side(r)
        if s == 2 or (reference.match(r.text) and s==0 and columns[1] and below_right<r.baseline):
            yield from columns
            columns = [[], []]
            across.append(r)
        else:
            if across:
                yield across
                across = []
            columns[s].append(r)
    if across:
        yield across
    yield from columns


def paragraph(group, height):
    text = ''
    starts = []
    glyphs = []
    for line in group:
        if text.endswith('-') and line.text[0].islower():
            if not re.search(r'\b(?:semi|non|multi|high|low|cross|large|small|long|short|data|pre|post|well|real)-$', text, re.I):
                text = text[:-1]
                glyphs[-1] = glyphs[-1][:-2]
        elif text:
            text += ' '
        starts.append(len(text))
        glyphs.append(line.origins)
        text += line.text
    rects = [r.rect(height) for r in group]
    x, y = min(r[0] for r in rects), min(r[1] for r in rects)
    w = max(r[0]+r[2] for r in rects)-x
    h = max(r[1]+r[3] for r in rects)-y
    return dict(text=text, x=x, y=y, w=round(w, 2), h=round(h, 2),
                lines=rects, size=round(group[0].size, 2), bold=group[0].bold,
                lineStarts=starts, glyphs=[base64.b64encode(xs).decode('ascii') for xs in glyphs])


def flows(lines, nxt):
    prev = lines[-1]
    em = prev.size
    distance = nxt.baseline-prev.baseline
    if not (.62*em < distance < 1.60*em) or abs(em-nxt.size) > .16*em:
        return False
    if (nxt.bold != prev.bold or caption.match(nxt.text) or begin.match(nxt.text)
            or re.match(r'key\s*words\s*[:.]', nxt.text, re.I)):
        return False
    delta = nxt.left-prev.left
    if delta > .64*em or delta < -4*em:
        return False
    if prev.right < nxt.right - 3.2*em and prev.text.endswith(('.', '?', '!')):
        return False
    return True


def extract(path):
    if not pdf:
        raise LayoutError('缺少 PDFium 版面组件，请重新构建。')
    if not path.is_file() or not 0 < path.stat().st_size <= 300*1024**2:
        raise LayoutError('PDF 不存在、为空或超过 300 MB。')
    pages = []
    images, margins, sizes = Counter(), Counter(), Counter()
    total = 0
    with pdf.PdfDocument(path) as document:
        if not 0 < len(document) <= 512:
            raise LayoutError('文档页数需在 1 至 512 页之间。')
        for page in document:
            try:
                data = scan(page)
            finally:
                page.close()
            pages.append(data)
            w, h, art, _, rows = data
            total += sum(len(r.text) for r in rows)
            if total > 8500000:
                raise LayoutError('文档文字过多，请先拆分。')
            images.update(set(image_key(img) for img in art))
            margins.update({margin_key(r) for r in rows if r.baseline<h*.14 or r.baseline>h*.9})
            for r in rows:
                if r.width > .22*w:
                    sizes[round(r.size,1)] += len(r.text)
    body = sizes.most_common(1)[0][0] if sizes else 10
    result = []
    bibliography = False
    for page_num, (w, h, art, rules, rows) in enumerate(pages):
        skip, mark = protected(rows, art, rules, images, w, h)
        blocks = []
        intro = min((r.baseline for r in rows if begin.match(r.text)), default=0) if page_num==0 else 0
        title_lines = [r for r in rows if page_num==0 and r.baseline<intro-1 and
                       r.size>=body*1.15 and id(r) not in skip and eligible(r,body)]
        if title_lines:
            largest = max(r.size for r in title_lines)
            title_lines = [r for r in title_lines if r.size>=.92*largest]
            title_lines.sort(key=lambda r: r.baseline)
            title = [title_lines[0]]
            for r in title_lines[1:]:
                if .6*r.size < r.baseline-title[-1].baseline < 1.65*r.size:
                    title.append(r)
            blocks.append(paragraph(title, h))
        for column in sections([r for r in rows if id(r) not in skip and r.baseline>=intro-1], w):
            group = []
            for r in column:
                if reference.match(r.text):
                    bibliography = True
                elif appendix.match(r.text) or caption.match(r.text) or (r.bold and r.size>1.13*body):
                    bibliography = False
                if bibliography or r.baseline<.022*h or r.baseline>.966*h:
                    continue
                if (r.baseline<.14*h or r.baseline>.90*h) and margins[margin_key(r)]>=2:
                    continue
                if not eligible(r, body):
                    if not group or not letters.search(r.text) or not flows(group,r) or len(r.text)>48 or r.width<1.5*r.size or "=" in r.text:
                        continue
                if group and not flows(group, r):
                    blocks.append(paragraph(group, h))
                    group = []
                group.append(r)
            if group:
                blocks.append(paragraph(group, h))
        result.append(dict(w=round(w,2), h=round(h,2), blocks=blocks, watermark=mark))
    if not any(p['blocks'] for p in result):
        raise LayoutError('未识别到英文正文。扫描件请先进行文字识别。')
    return dict(ok=True, pages=result)


if __name__ == '__main__':
    try:
        if len(sys.argv) != 2:
            raise LayoutError('请指定本机 PDF 文件。')
        layout = extract(Path(sys.argv[1]))
        def encode():
            return json.dumps(layout, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8')
        message = encode()
        # Selection metadata is optional. Never reject a previously readable
        # large document solely because of the additional geometry.
        for field in ('glyphs', 'lineStarts'):
            if len(message) <= 16*1024**2:
                break
            for p in layout['pages']:
                for b in p['blocks']:
                    b.pop(field, None)
            message = encode()
        if len(message) > 16*1024**2:
            raise LayoutError('排版结果过大，请先拆分文档。')
    except Exception as exc:
        error = str(exc) if isinstance(exc, LayoutError) else '无法读取 PDF，请检查文件是否损坏或受密码保护。'
        message = json.dumps(dict(ok=False, error=error), ensure_ascii=False).encode('utf-8')
    output.write(message + b'\n')
    output.close()
