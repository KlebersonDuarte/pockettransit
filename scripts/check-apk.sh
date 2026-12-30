#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
apk="$1"
tools="$ANDROID_HOME/build-tools/37.0.0"
readelf="$(ls "$ANDROID_NDK_HOME"/toolchains/llvm/prebuilt/*/bin/llvm-readelf)"
allowed='^android\.permission\.(INTERNET|ACCESS_NETWORK_STATE|ACCESS_COARSE_LOCATION|ACCESS_FINE_LOCATION|FOREGROUND_SERVICE|FOREGROUND_SERVICE_LOCATION|POST_NOTIFICATIONS|POST_PROMOTED_NOTIFICATIONS|VIBRATE|WAKE_LOCK)$|DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION$'
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failed=0

"$tools/zipalign" -c -P 16 4 "$apk" || { echo "APK is not aligned to 16 KB"; failed=1; }

unzip -q "$apk" 'lib/*' 'assets/*' -d "$work"

for abi in arm64-v8a x86_64; do
  [ -f "$work/lib/$abi/libtransit_core_ffi.so" ] || { echo "Rust library missing for $abi"; failed=1; }
done

while read -r library; do
  while read -r alignment; do
    if (( alignment < 16384 )); then
      echo "$(basename "$library") is aligned to $alignment"
      failed=1
    fi
  done < <("$readelf" -lW "$library" | awk '$1 == "LOAD" { print $NF }')
done < <(find "$work/lib" -name '*.so')

node "$root/tools/licenses/check-libraries.mjs" "$work/lib" || failed=1

[ -s "$work/assets/map/sprites/light.json" ] || { echo "Map drawings missing"; failed=1; }

while read -r permission; do
  if ! [[ "$permission" =~ $allowed ]]; then
    echo "Unexpected permission: $permission"
    failed=1
  fi
done < <("$tools/aapt2" dump permissions "$apk" | sed -n "s/^uses-permission: name='\([^']*\)'.*/\1/p")

manifest="$("$tools/aapt2" dump xmltree --file AndroidManifest.xml "$apk")"
[[ "$manifest" == *dataExtractionRules* ]] || {
  echo "Private files can be copied to another phone"
  failed=1
}

(( failed == 0 )) && echo "APK checked: $(du -h "$apk" | cut -f1)"
exit "$failed"
