#!/usr/bin/env python3
"""Writes public/phonemes/{surah}.json: how every word of the surah sounds, for live recitation following.

A word sounds different when it is joined to its neighbours, stopped on or started from, so each has every form that
differs. Repeated signs (long vowels, doubled letters) are written once: the lengths aren't judged.

Needs: pip install quran-transcript==0.7.2 (MIT)
"""
import json
import re
from multiprocessing import Pool
from pathlib import Path

from quran_transcript import Aya, MoshafAttributes, quran_phonetizer

OUT = Path(__file__).resolve().parent.parent / 'public' / 'phonemes'
MOSHAF = MoshafAttributes(rewaya='hafs', madd_monfasel_len=4, madd_mottasel_len=4, madd_mottasel_waqf=4, madd_aared_len=4)
ISTIADHA = 'أَعُوذُ بِٱللَّهِ مِنَ ٱلشَّيْطَـٰنِ ٱلرَّجِيمِ'
# Neighbours to phonetize along with a word: its own sound only depends on the ones next to it
CONTEXT = 3


def word_sounds(words: list[str], surah: int) -> list[str]:
    text = ' '.join(words)
    output = quran_phonetizer(text, MOSHAF, sura_idx=surah)
    sounds, offset = [], 0
    for word in words:
        spans = [m.pos for m in output.mappings[offset:offset + len(word)] if m.pos[1] > m.pos[0]]
        sound = output.phonemes[spans[0][0]:spans[-1][1]] if spans else ''
        sounds.append(re.sub(r'(.)\1+', r'\1', sound.replace(' ', '')))
        offset += len(word) + 1
    return sounds


def word_forms(words: list[str], surah: int) -> list[str]:
    result = []
    for i in range(len(words)):
        before, after = words[max(0, i - CONTEXT):i], words[i + 1:i + 1 + CONTEXT]
        forms = [
            word_sounds(before + [words[i]] + after, surah)[len(before)],
            word_sounds(before + [words[i]], surah)[-1],
            word_sounds([words[i]] + after, surah)[0],
            word_sounds([words[i]], surah)[0],
        ]
        result.append('|'.join(dict.fromkeys(form for form in forms if form)))
    return result


def build(surah: int) -> tuple[int, int]:
    count = Aya(surah, 1).get().num_ayat_in_sura
    verses = [Aya(surah, verse).get().uthmani.split() for verse in range(1, count + 1)]
    forms = word_forms([word for verse in verses for word in verse], surah)
    basmala = [] if surah in (1, 9) else word_forms(Aya(1, 1).get().uthmani.split(), 1)
    data = {'intro': word_forms(ISTIADHA.split(), 0) + basmala, 'verses': []}
    offset = 0
    for verse in verses:
        data['verses'].append({'words': verse, 'sounds': forms[offset:offset + len(verse)]})
        offset += len(verse)
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    (OUT / f'{surah}.json').write_text(text, encoding='utf-8')
    return surah, sum(1 for form in forms if not form)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    with Pool() as pool:
        for surah, empty in pool.imap_unordered(build, range(1, 115)):
            if empty:
                print(f'Surah {surah}: {empty} words without sound')
