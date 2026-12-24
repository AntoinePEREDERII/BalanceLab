#!/usr/bin/env bash
# macOS architecture guard (spec §14.3): every Mach-O binary of the app must carry
# an arm64 and an x86_64 slice, so that Rosetta is never needed.
# Usage: check-macos-archs.sh path/to/BalanceLab.app
set -euo pipefail

app=${1:?usage: check-macos-archs.sh path/to/App.app}
[ -d "$app" ] || { echo "::error::Not a directory: $app"; exit 2; }

required="arm64 x86_64"
binaries=0
failures=0
while IFS= read -r -d '' path; do
  case $(file -b "$path") in *Mach-O*) ;; *) continue ;; esac
  binaries=$((binaries + 1))
  archs=$(lipo -archs "$path")
  missing=""
  for arch in $required; do
    case " $archs " in *" $arch "*) ;; *) missing="$missing $arch" ;; esac
  done
  if [ -n "$missing" ]; then
    failures=$((failures + 1))
    echo "::error::Missing slice:$missing in ${path#"$app"/} (has: $archs)"
  else
    echo "ok: ${path#"$app"/} ($archs)"
  fi
done < <(find "$app" -type f -print0)

if [ "$binaries" -eq 0 ]; then
  echo "::error::No Mach-O binary found in $app"
  exit 2
fi
echo "$binaries Mach-O binaries checked, $failures without every slice"
[ "$failures" -eq 0 ]
