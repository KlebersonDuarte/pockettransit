mod answers;
mod city;
mod questions;

pub use city::{City, CoreError};

uniffi::setup_scaffolding!();
