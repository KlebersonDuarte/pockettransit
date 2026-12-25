use transit_core::day::Day;
use transit_core::package::PackageError;

pub type Result<T> = std::result::Result<T, ConvertError>;

#[derive(Debug, thiserror::Error)]
pub enum ConvertError {
    #[error("{name}: {reason}")]
    Unreadable { name: String, reason: String },
    #[error("the city configuration is wrong: {0}")]
    Configuration(String),
    #[error("the timetable has no {0}")]
    MissingFile(&'static str),
    #[error("{file} has no column {column}")]
    MissingColumn {
        file: &'static str,
        column: &'static str,
    },
    #[error("{file}, line {line}: {problem}")]
    Invalid {
        file: &'static str,
        line: u64,
        problem: String,
    },
    #[error("{0} is not supported")]
    Unsupported(String),
    #[error("{count} {what} are more than a package accepts")]
    TooMany { what: &'static str, count: usize },
    #[error("{ignored} of {total} trips would be ignored, above the limit of {limit}%\n{details}")]
    TooManyIgnored {
        ignored: usize,
        total: usize,
        limit: f64,
        details: String,
    },
    #[error("the timetable has no trip that can be used")]
    NoTrips,
    #[error("the timetable ended on {0}")]
    Expired(Day),
    #[error("the timetable only starts on {0}, and it would replace the one that is valid now")]
    NotStarted(Day),
    #[error("the map has no street or place inside the city")]
    NoPlaces,
    #[error("the manifest cannot be written: {0}")]
    Manifest(#[from] serde_json::Error),
    #[error("the package is different after being read again")]
    NotReproduced,
    #[error(transparent)]
    Package(#[from] PackageError),
}

impl ConvertError {
    pub fn unreadable(name: impl ToString, reason: impl ToString) -> Self {
        Self::Unreadable {
            name: name.to_string(),
            reason: reason.to_string(),
        }
    }
}

pub fn small_index(what: &'static str, index: usize) -> Result<u16> {
    u16::try_from(index).map_err(|_| ConvertError::TooMany {
        what,
        count: index + 1,
    })
}
