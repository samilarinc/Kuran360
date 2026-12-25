#!/usr/bin/env python3
"""Fetches the cheapest flight of every day between Türkiye and Jeddah / Medina (SerpApi, Google Flights Calendar)
into one file per home airport, read by the app from kuran360.com/flights/.

An airport takes 4 searches: there and back, for both holy cities. A free account has 250 a month, so two servers with
an account each keep two airports fresh every day, and step in for the other's when they have been left behind.

  crontab: 15 3 * * * ~/flight-prices/fetch_flights.py >> ~/flight-prices/fetch.log 2>&1
  --check   says what would be fetched, without searching

Settings, in ~/.serpapi.env:
  SERPAPI_KEY=...
  FLIGHT_AIRPORTS=esb,ist             the airports this server fetches every day
  FLIGHT_OUT=~/quran/flights,~/quran-dev/flights
  FLIGHT_PUSH=user@host:quran/flights/   for the server that doesn't host the site (rsync over ssh)
"""
import json
import os
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

AIRPORTS = ['esb', 'ist', 'saw', 'asr']
HOLY = ['jed', 'med']
# Few or no direct flights: connections count too
WITH_STOPS = {'asr'}
# The API's longest range is 200 days
DAYS = 199
# A little under a day, so a run that starts early isn't skipped
OWN_AGE = timedelta(hours=20)
# The other server's airports are taken over after missing two days
OTHER_AGE = timedelta(hours=60)
SITE = 'https://kuran360.com/flights'


def settings():
    values = dict(os.environ)
    path = Path.home() / '.serpapi.env'
    if path.exists():
        for line in path.read_text().splitlines():
            key, sep, value = line.partition('=')
            if sep and not key.strip().startswith('#'):
                values[key.strip()] = value.strip().strip('\'"')
    return values


def get_json(url):
    with urlopen(Request(url, headers={'User-Agent': 'flight-prices'}), timeout=90) as response:
        return json.load(response)


def searches_left(key):
    return get_json(f'https://serpapi.com/account.json?{urlencode({"api_key": key})}').get('total_searches_left', 0)


def search(key, origin, destination, stops):
    """{date: price} of the days with a flight."""
    start = date.today() + timedelta(days=1)
    query = {
        'engine': 'google_flights_calendar', 'api_key': key, 'type': 2, 'currency': 'TRY', 'hl': 'tr', 'gl': 'tr',
        'departure_id': origin.upper(), 'arrival_id': destination.upper(), 'outbound_date': start.isoformat(),
        'date_range_start': start.isoformat(), 'date_range_end': (start + timedelta(days=DAYS)).isoformat(),
    }
    if not stops:
        query['stops'] = 1
    data = get_json(f'https://serpapi.com/search.json?{urlencode(query)}')
    if 'error' in data:
        # A route nobody flies is an answer, not a failure
        if "hasn't returned any results" in data['error']:
            return {}
        raise RuntimeError(data['error'])
    currency = data.get('search_parameters', {}).get('currency')
    if currency != 'TRY':
        raise RuntimeError(f'Prices came in {currency}')
    return {day['outbound_date']: day['price'] for day in data.get('prices', []) if day.get('price')}


def published(airport):
    try:
        return get_json(f'{SITE}/{airport}.json')
    except (HTTPError, ValueError):
        return None


def age(data):
    if not data:
        return timedelta.max
    return datetime.now(timezone.utc) - datetime.fromisoformat(data['updated'])


def main():
    config = settings()
    key = config.get('SERPAPI_KEY')
    if not key:
        sys.exit('SERPAPI_KEY is missing in ~/.serpapi.env')
    own = [code.strip().lower() for code in config.get('FLIGHT_AIRPORTS', ','.join(AIRPORTS)).split(',')]
    outputs = [Path(path.strip()).expanduser() for path in config.get('FLIGHT_OUT', '~/flight-prices/out').split(',')]
    say = lambda text: print(datetime.now().isoformat(timespec='seconds'), text, flush=True)

    current = {airport: published(airport) for airport in AIRPORTS}
    due = [a for a in own if age(current.get(a)) > OWN_AGE]
    due += [a for a in AIRPORTS if a not in own and age(current[a]) > OTHER_AGE]
    left = searches_left(key)
    say(f'{left} searches left, due: {", ".join(due) or "none"}')
    if '--check' in sys.argv:
        return

    failed = False
    for airport in due:
        if left < 2 * len(HOLY):
            say(f'{airport}: skipped, not enough searches left')
            failed = True
            continue
        stops = airport in WITH_STOPS
        try:
            data = {'updated': datetime.now(timezone.utc).isoformat(timespec='seconds'), 'currency': 'TRY', 'direct': not stops}
            data['out'] = {city: search(key, airport, city, stops) for city in HOLY}
            data['back'] = {city: search(key, city, airport, stops) for city in HOLY}
        except Exception as error:  # the published file stays as it is
            # An HTTP error's text would hold the address, and with it the key
            say(f'{airport}: ERROR {f"HTTP {error.code}" if isinstance(error, HTTPError) else error}')
            failed = True
            left = searches_left(key)
            continue
        left -= 2 * len(HOLY)
        if not any(data['out'].values()) and current.get(airport):
            say(f'{airport}: ERROR no prices at all, keeping the old ones')
            failed = True
            continue
        for folder in outputs:
            folder.mkdir(parents=True, exist_ok=True)
            part = folder / f'{airport}.json.part'
            part.write_text(json.dumps(data, separators=(',', ':')))
            part.replace(folder / f'{airport}.json')
        if config.get('FLIGHT_PUSH'):
            files = [str(outputs[0] / f'{airport}.json')]
            for target in config['FLIGHT_PUSH'].split(','):
                subprocess.run(['rsync', '-az', *files, target.strip()], check=True, timeout=60)
        say(f'{airport}: ' + ', '.join(f'{way} {city} {len(days)} days' for way in ('out', 'back') for city, days in data[way].items()))
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
