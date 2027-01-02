# Kuran360 MCP server

https://kuran360.com/mcp gives AI apps (Claude, ChatGPT, editors...) the site's content as read-only tools: verses,
translations, tafsirs, hadiths, prayer times, the Hijri calendar, duas, dhikr, the names of Allah, siyer, Friday sermons
and recitation links. No login, no user data, nothing stored, no logging of requests.

Go, with the official SDK (Streamable HTTP, stateless). The texts stay on disk and are read when asked for, so it needs
about 45 MB of memory when idle and 60 MB under load; at its limits (200 requests waiting, each of the largest size) 80 MB.

| File | |
|---|---|
| `build_data.ts` (run by `build_data.mjs`) | writes the data folder from the app's own modules and locale files |
| `data.go` | reads the data folder |
| `tools*.go` | the tools |
| `reference.go` | "Bakara 255", "2:255-257", "sayfa 50" |
| `topics.go` | topic search, a port of `src/utils/topicSearch.ts` without the embedding part |
| `fold.go` | text folding, a port of `src/utils/searchFold.ts` and `verseSearch.ts` |
| `http.go`, `main.go` | limits, Host and Origin checks, start and stop |

## Build and test

    server/mcp/build.sh [public folder]

writes `dist/kuran360-mcp` and `dist/data` after running the tests. `allVerses.json`, `tafsir-data` and others in `public/`
are not in git: in a worktree give the main checkout's `public`. To try it:

    rsync -a <server>:quran/2026_ezan <server>:quran/2027_ezan <server>:quran/hutbe site/
    dist/kuran360-mcp -data dist/data -site site
    claude mcp add --transport http kuran360-local http://127.0.0.1:8791/mcp

The search must give the same verses as the app. `testdata/topics.golden.json` holds the app's answers, checked from both
sides: `tests/unit/topicSearchGolden.test.ts` and `topics_test.go`. After a wanted change in the search, its words or its
tags, run `UPDATE_GOLDEN=1 npx jest topicSearchGolden` and make the Go side agree.

## Deploy

First time, on the server:

1. Copy `dist/` to `/opt/kuran360-mcp/`, readable by everybody.
2. `kuran360-mcp.service` to `/etc/systemd/system/`, then `systemctl enable --now kuran360-mcp` and
   `curl http://127.0.0.1:8791/healthz`.
3. Needs nginx 1.11 or newer. `mcp-limit.conf` to `/etc/nginx/conf.d/`, `nginx-location.conf` into the site's server block, `nginx -t`, reload.
4. Cloudflare must not challenge `/mcp`: the callers are programs. Add a skip rule for bot protection on that path if needed.

Later: copy the new program and data beside the old ones, swap both, `systemctl restart kuran360-mcp`. A program only reads
data of its own format, so always send the two together.

## When content changes

- Prayer times and sermons (`hutbe`) are read from the site at each request: nothing to do. Each year of times is in
  `<year>_ezan` and stays there when it is over, so past days can be asked for too; the running year is also in `2025_ezan`
  (see `server/prayer-times/swap_year.sh`). A year without a folder gets "no times for this day here".
- Everything else (texts, translations, tafsirs, hadiths, duas, siyer, month starts in `hijriCalendar.ts`) is in the data
  folder: build and deploy again.
- A tafsir goes out when it is in the app's list of live editions. Those waiting for permission are not built in.
- A new kind of content: write it in `build_data.ts`, raise `FORMAT` there and `dataFormat` in `data.go` when the layout
  changes, and add a tool or a collection in `tools_texts.go`.
