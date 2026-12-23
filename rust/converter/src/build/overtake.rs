use transit_core::timetable::{Profile, Trip, overtakes};

/// Divides the trips of a sequence of stops so that no trip passes another in its group.
pub fn divide(mut trips: Vec<Trip>, profiles: &[Profile]) -> Vec<Vec<Trip>> {
    let times = |trip: &Trip| profiles[trip.profile as usize].as_slice();
    trips.sort_unstable_by(|left, right| {
        (left.departure, times(left), left.service, &left.source_id).cmp(&(
            right.departure,
            times(right),
            right.service,
            &right.source_id,
        ))
    });
    let mut groups: Vec<Vec<Trip>> = Vec::new();
    for trip in trips {
        let group = groups.iter_mut().find(|group| {
            group.last().is_some_and(|last| {
                !overtakes(
                    (trip.departure, times(&trip)),
                    (last.departure, times(last)),
                )
            })
        });
        match group {
            Some(group) => group.push(trip),
            None => groups.push(vec![trip]),
        }
    }
    groups
}
