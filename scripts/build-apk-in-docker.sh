#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/data/apk"
mkdir -p "$out"
if command -v cygpath > /dev/null; then
  root="$(cygpath -m "$root")"
  out="$(cygpath -m "$out")"
fi

docker build -t pockettransit-android "$root/tools/android"

# Only what is committed enters the build, as in a clean clone.
MSYS_NO_PATHCONV=1 docker run --rm --memory 7g \
  -v "$root:/repo:ro" -v "$out:/out" \
  -v pockettransit-android-gradle:/root/.gradle \
  -v pockettransit-android-npm:/root/.npm \
  -v pockettransit-android-cargo:/usr/local/cargo/registry \
  pockettransit-android bash -euc '
    git config --global --add safe.directory "*"
    git clone -q --no-hardlinks /repo /work
    cd /work
    ./scripts/build-apk.sh
    cp app/android/app/build/outputs/apk/release/app-release.apk /out/
    git log --oneline -1
  '
