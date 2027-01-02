#!/usr/bin/env python3
"""
Writes src/data/timeZones.json, the clocks the prayer time calculation uses, from this computer's time zone database.

    scripts/build_time_zones.py [output]

Run it again when a country changes its clocks (the database's version is in the file). Covers FIRST to LAST; after
LAST the last offset stays, so it has to be built again long before that.
"""
import json
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
DATABASE = Path("/usr/share/zoneinfo")
FIRST, LAST = 2021, 2045


def names() -> list[str]:
    """Zones and links: phones still report names that were replaced long ago, such as Asia/Calcutta"""
    rows = [line.split() for line in (DATABASE / "tzdata.zi").read_text(encoding="utf-8").splitlines()]
    found = {row[1] for row in rows if row and row[0] == "Z"} | {row[2] for row in rows if row and row[0] == "L"}
    return sorted(found - {"Factory"})


def offset(zone: ZoneInfo, minute: int) -> int:
    seconds = datetime.fromtimestamp(minute * 60, timezone.utc).astimezone(zone).utcoffset().total_seconds()
    assert seconds % 60 == 0, (zone, minute)
    return int(seconds // 60)


def clock(name: str) -> tuple[int, tuple[int, ...]]:
    zone = ZoneInfo(name)
    start = int(datetime(FIRST, 1, 1, tzinfo=timezone.utc).timestamp()) // 60
    end = int(datetime(LAST + 1, 1, 1, tzinfo=timezone.utc).timestamp()) // 60
    first = now = offset(zone, start)
    changes, before = [], 0
    # No clock changes twice within a day
    for day in range(start, end, 1440):
        if offset(zone, day + 1440) == now:
            continue
        low, high = day, day + 1440
        while high - low > 1:
            middle = (low + high) // 2
            low, high = (middle, high) if offset(zone, middle) == now else (low, middle)
        now = offset(zone, high)
        changes += [high - before, now]
        before = high
    return first, tuple(changes)


def main() -> None:
    groups = defaultdict(list)
    for name in names():
        groups[clock(name)].append(name)
    version = re.match(r"# version (\S+)", (DATABASE / "tzdata.zi").read_text(encoding="utf-8"))[1]
    rows = [{"zones": " ".join(zones), "offset": first, **({"changes": list(changes)} if changes else {})}
            for (first, changes), zones in sorted(groups.items(), key=lambda item: item[1])]
    output = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "src/data/timeZones.json"
    body = ",\n".join(json.dumps(row, separators=(",", ":")) for row in rows)
    output.write_text(f'{{"version":"{version}","first":{FIRST},"last":{LAST},"groups":[\n{body}\n]}}\n', encoding="utf-8")
    print(f"{version}: {sum(map(len, groups.values()))} zones, {len(rows)} clocks, {output.stat().st_size} bytes")


if __name__ == "__main__":
    main()
