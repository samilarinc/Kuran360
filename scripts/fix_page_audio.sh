#!/bin/bash
# Page recordings that change channels or sample rate midway, where Chrome stops playing: re-encoded to one format.
#
#   scripts/fix_page_audio.sh <output folder>      then: rsync -av <output folder>/ <server>:quran/audio/pages/
#
# The app plays these instead of EveryAyah's files (FIXED_PAGES in src/utils/audioUrls.ts).
set -euo pipefail
OUT="${1:?output folder}"

convert() { # EveryAyah folder, page, channels, sample rate, bitrate
  mkdir -p "$OUT/$1"
  curl -sfL -m 90 "https://everyayah.com/data/$1/PageMp3s/Page$2.mp3" -o "$OUT/$1/$2.src"
  ffmpeg -v error -y -i "$OUT/$1/$2.src" -map_metadata -1 -ac "$3" -ar "$4" -c:a libmp3lame -b:a "$5" "$OUT/$1/Page$2.mp3"
  rm "$OUT/$1/$2.src"
}

pids=()
for page in 012 051 208 221 434 580 597 598; do convert Maher_AlMuaiqly_64kbps "$page" 1 22050 64k & pids+=($!); done
convert Husary_128kbps 461 2 44100 128k & pids+=($!)
for pid in "${pids[@]}"; do wait "$pid"; done
