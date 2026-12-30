use std::collections::BTreeMap;

use super::{DAY_SECONDS, DayKind, HolidayTimetable, Planner, SpecialDay, service_day};
use crate::day::Day;
use crate::path;
use crate::timetable::Coordinate;

const MOST_DEPARTURES: usize = 4;

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Departures {
    pub lines: Vec<LineDepartures>,
    /// Today and the listed days whose timetable is not the regular one of that date.
    pub special_days: Vec<SpecialDay>,
}

/// Next departures of a line at a stop.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LineDepartures {
    pub line: u16,
    pub headsign: String,
    pub times: Vec<DepartureTime>,
}

/// Seconds since the start of the day of the question.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct DepartureTime {
    pub second: i32,
    pub is_estimated: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RideStop {
    pub stop: u16,
    /// Since the departure of the ride.
    pub seconds: u32,
    pub is_estimated: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RidePath {
    /// Stop and seconds since the departure from the first one of the ride.
    pub stops: Vec<RideStop>,
    pub path: Vec<Coordinate>,
}

impl Planner {
    /// Departures within 24 hours, by line and destination, with the next one first.
    pub fn departures(
        &self,
        stop: u16,
        day: Day,
        second_of_day: u32,
        holiday: HolidayTimetable,
    ) -> Departures {
        if usize::from(stop) >= self.timetable.stops.len() {
            return Departures::default();
        }
        let from = second_of_day.min(DAY_SECONDS as u32 - 1) as i32;
        let days: Vec<(i32, SpecialDay, Vec<bool>)> = (-1..=1)
            .map(|offset| {
                let day = day.plus(offset);
                let (used, kind) = service_day(&self.timetable, day, holiday);
                let services = self.timetable.services.iter();
                let runs = services.map(|service| service.runs_on(used)).collect();
                (offset, SpecialDay { day, used, kind }, runs)
            })
            .collect();
        let mut found: BTreeMap<(u16, &str), Vec<(DepartureTime, i32)>> = BTreeMap::new();
        for (pattern, position) in self.network.calls_at(stop) {
            let pattern = &self.timetable.patterns[usize::from(*pattern)];
            let position = usize::from(*position);
            if !pattern.stops[position].can_board || position + 1 == pattern.stops.len() {
                continue;
            }
            let times = found
                .entry((pattern.line, pattern.headsign.as_str()))
                .or_default();
            for trip in &pattern.trips {
                let time = self.timetable.profiles[trip.profile as usize][position];
                let second = (trip.departure + time.departure) as i32;
                for (offset, _, runs) in &days {
                    let second = second + offset * DAY_SECONDS;
                    if runs[usize::from(trip.service)]
                        && (from..from + DAY_SECONDS).contains(&second)
                    {
                        let time = DepartureTime {
                            second,
                            is_estimated: time.estimated,
                        };
                        times.push((time, *offset));
                    }
                }
            }
        }
        let mut listed = vec![0];
        let mut lines: Vec<LineDepartures> = found
            .into_iter()
            .filter(|(_, times)| !times.is_empty())
            .map(|((line, headsign), mut times)| {
                times.sort_unstable();
                times.dedup_by_key(|(time, _)| time.second);
                times.truncate(MOST_DEPARTURES);
                listed.extend(times.iter().map(|(_, offset)| *offset));
                LineDepartures {
                    line,
                    headsign: headsign.to_owned(),
                    times: times.into_iter().map(|(time, _)| time).collect(),
                }
            })
            .collect();
        lines.sort_by_key(|line| line.times[0]);
        Departures {
            lines,
            special_days: days
                .into_iter()
                .filter(|(offset, special, _)| {
                    special.kind != DayKind::Regular && listed.contains(offset)
                })
                .map(|(_, special, _)| special)
                .collect(),
        }
    }

    /// Stops and streets of a piece of a trip.
    pub fn ride_path(&self, pattern: u16, trip: u32, board: u16, leave: u16) -> Option<RidePath> {
        let pattern = self.timetable.patterns.get(usize::from(pattern))?;
        let trip = pattern.trips.get(trip as usize)?;
        let (board, leave) = (usize::from(board), usize::from(leave));
        if board >= leave || leave >= pattern.stops.len() {
            return None;
        }
        let times = &self.timetable.profiles[trip.profile as usize];
        let start = times[board].departure;
        let stops = pattern.stops[board..=leave]
            .iter()
            .zip(&times[board..=leave])
            .map(|(stop, time)| RideStop {
                stop: stop.stop,
                seconds: time.arrival.saturating_sub(start),
                is_estimated: time.estimated,
            })
            .collect();
        let position = |stop: u16| self.timetable.stops[usize::from(stop)].position;
        let positions: Vec<Coordinate> = pattern
            .stops
            .iter()
            .map(|stop| position(stop.stop))
            .collect();
        let seconds: Vec<i64> = times.iter().map(|time| time.departure.into()).collect();
        let streets = pattern.path.and_then(|index| {
            let path = &self.timetable.paths[usize::from(index)];
            let along = path::distances_along(path, &positions, &seconds)?;
            Some(path::piece(path, along[board], along[leave]))
        });
        Some(RidePath {
            stops,
            path: streets
                .filter(|path| path.len() > 1)
                .unwrap_or_else(|| positions[board..=leave].to_vec()),
        })
    }
}
