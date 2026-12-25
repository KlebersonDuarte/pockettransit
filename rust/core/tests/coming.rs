#[allow(dead_code)]
mod support;

use support::{City, HOUR};
use transit_core::plan::{ComingBus, LiveBus, Planner};
use transit_core::timetable::Coordinate;

const EIGHT: u32 = 8 * HOUR;
const STEP: f64 = 1_000.0 / 1.3;

/// Five stops, one every 769 meters and two minutes.
fn village() -> City {
    let mut city = City::new(5, 1_000.0).line(&[0, 1, 2, 3, 4], 2, &[EIGHT, EIGHT + 600]);
    name(&mut city, 0, &["first", "second"]);
    city
}

fn name(city: &mut City, pattern: usize, names: &[&str]) {
    for (trip, name) in city.0.patterns[pattern].trips.iter_mut().zip(names) {
        trip.source_id = (*name).into();
    }
}

/// A place counted in stops from the start of the line.
fn at(stops: f64, north: i32) -> Coordinate {
    Coordinate {
        lat_e6: north,
        lon_e6: (stops * STEP / 111_195.0 * 1e6).round() as i32,
    }
}

fn bus(trip: &str, position: Coordinate, second_of_day: u32) -> LiveBus<'_> {
    LiveBus {
        trip,
        position,
        second_of_day,
    }
}

fn coming(city: &City, board: u16, leave: u16, buses: &[LiveBus]) -> Vec<ComingBus> {
    let planner = Planner::new(city.0.clone()).unwrap();
    planner.coming(0, board, leave, buses).unwrap()
}

fn stops_away(found: &[ComingBus]) -> Vec<(usize, usize)> {
    found.iter().map(|bus| (bus.bus, bus.stops_away)).collect()
}

#[test]
fn counts_the_stops_until_the_person() {
    let city = village();
    for (place, stops, meters) in [(0.5, 3, 2.5), (1.9, 2, 1.1), (2.0, 2, 1.0), (2.5, 1, 0.5)] {
        let found = coming(&city, 3, 4, &[bus("first", at(place, 0), EIGHT + 200)]);
        assert_eq!(stops_away(&found), [(0, stops)], "{place}");
        assert!((found[0].meters - meters * STEP).abs() < 2.0, "{place}");
        assert!(!found[0].is_waiting);
    }
    let here = coming(&city, 3, 4, &[bus("first", at(3.0, 0), EIGHT + 400)]);
    assert_eq!(stops_away(&here), [(0, 1)]);
    assert!(here[0].meters < 1.0);
}

#[test]
fn hides_the_buses_that_do_not_help() {
    let mut city = village()
        .line(&[4, 3, 2, 1, 0], 2, &[EIGHT])
        .line(&[0, 1, 2], 2, &[EIGHT])
        .line(&[0, 1, 4], 2, &[EIGHT]);
    name(&mut city, 1, &["back"]);
    name(&mut city, 2, &["short"]);
    name(&mut city, 3, &["other way"]);
    let buses = [
        bus("first", at(3.2, 0), EIGHT + 200),
        bus("back", at(3.9, 0), EIGHT + 10),
        bus("short", at(0.5, 0), EIGHT + 60),
        bus("other way", at(0.5, 0), EIGHT + 60),
        bus("second", at(1.5, 5_000), EIGHT + 200),
        bus("unknown", at(1.5, 0), EIGHT + 200),
    ];
    assert_eq!(coming(&city, 3, 4, &buses), []);

    city.0.patterns[0].stops[3].can_board = false;
    let first = [bus("first", at(1.0, 0), EIGHT)];
    assert_eq!(coming(&city, 3, 4, &first), []);
}

#[test]
fn shows_the_three_nearest_in_order() {
    let mut city = City::new(5, 1_000.0).line(&[0, 1, 2, 3, 4], 2, &[EIGHT; 5]);
    let names = ["a", "b", "c", "d", "e"];
    name(&mut city, 0, &names);
    let places = [0.2, 2.2, 1.2, 0.7, 1.7];
    let buses: Vec<LiveBus> = names
        .iter()
        .zip(places)
        .map(|(name, place)| bus(name, at(place, 0), EIGHT + 60))
        .collect();
    let found: Vec<usize> = coming(&city, 3, 4, &buses)
        .iter()
        .map(|bus| bus.bus)
        .collect();
    assert_eq!(found, [1, 4, 2]);
}

#[test]
fn says_that_a_bus_did_not_leave_yet() {
    let city = village();
    let waiting = |second| {
        let found = coming(&city, 0, 4, &[bus("second", at(0.0, 0), second)]);
        (found[0].stops_away, found[0].is_waiting)
    };
    assert_eq!(waiting(EIGHT + 500), (0, true));
    assert_eq!(waiting(EIGHT + 700), (0, false));
    let later = coming(&city, 2, 4, &[bus("second", at(0.0, 0), EIGHT)]);
    assert_eq!((later[0].stops_away, later[0].is_waiting), (2, true));
}

#[test]
fn a_bus_at_the_first_stop_did_not_leave_although_its_path_starts_before() {
    let mut city = village();
    city.0.paths.push(vec![at(-0.3, 0), at(4.0, 0)]);
    city.0.patterns[0].path = Some((city.0.paths.len() - 1) as u16);
    let found = coming(&city, 0, 4, &[bus("second", at(0.0, 0), EIGHT)]);
    assert!(found[0].is_waiting);
}

#[test]
fn understands_a_trip_that_passes_midnight() {
    let mut city = City::new(5, 1_000.0).line(&[0, 1, 2, 3, 4], 2, &[24 * HOUR - 120]);
    name(&mut city, 0, &["night"]);
    for (second, is_waiting) in [
        (24 * HOUR - 300, true),
        (60, false),
        (24 * HOUR - 60, false),
    ] {
        let found = coming(&city, 2, 4, &[bus("night", at(0.0, 0), second)]);
        assert_eq!(found[0].is_waiting, is_waiting, "{second}");
    }
}

#[test]
fn uses_the_time_when_a_line_returns_by_the_same_street() {
    let mut city = City::new(5, 1_000.0).line(&[0, 1, 2, 3, 2, 1, 0], 2, &[EIGHT]);
    name(&mut city, 0, &["round"]);
    let planner = Planner::new(city.0.clone()).unwrap();
    let at_place = |second| {
        let buses = [bus("round", at(1.5, 0), second)];
        planner.coming(0, 5, 6, &buses).unwrap()[0].stops_away
    };
    assert_eq!(at_place(EIGHT + 180), 4);
    assert_eq!(at_place(EIGHT + 540), 1);
}

#[test]
fn a_very_late_bus_stays_on_its_street() {
    let positions: Vec<Coordinate> = [(0.0, 0), (1.0, 0), (30.0, 0), (30.0, 900), (0.0, 900)]
        .map(|(stops, north)| at(stops, north))
        .to_vec();
    let mut city = City::at(&positions).line(&[0, 1, 2, 3, 4], 10, &[EIGHT]);
    name(&mut city, 0, &["late"]);
    let found = coming(&city, 2, 4, &[bus("late", at(5.0, 0), EIGHT + 2_300)]);
    assert_eq!(stops_away(&found), [(0, 1)]);
}

#[test]
fn does_not_send_the_person_all_the_way_around() {
    let mut city = City::new(9, 1_000.0);
    let circle = [0, 1, 2, 3, 4, 5, 6, 7, 1, 8];
    city = city.line(&circle, 2, &[EIGHT]);
    name(&mut city, 0, &["circle"]);
    let planner = Planner::new(city.0.clone()).unwrap();
    let buses = [bus("circle", at(0.5, 0), EIGHT + 60)];
    let stops_away = |board, leave| {
        let found = planner.coming(0, board, leave, &buses).unwrap();
        found.first().map(|bus| bus.stops_away)
    };
    assert_eq!(stops_away(1, 3), Some(1));
    assert_eq!(stops_away(8, 9), Some(8));
}

#[test]
fn refuses_a_ride_that_does_not_exist() {
    let planner = Planner::new(village().0).unwrap();
    assert!(planner.coming(9, 0, 1, &[]).is_none());
    assert!(planner.coming(0, 9, 1, &[]).is_none());
    assert!(planner.coming(0, 0, 9, &[]).is_none());
}
