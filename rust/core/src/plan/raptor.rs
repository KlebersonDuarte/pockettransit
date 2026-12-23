use std::cmp::Reverse;
use std::sync::atomic::{AtomicBool, Ordering};

use super::network::Network;
use super::routes::Route;
use crate::WalkingEstimate;

pub const MOST_RIDES: usize = 4;
pub const LONGEST_SECONDS: i32 = 4 * 3_600;

const TRANSFER_SECONDS: i32 = 120;

const NEVER: i32 = i32::MAX;
const ORIGIN: u32 = u32::MAX;
const NOT_WAITING: u16 = u16::MAX;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Cancelled;

/// One bus of an option, in the direction of the search.
#[derive(Debug, Clone, Copy)]
pub struct Ride {
    pub route: u32,
    pub trip: u32,
    pub enter: u16,
    pub exit: u16,
    previous: u32,
}

#[derive(Debug, Clone)]
pub struct Found {
    pub start: i32,
    pub end: i32,
    pub rides: Vec<Ride>,
}

/// A bus that can be taken at the start, leaving the starting place at the last moment.
#[derive(Clone, Copy)]
struct FirstRide {
    start: i32,
    route: u32,
    trip: u32,
    position: u16,
}

#[derive(Clone, Copy)]
struct Taken {
    trip: usize,
    enter: u16,
    previous: u32,
}

#[derive(Clone, Copy)]
struct Ready {
    time: i32,
    ride: u32,
}

/// RAPTOR over a range of departures, from the last to the first.
///
/// Every value stays from one departure to the next. An option that starts earlier is only
/// useful when it arrives before all those that start later with the same number of buses.
pub struct Raptor<'a, const REVERSED: bool> {
    network: &'a Network,
    routes: &'a [Route<'a, REVERSED>],
    routes_of_pattern: Vec<(u32, u32)>,
    start: &'a [(u16, WalkingEstimate)],
    end_walk: Vec<Option<i32>>,
    exited: Vec<Vec<i32>>,
    ready: Vec<Vec<Ready>>,
    reached: [i32; MOST_RIDES + 1],
    latest: i32,
    rides: Vec<Ride>,
    marked: Vec<u16>,
    is_marked: Vec<bool>,
    waiting: Vec<u16>,
}

impl<'a, const REVERSED: bool> Raptor<'a, REVERSED> {
    pub fn new(
        network: &'a Network,
        routes: &'a [Route<'a, REVERSED>],
        patterns: usize,
        stops: usize,
        start: &'a [(u16, WalkingEstimate)],
        end: &[(u16, WalkingEstimate)],
    ) -> Self {
        let mut routes_of_pattern = vec![(0, 0); patterns];
        for (index, route) in (0u32..).zip(routes) {
            let range = &mut routes_of_pattern[usize::from(route.pattern_index)];
            if range.0 == range.1 {
                range.0 = index;
            }
            range.1 = index + 1;
        }
        let mut end_walk = vec![None; stops];
        for (stop, walk) in end {
            end_walk[usize::from(*stop)] = Some(walk.seconds as i32);
        }
        let nothing = Ready {
            time: NEVER,
            ride: ORIGIN,
        };
        Self {
            network,
            routes,
            routes_of_pattern,
            start,
            end_walk,
            exited: vec![vec![NEVER; stops]; MOST_RIDES + 1],
            ready: vec![vec![nothing; stops]; MOST_RIDES + 1],
            reached: [NEVER; MOST_RIDES + 1],
            latest: NEVER,
            rides: Vec::new(),
            marked: Vec::new(),
            is_marked: vec![false; stops],
            waiting: vec![NOT_WAITING; routes.len()],
        }
    }

    /// Options that start between the two moments and that no other option beats.
    pub fn search(
        &mut self,
        from: i32,
        until: i32,
        cancel: &AtomicBool,
    ) -> Result<Vec<Found>, Cancelled> {
        let mut options = Vec::new();
        for group in self
            .first_rides(from, until)
            .chunk_by(|left, right| left.start == right.start)
        {
            if cancel.load(Ordering::Relaxed) {
                return Err(Cancelled);
            }
            let start = group[0].start;
            self.latest = start.saturating_add(LONGEST_SECONDS);
            for round in 1..=MOST_RIDES {
                let arrival = if round == 1 {
                    self.take_first(group)
                } else {
                    self.take_next(round)
                };
                if let Some((end, ride)) = arrival {
                    options.push(Found {
                        start,
                        end,
                        rides: self.rides_until(ride),
                    });
                }
                if self.marked.is_empty() {
                    break;
                }
            }
            for stop in self.marked.drain(..) {
                self.is_marked[usize::from(stop)] = false;
            }
        }
        Ok(options)
    }

    /// From the last to the first.
    fn first_rides(&self, from: i32, until: i32) -> Vec<FirstRide> {
        let mut rides = Vec::new();
        for (stop, walk) in self.start {
            let walk = walk.seconds as i32;
            for (pattern, position) in self.network.calls_at(*stop) {
                for route_index in self.routes_of(*pattern) {
                    let route = &self.routes[route_index as usize];
                    let position = route.position(usize::from(*position));
                    if !route.can_enter(position) {
                        continue;
                    }
                    let first = route.first_from(position, from + walk);
                    rides.extend(
                        (first.unwrap_or(route.trips.len())..route.trips.len())
                            .map(|trip| FirstRide {
                                start: route.entering(trip, position) - walk,
                                route: route_index,
                                trip: trip as u32,
                                position: position as u16,
                            })
                            .take_while(|ride| ride.start <= until),
                    );
                }
            }
        }
        rides.sort_unstable_by_key(|ride| {
            (Reverse(ride.start), ride.route, ride.trip, ride.position)
        });
        rides
    }

    fn routes_of(&self, pattern: u16) -> std::ops::Range<u32> {
        let (start, end) = self.routes_of_pattern[usize::from(pattern)];
        start..end
    }

    fn wait_at(&mut self, round: usize, stop: u16, time: i32, ride: u32) {
        let index = usize::from(stop);
        if time >= self.ready[round][index].time.min(self.reached[round + 1]) {
            return;
        }
        for later in &mut self.ready[round..] {
            if time < later[index].time {
                later[index] = Ready { time, ride };
            }
        }
        if !self.is_marked[index] {
            self.is_marked[index] = true;
            self.marked.push(stop);
        }
    }

    fn take_first(&mut self, group: &[FirstRide]) -> Option<(i32, u32)> {
        let mut exits = Vec::new();
        let mut arrival = None;
        for ride in group {
            let taken = Taken {
                trip: ride.trip as usize,
                enter: ride.position,
                previous: ORIGIN,
            };
            let from = ride.position + 1;
            self.follow(1, ride.route, from, Some(taken), &mut exits, &mut arrival);
        }
        self.wait_after(1, exits);
        arrival
    }

    /// Takes one more bus from every marked stop. Returns the new arrival at the end.
    fn take_next(&mut self, round: usize) -> Option<(i32, u32)> {
        let mut queue = Vec::new();
        for stop in std::mem::take(&mut self.marked) {
            self.is_marked[usize::from(stop)] = false;
            for (pattern, position) in self.network.calls_at(stop) {
                for route in self.routes_of(*pattern) {
                    let position =
                        self.routes[route as usize].position(usize::from(*position)) as u16;
                    let waiting = &mut self.waiting[route as usize];
                    if *waiting == NOT_WAITING {
                        queue.push(route);
                    }
                    *waiting = (*waiting).min(position);
                }
            }
        }
        queue.sort_unstable();

        let mut exits = Vec::new();
        let mut arrival = None;
        for route in queue {
            let first = std::mem::replace(&mut self.waiting[route as usize], NOT_WAITING);
            self.follow(round, route, first, None, &mut exits, &mut arrival);
        }
        self.wait_after(round, exits);
        arrival
    }

    fn wait_after(&mut self, round: usize, exits: Vec<(u16, i32, u32)>) {
        if round == MOST_RIDES {
            return;
        }
        for (stop, time, ride) in exits {
            if time > self.exited[round][usize::from(stop)] {
                continue;
            }
            self.wait_at(round, stop, time + TRANSFER_SECONDS, ride);
            let network = self.network;
            for (other, walk) in network.walks_from(stop) {
                let time = time + TRANSFER_SECONDS + walk.seconds as i32;
                self.wait_at(round, *other, time, ride);
            }
        }
    }

    fn follow(
        &mut self,
        round: usize,
        route_index: u32,
        first: u16,
        mut taken: Option<Taken>,
        exits: &mut Vec<(u16, i32, u32)>,
        arrival: &mut Option<(i32, u32)>,
    ) {
        let routes = self.routes;
        let route = &routes[route_index as usize];
        for position in usize::from(first)..route.len() {
            let stop = usize::from(route.stop(position));
            if let Some(Taken {
                trip,
                enter,
                previous,
            }) = taken
                && route.can_exit(position)
                && (round < MOST_RIDES || self.end_walk[stop].is_some())
            {
                let time = route.exiting(trip, position);
                let limit = self.exited[round][stop].min(self.reached[round]);
                if time < limit && time <= self.latest {
                    let ride = self.rides.len() as u32;
                    self.rides.push(Ride {
                        route: route_index,
                        trip: trip as u32,
                        enter,
                        exit: position as u16,
                        previous,
                    });
                    for later in &mut self.exited[round..] {
                        later[stop] = later[stop].min(time);
                    }
                    exits.push((stop as u16, time, ride));
                    if let Some(walk) = self.end_walk[stop]
                        && time + walk < self.reached[round]
                    {
                        let end = time + walk;
                        for later in &mut self.reached[round..] {
                            *later = (*later).min(end);
                        }
                        *arrival = Some((end, ride));
                    }
                }
            }
            if round == 1 || !route.can_enter(position) {
                continue;
            }
            let ready = self.ready[round - 1][stop];
            let is_ready = ready.time != NEVER
                && taken.is_none_or(|taken| ready.time <= route.entering(taken.trip, position));
            if is_ready
                && let Some(trip) = route.first_from(position, ready.time)
                && taken.is_none_or(|taken| trip < taken.trip)
            {
                taken = Some(Taken {
                    trip,
                    enter: position as u16,
                    previous: ready.ride,
                });
            }
        }
    }

    fn rides_until(&self, last: u32) -> Vec<Ride> {
        let mut rides = Vec::new();
        let mut next = last;
        while next != ORIGIN {
            let ride = self.rides[next as usize];
            rides.push(ride);
            next = ride.previous;
        }
        rides.reverse();
        rides
    }
}
