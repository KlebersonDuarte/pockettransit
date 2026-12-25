#[allow(dead_code)]
mod support;

use support::City;
use transit_core::timetable::Coordinate;

fn at(lat_e6: i32, lon_e6: i32) -> Coordinate {
    Coordinate { lat_e6, lon_e6 }
}

#[test]
fn starts_where_most_buses_leave_and_not_in_the_middle_of_the_area() {
    let center = [at(-30_032_000, -51_228_000), at(-30_038_000, -51_221_000)];
    let far = [at(-30_250_000, -51_010_000), at(-30_240_000, -51_010_000)];
    let city = City::at(&[center[0], center[1], far[0], far[1]])
        .line(&[0, 1], 5, &[100, 200, 300])
        .line(&[2, 3], 5, &[100, 200]);
    assert_eq!(city.0.busiest_place(), Some(at(-30_035_000, -51_225_000)));
}

#[test]
fn has_no_center_without_buses() {
    assert_eq!(City::new(3, 500.0).0.busiest_place(), None);
}
