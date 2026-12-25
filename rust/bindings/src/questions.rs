use serde::{Deserialize, Deserializer, de::Error};
use transit_core::Point;
use transit_core::day::Day;
use transit_core::plan::{HolidayTimetable, Search, When};

/// Everything that a screen can ask about an open city.
#[derive(Deserialize)]
#[serde(tag = "ask", rename_all = "camelCase", deny_unknown_fields)]
pub enum Question {
    Info,
    Find {
        text: String,
        near: Option<Spot>,
        limit: usize,
    },
    NearestStop {
        point: Spot,
    },
    Plan {
        from: Spot,
        to: Spot,
        moment: Moment,
        when: Direction,
        holiday: Holiday,
    },
    Departures {
        stop: u16,
        moment: Moment,
        holiday: Holiday,
    },
    Coming {
        pattern: u16,
        board: u16,
        leave: u16,
        buses: Vec<Bus>,
    },
    Ride {
        pattern: u16,
        trip: u32,
        board: u16,
        leave: u16,
    },
}

/// Where the city saw a bus, and at what second of the day.
#[derive(Deserialize)]
pub struct Bus {
    pub vehicle: String,
    pub trip: String,
    #[serde(flatten)]
    pub at: Spot,
    pub second: u32,
}

#[derive(Clone, Copy)]
pub struct Spot(pub Point);

#[derive(Deserialize)]
struct Coordinates {
    lat: f64,
    lon: f64,
}

impl<'de> Deserialize<'de> for Spot {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let Coordinates { lat, lon } = Coordinates::deserialize(deserializer)?;
        Point::new(lat, lon).map(Self).map_err(D::Error::custom)
    }
}

/// Date and time in the time zone of the city.
#[derive(Clone, Copy, Deserialize)]
pub struct Moment {
    #[serde(deserialize_with = "date")]
    pub day: Day,
    pub second: u32,
}

fn date<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Day, D::Error> {
    let text = String::deserialize(deserializer)?;
    let mut parts = text.splitn(3, '-');
    let mut next = || parts.next().and_then(|part| part.parse::<u32>().ok());
    next()
        .zip(next())
        .zip(next())
        .and_then(|((year, month), day)| Day::from_ymd(year as i32, month, day))
        .ok_or_else(|| D::Error::custom("wrong date"))
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Direction {
    LeaveAfter,
    ArriveBy,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Holiday {
    Sunday,
    Weekday,
}

impl From<Direction> for When {
    fn from(direction: Direction) -> Self {
        match direction {
            Direction::LeaveAfter => Self::LeaveAfter,
            Direction::ArriveBy => Self::ArriveBy,
        }
    }
}

impl From<Holiday> for HolidayTimetable {
    fn from(holiday: Holiday) -> Self {
        match holiday {
            Holiday::Sunday => Self::Sunday,
            Holiday::Weekday => Self::Weekday,
        }
    }
}

impl Moment {
    pub fn search(self, from: Spot, to: Spot, when: Direction, holiday: Holiday) -> Search {
        Search {
            from: from.0,
            to: to.0,
            day: self.day,
            second_of_day: self.second,
            when: when.into(),
            holiday: holiday.into(),
        }
    }
}
