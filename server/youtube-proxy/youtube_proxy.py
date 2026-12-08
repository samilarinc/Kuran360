"""
YouTube lookups for the Talks screen, served at kuran360.com/api/youtube/ (nginx proxies here).

  GET /api/youtube/playlist?id=PL...  -> {"id", "title", "items": [{"videoId", "title", "thumbnail", "seconds"}]}
  GET /api/youtube/video?id=...       -> {"id", "title", "thumbnail", "embeddable"}

A video whose owner turned embedding off has no oEmbed answer (401); its title comes from the watch page instead,
with "embeddable": false so the app offers it on YouTube rather than in its player.

With YOUTUBE_API_KEY set, playlists come whole from the YouTube Data API (up to MAX_ITEMS videos, with
durations). Without it, from the public RSS feed, which only lists the newest 15 videos.
Python standard library only; answers are cached in memory for CACHE_SECONDS.
"""
import html
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

API_KEY = os.environ.get("YOUTUBE_API_KEY", "").strip()
PORT = int(os.environ.get("PORT", "8790"))
CACHE_SECONDS = 6 * 60 * 60
MAX_ITEMS = 500
ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,64}$")

_cache: dict[str, tuple[float, dict]] = {}


BROWSER_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"


def fetch(url: str, browser: bool = False) -> bytes:
    headers = {"User-Agent": BROWSER_UA, "Accept-Language": "tr,en;q=0.8", "Cookie": "CONSENT=YES+1"} if browser \
        else {"User-Agent": "kuran360-youtube-proxy"}
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=10) as res:
        return res.read()


def api(path: str, **params) -> dict:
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


def cached(key: str, make) -> dict:
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_SECONDS:
        return hit[1]
    value = make()
    _cache[key] = (time.time(), value)
    if len(_cache) > 2000:
        _cache.pop(next(iter(_cache)))
    return value


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status: int, body: dict):
        data = json.dumps(body, ensure_ascii=False).encode()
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
                return self.send_json(200, cached("p:" + vid, lambda: playlist_from_api(vid) if API_KEY else playlist_from_rss(vid)))
            if url.path.endswith("/video"):
                return self.send_json(200, cached("v:" + vid, lambda: video(vid)))
            return self.send_json(404, {"error": "not found"})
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
