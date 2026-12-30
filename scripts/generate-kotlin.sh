#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-$root/rust/generated/kotlin}"

cd "$root/rust"
cargo build --locked --package transit-bindings
extension=so
[ "$(uname)" = Darwin ] && extension=dylib
library="${CARGO_TARGET_DIR:-$root/rust/target}/debug/libtransit_core_ffi.$extension"

rm -rf "$out"
cargo run --quiet --locked --package uniffi-bindgen -- \
  generate "$library" --language kotlin --no-format --out-dir "$out"
