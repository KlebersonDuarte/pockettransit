use transit_core::timetable::{Profile, StopTime};

use crate::gtfs::{Call, Problem};

const TOP_SPEED: f64 = 80.0 / 3.6;
const COMMON_SPEED: f64 = 18.0 / 3.6;
/// Many sources write only whole minutes.
const ROUNDING_SECONDS: u32 = 60;

pub struct Times {
    pub departure: u32,
    pub profile: Profile,
    /// The source says that the bus arrives in no time.
    pub is_impossible: bool,
    /// Stops whose time would need an impossible speed, and now follow the distance.
    pub replaced: Vec<usize>,
}

fn is_possible(meters: f64, seconds: u32) -> bool {
    meters <= TOP_SPEED * f64::from(seconds)
}

fn total(distances: &[f64]) -> f64 {
    distances.last().unwrap_or(&0.0) - distances.first().unwrap_or(&0.0)
}

/// Meters per second of the whole trip, when the times of the source make sense.
pub fn speed(calls: &[Call], distances: &[f64]) -> Option<f64> {
    let seconds = calls
        .last()?
        .arrival?
        .checked_sub(calls.first()?.departure?)?;
    let meters = total(distances);
    (seconds > 0 && meters > 0.0 && is_possible(meters, seconds))
        .then(|| meters / f64::from(seconds))
}

pub fn usual_speed(mut speeds: Vec<f64>) -> f64 {
    speeds.sort_unstable_by(f64::total_cmp);
    speeds
        .get(speeds.len() / 2)
        .copied()
        .unwrap_or(COMMON_SPEED)
}

/// Times of the source, or estimated from the first departure when they are impossible.
pub fn times(
    calls: &[Call],
    distances: &[f64],
    straight: &[f64],
    misplaced: &[bool],
    usual_speed: f64,
) -> Result<Times, Problem> {
    let (departure, profile) = profile(calls, distances)?;
    let seconds = profile.last().map_or(0, |last| last.arrival);
    if is_possible(total(distances), seconds) {
        let replaced = impossible_middle(calls, straight, misplaced);
        return Ok(Times {
            departure,
            profile: if replaced.is_empty() {
                profile
            } else {
                without_times(calls, distances, &replaced)?
            },
            is_impossible: false,
            replaced,
        });
    }
    let profile = distances
        .iter()
        .enumerate()
        .map(|(position, distance)| {
            let time = ((distance - distances[0]) / usual_speed).round() as u32;
            StopTime {
                arrival: time,
                departure: time,
                estimated: position > 0 || calls[0].approximate,
            }
        })
        .collect();
    Ok(Times {
        departure,
        profile,
        is_impossible: true,
        replaced: Vec::new(),
    })
}

/// Stops between the first and the last that no bus reaches at the time of the source.
fn impossible_middle(calls: &[Call], straight: &[f64], misplaced: &[bool]) -> Vec<usize> {
    let reaches = |from: usize, to: usize| match (calls[from].departure, calls[to].arrival) {
        (Some(start), Some(end)) => is_possible(
            straight[to] - straight[from],
            end.saturating_sub(start) + ROUNDING_SECONDS,
        ),
        _ => true,
    };
    let placed: Vec<usize> = (0..calls.len())
        .filter(|&position| !misplaced[position] && calls[position].arrival.is_some())
        .collect();
    let [first, middle @ .., last] = placed.as_slice() else {
        return Vec::new();
    };
    let mut kept = vec![*first];
    let mut replaced = Vec::new();
    for &position in middle {
        if reaches(kept[kept.len() - 1], position) {
            kept.push(position);
        } else {
            replaced.push(position);
        }
    }
    while kept.len() > 1 && !reaches(kept[kept.len() - 1], *last) {
        replaced.extend(kept.pop());
    }
    replaced
}

fn without_times(
    calls: &[Call],
    distances: &[f64],
    replaced: &[usize],
) -> Result<Profile, Problem> {
    let mut calls = calls.to_vec();
    for position in replaced {
        calls[*position].arrival = None;
        calls[*position].departure = None;
    }
    Ok(profile(&calls, distances)?.1)
}

/// Departure of the trip and its times from there. Missing times follow the distance.
fn profile(calls: &[Call], distances: &[f64]) -> Result<(u32, Profile), Problem> {
    let (Some(first), Some(last)) = (calls.first(), calls.last()) else {
        return Err(Problem::WithoutStopTimes);
    };
    let (Some(start), Some(_)) = (first.departure, last.arrival) else {
        return Err(if calls.iter().all(|call| call.arrival.is_none()) {
            Problem::WithoutStopTimes
        } else {
            Problem::WithoutFirstOrLastTime
        });
    };

    let mut profile: Profile = Vec::with_capacity(calls.len());
    let mut known = 0;
    let mut now = start;
    for (position, call) in calls.iter().enumerate() {
        let (Some(arrival), Some(departure)) = (call.arrival, call.departure) else {
            continue;
        };
        let (arrival, departure) = if position == 0 {
            (start, start)
        } else if position == calls.len() - 1 {
            (arrival, arrival)
        } else {
            (arrival, departure)
        };
        if arrival < now || departure < arrival {
            return Err(Problem::TimesGoBack);
        }
        for missing in known + 1..position {
            let part = share(distances, known, missing, position);
            let time = now - start + (f64::from(arrival - now) * part).round() as u32;
            profile.push(StopTime {
                arrival: time,
                departure: time,
                estimated: true,
            });
        }
        profile.push(StopTime {
            arrival: arrival - start,
            departure: departure - start,
            estimated: call.approximate,
        });
        known = position;
        now = departure;
    }
    Ok((start, profile))
}

/// Removes the marked stops. The trip then starts and ends at the stops that stay.
pub fn without(departure: u32, profile: Profile, removed: &[bool]) -> (u32, Profile) {
    if !removed.contains(&true) {
        return (departure, profile);
    }
    let mut kept: Profile = profile
        .into_iter()
        .zip(removed)
        .filter_map(|(time, removed)| (!removed).then_some(time))
        .collect();
    let start = kept.first().map_or(0, |first| first.departure);
    for time in &mut kept {
        time.arrival = time.arrival.saturating_sub(start);
        time.departure -= start;
    }
    if let Some(last) = kept.last_mut() {
        last.departure = last.arrival;
    }
    (departure + start, kept)
}

fn share(distances: &[f64], from: usize, middle: usize, to: usize) -> f64 {
    let total = distances[to] - distances[from];
    if total > 0.0 {
        (distances[middle] - distances[from]) / total
    } else {
        (middle - from) as f64 / (to - from) as f64
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn call(arrival: Option<u32>, departure: Option<u32>) -> Call {
        Call {
            trip: 0,
            sequence: 0,
            stop: 0,
            arrival,
            departure,
            approximate: false,
            can_board: true,
            can_leave: true,
        }
    }

    fn at(time: u32) -> Call {
        call(Some(time), Some(time))
    }

    const NONE: Call = Call {
        trip: 0,
        sequence: 0,
        stop: 0,
        arrival: None,
        departure: None,
        approximate: false,
        can_board: true,
        can_leave: true,
    };

    fn arrivals(profile: &Profile) -> Vec<(u32, bool)> {
        profile
            .iter()
            .map(|time| (time.arrival, time.estimated))
            .collect()
    }

    #[test]
    fn estimates_missing_times_by_distance() {
        let calls = [at(1_000), NONE, NONE, at(1_100)];
        let (start, profile) = profile(&calls, &[0.0, 10.0, 90.0, 100.0]).unwrap();
        assert_eq!(start, 1_000);
        assert_eq!(
            arrivals(&profile),
            [(0, false), (10, true), (90, true), (100, false)]
        );
    }

    #[test]
    fn does_not_judge_a_time_by_the_place_of_a_misplaced_stop() {
        let calls = [at(0), at(600), at(660), at(900)];
        let straight = [0.0, 0.0, 4_000.0, 5_000.0];
        let misplaced = [false, true, false, false];
        assert_eq!(
            impossible_middle(&calls, &straight, &misplaced),
            Vec::<usize>::new()
        );
        assert_eq!(impossible_middle(&calls, &straight, &[false; 4]), [2]);
    }

    #[test]
    fn estimates_a_trip_that_arrives_in_no_time() {
        let distances = [100.0, 1_100.0, 1_100.0, 10_100.0];
        for arrival in [1_000, 1_120] {
            let calls = [at(1_000), at(1_000), NONE, at(arrival)];
            assert_eq!(speed(&calls, &distances), None);
            let times = times(
                &calls,
                &distances,
                &distances,
                &[false; 8][..calls.len()],
                5.0,
            )
            .unwrap();
            assert!(times.is_impossible);
            assert_eq!(times.departure, 1_000);
            assert_eq!(
                arrivals(&times.profile),
                [(0, false), (200, true), (200, true), (2_000, true)]
            );
        }
    }

    #[test]
    fn estimates_only_the_times_in_the_middle_that_are_impossible() {
        let distances = [0.0, 960.0, 7_700.0, 9_600.0];
        let frozen = [at(36_000), at(36_000), at(36_000), at(39_600)];
        let found = times(
            &frozen,
            &distances,
            &distances,
            &[false; 8][..frozen.len()],
            5.0,
        )
        .unwrap();
        assert!(!found.is_impossible);
        assert_eq!(found.replaced, [2]);
        assert_eq!(
            arrivals(&found.profile),
            [(0, false), (0, false), (2_808, true), (3_600, false)]
        );

        let straight = [0.0, 960.0, 1_100.0, 2_900.0];
        let found = times(
            &frozen,
            &distances,
            &straight,
            &[false; 8][..frozen.len()],
            5.0,
        )
        .unwrap();
        assert!(found.replaced.is_empty());

        let late = [at(0), at(400), at(3_500), at(3_510)];
        let distances = [0.0, 2_000.0, 4_000.0, 9_600.0];
        let found = times(
            &late,
            &distances,
            &distances,
            &[false; 8][..late.len()],
            5.0,
        )
        .unwrap();
        assert_eq!(found.replaced, [2]);
        assert!(found.profile[2].estimated && !found.profile[1].estimated);
    }

    #[test]
    fn keeps_times_rounded_to_the_minute() {
        let calls = [at(0), at(0), at(60), at(60), at(120)];
        let distances = [0.0, 400.0, 800.0, 1_200.0, 1_600.0];
        let found = times(
            &calls,
            &distances,
            &distances,
            &[false; 8][..calls.len()],
            5.0,
        )
        .unwrap();
        assert!(found.replaced.is_empty());
    }

    #[test]
    fn an_impossible_trip_can_also_have_an_approximate_departure() {
        let mut calls = [at(0), at(0)];
        calls[0].approximate = true;
        let found = times(
            &calls,
            &[0.0, 10_000.0],
            &[0.0, 10_000.0],
            &[false; 8][..calls.len()],
            5.0,
        )
        .unwrap();
        assert!(found.profile[0].estimated);
    }

    #[test]
    fn keeps_a_fast_trip_that_is_possible() {
        let calls = [at(0), NONE, at(450)];
        let distances = [0.0, 5_000.0, 10_000.0];
        assert!(speed(&calls, &distances).is_some());
        let times = times(
            &calls,
            &distances,
            &distances,
            &[false; 8][..calls.len()],
            5.0,
        )
        .unwrap();
        assert!(!times.is_impossible);
        assert_eq!(
            arrivals(&times.profile),
            [(0, false), (225, true), (450, false)]
        );
    }

    #[test]
    fn keeps_a_trip_between_stops_in_the_same_place() {
        let times = times(&[at(5), at(5)], &[7.0; 2], &[7.0; 2], &[false; 2], 5.0).unwrap();
        assert!(!times.is_impossible);
        assert_eq!(arrivals(&times.profile), [(0, false), (0, false)]);
    }

    #[test]
    fn uses_the_speed_in_the_middle() {
        assert_eq!(usual_speed(vec![9.0, 1.0, 5.0]), 5.0);
        assert_eq!(usual_speed(Vec::new()), COMMON_SPEED);
    }

    #[test]
    fn divides_equally_when_every_stop_is_in_the_same_place() {
        let calls = [at(0), NONE, NONE, at(90)];
        let (_, profile) = profile(&calls, &[5.0; 4]).unwrap();
        assert_eq!(
            arrivals(&profile),
            [(0, false), (30, true), (60, true), (90, false)]
        );
    }

    #[test]
    fn starts_at_the_departure_and_ends_at_the_arrival() {
        let calls = [
            call(Some(50), Some(60)),
            call(Some(70), Some(80)),
            call(Some(90), Some(500)),
        ];
        let (start, profile) = profile(&calls, &[0.0, 1.0, 2.0]).unwrap();
        assert_eq!(start, 60);
        let times: Vec<_> = profile
            .iter()
            .map(|time| (time.arrival, time.departure))
            .collect();
        assert_eq!(times, [(0, 0), (10, 20), (30, 30)]);
    }

    #[test]
    fn keeps_the_other_times_when_a_stop_is_removed() {
        let calls = [at(100), NONE, NONE, at(200)];
        let (start, all) = profile(&calls, &[0.0, 20.0, 60.0, 100.0]).unwrap();

        let (departure, kept) = without(start, all.clone(), &[true, false, false, false]);
        assert_eq!(departure, 120);
        assert_eq!(arrivals(&kept), [(0, true), (40, true), (80, false)]);

        let (departure, kept) = without(start, all.clone(), &[false, true, false, true]);
        assert_eq!(departure, 100);
        assert_eq!(arrivals(&kept), [(0, false), (60, true)]);

        assert_eq!(without(start, all.clone(), &[false; 4]), (start, all));
    }

    #[test]
    fn refuses_impossible_times() {
        let distances = [0.0, 1.0, 2.0];
        for (calls, problem) in [
            ([at(10), at(5), at(20)], Problem::TimesGoBack),
            (
                [at(10), call(Some(15), Some(12)), at(20)],
                Problem::TimesGoBack,
            ),
            ([NONE, at(5), at(20)], Problem::WithoutFirstOrLastTime),
            ([at(1), at(5), NONE], Problem::WithoutFirstOrLastTime),
            ([NONE, NONE, NONE], Problem::WithoutStopTimes),
        ] {
            assert_eq!(profile(&calls, &distances).unwrap_err(), problem);
        }
    }
}
