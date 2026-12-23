use crate::day::{Day, national_holidays};
use crate::timetable::Timetable;

const SUNDAY: u8 = 6;
const MOST_WEEKS: i32 = 60;

/// Which timetable a person expects on a holiday that the city did not describe.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum HolidayTimetable {
    #[default]
    Sunday,
    Weekday,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DayKind {
    Regular,
    HolidayAsSunday,
    HolidayAsWeekday,
    OutsideTimetable,
}

/// The date whose services answer for a day, and why it may be another date.
pub fn service_day(timetable: &Timetable, day: Day, choice: HolidayTimetable) -> (Day, DayKind) {
    let info = &timetable.info;
    if timetable.describes(day) {
        return (day, DayKind::Regular);
    }
    let is_holiday = is_national_holiday(day);
    let is_valid = info.first_day <= day && day <= info.last_day;
    let weekday = if is_holiday && choice == HolidayTimetable::Sunday {
        SUNDAY
    } else {
        day.weekday()
    };
    let kind = match (is_valid, is_holiday, choice) {
        (false, _, _) => DayKind::OutsideTimetable,
        (true, false, _) => return (day, DayKind::Regular),
        (true, true, HolidayTimetable::Sunday) => DayKind::HolidayAsSunday,
        (true, true, HolidayTimetable::Weekday) => return (day, DayKind::HolidayAsWeekday),
    };
    (common_day(timetable, day, weekday).unwrap_or(day), kind)
}

fn is_national_holiday(day: Day) -> bool {
    national_holidays(day.ymd().0).contains(&day)
}

/// Nearest valid date with the weekday and nothing special about it.
fn common_day(timetable: &Timetable, day: Day, weekday: u8) -> Option<Day> {
    let info = &timetable.info;
    let near = day.max(info.first_day).min(info.last_day);
    let back = i32::from((near.weekday() + 7 - weekday) % 7);
    let before = near.plus(-back);
    (0..MOST_WEEKS)
        .flat_map(|week| [before.plus(-7 * week), before.plus(7 * (week + 1))])
        .find(|date| {
            info.first_day <= *date
                && *date <= info.last_day
                && !timetable.describes(*date)
                && !is_national_holiday(*date)
        })
}
