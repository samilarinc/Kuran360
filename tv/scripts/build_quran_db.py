#!/usr/bin/env python3
"""Builds tv/assets/quran.db, the verse database bundled into the TV app.

Same schema as the phone app's quran.db (src/services/sqliteService.ts) so the shared loader reads it as is,
but with only a few translations: the full data is 87 MB, this is ~14 MB and needs no download or JSON parsing.
Run again whenever public/allVerses.json changes (and bump CURRENT_VERSION in src/data/quranData.ts).
"""
import json
import os
import re
import sqlite3

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SOURCE = os.path.join(ROOT, 'public', 'allVerses.json')
TARGET = os.path.join(ROOT, 'tv', 'assets', 'quran.db')
# convertToAppFormat in quranData.ts falls back through these in this order
TRANSLATIONS = ['Diyanet İşleri Meali (Yeni)', 'Elmalılı Hamdi Yazır Meali', 'Süleyman Ateş Meali']

version = re.search(r"CURRENT_VERSION = '([^']+)'", open(os.path.join(ROOT, 'src', 'data', 'quranData.ts'), encoding='utf8').read()).group(1)
data = json.load(open(SOURCE, encoding='utf8'))
verses = data if isinstance(data, list) else list(data.values())

if os.path.exists(TARGET):
    os.remove(TARGET)
db = sqlite3.connect(TARGET)
db.execute("""CREATE TABLE verses (
  surah_number INTEGER NOT NULL, verse_number INTEGER NOT NULL, url TEXT, arabic_text TEXT NOT NULL,
  transliteration TEXT, word_translations TEXT, translations TEXT, PRIMARY KEY (surah_number, verse_number))""")
db.execute("CREATE INDEX idx_surah_number ON verses(surah_number)")
db.execute("CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT)")
for v in verses:
    translations = {k: v['translations'][k] for k in TRANSLATIONS if k in v['translations']}
    db.execute("INSERT INTO verses VALUES (?,?,?,?,?,?,?)", (
        v['surah_number'], v['verse_number'], v.get('url'), v['arabic_text'], v.get('transliteration', ''),
        json.dumps(v.get('word_translations', []), ensure_ascii=False), json.dumps(translations, ensure_ascii=False)))
db.execute("INSERT INTO metadata VALUES ('data_version', ?)", (version,))
db.commit()
db.execute("VACUUM")
db.close()
print(f"{len(verses)} verses, data_version {version}, {os.path.getsize(TARGET) / 1e6:.1f} MB -> {TARGET}")
