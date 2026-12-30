mod coming;
mod days;
mod journeys;
mod network;
mod raptor;
mod routes;
mod stops;

use std::sync::atomic::AtomicBool;

use network::Network;
use raptor::{Found, LONGEST_SECONDS, Raptor, Ride};
use routes::{ActiveTrip, Route, active_routes};

use crate::day::Day;
use crate::package::PackageError;
use crate::timetable::Timetable;
use crate::{Point, WalkingEstimate, walking_estimate};

pub use coming::{ComingBus, LiveBus};
pub use days::{DayKind, HolidayTimetable, service_day};
pub use journeys::Journey;
pub use stops::{DepartureTime, Departures, LineDepartures, RidePath, RideStop};

const DAY_SECONDS: i32 = 86_400;
const WINDOW_SECONDS: i32 = 2 * 3_600;
const MOST_WINDOWS: i32 = 12;
const MOST_WALK_METERS: u32 = 1_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum When {
    LeaveAfter,
    ArriveBy,
}

/// A question in the time zone of the city.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Search {
    pub from: Point,
    pub to: Point,
    pub day: Day,
    pub second_of_day: u32,
    pub when: When,
    pub holiday: HolidayTimetable,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Plan {
    /// In order of departure.
    pub options: Vec<TripOption>,
    /// The whole way on foot, for comparison.
    pub walk: WalkingEstimate,
    /// Whether nothing exists in the two hours that the person asked for.
    pub is_outside_window: bool,
    /// Days whose timetable is not the regular one of that date.
    pub special_days: Vec<SpecialDay>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SpecialDay {
    pub day: Day,
    pub used: Day,
    pub kind: DayKind,
}

/// Times are seconds since the start of the day of the search, and can be negative.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TripOption {
    pub departure: i32,
    pub arrival: i32,
    pub steps: Vec<Step>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Place {
    Origin,
    Destination,
    Stop(u16),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Step {
    Walk {
        from: Place,
        to: Place,
        walk: WalkingEstimate,
    },
    Ride(RideStep),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RideStep {
    pub pattern: u16,
    pub trip: u32,
    pub service_day: Day,
    /// Positions in the stops of the pattern.
    pub board: u16,
    pub leave: u16,
    pub departure: i32,
    pub arrival: i32,
    pub is_departure_estimated: bool,
    pub is_arrival_estimated: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum NoPlan {
    #[error("the origin is outside the city")]
    OriginOutsideCity,
    #[error("the destination is outside the city")]
    DestinationOutsideCity,
    #[error("no stop near the origin")]
    NoStopNearOrigin,
    #[error("no stop near the destination")]
    NoStopNearDestination,
    #[error("walking is faster than every bus")]
    WalkIsBetter(WalkingEstimate),
    #[error("no service in the next 24 hours")]
    NoService,
    #[error("the search was cancelled")]
    Cancelled,
}

impl TripOption {
    pub fn rides(&self) -> impl Iterator<Item = &RideStep> {
        self.steps.iter().filter_map(|step| match step {
            Step::Ride(ride) => Some(ride),
            Step::Walk { .. } => None,
        })
    }

    pub fn transfers(&self) -> usize {
        self.rides().count().saturating_sub(1)
    }
}

/// A city ready to answer. It never changes, so several searches can use it at the same time.
pub struct Planner {
    timetable: Timetable,
    network: Network,
}

struct Ends {
    from: Vec<(u16, WalkingEstimate)>,
    to: Vec<(u16, WalkingEstimate)>,
}

impl Planner {
    pub fn new(timetable: Timetable) -> Result<Self, PackageError> {
        timetable.check()?;
        let network = Network::new(&timetable);
        Ok(Self { timetable, network })
    }

    pub fn timetable(&self) -> &Timetable {
        &self.timetable
    }

    pub fn plan(&self, search: &Search, cancel: &AtomicBool) -> Result<Plan, NoPlan> {
        if !self.network.covers(search.from, MOST_WALK_METERS) {
            return Err(NoPlan::OriginOutsideCity);
        }
        if !self.network.covers(search.to, MOST_WALK_METERS) {
            return Err(NoPlan::DestinationOutsideCity);
        }
        let walk = walking_estimate(search.from, search.to);
        let can_walk = walk.meters <= MOST_WALK_METERS;
        let ends = Ends {
            from: self.network.stops_near(search.from, MOST_WALK_METERS),
            to: self.network.stops_near(search.to, MOST_WALK_METERS),
        };
        if !can_walk && ends.from.is_empty() {
            return Err(NoPlan::NoStopNearOrigin);
        }
        if !can_walk && ends.to.is_empty() {
            return Err(NoPlan::NoStopNearDestination);
        }

        let longest = if can_walk {
            LONGEST_SECONDS.min(walk.seconds as i32 - 1)
        } else {
            LONGEST_SECONDS
        };
        for window in 0..if can_walk { 1 } else { MOST_WINDOWS } {
            let mut options = match search.when {
                When::LeaveAfter => self.options::<false>(search, &ends, window, cancel),
                When::ArriveBy => self.options::<true>(search, &ends, window, cancel),
            }?;
            options.retain(|option| option.arrival - option.departure <= longest);
            if options.is_empty() {
                continue;
            }
            options.sort_by_key(|option| (option.departure, option.arrival));
            return Ok(Plan {
                special_days: self.special_days(search, &options),
                options,
                walk,
                is_outside_window: window > 0,
            });
        }
        Err(if can_walk {
            NoPlan::WalkIsBetter(walk)
        } else {
            NoPlan::NoService
        })
    }

    fn options<const REVERSED: bool>(
        &self,
        search: &Search,
        ends: &Ends,
        window: i32,
        cancel: &AtomicBool,
    ) -> Result<Vec<TripOption>, NoPlan> {
        let asked = search.second_of_day.min(DAY_SECONDS as u32 - 1) as i32;
        let first = if REVERSED { -asked } else { asked };
        let from = first + window * WINDOW_SECONDS + i32::from(window > 0);
        let until = first + (window + 1) * WINDOW_SECONDS;
        let (earliest, latest) = if REVERSED {
            (-until - LONGEST_SECONDS, -from)
        } else {
            (from, until + LONGEST_SECONDS)
        };
        let days: Vec<(i32, Day)> = (earliest.div_euclid(DAY_SECONDS) - 1
            ..=latest.div_euclid(DAY_SECONDS))
            .map(|offset| {
                let day = search.day.plus(offset);
                let (used, _) = service_day(&self.timetable, day, search.holiday);
                (offset, used)
            })
            .collect();
        let routes = active_routes::<REVERSED>(&self.timetable, &days, earliest, latest);
        let (start, end) = if REVERSED {
            (&ends.to, &ends.from)
        } else {
            (&ends.from, &ends.to)
        };
        let found = Raptor::new(
            &self.network,
            &routes,
            self.timetable.patterns.len(),
            self.timetable.stops.len(),
            start,
            end,
        )
        .search(from, until, cancel)
        .map_err(|_| NoPlan::Cancelled)?;
        Ok(found
            .iter()
            .map(|found| self.describe(search, ends, &routes, found))
            .collect())
    }

    fn describe<const REVERSED: bool>(
        &self,
        search: &Search,
        ends: &Ends,
        routes: &[Route<'_, REVERSED>],
        found: &Found,
    ) -> TripOption {
        let mut rides: Vec<(RideStep, u16, u16)> = found
            .rides
            .iter()
            .map(|ride| ride_step(search.day, routes, ride))
            .collect();
        if REVERSED {
            rides.reverse();
        }
        let near = |stops: &[(u16, WalkingEstimate)], stop: u16| {
            stops
                .iter()
                .find(|(other, _)| *other == stop)
                .map(|(_, walk)| *walk)
        };

        let mut steps = Vec::new();
        let walk_to = |steps: &mut Vec<Step>, from, to, walk: Option<WalkingEstimate>| {
            if let Some(walk) = walk.filter(|walk| walk.meters > 0) {
                steps.push(Step::Walk { from, to, walk });
            }
        };
        let mut last = None;
        for (ride, board, leave) in rides {
            let to = Place::Stop(board);
            match last {
                None => walk_to(&mut steps, Place::Origin, to, near(&ends.from, board)),
                Some(last) => {
                    let walk = near(self.network.walks_from(last), board);
                    walk_to(&mut steps, Place::Stop(last), to, walk);
                }
            }
            steps.push(Step::Ride(ride));
            last = Some(leave);
        }
        if let Some(last) = last {
            let walk = near(&ends.to, last);
            walk_to(&mut steps, Place::Stop(last), Place::Destination, walk);
        }
        let (departure, arrival) = if REVERSED {
            (-found.end, -found.start)
        } else {
            (found.start, found.end)
        };
        TripOption {
            departure,
            arrival,
            steps,
        }
    }

    fn special_days(&self, search: &Search, options: &[TripOption]) -> Vec<SpecialDay> {
        let mut days: Vec<Day> = options
            .iter()
            .flat_map(TripOption::rides)
            .map(|ride| ride.service_day)
            .collect();
        days.sort_unstable();
        days.dedup();
        days.into_iter()
            .map(|day| {
                let (used, kind) = service_day(&self.timetable, day, search.holiday);
                SpecialDay { day, used, kind }
            })
            .filter(|special| special.kind != DayKind::Regular)
            .collect()
    }
}

fn ride_step<const REVERSED: bool>(
    day: Day,
    routes: &[Route<'_, REVERSED>],
    ride: &Ride,
) -> (RideStep, u16, u16) {
    let route = &routes[ride.route as usize];
    let ActiveTrip {
        index,
        departure,
        times,
    } = route.trips[ride.trip as usize];
    let mut board = route.position(ride.enter.into());
    let mut leave = route.position(ride.exit.into());
    if REVERSED {
        std::mem::swap(&mut board, &mut leave);
    }
    let step = RideStep {
        pattern: route.pattern_index,
        trip: index,
        service_day: day.plus(route.day_offset),
        board: board as u16,
        leave: leave as u16,
        departure: departure + times[board].departure as i32,
        arrival: departure + times[leave].arrival as i32,
        is_departure_estimated: times[board].estimated,
        is_arrival_estimated: times[leave].estimated,
    };
    let stop = |position: usize| route.pattern.stops[position].stop;
    (step, stop(board), stop(leave))
}
