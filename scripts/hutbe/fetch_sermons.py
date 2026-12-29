#!/usr/bin/env python3
"""
Turns Diyanet's Friday sermons into the files the app reads: index.json, one <date>.json per sermon whose text could be
read, and hutbe.pdf (the newest sermon, which installed app versions still open).

    scripts/hutbe/fetch_sermons.py OUTPUT_FOLDER
    scripts/hutbe/fetch_sermons.py --self-check

Run it as often as you like: sermons already there are left alone, except the newest few, which Diyanet may still
correct. Sermons that drop off Diyanet's list stay. The text comes from the Word file. One that does not pass the checks
is listed without text, and the app opens its PDF.

Exits with 1 when the list or a file could not be read, or when the sermon due by now is not there with its text.

Needs Python 3.10 and requests, and worddoc.py next to it.
"""
import argparse
import datetime as dt
import html
import json
import os
import re
import sys
import tempfile
import time
import unicodedata
from pathlib import Path
from urllib.parse import quote, unquote, urljoin, urlsplit

import requests

from worddoc import Document, WordError, read_word

SITE = 'https://dinhizmetleri.diyanet.gov.tr'
LIST_URL = SITE + quote('/kategoriler/yayinlarimiz/hutbeler/türkçe')
# The site turns away clients without a browser's name
USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
ATTEMPTS = 4
TIMEOUT = 60
MAX_FILE_SIZE = 30 * 1024 * 1024
PAUSE = 0.5
TURKEY = dt.timezone(dt.timedelta(hours=3))

# Raise it when the output changes: sermons still on Diyanet's list are then read again
FORMAT = 1
# The newest sermons are read again on every run
RECHECKED = 2

MIN_LENGTH, MAX_LENGTH = 1500, 12000
MIN_HEADINGS = 2
MAX_HEADING_LENGTH = 100
SIGNATURE = 'Din Hizmetleri Genel Müdürlüğü'

# (name, verses) in order; a footnote's surah name has to agree with its number
SURAHS = [
    ('Fatiha', 7), ('Bakara', 286), ('Al-i İmran', 200), ('Nisa', 176), ('Maide', 120), ('Enam', 165),
    ('Araf', 206), ('Enfal', 75), ('Tevbe', 129), ('Yunus', 109), ('Hud', 123), ('Yusuf', 111), ('Rad', 43),
    ('İbrahim', 52), ('Hicr', 99), ('Nahl', 128), ('İsra', 111), ('Kehf', 110), ('Meryem', 98), ('Taha', 135),
    ('Enbiya', 112), ('Hac', 78), ('Muminun', 118), ('Nur', 64), ('Furkan', 77), ('Şuara', 227), ('Neml', 93),
    ('Kasas', 88), ('Ankebut', 69), ('Rum', 60), ('Lokman', 34), ('Secde', 30), ('Ahzab', 73), ('Sebe', 54),
    ('Fatır', 45), ('Yasin', 83), ('Saffat', 182), ('Sad', 88), ('Zümer', 75), ('Mümin', 85), ('Fussilet', 54),
    ('Şura', 53), ('Zuhruf', 89), ('Duhan', 59), ('Casiye', 37), ('Ahkaf', 35), ('Muhammed', 38), ('Fetih', 29),
    ('Hucurat', 18), ('Kaf', 45), ('Zariyat', 60), ('Tur', 49), ('Necm', 62), ('Kamer', 55), ('Rahman', 78),
    ('Vakia', 96), ('Hadid', 29), ('Mücadele', 22), ('Haşr', 24), ('Mümtehine', 13), ('Saff', 14), ('Cuma', 11),
    ('Münafikun', 11), ('Teğabün', 18), ('Talak', 12), ('Tahrim', 12), ('Mülk', 30), ('Kalem', 52), ('Hakka', 52),
    ('Mearic', 44), ('Nuh', 28), ('Cin', 28), ('Müzzemmil', 20), ('Müddessir', 56), ('Kıyamet', 40), ('İnsan', 31),
    ('Mürselat', 50), ('Nebe', 40), ('Naziat', 46), ('Abese', 42), ('Tekvir', 29), ('İnfitar', 19),
    ('Mutaffifin', 36), ('İnşikak', 25), ('Buruc', 22), ('Tarık', 17), ('Ala', 19), ('Gaşiye', 26), ('Fecr', 30),
    ('Beled', 20), ('Şems', 15), ('Leyl', 21), ('Duha', 11), ('İnşirah', 8), ('Tin', 8), ('Alak', 19), ('Kadir', 5),
    ('Beyyine', 8), ('Zilzal', 8), ('Adiyat', 11), ('Karia', 11), ('Tekasür', 8), ('Asr', 3), ('Hümeze', 9),
    ('Fil', 5), ('Kureyş', 4), ('Maun', 7), ('Kevser', 3), ('Kafirun', 6), ('Nasr', 3), ('Tebbet', 5), ('İhlas', 4),
    ('Felak', 5), ('Nas', 6),
]


class CheckError(Exception):
    """The sermon was read, but not well enough to show"""


def fold(text: str) -> str:
    """Lower case letters and digits only, without accents: for comparing names and titles"""
    text = unicodedata.normalize('NFD', text.replace('I', 'ı').replace('İ', 'i').lower())
    return re.sub(r'[^a-z0-9]', '', text.replace('ı', 'i'))


# --- The list -------------------------------------------------------------------------------------------------------

def file_url(value: str) -> str:
    """A list address (percent-encoded or not) as a full one; empty unless it is a file on Diyanet's site"""
    if not value:
        return ''
    url = urljoin(SITE, quote(unquote(html.unescape(value)), safe="/:()!',"))
    parts = urlsplit(url)
    return url if parts.scheme == 'https' and (parts.hostname or '').endswith('.diyanet.gov.tr') else ''


def parse_list(page: str) -> list[dict]:
    """The sermons on the list page, oldest first; `source` is Diyanet's own number"""
    sermons = []
    for match in re.finditer(r'var WPQ\d+ListData = ', page):
        data, _ = json.JSONDecoder().raw_decode(page, match.end())
        for row in data.get('Row', []):
            try:
                sermons.append({
                    'source': int(row['ID']),
                    'date': dt.datetime.strptime(row['Tarih'].strip(), '%d.%m.%Y').date().isoformat(),
                    'title': clean(html.unescape(row['Title'])),
                    'pdf': file_url(row['PDF']),
                    'audio': file_url(row.get('Ses', '')),
                    'word': file_url(row.get('Word', '')),
                })
            except (KeyError, ValueError) as error:
                print(f"list: row {row.get('ID')} skipped: {error!r}", file=sys.stderr)
    return sorted((s for s in sermons if s['pdf']), key=lambda sermon: (sermon['date'], sermon['source']))


def give_ids(sermons: list[dict], known: dict[str, dict]) -> None:
    """A sermon's id, which is its address in the app, is its date; a feast's sermon sharing the day gets its number too"""
    ids = {entry['source']: entry['id'] for entry in known.values()}
    taken = set(known)
    for sermon in sermons:
        source, date = sermon['source'], sermon['date']
        sermon['id'] = ids.get(source) or (date if date not in taken else f'{date}-{source}')
        taken.add(sermon['id'])


# --- The text -------------------------------------------------------------------------------------------------------

def clean(text: str) -> str:
    # \x01 is an inline picture and \x08 the anchor of a floating one; \x1f is an optional hyphen, \x1e one that keeps its line
    text = re.sub('[\x01\x08\x1f\xad\u200b-\u200f\ufeff]', '', text).replace('\x1e', '-')
    return re.sub(r'\s+', ' ', text).strip()


def parse_verses(note: str) -> list[dict]:
    """The verses a footnote refers to: "Bakara, 2/11, 12." is surah 2, 11 to 12. A hadith's volume/page is not one."""
    verses = []
    for part in note.split(';'):
        match = re.fullmatch(r'\s*([^\d,]+?)\s*,?\s*(\d+)\s*/\s*(\d+(?:\s*[-–,]\s*\d+)*)\s*\.?\s*', part)
        if not match:
            continue
        surah = int(match[2])
        if not 1 <= surah <= 114 or fold(match[1]) != fold(SURAHS[surah - 1][0]):
            continue
        ranges: list[dict] = []
        for piece in match[3].split(','):
            ends = [int(n) for n in re.split(r'[-–]', piece)]
            first, last = ends[0], ends[-1]
            if not 1 <= first <= last <= SURAHS[surah - 1][1]:
                ranges = []
                break
            if ranges and ranges[-1]['to'] + 1 == first:
                ranges[-1]['to'] = last
            else:
                ranges.append({'surah': surah, 'from': first, 'to': last})
        verses += ranges
    return verses


def paragraph_runs(chars: list) -> list[dict]:
    """[{t, b?}, {n}]: text, bold when b, and footnote marks. Spaces at a bold run's ends move out of it."""
    runs: list[dict] = []
    # Pictures and other marks are dropped first, so that spaces on both sides of one meet
    chars = [c for c in chars if c.note or c.text.isspace() or clean(c.text)]
    for i, char in enumerate(chars):
        if char.note:
            runs.append({'n': char.note})
            continue
        text = ' ' if char.text.isspace() else clean(char.text)
        last = runs[-1] if runs else None
        bold = char.bold
        if text == ' ':
            following = next((c for c in chars[i + 1:] if c.note or not c.text.isspace()), None)
            bold = bool(last and last.get('b') and following and following.bold and not following.note)
        if last and 't' in last and text == ' ' and last['t'].endswith(' '):
            continue
        if last and 't' in last and bool(last.get('b')) == bold:
            last['t'] += text
        else:
            runs.append({'t': text, 'b': True} if bold else {'t': text})
    while runs and 't' in runs[0] and not runs[0]['t'].strip():
        runs.pop(0)
    while runs and 't' in runs[-1] and not runs[-1]['t'].strip():
        runs.pop()
    if runs and 't' in runs[0]:
        runs[0]['t'] = runs[0]['t'].lstrip()
    if runs and 't' in runs[-1]:
        runs[-1]['t'] = runs[-1]['t'].rstrip()
    return runs


def plain(runs: list[dict]) -> str:
    return ''.join(run.get('t', '') for run in runs)


def is_heading(runs: list[dict]) -> bool:
    """An address of its own line: bold throughout, "Aziz Müminler!" """
    text = plain(runs)
    return (0 < len(text) <= MAX_HEADING_LENGTH and text[-1] in '!?' and text[0] not in '“"‘\''
            and all(run.get('b') for run in runs))


def parse_sermon(document: Document) -> dict:
    """{date, title, sections: [{heading, paragraphs}], notes: [{text, verses?}]} as the document has them"""
    notes = []
    for text in document.notes:
        text = clean(text.replace('\x02', '')).removesuffix(SIGNATURE).strip()
        verses = parse_verses(text)
        notes.append({'text': text, 'verses': verses} if verses else {'text': text})

    date, title = '', ''
    sections: list[dict] = []
    for chars in document.paragraphs:
        runs = paragraph_runs(chars)
        text = plain(runs)
        if not runs or text == SIGNATURE:
            continue
        if not title:
            day = re.match(r'Tarih\s*:\s*(\d{1,2})\.(\d{1,2})\.(\d{4})', text)
            if day and not date:
                date = f'{day[3]}-{int(day[2]):02}-{int(day[1]):02}'
            else:
                title = text
        elif is_heading(runs):
            sections.append({'heading': text, 'paragraphs': []})
        else:
            if not sections:
                sections.append({'heading': '', 'paragraphs': []})
            sections[-1]['paragraphs'].append(runs)
    return {'date': date, 'title': title, 'sections': sections, 'notes': notes}


def check_sermon(sermon: dict, listed_date: str, listed_title: str) -> None:
    """Raises CheckError for a sermon that must not be shown as text"""
    title, sections, notes = sermon['title'], sermon['sections'], sermon['notes']
    if not title or re.search('[a-zçğıöşü]', title):
        raise CheckError(f'no title: {title[:60]!r}')
    if sermon['date'] != listed_date:
        raise CheckError(f"the file is dated {sermon['date'] or 'nowhere'}")
    if not (set(re.findall(r'\w{3,}', loose(title))) & set(re.findall(r'\w{3,}', loose(listed_title)))):
        raise CheckError(f'the file is titled {title!r}')
    headings = [section['heading'] for section in sections if section['heading']]
    if len(headings) < MIN_HEADINGS:
        raise CheckError(f'{len(headings)} addresses')
    if sections[0]['heading'] == '':
        raise CheckError('text before the first address')
    paragraphs = [runs for section in sections for runs in section['paragraphs']]
    length = sum(len(plain(runs)) for runs in paragraphs)
    if not MIN_LENGTH <= length <= MAX_LENGTH:
        raise CheckError(f'{length} characters')
    marks = [run['n'] for runs in paragraphs for run in runs if 'n' in run]
    if marks != list(range(1, len(notes) + 1)) or not all(note['text'] for note in notes):
        raise CheckError(f'marks {marks} for {len(notes)} footnotes')
    if not paragraphs or not sections[-1]['paragraphs'] or not re.search(r'[.!?…”"’)]$', plain(paragraphs[-1]).rstrip()):
        raise CheckError('the end is missing')
    everything = title + ''.join(headings) + ''.join(map(plain, paragraphs)) + ''.join(note['text'] for note in notes)
    strange = sorted({c for c in everything if not is_expected(c)})
    if strange:
        raise CheckError(f'strange characters {strange[:10]}')


def loose(text: str) -> str:
    text = unicodedata.normalize('NFD', text.replace('I', 'ı').replace('İ', 'i').lower()).replace('ı', 'i')
    return ''.join(c for c in text if not unicodedata.combining(c))


def is_expected(char: str) -> bool:
    """Latin letters, digits and a printed text's punctuation; scrambled Arabic and private-use glyphs are neither"""
    if char == ' ' or char in '.,;:!?…-–—\'"‘’“”«»()[]/%&*+=°':
        return True
    category = unicodedata.category(char)
    if category.startswith('L'):
        return unicodedata.name(char, '').startswith(('LATIN', 'MODIFIER LETTER'))
    return category == 'Nd' and char.isascii() or category == 'Mn' and '\u0300' <= char <= '\u036f'


# --- Files ----------------------------------------------------------------------------------------------------------

def write_atomically(path: Path, data: bytes) -> None:
    if path.exists() and path.read_bytes() == data:
        return
    handle, name = tempfile.mkstemp(dir=path.parent, prefix=f'.{path.name}.')
    try:
        with os.fdopen(handle, 'wb') as file:
            file.write(data)
        # mkstemp's files are private, and the web server has to read this one
        os.chmod(name, 0o644)
        os.replace(name, path)
    except BaseException:
        os.unlink(name)
        raise


def write_json(path: Path, value: object) -> None:
    write_atomically(path, json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode())


def read_json(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text('utf-8'))
    except (OSError, ValueError):
        return None


def download(session: requests.Session, url: str) -> bytes:
    for attempt in range(1, ATTEMPTS + 1):
        try:
            response = session.get(url, timeout=TIMEOUT, stream=True)
            response.raise_for_status()
            data = bytearray()
            for block in response.iter_content(1 << 16):
                data += block
                if len(data) > MAX_FILE_SIZE:
                    raise ValueError(f'too large: {url}')
            expected = response.headers.get('Content-Length')
            if expected and 'Content-Encoding' not in response.headers and len(data) != int(expected):
                raise requests.ConnectionError(f'cut short: {url}')
            return bytes(data)
        except requests.RequestException as error:
            status = error.response.status_code if error.response is not None else 0
            if attempt == ATTEMPTS or 400 <= status < 500 and status not in (408, 429):
                raise
            time.sleep(3 ** attempt)
    raise AssertionError('unreachable')


def due_date(today: dt.date) -> dt.date:
    """The Friday whose sermon should be up: Diyanet publishes it on Thursday"""
    ahead = (4 - today.weekday()) % 7
    return today + dt.timedelta(days=ahead if ahead <= 1 else ahead - 7)


def run(out: Path) -> int:
    out.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    session.headers['User-Agent'] = USER_AGENT
    try:
        listed = parse_list(download(session, LIST_URL).decode('utf-8', 'replace'))
    except (requests.RequestException, ValueError, KeyError) as error:
        print(f'list: {error}', file=sys.stderr)
        return 1
    if not listed:
        print('list: no sermons on the page', file=sys.stderr)
        return 1

    index_path = out / 'index.json'
    # A damaged index must not be taken for an empty one: that would drop the sermons Diyanet no longer lists
    index = read_json(index_path)
    if index is None and index_path.exists():
        print(f'{index_path} is damaged', file=sys.stderr)
        return 1
    known = {entry['id']: entry for entry in (index or {}).get('sermons', [])}
    give_ids(listed, known)
    listed.reverse()
    failed = False

    for position, sermon in enumerate(listed):
        word = sermon.pop('word')
        path = out / f"{sermon['id']}.json"
        stored = read_json(path)
        has_text = stored is not None
        if has_text and stored.get('format') == FORMAT and position >= RECHECKED:
            state = 'kept'
        else:
            try:
                if not word:
                    raise CheckError('no Word file')
                parsed = parse_sermon(read_word(download(session, word)))
                check_sermon(parsed, sermon['date'], sermon['title'])
                write_json(path, {
                    'format': FORMAT, 'id': sermon['id'], 'date': sermon['date'], 'title': sermon['title'],
                    'pdf': sermon['pdf'], 'audio': sermon['audio'], 'sections': parsed['sections'], 'notes': parsed['notes'],
                })
                has_text = True
                state = f"read, {len(parsed['sections'])} sections, {len(parsed['notes'])} footnotes"
            except (WordError, CheckError) as error:
                state = f"{'KEPT THE EARLIER TEXT' if has_text else 'NO TEXT'}: {error}"
            except (requests.RequestException, ValueError) as error:
                failed = True
                state = f"{'KEPT THE EARLIER TEXT' if has_text else 'NO TEXT'}, not downloaded: {error}"
            time.sleep(PAUSE)
        known[sermon['id']] = {**sermon, 'text': has_text}
        print(f"{sermon['id']} {sermon['title']}: {state}{'' if sermon['audio'] else ', no audio'}")

    sermons = sorted(known.values(), key=lambda entry: entry['id'], reverse=True)
    write_json(index_path, {'format': FORMAT, 'sermons': sermons})

    try:
        pdf = download(session, listed[0]['pdf'])
        if pdf[:5] != b'%PDF-':
            raise ValueError('not a PDF')
        write_atomically(out / 'hutbe.pdf', pdf)
    except (requests.RequestException, ValueError) as error:
        print(f'hutbe.pdf: {error}', file=sys.stderr)
        failed = True

    due = due_date(dt.datetime.now(TURKEY).date()).isoformat()
    if not any(entry['date'] == due and entry['text'] for entry in sermons):
        print(f'the sermon of {due} is not there with its text', file=sys.stderr)
        failed = True
    return 1 if failed else 0


def self_check() -> None:
    from worddoc import Char

    def verses(note: str) -> list[tuple]:
        return [(v['surah'], v['from'], v['to']) for v in parse_verses(note)]

    assert verses('Haşr, 59/18.') == [(59, 18, 18)]
    assert verses('İnşirâh, 94/7-8.') == [(94, 7, 8)]
    assert verses('Bakara, 2/11, 12.') == [(2, 11, 12)]
    assert verses('Âl-i İmrân, 3/54; Tevbe, 9/18, 71.') == [(3, 54, 54), (9, 18, 18), (9, 71, 71)]
    # Not verses: a hadith's volume and page, a surah whose number is another's, a verse the surah does not have
    assert not verses('Hâkim, Müstedrek, 3/598') and not verses('Haşr, 58/18.') and not verses('Asr, 103/4.')
    assert not verses('Tirmizî, Sıfatü’l-kıyâme, 1.') and not verses('Ebû Dâvûd, Edeb, 163-164.')

    def chars(text: str, bold: bool = False, note: int = 0) -> list[Char]:
        return [Char(c, bold, note) for c in text]

    assert paragraph_runs(chars('\x08Rabbimiz, ') + chars('“Sakının.” ', True) + chars('\x02', True, 1) + chars('  buyurur. ')) == [
        {'t': 'Rabbimiz, '}, {'t': '“Sakının.”', 'b': True}, {'t': ' '}, {'n': 1}, {'t': ' buyurur.'}]
    assert paragraph_runs(chars('Dolayısıyla', True) + chars(' ') + chars('Değerli', True))[0]['t'] == 'Dolayısıyla Değerli'

    body = 'Zaman bir su misali akıp gidiyor. ' * 30
    document = Document([
        chars('Tarih: 25.12.2026 \x01', True), chars('MUHASEBE', True),
        chars('Muhterem Müslümanlar!', True), chars(body),
        chars('Aziz Müminler! ', True), chars(body) + chars('\x02', False, 1) + chars(' '),
    ], ['\x02 Haşr, 59/18. \r\rDin Hizmetleri Genel Müdürlüğü\r'])
    sermon = parse_sermon(document)
    assert [s['heading'] for s in sermon['sections']] == ['Muhterem Müslümanlar!', 'Aziz Müminler!']
    assert sermon['notes'] == [{'text': 'Haşr, 59/18.', 'verses': [{'surah': 59, 'from': 18, 'to': 18}]}]
    check_sermon(sermon, '2026-12-25', 'Muhasebe')

    def refused(**changes: object) -> bool:
        try:
            check_sermon({**sermon, **changes}, '2026-12-25', 'Muhasebe')
        except CheckError:
            return True
        return False

    assert refused(title='') and refused(date='2026-12-18') and refused(notes=[]) and refused(title='VATAN SEVGİSİ')
    assert refused(sections=sermon['sections'][:1])
    first, last = sermon['sections']
    for ending in ('ve herkes', 've \ufffd.', 've \u064e\u062a.', 've \uf020.'):
        assert refused(sections=[first, {**last, 'paragraphs': last['paragraphs'] + [[{'t': ending}]]}]), ending

    assert file_url('/Documents/Ah%C3%AElik%20Ahlak%C4%B1.pdf') == SITE + '/Documents/Ah%C3%AElik%20Ahlak%C4%B1.pdf'
    assert file_url('https://example.com/a.pdf') == '' and file_url('javascript:alert(1)') == ''
    feast = [{'source': 7, 'date': '2027-03-19'}, {'source': 9, 'date': '2027-03-19'}]
    give_ids(feast, {})
    assert [s['id'] for s in feast] == ['2027-03-19', '2027-03-19-9']
    later = [{'source': 9, 'date': '2027-03-19'}]
    give_ids(later, {s['id']: s for s in feast})
    assert later[0]['id'] == '2027-03-19-9'
    # Thursday looks ahead, Wednesday still expects the last one
    assert due_date(dt.date(2026, 12, 31)) == due_date(dt.date(2027, 1, 1)) == dt.date(2027, 1, 1)
    assert due_date(dt.date(2026, 12, 30)) == dt.date(2026, 12, 25)
    print('ok')


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('out', nargs='?', type=Path, help='folder to write to')
    parser.add_argument('--self-check', action='store_true')
    args = parser.parse_args()
    if args.self_check:
        self_check()
        return 0
    if not args.out:
        parser.error('an output folder is needed')
    return run(args.out)


if __name__ == '__main__':
    sys.exit(main())
