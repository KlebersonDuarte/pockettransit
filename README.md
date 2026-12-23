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

## Data and licenses

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License. The map cut was made from the [Protomaps](https://protomaps.com) daily build.

PocketTransit is not an official application of any city or transport company.
