use super::{DAY_SECONDS, Planner};
use crate::guide::track::{Reach, Track};
use crate::guide::{GuidedRide, GuidedStop};
use crate::timetable::{Coordinate, Pattern, Trip};

const MOST_BUSES: usize = 3;
const ACCURACY: f64 = 50.0;
const LEFT_STOP_METERS: f64 = 30.0;

/// Position that the city published for a trip of the timetable.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LiveBus<'a> {
    pub trip: &'a str,
    pub position: Coordinate,
    pub second_of_day: u32,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ComingBus {
    /// Position in the question.
    pub bus: usize,
    pub stops_away: usize,
    pub meters: f64,
    /// It did not leave the first stop of its line yet.
    pub is_waiting: bool,
}

impl Planner {
    /// Buses of the same line that still pass at the stop and then at the destination.
    pub fn coming(
        &self,
        pattern: u16,
        board: u16,
        leave: u16,
        buses: &[LiveBus],
    ) -> Option<Vec<ComingBus>> {
        let ride = self.timetable.patterns.get(usize::from(pattern))?;
        let from = ride.stops.get(usize::from(board))?.stop;
        let to = ride.stops.get(usize::from(leave))?.stop;
        let mut coming: Vec<ComingBus> = buses
            .iter()
            .enumerate()
            .filter_map(|(index, bus)| {
                let (pattern, trip) = self.trip_of(ride.line, bus.trip)?;
                self.approach(pattern, trip, (from, to), bus)
                    .map(|found| ComingBus {
                        bus: index,
                        ..found
                    })
            })
            .collect();
        coming.sort_by(|left, right| left.meters.total_cmp(&right.meters));
        coming.truncate(MOST_BUSES);
        Some(coming)
    }

    fn trip_of(&self, line: u16, source_id: &str) -> Option<(&Pattern, &Trip)> {
        self.timetable
            .patterns
            .iter()
            .filter(|pattern| pattern.line == line)
            .find_map(|pattern| {
                let trip = pattern
                    .trips
                    .iter()
                    .find(|trip| trip.source_id == source_id)?;
                Some((pattern, trip))
            })
    }

    fn approach(
        &self,
        pattern: &Pattern,
        trip: &Trip,
        (from, to): (u16, u16),
        bus: &LiveBus,
    ) -> Option<ComingBus> {
        let track = self.track(pattern, trip);
        let second = closest_second(bus.second_of_day, trip.departure);
        let reach = Reach {
            expected: track.along_at(second),
            ..Reach::anywhere()
        };
        let along = track.place(bus.position, ACCURACY, reach)?.along;
        let stop = (0..pattern.stops.len()).find(|&index| {
            let call = pattern.stops[index];
            let continues = || {
                pattern.stops[index + 1..]
                    .iter()
                    .any(|later| later.stop == to && later.can_leave)
            };
            call.stop == from
                && call.can_board
                && along < track.along_of(index) + LEFT_STOP_METERS
                && continues()
        })?;
        Some(ComingBus {
            bus: 0,
            stops_away: (stop + 1).saturating_sub(track.next_stop(along, LEFT_STOP_METERS)),
            meters: (track.along_of(stop) - along).max(0.0),
            is_waiting: along < LEFT_STOP_METERS && second < track.departure(),
        })
    }

    fn track(&self, pattern: &Pattern, trip: &Trip) -> Track {
        let times = &self.timetable.profiles[trip.profile as usize];
        let path = pattern
            .path
            .map(|path| &self.timetable.paths[usize::from(path)]);
        Track::new(&GuidedRide {
            stops: pattern
                .stops
                .iter()
                .zip(times)
                .map(|(stop, time)| GuidedStop {
                    position: self.timetable.stops[usize::from(stop.stop)].position,
                    second: i64::from(trip.departure + time.departure),
                })
                .collect(),
            path: path.cloned().unwrap_or_default(),
        })
    }
}

/// A trip can start before midnight, and the clock of the bus starts again.
fn closest_second(second_of_day: u32, departure: u32) -> i64 {
    let day = i64::from(DAY_SECONDS);
    let since = (i64::from(second_of_day) - i64::from(departure)).rem_euclid(day);
    i64::from(departure) + if since > day / 2 { since - day } else { since }
}
