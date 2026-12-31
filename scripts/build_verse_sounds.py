"""Writes public/phonemes/verses.json: how every verse sounds, for finding verses with the speech model that hears sounds.

One list per surah, taken from public/phonemes/{surah}.json: every word joined to the next one, the last one stopped on.
"""
import json
from pathlib import Path

FOLDER = Path(__file__).resolve().parent.parent / 'public' / 'phonemes'


def stopped(forms: str) -> str:
    joined, *others = forms.split('|')
    # The other forms that begin alike differ in how they end
    return next((form for form in others if form[:1] == joined[:1]), joined)


def verse_sounds(words: list[str]) -> str:
    return ''.join([word.split('|')[0] for word in words[:-1]] + [stopped(words[-1])])


surahs = [
    [verse_sounds(verse['sounds']) for verse in json.loads((FOLDER / f'{surah}.json').read_text(encoding='utf-8'))['verses']]
    for surah in range(1, 115)
]
(FOLDER / 'verses.json').write_text(json.dumps(surahs, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
