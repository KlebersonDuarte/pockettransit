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

/// Short forms that can also be the end of a name, such as "Santa Teresa - TV".
const ONLY_BEFORE_A_NAME: [&str; 2] = ["Tv", "Al"];
const SEPARATORS: [&str; 2] = ["-", "/"];

const STREET_TYPES: [&str; 9] = [
    "Rua", "Avenida", "Praça", "Rodovia", "Travessa", "Alameda", "Beco", "Estrada", "Viaduto",
];

/// Names of the map, which have the accents that the timetable lost.
pub struct Spelling {
    names: HashMap<String, String>,
    words: HashMap<String, String>,
}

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
        Self {
            names,
            words: usual_words(places),
        }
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
        self.names.get(&search_key(name))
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
                let comma = if has_house_numbers(&street) { "," } else { "" };
                format!("{street}{comma} {number}")
            }
            None => self.words(name),
        }
    }

    /// Several places in the same name, such as "Barreiro / Vale do Jatoba".
    fn route(&self, name: &str) -> String {
        if let Some(known) = self.known(name) {
            return known.clone();
        }
        let quiet = separated(&self.quiet(name));
        let parts: Vec<String> = quiet
            .split('/')
            .map(|part| self.words(part.trim()))
            .filter(|part| !part.is_empty())
            .collect();
        parts.join(" / ")
    }

    /// "ALTO CAICARA - MADRUGAO" becomes "Alto Caiçara - Madrugão".
    fn quiet(&self, name: &str) -> String {
        let is_shouted = name.chars().filter(|letter| letter.is_alphabetic()).count() > 5
            && !name.chars().any(char::is_lowercase);
        if !is_shouted {
            return name.to_owned();
        }
        let spaced = name
            .replace('_', " ")
            .replace('.', ". ")
            .replace('/', " / ");
        let words: Vec<&str> = spaced.split_whitespace().collect();
        let is_name = |word: Option<&&str>| word.is_some_and(|word| !SEPARATORS.contains(word));
        let quiet: Vec<String> = words
            .iter()
            .enumerate()
            .map(|(index, word)| {
                let is_start = index == 0 || !is_name(words.get(index - 1));
                let is_followed = is_name(words.get(index + 1));
                let starts_a_name = (is_start || word.ends_with('.')) && is_followed;
                self.quiet_word(word, starts_a_name, is_followed)
            })
            .collect();
        quiet.join(" ")
    }

    fn quiet_word(&self, word: &str, starts_a_name: bool, is_followed: bool) -> String {
        let title = title_case(word);
        let bare = title.trim_end_matches('.');
        let long = ABBREVIATIONS.iter().find(|(short, _)| *short == bare);
        if ONLY_BEFORE_A_NAME.contains(&bare) && !starts_a_name {
            return word.to_owned();
        }
        if let Some((_, long)) = long {
            return (*long).to_owned();
        }
        if bare == "Via" || CONNECTORS.contains(&bare) {
            return if is_followed {
                bare.to_lowercase()
            } else {
                title
            };
        }
        if bare == "Madrugao" {
            return "Madrugão".to_owned();
        }
        self.words.get(&search_key(word)).cloned().unwrap_or(title)
    }

    fn words(&self, name: &str) -> String {
        let name = name.replace(" -", " - ").replace("  ", " ");
        let mut words: Vec<String> = name.split(' ').map(str::to_owned).collect();
        let first = words[0].trim_end_matches('.');
        if let Some((_, long)) = ABBREVIATIONS.iter().find(|(short, _)| *short == first) {
            words[0] = (*long).to_owned();
        }
        let is_followed: Vec<bool> = (1..=words.len())
            .map(|next| words.get(next).is_some_and(|word| word != "-"))
            .collect();
        for (index, word) in words.iter_mut().enumerate().skip(1) {
            if is_followed[index] && CONNECTORS.contains(&word.as_str()) {
                *word = word.to_lowercase();
            } else if is_roman(word) {
                *word = word.to_uppercase();
            }
        }
        let name = words.join(" ");
        self.known(&name).cloned().unwrap_or(name)
    }
}

/// The number of "Rua da Bahia 25" is a house. In "Rua 25" and "Rodovia MG 10" it is the name.
fn has_house_numbers(street: &str) -> bool {
    let mut words = street.split(' ');
    let is_street = words
        .next()
        .is_some_and(|word| STREET_TYPES.contains(&word));
    let is_road_code = street.starts_with("Rodovia ")
        && street
            .split(' ')
            .skip(1)
            .all(|word| word.len() <= 3 && word.bytes().all(|byte| byte.is_ascii_uppercase()));
    is_street && words.next().is_some() && !is_road_code
}

/// The most common way to write each word in the names of the map.
fn usual_words(places: &Places) -> HashMap<String, String> {
    let mut counts: HashMap<String, HashMap<&str, usize>> = HashMap::new();
    for place in &places.places {
        for word in place.name.split_whitespace() {
            if word.chars().all(char::is_alphanumeric) {
                let forms = counts.entry(search_key(word)).or_default();
                *forms.entry(word).or_default() += 1;
            }
        }
    }
    counts
        .into_iter()
        .filter_map(|(key, forms)| {
            let (form, _) = forms
                .into_iter()
                .max_by_key(|&(form, count)| (count, form))?;
            Some((key, form.to_owned()))
        })
        .collect()
}

/// "BairroCentro" becomes "Bairro - Centro".
fn separated(name: &str) -> String {
    const SHORTEST: usize = 3;
    let mut parts: Vec<String> = vec![String::new()];
    let mut previous = ' ';
    for letter in name.chars() {
        if previous.is_lowercase() && letter.is_uppercase() {
            parts.push(String::new());
        }
        if let Some(part) = parts.last_mut() {
            part.push(letter);
        }
        previous = letter;
    }
    let is_joined = name.chars().all(char::is_alphabetic)
        && parts.iter().all(|part| part.chars().count() >= SHORTEST);
    if is_joined {
        parts.join(" - ")
    } else {
        name.to_owned()
    }
}

fn title_case(word: &str) -> String {
    let mut letters = word.chars();
    letters.next().map_or_else(String::new, |first| {
        first
            .to_uppercase()
            .chain(letters.flat_map(char::to_lowercase))
            .collect()
    })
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
            (
                "Estação Barreiro -Plataforma B6",
                "Estação Barreiro - Plataforma B6",
            ),
            ("Praça Sete - Centro", "Praça Sete - Centro"),
            ("519", "519"),
            ("", ""),
            ("Rua 25", "Rua 25"),
            ("Praça 7", "Praça 7"),
            ("Rua E 625", "Rua E, 625"),
            ("Rodovia MG 010", "Rodovia MG 010"),
            ("Rodovia Um 48", "Rodovia Um, 48"),
            ("Estação Norte Plataforma E", "Estação Norte Plataforma E"),
            (
                "Estação Norte Plataforma E - Centro",
                "Estação Norte Plataforma E - Centro",
            ),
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
        for (source, expected) in [
            ("BairroCentroBairro", "Bairro - Centro - Bairro"),
            ("NorteSul", "Norte - Sul"),
            ("McDonald", "McDonald"),
            ("Parque BelaVista", "Parque BelaVista"),
        ] {
            assert_eq!(spelling.route(source), expected);
        }
    }

    #[test]
    fn stops_shouting() {
        let spelling = spelling(&[
            "Rua Caiçara",
            "Praça da Liberdade",
            "Campus UFMG",
            "Avenida João XXIII",
        ]);
        for (source, expected) in [
            (
                "ALTO CAICARA / PCA. DA LIBERDADE - MADRUGAO",
                "Alto Caiçara / Praça da Liberdade - Madrugão",
            ),
            (
                "UFMG VIA AV.JOAO XXIII - MADRUGAO_CARNAVAL",
                "UFMG via Avenida João XXIII - Madrugão Carnaval",
            ),
            ("UFMG", "UFMG"),
            ("Estação UFMG", "Estação UFMG"),
            ("SANTA TERESA - TV", "Santa Teresa - TV"),
            ("SAO PEDRO AL", "Sao Pedro AL"),
            ("CENTRO VIA AL. SANTOS", "Centro via Alameda Santos"),
            ("CENTRO/BAIRRO", "Centro / Bairro"),
            ("NORTE PLATAFORMA E", "Norte Plataforma E"),
            ("PLATAFORMA E - PARQUE E SUL", "Plataforma E - Parque e Sul"),
        ] {
            assert_eq!(spelling.route(source), expected, "{source}");
        }
    }
}
