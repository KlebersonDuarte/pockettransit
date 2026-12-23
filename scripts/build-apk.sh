#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"

"$root/scripts/build-rust-android.sh"

cd "$root/app"
[ -d node_modules ] || npm ci

cd android
./gradlew --no-daemon :app:testReleaseUnitTest :app:assembleRelease

"$root/scripts/check-apk.sh" app/build/outputs/apk/release/app-release.apk
