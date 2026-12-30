mod support;

use std::fs;
use std::io::Cursor;
use std::process::Command;

use serde_json::Value;
use support::{Village, gzip, map, signing_key};
use transit_converter::config::City;
use transit_converter::gtfs::table::Archive;
use transit_converter::read_key;
use transit_core::day::Day;
use transit_core::places::{PlaceKind, Places};
use transit_core::plan::{DayKind, HolidayTimetable, service_day};
use transit_core::timetable::{Pattern, Timetable, Wheelchair};

fn timetable(village: &Village) -> Timetable {
    Timetable::decode(&village.convert().unwrap().timetable).unwrap()
}

fn pattern_of<'a>(timetable: &'a Timetable, trip: &str) -> &'a Pattern {
    timetable
        .patterns
        .iter()
        .find(|pattern| pattern.trips.iter().any(|other| other.source_id == trip))
        .unwrap()
}

fn times_of(timetable: &Timetable, trip: &str) -> Vec<(u32, u32, bool)> {
    let pattern = pattern_of(timetable, trip);
    let trip = pattern
        .trips
        .iter()
        .find(|other| other.source_id == trip)
        .unwrap();
    timetable.profiles[trip.profile as usize]
        .iter()
        .map(|time| {
            (
                trip.departure + time.arrival,
                trip.departure + time.departure,
                time.estimated,
            )
        })
        .collect()
}

fn stops_of(timetable: &Timetable, trip: &str) -> String {
    pattern_of(timetable, trip)
        .stops
        .iter()
        .map(|stop| timetable.stops[usize::from(stop.stop)].source_id.as_str())
        .collect()
}

#[test]
fn converts_the_trips_of_the_village() {
    let timetable = timetable(&Village::new());

    let lines: Vec<_> = timetable
        .lines
        .iter()
        .map(|line| (line.short_name.as_str(), line.color))
        .collect();
    assert_eq!(lines, [("10", 0xff7f2a), ("20", 0xffffff)]);
    assert_eq!(timetable.agencies[0].name, "Viação Invenção");
    assert_eq!(timetable.info.source_version, "7");
    assert_eq!(
        times_of(&timetable, "slow"),
        [
            (28_800, 28_800, false),
            (28_920, 28_920, true),
            (29_400, 29_460, true),
            (30_000, 30_000, false),
        ]
    );
    assert_eq!(times_of(&timetable, "night")[0].0, 25 * 3_600 + 600);
    assert_eq!(stops_of(&timetable, "slow"), "abcd");
    assert_eq!(stops_of(&timetable, "circle"), "acea");
    assert_eq!(stops_of(&timetable, "cut"), "ab");

    let ends = |trip| {
        let stops = &pattern_of(&timetable, trip).stops;
        let last = stops[stops.len() - 1];
        (
            (stops[0].can_board, stops[0].can_leave),
            (last.can_board, last.can_leave),
        )
    };
    assert_eq!(ends("slow"), ((true, false), (false, true)));
    assert_eq!(ends("circle"), ((true, true), (true, true)));
}

#[test]
fn separates_a_trip_that_passes_another() {
    let timetable = timetable(&Village::new());
    let together = pattern_of(&timetable, "slow");
    let trips: Vec<_> = together
        .trips
        .iter()
        .map(|trip| trip.source_id.as_str())
        .collect();
    assert_eq!(trips, ["slow", "late", "night"]);
    assert_eq!(pattern_of(&timetable, "fast").trips.len(), 1);
    assert_eq!(pattern_of(&timetable, "fast").stops, together.stops);
}

#[test]
fn estimates_the_trips_without_a_real_duration() {
    let village = Village::new()
        .replace("stop_times.txt", "fast,08:08:00,08:08:00", "fast,,")
        .replace(
            "stop_times.txt",
            "fast,08:12:00,08:12:00",
            "fast,08:05:00,08:05:00",
        );
    let timetable = timetable(&village);
    let times = times_of(&timetable, "fast");
    assert_eq!(times[0], (29_100, 29_100, false));
    assert!(times[1..].iter().all(|(_, _, estimated)| *estimated));
    let minutes = (times[3].0 - times[0].0) / 60;
    assert!((5..40).contains(&minutes), "{minutes} minutes");

    let report = village.convert().unwrap().report.to_string();
    assert!(report.contains("km/h: 1"), "{report}");
    assert!(
        village.convert().unwrap().timetable == village.reversed().convert().unwrap().timetable
    );
}

#[test]
fn describes_stops_and_days() {
    let timetable = timetable(&Village::new());
    let stops: Vec<_> = timetable
        .stops
        .iter()
        .map(|stop| (stop.name.as_str(), stop.wheelchair))
        .collect();
    assert_eq!(
        stops,
        [
            ("Escola", Wheelchair::No),
            ("Estação Norte plataforma 1", Wheelchair::Yes),
            ("Mirante", Wheelchair::Unknown),
            ("Praça Central, 10", Wheelchair::Yes),
            ("Rua das Flores, 20", Wheelchair::Unknown),
        ]
    );
    let links: Vec<_> = timetable
        .walk_links
        .iter()
        .map(|link| (link.from, link.to, link.meters))
        .collect();
    assert_eq!(links, [(3, 4, 272), (4, 3, 272)]);

    let service = pattern_of(&timetable, "slow").trips[0].service;
    let runs = |month, day| {
        let day = Day::from_ymd(2026, month, day).unwrap();
        timetable.services[usize::from(service)].runs_on(day)
    };
    assert!(runs(9, 8));
    assert!(!runs(9, 7), "holiday");
    assert!(!runs(9, 6), "Sunday");
}

#[test]
fn reports_every_problem_of_the_source() {
    let report = Village::new().convert().unwrap().report;
    let text = report.to_string();
    for line in [
        "Trips ignored: 5",
        "1 the service does not exist",
        "1 the service never runs",
        "1 no stop time",
        "1 a single stop",
        "1 times that go back",
        "Trips cut at the limit of the city: 1",
        "Stops outside the city: 1",
        "Stops without trips: 1",
        "Lines without trips: 1",
        "Stop times without trip: 1",
        "Days without service: 29",
    ] {
        assert!(text.contains(line), "'{line}' is not in\n{text}");
    }
    let holidays = &report.outlook.holidays_without_information;
    assert!(!holidays.contains(&Day::from_ymd(2026, 9, 7).unwrap()));
    assert!(holidays.contains(&Day::from_ymd(2026, 12, 25).unwrap()));
}

#[test]
fn finds_streets_and_places() {
    let places = Places::decode(&Village::new().convert().unwrap().places).unwrap();
    let found: Vec<_> = places
        .places
        .iter()
        .map(|place| (place.name.as_str(), place.kind, place.neighbourhood))
        .collect();
    assert_eq!(
        found,
        [
            ("Centro", PlaceKind::Neighbourhood, None),
            ("Mercado Velho", PlaceKind::Shopping, Some(0)),
            ("Rua das Flores", PlaceKind::Street, Some(0)),
        ]
    );
    let street = places.places[2].position;
    assert!((street.lat_e6 + 19_900_000).abs() < 10);
    assert!((street.lon_e6 + 43_898_000).abs() < 10);
}

#[test]
fn creates_the_same_bytes_from_the_same_content() {
    let original = Village::new().convert().unwrap();
    for other in [Village::new(), Village::new().reversed()] {
        let other = other.convert().unwrap();
        assert!(original.timetable == other.timetable);
        assert!(original.places == other.places);
    }
}

#[test]
fn removes_a_stop_with_a_wrong_position() {
    let mut village = Village::new().replace(
        "stops.txt",
        "-19.900000,-43.898000",
        "-19.940000,-43.898000",
    );
    village.city.area.south = -20.0;
    let package = village.convert().unwrap();
    let timetable = Timetable::decode(&package.timetable).unwrap();
    assert_eq!(stops_of(&timetable, "slow"), "acd");
    assert_eq!(times_of(&timetable, "slow")[1].0, 29_400);
    assert!(
        package
            .report
            .to_string()
            .contains("b Rua das Flores 20, in 10")
    );
}

#[test]
fn estimates_a_stop_that_no_bus_reaches_in_time() {
    let village = Village::new()
        .replace(
            "stops.txt",
            "c,Escola,-19.900000,-43.890000",
            "c,Escola,-19.900000,-43.884000",
        )
        .replace(
            "stop_times.txt",
            "slow,08:10:00,08:11:00",
            "slow,08:00:00,08:00:00",
        );
    let times = times_of(&timetable(&village), "slow");
    assert!(times[2].2);
    let report = village.convert().unwrap().report.to_string();
    assert!(report.contains("above 80 km/h, estimated: 1"), "{report}");
}

#[test]
fn a_few_changed_trips_do_not_describe_a_holiday() {
    let christmas = Day::from_ymd(2026, 12, 25).unwrap();
    let kind = |rows: &str| {
        let changed = format!("party,20260620,1\n{rows}");
        let village = Village::new().replace("calendar_dates.txt", "party,20260620,1", &changed);
        let missing = village.convert().unwrap().report.outlook;
        let kind = service_day(&timetable(&village), christmas, HolidayTimetable::Sunday).1;
        assert_eq!(
            missing.holidays_without_information.contains(&christmas),
            kind != DayKind::Regular
        );
        kind
    };
    assert_eq!(kind("party,20261225,1"), DayKind::HolidayAsSunday);
    assert_eq!(kind("week,20261225,2\nsunday,20261225,1"), DayKind::Regular);
}

#[test]
fn never_replaces_the_valid_timetable_with_a_future_one() {
    let future = Village::new().replace("feed_info.txt", "20260101", "20260801");
    assert!(future.error().contains("only starts on 2026-08-0"));

    let two_periods = Village::new()
        .replace("calendar.txt", "20261231", "20260630")
        .replace(
            "calendar.txt",
            "never,0,0,0,0,0,0,0,20260101,20260630",
            "never,1,1,1,1,1,0,0,20260715,20271231",
        )
        .replace("feed_info.txt", "20261231", "20271231")
        .replace("trips.txt", "r1,sunday,night", "r1,never,night");
    let info = timetable(&two_periods).info;
    assert!(info.first_day < Day::from_ymd(2026, 2, 1).unwrap());
    assert!(info.last_day < Day::from_ymd(2026, 7, 15).unwrap());
}

#[test]
fn an_isolated_date_does_not_revive_an_expired_timetable() {
    let mut village = Village::new()
        .replace("calendar.txt", "20261231", "20260531")
        .replace("calendar_dates.txt", "party,20260620,1", "party,20261225,1");
    village.now = 1_798_207_200; // 2026-12-25 12:00 UTC
    assert!(village.error().contains("the timetable ended on"));
}

#[test]
fn uses_the_date_of_the_city() {
    let mut village = Village::new();
    village.now = 1_782_865_800; // 2026-07-01 00:30 UTC
    let first = village.convert().unwrap().manifest;
    assert_eq!(first.created_on, "2026-06-30");
    village.now += 60;
    assert!(village.convert().unwrap().manifest.created_at > first.created_at);

    village.city.time_zone = "America/Nowhere".into();
    assert!(village.error().contains("time zone"));
}

#[test]
fn finds_a_damaged_tile_that_only_the_phone_draws() {
    let mut village = Village::new();
    let far = gzip(b"");
    village.map = map(&far);
    assert!(village.convert().is_ok());
    let mut damaged = far.clone();
    let checksum = damaged.len() - 5;
    damaged[checksum] ^= 1;
    village.map = map(&damaged);
    assert!(village.convert().is_err());
}

#[test]
fn stops_with_a_clear_error() {
    let cases = [
        (
            "agency.txt",
            "America/Sao_Paulo",
            "Europe/Lisbon",
            "time zone",
        ),
        (
            "agency.txt",
            "agency_timezone",
            "zone",
            "agency.txt has no column agency_timezone",
        ),
        (
            "stops.txt",
            "\nb,",
            "\na,",
            "stops.txt, line 3: the identifier is repeated",
        ),
        (
            "stops.txt",
            "-19.900000,-43.898000",
            "abc,-43.898000",
            "'abc' is not a coordinate",
        ),
        (
            "stops.txt",
            "-19.900000,-43.898000",
            "NaN,-43.898000",
            "'NaN' is not a coordinate",
        ),
        (
            "stops.txt",
            "-19.900000,-43.898000",
            "-199.0,-43.898000",
            "is not a coordinate",
        ),
        (
            "trips.txt",
            ",fast,",
            ",slow,",
            "trips.txt, line 3: the identifier is repeated",
        ),
        (
            "routes.txt",
            "\nr2,v,",
            "\nr2,w,",
            "the agency 'w' does not exist",
        ),
        ("routes.txt", "FF7F2A", "ORANGE", "'ORANGE' is not a color"),
        (
            "calendar.txt",
            "week,1,1",
            "week,1,3",
            "'3' is not a valid option",
        ),
        (
            "calendar.txt",
            "20260101,20261231",
            "20261231,20260101",
            "ends before it starts",
        ),
        (
            "calendar_dates.txt",
            "20260620",
            "20260631",
            "'20260631' is not a date",
        ),
        (
            "calendar_dates.txt",
            "party,20260620",
            "week,20260907",
            "the date is repeated",
        ),
        ("stop_times.txt", "08:12:00", "8h12", "'8h12' is not a time"),
        (
            "stop_times.txt",
            ",b,2,0,0,\nslow",
            ",b,x,0,0,\nslow",
            "'x' is not a number",
        ),
        (
            "stop_times.txt",
            "slow,,,b,2,0,0,",
            "slow,,,b",
            "stop_times.txt",
        ),
        (
            "feed_info.txt",
            "20261231",
            "20260301",
            "the timetable ended on 2026-03-01",
        ),
    ];
    for (file, from, to, expected) in cases {
        let error = Village::new().replace(file, from, to).error();
        assert!(error.contains(expected), "{file} {to}: {error}");
    }
}

#[test]
fn refuses_a_source_without_a_required_file() {
    for file in [
        "agency.txt",
        "routes.txt",
        "stops.txt",
        "trips.txt",
        "stop_times.txt",
    ] {
        let error = Village::new().without(file).error();
        assert_eq!(error, format!("the timetable has no {file}"));
    }
    let mut without_calendar = Village::new()
        .without("calendar.txt")
        .without("calendar_dates.txt");
    assert_eq!(
        without_calendar.error(),
        "the timetable has no calendar.txt"
    );

    without_calendar = Village::new()
        .without("feed_info.txt")
        .without("shapes.txt");
    assert!(timetable(&without_calendar).paths.is_empty());
}

#[test]
fn refuses_what_it_would_convert_wrongly() {
    let mut village = Village::new();
    village.files.insert(
        "frequencies.txt".into(),
        b"trip_id,start_time,end_time,headway_secs\nslow,06:00:00,09:00:00,600\n".to_vec(),
    );
    assert_eq!(village.error(), "frequencies.txt is not supported");

    let mut village = Village::new();
    village.files.insert(
        "routes.txt".into(),
        b"route_id,route_short_name\nr1,Esta\xe7\xe3o\n".to_vec(),
    );
    assert!(village.error().starts_with("routes.txt: "));

    let mut village = Village::new();
    village.city.most_ignored_trips_percent = 10.0;
    let error = village.error();
    assert!(
        error.starts_with("5 of 11 trips would be ignored"),
        "{error}"
    );
    assert!(error.contains("1 a single stop"));
}

#[test]
fn ignores_a_trip_with_a_missing_stop_or_repeated_position() {
    let missing = Village::new().replace(
        "stop_times.txt",
        "fast,08:12:00,08:12:00,d",
        "fast,08:12:00,08:12:00,z",
    );
    let text = missing.convert().unwrap().report.to_string();
    assert!(text.contains("1 a stop does not exist"));

    let repeated = Village::new().replace(
        "stop_times.txt",
        "fast,08:12:00,08:12:00,d,9",
        "fast,08:12:00,08:12:00,d,5",
    );
    let text = repeated.convert().unwrap().report.to_string();
    assert!(text.contains("1 two stops have the same position"));
}

#[test]
fn never_accepts_or_breaks_with_a_damaged_download() {
    let village = Village::new();
    let expected = village.convert().unwrap();
    let whole = village.zip();
    for length in (0..whole.len()).step_by(41) {
        assert!(
            village.convert_bytes(&whole[..length]).is_err(),
            "cut {length}"
        );
    }
    for position in (0..whole.len()).step_by(17) {
        let mut changed = whole.clone();
        changed[position] ^= 0x55;
        if let Ok(package) = village.convert_bytes(&changed) {
            let timetable = Timetable::decode(&package.timetable).unwrap();
            assert!(timetable.check().is_ok());
            assert_eq!(package.places, expected.places);
        }
    }
}

#[test]
fn never_breaks_with_a_damaged_map() {
    let whole = Village::new().map;
    let mut village = Village::new();
    for length in (0..whole.len()).step_by(7) {
        village.map = whole[..length].to_vec();
        assert!(village.convert().is_err(), "cut {length}");
    }
    for position in 0..whole.len() {
        village.map = whole.clone();
        village.map[position] ^= 0x55;
        let _ = village.convert();
    }
}

#[test]
fn limits_the_size_of_each_file() {
    let village = Village::new();
    let mut archive = Archive::new(Cursor::new(village.zip()), 100).unwrap();
    let error = archive.read("stops.txt", &["stop_id"], &[], |_| Ok(()));
    assert!(error.unwrap_err().to_string().contains("too large"));
}

#[test]
fn keeps_the_previous_package_when_it_cannot_save() {
    let village = Village::new();
    let package = village.convert().unwrap();
    let city = village.folder().join("out");
    let folder = city.join(&package.manifest.version);
    let key = signing_key();
    package.save(&city, &key).unwrap();
    package.save(&city, &key).unwrap();
    let before = fs::read(folder.join("timetable.ptk")).unwrap();
    assert!(before == package.timetable);

    let obstacle = folder.join("places.ptk.partial");
    fs::create_dir(&obstacle).unwrap();
    assert!(package.save(&city, &key).is_err());
    fs::remove_dir(&obstacle).unwrap();
    assert!(fs::read(folder.join("timetable.ptk")).unwrap() == before);
    assert_eq!(fs::read_dir(&folder).unwrap().count(), 3);
    assert_eq!(fs::read_dir(&city).unwrap().count(), 3);
}

#[test]
fn announces_the_files_that_a_phone_downloads() {
    let village = Village::new();
    let package = village.convert().unwrap();
    let key = signing_key();
    let envelope: Value = serde_json::from_str(&package.manifest.envelope(&key).unwrap()).unwrap();
    let signed = envelope["payload"].as_str().unwrap();
    let payload: Value = serde_json::from_str(signed).unwrap();

    assert_eq!(envelope["keyId"], "village");
    assert_eq!(envelope["signature"], key.sign(signed));

    assert_eq!(payload["city"], "vila-ficticia");
    assert_eq!(payload["formatVersion"], 1);
    assert_eq!(payload["createdOn"], "2026-06-01");
    assert_eq!(payload["lastDay"], "2026-12-31");
    assert_eq!(payload["sources"]["timetable"]["license"], "CC0-1.0");
    assert_eq!(payload["files"][2]["name"], "map.pmtiles");
    assert_eq!(payload["files"][2]["bytes"], village.map.len());
    let checksum = payload["files"][0]["sha256"].as_str().unwrap();
    assert_eq!(checksum.len(), 64);

    let version = &package.manifest.version;
    assert!(version.starts_with("20260601-"));
    assert_eq!(*version, Village::new().convert().unwrap().manifest.version);
    let changed = Village::new().replace("stops.txt", "Mirante", "Morro");
    assert_ne!(*version, changed.convert().unwrap().manifest.version);
}

#[test]
fn reads_the_signing_key_from_a_file() {
    let village = Village::new();
    let path = village.folder().join("2026-z.key");
    assert!(read_key(&path).is_err());
    fs::write(&path, format!("{}\r\n", "0a".repeat(32))).unwrap();
    let key = read_key(&path).unwrap();
    assert_eq!(key.id(), "2026-z");
    fs::write(&path, "0a".repeat(31)).unwrap();
    let error = read_key(&path).err().unwrap().to_string();
    assert!(error.contains("not a signing key"));
    assert!(!error.contains("0a0a"));
}

#[test]
fn refuses_a_wrong_city_configuration() {
    let text = fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/village/city.toml"
    ))
    .unwrap();
    for (from, to) in [
        ("vila-ficticia", "../other"),
        ("south = -19.95", "south = -19.0"),
        ("60.0", "101.0"),
        ("name =", "nome ="),
    ] {
        assert!(City::parse(&text.replace(from, to)).is_err(), "{to}");
    }
    for city in ["belo-horizonte", "porto-alegre"] {
        let path = format!("{}/../../cities/{city}.toml", env!("CARGO_MANIFEST_DIR"));
        assert_eq!(City::read(path.as_ref()).unwrap().id, city);
    }
}

#[test]
fn the_command_tells_success_and_failure() {
    let mut village = Village::new();
    let current = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let year = Day((current / 86_400) as i32).ymd().0.max(2026);
    for file in ["calendar.txt", "feed_info.txt"] {
        village = village.replace(file, "20261231", &format!("{}1231", year + 1));
    }
    let (timetable, map) = village.write(&village.zip());
    let key = village.folder().join("village.key");
    fs::write(&key, "17".repeat(32)).unwrap();
    let run = |map: &std::path::Path| {
        Command::new(env!("CARGO_BIN_EXE_pockettransit-convert"))
            .args([
                "--city",
                concat!(env!("CARGO_MANIFEST_DIR"), "/tests/village/city.toml"),
            ])
            .arg("--timetable")
            .arg(&timetable)
            .arg("--map")
            .arg(map)
            .arg("--out")
            .arg(village.folder())
            .arg("--key")
            .arg(&key)
            .output()
            .unwrap()
    };
    let failure = run(&timetable);
    assert_eq!(failure.status.code(), Some(1));
    assert!(String::from_utf8_lossy(&failure.stderr).contains("error: map"));
    assert!(!village.folder().join("vila-ficticia").exists());

    let success = run(&map);
    assert!(success.status.success());
    let report = fs::read(village.folder().join("vila-ficticia/report.txt")).unwrap();
    assert!(success.stdout.starts_with(&report));
    let shown = String::from_utf8(success.stdout).unwrap();
    assert!(shown.contains(&signing_key().public()));
    assert!(!shown.contains(&"17".repeat(32)));
}
