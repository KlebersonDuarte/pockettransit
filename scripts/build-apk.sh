#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"

"$root/scripts/build-rust-android.sh"

cd "$root/app"
[ -d node_modules ] || npm ci

cd android
./gradlew --no-daemon testReleaseUnitTest assembleRelease

"$root/scripts/check-apk.sh" app/build/outputs/apk/release/app-release.apk
