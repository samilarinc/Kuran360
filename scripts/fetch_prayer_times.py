#!/usr/bin/env python3
"""
Collects a year of prayer times for every place in src/data/locations.json from Diyanet's yearly tables
(namazvakitleri.diyanet.gov.tr) and writes the files the app reads from the server.

    scripts/fetch_prayer_times.py 2027 builds/ezan_2027 [--compare DIR]

--compare checks the days both sources have against another folder of these files (the year on the server now), which
also proves that each id is still the same place. Finished files are skipped, so a stopped run can be started again.
"""
import argparse
import datetime as dt
import html
import json
import re
import sys
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
URL = "https://namazvakitleri.diyanet.gov.tr/tr-TR/{}"
# Places Diyanet has given a new id; the app keeps the old one, which saved locations point to.
# 9515 was central Hatay and is Arsuz now
DIYANET_IDS = {"9515": "20089"}
MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]
TIMES = ["imsak", "gunes", "ogle", "ikindi", "aksam", "yatsi"]
WORKERS = 2
DELAY = 0.5
MAX_FAILURES = 10

stop = threading.Event()


def parse_days(page: str) -> dict[dt.date, dict]:
    # The coming days are in the monthly table, the year in the yearly one; both have the same eight columns
    days = {}
    for row in re.findall(r"<tr>(.*?)</tr>", page, re.S):
        cells = [html.unescape(c).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
        if len(cells) != 8:
            continue
        day, month, year = cells[0].split()[:3]
        days[dt.date(int(year), MONTHS.index(month) + 1, int(day))] = {
            "miladi": cells[0], "hicri": cells[1], **dict(zip(TIMES, cells[2:])),
        }
    return days


def year_rows(days: dict[dt.date, dict], year: int) -> list[dict]:
    first = dt.date(year, 1, 1)
    length = (dt.date(year + 1, 1, 1) - first).days
    rows = []
    for index in range(length):
        date = first + dt.timedelta(days=index)
        if date not in days:
            raise ValueError(f"no row for {date}")
        row = days[date]
        if not all(re.fullmatch(r"\d\d:\d\d", row[t]) for t in TIMES):
            raise ValueError(f"bad time on {date}: {row}")
        # In northern summers yatsı falls after midnight
        times = [row[t] for t in TIMES]
        if times[:5] != sorted(times[:5]) or (times[5] < times[4] and times[5] > "03:00"):
            raise ValueError(f"times out of order on {date}: {times}")
        rows.append({"date_index": index + 1, **row})
    return rows


def compare(days: dict[dt.date, dict], path: Path) -> tuple[int, list[str]]:
    by_date = {row["miladi"]: row for row in days.values()}
    same, different = 0, []
    for row in json.loads(path.read_text(encoding="utf-8")):
        now = by_date.get(row["miladi"])
        if not now:
            continue
        if all(row[k] == now[k] for k in ["hicri", *TIMES]):
            same += 1
        else:
            different.append(row["miladi"])
    return same, different


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("year", type=int)
    parser.add_argument("out", type=Path)
    parser.add_argument("--compare", type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    places = json.loads((ROOT / "src/data/locations.json").read_text(encoding="utf-8"))
    failures, mismatches = [], []
    lock = threading.Lock()

    def fetch(place: dict) -> None:
        target = args.out / place["fileName"]
        if stop.is_set() or target.exists():
            return
        try:
            request = urllib.request.Request(URL.format(DIYANET_IDS.get(place["id"], place["id"])), headers={"User-Agent": "prayer-times-fetcher/1.0"})
            with urllib.request.urlopen(request, timeout=30) as response:
                days = parse_days(response.read().decode("utf-8"))
            rows = year_rows(days, args.year)
            if args.compare:
                old = args.compare / place["fileName"]
                same, different = compare(days, old) if old.exists() else (0, [])
                if different or not same:
                    with lock:
                        mismatches.append(f"{place['fileName']}: {same} same, different: {different[:4] or '-'}")
            partial = target.with_suffix(".part")
            partial.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
            partial.rename(target)
        except Exception as error:
            with lock:
                failures.append(f"{place['fileName']}: {error}")
                if len(failures) >= MAX_FAILURES:
                    stop.set()
        time.sleep(DELAY)

    with ThreadPoolExecutor(WORKERS) as pool:
        list(pool.map(fetch, places))

    done = sum((args.out / p["fileName"]).exists() for p in places)
    print(f"{done}/{len(places)} files in {args.out}")
    if stop.is_set():
        print("Stopped: too many failures, the site may be refusing requests")
    for title, lines in (("Failed", failures), ("Differs from --compare", mismatches)):
        if lines:
            print(f"{title} ({len(lines)}):", *lines[:30], sep="\n  ")
    return 0 if done == len(places) else 1


if __name__ == "__main__":
    sys.exit(main())
