use transit_core::timetable::{Stop, WalkLink};
use transit_core::{Point, walking_estimate};

const LONGEST_TRANSFER_METERS: u32 = 400;
const METERS_PER_DEGREE: f64 = 111_195.0;

/// Pairs of stops near enough for a change of bus on foot, in both directions.
pub fn walk_links(stops: &[Stop]) -> Vec<WalkLink> {
    let window = (f64::from(LONGEST_TRANSFER_METERS) / METERS_PER_DEGREE * 1e6).ceil() as i32;
    let mut by_latitude: Vec<(i32, u16, Point)> = stops
        .iter()
        .zip(0..=u16::MAX)
        .filter_map(|(stop, index)| {
            let lat = f64::from(stop.position.lat_e6) / 1e6;
            let lon = f64::from(stop.position.lon_e6) / 1e6;
            Some((stop.position.lat_e6, index, Point::new(lat, lon).ok()?))
        })
        .collect();
    by_latitude.sort_unstable_by_key(|(lat, index, _)| (*lat, *index));

    let mut links = Vec::new();
    for (position, (lat, from, start)) in by_latitude.iter().enumerate() {
        for (_, to, end) in by_latitude[position + 1..]
            .iter()
            .take_while(|(other, _, _)| other - lat <= window)
        {
            let meters = walking_estimate(*start, *end).meters;
            if meters <= LONGEST_TRANSFER_METERS {
                let meters = meters as u16;
                links.extend([(*from, *to), (*to, *from)].map(|(from, to)| WalkLink {
                    from,
                    to,
                    meters,
                }));
            }
        }
    }
    links.sort_unstable();
    links
}
