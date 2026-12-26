#!/usr/bin/env python3
"""
Builds public/pageAudio/<folder>.json: where each verse starts inside an EveryAyah whole-page recording
(https://everyayah.com/data/<folder>/PageMp3s/PageNNN.mp3), so the page view can highlight the verse being read.

A page file is the verse files of that page (<SSSAAA>.mp3 in the same folder) joined end to end, and the
recordings are constant bitrate, so a verse's share of the page's bytes is its share of the page's duration.
The byte sizes come from EveryAyah's directory listings (two requests per folder, no per-file HEADs).

Each page's verse sizes are checked against the page file's size; a page that doesn't add up (its verses differ
from src/data/pageMapping.json, or it is a different take) is written as null and gets no verse highlighting.

Output: an array of 604 entries, one per page: the share of the page (in 1/10000) taken by each of its verses, in
the order of pageMapping.json, or null.

Usage: python3 scripts/build_page_audio_offsets.py
"""
import json
import os
import re
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT_DIR = os.path.join(ROOT, 'public', 'pageAudio')
PAGE_MAPPING = os.path.join(ROOT, 'src', 'data', 'pageMapping.json')
BASE_URL = 'https://everyayah.com/data'

# Keep in sync with pageAudioFolder in src/constants/reciters.ts
FOLDERS = [
    'Alafasy_128kbps',
    'Husary_128kbps',
    'Abdul_Basit_Murattal_192kbps',
    'Minshawy_Murattal_128kbps',
    'Saood_ash-Shuraym_128kbps',
    'Abdurrahmaan_As-Sudais_192kbps',
    'Ghamadi_40kbps',
    'Muhammad_Ayyoub_128kbps',
    'Maher_AlMuaiqly_64kbps',
]

# Largest per-verse difference (in seconds of audio) between a page's verse files and the page file that still
# counts as the same recording. Some page files are cut slightly tighter than the verse files (Husary: ~0.26 s of
# silence less per verse), which is spread evenly over the verses.
MAX_TRIM_SECONDS = 0.5
SCALE = 10000

LISTING_ENTRY = re.compile(r'<span class="name">([^<]+)</span>.*?data-order="(\d+)"', re.S)


def fetch_sizes(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'page-audio-offsets'})
    with urllib.request.urlopen(request, timeout=120) as response:
        html = response.read().decode('utf-8')
    return {name: int(size) for name, size in LISTING_ENTRY.findall(html)}


def page_parts(ranges, verse_sizes, basmala_size, basmala_mode):
    """[(verse index on the page, bytes)]; a basmala before a surah's first verse counts towards that verse"""
    parts = []
    index = 0
    for position, (surah, start, end) in enumerate(ranges):
        for verse in range(start, end + 1):
            if verse == 1 and surah not in (1, 9) and (basmala_mode == 'all' or (basmala_mode == 'mid' and position > 0)):
                parts.append((index, basmala_size))
            parts.append((index, verse_sizes.get(f'{surah:03d}{verse:03d}.mp3')))
            index += 1
    return parts, index


def page_shares(ranges, page_size, verse_sizes, basmala_size, bytes_per_second):
    """Each verse's share of the page file, or None when the verse files don't add up to it.
    Surahs that start mid-page have a basmala in front of verse 1 in most page files; the best fit decides."""
    best = None
    for basmala_mode in ('none', 'mid', 'all'):
        parts, count = page_parts(ranges, verse_sizes, basmala_size, basmala_mode)
        if any(size is None for _, size in parts):
            continue
        trim = (sum(size for _, size in parts) - page_size) / len(parts)
        if best is None or abs(trim) < abs(best[0]):
            best = (trim, parts, count)
    if best is None or abs(best[0]) > MAX_TRIM_SECONDS * bytes_per_second:
        return None
    trim, parts, count = best
    verse_bytes = [0.0] * count
    for index, size in parts:
        verse_bytes[index] += max(size - trim, 0)
    total = sum(verse_bytes)
    return [round(size * SCALE / total) for size in verse_bytes]


def build(folder, pages):
    verse_sizes = fetch_sizes(f'{BASE_URL}/{folder}/')
    page_sizes = fetch_sizes(f'{BASE_URL}/{folder}/PageMp3s/')
    # Folders without a separate basmala file open mid-page surahs with Al-Fatiha's first verse
    basmala_size = verse_sizes.get('bismillah.mp3') or verse_sizes.get('001001.mp3')
    bytes_per_second = int(re.search(r'(?<!\d)(\d+)kbps', folder).group(1)) * 1000 / 8
    result = []
    mismatched = []
    for page in range(1, len(pages) + 1):
        page_size = page_sizes.get(f'Page{page:03d}.mp3')
        shares = None if page_size is None else page_shares(pages[str(page)], page_size, verse_sizes, basmala_size, bytes_per_second)
        result.append(shares)
        if shares is None:
            mismatched.append(page)
    return result, mismatched


def main():
    with open(PAGE_MAPPING, encoding='utf-8') as f:
        pages = json.load(f)['pages']
    os.makedirs(OUT_DIR, exist_ok=True)
    for folder in FOLDERS:
        result, mismatched = build(folder, pages)
        path = os.path.join(OUT_DIR, f'{folder}.json')
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(result, f, separators=(',', ':'))
        print(f'{folder}: {len(pages) - len(mismatched)} pages, {os.path.getsize(path) // 1024} KB'
              + (f', no offsets for pages {mismatched}' if mismatched else ''))


if __name__ == '__main__':
    main()
