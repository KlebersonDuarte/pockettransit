//! `contracts/guide.json` is also read by the tests of the screens.

use std::path::Path;
use std::{env, fs};

use serde_json::{Value, json};
use transit_core_ffi::{CoreError, TripGuide};

fn course() -> Value {
    json!({
        "day": "2026-06-10",
        "timeZone": "America/Sao_Paulo",
        "rides": [{
            "line": "101",
            "headsign": "Estação Norte",
            "stops": [
                { "name": "Praça Central, 10", "lat": -19.9, "lon": -43.9, "second": 28_800 },
                { "name": "Escola", "lat": -19.9, "lon": -43.89, "second": 28_980 },
                { "name": "Estação Norte", "lat": -19.9, "lon": -43.88, "second": 29_220 },
            ],
            "path": [[-43.9, -19.9], [-43.88, -19.9]],
        }],
        "destination": { "name": "Biblioteca", "lat": -19.901, "lon": -43.88 },
        "arrival": 29_400,
    })
}

fn parse(update: Result<String, CoreError>) -> Value {
    serde_json::from_str(&update.unwrap()).unwrap()
}

#[test]
fn answers_as_the_phone_expects() {
    let course = course();
    let guide = TripGuide::new(&course.to_string(), None, 28_790).unwrap();
    let mut updates = vec![json!({ "at": "start", "update": parse(guide.tick(28_790)) })];
    let mut second = 28_800;
    let mut lon = -43.9;
    let mut keep = |at: &str, update: &Value| updates.push(json!({ "at": at, "update": update }));
    let mut alerts = 0;
    while lon < -43.88 {
        second += 2;
        lon += 0.0002;
        let update = parse(guide.read(second, -19.9, lon, 6.0));
        if alerts == 0 && lon > -43.894 {
            keep("riding", &update);
            alerts = 1;
        }
        if !update["events"].as_array().unwrap().is_empty() {
            keep("getOff", &update);
            alerts += 1;
        }
    }
    assert_eq!(alerts, 2);
    keep("lost", &parse(guide.tick(second + 90)));
    keep("over", &parse(guide.tick(second + 3_600)));

    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../contracts/guide.json");
    let current = json!({ "course": course, "updates": updates });
    if env::var_os("UPDATE_CONTRACTS").is_some() {
        fs::write(
            &path,
            serde_json::to_string_pretty(&current).unwrap() + "\n",
        )
        .unwrap();
    }
    let saved: Value = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
    assert_eq!(saved, current);
}

#[test]
fn continues_after_the_application_was_closed() {
    let course = course().to_string();
    let guide = TripGuide::new(&course, None, 28_800).unwrap();
    for step in 1..30 {
        guide
            .read(28_800 + 2 * step, -19.9, -43.9 + 0.0002 * step as f64, 6.0)
            .unwrap();
    }
    let saved = guide.save().unwrap();
    let again = TripGuide::new(&course, Some(saved.clone()), 0).unwrap();
    assert_eq!(again.save().unwrap(), saved);
    assert_eq!(again.tick(28_870).unwrap(), guide.tick(28_870).unwrap());
}

#[test]
fn refuses_a_trip_that_cannot_be_followed() {
    let mut empty = course();
    empty["rides"] = json!([]);
    let mut outside = course();
    outside["rides"][0]["path"][0] = json!([-43.9, 190.0]);
    for course in ["", "{}", &empty.to_string(), &outside.to_string()] {
        assert!(matches!(
            TripGuide::new(course, None, 0),
            Err(CoreError::WrongQuestion { .. })
        ));
    }
    let damaged = TripGuide::new(&course().to_string(), Some("{".into()), 0);
    assert!(damaged.is_err());
    let guide = TripGuide::new(&course().to_string(), None, 28_800).unwrap();
    for (lat, lon) in [(f64::NAN, -43.9), (-19.9, f64::INFINITY), (91.0, 0.0)] {
        let update = parse(guide.read(28_802, lat, lon, 5.0));
        assert_eq!(update, parse(guide.tick(28_802)));
    }
    parse(guide.read(28_802, -19.9, -43.9, f64::NAN));
}
