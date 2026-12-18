#!/usr/bin/env bash
# Install the pinned ESP-IDF toolchain for the BalanceLab Link firmware.
#
# Idempotent: running it again with the same version does nothing but print
# how to activate the environment. Only the original ESP32 target is
# installed, because the Link needs Bluetooth Classic (spec §7.2).
#
# Usage:
#   tools/firmware/setup-idf.sh            # install (or check) the pinned version
#   tools/firmware/setup-idf.sh --print-env  # print the export command only
#   . "$(tools/firmware/setup-idf.sh --print-export)"  # activate in this shell
#
# Environment overrides:
#   BL_IDF_VERSION  ESP-IDF git tag (default: the pinned version below)
#   BL_IDF_ROOT     where checkouts and tools live (default: ~/.balancelab/esp-idf)
set -euo pipefail

# Pinned version. Changing it is a deliberate commit: see docs/adr/0002-link-firmware-stack.md.
PINNED_IDF_VERSION="v5.4.5"
IDF_VERSION="${BL_IDF_VERSION:-$PINNED_IDF_VERSION}"
IDF_ROOT="${BL_IDF_ROOT:-$HOME/.balancelab/esp-idf}"
IDF_TARGETS="esp32"

export IDF_PATH="$IDF_ROOT/$IDF_VERSION"
export IDF_TOOLS_PATH="$IDF_ROOT/tools"
STAMP="$IDF_PATH/.balancelab-installed"

case "${1:-}" in
  --print-export)
    echo "$IDF_PATH/export.sh"
    exit 0
    ;;
  --print-env)
    echo "export IDF_TOOLS_PATH=\"$IDF_TOOLS_PATH\"; . \"$IDF_PATH/export.sh\""
    exit 0
    ;;
  -h|--help)
    sed -n '2,17p' "$0"
    exit 0
    ;;
  "") ;;
  *)
    echo "Unknown option: $1 (try --help)" >&2
    exit 2
    ;;
esac

need() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "Missing prerequisite: $1. Install it first (see docs.espressif.com, 'Standard Toolchain Setup for Linux and macOS')." >&2
    exit 1
  }
}
for tool in git python3 cmake; do need "$tool"; done

if [ -f "$STAMP" ] && [ "$(cat "$STAMP")" = "$IDF_VERSION $IDF_TARGETS" ]; then
  echo "ESP-IDF $IDF_VERSION ($IDF_TARGETS) is already installed in $IDF_PATH."
else
  mkdir -p "$IDF_ROOT"
  if [ ! -d "$IDF_PATH/.git" ]; then
    echo "Cloning ESP-IDF $IDF_VERSION into $IDF_PATH (shallow, with submodules)..."
    tmp="$IDF_PATH.partial"
    rm -rf "$tmp"
    git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$IDF_VERSION" \
      --recurse-submodules --shallow-submodules \
      https://github.com/espressif/esp-idf.git "$tmp"
    mv "$tmp" "$IDF_PATH"
  else
    actual="$(git -C "$IDF_PATH" describe --tags --exact-match 2>/dev/null || true)"
    if [ "$actual" != "$IDF_VERSION" ]; then
      echo "$IDF_PATH exists but is at '${actual:-unknown}', not $IDF_VERSION. Remove it and run again." >&2
      exit 1
    fi
    git -C "$IDF_PATH" submodule update --init --recursive --depth 1 --quiet
  fi

  echo "Installing the ESP-IDF tools for $IDF_TARGETS into $IDF_TOOLS_PATH..."
  "$IDF_PATH/install.sh" "$IDF_TARGETS"
  echo "$IDF_VERSION $IDF_TARGETS" > "$STAMP"
  echo "ESP-IDF $IDF_VERSION installed."
fi

echo
echo "Activate it in your shell with:"
echo "  export IDF_TOOLS_PATH=\"$IDF_TOOLS_PATH\"; . \"$IDF_PATH/export.sh\""
