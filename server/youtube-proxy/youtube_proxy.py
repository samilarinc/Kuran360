"""
YouTube lookups for the Talks screen, served at kuran360.com/api/youtube/ (nginx proxies here).

  GET /api/youtube/playlist?id=PL...  -> {"id", "title", "items": [{"videoId", "title", "thumbnail", "seconds"}]}
  GET /api/youtube/video?id=...       -> {"id", "title", "thumbnail", "embeddable"}

A video whose owner turned embedding off has no oEmbed answer (401); its title comes from the watch page instead,
with "embeddable": false so the app offers it on YouTube rather than in its player.

With YOUTUBE_API_KEY set, playlists come whole from the YouTube Data API (up to MAX_ITEMS videos, with
durations). Without it, from the public RSS feed, which only lists the newest 15 videos.
Python standard library only; answers are cached in memory for CACHE_SECONDS, up to CACHE_BYTES in total.
Anyone can call it, so lookups are limited: a few at a time, one per id, and API_DAILY_CALLS a day, after which
playlists come from the RSS feed. nginx limits the requests of one address (nginx-location.conf).
"""
from __future__ import annotations

import html
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

API_KEY = os.environ.get("YOUTUBE_API_KEY", "").strip()
PORT = int(os.environ.get("PORT", "8790"))
CACHE_SECONDS = 6 * 60 * 60
MAX_ITEMS = 500
ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,64}$")

# "Not found" is remembered for less: the playlist may be made public
MISS_SECONDS = 10 * 60
CACHE_BYTES = 15 * 1024 * 1024
MAX_PAGE_BYTES = 3 * 1024 * 1024
# A watch page takes up to 15 MB while it is read, and the service has 100 MB
MAX_LOOKUPS = 3
# YouTube gives 10,000 units a day; each call here costs one
API_DAILY_CALLS = 8000


class Busy(Exception):
    pass


class Budget:
    """API calls left today. YouTube counts days in Pacific time; a fixed UTC-8 is close enough."""

    def __init__(self, limit: int):
        self.limit, self.day, self.used, self.lock = limit, -1, 0, threading.Lock()

    def take(self) -> bool:
        day = int((time.time() - 8 * 3600) // 86400)
        with self.lock:
            if day != self.day:
                self.day, self.used = day, 0
            if self.used >= self.limit:
                return False
            self.used += 1
            return True


class BudgetSpent(Exception):
    pass


budget = Budget(API_DAILY_CALLS)
# key -> (stored at, encoded answer or None for "not found"), oldest first
_cache: "OrderedDict[str, tuple[float, bytes | None]]" = OrderedDict()
_cache_size = 0
_cache_lock = threading.Lock()
_running: dict[str, threading.Event] = {}
_lookups = threading.BoundedSemaphore(MAX_LOOKUPS)


BROWSER_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"


def fetch(url: str, browser: bool = False) -> bytes:
    headers = {"User-Agent": BROWSER_UA, "Accept-Language": "tr,en;q=0.8", "Cookie": "CONSENT=YES+1"} if browser \
        else {"User-Agent": "kuran360-youtube-proxy"}
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=10) as res:
        # A cut watch page still has the title, which comes early; the other answers are far smaller
        return res.read(MAX_PAGE_BYTES)


def api(path: str, **params) -> dict:
    if not budget.take():
        raise BudgetSpent()
    query = urllib.parse.urlencode({**params, "key": API_KEY})
    return json.loads(fetch(f"https://www.googleapis.com/youtube/v3/{path}?{query}"))


def iso_seconds(duration: str) -> int:
    m = re.match(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", duration or "")
    if not m:
        return 0
    d, h, mi, s = (int(x or 0) for x in m.groups())
    return ((d * 24 + h) * 60 + mi) * 60 + s


def thumb(video_id: str) -> str:
    return f"https://i.ytimg.com/vi/{video_id}/mqdefault.jpg"


def playlist_from_api(pid: str) -> dict:
    info = api("playlists", part="snippet", id=pid).get("items", [])
    if not info:
        raise LookupError("playlist not found")
    items, token = [], None
    while len(items) < MAX_ITEMS:
        params = {"part": "snippet", "playlistId": pid, "maxResults": 50}
        if token:
            params["pageToken"] = token
        page = api("playlistItems", **params)
        for it in page.get("items", []):
            sn = it["snippet"]
            vid = sn.get("resourceId", {}).get("videoId")
            # Deleted and private videos stay in the list with these titles
            if vid and sn.get("title") not in ("Deleted video", "Private video"):
                items.append({"videoId": vid, "title": sn.get("title", ""), "thumbnail": thumb(vid), "seconds": 0})
        token = page.get("nextPageToken")
        if not token:
            break
    for i in range(0, len(items), 50):
        chunk = items[i:i + 50]
        details = api("videos", part="contentDetails", id=",".join(v["videoId"] for v in chunk))
        seconds = {d["id"]: iso_seconds(d["contentDetails"].get("duration", "")) for d in details.get("items", [])}
        for v in chunk:
            v["seconds"] = seconds.get(v["videoId"], 0)
    return {"id": pid, "title": info[0]["snippet"].get("title", ""), "items": items, "complete": True}


def playlist_from_rss(pid: str) -> dict:
    ns = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}
    root = ET.fromstring(fetch(f"https://www.youtube.com/feeds/videos.xml?playlist_id={pid}"))
    items = []
    for entry in root.findall("a:entry", ns):
        vid = entry.findtext("yt:videoId", default="", namespaces=ns)
        if vid:
            items.append({"videoId": vid, "title": entry.findtext("a:title", default="", namespaces=ns),
                          "thumbnail": thumb(vid), "seconds": 0})
    # The feed lists the newest first; a series reads from its first episode
    items.reverse()
    return {"id": pid, "title": root.findtext("a:title", default="", namespaces=ns), "items": items, "complete": False}


JSON_TEXT = r'"((?:[^"\\]|\\.)*)"'


def page_title(page: str) -> str:
    """The video's title from its watch page. From a server YouTube often asks to sign in ("not a bot") and leaves
    the meta tags empty, but the page's own data still carries the title."""
    for pattern in (r'<meta name="title" content="([^"]*)"', r'<meta property="og:title" content="([^"]*)"'):
        m = re.search(pattern, page)
        if m and m.group(1).strip():
            return html.unescape(m.group(1)).strip()
    for pattern in (r'"videoDetails":\{"videoId":"[^"]*","title":' + JSON_TEXT, r'"title":\{"runs":\[\{"text":' + JSON_TEXT):
        m = re.search(pattern, page)
        if m:
            title = json.loads(f'"{m.group(1)}"').strip()
            if title:
                return title
    return ""


def video_from_page(vid: str) -> dict:
    """Only reached when oEmbed refused the video, which it does when embedding is off"""
    page = fetch(f"https://www.youtube.com/watch?v={vid}", browser=True).decode("utf-8", "replace")
    title = page_title(page)
    if not title:
        raise LookupError("video not found")
    return {"id": vid, "title": title, "thumbnail": thumb(vid), "embeddable": False}


def video(vid: str) -> dict:
    url = urllib.parse.quote(f"https://www.youtube.com/watch?v={vid}", safe="")
    try:
        data = json.loads(fetch(f"https://www.youtube.com/oembed?format=json&url={url}"))
    except urllib.error.HTTPError as error:
        # 401: embedding turned off by the owner; the video itself may still be public
        if error.code in (401, 403):
            return video_from_page(vid)
        raise
    return {"id": vid, "title": data.get("title", ""), "thumbnail": thumb(vid), "embeddable": True}


def playlist(pid: str) -> dict:
    if API_KEY:
        try:
            return playlist_from_api(pid)
        except BudgetSpent:
            pass
    return playlist_from_rss(pid)


def is_missing(error: Exception) -> bool:
    """YouTube says there is no such playlist or video for us (gone, private). 403 may be the quota, so it isn't kept."""
    return isinstance(error, LookupError) or getattr(error, "code", None) in (400, 401, 404)


def stored(key: str) -> tuple[bool, bytes | None]:
    with _cache_lock:
        hit = _cache.get(key)
    if hit and time.time() - hit[0] < (CACHE_SECONDS if hit[1] is not None else MISS_SECONDS):
        return True, hit[1]
    return False, None


def store(key: str, value: bytes | None):
    global _cache_size
    now = time.time()

    def weight(k, v):
        return len(k) + len(v or b"") + 200

    def drop(k):
        global _cache_size
        _cache_size -= weight(k, _cache.pop(k)[1])

    with _cache_lock:
        if key in _cache:
            drop(key)
        _cache[key] = (now, value)
        _cache_size += weight(key, value)
        while _cache and (_cache_size > CACHE_BYTES or now - next(iter(_cache.values()))[0] > CACHE_SECONDS):
            drop(next(iter(_cache)))


def cached(key: str, make) -> bytes:
    """The encoded answer for the key: from the cache, from a lookup already running for it, or from a new one"""
    while True:
        found, value = stored(key)
        if found:
            if value is None:
                raise LookupError("not found")
            return value
        with _cache_lock:
            running = _running.get(key)
            if not running:
                _running[key] = threading.Event()
        if not running:
            break
        if not running.wait(20):
            raise Busy()
        # The lookup waited for may have failed without leaving an answer: don't queue up behind another one
        if not stored(key)[0]:
            raise Busy()
    try:
        if not _lookups.acquire(timeout=5):
            raise Busy()
        try:
            value = json.dumps(make(), ensure_ascii=False).encode()
        except Exception as error:
            if is_missing(error):
                store(key, None)
            raise
        finally:
            _lookups.release()
        store(key, value)
        return value
    finally:
        with _cache_lock:
            _running.pop(key).set()


class Handler(BaseHTTPRequestHandler):
    # A client that sends or reads nothing doesn't hold its thread
    timeout = 30

    def send_json(self, status: int, body: dict | bytes):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        # The server caches for itself; a browser keeping an answer would hide a refreshed playlist from the app
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        vid = urllib.parse.parse_qs(url.query).get("id", [""])[0]
        if not ID_RE.match(vid):
            return self.send_json(400, {"error": "bad id"})
        try:
            if url.path.endswith("/playlist"):
                return self.send_json(200, cached("p:" + vid, lambda: playlist(vid)))
            if url.path.endswith("/video"):
                return self.send_json(200, cached("v:" + vid, lambda: video(vid)))
            return self.send_json(404, {"error": "not found"})
        except Busy:
            return self.send_json(503, {"error": "busy"})
        except LookupError:
            return self.send_json(404, {"error": "not found"})
        except Exception as error:  # YouTube down, quota, private playlist
            if getattr(error, "code", None) in (400, 401, 403, 404):
                return self.send_json(404, {"error": "not found"})
            return self.send_json(502, {"error": "youtube unavailable"})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
