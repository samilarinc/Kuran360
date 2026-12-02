#!/usr/bin/env python3
"""
Builds public/tajweed.json: the colored tajweed spans the app paints over each verse's Arabic text.

Source: cpfair/quran-tajweed (https://github.com/cpfair/quran-tajweed, CC BY 4.0). Its annotations are
codepoint offsets into the Tanzil Uthmani text, while the app shows the Turkish (Diyanet-style) mushaf
spelling from public/allVerses.json (plain alif instead of alif wasla, full alif where Tanzil has a dagger
alef, subscript alef for a long i, no spaces between words...). So every verse's two spellings are reduced
to their letters, the letters are aligned, and each annotation is carried over to the app's letters.

Output: { "2:255": [[start, end, group], ...], ... }, offsets into the app's `arabic_text` (the string
without spaces), spans sorted and non-overlapping. Groups are the GROUPS indexes below and must match
TAJWEED_GROUPS in src/services/tajweed.ts.

Usage: python3 scripts/build_tajweed.py [--verses public/allVerses.json] [--tajweed FILE] [--uthmani FILE]
       [--out public/tajweed.json] [--show 1:1,2:255]
The two source files are downloaded when not given.
"""
import argparse
import collections
import difflib
import json
import os
import sys
import tempfile
import unicodedata
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
TAJWEED_URL = 'https://raw.githubusercontent.com/cpfair/quran-tajweed/master/output/tajweed.hafs.uthmani-pause-sajdah.json'
UTHMANI_URL = 'https://github.com/cpfair/quran-tajweed/files/7281388/quran-uthmani.txt'

# Display groups, in the order of TAJWEED_GROUPS in src/services/tajweed.ts
GROUPS = ['gunne', 'ihfa', 'iklab', 'idgam', 'kalkale', 'med', 'uzunMed', 'silent']
RULE_GROUPS = {
    'ghunnah': 'gunne',              # nûn / mîm with shadda
    'idghaam_ghunnah': 'gunne',      # idğâm-ı maal-gunne
    'idghaam_shafawi': 'gunne',      # idğâm-ı şefevî (mîm into mîm, with gunne)
    'ikhfa': 'ihfa',
    'ikhfa_shafawi': 'ihfa',
    'iqlab': 'iklab',
    'idghaam_no_ghunnah': 'idgam',   # idğâm-ı bilâ gunne
    'idghaam_mutajanisayn': 'idgam',
    'idghaam_mutaqaribayn': 'idgam',
    'qalqalah': 'kalkale',
    'madd_2': 'med',                 # med-i tabîî
    'madd_246': 'uzunMed',           # med-i ârız
    'madd_muttasil': 'uzunMed',
    'madd_munfasil': 'uzunMed',
    'madd_6': 'uzunMed',             # med-i lâzım
    'silent': 'silent',
    'hamzat_wasl': 'silent',
    'lam_shamsiyyah': 'silent',
}
# Rule letters, to count mapped spans that land on an unexpected letter (a sign of a bad alignment)
EXPECTED_LETTERS = {
    'qalqalah': set('قطبجد'),
    'ghunnah': set('نم'),
    'lam_shamsiyyah': set('ل'),
    'hamzat_wasl': set('ا'),
    'iqlab': set('نب'),
}

# Letters that stand for the same sound in both spellings
NORMALIZE = {
    'ٱ': 'ا', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا',  # alif wasla, hamza and madda alifs
    'ى': 'ي', 'ئ': 'ي', 'ؤ': 'و',  # alif maksura, yeh / waw hamza seats
    'ٰ': 'ا',  # superscript (dagger) alef: a full alif in the other spelling, or the same mark
    'ۥ': 'و',  # small waw (silah)
    'ۦ': 'ي',  # small yeh (silah)
}
# Marks that count as letters for the alignment. The subscript alef (the Turkish long i, U+0656) isn't one:
# it sits on the letter before the yeh it lengthens, which would then take the yeh's place.
PSEUDO_LETTERS = {'ٰ', 'ۥ', 'ۦ'}
VOWELS = {'َ', 'ُ', 'ِ'}  # fatha, damma, kasra
FALLBACK_REACH = 2  # how many letters away an unaligned annotated letter may borrow its neighbour's place


def is_base(ch):
    """A letter that starts a cluster (the letter plus the marks drawn on it)."""
    return unicodedata.category(ch) == 'Lo' or ch in ('\u06E5', '\u06E6')


def tokenize(text):
    """The letters used for the alignment: [(normalized letter, index in text, index of its cluster's base)].
    Also returns, for every character, the token it belongs to (marks belong to the letter before them;
    spaces to none)."""
    tokens = []
    owner = [None] * len(text)
    base = None
    for i, ch in enumerate(text):
        if ch.isspace():
            base = None
            continue
        if is_base(ch) or ch in PSEUDO_LETTERS:
            if is_base(ch) and ch not in PSEUDO_LETTERS:
                base = i
            tokens.append((NORMALIZE.get(ch, ch), i, base if base is not None else i))
        if tokens and (base is not None or ch in PSEUDO_LETTERS):
            owner[i] = len(tokens) - 1
    return tokens, owner


def cluster_ranges(text):
    """For each character index of a cluster base: [start, end) of the cluster (the base, its marks and
    any tatweel)."""
    ranges = {}
    start = None
    for i, ch in enumerate(text):
        if ch.isspace():
            if start is not None:
                ranges[start] = (start, i)
            start = None
        elif is_base(ch) and ch not in PSEUDO_LETTERS:
            if start is not None:
                ranges[start] = (start, i)
            start = i
    if start is not None:
        ranges[start] = (start, len(text))
    return ranges


def word_ids(text, tokens):
    """The word (space-separated) each token is in."""
    ids, word, prev = [], 0, 0
    for _, index, _ in tokens:
        if any(c.isspace() for c in text[prev:index]):
            word += 1
        ids.append(word)
        prev = index
    return ids


def align(src_tokens, dst_tokens):
    """Source token index → destination token index, for the letters the two spellings share."""
    a = [t[0] for t in src_tokens]
    b = [t[0] for t in dst_tokens]
    mapping = {}
    for block in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for k in range(block.size):
            mapping[block.a + k] = block.b + k
    return mapping


def map_verse(src, annotations, dst, stats):
    src_tokens, src_owner = tokenize(src)
    dst_tokens, _ = tokenize(dst)
    dst_clusters = cluster_ranges(dst)
    src_words = word_ids(src, src_tokens)
    mapping = align(src_tokens, dst_tokens)
    stats['letters'] += len(src_tokens)
    stats['letters_aligned'] += len(mapping)

    def place(token):
        """Destination token for a source token: its aligned letter, or the nearest aligned neighbour in
        the same word (a dagger alef, small waw... that the other spelling writes differently)."""
        if token in mapping:
            return mapping[token], False
        for distance in range(1, FALLBACK_REACH + 1):
            for near in (token - distance, token + distance):
                if 0 <= near < len(src_tokens) and src_words[near] == src_words[token] and near in mapping:
                    return mapping[near], True
        return None, False

    spans = []
    for ann in annotations:
        rule = ann['rule']
        tokens = sorted({src_owner[i] for i in range(ann['start'], ann['end']) if src_owner[i] is not None})
        placed, fallback = [], False
        for token in tokens:
            target, borrowed = place(token)
            if target is not None:
                placed.append(target)
                fallback |= borrowed
        if not placed:
            stats['dropped'] += 1
            stats['dropped_by_rule'][rule] += 1
            continue
        clusters = [dst_clusters.get(dst_tokens[t][2], (dst_tokens[t][1], dst_tokens[t][1] + 1)) for t in placed]
        start = min(c[0] for c in clusters)
        end = max(c[1] for c in clusters)
        letters = {dst[dst_tokens[t][1]] for t in placed}
        if rule == 'hamzat_wasl' and any(c in VOWELS for c in dst[start:end]):
            # The app's spelling gives this alif a vowel (the verse or a pause starts with it): it is read
            stats['wasl_read'] += 1
            continue
        stats['mapped'] += 1
        if fallback:
            stats['mapped_fallback'] += 1
        expected = EXPECTED_LETTERS.get(rule)
        if expected and not {NORMALIZE.get(c, c) for c in letters} & expected:
            stats['suspicious'][rule] += 1
        spans.append((start, end, GROUPS.index(RULE_GROUPS[rule])))
    return paint(spans, len(dst))


def paint(spans, length):
    """Overlapping spans → non-overlapping runs; a shorter span wins over the longer one it sits in
    (a gunne inside an idğâm that reaches into the next word, a med inside a wider span...)."""
    colors = [None] * length
    for start, end, group in sorted(spans, key=lambda s: s[0] - s[1]):
        for i in range(start, end):
            colors[i] = group
    runs = []
    for i, group in enumerate(colors):
        if group is None:
            continue
        if runs and runs[-1][1] == i and runs[-1][2] == group:
            runs[-1][1] = i + 1
        else:
            runs.append([i, i + 1, group])
    return runs


def fetch(url, cache_dir):
    path = os.path.join(cache_dir, url.rsplit('/', 1)[-1])
    if not os.path.exists(path):
        print(f'Downloading {url}')
        urllib.request.urlretrieve(url, path)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--verses', default=os.path.join(ROOT, 'public', 'allVerses.json'))
    parser.add_argument('--tajweed', help='tajweed.hafs.uthmani-pause-sajdah.json (downloaded if omitted)')
    parser.add_argument('--uthmani', help='quran-uthmani.txt (downloaded if omitted)')
    parser.add_argument('--out', default=os.path.join(ROOT, 'public', 'tajweed.json'))
    parser.add_argument('--show', default='1:1,1:2,1:7,2:2,2:255,112:1,112:2,112:3,112:4',
                        help='verses whose colored segments are printed for a spot check')
    args = parser.parse_args()

    cache_dir = tempfile.mkdtemp(prefix='tajweed-')
    tajweed_path = args.tajweed or fetch(TAJWEED_URL, cache_dir)
    uthmani_path = args.uthmani or fetch(UTHMANI_URL, cache_dir)

    with open(args.verses, encoding='utf-8') as f:
        verses = {(v['surah_number'], v['verse_number']): v['arabic_text'] for v in json.load(f).values()}
    uthmani = {}
    with open(uthmani_path, encoding='utf-8') as f:
        for line in f:
            parts = line.rstrip('\n').split('|')
            if len(parts) == 3:
                uthmani[(int(parts[0]), int(parts[1]))] = parts[2]
    with open(tajweed_path, encoding='utf-8') as f:
        tajweed = json.load(f)

    stats = collections.Counter()
    stats['dropped_by_rule'] = collections.Counter()
    stats['suspicious'] = collections.Counter()
    out = {}
    verses_clean = 0
    for entry in tajweed:
        key = (entry['surah'], entry['ayah'])
        if key not in verses or key not in uthmani:
            stats['verse_missing'] += 1
            continue
        src = uthmani[key]
        annotations = entry['annotations']
        stats['annotations'] += len(annotations)
        # Tanzil puts the basmala in front of every surah's first verse; the app's verse doesn't have it
        basmala = uthmani[(1, 1)] + ' '
        if key[1] == 1 and key[0] not in (1, 9) and src.startswith(basmala):
            cut = len(basmala)
            stats['basmala'] += sum(1 for a in annotations if a['start'] < cut)
            src = src[cut:]
            annotations = [{**a, 'start': a['start'] - cut, 'end': a['end'] - cut} for a in annotations if a['start'] >= cut]
        dropped_before = stats['dropped']
        runs = map_verse(src, annotations, verses[key], stats)
        if stats['dropped'] == dropped_before:
            verses_clean += 1
        if runs:
            out[f'{key[0]}:{key[1]}'] = runs

    with open(args.out, 'w', encoding='utf-8') as f:
        json.dump(out, f, separators=(',', ':'), ensure_ascii=False)

    considered = stats['annotations'] - stats['basmala'] - stats['wasl_read']
    print(f"Verses: {len(out)} with spans, {verses_clean}/{len(tajweed)} with every annotation mapped, "
          f"{stats['verse_missing']} missing")
    print(f"Letters aligned: {stats['letters_aligned']}/{stats['letters']} "
          f"({100 * stats['letters_aligned'] / max(stats['letters'], 1):.2f}%)")
    print(f"Annotations: {stats['annotations']} total, {stats['basmala']} in the basmala prefix (skipped), "
          f"{stats['wasl_read']} hamzat wasl the app's spelling reads (skipped)")
    print(f"  mapped {stats['mapped']}/{considered} ({100 * stats['mapped'] / max(considered, 1):.2f}%), "
          f"{stats['mapped_fallback']} of them through a neighbouring letter; dropped {stats['dropped']}")
    if stats['dropped_by_rule']:
        print(f"  dropped by rule: {dict(stats['dropped_by_rule'].most_common())}")
    print(f"  mapped onto an unexpected letter (rules with a known letter): "
          f"{dict(stats['suspicious'].most_common()) or 'none'}")
    print(f"Wrote {args.out} ({os.path.getsize(args.out) / 1024:.0f} KB)")

    for ref in filter(None, args.show.split(',')):
        surah, ayah = map(int, ref.split(':'))
        text = verses.get((surah, ayah), '')
        print(f'\n{ref}  {text}')
        for start, end, group in out.get(ref, []):
            print(f'  {GROUPS[group]:8} {text[start:end]}')


if __name__ == '__main__':
    sys.exit(main())
