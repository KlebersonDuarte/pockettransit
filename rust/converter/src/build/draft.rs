use std::collections::HashMap;
use std::collections::hash_map::Entry;
use std::hash::Hash;

use transit_core::path;
use transit_core::timetable::{Coordinate, Profile};

use super::times;
use crate::gtfs::{Call, Feed, Problem};
use crate::report::TimetableReport;

pub type Sequence = Vec<(u32, bool, bool)>;

pub struct Draft {
    pub trip: usize,
    pub sequence: usize,
    /// Shape of the source, when it passes near every stop of the trip.
    pub shape: Option<usize>,
    pub departure: u32,
    pub profile: usize,
}

/// Shape and sequence of stops.
type DrawingKey = (Option<usize>, usize);

struct Drawing {
    shape: Option<usize>,
    distances: Vec<f64>,
    /// Never longer than the way of the bus, even when the path was not understood.
    straight: Vec<f64>,
    misplaced: Vec<bool>,
    sequence: usize,
}

#[derive(Default)]
pub struct Interned<T> {
    pub items: Vec<T>,
    ids: HashMap<T, usize>,
}

impl<T: Clone + Eq + Hash> Interned<T> {
    fn id(&mut self, item: T) -> usize {
        match self.ids.entry(item) {
            Entry::Occupied(entry) => *entry.get(),
            Entry::Vacant(entry) => {
                self.items.push(entry.key().clone());
                *entry.insert(self.items.len() - 1)
            }
        }
    }
}

/// Trips with their numbers still in the order of the source.
pub struct Drafts<'a> {
    feed: &'a Feed,
    pub sequences: Interned<Sequence>,
    pub profiles: Interned<Profile>,
    drawings: HashMap<DrawingKey, Drawing>,
    pub trips: Vec<Draft>,
    pub report: TimetableReport,
}

impl<'a> Drafts<'a> {
    pub fn new(feed: &'a Feed) -> Self {
        let mut drafts = Self {
            feed,
            sequences: Interned::default(),
            profiles: Interned::default(),
            drawings: HashMap::new(),
            trips: Vec::new(),
            report: TimetableReport::default(),
        };
        drafts.draft_trips();
        drafts
    }

    fn draft_trips(&mut self) {
        let feed = self.feed;
        let speeds = calls_by_trip(feed)
            .zip(&feed.trips)
            .filter(|((_, calls), trip)| trip.problem.is_none() && calls.len() > 1)
            .filter_map(|((index, calls), _)| {
                let key = self.drawing_key(index, calls);
                times::speed(calls, &self.drawings[&key].distances)
            })
            .collect();
        self.report.usual_speed = times::usual_speed(speeds);

        for ((index, own), trip) in calls_by_trip(feed).zip(&feed.trips) {
            let result = match trip.problem {
                Some(problem) => Err(problem),
                None => self.draft_trip(index, own),
            };
            self.report.trips += 1;
            self.report.trips_cut += usize::from(trip.was_cut && result.is_ok());
            if let Err(problem) = result {
                *self.report.ignored.entry(problem).or_default() += 1;
            }
        }
    }

    fn draft_trip(&mut self, index: usize, calls: &[Call]) -> Result<(), Problem> {
        match calls.len() {
            0 => return Err(Problem::WithoutStopTimes),
            1 => return Err(Problem::SingleStop),
            _ => {}
        }
        let key = self.drawing_key(index, calls);
        let drawing = &self.drawings[&key];
        let times = times::times(
            calls,
            &drawing.distances,
            &drawing.straight,
            &drawing.misplaced,
            self.report.usual_speed,
        )?;
        let (departure, profile) =
            times::without(times.departure, times.profile, &drawing.misplaced);
        if profile.len() < 2 {
            return Err(Problem::SingleStop);
        }

        let report = &mut self.report;
        report.trips_impossible += usize::from(times.is_impossible);
        report.calls_impossible += times.replaced.len();
        for (position, (call, misplaced)) in calls.iter().zip(&drawing.misplaced).enumerate() {
            if *misplaced {
                let line = &self.feed.lines[self.feed.trips[index].line];
                let stop = &self.feed.stops[call.stop as usize];
                let stop = format!("{} {}", stop.source_id, stop.name);
                let lines = report.misplaced_stops.entry(stop).or_default();
                lines.insert(line.short_name.clone());
            } else {
                report.calls += 1;
                let is_estimated = call.arrival.is_none()
                    || times.is_impossible && position > 0
                    || times.replaced.contains(&position);
                report.calls_estimated += usize::from(is_estimated);
                report.calls_approximate += usize::from(!is_estimated && call.approximate);
            }
        }
        self.trips.push(Draft {
            trip: index,
            sequence: drawing.sequence,
            shape: drawing.shape,
            departure,
            profile: self.profiles.id(profile),
        });
        Ok(())
    }

    fn drawing_key(&mut self, index: usize, calls: &[Call]) -> DrawingKey {
        let key = (
            self.feed.trips[index].shape,
            self.sequences.id(sequence(calls)),
        );
        if !self.drawings.contains_key(&key) {
            let drawing = self.draw(key.0, calls);
            self.drawings.insert(key, drawing);
        }
        key
    }

    fn draw(&mut self, shape: Option<usize>, calls: &[Call]) -> Drawing {
        let stops: Vec<Coordinate> = calls
            .iter()
            .map(|call| self.feed.stops[call.stop as usize].position)
            .collect();
        let path = shape.map_or(&[][..], |shape| &self.feed.shapes[shape]);
        let misplaced = path::misplaced(path, &stops);
        let kept = |items: &[Call]| -> Vec<Call> {
            let kept = items.iter().zip(&misplaced);
            kept.filter_map(|(call, misplaced)| (!misplaced).then_some(*call))
                .collect()
        };
        let correct = kept(calls);
        let positions: Vec<Coordinate> = correct
            .iter()
            .map(|call| self.feed.stops[call.stop as usize].position)
            .collect();
        let along = path::distances_along(path, &positions, &[]);
        let shape = shape.filter(|_| along.is_some());
        self.report.sequences_without_path += usize::from(shape.is_none());
        let straight = path::straight_distances(&positions);
        let straight_end = straight.last().copied().unwrap_or_default();
        let straight = with_gaps(&straight, straight_end, &misplaced);
        let distances = along.map_or_else(
            || straight.clone(),
            |along| with_gaps(&along, path::length(path), &misplaced),
        );
        Drawing {
            shape,
            distances,
            straight,
            sequence: self.sequences.id(sequence(&correct)),
            misplaced,
        }
    }
}

fn calls_by_trip(feed: &Feed) -> impl Iterator<Item = (usize, &[Call])> {
    let mut calls = feed.calls.as_slice();
    (0..feed.trips.len()).map(move |index| {
        let count = calls.partition_point(|call| call.trip as usize <= index);
        let (own, others) = calls.split_at(count);
        calls = others;
        (index, own)
    })
}

fn sequence(calls: &[Call]) -> Sequence {
    calls
        .iter()
        .map(|call| (call.stop, call.can_board, call.can_leave))
        .collect()
}

/// Gives a place to the misplaced stops: the ends of the path or the place of the previous stop.
fn with_gaps(distances: &[f64], end: f64, misplaced: &[bool]) -> Vec<f64> {
    let mut correct = distances.iter().copied().peekable();
    let mut previous = 0.0;
    misplaced
        .iter()
        .map(|misplaced| {
            if !misplaced {
                previous = correct.next().unwrap_or(end);
            } else if correct.peek().is_none() {
                previous = end;
            }
            previous
        })
        .collect()
}
