use std::io::{self, Read, Seek};

use csv::StringRecord;
use transit_core::day::Day;
use transit_core::timetable::Coordinate;
use zip::ZipArchive;
use zip::result::ZipError;

use crate::error::{ConvertError, Result};

const LONGEST_DAY_HOURS: u32 = 47;

pub struct Archive<R> {
    zip: ZipArchive<R>,
    most_bytes: u64,
}

impl<R: Read + Seek> Archive<R> {
    pub fn new(reader: R, most_bytes: u64) -> Result<Self> {
        let zip = ZipArchive::new(reader)
            .map_err(|error| ConvertError::unreadable("timetable", error))?;
        Ok(Self { zip, most_bytes })
    }

    pub fn has(&self, file: &str) -> bool {
        self.zip.index_for_name(file).is_some()
    }

    /// Reads each line with the required columns first and then the optional ones.
    pub fn read(
        &mut self,
        file: &'static str,
        required: &[&'static str],
        optional: &[&'static str],
        mut line: impl FnMut(&Row<'_>) -> Result<()>,
    ) -> Result<()> {
        let entry = self.zip.by_name(file).map_err(|error| match error {
            ZipError::FileNotFound => ConvertError::MissingFile(file),
            other => ConvertError::unreadable(file, other),
        })?;
        let limited = Limited {
            inner: entry,
            left: self.most_bytes,
        };
        let mut reader = csv::ReaderBuilder::new()
            .buffer_capacity(1 << 18)
            .from_reader(limited);
        let unreadable = |error: csv::Error| ConvertError::unreadable(file, error);
        let headers = reader.headers().map_err(unreadable)?.clone();
        let position = |column: &str| headers.iter().position(|header| header.trim() == column);
        let mut columns = Vec::with_capacity(required.len() + optional.len());
        for &column in required {
            let found = position(column).ok_or(ConvertError::MissingColumn { file, column })?;
            columns.push(Some(found));
        }
        columns.extend(optional.iter().map(|column| position(column)));

        let mut record = StringRecord::new();
        while reader.read_record(&mut record).map_err(unreadable)? {
            line(&Row {
                file,
                record: &record,
                columns: &columns,
            })?;
        }
        Ok(())
    }
}

struct Limited<R> {
    inner: R,
    left: u64,
}

impl<R: Read> Read for Limited<R> {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let count = self.inner.read(buffer)?;
        self.left = self
            .left
            .checked_sub(count as u64)
            .ok_or_else(|| io::Error::other("the file is too large"))?;
        Ok(count)
    }
}

pub struct Row<'a> {
    file: &'static str,
    record: &'a StringRecord,
    columns: &'a [Option<usize>],
}

impl<'a> Row<'a> {
    pub fn text(&self, column: usize) -> &'a str {
        self.columns[column]
            .and_then(|position| self.record.get(position))
            .unwrap_or_default()
            .trim()
    }

    pub fn filled(&self, column: usize) -> Result<&'a str> {
        match self.text(column) {
            "" => Err(self.invalid("a required value is empty")),
            text => Ok(text),
        }
    }

    pub fn invalid(&self, problem: impl ToString) -> ConvertError {
        ConvertError::Invalid {
            file: self.file,
            line: self.record.position().map_or(0, csv::Position::line),
            problem: problem.to_string(),
        }
    }

    pub fn number(&self, column: usize) -> Result<u32> {
        let text = self.filled(column)?;
        text.parse()
            .map_err(|_| self.invalid(format!("'{text}' is not a number")))
    }

    pub fn choice(&self, column: usize, most: u8) -> Result<u8> {
        let text = self.text(column);
        if text.is_empty() {
            return Ok(0);
        }
        text.parse()
            .ok()
            .filter(|value| *value <= most)
            .ok_or_else(|| self.invalid(format!("'{text}' is not a valid option")))
    }

    pub fn day(&self, column: usize) -> Result<Day> {
        let text = self.filled(column)?;
        parse_day(text).ok_or_else(|| self.invalid(format!("'{text}' is not a date")))
    }

    pub fn time(&self, column: usize) -> Result<Option<u32>> {
        let text = self.text(column);
        if text.is_empty() {
            return Ok(None);
        }
        parse_time(text)
            .map(Some)
            .ok_or_else(|| self.invalid(format!("'{text}' is not a time")))
    }

    pub fn coordinate(&self, lat: usize, lon: usize) -> Result<Coordinate> {
        let part = |column: usize, limit: f64| {
            let text = self.filled(column)?;
            text.parse::<f64>()
                .ok()
                .filter(|value| value.abs() <= limit)
                .map(|value| (value * 1e6).round() as i32)
                .ok_or_else(|| self.invalid(format!("'{text}' is not a coordinate")))
        };
        Ok(Coordinate {
            lat_e6: part(lat, 90.0)?,
            lon_e6: part(lon, 180.0)?,
        })
    }
}

fn digits(text: &str) -> Option<u32> {
    text.bytes()
        .all(|byte| byte.is_ascii_digit())
        .then(|| text.parse().ok())
        .flatten()
}

fn parse_day(text: &str) -> Option<Day> {
    let number = digits(text).filter(|_| text.len() == 8)?;
    Day::from_ymd((number / 10_000) as i32, number / 100 % 100, number % 100)
}

fn parse_time(text: &str) -> Option<u32> {
    let mut parts = text.split(':');
    let hours = digits(parts.next()?).filter(|hours| *hours <= LONGEST_DAY_HOURS)?;
    let mut sixty = || {
        parts
            .next()
            .filter(|part| part.len() == 2)
            .and_then(digits)
            .filter(|value| *value < 60)
    };
    let (minutes, seconds) = (sixty()?, sixty()?);
    parts
        .next()
        .is_none()
        .then_some(hours * 3_600 + minutes * 60 + seconds)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_times_after_midnight() {
        assert_eq!(parse_time("7:05:09"), Some(25_509));
        assert_eq!(parse_time("27:56:00"), Some(100_560));
        for wrong in [
            "",
            "7:5:9",
            "07:60:00",
            "07:00",
            "07:00:00:00",
            "-1:00:00",
            "48:00:00",
        ] {
            assert_eq!(parse_time(wrong), None, "{wrong}");
        }
    }

    #[test]
    fn reads_dates() {
        assert_eq!(parse_day("20261223"), Day::from_ymd(2026, 12, 23));
        for wrong in ["", "2026-12-23", "20260229", "261223", "+2026122"] {
            assert_eq!(parse_day(wrong), None, "{wrong}");
        }
    }
}
