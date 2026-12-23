pub mod table;

use std::collections::{BTreeMap, HashMap};
use std::hash::Hash;
use std::io::{Read, Seek};

use transit_core::day::Day;
use transit_core::timetable::{Agency, Coordinate, Service, Stop, Wheelchair};

use crate::config::City;
use crate::error::{ConvertError, Result};
use crate::text::clean;
use table::{Archive, Row};

const MOST_FILE_BYTES: u64 = 2 * 1024 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Problem {
    UnknownLine,
    UnknownService,
    ServiceWithoutDays,
    UnknownStop,
    RepeatedPosition,
    WithoutStopTimes,
    SingleStop,
    WithoutFirstOrLastTime,
    TimesGoBack,
}

pub type Shape = Vec<Coordinate>;

pub struct Feed {
    pub version: String,
    pub first_day: Option<Day>,
    pub last_day: Option<Day>,
    pub agencies: Vec<Agency>,
    pub lines: Vec<SourceLine>,
    pub stops: Vec<Stop>,
    pub stops_outside: usize,
    pub services: Vec<Service>,
    pub trips: Vec<SourceTrip>,
    /// In the order of `trips` and then of the stops of each trip.
    pub calls: Vec<Call>,
    pub calls_without_trip: usize,
    pub shapes: Vec<Shape>,
}

pub struct SourceLine {
    pub source_id: String,
    pub short_name: String,
    pub long_name: String,
    pub color: u32,
    pub agency: usize,
}

pub struct SourceTrip {
    pub source_id: String,
    pub line: usize,
    pub service: usize,
    pub headsign: String,
    pub direction: u8,
    pub shape: Option<usize>,
    pub problem: Option<Problem>,
    pub was_cut: bool,
}

#[derive(Debug, Clone, Copy)]
pub struct Call {
    pub trip: u32,
    pub sequence: u32,
    pub stop: u32,
    pub arrival: Option<u32>,
    pub departure: Option<u32>,
    pub approximate: bool,
    pub can_board: bool,
    pub can_leave: bool,
}

#[derive(Clone, Copy)]
enum KnownStop {
    Inside(usize),
    Outside,
    NotForBoarding,
}

impl Feed {
    pub fn read(source: impl Read + Seek, city: &City) -> Result<Self> {
        let mut archive = Archive::new(source, MOST_FILE_BYTES)?;
        refuse_frequencies(&mut archive)?;
        let (version, first_day, last_day) = read_info(&mut archive)?;
        let (agencies, agency_ids) = read_agencies(&mut archive, city)?;
        let (lines, line_ids) = read_lines(&mut archive, &agency_ids)?;
        let (stops, stop_ids, stops_outside) = read_stops(&mut archive, city)?;
        let (services, service_ids) = read_services(&mut archive)?;
        let (shapes, shape_ids) = read_shapes(&mut archive)?;
        let known = Known {
            lines: line_ids,
            services: service_ids,
            has_days: services.iter().map(has_days).collect(),
            shapes: shape_ids,
        };
        let (mut trips, trip_ids) = read_trips(&mut archive, &known)?;
        let (calls, calls_without_trip) =
            read_calls(&mut archive, &mut trips, &trip_ids, &stop_ids)?;
        Ok(Self {
            version,
            first_day,
            last_day,
            agencies,
            lines,
            stops,
            stops_outside,
            services,
            trips,
            calls,
            calls_without_trip,
            shapes,
        })
    }
}

fn insert_new<K: Eq + Hash, V>(
    items: &mut HashMap<K, V>,
    key: K,
    value: V,
    row: &Row<'_>,
) -> Result<()> {
    if items.insert(key, value).is_some() {
        return Err(row.invalid("the identifier is repeated"));
    }
    Ok(())
}

fn refuse_frequencies<R: Read + Seek>(archive: &mut Archive<R>) -> Result<()> {
    const FILE: &str = "frequencies.txt";
    if archive.has(FILE) {
        archive.read(FILE, &["trip_id"], &[], |_| {
            Err(ConvertError::Unsupported(FILE.into()))
        })?;
    }
    Ok(())
}

fn read_info<R: Read + Seek>(
    archive: &mut Archive<R>,
) -> Result<(String, Option<Day>, Option<Day>)> {
    const FILE: &str = "feed_info.txt";
    let mut info = (String::new(), None, None);
    if archive.has(FILE) {
        let columns = ["feed_version", "feed_start_date", "feed_end_date"];
        archive.read(FILE, &[], &columns, |row| {
            let day = |column| match row.text(column) {
                "" => Ok(None),
                _ => row.day(column).map(Some),
            };
            info = (clean(row.text(0)), day(1)?, day(2)?);
            Ok(())
        })?;
    }
    Ok(info)
}

fn read_agencies<R: Read + Seek>(
    archive: &mut Archive<R>,
    city: &City,
) -> Result<(Vec<Agency>, HashMap<String, usize>)> {
    let mut agencies = Vec::new();
    let mut ids = HashMap::new();
    let required = ["agency_name", "agency_url", "agency_timezone"];
    archive.read("agency.txt", &required, &["agency_id"], |row| {
        let time_zone = row.filled(2)?;
        if time_zone != city.time_zone {
            return Err(row.invalid(format!("the time zone '{time_zone}' is not the city's")));
        }
        insert_new(&mut ids, row.text(3).to_owned(), agencies.len(), row)?;
        agencies.push(Agency {
            name: clean(row.filled(0)?),
            url: row.text(1).to_owned(),
        });
        Ok(())
    })?;
    Ok((agencies, ids))
}

fn read_lines<R: Read + Seek>(
    archive: &mut Archive<R>,
    agencies: &HashMap<String, usize>,
) -> Result<(Vec<SourceLine>, HashMap<String, usize>)> {
    let mut lines = Vec::new();
    let mut ids = HashMap::new();
    let optional = [
        "route_short_name",
        "route_long_name",
        "agency_id",
        "route_color",
    ];
    archive.read("routes.txt", &["route_id"], &optional, |row| {
        let agency = match (row.text(3), agencies.len()) {
            ("", 1) => 0,
            (id, _) => *agencies
                .get(id)
                .ok_or_else(|| row.invalid(format!("the agency '{id}' does not exist")))?,
        };
        let (short_name, long_name) = (clean(row.text(1)), clean(row.text(2)));
        if short_name.is_empty() && long_name.is_empty() {
            return Err(row.invalid("the line has no name"));
        }
        let color = match row.text(4) {
            "" => 0x00ff_ffff,
            text if text.len() == 6 => u32::from_str_radix(text, 16)
                .map_err(|_| row.invalid(format!("'{text}' is not a color")))?,
            text => return Err(row.invalid(format!("'{text}' is not a color"))),
        };
        let source_id = row.filled(0)?.to_owned();
        insert_new(&mut ids, source_id.clone(), lines.len(), row)?;
        lines.push(SourceLine {
            source_id,
            short_name,
            long_name,
            color,
            agency,
        });
        Ok(())
    })?;
    Ok((lines, ids))
}

type StopIds = HashMap<String, KnownStop>;

fn read_stops<R: Read + Seek>(
    archive: &mut Archive<R>,
    city: &City,
) -> Result<(Vec<Stop>, StopIds, usize)> {
    let mut stops: Vec<Stop> = Vec::new();
    let mut parents = Vec::new();
    let mut access = HashMap::new();
    let mut ids = HashMap::new();
    let mut outside = 0;
    let optional = [
        "stop_name",
        "stop_lat",
        "stop_lon",
        "location_type",
        "parent_station",
        "wheelchair_boarding",
    ];
    archive.read("stops.txt", &["stop_id"], &optional, |row| {
        let source_id = row.filled(0)?.to_owned();
        let wheelchair = match row.choice(6, 2)? {
            1 => Wheelchair::Yes,
            2 => Wheelchair::No,
            _ => Wheelchair::Unknown,
        };
        access.insert(source_id.clone(), wheelchair);
        if row.choice(4, 4)? != 0 {
            return insert_new(&mut ids, source_id, KnownStop::NotForBoarding, row);
        }
        let position = row.coordinate(2, 3)?;
        if !city.area.contains(position) {
            outside += 1;
            return insert_new(&mut ids, source_id, KnownStop::Outside, row);
        }
        insert_new(
            &mut ids,
            source_id.clone(),
            KnownStop::Inside(stops.len()),
            row,
        )?;
        parents.push(row.text(5).to_owned());
        stops.push(Stop {
            source_id,
            name: clean(row.filled(1)?),
            position,
            wheelchair,
        });
        Ok(())
    })?;
    for (stop, parent) in stops.iter_mut().zip(&parents) {
        if stop.wheelchair == Wheelchair::Unknown
            && let Some(inherited) = access.get(parent)
        {
            stop.wheelchair = *inherited;
        }
    }
    Ok((stops, ids, outside))
}

fn read_services<R: Read + Seek>(
    archive: &mut Archive<R>,
) -> Result<(Vec<Service>, HashMap<String, usize>)> {
    const CALENDAR: &str = "calendar.txt";
    const DATES: &str = "calendar_dates.txt";
    if !archive.has(CALENDAR) && !archive.has(DATES) {
        return Err(ConvertError::MissingFile(CALENDAR));
    }
    let mut services: Vec<Service> = Vec::new();
    let mut ids = HashMap::new();
    if archive.has(CALENDAR) {
        let required = [
            "monday",
            "tuesday",
            "wednesday",
            "thursday",
            "friday",
            "saturday",
            "sunday",
            "start_date",
            "end_date",
            "service_id",
        ];
        archive.read(CALENDAR, &required, &[], |row| {
            let mut weekdays = 0;
            for day in 0..7 {
                weekdays |= row.choice(day, 1)? << day;
            }
            insert_new(&mut ids, row.filled(9)?.to_owned(), services.len(), row)?;
            let (first_day, last_day) = (row.day(7)?, row.day(8)?);
            if first_day > last_day {
                return Err(row.invalid("the service ends before it starts"));
            }
            services.push(Service {
                weekdays,
                first_day,
                last_day,
                exceptions: Vec::new(),
            });
            Ok(())
        })?;
    }
    if archive.has(DATES) {
        let mut exceptions: BTreeMap<(usize, Day), bool> = BTreeMap::new();
        archive.read(
            DATES,
            &["service_id", "date", "exception_type"],
            &[],
            |row| {
                let day = row.day(1)?;
                let runs = match row.filled(2)? {
                    "1" => true,
                    "2" => false,
                    other => return Err(row.invalid(format!("'{other}' is not a valid option"))),
                };
                let service = *ids.entry(row.filled(0)?.to_owned()).or_insert_with(|| {
                    services.push(Service {
                        weekdays: 0,
                        first_day: day,
                        last_day: day,
                        exceptions: Vec::new(),
                    });
                    services.len() - 1
                });
                if exceptions.insert((service, day), runs).is_some() {
                    return Err(row.invalid("the date is repeated for the service"));
                }
                Ok(())
            },
        )?;
        for ((service, day), runs) in exceptions {
            services[service].exceptions.push((day, runs));
        }
    }
    services.iter_mut().for_each(normalize);
    Ok((services, ids))
}

fn normalize(service: &mut Service) {
    if service.weekdays == 0
        && let (Some(first), Some(last)) = (service.exceptions.first(), service.exceptions.last())
    {
        (service.first_day, service.last_day) = (first.0, last.0);
    }
}

fn has_days(service: &Service) -> bool {
    service.exceptions.iter().any(|(_, runs)| *runs)
        || (service.first_day.0..=service.last_day.0).any(|day| service.runs_on(Day(day)))
}

fn read_shapes<R: Read + Seek>(
    archive: &mut Archive<R>,
) -> Result<(Vec<Shape>, HashMap<String, usize>)> {
    const FILE: &str = "shapes.txt";
    let mut points: Vec<Vec<(u32, Coordinate)>> = Vec::new();
    let mut ids: HashMap<String, usize> = HashMap::new();
    if archive.has(FILE) {
        let required = [
            "shape_id",
            "shape_pt_lat",
            "shape_pt_lon",
            "shape_pt_sequence",
        ];
        archive.read(FILE, &required, &[], |row| {
            let id = row.filled(0)?;
            let shape = match ids.get(id) {
                Some(shape) => *shape,
                None => {
                    ids.insert(id.to_owned(), points.len());
                    points.push(Vec::new());
                    points.len() - 1
                }
            };
            points[shape].push((row.number(3)?, row.coordinate(1, 2)?));
            Ok(())
        })?;
    }
    let shapes = points
        .into_iter()
        .map(|mut shape| {
            shape.sort_unstable();
            let mut path: Shape = shape.into_iter().map(|(_, point)| point).collect();
            path.dedup();
            path
        })
        .collect();
    Ok((shapes, ids))
}

struct Known {
    lines: HashMap<String, usize>,
    services: HashMap<String, usize>,
    has_days: Vec<bool>,
    shapes: HashMap<String, usize>,
}

fn read_trips<R: Read + Seek>(
    archive: &mut Archive<R>,
    known: &Known,
) -> Result<(Vec<SourceTrip>, HashMap<String, usize>)> {
    let mut trips = Vec::new();
    let mut ids = HashMap::new();
    let required = ["trip_id", "route_id", "service_id"];
    let optional = ["trip_headsign", "direction_id", "shape_id"];
    archive.read("trips.txt", &required, &optional, |row| {
        let source_id = row.filled(0)?.to_owned();
        let line = known.lines.get(row.text(1)).copied();
        let service = known.services.get(row.text(2)).copied();
        let problem = match (line, service) {
            (None, _) => Some(Problem::UnknownLine),
            (_, None) => Some(Problem::UnknownService),
            (_, Some(service)) if !known.has_days[service] => Some(Problem::ServiceWithoutDays),
            _ => None,
        };
        insert_new(&mut ids, source_id.clone(), trips.len(), row)?;
        trips.push(SourceTrip {
            source_id,
            line: line.unwrap_or_default(),
            service: service.unwrap_or_default(),
            headsign: clean(row.text(3)),
            direction: row.choice(4, 1)?,
            shape: known.shapes.get(row.text(5)).copied(),
            problem,
            was_cut: false,
        });
        Ok(())
    })?;
    Ok((trips, ids))
}

fn read_calls<R: Read + Seek>(
    archive: &mut Archive<R>,
    trips: &mut [SourceTrip],
    trip_ids: &HashMap<String, usize>,
    stop_ids: &StopIds,
) -> Result<(Vec<Call>, usize)> {
    const SEQUENCE: usize = 2;
    const ARRIVAL: usize = 3;
    const DEPARTURE: usize = 4;
    const BOARDING: usize = 5;
    const LEAVING: usize = 6;
    const TIMEPOINT: usize = 7;
    let mut calls: Vec<Call> = Vec::new();
    let mut without_trip = 0;
    let mut current = (String::new(), None);
    let required = [
        "trip_id",
        "stop_id",
        "stop_sequence",
        "arrival_time",
        "departure_time",
    ];
    let optional = ["pickup_type", "drop_off_type", "timepoint"];
    archive.read("stop_times.txt", &required, &optional, |row| {
        let trip_id = row.filled(0)?;
        if current.0 != trip_id {
            current = (trip_id.to_owned(), trip_ids.get(trip_id).copied());
        }
        let Some(trip) = current.1 else {
            without_trip += 1;
            return Ok(());
        };
        let stop = match stop_ids.get(row.filled(1)?) {
            Some(KnownStop::Inside(stop)) => *stop as u32,
            Some(KnownStop::Outside) => {
                trips[trip].was_cut = true;
                return Ok(());
            }
            Some(KnownStop::NotForBoarding) | None => {
                trips[trip].problem.get_or_insert(Problem::UnknownStop);
                return Ok(());
            }
        };
        let (arrival, departure) = (row.time(ARRIVAL)?, row.time(DEPARTURE)?);
        calls.push(Call {
            trip: trip as u32,
            sequence: row.number(SEQUENCE)?,
            stop,
            arrival: arrival.or(departure),
            departure: departure.or(arrival),
            approximate: row.text(TIMEPOINT) == "0",
            can_board: row.choice(BOARDING, 3)? != 1,
            can_leave: row.choice(LEAVING, 3)? != 1,
        });
        Ok(())
    })?;
    calls.sort_unstable_by_key(|call| (call.trip, call.sequence));
    for pair in calls.windows(2) {
        if (pair[0].trip, pair[0].sequence) == (pair[1].trip, pair[1].sequence) {
            trips[pair[0].trip as usize]
                .problem
                .get_or_insert(Problem::RepeatedPosition);
        }
    }
    Ok((calls, without_trip))
}
