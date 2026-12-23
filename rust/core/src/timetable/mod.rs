mod check;
pub(crate) mod codec;

use serde::{Deserialize, Serialize};

use crate::day::Day;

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
        self.first_day <= day && day <= self.last_day && self.weekdays >> day.weekday() & 1 == 1
    }
}

impl Timetable {
    /// Whether the source says something specific about the date, such as a holiday.
    pub fn describes(&self, day: Day) -> bool {
        self.services.iter().any(|service| {
            service
                .exceptions
                .binary_search_by_key(&day, |(date, _)| *date)
                .is_ok()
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
