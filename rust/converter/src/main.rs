use std::path::PathBuf;
use std::process::ExitCode;
use std::time::{SystemTime, UNIX_EPOCH};

use clap::Parser;
use transit_converter::config::City;
use transit_converter::error::Result;
use transit_converter::{convert, read_key};
use transit_core::day::Day;

/// Creates the package that a phone uses without internet.
#[derive(Parser)]
#[command(version)]
struct Arguments {
    /// City configuration, such as cities/belo-horizonte.toml
    #[arg(long)]
    city: PathBuf,
    /// Public timetable in the GTFS format
    #[arg(long)]
    timetable: PathBuf,
    /// Map of the city in the PMTiles format
    #[arg(long)]
    map: PathBuf,
    /// Folder that receives one folder for each city
    #[arg(long)]
    out: PathBuf,
    /// Secret that signs the package: 64 hexadecimal digits in a file named after the key
    #[arg(long)]
    key: PathBuf,
}

fn main() -> ExitCode {
    match run(&Arguments::parse()) {
        Ok(report) => {
            print!("{report}");
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("error: {error}");
            ExitCode::FAILURE
        }
    }
}

fn run(arguments: &Arguments) -> Result<String> {
    let key = read_key(&arguments.key)?;
    let city = City::read(&arguments.city)?;
    let package = convert(&city, &arguments.timetable, &arguments.map, today())?;
    package.save(&arguments.out.join(&city.id), &key)?;
    Ok(format!(
        "{}\nSigned with {}, whose public key is {}\n",
        package.report,
        key.id(),
        key.public()
    ))
}

fn today() -> Day {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs());
    Day((seconds / 86_400) as i32)
}
