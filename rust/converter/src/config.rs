use std::path::Path;

use jiff::Timestamp;
use serde::{Deserialize, Serialize};
use transit_core::day::Day;
use transit_core::timetable::Coordinate;

use crate::error::{ConvertError, Result};

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct City {
    pub id: String,
    pub name: String,
    pub time_zone: String,
    pub most_ignored_trips_percent: f64,
    pub area: Area,
    pub timetable: Source,
    pub map: Source,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Area {
    pub south: f64,
    pub west: f64,
    pub north: f64,
    pub east: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Source {
    pub url: String,
    pub license: String,
    pub credit: String,
}

impl City {
    pub fn read(path: &Path) -> Result<Self> {
        let text = std::fs::read_to_string(path)
            .map_err(|error| ConvertError::unreadable(path.display(), error))?;
        Self::parse(&text)
    }

    pub fn parse(text: &str) -> Result<Self> {
        let city: Self =
            toml::from_str(text).map_err(|error| ConvertError::Configuration(error.to_string()))?;
        city.check()?;
        Ok(city)
    }

    /// The date in the city, which can be another one in UTC.
    pub fn day(&self, second: i64) -> Result<Day> {
        Timestamp::from_second(second)
            .and_then(|time| time.in_tz(&self.time_zone))
            .ok()
            .and_then(|time| {
                Day::from_ymd(time.year().into(), time.month() as u32, time.day() as u32)
            })
            .ok_or_else(|| ConvertError::Configuration("the time zone does not exist".into()))
    }

    fn check(&self) -> Result<()> {
        self.day(0)?;
        let area = self.area;
        let problem = if self.id.is_empty()
            || !self
                .id
                .bytes()
                .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        {
            "id accepts only small letters, digits and hyphens"
        } else if !(-90.0 <= area.south && area.south < area.north && area.north <= 90.0)
            || !(-180.0 <= area.west && area.west < area.east && area.east <= 180.0)
        {
            "the area is not a valid rectangle"
        } else if !(0.0..=100.0).contains(&self.most_ignored_trips_percent) {
            "most_ignored_trips_percent must be between 0 and 100"
        } else {
            return Ok(());
        };
        Err(ConvertError::Configuration(problem.into()))
    }
}

impl Area {
    pub fn contains(&self, point: Coordinate) -> bool {
        let lat = f64::from(point.lat_e6) / 1e6;
        let lon = f64::from(point.lon_e6) / 1e6;
        (self.south..=self.north).contains(&lat) && (self.west..=self.east).contains(&lon)
    }
}
