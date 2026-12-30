# PocketTransit

Public transport directions calculated on the phone, without internet.

PocketTransit downloads a city once and answers in airplane mode: which bus to take, where to change and when to get off, with an alert before the stop even with the screen off. With internet, it also shows the live buses and updates the timetable. The cities are Belo Horizonte and Porto Alegre, Brazil, and a new one needs only a configuration file.

**Status:** complete for Android, and tested on a virtual phone. It was not tried yet on a real bus, and there is no public server: everything runs on your computer.

## Structure

| Folder | Content |
|---|---|
| `app/` | React Native application and its Android project |
| `rust/core` | Calculation core and the package format |
| `rust/bindings`, `rust/bindgen` | Layer that exposes the core to Kotlin |
| `rust/converter` | Command that creates a city package |
| `server/` | Elixir and Phoenix server: gives the cities and the live buses |
| `cities/` | One configuration file for each city |
| `contracts/` | Example questions and answers between Rust and the screens, checked by the tests of both |
| `tools/` | Independent check of a package, independent route calculator, load test, list of licenses and Android build image |
| `scripts/` | Build scripts used locally and in CI |

## Build

Requirements: Linux, macOS or WSL, Node.js 24, JDK 21, Rust, [`cargo-ndk`](https://github.com/bbqsrc/cargo-ndk) 4.1.2 and the Android SDK with build tools 37.0.0 and NDK 28.2.13676358.

```bash
export ANDROID_HOME=~/Android/Sdk
export ANDROID_NDK_HOME=$ANDROID_HOME/ndk/28.2.13676358
./scripts/build-apk.sh
```

With only Docker, on any system, `./scripts/build-apk-in-docker.sh` does the same with the committed code and writes `data/apk/app-release.apk`. The first time downloads about 3 GB.

The script compiles the Rust core, generates its Kotlin layer, runs the Android unit tests, creates the release APK and checks it. The release APK is signed with the public debug key, so it is only for tests.

## Create a city package

The converter reads a timetable in the [GTFS](https://gtfs.org) format and a [PMTiles](https://docs.protomaps.com/pmtiles/) map with the Protomaps layers. It writes `timetable.ptk`, `places.ptk` and a report with every problem found in the source.

```bash
mkdir -p data ~/.pockettransit
# Use a new name: the command would replace an existing key
openssl rand -hex 32 > ~/.pockettransit/my-key.key
# Save the timetable of the city as data/bh.zip, from the address in cities/belo-horizonte.toml
# Protomaps keeps only recent maps, so use the date of a recent day
pmtiles extract https://build.protomaps.com/20261222.pmtiles data/bh.pmtiles --bbox=-44.07,-20.04,-43.85,-19.77
(cd rust && cargo run --release -p transit-converter -- \
  --city ../cities/belo-horizonte.toml --timetable ../data/bh.zip --map ../data/bh.pmtiles --out ../data/out \
  --key ~/.pockettransit/my-key.key)
python tools/check_package.py data/bh.zip data/out/belo-horizonte
```

| City | Source | Package | Trips | Time and memory |
|---|---|---|---|---|
| Belo Horizonte | 514 MB of stop times | 4.0 MB + 0.4 MB of places | 113,807 | 15 s, 353 MB |
| Porto Alegre | 42 MB of stop times | 0.5 MB + 0.3 MB of places | 28,896 | 4 s, 78 MB |

The manifest of the package is signed with Ed25519. The application refuses a city that is not signed by a key of [`manifest.rs`](rust/bindings/src/manifest.rs), changed on the way, or older than the installed one. The converter prints the public key. Add its line there and build the application again, otherwise the phone refuses your city. The secret never enters Git, the application or the server.

Porto Alegre publishes 12,240 trips that arrive at the minute they leave. Above 80 km/h, the converter keeps only the departure and estimates the other times by distance, at the usual speed of the possible trips of the city. The application marks them as approximate. The same happens to a stop in the middle that no bus reaches in time, even in a straight line: 36 times in Belo Horizonte, none in Porto Alegre.

A timetable that has not started yet is refused, so a phone never loses the one in use.

Measured in December 2026. The same source always creates identical timetable and places files. Only the manifest changes, because it keeps the moment of creation. The last command compares random trips with the original files and shares no code with the converter.

## Serve the cities to a phone

The application downloads the city from `http://127.0.0.1:4080`. On a phone or virtual phone connected by USB, `adb reverse` brings it to this computer.

```bash
docker compose up -d --build
curl http://127.0.0.1:4080/v1/cities/belo-horizonte/manifest
adb reverse tcp:4080 tcp:4080
adb install app/android/app/build/outputs/apk/release/app-release.apk
```

After the download, the application works with the server and the network turned off. To use another address, set `ORG_GRADLE_PROJECT_citiesServer=https://…` before building. Without HTTPS, only this computer is accepted.

## Calculate routes

`rust/core/src/plan` answers with every option that no other beats in departure, arrival and number of buses. It uses [RAPTOR](https://www.microsoft.com/en-us/research/publication/round-based-public-transit-routing/) over a range of departures, from the last to the first, and the same code with time reversed answers "arrive by".

`tools/oracle` is a second calculator, only for tests. It uses another algorithm (Connection Scan) in another language, and also follows each option of the core step by step.

```bash
python -m venv .venv && . .venv/bin/activate && pip install -r tools/oracle/requirements.txt
python tools/oracle/oracle.py searches data/bh.zip data/out/belo-horizonte data/searches.tsv
(cd rust && cargo run --release -p transit-core --example search -- \
  ../data/out/belo-horizonte/*/timetable.ptk ../data/searches.tsv ../data/answers.tsv)
python tools/oracle/oracle.py compare data/bh.zip data/out/belo-horizonte data/searches.tsv data/answers.tsv
```

## Live buses

Belo Horizonte publishes where its buses are. The server reads that file every 30 seconds, only while somebody watches, and sends each phone the lines of the open trip over a Phoenix Channel. The phone finds in the timetable which buses still pass at the stop, and how many stops away they are, so the server never knows where the person is.

- Copy `.env.example` to `.env` and write the address of the source. Without it, everything else works.
- The age of a position comes from the clock of the server. After five minutes, the position disappears.
- When the source or the server stops, the trip stays as it was. Live buses never change the calculated times.
- There is no database, and no address, line or person in the logs.
- One address can open 10 connections. `MOST_CONNECTIONS` changes it. Behind a proxy, write its address in `TRUSTED_PROXIES`, so that each person is counted apart.

In a comparison with 470 real buses and the original files of the city, an independent calculation agreed about the stops left for 468 of them. In the other 2, the line passes twice through the same street and the two methods chose different passages.

On national holidays the city labels its buses with weekday trips, so near a street fair some buses do not appear. The application shows nothing instead of a guess.

## Follow a trip

`rust/core/src/guide` receives the time and the location and answers with the stage of the trip, the stops left and the events. It has no Android inside, so its tests simulate thousands of trips with noise and tunnels in seconds. A foreground service in Kotlin (`app/android/.../guide`) feeds it with the screen off and shows the notifications.

- The alert happens when the bus leaves the stop before the right one, or 400 m before it, whichever comes first.
- Without GPS, the trip follows the timetable and says so.
- The location never leaves the phone. The trip in progress is deleted when it ends, or the next time the application opens, when six hours have passed since the arrival.

The alert is a help and can fail. The application says it before the first trip.

## Test

```bash
(cd rust && cargo test --workspace)
(cd app && npm ci && npm run typecheck && npm run lint && npm test)
(cd server && mix deps.get && mix test)
```

The load test starts its own server in Docker, with an invented source of buses, and checks that every phone received the last position of every bus of its lines:

```bash
node tools/load/load.mjs 500 95
```

## Data and licenses

The code is available under the [Apache License 2.0](LICENSE). Data, map style and fonts keep their own licenses:

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License. The map cut was made from the [Protomaps](https://protomaps.com) daily build of 2026-12-22.
- Timetables: open data of [Belo Horizonte](https://dados.pbh.gov.br) and [Porto Alegre](https://dadosabertos.poa.br), Creative Commons Attribution. They are not stored in this repository. The tests use an invented city.
- Map style: Protomaps Basemaps, BSD-3-Clause.
- Fonts: Anybody, Atkinson Hyperlegible Next and Noto Sans, SIL Open Font License. Texts in [`licenses/`](licenses/).

- Libraries: the application shows the full license of everything inside it. `scripts/update-licenses.sh` creates that list from the bundle, the Rust crates and the Gradle libraries of a real build, and fails when a text is missing. The check of the APK also fails when a native library has unknown contents.

PocketTransit is not an official application of any city or transport company.
