# PocketTransit

Public transport directions calculated on the phone, without internet.

PocketTransit downloads a city once and answers in airplane mode: which bus to take, where to change and when to get off. The first city is Belo Horizonte, Brazil.

**Status:** in development. Part 1 of 7 proves an offline map and Rust code inside a React Native application.

## Structure

| Folder | Content |
|---|---|
| `app/` | React Native application and its Android project |
| `rust/` | Calculation core and the layer that exposes it to Kotlin |
| `scripts/` | Build scripts used locally and in CI |

## Build

Requirements: Linux, macOS or WSL, Node.js 24, JDK 21, Rust, [`cargo-ndk`](https://github.com/bbqsrc/cargo-ndk) 4.1.2 and the Android SDK with build tools 37.0.0 and NDK 28.2.13676358.

```bash
export ANDROID_HOME=~/Android/Sdk
export ANDROID_NDK_HOME=$ANDROID_HOME/ndk/28.2.13676358
./scripts/build-apk.sh
```

The script compiles the Rust core, generates its Kotlin layer, runs the Android unit tests, creates the release APK and checks it. The release APK is signed with the public debug key, so it is only for tests.

## Test

```bash
(cd rust && cargo test --workspace)
(cd app && npm ci && npm run typecheck && npm run lint && npm test)
```

## Data and licenses

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License. The map cut was made from the [Protomaps](https://protomaps.com) daily build of 2026-12-22.
- Map style: Protomaps Basemaps, BSD-3-Clause.
- Fonts: Anybody, Atkinson Hyperlegible Next and Noto Sans, SIL Open Font License. Texts in [`licenses/`](licenses/).

PocketTransit is not an official application of any city or transport company.
