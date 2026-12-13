#!/bin/sh
# Tune levels FROM..TO in parallel ranges, then merge them into levels.json.
#   sh tools/cal-parallel.sh 76 300 6         (CAL_FAST=1 in front for a quick look)
FROM=${1:-76}; TO=${2:-300}; JOBS=${3:-6}
rm -rf tools/.cal && mkdir -p tools/.cal
SIZE=$(( (TO - FROM + JOBS) / JOBS ))
i=$FROM
while [ "$i" -le "$TO" ]; do
  END=$(( i + SIZE - 1 )); [ "$END" -gt "$TO" ] && END=$TO
  CAL_PART=1 LEVELS_FROM=$i LEVELS_TO=$END npx vitest run --config tools/vitest.calibrate.config.ts > "tools/.cal/log-$i.txt" 2>&1 &
  i=$(( END + 1 ))
done
wait
node tools/cal-merge.mjs
