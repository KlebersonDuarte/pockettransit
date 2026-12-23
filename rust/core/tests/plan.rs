use std::collections::HashSet;
use std::sync::atomic::AtomicBool;
use std::thread;

use transit_core::day::Day;
use transit_core::plan::{
    DayKind, HolidayTimetable, NoPlan, Place, Plan, Planner, Search, Step, TripOption, When,
};
use transit_core::timetable::{
    Agency, Coordinate, Info, Line, Pattern, PatternStop, Service, Stop, StopTime, Timetable, Trip,
    WalkLink, Wheelchair, overtakes,
};
use transit_core::{Point, WalkingEstimate, walking_estimate};

const HOUR: u32 = 3_600;
const EVERY_DAY: u8 = 0b111_1111;
const WEEKDAYS: u8 = 0b001_1111;
const SUNDAYS: u8 = 0b100_0000;

fn date(year: i32, month: u32, day: u32) -> Day {
    Day::from_ymd(year, month, day).unwrap()
}

/// Stops in a line from west to east, `meters` apart when walking.
struct City(Timetable);

impl City {
    fn new(stops: u16, meters: f64) -> Self {
        let step = meters / 1.3 / 111_195.0;
        let positions: Vec<Coordinate> = (0..stops)
            .map(|index| Coordinate {
                lat_e6: 0,
                lon_e6: (f64::from(index) * step * 1e6).round() as i32,
            })
            .collect();
        Self::at(&positions)
    }

    fn at(positions: &[Coordinate]) -> Self {
        let stops: Vec<Stop> = positions
            .iter()
            .map(|position| Stop {
                source_id: String::new(),
                name: String::new(),
                position: *position,
                wheelchair: Wheelchair::Unknown,
            })
            .collect();
        let mut walk_links = Vec::new();
        for from in 0..stops.len() {
            for to in 0..stops.len() {
                let [start, end] = [from, to].map(|stop| Point::from(positions[stop]));
                let meters = walking_estimate(start, end).meters;
                if from != to && meters <= 400 {
                    walk_links.push(WalkLink {
                        from: from as u16,
                        to: to as u16,
                        meters: meters as u16,
                    });
                }
            }
        }
        Self(Timetable {
            info: Info {
                city: "vila".into(),
                city_name: "Vila".into(),
                time_zone: "America/Sao_Paulo".into(),
                source_version: "1".into(),
                first_day: date(2026, 1, 1),
                last_day: date(2026, 12, 31),
            },
            agencies: vec![Agency {
                name: "Viação".into(),
                url: String::new(),
            }],
            lines: vec![Line {
                source_id: "1".into(),
                short_name: "1".into(),
                long_name: String::new(),
                color: 0,
                agency: 0,
            }],
            stops,
            services: Vec::new(),
            profiles: Vec::new(),
            patterns: Vec::new(),
            walk_links,
            paths: Vec::new(),
        })
    }

    fn service(mut self, weekdays: u8, exceptions: &[(Day, bool)]) -> Self {
        self.0.services.push(Service {
            weekdays,
            first_day: self.0.info.first_day,
            last_day: self.0.info.last_day,
            exceptions: exceptions.to_vec(),
        });
        self
    }

    /// A line that takes `minutes` between stops, with the last service.
    fn line(mut self, stops: &[u16], minutes: u32, departures: &[u32]) -> Self {
        if self.0.services.is_empty() {
            self = self.service(EVERY_DAY, &[]);
        }
        let profile = (0..stops.len() as u32)
            .map(|position| StopTime {
                arrival: position * minutes * 60,
                departure: position * minutes * 60,
                estimated: position % 2 == 1,
            })
            .collect();
        self.0.profiles.push(profile);
        self.0.patterns.push(Pattern {
            line: 0,
            direction: 0,
            headsign: String::new(),
            path: None,
            stops: stops
                .iter()
                .map(|stop| PatternStop {
                    stop: *stop,
                    can_board: true,
                    can_leave: true,
                })
                .collect(),
            trips: departures
                .iter()
                .map(|departure| Trip {
                    departure: *departure,
                    profile: self.0.profiles.len() as u32 - 1,
                    service: self.0.services.len() as u16 - 1,
                    source_id: String::new(),
                })
                .collect(),
        });
        self
    }

    fn stop(&self, index: u16) -> Point {
        Point::from(self.0.stops[usize::from(index)].position)
    }

    fn search(&self, from: u16, to: u16, second_of_day: u32) -> Search {
        Search {
            from: self.stop(from),
            to: self.stop(to),
            day: date(2026, 6, 10),
            second_of_day,
            when: When::LeaveAfter,
            holiday: HolidayTimetable::Sunday,
        }
    }

    fn plan(&self, search: &Search) -> Result<Plan, NoPlan> {
        Planner::new(self.0.clone())
            .unwrap()
            .plan(search, &AtomicBool::new(false))
    }
}

fn times(plan: &Plan) -> Vec<(i32, i32, usize)> {
    plan.options.iter().map(summary).collect()
}

fn summary(option: &TripOption) -> (i32, i32, usize) {
    (option.departure, option.arrival, option.transfers())
}

#[test]
fn takes_one_bus_and_marks_estimated_times() {
    let city = City::new(3, 2_000.0).line(&[0, 1, 2], 5, &[8 * HOUR, 9 * HOUR]);
    let plan = city.plan(&city.search(1, 2, 8 * HOUR)).unwrap();

    assert_eq!(times(&plan), [(29_100, 29_400, 0), (32_700, 33_000, 0)]);
    assert!(!plan.is_outside_window && plan.special_days.is_empty());
    assert_eq!(plan.options[0].steps.len(), 1);
    let ride = plan.options[0].rides().next().unwrap();
    assert_eq!((ride.board, ride.leave), (1, 2));
    assert!(ride.is_departure_estimated && !ride.is_arrival_estimated);
}

#[test]
fn walks_to_the_stop_between_buses_and_to_the_place() {
    // 300 m between stops: 250 s of walking.
    let city = City::new(24, 300.0).line(&[1, 10], 10, &[8 * HOUR]).line(
        &[11, 22],
        10,
        &[8 * HOUR + 969, 8 * HOUR + 970],
    );
    let mut search = city.search(0, 23, 7 * HOUR);
    let plan = city.plan(&search).unwrap();

    let start = 8 * HOUR as i32;
    assert_eq!(times(&plan), [(start - 250, start + 970 + 600 + 250, 1)]);
    let walk = WalkingEstimate {
        meters: 300,
        seconds: 250,
    };
    let walks: Vec<_> = plan.options[0]
        .steps
        .iter()
        .filter_map(|step| match step {
            Step::Walk { from, to, walk } => Some((*from, *to, *walk)),
            Step::Ride(_) => None,
        })
        .collect();
    assert_eq!(
        walks,
        [
            (Place::Origin, Place::Stop(1), walk),
            (Place::Stop(10), Place::Stop(11), walk),
            (Place::Stop(22), Place::Destination, walk),
        ]
    );

    search.when = When::ArriveBy;
    search.second_of_day = 9 * HOUR;
    assert_eq!(times(&city.plan(&search).unwrap()), times(&plan));
}

#[test]
fn shows_only_options_that_no_other_beats() {
    let city = City::new(4, 2_000.0)
        .line(&[0, 3], 30, &[8 * HOUR])
        .line(&[0, 1], 5, &[8 * HOUR])
        .line(&[1, 3], 5, &[8 * HOUR + 420])
        .line(&[0, 2, 3], 20, &[8 * HOUR - 60]);
    let plan = city.plan(&city.search(0, 3, 7 * HOUR)).unwrap();

    let start = 8 * HOUR as i32;
    assert_eq!(
        times(&plan),
        [(start, start + 720, 1), (start, start + 1_800, 0)]
    );
}

#[test]
fn respects_where_boarding_and_leaving_are_forbidden() {
    let mut city =
        City::new(4, 2_000.0)
            .line(&[0, 1, 2], 5, &[8 * HOUR])
            .line(&[1, 3], 5, &[9 * HOUR]);
    let search = city.search(0, 3, 8 * HOUR);
    assert_eq!(city.plan(&search).unwrap().options.len(), 1);

    city.0.patterns[0].stops[1].can_leave = false;
    assert_eq!(city.plan(&search), Err(NoPlan::NoService));
    city.0.patterns[0].stops[1].can_leave = true;
    city.0.patterns[1].stops[0].can_board = false;
    assert_eq!(city.plan(&search), Err(NoPlan::NoService));
}

#[test]
fn boards_a_circular_line_at_the_right_pass() {
    let city = City::new(3, 2_000.0).line(&[0, 1, 2, 0, 1], 5, &[8 * HOUR]);
    let plan = city.plan(&city.search(2, 1, 8 * HOUR)).unwrap();
    let ride = plan.options[0].rides().next().unwrap();
    assert_eq!((ride.board, ride.leave), (2, 4));

    let plan = city.plan(&city.search(0, 1, 8 * HOUR)).unwrap();
    let start = 8 * HOUR as i32;
    assert_eq!(
        times(&plan),
        [(start, start + 300, 0), (start + 900, start + 1_200, 0)]
    );
}

#[test]
fn joins_the_days_around_midnight() {
    let city = City::new(2, 2_000.0)
        .service(WEEKDAYS, &[])
        .line(&[0, 1], 10, &[0, 25 * HOUR]);
    // 2026-06-10 is a Wednesday and 2026-06-13 a Saturday.
    let mut search = city.search(0, 1, 1_800);
    let plan = city.plan(&search).unwrap();
    assert_eq!(times(&plan), [(3_600, 4_200, 0)]);
    let ride = plan.options[0].rides().next().unwrap();
    assert_eq!(ride.service_day, date(2026, 6, 9));

    search.second_of_day = 23 * HOUR + 1_800;
    let day = 86_400;
    assert_eq!(
        times(&city.plan(&search).unwrap()),
        [(day, day + 600, 0), (day + 3_600, day + 4_200, 0)]
    );

    search.day = date(2026, 6, 13);
    search.second_of_day = 1_800;
    assert_eq!(times(&city.plan(&search).unwrap()), [(3_600, 4_200, 0)]);

    search.when = When::ArriveBy;
    search.second_of_day = 600;
    let plan = city.plan(&search).unwrap();
    assert!(plan.is_outside_window);
    assert_eq!(
        times(&plan),
        [(-day, 600 - day, 0), (3_600 - day, 4_200 - day, 0)]
    );
}

#[test]
fn offers_the_next_departure_when_there_is_nothing_now() {
    let city = City::new(2, 2_000.0).line(&[0, 1], 10, &[5 * HOUR]);
    let plan = city.plan(&city.search(0, 1, 6 * HOUR)).unwrap();
    assert!(plan.is_outside_window);
    assert_eq!(times(&plan), [(29 * 3_600, 29 * 3_600 + 600, 0)]);

    let weekend = City::new(2, 2_000.0)
        .service(SUNDAYS, &[])
        .line(&[0, 1], 10, &[5 * HOUR]);
    let search = weekend.search(0, 1, 6 * HOUR);
    assert_eq!(weekend.plan(&search), Err(NoPlan::NoService));
}

#[test]
fn uses_the_sunday_timetable_on_a_holiday_without_information() {
    let city = City::new(2, 2_000.0)
        .service(WEEKDAYS, &[(date(2026, 5, 1), false)])
        .line(&[0, 1], 10, &[8 * HOUR])
        .service(SUNDAYS, &[(date(2026, 5, 1), true)])
        .line(&[0, 1], 10, &[8 * HOUR + 1]);
    let mut search = city.search(0, 1, 8 * HOUR);
    let eight = 8 * HOUR as i32;

    search.day = date(2026, 5, 1);
    let described = city.plan(&search).unwrap();
    assert_eq!(times(&described), [(eight + 1, eight + 601, 0)]);
    assert!(described.special_days.is_empty());

    search.day = date(2026, 9, 7);
    let holiday = city.plan(&search).unwrap();
    assert_eq!(times(&holiday), [(eight + 1, eight + 601, 0)]);
    assert_eq!(holiday.special_days[0].kind, DayKind::HolidayAsSunday);
    assert_eq!(holiday.special_days[0].used, date(2026, 9, 6));

    search.holiday = HolidayTimetable::Weekday;
    let weekday = city.plan(&search).unwrap();
    assert_eq!(times(&weekday), [(eight, eight + 600, 0)]);
    assert_eq!(weekday.special_days[0].kind, DayKind::HolidayAsWeekday);
}

#[test]
fn still_answers_outside_the_valid_days() {
    let city = City::new(2, 2_000.0)
        .service(WEEKDAYS, &[])
        .line(&[0, 1], 10, &[8 * HOUR]);
    let mut search = city.search(0, 1, 8 * HOUR);
    // Wednesdays. The last one before the end is a common day.
    for (day, used) in [
        (date(2027, 3, 10), date(2026, 12, 30)),
        (date(2025, 6, 11), date(2026, 1, 7)),
    ] {
        search.day = day;
        let plan = city.plan(&search).unwrap();
        assert_eq!(plan.options.len(), 1);
        let special = plan.special_days[0];
        assert_eq!(
            (special.used, special.kind),
            (used, DayKind::OutsideTimetable)
        );
    }
    for day in [Day(i32::MAX), Day(i32::MIN)] {
        search.day = day;
        let _ = city.plan(&search);
    }
}

#[test]
fn says_why_there_is_no_option() {
    let city = City::new(30, 500.0).line(&[0, 29], 10, &[8 * HOUR]);
    let mut far = city.0.clone();
    far.stops.drain(2..28);
    far.patterns[0].stops[1].stop = 3;
    far.walk_links.clear();
    let far = City(far);

    let mut search = city.search(0, 29, 8 * HOUR);
    search.from = Point::new(5.0, 0.0).unwrap();
    assert_eq!(city.plan(&search), Err(NoPlan::OriginOutsideCity));
    std::mem::swap(&mut search.from, &mut search.to);
    assert_eq!(city.plan(&search), Err(NoPlan::DestinationOutsideCity));

    let mut search = far.search(0, 3, 8 * HOUR);
    search.from = city.stop(15);
    assert_eq!(far.plan(&search), Err(NoPlan::NoStopNearOrigin));
    std::mem::swap(&mut search.from, &mut search.to);
    assert_eq!(far.plan(&search), Err(NoPlan::NoStopNearDestination));

    let same = city.search(7, 7, 8 * HOUR);
    assert!(matches!(city.plan(&same), Err(NoPlan::WalkIsBetter(walk)) if walk.meters == 0));
}

#[test]
fn prefers_walking_only_when_it_is_faster() {
    // 900 m: 750 s on foot.
    let city = City::new(2, 900.0).line(&[0, 1], 13, &[8 * HOUR]);
    let search = city.search(0, 1, 8 * HOUR);
    assert!(matches!(
        city.plan(&search),
        Err(NoPlan::WalkIsBetter(walk)) if walk.seconds == 750
    ));
    let city = City::new(2, 900.0).line(&[0, 1], 12, &[8 * HOUR]);
    assert_eq!(city.plan(&search).unwrap().options.len(), 1);
}

#[test]
fn limits_transfers_and_duration() {
    let chain = |lines: u16| {
        (0..lines).fold(City::new(6, 2_000.0), |city, line| {
            let departure = 8 * HOUR + u32::from(line) * 600;
            city.line(&[line, line + 1], 5, &[departure])
        })
    };
    let city = chain(4);
    assert_eq!(
        times(&city.plan(&city.search(0, 4, 8 * HOUR)).unwrap())[0].2,
        3
    );
    let city = chain(5);
    let search = city.search(0, 5, 8 * HOUR);
    assert_eq!(city.plan(&search), Err(NoPlan::NoService));

    let long = City::new(2, 2_000.0).line(&[0, 1], 241, &[8 * HOUR]);
    let search = long.search(0, 1, 8 * HOUR);
    assert_eq!(long.plan(&search), Err(NoPlan::NoService));
    let long = City::new(2, 2_000.0).line(&[0, 1], 240, &[8 * HOUR]);
    assert_eq!(long.plan(&search).unwrap().options.len(), 1);
}

#[test]
fn stops_when_it_is_cancelled() {
    let city = City::new(2, 2_000.0).line(&[0, 1], 10, &[8 * HOUR]);
    let planner = Planner::new(city.0.clone()).unwrap();
    let search = city.search(0, 1, 8 * HOUR);
    let cancelled = planner.plan(&search, &AtomicBool::new(true));
    assert_eq!(cancelled, Err(NoPlan::Cancelled));
}

#[test]
fn refuses_a_damaged_city() {
    let mut city = City::new(2, 2_000.0).line(&[0, 1], 10, &[8 * HOUR]);
    city.0.patterns[0].stops[1].stop = 9;
    assert!(Planner::new(city.0).is_err());
}

struct Random(u64);

impl Random {
    fn below(&mut self, limit: u32) -> u32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        ((self.0 >> 32) % u64::from(limit)) as u32
    }
}

/// Short lines along a street, close in time, so that transfers and ties are common.
fn random_city(random: &mut Random) -> City {
    let positions: Vec<Coordinate> = (0..9)
        .map(|index| Coordinate {
            lat_e6: random.below(3_000) as i32,
            lon_e6: index * 6_000 + random.below(6_000) as i32,
        })
        .collect();
    let mut city = City::at(&positions)
        .service(EVERY_DAY, &[])
        .service(WEEKDAYS, &[(date(2026, 6, 10), false)]);
    for _ in 0..12 {
        let length = 2 + random.below(3);
        let first = random.below(8);
        let stops = (0..length)
            .map(|position| PatternStop {
                stop: ((first + position + random.below(2)) % 9) as u16,
                can_board: random.below(8) > 0,
                can_leave: random.below(8) > 0,
            })
            .collect();
        let mut trips: Vec<Trip> = Vec::new();
        for _ in 0..3 + random.below(4) {
            let mut now = 0;
            let mut profile = vec![StopTime {
                arrival: 0,
                departure: 0,
                estimated: false,
            }];
            for _ in 1..length {
                let arrival = now + random.below(8) * 60;
                now = arrival + random.below(2) * 60;
                profile.push(StopTime {
                    arrival,
                    departure: now,
                    estimated: false,
                });
            }
            let base = [8 * HOUR, 32 * HOUR][usize::from(random.below(4) == 0)];
            let trip = Trip {
                departure: base + random.below(60) * 60,
                profile: city.0.profiles.len() as u32,
                service: random.below(2) as u16,
                source_id: String::new(),
            };
            let is_in_order = trips.last().is_none_or(|last: &Trip| {
                let before = &city.0.profiles[last.profile as usize];
                !overtakes((trip.departure, &profile), (last.departure, before))
            });
            if is_in_order {
                city.0.profiles.push(profile);
                trips.push(trip);
            }
        }
        city.0.patterns.push(Pattern {
            line: 0,
            direction: 0,
            headsign: String::new(),
            path: None,
            stops,
            trips,
        });
    }
    city
}

/// Every possible journey, one more bus at each round, without discarding any.
struct Everything<'a> {
    city: &'a City,
    search: &'a Search,
    found: Vec<(i32, i32, usize)>,
}

/// Where a person is after a bus: stop, arrival and start of the journey.
type Position = (usize, i32, i32);

impl Everything<'_> {
    fn ride_everything(&mut self) {
        let mut positions = self.next(None, 0);
        for rides in 1..4 {
            positions = self.next(Some(&positions), rides);
        }
    }

    fn next(&mut self, positions: Option<&HashSet<Position>>, rides: usize) -> HashSet<Position> {
        let timetable = &self.city.0;
        let mut reached = HashSet::new();
        for pattern in &timetable.patterns {
            for trip in &pattern.trips {
                for offset in -2..=1 {
                    let service = &timetable.services[usize::from(trip.service)];
                    if !service.runs_on(self.search.day.plus(offset)) {
                        continue;
                    }
                    let base = trip.departure as i32 + offset * 86_400;
                    let times = &timetable.profiles[trip.profile as usize];
                    for (board, call) in pattern.stops.iter().enumerate() {
                        if !call.can_board {
                            continue;
                        }
                        let departure = base + times[board].departure as i32;
                        let starts = self.starts(positions, usize::from(call.stop), departure);
                        for leave in board + 1..pattern.stops.len() {
                            if !pattern.stops[leave].can_leave {
                                continue;
                            }
                            let stop = usize::from(pattern.stops[leave].stop);
                            let arrival = base + times[leave].arrival as i32;
                            for start in &starts {
                                self.finish(stop, arrival, *start, rides);
                                reached.insert((stop, arrival, *start));
                            }
                        }
                    }
                }
            }
        }
        reached
    }

    fn starts(
        &self,
        positions: Option<&HashSet<Position>>,
        stop: usize,
        departure: i32,
    ) -> HashSet<i32> {
        let Some(positions) = positions else {
            return self.start(stop, departure).into_iter().collect();
        };
        positions
            .iter()
            .filter(|(from, ready, _)| {
                self.transfer(*from, stop)
                    .is_some_and(|seconds| ready + 120 + seconds <= departure)
            })
            .map(|(_, _, start)| *start)
            .collect()
    }

    fn walk(&self, place: Point, stop: usize) -> Option<i32> {
        let walk = walking_estimate(place, self.city.stop(stop as u16));
        (walk.meters <= 1_000).then_some(walk.seconds as i32)
    }

    fn transfer(&self, from: usize, to: usize) -> Option<i32> {
        let walk = walking_estimate(self.city.stop(from as u16), self.city.stop(to as u16));
        (from == to || walk.meters <= 400).then_some(walk.seconds as i32)
    }

    fn start(&self, stop: usize, departure: i32) -> Option<i32> {
        let start = departure - self.walk(self.search.from, stop)?;
        let asked = self.search.second_of_day as i32;
        let is_wanted =
            self.search.when == When::ArriveBy || (asked..=asked + 7_200).contains(&start);
        is_wanted.then_some(start)
    }

    fn finish(&mut self, stop: usize, arrival: i32, start: i32, rides: usize) {
        let Some(walk) = self.walk(self.search.to, stop) else {
            return;
        };
        let end = arrival + walk;
        let asked = self.search.second_of_day as i32;
        let is_wanted =
            self.search.when == When::LeaveAfter || (asked - 7_200..=asked).contains(&end);
        if is_wanted {
            self.found.push((start, end, rides));
        }
    }

    fn best(mut self) -> Vec<(i32, i32, usize)> {
        self.found.sort_unstable();
        self.found.dedup();
        let walk = walking_estimate(self.search.from, self.search.to);
        let all = self.found.clone();
        self.found.retain(|option| {
            let is_beaten = all.iter().any(|other| {
                other != option && other.0 >= option.0 && other.1 <= option.1 && other.2 <= option.2
            });
            let seconds = option.1 - option.0;
            let is_slower = walk.meters <= 1_000 && seconds >= walk.seconds as i32;
            !is_beaten && !is_slower && seconds <= 4 * 3_600
        });
        self.found
    }
}

#[test]
fn finds_the_same_as_trying_everything() {
    let seeds = [0x9e37_79b9, 0x7f4a_7c15, 0x1234_5678, 0x0bad_cafe];
    let workers = seeds.map(|seed| thread::spawn(move || compare_random_cities(seed)));
    let totals = workers.map(|worker| worker.join().unwrap());
    let options: usize = totals.iter().map(|(options, _)| options).sum();
    let transfers: usize = totals.iter().map(|(_, transfers)| transfers).sum();
    assert!(options > 1_000 && transfers > 40, "{options} {transfers}");
}

fn compare_random_cities(seed: u64) -> (usize, usize) {
    let mut random = Random(seed);
    let (mut options, mut transfers) = (0, 0);
    for round in 0..300 {
        let city = random_city(&mut random);
        let planner = Planner::new(city.0.clone()).unwrap();
        for when in [When::LeaveAfter, When::ArriveBy] {
            let mut place = |stop: u32| {
                let stop = city.stop((stop + random.below(5)) as u16);
                let mut offset = || f64::from(random.below(6_000)) / 1e6 - 0.003;
                Point::new(stop.lat() + offset(), stop.lon() + offset()).unwrap()
            };
            let mut search = Search {
                from: place(0),
                to: place(4),
                when,
                ..city.search(0, 0, 0)
            };
            search.second_of_day = 7 * HOUR + random.below(150) * 60;
            let mut everything = Everything {
                city: &city,
                search: &search,
                found: Vec::new(),
            };
            everything.ride_everything();
            let expected = everything.best();
            let found = match planner.plan(&search, &AtomicBool::new(false)) {
                Ok(plan) if !plan.is_outside_window => times(&plan),
                _ => Vec::new(),
            };
            assert_eq!(found, expected, "seed {seed}, city {round}, {search:?}");
            options += found.len();
            transfers += found.iter().filter(|option| option.2 >= 2).count();
        }
    }
    (options, transfers)
}
