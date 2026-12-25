use std::collections::BTreeMap;
use std::fs;
use std::io::{Cursor, Write};
use std::path::{Path, PathBuf};

use flate2::Compression;
use flate2::write::GzEncoder;
use transit_converter::config::City;
use transit_converter::error::Result;
use transit_converter::{Package, convert};
use transit_core::signature::SecretKey;
use zip::ZipWriter;
use zip::write::SimpleFileOptions;

/// 2026-06-01 09:00 in the village.
pub const NOW: i64 = 1_780_315_200;

pub fn signing_key() -> SecretKey {
    SecretKey::new("village", &"17".repeat(32)).unwrap()
}

/// A small invented city whose files can be changed by each test.
pub struct Village {
    pub files: BTreeMap<String, Vec<u8>>,
    pub city: City,
    pub map: Vec<u8>,
    pub now: i64,
    folder: tempfile::TempDir,
}

impl Village {
    pub fn new() -> Self {
        let source = Path::new(env!("CARGO_MANIFEST_DIR")).join("../converter/tests/village");
        let files = fs::read_dir(&source)
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .filter(|path| path.extension().is_some_and(|extension| extension == "txt"))
            .map(|path| {
                let name = path.file_name().unwrap().to_str().unwrap().to_owned();
                let text = fs::read_to_string(path).unwrap().replace("\r\n", "\n");
                (name, text.into_bytes())
            })
            .collect();
        Self {
            files,
            city: City::read(&source.join("city.toml")).unwrap(),
            map: map(&[]),
            now: NOW,
            folder: tempfile::tempdir().unwrap(),
        }
    }

    pub fn replace(mut self, file: &str, from: &str, to: &str) -> Self {
        let text = String::from_utf8(self.files[file].clone()).unwrap();
        assert!(text.contains(from), "{file} has no {from}");
        self.files
            .insert(file.into(), text.replace(from, to).into());
        self
    }

    pub fn without(mut self, file: &str) -> Self {
        self.files.remove(file).unwrap();
        self
    }

    pub fn reversed(mut self) -> Self {
        for bytes in self.files.values_mut() {
            let text = String::from_utf8(bytes.clone()).unwrap();
            let (header, lines) = text.split_once('\n').unwrap();
            let mut lines: Vec<&str> = lines.lines().collect();
            lines.reverse();
            *bytes = format!("{header}\n{}\n", lines.join("\n")).into_bytes();
        }
        self
    }

    pub fn zip(&self) -> Vec<u8> {
        let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
        for (name, bytes) in &self.files {
            writer
                .start_file(name.as_str(), SimpleFileOptions::default())
                .unwrap();
            writer.write_all(bytes).unwrap();
        }
        writer.finish().unwrap().into_inner()
    }

    pub fn folder(&self) -> &Path {
        self.folder.path()
    }

    pub fn write(&self, timetable: &[u8]) -> (PathBuf, PathBuf) {
        let paths = (self.folder().join("gtfs.zip"), self.folder().join("map"));
        fs::write(&paths.0, timetable).unwrap();
        fs::write(&paths.1, &self.map).unwrap();
        paths
    }

    pub fn convert(&self) -> Result<Package> {
        self.convert_bytes(&self.zip())
    }

    pub fn convert_bytes(&self, timetable: &[u8]) -> Result<Package> {
        let (timetable, map) = self.write(timetable);
        convert(&self.city, &timetable, &map, self.now)
    }

    pub fn error(&self) -> String {
        match self.convert() {
            Ok(_) => panic!("the conversion was accepted"),
            Err(error) => error.to_string(),
        }
    }
}

const ZOOM: u32 = 14;
const EXTENT: f64 = 4_096.0;

/// A map with one tile that covers the center of the village.
///
/// `far` is the content of the only tile of the whole world, when there is one.
pub fn map(far: &[u8]) -> Vec<u8> {
    let (tile_x, tile_y) = position(-19.9, -43.9);
    let (x, y) = (tile_x.floor(), tile_y.floor());
    let at = |lat, lon| {
        let (px, py) = position(lat, lon);
        (
            ((px - x) * EXTENT).round() as i64,
            ((py - y) * EXTENT).round() as i64,
        )
    };
    let tile = [
        layer(
            "roads",
            &[
                (
                    "Rua das Flores",
                    "minor_road",
                    vec![at(-19.9, -43.9), at(-19.9, -43.898)],
                ),
                (
                    "Rua das Flores",
                    "minor_road",
                    vec![at(-19.9, -43.898), at(-19.9, -43.896)],
                ),
                (
                    "Linha do Trem",
                    "rail",
                    vec![at(-19.9, -43.9), at(-19.9, -43.896)],
                ),
            ],
        ),
        layer(
            "pois",
            &[
                ("Mercado  Velho", "marketplace", vec![at(-19.901, -43.899)]),
                ("Mercado Velho", "marketplace", vec![at(-19.901, -43.8991)]),
                ("Ponto 12", "bus_stop", vec![at(-19.9, -43.9)]),
                ("7", "residential", vec![at(-19.9, -43.9)]),
                ("Centro", "administrative", vec![at(-19.9, -43.899)]),
            ],
        ),
        layer("water", &[("Lago", "lake", vec![at(-19.9, -43.9)])]),
    ]
    .concat();
    let tile = gzip(&tile);
    let number = tile_number(x as u64, y as u64);
    let (near, far_bytes) = (tile.len() as u64, far.len() as u64);
    let columns = if far.is_empty() {
        vec![1, number, 1, near, 1]
    } else {
        vec![2, 0, number, 1, 1, far_bytes, near, 1, 0]
    };
    let mut directory = Vec::new();
    for value in columns {
        varint(&mut directory, value);
    }
    let directory = gzip(&directory);

    let mut bytes = b"PMTiles\x03".to_vec();
    let tiles_start = 127 + directory.len() as u64;
    let sections = [
        (127, directory.len() as u64),
        (tiles_start, 0),
        (tiles_start, 0),
        (tiles_start, near + far_bytes),
    ];
    for (start, length) in sections {
        bytes.extend_from_slice(&start.to_le_bytes());
        bytes.extend_from_slice(&length.to_le_bytes());
    }
    bytes.resize(96, 0);
    bytes.extend_from_slice(&[1, 2, 2, 1, 0, ZOOM as u8]);
    bytes.resize(127, 0);
    bytes.extend_from_slice(&directory);
    bytes.extend_from_slice(far);
    bytes.extend_from_slice(&tile);
    bytes
}

fn position(lat: f64, lon: f64) -> (f64, f64) {
    let side = f64::from(1u32 << ZOOM);
    let y = (1.0 - lat.to_radians().tan().asinh() / std::f64::consts::PI) / 2.0;
    ((lon + 180.0) / 360.0 * side, y * side)
}

fn tile_number(mut x: u64, mut y: u64) -> u64 {
    let side = 1u64 << ZOOM;
    let mut number = (side * side - 1) / 3;
    let mut half = side / 2;
    while half > 0 {
        let (right, down) = (u64::from(x & half > 0), u64::from(y & half > 0));
        number += half * half * ((3 * right) ^ down);
        if down == 0 {
            if right == 1 {
                x = side - 1 - x;
                y = side - 1 - y;
            }
            (x, y) = (y, x);
        }
        half /= 2;
    }
    number
}

pub fn gzip(bytes: &[u8]) -> Vec<u8> {
    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    encoder.write_all(bytes).unwrap();
    encoder.finish().unwrap()
}

fn varint(bytes: &mut Vec<u8>, mut value: u64) {
    while value >= 0x80 {
        bytes.push(value as u8 | 0x80);
        value >>= 7;
    }
    bytes.push(value as u8);
}

fn message(bytes: &mut Vec<u8>, field: u64, content: &[u8]) {
    varint(bytes, field << 3 | 2);
    varint(bytes, content.len() as u64);
    bytes.extend_from_slice(content);
}

type Feature<'a> = (&'a str, &'a str, Vec<(i64, i64)>);

fn layer(name: &str, features: &[Feature<'_>]) -> Vec<u8> {
    let mut layer = Vec::new();
    message(&mut layer, 1, name.as_bytes());
    message(&mut layer, 3, b"name");
    message(&mut layer, 3, b"kind");
    for (index, (name, kind, points)) in features.iter().enumerate() {
        for text in [name, kind] {
            let mut value = Vec::new();
            message(&mut value, 1, text.as_bytes());
            message(&mut layer, 4, &value);
        }
        let index = index as u64;
        let mut tags = Vec::new();
        for value in [0, index * 2, 1, index * 2 + 1] {
            varint(&mut tags, value);
        }
        let mut geometry = Vec::new();
        let (mut x, mut y) = (0, 0);
        for (position, point) in points.iter().enumerate() {
            varint(&mut geometry, 1 << 3 | if position == 0 { 1 } else { 2 });
            for step in [point.0 - x, point.1 - y] {
                varint(&mut geometry, (step << 1 ^ step >> 63) as u64);
            }
            (x, y) = *point;
        }
        let mut feature = Vec::new();
        message(&mut feature, 2, &tags);
        message(&mut feature, 4, &geometry);
        message(&mut layer, 2, &feature);
    }
    let mut tile = Vec::new();
    message(&mut tile, 3, &layer);
    tile
}
