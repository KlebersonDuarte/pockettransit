use transit_core::Point;

uniffi::setup_scaffolding!();

#[derive(Debug, PartialEq, Eq, uniffi::Record)]
pub struct WalkingEstimate {
    pub meters: u32,
    pub seconds: u32,
}

#[derive(Debug, PartialEq, Eq, thiserror::Error, uniffi::Error)]
pub enum CoreError {
    #[error("coordinate outside the valid range")]
    InvalidCoordinate,
}

impl From<transit_core::InvalidCoordinate> for CoreError {
    fn from(_: transit_core::InvalidCoordinate) -> Self {
        Self::InvalidCoordinate
    }
}

#[uniffi::export]
pub fn walking_estimate(
    from_lat: f64,
    from_lon: f64,
    to_lat: f64,
    to_lon: f64,
) -> Result<WalkingEstimate, CoreError> {
    let from = Point::new(from_lat, from_lon)?;
    let to = Point::new(to_lat, to_lon)?;
    let estimate = transit_core::walking_estimate(from, to);
    Ok(WalkingEstimate {
        meters: estimate.meters,
        seconds: estimate.seconds,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_an_invalid_coordinate_as_an_error() {
        assert_eq!(
            walking_estimate(f64::NAN, 0.0, 0.0, 0.0),
            Err(CoreError::InvalidCoordinate)
        );
    }
}
