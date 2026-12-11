#!/usr/bin/env python3
"""
Builds public/surahAudio/<reciter id>.json: where each verse starts inside a reciter's full-surah recordings, so the
page view can read pages gaplessly from one surah file (seek to the page's first verse, highlight the verse being
read, turn pages as the recitation moves on). See `surahAudio` in src/constants/reciters.ts.

The timings come from EveryAyah's timing files (https://everyayah.com/data/timings_files/<folder>.zip, made by
VerseByVerseQuran.com, credit required: see the About screen). Each NNN.txt holds one millisecond value per line
for the surah's full recording:
  - verses + 1 lines: the start of every verse (the first one after the basmala), then the end of the recitation
  - verses lines: the end of every verse (each also the start of the next); verse 1 starts at the file's start
Verse 1 is always written as starting at 0, so the basmala (or the silence before the first verse) counts towards
it and a page that opens a surah plays from the very start of the file.

The surah files can have been replaced since the timings were made. A surah whose recitation end doesn't match the
file's length (estimated from its size and bitrate, ID3 tag excluded) gets null and is read verse by verse.

Output: an array of 114 entries: [start of verse 1, ..., start of verse N, end] in ms, or null.

Downloads go to ~/.cache/kuran360-surah-audio/<id>/.
Usage: python3 scripts/build_surah_audio_timings.py
"""
import concurrent.futures
import io
import json
import os
import urllib.request
import zipfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT_DIR = os.path.join(ROOT, 'public', 'surahAudio')
PAGE_MAPPING = os.path.join(ROOT, 'src', 'data', 'pageMapping.json')
CACHE_DIR = os.path.expanduser('~/.cache/kuran360-surah-audio')
TIMINGS_URL = 'https://everyayah.com/data/timings_files/{folder}.zip'

# Keep in sync with `surahAudio` in src/constants/reciters.ts (id = timingsFile)
RECITERS = [
    {
        'id': 'ea_yasser',
        'timings_folder': 'Yasser_Ad-Dussary_128kbps',
        'base_url': 'https://download.quranicaudio.com/quran/yasser_ad-dussary',
        'kbps': 128,
    },
]

# The end of the recitation may sit this far before the end of the file (trailing silence), or slightly after it
MAX_TAIL_MS = 4000
MAX_OVERRUN_MS = 2000

USER_AGENT = {'User-Agent': 'surah-audio-timings'}


def verse_counts():
    with open(PAGE_MAPPING, encoding='utf-8') as f:
        pages = json.load(f)['pages']
    counts = {}
    for ranges in pages.values():
        for surah, _, last in ranges:
            counts[surah] = max(counts.get(surah, 0), last)
    return counts


def load_timing_files(reciter):
    cache = os.path.join(CACHE_DIR, reciter['id'])
    os.makedirs(cache, exist_ok=True)
    path = os.path.join(cache, 'timings.zip')
    if not os.path.exists(path):
        request = urllib.request.Request(TIMINGS_URL.format(folder=reciter['timings_folder']), headers=USER_AGENT)
        with urllib.request.urlopen(request, timeout=120) as response, open(path, 'wb') as out:
            out.write(response.read())
    files = {}
    with zipfile.ZipFile(path) as archive:
        for surah in range(1, 115):
            text = archive.read(f'{surah:03d}.txt').decode('utf-8')
            files[surah] = [int(value) for value in text.split()]
    return files


def id3_size(head):
    """Bytes taken by an ID3v2 tag at the start of the file (cover art can be large)"""
    if head[:3] != b'ID3':
        return 0
    size = 0
    for byte in head[6:10]:
        size = (size << 7) | (byte & 0x7F)
    return size + 10


def estimated_duration_ms(url, kbps):
    request = urllib.request.Request(url, headers={**USER_AGENT, 'Range': 'bytes=0-9'})
    with urllib.request.urlopen(request, timeout=60) as response:
        head = response.read()
        total = int(response.headers['Content-Range'].split('/')[-1])
    return (total - id3_size(head)) * 8 / kbps


def verse_starts(values, verses):
    """[start of verse 1 (0), ..., start of verse N, end], or None for a file that doesn't fit the surah"""
    if len(values) == verses + 1:
        starts = [0] + values[1:-1]
    elif len(values) == verses:
        starts = [0] + values[:-1]
    else:
        return None
    result = starts + [values[-1]]
    if any(b <= a for a, b in zip(result, result[1:])):
        return None
    return result


def build(reciter, counts):
    files = load_timing_files(reciter)
    urls = {surah: f"{reciter['base_url']}/{surah:03d}.mp3" for surah in range(1, 115)}
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        durations = dict(zip(urls, pool.map(lambda url: estimated_duration_ms(url, reciter['kbps']), urls.values())))
    result = []
    skipped = []
    for surah in range(1, 115):
        starts = verse_starts(files[surah], counts[surah])
        if starts is not None:
            tail = durations[surah] - starts[-1]
            if tail > MAX_TAIL_MS or tail < -MAX_OVERRUN_MS:
                starts = None
        result.append(starts)
        if starts is None:
            skipped.append(surah)
    return result, skipped


def main():
    counts = verse_counts()
    os.makedirs(OUT_DIR, exist_ok=True)
    for reciter in RECITERS:
        result, skipped = build(reciter, counts)
        path = os.path.join(OUT_DIR, f"{reciter['id']}.json")
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(result, f, separators=(',', ':'))
        print(f"{reciter['id']}: {114 - len(skipped)} surahs, {os.path.getsize(path) // 1024} KB"
              + (f', no timings for surahs {skipped}' if skipped else ''))


if __name__ == '__main__':
    main()
