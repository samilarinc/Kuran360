#!/usr/bin/env python3
"""Build the "Âyetlere Göre Genişletilmiş Meal" (Muhammed Hüseyin, https://kuranvemeal.com) as a translation pack:
public/translations/muhammed-huseyin-genisletilmis.json, a flat { "<surah>:<verse>": "<meal>" } map the app downloads
on demand (see src/services/translationPacks.ts); public/allVerses.json is not touched.

Used with the author's permission (TODO: update the credit text once the written permission arrives).
Only the Turkish meal text is taken; no audio, other languages or surah commentary.

The 114 surah pages (https://kuranvemeal.com/sure/<slug>.html) are fetched once, politely (one request at a time,
1 s apart), and cached as raw HTML in scripts/.cache/kuranvemeal/, so later runs work offline.
The meal's markup (<strong> around the explained word) is dropped; the text, including the bracketed
expansions, is kept as the site shows it.

After a run, copy the printed `sha256` and `bytes` into TRANSLATION_PACKS in src/services/translationPacks.ts and
bump its `version` when the text changed (tests/unit/translationPacks.test.ts checks they match the file).

Usage: python3 scripts/add_kuranvemeal.py [--check]   (--check validates and prints samples without writing)
"""
import gzip
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DATA = os.path.join(ROOT, 'public', 'allVerses.json')  # read only, to check every verse is covered
OUT = os.path.join(ROOT, 'public', 'translations', 'muhammed-huseyin-genisletilmis.json')
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache', 'kuranvemeal')
BASE = 'https://kuranvemeal.com'
UA = 'Kuran360-meal-import/1.0 (personal Quran app; used with the author permission)'


def fetch(path, name):
    cached = os.path.join(CACHE, name)
    if os.path.exists(cached):
        with open(cached, encoding='utf-8') as f:
            return f.read()
    os.makedirs(CACHE, exist_ok=True)
    req = urllib.request.Request(BASE + path, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        text = r.read().decode('utf-8')
    with open(cached, 'w', encoding='utf-8') as f:
        f.write(text)
    time.sleep(1)
    return text


def clean(fragment):
    text = html.unescape(re.sub(r'<[^>]+>', '', fragment))
    return re.sub(r'\s+', ' ', text).strip()


def parse_surah(page):
    verses = {}
    for m in re.finditer(r'<article class="ayet_kart" id="ayet-(\d+)">(.*?)</article>', page, re.S):
        # Grouped verses carry no meal of their own: <p class="not">Bu âyetin meali N. âyetle birlikte verilmiştir.</p>
        # The app shows one text per verse, so that note is kept as the verse's text, as the site shows it.
        meal = re.search(r'<p class="meal">(.*?)</p>', m.group(2), re.S) or re.search(r'<p class="not">(.*?)</p>', m.group(2), re.S)
        verses[int(m.group(1))] = clean(meal.group(1)) if meal else ''
    return verses


def main():
    check = '--check' in sys.argv
    index = fetch('/', 'index.html')
    slugs = []
    for s in re.findall(r'href="/?sure/([a-z0-9]+)\.html"', index):
        if s not in slugs:
            slugs.append(s)
    # The index lists the surahs in other sort orders too: keep only the first 114 unique slugs in mushaf order
    assert len(slugs) == 114, len(slugs)
    meal = {}
    for number, slug in enumerate(slugs, 1):
        for verse, text in parse_surah(fetch(f'/sure/{slug}.html', f'{slug}.html')).items():
            meal[(number, verse)] = text

    with open(DATA, encoding='utf-8') as f:
        data = json.load(f)
    missing = [k for k in data if (data[k]['surah_number'], data[k]['verse_number']) not in meal]
    extra = set(meal) - {(v['surah_number'], v['verse_number']) for v in data.values()}
    empty = [k for k, t in meal.items() if not t]
    surahs = {k[0] for k in meal}
    print(f'surahs {len(surahs)}, verses {len(meal)}, missing {len(missing)}, extra {len(extra)}, empty {len(empty)}')
    if len(surahs) != 114 or len(meal) != 6236 or missing or extra or empty:
        sys.exit('validation failed')
    if check:
        for k in [(1, 1), (2, 255), (36, 1), (112, 2), (114, 6)]:
            print(k, meal[k])
        return
    ordered = {f'{surah}:{verse}': meal[(surah, verse)] for surah, verse in sorted(meal)}
    raw = json.dumps(ordered, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'wb') as f:
        f.write(raw)
    print('written', os.path.relpath(OUT, ROOT))
    print(f'bytes: {len(raw)}  gzip bytes: {len(gzip.compress(raw, 9))}')
    print('sha256:', hashlib.sha256(raw).hexdigest())


if __name__ == '__main__':
    main()
