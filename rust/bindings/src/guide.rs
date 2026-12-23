use std::sync::{Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};
use transit_core::Point;
use transit_core::guide::{
    Event, Guide, GuidedRide, GuidedStop, GuidedTrip, Progress, Reading, Stage,
};
use transit_core::timetable::Coordinate;

use crate::city::{CoreError, text, wrong};
use crate::questions::Spot;

/// Follows one trip. The course has everything, so the city can be closed or updated.
#[derive(uniffi::Object)]
pub struct TripGuide(Mutex<Guide>);

#[derive(Deserialize)]
struct Course {
    rides: Vec<CourseRide>,
    destination: Spot,
    arrival: i64,
}

#[derive(Deserialize)]
struct CourseRide {
    stops: Vec<CourseStop>,
    /// Longitude and latitude, as in the answer of a ride.
    path: Vec<[f64; 2]>,
}

#[derive(Deserialize)]
struct CourseStop {
    #[serde(flatten)]
    position: Spot,
    second: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Update {
    events: Vec<EventAnswer>,
    stage: &'static str,
    ride: usize,
    ridden: f64,
    next_stop: usize,
    stops_left: usize,
    meters_left: Option<u32>,
    arrival: i64,
    is_estimated: bool,
    is_off_path: bool,
    has_passed: bool,
    must_get_off: bool,
    is_over: bool,
}

#[derive(Serialize)]
#[serde(
    tag = "event",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum EventAnswer {
    GetOff { ride: usize, is_estimated: bool },
    Passed { ride: usize },
    OffPath { ride: usize },
    Over { is_arrival: bool },
}

#[uniffi::export]
impl TripGuide {
    /// Starts at a second of the day of the trip, or continues from a saved progress.
    #[uniffi::constructor]
    pub fn new(course: &str, saved: Option<String>, second: i64) -> Result<Self, CoreError> {
        let course: Course = serde_json::from_str(course).map_err(wrong)?;
        let progress = match saved {
            Some(saved) => serde_json::from_str(&saved).map_err(wrong)?,
            None => Progress::start(second),
        };
        Guide::new(course.trip()?, progress)
            .map(|guide| Self(Mutex::new(guide)))
            .map_err(|_| wrong("impossible trip"))
    }

    pub fn read(
        &self,
        second: i64,
        lat: f64,
        lon: f64,
        accuracy: f64,
    ) -> Result<String, CoreError> {
        let position = coordinate(Point::new(lat, lon).map_err(wrong)?);
        let mut guide = self.guide();
        let events = guide.read(Reading {
            second,
            position,
            accuracy,
        });
        update(&guide, second, events)
    }

    pub fn tick(&self, second: i64) -> Result<String, CoreError> {
        let mut guide = self.guide();
        let events = guide.tick(second);
        update(&guide, second, events)
    }

    pub fn save(&self) -> Result<String, CoreError> {
        text(self.guide().progress())
    }
}

impl TripGuide {
    fn guide(&self) -> MutexGuard<'_, Guide> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl Course {
    fn trip(self) -> Result<GuidedTrip, CoreError> {
        let rides = self
            .rides
            .into_iter()
            .map(CourseRide::ride)
            .collect::<Result<_, _>>()?;
        Ok(GuidedTrip {
            rides,
            destination: coordinate(self.destination.0),
            arrival: self.arrival,
        })
    }
}

impl CourseRide {
    fn ride(self) -> Result<GuidedRide, CoreError> {
        let path = self
            .path
            .into_iter()
            .map(|[lon, lat]| Point::new(lat, lon).map(coordinate).map_err(wrong))
            .collect::<Result<_, _>>()?;
        let stops = self
            .stops
            .into_iter()
            .map(|stop| GuidedStop {
                position: coordinate(stop.position.0),
                second: stop.second,
            })
            .collect();
        Ok(GuidedRide { stops, path })
    }
}

fn coordinate(point: Point) -> Coordinate {
    let whole = |degrees: f64| (degrees * 1e6).round() as i32;
    Coordinate {
        lat_e6: whole(point.lat()),
        lon_e6: whole(point.lon()),
    }
}

fn update(guide: &Guide, second: i64, events: Vec<Event>) -> Result<String, CoreError> {
    let view = guide.view(second);
    text(&Update {
        events: events.into_iter().map(EventAnswer::from).collect(),
        stage: match view.stage {
            Stage::ToStop => "toStop",
            Stage::OnBus => "onBus",
            Stage::ToDestination => "toDestination",
        },
        ride: view.ride,
        ridden: (view.ridden * 1_000.0).round() / 1_000.0,
        next_stop: view.next_stop,
        stops_left: view.stops_left,
        meters_left: view.meters_left,
        arrival: view.arrival,
        is_estimated: view.is_estimated,
        is_off_path: view.is_off_path,
        has_passed: view.has_passed,
        must_get_off: view.must_get_off,
        is_over: view.is_over,
    })
}

impl From<Event> for EventAnswer {
    fn from(event: Event) -> Self {
        match event {
            Event::GetOff { ride, is_estimated } => Self::GetOff { ride, is_estimated },
            Event::Passed { ride } => Self::Passed { ride },
            Event::OffPath { ride } => Self::OffPath { ride },
            Event::Over { is_arrival } => Self::Over { is_arrival },
        }
    }
}
