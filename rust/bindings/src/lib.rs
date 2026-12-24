mod answers;
mod city;
mod guide;
mod questions;

pub use city::{City, CoreError};
pub use guide::TripGuide;

uniffi::setup_scaffolding!();
