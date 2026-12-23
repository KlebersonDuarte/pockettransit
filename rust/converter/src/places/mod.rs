pub mod tiles;
mod vector;

use std::collections::{BTreeMap, BTreeSet};

use transit_core::places::{Place, PlaceKind, Places};
use transit_core::timetable::Coordinate;

use crate::config::Area;
use crate::error::{ConvertError, Result, small_index};
use crate::text::clean;
use tiles::TileArchive;
use vector::{Named, named_items};

const LAYERS: [&str; 3] = ["roads", "pois", "places"];
const FARTHEST_NEIGHBOURHOOD_METERS: f64 = 3_000.0;
const SAME_NEIGHBOURHOOD_METERS: f64 = 1_500.0;
const SAME_PLACE_METERS: f64 = 150.0;
const FEWEST_LETTERS: usize = 2;
const METERS_PER_DEGREE: f64 = 111_195.0;

/// Streets, neighbourhoods and known places that the map of the city shows.
pub fn places(map: &[u8], area: &Area) -> Result<Places> {
    let mut found: BTreeMap<(PlaceKind, String), Vec<Coordinate>> = BTreeMap::new();
    TileArchive::open(map)?.most_detailed(|id, tile| {
        let items = named_items(tile, id, &LAYERS)
            .ok_or_else(|| ConvertError::unreadable("map", format!("{id:?} is damaged")))?;
        for Named {
            layer,
            kind,
            name,
            points,
        } in items
        {
            let name = clean(&name);
            if let Some(kind) = place_kind(&layer, &kind)
                && name.chars().filter(|letter| letter.is_alphabetic()).count() >= FEWEST_LETTERS
            {
                let inside = points.into_iter().filter(|point| area.contains(*point));
                found.entry((kind, name)).or_default().extend(inside);
            }
        }
        Ok(())
    })?;

    let mut labels: Vec<(String, Coordinate)> = Vec::new();
    let mut places = BTreeSet::new();
    for ((kind, name), points) in &found {
        if *kind == PlaceKind::Neighbourhood {
            for position in separate(points, SAME_NEIGHBOURHOOD_METERS) {
                labels.push((name.clone(), position));
            }
        }
    }
    let neighbourhoods: Vec<String> = labels
        .iter()
        .map(|(name, _)| name.clone())
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    small_index("neighbourhoods", neighbourhoods.len().saturating_sub(1))?;
    let labels: Vec<(u16, Coordinate)> = labels
        .into_iter()
        .map(|(name, position)| {
            let index = neighbourhoods.partition_point(|other| *other < name);
            (index as u16, position)
        })
        .collect();

    for ((kind, name), points) in found {
        let positions: Vec<(Option<u16>, Coordinate)> = match kind {
            PlaceKind::Neighbourhood => separate(&points, SAME_NEIGHBOURHOOD_METERS)
                .into_iter()
                .map(|position| (None, position))
                .collect(),
            PlaceKind::Street => {
                let mut pieces: BTreeMap<Option<u16>, Vec<Coordinate>> = BTreeMap::new();
                for point in points {
                    pieces
                        .entry(neighbourhood_of(point, &labels))
                        .or_default()
                        .push(point);
                }
                pieces
                    .into_iter()
                    .filter_map(|(neighbourhood, piece)| Some((neighbourhood, middle(&piece)?)))
                    .collect()
            }
            _ => separate(&points, SAME_PLACE_METERS)
                .into_iter()
                .map(|position| (neighbourhood_of(position, &labels), position))
                .collect(),
        };
        places.extend(
            positions
                .into_iter()
                .map(|(neighbourhood, position)| Place {
                    name: name.clone(),
                    kind,
                    neighbourhood,
                    position,
                }),
        );
    }
    if places.is_empty() {
        return Err(ConvertError::NoPlaces);
    }
    Ok(Places {
        neighbourhoods,
        places: places.into_iter().collect(),
    })
}

fn meters(from: Coordinate, to: Coordinate) -> f64 {
    let degrees = |from: i32, to: i32| (f64::from(to) - f64::from(from)) / 1e6;
    let east = degrees(from.lon_e6, to.lon_e6) * (f64::from(from.lat_e6) / 1e6).to_radians().cos();
    east.hypot(degrees(from.lat_e6, to.lat_e6)) * METERS_PER_DEGREE
}

/// One position for each group of points that are near each other.
fn separate(points: &[Coordinate], apart: f64) -> Vec<Coordinate> {
    let mut sorted = points.to_vec();
    sorted.sort_unstable();
    let mut chosen: Vec<Coordinate> = Vec::new();
    for point in sorted {
        if chosen.iter().all(|other| meters(*other, point) > apart) {
            chosen.push(point);
        }
    }
    chosen
}

/// The point of the street nearest to its center, so that it is always on the street.
fn middle(points: &[Coordinate]) -> Option<Coordinate> {
    let mean = |value: fn(&Coordinate) -> i32| {
        let sum: i64 = points.iter().map(|point| i64::from(value(point))).sum();
        (sum / points.len().max(1) as i64) as i32
    };
    let center = Coordinate {
        lat_e6: mean(|point| point.lat_e6),
        lon_e6: mean(|point| point.lon_e6),
    };
    points.iter().copied().min_by(|left, right| {
        meters(center, *left)
            .total_cmp(&meters(center, *right))
            .then(left.cmp(right))
    })
}

fn neighbourhood_of(point: Coordinate, labels: &[(u16, Coordinate)]) -> Option<u16> {
    labels
        .iter()
        .map(|(neighbourhood, position)| (meters(point, *position), *neighbourhood))
        .filter(|(away, _)| *away <= FARTHEST_NEIGHBOURHOOD_METERS)
        .min_by(|left, right| left.0.total_cmp(&right.0).then(left.1.cmp(&right.1)))
        .map(|(_, neighbourhood)| neighbourhood)
}

fn place_kind(layer: &str, kind: &str) -> Option<PlaceKind> {
    use PlaceKind::{
        Culture, Education, Food, Health, Nature, Neighbourhood, Other, Shopping, Street, Transport,
    };
    match (layer, kind) {
        ("roads", "rail" | "aeroway" | "ferry") => None,
        ("roads", _) => Some(Street),
        ("places", "neighbourhood") | ("pois", "administrative") => Some(Neighbourhood),
        ("places", _) => None,
        (_, kind) => {
            match kind {
                "bus_stop" | "stop" | "tertiary" | "secondary" | "unclassified" | "pedestrian"
                | "footway" | "path" | "living_street" | "cycleway" | "service"
                | "turning_circle" | "proposed" | "construction" | "bench" | "tree"
                | "milestone" | "passing_place" => None,
                "station" | "bus_station" | "aerodrome" | "terminal" | "subway_entrance"
                | "taxi" => Some(Transport),
                "hospital" | "clinic" | "doctors" | "dentist" | "pharmacy" | "veterinary" => {
                    Some(Health)
                }
                "school" | "university" | "college" | "kindergarten" | "library" | "childcare"
                | "language_school" | "music_school" | "prep_school" => Some(Education),
                "museum" | "theatre" | "cinema" | "arts_centre" | "gallery" | "monument"
                | "memorial" | "attraction" | "stadium" | "events_venue" | "music_venue"
                | "exhibition_centre" | "zoo" | "aquarium" | "planetarium" | "theme_park"
                | "viewpoint" | "place_of_worship" => Some(Culture),
                "park" | "garden" | "nature_reserve" | "protected_area" | "forest" | "wood"
                | "peak" | "beach" | "water" => Some(Nature),
                "mall" | "marketplace" | "supermarket" | "department_store" | "convenience"
                | "clothes" | "greengrocer" | "butcher" | "hardware" | "retail" | "commercial" => {
                    Some(Shopping)
                }
                "restaurant" | "fast_food" | "cafe" | "bar" | "pub" | "bakery" | "ice_cream"
                | "food_court" | "pastry" | "confectionery" | "nightclub" => Some(Food),
                _ => Some(Other),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(lat_e6: i32, lon_e6: i32) -> Coordinate {
        Coordinate { lat_e6, lon_e6 }
    }

    #[test]
    fn keeps_two_places_with_the_same_name_only_when_far() {
        let near = [at(0, 0), at(0, 500), at(0, 1_000)];
        assert_eq!(separate(&near, 150.0), [at(0, 0)]);
        let far = [at(0, 20_000), at(0, 0)];
        assert_eq!(separate(&far, 150.0), [at(0, 0), at(0, 20_000)]);
    }

    #[test]
    fn the_middle_is_a_point_of_the_street() {
        let corner = [at(0, 0), at(0, 1_000), at(1_000, 1_000)];
        assert_eq!(middle(&corner), Some(at(0, 1_000)));
        assert_eq!(middle(&[]), None);
    }

    #[test]
    fn a_street_far_from_every_neighbourhood_has_none() {
        let labels = [(4, at(0, 0)), (2, at(0, 10_000))];
        assert_eq!(neighbourhood_of(at(0, 6_000), &labels), Some(2));
        assert_eq!(neighbourhood_of(at(0, 90_000), &labels), None);
    }
}
