#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$root/data"
if command -v cygpath > /dev/null; then root="$(cygpath -m "$root")"; fi

docker build -t pockettransit-android "$root/tools/android"

MSYS_NO_PATHCONV=1 docker run --rm --memory 5g \
  -v "$root:/repo:ro" -v "$root/data:/out" \
  -v pockettransit-android-gradle:/root/.gradle \
  -v pockettransit-android-npm:/root/.npm \
  -v pockettransit-android-cargo:/usr/local/cargo/registry \
  pockettransit-android bash -euc '
    git config --global --add safe.directory "*"
    git clone -q --no-hardlinks /repo /work
    cd /work/app
    npm ci --no-audit --no-fund > /dev/null
    npx react-native bundle --platform android --dev false --entry-file index.js \
      --bundle-output /tmp/app.js --sourcemap-output /tmp/app.map > /dev/null
    (cd android && ./gradlew -q :app:dependencies --configuration releaseRuntimeClasspath) > /tmp/gradle.txt
    cd ..
    mkdir -p app/src/licenses
    node tools/licenses/generate.mjs /tmp/app.map /tmp/gradle.txt
    cp app/src/licenses/licenses.json /out/
  '
mv "$root/data/licenses.json" "$root/app/src/licenses/licenses.json"
