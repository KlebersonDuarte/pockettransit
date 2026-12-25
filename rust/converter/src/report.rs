use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use transit_core::day::{Day, national_holidays};
use transit_core::timetable::Timetable;

use crate::config::Source;
use crate::error::{ConvertError, Result};
use crate::gtfs::Problem;

const DAYS_AHEAD: i32 = 365;

#[derive(Debug, Clone, Default)]
pub struct TimetableReport {
    pub trips: usize,
    pub trips_cut: usize,
    /// Trips whose arrival was estimated because the source has no real duration.
    pub trips_impossible: usize,
    /// Times in the middle of a trip that would need more than 80 km/h.
    pub calls_impossible: usize,
    /// Meters per second of the usual trip.
    pub usual_speed: f64,
    pub ignored: BTreeMap<Problem, usize>,
    pub calls: usize,
    pub calls_estimated: usize,
    pub calls_approximate: usize,
    pub calls_without_trip: usize,
    pub sequences: usize,
    pub sequences_without_path: usize,
    pub lines_without_trips: usize,
    pub stops_without_trips: usize,
    pub stops_outside: usize,
    /// Lines of each stop that has a wrong position in the source.
    pub misplaced_stops: BTreeMap<String, BTreeSet<String>>,
}

impl TimetableReport {
    pub fn ignored_trips(&self) -> usize {
        self.ignored.values().sum()
    }

    pub fn check_ignored(&self, limit: f64) -> Result<()> {
        let ignored = self.ignored_trips();
        if ignored as f64 * 100.0 > self.trips as f64 * limit {
            return Err(ConvertError::TooManyIgnored {
                ignored,
                total: self.trips,
                limit,
                details: Reasons(&self.ignored).to_string(),
            });
        }
        if ignored == self.trips {
            return Err(ConvertError::NoTrips);
        }
        Ok(())
    }
}

struct Reasons<'a>(&'a BTreeMap<Problem, usize>);

impl fmt::Display for Reasons<'_> {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (problem, count) in self.0 {
            let reason = match problem {
                Problem::UnknownLine => "the line does not exist",
                Problem::UnknownService => "the service does not exist",
                Problem::ServiceWithoutDays => "the service never runs",
                Problem::UnknownStop => "a stop does not exist",
                Problem::RepeatedPosition => "two stops have the same position",
                Problem::WithoutStopTimes => "no stop time",
                Problem::SingleStop => "a single stop",
                Problem::WithoutFirstOrLastTime => "no time at the first or last stop",
                Problem::TimesGoBack => "times that go back",
            };
            writeln!(formatter, "    {count} {reason}")?;
        }
        Ok(())
    }
}

/// What a person must know about the next twelve months of a timetable.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Outlook {
    pub holidays_without_information: Vec<Day>,
    pub days_without_service: Vec<Day>,
}

impl Outlook {
    pub fn new(timetable: &Timetable, today: Day) -> Self {
        let first = today.max(timetable.info.first_day);
        let last = today.plus(DAYS_AHEAD).min(timetable.info.last_day);
        let days = || (first.0..=last.0).map(Day);
        Self {
            holidays_without_information: (first.ymd().0..=last.ymd().0)
                .flat_map(national_holidays)
                .filter(|day| first <= *day && *day <= last && !timetable.describes(*day))
                .collect(),
            days_without_service: days()
                .filter(|day| {
                    !timetable
                        .services
                        .iter()
                        .any(|service| service.runs_on(*day))
                })
                .collect(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct Report {
    pub city: String,
    pub timetable_source: Source,
    pub map_source: Source,
    pub timetable: TimetableReport,
    pub outlook: Outlook,
    pub first_day: Day,
    pub last_day: Day,
    pub lines: usize,
    pub stops: usize,
    pub patterns: usize,
    pub profiles: usize,
    pub walk_links: usize,
    pub paths: usize,
    pub neighbourhoods: usize,
    pub places: usize,
    pub timetable_bytes: usize,
    pub places_bytes: usize,
}

struct Days<'a>(&'a [Day]);

impl fmt::Display for Days<'_> {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}", self.0.len())?;
        for (position, day) in self.0.iter().enumerate() {
            write!(formatter, "{} {day}", if position == 0 { ":" } else { "," })?;
        }
        Ok(())
    }
}

impl fmt::Display for Report {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let source = &self.timetable;
        let ignored = source.ignored_trips();
        writeln!(formatter, "{}", self.city)?;
        for (name, source) in [
            ("Timetable", &self.timetable_source),
            ("Map", &self.map_source),
        ] {
            let Source {
                credit,
                license,
                url,
            } = source;
            writeln!(formatter, "{name}: {credit}, {license}, {url}")?;
        }
        writeln!(
            formatter,
            "Valid from {} to {}",
            self.first_day, self.last_day
        )?;
        writeln!(
            formatter,
            "timetable.ptk  {} bytes\n  {} lines, {} stops, {} trips",
            self.timetable_bytes,
            self.lines,
            self.stops,
            source.trips - ignored,
        )?;
        writeln!(
            formatter,
            "  {} patterns from {} sequences of stops, {} time profiles, {} walking links, {} paths",
            self.patterns, source.sequences, self.profiles, self.walk_links, self.paths,
        )?;
        writeln!(
            formatter,
            "  {} stop times: {} estimated by distance, {} approximate in the source",
            source.calls, source.calls_estimated, source.calls_approximate,
        )?;
        writeln!(
            formatter,
            "places.ptk  {} bytes\n  {} places, {} neighbourhoods",
            self.places_bytes, self.places, self.neighbourhoods,
        )?;
        writeln!(formatter, "Problems in the source")?;
        writeln!(formatter, "  Trips ignored: {ignored}")?;
        write!(formatter, "{}", Reasons(&source.ignored))?;
        writeln!(
            formatter,
            "  Trips cut at the limit of the city: {}",
            source.trips_cut
        )?;
        writeln!(
            formatter,
            "  Trips without a real duration, estimated at {:.1} km/h: {}",
            source.usual_speed * 3.6,
            source.trips_impossible,
        )?;
        writeln!(
            formatter,
            "  Times in the middle of a trip above 80 km/h, estimated: {}",
            source.calls_impossible,
        )?;
        writeln!(
            formatter,
            "  Stops outside the city: {}",
            source.stops_outside
        )?;
        writeln!(
            formatter,
            "  Stops without trips: {}",
            source.stops_without_trips
        )?;
        writeln!(
            formatter,
            "  Lines without trips: {}",
            source.lines_without_trips
        )?;
        writeln!(
            formatter,
            "  Stop times without trip: {}",
            source.calls_without_trip
        )?;
        writeln!(
            formatter,
            "  Sequences without a path near the stops: {}",
            source.sequences_without_path,
        )?;
        writeln!(
            formatter,
            "  Stops with a wrong position, removed from the line: {}",
            source.misplaced_stops.len(),
        )?;
        for (stop, lines) in &source.misplaced_stops {
            let lines: Vec<&str> = lines.iter().map(String::as_str).collect();
            writeln!(formatter, "    {stop}, in {}", lines.join(", "))?;
        }
        writeln!(formatter, "Next twelve months")?;
        writeln!(
            formatter,
            "  National holidays without information: {}",
            Days(&self.outlook.holidays_without_information),
        )?;
        writeln!(
            formatter,
            "  Days without service: {}",
            Days(&self.outlook.days_without_service),
        )
    }
}
