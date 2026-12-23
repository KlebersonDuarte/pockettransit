#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
jni_libs="$root/app/android/app/src/main/jniLibs"
kotlin_out="$root/rust/generated/kotlin"

cd "$root/rust"
"$root/scripts/generate-kotlin.sh" "$kotlin_out"

rm -rf "$jni_libs"
cargo ndk --platform 24 --target arm64-v8a --target x86_64 --output-dir "$jni_libs" \
  build --release --locked --package transit-bindings
