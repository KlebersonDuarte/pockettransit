use std::fmt;

/// Days since 1970-01-01.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Day(pub i32);

impl Day {
    pub fn from_ymd(year: i32, month: u32, day: u32) -> Option<Self> {
        if !(1900..=2200).contains(&year) || !(1..=12).contains(&month) || day == 0 {
            return None;
        }
        let shifted_year = if month <= 2 { year - 1 } else { year };
        let era = shifted_year / 400;
        let year_of_era = shifted_year - era * 400;
        let shifted_month = (month as i32 + 9) % 12;
        let day_of_year = (153 * shifted_month + 2) / 5 + day as i32 - 1;
        let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
        let result = Self(era * 146_097 + day_of_era - 719_468);
        (result.ymd() == (year, month, day)).then_some(result)
    }

    pub fn ymd(self) -> (i32, u32, u32) {
        let days = i64::from(self.0) + 719_468;
        let era = days.div_euclid(146_097);
        let day_of_era = days.rem_euclid(146_097);
        let year_of_era =
            (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
        let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
        let shifted_month = (5 * day_of_year + 2) / 153;
        let day = day_of_year - (153 * shifted_month + 2) / 5 + 1;
        let month = if shifted_month < 10 {
            shifted_month + 3
        } else {
            shifted_month - 9
        };
        let year = year_of_era + era * 400 + i64::from(month <= 2);
        (year as i32, month as u32, day as u32)
    }

    pub const SUNDAY: u8 = 6;

    /// Monday is 0 and Sunday is 6.
    pub fn weekday(self) -> u8 {
        (i64::from(self.0) + 3).rem_euclid(7) as u8
    }

    pub fn plus(self, days: i32) -> Self {
        Self(self.0.saturating_add(days))
    }
}

impl fmt::Display for Day {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let (year, month, day) = self.ymd();
        write!(formatter, "{year:04}-{month:02}-{day:02}")
    }
}

pub fn is_national_holiday(day: Day) -> bool {
    national_holidays(day.ymd().0).contains(&day)
}

/// National holidays of Brazil in date order.
pub fn national_holidays(year: i32) -> Vec<Day> {
    let mut fixed = vec![
        (1, 1),
        (4, 21),
        (5, 1),
        (9, 7),
        (10, 12),
        (11, 2),
        (11, 15),
        (12, 25),
    ];
    if year >= 2024 {
        fixed.push((11, 20));
    }
    let mut days: Vec<Day> = fixed
        .into_iter()
        .filter_map(|(month, day)| Day::from_ymd(year, month, day))
        .chain(easter(year).map(|day| day.plus(-2)))
        .collect();
    days.sort_unstable();
    days
}

fn easter(year: i32) -> Option<Day> {
    let golden = year % 19;
    let century = year / 100;
    let leap_century = century / 4;
    let moon = (19 * golden + century - leap_century - (century - (century + 8) / 25 + 1) / 3 + 15)
        .rem_euclid(30);
    let week =
        (32 + 2 * (century % 4) + 2 * (year % 100 / 4) - moon - year % 100 % 4).rem_euclid(7);
    let correction = (golden + 11 * moon + 22 * week) / 451;
    let position = moon + week - 7 * correction + 114;
    Day::from_ymd(year, (position / 31) as u32, (position % 31 + 1) as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_dates_in_both_directions() {
        for (text, number, weekday) in [
            ((1970, 1, 1), 0, 3),
            ((2000, 2, 29), 11_016, 1),
            ((2026, 12, 23), 20_810, 2),
        ] {
            let day = Day::from_ymd(text.0, text.1, text.2).unwrap();
            assert_eq!((day.0, day.weekday(), day.ymd()), (number, weekday, text));
        }
        for number in -20_000..60_000 {
            let (year, month, day) = Day(number).ymd();
            assert_eq!(Day::from_ymd(year, month, day), Some(Day(number)));
        }
    }

    #[test]
    fn refuses_dates_that_do_not_exist() {
        for (year, month, day) in [
            (2025, 2, 29),
            (2025, 4, 31),
            (2025, 13, 1),
            (2025, 0, 1),
            (2025, 1, 0),
            (0, 1, 1),
        ] {
            assert_eq!(Day::from_ymd(year, month, day), None);
        }
    }

    #[test]
    fn knows_the_movable_holiday() {
        for (year, month, day) in [(2024, 3, 29), (2025, 4, 18), (2026, 4, 3), (2027, 3, 26)] {
            let good_friday = Day::from_ymd(year, month, day).unwrap();
            assert!(national_holidays(year).contains(&good_friday), "{year}");
        }
    }

    #[test]
    fn includes_20_november_since_2024() {
        assert_eq!(national_holidays(2023).len(), 9);
        assert_eq!(national_holidays(2024).len(), 10);
    }
}
