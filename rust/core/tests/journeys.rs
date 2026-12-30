#[allow(dead_code)]
mod support;

use support::{City, HOUR, date};
use transit_core::plan::{DayKind, HolidayTimetable, Planner, When};
use transit_core::timetable::{Coordinate, Line, Timetable};

/// Gives a line of its own to each pattern.
fn with_lines(city: City) -> Timetable {
    let mut timetable = city.0;
    timetable.lines = (0..timetable.patterns.len())
        .map(|index| Line {
            short_name: index.to_string(),
            ..timetable.lines[0].clone()
        })
        .collect();
    for (line, pattern) in (0..).zip(&mut timetable.patterns) {
        pattern.line = line;
    }
    timetable
}

fn groups(city: City, from: u16, to: u16, second: u32, when: When) -> Vec<Vec<(i32, i32, usize)>> {
    let mut search = city.search(from, to, second);
    search.when = when;
    let planner = Planner::new(with_lines(city)).unwrap();
    let plan = planner.plan(&search, &Default::default()).unwrap();
    planner
        .journeys(&plan, when)
        .into_iter()
        .map(|journey| {
            let options = journey.options.iter().map(|index| &plan.options[*index]);
            options
                .map(|option| (option.departure, option.arrival, option.transfers()))
                .collect()
        })
        .collect()
}

#[test]
fn joins_the_times_of_the_same_lines() {
    let hour = 8 * HOUR;
    let city = || {
        City::new(3, 2_000.0)
            .line(&[0, 2], 40, &[hour, hour + 1_200])
            .line(&[0, 2], 20, &[hour + 600, hour + 2_400])
    };
    let start = hour as i32;
    let fast = vec![
        (start + 600, start + 1_800, 0),
        (start + 2_400, start + 3_600, 0),
    ];
    let leaving = groups(city(), 0, 2, hour, When::LeaveAfter);
    assert_eq!(leaving.len(), 1);
    assert_eq!(leaving[0], fast);
    let arriving = groups(city(), 0, 2, hour + 3_600, When::ArriveBy);
    assert_eq!(arriving, [fast]);
}

#[test]
fn another_transfer_has_to_save_five_minutes() {
    let hour = 8 * HOUR;
    let start = hour as i32;
    for (minutes_saved, expected) in [(4, 1), (6, 2)] {
        let city = City::new(3, 2_000.0)
            .line(&[0, 2], 40, &[hour])
            .line(&[0, 1], 10, &[hour])
            .line(&[1, 2], 40 - 12 - minutes_saved, &[hour + 720]);
        let groups = groups(city, 0, 2, hour, When::LeaveAfter);
        assert_eq!(groups.len(), expected, "{minutes_saved}");
        assert!(groups.concat().contains(&(start, start + 2_400, 0)));
    }
}

#[test]
fn lists_the_next_departures_of_each_line() {
    let hour = 3_600;
    let mut timetable = with_lines(
        City::new(3, 2_000.0)
            .line(
                &[0, 1, 2],
                10,
                &[8 * HOUR, 9 * HOUR, 10 * HOUR, 11 * HOUR, 12 * HOUR],
            )
            .line(&[2, 1, 0], 10, &[25 * HOUR])
            .line(&[0, 1], 10, &[7 * HOUR]),
    );
    timetable.patterns[0].headsign = "Centro".into();
    let planner = Planner::new(timetable).unwrap();
    let ask = |stop, second| {
        let found = planner.departures(stop, date(2026, 6, 10), second, HolidayTimetable::Sunday);
        assert!(found.special_days.is_empty());
        found.lines
    };

    let found = ask(1, 8 * HOUR + 601);
    let times: Vec<_> = found
        .iter()
        .map(|line| {
            (
                line.line,
                line.times.iter().map(|time| time.second).collect(),
            )
        })
        .collect();
    let expected: [(u16, Vec<i32>); 2] = [
        (
            0,
            vec![
                9 * hour + 600,
                10 * hour + 600,
                11 * hour + 600,
                12 * hour + 600,
            ],
        ),
        (1, vec![25 * hour + 600]),
    ];
    assert_eq!(times, expected);
    assert!(found[0].times[0].is_estimated && found[0].headsign == "Centro");

    assert_eq!(ask(1, 0)[0].times[0].second, hour + 600);
    assert_eq!(ask(2, 90_000).len(), 1, "a last stop only receives people");
    assert!(ask(99, 0).is_empty());
}

#[test]
fn says_when_the_departures_belong_to_another_kind_of_day() {
    let timetable = with_lines(City::new(2, 2_000.0).line(&[0, 1], 10, &[8 * HOUR]));
    let last_day = timetable.info.last_day;
    let planner = Planner::new(timetable).unwrap();
    let kinds = |day, second, holiday| -> Vec<_> {
        let found = planner.departures(0, day, second, holiday);
        let special = found.special_days.into_iter();
        special.map(|special| (special.day, special.kind)).collect()
    };
    let holiday = date(2026, 9, 7);
    let sunday = HolidayTimetable::Sunday;
    assert_eq!(
        kinds(holiday, 7 * HOUR, sunday),
        [(holiday, DayKind::HolidayAsSunday)]
    );
    assert_eq!(
        kinds(holiday, 7 * HOUR, HolidayTimetable::Weekday),
        [(holiday, DayKind::HolidayAsWeekday)]
    );
    assert_eq!(
        kinds(holiday.plus(-1), 9 * HOUR, sunday),
        [(holiday, DayKind::HolidayAsSunday)]
    );
    assert_eq!(kinds(holiday.plus(-1), 7 * HOUR, sunday), []);
    let after = last_day.plus(1);
    assert_eq!(
        kinds(after, 7 * HOUR, sunday)[0],
        (after, DayKind::OutsideTimetable)
    );
}

#[test]
fn cuts_the_path_of_a_ride() {
    let mut city = City::new(4, 1_300.0).line(&[0, 1, 2, 3], 5, &[8 * HOUR]);
    let positions: Vec<Coordinate> = city.0.stops.iter().map(|stop| stop.position).collect();
    let corner = Coordinate {
        lat_e6: 900,
        lon_e6: (positions[1].lon_e6 + positions[2].lon_e6) / 2,
    };
    city.0.paths = vec![vec![
        positions[0],
        positions[1],
        corner,
        positions[2],
        positions[3],
    ]];
    let straight = Planner::new(city.0.clone()).unwrap();
    city.0.patterns[0].path = Some(0);
    let planner = Planner::new(city.0).unwrap();

    let ride = planner.ride_path(0, 0, 1, 2).unwrap();
    let stops: Vec<_> = ride.stops.iter().map(|at| (at.stop, at.seconds)).collect();
    assert_eq!(stops, [(1, 0), (2, 300)]);
    assert_eq!(ride.path, [positions[1], corner, positions[2]]);
    assert_eq!(straight.ride_path(0, 0, 1, 3).unwrap().path, positions[1..]);

    for (pattern, trip, board, leave) in [(1, 0, 0, 1), (0, 1, 0, 1), (0, 0, 1, 1), (0, 0, 0, 4)] {
        assert!(planner.ride_path(pattern, trip, board, leave).is_none());
    }
}
