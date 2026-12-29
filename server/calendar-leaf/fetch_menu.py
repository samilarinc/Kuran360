#!/usr/bin/env python3
"""Writes Sahan's daily menus of the coming days for the calendar leaf widget: {"days": {"2026-12-29": [{slot, id, title}]}}.

Sahan has no menu endpoint: its app works the menu out from the date and the published recipes (src/utils/menu.ts there).
pick_menu does the same here, so the leaf and Sahan show the same dishes; change them together.

  crontab: 20 21 * * * cd ~/calendar-leaf && { ./fetch_menu.py; nice -n 19 ./draw_leaves.py ~/quran/leaf; } >> menu.log 2>&1     (just after midnight in Türkiye)

The address and the public (anon) key come from ~/supabase-keepalive/env-sahan: SUPABASE_URL, SUPABASE_ANON_KEY.
When Sahan can't be reached the menus come from the recipes of the last good run.
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen

ENV = Path.home() / 'supabase-keepalive' / 'env-sahan'
FOLDER = Path(__file__).resolve().parent
RECIPES = FOLDER / 'recipes.json'
MENU = FOLDER / 'menu.json'
DAYS = 31
TURKEY = timezone(timedelta(hours=3))
FIELDS = 'id:data->>id,title:data->>title,categories:data->categories,placeholder:data->placeholder'

# MENU_SLOTS in Sahan
SLOTS = [
    ('corba', ['corba']),
    ('ana_yemek', ['ana_yemek']),
    ('yan_yemek', ['yan_yemek']),
    ('salata', ['salata', 'meze']),
    ('tatli', ['tatli']),
]


def hash53(text):
    """cyrb53 as in Sahan, on the UTF-16 units JavaScript sees."""
    mask = 0xFFFFFFFF
    h1, h2 = 0xDEADBEEF, 0x41C6CE57
    units = text.encode('utf-16-le')
    for i in range(0, len(units), 2):
        c = units[i] | units[i + 1] << 8
        h1 = (h1 ^ c) * 2654435761 & mask
        h2 = (h2 ^ c) * 1597334677 & mask
    # The second line uses the first one's new h1, as in the original
    h1 = ((h1 ^ h1 >> 16) * 2246822507 & mask) ^ ((h2 ^ h2 >> 13) * 3266489909 & mask)
    h2 = ((h2 ^ h2 >> 16) * 2246822507 & mask) ^ ((h1 ^ h1 >> 13) * 3266489909 & mask)
    return 4294967296 * (2097151 & h2) + h1


def fits(recipe, slot, courses):
    if recipe.get('placeholder'):
        return False
    categories = recipe['categories']
    if not set(courses) & set(categories['course']):
        return False
    return slot == 'tatli' or 'ogle_aksam' in categories['meal']


def pick_menu(recipes, day):
    menu, taken = [], set()
    for slot, courses in SLOTS:
        candidates = [r for r in recipes if r['id'] not in taken and fits(r, slot, courses)]
        if not candidates:
            continue
        best = min(candidates, key=lambda r: hash53(f'{day}:{slot}:{r["id"]}'))
        taken.add(best['id'])
        menu.append({'slot': slot, 'id': best['id'], 'title': best['title']})
    return menu


def fetch_recipes():
    env = dict(line.split('=', 1) for line in ENV.read_text().splitlines() if '=' in line)
    request = Request(f'{env["SUPABASE_URL"]}/rest/v1/published_recipes?select={FIELDS}',
                      headers={'apikey': env['SUPABASE_ANON_KEY'], 'User-Agent': 'calendar-leaf'})
    with urlopen(request, timeout=30) as response:
        recipes = json.load(response)
    if not recipes:
        raise RuntimeError('no recipes came back')
    return recipes


def save(path, data):
    part = path.with_suffix('.part')
    part.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    part.replace(path)


def main():
    say = lambda text: print(datetime.now().isoformat(timespec='seconds'), text, flush=True)
    failed = False
    try:
        recipes = fetch_recipes()
        save(RECIPES, recipes)
    except Exception as error:
        say(f'ERROR Sahan: {error}')
        failed = True
        if not RECIPES.exists():
            sys.exit(1)
        recipes = json.loads(RECIPES.read_text(encoding='utf-8'))
    today = datetime.now(TURKEY).date()
    days = [(today + timedelta(days=i)).isoformat() for i in range(DAYS)]
    save(MENU, {'days': {day: pick_menu(recipes, day) for day in days}})
    say(f'{len(recipes)} recipes{" (kept from the last run)" if failed else ""}, menus {days[0]} to {days[-1]}')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
