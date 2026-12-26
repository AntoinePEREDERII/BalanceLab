#!/usr/bin/env bash
# Checks that a folder holds exactly the release files: the installers of spec §14.1, the list
# of the libraries inside the AppImage and the Link firmware of this checkout. Then writes
# SHA256SUMS.txt.
# Usage: check-artifacts.sh folder
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
cd "${1:?usage: check-artifacts.sh folder}"
shopt -s nullglob

expected=(
  'BalanceLab_*_x64-setup.exe'
  'BalanceLab_*_x64_*.msi'
  'BalanceLab_*_arm64-setup.exe'
  'BalanceLab_*_universal.dmg'
  'BalanceLab_*_amd64.AppImage'
  'BalanceLab_*_amd64.AppImage-libraries.tar.gz'
  'BalanceLab_*_amd64.deb'
  'balancelab-link-esp32.bin'
  'info.json'
)
status=0
for pattern in "${expected[@]}"; do
  matches=()
  for file in $pattern; do
    if [ -e "$file" ]; then matches+=("$file"); fi
  done
  if [ "${#matches[@]}" -ne 1 ] || [ ! -s "${matches[0]}" ]; then
    echo "::error::Expected one non-empty file for $pattern, found ${#matches[@]}: ${matches[*]-}"
    status=1
  fi
done
rm -f SHA256SUMS.txt
files=(*)
if [ "${#files[@]}" -ne "${#expected[@]}" ]; then
  echo "::error::Expected ${#expected[@]} files, found ${#files[@]}: ${files[*]-}"
  status=1
fi
[ "$status" -eq 0 ] || exit 1

# info.json describes the image: same version as the source, same checksum as the file.
fw_version=$(awk '$1 == "#define" && $2 ~ /^LINK_FW_(MAJOR|MINOR|PATCH)$/ { v = v sep $3; sep = "." }
  END { print v }' "$root/firmware/esp32-link/main/link_version.h")
fw_sha=$(sha256sum balancelab-link-esp32.bin | cut -d ' ' -f 1)
if ! jq -e --arg version "$fw_version" --arg sha "$fw_sha" \
  '.version == $version and .sha256 == $sha' info.json > /dev/null; then
  echo "::error::info.json does not match firmware $fw_version with SHA-256 $fw_sha:"
  cat info.json
  exit 1
fi
sha256sum -- "${files[@]}" | tee SHA256SUMS.txt
