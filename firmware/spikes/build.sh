#!/usr/bin/env bash
# Build both Link stack prototypes of issue #11 and print their sizes.
# Usage: firmware/spikes/build.sh [--with-bluepad32] [build-dir]   (default: /tmp/bl-spikes)
#
# By default only prototype B (Bluedroid, Apache-2.0) is built. --with-bluepad32
# also fetches and builds prototype A, which pulls BTstack: its license allows
# only non-commercial use (docs/adr/0002-link-firmware-stack.md).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
with_bp32=false
if [ "${1:-}" = "--with-bluepad32" ]; then
  with_bp32=true
  shift
  # Bluepad32 4.2.0 supports ESP-IDF v5.3 and v5.4 only (ADR-002).
  export BL_IDF_VERSION="${BL_IDF_VERSION:-v5.4.5}"
fi
out="${1:-/tmp/bl-spikes}"
protos="bluedroid-hidh"

"$repo/tools/firmware/setup-idf.sh" >/dev/null
eval "$("$repo/tools/firmware/setup-idf.sh" --print-env)" >/dev/null
if $with_bp32; then
  BLUEPAD32_ROOT="$("$repo/tools/firmware/fetch-bluepad32.sh")"
  export BLUEPAD32_ROOT
  protos="$protos bluepad32-raw"
fi

echo "== host tests"
mkdir -p "$out"
cc -std=c11 -Wall -Wextra -Werror -I"$here/common/spike_console/include" \
  "$here/common/spike_console/test/test_spike_util.c" "$here/common/spike_console/spike_util.c" \
  -o "$out/host-test"
"$out/host-test"

for proto in $protos; do
  echo "== $proto"
  (cd "$here/$proto" && idf.py -B "$out/$proto" build >"$out/$proto.log" 2>&1) || {
    tail -40 "$out/$proto.log"
    exit 1
  }
  (cd "$here/$proto" && idf.py -B "$out/$proto" size 2>/dev/null | sed -n '/Memory Type Usage Summary/,$p')
done
