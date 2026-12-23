use super::{
    Agency, Coordinate, Info, Line, Pattern, PatternStop, Profile, Service, Stop, StopTime,
    Timetable, Trip, WalkLink, Wheelchair,
};
use crate::day::Day;
use crate::package::{PackageError, Reader, Result, Sections, Writer, seal};

const MARK: &[u8; 4] = b"PTKT";

const INFO: u16 = 1;
const AGENCIES: u16 = 2;
const LINES: u16 = 3;
const STOPS: u16 = 4;
const SERVICES: u16 = 5;
const PROFILES: u16 = 6;
const PATTERNS: u16 = 7;
const WALK_LINKS: u16 = 8;
const PATHS: u16 = 9;

const NO_DWELL: u32 = 1;
const ESTIMATED: u32 = 2;

impl Timetable {
    pub fn decode(bytes: &[u8]) -> Result<Self> {
        let sections = Sections::open(MARK, bytes)?;
        let timetable = Self {
            info: sections.read(INFO, read_info)?,
            agencies: sections.read(AGENCIES, read_agencies)?,
            lines: sections.read(LINES, read_lines)?,
            stops: sections.read(STOPS, read_stops)?,
            services: sections.read(SERVICES, |reader| reader.list(read_service))?,
            profiles: sections.read(PROFILES, |reader| reader.list(read_profile))?,
            patterns: sections.read(PATTERNS, |reader| reader.list(read_pattern))?,
            walk_links: sections.read(WALK_LINKS, read_walk_links)?,
            paths: sections.read(PATHS, |reader| reader.list(read_path))?,
        };
        timetable.check()?;
        Ok(timetable)
    }

    pub fn encode(&self) -> Result<Vec<u8>> {
        self.check()?;
        let section = |id: u16, write: &dyn Fn(&mut Writer)| {
            let mut writer = Writer::default();
            write(&mut writer);
            (id, writer.0)
        };
        Ok(seal(
            MARK,
            &[
                section(INFO, &|writer| write_info(writer, &self.info)),
                section(AGENCIES, &|writer| {
                    writer.texts(self.agencies.iter().map(|agency| agency.name.as_str()));
                    writer.texts(self.agencies.iter().map(|agency| agency.url.as_str()));
                }),
                section(LINES, &|writer| write_lines(writer, &self.lines)),
                section(STOPS, &|writer| write_stops(writer, &self.stops)),
                section(SERVICES, &|writer| {
                    writer.list(&self.services, write_service)
                }),
                section(PROFILES, &|writer| {
                    writer.list(&self.profiles, |writer, profile| {
                        write_profile(writer, profile)
                    })
                }),
                section(PATTERNS, &|writer| {
                    writer.list(&self.patterns, write_pattern)
                }),
                section(WALK_LINKS, &|writer| {
                    write_walk_links(writer, &self.walk_links)
                }),
                section(PATHS, &|writer| {
                    writer.list(&self.paths, |writer, path| write_path(writer, path))
                }),
            ],
        ))
    }
}

fn damaged<T>() -> Result<T> {
    Err(PackageError::Damaged)
}

fn zip_all<A, B>(left: Vec<A>, right: Vec<B>) -> Result<impl Iterator<Item = (A, B)>> {
    if left.len() == right.len() {
        Ok(left.into_iter().zip(right))
    } else {
        damaged()
    }
}

fn write_info(writer: &mut Writer, info: &Info) {
    writer.text(&info.city);
    writer.text(&info.city_name);
    writer.text(&info.time_zone);
    writer.text(&info.source_version);
    writer.signed(info.first_day.0);
    writer.signed(info.last_day.0);
}

fn read_info(reader: &mut Reader<'_>) -> Result<Info> {
    Ok(Info {
        city: reader.text()?,
        city_name: reader.text()?,
        time_zone: reader.text()?,
        source_version: reader.text()?,
        first_day: Day(reader.signed()?),
        last_day: Day(reader.signed()?),
    })
}

fn read_agencies(reader: &mut Reader<'_>) -> Result<Vec<Agency>> {
    let names = reader.texts()?;
    let urls = reader.texts()?;
    Ok(zip_all(names, urls)?
        .map(|(name, url)| Agency { name, url })
        .collect())
}

fn write_lines(writer: &mut Writer, lines: &[Line]) {
    writer.texts(lines.iter().map(|line| line.source_id.as_str()));
    writer.texts(lines.iter().map(|line| line.short_name.as_str()));
    writer.texts(lines.iter().map(|line| line.long_name.as_str()));
    writer.list(lines, |writer, line| {
        writer.unsigned(line.color);
        writer.unsigned(line.agency.into());
    });
}

fn read_lines(reader: &mut Reader<'_>) -> Result<Vec<Line>> {
    let source_ids = reader.texts()?;
    let short_names = reader.texts()?;
    let long_names = reader.texts()?;
    let details = reader.list(|reader| Ok((reader.unsigned()?, reader.short()?)))?;
    let names = zip_all(short_names, long_names)?.collect();
    let names_and_details = zip_all(names, details)?.collect();
    Ok(zip_all(source_ids, names_and_details)?
        .map(
            |(source_id, ((short_name, long_name), (color, agency)))| Line {
                source_id,
                short_name,
                long_name,
                color,
                agency,
            },
        )
        .collect())
}

fn write_stops(writer: &mut Writer, stops: &[Stop]) {
    writer.texts(stops.iter().map(|stop| stop.source_id.as_str()));
    writer.texts(stops.iter().map(|stop| stop.name.as_str()));
    let positions: Vec<Coordinate> = stops.iter().map(|stop| stop.position).collect();
    write_path(writer, &positions);
    writer.list(stops, |writer, stop| {
        writer.byte(match stop.wheelchair {
            Wheelchair::Unknown => 0,
            Wheelchair::Yes => 1,
            Wheelchair::No => 2,
        })
    });
}

fn read_stops(reader: &mut Reader<'_>) -> Result<Vec<Stop>> {
    let source_ids = reader.texts()?;
    let names = reader.texts()?;
    let positions = read_path(reader)?;
    let wheelchairs = reader.list(|reader| match reader.byte()? {
        0 => Ok(Wheelchair::Unknown),
        1 => Ok(Wheelchair::Yes),
        2 => Ok(Wheelchair::No),
        _ => damaged(),
    })?;
    let labels = zip_all(source_ids, names)?.collect();
    let places = zip_all(positions, wheelchairs)?.collect();
    Ok(zip_all(labels, places)?
        .map(|((source_id, name), (position, wheelchair))| Stop {
            source_id,
            name,
            position,
            wheelchair,
        })
        .collect())
}

fn write_service(writer: &mut Writer, service: &Service) {
    writer.byte(service.weekdays);
    writer.signed(service.first_day.0);
    writer.signed(service.last_day.0);
    writer.list(&service.exceptions, |writer, (day, runs)| {
        writer.signed(day.0);
        writer.byte((*runs).into());
    });
}

fn read_service(reader: &mut Reader<'_>) -> Result<Service> {
    Ok(Service {
        weekdays: reader.byte()?,
        first_day: Day(reader.signed()?),
        last_day: Day(reader.signed()?),
        exceptions: reader.list(|reader| Ok((Day(reader.signed()?), read_flag(reader)?)))?,
    })
}

fn read_flag(reader: &mut Reader<'_>) -> Result<bool> {
    match reader.byte()? {
        0 => Ok(false),
        1 => Ok(true),
        _ => damaged(),
    }
}

fn write_profile(writer: &mut Writer, profile: &Profile) {
    let mut previous = 0;
    writer.list(profile, |writer, time| {
        let no_dwell = time.arrival == time.departure;
        let flags = u32::from(no_dwell) * NO_DWELL + u32::from(time.estimated) * ESTIMATED;
        writer.unsigned((time.arrival - previous) << 2 | flags);
        if !no_dwell {
            writer.unsigned(time.departure - time.arrival);
        }
        previous = time.departure;
    });
}

fn read_profile(reader: &mut Reader<'_>) -> Result<Profile> {
    let mut previous = 0u32;
    reader.list(|reader| {
        let packed = reader.unsigned()?;
        let dwell = if packed & NO_DWELL == 0 {
            reader.unsigned()?
        } else {
            0
        };
        let arrival = previous
            .checked_add(packed >> 2)
            .ok_or(PackageError::Damaged)?;
        let departure = arrival.checked_add(dwell).ok_or(PackageError::Damaged)?;
        previous = departure;
        Ok(StopTime {
            arrival,
            departure,
            estimated: packed & ESTIMATED != 0,
        })
    })
}

fn write_pattern(writer: &mut Writer, pattern: &Pattern) {
    writer.unsigned(pattern.line.into());
    writer.byte(pattern.direction);
    writer.text(&pattern.headsign);
    writer.unsigned(pattern.path.map_or(0, |path| u32::from(path) + 1));
    writer.list(&pattern.stops, |writer, stop| {
        let flags = u32::from(stop.can_board) + 2 * u32::from(stop.can_leave);
        writer.unsigned(u32::from(stop.stop) << 2 | flags);
    });
    let trips = &pattern.trips;
    let mut previous = 0;
    writer.list(trips, |writer, trip| {
        writer.unsigned(trip.departure - previous);
        previous = trip.departure;
    });
    let mut previous = 0;
    writer.list(trips, |writer, trip| {
        writer.signed(trip.profile as i32 - previous);
        previous = trip.profile as i32;
    });
    writer.list(trips, |writer, trip| writer.unsigned(trip.service.into()));
    writer.texts(trips.iter().map(|trip| trip.source_id.as_str()));
}

fn read_pattern(reader: &mut Reader<'_>) -> Result<Pattern> {
    let line = reader.short()?;
    let direction = reader.byte()?;
    let headsign = reader.text()?;
    let path = match reader.unsigned()? {
        0 => None,
        number => Some(u16::try_from(number - 1).map_err(|_| PackageError::Damaged)?),
    };
    let stops = reader.list(|reader| {
        let packed = reader.unsigned()?;
        Ok(PatternStop {
            stop: u16::try_from(packed >> 2).map_err(|_| PackageError::Damaged)?,
            can_board: packed & 1 != 0,
            can_leave: packed & 2 != 0,
        })
    })?;
    let mut previous = 0u32;
    let departures = reader.list(|reader| {
        previous = previous
            .checked_add(reader.unsigned()?)
            .ok_or(PackageError::Damaged)?;
        Ok(previous)
    })?;
    let mut previous = 0i32;
    let profiles = reader.list(|reader| {
        previous = previous
            .checked_add(reader.signed()?)
            .ok_or(PackageError::Damaged)?;
        u32::try_from(previous).map_err(|_| PackageError::Damaged)
    })?;
    let services = reader.list(Reader::short)?;
    let source_ids = reader.texts()?;
    let times = zip_all(departures, profiles)?.collect();
    let labels = zip_all(services, source_ids)?.collect();
    let trips = zip_all(times, labels)?
        .map(|((departure, profile), (service, source_id))| Trip {
            departure,
            profile,
            service,
            source_id,
        })
        .collect();
    Ok(Pattern {
        line,
        direction,
        headsign,
        path,
        stops,
        trips,
    })
}

fn write_walk_links(writer: &mut Writer, links: &[WalkLink]) {
    let mut previous = 0;
    writer.list(links, |writer, link| {
        writer.signed(i32::from(link.from) - previous);
        writer.signed(i32::from(link.to) - i32::from(link.from));
        writer.unsigned(link.meters.into());
        previous = link.from.into();
    });
}

fn read_walk_links(reader: &mut Reader<'_>) -> Result<Vec<WalkLink>> {
    let mut previous = 0u16;
    let step = |from: u16, distance: i32| {
        i32::from(from)
            .checked_add(distance)
            .and_then(|value| u16::try_from(value).ok())
            .ok_or(PackageError::Damaged)
    };
    reader.list(|reader| {
        let from = step(previous, reader.signed()?)?;
        let to = step(from, reader.signed()?)?;
        previous = from;
        Ok(WalkLink {
            from,
            to,
            meters: reader.short()?,
        })
    })
}

pub(crate) fn write_path(writer: &mut Writer, path: &[Coordinate]) {
    let mut previous = Coordinate {
        lat_e6: 0,
        lon_e6: 0,
    };
    writer.list(path, |writer, point| {
        writer.signed(point.lat_e6 - previous.lat_e6);
        writer.signed(point.lon_e6 - previous.lon_e6);
        previous = *point;
    });
}

pub(crate) fn read_path(reader: &mut Reader<'_>) -> Result<Vec<Coordinate>> {
    let mut previous = Coordinate {
        lat_e6: 0,
        lon_e6: 0,
    };
    reader.list(|reader| {
        let mut advance = |value: i32| {
            value
                .checked_add(reader.signed()?)
                .ok_or(PackageError::Damaged)
        };
        previous = Coordinate {
            lat_e6: advance(previous.lat_e6)?,
            lon_e6: advance(previous.lon_e6)?,
        };
        Ok(previous)
    })
}
