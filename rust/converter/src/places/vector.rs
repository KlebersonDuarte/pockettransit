use super::tiles::{TileId, varint};
use transit_core::timetable::Coordinate;

const NAME: &str = "name";
const KIND: &str = "kind";
const DEFAULT_EXTENT: u64 = 4_096;

pub struct Named {
    pub layer: String,
    pub kind: String,
    pub name: String,
    pub points: Vec<Coordinate>,
}

enum Value<'a> {
    Number(u64),
    Bytes(&'a [u8]),
}

impl<'a> Value<'a> {
    fn bytes(self) -> Option<&'a [u8]> {
        match self {
            Self::Bytes(bytes) => Some(bytes),
            Self::Number(_) => None,
        }
    }

    fn text(self) -> Option<&'a str> {
        std::str::from_utf8(self.bytes()?).ok()
    }
}

/// Reads the fields of a Protocol Buffers message.
fn fields<'a>(mut message: &'a [u8]) -> Option<Vec<(u64, Value<'a>)>> {
    let mut fields = Vec::new();
    while !message.is_empty() {
        let key = varint(&mut message)?;
        let mut take = |length: usize| {
            let (taken, left) = message.split_at_checked(length)?;
            message = left;
            Some(taken)
        };
        let value = match key & 7 {
            0 => Value::Number(varint(&mut message)?),
            1 => Value::Bytes(take(8)?),
            2 => {
                let length = usize::try_from(varint(&mut message)?).ok()?;
                let (taken, left) = message.split_at_checked(length)?;
                message = left;
                Value::Bytes(taken)
            }
            5 => Value::Bytes(take(4)?),
            _ => return None,
        };
        fields.push((key >> 3, value));
    }
    Some(fields)
}

fn numbers(mut packed: &[u8]) -> Option<Vec<u64>> {
    let mut numbers = Vec::new();
    while !packed.is_empty() {
        numbers.push(varint(&mut packed)?);
    }
    Some(numbers)
}

/// Named items of the wanted layers, or nothing when the tile is damaged.
pub fn named_items(tile: &[u8], id: TileId, layers: &[&str]) -> Option<Vec<Named>> {
    let mut items = Vec::new();
    for (field, value) in fields(tile)? {
        if field == 3 {
            read_layer(value.bytes()?, id, layers, &mut items)?;
        }
    }
    Some(items)
}

fn read_layer(message: &[u8], id: TileId, layers: &[&str], items: &mut Vec<Named>) -> Option<()> {
    let mut layer = "";
    let mut features = Vec::new();
    let mut keys = Vec::new();
    let mut values = Vec::new();
    let mut extent = DEFAULT_EXTENT;
    for (field, value) in fields(message)? {
        match (field, value) {
            (1, value) => layer = value.text()?,
            (2, value) => features.push(value.bytes()?),
            (3, value) => keys.push(value.text()?),
            (4, value) => values.push(
                fields(value.bytes()?)?
                    .into_iter()
                    .find(|(field, _)| *field == 1)
                    .and_then(|(_, value)| value.text()),
            ),
            (5, Value::Number(value)) if value > 0 => extent = value,
            _ => {}
        }
    }
    if !layers.contains(&layer) {
        return Some(());
    }
    for feature in features {
        let (mut name, mut kind, mut points) = (None, None, Vec::new());
        for (field, value) in fields(feature)? {
            match field {
                2 => {
                    for tag in numbers(value.bytes()?)?.as_chunks::<2>().0 {
                        let key = *keys.get(usize::try_from(tag[0]).ok()?)?;
                        let value = *values.get(usize::try_from(tag[1]).ok()?)?;
                        match key {
                            NAME => name = value,
                            KIND => kind = value,
                            _ => {}
                        }
                    }
                }
                4 => points = read_points(&numbers(value.bytes()?)?, id, extent)?,
                _ => {}
            }
        }
        if let (Some(name), Some(kind)) = (name, kind)
            && !points.is_empty()
        {
            items.push(Named {
                layer: layer.to_owned(),
                kind: kind.to_owned(),
                name: name.to_owned(),
                points,
            });
        }
    }
    Some(())
}

fn read_points(commands: &[u64], id: TileId, extent: u64) -> Option<Vec<Coordinate>> {
    let mut points = Vec::new();
    let (mut x, mut y) = (0i64, 0i64);
    let mut commands = commands.iter();
    let signed = |value: u64| (value >> 1) as i64 ^ -((value & 1) as i64);
    while let Some(command) = commands.next() {
        if command & 7 == 7 {
            continue;
        }
        for _ in 0..command >> 3 {
            x = x.checked_add(signed(*commands.next()?))?;
            y = y.checked_add(signed(*commands.next()?))?;
            points.push(coordinate(
                id,
                x as f64 / extent as f64,
                y as f64 / extent as f64,
            ));
        }
    }
    Some(points)
}

fn coordinate(id: TileId, x: f64, y: f64) -> Coordinate {
    use std::f64::consts::PI;
    let side = f64::from(1u32 << id.zoom);
    let lon = (f64::from(id.x) + x) / side * 360.0 - 180.0;
    let lat = (PI * (1.0 - 2.0 * (f64::from(id.y) + y) / side))
        .sinh()
        .atan()
        .to_degrees();
    Coordinate {
        lat_e6: (lat * 1e6).round() as i32,
        lon_e6: (lon * 1e6).round() as i32,
    }
}
