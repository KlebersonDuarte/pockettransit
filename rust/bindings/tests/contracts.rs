//! The files in `contracts` are also read by the tests of the screens.
//! Run with `UPDATE_CONTRACTS=1` after changing an answer.

#[allow(dead_code)]
#[path = "../../converter/tests/support/mod.rs"]
mod support;

use std::path::{Path, PathBuf};
use std::{env, fs};

use serde_json::{Value, json};
use support::{Village, signing_key};
use transit_core_ffi::{City, CoreError};

fn open() -> (Village, PathBuf, City) {
    let village = Village::new();
    let package = village.convert().unwrap();
    let folder = village.folder().join("city");
    package.save(&folder, &signing_key()).unwrap();
    let version = folder.join(&package.manifest.version);
    let city = City::open(version.to_str().unwrap()).unwrap();
    (village, version, city)
}

fn ask(city: &City, question: &Value) -> Value {
    serde_json::from_str(&city.ask(&question.to_string()).unwrap()).unwrap()
}

#[test]
fn answers_as_the_screens_expect() {
    let (_village, _, city) = open();
    let square = json!({ "lat": -19.9, "lon": -43.9 });
    let station = json!({ "lat": -19.9, "lon": -43.88 });
    let morning = json!({ "day": "2026-06-10", "second": 28_000 });
    let plan = |from: &Value, to: &Value, moment: &Value| {
        json!({
            "ask": "plan", "from": from, "to": to, "moment": moment,
            "when": "leaveAfter", "holiday": "sunday",
        })
    };
    let holiday = json!({ "day": "2026-12-25", "second": 28_000 });
    let questions = [
        ("info", json!({ "ask": "info" })),
        (
            "find",
            json!({ "ask": "find", "text": "flores 20", "near": square, "limit": 5 }),
        ),
        (
            "nearest-stop",
            json!({ "ask": "nearestStop", "point": square }),
        ),
        (
            "nearest-stop-none",
            json!({ "ask": "nearestStop", "point": { "lat": 0, "lon": 0 } }),
        ),
        ("plan", plan(&square, &station, &morning)),
        ("plan-holiday", plan(&square, &station, &holiday)),
        (
            "plan-outside",
            plan(&square, &json!({ "lat": -23.5, "lon": -46.6 }), &morning),
        ),
        (
            "plan-walk",
            plan(&square, &json!({ "lat": -19.9, "lon": -43.899 }), &morning),
        ),
        (
            "departures",
            json!({ "ask": "departures", "stop": 2, "moment": morning, "holiday": "sunday" }),
        ),
        (
            "departures-holiday",
            json!({ "ask": "departures", "stop": 2, "moment": holiday, "holiday": "sunday" }),
        ),
    ];
    let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../contracts");
    let mut answers: Vec<(&str, Value, Value)> = questions
        .into_iter()
        .map(|(name, question)| {
            let answer = ask(&city, &question);
            (name, question, answer)
        })
        .collect();
    let ride = answers
        .iter()
        .filter(|(name, _, _)| *name == "plan")
        .flat_map(|(_, _, answer)| answer["journeys"][0][0]["steps"].as_array().unwrap())
        .find(|step| step["step"] == "ride")
        .map(|step| {
            json!({
                "ask": "ride", "pattern": step["pattern"], "trip": step["trip"],
                "board": step["board"], "leave": step["leave"],
            })
        })
        .unwrap();
    let coming = json!({
        "ask": "coming", "pattern": ride["pattern"], "board": 3, "leave": 3, "buses": [],
    });
    assert_eq!(ask(&city, &coming), json!([]));
    let bus = |vehicle, trip, lon, second| json!({ "vehicle": vehicle, "trip": trip, "lat": -19.9, "lon": lon, "second": second });
    let coming = json!({
        "ask": "coming", "pattern": ride["pattern"], "board": 2, "leave": 3,
        "buses": [
            bus("21302", "slow", -43.897, 28_900),
            bus("21303", "late", -43.9, 30_000),
            bus("21304", "fast", -43.885, 29_280),
            bus("21305", "nobody", -43.895, 28_900),
        ],
    });
    let answer = ask(&city, &coming);
    answers.push(("coming", coming, answer));
    let answer = ask(&city, &ride);
    answers.push(("ride", ride, answer));

    for (name, question, answer) in answers {
        let path = folder.join(format!("{name}.json"));
        let current = json!({ "question": question, "answer": answer });
        if env::var_os("UPDATE_CONTRACTS").is_some() {
            let text = serde_json::to_string_pretty(&current).unwrap();
            fs::write(&path, text + "\n").unwrap();
        }
        let saved: Value = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(saved, current, "{name}");
    }
}

#[test]
fn refuses_a_wrong_question_without_breaking() {
    let (_village, _, city) = open();
    for question in [
        "",
        "{}",
        "[]",
        r#"{"ask":"other"}"#,
        r#"{"ask":"nearestStop","point":{"lat":100,"lon":0}}"#,
        r#"{"ask":"nearestStop","point":{"lat":null,"lon":0}}"#,
        r#"{"ask":"departures","stop":999,"moment":{"day":"2026-06-10","second":0},"holiday":"sunday"}"#,
        r#"{"ask":"departures","stop":0,"moment":{"day":"2026-02-30","second":0},"holiday":"sunday"}"#,
        r#"{"ask":"departures","stop":0,"moment":{"day":"2026-06","second":0},"holiday":"sunday"}"#,
        r#"{"ask":"ride","pattern":999,"trip":0,"board":0,"leave":1}"#,
        r#"{"ask":"coming","pattern":999,"board":0,"leave":1,"buses":[]}"#,
        r#"{"ask":"coming","pattern":0,"board":0,"leave":99,"buses":[]}"#,
        r#"{"ask":"coming","pattern":0,"board":0,"leave":1,"buses":[{"vehicle":"1","trip":"a","lat":99,"lon":0,"second":0}]}"#,
    ] {
        let answer = city.ask(question);
        assert!(
            matches!(answer, Err(CoreError::WrongQuestion { .. })),
            "{question}"
        );
    }
}

#[test]
fn explains_files_that_cannot_be_opened() {
    let (_village, version, _) = open();
    let open = || City::open(version.to_str().unwrap()).err().unwrap();
    let places = version.join("places.ptk");
    let mut bytes = fs::read(&places).unwrap();
    bytes[4] = 9;
    fs::write(&places, &bytes).unwrap();
    assert_eq!(open(), CoreError::NewerVersion);
    bytes[4] = 1;
    bytes.pop();
    fs::write(&places, &bytes).unwrap();
    assert_eq!(open(), CoreError::Damaged);
    fs::remove_file(&places).unwrap();
    assert_eq!(open(), CoreError::Unreadable);
}

#[test]
fn draws_every_stop_on_the_map() {
    let (_village, _, city) = open();
    let layer: Value = serde_json::from_str(&city.stops_layer()).unwrap();
    let features = layer["features"].as_array().unwrap();
    assert_eq!(features.len(), 5);
    assert_eq!(features[4]["properties"]["stop"], 4);
    assert_eq!(features[0]["geometry"]["type"], "Point");
}
