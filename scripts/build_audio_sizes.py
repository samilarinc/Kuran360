#!/usr/bin/env python3
"""
Builds src/data/audioSizes.json: the exact download size of each EveryAyah reciter's verse files, per surah and per
juz, for the offline reciter downloads (src/services/offlineAudio.ts). The sizes come from EveryAyah's directory
listings (one request per folder, no per-file HEADs), cached under ~/.cache/kuran360-audio-sizes/.

Output: { "<reciter id>": { "surahs": [114 byte counts], "juz": [30 byte counts], "missing": n } }.
A verse with no file in the listing counts as 0 bytes and is reported.

Usage: python3 -I scripts/build_audio_sizes.py [--refresh]
"""
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'src', 'data', 'audioSizes.json')
PAGE_MAPPING = os.path.join(ROOT, 'src', 'data', 'pageMapping.json')
CACHE_DIR = os.path.expanduser('~/.cache/kuran360-audio-sizes')
BASE_URL = 'https://everyayah.com/data'

# Keep in sync with the EveryAyah reciters in src/constants/reciters.ts (id: verse folder)
RECITERS = {
    'ea_alafasy': 'Alafasy_128kbps',
    'ea_husary': 'Husary_128kbps',
    'ea_abdulbasit': 'Abdul_Basit_Murattal_192kbps',
    'ea_minshawi': 'Minshawy_Murattal_128kbps',
    'ea_shuraim': 'Saood_ash-Shuraym_128kbps',
    'ea_sudais': 'Abdurrahmaan_As-Sudais_192kbps',
    'ea_ghamdi': 'Ghamadi_40kbps',
    'ea_ayyub': 'Muhammad_Ayyoub_128kbps',
    'ea_maher': 'MaherAlMuaiqly128kbps',
    'ea_yasser': 'Yasser_Ad-Dussary_128kbps',
}

# Keep in sync with JUZ_START_VERSES in src/data/pageMapping.ts
JUZ_START_VERSES = [
    (1, 1), (2, 142), (2, 253), (3, 93), (4, 24), (4, 148), (5, 82), (6, 111), (7, 88), (8, 41),
    (9, 93), (11, 6), (12, 53), (15, 1), (17, 1), (18, 75), (21, 1), (23, 1), (25, 21), (27, 56),
    (29, 46), (33, 31), (36, 28), (39, 32), (41, 47), (46, 1), (51, 31), (58, 1), (67, 1), (78, 1),
]

LISTING_ENTRY = re.compile(r'<span class="name">([^<]+)</span>.*?data-order="(\d+)"', re.S)


def fetch_listing(folder, refresh):
    os.makedirs(CACHE_DIR, exist_ok=True)
    path = os.path.join(CACHE_DIR, f'{folder}.html')
    if refresh or not os.path.exists(path):
        request = urllib.request.Request(f'{BASE_URL}/{folder}/', headers={'User-Agent': 'audio-sizes'})
        with urllib.request.urlopen(request, timeout=120) as response:
            html = response.read().decode('utf-8')
        with open(path, 'w', encoding='utf-8') as f:
            f.write(html)
    with open(path, encoding='utf-8') as f:
        return {name: int(size) for name, size in LISTING_ENTRY.findall(f.read())}


def all_verses():
    """[(surah, verse)] in mushaf order, from the page mapping"""
    with open(PAGE_MAPPING, encoding='utf-8') as f:
        pages = json.load(f)['pages']
    verses = []
    for page in range(1, len(pages) + 1):
        for surah, start, end in pages[str(page)]:
            verses.extend((surah, verse) for verse in range(start, end + 1))
    return verses


def juz_of(surah, verse):
    juz = 1
    for index, (s, v) in enumerate(JUZ_START_VERSES):
        if (surah, verse) >= (s, v):
            juz = index + 1
    return juz


def main():
    refresh = '--refresh' in sys.argv
    verses = all_verses()
    result = {}
    for reciter_id, folder in RECITERS.items():
        sizes = fetch_listing(folder, refresh)
        surahs = [0] * 114
        juz = [0] * 30
        missing = 0
        for surah, verse in verses:
            size = sizes.get(f'{surah:03d}{verse:03d}.mp3')
            if size is None:
                missing += 1
                continue
            surahs[surah - 1] += size
            juz[juz_of(surah, verse) - 1] += size
        result[reciter_id] = {'surahs': surahs, 'juz': juz, 'missing': missing}
        print(f'{reciter_id}: {sum(surahs) / 1e9:.2f} GB' + (f', {missing} verse files missing' if missing else ''))
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(result, f, separators=(',', ':'))
        f.write('\n')
    print(f'Wrote {OUT} ({os.path.getsize(OUT) // 1024} KB)')


if __name__ == '__main__':
    main()
