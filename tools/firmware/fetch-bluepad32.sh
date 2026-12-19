#!/usr/bin/env bash
# Fetch the pinned Bluepad32 release (with BTstack) for the spike prototype A
# of issue #11. Nothing is copied into this repository: the sources live in a
# cache outside the tree, because BTstack's license forbids commercial use
# (see docs/adr/0002-link-firmware-stack.md).
#
# Prints the Bluepad32 root on stdout; idempotent.
#   export BLUEPAD32_ROOT="$(tools/firmware/fetch-bluepad32.sh)"
set -euo pipefail

BP32_VERSION="${BL_BP32_VERSION:-4.2.0}"
DEPS_ROOT="${BL_DEPS_ROOT:-$HOME/.balancelab/deps}"
DEST="$DEPS_ROOT/bluepad32-$BP32_VERSION"
STAMP="$DEST/.balancelab-ready"

if [ ! -f "$STAMP" ]; then
  rm -rf "$DEST.partial"
  mkdir -p "$DEPS_ROOT"
  git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$BP32_VERSION" \
    --recurse-submodules --shallow-submodules \
    https://github.com/ricardoquesada/bluepad32.git "$DEST.partial" >&2
  # Bluepad32's documented ESP-IDF integration: patch BTstack, then install it
  # as a component inside the Bluepad32 tree (not inside ESP-IDF).
  (cd "$DEST.partial/external/btstack" && git apply ../patches/*.patch) >&2
  (cd "$DEST.partial/external/btstack/port/esp32" && IDF_PATH=../../../../src python3 ./integrate_btstack.py) >&2
  rm -rf "$DEST"
  mv "$DEST.partial" "$DEST"
  echo "$BP32_VERSION" > "$DEST/.balancelab-ready"
fi
echo "$DEST"
