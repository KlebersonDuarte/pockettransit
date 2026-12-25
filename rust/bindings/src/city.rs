use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use serde::Serialize;
use transit_core::find::Finder;
use transit_core::package::PackageError;
use transit_core::places::Places;
use transit_core::plan::{LiveBus, Planner};
use transit_core::timetable::Timetable;

use crate::answers::{
    ComingAnswer, DeparturesAnswer, FoundAnswer, InfoAnswer, PlanAnswer, RideAnswer, stops_layer,
};
use crate::questions::Question;

#[derive(Debug, PartialEq, Eq, thiserror::Error, uniffi::Error)]
pub enum CoreError {
    #[error("the city files cannot be read")]
    Unreadable,
    #[error("the city files are damaged")]
    Damaged,
    #[error("the city needs a newer version of the application")]
    NewerVersion,
    #[error("wrong question: {reason}")]
    WrongQuestion { reason: String },
    #[error("nobody known signed this city")]
    Unknown,
}

impl From<PackageError> for CoreError {
    fn from(error: PackageError) -> Self {
        match error {
            PackageError::NewerVersion => Self::NewerVersion,
            PackageError::NotAPackage | PackageError::Damaged => Self::Damaged,
        }
    }
}

/// A city open on the phone. Several threads can ask at the same time.
#[derive(uniffi::Object)]
pub struct City {
    planner: Planner,
    finder: Finder,
    current_plan: Mutex<Arc<AtomicBool>>,
}

#[uniffi::export]
impl City {
    #[uniffi::constructor]
    pub fn open(folder: &str) -> Result<Self, CoreError> {
        let read =
            |name: &str| fs::read(Path::new(folder).join(name)).map_err(|_| CoreError::Unreadable);
        let planner = Planner::new(Timetable::decode(&read("timetable.ptk")?)?)?;
        let finder = Finder::new(planner.timetable(), &Places::decode(&read("places.ptk")?)?);
        Ok(Self {
            planner,
            finder,
            current_plan: Mutex::default(),
        })
    }

    /// Answers a question in JSON. A new plan cancels the previous one.
    pub fn ask(&self, question: &str) -> Result<String, CoreError> {
        let question = serde_json::from_str(question).map_err(wrong)?;
        self.answer(question)
    }

    pub fn stops_layer(&self) -> String {
        stops_layer(self.planner.timetable()).to_string()
    }

    pub fn cancel_plan(&self) {
        self.next_plan();
    }
}

impl City {
    fn next_plan(&self) -> Arc<AtomicBool> {
        let next = Arc::new(AtomicBool::new(false));
        let mut current = self
            .current_plan
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        std::mem::replace(&mut *current, Arc::clone(&next)).store(true, Ordering::Relaxed);
        next
    }

    fn answer(&self, question: Question) -> Result<String, CoreError> {
        let timetable = self.planner.timetable();
        match question {
            Question::Info => text(&InfoAnswer::new(timetable)),
            Question::Find {
                text: words,
                near,
                limit,
            } => {
                let found = self.finder.find(&words, near.map(|spot| spot.0), limit);
                text(&found.into_iter().map(FoundAnswer::from).collect::<Vec<_>>())
            }
            Question::NearestStop { point } => {
                text(&self.finder.nearest_stop(point.0).map(FoundAnswer::from))
            }
            Question::Plan {
                from,
                to,
                moment,
                when,
                holiday,
            } => {
                let cancel = self.next_plan();
                let search = moment.search(from, to, when, holiday);
                text(&match self.planner.plan(&search, &cancel) {
                    Ok(plan) => {
                        let journeys = self.planner.journeys(&plan, search.when);
                        PlanAnswer::options(timetable, &plan, journeys)
                    }
                    Err(reason) => reason.into(),
                })
            }
            Question::Departures {
                stop,
                moment,
                holiday,
            } => {
                if usize::from(stop) >= timetable.stops.len() {
                    return Err(wrong("unknown stop"));
                }
                let lines =
                    self.planner
                        .departures(stop, moment.day, moment.second, holiday.into());
                text(&DeparturesAnswer::new(timetable, stop, lines))
            }
            Question::Coming {
                pattern,
                board,
                leave,
                buses,
            } => {
                let live: Vec<LiveBus> = buses
                    .iter()
                    .map(|bus| LiveBus {
                        trip: &bus.trip,
                        position: bus.at.0.into(),
                        second_of_day: bus.second,
                    })
                    .collect();
                let coming = self
                    .planner
                    .coming(pattern, board, leave, &live)
                    .ok_or_else(|| wrong("unknown ride"))?;
                text(
                    &coming
                        .into_iter()
                        .map(|found| ComingAnswer {
                            vehicle: buses[found.bus].vehicle.clone(),
                            stops_away: found.stops_away,
                            meters: found.meters.round() as u32,
                            is_waiting: found.is_waiting,
                        })
                        .collect::<Vec<_>>(),
                )
            }
            Question::Ride {
                pattern,
                trip,
                board,
                leave,
            } => {
                let ride = self
                    .planner
                    .ride_path(pattern, trip, board, leave)
                    .ok_or_else(|| wrong("unknown ride"))?;
                text(&RideAnswer::new(timetable, ride))
            }
        }
    }
}

pub fn wrong(reason: impl ToString) -> CoreError {
    CoreError::WrongQuestion {
        reason: reason.to_string(),
    }
}

pub fn text(answer: &impl Serialize) -> Result<String, CoreError> {
    serde_json::to_string(answer).map_err(wrong)
}
