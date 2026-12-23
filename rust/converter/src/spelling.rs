use std::collections::HashMap;

use transit_core::places::{PlaceKind, Places, search_key};
use transit_core::timetable::Timetable;

const CONNECTORS: [&str; 6] = ["De", "Da", "Do", "Das", "Dos", "E"];
const ABBREVIATIONS: [(&str, &str); 6] = [
    ("Pca", "Praça"),
    ("Pça", "Praça"),
    ("Av", "Avenida"),
    ("Rod", "Rodovia"),
    ("Tv", "Travessa"),
    ("Al", "Alameda"),
];

const STREET_TYPES: [&str; 9] = [
    "Rua", "Avenida", "Praça", "Rodovia", "Travessa", "Alameda", "Beco", "Estrada", "Viaduto",
];

/// Names of the map, which have the accents that the timetable lost.
pub struct Spelling(HashMap<String, String>);

impl Spelling {
    pub fn new(places: &Places) -> Self {
        let mut names: HashMap<String, String> = HashMap::new();
        let known = places.places.iter().filter(|place| {
            matches!(
                place.kind,
                PlaceKind::Street | PlaceKind::Neighbourhood | PlaceKind::Transport
            )
        });
        for place in known {
            let accents = |name: &str| name.chars().filter(|letter| !letter.is_ascii()).count();
            let better = |old: &String| {
                (accents(&place.name), old.as_str()) > (accents(old), place.name.as_str())
            };
            let name = names.entry(search_key(&place.name)).or_default();
            if name.is_empty() || better(name) {
                name.clone_from(&place.name);
            }
        }
        Self(names)
    }

    pub fn correct(&self, timetable: &mut Timetable) {
        for stop in &mut timetable.stops {
            stop.name = self.address(&stop.name);
        }
        for pattern in &mut timetable.patterns {
            pattern.headsign = self.route(&pattern.headsign);
        }
        for line in &mut timetable.lines {
            line.long_name = self.route(&line.long_name);
        }
    }

    fn known(&self, name: &str) -> Option<&String> {
        self.0.get(&search_key(name))
    }

    fn address(&self, name: &str) -> String {
        if let Some(known) = self.known(name) {
            return known.clone();
        }
        let split = name.rsplit_once(' ').filter(|(street, number)| {
            !street.is_empty() && number.bytes().all(|byte| byte.is_ascii_digit())
        });
        match split {
            Some((street, number)) => {
                let street = street.trim_end_matches([',', ' ']);
                let street = self.words(street);
                let is_street = STREET_TYPES.iter().any(|kind| street.starts_with(kind));
                format!("{street}{} {number}", if is_street { "," } else { "" })
            }
            None => self.words(name),
        }
    }

    /// Several places in the same name, such as "Barreiro / Vale do Jatoba".
    fn route(&self, name: &str) -> String {
        if let Some(known) = self.known(name) {
            return known.clone();
        }
        let parts: Vec<String> = name
            .split('/')
            .map(|part| self.words(part.trim()))
            .filter(|part| !part.is_empty())
            .collect();
        parts.join(" / ")
    }

    fn words(&self, name: &str) -> String {
        let mut words: Vec<String> = name.split(' ').map(str::to_owned).collect();
        let first = words[0].trim_end_matches('.');
        if let Some((_, long)) = ABBREVIATIONS.iter().find(|(short, _)| *short == first) {
            words[0] = (*long).to_owned();
        }
        for word in words.iter_mut().skip(1) {
            if CONNECTORS.contains(&word.as_str()) {
                *word = word.to_lowercase();
            } else if is_roman(word) {
                *word = word.to_uppercase();
            }
        }
        let name = words.join(" ");
        self.known(&name).cloned().unwrap_or(name)
    }
}

/// Numbers such as "Xxiii", which the timetable writes as a common word.
fn is_roman(word: &str) -> bool {
    word.len() > 1 && word.bytes().all(|byte| b"IVXivx".contains(&byte))
}

#[cfg(test)]
mod tests {
    use super::*;
    use transit_core::places::Place;
    use transit_core::timetable::Coordinate;

    fn spelling(names: &[&str]) -> Spelling {
        let position = Coordinate {
            lat_e6: 0,
            lon_e6: 0,
        };
        Spelling::new(&Places {
            neighbourhoods: Vec::new(),
            places: names
                .iter()
                .map(|name| Place {
                    name: (*name).to_owned(),
                    kind: PlaceKind::Street,
                    neighbourhood: None,
                    position,
                })
                .collect(),
        })
    }

    #[test]
    fn restores_the_accents_of_an_address() {
        let spelling = spelling(&[
            "Avenida Joao XXIII",
            "Avenida João XXIII",
            "Praça da Liberdade",
        ]);
        for (source, expected) in [
            ("Avenida Joao Xxiii 65", "Avenida João XXIII, 65"),
            ("Pca Da Liberdade 150", "Praça da Liberdade, 150"),
            ("Rua Oeste, 519", "Rua Oeste, 519"),
            ("Rua Dos Aimores 20", "Rua dos Aimores, 20"),
            ("Rua Pio Xii", "Rua Pio XII"),
            ("Estação Norte plataforma 1", "Estação Norte plataforma 1"),
            ("519", "519"),
            ("", ""),
        ] {
            assert_eq!(spelling.address(source), expected, "{source}");
        }
    }

    #[test]
    fn corrects_each_place_of_a_route() {
        let spelling = spelling(&["Vale do Jatobá", "Céu Azul"]);
        assert_eq!(
            spelling.route("Estação Barreiro / Vale do Jatoba"),
            "Estação Barreiro / Vale do Jatobá"
        );
        assert_eq!(spelling.route("Ceu Azul"), "Céu Azul");
        assert_eq!(spelling.route(" / "), "");
    }
}
