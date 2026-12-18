#!/usr/bin/env bash
# Build both Link stack prototypes of issue #11 and print their sizes.
# Usage: firmware/spikes/build.sh [build-dir]   (default: /tmp/bl-spikes)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
out="${1:-/tmp/bl-spikes}"

"$repo/tools/firmware/setup-idf.sh" >/dev/null
eval "$("$repo/tools/firmware/setup-idf.sh" --print-env)" >/dev/null
BLUEPAD32_ROOT="$("$repo/tools/firmware/fetch-bluepad32.sh")"
export BLUEPAD32_ROOT

echo "== host tests"
mkdir -p "$out"
cc -std=c11 -Wall -Wextra -Werror -I"$here/common/spike_console/include" \
  "$here/common/spike_console/test/test_spike_util.c" "$here/common/spike_console/spike_util.c" \
  -o "$out/host-test"
"$out/host-test"

for proto in bluedroid-hidh bluepad32-raw; do
  echo "== $proto"
  (cd "$here/$proto" && idf.py -B "$out/$proto" build >"$out/$proto.log" 2>&1) || {
    tail -40 "$out/$proto.log"
    exit 1
  }
  (cd "$here/$proto" && idf.py -B "$out/$proto" size 2>/dev/null | sed -n '/Memory Type Usage Summary/,$p')
done
