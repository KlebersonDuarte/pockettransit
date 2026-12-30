pub mod build;
pub mod config;
pub mod error;
pub mod gtfs;
pub mod manifest;
pub mod places;
pub mod report;
mod spelling;
mod text;

use std::fs::{self, File};
use std::io::{BufReader, Write};
use std::path::{Path, PathBuf};

use transit_core::places::Places;
use transit_core::signature::SecretKey;
use transit_core::timetable::Timetable;

use config::City;
use error::{ConvertError, Result};
use gtfs::Feed;
use manifest::{Manifest, PackageFile};
use report::{Outlook, Report};
use spelling::Spelling;

const TIMETABLE_FILE: &str = "timetable.ptk";
const PLACES_FILE: &str = "places.ptk";
const MAP_FILE: &str = "map.pmtiles";

pub struct Package {
    pub timetable: Vec<u8>,
    pub places: Vec<u8>,
    pub map: Vec<u8>,
    pub manifest: Manifest,
    pub report: Report,
}

/// `now` counts seconds since 1970.
pub fn convert(city: &City, timetable: &Path, map: &Path, now: i64) -> Result<Package> {
    let today = city.day(now)?;
    let open = |path: &Path| {
        File::open(path).map_err(|error| ConvertError::unreadable(path.display(), error))
    };
    let feed = Feed::read(BufReader::new(open(timetable)?), city)?;
    let (mut timetable, timetable_report) = build::timetable(&feed, city, today)?;
    drop(feed);
    if timetable.info.last_day < today {
        return Err(ConvertError::Expired(timetable.info.last_day));
    }
    if today < timetable.info.first_day {
        return Err(ConvertError::NotStarted(timetable.info.first_day));
    }
    let map = fs::read(map).map_err(|error| ConvertError::unreadable(map.display(), error))?;
    let places = places::places(&map, &city.area)?;
    Spelling::new(&places).correct(&mut timetable);

    let timetable_bytes = timetable.encode()?;
    let places_bytes = places.encode()?;
    if Timetable::decode(&timetable_bytes)? != timetable || Places::decode(&places_bytes)? != places
    {
        return Err(ConvertError::NotReproduced);
    }
    let report = Report {
        city: city.name.clone(),
        timetable_source: city.timetable.clone(),
        map_source: city.map.clone(),
        timetable: timetable_report,
        outlook: Outlook::new(&timetable, today),
        first_day: timetable.info.first_day,
        last_day: timetable.info.last_day,
        lines: timetable.lines.len(),
        stops: timetable.stops.len(),
        patterns: timetable.patterns.len(),
        profiles: timetable.profiles.len(),
        walk_links: timetable.walk_links.len(),
        paths: timetable.paths.len(),
        neighbourhoods: places.neighbourhoods.len(),
        places: places.places.len(),
        timetable_bytes: timetable_bytes.len(),
        places_bytes: places_bytes.len(),
    };
    let files = [
        PackageFile::new(TIMETABLE_FILE, &timetable_bytes),
        PackageFile::new(PLACES_FILE, &places_bytes),
        PackageFile::new(MAP_FILE, &map),
    ];
    Ok(Package {
        manifest: Manifest::new(city, &timetable.info, (today, now), files),
        timetable: timetable_bytes,
        places: places_bytes,
        map,
        report,
    })
}

/// The name of the file is the name of the key.
pub fn read_key(path: &Path) -> Result<SecretKey> {
    let secret = fs::read_to_string(path)
        .map_err(|error| ConvertError::unreadable(path.display(), error))?;
    path.file_stem()
        .and_then(|name| SecretKey::new(name.to_str()?, secret.trim()))
        .ok_or_else(|| ConvertError::unreadable(path.display(), "this is not a signing key"))
}

impl Package {
    /// Writes a folder for the version, and only then the manifest that announces it.
    pub fn save(&self, folder: &Path, key: &SecretKey) -> Result<()> {
        let version = folder.join(&self.manifest.version);
        save_files(
            &version,
            &[
                (TIMETABLE_FILE, &self.timetable),
                (PLACES_FILE, &self.places),
                (MAP_FILE, &self.map),
            ],
        )?;
        let report = self.report.to_string();
        let manifest = self.manifest.envelope(key)?;
        save_files(
            folder,
            &[
                ("report.txt", report.as_bytes()),
                ("manifest", manifest.as_bytes()),
            ],
        )
    }
}

/// Replaces the previous files only after every new one is complete on the disk.
fn save_files(folder: &Path, files: &[(&str, &[u8])]) -> Result<()> {
    fs::create_dir_all(folder)
        .map_err(|error| ConvertError::unreadable(folder.display(), error))?;
    let mut unfinished = Unfinished(Vec::new());
    for (name, bytes) in files {
        let path = folder.join(format!("{name}.partial"));
        unfinished.0.push(path.clone());
        write_whole(&path, bytes)
            .map_err(|error| ConvertError::unreadable(path.display(), error))?;
    }
    for (name, _) in files {
        let partial = folder.join(format!("{name}.partial"));
        fs::rename(&partial, folder.join(name))
            .map_err(|error| ConvertError::unreadable(partial.display(), error))?;
    }
    unfinished.0.clear();
    Ok(())
}

fn write_whole(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut file = File::create(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

struct Unfinished(Vec<PathBuf>);

impl Drop for Unfinished {
    fn drop(&mut self) {
        for path in &self.0 {
            let _ = fs::remove_file(path);
        }
    }
}
