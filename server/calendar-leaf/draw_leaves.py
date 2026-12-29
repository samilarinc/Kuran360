#!/usr/bin/env python3
"""Draws the calendar leaves of the coming days for the home screen widget, as laid out in design.html.

For each day, style (k: classic, y: gilded) and theme (l: light, d: dark) it writes four pictures:
front and back (4x4), wide (4x2) and small (2x2), named <day>-<style><theme>-<view>.webp, and an index.json.
Prayer times differ by place, so the phone writes them itself: index.json says where, in the leaf's own units.
It also has each picture's hash, so the phone fetches only what changed (CalendarLeaf.kt).

catalog.json lists the styles and the daily cards (DailyCard.kt), so the app needs no new version for a new one:
  a style    a letter here (COLORS, Leaf.face), its entry in the catalog and fonts/times-<id>.ttf for the prayer times
  a card     its entry in the catalog: id, name, sizes {"wide": [344, 168], ...} in its own units, and its drawing in
             CARDS, which also tells the app page it opens; pictures: <day>-card-<id>-<l or d>-<size>.webp

  draw_leaves.py <output folder> [--days 31] [--from 2026-12-29] [--times "06:49 08:21 13:11 15:30 17:50 19:17"]

Needs only Pillow (python3-pil) with raqm, which joins the Arabic letters. Reads data.json (build_data.ts) and menu.json (fetch_menu.py) next to it.
"""
import argparse
import hashlib
import json
import math
import os
import shutil
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
SCALE = 3
KEEP_PAST = 7       # days a torn-off or not yet torn leaf stays available
VERSION = 2         # raise when index.json changes in a way older apps can't read
TURKEY = timezone(timedelta(hours=3))
MONTHS = 'Ocak Şubat Mart Nisan Mayıs Haziran Temmuz Ağustos Eylül Ekim Kasım Aralık'.split()
RUMI = ['K. Sani', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'T. Evvel', 'T. Sani', 'K. Evvel']
WEEKDAYS = 'Pazartesi Salı Çarşamba Perşembe Cuma Cumartesi Pazar'.split()
TIMES = 'İmsak Güneş Öğle İkindi Akşam Yatsı'.split()

# paper, ink, muted, accent, gold, rule
COLORS = {
    'kl': ('#fdfcf6', '#1c1b19', '#5f5b52', '#b3261e', None, '#d9d2c0'),
    'kd': ('#1d1c1a', '#ece7da', '#a8a293', '#a5312a', None, '#3b3831'),
    'yl': ('#fafbf7', '#1b2420', '#5d6862', '#1e4a38', '#966b22', '#d9cfb4'),
    'yd': ('#0e1512', '#e6eae5', '#9aa69f', '#1e4a38', '#d2a857', '#3a3a26'),
}
HOLIDAY = {'l': '#b3261e', 'd': '#e0685f'}
SIZES = {'front': (344, 408), 'back': (344, 408), 'wide': (344, 168), 'small': (164, 168)}


@lru_cache(maxsize=None)
def font(name, size):
    """name: k400 k600 k700 (Archivo Narrow), y400 y600 yi (Lora), n (the classic day number), ar (Arabic)"""
    px = round(size * SCALE)
    if name == 'n':
        f = ImageFont.truetype(str(HERE / 'fonts/BodoniModa.ttf'), px)
        f.set_variation_by_axes([800, 28])
    elif name[0] == 'k':
        f = ImageFont.truetype(str(HERE / 'fonts/ArchivoNarrow.ttf'), px)
        f.set_variation_by_axes([int(name[1:])])
    else:
        file = {'y400': 'Lora_400Regular', 'y600': 'Lora_600SemiBold', 'y700': 'Lora_600SemiBold', 'yi': 'Lora_400Regular_Italic', 'ar': 'ScheherazadeNew_400Regular'}[name]
        f = ImageFont.truetype(str(HERE / f'fonts/{file}.ttf'), px)
    return f


def width(text, name, size, spacing=0):
    return font(name, size).getlength(text) / SCALE + spacing * len(text)


def wrap(words, room):
    """words: [(text, width with its leading space, width alone)] → lines of indexes, filled greedily"""
    lines, used = [[]], 0
    for i, (_, spaced, alone) in enumerate(words):
        if lines[-1] and used + spaced > room:
            lines.append([])
        used = used + spaced if lines[-1] else alone
        lines[-1].append(i)
    return lines


@lru_cache(maxsize=None)
def corners(size, radius=20):
    k = 4
    mask = Image.new('L', (size[0] * k, size[1] * k), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, mask.width - 1, mask.height - 1), radius * SCALE * k, 255)
    return mask.resize(size, Image.LANCZOS)


class Leaf:
    def __init__(self, view, style, theme):
        self.w, self.h = SIZES[view]
        self.style, self.theme = style, theme
        self.paper, self.ink, self.muted, self.accent, self.gold, self.rule = COLORS[style + theme]
        self.image = Image.new('RGB', (self.w * SCALE, self.h * SCALE), self.paper)
        self.draw = ImageDraw.Draw(self.image)

    def face(self, weight=400):
        return f'{self.style}{weight}'

    def text(self, x, top, text, name, size, line, color, align='l', spacing=0):
        """One line of text in a line box of the given height, as a browser places it. Returns its width."""
        f = font(name, size)
        up, down = f.getmetrics()
        w = width(text, name, size, spacing)
        x = x - w / 2 if align == 'c' else x - w if align == 'r' else x
        base = round(top * SCALE + (line * SCALE - up - down) / 2 + up)
        if spacing:
            for ch in text:
                self.draw.text((x * SCALE, base), ch, color, f, anchor='ls')
                x += width(ch, name, size, spacing)
        else:
            self.draw.text((x * SCALE, base), text, color, f, anchor='ls')
        return w

    def hline(self, x0, x1, y, color):
        y = round(y * SCALE)
        self.draw.rectangle((round(x0 * SCALE), y, round(x1 * SCALE) - 1, y + SCALE - 1), color)

    def binding(self, left, right, height, size, pad):
        color = '#ffffff' if self.style == 'k' else '#e3c27e'
        self.draw.rectangle((0, 0, self.w * SCALE, height * SCALE - 1), self.accent)
        self.text(pad, 0, left, self.face(600), size, height, color)
        self.text(self.w - pad, 0, right, self.face(600), size, height, color, 'r')
        r = 1.8
        for x in range(4, self.w, 8):
            self.draw.ellipse([v * SCALE for v in (x - r, height - r, x + r, height + r)], self.paper)

    def moon(self, cx, cy, r, julian):
        phase = ((julian - 2451550.1) % 29.530588853) / 29.530588853
        lit = (1 - math.cos(2 * math.pi * phase)) / 2
        waxing = phase < .5
        k = 4 * SCALE
        side = round((2 * r + 4) * k)
        mid = side / 2
        art = Image.new('RGB', (side, side), self.paper)
        d = ImageDraw.Draw(art)

        def disc(x, y, q, color):
            d.ellipse((mid + (x - q) * k, mid + (y - q) * k, mid + (x + q) * k, mid + (y + q) * k), color)
        disc(0, 0, r, '#e9d9a8')
        for x, y, q in ((-.4, -.35, .2), (-.15, .3, .24), (-.62, .2, .12)):
            disc(x * r, y * r, q * r, '#d4c391')
        # the dark part: the unlit half, less or more the ellipse the light's edge draws
        edge = r * (1 - 2 * lit)
        rows = [i * r / 200 for i in range(-200, 201)]
        side_of = -1 if waxing else 1
        curve = [math.sqrt(max(0, 1 - (y / r) ** 2)) for y in rows]
        d.polygon([(mid + side_of * r * c * k, mid + y * k) for y, c in zip(rows, curve)]
                  + [(mid - side_of * edge * c * k, mid + y * k) for y, c in reversed(list(zip(rows, curve)))], '#24352d')
        d.ellipse((mid - r * k, mid - r * k, mid + r * k, mid + r * k), outline='#b08a3c', width=k)
        size = side // 4
        self.image.paste(art.resize((size, size), Image.LANCZOS), (round(cx * SCALE - size / 2), round(cy * SCALE - size / 2)))

    def save(self, path):
        self.image.putalpha(corners(self.image.size))
        part = path.with_suffix('.part')
        self.image.save(part, 'WEBP', quality=90, method=4)
        os.replace(part, path)


def day_info(day, data, menu):
    key, n = day.isoformat(), (day - date(1970, 1, 1)).days
    hday, hmonth, hyear = data['hijri'][key].split(' ')
    old = day - timedelta(days=13)      # Rumi months follow the Julian calendar, the year starts in March
    first, last = date(day.year, 1, 1), date(day.year, 12, 31)
    winter = date(day.year if day.month > 10 else day.year - 1, 11, 8)
    friday = day.weekday() == 4

    def pick(name, friday_name):
        return data[friday_name][n // 7 % len(data[friday_name])] if friday else data[name][n % len(data[name])]
    hadith = pick('hadiths', 'fridayHadiths')
    if hmonth == 'Ramazan' and hday in ('1', '11', '21'):
        hadith = data['ramadanHadiths'][int(hday) // 10]
    girls, boys = data['names']['girls'], data['names']['boys']
    # "Hızır" counts the days from 6 May, "Kasım" those from 8 November
    summer = date(day.year, 5, 6)
    season = ('Hızır', (day - summer).days + 1) if summer <= day < date(day.year, 11, 8) else ('Kasım', (day - winter).days + 1)
    return {
        'key': key, 'n': str(day.day), 'month': MONTHS[day.month - 1], 'year': str(day.year), 'weekday': WEEKDAYS[day.weekday()],
        'hijri': (hday, hmonth, hyear), 'rumi': (str(old.day), RUMI[old.month - 1], str(old.year - (585 if old.month < 3 else 584))),
        'count': f'Yılın {(day - first).days + 1}. günü, kalan {(last - day).days}. {season[0]} {season[1]}',
        'julian': n + 2440587.5, 'special': data['special'].get(key), 'hadith': hadith, 'verse': pick('verses', 'fridayVerses'),
        'dishes': [d['title'] for d in menu.get(key, [])], 'names': (girls[n % len(girls)], boys[n % len(boys)]),
        'event': data['events'].get(f'{day.month:02d}-{day.day:02d}'), 'holiday': day.weekday() == 6,
    }


def time_slots(xs, top, label_line, value_line, size, align):
    return {'align': align, 'size': size, 'line': value_line, 'slots': [[round(x, 2), round(y + label_line, 2)] for x, y in zip(xs, top)]}


def number(leaf, x, top, info, size, align):
    if leaf.style == 'k':
        color = HOLIDAY[leaf.theme] if info['holiday'] else leaf.ink
        leaf.text(x, top, info['n'], 'n', size, size * .86, color, align)
    else:
        leaf.text(x, top, info['n'], 'y600', size, size * .86, leaf.accent if leaf.theme == 'l' else leaf.ink, align, -.03 * size)


def balanced(tokens, room, space):
    """Lines of about the same width, as with text-wrap: balance"""
    words = [(t, space + t[3], t[3]) for t in tokens]
    lines = wrap(words, room)
    low, high = max(w[2] for w in words), room
    while high - low > .5:
        mid = (low + high) / 2
        if len(wrap(words, mid)) > len(lines):
            low = mid
        else:
            high = mid
    return wrap(words, high)


def quote(leaf, info, top):
    """The hadith, in the middle of what is left of the front"""
    text, source = info['hadith']
    k, small = leaf.style == 'k', len(text) > 80
    size, ratio, side = (14, 1.3, 34) if small else (15, 1.35, 20 if k else 22)
    face, line = leaf.face() if k else 'yi', size * ratio
    left, right = (side if k else 22), side
    space = width(' ', face, size)
    tokens = [(w, face, size, width(w, face, size), leaf.ink) for w in text.split()]
    if small:
        tokens += [(w, leaf.face(), 12, width(w, leaf.face(), 12), leaf.muted) for w in source.split()]
    lines = balanced(tokens, leaf.w - left - right, space)
    height = len(lines) * line + (0 if small else 2 + 12 * ratio)
    y = top + (leaf.h - top - height) / 2
    for row in lines:
        total = sum(tokens[i][3] for i in row) + space * (len(row) - 1)
        x = (leaf.w - total) / 2 if k else left
        for i in row:
            word, name, fs, w, color = tokens[i]
            # different sizes on one line share the baseline of the hadith's own text
            f, own = font(name, fs), font(face, size)
            up, down = own.getmetrics()
            base = round(y * SCALE + (line * SCALE - up - down) / 2 + up)
            leaf.draw.text((x * SCALE, base), word, color, f, anchor='ls')
            x += w + space
        y += line
    if not small:
        leaf.text(leaf.w / 2 if k else left, y + 2, source, leaf.face(), 12, 12 * ratio, leaf.muted, 'c' if k else 'l')
        y += 2 + 12 * ratio
    return y


def front(info, style, theme, times):
    leaf = Leaf('front', style, theme)
    leaf.binding(info['month'], info['year'], 34, 16, 18)
    k = style == 'k'
    weekday_color = HOLIDAY[theme] if info['holiday'] else leaf.ink
    if k:
        row = 146 * .86
        number(leaf, leaf.w / 2, 48, info, 146, 'c')
        side = 2 * 17.55 + 29.7 + 17.55
        for x, title, (d, m, y) in ((46, 'Hicri', info['hijri']), (leaf.w - 46, 'Rumi', info['rumi'])):
            top = 48 + (row - side) / 2
            leaf.text(x, top, title, 'k400', 13, 17.55, leaf.muted, 'c')
            leaf.text(x, top + 17.55, d, 'k700', 27, 29.7, leaf.ink, 'c')
            leaf.text(x, top + 47.25, m, 'k400', 13, 17.55, leaf.ink, 'c')
            leaf.text(x, top + 64.8, y, 'k400', 13, 17.55, leaf.ink, 'c')
        y = 48 + row + 7
        leaf.text(leaf.w / 2, y, info['weekday'], 'k700', 27, 29.7, weekday_color, 'c')
        y += 31.7
        leaf.text(leaf.w / 2, y, info['count'], 'k400', 13, 17.55, leaf.muted, 'c')
        y += 17.55
    else:
        row = 122 * .86
        number(leaf, 22, 50, info, 122, 'l')
        leaf.moon(leaf.w - 22 - 44, 50 + row / 2, 42, info['julian'])
        y = 50 + row + 12
        leaf.text(22, y, info['weekday'], 'y600', 23, 25.3, weekday_color)
        y += 27.3
        leaf.text(22, y, ' '.join(info['hijri']), 'y600', 16, 21.6, leaf.gold)
        y += 21.6
    pad = 14 if k else 22
    if info['special']:
        y += 10
        if k:
            leaf.draw.rectangle([round(v * SCALE) for v in (pad, y, leaf.w - pad, y + 36.95)], '#b3261e')
            leaf.text(leaf.w / 2, y + 7, info['special'], 'k700', 17, 22.95, '#ffffff', 'c')
            y += 36.95
        else:
            leaf.hline(pad, leaf.w - pad, y, leaf.gold)
            leaf.text(pad, y + 8, info['special'], 'y600', 17, 22.95, leaf.gold)
            leaf.hline(pad, leaf.w - pad, y + 37.95, leaf.gold)
            y += 38.95
    y += 12
    size = 16 if k else 15
    line = size * 1.35
    cell = (leaf.w - 2 * pad) / 6
    xs = [pad + cell * (i + .5) for i in range(6)]
    leaf.hline(pad, leaf.w - pad, y, leaf.rule)
    for x, label in zip(xs, TIMES):
        leaf.text(x, y + 8, label, leaf.face(), 12, 17.55, leaf.muted, 'c')
    slots = time_slots(xs, [y + 8] * 6, 17.55, line, size, 'c')
    y += 8 + 17.55 + line + 7
    leaf.hline(pad, leaf.w - pad, y, leaf.rule)
    y += 1
    write_times(leaf, slots, times)
    end = y if info['special'] else quote(leaf, info, y)
    return leaf, slots, end <= leaf.h - 4


def write_times(leaf, slots, times):
    """Only for trying the design; on the phone the widget does this"""
    for (x, y), t in zip(slots['slots'], times or []):
        leaf.text(x, y, t, leaf.face(600), slots['size'], slots['line'], leaf.ink, slots['align'])


def back(info, style, theme):
    leaf = Leaf('back', style, theme)
    leaf.binding(info['month'], info['year'], 34, 16, 18)
    left, room = 22, leaf.w - 44
    title_color = {'kl': '#b3261e', 'kd': '#e0685f'}.get(style + theme, leaf.gold)

    def lines_of(text, size):
        face = leaf.face()
        space = width(' ', face, size)
        words = [(w, space + width(w, face, size), width(w, face, size)) for w in text.split()]
        return [' '.join(words[i][0] for i in row) for row in wrap(words, room)]

    def sections(size):
        """[(title, note at the right, [rows of (text, face, color) runs])]"""
        def plain(texts):
            return [[(line, leaf.face(), leaf.ink)] for t in texts for line in lines_of(t, size)]
        result = [('Günün ayeti', info['verse'][1], plain([info['verse'][0]]))]
        if info['dishes']:
            result.append(('Günün menüsü', None, plain(info['dishes'])))
        result.append(('Günün isimleri', None, [[(n + ' ', leaf.face(700), leaf.ink), (m, leaf.face(), leaf.muted)] for n, m in info['names']]))
        if info['event']:
            result.append(('Tarihte bugün', str(info['event'][0]), plain([info['event'][1]])))
        return result

    space_for = leaf.h - 34 - 24
    for size in (17, 16, 15, 14, 13, 12.5):
        parts = sections(size)
        title, line = size * .92, size * 1.32
        heights = [title * 1.35 + 2 + len(rows) * line + (2 * (len(rows) - 1) if name == 'Günün isimleri' else 0) for name, _, rows in parts]
        need = sum(heights) + (len(parts) - 1) * 5      # a rule and the gaps around it
        if need <= space_for:
            break
    share = max(0, space_for - need) / (2 * len(parts))
    y = 34 + 12 + share
    for i, (name, note, rows) in enumerate(parts):
        if i:
            y += share + 2
            leaf.hline(left, left + room, y, leaf.rule)
            y += 1 + 2 + share
        leaf.text(left, y, name, leaf.face(600), title, title * 1.35, title_color)
        if note:
            leaf.text(left + room, y, note, leaf.face(), title, title * 1.35, leaf.muted, 'r')
        y += title * 1.35 + 2
        for j, runs in enumerate(rows):
            x = left
            for text, face, color in runs:
                x += leaf.text(x, y, text, face, size, line, color)
            y += line + (2 if name == 'Günün isimleri' and j < len(rows) - 1 else 0)
    return leaf, need <= space_for


def wide(info, style, theme, times):
    leaf = Leaf('wide', style, theme)
    leaf.binding(info['month'], info['year'], 26, 13, 12)
    color = HOLIDAY[theme] if info['holiday'] else leaf.ink
    y = 26 + (142 - 60.2 - 4 - 18.7) / 2
    number(leaf, 72, y, info, 70, 'c')
    leaf.text(72, y + 64.2, info['weekday'], leaf.face(700), 17, 18.7, color, 'c')
    left, cell = 138, 64
    row = 13.2 + 17.25
    y = 26 + (142 - 20.25 - 6 - 12 - 4 - 2 * row) / 2
    leaf.text(left, y, ' '.join(info['hijri']), leaf.face(600), 15, 20.25, leaf.gold or leaf.ink)
    y += 26.25
    leaf.hline(left, leaf.w - 14, y, leaf.rule)
    xs = [left + cell * (i % 3) for i in range(6)]
    tops = [y + 6 + (row + 4) * (i // 3) for i in range(6)]
    for x, top, label in zip(xs, tops, TIMES):
        leaf.text(x, top, label, leaf.face(), 12, 13.2, leaf.muted)
    leaf.hline(left, leaf.w - 14, y + 11 + 2 * row + 4, leaf.rule)
    slots = time_slots(xs, tops, 13.2, 17.25, 15, 'l')
    write_times(leaf, slots, times)
    return leaf, slots


def small(info, style, theme):
    leaf = Leaf('small', style, theme)
    leaf.binding(info['month'], info['year'], 26, 13, 12)
    y = 26 + (142 - 61.92 - 6 - 18.7 - 17.55) / 2
    number(leaf, 82, y, info, 72, 'c')
    leaf.text(82, y + 67.92, info['weekday'], leaf.face(700), 17, 18.7, HOLIDAY[theme] if info['holiday'] else leaf.ink, 'c')
    leaf.text(82, y + 86.62, ' '.join(info['hijri']), leaf.face(600), 13, 17.55, leaf.gold or leaf.ink, 'c')
    return leaf


# The verse of the day's cards. ground, Arabic, translation, line, the verse's name
CARD_COLORS = {
    'mushaf': {'l': ('#fbf8ee', '#1b2420', '#3b463f', '#b08433', '#966b22'), 'd': ('#121b17', '#ede6d3', '#b9c3bb', '#d2a857', '#d2a857')},
    'levha': {'l': ('#1e4a38', '#d9b163', '#f4efdf', '#d9b163', '#d9b163'), 'd': ('#0e1512', '#d2a857', '#dde3dc', '#d2a857', '#d2a857')},
}


class Card(Leaf):
    SMOOTH = 3      # Pillow draws curves without antialiasing: lines are drawn this much larger

    def __init__(self, card, theme, size):
        self.w, self.h = size
        self.ground, self.arabic, self.meaning, self.gold, self.name = CARD_COLORS[card][theme]
        self.image = Image.new('RGB', (self.w * SCALE, self.h * SCALE), self.ground)
        self.draw = ImageDraw.Draw(self.image)

    def shape(self, color, paint, alpha=255):
        """paint(draw, k) draws on a mask of k pixels per unit, which then gets the color"""
        k = SCALE * self.SMOOTH
        mask = Image.new('L', (self.w * k, self.h * k), 0)
        paint(ImageDraw.Draw(mask), k)
        self.image.paste(color, (0, 0), mask.resize(self.image.size, Image.LANCZOS).point(lambda v: v * alpha // 255))

    def frame(self, box, radius, line, alpha=255):
        self.shape(self.gold, lambda d, k: d.rounded_rectangle([v * k for v in box], radius * k, outline=255, width=round(line * k)), alpha)

    def rose(self, cx, cy, number):
        """The mushaf's mark at the end of a verse, 24 units wide"""
        r = 24 / 40

        def petals(d, k):
            for x, y, q in [(13 * math.sin(i * math.pi / 4), 13 * math.cos(i * math.pi / 4), 5.6) for i in range(8)] + [(0, 0, 14)]:
                d.ellipse([v * k for v in (cx + (x - q) * r, cy + (y - q) * r, cx + (x + q) * r, cy + (y + q) * r)], fill=255)
        self.shape(self.gold, petals)
        ink = '#ffffff' if self.ground == CARD_COLORS['mushaf']['l'][0] else self.ground
        self.shape(ink, lambda d, k: d.ellipse([v * k for v in (cx - 12 * r, cy - 12 * r, cx + 12 * r, cy + 12 * r)], outline=255, width=round(.55 * k)))
        size = 6 if len(number) > 2 else 7.5
        self.draw.text((cx * SCALE, cy * SCALE), number, ink, font('y600', size), anchor='mm')

    def column(self, box, blocks, most, least):
        """Blocks of centered text in the middle of a box, as large as fits. A block: (kind, text or verse number, color)"""
        left, top, right, bottom = box
        room = right - left
        for step in range(100, 43, -2):
            k = step / 100
            sizes = {'ar': most['ar'] * k, 'y400': max(least, most['y400'] * k), 'y600': 12}
            rows, height = [], 0
            for i, (kind, text, color, mark) in enumerate(blocks):
                size = sizes[kind]
                line = size * {'ar': 1.62, 'y400': 1.36, 'y600': 1.28}[kind]
                height += 0 if i == 0 else 5 if kind == 'y400' else 6
                space = width(' ', kind, size)
                tokens = [(w, kind, size, width(w, kind, size)) for w in text.split()]
                if mark:        # the rose stays with the last word
                    tokens[-1] = (*tokens[-1][:3], tokens[-1][3] + 8 + 24)
                for row in balanced(tokens, room, space):
                    rows.append((height, line, space, [tokens[j] for j in row], color, mark if row[-1] == len(tokens) - 1 else None))
                    height += line
            fits = height <= bottom - top and all(sum(t[3] for t in r[3]) + r[2] * (len(r[3]) - 1) <= room + .5 for r in rows)
            if fits:
                break
        start = top + (bottom - top - height) / 2
        for y, line, space, tokens, color, mark in rows:
            total = sum(t[3] for t in tokens) + space * (len(tokens) - 1)
            kind, size = tokens[0][1:3]
            if kind != 'ar':
                self.text((left + right) / 2, start + y, ' '.join(t[0] for t in tokens), kind, size, line, color, 'c')
                continue
            f = font(kind, size)
            up, down = f.getmetrics()
            base = round((start + y) * SCALE + (line * SCALE - up - down) / 2 + up)
            text = ' '.join(t[0] for t in tokens)
            x = (left + right + total) / 2
            self.draw.text((x * SCALE, base), text, color, f, anchor='rs', direction='rtl', language='ar')
            if mark:
                self.rose(x - total + 12, start + y + line / 2 + 1, mark)
        return fits


def mushaf(card, info, size):
    """An open mushaf: the verse on the right page, its meaning on the left"""
    text, name, arabic, ref = info['verse']
    pages = [(9, 170), (174, card.w - 9)] if size == 'wide' else [(9, card.w - 9)]
    if size == 'wide':
        shade = Image.new('L', (40 * SCALE, 1))
        shade.putdata([round((.33 if card.ground == '#fbf8ee' else .66) * 255 * (1 - abs(2 * i / shade.width - 1))) for i in range(shade.width)])
        card.image.paste('#6b5a2e' if card.ground == '#fbf8ee' else '#000000', (152 * SCALE, 0), shade.resize((shade.width, card.h * SCALE)))
    for left, right in pages:
        card.frame((left, 9, right, card.h - 9), 4, 1)
        card.frame((left + 3, 12, right - 3, card.h - 12), 2, .6)
    if size == 'small':
        return card.column((17, 14, card.w - 17, card.h - 14), [('y400', text, card.arabic, None), ('y600', name, card.name, None)], {'ar': 0, 'y400': 16}, 10.5)
    left = card.column((18, 15, 162, card.h - 14), [('y400', text, card.meaning, None), ('y600', name, card.name, None)], {'ar': 0, 'y400': 14.5}, 10.5)
    return card.column((182, 13, card.w - 17, card.h - 13), [('ar', arabic, card.arabic, ref.split(':')[1])], {'ar': 27, 'y400': 0}, 0) and left


def levha(card, info, size):
    """A framed panel of calligraphy, gold on the binding's green"""
    text, name, arabic, _ = info['verse']
    card.frame((7, 7, card.w - 7, card.h - 7), 16, 1.6)
    card.frame((10.5, 10.5, card.w - 10.5, card.h - 10.5), 12.5, .8, 140)
    side = 24 if size == 'wide' else 16
    blocks = [('y400', text, card.meaning, None), ('y600', name, card.name, None)]
    if size == 'wide':
        blocks.insert(0, ('ar', arabic, card.arabic, None))
    return card.column((side, 16, card.w - side, card.h - 15), blocks, {'ar': 29, 'y400': 14.5 if size == 'wide' else 16}, 10.5)


def verse_page(info):
    return 'surah/{}/verse/{}'.format(*info['verse'][3].split(':'))


# id in the catalog: its drawing, which tells whether the text fits, and the app page of the day
CARDS = {'mushaf': (mushaf, verse_page), 'levha': (levha, verse_page)}


def main():
    args = argparse.ArgumentParser()
    args.add_argument('folder', type=Path)
    args.add_argument('--days', type=int, default=31)
    args.add_argument('--from', dest='first', type=date.fromisoformat, default=datetime.now(TURKEY).date())
    args.add_argument('--times')
    a = args.parse_args()
    a.folder.mkdir(parents=True, exist_ok=True)
    data = json.loads((HERE / 'data.json').read_text())
    menu = json.loads((HERE / 'menu.json').read_text())['days']
    catalog = json.loads((HERE / 'catalog.json').read_text())
    styles = [s['id'] for s in catalog['styles']]
    times = a.times.split() if a.times else None

    days, problems, slots = [], [], {}
    taps = {card['id']: {} for card in catalog['cards']}
    for i in range(a.days):
        day = a.first + timedelta(days=i)
        if day.isoformat() not in data['hijri']:
            problems.append(f'{day}: not in data.json, run build_data.ts')
            break
        info = day_info(day, data, menu)
        for style in styles:
            for theme in 'ld':
                name = f'{day}-{style}{theme}'
                leaf, front_slots, fits = front(info, style, theme, times)
                leaf.save(a.folder / f'{name}-front.webp')
                leaf, back_fits = back(info, style, theme)
                leaf.save(a.folder / f'{name}-back.webp')
                leaf, wide_slots = wide(info, style, theme, times)
                leaf.save(a.folder / f'{name}-wide.webp')
                small(info, style, theme).save(a.folder / f'{name}-small.webp')
                if not (fits and back_fits):
                    problems.append(f'{name}: text does not fit')
            # a special day pushes the times down, so their place is told per day
            slots.setdefault(day.isoformat(), {})[style] = front_slots
            slots[day.isoformat()][style + '-wide'] = wide_slots
        for card in catalog['cards']:
            paint, page = CARDS[card['id']]
            taps[card['id']][day.isoformat()] = page(info)
            for theme in 'ld':
                for size, units in card['sizes'].items():
                    name = f"{day}-card-{card['id']}-{theme}-{size}"
                    picture = Card(card['id'], theme, units)
                    if not paint(picture, info, size):
                        problems.append(f'{name}: text does not fit')
                    picture.save(a.folder / f'{name}.webp')
        if day.isoformat() not in menu:
            problems.append(f'{day}: no menu')
        days.append(day.isoformat())

    oldest = (a.first - timedelta(days=KEEP_PAST)).isoformat()
    for file in a.folder.glob('????-??-??-*.webp'):
        if file.name[:10] < oldest:
            file.unlink()
    for style in styles:
        shutil.copyfile(HERE / f'fonts/times-{style}.ttf', a.folder / f'font-{style}.ttf')
    drawn = sorted([*a.folder.glob('????-??-??-*.webp'), *a.folder.glob('font-*.ttf')])
    files = {f.stem: hashlib.sha256(f.read_bytes()).hexdigest()[:16] for f in drawn}
    index = {
        'version': VERSION, 'drawn': datetime.now(timezone.utc).isoformat(timespec='seconds'), 'days': days,
        'sizes': SIZES, 'scale': SCALE, 'ink': {k: c[1] for k, c in COLORS.items()}, 'times': slots, 'files': files,
        'styles': catalog['styles'], 'cards': [{**card, 'taps': taps[card['id']]} for card in catalog['cards']],
    }
    # The app's settings list the styles and cards from the small catalog
    names = {kind: [{'id': x['id'], 'name': x['name']} for x in catalog[kind]] for kind in ('styles', 'cards')}
    for name, content in (('index', index), ('catalog', names)):
        part = a.folder / f'{name}.part'
        part.write_text(json.dumps(content, ensure_ascii=False, separators=(',', ':')))
        os.replace(part, a.folder / f'{name}.json')
    print(datetime.now(TURKEY).isoformat(timespec='seconds'), f'{len(days)} days', *problems, sep='\n  ')


if __name__ == '__main__':
    main()
