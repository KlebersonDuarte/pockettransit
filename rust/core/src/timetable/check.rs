use super::{Coordinate, StopTime, Timetable, Trip};
use crate::package::{PackageError, Result};

const LONGEST_TRIP: u32 = 2 * 86_400;
const LATEST_DEPARTURE: u32 = 3 * 86_400;

impl Coordinate {
    pub(crate) fn is_valid(self) -> bool {
        self.lat_e6.unsigned_abs() <= 90_000_000 && self.lon_e6.unsigned_abs() <= 180_000_000
    }
}

impl Timetable {
    pub fn check(&self) -> Result<()> {
        if self.is_consistent() {
            Ok(())
        } else {
            Err(PackageError::Damaged)
        }
    }

    fn is_consistent(&self) -> bool {
        let most = usize::from(u16::MAX);
        self.info.first_day <= self.info.last_day
            && [
                self.agencies.len(),
                self.lines.len(),
                self.stops.len(),
                self.services.len(),
                self.paths.len(),
            ]
            .into_iter()
            .all(|length| length <= most)
            && self
                .lines
                .iter()
                .all(|line| usize::from(line.agency) < self.agencies.len())
            && self.stops.iter().all(|stop| stop.position.is_valid())
            && self.services.iter().all(|service| {
                service.weekdays < 128
                    && service
                        .exceptions
                        .windows(2)
                        .all(|pair| pair[0].0 < pair[1].0)
            })
            && self.profiles.iter().all(|profile| never_goes_back(profile))
            && self
                .paths
                .iter()
                .all(|path| path.len() >= 2 && path.iter().all(|point| point.is_valid()))
            && self
                .walk_links
                .windows(2)
                .all(|pair| (pair[0].from, pair[0].to) < (pair[1].from, pair[1].to))
            && self.walk_links.iter().all(|link| {
                link.from != link.to
                    && usize::from(link.from) < self.stops.len()
                    && usize::from(link.to) < self.stops.len()
            })
            && self.patterns_are_consistent()
    }

    fn patterns_are_consistent(&self) -> bool {
        self.patterns.iter().all(|pattern| {
            usize::from(pattern.line) < self.lines.len()
                && pattern.stops.len() >= 2
                && pattern
                    .stops
                    .iter()
                    .all(|stop| usize::from(stop.stop) < self.stops.len())
                && pattern
                    .path
                    .is_none_or(|path| usize::from(path) < self.paths.len())
                && !pattern.trips.is_empty()
                && pattern.trips.iter().all(|trip| {
                    trip.departure <= LATEST_DEPARTURE
                        && usize::from(trip.service) < self.services.len()
                        && self
                            .profiles
                            .get(trip.profile as usize)
                            .is_some_and(|profile| profile.len() == pattern.stops.len())
                })
                && pattern
                    .trips
                    .windows(2)
                    .all(|pair| !self.overtakes(&pair[1], &pair[0]))
        })
    }

    fn overtakes(&self, later: &Trip, earlier: &Trip) -> bool {
        let profile = |trip: &Trip| &self.profiles[trip.profile as usize];
        overtakes(
            (later.departure, profile(later)),
            (earlier.departure, profile(earlier)),
        )
    }
}

fn never_goes_back(profile: &[StopTime]) -> bool {
    let starts_at_zero = profile
        .first()
        .is_some_and(|first| first.arrival == 0 && first.departure == 0);
    starts_at_zero
        && profile.iter().all(|time| time.arrival <= time.departure)
        && profile
            .windows(2)
            .all(|pair| pair[0].departure <= pair[1].arrival)
        && profile
            .last()
            .is_some_and(|last| last.departure <= LONGEST_TRIP)
}

/// Whether the later trip is ahead of the earlier one at some stop.
pub fn overtakes(later: (u32, &[StopTime]), earlier: (u32, &[StopTime])) -> bool {
    later.0 < earlier.0
        || later.1.iter().zip(earlier.1).any(|(after, before)| {
            later.0 + after.arrival < earlier.0 + before.arrival
                || later.0 + after.departure < earlier.0 + before.departure
        })
}
