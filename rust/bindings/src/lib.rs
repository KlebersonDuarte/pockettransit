mod answers;
mod city;
mod guide;
mod manifest;
mod questions;

pub use city::{City, CoreError};
pub use guide::TripGuide;
pub use manifest::open_manifest;

uniffi::setup_scaffolding!();
