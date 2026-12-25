use crate::timetable::Coordinate;

const METERS_PER_DEGREE: f64 = 111_195.0;
const FARTHEST_STOP_METERS: f64 = 500.0;
const IMPOSSIBLE_DETOUR_METERS: f64 = 3_000.0;
const SIMPLIFY_METERS: f64 = 5.0;
const FASTEST: f64 = 25.0;
const ROUNDED_TIME_METERS: f64 = 500.0;
const TOO_FAST_COST: f64 = 2_500.0;

pub(crate) type Flat = (f64, f64);

/// Flat plane in meters, precise enough for the size of a city.
pub(crate) struct Plane {
    origin: Coordinate,
    east_scale: f64,
}

impl Plane {
    pub(crate) fn around(origin: Coordinate) -> Self {
        let latitude = f64::from(origin.lat_e6) / 1e6;
        Self {
            origin,
            east_scale: latitude.to_radians().cos(),
        }
    }

    fn coordinate(&self, (east, north): Flat) -> Coordinate {
        let whole =
            |meters: f64, origin: i32| origin + (meters / METERS_PER_DEGREE * 1e6).round() as i32;
        Coordinate {
            lat_e6: whole(north, self.origin.lat_e6),
            lon_e6: whole(east / self.east_scale, self.origin.lon_e6),
        }
    }

    pub(crate) fn flat(&self, point: Coordinate) -> Flat {
        let degrees = |value: i32, origin: i32| (f64::from(value) - f64::from(origin)) / 1e6;
        (
            degrees(point.lon_e6, self.origin.lon_e6) * METERS_PER_DEGREE * self.east_scale,
            degrees(point.lat_e6, self.origin.lat_e6) * METERS_PER_DEGREE,
        )
    }
}

pub(crate) fn distance(from: Flat, to: Flat) -> f64 {
    (to.0 - from.0).hypot(to.1 - from.1)
}

/// Nearest place of the segment: how much of it was travelled, from 0 to 1, and the distance.
pub(crate) fn nearest(point: Flat, start: Flat, end: Flat) -> (f64, f64) {
    let (dx, dy) = (end.0 - start.0, end.1 - start.1);
    let length = dx * dx + dy * dy;
    let part = if length == 0.0 {
        0.0
    } else {
        (((point.0 - start.0) * dx + (point.1 - start.1) * dy) / length).clamp(0.0, 1.0)
    };
    let place = (start.0 + part * dx, start.1 + part * dy);
    (part, distance(point, place))
}

pub fn straight_distances(stops: &[Coordinate]) -> Vec<f64> {
    let Some(first) = stops.first() else {
        return Vec::new();
    };
    let plane = Plane::around(*first);
    let mut total = 0.0;
    let mut previous = plane.flat(*first);
    stops
        .iter()
        .map(|stop| {
            let current = plane.flat(*stop);
            total += distance(previous, current);
            previous = current;
            total
        })
        .collect()
}

#[derive(Clone, Copy)]
struct Candidate {
    along: f64,
    cost: f64,
    previous: usize,
}

/// Meters from the start of the path to each stop, which never go back.
///
/// Every stop has several possible places when the line passes twice through the same
/// street, so the whole sequence is chosen together by the smallest total distance. The
/// times, when they make sense, exclude a passage that the bus could not reach yet.
pub fn distances_along(
    path: &[Coordinate],
    stops: &[Coordinate],
    seconds: &[i64],
) -> Option<Vec<f64>> {
    let plane = Plane::around(*path.first()?);
    let path: Vec<Flat> = path.iter().map(|point| plane.flat(*point)).collect();
    let mut starts = Vec::with_capacity(path.len());
    let mut length = 0.0;
    for pair in path.windows(2) {
        starts.push(length);
        length += distance(pair[0], pair[1]);
    }

    let duration = seconds.last().unwrap_or(&0) - seconds.first().unwrap_or(&0);
    let seconds = if duration as f64 * FASTEST < length {
        &[]
    } else {
        seconds
    };

    let mut levels: Vec<Vec<Candidate>> = Vec::with_capacity(stops.len());
    for (index, stop) in stops.iter().enumerate() {
        let stop = plane.flat(*stop);
        let mut level: Vec<Candidate> = Vec::new();
        for (pair, start) in path.windows(2).zip(&starts) {
            let (part, away) = nearest(stop, pair[0], pair[1]);
            if away <= FARTHEST_STOP_METERS {
                level.push(Candidate {
                    along: start + part * distance(pair[0], pair[1]),
                    cost: (away * away).round(),
                    previous: 0,
                });
            }
        }
        if let Some(before) = levels.last() {
            let reachable = match (seconds.get(index - 1), seconds.get(index)) {
                (Some(left), Some(arrived)) => {
                    ROUNDED_TIME_METERS + FASTEST * (arrived - left).max(0) as f64
                }
                _ => f64::INFINITY,
            };
            level = continue_from(before, &level, reachable);
        }
        if level.is_empty() {
            return None;
        }
        levels.push(level);
    }

    let mut chosen = levels
        .last()?
        .iter()
        .enumerate()
        .min_by(|left, right| left.1.cost.total_cmp(&right.1.cost))?
        .0;
    let mut result = vec![0.0; stops.len()];
    for (position, level) in levels.iter().enumerate().rev() {
        result[position] = level[chosen].along;
        chosen = level[chosen].previous;
    }
    Some(result)
}

/// Piece of the path between two distances from its start.
pub fn piece(path: &[Coordinate], from: f64, to: f64) -> Vec<Coordinate> {
    let Some(first) = path.first() else {
        return Vec::new();
    };
    let plane = Plane::around(*first);
    let mut result = Vec::new();
    let mut start = 0.0;
    for pair in path.windows(2) {
        let [begin, finish] = [plane.flat(pair[0]), plane.flat(pair[1])];
        let length = distance(begin, finish);
        let at = |meters: f64| {
            let part = ((meters - start) / length).clamp(0.0, 1.0);
            plane.coordinate((
                begin.0 + part * (finish.0 - begin.0),
                begin.1 + part * (finish.1 - begin.1),
            ))
        };
        if length > 0.0 && start + length >= from && start <= to {
            result.push(at(from.max(start)));
            result.push(at(to.min(start + length)));
        }
        start += length;
    }
    result.dedup();
    result
}

fn continue_from(before: &[Candidate], level: &[Candidate], reachable: f64) -> Vec<Candidate> {
    let continued = |candidate: &Candidate| {
        let cost = |previous: &Candidate| {
            let is_too_far = candidate.along - previous.along > reachable;
            previous.cost + if is_too_far { TOO_FAST_COST } else { 0.0 }
        };
        let (previous, best) = before
            .iter()
            .enumerate()
            .take_while(|(_, previous)| previous.along <= candidate.along)
            .min_by(|left, right| cost(left.1).total_cmp(&cost(right.1)))?;
        Some(Candidate {
            along: candidate.along,
            cost: candidate.cost + cost(best),
            previous,
        })
    };
    level.iter().filter_map(continued).collect()
}

pub fn length(path: &[Coordinate]) -> f64 {
    straight_distances(path).last().copied().unwrap_or_default()
}

/// Stops with a wrong position in the source: far from the path and from their neighbors.
pub fn misplaced(path: &[Coordinate], stops: &[Coordinate]) -> Vec<bool> {
    let mut misplaced = vec![false; stops.len()];
    let Some(first) = path.first() else {
        return misplaced;
    };
    let plane = Plane::around(*first);
    let path: Vec<Flat> = path.iter().map(|point| plane.flat(*point)).collect();
    let stops: Vec<Flat> = stops.iter().map(|stop| plane.flat(*stop)).collect();
    let far = |stop: &Flat| {
        path.windows(2)
            .all(|pair| nearest(*stop, pair[0], pair[1]).1 > FARTHEST_STOP_METERS)
    };
    let mut start = 0;
    while start < stops.len() {
        let count = stops[start..].iter().take_while(|stop| far(stop)).count();
        if count == 0 {
            start += 1;
            continue;
        }
        let end = start + count;
        let before = start.checked_sub(1).map(|index| stops[index]);
        let after = stops.get(end).copied();
        let arriving = before.map(|before| distance(before, stops[start]));
        let leaving = after.map(|after| distance(stops[end - 1], after));
        let direct = before
            .zip(after)
            .map(|(before, after)| distance(before, after));
        let detour =
            arriving.unwrap_or_default() + leaving.unwrap_or_default() - direct.unwrap_or_default();
        if detour > IMPOSSIBLE_DETOUR_METERS {
            misplaced[start..end].fill(true);
        }
        start = end;
    }
    misplaced
}

/// Removes the points that change the drawing by less than a few meters.
pub fn simplify(path: &[Coordinate]) -> Vec<Coordinate> {
    if path.len() < 3 {
        return path.to_vec();
    }
    let plane = Plane::around(path[0]);
    let flat: Vec<Flat> = path.iter().map(|point| plane.flat(*point)).collect();
    let mut keep = vec![false; path.len()];
    (keep[0], keep[path.len() - 1]) = (true, true);
    let mut pending = vec![(0, path.len() - 1)];
    while let Some((start, end)) = pending.pop() {
        let farthest = (start + 1..end)
            .map(|middle| (middle, nearest(flat[middle], flat[start], flat[end]).1))
            .max_by(|left, right| left.1.total_cmp(&right.1));
        if let Some((middle, away)) = farthest
            && away > SIMPLIFY_METERS
        {
            keep[middle] = true;
            pending.push((start, middle));
            pending.push((middle, end));
        }
    }
    path.iter()
        .zip(keep)
        .filter_map(|(point, keep)| keep.then_some(*point))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(north: i32, east: i32) -> Coordinate {
        Coordinate {
            lat_e6: north * 1_000,
            lon_e6: east * 1_000,
        }
    }

    fn rounded(distances: Option<Vec<f64>>) -> Vec<i64> {
        distances
            .unwrap()
            .into_iter()
            .map(|meters| (meters / 111.195).round() as i64)
            .collect()
    }

    #[test]
    fn follows_a_line_that_returns_by_the_same_street() {
        let path = [at(0, 0), at(0, 10), at(0, 0)];
        let stops = [at(0, 0), at(0, 4), at(0, 9), at(0, 4), at(0, 0)];
        assert_eq!(
            rounded(distances_along(&path, &stops, &[])),
            [0, 4, 9, 16, 20]
        );
    }

    #[test]
    fn the_time_chooses_between_two_passages() {
        let path = [at(0, 0), at(0, 30), at(0, 0), at(20, 0)];
        let stops = [at(0, 0), at(0, 10), at(0, 30), at(20, 0)];
        let first = [0, 10, 30, 80];
        assert_eq!(rounded(distances_along(&path, &stops, &[])), first);
        let stops = [at(0, 0), at(0, 10), at(20, 0)];
        let along = |seconds: &[i64]| rounded(distances_along(&path, &stops, seconds));
        assert_eq!(along(&[0, 60, 900]), [0, 10, 80]);
        assert_eq!(along(&[0, 500, 700]), [0, 50, 80]);
        assert_eq!(along(&[0, 150, 160]), [0, 10, 80]);
        assert_eq!(along(&[0, 0, 0]), [0, 10, 80]);
    }

    #[test]
    fn follows_a_circular_line() {
        let path = [at(0, 0), at(0, 5), at(5, 5), at(5, 0), at(0, 0)];
        let stops = [at(0, 0), at(5, 5), at(0, 0)];
        assert_eq!(rounded(distances_along(&path, &stops, &[])), [0, 10, 20]);
    }

    #[test]
    fn cuts_the_piece_between_two_stops() {
        let path = [at(0, 0), at(0, 10), at(6, 10)];
        let meters = |thousandths: f64| thousandths * 111.195;
        let cut = |from: f64, to: f64| piece(&path, meters(from), meters(to));
        assert_eq!(cut(4.0, 12.0), [at(0, 4), at(0, 10), at(2, 10)]);
        assert_eq!(cut(0.0, 16.0), path);
        assert_eq!(cut(3.0, 3.0), [at(0, 3)]);
        assert!(piece(&[], 0.0, 1.0).is_empty());
    }

    #[test]
    fn refuses_a_path_of_another_place_or_direction() {
        let path = [at(0, 0), at(0, 10)];
        assert!(distances_along(&path, &[at(0, 1), at(6, 5)], &[]).is_none());
        assert!(distances_along(&path, &[at(0, 9), at(0, 1)], &[]).is_none());
        assert!(distances_along(&[], &[at(0, 1)], &[]).is_none());
        assert!(distances_along(&[at(0, 0)], &[at(0, 0)], &[]).is_none());
    }

    #[test]
    fn finds_only_the_stops_that_would_need_an_impossible_detour() {
        let path = [at(0, 0), at(0, 40)];
        let wrong_middle = [at(0, 0), at(30, 9), at(30, 9), at(0, 20), at(0, 40)];
        assert_eq!(
            misplaced(&path, &wrong_middle),
            [false, true, true, false, false]
        );
        let wrong_ends = [at(40, 0), at(0, 20), at(0, 80)];
        assert_eq!(misplaced(&path, &wrong_ends), [true, false, true]);
        let real_detour = [at(0, 0), at(6, 10), at(8, 12), at(0, 20)];
        assert_eq!(misplaced(&path, &real_detour), [false; 4]);
        assert_eq!(misplaced(&[], &real_detour), [false; 4]);
    }

    #[test]
    fn keeps_corners_and_removes_points_of_a_straight_line() {
        let path = [at(0, 0), at(0, 3), at(0, 10), at(6, 10)];
        assert_eq!(simplify(&path), [at(0, 0), at(0, 10), at(6, 10)]);
        let circle = [at(0, 0), at(3, 3), at(0, 0)];
        assert_eq!(simplify(&circle), circle);
    }
}
