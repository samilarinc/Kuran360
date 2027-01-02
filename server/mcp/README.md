# Kuran360 MCP server

https://kuran360.com/mcp/<secret> gives AI apps (Claude, ChatGPT, editors...) the site's content as read-only tools:
verses, translations, tafsirs, hadiths, prayer times, the Hijri calendar, duas, dhikr, the names of Allah, siyer, Friday
sermons and recitation links. Only testers have a link (see "Who may connect"). Nothing stored, no logging of requests.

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
| `access.go` | who may connect: looks links up in Firestore |
| `http.go`, `main.go` | limits, Host and Origin checks, start and stop |

## Who may connect

A tester, admin or the owner makes a personal link on the app's Test page (`src/services/mcpLink.ts`). The secret is 48 hex
characters; apps that can send a header may use `https://kuran360.com/mcp` with `Authorization: Bearer <secret>` instead.
Firestore holds only its SHA-256, in `mcpLinks/{hash}`. The program asks Firestore's public address for that document, and
`firestore.rules` gives it only while the person in it is still a tester: no key or account is needed here, and taking the
role away closes the link.

- An answer is kept for 5 minutes, a refusal for 1: that is how long a deleted link or a lost role can take to work.
- When Firestore can't be reached, links it confirmed in the last day keep working; others get 503.
- A wrong, old or missing secret gets the same 404. Not 401 or 403, which make AI apps start an OAuth login.
- One person gets 10 requests a second (40 at once), all their links together.
- Three links a person are remembered. When one is gone, the person's others are checked again too, as it may be the role.
- Guessing can make the program ask about 60 secrets at once and 17,000 a day, as the app shares the database's quota. One
  address can have 20 refused, then 2 a minute; good links don't count, since AI services send many people's requests from
  a few addresses. Guessing from many addresses at once can still use it all up: links in use go on, but new links, and after
  a restart all of them, then get 503 until it ends.
- The rules have a test of their own, `tests/rules/mcpLinks.mjs`.

**To open the server to everybody**, add `-open` to `ExecStart` in the service file, `systemctl daemon-reload` and restart.
`/mcp` then needs no secret, and links made before keep working.

## Build and test

    server/mcp/build.sh [public folder]

writes `dist/kuran360-mcp` and `dist/data` after running the tests. `allVerses.json`, `tafsir-data` and others in `public/`
are not in git: in a worktree give the main checkout's `public`. To try it:

    rsync -a <server>:quran/2026_ezan <server>:quran/2027_ezan <server>:quran/hutbe site/
    dist/kuran360-mcp -data dist/data -site site -open
    claude mcp add --transport http kuran360-local http://127.0.0.1:8791/mcp

The search must give the same verses as the app. `testdata/topics.golden.json` holds the app's answers, checked from both
sides: `tests/unit/topicSearchGolden.test.ts` and `topics_test.go`. After a wanted change in the search, its words or its
tags, run `UPDATE_GOLDEN=1 npx jest topicSearchGolden` and make the Go side agree.

## Deploy

Order: Firestore rules (`firebase deploy --only firestore:rules`) before the app's code reaches `dev` (same database) or `master` (released on push), because without them Firestore refuses the list of one's own links that deleting an account asks for, and every link; then the program, nginx, and the app last.

First time, on the server:

1. Copy `dist/` to `/opt/kuran360-mcp/`, readable by everybody.
2. `kuran360-mcp.service` to `/etc/systemd/system/`, then `systemctl enable --now kuran360-mcp` and
   `curl http://127.0.0.1:8791/healthz`. `journalctl -u kuran360-mcp` must say "Links are checked with Firestore", which
   it says only where the rules for links are live; names are looked up at 127.0.0.53, so `/etc/resolv.conf` has to point there.
3. Needs nginx 1.11 or newer. `mcp-limit.conf` to `/etc/nginx/conf.d/`, `nginx-location.conf` into the site's server block, `nginx -t`, reload.
   No log may hold a secret. That location writes none; for requests that never reach it, put `if=$mcp_no_secret` on
   every `access_log` they can end in, as in `access_log /var/log/nginx/access.log combined if=$mcp_no_secret;`: the site's
   server block, the one for plain http, and nginx's default server, which gets a request that breaks before its Host header
   (the block with `default_server`, or else the first one of the port; without a line of its own it uses the one in
   `nginx.conf`). Keep `error_log` at its usual level, `error`.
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
