use std::collections::HashSet;

use crate::places::{Place, PlaceKind, Places, search_key};
use crate::timetable::{Coordinate, Timetable};
use crate::{Point, walking_estimate};

const MOST_WORDS: usize = 8;
const SAME_PLACE_METERS: u32 = 300;
const STREET_NUMBER_DISTANCE: u32 = 200;
const NAMED_AFTER_METERS: u32 = 450;
const FARTHEST_NEIGHBOURHOOD_DEGREES: f64 = 0.027;
const MOST_WITH_THE_SAME_NAME: usize = 3;

const CONNECTORS: [&str; 6] = ["de", "da", "do", "das", "dos", "e"];
const PLACE_TYPES: [&str; 14] = [
    "rua", "avenida", "praca", "alameda", "travessa", "beco", "rodovia", "estrada", "viaduto",
    "estacao", "terminal", "parque", "bairro", "shopping",
];
const ABBREVIATIONS: [(&str, &str); 24] = [
    ("pca", "praca"),
    ("pc", "praca"),
    ("tv", "travessa"),
    ("rod", "rodovia"),
    ("sta", "santa"),
    ("sto", "santo"),
    ("s", "sao"),
    ("dr", "doutor"),
    ("dra", "doutora"),
    ("cel", "coronel"),
    ("gal", "general"),
    ("pe", "padre"),
    ("pq", "parque"),
    ("nsa", "nossa"),
    ("um", "1"),
    ("dois", "2"),
    ("tres", "3"),
    ("quatro", "4"),
    ("cinco", "5"),
    ("seis", "6"),
    ("sete", "7"),
    ("oito", "8"),
    ("nove", "9"),
    ("dez", "10"),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FoundKind {
    Stop(u16),
    Place(PlaceKind),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Found {
    pub name: String,
    pub kind: FoundKind,
    pub neighbourhood: Option<String>,
    pub position: Coordinate,
}

/// Stops, streets and places of a city, ready to be searched at each letter typed.
pub struct Finder {
    entries: Vec<Entry>,
}

struct Entry {
    found: Found,
    connectors: Vec<String>,
    /// Name without accents, connectors and the house number.
    words: Vec<String>,
    house_number: Option<u32>,
}

struct Question {
    connectors: Vec<String>,
    words: Vec<String>,
    number: Option<u32>,
}

impl Question {
    fn new(text: &str) -> Self {
        let key = search_key(text);
        let mut words: Vec<String> = key.split(' ').map(str::to_owned).collect();
        words.truncate(MOST_WORDS);
        words.retain(|word| !word.is_empty());
        let number = if words.len() > 1 {
            words.last().and_then(|word| whole_number(word))
        } else {
            None
        };
        if number.is_some() {
            words.pop();
        }
        let connectors = words.iter().filter(|word| is_connector(word));
        let connectors = connectors.cloned().collect();
        if words.iter().any(|word| !is_connector(word)) {
            words.retain(|word| !is_connector(word));
        }
        Self {
            connectors,
            words,
            number,
        }
    }
}

fn whole_number(word: &str) -> Option<u32> {
    word.bytes()
        .all(|byte| byte.is_ascii_digit())
        .then(|| word.parse().unwrap_or(u32::MAX))
}

fn is_connector(word: &str) -> bool {
    CONNECTORS.contains(&word)
}

fn begins(word: &str, typed: &str) -> bool {
    word.starts_with(typed)
        || ABBREVIATIONS
            .iter()
            .any(|(short, long)| *short == typed && *long == word)
}

impl Entry {
    fn new(found: Found) -> Self {
        let key = search_key(&found.name);
        let mut words: Vec<String> = key
            .split(' ')
            .filter(|word| !word.is_empty() && !is_connector(word))
            .map(str::to_owned)
            .collect();
        let connectors = key.split(' ').filter(|word| is_connector(word));
        let connectors = connectors.map(str::to_owned).collect();
        let mut house_number = None;
        if matches!(found.kind, FoundKind::Stop(_)) && words.len() > 1 {
            house_number = words.last().and_then(|word| whole_number(word));
            if house_number.is_some() {
                words.pop();
            }
        }
        Self {
            found,
            connectors,
            words,
            house_number,
        }
    }

    /// How well the name answers the words, where zero is the best.
    fn mismatch(&self, typed: &[String]) -> Option<u8> {
        let starts_at = |start: usize| {
            self.words.len() >= start + typed.len()
                && self.words[start..]
                    .iter()
                    .zip(typed)
                    .all(|(word, typed)| begins(word, typed))
        };
        let is_whole = |start: usize| {
            self.words.len() == start + typed.len()
                && self
                    .words
                    .last()
                    .zip(typed.last())
                    .is_some_and(|(word, typed)| word == typed)
        };
        let has_type = PLACE_TYPES.contains(&self.words.first()?.as_str());
        if starts_at(0) {
            return Some(if is_whole(0) { 0 } else { 2 });
        }
        if has_type && starts_at(1) {
            return Some(if is_whole(1) { 1 } else { 3 });
        }
        typed
            .iter()
            .all(|typed| self.words.iter().any(|word| begins(word, typed)))
            .then(|| {
                if (1..self.words.len()).any(starts_at) {
                    4
                } else {
                    5
                }
            })
    }

    fn number_distance(&self, number: Option<u32>) -> u32 {
        match (number, self.house_number) {
            (None, _) => 0,
            (Some(number), Some(house)) => number.abs_diff(house),
            (Some(number), None) => {
                let text = number.to_string();
                if self.words.contains(&text) {
                    0
                } else {
                    STREET_NUMBER_DISTANCE
                }
            }
        }
    }

    fn order(&self) -> u8 {
        match self.found.kind {
            FoundKind::Place(PlaceKind::Neighbourhood | PlaceKind::Transport) => 0,
            FoundKind::Place(PlaceKind::Other) => 3,
            FoundKind::Place(_) => 1,
            FoundKind::Stop(_) => 2,
        }
    }

    fn is_the_same_place(&self, other: &Self) -> bool {
        self.found.name == other.found.name
            && meters(self.found.position, other.found.position.into()) <= SAME_PLACE_METERS
    }
}

fn neighbourhood_of(position: Coordinate, neighbourhoods: &[&Place]) -> Option<String> {
    let degrees = |value: i32, other: i32| (f64::from(value) - f64::from(other)) / 1e6;
    let narrower = Point::from(position).lat().to_radians().cos();
    neighbourhoods
        .iter()
        .map(|place| {
            let north = degrees(place.position.lat_e6, position.lat_e6);
            let east = degrees(place.position.lon_e6, position.lon_e6) * narrower;
            (north.hypot(east), place)
        })
        .filter(|(away, _)| *away <= FARTHEST_NEIGHBOURHOOD_DEGREES)
        .min_by(|left, right| left.0.total_cmp(&right.0))
        .map(|(_, place)| place.name.clone())
}

fn meters(from: Coordinate, to: Point) -> u32 {
    walking_estimate(from.into(), to).meters
}

impl Finder {
    pub fn new(timetable: &Timetable, places: &Places) -> Self {
        let neighbourhoods: Vec<&Place> = places
            .places
            .iter()
            .filter(|place| place.kind == PlaceKind::Neighbourhood)
            .collect();
        let stops = (0..=u16::MAX)
            .zip(&timetable.stops)
            .map(|(index, stop)| Found {
                name: stop.name.clone(),
                kind: FoundKind::Stop(index),
                neighbourhood: neighbourhood_of(stop.position, &neighbourhoods),
                position: stop.position,
            });
        let places = places.places.iter().map(|place| Found {
            name: place.name.clone(),
            kind: FoundKind::Place(place.kind),
            neighbourhood: place
                .neighbourhood
                .map(|index| places.neighbourhoods[usize::from(index)].clone()),
            position: place.position,
        });
        Self {
            entries: stops.chain(places).map(Entry::new).collect(),
        }
    }

    pub fn find(&self, text: &str, near: Option<Point>, limit: usize) -> Vec<Found> {
        let question = Question::new(text);
        if question.words.is_empty() {
            return Vec::new();
        }
        let mut matches: Vec<(_, &Entry)> = self
            .entries
            .iter()
            .filter_map(|entry| {
                let mismatch = entry.mismatch(&question.words)?;
                let away = near.map_or(0, |near| meters(entry.found.position, near));
                let order = (
                    mismatch / 2,
                    entry.number_distance(question.number),
                    mismatch,
                    entry.order(),
                    question
                        .connectors
                        .iter()
                        .any(|word| !entry.connectors.contains(word)),
                    entry.words.len(),
                    away,
                    &entry.found.name,
                    entry.found.position,
                );
                Some((order, entry))
            })
            .collect();
        matches.sort_unstable_by(|left, right| left.0.cmp(&right.0));

        let mut chosen: Vec<&Entry> = Vec::new();
        let mut seen: HashSet<Coordinate> = HashSet::new();
        for (_, entry) in matches {
            if chosen.len() == limit {
                break;
            }
            let same_name = chosen
                .iter()
                .filter(|other| other.found.name == entry.found.name)
                .count();
            if same_name < MOST_WITH_THE_SAME_NAME
                && !chosen.iter().any(|other| other.is_the_same_place(entry))
                && seen.insert(entry.found.position)
            {
                chosen.push(entry);
            }
        }
        chosen
            .into_iter()
            .map(|entry| entry.found.clone())
            .collect()
    }

    /// The stop that a person would use to describe a point of the map.
    pub fn nearest_stop(&self, point: Point) -> Option<Found> {
        self.entries
            .iter()
            .filter(|entry| matches!(entry.found.kind, FoundKind::Stop(_)))
            .map(|entry| (meters(entry.found.position, point), entry))
            .filter(|(away, _)| *away <= NAMED_AFTER_METERS)
            .min_by_key(|(away, entry)| (*away, &entry.found.name))
            .map(|(_, entry)| entry.found.clone())
    }
}
