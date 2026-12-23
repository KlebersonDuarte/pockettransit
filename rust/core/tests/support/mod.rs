use std::sync::atomic::AtomicBool;

use transit_core::day::Day;
use transit_core::plan::{HolidayTimetable, NoPlan, Plan, Planner, Search, When};
use transit_core::timetable::{
    Agency, Coordinate, Info, Line, Pattern, PatternStop, Service, Stop, StopTime, Timetable, Trip,
    WalkLink, Wheelchair,
};
use transit_core::{Point, walking_estimate};

pub const HOUR: u32 = 3_600;
pub const EVERY_DAY: u8 = 0b111_1111;

pub fn date(year: i32, month: u32, day: u32) -> Day {
    Day::from_ymd(year, month, day).unwrap()
}

/// Stops in a line from west to east, `meters` apart when walking.
pub struct City(pub Timetable);

impl City {
    pub fn new(stops: u16, meters: f64) -> Self {
        let step = meters / 1.3 / 111_195.0;
        let positions: Vec<Coordinate> = (0..stops)
            .map(|index| Coordinate {
                lat_e6: 0,
                lon_e6: (f64::from(index) * step * 1e6).round() as i32,
            })
            .collect();
        Self::at(&positions)
    }

    pub fn at(positions: &[Coordinate]) -> Self {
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

    pub fn service(mut self, weekdays: u8, exceptions: &[(Day, bool)]) -> Self {
        self.0.services.push(Service {
            weekdays,
            first_day: self.0.info.first_day,
            last_day: self.0.info.last_day,
            exceptions: exceptions.to_vec(),
        });
        self
    }

    /// A line that takes `minutes` between stops, with the last service.
    pub fn line(mut self, stops: &[u16], minutes: u32, departures: &[u32]) -> Self {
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

    pub fn stop(&self, index: u16) -> Point {
        Point::from(self.0.stops[usize::from(index)].position)
    }

    pub fn search(&self, from: u16, to: u16, second_of_day: u32) -> Search {
        Search {
            from: self.stop(from),
            to: self.stop(to),
            day: date(2026, 6, 10),
            second_of_day,
            when: When::LeaveAfter,
            holiday: HolidayTimetable::Sunday,
        }
    }

    pub fn plan(&self, search: &Search) -> Result<Plan, NoPlan> {
        Planner::new(self.0.clone())
            .unwrap()
            .plan(search, &AtomicBool::new(false))
    }
}
