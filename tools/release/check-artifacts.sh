#!/usr/bin/env bash
# Checks that a folder holds exactly the installers of spec §14.1 and the list of the
# libraries inside the AppImage, then writes SHA256SUMS.txt.
# Usage: check-artifacts.sh folder
set -euo pipefail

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
)
status=0
for pattern in "${expected[@]}"; do
  # shellcheck disable=SC2206 # the pattern must expand
  matches=($pattern)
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
sha256sum -- "${files[@]}" | tee SHA256SUMS.txt
