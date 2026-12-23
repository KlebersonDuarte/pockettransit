use crate::package::{PackageError, Reader, Result, Sections, Writer, seal};
use crate::timetable::Coordinate;
use crate::timetable::codec::{read_path, write_path};

const MARK: &[u8; 4] = b"PTKP";
const NEIGHBOURHOODS: u16 = 1;
const PLACES: u16 = 2;

/// Streets and known places of a city, from OpenStreetMap.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Places {
    pub neighbourhoods: Vec<String>,
    pub places: Vec<Place>,
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Place {
    pub name: String,
    pub kind: PlaceKind,
    pub neighbourhood: Option<u16>,
    pub position: Coordinate,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[repr(u8)]
pub enum PlaceKind {
    Street = 0,
    Neighbourhood = 1,
    Transport = 2,
    Health = 3,
    Education = 4,
    Culture = 5,
    Nature = 6,
    Shopping = 7,
    Food = 8,
    Other = 9,
}

impl PlaceKind {
    fn from_byte(value: u8) -> Option<Self> {
        [
            Self::Street,
            Self::Neighbourhood,
            Self::Transport,
            Self::Health,
            Self::Education,
            Self::Culture,
            Self::Nature,
            Self::Shopping,
            Self::Food,
            Self::Other,
        ]
        .get(usize::from(value))
        .copied()
    }
}

impl Places {
    pub fn decode(bytes: &[u8]) -> Result<Self> {
        let sections = Sections::open(MARK, bytes)?;
        let places = Self {
            neighbourhoods: sections.read(NEIGHBOURHOODS, |reader| reader.texts())?,
            places: sections.read(PLACES, read_places)?,
        };
        places.check()?;
        Ok(places)
    }

    pub fn encode(&self) -> Result<Vec<u8>> {
        self.check()?;
        let mut neighbourhoods = Writer::default();
        neighbourhoods.texts(self.neighbourhoods.iter().map(String::as_str));
        let mut places = Writer::default();
        places.texts(self.places.iter().map(|place| place.name.as_str()));
        let positions: Vec<Coordinate> = self.places.iter().map(|place| place.position).collect();
        write_path(&mut places, &positions);
        places.list(&self.places, |writer, place| {
            writer.byte(place.kind as u8);
            writer.unsigned(
                place
                    .neighbourhood
                    .map_or(0, |number| u32::from(number) + 1),
            );
        });
        Ok(seal(
            MARK,
            &[(NEIGHBOURHOODS, neighbourhoods.0), (PLACES, places.0)],
        ))
    }

    fn check(&self) -> Result<()> {
        let valid = self.places.iter().all(|place| {
            place.position.is_valid()
                && place
                    .neighbourhood
                    .is_none_or(|number| usize::from(number) < self.neighbourhoods.len())
        });
        if valid {
            Ok(())
        } else {
            Err(PackageError::Damaged)
        }
    }
}

fn read_places(reader: &mut Reader<'_>) -> Result<Vec<Place>> {
    let names = reader.texts()?;
    let positions = read_path(reader)?;
    let details = reader.list(|reader| {
        let kind = PlaceKind::from_byte(reader.byte()?).ok_or(PackageError::Damaged)?;
        let neighbourhood = match reader.unsigned()? {
            0 => None,
            number => Some(u16::try_from(number - 1).map_err(|_| PackageError::Damaged)?),
        };
        Ok((kind, neighbourhood))
    })?;
    if names.len() != positions.len() || names.len() != details.len() {
        return Err(PackageError::Damaged);
    }
    Ok(names
        .into_iter()
        .zip(positions)
        .zip(details)
        .map(|((name, position), (kind, neighbourhood))| Place {
            name,
            kind,
            neighbourhood,
            position,
        })
        .collect())
}

/// Text without accents, capital letters or punctuation, to compare what a person types.
pub fn search_key(text: &str) -> String {
    let mut key = String::with_capacity(text.len());
    for letter in text.chars().flat_map(char::to_lowercase) {
        let plain = match letter {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            '\u{300}'..='\u{36f}' => continue,
            other if other.is_alphanumeric() => other,
            _ => ' ',
        };
        if plain != ' ' {
            key.push(plain);
        } else if !key.is_empty() && !key.ends_with(' ') {
            key.push(' ');
        }
    }
    key.truncate(key.trim_end().len());
    key
}
