use transit_core::timetable::{Profile, StopTime};

use crate::gtfs::{Call, Problem};

/// Departure of the trip and its times from there. Missing times follow the distance.
pub fn profile(calls: &[Call], distances: &[f64]) -> Result<(u32, Profile), Problem> {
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
