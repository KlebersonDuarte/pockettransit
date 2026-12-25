use super::{GuidedRide, GuidedStop};
use crate::path::{Flat, Plane, distance, distances_along, nearest, straight_distances};
use crate::timetable::Coordinate;

pub const FARTHEST_METERS: f64 = 150.0;
const FAR_COST: f64 = 0.02;

/// The path of one ride, measured in meters from the boarding stop.
pub struct Track {
    plane: Plane,
    path: Vec<Flat>,
    starts: Vec<f64>,
    stops: Vec<(f64, i64)>,
    pub length: f64,
}

/// Where the bus is expected, and how far a reading can be from there without being a jump.
#[derive(Clone, Copy)]
pub struct Reach {
    pub expected: f64,
    pub least: f64,
    pub most: f64,
}

/// Meters from the boarding stop, and how far from the street the position was.
#[derive(Clone, Copy)]
pub struct Place {
    pub along: f64,
    pub away: f64,
}

impl Reach {
    pub fn anywhere() -> Self {
        Self {
            expected: 0.0,
            least: 0.0,
            most: f64::INFINITY,
        }
    }
}

impl Track {
    pub fn new(ride: &GuidedRide) -> Self {
        let positions: Vec<Coordinate> = ride.stops.iter().map(|stop| stop.position).collect();
        let streets = (ride.path.len() > 1)
            .then(|| distances_along(&ride.path, &positions))
            .flatten();
        let (path, along) = match streets {
            Some(along) => (&ride.path, along),
            None => (&positions, straight_distances(&positions)),
        };
        let plane = Plane::around(positions[0]);
        let path: Vec<Flat> = path.iter().map(|point| plane.flat(*point)).collect();
        let mut starts = Vec::with_capacity(path.len());
        let mut length = 0.0;
        for pair in path.windows(2) {
            starts.push(length);
            length += distance(pair[0], pair[1]);
        }
        let time = |stop: &GuidedStop| stop.second;
        Self {
            plane,
            path,
            starts,
            stops: along.into_iter().zip(ride.stops.iter().map(time)).collect(),
            length,
        }
    }

    /// The part of the path that best explains a position, when one is near enough.
    pub fn place(&self, position: Coordinate, accuracy: f64, reach: Reach) -> Option<Place> {
        let point = self.plane.flat(position);
        let cost = |place: &Place| place.away + FAR_COST * (place.along - reach.expected).abs();
        self.path
            .windows(2)
            .zip(&self.starts)
            .filter_map(|(pair, start)| {
                let (part, away) = nearest(point, pair[0], pair[1]);
                let along = start + part * distance(pair[0], pair[1]);
                let is_near = away <= FARTHEST_METERS + accuracy;
                let is_possible = (reach.least..=reach.most).contains(&along);
                (is_near && is_possible).then_some(Place { along, away })
            })
            .min_by(|left, right| cost(left).total_cmp(&cost(right)))
    }

    pub fn meters_to(&self, position: Coordinate, stop: Coordinate) -> f64 {
        distance(self.plane.flat(position), self.plane.flat(stop))
    }

    pub fn along_of(&self, stop: usize) -> f64 {
        self.stops[stop].0
    }

    /// The stop before the last one.
    pub fn previous_stop(&self) -> f64 {
        self.stops[self.stops.len() - 2].0
    }

    /// The first stop that the bus did not leave yet, never the boarding one.
    pub fn next_stop(&self, along: f64, margin: f64) -> usize {
        (1..self.stops.len())
            .find(|&index| along < self.stops[index].0 + margin)
            .unwrap_or(self.stops.len() - 1)
    }

    pub fn departure(&self) -> i64 {
        self.stops[0].1
    }

    pub fn arrival(&self) -> i64 {
        self.stops[self.stops.len() - 1].1
    }

    /// Meters travelled at a time of the timetable.
    pub fn along_at(&self, second: i64) -> f64 {
        let after = self.stops.partition_point(|stop| stop.1 <= second);
        between(
            &self.stops,
            after,
            second as f64,
            |stop| stop.1 as f64,
            |stop| stop.0,
        )
    }

    /// Time of the timetable for some meters travelled.
    pub fn second_at(&self, along: f64) -> i64 {
        let after = self.stops.partition_point(|stop| stop.0 <= along);
        between(
            &self.stops,
            after,
            along,
            |stop| stop.0,
            |stop| stop.1 as f64,
        )
        .round() as i64
    }
}

fn between(
    stops: &[(f64, i64)],
    after: usize,
    value: f64,
    key: impl Fn(&(f64, i64)) -> f64,
    answer: impl Fn(&(f64, i64)) -> f64,
) -> f64 {
    let Some(next) = stops.get(after) else {
        return answer(&stops[stops.len() - 1]);
    };
    if after == 0 {
        return answer(next);
    }
    let previous = &stops[after - 1];
    let part = (value - key(previous)) / (key(next) - key(previous));
    answer(previous) + part * (answer(next) - answer(previous))
}
