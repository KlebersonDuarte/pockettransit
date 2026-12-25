mod check;
pub(crate) mod codec;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::day::{Day, is_national_holiday};

pub use check::overtakes;

#[derive(Debug, Clone, PartialEq)]
pub struct Timetable {
    pub info: Info,
    pub agencies: Vec<Agency>,
    pub lines: Vec<Line>,
    pub stops: Vec<Stop>,
    pub services: Vec<Service>,
    pub profiles: Vec<Profile>,
    pub patterns: Vec<Pattern>,
    pub walk_links: Vec<WalkLink>,
    pub paths: Vec<Vec<Coordinate>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Info {
    pub city: String,
    pub city_name: String,
    pub time_zone: String,
    pub source_version: String,
    pub first_day: Day,
    pub last_day: Day,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Agency {
    pub name: String,
    pub url: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Line {
    pub source_id: String,
    pub short_name: String,
    pub long_name: String,
    pub color: u32,
    pub agency: u16,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct Coordinate {
    pub lat_e6: i32,
    pub lon_e6: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Wheelchair {
    Unknown,
    Yes,
    No,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Stop {
    pub source_id: String,
    pub name: String,
    pub position: Coordinate,
    pub wheelchair: Wheelchair,
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Service {
    /// Monday is the lowest bit.
    pub weekdays: u8,
    pub first_day: Day,
    pub last_day: Day,
    pub exceptions: Vec<(Day, bool)>,
}

impl Service {
    pub fn runs_on(&self, day: Day) -> bool {
        if let Ok(found) = self
            .exceptions
            .binary_search_by_key(&day, |(date, _)| *date)
        {
            return self.exceptions[found].1;
        }
        self.usually_runs_on(day)
    }

    fn usually_runs_on(&self, day: Day) -> bool {
        self.first_day <= day && day <= self.last_day && self.weekdays >> day.weekday() & 1 == 1
    }
}

impl Timetable {
    /// Whether the source says something specific about the date, such as a holiday.
    ///
    /// One extra trip or a school line that stops does not describe a whole holiday.
    pub fn describes(&self, day: Day) -> bool {
        let has_exceptions = self.services.iter().any(|service| {
            service
                .exceptions
                .binary_search_by_key(&day, |(date, _)| *date)
                .is_ok()
        });
        has_exceptions
            && (day.weekday() == Day::SUNDAY
                || !is_national_holiday(day)
                || self.replaces_most_trips(day))
    }

    fn replaces_most_trips(&self, day: Day) -> bool {
        let trips = self.patterns.iter().flat_map(|pattern| &pattern.trips);
        let (mut usual, mut removed) = (0, 0);
        for trip in trips {
            let service = &self.services[usize::from(trip.service)];
            if service.usually_runs_on(day) {
                usual += 1;
                removed += usize::from(!service.runs_on(day));
            }
        }
        2 * removed >= usual
    }

    /// Middle of the square kilometer with the most departures. The middle of the
    /// area of a city can be a forest.
    pub fn busiest_place(&self) -> Option<Coordinate> {
        const CELL_E6: i32 = 10_000;
        let mut departures: BTreeMap<(i32, i32), usize> = BTreeMap::new();
        for pattern in &self.patterns {
            for PatternStop { stop, .. } in &pattern.stops {
                let Coordinate { lat_e6, lon_e6 } = self.stops[usize::from(*stop)].position;
                let cell = (lat_e6.div_euclid(CELL_E6), lon_e6.div_euclid(CELL_E6));
                *departures.entry(cell).or_default() += pattern.trips.len();
            }
        }
        let ((lat, lon), _) = departures.into_iter().max_by_key(|(_, count)| *count)?;
        Some(Coordinate {
            lat_e6: lat * CELL_E6 + CELL_E6 / 2,
            lon_e6: lon * CELL_E6 + CELL_E6 / 2,
        })
    }
}

/// Seconds since the departure from the first stop of the trip.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct StopTime {
    pub arrival: u32,
    pub departure: u32,
    pub estimated: bool,
}

pub type Profile = Vec<StopTime>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct PatternStop {
    pub stop: u16,
    pub can_board: bool,
    pub can_leave: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pattern {
    pub line: u16,
    pub direction: u8,
    pub headsign: String,
    pub path: Option<u16>,
    pub stops: Vec<PatternStop>,
    pub trips: Vec<Trip>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Trip {
    /// Seconds since the start of the service day. Can pass 24 hours.
    pub departure: u32,
    pub profile: u32,
    pub service: u16,
    pub source_id: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct WalkLink {
    pub from: u16,
    pub to: u16,
    pub meters: u16,
}
