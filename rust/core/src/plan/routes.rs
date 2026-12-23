use crate::day::Day;
use crate::timetable::{Pattern, StopTime, Timetable};

const DAY_SECONDS: i32 = 86_400;

/// A pattern with the trips of one service day that matter for a search.
///
/// When `REVERSED`, time and stops are read backwards: the last stop is the first one, and
/// every time is negative. The same calculation then answers "arrive by".
pub struct Route<'a, const REVERSED: bool> {
    pub pattern_index: u16,
    pub pattern: &'a Pattern,
    pub day_offset: i32,
    pub trips: Vec<ActiveTrip<'a>>,
}

#[derive(Clone, Copy)]
pub struct ActiveTrip<'a> {
    pub index: u32,
    /// Departure in seconds since the start of the day of the search.
    pub departure: i32,
    pub times: &'a [StopTime],
}

impl<const REVERSED: bool> Route<'_, REVERSED> {
    pub fn len(&self) -> usize {
        self.pattern.stops.len()
    }

    /// Position in the pattern of a position in the direction of the search, and vice versa.
    pub fn position(&self, position: usize) -> usize {
        if REVERSED {
            self.len() - 1 - position
        } else {
            position
        }
    }

    pub fn stop(&self, position: usize) -> u16 {
        self.pattern.stops[self.position(position)].stop
    }

    pub fn can_enter(&self, position: usize) -> bool {
        let stop = self.pattern.stops[self.position(position)];
        if REVERSED {
            stop.can_leave
        } else {
            stop.can_board
        }
    }

    pub fn can_exit(&self, position: usize) -> bool {
        let stop = self.pattern.stops[self.position(position)];
        if REVERSED {
            stop.can_board
        } else {
            stop.can_leave
        }
    }

    pub fn entering(&self, trip: usize, position: usize) -> i32 {
        let trip = &self.trips[trip];
        let time = trip.times[self.position(position)];
        if REVERSED {
            -(trip.departure + time.arrival as i32)
        } else {
            trip.departure + time.departure as i32
        }
    }

    pub fn exiting(&self, trip: usize, position: usize) -> i32 {
        let trip = &self.trips[trip];
        let time = trip.times[self.position(position)];
        if REVERSED {
            -(trip.departure + time.departure as i32)
        } else {
            trip.departure + time.arrival as i32
        }
    }

    /// First trip that can still be taken at the position.
    pub fn first_from(&self, position: usize, ready: i32) -> Option<usize> {
        let (mut low, mut high) = (0, self.trips.len());
        while low < high {
            let middle = (low + high) / 2;
            if self.entering(middle, position) < ready {
                low = middle + 1;
            } else {
                high = middle;
            }
        }
        (low < self.trips.len()).then_some(low)
    }
}

/// Routes with at least one trip between two moments, for each service day.
pub fn active_routes<'a, const REVERSED: bool>(
    timetable: &'a Timetable,
    days: &[(i32, Day)],
    from: i32,
    until: i32,
) -> Vec<Route<'a, REVERSED>> {
    let running: Vec<(i32, Vec<bool>)> = days
        .iter()
        .map(|(offset, day)| {
            let services = timetable.services.iter();
            let runs = services.map(|service| service.runs_on(*day)).collect();
            (*offset, runs)
        })
        .collect();
    let mut routes = Vec::new();
    for (pattern_index, pattern) in (0..=u16::MAX).zip(&timetable.patterns) {
        for (day_offset, runs) in &running {
            let mut trips: Vec<ActiveTrip<'a>> = (0..)
                .zip(&pattern.trips)
                .filter(|(_, trip)| runs[usize::from(trip.service)])
                .map(|(index, trip)| ActiveTrip {
                    index,
                    departure: trip.departure as i32 + day_offset * DAY_SECONDS,
                    times: &timetable.profiles[trip.profile as usize],
                })
                .filter(|trip| {
                    let duration = trip.times.last().map_or(0, |last| last.arrival as i32);
                    trip.departure <= until && trip.departure + duration >= from
                })
                .collect();
            if REVERSED {
                trips.reverse();
            }
            if !trips.is_empty() {
                routes.push(Route {
                    pattern_index,
                    pattern,
                    day_offset: *day_offset,
                    trips,
                });
            }
        }
    }
    routes
}
