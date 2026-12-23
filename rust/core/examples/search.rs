//! Answers the searches of a file and measures each one.
//!
//! Each line has: from latitude and longitude, to latitude and longitude, date as YYYY-MM-DD,
//! seconds of the day, `leave` or `arrive`, and `sunday` or `weekday` for holidays.

use std::error::Error;
use std::fmt::Write as _;
use std::sync::atomic::AtomicBool;
use std::time::Instant;
use std::{env, fs};

use transit_core::Point;
use transit_core::day::Day;
use transit_core::plan::{HolidayTimetable, NoPlan, Plan, Planner, Search, Step, When};
use transit_core::timetable::Timetable;

fn main() -> Result<(), Box<dyn Error>> {
    let arguments: Vec<String> = env::args().skip(1).collect();
    let [package, searches, answers] = arguments.as_slice() else {
        return Err("use: search <timetable.ptk> <searches.tsv> <answers.tsv>".into());
    };
    let start = Instant::now();
    let planner = Planner::new(Timetable::decode(&fs::read(package)?)?)?;
    let opening = start.elapsed();

    let mut output = String::new();
    let mut times = Vec::new();
    for line in fs::read_to_string(searches)?.lines() {
        let search = parse(line).ok_or_else(|| format!("wrong search: {line}"))?;
        let start = Instant::now();
        let answer = planner.plan(&search, &AtomicBool::new(false));
        let micros = start.elapsed().as_micros();
        times.push(micros);
        writeln!(output, "{micros}\t{}", describe(&planner, answer))?;
    }
    fs::write(answers, output)?;

    times.sort_unstable();
    let at = |percent: usize| {
        let index = (times.len() * percent / 100).min(times.len().saturating_sub(1));
        times.get(index).map_or(0.0, |micros| *micros as f64 / 1e3)
    };
    println!(
        "opened in {} ms, {} searches: half within {:.0} ms, 95% within {:.0} ms, all within {:.0} ms",
        opening.as_millis(),
        times.len(),
        at(50),
        at(95),
        at(100)
    );
    Ok(())
}

fn parse(line: &str) -> Option<Search> {
    let fields: Vec<&str> = line.split('\t').collect();
    let [
        from_lat,
        from_lon,
        to_lat,
        to_lon,
        date,
        second,
        when,
        holiday,
    ] = fields[..]
    else {
        return None;
    };
    let point = |lat: &str, lon: &str| Point::new(lat.parse().ok()?, lon.parse().ok()?).ok();
    let mut date = date.split('-');
    Some(Search {
        from: point(from_lat, from_lon)?,
        to: point(to_lat, to_lon)?,
        day: Day::from_ymd(
            date.next()?.parse().ok()?,
            date.next()?.parse().ok()?,
            date.next()?.parse().ok()?,
        )?,
        second_of_day: second.parse().ok()?,
        when: match when {
            "leave" => When::LeaveAfter,
            "arrive" => When::ArriveBy,
            _ => return None,
        },
        holiday: match holiday {
            "sunday" => HolidayTimetable::Sunday,
            "weekday" => HolidayTimetable::Weekday,
            _ => return None,
        },
    })
}

/// `reason`, or `options` and one column for each option: departure, arrival and its steps.
fn describe(planner: &Planner, answer: Result<Plan, NoPlan>) -> String {
    let plan = match answer {
        Ok(plan) => plan,
        Err(reason) => return format!("{reason:?}"),
    };
    let mut text = String::from(if plan.is_outside_window {
        "later"
    } else {
        "options"
    });
    for option in &plan.options {
        let _ = write!(text, "\t{} {}", option.departure, option.arrival);
        for step in &option.steps {
            let _ = match step {
                Step::Walk { walk, .. } => write!(text, "|w {}", walk.meters),
                Step::Ride(ride) => {
                    let pattern = &planner.timetable().patterns[usize::from(ride.pattern)];
                    let trip = &pattern.trips[ride.trip as usize];
                    write!(
                        text,
                        "|r {} {} {} {} {} {}",
                        ride.service_day,
                        ride.board,
                        ride.leave,
                        ride.departure,
                        ride.arrival,
                        trip.source_id
                    )
                }
            };
        }
    }
    text
}
