use crate::timetable::{Stop, Timetable};
use crate::{Point, WalkingEstimate, walking_estimate};

const METERS_PER_DEGREE: f64 = 111_195.0;

/// Fixed relations between stops, patterns and walks, prepared once for each city.
pub struct Network {
    points: Vec<Point>,
    by_latitude: Vec<(i32, u16)>,
    calls: Groups<(u16, u16)>,
    walks: Groups<(u16, WalkingEstimate)>,
}

/// Lists of different sizes stored in a single one.
struct Groups<T> {
    starts: Vec<u32>,
    items: Vec<T>,
}

impl<T: Copy> Groups<T> {
    fn new(count: usize, pairs: impl Iterator<Item = (u16, T)> + Clone, empty: T) -> Self {
        let mut starts = vec![0u32; count + 1];
        for (group, _) in pairs.clone() {
            starts[usize::from(group) + 1] += 1;
        }
        for group in 0..count {
            starts[group + 1] += starts[group];
        }
        let mut next = starts.clone();
        let mut items = vec![empty; starts[count] as usize];
        for (group, item) in pairs {
            let position = &mut next[usize::from(group)];
            items[*position as usize] = item;
            *position += 1;
        }
        Self { starts, items }
    }

    fn of(&self, group: u16) -> &[T] {
        let group = usize::from(group);
        &self.items[self.starts[group] as usize..self.starts[group + 1] as usize]
    }
}

impl Network {
    pub fn new(timetable: &Timetable) -> Self {
        let stops = &timetable.stops;
        let calls = (0..=u16::MAX)
            .zip(&timetable.patterns)
            .flat_map(|(index, pattern)| {
                (0..=u16::MAX)
                    .zip(&pattern.stops)
                    .map(move |(position, stop)| (stop.stop, (index, position)))
            });
        let walks = timetable.walk_links.iter().map(|link| {
            let walk = WalkingEstimate::of_meters(link.meters.into());
            (link.from, (link.to, walk))
        });
        let mut by_latitude: Vec<(i32, u16)> = stops
            .iter()
            .zip(0..=u16::MAX)
            .map(|(stop, index)| (stop.position.lat_e6, index))
            .collect();
        by_latitude.sort_unstable();
        Self {
            points: stops.iter().map(point).collect(),
            by_latitude,
            calls: Groups::new(stops.len(), calls, (0, 0)),
            walks: Groups::new(stops.len(), walks, (0, WalkingEstimate::of_meters(0))),
        }
    }

    /// Patterns that pass at the stop, with the position of the stop in each one.
    pub fn calls_at(&self, stop: u16) -> &[(u16, u16)] {
        self.calls.of(stop)
    }

    pub fn walks_from(&self, stop: u16) -> &[(u16, WalkingEstimate)] {
        self.walks.of(stop)
    }

    pub fn stops_near(&self, place: Point, most_meters: u32) -> Vec<(u16, WalkingEstimate)> {
        let window = f64::from(most_meters) / METERS_PER_DEGREE;
        let limit = |degrees: f64| (degrees * 1e6) as i32;
        let start = limit(place.lat() - window) - 1;
        let end = limit(place.lat() + window) + 1;
        let first = self.by_latitude.partition_point(|(lat, _)| *lat < start);
        self.by_latitude[first..]
            .iter()
            .take_while(|(lat, _)| *lat <= end)
            .map(|(_, stop)| {
                (
                    *stop,
                    walking_estimate(place, self.points[usize::from(*stop)]),
                )
            })
            .filter(|(_, walk)| walk.meters <= most_meters)
            .collect()
    }

    /// Whether the place is inside the rectangle of the stops, with a margin.
    pub fn covers(&self, place: Point, margin_meters: u32) -> bool {
        let margin = f64::from(margin_meters) / METERS_PER_DEGREE;
        let inside = |value: f64, all: &dyn Fn(&Point) -> f64, margin: f64| {
            let values = self.points.iter().map(all);
            let (least, most) = values.fold((f64::MAX, f64::MIN), |(least, most), value| {
                (least.min(value), most.max(value))
            });
            (least - margin..=most + margin).contains(&value)
        };
        let narrower = place.lat().to_radians().cos().max(0.01);
        inside(place.lat(), &|point| point.lat(), margin)
            && inside(place.lon(), &|point| point.lon(), margin / narrower)
    }
}

fn point(stop: &Stop) -> Point {
    Point::from(stop.position)
}
