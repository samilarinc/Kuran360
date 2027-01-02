/**
 * The page inside the app's map frame: Leaflet with OpenStreetMap's pictures, or drawn from a downloaded map pack where
 * one covers the middle of the map. The app drives it with commands (types.ts, MapCommand) and it answers with events.
 */
import L from 'leaflet';
import { PMTiles } from 'pmtiles';
import {
    CenteredTextSymbolizer, CircleSymbolizer, GroupSymbolizer, LineLabelSymbolizer, LineSymbolizer, OffsetTextSymbolizer, PolygonSymbolizer,
    ShieldSymbolizer, exp, leafletLayer,
} from 'protomaps-leaflet';

const { center, zoom, colors, dark, tint, lang } = window.__map;
const CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
/** Farther out a pack shows little but its own edge */
const PACK_MIN_ZOOM = 11;

const PALETTES = {
    light: {
        earth: '#F7F2E7', water: '#BFD5D8', green: '#DCE5CC', cemetery: '#E3E2CF', pedestrian: '#FFFDF6', hospital: '#F3E3DC', school: '#F0E9D6',
        airport: '#ECE7DC', runway: '#DDD6C6', closed: '#E9E2D6', building: '#E6DCC7', casing: '#D5C8AC', road: '#FFFFFF', major: '#FCEBC2',
        highway: '#F2CF8D', walk: '#3F7A60', steps: '#A8542F', rail: '#A79E8C', text: '#3A3226', halo: '#FBF8F0', soft: '#7A6E5A',
        gate: '#8F6820', gateText: '#FFFFFF', hotel: '#1E4A38', place: '#5B4A2E', toilet: '#3B6E8F', health: '#A33A32', route: '#1E4A38',
    },
    dark: {
        earth: '#14201B', water: '#1B3640', green: '#1B2E22', cemetery: '#1F2B22', pedestrian: '#1E2D26', hospital: '#2C2523', school: '#232A20',
        airport: '#1A2621', runway: '#2A3630', closed: '#1C2420', building: '#2E4037', casing: '#0D1612', road: '#35463E', major: '#4C5137',
        highway: '#6E5E2E', walk: '#6FAF92', steps: '#D08A62', rail: '#5B665F', text: '#E9E2D0', halo: '#101A16', soft: '#A9A793',
        gate: '#C9A24B', gateText: '#14201B', hotel: '#8CC7AC', place: '#D9C48F', toilet: '#8FBBD6', health: '#E08A80', route: '#E3BC6E',
    },
};
const c = PALETTES[dark && tint !== 'antique' ? 'dark' : 'light'];

const send = message => {
    const text = JSON.stringify(message);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
    else window.parent.postMessage({ leafletMap: text }, '*');
};

/* ------------------------------------------------------------------ the pack's drawing */

const ofKind = (...kinds) => (_, f) => kinds.includes(f.props.kind);
const TWO_LINES = ['hotel', 'mosque', 'hospital', 'sight', 'station', 'airport'];
/** Sets the label of a feature: the name in the app's language first and the Arabic one, as it stands on the sign, below it */
const named = test => (z, f) => {
    if (!test(z, f)) return false;
    const { props } = f;
    const latin = (lang === 'tr' && props.tr) || props.en || '', arabic = props.ar || '';
    props._name = latin && arabic && TWO_LINES.includes(props.kind) && z >= 18 ? `${latin}\n${arabic}` : latin || arabic;
    props._street = latin && arabic && z >= 17 && latin.length + arabic.length < 36 ? `${latin}  ${arabic}` : latin || arabic;
    return !!props._name;
};
const ROADS = ['minor_road', 'major_road', 'highway'];
const ROAD_COLORS = { minor_road: c.road, major_road: c.major, highway: c.highway };
const ROAD_WIDTHS = {
    highway: [[8, 0.8], [12, 2.4], [15, 7], [18, 26]],
    major_road: [[9, 0.5], [12, 1.5], [15, 5], [18, 22]],
    minor_road: [[12, 0.4], [14, 1.4], [15, 2.6], [18, 14]],
};
const withCasing = widths => widths.map(([z, width]) => [z, width + (z < 12 ? 0.6 : 1.6)]);
const road = (filter, color, widths, extra = {}) => ({
    dataLayer: 'roads',
    symbolizer: new LineSymbolizer({ color, width: exp(1.6, widths), lineCap: 'round', lineJoin: 'round', ...extra }),
    filter,
});
const open = kind => (_, f) => f.props.kind === kind && !f.props.tunnel;
const DASHED = { lineCap: 'butt' };
const area = (dataLayer, kind, fill) => ({ dataLayer, symbolizer: new PolygonSymbolizer({ fill }), filter: ofKind(kind) });

const paintRules = [
    { dataLayer: 'earth', symbolizer: new PolygonSymbolizer({ fill: c.earth }) },
    ...['green', 'cemetery', 'hospital', 'school', 'airport', 'runway', 'closed', 'pedestrian'].map(kind => area('landuse', kind, c[kind])),
    area('water', 'wadi', c.runway),
    area('water', 'water', c.water),
    ...ROADS.map(kind => road((_, f) => f.props.kind === kind && !!f.props.tunnel, c.casing, ROAD_WIDTHS[kind], { ...DASHED, dash: [4, 3], opacity: 0.7 })),
    { dataLayer: 'buildings', symbolizer: new PolygonSymbolizer({ fill: c.building, stroke: c.casing, width: 0.5 }), minzoom: 14 },
    ...ROADS.map(kind => road(open(kind), c.casing, withCasing(ROAD_WIDTHS[kind]))),
    ...ROADS.map(kind => road(open(kind), ROAD_COLORS[kind], ROAD_WIDTHS[kind])),
    {
        ...road((_, f) => f.props.kind === 'path' && f.props.kind_detail !== 'steps', c.walk, [[14, 0.6], [16, 1.2], [19, 3]], { ...DASHED, dash: [3, 3], opacity: 0.75 }),
        minzoom: 15,
    },
    { ...road((_, f) => f.props.kind_detail === 'steps', c.steps, [[15, 1.5], [19, 7]], { ...DASHED, dash: [1.5, 1.5] }), minzoom: 15 },
    road(ofKind('rail'), c.rail, [[10, 0.6], [18, 3]], { ...DASHED, dash: [6, 3] }),
];

const font = (weight, size) => `${weight} ${size}px system-ui, "Noto Sans", "Noto Naskh Arabic", sans-serif`;
const spot = (kinds, color, size = 11) => ({
    dataLayer: 'pois',
    symbolizer: new GroupSymbolizer([
        new CircleSymbolizer({ radius: 3.5, fill: color, stroke: c.halo, width: 1.5 }),
        new OffsetTextSymbolizer({
            labelProps: ['_name'], font: font(600, size), fill: color, stroke: c.halo, width: 3, offsetX: 7, offsetY: 5, maxLineChars: 20, lineHeight: 1.3,
        }),
    ]),
    filter: named((z, f) => kinds.includes(f.props.kind) && z >= f.props.zoom),
});
/** A short word on a small plate: a gate's number, WC */
const plate = (kind, size, background, padding, text) => ({
    dataLayer: 'pois',
    symbolizer: new ShieldSymbolizer({ labelProps: ['_plate'], font: font(700, size), fill: c.gateText, background, padding }),
    filter: (z, f) => f.props.kind === kind && z >= 17 && !!(f.props._plate = text(f.props)),
});
const CITIES = ['city', 'town'];
const STREET_ZOOMS = { highway: 12, major_road: 14 };
const SEX_SIGNS = { f: ' \u2640', m: ' \u2642' };

// Earlier rules win the room
const labelRules = [
    {
        dataLayer: 'places',
        symbolizer: new CenteredTextSymbolizer({ labelProps: ['_name'], font: font(700, 17), fill: c.place, stroke: c.halo, width: 4 }),
        filter: named((_, f) => CITIES.includes(f.props.kind)),
        maxzoom: 13,
    },
    {
        dataLayer: 'places',
        symbolizer: new CenteredTextSymbolizer({ labelProps: ['_name'], font: font(600, 12), fill: c.soft, stroke: c.halo, width: 3, maxLineChars: 16 }),
        filter: named((_, f) => ![...CITIES, 'country', 'region'].includes(f.props.kind)),
        minzoom: 12,
        maxzoom: 16,
    },
    plate('gate', 11, c.gate, 3, props => String(props.ref || '')),
    spot(['airport', 'station', 'peak', 'sight'], c.place, 12),
    spot(['hospital', 'clinic', 'pharmacy', 'police'], c.health),
    spot(['mosque'], c.walk),
    spot(['hotel'], c.hotel),
    plate('toilets', 9, c.toilet, 2.5, props => `WC${SEX_SIGNS[props.sex] || ''}`),
    {
        dataLayer: 'roads',
        symbolizer: new LineLabelSymbolizer({
            labelProps: ['_street', '_name'], font: font(500, 11), fill: c.text, stroke: c.halo, width: 3, position: 2, repeatDistance: 300,
        }),
        filter: named((z, f) => z >= (STREET_ZOOMS[f.props.kind] || 16)),
        minzoom: 12,
    },
    spot(['market', 'food', 'cafe', 'shop', 'exchange', 'bank', 'bus', 'library', 'parking', 'info', 'wudu', 'water', 'elevator', 'camp'], c.soft, 10),
];

/* ------------------------------------------------------------------ the map and its two grounds */

// Vector layers are only CSS-scaled while a fly is under way, so markers balloon and shrink back at the end: redraw them each frame instead
L.SVG.include({ _onZoom() { this._reset(); } });
// iPhones have no event of their own for a long press. Leaflet makes up for it only where the browser calls itself Safari, which an app's page doesn't
const { platform, maxTouchPoints } = window.navigator;
const tapHold = /iP(hone|ad|od)/.test(platform) || (platform === 'MacIntel' && maxTouchPoints > 1);
const map = L.map('m', { zoomControl: false, fadeAnimation: false, maxZoom: 19, tapHold }).setView([center.lat, center.lng], zoom);
// The "Leaflet" prefix is a courtesy (BSD-2 asks for none); the OpenStreetMap credit stays, as its ODbL requires
map.attributionControl.setPrefix(false);

const pictures = L.tileLayer('https://kuran360.com/tiles/{z}/{x}/{y}.png', { maxZoom: 19, attribution: CREDIT, className: 'pictures' });

// The app reads the pack and hands its pieces in: the page needs no access to files, and phones and the web work alike
const waiting = new Map();
// Not from 0: when the page had to be loaded again, answers meant for the one before may still come in
let asked = Math.floor(Math.random() * 1e9);
window.__bytes = (id, data) => {
    const answer = waiting.get(id);
    waiting.delete(id);
    if (!answer) return;
    if (!data) return answer.reject(new Error('No data'));
    if (typeof data !== 'string') return answer.resolve({ data });
    const text = window.atob(data), bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    answer.resolve({ data: bytes.buffer });
};
const packSource = pack => ({
    getKey: () => `${pack.id}-${pack.version}`,
    getBytes: (offset, length) => new Promise((resolve, reject) => {
        const id = asked++;
        waiting.set(id, { resolve, reject });
        send({ type: 'bytes', id, pack: pack.id, offset, length });
    }),
});

let packs = [], ground = null, shownPack = null;
const covers = (pack, { lat, lng }) => pack.areas.some(([west, south, east, north]) => lng >= west && lng <= east && lat >= south && lat <= north);
/** A pack that can't be drawn, in an old browser or with its file gone, leaves the place to the pictures */
const giveUp = pack => {
    pack.broken = true;
    chooseGround();
};
const drawing = pack => {
    const archive = new PMTiles(packSource(pack)), read = archive.getZxy.bind(archive);
    // The drawing library only logs what goes wrong here
    archive.getZxy = (...where) => read(...where).then(tile => {
        pack.read = true;
        return tile;
    }, error => {
        if (!pack.read && error.name !== 'AbortError') giveUp(pack);
        throw error;
    });
    const layer = leafletLayer({
        url: archive, paintRules, labelRules, backgroundColor: c.earth, maxDataZoom: 15, maxZoom: 19, attribution: CREDIT, lang,
        className: 'drawn',
    });
    layer.once('tileload', () => { pack.drawn = true; });
    return layer;
};
const chooseGround = () => {
    const middle = map.getCenter(), z = map.getZoom();
    const pack = packs.find(p => !p.broken && (p.always || (z >= PACK_MIN_ZOOM && covers(p, middle)))) || null;
    if (ground && pack === shownPack) return;
    const next = pack ? pack.layer || (pack.layer = drawing(pack)) : pictures;
    if (ground) map.removeLayer(ground);
    next.addTo(map);
    ground = next;
    shownPack = pack;
};
map.on('move zoomend', chooseGround);
window.addEventListener('unhandledrejection', () => {
    if (shownPack && !shownPack.drawn) giveUp(shownPack);
});

/** The ids of the pack's places drawn around a point */
const placesAt = latlng => {
    if (!shownPack) return [];
    const z = Math.round(map.getZoom()), ids = new Set();
    ground.queryTileFeaturesDebug(latlng.lng, latlng.lat, 22).forEach(found => found.forEach(({ feature, layerName }) => {
        if (layerName === 'pois' && feature.props.id !== undefined && z >= feature.props.zoom) ids.add(Number(feature.props.id));
    }));
    return [...ids];
};

/* ------------------------------------------------------------------ what lies on it */

const at = p => [p.lat, p.lng];
// Labels are written by users and Leaflet reads a string as HTML: hand it a text node instead
const plainText = text => {
    const span = document.createElement('span');
    span.textContent = text;
    return span;
};
const markers = L.layerGroup().addTo(map);
const route = L.layerGroup().addTo(map);
/** What the map was last asked to show whole, until somebody moves it */
let fitted = null;
let me = null, around = null, line = null, trail = null, trailPoints = [], growing = 0;

const drop = layer => {
    if (layer) map.removeLayer(layer);
    return null;
};

const commands = {
    packs({ packs: list }) {
        packs = list.map(next => {
            const known = packs.find(p => p.id === next.id && p.version === next.version);
            return known ? Object.assign(known, next) : next;
        });
        // A pack that was deleted or replaced must go even where the map stays
        if (shownPack && !packs.includes(shownPack)) {
            ground = drop(ground);
            shownPack = null;
        }
        chooseGround();
    },
    markers({ markers: list }) {
        const order = m => (m.selected ? 2 : m.dim ? 0 : 1);
        markers.clearLayers();
        list.slice().sort((a, b) => order(a) - order(b)).forEach(m => {
            L.circleMarker(at(m), {
                radius: m.selected ? 12 : m.dim ? 6 : 10, color: '#fff', weight: m.dim ? 2 : 3, fillColor: m.selected ? colors.accent : colors.primary,
                fillOpacity: m.dim ? 0.45 : 1, opacity: m.dim ? 0.6 : 1, bubblingMouseEvents: false,
            })
                .bindTooltip(plainText(m.label), { direction: 'top', offset: [0, -8], permanent: !!m.selected, className: m.selected ? 'sel' : '' })
                .on('click', () => send({ type: 'marker', id: m.id }))
                .addTo(markers);
        });
    },
    path({ points }) {
        line = drop(line);
        if (points.length > 1) line = L.polyline(points.map(at), { color: colors.accent, weight: 3, dashArray: '6 8', opacity: 0.9 }).addTo(map);
    },
    route({ points, gaps }) {
        route.clearLayers();
        if (points.length < 2) return;
        const style = { lineCap: 'round', lineJoin: 'round', interactive: false };
        // From where one stands to the nearest way, and from the last way to the door
        gaps.forEach(gap => L.polyline(gap.map(at), { ...style, color: c.route, weight: 4, dashArray: '1 8' }).addTo(route));
        L.polyline(points.map(at), { ...style, color: c.halo, weight: 10 }).addTo(route);
        L.polyline(points.map(at), { ...style, color: c.route, weight: 6 }).addTo(route);
        markers.eachLayer(m => m.bringToFront());
        if (me) me.bringToFront();
    },
    trail({ points, duration }) {
        cancelAnimationFrame(growing);
        const now = points.map(at), n = now.length;
        // One point more than before, on the same way: draw the new leg growing out of the last place
        const extended = n === trailPoints.length + 1 && trailPoints.every((p, i) => p[0] === now[i][0] && p[1] === now[i][1]);
        trailPoints = now;
        if (n < 2) {
            trail = drop(trail);
            return;
        }
        if (!trail) {
            trail = L.polyline([], { color: colors.accent, weight: 3, opacity: 0.8, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
            trail.bringToBack();
        }
        if (!extended || !(duration > 0)) {
            trail.setLatLngs(now);
            return;
        }
        const from = now[n - 2], to = now[n - 1], before = now.slice(0, n - 1);
        let began = 0;
        const grow = time => {
            began = began || time;
            const t = Math.min(1, (time - began) / (duration * 1000));
            const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
            trail.setLatLngs([...before, [from[0] + (to[0] - from[0]) * eased, from[1] + (to[1] - from[1]) * eased]]);
            if (t < 1) growing = requestAnimationFrame(grow);
        };
        growing = requestAnimationFrame(grow);
    },
    fit({ fit }) {
        const { points, maxZoom, duration } = fit;
        fitted = { bounds: L.latLngBounds(points.map(at)), options: { padding: [48, 48], maxZoom } };
        map.flyToBounds(fitted.bounds, { ...fitted.options, duration: duration || 1.4 });
    },
    user({ point }) {
        if (!point) {
            me = drop(me);
            around = drop(around);
            return;
        }
        // Only where the position is off by more than the dot itself covers
        if (point.accuracy > 8) {
            if (!around) around = L.circle(at(point), { radius: 1, stroke: false, fillColor: '#2F80ED', fillOpacity: 0.16, interactive: false }).addTo(map);
            around.setLatLng(at(point)).setRadius(point.accuracy);
        } else around = drop(around);
        if (me) me.setLatLng(at(point));
        else me = L.circleMarker(at(point), { radius: 7, color: '#fff', weight: 2, fillColor: '#2F80ED', fillOpacity: 1 }).addTo(map);
    },
    center({ point, zoom: to }) {
        fitted = null;
        map.setView(at(point), to || map.getZoom());
    },
};

map.on('moveend', () => {
    const { lat, lng } = map.getCenter();
    send({ type: 'move', lat, lng, zoom: map.getZoom() });
});
map.on('dragstart', () => {
    fitted = null;
    send({ type: 'drag' });
});
['wheel', 'dblclick', 'touchstart'].forEach(kind => map.getContainer().addEventListener(kind, event => {
    if (!event.touches || event.touches.length > 1) fitted = null;
}, { passive: true }));
// A panel opening beside the map takes part of its room. No stop() before: that starts a zoom of its own, which would end up on top
map.on('resize', () => {
    if (fitted) map.fitBounds(fitted.bounds, { ...fitted.options, animate: false });
});
map.on('click', ({ latlng }) => send({ type: 'tap', lat: latlng.lat, lng: latlng.lng, places: placesAt(latlng) }));
// A long press on phones
map.on('contextmenu', ({ latlng }) => send({ type: 'hold', lat: latlng.lat, lng: latlng.lng }));

window.__receive = command => commands[command.type]?.(command);
// On web the frame is sandboxed, so the app can't call the two functions and posts to them
window.addEventListener('message', event => {
    if (event.source !== window.parent || !event.data) return;
    if (typeof event.data.leafletCommand === 'string') window.__receive(JSON.parse(event.data.leafletCommand));
    else if (event.data.leafletBytes) window.__bytes(event.data.leafletBytes.id, event.data.leafletBytes.data);
});
send({ type: 'ready' });
