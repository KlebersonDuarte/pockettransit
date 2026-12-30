use std::f64::consts::TAU;

use transit_core::guide::{
    Event, Guide, GuidedRide, GuidedStop, GuidedTrip, Progress, Reading, Stage,
};
use transit_core::timetable::Coordinate;

const START: i64 = 28_800;
const METERS_PER_DEGREE: f64 = 111_195.0;
const SEEDS: std::ops::Range<u64> = 1..4_001;
const WORKERS: usize = 4;

type Flat = (f64, f64);

struct Random(u64);

impl Random {
    fn next(&mut self) -> f64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) as f64 / (1u64 << 53) as f64
    }

    fn between(&mut self, least: f64, most: f64) -> f64 {
        least + self.next() * (most - least)
    }

    fn chance(&mut self, part: f64) -> bool {
        self.next() < part
    }

    fn noise(&mut self, size: f64) -> f64 {
        size * (-2.0 * self.next().max(1e-12).ln()).sqrt() * (TAU * self.next()).cos()
    }
}

fn at((east, north): Flat) -> Coordinate {
    let latitude = -19.92_f64;
    Coordinate {
        lat_e6: ((latitude + north / METERS_PER_DEGREE) * 1e6).round() as i32,
        lon_e6: ((-43.94 + east / METERS_PER_DEGREE / latitude.to_radians().cos()) * 1e6).round()
            as i32,
    }
}

fn distance(from: Flat, to: Flat) -> f64 {
    (to.0 - from.0).hypot(to.1 - from.1)
}

/// A bus line with its real course.
#[derive(Clone)]
struct Line {
    path: Vec<Flat>,
    stops: Vec<f64>,
}

impl Line {
    fn new(path: Vec<Flat>, stops: Vec<f64>) -> Self {
        Self { path, stops }
    }

    fn length(&self) -> f64 {
        self.path
            .windows(2)
            .map(|pair| distance(pair[0], pair[1]))
            .sum()
    }

    fn at(&self, along: f64) -> Flat {
        let mut left = along;
        for pair in self.path.windows(2) {
            let length = distance(pair[0], pair[1]);
            if left <= length {
                let part = left / length;
                return (
                    pair[0].0 + part * (pair[1].0 - pair[0].0),
                    pair[0].1 + part * (pair[1].1 - pair[0].1),
                );
            }
            left -= length;
        }
        *self.path.last().unwrap()
    }

    fn ride(&self, departure: i64, speed: f64) -> GuidedRide {
        GuidedRide {
            stops: self
                .stops
                .iter()
                .map(|&along| GuidedStop {
                    position: at(self.at(along)),
                    second: departure + (along / speed).round() as i64,
                })
                .collect(),
            path: self.path.iter().map(|&point| at(point)).collect(),
        }
    }
}

fn straight(meters: f64, stops: &[f64]) -> Line {
    Line::new(vec![(0.0, 0.0), (meters, 0.0)], stops.to_vec())
}

/// Follows a course and keeps what the guide said, with the place where it happened.
struct Walkthrough {
    guide: Guide,
    second: i64,
    events: Vec<(i64, Event)>,
}

impl Walkthrough {
    fn new(trip: GuidedTrip, second: i64) -> Self {
        Self {
            guide: Guide::new(trip, Progress::start(second)).unwrap(),
            second,
            events: Vec::new(),
        }
    }

    fn see(&mut self, place: Flat) -> Vec<Event> {
        self.see_with(place, 8.0)
    }

    fn see_with(&mut self, place: Flat, accuracy: f64) -> Vec<Event> {
        self.second += 2;
        let events = self.guide.read(Reading {
            second: self.second,
            position: at(place),
            accuracy,
        });
        self.events
            .extend(events.iter().map(|&event| (self.second, event)));
        events
    }

    fn blind(&mut self, seconds: i64) {
        for _ in 0..seconds / 2 {
            self.second += 2;
            let events = self.guide.tick(self.second);
            self.events
                .extend(events.into_iter().map(|event| (self.second, event)));
        }
    }

    fn kinds(&self) -> Vec<Event> {
        self.events.iter().map(|&(_, event)| event).collect()
    }

    /// What must never be wrong: when to get off, and the end.
    fn alerts(&self) -> Vec<Event> {
        let is_notice =
            |event: &Event| matches!(event, Event::OffPath { .. } | Event::Passed { .. });
        self.kinds()
            .into_iter()
            .filter(|event| !is_notice(event))
            .collect()
    }

    fn drive(&mut self, line: &Line, from: f64, to: f64) {
        let mut along = from;
        while along < to {
            along += 20.0;
            self.see(line.at(along));
        }
    }

    fn wait(&mut self, place: Flat, seconds: i64) {
        for _ in 0..seconds / 2 {
            self.see(place);
        }
    }
}

const GET_OFF: Event = Event::GetOff {
    ride: 0,
    is_estimated: false,
};
const ARRIVED: Event = Event::Over { is_arrival: true };

fn simple_trip(line: &Line) -> GuidedTrip {
    let ride = line.ride(START, 10.0);
    let arrival = ride.stops.last().unwrap().second + 100;
    GuidedTrip {
        rides: vec![ride],
        destination: at({
            let (east, north) = line.at(line.length());
            (east, north + 120.0)
        }),
        arrival,
    }
}

#[test]
fn alerts_once_after_the_stop_before_and_ends_at_the_destination() {
    let line = straight(3_000.0, &[0.0, 1_000.0, 2_000.0, 3_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START - 60);
    trip.wait((5.0, 3.0), 60);
    trip.drive(&line, 0.0, 2_020.0);
    assert_eq!(trip.kinds(), []);
    assert_eq!(trip.guide.view(trip.second).stops_left, 1);
    trip.drive(&line, 2_020.0, 2_060.0);
    assert_eq!(trip.kinds(), [GET_OFF]);
    assert!(trip.guide.view(trip.second).must_get_off);
    trip.drive(&line, 2_060.0, 3_000.0);
    trip.wait((3_000.0, 60.0), 40);
    trip.wait((3_000.0, 115.0), 40);
    assert_eq!(trip.kinds(), [GET_OFF, ARRIVED]);
}

#[test]
fn alerts_400_meters_before_when_the_stops_are_far_apart() {
    let line = Line::new(
        vec![(0.0, 0.0), (9_000.0, 0.0)],
        vec![0.0, 8_900.0, 9_000.0],
    );
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.drive(&line, 0.0, 8_580.0);
    assert_eq!(trip.kinds(), []);
    trip.drive(&line, 8_580.0, 8_640.0);
    assert_eq!(trip.kinds(), [GET_OFF]);
}

#[test]
fn a_ride_of_one_stop_alerts_when_the_bus_leaves() {
    let line = straight(1_500.0, &[0.0, 1_500.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START - 30);
    trip.wait((0.0, 0.0), 300);
    assert_eq!(trip.kinds(), []);
    trip.drive(&line, 0.0, 160.0);
    assert_eq!(trip.kinds(), [GET_OFF]);
}

#[test]
fn a_line_that_returns_by_the_same_street_does_not_alert_on_the_way_out() {
    let path = vec![(0.0, 0.0), (4_000.0, 0.0), (0.0, 12.0)];
    let line = Line::new(path, vec![0.0, 1_000.0, 4_000.0, 6_000.0, 7_400.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.drive(&line, 0.0, 4_100.0);
    assert_eq!(trip.kinds(), []);
    trip.drive(&line, 4_100.0, 7_340.0);
    assert_eq!(trip.kinds(), [GET_OFF]);
}

#[test]
fn walking_to_the_stop_along_the_line_is_not_a_ride() {
    let line = straight(5_000.0, &[0.0, 2_500.0, 5_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START - 600);
    for step in 0..200 {
        trip.see((500.0 - 2.4 * f64::from(step), 8.0));
    }
    assert_eq!(trip.guide.progress().stage, Stage::ToStop);
    assert_eq!(trip.kinds(), []);
}

#[test]
fn a_jump_is_believed_only_when_it_lasts() {
    let line = straight(9_000.0, &[0.0, 3_000.0, 6_000.0, 9_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.drive(&line, 0.0, 1_000.0);
    trip.wait(line.at(8_800.0), 10);
    trip.drive(&line, 1_000.0, 1_400.0);
    assert_eq!(trip.kinds(), []);
    trip.wait(line.at(8_800.0), 30);
    assert_eq!(trip.kinds(), [GET_OFF]);
}

#[test]
fn bad_accuracy_and_readings_of_the_past_change_nothing() {
    let line = straight(3_000.0, &[0.0, 1_500.0, 3_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.drive(&line, 0.0, 600.0);
    let before = trip.guide.progress().clone();
    trip.see_with(line.at(2_900.0), 900.0);
    trip.see_with(line.at(2_900.0), f64::NAN);
    trip.guide.read(Reading {
        second: before.last_second - 5,
        position: at(line.at(2_900.0)),
        accuracy: 5.0,
    });
    assert_eq!(*trip.guide.progress(), before);
}

#[test]
fn without_position_the_timetable_alerts_and_the_real_alert_still_comes() {
    let line = straight(6_000.0, &[0.0, 2_000.0, 4_000.0, 6_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.drive(&line, 0.0, 1_000.0);
    trip.blind(58);
    assert!(!trip.guide.view(trip.second).is_estimated);
    trip.blind(262);
    assert!(trip.guide.view(trip.second).is_estimated);
    let estimated = Event::GetOff {
        ride: 0,
        is_estimated: true,
    };
    assert_eq!(trip.kinds(), [estimated]);
    trip.drive(&line, 3_000.0, 4_100.0);
    assert_eq!(trip.kinds(), [estimated, GET_OFF]);
    assert!(!trip.guide.view(trip.second).is_estimated);
}

#[test]
fn a_trip_without_any_position_follows_the_timetable_and_ends() {
    let line = straight(6_000.0, &[0.0, 2_000.0, 4_000.0, 6_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START - 120);
    trip.blind(3_600);
    let (alert, _) = trip.events[0];
    assert!((START + 400..START + 420).contains(&alert), "{alert}");
    let (end, last) = trip.events[1];
    assert_eq!(last, Event::Over { is_arrival: false });
    assert_eq!(trip.events.len(), 2);
    assert!(
        (START + 700 + 1_800..START + 700 + 1_810).contains(&end),
        "{end}"
    );
}

#[test]
fn a_late_bus_does_not_end_the_trip() {
    let line = straight(6_000.0, &[0.0, 2_000.0, 4_000.0, 6_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.wait((0.0, 0.0), 1_800);
    trip.drive(&line, 0.0, 3_000.0);
    trip.wait(line.at(3_000.0), 1_800);
    trip.drive(&line, 3_000.0, 6_000.0);
    assert_eq!(trip.kinds(), [GET_OFF]);
}

const ESTIMATED: Event = Event::GetOff {
    ride: 0,
    is_estimated: true,
};

#[test]
fn a_bus_later_than_the_whole_trip_still_alerts() {
    let line = straight(6_000.0, &[0.0, 2_000.0, 4_000.0, 6_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.wait((0.0, 0.0), 5_400);
    assert!(trip.guide.view(trip.second).arrival > trip.second);
    trip.drive(&line, 0.0, 6_000.0);
    assert_eq!(trip.kinds(), [GET_OFF]);
}

#[test]
fn a_second_bus_later_than_the_whole_trip_still_alerts() {
    let first = straight(3_000.0, &[0.0, 1_500.0, 3_000.0]);
    let second = Line::new(
        vec![(3_000.0, 80.0), (3_000.0, 5_000.0)],
        vec![0.0, 2_000.0, 4_920.0],
    );
    let rides = vec![first.ride(START, 10.0), second.ride(START + 400, 10.0)];
    let arrival = rides[1].stops[2].second + 60;
    let course = GuidedTrip {
        rides,
        destination: at((3_100.0, 5_000.0)),
        arrival,
    };
    let mut trip = Walkthrough::new(course, START);
    trip.drive(&first, 0.0, 3_000.0);
    trip.wait((3_000.0, 60.0), 5_400);
    trip.drive(&second, 0.0, 4_920.0);
    let next = Event::GetOff {
        ride: 1,
        is_estimated: false,
    };
    assert_eq!(trip.kinds(), [GET_OFF, next]);
}

#[test]
fn a_person_who_never_takes_the_bus_does_not_keep_the_trip_forever() {
    let line = straight(6_000.0, &[0.0, 2_000.0, 4_000.0, 6_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.wait((0.0, 900.0), 4 * 3_600);
    assert_eq!(trip.kinds(), [Event::Over { is_arrival: false }]);
}

#[test]
fn an_alert_estimated_before_boarding_does_not_spend_the_next_one() {
    let line = straight(6_000.0, &[0.0, 2_000.0, 4_000.0, 6_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.blind(500);
    assert_eq!(trip.kinds(), [ESTIMATED]);
    trip.wait((0.0, 0.0), 300);
    trip.drive(&line, 0.0, 600.0);
    trip.blind(14);
    assert!(!trip.guide.view(trip.second).must_get_off);
    trip.drive(&line, 600.0, 2_600.0);
    trip.blind(400);
    assert_eq!(trip.kinds(), [ESTIMATED, ESTIMATED]);
}

#[test]
fn a_bus_seen_far_from_the_stop_gets_its_alert_back() {
    let line = straight(6_000.0, &[0.0, 2_000.0, 4_000.0, 6_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.drive(&line, 0.0, 1_000.0);
    trip.blind(340);
    assert_eq!(trip.kinds(), [ESTIMATED]);
    trip.drive(&line, 1_200.0, 3_000.0);
    trip.blind(12);
    assert!(!trip.guide.view(trip.second).must_get_off);
    trip.blind(400);
    assert_eq!(trip.kinds(), [ESTIMATED, ESTIMATED]);
}

#[test]
fn a_short_silence_after_an_estimated_alert_does_not_leave_the_bus() {
    let line = straight(3_000.0, &[0.0, 1_000.0, 3_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.drive(&line, 0.0, 960.0);
    trip.blind(14);
    assert_eq!(trip.kinds(), [ESTIMATED]);
    trip.drive(&line, 960.0, 1_000.0);
    trip.blind(56);
    let view = trip.guide.view(trip.second);
    assert_eq!(view.stage, Stage::OnBus);
    assert!(view.must_get_off && !view.is_estimated);
}

#[test]
fn an_estimated_alert_is_seen_as_the_ride_it_belongs_to() {
    let line = straight(2_000.0, &[0.0, 2_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START - 60);
    trip.wait((0.0, 0.0), 60);
    trip.blind(20);
    assert_eq!(trip.kinds(), [ESTIMATED]);
    let view = trip.guide.view(trip.second);
    assert_eq!((view.stage, view.ride), (Stage::OnBus, 0));
    assert!(view.must_get_off && view.is_estimated);
}

#[test]
fn passing_across_the_street_from_the_stop_is_not_getting_off() {
    let line = Line::new(
        vec![(0.0, 0.0), (4_000.0, 0.0), (0.0, 12.0)],
        vec![0.0, 1_000.0, 5_500.0],
    );
    let course = Line::new(
        vec![(0.0, 0.0), (4_000.0, 0.0), (2_500.0, 4.5)],
        line.stops.clone(),
    );
    let mut trip = Walkthrough::new(simple_trip(&course), START);
    trip.drive(&course, 0.0, 3_000.0);
    assert_eq!(trip.guide.progress().stage, Stage::OnBus);
    trip.drive(&course, 3_000.0, 5_480.0);
    assert_eq!(trip.kinds(), [GET_OFF]);
}

#[test]
fn stops_with_the_same_second_still_have_an_estimated_alert() {
    let line = straight(3_000.0, &[0.0, 1_200.0, 2_400.0, 3_000.0]);
    let mut course = simple_trip(&line);
    course.rides[0].stops[3].second = course.rides[0].stops[2].second;
    let mut trip = Walkthrough::new(course, START);
    for _ in 0..100 {
        trip.second += 5;
        let events = trip.guide.tick(trip.second);
        trip.events
            .extend(events.into_iter().map(|event| (trip.second, event)));
    }
    assert_eq!(trip.kinds(), [ESTIMATED]);
}

#[test]
fn says_when_the_bus_leaves_the_path() {
    let line = straight(6_000.0, &[0.0, 2_000.0, 4_000.0, 6_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.drive(&line, 0.0, 1_000.0);
    trip.wait((1_100.0, 900.0), 118);
    assert_eq!(trip.kinds(), []);
    trip.wait((1_100.0, 900.0), 60);
    assert_eq!(trip.kinds(), [Event::OffPath { ride: 0 }]);
    assert!(trip.guide.view(trip.second).is_off_path);
    trip.drive(&line, 1_200.0, 1_400.0);
    assert!(!trip.guide.view(trip.second).is_off_path);
    trip.drive(&line, 1_400.0, 4_100.0);
    assert_eq!(trip.kinds(), [Event::OffPath { ride: 0 }, GET_OFF]);
}

#[test]
fn a_detour_close_to_the_stop_still_alerts() {
    let line = straight(9_000.0, &[0.0, 8_500.0, 9_000.0]);
    let mut trip = Walkthrough::new(simple_trip(&line), START);
    trip.drive(&line, 0.0, 7_900.0);
    for step in 0..50 {
        trip.see((7_900.0 + 20.0 * f64::from(step), 320.0));
    }
    assert_eq!(trip.kinds(), [GET_OFF]);
}

#[test]
fn says_when_the_person_stays_on_the_bus() {
    let line = straight(8_000.0, &[0.0, 1_500.0, 3_000.0]);
    let mut trip = Walkthrough::new(
        simple_trip(&Line::new(
            vec![(0.0, 0.0), (3_000.0, 0.0)],
            line.stops.clone(),
        )),
        START,
    );
    trip.drive(&line, 0.0, 3_000.0);
    trip.wait(line.at(3_000.0), 20);
    trip.drive(&line, 3_000.0, 4_500.0);
    assert_eq!(trip.kinds(), [GET_OFF, Event::Passed { ride: 0 }]);
    assert!(trip.guide.view(trip.second).has_passed);
}

#[test]
fn continues_from_a_saved_progress_without_a_second_alert() {
    let line = straight(3_000.0, &[0.0, 1_000.0, 2_000.0, 3_000.0]);
    let course = simple_trip(&line);
    let mut trip = Walkthrough::new(course.clone(), START);
    trip.drive(&line, 0.0, 2_100.0);
    assert_eq!(trip.kinds(), [GET_OFF]);
    trip.guide = Guide::new(course, trip.guide.progress().clone()).unwrap();
    trip.drive(&line, 2_100.0, 3_000.0);
    trip.wait((3_000.0, 110.0), 60);
    assert_eq!(trip.kinds(), [GET_OFF, ARRIVED]);
}

#[test]
fn refuses_a_trip_that_makes_no_sense() {
    let line = straight(3_000.0, &[0.0, 3_000.0]);
    let trip = simple_trip(&line);
    let start = || Progress::start(START);
    let without_rides = GuidedTrip {
        rides: Vec::new(),
        ..trip.clone()
    };
    assert!(Guide::new(without_rides, start()).is_err());
    let mut one_stop = trip.clone();
    one_stop.rides[0].stops.truncate(1);
    assert!(Guide::new(one_stop, start()).is_err());
    let mut backwards = trip.clone();
    backwards.rides[0].stops[1].second = START - 1;
    assert!(Guide::new(backwards, start()).is_err());
    let beyond = Progress { ride: 1, ..start() };
    assert!(Guide::new(trip, beyond).is_err());
}

fn is_alert(events: &[Event]) -> bool {
    events
        .iter()
        .any(|event| matches!(event, Event::GetOff { .. }))
}

fn random_line(random: &mut Random, start: Flat) -> Line {
    let mut path = vec![start];
    let mut heading = random.between(0.0, TAU);
    for _ in 0..random.between(3.0, 12.0) as usize {
        let &(east, north) = path.last().unwrap();
        let length = random.between(250.0, 1_200.0);
        path.push((
            east + length * heading.cos(),
            north + length * heading.sin(),
        ));
        heading += [0.0, TAU / 4.0, -TAU / 4.0, TAU / 8.0][random.between(0.0, 4.0) as usize];
    }
    if random.chance(0.25) {
        let back: Vec<Flat> = path
            .iter()
            .rev()
            .skip(1)
            .map(|&(e, n)| (e + 9.0, n + 9.0))
            .collect();
        path.extend(back);
    }
    let mut line = Line::new(path, vec![0.0]);
    let length = line.length();
    loop {
        let next = line.stops.last().unwrap() + random.between(200.0, 700.0);
        if next > length - 150.0 {
            break;
        }
        line.stops.push(next);
    }
    line.stops.push(length);
    line
}

fn walk(trip: &mut Walkthrough, random: &mut Random, from: Flat, to: Flat) {
    let steps = (distance(from, to) / 2.4).ceil().max(1.0);
    for step in 0..=steps as usize {
        let part = step as f64 / steps;
        noisy(
            trip,
            random,
            (
                from.0 + part * (to.0 - from.0),
                from.1 + part * (to.1 - from.1),
            ),
        );
    }
}

fn noisy(trip: &mut Walkthrough, random: &mut Random, place: Flat) -> Vec<Event> {
    if random.chance(0.05) {
        trip.second += 2;
        return Vec::new();
    }
    if random.chance(0.004) {
        let far = (place.0 + random.noise(900.0), place.1 + random.noise(900.0));
        return trip.see_with(far, random.between(5.0, 60.0));
    }
    let accuracy = random.between(4.0, 25.0);
    let error = accuracy * 0.6;
    trip.see_with(
        (place.0 + random.noise(error), place.1 + random.noise(error)),
        accuracy,
    )
}

/// Counts the unnecessary notices of an invented trip, or says which alert was wrong.
fn random_trip(seed: u64) -> Result<usize, String> {
    let random = &mut Random(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15));
    let mut place = (random.between(-300.0, 300.0), random.between(-300.0, 300.0));
    let mut start = (0.0, 0.0);
    let mut lines = Vec::new();
    for _ in 0..random.between(1.0, 4.0) as usize {
        let line = random_line(random, start);
        let (east, north) = line.at(line.length());
        start = (
            east + random.between(-150.0, 150.0),
            north + random.between(-150.0, 150.0),
        );
        lines.push(line);
    }
    let destination = (start.0 + 90.0, start.1 + 90.0);
    let mut second = START;
    let mut rides = Vec::new();
    for line in &lines {
        let ride = line.ride(second, random.between(5.0, 9.0));
        second = ride.stops.last().unwrap().second + 420;
        rides.push(ride);
    }
    let course = GuidedTrip {
        rides,
        destination: at(destination),
        arrival: second,
    };
    let mut trip = Walkthrough::new(course, START - 400);

    for (index, line) in lines.iter().enumerate() {
        walk(&mut trip, random, place, line.at(0.0));
        for _ in 0..random.between(10.0, 200.0) as usize {
            noisy(&mut trip, random, line.at(0.0));
        }
        if trip.alerts().len() != index {
            return Err(format!("ride {index} before boarding {:?}", trip.kinds()));
        }
        let speed = random.between(4.0, 16.0);
        let mut along = 0.0;
        let mut alerted = 0.0;
        for stop in &line.stops[1..] {
            while along < *stop {
                along = (along + 2.0 * speed * random.between(0.5, 1.2)).min(*stop);
                if is_alert(&noisy(&mut trip, random, line.at(along))) {
                    alerted = along;
                }
            }
            for _ in 0..random.between(0.0, 25.0) as usize {
                if *stop < line.length() && is_alert(&noisy(&mut trip, random, line.at(along))) {
                    alerted = along;
                }
            }
        }
        place = line.at(line.length());
        for _ in 0..3 {
            noisy(&mut trip, random, place);
        }
        let expected = Event::GetOff {
            ride: index,
            is_estimated: false,
        };
        let events = trip.alerts();
        if events[index..] != [expected] {
            return Err(format!(
                "ride {index} {:?} {:?}",
                &events[index..],
                line.stops
            ));
        }
        let previous = line.stops[line.stops.len() - 2];
        let earliest = previous.min(line.length() - 400.0) - 60.0;
        if !(earliest..=line.length() - 60.0).contains(&alerted) {
            return Err(format!("ride {index} at {alerted} {:?}", line.stops));
        }
    }
    walk(&mut trip, random, place, destination);
    for _ in 0..40 {
        noisy(&mut trip, random, destination);
    }
    if trip.alerts()[lines.len()..] != [ARRIVED] {
        return Err(format!("end {:?}", trip.kinds()));
    }
    Ok(trip.events.len() - trip.alerts().len())
}

/// The bus follows the timetable with some delay, and the phone loses its position for a while.
fn trip_with_tunnel(seed: u64) -> Result<usize, String> {
    let random = &mut Random(seed.wrapping_mul(0xD134_2543_DE82_EF95));
    let line = random_line(random, (0.0, 0.0));
    let mut trip = Walkthrough::new(simple_trip(&line), START - 60);
    for _ in 0..random.between(30.0, 300.0) as usize {
        noisy(&mut trip, random, (0.0, 0.0));
    }
    let entrance = random.between(200.0, line.length());
    let exit = entrance + random.between(700.0, 4_000.0);
    let mut along = 0.0;
    while along < line.length() - 60.0 {
        along += 20.0;
        if (entrance..exit).contains(&along) {
            trip.blind(2);
        } else {
            noisy(&mut trip, random, line.at(along));
        }
    }
    let alerts = trip.alerts();
    let is_estimated = |event: &&Event| {
        matches!(
            event,
            Event::GetOff {
                is_estimated: true,
                ..
            }
        )
    };
    let estimated = alerts.iter().filter(is_estimated).count();
    if alerts.is_empty() || estimated > 1 || alerts.len() - estimated > 1 {
        return Err(format!(
            "tunnel {entrance:.0} to {exit:.0} of {:.0} {:?}",
            line.length(),
            trip.events
        ));
    }
    Ok(trip.events.len() - alerts.len())
}

fn try_many(trip: fn(u64) -> Result<usize, String>) {
    let results: Vec<(u64, Result<usize, String>)> = std::thread::scope(|scope| {
        let workers: Vec<_> = (0..WORKERS)
            .map(|worker| {
                scope.spawn(move || {
                    SEEDS
                        .skip(worker)
                        .step_by(WORKERS)
                        .map(|seed| (seed, trip(seed)))
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        workers
            .into_iter()
            .flat_map(|worker| worker.join().unwrap())
            .collect()
    });
    let wrong: Vec<String> = results
        .iter()
        .filter_map(|(seed, result)| Some(format!("{seed}: {}", result.as_ref().err()?)))
        .collect();
    assert!(wrong.is_empty(), "{}\n{}", wrong.len(), wrong.join("\n"));
    let unnecessary: usize = results.iter().flat_map(|(_, result)| result).sum();
    assert!(
        unnecessary <= results.len() / 1_000,
        "{unnecessary} unnecessary notices"
    );
}

#[test]
fn random_trips_alert_once_before_each_stop() {
    try_many(random_trip);
}

#[test]
fn random_trips_with_a_tunnel_always_alert() {
    try_many(trip_with_tunnel);
}
