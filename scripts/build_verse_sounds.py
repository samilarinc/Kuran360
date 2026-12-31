"""Writes public/phonemes/verses.json: how every verse sounds, for finding verses with the speech model that hears sounds,
and public/phonemes/surahs.json: all the surah files in one, which phones download with that model.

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


def write(name: str, data: list) -> None:
    (FOLDER / name).write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


surahs = [json.loads((FOLDER / f'{surah}.json').read_text(encoding='utf-8')) for surah in range(1, 115)]
write('surahs.json', surahs)
write('verses.json', [[verse_sounds(verse['sounds']) for verse in surah['verses']] for surah in surahs])
