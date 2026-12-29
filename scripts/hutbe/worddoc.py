"""Reads the text of a Word file (.doc or .docx) with its bold runs and footnotes; standard library only.

The binary .doc follows Microsoft's [MS-CFB] (the container) and [MS-DOC] (the text). Only what a sermon needs is read: the text by
pieces, the character formatting (bold, hidden, deleted by change tracking) and the footnotes.
"""

import io
import struct
import zipfile
from xml.etree import ElementTree
from typing import Callable, Dict, Iterator, List, NamedTuple, Optional, Tuple, TypeVar

T = TypeVar('T')

FREE_SECTOR_FROM = 0xFFFFFFFA

# Positions in the FIB's table of (offset, length) pairs
STYLES, FOOTNOTE_REFS, FOOTNOTE_TEXTS, CHARACTER_PAGES, PARAGRAPH_PAGES, CLX, ENDNOTE_REFS, ENDNOTE_TEXTS = 1, 2, 3, 12, 13, 33, 46, 47

SPRM_DELETED, SPRM_BOLD, SPRM_HIDDEN, SPRM_CHARACTER_STYLE = 0x0800, 0x0835, 0x083C, 0x4A30
NO_STYLE = 0xFFF
# Bytes an operand takes, by the top three bits of its code; 6 is given by its own first byte
OPERAND_SIZES = {0: 1, 1: 1, 2: 2, 3: 4, 4: 2, 5: 2, 7: 3}


class WordError(Exception):
    """Not a Word file this reader understands"""


class Char(NamedTuple):
    text: str
    bold: bool
    # Number of the footnote (from 1) when this is its mark, else 0
    note: int


Paragraph = List[Char]


class Document(NamedTuple):
    paragraphs: List[Paragraph]
    notes: List[str]


class CompoundFile:
    """The little file system a .doc is"""

    def __init__(self, data: bytes):
        if data[:8] != b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1':
            raise WordError('not a compound file')
        self.data = data
        self.sector = 1 << struct.unpack_from('<H', data, 30)[0]
        self.small_sector = 1 << struct.unpack_from('<H', data, 32)[0]
        first_dir, _, self.small_limit, first_small_fat, _, first_difat, difat_count = struct.unpack_from('<7I', data, 48)
        fat_sectors = list(struct.unpack_from('<109I', data, 76))
        while difat_count and first_difat < FREE_SECTOR_FROM:
            block = struct.unpack(f'<{self.sector // 4}I', self._sector(first_difat))
            fat_sectors += block[:-1]
            first_difat = block[-1]
            difat_count -= 1
        self.fat: List[int] = []
        for number in fat_sectors:
            if number < FREE_SECTOR_FROM:
                self.fat += struct.unpack(f'<{self.sector // 4}I', self._sector(number))
        self.entries: Dict[str, Tuple[int, int]] = {}
        directory = self._chain(first_dir)
        root = None
        for at in range(0, len(directory), 128):
            entry = directory[at:at + 128]
            name_size = struct.unpack_from('<H', entry, 64)[0]
            if not name_size:
                continue
            start, size = struct.unpack_from('<II', entry, 116)
            if entry[66] == 5:
                root = (start, size)
            elif entry[66] == 2:
                # Streams of embedded objects may repeat a name; the document's own come first
                self.entries.setdefault(entry[:name_size - 2].decode('utf-16-le'), (start, size))
        small_fat = self._chain(first_small_fat)
        self.small_fat = struct.unpack(f'<{len(small_fat) // 4}I', small_fat)
        self.small = self._chain(root[0]) if root else b''

    def _sector(self, number: int) -> bytes:
        block = self.data[(number + 1) * self.sector:(number + 2) * self.sector]
        # The last sector of a file may be cut short
        return block.ljust(self.sector, b'\0')

    def _chain(self, number: int) -> bytes:
        out, seen = [], set()
        while number < FREE_SECTOR_FROM:
            if number in seen or number >= len(self.fat):
                raise WordError('broken sector chain')
            seen.add(number)
            out.append(self._sector(number))
            number = self.fat[number]
        return b''.join(out)

    def read(self, name: str) -> bytes:
        if name not in self.entries:
            raise WordError(f'no {name} stream')
        start, size = self.entries[name]
        if size >= self.small_limit:
            return self._chain(start)[:size]
        out, seen = [], set()
        while start < FREE_SECTOR_FROM:
            if start in seen or start >= len(self.small_fat):
                raise WordError('broken small sector chain')
            seen.add(start)
            out.append(self.small[start * self.small_sector:(start + 1) * self.small_sector])
            start = self.small_fat[start]
        return b''.join(out)[:size]


class Formatting(NamedTuple):
    """A run's direct formatting; bold is the raw operand, None when the run says nothing about it"""
    bold: Optional[int] = None
    shown: bool = True
    style: int = NO_STYLE


def _formatting(grpprl: bytes) -> Formatting:
    bold, shown, style, at = None, True, NO_STYLE, 0
    while at + 2 < len(grpprl):
        code = struct.unpack_from('<H', grpprl, at)[0]
        at += 2
        kind = code >> 13
        value = grpprl[at]
        size = value + 1 if kind == 6 else OPERAND_SIZES[kind]
        if code == SPRM_BOLD:
            bold = value
        elif code == SPRM_CHARACTER_STYLE:
            style = struct.unpack_from('<H', grpprl, at)[0]
        elif code in (SPRM_HIDDEN, SPRM_DELETED) and value in (1, 0x81):
            shown = False
        at += size
    return Formatting(bold, shown, style)


def _toggled(operand: Optional[int], inherited: bool) -> bool:
    if operand is None or operand == 0x80:
        return inherited
    return not inherited if operand == 0x81 else operand == 1


def _plc_positions(table: bytes, offset: int, length: int, item_size: int) -> List[int]:
    count = (length - 4) // (4 + item_size) if length else -1
    return list(struct.unpack_from(f'<{count + 1}I', table, offset)) if count >= 0 else []


def read_word(data: bytes) -> Document:
    """The document's text; raises WordError for anything it can't read. The name's extension is not trusted."""
    try:
        return _read_docx(data) if data[:4] == b'PK\x03\x04' else _read_doc(data)
    except (struct.error, IndexError, KeyError, ValueError, StopIteration, zipfile.BadZipFile, ElementTree.ParseError) as error:
        raise WordError(f'unreadable: {error!r}') from error


def _read_doc(data: bytes) -> Document:
    container = CompoundFile(data)
    main = container.read('WordDocument')
    magic, flags = struct.unpack_from('<H', main, 0)[0], struct.unpack_from('<H', main, 10)[0]
    if magic != 0xA5EC or flags & 0x0100:
        raise WordError('not Word 97-2003, or encrypted')
    table = container.read('1Table' if flags & 0x0200 else '0Table')

    def pair(index: int) -> Tuple[int, int]:
        return struct.unpack_from('<II', main, 154 + 8 * index)

    # Character counts of the parts that follow each other in one run of positions
    body, footnotes, headers, _, comments, _ = struct.unpack_from('<6I', main, 76)

    # The text is in pieces, each 8-bit (cp1252) or UTF-16; every character also keeps its place in the file
    clx_at, clx_size = pair(CLX)
    clx = table[clx_at:clx_at + clx_size]
    at = 0
    while clx[at] == 1:
        at += 3 + struct.unpack_from('<H', clx, at + 1)[0]
    if clx[at] != 2:
        raise WordError('no piece table')
    pieces = clx[at + 5:at + 5 + struct.unpack_from('<I', clx, at + 1)[0]]
    count = (len(pieces) - 4) // 12
    bounds = struct.unpack_from(f'<{count + 1}I', pieces, 0)
    text: List[str] = []
    places: List[int] = []
    for i in range(count):
        length = bounds[i + 1] - bounds[i]
        fc = struct.unpack_from('<I', pieces, 4 * (count + 1) + 8 * i + 2)[0]
        width = 1 if fc & 0x40000000 else 2
        start = (fc & 0x3FFFFFFF) // 2 if width == 1 else fc
        raw = main[start:start + length * width]
        chars = raw.decode('cp1252', 'replace') if width == 1 else [chr(c) for c in struct.unpack(f'<{length}H', raw)]
        if len(chars) != length:
            raise WordError('text is cut short')
        text += chars
        places += range(start, start + length * width, width)

    style_bold = _style_bold(table, *pair(STYLES))
    run_at = _finder(_character_runs(main, table, *pair(CHARACTER_PAGES)))
    style_at = _finder(_paragraph_styles(main, table, *pair(PARAGRAPH_PAGES)))
    formats: List[Tuple[bool, bool]] = []
    for place in places:
        run = run_at(place)
        inherited = style_bold(style_at(place)) or style_bold(run.style)
        formats.append((_toggled(run.bold, inherited), run.shown))

    notes: List[str] = []
    marks: Dict[int, int] = {}
    found = []
    for refs, texts, base in (
        (FOOTNOTE_REFS, FOOTNOTE_TEXTS, body),
        (ENDNOTE_REFS, ENDNOTE_TEXTS, body + footnotes + headers + comments),
    ):
        positions = _plc_positions(table, *pair(refs), 2)[:-1]
        starts = _plc_positions(table, *pair(texts), 0)
        found += [(cp, base + starts[i], base + starts[i + 1]) for i, cp in enumerate(positions)]
    for cp, start, end in sorted(found):
        if not formats[cp][1]:
            continue
        notes.append(''.join(c for c, (_, shown) in zip(text[start:end], formats[start:end]) if shown))
        marks[cp] = len(notes)

    paragraphs: List[Paragraph] = [[]]
    # A field is code, separator, result; only the result is text
    field_codes = 0
    for cp in range(body):
        char, (bold, shown) = text[cp], formats[cp]
        if char == '\x13':
            field_codes += 1
        elif char in '\x14\x15':
            if char == '\x14' or field_codes:
                field_codes = max(0, field_codes - 1)
        elif field_codes or not shown:
            continue
        elif char in '\r\x07\x0c':
            paragraphs.append([])
        else:
            paragraphs[-1].append(Char(char, bold, marks.get(cp, 0)))
    return Document([p for p in paragraphs if p], notes)


def _finder(ranges: List[Tuple[int, int, T]]) -> Callable[[int], T]:
    """Looks up the range a place in the file falls in, starting from the last one found"""
    last = 0

    def find(place: int) -> T:
        nonlocal last
        if not ranges[last][0] <= place < ranges[last][1]:
            last = next((i for i, (start, end, _) in enumerate(ranges) if start <= place < end), -1)
            if last < 0:
                raise WordError('text without formatting')
        return ranges[last][2]

    return find


def _formatting_pages(main: bytes, table: bytes, offset: int, length: int) -> Iterator[Tuple[bytes, int, Tuple[int, ...]]]:
    """Each page of formatting: its bytes, how many ranges it has and where they begin and end"""
    count = (length - 4) // 8
    for number in struct.unpack_from(f'<{count}I', table, offset + 4 * (count + 1)):
        page = main[(number & 0x3FFFFF) * 512:][:512]
        yield page, page[511], struct.unpack_from(f'<{page[511] + 1}I', page, 0)


def _character_runs(main: bytes, table: bytes, offset: int, length: int) -> List[Tuple[int, int, Formatting]]:
    runs = []
    for page, size, bounds in _formatting_pages(main, table, offset, length):
        for i in range(size):
            at = page[4 * (size + 1) + i] * 2
            runs.append((bounds[i], bounds[i + 1], _formatting(page[at + 1:at + 1 + page[at]]) if at else Formatting()))
    return runs


def _paragraph_styles(main: bytes, table: bytes, offset: int, length: int) -> List[Tuple[int, int, int]]:
    ranges = []
    for page, size, bounds in _formatting_pages(main, table, offset, length):
        for i in range(size):
            at = page[4 * (size + 1) + 13 * i] * 2
            # A zero count means the real one follows it
            style = struct.unpack_from('<H', page, at + (1 if page[at] else 2))[0] if at else 0
            ranges.append((bounds[i], bounds[i + 1], style))
    return ranges


def _style_bold(table: bytes, offset: int, length: int) -> Callable[[int], bool]:
    """Whether a style, with those it is based on, is bold"""
    sheet = table[offset:offset + length]
    header, count, base_size = struct.unpack_from('<3H', sheet, 0)
    styles: List[Tuple[int, Optional[int]]] = []
    at = 2 + header
    for _ in range(count):
        size = struct.unpack_from('<H', sheet, at)[0]
        style = sheet[at + 2:at + 2 + size]
        at += 2 + size
        if not size:
            styles.append((NO_STYLE, None))
            continue
        kind_and_base = struct.unpack_from('<H', style, 2)[0]
        kind, base = kind_and_base & 0xF, kind_and_base >> 4
        inner = base_size + 2 + 2 * struct.unpack_from('<H', style, base_size)[0] + 2
        bold = None
        # A paragraph style (1) has its paragraph formatting first, a character style (2) only the characters'
        for part in range({1: 2, 2: 1}.get(kind, 0)):
            inner += inner % 2
            if inner + 2 > len(style):
                break
            part_size = struct.unpack_from('<H', style, inner)[0]
            if part == kind % 2:
                bold = _formatting(style[inner + 2:inner + 2 + part_size]).bold
            inner += 2 + part_size
        styles.append((base, bold))

    def is_bold(style: int, depth: int = 0) -> bool:
        if style >= len(styles) or depth > len(styles):
            return False
        base, bold = styles[style]
        return _toggled(bold, is_bold(base, depth + 1))

    return is_bold


W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'


def _read_docx(data: bytes) -> Document:
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        names = set(archive.namelist())

        def part(name: str) -> Optional[ElementTree.Element]:
            if name not in names:
                return None
            xml = archive.read(name)
            if b'<!DOCTYPE' in xml:
                raise WordError('document type declaration in the file')
            return ElementTree.fromstring(xml)

        document, styles = part('word/document.xml'), part('word/styles.xml')
        note_parts = {kind: part(f'word/{kind}s.xml') for kind in ('footnote', 'endnote')}
    if document is None:
        raise WordError('no text in the file')

    def flag(properties: Optional[ElementTree.Element], name: str) -> Optional[bool]:
        found = properties.find(W + name) if properties is not None else None
        return None if found is None else found.get(W + 'val', 'true') not in ('0', 'false', 'off')

    style_list = {style.get(W + 'styleId'): style for style in styles.iter(W + 'style')} if styles is not None else {}
    default_style = next((key for key, style in style_list.items()
                          if style.get(W + 'type') == 'paragraph' and style.get(W + 'default') in ('1', 'true')), None)

    def style_bold(key: Optional[str]) -> bool:
        seen = set()
        while key in style_list and key not in seen:
            seen.add(key)
            bold = flag(style_list[key].find(W + 'rPr'), 'b')
            if bold is not None:
                return bold
            based_on = style_list[key].find(W + 'basedOn')
            key = based_on.get(W + 'val') if based_on is not None else None
        return False

    def style_of(properties: Optional[ElementTree.Element], tag: str) -> Optional[str]:
        found = properties.find(W + tag) if properties is not None else None
        return found.get(W + 'val') if found is not None else None

    def runs(node: ElementTree.Element) -> Iterator[ElementTree.Element]:
        """The runs of a paragraph, without what change tracking deleted or a text box holds"""
        for child in node:
            if child.tag == W + 'r':
                yield child
            elif child.tag not in (W + 'del', W + 'moveFrom', W + 'pPr'):
                yield from runs(child)

    def run_text(run: ElementTree.Element) -> str:
        return ''.join((node.text or '') if node.tag == W + 't' else {W + 'tab': '\t', W + 'br': '\x0b', W + 'noBreakHyphen': '-'}.get(node.tag, '')
                       for node in run)

    notes: List[str] = []
    paragraphs: List[Paragraph] = []
    for paragraph in document.iter(W + 'p'):
        own_style = style_of(paragraph.find(W + 'pPr'), 'pStyle') or default_style
        chars: Paragraph = []
        for run in runs(paragraph):
            properties = run.find(W + 'rPr')
            if flag(properties, 'vanish'):
                continue
            bold = flag(properties, 'b')
            if bold is None:
                bold = style_bold(own_style) != style_bold(style_of(properties, 'rStyle'))
            chars += [Char(c, bold, 0) for c in run_text(run)]
            for kind, notes_part in note_parts.items():
                mark = run.find(f'{W}{kind}Reference')
                if mark is None:
                    continue
                note = next(n for n in (notes_part if notes_part is not None else []) if n.get(W + 'id') == mark.get(W + 'id'))
                notes.append('\r'.join(''.join(run_text(r) for r in runs(p)) for p in note.iter(W + 'p')))
                chars.append(Char('\x02', bold, len(notes)))
        if chars:
            paragraphs.append(chars)
    return Document(paragraphs, notes)
