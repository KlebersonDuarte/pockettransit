use transit_core::day::Day;
use transit_core::package::PackageError;
use transit_core::places::{Place, PlaceKind, Places, search_key};
use transit_core::timetable::{
    Agency, Coordinate, Info, Line, Pattern, PatternStop, Service, Stop, StopTime, Timetable, Trip,
    WalkLink, Wheelchair,
};

const HEADER_BYTES: usize = 16;

fn at(lat_e6: i32, lon_e6: i32) -> Coordinate {
    Coordinate { lat_e6, lon_e6 }
}

fn time(arrival: u32, departure: u32, estimated: bool) -> StopTime {
    StopTime {
        arrival,
        departure,
        estimated,
    }
}

fn stop(source_id: &str, position: Coordinate, wheelchair: Wheelchair) -> Stop {
    Stop {
        source_id: source_id.into(),
        name: format!("Praça {source_id}"),
        position,
        wheelchair,
    }
}

fn trip(departure: u32, profile: u32, source_id: &str) -> Trip {
    Trip {
        departure,
        profile,
        service: 0,
        source_id: source_id.into(),
    }
}

fn timetable() -> Timetable {
    let pattern_stop = |stop, can_board, can_leave| PatternStop {
        stop,
        can_board,
        can_leave,
    };
    Timetable {
        info: Info {
            city: "vila-ficticia".into(),
            city_name: "Vila Fictícia".into(),
            time_zone: "America/Sao_Paulo".into(),
            source_version: "1".into(),
            first_day: Day(20_000),
            last_day: Day(20_900),
        },
        agencies: vec![Agency {
            name: "Viação Invenção".into(),
            url: "https://example.org".into(),
        }],
        lines: vec![Line {
            source_id: "10".into(),
            short_name: "10A".into(),
            long_name: "Centro / Estação".into(),
            color: 0xff7f2a,
            agency: 0,
        }],
        stops: vec![
            stop("a", at(-19_900_000, -43_900_000), Wheelchair::Yes),
            stop("b", at(-19_901_000, -43_901_000), Wheelchair::No),
            stop("c", at(-19_950_000, -43_950_000), Wheelchair::Unknown),
        ],
        services: vec![Service {
            weekdays: 0b001_1111,
            first_day: Day(20_000),
            last_day: Day(20_900),
            exceptions: vec![(Day(20_005), false), (Day(20_010), true)],
        }],
        profiles: vec![
            vec![time(0, 0, false), time(60, 75, true), time(400, 400, false)],
            vec![time(0, 0, false), time(90, 90, true), time(500, 500, false)],
        ],
        patterns: vec![Pattern {
            line: 0,
            direction: 1,
            headsign: "Estação".into(),
            path: Some(0),
            stops: vec![
                pattern_stop(0, true, false),
                pattern_stop(1, true, true),
                pattern_stop(2, false, true),
            ],
            trips: vec![
                trip(21_600, 0, "10-1"),
                trip(21_600, 1, "10-2"),
                trip(100_000, 0, "night"),
            ],
        }],
        walk_links: vec![
            WalkLink {
                from: 0,
                to: 1,
                meters: 199,
            },
            WalkLink {
                from: 1,
                to: 0,
                meters: 199,
            },
        ],
        paths: vec![vec![
            at(-19_900_000, -43_900_000),
            at(-19_950_000, -43_950_000),
        ]],
    }
}

fn places() -> Places {
    Places {
        neighbourhoods: vec!["Centro".into()],
        places: vec![
            Place {
                name: "Mercado".into(),
                kind: PlaceKind::Shopping,
                neighbourhood: Some(0),
                position: at(-19_900_000, -43_900_000),
            },
            Place {
                name: "Rua das Árvores".into(),
                kind: PlaceKind::Street,
                neighbourhood: None,
                position: at(-19_910_000, -43_910_000),
            },
        ],
    }
}

fn with_new_checksum(mut bytes: Vec<u8>) -> Vec<u8> {
    let checksum = crc32fast::hash(&bytes[HEADER_BYTES..]);
    bytes[12..16].copy_from_slice(&checksum.to_le_bytes());
    bytes
}

struct Dice(u64);

impl Dice {
    fn below(&mut self, limit: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % limit as u64) as usize
    }
}

#[test]
fn reads_exactly_what_was_written() {
    let bytes = timetable().encode().unwrap();
    assert_eq!(Timetable::decode(&bytes).unwrap(), timetable());
    assert_eq!(timetable().encode().unwrap(), bytes);

    let bytes = places().encode().unwrap();
    assert_eq!(Places::decode(&bytes).unwrap(), places());
}

#[test]
fn tells_why_a_file_was_refused() {
    let bytes = timetable().encode().unwrap();

    assert_eq!(Timetable::decode(b""), Err(PackageError::NotAPackage));
    assert_eq!(
        Timetable::decode(&places().encode().unwrap()),
        Err(PackageError::NotAPackage)
    );
    let mut newer = bytes.clone();
    newer[4] = 2;
    assert_eq!(Timetable::decode(&newer), Err(PackageError::NewerVersion));
}

#[test]
fn ignores_a_section_it_does_not_know() {
    let mut bytes = timetable().encode().unwrap();
    let empty = [0x78, 0x01, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01];
    bytes.extend_from_slice(&900u16.to_le_bytes());
    bytes.extend_from_slice(&0u32.to_le_bytes());
    bytes.extend_from_slice(&(empty.len() as u32).to_le_bytes());
    bytes.extend_from_slice(&empty);
    bytes[6] += 1;
    let length = (bytes.len() - HEADER_BYTES) as u32;
    bytes[8..12].copy_from_slice(&length.to_le_bytes());

    assert_eq!(
        Timetable::decode(&with_new_checksum(bytes)),
        Ok(timetable())
    );
}

#[test]
fn refuses_every_cut_and_every_changed_byte() {
    let bytes = timetable().encode().unwrap();
    for length in 0..bytes.len() {
        assert!(Timetable::decode(&bytes[..length]).is_err(), "cut {length}");
    }
    for position in 0..bytes.len() {
        let mut changed = bytes.clone();
        changed[position] ^= 0x10;
        assert!(Timetable::decode(&changed).is_err(), "byte {position}");
    }
}

#[test]
fn survives_damage_with_a_valid_checksum() {
    let mut dice = Dice(0x9e37_79b9_7f4a_7c15);
    for sealed in [timetable().encode().unwrap(), places().encode().unwrap()] {
        for _ in 0..20_000 {
            let mut changed = sealed.clone();
            for _ in 0..=dice.below(4) {
                let position = HEADER_BYTES + dice.below(changed.len() - HEADER_BYTES);
                changed[position] = dice.below(256) as u8;
            }
            let changed = with_new_checksum(changed);
            let _ = Timetable::decode(&changed);
            let _ = Places::decode(&changed);
        }
    }
}

type Break = fn(&mut Timetable);

#[test]
fn refuses_contradictions() {
    let breaks: [(&str, Break); 14] = [
        ("missing stop", |t| t.patterns[0].stops[1].stop = 9),
        ("missing line", |t| t.patterns[0].line = 9),
        ("missing path", |t| t.patterns[0].path = Some(9)),
        ("missing service", |t| t.patterns[0].trips[0].service = 9),
        ("missing profile", |t| t.patterns[0].trips[0].profile = 9),
        ("missing agency", |t| t.lines[0].agency = 9),
        ("short profile", |t| {
            t.profiles[1].pop();
        }),
        ("time that goes back", |t| t.profiles[0][2].arrival = 70),
        ("trips out of order", |t| t.patterns[0].trips.swap(0, 2)),
        ("overtaking", |t| t.patterns[0].trips.swap(0, 1)),
        ("link to itself", |t| t.walk_links[0].to = 0),
        ("path with one point", |t| {
            t.paths[0].pop();
        }),
        ("impossible latitude", |t| {
            t.stops[0].position.lat_e6 = 90_000_001
        }),
        ("inverted days", |t| t.info.last_day = Day(1)),
    ];
    for (name, break_it) in breaks {
        let mut broken = timetable();
        break_it(&mut broken);
        assert_eq!(broken.encode(), Err(PackageError::Damaged), "{name}");
    }
}

#[test]
fn follows_weekdays_and_exceptions() {
    let service = &timetable().services[0];
    let monday = Day::from_ymd(2024, 10, 7).unwrap();

    assert_eq!(monday, Day(20_003));
    assert!(service.runs_on(monday));
    assert!(!service.runs_on(Day(20_005)), "removed Wednesday");
    assert!(!service.runs_on(Day(20_008)), "Saturday");
    assert!(service.runs_on(Day(20_010)), "added Monday");
    assert!(!service.runs_on(Day(19_998)), "before the first day");
    assert!(!service.runs_on(Day(20_901)), "after the last day");
}

#[test]
fn compares_names_as_a_person_types_them() {
    assert_eq!(search_key("  Estação  Vilarinho "), "estacao vilarinho");
    assert_eq!(search_key("Av. D'Ávila, 12-B"), "av d avila 12 b");
    assert_eq!(search_key("CONCEIC\u{327}A\u{303}O"), "conceicao");
    assert_eq!(search_key("---"), "");
}
