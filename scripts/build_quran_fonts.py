#!/usr/bin/env python3
"""Builds src/assets/fonts/*.ttf: the app's Quran fonts with Diyanet's annotation signs.

The Quran text (public/allVerses.json) is encoded for Diyanet's own font, which draws other signs than Unicode's at
some code points: ع at U+06DF, قف at U+06E0, ص at U+06D6, ق at U+06D7, and below the letter نِ at U+06E8, مد at U+06EB
and قصر at U+06EC. Every other font shows circles, dots or صلى there. Each sign is drawn from the font's own letters,
scaled down, into a mark glyph that already has its anchors, and the code point is pointed at it.

    pip install fonttools uharfbuzz && python3 scripts/build_quran_fonts.py
"""
import shutil
from pathlib import Path

import uharfbuzz as hb
from fontTools.otlLib import builder
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables import otTables

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'node_modules/@expo-google-fonts'
TARGET = ROOT / 'src/assets/fonts'

# Folder, file name, and the name inside the changed font (the originals' names are reserved by their licenses)
FONTS = [
    ('scheherazade-new', 'ScheherazadeNew', 'Kuran360 Quran A'),
    ('amiri', 'Amiri', 'Kuran360 Quran B'),
    ('noto-naskh-arabic', 'NotoNaskhArabic', 'Kuran360 Quran C'),
    ('lateef', 'Lateef', 'Kuran360 Quran D'),
    ('harmattan', 'Harmattan', 'Kuran360 Quran E'),
    ('mirza', 'Mirza', 'Kuran360 Quran F'),
]
# Code point: (letters to draw, the standard sign's code point when the font has one, glyph to draw into otherwise).
# The glyphs drawn into belong to code points the app never shows (utils/stopSigns.ts replaces U+06D8 and U+06DC).
ABOVE = {0x06DF: ('ع', 0x08D6, 0x06D8), 0x06E0: ('قف', 0x08DE, 0x06DC), 0x06D6: ('ص', 0x08D5, 0x06D6), 0x06D7: ('ق', 0x08D7, 0x06D7)}
BELOW = {0x06E8: ('نِ', 0x08D9, 0x08F2), 0x06EB: ('مد', None, 0x08E9), 0x06EC: ('قصر', None, 0x08F6)}
JEEM_ABOVE, KASRA = 0x06DA, 0x0650
# These two put every sign above at the same spot, so two signs on one letter would be drawn over each other
UNSTACKED = {'Amiri', 'NotoNaskhArabic'}
SIGNS_ABOVE = [0x0615, 0x0617, 0x06D6, 0x06D7, 0x06D9, 0x06DA, 0x06DB, 0x06DF, 0x06E0, 0x06E2]


def mark_anchor(font, glyph):
    for lookup in font['GPOS'].table.LookupList.Lookup:
        for table in lookup.SubTable:
            table = getattr(table, 'ExtSubTable', table)
            if table.LookupType == 4 and glyph in table.MarkCoverage.glyphs:
                anchor = table.MarkArray.MarkRecord[table.MarkCoverage.glyphs.index(glyph)].MarkAnchor
                return anchor.XCoordinate, anchor.YCoordinate
    raise ValueError(f'{glyph} has no mark anchor')


def bounds(glyphs, draw):
    pen = BoundsPen(glyphs)
    draw(pen)
    return pen.bounds


def stack_signs(font):
    """Adds a mark-to-mark lookup that sets a sign on top of the sign before it."""
    cmap, glyphs, gpos = font.getBestCmap(), font.getGlyphSet(), font['GPOS'].table
    gap = font['head'].unitsPerEm * 0.04
    lower, upper = {}, {}
    for glyph in {cmap[code] for code in SIGNS_ABOVE}:
        left, bottom, right, top = bounds(glyphs, glyphs[glyph].draw)
        middle = round((left + right) / 2)
        lower[glyph] = {0: builder.buildAnchor(middle, round(top + gap))}
        upper[glyph] = (0, builder.buildAnchor(middle, round(bottom)))
    table = otTables.MarkMarkPos()
    table.Format, table.ClassCount = 1, 1
    order = font.getReverseGlyphMap()
    table.Mark1Coverage = builder.buildCoverage(upper, order)
    table.Mark2Coverage = builder.buildCoverage(lower, order)
    table.Mark1Array = builder.buildMarkArray(upper, order)
    table.Mark2Array = otTables.Mark2Array()
    table.Mark2Array.Mark2Record = []
    for glyph in table.Mark2Coverage.glyphs:
        record = otTables.Mark2Record()
        record.Mark2Anchor = [lower[glyph][0]]
        table.Mark2Array.Mark2Record.append(record)
    table.Mark2Array.Mark2Count = len(table.Mark2Array.Mark2Record)
    gpos.LookupList.Lookup.append(builder.buildLookup([table]))
    gpos.LookupList.LookupCount += 1
    for record in gpos.FeatureList.FeatureRecord:
        if record.FeatureTag == 'mkmk':
            record.Feature.LookupListIndex.append(gpos.LookupList.LookupCount - 1)
            record.Feature.LookupCount += 1


def build(source, target, name):
    font = TTFont(source)
    cmap, glyphs, order = font.getBestCmap(), font.getGlyphSet(), font.getGlyphOrder()
    shaper = hb.Font(hb.Face(hb.Blob.from_file_path(str(source))))

    def letters(text):
        buffer = hb.Buffer()
        buffer.add_str(text)
        buffer.guess_segment_properties()
        hb.shape(shaper, buffer)
        recording, x = DecomposingRecordingPen(glyphs), 0
        for info, pos in zip(buffer.glyph_infos, buffer.glyph_positions):
            glyphs[order[info.codepoint]].draw(TransformPen(recording, (1, 0, 0, 1, x + pos.x_offset, pos.y_offset)))
            x += pos.x_advance
        return recording

    jeem = cmap[JEEM_ABOVE]
    jeem_box, letter_box = bounds(glyphs, glyphs[jeem].draw), bounds(glyphs, letters('ج').replay)
    scale = (jeem_box[3] - jeem_box[1]) / (letter_box[3] - letter_box[1])
    gap_above = jeem_box[1] - mark_anchor(font, jeem)[1]
    gap_below = bounds(glyphs, glyphs[cmap[KASRA]].draw)[3] - mark_anchor(font, cmap[KASRA])[1]

    drawn, codes = {}, {}
    for signs, below in ((ABOVE, False), (BELOW, True)):
        for code, (text, standard, host) in signs.items():
            if standard in cmap:
                codes[code] = cmap[standard]
                continue
            glyph, shape = cmap[host], letters(text)
            left, bottom, right, top = bounds(glyphs, shape.replay)
            anchor_x, anchor_y = mark_anchor(font, glyph)
            dx = anchor_x - scale * (left + right) / 2
            dy = anchor_y + gap_below - scale * top if below else anchor_y + gap_above - scale * bottom
            pen = TTGlyphPen(None)
            shape.replay(TransformPen(pen, (scale, 0, 0, scale, dx, dy)))
            drawn[glyph], codes[code] = pen.glyph(), glyph
    for glyph, outline in drawn.items():
        font['glyf'][glyph] = outline
        outline.recalcBounds(font['glyf'])
        font['hmtx'][glyph] = (font['hmtx'][glyph][0], outline.xMin)
    for table in font['cmap'].tables:
        if table.isUnicode():
            table.cmap.update(codes)
    if source.stem.split('_')[0] in UNSTACKED:
        stack_signs(font)
    style = 'Bold' if 'Bold' in source.stem else 'Regular'
    names = font['name']
    for name_id, value in {1: name, 3: f'{name} {style}', 4: f'{name} {style}', 6: f'{name}-{style}'.replace(' ', ''), 16: name, 17: style}.items():
        for record in [r for r in names.names if r.nameID == name_id]:
            record.string = value
    font.save(target)
    print(target.name, 'drawn', len(drawn), 'pointed', len(codes) - len(drawn))


if __name__ == '__main__':
    TARGET.mkdir(parents=True, exist_ok=True)
    for folder, file, name in FONTS:
        for weight in ('400Regular', '700Bold'):
            build(SOURCE / folder / weight / f'{file}_{weight}.ttf', TARGET / f'{file}_{weight}.ttf', name)
        shutil.copyfile(SOURCE / folder / 'LICENSE_FONT', TARGET / f'{file}-OFL.txt')
