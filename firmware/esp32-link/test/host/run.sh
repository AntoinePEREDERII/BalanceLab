#!/usr/bin/env bash
# Build and run the host-side tests of the Link protocol codec, with sanitizers.
# Usage: firmware/esp32-link/test/host/run.sh [build-dir]   (default: build/host-test here)
# Replay a random run: LINK_TEST_SEED=<n> firmware/esp32-link/test/host/run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
link="$(cd "$here/../.." && pwd)"
out="${1:-$here/build}"
cc="${CC:-cc}"
mkdir -p "$out"
python3 "$here/gen_vectors_h.py" "$link/protocol/vectors.json" "$out/vectors.h"
comp="$link/components/link_protocol"
sanitize="-fsanitize=address,undefined -fno-sanitize-recover=all"
if [ "${LINK_TEST_NO_SANITIZE:-}" = 1 ]; then sanitize=""; fi
for t in test_link_protocol test_link_session; do
  # shellcheck disable=SC2086
  "$cc" -std=c11 -O1 -g -Wall -Wextra -Werror -Wconversion -Wshadow -pedantic $sanitize \
    -I"$comp/include" -I"$out" \
    "$here/$t.c" "$comp"/*.c \
    -o "$out/$t"
  "$out/$t"
done
