#!/bin/bash
# At New Year in Türkiye: puts the new year's prayer times into 2025_ezan, the only folder older app versions read.
# The finished year stays in <year>_ezan. Does nothing unless the new year's folder is complete, so it can be run again.
#
#   crontab: 0 21 31 12 * /home/ubuntu/prayer-times/swap_year.sh >> /home/ubuntu/prayer-times/swap.log 2>&1
#   swap_year.sh --check   only says what it would do
set -euo pipefail
ROOT="${QURAN_ROOT:-/home/ubuntu/quran}"
YEAR="$(TZ=Europe/Istanbul date +%Y)"
LIVE="$ROOT/2025_ezan"
say() { echo "$(date -Is) $*"; }

live_year() { grep -m1 -oE '"miladi": "[^"]*' "$LIVE/9541_istanbul.json" | grep -oE '[0-9]{4}'; }
OLD="$(live_year)"
if [[ "$OLD" = "$YEAR" ]]; then say "2025_ezan already holds $YEAR"; exit 0; fi

NEW="$ROOT/${YEAR}_ezan"
if [[ ! -d "$NEW" ]]; then say "ERROR: $NEW is missing"; exit 1; fi
for file in "$LIVE"/*.json; do
  name="$(basename "$file")"
  if ! grep -qs "\"miladi\": \"01 Ocak $YEAR" "$NEW/$name" || ! grep -qs "\"miladi\": \"31 Aralık $YEAR" "$NEW/$name"; then
    say "ERROR: $NEW/$name is missing or not a full $YEAR"; exit 1
  fi
done
if [[ "${1:-}" = "--check" ]]; then say "Ready: $YEAR would replace $OLD"; exit 0; fi

[[ -d "$ROOT/${OLD}_ezan" ]] || cp -a "$LIVE" "$ROOT/${OLD}_ezan"
# By content: the size and time of the two years' files can be the same
rsync -a --checksum "$NEW/" "$LIVE/"
[[ "$(live_year)" = "$YEAR" ]] || { say "ERROR: 2025_ezan still holds $(live_year)"; exit 1; }
say "2025_ezan now holds $(live_year)"
