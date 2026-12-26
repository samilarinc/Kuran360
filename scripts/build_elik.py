#!/usr/bin/env python3
"""
Builds Hasan Elik & Muhammed Coşkun's "İndirildiği Dönemin Işığında Kur'an Tefsiri – Tevhit Mesajı" (Fikir Yayınları,
2013) from the scanned book on archive.org, as two things the app reads:

  - the meal: a translation pack, a flat { "<surah>:<verse>": "<meal>" } map (see src/services/translationPacks.ts).
    The book's body text is an explanatory translation in verse groups ("20-24. Nitekim ..."); a group's text sits on
    its first verse and the group's other verses say so, as the Muhammed Hüseyin pack does.
  - the tafsir: elik-tr, blocks over the same verse groups holding the group's footnotes (the book's commentary)
    and, on a surah's first group, the surah introduction. Same layout as scripts/build_tafsir.py writes.

Not published yet: the publisher's permission is pending. Outputs go to scripts/.cache/tafsir/elik/out/ unless
--publish is given (then public/translations/ and public/tafsir-data/elik-tr/).

The source is a Text PDF made with Acrobat ClearScan: the glyphs are right but its text layer is poor ("Thberi",
"kullan"), so the pages are OCR'd again:
  1. Each page is rendered at 400 dpi, its text column cut out (the column sits right or left; a blank page midway
     swaps the sides, so the side comes from where the PDF's text layer has its lines), light gray pushed to black,
     and read by tesseract (tur, psm 6: its layout analysis drops lines next to the Arabic blocks).
  2. Verse numbers open paragraphs in a very light gray: each indented paragraph's number is cropped and read again
     with a near-white threshold, digits only; the PDF's own text layer gives a second reading.
  3. Footnote marks, the footnote numbers and the rule over the footnotes are printed pink: the marks give each
     footnote its paragraph (the k-th mark on a page goes with the k-th footnote starting on it), the rule splits
     body text from footnotes.
  4. The margin note ("2. Sûre / Bakara 30-34") gives each page's verse range.
  5. Per surah, blocks are aligned to verses at once (dynamic programming): starts increase from 1, readings,
     margin ranges and read spans score, a paragraph wrongly taken as numbered may be dropped. Pages where the
     readings disagree were read by eye (Claude Haiku, from page images) into scripts/data/elik-page-numbers.json,
     which outranks the OCR.

Needs pdftoppm/pdftotext (poppler-utils), tesseract with the tur model, Pillow, and the other Turkish tafsirs under
public/tafsir-data/ (their words make the vocabulary that tells Turkish lines from OCR'd Arabic).

Usage: python3 scripts/build_elik.py [--publish] [--jobs N]
"""
import gzip
import hashlib
import html
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from multiprocessing import Pool

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CACHE = os.path.join(ROOT, 'scripts', '.cache', 'tafsir', 'elik')
PAGE_NUMBERS = os.path.join(ROOT, 'scripts', 'data', 'elik-page-numbers.json')
ITEM = 'indirildigi-donemin-isiginda-kuran-tefsiri-tevhit-mesaji-hasan-elik-muhammed-coskun'
PDF_NAME = "İndirildiği Dönemin Işığında Kur'an Tefsiri - Tevhit Mesajı Hasan Elik & Muhammed Coşkun.pdf"
PDF = os.path.join(CACHE, 'book.pdf')
FIRST_PAGE = 33  # Fâtiha; before it: title pages, contents, the authors' introduction, bibliography
DPI = 400
EDITION = 'elik-tr'
PACK_FILE = 'elik-tevhit-mesaji.json'

LETTERS = re.compile(r"[a-zçğıöşüâîûA-ZÇĞİÖŞÜÂÎÛ]+")
SHORT = {'ve', 'o', 'bu', 'ki', 'de', 'da', 'mi', 'ey', 'şu', 'ne', 'ya', 'en', 'ile', 'bir', 'hz', 'bk', 'md', 'b'}
SURAH_HEAD = re.compile(r'^[A-ZÇĞİÖŞÜÂÎÛ ]{4,}(?:[^\S ]\s*)?S[ÛUÜ]RE\s*$')  # "İKİNCİ SÛRE"
NUMISH = re.compile(r'^[\dıIl|!.,:;\-–—]+$')


def cache(*parts):
    path = os.path.join(CACHE, *parts)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    return path


def run(*args, **kw):
    return subprocess.run(list(args), check=True, capture_output=True, text=True,
                          env={**os.environ, 'OMP_THREAD_LIMIT': '1'}, **kw).stdout


# --- Source, page layout, the PDF text layer ---

def download():
    if os.path.exists(PDF):
        return
    url = f'https://archive.org/download/{ITEM}/{urllib.parse.quote(PDF_NAME)}'
    print('downloading', url)
    req = urllib.request.Request(url, headers={'User-Agent': 'Kuran360-tafsir-import/1.0'})
    with urllib.request.urlopen(req, timeout=600) as r, open(PDF + '.part', 'wb') as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
    os.replace(PDF + '.part', PDF)


def pdf_layer():
    """The PDF's own text layer, per page: [[x0, y0, y1, [[x, word], ...]], ...] in 400 dpi pixels."""
    path = cache('pdflayer.json')
    if os.path.exists(path):
        return json.load(open(path, encoding='utf-8'))
    raw = run('pdftotext', '-bbox-layout', PDF, '-')
    f = DPI / 72
    pages = []
    for p in raw.split('<page ')[1:]:
        lines = []
        for lm in re.finditer(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)">(.*?)</line>', p, re.S):
            words = re.findall(r'<word xMin="([\d.]+)" [^>]*>(.*?)</word>', lm.group(4))
            lines.append([round(float(lm.group(1)) * f), round(float(lm.group(2)) * f), round(float(lm.group(3)) * f),
                          [[round(float(x) * f), html.unescape(w)] for x, w in words]])
        pages.append(lines)
    json.dump(pages, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
    return pages


def layouts(layer):
    """{page: True} for pages whose text column sits right (the PDF layer's long lines start right of 400 px)."""
    right = {}
    for i, lines in enumerate(layer, 1):
        xs = sorted(l[0] for l in lines if len(l[3]) > 6)
        right[i] = xs[len(xs) // 2] > 400 if xs else bool(i % 2)
    return right


def column(right):
    """The text column's x range (400 dpi pixels)."""
    return (470, 2440) if right else (60, 2030)


# --- Per page OCR ---

def render(page, path, x=None, y=None, w=None, h=None, dpi=DPI, gray=True):
    args = ['pdftoppm', '-f', str(page), '-l', str(page), '-r', str(dpi), '-singlefile', '-png']
    if gray:
        args.append('-gray')
    if x is not None:
        args += ['-x', str(x), '-y', str(y), '-W', str(w), '-H', str(h)]
    run(*args, PDF, path)
    return path + '.png'


def ocr_page(job):
    """tesseract hOCR of the page's text column, light gray (verse and footnote numbers) pushed to black."""
    from PIL import Image
    page, right = job
    out = cache('ocr', f'{page}.hocr')
    if os.path.exists(out):
        return
    png = render(page, cache('tmp', f'p{page}'))
    x0, x1 = column(right)
    im = Image.open(png).convert('L').point(lambda v: 0 if v < 225 else 255)
    im.crop((x0, 0, x1, im.height)).save(png)
    run('tesseract', png, out[:-5], '-l', 'tur', '--psm', '6', 'hocr')
    os.remove(png)


def margin_page(job):
    """OCR of the margin note: '1. Cüz / 2. Sûre / Bakara 30-34'."""
    from PIL import Image
    page, right = job
    out = cache('margin', f'{page}.txt')
    if os.path.exists(out):
        return
    png = render(page, cache('tmp', f'm{page}'), x=60 if right else 2030, y=250, w=420, h=1300)
    Image.open(png).convert('L').point(lambda v: 0 if v < 200 else 255).save(png)
    text = run('tesseract', png, '-', '-l', 'tur', '--psm', '6')
    os.remove(png)
    open(out, 'w', encoding='utf-8').write(text)


def margin_range(page):
    """-> (surah, first verse, last verse) of the page's margin note; None where unread."""
    t = open(cache('margin', f'{page}.txt'), encoding='utf-8').read()
    surah = re.search(r'(\d{1,3})\s*(?:\.\s*)?S[ûuüÛU]re', t)
    rng = re.search(r'([A-ZÇĞİÖŞÜÂ][\w\'’ÂâÎîÛû-]+(?:\s[\w\'’-]+)?)\s+(\d{1,3})(?:\s*(?:[-–]\s*)?(\d{1,3}))?\W*$', t, re.M)
    lo = int(rng.group(2)) if rng else None
    return (int(surah.group(1)) if surah else None, lo, int(rng.group(3)) if rng and rng.group(3) else lo)


def page_lines(page, right):
    """The OCR'd lines of a page: dict(x0, y0, x1, y1, xs (x-height), t, w: [(x0, y0, x1, y1, word)]), page pixels."""
    dx = column(right)[0]
    t = open(cache('ocr', f'{page}.hocr'), encoding='utf-8').read()
    out = []
    for lm in re.finditer(r"<span class='ocr_(?:line|textfloat|header|caption)' id='[^']+' title=\"bbox (\d+) (\d+) (\d+) (\d+);[^\"]*?x_size ([\d.]+)[^\"]*\">(.*?)</span>\s*(?=<span class='ocr_(?:line|textfloat|header|caption)'|</p>)", t, re.S):
        words = []
        for a, b, c, d, w in re.findall(r"<span class='ocrx_word'[^>]*title='bbox (\d+) (\d+) (\d+) (\d+)[^']*'[^>]*>(.*?)</span>", lm.group(6), re.S):
            w = html.unescape(re.sub(r'<[^>]+>', '', w)).strip()
            if w:
                words.append((int(a) + dx, int(b), int(c) + dx, int(d), w))
        if words:
            out.append(dict(x0=int(lm.group(1)) + dx, y0=int(lm.group(2)), x1=int(lm.group(3)) + dx, y1=int(lm.group(4)),
                            xs=float(lm.group(5)), t=' '.join(w[4] for w in words), w=words))
    return out


def pink_marks(page):
    """Boxes (400 dpi pixels) of the pink print: footnote marks and numbers, the footnote rule. From a 100 dpi render."""
    from PIL import Image
    png = render(page, cache('tmp', f'c{page}'), dpi=100, gray=False)
    im = Image.open(png).convert('RGB')
    os.remove(png)
    w, h = im.size
    px = im.load()
    pink = {(x, y) for y in range(h) for x in range(w)
            if (lambda r, g, b: r > 180 and r - g > 45 and r - b > 25)(*px[x, y])}
    marks = []
    while pink:
        stack = [pink.pop()]
        comp = []
        while stack:
            x, y = stack.pop()
            comp.append((x, y))
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    if (x + dx, y + dy) in pink:
                        pink.remove((x + dx, y + dy))
                        stack.append((x + dx, y + dy))
        if len(comp) >= 3:
            xs = [c[0] for c in comp]
            ys = [c[1] for c in comp]
            marks.append((min(xs) * 4, min(ys) * 4, (max(xs) + 1) * 4, (max(ys) + 1) * 4))
    # a number's digits are separate components: merge those side by side
    marks.sort(key=lambda m: (m[1] // 40, m[0]))
    merged = []
    for m in marks:
        if merged and abs(merged[-1][1] - m[1]) < 40 and 0 <= m[0] - merged[-1][2] < 30:
            a = merged[-1]
            merged[-1] = (a[0], min(a[1], m[1]), m[2], max(a[3], m[3]))
        else:
            merged.append(m)
    return merged


def read_number(page, x_word, y0, y1, left):
    """The light gray verse number left of a paragraph's first word, read on its own as digits."""
    from PIL import Image
    x = max(left - 40, x_word - 330)
    w = x_word - 6 - x
    if w < 20:
        return ''
    png = render(page, cache('tmp', f'n{page}_{y0}'), x=x, y=y0 - 12, w=w, h=y1 - y0 + 24)
    im = Image.open(png).convert('L').point(lambda v: 0 if v < 248 else 255)
    im.resize((im.width * 2, im.height * 2)).save(png)
    text = run('tesseract', png, '-', '--psm', '7', '-c', 'tessedit_char_whitelist=0123456789-.')
    os.remove(png)
    return text.strip()


def to_number(s):
    """'12.' / '12-14.' / 'ı.' -> (12, None) / (12, 14) / (1, None); None when unreadable."""
    s = re.sub(r'[ıIl|]', '1', s).replace('—', '-').replace('–', '-')
    m = re.match(r'^\s*(\d{1,3})\s*(?:-\s*(\d{1,3})\s*)?(?:[.\-]\s*)?$', s)
    if not m:
        return None
    a, b = int(m.group(1)), int(m.group(2)) if m.group(2) else None
    while b is not None and b > a + 40 and b >= 10:
        b //= 10  # a trailing period read as a digit ("30-335" for "30-33.")
    return a, (b if b is not None and b > a else None)


# --- Telling Turkish from OCR'd Arabic ---

VOCAB = None


def norm(w):
    return w.replace('I', 'ı').replace('İ', 'i').lower()


def vocab():
    """Words of the other Turkish tafsirs (seen twice or more)."""
    global VOCAB
    if VOCAB is None:
        path = cache('vocab.json')
        if not os.path.exists(path):
            counts = {}
            for edition in ['kuranyolu-tr', 'elmalilitam-tr', 'bilmen-tr', 'tefhim-tr', 'saadi-tr', 'muhtasar-tr']:
                data = json.load(open(os.path.join(ROOT, 'public', 'tafsir-data', edition, 'all.json'), encoding='utf-8'))
                for blocks in data['surahs'].values():
                    for b in blocks:
                        for w in LETTERS.findall(b['text']):
                            counts[norm(w)] = counts.get(norm(w), 0) + 1
            json.dump([w for w, n in counts.items() if n >= 2], open(path, 'w', encoding='utf-8'), ensure_ascii=False)
        VOCAB = set(json.load(open(path, encoding='utf-8')))
    return VOCAB


def turkish_ratio(text):
    words = LETTERS.findall(text)
    if not words:
        return 0.0
    v = vocab()
    return sum(len(w) for w in words if norm(w) in v or norm(w) in SHORT) / sum(len(w) for w in words)


# --- A page's content ---

def join_line(a, b):
    if re.search(r'[a-zçğıöşüâîû]-$', a) and re.match(r'[a-zçğıöşüâîû]', b):
        return a[:-1] + b
    return a + ' ' + b


def strip_marks(line, refs):
    """Drops the footnote superscripts (pink marks) from a line's words -> (text, the marks on the line)."""
    hits = sorted((r for r in refs if line['y0'] - 25 <= (r[1] + r[3]) / 2 <= line['y1'] + 5
                   and line['x0'] - 10 <= r[0] <= line['x1'] + 30), key=lambda r: r[0])
    words = []
    for x0, _, x1, _, w in line['w']:
        for r in hits:
            if x0 - 5 <= r[0] <= x1 + 25:
                if r[0] <= x0 + 5:
                    w = ''  # the mark read as a word of its own
                else:
                    keep = max(1, round(len(w) * (r[0] - x0) / max(1, x1 - x0)))
                    head, tail = w[:keep], w[keep:]
                    w = head + re.sub(r"(?<![\d?!*'\"”“’.,])[\d?!*'\"”“’.,]+$", '', tail) if re.search(r'[\d?*”"]', tail) or not tail else head + tail
                    w = re.sub(r'(?<=[a-zçğıöşüâîû.,;:!?)])\d{1,3}$', '', w)
        if w:
            words.append(w)
    return ' '.join(words), hits


def page_units(job):
    """
    A page in reading order: ['para', text, number, page, y] (an indented paragraph; number (a, b), '?' when one
    is printed but unread, None when there is none), ['cont', text, None, page, y] (a paragraph going on from the
    page before), ['head', text, y] (a section heading), ['ref', k] (a footnote mark in the k-th paragraph),
    ['foot', text, starts] (a footnote, or a footnote going on from the page before).
    """
    page, right = job
    out = cache('pages', f'{page}.json')
    if os.path.exists(out):
        return json.load(open(out, encoding='utf-8'))
    lines = page_lines(page, right)
    marks = pink_marks(page)
    col_left, col_right = (450, 2440) if right else (60, 2030)
    # the footnote rule starts at the column's left edge; the margin note has a rule of its own outside it
    rules = [m for m in marks if 400 < m[2] - m[0] < 720 and m[3] - m[1] < 20 and m[1] > 600
             and col_left <= m[0] <= col_left + 160]
    refs = [m for m in marks if m[2] - m[0] < 80 and m[3] - m[1] >= 12 and col_left <= m[0] <= col_right]
    sep = rules[0][1] if rules else None
    body, foot = [], []
    for l in lines:
        t = l['t'].strip()
        if l['y0'] < 260 or re.fullmatch(r'[—\-–.\s]*\d+[—\-–.\s]*', t):
            continue  # running head, page number
        if SURAH_HEAD.match(t):
            body.append(dict(l, kind='surah'))
            continue
        in_notes = sep is not None and l['y0'] > sep
        if l['xs'] > 75 or turkish_ratio(t) < (0.5 if in_notes else 0.7):
            continue  # Arabic (verses, quotations), ornaments
        if in_notes:
            foot.append(l)
        else:
            words = LETTERS.findall(t)
            caps = t.upper() == t and len(words) >= 2 and sum(map(len, words)) >= 6
            body.append(dict(l, kind='head' if caps else 'main'))
    body.sort(key=lambda l: l['y0'])
    # the column's left edge: the leftmost x two body lines share (paragraph starts are indented)
    left = 510 if right else 162
    xs = sorted(l['x0'] for l in body if l['kind'] == 'main')
    for i in range(len(xs) - 1):
        if xs[i + 1] - xs[i] <= 15:
            left = xs[i]
            break
    units, para, paras = [], None, 0
    body_refs = [r for r in refs if sep is None or r[1] < sep]
    for l in body:
        if l['kind'] == 'surah':
            units.append(['surah', l['y0']])
            para = None
            continue
        if l['kind'] == 'head':
            units.append(['head', l['t'], l['y0']])
            para = None
            continue
        text, hits = strip_marks(l, body_refs)
        indented = l['x0'] - left > 60
        if indented or para is None:
            num = None
            if indented:
                ws, k = l['w'], 0
                # tokens before the first word are the verse number misread ("v r.", "2 4.", "..")
                while k < len(ws) - 1 and (NUMISH.match(ws[k][4]) or re.search(r'\d', ws[k][4])
                                           or len(ws[k][4]) <= 2 and not ws[k][4][0].isupper()
                                           or not LETTERS.search(ws[k][4])):
                    k += 1
                lead = ' '.join(w[4] for w in ws[:k])
                read = read_number(page, ws[k][0], l['y0'], l['y1'], left + 30)
                n = to_number(read) or to_number(lead)
                num = list(n) if n else ('?' if (read.strip('.-') or lead) else None)
                if k:
                    text = ' '.join(re.sub(r'^\W+$', '', w) for w in text.split(' ')[k:])
            para = ['para' if indented else 'cont', text.strip(), num, page, l['y0']]
            units.append(para)
            paras += 1
        else:
            para[1] = join_line(para[1], text)
        units += [['ref', paras - 1] for _ in hits]
    fleft = min((l['x0'] for l in foot), default=0)
    note = None
    for l in sorted(foot, key=lambda l: l['y0']):
        if l['x0'] - fleft < 22:  # a footnote's first line starts at the edge, the rest are indented
            ws = l['t'].split(' ')
            if ws and (re.search(r'\d', ws[0]) or len(ws[0]) <= 2 and norm(ws[0]) not in SHORT):
                ws = ws[1:]  # its number
            note = ['foot', ' '.join(ws), True]
            units.append(note)
        elif note is None:
            note = ['foot', l['t'], False]
            units.append(note)
        else:
            note[1] = join_line(note[1], l['t'])
    json.dump(units, open(out, 'w', encoding='utf-8'), ensure_ascii=False)
    return units


# --- The book ---

def pdf_number(layer, page, y):
    """The verse number the PDF's text layer has at the start of the line at y, or None."""
    for _, y0, _, words in layer[page - 1]:
        if abs(y0 - y) < 45 and words:
            lead = []
            for _, w in words:
                if not re.fullmatch(r'[\dıIl|>.\-–·]+', w):
                    break
                lead.append(w)
            if lead:
                return to_number(''.join(lead).replace('>', '').replace('·', '-'))
    return None


WORD = re.compile(r"^[“(\"]?[A-ZÇĞİÖŞÜÂÎÛ]?[a-zçğıöşüâîû]{4,}(['’][a-zçğıöşüâîû]+)?[.,;:!?”)\"]*$")
MUQATTAAT = {'elif', 'lâm', 'mim', 'sâd', 'râ', 'kâf', 'kaf', 'hâ', 'yâ', 'ayn', 'tâ', 'sin', 'nûn', 'eliflâm'}


def muqattaat(text):
    """"Tâ sin mim!": the opening letters of a surah, which look like noise to the checks below."""
    words = LETTERS.findall(text)
    return 0 < len(words) <= 6 and all(norm(w) in MUQATTAAT for w in words)


def junk(text):
    """OCR of the Arabic text or of the gray verse panels: few known words, few well formed long words."""
    if muqattaat(text):
        return False
    tokens = text.split()
    shaped = sum(1 for t in tokens if WORD.match(t)) / max(1, len(tokens))
    ratio = turkish_ratio(text)
    return (ratio < 0.7 or len(re.findall(r'[a-zçğıöşüâîû]{3,}', text)) < 2 or shaped < 0.27
            or (len(text) < 40 and shaped < 0.5 and ratio < 0.8))


def intro_head(text):
    """The intro's first line is the surah's motto after the name box and an ornament: "ire ——— ide Hz. İsâ'dan..."."""
    text = re.sub(r'^.{0,20}?\bm ekke\b', 'Mekke', text)
    text = re.sub(r' (?:[A-Za-zİ]{1,3} )?(ekke|edine) ?(?=dönem)', r'\n\nM\1 ', text)  # the next paragraph, joined on
    tokens = text.split(' ')
    for k, t in enumerate(tokens[:10]):
        if t[:1].isupper() and (known(t) or WORD.match(t)):
            return ' '.join(tokens[k:])
    return text


DROP_CAPS = {'ekke': 'Mekke', 'edine': 'Medine', 'akara': 'Bakara', 'enel': 'Genel'}


def drop_cap(text):
    """An intro paragraph whose big first letter was lost: "ekke döneminin..."."""
    text = re.sub(r'\b(ekke|edine)(?=dönem)', r'\1 ', text)
    m = re.match(r'(?:[A-Za-zİ]{1,3} +)?(\w+)\b', text)  # the letter may come out as "M ", "IN ", "TM "...
    if m and m.group(1) in DROP_CAPS:
        return DROP_CAPS[m.group(1)] + text[m.end():]
    return re.sub(r'^(?:IN|IM|TM|Mm) ', '', text)  # the rest of a drop cap whose line went to the motto


def assemble(pages, units, layer):
    """-> surahs: [{n, intro: [text], blocks: [{reads, meal: [text], notes: [text], page, range}]}]"""
    surahs = []
    cur = None          # where text goes: the surah's intro (a list) or a block (a dict)
    last_note = None    # (element, index) of the last footnote, for footnotes going on to the next page
    for page in pages:
        para_el, targets = [], []
        for u in units[page]:
            kind = u[0]
            if kind == 'surah':
                surahs.append({'n': len(surahs) + 1, 'intro': [], 'blocks': []})
                cur = surahs[-1]['intro']
                continue
            if not surahs or kind == 'head':
                continue
            s = surahs[-1]
            if kind in ('para', 'cont'):
                _, text, num, _, y = u
                if junk(text):
                    para_el.append(None)
                    continue
                if kind == 'para' and num == '?' and not s['blocks'] and re.match(r'e(kke|dine)\b', text):
                    text, num = 'M' + text, None  # the intro's drop cap, "M" of Mekke/Medine, read as a verse number
                elif kind == 'para' and not isinstance(num, (list, tuple)) and text[:1].islower():
                    kind = 'cont'  # a new verse starts with a capital: this is a line the layout split off (surah intros)
                if kind == 'cont':
                    if isinstance(cur, dict):
                        cur['meal'][-1] = join_line(cur['meal'][-1], text) if cur['meal'] else text
                    elif cur is not None:
                        cur[-1:] = [join_line(cur[-1], text)] if cur else [text]
                elif num is None:
                    (cur['meal'] if isinstance(cur, dict) and s['blocks'] else s['intro']).append(text)
                    cur = cur if isinstance(cur, dict) and s['blocks'] else s['intro']
                else:
                    reads = [tuple(r) for r in (num, pdf_number(layer, page, y)) if isinstance(r, (list, tuple))]
                    cur = {'reads': reads, 'meal': [text], 'notes': [], 'page': page, 'range': margin_range(page)}
                    s['blocks'].append(cur)
                para_el.append(cur)
            elif kind == 'ref':
                el = para_el[u[1]] if 0 <= u[1] < len(para_el) else cur
                targets.append(el if el is not None else cur)
            elif kind == 'foot':
                _, text, starts = u
                if not starts and last_note is not None:
                    el, i = last_note
                    notes = el['notes'] if isinstance(el, dict) else el
                    notes[i] = join_line(notes[i], text)
                    continue
                el = targets.pop(0) if targets else cur
                if el is None:
                    continue
                notes = el['notes'] if isinstance(el, dict) else el  # a note on the intro stays in the intro
                notes.append(text)
                last_note = (el, len(notes) - 1)
    return surahs


def gain(v, block, surah, checked):
    """How well a block starting at verse v fits what was read for it."""
    if checked.get(block['page']):
        return 2.0 if v in checked[block['page']] else -1.5  # read by eye: trusted over the OCR
    g = 0.0
    for a, _ in block['reads']:
        if a == v:
            g = max(g, 1.0)
        elif len(str(a)) < len(str(v)) and str(v).endswith(str(a)):
            g = max(g, 0.5)  # leading digits lost
    rs, lo, hi = block['range']
    if lo is not None and rs in (None, surah) and lo <= hi <= lo + 60:
        g += 0.8 if lo <= v <= hi else -1.0
    return g


def align(s, n, checked, log):
    """
    Assigns each block its first verse, the whole surah at once: kept blocks start at increasing verses from 1, a
    start scores by gain(), and a little where it follows the previous block's read span; a block may be dropped
    (a paragraph wrongly taken as numbered: it joins the block before it, or the intro). Each block ends where the
    next starts, the last at the surah's end. -> the blocks with from/to.
    """
    blocks = s['blocks']
    if not blocks:
        log(f"{s['n']}: no verse blocks")
        return []
    NEG, DROP = -1e9, -0.6
    spans = [next((b - a + 1 for a, b in bl['reads'] if b and 0 < b - a <= 40), 1) for bl in blocks]
    best = [NEG] * (n + 2)  # best[v]: best score with the last kept block starting at v (0: none kept yet)
    best[0] = 0.0
    last = [None] * (n + 2)
    hist = []
    for i, block in enumerate(blocks):
        sc, back = [NEG] * (n + 2), [None] * (n + 2)
        for v in range(1, n + 1):
            g = gain(v, block, s['n'], checked)
            top, arg = (best[0] + g, 0) if v == 1 else (NEG, None)
            for u in range(max(1, v - 60), v):
                if best[u] > NEG / 2:
                    j = last[u]
                    val = best[u] + g + (0.4 if j is not None and u + spans[j] == v else 0.0)
                    if val > top:
                        top, arg = val, u
            sc[v], back[v] = top, arg
        hist.append((back, list(last)))
        nb = [b + DROP if b > NEG / 2 else NEG for b in best]
        nl = list(last)
        for v in range(1, n + 1):
            if sc[v] >= nb[v]:
                nb[v], nl[v] = sc[v], i
        best, last = nb, nl
    v = max(range(1, n + 1), key=lambda v: best[v] + (0.4 if last[v] is not None and v + spans[last[v]] - 1 == n else 0))
    assign, j = {}, last[v]
    while j is not None and v:
        assign[j] = v
        back, prev_last = hist[j]
        u = back[v]
        if not u:
            break
        j, v = prev_last[u], u
    kept = []
    for i, b in enumerate(blocks):
        if i in assign:
            b['from'] = assign[i]
            kept.append(b)
        elif kept:
            kept[-1]['meal'] += b['meal']
            kept[-1]['notes'] += b['notes']
        else:
            s['intro'] += b['meal'] + b['notes']
    for i, b in enumerate(kept):
        b['to'] = kept[i + 1]['from'] - 1 if i + 1 < len(kept) else n
    unsure = [b for b in kept if not checked.get(b['page']) and not any(a == b['from'] for a, _ in b['reads'])]
    if unsure:
        log(f"{s['n']}: {len(unsure)} of {len(kept)} blocks placed without a matching reading "
            f"(pages {', '.join(str(b['page']) for b in unsure[:8])}{'…' if len(unsure) > 8 else ''})")
    return kept


def verse_counts():
    data = json.load(open(os.path.join(ROOT, 'public', 'allVerses.json'), encoding='utf-8'))
    counts = {}
    for v in data.values():
        counts[v['surah_number']] = max(counts.get(v['surah_number'], 0), v['verse_number'])
    return counts


def clean(text):
    text = re.sub(r'\s+', ' ', text).strip()
    text = re.sub(r'\s([.,;:!?)])', r'\1', text)
    return text


def strip_noise(text):
    """Drops what is left of a gray verse number read as letters before a meal paragraph: "vO. Ey Muhammed!"."""
    tokens = text.split(' ')
    for k in range(1, 4):
        head = tokens[:k]
        if len(tokens) <= k or not all(len(t) <= 4 and not known(t) for t in head):
            break
        if re.search(r'[.,]$', head[-1]) and tokens[k][:1].isupper():
            return ' '.join(tokens[k:])
    return text


def known(token):
    words = LETTERS.findall(token)
    w = norm(words[0]) if len(words) == 1 else ''
    return w in SHORT or w in ('âd', 'üç') or (len(w) >= 3 and w in vocab())  # the vocab has short OCR fragments too


def main():
    publish = '--publish' in sys.argv
    jobs = int(sys.argv[sys.argv.index('--jobs') + 1]) if '--jobs' in sys.argv else os.cpu_count()
    download()
    layer = pdf_layer()
    right = layouts(layer)
    pages = list(range(FIRST_PAGE, len(layer) + 1))
    vocab()  # built once, before the workers fork
    with Pool(jobs) as pool:
        for step, fn in (('OCR', ocr_page), ('margins', margin_page), ('page analysis', page_units)):
            todo = [(p, right[p]) for p in pages]
            for k, _ in enumerate(pool.imap_unordered(fn, todo, chunksize=4), 1):
                print(f'\r{step}: {k}/{len(todo)}', end='', flush=True)
            print()
    units = {p: page_units((p, right[p])) for p in pages}
    checked = {int(p): {int(re.match(r'\s*(\d+)', x).group(1)) for x in v['numbers'] if re.match(r'\s*\d', str(x))}
               for p, v in json.load(open(PAGE_NUMBERS, encoding='utf-8')).items()}
    counts = verse_counts()
    surahs = assemble(pages, units, layer)
    if len(surahs) != 114:
        sys.exit(f'{len(surahs)} surahs found, expected 114')
    meal, tafsir = {}, {}
    for s in surahs:
        blocks = align(s, counts[s['n']], checked, print)
        out = []
        for i, b in enumerate(blocks):
            meal[f"{s['n']}:{b['from']}"] = '\n\n'.join(strip_noise(clean(p)) for p in b['meal'] if p.strip())
            for v in range(b['from'] + 1, b['to'] + 1):
                meal[f"{s['n']}:{v}"] = f"Bu âyetin meali {b['from']}. âyetle birlikte verilmiştir."
            intro = [drop_cap(t) for t in intro_head(s['intro'][0]).split('\n\n') + s['intro'][1:]] if s['intro'] else []
            notes = (intro if i == 0 else []) + b['notes']
            if notes:
                out.append({'from': b['from'], 'to': b['to'], 'text': '\n\n'.join(clean(t) for t in notes if t.strip())})
        tafsir[str(s['n'])] = out
    missing = [f'{s}:{v}' for s, n in counts.items() for v in range(1, n + 1) if f'{s}:{v}' not in meal]
    if missing:
        sys.exit(f'{len(missing)} verses without meal, e.g. {missing[:5]}')

    base = os.path.join(ROOT, 'public') if publish else cache('out')
    ordered = {f'{s}:{v}': meal[f'{s}:{v}'] for s, n in sorted(counts.items()) for v in range(1, n + 1)}
    raw = json.dumps(ordered, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    os.makedirs(os.path.join(base, 'translations'), exist_ok=True)
    with open(os.path.join(base, 'translations', PACK_FILE), 'wb') as f:
        f.write(raw)
    print(f'meal: {os.path.join(base, "translations", PACK_FILE)}  bytes: {len(raw)}  gzip bytes: '
          f'{len(gzip.compress(raw, 9))}  sha256: {hashlib.sha256(raw).hexdigest()}')
    out_dir = os.path.join(base, 'tafsir-data', EDITION)
    os.makedirs(out_dir, exist_ok=True)
    for surah, blocks in tafsir.items():
        json.dump(blocks, open(os.path.join(out_dir, f'{surah}.json'), 'w', encoding='utf-8'), ensure_ascii=False,
                  separators=(',', ':'))
    with open(os.path.join(out_dir, 'all.json'), 'w', encoding='utf-8') as f:
        json.dump({'version': f'tevhit-mesaji@{__import__("datetime").date.today().isoformat()}', 'surahs': tafsir}, f,
                  ensure_ascii=False, separators=(',', ':'))
    print(f'tafsir: {out_dir}  {sum(len(b) for b in tafsir.values())} blocks, all.json '
          f'{os.path.getsize(os.path.join(out_dir, "all.json")) / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
