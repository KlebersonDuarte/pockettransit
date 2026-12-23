use transit_core::Point;
use transit_core::day::Day;
use transit_core::find::{Finder, Found, FoundKind};
use transit_core::places::{Place, PlaceKind, Places};
use transit_core::timetable::{Coordinate, Info, Stop, Timetable, Wheelchair};

fn at(north: i32, east: i32) -> Coordinate {
    Coordinate {
        lat_e6: north * 1_000,
        lon_e6: east * 1_000,
    }
}

fn finder() -> Finder {
    let stops = [
        ("Rua da Bahia, 1022", at(0, 0)),
        ("Rua da Bahia, 1320", at(3, 0)),
        ("Rua da Bahia, 1320", at(3, 1)),
        ("Rua da Bahia, 9", at(-9, 0)),
        ("Estação Pampulha - Plataforma A1", at(50, 0)),
        ("Avenida João XXIII, 65", at(60, 0)),
    ];
    let places = [
        ("Rua da Bahia", PlaceKind::Street, at(1, 0)),
        ("Rua Bahia", PlaceKind::Street, at(90, 0)),
        ("Bahia", PlaceKind::Neighbourhood, at(80, 0)),
        ("Bar da Rua Bahia", PlaceKind::Food, at(85, 0)),
        ("Praça 7 de Setembro", PlaceKind::Nature, at(5, 0)),
        ("Praça Sete Lagoas", PlaceKind::Street, at(70, 0)),
        ("Praça da Liberdade", PlaceKind::Street, at(-10, 0)),
        ("Estação Pampulha", PlaceKind::Transport, at(50, 0)),
        ("Avenida Longa", PlaceKind::Street, at(10, 0)),
        ("Avenida Longa", PlaceKind::Street, at(20, 0)),
        ("Avenida Longa", PlaceKind::Street, at(30, 0)),
        ("Avenida Longa", PlaceKind::Street, at(40, 0)),
        ("Centro", PlaceKind::Neighbourhood, at(0, 5)),
    ];
    let day = Day(0);
    let timetable = Timetable {
        info: Info {
            city: String::new(),
            city_name: String::new(),
            time_zone: String::new(),
            source_version: String::new(),
            first_day: day,
            last_day: day,
        },
        agencies: Vec::new(),
        lines: Vec::new(),
        stops: stops
            .map(|(name, position)| Stop {
                source_id: String::new(),
                name: name.into(),
                position,
                wheelchair: Wheelchair::Unknown,
            })
            .into(),
        services: Vec::new(),
        profiles: Vec::new(),
        patterns: Vec::new(),
        walk_links: Vec::new(),
        paths: Vec::new(),
    };
    let places = Places {
        neighbourhoods: Vec::new(),
        places: places
            .map(|(name, kind, position)| Place {
                name: name.into(),
                kind,
                neighbourhood: None,
                position,
            })
            .into(),
    };
    Finder::new(&timetable, &places)
}

fn names(found: &[Found]) -> Vec<&str> {
    found.iter().map(|found| found.name.as_str()).collect()
}

fn first(text: &str) -> String {
    let found = finder().find(text, None, 5);
    found
        .first()
        .map(|found| found.name.clone())
        .unwrap_or_default()
}

#[test]
fn understands_what_a_person_types() {
    for (text, expected) in [
        ("rua da bahia", "Rua da Bahia"),
        ("RUA  DA BAHÍA ", "Rua da Bahia"),
        ("r. da bahia", "Rua da Bahia"),
        ("rua bahia", "Rua Bahia"),
        ("bahia", "Bahia"),
        ("praça sete", "Praça 7 de Setembro"),
        ("praca 7", "Praça 7 de Setembro"),
        ("pca liberdade", "Praça da Liberdade"),
        ("liberd", "Praça da Liberdade"),
        ("av joao xxiii", "Avenida João XXIII, 65"),
        ("pampulha estacao", "Estação Pampulha"),
    ] {
        assert_eq!(first(text), expected, "{text}");
    }
}

#[test]
fn a_house_number_finds_the_nearest_stop_of_the_street() {
    for (text, expected) in [
        ("rua da bahia 1200", "Rua da Bahia, 1320"),
        ("rua da bahia, 1100", "Rua da Bahia, 1022"),
        ("bahia 12", "Rua da Bahia, 9"),
    ] {
        let found = finder().find(text, None, 5);
        assert!(names(&found)[..2].contains(&expected), "{text}: {found:?}");
        assert!(matches!(found[0].kind, FoundKind::Stop(_)), "{text}");
    }
    assert_eq!(first("rua da bahia 99999999999"), "Rua da Bahia");
}

#[test]
fn never_breaks_with_strange_text() {
    let finder = finder();
    for text in ["", "   ", "🙂", "\u{0}", "-", "'; DROP TABLE"] {
        assert!(finder.find(text, None, 5).is_empty(), "{text:?}");
    }
    finder.find(&"a 9 ".repeat(5_000), None, 5);
    finder.find("de", None, 5);
    assert!(finder.find("rua", None, 0).is_empty());
}

#[test]
fn does_not_repeat_the_same_place() {
    let found = finder().find("rua da bahia 1320", None, 20);
    let same = names(&found)
        .iter()
        .filter(|name| **name == "Rua da Bahia, 1320")
        .count();
    assert_eq!(same, 1);
    let found = finder().find("avenida longa", None, 20);
    assert_eq!(names(&found), ["Avenida Longa"; 3]);
}

#[test]
fn prefers_what_is_near() {
    let near = Point::from(at(40, 0));
    let found = finder().find("avenida longa", Some(near), 1);
    assert_eq!(found[0].position, at(40, 0));
}

#[test]
fn names_a_point_after_the_nearest_stop() {
    let finder = finder();
    let found = finder.nearest_stop(Point::from(at(1, 0))).unwrap();
    assert_eq!(
        (found.name.as_str(), found.neighbourhood.as_deref()),
        ("Rua da Bahia, 1022", Some("Centro"))
    );
    assert!(finder.nearest_stop(Point::from(at(25, 0))).is_none());
}
