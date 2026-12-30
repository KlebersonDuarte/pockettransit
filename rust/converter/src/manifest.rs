use serde::Serialize;
use sha2::{Digest, Sha256};
use transit_core::day::Day;
use transit_core::hexadecimal;
use transit_core::package::MAIN_VERSION;
use transit_core::signature::SecretKey;
use transit_core::timetable::Info;

use crate::config::{Area, City, Source};
use crate::error::Result;

/// What a phone needs to know before it downloads a city.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub city: String,
    pub name: String,
    pub version: String,
    pub format_version: u16,
    pub created_on: String,
    /// Seconds since 1970, which tell the order of two packages of the same day.
    pub created_at: i64,
    pub first_day: String,
    pub last_day: String,
    pub area: Area,
    pub sources: Sources,
    pub files: [PackageFile; 3],
}

#[derive(Debug, Clone, Serialize)]
pub struct Sources {
    pub timetable: Source,
    pub map: Source,
}

#[derive(Debug, Clone, Serialize)]
pub struct PackageFile {
    pub name: &'static str,
    pub bytes: usize,
    pub sha256: String,
}

/// The manifest travels as text, so that both sides check exactly the same bytes.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Envelope<'a> {
    payload: String,
    key_id: &'a str,
    signature: String,
}

impl PackageFile {
    pub fn new(name: &'static str, content: &[u8]) -> Self {
        Self {
            name,
            bytes: content.len(),
            sha256: hexadecimal::write(&Sha256::digest(content)),
        }
    }
}

impl Manifest {
    pub fn new(
        city: &City,
        info: &Info,
        (today, now): (Day, i64),
        files: [PackageFile; 3],
    ) -> Self {
        let mut content = Sha256::new();
        for file in &files {
            content.update(&file.sha256);
        }
        let fingerprint = hexadecimal::write(&content.finalize()[..4]);
        let date = today.to_string();
        Self {
            city: city.id.clone(),
            name: city.name.clone(),
            version: format!("{}-{fingerprint}", date.replace('-', "")),
            format_version: MAIN_VERSION,
            created_on: date,
            created_at: now,
            first_day: info.first_day.to_string(),
            last_day: info.last_day.to_string(),
            area: city.area,
            sources: Sources {
                timetable: city.timetable.clone(),
                map: city.map.clone(),
            },
            files,
        }
    }

    pub fn envelope(&self, key: &SecretKey) -> Result<String> {
        let payload = serde_json::to_string(self)?;
        Ok(serde_json::to_string_pretty(&Envelope {
            key_id: key.id(),
            signature: key.sign(&payload),
            payload,
        })?)
    }
}
