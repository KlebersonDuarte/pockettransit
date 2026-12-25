use std::fmt;

use crate::timetable::Coordinate;

const EARTH_RADIUS_METERS: f64 = 6_371_008.8;
const STREET_FACTOR: f64 = 1.3;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Point {
    lat: f64,
    lon: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct InvalidCoordinate;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WalkingEstimate {
    pub meters: u32,
    pub seconds: u32,
}

impl fmt::Display for InvalidCoordinate {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("coordinate outside the valid range")
    }
}

impl std::error::Error for InvalidCoordinate {}

impl Point {
    pub fn new(lat: f64, lon: f64) -> Result<Self, InvalidCoordinate> {
        if (-90.0..=90.0).contains(&lat) && (-180.0..=180.0).contains(&lon) {
            Ok(Self { lat, lon })
        } else {
            Err(InvalidCoordinate)
        }
    }

    pub fn lat(self) -> f64 {
        self.lat
    }

    pub fn lon(self) -> f64 {
        self.lon
    }

    fn straight_meters_to(self, other: Self) -> f64 {
        let half_lat = (other.lat - self.lat).to_radians() / 2.0;
        let half_lon = (other.lon - self.lon).to_radians() / 2.0;
        let chord = half_lat.sin().powi(2)
            + self.lat.to_radians().cos() * other.lat.to_radians().cos() * half_lon.sin().powi(2);
        2.0 * EARTH_RADIUS_METERS * chord.min(1.0).sqrt().asin()
    }
}

impl From<Coordinate> for Point {
    fn from(position: Coordinate) -> Self {
        Self {
            lat: f64::from(position.lat_e6) / 1e6,
            lon: f64::from(position.lon_e6) / 1e6,
        }
    }
}

impl From<Point> for Coordinate {
    fn from(point: Point) -> Self {
        let whole = |degrees: f64| (degrees * 1e6).round() as i32;
        Self {
            lat_e6: whole(point.lat),
            lon_e6: whole(point.lon),
        }
    }
}

pub fn walking_estimate(from: Point, to: Point) -> WalkingEstimate {
    WalkingEstimate::of_meters((from.straight_meters_to(to) * STREET_FACTOR).round() as u32)
}

impl WalkingEstimate {
    /// Time at 1.2 meters per second.
    pub fn of_meters(meters: u32) -> Self {
        Self {
            meters,
            seconds: (meters * 5).div_ceil(6),
        }
    }
}
