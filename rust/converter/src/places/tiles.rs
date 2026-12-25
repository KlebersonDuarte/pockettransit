use std::io::Read;

use flate2::read::GzDecoder;

use crate::error::{ConvertError, Result};

const HEADER_BYTES: usize = 127;
const GZIP: u8 = 2;
const VECTOR_TILE: u8 = 1;
const MOST_DIRECTORY_BYTES: u64 = 64 * 1024 * 1024;
const MOST_TILE_BYTES: u64 = 32 * 1024 * 1024;
const MOST_DIRECTORY_LEVELS: u8 = 4;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TileId {
    pub zoom: u8,
    pub x: u32,
    pub y: u32,
}

/// Map file in the PMTiles format, version 3.
pub struct TileArchive<'a> {
    root: &'a [u8],
    leaves: &'a [u8],
    tiles: &'a [u8],
    most_zoom: u8,
}

fn damaged() -> ConvertError {
    ConvertError::unreadable("map", "the file is damaged")
}

impl<'a> TileArchive<'a> {
    pub fn open(bytes: &'a [u8]) -> Result<Self> {
        let header = bytes.get(..HEADER_BYTES).ok_or_else(damaged)?;
        if &header[..8] != b"PMTiles\x03" {
            return Err(ConvertError::unreadable(
                "map",
                "it is not a PMTiles 3 file",
            ));
        }
        if header[97] != GZIP || header[98] != GZIP || header[99] != VECTOR_TILE {
            return Err(ConvertError::Unsupported("this kind of map".into()));
        }
        let section = |position: usize| {
            let number = |start: usize| {
                let bytes = header[start..start + 8].try_into().unwrap_or_default();
                usize::try_from(u64::from_le_bytes(bytes)).ok()
            };
            let start = number(position)?;
            bytes.get(start..start.checked_add(number(position + 8)?)?)
        };
        Ok(Self {
            root: section(8).ok_or_else(damaged)?,
            leaves: section(40).ok_or_else(damaged)?,
            tiles: section(56).ok_or_else(damaged)?,
            most_zoom: header[101],
        })
    }

    pub fn most_detailed(&self, mut tile: impl FnMut(TileId, &[u8]) -> Result<()>) -> Result<()> {
        self.visit(self.root, 0, &mut tile)
    }

    fn visit(
        &self,
        directory: &[u8],
        level: u8,
        tile: &mut impl FnMut(TileId, &[u8]) -> Result<()>,
    ) -> Result<()> {
        if level > MOST_DIRECTORY_LEVELS {
            return Err(damaged());
        }
        let content = |all: &'a [u8], entry: &Entry| {
            let end = entry.offset.checked_add(entry.length)?;
            all.get(entry.offset..end)
        };
        for entry in read_directory(&unzip(directory, MOST_DIRECTORY_BYTES)?)? {
            if entry.run == 0 {
                let leaf = content(self.leaves, &entry).ok_or_else(damaged)?;
                self.visit(leaf, level + 1, tile)?;
                continue;
            }
            let packed = content(self.tiles, &entry).ok_or_else(damaged)?;
            // Also finds the damage of the tiles that only the phone draws.
            let raw = unzip(packed, MOST_TILE_BYTES)?;
            for number in entry.first..entry.first.saturating_add(entry.run) {
                let id = tile_id(number).ok_or_else(damaged)?;
                if id.zoom == self.most_zoom {
                    tile(id, &raw)?;
                }
            }
        }
        Ok(())
    }
}

fn unzip(packed: &[u8], limit: u64) -> Result<Vec<u8>> {
    let mut raw = Vec::new();
    GzDecoder::new(packed)
        .take(limit + 1)
        .read_to_end(&mut raw)
        .map_err(|_| damaged())?;
    if raw.len() as u64 > limit {
        return Err(damaged());
    }
    Ok(raw)
}

struct Entry {
    first: u64,
    run: u64,
    length: usize,
    offset: usize,
}

fn read_directory(mut bytes: &[u8]) -> Result<Vec<Entry>> {
    let mut number = || varint(&mut bytes).ok_or_else(damaged);
    let count = number()?;
    let mut column = || (0..count).map(|_| number()).collect::<Result<Vec<u64>>>();
    let (steps, runs, lengths, offsets) = (column()?, column()?, column()?, column()?);
    let mut entries: Vec<Entry> = Vec::with_capacity(steps.len());
    let mut first = 0u64;
    for (((step, run), length), offset) in steps.into_iter().zip(runs).zip(lengths).zip(offsets) {
        first = first.checked_add(step).ok_or_else(damaged)?;
        let offset = match (offset, entries.last()) {
            (0, Some(previous)) => previous.offset.checked_add(previous.length),
            (0, None) => None,
            (offset, _) => usize::try_from(offset - 1).ok(),
        };
        entries.push(Entry {
            first,
            run,
            length: usize::try_from(length).map_err(|_| damaged())?,
            offset: offset.ok_or_else(damaged)?,
        });
    }
    Ok(entries)
}

pub fn varint(bytes: &mut &[u8]) -> Option<u64> {
    let mut value = 0;
    for shift in (0..64).step_by(7) {
        let (byte, left) = bytes.split_first()?;
        *bytes = left;
        value |= u64::from(byte & 0x7f) << shift;
        if byte & 0x80 == 0 {
            return Some(value);
        }
    }
    None
}

/// Position of a tile from its number in the Hilbert curve that PMTiles uses.
fn tile_id(number: u64) -> Option<TileId> {
    let mut left = number;
    let mut zoom = 0u8;
    while left >= 1u64.checked_shl(2 * u32::from(zoom))? {
        left -= 1 << (2 * u32::from(zoom));
        zoom += 1;
        if zoom > 26 {
            return None;
        }
    }
    let (mut x, mut y) = (0u32, 0u32);
    for level in 0..zoom {
        let side = 1u32 << level;
        let right = ((left / 2) & 1) as u32;
        let up = ((left ^ u64::from(right)) & 1) as u32;
        if up == 0 {
            if right == 1 {
                x = side - 1 - x;
                y = side - 1 - y;
            }
            (x, y) = (y, x);
        }
        x += side * right;
        y += side * up;
        left /= 4;
    }
    Some(TileId { zoom, x, y })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_tiles_in_the_hilbert_curve() {
        for (number, zoom, x, y) in [
            (0, 0, 0, 0),
            (1, 1, 0, 0),
            (2, 1, 0, 1),
            (3, 1, 1, 1),
            (4, 1, 1, 0),
            (5, 2, 0, 0),
            (19_078_479, 12, 3_423, 1_763),
        ] {
            assert_eq!(tile_id(number), Some(TileId { zoom, x, y }), "{number}");
        }
        assert_eq!(tile_id(u64::MAX), None);
    }

    #[test]
    fn refuses_files_that_are_not_maps() {
        assert!(TileArchive::open(b"").is_err());
        assert!(TileArchive::open(&[0; 200]).is_err());
    }
}
