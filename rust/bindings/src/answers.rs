use serde::Serialize;
use transit_core::WalkingEstimate;
use transit_core::find::{Found, FoundKind};
use transit_core::places::PlaceKind;
use transit_core::plan::{
    DayKind, Departures, Journey, NoPlan, Place, Plan, RidePath, RideStep, SpecialDay, Step,
    TripOption,
};
use transit_core::timetable::{Coordinate, Line, Stop, Timetable, Wheelchair};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InfoAnswer<'a> {
    name: &'a str,
    time_zone: &'a str,
    first_day: String,
    last_day: String,
    /// Where the map starts, as longitude and latitude.
    center: Option<[f64; 2]>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoundAnswer {
    name: String,
    kind: &'static str,
    neighbourhood: Option<String>,
    stop: Option<u16>,
    lat: f64,
    lon: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StopAnswer<'a> {
    stop: u16,
    name: &'a str,
    lat: f64,
    lon: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LineAnswer<'a> {
    number: &'a str,
    name: &'a str,
    color: String,
}

#[derive(Serialize)]
#[serde(
    tag = "result",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum PlanAnswer<'a> {
    Options {
        journeys: Vec<Vec<OptionAnswer<'a>>>,
        walk: WalkAnswer,
        is_outside_window: bool,
        special_days: Vec<SpecialDayAnswer>,
    },
    None {
        reason: &'static str,
        walk: Option<WalkAnswer>,
    },
}

#[derive(Serialize)]
pub struct WalkAnswer {
    meters: u32,
    seconds: u32,
}

#[derive(Serialize)]
pub struct SpecialDayAnswer {
    day: String,
    kind: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OptionAnswer<'a> {
    departure: i32,
    arrival: i32,
    transfers: usize,
    walk_meters: u32,
    steps: Vec<StepAnswer<'a>>,
}

#[derive(Serialize)]
#[serde(
    tag = "step",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum StepAnswer<'a> {
    Walk {
        from: Option<StopAnswer<'a>>,
        to: Option<StopAnswer<'a>>,
        meters: u32,
        seconds: u32,
    },
    Ride {
        line: LineAnswer<'a>,
        headsign: &'a str,
        from: StopAnswer<'a>,
        to: StopAnswer<'a>,
        departure: i32,
        arrival: i32,
        is_departure_estimated: bool,
        is_arrival_estimated: bool,
        pattern: u16,
        trip: u32,
        board: u16,
        leave: u16,
    },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeparturesAnswer<'a> {
    stop: StopAnswer<'a>,
    wheelchair: Option<bool>,
    lines: Vec<LineDeparturesAnswer<'a>>,
    special_days: Vec<SpecialDayAnswer>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LineDeparturesAnswer<'a> {
    line: LineAnswer<'a>,
    headsign: String,
    times: Vec<TimeAnswer>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeAnswer {
    second: i32,
    is_estimated: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComingAnswer {
    pub vehicle: String,
    pub stops_away: usize,
    pub meters: u32,
    pub is_waiting: bool,
}

#[derive(Serialize)]
pub struct RideAnswer<'a> {
    stops: Vec<RideStopAnswer<'a>>,
    /// Longitude and latitude, as a map expects.
    path: Vec<[f64; 2]>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RideStopAnswer<'a> {
    #[serde(flatten)]
    stop: StopAnswer<'a>,
    seconds: u32,
    is_estimated: bool,
}

fn degrees(value: i32) -> f64 {
    f64::from(value) / 1e6
}

fn lon_lat(position: Coordinate) -> [f64; 2] {
    [degrees(position.lon_e6), degrees(position.lat_e6)]
}

impl<'a> InfoAnswer<'a> {
    pub fn new(timetable: &'a Timetable) -> Self {
        let info = &timetable.info;
        Self {
            name: &info.city_name,
            time_zone: &info.time_zone,
            first_day: info.first_day.to_string(),
            last_day: info.last_day.to_string(),
            center: timetable.busiest_place().map(lon_lat),
        }
    }
}

impl From<Found> for FoundAnswer {
    fn from(found: Found) -> Self {
        let (kind, stop) = match found.kind {
            FoundKind::Stop(stop) => ("stop", Some(stop)),
            FoundKind::Place(kind) => (place_kind(kind), None),
        };
        Self {
            name: found.name,
            kind,
            neighbourhood: found.neighbourhood,
            stop,
            lat: degrees(found.position.lat_e6),
            lon: degrees(found.position.lon_e6),
        }
    }
}

fn place_kind(kind: PlaceKind) -> &'static str {
    match kind {
        PlaceKind::Street => "street",
        PlaceKind::Neighbourhood => "neighbourhood",
        PlaceKind::Transport => "transport",
        PlaceKind::Health => "health",
        PlaceKind::Education => "education",
        PlaceKind::Culture => "culture",
        PlaceKind::Nature => "nature",
        PlaceKind::Shopping => "shopping",
        PlaceKind::Food => "food",
        PlaceKind::Other => "other",
    }
}

impl<'a> StopAnswer<'a> {
    pub fn new(timetable: &'a Timetable, index: u16) -> Self {
        let Stop { name, position, .. } = &timetable.stops[usize::from(index)];
        Self {
            stop: index,
            name,
            lat: degrees(position.lat_e6),
            lon: degrees(position.lon_e6),
        }
    }
}

impl<'a> LineAnswer<'a> {
    fn new(timetable: &'a Timetable, index: u16) -> Self {
        let Line {
            short_name,
            long_name,
            color,
            ..
        } = &timetable.lines[usize::from(index)];
        Self {
            number: short_name,
            name: long_name,
            color: format!("#{color:06X}"),
        }
    }
}

impl From<WalkingEstimate> for WalkAnswer {
    fn from(walk: WalkingEstimate) -> Self {
        Self {
            meters: walk.meters,
            seconds: walk.seconds,
        }
    }
}

impl<'a> PlanAnswer<'a> {
    pub fn options(timetable: &'a Timetable, plan: &Plan, journeys: Vec<Journey>) -> Self {
        Self::Options {
            journeys: journeys
                .into_iter()
                .map(|journey| {
                    let options = journey.options.into_iter();
                    options
                        .map(|index| OptionAnswer::new(timetable, &plan.options[index]))
                        .collect()
                })
                .collect(),
            walk: plan.walk.into(),
            is_outside_window: plan.is_outside_window,
            special_days: plan
                .special_days
                .iter()
                .map(SpecialDayAnswer::from)
                .collect(),
        }
    }
}

impl From<&SpecialDay> for SpecialDayAnswer {
    fn from(special: &SpecialDay) -> Self {
        Self {
            day: special.day.to_string(),
            kind: match special.kind {
                DayKind::Regular => "regular",
                DayKind::HolidayAsSunday => "holidayAsSunday",
                DayKind::HolidayAsWeekday => "holidayAsWeekday",
                DayKind::OutsideTimetable => "outsideTimetable",
            },
        }
    }
}

impl From<NoPlan> for PlanAnswer<'_> {
    fn from(reason: NoPlan) -> Self {
        let walk = match reason {
            NoPlan::WalkIsBetter(walk) => Some(walk.into()),
            _ => None,
        };
        Self::None {
            reason: match reason {
                NoPlan::OriginOutsideCity => "originOutsideCity",
                NoPlan::DestinationOutsideCity => "destinationOutsideCity",
                NoPlan::NoStopNearOrigin => "noStopNearOrigin",
                NoPlan::NoStopNearDestination => "noStopNearDestination",
                NoPlan::WalkIsBetter(_) => "walkIsBetter",
                NoPlan::NoService => "noService",
                NoPlan::Cancelled => "cancelled",
            },
            walk,
        }
    }
}

impl<'a> OptionAnswer<'a> {
    fn new(timetable: &'a Timetable, option: &TripOption) -> Self {
        let walks = option.steps.iter().filter_map(|step| match step {
            Step::Walk { walk, .. } => Some(walk.meters),
            Step::Ride(_) => None,
        });
        Self {
            departure: option.departure,
            arrival: option.arrival,
            transfers: option.transfers(),
            walk_meters: walks.sum(),
            steps: option
                .steps
                .iter()
                .map(|step| StepAnswer::new(timetable, step))
                .collect(),
        }
    }
}

impl<'a> StepAnswer<'a> {
    fn new(timetable: &'a Timetable, step: &Step) -> Self {
        let end = |place: &Place| match place {
            Place::Origin | Place::Destination => None,
            Place::Stop(stop) => Some(StopAnswer::new(timetable, *stop)),
        };
        match step {
            Step::Walk { from, to, walk } => Self::Walk {
                from: end(from),
                to: end(to),
                meters: walk.meters,
                seconds: walk.seconds,
            },
            Step::Ride(ride) => Self::ride(timetable, ride),
        }
    }

    fn ride(timetable: &'a Timetable, ride: &RideStep) -> Self {
        let pattern = &timetable.patterns[usize::from(ride.pattern)];
        let stop =
            |position: u16| StopAnswer::new(timetable, pattern.stops[usize::from(position)].stop);
        Self::Ride {
            line: LineAnswer::new(timetable, pattern.line),
            headsign: &pattern.headsign,
            from: stop(ride.board),
            to: stop(ride.leave),
            departure: ride.departure,
            arrival: ride.arrival,
            is_departure_estimated: ride.is_departure_estimated,
            is_arrival_estimated: ride.is_arrival_estimated,
            pattern: ride.pattern,
            trip: ride.trip,
            board: ride.board,
            leave: ride.leave,
        }
    }
}

impl<'a> DeparturesAnswer<'a> {
    pub fn new(timetable: &'a Timetable, stop: u16, found: Departures) -> Self {
        Self {
            stop: StopAnswer::new(timetable, stop),
            wheelchair: match timetable.stops[usize::from(stop)].wheelchair {
                Wheelchair::Unknown => None,
                Wheelchair::Yes => Some(true),
                Wheelchair::No => Some(false),
            },
            special_days: found
                .special_days
                .iter()
                .map(SpecialDayAnswer::from)
                .collect(),
            lines: found
                .lines
                .into_iter()
                .map(|departures| LineDeparturesAnswer {
                    line: LineAnswer::new(timetable, departures.line),
                    headsign: departures.headsign,
                    times: departures
                        .times
                        .into_iter()
                        .map(|time| TimeAnswer {
                            second: time.second,
                            is_estimated: time.is_estimated,
                        })
                        .collect(),
                })
                .collect(),
        }
    }
}

impl<'a> RideAnswer<'a> {
    pub fn new(timetable: &'a Timetable, ride: RidePath) -> Self {
        Self {
            stops: ride
                .stops
                .into_iter()
                .map(|at| RideStopAnswer {
                    stop: StopAnswer::new(timetable, at.stop),
                    seconds: at.seconds,
                    is_estimated: at.is_estimated,
                })
                .collect(),
            path: ride.path.into_iter().map(lon_lat).collect(),
        }
    }
}

/// Stops as a layer of the map.
pub fn stops_layer(timetable: &Timetable) -> serde_json::Value {
    let features: Vec<serde_json::Value> = timetable
        .stops
        .iter()
        .enumerate()
        .map(|(index, stop)| {
            serde_json::json!({
                "type": "Feature",
                "properties": { "stop": index, "name": stop.name },
                "geometry": { "type": "Point", "coordinates": lon_lat(stop.position) },
            })
        })
        .collect();
    serde_json::json!({ "type": "FeatureCollection", "features": features })
}
