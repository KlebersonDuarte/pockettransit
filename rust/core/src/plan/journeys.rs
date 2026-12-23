use std::collections::HashMap;

use super::{Plan, Planner, TripOption, When};

/// The same way of going, at different times.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Journey {
    /// Positions in the options of the plan, in order of departure.
    pub options: Vec<usize>,
}

/// What another transfer has to save to be worth it.
const TRANSFER_SECONDS: i32 = 300;

impl Planner {
    /// Groups the options that use the same lines, with the most useful group first.
    pub fn journeys(&self, plan: &Plan, when: When) -> Vec<Journey> {
        let mut groups: HashMap<Vec<u16>, usize> = HashMap::new();
        let mut journeys: Vec<Journey> = Vec::new();
        for (index, option) in plan.options.iter().enumerate() {
            if plan.options.iter().any(|other| is_simpler(other, option)) {
                continue;
            }
            let lines = option
                .rides()
                .map(|ride| self.timetable().patterns[usize::from(ride.pattern)].line)
                .collect();
            let group = *groups.entry(lines).or_insert_with(|| {
                journeys.push(Journey {
                    options: Vec::new(),
                });
                journeys.len() - 1
            });
            journeys[group].options.push(index);
        }
        journeys.sort_by_key(|journey| {
            let options = journey.options.iter().map(|index| &plan.options[*index]);
            options
                .map(|option| (inconvenience(option, when), option.departure))
                .min()
        });
        journeys
    }
}

/// Whether the other option avoids transfers and loses little time.
fn is_simpler(other: &TripOption, option: &TripOption) -> bool {
    let avoided = option.transfers() as i32 - other.transfers() as i32;
    let tolerance = avoided * TRANSFER_SECONDS;
    avoided > 0
        && other.arrival <= option.arrival + tolerance
        && other.departure >= option.departure - tolerance
}

/// Seconds lost by the person, where each transfer costs as much as a longer trip.
fn inconvenience(option: &TripOption, when: When) -> i32 {
    let transfers = option.transfers() as i32 * TRANSFER_SECONDS;
    transfers
        + match when {
            When::LeaveAfter => option.arrival,
            When::ArriveBy => -option.departure,
        }
}
