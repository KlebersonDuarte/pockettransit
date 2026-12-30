mod draft;
mod overtake;
mod times;
mod walk;

use std::collections::{BTreeMap, BTreeSet, HashMap};

use transit_core::day::Day;
use transit_core::path;
use transit_core::timetable::{
    Agency, Coordinate, Info, Line, Pattern, PatternStop, Profile, Service, Stop, Timetable, Trip,
};

use crate::config::City;
use crate::error::{ConvertError, Result, small_index};
use crate::gtfs::Feed;
use crate::report::TimetableReport;
use draft::Drafts;

const LONGEST_GAP_DAYS: i32 = 7;

pub fn timetable(feed: &Feed, city: &City, today: Day) -> Result<(Timetable, TimetableReport)> {
    let drafts = Drafts::new(feed);
    let mut report = drafts.report.clone();
    report.check_ignored(city.most_ignored_trips_percent)?;

    let numbering = Numbering::new(feed, &drafts);
    let profiles = sorted_profiles(&drafts);
    let (patterns, sequences) = patterns(feed, &drafts, &numbering, &profiles)?;
    let stops: Vec<Stop> = numbering
        .stops
        .order
        .iter()
        .map(|stop| feed.stops[*stop].clone())
        .collect();
    let lines = lines(feed, &numbering)?;
    let agencies: Vec<Agency> = numbering
        .agencies
        .order
        .iter()
        .map(|agency| feed.agencies[*agency].clone())
        .collect();
    let (first_day, last_day) = valid_days(&numbering.services, feed, today)?;

    report.sequences = sequences;
    report.lines_without_trips = feed.lines.len() - lines.len();
    report.stops_without_trips = feed.stops.len() - stops.len();
    report.stops_outside = feed.stops_outside;
    report.calls_without_trip = feed.calls_without_trip;
    let timetable = Timetable {
        info: Info {
            city: city.id.clone(),
            city_name: city.name.clone(),
            time_zone: city.time_zone.clone(),
            source_version: feed.version.clone(),
            first_day,
            last_day,
        },
        agencies,
        lines,
        walk_links: walk::walk_links(&stops),
        stops,
        services: numbering.services,
        profiles: profiles.0,
        patterns,
        paths: numbering.paths,
    };
    Ok((timetable, report))
}

/// New numbers for the items in use, in an order that does not depend on the source.
struct Renumbered {
    order: Vec<usize>,
    position: HashMap<usize, usize>,
}

impl Renumbered {
    fn new<K: Ord>(used: impl IntoIterator<Item = usize>, key: impl Fn(usize) -> K) -> Self {
        let mut by_key: BTreeMap<K, Vec<usize>> = BTreeMap::new();
        for item in used.into_iter().collect::<BTreeSet<_>>() {
            by_key.entry(key(item)).or_default().push(item);
        }
        let position = by_key
            .values()
            .enumerate()
            .flat_map(|(position, items)| items.iter().map(move |item| (*item, position)))
            .collect();
        Self {
            order: by_key.into_values().map(|items| items[0]).collect(),
            position,
        }
    }
}

struct Numbering {
    stops: Renumbered,
    lines: Renumbered,
    agencies: Renumbered,
    services: Vec<Service>,
    paths: Vec<Vec<Coordinate>>,
    path_of_shape: HashMap<usize, usize>,
}

impl Numbering {
    fn new(feed: &Feed, drafts: &Drafts<'_>) -> Self {
        let trips = || drafts.trips.iter().map(|draft| &feed.trips[draft.trip]);
        let sequences: BTreeSet<usize> = drafts.trips.iter().map(|draft| draft.sequence).collect();
        let stops = Renumbered::new(
            sequences
                .into_iter()
                .flat_map(|sequence| &drafts.sequences.items[sequence])
                .map(|(stop, _, _)| *stop as usize),
            |stop| (&feed.stops[stop].name, &feed.stops[stop].source_id),
        );
        let lines = Renumbered::new(trips().map(|trip| trip.line), |line| {
            (&feed.lines[line].short_name, &feed.lines[line].source_id)
        });
        let agencies = Renumbered::new(
            lines.order.iter().map(|line| feed.lines[*line].agency),
            |agency| (&feed.agencies[agency].name, &feed.agencies[agency].url),
        );
        let services = trips()
            .map(|trip| &feed.services[trip.service])
            .collect::<BTreeSet<_>>()
            .into_iter()
            .cloned()
            .collect();

        let shapes: BTreeSet<usize> = drafts
            .trips
            .iter()
            .filter_map(|draft| draft.shape)
            .collect();
        let simplified: Vec<(usize, Vec<Coordinate>)> = shapes
            .into_iter()
            .map(|shape| (shape, path::simplify(&feed.shapes[shape])))
            .collect();
        let mut paths: Vec<_> = simplified.iter().map(|(_, path)| path.clone()).collect();
        paths.sort_unstable();
        paths.dedup();
        let path_of_shape = simplified
            .into_iter()
            .map(|(shape, path)| (shape, paths.partition_point(|other| *other < path)))
            .collect();
        Self {
            stops,
            lines,
            agencies,
            services,
            paths,
            path_of_shape,
        }
    }
}

fn sorted_profiles(drafts: &Drafts<'_>) -> (Vec<Profile>, Vec<u32>) {
    let profiles = &drafts.profiles.items;
    let mut order: Vec<usize> = (0..profiles.len()).collect();
    order.sort_unstable_by_key(|profile| &profiles[*profile]);
    let mut position = vec![0; profiles.len()];
    for (new, old) in (0..).zip(&order) {
        position[*old] = new;
    }
    let sorted = order.iter().map(|old| profiles[*old].clone()).collect();
    (sorted, position)
}

fn lines(feed: &Feed, numbering: &Numbering) -> Result<Vec<Line>> {
    numbering
        .lines
        .order
        .iter()
        .map(|line| {
            let source = &feed.lines[*line];
            Ok(Line {
                source_id: source.source_id.clone(),
                short_name: source.short_name.clone(),
                long_name: source.long_name.clone(),
                color: source.color,
                agency: small_index("agencies", numbering.agencies.position[&source.agency])?,
            })
        })
        .collect()
}

#[derive(PartialEq, Eq, PartialOrd, Ord)]
struct PatternKey {
    line: u16,
    direction: u8,
    headsign: String,
    stops: Vec<PatternStop>,
    path: Option<u16>,
}

fn patterns(
    feed: &Feed,
    drafts: &Drafts<'_>,
    numbering: &Numbering,
    (profiles, profile_position): &(Vec<Profile>, Vec<u32>),
) -> Result<(Vec<Pattern>, usize)> {
    let mut trips_by_pattern: BTreeMap<PatternKey, Vec<Trip>> = BTreeMap::new();
    for draft in &drafts.trips {
        let source = &feed.trips[draft.trip];
        let stops = drafts.sequences.items[draft.sequence]
            .iter()
            .map(|&(stop, can_board, can_leave)| {
                Ok(PatternStop {
                    stop: small_index("stops", numbering.stops.position[&(stop as usize)])?,
                    can_board,
                    can_leave,
                })
            })
            .collect::<Result<_>>()?;
        let key = PatternKey {
            line: small_index("lines", numbering.lines.position[&source.line])?,
            direction: source.direction,
            headsign: source.headsign.clone(),
            stops,
            path: draft
                .shape
                .map(|shape| small_index("paths", numbering.path_of_shape[&shape]))
                .transpose()?,
        };
        let service = &feed.services[source.service];
        let service = numbering.services.partition_point(|other| other < service);
        trips_by_pattern.entry(key).or_default().push(Trip {
            departure: draft.departure,
            profile: profile_position[draft.profile],
            service: small_index("services", service)?,
            source_id: source.source_id.clone(),
        });
    }

    let sequences = trips_by_pattern.len();
    let mut patterns = Vec::new();
    for (key, trips) in trips_by_pattern {
        for trips in overtake::divide(trips, profiles) {
            patterns.push(Pattern {
                line: key.line,
                direction: key.direction,
                headsign: key.headsign.clone(),
                path: key.path,
                stops: key.stops.clone(),
                trips,
            });
        }
    }
    small_index("patterns", patterns.len().saturating_sub(1))?;
    Ok((patterns, sequences))
}

/// The period of today, or else the longest one. In a period, the city never stays many
/// days without service.
///
/// Sources keep isolated dates, such as a holiday, long after the end of the timetable, so a
/// short period says nothing about today.
fn valid_days(services: &[Service], feed: &Feed, today: Day) -> Result<(Day, Day)> {
    let mut days = BTreeSet::new();
    for service in services {
        let regular = service.first_day.0..=service.last_day.0;
        let exceptions = service.exceptions.iter().map(|(day, _)| *day);
        days.extend(
            regular
                .map(Day)
                .chain(exceptions)
                .filter(|day| service.runs_on(*day)),
        );
    }
    let mut periods: Vec<(Day, Day)> = Vec::new();
    for day in days {
        if feed.first_day.is_some_and(|first| day < first)
            || feed.last_day.is_some_and(|last| last < day)
        {
            continue;
        }
        match periods.last_mut() {
            Some((_, last)) if day.0 - last.0 <= LONGEST_GAP_DAYS => *last = day,
            _ => periods.push((day, day)),
        }
    }
    let current = periods
        .iter()
        .find(|(first, last)| *first <= today && today <= *last)
        .filter(|(first, last)| last.0 - first.0 >= LONGEST_GAP_DAYS);
    let longest = periods
        .iter()
        .rev()
        .max_by_key(|(first, last)| last.0 - first.0);
    current.or(longest).copied().ok_or(ConvertError::NoTrips)
}
