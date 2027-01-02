#!/usr/bin/env python3
"""
Builds the offline map pack of a region described in scripts/data/map_regions.json:

  <id>.pmtiles   vector tiles cut out of Protomaps' daily planet build, without what the app doesn't draw
  <id>.graph     the walking and driving network for src/utils/routing.ts
  <id>.places    hotels, gates, toilets, ... for search and for the map (JSON)
  <id>.json      manifest: versions, sizes, checksums, bounds, credits

Usage: build_map_pack.py <region> [--out DIR] [--cache DIR] [--only tiles,graph,places]
Needs numpy, shapely and Pillow. Downloads are kept in the cache folder; delete it to fetch fresh data.
"""
import argparse
import gzip
import hashlib
import heapq
import io
import json
import math
import re
import struct
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGIONS = ROOT / 'scripts' / 'data' / 'map_regions.json'
USER_AGENT = 'offline-map-builder/1.0'
OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
PLANET_LIST = 'https://build-metadata.protomaps.dev/builds.json'
PLANET = 'https://build.protomaps.com/'
HEIGHTS = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
HEIGHT_ZOOM = 13
LAT_METRES = 111_195
MAIN_ROADS = {k + s for k in ('motorway', 'trunk', 'primary', 'secondary') for s in ('', '_link')}


def download(url, data=None, headers=None, timeout=300):
    request = urllib.request.Request(url, data=data, headers={'User-Agent': USER_AGENT, **(headers or {})})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def in_box(box, lng, lat):
    return box[0] <= lng <= box[2] and box[1] <= lat <= box[3]


# ---------------------------------------------------------------- protobuf and PMTiles

def read_varint(buf, pos):
    value = shift = 0
    while True:
        byte = buf[pos]
        pos += 1
        value |= (byte & 0x7F) << shift
        if byte < 0x80:
            return value, pos
        shift += 7


def varint(value):
    out = bytearray()
    while value > 0x7F:
        out.append(value & 0x7F | 0x80)
        value >>= 7
    out.append(value)
    return bytes(out)


def zigzag(value):
    return varint(value << 1 if value >= 0 else (-value << 1) - 1)


def tile_id(z, x, y):
    total = (4 ** z - 1) // 3
    s = 1 << z >> 1
    d = 0
    while s:
        rx, ry = int(x & s > 0), int(y & s > 0)
        d += s * s * ((3 * rx) ^ ry)
        if not ry:
            if rx:
                x, y = (1 << z) - 1 - x, (1 << z) - 1 - y
            x, y = y, x
        s >>= 1
    return total + d


def read_directory(raw):
    buf = gzip.decompress(raw)
    count, pos = read_varint(buf, 0)
    columns = []
    for _ in range(4):
        column = []
        for _ in range(count):
            value, pos = read_varint(buf, pos)
            column.append(value)
        columns.append(column)
    deltas, runs, lengths, offsets = columns
    entries, current = [], 0
    for i in range(count):
        current += deltas[i]
        offset = entries[-1][2] + entries[-1][3] if offsets[i] == 0 and i else offsets[i] - 1
        entries.append((current, runs[i], offset, lengths[i]))
    return entries


def write_directory(entries):
    out, last = bytearray(varint(len(entries))), 0
    for entry in entries:
        out += varint(entry[0] - last)
        last = entry[0]
    out += b''.join(varint(e[1]) for e in entries)
    out += b''.join(varint(e[3]) for e in entries)
    for i, e in enumerate(entries):
        out += varint(0 if i and e[2] == entries[i - 1][2] + entries[i - 1][3] else e[2] + 1)
    return gzip.compress(bytes(out), 9, mtime=0)


def tiles_of(box, z):
    def xy(lng, lat):
        n = 1 << z
        return int((lng + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    x0, y1 = xy(box[0], box[1])
    x1, y0 = xy(box[2], box[3])
    return {(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)}


class Planet:
    """Reads single tiles out of the remote planet file with range requests."""

    def __init__(self, cache):
        builds = json.loads(download(PLANET_LIST))
        self.key = builds[-1]['key']
        self.cache = cache / f'planet-{self.key[:8]}'
        self.cache.mkdir(parents=True, exist_ok=True)
        self.fetched = 0
        head = self.range(0, 16384)
        self.root, root_len, _, _, self.leaves, _, self.data = struct.unpack_from('<7Q', head, 8)
        self.directories = {}
        self.top = read_directory(head[self.root:self.root + root_len])

    def range(self, offset, length):
        path = self.cache / f'{offset}-{length}'
        if not path.exists():
            body = download(PLANET + self.key, headers={'Range': f'bytes={offset}-{offset + length - 1}'})
            if len(body) != length:
                raise RuntimeError('the planet server ignored the range')
            self.fetched += length
            path.write_bytes(body)
        return path.read_bytes()

    def find(self, wanted):
        directory = self.top
        for _ in range(4):
            low, high = 0, len(directory) - 1
            while low < high:
                mid = (low + high + 1) // 2
                low, high = (mid, high) if directory[mid][0] <= wanted else (low, mid - 1)
            start, run, offset, length = directory[low]
            if run:
                return (offset, length) if start <= wanted < start + run else None
            if offset not in self.directories:
                self.directories[offset] = read_directory(self.range(self.leaves + offset, length))
            directory = self.directories[offset]
        return None

    def tiles(self, wanted):
        """{(z,x,y): bytes}, still gzipped; neighbours in the file are fetched together."""
        places = {t: p for t in wanted if (p := self.find(tile_id(*t)))}
        groups = []
        for offset, length in sorted(set(places.values())):
            if groups and offset - groups[-1][1] < 100_000 and offset + length - groups[-1][0] < 20_000_000:
                groups[-1][1] = max(groups[-1][1], offset + length)
            else:
                groups.append([offset, offset + length])
        blobs = {}
        for start, end in groups:
            blob = self.range(self.data + start, end - start)
            for offset, length in set(places.values()):
                if start <= offset < end:
                    blobs[offset] = blob[offset - start:offset - start + length]
        return {t: blobs[p[0]] for t, p in places.items()}


# ---------------------------------------------------------------- vector tiles

def fields(buf):
    pos = 0
    while pos < len(buf):
        key, pos = read_varint(buf, pos)
        wire = key & 7
        if wire == 0:
            value, pos = read_varint(buf, pos)
        elif wire == 2:
            size, pos = read_varint(buf, pos)
            value, pos = buf[pos:pos + size], pos + size
        else:
            size = 8 if wire == 1 else 4
            value, pos = buf[pos:pos + size], pos + size
        yield key >> 3, wire, value


def packed(buf):
    pos, out = 0, []
    while pos < len(buf):
        value, pos = read_varint(buf, pos)
        out.append(value)
    return out


def field(number, body):
    return varint(number << 3 | 2) + varint(len(body)) + body


def value_of(raw):
    for number, _, value in fields(raw):
        if number == 1:
            return value.decode()
        if number in (2, 3):
            return struct.unpack('<f' if number == 2 else '<d', value)[0]
        return (value >> 1) ^ -(value & 1) if number == 6 else bool(value) if number == 7 else value
    return None


def feature_tags(raw, keys, values):
    for number, _, value in fields(raw):
        if number == 2:
            ids = packed(value)
            return {keys[ids[i]]: values[ids[i + 1]] for i in range(0, len(ids), 2)}
    return {}


def write_layer(name, features):
    """features: [(type, geometry bytes, {tag: str|int})]"""
    keys, values, body = {}, {}, bytearray()
    for kind, geometry, tags in features:
        ids = b''.join(varint(keys.setdefault(k, len(keys))) + varint(values.setdefault(v, len(values))) for k, v in tags.items())
        body += field(2, (field(2, ids) if ids else b'') + varint(3 << 3) + varint(kind) + field(4, geometry))
    out = field(1, name.encode()) + bytes(body) + b''.join(field(3, k.encode()) for k in keys)
    for value in values:
        out += field(4, field(1, value.encode()) if isinstance(value, str) else varint(5 << 3) + varint(value))
    return field(3, out + varint(5 << 3) + varint(4096) + varint(15 << 3) + varint(2))


def is_latin(text):
    letters = [c for c in text if c.isalpha()]
    return bool(letters) and all(c < '\u0250' or '\u1e00' <= c < '\u1f00' for c in letters)


def names(tags, prefix='name'):
    """{'ar','en','tr'}: what there is, each only once; a name written in both alphabets is split."""
    name = (tags.get(prefix) or '').strip()
    arabic, latin = tags.get(prefix + ':ar', ''), tags.get(prefix + ':en') or tags.get('int_name') or ''
    words = name.split()
    mine = [w for w in words if any('\u0600' <= c < '\u0700' for c in w)]
    other = [w for w in words if w not in mine]
    if not arabic and mine:
        arabic = ' '.join(mine) if other and is_latin(' '.join(other)) else name
    if not latin and other and is_latin(' '.join(other)):
        latin = ' '.join(other).strip(' -–/|()')
    out = {'ar': arabic, 'en': latin}
    if not latin and not arabic and name:
        out['en'] = name
    turkish = tags.get(prefix + ':tr', '')
    if turkish and turkish != out['en']:
        out['tr'] = turkish
    return {k: v for k, v in out.items() if v}


LANDUSE = {'pedestrian': 'pedestrian', 'cemetery': 'cemetery', 'park': 'green', 'garden': 'green', 'grass': 'green', 'wood': 'green',
           'forest': 'green', 'meadow': 'green', 'recreation_ground': 'green', 'pitch': 'green', 'farmland': 'green', 'orchard': 'green',
           'hospital': 'hospital', 'school': 'school', 'university': 'school', 'college': 'school', 'aerodrome': 'airport',
           'runway': 'runway', 'taxiway': 'runway', 'airfield': 'airport', 'platform': 'pedestrian', 'military': 'closed'}


def slim_tile(raw, detail, pois, dry):
    """Only the layers, features and tags that are drawn; the point labels come from our own places."""
    layers = {}
    for number, _, layer in fields(raw):
        if number != 3:
            continue
        name, keys, values, features = '', [], [], []
        for n, _, value in fields(layer):
            if n == 1:
                name = value.decode()
            elif n == 2:
                features.append(value)
            elif n == 3:
                keys.append(value.decode())
            elif n == 4:
                values.append(value_of(value))
        if name not in ('earth', 'water', 'landuse', 'roads', 'buildings', 'places'):
            continue
        kept = []
        for feature in features:
            tags = feature_tags(feature, keys, values)
            shape = {n: v for n, _, v in fields(feature)}
            kind, out = tags.get('kind'), {}
            if name == 'landuse':
                if kind not in LANDUSE or detail == 'main':
                    continue
                out['kind'] = LANDUSE[kind]
            elif name == 'water':
                if shape[3] != 3:
                    continue
                # "dryRivers": a riverbed there is sand nearly all year, not water
                out['kind'] = 'wadi' if dry and kind in ('river', 'stream') else 'water'
            elif name == 'buildings':
                if kind == 'address' or detail == 'main':
                    continue
            elif name == 'roads':
                if detail == 'main' and kind not in ('highway', 'major_road', 'rail'):
                    continue
                out['kind'] = kind
                for key in ('kind_detail', 'is_tunnel', 'is_bridge', 'is_link'):
                    if tags.get(key):
                        out[key[3:] if key.startswith('is_') else key] = tags[key] if key == 'kind_detail' else 1
                out.update(names(tags))
                if tags.get('ref') or tags.get('shield_text'):
                    out['ref'] = str(tags.get('ref') or tags.get('shield_text'))
            elif name == 'places':
                out['kind'] = tags.get('kind_detail') or kind
                out.update(names(tags))
            kept.append((shape[3], shape[4], out))
        if kept:
            layers[name] = kept
    if pois:
        layers['pois'] = [(1, varint(9) + zigzag(x) + zigzag(y), tags) for x, y, tags in pois]
    return b''.join(write_layer(name, layers[name]) for name in layers)


def build_tiles(region, places, cache, out):
    planet = Planet(cache)
    low, high = region['zoom']
    detail = {}
    for area in region['areas']:
        for z in range(low, high + 1):
            for tile in tiles_of(area['box'], z):
                if detail.get(tile) != 'full':
                    detail[tile] = area['detail']
    source = planet.tiles(detail)

    pois = defaultdict(list)
    for index, place in enumerate(places):
        kind, lat, lng, label, extra = place
        first = POI_ZOOM.get(kind, 17)
        for z in range(max(13, min(first, high)), high + 1):
            n = 1 << z
            x, y = (lng + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
            tags = {'kind': kind, 'id': index, 'zoom': first, **label}
            tags.update({k: extra[k] for k in ('ref', 'sex', 'access') if k in extra})
            pois[(z, int(x), int(y))].append((int(x % 1 * 4096), int(y % 1 * 4096), tags))

    data, offsets, entries, sizes = bytearray(), {}, [], Counter()
    for tile in sorted(source, key=lambda t: tile_id(*t)):
        body = slim_tile(gzip.decompress(source[tile]), detail[tile], pois.get(tile), region.get('dryRivers'))
        if not body:
            continue
        if body not in offsets:
            packed_tile = gzip.compress(body, 9, mtime=0)
            offsets[body] = (len(data), len(packed_tile))
            data += packed_tile
            sizes[(tile[0], detail[tile])] += len(packed_tile)
        offset, length = offsets[body]
        number = tile_id(*tile)
        if entries and entries[-1][2] == offset and entries[-1][0] + entries[-1][1] == number:
            entries[-1][1] += 1
        else:
            entries.append([number, 1, offset, length])

    # Small packs fit in the root directory; the format allows it 16257 bytes, so bigger ones get leaves of 2000 entries
    root, leaves = write_directory(entries), b''
    if len(root) > 16_000:
        top = []
        for i in range(0, len(entries), 2000):
            leaf = write_directory(entries[i:i + 2000])
            top.append([entries[i][0], 0, len(leaves), len(leaf)])
            leaves += leaf
        root = write_directory(top)
    meta = gzip.compress(json.dumps({'name': region['id'], 'attribution': '© OpenStreetMap', 'planet': planet.key[:8]}).encode(), 9, mtime=0)
    box = bounds(region)
    at_meta = 127 + len(root)
    at_leaves = at_meta + len(meta)
    at_data = at_leaves + len(leaves)
    header = b'PMTiles\x03' + struct.pack('<11Q', 127, len(root), at_meta, len(meta), at_leaves, len(leaves), at_data, len(data),
                                            sum(e[1] for e in entries), len(entries), len(offsets))
    header += bytes([1, 2, 2, 1, low, high]) + struct.pack('<4i', *(round(v * 1e7) for v in box)) + bytes([13])
    header += struct.pack('<2i', round(region['holy'][0][1] * 1e7), round(region['holy'][0][0] * 1e7))
    (out / f"{region['id']}.pmtiles").write_bytes(header + root + meta + leaves + data)
    print('tiles', len(source), 'from planet', planet.key, 'downloaded', planet.fetched)
    for key in sorted(sizes):
        print('  zoom', *key, f'{sizes[key] / 1e6:.2f} MB')
    return planet.key[:8]


def bounds(region):
    boxes = [a['box'] for a in region['areas']]
    return [min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)]


# ---------------------------------------------------------------- OpenStreetMap through Overpass

def overpass(query, cache):
    path = cache / f'osm-{hashlib.sha1(query.encode()).hexdigest()[:12]}.json'
    if not path.exists():
        body = None
        for server in OVERPASS * 2:
            try:
                body = download(server, urllib.parse.urlencode({'data': query}).encode())
                if 'remark' not in json.loads(body):
                    break
            except (OSError, ValueError) as error:
                print('  ', server, error, file=sys.stderr)
            body = None
            time.sleep(10)
        if body is None:
            raise RuntimeError('Overpass did not answer')
        path.write_bytes(body)
        time.sleep(2)
    return json.loads(path.read_bytes())


def osm_box(box):
    return f'{box[1]},{box[0]},{box[3]},{box[2]}'


def load_roads(region, cache):
    nodes, ways, relations, stamp = {}, {}, {}, ''
    for area in region['areas']:
        box = osm_box(area['box'])
        if area['detail'] == 'full':
            query = f'(way[highway]({box});relation[type=restriction]({box});relation[highway][type=multipolygon]({box}););'
        else:
            query = f'(way[highway~"^({"|".join(sorted(MAIN_ROADS))})$"]({box});relation[type=restriction]({box}););'
        data = overpass(f'[out:json][timeout:240];{query}(._;>;);out body qt;', cache)
        stamp = max(stamp, data['osm3s']['timestamp_osm_base'])
        for element in data['elements']:
            {'node': nodes, 'way': ways, 'relation': relations}[element['type']][element['id']] = element
    main_only = [a['box'] for a in region['areas'] if a['detail'] == 'main']
    full = [a['box'] for a in region['areas'] if a['detail'] == 'full']
    # Restrictions bring their ways with them: in the main-road areas a side street could slip in that way
    for key in [k for k, w in ways.items() if w.get('tags', {}).get('highway') not in MAIN_ROADS]:
        points = [nodes[n] for n in ways[key]['nodes'] if n in nodes]
        if main_only and not any(in_box(b, p['lon'], p['lat']) for b in full for p in points):
            del ways[key]
    return nodes, ways, relations, stamp


# ---------------------------------------------------------------- places

def place_kind(tags, near_holy):
    get = tags.get
    tourism, amenity = get('tourism'), get('amenity')
    if tourism in ('hotel', 'motel', 'hostel', 'guest_house', 'apartment', 'chalet'):
        return 'hotel'
    if amenity == 'toilets':
        return 'toilets'
    if amenity in ('water_point', 'drinking_water'):
        text = ' '.join(str(v) for v in tags.values()).lower()
        return 'wudu' if 'ablution' in text or 'وضوء' in text or 'abdest' in text else 'water'
    if near_holy and (get('name') or get('ref')):
        # Hotels around have numbered entrances too, without a ref and with a Latin name
        if get('historic') == 'city_gate' or get('barrier') == 'gate' or 'entrance' in tags and ('ref' in tags or 'باب' in get('name', '')):
            return 'gate'
    if amenity == 'place_of_worship' or get('building') == 'mosque':
        return 'mosque' if get('religion', 'muslim') == 'muslim' else None
    if get('railway') == 'station' or (get('public_transport') == 'station' and get('train') == 'yes'):
        return 'station'
    if get('aeroway') in ('terminal', 'aerodrome'):
        return 'airport'
    if get('highway') == 'elevator':
        return 'elevator'
    simple = {'hospital': 'hospital', 'clinic': 'clinic', 'doctors': 'clinic', 'pharmacy': 'pharmacy', 'police': 'police', 'parking': 'parking',
              'bus_station': 'bus', 'taxi': 'taxi', 'bank': 'bank', 'atm': 'atm', 'bureau_de_change': 'exchange', 'restaurant': 'food',
              'fast_food': 'food', 'food_court': 'food', 'cafe': 'cafe', 'library': 'library', 'post_office': 'post', 'fuel': 'fuel',
              'car_rental': 'car_rental', 'marketplace': 'market'}
    if amenity in simple:
        return simple[amenity]
    if get('healthcare'):
        return 'clinic'
    if tourism == 'camp_site':
        return 'camp'
    if tourism in ('museum', 'attraction') or get('historic') not in (None, 'event', 'battlefield', 'district'):
        return 'sight'
    if tourism == 'information':
        return 'info'
    if get('natural') in ('peak', 'cave_entrance'):
        return 'peak'
    if get('shop') in ('mall', 'supermarket', 'department_store'):
        return 'market'
    if get('shop') in ('convenience', 'bakery', 'clothes', 'hairdresser', 'mobile_phone', 'gift', 'perfumery', 'books', 'chemist', 'optician'):
        return 'shop'
    if get('place') in ('suburb', 'neighbourhood', 'quarter', 'locality', 'village', 'square'):
        return 'area'
    return None


POI_ZOOM = {'airport': 13, 'station': 13, 'peak': 14, 'sight': 15, 'hospital': 15, 'gate': 17, 'hotel': 16, 'mosque': 16, 'toilets': 17, 'bus': 16,
            'market': 16, 'museum': 15, 'elevator': 18, 'shop': 18, 'atm': 18, 'parking': 17, 'area': 99}
NAMELESS = {'toilets', 'wudu', 'water', 'pharmacy', 'police', 'atm', 'bank', 'hospital', 'clinic', 'taxi', 'bus', 'parking', 'elevator', 'exchange', 'fuel',
            'info', 'library'}


def build_places(region, cache):
    """[(kind, lat, lng, names, extra)], ordered by kind and place so that the file packs well"""
    keys = '^(tourism|amenity|shop|historic|healthcare|railway|aeroway|place|natural)$'
    found = {}
    for area in region['areas']:
        if area['detail'] != 'full':
            continue
        box = osm_box(area['box'])
        query = (f'(nwr[name][~"{keys}"~"."]({box});nwr[tourism]({box});nwr[amenity]({box});nwr[healthcare]({box});nwr[building=mosque][name]({box});'
                 f'nwr[entrance][~"^(name|ref)$"~"."]({box});nwr[barrier=gate][~"^(name|ref)$"~"."]({box});node[highway=elevator]({box});'
                 f'nwr[railway=station]({box}););')
        for element in overpass(f'[out:json][timeout:240];{query}out tags center qt;', cache)['elements']:
            found[(element['type'], element['id'])] = element
    places = []
    for element in found.values():
        at, tags = element.get('center', element), element['tags']
        if 'lat' not in at:
            continue
        near = any(math.hypot(at['lat'] - h[0], (at['lon'] - h[1]) * 0.92) * LAT_METRES < 700 for h in region['holy'])
        kind, label = place_kind(tags, near), names(tags)
        if not kind or any(tags.get(k) in ('yes', 'closed') for k in ('disused', 'abandoned')) or (not label and kind not in NAMELESS and 'ref' not in tags):
            continue
        extra = {}
        if tags.get('ref') and kind in ('gate', 'camp', 'toilets'):
            extra['ref'] = tags['ref']
        elif kind == 'gate' and (numbers := re.findall(r'\d+', tags.get('name:en') or tags.get('name', ''))):
            extra['ref'] = numbers[0] if len(numbers) == 1 else f'{numbers[0]}–{numbers[-1]}'
        for sex in ('female', 'male'):
            if tags.get(sex) == 'yes' and tags.get('male' if sex == 'female' else 'female') != 'yes':
                extra['sex'] = sex[0]
        text = f"{tags.get('name', '')} {tags.get('name:en', '')}".lower()
        if kind in ('gate', 'toilets', 'wudu', 'library') and ('women' in text or 'نساء' in text or 'النسائية' in text):
            extra['sex'] = 'f'
        if tags.get('wheelchair') in ('yes', 'designated', 'limited'):
            extra['access'] = 'limited' if tags['wheelchair'] == 'limited' else 'yes'
        if kind == 'hotel':
            for key, short in (('addr:street', 'street'), ('addr:housenumber', 'no'), ('phone', 'phone'), ('contact:phone', 'phone'), ('stars', 'stars')):
                if tags.get(key):
                    extra[short] = tags[key]
        places.append((kind, round(at['lat'], 6), round(at['lon'], 6), label, extra))
    # The same hotel is often there twice, as a point and as its building
    places.sort(key=lambda p: (p[0], p[1], p[2]))
    unique = []
    for place in places:
        twin = next((p for p in reversed(unique[-400:]) if p[0] == place[0] and place[3] and p[3] == place[3]
                     and math.hypot(p[1] - place[1], p[2] - place[2]) * LAT_METRES < 120), None)
        if twin:
            twin[4].update({k: v for k, v in place[4].items() if k not in twin[4]})
        else:
            unique.append(place)
    print('places', len(unique), dict(Counter(p[0] for p in unique).most_common()))
    return unique


def write_places(region, places, out):
    kinds = sorted({p[0] for p in places})
    rows = []
    for kind, lat, lng, label, extra in places:
        row = [kinds.index(kind), round(lat * 1e5), round(lng * 1e5), label.get('ar', ''), label.get('en', ''), label.get('tr', ''), extra or 0]
        while row and row[-1] in ('', 0) and len(row) > 3:
            row.pop()
        rows.append(row)
    text = json.dumps({'version': 1, 'kinds': kinds, 'places': rows}, ensure_ascii=False, separators=(',', ':'))
    (out / f"{region['id']}.places").write_text(text, encoding='utf-8')


# ---------------------------------------------------------------- heights

class Heights:
    """Ground heights from the open Terrain Tiles on AWS, smoothed a little: the radar sees roofs as ground."""

    def __init__(self, cache):
        self.cache = cache / 'heights'
        self.cache.mkdir(parents=True, exist_ok=True)
        self.grids = {}

    def grid(self, x, y):
        import numpy as np
        from PIL import Image
        if (x, y) not in self.grids:
            path = self.cache / f'{HEIGHT_ZOOM}-{x}-{y}.png'
            if not path.exists():
                path.write_bytes(download(HEIGHTS.format(z=HEIGHT_ZOOM, x=x, y=y)))
            rgb = np.asarray(Image.open(io.BytesIO(path.read_bytes())).convert('RGB')).astype('float64')
            grid = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
            edge = np.pad(grid, 1, mode='edge')
            self.grids[(x, y)] = sum(edge[1 + i:257 + i, 1 + j:257 + j] * w for i, j, w in
                                     [(i, j, [4, 2, 1][abs(i) + abs(j)] / 16) for i in (-1, 0, 1) for j in (-1, 0, 1)])
        return self.grids[(x, y)]

    def at(self, lat, lng):
        n = 256 << HEIGHT_ZOOM
        px = (lng + 180) / 360 * n - 0.5
        py = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n - 0.5
        total = 0
        for i in (0, 1):
            for j in (0, 1):
                x, y = int(px) + i, int(py) + j
                total += self.grid(x >> 8, y >> 8)[y & 255, x & 255] * (1 - abs(px - x)) * (1 - abs(py - y))
        return float(total)


# ---------------------------------------------------------------- routing graph

# Order matters: src/utils/routing.ts knows the classes by number
CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'track',
           'pedestrian', 'footway', 'path', 'steps', 'cycleway']
CAR_SPEED = {'motorway': 90, 'trunk': 80, 'primary': 60, 'secondary': 50, 'tertiary': 40, 'unclassified': 30, 'residential': 25,
             'living_street': 10, 'service': 15}
FOOT_FORWARD, FOOT_BACK, CAR_FORWARD, CAR_BACK, TUNNEL, BRIDGE, INDOOR, LINK, ROUNDABOUT, CROSSING, ESCALATOR, WHEELCHAIR, ISLAND, MOSQUE, CLIMBS, FALLS = (1 << i for i in range(16))
SIGNAL, CAR_BLOCKED, FOOT_BLOCKED = 1, 2, 4
CAR_BARRIERS = {'block', 'bollard', 'jersey_barrier', 'wall', 'fence', 'cycle_barrier', 'turnstile', 'kissing_gate', 'chain', 'kerb', 'log', 'debris'}
SHAPE_UNIT = 5e-6
# A way drawn across a square is good enough unless the straight line is this much shorter
DETOUR = 1.15
# Quarters ringed by motorways have no footway out: walking stays possible within those with at least this many metres of ways
ISLAND_METRES = 5000
STREET_JOINS = {'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'pedestrian', 'footway', 'path', 'steps'}
STREET_JOIN_METRES = 125
# A way counts as one through the mosque from this length inside it: many only touch a gate
MOSQUE_METRES = 12


def metres(a, b):
    return math.hypot(b[1] - a[1], (b[0] - a[0]) * math.cos(math.radians((a[1] + b[1]) / 2))) * LAT_METRES


def walkers_roads(ways):
    """
    The walkers' tunnels and roads from the Haram to Mina are drawn as ordinary streets, and only their name tells them
    apart. Their shaded pieces without a name are found as the continuation of a named one.
    """
    found, ends = set(), defaultdict(set)
    for key, way in ways.items():
        tags = way.get('tags', {})
        name = f"{tags.get('name', '')} {tags.get('name:en', '')}".lower()
        if tags.get('highway') in CAR_SPEED and ('مشاة' in name or 'المشاه' in name or 'pedestrian' in name):
            found.add(key)
        for n in (way['nodes'][0], way['nodes'][-1]):
            ends[n].add(key)
    queue = list(found)
    while queue:
        way = ways[queue.pop()]
        for n in (way['nodes'][0], way['nodes'][-1]):
            for key in ends[n] - found:
                tags = ways[key].get('tags', {})
                if tags.get('highway') == way['tags']['highway'] and tags.get('covered') == 'yes' and 'name' not in tags:
                    found.add(key)
                    queue.append(key)
    return found


def street_trunks(ways, at):
    """
    Trunk roads carry no word on pavements here, but some are city streets in all but class. Those are the ones with a
    side street, a footway or stairs at least every STREET_JOIN_METRES and no fast limit signed; short pieces between two of them belong to them.
    """
    joined, ends = defaultdict(set), defaultdict(set)
    trunks = {}
    for key, way in ways.items():
        tags = way.get('tags', {})
        base = tags.get('highway', '').removesuffix('_link')
        if base == 'trunk':
            line = [at[n] for n in way['nodes'] if n in at]
            trunks[key] = sum(metres(a, b) for a, b in zip(line, line[1:]))
            for n in (way['nodes'][0], way['nodes'][-1]):
                ends[n].add(key)
        elif base in STREET_JOINS:
            for n in way['nodes']:
                joined[n].add(key)

    def unfit(key):
        tags = ways[key]['tags']
        limit = tags.get('maxspeed', '')
        return any(tags.get(k) not in (None, 'no') for k in ('tunnel', 'bridge')) or limit.isdigit() and int(limit) >= 80

    found = {key for key, length in trunks.items()
             if not unfit(key) and sum(n in joined for n in set(ways[key]['nodes'])) * STREET_JOIN_METRES >= max(length, 1)}
    found |= {key for key, length in trunks.items() if length < STREET_JOIN_METRES and key not in found and not unfit(key)
              and all(ends[n] & found for n in (ways[key]['nodes'][0], ways[key]['nodes'][-1]))}
    return found


def way_access(tags, walkers=False, street=False):
    """(class index, flags, km/h) or None for what nobody can use"""
    highway = tags.get('highway', '')
    base = highway.removesuffix('_link')
    base = {'road': 'unclassified', 'corridor': 'footway', 'busway': 'service'}.get(base, base)
    if base not in CLASSES:
        return None
    closed = {'no', 'private'}
    access = tags.get('access')
    foot = tags.get('foot', access)
    car = tags.get('motorcar', tags.get('motor_vehicle', tags.get('vehicle', access)))
    flags = 0
    if foot not in closed and (street or base not in ('motorway', 'trunk', 'cycleway') or tags.get('foot') in ('yes', 'designated') or tags.get('sidewalk') in ('both', 'left', 'right', 'yes')):
        flags |= FOOT_FORWARD | FOOT_BACK
        conveying = tags.get('conveying')
        if conveying and highway != 'steps' or tags.get('oneway:foot') == 'yes' or conveying in ('forward', 'backward'):
            backward = conveying == 'backward' or tags.get('oneway') == '-1'
            if conveying not in ('yes', 'reversible') or tags.get('oneway') in ('yes', '-1'):
                flags &= ~(FOOT_FORWARD if backward else FOOT_BACK)
    if base in CAR_SPEED and not walkers and car not in closed and highway != 'busway':
        oneway = tags.get('oneway')
        ring = tags.get('junction') in ('roundabout', 'circular')
        flags |= CAR_FORWARD | CAR_BACK
        if oneway in ('yes', 'true', '1') or (oneway != 'no' and (ring or highway in ('motorway', 'motorway_link'))):
            flags &= ~CAR_BACK
        elif oneway == '-1':
            flags &= ~CAR_FORWARD
        if ring:
            flags |= ROUNDABOUT
    if not flags & 15:
        return None
    if tags.get('tunnel') not in (None, 'no'):
        flags |= TUNNEL
    if tags.get('bridge') not in (None, 'no'):
        flags |= BRIDGE
    if tags.get('indoor') in ('yes', 'corridor') or tags.get('covered') == 'yes':
        flags |= INDOOR
    if highway.endswith('_link'):
        flags |= LINK
    if tags.get('conveying') not in (None, 'no'):
        flags |= ESCALATOR
    if tags.get('wheelchair') in ('yes', 'designated'):
        flags |= WHEELCHAIR
    # The ground heights are too coarse for a flight of stairs
    if base == 'steps' and tags.get('incline', '').startswith(('up', 'down')):
        flags |= CLIMBS if tags['incline'].startswith('up') else FALLS
    speed = CAR_SPEED.get(base, 0)
    if walkers:
        base, speed = 'pedestrian', 0
    if highway.endswith('_link'):
        speed = round(speed * 0.6)
    limit = tags.get('maxspeed', '')
    if speed and limit.isdigit():
        # Nobody drives the limit all the way, and a fast road stays a fast road where a low limit is signed
        speed = max(5, min(120, round(int(limit) * 0.8)))
    return CLASSES.index(base), flags, speed


class Edge:
    __slots__ = ('a', 'b', 'points', 'length', 'cls', 'flags', 'speed', 'name', 'way')

    def __init__(self, a, b, points, cls, flags, speed, name, way):
        self.a, self.b, self.points, self.cls, self.flags, self.speed, self.name, self.way = a, b, points, cls, flags, speed, name, way
        self.length = sum(metres(points[i], points[i + 1]) for i in range(len(points) - 1))


def squares(nodes, ways, relations):
    """(polygon in lng/lat, layer, node ids on its rims) of the areas one can walk across"""
    from shapely.geometry import Polygon
    from shapely.ops import polygonize, unary_union

    def level(tags):
        return tags.get('layer', '-1' if tags.get('tunnel') not in (None, 'no') else '0')

    for way in ways.values():
        tags = way.get('tags', {})
        if tags.get('area') == 'yes' and tags.get('highway') in ('pedestrian', 'footway') and way['nodes'][0] == way['nodes'][-1] and len(way['nodes']) > 3:
            yield Polygon([(nodes[n]['lon'], nodes[n]['lat']) for n in way['nodes']]).buffer(0), level(tags), set(way['nodes'])
    for relation in relations.values():
        tags = relation['tags']
        if tags.get('type') != 'multipolygon' or tags.get('highway') not in ('pedestrian', 'footway') or tags.get('access') in ('no', 'private'):
            continue
        rims, lines = set(), {'outer': [], 'inner': []}
        for member in relation['members']:
            way = ways.get(member['ref'])
            if member['type'] == 'way' and way:
                rims.update(way['nodes'])
                lines.get(member['role'], lines['outer']).append([(nodes[n]['lon'], nodes[n]['lat']) for n in way['nodes'] if n in nodes])
        outer = unary_union([p.buffer(0) for p in polygonize(unary_union(_lines(lines['outer'])))])
        # What lies inside a hole again (an island in a courtyard) belongs to another way
        holes = unary_union([Polygon(line).buffer(0) for line in lines['inner'] if len(line) > 3])
        yield outer.difference(holes), level(tags), rims


def _lines(coordinates):
    from shapely.geometry import LineString
    return [LineString(c) for c in coordinates if len(c) > 1]


def within(graph, start, goal, limit):
    """Walking metres between two nodes, or None when longer than the limit"""
    queue, done = [(0, start)], set()
    while queue:
        cost, node = heapq.heappop(queue)
        if node == goal:
            return cost
        if node in done:
            continue
        done.add(node)
        for other, length in graph[node]:
            if other not in done and cost + length <= limit:
                heapq.heappush(queue, (cost + length, other))
    return None


def components(edges, blocked, forward, back, homes):
    """Sets of edges that all reach each other (Kosaraju): the biggest one of every home (a list of edge numbers), and the others"""
    def key(node, index):
        return (node, index) if node in blocked else node

    out, into = defaultdict(list), defaultdict(list)
    for i, e in enumerate(edges):
        a, b = key(e.a, i), key(e.b, i)
        for way, x, y in ((forward, a, b), (back, b, a)):
            if e.flags & way:
                out[x].append(y)
                into[y].append(x)
    order, seen = [], set()
    for root in list(out):
        if root in seen:
            continue
        seen.add(root)
        stack = [(root, iter(out[root]))]
        while stack:
            node, rest = stack[-1]
            following = next((n for n in rest if n not in seen), None)
            if following is None:
                order.append(node)
                stack.pop()
            else:
                seen.add(following)
                stack.append((following, iter(out[following])))
    group = {}
    for root in reversed(order):
        if root in group:
            continue
        group[root] = root
        stack = [root]
        while stack:
            for node in into[stack.pop()]:
                if node not in group:
                    group[node] = root
                    stack.append(node)
    kept, islands = set(), []
    for home in homes:
        members = defaultdict(list)
        for i in home:
            e = edges[i]
            a, b = group.get(key(e.a, i)), group.get(key(e.b, i))
            if e.flags & (forward | back) and a == b and a is not None:
                members[a].append(i)
        ranked = sorted(members.values(), key=lambda m: -sum(edges[i].length for i in m))
        kept.update(ranked[0] if ranked else [])
        islands += [(round(sum(edges[i].length for i in m)), m) for m in ranked[1:]]
    return kept, sorted(islands, reverse=True)


def mark_mosque(region, edges, cache):
    """Marks the ways inside the Haram mosque's walls; the tunnels under it stay open to everybody"""
    from shapely.geometry import LineString, Polygon
    from shapely.ops import polygonize, unary_union

    data = overpass(f"[out:json][timeout:60];({''.join(f'{m};' for m in region['mosque'])});out geom;", cache)
    shapes = []
    for element in data['elements']:
        lines = [element['geometry']] if element['type'] == 'way' else [m['geometry'] for m in element['members'] if m['role'] == 'outer' and m.get('geometry')]
        shapes += [Polygon(p.exterior) for p in polygonize(unary_union([LineString([(q['lon'], q['lat']) for q in line]) for line in lines]))]
    if not shapes:
        raise SystemExit(f"No outline for the mosque of {region['id']}")
    mosque = unary_union(shapes)
    box, marked = mosque.bounds, 0
    for e in edges:
        if e.flags & TUNNEL or e.length < 1 or not any(in_box(box, *p) for p in e.points):
            continue
        line = LineString(e.points)
        share = line.intersection(mosque).length / line.length
        if share > 0.9 or share * e.length > MOSQUE_METRES:
            e.flags |= MOSQUE
            marked += e.length
    print(f'mosque: {marked / 1000:.1f} km of ways inside')


def build_graph(region, cache, out):
    from shapely.geometry import LineString, Point
    from shapely.prepared import prep

    nodes, ways, relations, stamp = load_roads(region, cache)
    at = {k: (n['lon'], n['lat']) for k, n in nodes.items()}
    used, usable = Counter(), {}
    walkers = walkers_roads(ways)
    print("walkers' roads closed to cars", sorted(walkers))
    streets = street_trunks(ways, at)
    print('trunk roads walked along', len(streets))
    for key, way in ways.items():
        found = way_access(way.get('tags', {}), key in walkers, key in streets)
        way['nodes'] = [n for n in way['nodes'] if n in at]
        if found and len(way['nodes']) > 1:
            usable[key] = found
            used.update(way['nodes'])
            used.update((way['nodes'][0], way['nodes'][-1]))

    node_flags = {}
    for key, node in nodes.items():
        tags = node.get('tags')
        if not tags or key not in used:
            continue
        flags, barrier = 0, tags.get('barrier')
        shut = tags.get('access') in ('no', 'private') or barrier == 'gate' and tags.get('locked') == 'yes'
        if tags.get('highway') == 'traffic_signals':
            flags |= SIGNAL
        if barrier and (barrier in CAR_BARRIERS or shut) and tags.get('motor_vehicle') != 'yes':
            flags |= CAR_BLOCKED
        if barrier and (barrier in ('wall', 'fence') or shut) and tags.get('foot') not in ('yes', 'designated'):
            flags |= FOOT_BLOCKED
        if flags:
            node_flags[key] = flags

    crossable, walk_levels = [], defaultdict(set)
    for key, (_, flags, _) in usable.items():
        if flags & FOOT_FORWARD:
            tags = ways[key]['tags']
            for n in ways[key]['nodes']:
                walk_levels[n].add(tags.get('layer', '-1' if flags & TUNNEL else '0'))
    for polygon, level, rims in squares(nodes, ways, relations):
        if polygon.is_empty:
            continue
        shape = prep(polygon)
        box = polygon.bounds
        doors = [n for n, levels in walk_levels.items() if level in levels and in_box(box, *at[n])
                 and (used[n] > 1 or 'tags' in nodes[n]) and (n in rims or shape.contains(Point(at[n])))]
        crossable.append((polygon, doors))
        for n in doors:
            used[n] += 2

    names_list, name_ids = [['', '', '']], {('', '', ''): 0}
    edges = []
    for key, (cls, flags, speed) in usable.items():
        way, tags = ways[key], ways[key]['tags']
        label = names(tags)
        name = (label.get('ar', ''), label.get('en') or ('' if label.get('ar') else tags.get('ref', '')), label.get('tr', ''))
        if name not in name_ids:
            name_ids[name] = len(names_list)
            names_list.append(list(name))
        start, walked = 0, 0
        for i in range(1, len(way['nodes'])):
            n = way['nodes'][i]
            walked += metres(at[way['nodes'][i - 1]], at[n])
            if used[n] > 1 or n in node_flags or i == len(way['nodes']) - 1 or walked > 5000:
                part = way['nodes'][start:i + 1]
                # A ring needs two ends that differ
                cuts = [part[:len(part) // 2 + 1], part[len(part) // 2:]] if part[0] == part[-1] and len(part) > 2 else [part]
                for piece in cuts:
                    if len(piece) > 1 and piece[0] != piece[-1]:
                        edges.append(Edge(piece[0], piece[-1], [at[p] for p in piece], cls, flags, speed, name_ids[name], key))
                start, walked = i, 0

    walk = defaultdict(list)
    for e in edges:
        if e.flags & FOOT_FORWARD:
            walk[e.a].append((e.b, e.length))
        if e.flags & FOOT_BACK:
            walk[e.b].append((e.a, e.length))
    added = 0
    for polygon, doors in crossable:
        # A little slack, as doors stand exactly on the rim
        shape = prep(polygon.buffer(3e-6))
        pairs = sorted((metres(at[a], at[b]), a, b) for i, a in enumerate(doors) for b in doors[i + 1:])
        for length, a, b in pairs:
            if length < 1 or not shape.contains(LineString([at[a], at[b]])) or within(walk, a, b, length * DETOUR) is not None:
                continue
            edges.append(Edge(a, b, [at[a], at[b]], CLASSES.index('pedestrian'), FOOT_FORWARD | FOOT_BACK | CROSSING, 0, 0, 0))
            walk[a].append((b, length))
            walk[b].append((a, length))
            added += 1
    print('squares', len(crossable), 'doors', sum(len(d) for _, d in crossable), 'crossings added', added)

    # Walking stays within an area, e.g. the airport, as nobody walks along the motorway between two; driving joins them
    full = [a['box'] for a in region['areas'] if a['detail'] == 'full']
    walks = [[i for i, e in enumerate(edges) if in_box(box, *e.points[0])] for box in full]
    for label, forward, back, mark, homes in (('foot', FOOT_FORWARD, FOOT_BACK, FOOT_BLOCKED, walks), ('car', CAR_FORWARD, CAR_BACK, CAR_BLOCKED, [range(len(edges))])):
        keep, islands = components(edges, {n for n, f in node_flags.items() if f & mark}, forward, back, homes)
        if label == 'foot':
            for length, members in islands:
                if length >= ISLAND_METRES:
                    keep.update(members)
                    for i in members:
                        edges[i].flags |= ISLAND
        for i, e in enumerate(edges):
            if i not in keep:
                e.flags &= ~(forward | back)
        print(f'{label}: {len(keep)} edges, {sum(edges[i].length for i in keep) / 1000:.0f} km; {sum(i[0] for i in islands) / 1000:.0f} km in islands, biggest (m, lat, lng)',
              [(length, *(round(v, 4) for v in reversed(edges[m[0]].points[0]))) for length, m in islands[:8]])
    edges = [e for e in edges if e.flags & 15]
    mark_mosque(region, edges, cache)

    # Neighbours in the file are neighbours in the city, which keeps the phone's memory reads close together
    order = sorted({n for e in edges for n in (e.a, e.b)}, key=lambda n: (int(at[n][1] * 200), at[n][0]))
    index = {n: i for i, n in enumerate(order)}
    edges.sort(key=lambda e: (index[e.a], index[e.b]))

    heights = Heights(cache)
    height = {n: heights.at(at[n][1], at[n][0]) for n in order}
    spans = defaultdict(list)
    for e in edges:
        covered = bool(e.flags & (TUNNEL | BRIDGE))
        for a, b in ((e.a, e.b), (e.b, e.a)):
            spans[a].append((b, max(1, e.length), covered))
    # The height data shows the mountain above a tunnel and the valley below a bridge: inside them, draw a line between the ends
    hidden = [n for n in order if all(c for _, _, c in spans[n])]
    for _ in range(200):
        for n in hidden:
            total = sum(1 / length for _, length, _ in spans[n])
            height[n] = sum(height[b] / length for b, length, _ in spans[n]) / total

    banned = turn_bans(edges, index, ways, relations)
    write_graph(region, order, at, height, node_flags, edges, index, names_list, banned, out)
    return stamp


def turn_bans(edges, index, ways, relations):
    """Pairs of directed edges (edge * 2, + 1 when driven backwards) that may not follow each other"""
    leaving, arriving = defaultdict(list), defaultdict(list)
    for i, e in enumerate(edges):
        if e.flags & CAR_FORWARD:
            leaving[e.a].append((i * 2, e.way))
            arriving[e.b].append((i * 2, e.way))
        if e.flags & CAR_BACK:
            leaving[e.b].append((i * 2 + 1, e.way))
            arriving[e.a].append((i * 2 + 1, e.way))
    banned, skipped = set(), 0
    for relation in relations.values():
        rule = relation['tags'].get('restriction', '')
        if relation['tags'].get('type') != 'restriction' or not rule.startswith(('no_', 'only_')):
            continue
        role = defaultdict(list)
        for member in relation['members']:
            role[member['role']].append((member['type'], member['ref']))
        via = [ref for kind, ref in role['via'] if kind == 'node']
        if len(via) != 1 or via[0] not in index:
            skipped += 1
            continue
        origin, target = {ref for _, ref in role['from']}, {ref for _, ref in role['to']}
        for first, way in arriving[via[0]]:
            if way not in origin:
                continue
            for second, other in leaving[via[0]]:
                back = second == first ^ 1
                if rule == 'no_u_turn' and way == other and not back:
                    continue
                if (other in target) == rule.startswith('no_') and not (rule.startswith('only_') and back):
                    banned.add((first, second))
    print('turn bans', len(banned), 'restrictions skipped', skipped)
    return sorted(banned)


def write_graph(region, order, at, height, node_flags, edges, index, names_list, banned, out):
    import numpy as np
    from shapely.geometry import LineString

    shapes, shape_at = bytearray(), []
    for e in edges:
        shape_at.append(len(shapes))
        # Metres-wide corners are kept, wobbles under half a metre are not
        points = list(LineString(e.points).simplify(4e-6).coords)
        x, y = round(e.points[0][0] / SHAPE_UNIT), round(e.points[0][1] / SHAPE_UNIT)
        for lng, lat in points[1:-1]:
            nx, ny = round(lng / SHAPE_UNIT), round(lat / SHAPE_UNIT)
            shapes += zigzag(nx - x) + zigzag(ny - y)
            x, y = nx, ny
    shape_at.append(len(shapes))
    text = json.dumps(names_list, ensure_ascii=False, separators=(',', ':')).encode()
    sections = [
        np.array([round(at[n][1] * 1e6) for n in order], '<i4'), np.array([round(at[n][0] * 1e6) for n in order], '<i4'),
        np.array([index[e.a] for e in edges], '<u4'), np.array([index[e.b] for e in edges], '<u4'), np.array(shape_at, '<u4'),
        np.array([v for pair in banned for v in pair], '<u4'),
        np.array([round(height[n]) for n in order], '<i2'),
        np.array([min(65535, max(1, round(e.length * 10))) for e in edges], '<u2'), np.array([e.flags for e in edges], '<u2'),
        np.array([e.name for e in edges], '<u2'),
        np.array([e.cls for e in edges], 'u1'), np.array([e.speed for e in edges], 'u1'), np.array([node_flags.get(n, 0) for n in order], 'u1'),
        np.frombuffer(bytes(shapes), 'u1'), np.frombuffer(text, 'u1'),
    ]
    head = b'K360' + struct.pack('<7I', 1, len(order), len(edges), len(banned), len(shapes), len(text), 0)
    body = b''.join(s.tobytes() for s in sections)
    (out / f"{region['id']}.graph").write_bytes(head + body)
    print('graph', len(order), 'nodes', len(edges), 'edges', len(names_list), 'names', len(text), 'bytes of names,', len(shapes), 'of shapes,', len(head + body), 'bytes')


# ---------------------------------------------------------------- the whole pack

def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('region')
    parser.add_argument('--out', type=Path, default=ROOT / 'public' / 'map-packs')
    parser.add_argument('--cache', type=Path, default=ROOT / 'scripts' / '.cache' / 'map')
    parser.add_argument('--only', default='places,graph,tiles')
    args = parser.parse_args()
    region = next((r for r in json.loads(REGIONS.read_text()) if r['id'] == args.region), None)
    if not region:
        parser.error(f'{args.region} is not in {REGIONS}')
    args.out.mkdir(parents=True, exist_ok=True)
    args.cache.mkdir(parents=True, exist_ok=True)
    parts = args.only.split(',')
    manifest_path = args.out / f"{region['id']}.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    manifest.update({'id': region['id'], 'format': 1, 'name': region['name'], 'bounds': bounds(region), 'zoom': region['zoom'],
                     'areas': [a['box'] for a in region['areas'] if a['detail'] == 'full'],
                     'credit': '© OpenStreetMap', 'creditUrl': 'https://www.openstreetmap.org/copyright', 'licence': 'ODbL-1.0',
                     'licenceUrl': 'https://opendatacommons.org/licenses/odbl/1-0/',
                     'source': 'OpenStreetMap contributors; tiles cut from the Protomaps daily build',
                     'heightCredit': 'SRTM and GMTED2010 courtesy of the U.S. Geological Survey',
                     'built': time.strftime('%Y-%m-%d')})
    places = build_places(region, args.cache)
    if 'places' in parts:
        write_places(region, places, args.out)
    if 'graph' in parts:
        manifest['osm'] = build_graph(region, args.cache, args.out)
    if 'tiles' in parts:
        manifest['planet'] = build_tiles(region, places, args.cache, args.out)
    manifest['files'] = {}
    for kind in ('pmtiles', 'graph', 'places'):
        path = args.out / f"{region['id']}.{kind}"
        if path.exists():
            body = path.read_bytes()
            manifest['files'][kind] = {'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest()}
    # The app downloads a pack again when this changes, and keeps its files under it
    manifest['version'] = hashlib.sha256(''.join(f['sha256'] for f in manifest['files'].values()).encode()).hexdigest()[:12]
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print({k: f"{v['bytes'] / 1e6:.2f} MB" for k, v in manifest['files'].items()})


if __name__ == '__main__':
    main()
