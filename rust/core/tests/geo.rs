use transit_core::{InvalidCoordinate, Point, WalkingEstimate, walking_estimate};

fn point(lat: f64, lon: f64) -> Point {
    Point::new(lat, lon).expect("valid test coordinate")
}

#[test]
fn applies_the_street_factor_and_the_walking_speed() {
    let estimate = walking_estimate(point(-19.0, -43.0), point(-19.01, -43.0));

    // 0.01 degree of latitude is 1,111.95 m on a sphere of 6,371,008.8 m.
    assert_eq!(
        estimate,
        WalkingEstimate {
            meters: 1446,
            seconds: 1205
        }
    );
}

#[test]
fn shrinks_longitude_with_latitude() {
    let equator = walking_estimate(point(0.0, 0.0), point(0.0, 0.01)).meters;
    let belo_horizonte = walking_estimate(point(-19.92, -43.94), point(-19.92, -43.93)).meters;

    assert_eq!(equator, 1446);
    assert_eq!(belo_horizonte, 1359);
}

#[test]
fn is_zero_at_the_same_place() {
    let place = point(-19.9191, -43.9386);

    assert_eq!(
        walking_estimate(place, place),
        WalkingEstimate {
            meters: 0,
            seconds: 0
        }
    );
}

#[test]
fn is_the_same_in_both_directions() {
    let from = point(-19.9320, -43.9380);
    let to = point(-19.9191, -43.9386);

    assert_eq!(walking_estimate(from, to), walking_estimate(to, from));
}

#[test]
fn stays_finite_at_opposite_sides_of_the_world() {
    let estimate = walking_estimate(point(0.0, 0.0), point(0.0, 180.0));

    assert!((26_000_000..26_050_000).contains(&estimate.meters));
}

#[test]
fn refuses_coordinates_outside_the_world() {
    for (lat, lon) in [
        (90.1, 0.0),
        (-90.1, 0.0),
        (0.0, 180.1),
        (0.0, -180.1),
        (f64::NAN, 0.0),
        (0.0, f64::NAN),
        (f64::INFINITY, 0.0),
        (0.0, f64::NEG_INFINITY),
    ] {
        assert_eq!(Point::new(lat, lon), Err(InvalidCoordinate), "{lat}, {lon}");
    }
}
