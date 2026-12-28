#!/usr/bin/env python3
"""Builds public/hadith-data/<language>/ from HadeethEnc.com (Turkish and English).

    python3 scripts/build_hadith.py            # uses scripts/.cache/hadeethenc when it is there
    python3 scripts/build_hadith.py --refresh  # downloads everything again and lists the hadiths that changed

HadeethEnc's terms: the texts stay as they are, HadeethEnc.com is named as the source, no inappropriate ads.
So only line ends and repeated spaces are tidied here; report mistakes in a text to HadeethEnc instead of fixing them.
They also ask for the version, but publish no number: after --refresh update the date in about.hadithCreditsText.

Output, per language:
    index.json   {"built", "chunkSize", "topics": [[id, parent, title]], "hadiths": [[id, title, [topic ids]]]}
    daily.json   [{"id", "title", "attribution", "grade"}] for the Hadith of the Day
    <n>.json     full hadiths number n*chunkSize .. of the index's list
"""
import argparse
import datetime
import json
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

API = 'https://hadeethenc.com/api/v1'
ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / 'scripts/.cache/hadeethenc'
OUT = ROOT / 'public/hadith-data'
LANGUAGES = ('tr', 'en')
CHUNK_SIZE = 50
WORKERS = 6
# Hadith of the Day: short, authentic ones that need no explanation to be understood on their own
DAILY = [5913, 3017, 3716, 4939, 5348, 5351, 5439, 5478, 5796, 5866, 8289, 3777, 4717, 10101, 65869,
         3852, 6103, 66255, 5346, 5372, 3710, 6469, 66538, 5383, 4797, 5936, 5352, 6984, 10119, 3591]
REQUIRED = ('title', 'hadeeth', 'hadeeth_ar', 'attribution', 'grade')


def get(path):
    for attempt in range(4):
        try:
            request = urllib.request.Request(API + path, headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(request, timeout=20) as response:
                return json.load(response)
        except Exception as error:
            if attempt == 3:
                raise RuntimeError(f'{path}: {error}') from error
            time.sleep(1 + attempt)


def list_ids(pool, language):
    """Every hadith id, from the root topics' lists (a root lists its subtopics' hadiths too)."""
    roots = get(f'/categories/roots/?language={language}')
    page = lambda root, number: get(f'/hadeeths/list/?language={language}&category_id={root}&page={number}&per_page=500')
    first = list(pool.map(lambda root: page(root['id'], 1), roots))
    rest = [(root['id'], n) for root, r in zip(roots, first) for n in range(2, int(r['meta']['last_page']) + 1)]
    pages = first + list(pool.map(lambda args: page(*args), rest))
    return sorted({int(item['id']) for p in pages for item in p['data']})


def download(language):
    with ThreadPoolExecutor(WORKERS) as pool:
        topics = get(f'/categories/list/?language={language}')
        ids = list_ids(pool, language)
        hadiths = list(pool.map(lambda i: get(f'/hadeeths/one/?language={language}&id={i}'), ids))
    return {'topics': topics, 'hadiths': hadiths}


def tidy(text):
    lines = (re.sub(r'[ \t\u00a0]+', ' ', line).strip() for line in (text or '').replace('\r', '\n').split('\n'))
    return re.sub(r'\n{2,}', '\n', '\n'.join(lines)).strip()


def build(language, raw):
    parents = {t['id']: t['parent_id'] for t in raw['topics']}
    kept, dropped = [], []
    for h in raw['hadiths']:
        missing = [field for field in REQUIRED if not tidy(h.get(field))]
        if not any(c in parents for c in h.get('categories') or []):
            missing.append('categories')
        (dropped if missing else kept).append((h, missing))

    used = set()
    for h, _ in kept:
        for topic in h['categories']:
            while topic and topic in parents and topic not in used:
                used.add(topic)
                topic = parents[topic]

    out = OUT / language
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob('*.json'):
        old.unlink()
    write = lambda name, data: (out / name).write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), 'utf-8')
    write('index.json', {
        'built': datetime.date.today().isoformat(),
        'chunkSize': CHUNK_SIZE,
        'topics': [[int(t['id']), int(t['parent_id'] or 0), tidy(t['title'])] for t in raw['topics'] if t['id'] in used],
        'hadiths': [[int(h['id']), tidy(h['title']), [int(c) for c in h['categories'] if c in parents]] for h, _ in kept],
    })
    full = [{
        'id': int(h['id']),
        'text': tidy(h['hadeeth']),
        'arabic': tidy(h['hadeeth_ar']),
        'attribution': tidy(h['attribution']),
        'grade': tidy(h['grade']),
        'explanation': tidy(h.get('explanation')),
        'lessons': [tidy(x) for x in h.get('hints') or [] if tidy(x)],
    } for h, _ in kept]
    by_id = {h['id']: h for h in full}
    titles = {int(h['id']): tidy(h['title']) for h, _ in kept}
    write('daily.json', [{'id': i, 'title': titles[i], 'attribution': by_id[i]['attribution'], 'grade': by_id[i]['grade']}
                         for i in DAILY if i in by_id])
    for start in range(0, len(full), CHUNK_SIZE):
        write(f'{start // CHUNK_SIZE}.json', full[start:start + CHUNK_SIZE])

    size = sum(f.stat().st_size for f in out.glob('*.json')) / 1e6
    index = (out / 'index.json').stat().st_size / 1e3
    print(f'{language}: {len(kept)} hadiths, {len(used)} topics, {size:.1f} MB (index {index:.0f} KB), {len(dropped)} left out')
    for h, missing in dropped:
        print(f"  left out {h['id']}: no {', '.join(missing)}")


def report_changes(language, old, new):
    text = lambda raw: {h['id']: (h.get('hadeeth'), h.get('hadeeth_ar'), h.get('grade'), h.get('attribution')) for h in raw['hadiths']}
    before, after = text(old), text(new)
    print(f'{language}: added {sorted(after.keys() - before.keys(), key=int)}, removed {sorted(before.keys() - after.keys(), key=int)}, '
          f'changed {[i for i in after if i in before and after[i] != before[i]]}')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--refresh', action='store_true')
    refresh = parser.parse_args().refresh
    CACHE.mkdir(parents=True, exist_ok=True)
    for language in LANGUAGES:
        cache = CACHE / f'{language}.json'
        old = json.loads(cache.read_text('utf-8')) if cache.exists() else None
        raw = old
        if refresh or old is None:
            raw = download(language)
            cache.write_text(json.dumps(raw, ensure_ascii=False), 'utf-8')
            if old:
                report_changes(language, old, raw)
        build(language, raw)


if __name__ == '__main__':
    sys.exit(main())
